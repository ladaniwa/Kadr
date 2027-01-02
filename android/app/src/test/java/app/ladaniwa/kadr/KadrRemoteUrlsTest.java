package app.ladaniwa.kadr;

import java.net.InetAddress;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.Set;
import java.util.HashSet;
import org.junit.Test;
import static org.junit.Assert.*;

public final class KadrRemoteUrlsTest {
    private static final String SITE = "https://watch.example.org/show/1";
    @Test public void declaredFormatRecognizesPublicExtensionlessSourceWithoutGuessing() {
        String hls="https://media.example.org/demo/playlist";
        String mp4="https://media.example.org/demo/clip";
        assertNull(KadrRemoteUrls.mediaCandidate(hls));
        assertEquals(URI.create(hls),KadrRemoteUrls.mediaCandidate(hls,"application/x-mpegURL"));
        assertEquals(URI.create(hls),KadrRemoteUrls.mediaCandidate(hls,"Application/Vnd.Apple.MpegUrl"));
        assertEquals(URI.create(mp4),KadrRemoteUrls.mediaCandidate(mp4,"video/mp4; codecs=avc1.42E01E"));
        assertNull(KadrRemoteUrls.mediaCandidate(hls,"application/octet-stream"));
        assertNull(KadrRemoteUrls.mediaCandidate(hls,"text/html"));
        assertNull(KadrRemoteUrls.mediaCandidate(hls,""));
        assertNull(KadrRemoteUrls.mediaCandidate(hls+".mp4","application/vnd.apple.mpegurl"));
        assertNull(KadrRemoteUrls.mediaCandidate(hls+".m3u8","video/mp4"));
        assertEquals(URI.create(hls+".M3U8"),KadrRemoteUrls.mediaCandidate(hls+".M3U8",""));
        assertEquals(URI.create(mp4+".MP4"),KadrRemoteUrls.mediaCandidate(mp4+".MP4","video/mp4"));
    }

    @Test public void typeDeclarationCannotTurnArbitraryNavigationIntoNewNativeSource() {
        String base="https://media.example.org";
        for(String path:new String[]{"","/","/watch.html","/clip/","/library%2fclip","/clip?x=1","/clip?",
                "/clip#part","/auth/clip","/stream/access_token/clip","/account","/private/clip","/../clip","//clip","/./clip"})
            assertNull(path,KadrRemoteUrls.mediaCandidate(base+path,"application/vnd.apple.mpegurl"));
        for(String url:new String[]{"http://media.example.org/clip","https://127.0.0.1/clip","https://media.example.org:444/clip"})
            assertNull(KadrRemoteUrls.mediaCandidate(url,"video/mp4"));
        assertNull(KadrRemoteUrls.mediaCandidate(base+"/clip","video/mp4\r\n"));
    }

