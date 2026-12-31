// Reading preferences from Files must never leave arbitrary picked contents
// in the app's temporary directory or remove a provider-owned original.
#ifndef KADR_CROSS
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
static BOOL preferenceRemoveTemporaryFile(NSURL *file) {
    NSURL *owned=preferencePrivateFile(file,YES);
    return !owned || [NSFileManager.defaultManager removeItemAtURL:owned error:NULL];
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
    if(current && urls.count==1){
        NSURL *url=urls[0];
        NSURL *owned=preferencePrivateFile(url,NO);
        if(owned){
            data=preferenceReadBounded(owned);
        }else if(url.isFileURL && [url startAccessingSecurityScopedResource]){
            NSFileCoordinator *coordinator=[[NSFileCoordinator alloc] initWithFilePresenter:nil];
            NSError *error=nil;
            [coordinator coordinateReadingItemAtURL:url options:0 error:&error byAccessor:^(NSURL *file){
                data=preferenceReadBounded(file);
            }];
            [url stopAccessingSecurityScopedResource];
            if(error)data=nil;
        }
    }
    for(NSURL *url in urls)
        if(!preferenceRemoveTemporaryFile(url))data=nil;
    return data;
}
#endif
