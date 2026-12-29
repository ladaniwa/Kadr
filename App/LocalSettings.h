// The directory exclusion survives atomic replacement of the settings file.
static NSURL *localURL(NSString *name) {
    NSFileManager *fm=[NSFileManager defaultManager];
    NSURL *support=[fm URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask
                     appropriateForURL:nil create:YES error:0];
    if (!support) return nil;
    NSURL *folder=[support URLByAppendingPathComponent:@"KadrLocal"];
    if (![fm createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:0] ||
        ![folder setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:0]) return nil;
    return [folder URLByAppendingPathComponent:name];
}
static NSURL *settingsURL(void) {
    return localURL(@"settings.json");
}
// Only the two optional archive stores use this preflight. FileHandle can
// flatten a missing-file error. An open failure after a positive stat is never fresh.
static BOOL archiveNotFound(NSError *error) {
    return ([error.domain isEqualToString:NSCocoaErrorDomain] &&
            (error.code==NSFileReadNoSuchFileError || error.code==4 /* NSFileNoSuchFileError */)) ||
           ([error.domain isEqualToString:@"NSPOSIXErrorDomain"] && error.code==2 /* ENOENT */);
}
static BOOL archiveAbsent(NSURL *file,NSString *name,NSError *first) {
    if(![UIApplication sharedApplication].protectedDataAvailable || !archiveNotFound(first))return NO;
    NSFileManager *fm=[NSFileManager defaultManager];
    NSError *error=nil;
    NSArray *entries=[fm contentsOfDirectoryAtPath:file.URLByDeletingLastPathComponent.path error:&error];
    if(!entries || error)return NO;
    for(NSUInteger i=0;i<entries.count;i++)
        if([[entries[i] lowercaseString] isEqualToString:name])return NO;
    return ![fm attributesOfItemAtPath:file.path error:&error] && archiveNotFound(error) &&
           [UIApplication sharedApplication].protectedDataAvailable;
}
static NSString *readStore(NSString *name) {
    NSURL *file=localURL(name);
    if(!file)return nil;
    NSError *error=nil;
    BOOL archive=[name isEqual:@"archive-times.json"] || [name isEqual:@"archive-labels.json"] || [name isEqual:@"archive-info.json"];
    if(archive){
        if(![UIApplication sharedApplication].protectedDataAvailable)return nil;
        NSDictionary *attrs=[[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:&error];
        if(!attrs)return archiveAbsent(file,name,error)?@"":nil;
        if(error || ![attrs[NSFileType] isEqual:NSFileTypeRegular])return nil;
    }
    NSFileHandle *handle=[NSFileHandle fileHandleForReadingFromURL:file error:&error];
    if(archive && !handle)return nil;
    if(!handle)return [error.domain isEqualToString:NSCocoaErrorDomain] && error.code==NSFileReadNoSuchFileError?@"":nil;
    NSUInteger limit=archive?32768:[name isEqualToString:@"updates.json"]?48000:(([name isEqualToString:@"library.json"] || [name isEqualToString:@"library-copy.json"])?1000000:512000);
    // At most three UTF-8 bytes per UTF-16 unit, plus one byte to detect overflow.
    NSUInteger ceiling=3*limit+1;
    NSMutableData *bytes=[NSMutableData new];
    while(bytes.length<ceiling){
        NSData *chunk=[handle readDataUpToLength:ceiling-bytes.length error:&error];
        if(error || !chunk.length)break;
        [bytes appendData:chunk];
    }
    [handle closeAndReturnError:NULL];
    if(error || bytes.length>=ceiling)return nil;
    NSString *raw=[[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
    // An existing zero-byte library is damaged, not a fresh installation.
    if((archive || limit==1000000) && raw && !raw.length)return @"null";
    return raw.length>limit?nil:raw;
}
static BOOL persist(NSURL *file, NSString *json) {
    if (!file || ![json isKindOfClass:[NSString class]] || json.length>1000000) return NO;
    return [[json dataUsingEncoding:NSUTF8StringEncoding] writeToURL:file
            options:NSDataWritingAtomic|NSDataWritingFileProtectionComplete error:0];
}
static BOOL textValue(id v, NSUInteger max) {
    return [v isKindOfClass:[NSString class]] && [v length]<=max;
}
static BOOL numberValue(id v) {
    return [v isKindOfClass:[NSNumber class]];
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
    if(!textValue(json,64000))return NO;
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
static NSString *readBackup(void) {
    NSMutableDictionary *q=[NSMutableDictionary dictionaryWithDictionary:backupKey()];
    [q setObject:@YES forKey:(__bridge id)kSecReturnData];
    CFTypeRef value=0;
    if(SecItemCopyMatching((__bridge CFDictionaryRef)q,&value)!=0 || !value)return nil;
    NSData *data=(__bridge_transfer NSData*)value;
    return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
}

// Background work uses only captured strings and local Foundation objects.
static BOOL removeStore(NSString *name) {
    NSURL *file=localURL(name);
    NSFileManager *manager=[NSFileManager defaultManager];
    return file && (![manager fileExistsAtPath:file.path] || [manager removeItemAtURL:file error:0]);
}
static BOOL writeSnapshot(NSString *name, NSString *data) {
    if([name isEqualToString:@"keychain"])return writeBackup(data.length?data:nil);
    if(([name isEqualToString:@"playback-position.json"] || [name isEqualToString:@"learning.json"]) && !data.length)return removeStore(name);
    if(!persist(localURL(name),data))return NO;
    if([name isEqualToString:@"library.json"])return persist(localURL(@"library-copy.json"),data);
    if([name isEqualToString:@"settings.json"])
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"preferences"];
    return YES;
}
