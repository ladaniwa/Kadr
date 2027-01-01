package app.ladaniwa.kadr

import android.app.Activity
import android.app.AlertDialog
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import android.widget.Toast

/** Activity-only. Browser callbacks never survive replacement and never own the player. */
internal class RemoteHost(
    private val activity:Activity,
    private val root:FrameLayout,
    private val model:PlaybackViewModel,
    private val playback:PlaybackController,
    private val valid:()->Boolean,
    private val russian:()->Boolean,
    private val changed:()->Unit
) {
    private val state get()=model.state
    private val cm=activity.applicationContext.getSystemService(ConnectivityManager::class.java)
    private val main=Handler(Looper.getMainLooper())
    private var observer:ConnectivityManager.NetworkCallback?=null
    private var browser:KadrRemoteBrowser?=null
    private var prompt:AlertDialog?=null
    private var foreground=false
    private var disposed=false
    @Volatile private var browserLease:RemoteLease?=null
    @Volatile private var generation=0L
    private var decoderLease:RemoteLease?=null
    private var lastViewing:RemoteTarget?=null
    private var waitingForNetwork=false
    val visible get()=browser!=null && state.remote==null
    private fun live()=!disposed && valid() && !activity.isFinishing && !activity.isDestroyed
    private fun text(ru:String,en:String)=if(russian()) ru else en
    private fun notice(ru:String,en:String) {
        if(live()) Toast.makeText(activity.applicationContext,text(ru,en),Toast.LENGTH_LONG).show()
    }

    // A missing capability or an ambiguous default route never implies free traffic.
    private fun costly():Boolean? {
        return try {
            val manager=cm ?: return null
            val current=manager.activeNetwork ?: return null
            val caps=manager.getNetworkCapabilities(current) ?: return null
            if(!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) ||
                manager.activeNetwork!=current) return null
            KadrRemoteNetworkPolicy.costly(caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR),
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),manager.isActiveNetworkMetered)
        } catch(_:RuntimeException) { null }
    }
    private fun allowed(lease:RemoteLease?):Boolean {
        lease ?: return false
        val cost=costly() ?: return false
        return lease.allows(true,cost)
    }

    private fun watch():Boolean {
        if(observer!=null) return true
        val manager=cm ?: return false
        val callback=object:ConnectivityManager.NetworkCallback() {
            // Re-read the active route outside the callback, never a stale old-network snapshot.
            private fun schedule() {
                main.post { if(observer===this && live()) recheck() }
            }
            override fun onAvailable(network:Network)=schedule()
            override fun onLost(network:Network)=schedule()
            override fun onCapabilitiesChanged(network:Network,caps:NetworkCapabilities)=schedule()
        }
        return try {
            manager.registerDefaultNetworkCallback(callback,main)
            observer=callback
            true
        } catch(_:RuntimeException) { false }
    }
    private fun unwatch() {
        val old=observer ?: return
        observer=null
        try { cm?.unregisterNetworkCallback(old) } catch(_:RuntimeException) {}
    }
    private fun recheck() {
        if(state.remote!=null) {
            if(!allowed(decoderLease)) playback.stopRemote(RemoteEnd.NETWORK)
        } else if(visible && foreground) {
            if(browserLease!=null && !allowed(browserLease)) pausePage(revoke=true)
            if(browserLease==null) authorize()
        }
    }

    fun open() {
        if(!live() || !foreground || browser!=null || state.active || state.exclusive || state.restoring) return
        state.reserveBrowser()
        val id=++generation
        val view=KadrRemoteBrowser(activity,russian(),
            { generation==id && allowed(browserLease) },
            { page,media ->
                if(id==generation && live() && foreground && visible && allowed(browserLease) &&
                    KadrRemoteUrls.candidate(page,media)!=null) {
                    val previous=model.retry ?: lastViewing
                    val target=if(previous!=null && previous.page==page && previous.media==media)
                        previous else RemoteTarget(page,media)
                    play(target,browserLease?.meteredAllowed()==true)
                }
            },
            { if(id==generation && live() && foreground && visible) closePage() })
        browser=view
        root.addView(view,-1,-1)
        view.requestApplyInsets()
        changed()
        authorize()
    }
    private fun pausePage(revoke:Boolean=false) {
        // Pause destroys the live WebView before releasing the still-valid grant,
        // retaining only the explicit in-memory return URL. Actual revoke forgets it.
        if(revoke) browser?.revokeBrowser() else browser?.pauseBrowser()
        browserLease?.close()
        browserLease=null
    }
    private fun authorize() {
        if(!live() || !foreground || !visible || prompt!=null) return
        val cost=costly()
        if(!watch()) {
            notice("Сеть недоступна. Проверьте подключение и откройте сайт снова.",
                "Network unavailable. Check your connection and reopen the site.")
            closePage(keepRetry=true)
            return
        }
        if(cost==null) {
            if(!waitingForNetwork) notice("Нет подключения. Позиция сохранится до восстановления сети.",
                "No connection. Your position remains available while the network recovers.")
            waitingForNetwork=true
            return
        }
        waitingForNetwork=false
        val retry=model.retry
        if(!cost && retry==null) { resumePage(false); return }
        val id=generation
        val dialog=AlertDialog.Builder(activity)
            .setTitle(if(cost) text("Мобильная или платная сеть","Mobile or metered network")
                else text("Продолжить просмотр?","Continue watching?"))
            .setMessage(if(cost) text("Разрешить трафик для сайта и одного просмотра? Возможна плата за передачу данных.",
                "Allow data for this site and one viewing? Data charges may apply.")
                else text("Позиция сохранена до закрытия сайта.","Your position is available until you close the site."))
            .setPositiveButton(if(retry!=null) text("Продолжить","Continue") else text("Разрешить","Allow")) { dlg,_ ->
                if(prompt===dlg && generation==id && live() && foreground && visible) {
                    prompt=null
                    if(retry!=null) play(retry,cost) else resumePage(cost)
                }
            }
            .setNegativeButton(text("Отмена","Cancel")) { dlg,_ ->
                if(prompt===dlg && generation==id && live()) {
                    prompt=null
                    if(cost) closePage() else { model.retry=null; resumePage(false) }
                }
            }.setOnCancelListener { if(prompt===it && generation==id && live()) closePage() }
            .create()
        prompt=dialog
        dialog.show()
    }
    private fun resumePage(metered:Boolean) {
        val lease=RemoteLease(metered)
        if(!allowed(lease)) {
            lease.close()
            val id=generation
            main.post { if(id==generation) authorize() }
            return
        }
        browserLease=lease
        browser?.visibility=View.VISIBLE
        browser?.resumeBrowser()
    }
    private fun play(target:RemoteTarget,metered:Boolean) {
        if(!foreground || !live() || !visible || state.active || !playback.inForeground) return
        val lease=RemoteLease(metered)
        pausePage()
        if(!allowed(lease)) {
            pausePage(revoke=true)
            lease.close()
            val id=generation
            main.post { if(id==generation) authorize() }
            return
        }
        browser?.visibility=View.GONE
        model.retry=null
        decoderLease=lease
        if(!playback.openRemote(target,lease)) {
            lease.close()
            decoderLease=null
            closePage()
        }
    }

    fun ended(target:RemoteTarget,reason:RemoteEnd,stats:RemotePlaybackStats?) {
        decoderLease?.close()
        decoderLease=null
        if(!live()) return
        model.lastStats=stats
        model.retry=if(reason==RemoteEnd.BACKGROUND || reason==RemoteEnd.NETWORK) target else null
        lastViewing=if(reason!=RemoteEnd.FAILED) target else null
        if(browser==null) return
        if(reason==RemoteEnd.NETWORK || reason==RemoteEnd.FAILED) browser?.revokeBrowser()
        state.reserveBrowser()
        browser?.visibility=View.VISIBLE
        if(reason==RemoteEnd.FAILED) notice("Не удалось открыть видео. Проверьте сеть и формат.",
            "Could not play the video. Check the connection and format.")
        if(reason==RemoteEnd.NETWORK) notice("Сеть изменилась. Передача остановлена.",
            "Network changed. Transfer stopped.")
        if(reason!=RemoteEnd.BACKGROUND && foreground) authorize()
    }
    fun back() {
        if(visible && live() && browser?.handleBack()!=true) closePage()
    }
    fun resume() {
        foreground=true
        if(live() && visible && browserLease==null) authorize()
    }
    fun pause() {
        foreground=false
        prompt?.dismiss()
        prompt=null
        pausePage()
        if(state.remote==null) unwatch()
    }
    private fun closePage(keepRetry:Boolean=false) {
        if(state.remote!=null) return
        disposePage()
        lastViewing=null
        waitingForNetwork=false
        if(!keepRetry) model.retry=null
        state.clear()
        changed()
    }
    private fun disposePage() {
        generation++
        prompt?.dismiss()
        prompt=null
        pausePage()
        unwatch()
        browser?.let { root.removeView(it); it.dispose() }
        browser=null
    }
    fun dispose() {
        disposed=true
        lastViewing=null
        waitingForNetwork=false
        decoderLease?.close()
        disposePage()
    }
}
