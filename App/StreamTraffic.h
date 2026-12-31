#pragma once
// AVPlayer access-log fields are independently unavailable (negative). Keep
// known byte deltas for accounting, but never report a partial sum as a total.
typedef struct {
    double bytes,stalls,rate,peak;
    int hasEvent,missingBytes,missingStalls;
} StreamTraffic;

static inline int kadrLogMetric(double n) { return n>=0 && n<=9007199254740991.; }
static inline void kadrAddCounter(double *sum,int *missing,double value) {
    if(kadrLogMetric(value) && kadrLogMetric(*sum+value))*sum+=value;
    else *missing=1;
}
static inline void kadrAppendTraffic(StreamTraffic *log,double bytes,double stalls,double rate,double peak) {
    log->hasEvent=1;
    kadrAddCounter(&log->bytes,&log->missingBytes,bytes);
    kadrAddCounter(&log->stalls,&log->missingStalls,stalls);
    // Rates belong to the last event, not the last event with a positive rate.
    log->rate=kadrLogMetric(rate)?rate:-1;
    log->peak=kadrLogMetric(peak)?peak:-1;
}
static inline int kadrCurrentRates(StreamTraffic log,double policyBytes) {
    return log.hasEvent && (policyBytes<0 || log.bytes>policyBytes);
}
