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
                VERIFY([readStore(@"archive-times.json") isEqual:@""]);
                VERIFY([readStore(@"archive-labels.json") isEqual:@""]);
                VERIFY(app->movies && app->movies.count==0 && app->movieTimes && app->movieLabels);
                step=-1;
                [app->panel evaluateJavaScript:
                    @"(()=>{if(!installation)return false;if(mode==='intro')action('intro-skip');"
                     "if(!['library','gate'].includes(mode))return false;action('movie-list');return true})()"
                    completionHandler:^(id result,NSError *error){
                        if(error){finish(@"FAIL archive opening library");return;}
                        step=[result boolValue]?-2:0;
                    }];
            }else if(step==-2){
                step=-1;
                [app->panel evaluateJavaScript:
                    @"(()=>{const b=document.querySelector('[data-do=movie-import]');"
                     "return mode==='archive' && !!b && b.offsetHeight>0 && !b.disabled && "
                     "!document.querySelector('#content [role=status]').textContent.trim()})()"
                    completionHandler:^(id result,NSError *error){
                        if(error || ![result boolValue]){finish(@"FAIL archive fresh import hidden");return;}
                        step=-3;
                    }];
            }else if(step==-3){
                VERIFY(archiveNotFound([NSError errorWithDomain:NSCocoaErrorDomain code:4 userInfo:nil]));
                VERIFY(archiveNotFound([NSError errorWithDomain:NSCocoaErrorDomain code:260 userInfo:nil]));
                VERIFY(archiveNotFound([NSError errorWithDomain:NSPOSIXErrorDomain code:2 userInfo:nil]));
                VERIFY(!archiveNotFound([NSError errorWithDomain:NSPOSIXErrorDomain code:13 userInfo:nil]));
                VERIFY(!archiveNotFound([NSError errorWithDomain:NSCocoaErrorDomain code:257 userInfo:nil]));
                VERIFY(!archiveNotFound([NSError errorWithDomain:@"unknown" code:2 userInfo:nil]));
                for(NSString *name in @[@"archive-times.json",@"archive-labels.json"]){
                    NSURL *url=localURL(name);
                    for(NSString *bad in @[@"",@"{"]){
                        NSData *bytes=[bad dataUsingEncoding:NSUTF8StringEncoding];
                        VERIFY([bytes writeToURL:url atomically:YES]);
                        VERIFY(!archiveAbsent(url,name,[NSError errorWithDomain:NSPOSIXErrorDomain code:2 userInfo:nil]));
                        app->movieTimes=app->movieLabels=nil;
                        [app reportMovies:@""];
                        VERIFY(!app->movieTimes || !app->movieLabels);
                        VERIFY([[NSData dataWithContentsOfURL:url] isEqual:bytes]);
                        VERIFY([[NSFileManager defaultManager] removeItemAtURL:url error:NULL]);
                        [app flushPendingWrites];
                        VERIFY(app->movieTimes && app->movieLabels);
                    }
                }
                VERIFY([archiveName(@"Episode 08.mp4") isEqual:@"Episode 08.mp4"]);
                VERIFY(!archiveName(@"https://example.org/video").length);
                VERIFY(!archiveName(@"/private/sample.mp4").length);
                VERIFY(!archiveName(@"safe\u202Ebad").length);
                VERIFY(validatedMovieInfo(@"") && !validatedMovieInfo(@"null") &&
                       !validatedMovieInfo(@"{\"v\":2,\"info\":{}}"));
                VERIFY(!validatedArchive(@"{\"v\":1,\"positions\":{\"bad\":0}}",NO));
                VERIFY(!validatedArchive(@"{\"v\":1,\"positions\":{},\"extra\":0}",NO));
                for(NSString *bad in @[@"-1",@"true",@"1.2",@"31536000"]){
                    NSString *raw=[NSString stringWithFormat:@"{\"v\":1,\"positions\":{\"%@\":%@}}",key,bad];
                    VERIFY(!validatedArchive(raw,NO));
                }
                original=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
                // Exercise the provider-copy path at the real sandbox boundary.
                // Actual Files selection still requires a device.
                NSFileManager *fm=[NSFileManager defaultManager];
                NSURL *tempFolder=[NSURL fileURLWithPath:NSTemporaryDirectory()];
                NSURL *temp=[tempFolder URLByAppendingPathComponent:@"archive-smoke-copy.mp4"];
                NSURL *stage=[movieFolder() URLByAppendingPathComponent:@"pending.mp4"];
                VERIFY(!privateMovie(original,YES));
                VERIFY([copyMovie(original,temp,app) isEqual:@""]);
                VERIFY(privateMovie(temp,NO) && privateMovie(temp,YES));
                VERIFY([stageTemporaryMovie(temp,stage,app) isEqual:@""]);
                VERIFY(!movieBytes(temp) && movieBytes(stage)==movieBytes(original));
                VERIFY([fm removeItemAtURL:stage error:NULL]);
                VERIFY([copyMovie(original,temp,app) isEqual:@""]);
                app.cancelMovie=YES;
                VERIFY([stageTemporaryMovie(temp,stage,app) isEqual:@"cancel"]);
                VERIFY(movieBytes(temp)>0 && !movieBytes(stage));
                removeTemporaryMovie(temp);
                app.cancelMovie=NO;
                VERIFY(![fm fileExistsAtPath:temp.path] && movieBytes(original)>0);
                VERIFY([fm createFileAtPath:temp.path contents:[NSData data] attributes:nil]);
                VERIFY([stageTemporaryMovie(temp,stage,app) isEqual:@"size"]);
                removeTemporaryMovie(temp);
                VERIFY(![fm fileExistsAtPath:temp.path]);
                NSURL *link=[tempFolder URLByAppendingPathComponent:@"archive-smoke-link.mp4"];
                VERIFY([fm createSymbolicLinkAtURL:link withDestinationURL:original error:NULL]);
                VERIFY(!privateMovie(link,YES));
                removeTemporaryMovie(link);
                VERIFY([fm attributesOfItemAtPath:link.path error:NULL] && movieBytes(original)>0);
                VERIFY([fm removeItemAtURL:link error:NULL]);
                copy=[movieFolder() URLByAppendingPathComponent:[key stringByAppendingString:@".mp4"]];
                VERIFY([copyMovie(original,copy,app) isEqual:@""]);
                [app reportMovies:@""];
                VERIFY(app->movies[key] && app->movieTimes);
                [app archiveCommand:@{@"action":@"rename",@"key":key,@"title":@"Test 42"}];
                VERIFY(app->movieInfo);
                app->movieInfo[key]=@{@"filename":@"Episode 08.mp4",@"metadata":@"",@"checked":@NO};
                [app saveMovieInfo];
                [app requestMovieThumb:key];
                step=-4;
            }else if(step==-4 && !app->movieThumbKey){
                VERIFY(validThumb(readMovieThumb(key)));
                VERIFY([app->movieInfo[key][@"filename"] isEqual:@"Episode 08.mp4"]);
                VERIFY([app->movieInfo[key][@"checked"] isEqual:@YES]);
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
                app->movieTimes=app->movieLabels=nil;
                [app reportMovies:@""];
                VERIFY([app->movieTimes[key] integerValue]>=1);
                VERIFY([app->movieLabels[key][@"title"] isEqual:@"Test 42"]);
                [app->panel evaluateJavaScript:@"prefs.lens=false;action('movie-play-12345678-ABCD-ABCD-ABCD-123456789ABC')" completionHandler:nil];
                step=4;
            }else if(step==4 && app->screen && ![app startupLocked] && app->transport.rate>0){
                VERIFY(CMTimeGetSeconds(app->transport.currentTime)>=1 && !app->networkSession);
                [app->panel evaluateJavaScript:@"action('return')" completionHandler:nil];
                step=5;
            }else if(step==5 && !app->transport && app->expanded){
                [app archiveCommand:@{@"action":@"delete",@"key":key}];
                VERIFY(movieBytes(original)>0 && !movieBytes(copy) && !app->movies[key]);
                VERIFY(!readMovieThumb(key) && !app->movieInfo[key]);
                finish(@"PASS archive owned copy, Lens offline pause and paths, AVKit resume, selective deletion");
            }
#undef VERIFY
        }];
    });
}
@end
