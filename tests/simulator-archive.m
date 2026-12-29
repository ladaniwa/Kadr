// Disposable simulator only. Test the production copy and asset path after picker access.
#define KADR_SIM_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif
@implementation Cinema (ArchiveSmoke)
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        __block int step=0;
        __block AVPlayerItem *item=nil;
        __block NSURL *original=nil,*copy=nil;
        __block double paused=0;
        NSString *key=@"12345678-ABCD-ABCD-ABCD-123456789ABC";
        [NSTimer scheduledTimerWithTimeInterval:0.35 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate*)UIApplication.sharedApplication.delegate).controller;
            if(!app || !app->ready || app->sceneInactive)return;
            void (^finish)(NSString*)=^(NSString *result){
                [timer invalidate];
                [result writeToURL:localURL(@"archive.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            };
#define VERIFY(c) do {if(!(c)){finish([NSString stringWithFormat:@"FAIL archive step %d line %d",step,__LINE__]);return;}}while(0)
            if(step==0){
                if(!app->expanded)return;
                original=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
                copy=[movieFolder() URLByAppendingPathComponent:[key stringByAppendingString:@".mp4"]];
                VERIFY([copyMovie(original,copy,app) isEqual:@""]);
                [app reportMovies:@""];
                VERIFY(app->movies[key] && app->movieTimes);
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                [app->panel evaluateJavaScript:@"if(mode==='intro')action('intro-skip');prefs.lens=true;show('archive');action('movie-play-12345678-ABCD-ABCD-ABCD-123456789ABC')" completionHandler:nil];
                step=1;
            }else if(step==1 && app->lens && CMTimeGetSeconds(app->transport.currentTime)>1.2){
                item=app->transport.currentItem;
                VERIFY(app->sourceKind==LocalImported && !app->permission && !app->networkSession);
                VERIFY([((AVURLAsset*)item.asset).URL isEqual:copy] && !app->streamRequest[@"url"]);
                [app->transport pause];
                paused=CMTimeGetSeconds(app->transport.currentTime);
                [app capturePosition];
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                step=2;
            }else if(step==2 && !app->pendingWrites[@"archive-times.json"]){
                VERIFY(app->transport.currentItem==item && app->transport.rate==0 && !app->traffic.bytes);
                VERIFY(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-paused)<0.2);
                VERIFY([app->movieTimes[key] integerValue]>=1 && [app currentPlaybackAllowed]);
                [app->panel evaluateJavaScript:@"action('return')" completionHandler:nil];
                step=3;
            }else if(step==3 && !app->transport && app->expanded && !app->pendingWrites[@"archive-times.json"]){
                app->movieTimes=nil;
                [app reportMovies:@""];
                VERIFY([app->movieTimes[key] integerValue]>=1);
                [app->panel evaluateJavaScript:@"prefs.lens=false;action('movie-play-12345678-ABCD-ABCD-ABCD-123456789ABC')" completionHandler:nil];
                step=4;
            }else if(step==4 && app->screen && ![app startupLocked] && app->transport.rate>0){
                VERIFY(CMTimeGetSeconds(app->transport.currentTime)>=1 && !app->networkSession);
                [app->panel evaluateJavaScript:@"action('return')" completionHandler:nil];
                step=5;
            }else if(step==5 && !app->transport && app->expanded){
                [app archiveCommand:@{@"action":@"delete",@"key":key}];
                VERIFY(movieBytes(original)>0 && !movieBytes(copy) && !app->movies[key]);
                finish(@"PASS archive owned copy, Lens offline pause and paths, AVKit resume, selective deletion");
            }
#undef VERIFY
        }];
    });
}
@end
