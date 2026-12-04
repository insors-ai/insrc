package ai.insors.insrc.jetbrains.installer

import com.intellij.openapi.Disposable
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.util.UUID
import java.util.concurrent.TimeUnit

internal fun interface InstallerTerminalHost {
    fun open(): InstallerTerminalWidget?
}

internal interface InstallerTerminalWidget {
    fun focus()
    fun onClose(parent: Disposable, closed: () -> Unit)
    fun send(command: String)
}

internal data class InstallTerminalRequest(val cleanupId: String? = null) {
    fun admits(observed: InstallerInspection): Boolean = if (cleanupId == null) {
        observed.status == InstallerStatus.MISSING
    } else {
        observed.status == InstallerStatus.BLOCKED && observed.retry == InstallerRetry("install-cleanup", cleanupId)
    }
}

internal data class VerifiedTerminalCommand(val id: String, val arguments: List<String>) {
    val literal: String = arguments.joinToString(" ", transform = ::quote)

    fun withCompletion(directory: Path): String {
        val started = quote(directory.resolve("started").toString())
        val completed = quote(directory.resolve("complete").toString())
        return "( trap 'exit 130' INT; trap 'exit 143' TERM; " +
            "trap 'status=\$?; printf \"%s\\n\" \"\$status\" > \"\$1\"; exit \"\$status\"' EXIT; " +
            "set -- $completed; : > $started && $literal )"
    }

    companion object {
        private fun quote(argument: String): String {
            require(argument.none { it.code < 32 || it.code == 127 })
            return "'${argument.replace("'", "'\\''")}'"
        }
    }
}

internal fun prepareInstallTerminal(
    request: InstallTerminalRequest,
    control: InstallerControl,
    nextId: () -> String = { UUID.randomUUID().toString() },
): VerifiedTerminalCommand? {
    val script = control.verifiedScript()
    if (!request.admits(control.inspect())) return null
    val id = nextId()
    require(InstallerProtocol.token.matches(id) && id != request.cleanupId)
    return terminalCommand(control.location, script, id)
}

internal fun terminalCommand(location: InstallerLocation, script: InstallerScript, id: String, offerId: String? = null): VerifiedTerminalCommand {
    require(InstallerProtocol.token.matches(id) && (offerId == null || InstallerProtocol.sha256.matches(offerId)))
    val arguments = listOf("/bin/sh", script.verifiedPath().toString(), "--home", location.home.toString(),
        "--installation-id", location.installationId, "--operation-id", id)
    return VerifiedTerminalCommand(id, if (offerId == null) arguments else arguments + listOf("--expected-offer-id", offerId))
}

internal fun installLaunchReady(operationId: String, seen: InstallerInspection): Boolean =
    seen.status == InstallerStatus.READY && seen.launch == InstallerOperationMatch(operationId, "last") &&
        seen.last?.operationId == operationId && seen.last.phase == "ready" && seen.last.errorCode == null &&
        seen.selected != null && seen.daemon?.releaseId == seen.selected.releaseId

internal enum class TerminalSubmission { OPENED, FOCUSED, UNAVAILABLE, DELIVERY_UNCERTAIN }

/** EDT-owned widget state. An idle native tab can outlive the invocation by any amount of time. */
internal class InstallerTerminal(private val parent: Disposable, private val now: () -> Long = System::nanoTime) : AutoCloseable {
    private data class Foreground(val command: VerifiedTerminalCommand, val widget: InstallerTerminalWidget, val directory: Path, val sentAt: Long,
        var uncertain: Boolean = false)

    private var foreground: Foreground? = null
    @Volatile var hasInvocation = false
        private set

    fun focusActive(): Boolean {
        retireCompleted()
        val active = foreground?.takeUnless { it.uncertain } ?: return false
        active.widget.focus()
        return true
    }

    fun focusUncertain() {
        foreground?.takeIf { it.uncertain }?.widget?.focus()
    }

    /** The caller has obtained positive owner admission for this fresh command before calling. */
    fun submit(command: VerifiedTerminalCommand, host: InstallerTerminalHost?): TerminalSubmission {
        if (focusActive()) return TerminalSubmission.FOCUSED
        if (host == null) return TerminalSubmission.UNAVAILABLE
        val directory = runCatching { privateInstallerDirectory("insrc-jb-terminal-") }.getOrNull() ?: return TerminalSubmission.UNAVAILABLE
        val widget = try { host.open() } catch (_: RuntimeException) { null }
        if (widget == null) {
            runCatching { Files.deleteIfExists(directory) }
            return TerminalSubmission.UNAVAILABLE
        }
        retire()
        val active = Foreground(command, widget, directory, now())
        foreground = active
        hasInvocation = true
        return try {
            widget.onClose(parent) { if (foreground === active) retire() }
            if (foreground !== active) return TerminalSubmission.UNAVAILABLE
            widget.send(command.withCompletion(directory))
            widget.focus()
            TerminalSubmission.OPENED
        } catch (_: RuntimeException) {
            // There is no positive evidence the input was rejected. Never send this command again.
            active.uncertain = true
            TerminalSubmission.DELIVERY_UNCERTAIN
        }
    }

    fun retireCompleted() {
        val active = foreground ?: return
        when {
            Files.isRegularFile(active.directory.resolve("complete"), NOFOLLOW_LINKS) -> retire()
            Files.isRegularFile(active.directory.resolve("started"), NOFOLLOW_LINKS) -> active.uncertain = false
            now() - active.sentAt >= TimeUnit.SECONDS.toNanos(30) -> active.uncertain = true
        }
    }

    fun isForeground(id: String): Boolean = foreground?.command?.id == id

    private fun retire() {
        val retired = foreground ?: return
        foreground = null
        hasInvocation = false
        runCatching {
            Files.deleteIfExists(retired.directory.resolve("complete"))
            Files.deleteIfExists(retired.directory.resolve("started"))
            Files.deleteIfExists(retired.directory)
        }
    }

    override fun close() = retire()
}
