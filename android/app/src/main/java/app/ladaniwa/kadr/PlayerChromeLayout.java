package app.ladaniwa.kadr;

/** Width is the space INSIDE cutouts, system gestures and content margins, not display width. */
final class PlayerChromeLayout {
    static final int TARGET_DP = 48;
    private static final int TITLE_DP = 116;
    private PlayerChromeLayout() {}
    private static int buttons(int quickActions) {
        // Back, Fullscreen, More + only quick actions supported by the current engine and item.
        return TARGET_DP * (3 + Math.max(0, quickActions));
    }
    static boolean showInlineTitle(float widthDp, int quickActions) {
        return widthDp >= buttons(quickActions) + TITLE_DP;
    }
    static boolean splitHeader(float widthDp, float heightDp, int quickActions) {
        // Landscape/multiwindow needs vertical room for transport: omit the title before splitting.
        return heightDp < 260 ? widthDp < buttons(quickActions) : !showInlineTitle(widthDp, quickActions);
    }
}
