#import "KadrSiteSession.h"
#import "KadrNetworkGuard.h"
#import "KadrValues.h"
#import "KadrSiteData.h"

// Reuse compiled WebKit lists across launches. Each key is derived from the
// exact bundled JSON, so changing one list leaves the other cache valid.
static void loadRules(NSString *name, NSString *digestKey, void (^done)(WKContentRuleList *)) {
    NSString *digest=[[NSBundle mainBundle] objectForInfoDictionaryKey:digestKey];
    WKContentRuleListStore *store=[WKContentRuleListStore defaultStore];
    if (!textValue(digest,64) || digest.length!=64 || !store) { done(nil); return; }
    NSString *key=[NSString stringWithFormat:@"Kadr-%@-%@",name,digest];
    [store lookUpContentRuleListForIdentifier:key completionHandler:^(WKContentRuleList *cached,NSError *error){
        if (cached) { done(cached); return; }
        NSString *json=resource(name,@"json");
        if (!json.length) { done(nil); return; }
        [store compileContentRuleListForIdentifier:key encodedContentRuleList:json
            completionHandler:^(WKContentRuleList *list,NSError *failure){ done(list); }];
    }];
}

#import "RuleKey.h"
static BOOL ownRuleKey(NSString *key,BOOL hosts) {
    if(key.length!=75)return NO;
    unsigned short chars[75];
    for(NSUInteger i=0;i<75;i++)chars[i]=[key characterAtIndex:i];
    return kadrRuleKey(chars,75,hosts);
}

// WebKit strongly retains handlers. Neither the panel nor the document owns its host.
@interface KadrWebRelay : NSObject <WKScriptMessageHandler, WKScriptMessageHandlerWithReply>
- (instancetype)initWithTarget:(id<KadrSiteHost>)host;
@end
@implementation KadrWebRelay {
    __weak id<KadrSiteHost> target;
}
- (instancetype)initWithTarget:(id<KadrSiteHost>)host {
    if((self=[super init]))target=host;
    return self;
}
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m {
    [target userContentController:uc didReceiveScriptMessage:m];
}
- (void)userContentController:(WKUserContentController*)uc didReceiveScriptMessage:(WKScriptMessage*)m replyHandler:(void (^)(id,NSString*))reply {
    id<KadrSiteHost> owner=target;
    if(owner)[owner userContentController:uc didReceiveScriptMessage:m replyHandler:reply];
    else reply(@{@"op":@""},nil);
}
@end

