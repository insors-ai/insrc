package ai.insors.insrc.jetbrains.installer

import com.google.gson.JsonObject
import java.net.HttpURLConnection
import java.net.URI
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.TimeUnit

internal data class InstallerScript(val path: Path, val target: InstallerTarget, val digest: String,
    val qualification: InstallerQualification? = null) {
    fun verifiedPath(): Path {
        val actual = Files.newInputStream(path, NOFOLLOW_LINKS).use { it.readNBytes(PackagedInstaller.MAX_SCRIPT_BYTES + 1) }
        if (actual.size > PackagedInstaller.MAX_SCRIPT_BYTES || hash(actual) != digest) {
            throw InstallerControlException("installer-asset-changed", "The packaged installer changed after verification")
        }
        return path
    }
}

/** Reads the three target-matched resources staged by Gradle. Only the script is materialized. */
internal class PackagedInstaller(private val loader: ClassLoader = PackagedInstaller::class.java.classLoader) {
    val hasResources: Boolean get() = loader.getResource("insrc/installer/install.sh") != null
    val script: InstallerScript? by lazy { load() }

    private fun load(): InstallerScript? {
        val host = InstallerTarget.host() ?: return null
        val script = read("install.sh", MAX_SCRIPT_BYTES) ?: return null
        val metadata = InstallerProtocol.obj(read("installer-assets.json", InstallerProtocol.MAX_FRAME_BYTES)?.decodeToString() ?: invalid())
        val release = InstallerProtocol.obj(read("release.json", MAX_SCRIPT_BYTES)?.decodeToString() ?: invalid())
        val manifest = release.getAsJsonObject("manifest") ?: invalid()
        val target = InstallerProtocol.target(manifest.getAsJsonObject("target") ?: invalid())
        if ((target.os to target.arch) != host) return null
        val asset = metadata.getAsJsonObject("assets")?.getAsJsonObject("install.sh") ?: invalid()
        val digest = hash(script)
        val version = manifest.get("releaseId")?.asString ?: invalid()
        val source = manifest.get("sourceCommit")?.asString ?: invalid()
        val qualified = metadata.get("schemaVersion")?.asInt == 1 && release.get("schemaVersion")?.asInt == 2 &&
            metadata.get("publication")?.asString == "qualified" && release.get("publication")?.asString == "qualified"
        val privateContent = metadata.get("schemaVersion")?.asInt == 2 && release.get("schemaVersion")?.asInt == 3 &&
            metadata.get("kind")?.asString == "installer-script-content" && release.get("kind")?.asString == "installer-release-content" &&
            !metadata.has("publication") && !release.has("publication")
        if ((!qualified && !privateContent) || metadata.get("scriptVersion")?.asString != version || metadata.get("sourceCommit")?.asString != source ||
            !InstallerProtocol.token.matches(version) || !Regex("[a-f0-9]{40}|[a-f0-9]{64}").matches(source) ||
            metadata.getAsJsonObject("assets").size() != 1 || asset.get("bytes")?.asLong != script.size.toLong() || asset.get("sha256")?.asString != digest) invalid()
        val contents = script.decodeToString(throwOnInvalidSequence = true)
        val targetBlock = Regex("(?m)^case \"\\\$target\" in\\n([\\s\\S]*?)^esac$").find(contents)?.groupValues?.get(1) ?: invalid()
        val targets = Regex("(?m)^([a-z0-9-]+)\\)$").findAll(targetBlock).map { it.groupValues[1] }.toList()
        if (targets != listOf("${target.os}-${target.arch}") || !Regex("(?m)^\\s*--expected-offer-id\\)").containsMatchIn(contents)) invalid()
        for (name in listOf("bootstrap", "native")) {
            val control = release.getAsJsonObject(name)?.get("sha256")?.asString ?: invalid()
            val embedded = Regex("(?m)^${name}_sha='([a-f0-9]{64})'$").find(targetBlock)?.groupValues?.get(1)
            if (embedded != control) invalid()
        }
        val qualification = if (privateContent) {
            if (System.getenv("INSRC_EXACT_QUALIFICATION") != null) InstallerQualification.authorize(target, version, digest)
            else {
                verifyPublicAuthority(release, target, version, digest)
                null
            }
        } else null
        val directory = privateInstallerDirectory("insrc-jb-script-")
        val path = directory.resolve("install.sh")
        directory.toFile().deleteOnExit()
        Files.write(path, script)
        path.toFile().deleteOnExit()
        return InstallerScript(path, target, digest, qualification)
    }

    private fun read(name: String, limit: Int): ByteArray? = loader.getResourceAsStream("insrc/installer/$name")?.use {
        it.readNBytes(limit + 1).also { bytes -> if (bytes.isEmpty() || bytes.size > limit) invalid() }
    }

