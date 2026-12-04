package ai.insors.insrc.jetbrains.installer

import ai.insors.insrc.jetbrains.IdeKind
import ai.insors.insrc.jetbrains.ProjectContext
import ai.insors.insrc.jetbrains.connections.ConnectionOwnerPorts
import ai.insors.insrc.jetbrains.connections.ConnectionsSessionOwner
import ai.insors.insrc.jetbrains.daemon.DaemonGateway
import ai.insors.insrc.jetbrains.daemon.DaemonGatewayImpl
import ai.insors.insrc.jetbrains.daemon.DaemonResult
import ai.insors.insrc.jetbrains.daemon.DaemonRpc
import ai.insors.insrc.jetbrains.daemon.DaemonStatusResult
import ai.insors.insrc.jetbrains.daemon.RegistrationResult
import ai.insors.insrc.jetbrains.debug.DebugStatusCardReader
import ai.insors.insrc.jetbrains.debug.DebugStatusRefresh
import ai.insors.insrc.jetbrains.host.AiHost
import ai.insors.insrc.jetbrains.host.AiHostAdapter
import ai.insors.insrc.jetbrains.host.AiHostKind
import ai.insors.insrc.jetbrains.host.JsonMcpConfigWriter
import ai.insors.insrc.jetbrains.host.MarkerDelimitedBlock
import ai.insors.insrc.jetbrains.host.McpWiringLifecycle
import ai.insors.insrc.jetbrains.onboarding.OnboardingLifecycle
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.Channels
import java.nio.channels.ServerSocketChannel
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

class InstallerClientRebindingTest {
    @TempDir lateinit var directory: Path
    private val context = ProjectContext("/work/project with spaces", IdeKind.IDEA)

    @Test
    fun `Connections retires an in-flight legacy lane before using the alternate home`() {
        val root = Files.createTempDirectory(Path.of("/tmp"), "insrc-jb-rebind-")
        val legacySocket = root.resolve(".insrc/daemon.sock")
        val current = managed(root.resolve("managed"), "first")
        val binding = AtomicReference<DaemonBinding?>(DaemonBinding.Legacy(legacySocket))
        val request = JsonObject().apply { addProperty("repoRoot", context.projectRootPath) }
        val admissions = CountDownLatch(1)
        val allowLegacyReply = CountDownLatch(1)
        try {
            ConnectionFixture(legacySocket, "legacy", admissions, allowLegacyReply).use {
                ConnectionFixture(current.endpoint, "managed").use {
                    ConnectionsSessionOwner(ConnectionOwnerPorts(daemonBinding = binding::get)).use { owner ->
                        owner.setRegisteredRoots(listOf(context.projectRootPath))
                        val old = owner.requestSaved(context.projectRootPath, "db.connections.v2.list", request).result.toCompletableFuture()
                        assertTrue(admissions.await(3, TimeUnit.SECONDS))
                        binding.set(current)
                        owner.refreshDaemonBinding()
                        assertThrows(ExecutionException::class.java) { old.get(3, TimeUnit.SECONDS) }
                        allowLegacyReply.countDown()

                        owner.setRegisteredRoots(listOf(context.projectRootPath))
                        val result = owner.requestSaved(context.projectRootPath, "db.connections.v2.list", request).result.toCompletableFuture().get(3, TimeUnit.SECONDS)
                        assertEquals("managed", result.asJsonObject.get("fixture").asString)
                    }
                }
            }
        } finally {
            root.toFile().deleteRecursively()
        }
    }

