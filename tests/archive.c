#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include "../App/ArchiveRules.h"
int main(int argc,char **argv){
    assert(archiveDescendant("/sandbox/tmp","/sandbox/tmp/file.mp4"));
    assert(archiveDescendant("/sandbox/tmp/","/sandbox/tmp/file.mp4"));
    assert(!archiveDescendant("/","/sandbox/tmp/file.mp4"));
    assert(!archiveDescendant("/sandbox/tmp","/sandbox"));

    assert(!archiveDescendant("/sandbox/tmp","/sandbox/tmp2/file.mp4"));
    assert(!archiveDescendant("/sandbox/tmp","/sandbox/tmp"));
    assert(!archiveDescendant("/sandbox/tmp","/other/file.mp4"));
    assert(archiveMoveSpace(KADR_MOVIE_LIMIT,KADR_DISK_RESERVE));
    assert(!archiveMoveSpace(KADR_MOVIE_LIMIT+1,KADR_DISK_RESERVE));
    assert(!archiveMoveSpace(100,KADR_DISK_RESERVE-1));
    unsigned char jpeg[]={0xff,0xd8,0xff,0xc0,0,11,8,0,90,0,160,1,1,0x11,0,0xff,0xda,0,8,1,1,0,0,63,0,0xff,0xd9};
    assert(archiveJpeg(jpeg,sizeof jpeg));
    jpeg[9]=2;assert(!archiveJpeg(jpeg,sizeof jpeg));jpeg[9]=0;
    jpeg[7]=1;assert(!archiveJpeg(jpeg,sizeof jpeg));jpeg[7]=0;
    assert(!archiveJpeg(jpeg,4));
    assert(archivePosition(0) && archivePosition(31535999));
    assert(!archivePosition(-1) && !archivePosition(1.25) && !archivePosition(31536000));
    for(int flags=0;flags<8;flags++){
        assert(kadrCanPlay(LocalImported,flags&1,flags&2,flags&4));
        assert(kadrCanPlay(RemoteHTTPS,flags&1,flags&2,flags&4)==!!((flags&1)&&(!(flags&2)||(flags&4))));
    }
    assert(!kadrCanPlay((KadrSourceKind)2,1,0,1));
    assert(archiveSpace(KADR_MOVIE_LIMIT,KADR_MOVIE_LIMIT+KADR_DISK_RESERVE));
    assert(!archiveSpace(KADR_MOVIE_LIMIT+1,~0ULL) && !archiveSpace(100,100));
    assert(archiveID("01234567-89AB-CDEF-0123-456789ABCDEF"));
    assert(!archiveID("../x") && !archiveID("01234567-89AB-CDEF-0123-456789ABCDEF/"));
    unsigned char boxes[]={0,0,0,60,'t','r','a','k',0,0,0,52,'m','d','i','a',0,0,0,44,'m','i','n','f',
        0,0,0,36,'d','i','n','f',0,0,0,28,'d','r','e','f',0,0,0,0,0,0,0,1,0,0,0,12,'u','r','l',' ',0,0,0,1};
    assert(localBoxes(boxes,sizeof boxes,0));
    // A self-contained dref alone is insufficient for fragmented movie data.
    unsigned char fragmented[sizeof boxes+8];
    for(unsigned i=0;i<sizeof boxes;i++)fragmented[i]=boxes[i];
    const unsigned char mvex[]={0,0,0,8,'m','v','e','x'};
    for(unsigned i=0;i<8;i++)fragmented[sizeof boxes+i]=mvex[i];
    assert(!localBoxes(fragmented,sizeof fragmented,0));
    for(unsigned n=0;n<sizeof boxes;n++)assert(!localBoxes(boxes,n,0));
    boxes[59]=0;assert(!localBoxes(boxes,sizeof boxes,0));
    for(int i=1;i<argc;i++){
        FILE *file=fopen(argv[i],"rb");assert(file);
        unsigned char *data=malloc(16777216);assert(data);
        size_t n=fread(data,1,16777216,file);fclose(file);
        assert(n>0 && localBoxes(data,(unsigned)n,0));free(data);
    }
    puts("PASS source policy, disk bounds, IDs, self-contained references, malformed and truncated movie boxes");
}
