package ai.insors.insrc.jetbrains.installer

import com.intellij.openapi.Disposable
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.TimeUnit

class InstallerTerminalTest {
    @TempDir lateinit var temporary: Path
    private val location by lazy { InstallerLocation(temporary.toRealPath().resolve("with spaces ' 🧪"), "test-selection") }
    private val target = InstallerTarget("darwin", "arm64", "test-target")

    @Test
    fun `duplicate focuses exact widget and command completion leaves the interactive shell available`() {
        val snapshots = temporary.resolve("snapshot")
        Files.writeString(snapshots, frame("missing"))
        val script = fixture(snapshots, """
            printf 'install %s\n' "${'$'}2"
            printf 'TUI in original shell terminal\n'
            read -r finished
            test "${'$'}finished" = quit
        """.trimIndent())
        val command = requireNotNull(prepareInstallTerminal(InstallTerminalRequest(), script) { "one" })
        val next = requireNotNull(prepareInstallTerminal(InstallTerminalRequest(), script) { "two" })
        InstallerTerminal(Disposable {}).use { terminal ->
            val first = Widget()
            val second = Widget()
            assertEquals(TerminalSubmission.OPENED, terminal.submit(command) { first })
            assertEquals(TerminalSubmission.FOCUSED, terminal.submit(next) { error("Duplicate created a native widget") })
            assertEquals(2, first.focuses)
            assertEquals(0, second.focuses)
            assertEquals(1, first.commands.size)

            val shell = ProcessBuilder("/bin/sh").start()
            try {
                val writer = shell.outputWriter()
                val reader = shell.inputReader()
                writer.write(first.commands.single() + "\n"); writer.flush()
                assertEquals("install ${location.home}", reader.readLine())
                assertEquals("TUI in original shell terminal", reader.readLine())
                assertTrue(terminal.focusActive(), "A running TUI still owns the original widget")
                writer.write("quit\nprintf 'shell retained\\n'\n"); writer.flush()
                assertEquals("shell retained", reader.readLine())
                assertTrue(shell.isAlive)
                assertEquals(TerminalSubmission.OPENED, terminal.submit(next) { second })
                first.closed?.invoke()
                assertTrue(terminal.isForeground("two"))
                assertTrue(shell.isAlive)
                writer.write("exit\n"); writer.close()
                assertTrue(shell.waitFor(5, TimeUnit.SECONDS))
            } finally {
                shell.destroyForcibly()
            }
        }
    }

    @Test
    fun `correlation rejects a foreign outcome and terminal completion alone never proves readiness`() {
        val selected = SelectedInstallerRelease("bundle", "release", location.home.resolve("node"), location.home.resolve("manager"), null)
        val outcome = InstallerInspection(InstallerStatus.READY, null, selected, InstallerDaemon("release", "instance", location.endpoint),
            null, InstallerOperation("one", "ready", null), InstallerOperationMatch("one", "last"), null, null)
        assertTrue(installLaunchReady("one", outcome))
        assertFalse(installLaunchReady("two", outcome))
        assertFalse(installLaunchReady("one", outcome.copy(launch = InstallerOperationMatch("one", "active"))))
        assertFalse(installLaunchReady("one", outcome.copy(last = InstallerOperation("one", "ready", "cancelled"))))
        assertFalse(installLaunchReady("one", outcome.copy(daemon = outcome.daemon!!.copy(releaseId = "other"))))
    }

