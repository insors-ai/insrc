package ai.insors.insrc.jetbrains.actions

import ai.insors.insrc.jetbrains.daemon.DaemonGatewayImpl
import ai.insors.insrc.jetbrains.daemon.DaemonResult
import ai.insors.insrc.jetbrains.daemon.DaemonRpc
import ai.insors.insrc.jetbrains.onboarding.ConversionOffer
import ai.insors.insrc.jetbrains.onboarding.ConversionReporter
import ai.insors.insrc.jetbrains.onboarding.ProgressRunner
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

/** Story e1bfe4a4 s4 / t10: the Convert insrc Workflow Records action over the real gateway and a scripted daemon. */
class ConvertRecordsActionTest {

    private val root = "/work/project"

    private class ScriptedRpc(
        private val registered: Boolean = true,
        private val previewOk: Boolean = true,
        private val previewError: String? = null,
        private val changes: Int = 3,
        private val problems: List<Map<String, Any?>> = emptyList(),
        private val needed: Boolean? = null,
    ) : DaemonRpc {
        val calls = mutableListOf<String>()
        override fun call(method: String, params: Map<String, Any?>): DaemonResult = call(method, params, true)
        override fun call(method: String, params: Map<String, Any?>, resultErrorIsFailure: Boolean): DaemonResult {
            calls += if (method == "repo.convert") "convert:${params["mode"]}" else method
            return when (method) {
                "repo.list" -> DaemonResult(ok = true, list = if (registered) listOf(mapOf("path" to "/work/project")) else emptyList())
                "repo.convert" -> if (params["mode"] == "preview") {
                    if (!previewOk) DaemonResult(ok = false, error = previewError)
                    else DaemonResult(ok = true, data = mapOf("mode" to "preview", "plan" to mapOf("problems" to problems, "changes" to List(changes) { mapOf<String, Any?>() })) + (if (needed == null) emptyMap() else mapOf("needed" to needed)))
                } else DaemonResult(ok = true, data = mapOf("mode" to "apply"))
                else -> DaemonResult(ok = false, error = "unexpected $method")
            }
        }
        fun converts() = calls.filter { it.startsWith("convert:") }
    }

    private class Offer : ConversionOffer {
        val messages = mutableListOf<String>()
        var onConvert: (() -> Unit)? = null
        override fun offerConvert(projectRootPath: String, message: String, onConvert: () -> Unit) {
            messages += message
            this.onConvert = onConvert
        }
    }

    private class Harness(rpc: ScriptedRpc) {
        val offer = Offer()
        val notes = mutableListOf<String>()
        val progressTitles = mutableListOf<String>()
        val reporter = ConversionReporter(
            DaemonGatewayImpl(rpc), { notes += it }, { it.run() }, offer,
            ProgressRunner { title, task -> progressTitles += title; task.run() },
        )
    }

    @Test
    fun convertAction_previewsAsksAndAppliesWithProgressOnYes() {
        val rpc = ScriptedRpc(changes = 3)
        val h = Harness(rpc)
        h.reporter.convertCommand(root)
        assertEquals(listOf("convert:preview"), rpc.converts(), "only the preview runs before the user answers")
        assertEquals(1, h.offer.messages.size)
        assertTrue(h.offer.messages[0].contains("older format") && h.offer.messages[0].contains("3 changes"), h.offer.messages[0])
        assertTrue(h.progressTitles.isEmpty())
        h.offer.onConvert!!.invoke() // the user presses Convert
        assertEquals(listOf("convert:preview", "convert:preview", "convert:apply"), rpc.converts())
        assertEquals(listOf(ConversionReporter.PROGRESS_TITLE), h.progressTitles, "the conversion ran under a progress indicator")
        assertTrue(h.notes.any { it.contains("converted this project's workflow records") }, h.notes.toString())
    }

    @Test
    fun convertAction_declinedAppliesNothing() {
        val rpc = ScriptedRpc()
        val h = Harness(rpc)
        h.reporter.convertCommand(root)
        // the notice is never answered: nothing beyond the preview, no progress
        assertEquals(listOf("convert:preview"), rpc.converts())
        assertTrue(h.progressTitles.isEmpty())
    }

    @Test
    fun convertAction_currentProblemsRefusedAndUnregistered_neverApply() {
        val current = ScriptedRpc(changes = 0)
        Harness(current).also { h ->
            h.reporter.convertCommand(root)
            assertTrue(h.offer.messages.isEmpty())
            assertTrue(h.notes.single().contains("nothing to convert"), h.notes.toString())
        }
        assertEquals(listOf("convert:preview"), current.converts())

        val problems = ScriptedRpc(problems = listOf(mapOf("file" to "/work/project/.insrc/artifacts/C.json", "reason" to "not valid JSON")))
        Harness(problems).also { h ->
            h.reporter.convertCommand(root)
            assertTrue(h.offer.messages.isEmpty())
            val note = h.notes.single()
            assertTrue(note.contains("\n.insrc/artifacts/C.json: not valid JSON"), note)
            assertFalse(note.contains("/work/project/"), "paths are repository-relative: $note")
        }
        assertEquals(listOf("convert:preview"), problems.converts())

        val dirty = ScriptedRpc(previewOk = false, previewError = "uncommitted changes under .insrc/artifacts and docs/epics: commit or stash them first, then convert (a.json)")
        Harness(dirty).also { h ->
            h.reporter.convertCommand(root)
            assertTrue(h.notes.single().contains("commit or stash them first"), h.notes.toString())
        }
        assertEquals(listOf("convert:preview"), dirty.converts())

        val unregistered = ScriptedRpc(registered = false)
        Harness(unregistered).also { h ->
            h.reporter.convertCommand(root)
            assertTrue(h.notes.single().contains("not registered"), h.notes.toString())
        }
        assertTrue(unregistered.converts().isEmpty())
    }

    @Test
    fun convertAction_markerOnlyUpgrade_isOfferedAndApplied() {
        // a version-1 marker with no record: no planned change, but the daemon says the upgrade is needed
        val rpc = ScriptedRpc(changes = 0, needed = true)
        val h = Harness(rpc)
        h.reporter.convertCommand(root)
        assertEquals(1, h.offer.messages.size, h.notes.toString())
        assertTrue(h.offer.messages[0].contains("only the format marker changes"), h.offer.messages[0])
        h.offer.onConvert!!.invoke()
        assertEquals(listOf("convert:preview", "convert:preview", "convert:apply"), rpc.converts())
        assertEquals(listOf(ConversionReporter.PROGRESS_TITLE), h.progressTitles)
    }

    @Test
    fun registrationConvert_showsProgressToo() {
        val rpc = ScriptedRpc()
        val h = Harness(rpc)
        h.reporter.report(root, ai.insors.insrc.jetbrains.daemon.RepoConversion("older", "offered", changes = 2))
        h.offer.onConvert!!.invoke()
        assertEquals(listOf(ConversionReporter.PROGRESS_TITLE), h.progressTitles)
        assertEquals(listOf("convert:preview", "convert:apply"), rpc.converts())
    }

    @Test
    fun convertAction_isRegisteredInTheToolsMenu() {
        val xml = File("src/main/resources/META-INF/plugin.xml").readText()
        val entry = xml.substringAfter("id=\"ai.insors.insrc.ConvertRecords\"").substringBefore("</action>")
        assertTrue(entry.contains("class=\"ai.insors.insrc.jetbrains.actions.ConvertRecordsAction\""), entry)
        assertTrue(entry.contains("text=\"${ConversionReporter.ACTION_TEXT}\""), entry)
        assertTrue(entry.contains("group-id=\"ToolsMenu\""), entry)
    }
}
