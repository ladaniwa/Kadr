#pragma once
#ifdef KADR_CROSS
#if __has_include(<UIKit/UIKit.h>)
#error Use the iOS SDK when available
#endif
#import "../tools/Bindings.h"
#else
#import <Foundation/Foundation.h>
#endif

// Main queue. No player, WebView, controller or persistent viewing history.
// A saved policy is not a path permit. Only a user launch or an exact,
// short-lived continuation can use it.
@interface KadrNetworkGuard : NSObject
@property(nonatomic,readonly) BOOL permitted, session, timed, suspended;
@property(nonatomic,readonly) NSUInteger revision;
@property(nonatomic,readonly) NSString *host, *page, *episode, *frame;
- (void)observeFrame:(NSString*)frame playing:(BOOL)playing;
- (BOOL)freshFrame;
- (BOOL)wasPlaying;
- (void)armContinuation;
- (BOOL)consumeContinuation;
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
- (void)parkGeneration:(NSUInteger)generation webSession:(NSInteger)webSession;
- (BOOL)canReturn:(NSUInteger)generation webSession:(NSInteger)session;
- (BOOL)resumeGeneration:(NSUInteger)generation costly:(BOOL)costly;
@end