    private fun invalid(): Nothing = throw InstallerControlException("installer-asset-invalid", "The packaged installer failed verification")

    private fun verifyPublicAuthority(release: JsonObject, target: InstallerTarget, version: String, digest: String) {
        val bootstrap = release.getAsJsonObject("bootstrap")
        val native = release.getAsJsonObject("native")
        val prefix = "insrc-$version-${target.os}-${target.arch}"
        val suffix = "/$prefix.bootstrap.mjs"
        val url = bootstrap["url"]?.asString ?: invalid()
        val base = url.removeSuffix(suffix)
        if (base == url || !Regex("https://github\\.com/[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*/releases/download/[A-Za-z0-9][A-Za-z0-9._-]*").matches(base)
            || native["url"]?.asString != "$base/$prefix.control.node") invalid()
        val expected = listOf("insrc-public-launch-v1", version, digest, bootstrap["sha256"].asString,
            native["sha256"].asString, "").joinToString("\n")
        var authority = URI("$base/$prefix.launch-authority")
        repeat(6) {
            if (authority.scheme != "https" || authority.userInfo != null || authority.fragment != null) invalid()
            val connection = authority.toURL().openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 10_000
                connection.readTimeout = 10_000
                when (connection.responseCode) {
                    200 -> {
                        if (connection.inputStream.use { it.readNBytes(4097).decodeToString() } != expected) invalid()
                        return
                    }
                    in 300..399 -> authority = authority.resolve(connection.getHeaderField("Location") ?: invalid())
                    else -> invalid()
                }
            } finally { connection.disconnect() }
        }
        invalid()
    }

    companion object { const val MAX_SCRIPT_BYTES = 2 * 1024 * 1024 }
}

/** Candidate resource metadata cannot open an ordinary terminal. The live
 * native qualification owner authorizes the exact script over its local socket. */
internal class InstallerQualification private constructor(private val hint: String, private val home: Path, private val scratch: Path,
    private val installationId: String) {
    fun environment(location: InstallerLocation): Map<String, String> {
        if (location.home != home || location.installationId != installationId) throw denied()
        return mapOf("INSRC_EXACT_QUALIFICATION" to hint, "TMPDIR" to scratch.toString(),
            "PATH" to "${home.parent.resolve("bin")}:${System.getenv("PATH") ?: "/usr/bin:/bin"}")
    }

    companion object {
        private fun denied() = InstallerControlException("installer-asset-invalid", "Private installer content has no matching native owner")

        fun authorize(target: InstallerTarget, releaseId: String, digest: String): InstallerQualification {
            val hint = System.getenv("INSRC_EXACT_QUALIFICATION") ?: throw denied()
            try {
                require(hint.toByteArray().size <= 8192)
                val input = InstallerProtocol.obj(hint)
                val scope = input.getAsJsonObject("scope")
                val home = Path.of(scope.get("home").asString)
                val scratch = Path.of(scope.get("scratch").asString)
                val installationId = scope.get("installationId").asString
                require(scope.get("surface").asString == "jetbrains" && InstallerProtocol.target(scope.getAsJsonObject("target")) == target)
                require(home.isAbsolute && home.normalize() == home && home.fileName.toString() == "home" && scratch == home.parent.resolve("scratch"))
                val secret = input.get("secret").asString
                val binding = input.get("scopeHeader").asString
                require(Regex("[a-f0-9]{64}").matches(secret) && Regex("[A-Za-z0-9_-]+").matches(binding))
                val socket = home.parent.resolve("qualification.sock")
                require(Files.getAttribute(socket, "unix:mode", NOFOLLOW_LINKS).let { it is Int && (it and 0xf03f) == 0xc000 })
                val process = ProcessBuilder("/usr/bin/curl", "-fsS", "--max-time", "10", "--unix-socket", socket.toString(),
                    "--header", "@-", "-o", "/dev/null", "--write-out", "%{http_code}", "http://localhost/ide/$releaseId/$digest")
                    .redirectError(ProcessBuilder.Redirect.DISCARD).start()
                try {
                    process.outputStream.use { it.write("x-insrc-qualification-secret: $secret\nx-insrc-qualification-scope: $binding\n".toByteArray()) }
                    require(process.waitFor(11, TimeUnit.SECONDS) && process.exitValue() == 0 && process.inputStream.use { it.readNBytes(4).decodeToString() } == "204")
                } finally {
                    if (process.isAlive) { process.destroyForcibly(); process.waitFor(2, TimeUnit.SECONDS) }
                }
                return InstallerQualification(hint, home, scratch, installationId)
            } catch (_: Exception) { throw denied() }
        }
    }
}

internal fun privateInstallerDirectory(prefix: String): Path = Files.createTempDirectory(prefix,
    PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")))

private fun hash(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
