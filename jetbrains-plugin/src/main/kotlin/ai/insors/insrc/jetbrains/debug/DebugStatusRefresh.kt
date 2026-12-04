package ai.insors.insrc.jetbrains.debug

import ai.insors.insrc.jetbrains.installer.DaemonBinding
import java.util.concurrent.atomic.AtomicLong

/** Loads a card in the background and checks its binding again at UI delivery. */
internal class DebugStatusRefresh(
    private val binding: () -> DaemonBinding?,
    private val subscribe: (() -> Unit) -> AutoCloseable,
    private val read: () -> DebugStatusCardModel,
    private val background: (Runnable) -> Unit,
    private val ui: (Runnable) -> Unit,
    private val render: (DebugStatusCardModel?) -> Unit,
) : AutoCloseable {
    private val revision = AtomicLong()
    @Volatile private var attached = false
    private var subscription: AutoCloseable? = null

    fun attach() {
        if (attached) return
        attached = true
        subscription = subscribe(::refresh)
        refresh()
    }

    private fun refresh() {
        if (!attached) return
        val token = revision.incrementAndGet()
        val observed = binding()
        fun current() = attached && revision.get() == token && binding() == observed
        ui { if (current()) render(null) }
        background {
            if (current()) {
                val model = read()
                ui { if (current()) render(model) }
            }
        }
    }

    override fun close() {
        attached = false
        revision.incrementAndGet()
        subscription?.close()
        subscription = null
    }
}
