#include <net/if_dl.h>
// AF_LINK interface counters are snapshots modulo 2^32, not app usage.
// Kernel link indices stay in process; only numeric aggregates cross the bridge.
static NSDictionary *noInterfaceCounters(void) {
    return @{@"rx":@0,@"tx":@0,@"in":@0,@"out":@0,@"found":@0};
}
static NSDictionary *readCounters(const struct ifaddrs *head,BOOL cellular,NSMutableDictionary *members) {
    uint32_t rx=0,tx=0,in=0,out=0,errors=0,drops=0;
    for (const struct ifaddrs *p=head; p; p=p->ifa_next) {
        if (!p->ifa_addr || !p->ifa_data || !p->ifa_name || p->ifa_addr->sa_family!=AF_LINK) continue;
        if (cellular ? strncmp(p->ifa_name,"pdp_ip",6) : strcmp(p->ifa_name,"en0")) continue;
        const struct sockaddr_dl *addr=(const struct sockaddr_dl*)p->ifa_addr;
        if (addr->sdl_len<__builtin_offsetof(struct sockaddr_dl,sdl_index)+sizeof(addr->sdl_index) ||
            !addr->sdl_index) return noInterfaceCounters();
        NSNumber *index=@((NSUInteger)addr->sdl_index);
        if (members[index]) return noInterfaceCounters(); // Ambiguous duplicate.
        members[index]=@YES;
        const struct if_data *d=p->ifa_data;
        rx+=d->ifi_ibytes; tx+=d->ifi_obytes;
        in+=d->ifi_ipackets; out+=d->ifi_opackets;
        errors+=d->ifi_ierrors+d->ifi_oerrors; drops+=d->ifi_iqdrops;
    }
    return members.count ? @{@"rx":@(rx),@"tx":@(tx),@"in":@(in),@"out":@(out),
        @"errors":@(errors),@"drops":@(drops),@"found":@(members.count)} : noInterfaceCounters();
}

#include "StreamTraffic.h"
static StreamTraffic readTraffic(AVPlayerItem *item) {
    NSArray *events=item.accessLog.events;
    StreamTraffic log={0};
    for (NSUInteger i=0;i<events.count;i++) {
        AVPlayerItemAccessLogEvent *e=events[i];
        kadrAppendTraffic(&log,e.numberOfBytesTransferred,e.numberOfStalls,e.observedBitrate,e.indicatedBitrate);
    }
    return log;
}
static id measuredLogValue(BOOL available,double value) {
    return available && kadrLogMetric(value) ? (id)@(value) : [NSNull null];
}
