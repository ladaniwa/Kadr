#pragma once
#ifndef KADR_CROSS
#import <WebKit/WebKit.h>
#endif
@class KadrNetworkGuard;
@protocol KadrSiteHost <WKScriptMessageHandler, WKScriptMessageHandlerWithReply, WKNavigationDelegate>
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m;
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m replyHandler:(void (^)(id,NSString*))reply;
- (void)emit:(NSString*)event value:(id)value;
- (BOOL)storedStandardHost:(NSString*)host;
- (NSUInteger)siteGeneration;
- (BOOL)siteClearing;
- (BOOL)siteInactive;
- (BOOL)deferSite;
- (void)presentURL:(NSURL*)url;
@end

@interface KadrSiteSession : NSObject
- (instancetype)initWithHost:(id<KadrSiteHost>)host;
- (void)registerPanel:(WKUserContentController*)controller;
@property(nonatomic,readonly) WKWebView *site;
@property(nonatomic,readonly) NSString *domain;
@property(nonatomic,readonly) NSInteger webSession;
@property(nonatomic,readonly) BOOL blocking, privateMode, preparingRules;
@property(nonatomic,readonly) NSURL *waitingURL;
- (void)begin:(NSDictionary*)msg url:(NSURL*)url gesture:(BOOL)required;
- (WKWebView*)createView:(CGRect)bounds;
- (void)didLoad;
- (void)closeSite;
- (void)resetIdentity;
- (void)forgetPrivateMode;
- (void)releaseIdleRules;
- (void)finishRules;
- (void)checkSessionPresence:(NSNumber*)ticket savedHost:(NSString*)saved;
- (void)invalidateCommands;
@property(nonatomic,readonly) NSUInteger documentID;
@property(nonatomic,readonly) BOOL hasCommittedDocument;
- (void)navigationStarted:(WKNavigation*)navigation;
- (BOOL)currentNavigation:(WKNavigation*)navigation;
- (void)committedDocument;
- (void)recoverProvisional:(WKNavigation*)navigation completion:(void (^)(BOOL))completion;
- (void)verifyFrame:(WKScriptMessage*)message completion:(void (^)(BOOL))completion;
- (void)enqueue:(NSDictionary*)msg generation:(NSUInteger)generation now:(double)now;
- (NSArray*)commandsFor:(NSDictionary*)v top:(BOOL)top guard:(KadrNetworkGuard*)guard
             generation:(NSUInteger)generation epoch:(NSUInteger)pathEpoch now:(double)now;
#ifdef KADR_STORE_TEST
- (void)installFixtureView:(WKWebView*)view;
- (BOOL)hasCommands;
#endif
@end
