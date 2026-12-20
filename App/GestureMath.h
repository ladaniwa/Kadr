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
