#include "../App/TrackNames.h"
#include "../App/TrackIdentity.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
static void put32(unsigned char *p,unsigned n){p[0]=n>>24;p[1]=n>>16;p[2]=n>>8;p[3]=n;}
static unsigned box(unsigned char *p,unsigned type,const unsigned char *data,unsigned n){
    put32(p,n+8);put32(p+4,type);memcpy(p+8,data,n);return n+8;
}
static unsigned makeTrack(unsigned char *out,unsigned id,int version,int qt,const unsigned char *tnam,unsigned tn,unsigned atom){
    unsigned char trak[512]={0},tkhd[32]={0},mdia[128]={0},hdlr[64]={0},udta[256]={0},mdhd[40]={0};
    tkhd[0]=(unsigned char)version;put32(tkhd+(version?20:12),id);
    unsigned tl=box(trak,0x746b6864,tkhd,sizeof tkhd);
    if(qt)put32(hdlr+4,0x6d686c72);
    put32(hdlr+8,0x736f756e);
    unsigned hn=24;
    if(qt)hdlr[hn++]=7;
    memcpy(hdlr+hn,"Handler",7);hn+=7;
    if(!qt)hn++;
    unsigned ml=box(mdia,0x68646c72,hdlr,hn);
    mdhd[0]=(unsigned char)version;
    mdhd[(version?32:20)]=0x4a;mdhd[(version?32:20)+1]=0xb3; // rus
    ml+=box(mdia+ml,0x6d646864,mdhd,sizeof mdhd);
    tl+=box(trak+tl,0x6d646961,mdia,ml);
    if(tnam){
        unsigned ul=box(udta,atom,tnam,tn);
        tl+=box(trak+tl,0x75647461,udta,ul);
    }
    return box(out,0x7472616b,trak,tl);
}
static void handler(unsigned char *p,unsigned n,unsigned type){
    TrackBytes rest={p,n},trak,mdia,hdlr;unsigned tag,budget=64;
    assert(trackBox(&rest,&tag,&trak,&budget));
    assert(trackChild(trak,0x6d646961,&mdia,&budget) && trackChild(mdia,0x68646c72,&hdlr,&budget));
    put32((unsigned char*)hdlr.p+8,type);
}
static void exact(TrackBytes s,const char *expected){assert(s.p && s.n==strlen(expected) && !memcmp(s.p,expected,s.n));}
int main(void){
    unsigned char f[32768];FILE *file=fopen("tests/titled-tracks.mp4","rb");assert(file);
    unsigned n=(unsigned)fread(f,1,sizeof f,file);assert(feof(file));fclose(file);
    TrackBytes rest={f,n},moov={0,0},child;unsigned type,budget=4096;
    while(rest.n){assert(trackBox(&rest,&type,&child,&budget));if(type==0x6d6f6f76)moov=child;}
    LocalTrackName names[KADR_TRACK_NAME_MAX];unsigned count;
    assert(trackNames(moov.p,moov.n,names,&count) && count==2);
    assert(names[0].id==2 && names[1].id==3 && names[0].kind==TrackKindAudio && names[1].kind==TrackKindAudio);
    exact(names[0].name,"LostFilm");exact(names[1].name,"NovaFilm");
    assert(names[0].source==TrackNameName && names[1].source==TrackNameName);
    assert(!trackNames(moov.p,moov.n-1,names,&count));
    for(unsigned len=0;len<moov.n;len++) if(trackNames(moov.p,len,names,&count))assert(count<=2);
    // Real FFmpeg-generated file: both handlers generic, actual studio labels only
    // in track-level udta/name. Old RC6 parser would return SoundHandler.
    file=fopen("tests/udta-titled-tracks.mp4","rb");assert(file);
    n=(unsigned)fread(f,1,sizeof f,file);assert(feof(file));fclose(file);
    rest=(TrackBytes){f,n};budget=4096;moov=(TrackBytes){0,0};
    while(rest.n){assert(trackBox(&rest,&type,&child,&budget));if(type==0x6d6f6f76)moov=child;}
    assert(trackNames(moov.p,moov.n,names,&count) && count==2);
    assert(names[0].id==2 && names[1].id==3 && names[0].kind==TrackKindAudio && names[1].kind==TrackKindAudio);
    exact(names[0].name,"LostFilm");exact(names[1].name,"NovaFilm");
    assert(names[0].source==TrackNameName && names[1].source==TrackNameName);
    unsigned char buf[1024]={0},title[]={0,0,0,0,0x4a,0xb3,'T','i','t','l','e',0};
    unsigned z=makeTrack(buf,55,1,1,title,sizeof title,0x746e616d);
    assert(trackNames(buf,z,names,&count) && count==1 && names[0].id==55 && !names[0].utf16);
    exact(names[0].name,"Title");
    unsigned char wide[]={0,0,0,0,0x4a,0xb3,0xfe,0xff,0,'N',0,'a',0,'m',0,'e',0,0};
    z=makeTrack(buf,56,0,0,wide,sizeof wide,0x746e616d);
    assert(trackNames(buf,z,names,&count) && count==1 && names[0].utf16 && names[0].name.n==10);
    z=makeTrack(buf,58,0,0,title,sizeof title,0x7469746c); // newer 3GPP titl
    assert(trackNames(buf,z,names,&count) && count==1 && names[0].source==TrackNameTitl);
    exact(names[0].name,"Title");
    unsigned char bare[]={'S','t','u','d','i','o'};
    z=makeTrack(buf,59,0,1,bare,sizeof bare,0x6e616d65);
    assert(trackNames(buf,z,names,&count) && count==1 && names[0].source==TrackNameName);
    exact(names[0].name,"Studio");
    unsigned char legacy[]={0,6,0x4a,0xb3,'L','e','g','a','c','y'};
    z=makeTrack(buf,60,0,0,legacy,sizeof legacy,0xa96e616d);
    assert(trackNames(buf,z,names,&count) && count==1 && names[0].source==TrackNameLegacy);
    exact(names[0].name,"Legacy");
    unsigned char data[]={0,0,0,1,0,0,0,0,'M','e','t','a','N','a','m','e'},b1[64],b2[80],b3[100]={0};
    unsigned d1=box(b1,0x64617461,data,sizeof data),d2=box(b2,0xa96e616d,b1,d1);
    unsigned d3=box(b3+4,0x696c7374,b2,d2)+4;
    z=makeTrack(buf,61,0,0,b3,d3,0x6d657461);
    assert(trackNames(buf,z,names,&count) && count==1 && names[0].source==TrackNameMeta);
    exact(names[0].name,"MetaName");
    // Movie-level udta title must never bleed into track labels.
    z=makeTrack(buf,57,0,1,0,0,0);
    assert(trackNames(buf,z,names,&count) && count==1);
    exact(names[0].name,"Handler");
    unsigned moovUDTA=box(b1,0x6e616d65,bare,sizeof bare);
    unsigned outer=box(buf+z,0x75647461,b1,moovUDTA);
    assert(trackNames(buf,z+outer,names,&count) && count==1 && names[0].source==TrackNameHandler);
    exact(names[0].name,"Handler");
    unsigned second=makeTrack(buf+z,57,0,0,0,0,0);
    assert(!trackNames(buf,z+second,names,&count)); // duplicate track ID
    put32(buf,0xffffffffU);
    assert(!trackNames(buf,z,names,&count));
    // Reordered track IDs remain independent of their array offsets.
    z=makeTrack(buf,9,0,0,title,sizeof title,0x746e616d);
    second=makeTrack(buf+z,5,0,0,bare,sizeof bare,0x6e616d65);
    assert(trackNames(buf,z+second,names,&count) && count==2);
    assert(names[0].id==9 && names[1].id==5);
    // Authored subtitle and caption handlers carry their own title, not the
    // movie title or the audio track title. Generic video/text-timecode remain excluded.
    const unsigned captions[]={0x7362746c,0x73756274,0x636c6370};
    for(unsigned i=0;i<sizeof captions/sizeof captions[0];i++){
        z=makeTrack(buf,17,0,0,bare,sizeof bare,0x6e616d65);
        handler(buf,z,captions[i]);
        assert(trackNames(buf,z,names,&count) && count==1);
        assert(names[0].id==17 && names[0].kind==TrackKindSubtitle);exact(names[0].name,"Studio");
    }
    z=makeTrack(buf,18,0,0,bare,sizeof bare,0x6e616d65);
    handler(buf,z,0x76696465);assert(trackNames(buf,z,names,&count) && count==0);
    handler(buf,z,0x74657874);assert(trackNames(buf,z,names,&count) && count==0);
    // Independent registry order must not be used as correspondence; exact
    // singleton signatures in an equal, complete multiset are the only matches.
    unsigned ids[]={41,18,9},mapped[KADR_TRACK_NAME_MAX];
    const char *native[]={"soun/ru/aac/0","soun/en/aac/0","soun/ru/ac3/0"};
    const char *reordered[]={"soun/ru/ac3/0","soun/ru/aac/0","soun/en/aac/0"};
    assert(trackUniqueMatches(ids,native,3,reordered,3,mapped));
    assert(mapped[0]==9 && mapped[1]==41 && mapped[2]==18);
    const char *duplicate[]={"soun/ru/aac/0","soun/ru/aac/0","soun/en/aac/0"};
    const char *permutedDup[]={"soun/en/aac/0","soun/ru/aac/0","soun/ru/aac/0"};
    assert(trackUniqueMatches(ids,duplicate,3,permutedDup,3,mapped));
    assert(mapped[0]==9 && mapped[1]==0 && mapped[2]==0);
    const char *unknown[]={0,"soun/en/aac/0","soun/ru/ac3/0"};
    assert(!trackUniqueMatches(ids,unknown,3,reordered,3,mapped) && mapped[0]==0 && mapped[1]==0 && mapped[2]==0);
    assert(!trackUniqueMatches(ids,native,3,reordered,2,mapped) && mapped[0]==0);
    assert(!trackUniqueMatches(ids,native,3,duplicate,3,mapped) && mapped[0]==0);
    unsigned repeatedID[]={18,18,9};
    assert(!trackUniqueMatches(repeatedID,native,3,reordered,3,mapped) && mapped[0]==0);
    puts("PASS track names: real generic-handler udta/name, titl/tnam/legacy/meta, no movie-title bleed, bounded malformed/duplicate, reordered IDs, explicit subtitle/caption handlers, exact singleton matching");
}
