package ai.insors.insrc.jetbrains.installer

import ai.insors.insrc.jetbrains.connections.ConnectionProtocol
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import java.nio.file.Path
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.format.ResolverStyle
import java.util.Locale

internal class InstallerControlException(val code: String, message: String, cause: Throwable? = null) :
    IllegalStateException(message, cause)

internal data class InstallerLocation(val home: Path, val installationId: String = "default") {
    val endpoint: Path = home.resolve("daemon.sock")

    init {
        require(home.isAbsolute && home.normalize() == home && home.toString().none { it.code < 32 || it.code == 127 })
        require(InstallerProtocol.token.matches(installationId))
    }
}

internal data class InstallerTarget(val os: String, val arch: String, val baseline: String) {
    companion object {
        fun host(): Pair<String, String>? {
            val os = when (System.getProperty("os.name")) {
                "Mac OS X" -> "darwin"
                "Linux" -> "linux"
                else -> return null
            }
            val arch = when (System.getProperty("os.arch")) {
                "aarch64", "arm64" -> "arm64"
                "x86_64", "amd64" -> "x64"
                else -> return null
            }
            return os to arch
        }
    }
}

internal enum class InstallerStatus { MISSING, UNMANAGED, UNSUPPORTED, UNCERTAIN, READY, STOPPED, BUSY, BLOCKED }
internal enum class ManagerAction(val wire: String) {
    CHECK_UPGRADE("check-upgrade"), START("start"), STOP("stop"), RESTART("restart"), RETRY_MIGRATION("retry-migration")
}

internal data class SelectedInstallerRelease(val mode: String, val releaseId: String, val node: Path, val managerEntry: Path, val mcpEntry: Path?)
internal data class InstallerDaemon(val releaseId: String, val instanceId: String, val endpoint: Path)
internal data class InstallerHook(val id: String, val version: String, val stage: String)
internal data class InstallerOperation(val operationId: String, val phase: String, val errorCode: String?, val hook: InstallerHook? = null,
    val candidateId: String? = null, val message: String? = null)
internal data class InstallerOperationMatch(val operationId: String, val match: String)
internal data class InstallerRetry(val kind: String, val operationId: String)
internal data class ImmediateStopProof(val operationId: String, val releaseId: String, val instanceId: String)
internal data class InstallerInspection(val status: InstallerStatus, val code: String?, val selected: SelectedInstallerRelease?,
    val daemon: InstallerDaemon?, val active: InstallerOperation?, val last: InstallerOperation?, val launch: InstallerOperationMatch?,
    val retry: InstallerRetry?, val immediateStop: ImmediateStopProof?)
internal data class InstallerOffer(val offerId: String, val currentReleaseId: String, val candidateReleaseId: String,
    val deliveryMode: String, val repository: String, val ref: String)
internal data class InstallerManagerEvent(val kind: String, val state: InstallerOperation, val retryable: Boolean)