    @Test public void acceptsOnlyBrowserAndPlayerCompatiblePublicHttps() {
        assertNotNull(KadrRemoteUrls.page(SITE));
        assertNotNull(KadrRemoteUrls.page("https://WATCH.example.org:443/a?x=1"));
        for (String input : new String[]{"", " https://watch.example.org", "http://watch.example.org/v",
            "https://user:pw@watch.example.org/v", "https://watch.example.org:444/v",
            "https://watch.example.org:/v","https://watch.example.org./v","https://watch.example.org#a",
            "file:///tmp/s.mp4","content://provider/v.mp4","https://appassets.androidplatform.net/assets/panel/",
            "https://router.local","https://x.localhost","https://x.home.arpa","https://localhost",
            "https://169.254.169.254/v","https://127.1/v","https://0x7f.0.0.1/v","https://2130706433/v",
            "https://[::1]/v","https://watch.example.org/%0aAuth","https://watch.example.org/%5cfoo",
            "https://watch.example.org%2f@evil.example.org"}) assertNull("unexpectedly allowed: "+input,KadrRemoteUrls.page(input));
    }
    @Test public void explicitCdnOriginsAreCanonicalBoundedAndCopied() throws Exception {
        String cdn="https://media.example.org/master.m3u8";
        assertEquals("https://media.example.org",KadrRemoteUrls.origin("HTTPS://MEDIA.example.org:443/a"));
        assertNotNull(KadrRemoteUrls.mediaCandidate(cdn));
        assertNull(KadrRemoteUrls.candidate(SITE,cdn)); // legacy grant remains a single origin
        assertNotNull(KadrRemoteOrigins.approved(SITE,"https://watch.example.org/same.mp4",Collections.singleton("https://watch.example.org"))
            .requireResource("https://WATCH.example.org:443/seg.ts"));
        assertNull(KadrRemoteUrls.mediaCandidate("https://media.example.org/watch?file=x.m3u8"));
        Set<String> approved=new HashSet<>(Set.of("https://watch.example.org","https://media.example.org"));
        KadrRemoteOrigins scope=KadrRemoteOrigins.approved(SITE,cdn,approved);
        approved.add("https://other.example.org");
        assertTrue(scope.permitsHost("MEDIA.EXAMPLE.ORG"));
        assertFalse(scope.permitsHost("other.example.org"));
        assertEquals(URI.create(cdn),scope.requireResource(cdn));
        assertFalse(scope.permitsHost("media.example.org.evil.example.org"));
        for(Set<String> invalid:Arrays.asList(
                Set.of("https://watch.example.org"),
                Set.of("https://media.example.org"),
                Set.of("https://watch.example.org","https://media.example.org","https://other.example.org/path"),
                Set.of("https://watch.example.org","https://media.example.org","https://other.example.org:443"),
                Set.of("https://watch.example.org","https://media.example.org","https://127.0.0.1"),
                Set.of("https://watch.example.org","https://media.example.org","https://a.example.org","https://b.example.org","https://c.example.org"))) {
            try {KadrRemoteOrigins.approved(SITE,cdn,invalid);fail("invalid origin grant");}
            catch(IllegalArgumentException expected){assertEquals("unsupported_source",expected.getMessage());}
        }
    }
    @Test public void nestedHlsResourcesRequireExactIndependentOriginGrant() throws Exception {
        String manifest="https://media.example.org/dir/master.m3u8";
        KadrRemoteOrigins scope=KadrRemoteOrigins.approved(SITE,manifest,Set.of("https://media.example.org","https://watch.example.org"));
        assertNotNull(scope.requireResource(URI.create(manifest).resolve("variant.m3u8").toString()));
        assertNotNull(scope.requireResource(URI.create(manifest).resolve("//watch.example.org/clip.ts").toString()));
        for(String resource:new String[]{"//segments.example.org/one.ts","https://media.example.org.evil.example.org/one.ts",
                "https://media.example.org:444/one.ts","http://media.example.org/one.ts","https://127.0.0.1/one.ts",
                "data:application/octet-stream;base64,QQ==","https://user@media.example.org/one.ts"}) {
            try{scope.requireResource(URI.create(manifest).resolve(resource).toString());fail("unexpected grant");}
            catch(KadrRemoteFailure expected){}
        }
        KadrRemoteOrigins explicit=KadrRemoteOrigins.approved(SITE,manifest,Set.of(
            "https://media.example.org","https://watch.example.org","https://segments.example.org"));
        assertNotNull(explicit.requireResource("https://segments.example.org/one.ts"));
    }
    @Test public void candidateIsDirectAndSameApprovedOrigin() {
        String signed = "https://watch.example.org/video.MP4?opaque=abc%2Bdef";
        assertEquals(URI.create(signed), KadrRemoteUrls.candidate(SITE,signed));
        assertNotNull(KadrRemoteUrls.candidate(SITE,"https://watch.example.org:443/h/master.m3u8"));
        for (String input : new String[]{"https://cdn.example.org/video.mp4","https://watch.example.org:444/f.mp4",
            "https://watch.example.org/out?name=movie.mp4","https://watch.example.org/f.mp4.html",
            "https://watch.example.org/f.mp4/","/same.mp4","blob:https://watch.example.org/id"})
            assertNull(KadrRemoteUrls.candidate(SITE,input));
        assertNull(KadrRemoteUrls.candidate("http://watch.example.org","https://watch.example.org/file.mp4"));
    }
    @Test public void onlyApprovedOriginForEveryHlsResource() {
        assertNotNull(KadrRemoteUrls.resource(SITE, "https://watch.example.org/s-1.ts?q=x"));
        assertNull(KadrRemoteUrls.resource(SITE,"https://othersite.org/s-1.ts"));
        assertNull(KadrRemoteUrls.resource(SITE,"data:application/octet-stream;base64,QQ=="));
        assertNull(KadrRemoteUrls.resource(SITE,"https://token@watch.example.org/key"));
    }
    @Test public void dnsRejectsMixedSpecialAndPrivateAddressesWithoutResolvingAnyHost() throws Exception {
        InetAddress public4=InetAddress.getByName("8.8.8.8"), public6=InetAddress.getByName("2606:4700:4700::1111");
        assertTrue(KadrRemoteUrls.publicAnswers(Arrays.asList(public4,public6)));
        assertFalse(KadrRemoteUrls.publicAnswers(Collections.emptyList()));
        String[] denied={"0.0.0.0","10.1.2.3","100.64.1.4","127.0.0.1","169.254.1.2","172.31.2.3",
            "192.0.0.9","192.0.2.1","192.168.1.4","198.18.1.4","198.51.100.5","203.0.113.1","224.0.0.1",
            "255.255.255.255","::1","fd00::1","fe80::1","ff02::1","64:ff9b::a00:1","2001:db8::1",
            "2001:0::1","2002:7f00:1::1","3fff::1"};
        for(String ip:denied) assertFalse(ip,KadrRemoteUrls.publicAnswers(Arrays.asList(public4,InetAddress.getByName(ip))));
    }
    @Test public void standardNat64OnlyTranslatesPublicIpv4() throws Exception {
        for(String ip:new String[]{"64:ff9b::808:808","64:ff9b::101:101"})
            assertTrue(ip,KadrRemoteUrls.publicAnswers(Collections.singletonList(InetAddress.getByName(ip))));
        for(String ip:new String[]{"64:ff9b::a00:1","64:ff9b::7f00:1","64:ff9b::6440:1","64:ff9b::a9fe:a9fe","64:ff9b::c0a8:101",
            "64:ff9b::c000:201","64:ff9b::ffff:ffff","64:ff9b:1::808:808","64:ff9b:0:0:0:1:808:808"})
            assertFalse(ip,KadrRemoteUrls.publicAnswers(Collections.singletonList(InetAddress.getByName(ip))));
        assertFalse(KadrRemoteUrls.publicAnswers(Arrays.asList(InetAddress.getByName("64:ff9b::808:808"),InetAddress.getByName("64:ff9b::7f00:1"))));
    }
    @Test public void onlyValidatedRangesWithoutChargingForDiscardedBytes() {
        assertTrue(KadrRemoteUrls.validResponse(0,200,null)); assertTrue(KadrRemoteUrls.validResponse(20,206,"bytes 20-49/50"));
        assertTrue(KadrRemoteUrls.validResponse(0,206,"bytes 0-9/*"));
        assertFalse(KadrRemoteUrls.validResponse(100_000_000,200,null));
        assertFalse(KadrRemoteUrls.validResponse(20,206,"bytes 0-49/50"));
        assertFalse(KadrRemoteUrls.validResponse(20,206,"bytes 20-19/50"));
        assertFalse(KadrRemoteUrls.validResponse(20,206,"bytes 20-50/50"));
        assertFalse(KadrRemoteUrls.validResponse(0,302,null)); assertFalse(KadrRemoteUrls.validResponse(0,401,null));
    }
}
