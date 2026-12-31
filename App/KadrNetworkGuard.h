#pragma once
#ifndef KADR_CROSS
#import <Foundation/Foundation.h>
#endif

// Main queue. No player, WebView, controller or persistent viewing history.
// A saved policy is not a path permit. Only a user launch or an exact,
// short-lived continuation can use it.
@interface KadrNetworkGuard : NSObject
@property(nonatomic,readonly) BOOL permitted, session, timed, suspended;
@property(nonatomic,readonly) NSUInteger revision;
@property(nonatomic,readonly) NSString *host, *page, *episode, *frame;
- (void)observeFrame:(NSString*)frame;
- (BOOL)idleHome:(NSString*)url settings:(NSString*)settings pending:(NSString*)pending;
- (BOOL)freshFrame;
- (BOOL)canRestoreFrame:(NSString*)frame episode:(NSString*)episode;
- (NSDictionary*)status;
- (void)load;
- (void)clear;
- (BOOL)lock;
- (BOOL)reloadAfterUnlock;
- (BOOL)expireIfNeeded;
- (BOOL)retryRevocation;
- (BOOL)acceptsChange:(NSDictionary*)message;
- (BOOL)change:(NSDictionary*)message;
- (BOOL)savedHost:(NSString*)host pending:(NSString*)pending;
- (BOOL)canLaunchSaved:(BOOL)saved current:(BOOL)current valid:(BOOL)valid;
- (BOOL)freeFallback:(BOOL)saved current:(BOOL)current valid:(BOOL)valid costly:(BOOL)costly;
- (void)beginHost:(NSString*)host page:(NSString*)page episode:(NSString*)episode costly:(BOOL)costly;
- (void)observePage:(NSString*)page episode:(NSString*)episode;
- (void)end;
- (void)updateOnline:(BOOL)up paid:(BOOL)paid sameRoute:(BOOL)same;
- (void)permitPath;
- (void)setInactive:(BOOL)inactive;
- (BOOL)canHoldFreeSite:(BOOL)transient online:(BOOL)up costly:(BOOL)paid wifi:(BOOL)wifi;
- (void)parkGeneration:(NSUInteger)generation webSession:(NSInteger)webSession;
- (BOOL)canReturn:(NSUInteger)generation webSession:(NSInteger)session;
- (BOOL)resumeGeneration:(NSUInteger)generation costly:(BOOL)costly;
@end
