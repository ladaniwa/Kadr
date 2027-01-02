// All coordinates are in unrotated UIKit points inside the current safe area.
typedef struct { double x,y,width,height; } LensRect;
typedef struct {
    double topWidth, bottomWidth, topHeight, gap, lockWidth, track, rail;
    int topCount, topColumns, topRows;
    double topInset, topTarget, railInset, railTarget, clockWidth;
} LensLayout;
static double lensMin(double a,double b) { return a<b?a:b; }
static double lensMax(double a,double b) { return a>b?a:b; }

// Compact optional top controls instead of leaving an empty PiP/quality slot.
// Below the normal iPhone width the row wraps before touch targets overlap.
static LensLayout lensChromeLayout(double safeWidth,int pip,int quality) {
    LensLayout l={0};
    safeWidth=lensMax(0,safeWidth);
    l.topCount=4+!!pip+!!quality;
    double desiredTop=lensMin(376,16+44*l.topCount+72+12*(l.topCount-1));
    l.topWidth=lensMin(desiredTop,lensMax(lensMin(240,safeWidth),safeWidth-24));
    l.topInset=l.topWidth>=16?8:0;
    l.topTarget=lensMin(44,lensMax(0,l.topWidth-2*l.topInset));
    l.topColumns=l.topTarget>0?(int)((l.topWidth-2*l.topInset+0.001)/44):1;
    if(l.topColumns<1)l.topColumns=1;
    if(l.topColumns>l.topCount)l.topColumns=l.topCount;
    l.topRows=(l.topCount+l.topColumns-1)/l.topColumns;
    // Balance wrapped rows, e.g. 3+3 rather than 5+1.
    l.topColumns=(l.topCount+l.topRows-1)/l.topRows;
    l.topHeight=54*l.topRows;
    l.lockWidth=l.topTarget;
    if(l.topRows==1){
        double extra=lensMin(72,l.topWidth-2*l.topInset-44*l.topCount-8*(l.topCount-1));
        if(extra>=56)l.lockWidth+=extra;
        l.gap=lensMax(0,(l.topWidth-2*l.topInset-(l.topCount-1)*l.topTarget-l.lockWidth)/(l.topCount-1));
    }
    l.bottomWidth=lensMin(536,lensMax(lensMin(236,safeWidth),safeWidth-24));
    l.railInset=l.bottomWidth>=16?8:0;
    l.rail=(l.bottomWidth-2*l.railInset)/5;
    l.railTarget=lensMin(48,l.rail);
    l.clockWidth=lensMin(70,lensMax(0,(l.bottomWidth-56)/2));
    l.track=lensMax(0,l.bottomWidth-2*l.clockWidth-12);
    return l;
}

// index 1 is the lock; the other entries follow their visible/accessibility order.
// A wrapped last row is centered, not pulled against the left edge.
static LensRect lensTopTarget(LensLayout l,int index) {
    int row=index/l.topColumns, column=index%l.topColumns;
    int n=l.topCount-row*l.topColumns;
    if(n>l.topColumns)n=l.topColumns;
    if(l.topRows==1){
        double x=l.topInset+index*(l.topTarget+l.gap);
        if(index>1)x+=l.lockWidth-l.topTarget;
        return (LensRect){x,5,l.topCount>1 && index==1?l.lockWidth:l.topTarget,44};
    }
    double gap=n>1?lensMax(0,(l.topWidth-2*l.topInset-n*l.topTarget)/(n-1)):0;
    double x=n>1?l.topInset+column*(l.topTarget+gap):(l.topWidth-l.topTarget)/2;
    return (LensRect){x,5+54*row,l.topTarget,44};
}

static LensRect lensDeckTarget(LensLayout l,int index) {
    return (LensRect){l.railInset+(index+0.5)*l.rail-l.railTarget/2,51,l.railTarget,48};
}

// Popup occupies a compact portion of the safe area and scrolls excess rows.
typedef struct { double width,height; } TrackPopupLayout;
static TrackPopupLayout lensTrackLayout(double w,double h,double rowsHeight,double headerHeight) {
    double width=lensMin(344,lensMax(296,w*0.82));
    width=lensMax(0,lensMin(width,w-24));
    double maxHeight=lensMax(0,lensMin(h-24,420));
    double desired=lensMax(0,headerHeight)+lensMax(0,rowsHeight);
    return (TrackPopupLayout){width,lensMin(desired,maxHeight)};
}
