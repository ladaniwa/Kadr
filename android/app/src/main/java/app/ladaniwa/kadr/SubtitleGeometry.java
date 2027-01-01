package app.ladaniwa.kadr;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/** Pixel geometry independent of Media3, Compose and the Android device configuration. */
final class SubtitleGeometry {
    private SubtitleGeometry() {}
    static final class Rect {
        final int left, top, right, bottom;
        Rect(int l,int t,int r,int b) { left=l; top=t; right=r; bottom=b; }
        int width() { return Math.max(0,right-left); }
        int height() { return Math.max(0,bottom-top); }
        boolean isEmpty() { return width()==0 || height()==0; }
        Rect intersect(Rect other) {
            return new Rect(Math.max(left,other.left),Math.max(top,other.top),
                Math.min(right,other.right),Math.min(bottom,other.bottom));
        }
        @Override public boolean equals(Object value) {
            if(!(value instanceof Rect)) return false;
            Rect r=(Rect)value;
            return left==r.left && top==r.top && right==r.right && bottom==r.bottom;
        }
        @Override public int hashCode() { return Objects.hash(left,top,right,bottom); }
        @Override public String toString() { return "["+left+","+top+"-"+right+","+bottom+"]"; }
    }
    static final Rect EMPTY=new Rect(0,0,0,0);

    /** Use the same centered surface size as gravity CENTER, clipping zoom at the viewport. */
    static Rect visibleVideo(int viewportWidth,int viewportHeight,int surfaceWidth,int surfaceHeight) {
        if(Math.min(Math.min(viewportWidth,viewportHeight),Math.min(surfaceWidth,surfaceHeight))<=0)
            return EMPTY;
        int x=(viewportWidth-surfaceWidth)/2;
        int y=(viewportHeight-surfaceHeight)/2;
        return new Rect(x,y,x+surfaceWidth,y+surfaceHeight)
            .intersect(new Rect(0,0,viewportWidth,viewportHeight));
    }

    /** Stable nominal caption size: neither portrait letterbox height nor raw device pixels. */
    static float baseTextSp(Rect movie,float density) {
        if(movie.isEmpty() || !Float.isFinite(density) || density<=0) return 0;
        return Math.min(24f,Math.max(14f,.0533f*Math.min(movie.width(),movie.height())/density));
    }

    /**
     * Keep captions inside the displayed movie and system-safe area. Whole vertical
     * bands make space for real header, transport and timeline bounds; use the
     * lowest band if it can display two comfortably spaced caption lines.
     * For very short/wide movies or giant accessibility fonts, prefer the largest
     * remaining band over a sliver immediately above the scrubber.
     */
    static Rect captionLane(Rect movie,Rect safe,List<Rect> controls,float desiredPx,int clearancePx) {
        Rect area=movie.intersect(safe);
        if(area.isEmpty()) return EMPTY;
        int clearance=Math.max(0,clearancePx);
        List<Rect> blocked=new ArrayList<>();
        for(Rect control:controls) {
            if(control==null || control.isEmpty() || control.left>=area.right || control.right<=area.left)
                continue;
            Rect band=new Rect(area.left,control.top-clearance,area.right,control.bottom+clearance).intersect(area);
            if(!band.isEmpty()) blocked.add(band);
        }
        blocked.sort(Comparator.comparingInt(r -> r.top));
        List<Rect> gaps=new ArrayList<>();
        int edge=area.top;
        for(Rect band:blocked) {
            if(band.top>edge) gaps.add(new Rect(area.left,edge,area.right,band.top));
            edge=Math.max(edge,band.bottom);
        }
        if(edge<area.bottom) gaps.add(new Rect(area.left,edge,area.right,area.bottom));
        Rect largest=EMPTY;
        float wanted=Float.isFinite(desiredPx) && desiredPx>0 ? desiredPx*3 : 1;
        for(int i=gaps.size()-1;i>=0;i--) {
            Rect gap=gaps.get(i);
            if(gap.height()>=wanted) return gap;
            if(gap.height()>largest.height()) largest=gap;
        }
        return largest;
    }

    /**
     * Apply user font/caption scaling before the space limit. Bound the resulting
     * glyph size by BOTH dimensions of the actual available subtitle region.
     * Do not hard-limit a user's larger fonts to the standard 24sp.
     */
    static float textSizePx(Rect lane,float desiredPx) {
        if(lane.isEmpty() || !Float.isFinite(desiredPx) || desiredPx<=0) return 0;
        return Math.min(desiredPx,Math.min(lane.height()/3f,lane.width()/9f));
    }
}
