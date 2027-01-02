package app.ladaniwa.kadr;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * Optional browser-only blocking for a small, bundled subset of Kadr's advertising domains.
 * Not a navigation, network-authorization or player policy. Inputs are already admitted hosts,
 * not URLs. Matching has no I/O, request/account data or mutable state.
 * The optional per-browser counter is a local aggregate, never a list of visited hosts.
 */
final class BrowserAdRules {
    private BrowserAdRules() {}

    // Audited subset of App/domains.txt. Whole zones are limited to dedicated advertising
    // networks, not mixed content/CDNs, general analytics, or video/DRM delivery services.
    // Multiple entries in one family protect the vendor's own site across its regional domains.
    private static final String[][] VENDOR_FAMILIES = {
        {"popads.net"}, {"popcash.net"}, {"onclickads.net"}, {"onclickalgo.com"},
        {"onclkds.com"}, {"popunder.net", "popunder.ru"}, {"clickadu.com"},
        {"onclicka.com"}, {"propellerads.com"}, {"adsterra.com", "adsterra.net"},
        {"adskeeper.com", "adskeeper.co.uk"}, {"exoclick.com", "exosrv.com"},
        {"trafficjunky.net"}, {"adnxs.com", "adnxs-simple.com"}, {"adform.net"},
        {"adsrvr.org"}, {"adriver.ru", "adriver.global"}, {"openx.net"},
        {"adtechus.com"}
    };

    // Mixed provider zones: exact known ad-serving endpoints only.
    // First item is a match, remaining items are an exemption for the provider's own site.
    // Intentionally exclude IMA/DAI, general video hosts and shared publisher content domains.
    private static final String[][] EXACT_AD_ENDPOINTS = {
        {"googleads.g.doubleclick.net", "doubleclick.net"},
        {"ad.doubleclick.net", "doubleclick.net"},
        {"pagead2.googlesyndication.com", "googlesyndication.com"},
        {"tpc.googlesyndication.com", "googlesyndication.com"},
        {"adservice.google.com", "google.com"},
        {"googleadservices.com", "googleadservices.com"},
        {"www.googleadservices.com", "googleadservices.com"},
        {"adfox.yandex.ru", "yandex.ru", "adfox.ru", "adfox.net"},
        {"an.yandex.ru", "yandex.ru"},
        {"ads.adfox.ru", "adfox.ru", "adfox.net", "yandex.ru"},
        {"ad.mail.ru", "mail.ru"},
        {"ads.betweendigital.com", "betweendigital.com"}
    };

    static boolean shouldBlock(boolean enabled, String pageHost, String requestHost,
                               String method, boolean mainFrame) {
        if (!enabled || mainFrame || (!"GET".equals(method) && !"HEAD".equals(method))
            || !validHost(pageHost) || !validHost(requestHost)) return false;
        for (String[] endpoints : EXACT_AD_ENDPOINTS) {
            if (!endpoints[0].equalsIgnoreCase(requestHost)) continue;
            for (int i = 1; i < endpoints.length; i++) {
                if (within(pageHost, endpoints[i])) return false;
            }
            return true;
        }
        for (String[] family : VENDOR_FAMILIES) {
            if (!withinAny(requestHost, family)) continue;
            return !withinAny(pageHost, family);
        }
        return false;
    }

    /** Count only requests actually rejected by this optional filter, not ads or authorization
     * failures. The host owns one instance for the current browse session. */
    static final class Counter {
        private final AtomicInteger blocked = new AtomicInteger();
        int blockedRequests() { return blocked.get(); }
        private void recordBlocked() {
            blocked.getAndUpdate(n -> n == Integer.MAX_VALUE ? n : n + 1);
        }
    }

    static boolean shouldBlock(boolean enabled, String pageHost, String requestHost,
                               String method, boolean mainFrame, Counter counter) {
        boolean block = shouldBlock(enabled, pageHost, requestHost, method, mainFrame);
        if (block && counter != null) counter.recordBlocked();
        return block;
    }

    private static boolean withinAny(String host, String[] zones) {
        for (String zone : zones) {
            if (within(host, zone)) return true;
        }
        return false;
    }

    private static boolean within(String host, String zone) {
        int start = host.length() - zone.length();
        return start >= 0 && (start == 0 || host.charAt(start - 1) == '.')
            && host.regionMatches(true, start, zone, 0, zone.length());
    }

    private static boolean validHost(String host) {
        if (host == null || host.isEmpty() || host.length() > 253) return false;
        int label = 0;
        boolean dot = false;
        for (int i = 0; i < host.length(); i++) {
            char ch = host.charAt(i);
            if (ch == '.') {
                if (label == 0 || host.charAt(i - 1) == '-') return false;
                dot = true;
                label = 0;
            } else {
                if (!((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') ||
                      (ch >= '0' && ch <= '9') || (ch == '-' && label > 0))) return false;
                if (++label > 63) return false;
            }
        }
        return dot && label > 0 && host.charAt(host.length() - 1) != '-';
    }
}
