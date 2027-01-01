package app.ladaniwa.kadr;

import java.net.InetAddress;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;
import static org.junit.Assert.*;

public final class KadrRemoteUrlsTest {
    private static final String SITE = "https://watch.example.org/show/1";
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
