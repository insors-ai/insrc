package ai.insors.insrc.jetbrains.installer

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.ToolWindowManager
import org.jetbrains.plugins.terminal.TerminalTabState
import org.jetbrains.plugins.terminal.TerminalToolWindowManager

/** Loaded only by the optional Terminal descriptor. */
internal class JetBrainsInstallerTerminal(private val project: Project) : InstallerTerminalHost {
    override fun open(): InstallerTerminalWidget? {
        ApplicationManager.getApplication().assertIsDispatchThread()
        if (project.isDisposed) return null
        val window = ToolWindowManager.getInstance(project).getToolWindow("Terminal") ?: return null
        val contents = window.contentManager // Initializes native Terminal content when the tool window has never been opened.
        val manager = TerminalToolWindowManager.getInstance(project)
        if (manager.toolWindow !== window) return null
        val before = manager.terminalWidgets.toList()
        manager.createNewSession(manager.terminalRunner, TerminalTabState().apply {
            myTabName = "insrc Installer"
            myIsUserDefinedTabTitle = true
            myWorkingDirectory = project.basePath
            myShellCommand = listOf("/bin/sh", "-i")
        })
        val widget = manager.terminalWidgets.singleOrNull { candidate -> before.none { it === candidate } } ?: return null
        return object : InstallerTerminalWidget {
            override fun focus() {
                if (project.isDisposed) return
                val content = contents.contents.firstOrNull { TerminalToolWindowManager.findWidgetByContent(it) === widget } ?: return
                contents.setSelectedContent(content)
                window.activate { widget.requestFocus() }
            }

            override fun onClose(parent: Disposable, closed: () -> Unit) {
                widget.addTerminationCallback(Runnable {
                    val application = ApplicationManager.getApplication()
                    if (application.isDispatchThread) closed() else application.invokeLater(closed)
                }, parent)
            }

            override fun send(command: String) = widget.sendCommandToExecute(command)
        }
    }
}
