#import "KadrNetworkGuard.h"
#import "KadrStore.h"
#import "MeteredPolicy.h"
#ifndef KADR_CROSS
#import <UIKit/UIKit.h>
#endif
#include <mach/mach_time.h>

// Consent includes device sleep, unlike media presentation clocks.
static double meterClock(void) {
    mach_timebase_info_data_t scale={0};
    if(mach_timebase_info(&scale)!=0 || !scale.denom || !scale.numer)return -1;
    return (double)mach_continuous_time()*(double)scale.numer/(double)scale.denom/1e9;
}

static BOOL numeric(id value){
    return [value isKindOfClass:[NSNumber class]] &&
        CFGetTypeID((__bridge CFTypeRef)value)!=CFBooleanGetTypeID();
}
static BOOL exact(id value,double n){ return numeric(value) && [value doubleValue]==n; }
static BOOL available(void){ return [UIApplication sharedApplication].protectedDataAvailable; }
static BOOL current(MeterPolicy p){
    return available() && meterCurrent(p,[NSDate date].timeIntervalSince1970,meterClock());
}
#ifdef KADR_CROSS
@interface NSString (KadrHomeDecoding)
- (NSString*)stringByRemovingPercentEncoding;
@end
#endif

// Match Sources.home precedence, including an explicit "/" overriding a preset.
// This comparison only classifies teardown. Foreground access still requires policyOpen.
static BOOL matchesSavedHome(NSString *raw,NSString *host,NSString *page){
    if(!raw.length || raw.length>64000)return NO;
    id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]])return NO;
    NSArray *hosts=root[@"hosts"];
    if(![hosts isKindOfClass:[NSArray class]] || hosts.count>15)return NO;
    BOOL known=NO;
    for(NSUInteger i=0;i<hosts.count;i++)if([host isEqual:hosts[i]])known=YES;
    if(!known)return NO;
    id node=root;
    NSArray *keys=@[@"sources",@"items",host];
    for(NSUInteger i=0;i<keys.count;i++){
        node=node[keys[i]];
        if(node && ![node isKindOfClass:[NSDictionary class]])return NO;
    }
    NSString *path=node[@"path"];
    if(path && ![path isKindOfClass:[NSString class]])return NO;
    if(!path.length){
        NSDictionary *presets=@{@"www.mosfilm.ru":@"/cinema/",@"act.hdrezka.inc":@"/filmy/",@"www.kmdb.or.kr":@"/eng/main"};
        path=presets[host] ?: @"/";
    }
    if(path.length>500 || ![path hasPrefix:@"/"] ||
       ![page isEqual:[NSString stringWithFormat:@"https://%@%@",host,path]])return NO;
    NSString *decoded=[path stringByRemovingPercentEncoding];
    NSString *unsafe=@"(?is).*(?:[?#\\\\@\\x00-\\x1f\\x7f]|//|%[0-9a-f]{2}|/\\.{1,2}(?:/|$)|"
        @"/(?:account|auth|callback|login|oauth|password|register|reset|session|token|user|access_token|"
        @"auth_token|signature|sig|bearer|expires|key|secret)(?:[/.;=]|$)).*";
    return decoded && ![[NSPredicate predicateWithFormat:@"SELF MATCHES %@",unsafe] evaluateWithObject:decoded];
}
@implementation KadrNetworkGuard {
    MeterPolicy _policy;
    BOOL _pending, _inactive, _locked, _cleared;
    double _observed;
    NSUInteger _parkGeneration, _parkRevision;
    NSInteger _parkSession;
    double _parkTime;
}
@synthesize permitted=_permitted, session=_session, revision=_revision, suspended=_suspended;
@synthesize host=_host, page=_page, episode=_episode, frame=_frame;
- (void)observeFrame:(NSString*)frame {
    if(_suspended || !_host)return;
    _frame=frame;_observed=meterClock();
}
- (BOOL)idleHome:(NSString*)url settings:(NSString*)settings pending:(NSString*)pending {
    return _inactive && _host && _session && !_suspended && !_locked && !_pending &&
        !_frame && !_episode.length && [_page isEqual:url] && current(_policy) &&
        meterHostName(_host.UTF8String) && matchesSavedHome(settings,_host,_page) &&
        (!pending || matchesSavedHome(pending,_host,_page));
}
- (BOOL)freshFrame {
    double now=meterClock();
    return _frame.length && _observed>=0 && now>=_observed && now-_observed<4.2;
}
// A recent sensor observation identifies a frame, never play intent.
- (BOOL)canRestoreFrame:(NSString*)frame episode:(NSString*)episode {
    return _host && _session && !_inactive && !_suspended && !_locked && !_pending &&
        current(_policy) && [_frame isEqual:frame] && [_episode isEqual:episode];
}
- (BOOL)timed { return meterDuration(_policy.mode)>0; }
- (BOOL)forget {
    if(!available())return NO;
    NSString *name=@"metered-policy.json";
    if(KadrStoreWriteSnapshot(name,@"{\"v\":1,\"mode\":0,\"wall\":0,\"uptime\":0}"))return YES;
    // fileExistsAtPath also returns false on access errors. Never trust the
    // ordinary best-effort delete result as proof that authority was revoked.
    BOOL absent=KadrStoreRemoveVerified(name);
    return meterRevoked(0,available(),absent);
}
- (BOOL)retryRevocation {
    if(!_pending || !(_cleared ? KadrStoreRemoveVerified(@"metered-policy.json") : [self forget]))return NO;
    _cleared=NO;
    _pending=NO;_revision++;return YES;
}
- (void)load {
    // Reloading the panel must never resurrect an uncommitted revocation.
    if(_pending || _host || _locked)return;
    _revision++;_policy=(MeterPolicy){0};
    if(!available()){_locked=YES;return;}
    NSString *raw=KadrStoreRead(@"metered-policy.json");
    if(!raw.length || raw.length>512)return;
    id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]] || [root count]!=4 || !exact(root[@"v"],1) ||
       !numeric(root[@"mode"]) || !numeric(root[@"wall"]) || !numeric(root[@"uptime"]))return;
    for(int mode=MeterHour;mode<=MeterAlways;mode++)if(exact(root[@"mode"],mode)){
        MeterPolicy candidate={(MeterMode)mode,[root[@"wall"] doubleValue],[root[@"uptime"] doubleValue]};
        if(meterCurrent(candidate,[NSDate date].timeIntervalSince1970,meterClock()))_policy=candidate;
        else _pending=![self forget];
    }
}
- (void)clear {
    [self end];_policy=(MeterPolicy){0};_revision++;_pending=_cleared=YES;
}
// Protected-data loss invalidates access, never the durable preference.
// Unlock rereads disk and rechecks the clock without recreating a session.
- (BOOL)lock {
    if(_locked)return NO;
    _locked=YES;_policy=(MeterPolicy){0};_revision++;
    if(!_session || _host)_permitted=NO;
    return YES;
}
- (BOOL)reloadAfterUnlock {
    if(!_locked || !available())return NO;
    _locked=NO;
    // A failed automatic retry must still leave manual revocation usable.
    if(_pending)return NO;
    [self load];return YES;
}
- (BOOL)expireIfNeeded {
    if(!available())return [self lock];
    if(!_policy.mode || meterCurrent(_policy,[NSDate date].timeIntervalSince1970,meterClock()))return NO;
    if(!available())return [self lock];
    if(self.timed)_pending=![self forget];
    _policy=(MeterPolicy){0};_revision++;return YES;
}
- (NSDictionary*)status {
    double remaining=self.timed?meterDuration(_policy.mode)-(meterClock()-_policy.uptime):0;
    if(!(remaining>0 && remaining<=86400))remaining=0;
    return @{@"mode":@((NSInteger)_policy.mode),@"revision":@((NSInteger)_revision),
        @"remaining":@((NSInteger)remaining),@"viewing":@((BOOL)(_host!=nil && !_suspended)),
        @"canRequest":@((BOOL)(!_inactive && !_locked && !_pending && !_suspended && current(_policy))),
        @"revokePending":@(_pending)};
}
- (BOOL)acceptsChange:(NSDictionary*)msg {
    if(_inactive || _locked || !exact(msg[@"revision"],_revision))return NO;
    for(int i=MeterAsk;i<=MeterAlways;i++)if(exact(msg[@"mode"],i))return YES;
    return NO;
}
- (BOOL)change:(NSDictionary*)msg {
    if(![self acceptsChange:msg])return NO;
    _cleared=NO;
    MeterMode mode=(MeterMode)[msg[@"mode"] integerValue];
    _revision++;_policy=(MeterPolicy){0};
    if(mode==MeterAsk){_pending=![self forget];return !_pending;}
    BOOL timed=meterDuration(mode)>0;
    MeterPolicy p={mode,timed?[NSDate date].timeIntervalSince1970:0,timed?meterClock():0};
    NSDictionary *state=@{@"v":@1,@"mode":@((NSInteger)mode),@"wall":@(p.wall),@"uptime":@(p.uptime)};
    NSData *bytes=[NSJSONSerialization dataWithJSONObject:state options:0 error:0];
    if(!current(p) || !bytes || !KadrStoreWriteSnapshot(@"metered-policy.json",
       [[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding])){
        _pending=![self forget];return NO;
    }
    _policy=p;_pending=NO;return YES;
}
- (BOOL)savedHost:(NSString*)host pending:(NSString*)pending {
    if(![host isKindOfClass:[NSString class]] || host.length>150 || !meterHostName(host.UTF8String))return NO;
    // The approved site list must have been durably saved, not a speculative JS write.

    NSString *raw=KadrStoreRead(@"settings.json");
    if(!raw.length || raw.length>64000)return NO;
    id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]])return NO;
    id hosts=root[@"hosts"];
    if(![hosts isKindOfClass:[NSArray class]] || [hosts count]>15)return NO;
    BOOL known=NO;
    for(NSUInteger i=0;i<[hosts count];i++)if([host isEqual:hosts[i]])known=YES;
    if(!known)return NO;
    if(!pending)return YES;
    id next=[NSJSONSerialization JSONObjectWithData:[pending dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![next isKindOfClass:[NSDictionary class]])return NO;
    NSArray *nextHosts=next[@"hosts"];
    if(![nextHosts isKindOfClass:[NSArray class]] || nextHosts.count>15)return NO;
    for(NSUInteger i=0;i<nextHosts.count;i++)if([host isEqual:nextHosts[i]])return YES;
    return NO;
}

