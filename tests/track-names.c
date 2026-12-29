#include "../App/TrackNames.h"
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
static void exact(TrackBytes s,const char *expected){assert(s.p && s.n==strlen(expected) && !memcmp(s.p,expected,s.n));}
int main(void){
    unsigned char f[32768];FILE *file=fopen("tests/titled-tracks.mp4","rb");assert(file);
    unsigned n=(unsigned)fread(f,1,sizeof f,file);assert(feof(file));fclose(file);
    TrackBytes rest={f,n},moov={0,0},child;unsigned type,budget=4096;
    while(rest.n){assert(trackBox(&rest,&type,&child,&budget));if(type==0x6d6f6f76)moov=child;}
    LocalTrackName names[KADR_TRACK_NAME_MAX];unsigned count;
    assert(trackNames(moov.p,moov.n,names,&count) && count==2);
    assert(names[0].id==2 && names[1].id==3);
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
    assert(names[0].id==2 && names[1].id==3);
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
    assert(trackAssociation(1,1,3,2,3,.85));
    assert(trackAssociation(0,0,2,0,2,.85)); // initial actually selected option
    assert(!trackAssociation(0,1,3,2,3,.85));
    assert(!trackAssociation(1,1,2,2,2,.85)); // stale enabled track
    assert(!trackAssociation(1,1,3,2,2,.85)); // different candidate
    assert(!trackAssociation(1,1,3,2,3,.1));  // insufficient separation
    assert(!trackAssociation(1,1,0,2,0,.85));
    puts("PASS track names: real generic-handler udta/name, titl/tnam/legacy/meta, no movie-title bleed, bounded malformed/duplicate, stable selection");
}
