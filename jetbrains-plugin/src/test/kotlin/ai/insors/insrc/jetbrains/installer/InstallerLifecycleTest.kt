package ai.insors.insrc.jetbrains.installer

import com.google.gson.Gson
import com.google.gson.JsonObject
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class InstallerLifecycleTest {
    @TempDir lateinit var temporary: Path

    @Test
    fun `lifecycle success joins the exact owner operation and a restart requires a new incarnation`() {
        val fixture = OwnerFixture(temporary.toRealPath())
        val ready = fixture.snapshot(InstallerStatus.READY)
        val stopped = fixture.snapshot(InstallerStatus.STOPPED)
        val restart = requireNotNull(prepareLifecycle(DaemonInstallationState(null, ready), ManagerAction.RESTART) { "restart" })
        val start = requireNotNull(prepareLifecycle(DaemonInstallationState(null, stopped), ManagerAction.START) { "start" })
        val stop = requireNotNull(prepareLifecycle(DaemonInstallationState(null, ready), ManagerAction.STOP) { "stop" })
        assertNull(prepareLifecycle(DaemonInstallationState(null, ready), ManagerAction.START))
        assertNull(prepareLifecycle(DaemonInstallationState(null, stopped), ManagerAction.STOP))
        assertFalse(restart.stillAdmitted(ready.copy(daemon = ready.daemon!!.copy(instanceId = "replacement"))))
        val last = InstallerOperation("restart", "ready", null)
        assertFalse(lifecycleVerified(restart, null, ready.copy(last = last)))
        val restarted = ready.copy(last = last, daemon = ready.daemon.copy(instanceId = "replacement"))
        assertTrue(lifecycleVerified(restart, null, restarted))
        assertFalse(lifecycleVerified(start, null, restarted))
        assertTrue(lifecycleVerified(start, null, restarted.copy(last = last.copy(operationId = "start"))))
        assertFalse(lifecycleVerified(stop, null, stopped))
        assertTrue(lifecycleVerified(stop, null, stopped.copy(last = InstallerOperation("stop", "stopped", null))))
    }

    @Test
    fun `retry migration sends the eligible operation and verifies the owner selected candidate`() {
        val fixture = OwnerFixture(temporary.toRealPath())
        val hook = InstallerHook("graph-format", "1", "run")
        val blocked = InstallerOperation("failed-upgrade", "blocked", "migration-hook-failed", hook)
        val state = fixture.snapshot(InstallerStatus.BLOCKED).copy(active = blocked, retry = InstallerRetry("upgrade", blocked.operationId))
        fixture.publish(state)
        val observed = fixture.control.inspect()
        assertEquals(hook, observed.active?.hook)
        assertEquals("Operation failed-upgrade · blocked · migration-hook-failed · Hook graph-format@1 (run)", ownerOperationDetail(observed.active!!))
        val retry = requireNotNull(prepareLifecycle(DaemonInstallationState(null, observed), ManagerAction.RETRY_MIGRATION) {
            error("Retry must preserve the recorded owner identity")
        })
        assertNull(prepareLifecycle(DaemonInstallationState(null, observed.copy(retry = InstallerRetry("install-cleanup", blocked.operationId))), ManagerAction.RETRY_MIGRATION))
        fixture.publish(state.copy(retry = InstallerRetry("upgrade", "other"), active = blocked.copy(operationId = "other")))
        assertEquals("selection-changed", assertThrows(InstallerControlException::class.java) { retry.execute(fixture.control) }.code)
        assertEquals(emptyList<JsonObject>(), fixture.requests())
        fixture.publish(state)
        val result = retry.execute(fixture.control)
        assertEquals("candidate", result.state.candidateId)
        assertEquals("failed-upgrade", fixture.requests().single()["operationId"].asString)
        assertEquals("retry-migration", fixture.requests().single()["action"].asString)
        assertTrue(lifecycleVerified(retry, result, fixture.control.inspect()))
        assertFalse(lifecycleVerified(retry, null, fixture.control.inspect()))
        assertFalse(lifecycleVerified(retry, result.copy(state = result.state.copy(candidateId = "other")), fixture.control.inspect()))
    }

    @Test
    fun `graceful default remains active until verified exit and only exact confirmed drain reaches immediate dispatch`() {
        for (exposeProof in listOf(false, true)) {
            val fixture = OwnerFixture(Files.createDirectory(temporary.toRealPath().resolve("proof-$exposeProof")), exposeProof)
            val executor = Executors.newSingleThreadExecutor()
            try {
                fixture.publish(fixture.snapshot(InstallerStatus.READY))
                val graceful = requireNotNull(prepareLifecycle(DaemonInstallationState(null, fixture.control.inspect()), ManagerAction.STOP) { "drain" })
                val operation = executor.submit<InstallerManagerEvent> { graceful.execute(fixture.control) }
                val draining = awaitDrain(fixture.control)
                assertFalse(operation.isDone)
                assertEquals("graceful", fixture.requests().single()["shutdownMode"].asString)
                val proof = ImmediateStopProof("drain", "old", "incumbent")
                val visible = DaemonInstallationState(null, draining)
                if (exposeProof) {
                    var asked = 0
                    assertTrue(offerImmediateStop(visible, proof, confirm = { asked++; false }) { fail<Unit>("Cancelled confirmation dispatched a request") })
                    assertEquals(1, asked)
                    assertEquals(1, fixture.requests().size)
                    val stale = assertThrows(InstallerControlException::class.java) {
                        offerImmediateStop(visible, proof, confirm = {
                            fixture.publish(draining.copy(daemon = draining.daemon!!.copy(instanceId = "different"),
                                immediateStop = proof.copy(instanceId = "different")))
                            true
                        }) { it.execute(fixture.control) }
                    }
                    assertEquals("selection-changed", stale.code)
                    assertEquals(1, fixture.requests().size)
                    fixture.publish(draining)
                    assertTrue(offerImmediateStop(visible, proof, confirm = { asked++; true }) { confirmed ->
                        val ack = confirmed.execute(fixture.control)
                        assertEquals("progress", ack.kind)
                        assertEquals("quiescing", ack.state.phase)
                        assertFalse(lifecycleVerified(confirmed, ack, fixture.control.inspect()))
                    })
                    assertEquals(2, asked)
                    assertEquals(listOf("drain", "drain"), fixture.requests().map { it["operationId"].asString })
                    assertEquals(listOf("graceful", "immediate"), fixture.requests().map { it["shutdownMode"].asString })
                } else {
                    assertFalse(offerImmediateStop(visible, proof, confirm = { fail("Absent proof offered a confirmation") }) {
                        fail<Unit>("Absent proof sent an immediate request")
                    })
                    assertEquals(1, fixture.requests().size)
                }
                assertFalse(lifecycleVerified(graceful, null, fixture.control.inspect()))
                fixture.releaseDrain()
                val event = operation.get(10, TimeUnit.SECONDS)
                assertTrue(lifecycleVerified(graceful, event, fixture.control.inspect()))
            } finally {
                fixture.releaseDrain()
                executor.shutdown()
                assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS))
            }
        }
    }

    private fun awaitDrain(control: InstallerControl): InstallerInspection {
        repeat(10) {
            val seen = control.inspect()
            if (seen.active?.phase == "quiescing") return seen
            Thread.sleep(LIFECYCLE_OBSERVATION_INTERVAL_MS)
        }
        error("The owner never advertised the graceful drain")
    }

    private class OwnerFixture(root: Path, proofAvailable: Boolean = false) {
        private val location = InstallerLocation(Files.createDirectory(root.resolve("home")), "lifecycle-fixture")
        private val target = requireNotNull(InstallerTarget.host()).let { (os, arch) -> InstallerTarget(os, arch, "test-target") }
        private val state = root.resolve("state.json")
        private val requests = root.resolve("requests.ndjson")
        private val released = root.resolve("released")
        private val gson = Gson()
        private val old = release("old")
        private val candidate = release("candidate")
        val control: InstallerControl

        init {
            Files.createDirectories(old.node.parent)
            val node = (System.getenv("INSRC_FIXTURE_NODE")?.let(Path::of) ?: System.getenv("PATH").split(File.pathSeparator)
                .map { Path.of(it).resolve("node") }.first(Files::isExecutable)).toRealPath()
            Files.writeString(old.node, "#!/bin/sh\nexec '${node.toString().replace("'", "'\\''")}' \"\$@\"\n")
            Files.setPosixFilePermissions(old.node, PosixFilePermissions.fromString("rwx------"))
            val script = root.resolve("inspect.sh")
            val bytes = "#!/bin/sh\n[ \"\$1\" = --inspect ] && exec /bin/cat '$state'\nexit 7\n".toByteArray()
            Files.write(script, bytes)
            val asset = InstallerScript(script, target, HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)))
            control = InstallerControl(location, { asset })
            Files.createDirectories(old.managerEntry.parent)
            val quiescing = InstallerOperation("drain", "quiescing", null)
            val proof = if (proofAvailable) ImmediateStopProof("drain", "old", "incumbent") else null
            val draining = frame(snapshot(InstallerStatus.BUSY).copy(active = quiescing, immediateStop = proof))
            val stopped = frame(snapshot(InstallerStatus.STOPPED).copy(last = InstallerOperation("drain", "stopped", null)))
            val retried = frame(snapshot(InstallerStatus.READY, candidate).copy(last = InstallerOperation("failed-upgrade", "ready", null)))
            Files.writeString(old.managerEntry, """
                import { readFileSync, writeFileSync, appendFileSync, renameSync, existsSync } from 'node:fs';
                const request = JSON.parse(readFileSync(0, 'utf8'));
                if (request.installationId !== ${gson.toJson(location.installationId)}) throw Error('wrong installation');
                const id = request.operationId;
                const state = ${gson.toJson(state.toString())};
                const publish = value => {
                  writeFileSync(state + '.next', JSON.stringify(value) + '\n');
                  renameSync(state + '.next', state);
                };
                const event = (kind, phase, extra = {}) => console.log(JSON.stringify({protocolVersion:1,operationId:id,kind,
                  retryable:false,state:{operationId:id,phase,...extra}}));
                appendFileSync(${gson.toJson(requests.toString())}, JSON.stringify(request) + '\n');
                if (request.action === 'retry-migration' && id === 'failed-upgrade') {
                  publish($retried); event('result', 'ready', {candidateId:'candidate'});
                } else if (request.action === 'stop' && id === 'drain' && request.shutdownMode === 'graceful') {
                  publish($draining); event('progress', 'quiescing');
                  while (!existsSync(${gson.toJson(released.toString())})) await new Promise(resolve => setTimeout(resolve, 20));
                  publish($stopped); event('result', 'stopped');
                } else if (request.action === 'stop' && id === 'drain' && request.shutdownMode === 'immediate') {
                  event('progress', 'quiescing');
                } else throw Error('unexpected lifecycle request');
            """.trimIndent())
        }

        fun publish(snapshot: InstallerInspection) { Files.writeString(state, frame(snapshot) + "\n") }
        fun releaseDrain() { Files.writeString(released, "release") }
        fun requests(): List<JsonObject> = if (Files.exists(requests)) Files.readAllLines(requests).map(InstallerProtocol::obj) else emptyList()

        fun snapshot(status: InstallerStatus, selected: SelectedInstallerRelease = old): InstallerInspection = InstallerInspection(
            status, null, selected, if (status == InstallerStatus.READY || status == InstallerStatus.BUSY)
                InstallerDaemon(selected.releaseId, "incumbent", location.endpoint) else null, null, null, null, null, null,
        )

        private fun release(id: String) = SelectedInstallerRelease("bundle", id, location.home.resolve("runtimes/node"),
            location.home.resolve("releases/$id/manager.mjs"), null)

        private fun frame(value: InstallerInspection): String {
            val endpoint = mapOf("kind" to "unix", "address" to location.endpoint.toString(), "installationId" to location.installationId)
            val selected = requireNotNull(value.selected)
            val fields = mutableMapOf<String, Any>("schemaVersion" to 1, "installationId" to location.installationId, "target" to target,
                "status" to value.status.name.lowercase(), "selected" to mapOf("mode" to selected.mode, "releaseId" to selected.releaseId,
                    "node" to selected.node.toString(), "managerEntry" to selected.managerEntry.toString(), "endpoint" to endpoint))
            value.daemon?.let { fields["daemon"] = mapOf("releaseId" to it.releaseId, "instanceId" to it.instanceId, "endpoint" to endpoint) }
            value.active?.let { fields["active"] = it }
            value.last?.let { fields["last"] = it }
            value.retry?.let { fields["retry"] = it }
            value.immediateStop?.let { fields["immediateStop"] = it }
            return gson.toJson(fields)
        }
    }
}
