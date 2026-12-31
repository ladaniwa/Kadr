package app.ladaniwa.kadr

import android.annotation.SuppressLint
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.*
import android.widget.*
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.ViewCompat
import androidx.media3.common.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.webkit.*
import com.google.android.material.button.MaterialButton
import java.io.ByteArrayInputStream
import java.util.Locale

private const val PAGE="$ORIGIN/assets/Panel.html"

internal fun trustedPanelMessage(main:Boolean, url:String?, origin:String) =
    main && url==PAGE && (origin==ORIGIN || origin=="$ORIGIN/")

class MainActivity : ComponentActivity() {
    internal lateinit var web:WebView
    internal var player:ExoPlayer?=null
        private set
    internal var rendered=false
        private set
    internal lateinit var toggle:MaterialButton
    internal lateinit var closeButton:MaterialButton
    internal lateinit var forward:MaterialButton
    private lateinit var host:Host
    internal lateinit var deck:LinearLayout
    private lateinit var video:SurfaceView
    internal lateinit var timeline:SeekBar
    private lateinit var clock:TextView
    internal lateinit var language:MaterialButton
    internal lateinit var banner:TextView
    private lateinit var rewind:MaterialButton
    private var ru=false
    private var inForeground=false
    private var started=false
    private enum class Failure { FEATURE, LOAD, RENDERER, BRIDGE }
    private var failure:Failure?=null
    internal lateinit var restart:MaterialButton
    private var visible=false
    private var suspended:Long?=null
    private var dead=false
    private var restore:Long?=null
    private var current=0L
    private val back=object:OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = closePlayer()
    }
    private fun label(r:String,e:String)=if(ru) r else e
    private fun dp(n:Int)=(resources.displayMetrics.density*n).toInt()
    private fun button()=MaterialButton(this).apply {
        isAllCaps=false
        minimumWidth=0
        minWidth=0
        minHeight=dp(52)
        setPadding(dp(8),0,dp(8),0)
    }
    private fun line()=LinearLayout(this).apply { gravity=Gravity.CENTER_VERTICAL }
    private fun weight(n:Float)=LinearLayout.LayoutParams(0,-2,n)

    override fun onCreate(state:Bundle?) {
        super.onCreate(state)
        ru=state?.getBoolean("ru") ?: getPreferences(MODE_PRIVATE)
            .getBoolean("ru",Locale.getDefault().language=="ru")
        restore=state?.getLong("time")?.takeIf { state.containsKey("time") }
        WindowCompat.setDecorFitsSystemWindows(window,false)
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view,insets ->
            val p=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(p.left,p.top,p.right,p.bottom)
            insets
        }
        val header=line().apply { setPadding(dp(16),dp(4),dp(16),0) }
        header.addView(ImageView(this).apply { setImageResource(R.drawable.icon) },dp(34),dp(34))
        header.addView(TextView(this).apply {
            text=getString(R.string.app_name)
            textSize=25f
            setPadding(dp(10),0,0,0)
            setTextColor(Color.WHITE)
        },weight(1f))
        language=button().apply {
            setOnClickListener {
                ru=!ru
                getPreferences(MODE_PRIVATE).edit().putBoolean("ru",ru).apply()
                labels()
            }
        }
        header.addView(language,dp(60),-2)
        root.addView(header,-1,-2)
        banner=TextView(this).apply { gravity=Gravity.CENTER; visibility=View.GONE; textSize=18f }
        root.addView(banner,-1,-2)
        restart=button().apply {
            visibility=View.GONE
            setOnClickListener { isEnabled=false; recreate() }
        }
        root.addView(restart,-1,-2)
        web=WebView(this).apply { setBackgroundColor(Color.rgb(16,18,29)) }
        root.addView(web,-1,0)
        (web.layoutParams as LinearLayout.LayoutParams).weight=1f
        deck=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            visibility=View.GONE
            setPadding(dp(8),0,dp(8),dp(4))
        }
        video=SurfaceView(this)
        val viewport=FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(video,FrameLayout.LayoutParams(1,1,Gravity.CENTER))
            addOnLayoutChangeListener { _,_,_,_,_,_,_,_,_ -> fit() }
        }
        deck.addView(viewport,LinearLayout.LayoutParams(-1,0,1f))
        val progress=line()
        timeline=SeekBar(this).apply {
            max=24000
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar:SeekBar) {}
                override fun onStopTrackingTouch(bar:SeekBar) { player?.seekTo(bar.progress.toLong()) }
                override fun onProgressChanged(bar:SeekBar,n:Int,user:Boolean) {
                    if(user && !bar.isPressed) player?.seekTo(n.toLong())
                }
            })
        }
        clock=TextView(this)
        progress.addView(timeline,LinearLayout.LayoutParams(0,dp(48),1f))
        progress.addView(clock)
        deck.addView(progress)
        rewind=button().apply { setOnClickListener { seek(-10000) } }
        forward=button().apply { setOnClickListener { seek(10000) } }
        toggle=button().apply { setOnClickListener {
            player?.let {
                if(it.playWhenReady && it.playbackState!=Player.STATE_ENDED) it.pause()
                else if(inForeground) { if(it.playbackState==Player.STATE_ENDED) it.seekTo(0); it.play() }
            }
        } }
        closeButton=button().apply { setOnClickListener { closePlayer() } }
        val actions=line()
        for(b in listOf(rewind,toggle,forward,closeButton)) {
            actions.addView(b,weight(if(b===toggle) 1.7f else 1f).apply { setMargins(dp(2),0,dp(2),0) })
        }
        deck.addView(actions)
        root.addView(deck,LinearLayout.LayoutParams(-1,0,1f))
        setContentView(root)
        onBackPressedDispatcher.addCallback(this,back)
        host=Host(Codec(assets.open("Bridge.json").bufferedReader().use { it.readText() }),
            { if(!dead) web.evaluateJavascript("receive($it)") { result ->
                if(!dead && result!="\"\"") unavailable()
                else if(!dead && restore!=null && it.contains("\"type\":\"path\""))
                    web.evaluateJavascript("document.getElementById('play').click()",null)
            } },::effect)
        labels()
        loadPanel()
    }

    private fun labels() {
        language.text=if(ru) "EN" else "RU"
        language.contentDescription=label("English","Русский")
        closeButton.text=label("Назад","Back")
        rewind.text="−10"
        forward.text="+10"
        rewind.contentDescription=label("Назад на 10 секунд","Back 10 seconds")
        forward.contentDescription=label("Вперёд на 10 секунд","Forward 10 seconds")
        timeline.contentDescription=label("Позиция","Position")
        refresh()
        if(started && !dead) web.evaluateJavascript("language('"+(if(ru) "ru" else "en")+"')",null)
        restart.text=label("Перезапустить","Restart")
        banner.text=when(failure) {
            Failure.FEATURE -> label("Обновите Android System WebView и перезапустите Kadr.",
                "Update Android System WebView and restart Kadr.")
            Failure.LOAD -> label("Не удалось загрузить панель.","Could not load the panel.")
            Failure.RENDERER -> label("Процесс панели завершился.","The panel process stopped.")
            Failure.BRIDGE -> label("Ошибка связи с панелью.","Panel communication failed.")
            null -> ""
        }
    }

    private fun unavailable(reason:Failure=Failure.BRIDGE) {
        if(dead) return
        failure=reason
        restore=null
        dead=true
        host.close()
        release()
        web.visibility=View.GONE
        banner.visibility=View.VISIBLE
        restart.visibility=View.VISIBLE
        labels()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun loadPanel() {
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return unavailable(Failure.FEATURE)
        val loader=WebViewAssetLoader.Builder().addPathHandler("/assets/",
            WebViewAssetLoader.AssetsPathHandler(this)).build()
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
        CookieManager.getInstance().setAcceptCookie(false)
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
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                return true
            }
        }
        WebViewCompat.addWebMessageListener(web,"KadrHost",setOf(ORIGIN)) { view,msg,origin,main,_ ->
            if(!dead && started && view===web && trustedPanelMessage(main,view.url,origin.toString()) &&
                msg.type==WebMessageCompat.TYPE_STRING) {
                val result=host.receive(msg.data ?: "")
                if(result in setOf("schema","version","state")) unavailable()
            }
        }
        web.loadUrl(PAGE)
    }

    private fun effect(op:String,id:Long) {
        when(op) {
            "stream" -> open(id)
            "stop","clear" -> release()
            "pauseUsage" -> player?.pause()
            "resumeUsage" -> if(inForeground) player?.play()
        }
    }
    private fun open(id:Long) {
        release()
        val saved=restore
        restore=null
        current=id
        back.isEnabled=true
        deck.visibility=View.VISIBLE
        web.visibility=View.GONE
        if(visible) attach(id,saved) else suspended=saved ?: 0L
    }

    private fun attach(id:Long,saved:Long?) {
        if(dead || player!=null || id!=current || id!=host.owner) return
        suspended=null
        try {
            val p=ExoPlayer.Builder(this).build()
            player=p
            p.addListener(object:Player.Listener {
                override fun onRenderedFirstFrame() { if(player===p && current==id) rendered=true }
                override fun onEvents(source:Player,events:Player.Events) { if(player===p) syncPlayback() }
                override fun onPlayerError(error:PlaybackException) {
                    web.post { if(player===p && current==id) closePlayer(true) }
                }
            })
            p.setVideoSurfaceView(video)
            p.setMediaItem(MediaItem.fromUri(Uri.parse("android.resource://$packageName/${R.raw.dusk}")),saved ?: 0L)
            p.playWhenReady=inForeground && saved==null
            p.prepare()
            syncPlayback()
        } catch(_:RuntimeException) {
            val failed=player
            web.post { if(current==id && player===failed && suspended==null) closePlayer(true) }
        }
    }

    private fun fit() {
        val v=video.parent as View
        val w=minOf(v.width,v.height*16/9)
        if(w>0 && video.layoutParams.width!=w) video.layoutParams=FrameLayout.LayoutParams(w,w*9/16,Gravity.CENTER)
    }
    private fun seek(delta:Long) {
        player?.let { it.seekTo((it.currentPosition+delta).coerceIn(0L,24000L)) }
    }
    private fun refresh() {
        val p=player ?: return
        val pos=p.currentPosition.coerceIn(0L,24000L)
        if(!timeline.isPressed) timeline.progress=pos.toInt()
        clock.text=String.format(Locale.ROOT,"0:%02d / 0:24",pos/1000)
        toggle.text=if(p.playWhenReady && p.playbackState!=Player.STATE_ENDED) label("Пауза","Pause") else label("Пуск","Play")
    }
    private val tick=Runnable { syncPlayback() }
    private fun syncPlayback() {
        timeline.removeCallbacks(tick)
        refresh()
        deck.keepScreenOn=inForeground && player?.isPlaying==true
        if(deck.keepScreenOn) timeline.postDelayed(tick,500)
    }
    private fun closePlayer(failed:Boolean=false) {
        val id=current
        release()
        if(id!=0L) host.exit(id,failed)
    }
    private fun releaseEngine() {
        timeline.removeCallbacks(tick)
        deck.keepScreenOn=false
        val previous=player
        player=null
        rendered=false
        previous?.release()
    }
    private fun release() {
        current=0
        suspended=null
        releaseEngine()
        back.isEnabled=false
        deck.visibility=View.GONE
        if(!dead) web.visibility=View.VISIBLE
    }
    override fun onStart() {
        super.onStart()
        visible=true
        suspended?.let { attach(current,it) }
    }
    override fun onResume() {
        super.onResume()
        inForeground=true
        syncPlayback()
    }
    override fun onPause() {
        inForeground=false
        player?.pause()
        syncPlayback()
        super.onPause()
    }
    override fun onStop() {
        visible=false
        // Keep the session and viewing owner while the decoder is detached.
        player?.let { suspended=it.currentPosition }
        releaseEngine()
        super.onStop()
    }
    override fun onSaveInstanceState(out:Bundle) {
        super.onSaveInstanceState(out)
        out.putBoolean("ru",ru)
        (player?.currentPosition ?: suspended ?: restore)?.let { out.putLong("time",it) }
    }
    override fun onDestroy() {
        dead=true
        host.close()
        release()
        if(web.parent!=null) {
            (web.parent as ViewGroup).removeView(web)
            web.destroy()
        }
        super.onDestroy()
    }
}
