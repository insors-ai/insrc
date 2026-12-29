package ai.insors.insrc.jetbrains.onboarding

import ai.insors.insrc.jetbrains.daemon.ConversionFailure
import ai.insors.insrc.jetbrains.daemon.ConvertOutcome
import ai.insors.insrc.jetbrains.daemon.DaemonGateway
import ai.insors.insrc.jetbrains.daemon.RepoConversion
import com.intellij.openapi.diagnostic.logger

/**
 * Acts on repo.add's conversion report after a registration (Story e1bfe4a4 s4): an 'offered' report shows a notice whose
 * Convert runs repo.convert (preview, then apply) through [execute]; a 'failed' one lists its failures; any other shows nothing.
 * Shared by the onboarding Enable offer and the Register dialog, so every JetBrains registration path offers the conversion.
 */
class ConversionReporter(
    private val gateway: DaemonGateway,
    private val notify: (message: String) -> Unit,
    private val execute: (Runnable) -> Unit,
    private val conversionOffer: ConversionOffer = NotificationConversionOffer,
) {
    private val log = logger<ConversionReporter>()

    fun report(projectRootPath: String, conversion: RepoConversion?) {
        when (conversion?.conversion) {
            "offered" -> {
                val changes = conversion.changes?.let { " ($it change${if (it == 1) "" else "s"})" } ?: ""
                conversionOffer.offerConvert(
                    projectRootPath,
                    "insrc: this project's workflow records are in an older format$changes. Convert them to the current format?",
                ) {
                    execute {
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
            }
            "failed" -> notify(failureMessage("insrc could not check this project's workflow records for conversion.", conversion.failures))
            else -> Unit
        }
    }

    private fun failureMessage(head: String, failures: List<ConversionFailure>): String =
        if (failures.isEmpty()) head else head + "\n" + failures.joinToString("\n") { "${it.path}: ${it.reason}" }

    companion object {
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
        )
    }
}
