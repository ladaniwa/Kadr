#pragma once
#ifdef KADR_CROSS
#if __has_include(<UIKit/UIKit.h>)
#error Use the iOS SDK when available
#endif
#import "../tools/Bindings.h"
#else
#import <Foundation/Foundation.h>
#endif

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
