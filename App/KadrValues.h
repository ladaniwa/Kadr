#ifndef KADR_CROSS
#import <Foundation/Foundation.h>
#endif
#pragma once
static inline NSString *resource(NSString *name, NSString *ext) {
    NSString *path = [[NSBundle mainBundle] pathForResource:name ofType:ext];
    return [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:0];
}
static inline double positive(double n) {
    return __builtin_isfinite(n) && n > 0 ? n : 0;
}
static inline BOOL allowed(NSURL *url, NSString *host) {
    return [url.scheme.lowercaseString isEqualToString:@"https"] && !url.user && !url.password &&
        (!url.port || url.port.integerValue == 443) && host.length && host.length<=150 &&
        url.absoluteString.length<=8192 &&
        [url.host.lowercaseString isEqualToString:host];
}

static inline BOOL textValue(id v, NSUInteger max) {
    return [v isKindOfClass:[NSString class]] && [v length]<=max;
}
static inline BOOL numberValue(id v) {
    return [v isKindOfClass:[NSNumber class]];
}
static inline BOOL mediaNumber(id value, double expected) {
    return numberValue(value) && CFGetTypeID((__bridge CFTypeRef)value)!=CFBooleanGetTypeID() &&
        [value doubleValue]==expected;
}
