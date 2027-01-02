package app.ladaniwa.kadr

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.view.View
import android.view.MotionEvent
import android.view.KeyEvent
import android.webkit.*
import java.io.ByteArrayInputStream
import java.net.InetAddress

/** Actual remote browsing in an ordinary, separately-created WebView. Never reuse PanelHost/web,
 * install a JS interface/listener/asset loader, synthesize credentials, or read response bodies.
 * WebView owns its platform DNS/TLS; native playback applies its own, stricter transport policy.
 */
internal object RemoteWeb {
    private fun denied()=WebResourceResponse("text/plain","utf-8",403,"Blocked",
        mapOf("Cache-Control" to "no-store"),ByteArrayInputStream(byteArrayOf()))

    @SuppressLint("SetJavaScriptEnabled")
    fun create(context: Context, allowed:(String,String,Boolean)->Boolean,
               navigate:(WebView,String,Boolean,Boolean,Boolean)->Boolean,
               started:(WebView,String)->Unit,committed:(WebView,String)->Unit,history:(WebView,String)->Unit,
               failed:(WebView,String)->Unit,gone:(WebView)->Unit,
               pageHost:()->String?,filterEnabled:()->Boolean,interacted:(WebView)->Unit):WebView {
        val web=object:WebView(context) {
            override fun dispatchTouchEvent(event:MotionEvent):Boolean {
                val handled=super.dispatchTouchEvent(event)
                if(event.actionMasked==MotionEvent.ACTION_UP) interacted(this)
                return handled
            }
            override fun dispatchKeyEvent(event:KeyEvent):Boolean {
                val handled=super.dispatchKeyEvent(event)
                if(event.action==KeyEvent.ACTION_UP) interacted(this)
                return handled
            }
        }
        try { return web.apply {
            tag="remote-web"
            isSaveEnabled=false
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            settings.apply {
                javaScriptEnabled=true // A source can be a real first-party JS web application.
                javaScriptCanOpenWindowsAutomatically=false
                setSupportMultipleWindows(true) // reject popup rather than replacing this document
                allowFileAccess=false; allowContentAccess=false
                @Suppress("DEPRECATION") setAllowFileAccessFromFileURLs(false)
                @Suppress("DEPRECATION") setAllowUniversalAccessFromFileURLs(false)
                mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
                safeBrowsingEnabled=true
                setGeolocationEnabled(false); domStorageEnabled=true
                cacheMode=WebSettings.LOAD_NO_CACHE
                mediaPlaybackRequiresUserGesture=true
                builtInZoomControls=true; displayZoomControls=false
            }
            // Normal first-party WebView sessions, including server-set persistent cookies.
            // No app code reads, serializes, modifies or sends them to the native player.
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this,false)
            // WebView service workers can outlive the View. The other app WebView is an
            // intentionally offline panel; neither origin should make background worker requests.
            ServiceWorkerController.getInstance().serviceWorkerWebSettings.apply {
                blockNetworkLoads=true; allowFileAccess=false; allowContentAccess=false
            }
            setDownloadListener { _,_,_,_,_ -> /* Never download or launch an external handler. */ }
            webChromeClient=object:WebChromeClient() {
                override fun onPermissionRequest(request:PermissionRequest) { request.deny() }
                override fun onGeolocationPermissionsShowPrompt(origin:String,callback:GeolocationPermissions.Callback) {
                    callback.invoke(origin,false,false)
                }
                override fun onShowFileChooser(web:WebView,callback:ValueCallback<Array<Uri>>,params:FileChooserParams):Boolean {
                    callback.onReceiveValue(null); return true
                }
                override fun onCreateWindow(view:WebView,isDialog:Boolean,isUserGesture:Boolean,result:android.os.Message)=false
                // Ordinary page dialogs use WebView's origin-labelled default implementation.
                // No conversion into native source approvals.
            }
            webViewClient=object:WebViewClient() {
                override fun shouldOverrideUrlLoading(view:WebView,r:WebResourceRequest):Boolean {
                    // Android does not deliver form POST to shouldOverrideUrlLoading. The
                    // admission gate below still checks its actual destination; never replay it.
                    if(r.method!="GET") return !allowed(r.url.toString(),r.method,r.isForMainFrame)
                    return navigate(view,r.url.toString(),r.isForMainFrame,r.hasGesture(),r.isRedirect)
                }
                override fun shouldInterceptRequest(view:WebView,r:WebResourceRequest):WebResourceResponse? {
                    // Runs on the WebView IO thread: the host grant must be safe to query here.
                    val raw=r.url.toString()
                    if(!allowed(raw,r.method,r.isForMainFrame)) return denied()
                    val host=KadrRemoteUrls.page(raw.substringBefore('#'))?.host ?: return denied()
                    // Trusted UI-thread snapshot, never query the WebView from this thread.
                    if(BrowserAdRules.shouldBlock(filterEnabled(),pageHost(),host,r.method,r.isForMainFrame))
                        return denied()
                    // Admission check on the WebView IO thread. Platform DNS provides its cache;
                    // WebView makes the actual TLS connection. This is NOT socket-level pinning.
                    val public=runCatching { KadrRemoteUrls.publicAnswers(InetAddress.getAllByName(host).toList()) }.getOrDefault(false)
                    return if(public && allowed(raw,r.method,r.isForMainFrame)) null else denied()
                }
                override fun onPageStarted(view:WebView,url:String,icon:Bitmap?)=started(view,url)
                // "finished" alone does not mean the old document is no longer being drawn.
                override fun onPageCommitVisible(view:WebView,url:String)=committed(view,url)
                override fun doUpdateVisitedHistory(view:WebView,url:String,reload:Boolean) {
                    if (!reload) history(view,url)
                }
                override fun onReceivedError(view:WebView,r:WebResourceRequest,e:WebResourceError) {
                    if(r.isForMainFrame) failed(view,r.url.toString())
                }
                override fun onReceivedHttpError(view:WebView,r:WebResourceRequest,res:WebResourceResponse) {
                    if(r.isForMainFrame) failed(view,r.url.toString())
                }
                override fun onFormResubmission(view:WebView,dontResend:android.os.Message,resend:android.os.Message) {
                    dontResend.sendToTarget() // no implicit repeat of a credential-bearing POST
                }
                override fun onReceivedHttpAuthRequest(view:WebView,handler:HttpAuthHandler,host:String,realm:String)=handler.cancel()
                override fun onReceivedClientCertRequest(view:WebView,request:ClientCertRequest)=request.cancel()
                override fun onReceivedSslError(view:WebView,handler:SslErrorHandler,error:SslError) {
                    handler.cancel()
                }
                override fun onRenderProcessGone(view:WebView,detail:RenderProcessGoneDetail):Boolean {
                    gone(view); return true
                }
            }
        } } catch (e:RuntimeException) {
            web.destroy()
            throw e
        }
    }
}
