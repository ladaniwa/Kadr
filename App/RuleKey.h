// Accept only the exact application namespace for the installed family.
static int kadrRuleKey(const unsigned short *key,unsigned long length,int hosts) {
    const char *prefix=hosts?"Kadr-hosts-":"Kadr-rules-";
    if(length!=75)return 0;
    for(int i=0;i<11;i++)if(key[i]!=prefix[i])return 0;
    for(int i=11;i<75;i++){
        unsigned short c=key[i];
        if(!(c>='0' && c<='9') && !(c>='a' && c<='f'))return 0;
    }
    return 1;
}
