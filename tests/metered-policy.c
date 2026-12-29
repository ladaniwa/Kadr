#include "../App/MeteredPolicy.h"
#include <assert.h>
#include <stdio.h>
int main(){
    MeterPolicy hour={MeterHour,100000,100};
    assert(meterCurrent(hour,100000,100));
    assert(meterCurrent(hour,101000,1100)); // app restart on same boot
    assert(!meterCurrent(hour,103600,3700)); // exact expiry
    assert(!meterCurrent(hour,99999,101)); // rollback
    assert(!meterCurrent(hour,100100,50)); // reboot
    assert(!meterCurrent(hour,100500,110)); // clock anomaly
    assert(!meterCurrent(hour,100001,800)); // host uptime anomaly
    assert(!meterCurrent(hour,__builtin_nan(""),100));
    MeterPolicy day={MeterDay,100000,100};
    assert(meterCurrent(day,186399,86499)); assert(!meterCurrent(day,186400,86500));
    assert(meterCurrent((MeterPolicy){MeterAlways,0,0},100000,2));
    assert(!meterCurrent((MeterPolicy){MeterAlways,1,0},100000,2));
    assert(!meterCurrent((MeterPolicy){MeterAsk,0,0},100000,2));
    for(int mask=0;mask<64;mask++)assert(!!meterLaunch(mask&1,mask&2,mask&4,mask&8,mask&16,mask&32)==(mask==63));
    for(int mask=0;mask<64;mask++)assert(!!meterFreeFallback(mask&1,mask&2,mask&4,mask&8,mask&16,mask&32)==(mask==27));
    assert(meterHostName("example.org") && meterHostName("a-b.example.org"));
    assert(!meterHostName("127.0.0.1") && !meterHostName("a.local") && !meterHostName("a.home.arpa") &&
           !meterHostName("example.org.") && !meterHostName("-a.example.org") && !meterHostName("x-.org") &&
           !meterHostName("a@" "b.example.org") && !meterHostName("Example.org"));
    puts("PASS persistent mode expiry, clock/reboot anomalies, restart, exact six-condition launch");
}
