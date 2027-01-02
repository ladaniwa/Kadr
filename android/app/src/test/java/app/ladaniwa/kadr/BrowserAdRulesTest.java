package app.ladaniwa.kadr;

import org.junit.Test;
import static org.junit.Assert.*;

/** No network or WebView needed. Inputs are validated hostnames, not browsing URLs. */
public class BrowserAdRulesTest {
    private static final String PAGE = "watch.example.org";
    private static boolean blocks(String host) {
        return BrowserAdRules.shouldBlock(true, PAGE, host, "GET", false);
    }

    @Test public void externalListedAdvertisingSubresourceOnlyWhenExplicitlyEnabled() {
        assertTrue(blocks("popads.net"));
        assertTrue(blocks("cdn.ads.popcash.net"));
        assertTrue(BrowserAdRules.shouldBlock(true, PAGE, "CDN.POPADS.NET", "HEAD", false));
        assertFalse(BrowserAdRules.shouldBlock(false, PAGE, "popads.net", "GET", false));
    }

    @Test public void neverBlocksMainFrameSubmissionsOrUnknownTopLevelSite() {
        assertFalse(BrowserAdRules.shouldBlock(true, PAGE, "popads.net", "GET", true));
        for (String method : new String[] {"POST", "OPTIONS", "PATCH", null})
            assertFalse(BrowserAdRules.shouldBlock(true, PAGE, "popads.net", method, false));
        for (String unknown : new String[] {"", null, "https://watch.example.org", "bad host"})
            assertFalse(BrowserAdRules.shouldBlock(true, unknown, "popads.net", "GET", false));
    }

    @Test public void visitingAdvertisingVendorsDoesNotBlockTheirOwnSiteAssets() {
        assertFalse(BrowserAdRules.shouldBlock(true, "POPADS.NET", "cdn.popads.net", "GET", false));
        assertFalse(BrowserAdRules.shouldBlock(true, "portal.popads.net", "img.popads.net", "GET", false));
        assertFalse(BrowserAdRules.shouldBlock(true, "tools.doubleclick.net", "googleads.g.doubleclick.net", "GET", false));
        assertFalse(BrowserAdRules.shouldBlock(true, "googlesyndication.com", "pagead2.googlesyndication.com", "GET", false));
        // Opening one vendor does not authorize an unrelated third-party vendor's subresources.
        assertTrue(BrowserAdRules.shouldBlock(true, "popads.net", "popcash.net", "GET", false));
    }

    @Test public void doesNotBlockGeneralCdnMediaOrGuessFromSubstrings() {
        for (String host : new String[] {
            "cdn.example.org", "ads.example.org", "popads.net.example.org",
            "notpopads.net", "cdn-popads.net", "popcash.example.org",
            "pubads.g.doubleclick.net", "imasdk.googleapis.com", "cdn.doubleclick.net",
            "www.pagead2.googlesyndication.com", "googlevideo.com", null
        }) assertFalse(host, blocks(host));
        assertTrue(blocks("googleads.g.doubleclick.net"));
        assertTrue(blocks("pagead2.googlesyndication.com"));
    }

    @Test public void recognizesMoreDedicatedAdvertisingNetworksFromTheBundledList() {
        for (String host : new String[] {
            "onclicka.com", "script.onclicka.com", "adskeeper.com", "widget.adskeeper.co.uk",
            "adsterra.com", "cdn.adsterra.net", "propellerads.com", "adnxs.com",
            "ib.adnxs.com", "track.adform.net", "pixel.adsrvr.org", "rtb.openx.net",
            "exoclick.com", "trafficjunky.net", "adserver.adriver.ru"
        }) assertTrue(host, blocks(host));
    }

