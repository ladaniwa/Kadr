package app.ladaniwa.kadr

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
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.ViewCompat
import androidx.lifecycle.ViewModelProvider
import androidx.media3.common.Player
import com.google.android.material.button.MaterialButton
import java.util.Locale

class MainActivity : ComponentActivity() {
    internal lateinit var web:WebView
    private lateinit var state:PlaybackState
    private lateinit var panel:PanelHost
    private lateinit var playback:PlaybackController
    internal val player get()=playback.player
    internal val rendered get()=playback.rendered
    internal lateinit var toggle:MaterialButton
    internal lateinit var closeButton:MaterialButton
    internal lateinit var forward:MaterialButton
    private val host get()=panel.host
    internal lateinit var deck:LinearLayout
    private lateinit var video:SurfaceView
    internal lateinit var timeline:SeekBar
    private lateinit var clock:TextView
    internal lateinit var language:MaterialButton
    internal lateinit var banner:TextView
    private lateinit var rewind:MaterialButton
    private var ru=false
    private val started get()=panel.started
    private lateinit var screen:PlaybackState.Screen
    private val attached get()=!isDestroyed && state.ownsScreen(screen)
    private val dead get()=!attached || panel.dead
    private var failure:Failure?=null
    internal lateinit var restart:MaterialButton
    private var pickerOpen:Boolean
        get()=state.snapshot.pickerOpen
        set(value) { state.picker(value) }
    private lateinit var model:PlaybackViewModel
    private val validation get()=model.validation
    private enum class LocalNotice { UNAVAILABLE, INVALID, PLAYBACK, BUSY }
    private var localNotice:LocalNotice?=null
    internal lateinit var openDocument:MaterialButton
    internal lateinit var documentNotice:TextView
    private val documentPicker=registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if(!dead && pickerOpen) {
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
        override fun handleOnBackPressed() { if(!dead) playback.closePlayer() }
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
        model=ViewModelProvider(this,PlaybackViewModel.Factory(state))[PlaybackViewModel::class.java]
        this.state=model.state
        screen=this.state.bindScreen()
        val systemRu=Locale.getDefault().language=="ru"
        ru=model.language.value?.isRussian(systemRu) ?: systemRu
        model.loadLanguage(applicationContext,localClassName)
        // A stale saved selection cannot overwrite a live retained decision.
        if(state?.containsKey("localDocument")==true && this.state.snapshot.document==null)
            localNotice=LocalNotice.INVALID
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
                if(attached) model.selectLanguage(applicationContext,!ru)
            }
        }
        header.addView(language,dp(60),-2)
        root.addView(header,-1,-2)
        openDocument=button().apply {
            isEnabled=false
            setOnClickListener {
                if(dead) return@setOnClickListener
                if(validation.pending!=null) cancelDocumentValidation() else chooseDocument()
            }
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
            setOnClickListener { if(attached && panel.dead && isEnabled) { isEnabled=false; recreate() } }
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
            addOnLayoutChangeListener { _,_,_,_,_,_,_,_,_ -> if(attached) fit() }
        }
        deck.addView(viewport,LinearLayout.LayoutParams(-1,0,1f))
        val progress=line()
        timeline=SeekBar(this).apply {
            max=0
            isEnabled=false
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar:SeekBar) {}
                override fun onStopTrackingTouch(bar:SeekBar) { if(!dead) playback.seekProgress(bar.progress) }
                override fun onProgressChanged(bar:SeekBar,n:Int,user:Boolean) {
                    if(user && !dead && !bar.isPressed) playback.seekProgress(n)
                }
            })
        }
        clock=TextView(this)
        progress.addView(timeline,LinearLayout.LayoutParams(0,dp(48),1f))
        progress.addView(clock)
        deck.addView(progress)
        rewind=button().apply { setOnClickListener { if(!dead) playback.seek(-10000) } }
        forward=button().apply { setOnClickListener { if(!dead) playback.seek(10000) } }
        toggle=button().apply { setOnClickListener { if(!dead) playback.toggle() } }
        closeButton=button().apply { setOnClickListener { if(!dead) playback.closePlayer() } }
        val actions=line()
        for(b in listOf(rewind,toggle,forward,closeButton)) {
            actions.addView(b,weight(if(b===toggle) 1.7f else 1f).apply { setMargins(dp(2),0,dp(2),0) })
        }
        deck.addView(actions)
        root.addView(deck,LinearLayout.LayoutParams(-1,0,1f))
        setContentView(root)
        onBackPressedDispatcher.addCallback(this,back)
        panel=PanelHost(web,{ attached && this.state.restoring },::labels,::updatePicker,::unavailable) { op,id ->
            if(!dead) playback.effect(op,id)
        }
        playback=PlaybackController(this.state,host,video,::renderPlayback) {
            showDocumentNotice(LocalNotice.PLAYBACK)
        }
        lifecycle.addObserver(playback)
        model.documentResult.observe(this) { accepted ->
            if(accepted!=null && !dead) {
                model.consumeDocumentResult()
                // A completed probe can wait across rotation. Check the live
                // grant again before allowing the replacement screen to open it.
                val uri=this.state.snapshot.document?.let(Uri::parse)
                val readable=accepted && uri!=null && try {
                    applicationContext.checkUriPermission(uri,Process.myPid(),Process.myUid(),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION)==PackageManager.PERMISSION_GRANTED
                } catch(_:RuntimeException) { false }
                if(readable && !this.state.active && host.owner==0L) {
                    localNotice=null
                    playback.openLocal()
                } else rejectDocument(LocalNotice.INVALID)
            }
        }
        model.language.observe(this) {
            if(attached) {
                ru=it.isRussian(systemRu)
                labels()
            }
        }
        model.saveFailed.observe(this) {
            if(it && attached) {
                Toast.makeText(applicationContext,label("Язык не сохранён.","Language was not saved."),
                    Toast.LENGTH_SHORT).show()
                model.acknowledgeFailure()
            }
        }
        labels()
        panel.loadPanel()
        val saved=this.state.snapshot
        if(!dead && validation.pending==null && model.documentResult.value==null)
            saved.document?.let { validateDocument(Uri.parse(it),saved.localTime) }
    }

    private fun labels() {
        if(!attached) return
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

    private fun unavailable(reason:Failure) {
        if(!attached) return
        failure=reason
        model.cancelValidation()
        playback.dispose(true)
        renderPlayback()
        banner.visibility=View.VISIBLE
        restart.visibility=View.VISIBLE
        labels()
    }

    private fun updatePicker() {
        if(!attached) return
        val panelShown=deck.visibility!=View.VISIBLE && !dead
        val pending=pickerOpen || validation.pending!=null || model.documentResult.value!=null
        host.localExclusive=state.exclusive
        web.visibility=when {
            !panelShown -> View.GONE
            pending -> View.INVISIBLE
            else -> View.VISIBLE
        }
        openDocument.visibility=if(panelShown) View.VISIBLE else View.GONE
        openDocument.text=if(validation.pending!=null) label("Отмена","Cancel") else label("Открыть видео","Open video")
        openDocument.isEnabled=panelShown && if(validation.pending!=null) true else
            started && host.idleForLocal && !pending && !state.restoring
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
        if(dead || !openDocument.isEnabled || state.active || state.restoring || !host.idleForLocal) return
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
        if(dead || !state.cancelSelection(screen)) return
        model.cancelValidation()
        showDocumentNotice(null)
    }

    private fun validateDocument(uri:Uri,saved:Long?) {
        if(dead || validation.pending!=null || (started && host.owner!=0L) || state.active || state.restoring) return
        state.select(uri.toString(),saved ?: 0L)
        // Reject other URI kinds before consulting a provider. URI and MIME
        // are evaluated only within native code, on a background thread.
        if(uri.scheme!="content" || uri.authority.isNullOrBlank()) {
            rejectDocument(LocalNotice.INVALID)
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
        if(admitted) updatePicker() else rejectDocument(LocalNotice.BUSY)
    }

    private fun rejectDocument(notice:LocalNotice) {
        state.clear()
        showDocumentNotice(notice)
    }

    private fun renderPlayback() {
        if(!attached) return
        back.isEnabled=state.active
        deck.visibility=if(state.active) View.VISIBLE else View.GONE
        if(state.active) fit()
        updatePicker()
        syncPlayback()
    }

    private fun fit() {
        val v=video.parent as View
        val (w,h)=fittedVideo(v.width,v.height,playback.aspect)
        if(w>0 && h>0 && (video.layoutParams.width!=w || video.layoutParams.height!=h))
            video.layoutParams=FrameLayout.LayoutParams(w,h,Gravity.CENTER)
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
        if(!attached) return
        timeline.removeCallbacks(tick)
        refresh()
        deck.keepScreenOn=playback.inForeground && player?.isPlaying==true
        if(deck.keepScreenOn) timeline.postDelayed(tick,500)
    }
    override fun onSaveInstanceState(out:Bundle) {
        super.onSaveInstanceState(out)
        if(!attached) return
        playback.checkpoint()
        val saved=state.snapshot
        out.putBoolean("pickerOpen",saved.pickerOpen)
        saved.document?.let {
            out.putString("localDocument",it)
            out.putLong("localTime",saved.localTime)
        }
        saved.demoTime?.let { out.putLong("time",it) }
    }

    override fun onDestroy() {
        state.retireScreen(screen)
        timeline.removeCallbacks(tick)
        deck.keepScreenOn=false
        playback.dispose(!isChangingConfigurations)
        panel.destroy()
        super.onDestroy()
    }
}
