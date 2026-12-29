// Bounded, read-only track names in an already validated local moov. No
// media payload, external data, file path, or option ordering is involved.
#define KADR_TRACK_NAME_MAX 64
typedef struct { const unsigned char *p; unsigned n; } TrackBytes;
typedef enum { TrackNameNone, TrackNameHandler, TrackNameTnam, TrackNameName, TrackNameTitl, TrackNameLegacy, TrackNameMeta } TrackNameSource;
typedef struct { unsigned id; TrackBytes name; int utf16; TrackNameSource source; unsigned alternateGroup; } LocalTrackName;
typedef enum { TrackReadIdle, TrackReadRegistry, TrackReadURL, TrackReadReading, TrackReadOwner, TrackReadFile,
    TrackReadOpen, TrackReadMoov, TrackReadBoxes, TrackReadDone } TrackReadStatus;
static unsigned trackWord(const unsigned char *p){
    return ((unsigned)p[0]<<24)|((unsigned)p[1]<<16)|((unsigned)p[2]<<8)|p[3];
}
static unsigned trackHalf(const unsigned char *p){return ((unsigned)p[0]<<8)|p[1];}
static int trackBox(TrackBytes *rest,unsigned *type,TrackBytes *payload,unsigned *budget){
    if(rest->n<8 || !*budget)return 0;
    --*budget;
    unsigned n=trackWord(rest->p);
    if(n<8 || n>rest->n)return 0;
    *type=trackWord(rest->p+4);
    *payload=(TrackBytes){rest->p+8,n-8};
    rest->p+=n;rest->n-=n;
    return 1;
}
// Missing optional child is represented by a null slice. Duplicate children,
// malformed lengths or exhausted box budget invalidate the label scan.
static int trackChild(TrackBytes parent,unsigned wanted,TrackBytes *out,unsigned *budget){
    *out=(TrackBytes){0,0};
    while(parent.n){
        unsigned type;TrackBytes child;
        if(!trackBox(&parent,&type,&child,budget))return 0;
        if(type==wanted){if(out->p)return 0;*out=child;}
    }
    return 1;
}
static TrackBytes trackCString(TrackBytes raw,int allowUTF16,int *utf16){
    *utf16=0;
    if(!raw.p || !raw.n || raw.n>216)return (TrackBytes){0,0};
    unsigned step=1,start=0;
    if(allowUTF16 && raw.n>=4 && ((raw.p[0]==0xfe && raw.p[1]==0xff)||(raw.p[0]==0xff && raw.p[1]==0xfe))){
        if(raw.n%2)return (TrackBytes){0,0};
        *utf16=1;step=2;start=2;
    }
    for(unsigned i=start;i+step<=raw.n;i+=step){
        int zero=raw.p[i]==0 && (step==1 || raw.p[i+1]==0);
        if(!zero)continue;
        if(i==start)return (TrackBytes){0,0};
        for(unsigned k=i;k<raw.n;k++)if(raw.p[k])return (TrackBytes){0,0};
        return (TrackBytes){raw.p,i};
    }
    return (TrackBytes){0,0}; // strict NUL termination
}
static TrackBytes trackHandlerName(TrackBytes handler){
    if(handler.n<=24 || handler.p[0]!=0)return (TrackBytes){0,0};
    unsigned component=trackWord(handler.p+4);
    TrackBytes raw={handler.p+24,handler.n-24};
    if(!component){
        int utf16=0;return trackCString(raw,0,&utf16); // ISO BMFF
    }
    if(component==0x6d686c72 && raw.n>1){ // QuickTime media handler, counted name
        unsigned len=raw.p[0];
        if(!len || len>208 || len>=raw.n)return (TrackBytes){0,0};
        for(unsigned i=1;i<=len;i++)if(!raw.p[i])return (TrackBytes){0,0};
        for(unsigned i=len+1;i<raw.n;i++)if(raw.p[i])return (TrackBytes){0,0};
        return (TrackBytes){raw.p+1,len};
    }
    return (TrackBytes){0,0};
}
// FFmpeg/MOV track titles may be bare bytes in trak/udta/name, or newer
// tnam/titl records with version (reserved) and language. Read only titles
// scoped inside the same trak; never copy a movie-wide title to audio tracks.
static TrackBytes trackBareTitle(TrackBytes raw){
    if(!raw.p || !raw.n || raw.n>208)return (TrackBytes){0,0};
    while(raw.n && !raw.p[raw.n-1])raw.n--;
    if(!raw.n)return (TrackBytes){0,0};
    for(unsigned i=0;i<raw.n;i++)if(!raw.p[i])return (TrackBytes){0,0};
    return raw;
}
typedef struct {TrackBytes sole,match;int sole16,match16;unsigned count,matches;} TrackTitleBucket;
static void trackAddTitle(TrackTitleBucket *b,TrackBytes title,int enc,unsigned language,unsigned current){
    if(!title.p)return;
    b->sole=title;b->sole16=enc;b->count++;
    if(language && language==current){b->match=title;b->match16=enc;b->matches++;}
}
static TrackBytes trackChooseTitle(TrackTitleBucket b,int *utf16){
    if(b.matches==1){*utf16=b.match16;return b.match;}
    if(!b.matches && b.count==1){*utf16=b.sole16;return b.sole;}
    return (TrackBytes){0,0};
}
// Legacy iTunes-style metadata: per-track meta/ilst/©nam/data, UTF-8 type=1.
// Restrict to explicit title keys and one data box, not arbitrary metadata.
static int trackMetaTitle(TrackBytes meta,TrackBytes *out,unsigned *budget){
    *out=(TrackBytes){0,0};
    if(!meta.p)return 1;
    if(meta.n<8)return 0;
    if(trackWord(meta.p)==0){meta.p+=4;meta.n-=4;} // ISO full box; QT may omit flags
    TrackBytes ilst,name,data;
    if(!trackChild(meta,0x696c7374,&ilst,budget) ||
       !trackChild(ilst,0xa96e616d,&name,budget) ||
       !trackChild(name,0x64617461,&data,budget))return 0;
    if(data.p && data.n>8 && trackWord(data.p)==1)
        *out=trackBareTitle((TrackBytes){data.p+8,data.n-8});
    return 1;
}
static int trackUserName(TrackBytes udta,TrackBytes trakMeta,unsigned language,TrackBytes *out,int *utf16,TrackNameSource *source,unsigned *budget){
    TrackTitleBucket tnam={0},titl={0},name={0},legacy={0},meta={0};
    *out=(TrackBytes){0,0};*utf16=0;*source=TrackNameNone;
    while(udta.n){
        unsigned type;TrackBytes child;
        if(!trackBox(&udta,&type,&child,budget))return 0;
        if((type==0x746e616d || type==0x7469746c) && child.n>=8 && !trackWord(child.p)){
            int enc=0;TrackBytes value=trackCString((TrackBytes){child.p+6,child.n-6},1,&enc);
            trackAddTitle(type==0x746e616d?&tnam:&titl,value,enc,trackHalf(child.p+4),language);
        }else if(type==0x6e616d65){ // historical FFmpeg raw title (not a metadata item key)
            trackAddTitle(&name,trackBareTitle(child),0,0,language);
        }else if(type==0xa96e616d && child.n>=5){ // legacy QT one length/language/text record
            unsigned len=trackHalf(child.p);
            if(len==child.n-4)
                trackAddTitle(&legacy,trackBareTitle((TrackBytes){child.p+4,len}),0,trackHalf(child.p+2),language);
        }else if(type==0x6d657461){
            TrackBytes value;
            if(!trackMetaTitle(child,&value,budget))return 0;
            trackAddTitle(&meta,value,0,0,language);
        }
    }
    TrackBytes direct;
    if(!trackMetaTitle(trakMeta,&direct,budget))return 0;
    trackAddTitle(&meta,direct,0,0,language);
    TrackTitleBucket choices[]={tnam,titl,name,legacy,meta};
    TrackNameSource sources[]={TrackNameTnam,TrackNameTitl,TrackNameName,TrackNameLegacy,TrackNameMeta};
    for(unsigned i=0;i<5;i++){
        *out=trackChooseTitle(choices[i],utf16);
        if(out->p){*source=sources[i];return 1;}
    }
    return 1;
}
static int trackNames(const unsigned char *p,unsigned n,LocalTrackName out[KADR_TRACK_NAME_MAX],unsigned *count){
    *count=0;
    if(!p || !n || n>16U*1024*1024)return 0;
    TrackBytes moov={p,n};unsigned budget=4096,ids[KADR_TRACK_NAME_MAX],used=0;
    while(moov.n){
        unsigned type;TrackBytes trak;
        if(!trackBox(&moov,&type,&trak,&budget))return 0;
        if(type!=0x7472616b)continue; // trak
        if(used>=KADR_TRACK_NAME_MAX)return 0;
        TrackBytes tkhd,mdia,hdlr,mdhd,udta,meta;
        if(!trackChild(trak,0x746b6864,&tkhd,&budget)||!trackChild(trak,0x6d646961,&mdia,&budget)||
           !trackChild(trak,0x75647461,&udta,&budget)||!trackChild(trak,0x6d657461,&meta,&budget)||!trackChild(mdia,0x68646c72,&hdlr,&budget)||
           !trackChild(mdia,0x6d646864,&mdhd,&budget))return 0;
        if(!tkhd.p || !tkhd.n || (tkhd.p[0]!=0 && tkhd.p[0]!=1)||!hdlr.p||hdlr.n<24)return 0;
        unsigned idOffset=tkhd.p[0]?20:12;
        if(tkhd.n<idOffset+4)return 0;
        unsigned id=trackWord(tkhd.p+idOffset);
        if(!id || id>0x7fffffffU)return 0;
        for(unsigned i=0;i<used;i++)if(ids[i]==id)return 0;
        ids[used++]=id;
        if(trackWord(hdlr.p+8)!=0x736f756e)continue; // audio only; other media remain option metadata
        unsigned language=0;
        if(mdhd.p && mdhd.n && mdhd.p[0]<=1){
            unsigned offset=mdhd.p[0]?32:20;
            if(mdhd.n>=offset+2)language=trackHalf(mdhd.p+offset);
        }
        TrackBytes title;int enc=0;TrackNameSource source=TrackNameNone;
        if(!trackUserName(udta,meta,language,&title,&enc,&source,&budget))return 0;
        if(!title.p){title=trackHandlerName(hdlr);enc=0;source=title.p?TrackNameHandler:TrackNameNone;}
        unsigned altOffset=tkhd.p[0]?46:34;
        unsigned alternate=tkhd.n>=altOffset+2?trackHalf(tkhd.p+altOffset):0;
        out[(*count)++]=(LocalTrackName){id,title,enc,source,alternate};
    }
    return used>0;
}
// A matching selection is not sufficient until the enabled audio ID is unique,
// not the prior selection's ID, and stable across two separated observations.
static int trackAssociation(int selected,int target,unsigned enabled,unsigned before,unsigned candidate,double elapsed){
    return selected==target && target>=0 && enabled && (!before || enabled!=before) &&
        candidate==enabled && elapsed>=0.4;
}
