#pragma once
// Only local file metadata may supply a free-form label. Exclude URLs,
// filesystem paths, credential-like tokens and invisible/bidi controls.
static NSString *safeLocalTrackTitle(NSString *title) {
    if(!textValue(title,96) || !title.length)return nil;
    unsigned run=0;
    BOOL letter=NO;
    for(NSUInteger i=0;i<title.length;i++){
        unsigned c=[title characterAtIndex:i];
        BOOL asciiLetter=(c>='A'&&c<='Z')||(c>='a'&&c<='z');
        BOOL digit=c>='0'&&c<='9';
        if(asciiLetter || digit){if(++run>=24)return nil;}
        else run=0;
        // Explicitly allow common Latin/Cyrillic, Greek and East Asian text.
        BOOL text=asciiLetter || digit || (c>=0x00c0&&c<=0x02af) ||
            (c>=0x0370&&c<=0x052f) || (c>=0x3040&&c<=0x30ff) ||
            (c>=0x3400&&c<=0x9fff) || (c>=0xac00&&c<=0xd7af);
        if(text){if(!digit)letter=YES;continue;}
        if(c=='.' && i>0 && i+1<title.length){
            unsigned before=[title characterAtIndex:i-1],after=[title characterAtIndex:i+1];
            if(before>='0' && before<='9' && after>='0' && after<='9')continue;
        }
        if(c!=' ' && c!='-' && c!='(' && c!=')' && c!='+' && c!=',' && c!='&' && c!='\'')return nil;
    }
    if(!letter)return nil;
    NSString *lower=title.lowercaseString;
    NSArray *markers=@[@"http", @"www", @"token", @"password", @"bearer", @"secret", @"apikey", @"api key",
                        @"cookie", @"credential", @"sessionid", @"authorization"];
    for(NSUInteger i=0;i<markers.count;i++)if([lower containsString:markers[i]])return nil;
    return title;
}
static NSString *meaningfulTrackTitle(NSString *title,NSString *language) {
    title=safeLocalTrackTitle(title);
    if(!title || (language.length && [title caseInsensitiveCompare:language]==NSOrderedSame))return nil;
    NSString *lower=title.lowercaseString;
    NSArray *generic=@[@"soundhandler",@"audiohandler",@"subtitlehandler",@"subtitle handler",@"captionhandler",@"caption handler",@"text handler",@"audio handler",@"sound handler",@"video handler",@"audio",@"sound",@"track",@"subtitles"];
    for(NSUInteger i=0;i<generic.count;i++)if([lower isEqualToString:generic[i]])return nil;
    return title;
}
