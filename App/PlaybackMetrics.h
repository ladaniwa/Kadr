// One AVPlayer session. Seconds on the host clock, never wall-clock timestamps.
// Sampled observations: a wait is not proof of congestion. Unknown gaps stay unknown.
typedef struct {
    double origin, last, position, firstFrame, start, preload, played, wait;
    double currentWait, lastRecovery, missing, restoredAt, networkRecovery;
    unsigned stops, changes, height;
    int observed, playing, waiting, preloading, offline;
} PlaybackMetrics;

static PlaybackMetrics beginMetrics(double now) {
    return (PlaybackMetrics){.origin=now,.firstFrame=-1,.start=-1,.lastRecovery=-1,.networkRecovery=-1};
}
static void metricsInterrupt(PlaybackMetrics *m) {
    m->waiting=m->playing=0;
    m->currentWait=m->restoredAt=0;
}
static void metricsSeek(PlaybackMetrics *m) {
    metricsInterrupt(m);
    m->observed=0;
}
static void metricsPath(PlaybackMetrics *m, double now, int online) {
    if(!online)m->restoredAt=0;
    else if(m->offline && m->waiting)m->restoredAt=now;
    m->offline=!online;
}
static void metricsSample(PlaybackMetrics *m, double now, double pos, double speed, int status,
                          int display, int preload, double duration, unsigned height) {
    double dt=m->observed?now-m->last:0;
    if(dt<0 || !__builtin_isfinite(dt) || !__builtin_isfinite(pos))return;
    if(m->preloading)m->preload+=dt;
    m->preloading=preload;
    double advance=pos-m->position;
    if(dt>4){
        m->missing+=dt;
        metricsInterrupt(m);
    }else if(m->observed && (advance< -0.25 || advance>dt*(speed>2?speed:2)+1)){
        metricsSeek(m);
    }
    m->observed=1;m->position=pos;m->last=now;
    if(display && m->firstFrame<0)m->firstFrame=now-m->origin;
    if(m->playing && advance>0)m->played+=advance;
    if(preload || status==0 || (duration>0 && pos>=duration-0.05)){
        metricsInterrupt(m);
        return;
    }
    if(m->waiting){
        m->currentWait+=dt;
        m->wait+=dt;
    }
    if(status==2){
        if(m->start<0)m->start=now-m->origin;
        if(m->waiting)m->lastRecovery=m->currentWait;
        if(m->restoredAt>0)m->networkRecovery=now-m->restoredAt;
        if(height && m->height && height!=m->height)m->changes++;
        if(height)m->height=height;
        metricsInterrupt(m);
        m->playing=1;
    }else if(status==1 && m->playing){
        m->playing=0;m->waiting=1;m->stops++;
    }
}
