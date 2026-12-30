#import "KadrPathMonitor.h"
#ifndef KADR_CROSS
#import <Network/Network.h>
#endif

// Lifetime follows the coordinator, including PiP across scene transitions.
@implementation KadrPathMonitor {
    __weak id<KadrPathSink> sink;
    nw_path_monitor_t monitor;
    NSUInteger revision;
}
- (void)stop {
    revision++;
    sink=nil;
    if(monitor)nw_path_monitor_cancel(monitor);
    monitor=nil;
}
- (void)dealloc { [self stop]; }
- (void)start:(id<KadrPathSink>)consumer {
    if(monitor)return;
    sink=consumer;
    __weak KadrPathMonitor *weakSelf=self;
    NSUInteger ticket=++revision;
    monitor = nw_path_monitor_create();
    nw_path_monitor_set_queue(monitor, dispatch_get_main_queue());
    nw_path_monitor_set_update_handler(monitor, ^(nw_path_t path) {
        KadrPathMonitor *owner=weakSelf;
        if(!owner || owner->revision!=ticket)return;
        BOOL up = nw_path_get_status(path) == nw_path_status_satisfied;
        BOOL cell = nw_path_uses_interface_type(path,nw_interface_type_cellular);
        BOOL wifi = nw_path_uses_interface_type(path,nw_interface_type_wifi);
        NSString *kind = !up ? @"off" : cell ? @"cell" : wifi ? @"wifi" : @"other";
        BOOL paid = up && (cell || nw_path_is_expensive(path));
        [owner->sink updatePath:kind online:up costly:paid limited:nw_path_is_constrained(path)];
    });
    nw_path_monitor_start(monitor);
}
@end
