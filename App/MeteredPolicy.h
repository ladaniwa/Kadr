// Durable preference is not authority to issue a request. Every viewing still needs a launch.
typedef enum { MeterAsk, MeterHour, MeterDay, MeterAlways } MeterMode;
typedef struct { MeterMode mode; double wall, uptime; } MeterPolicy;
static double meterDuration(MeterMode mode){
    return mode==MeterHour?3600:mode==MeterDay?86400:0;
}
static int meterCurrent(MeterPolicy p,double wall,double uptime){
    if(p.mode==MeterAlways)return p.wall==0 && p.uptime==0;
    double duration=meterDuration(p.mode);
    if(!duration || !__builtin_isfinite(p.wall) || !__builtin_isfinite(p.uptime) ||
       !__builtin_isfinite(wall) || !__builtin_isfinite(uptime) ||
       p.wall<=0 || p.uptime<0 || wall<p.wall || uptime<p.uptime)return 0;
    double elapsed=uptime-p.uptime, civil=wall-p.wall;
    // Fail closed on clock/reset anomalies. No externally trusted clock.
    return __builtin_fabs(civil-elapsed)<=5 && elapsed<duration && civil<duration;
}
static int meterLaunch(int current,int foreground,int explicit,int saved,int path,int valid){
    return current && foreground && explicit && saved && path && valid;
}
static int meterFreeFallback(int current,int foreground,int saved,int path,int valid,int costly){
    return current && foreground && !saved && path && valid && !costly;
}
// Defense in depth for native persisted host verification. Reject IP, local names and ambiguous labels.
static int meterHostName(const char *s){
    if(!s || !*s)return 0;
    unsigned length=0,label=0,dots=0; const char *tail=s; int letters=1;
    for(const char *p=s;*p;p++){
        unsigned c=(unsigned char)*p;
        if(++length>150)return 0;
        if(c=='.'){
            if(!label || p[-1]=='-')return 0;
            dots++;label=0;tail=p+1;letters=1;continue;
        }
        int alpha=c>='a' && c<='z';
        if(!(alpha || (c>='0' && c<='9') || (c=='-'&&label)))return 0;
        if(!alpha)letters=0;
        if(++label>63)return 0;
    }
    if(!dots || label<2 || !letters)return 0;
    const char *blocked[]={"local","internal","localhost","lan","home","arpa","onion"};
    for(unsigned i=0;i<sizeof blocked/sizeof *blocked;i++){
        const char *a=tail,*b=blocked[i];while(*a && *a==*b){a++;b++;}
        if(!*a && !*b)return 0;
    }
    return 1;
}

// The temporary system overlay can retain a previously committed idle site
// only on known free Wi-Fi. The scene itself is still inactive for all grants.
static inline int meterHoldFreeSite(int transient,int up,int paid,int wifi,int eligible){
    return transient && up && !paid && wifi && eligible;
}

// Foreground-only grants and explicit background sessions have different
// lifetimes. A route callback alone cannot unpark a viewing.
static inline int meterPathAccess(int up,int paid,int same,int prior,int session,
                                  int foregroundOnly,int inactive,int parked){
    if(!up || !paid || parked)return 0;
    if(session)return !foregroundOnly || !inactive;
    return same && prior && !inactive;
}
static inline int meterReturn(int active,int saved,int sameRevision,int sameGeneration,
                              int sameSession,double now,double captured){
    return active && saved && sameRevision && sameGeneration && sameSession &&
        __builtin_isfinite(now) && captured>=0 && now>=captured && now-captured<120;
}
static inline int meterRevoked(int wrote,int protectedData,int confirmedAbsent){
    return wrote || (protectedData && confirmedAbsent);
}
