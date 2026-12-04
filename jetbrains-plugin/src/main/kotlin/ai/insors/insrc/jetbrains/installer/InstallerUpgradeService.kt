package ai.insors.insrc.jetbrains.installer

import com.intellij.notification.Notification
import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.ProjectManager
import com.intellij.openapi.util.text.StringUtil
import com.intellij.util.concurrency.AppExecutorUtil
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@Service(Service.Level.APP)
internal class InstallerUpgradeService : Disposable {
    private data class OpenOffer(val selection: UpgradeSelection, val notification: Notification, val project: Project)
    private val daemon = service<ManagedDaemonService>()
    private val prompts = StartupUpgradePrompts()
    private val application = ApplicationManager.getApplication()
    private val checks = daemon.control?.let { control ->
        StartupUpgradeChecks(control.location, daemon::state, { selected -> control.checkUpgrade(UUID.randomUUID().toString(), selected) })
    }
    private var latest: StartupUpgradeResult? = null // Scheduled poll lane only.
    private var warning: StartupUpgradeResult.Unavailable? = null
    private var openOffer: OpenOffer? = null
    private val refresh = AtomicBoolean()
    @Volatile private var disposed = false
    private val pollTask = checks?.let { AppExecutorUtil.getAppScheduledExecutorService().scheduleWithFixedDelay(::poll, 0, 15, TimeUnit.SECONDS) }

    fun requestRefresh() { refresh.set(true) }

    private fun poll() {
        if (disposed) return
        if (refresh.getAndSet(false)) {
            checks?.recheck()
            latest = null
        }
        checks?.poll()?.let { latest = it }
        val result = latest
        application.invokeLater { if (!disposed) present(result) }
    }

    private fun present(result: StartupUpgradeResult?) {
        val state = daemon.state()
        openOffer?.let { (selection, notification, project) ->
            if (project.isDisposed || state.inspection?.selected?.let { it != selection.selected } == true) {
                prompts.release(selection)
                expire(notification)
            }
        }
        if (result == null || state.upgradeSelection() != result.selected) return
        val project = ProjectManager.getInstance().openProjects.firstOrNull { !it.isDisposed } ?: return
        when (result) {
            is StartupUpgradeResult.Unavailable -> {
                if (warning != result) notify(project, "Could not check for an insrc upgrade (${result.code}). The check will retry.", NotificationType.WARNING)
                warning = result
            }
            is StartupUpgradeResult.Current -> warning = null
            is StartupUpgradeResult.Available -> {
                warning = null
                showOffer(project, result.selection)
            }
        }
    }

    private fun showOffer(project: Project, selection: UpgradeSelection) {
        if (!prompts.show(selection)) return
        openOffer?.let {
            prompts.release(it.selection)
            expire(it.notification)
        }
        val offer = selection.offer
        val source = StringUtil.escapeXmlEntities("${offer.repository} @ ${offer.ref}")
        val notification = NotificationGroupManager.getInstance().getNotificationGroup("insrc").createNotification(
            "insrc daemon upgrade available",
            "${offer.currentReleaseId} → ${offer.candidateReleaseId} (${offer.deliveryMode}, $source)",
            NotificationType.INFORMATION,
        )
        openOffer = OpenOffer(selection, notification, project)
        notification.addAction(NotificationAction.createSimple("Open Installer") {
            if (disposed || project.isDisposed) return@createSimple
            if (prompts.accept(selection) {
                service<InstallerTerminalService>().upgrade(project, selection) {
                    prompts.release(selection)
                    requestRefresh()
                }
            }) {
                expire(notification)
            }
        })
        notification.addAction(NotificationAction.createSimple("Dismiss") { dismiss(selection, notification) })
        notification.notify(project)
    }

    private fun dismiss(selection: UpgradeSelection, notification: Notification) {
        prompts.dismiss(selection)
        expire(notification)
    }

    private fun expire(notification: Notification) {
        if (openOffer?.notification === notification) openOffer = null
        notification.expire()
    }

    override fun dispose() {
        disposed = true
        pollTask?.cancel(true)
        application.invokeLater { openOffer?.notification?.expire() }
    }
}
