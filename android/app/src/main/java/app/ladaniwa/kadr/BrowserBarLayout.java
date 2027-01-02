package app.ladaniwa.kadr;

/** Layout only: no page identity, reachability, grant or playback decision lives in the chrome. */
final class BrowserBarLayout {
    static final int TARGET = 48;
    final boolean close, menu, back, forward;
    final int mediaWidth;
    private BrowserBarLayout(boolean menu, boolean back, boolean forward, int mediaWidth) {
        this.menu=menu; this.close=!menu;
        this.back=back && !menu; this.forward=forward && !menu; this.mediaWidth=mediaWidth;
    }
    static BrowserBarLayout of(int widthDp, boolean back, boolean forward, boolean video,
                               boolean editing, float fontScale, int labelWidth) {
        if (editing) return new BrowserBarLayout(false,false,false,0);
        int width=Math.max(0,widthDp-12); // Outer 6 dp at each side.
        int controls=TARGET+(back?TARGET:0)+(forward?TARGET:0);
        int address=Math.round(128*Math.min(1.5f,Math.max(1f,fontScale)));
        int media=video?TARGET:0;
        // Combine history and close in one menu rather than compressing hit targets.
        boolean menu=(back||forward) && width-controls-media<address;
        int remaining=width-(menu?TARGET:controls);
        int fullLabel=Math.max(TARGET,labelWidth);
        if(video && remaining-fullLabel>=address) media=fullLabel;
        return new BrowserBarLayout(menu,back,forward,media);
    }
}
