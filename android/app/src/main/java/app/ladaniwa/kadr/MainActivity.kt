package app.ladaniwa.kadr

import android.content.ActivityNotFoundException
import android.graphics.Color
import android.os.Bundle
import android.view.*
import android.widget.*
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.activity.enableEdgeToEdge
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
    private val host:Host get()=panel.host
    internal lateinit var deck:LinearLayout
    private lateinit var video:SurfaceView
    internal lateinit var timeline:SeekBar
    private lateinit var clock:TextView
    internal lateinit var home:ComposeView
    private var section by mutableStateOf(HomeSection.Library)
    private var ui by mutableStateOf(HomeUi())
    private var restarting=false
    private lateinit var rewind:MaterialButton
    private var ru=false
    private val started get()=panel.started
    private lateinit var screen:PlaybackState.Screen
    private val attached get()=!isDestroyed && state.ownsScreen(screen)
    private val dead get()=!attached || panel.dead
    private var failure:Failure?=null
    private var pickerOpen:Boolean
        get()=state.snapshot.pickerOpen
        set(value) { state.picker(value) }
    private lateinit var model:PlaybackViewModel
    private val validation get()=model.validation
    private val library get()=model.library
    private enum class LocalNotice { UNAVAILABLE, INVALID, PLAYBACK, DEMO }
    private var localNotice:LocalNotice?=null
    private val documentPicker=registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if(!dead && pickerOpen) {
            pickerOpen=false
            localNotice=null
            library.importPicked(result.resultCode,result.data)
            updatePicker()
        }
    }
    private val back=object:OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            if(!attached) return
            when {
                (this@MainActivity).state.active -> playback.closePlayer()
                (this@MainActivity).state.snapshot.libraryId!=null -> cancelOpen()
                else -> navigate(HomeSection.Library)
            }
        }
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

    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        model=ViewModelProvider(this,PlaybackViewModel.Factory(savedInstanceState,applicationContext))[PlaybackViewModel::class.java]
        this.state=model.state
        screen=this.state.bindScreen()
        section=HomeSection.entries.firstOrNull { it.name==savedInstanceState?.getString("section") } ?: HomeSection.Library
        val systemRu=resources.configuration.locales[0].language=="ru"
        ru=model.language.value?.isRussian(systemRu) ?: systemRu
        model.loadLanguage(applicationContext,localClassName)
        // A stale saved selection cannot overwrite a live retained decision.
        if(savedInstanceState?.containsKey("localDocument")==true && this.state.snapshot.document==null)
            localNotice=LocalNotice.INVALID
        enableEdgeToEdge()
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view,insets ->
            val p=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(p.left,p.top,p.right,p.bottom)
            insets
        }
        home=ComposeView(this).apply {
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
        }
        root.addView(home,LinearLayout.LayoutParams(-1,0,1f))
        // Retain the origin-restricted transport, never its former product UI.
        web=WebView(this).apply {
            visibility=View.INVISIBLE
            isFocusable=false
            isFocusableInTouchMode=false
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        root.addView(web,0,0)
        deck=LinearLayout(this).apply {
            setBackgroundColor(Color.rgb(16,18,29))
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
        panel=PanelHost(web,{ attached && this.state.restoring },::labels,::updatePicker,::unavailable,
            { if(!dead) showDocumentNotice(LocalNotice.DEMO) }) { op,id ->
            if(!dead) playback.effect(op,id)
        }
        playback=PlaybackController(this.state,host,video,library,::renderPlayback) {
            showDocumentNotice(LocalNotice.PLAYBACK)
        }
        lifecycle.addObserver(playback)
        home.setContent {
            KadrHome(ui,section,::navigate,::playDemo,::pickOrCancel,
                ::playFile,::favorite,::rename,::remove,::selectLanguage,::restartPanel) {
                if(attached) root.setBackgroundColor(it)
            }
        }
        library.changes.observe(this) { if(attached) updatePicker() }
        model.documentResult.observe(this) { accepted ->
            if(accepted!=null && !dead) {
                model.consumeDocumentResult()
                if(accepted && this.state.snapshot.libraryId!=null && !this.state.active && host.owner==0L) {
                    localNotice=null
                    playback.openLocal()
                } else {
                    this.state.clear()
                    if(library.current.issue==null) showDocumentNotice(LocalNotice.INVALID)
                    else updatePicker()
                }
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
    }

    override fun onStart() {
        super.onStart()
        if(dead) return
        val saved=state.snapshot
        if(!state.active && saved.libraryId!=null) {
            library.resolve(saved.libraryId,saved.localTime,state,validation)
            updatePicker()
        }
    }

    override fun onResume() {
        super.onResume()
        if(!dead) library.refresh()
    }

    override fun onStop() {
        if(attached && state.snapshot.libraryId!=null) model.cancelValidation()
        super.onStop()
    }

    private fun labels() {
        if(!attached) return
        closeButton.text=label("Назад","Back")
        rewind.text="−10"
        forward.text="+10"
        rewind.contentDescription=label("Назад на 10 секунд","Back 10 seconds")
        forward.contentDescription=label("Вперёд на 10 секунд","Forward 10 seconds")
        timeline.contentDescription=label("Позиция","Position")
        refresh()
        updatePicker()
        if(started && !dead) web.evaluateJavascript("language('"+(if(ru) "ru" else "en")+"')",null)
    }

    private fun failureText()=when(failure) {
        Failure.FEATURE -> label("Обновите Android System WebView и перезапустите Kadr.",
            "Update Android System WebView and restart Kadr.")
        Failure.LOAD -> label("Не удалось загрузить панель.","Could not load the panel.")
        Failure.RENDERER -> label("Процесс панели завершился.","The panel process stopped.")
        Failure.BRIDGE -> label("Ошибка связи с панелью.","Panel communication failed.")
        null -> null
    }

    private fun unavailable(reason:Failure) {
        if(!attached) return
        failure=reason
        if(section==HomeSection.Settings) section=HomeSection.Library
        model.cancelValidation()
        library.cancelImport()
        playback.dispose(true)
        renderPlayback()
        labels()
    }

    private fun navigate(target:HomeSection) {
        if(!attached || state.active) return
        if(section!=target && state.snapshot.libraryId!=null) cancelOpen()
        section=target
        updatePicker()
    }
    private fun selectLanguage(language:LanguagePreference) {
        if(attached && section==HomeSection.Settings && !state.active)
            model.selectLanguage(applicationContext,language)
    }
    private fun restartPanel() {
        if(!attached || !panel.dead || restarting) return
        restarting=true
        recreate()
    }
    private fun playDemo() {
        if(dead || section!=HomeSection.Library || !ui.canPlayDemo || !panel.canRequestDemo ||
            state.active || state.restoring || state.exclusive) return
        localNotice=null
        library.clearNotice()
        panel.requestDemo()
    }
    private fun pickOrCancel() {
        if(dead || state.active || !ui.canPick ||
            (section!=HomeSection.Library && section!=HomeSection.Sources)) return
        when {
            library.current.importing -> library.cancelImport()
            validation.pending!=null || state.snapshot.libraryId!=null -> cancelOpen()
            else -> chooseDocument()
        }
    }

    private fun cancelOpen() {
        model.cancelValidation()
        state.clear()
        showDocumentNotice(null)
    }

    private fun canEdit(id:String):Boolean {
        if(dead || section!=HomeSection.Library || state.active || state.exclusive || state.restoring) return false
        val catalog=library.current
        return !catalog.damaged && !catalog.loading && !catalog.importing && catalog.rows.any { it.id==id }
    }
    private fun favorite(id:String,value:Boolean) {
        if(canEdit(id)) library.favorite(id,value)
    }
    private fun rename(id:String,title:String) {
        if(canEdit(id)) library.rename(id,title)
    }
    private fun remove(id:String) {
        if(canEdit(id)) library.remove(id)
    }
    private fun playFile(id:String) {
        if(!canEdit(id) || !panel.canRequestDemo ||
            library.current.rows.none { it.id==id && it.availability==LibraryAvailability.AVAILABLE }) return
        localNotice=null
        library.resolve(id,null,state,validation)
        updatePicker()
    }

    private fun updatePicker() {
        if(!attached) return
        back.isEnabled=state.active || state.snapshot.libraryId!=null || section!=HomeSection.Library
        val catalog=library.current
        if(!dead) host.localExclusive=state.exclusive || catalog.importing
        val validating=catalog.importing || validation.pending!=null ||
            (!state.active && state.snapshot.libraryId!=null)
        val available=!dead && !state.active && !state.restoring && !state.exclusive &&
            !validating && model.documentResult.value==null && panel.canRequestDemo
        val pick=(!dead && validating) || (available && !catalog.damaged && !catalog.loading)
        ui=HomeUi(ru,model.language.value ?: LanguagePreference.SYSTEM,available,pick,
            validating,noticeText(catalog,validating),failureText(),catalog)
    }

    private fun noticeText(catalog:Catalog,validating:Boolean):String? {
        if(validating) return label("Проверяем видео…","Checking video…")
        when(catalog.issue) {
            ImportIssue.ACCESS -> return label("Выберите доступный видеофайл.","Choose a readable video file.")
            ImportIssue.NOT_DURABLE -> return label("Источник не разрешает постоянный доступ. Выберите файл в другом месте.",
                "This provider does not allow lasting access. Choose a file from another location.")
            ImportIssue.MISSING -> return label("Файл не найден.","File not found.")
            ImportIssue.CORRUPT -> return label("Видео повреждено или не читается.","The video is damaged or unreadable.")
            ImportIssue.UNSUPPORTED -> return label("Формат видео не поддерживается.","Video format is not supported.")
            ImportIssue.BUSY -> return label("Проверка файла занята. Попробуйте ещё раз позже.","Document checks are busy. Try again shortly.")
            ImportIssue.NO_SPACE -> return label("Недостаточно места на устройстве.","Not enough storage space.")
            ImportIssue.IO -> return label("Не удалось выполнить операцию с медиатекой.","Library operation failed.")
            ImportIssue.CANCELLED,null -> Unit
        }
        return when(localNotice) {
            LocalNotice.DEMO -> label("Ошибка воспроизведения","Playback failed")
            LocalNotice.UNAVAILABLE -> label("Приложение «Файлы» недоступно.","The system file picker is unavailable.")
            LocalNotice.INVALID -> label("Выберите доступный видеофайл.","Choose a readable video file.")
            LocalNotice.PLAYBACK -> label("Не удалось открыть видео. Проверьте формат и доступ.","Could not open video. Check the format and access.")
            null -> when(catalog.duplicate) {
                true -> label("Видео уже в медиатеке.","Video is already in your library.")
                false -> label("Видео добавлено.","Video added.")
                null -> null
            }
        }
    }

    private fun showDocumentNotice(notice:LocalNotice?) {
        localNotice=notice
        updatePicker()
    }

    private fun chooseDocument() {
        if(dead || !panel.canRequestDemo || state.active || state.restoring || state.exclusive) return
        library.clearNotice()
        localNotice=null
        pickerOpen=true
        updatePicker()
        try { documentPicker.launch(LibraryDocumentImporter.pickerIntent()) }
        catch(_:ActivityNotFoundException) {
            pickerOpen=false
            showDocumentNotice(LocalNotice.UNAVAILABLE)
        } catch(_:SecurityException) {
            pickerOpen=false
            showDocumentNotice(LocalNotice.UNAVAILABLE)
        }
    }

    private fun renderPlayback() {
        if(!attached) return
        home.visibility=if(state.active) View.GONE else View.VISIBLE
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
        if(deck.keepScreenOn) {
            playback.checkpoint(force=false)
            timeline.postDelayed(tick,500)
        }
    }
    override fun onSaveInstanceState(outState:Bundle) {
        super.onSaveInstanceState(outState)
        if(!attached) return
        outState.putString("section",section.name)
        playback.checkpoint()
        val saved=state.snapshot
        outState.putBoolean("pickerOpen",saved.pickerOpen)
        saved.libraryId?.let {
            outState.putString("libraryId",it)
            outState.putLong("localTime",saved.localTime)
        }
        saved.demoTime?.let { outState.putLong("time",it) }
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
