#pragma once
#ifndef KADR_CROSS
#import <Foundation/Foundation.h>
#endif
// The coordinator queries the guard at each decision. No permission is cached.
@protocol KadrRequestPolicy
- (BOOL)canLoadResource:(BOOL)wifiOnly;
- (BOOL)requestCellular;
- (BOOL)requestExpensive;
- (NSUInteger)requestEpoch;
- (BOOL)requestClearing;
- (void)emit:(NSString*)event value:(id)value;
@end
@interface KadrRequestClient : NSObject <NSURLSessionDataDelegate>
- (instancetype)initWithPolicy:(id<KadrRequestPolicy>)policy;
- (void)requestResource:(NSDictionary*)msg image:(BOOL)image;
- (void)cancelPoster:(NSDictionary*)msg;
- (void)checkUpdates:(NSDictionary*)msg;
- (void)cancelResources;
- (void)finishUpdate:(NSInteger)status;
- (void)revalidate;
- (void)invalidate;
#ifdef KADR_STORE_TEST
@property(nonatomic,readonly) BOOL probing,loadingImage;
#endif
@end
