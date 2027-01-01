package app.ladaniwa.kadr

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.WebView
import android.webkit.CookieManager
import android.widget.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.button.MaterialButton
import org.json.JSONObject
import java.net.URI

/**
 * A site is never the trusted panel: it gets its own WebView with no native bridge. Native UI is
 * always outside the document. Kadr does not persist site addresses, media choices, or approvals.
 * The caller owns the View, the network grant and the lifetime; all public methods are UI-thread.
 */
internal class KadrRemoteBrowser(
    private val activity: Activity,
    private val russian: Boolean,
    private val allowNetwork: () -> Boolean,
    private val onCandidate: (pageUrl: String, mediaUrl: String) -> Unit,
    private val onClose: () -> Unit,
    initialAddress: String? = null
) : FrameLayout(activity) {
    private fun tr(ru: String, en: String) = if (russian) ru else en
    private fun dp(v: Int) = (resources.displayMetrics.density * v + .5f).toInt()
    private val state = RemoteDocumentState()
    private val policy=RemoteBrowsingPolicy()
    private var pendingInitial=initialAddress?.let(RemoteBrowsingPolicy::input)
    private val backButton=ImageButton(context)
    private val forwardButton=ImageButton(context)
    private val reloadButton=ImageButton(context)
    private data class SavedPage(val url:String,val x:Int,val y:Int)
    private var savedScroll:SavedPage?=null
    private var restoreScroll:SavedPage?=null
    private val body = FrameLayout(context)
    private val idle = TextView(context)
    private val resume = MaterialButton(context)
    private var savedPage: String? = null // RAM only. Never render the path/query or write saved-state.
    private val address = EditText(context)
    private val status = TextView(context)
    private val choose = MaterialButton(context)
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
        setBackgroundColor(Color.rgb(16,18,29))
        val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        addView(column,-1,-1)
        val bar = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        column.addView(bar,-1,-2)
        val closeLabel = tr("Закрыть сайт", "Close site")
        bar.addView(ImageButton(context).apply {
            tag="remote-close"; contentDescription=closeLabel; tooltipText=closeLabel
            setImageResource(android.R.drawable.ic_menu_close_clear_cancel)
            setColorFilter(Color.WHITE); setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener { onClose() }
        },dp(48),dp(48))
        address.apply {
            tag="remote-address"
            setSingleLine(true)
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            filters=arrayOf(InputFilter.LengthFilter(4096))
            imeOptions=EditorInfo.IME_ACTION_GO or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
            isSaveEnabled=false
            hint=tr("HTTPS-адрес", "HTTPS address")
            contentDescription=tr("Адрес сайта или видео", "Site or video address")
            setTextColor(Color.WHITE); setHintTextColor(Color.LTGRAY)
            setTextSize(16f); minimumHeight=dp(48)
            setSelectAllOnFocus(true)
            setOnEditorActionListener { _, action, _ ->
                if (action == EditorInfo.IME_ACTION_GO) { open(text.toString()); true } else false
            }
        }
        bar.addView(address,LinearLayout.LayoutParams(0,-2,1f))
        val goText=tr("Открыть адрес", "Open address")
        bar.addView(ImageButton(context).apply {
            tag="remote-go"; contentDescription=goText; tooltipText=goText
            setImageResource(android.R.drawable.ic_media_play); setColorFilter(Color.WHITE)
            setBackgroundColor(Color.TRANSPARENT); setOnClickListener { open(address.text.toString()) }
        },dp(48),dp(48))
        val navigation=LinearLayout(context).apply { gravity=Gravity.CENTER_VERTICAL }
        fun configure(button:ImageButton,tagName:String,caption:String,icon:Int,action:()->Unit) {
            button.tag=tagName; button.contentDescription=caption; button.tooltipText=caption
            button.setImageResource(icon); button.setColorFilter(Color.WHITE)
            button.setBackgroundColor(Color.TRANSPARENT); button.isEnabled=false
            button.setOnClickListener { action() }
            navigation.addView(button,dp(48),dp(44))
        }
        configure(backButton,"remote-back",tr("Назад","Back"),android.R.drawable.ic_media_previous) { handleBack() }
        configure(forwardButton,"remote-forward",tr("Вперёд","Forward"),android.R.drawable.ic_media_next) { stepHistory(false) }
        configure(reloadButton,"remote-reload",tr("Обновить страницу","Reload"),android.R.drawable.ic_popup_sync) { reload() }
        column.addView(navigation,-1,-2)
        pendingInitial?.let(address::setText)
        body.setBackgroundColor(Color.rgb(24,26,36))
        idle.apply {
            text=tr("Просмотр сайта", "Site browser")
            gravity=Gravity.CENTER; setTextSize(21f); setTextColor(Color.rgb(210,211,222))
        }
        body.addView(idle,-1,-1)
        resume.apply {
            tag="remote-resume"; isAllCaps=false; visibility=View.GONE
            text=tr("Вернуться на страницу","Resume page")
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
        status.apply {
            tag="remote-status"; gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(14),dp(3),dp(14),dp(3)); setTextColor(Color.WHITE)
            setTextSize(14f); accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
            text=tr("Откройте сайт, запустите видео и выберите «Открыть видео в Kadr». Можно смотреть и на сайте.",
                "Open a site, start a video and choose Open video in Kadr. You can also watch on the site.")
        }
        column.addView(status,-1,-2)
        choose.apply {
            tag="remote-check"; text=tr("Открыть видео в Kadr", "Open video in Kadr")
            backgroundTintList=ColorStateList.valueOf(Color.rgb(255,176,144))
            setTextColor(Color.rgb(56,23,14)); isAllCaps=false
            minimumHeight=dp(48); isEnabled=false; setOnClickListener { requestSelection() }
        }
        column.addView(choose,LinearLayout.LayoutParams(-1,-2).apply { setMargins(dp(10),0,dp(10),dp(4)) })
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
        backButton.isEnabled=enabled && live?.canGoBack()==true
        forwardButton.isEnabled=enabled && live?.canGoForward()==true
        reloadButton.isEnabled=enabled
        listOf(backButton,forwardButton,reloadButton).forEach { it.alpha=if(it.isEnabled) 1f else .4f }
    }
    private fun flushCookies() {
        // Only the OS cookie store writes its persistent entries. No cookie content is exposed.
        runCatching { CookieManager.getInstance().flush() }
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
        pendingDirect=null
        dialog?.dismiss(); dialog=null
    }
    private fun blocked() {
        status.text=tr("Сетевой доступ приостановлен. Проверьте разрешение в «Источниках».",
            "Network access paused. Check the permission in Sources.")
        choose.isEnabled=false
    }
    private fun unsupported() {
        status.text=tr("Совместимое MP4/HLS-видео не найдено. Продолжите просмотр на сайте или запустите видео и попробуйте снова.",
            "No compatible MP4/HLS video was found. Keep watching on the website, or start the video and try again.")
    }
    fun open(url:String) {
        if(disposed || url.isBlank()) return
        if(!available()) { forgetPage(); blocked(); return }
        pendingInitial=null
        forgetPage()
        val raw=RemoteBrowsingPolicy.input(url)
        if(raw==null) {
            status.text=tr("Нужен публичный HTTPS-адрес без логина и пароля в ссылке.",
                "Enter a public HTTPS URL without embedded credentials.")
            return
        }
        interrupt()
        (context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.hideSoftInputFromWindow(address.windowToken,0)
        address.clearFocus()
        address.setText(RemoteBrowsingPolicy.origin(raw))
        if(KadrRemoteUrls.mediaCandidate(raw)!=null) {
            pendingDirect=raw
            offer(raw,listOf(raw),null)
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
                    ::onNavigate,::started,::committed,::historyChanged,::failed,::rendererGone)
            } catch (_: RuntimeException) {
                realm=null; policy.clear()
                status.text=tr("Не удалось запустить браузер. Проверьте Android System WebView.",
                    "Couldn’t start the browser. Check Android System WebView.")
                return
            }
            idle.visibility=View.GONE
            web=next; body.addView(next,-1,-1)
        }
        val live=web ?: return
        state.start(raw); choose.isEnabled=false
        status.text=tr("Открываем сайт…","Opening site…")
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
            else status.text=tr("Автоматический переход на другой сайт не выполнен.","Automatic navigation to a different site was blocked.")
            return true
        }
        interrupt(); restoreScroll=null; state.start(raw); choose.isEnabled=false
        refreshNavigation()
        return false
    }
    private fun requestSiteTransition(view:WebView,raw:String) {
        val origin=RemoteBrowsingPolicy.origin(raw) ?: return
        interrupt()
        val id=operation
        val previous=view.url
        val builder=AlertDialog.Builder(activity)
            .setTitle(tr("Перейти на другой сайт?","Open a different site?"))
            .setMessage(origin+"\n"+tr("Это обычный переход в браузере; Kadr не передаёт данные входа другому сайту.",
                "This is normal browser navigation; Kadr does not share sign-in data with the destination."))
            .setPositiveButton(tr("Открыть сайт","Open site")) { _,_ ->
                if(id==operation && web===view && available() && view.url==previous) {
                    interrupt(); restoreScroll=null; visit(raw)
                }
            }.setNegativeButton(tr("Отмена","Cancel"),null)
        if(!activity.isFinishing && !activity.isDestroyed) dialog=builder.show()
    }
    private fun started(view:WebView,url:String) {
        if (web!==view || disposed) return
        interrupt(); choose.isEnabled=false
        if(!allowedRequest(url)) {
            state.clear(); view.stopLoading()
            status.text=tr("Переход остановлен. Откройте новый HTTPS-адрес явно.",
                "Navigation stopped. Explicitly open the new HTTPS address.")
            refreshNavigation(); return
        }
        state.start(url)
        status.text=tr("Открываем сайт…","Opening site…")
    }
    private fun historyChanged(view:WebView,url:String) {
        if(web!==view || !available() || !allowedRequest(url)) return
        refreshNavigation()
        if(state.moveWithinDocument(url,view.url)) {
            interrupt()
            choose.isEnabled=true
            status.text=safePage(url)?.host
        }
    }
    private fun committed(view:WebView,url:String) {
        if(web!==view || !available() || !allowedRequest(url)) return
        state.finish(url,view.url)
        if(state.ticket(view.url)!=null) {
            // Show the actual site's identity, not a possibly signed path or page-controlled title.
            val display=safePage(url)?.host ?: return
            if(!address.hasFocus()) address.setText(RemoteBrowsingPolicy.origin(url))
            status.text=display
            choose.isEnabled=true
            // A site may set persistent cookies as part of a normal login/redirect.
            flushCookies()
            val scroll=restoreScroll
            restoreScroll=null
            if(scroll?.url==url) view.post { if(web===view && state.ticket(view.url)?.page==url) view.scrollTo(scroll.x,scroll.y) }
            refreshNavigation()
        }
    }
    private fun failed(view:WebView,url:String) {
        if(web!==view || disposed || !state.fail(url)) return
        interrupt(); choose.isEnabled=false
        refreshNavigation()
        status.text=tr("Не удалось открыть страницу. Проверьте сеть и адрес и повторите.",
            "Couldn’t load this page. Check the network and address, then retry.")
    }
    private fun rendererGone(view:WebView) {
        if(web!==view) return
        interrupt(); dropWeb(crashed=true)
        status.text=tr("Браузер был остановлен системой. Откройте адрес заново.",
            "The system stopped the browser. Open the address again.")
    }
    private fun requestSelection() {
        if(!available()) { blocked(); return }
        val live=web ?: return
        val ticket=state.ticket(live.url) ?: return
        interrupt()
        val id=operation
        live.evaluateJavascript(probe) { result ->
            if(id!=operation || !available() || web!==live || !state.owns(ticket,live.url)) return@evaluateJavascript
            val urls=runCatching {
                if(result==null || result.length>65536) return@runCatching emptyList<String>()
                val objectValue=JSONObject(result)
                if(objectValue.getString("page")!=ticket.page) return@runCatching emptyList<String>()
                if(objectValue.optBoolean("protected",false)) {
                    state.blockResume()
                    return@runCatching emptyList<String>()
                }
                val choices=objectValue.getJSONArray("urls")
                if(choices.length()>8) return@runCatching emptyList<String>()
                (0 until choices.length()).mapNotNull {
                    KadrRemoteUrls.mediaCandidate(choices.optString(it))?.toASCIIString()
                }.distinct()
            }.getOrDefault(emptyList())
            if(urls.isEmpty()) unsupported() else offer(ticket.page,urls,ticket)
        }
    }
    private fun offer(page:String,urls:List<String>,ticket:RemoteDocumentState.Ticket?) {
        if(!available()) return
        val id=operation
        fun current() = operation==id && available() &&
            (if(ticket!=null) state.owns(ticket,web?.url) else pendingDirect==page)
        val cleanPage=page.substringBefore('#')
        val site=RemoteBrowsingPolicy.origin(page) ?: return
        fun confirm(index:Int) {
            if(!current() || index !in urls.indices) return
            val media=KadrRemoteUrls.mediaCandidate(urls[index])?.toASCIIString() ?: return
            val origin=KadrRemoteUrls.origin(media) ?: return
            val detail=tr("Сайт: ","Site: ")+site+"\n"+tr("Видео: ","Video: ")+origin+" · "+kind(media)
            val explanation=if(site==origin) "" else "\n"+tr(
                "Плеер обратится к этому хосту без данных входа из браузера.",
                "The player will contact this host without your browser sign-in.")
            dialog=AlertDialog.Builder(activity)
                .setTitle(tr("Открыть видео в Kadr?","Open this video in Kadr?"))
                .setMessage(detail+explanation)
                .setPositiveButton(tr("Открыть в плеере","Open in player")) { _,_ ->
                    if(current()) {
                        interrupt()
                        onCandidate(cleanPage,media)
                    }
                }.setNegativeButton(tr("Остаться на сайте","Stay on site"),null)
                .show()
        }
        if(activity.isFinishing || activity.isDestroyed) return
        if(urls.size==1) confirm(0)
        else dialog=AlertDialog.Builder(activity).setTitle(tr("Выберите видео","Choose video"))
            .setItems(urls.mapIndexed { i,s -> tr("Видео ","Video ")+(i+1)+" · "+kind(s)+" · "+(KadrRemoteUrls.origin(s) ?: "") }.toTypedArray()) { _,i -> confirm(i) }
            .setNegativeButton(tr("Отмена","Cancel"),null).show()
    }
    private fun kind(url:String) = if(URI(url).path.endsWith(".m3u8",true)) "HLS" else "MP4"

    /** Returns false at the top level; host then closes this screen. */
    fun handleBack():Boolean = stepHistory(true)
    private fun stepHistory(back:Boolean):Boolean {
        val live=web ?: return false
        if(!available() || !(if(back) live.canGoBack() else live.canGoForward())) return false
        // Built-in WebView history. A revoked origin can't be reached through history.
        val entries=live.copyBackForwardList()
        val destination=entries.getItemAtIndex(entries.currentIndex+(if(back) -1 else 1))?.url ?: return false
        if(!policy.isApproved(destination)) return false
        interrupt(); restoreScroll=null; state.start(destination); choose.isEnabled=false
        if(back) live.goBack() else live.goForward()
        refreshNavigation(); return true
    }
    private fun reload() {
        val live=web ?: return
        val current=live.url ?: return
        if(!available() || !policy.isApproved(current)) return
        // Normal WebView reload; any form-resubmission request is denied by RemoteWeb.
        interrupt(); restoreScroll=null; state.start(current); choose.isEnabled=false
        live.reload()
        refreshNavigation()
    }
    fun pauseBrowser() {
        if(disposed || !active) return
        val last=if(available()) state.forResume(web?.url) else null
        val position=last?.let { SavedPage(it,web?.scrollX ?: 0, web?.scrollY ?: 0) }
        active=false; interrupt(); flushCookies()
        // stopLoading()/onPause() alone do not stop all JS, media and outstanding page traffic.
        // Keep only a committed non-protected URL, never the contents/credentials or a grant.
        if (web!=null) {
            dropWeb(); savedPage=last; savedScroll=position
            idle.visibility=if(last==null) View.VISIBLE else View.GONE
            resume.visibility=if(last==null) View.GONE else View.VISIBLE
            status.text=tr("Просмотр сайта приостановлен. Автоматической загрузки не будет.",
                "Site browsing paused. Nothing will be loaded automatically.")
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
        web?.let { it.onResume(); choose.isEnabled=state.ticket(it.url)!=null }
        val initial=pendingInitial
        pendingInitial=null
        if(initial!=null) open(initial)
        refreshNavigation()
    }
    private fun dropWeb(crashed:Boolean=false) {
        val old=web
        web=null; realm=null; policy.clear(); state.clear(); choose.isEnabled=false
        idle.visibility=View.VISIBLE
        if(old!=null) {
            body.removeView(old)
            if(!crashed) {
                old.settings.blockNetworkLoads=true
                old.stopLoading()
                old.onPause()
            }
            old.destroy()
            flushCookies()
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
