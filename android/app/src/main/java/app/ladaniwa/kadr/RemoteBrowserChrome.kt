package app.ladaniwa.kadr

import android.animation.ValueAnimator
import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Build
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.text.TextUtils
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.TextView
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Trusted browser chrome outside the site, not a WebView overlay. The host owns all permissions,
 * committed-document state and system/IME insets. Merely rendering this bar never navigates. */
internal class RemoteBrowserChrome(
    context:Context, private val russian:Boolean, private val onClose:()->Unit,
    private val onOpen:(String)->Unit, private val onBack:()->Unit,
    private val onForward:()->Unit, private val onReload:()->Unit, private val onHandoff:()->Unit
): LinearLayout(context) {
    private fun tr(ru:String,en:String)=if(russian) ru else en
    private fun dp(v:Int)=(v*resources.displayMetrics.density).roundToInt()
    private val night=resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    private val palette=ChromeColors.forContext(context,night)
    val surfaceColor:Int get()=palette.surface
    val inkColor:Int get()=palette.ink
    private val nativeTheme=ContextThemeWrapper(context,if(night) android.R.style.Theme_Material_NoActionBar else android.R.style.Theme_Material_Light_NoActionBar)
    private val row=LinearLayout(context)
    private val pod=LinearLayout(context)
    val address=EditText(nativeTheme)
    private val notice=TextView(context)
    private var canBack=false
    private var canForward=false
    private var canReload=false
    private var candidate=false
    private var canonical=""
    private var settingText=false
    private var widthDp=resources.configuration.screenWidthDp.coerceAtLeast(240)
    private var popup:PopupMenu?=null
    private fun editing()=address.hasFocus() || address.text.toString()!=canonical
    private fun shape(color:Int,radius:Int)=GradientDrawable().apply {
        cornerRadius=dp(radius).toFloat(); setColor(color)
    }
    private fun states(color:Int,radius:Int)=StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_focused),shape(color,radius).apply { setStroke(dp(2),palette.accentInk) })
        addState(intArrayOf(),shape(color,radius))
    }
    private fun touch(color:Int,radius:Int)=RippleDrawable(
        ColorStateList.valueOf((palette.ink and 0x00ffffff) or 0x26000000),
        states(color,radius),shape(Color.WHITE,radius)
    )
    private fun icon(mark:BrowserMark,pixels:Int=dp(22),ink:Int=palette.ink)=
        BrowserChromeIcon(mark,ink,pixels).apply { isAutoMirrored=mark in listOf(BrowserMark.BACK,BrowserMark.FORWARD,BrowserMark.ENTER) }
    private fun button(key:String,label:String,mark:BrowserMark,action:()->Unit)=ImageButton(nativeTheme).apply {
        tag=key; contentDescription=label; tooltipText=label
        setImageDrawable(icon(mark)); scaleType=ImageView.ScaleType.CENTER
        setPadding(0,0,0,0); background=touch(Color.TRANSPARENT,24)
        isFocusable=true; setOnClickListener { action() }
    }
    private val close=button("remote-close",tr("Закрыть сайт","Close site"),BrowserMark.CLOSE,onClose)
    private val back=button("remote-back",tr("Назад","Back"),BrowserMark.BACK) { if(canBack) onBack() }
    private val forward=button("remote-forward",tr("Вперёд","Forward"),BrowserMark.FORWARD) { if(canForward) onForward() }
    private val menu=button("remote-menu",tr("Действия со страницей","Page actions"),BrowserMark.MORE,::showNavigation)
    private val go=button("remote-go",tr("Открыть адрес","Open address"),BrowserMark.ENTER,::submit)
    private val reload=button("remote-reload",tr("Обновить страницу","Reload page"),BrowserMark.RELOAD) { if(canReload) onReload() }
    private val media=object:LinearLayout(context) {
        override fun onInitializeAccessibilityNodeInfo(info:AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(info); info.className=android.widget.Button::class.java.name
        }
    }
    private val mediaLabel=TextView(context)
    private fun submit() { val raw=address.text.toString(); if(raw.isNotBlank()) onOpen(raw) }

    init {
        orientation=VERTICAL; isSaveEnabled=false; isSaveFromParentEnabled=false
        importantForAutofill=IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        setBackgroundColor(surfaceColor)
        row.orientation=HORIZONTAL; row.gravity=Gravity.CENTER_VERTICAL
        row.setPadding(dp(6),dp(4),dp(6),dp(4))
        addView(row,LayoutParams(-1,-2))
        listOf(menu,close,back,forward).forEach { row.addView(it,dp(48),dp(48)) }
        pod.gravity=Gravity.CENTER_VERTICAL
        pod.background=shape(palette.pod,24); pod.minimumHeight=dp(48)
        row.addView(pod,LayoutParams(0,-2,1f))
        address.apply {
            tag="remote-address"; isSaveEnabled=false; isSaveFromParentEnabled=false
            importantForAutofill=IMPORTANT_FOR_AUTOFILL_NO
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setSingleLine(true)
            imeOptions=EditorInfo.IME_ACTION_GO or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            filters=arrayOf(InputFilter.LengthFilter(4096))
            hint=tr("Адрес сайта","Site address"); contentDescription=tr("Адрес сайта или видео","Site or video address")
            textDirection=TEXT_DIRECTION_LTR; gravity=Gravity.START or Gravity.CENTER_VERTICAL
            setTextSize(16f); setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL))
            setTextColor(inkColor); setHintTextColor(palette.muted)
            highlightColor=(palette.accentInk and 0x00ffffff) or 0x4d000000
            background=null; minimumWidth=0; minimumHeight=dp(48)
            setPaddingRelative(dp(12),dp(3),0,dp(3))
            setSelectAllOnFocus(true)
            setOnEditorActionListener { _,action,event ->
                val enter=event?.keyCode==KeyEvent.KEYCODE_ENTER || event?.keyCode==KeyEvent.KEYCODE_NUMPAD_ENTER
                when {
                    enter -> { if(event?.action==KeyEvent.ACTION_DOWN && event.repeatCount==0) submit(); true }
                    action==EditorInfo.IME_ACTION_GO -> { submit(); true }
                    else -> false
                }
            }
        }
        pod.addView(address,LayoutParams(0,-2,1f)); pod.addView(go,dp(48),dp(48)); pod.addView(reload,dp(48),dp(48))
        mediaLabel.apply {
            text=tr("В Kadr","Play"); setTextColor(palette.accentInk); setTextSize(14f)
            typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
            setSingleLine(true); ellipsize=TextUtils.TruncateAt.END
            importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        media.apply {
            tag="remote-check"; orientation=HORIZONTAL; gravity=Gravity.CENTER
            contentDescription=tr("Открыть видео в Kadr","Open video in Kadr"); tooltipText=contentDescription
            background=touch(palette.accent,16); isFocusable=true
            val screen=ImageView(context).apply {
                setImageDrawable(icon(BrowserMark.SCREEN,dp(22),palette.accentInk))
                importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            addView(screen,dp(22),dp(22))
            addView(mediaLabel,LayoutParams(-2,-2).apply { marginStart=dp(6) })
            setOnClickListener { if(candidate && !editing()) onHandoff() }
        }
        row.addView(media,LayoutParams(dp(48),dp(48)).apply { marginStart=dp(4) })
        notice.apply {
            tag="remote-status"; visibility=GONE
            setTextColor(palette.ink); setTextSize(14f); gravity=Gravity.CENTER_VERTICAL
            setPaddingRelative(dp(12),dp(7),dp(12),dp(7))
            background=shape(palette.pod,12); accessibilityLiveRegion=ACCESSIBILITY_LIVE_REGION_POLITE
            setCompoundDrawablesRelativeWithIntrinsicBounds(icon(BrowserMark.INFO,dp(18),palette.muted),null,null,null)
            compoundDrawablePadding=dp(9)
        }
        addView(notice,LayoutParams(-1,-2).apply { setMargins(dp(10),0,dp(10),dp(6)) })
        address.setOnFocusChangeListener { _,focused ->
            pod.background=shape(palette.pod,24).apply { if(focused) setStroke(dp(2),palette.accentInk) }
            refresh()
        }
        address.addTextChangedListener(object:TextWatcher {
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int) {}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int) { if(!settingText) refresh() }
            override fun afterTextChanged(s:Editable?) {}
        })
        refresh()
    }

    /** No paths, fragments, account info, document titles or signed queries in the committed bar. */
    fun setAddress(origin:String?) {
        val safe=origin?.let(RemoteBrowsingPolicy::input)?.let(RemoteBrowsingPolicy::origin).orEmpty().removePrefix("https://")
        canonical=safe
        settingText=true
        try { if(address.text.toString()!=safe) address.setText(safe) } finally { settingText=false }
        refresh()
    }
    fun setNavigation(canBack:Boolean,canForward:Boolean,canReload:Boolean) {
        this.canBack=canBack; this.canForward=canForward; this.canReload=canReload; refresh()
    }
    fun setCandidateAvailable(available:Boolean) {
        val fresh=available && !candidate
        candidate=available; refresh()
        if(fresh && media.isShown && media.isLaidOut && ValueAnimator.areAnimatorsEnabled()) {
            media.animate().cancel(); media.alpha=.65f; media.animate().alpha(1f).setDuration(120).start()
        } else if(!available) { media.animate().cancel(); media.alpha=1f }
    }
    fun setNotice(text:CharSequence?) {
        if(notice.text!=text) notice.text=text
        notice.visibility=if(text.isNullOrBlank()) GONE else VISIBLE
    }
    private fun enabled(v:View,show:Boolean) {
        v.isEnabled=show; v.visibility=if(show) VISIBLE else GONE
    }
    private fun refresh() {
        val edit=editing()
        val labelWidth=ceil(mediaLabel.paint.measureText(mediaLabel.text.toString())/resources.displayMetrics.density).toInt()+52
        val layout=BrowserBarLayout.of(widthDp,canBack,canForward,candidate,edit,resources.configuration.fontScale,labelWidth)
        enabled(close,layout.close); enabled(back,layout.back); enabled(forward,layout.forward); enabled(menu,layout.menu)
        enabled(go,(edit||!canReload) && address.text.isNotBlank())
        enabled(reload,!edit && canReload)
        enabled(media,layout.mediaWidth>0)
        mediaLabel.visibility=if(layout.mediaWidth>48) VISIBLE else GONE
        if(layout.mediaWidth>0 && media.layoutParams.width!=dp(layout.mediaWidth)) {
            media.layoutParams=media.layoutParams.apply { width=dp(layout.mediaWidth) }
        }
        if(!layout.menu) popup?.dismiss()
    }
    override fun onMeasure(widthMeasureSpec:Int,heightMeasureSpec:Int) {
        val available=(MeasureSpec.getSize(widthMeasureSpec)/resources.displayMetrics.density).toInt()
        if(available>0 && available!=widthDp) { widthDp=available; refresh() }
        super.onMeasure(widthMeasureSpec,heightMeasureSpec)
    }
    private fun showNavigation() {
        popup?.dismiss()
        val p=PopupMenu(nativeTheme,menu)
        fun item(v:View,action:()->Unit) { p.menu.add(v.contentDescription).setOnMenuItemClickListener { action(); true } }
        if(canBack) item(back) { if(canBack) onBack() }
        if(canForward) item(forward) { if(canForward) onForward() }
        item(close,onClose)
        p.setOnDismissListener { if(popup===p) popup=null }; popup=p; p.show()
    }
    override fun onDetachedFromWindow() {
        popup?.dismiss(); media.animate().cancel(); super.onDetachedFromWindow()
    }
}

