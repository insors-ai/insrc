package ai.insors.insrc.jetbrains.installer

import java.util.UUID

internal data class LifecycleInvocation(
    val action: ManagerAction,
    val operationId: String,
    val selected: SelectedInstallerRelease,
    val status: InstallerStatus,
    val previousInstance: String?,
    val immediate: ImmediateStopProof?,
) {
    fun stillAdmitted(observed: InstallerInspection): Boolean =
        observed.status == status && (immediate != null || observed.daemon?.instanceId == previousInstance) &&
            InstallerControl.admits(observed, action, operationId, immediate)

    fun execute(control: InstallerControl, progress: (InstallerManagerEvent) -> Unit = {}): InstallerManagerEvent =
        control.execute(action, operationId, selected, immediate, checkObservation = ::stillAdmitted, onProgress = progress)
}

internal fun canRequestLifecycle(state: DaemonInstallationState, action: ManagerAction, immediate: ImmediateStopProof? = null): Boolean {
    val seen = state.inspection ?: return false
    if (seen.selected == null) return false
    if (immediate != null) return InstallerControl.admits(seen, action, immediate.operationId, immediate)
    if (state.starting) return false
    return when (action) {
        ManagerAction.START -> seen.status == InstallerStatus.STOPPED
        ManagerAction.STOP -> seen.status == InstallerStatus.READY
        ManagerAction.RESTART -> seen.status == InstallerStatus.READY || seen.status == InstallerStatus.STOPPED
        ManagerAction.RETRY_MIGRATION -> seen.status == InstallerStatus.BLOCKED && seen.retry?.kind == "upgrade" &&
            seen.active?.operationId == seen.retry.operationId
        ManagerAction.CHECK_UPGRADE -> false
    }
}

internal fun prepareLifecycle(
    state: DaemonInstallationState,
    action: ManagerAction,
    immediate: ImmediateStopProof? = null,
    nextId: () -> String = { UUID.randomUUID().toString() },
): LifecycleInvocation? {
    if (!canRequestLifecycle(state, action, immediate)) return null
    val seen = requireNotNull(state.inspection)
    val selected = requireNotNull(seen.selected)
    val id = immediate?.operationId ?: if (action == ManagerAction.RETRY_MIGRATION) requireNotNull(seen.retry).operationId else nextId()
    require(InstallerProtocol.token.matches(id))
    return LifecycleInvocation(action, id, selected, seen.status, seen.daemon?.instanceId, immediate)
}

/** Returns whether the owner made an immediate action available, independently of the user's decision. */
internal fun offerImmediateStop(
    state: DaemonInstallationState,
    proof: ImmediateStopProof,
    confirm: () -> Boolean,
    dispatch: (LifecycleInvocation) -> Unit,
): Boolean {
    val invocation = prepareLifecycle(state, ManagerAction.STOP, proof) ?: return false
    if (confirm()) dispatch(invocation)
    return true
}

internal fun lifecycleVerified(invocation: LifecycleInvocation, result: InstallerManagerEvent?, observed: InstallerInspection): Boolean {
    if (invocation.immediate != null) return false
    val phase = if (invocation.action == ManagerAction.STOP) "stopped" else "ready"
    val last = observed.last
    if (last?.operationId != invocation.operationId || last.phase != phase || last.errorCode != null) return false
    if (result != null && (result.kind != "result" || result.state.operationId != invocation.operationId ||
            result.state.phase != phase || result.state.errorCode != null)) return false
    if (phase == "stopped") return observed.status == InstallerStatus.STOPPED && observed.daemon == null && observed.selected == invocation.selected
    val release = if (invocation.action == ManagerAction.RETRY_MIGRATION) result?.state?.candidateId ?: return false else invocation.selected.releaseId
    val daemon = observed.daemon ?: return false
    return observed.status == InstallerStatus.READY && observed.selected?.releaseId == release && daemon.releaseId == release &&
        (invocation.action != ManagerAction.RESTART || daemon.instanceId != invocation.previousInstance)
}

internal fun ownerOperationDetail(operation: InstallerOperation): String = listOfNotNull(
    "Operation ${operation.operationId} · ${operation.phase}",
    operation.errorCode,
    operation.hook?.let { "Hook ${it.id}@${it.version} (${it.stage})" },
).joinToString(" · ")