    @Test
    fun `retry preflight rejects changed cleanup and passes only a fresh literal launch identity`() {
        val snapshots = temporary.resolve("snapshot")
        val marker = temporary.resolve("invoked")
        val control = fixture(snapshots, """
            printf '%s\n' "${'$'}@" > '${marker}'
            if ! read -r answer || [ "${'$'}answer" != yes ]; then exit 130; fi
            printf 'TUI\n'
        """.trimIndent())
        val blocked = InstallTerminalRequest("cleanup-old")
        Files.writeString(snapshots, frame("blocked", "cleanup-new"))
        assertNull(prepareInstallTerminal(blocked, control) { error("Changed owner must not get a launch id") })
        Files.writeString(snapshots, frame("blocked", "cleanup-old"))
        assertThrows(IllegalArgumentException::class.java) { prepareInstallTerminal(blocked, control) { "cleanup-old" } }
        val command = requireNotNull(prepareInstallTerminal(blocked, control) { "fresh" })
        assertFalse(command.literal.contains("cleanup-old"))
        InstallerTerminal(Disposable {}).use { terminal ->
            assertEquals(TerminalSubmission.UNAVAILABLE, terminal.submit(command, null))
            assertFalse(Files.exists(marker))
            val shell = ProcessBuilder("/bin/sh", "-c", command.literal).start()
            shell.outputWriter().use { it.write("no\n") }
            assertTrue(shell.waitFor(5, TimeUnit.SECONDS))
            assertEquals(130, shell.exitValue())
            assertEquals("", shell.inputReader().readText())
            assertEquals(listOf("--home", location.home.toString(), "--installation-id", "test-selection", "--operation-id", "fresh"),
                Files.readAllLines(marker))
        }
        Files.writeString(temporary.resolve("insrc owner's script.sh"), "tampered")
        assertThrows(InstallerControlException::class.java) { prepareInstallTerminal(blocked, control) }
    }

    @Test
    fun `uncertain delivery focuses the original widget without replay and a close releases only its binding`() {
        var now = 0L
        val terminal = InstallerTerminal(Disposable {}) { now }
        terminal.use {
            val first = Widget(uncertain = true)
            val next = Widget()
            val launch = VerifiedTerminalCommand("one", listOf("/bin/sh", "-c", "true"))
            assertEquals(TerminalSubmission.DELIVERY_UNCERTAIN, terminal.submit(launch) { first })
            assertFalse(terminal.focusActive())
            terminal.focusUncertain()
            assertEquals(1, first.focuses)
            assertEquals(1, first.commands.size)
            assertEquals(TerminalSubmission.OPENED, terminal.submit(launch.copy(id = "two")) { next })
            first.closed?.invoke()
            assertTrue(terminal.isForeground("two"))
            next.closed?.invoke()
            assertFalse(terminal.isForeground("two"))
            val silent = Widget()
            assertEquals(TerminalSubmission.OPENED, terminal.submit(launch.copy(id = "three")) { silent })
            now += TimeUnit.SECONDS.toNanos(31)
            assertFalse(terminal.focusActive(), "A queued command with no start evidence becomes uncertain")
            terminal.focusUncertain()
            assertEquals(2, silent.focuses)
            assertEquals(1, silent.commands.size)
        }
    }

    private fun fixture(snapshots: Path, terminalScript: String): InstallerControl {
        val file = temporary.resolve("insrc owner's script.sh")
        val body = "#!/bin/sh\nif [ \"\$1\" = --inspect ]; then exec /bin/cat '$snapshots'; fi\n$terminalScript\n".toByteArray()
        Files.write(file, body)
        val asset = InstallerScript(file, target, HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body)))
        return InstallerControl(location, { asset })
    }

    private fun frame(status: String, cleanup: String? = null): String {
        val retry = if (cleanup == null) "" else ",\"retry\":{\"kind\":\"install-cleanup\",\"operationId\":\"$cleanup\"}"
        return """{"schemaVersion":1,"installationId":"${location.installationId}","target":{"os":"${target.os}","arch":"${target.arch}","baseline":"${target.baseline}"},"status":"$status"$retry}""" + "\n"
    }

    private class Widget(private val uncertain: Boolean = false) : InstallerTerminalWidget {
        val commands = mutableListOf<String>()
        var focuses = 0
        var closed: (() -> Unit)? = null
        override fun focus() { focuses++ }
        override fun onClose(parent: Disposable, closed: () -> Unit) { this.closed = closed }
        override fun send(command: String) {
            commands.add(command)
            if (uncertain) error("Widget could not determine whether input was delivered")
        }
    }
}
