#include "../App/GestureMath.h"
#define CHECK(condition) do { if(!(condition))return __LINE__; } while(0)
int main(void) {
    CHECK(kadrPinchIntent(1)==0 && kadrPinchIntent(1.079)==0 && kadrPinchIntent(.921)==0);
    CHECK(kadrPinchIntent(1.08)==1 && kadrPinchIntent(.92)==-1);
    CHECK(!kadrPinchIntent(0) && !kadrPinchIntent(-1));
    CHECK(!kadrPinchIntent(__builtin_nan("")) && !kadrPinchIntent(__builtin_inf()));
    CHECK(kadrViewportTurn(393,852,852,393) && kadrViewportTurn(852,393,393,852));
    CHECK(!kadrViewportTurn(852,393,852,372) && !kadrViewportTurn(393,852,393,793));
    CHECK(!kadrViewportTurn(0,0,852,393));
    CHECK(dragAxis(160,0,0,320)==DragNone);
    CHECK(dragAxis(190,40,80,320)==DragBrightness);
    CHECK(dragAxis(140,-40,-80,320)==DragVolume);
    CHECK(dragAxis(250,-80,40,320)==DragTime);
    CHECK(dragLevel(0.5,-500,300,DragVolume)==1);
    CHECK(dragLevel(0.5,500,300,DragVolume)==0);
    CHECK(dragLevel(0.5,500,300,DragBrightness)==0.05);
    CHECK(dragLevel(0.5,-45,300,DragBrightness)==0.75);
    CHECK(seekInRange(200,50,20,90,100)==90);
    CHECK(seekInRange(200,50,20,120,100)==100);
    CHECK(seekInRange(0,50,20,90,100)==20);
    CHECK(seekInRange(30,50,0,40,100)==-1);
    CHECK(seekInRange(80,50,60,100,100)==-1);
    CHECK(seekInRange(80,50,0,100,__builtin_inf())==-1);
    CHECK(seekInRange(80,50,0,100,100)==80);
    // Inline portrait, notched portrait, physical landscape and rotated stage.
    const double sizes[][6]={{320,568,0,20,0,0},{375,812,0,44,0,34},{390,844,0,47,0,34},
        {430,932,0,59,0,34},{568,320,0,0,0,0},{844,390,47,0,47,21},{932,430,59,0,59,21}};
    for(unsigned i=0;i<sizeof(sizes)/sizeof(sizes[0]);i++){
        const double *d=sizes[i];
        double w=d[0],h=d[1],l=d[2],t=d[3],r=d[4],b=d[5];
        double panel=h-t-b;
        CHECK(!kadrPanelReceives(panel-57,panel,0));
        CHECK(kadrPanelReceives(panel-56,panel,0));
        CHECK(kadrPanelReceives(panel-112,panel,112));
        CHECK(!kadrPanelReceives(panel-113,panel,112));
        CHECK(!kadrPanelReceives(panel-112,panel,0));
        for(int full=0;full<2;full++){
            int turn=full && h>w;
            double sw=full?(turn?h:w):w-l-r,sh=full?(turn?w:h):panel-56;
            KadrStageArea a=kadrStageArea(sw,sh,full,turn,l,t,r,b);
            KadrStageArea pills[]={kadrPill(a,224,.83),kadrPill(a,254,.69),
                kadrPill(a,208,.62),kadrPill(a,254,.28),
                {a.left+a.width-112,a.top+16,44,44},{a.left+a.width-162,a.top+16,44,44}};
            for(unsigned j=0;j<6;j++){
                KadrStageArea f=pills[j];
                CHECK(f.width>=44 && f.height>=44);
                CHECK(f.left>=a.left && f.top>=a.top);
                CHECK(f.left+f.width<=a.left+a.width && f.top+f.height<=a.top+a.height);
                double x=f.left+f.width/2,y=f.top+f.height/2;
                double px=turn?w-y:(full?x:l+x),py=turn?x:(full?y:t+y);
                CHECK(px>=l && px<w-r && py>=t && py<h-b);
                CHECK(full || !kadrPanelReceives(py-t,panel,0));
            }
        }
    }
    return 0;
}
