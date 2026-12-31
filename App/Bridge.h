// Bridge.def and BridgeSchema.h are generated from Bridge.json.
typedef enum {
    KadrUnknown,
#define KADR_COMMAND(name, scope) KadrOp_##name,
#include "Bridge.def"
#undef KADR_COMMAND
} KadrCommand;

#include "SessionState.h"

static KadrCommand panelCommand(NSString *op, KadrPhase phase) {
#define KADR_COMMAND(name, scope) if (kadrAccepts(Scope##scope,phase) && [op isEqualToString:@#name]) return KadrOp_##name;
#include "Bridge.def"
#undef KADR_COMMAND
    return KadrUnknown;
}
#import "BridgeSchema.h"
// The schema and compiled patterns are immutable after first use on main.
static NSDictionary *bridgeSchema(void) {
    static NSDictionary *schema;
    if(!schema)schema=[NSJSONSerialization JSONObjectWithData:[kadrSchemaJSON dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    return schema;
}
// Legacy Windows ABI diagnostic build does not expose new UIKit file-sharing APIs.
static NSArray *bridgeCapabilities(void) {
    NSArray *caps=bridgeSchema()[@"capabilities"];
#ifdef KADR_CROSS
    NSMutableArray *out=[NSMutableArray new];
    for(NSUInteger i=0;i<caps.count;i++)
        if(![caps[i] isEqual:@"diagnosticExport"] && ![caps[i] isEqual:@"preferencesFile"])[out addObject:caps[i]];
    return out;
#else
    return caps;
#endif
}
static BOOL bridgeBoolean(id value) {
    return numberValue(value) && CFGetTypeID((__bridge CFTypeRef)value)==CFBooleanGetTypeID();
}
static BOOL bridgeMatches(id rule,id value) {
    if(!rule || !value)return NO;
    if([rule isKindOfClass:[NSString class]]){
        if([rule isEqual:@"bool"])return bridgeBoolean(value);
        if([rule isEqual:@"null"])return value==[NSNull null];
        return bridgeMatches(bridgeSchema()[@"types"][rule],value);
    }
    if([rule isKindOfClass:[NSArray class]]){
        NSArray *r=rule;
        NSString *kind=r[0];
        if([kind isEqual:@"one"] || [kind isEqual:@"enum"]){
            for(NSUInteger i=1;i<r.count;i++){
                if([kind isEqual:@"one"]?bridgeMatches(r[i],value):
                   (bridgeBoolean(r[i])==bridgeBoolean(value) && [r[i] isEqual:value]))return YES;
            }
            return NO;
        }
        if([kind isEqual:@"match"]){
            if(!textValue(value,[r[1] unsignedIntegerValue]))return NO;
            static NSMutableDictionary *patterns;
            if(!patterns)patterns=[NSMutableDictionary new];
            NSPredicate *predicate=patterns[r[2]];
            if(!predicate){
                predicate=[NSPredicate predicateWithFormat:@"SELF MATCHES %@",r[2]];
                patterns[r[2]]=predicate;
            }
            return [predicate evaluateWithObject:value];
        }
        double lo=[r[1] doubleValue],hi=[r[2] doubleValue];
        if([kind isEqual:@"str"])return textValue(value,(NSUInteger)hi) && [value length]>=lo;
        if([kind isEqual:@"list"]){
            NSArray *items=value;
            if(![items isKindOfClass:[NSArray class]] || items.count<lo || items.count>hi)return NO;
            for(NSUInteger i=0;i<items.count;i++)if(!bridgeMatches(r[3],items[i]))return NO;
            return YES;
        }
        if(!numberValue(value) || bridgeBoolean(value))return NO;
        double x=[value doubleValue];
        return x>=lo && x<=hi && ([kind isEqual:@"num"] || ([kind isEqual:@"int"] && (double)(NSInteger)x==x));
    }
    if(![rule isKindOfClass:[NSDictionary class]] || ![value isKindOfClass:[NSDictionary class]])return NO;
    NSDictionary *spec=rule,*row=value;
    if(row.count>spec.count)return NO;
    NSArray *keys=spec.allKeys;
    NSUInteger count=0;
    for(NSUInteger i=0;i<keys.count;i++){
        NSString *field=keys[i];
        BOOL optional=[field hasPrefix:@"?"];
        NSString *key=optional?[field substringFromIndex:1]:field;
        if(optional && !row[key])continue;
        if(!bridgeMatches(spec[field],row[key]))return NO;
        count++;
    }
    return count==row.count;
}
// Keep the exact document inside WebKit. A hidden identity is never a shortened URL.
static id bridgeDocument(NSURL *url,NSString *host) {
    if(!allowed(url,host))return nil;
    NSString *raw=url.absoluteString;
    if(!bridgeMatches(@"https",raw) || !bridgeMatches(@"https",raw.lowercaseString))
        return @{@"resumable":@NO};
    NSArray *pairs=[url.query.lowercaseString componentsSeparatedByString:@"&"];
    for(NSUInteger i=0;i<pairs.count;i++){
        NSString *key=[pairs[i] componentsSeparatedByString:@"="][0];
        if([key containsString:@"%"] || [key isEqual:@"sig"] || [key hasSuffix:@"signature"])
            return @{@"resumable":@NO};
    }
    return raw;
}
static NSString *bridgeReason(NSInteger code) {
    switch(code){
        case -1001:return @"timeout";
        case -1003:return @"dns";
        case -1009:return @"offline";
        case -1200:return @"tls";
        default:return @"other";
    }
}
// IDs are monotonically issued per panel. Never reinterpret a missing target as global.
static BOOL bridgeStage(BOOL handshake,NSNumber *seq,BOOL negotiated,BOOL ready,BOOL clearing) {
    return handshake?(!negotiated && mediaNumber(seq,1)):(negotiated && ready && !clearing);
}
static BOOL bridgeOwns(NSDictionary *value,NSInteger player,NSInteger session,NSUInteger document,
                       NSUInteger generation,NSDictionary *request,NSDictionary *handoff) {
    if(value[@"resumeToken"]){
        if(!player || !mediaNumber(value[@"id"],[value[@"previousID"] integerValue]+1))return NO;
        if(mediaNumber(value[@"previousID"],player))return mediaNumber(value[@"resumeToken"],generation) &&
            mediaNumber(handoff[@"id"],player) && [value[@"resumeToken"] isEqual:handoff[@"token"]];
        // A route flap can park the accepted successor again. Its immutable
        // originating request, not the new route generation, owns cancellation.
        return mediaNumber(value[@"id"],player) && generation>[value[@"resumeToken"] unsignedIntegerValue] &&
            mediaNumber(request[@"id"],player) &&
            [value[@"resumeToken"] isEqual:request[@"resumeToken"]] &&
            [value[@"previousID"] isEqual:request[@"previousID"]] &&
            [value[@"pathEpoch"] isEqual:request[@"pathEpoch"]];
    }
    if(value[@"closeViewing"])return !player && session>0 && mediaNumber(value[@"webSession"],session);
    if(value[@"id"])return player>0 && mediaNumber(value[@"id"],player);
    return !player && session>0 && mediaNumber(value[@"webSession"],session) &&
        mediaNumber(value[@"documentID"],document);
}
static BOOL bridgeValid(NSString *direction,NSString *name,id value,NSArray *caps) {
    if(!textValue(name,24))return NO;
    NSDictionary *rule=bridgeSchema()[direction][name];
    if(!rule || ![caps containsObject:rule[@"cap"]] || !bridgeMatches(rule[@"value"],value))return NO;
    if(![value isKindOfClass:[NSDictionary class]])return YES;
    NSDictionary *v=value;
    if(rule[@"also"] && ![caps containsObject:rule[@"also"]])return NO;
    NSDictionary *conditional=rule[@"ifPresent"];
    NSArray *fields=conditional.allKeys;
    for(NSUInteger i=0;i<fields.count;i++)
        if(v[fields[i]] && ![caps containsObject:conditional[fields[i]]])return NO;
    if(v[@"capabilities"] && ![caps isEqual:v[@"capabilities"]])return NO;
    if(v[@"host"] && v[@"url"] && !allowed([NSURL URLWithString:v[@"url"]],v[@"host"]))return NO;
    if([name isEqual:@"hello"] && ((!![caps containsObject:@"updates"]!=(v[@"releaseSuffix"]!=nil)) ||
       (!![caps containsObject:@"localMedia"]!=(v[@"formats"]!=nil))))return NO;
    NSArray *formats=v[@"formats"];
    if(formats.count==2 && [formats[0] isEqual:formats[1]])return NO;
    NSArray *choices=v[@"choices"];
    for(NSUInteger i=0;i<choices.count;i++)
        if(!allowed([NSURL URLWithString:choices[i][@"url"]],v[@"host"]))return NO;
    if([v[@"action"] isEqual:@"restore"] && [v[@"time"] doubleValue]>=[v[@"duration"] doubleValue])return NO;
    NSArray *rows=v[@"rows"];
    for(NSUInteger i=0;i<rows.count;i++)
        for(NSUInteger j=0;j<i;j++)if([rows[i][@"key"] isEqual:rows[j][@"key"]])return NO;
    return YES;
}
static BOOL bridgeSource(WKWebView *panel,WKWebView *sender,BOOL mainFrame,NSString *handler,NSString *page) {
    return panel && sender==panel && mainFrame && [handler isEqual:@"controls"] && [page isEqual:@"about:blank"];
}
static BOOL bridgePacket(NSDictionary *packet,NSString *field,NSString *session,NSUInteger last,NSUInteger fence,NSArray *caps) {
    if(![packet isKindOfClass:[NSDictionary class]] || !packet[field] || !packet[@"value"])return NO;
    NSMutableDictionary *header=[NSMutableDictionary dictionaryWithDictionary:packet];
    [header removeObjectForKey:field];[header removeObjectForKey:@"value"];
    BOOL site=[field isEqual:@"type"] && [bridgeSchema()[@"bindings"][@"site"] containsObject:packet[field]];
    if(site!=(header[@"webSession"]!=nil) || site!=(header[@"documentID"]!=nil))return NO;
    return bridgeMatches(bridgeSchema()[@"envelope"],header) &&
        [header[@"panel"] isEqual:session] && [header[@"seq"] unsignedIntegerValue]>last &&
        mediaNumber(header[@"fence"],fence) &&
        bridgeValid([field isEqual:@"op"]?@"commands":@"events",packet[field],packet[@"value"],caps);
}

// Consume an authenticated wire sequence before evaluating ownership. A stale
// intent rejected by the panel never enters this function or spends a number.
static BOOL bridgeIngress(NSDictionary *packet,NSString *session,NSUInteger *last,NSUInteger fence,NSArray *caps,
                          BOOL negotiated,BOOL ready,BOOL clearing) {
    if(!bridgePacket(packet,@"op",session,*last,fence,caps) ||
       !bridgeStage([packet[@"op"] isEqual:@"ready"],packet[@"seq"],negotiated,ready,clearing))return NO;
    *last=[packet[@"seq"] unsignedIntegerValue];
    return YES;
}
