#include "../App/SessionState.h"
#include "../App/PlaybackMetrics.h"
#include "../App/StreamTraffic.h"
#define CHECK(condition) do { if(!(condition))return __LINE__; } while(0)
#define KADR_COMMAND(name, scope) static const KadrScope op_##name=Scope##scope;
#include "../App/Bridge.def"
#undef KADR_COMMAND
#include "../App/MeteredPolicy.h"
int main(void) {
    StreamTraffic log={0};
    CHECK(!log.hasEvent && !kadrCurrentRates(log,-1));
    kadrAppendTraffic(&log,0,0,0,0);
    CHECK(log.hasEvent && !log.missingBytes && !log.missingStalls && !log.bytes && !log.stalls);
    CHECK(kadrCurrentRates(log,-1) && log.rate==0 && log.peak==0);
    CHECK(!kadrCurrentRates(log,0)); // same log after a path or quality change
    kadrAppendTraffic(&log,120,0,210,80);
    CHECK(kadrCurrentRates(log,0) && log.bytes==120 && log.rate==210 && log.peak==80);
    kadrAppendTraffic(&log,-1,1,-1,0);
    CHECK(log.missingBytes && !log.missingStalls && log.stalls==1 && log.rate<0 && log.peak==0);
    kadrAppendTraffic(&log,100,-1,0,__builtin_nan(""));
    CHECK(log.bytes==220 && log.missingBytes && log.missingStalls && log.rate==0 && log.peak<0);
    CHECK(!kadrLogMetric(__builtin_inf()) && !kadrLogMetric(9007199254740992.));
    MeterPolicy hour={MeterHour,100000,100};
    CHECK(meterCurrent(hour,101000,1100));CHECK(!meterCurrent(hour,103600,3700));
    CHECK(!meterCurrent(hour,99999,101));CHECK(!meterCurrent(hour,100100,50));
    CHECK(!meterCurrent(hour,100500,110));CHECK(meterCurrent((MeterPolicy){MeterAlways,0,0},100000,2));
    CHECK(!meterCurrent((MeterPolicy){MeterAsk,0,0},100000,2));
    for(int mask=0;mask<64;mask++)CHECK(!!meterFreeFallback(mask&1,mask&2,mask&4,mask&8,mask&16,mask&32)==(mask==27));
    CHECK(meterHostName("example.org") && !meterHostName("a.local") && !meterHostName("127.0.0.1"));
    for(int mask=0;mask<64;mask++)CHECK(!!meterLaunch(mask&1,mask&2,mask&4,mask&8,mask&16,mask&32)==(mask==63));
    for(int bits=0;bits<8;bits++){
        KadrAssetAccess access=kadrAssetAccess(bits&1,bits&2,bits&4);
        CHECK(access.cellular==((bits&3)==3));
        CHECK(access.expensive==((bits&5)==5));
    }
    CHECK(kadrPermit(1,1,1,3,3));
    CHECK(!kadrPermit(1,1,1,1,3) && !kadrPermit(1,1,0,3,3) && !kadrPermit(0,1,1,3,3));
    CHECK(!kadrPermit(1,1,1,3.5,3));
    CHECK(kadrSuspend(1,1,0,0) && kadrSuspend(0,0,0,1) && kadrSuspend(1,0,0,1));
    CHECK(!kadrSuspend(1,0,0,0) && !kadrSuspend(1,1,1,1));
    CHECK(!kadrSuspend(0,0,0,0) && kadrSuspend(0,0,0,1));
    CHECK(!kadrNeedsHandoff(1,1,1,1,1,1,1)); // Explicit session, Wi-Fi -> cellular.
    CHECK(!kadrNeedsHandoff(0,0,0,1,1,0,1)); // Offline gap.
    CHECK(!kadrNeedsHandoff(1,0,0,1,1,0,1)); // Back to Wi-Fi.
    CHECK(kadrNeedsHandoff(1,1,0,1,1,1,1)); // Denial always wins.
    CHECK(kadrNeedsHandoff(1,1,1,0,0,1,1)); // Asset predates grant.
    CHECK(kadrNeedsHandoff(1,1,1,1,0,1,1)); // Expensive Wi-Fi only.
    CHECK(kadrNeedsHandoff(1,0,0,1,1,0,0)); // Revoked.
    CHECK(kadrTicketFresh(124,5) && !kadrTicketFresh(125,5) && !kadrTicketFresh(2,5));
    CHECK(!kadrTicketFresh(__builtin_nan(""),5));
    CHECK(kadrVODPoint(0.25,45,0,45) && kadrVODPoint(15,45,14,17));
    CHECK(!kadrVODPoint(15,0,0,20) && !kadrVODPoint(15,__builtin_inf(),0,20));
    CHECK(!kadrVODPoint(15,45,16,18) && !kadrVODPoint(45,45,0,45));
    // Paused restore, AVKit Play (stale latch), waiting, Lens Play and user pause.
    CHECK(!kadrHandoffRun(0,0,0,1,0,0,123));
    CHECK(kadrHandoffRun(2,0,0,1,0,0,123) && kadrHandoffRun(1,0,0,1,0,0,123));
    CHECK(kadrHandoffRun(2,0,0,0,0,0,123) && !kadrHandoffRun(0,0,0,0,0,0,123));
    CHECK(!kadrHandoffRun(2,1,0,1,0,0,123) && !kadrHandoffRun(2,0,1,1,0,0,123));
    CHECK(!kadrHandoffRun(2,0,0,1,1,0,123) && !kadrHandoffRun(2,0,0,1,0,123,123));
    CHECK(kadrContinue(1,0,0,0,123) && !kadrContinue(0,0,0,0,123));
    CHECK(!kadrContinue(1,1,0,0,123) && !kadrContinue(1,0,1,0,123));
    CHECK(!kadrContinue(1,0,0,122,123) && kadrContinue(1,0,0,124,123));
    KadrPreload start={0};
    CHECK(!kadrPreloadDone(&start,0,0,30,120));
    CHECK(!kadrPreloadDone(&start,7,1,30,120));
    CHECK(!kadrPreloadDone(&start,14,1.1,30,120));
    CHECK(kadrPreloadDone(&start,15,1.1,30,120));
    start=(KadrPreload){0};
    for(int i=0;i<30;i++)CHECK(!kadrPreloadDone(&start,i,i,60,120));
    CHECK(kadrPreloadDone(&start,30,30,60,120));
    CHECK(kadrPreloadDone(&start,0,0,60,0));
    CHECK(kadrPreloadDone(&start,0,10,60,10));
    CHECK(kadrPreloadDone(&start,0,15,15,100));
    PlaybackMetrics m=beginMetrics(10);
    // Waiting for the first frame, a preload and an initial seek aren't stalls.
    metricsSample(&m,11,0,0,1,0,0,600,0);
    metricsSample(&m,12,0,0,0,1,1,600,720);
    metricsSample(&m,14,0,0,1,1,0,600,720);
    metricsSample(&m,15,0,1,2,1,0,600,720);
    CHECK(m.firstFrame==2 && m.start==5 && m.preload==2 && !m.stops);
    metricsSample(&m,16,1,0,1,1,0,600,720);
    metricsPath(&m,16.1,0);
    metricsSample(&m,17,1,0,1,1,0,600,720);
    metricsPath(&m,17.5,1);
    metricsSample(&m,19,1,1,2,1,0,600,480);
    CHECK(m.played==1 && m.stops==1 && m.wait==3 && m.lastRecovery==3);
    CHECK(m.networkRecovery==1.5 && m.changes==1);
    metricsSample(&m,20,2,0,0,1,0,600,480);
    metricsSample(&m,21,2,0,1,1,0,600,480);
    metricsSample(&m,22,2,1,2,1,0,600,480);
    metricsSeek(&m);
    metricsSample(&m,23,55,0,1,1,0,600,480);
    metricsSample(&m,24,55,1,2,1,0,600,480);
    metricsSample(&m,25,22,0,1,1,0,600,480);
    metricsSample(&m,26,22,1,2,1,0,600,480);
    metricsSample(&m,36,22,0,1,1,0,600,480);
    metricsSample(&m,37,598,2,2,1,0,600,480);
    metricsSample(&m,38,600,0,1,1,0,600,480);
    CHECK(m.stops==1 && m.wait==3 && m.missing==10 && m.played==4);
    m=beginMetrics(40);
    CHECK(!m.wait && !m.stops && m.start<0 && m.networkRecovery<0);
    // Ready and "playing" with a frozen clock, then a real media-time advance.
    m=beginMetrics(100);
    for(int i=0;i<=5;i++)metricsSample(&m,100+i,0,1,2,1,0,60,720);
    CHECK(m.firstFrame==0 && m.start==0 && m.firstMovement==-1 && m.startupWait==5);
    metricsSample(&m,106,1,1,2,1,0,60,720);
    CHECK(m.firstMovement==6 && m.startupWait==5 && !m.wait && !m.stops);
    metricsSample(&m,107,2,0,1,1,0,60,720);
    metricsSample(&m,108,2,0,1,1,0,60,720);
    metricsSample(&m,109,2,0,0,1,0,60,720);
    metricsSample(&m,112,2,0,0,1,0,60,720);
    CHECK(m.wait==2 && m.stops==1 && m.lastRecovery==-1 && m.firstMovement==6);

    // Audio only. Pause during startup, preload, seek and long gap do not advance it.
    m=beginMetrics(0);
    metricsSample(&m,0,0,0,1,0,0,120,0);
    metricsSample(&m,1,0,0,0,0,0,120,0);
    metricsSample(&m,3,0,0,0,0,1,120,0);
    metricsSample(&m,5,0,1,2,0,0,120,0);
    metricsSeek(&m);
    metricsSample(&m,6,72,1,2,0,0,120,0);
    metricsSample(&m,12,78,2,2,0,0,120,0);
    metricsSample(&m,11,79,2,2,0,0,120,0);
    metricsSample(&m,12,79,2,2,0,0,120,0);
    metricsSample(&m,__builtin_nan(""),79,2,2,0,0,120,0);
    CHECK(m.firstMovement==-1 && m.startupWait==1 && m.missing==6 && m.preload==2);
    metricsSample(&m,13,80,2,2,0,0,120,0);
    CHECK(m.firstFrame==-1 && m.firstMovement==2 && m.played==2 && !m.stops);

    m=beginMetrics(0);
    metricsSample(&m,0,0,1,2,1,0,90,720);
    metricsSample(&m,1,89.99,1,2,1,0,90,720);
    metricsSample(&m,2,90,0,1,1,0,90,720);
    CHECK(!m.stops && !m.startupWait && m.firstMovement==-1 && !m.played);
    metricsSample(&m,3,5,1,2,1,0,90,720);
    metricsSample(&m,4,5,0,1,1,0,90,720);
    metricsSample(&m,5,5,1,2,1,0,90,720);
    CHECK(!m.stops && !m.wait && m.startupWait==2 && m.firstMovement==-1);
    metricsSample(&m,6,6,1,2,1,0,90,720);
    CHECK(m.firstMovement==3 && !m.stops && !m.wait);


    CHECK(!kadrStartupExpired(0,0,43999,0,0));
    CHECK(kadrStartupExpired(0,0,45000,0,0));
    CHECK(!kadrStartupExpired(1,1,46000,0,44000));
    CHECK(kadrStartupExpired(1,1,89000,0,44000));
    CHECK(!kadrStartupExpired(1,0,90000,0,44000));
    CHECK(kadrPhase(0,0,0,0)==KadrIdle);
    CHECK(kadrPhase(0,0,0,1)==KadrPreparing);
    CHECK(kadrPhase(0,0,1,0)==KadrBrowsing);
    CHECK(kadrPhase(0,1,0,0)==KadrPlaying);
    CHECK(kadrPhase(1,1,1,1)==KadrClearing);
    CHECK(kadrAccepts(op_ready,KadrIdle));
    CHECK(kadrAccepts(op_ready,KadrClearing));
    CHECK(!kadrAccepts(op_save,KadrClearing));
    CHECK(!kadrAccepts(op_learning,KadrClearing));
    CHECK(!kadrAccepts(op_open,KadrClearing));
    CHECK(kadrEpisode(1,0,0,1,8)==EpisodeWait);
    CHECK(kadrEpisode(1,1,1,7,8)==EpisodeMatch);
    CHECK(kadrEpisode(1,1,0,2,8)==EpisodeReject);
    CHECK(kadrEpisode(1,0,0,8,8)==EpisodeReject);
    CHECK(kadrEpisode(0,1,1,2,8)==EpisodeReject);
    CHECK(!kadrAccepts(op_counters,KadrPreparing));
    CHECK(kadrAccepts(op_counters,KadrBrowsing));
    CHECK(kadrAccepts(op_counters,KadrPlaying));
    CHECK(kadrAccepts(op_sessionPresence,KadrBrowsing));
    CHECK(!kadrAccepts(op_sessionPresence,KadrIdle) && !kadrAccepts(op_sessionPresence,KadrPlaying));
    CHECK(!kadrAccepts(op_sessionPresence,KadrPreparing) && !kadrAccepts(op_sessionPresence,KadrClearing));
    CHECK(kadrAccepts(op_command,KadrBrowsing));
    CHECK(!kadrAccepts(op_command,KadrPlaying));
    CHECK(!kadrAccepts(op_lock,KadrBrowsing));
    CHECK(kadrAccepts(op_lock,KadrPlaying));
    CHECK(!kadrLearningReady(0,0)); // Failed read, including protected data.
    CHECK(!kadrLearningReady(1,65));
    CHECK(kadrLearningReady(1,0)); // Missing or pending explicit deletion.
    CHECK(kadrLearningReady(1,64));
    CHECK(kadrLearningReady(1,15)); // Subsequent successful read.
    for(int saved=0;saved<2;saved++){
        CHECK(kadrWriteResult(1,1,saved)==WriteDiscard);
        CHECK(kadrWriteResult(1,0,saved)==WriteDiscard);
        CHECK(kadrWriteResult(0,0,saved)==WriteNext);
    }
    CHECK(kadrWriteResult(0,1,0)==WriteRetryLater);
    CHECK(kadrWriteResult(0,1,1)==WriteComplete);
    return 0;
}
