package ai.insors.insrc.jetbrains.installer

import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.components.service

internal abstract class ManagedDaemonAction(private val action: ManagerAction) : AnAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun update(event: AnActionEvent) {
        event.presentation.isEnabled = event.project != null && canRequestLifecycle(service<ManagedDaemonService>().state(), action)
    }

    override fun actionPerformed(event: AnActionEvent) {
        event.project?.let { service<InstallerLifecycleService>().request(it, action) }
    }
}

internal class StartDaemonAction : ManagedDaemonAction(ManagerAction.START)
internal class StopDaemonAction : ManagedDaemonAction(ManagerAction.STOP)
internal class RestartDaemonAction : ManagedDaemonAction(ManagerAction.RESTART)
internal class RetryMigrationAction : ManagedDaemonAction(ManagerAction.RETRY_MIGRATION)

internal class StopDaemonImmediatelyAction : AnAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun update(event: AnActionEvent) {
        val state = service<ManagedDaemonService>().state()
        val proof = state.inspection?.immediateStop
        event.presentation.isEnabledAndVisible = event.project != null && proof != null && canRequestLifecycle(state, ManagerAction.STOP, proof)
    }

    override fun actionPerformed(event: AnActionEvent) {
        val project = event.project ?: return
        val proof = service<ManagedDaemonService>().state().inspection?.immediateStop ?: return
        service<InstallerLifecycleService>().requestImmediate(project, proof)
    }
}