/** Decoder for the versioned POSIX installer owner. Only typed observations cross into the IDE. */
internal object InstallerProtocol {
    const val MAX_FRAME_BYTES = 64 * 1024
    val token = Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,127}")
    val sha256 = Regex("[a-f0-9]{64}")
    private val phases = setOf("preparing", "quiescing", "migrating", "activating", "ready", "stopped", "blocked")
    private val hookStages = setOf("check", "run", "test")
    private val modes = setOf("bundle", "dev")
    private val devVersion = Regex("daemon-([0-9]{12})")
    private val devMinute = DateTimeFormatter.ofPattern("uuuuMMddHHmm", Locale.ROOT).withResolverStyle(ResolverStyle.STRICT)

    fun obj(text: String): JsonObject = try {
        ConnectionProtocol.parseData(text).obj()
    } catch (failure: IllegalArgumentException) {
        throw InstallerControlException("invalid-installer-frame", "The installer returned invalid JSON", failure)
    }

    fun installation(frame: String, location: InstallerLocation, target: InstallerTarget, launchId: String?): InstallerInspection {
        val root = obj(frame).fields("schemaVersion installationId target status", "code revision selected daemon active last launch retry immediateStop")
        ensure(root.version("schemaVersion") && root.id("installationId") == location.installationId)
        ensure(target(root["target"].obj()) == target)
        root["revision"]?.let { revision ->
            val number = revision.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isNumber }?.asDouble ?: fail()
            ensure(number in 0.0..9007199254740991.0 && number % 1.0 == 0.0)
        }
        val selected = root["selected"]?.obj()?.fields("mode releaseId node managerEntry endpoint", "mcpEntry")?.let {
            validateEndpoint(it["endpoint"], location)
            val mode = it.one("mode", modes)
            val releaseId = it.id("releaseId")
            val releaseDirectory = location.home.resolve("releases").resolve(releaseId)
            val node = it.path("node", location.home.resolve("runtimes"))
            val managerEntry = it.text("managerEntry")
            val manager = Path.of(managerEntry)
            val mcp = if (manager.isWithin(releaseDirectory)) {
                val entry = if (it.has("mcpEntry")) it.path("mcpEntry", releaseDirectory) else null
                ensure(entry == null || entry == releaseDirectory.resolve("out/bin/insrc-mcp.js"))
                entry
            } else {
                val directory = manager.parent ?: fail()
                ensure(mode == "dev" && directory.parent == location.home && managerEntry == directory.resolve("manager.mjs").toString())
                validateDevVersion(directory.fileName.toString())
                val expectedMcp = directory.resolve("out/bin/insrc-mcp.js")
                if (it.has("mcpEntry")) expectedMcp.also { path -> ensure(it.text("mcpEntry") == path.toString()) } else null
            }
            SelectedInstallerRelease(mode, releaseId, node, manager, mcp)
        }
        val daemon = root["daemon"]?.obj()?.fields("releaseId instanceId endpoint")?.let {
            validateEndpoint(it["endpoint"], location)
            InstallerDaemon(it.id("releaseId"), it.id("instanceId"), location.endpoint)
        }
        val statusName = root.text("status")
        val status = InstallerStatus.entries.find { it.name.lowercase() == statusName } ?: fail()
        val active = root["active"]?.let { operation(it, observed = true) }
        val last = root["last"]?.let { operation(it, observed = true) }
        val launch = root["launch"]?.obj()?.fields("operationId match")?.let {
            InstallerOperationMatch(it.id("operationId"), it.one("match", setOf("active", "last", "uncorrelated")))
        }
        val retry = root["retry"]?.obj()?.fields("kind operationId")?.let {
            InstallerRetry(it.one("kind", setOf("install-cleanup", "upgrade")), it.id("operationId"))
        }
        val immediate = root["immediateStop"]?.obj()?.fields("operationId releaseId instanceId")?.let {
            ImmediateStopProof(it.id("operationId"), it.id("releaseId"), it.id("instanceId"))
        }
        val busy = status in setOf(InstallerStatus.BUSY, InstallerStatus.BLOCKED)
        ensure(daemon == null || daemon.releaseId == selected?.releaseId)
        ensure(status != InstallerStatus.READY || daemon != null && active == null)
        ensure(status != InstallerStatus.STOPPED || selected != null && daemon == null && active == null)
        if (status in setOf(InstallerStatus.MISSING, InstallerStatus.UNMANAGED, InstallerStatus.UNSUPPORTED)) {
            ensure(selected == null && daemon == null && active == null && last == null && retry == null)
        }
        ensure(launch?.operationId == launchId)
        if (launch?.match == "active") ensure(busy && active?.operationId == launchId)
        if (launch?.match == "last") ensure(status == InstallerStatus.READY && last != null && last.operationId == launchId && last.phase == "ready" && last.errorCode == null)
        if (retry?.kind == "upgrade") ensure(busy && selected != null && active?.operationId == retry.operationId)
        if (retry?.kind == "install-cleanup") ensure(busy && selected == null && (active == null || active.operationId == retry.operationId))
        if (immediate != null) {
            ensure(status == InstallerStatus.BUSY && active?.phase == "quiescing" && active.operationId == immediate.operationId &&
                selected?.releaseId == immediate.releaseId && (daemon == null || daemon.instanceId == immediate.instanceId))
        }
        return InstallerInspection(status, root["code"]?.let {
            root.one("code", setOf("inspection-unsupported", "inspection-uncertain", "controller-corrupt", "candidate-conflict"))
        }, selected, daemon, active, last, launch, retry, immediate)
    }

    fun target(json: JsonObject): InstallerTarget {
        json.fields("os arch baseline")
        return InstallerTarget(json.one("os", setOf("darwin", "linux")), json.one("arch", setOf("arm64", "x64")), json.id("baseline"))
    }

    fun frame(text: String, id: String): InstallerManagerEvent {
        val root = obj(text).fields("protocolVersion operationId kind state retryable")
        val state = operation(root["state"], observed = false)
        ensure(root.version("protocolVersion") && root.id("operationId") == id && state.operationId == id)
        val retryable = root["retryable"].takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isBoolean } ?: fail()
        return InstallerManagerEvent(root.one("kind", setOf("progress", "result")), state, retryable.asBoolean)
    }

    fun offer(event: InstallerManagerEvent, location: InstallerLocation, selected: SelectedInstallerRelease): InstallerOffer? {
        ensure(event.kind == "result" && event.state.errorCode == null)
        val reply = obj(event.state.message ?: fail()).fields("offer")["offer"]
        if (reply.isJsonNull) return null
        val offer = reply.obj().fields("offerId installationId currentReleaseId candidateReleaseId delivery")
        val identifier = offer.text("offerId")
        val current = offer.id("currentReleaseId")
        val candidate = offer.id("candidateReleaseId")
        ensure(sha256.matches(identifier) && offer.id("installationId") == location.installationId && current == selected.releaseId && candidate != current)
        val delivery = offer["delivery"].obj()
        val mode = delivery.one("mode", modes)
        ensure(mode == selected.mode)
        val ref = if (mode == "dev") "branch" else "channel"
        delivery.fields("mode repository $ref")
        return InstallerOffer(identifier, current, candidate, mode, delivery.text("repository", if (mode == "dev") 2048 else 256),
            if (mode == "dev") delivery.text(ref, 1024) else delivery.id(ref))
    }

    private fun operation(element: JsonElement?, observed: Boolean): InstallerOperation {
        val root = element.obj().fields("operationId phase", if (observed) "errorCode hook" else "predecessorId candidateId hookId hookStage errorCode message")
        val hook = root["hook"]?.obj()?.fields("id version stage")?.let { InstallerHook(it.id("id"), it.id("version"), it.one("stage", hookStages)) }
        root["predecessorId"]?.let { root.id("predecessorId") }
        root["hookId"]?.let { root.id("hookId") }
        root["hookStage"]?.let { root.one("hookStage", hookStages) }
        return InstallerOperation(root.id("operationId"), root.one("phase", phases), root["errorCode"]?.let { root.id("errorCode") },
            hook, root["candidateId"]?.let { root.id("candidateId") }, root["message"]?.let { root.text("message") })
    }

    private fun validateEndpoint(element: JsonElement?, location: InstallerLocation) {
        val endpoint = element.obj().fields("kind address installationId")
        ensure(endpoint.text("kind") == "unix" && endpoint.text("address", 512) == location.endpoint.toString() && endpoint.id("installationId") == location.installationId)
    }

    private fun validateDevVersion(name: String) {
        val minute = devVersion.matchEntire(name)?.groupValues?.get(1) ?: fail()
        try {
            LocalDateTime.parse(minute, devMinute)
        } catch (_: DateTimeParseException) {
            fail()
        }
    }

    private fun JsonElement?.obj(): JsonObject = this?.takeIf { it.isJsonObject }?.asJsonObject ?: fail()
    private fun JsonObject.version(key: String): Boolean = get(key)?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isNumber }?.asDouble == 1.0
    private fun JsonObject.text(key: String, max: Int = 4096): String = get(key)?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isString }?.asString
        ?.takeIf { it.length in 1..max && it.none { c -> c.code < 32 || c.code == 127 } } ?: fail()
    private fun JsonObject.id(key: String): String = text(key, 128).also { ensure(token.matches(it)) }
    private fun JsonObject.one(key: String, options: Set<String>): String = text(key).also { ensure(it in options) }
    private fun JsonObject.path(key: String, parent: Path): Path = Path.of(text(key)).also {
        ensure(it.isWithin(parent))
    }
    private fun Path.isWithin(parent: Path): Boolean = isAbsolute && normalize() == this && this != parent && startsWith(parent)
    private fun JsonObject.fields(required: String, optional: String = ""): JsonObject = apply {
        val names = required.split(' ')
        val allowed = if (optional.isEmpty()) names else names + optional.split(' ')
        ensure(keySet().containsAll(names) && keySet().all { it in allowed })
    }
    private fun ensure(ok: Boolean) { if (!ok) fail() }
    private fun fail(): Nothing = throw InstallerControlException("invalid-installer-frame", "The installer response did not match the selected installation or operation")
}
