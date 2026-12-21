package ai.insors.insrc.jetbrains.installer

import ai.insors.insrc.jetbrains.daemon.DaemonGatewayService
import ai.insors.insrc.jetbrains.daemon.DaemonState
import com.intellij.ide.plugins.PluginManagerCore
import com.intellij.notification.Notification
import com.intellij.notification.NotificationType
import com.intellij.notification.NotificationsManager
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.actionSystem.ActionPlaces
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.actionSystem.impl.SimpleDataContext
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.components.service
import com.intellij.openapi.extensions.PluginId
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.ex.ProjectManagerEx
import com.intellij.openapi.startup.ProjectActivity
import com.intellij.terminal.ui.TerminalWidget
import com.intellij.util.concurrency.AppExecutorUtil
import com.google.gson.Gson
import com.google.gson.JsonObject
import org.jetbrains.plugins.terminal.ShellTerminalWidget
import org.jetbrains.plugins.terminal.TerminalToolWindowManager
import java.awt.Container
import java.awt.Window
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicReference
import javax.swing.JButton
import javax.swing.JDialog
import javax.swing.JTextArea
import javax.swing.Timer

/** Installed only inside the disposable host profile used by the native installer test. */
class InstallerHostDriver : ProjectActivity {
    private class DiscoveryFailure(message: String, cause: Throwable? = null) : IllegalStateException(message, cause)

    internal companion object {
        private val installerRejectionPrefixes = listOf(
            "The installer ", "The packaged installer ", "The insrc installation ",
            "The interrupted install ", "The selected installation ", "A qualified installer ",
            "The verified installer ", "Private installer content ",
        )

        fun rejectInstallerPreparation(label: String, notices: List<Notification>) {
            val rejection = notices.lastOrNull {
                it.content == "Finish the current installer command before upgrading." ||
                    (it.type != NotificationType.INFORMATION && installerRejectionPrefixes.any(it.content::startsWith))
            }
            if (rejection != null) error("JetBrains installer rejected $label: ${rejection.content}")
        }

        fun terminalUnavailableReason(title: String?, content: Container): String? {
            if (title != "insrc Installer") return null
            return installerDialogReason(content)
        }

        private fun installerDialogReason(content: Container): String? = when (content) {
            is JTextArea -> content.text.lineSequence().firstOrNull()
                ?.takeIf { it == "The native Terminal is unavailable. Run this verified command in a local terminal:" }
                ?.substringBefore(". ")
            else -> content.components.filterIsInstance<Container>().firstNotNullOfOrNull(::installerDialogReason)
        }

        fun <T : Any> newInstallerWidget(previous: List<T>, tabs: List<Pair<String, T>>): T? =
            tabs.singleOrNull { (title, widget) -> title == "insrc Installer" && previous.none { it === widget } }?.second
    }

    internal class DiscoveryDeadline(private val timeoutMs: Long = 30_000, private val nanoTime: () -> Long = System::nanoTime) {
        private val expiresAt = nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs)

        fun <T> dispatch(label: String, schedule: (Runnable) -> Unit, interruptible: Boolean = false, action: () -> T): T {
            remaining(label)
            val task = FutureTask {
                remaining(label)
                action()
            }
            try {
                schedule(task)
                val result = task.get(remaining(label), TimeUnit.NANOSECONDS)
                remaining(label)
                return result
            } catch (failure: ExecutionException) {
                val cause = failure.cause ?: failure
                throw DiscoveryFailure("JetBrains installer discovery failed during $label: ${cause.message}", cause)
            } catch (_: TimeoutException) {
                timedOut(label)
            } finally {
                task.cancel(interruptible)
            }
        }

        fun <T : Any> await(label: String, read: () -> T?): T {
            while (true) {
                remaining(label)
                val value = read()
                val remaining = remaining(label)
                if (value != null) return value
                TimeUnit.NANOSECONDS.sleep(minOf(remaining, TimeUnit.MILLISECONDS.toNanos(100)))
            }
        }

