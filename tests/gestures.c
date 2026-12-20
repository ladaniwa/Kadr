#include "../App/GestureMath.h"
#define CHECK(condition) do { if(!(condition))return __LINE__; } while(0)
int main(void) {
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
    return 0;
}
