package app.ladaniwa.kadr;

import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.OkHttpClient;

/** Pool closing can do real TLS I/O. Reserve capacity before opening a pool, never block its UI owner. */
final class KadrRemoteCleanup {
    private KadrRemoteCleanup(){}
    private static final int CAPACITY=8;
    private static final Semaphore slots=new Semaphore(CAPACITY);
    private static final ThreadPoolExecutor worker=new ThreadPoolExecutor(2,2,30,TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(CAPACITY),task->{
            Thread t=new Thread(task,"Kadr media network cleanup");
            t.setDaemon(true);
            return t;
        });
    static { worker.allowCoreThreadTimeOut(true); }

    static boolean reserve(){return slots.tryAcquire();}
    static void abandonSlot(){slots.release();}
    static Future<?> release(List<Call> calls,OkHttpClient pool){
        if(pool==null)return CompletableFuture.completedFuture(null); // no pool means no tracked calls
        // The pool has a reserved slot. At most CAPACITY live or draining pools exist;
        // each detaches once, so there is always space without caller-runs or dropping cleanup.
        return worker.submit(()->{
            try {
                for(Call call:calls)try{call.cancel();}catch(RuntimeException ignored){}
                try{pool.dispatcher().cancelAll();}finally{pool.connectionPool().evictAll();}
            } finally {abandonSlot();}
        });
    }
}
