package app.ladaniwa.kadr;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import okhttp3.*;
import org.junit.Test;
import static org.junit.Assert.*;

public final class KadrRemoteBoundaryTest {
    private final String origin="https://watch.example.org";
    private final AtomicInteger reached=new AtomicInteger();
    private final AtomicBoolean allowed=new AtomicBoolean(true);
    private final AtomicReference<Request> sent=new AtomicReference<>();
    private OkHttpClient fixture(int code,String range) {
        return fixture(code,range,KadrRemoteOrigins.single(origin));
    }
    private OkHttpClient fixture(int code,String range,KadrRemoteOrigins scope) {
        return fixture(code,range,scope,new String[0]);
    }
    private OkHttpClient fixture(int code,String range,KadrRemoteOrigins scope,String... contentTypes) {
        return new OkHttpClient.Builder().addInterceptor(new KadrRemoteBoundary(scope,()->{
            if(!allowed.get()) throw new KadrRemoteFailure("metered");
        })).addInterceptor(chain->{
            reached.incrementAndGet(); sent.set(chain.request());
            Response.Builder b=new Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1)
                .code(code).message("fixture").body(ResponseBody.create(null,new byte[]{1,2,3}));
            for(String type:contentTypes)if(type!=null)b.addHeader("Content-Type",type);
            if(range!=null)b.header("Content-Range",range);
            if(code==302)b.header("Location","https://bad.example.org/secret");
            return b.build();
        }).build(); // The terminal in-memory response never resolves a host or opens a socket.
    }
    @Test public void extensionlessRootMustConfirmDeclaredMimeAfterOneApprovedGet() throws Exception {
        String root="https://media.example.org:443/fixtures/playlist";
        String cdn="https://media.example.org";
        Set<String> grant=Set.of(origin,cdn);
        assertThrows(IllegalArgumentException.class,()->KadrRemoteOrigins.approved(origin,root,"application/x-mpegurl",Set.of(origin)));
        KadrRemoteOrigins scope=KadrRemoteOrigins.approved(origin,root,"application/x-mpegurl",grant);
        Request playlist=new Request.Builder().url(cdn+"/fixtures/playlist").build();
        try(Response ok=fixture(200,null,scope,"Application/Vnd.Apple.Mpegurl; charset=utf-8").newCall(playlist).execute()){
            assertEquals(3,ok.body().bytes().length);
        }
        assertEquals(1,reached.get());
        for(String wrong:new String[]{"video/mp4","text/html","application/octet-stream",null}) {
            IOException e=denied(fixture(200,null,scope,wrong),playlist);
            assertEquals("unsupported_type",e.getMessage());
            assertFalse(KadrRemoteFailure.mayRetry(e,1));
        }
        assertEquals(5,reached.get());
        // The known root's HLS segments need not themselves advertise playlist MIME.
        try(Response ok=fixture(200,null,scope,"video/mp2t")
                .newCall(playlist.newBuilder().url(cdn+"/fixtures/seg.ts").build()).execute()){
            assertEquals(200,ok.code());
        }
        // Ordinary status errors retain their own reason regardless of server error-page MIME.
        assertEquals("http_404",denied(fixture(404,null,scope,"text/html"),playlist).getMessage());
        assertEquals("origin_consent_required",denied(fixture(200,null,scope,"application/x-mpegurl"),
            playlist.newBuilder().url("https://unknown.example.org/fixtures/playlist").build()).getMessage());
        assertEquals(7,reached.get());
    }

    @Test public void extensionlessMp4RequiresUnambiguousTypeOnEachRange() throws Exception {
        String media=origin+"/media/clip";
        KadrRemoteOrigins scope=KadrRemoteOrigins.approved(origin,media,"video/mp4",Set.of(origin));
        Request seek=new Request.Builder().url(media).header("Range","bytes=8-10").build();
        try(Response ok=fixture(206,"bytes 8-10/20",scope,"video/mp4; codecs=\"avc1,mp4a\"").newCall(seek).execute()){
            assertEquals(3,ok.body().bytes().length);
        }
        assertEquals("unsupported_type",denied(fixture(206,"bytes 8-10/20",scope,"video/mp4","text/html"),seek).getMessage());
        assertEquals("unsupported_type",denied(fixture(206,"bytes 8-10/20",scope,"video/mp4; charset=utf-8, text/html"),seek).getMessage());
        assertEquals("range",denied(fixture(200,null,scope,"video/mp4"),seek).getMessage());
    }
    @Test public void approvedCdnRequestsAreScopedAndNeverInheritBrowserCredentials() throws Exception {
        String cdn="https://media.example.org/dir/master.m3u8";
        KadrRemoteOrigins scope=KadrRemoteOrigins.approved(origin,cdn,Set.of(origin,"https://media.example.org"));
        OkHttpClient client=fixture(200,null,scope);
        String url=URI.create(cdn).resolve("seg.ts?q=abc%2Bdef").toString();
        Request r=new Request.Builder().url(url)
            .header("Referer",origin+"/private").header("Origin",origin)
            .header("Cookie","sample").header("Authorization","sample").header("X-Sample","private").build();
        try(Response response=client.newCall(r).execute()){
            assertEquals(200,response.code());assertEquals(url,sent.get().url().toString());
            assertNull(sent.get().header("Referer"));assertNull(sent.get().header("Origin"));
            assertNull(sent.get().header("Cookie"));assertNull(sent.get().header("Authorization"));assertNull(sent.get().header("X-Sample"));
        }
        assertEquals("origin_consent_required",denied(client,r.newBuilder().url("https://third.example.org/seg.ts").build()).getMessage());
        assertEquals(1,reached.get());
        assertEquals("redirect",denied(fixture(302,null,scope),r).getMessage());
        allowed.set(false);
        assertEquals("metered",denied(client,r).getMessage());
        assertEquals(2,reached.get());
    }
    @Test public void stripsAllCallerHeadersExceptValidatedRange() throws Exception {
        Request r=new Request.Builder().url(origin+"/x").header("Range","bytes=8-10")
            .header("Authorization","dummy").header("Referer","https://else.example.org/")
            .header("Cookie","private").header("X-Custom","never").build();
        try(Response response=fixture(206,"bytes 8-10/20").newCall(r).execute()) {
            assertEquals(206,response.code()); assertEquals("bytes=8-10",sent.get().header("Range"));
            assertEquals("identity",sent.get().header("Accept-Encoding")); assertNull(sent.get().header("Cookie"));
            assertNull(sent.get().header("X-Custom")); assertNull(sent.get().header("Authorization")); assertNull(sent.get().header("Referer"));
        }
    }
    @Test public void consentMethodAndScopeMustPassBeforeAnyRequest() {
        Request base=new Request.Builder().url(origin+"/v").build();
        denied(fixture(200,null), base.newBuilder().url("https://other.example.org/p?secret=aaa").build());
        denied(fixture(200,null), base.newBuilder().method("POST",RequestBody.create(null,new byte[0])).build());
        denied(fixture(200,null), base.newBuilder().header("Range","bytes=10-,12-20").build());
        allowed.set(false); denied(fixture(200,null),base); assertEquals(0,reached.get());
    }
    @Test public void redirectsAndNonzeroIgnoredRangeDoNotReadOrRetry() {
        Request r=new Request.Builder().url(origin+"/v?secret=aaa").build();
        assertEquals("redirect",denied(fixture(302,null),r).getMessage());
        assertEquals(1,reached.get());
        assertEquals("range",denied(fixture(200,null),r.newBuilder().header("Range","bytes=999999-").build()).getMessage());
        assertEquals(2,reached.get());
    }
    @Test public void rangeEndAndMedia3SeekExactlyToEofAreRespected() throws Exception {
        Request r=new Request.Builder().url(origin+"/v").header("Range","bytes=8-10").build();
        assertEquals("range",denied(fixture(206,"bytes 8-20/30"),r).getMessage());
        try(Response eof=fixture(416,"bytes */8").newCall(r).execute()){assertEquals(416,eof.code());}
        assertEquals("http_416",denied(fixture(416,"bytes */7"),r).getMessage());
    }
    @Test public void clearHlsAllowedButNeitherKeyNorDrmPlaylistIsHandedToParser() throws Exception {
        KadrRemoteBoundary.clearPlaylist("#EXTM3U\n#EXT-X-KEY:METHOD=NONE\nclip.ts".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        for(String tag:new String[]{"#EXT-X-KEY:METHOD=AES-128,URI=hidden","#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI=hidden"}) {
            try {KadrRemoteBoundary.clearPlaylist(("#EXTM3U\r\n"+tag+"\r\nclip.ts").getBytes(java.nio.charset.StandardCharsets.UTF_8));fail();}
            catch(KadrRemoteFailure e){assertEquals("protected_media",e.getMessage());}
        }
    }
    @Test public void parserExceptionsCannotCarrySourceTextEvenForMalformedNumericFields() throws Exception {
        byte[] bytes="#EXTM3U".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        String signed="https://watch.example.org/secret?signature=hidden";
        for(boolean checked:new boolean[]{true,false}){
            try {KadrRemoteBoundary.decoded(bytes,b->{if(checked)throw new IOException(signed);throw new NumberFormatException(signed);});fail();}
            catch(KadrRemoteFailure e){assertEquals("manifest",e.getMessage());assertNull(e.getCause());assertEquals(0,e.getSuppressed().length);}
        }
    }
    @Test public void transientErrorsAreBoundedButDenialIsTerminal() {
        assertTrue(KadrRemoteFailure.mayRetry(new IOException("transport"),1));
        assertTrue(KadrRemoteFailure.mayRetry(new IOException("transport"),2));
        assertFalse(KadrRemoteFailure.mayRetry(new IOException("transport"),3));
        assertFalse(KadrRemoteFailure.mayRetry(new IOException("wrapper",new KadrRemoteFailure("metered")),1));
    }
    @Test public void bodyCapAppliesWithUnknownLengthAndConsentDuringRead() throws Exception {
        assertArrayEquals(new byte[]{1,2},KadrRemoteBoundary.readBounded(new ByteArrayInputStream(new byte[]{1,2}),2,()->{}));
        try {KadrRemoteBoundary.readBounded(new ByteArrayInputStream(new byte[30]),10,()->{});fail();}
        catch(KadrRemoteFailure e){assertEquals("too_large",e.getMessage());}
        try {KadrRemoteBoundary.readBounded(new ByteArrayInputStream(new byte[30]),30,()->{throw new KadrRemoteFailure("closed");});fail();}
        catch(KadrRemoteFailure e){assertEquals("closed",e.getMessage());}
    }
    private IOException denied(OkHttpClient c,Request q) {
        try(Response unused=c.newCall(q).execute()){throw new AssertionError("request unexpectedly allowed");}
        catch(IOException ex){assertFalse(ex.toString().contains("secret"));return ex;}
    }
}
