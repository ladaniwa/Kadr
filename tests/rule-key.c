#include "../App/RuleKey.h"
#include <assert.h>
int main(void){
    unsigned short key[76];
    for(int hosts=0;hosts<2;hosts++){
        const char *prefix=hosts?"Kadr-hosts-":"Kadr-rules-";
        for(int i=0;i<76;i++)key[i]=i<11?prefix[i]:"0123456789abcdef"[i%16];
        assert(kadrRuleKey(key,75,hosts) && !kadrRuleKey(key,75,!hosts));
        assert(!kadrRuleKey(key,74,hosts) && !kadrRuleKey(key,76,hosts));
        for(int i=0;i<75;i++){
            unsigned short c=key[i];
            key[i]='Z';assert(!kadrRuleKey(key,75,hosts));
            key[i]=0x0131;assert(!kadrRuleKey(key,75,hosts));
            key[i]=c;
        }
    }
}
