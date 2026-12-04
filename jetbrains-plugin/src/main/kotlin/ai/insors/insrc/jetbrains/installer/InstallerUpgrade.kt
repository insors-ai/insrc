package ai.insors.insrc.jetbrains.installer

import java.util.UUID
import java.util.concurrent.TimeUnit

internal fun DaemonInstallationState.upgradeSelection(): SelectedInstallerRelease? {
    val seen = inspection ?: return null
    return seen.selected?.takeIf { !starting && (seen.status == InstallerStatus.READY || seen.status == InstallerStatus.STOPPED) }
}

internal data class UpgradeSelection(val location: InstallerLocation, val selected: SelectedInstallerRelease, val offer: InstallerOffer) {
    init {
        require(offer.currentReleaseId == selected.releaseId && offer.deliveryMode == selected.mode &&
            offer.candidateReleaseId != selected.releaseId && InstallerProtocol.token.matches(offer.candidateReleaseId) &&
            InstallerProtocol.sha256.matches(offer.offerId))
    }
}

internal fun prepareUpgradeTerminal(
    selection: UpgradeSelection,
    control: InstallerControl,
    nextId: () -> String = { UUID.randomUUID().toString() },
): VerifiedTerminalCommand? {
    if (control.location != selection.location) return null
    val script = control.verifiedScript()
    val current = DaemonInstallationState(null, control.inspect()).upgradeSelection()
    if (current != selection.selected) return null
    // The shared script and installed owner both resolve the expected offer before any upgrade work.
    return terminalCommand(control.location, script, nextId(), selection.offer.offerId)
}

internal fun upgradeLaunchReady(operationId: String, candidate: String, seen: InstallerInspection): Boolean =
    seen.status == InstallerStatus.READY && seen.last?.operationId == operationId && seen.last.phase == "ready" &&
        seen.last.errorCode == null && seen.selected?.releaseId == candidate && seen.daemon?.releaseId == candidate

internal sealed interface StartupUpgradeResult {
    val selected: SelectedInstallerRelease

    data class Current(override val selected: SelectedInstallerRelease) : StartupUpgradeResult
    data class Available(val selection: UpgradeSelection) : StartupUpgradeResult {
        override val selected get() = selection.selected
    }
    data class Unavailable(override val selected: SelectedInstallerRelease, val code: String) : StartupUpgradeResult
}

/** One poll lane per application. Only completed lookups settle the verified selection. */
internal class StartupUpgradeChecks(
    private val location: InstallerLocation,
    private val state: () -> DaemonInstallationState,
    private val check: (SelectedInstallerRelease) -> InstallerOffer?,
    private val clock: () -> Long = System::nanoTime,
) {
    private var selected: SelectedInstallerRelease? = null
    private var settled = false
    private var retryDelaySeconds = 0L
    private var failedAt = 0L

    fun recheck() { settled = false }

    fun poll(): StartupUpgradeResult? {
        val current = state().upgradeSelection() ?: return null
        if (selected != current) {
            selected = current
            settled = false
            retryDelaySeconds = 0
        }
        if (settled || retryDelaySeconds > 0 && clock() - failedAt < TimeUnit.SECONDS.toNanos(retryDelaySeconds)) return null
        val result = try {
            val offer = check(current)
            if (offer == null) StartupUpgradeResult.Current(current) else StartupUpgradeResult.Available(UpgradeSelection(location, current, offer))
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            return null
        } catch (error: Exception) {
            StartupUpgradeResult.Unavailable(current, (error as? InstallerControlException)?.code ?: "offer-unavailable")
        }
        if (state().upgradeSelection() != current) return null
        if (result is StartupUpgradeResult.Unavailable) {
            retryDelaySeconds = if (retryDelaySeconds == 0L) 15 else minOf(retryDelaySeconds * 2, 120)
            failedAt = clock()
        } else {
            settled = true
        }
        return result
    }
}

/** Remembers presentations by exact offer during this IDE activation, including dismissed offers. */
internal class StartupUpgradePrompts {
    private val shown = mutableSetOf<String>()
    private val dismissed = mutableSetOf<String>()
    private var active: UpgradeSelection? = null

    fun show(selection: UpgradeSelection): Boolean {
        if (!shown.add(selection.offer.offerId)) return false
        active = selection
        return true
    }

    fun accept(selection: UpgradeSelection, launch: () -> Boolean): Boolean {
        if (active != selection || !launch()) return false
        active = null
        return true
    }

    fun dismiss(selection: UpgradeSelection) {
        if (active != selection) return
        dismissed.add(selection.offer.offerId)
        active = null
    }

    fun release(selection: UpgradeSelection) {
        if (active == selection) active = null
        if (selection.offer.offerId !in dismissed) shown.remove(selection.offer.offerId)
    }
}
