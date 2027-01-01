package app.ladaniwa.kadr;

import okhttp3.*;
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
            registry.cancelAll();
            assertTrue(active.isCanceled());
        }
        assertFalse(registry.track(call()).isCanceled()); // another permitted path may connect
        registry.close();
    }
    @Test public void normalCompletionForgetsCallAndCloseRejectsLateRegistration() {
        KadrRemoteCalls registry=new KadrRemoteCalls();
        Call completed=registry.track(call());
        registry.forget(completed);
        Call active=registry.track(call());
        registry.close();
        assertFalse(completed.isCanceled());
        assertTrue(active.isCanceled());
        assertTrue(registry.track(call()).isCanceled());
    }
}
