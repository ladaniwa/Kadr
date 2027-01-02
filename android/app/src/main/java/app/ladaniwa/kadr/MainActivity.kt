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
import androidx.core.view.ViewCompat
import androidx.lifecycle.ViewModelProvider
import androidx.media3.common.Player
import android.content.res.Configuration
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.media3.ui.SubtitleView
import app.ladaniwa.kadr.design.KadrTheme

@androidx.annotation.OptIn(markerClass=[androidx.media3.common.util.UnstableApi::class])
class MainActivity : ComponentActivity() {
    internal lateinit var web:WebView
    private lateinit var state:PlaybackState
    private lateinit var panel:PanelHost
    private lateinit var playback:PlaybackController
    private lateinit var site:RemoteHost
    private var latestOnlineStats by mutableStateOf<RemotePlaybackStats?>(null)
    private val navigation=PlayerNavigationWindow(this)
    private var browserSettings by mutableStateOf(false)
    // Activity memory only. Never save a remote address or grant in a Bundle.
    private var returnPage:KadrRemoteBrowser.SavedPage?=null
    private var homeColor:Int?=null
    internal val player get()=playback.player
    internal val rendered get()=playback.rendered
    private val host:Host get()=panel.host
    internal lateinit var deck:FrameLayout
    internal lateinit var video:SurfaceView
    internal lateinit var subtitles:SubtitleView
    private lateinit var subtitleSurface:PlayerSubtitleSurface
    internal lateinit var overlay:ComposeView
    private lateinit var platform:NativePlayerPlatform
    private var chrome by mutableStateOf<PlayerOverlayState?>(null)
    private var selector:KadrTrackSelector?=null
    private var session=0L
    private var crop=false
    private var locked=false
    internal lateinit var home:ComposeView
    private var section by mutableStateOf(HomeSection.Sources)
    private var ui by mutableStateOf(HomeUi())
    private var restarting=false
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
                (this@MainActivity).state.active -> playerBack()
                site.visible -> site.back()
                browserSettings -> returnToBrowser()
                (this@MainActivity).state.snapshot.libraryId!=null -> cancelOpen()
                else -> navigate(HomeSection.Sources)
            }
        }
    }
    private fun label(r:String,e:String)=if(ru) r else e
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        model=ViewModelProvider(this,PlaybackViewModel.Factory(savedInstanceState,applicationContext))[PlaybackViewModel::class.java]
        latestOnlineStats=model.lastStats
        this.state=model.state
        screen=this.state.bindScreen()
        section=HomeSection.entries.firstOrNull { it.name==savedInstanceState?.getString("section") } ?: HomeSection.Sources
        val systemRu=resources.configuration.locales[0].language=="ru"
        ru=model.language.value?.isRussian(systemRu) ?: systemRu
        model.loadLanguage(applicationContext,localClassName)
        // A stale saved selection cannot overwrite a live retained decision.
        if(savedInstanceState?.containsKey("localDocument")==true && this.state.snapshot.document==null)
            localNotice=LocalNotice.INVALID
        enableEdgeToEdge()
        val root=FrameLayout(this)
        home=ComposeView(this).apply {
            // API 26–29 dispatch insets to siblings only until one consumes them.
            consumeWindowInsets=false
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
        }
        root.addView(home,-1,-1)
        // Retain the origin-restricted transport, never its former product UI.
        web=WebView(this).apply {
            visibility=View.INVISIBLE
            isFocusable=false
            isFocusableInTouchMode=false
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        root.addView(web,0,0)
        platform=NativePlayerPlatform(this)
        deck=FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility=View.GONE
            addOnLayoutChangeListener { _,_,_,_,_,_,_,_,_ -> if(attached) fit() }
        }
        video=SurfaceView(this)
        subtitles=SubtitleView(this)
        overlay=ComposeView(this).apply {
            id=View.generateViewId()
            consumeWindowInsets=false
            visibility=View.GONE
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
        }
        deck.addView(video,FrameLayout.LayoutParams(1,1,Gravity.CENTER))
        deck.addView(subtitles,FrameLayout.LayoutParams(1,1,Gravity.TOP or Gravity.LEFT))
        subtitleSurface=PlayerSubtitleSurface(deck,subtitles)
        deck.addView(overlay,-1,-1)
        root.addView(deck,-1,-1)
        setContentView(root)
        onBackPressedDispatcher.addCallback(this,back)
        panel=PanelHost(web,{ attached && this.state.restoring },::labels,::updatePicker,::unavailable,
            { if(!dead) showDocumentNotice(LocalNotice.DEMO) }) { op,id ->
            if(!dead) playback.effect(op,id)
        }
        playback=PlaybackController(this.state,host,video,subtitles,platform,library,::renderPlayback,
            { isInPictureInPictureMode },{ target,reason,stats -> site.ended(target,reason,stats) }) {
            showDocumentNotice(LocalNotice.PLAYBACK)
        }
        site=RemoteHost(this,root,model,playback,{ !dead && section==HomeSection.Sources },{ ru },::renderPlayback,::browserPreferences)
        lifecycle.addObserver(playback)
        overlay.setContent {
            chrome?.let { view ->
                val token=view.sessionId
                val actions=remember(token) { actionsFor(token) }
                KadrTheme(darkTheme=true) {
                    KadrPlayerOverlay(view,actions,onSubtitleChrome={ bounds ->
                        if(attached && token==session && !isInPictureInPictureMode) subtitleSurface.chrome(bounds)
                    }) { plane,tap,enabled ->
                        key(view.sessionId) {
                            KadrPlayerGestures(plane,enabled,tap,actions.onSkip,actions.onFit,
                                { if(accepts(token)) platform.brightnessFraction() else -1f },
                                { if(accepts(token)) mediaVolume() ?: -1f else -1f },
                                actions.onBrightness,actions.onVolume,
                                { if(accepts(token)) feedback(it) },view.russian)
                        }
                    }
                }
            }
        }
        home.setContent {
            val resumeSite:(()->Unit)?=if(browserSettings) ::returnToBrowser else null
            androidx.compose.runtime.CompositionLocalProvider(LocalBrowserReturn provides resumeSite) {
                KadrHome(ui,section,::navigate,::playDemo,::pickOrCancel,
                    ::playFile,::favorite,::rename,::remove,::selectLanguage,::restartPanel,::openSiteBrowser,
                    latestOnlineStats,::selectTheme) {
                    if(attached && homeColor!=it) {
                        homeColor=it
                        root.setBackgroundColor(it)
                        if(home.visibility==View.VISIBLE && !isInPictureInPictureMode) navigation.homeBarContrast(it)
                    }
                }
            }
        }
        library.changes.observe(this) { if(attached) renderPlayback() }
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
        model.theme.observe(this) { if(attached) updatePicker() }
        model.themeSaveFailed.observe(this) {
            if(it && attached) {
                Toast.makeText(applicationContext,label("Не удалось сохранить тему.","Theme could not be saved."),
                    Toast.LENGTH_SHORT).show()
                model.acknowledgeThemeFailure()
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

    override fun onPostResume() {
        super.onPostResume()
        if(!dead) site.resume()
    }

    override fun onPause() {
        site.pause()
        super.onPause()
    }

    override fun onStop() {
        if(attached && state.snapshot.libraryId!=null) model.cancelValidation()
        super.onStop()
    }

    private fun labels() {
        if(!attached) return
        platform.setLanguage(ru)
        renderPlayback()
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
        browserSettings=false
        returnPage=null
        if(section==HomeSection.Settings) section=HomeSection.Sources
        model.cancelValidation()
        library.cancelImport()
        site.dispose()
        playback.dispose(true)
        renderPlayback()
        labels()
    }

    private fun openSiteBrowser(initialAddress:String?) {
        if(dead || section!=HomeSection.Sources || !playback.inForeground || !panel.canRequestDemo ||
            library.current.importing || validation.pending!=null || model.documentResult.value!=null) return
        site.open(initialAddress)
    }
    private fun browserPreferences(page:KadrRemoteBrowser.SavedPage?) {
        if(dead || state.active || site.visible) return
        returnPage=page
        browserSettings=true
        navigate(HomeSection.Settings)
    }
    private fun returnToBrowser() {
        if(dead || !browserSettings || section!=HomeSection.Settings || !playback.inForeground ||
            state.active || state.exclusive || state.restoring || site.visible) return
        val page=returnPage
        navigate(HomeSection.Sources)
        site.open(returnPage=page)
    }
    private fun navigate(target:HomeSection) {
        if(!attached || state.active || site.visible) return
        if(section!=target && state.snapshot.libraryId!=null) cancelOpen()
        if(section==HomeSection.Sources && target!=section) model.retry=null
        if(target!=HomeSection.Settings) {
            browserSettings=false
            returnPage=null
        }
        section=target
        updatePicker()
    }
    private fun selectTheme(theme:ThemePreference) {
        if(attached && section==HomeSection.Settings && !state.active && !site.visible)
            model.selectTheme(applicationContext,theme)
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
        back.isEnabled=site.visible || state.active || state.snapshot.libraryId!=null || section!=HomeSection.Sources
        val catalog=library.current
        if(!dead) host.localExclusive=state.exclusive || catalog.importing
        val validating=catalog.importing || validation.pending!=null ||
            (!state.active && state.snapshot.libraryId!=null)
        val available=!dead && !state.active && !state.restoring && !state.exclusive &&
            !validating && model.documentResult.value==null && panel.canRequestDemo
        val pick=(!dead && validating) || (available && !catalog.damaged && !catalog.loading)
        ui=HomeUi(ru,model.language.value ?: LanguagePreference.SYSTEM,available,pick,
            validating,noticeText(catalog,validating),failureText(),catalog,theme=model.theme.value ?: ThemePreference.SYSTEM)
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

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode:Boolean,newConfig:Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode,newConfig)
        if(!::playback.isInitialized || !attached) return
        platform.onPipModeChanged(isInPictureInPictureMode)
        playback.pipChanged(isInPictureInPictureMode)
        renderPlayback()
    }

    private fun accepts(token:Long,allowLocked:Boolean=false)=!dead && playback.inForeground &&
        !isInPictureInPictureMode && token==session && playback.owns(token) && (allowLocked || !locked)

    private fun toggleFullscreen() {
        navigation.toggle()
        chrome=chrome?.copy(fullscreen=navigation.explicitLandscape)
    }

    private fun playerBack() {
        if(locked) {
            locked=false
            chrome=chrome?.copy(locked=false)
        } else if(navigation.explicitLandscape) {
            navigation.restore()
            chrome=chrome?.copy(fullscreen=navigation.explicitLandscape)
        } else playback.closePlayer()
    }

    private fun actionsFor(token:Long)=PlayerOverlayActions(
        onBack={ if(accepts(token,true)) playerBack() },
        onTogglePlay={ if(accepts(token)) playback.toggle() },
        onSeekTo={ if(accepts(token)) playback.seekAbsolute(it) },
        onSkip={ if(accepts(token)) playback.seek(it) },
        onSpeed={ speed -> if(accepts(token)) player?.let { PlayerSpeed.set(it,speed) } },
        onFit={ if(accepts(token)) { crop=it; fit(); chrome=chrome?.copy(crop=it) } },
        onLock={ if(accepts(token,true)) { locked=it; chrome=chrome?.copy(locked=it) } },
        onFullscreen={ if(accepts(token)) toggleFullscreen() },
        onPip={ if(accepts(token) && platform.canEnterPip()) platform.enterPip() },
        onTrack={ choice -> if(accepts(token)) player?.let { selector?.select(it,choice) } },
        onBrightness={ if(accepts(token) && it.isFinite() && platform.setBrightness(it.coerceIn(.05f,1f)))
            chrome=chrome?.copy(brightness=platform.brightnessFraction())
        },
        onVolume={ if(accepts(token) && it.isFinite() && platform.canSetVolume) {
            platform.setVolume(it.coerceIn(0f,1f))
            chrome=chrome?.copy(volume=mediaVolume())
        } }
    )

    private fun mediaVolume()=if(platform.canSetVolume) platform.volumeFraction() else null

    private val clearFeedback=Runnable { chrome=chrome?.copy(feedback=null) }
    private fun feedback(value:String) {
        chrome=chrome?.copy(feedback=value)
        overlay.removeCallbacks(clearFeedback)
        overlay.postDelayed(clearFeedback,1100)
    }

    private fun renderPlayback() {
        if(!attached) return
        val token=playback.sessionId
        val p=player?.takeIf { !dead && playback.owns(token) }
        val active=p!=null
        val show=active && !isInPictureInPictureMode
        if(session!=token || !active) {
            overlay.removeCallbacks(clearFeedback)
            session=if(active) token else 0L
            subtitleSurface.reset()
            crop=false
            locked=false
            navigation.restore()
            selector?.close()
            selector=if(active) KadrTrackSelector(token,localQuality=state.snapshot.libraryId!=null,
                onlineHls=state.remote?.isHls==true)
                else null
            state.snapshot.document?.takeIf { active && state.snapshot.libraryId!=null }?.let {
                selector?.loadLocalNames(applicationContext,android.net.Uri.parse(it)) {
                    if(!dead && playback.owns(token)) renderPlayback()
                }
            }
            chrome=null
        }
        latestOnlineStats=playback.onlineStats() ?: model.lastStats
        val returning=home.visibility!=View.VISIBLE
        home.visibility=if(active || site.visible || isInPictureInPictureMode) View.GONE else View.VISIBLE
        deck.visibility=if(active) View.VISIBLE else View.GONE
        overlay.visibility=if(show) View.VISIBLE else View.GONE
        if(active) fit()
        if(!isInPictureInPictureMode) {
            platform.setImmersive(active)
            // The browser paints its themed surface behind system bars, independently of Home.
            // Reapply the visible surface after immersive restoration, not its previous snapshot.
            if(!active) (site.visibleSurfaceColor ?: homeColor)?.let(navigation::homeBarContrast)
        }
        if(returning && home.visibility==View.VISIBLE) ViewCompat.requestApplyInsets(home)
        updatePicker()
        if(show) {
            val local=state.snapshot.libraryId
            val title=if(state.remote!=null) label("Видео с сайта","Online video")
                else if(local==null) label("За горизонт","Beyond the horizon")
                else library.current.rows.firstOrNull { it.id==local }?.label(ru)
                    ?: label("Локальное видео","Local video")
            chrome=PlayerOverlayState(
                sessionId=token,title=title,russian=ru,playing=p.isPlaying,
                playWhenReady=p.playWhenReady && p.playbackState!=Player.STATE_ENDED,
                canPlay=p.isCommandAvailable(Player.COMMAND_PLAY_PAUSE),
                positionMs=p.currentPosition,durationMs=p.duration,
                seekable=p.duration>0 && p.isCurrentMediaItemSeekable,
                buffering=p.playbackState==Player.STATE_BUFFERING,
                speed=p.playbackParameters.speed,crop=crop,locked=locked,fullscreen=navigation.explicitLandscape,
                canSpeed=p.isCommandAvailable(Player.COMMAND_SET_SPEED_AND_PITCH),
                canPip=platform.canEnterPip(),tracks=checkNotNull(selector).snapshot(p,ru),
                feedback=chrome?.feedback,brightness=platform.brightnessFraction(),volume=mediaVolume())
        } else {
            overlay.removeCallbacks(clearFeedback)
            chrome=null
        }
        syncPlayback()
    }

    private fun fit() {
        val width=deck.width
        val height=deck.height
        if(width<=0 || height<=0) return
        val ratio=playback.aspect
        val fit=fittedVideo(width,height,ratio)
        // Bound the surface even for a malformed pixel aspect ratio.
        val (w,h)=if(!crop) fit else {
            val cover=if(width.toDouble()/height<ratio)
                kotlin.math.ceil(height*ratio).toInt() to height
            else width to kotlin.math.ceil(width/ratio).toInt()
            cover.takeIf { maxOf(it.first,it.second)<=16384 } ?: fit
        }
        if(video.layoutParams.width!=w || video.layoutParams.height!=h)
            video.layoutParams=FrameLayout.LayoutParams(w,h,Gravity.CENTER)
        subtitleSurface.fit(w,h,overlay.visibility==View.VISIBLE)
    }

    private val tick=Runnable { syncPlayback() }
    private fun syncPlayback() {
        deck.removeCallbacks(tick)
        val p=player
        val playing=attached && p!=null && playback.owns(session) && p.isPlaying
        deck.keepScreenOn=playback.inForeground && playing
        if(playing) {
            chrome=chrome?.copy(positionMs=p.currentPosition)
            playback.checkpoint(force=false)
            deck.postDelayed(tick,500)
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
        navigation.restore()
        state.retireScreen(screen)
        selector?.close()
        subtitleSurface.dispose()
        site.dispose()
        deck.removeCallbacks(tick)
        overlay.removeCallbacks(clearFeedback)
        deck.keepScreenOn=false
        playback.dispose(!isChangingConfigurations)
        panel.destroy()
        super.onDestroy()
    }
}
