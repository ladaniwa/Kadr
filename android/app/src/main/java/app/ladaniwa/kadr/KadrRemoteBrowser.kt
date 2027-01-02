package app.ladaniwa.kadr

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.webkit.WebView
import android.widget.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.button.MaterialButton
import java.net.URI
import java.util.concurrent.CompletableFuture

/**
 * A site is never the trusted panel: it gets its own WebView with no native bridge. Native UI is
 * always outside the document. Kadr does not persist site addresses, media choices, or approvals.
 * The caller owns the View, the network grant and the lifetime; all public methods are UI-thread.
 */
internal class KadrRemoteBrowser(
    private val activity: Activity,
    private val russian: Boolean,
    private val allowNetwork: () -> Boolean,
    private val onCandidate: (pageUrl: String, mediaUrl: String, mimeHint: String?) -> Unit,
    private val onClose: () -> Unit,
    initialAddress: String? = null,
    theme: ThemePreference = ThemePreference.SYSTEM,
    onSettings: (() -> Unit)? = null
) : FrameLayout(activity) {
    // URL-only callers still need explicit confirmation and current-document checks.
    constructor(activity:Activity,russian:Boolean,allowNetwork:()->Boolean,
        onCandidate:(String,String)->Unit,onClose:()->Unit,initialAddress:String?=null):
        this(activity,russian,allowNetwork,{page,media,_ -> onCandidate(page,media)},onClose,initialAddress)

    private fun tr(ru: String, en: String) = if (russian) ru else en
    private val state = RemoteDocumentState()
    private val policy=RemoteBrowsingPolicy()
    private var pendingInitial=initialAddress?.let(RemoteBrowsingPolicy::input)
    private val dark=theme.isDark(activity)
    val dialogTheme=if(dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert
    private val chrome=RemoteBrowserChrome(context,russian,onClose,::open,
        { handleBack() },{ stepHistory(false) },::reload,::requestSelection,onSettings,dark)
    val surfaceColor:Int get()=chrome.surfaceColor
    private val address get()=chrome.address
    private val filter=context.applicationContext.let { app ->
        CompletableFuture.supplyAsync { BrowserAdPreference.enabled(app) }
    }
    @Volatile private var topHost:String?=null
    private val scans=Handler(Looper.getMainLooper())
    private var verifying=false
    class SavedPage(val url:String,val x:Int,val y:Int)
    private var savedScroll:SavedPage?=null
    private var restoreScroll:SavedPage?=null
    private val body = FrameLayout(context)
    private val idle = TextView(context)
    private val resume = MaterialButton(context)
    private var savedPage: String? = null // RAM only. Never render the path/query or write saved-state.
    private var web: WebView? = null
    private var dialog: AlertDialog? = null
    private var operation = 0L
    private var pendingDirect: String? = null
    private val mainHandler=Handler(Looper.getMainLooper())
    private val connectivity=context.getSystemService(ConnectivityManager::class.java)
    private val changes=object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network:Network) = checkGrant()
        override fun onLost(network:Network) = checkGrant()
        override fun onCapabilitiesChanged(network:Network,capabilities:NetworkCapabilities) = checkGrant()
    }
    @Volatile private var watching=false
    @Volatile private var realm: Any? = null
    @Volatile private var active = true
    @Volatile private var disposed = false
    private val probe: String by lazy {
        context.assets.open("remote-media-probe.js").bufferedReader().use { it.readText() }
    }

    init {
        isSaveEnabled = false
        setBackgroundColor(chrome.surfaceColor)
        val column=LinearLayout(context).apply { orientation=LinearLayout.VERTICAL }
        addView(column,-1,-1)
        column.addView(chrome,-1,-2)
        pendingInitial?.let { chrome.setAddress(RemoteBrowsingPolicy.origin(it)) }
        body.setBackgroundColor(chrome.surfaceColor)
        idle.apply {
            text=tr("Просмотр сайта", "Site browser")
            gravity=Gravity.CENTER; setTextSize(21f); setTextColor(chrome.inkColor)
        }
        body.addView(idle,-1,-1)
        resume.apply {
            tag="remote-resume"; isAllCaps=false; visibility=View.GONE
            text=tr("Вернуться на страницу","Resume page")
            backgroundTintList=android.content.res.ColorStateList.valueOf(chrome.inkColor)
            setTextColor(chrome.surfaceColor)
            setOnClickListener {
                val target=savedPage ?: return@setOnClickListener
                if(!available()) { forgetPage(); blocked() } else {
                    val position=savedScroll
                    open(target)
                    restoreScroll=position
                }
            }
        }
        body.addView(resume,LayoutParams(-2,-2,Gravity.CENTER))
        column.addView(body,LinearLayout.LayoutParams(-1,0,1f))
        chrome.setCandidateAvailable(false)
        chrome.setNavigation(false,false,false)
        chrome.setNotice(tr("Откройте сайт и запустите видео.","Open a site and start a video."))
        ViewCompat.setOnApplyWindowInsetsListener(this) { v,i ->
            val b=i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left,b.top,b.right,b.bottom); i
        }
        // No network on constructor/empty entry; never restore remote history or a stale grant.
        column.isFocusableInTouchMode=true
        column.requestFocus()
        // Deliver callbacks on the main looper. If policy observation is unavailable we refuse
        // remote browsing rather than leaving a page running across an unobservable link change.
        watching=runCatching { connectivity.registerDefaultNetworkCallback(changes,mainHandler); true }.getOrDefault(false)
        if (!watching) blocked()
    }

    private fun safePage(raw:String?): URI? = raw?.let(RemoteBrowsingPolicy::page)?.let { URI(it) }
    private fun refreshNavigation() {
        val live=web
        val enabled=available() && live!=null
        chrome.setNavigation(enabled && live?.canGoBack()==true,enabled && live?.canGoForward()==true,enabled)
    }
    private fun available() = !disposed && active && watching && allowNetwork()
    private fun checkGrant() {
        // A suspended browser owns no network and deliberately has no lease during native
        // playback. Only the host knows when the decoder's actual grant is revoked.
        if (!disposed && active && (web!=null || pendingDirect!=null || savedPage!=null) && (!watching || !allowNetwork()))
            revokeBrowser()
    }
    private fun forgetPage() {
        savedPage=null; savedScroll=null; restoreScroll=null; resume.visibility=View.GONE
        if(web==null) idle.visibility=View.VISIBLE
    }
    private fun interrupt() {
        operation++
        cancelScans()
        verifying=false
        chrome.setCandidateAvailable(false)
        pendingDirect=null
        dialog?.dismiss(); dialog=null
    }
    private fun blocked() {
        chrome.setNotice(tr("Сетевой доступ приостановлен. Проверьте разрешение в «Источниках».",
            "Network access paused. Check the permission in Sources."))
        chrome.setCandidateAvailable(false)
    }
    fun open(url:String) {
        if(disposed || url.isBlank()) return
        if(!available()) { forgetPage(); blocked(); return }
        pendingInitial=null
        forgetPage()
        val raw=RemoteBrowsingPolicy.input(url)
        if(raw==null) {
            chrome.setNotice(tr("Нужен публичный HTTPS-адрес без логина и пароля в ссылке.",
                "Enter a public HTTPS URL without embedded credentials."))
            return
        }
        interrupt()
        (context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.hideSoftInputFromWindow(address.windowToken,0)
        address.clearFocus()
        chrome.setAddress(RemoteBrowsingPolicy.origin(raw))
        if(KadrRemoteUrls.mediaCandidate(raw)!=null) {
            pendingDirect=raw
            offer(raw,listOf(RemoteDiscovery.Source(raw,null)),null)
            return
        }
        visit(raw)
    }
    private fun visit(raw:String) {
        if(!available() || !policy.approve(raw)) return
        if(web==null) {
            val id=Any()
            realm=id
            val next=try {
                RemoteWeb.create(activity,{ requested,method,main -> realm===id && allowedRequest(requested,method,main) },
                    ::onNavigate,::started,::committed,::historyChanged,::failed,::rendererGone,
                    { topHost },{ filter.join() },::interacted)
            } catch (_: RuntimeException) {
                realm=null; policy.clear()
                chrome.setNotice(tr("Не удалось запустить браузер. Проверьте Android System WebView.",
                    "Couldn’t start the browser. Check Android System WebView."))
                return
            }
            idle.visibility=View.GONE
            web=next; body.addView(next,-1,-1)
        }
        val live=web ?: return
        topHost=safePage(raw)?.host
        state.start(raw)
        chrome.setNotice(tr("Открываем сайт…","Opening site…"))
        live.loadUrl(raw)
        refreshNavigation()
    }
    private fun allowedRequest(raw:String,method:String="GET",main:Boolean=true):Boolean {
        if (!available()) {
            if(active && !disposed) mainHandler.post(::checkGrant)
            return false
        }
        return policy.allows(raw,method,main)
    }

    /** Cross-site top-level GET transitions are explicit; subresources get only ordinary browser
     * access. A user link is normal web navigation, including direct video in WebView. */
    private fun onNavigate(view: WebView, raw:String, main:Boolean, gesture:Boolean, redirect:Boolean):Boolean {
        if(web!==view || !available() || safePage(raw)==null) return true
        if(!main) return !allowedRequest(raw,main=false)
        if(!policy.isApproved(raw)) {
            if(gesture || redirect) requestSiteTransition(view,raw)
            else chrome.setNotice(tr("Автоматический переход на другой сайт не выполнен.","Automatic navigation to a different site was blocked."))
            return true
        }
        interrupt(); restoreScroll=null; topHost=safePage(raw)?.host; state.start(raw)
        refreshNavigation()
        return false
    }
    private fun requestSiteTransition(view:WebView,raw:String) {
        val origin=RemoteBrowsingPolicy.origin(raw) ?: return
        interrupt()
        val id=operation
        val previous=view.url
        fun current(owner:android.content.DialogInterface)=dialog===owner && id==operation &&
            web===view && available() && view.url==previous
        fun stay(owner:android.content.DialogInterface) {
            if(!current(owner)) return
            dialog=null
            interrupt()
            schedule(view)
        }
        val builder=AlertDialog.Builder(activity,dialogTheme)
            .setTitle(tr("Перейти на другой сайт?","Open a different site?"))
            .setMessage(origin+"\n"+tr("Это обычный переход в браузере; Kadr не передаёт данные входа другому сайту.",
                "This is normal browser navigation; Kadr does not share sign-in data with the destination."))
            .setPositiveButton(tr("Открыть сайт","Open site")) { owner,_ ->
                if(current(owner)) {
                    interrupt(); restoreScroll=null; visit(raw)
                }
            }.setNegativeButton(tr("Отмена","Cancel")) { owner,_ -> stay(owner) }
            .setOnCancelListener { stay(it) }
            .setOnDismissListener { stay(it) }
        if(!activity.isFinishing && !activity.isDestroyed) dialog=builder.show()
    }
    private fun started(view:WebView,url:String) {
        if (web!==view || disposed) return
        interrupt()
        if(!allowedRequest(url)) {
            state.clear(); view.stopLoading()
            chrome.setNotice(tr("Переход остановлен. Откройте новый HTTPS-адрес явно.",
                "Navigation stopped. Explicitly open the new HTTPS address."))
            refreshNavigation(); return
        }
        topHost=safePage(url)?.host
        state.start(url)
        chrome.setNotice(tr("Открываем сайт…","Opening site…"))
    }
    private fun historyChanged(view:WebView,url:String) {
        if(web!==view || !available() || !allowedRequest(url)) return
        refreshNavigation()
        if(state.moveWithinDocument(url,view.url)) {
            interrupt()
            topHost=safePage(url)?.host
            if(!address.hasFocus()) chrome.setAddress(RemoteBrowsingPolicy.origin(url))
            chrome.setNotice(null)
            schedule(view)
        }
    }
    private fun committed(view:WebView,url:String) {
        if(web!==view || !available() || !allowedRequest(url)) return
        state.finish(url,view.url)
        val committed=state.ticket(view.url)
        if(committed!=null && committed.page==url) {
            // Show the actual site's identity, not a possibly signed path or page-controlled title.
            topHost=safePage(url)?.host ?: return
            if(!address.hasFocus()) chrome.setAddress(RemoteBrowsingPolicy.origin(url))
            chrome.setNotice(null)
            schedule(view)
            // A site may set persistent cookies as part of a normal login/redirect.
            RemoteCookiePersistence.schedule()
            val scroll=restoreScroll
            restoreScroll=null
            if(scroll?.url==url) view.post { if(web===view && available() && state.owns(committed,view.url)) view.scrollTo(scroll.x,scroll.y) }
            refreshNavigation()
        }
    }
    private fun failed(view:WebView,url:String) {
        if(web!==view || disposed || !state.fail(url)) return
        interrupt()
        refreshNavigation()
        chrome.setNotice(tr("Не удалось открыть страницу. Проверьте сеть и адрес и повторите.",
            "Couldn’t load this page. Check the network and address, then retry."))
    }
    private fun rendererGone(view:WebView) {
        if(web!==view) return
        interrupt(); dropWeb(crashed=true)
        chrome.setNotice(tr("Браузер был остановлен системой. Откройте адрес заново.",
            "The system stopped the browser. Open the address again."))
    }
    private fun cancelScans() {
        scans.removeCallbacksAndMessages(null)
        state.cancelScans()
    }

    private fun interacted(view:WebView) {
        if(view===web && !verifying && dialog==null && pendingDirect==null) schedule(view)
    }

    // A finite window catches delayed selection after a user gesture. Never install
    // a page listener, inject a bridge or leave a background polling loop running.
    private fun schedule(view:WebView) {
        if(!available() || verifying || dialog!=null || pendingDirect!=null) return
        val ticket=state.ticket(view.url) ?: return
        cancelScans()
        val id=operation
        for(delay in listOf(0L,300L,950L,2300L,5000L,9500L,15000L)) {
            scans.postDelayed({
                if(id==operation && current(view,ticket)) inspect(view,ticket) { result ->
                    present(result)
                }
            },delay)
        }
    }
    private fun current(view:WebView,ticket:RemoteDocumentState.Ticket)=
        web===view && available() && state.owns(ticket,view.url) && policy.isApproved(ticket.page)

    private fun inspect(view:WebView,ticket:RemoteDocumentState.Ticket,done:(RemoteDiscovery)->Unit) {
        if(!current(view,ticket)) return
        val scan=state.beginScan(ticket)
        val timeout=Runnable {
            if(current(view,ticket) && state.acceptScan(scan,view.url))
                done(RemoteDiscovery.decode(null,ticket.page))
        }
        scans.postDelayed(timeout,2500)
        try {
            view.evaluateJavascript(probe) { raw ->
                scans.removeCallbacks(timeout)
                if(!current(view,ticket) || !state.acceptScan(scan,view.url)) return@evaluateJavascript
                val result=RemoteDiscovery.decode(raw,ticket.page)
                if(result.protectedMedia) state.blockResume()
                done(result)
            }
        } catch(_:Exception) {
            scans.removeCallbacks(timeout)
            timeout.run()
        }
    }

    private fun present(result:RemoteDiscovery) {
        chrome.setCandidateAvailable(result.sources.isNotEmpty())
        chrome.setNotice(when(result.reason) {
            "ready" -> null
            "no_video" -> null
            "ad_or_preview" -> tr("Похоже на рекламу или превью. Запустите основное видео на сайте.",
                "This looks like an ad or preview. Start the main video on the site.")
            "ambiguous_media" -> tr("На странице несколько видео. Запустите нужное на сайте.",
                "Several videos are on this page. Start the one you want on the site.")
            "waiting_source" -> tr("Запустите видео на сайте, чтобы проверить источник.",
                "Start the video on the site to check its source.")
            "embedded_unavailable" -> tr("Кадр не может открыть встроенное видео. Попробуйте посмотреть его на сайте.",
                "Kadr can’t open this embedded video. Try watching it on the site.")
            "protected_media" -> tr("Защищённое видео можно смотреть только на сайте.",
                "Protected video must stay on the site.")
            else -> tr("Совместимый источник MP4/HLS не найден. Продолжите просмотр на сайте.",
                "No compatible MP4/HLS source. Continue watching on the site.")
        })
    }

    private fun requestSelection() {
        if(!available()) { blocked(); return }
        if(verifying || dialog!=null) return
        val live=web ?: return
        val ticket=state.ticket(live.url) ?: return
        interrupt()
        verifying=true
        inspect(live,ticket) { result ->
            verifying=false
            if(result.sources.isEmpty()) {
                present(result)
                schedule(live)
            } else offer(ticket.page,result.sources,ticket)
        }
    }

    private fun offer(page:String,sources:List<RemoteDiscovery.Source>,ticket:RemoteDocumentState.Ticket?) {
        if(!available() || activity.isFinishing || activity.isDestroyed || sources.isEmpty()) return
        val cleanPage=page.substringBefore('#')
        val site=RemoteBrowsingPolicy.origin(page) ?: return
        val live=web
        fun valid(id:Long)=operation==id && available() && !activity.isFinishing && !activity.isDestroyed &&
            (if(ticket!=null) live!=null && current(live,ticket) else pendingDirect==page)
        fun cancel(id:Long) {
            if(!valid(id)) return
            interrupt()
            web?.let(::schedule)
        }
        fun builder(id:Long)=AlertDialog.Builder(activity,dialogTheme)
            .setNegativeButton(tr("Остаться на сайте","Stay on site")) { _,_ -> cancel(id) }
            .setOnCancelListener { cancel(id) }
        fun kind(source:RemoteDiscovery.Source)=
            if(source.mime=="application/vnd.apple.mpegurl" || URI(source.url).path.endsWith(".m3u8",true)) "HLS" else "MP4"
        fun confirm(source:RemoteDiscovery.Source) {
            val id=++operation
            val media=KadrRemoteUrls.mediaCandidate(source.url,source.mime)?.toASCIIString() ?: return
            val origin=KadrRemoteUrls.origin(media) ?: return
            val detail=tr("Сайт: ","Site: ")+site+"\n"+tr("Видео: ","Video: ")+origin+" · "+kind(source)
            val explanation=if(site==origin) "" else "\n"+tr(
                "Плеер обратится к этому хосту без данных входа из браузера. Только для этого просмотра.",
                "The player will contact this host without your browser sign-in. For this viewing only.")
            dialog=builder(id)
                .setTitle(tr("Открыть видео в Kadr?","Open this video in Kadr?"))
                .setMessage(detail+explanation)
                .setPositiveButton(tr("Открыть в плеере","Open in player")) { _,_ ->
                    if(!valid(id)) return@setPositiveButton
                    interrupt()
                    if(ticket==null) {
                        onCandidate(cleanPage,media,null)
                    } else if(live!=null) {
                        // Video selection or protection can change without a document navigation.
                        verifying=true
                        inspect(live,ticket) { fresh ->
                            verifying=false
                            if(fresh.accepts(source)) onCandidate(cleanPage,media,source.mime)
                            else {
                                present(fresh)
                                if(fresh.sources.isNotEmpty()) chrome.setNotice(tr(
                                    "Источник изменился. Выберите видео снова.",
                                    "The source changed. Choose the video again."))
                                schedule(live)
                            }
                        }
                    }
                }.show()
        }
        if(sources.size==1) confirm(sources.single()) else {
            val id=operation
            val labels=sources.mapIndexed { i,source ->
                tr("Видео ","Video ")+(i+1)+" · "+kind(source)+" · "+KadrRemoteUrls.origin(source.url)
            }
            dialog=builder(id).setTitle(tr("Выберите видео","Choose video"))
                .setItems(labels.toTypedArray()) { _,i ->
                    if(valid(id) && i in sources.indices) confirm(sources[i])
                }.show()
        }
    }

    /** Returns false at the top level; host then closes this screen. */
    fun handleBack():Boolean = stepHistory(true)
    private fun stepHistory(back:Boolean):Boolean {
        val live=web ?: return false
        if(!available() || !(if(back) live.canGoBack() else live.canGoForward())) return false
        // Built-in WebView history. A revoked origin can't be reached through history.
        val entries=live.copyBackForwardList()
        val destination=entries.getItemAtIndex(entries.currentIndex+(if(back) -1 else 1))?.url ?: return false
        if(!policy.isApproved(destination)) return false
        interrupt(); restoreScroll=null; state.start(destination)
        topHost=safePage(destination)?.host
        if(back) live.goBack() else live.goForward()
        refreshNavigation(); return true
    }
    private fun reload() {
        val live=web ?: return
        val current=live.url ?: return
        if(!available() || !policy.isApproved(current)) return
        // Normal WebView reload; any form-resubmission request is denied by RemoteWeb.
        interrupt(); restoreScroll=null; state.start(current)
        live.reload()
        refreshNavigation()
    }
    // Only a committed, resumable document can cross into Settings. No draft, media,
    // cookies, permissions, document tickets or live WebView are retained.
    fun suspendForSettings():SavedPage? {
        if(!available()) { revokeBrowser(); return null }
        pauseBrowser()
        return savedScroll
    }
    fun offerReturn(page:SavedPage) {
        if(disposed || web!=null || pendingInitial!=null || safePage(page.url)==null) return
        active=false
        savedPage=page.url
        savedScroll=page
        chrome.setAddress(RemoteBrowsingPolicy.origin(page.url))
        idle.visibility=View.GONE
        resume.visibility=View.VISIBLE
        resume.isEnabled=false
        chrome.setNotice(tr("Страница загрузится после подтверждения.","Resume to reload the page."))
    }
    fun pauseBrowser() {
        if(disposed || !active) return
        val last=if(available()) state.forResume(web?.url) else null
        val position=last?.let { SavedPage(it,web?.scrollX ?: 0, web?.scrollY ?: 0) }
        resume.isEnabled=false
        active=false; interrupt()
        // stopLoading()/onPause() alone do not stop all JS, media and outstanding page traffic.
        // Keep only a committed non-protected URL, never the contents/credentials or a grant.
        if (web!=null) {
            dropWeb(); savedPage=last; savedScroll=position
            idle.visibility=if(last==null) View.VISIBLE else View.GONE
            resume.visibility=if(last==null) View.GONE else View.VISIBLE
            chrome.setNotice(if(last==null) tr("Страница недоступна. Откройте сайт снова.",
                "Page unavailable. Open the site again.") else tr("Вернитесь на страницу, когда будете готовы.",
                "Resume the page when you’re ready."))
        }
    }
    /** Actual revocation/unsupported decoder, distinct from a deliberate handoff to a native
     * viewer. No live page, pending decision or resume URL survives this operation. */
    fun revokeBrowser() {
        if (disposed) return
        active=false; pendingInitial=null; interrupt(); forgetPage(); dropWeb(); blocked()
    }
    fun resumeBrowser() {
        if(disposed) return
        active=true
        if(!available()) { forgetPage(); blocked(); return }
        resume.isEnabled=true
        web?.let { it.onResume(); schedule(it) }
        val initial=pendingInitial
        pendingInitial=null
        if(initial!=null) open(initial)
        refreshNavigation()
    }
    private fun dropWeb(crashed:Boolean=false) {
        val old=web
        web=null; realm=null; topHost=null; policy.clear(); state.clear()
        idle.visibility=View.VISIBLE
        if(old!=null) {
            body.removeView(old)
            if(!crashed) {
                old.settings.blockNetworkLoads=true
                old.stopLoading()
                old.onPause()
            }
            old.destroy()
            RemoteCookiePersistence.schedule()
        }
        refreshNavigation()
    }
    fun dispose() {
        if(disposed) return
        disposed=true; active=false; pendingInitial=null; interrupt(); forgetPage(); dropWeb()
        if (watching) runCatching { connectivity.unregisterNetworkCallback(changes) }
        watching=false
        mainHandler.removeCallbacksAndMessages(null)
    }
}
