package ai.insors.insrc.jetbrains.daemon

import ai.insors.insrc.jetbrains.installer.DaemonBinding
import ai.insors.insrc.jetbrains.installer.ManagedDaemonService
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import java.nio.file.Path

/**
 * The single application-scoped sc2 service (Story S001). Downstream stories
 * obtain it via `service<DaemonGatewayService>()` and consume the
 * [DaemonGateway] surface; the concrete transport ([UnixSocketDaemonRpc]) and
 * socket wire format stay private here.
 *
 * One shared instance safely serves every open project window because every
 * method takes `projectRootPath` explicitly (k3) — there is no per-window
 * gateway state.
 */
@Service(Service.Level.APP)
class DaemonGatewayService : DaemonGateway {
    private val delegate: DaemonGateway = DaemonGatewayImpl(SelectedDaemonRpc({ service<ManagedDaemonService>().state().binding }))

    override fun probe(): DaemonState = delegate.probe()

    override fun isProjectRegistered(projectRootPath: String): Boolean =
        delegate.isProjectRegistered(projectRootPath)

    override fun registerProject(projectRootPath: String, steering: SteeringSelection?): RegistrationResult =
        delegate.registerProject(projectRootPath, steering)

    override fun repoStats(projectRootPath: String): RepoStatsResult =
        delegate.repoStats(projectRootPath)

    override fun pendingArtifacts(projectRootPath: String): PendingQueryResult =
        delegate.pendingArtifacts(projectRootPath)

    override fun artifactReviewView(projectRootPath: String, mdPath: String): ArtifactContentResult =
        delegate.artifactReviewView(projectRootPath, mdPath)

    override fun resolveComment(
        projectRootPath: String,
        artifactId: String,
        comments: List<ReviewCommentDto>,
    ): ResolveCommentResult =
        delegate.resolveComment(projectRootPath, artifactId, comments)

    override fun approve(
        projectRootPath: String,
        mdPath: String,
        overrideReason: String?,
    ): ApproveResult =
        delegate.approve(projectRootPath, mdPath, overrideReason)

    override fun settingsCatalog(): SettingsCatalogResult = delegate.settingsCatalog()

    override fun readRepoSettings(repoPath: String): RepoSettingsResult = delegate.readRepoSettings(repoPath)

    override fun writeRepoSetting(repoPath: String, key: String, value: Any?): SaveResult =
        delegate.writeRepoSetting(repoPath, key, value)

    override fun writeSetting(pathSegments: List<String>, value: Any?): SaveResult =
        delegate.writeSetting(pathSegments, value)

    override fun clearSetting(pathSegments: List<String>): SaveResult =
        delegate.clearSetting(pathSegments)

    override fun perRoleOverrides(): PerRoleOverridesResult = delegate.perRoleOverrides()

    override fun perRepoOverrides(): PerRepoOverridesResult = delegate.perRepoOverrides()

    override fun registeredRepos(): RegisteredReposResult = delegate.registeredRepos()

    override fun listModels(provider: String): ModelListResult = delegate.listModels(provider)

    override fun modelDefinitions(): ModelDefinitionsResult = delegate.modelDefinitions()

    override fun checkModel(family: String, modelId: String, claimedEfforts: List<String>): ModelCheckOutcome =
        delegate.checkModel(family, modelId, claimedEfforts)

    override fun decideModel(checkId: String, approve: Boolean, efforts: List<String>): ModelDecisionResult =
        delegate.decideModel(checkId, approve, efforts)

    override fun daemonStatus(): DaemonStatusResult = delegate.daemonStatus()

    override fun debugStatus(): DebugStatusResult = delegate.debugStatus()


    override fun backup(targetDir: String): DaemonActionResult = delegate.backup(targetDir)

    override fun compact(): DaemonActionResult = delegate.compact()


}

/** Resolve the binding for each call. A reply from a retired daemon cannot update current IDE state. */
internal class SelectedDaemonRpc(
    private val binding: () -> DaemonBinding?,
    private val transport: (Path) -> DaemonRpc = { UnixSocketDaemonRpc(it) },
) : DaemonRpc {
    override fun call(method: String, params: Map<String, Any?>): DaemonResult = call(method, params, resultErrorIsFailure = true)

    override fun call(method: String, params: Map<String, Any?>, resultErrorIsFailure: Boolean): DaemonResult {
        val selected = binding() ?: throw DaemonUnavailableException("No verified daemon is available")
        val response = transport(selected.endpoint).call(method, params, resultErrorIsFailure)
        if (binding() != selected) throw DaemonUnavailableException("The selected daemon changed during this request", requestWritten = true)
        return response
    }
}
