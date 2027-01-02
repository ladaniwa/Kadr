package app.ladaniwa.kadr

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.SystemClock
import android.os.Looper
import android.view.SurfaceView
import androidx.lifecycle.*
import java.util.concurrent.Executors
import androidx.media3.common.*
import androidx.media3.common.text.CueGroup
import androidx.media3.ui.SubtitleView
import java.util.concurrent.atomic.AtomicLong
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.ContentDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ProgressiveMediaSource

internal class PlaybackViewModel(val state:PlaybackState,app:Context):ViewModel() {
    val library=LibraryManager(app.applicationContext)
    // Serialized across Activity and model lifetimes. Worker jobs use the
    // application context and an immutable preference name only.
    private companion object {
        val io=Executors.newSingleThreadExecutor()
    }
    private val main=Handler(Looper.getMainLooper())
    // A slow provider gets one validation job across configuration changes.
    // Results are delivered only to a started owner. A new process must probe again.
    private val verdict=MutableLiveData<Boolean?>()
    val documentResult:LiveData<Boolean?> get()=verdict
    val validation=DocumentValidation<Uri>({ task -> main.post(task) }) { _,_,accepted ->
        library.confirm(state,accepted) { verdict.value=it }
    }
    // Never persisted, and carries no permission to resume automatically.
    var retry:RemoteTarget?=null
    var lastStats:RemotePlaybackStats?=null
    fun consumeDocumentResult() { verdict.value=null }
    fun cancelValidation() {
        library.cancelOpen()
        validation.cancel()
        consumeDocumentResult()
    }

    // Share the ordered preference worker across rotations and successive Activity owners.
    private var themeRevision=0L
    private val appearance=MutableLiveData<ThemePreference>()
    val theme:LiveData<ThemePreference> get()=appearance
    private val appearanceFailed=MutableLiveData<Boolean>()
    val themeSaveFailed:LiveData<Boolean> get()=appearanceFailed
    init {
        val context=app.applicationContext
        io.execute {
            val stored=ThemePreferenceStore.read(context)
            main.post { if(themeRevision==0L) appearance.value=stored }
        }
    }
    fun selectTheme(app:Context,value:ThemePreference) {
        val version=++themeRevision
        appearance.value=value
        appearanceFailed.value=false
        io.execute {
            if(!ThemePreferenceStore.save(app,value))
                main.post { if(version==themeRevision) appearanceFailed.value=true }
        }
    }
    fun acknowledgeThemeFailure() { appearanceFailed.value=false }

    private var loaded=false
    private var revision=0L
    private val selected=MutableLiveData<LanguagePreference>()
    val language:LiveData<LanguagePreference> get()=selected
    private val failed=MutableLiveData<Boolean>()
    val saveFailed:LiveData<Boolean> get()=failed

    fun loadLanguage(app:Context,legacyName:String) {
        if(loaded) return
        loaded=true
        io.execute {
            val legacy=try {
                app.getSharedPreferences(legacyName,Context.MODE_PRIVATE).all["ru"] as? Boolean
            } catch(_:RuntimeException) { null }
            val result=try {
                SafePreferencesStore(app.noBackupFilesDir).read(legacy)
            } catch(_:RuntimeException) { LanguagePreference.SYSTEM }
            main.post { if(revision==0L) selected.value=result }
        }
    }

    fun selectLanguage(app:Context,preference:LanguagePreference) {
        val version=++revision
        selected.value=preference
        failed.value=false
        io.execute {
            val saved=try {
                SafePreferencesStore(app.noBackupFilesDir).save(preference)
            } catch(_:RuntimeException) { false }
            if(!saved) main.post { if(version==revision) failed.value=true }
        }
    }
    fun acknowledgeFailure() { failed.value=false }
    override fun onCleared() {
        retry=null
        revision++
        cancelValidation()
        library.close()
        state.clear()
    }

