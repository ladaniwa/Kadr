package app.ladaniwa.kadr;

import org.junit.Test;
import static org.junit.Assert.*;

/** Width excludes system insets. Never hide a user action merely to meet a breakpoint. */
public final class BrowserBarLayoutTest {
    private BrowserBarLayout bar(int width, boolean back, boolean forward, boolean video, boolean editing, float scale) {
        return BrowserBarLayout.of(width, back, forward, video, editing, scale, 98);
    }
    @Test public void homeHasNoEmptyMediaSlot() {
        BrowserBarLayout l=bar(360,false,false,false,false,1);
        assertTrue(l.close); assertFalse(l.menu); assertFalse(l.back); assertFalse(l.forward); assertEquals(0,l.mediaWidth);
    }
    @Test public void roomyBarShowsOrdinaryNavigationAndLabel() {
        BrowserBarLayout l=bar(640,true,true,true,false,1);
        assertTrue(l.close && l.back && l.forward); assertFalse(l.menu); assertEquals(98,l.mediaWidth);
    }
    @Test public void narrowBarUsesOneNavigationMenuButKeepsMediaAction() {
        BrowserBarLayout l=bar(280,true,true,true,false,1.6f);
        assertTrue(l.menu); assertFalse(l.close || l.back || l.forward); assertEquals(48,l.mediaWidth);
    }
    @Test public void addressDraftAlwaysWinsSpaceWithoutDiscardingCandidate() {
        BrowserBarLayout l=bar(280,true,true,true,true,1);
        assertTrue(l.close); assertFalse(l.back || l.forward || l.menu); assertEquals(0,l.mediaWidth);
        assertTrue(bar(280,true,true,true,false,1).mediaWidth>=48);
    }
    @Test public void addressAndTouchTargetsNeverOverlapAtCommonPhoneWidths() {
        for(int w:new int[]{240,280,320,360,393,450,840})
            for(int flags=0;flags<8;flags++) for(float scale:new float[]{1,1.3f,2f}) {
                boolean b=(flags&1)!=0,f=(flags&2)!=0,m=(flags&4)!=0;
                BrowserBarLayout l=bar(w,b,f,m,false,scale);
                int nav=(l.close?1:0)+(l.back?1:0)+(l.forward?1:0)+(l.menu?1:0);
                assertTrue(w-12-nav*48-l.mediaWidth>=120);
                assertTrue(l.close||l.menu);
                assertEquals(m,l.mediaWidth>0);
                assertTrue(!b||l.back||l.menu); assertTrue(!f||l.forward||l.menu);
            }
    }
}
