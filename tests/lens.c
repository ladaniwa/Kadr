#include "../App/LensLayout.h"
#include <assert.h>
#include <stdio.h>
int main(void) {
    for(int width=320;width<=1024;width++){
        LensLayout l=lensLayout(width);
        assert(l.topWidth<=width-24 && l.bottomWidth<=width-24);
        assert(l.gap>=8 && l.rail>=56 && l.track>=144);
        assert(8+3*44+l.lockWidth+3*l.gap<=l.topWidth-52-7);
        assert(8+4.5*l.rail+24<=l.bottomWidth-8);
        LensLayout q=lensQualityLayout(width);
        assert(q.topWidth<=width-24 && q.lockWidth>=44 && q.gap>=3);
        assert(8+5*44+q.lockWidth+5*q.gap<=q.topWidth-7.99);
        assert(q.rail==l.rail && q.track==l.track);
    }
    for(int w=320;w<=1024;w+=16)for(int h=240;h<=1024;h+=16){
        TrackPopupLayout p=lensTrackLayout(w,h,120*56);
        assert(p.width>=296 && p.width<=400 && p.width<=w-24);
        assert(p.width<=344 && p.height-65>=44);
        assert(52+150<=p.width-52);
        assert(p.height<=420 && p.height<=h-24 && p.height-56>=44);
        p=lensTrackLayout(w,h,100);
        assert(p.height==156);
    }
    puts("PASS Lens safe widths 320..1024: spacing, timeline, transport targets");
}
