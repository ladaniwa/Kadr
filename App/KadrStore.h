#pragma once
#ifndef KADR_CROSS
#import <Foundation/Foundation.h>
#endif

// Main queue only. The store serializes snapshot and reset operations.
@protocol KadrStoreDelegate
- (void)consumeAcknowledgedPosition;
- (void)finishClearWhenIdle;
- (void)emit:(NSString*)event value:(id)value;
@end
@interface KadrStore : NSObject
- (instancetype)initWithDelegate:(id<KadrStoreDelegate>)owner;
- (BOOL)storeSnapshot:(NSString*)data file:(NSString*)name;
- (NSString*)pending:(NSString*)name;
- (void)flush;
#ifndef KADR_CROSS
// Atomically replace only an unchanged idle settings snapshot.
- (BOOL)replaceSettings:(NSString*)data ifCurrent:(NSString*)expected;
#endif
- (void)beginClear;
- (void)deleteWhenIdle:(void (^)(BOOL removed, BOOL backupRemoved))done;
- (void)endClear;
#ifdef KADR_STORE_TEST
@property(nonatomic,readonly) NSDictionary *pendingWrites,*activeWrites;
#endif
@end

// Names are trusted application-local leaf names. Reads run on the main
// queue because they consult protectedDataAvailable. The caller serializes
// snapshot writes and deletion. Only immutable values cross queues.
NSURL *KadrStoreURL(NSString *name);
// nil means unavailable or unsafe. Confirmed absence returns @"". Existing
// empty library and archive records use the legacy @"null" damage marker.
NSString *KadrStoreRead(NSString *name);
BOOL KadrStoreWriteSnapshot(NSString *name, NSString *data);
// Main queue only. A failed stat or an empty existing file is not proof.
BOOL KadrStoreConfirmedAbsent(NSString *name);
BOOL KadrStoreRemoveVerified(NSString *name);
BOOL KadrStoreRemove(NSString *name);
BOOL KadrStoreClearBackup(void);

typedef enum {
    KadrSettingsOK=0, KadrBackupUnavailable=1, KadrBackupInvalid=2, KadrSettingsConflict=3
} KadrSettingsIssue;
typedef struct { BOOL ready, restored, existing; KadrSettingsIssue issue; } KadrStorePreferences;
// Pending edits win over disk, legacy defaults and optional device backup.
NSString *KadrStoreLoadPreferences(NSString *pending, KadrStorePreferences *state);

#ifdef KADR_STORE_TEST
extern NSString *KadrStoreFixtureBackup;
extern NSData *KadrStoreFixtureBytes;
extern NSNumber *KadrStoreLastBackupReadStatus; // nil until the live query runs
extern int KadrStoreFixtureStatus;
extern BOOL KadrStoreFixtureLocked;
BOOL archiveNotFound(NSError *error);
BOOL archiveAbsent(NSURL *file, NSString *name, NSError *first);
#endif
