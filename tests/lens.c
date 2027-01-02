#include "../App/LensLayout.h"
#include <assert.h>
#include <stdio.h>

static void topTargets(double width,int pip,int quality) {
    LensLayout l=lensChromeLayout(width,pip,quality);
    assert(l.topCount==4+pip+quality);
    assert(l.topWidth>0 && l.topWidth<=width);
    assert(l.topHeight==54*l.topRows);
    for(int i=0;i<l.topCount;i++){
        LensRect a=lensTopTarget(l,i);
        assert(a.width>=44 && a.height==44);
        assert(a.x>=0 && a.y>=0 && a.x+a.width<=l.topWidth+0.001);
        assert(a.y+a.height<=l.topHeight);
        for(int j=0;j<i;j++){
            LensRect b=lensTopTarget(l,j);
            assert(a.y>=b.y+b.height || a.x>=b.x+b.width-0.001);
        }
    }
}
int main(void) {
    for(int width=240;width<=1024;width++){
        for(int pip=0;pip<=1;pip++)for(int quality=0;quality<=1;quality++)
            topTargets(width,pip,quality);
        LensLayout l=lensChromeLayout(width,1,0);
        assert(l.bottomWidth<=width && l.track>=44 && l.rail>=44);
        for(int i=0;i<5;i++){
            LensRect a=lensDeckTarget(l,i);
            assert(a.width>=44 && a.height>=44 && a.x>=0 && a.x+a.width<=l.bottomWidth+0.001);
            if(i>0){
                LensRect b=lensDeckTarget(l,i-1);
                assert(a.x>=b.x+b.width-0.001);
            }
        }
        if(width>=320){
            assert(l.topRows==1 && l.topWidth<=width-24 && l.rail>=56 && l.track>=144);
            LensLayout q=lensChromeLayout(width,1,1);
            assert(q.topRows==1 && q.topWidth<=width-24 && q.gap>=3);
        }
    }
    assert(lensChromeLayout(280,1,1).topRows==2);
    assert(lensChromeLayout(320,0,0).topRows==1);
    assert(lensChromeLayout(844,0,0).topWidth<lensChromeLayout(844,1,1).topWidth);
    for(int w=240;w<=1024;w+=16)for(int h=240;h<=1024;h+=16){
        for(int header=60;header<=112;header+=13){
            TrackPopupLayout p=lensTrackLayout(w,h,120*56,header);
            assert(p.width<=344 && p.width<=w-24);
            assert(p.height<=420 && p.height<=h-24);
            assert(p.height-header>=44);
            p=lensTrackLayout(w,h,100,header);
            assert(p.height==100+header);
        }
    }
    // Transient UIKit resize: no negative frame dimensions.
    LensLayout tiny=lensChromeLayout(1,1,1);
    assert(tiny.bottomWidth>=0 && tiny.topWidth>=0 && tiny.track>=0);
    TrackPopupLayout tinyPopup=lensTrackLayout(1,1,100,65);
    assert(tinyPopup.width>=0 && tinyPopup.height>=0);
    puts("PASS Lens safe widths 240..1024: optional controls, targets, popup and tiny geometry");
}
