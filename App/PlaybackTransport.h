// AVFoundation transport and quality. Lifecycle owns the item and observers.
- (void)inspectVariants:(AVURLAsset*)asset {
    NSUInteger token=generation;
    // AVFoundation owns the playlist and its credentials. Only dimensions reach the UI.
    [asset loadValuesAsynchronouslyForKeys:@[@"variants"] completionHandler:^{
        dispatch_async(dispatch_get_main_queue(), ^{
            if (token!=self->generation || !self->transport) return;
            NSMutableArray *sizes=[NSMutableArray new];
            if ([asset statusOfValueForKey:@"variants" error:0]==AVKeyValueStatusLoaded) {
                NSArray *variants=asset.variants;
                for (NSUInteger i=0;i<variants.count && i<256;i++) {
                    AVAssetVariant *variant=variants[i];
                    if (!variant.videoAttributes) continue;
                    CGSize size=variant.videoAttributes.presentationSize;
                    if (!(size.width>=16 && size.height>=16 && size.width<=16384 && size.height<=16384)) continue;
                    [sizes addObject:@{@"width":@((NSInteger)size.width),@"height":@((NSInteger)size.height)}];
                }
            }
            self->resolutions=sizes;
            [self emit:@"variants" value:@{@"id":@(self->streamID),@"sizes":sizes}];
        });
    }];
}
- (void)invalidatePolicy {
    policyEpoch++;
    adaptiveCap=0;
    bufferGoal=manualGoal;
    policyBytes=traffic.bytes;
    [self configurePlayer];
}
- (void)applyHeight:(NSInteger)height {
    CGSize best={0,0};
    for (NSUInteger i=0;i<resolutions.count;i++) {
        NSDictionary *v=resolutions[i];
        if ([v[@"height"] integerValue]==height && [v[@"width"] doubleValue]>best.width) {
            best=(CGSize){[v[@"width"] doubleValue],(double)height};
        }
    }
    if (height!=0 && best.height==0) return;
    quality=best;
    [self invalidatePolicy];
}
- (void)configurePlayer {
    if(sourceKind==LocalImported)return;
    AVPlayerItem *item = transport.currentItem;
    // A value of zero delegates the buffer duration to AVPlayer.
    item.preferredForwardBufferDuration = costly || limited ? 8 :
        ([link isEqualToString:@"wifi"] ? (bufferGoal>0?bufferGoal:(slowWiFi?45:0)) : 0);
    BOOL wifi=!costly && !limited && [link isEqualToString:@"wifi"];
    if(wifi && preloadGoal>item.preferredForwardBufferDuration)item.preferredForwardBufferDuration=preloadGoal;
    double cap=wifi && quality.height==0?adaptiveCap:0;
    if(wifi && dataSaver && (!cap || cap>1500000))cap=1500000;
    item.preferredPeakBitRate=costly?cellularLimit:cap;
    item.preferredMaximumResolution=quality;
    item.preferredMaximumResolutionForExpensiveNetworks=quality;
}
- (AVURLAsset*)streamAsset:(NSURL*)url {
#ifdef KADR_SIM_TEST
#if defined(KADR_MEDIA_TEST) && TARGET_OS_SIMULATOR
    if([url.absoluteString isEqualToString:@"https://example.org/master.m3u8"]){
        NSInteger port=[KadrStoreRead(@"media-port.txt") integerValue];
        url=[NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%ld/master.m3u8",(long)port]];
    }else
#endif
    url=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
#endif
    KadrAssetAccess access=kadrAssetAccess(guard.session || guard.permitted,guard.session || [link isEqualToString:@"cell"],guard.session || costly);
    return [AVURLAsset URLAssetWithURL:url options:@{
        AVURLAssetAllowsCellularAccessKey:@((BOOL)access.cellular),
        AVURLAssetAllowsExpensiveNetworkAccessKey:@((BOOL)access.expensive)
    }];
}
