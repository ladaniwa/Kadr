#pragma once
#include <string.h>
// Compare only public metadata signatures within one complete native media
// group. Counts and order alone are never proof. Repeated signatures remain
// unassociated; any missing, duplicate ID or inconsistent multiset rejects
// the whole correspondence. No options are selected to discover identity.
static int trackUniqueMatches(const unsigned *ids,const char *const *native,unsigned count,
                              const char *const *options,unsigned choices,
                              unsigned out[KADR_TRACK_NAME_MAX]){
    unsigned result[KADR_TRACK_NAME_MAX]={0};
    memset(out,0,sizeof result);
    if(!count || count!=choices || count>KADR_TRACK_NAME_MAX)return 0;
    for(unsigned i=0;i<count;i++){
        if(!ids[i] || !native[i] || !native[i][0] || !options[i] || !options[i][0])return 0;
        for(unsigned j=0;j<i;j++)if(ids[i]==ids[j])return 0;
    }
    for(unsigned i=0;i<choices;i++){
        unsigned candidates=0,same=0,id=0;
        for(unsigned j=0;j<count;j++){
            if(!strcmp(options[i],native[j])){candidates++;id=ids[j];}
            if(!strcmp(options[i],options[j]))same++;
        }
        if(!candidates || candidates!=same)return 0;
        if(candidates==1)result[i]=id;
    }
    memcpy(out,result,sizeof result);
    return 1;
}
