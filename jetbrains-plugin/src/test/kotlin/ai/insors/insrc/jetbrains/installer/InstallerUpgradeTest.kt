package ai.insors.insrc.jetbrains.installer

import com.google.gson.Gson
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.TimeUnit

class InstallerUpgradeTest {
    @TempDir lateinit var temporary: Path
    private val location by lazy { InstallerLocation(temporary.toRealPath().resolve("managed home"), "upgrade-fixture") }
    private val target = InstallerTarget("darwin", "arm64", "test-target")

    @Test
    fun `upgrade check waits for startup retries transient errors and dismisses once without a launch`() {
        val selected = release("bundle", "old")
        val offer = offer(selected)
        var observed = DaemonInstallationState(null, snapshot(InstallerStatus.STOPPED, selected), starting = true)
        var time = 0L
        var lookups = 0
        val check = StartupUpgradeChecks(location, { observed }, {
            lookups++
            when (lookups) {
                1, 2 -> throw InstallerControlException("fixture-unavailable", "Temporary disconnection")
                3 -> offer
                4 -> offer.copy(offerId = "e".repeat(64), candidateReleaseId = "replacement")
                else -> null
            }
        }, { time })
        assertNull(check.poll())
        assertEquals(0, lookups)
        observed = observed.copy(inspection = snapshot(InstallerStatus.READY, selected), starting = false)
        assertEquals(StartupUpgradeResult.Unavailable(selected, "fixture-unavailable"), check.poll())
        time += TimeUnit.SECONDS.toNanos(14)
        assertNull(check.poll())
        time += TimeUnit.SECONDS.toNanos(1)
        assertInstanceOf(StartupUpgradeResult.Unavailable::class.java, check.poll())
        time += TimeUnit.SECONDS.toNanos(29)
        assertNull(check.poll())
        time += TimeUnit.SECONDS.toNanos(1)
        val ready = assertInstanceOf(StartupUpgradeResult.Available::class.java, check.poll())
        val prompts = StartupUpgradePrompts()
        assertTrue(prompts.show(ready.selection))
        prompts.dismiss(ready.selection)
        prompts.release(ready.selection)
        assertFalse(prompts.accept(ready.selection) { fail("A dismissed offer opened a terminal") })
        assertFalse(prompts.show(ready.selection))
        time += TimeUnit.MINUTES.toNanos(10)
        assertNull(check.poll())
        assertEquals(3, lookups)

        check.recheck()
        val replacement = assertInstanceOf(StartupUpgradeResult.Available::class.java, check.poll())
        assertNotEquals(ready.selection.offer.offerId, replacement.selection.offer.offerId)
        assertTrue(prompts.show(replacement.selection))
        assertFalse(prompts.accept(ready.selection) { fail("A replacement offer inherited stale consent") })
        val candidate = release("bundle", "candidate")
        observed = observed.copy(inspection = snapshot(InstallerStatus.READY, candidate))
        assertEquals(StartupUpgradeResult.Current(candidate), check.poll())
        assertNull(check.poll())
        assertEquals(5, lookups)
    }

    @Test
    fun `accepted bundle and dev offers pass only the original exact id after fresh selection`() {
        for (mode in listOf("bundle", "dev")) {
            val selected = release(mode, "old-$mode")
            val offer = offer(selected)
            val selection = UpgradeSelection(location, selected, offer)
            val frame = temporary.resolve("frame-$mode")
            val control = control(frame)
            Files.writeString(frame, frame(selected))
            val prompts = StartupUpgradePrompts()
            assertTrue(prompts.show(selection))
            val stale = release(mode, "other-$mode")
            Files.writeString(frame, frame(stale))
            assertFalse(prompts.accept(selection) { prepareUpgradeTerminal(selection, control) != null })
            assertNull(prepareUpgradeTerminal(selection.copy(location = location.copy(installationId = "foreign")), control))
            assertThrows(IllegalArgumentException::class.java) { selection.copy(offer = offer.copy(deliveryMode = "other")) }
            Files.writeString(frame, frame(selected))
            assertTrue(prompts.accept(selection) {
                val command = requireNotNull(prepareUpgradeTerminal(selection, control) { "upgrade-$mode" })
                assertEquals(listOf("--home", location.home.toString(), "--installation-id", location.installationId,
                    "--operation-id", "upgrade-$mode", "--expected-offer-id", offer.offerId), command.arguments.drop(2))
                true
            })
            assertFalse(prompts.accept(selection) { fail("The accepted offer replayed") })
            assertFalse(prompts.show(selection))
            // A scheduled acceptance failed before any command reached a terminal.
            prompts.release(selection)
            assertTrue(prompts.show(selection))
            assertTrue(prompts.accept(selection) { true })
        }
    }

