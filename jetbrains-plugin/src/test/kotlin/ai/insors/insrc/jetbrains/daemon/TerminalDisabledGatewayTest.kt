package ai.insors.insrc.jetbrains.daemon

import ai.insors.insrc.jetbrains.platform.AppScopedConsumers
import com.google.gson.JsonParser
import com.intellij.ide.plugins.PluginManagerCore
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.extensions.PluginId
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.Channels
import java.nio.channels.ServerSocketChannel
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

class TerminalDisabledGatewayTest : BasePlatformTestCase() {
    override fun setUp() {
        AppScopedConsumers.claimForTest()
        try {
            super.setUp()
        } catch (failure: Throwable) {
            AppScopedConsumers.resetForTest()
            throw failure
        }
    }

    override fun tearDown() {
        try {
            super.tearDown()
        } finally {
            AppScopedConsumers.resetForTest()
        }
    }

    fun testOrdinaryGatewayLoadsAndProbesAnIsolatedUnixSocket() {
        if (java.lang.Boolean.getBoolean("insrc.test.disableTerminal")) {
            val terminal = PluginManagerCore.getPlugin(PluginId.getId("org.jetbrains.plugins.terminal"))
            assertFalse("The fixture must run without Terminal", terminal?.isEnabled == true)
        }
        assertNotNull(ApplicationManager.getApplication().getService(DaemonGatewayService::class.java))

        val directory = Files.createTempDirectory(Path.of("/tmp"), "insrc-jb-gateway-")
        val socket = directory.resolve("daemon.sock")
        try {
            ServerSocketChannel.open(StandardProtocolFamily.UNIX).use { listener ->
                listener.bind(UnixDomainSocketAddress.of(socket))
                val reply = CompletableFuture.runAsync {
                    listener.accept().use { channel ->
                        val line = Channels.newInputStream(channel).bufferedReader().readLine()
                        val request = JsonParser.parseString(line).asJsonObject
                        assertEquals("daemon.status", request.get("method").asString)
                        val bytes = ByteBuffer.wrap("""{"id":${request.get("id")},"result":{"running":true}}""".plus("\n").toByteArray())
                        while (bytes.hasRemaining()) channel.write(bytes)
                    }
                }
                assertEquals(DaemonState.CURRENT, DaemonGatewayImpl(UnixSocketDaemonRpc(socket)).probe())
                reply.get(2, TimeUnit.SECONDS)
            }
        } finally {
            Files.deleteIfExists(socket)
            Files.deleteIfExists(directory)
        }
    }
}
