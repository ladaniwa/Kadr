// UIKit translations are measured in the local, possibly rotated player surface.
typedef enum { DragNone, DragTime, DragBrightness, DragVolume } DragMode;
static DragMode dragAxis(double x, double dx, double dy, double width) {
    if(width<=0 || (dx==0 && dy==0))return DragNone;
    if(__builtin_fabs(dx)>__builtin_fabs(dy))return DragTime;
    return x-dx<width/2?DragBrightness:DragVolume;
}
static double dragLevel(double initial, double dy, double height, DragMode mode) {
    if(height<=0 || !__builtin_isfinite(dy))return initial;
    double level=initial-dy/(height*0.60);
    double low=mode==DragBrightness?0.05:0;
    return level<low?low:(level>1?1:level);
}
static double seekInRange(double target, double from, double start, double end, double duration) {
    if(!__builtin_isfinite(target) || !__builtin_isfinite(end) || !__builtin_isfinite(duration))return -1;
    if(end>duration)end=duration;
    if(start>=0 && start<=from+0.05 && end>=from && end>start)
        return target<start?start:(target>end?end:target);
    return -1;
}

// A deliberate outward pinch is the only request to crop the original frame.
static int kadrPinchIntent(double scale) {
    if(!__builtin_isfinite(scale) || scale<=0)return 0;
    return scale>=1.08?1:(scale<=0.92?-1:0);
}
static int kadrViewportTurn(double oldWidth,double oldHeight,double width,double height) {
    return oldWidth>0 && oldHeight>0 && width>0 && height>0 &&
        ((oldWidth>oldHeight)!=(width>height));
}

// Stage coordinates. A clockwise quarter-turn puts the device top at stage left.
typedef struct { double left,top,width,height; } KadrStageArea;
static KadrStageArea kadrStageArea(double w,double h,int full,int turn,
                                    double left,double top,double right,double bottom) {
    if(!full)return (KadrStageArea){0,0,w,h};
    if(turn)return (KadrStageArea){top,right,w-top-bottom,h-left-right};
    return (KadrStageArea){left,top,w-left-right,h-top-bottom};
}
static KadrStageArea kadrPill(KadrStageArea area,double width,double fraction) {
    if(width>area.width-16)width=area.width-16;
    double y=(area.height-48)*fraction;
    return (KadrStageArea){area.left+(area.width-width)/2,area.top+y,width,48};
}
static int kadrPanelReceives(double y,double height,double alert) {
    return y>=height-(alert>56?alert:56);
}
