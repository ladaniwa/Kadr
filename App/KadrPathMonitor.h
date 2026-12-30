#pragma once
#ifndef KADR_CROSS
#import <Foundation/Foundation.h>
#endif
@protocol KadrPathSink
- (void)updatePath:(NSString*)kind online:(BOOL)up costly:(BOOL)paid limited:(BOOL)constrained;
@end
@interface KadrPathMonitor : NSObject
- (void)start:(id<KadrPathSink>)consumer;
- (void)stop;
@end
