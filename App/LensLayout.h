// All coordinates are in unrotated UIKit points inside the current safe area.
typedef struct { double topWidth, bottomWidth, gap, lockWidth, track, rail; } LensLayout;
static LensLayout lensLayout(double safeWidth) {
    double bottom=safeWidth>560?536:safeWidth-24;
    double top=bottom>376?376:bottom;
    double lock=top>=340?116:44;
    return (LensLayout){top,bottom,(top-16-4*44-lock)/4,lock,
                        bottom-152, (bottom-16)/5};
}
