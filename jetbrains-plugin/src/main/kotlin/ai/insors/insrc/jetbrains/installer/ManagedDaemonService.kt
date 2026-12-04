package ai.insors.insrc.jetbrains.installer

import com.intellij.openapi.Disposable
import com.intellij.openapi.components.Service
import com.intellij.util.concurrency.AppExecutorUtil
import java.nio.file.Path
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executor
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

internal sealed interface DaemonBinding {
    val endpoint: Path

    data class Legacy(override val endpoint: Path) : DaemonBinding
    data class Managed(val location: InstallerLocation, val selected: SelectedInstallerRelease, val daemon: InstallerDaemon) : DaemonBinding {
        override val endpoint: Path = daemon.endpoint
    }
}

internal data class DaemonInstallationState(
    val binding: DaemonBinding?,
    val inspection: InstallerInspection? = null,
    val starting: Boolean = false,
    val diagnostic: String? = null,
)

/** One observation and startup admission per JetBrains application, independent of project lifetimes. */
internal class InstallerStartup(
    private val location: InstallerLocation,
    private val inspect: () -> InstallerInspection,
    private val autostart: (SelectedInstallerRelease) -> Unit,
    private val scheduler: ScheduledExecutorService,
    private val worker: Executor,
    initiallyLegacy: Boolean = false,
    private val pollMs: Long = 15_000,
) : AutoCloseable {
    private val observing = AtomicBoolean()
    private val starting = AtomicBoolean()
    private val bindingListeners = CopyOnWriteArrayList<() -> Unit>()
    private var startupChecked = false
    @Volatile private var closed = false
    private var poll: ScheduledFuture<*>? = null
    @Volatile var state = DaemonInstallationState(if (initiallyLegacy) DaemonBinding.Legacy(location.endpoint) else null)
        private set

    @Synchronized fun activate() {
        if (!closed && poll == null) poll = scheduler.scheduleWithFixedDelay(::observe, 0, pollMs, TimeUnit.MILLISECONDS)
    }

    fun requestRefresh() {
        if (!closed) scheduler.execute(::observe)
    }

    @Synchronized fun onBindingChange(listener: () -> Unit): AutoCloseable {
        if (!closed) bindingListeners.add(listener)
        return AutoCloseable { bindingListeners.remove(listener) }
    }

    private fun observe() {
        if (closed || !observing.compareAndSet(false, true)) return
        var startupRelease: SelectedInstallerRelease? = null
        try {
            val seen = inspect()
            if (closed) return
            val binding = when (seen.status) {
                InstallerStatus.UNMANAGED, InstallerStatus.UNSUPPORTED -> DaemonBinding.Legacy(location.endpoint)
                InstallerStatus.READY -> DaemonBinding.Managed(location, requireNotNull(seen.selected), requireNotNull(seen.daemon))
                else -> null
            }
            val selected = seen.selected
            val admitStartup = !startupChecked && seen.status == InstallerStatus.STOPPED && selected != null
            if (seen.status != InstallerStatus.UNCERTAIN) startupChecked = true
            if (admitStartup) starting.set(true)
            publish(DaemonInstallationState(binding, seen, starting.get(), seen.code))
            if (admitStartup) startupRelease = selected
        } catch (failure: InstallerControlException) {
            if (!closed) {
                val legacy = failure.code == "installer-unavailable"
                val binding = if (legacy) DaemonBinding.Legacy(location.endpoint) else null
                if (legacy) startupChecked = true
                publish(DaemonInstallationState(binding, starting = starting.get(), diagnostic = failure.code))
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        } catch (_: Exception) {
            publish(DaemonInstallationState(null, starting = starting.get(), diagnostic = "inspection-uncertain"))
        } finally {
            observing.set(false)
        }
        startupRelease?.let(::startSelected)
    }

    private fun startSelected(selected: SelectedInstallerRelease) {
        worker.execute {
            try {
                if (!closed) autostart(selected)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
            } catch (_: Exception) {
                // A later owner snapshot determines readiness, including conflicts with another window or client.
            } finally {
                starting.set(false)
                requestRefresh()
            }
        }
    }

    private fun publish(next: DaemonInstallationState) {
        val changed = synchronized(this) {
            if (closed) return
            (state.binding != next.binding).also { state = next }
        }
        if (changed) bindingListeners.forEach { listener -> runCatching(listener) }
    }

    @Synchronized override fun close() {
        closed = true
        poll?.cancel(true)
        state = DaemonInstallationState(null)
        bindingListeners.clear()
    }
}

@Service(Service.Level.APP)
internal class ManagedDaemonService : Disposable {
    private val assets = PackagedInstaller()
    val location: InstallerLocation? = runCatching {
        configuredInstallerLocation(Path.of(System.getProperty("user.home")), System::getenv)
    }.getOrNull()
    val control: InstallerControl? = location?.let { InstallerControl(it, assets::script) }
    private val startup = control?.let { selected ->
        InstallerStartup(selected.location, { selected.inspect() }, { release ->
            selected.execute(ManagerAction.START, UUID.randomUUID().toString(), release)
        }, AppExecutorUtil.getAppScheduledExecutorService(), AppExecutorUtil.getAppExecutorService(), initiallyLegacy = !assets.hasResources)
    }

    fun activate() { startup?.activate() }
    fun requestRefresh() { startup?.requestRefresh() }
    fun onBindingChange(listener: () -> Unit): AutoCloseable = startup?.onBindingChange(listener) ?: AutoCloseable { }
    fun state(): DaemonInstallationState = startup?.state ?: DaemonInstallationState(null, diagnostic = "installation-selection-invalid")
    override fun dispose() { startup?.close() }
}

internal fun configuredInstallerLocation(userHome: Path, environment: (String) -> String?): InstallerLocation {
    val home = environment("INSRC_HOME")?.let(Path::of) ?: userHome.resolve(".insrc")
    return InstallerLocation(home, environment("INSRC_INSTALLATION_ID") ?: "default")
}
