package app.ladaniwa.kadr

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.view.SurfaceView
import android.view.ViewGroup
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import okhttp3.OkHttpClient
import okhttp3.Protocol
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.Closeable
import java.math.BigInteger
import java.net.InetAddress
import java.net.Socket
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Principal
import java.security.PrivateKey
import java.security.cert.X509Certificate
import java.util.Date
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import javax.net.ssl.*
import javax.security.auth.x500.X500Principal

/** Actual TLS + Media3 decoder + Surface using a *test client's* transport, NOT KadrRemoteSession's public-network gate. */
@RunWith(AndroidJUnit4::class)
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
class LocalTlsDecoderTest {
    private val inst get()=InstrumentationRegistry.getInstrumentation()
    private fun decode(hls:Boolean) {
        val media=if(hls) "kadr-qa-geometry.ts" else "library-probe.mp4"
        val body=inst.context.assets.open(media).use { it.readBytes() }
        val master="#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000,RESOLUTION=640x360,CODECS=\"avc1.42c01f\"\n/variant.m3u8\n"
        val variant="#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:4.0,\n/geometry.ts\n#EXT-X-ENDLIST\n"
        val files=if(hls) mapOf("/master.m3u8" to master.toByteArray(),"/variant.m3u8" to variant.toByteArray(),"/geometry.ts" to body)
            else mapOf("/probe.mp4" to body)
        FixtureTls(files).use { fixture ->
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                lateinit var v:SurfaceView; var engine:ExoPlayer?=null
                val first=CountDownLatch(1); val problem=AtomicReference<PlaybackException?>()
                scenario.onActivity { a -> v=SurfaceView(a); a.addContentView(v,ViewGroup.LayoutParams(320,240)) }
                try {
                    scenario.awaitStatus("instrumentation Surface attached") { v.holder.surface.isValid }
                    scenario.onActivity { a ->
                        val ds=OkHttpDataSource.Factory(fixture.client)
                        engine=ExoPlayer.Builder(a).setMediaSourceFactory(DefaultMediaSourceFactory(ds)).build().also { p ->
                            p.addListener(object:Player.Listener {
                                override fun onRenderedFirstFrame() { first.countDown() }
                                override fun onPlayerError(error:PlaybackException) { problem.set(error); first.countDown() }
                            })
                            p.setVideoSurfaceView(v); p.setMediaItem(MediaItem.fromUri(fixture.url(if(hls) "/master.m3u8" else "/probe.mp4"))); p.prepare(); p.play()
                        }
                    }
                    assertTrue("TLS→Media3 first-frame callback; fixture observed ${fixture.reads}",first.await(20,TimeUnit.SECONDS))
                    problem.get()?.let { throw AssertionError("real decoder or TLS failed",it) }
                    scenario.awaitStatus("local TLS fixture decoded video, with an advancing clock") {
                        val p=checkNotNull(engine); p.videoSize.width==(if(hls)640 else 160) && p.isPlaying && p.currentPosition>=100
                    }
                    assertTrue("real HTTPS GETs missing: ${fixture.reads}",fixture.reads.containsAll(files.keys))
                    assertTrue("all reads served from the test fixture",fixture.reads.all { it in files })
                } finally {
                    scenario.onActivity { engine?.clearVideoSurfaceView(v); engine?.release(); (v.parent as? ViewGroup)?.removeView(v) }
                }
            }
        }
    }
    @Test fun hlsMasterVariantSegmentOverPrivateTestTlsReallyRender()=decode(true)
    @Test fun mp4OverPrivateTestTlsReallyRenders()=decode(false)
}

