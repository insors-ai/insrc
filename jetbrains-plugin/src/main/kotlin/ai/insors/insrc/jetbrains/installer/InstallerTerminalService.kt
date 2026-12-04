package ai.insors.insrc.jetbrains.installer

import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.Disposable
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogBuilder
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.components.JBTextArea
import com.intellij.util.concurrency.AppExecutorUtil
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

internal class InstallDaemonAction : AnAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT
    override fun update(event: AnActionEvent) { event.presentation.isEnabled = event.project != null }
    override fun actionPerformed(event: AnActionEvent) {
        event.project?.let { service<InstallerTerminalService>().install(it, retry = false) }
    }
}

internal class RetryInstallDaemonAction : AnAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT
    override fun update(event: AnActionEvent) {
        event.presentation.isEnabled = event.project != null &&
            (service<ManagedDaemonService>().state().inspection?.retry?.kind == "install-cleanup" ||
                ApplicationManager.getApplication().getServiceIfCreated(InstallerTerminalService::class.java)?.hasInvocation() == true)
    }
    override fun actionPerformed(event: AnActionEvent) {
        event.project?.let { service<InstallerTerminalService>().install(it, retry = true) }
    }
}

@Service(Service.Level.APP)
internal class InstallerTerminalService : Disposable {
    private data class Launch(val project: Project, val candidate: String?, var retireAfter: Long? = null)

    private val daemon = service<ManagedDaemonService>()
    private val terminal = InstallerTerminal(this)
    private val launches = mutableMapOf<String, Launch>()
    private val checking = AtomicBoolean()
    private val application = ApplicationManager.getApplication()
    private val worker = AppExecutorUtil.getAppExecutorService()
    private val poll = AppExecutorUtil.getAppScheduledExecutorService().scheduleWithFixedDelay({
        if (checking.compareAndSet(false, true)) onEdt(::observe)
    }, 3, 3, TimeUnit.SECONDS)
    private var preparing = false
    @Volatile private var disposed = false

    fun hasInvocation(): Boolean = terminal.hasInvocation

    fun install(project: Project, retry: Boolean) {
        application.assertIsDispatchThread()
        if (terminal.focusActive() || preparing) return
        terminal.focusUncertain()
        val control = daemon.control ?: return notify(project, "The insrc installation location is unavailable.", NotificationType.WARNING)
        val retryId = daemon.state().inspection?.retry?.takeIf { it.kind == "install-cleanup" }?.operationId
        if (retry && retryId == null) return notify(project, "The interrupted install is no longer eligible for Retry Install.", NotificationType.WARNING)
        val request = InstallTerminalRequest(if (retry) retryId else null)
        prepare(project, "The insrc installation no longer admits this action.") { prepareInstallTerminal(request, control) }
    }

    fun upgrade(project: Project, selection: UpgradeSelection, handoffFailed: () -> Unit): Boolean {
        application.assertIsDispatchThread()
        if (terminal.focusActive() || preparing) {
            notify(project, "Finish the current installer command before upgrading.", NotificationType.INFORMATION)
            return false
        }
        terminal.focusUncertain()
        val control = daemon.control ?: return false
        if (daemon.state().upgradeSelection() != selection.selected || control.location != selection.location) {
            notify(project, "The selected installation changed. Review a fresh upgrade offer.", NotificationType.WARNING)
            daemon.requestRefresh()
            service<InstallerUpgradeService>().requestRefresh()
            return false
        }
        prepare(project, "The selected installation changed. Review a fresh upgrade offer.", selection.offer.candidateReleaseId, handoffFailed) {
            prepareUpgradeTerminal(selection, control)
        }
        return true
    }