/** Matches Kadr’s day/night projector palette on older Android, system tonal roles on 12+. */
private data class ChromeColors(val surface:Int,val pod:Int,val ink:Int,val muted:Int,val accent:Int,val accentInk:Int) {
    companion object {
        fun forContext(c:Context,night:Boolean):ChromeColors {
            if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.S) {
                fun sys(day:Int,dark:Int)=c.getColor(if(night) dark else day)
                return ChromeColors(
                    sys(android.R.color.system_neutral1_10,android.R.color.system_neutral1_900),
                    sys(android.R.color.system_neutral2_100,android.R.color.system_neutral2_800),
                    sys(android.R.color.system_neutral1_900,android.R.color.system_neutral1_50),
                    sys(android.R.color.system_neutral2_700,android.R.color.system_neutral2_200),
                    sys(android.R.color.system_accent1_100,android.R.color.system_accent1_800),
                    sys(android.R.color.system_accent1_900,android.R.color.system_accent1_100))
            }
            return if(night) ChromeColors(0xff101219.toInt(),0xff292c35.toInt(),0xfff2eff5.toInt(),
                0xffcdc9d2.toInt(),0xff66371f.toInt(),0xffffe2cf.toInt())
            else ChromeColors(0xfffbf8fa.toInt(),0xfff0ecef.toInt(),0xff1c1b21.toInt(),
                0xff4f494a.toInt(),0xffffdbc9.toInt(),0xff371708.toInt())
        }
    }
}
