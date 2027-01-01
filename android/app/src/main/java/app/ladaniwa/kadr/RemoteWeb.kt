package app.ladaniwa.kadr

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.view.View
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
    fun create(context: Context, allowed:(String)->Boolean,
               navigate:(WebView,String,Boolean,Boolean,Boolean)->Boolean,
               started:(WebView,String)->Unit,committed:(WebView,String)->Unit,history:(WebView,String)->Unit,
               failed:(WebView,String)->Unit,gone:(WebView)->Unit):WebView {
        val web=WebView(context)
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
                setGeolocationEnabled(false); domStorageEnabled=false
                cacheMode=WebSettings.LOAD_NO_CACHE
                mediaPlaybackRequiresUserGesture=true
                builtInZoomControls=true; displayZoomControls=false
            }
            // PanelHost already forbids cookies app-wide. Never turn that global setting on or
            // clear global site/panel history. No headers or browser session enter native playback.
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
                override fun onJsAlert(view:WebView,url:String,message:String,result:JsResult):Boolean { result.cancel();return true }
                override fun onJsConfirm(view:WebView,url:String,message:String,result:JsResult):Boolean { result.cancel();return true }
                override fun onJsPrompt(view:WebView,url:String,message:String,defaultValue:String,result:JsPromptResult):Boolean {
                    result.cancel();return true
                }
            }
            webViewClient=object:WebViewClient() {
                override fun shouldOverrideUrlLoading(view:WebView,r:WebResourceRequest):Boolean {
                    if(r.method!="GET") return true
                    return navigate(view,r.url.toString(),r.isForMainFrame,r.hasGesture(),r.isRedirect)
                }
                override fun shouldInterceptRequest(view:WebView,r:WebResourceRequest):WebResourceResponse? {
                    // Runs on the WebView IO thread: the host grant must be safe to query here.
                    if(r.method!="GET" && r.method!="HEAD") return denied()
                    val raw=r.url.toString()
                    if(!allowed(raw)) return denied()
                    val host=KadrRemoteUrls.page(raw)?.host ?: return denied()
                    // Admission check on the WebView IO thread. Platform DNS provides its cache;
                    // WebView makes the actual TLS connection. This is NOT socket-level pinning.
                    val public=runCatching { KadrRemoteUrls.publicAnswers(InetAddress.getAllByName(host).toList()) }.getOrDefault(false)
                    return if(public && allowed(raw)) null else denied()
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
