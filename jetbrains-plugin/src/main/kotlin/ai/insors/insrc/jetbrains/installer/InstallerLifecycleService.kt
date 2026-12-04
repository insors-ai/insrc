package ai.insors.insrc.jetbrains.installer

import com.intellij.notification.NotificationType
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.ProjectManager
import com.intellij.openapi.ui.Messages
import com.intellij.util.concurrency.AppExecutorUtil
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

internal const val LIFECYCLE_OBSERVATION_INTERVAL_MS = 1_000L

@Service(Service.Level.APP)
internal class InstallerLifecycleService : Disposable {
    private data class Outcome(val event: InstallerManagerEvent?, val error: String?, val finishedAt: Long)
    private class Dispatch(val project: Project, val invocation: LifecycleInvocation) {
        @Volatile var outcome: Outcome? = null
    }

    private val daemon = service<ManagedDaemonService>()
    private val application = ApplicationManager.getApplication()
    private val worker = AppExecutorUtil.getAppExecutorService()
    private val pending = AtomicReference<Dispatch?>()
    private val escalation = AtomicReference<ImmediateStopProof?>()
    @Volatile private var disposed = false
    private val observer = AppExecutorUtil.getAppScheduledExecutorService().scheduleWithFixedDelay(
        ::observe, LIFECYCLE_OBSERVATION_INTERVAL_MS, LIFECYCLE_OBSERVATION_INTERVAL_MS, TimeUnit.MILLISECONDS,
    )

    fun request(project: Project, action: ManagerAction) {
        application.assertIsDispatchThread()
        val invocation = prepareLifecycle(daemon.state(), action)
        val control = daemon.control
        if (invocation == null || control == null) {
            notify(project, "The current installation does not admit this daemon action.", NotificationType.WARNING)
            daemon.requestRefresh()
            return
        }
        val dispatch = Dispatch(project, invocation)
        if (!pending.compareAndSet(null, dispatch)) {
            notify(project, "A daemon operation is already being observed.", NotificationType.INFORMATION)
            return
        }
        worker.execute {
            val observed = runCatching { invocation.execute(control) { daemon.requestRefresh() } }
            val event = observed.getOrNull()
            val error = (observed.exceptionOrNull() as? InstallerControlException)?.code ?: event?.state?.errorCode
            dispatch.outcome = Outcome(event, error, System.nanoTime())
            daemon.requestRefresh()
        }
    }

    fun requestImmediate(project: Project, proof: ImmediateStopProof) {
        application.assertIsDispatchThread()
        val control = daemon.control
        val available = control != null && offerImmediateStop(daemon.state(), proof, confirm = {
            Messages.showYesNoDialog(project,
                "Stop the daemon immediately for operation ${proof.operationId}? Pending work may be interrupted.",
                "Stop insrc Daemon Immediately", "Stop Immediately", "Continue Graceful Shutdown", Messages.getWarningIcon()) == Messages.YES
        }) { invocation -> dispatchImmediate(project, control, proof, invocation) }
        if (!available) {
            notify(project, "The daemon drain changed. Graceful shutdown remains in progress.", NotificationType.WARNING)
            daemon.requestRefresh()
        }
    }

    private fun dispatchImmediate(project: Project, control: InstallerControl, proof: ImmediateStopProof, invocation: LifecycleInvocation) {
        if (project.isDisposed || disposed || !escalation.compareAndSet(null, proof)) return
        worker.execute {
            try {
                // InstallerControl compares the original proof to a fresh live owner view before dispatch.
                invocation.execute(control)
                post(project, "Immediate shutdown was acknowledged. Waiting for verified exit.", NotificationType.INFORMATION)
            } catch (_: Exception) {
                post(project, "Immediate shutdown could not be confirmed. Observing the daemon for graceful completion.", NotificationType.WARNING)
            } finally {
                escalation.compareAndSet(proof, null)
                daemon.requestRefresh()
            }
        }
    }

    private fun observe() {
        if (disposed) return
        val observed = daemon.state().inspection
        val dispatch = pending.get()
        if (dispatch != null || escalation.get() != null || observed?.active?.phase == "quiescing") daemon.requestRefresh()
        if (dispatch == null) return
        val invocation = dispatch.invocation
        val outcome = dispatch.outcome
        if (observed != null && lifecycleVerified(invocation, outcome?.event, observed)) {
            val message = when (invocation.action) {
                ManagerAction.STOP -> "The insrc daemon stopped."
                ManagerAction.RETRY_MIGRATION -> "Migration completed and the selected insrc daemon is ready."
                ManagerAction.RESTART -> "The insrc daemon restarted."
                else -> "The insrc daemon started."
            }
            if (pending.compareAndSet(dispatch, null)) post(dispatch.project, message, NotificationType.INFORMATION)
            return
        }
        if (outcome == null) return
        val active = observed?.active?.takeIf { it.operationId == invocation.operationId }
        if (active != null && observed.status == InstallerStatus.BUSY) return
        val settled = System.nanoTime() - outcome.finishedAt >= TimeUnit.SECONDS.toNanos(30)
        val blocked = active != null && observed.status == InstallerStatus.BLOCKED && outcome.error != null
        if (!blocked && !settled && outcome.error != "selection-changed") return
        val detail = active?.let(::ownerOperationDetail) ?: outcome.error ?: "Completion of operation ${invocation.operationId} is unverified."
        if (pending.compareAndSet(dispatch, null)) post(dispatch.project, detail, NotificationType.WARNING)
    }

    private fun post(origin: Project, message: String, type: NotificationType) {
        application.invokeLater {
            if (disposed) return@invokeLater
            val project = origin.takeUnless { it.isDisposed } ?: ProjectManager.getInstance().openProjects.firstOrNull { !it.isDisposed }
            if (project != null) notify(project, message, type)
        }
    }

    override fun dispose() {
        disposed = true
        observer.cancel(false)
    }
}
