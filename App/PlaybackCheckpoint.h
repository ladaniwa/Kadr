// Only validated bookmarks can cross the persistence boundary.
- (void)setPlaybackCheckpointEntry:(id)entry {
    if(!libraryReady || !storageReady || ![entry isKindOfClass:[NSDictionary class]])return;
    NSString *kind=entry[@"kind"], *address=entry[@"url"], *episodeID=entry[@"episode"];
    if(![kind isKindOfClass:[NSString class]] || !textValue(episodeID,48))return;
    NSURL *target=textValue(address,2048)?[NSURL URLWithString:address]:nil;
    if(!allowed(target,target.host) || target.query)return;
    if([kind isEqualToString:@"video"]){
        if(![address isEqualToString:streamRequest[@"url"]])return;
    }else if(![kind isEqualToString:@"site"] || ![target.host isEqualToString:streamRequest[@"siteHost"]] || ![address isEqual:streamRequest[@"pageURL"]])return;
    checkpointEntry=@{@"kind":kind,@"url":address,@"episode":episodeID};
    checkpointPosition=-1;
}
- (NSString*)playbackCheckpoint {
    NSString *snapshot=[snapshots pending:@"playback-position.json"] ?: KadrStoreRead(@"playback-position.json");
    return snapshot.length<=4096?snapshot:nil;
}
- (void)reportPlaybackCheckpoint {
    NSString *snapshot=[self playbackCheckpoint];
    if(snapshot.length)[self emit:@"playbackPosition" value:snapshot];
}
- (void)clearPlaybackCheckpoint {
    acknowledgedCheckpoint=nil;
    [self storeSnapshot:@"" file:@"playback-position.json"];
}
- (void)savePlaybackCheckpoint:(double)position duration:(double)duration {
    if(!libraryReady || !storageReady || acknowledgedCheckpoint || !checkpointEntry || duration<=0 || duration<position)return;
    if(position==0 ? checkpointPosition==0 : __builtin_fabs(checkpointPosition-position)<5)return;
    NSMutableDictionary *snapshot=[NSMutableDictionary dictionaryWithDictionary:checkpointEntry];
    snapshot[@"pos"]=@(position);
    snapshot[@"duration"]=@(duration);
    snapshot[@"time"]=@([self milliseconds]);
    NSData *data=[NSJSONSerialization dataWithJSONObject:snapshot options:0 error:0];
    if(!data)return;
    acknowledgedCheckpoint=nil;
    NSString *snapshotJSON=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if(snapshotJSON && [self storeSnapshot:snapshotJSON file:@"playback-position.json"])checkpointPosition=position;
}
