// Reading preferences from Files must never leave arbitrary picked contents
// in the app's temporary directory or remove a provider-owned original.
#ifndef KADR_CROSS
// Mirror PreferenceFiles.sent. Sequence numbers are unique within panelSession.
static NSString *preferenceImportToken(NSUInteger sequence) {
    return [NSString stringWithFormat:@"00000000-0000-0000-%04llu-%012llu",
        sequence/1000000000000ULL,sequence%1000000000000ULL];
}
// Admission is on main. Cancel retires a read logically, but a blocked
// provider retains its slot until coordinated IO and cleanup actually end.
static NSOperationQueue *preferenceReads(void) {
    static NSOperationQueue *queue;
    static dispatch_once_t once;
    dispatch_once(&once,^{
        queue=[NSOperationQueue new];
        queue.maxConcurrentOperationCount=2;
        queue.qualityOfService=NSQualityOfServiceUtility;
    });
    return queue;
}
static BOOL preferenceReadsFull(void) {
    return preferenceReads().operationCount>=2;
}
static BOOL preferencePathUnder(NSURL *file, NSString *folder) {
    NSURL *root=[NSURL fileURLWithPath:folder].URLByResolvingSymlinksInPath;
    return file.isFileURL && archiveDescendant(root.path.UTF8String,file.URLByResolvingSymlinksInPath.path.UTF8String);
}
static NSURL *preferencePrivateFile(NSURL *file,BOOL temporary) {
    if(!file.isFileURL)return nil;
    NSFileManager *fm=NSFileManager.defaultManager;
    NSDictionary *attr=[fm attributesOfItemAtPath:file.path error:NULL];
    if(![attr[NSFileType] isEqual:NSFileTypeRegular])return nil;
    NSURL *resolved=file.URLByResolvingSymlinksInPath;
    if(!preferencePathUnder(resolved,NSHomeDirectory()))return nil;
    NSDictionary *resolvedAttr=[fm attributesOfItemAtPath:resolved.path error:NULL];
    if(![resolvedAttr[NSFileType] isEqual:NSFileTypeRegular])return nil;
    if(temporary){
        NSURL *root=[NSURL fileURLWithPath:NSTemporaryDirectory()];
        NSString *path=file.URLByStandardizingPath.path;
        // Require lexical containment as well as canonical containment. An
        // external alias to an app file is not evidence of an owned copy.
        BOOL inside=archiveDescendant(root.URLByStandardizingPath.path.UTF8String,path.UTF8String) ||
            archiveDescendant(root.URLByResolvingSymlinksInPath.path.UTF8String,path.UTF8String);
        if(!inside || !preferencePathUnder(resolved,NSTemporaryDirectory()) ||
           [attr[NSFileReferenceCount] unsignedIntegerValue]!=1 ||
           [resolvedAttr[NSFileReferenceCount] unsignedIntegerValue]!=1)return nil;
    }
    return resolved;
}
static BOOL preferenceRemoveTemporaryFile(NSURL *file,NSDictionary *before) {
    NSURL *owned=preferencePrivateFile(file,YES);
    if(!owned)return YES;
    NSFileManager *fm=NSFileManager.defaultManager;
    NSDictionary *now=[fm attributesOfItemAtPath:owned.path error:NULL];
    if(![before[NSFileSystemNumber] isEqual:now[NSFileSystemNumber]] ||
       ![before[NSFileSystemFileNumber] isEqual:now[NSFileSystemFileNumber]])return NO;
    return [fm removeItemAtURL:owned error:NULL];
}
static NSData *preferenceReadBounded(NSURL *file) {
    if(!file.isFileURL)return nil;
    NSDictionary *attr=[NSFileManager.defaultManager attributesOfItemAtPath:file.path error:NULL];
    NSUInteger length=[attr[NSFileSize] unsignedIntegerValue];
    if(![attr[NSFileType] isEqual:NSFileTypeRegular] || !length || length>4096)return nil;
    NSError *error=nil;
    NSFileHandle *handle=[NSFileHandle fileHandleForReadingFromURL:file error:&error];
    NSData *data=handle?[handle readDataUpToLength:4097 error:&error]:nil;
    [handle closeAndReturnError:NULL];
    // Require the observed size as well; a concurrent replacement/truncation
    // or increase is not a valid input.
    return !error && data.length==length && data.length<=4096?data:nil;
}
// Called off main. The picker is copy-mode: delete only private, canonical
// temporary regular files with one hard link. Never delete an original.
// Even stale callbacks and unexpected multi-selection drain owned copies.
static NSData *preferenceConsumeDocument(NSArray *urls,BOOL current) {
    __block NSData *data=nil;
    if(!current || urls.count!=1){
        for(NSURL *url in urls){
            NSURL *owned=preferencePrivateFile(url,YES);
            if(owned)[NSFileManager.defaultManager removeItemAtURL:owned error:NULL];
        }
        return nil;
    }
    NSURL *url=urls[0];
    NSURL *owned=preferencePrivateFile(url,NO);
    if(owned){
        NSDictionary *before=[NSFileManager.defaultManager attributesOfItemAtPath:owned.path error:NULL];
        data=preferenceReadBounded(owned);
        if(!preferenceRemoveTemporaryFile(url,before))data=nil;
    }else if(url.isFileURL && [url startAccessingSecurityScopedResource]){
        NSFileCoordinator *coordinator=[[NSFileCoordinator alloc] initWithFilePresenter:nil];
        NSError *error=nil;
        [coordinator coordinateReadingItemAtURL:url options:0 error:&error byAccessor:^(NSURL *file){
            data=preferenceReadBounded(file);
        }];
        [url stopAccessingSecurityScopedResource];
        if(error)data=nil;
    }
    // A scoped provider result is never a cleanup target, even if its
    // pathname resolves differently after a long coordination wait.
    return data;
}
#endif
