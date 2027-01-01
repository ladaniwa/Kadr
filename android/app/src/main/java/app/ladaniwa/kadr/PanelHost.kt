package app.ladaniwa.kadr

import android.annotation.SuppressLint
import android.view.ViewGroup
import android.webkit.*
import androidx.webkit.*
import java.io.ByteArrayInputStream

private const val PAGE="$ORIGIN/assets/Panel.html"

internal fun trustedPanelMessage(main:Boolean, url:String?, origin:String) =
    main && url==PAGE && (origin==ORIGIN || origin=="$ORIGIN/")

internal enum class Failure { FEATURE, LOAD, RENDERER, BRIDGE }

// One WebView, one channel. Never transfer the panel UUID or its callbacks
// between Activity instances, including after a renderer crash.
internal class PanelHost(
    private val web:WebView,
    private val restoring:()->Boolean,
    private val labels:()->Unit,
    private val updatePicker:()->Unit,
    private val failure:(Failure)->Unit,
    private val demoError:()->Unit,
    effect:(String,Long)->Unit
) {
    var started=false
        private set
    var dead=false
        private set
    private var destroyed=false
    val host:Host

    // A page load is not a handshake. Keep both CTAs locked until the
    // trusted page has applied path and any outstanding ownership ACKs.
    private var pathReady=false
    private var pendingDemo=false
    private var pendingAcks=0
    val canRequestDemo get()=!dead && pathReady && !pendingDemo && pendingAcks==0 &&
        host.idleForLocal && !host.localExclusive

    init {
        host=Host(Codec(web.context.assets.open("Bridge.json").bufferedReader().use { it.readText() }),
            ::dispatch,effect)
    }

    private fun dispatch(packet:String) {
        if(dead) return
        val type=parse(packet).asJsonObject.str("type")
        if(type=="ownership") pendingAcks++
        web.evaluateJavascript("receive($packet)") { result ->
            if(dead) return@evaluateJavascript
            if(result!="\"\"") return@evaluateJavascript unavailable()
            when(type) {
                "path" -> {
                    pathReady=true
                    if(restoring()) requestDemo()
                }
                "streamError" -> demoError()
                "ownership" -> {
                    pendingAcks--
                    pendingDemo=false
                }
            }
            updatePicker()
        }
    }

    fun requestDemo() {
        if(!canRequestDemo || web.url!=PAGE) return
        pendingDemo=true
        updatePicker()
        // Reuse the packaged page's existing channel, sequence numbers and
        // ownership handshake. No document data or caller input enters JS.
        web.evaluateJavascript("""(()=>{
            const button=document.getElementById('play');
            if(!button || button.disabled || channel.state().stage!=='active') return false;
            button.click();
            return button.disabled;
        })()""") { result ->
            if(!dead && pendingDemo && result!="true") unavailable()
        }
    }

    private fun unavailable(reason:Failure=Failure.BRIDGE) {
        if(dead) return
        dead=true
        host.close()
        failure(reason)
    }

    fun destroy() {
        if(destroyed) return
        destroyed=true
        dead=true
        host.close()
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun loadPanel() {
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return unavailable(Failure.FEATURE)
        val loader=WebViewAssetLoader.Builder().addPathHandler("/assets/",
            WebViewAssetLoader.AssetsPathHandler(web.context.applicationContext)).build()
        web.settings.apply {
            setSupportZoom(true)
            builtInZoomControls=true
            displayZoomControls=false
            allowContentAccess=false
            allowFileAccess=false
            blockNetworkLoads=true
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptEnabled=true
        }
        // CookieManager.setAcceptCookie is process-wide. This panel is independently offline
        // (all non-exact packaged HTML requests are denied); do not disable the remote site's
        // normal first-party sessions or permit third-party cookies here.
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false)
        web.webViewClient=object:WebViewClient() {
            override fun shouldOverrideUrlLoading(view:WebView,r:WebResourceRequest)=true
            override fun shouldInterceptRequest(view:WebView,r:WebResourceRequest):WebResourceResponse {
                if(r.isForMainFrame && r.method=="GET" && r.url.toString()==PAGE)
                    loader.shouldInterceptRequest(r.url)?.let { return it }
                return WebResourceResponse("text/plain","utf-8",403,"Blocked",emptyMap(),ByteArrayInputStream(byteArrayOf()))
            }
            override fun onReceivedError(view:WebView,r:WebResourceRequest,e:WebResourceError) {
                if(r.isForMainFrame && !dead) unavailable(Failure.LOAD)
            }
            override fun onPageStarted(view:WebView,url:String,icon:android.graphics.Bitmap?) {
                if(!dead && (started || url!=PAGE)) unavailable(Failure.LOAD)
            }
            override fun onPageFinished(view:WebView,url:String) {
                if(dead || started || url!=PAGE || view.url!=PAGE) return
                started=true
                labels()
                if(!host.start()) unavailable()
            }
            override fun onRenderProcessGone(view:WebView,detail:RenderProcessGoneDetail):Boolean {
                if(!dead) unavailable(Failure.RENDERER)
                destroy()
                return true
            }
        }
        WebViewCompat.addWebMessageListener(web,"KadrHost",setOf(ORIGIN)) { view,msg,origin,main,_ ->
            if(!dead && started && view===web && trustedPanelMessage(main,view.url,origin.toString()) &&
                msg.type==WebMessageCompat.TYPE_STRING) {
                val result=host.receive(msg.data ?: "")
                if(result in setOf("schema","version","state")) unavailable()
                if(!dead) updatePicker()
            }
        }
        web.loadUrl(PAGE)
    }

}