        fun awaitStartupSelection(label: String, location: InstallerLocation, status: InstallerStatus, releaseId: String?,
            read: () -> DaemonInstallationState): InstallerInspection {
            var observation = "no startup observation"
            try {
                return await(label) {
                    val state = read()
                    val inspection = state.inspection
                    observation = "status=${inspection?.status}, release=${inspection?.selected?.releaseId}, diagnostic=${state.diagnostic}"
                    if (state.starting || inspection?.status != status || inspection.selected?.releaseId != releaseId) {
                        return@await null
                    }
                    if (status == InstallerStatus.READY) {
                        val binding = state.binding as? DaemonBinding.Managed ?: return@await null
                        if (binding.location != location || binding.endpoint != location.endpoint ||
                            binding.selected != inspection.selected || binding.daemon != inspection.daemon ||
                            binding.daemon.releaseId != releaseId) return@await null
                    }
                    inspection
                }
            } catch (failure: DiscoveryFailure) {
                throw DiscoveryFailure("${failure.message}. Last packaged startup observation: $observation", failure)
            }
        }

        private fun remaining(label: String): Long = (expiresAt - nanoTime()).takeIf { it > 0 } ?: timedOut(label)

        private fun timedOut(label: String): Nothing = throw DiscoveryFailure("JetBrains installer discovery exceeded $timeoutMs ms while waiting for $label")
    }

    override suspend fun execute(project: Project) {
        val scenario = System.getenv("INSRC_JETBRAINS_HOST_SCENARIO")?.let(Path::of) ?: return
        val spec = Gson().fromJson(Files.readString(scenario), JsonObject::class.java)
        if (project.basePath != spec["project"].asString) return
        AppExecutorUtil.getAppExecutorService().execute {
            val root = scenario.parent
            val phase = spec["phase"].asString
            val result = runCatching { Scenario(project, root, spec).run(phase) }
            val output = spec.get("output")?.asString?.let(Path::of) ?: root.resolve("jetbrains-$phase-result.json")
            Files.writeString(output, Gson().toJson(result.fold(
                onSuccess = { mapOf("ok" to true, "evidence" to it) },
                onFailure = {
                    mapOf("ok" to false, "error" to it.stackTraceToString(),
                        "discoveryFailure" to generateSequence(it) { failure -> failure.cause }.any { failure -> failure is DiscoveryFailure })
                },
            )))
            val application = ApplicationManager.getApplication()
            application.invokeLater({ application.exit(true, true, false) }, ModalityState.any())
        }
    }

    private class Scenario(private val project: Project, private val root: Path, private val spec: JsonObject) {
        private val daemon = service<ManagedDaemonService>()
        private val control = requireNotNull(daemon.control)
        private val home = control.location.home
        private val mode = spec["mode"].asString
        private val previous = spec["previous"].asString
        private val candidate = spec["candidate"].asString
        private val prompts = home.resolve("vscode-fixture-prompts")
        private val terminalResult = home.resolve("vscode-fixture-terminal-result")
        private val tui = home.resolve("tui-started")
        private val hold = home.resolve("vscode-fixture-hold-drain")
        private val release = home.resolve("vscode-fixture-release-drain")
        private val log = root.resolve("jetbrains-host-progress")
        private val app = ApplicationManager.getApplication()
        private val readinessMs = spec["readinessMs"]?.asLong ?: 120_000L

        private inner class TerminalDiscovery(val deadline: DiscoveryDeadline = DiscoveryDeadline()) {
            private val diagnostic = AtomicReference<String>()

            fun lookupWarning(): Notification = observe("the startup upgrade lookup warning") {
                currentNotifications().firstOrNull { isLookupWarning(it) }
            }

            fun offer(releaseId: String, label: String): Notification = observe(label) {
                val notices = currentNotifications()
                notices.lastOrNull { isLookupWarning(it) }?.let { diagnostic.set(it.content) }
                notices.firstOrNull { it.title == "insrc daemon upgrade available" && it.content.contains(releaseId) }
            }

            fun requestUpgradeRefresh() {
                background("requesting an upgrade refresh") {
                    service<InstallerUpgradeService>().requestRefresh()
                }
            }

            fun logDiscoveryWait(label: String) {
                background("recording discovery of $label") {
                    logWait(label)
                }
            }

            fun promptBaseline(): Int = background("reading the installer prompt baseline") { readPrompts().size }

            fun <T> background(label: String, action: () -> T): T =
                deadline.dispatch(label, AppExecutorUtil.getAppExecutorService()::execute, interruptible = true, action = action)

            fun open(label: String, command: () -> Unit): TerminalWidget {
                val baseline = ui("existing widgets and notifications before $label") {
                    Triple(currentWidgets(), currentNotifications().toSet(), visibleDialogs().toSet())
                }
                ui("$label command", command)
                return observe("a new terminal after $label") {
                    for (dialog in visibleDialogs().filterNot { it in baseline.third }) {
                        val reason = terminalUnavailableReason(dialog.title, dialog.contentPane) ?: continue
                        dialog.dispose()
                        error("JetBrains installer rejected $label: $reason")
                    }
                    val notices = currentNotifications().filter { it !in baseline.second && it.groupId == "insrc" }
                    rejectInstallerPreparation(label, notices)
                    notices.lastOrNull { it.type != NotificationType.INFORMATION }?.let { diagnostic.set(it.content) }
                    newInstallerWidget(baseline.first, terminalTabs())
                }
            }

            fun expectNoNewTerminal(label: String, verify: () -> Unit = {}, command: () -> Unit) {
                val before = ui("existing widgets before $label") { currentWidgets() }
                ui("$label command", command)
                verify()
                check(ui("no new terminal after $label") { currentWidgets() == before }) {
                    "$label opened an unexpected native terminal"
                }
            }

            private fun <T : Any> observe(label: String, read: () -> T?): T {
                logDiscoveryWait(label)
                try {
                    return deadline.await(label) { ui(label, read) }
                } catch (failure: IllegalStateException) {
                    val last = diagnostic.get() ?: throw failure
                    throw IllegalStateException("${failure.message}. Latest installer notification: $last", failure)
                }
            }

            private fun <T> ui(label: String, action: () -> T): T =
                deadline.dispatch(label, { app.invokeLater(it, ModalityState.any()) }, action = action)

            private fun isLookupWarning(notification: Notification): Boolean =
                notification.groupId == "insrc" && notification.content.startsWith("Could not check for an insrc upgrade")
        }

        fun run(phase: String): Map<String, Any> {
            val plugin = requireNotNull(PluginManagerCore.getPlugin(PluginId.getId("ai.insors.insrc")))
            check(plugin.version == spec["packageVersion"].asString)
            val script = control.verifiedScript()
            check(script.digest == spec["scriptSha256"].asString)
            check(control.location.endpoint.toString() == spec["endpoint"].asString)
            val evidence = if (spec["exactPhase"]?.asBoolean == true) exactNative(phase) else when (phase) {
                "install" -> install()
                "upgrade" -> upgrade()
                "reopened" -> reopened()
                else -> error("Unexpected host scenario $phase")
            }
            return evidence + mapOf("packageVersion" to plugin.version, "scriptSha256" to script.digest,
                "scriptPath" to script.verifiedPath().toString(), "endpoint" to control.location.endpoint.toString())
        }

        private fun exactNative(phase: String): Map<String, Any> {
            val expected = if (phase == "install") previous else candidate
            val (terminal, discoveryMs) = discoverExactTerminal(phase)
            fun screen(): String = edt { ShellTerminalWidget.asShellJediTermWidget(terminal)?.text.orEmpty() }
            val capture = root.resolve("jetbrains-$phase-screen.log")
            fun retainScreen() { Files.writeString(capture, screen().takeLast(256 * 1024)) }
            fun answer(prompt: Regex, value: String) {
                await("native installer asks ${prompt.pattern}") { screen().takeIf { prompt.containsMatchIn(it) } }
                retainScreen()
                send(terminal, "$value\r")
            }
            try {
                if (phase == "install") {
                    val answers = spec["deliveryAnswers"].asJsonArray.map { it.asString }
                    answer(Regex("Delivery mode: bundle or dev"), answers[0])
                    answer(Regex(if (mode == "bundle") "GitHub repository" else "Source repository URL:"), answers[1])
                    answer(Regex(if (mode == "bundle") "Release channel" else "Source branch:"), answers[2])
                } else answer(Regex("Upgrade [^\\n]+ to [^\\n]+\\? \\[y/N]"), "yes")
                val dependency = Regex("Install and start Ollama")
                val confirm = Regex("(?:Upgrade|Install) this installation at .*\\? \\[y/N]")
                val prompt = await("native terminal asks for consent") {
                    val text = screen()
                    if (confirm.containsMatchIn(text)) "confirm" else if (dependency.containsMatchIn(text)) "dependency" else null
                }
                if (prompt == "dependency") answer(dependency, if (spec["installOllama"]?.asBoolean == true) "yes" else "no")
                answer(confirm, "yes")
                val terminalText = await("original native terminal displays the installed TUI") {
                    val text = screen()
                    check(!text.contains("Installation completed; the TUI could not open")) { "The installed TUI failed after readiness" }
                    text.takeIf { Regex("Daemon.{0,80}Repos.{0,80}Workflows", RegexOption.DOT_MATCHES_ALL).containsMatchIn(it) }
                }
                val ready = selected(InstallerStatus.READY, expected)
                val operation = requireNotNull(ready.last?.takeIf { it.phase == "ready" })
                val instance = requireNotNull(ready.daemon?.instanceId)
                connected(expected)
                send(terminal, "q")
                keepShell(terminal, "exact")
                return mapOf("operationId" to operation.operationId, "releaseId" to expected, "instanceId" to instance,
                    "sawTui" to true, "consent" to true, "terminal" to terminalText, "discoveryMs" to discoveryMs)
            } finally {
                retainScreen()
            }
        }

        private fun discoverExactTerminal(phase: String): Pair<TerminalWidget, Map<String, Long>> {
            val install = phase == "install"
            check(install || phase == "upgrade")
            val status = if (install) InstallerStatus.MISSING else InstallerStatus.READY
            val releaseId = if (install) null else previous
            val started = System.nanoTime()
            fun elapsedMs() = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
            val discovery = TerminalDiscovery()
            val selectionLabel = "$phase selection ($status)"
            discovery.logDiscoveryWait(selectionLabel)
            discovery.deadline.awaitStartupSelection(selectionLabel, control.location, status, releaseId, daemon::state)
            val timing = mutableMapOf("startupSelection" to elapsedMs())
            val terminal = if (install) {
                openTerminal("InstallDaemon", discovery)
            } else {
                discovery.requestUpgradeRefresh()
                val offer = discovery.offer(candidate, "packaged startup to offer the exact successor")
                timing["offer"] = elapsedMs()
                discovery.open("accepting the upgrade offer") { fireOffer(offer, "Open Installer") }
            }
            timing["terminal"] = elapsedMs()
            return terminal to timing
        }

        private fun install(): Map<String, Any> {
            val firstDiscovery = TerminalDiscovery()
            firstDiscovery.deadline.await("the IDE to observe the missing fixture") {
                daemon.state().takeIf { it.inspection?.status == InstallerStatus.MISSING }
            }
            var baseline = firstDiscovery.promptBaseline()
            var terminal = openTerminal("InstallDaemon", firstDiscovery)
            TerminalDiscovery().expectNoNewTerminal("the duplicate install") { execute(action("InstallDaemon")) }
            val answers = spec["deliveryAnswers"].asJsonArray.map { it.asString }
            if (mode == "bundle") {
                await("first terminal prompt") { readPrompts().firstOrNull() }
                send(terminal, "\u0003")
                await("cancelled installer outcome") { read(terminalResult).takeIf { it.contains("cancelled") || it.contains("\"code\":130") } }
                check(!Files.exists(tui)) { "A cancelled installer reached the TUI" }
                keepShell(terminal, "cancelled")
                val retryDiscovery = TerminalDiscovery()
                baseline = retryDiscovery.promptBaseline()
                retryDiscovery.background("parking the cancelled install fixture") {
                    Files.move(home, Path.of(spec["parked"].asString))
                }
                retryDiscovery.deadline.await("fixture returns to missing after cancellation") {
                    daemon.state().takeIf { it.inspection?.status == InstallerStatus.MISSING }
                }
                terminal = openTerminal("InstallDaemon", retryDiscovery)
            }
            reply(terminal, baseline, answers + "yes")
            var interrupted: String? = null
            if (mode == "dev") {
                val blocked = selected(InstallerStatus.BLOCKED, null)
                interrupted = requireNotNull(blocked.retry?.takeIf { it.kind == "install-cleanup" }).operationId
                check(!Files.exists(tui)) { "A failed install reached the TUI" }
                keepShell(terminal, "failed")
                await("IDE observes owner-correlated first-install cleanup") {
                    daemon.state().inspection?.retry?.takeIf { it == blocked.retry }
                }
                val retryDiscovery = TerminalDiscovery()
                val retryStart = retryDiscovery.promptBaseline()
                terminal = openTerminal("RetryInstallDaemon", retryDiscovery)
                reply(terminal, retryStart, listOf("yes") + answers + "yes")
            }
            val ready = selected(InstallerStatus.READY, previous)
            val operation = requireNotNull(ready.last?.operationId)
            check(operation != interrupted && installLaunchReady(operation, control.inspect(operation)))
            if (interrupted != null) {
                val cleanup = Gson().fromJson(Files.readString(home.resolve("install/operations/$interrupted/install-retry.json")), JsonObject::class.java)
                check(cleanup["cleanupComplete"].asBoolean && cleanup["operationId"].asString == interrupted)
            }
            val tuiRecord = await("installed TUI starts on the native terminal") {
                read(tui).takeIf(String::isNotEmpty)?.let { Gson().fromJson(it, JsonObject::class.java) }
            }
            check(tuiRecord["release"].asString == previous && tuiRecord["tty"].asBoolean)
            check(tuiRecord["device"].asLong > 0 && tuiRecord["device"].asLong == read(home.resolve("vscode-fixture-terminal-device")).toLong())
            val visibleTui = "Insrc fixture TUI ready"
            await("the original terminal displays the TUI output") {
                edt { ShellTerminalWidget.asShellJediTermWidget(terminal)?.text?.contains(visibleTui) == true }.takeIf { it }
            }
            keepShell(terminal, "installed")
            connected(previous)
            Files.writeString(hold, "hold")
            invoke("RestartDaemon")
            val active = await("actual restart reaches graceful quiescing") {
                control.inspect().active?.takeIf { it.phase == "quiescing" }
            }
            check(active.operationId != operation)
            check(edt { ProjectManagerEx.getInstanceEx().forceCloseProject(project, true) })
            check(project.isDisposed)
            check(control.inspect().active?.operationId == active.operationId)
            return mapOf("initial" to operation, "restart" to active.operationId, "oldInstance" to requireNotNull(ready.daemon).instanceId,
                "delivery" to mode, "projectClosed" to true, "sameTerminalTui" to true, "shellRetained" to true,
                "visibleTui" to visibleTui, "restartDiagnostic" to ownerOperationDetail(active))
        }

        private fun upgrade(): Map<String, Any> {
            val predecessor = TerminalDiscovery()
            val selectionLabel = "the restarted predecessor release"
            val restarted = predecessor.deadline.await(selectionLabel) {
                predecessor.background(selectionLabel) { selectedInspection(InstallerStatus.READY, previous) }
            }
            val restart = spec["restart"].asString
            check(restarted.last?.operationId == restart && restarted.daemon?.instanceId != spec["oldInstance"].asString)
            connected(previous, predecessor)
            val warning = TerminalDiscovery().lookupWarning()
            check(warning.content.contains("retry"))
            val offered = home.resolve("vscode-fixture-offer.json")
            Files.copy(root.resolve("declined-offer.json"), offered)
            val declinedCandidate = spec["declinedCandidate"].asString
            val declineDiscovery = TerminalDiscovery()
            val declineOffer = declineDiscovery.offer(declinedCandidate, "updated plugin to offer the first exact successor")
            val declineLabel = "the predecessor after dismissing its upgrade offer"
            declineDiscovery.expectNoNewTerminal("dismissing the upgrade offer", verify = {
                val declined = declineDiscovery.deadline.await(declineLabel) {
                    declineDiscovery.background(declineLabel) { selectedInspection(InstallerStatus.READY, previous) }
                }
                check(declined.selected == restarted.selected && declined.daemon == restarted.daemon && declined.last == restarted.last)
            }) { fireOffer(declineOffer, "Dismiss") }
            Files.copy(root.resolve("next-offer.json"), offered, java.nio.file.StandardCopyOption.REPLACE_EXISTING)
            val discovery = TerminalDiscovery()
            discovery.requestUpgradeRefresh()
            val offer = discovery.offer(candidate, "startup to offer the exact replacement after retry")
            val promptCount = discovery.promptBaseline()
            val terminal = discovery.open("accepting the upgrade offer") { fireOffer(offer, "Open Installer") }
            reply(terminal, promptCount, listOf("yes", "yes"))
            val blocked = selected(InstallerStatus.BLOCKED, previous)
            val operation = requireNotNull(blocked.active)
            check(blocked.retry == InstallerRetry("upgrade", operation.operationId))
            check(operation.hook == InstallerHook("graph-format", "1", "run"))
            keepShell(terminal, "blocked-upgrade")
            await("IDE can retry the exact blocked migration") { daemon.state().inspection?.retry?.takeIf { it == blocked.retry } }
            check(edt { ProjectManagerEx.getInstanceEx().forceCloseProject(project, true) })
            check(project.isDisposed)
            return mapOf("reloadedRestart" to restart, "declinedRelease" to previous, "declinedCandidate" to declinedCandidate,
                "blockedUpgrade" to operation.operationId, "blockedDiagnostic" to ownerOperationDetail(operation),
                "restartedInstance" to requireNotNull(restarted.daemon).instanceId, "exactOffer" to candidate)
        }

        private fun reopened(): Map<String, Any> {
            val blockedId = spec["blockedUpgrade"].asString
            val operation = await("reopened project observes the original blocked migration and diagnostic") {
                val inspection = daemon.state().inspection ?: return@await null
                inspection.active?.takeIf { inspection.status == InstallerStatus.BLOCKED && inspection.selected?.releaseId == previous &&
                    it.operationId == blockedId && it.errorCode == "migration-hook-failed" &&
                    it.hook == InstallerHook("graph-format", "1", "run") && inspection.retry == InstallerRetry("upgrade", blockedId) }
            }
            val diagnostic = ownerOperationDetail(operation)
            check(diagnostic == spec["blockedDiagnostic"].asString)
            invoke("RetryMigration")
            val upgraded = selected(InstallerStatus.READY, candidate)
            check(upgradeLaunchReady(operation.operationId, candidate, control.inspect(operation.operationId)))
            check(upgraded.daemon?.instanceId != spec["restartedInstance"].asString)
            connected(candidate)
            await("IDE verifies the exact migration before enabling the next action") {
                notifications().firstOrNull { it.content == "Migration completed and the selected insrc daemon is ready." }
            }

            Files.deleteIfExists(release)
            Files.writeString(hold, "hold")
            invoke("StopDaemon")
            val graceful = await("graceful stop starts on the selected daemon") { control.inspect().active?.takeIf { it.phase == "quiescing" } }
            val native = spec["immediateCapability"].asBoolean
            val escalate = spec["immediate"].asBoolean
            if (native) {
                val proof = await("IDE discovers live immediate proof at shipped timing") { daemon.state().inspection?.immediateStop }
                check(proof.operationId == graceful.operationId && proof.releaseId == candidate && proof.instanceId == upgraded.daemon?.instanceId)
                if (escalate) {
                    confirm("Continue Graceful Shutdown")
                    check(control.inspect().active?.operationId == graceful.operationId)
                    confirm("Stop Immediately")
                }
            } else {
                check(control.inspect().immediateStop == null)
                check(daemon.state().inspection?.immediateStop == null)
            }
            if (!escalate) Files.writeString(release, "release")
            val stopped = selected(InstallerStatus.STOPPED, candidate)
            check(stopped.last?.operationId == graceful.operationId && stopped.last.phase == "stopped")
            await("IDE corroborates the stop before enabling the next action") {
                notifications().firstOrNull { it.content == "The insrc daemon stopped." }
            }
            Files.deleteIfExists(hold)
            invoke("StartDaemon")
            val started = selected(InstallerStatus.READY, candidate)
            val start = requireNotNull(started.last?.takeIf { it.phase == "ready" && it.operationId != graceful.operationId })
            check(started.daemon?.instanceId != upgraded.daemon?.instanceId)
            connected(candidate)
            await("IDE confirms the fresh start") { notifications().firstOrNull { it.content == "The insrc daemon started." } }
            invoke("StopDaemon")
            val finished = selected(InstallerStatus.STOPPED, candidate)
            check(finished.last?.phase == "stopped" && finished.last.operationId != graceful.operationId)
            return mapOf("retainedDiagnostic" to diagnostic, "migrationRetry" to operation.operationId,
                "gracefulStop" to graceful.operationId, "freshStart" to start.operationId, "immediate" to escalate,
                "immediateProofAvailable" to native, "reconnected" to true)
        }

        private fun fireOffer(offer: Notification, label: String) {
            val action = requireNotNull(offer.actions.firstOrNull { it.templateText == label })
            val context = SimpleDataContext.builder().add(CommonDataKeys.PROJECT, project).add(Notification.KEY, offer).build()
            Notification.fire(offer, action, context)
        }

        private fun connected(releaseId: String, discovery: TerminalDiscovery? = null) {
            val label = "ordinary gateway rebinds to $releaseId"
            fun probe(): DaemonBinding.Managed? {
                val binding = daemon.state().binding as? DaemonBinding.Managed
                return binding?.takeIf { it.selected.releaseId == releaseId && it.endpoint == control.location.endpoint &&
                    service<DaemonGatewayService>().probe() == DaemonState.CURRENT }
            }
            if (discovery == null) await(label, ::probe)
            else discovery.deadline.await(label) { discovery.background(label, ::probe) }
        }

        private fun confirm(choice: String) = edt {
            var clicked = false
            val timer = Timer(50) {
                val dialog = visibleDialogs().firstOrNull { it.title == "Stop insrc Daemon Immediately" }
                val button = dialog?.let { buttons(it).firstOrNull { b -> b.text == choice } }
                if (button != null) {
                    clicked = true
                    button.doClick()
                }
            }
            timer.start()
            try { execute(action("StopDaemonImmediately")) } finally { timer.stop() }
            check(clicked) { "Immediate shutdown did not present the separate confirmation" }
        }

        private fun buttons(container: Container): List<JButton> = container.components.flatMap {
            when (it) { is JButton -> listOf(it); is Container -> buttons(it); else -> emptyList() }
        }

        private fun visibleDialogs(): List<JDialog> = Window.getWindows().filterIsInstance<JDialog>().filter { it.isShowing }

        private fun openTerminal(id: String, discovery: TerminalDiscovery = TerminalDiscovery()): TerminalWidget =
            discovery.open(id) { execute(action(id)) }

        private fun keepShell(terminal: TerminalWidget, stage: String) {
            val marker = root.resolve("idle-$stage")
            val literal = "'${marker.toString().replace("'", "'\\''")}'"
            edt { terminal.sendCommandToExecute("printf retained > $literal") }
            await("original shell retained after $stage") { read(marker).takeIf { it == "retained" } }
            check(widgets().any { it === terminal })
        }

        private fun widgets(): List<TerminalWidget> = edt { currentWidgets() }
        private fun currentWidgets(): List<TerminalWidget> = TerminalToolWindowManager.getInstance(project).terminalWidgets.toList()
        private fun terminalTabs(): List<Pair<String, TerminalWidget>> =
            currentWidgets().map { it.terminalTitle.buildTitle() to it }
        private fun notifications(): List<Notification> = edt { currentNotifications() }
        private fun currentNotifications(): List<Notification> =
            NotificationsManager.getNotificationsManager().getNotificationsOfType(Notification::class.java, project).toList()

        private fun readPrompts(): List<String> = read(prompts).lineSequence().filter(String::isNotBlank).toList()
        private fun reply(widget: TerminalWidget, baseline: Int, values: List<String>) {
            values.forEachIndexed { index, value ->
                await("terminal prompt ${baseline + index + 1}") { readPrompts().getOrNull(baseline + index) }
                send(widget, "$value\r")
            }
        }

        private fun send(widget: TerminalWidget, input: String) = edt { requireNotNull(widget.ttyConnector).write(input) }
        private fun read(path: Path): String = if (Files.isRegularFile(path)) Files.readString(path) else ""
        private fun selected(status: InstallerStatus, releaseId: String?): InstallerInspection = await("owner is $status on $releaseId") {
            selectedInspection(status, releaseId)
        }

        private fun selectedInspection(status: InstallerStatus, releaseId: String?): InstallerInspection? =
            runCatching { control.inspect() }.getOrNull()?.takeIf { it.status == status && it.selected?.releaseId == releaseId }

        private fun invoke(name: String) = edt { execute(action(name)) }
        private fun action(name: String): AnAction = requireNotNull(ActionManager.getInstance().getAction("ai.insors.insrc.$name"))
        private fun execute(action: AnAction) {
            val event = AnActionEvent.createFromAnAction(action, null, ActionPlaces.UNKNOWN, SimpleDataContext.getSimpleContext(CommonDataKeys.PROJECT, project))
            action.actionPerformed(event)
        }

        private fun logWait(label: String) {
            Files.writeString(log, "Waiting for $label\n", java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND)
        }

        private fun <T : Any> await(label: String, read: () -> T?): T {
            logWait(label)
            val start = System.nanoTime()
            while (System.nanoTime() - start < TimeUnit.MILLISECONDS.toNanos(readinessMs)) {
                read()?.let { return it }
                Thread.sleep(100)
            }
            error("Timed out waiting for $label")
        }

        private fun <T> edt(action: () -> T): T {
            var result: Result<T>? = null
            app.invokeAndWait({ result = runCatching(action) }, ModalityState.any())
            return requireNotNull(result).getOrThrow()
        }
    }
}