    @Test
    fun `debug and onboarding discard state captured before an alternate daemon is ready`() {
        val previous = managed(directory.resolve("old"), "old")
        val current = managed(directory.resolve("new"), "new")
        var binding: DaemonBinding? = previous
        val staleRead = DebugStatusCardReader(status = {
            binding = current
            DaemonStatusResult.Stopped
        }, pid = { error("must not read the legacy PID") }).bind { binding }
        val retired = staleRead.read()
        assertEquals("daemon-selection-changed", retired.notReachableReason)
        assertEquals(current.endpoint.toString(), retired.socket)
        assertNull(retired.pid)
        assertNull(retired.version)
        val newCard = DebugStatusCardReader(status = { DaemonStatusResult.Stopped }, pid = { error("must not read the legacy PID") }).bind { binding }.read()
        assertEquals(current.selected.releaseId, newCard.version)

        val background = ArrayDeque<Runnable>()
        val ui = ArrayDeque<Runnable>()
        val versions = mutableListOf<String>()
        var bindingChanged: (() -> Unit)? = null
        val reader = DebugStatusCardReader(status = { DaemonStatusResult.Stopped }).bind { binding }
        binding = previous
        DebugStatusRefresh({ binding }, { listener ->
            bindingChanged = listener
            AutoCloseable { bindingChanged = null }
        }, reader::read, { background.add(it) }, { ui.add(it) }) { model -> model?.version?.let(versions::add) }.use { refresh ->
            refresh.attach()
            background.removeFirst().run() // Old read is complete, but its render is still queued.
            binding = current
            requireNotNull(bindingChanged)()
            while (ui.isNotEmpty()) ui.removeFirst().run()
            assertTrue(versions.isEmpty())
            background.removeFirst().run()
            while (ui.isNotEmpty()) ui.removeFirst().run()
            assertEquals(listOf(current.selected.releaseId), versions)
        }
        assertNull(bindingChanged)

        val host = fixtureHost()
        val queued = ArrayDeque<Runnable>()
        val scoped = mutableListOf<DaemonBinding>()
        val writes = mutableListOf<DaemonBinding>()
        val offers = mutableListOf<() -> Unit>()
        val notices = mutableListOf<String>()
        var switchDuringWrite = false
        val ordinary = DaemonGatewayImpl(object : DaemonRpc {
            override fun call(method: String, params: Map<String, Any?>): DaemonResult = error("unexpected legacy RPC")
        })
        val onboarding = OnboardingLifecycle(ordinary, host, { _, accept -> offers.add(accept) }, { notices.add(it) }, { queued.add(it) })
            .bind({ binding }) { captured ->
                object : DaemonGateway by ordinary {
                    override fun isProjectRegistered(projectRootPath: String): Boolean {
                        scoped.add(captured)
                        return false
                    }
                    override fun registerProject(projectRootPath: String, steering: ai.insors.insrc.jetbrains.daemon.SteeringSelection?): RegistrationResult {
                        writes.add(captured)
                        if (switchDuringWrite) binding = current
                        return RegistrationResult(true)
                    }
                }
            }
        binding = previous
        onboarding.onProjectOpened(context)
        queued.removeFirst().run()
        val oldOffer = offers.single()
        binding = current
        oldOffer()
        queued.removeFirst().run()
        assertTrue(writes.isEmpty())
        assertTrue(notices.isEmpty())
        onboarding.onProjectOpened(context)
        queued.removeFirst().run()
        offers.last()()
        queued.removeFirst().run()
        assertEquals(listOf(previous, current), scoped)
        assertEquals(listOf(current), writes)
        val notifications = notices.toList()
        binding = previous
        onboarding.onProjectOpened(context)
        queued.removeFirst().run()
        switchDuringWrite = true
        offers.last()()
        queued.removeFirst().run()
        assertEquals(listOf(current, previous), writes)
        assertEquals(notifications, notices, "a completion from the retired daemon cannot notify for the new selection")
    }

