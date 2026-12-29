// One AVPlayer session. Seconds on the host clock, never wall-clock timestamps.
// Sampled observations: a wait is not proof of congestion. Unknown gaps stay unknown.
typedef struct {
    double origin, last, position, firstFrame, start, preload, played, wait;
    double firstMovement, startupWait, speed;
    double currentWait, lastRecovery, missing, restoredAt, networkRecovery;
    unsigned stops, changes, height;
    int observed, active, playing, waiting, preloading, offline;
} PlaybackMetrics;

static PlaybackMetrics beginMetrics(double now) {
    return (PlaybackMetrics){.origin=now,.last=now,.firstMovement=-1,.firstFrame=-1,.start=-1,.lastRecovery=-1,.networkRecovery=-1};
}
static void metricsInterrupt(PlaybackMetrics *m) {
    m->active=m->waiting=m->playing=0;
    m->currentWait=m->restoredAt=0;
}
static void metricsSeek(PlaybackMetrics *m) {
    metricsInterrupt(m);
    m->observed=m->preloading=0;
}
static void metricsPath(PlaybackMetrics *m, double now, int online) {
    if(!online)m->restoredAt=0;
    else if(m->offline && m->waiting)m->restoredAt=now;
    m->offline=!online;
}
static void metricsSample(PlaybackMetrics *m, double now, double pos, double speed, int status,
                          int display, int preload, double duration, unsigned height) {
    if(!__builtin_isfinite(now) || now<m->last || (m->observed && now==m->last) ||
       !__builtin_isfinite(pos) || pos<0 || !__builtin_isfinite(speed))return;
    double dt=m->observed?now-m->last:0, advance=pos-m->position;
    double rate=m->speed>speed?m->speed:speed;
    // Explicit jumps reset the baseline via metricsSeek. Also reject implausible
    // deltas if the notification is late, including resume at a nonzero position.
    if(dt>4){
        m->missing+=dt;
        metricsSeek(m);
    }else if(m->observed && (advance< -0.05 || advance>dt*(rate>1?rate:1)+0.1)){
        metricsSeek(m);
    }
    if(m->preloading)m->preload+=dt;
    m->observed=1;m->position=pos;m->last=now;m->speed=speed;m->preloading=preload;
    if(display && m->firstFrame<0)m->firstFrame=now-m->origin;
    // Attribute a bounded interval to the previous observation, including
    // the last interval before pause. Never charge the following paused span.
    if(m->active && m->firstMovement<0){
        if(advance>0.001)m->firstMovement=m->startupWait+dt;
        else m->startupWait+=dt;
    }
    if(m->playing && advance>0)m->played+=advance;
    if(m->waiting){
        m->currentWait+=dt;
        m->wait+=dt;
    }
    if(preload || status==0 || (duration>0 && pos>=duration-0.05)){
        metricsInterrupt(m);
        return;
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
        m->playing=0;
        if(m->firstMovement>=0){m->waiting=1;m->stops++;}
    }
    m->active=status==1 || status==2;
}