    @Test
    fun `upgrade completion joins the exact owner launch to the accepted ready candidate`() {
        val candidate = release("dev", "candidate")
        val frame = temporary.resolve("result")
        val control = control(frame)
        Files.writeString(frame, frame(candidate, "upgrade-one", "upgrade-one"))
        val observed = control.inspect("upgrade-one")
        assertEquals(InstallerOperationMatch("upgrade-one", "uncorrelated"), observed.launch)
        assertTrue(upgradeLaunchReady("upgrade-one", "candidate", observed))
        assertFalse(installLaunchReady("upgrade-one", observed))
        assertFalse(upgradeLaunchReady("upgrade-two", "candidate", observed))
        assertFalse(upgradeLaunchReady("upgrade-one", "different", observed))
        assertFalse(upgradeLaunchReady("upgrade-one", "candidate", observed.copy(status = InstallerStatus.STOPPED)))
        assertFalse(upgradeLaunchReady("upgrade-one", "candidate", observed.copy(last = observed.last!!.copy(errorCode = "upgrade-failed"))))
        assertFalse(upgradeLaunchReady("upgrade-one", "candidate", observed.copy(daemon = observed.daemon!!.copy(releaseId = "different"))))
    }

    private fun release(mode: String, id: String) = SelectedInstallerRelease(mode, id, location.home.resolve("runtimes/node"),
        location.home.resolve("releases/$id/manager.mjs"), null)

    private fun offer(selected: SelectedInstallerRelease) = InstallerOffer(
        if (selected.mode == "bundle") "b".repeat(64) else "d".repeat(64), selected.releaseId, "candidate",
        selected.mode, "insors-ai/insrc", if (selected.mode == "bundle") "stable" else "installer",
    )

    private fun snapshot(status: InstallerStatus, selected: SelectedInstallerRelease): InstallerInspection =
        InstallerInspection(status, null, selected,
            if (status == InstallerStatus.READY) InstallerDaemon(selected.releaseId, "instance", location.endpoint) else null,
            null, null, null, null, null)

    private fun frame(selected: SelectedInstallerRelease, launchId: String? = null, lastId: String? = null): String {
        val endpoint = mapOf("kind" to "unix", "address" to location.endpoint.toString(), "installationId" to location.installationId)
        val payload = mutableMapOf<String, Any>("schemaVersion" to 1, "installationId" to location.installationId,
            "target" to target, "status" to "ready", "selected" to mapOf("mode" to selected.mode, "releaseId" to selected.releaseId,
                "node" to selected.node.toString(), "managerEntry" to selected.managerEntry.toString(), "endpoint" to endpoint),
            "daemon" to mapOf("releaseId" to selected.releaseId, "instanceId" to "instance", "endpoint" to endpoint))
        if (launchId != null) payload["launch"] = mapOf("operationId" to launchId, "match" to "uncorrelated")
        if (lastId != null) payload["last"] = mapOf("operationId" to lastId, "phase" to "ready")
        return Gson().toJson(payload) + "\n"
    }

    private fun control(response: Path): InstallerControl {
        val script = response.resolveSibling(response.fileName.toString() + ".sh")
        val bytes = "#!/bin/sh\n[ \"\$1\" = --inspect ] && exec /bin/cat '$response'\nexit 8\n".toByteArray()
        Files.write(script, bytes)
        val asset = InstallerScript(script, target, HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)))
        return InstallerControl(location, { asset })
    }
}
