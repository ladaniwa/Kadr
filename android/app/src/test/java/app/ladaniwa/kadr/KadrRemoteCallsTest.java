package app.ladaniwa.kadr;

import okhttp3.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import static org.junit.Assert.*;

public final class KadrRemoteCallsTest {
    private final OkHttpClient local=new OkHttpClient.Builder().addInterceptor(chain->
        new Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1)
          .code(200).message("fixture").body(ResponseBody.create(null,new byte[]{1,2,3})).build()
    ).build();
    private Call call(){return local.newCall(new Request.Builder().url("https://example.org/movie.mp4").build());}

    @Test public void cancellationReachesOpenResponseAfterDispatcherDropsCall()throws Exception {
        KadrRemoteCalls registry=new KadrRemoteCalls();
        Call active=registry.track(call());
        try(Response response=active.execute()){
            assertEquals(0,local.dispatcher().runningCallsCount());
            assertFalse(active.isCanceled());
            assertTrue(KadrRemoteCleanup.reserve());
            KadrRemoteCleanup.release(registry.detach(false),local).get(4,TimeUnit.SECONDS);
            assertTrue(active.isCanceled());
        }
        assertFalse(registry.track(call()).isCanceled()); // another permitted path may connect
        assertTrue(KadrRemoteCleanup.reserve());
        KadrRemoteCleanup.release(registry.detach(true),local).get(4,TimeUnit.SECONDS);
    }
    @Test public void normalCompletionForgetsCallAndCloseRejectsLateRegistration() throws Exception {
        KadrRemoteCalls registry=new KadrRemoteCalls();
        Call completed=registry.track(call());
        registry.forget(completed);
        Call active=registry.track(call());
        assertTrue(KadrRemoteCleanup.reserve());
        KadrRemoteCleanup.release(registry.detach(true),local).get(4,TimeUnit.SECONDS);
        assertFalse(completed.isCanceled());
        assertTrue(active.isCanceled());
        assertTrue(registry.track(call()).isCanceled());
    }

    @Test public void poolAdmissionIsBoundedBeforeAllocatingNetworkResources() {
        int held=0;
        try {
            for(int i=0;i<8;i++){assertTrue(KadrRemoteCleanup.reserve());held++;}
            assertFalse(KadrRemoteCleanup.reserve());
        } finally {while(held-->0)KadrRemoteCleanup.abandonSlot();}
    }

    @Test public void logicalCloseRejectsStaleCallsWithoutWaitingForBlockingCancellation() throws Exception {
        CountDownLatch entered=new CountDownLatch(1), unblock=new CountDownLatch(1);
        AtomicReference<Thread> cancelledOn=new AtomicReference<>();
        Thread caller=Thread.currentThread();
        OkHttpClient fixture=local.newBuilder().eventListener(new EventListener(){
            @Override public void canceled(Call call){
                cancelledOn.set(Thread.currentThread());entered.countDown();
                try{if(!unblock.await(4,TimeUnit.SECONDS))throw new AssertionError("cleanup never resumed");}
                catch(InterruptedException e){Thread.currentThread().interrupt();throw new AssertionError(e);}
            }
        }).build();
        KadrRemoteCalls registry=new KadrRemoteCalls();
        Call active=registry.track(fixture.newCall(new Request.Builder().url("https://example.org/movie.mp4").build()));
        assertTrue(KadrRemoteCleanup.reserve());
        Future<?> cleanup=KadrRemoteCleanup.release(registry.detach(true),fixture);
        try {
            assertTrue(entered.await(2,TimeUnit.SECONDS));
            assertNotEquals(caller,cancelledOn.get());
            assertTrue(cancelledOn.get().isDaemon());
            assertTrue(registry.track(call()).isCanceled()); // closed before slow socket cleanup ends
            assertFalse(cleanup.isDone()); // caller was not blocked by cleanup
        } finally {unblock.countDown();}
        cleanup.get(4,TimeUnit.SECONDS);
        assertTrue(active.isCanceled());
    }
}
