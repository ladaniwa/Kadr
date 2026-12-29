// Imported movies are app-owned files. A path event never changes their policy.
typedef enum { RemoteHTTPS, LocalImported } KadrSourceKind;
static int kadrCanPlay(KadrSourceKind source,int online,int costly,int permission) {
    return source==LocalImported || (source==RemoteHTTPS && online && (!costly || permission));
}
#define KADR_MOVIE_LIMIT (4ULL*1024*1024*1024)
#define KADR_DISK_RESERVE (64ULL*1024*1024)
static int archiveSpace(unsigned long long bytes,unsigned long long available) {
    return bytes>=32 && bytes<=KADR_MOVIE_LIMIT && available>=bytes+KADR_DISK_RESERVE;
}
// Inputs must already be canonical, absolute filesystem paths.
static int archiveDescendant(const char *folder,const char *file) {
    if(!folder || !file || folder[0]!='/' || file[0]!='/')return 0;
    unsigned n=0;
    while(folder[n])n++;
    while(n>1 && folder[n-1]=='/')n--;
    if(n<=1)return 0; // app roots cannot be the filesystem root
    for(unsigned i=0;i<n;i++)if(folder[i]!=file[i])return 0;
    return file[n]=='/' && file[n+1];
}
static int archiveMoveSpace(unsigned long long bytes,unsigned long long available) {
    return bytes>=32 && bytes<=KADR_MOVIE_LIMIT && available>=KADR_DISK_RESERVE;
}
static int archiveID(const char *s) {
    if(!s)return 0;
    for(int i=0;i<36;i++){
        char c=s[i];
        if(i==8 || i==13 || i==18 || i==23){if(c!='-')return 0;}
        else if(!(c>='0' && c<='9') && !(c>='A' && c<='F'))return 0;
    }
    return s[36]==0;
}
static int archivePosition(double n) {
    return n>=0 && n<31536000 && n==(int)n;
}
// Validate the dimensions of the small cached JPEG before giving it to WebKit.
static int archiveJpeg(const unsigned char *p,unsigned n) {
    if(!p || n<12 || n>24576 || p[0]!=0xff || p[1]!=0xd8 || p[n-2]!=0xff || p[n-1]!=0xd9)return 0;
    unsigned i=2;int frame=0;
    while(i+4<=n){
        if(p[i++]!=0xff)return 0;
        while(i<n && p[i]==0xff)i++;
        if(i>=n)return 0;
        unsigned marker=p[i++];
        if(marker==0xda)return frame; // Start of scan; dimensions are known.
        if(i+2>n)return 0;
        unsigned bytes=((unsigned)p[i]<<8)|p[i+1];
        if(bytes<2 || bytes>n-i)return 0;
        if(marker==0xc0 || marker==0xc1 || marker==0xc2){
            if(frame || bytes<8)return 0;
            unsigned h=((unsigned)p[i+3]<<8)|p[i+4],w=((unsigned)p[i+5]<<8)|p[i+6];
            if(!w || w>320 || !h || h>180)return 0;
            frame=1;
        }
        i+=bytes;
    }
    return 0;
}
static unsigned archiveWord(const unsigned char *p) {
    return ((unsigned)p[0]<<24)|((unsigned)p[1]<<16)|((unsigned)p[2]<<8)|p[3];
}
// Conservative subset of ISO BMFF / QuickTime. Reject reference movies, compressed
// headers, playlists and every track without one self-contained data reference.
static int localBoxes(const unsigned char *p,unsigned n,int level) {
    unsigned child[]={0x7472616b,0x6d646961,0x6d696e66,0x64696e66,0x64726566}; // trak/mdia/minf/dinf/dref
    int found=0;
    while(n){
        if(n<8)return 0;
        unsigned len=archiveWord(p),tag=archiveWord(p+4);
        if(len<8 || len>n || tag==0x726d7261 || tag==0x636d6f76 || tag==0x6d766578)return 0;
        if(tag==child[level]){
            if(found && level!=0)return 0;
            if(level<4){
                if(!localBoxes(p+8,len-8,level+1))return 0;
            }else{
                if(len<28 || archiveWord(p+12)!=1 || archiveWord(p+16)!=len-16)return 0;
                unsigned type=archiveWord(p+20);
                if((type!=0x75726c20 && type!=0x616c6973) || archiveWord(p+24)!=1)return 0;
            }
            found=1;
        }
        p+=len;n-=len;
    }
    return found;
}
