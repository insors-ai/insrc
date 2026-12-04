package ai.insors.insrc.jetbrains.installer

import ai.insors.insrc.jetbrains.daemon.DaemonRpc
import ai.insors.insrc.jetbrains.daemon.DaemonResult
import ai.insors.insrc.jetbrains.daemon.DaemonUnavailableException
import ai.insors.insrc.jetbrains.daemon.SelectedDaemonRpc
import com.google.gson.JsonParser
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.Channels
import java.nio.channels.ServerSocketChannel
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

class InstallerStartupTest {
    private val location = InstallerLocation(Path.of("/tmp/insrc-jb-startup-fixture"), "fixture")
    private val selected = SelectedInstallerRelease("bundle", "release-one", location.home.resolve("runtimes/node"),
        location.home.resolve("releases/release-one/manager.mjs"), null)

    @Test
    fun `project startup starts a verified stopped daemon once and follows later ready instances`() {
        Executors.newSingleThreadScheduledExecutor().use { observation ->
            Executors.newSingleThreadExecutor().use { worker ->
                val starts = AtomicInteger()
                val snapshot = AtomicReference(seen(InstallerStatus.UNCERTAIN, "inspection-uncertain"))
                InstallerStartup(location, snapshot::get, {
                    assertEquals(selected, it)
                    starts.incrementAndGet()
                    snapshot.set(ready("started"))
                }, observation, worker, pollMs = 25).use { startup ->
                    startup.activate()
                    await { startup.state.diagnostic == "inspection-uncertain" }
                    snapshot.set(seen(InstallerStatus.STOPPED))
                    repeat(5) { startup.activate() }
                    await { (startup.state.binding as? DaemonBinding.Managed)?.daemon?.instanceId == "started" && !startup.state.starting }
                    assertEquals(1, starts.get())

                    snapshot.set(ready("replacement"))
                    await { (startup.state.binding as? DaemonBinding.Managed)?.daemon?.instanceId == "replacement" }
                    snapshot.set(seen(InstallerStatus.STOPPED))
                    await { startup.state.inspection?.status == InstallerStatus.STOPPED }
                    assertNull(startup.state.binding)
                    assertEquals(1, starts.get(), "a later stop must not trigger startup again")
                }
                InstallerStartup(location, { ready("already-running") }, { starts.incrementAndGet() }, observation, worker, pollMs = 25).use {
                    it.activate()
                    await { it.state.binding is DaemonBinding.Managed }
                    assertEquals(1, starts.get(), "readiness already present must not send a start command")
                }
            }
        }
    }

    @Test
    fun `only explicitly legacy states permit ordinary fallback and active work receives no new start`() {
        Executors.newSingleThreadScheduledExecutor().use { observation ->
            val snapshot = AtomicReference(seen(InstallerStatus.BUSY))
            val starts = AtomicInteger()
            InstallerStartup(location, snapshot::get, { starts.incrementAndGet() }, observation, observation, pollMs = 25).use { startup ->
                startup.activate()
                for (status in listOf(InstallerStatus.BUSY, InstallerStatus.BLOCKED, InstallerStatus.UNCERTAIN, InstallerStatus.MISSING, InstallerStatus.STOPPED)) {
                    snapshot.set(seen(status))
                    await { startup.state.inspection?.status == status }
                    assertNull(startup.state.binding)
                    assertEquals(0, starts.get())
                }
                snapshot.set(seen(InstallerStatus.UNMANAGED))
                await { startup.state.binding is DaemonBinding.Legacy }
                assertEquals(location.endpoint, startup.state.binding?.endpoint)
                snapshot.set(ready("verified-after-legacy"))
                await { startup.state.binding is DaemonBinding.Managed }
            }
        }
    }

    @Test
    fun `managed reads and writes use only the selected socket when the legacy fixture is also reachable`() {
        val home = Files.createTempDirectory(Path.of("/tmp"), "insrc-jb-homes-")
        val default = configuredInstallerLocation(home) { null }
        val explicit = mapOf("INSRC_HOME" to home.resolve("managed").toString(), "INSRC_INSTALLATION_ID" to "alternate")
        val active = configuredInstallerLocation(home, explicit::get)
        val release = selected.copy(node = active.home.resolve("runtimes/node"), managerEntry = active.home.resolve("releases/release-one/manager.mjs"))
        val snapshot = AtomicReference(ready("managed-instance").copy(selected = release,
            daemon = InstallerDaemon(release.releaseId, "managed-instance", active.endpoint)))
        try {
            assertEquals(home.resolve(".insrc/daemon.sock"), default.endpoint)
            assertEquals("alternate", active.installationId)
            SocketFixture("v2", default.endpoint).use { legacy -> SocketFixture("selected", active.endpoint).use { managed ->
                Executors.newSingleThreadScheduledExecutor().use { scheduler ->
                    InstallerStartup(active, snapshot::get, { throw AssertionError("A ready daemon cannot autostart") }, scheduler, scheduler, pollMs = 25).use { startup ->
                        startup.activate()
                        await { startup.state.binding is DaemonBinding.Managed }
                        val rpc = SelectedDaemonRpc({ startup.state.binding })
                        val legacyRpc = SelectedDaemonRpc({ DaemonBinding.Legacy(default.endpoint) })
                        assertEquals("v2", legacyRpc.call("daemon.status", emptyMap()).data["fixture"])
                        assertEquals("selected", rpc.call("daemon.status", emptyMap()).data["fixture"])
                        assertEquals("selected", rpc.call("repo.settings.set", mapOf("value" to "test")).data["fixture"])
                        snapshot.set(seen(InstallerStatus.UNCERTAIN, "controller-corrupt"))
                        await { startup.state.binding == null }
                        assertThrows(DaemonUnavailableException::class.java) { rpc.call("daemon.status", emptyMap()) }
                        assertEquals(listOf("daemon.status"), legacy.calls.toList())
                        assertEquals(listOf("daemon.status", "repo.settings.set"), managed.calls.toList())
                    }
                }
            } }
        } finally {
            home.toFile().deleteRecursively()
        }
    }