- (BOOL)canLaunchSaved:(BOOL)saved current:(BOOL)path valid:(BOOL)valid {
    return meterLaunch(!_pending && current(_policy),!_inactive,1,saved,path,valid);
}
- (BOOL)freeFallback:(BOOL)saved current:(BOOL)path valid:(BOOL)valid costly:(BOOL)costly {
    return meterFreeFallback(!_pending && current(_policy),!_inactive,saved,path,valid,costly);
}
- (void)beginHost:(NSString*)host page:(NSString*)page episode:(NSString*)episode costly:(BOOL)costly {
    [self end];
    if(_inactive || _locked || !available() || (host && (_pending || !current(_policy))))return;
    _host=host;_page=page;_episode=episode;_session=YES;_permitted=costly;
}
- (void)observePage:(NSString*)page episode:(NSString*)episode {
    if(!_session || _suspended)return;
    _page=page;_episode=episode;
}
- (void)end {
    _frame=nil;
    _host=_page=_episode=nil;_session=_permitted=_suspended=NO;
}
- (void)updateOnline:(BOOL)up paid:(BOOL)paid sameRoute:(BOOL)same {
    if(_host && (_locked || _pending || !current(_policy))){_permitted=NO;return;}
    _permitted=meterPathAccess(up,paid,same,_permitted,_session,_host!=nil,_inactive,_suspended);
}
- (void)permitPath { if(!_inactive && !_locked && available() && !_suspended)_permitted=YES; }
- (void)setInactive:(BOOL)inactive {
    _inactive=inactive;
    if(inactive && (!_session || _host))_permitted=NO;
}
- (BOOL)canHoldFreeSite:(BOOL)transient online:(BOOL)up costly:(BOOL)paid wifi:(BOOL)wifi {
    return meterHoldFreeSite(transient,up,paid,wifi,_inactive && _host && _session &&
        !_locked && !_pending && !_suspended && !_permitted && current(_policy));
}
- (void)parkGeneration:(NSUInteger)generation webSession:(NSInteger)session {
    if(!_host || _suspended)return;
    _parkRevision=_revision;_parkGeneration=generation;_parkSession=session;
    _parkTime=meterClock();_suspended=YES;_permitted=NO;
}
- (BOOL)canReturn:(NSUInteger)generation webSession:(NSInteger)session {
    return _suspended && _host && !_pending &&
        meterReturn(!_inactive,current(_policy),_parkRevision==_revision,
                    _parkGeneration==generation,_parkSession==session,meterClock(),_parkTime);
}
- (BOOL)resumeGeneration:(NSUInteger)generation costly:(BOOL)costly {
    if(![self canReturn:generation webSession:0])return NO;
    _suspended=NO;_permitted=costly;return YES;
}
@end
