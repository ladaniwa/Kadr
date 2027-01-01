package app.ladaniwa.kadr

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Process
import android.provider.DocumentsContract
import android.view.*
import android.widget.*
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.ViewCompat
import androidx.media3.common.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.datasource.ContentDataSource
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.common.util.UnstableApi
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
    // A picked document stays in the native Activity. Never pass it into Host,
    // WebView, JavaScript, persistent preferences or a logging/telemetry sink.
    private var localUri:Uri?=null
    private val validation by lazy {
        DocumentValidation<Uri>(ContextCompat.getMainExecutor(applicationContext)) { uri, saved, accepted ->
            if(!dead) {
                if(accepted && current==0L && host.owner==0L) openLocal(uri,saved)
                else showDocumentNotice(LocalNotice.INVALID)
            }
        }
    }
    private var pickerOpen=false
    private var playbackEpoch=0L
    private var aspect=16.0/9.0
    private enum class LocalNotice { UNAVAILABLE, INVALID, PLAYBACK, BUSY }
    private var localNotice:LocalNotice?=null
    internal lateinit var openDocument:MaterialButton
    internal lateinit var documentNotice:TextView
    private val documentPicker=registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if(pickerOpen && !dead) {
            pickerOpen=false
            val uri=result.data?.data
            if(result.resultCode==RESULT_OK) {
                if(uri==null) showDocumentNotice(LocalNotice.INVALID)
                else validateDocument(uri,null)
            }
            updatePicker()
        }
    }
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
        pickerOpen=state?.getBoolean("pickerOpen") ?: false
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
        openDocument=button().apply {
            isEnabled=false
            setOnClickListener { if(validation.pending!=null) cancelDocumentValidation() else chooseDocument() }
        }
        root.addView(openDocument,-1,-2)
        documentNotice=TextView(this).apply {
            gravity=Gravity.CENTER
            setTextColor(Color.WHITE)
            setPadding(dp(16),dp(4),dp(16),dp(4))
            accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
            visibility=View.GONE
        }
        root.addView(documentNotice,-1,-2)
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
            max=0
            isEnabled=false
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar:SeekBar) {}
                override fun onStopTrackingTouch(bar:SeekBar) { seekProgress(bar.progress) }
                override fun onProgressChanged(bar:SeekBar,n:Int,user:Boolean) {
                    if(user && !bar.isPressed) seekProgress(n)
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
        if(!dead) state?.getString("localDocument")?.let { encoded ->
            validateDocument(Uri.parse(encoded),state.getLong("localTime"))
        }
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
        openDocument.text=label("Открыть видео","Open video")
        labelDocumentNotice()
        refresh()
        updatePicker()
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
        validation.cancel()
        pickerOpen=false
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
                updatePicker()
            }
        }
        web.loadUrl(PAGE)
    }

    private fun updatePicker() {
        val panelShown=deck.visibility!=View.VISIBLE && !dead
        val pending=pickerOpen || validation.pending!=null
        host.localExclusive=pending || localUri!=null
        web.visibility=when {
            !panelShown -> View.GONE
            pending -> View.INVISIBLE
            else -> View.VISIBLE
        }
        openDocument.visibility=if(panelShown) View.VISIBLE else View.GONE
        openDocument.text=if(validation.pending!=null) label("Отмена","Cancel") else label("Открыть видео","Open video")
        openDocument.isEnabled=panelShown && if(validation.pending!=null) true else
            started && host.idleForLocal && !pickerOpen && restore==null
        labelDocumentNotice()
        documentNotice.visibility=if(panelShown && (localNotice!=null || validation.pending!=null)) View.VISIBLE else View.GONE
    }

    private fun labelDocumentNotice() {
        documentNotice.text=if(validation.pending!=null) label("Проверяем видео…","Checking video…") else when(localNotice) {
            LocalNotice.BUSY -> label("Проверка файлов занята. Попробуйте позже.","File checks are busy. Try again shortly.")
            LocalNotice.UNAVAILABLE -> label("Приложение «Файлы» недоступно.","The system file picker is unavailable.")
            LocalNotice.INVALID -> label("Выберите доступный видеофайл.","Choose a readable video file.")
            LocalNotice.PLAYBACK -> label("Не удалось открыть видео. Проверьте формат и доступ.","Could not open video. Check the format and access.")
            null -> ""
        }
    }

    private fun showDocumentNotice(notice:LocalNotice?) {
        localNotice=notice
        labelDocumentNotice()
        updatePicker()
    }

    private fun chooseDocument() {
        if(!openDocument.isEnabled || dead || current!=0L || localUri!=null || !host.idleForLocal) return
        showDocumentNotice(null)
        pickerOpen=true
        updatePicker()
        val request=Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type="video/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE,false)
            putExtra(Intent.EXTRA_LOCAL_ONLY,true)
        }
        try { documentPicker.launch(request) }
        catch(_:ActivityNotFoundException) {
            pickerOpen=false
            showDocumentNotice(LocalNotice.UNAVAILABLE)
        } catch(_:SecurityException) {
            pickerOpen=false
            showDocumentNotice(LocalNotice.UNAVAILABLE)
        }
    }

    private fun cancelDocumentValidation() {
        validation.cancel()
        showDocumentNotice(null)
    }

    private fun validateDocument(uri:Uri,saved:Long?) {
        if(dead || validation.pending!=null || (started && host.owner!=0L) || current!=0L || localUri!=null) return
        // Reject other URI kinds before consulting a provider. URI and MIME
        // are evaluated only within native code, on a background thread.
        if(uri.scheme!="content" || uri.authority.isNullOrBlank()) {
            showDocumentNotice(LocalNotice.INVALID)
            return
        }
        val context=applicationContext
        val admitted=validation.start(uri,saved) { documentUri ->
            val readable=context.checkUriPermission(documentUri, Process.myPid(), Process.myUid(),
                Intent.FLAG_GRANT_READ_URI_PERMISSION)==PackageManager.PERMISSION_GRANTED
            val document=readable && DocumentsContract.isDocumentUri(context,documentUri)
            document && acceptsVideoDocument(documentUri.scheme,documentUri.authority,
                document,context.contentResolver.getType(documentUri),readable)
        }
        if(admitted) updatePicker() else showDocumentNotice(LocalNotice.BUSY)
    }

    private fun openLocal(uri:Uri,saved:Long?) {
        release()
        localUri=uri
        back.isEnabled=true
        deck.visibility=View.VISIBLE
        web.visibility=View.GONE
        showDocumentNotice(null)
        // Opening a document is deliberately paused; Play is an explicit
        // action, including after activity recreation or return from Home.
        if(visible) attach(0L,saved ?: 0L) else suspended=saved ?: 0L
        updatePicker()
    }

    private fun effect(op:String,id:Long) {
        when(op) {
            "stream" -> open(id)
            "stop","clear" -> if(!host.localExclusive) release()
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
        updatePicker()
    }

    @androidx.annotation.OptIn(markerClass=[UnstableApi::class])
    private fun attach(id:Long,saved:Long?) {
        val local=localUri
        if(dead || player!=null || id!=current || (local==null && (id==0L || id!=host.owner)) ||
            (local!=null && (id!=0L || host.owner!=0L))) return
        suspended=null
        val epoch=++playbackEpoch
        try {
            val p=ExoPlayer.Builder(this).build()
            player=p
            p.setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),true)
            p.addListener(object:Player.Listener {
                override fun onRenderedFirstFrame() { if(player===p && current==id) rendered=true }
                override fun onVideoSizeChanged(size:VideoSize) {
                    if(player===p) {
                        aspect=videoAspect(size.width,size.height,size.pixelWidthHeightRatio)
                        fit()
                    }
                }
                override fun onPlaybackSuppressionReasonChanged(reason:Int) {
                    // Media3 retains play intent while audio focus is transiently
                    // lost and would resume on gain. Clear it for this owner only,
                    // before a later gain callback can restart playback.
                    // Leave focus acquisition, permanent loss and ducking to Media3.
                    if(player===p && current==id && p.playWhenReady &&
                        reason==Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS) p.pause()
                }
                override fun onEvents(source:Player,events:Player.Events) { if(player===p) syncPlayback() }
                override fun onPlayerError(error:PlaybackException) {
                    web.post { if(player===p && current==id) closePlayer(true) }
                }
            })
            p.setVideoSurfaceView(video)
            if(local!=null) {
                // Progressive extractor plus ContentDataSource prevents
                // local documents from turning into arbitrary URL requests.
                val source=ProgressiveMediaSource.Factory { ContentDataSource(this) }
                    .createMediaSource(MediaItem.fromUri(local))
                p.setMediaSource(source,saved ?: 0L)
            } else {
                p.setMediaItem(MediaItem.fromUri(Uri.parse("android.resource://$packageName/${R.raw.dusk}")),saved ?: 0L)
            }
            p.playWhenReady=inForeground && saved==null && local==null
            p.prepare()
            syncPlayback()
        } catch(_:RuntimeException) {
            val failed=player
            web.post { if(playbackEpoch==epoch && current==id && player===failed && suspended==null) closePlayer(true) }
        }
    }

    private fun fit() {
        val v=video.parent as View
        val (w,h)=fittedVideo(v.width,v.height,aspect)
        if(w>0 && h>0 && (video.layoutParams.width!=w || video.layoutParams.height!=h))
            video.layoutParams=FrameLayout.LayoutParams(w,h,Gravity.CENTER)
    }
    private fun seek(delta:Long) {
        player?.let { if(it.duration>0L && it.isCurrentMediaItemSeekable)
            it.seekTo(seekPosition(it.currentPosition,delta,it.duration)) }
    }
    private fun seekProgress(progress:Int) {
        player?.let { if(it.duration>0L && it.isCurrentMediaItemSeekable)
            it.seekTo(positionForProgress(progress,it.duration)) }
    }
    private fun formatTime(ms:Long):String {
        if(ms<0L) return "--:--"
        val seconds=ms/1000
        return if(seconds>=3600) String.format(Locale.ROOT,"%d:%02d:%02d",seconds/3600,seconds/60%60,seconds%60)
            else String.format(Locale.ROOT,"%d:%02d",seconds/60,seconds%60)
    }
    private fun refresh() {
        val p=player
        if(p==null) {
            timeline.isEnabled=false
            timeline.progress=0
            timeline.max=0
            rewind.isEnabled=false
            forward.isEnabled=false
            toggle.isEnabled=false
            toggle.text=label("Пуск","Play")
            clock.text="--:-- / --:--"
            return
        }
        val duration=p.duration
        val seekable=duration>0L && p.isCurrentMediaItemSeekable
        timeline.max=timelineMaximum(duration)
        timeline.isEnabled=seekable
        rewind.isEnabled=seekable
        forward.isEnabled=seekable
        toggle.isEnabled=true
        if(!timeline.isPressed) timeline.progress=progressForPosition(p.currentPosition,duration)
        clock.text=formatTime(p.currentPosition)+" / "+formatTime(duration)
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
        val wasLocal=localUri!=null
        release()
        if(id!=0L) host.exit(id,failed)
        else if(wasLocal && failed) showDocumentNotice(LocalNotice.PLAYBACK)
    }
    private fun releaseEngine() {
        playbackEpoch++
        timeline.removeCallbacks(tick)
        deck.keepScreenOn=false
        val previous=player
        player=null
        rendered=false
        previous?.release()
        refresh()
    }
    private fun release() {
        current=0
        localUri=null
        suspended=null
        aspect=16.0/9.0
        releaseEngine()
        back.isEnabled=false
        deck.visibility=View.GONE
        if(!dead) web.visibility=View.VISIBLE
        updatePicker()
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
        out.putBoolean("pickerOpen",pickerOpen)
        val document=localUri ?: validation.pending?.document
        if(document!=null) {
            // Saved instance state is private and short-lived; no persistent
            // URI permission is taken. The next Activity revalidates the grant.
            out.putString("localDocument",document.toString())
            out.putLong("localTime",player?.currentPosition ?: suspended ?: validation.pending?.position ?: 0L)
        } else (player?.currentPosition ?: suspended ?: restore)?.let { out.putLong("time",it) }
    }
    override fun onDestroy() {
        dead=true
        validation.cancel()
        pickerOpen=false
        host.close()
        release()
        if(web.parent!=null) {
            (web.parent as ViewGroup).removeView(web)
            web.destroy()
        }
        super.onDestroy()
    }
}
