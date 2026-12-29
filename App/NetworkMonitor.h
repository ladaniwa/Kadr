#import "Continuity.h"
// Network path changes and metered permission belong to the same main-queue session.
- (void)reportNetwork {
    if(imageSession && (!mediaNumber(imageEpoch,pathEpoch) || ![self canLoadResource:imageWiFi]))[self finishResource:imageSession status:0];
    if(probeSession && (!mediaNumber(probeEpoch,pathEpoch) || ![self canLoadResource:NO]))[self finishResource:probeSession status:0];
    if(releaseSession && (!mediaNumber(releaseEpoch,pathEpoch) || ![self canCheck]))[self finishUpdate:0];
    [self emit:@"path" value:@{@"kind":link ?: @"wait", @"limited":@(limited), @"costly":@(costly),
          @"meter": [self meterStatus], @"networkSession":@(networkSession),@"pathEpoch":@((NSInteger)pathEpoch),@"resumeID":handoff[@"id"] ?: @0,
          @"resumeToken":handoff[@"token"] ?: @0,@"allowed":@(online && (!costly || permission)), @"loaded":@(site != nil || transport != nil)}];
}
- (void)updatePath:(NSString*)kind online:(BOOL)up costly:(BOOL)paid limited:(BOOL)constrained {
    [self refreshMeterPolicy];
    BOOL changed=up!=online || paid!=costly || constrained!=limited || ![kind isEqualToString:link];
    if(changed){pathEpoch++;webCommands=nil;}
    if(costly && permission && (!paid || ![kind isEqualToString:link])){
        [self cancelResources];
        if(releaseSession)[self finishUpdate:0];
    }
    if (!paid || ![kind isEqualToString:link]) permission = NO;
    if(changed && episodeDeadline){
        [self discard];
        [self emit:@"openRejected" value:@(webSession)];
    }
    if(networkSession && site && !(policyViewingHost ? allowed(site.URL,policyViewingHost) : [grantPage isEqual:site.URL.absoluteString])){
        grantPage=grantEpisode=policyViewingHost=nil;networkSession=permission=NO;pathEpoch++;webCommands=nil;
    }
    if(networkSession)permission=up && paid;
    if(sourceKind==LocalImported){
        online=up;link=kind;costly=paid;limited=constrained;
        [self reportNetwork];return;
    }
    if(transport)metricsPath(&metrics,playbackClock(),up);
    online = up;
    link = kind;
    costly = paid;
    limited = constrained;
    if(transport && kadrNeedsHandoff(up,paid,permission,permissiveAsset,cellularAsset,[kind isEqualToString:@"cell"],networkSession))[self suspendForPath];
    else if((paid && !permission && (site || waitingURL)) ||
            (!up && (waitingURL || (site && paidSite && !networkSession))))[self discard];
    else if(site && up)paidSite=paid && permission;
    if(!up){[self suspendGestures];[self reportNetwork];return;}
    if (transport && changed)[self invalidatePolicy];
    else if (transport) [self configurePlayer];
    [self reportNetwork];
}
- (void)startNetworkMonitor {
    monitor = nw_path_monitor_create();
    nw_path_monitor_set_queue(monitor, dispatch_get_main_queue());
    nw_path_monitor_set_update_handler(monitor, ^(nw_path_t path) {
        BOOL up = nw_path_get_status(path) == nw_path_status_satisfied;
        BOOL cell = nw_path_uses_interface_type(path,nw_interface_type_cellular);
        BOOL wifi = nw_path_uses_interface_type(path,nw_interface_type_wifi);
        NSString *kind = !up ? @"off" : cell ? @"cell" : wifi ? @"wifi" : @"other";
        BOOL paid = up && (cell || nw_path_is_expensive(path));
        [self updatePath:kind online:up costly:paid limited:nw_path_is_constrained(path)];
    });
    nw_path_monitor_start(monitor);
}
