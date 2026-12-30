// All coordinates are in unrotated UIKit points inside the current safe area.
typedef struct { double topWidth, bottomWidth, gap, lockWidth, track, rail; } LensLayout;
static LensLayout lensLayout(double safeWidth) {
    double bottom=safeWidth>560?536:safeWidth-24;
    double top=bottom>376?376:bottom;
    double lock=top>=340?116:44;
    return (LensLayout){top,bottom,(top-16-4*44-lock)/4,lock,
                        bottom-152, (bottom-16)/5};
}

// Popup occupies a compact portion of the safe area, scrolls excess rows.
typedef struct { double width,height; } TrackPopupLayout;
static TrackPopupLayout lensTrackLayout(double w,double h,double rowsHeight) {
    double width=w*0.82;
    if(width<296)width=296;
    if(width>344)width=344;
    if(width>w-24)width=w-24;
    double maxHeight=h-24<420?h-24:420;
    double desired=56+rowsHeight;
    return (TrackPopupLayout){width,desired<maxHeight?desired:maxHeight};
}
