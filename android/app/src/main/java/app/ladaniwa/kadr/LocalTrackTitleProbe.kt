package app.ladaniwa.kadr

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.system.Os
import java.io.IOException
import java.lang.ref.WeakReference
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** Optional, non-blocking enrichment of a previously validated SAF item. Playback never waits for it. */
internal class LocalTrackTitleProbe(private var complete:((Mp4TrackCatalog)->Unit)?) {
    @Volatile private var live=true

    fun start(context:Context,uri:Uri) {
        if(uri.scheme!=ContentResolver.SCHEME_CONTENT) return
        launch(context.applicationContext,uri,WeakReference(this))
    }
    fun close() { live=false; complete=null }
    private fun finish(catalog:Mp4TrackCatalog) {
        val callback=complete
        close()
        callback?.invoke(catalog)
    }

    private companion object {
        val main=Handler(Looper.getMainLooper())
        // No work queue. Even a provider that never returns can't retain an Activity or exhaust threads.
        val workers=ThreadPoolExecutor(0,2,20L,TimeUnit.SECONDS,SynchronousQueue(),
            { task -> Thread(task,"Kadr local track headers").apply { isDaemon=true } })
        fun launch(context:Context,uri:Uri,weak:WeakReference<LocalTrackTitleProbe>) {
            try {
                workers.execute {
                    val deadline=SystemClock.elapsedRealtime()+2000L
                    fun valid()=weak.get()?.live==true && SystemClock.elapsedRealtime()<deadline
                    val catalog=try {
                        val resolver=context.contentResolver
                        val granted=valid() && resolver.persistedUriPermissions.any { it.isReadPermission && it.uri==uri }
                        if(!granted || !valid()) null else resolver.openAssetFileDescriptor(uri,"r")?.use { source ->
                            val start=source.startOffset; val size=source.length
                            if(start<0 || size<=0 || start>Long.MAX_VALUE-size ||
                                (start!=0L && source.declaredLength<0)) return@use null
                            Mp4TrackCatalog.read(size) { offset,dest ->
                                if(offset<0 || offset>size-dest.size) throw IOException()
                                var got=0
                                while(got<dest.size) {
                                    if(!valid()) throw IOException()
                                    val count=Os.pread(source.fileDescriptor,dest,got,dest.size-got,start+offset+got)
                                    if(count<=0) throw IOException()
                                    got+=count
                                }
                            }
                        }
                    } catch(_:Exception) { null } // optional; no name, file or error text leaves this path
                    main.post { weak.get()?.finish(catalog ?: Mp4TrackCatalog.EMPTY) }
                }
            } catch(_:RejectedExecutionException) { weak.get()?.finish(Mp4TrackCatalog.EMPTY) }
        }
    }
}
