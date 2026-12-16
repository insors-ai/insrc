package ai.insors.insrc.jetbrains.installer

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.util.concurrent.TimeUnit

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
    fun `a packaged terminal preparation rejection reports immediately but a retrying lookup warning does not`() {
        val stage = "accepting the upgrade offer"
        InstallerHostDriver.rejectInstallerPreparation(stage, "Could not check for an insrc upgrade (timeout). The check will retry.")
        val rejection = "The selected installation changed. Review a fresh upgrade offer."
        val failure = assertThrows(IllegalStateException::class.java) {
            InstallerHostDriver.rejectInstallerPreparation(stage, rejection)
        }
        assertEquals("JetBrains installer rejected $stage: $rejection", failure.message)
    }
}
