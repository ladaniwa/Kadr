// Local interface counters only. No addresses, packet contents or active probes.
static NSDictionary *readCounters(BOOL cellular) {
    struct ifaddrs *head = 0;
    if (getifaddrs(&head) != 0) return nil;
    unsigned int rx=0,tx=0,in=0,out=0,errors=0,drops=0,found=0;
    for (struct ifaddrs *p=head; p; p=p->ifa_next) {
        if (!p->ifa_addr || !p->ifa_data || !p->ifa_name || p->ifa_addr->sa_family!=AF_LINK) continue;
        if (cellular ? strncmp(p->ifa_name,"pdp_ip",6) : strcmp(p->ifa_name,"en0")) continue;
        const struct if_data *d=p->ifa_data;
        found++;
        rx+=d->ifi_ibytes; tx+=d->ifi_obytes;
        in+=d->ifi_ipackets; out+=d->ifi_opackets;
        errors+=d->ifi_ierrors+d->ifi_oerrors; drops+=d->ifi_iqdrops;
    }
    freeifaddrs(head);
    return found ? @{@"rx":@(rx),@"tx":@(tx),@"in":@(in),@"out":@(out),
                     @"errors":@(errors),@"drops":@(drops),@"found":@(found)} : nil;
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
