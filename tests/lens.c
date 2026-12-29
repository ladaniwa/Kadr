#include "../App/LensLayout.h"
#include <assert.h>
#include <stdio.h>
int main(void) {
    for(int width=320;width<=1024;width++){
        LensLayout l=lensLayout(width);
        assert(l.topWidth<=width-24 && l.bottomWidth<=width-24);
        assert(l.gap>=8 && l.rail>=56 && l.track>=144);
        assert(168+2*l.gap+44<=l.topWidth-52-7);
        assert(8+4.5*l.rail+24<=l.bottomWidth-8);
    }
    puts("PASS Lens safe widths 320..1024: spacing, timeline, transport targets");
}