@implementation KadrSiteSession {
    __weak id<KadrSiteHost> sink;
    KadrWebRelay *relay;
    WKWebView *site;
    NSString *domain;
    NSInteger webSession;
    NSUInteger presenceRevision, documentID;
    WKNavigation *currentNavigation,*lastCommit;
    NSString *documentMarker;
    BOOL provisional;
    BOOL documentCommitted;
    NSMutableArray *verifiedFrames;
    NSMutableArray *webCommands;
    WKContentRuleList *filter,*hostFilter;
    NSURL *waitingURL;
    BOOL preparingRules,blocking,privateMode,episodeAdapter,loginHints,requireWebGesture;
}
@synthesize documentID=documentID;
@synthesize site=site,domain=domain,webSession=webSession,blocking=blocking,privateMode=privateMode;
@synthesize preparingRules=preparingRules,waitingURL=waitingURL;
- (instancetype)initWithHost:(id<KadrSiteHost>)host {
    if((self=[super init])){
        sink=host;
        relay=[[KadrWebRelay alloc] initWithTarget:host];
    }
    return self;
}
- (void)registerPanel:(WKUserContentController*)controller {
    [controller addScriptMessageHandler:relay name:@"controls"];
}
- (void)resetIdentity { webSession=0; presenceRevision++; webCommands=nil; }
- (void)forgetPrivateMode { privateMode=NO; }
- (void)invalidateCommands { webCommands=nil; }
- (void)navigationStarted:(WKNavigation*)navigation {
    presenceRevision++; webCommands=nil;documentID++;
    provisional=YES;documentCommitted=NO;verifiedFrames=nil;currentNavigation=navigation;
}
- (BOOL)currentNavigation:(WKNavigation*)navigation { return currentNavigation==navigation; }
- (BOOL)hasCommittedDocument { return documentCommitted && !provisional; }
- (void)committedDocument {
    documentCommitted=YES;provisional=NO;lastCommit=currentNavigation;
    documentMarker=[NSUUID UUID].UUIDString;
    NSString *script=[NSString stringWithFormat:@"globalThis.kadrCommit='%@'",documentMarker];
    [site evaluateJavaScript:script inFrame:nil inContentWorld:[WKContentWorld defaultClientWorld] completionHandler:nil];
}
// Only the isolated world of the retained document can prove that it survived.
- (void)recoverProvisional:(WKNavigation*)navigation completion:(void (^)(BOOL))completion {
    if(!provisional || navigation!=currentNavigation || !site || !documentMarker){completion(NO);return;}
    NSUInteger serial=documentID;
    WKWebView *view=site;
    __weak KadrSiteSession *weakSelf=self;
    [view evaluateJavaScript:@"globalThis.kadrCommit" inFrame:nil inContentWorld:[WKContentWorld defaultClientWorld]
        completionHandler:^(id marker,NSError *error){
            KadrSiteSession *owner=weakSelf;
            if(!owner || owner->site!=view || !owner->provisional || owner->documentID!=serial)return;
            BOOL retained=!error && [owner->documentMarker isEqual:marker];
            if(retained){
                owner->documentID++;owner->currentNavigation=owner->lastCommit;
                owner->provisional=NO;owner->documentCommitted=YES;
                owner->verifiedFrames=nil;owner->webCommands=nil;
            }
            completion(retained);
        }];
}
// A WKWebView can survive navigation. Confirm each isolated sensor against
// the currently loaded frame before accepting its first observation.
- (void)verifyFrame:(WKScriptMessage*)message completion:(void (^)(BOOL))completion {
    if(!documentCommitted || !site || site!=message.webView){completion(NO);return;}
    NSString *frame=message.body[@"frame"];
    if(message.frameInfo.isMainFrame && [verifiedFrames containsObject:frame]){completion(YES);return;}
    NSUInteger serial=documentID;
    WKWebView *view=site;
    __weak KadrSiteSession *weakSelf=self;
    [view evaluateJavaScript:@"globalThis.kadrSensorFrame"
        inFrame:message.frameInfo.isMainFrame?nil:message.frameInfo
        inContentWorld:[WKContentWorld defaultClientWorld] completionHandler:^(id result,NSError *error){
            KadrSiteSession *owner=weakSelf;
            BOOL valid=owner && !error && owner->site==view && owner->documentCommitted &&
                owner->documentID==serial && [frame isEqual:result];
            if(valid && message.frameInfo.isMainFrame){
                if(!owner->verifiedFrames)owner->verifiedFrames=[NSMutableArray new];
                if(owner->verifiedFrames.count<32)[owner->verifiedFrames addObject:frame];
            }
            completion(valid);
        }];
}
#ifdef KADR_STORE_TEST
- (void)installFixtureView:(WKWebView*)view { site=view; webCommands=[NSMutableArray new]; }
- (BOOL)hasCommands { return webCommands!=nil; }
#endif
- (void)checkSessionPresence:(NSNumber*)ticket savedHost:(NSString*)saved {
    if([sink siteClearing] || (saved ? ![sink storedStandardHost:saved] : !allowed(site.URL,domain)))return;
    WKWebsiteDataStore *store=saved?[WKWebsiteDataStore defaultDataStore]:site.configuration.websiteDataStore;
    NSString *host=saved ?: domain;
    NSUInteger epoch=[sink siteGeneration], revision=++presenceRevision;
    NSInteger session=webSession;
    __weak KadrSiteSession *weakSelf=self;
    NSSet *types=[NSSet setWithArray:@[WKWebsiteDataTypeCookies,WKWebsiteDataTypeLocalStorage]];
    [store fetchDataRecordsOfTypes:types completionHandler:^(NSArray *records){
        KadrSiteSession *owner=weakSelf;
        if(!owner || [owner->sink siteClearing] || epoch!=[owner->sink siteGeneration] || revision!=owner->presenceRevision ||
           session!=owner->webSession)return;
        if(saved){
            if(!store.isPersistent || ![owner->sink storedStandardHost:host])return;
        }else if(owner->site.configuration.websiteDataStore!=store ||
                 ![host isEqualToString:owner->domain] || !allowed(owner->site.URL,host))return;
        int cookies=0,storage=0;
        BOOL uncertain=!records || records.count>512;
        for(NSUInteger i=0;!uncertain && i<records.count;i++){
            WKWebsiteDataRecord *record=records[i];
            NSString *name=record.displayName.lowercaseString;
            if([name isEqualToString:host]){
                cookies|=[record.dataTypes containsObject:WKWebsiteDataTypeCookies];
                storage|=[record.dataTypes containsObject:WKWebsiteDataTypeLocalStorage];
            }else if(name.length && [host hasSuffix:[NSString stringWithFormat:@".%@",name]]){
                uncertain=YES;
            }
        }
        NSDictionary *summary=sessionPresencePayload(store,ticket,saved?-1:session,
            uncertain?-1:cookies,uncertain?-1:storage);
        if(!saved){[owner->sink emit:@"sessionPresence" value:summary];return;}
        // Only the explicit saved-mirror check can request this local classification.
        [store.httpCookieStore getAllCookies:^(NSArray *items){
            KadrSiteSession *current=weakSelf;
            if(!current || [current->sink siteClearing] || [current->sink siteInactive] || [current->sink siteGeneration]!=epoch ||
               current->presenceRevision!=revision || current->webSession!=session ||
               !store.isPersistent || ![current->sink storedStandardHost:host])return;
            NSMutableDictionary *result=[NSMutableDictionary dictionaryWithDictionary:summary];
            result[@"lifetime"]=@(cookieLifetimeMask(items,host));
            [current->sink emit:@"sessionPresence" value:result];
        }];
    }];
}
- (void)closeSite {
    currentNavigation=lastCommit=nil;documentMarker=nil;provisional=NO;documentCommitted=NO;verifiedFrames=nil;
    waitingURL=nil;
    presenceRevision++;
    webCommands = nil;
    [site pauseAllMediaPlaybackWithCompletionHandler:0];
    [site.configuration.userContentController removeScriptMessageHandlerForName:@"sensor" contentWorld:[WKContentWorld defaultClientWorld]];
    [site stopLoading];
    site.navigationDelegate = nil;
    [site removeFromSuperview];
    site = nil;
}
// Called only after the view has installed the current list and started loading.
- (void)pruneRules:(WKContentRuleList*)list hosts:(BOOL)hosts {
    NSString *key=list.identifier;
    NSString *digest=[[NSBundle mainBundle] objectForInfoDictionaryKey:hosts?@"KadrHostsDigest":@"KadrCoreDigest"];
    NSString *current=[NSString stringWithFormat:@"Kadr-%@-%@",hosts?@"hosts":@"rules",digest];
    if(!ownRuleKey(key,hosts) || ![key isEqualToString:current])return;
    WKContentRuleListStore *store=[WKContentRuleListStore defaultStore];
    NSUInteger epoch=[sink siteGeneration];
    __weak KadrSiteSession *weakSelf=self;
    [store getAvailableContentRuleListIdentifiers:^(NSArray *ids){
        KadrSiteSession *owner=weakSelf;
        if(!owner || [owner->sink siteGeneration]!=epoch || [owner->sink siteClearing] || !owner->site ||
           (hosts?owner->hostFilter:owner->filter)!=list)return;
        NSUInteger removed=0;
        for(NSUInteger i=0;i<ids.count && i<256 && removed<8;i++){
            NSString *candidate=ids[i];
            if([candidate isEqualToString:current] || !ownRuleKey(candidate,hosts))continue;
            [store removeContentRuleListForIdentifier:candidate completionHandler:^(NSError *error){}];
            removed++;
        }
    }];
}
- (WKWebView*)createView:(CGRect)bounds {
    WKWebViewConfiguration *config=websiteConfiguration(privateMode,requireWebGesture);
    WKUserContentController *uc = config.userContentController;
    WKContentWorld *world = [WKContentWorld defaultClientWorld];
    [uc addScriptMessageHandlerWithReply:relay contentWorld:world name:@"sensor"];
    if (blocking) {
        if (filter) [uc addContentRuleList:filter];
        if (hostFilter) [uc addContentRuleList:hostFilter];
        [uc addUserScript:[[WKUserScript alloc] initWithSource:resource(@"ads",@"js")
            injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    }
    NSString *source=resource(@"sensor",@"js");
    if(loginHints){
        NSData *json=[NSJSONSerialization dataWithJSONObject:@[domain] options:0 error:0];
        NSString *hosts=[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        if(hosts)source=[NSString stringWithFormat:@"globalThis.kadrLoginHost=%@[0];%@",hosts,source];
    }
    if(episodeAdapter)source=[NSString stringWithFormat:@"globalThis.kadrEpisodes=true;%@",source];
    [uc addUserScript:[[WKUserScript alloc] initWithSource:source
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO inContentWorld:world]];
    [sink emit:@"filter" value:@{@"core":@((BOOL)(blocking && filter!=nil)),@"hosts":@((BOOL)(blocking && hostFilter!=nil))}];
    site = [[WKWebView alloc] initWithFrame:bounds configuration:config];
    site.navigationDelegate=sink;
    return site;
}
- (void)didLoad {
    if(blocking && filter)[self pruneRules:filter hosts:NO];
    if(blocking && hostFilter)[self pruneRules:hostFilter hosts:YES];
}
- (void)releaseIdleRules {
    // Active web views own their attached lists independently.
    if (!preparingRules) { filter=nil; hostFilter=nil; }
}
- (void)finishRules {
    preparingRules=NO;
    if([sink deferSite])return;
    NSURL *url=waitingURL;
    waitingURL=nil;
    if (url) [sink presentURL:url];
}
- (void)prepareHosts {
    if (hostFilter || !waitingURL) { [self finishRules]; return; }
    __weak KadrSiteSession *weakSelf=self;
    loadRules(@"hosts",@"KadrHostsDigest",^(WKContentRuleList *list){
        KadrSiteSession *owner=weakSelf;
        if(!owner)return;
        owner->hostFilter=list;
        [owner finishRules];
    });
}
- (void)begin:(NSDictionary*)msg url:(NSURL*)url gesture:(BOOL)required {
    documentID=0;
    webSession=numberValue(msg[@"webSession"])?[msg[@"webSession"] integerValue]:0;
    requireWebGesture=required;
    domain = msg[@"host"];
    privateMode = [msg[@"privateMode"] boolValue];
    blocking = [msg[@"block"] boolValue];
    loginHints=numberValue(msg[@"loginHints"]) && [msg[@"loginHints"] boolValue];
    episodeAdapter=textValue(msg[@"adapter"],24) && [msg[@"adapter"] isEqualToString:@"episodes"];
    if (!blocking) { [sink presentURL:url]; return; }
    // Coalesce reloads. Only the most recent non-cancelled page may open.
    waitingURL=url;
    if (preparingRules) return;
    preparingRules=YES;
    if (filter) { [self prepareHosts]; return; }
    __weak KadrSiteSession *weakSelf=self;
    loadRules(@"rules",@"KadrCoreDigest",^(WKContentRuleList *list){
        KadrSiteSession *owner=weakSelf;
        if(!owner)return;
        owner->filter=list;
        [owner prepareHosts];
    });
}
- (void)enqueue:(NSDictionary*)msg generation:(NSUInteger)generation now:(double)now {
    if(!webCommands)webCommands=[NSMutableArray new];
    if(webCommands.count>=32)[webCommands removeObjectAtIndex:0];
    [webCommands addObject:@{@"command":msg,@"generation":@((NSInteger)generation),@"expires":@(now+5)}];
}
- (NSArray*)commandsFor:(NSDictionary*)v top:(BOOL)top guard:(KadrNetworkGuard*)guard
             generation:(NSUInteger)generation epoch:(NSUInteger)pathEpoch now:(double)now {
    // Preserve FIFO order per player. Never deliver a stale seek to a different frame.
    NSMutableArray *batch=nil;
    for(NSUInteger i=0;i<webCommands.count;){
        NSDictionary *row=webCommands[i], *command=row[@"command"];
        if([row[@"expires"] doubleValue]<now || !mediaNumber(row[@"generation"],generation) ||
           !mediaNumber(command[@"documentID"],documentID) || !mediaNumber(command[@"pathEpoch"],pathEpoch) || !mediaNumber(command[@"webSession"],webSession)){
            [webCommands removeObjectAtIndex:i];
        }else if([command[@"action"] isEqual:@"restore"] &&
                 (!top || ![site.URL.absoluteString isEqual:command[@"page"]])){
            if(top)[webCommands removeObjectAtIndex:i];else i++;
        }else if([command[@"id"] isEqualToString:v[@"id"]]){
            if(!batch)batch=[NSMutableArray new];
            if([command[@"action"] isEqual:@"restore"] && guard.host){
                if([guard canRestoreFrame:v[@"id"] episode:command[@"episode"]] &&
                   [v[@"single"] isEqual:@YES] && [v[@"episode"] isEqual:command[@"episode"]]){
                    NSMutableDictionary *seek=[NSMutableDictionary dictionaryWithDictionary:command];
                    seek[@"paused"]=@YES;
                    [seek removeObjectForKey:@"continuePlaying"];
                    [batch addObject:seek];
                }
            }else if(!command[@"continuePlaying"])[batch addObject:command];
            [webCommands removeObjectAtIndex:i];
        }else i++;
    }
    return batch;
}
@end
