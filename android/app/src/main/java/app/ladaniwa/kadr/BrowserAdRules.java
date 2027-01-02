package app.ladaniwa.kadr;

/**
 * Optional browser-only blocking for a small, bundled subset of Kadr's advertising domains.
 * Not a navigation, network-authorization or player policy. Inputs are already admitted hosts,
 * not URLs. The matcher has no I/O, request/account data, mutable state or reporting.
 */
final class BrowserAdRules {
    private BrowserAdRules() {}

    // Only networks dedicated to pop-up/click-under advertising. No block by keyword, path or TLD.
    private static final String[] VENDOR_ZONES = {
        "popads.net", "popcash.net", "onclickads.net", "onclickalgo.com",
        "onclkds.com", "popunder.net", "popunder.ru", "clickadu.com"
    };

    static boolean shouldBlock(boolean enabled, String pageHost, String requestHost,
                               String method, boolean mainFrame) {
        if (!enabled || mainFrame || (!"GET".equals(method) && !"HEAD".equals(method))
            || !validHost(pageHost) || !validHost(requestHost)) return false;

        // These shared networks can also serve video/content. Only block exact ad-serving
        // endpoints, never the general vendor zone (e.g. a legitimate DAI stream).
        if ("googleads.g.doubleclick.net".equalsIgnoreCase(requestHost))
            return !within(pageHost, "doubleclick.net");
        if ("pagead2.googlesyndication.com".equalsIgnoreCase(requestHost))
            return !within(pageHost, "googlesyndication.com");

        for (String zone : VENDOR_ZONES) {
            if (within(requestHost, zone)) return !within(pageHost, zone);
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
