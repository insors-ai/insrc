package ai.insors.insrc.jetbrains.installer

import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.util.HexFormat

internal data class InstallerScript(val path: Path, val target: InstallerTarget, val digest: String) {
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
        if (metadata.get("schemaVersion")?.asInt != 1 || release.get("schemaVersion")?.asInt != 2 ||
            metadata.get("publication")?.asString != "qualified" || release.get("publication")?.asString != "qualified" ||
            metadata.get("scriptVersion")?.asString != version || metadata.get("sourceCommit")?.asString != source ||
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
        val directory = privateInstallerDirectory("insrc-jb-script-")
        val path = directory.resolve("install.sh")
        directory.toFile().deleteOnExit()
        Files.write(path, script)
        path.toFile().deleteOnExit()
        return InstallerScript(path, target, digest)
    }

    private fun read(name: String, limit: Int): ByteArray? = loader.getResourceAsStream("insrc/installer/$name")?.use {
        it.readNBytes(limit + 1).also { bytes -> if (bytes.isEmpty() || bytes.size > limit) invalid() }
    }

    private fun invalid(): Nothing = throw InstallerControlException("installer-asset-invalid", "The packaged installer failed verification")

    companion object { const val MAX_SCRIPT_BYTES = 2 * 1024 * 1024 }
}

internal fun privateInstallerDirectory(prefix: String): Path = Files.createTempDirectory(prefix,
    PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")))

private fun hash(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
