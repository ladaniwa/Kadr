package app.ladaniwa.kadr;

import org.junit.Test;
import static org.junit.Assert.*;
import java.util.List;

public final class SubtitleGeometryTest {
    private static SubtitleGeometry.Rect rect(int l,int t,int r,int b) {
        return new SubtitleGeometry.Rect(l,t,r,b);
    }

    @Test public void portraitUsesDisplayedMovieNotLetterboxOrTimeline() {
        var movie=SubtitleGeometry.visibleVideo(1080,2400,1080,608);
        assertEquals(rect(0,896,1080,1504),movie);
        float base=SubtitleGeometry.baseTextSp(movie,3f);
        assertEquals(14f,base,.1f);
        var lane=SubtitleGeometry.captionLane(movie,rect(0,60,1080,2340),
            List.of(rect(36,96,1044,300),rect(285,1120,795,1320),rect(36,2140,1044,2320)),42,8);
        assertEquals(rect(0,1328,1080,1504),lane);
        assertEquals(42f,SubtitleGeometry.textSizePx(lane,42f),.001);
        assertTrue("old full-deck size 128px is more than three times nominal size",2400*.0533f > 3*42);
    }

    @Test public void landscapeReservesMeasuredTimelineAndTransportAndCutout() {
        var movie=SubtitleGeometry.visibleVideo(2400,1080,1920,1080);
        var safe=rect(80,32,2290,1048);
        var lane=SubtitleGeometry.captionLane(movie,safe,
            List.of(rect(100,32,2280,176),rect(945,450,1455,630),rect(130,850,2200,1048)),64f,10);
        assertEquals(rect(240,640,2160,840),lane);
        assertEquals(64f,SubtitleGeometry.textSizePx(lane,64f),.001);
    }

    @Test public void cropUsesVisibleIntersectionNotOffscreenSurface() {
        assertEquals(rect(0,0,1080,2400),SubtitleGeometry.visibleVideo(1080,2400,4267,2400));
        assertEquals(rect(0,0,2400,1080),SubtitleGeometry.visibleVideo(2400,1080,2400,4267));
        assertEquals(rect(0,0,0,0),SubtitleGeometry.visibleVideo(0,1080,1,1));
    }

    @Test public void higherUserScaleUsesAvailableHeightBeforeBoundingExtremeText() {
        var movie=rect(0,896,1080,1504);
        var lane=SubtitleGeometry.captionLane(movie,rect(0,0,1080,2400),List.of(rect(200,1120,880,1320)),84f,8);
        assertEquals(rect(0,896,1080,1112),lane);
        assertTrue(SubtitleGeometry.textSizePx(lane,84f)>42f);
        assertTrue(SubtitleGeometry.textSizePx(lane,84f)<84f);
        assertEquals(24f,SubtitleGeometry.baseTextSp(rect(0,0,4000,3000),2),0);
        assertEquals(0f,SubtitleGeometry.textSizePx(rect(0,0,0,0),42),0);
    }

    @Test public void noUsableGapCannotOverlapControlsAndHiddenChromeRestoresMovie() {
        var movie=rect(10,10,200,90);
        var safe=rect(22,15,190,80);
        var lane=SubtitleGeometry.captionLane(movie,safe,List.of(rect(0,0,250,100)),20f,4);
        assertTrue(lane.isEmpty());
        assertEquals(safe,SubtitleGeometry.captionLane(movie,safe,List.of(),20f,4));
    }

    @Test public void offscreenAndHorizontallyDisjointControlsDoNotShrinkNarrowVideo() {
        var movie=rect(120,10,180,300);
        assertEquals(movie,SubtitleGeometry.captionLane(movie,rect(0,0,300,300),
            List.of(rect(0,100,20,200),rect(30,500,270,600)),20f,4));
    }
}