    class Factory(saved:Bundle?,private val app:Context):ViewModelProvider.Factory {
        private val snapshot=PlaybackSnapshot(
            null,saved?.getLong("localTime") ?: 0L,
            saved?.getLong("time")?.takeIf { saved.containsKey("time") },
            saved?.getBoolean("pickerOpen") ?: false,
            saved?.getString("libraryId")?.takeIf { it.length==36 }
        )
        override fun <T:ViewModel> create(modelClass:Class<T>):T {
            require(modelClass==PlaybackViewModel::class.java)
            return modelClass.cast(PlaybackViewModel(PlaybackState(snapshot),app))!!
        }
    }
}

// Activity-scoped. The retained model has no reference back to this controller.
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
internal class PlaybackController(
    private val state:PlaybackState,
    private val host:Host,
    private val video:SurfaceView,
    private val subtitles:SubtitleView,
    private val platform:NativePlayerPlatform,
    private val library:LibraryManager,
    private val changed:()->Unit,
    private val actualPip:()->Boolean,
    private val remoteEnded:(RemoteTarget,RemoteEnd,RemotePlaybackStats?)->Unit,
    private val localError:()->Unit
):DefaultLifecycleObserver {
    private val context=video.context.applicationContext
    private val handler=Handler(Looper.getMainLooper())
    private var progress:LibraryProgress?=null
    private var transport:KadrRemoteSession?=null
    private var permit:RemoteLease?=null
    private var metrics:RemotePlaybackMetrics?=null
    private fun now()=SystemClock.elapsedRealtime()
    fun onlineStats()=metrics?.snapshot(now(),transport?.bytesRead ?: 0L)

    fun openRemote(target:RemoteTarget,lease:RemoteLease):Boolean {
        if(closed || !inForeground || !visible || host.owner!=0L || state.active ||
            state.restoring || player!=null || !state.browserReserved || !lease.claim(target)) return false
        state.beginRemote(target)
        permit=lease
        metrics=RemotePlaybackMetrics(now())
        attach(autoplay=true)
        changed()
        return true
    }

    fun stopRemote(reason:RemoteEnd) {
        val target=state.remote ?: return
        permit?.close()
        checkpoint()
        if(reason==RemoteEnd.CLOSED && player?.playbackState==Player.STATE_ENDED) target.position=0L
        val stats=metrics?.finish(now(),transport?.bytesRead ?: 0L)
        state.clear()
        releaseEngine()
        aspect=16.0/9.0
        remoteEnded(target,reason,stats)
        changed()
    }

    // Explicit PiP entry and expansion have a short visible transition. A failed
    // request must not leave a paused buffering transport behind the Activity.
    private val checkVisible=Runnable {
        if(!inForeground && !actualPip())
            stopRemote(RemoteEnd.BACKGROUND)
    }
    fun pipChanged(inPip:Boolean) {
        handler.removeCallbacks(checkVisible)
        if(!inPip && !inForeground && state.remote!=null)
            handler.postDelayed(checkVisible,PlayerWindowPolicy.ENTRY_TIMEOUT_MS)
    }
    private companion object { val sessions=AtomicLong() }
    var sessionId=0L
        private set
    fun owns(session:Long)=session!=0L && session==sessionId && visible && !closed &&
        player!=null && state.canAttach(host.owner)
    private var playbackEpoch=0L
    private var callbacks:Player.Listener?=null
    private var visible=false
    private var closed=false
    var inForeground=false
        private set
    var player:ExoPlayer?=null
        private set
    var rendered=false
        private set
    var aspect=16.0/9.0
        private set

    fun effect(op:String,id:Long) {
        if(closed || state.remote!=null) return
        when(op) {
            "stream" -> {
                releaseEngine()
                val autoplay=state.stream(id)
                attach(autoplay)
                changed()
            }
            "stop","clear" -> if(!state.exclusive) reset()
            "pauseUsage" -> player?.let {
                state.pauseUsage(id,it.playWhenReady && it.playbackState!=Player.STATE_ENDED)
                it.pause()
            }
            "resumeUsage" -> if(inForeground && state.resumeUsage(id)) player?.play()
        }
    }

    fun openLocal() {
        if(closed || host.owner!=0L) return
        state.acceptDocument()
        attach()
        changed()
    }

    fun toggle() {
        if(closed) return
        state.interrupt()
        player?.let {
            if(it.playWhenReady && it.playbackState!=Player.STATE_ENDED) it.pause()
            else if(inForeground) {
                if(it.playbackState==Player.STATE_ENDED) it.seekTo(0)
                it.play()
            }
        }
    }

    fun seek(delta:Long) {
        val p=player ?: return
        PlayerControlPolicy.seekTarget(p.currentPosition,p.duration,delta)?.let(::seekAbsolute)
    }

    fun seekAbsolute(position:Long) {
        val p=player ?: return
        if(p.duration>0L && p.isCurrentMediaItemSeekable) {
            progress?.seek()
            p.seekTo(position.coerceIn(0L,p.duration))
            checkpoint()
        }
    }

    private fun attach(autoplay:Boolean=false) {
        if(closed || !visible || player!=null || !state.canAttach(host.owner)) return
        val id=state.owner
        val online=state.remote
        val local=state.snapshot.document?.let(Uri::parse)
        val saved=state.position
        progress=state.snapshot.libraryId?.let { LibraryProgress(saved) }
        val epoch=++playbackEpoch
        try {
            val builder=NativePlayerPlatform.configure(ExoPlayer.Builder(context))
            if(online!=null) builder.setLoadControl(KadrRemoteSession.loadControl())
            val p=builder.build()
            player=p
            val listener=object:Player.Listener {
                private fun current()=player===p && playbackEpoch==epoch && state.owner==id && owns(sessionId)
                override fun onRenderedFirstFrame() {
                    if(current()) {
                        rendered=true
                        metrics?.firstFrame(now())
                    }
                }
                override fun onCues(cueGroup:CueGroup) {
                    if(current()) subtitles.setCues(cueGroup.cues)
                }
                override fun onPositionDiscontinuity(oldPosition:Player.PositionInfo,
                    newPosition:Player.PositionInfo,reason:Int) {
                    // Includes user seeks coming from the active MediaSession.
                    if(current() && rendered && reason==Player.DISCONTINUITY_REASON_SEEK) {
                        metrics?.userSeeking(now())
                        progress?.seek()
                        checkpoint()
                    }
                }
                override fun onVideoSizeChanged(size:VideoSize) {
                    if(current()) {
                        aspect=videoAspect(size.width,size.height,size.pixelWidthHeightRatio)
                        changed()
                    }
                }
                override fun onPlaybackSuppressionReasonChanged(reason:Int) {
                    // Media3 retains play intent while audio focus is transiently
                    // lost and would resume on gain. Clear it for this owner only,
                    // before a later gain callback can restart playback.
                    // Leave focus acquisition, permanent loss and ducking to Media3.
                    if(current() &&
                        reason==Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS) {
                        state.interrupt()
                        p.pause()
                    }
                }
                override fun onPlayWhenReadyChanged(playWhenReady:Boolean,reason:Int) {
                    if(current() && (reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS ||
                        reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY))
                        state.interrupt()
                }
                override fun onEvents(source:Player,events:Player.Events) {
                    if(!current()) return
                    metrics?.observe(now(),p.playWhenReady,p.isPlaying,
                        p.playbackState==Player.STATE_BUFFERING)
                    if(events.contains(Player.EVENT_PLAY_WHEN_READY_CHANGED) && !p.playWhenReady ||
                        p.playbackState==Player.STATE_ENDED) checkpoint()
                    changed()
                }
                override fun onPlayerError(error:PlaybackException) {
                    handler.post { if(current()) {
                        if(state.remote!=null) {
                            val terminal=KadrRemoteFailure.terminal(error)?.message
                            val connection=error.errorCode in setOf(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT, PlaybackException.ERROR_CODE_IO_UNSPECIFIED)
                            stopRemote(remoteFailureReason(terminal,connection))
                        } else closePlayer(true)
                    } }
                }
            }
            callbacks=listener
            p.addListener(listener)
            p.setVideoSurfaceView(video)
            if(online!=null) {
                val lease=checkNotNull(permit)
                val origins=checkNotNull(lease.approvedOrigins(online))
                val session=KadrRemoteSession(context,online.page,online.media,online.mimeHint,origins,
                    { lease.allows(true,false) },lease::meteredAllowed)
                transport=session
                p.setMediaSource(session.mediaSource(),saved)
            } else if(local!=null) {
                // Progressive extractor plus ContentDataSource prevents
                // local documents from turning into arbitrary URL requests.
                val source=ProgressiveMediaSource.Factory { ContentDataSource(context) }
                    .createMediaSource(MediaItem.fromUri(local))
                p.setMediaSource(source,saved)
            } else {
                p.setMediaItem(MediaItem.fromUri(Uri.parse("android.resource://${context.packageName}/${R.raw.dusk}")),saved)
            }
            sessionId=sessions.incrementAndGet()
            platform.bind(p,video) { if(player===p && playbackEpoch==epoch) state.interrupt() }
            p.playWhenReady=inForeground && autoplay && local==null
            p.prepare()
            changed()
        } catch(_:RuntimeException) {
            val failed=player
            handler.post { if(playbackEpoch==epoch && state.owner==id && player===failed && visible) closePlayer(true) }
        }
    }

    fun closePlayer(failed:Boolean=false) {
        if(closed || !state.active) return
        if(state.remote!=null) {
            stopRemote(if(failed) RemoteEnd.FAILED else RemoteEnd.CLOSED)
            return
        }
        val id=state.owner
        if(!failed) checkpoint()
        else if(!rendered) state.snapshot.libraryId?.let(library::decoderFailed)
        reset()
        if(id!=0L) host.exit(id,failed)
        else if(failed) localError()
    }

    private fun releaseEngine() {
        playbackEpoch++
        handler.removeCallbacksAndMessages(null)
        val previous=player
        sessionId=0L
        permit?.close()
        permit=null
        transport?.close()
        transport=null
        metrics=null
        player=null
        subtitles.setCues(emptyList())
        progress=null
        rendered=false
        if(previous!=null) {
            callbacks?.let { previous.removeListener(it) }
            callbacks=null
            platform.unbind()
            previous.clearVideoSurfaceView(video)
            previous.release()
        }
    }
    private fun reset() {
        state.clear()
        releaseEngine()
        aspect=16.0/9.0
        changed()
    }

    override fun onStart(owner:LifecycleOwner) {
        if(closed) return
        platform.onStart()
        visible=true
        attach()
    }
    override fun onResume(owner:LifecycleOwner) {
        if(closed) return
        handler.removeCallbacks(checkVisible)
        platform.onResume()
        inForeground=true
        changed()
    }
    override fun onPause(owner:LifecycleOwner) {
        inForeground=false
        if(closed) return
        if(!platform.onPause()) {
            state.interrupt()
            player?.pause()
            stopRemote(RemoteEnd.BACKGROUND)
        } else if(state.remote!=null) {
            handler.postDelayed(checkVisible,PlayerWindowPolicy.ENTRY_TIMEOUT_MS)
        }
        checkpoint()
        changed()
    }
    override fun onStop(owner:LifecycleOwner) {
        visible=false
        if(closed) return
        state.interrupt()
        player?.pause()
        checkpoint()
        platform.onStop()
        if(state.remote!=null) stopRemote(RemoteEnd.BACKGROUND) else releaseEngine()
        if(state.snapshot.libraryId!=null) state.detach()
        changed()
    }
    fun checkpoint(force:Boolean=true) {
        val p=player ?: return
        val position=p.currentPosition
        if(state.remote!=null) {
            if(position>0L || rendered) state.checkpoint(position)
            return
        }
        val id=state.snapshot.libraryId
        if(id==null) {
            if(force) state.checkpoint(position)
            return
        }
        val uri=state.snapshot.document ?: return
        if(!state.validated || p.playerError!=null || p.playbackState==Player.STATE_IDLE) return
        if(progress?.record(position,p.duration,rendered,p.isPlaying,force,
                android.os.SystemClock.elapsedRealtime())!=true) return
        state.checkpoint(position)
        library.checkpoint(id,uri,position,p.duration,force)
    }
    fun dispose(discard:Boolean) {
        if(closed) return
        closed=true
        checkpoint()
        releaseEngine()
        if(discard) state.clear() else state.detach()
    }
    override fun onDestroy(owner:LifecycleOwner) = dispose(false)
}
