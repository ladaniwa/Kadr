package app.ladaniwa.kadr;

/** Width is the space INSIDE cutouts, system gestures and content margins, not display width. */
final class PlayerChromeLayout {
    static final int TARGET_DP = 48;
    // Material3 Slider increases its accessibility bounds by 10dp per side.
    // Reserve that expansion before the neighbouring fullscreen button.
    static final int TIMELINE_ACTION_GAP_DP = 12;
    private static final int TITLE_DP = 116;
    private PlayerChromeLayout() {}
    private static int buttons(int quickActions) {
        // Back and More + supported quick actions. Fullscreen belongs beside the timeline.
        return TARGET_DP * (2 + Math.max(0, quickActions));
    }
    static boolean showInlineTitle(float widthDp, int quickActions) {
        return widthDp >= buttons(quickActions) + TITLE_DP;
    }
    static boolean splitHeader(float widthDp, float heightDp, int quickActions) {
        // Landscape/multiwindow needs vertical room for transport: omit the title before splitting.
        return heightDp < 260 ? widthDp < buttons(quickActions) : !showInlineTitle(widthDp, quickActions);
    }
    static boolean inlineTimelineTime(float widthDp, float heightDp) {
        return heightDp < 260 && widthDp >= 144 + 96 + TARGET_DP + TIMELINE_ACTION_GAP_DP;
    }
}
