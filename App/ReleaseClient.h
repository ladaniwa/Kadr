// Included in Cinema. Every callback runs on the main queue. Only metadata
// enters this process. IPA downloads and installation remain user-controlled.
- (void)finishUpdate:(NSInteger)status {
    if(!releaseSession)return;
    [releaseSession invalidateAndCancel];
    releaseSession=nil;
    NSString *body=status==200?[[NSString alloc] initWithData:releaseBody encoding:NSUTF8StringEncoding]:nil;
    releaseBody=nil;
    if(!clearing)[self emit:@"updateResult" value:@{@"id":releaseID,@"pathEpoch":releaseEpoch,
        @"status":@(status),@"body":body?:@"",@"cancelled":@(!mediaNumber(releaseEpoch,pathEpoch))}];
    releaseID=nil;releaseEpoch=nil;
}
- (BOOL)canCheck {
    return !sceneInactive && !guard.suspended && online && (!costly || (guard.permitted && !guard.session)) && (!updatesWiFi || ([link isEqualToString:@"wifi"] && !costly));
}
- (void)checkUpdates:(NSDictionary*)msg {
    BOOL wifi=[msg[@"wifiOnly"] boolValue];
    if(releaseSession || ![self canLoadResource:wifi]){
        [self emit:@"updateResult" value:@{@"id":msg[@"id"],@"pathEpoch":msg[@"pathEpoch"],@"status":@0}];
        return;
    }
    releaseID=msg[@"id"];releaseEpoch=msg[@"pathEpoch"];updatesWiFi=wifi;
    NSURLSessionConfiguration *config=[NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.HTTPShouldSetCookies=NO;
    config.HTTPCookieStorage=nil;
    config.URLCredentialStorage=nil;
    config.URLCache=nil;
    config.allowsCellularAccess=!wifi && guard.permitted && [link isEqualToString:@"cell"];
    config.allowsExpensiveNetworkAccess=!wifi && costly && guard.permitted;
    config.timeoutIntervalForRequest=10;
    config.timeoutIntervalForResource=18;
    config.HTTPAdditionalHeaders=@{@"Accept":@"application/vnd.github+json",@"User-Agent":@"Kadr-iOS"};
    releaseBody=[NSMutableData new];
    releaseSession=[NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:[NSOperationQueue mainQueue]];
    [[releaseSession dataTaskWithURL:[NSURL URLWithString:KadrLatest]] resume];
}
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task willPerformHTTPRedirection:(NSHTTPURLResponse*)response
        newRequest:(NSURLRequest*)request completionHandler:(void(^)(NSURLRequest*))done {
    done(nil);
}
- (void)URLSession:(NSURLSession*)session dataTask:(NSURLSessionDataTask*)task didReceiveData:(NSData*)data {
    if(session==imageSession){
        if(![self canLoadResource:imageWiFi] || data.length>262144-imageBody.length){
            [self finishResource:session status:0];return;
        }
        [imageBody appendData:data];return;
    }
    if(session!=releaseSession)return;
    if(![self canCheck] || data.length>524288-releaseBody.length){[self finishUpdate:0];return;}
    [releaseBody appendData:data];
}
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task didCompleteWithError:(NSError*)error {
    if(session!=releaseSession){[self completeResource:session response:task.response error:error];return;}
    NSURLResponse *response=task.response;
    BOOL valid=!error && [self canCheck] && [response isKindOfClass:[NSHTTPURLResponse class]] &&
        [response.URL.absoluteString isEqualToString:KadrLatest];
    [self finishUpdate:valid?((NSHTTPURLResponse*)response).statusCode:0];
}
- (void)releaseLink:(NSString*)tag download:(BOOL)download {
    // Do not accept a URL, even from the local panel.
    if(!textValue(tag,48)||tag.length<12||[tag characterAtIndex:0]!='v')return;
    NSArray *parts=[tag componentsSeparatedByString:@"-build."];
    if(parts.count!=2)return;
    NSString *version=[parts[0] substringFromIndex:1], *build=parts[1];
    NSArray *numbers=[version componentsSeparatedByString:@"."];
    if(numbers.count<2||numbers.count>3)return;
    for(NSUInteger i=0;i<=numbers.count;i++){
        NSString *n=i==numbers.count?build:numbers[i];
        if(!n.length || n.length>(i==numbers.count?9:6) || (i==numbers.count && [n characterAtIndex:0]=='0') || (n.length>1 && [n characterAtIndex:0]=='0'))return;
        for(NSUInteger j=0;j<n.length;j++){
            unsigned short c=[n characterAtIndex:j];
            if(c<'0'||c>'9')return;
        }
    }
    NSString *address=download?
      [NSString stringWithFormat:@"https://github.com/ladaniwa/Kadr/releases/download/%@/Kadr-%@-build%ld-unsigned.ipa",tag,version,(long)build.integerValue]:
      [NSString stringWithFormat:@"https://github.com/ladaniwa/Kadr/releases/tag/%@",tag];
    [[UIApplication sharedApplication] openURL:[NSURL URLWithString:address] options:[NSDictionary new] completionHandler:nil];
}
