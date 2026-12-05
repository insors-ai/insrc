package ai.insors.insrc.jetbrains.installer

import com.google.gson.JsonObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.util.concurrent.TimeUnit

/** Blocking adapter for background callers. Mutable operations are owned by the installed manager. */
internal class InstallerControl(
    val location: InstallerLocation,
    private val script: () -> InstallerScript? = PackagedInstaller()::script,
    private val inspectionTimeoutMs: Long = 15_000,
    private val upgradeTimeoutMs: Long = 30_000,
    private val managerTimeoutMs: Long = 600_000,
    private val diagnosticsRoot: Path = Path.of(System.getProperty("java.io.tmpdir")),
) {
    private val diagnostics by lazy { InstallerDiagnostics(diagnosticsRoot) }
    fun verifiedScript(): InstallerScript = script()?.also { it.verifiedPath() }
        ?: throw InstallerControlException("installer-unavailable", "A qualified installer for this host is unavailable")

    fun inspect(launchId: String? = null): InstallerInspection {
        if (launchId != null) require(InstallerProtocol.token.matches(launchId))
        val installer = verifiedScript()
        val command = mutableListOf("/bin/sh", installer.path.toString(), "--inspect")
        command.addAll(identityArguments())
        if (launchId != null) command.addAll(listOf("--operation-id", launchId))
        var inspection: InstallerInspection? = null
        run(command, null, inspectionTimeoutMs, readOnly = true, byteLimit = InstallerProtocol.MAX_FRAME_BYTES + 1,
            qualificationEnv = installer.qualification?.environment(location).orEmpty()) { frame ->
            if (inspection != null) invalidFrame()
            inspection = InstallerProtocol.installation(frame, location, installer.target, launchId)
        }
        return inspection ?: invalidFrame()
    }

    fun checkUpgrade(operationId: String, selected: SelectedInstallerRelease): InstallerOffer? =
        InstallerProtocol.offer(execute(ManagerAction.CHECK_UPGRADE, operationId, selected), location, selected)

    fun execute(action: ManagerAction, operationId: String, selected: SelectedInstallerRelease, immediate: ImmediateStopProof? = null,
        checkObservation: (InstallerInspection) -> Boolean = { true },
        onProgress: (InstallerManagerEvent) -> Unit = {}): InstallerManagerEvent {
        require(InstallerProtocol.token.matches(operationId))
        require(immediate == null || action == ManagerAction.STOP)
        val observed = inspect()
        if (observed.selected != selected || !admits(observed, action, operationId, immediate) || !checkObservation(observed)) {
            throw InstallerControlException("selection-changed", "The selected installation no longer admits this action")
        }
        verifyExecutable(selected.node, executable = true)
        verifyExecutable(selected.managerEntry, executable = false)
        val command = listOf(selected.node.toString(), selected.managerEntry.toString()) + identityArguments()
        val request = JsonObject().apply {
            addProperty("protocolVersion", 1)
            addProperty("operationId", operationId)
            addProperty("installationId", location.installationId)
            addProperty("action", action.wire)
            if (action == ManagerAction.STOP) addProperty("shutdownMode", if (immediate == null) "graceful" else "immediate")
        }
        val readOnly = action == ManagerAction.CHECK_UPGRADE
        var result: InstallerManagerEvent? = null
        run(command, "${request}\n", if (readOnly) upgradeTimeoutMs else managerTimeoutMs, readOnly, 1024 * 1024) { frame ->
            if (result != null) invalidFrame()
            val event = InstallerProtocol.frame(frame, operationId)
            if (immediate != null) {
                if (event.kind != "progress" || event.state.phase != "quiescing" || event.state.errorCode != null) invalidFrame()
                result = event
            } else if (event.kind == "result") {
                result = event
            } else {
                onProgress(event)
            }
        }
        return result ?: invalidFrame()
    }

    private fun identityArguments() = listOf("--home", location.home.toString(), "--installation-id", location.installationId)

    private fun verifyExecutable(path: Path, executable: Boolean) {
        val realHome = location.home.toRealPath()
        if (!Files.isRegularFile(path, NOFOLLOW_LINKS) || path.toRealPath() != realHome.resolve(location.home.relativize(path)) ||
            executable && !Files.isExecutable(path)) {
            throw InstallerControlException("selection-changed", "The verified installer executable is unavailable")
        }
    }

    private fun run(command: List<String>, request: String?, timeoutMs: Long, readOnly: Boolean, byteLimit: Int,
        qualificationEnv: Map<String, String> = emptyMap(), onFrame: (String) -> Unit) {
        check(!Thread.currentThread().isInterrupted)
        diagnostics.reap()
        val observation = if (readOnly) null else diagnostics.create()
        val directory = observation?.directory ?: privateInstallerDirectory("insrc-jb-control-")
        val stdout = directory.resolve("stdout")
        val stderr = directory.resolve("stderr")
        val stdin = directory.resolve("request")
        var process: Process? = null
        fun clean() {
            Files.deleteIfExists(stdout)
            Files.deleteIfExists(stderr)
            Files.deleteIfExists(stdin)
            Files.deleteIfExists(directory.resolve("observer.lock"))
            Files.deleteIfExists(directory)
        }
        try {
            val ownerOnly = PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------"))
            Files.createFile(stdout, ownerOnly)
            Files.createFile(stderr, ownerOnly)
            if (request != null) Files.writeString(Files.createFile(stdin, ownerOnly), request)
            val invocation = if (observation == null) command else InstallerDiagnostics.command(command, directory, byteLimit)
            val child = ProcessBuilder(invocation).apply {
                redirectInput((if (request == null) Path.of("/dev/null") else stdin).toFile())
                redirectOutput(if (readOnly) ProcessBuilder.Redirect.to(stdout.toFile()) else ProcessBuilder.Redirect.DISCARD)
                redirectError(if (readOnly) ProcessBuilder.Redirect.to(stderr.toFile()) else ProcessBuilder.Redirect.DISCARD)
                environment().apply {
                    if (request == null) clear()
                    else {
                        remove("NODE_OPTIONS")
                        remove("NODE_PATH")
                        remove("NODE_COMPILE_CACHE")
                        put("INSRC_HOME", location.home.toString())
                        put("INSRC_INSTALLATION_ID", location.installationId)
                        putIfAbsent("ONNXRUNTIME_NODE_INSTALL_CUDA", "skip")
                    }
                    putAll(qualificationEnv)
                }
            }.start()
            process = child
            val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs)
            val frames = Frames(byteLimit, onFrame)
            Files.newInputStream(stdout).use { output ->
                while (child.isAlive) {
                    frames.drain(output)
                    if (Files.size(stderr) > byteLimit) invalidFrame()
                    val remaining = deadline - System.nanoTime()
                    if (remaining <= 0) throw InstallerControlException("installer-observation-timeout", "The installer observation timed out")
                    child.waitFor(minOf(remaining, TimeUnit.MILLISECONDS.toNanos(25)), TimeUnit.NANOSECONDS)
                }
                frames.drain(output)
            }
            if (child.exitValue() != 0 || request == null && Files.size(stderr) != 0L) {
                val code = Files.newInputStream(stderr).use { it.readNBytes(256).decodeToString() }.substringBefore(':')
                throw InstallerControlException(code.takeIf { InstallerProtocol.token.matches(it) } ?: "installer-command-failed", "The installer did not complete the request")
            }
            frames.finish()
        } finally {
            val child = process
            if (observation != null) {
                observation.close()
                // The writer owns closure across IDE exit. Reopening can reap a
                // retired spool even if this callback never had a chance to run.
                if (child == null) clean()
                else if (child.isAlive) child.onExit().thenRun { diagnostics.reap(directory) }
                else diagnostics.reap(directory)
            } else if (child != null && child.isAlive) {
                child.descendants().use { descendants -> descendants.forEach { it.destroyForcibly() } }
                child.destroyForcibly()
                child.onExit().thenRun { clean() }
            } else {
                clean()
            }
        }
    }

    private class Frames(private val limit: Int, private val receive: (String) -> Unit) {
        private val frame = ByteArrayOutputStream()
        private val buffer = ByteArray(8192)
        private var bytes = 0

        fun drain(input: InputStream) {
            while (true) {
                val count = input.read(buffer)
                if (count < 0) return
                bytes += count
                if (bytes > limit) invalidFrame()
                for (index in 0 until count) {
                    if (buffer[index] == '\n'.code.toByte()) {
                        if (frame.size() == 0) invalidFrame()
                        receive(Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(frame.toByteArray())).toString())
                        frame.reset()
                    } else {
                        frame.write(buffer[index].toInt())
                        if (frame.size() > InstallerProtocol.MAX_FRAME_BYTES) invalidFrame()
                    }
                }
            }
        }

        fun finish() { if (frame.size() != 0) invalidFrame() }
    }

    companion object {
        fun admits(observed: InstallerInspection, action: ManagerAction, operationId: String, immediate: ImmediateStopProof?): Boolean = when {
            observed.selected == null -> false
            immediate != null -> action == ManagerAction.STOP && observed.status == InstallerStatus.BUSY &&
                observed.active?.phase == "quiescing" && observed.active.operationId == operationId && immediate == observed.immediateStop
            action == ManagerAction.RETRY_MIGRATION -> observed.status == InstallerStatus.BLOCKED &&
                observed.retry == InstallerRetry("upgrade", operationId) && observed.active?.operationId == operationId
            else -> observed.status in setOf(InstallerStatus.READY, InstallerStatus.STOPPED)
        }

        private fun invalidFrame(): Nothing = throw InstallerControlException("invalid-installer-frame", "The installer returned malformed or excessive output")
    }
}