// No checked-in key/certificate, user CA, process-wide SSL defaults or change to Android/app network configuration.
// The test key is generated inside the test app UID; only this one random alias is used and it is removed on close.
private class FixtureTls(private val files:Map<String,ByteArray>):Closeable {
    val reads=CopyOnWriteArrayList<String>()
    private val alias="kadr-instrument-${UUID.randomUUID()}"
    private val ks=KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private val pool=Executors.newCachedThreadPool()
    private val server:SSLServerSocket
    val client:OkHttpClient
    init {
        val now=System.currentTimeMillis()
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA,"AndroidKeyStore").apply {
            initialize(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY)
                .setCertificateSubject(X500Principal("CN=kadr-test-only"))
                .setCertificateSerialNumber(BigInteger.ONE).setCertificateNotBefore(Date(now-86_400_000)).setCertificateNotAfter(Date(now+86_400_000))
                .setKeySize(2048).setDigests(KeyProperties.DIGEST_SHA256,KeyProperties.DIGEST_SHA384,KeyProperties.DIGEST_SHA512)
                .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1,KeyProperties.SIGNATURE_PADDING_RSA_PSS).build())
        }.generateKeyPair()
        val cert=ks.getCertificate(alias) as X509Certificate
        val km=object:X509ExtendedKeyManager() {
            override fun chooseClientAlias(types:Array<out String>?,issuers:Array<out Principal>?,socket:Socket?)=null
            override fun getClientAliases(type:String?,issuers:Array<out Principal>?)=null
            override fun chooseServerAlias(type:String?,issuers:Array<out Principal>?,socket:Socket?)=if(type=="RSA")alias else null
            override fun chooseEngineServerAlias(type:String?,issuers:Array<out Principal>?,engine:SSLEngine?)=if(type=="RSA")alias else null
            override fun getServerAliases(type:String?,issuers:Array<out Principal>?)=if(type=="RSA")arrayOf(alias) else null
            override fun getCertificateChain(name:String?)=if(name==alias)arrayOf(cert) else null
            override fun getPrivateKey(name:String?)=if(name==alias)ks.getKey(alias,null) as PrivateKey else null
        }
        val ctx=SSLContext.getInstance("TLS").apply { init(arrayOf(km),null,null) }
        server=(ctx.serverSocketFactory.createServerSocket(0,8,InetAddress.getByName("127.0.0.1")) as SSLServerSocket).apply { enabledProtocols=arrayOf("TLSv1.2") }
        val anchors=KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null); setCertificateEntry("ephemeral",cert) }
        val tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(anchors) }.trustManagers.filterIsInstance<X509TrustManager>().single()
        val local=SSLContext.getInstance("TLS").apply { init(null,arrayOf(tm),null) }
        client=OkHttpClient.Builder().sslSocketFactory(local.socketFactory,tm)
            // Standard PKIX trust is still enforced above; this test-only endpoint identity is the exact ephemeral leaf on 127.0.0.1.
            .hostnameVerifier { host,session -> host=="127.0.0.1" && session.peerCertificates.firstOrNull()==cert }
            .protocols(listOf(Protocol.HTTP_1_1)).followRedirects(false).followSslRedirects(false)
            .readTimeout(5,TimeUnit.SECONDS).connectTimeout(5,TimeUnit.SECONDS).build()
        pool.execute {
            while(!server.isClosed) {
                val peer=try { server.accept() } catch(_:java.net.SocketException) { break }
                if(!pool.isShutdown) pool.execute { peer.use { runCatching { serve(it) } } } else peer.close()
            }
        }
    }
    fun url(path:String)="https://127.0.0.1:${server.localPort}$path"
    private fun serve(peer:Socket) {
        peer.soTimeout=5_000
        val input=peer.getInputStream().bufferedReader(Charsets.US_ASCII)
        val req=input.readLine()?.split(' ') ?: return
        if(req.size!=3 || req[0]!="GET") return
        var range:String?=null; var n=0
        while(n++<50) { val line=input.readLine() ?: return; if(line.isEmpty()) break
            if(line.startsWith("Range: ",true)) range=line.substringAfter(':').trim() }
        val path=req[1]; val body=files[path]; val out=peer.getOutputStream()
        if(body==null) { out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()); out.flush();return }
        val r=range?.let { Regex("bytes=([0-9]+)-([0-9]*)").matchEntire(it) }
        val begin=r?.groupValues?.get(1)?.toLongOrNull() ?: 0L
        val end=(r?.groupValues?.get(2)?.toLongOrNull() ?: (body.size-1).toLong()).coerceAtMost((body.size-1).toLong())
        if(begin>end || begin<0) { out.write("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray());out.flush();return }
        val type=when { path.endsWith(".m3u8")->"application/vnd.apple.mpegurl"; path.endsWith(".ts")->"video/mp2t"; else->"video/mp4" }
        val length=(end-begin+1).toInt(); val status=if(r!=null) "206 Partial Content" else "200 OK"
        val sub=if(r!=null)"Content-Range: bytes $begin-$end/${body.size}\r\n" else ""
        out.write("HTTP/1.1 $status\r\nContent-Type: $type\r\nAccept-Ranges: bytes\r\n${sub}Content-Length: $length\r\nConnection: close\r\n\r\n".toByteArray(Charsets.US_ASCII))
        out.write(body,begin.toInt(),length); out.flush(); reads.add(path)
    }
    override fun close() {
        server.close(); pool.shutdownNow(); client.dispatcher.cancelAll();client.connectionPool.evictAll();client.dispatcher.executorService.shutdownNow()
        ks.deleteEntry(alias)
    }
}
