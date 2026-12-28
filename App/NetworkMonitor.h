// Network path changes and metered permission belong to the same main-queue session.
- (void)reportNetwork {
    if(imageSession && ![self canLoadResource:imageWiFi])[self finishResource:imageSession status:0];
    if(probeSession && ![self canLoadResource:NO])[self finishResource:probeSession status:0];
    if(releaseSession && ![self canCheck])[self finishUpdate:0];
    [self emit:@"path" value:@{@"kind":link ?: @"wait", @"limited":@(limited), @"costly":@(costly),
          @"allowed":@(online && (!costly || permission)), @"loaded":@(site != nil || screen != nil)}];
}
- (void)startNetworkMonitor {
    monitor = nw_path_monitor_create();
    nw_path_monitor_set_queue(monitor, dispatch_get_main_queue());
    nw_path_monitor_set_update_handler(monitor, ^(nw_path_t path) {
        BOOL up = nw_path_get_status(path) == nw_path_status_satisfied;
        BOOL cell = nw_path_uses_interface_type(path,nw_interface_type_cellular);
        BOOL wifi = nw_path_uses_interface_type(path,nw_interface_type_wifi);
        NSString *kind = !up ? @"off" : cell ? @"cell" : wifi ? @"wifi" : @"other";
        BOOL paid = up && (cell || nw_path_is_expensive(path));
        if (!paid || ![kind isEqualToString:self->link]) self->permission = NO;
        if(self->screen)metricsPath(&self->metrics,playbackClock(),up);
        BOOL constrained=nw_path_is_constrained(path);
        BOOL changed=up!=self->online || paid!=self->costly || constrained!=self->limited || ![kind isEqualToString:self->link];
        self->online = up;
        self->link = kind;
        self->costly = paid;
        self->limited = constrained;
        if ((paid && !self->permission) || (!up && self->waitingURL)) [self discard];
        if (self->screen && changed){self->bufferGoal=0;[self invalidatePolicy];}
        else if (self->screen) [self configurePlayer];
        [self reportNetwork];
    });
    nw_path_monitor_start(monitor);
}
