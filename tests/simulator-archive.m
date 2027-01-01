// Disposable simulator only. Test the production copy and asset path after picker access.
#define KADR_SIM_TEST 1
#import "../App/main.m"
#if !TARGET_OS_SIMULATOR
#error Simulator only
#endif
// Disposable fixture: consume actual picker-style files and prove that
// successful, malformed, oversized, stale and multi-result callbacks remove
// owned copies. Non-temporary originals and links must not be removed.
static NSString *preferenceFileIOFixture(void) {
    NSFileManager *fm=NSFileManager.defaultManager;
    NSURL *directory=[[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES]
        URLByAppendingPathComponent:[@"PreferenceFixture-" stringByAppendingString:NSUUID.UUID.UUIDString] isDirectory:YES];
    if(![fm createDirectoryAtURL:directory withIntermediateDirectories:NO attributes:nil error:NULL])return @"temporary directory setup";
    NSString *failure=nil;
    // The first failed stage is reported independently of cleanup, which
    // makes further SDK-specific filesystem errors distinguishable in CI.
#define PREF_IO_CHECK(c,label) do { if(!(c) && !failure)failure=(label); }while(0)
    NSData *valid=[@"{\"v\":1,\"preferences\":{\"language\":\"ru\",\"theme\":\"winter\",\"playerBackground\":\"oled\",\"player\":{\"step\":10,\"rate\":1,\"height\":0}}}" dataUsingEncoding:NSUTF8StringEncoding];
    NSData *invalid=[@"{" dataUsingEncoding:NSUTF8StringEncoding];
    NSData *large=[NSMutableData dataWithLength:4097];
    NSArray *payloads=@[valid,invalid,large,valid];
    NSArray *scenarios=@[@"valid",@"malformed",@"oversized",@"stale"];
    for(NSUInteger i=0;i<payloads.count;i++){
        NSURL *file=[directory URLByAppendingPathComponent:[NSString stringWithFormat:@"%lu.json",(unsigned long)i]];
        NSData *payload=payloads[i];
        PREF_IO_CHECK([payload writeToURL:file atomically:YES],[@"write " stringByAppendingString:scenarios[i]]);
        if(failure)break;
        NSData *data=preferenceConsumeDocument(@[file],i!=3);
        PREF_IO_CHECK(![fm fileExistsAtPath:file.path],[@"temporary cleanup " stringByAppendingString:scenarios[i]]);
        PREF_IO_CHECK(i<2?[data isEqual:payload]:data==nil,[@"bounded read " stringByAppendingString:scenarios[i]]);
        if(failure)break;
        if(i==0)PREF_IO_CHECK(bridgeMatches(@"preferenceDocument",[NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]),@"valid document schema");
        if(i==1)PREF_IO_CHECK(![NSJSONSerialization JSONObjectWithData:data options:0 error:NULL],@"malformed document rejected");
        if(failure)break;
    }
    NSURL *one=[directory URLByAppendingPathComponent:@"one.json"],*two=[directory URLByAppendingPathComponent:@"two.json"];
    PREF_IO_CHECK([valid writeToURL:one atomically:YES] && [invalid writeToURL:two atomically:YES],@"multiple selection setup");
    PREF_IO_CHECK(!preferenceConsumeDocument(@[one,two],YES) && ![fm fileExistsAtPath:one.path] && ![fm fileExistsAtPath:two.path],@"multiple selection cleanup");
    PREF_IO_CHECK([valid writeToURL:one atomically:YES],@"replacement setup");
    NSDictionary *prior=[fm attributesOfItemAtPath:one.path error:NULL];
    PREF_IO_CHECK([invalid writeToURL:one atomically:YES] && !preferenceRemoveTemporaryFile(one,prior) &&
        [[NSData dataWithContentsOfURL:one] isEqual:invalid],@"late cleanup preserved replacement");
    NSURL *original=KadrStoreURL([@"preference-original-" stringByAppendingString:NSUUID.UUID.UUIDString]);
    if(!original || ![valid writeToURL:original atomically:YES])PREF_IO_CHECK(NO,@"original setup");
    else{
        PREF_IO_CHECK([preferenceConsumeDocument(@[original],YES) isEqual:valid] && [fm fileExistsAtPath:original.path],@"non-temporary original preserved");
        NSURL *symbolic=[directory URLByAppendingPathComponent:@"symbolic.json"],*hard=[directory URLByAppendingPathComponent:@"hard.json"];
        if(![fm createSymbolicLinkAtURL:symbolic withDestinationURL:original error:NULL])PREF_IO_CHECK(NO,@"symbolic link setup");
        // Foundation takes the existing source first and new destination second.
        else if(![fm linkItemAtURL:original toURL:hard error:NULL])PREF_IO_CHECK(NO,@"hard link setup");
        else{
            PREF_IO_CHECK([[fm attributesOfItemAtPath:hard.path error:NULL][NSFileReferenceCount] unsignedIntegerValue]>=2,@"hard link fixture reference count");
            preferenceConsumeDocument(@[symbolic,hard],NO);
            PREF_IO_CHECK([fm attributesOfItemAtPath:symbolic.path error:NULL] &&
               [fm attributesOfItemAtPath:hard.path error:NULL] && [[NSData dataWithContentsOfURL:original] isEqual:valid],@"links and original preserved");
        }
        PREF_IO_CHECK([fm removeItemAtURL:original error:NULL],@"remove original fixture");
    }
    PREF_IO_CHECK([fm removeItemAtURL:directory error:NULL],@"remove temporary fixture directory");
#undef PREF_IO_CHECK
    return failure;
}
// Exercise actual Foundation paths and production KadrStoreRead, in this disposable
// simulator only. Temporarily preserve any startup-created fixture snapshots.
static NSString *storeReadFixture(void) {
    NSFileManager *fm=[NSFileManager defaultManager];
    NSArray<NSString*> *names=@[@"settings.json",@"library.json",@"library-copy.json",
        @"traffic.json",@"learning.json",@"updates.json",@"playback-position.json",
        @"metered-policy.json",@"archive-times.json",@"archive-labels.json",@"archive-info.json"];
    NSData *valid=[@"{\"v\":1}" dataUsingEncoding:NSUTF8StringEncoding];
    NSData *malformed=[@"{" dataUsingEncoding:NSUTF8StringEncoding];
    const unsigned char badUTF8[]={0xff,0xfe,0xff};
    NSData *bad=[NSData dataWithBytes:badUTF8 length:sizeof badUTF8];
    NSURL *target=KadrStoreURL(@"native-store-fixture-target.txt");
    if(!target || ![valid writeToURL:target atomically:YES])return @"target setup";
    // Exercise the absence helper with a lexical symlink parent in a disposable
    // sibling directory; neither the actual data folder nor its ancestors move.
    NSString *parentChildName=@"not-present.json";
    NSURL *realParent=KadrStoreURL(@"native-store-fixture-real-parent");
    NSURL *linkedParent=KadrStoreURL(@"native-store-fixture-linked-parent");
    if(!realParent || !linkedParent ||
       ![fm createDirectoryAtURL:realParent withIntermediateDirectories:NO attributes:nil error:NULL] ||
       ![fm createSymbolicLinkAtURL:linkedParent withDestinationURL:realParent error:NULL])
        return @"parent fixture setup";
    NSURL *realChild=[realParent URLByAppendingPathComponent:parentChildName];
    NSURL *linkedChild=[linkedParent URLByAppendingPathComponent:parentChildName];
    NSError *realError=nil,*linkedError=nil;
    if([fm attributesOfItemAtPath:realChild.path error:&realError] ||
       !archiveNotFound(realError) || !archiveAbsent(realChild,parentChildName,realError))
        return @"real parent confirmed absence";
    if([fm attributesOfItemAtPath:linkedChild.path error:&linkedError] ||
       !archiveNotFound(linkedError) ||
       archiveAbsent(linkedChild,parentChildName,linkedError))
        return @"symbolic link parent accepted as genuine absence";
    if(![fm removeItemAtURL:linkedParent error:NULL] || ![fm removeItemAtURL:realParent error:NULL])
        return @"remove parent fixtures";
    for(NSString *name in names){
        NSURL *url=KadrStoreURL(name);
        NSURL *backup=KadrStoreURL([@"native-store-fixture-backup-" stringByAppendingString:name]);
        BOOL original=[fm fileExistsAtPath:url.path];
#define STORE_CHECK(c,label) do { if(!(c))return [NSString stringWithFormat:@"%@ (%@)",name,@label]; }while(0)
        STORE_CHECK(url && backup && ![fm fileExistsAtPath:backup.path],"fixture path");
        if(original)STORE_CHECK([fm moveItemAtURL:url toURL:backup error:NULL],"preserve startup snapshot");
        // Actual absent file, not fabricated NSError or injected empty string.
        STORE_CHECK(![fm attributesOfItemAtPath:url.path error:NULL],"fixture absence");
        STORE_CHECK([KadrStoreRead(name) isEqual:@""],"genuine absence");
        STORE_CHECK(![fm attributesOfItemAtPath:url.path error:NULL],"absence read did not create file");
        if([name isEqual:@"metered-policy.json"]){
            KadrNetworkGuard *probe=[KadrNetworkGuard new];
            [probe load];
            STORE_CHECK(KadrStoreConfirmedAbsent(name),"policy genuinely absent");
            NSDictionary *always=@{@"revision":@(probe.revision),@"mode":@3};
            STORE_CHECK([probe change:always],"persist durable foreground mode");
            STORE_CHECK(![probe acceptsChange:always],"stale policy revision");
            for(NSArray *entry in @[
                @[@"example.org",@"",@"/"], @[@"www.mosfilm.ru",@"",@"/cinema/"],
                @[@"act.hdrezka.inc",@"",@"/filmy/"], @[@"www.kmdb.or.kr",@"",@"/eng/main"],
                @[@"www.mosfilm.ru",@"/",@"/"], @[@"rezka.fi",@"",@"/"],
                @[@"example.org",@"/my/home",@"/my/home"], @[@"www.mosfilm.ru",@"/custom/",@"/custom/"]]){
                NSString *host=entry[0], *home=[NSString stringWithFormat:@"https://%@%@",host,entry[2]];
                NSString *settings=[NSString stringWithFormat:
                    @"{\"hosts\":[\"%@\"],\"extraSites\":true,\"sources\":{\"items\":{\"%@\":{\"path\":\"%@\"}}}}",host,host,entry[1]];
                NSString *changed=[NSString stringWithFormat:
                    @"{\"hosts\":[\"%@\"],\"sources\":{\"items\":{\"%@\":{\"path\":\"/changed/\"}}}}",host,host];
                NSString *wrong=[home stringByAppendingString:@"?x=1"];
                [probe beginHost:host page:home episode:@"" costly:YES];
                [probe setInactive:YES];
                STORE_CHECK([probe idleHome:home settings:settings pending:nil] &&
                    [probe idleHome:home settings:settings pending:settings] &&
                    ![probe idleHome:home settings:settings pending:changed] &&
                    ![probe idleHome:home settings:changed pending:settings] &&
                    ![probe idleHome:home settings:settings pending:@"{}"] &&
                    ![probe idleHome:home settings:@"{\"hosts\":[]}" pending:nil] &&
                    ![probe idleHome:wrong settings:settings pending:nil] &&
                    ![probe idleHome:nil settings:settings pending:nil],"only the exact saved home may close without rejection");
                NSString *other=[home stringByAppendingString:@"other"];
                [probe observePage:other episode:nil];
                STORE_CHECK(![probe idleHome:other settings:settings pending:nil],"a nonhome cannot resume as home");
                [probe observePage:home episode:nil];[probe observeFrame:@"old"];
                STORE_CHECK(![probe idleHome:home settings:settings pending:nil],"a media frame forbids home shortcut");
                [probe end];[probe setInactive:NO];
            }
            // Corrupt per-site settings must not silently authorize either an
            // unsafe URL or the catalogue fallback while the panel is inactive.
            NSString *presetHost=@"www.mosfilm.ru", *presetHome=@"https://www.mosfilm.ru/cinema/";
            NSString *badOverride=@"{\"hosts\":[\"www.mosfilm.ru\"],\"sources\":{\"items\":{\"www.mosfilm.ru\":{\"path\":\"/%6cogin/\"}}}}";
            [probe beginHost:presetHost page:presetHome episode:nil costly:YES];
            [probe setInactive:YES];
            STORE_CHECK(![probe idleHome:presetHome settings:badOverride pending:nil],"bad override cannot fall back to a preset");
            NSString *legacy=@"{\"hosts\":[\"www.mosfilm.ru\"]}";
            STORE_CHECK([probe idleHome:presetHome settings:legacy pending:nil],"legacy settings without source metadata");
            [probe end];[probe setInactive:NO];
            NSString *sensitive=@"https://example.org/%6cogin/";
            NSString *privatePath=@"{\"hosts\":[\"example.org\"],\"sources\":{\"items\":{\"example.org\":{\"path\":\"/%6cogin/\"}}}}";
            [probe beginHost:@"example.org" page:sensitive episode:nil costly:YES];
            [probe setInactive:YES];
            STORE_CHECK(![probe idleHome:sensitive settings:privatePath pending:nil],"encoded account route is not a home");
            [probe end];[probe setInactive:NO];
            STORE_CHECK(!probe.session && !probe.permitted && [probe.status[@"canRequest"] boolValue],
                        "home return requires a fresh request");
            [probe beginHost:@"example.org" page:@"https://example.org/show" episode:@"S1E2" costly:NO];
            [probe updateOnline:YES paid:YES sameRoute:NO];
            STORE_CHECK(probe.permitted && probe.session,"active transition");
            [probe setInactive:YES];
            [probe parkGeneration:7 webSession:11];
            [probe updateOnline:YES paid:YES sameRoute:NO];
            STORE_CHECK(!probe.permitted && ![probe canReturn:7 webSession:11],"inactive paid deny");
            [probe setInactive:NO];
            STORE_CHECK(![probe canReturn:8 webSession:11] && ![probe canReturn:7 webSession:10] &&
                [probe canReturn:7 webSession:11],"foreground identity");
            NSString *beforeLock=KadrStoreRead(name);
            STORE_CHECK([probe lock] && ![probe canReturn:7 webSession:11],"locked data deny");
            [probe end];
            STORE_CHECK([probe reloadAfterUnlock] && !probe.session && !probe.permitted &&
                [probe.status[@"mode"] isEqual:@3] && [KadrStoreRead(name) isEqual:beforeLock],
                "unlock restores preference without viewing");
            NSDictionary *hour=@{@"revision":@(probe.revision),@"mode":@1};
            STORE_CHECK([probe change:hour],"timed permission");
            beforeLock=KadrStoreRead(name);
            STORE_CHECK([probe lock] && [probe reloadAfterUnlock] && probe.timed &&
                [KadrStoreRead(name) isEqual:beforeLock],"timed lock never extends or deletes consent");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove fixture policy");
            // A directory occupying the record path makes both replacement
            // and verified removal fail. Do not recursively remove its data.
            STORE_CHECK([fm createDirectoryAtURL:url withIntermediateDirectories:NO attributes:nil error:NULL],
                "inaccessible policy fixture");
            NSURL *evidence=[url URLByAppendingPathComponent:@"preserve"];
            STORE_CHECK([valid writeToURL:evidence atomically:YES],"policy evidence setup");
            NSDictionary *ask=@{@"revision":@(probe.revision),@"mode":@0};
            STORE_CHECK(![probe change:ask] && [probe.status[@"revokePending"] boolValue] &&
                !KadrStoreConfirmedAbsent(name),"write and removal failure remains pending");
            [probe load];
            STORE_CHECK(![probe retryRevocation] && ![probe canLaunchSaved:YES current:YES valid:YES] &&
                [[NSData dataWithContentsOfURL:evidence] isEqual:valid],"no grant after failed revoke");
            STORE_CHECK([probe lock] && ![probe reloadAfterUnlock],"pending blocks reload");
            NSDictionary *retry=@{@"revision":@(probe.revision),@"mode":@0};
            STORE_CHECK([probe acceptsChange:retry] && ![probe change:retry],"manual retry remains available");
            STORE_CHECK([fm removeItemAtURL:url error:NULL],"remove isolated policy directory");
            STORE_CHECK([probe lock] && [probe retryRevocation] && [probe reloadAfterUnlock] &&
                ![probe.status[@"revokePending"] boolValue] && [probe.status[@"mode"] isEqual:@0],
                "successful retry after unlock");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove policy after retry");
        }
        if([name isEqual:@"settings.json"]){
            NSUserDefaults *defaults=[NSUserDefaults standardUserDefaults];
            STORE_CHECK(![defaults objectForKey:@"preferences"],"isolated defaults");
            KadrStore *transfer=[[KadrStore alloc] initWithDelegate:nil];
            NSString *initial=@"{\"hosts\":[\"example.org\"],\"language\":\"en\"}";
            NSString *changed=@"{\"hosts\":[\"example.org\"],\"language\":\"ru\"}";
            STORE_CHECK([transfer replaceSettings:initial ifCurrent:@""] &&
                [KadrStoreRead(name) isEqual:initial],"atomic settings import into empty store");
            STORE_CHECK(![transfer replaceSettings:changed ifCurrent:@""] &&
                ![transfer replaceSettings:@"bad JSON" ifCurrent:initial] &&
                [KadrStoreRead(name) isEqual:initial],"stale or invalid import cannot replace current settings");
            STORE_CHECK([transfer replaceSettings:changed ifCurrent:initial] &&
                [KadrStoreRead(name) isEqual:changed],"atomic import commits exact new settings");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove import fixture");
            NSString *legacy=@"{\"v\":1}";
            [defaults setObject:legacy forKey:@"preferences"];
            KadrStorePreferences state;
            STORE_CHECK([KadrStoreLoadPreferences(@"{}",&state) isEqual:@"{}"] && state.ready &&
                state.existing && !state.restored,"pending settings win");
            STORE_CHECK([KadrStoreRead(name) isEqual:@""] && [[defaults stringForKey:@"preferences"] isEqual:legacy],
                "pending settings defer migration");
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:legacy] && state.ready &&
                state.existing && !state.restored,"legacy settings migrated");
            STORE_CHECK([KadrStoreRead(name) isEqual:legacy] && ![defaults objectForKey:@"preferences"],
                "legacy defaults removed after write");
            STORE_CHECK(KadrStoreRemove(name),"remove migrated settings");
            // Inject only the Keychain read result. File IO, defaults and
            // migration are real. No simulator entitlements or user keys.
            NSString *current=@"{\"hosts\":[],\"language\":\"ru\",\"extra\":\"a\\\",}\"}";
            NSString *fallback=@"{\"hosts\":[],\"language\":\"en\"}";
            KadrStoreFixtureBackup=fallback;
            [defaults setObject:current forKey:@"preferences"];
            KadrStoreFixtureLocked=YES;
            NSString *locked=KadrStoreLoadPreferences(nil,&state);
            KadrStoreFixtureLocked=NO;
            STORE_CHECK(!locked && !state.ready && !state.restored &&
                [[defaults stringForKey:@"preferences"] isEqual:current] && KadrStoreConfirmedAbsent(name),
                "locked storage blocks both fallbacks");
            for(NSString *broken in @[@"{\"hosts\":[], }", @"{\"hosts\":[\"a\",]}", @"\uFEFF{\"hosts\":[]}",
                @"", @"{", @"[]", @"null", @"{\"hosts\":1}",
                [@"x" stringByPaddingToLength:64001 withString:@"x" startingAtIndex:0]]){
                NSData *primaryBytes=[broken dataUsingEncoding:NSUTF8StringEncoding];
                STORE_CHECK([primaryBytes writeToURL:url atomically:YES],"bad settings fixture");
                STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:broken] && state.existing && !state.restored &&
                    !state.ready && state.issue==KadrSettingsConflict && [[NSData dataWithContentsOfURL:url] isEqual:primaryBytes] &&
                    [KadrStoreFixtureBackup isEqual:fallback] && [KadrStoreRead(name) isEqual:broken] && [[defaults stringForKey:@"preferences"] isEqual:current],
                    "existing bad settings retain defaults and never restore backup");
            }
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove bad settings");
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:current] && state.ready && !state.restored &&
                [KadrStoreRead(name) isEqual:current] && ![defaults objectForKey:@"preferences"],"defaults precede backup");
            [defaults setObject:fallback forKey:@"preferences"];
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:current] && !state.restored &&
                ![defaults objectForKey:@"preferences"],"valid current snapshot supersedes defaults");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove current settings");
            KadrStoreFixtureLocked=YES;
            locked=KadrStoreLoadPreferences(nil,&state);
            KadrStoreFixtureLocked=NO;
            STORE_CHECK(!locked && !state.ready && !state.restored && KadrStoreConfirmedAbsent(name),"locked backup deferred");
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:fallback] && state.ready && state.restored &&
                [KadrStoreRead(name) isEqual:fallback],"restore after unlock");
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:fallback] && !state.restored,"restore only once");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove restored backup");
            // A malformed backup must never displace an existing usable record.
            KadrStoreFixtureBackup=@"{";
            STORE_CHECK([current writeToURL:url atomically:YES encoding:NSUTF8StringEncoding error:NULL],"primary fixture");
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:current] && state.ready && !state.restored &&
                [KadrStoreRead(name) isEqual:current],"ignore malformed backup with primary");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove primary fixture");
            for(NSString *broken in @[@"\uFEFF{\"hosts\":[]}", @"{", @"null", @"[]", @"{}", @"{\"hosts\":null}",
                @"{\"hosts\":[null]}", @"{\"hosts\":[], }", @"{\"hosts\":[\"a\",]}",
                [@"x" stringByPaddingToLength:64001 withString:@"x" startingAtIndex:0]]){
                KadrStoreFixtureBackup=broken;
                STORE_CHECK(!KadrStoreLoadPreferences(nil,&state) && !state.ready && !state.restored &&
                    state.issue==KadrBackupInvalid && state.existing && KadrStoreConfirmedAbsent(name) && [KadrStoreFixtureBackup isEqual:broken],
                    "bad backup cannot create settings or report success");
            }
            KadrStoreFixtureBackup=nil;
            KadrStoreFixtureBytes=bad;
            STORE_CHECK(!KadrStoreLoadPreferences(nil,&state) && !state.ready && !state.restored &&
                state.issue==KadrBackupInvalid && KadrStoreConfirmedAbsent(name) && [KadrStoreFixtureBytes isEqual:bad],"invalid Keychain UTF8 preserved");
            KadrStoreFixtureBytes=nil;
            KadrStoreFixtureStatus=errSecInteractionNotAllowed;
            STORE_CHECK(!KadrStoreLoadPreferences(nil,&state) && !state.ready && !state.restored &&
                state.issue==KadrBackupUnavailable && KadrStoreConfirmedAbsent(name),"inaccessible Keychain is not an empty installation");
            KadrStoreFixtureStatus=0;
            KadrStoreFixtureBackup=fallback;
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:fallback] && state.ready &&
                state.restored && state.issue==KadrSettingsOK && [KadrStoreRead(name) isEqual:fallback],
                "new launch recovers after Keychain access returns");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove recovered settings");
            KadrStoreFixtureBackup=nil;
            KadrStoreFixtureStatus=errSecItemNotFound;
            STORE_CHECK(!KadrStoreLoadPreferences(nil,&state).length && state.ready && !state.restored &&
                state.issue==KadrSettingsOK && !state.existing && KadrStoreConfirmedAbsent(name),"no Keychain item permits clean launch");
            KadrStoreFixtureStatus=0;
            KadrStoreFixtureBackup=fallback;
            STORE_CHECK([malformed writeToURL:url atomically:YES],"damaged primary with usable backup");
            STORE_CHECK([KadrStoreLoadPreferences(nil,&state) isEqual:@"{"] && !state.restored &&
                [[NSData dataWithContentsOfURL:url] isEqual:malformed] && [KadrStoreFixtureBackup isEqual:fallback],
                "neither primary nor backup replaced on damage");
            STORE_CHECK(KadrStoreRemoveVerified(name),"remove damaged primary");
            KadrStoreFixtureBackup=@"";
            STORE_CHECK(!KadrStoreLoadPreferences(nil,&state).length && state.ready && !state.restored &&
                KadrStoreConfirmedAbsent(name),"empty backup creates nothing");
            KadrStoreFixtureBackup=nil;
        }
        STORE_CHECK([valid writeToURL:url atomically:YES],"valid fixture write");
        STORE_CHECK([KadrStoreRead(name) isEqual:@"{\"v\":1}"],"valid UTF8 read");
        // KadrStoreRead is a bounded UTF8 reader. Higher-level parsers reject bad JSON.
        STORE_CHECK([malformed writeToURL:url atomically:YES],"malformed fixture write");
        STORE_CHECK([KadrStoreRead(name) isEqual:@"{"],"malformed bytes unchanged");
        STORE_CHECK([[NSData dataWithContentsOfURL:url] isEqual:malformed],"malformed evidence retained");
        STORE_CHECK([bad writeToURL:url atomically:YES],"bad UTF8 fixture write");
        STORE_CHECK(KadrStoreRead(name)==nil,"bad UTF8 not missing");
        STORE_CHECK([[NSData dataWithContentsOfURL:url] isEqual:bad],"bad UTF8 evidence retained");
        BOOL archive=[name hasPrefix:@"archive-"];
        BOOL library=[name isEqual:@"library.json"] || [name isEqual:@"library-copy.json"];
        STORE_CHECK([[NSData data] writeToURL:url atomically:YES],"empty fixture write");
        STORE_CHECK([KadrStoreRead(name) isEqual:(archive || library ? @"null" : @"")],"zero-byte semantics");
        STORE_CHECK([fm fileExistsAtPath:url.path] && [NSData dataWithContentsOfURL:url].length==0,"zero-byte evidence retained");
        NSUInteger max=archive?32768:library?1000000:[name isEqual:@"updates.json"]?48000:512000;
        NSMutableData *oversize=[NSMutableData dataWithLength:max+1];
        memset(oversize.mutableBytes,'x',oversize.length);
        STORE_CHECK([oversize writeToURL:url atomically:YES],"oversized fixture write");
        STORE_CHECK(KadrStoreRead(name)==nil,"oversize not missing");
        STORE_CHECK(!KadrStoreConfirmedAbsent(name),"oversize cannot prove absence");
        if([name isEqual:@"settings.json"]){
            KadrStorePreferences blocked;
            STORE_CHECK(!KadrStoreLoadPreferences(nil,&blocked) && !blocked.ready && !blocked.restored,
                "oversize cannot trigger migration");
        }
        STORE_CHECK([[NSData dataWithContentsOfURL:url] isEqual:oversize],"oversize evidence retained");
        STORE_CHECK([fm removeItemAtURL:url error:NULL],"remove oversized fixture");
        STORE_CHECK([fm createDirectoryAtURL:url withIntermediateDirectories:NO attributes:nil error:NULL],"directory fixture");
        STORE_CHECK(KadrStoreRead(name)==nil,"directory not missing");
        STORE_CHECK([fm removeItemAtURL:url error:NULL],"remove directory fixture");
        STORE_CHECK([fm createSymbolicLinkAtURL:url withDestinationURL:target error:NULL],"symlink fixture");
        STORE_CHECK(KadrStoreRead(name)==nil,"symlink not followed");
        STORE_CHECK([[NSData dataWithContentsOfURL:target] isEqual:valid],"symlink target retained");
        STORE_CHECK([fm removeItemAtURL:url error:NULL],"remove symlink fixture");
        NSURL *absentTarget=KadrStoreURL(@"native-store-fixture-not-present.txt");
        STORE_CHECK(absentTarget && ![fm fileExistsAtPath:absentTarget.path],"dangling link target absent");
        STORE_CHECK([fm createSymbolicLinkAtURL:url withDestinationURL:absentTarget error:NULL],"dangling symlink fixture");
        STORE_CHECK(KadrStoreRead(name)==nil,"dangling symlink not fresh");
        if([name isEqual:@"settings.json"]){
            NSUserDefaults *defaults=[NSUserDefaults standardUserDefaults];
            [defaults setObject:@"{}" forKey:@"preferences"];
            KadrStorePreferences state;
            STORE_CHECK(!KadrStoreLoadPreferences(nil,&state) && !state.ready && !state.restored,
                "unsafe settings path prevents migration");
            STORE_CHECK([[defaults stringForKey:@"preferences"] isEqual:@"{}"] &&
                KadrStoreRead(name)==nil && ![fm fileExistsAtPath:absentTarget.path],"legacy evidence retained");
            [defaults removeObjectForKey:@"preferences"];
        }
        STORE_CHECK([fm removeItemAtURL:url error:NULL],"remove dangling link fixture");
        STORE_CHECK([valid writeToURL:url atomically:YES],"unreadable fixture write");
        STORE_CHECK([fm setAttributes:@{NSFilePosixPermissions:@0} ofItemAtPath:url.path error:NULL],"unreadable mode");
        STORE_CHECK([fm attributesOfItemAtPath:url.path error:NULL]!=nil,"positive stat for unreadable fixture");
        NSError *openError=nil;
        NSFileHandle *access=[NSFileHandle fileHandleForReadingFromURL:url error:&openError];
        if(access)[access closeFile];
        // The control check proves this runner actually made the existing file unreadable.
        // Never pretend a root/special runner exercised this branch.
        BOOL blocked=!access && openError!=nil;
        BOOL rejected=KadrStoreRead(name)==nil;
        STORE_CHECK([fm setAttributes:@{NSFilePosixPermissions:@0600} ofItemAtPath:url.path error:NULL],"restore file mode");
        STORE_CHECK(blocked,"runner did not enforce unreadable mode");
        STORE_CHECK(rejected,"positive stat but failed open not missing");
        STORE_CHECK([[NSData dataWithContentsOfURL:url] isEqual:valid],"unreadable evidence retained");
        STORE_CHECK([fm removeItemAtURL:url error:NULL],"remove unreadable fixture");
        if(original)STORE_CHECK([fm moveItemAtURL:backup toURL:url error:NULL],"restore startup snapshot");
