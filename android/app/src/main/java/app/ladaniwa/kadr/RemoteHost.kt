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
    private val changed:()->Unit,
    private val showSettings:(KadrRemoteBrowser.SavedPage?)->Unit
) {
    private val state get()=model.state
    private val cm=activity.applicationContext.getSystemService(ConnectivityManager::class.java)
    private val main=Handler(Looper.getMainLooper())
    private var observer:ConnectivityManager.NetworkCallback?=null
    private var browser:KadrRemoteBrowser?=null
    private var prompt:AlertDialog?=null
    private var pendingOffer:RemoteLease.Offer?=null
    private var promptCost:Boolean?=null
    private var foreground=false
    private var disposed=false
    @Volatile private var browserLease:RemoteLease?=null
    @Volatile private var generation=0L
    private var decoderLease:RemoteLease?=null
    private var viewingMetered=false
    private var lastViewing:RemoteTarget?=null
    private var waitingForNetwork=false
    val visible get()=browser!=null && state.remote==null
    val visibleSurfaceColor:Int? get()=browser?.takeIf { visible }?.surfaceColor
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
            if(prompt!=null && promptCost!=costly()) {
                cancelPrompt()
                pausePage(revoke=true)
            }
            if(browserLease!=null && !allowed(browserLease)) pausePage(revoke=true)
            if(browserLease==null) authorize()
        }
    }

    fun open(initialAddress:String?=null,returnPage:KadrRemoteBrowser.SavedPage?=null) {
        if(!live() || !foreground || browser!=null || state.active || state.exclusive || state.restoring) return
        val address=initialAddress?.let {
            // A bookmark can only open an origin, never a raw history or media URL.
            val origin=KadrRemoteUrls.origin(it) ?: return
            if(it!=origin && it!="$origin/") return
            model.retry=null
            "$origin/"
        }
        state.reserveBrowser()
        val id=++generation
        val view=KadrRemoteBrowser(activity,russian(),
            { generation==id && allowed(browserLease) },
            { page,media,mimeHint ->
                if(id==generation && live() && foreground && visible && prompt==null && allowed(browserLease)) {
                    // Only the native confirmation button emits this exact page/media pair.
                    // Its document ticket was checked immediately before this synchronous call.
                    val target=RemoteTarget(page,media,mimeHint)
                    val previous=lastViewing
                    if(previous!=null && previous.page==page && previous.media==media && previous.mimeHint==mimeHint)
                        target.position=previous.position
                    val offer=RemoteLease.Offer.create(target)
                    val confirmed=KadrRemoteUrls.origin(media)
                    if(offer==null || confirmed==null) fallback()
                    else startViewing(offer,browserLease?.meteredAllowed()==true,confirmed)
                }
            },
            { if(id==generation && live() && foreground && visible) closePage() },address,model.theme.value ?: ThemePreference.SYSTEM,
            { settings(id) })
        if(returnPage!=null && address==null) view.offerReturn(returnPage)
        browser=view
        root.addView(view,-1,-1)
        view.requestApplyInsets()
        changed()
        authorize()
    }
    private fun settings(id:Long) {
        if(generation!=id || !foreground || !visible || !live() || prompt!=null || !state.browserReserved) return
        val page=browser?.suspendForSettings()
        closePage()
        showSettings(page)
    }
    private fun pausePage(revoke:Boolean=false) {
        // Let the browser suspend a committed page while the viewing lease is still valid.
        // Revocation is stronger and must not be used for a decoder format error.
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
        val offer=retry?.let { RemoteLease.Offer.create(it) }
        if(retry!=null && offer==null) {
            model.retry=null
            fallback()
        }
        if(!cost && offer==null) { resumePage(false); return }
        val id=generation
        val message=buildString {
            if(cost) append(text("Разрешить трафик для сайта и одного просмотра? Возможна плата за передачу данных.",
                "Allow data for this site and one viewing? Data charges may apply."))
            if(offer!=null) {
                if(cost) append("\n\n")
                append(text("Продолжить с сохранённой позиции?","Continue from your previous position?"))
                append(text("\nСтраница\n","\nPage\n")).append(offer.pageOrigin)
                if(offer.crossOrigin) {
                    append(text("\nВидео\n","\nVideo\n")).append(offer.mediaOrigin)
                    append(text("\nТолько для этого просмотра, без передачи данных входа.",
                        "\nFor this viewing only, without browser sign-in data."))
                }
            }
        }
        fun current(dlg:android.content.DialogInterface)=prompt===dlg && generation==id && live() &&
            foreground && visible && state.browserReserved && pendingOffer===offer
        fun decline(dlg:android.content.DialogInterface) {
            if(!current(dlg)) return
            cancelPrompt()
            model.retry=null
            if(cost) closePage() else resumePage(false)
        }
        val dialog=AlertDialog.Builder(activity,browser?.dialogTheme ?: 0)
            .setTitle(if(cost) text("Мобильная или платная сеть","Mobile or metered network")
                else text("Продолжить просмотр?","Continue watching?"))
            .setMessage(message)
            .setPositiveButton(if(offer!=null) text("Продолжить","Continue") else text("Разрешить","Allow")) { dlg,_ ->
                if(current(dlg)) {
                    prompt=null
                    promptCost=null
                    pendingOffer=null
                    if(offer!=null) startViewing(offer,cost,offer.mediaOrigin) else resumePage(cost)
                }
            }
            .setNegativeButton(text("Отмена","Cancel")) { dlg,_ -> decline(dlg) }
            .setOnCancelListener { decline(it) }
            .create()
        pendingOffer=offer
        promptCost=cost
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
    private fun startViewing(offer:RemoteLease.Offer,metered:Boolean,confirmedOrigin:String) {
        if(!foreground || !live() || !visible || !state.browserReserved || !playback.inForeground) {
            offer.cancel()
            return
        }
        val target=offer.target
        val lease=offer.grant(metered,confirmedOrigin) ?: return
        // Never interrupt the page until an exact, single-use grant has been issued.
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
        viewingMetered=metered
        decoderLease=lease
        if(!playback.openRemote(target,lease)) {
            lease.close()
            decoderLease=null
            viewingMetered=false
            fallback()
            if(visible && live() && foreground) resumePage(metered)
        }
    }

    private fun fallback() {
        notice("Плеер не смог открыть видео. Продолжите на сайте или откройте страницу снова.",
            "The player couldn't open this video. Continue on the site or reopen the page.")
    }

    fun ended(target:RemoteTarget,reason:RemoteEnd,stats:RemotePlaybackStats?) {
        decoderLease?.close()
        decoderLease=null
        if(!live()) return
        model.lastStats=stats
        model.retry=if(reason.retry) target else null
        lastViewing=if(reason.retry || reason==RemoteEnd.CLOSED) target else null
        if(browser==null) return
        if(!reason.keepPage(costly(),viewingMetered)) browser?.revokeBrowser()
        viewingMetered=false
        state.reserveBrowser()
        browser?.visibility=View.VISIBLE
        if(reason==RemoteEnd.FAILED) fallback()
        if(reason==RemoteEnd.UNSUPPORTED) notice(
            "Плеер не поддерживает этот формат или защиту видео. Продолжите просмотр на сайте, если он доступен.",
            "The player doesn't support this format or protected video. Watch on the site if available.")
        if(reason==RemoteEnd.ORIGIN_REQUIRED) notice(
            "Видео запрашивает данные с другого сайта. Плеер остановил загрузку. Продолжите просмотр на исходной странице.",
            "This video needs another site that was not approved. Continue on the original page.")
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
    private fun cancelPrompt() {
        pendingOffer?.cancel()
        pendingOffer=null
        val old=prompt
        prompt=null
        promptCost=null
        old?.dismiss()
    }
    fun pause() {
        foreground=false
        cancelPrompt()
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
        cancelPrompt()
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