    @Test
    fun `competing project activations cannot start an installation before corrupt inspection recovers`() {
        val directory = Files.createTempDirectory("insrc-jb-admit-")
        try {
            val inspectFile = directory.resolve("inspect.sh")
            val output = directory.resolve("observation")
            val script = "#!/bin/sh\nexec /bin/cat '${output}'\n".toByteArray()
            Files.write(inspectFile, script)
            Files.writeString(output, "{malformed}\n")
            val target = InstallerTarget("darwin", "arm64", "test-target")
            val asset = InstallerScript(inspectFile, target, HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(script)))
            val control = InstallerControl(location, { asset })
            val admissions = AtomicInteger()
            val startAllowed = CountDownLatch(1)
            val competingWindows = CountDownLatch(4)
            Executors.newSingleThreadScheduledExecutor().use { observations ->
                Executors.newSingleThreadExecutor().use { manager ->
                    InstallerStartup(location, { control.inspect() }, {
                        assertEquals(selected, it)
                        admissions.incrementAndGet()
                        startAllowed.await(3, TimeUnit.SECONDS)
                    }, observations, manager, pollMs = 25).use { startup ->
                        Executors.newFixedThreadPool(4).use { windows ->
                            repeat(4) {
                                windows.execute {
                                    startup.activate()
                                    competingWindows.countDown()
                                }
                            }
                            assertTrue(competingWindows.await(2, TimeUnit.SECONDS))
                            await { startup.state.diagnostic == "invalid-installer-frame" }
                            assertNull(startup.state.binding)
                            assertEquals(0, admissions.get())
                            val stopped = InstallerProtocol.obj("""
                                {"schemaVersion":1,"installationId":"fixture","target":{"os":"darwin","arch":"arm64","baseline":"test-target"},
                                 "status":"stopped","selected":{"mode":"bundle","releaseId":"${selected.releaseId}",
                                 "node":"${selected.node}","managerEntry":"${selected.managerEntry}",
                                 "endpoint":{"kind":"unix","installationId":"fixture","address":"${location.endpoint}"}}}
                            """.trimIndent())
                            Files.writeString(output, "$stopped\n")
                            await { admissions.get() == 1 && startup.state.starting }
                            val busy = stopped.deepCopy().apply {
                                addProperty("status", "busy")
                                add("active", InstallerProtocol.obj("""{"operationId":"accepted","phase":"activating"}"""))
                            }
                            Files.writeString(output, "$busy\n")
                            repeat(4) { windows.execute(startup::activate) }
                            await { startup.state.inspection?.status == InstallerStatus.BUSY }
                            assertEquals(1, admissions.get())
                            startAllowed.countDown()
                        }
                    }
                }
            }
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun `a late RPC reply cannot replace a new verified daemon binding`() {
        val prior = DaemonBinding.Managed(location, selected, InstallerDaemon(selected.releaseId, "prior", location.endpoint))
        val replacement = prior.copy(daemon = prior.daemon.copy(instanceId = "replacement"))
        val binding = AtomicReference<DaemonBinding?>(prior)
        val sent = AtomicInteger()
        val rpc = SelectedDaemonRpc(binding::get) {
            object : DaemonRpc {
                override fun call(method: String, params: Map<String, Any?>): DaemonResult {
                    sent.incrementAndGet()
                    binding.set(replacement)
                    return DaemonResult(ok = true)
                }
            }
        }
        val exception = assertThrows(DaemonUnavailableException::class.java) { rpc.call("repo.settings.set", emptyMap()) }
        assertTrue(exception.requestWritten)
        assertEquals(1, sent.get())
    }

    private fun ready(instance: String) = seen(InstallerStatus.READY).copy(
        daemon = InstallerDaemon(selected.releaseId, instance, location.endpoint),
    )

    private fun seen(status: InstallerStatus, code: String? = null) = InstallerInspection(status, code,
        selected.takeIf { status in setOf(InstallerStatus.STOPPED, InstallerStatus.READY, InstallerStatus.BUSY, InstallerStatus.BLOCKED) },
        daemon = null, active = null, last = null, launch = null, retry = null, immediateStop = null)

    private fun await(predicate: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(3)
        while (!predicate()) {
            if (System.nanoTime() >= deadline) throw AssertionError("The expected daemon binding did not appear")
            Thread.sleep(10)
        }
    }

    private class SocketFixture(private val id: String, private val path: Path) : AutoCloseable {
        val calls = CopyOnWriteArrayList<String>()
        private val listener = ServerSocketChannel.open(StandardProtocolFamily.UNIX).apply {
            Files.createDirectories(path.parent)
            bind(UnixDomainSocketAddress.of(path))
        }
        private val worker = Thread.ofPlatform().daemon().start {
            try {
                while (listener.isOpen) listener.accept().use { channel ->
                    val line = Channels.newInputStream(channel).bufferedReader().readLine()
                    val request = JsonParser.parseString(line).asJsonObject
                    calls.add(request.get("method").asString)
                    val response = """{"id":${request.get("id")},"result":{"fixture":"$id"}}""" + "\n"
                    val buffer = ByteBuffer.wrap(response.toByteArray())
                    while (buffer.hasRemaining()) channel.write(buffer)
                }
            } catch (_: java.nio.channels.ClosedChannelException) {
                // Fixture shutdown closes the listening socket.
            }
        }

        override fun close() {
            listener.close()
            worker.join(2_000)
            Files.deleteIfExists(path)
        }
    }
}