    @Test
    fun `managed MCP registration uses the verified runtime and never falls back without an entry`() {
        val host = fixtureHost()
        val current = managed(directory.resolve("managed home"), "selected")
        var binding: DaemonBinding? = current
        val wiring = McpWiringLifecycle(host) { error("legacy launch target must not be used") }.bind { binding }
        wiring.onProjectOpened(context)
        val config = directory.resolve("mcp.json")
        val existing = JsonParser.parseString(Files.readString(config)).asJsonObject
        val servers = existing.getAsJsonObject("mcpServers")
        val insrc = servers.getAsJsonObject("insrc")
        assertEquals("/usr/bin/env", insrc.get("command").asString)
        assertEquals(context.projectRootPath, insrc.get("cwd").asString)
        assertEquals(listOf("-u", "NODE_OPTIONS", "-u", "NODE_PATH", "-u", "NODE_COMPILE_CACHE",
            "INSRC_HOME=${current.location.home}", "INSRC_INSTALLATION_ID=alternate", current.selected.node.toString(), current.selected.mcpEntry.toString()),
            insrc.getAsJsonArray("args").map { it.asString })
        servers.add("other", JsonObject().apply { addProperty("command", "other") })
        Files.writeString(config, existing.toString())
        val replacement = managed(directory.resolve("without-mcp"), "replacement")
        binding = replacement.copy(selected = replacement.selected.copy(mcpEntry = null))
        wiring.clearUnavailable(binding)
        val cleared = JsonParser.parseString(Files.readString(config)).asJsonObject.getAsJsonObject("mcpServers")
        assertFalse(cleared.has("insrc"))
        assertEquals(servers["other"], cleared["other"])

        binding = current
        wiring.onProjectOpened(context)
        binding = null
        wiring.onProjectOpened(context)
        assertEquals(cleared, JsonParser.parseString(Files.readString(config)).asJsonObject.getAsJsonObject("mcpServers"))
    }

    private fun managed(home: Path, instance: String): DaemonBinding.Managed {
        val location = InstallerLocation(home, "alternate")
        val release = "release-$instance"
        val root = home.resolve("releases/$release")
        val selected = SelectedInstallerRelease("bundle", release, home.resolve("runtimes/selected/bin/node"), root.resolve("manager.mjs"), root.resolve("out/bin/insrc-mcp.js"))
        return DaemonBinding.Managed(location, selected, InstallerDaemon(release, instance, location.endpoint))
    }

    private fun fixtureHost(): AiHostAdapter = object : AiHostAdapter {
        private val host = AiHost(AiHostKind.AI_ASSISTANT, directory.resolve("mcp.json").toString(), directory.resolve("rules.md").toString())
        override fun detectPresent() = listOf(host)
        override fun writeMcpRegistration(host: AiHost, serverEntryJson: String) = JsonMcpConfigWriter().writeInsrcServer(host.mcpConfigPath, serverEntryJson)
        override fun removeMcpRegistration(host: AiHost) = JsonMcpConfigWriter().removeInsrcServer(host.mcpConfigPath)
        override fun writeRulesBlock(host: AiHost, block: MarkerDelimitedBlock) = error("unexpected rules write")
        override fun removeRulesBlock(host: AiHost) = error("unexpected rules removal")
    }

    private class ConnectionFixture(path: Path, label: String, seen: CountDownLatch? = null, release: CountDownLatch? = null) : AutoCloseable {
        private val listener = ServerSocketChannel.open(StandardProtocolFamily.UNIX).apply {
            Files.createDirectories(path.parent)
            bind(UnixDomainSocketAddress.of(path))
        }
        private val worker = Thread.ofPlatform().daemon().start {
            try {
                listener.accept().use { channel ->
                    val line = Channels.newInputStream(channel).bufferedReader().readLine()
                    val request = JsonParser.parseString(line).asJsonObject
                    seen?.countDown()
                    release?.await(3, TimeUnit.SECONDS)
                    val response = """{"id":${request.get("id")},"result":{"fixture":"$label"}}""" + "\n"
                    val buffer = ByteBuffer.wrap(response.toByteArray())
                    while (buffer.hasRemaining()) channel.write(buffer)
                }
            } catch (_: java.io.IOException) {
                // Changing the daemon binding closes the old accepted connection.
            }
        }

        override fun close() {
            listener.close()
            worker.join(4_000)
        }
    }
}
