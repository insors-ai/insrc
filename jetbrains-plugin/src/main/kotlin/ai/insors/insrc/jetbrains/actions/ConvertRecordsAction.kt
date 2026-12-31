package ai.insors.insrc.jetbrains.actions

import ai.insors.insrc.jetbrains.onboarding.ConversionReporter
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent

/**
 * Tools > Convert insrc Workflow Records (Story e1bfe4a4 s4 / t10): converts an already-registered project's
 * older-format workflow records. The registration check, the preview and the conversion all run off the EDT in the
 * shared [ConversionReporter]; nothing is converted without the user's Convert, and the conversion shows progress.
 */
class ConvertRecordsAction(
    private val reporter: () -> ConversionReporter = ConversionReporter::production,
) : AnAction() {

    override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

    override fun update(e: AnActionEvent) {
        e.presentation.isEnabledAndVisible = e.project?.basePath?.isNotBlank() == true
    }

    override fun actionPerformed(e: AnActionEvent) {
        val root = e.project?.basePath?.takeIf { it.isNotBlank() } ?: return
        reporter().convertCommand(root)
    }
}
