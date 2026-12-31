#import "KadrStore.h"
#ifndef KADR_CROSS
#import <UIKit/UIKit.h>
#import <Security/Security.h>
#endif

#ifdef KADR_STORE_TEST
#define STORE_PRIVATE
#else
#define STORE_PRIVATE static
#endif

// The directory exclusion survives atomic replacement of the settings file.
NSURL *KadrStoreURL(NSString *name) {
    NSFileManager *fm=[NSFileManager defaultManager];
    NSURL *support=[fm URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask
                     appropriateForURL:nil create:YES error:0];
    if (!support) return nil;
    NSURL *folder=[support URLByAppendingPathComponent:@"KadrLocal"];
    if (![fm createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:0] ||
        ![folder setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:0]) return nil;
    return [folder URLByAppendingPathComponent:name];
}
// Confirm absence for every local store before opening it. FileHandle can
// flatten a missing-file error. An open failure after a positive stat is never fresh.
STORE_PRIVATE BOOL archiveNotFound(NSError *error) {
    return ([error.domain isEqualToString:NSCocoaErrorDomain] &&
            (error.code==NSFileReadNoSuchFileError || error.code==4 /* NSFileNoSuchFileError */)) ||
           ([error.domain isEqualToString:@"NSPOSIXErrorDomain"] && error.code==2 /* ENOENT */);
}
static BOOL storeParentDirectory(NSFileManager *fm,NSURL *file) {
    NSError *error=nil;
    NSDictionary *attrs=[fm attributesOfItemAtPath:file.URLByDeletingLastPathComponent.path error:&error];
    return attrs && !error && [attrs[NSFileType] isEqual:NSFileTypeDirectory];
}
STORE_PRIVATE BOOL archiveAbsent(NSURL *file,NSString *name,NSError *first) {
    if(![UIApplication sharedApplication].protectedDataAvailable || !archiveNotFound(first))return NO;
    NSFileManager *fm=[NSFileManager defaultManager];
    // Directory enumeration alone can follow a symlink.
    if(!storeParentDirectory(fm,file))return NO;
    NSError *error=nil;
    NSArray *entries=[fm contentsOfDirectoryAtPath:file.URLByDeletingLastPathComponent.path error:&error];
    if(!entries || error)return NO;
    for(NSUInteger i=0;i<entries.count;i++)
        if([[entries[i] lowercaseString] isEqualToString:name.lowercaseString])return NO;
    error=nil;
    BOOL missing=![fm attributesOfItemAtPath:file.path error:&error] && archiveNotFound(error);
    return missing && storeParentDirectory(fm,file) &&
           [UIApplication sharedApplication].protectedDataAvailable;
}
static BOOL utf8BOM(NSData *data) {
    const unsigned char *p=data.bytes;
    return data.length>=3 && p[0]==0xef && p[1]==0xbb && p[2]==0xbf;
}
static NSString *readRecord(NSString *name, NSURL *file, BOOL *absent) {
    if(absent)*absent=NO;
    // An inaccessible protected file is not an empty store.
    if(![UIApplication sharedApplication].protectedDataAvailable)return nil;
    if(!file)return nil;
    NSFileManager *fm=[NSFileManager defaultManager];
    if(!storeParentDirectory(fm,file))return nil;
    NSError *error=nil;
    NSDictionary *attrs=[fm attributesOfItemAtPath:file.path error:&error];
    if(!attrs){
        if(!archiveAbsent(file,name,error))return nil;
        if(absent)*absent=YES;
        return @"";
    }
    if(error || ![attrs[NSFileType] isEqual:NSFileTypeRegular] ||
       ![UIApplication sharedApplication].protectedDataAvailable)return nil;
    error=nil;
    NSFileHandle *handle=[NSFileHandle fileHandleForReadingFromURL:file error:&error];
    // A directory entry was found; disappearance, denial or any other open
    // failure cannot be turned into a fresh installation.
    if(!handle || error){[handle closeAndReturnError:NULL];return nil;}
    BOOL archive=[name isEqual:@"archive-times.json"] || [name isEqual:@"archive-labels.json"] || [name isEqual:@"archive-info.json"];
    NSUInteger limit=archive?32768:[name isEqualToString:@"updates.json"]?48000:(([name isEqualToString:@"library.json"] || [name isEqualToString:@"library-copy.json"])?1000000:512000);
    // At most three UTF-8 bytes per UTF-16 unit, plus one byte to detect overflow.
    NSUInteger ceiling=3*limit+1;
    NSMutableData *bytes=[NSMutableData new];
    BOOL readFailed=NO;
    while(bytes.length<ceiling){
        if(![UIApplication sharedApplication].protectedDataAvailable){readFailed=YES;break;}
        error=nil;
        NSData *chunk=[handle readDataUpToLength:ceiling-bytes.length error:&error];
        if(error || !chunk){readFailed=YES;break;}
        if(!chunk.length)break; // A successful EOF is an empty NSData.
        [bytes appendData:chunk];
    }
    [handle closeAndReturnError:NULL];
    if(readFailed || error || bytes.length>=ceiling ||
       !storeParentDirectory(fm,file) ||
       ![UIApplication sharedApplication].protectedDataAvailable)return nil;
    NSString *raw=[[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
    // Some Foundation versions consume a leading BOM. Keep it visible to
    // the same strict JSON check used before retiring legacy defaults.
    if(raw && [name isEqual:@"settings.json"] && utf8BOM(bytes) &&
       (!raw.length || [raw characterAtIndex:0]!=0xfeff))
        raw=[NSString stringWithFormat:@"\uFEFF%@",raw];
    // An existing zero-byte library is damaged, not a fresh installation.
    if((archive || limit==1000000) && raw && !raw.length)return @"null";
    return raw.length>limit?nil:raw;
}
static BOOL persist(NSURL *file, NSString *json) {
    if (!file || ![json isKindOfClass:[NSString class]] || json.length>1000000) return NO;
    return [[json dataUsingEncoding:NSUTF8StringEncoding] writeToURL:file
            options:NSDataWritingAtomic|NSDataWritingFileProtectionComplete error:0];
}
// Optional device-only backup of Kadr preferences. WebKit sessions remain in WebKit.
static NSDictionary *backupKey(void) {
    return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
             (__bridge id)kSecAttrService:[NSBundle mainBundle].bundleIdentifier,
             (__bridge id)kSecAttrAccount:@"kadr.settings.v1"};
}
static BOOL writeBackup(NSString *json) {
    NSDictionary *key=backupKey();
    if (!json) {
        int code=SecItemDelete((__bridge CFDictionaryRef)key);
        return code==0 || code==errSecItemNotFound;
    }
    if(![json isKindOfClass:[NSString class]] || json.length>64000)return NO;
    NSDictionary *values=@{(__bridge id)kSecValueData:[json dataUsingEncoding:NSUTF8StringEncoding],
        (__bridge id)kSecAttrAccessible:(__bridge id)kSecAttrAccessibleWhenUnlockedThisDeviceOnly};
    int code=SecItemUpdate((__bridge CFDictionaryRef)key,(__bridge CFDictionaryRef)values);
    if (code==errSecItemNotFound) {
        NSMutableDictionary *add=[NSMutableDictionary dictionaryWithDictionary:key];
        [add addEntriesFromDictionary:values];
        code=SecItemAdd((__bridge CFDictionaryRef)add,0);
    }
    return code==0;
}
#ifdef KADR_STORE_TEST
NSString *KadrStoreFixtureBackup;
NSData *KadrStoreFixtureBytes;
NSNumber *KadrStoreLastBackupReadStatus;
int KadrStoreFixtureStatus;
BOOL KadrStoreFixtureLocked;
#endif
// Empty means no backup. A nil result is never evidence of absence.
static NSString *decodeBackup(int status,NSData *data,KadrStorePreferences *state) {
    if(status==errSecItemNotFound)return @"";
    if(status){state->issue=KadrBackupUnavailable;return nil;}
    if(![data isKindOfClass:[NSData class]] || data.length>3*64000 || utf8BOM(data))return nil;
    if(!data.length)return @"";
    NSString *raw=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    return raw.length?raw:nil;
}
static NSString *readBackup(KadrStorePreferences *state) {
#ifdef KADR_STORE_TEST
    if(KadrStoreFixtureStatus || KadrStoreFixtureBytes || KadrStoreFixtureBackup)
        return decodeBackup(KadrStoreFixtureStatus,KadrStoreFixtureBytes ?:
            [KadrStoreFixtureBackup dataUsingEncoding:NSUTF8StringEncoding],state);
#endif
    NSMutableDictionary *q=[NSMutableDictionary dictionaryWithDictionary:backupKey()];
    [q setObject:@YES forKey:(__bridge id)kSecReturnData];
    CFTypeRef value=0;
    int status=SecItemCopyMatching((__bridge CFDictionaryRef)q,&value);
#ifdef KADR_STORE_TEST
    KadrStoreLastBackupReadStatus=@(status);
#endif
    return decodeBackup(status,(__bridge_transfer NSData*)value,state);
}

// Background work uses only captured strings and local Foundation objects.
BOOL KadrStoreRemove(NSString *name) {
    NSURL *file=KadrStoreURL(name);
    NSFileManager *manager=[NSFileManager defaultManager];
    return file && (![manager fileExistsAtPath:file.path] || [manager removeItemAtURL:file error:0]);
}
BOOL KadrStoreWriteSnapshot(NSString *name, NSString *data) {
    if([name isEqualToString:@"keychain"])return writeBackup(data.length?data:nil);
    if(([name isEqualToString:@"playback-position.json"] || [name isEqualToString:@"learning.json"]) && !data.length)return KadrStoreRemove(name);
    if(!persist(KadrStoreURL(name),data))return NO;
    if([name isEqualToString:@"library.json"])return persist(KadrStoreURL(@"library-copy.json"),data);
    if([name isEqualToString:@"settings.json"])
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
    return YES;
}

NSString *KadrStoreRead(NSString *name) {
    if(![UIApplication sharedApplication].protectedDataAvailable)return nil;
    return readRecord(name,KadrStoreURL(name),NULL);
}
BOOL KadrStoreConfirmedAbsent(NSString *name) {
    if(![UIApplication sharedApplication].protectedDataAvailable)return NO;
    BOOL absent=NO;
    readRecord(name,KadrStoreURL(name),&absent);
    return absent;
}
BOOL KadrStoreRemoveVerified(NSString *name) {
    if(![UIApplication sharedApplication].protectedDataAvailable)return NO;
    NSURL *file=KadrStoreURL(name);
    NSFileManager *fm=[NSFileManager defaultManager];
    if(!file || !storeParentDirectory(fm,file))return NO;
    NSError *error=nil;
    NSDictionary *attrs=[fm attributesOfItemAtPath:file.path error:&error];
    if(!attrs)return archiveAbsent(file,name,error);
    if(error || ![attrs[NSFileType] isEqual:NSFileTypeRegular] ||
       ![UIApplication sharedApplication].protectedDataAvailable)return NO;
    [fm removeItemAtURL:file error:NULL];
    return KadrStoreConfirmedAbsent(name);
}
BOOL KadrStoreClearBackup(void) {
    return writeBackup(nil);
}

// Reading UTF-8 alone does not establish that a newer snapshot supersedes
// legacy defaults. Match the envelope accepted by Preferences.parseSettings.
// Never merge defaults into an existing record or fall through to Keychain.
static BOOL settingsEnvelope(NSString *raw,BOOL restoring) {
    if(!raw.length || raw.length>64000)return NO;
    id root=[NSJSONSerialization JSONObjectWithData:[raw dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL];
    if(![root isKindOfClass:[NSDictionary class]])return NO;
    NSArray *hosts=root[@"hosts"];
    if(![hosts isKindOfClass:[NSArray class]] || hosts.count>15)return NO;
    if(restoring)for(NSUInteger i=0;i<hosts.count;i++)
        if(![hosts[i] isKindOfClass:[NSString class]] || ![hosts[i] length])return NO;
    // Foundation can accept trailing commas that the panel's JSON.parse
    // rejects. Ignore punctuation inside strings (including escaped quotes).
    BOOL quoted=NO,comma=NO;
    for(NSUInteger i=0;i<raw.length;i++){
        unsigned c=[raw characterAtIndex:i];
        if(quoted){
            if(c=='\\')i++;
            else if(c=='"')quoted=NO;
            continue;
        }
        if(c==' ' || c=='\t' || c=='\n' || c=='\r')continue;
        if(c==0xfeff || (comma && (c=='}' || c==']')))return NO;
        quoted=c=='"';comma=c==',';
    }
    return YES;
}
NSString *KadrStoreLoadPreferences(NSString *pending, KadrStorePreferences *state) {
    NSUserDefaults *defaults=[NSUserDefaults standardUserDefaults];
    NSString *legacy=[defaults stringForKey:@"preferences"];
    BOOL absent=NO;
    NSURL *file=[UIApplication sharedApplication].protectedDataAvailable ? KadrStoreURL(@"settings.json") : nil;
#ifdef KADR_STORE_TEST
    if(KadrStoreFixtureLocked)file=nil;
#endif
    NSString *saved=pending ?: readRecord(@"settings.json",file,&absent);
    // Only a confirmed absence permits migration or keychain restoration.
    // An existing empty settings file still counts as existing.
    state->issue=KadrSettingsOK;
    state->existing=!absent || legacy!=nil;
    state->restored=NO;
    state->ready=file && saved!=nil;
    if(!state->ready || pending)return saved;
    if(absent){
        saved=legacy ?: readBackup(state);
        if(!legacy){
            if(!saved || (saved.length && !settingsEnvelope(saved,YES))){
                // Do not create settings from a read error or damaged backup.
                // Block both snapshot channels until a fresh load or explicit clear.
                if(state->issue==KadrSettingsOK)state->issue=KadrBackupInvalid;
                state->ready=NO;
                state->existing=YES;
                return nil;
            }
            if(saved.length){
                state->ready=KadrStoreConfirmedAbsent(@"settings.json") && persist(file,saved);
                state->restored=state->ready;
                if(!state->ready)return nil;
            }
        }
    }
    if(legacy && !absent && !settingsEnvelope(saved,NO)){
        // Neither copy can safely supersede the other. Block subsequent
        // automatic saves too, while leaving unrelated stores writable.
        state->ready=NO;state->issue=KadrSettingsConflict;
        return saved;
    }
    if(legacy && (!absent || persist(file,legacy)))
        [defaults removeObjectForKey:@"preferences"];
    return saved;
}

#include "SessionState.h"
@implementation KadrStore {
    __weak id<KadrStoreDelegate> delegate;
    NSOperationQueue *writer;
    NSMutableDictionary *pendingWrites,*activeWrites;
    BOOL clearing,deleting;
}
- (instancetype)initWithDelegate:(id<KadrStoreDelegate>)owner {
    if((self=[super init]))delegate=owner;
    return self;
}
- (NSString*)pending:(NSString*)name { return pendingWrites[name]; }
#ifdef KADR_STORE_TEST
- (NSDictionary*)pendingWrites { return pendingWrites; }
- (NSDictionary*)activeWrites { return activeWrites; }
#endif
- (NSOperationQueue*)snapshotWriter {
    if(!writer){
        writer=[NSOperationQueue new];
        writer.maxConcurrentOperationCount=1;
    }
    return writer;
}
// Main queue only. Keep the newest snapshot until its own write succeeds.
- (void)drainSnapshot:(NSString*)name {
    NSString *data=pendingWrites[name];
    if(clearing || !data || activeWrites[name] || ![UIApplication sharedApplication].protectedDataAvailable)return;
    if(!activeWrites)activeWrites=[NSMutableDictionary new];
    activeWrites[name]=data;
    [[self snapshotWriter] addOperationWithBlock:^{
        BOOL saved=KadrStoreWriteSnapshot(name,data);
        dispatch_async(dispatch_get_main_queue(),^{
            [self->activeWrites removeObjectForKey:name];
            BOOL latest=[data isEqualToString:self->pendingWrites[name]];
            switch(kadrWriteResult(self->clearing,latest,saved)){
                case WriteDiscard: [self->delegate finishClearWhenIdle];return;
                case WriteNext: [self drainSnapshot:name];return;
                case WriteComplete:
                    [self->pendingWrites removeObjectForKey:name];
                    [self->delegate consumeAcknowledgedPosition];
                    break;
                case WriteRetryLater:
                    if(![UIApplication sharedApplication].protectedDataAvailable)return;
                    if(![name isEqualToString:@"keychain"])[self->delegate emit:@"storageError" value:nil];
                    break;
            }
            if([name isEqualToString:@"keychain"])[self->delegate emit:@"backupResult" value:@(saved)];
        });
    }];
}
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name {
    if(clearing || !data)return NO;
    if(!pendingWrites)pendingWrites=[NSMutableDictionary new];
    pendingWrites[name]=[data copy];
    [self drainSnapshot:name];
    return YES;
}
#ifndef KADR_CROSS
- (BOOL)replaceSettings:(NSString*)data ifCurrent:(NSString*)expected {
    if(clearing || pendingWrites[@"settings.json"] || activeWrites[@"settings.json"] ||
       ![UIApplication sharedApplication].protectedDataAvailable ||
       ![KadrStoreRead(@"settings.json") isEqualToString:expected] ||
       !settingsEnvelope(data,NO))return NO;
    return KadrStoreWriteSnapshot(@"settings.json",data);
}
#endif
- (void)flush {
    if(clearing || ![UIApplication sharedApplication].protectedDataAvailable)return;
    NSArray *stores=@[@"settings.json",@"library.json",@"traffic.json",@"learning.json",@"updates.json",@"archive-times.json",@"archive-labels.json",@"archive-info.json",@"keychain",@"playback-position.json"];
    for(NSUInteger i=0;i<stores.count;i++)[self drainSnapshot:stores[i]];
}
- (void)beginClear {
    clearing=YES;
    [pendingWrites removeAllObjects];
}
- (void)endClear { deleting=NO;clearing=NO; }
- (void)deleteWhenIdle:(void (^)(BOOL,BOOL))done {
    if(!clearing || activeWrites.count || deleting)return;
    deleting=YES;
    [[self snapshotWriter] addOperationWithBlock:^{
        NSArray *files=@[@"settings.json",@"library.json",@"library-copy.json",@"traffic.json",@"learning.json",@"updates.json",@"playback-position.json",@"archive-times.json",@"archive-labels.json",@"archive-info.json",@"metered-policy.json",@"ArchiveThumbs-v1",@"Archive-v1"];
        BOOL removed=YES;
        for(NSUInteger i=0;i<files.count;i++)if(!KadrStoreRemove(files[i]))removed=NO;
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
        BOOL backupRemoved=KadrStoreClearBackup();
        dispatch_async(dispatch_get_main_queue(),^{
            done(removed,backupRemoved);
        });
    }];
}
@end
