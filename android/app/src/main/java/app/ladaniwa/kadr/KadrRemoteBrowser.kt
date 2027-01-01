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
    private val onClose: () -> Unit
) : FrameLayout(activity) {
    private fun tr(ru: String, en: String) = if (russian) ru else en
    private fun dp(v: Int) = (resources.displayMetrics.density * v + .5f).toInt()
    private val state = RemoteDocumentState()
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
    @Volatile private var host: String? = null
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
                if(!available()) { forgetPage(); blocked() } else open(target)
            }
        }
        body.addView(resume,LayoutParams(-2,-2,Gravity.CENTER))
        column.addView(body,LinearLayout.LayoutParams(-1,0,1f))
        status.apply {
            tag="remote-status"; gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(14),dp(3),dp(14),dp(3)); setTextColor(Color.WHITE)
            setTextSize(14f); accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
            text=tr("Откройте сайт с разрешённым видео или прямую ссылку MP4/HLS.",
                "Open a site with a video you may play, or enter a direct MP4/HLS link.")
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

    private fun safePage(raw:String?): URI? = raw?.let { KadrRemoteUrls.page(it) }
        ?.takeUnless { it.host.equals("appassets.androidplatform.net",ignoreCase=true) }
    private fun available() = !disposed && active && watching && allowNetwork()
    private fun checkGrant() {
        // A suspended browser owns no network and deliberately has no lease during native
        // playback. Only the host knows when the decoder's actual grant is revoked.
        if (!disposed && active && (web!=null || pendingDirect!=null || savedPage!=null) && (!watching || !allowNetwork()))
            revokeBrowser()
    }
    private fun forgetPage() {
        savedPage=null; resume.visibility=View.GONE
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
        status.text=tr("MP4/HLS не найден. Запустите видео на странице и попробуйте снова. Защищённое или стороннее видео остаётся на сайте.",
            "No MP4/HLS found. Start the video on the page and try again. Protected or externally embedded video stays on the site.")
    }
    fun open(url:String) {
        if(disposed || url.isBlank()) return
        if(!available()) { forgetPage(); blocked(); return }
        forgetPage()
        val uri=safePage(url.trim())
        if(uri==null) {
            status.text=tr("Нужен публичный HTTPS-адрес без логина и пароля в ссылке.",
                "Enter a public HTTPS URL without embedded credentials.")
            return
        }
        interrupt()
        val raw=uri.toASCIIString()
        (context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.hideSoftInputFromWindow(address.windowToken,0)
        address.clearFocus()
        address.setText("https://"+uri.host) // Do not leave a signed URL on screen or in the editor.
        if(KadrRemoteUrls.candidate(raw,raw)!=null) {
            dropWeb()
            pendingDirect=raw
            offer(raw,listOf(raw),null)
            return
        }
        // A typed change of site starts a fresh browser instance, not a new privileged origin.
        if(host!=uri.host || web==null) {
            dropWeb()
            host=uri.host
            val id=Any()
            realm=id
            val next=try {
                RemoteWeb.create(activity,{ raw -> realm===id && allowedRequest(raw) },
                    ::onNavigate,::started,::committed,::historyChanged,::failed,::rendererGone)
            } catch (_: RuntimeException) {
                realm=null; host=null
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
    }
    private fun allowedRequest(raw:String):Boolean {
        if (!available()) {
            if(active && !disposed) mainHandler.post(::checkGrant)
            return false
        }
        return safePage(raw)?.host?.equals(host,ignoreCase=true)==true
    }

    /** True consumes the navigation. Only an actual same-document user click offers a direct link. */
    private fun onNavigate(view: WebView, raw:String, main:Boolean, gesture:Boolean, redirect:Boolean):Boolean {
        if(web!==view || !allowedRequest(raw)) {
            if(main && web===view) status.text=tr("Переход недоступен. Другой сайт можно открыть по его HTTPS-адресу.",
                "Navigation unavailable. Enter the HTTPS address to open a different site.")
            return true
        }
        if(!main) return true // An iframe is not a source document.
        val ticket=state.ticket(view.url)
        if(KadrRemoteUrls.candidate(raw,raw)!=null) {
            if(gesture && !redirect && ticket!=null && KadrRemoteUrls.candidate(ticket.page,raw)!=null) {
                interrupt(); offer(ticket.page,listOf(raw),ticket)
            } else unsupported()
            return true
        }
        interrupt(); state.start(raw); choose.isEnabled=false
        return false
    }
    private fun started(view:WebView,url:String) {
        if (web!==view || disposed) return
        interrupt(); choose.isEnabled=false
        if(!allowedRequest(url)) { state.clear(); view.stopLoading(); blocked(); return }
        state.start(url)
        status.text=tr("Открываем сайт…","Opening site…")
    }
    private fun historyChanged(view:WebView,url:String) {
        if(web!==view || !available() || !allowedRequest(url)) return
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
            if(!address.hasFocus()) address.setText("https://"+display)
            status.text=display
            choose.isEnabled=true
        }
    }
    private fun failed(view:WebView,url:String) {
        if(web!==view || disposed || !state.fail(url)) return
        interrupt(); choose.isEnabled=false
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
                if(objectValue.optBoolean("protected",false)) state.blockResume()
                val choices=objectValue.getJSONArray("urls")
                if(choices.length()>8) return@runCatching emptyList<String>()
                (0 until choices.length()).mapNotNull {
                    KadrRemoteUrls.candidate(ticket.page,choices.optString(it))?.toASCIIString()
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
        fun handoff(index:Int) {
            if(!current() || index !in urls.indices) return
            val media=KadrRemoteUrls.candidate(page,urls[index])?.toASCIIString() ?: return
            interrupt()
            onCandidate(page,media)
        }
        val site=safePage(page)?.host ?: return
        val builder=AlertDialog.Builder(activity).setNegativeButton(tr("Отмена","Cancel"),null)
        if(urls.size==1) {
            builder.setTitle(tr("Открыть видео в Kadr?","Open this video in Kadr?"))
                .setMessage(site+" · "+kind(urls[0]))
                .setPositiveButton(tr("Открыть в плеере","Open in player")) { _,_ -> handoff(0) }
        } else {
            builder.setTitle(tr("Выберите видео","Choose video"))
                .setItems(urls.mapIndexed { i,s -> tr("Видео ","Video ")+(i+1)+" · "+kind(s)+" · "+site }.toTypedArray()) { _,i -> handoff(i) }
        }
        if(current() && !activity.isFinishing && !activity.isDestroyed) dialog=builder.show()
    }
    private fun kind(url:String) = if(URI(url).path.endsWith(".m3u8",true)) "HLS" else "MP4"

    /** Returns false at the top level; host then closes this screen. */
    fun handleBack():Boolean {
        val live=web ?: return false
        if(!available() || !live.canGoBack()) return false
        interrupt(); state.clear(); choose.isEnabled=false
        live.goBack(); return true
    }
    fun pauseBrowser() {
        if(disposed || !active) return
        val last=if(available()) state.forResume(web?.url) else null
        active=false; interrupt()
        // stopLoading()/onPause() alone do not stop all JS, media and outstanding page traffic.
        // Keep only a committed non-protected URL, never the contents/credentials or a grant.
        if (web!=null) {
            dropWeb(); savedPage=last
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
        active=false; interrupt(); forgetPage(); dropWeb(); blocked()
    }
    fun resumeBrowser() {
        if(disposed) return
        active=true
        if(!available()) { forgetPage(); blocked(); return }
        web?.let { it.onResume(); choose.isEnabled=state.ticket(it.url)!=null }
    }
    private fun dropWeb(crashed:Boolean=false) {
        val old=web
        web=null; realm=null; host=null; state.clear(); choose.isEnabled=false
        idle.visibility=View.VISIBLE
        if(old!=null) {
            body.removeView(old)
            if(!crashed) {
                old.settings.blockNetworkLoads=true
                old.stopLoading()
                old.onPause()
            }
            old.destroy()
        }
    }
    fun dispose() {
        if(disposed) return
        disposed=true; active=false; interrupt(); forgetPage(); dropWeb()
        if (watching) runCatching { connectivity.unregisterNetworkCallback(changes) }
        watching=false
        mainHandler.removeCallbacksAndMessages(null)
    }
}
