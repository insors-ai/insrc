package ai.insors.insrc.jetbrains.installer

import java.io.Closeable
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardOpenOption.WRITE
import java.nio.file.attribute.PosixFilePermission
import java.nio.file.attribute.PosixFilePermissions
import java.nio.file.attribute.UserPrincipal
import java.util.concurrent.TimeUnit

/** Mutations keep a capped spool independently of any IDE observer. */
internal class InstallerDiagnostics(private val root: Path) {
    private val owner = root.fileSystem.userPrincipalLookupService.lookupPrincipalByName(System.getProperty("user.name"))
    private var lastSweep: Long? = null

    fun create(): Observation {
        val path = Files.createTempDirectory(root, PREFIX, PosixFilePermissions.asFileAttribute(directoryPermissions))
        val lockFile = Files.createFile(path.resolve(OBSERVER), PosixFilePermissions.asFileAttribute(filePermissions))
        val channel = FileChannel.open(lockFile, WRITE, NOFOLLOW_LINKS)
        return try {
            channel.lock()
            Observation(path, channel)
        } catch (error: Exception) {
            channel.close()
            throw error
        }
    }

    @Synchronized fun reap() {
        val now = System.nanoTime()
        if (lastSweep?.let { now - it < TimeUnit.MINUTES.toNanos(1) } == true) return
        lastSweep = now
        runCatching {
            Files.newDirectoryStream(root, "${PREFIX}*").use { paths ->
                paths.forEach(::reap)
            }
        }
    }

    fun reap(path: Path) {
        runCatching {
            if (!Files.isDirectory(path, NOFOLLOW_LINKS) || !owned(path, owner, directoryPermissions)) return
            val retired = path.resolve(RETIRED)
            val observer = path.resolve(OBSERVER)
            if (!privateFile(retired) || !privateFile(observer)) return
            FileChannel.open(observer, WRITE, NOFOLLOW_LINKS).use { channel ->
                val lock = channel.tryLock() ?: return
                lock.use {
                    if (!privateFile(retired)) return
                    val entries = Files.newDirectoryStream(path).use { it.toList() }
                    if (entries.any { it.fileName.toString() !in files || !privateFile(it) }) return
                    Files.delete(retired)
                    entries.filter { it != retired }.forEach(Files::deleteIfExists)
                    Files.delete(path)
                }
            }
        }
    }

    private fun privateFile(path: Path): Boolean =
        Files.isRegularFile(path, NOFOLLOW_LINKS) && owned(path, owner, filePermissions)

    private fun owned(path: Path, owner: UserPrincipal, permissions: Set<PosixFilePermission>): Boolean =
        Files.getOwner(path, NOFOLLOW_LINKS) == owner && Files.getPosixFilePermissions(path, NOFOLLOW_LINKS) == permissions

    class Observation(val directory: Path, private val channel: FileChannel) : Closeable {
        override fun close() = channel.close()
    }

    companion object {
        private const val PREFIX = "insrc-jb-control-owner-"
        private const val OBSERVER = "observer.lock"
        private const val RETIRED = "retired"
        private val files = setOf(OBSERVER, RETIRED, "stdout", "stderr", "request")
        private val directoryPermissions = PosixFilePermissions.fromString("rwx------")
        private val filePermissions = PosixFilePermissions.fromString("rw-------")
        private val writer by lazy {
            requireNotNull(InstallerDiagnostics::class.java.getResourceAsStream("/insrc/installer-diagnostics.mjs"))
                .bufferedReader(Charsets.UTF_8).use { it.readText() }
        }

        fun command(command: List<String>, directory: Path, byteLimit: Int): List<String> =
            listOf(command.first(), "--input-type=module", "-e", writer, "--", directory.toString(), byteLimit.toString()) + command.drop(1)
    }
}
