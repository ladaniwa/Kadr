package app.ladaniwa.kadr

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
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.Closeable
import java.net.InetAddress
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSocket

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
                    val arrived=first.await(20,TimeUnit.SECONDS)
                    fixture.failure.get()?.let { throw AssertionError("private fixture TLS handshake failed",it) }
                    assertTrue("TLS→Media3 first-frame callback; fixture observed ${fixture.reads}",arrived)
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

// Fresh in-memory leaf with IP SAN; scoped trust in only this fixture client and standard hostname checks.
// No checked-in key/certificate, user CA, process-wide SSL defaults or Android/app network configuration changes.
// Avoid a hardware-backed AndroidKeyStore signing key: Conscrypt's test-side RSA raw signature upcall
// requires a padding mode which that non-exportable key forbids on API 37.
private class FixtureTls(private val files:Map<String,ByteArray>):Closeable {
    val reads=CopyOnWriteArrayList<String>()
    val failure=AtomicReference<Exception?>()
    private val pool=Executors.newCachedThreadPool()
    private val server:SSLServerSocket
    val client:OkHttpClient
    init {
        val now=System.currentTimeMillis()
        val leaf=HeldCertificate.Builder().commonName("kadr-test-only")
            .addSubjectAlternativeName("127.0.0.1").rsa2048()
            .validityInterval(now-60_000,now+86_400_000).build()
        val serverKeys=HandshakeCertificates.Builder().heldCertificate(leaf).build()
        val trust=HandshakeCertificates.Builder().addTrustedCertificate(leaf.certificate).build()
        server=(serverKeys.sslContext().serverSocketFactory.createServerSocket(0,8,InetAddress.getByName("127.0.0.1")) as SSLServerSocket)
            .apply { enabledProtocols=arrayOf("TLSv1.2") }
        client=OkHttpClient.Builder().sslSocketFactory(trust.sslSocketFactory(),trust.trustManager)
            // No custom hostname verifier: the localhost IP SAN must match under OkHttp's normal check.
            .protocols(listOf(Protocol.HTTP_1_1)).followRedirects(false).followSslRedirects(false)
            .readTimeout(5,TimeUnit.SECONDS).connectTimeout(5,TimeUnit.SECONDS).build()
        pool.execute {
            while(!server.isClosed) {
                val peer=try { server.accept() } catch(_:java.net.SocketException) { break }
                if(!pool.isShutdown) pool.execute {
                    peer.use { socket ->
                        try {
                            socket.soTimeout=5_000
                            (socket as SSLSocket).startHandshake()
                        } catch(e:Exception) {
                            if(!server.isClosed) failure.compareAndSet(null,e)
                            return@use
                        }
                        serve(socket)
                    }
                } else peer.close()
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
    }
}
