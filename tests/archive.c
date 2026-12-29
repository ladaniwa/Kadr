#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include "../App/ArchiveRules.h"
int main(int argc,char **argv){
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
