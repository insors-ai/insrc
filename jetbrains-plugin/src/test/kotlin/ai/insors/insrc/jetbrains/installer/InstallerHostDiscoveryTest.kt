package ai.insors.insrc.jetbrains.installer

import com.intellij.notification.Notification
import com.intellij.notification.NotificationType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import javax.swing.JPanel
import javax.swing.JScrollPane
import javax.swing.JTextArea

class InstallerHostDiscoveryTest {
    @Test
    fun `timed out UI work cannot run from the event queue later`() {
        val deadline = InstallerHostDriver.DiscoveryDeadline(timeoutMs = 100)
        val queue = mutableListOf<Runnable>()
        var ran = false
        val failure = assertThrows(IllegalStateException::class.java) {
            deadline.dispatch("upgrade offer", { queue.add(it) }) { ran = true }
        }
        assertEquals("JetBrains installer discovery exceeded 100 ms while waiting for upgrade offer", failure.message)
        queue.single().run()
        assertFalse(ran)
    }

    @Test
    fun `dispatch passes through a command failure`() {
        val deadline = InstallerHostDriver.DiscoveryDeadline()
        val cause = IllegalArgumentException("installer action failed")
        val failure = assertThrows(IllegalStateException::class.java) {
            deadline.dispatch("install command", Runnable::run) { throw cause }
        }
        assertEquals("JetBrains installer discovery failed during install command: installer action failed", failure.message)
        assertEquals(cause, failure.cause)
    }

    @Test
    fun `completed offer discovery and terminal capture share a deadline`() {
        var now = 0L
        val deadline = InstallerHostDriver.DiscoveryDeadline(nanoTime = { now })
        now = TimeUnit.SECONDS.toNanos(29)
        assertEquals("successor", deadline.await("offer") { "successor" })
        now = TimeUnit.SECONDS.toNanos(30)
        val failure = assertThrows(IllegalStateException::class.java) {
            deadline.await<String>("a new native upgrade terminal") { "late terminal" }
        }
        assertEquals("JetBrains installer discovery exceeded 30000 ms while waiting for a new native upgrade terminal", failure.message)
    }

    @Test
    fun `startup selection waits for the verified predecessor binding`() {
        val location = InstallerLocation(Path.of("/tmp/insrc-qualification"))
        val predecessor = readySelection(location, "predecessor")
        val observations = listOf(
            readySelection(location, "foreign"),
            predecessor.copy(binding = null),
            predecessor.copy(starting = true),
            predecessor,
        ).iterator()

        val seen = InstallerHostDriver.DiscoveryDeadline().awaitStartupSelection(
            "upgrade selection (READY)", location, InstallerStatus.READY, "predecessor", observations::next,
        )

        assertEquals(predecessor.inspection, seen)
        assertFalse(observations.hasNext())
    }

    @Test
    fun `wrong startup binding times out with the last verified observation`() {
        val location = InstallerLocation(Path.of("/tmp/insrc-qualification"))
        val otherLocation = InstallerLocation(Path.of("/tmp/other-qualification"))
        val wrong = readySelection(otherLocation, "predecessor").copy(diagnostic = "foreign-endpoint")
        var now = 0L
        var reads = 0
        val deadline = InstallerHostDriver.DiscoveryDeadline(nanoTime = { now })

        val failure = assertThrows(IllegalStateException::class.java) {
            deadline.awaitStartupSelection("upgrade selection (READY)", location, InstallerStatus.READY, "predecessor") {
                if (++reads == 2) now = TimeUnit.SECONDS.toNanos(30)
                wrong
            }
        }

        assertEquals("JetBrains installer discovery exceeded 30000 ms while waiting for upgrade selection (READY). " +
            "Last packaged startup observation: status=READY, release=predecessor, diagnostic=foreign-endpoint", failure.message)
        assertEquals(2, reads)
    }

    private fun readySelection(location: InstallerLocation, releaseId: String): DaemonInstallationState {
        val selected = SelectedInstallerRelease("dev", releaseId, location.home.resolve("node"), location.home.resolve("manager.mjs"), null)
        val daemon = InstallerDaemon(releaseId, "instance-$releaseId", location.endpoint)
        return DaemonInstallationState(DaemonBinding.Managed(location, selected, daemon),
            InstallerInspection(InstallerStatus.READY, null, selected, daemon, null, null, null, null, null))
    }

    @Test
    fun `a packaged terminal preparation rejection reports immediately but a retrying lookup warning does not`() {
        val stage = "accepting the upgrade offer"
        val retry = Notification("insrc", "", "Could not check for an insrc upgrade (timeout). The check will retry.", NotificationType.WARNING)
        InstallerHostDriver.rejectInstallerPreparation(stage, listOf(retry))
        val rejection = "The selected installation changed. Review a fresh upgrade offer."
        val failure = assertThrows(IllegalStateException::class.java) {
            InstallerHostDriver.rejectInstallerPreparation(stage, listOf(Notification("insrc", "", rejection, NotificationType.WARNING), retry))
        }
        assertEquals("JetBrains installer rejected $stage: $rejection", failure.message)
    }

    @Test
    fun `an informational busy rejection reports immediately`() {
        val stage = "accepting the upgrade offer"
        val rejection = "Finish the current installer command before upgrading."
        val failure = assertThrows(IllegalStateException::class.java) {
            InstallerHostDriver.rejectInstallerPreparation(stage, listOf(Notification("insrc", "", rejection, NotificationType.INFORMATION)))
        }
        assertEquals("JetBrains installer rejected $stage: $rejection", failure.message)
    }

    @Test
    fun `terminal unavailable dialog reports the reason without the manual command`() {
        val content = JPanel()
        val message = "The native Terminal is unavailable. Run this verified command in a local terminal:"
        content.add(JScrollPane(JTextArea("$message\n\nmanual installer command")))
        assertEquals("The native Terminal is unavailable", InstallerHostDriver.terminalUnavailableReason("insrc Installer", content))
        assertNull(InstallerHostDriver.terminalUnavailableReason("Other installer", content))
        assertNull(InstallerHostDriver.terminalUnavailableReason("insrc Installer", JPanel()))
    }

    @Test
    fun `only a new installer tab can end terminal discovery`() {
        val previousInstaller = Any()
        val installer = Any()
        val tabs = listOf("insrc Installer" to previousInstaller, "Local Terminal" to Any())
        assertNull(InstallerHostDriver.newInstallerWidget(listOf(previousInstaller), tabs))
        assertEquals(installer, InstallerHostDriver.newInstallerWidget(listOf(previousInstaller), tabs + ("insrc Installer" to installer)))
    }
}
