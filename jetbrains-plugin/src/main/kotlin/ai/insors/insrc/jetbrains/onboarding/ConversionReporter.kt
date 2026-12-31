package ai.insors.insrc.jetbrains.onboarding

import ai.insors.insrc.jetbrains.daemon.ConversionFailure
import ai.insors.insrc.jetbrains.daemon.ConversionPreview
import ai.insors.insrc.jetbrains.daemon.ConvertOutcome
import ai.insors.insrc.jetbrains.daemon.DaemonGateway
import ai.insors.insrc.jetbrains.daemon.RepoConversion
import com.intellij.openapi.diagnostic.logger

/**
 * Acts on repo.add's conversion report after a registration (Story e1bfe4a4 s4): an 'offered' report shows a notice whose
 * Convert runs repo.convert (preview, then apply) through [execute]; a 'failed' one lists its failures; any other shows nothing.
 * Shared by the onboarding Enable offer and the Register dialog, so every JetBrains registration path offers the conversion.
 */
/** Runs a conversion under a progress indicator titled `title` (t10). */
fun interface ProgressRunner {
    fun run(title: String, task: Runnable)
}

/** The IDE's background progress indicator: an indeterminate Backgroundable task. */
object BackgroundProgress : ProgressRunner {
    override fun run(title: String, task: Runnable) {
        com.intellij.openapi.progress.ProgressManager.getInstance().run(
            object : com.intellij.openapi.progress.Task.Backgroundable(null, title, false) {
                override fun run(indicator: com.intellij.openapi.progress.ProgressIndicator) {
                    indicator.isIndeterminate = true
                    task.run()
                }
            },
        )
    }
}

class ConversionReporter(
    private val gateway: DaemonGateway,
    private val notify: (message: String) -> Unit,
    private val execute: (Runnable) -> Unit,
    private val conversionOffer: ConversionOffer = NotificationConversionOffer,
    private val progress: ProgressRunner = ProgressRunner { _, task -> execute(task) },
) {
    private val log = logger<ConversionReporter>()

    fun report(projectRootPath: String, conversion: RepoConversion?) {
        when (conversion?.conversion) {
            "offered" -> {
                val changes = conversion.changes?.let { " ($it change${if (it == 1) "" else "s"})" } ?: ""
                conversionOffer.offerConvert(
                    projectRootPath,
                    "insrc: this project's workflow records are in an older format$changes. Convert them to the current format?",
                ) { convertWithProgress(projectRootPath) }
            }
            "failed" -> notify(failureMessage(
                "insrc: this project's workflow records are in an older format but cannot be converted yet. Resolve this, then use Tools > $ACTION_TEXT.",
                conversion.failures,
            ))
            else -> Unit
        }
    }

    /**
     * The Convert action (t10): for a registered project, run the preview off the EDT and say there is nothing to
     * convert, list the problems, or ask Convert and, on the user's yes, convert under a progress indicator.
     */
    fun convertCommand(projectRootPath: String) {
        execute {
            try {
                if (!gateway.isProjectRegistered(projectRootPath)) {
                    notify("insrc: this project is not registered. Register it first (Project view > insrc > Register Repo).")
                    return@execute
                }
                when (val preview = gateway.previewConversion(projectRootPath)) {
                    is ConversionPreview.Current -> notify("insrc: the workflow records are already in the current format; there is nothing to convert.")
                    is ConversionPreview.Refused -> notify("insrc: the workflow records cannot be converted yet: ${preview.error}")
                    is ConversionPreview.Problems -> notify(failureMessage("insrc: these workflow records cannot be converted, so nothing was changed.", preview.failures))
                    is ConversionPreview.Ready -> conversionOffer.offerConvert(
                        projectRootPath,
                        "insrc: this project's workflow records are in an older format. Convert them to the current format (${if (preview.changes == 0) "only the format marker changes" else "${preview.changes} change${if (preview.changes == 1) "" else "s"}"})?",
                    ) { convertWithProgress(projectRootPath) }
                }
            } catch (t: Throwable) {
                log.warn("insrc: checking $projectRootPath for conversion failed", t)
                runCatching { notify("insrc could not check this project's workflow records for conversion: ${t.message ?: t.javaClass.simpleName}") }
            }
        }
    }

    private fun convertWithProgress(projectRootPath: String) {
        progress.run(PROGRESS_TITLE) {
            try {
                when (val outcome = gateway.convertRepo(projectRootPath)) {
                    is ConvertOutcome.Converted -> notify("insrc converted this project's workflow records.")
                    is ConvertOutcome.Failed -> notify(failureMessage("insrc could not convert this project's workflow records: ${outcome.error}", outcome.failures))
                }
            } catch (t: Throwable) {
                log.warn("insrc: converting $projectRootPath failed", t)
                runCatching { notify("insrc could not convert this project's workflow records.") }
            }
        }
    }

    private fun failureMessage(head: String, failures: List<ConversionFailure>): String =
        if (failures.isEmpty()) head else head + "\n" + failures.joinToString("\n") { "${it.path}: ${it.reason}" }

    companion object {
        /** The Tools-menu action's text, named by the daemon's refusal of an unconverted repository. */
        const val ACTION_TEXT = "Convert insrc Workflow Records"
        const val PROGRESS_TITLE = "insrc: converting the workflow records to the current format"

        /** The production reporter: the app-scoped gateway, 'insrc' notifications, and the app pool for the conversion. */
        fun production(): ConversionReporter = ConversionReporter(
            gateway = com.intellij.openapi.components.service<ai.insors.insrc.jetbrains.daemon.DaemonGatewayService>(),
            notify = { message ->
                com.intellij.notification.NotificationGroupManager.getInstance()
                    .getNotificationGroup("insrc")
                    .createNotification(message, com.intellij.notification.NotificationType.INFORMATION)
                    .notify(null)
            },
            execute = { r -> com.intellij.util.concurrency.AppExecutorUtil.getAppExecutorService().execute(r) },
            progress = BackgroundProgress,
        )
    }
}