#undef STORE_CHECK
    }
    if(![fm removeItemAtURL:target error:NULL])return @"remove target fixture";
    return nil;
}

@implementation Cinema (ArchiveSmoke)
+ (void)load {
    dispatch_async(dispatch_get_main_queue(), ^{
        __block int step=0;
        KadrStore *writes=[[KadrStore alloc] initWithDelegate:nil];
        NSString *snapshot=@"native-queue-fixture.txt";
        __block AVPlayerItem *item=nil;
        __block NSURL *original=nil,*copy=nil,*cancelledCopy=nil;
        __block NSString *deletedKey=nil;
        __block double paused=0;
        NSString *key=@"12345678-ABCD-ABCD-ABCD-123456789ABC";
        [NSTimer scheduledTimerWithTimeInterval:0.35 repeats:YES block:^(NSTimer *timer){
            Cinema *app=((AppDelegate*)UIApplication.sharedApplication.delegate).controller;
            if(!app || !app->ready || app->sceneInactive)return;
            void (^finish)(NSString*)=^(NSString *result){
                [timer invalidate];
                [result writeToURL:KadrStoreURL(@"archive.txt") atomically:YES encoding:NSUTF8StringEncoding error:NULL];
            };
#define VERIFY(c) do {if(!(c)){finish([NSString stringWithFormat:@"FAIL archive step %d line %d",step,__LINE__]);return;}}while(0)
            if(step==0){
                if(!app->expanded)return;
                VERIFY([KadrStoreRead(@"archive-times.json") isEqual:@""]);
                VERIFY([KadrStoreRead(@"archive-labels.json") isEqual:@""]);
                VERIFY(app->archive.movies && app->archive.movies.count==0 && app->archive.movieTimes && app->archive.movieLabels);
                step=-1;
                [app->panel evaluateJavaScript:
                    @"(()=>{if(!installation)return false;if(mode==='intro')action('intro-skip');"
                     "if(!['library','gate'].includes(mode))return false;action('movie-list');return true})()"
                    completionHandler:^(id result,NSError *error){
                        if(error){finish(@"FAIL archive opening library");return;}
                        step=[result boolValue]?-2:0;
                    }];
            }else if(step==-2){
                step=-1;
                [app->panel evaluateJavaScript:
                    @"(()=>{const b=document.querySelector('[data-do=movie-import]');"
                     "return mode==='archive' && !!b && b.offsetHeight>0 && !b.disabled && "
                     "!document.querySelector('#content [role=status]').textContent.trim()})()"
                    completionHandler:^(id result,NSError *error){
                        if(error || ![result boolValue]){finish(@"FAIL archive fresh import hidden");return;}
                        step=-3;
                    }];
            }else if(step==-3){
                NSMutableString *value=[@"A" mutableCopy];
                VERIFY([writes storeSnapshot:value file:snapshot]);
                [value setString:@"B"];
                VERIFY([writes.activeWrites[snapshot] isEqual:@"A"]);
                VERIFY([writes storeSnapshot:value file:snapshot]);
                [value setString:@"C"];
                VERIFY([[writes pending:snapshot] isEqual:@"B"]);
                step=-6;
            }else if(step==-6){
                if(writes.activeWrites.count || writes.pendingWrites.count)return;
                VERIFY([KadrStoreRead(snapshot) isEqual:@"B"]);
                VERIFY(KadrStoreRemoveVerified(snapshot));
                // The active write can finish, but the superseding one must never start.
                VERIFY([writes storeSnapshot:@"active" file:snapshot]);
                VERIFY([writes storeSnapshot:@"pending" file:snapshot]);
                VERIFY([writes.activeWrites[snapshot] isEqual:@"active"]);
                [writes beginClear];
                VERIFY(!writes.pendingWrites.count && writes.activeWrites.count==1);
                [writes deleteWhenIdle:^(BOOL files,BOOL backup){ finish(@"FAIL premature reset"); }];
                VERIFY(![writes storeSnapshot:@"blocked" file:snapshot] && ![writes pending:snapshot]);
                step=-8;
            }else if(step==-8){
                if(writes.activeWrites.count)return;
                VERIFY(!writes.pendingWrites.count && [KadrStoreRead(snapshot) isEqual:@"active"]);
                VERIFY(KadrStoreRemoveVerified(snapshot));
                [writes endClear];
                step=-7;
            }else if(step==-7){
                // Do not manipulate even disposable files while the app owns a pending write.
                if(app->snapshots.pendingWrites.count || app->snapshots.activeWrites.count)return;
                NSString *preferenceFailure=preferenceFileIOFixture();
                if(preferenceFailure){finish([@"FAIL archive preference IO: " stringByAppendingString:preferenceFailure]);return;}
                // An accidental second import must leave the first picker and
                // its snapshot intact; reset must discard the snapshot and
                // retain only a weak identity for late, cleanup-only callbacks.
                UIDocumentPickerViewController *picker=[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeJSON] asCopy:YES];
                VERIFY(picker!=nil);
                app->settingsPicker=picker;app->settingsCandidateBase=@"test snapshot";
                app->settingsCandidatePanel=app->panelSession;app->settingsCandidateFence=app->clearFence;
                [app preferencesFileCommand:@{@"action":@"import"}];
                VERIFY(app->settingsPicker==picker && [app->settingsCandidateBase isEqual:@"test snapshot"]);
                [app invalidateSettingsTransfer];
                VERIFY(!app->settingsPicker && !app->settingsCandidateBase && !app->settingsCandidatePanel &&
                    [app->retiredSettingsPickers containsObject:picker]);
                [app documentPickerWasCancelled:picker];
                VERIFY(![app->retiredSettingsPickers containsObject:picker]);
                // Freeze provider completion without blocking main. A retires,
                // B is admitted, but a third read cannot accumulate behind them.
                NSString *readA=preferenceImportToken(1),*readB=preferenceImportToken(2);
                VERIFY([preferenceImportToken(9007199254740991ULL) isEqual:@"00000000-0000-0000-9007-199254740991"]);
                VERIFY([app settingsFileIdle] && app->panelSession && !preferenceReadsFull());
                NSOperationQueue *reads=preferenceReads();
                reads.suspended=YES;
                for(NSString *ticket in @[readA,readB]){
                    app->settingsCandidateToken=ticket;app->settingsCandidateBase=@"base";
                    app->settingsCandidatePanel=app->panelSession;app->settingsCandidateFence=app->clearFence;
                    [app receivedSettingsDocument:@[]];
                    [app preferencesFileCommand:@{@"action":@"cancel",@"token":readA}];
                    if(ticket==readA)VERIFY(!app->settingsCandidateToken && !app->settingsCandidateBase);
                }
                VERIFY(preferenceReadsFull());
                [app finishSettingsRead:nil token:readA panel:app->panelSession fence:app->clearFence];
                [app finishSettingsRead:nil token:readB panel:@"old panel" fence:app->clearFence];
                [app finishSettingsRead:nil token:readB panel:app->panelSession fence:app->clearFence+1];
                VERIFY([app->settingsCandidateToken isEqual:readB] && [app->settingsCandidateBase isEqual:@"base"] &&
                    !app->settingsCandidate);
                NSData *validB=[@"{\"v\":1,\"preferences\":{\"language\":\"ru\",\"theme\":\"winter\",\"playerBackground\":\"oled\",\"player\":{\"step\":10,\"rate\":1,\"height\":0}}}" dataUsingEncoding:NSUTF8StringEncoding];
                [app finishSettingsRead:validB token:readA panel:app->panelSession fence:app->clearFence];
                VERIFY(!app->settingsCandidate);
                [app finishSettingsRead:validB token:readB panel:app->panelSession fence:app->clearFence];
                VERIFY(app->settingsCandidate && [app->settingsCandidateToken isEqual:readB]);
                [app preferencesFileCommand:@{@"action":@"cancel",@"token":readB}];
                reads.suspended=NO;
                VERIFY(!app->settingsCandidateToken && !app->settingsCandidateBase);
                NSString *storeFailure=storeReadFixture();
                if(storeFailure){finish([@"FAIL archive KadrStoreRead " stringByAppendingString:storeFailure]);return;}
                VERIFY(archiveNotFound([NSError errorWithDomain:NSCocoaErrorDomain code:4 userInfo:nil]));
                VERIFY(archiveNotFound([NSError errorWithDomain:NSCocoaErrorDomain code:260 userInfo:nil]));
                VERIFY(archiveNotFound([NSError errorWithDomain:NSPOSIXErrorDomain code:2 userInfo:nil]));
                VERIFY(!archiveNotFound([NSError errorWithDomain:NSPOSIXErrorDomain code:13 userInfo:nil]));
                VERIFY(!archiveNotFound([NSError errorWithDomain:NSCocoaErrorDomain code:257 userInfo:nil]));
                VERIFY(!archiveNotFound([NSError errorWithDomain:@"unknown" code:2 userInfo:nil]));
                for(NSString *name in @[@"archive-times.json",@"archive-labels.json"]){
                    NSURL *url=KadrStoreURL(name);
                    for(NSString *bad in @[@"",@"{"]){
                        NSData *bytes=[bad dataUsingEncoding:NSUTF8StringEncoding];
                        VERIFY([bytes writeToURL:url atomically:YES]);
                        VERIFY(!archiveAbsent(url,name,[NSError errorWithDomain:NSPOSIXErrorDomain code:2 userInfo:nil]));
                        [app->archive dropIndexes];
                        [app reportMovies:@""];
                        VERIFY(!app->archive.movieTimes || !app->archive.movieLabels);
                        VERIFY([[NSData dataWithContentsOfURL:url] isEqual:bytes]);
                        VERIFY([[NSFileManager defaultManager] removeItemAtURL:url error:NULL]);
                        [app flushPendingWrites];
                        VERIFY(app->archive.movieTimes && app->archive.movieLabels);
                    }
                }
                VERIFY([archiveName(@"Episode 08.mp4") isEqual:@"Episode 08.mp4"]);
                VERIFY(!archiveName(@"https://example.org/video").length);
                VERIFY(!archiveName(@"/private/sample.mp4").length);
                VERIFY(!archiveName(@"safe\u202Ebad").length);
                VERIFY(validatedMovieInfo(@"") && !validatedMovieInfo(@"null") &&
                       !validatedMovieInfo(@"{\"v\":2,\"info\":{}}"));
                VERIFY(!validatedArchive(@"{\"v\":1,\"positions\":{\"bad\":0}}",NO));
                VERIFY(!validatedArchive(@"{\"v\":1,\"positions\":{},\"extra\":0}",NO));
                for(NSString *bad in @[@"-1",@"true",@"1.2",@"31536000"]){
                    NSString *raw=[NSString stringWithFormat:@"{\"v\":1,\"positions\":{\"%@\":%@}}",key,bad];
                    VERIFY(!validatedArchive(raw,NO));
                }
                original=[[NSBundle mainBundle] URLForResource:@"fixture" withExtension:@"mp4"];
                // Exercise the provider-copy path at the real sandbox boundary.
                // Actual Files selection still requires a device.
                NSFileManager *fm=[NSFileManager defaultManager];
                NSURL *tempFolder=[NSURL fileURLWithPath:NSTemporaryDirectory()];
                NSURL *temp=[tempFolder URLByAppendingPathComponent:@"archive-smoke-copy.mp4"];
                NSURL *stage=[movieFolder() URLByAppendingPathComponent:@"pending.mp4"];
                VERIFY(!privateMovie(original,YES));
                VERIFY([copyMovie(original,temp,app->archive) isEqual:@""]);
                VERIFY(privateMovie(temp,NO) && privateMovie(temp,YES));
                VERIFY([stageTemporaryMovie(temp,stage,app->archive) isEqual:@""]);
                VERIFY(!movieBytes(temp) && movieBytes(stage)==movieBytes(original));
                VERIFY([fm removeItemAtURL:stage error:NULL]);
                VERIFY([copyMovie(original,temp,app->archive) isEqual:@""]);
                app->archive.cancelMovie=YES;
                VERIFY([stageTemporaryMovie(temp,stage,app->archive) isEqual:@"cancel"]);
                VERIFY(movieBytes(temp)>0 && !movieBytes(stage));
                removeTemporaryMovie(temp);
                app->archive.cancelMovie=NO;
                VERIFY(![fm fileExistsAtPath:temp.path] && movieBytes(original)>0);
                VERIFY([fm createFileAtPath:temp.path contents:[NSData data] attributes:nil]);
                VERIFY([stageTemporaryMovie(temp,stage,app->archive) isEqual:@"size"]);
                removeTemporaryMovie(temp);
                VERIFY(![fm fileExistsAtPath:temp.path]);
                NSURL *link=[tempFolder URLByAppendingPathComponent:@"archive-smoke-link.mp4"];
                VERIFY([fm createSymbolicLinkAtURL:link withDestinationURL:original error:NULL]);
                VERIFY(!privateMovie(link,YES));
                removeTemporaryMovie(link);
                VERIFY([fm attributesOfItemAtPath:link.path error:NULL] && movieBytes(original)>0);
                VERIFY([fm removeItemAtURL:link error:NULL]);
                // Cancel on the same main turn, before a queued copy can publish.
                cancelledCopy=temp;
                VERIFY([copyMovie(original,temp,app->archive) isEqual:@""]);
                [app->archive importURL:temp];
                VERIFY(app->archive.busy);
                [app archiveCommand:@{@"action":@"cancel"}];
                step=-9;
            }else if(step==-9 && !app->archive.busy){
                VERIFY(!app->archive.movies.count && movieBytes(original)>0);
                VERIFY(!movieBytes(cancelledCopy) && !movieBytes([movieFolder() URLByAppendingPathComponent:@"pending.mp4"]));
                NSURL *temp=cancelledCopy;
                // Inject an owned temporary provider copy at the picker callback.
                // AVFoundation validates the real fixture before the registry commit.
                VERIFY([[NSFileManager defaultManager] copyItemAtURL:original toURL:temp error:NULL]);
                UIDocumentPickerViewController *picker=[[UIDocumentPickerViewController alloc]
                    initForOpeningContentTypes:@[[UTType typeWithIdentifier:@"public.movie"]] asCopy:YES];
                VERIFY(picker && !app->moviePicker);
                app->moviePicker=picker;
                [app documentPicker:picker didPickDocumentsAtURLs:@[temp]];
                VERIFY(!app->moviePicker && app->archive.busy);
                [app documentPicker:picker didPickDocumentsAtURLs:@[original]];
                [app documentPickerWasCancelled:picker];
                VERIFY(app->archive.busy);
                step=-5;
            }else if(step==-5 && !app->archive.busy){
                VERIFY(app->archive.movies.count==1);
                NSString *imported=app->archive.movies.allKeys.firstObject;
                VERIFY([app->archive.movieInfo[imported][@"filename"] isEqual:@"archive-smoke-copy.mp4"]);
                VERIFY([app->archive playbackAsset:imported] && movieBytes(original)>0);
                deletedKey=imported;
                [app->archive requestMovieThumb:imported];
                [app archiveCommand:@{@"action":@"delete",@"key":imported}];
                VERIFY(!app->archive.movieThumbKey && !readMovieThumb(imported));
                VERIFY(!app->archive.movies.count && ![app->archive playbackAsset:imported]);
                copy=[movieFolder() URLByAppendingPathComponent:[key stringByAppendingString:@".mp4"]];
                VERIFY([copyMovie(original,copy,app->archive) isEqual:@""]);
                [app reportMovies:@""];
                VERIFY(app->archive.movies[key] && app->archive.movieTimes);
                [app archiveCommand:@{@"action":@"rename",@"key":key,@"title":@"Test 42"}];
                VERIFY(app->archive.movieInfo);
                app->archive.movieInfo[key]=@{@"filename":@"Episode 08.mp4",@"metadata":@"",@"checked":@NO};
                [app->archive saveMovieInfo];
                [app->archive requestMovieThumb:key];
                step=-4;
            }else if(step==-4 && !app->archive.movieThumbKey){
                VERIFY(validThumb(readMovieThumb(key)));
                VERIFY(!readMovieThumb(deletedKey) && !app->archive.movieInfo[deletedKey]);
                VERIFY([app->archive.movieInfo[key][@"filename"] isEqual:@"Episode 08.mp4"]);
                VERIFY([app->archive.movieInfo[key][@"checked"] isEqual:@YES]);
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                [app->panel evaluateJavaScript:@"if(mode==='intro')action('intro-skip');prefs.lens=true;show('archive');action('movie-play-12345678-ABCD-ABCD-ABCD-123456789ABC')" completionHandler:nil];
                step=1;
            }else if(step==1 && app->lens && CMTimeGetSeconds(app->transport.currentTime)>1.2){
                item=app->transport.currentItem;
                VERIFY(app->sourceKind==LocalImported && !app->guard.permitted && !app->guard.session);
                VERIFY([((AVURLAsset*)item.asset).URL isEqual:copy] && !app->streamRequest[@"url"]);
                [app->transport pause];
                paused=CMTimeGetSeconds(app->transport.currentTime);
                [app capturePosition];
                [app updatePath:@"wifi" online:YES costly:NO limited:NO];
                [app updatePath:@"cell" online:YES costly:YES limited:NO];
                [app updatePath:@"off" online:NO costly:NO limited:NO];
                step=2;
            }else if(step==2 && !app->snapshots.pendingWrites[@"archive-times.json"]){
                VERIFY(app->transport.currentItem==item && app->transport.rate==0 && !app->traffic.bytes);
                VERIFY(__builtin_fabs(CMTimeGetSeconds(app->transport.currentTime)-paused)<0.2);
                VERIFY([app->archive.movieTimes[key] integerValue]>=1 && [app currentPlaybackAllowed]);
                [app->panel evaluateJavaScript:@"action('return')" completionHandler:nil];
                step=3;
            }else if(step==3 && !app->transport && app->expanded && !app->snapshots.pendingWrites[@"archive-times.json"]){
                [app->archive dropIndexes];
                [app reportMovies:@""];
                VERIFY([app->archive.movieTimes[key] integerValue]>=1);
                VERIFY([app->archive.movieLabels[key][@"title"] isEqual:@"Test 42"]);
                [app->panel evaluateJavaScript:@"prefs.lens=false;action('movie-play-12345678-ABCD-ABCD-ABCD-123456789ABC')" completionHandler:nil];
                step=4;
            }else if(step==4 && app->screen && ![app startupLocked] && app->transport.rate>0){
                VERIFY(CMTimeGetSeconds(app->transport.currentTime)>=1 && !app->guard.session);
                [app->panel evaluateJavaScript:@"action('return')" completionHandler:nil];
                step=5;
            }else if(step==5 && !app->transport && app->expanded){
                [app archiveCommand:@{@"action":@"delete",@"key":key}];
                VERIFY(movieBytes(original)>0 && !movieBytes(copy) && !app->archive.movies[key]);
                VERIFY(!readMovieThumb(key) && !app->archive.movieInfo[key]);
                finish(@"PASS archive native store classification, owned copy, Lens offline pause and paths, AVKit resume, selective deletion");
            }
#undef VERIFY
        }];
    });
}
@end
