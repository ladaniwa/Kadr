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

    @Test public void neverTreatsMalformedInputAsAHostname() {
        for (String host : new String[] {
            "https://popads.net", ".popads.net", "a..popads.net", "-ad.popads.net",
            "ad-.popads.net", "cdn.popads.net.", "/ads.popads.net",
            "cdn_pop.popads.net", "x:443.popads.net", "x\u202e.popads.net",
            "a".repeat(64) + ".popads.net", ("a.".repeat(125))+"popads.net"
        }) assertFalse(host, blocks(host));
    }
}
