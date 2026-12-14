package ai.insors.insrc.jetbrains.installer

import com.google.gson.JsonObject
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.net.URLClassLoader
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class InstallerControlTest {
    @TempDir lateinit var temporary: Path
    private val location by lazy { InstallerLocation(temporary.toRealPath().resolve("home"), "selection") }
    private val target = InstallerTarget("darwin", "arm64", "test-target")
    private val release = "release-a"

    @Test
    fun `fresh selected state gates requests and rejects invalid owner snapshots`() {
        val stopped = parse(snapshot("stopped", selected = true))
        assertTrue(InstallerControl.admits(stopped, ManagerAction.START, "start-one", null))
        val busy = parse(snapshot("busy", selected = true, active = "start-one"))
        assertFalse(InstallerControl.admits(busy, ManagerAction.START, "start-other-window", null))
        val unmanaged = parse(snapshot("unmanaged"))
        assertFalse(InstallerControl.admits(unmanaged, ManagerAction.START, "start-one", null))
        val uncertain = snapshot("uncertain").apply { addProperty("code", "controller-corrupt") }
        assertFalse(InstallerControl.admits(parse(uncertain), ManagerAction.STOP, "stop-one", null))
        for (wrong in listOf(
            snapshot("stopped", selected = true).apply { addProperty("installationId", "wrong") },
            snapshot("stopped", selected = true).apply { getAsJsonObject("target").addProperty("arch", "x64") },
            snapshot("stopped", selected = true).apply { getAsJsonObject("target").addProperty("baseline", "other") },
            snapshot("ready", selected = true).apply { getAsJsonObject("daemon").addProperty("releaseId", "wrong") },
            snapshot("stopped", selected = true).apply { getAsJsonObject("selected").addProperty("node", "/usr/bin/node") },
            snapshot("stopped", selected = true).apply { getAsJsonObject("selected").getAsJsonObject("endpoint").addProperty("address", "/tmp/other.sock") },
        )) assertThrows(InstallerControlException::class.java) { parse(wrong) }
    }

    @Test
    fun `JetBrains inspection admits bundle, legacy dev, and timestamped dev selections`() {
        val observations = temporary.resolve("snapshots.json")
        val asset = fixtureInspector(observations)
        val control = InstallerControl(location, { asset })
        val legacyDirectory = location.home.resolve("releases/$release")
        val devDirectory = location.home.resolve("daemon-202402291230")
        for ((mode, directory) in listOf("bundle" to legacyDirectory, "dev" to legacyDirectory, "dev" to devDirectory)) {
            val frame = selection(mode, directory)
            Files.writeString(observations, "$frame\n")
            val observed = control.inspect()
            val selected = requireNotNull(observed.selected)
            assertEquals(mode, selected.mode)
            assertEquals(directory.resolve("manager.mjs"), selected.managerEntry)
            assertEquals(directory.resolve("out/bin/insrc-mcp.js"), selected.mcpEntry)
            assertTrue(InstallerControl.admits(observed, ManagerAction.START, "start-one", null))
        }
        val frame = selection("dev", devDirectory)
        frame.getAsJsonObject("selected").remove("mcpEntry")
        Files.writeString(observations, "$frame\n")
        val observed = control.inspect()
        assertNull(requireNotNull(observed.selected).mcpEntry)
        assertTrue(InstallerControl.admits(observed, ManagerAction.START, "start-one", null))
    }

    @Test
    fun `JetBrains inspection rejects invalid dev paths and unrelated owner frames`() {
        val observations = temporary.resolve("snapshots.json")
        val asset = fixtureInspector(observations)
        val control = InstallerControl(location, { asset })
        val directory = location.home.resolve("daemon-202402291230")
        val legacyDirectory = location.home.resolve("releases/$release")
        for (wrong in listOf(
            selection("bundle", directory),
            selection("dev", location.home.resolve("daemon-202602291230")),
            selection("dev", location.home.resolve("daemon-202402292400")),
            selection("dev", location.home.resolve("nested/daemon-202402291230")),
            selection("dev", directory).apply { getAsJsonObject("selected").addProperty("managerEntry", "$directory//manager.mjs") },
            selection("dev", directory).apply { getAsJsonObject("selected").addProperty("managerEntry", "$directory/alternate.mjs") },
            selection("dev", directory).apply { getAsJsonObject("selected").addProperty("mcpEntry", "$directory/./out/bin/insrc-mcp.js") },
            selection("dev", directory).apply { getAsJsonObject("selected").addProperty("mcpEntry", "${location.home}/releases/$release/out/bin/insrc-mcp.js") },
            selection("bundle", legacyDirectory).apply { getAsJsonObject("selected").addProperty("managerEntry", "$legacyDirectory/sub/../manager.mjs") },
            selection("bundle", legacyDirectory).apply { getAsJsonObject("selected").addProperty("managerEntry", "$legacyDirectory//manager.mjs") },
            selection("dev", legacyDirectory).apply { getAsJsonObject("selected").addProperty("mcpEntry", "$legacyDirectory/out//bin/insrc-mcp.js") },
            selection("dev", directory).apply { getAsJsonObject("selected").addProperty("node", "/usr/bin/node") },
            selection("dev", directory).apply { getAsJsonObject("selected").getAsJsonObject("endpoint").addProperty("address", "/tmp/other.sock") },
            selection("dev", directory).apply { addProperty("installationId", "wrong") },
            selection("dev", directory).apply { getAsJsonObject("target").addProperty("arch", "x64") },
            selection("dev", directory, status = "ready").apply { getAsJsonObject("daemon").addProperty("releaseId", "wrong") },
            selection("dev", directory).apply { add("launch", InstallerProtocol.obj("""{"operationId":"unrelated","match":"uncorrelated"}""")) },
        )) {
            Files.writeString(observations, "$wrong\n")
            val error = assertThrows(InstallerControlException::class.java, { control.inspect() }, wrong.toString())
            assertEquals("invalid-installer-frame", error.code)
        }
    }

    @Test
    fun `exact retry launch and immediate proof must link to the observed owner`() {
        val blocked = snapshot("blocked", selected = true, active = "upgrade-one").apply {
            add("retry", InstallerProtocol.obj("""{"kind":"upgrade","operationId":"upgrade-one"}"""))
        }
        assertTrue(InstallerControl.admits(parse(blocked), ManagerAction.RETRY_MIGRATION, "upgrade-one", null))
        assertFalse(InstallerControl.admits(parse(blocked), ManagerAction.RETRY_MIGRATION, "upgrade-two", null))

        val completed = snapshot("ready", selected = true).apply {
            add("last", InstallerProtocol.obj("""{"operationId":"first-install","phase":"ready"}"""))
            add("launch", InstallerProtocol.obj("""{"operationId":"first-install","match":"last"}"""))
        }
        assertEquals("last", parse(completed, "first-install").launch?.match)
        assertThrows(InstallerControlException::class.java) { parse(completed, "other-install") }

        val draining = snapshot("busy", selected = true, active = "drain-one").apply {
            getAsJsonObject("active").addProperty("phase", "quiescing")
            add("immediateStop", InstallerProtocol.obj("""{"operationId":"drain-one","releaseId":"$release","instanceId":"instance-one"}"""))
        }
        val proof = ImmediateStopProof("drain-one", release, "instance-one")
        val observed = parse(draining)
        assertTrue(InstallerControl.admits(observed, ManagerAction.STOP, "drain-one", proof))
        assertFalse(InstallerControl.admits(observed, ManagerAction.STOP, "drain-one", proof.copy(instanceId = "stale")))
        assertFalse(InstallerControl.admits(observed, ManagerAction.STOP, "drain-one", null))
        draining.getAsJsonObject("immediateStop").addProperty("operationId", "different")
        assertThrows(InstallerControlException::class.java) { parse(draining) }
    }

    @Test
    fun `packaged script is extracted only after verification of the target and embedded digests`() {
        val host = requireNotNull(InstallerTarget.host())
        val root = temporary.resolve("resources")
        val resources = Files.createDirectories(root.resolve("insrc/installer"))
        val scheme = "${host.first}-${host.second}"
        val bootstrap = "b".repeat(64)
        val native = "c".repeat(64)
        val script = """#!/bin/sh
case "${'$'}target" in
$scheme)
bootstrap_sha='$bootstrap'
native_sha='$native'
;;
esac
case "${'$'}1" in
  --expected-offer-id) exit 0;;
esac
""".toByteArray()
        val digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(script))
        val commit = "a".repeat(40)
        Files.write(resources.resolve("install.sh"), script)
        Files.writeString(resources.resolve("installer-assets.json"), """{"schemaVersion":1,"publication":"qualified","scriptVersion":"$release","sourceCommit":"$commit","assets":{"install.sh":{"bytes":${script.size},"sha256":"$digest"}}}""")
        val descriptor = """{"schemaVersion":2,"publication":"qualified","manifest":{"releaseId":"$release","sourceCommit":"$commit","target":{"os":"${host.first}","arch":"${host.second}","baseline":"test-target"}},"bootstrap":{"sha256":"$bootstrap"},"native":{"sha256":"$native"}}"""
        Files.writeString(resources.resolve("release.json"), descriptor)
        URLClassLoader(arrayOf(root.toUri().toURL()), null).use { loader ->
            val extracted = requireNotNull(PackagedInstaller(loader).script)
            try {
                assertArrayEquals(script, Files.readAllBytes(extracted.verifiedPath()))
                Files.writeString(extracted.path, "changed")
                assertThrows(InstallerControlException::class.java) { extracted.verifiedPath() }
                Files.writeString(resources.resolve("release.json"), descriptor.replace(native, "d".repeat(64)))
                assertThrows(InstallerControlException::class.java) { PackagedInstaller(loader).script }
            } finally {
                Files.deleteIfExists(extracted.path)
                Files.deleteIfExists(extracted.path.parent)
            }
        }
    }

    @Test
    fun `private manager finishes after its observer times out or is interrupted`() {
        val snapshots = temporary.resolve("snapshot.json")
        val requests = temporary.resolve("requests")
        val stopped = snapshot("stopped", selected = true)
        Files.writeString(snapshots, "$stopped\n")
        val asset = fixtureInspector(snapshots)
        val selected = requireNotNull(parse(stopped).selected)
        Files.createDirectories(selected.node.parent)
        Files.createDirectories(selected.managerEntry.parent)
        val node = fixtureNode()
        val nodeForShell = node.toString().replace("'", "'\"'\"'")
        Files.writeString(selected.node, "#!/bin/sh\nexec '$nodeForShell' \"\$@\"\n")
        Files.setPosixFilePermissions(selected.node, PosixFilePermissions.fromString("rwx------"))
        val manager = """
            import { readFileSync, writeFileSync, appendFileSync, renameSync } from 'node:fs';
            const input = readFileSync(0, 'utf8');
            if (input.split('\n').length !== 2 || !input.endsWith('\n')) throw Error('expected one request');
            const request = JSON.parse(input);
            if (request.protocolVersion !== 1 || request.installationId !== 'selection' ||
                process.env.INSRC_HOME !== process.argv[3] || process.env.INSRC_INSTALLATION_ID !== 'selection') throw Error('wrong selection');
            appendFileSync(${quoted(requests)}, request.operationId + '\n');
            const result = { protocolVersion: 1, operationId: request.operationId, kind: 'result', retryable: false,
              state: { operationId: request.operationId, phase: 'ready' } };
            if (request.action === 'check-upgrade') {
              result.state.message = JSON.stringify({ offer: { offerId: 'a'.repeat(64), installationId: 'selection',
                currentReleaseId: '${release}', candidateReleaseId: 'release-b', delivery: { mode: 'bundle', repository: 'insors-ai/insrc', channel: 'stable' } } });
            } else {
              if (request.action !== 'start') throw Error('wrong action');
              await new Promise(resolve => setTimeout(resolve, 1000));
              const snapshot = ${snapshot("ready", selected = true)};
              snapshot.last = { operationId: request.operationId, phase: 'ready' };
              writeFileSync(${quoted(snapshots)} + '.next', JSON.stringify(snapshot) + '\n');
              renameSync(${quoted(snapshots)} + '.next', ${quoted(snapshots)});
            }
            console.log(JSON.stringify(result));
        """.trimIndent()
        Files.writeString(selected.managerEntry, manager)
        val firstObserver = InstallerControl(location, { asset }, managerTimeoutMs = 500)
        assertEquals("release-b", firstObserver.checkUpgrade("lookup", selected)?.candidateReleaseId)
        val timeout = assertThrows(InstallerControlException::class.java) { firstObserver.execute(ManagerAction.START, "timed-out", selected) }
        assertEquals("installer-observation-timeout", timeout.code)
        assertTrue(Files.readAllLines(requests).contains("timed-out"), "the subprocess accepted the request before timeout")

        val reloaded = InstallerControl(location, { asset })
        await { reloaded.inspect().last?.operationId == "timed-out" }
        Files.writeString(snapshots, "$stopped\n")
        Executors.newSingleThreadExecutor().use { worker ->
            val observer = worker.submit { reloaded.execute(ManagerAction.START, "interrupted", selected) }
            await { Files.readAllLines(requests).contains("interrupted") }
            assertTrue(observer.cancel(true))
        }
        await { InstallerControl(location, { asset }).inspect().last?.operationId == "interrupted" }
        assertEquals(listOf("lookup", "timed-out", "interrupted"), Files.readAllLines(requests))
    }

    @Test
    fun `manager diagnostics stay bounded without an observer and reopen reaps only retired spools`() {
        val original = InstallerDiagnostics(temporary)
        val observation = original.create()
        val directory = observation.directory
        for (name in listOf("stdout", "stderr")) {
            Files.createFile(directory.resolve(name), PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
        }
        val finish = temporary.resolve("finish")
        val didFinish = temporary.resolve("did-finish")
        val manager = temporary.resolve("manager.mjs")
        Files.writeString(manager, """
            import { existsSync, writeFileSync } from 'node:fs';
            import { setTimeout as delay } from 'node:timers/promises';
            process.stdout.write('a'.repeat(16384));
            process.stderr.write('b'.repeat(16384));
            for (let i = 0; i < 300 && !existsSync(${quoted(finish)}); i++) await delay(25);
            if (existsSync(${quoted(finish)})) writeFileSync(${quoted(didFinish)}, 'done');
        """.trimIndent())
        val bound = 4096
        val writer = ProcessBuilder(InstallerDiagnostics.command(listOf(fixtureNode().toString(), manager.toString()), directory, bound))
            .redirectOutput(ProcessBuilder.Redirect.DISCARD)
            .redirectError(ProcessBuilder.Redirect.DISCARD)
            .start()
        try {
            await { Files.size(directory.resolve("stdout")) == bound.toLong() && Files.size(directory.resolve("stderr")) == bound.toLong() }
            // Emulate IDE exit by losing the lock and the original observer, without touching the processes.
            observation.close()
            InstallerDiagnostics(temporary).reap()
            assertTrue(Files.isDirectory(directory))
            assertFalse(Files.exists(directory.resolve("retired")))

            Files.writeString(finish, "finish")
            assertTrue(writer.waitFor(8, TimeUnit.SECONDS))
            assertEquals(1, writer.exitValue(), "truncated output cannot certify command success")
            assertTrue(Files.exists(didFinish), "the owner ran to completion after observation ended")
            assertEquals(bound.toLong(), Files.size(directory.resolve("stdout")))
            assertEquals(bound.toLong(), Files.size(directory.resolve("stderr")))
            InstallerDiagnostics(temporary).reap()
            assertFalse(Files.exists(directory))
        } finally {
            observation.close()
            if (!Files.exists(finish)) Files.writeString(finish, "finish")
            assertTrue(writer.waitFor(8, TimeUnit.SECONDS))
        }
    }

    private fun fixtureNode(): Path = (System.getenv("INSRC_FIXTURE_NODE")?.let(Path::of) ?: System.getenv("PATH").split(File.pathSeparator)
        .map { Path.of(it).resolve("node") }.first { Files.isExecutable(it) }).toRealPath()

    private fun fixtureInspector(snapshots: Path): InstallerScript {
        val inspector = temporary.resolve("inspect.sh")
        val input = snapshots.toString().replace("'", "'\"'\"'")
        val script = "#!/bin/sh\nexec /bin/cat '$input'\n".toByteArray()
        Files.write(inspector, script)
        return InstallerScript(inspector, target, HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(script)))
    }

    private fun await(predicate: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(8)
        while (System.nanoTime() < deadline) {
            if (predicate()) return
            Thread.sleep(25)
        }
        throw AssertionError("The expected fixture state did not appear")
    }

    private fun quoted(path: Path) = com.google.gson.JsonPrimitive(path.toString()).toString()

    private fun parse(json: JsonObject, launch: String? = null) = InstallerProtocol.installation(json.toString(), location, target, launch)

    private fun selection(mode: String, directory: Path, status: String = "stopped"): JsonObject =
        snapshot(status, selected = true).apply {
            getAsJsonObject("selected").apply {
                addProperty("mode", mode)
                addProperty("managerEntry", directory.resolve("manager.mjs").toString())
                addProperty("mcpEntry", directory.resolve("out/bin/insrc-mcp.js").toString())
            }
        }

    private fun snapshot(status: String, selected: Boolean = false, active: String? = null): JsonObject {
        val endpoint = """{"kind":"unix","address":${quoted(location.endpoint)},"installationId":"selection"}"""
        return InstallerProtocol.obj("""{"schemaVersion":1,"installationId":"selection","status":"$status",
            "target":{"os":"${target.os}","arch":"${target.arch}","baseline":"${target.baseline}"}}""").apply {
            if (selected) add("selected", InstallerProtocol.obj("""{"mode":"bundle","releaseId":"$release","node":${quoted(location.home.resolve("runtimes/test/bin/node"))},
                "managerEntry":${quoted(location.home.resolve("releases/$release/manager.mjs"))},"endpoint":$endpoint}"""))
            if (status == "ready") add("daemon", InstallerProtocol.obj("""{"releaseId":"$release","instanceId":"instance-one","endpoint":$endpoint}"""))
            if (active != null) add("active", InstallerProtocol.obj("""{"operationId":"$active","phase":"preparing"}"""))
        }
    }
}
