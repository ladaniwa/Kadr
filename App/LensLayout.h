// All coordinates are in unrotated UIKit points inside the current safe area.
typedef struct { double topWidth, bottomWidth, gap, track, rail; } LensLayout;
static LensLayout lensLayout(double safeWidth) {
    double bottom=safeWidth>560?536:safeWidth-24;
    double top=bottom>376?376:bottom;
    // Exit, labelled lock, PiP, route. Five equally spaced transport buttons.
    return (LensLayout){top,bottom,(top-16-3*44-116)/3,
                        bottom-152, (bottom-16)/5};
}