    @Test public void blocksSpecificExternalAdEndpointsWithoutBlockingSharedVendorDomains() {
        for (String host : new String[] {
            "ad.doubleclick.net", "adservice.google.com", "www.googleadservices.com",
            "tpc.googlesyndication.com", "adfox.yandex.ru", "an.yandex.ru",
            "ad.mail.ru", "ads.adfox.ru", "ads.betweendigital.com"
        }) assertTrue(host, blocks(host));
        for (String host : new String[] {
            "google.com", "mail.ru", "yandex.ru", "video.yandex.ru", "cdn.mail.ru", "storage.google.com",
            "cdn.adfox.ru", "betweendigital.com", "sdk.betweendigital.com",
            "www.adservice.google.com", "cdn.adservice.google.com",
            "securepubads.g.doubleclick.net", "dai.google.com", "imasdk.googleapis.com"
        }) assertFalse(host, blocks(host));
    }

    @Test public void newRulesRespectFirstPartyAndAllExistingPermissionBoundaries() {
        for (String[] pair : new String[][] {
            {"news.yandex.ru", "adfox.yandex.ru"},
            {"news.mail.ru", "ad.mail.ru"},
            {"admin.adsterra.net", "cdn.adsterra.com"},
            {"publisher.adform.net", "track.adform.net"},
            {"www.google.com", "adservice.google.com"},
            {"publisher.betweendigital.com", "ads.betweendigital.com"},
            {"tools.googleadservices.com", "www.googleadservices.com"},
            {"cdn.adskeeper.com", "widget.adskeeper.co.uk"}
        }) {
            assertFalse(BrowserAdRules.shouldBlock(true, pair[0], pair[1], "GET", false));
            assertFalse(BrowserAdRules.shouldBlock(false, PAGE, pair[1], "GET", false));
            assertFalse(BrowserAdRules.shouldBlock(true, PAGE, pair[1], "GET", true));
            assertFalse(BrowserAdRules.shouldBlock(true, PAGE, pair[1], "POST", false));
        }
    }

    @Test public void countsOnlyRejectedRequestsAndDoesNotLinkSessions() throws Exception {
        BrowserAdRules.Counter first = new BrowserAdRules.Counter();
        BrowserAdRules.Counter separate = new BrowserAdRules.Counter();
        assertEquals(0, first.blockedRequests());
        assertTrue(BrowserAdRules.shouldBlock(true, PAGE, "adnxs.com", "GET", false, first));
        assertTrue(BrowserAdRules.shouldBlock(true, PAGE, "ads.adfox.ru", "HEAD", false, first));
        assertFalse(BrowserAdRules.shouldBlock(false, PAGE, "adnxs.com", "GET", false, first));
        assertFalse(BrowserAdRules.shouldBlock(true, PAGE, "adnxs.com", "GET", true, first));
        assertFalse(BrowserAdRules.shouldBlock(true, PAGE, "adnxs.com", "POST", false, first));
        assertFalse(BrowserAdRules.shouldBlock(true, PAGE, "cdn.example.org", "GET", false, first));
        assertFalse(BrowserAdRules.shouldBlock(true, "yandex.ru", "adfox.yandex.ru", "GET", false, first));
        assertEquals(2, first.blockedRequests());
        Thread a = new Thread(() -> {
            for (int i = 0; i < 500; i++)
                BrowserAdRules.shouldBlock(true, PAGE, "popads.net", "GET", false, first);
        });
        Thread b = new Thread(() -> {
            for (int i = 0; i < 500; i++)
                BrowserAdRules.shouldBlock(true, PAGE, "popads.net", "GET", false, first);
        });
        a.start(); b.start(); a.join(); b.join();
        assertEquals(1002, first.blockedRequests());
        assertEquals(0, separate.blockedRequests());
    }

    @Test public void neverTreatsMalformedInputAsAHostname() {
        for (String host : new String[] {
            "https://popads.net", ".popads.net", "a..popads.net", "-ad.popads.net",
            "ad-.popads.net", "cdn.popads.net.", "/ads.popads.net",
            "cdn_pop.popads.net", "x:443.popads.net", "x\u202e.popads.net",
            "a".repeat(64) + ".popads.net", ("a.".repeat(125))+"popads.net"
        }) assertFalse(host, blocks(host));
    }
}
