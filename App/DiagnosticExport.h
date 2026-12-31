// Only explicitly typed, validated JSON documents reach the local share sheet.
#ifndef KADR_CROSS
- (void)shareKadrJSON:(NSDictionary*)metadata filename:(NSString*)filename result:(void (^)(NSString*))result {
    if(sceneInactive || clearing || self.presentedViewController || !self.view.window){result(@"busy");return;}
    if(!UIApplication.sharedApplication.protectedDataAvailable){result(@"failed");return;}
    NSData *data=[NSJSONSerialization dataWithJSONObject:metadata options:NSJSONWritingPrettyPrinted|NSJSONWritingSortedKeys error:NULL];
    NSFileManager *files=NSFileManager.defaultManager;
    NSURL *directory=[[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES]
                       URLByAppendingPathComponent:[@"KadrExport-" stringByAppendingString:NSUUID.UUID.UUIDString] isDirectory:YES];
    NSURL *url=[directory URLByAppendingPathComponent:filename];
    if(!data || data.length>32768 ||
       ![files createDirectoryAtURL:directory withIntermediateDirectories:NO attributes:nil error:NULL] ||
       ![data writeToURL:url options:NSDataWritingAtomic|NSDataWritingFileProtectionComplete error:NULL]) {
        [files removeItemAtURL:directory error:NULL];
        result(@"failed");
        return;
    }
    UIActivityViewController *share=[[UIActivityViewController alloc] initWithActivityItems:@[url] applicationActivities:nil];
    // iPhone only at present; setting the anchor also makes future iPad presentation safe.
    if(share.popoverPresentationController){
        share.popoverPresentationController.sourceView=self.view;
        share.popoverPresentationController.sourceRect=CGRectMake(CGRectGetMidX(self.view.bounds),CGRectGetMidY(self.view.bounds),1,1);
    }
    share.completionWithItemsHandler=^(UIActivityType type, BOOL completed, NSArray *items, NSError *error){
        [files removeItemAtURL:directory error:NULL];
        dispatch_async(dispatch_get_main_queue(),^{
            result(error?@"failed":completed?@"exported":@"cancelled");
        });
    };
    [self presentViewController:share animated:YES completion:nil];
}
- (void)exportDiagnostics:(NSDictionary*)report {
    if(!bridgeValid(@"commands",@"diagnosticExport",report,bridgeCapabilities())){
        [self emit:@"diagnosticExportResult" value:@"failed"];return;
    }
    NSDictionary *metadata=@{@"schema":@1,
        @"createdUTC":[[NSISO8601DateFormatter new] stringFromDate:NSDate.date],
        @"appVersion":[NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"]?:@"",
        @"appBuild":[NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleVersion"]?:@"",
        @"osVersion":UIDevice.currentDevice.systemVersion,
        @"deviceClass":UIDevice.currentDevice.model,
        @"diagnostics":report};
    __weak Cinema *owner=self;
    NSString *session=panelSession;
    NSUInteger fence=clearFence;
    [self shareKadrJSON:metadata filename:@"Kadr-diagnostics.json" result:^(NSString *status){
        Cinema *current=owner;
        if(current && [current->panelSession isEqual:session] && current->clearFence==fence)
            [current emit:@"diagnosticExportResult" value:([status isEqual:@"exported"]||[status isEqual:@"cancelled"])?@"closed":status];
    }];
}
#endif
