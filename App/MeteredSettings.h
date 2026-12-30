// Main-queue, independent of panel preferences/backups.
- (BOOL)forgetMeterAuthority {
    if(!UIApplication.sharedApplication.protectedDataAvailable)return NO;
    return KadrStoreWriteSnapshot(@"metered-policy.json",@"{\"v\":1,\"mode\":0,\"wall\":0,\"uptime\":0}") ||
           KadrStoreRemove(@"metered-policy.json");
}
- (void)retryMeterRevocation {
    if(clearing || !meterRevokePending || ![self forgetMeterAuthority])return;
    meterRevokePending=NO;meterRevision++;
    if(ready)[self reportNetwork];
}
- (void)endPolicyViewing {
    if(!policyViewingHost)return;
    BOOL pending=episodeDeadline>0;
    policyViewingHost=nil;
    grantPage=grantEpisode=nil;
    networkSession=permission=NO;episodeDeadline=0;
    pathEpoch++;webCommands=nil;
    [self cancelResources];
    if(releaseSession)[self finishUpdate:0];
    if(sourceKind==RemoteHTTPS && transport && (costly || permissiveAsset))[self suspendForPath];
    else if((pending || costly || !online || sceneInactive) && (site || waitingURL))[self discard];
}
- (void)refreshMeterPolicy {
    if(meterPolicy.mode && (!UIApplication.sharedApplication.protectedDataAvailable ||
       !meterCurrent(meterPolicy,[NSDate date].timeIntervalSince1970,meterClock()))){
        if(meterDuration(meterPolicy.mode)>0)meterRevokePending=![self forgetMeterAuthority];
        meterPolicy=(MeterPolicy){0};
        meterRevision++;pathEpoch++;
        [self endPolicyViewing];
        [self reportNetwork];
    }
}
- (NSDictionary*)meterStatus {
    double remaining=meterDuration(meterPolicy.mode)>0?
        meterDuration(meterPolicy.mode)-(meterClock()-meterPolicy.uptime):0;
    return @{@"mode":@((NSInteger)meterPolicy.mode),@"revision":@((NSInteger)meterRevision),
             @"remaining":@((NSInteger)positive(remaining)),@"viewing":@(policyViewingHost!=nil),
             @"revokePending":@(meterRevokePending)};
}
- (void)meterTimer:(NSNumber*)ticket {
    if(!mediaNumber(ticket,meterRevision))return;
    MeterMode before=meterPolicy.mode;
    [self refreshMeterPolicy];
    if(before!=meterPolicy.mode)[self reportNetwork];
    else if(meterDuration(meterPolicy.mode)>0)
        [self performSelector:@selector(meterTimer:) withObject:ticket afterDelay:1];
}
- (void)startMeterTimer {
    if(meterDuration(meterPolicy.mode)>0)
        [self performSelector:@selector(meterTimer:) withObject:@((NSInteger)meterRevision) afterDelay:1];
}
- (void)loadMeterPolicy {
    meterRevision++;meterPolicy=(MeterPolicy){0};
    if(!UIApplication.sharedApplication.protectedDataAvailable)return;
    NSString *raw=KadrStoreRead(@"metered-policy.json");
    if(!raw.length || raw.length>512)return;
    id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]] || [root count]!=4 || !mediaNumber(root[@"v"],1) ||
       !numberValue(root[@"mode"]) || !numberValue(root[@"wall"]) || !numberValue(root[@"uptime"]))return;
    for(int mode=MeterHour;mode<=MeterAlways;mode++)if(mediaNumber(root[@"mode"],mode)){
        MeterPolicy candidate={(MeterMode)mode,[root[@"wall"] doubleValue],[root[@"uptime"] doubleValue]};
        if(meterCurrent(candidate,[NSDate date].timeIntervalSince1970,meterClock()))meterPolicy=candidate;
        else meterRevokePending=![self forgetMeterAuthority];
    }
    [self startMeterTimer];
}
- (void)changeMeterPolicy:(NSDictionary*)msg {
    if(sceneInactive || clearing || !ready ||
       !mediaNumber(msg[@"revision"],meterRevision) || !numberValue(msg[@"mode"]))return;
    MeterMode mode=MeterAsk;
    while(mode<=MeterAlways && !mediaNumber(msg[@"mode"],mode))mode++;
    if(mode>MeterAlways)return;
    meterRevision++;pathEpoch++;
    [self endPolicyViewing];
    meterPolicy=(MeterPolicy){0};
    MeterPolicy candidate={mode,mode==MeterHour || mode==MeterDay?[NSDate date].timeIntervalSince1970:0,
                               mode==MeterHour || mode==MeterDay?meterClock():0};
    if(mode!=MeterAsk && !meterCurrent(candidate,[NSDate date].timeIntervalSince1970,meterClock())){
        meterRevokePending=![self forgetMeterAuthority];
        [self emit:@"meterPolicyError" value:nil]; [self reportNetwork]; return;
    }
    NSDictionary *state=@{@"v":@1,@"mode":@((NSInteger)mode),@"wall":@(candidate.wall),@"uptime":@(candidate.uptime)};
    NSData *bytes=[NSJSONSerialization dataWithJSONObject:state options:0 error:0];
    BOOL ok=UIApplication.sharedApplication.protectedDataAvailable && bytes &&
       KadrStoreWriteSnapshot(@"metered-policy.json",[[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding]);
    if(ok){meterPolicy=candidate;meterRevokePending=NO;}
    else {
        // Never retain stale authority if replacing it fails.
        [self emit:@"meterPolicyError" value:nil];
        meterRevokePending=![self forgetMeterAuthority];
    }
    [self startMeterTimer];
    [self reportNetwork];
}
- (BOOL)meterSavedHost:(NSString*)host {
    if(!storageReady || !textValue(host,150) || !meterHostName(host.UTF8String))return NO;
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
    NSString *pending=pendingWrites[@"settings.json"];
    if(!pending)return YES;
    id next=[NSJSONSerialization JSONObjectWithData:[pending dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![next isKindOfClass:[NSDictionary class]])return NO;
    NSArray *nextHosts=next[@"hosts"];
    if(![nextHosts isKindOfClass:[NSArray class]] || nextHosts.count>15)return NO;
    for(NSUInteger i=0;i<nextHosts.count;i++)if([host isEqual:nextHosts[i]])return YES;
    return NO;
}
