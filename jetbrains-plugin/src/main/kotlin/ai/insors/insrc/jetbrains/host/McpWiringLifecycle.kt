package ai.insors.insrc.jetbrains.host

import ai.insors.insrc.jetbrains.PluginLifecycle
import ai.insors.insrc.jetbrains.ProjectContext
import ai.insors.insrc.jetbrains.installer.DaemonBinding
import com.intellij.openapi.diagnostic.logger

/**
 * The sc1 consumer that wires insrc-mcp into each detected host on project open
 * (Story S002 / t5). Subscribed to the [LifecycleBroadcaster][ai.insors.insrc.jetbrains.LifecycleBroadcaster];
 * `onProjectOpened` is delivered from the project-open [ProjectActivity][ai.insors.insrc.jetbrains.platform.InsrcProjectOpenActivity],
 * which runs off the UI/EDT thread, so opening a project is never blocked (HLD
 * performance invariant).
 *
 * It composes the [InsrcMcpRegistration] server entry with the active project's
 * root once, then for each host from [AiHostAdapter.detectPresent] writes it into
 * that host's mcp config via [AiHostAdapter.writeMcpRegistration] (a JSON
 * key-merge). Empty detection — or an unresolved insrc-mcp launch target — is a
 * silent no-op. Each host is wired independently: a [HostFileAccessException] on
 * one host is logged and does not block the other. S002 writes ONLY the mcp
 * registration — the 'rules' write is S004 and uninstall cleanup is S005.
 */
class McpWiringLifecycle(
    private val adapter: AiHostAdapter = AiHostAdapterImpl(),
    private val launchTargetProvider: () -> String? = InsrcMcpLaunchTarget::resolve,
) : PluginLifecycle {

    private val log = logger<McpWiringLifecycle>()
    private var bindingProvider: (() -> DaemonBinding?)? = null

    @Synchronized override fun onProjectOpened(ctx: ProjectContext) {
        val provider = bindingProvider
        val binding = provider?.invoke()
        if (provider != null && (binding == null || binding is DaemonBinding.Managed && binding.selected.mcpEntry == null)) {
            clearUnavailable(binding)
            return
        }
        val hosts = adapter.detectPresent()
        if (hosts.isEmpty()) return
        val entry = when (binding) {
            is DaemonBinding.Managed -> InsrcMcpRegistration.composeManagedServerEntry(ctx.projectRootPath, binding)
            is DaemonBinding.Legacy -> InsrcMcpRegistration.composeServerEntry(ctx.projectRootPath, InsrcMcpLaunchTarget.resolve(binding.endpoint.parent))
            null -> InsrcMcpRegistration.composeServerEntry(ctx.projectRootPath, launchTargetProvider())
        } ?: return
        for (host in hosts) {
            if (provider != null && provider() != binding) return
            runCatching { adapter.writeMcpRegistration(host, entry) }
                .onFailure { e ->
                    log.warn("insrc: failed to wire mcp registration for ${host.kind} at ${host.mcpConfigPath}", e)
                }
        }
    }

    @Synchronized internal fun clearUnavailable(expected: DaemonBinding?) {
        val provider = bindingProvider ?: return
        if (expected != null && (expected !is DaemonBinding.Managed || expected.selected.mcpEntry != null)) return
        for (host in adapter.detectPresent()) {
            if (provider() != expected) return
            runCatching { adapter.removeMcpRegistration(host) }
                .onFailure { log.warn("insrc: failed to clear unavailable mcp registration at ${host.mcpConfigPath}", it) }
        }
    }

    internal fun bind(binding: () -> DaemonBinding?) = apply { bindingProvider = binding }

    /** Uninstall cleanup is S005's concern; S002 does nothing here. */
    override fun onPluginUninstalled() {
        // no-op
    }
}
