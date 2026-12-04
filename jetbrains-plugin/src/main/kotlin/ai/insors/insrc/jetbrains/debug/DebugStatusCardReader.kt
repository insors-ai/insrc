package ai.insors.insrc.jetbrains.debug

import ai.insors.insrc.jetbrains.daemon.DaemonSocket
import ai.insors.insrc.jetbrains.daemon.DaemonStatusResult
import ai.insors.insrc.jetbrains.daemon.DaemonGatewayService
import ai.insors.insrc.jetbrains.installer.DaemonBinding
import ai.insors.insrc.jetbrains.installer.ManagedDaemonService
import com.intellij.openapi.components.service
import java.nio.file.Files
import java.nio.file.Path

/**
 * The read-only Debug Status-section view model (Story E2026092157298940:S004). When
 * [reachable], [running]/[uptimeSec]/[repoCount] come from the sc2 daemonStatus() Loaded
 * snapshot. [socket] follows the selected binding. [pid] is legacy-only and [version]
 * shows the verified release when managed. A stopped/unavailable daemon yields a not-reachable card
 * carrying [notReachableReason]. Mirrors the CLI DaemonCardModel.
 */
data class DebugStatusCardModel(
    val reachable: Boolean,
    val running: Boolean?,
    val uptimeSec: Long?,
    val repoCount: Int?,
    val socket: String,
    val pid: Long?,
    val version: String?,
    val notReachableReason: String?,
)

/**
 * Combines the existing daemon status reply with metadata for the same verified binding.
 * Legacy installations retain best-effort pid and package version display.
 * Injectable read-only providers keep the card testable without a running IDE.
 */
class DebugStatusCardReader(
    private val status: () -> DaemonStatusResult = { service<DaemonGatewayService>().daemonStatus() },
    private val socketPath: () -> String = { DaemonSocket.defaultPath().toString() },
    private val pid: () -> Long? = { try { Files.readString(Path.of(System.getProperty("user.home"), ".insrc", "daemon.pid")).trim().toLongOrNull() } catch (_: Exception) { null } },
    private val version: () -> String? = { daemonPackageVersion() },
) {
    private var bindingProvider: (() -> DaemonBinding?)? = null

    fun read(): DebugStatusCardModel {
        val provider = bindingProvider
        val binding = provider?.invoke()
        val socket = binding?.endpoint?.toString() ?: socketPath()
        val showLegacyDetails = provider == null || binding is DaemonBinding.Legacy
        val localPid = if (showLegacyDetails) runCatching(pid).getOrNull() else null
        val localVersion = (binding as? DaemonBinding.Managed)?.selected?.releaseId
            ?: if (showLegacyDetails) runCatching(version).getOrNull() else null
        val snapshot = status()
        if (provider != null && provider() != binding) {
            return notReachable(provider()?.endpoint?.toString() ?: socketPath(), null, null, "daemon-selection-changed")
        }
        return when (val s = snapshot) {
            is DaemonStatusResult.Loaded -> DebugStatusCardModel(
                reachable = true,
                running = s.status.running,
                uptimeSec = s.status.uptimeSec,
                repoCount = s.status.repoCount,
                socket = socket,
                pid = localPid,
                version = localVersion,
                notReachableReason = null,
            )
            DaemonStatusResult.Stopped -> notReachable(socket, localPid, localVersion, "stopped")
            is DaemonStatusResult.Unavailable -> notReachable(socket, localPid, localVersion, s.reason)
        }
    }

    private fun notReachable(socket: String, pid: Long?, version: String?, reason: String) =
        DebugStatusCardModel(
            reachable = false, running = null, uptimeSec = null, repoCount = null,
            socket = socket, pid = pid, version = version, notReachableReason = reason,
        )

    companion object {
        internal fun production(): DebugStatusCardReader {
            val daemon = service<ManagedDaemonService>()
            return DebugStatusCardReader(socketPath = { daemon.location?.endpoint?.toString().orEmpty() },
                pid = { daemon.location?.home?.resolve("daemon.pid")?.let { Files.readString(it).trim().toLongOrNull() } },
                version = { daemonPackageVersion(daemon.location?.home?.resolve("daemon")) }).bind { daemon.state().binding }
        }

        /** Best-effort installed-daemon version from `<DAEMON_ROOT>/package.json` (mirrors debug.ts readVersion). */
        fun daemonPackageVersion(defaultRoot: Path? = null): String? {
            val root = System.getenv("INSRC_DAEMON_ROOT")?.let(Path::of) ?: defaultRoot ?: Path.of(System.getProperty("user.home"), ".insrc", "daemon")
            val pkg = root.resolve("package.json")
            return try {
                if (!Files.isRegularFile(pkg)) return null
                val obj = com.google.gson.JsonParser.parseString(Files.readString(pkg))
                obj.takeIf { it.isJsonObject }?.asJsonObject?.get("version")
                    ?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isString }?.asString
            } catch (e: Exception) {
                null
            }
        }
    }

    internal fun bind(binding: () -> DaemonBinding?) = apply { bindingProvider = binding }
}
