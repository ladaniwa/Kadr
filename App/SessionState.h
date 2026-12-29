// Pure rules shared with the host-side native tests. The coordinator owns resources.
typedef enum { KadrIdle, KadrPreparing, KadrBrowsing, KadrPlaying, KadrClearing } KadrPhase;
static KadrPhase kadrPhase(int clearing,int player,int site,int waiting) {
    if(clearing)return KadrClearing;
    if(player)return KadrPlaying;
    if(site)return KadrBrowsing;
    return waiting?KadrPreparing:KadrIdle;
}
// Missing file is a successful empty read. An unreadable file is not.
static int kadrLearningReady(int readable, unsigned long length) {
    return readable && length<=64;
}
typedef enum { WriteDiscard, WriteNext, WriteComplete, WriteRetryLater } KadrWriteResult;
static KadrWriteResult kadrWriteResult(int clearing,int latest,int saved) {
    if(clearing)return WriteDiscard;
    if(!latest)return WriteNext;
    return saved?WriteComplete:WriteRetryLater;
}

// AVURLAsset snapshots these permissions when the session starts.
typedef struct { int cellular, expensive; } KadrAssetAccess;
static KadrAssetAccess kadrAssetAccess(int permitted, int cellular, int costly) {
    return (KadrAssetAccess){permitted && cellular, permitted && costly};
}

// Monotonic seconds. Stop holding the player when the contiguous range plateaus.
typedef struct { double start, progress, best; int active; } KadrPreload;
static int kadrPreloadDone(KadrPreload *s,double now,double buffer,double goal,double remaining) {
    if(!(remaining>0 && goal>0) || buffer>=goal || buffer>=remaining-0.05)return 1;
    if(!s->active)*s=(KadrPreload){now,now,buffer,1};
    if(buffer>=s->best+0.25){s->best=buffer;s->progress=now;}
    return now<s->start || now-s->start>=30 || now-s->progress>=8;
}

// A slow connection can consume the whole readiness budget before a seek begins.
static int kadrStartupExpired(int ready, int seeking, double now, double opened, double seekStarted) {
    if(seeking)return now-seekStarted>=45000;
    return !ready && now-opened>=45000;
}

typedef enum { ScopeAlways, ScopeNormal, ScopePlayer, ScopeBrowser, ScopeActive } KadrScope;
static int kadrAccepts(KadrScope scope,KadrPhase phase) {
    switch(scope){
        case ScopeAlways:return 1;
        case ScopeNormal:return phase!=KadrClearing;
        case ScopePlayer:return phase==KadrPlaying;
        case ScopeBrowser:return phase==KadrBrowsing;
        case ScopeActive:return phase==KadrPlaying || phase==KadrBrowsing;
    }
    return 0;
}
