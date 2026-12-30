const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const lld = process.argv[2];
const frameworks = {
  UniformTypeIdentifiers:'_OBJC_CLASS_$_UTType',
  Security:'_SecItemAdd _SecItemUpdate _SecItemDelete _SecItemCopyMatching _kSecClass _kSecClassGenericPassword _kSecValueData _kSecReturnData _kSecAttrService _kSecAttrAccount _kSecAttrAccessible _kSecAttrAccessibleWhenUnlockedThisDeviceOnly',
  AVKit:'_OBJC_CLASS_$_AVPlayerViewController _OBJC_CLASS_$_AVPictureInPictureController',
  AVFAudio:'_OBJC_CLASS_$_AVAudioSession _AVAudioSessionCategoryPlayback _AVAudioSessionModeMoviePlayback',
  AVFoundation:'_OBJC_CLASS_$_AVPlayer _OBJC_CLASS_$_AVPlayerItem _OBJC_CLASS_$_AVURLAsset _AVURLAssetAllowsCellularAccessKey _AVURLAssetAllowsExpensiveNetworkAccessKey',
  CoreMedia:'_CMTimeGetSeconds _CMTimeMakeWithSeconds _CMClockGetTime _CMClockGetHostTimeClock',
  Foundation:'_OBJC_CLASS_$_NSPredicate _OBJC_CLASS_$_NSNull _OBJC_CLASS_$_NSLocale _OBJC_CLASS_$_NSBundle _OBJC_CLASS_$_NSDictionary _OBJC_CLASS_$_NSHTTPURLResponse _OBJC_CLASS_$_NSJSONSerialization _OBJC_CLASS_$_NSNumber _OBJC_CLASS_$_NSString _OBJC_CLASS_$_NSURL _OBJC_CLASS_$_NSMutableURLRequest _OBJC_CLASS_$_NSURLRequest _OBJC_CLASS_$_NSUserDefaults',
  CoreFoundation:'___CFConstantStringClassReference',
  UIKit:'_OBJC_CLASS_$_UIWindowScene _OBJC_CLASS_$_UIColor _OBJC_CLASS_$_UIResponder _OBJC_CLASS_$_UIScreen _OBJC_CLASS_$_UIViewController _OBJC_CLASS_$_UIWindow _OBJC_METACLASS_$_UIResponder _OBJC_METACLASS_$_UIViewController _UIApplicationMain',
  WebKit:'_OBJC_CLASS_$_WKContentRuleListStore _OBJC_CLASS_$_WKContentWorld _OBJC_CLASS_$_WKUserScript _OBJC_CLASS_$_WKWebView _OBJC_CLASS_$_WKWebViewConfiguration',
  Network:'_nw_path_get_status _nw_path_is_constrained _nw_path_is_expensive _nw_path_monitor_create _nw_path_monitor_cancel _nw_path_monitor_set_queue _nw_path_monitor_set_update_handler _nw_path_monitor_start _nw_path_uses_interface_type',
  System:'__Unwind_Resume dyld_stub_binder __NSConcreteGlobalBlock __NSConcreteStackBlock __dispatch_main_q ___stack_chk_fail ___stack_chk_guard _memcpy _memset _strcmp _strncmp _getifaddrs _freeifaddrs _bcmp _memcmp',
  objc:'___objc_personality_v0 _objc_retainAutorelease _objc_retainAutoreleaseReturnValue _objc_storeWeak _objc_initWeak _objc_destroyWeak _objc_copyWeak _objc_loadWeakRetained _OBJC_CLASS_$_NSObject _OBJC_METACLASS_$_NSObject __objc_empty_cache _objc_alloc _objc_autoreleasePoolPop _objc_autoreleasePoolPush _objc_autoreleaseReturnValue _objc_msgSend _objc_msgSendSuper2 _objc_release _objc_retainBlock _objc_retain _objc_retainAutoreleasedReturnValue _objc_storeStrong _objc_unsafeClaimAutoreleasedReturnValue'
};
frameworks.UIKit+=' _OBJC_CLASS_$_UIDocumentPickerViewController';
frameworks.Foundation+=' _OBJC_CLASS_$_NSUUID _OBJC_CLASS_$_NSFileCoordinator _NSFileType _NSFileTypeRegular _NSFileSize _NSFileSystemFreeSize _NSFileProtectionKey _NSFileProtectionCompleteUntilFirstUserAuthentication';
frameworks.AVFoundation+=' _AVURLAssetReferenceRestrictionsKey _AVMediaTypeVideo _AVMediaTypeAudio _AVMetadataIdentifierQuickTimeUserDataTrackName _AVMetadataIdentifierQuickTimeMetadataTitle';
const libs=[];
frameworks.UIKit+=' _OBJC_CLASS_$_UIPanGestureRecognizer _OBJC_CLASS_$_UILongPressGestureRecognizer _OBJC_CLASS_$_UIPinchGestureRecognizer _OBJC_CLASS_$_UIBlurEffect _OBJC_CLASS_$_UIVisualEffectView';
frameworks.AVFoundation+=' _AVLayerVideoGravityResizeAspect _AVLayerVideoGravityResizeAspectFill';
frameworks.Foundation+=' _OBJC_CLASS_$_NSNotificationCenter _OBJC_CLASS_$_NSTimer';
frameworks.CoreFoundation+=' _CFGetTypeID _CFBooleanGetTypeID';
frameworks.AVFoundation+=' _AVMediaCharacteristicDescribesVideoForAccessibility _AVMediaCharacteristicTranscribesSpokenDialogForAccessibility _AVMediaCharacteristicContainsOnlyForcedSubtitles';
frameworks.AVFoundation+=' _AVMediaCharacteristicAudible _AVMediaCharacteristicLegible _AVPlayerItemMediaSelectionDidChangeNotification';
frameworks.AVFoundation+=' _AVPlayerItemDidPlayToEndTimeNotification _AVPlayerItemTimeJumpedNotification';
frameworks.Foundation+=' _OBJC_CLASS_$_NSMutableDictionary';
frameworks.Foundation+=' _OBJC_CLASS_$_NSArray _OBJC_CLASS_$_NSMutableArray _OBJC_CLASS_$_NSDate _OBJC_CLASS_$_NSData _OBJC_CLASS_$_NSFileManager _NSURLIsExcludedFromBackupKey';
frameworks.UIKit+=' _OBJC_CLASS_$_UIImage _OBJC_CLASS_$_UITapGestureRecognizer _OBJC_CLASS_$_UIButton _OBJC_CLASS_$_UIControl _OBJC_CLASS_$_UIView';
frameworks.UIKit+=' _UIImageJPEGRepresentation';
frameworks.AVFoundation+=' _AVMetadataCommonIdentifierTitle _OBJC_CLASS_$_AVAssetImageGenerator';
frameworks.Foundation+=' _OBJC_CLASS_$_NSValue _NSFileTypeDirectory';
frameworks.Foundation+=' _OBJC_CLASS_$_NSOperationQueue _OBJC_CLASS_$_NSURLSession _OBJC_CLASS_$_NSURLSessionConfiguration _OBJC_CLASS_$_NSMutableData';
frameworks.UIKit+=' _OBJC_CLASS_$_UIApplication _OBJC_CLASS_$_UISelectionFeedbackGenerator _UIAccessibilityIsReduceTransparencyEnabled _UIAccessibilityIsReduceMotionEnabled _UIAccessibilityIsVoiceOverRunning';
frameworks.WebKit+=' _OBJC_METACLASS_$_WKWebView';
frameworks.WebKit+=' _OBJC_CLASS_$_WKWebsiteDataStore _WKWebsiteDataTypeCookies _WKWebsiteDataTypeLocalStorage';
frameworks.Foundation+=' _OBJC_CLASS_$_NSSet _OBJC_CLASS_$_NSFileHandle _NSCocoaErrorDomain';
frameworks.Foundation+=' _NSHomeDirectory _NSTemporaryDirectory _NSFileReferenceCount';
frameworks.System+=' _dispatch_async __Block_object_assign __Block_object_dispose _mach_timebase_info _mach_continuous_time';
frameworks.UIKit+=' _OBJC_METACLASS_$_UIView _OBJC_CLASS_$_UIFont _OBJC_CLASS_$_UISlider _OBJC_CLASS_$_UIWindowSceneGeometryPreferencesIOS _UIAccessibilityReduceTransparencyStatusDidChangeNotification _UIAccessibilityVoiceOverStatusDidChangeNotification _UIAccessibilityLayoutChangedNotification _UIAccessibilityPostNotification';
frameworks.AVFAudio+=' _AVAudioSessionInterruptionNotification _AVAudioSessionInterruptionTypeKey';
frameworks.AVKit+=' _OBJC_CLASS_$_AVRoutePickerView';
frameworks.AVFoundation+=' _OBJC_CLASS_$_AVPlayerLayer';
frameworks.UIKit+=' _OBJC_METACLASS_$_UIButton _OBJC_CLASS_$_UIFontMetrics _OBJC_CLASS_$_UILabel _OBJC_CLASS_$_UIScrollView _UIAccessibilityTraitButton _UIAccessibilityTraitHeader _UIAccessibilityTraitSelected';
for(const [name, symbols] of Object.entries(frameworks)){
  const path = name==='System'?'/usr/lib/libSystem.B.dylib': name==='objc'?'/usr/lib/libobjc.A.dylib':'/System/Library/Frameworks/'+name+'.framework/'+name;
  fs.writeFileSync('.build/lib'+name+'.tbd', [
   '--- !tapi-tbd','tbd-version: 4','targets: [ arm64-ios ]',"install-name: '"+path+"'",
   'exports:', '  - targets: [ arm64-ios ]','    symbols: [ '+symbols.split(' ').join(', ')+' ]','...',''
  ].join('\n'));
  libs.push('-l'+name);
}
execFileSync(lld,['-flavor','darwin','-arch','arm64','-platform_version','ios','16.0','18.0',
   '-no_adhoc_codesign','-headerpad','0x1000','-dead_strip','-x','.build/main.o','.build/KadrStore.o','.build/KadrNetworkGuard.o','.build/KadrPathMonitor.o','.build/KadrRequestClient.o','.build/KadrSiteSession.o','.build/KadrArchiveStore.o','.build/KadrPlayerSurface.o','.build/KadrPlaybackSession.o',
   '-L.build',...libs,'-o','.build/legacy-abi'],{stdio:'inherit'});
