// Reuse compiled WebKit lists across launches. Each key is derived from the
// exact bundled JSON, so changing one list leaves the other cache valid.
static void loadRules(NSString *name, NSString *digestKey, void (^done)(WKContentRuleList *)) {
    NSString *digest=[[NSBundle mainBundle] objectForInfoDictionaryKey:digestKey];
    WKContentRuleListStore *store=[WKContentRuleListStore defaultStore];
    if (!textValue(digest,64) || digest.length!=64 || !store) { done(nil); return; }
    NSString *key=[NSString stringWithFormat:@"Kadr-%@-%@",name,digest];
    [store lookUpContentRuleListForIdentifier:key completionHandler:^(WKContentRuleList *cached,NSError *error){
        if (cached) { done(cached); return; }
        NSString *json=resource(name,@"json");
        if (!json.length) { done(nil); return; }
        [store compileContentRuleListForIdentifier:key encodedContentRuleList:json
            completionHandler:^(WKContentRuleList *list,NSError *failure){ done(list); }];
    }];
}