    private fun prepare(project: Project, rejected: String, candidate: String? = null, handoffFailed: () -> Unit = {},
        commandFor: () -> VerifiedTerminalCommand?) {
        preparing = true
        worker.execute {
            val result = runCatching(commandFor)
            onEdt {
                preparing = false
                if (project.isDisposed) {
                    handoffFailed()
                    return@onEdt
                }
                val command = result.getOrElse {
                    val reason = (it as? InstallerControlException)?.message ?: "The installer could not verify this action."
                    notify(project, reason, NotificationType.WARNING)
                    handoffFailed()
                    return@onEdt
                }
                if (command == null) {
                    notify(project, rejected, NotificationType.WARNING)
                    daemon.requestRefresh()
                    handoffFailed()
                    return@onEdt
                }
                if (!submit(project, command, candidate)) handoffFailed()
            }
        }
    }

    private fun submit(project: Project, command: VerifiedTerminalCommand, candidate: String?): Boolean {
        val host = project.getService(InstallerTerminalHost::class.java)
        when (terminal.submit(command, host)) {
            TerminalSubmission.FOCUSED -> return false
            TerminalSubmission.UNAVAILABLE -> showManual(project, command.literal)
            TerminalSubmission.DELIVERY_UNCERTAIN -> {
                launches[command.id] = Launch(project, candidate)
                notify(project, "Installer command delivery is uncertain. Check the insrc Installer terminal.", NotificationType.WARNING)
            }
            TerminalSubmission.OPENED -> launches[command.id] = Launch(project, candidate)
        }
        daemon.requestRefresh()
        return true
    }

    private fun observe() {
        terminal.retireCompleted()
        val now = System.nanoTime()
        val snapshot = daemon.state().inspection
        launches.entries.removeIf { (id, launch) ->
            if (terminal.isForeground(id) || snapshot?.active?.operationId == id) launch.retireAfter = null
            else if (launch.retireAfter == null) {
                launch.retireAfter = now + TimeUnit.MINUTES.toNanos(2)
                if (launch.candidate != null) service<InstallerUpgradeService>().requestRefresh()
            }
            val expired = launch.retireAfter?.let { it <= now } == true
            if (expired && launch.candidate != null && snapshot?.status == InstallerStatus.READY) {
                notify(launch.project, "Current daemon release is ${snapshot.daemon?.releaseId}. Upgrade completion is unverified.", NotificationType.WARNING)
            }
            expired
        }
        val id = snapshot?.last?.operationId
        val control = daemon.control
        val launch = launches[id]
        if (snapshot?.status != InstallerStatus.READY || id == null || launch == null || control == null) {
            checking.set(false)
            return
        }
        worker.execute {
            val ready = runCatching {
                val seen = control.inspect(id)
                if (launch.candidate == null) installLaunchReady(id, seen) else upgradeLaunchReady(id, launch.candidate, seen)
            }.getOrDefault(false)
            onEdt {
                checking.set(false)
                if (ready && launches.remove(id) === launch) {
                    val message = launch.candidate?.let { "The insrc daemon upgraded to $it and is ready." } ?: "The insrc daemon is ready."
                    notify(launch.project, message, NotificationType.INFORMATION)
                    daemon.requestRefresh()
                }
            }
        }
    }

    private fun onEdt(action: () -> Unit) {
        application.invokeLater { if (!disposed) action() }
    }

    override fun dispose() {
        disposed = true
        poll.cancel(false)
        if (application.isDispatchThread) terminal.close() else application.invokeLater { terminal.close() }
    }
}

internal fun notify(project: Project, message: String, type: NotificationType) {
    if (!project.isDisposed) NotificationGroupManager.getInstance().getNotificationGroup("insrc").createNotification(message, type).notify(project)
}

private fun showManual(project: Project, command: String) {
    val panel = JBTextArea("The native Terminal is unavailable. Run this verified command in a local terminal:\n\n$command", 6, 70).apply {
        isEditable = false
        lineWrap = true
        wrapStyleWord = true
    }
    DialogBuilder(project).apply {
        setTitle("insrc Installer")
        setCenterPanel(JBScrollPane(panel))
        addOkAction()
    }.show()
}
