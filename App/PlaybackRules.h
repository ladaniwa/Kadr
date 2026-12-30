#pragma once
// Monotonic seconds. Stop holding the player when the contiguous range plateaus.
typedef struct { double start, progress, best; int active; } KadrPreload;
static inline int kadrPreloadDone(KadrPreload *s,double now,double buffer,double goal,double remaining) {
    if(!(remaining>0 && goal>0) || buffer>=goal || buffer>=remaining-0.05)return 1;
    if(!s->active)*s=(KadrPreload){now,now,buffer,1};
    if(buffer>=s->best+0.25){s->best=buffer;s->progress=now;}
    return now<s->start || now-s->start>=30 || now-s->progress>=8;
}

// A slow connection can consume the whole readiness budget before a seek begins.
static inline int kadrStartupExpired(int ready, int seeking, double now, double opened, double seekStarted) {
    if(seeking)return now-seekStarted>=45000;
    return !ready && now-opened>=45000;
}

static inline int kadrVODPoint(double pos,double duration,double start,double end){
    return __builtin_isfinite(duration) && duration>0 && pos>=0 && pos<duration &&
        __builtin_isfinite(end) && start>=0 && start<=pos && pos<end;
}
