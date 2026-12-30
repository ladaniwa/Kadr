#import "Continuity.h"
// Network path changes and metered permission belong to the same main-queue session.
- (void)expireViewing:(NSNumber*)ticket {
    if(!guard.suspended || !mediaNumber(ticket,generation))return;
    [self endPolicyViewing];[self reportNetwork];
}
- (void)reportNetwork { [self reportNetworkReturning:NO]; }
- (void)reportNetworkReturning:(BOOL)returningToApp {
    [requests revalidate];
    // Never let a background path callback drive the panel's reopen logic.
    if(sceneInactive && !(guard.session && !guard.host))return;
    BOOL returning=NO;
    if(guard.suspended){
        if(![guard canReturn:generation webSession:handoff?0:browser.webSession] ||
           ![self meterSavedHost:guard.host] || clearing){
            [self endPolicyViewing];
        }else if(!online){
            // Report offline without consuming or reissuing a return ticket.
            [self emit:@"path" value:@{@"kind":@"off",@"limited":@(limited),@"costly":@NO,
                @"meter":[guard status],@"networkSession":@YES,@"pathEpoch":@((NSInteger)pathEpoch),
                @"allowed":@NO,@"loaded":@NO,@"holding":@YES}];
            return;
        }
        else if(handoff){
            NSDictionary *request=handoff[@"request"];
            if(!mediaNumber(handoff[@"token"],generation) || ![handoff[@"valid"] boolValue] ||
               ![request[@"siteHost"] isEqual:guard.host] || ![request[@"pageURL"] isEqual:guard.page] ||
               ![request[@"episode"] isEqual:guard.episode])[self endPolicyViewing];
            else if(![guard resumeGeneration:generation costly:costly])[self endPolicyViewing];
        }else returning=YES;
    }
    [self emit:@"path" value:@{@"kind":link ?: @"wait", @"limited":@(limited), @"costly":@(costly),
          @"meter": [guard status],@"foregroundSession":@(returningToApp && !sceneInactive ? browser.webSession : 0),
          @"returnToken":@(returning?(NSInteger)generation:0),
          @"returnSession":@(returning?browser.webSession:0),@"returnFrame":returning?(guard.frame ?: @""):@"",
          @"networkSession":@(guard.session),@"pathEpoch":@((NSInteger)pathEpoch),@"resumeID":handoff[@"id"] ?: @0,
          @"resumeToken":handoff[@"token"] ?: @0,@"allowed":@((BOOL)(!guard.suspended && online && (!costly || guard.permitted))), @"loaded":@((BOOL)(browser.site != nil || transport != nil))}];
}
- (void)updatePath:(NSString*)kind online:(BOOL)up costly:(BOOL)paid limited:(BOOL)constrained {
    [self refreshMeterPolicy];
    BOOL changed=up!=online || paid!=costly || constrained!=limited || ![kind isEqualToString:link];
    if(changed){
        pathEpoch++;[browser invalidateCommands];
    }
    if(costly && guard.permitted && (!paid || ![kind isEqualToString:link])){
        [requests cancelResources];
        [requests finishUpdate:0];
    }

    if(changed && guard.host && handoff && !guard.suspended){
        // An outstanding ACK is bound to the route on which it was issued.
        [self endPolicyViewing];
    }
    if(changed && episodeDeadline){
        [self discard];
        [self emit:@"openRejected" value:@(browser.webSession)];
    }
    if(guard.session && browser.site && !(guard.host ? allowed(browser.site.URL,guard.host) : [guard.page isEqual:browser.site.URL.absoluteString])){
        [guard end];pathEpoch++;[browser invalidateCommands];
    }
    [guard updateOnline:up paid:paid sameRoute:[kind isEqualToString:link]];
    if(sourceKind==LocalImported){
        online=up;link=kind;costly=paid;limited=constrained;
        [self reportNetwork];return;
    }
    if(transport)[playback pathOnline:up];
    online = up;
    link = kind;
    costly = paid;
    limited = constrained;
    if(transport && kadrNeedsHandoff(up,paid,guard.permitted,permissiveAsset,cellularAsset,[kind isEqualToString:@"cell"],guard.session))[self suspendForPath];
    else if((paid && !guard.permitted && (browser.site || browser.waitingURL)) ||
            (!up && (browser.waitingURL || (browser.site && paidSite && !guard.session))))[self discard];
    else if(browser.site && up)paidSite=paid && guard.permitted;
    if(!up){[self suspendGestures];[self reportNetwork];return;}
    if (transport && changed)[self invalidatePolicy];
    else if (transport) [self configurePlayer];
    [self reportNetwork];
}
