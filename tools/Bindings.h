#if __has_include(<UIKit/UIKit.h>)
#error Use the iOS SDK when available
#endif
#if !defined(KADR_CROSS) || !defined(__arm64__) || !defined(__ENVIRONMENT_IPHONE_OS_VERSION_MIN_REQUIRED__)
#error These fallback declarations require an explicit arm64 iOS cross-build
#endif
// Minimal declarations used only by the cross-build. Apple builds use the SDK.
typedef _Bool BOOL;
typedef long NSInteger;
typedef NSInteger UIStatusBarStyle;
// Mirror the SDK type name so ambiguous uses also fail in the cross-build.
typedef struct wide wide;
typedef unsigned long NSUInteger;
typedef struct CGPoint { double x,y; } CGPoint;
typedef struct CGSize { double width,height; } CGSize;
typedef struct CGRect { CGPoint origin; CGSize size; } CGRect;
typedef struct UIEdgeInsets { double top,left,bottom,right; } UIEdgeInsets;
#define nil ((id)0)
#define YES ((_Bool)1)
#define NO ((_Bool)0)
#define NSUTF8StringEncoding 4
#define WKNavigationActionPolicyAllow 1
#define WKNavigationActionPolicyCancel 0
#define WKNavigationResponsePolicyAllow 1
#define WKNavigationResponsePolicyCancel 0
#define WKUserScriptInjectionTimeAtDocumentStart 0
typedef long WKNavigationActionPolicy,WKNavigationResponsePolicy;
@class NSString, NSData, NSURL, NSError, NSDictionary, NSArray, WKWebView;
__attribute__((objc_root_class)) @interface NSObject {
    // Direct subclasses use constant ivar offsets. Reserve the arm64 object header.
    Class isa;
}
+ (instancetype)alloc;
+ (instancetype)new;
- (instancetype)init;
+ (Class)class;
- (BOOL)isKindOfClass:(Class)c;
@end
@interface NSString:NSObject
- (instancetype)copy;
+ (instancetype)stringWithFormat:(NSString*)s,...;
+ (instancetype)stringWithContentsOfFile:(NSString*)f encoding:(NSUInteger)e error:(NSError**)error;
- (instancetype)initWithData:(NSData*)d encoding:(NSUInteger)e;
- (BOOL)isEqualToString:(NSString*)s;
- (BOOL)hasSuffix:(NSString*)s;
@property(readonly) NSString *lowercaseString;
@property(readonly) NSUInteger length;
@end
@interface NSNumber:NSObject
@property(readonly) NSUInteger unsignedIntegerValue;
+ (instancetype)numberWithInt:(int)i;
+ (instancetype)numberWithBool:(BOOL)b;
+ (instancetype)numberWithInteger:(NSInteger)i;
+ (instancetype)numberWithLong:(long)i;
+ (instancetype)numberWithDouble:(double)d;
- (BOOL)boolValue;
- (NSInteger)integerValue;
@end
@class NSArray;
@interface NSDictionary:NSObject
@property(readonly) NSArray *allKeys;
@property(readonly) NSUInteger count;
+ (instancetype)dictionaryWithObjects:(const id[])v forKeys:(const id[])k count:(NSUInteger)n;
- (id)objectForKeyedSubscript:(id)key;
@end
@interface NSBundle:NSObject
+ (instancetype)mainBundle;
- (id)objectForInfoDictionaryKey:(NSString*)key;
- (NSString*)pathForResource:(NSString*)name ofType:(NSString*)ext;
@end
@interface NSJSONSerialization:NSObject
+ (id)JSONObjectWithData:(NSData*)data options:(NSUInteger)options error:(NSError**)error;
+ (BOOL)isValidJSONObject:(id)obj;
+ (NSData*)dataWithJSONObject:(id)o options:(NSUInteger)opt error:(NSError**)e;
@end
@interface NSUserDefaults:NSObject
+ (instancetype)standardUserDefaults;
- (NSString*)stringForKey:(NSString*)key;
- (void)setObject:(id)value forKey:(NSString*)key;
@end
@interface NSURL:NSObject
+ (instancetype)URLWithString:(NSString*)s;
@property(readonly) NSString *scheme,*host,*user,*password,*query,*absoluteString;
@property(readonly) NSNumber *port;
@end
@interface NSURLRequest:NSObject
+ (instancetype)requestWithURL:(NSURL*)url;
@property(readonly) NSURL *URL;
@end
@interface NSURLResponse:NSObject
@property(readonly) NSURL *URL;
@end
@interface NSHTTPURLResponse:NSURLResponse
@property(readonly) NSInteger statusCode;
@end
extern NSString *const NSCocoaErrorDomain;
#define NSFileReadNoSuchFileError 260
@interface NSFileHandle:NSObject
+ (instancetype)fileHandleForReadingFromURL:(NSURL*)url error:(NSError**)error;
- (NSData*)readDataUpToLength:(NSUInteger)length error:(NSError**)error;
- (BOOL)closeAndReturnError:(NSError**)error;
@end
@interface NSError:NSObject
@property(readonly) NSString *domain;
@property(readonly) NSInteger code;
@property(readonly) NSString *localizedDescription;
@end
@interface UIColor:NSObject
+ (instancetype)colorWithRed:(double)r green:(double)g blue:(double)b alpha:(double)a;
@end
@interface UIScreen:NSObject
+ (instancetype)mainScreen;
@property(readonly) CGRect bounds;
@end
@interface UIView:NSObject
@property(readonly) UIView *superview;
- (instancetype)initWithFrame:(CGRect)frame;
@property CGRect frame;
@property(readonly) CGRect bounds;
@property(readonly) UIEdgeInsets safeAreaInsets;
@property(strong) UIColor *backgroundColor;
@property(getter=isOpaque) BOOL opaque;
- (void)addSubview:(UIView*)v;
- (void)insertSubview:(UIView*)v belowSubview:(UIView*)other;
- (void)removeFromSuperview;
- (void)setNeedsLayout;
@end
@interface UIViewController:NSObject
@property(strong) UIView *view;
- (void)viewDidLoad;
- (void)didReceiveMemoryWarning;
- (void)viewDidLayoutSubviews;
@end
@class UISceneSession, UISceneConnectionOptions;
@interface UIScene:NSObject @end
@interface UIWindowScene:UIScene @end
@protocol UIWindowSceneDelegate @end
@interface UIWindow:UIView
- (instancetype)initWithWindowScene:(UIWindowScene*)scene;
@property(strong) UIViewController *rootViewController;
- (void)makeKeyAndVisible;
@end
@interface UIResponder:NSObject @end
@interface UIApplication:UIResponder
@property(nonatomic,assign) id delegate;
@property(readonly,getter=isProtectedDataAvailable) BOOL protectedDataAvailable;
@end
@protocol UIApplicationDelegate @end
extern int UIApplicationMain(int,char**,NSString*,NSString*);
@protocol WKNavigationDelegate @end
@protocol WKScriptMessageHandler @end
@protocol WKScriptMessageHandlerWithReply @end
@interface WKContentWorld:NSObject
+ (instancetype)defaultClientWorld;
@end
@interface WKUserScript:NSObject
- (instancetype)initWithSource:(NSString*)s injectionTime:(NSInteger)t forMainFrameOnly:(BOOL)m inContentWorld:(WKContentWorld*)w;
@end
@interface WKContentRuleList:NSObject
@property(readonly) NSString *identifier;
@end
@interface WKContentRuleListStore:NSObject
+ (instancetype)defaultStore;
- (void)getAvailableContentRuleListIdentifiers:(void(^)(NSArray*))cb;
- (void)removeContentRuleListForIdentifier:(NSString*)key completionHandler:(void(^)(NSError*))cb;
- (void)lookUpContentRuleListForIdentifier:(NSString*)i completionHandler:(void(^)(WKContentRuleList*,NSError*))cb;
- (void)compileContentRuleListForIdentifier:(NSString*)i encodedContentRuleList:(NSString*)rules completionHandler:(void(^)(WKContentRuleList*,NSError*))cb;
@end
@interface WKUserContentController:NSObject
- (void)removeScriptMessageHandlerForName:(NSString*)name contentWorld:(WKContentWorld*)world;
- (void)addScriptMessageHandler:(id)h name:(NSString*)n;
- (void)addScriptMessageHandlerWithReply:(id)h contentWorld:(WKContentWorld*)w name:(NSString*)n;
- (void)addUserScript:(WKUserScript*)script;
- (void)addContentRuleList:(WKContentRuleList*)rules;
@end
@interface WKWebViewConfiguration:NSObject
@property BOOL allowsInlineMediaPlayback;
@property(strong) WKUserContentController *userContentController;
@end
@class WKFrameInfo;
@interface WKWebView:UIView
@property(readonly) WKWebViewConfiguration *configuration;
- (instancetype)initWithFrame:(CGRect)f configuration:(WKWebViewConfiguration*)c;
@property(weak) id navigationDelegate;
@property BOOL allowsBackForwardNavigationGestures;
@property(readonly) NSURL *URL;
@property(readonly) BOOL canGoBack;
- (id)loadRequest:(NSURLRequest*)r;
- (id)loadHTMLString:(NSString*)html baseURL:(NSURL*)url;
- (id)goBack;
- (id)reload;
- (void)stopLoading;
- (void)setAllMediaPlaybackSuspended:(BOOL)suspended completionHandler:(void(^)(void))handler;
- (void)pauseAllMediaPlaybackWithCompletionHandler:(void(^)(void))cb;
- (void)evaluateJavaScript:(NSString*)s inFrame:(WKFrameInfo*)frame inContentWorld:(WKContentWorld*)world completionHandler:(void(^)(id,NSError*))cb;
- (void)evaluateJavaScript:(NSString*)s completionHandler:(void(^)(id,NSError*))cb;
@end
@interface WKFrameInfo:NSObject
@property(readonly,getter=isMainFrame) BOOL mainFrame;
@end
@interface WKScriptMessage:NSObject
@property(readonly) NSString *name;
@property(readonly) WKWebView *webView;
@property(readonly) WKFrameInfo *frameInfo;
@property(readonly) id body;
@end
@interface WKNavigation:NSObject @end
@interface WKNavigationAction:NSObject
@property(readonly) WKFrameInfo *targetFrame;
@property(readonly) NSURLRequest *request;
@property(readonly) NSInteger navigationType;
@end
@interface WKNavigationResponse:NSObject
@property(readonly,getter=isForMainFrame) BOOL forMainFrame;
@property(readonly) NSURLResponse *response;
@end
typedef id nw_path_monitor_t,nw_path_t;
#define nw_path_status_satisfied 1
#define nw_interface_type_wifi 1
#define nw_interface_type_cellular 2
extern char _dispatch_main_q;
#define dispatch_get_main_queue() (&_dispatch_main_q)
extern nw_path_monitor_t nw_path_monitor_create(void) __attribute__((ns_returns_retained));
extern void nw_path_monitor_set_queue(nw_path_monitor_t,void*);
extern void nw_path_monitor_set_update_handler(nw_path_monitor_t,void(^)(nw_path_t));
extern void nw_path_monitor_cancel(nw_path_monitor_t);
extern void nw_path_monitor_start(nw_path_monitor_t);
extern int nw_path_get_status(nw_path_t);
extern BOOL nw_path_uses_interface_type(nw_path_t,int);
extern BOOL nw_path_is_expensive(nw_path_t);
extern BOOL nw_path_is_constrained(nw_path_t);
// Use Darwin libc declarations from the pinned Zig distribution.
#include <ifaddrs.h>
#include <net/if.h>
#include <string.h>
@interface NSNumber (PacketCounters)
+ (instancetype)numberWithUnsignedInt:(unsigned int)value;
- (double)doubleValue;
@end
typedef struct { long long value; int timescale; unsigned int flags; long long epoch; } CMTime;
typedef struct { CMTime start, duration; } CMTimeRange;
extern const void *CMClockGetHostTimeClock(void);
extern CMTime CMClockGetTime(const void *clock);
extern double CMTimeGetSeconds(CMTime);
extern CMTime CMTimeMakeWithSeconds(double,int);
@interface NSValue:NSObject
+ (instancetype)valueWithCMTime:(CMTime)time;
@property(readonly) CMTimeRange CMTimeRangeValue;
@end
@interface NSArray<__covariant ObjectType>:NSObject
@property(readonly) NSUInteger count;
- (id)objectAtIndexedSubscript:(NSUInteger)index;
@end
@interface UIViewController (Containment)
- (void)addChildViewController:(UIViewController*)child;
- (void)didMoveToParentViewController:(UIViewController*)parent;
- (void)willMoveToParentViewController:(UIViewController*)parent;
- (void)removeFromParentViewController;
@end
extern NSString *const AVURLAssetAllowsCellularAccessKey;
extern NSString *const AVURLAssetAllowsExpensiveNetworkAccessKey;
@interface AVURLAsset:NSObject
+ (instancetype)URLAssetWithURL:(NSURL*)url options:(NSDictionary*)options;
@end
@interface AVPlayerItemAccessLogEvent:NSObject
@property(readonly) long long numberOfBytesTransferred;
@property(readonly) double observedBitrate,indicatedBitrate;
@property(readonly) NSInteger numberOfStalls;
@end
@interface AVPlayerItemAccessLog:NSObject
@property(readonly) NSArray *events;
@end
@interface AVPlayerItem:NSObject
+ (instancetype)playerItemWithAsset:(AVURLAsset*)asset;
@property double preferredForwardBufferDuration, preferredPeakBitRate;
@property(readonly) NSInteger status;
@property(readonly) NSError *error;
@property(readonly) CMTime duration;
@property(readonly) CGSize presentationSize;
@property(readonly) NSArray *loadedTimeRanges;
- (AVPlayerItemAccessLog*)accessLog;
@end
@interface AVPlayer:NSObject
- (id)addPeriodicTimeObserverForInterval:(CMTime)interval queue:(id)queue usingBlock:(void(^)(CMTime))block;
- (void)removeTimeObserver:(id)observer;
+ (instancetype)playerWithPlayerItem:(AVPlayerItem*)item;
@property(readonly) AVPlayerItem *currentItem;
@property(readonly) NSInteger timeControlStatus;
@property(readonly) CMTime currentTime;
- (void)play;
- (void)pause;
- (void)seekToTime:(CMTime)time;
- (void)seekToTime:(CMTime)time completionHandler:(void(^)(BOOL))handler;
- (void)seekToTime:(CMTime)time toleranceBefore:(CMTime)before toleranceAfter:(CMTime)after completionHandler:(void(^)(BOOL))handler;
- (void)replaceCurrentItemWithPlayerItem:(AVPlayerItem*)item;
@end
@interface AVPlayerViewController:UIViewController
@property(readonly,getter=isReadyForDisplay) BOOL readyForDisplay;
@property(strong) AVPlayer *player;
@property BOOL showsPlaybackControls;
@property BOOL allowsPictureInPicturePlayback;
@property BOOL canStartPictureInPictureAutomaticallyFromInline;
@property(weak) id delegate;
@end
@protocol AVPlayerViewControllerDelegate @end
@interface AVPictureInPictureController:NSObject
+ (BOOL)isPictureInPictureSupported;
@end
extern NSString *const AVAudioSessionCategoryPlayback;
extern NSString *const AVAudioSessionModeMoviePlayback;
@interface AVAudioSession:NSObject
+ (instancetype)sharedInstance;
- (BOOL)setCategory:(NSString*)c mode:(NSString*)mode options:(NSUInteger)options error:(NSError**)err;
- (BOOL)setActive:(BOOL)active withOptions:(NSUInteger)options error:(NSError**)err;
@end
@interface AVPlayerItem (Video)
@property CGSize preferredMaximumResolution, preferredMaximumResolutionForExpensiveNetworks;
@end
@interface AVAssetVariantVideoAttributes:NSObject
@property(readonly) CGSize presentationSize;
@end
@interface AVAssetVariant:NSObject
@property(readonly) AVAssetVariantVideoAttributes *videoAttributes;
@end
@interface AVURLAsset (Variants)
@property(readonly) NSArray *variants;
- (void)loadValuesAsynchronouslyForKeys:(NSArray*)keys completionHandler:(void(^)(void))handler;
- (NSInteger)statusOfValueForKey:(NSString*)key error:(NSError**)err;
@end
extern void dispatch_async(void*,void(^)(void));
@interface NSArray (Literals)
+ (instancetype)arrayWithObjects:(const id[])objects count:(NSUInteger)count;
@end
@interface NSMutableArray:NSArray
- (void)removeObjectAtIndex:(NSUInteger)index;
- (void)addObject:(id)object;
@end
typedef struct CGAffineTransform { double a,b,c,d,tx,ty; } CGAffineTransform;
@interface UIView (Layout)
@property CGAffineTransform transform;
@property CGPoint center;
@property(getter=isHidden) BOOL hidden;
@property(copy) NSString *accessibilityLabel;
@property(copy) NSString *accessibilityIdentifier;
- (void)setBounds:(CGRect)r;
- (void)bringSubviewToFront:(UIView*)v;
@end
@interface UIViewController (Appearance)
- (void)setNeedsStatusBarAppearanceUpdate;
- (void)setNeedsUpdateOfHomeIndicatorAutoHidden;
@end
@interface UIControl:UIView @end
@interface UIButton:UIControl
+ (instancetype)buttonWithType:(NSInteger)type;
- (void)setTitle:(NSString*)title forState:(NSUInteger)s;
- (void)setTitleColor:(UIColor*)c forState:(NSUInteger)s;
- (void)addTarget:(id)target action:(SEL)action forControlEvents:(NSUInteger)events;
@end
@interface NSSet:NSObject
+ (instancetype)setWithArray:(NSArray*)array;
- (BOOL)containsObject:(id)obj;
@end
extern NSString *const WKWebsiteDataTypeCookies, *const WKWebsiteDataTypeLocalStorage;
@interface WKWebsiteDataRecord:NSObject
@property(readonly) NSString *displayName;
@property(readonly) NSSet *dataTypes;
@end
@class NSDate;
@interface NSHTTPCookie:NSObject
@property(readonly) NSString *domain;
@property(readonly,getter=isSessionOnly) BOOL sessionOnly;
@property(readonly) NSDate *expiresDate;
@end
@interface WKHTTPCookieStore:NSObject
- (void)getAllCookies:(void(^)(NSArray *))completion;
@end
@interface WKWebsiteDataStore:NSObject
@property(readonly) WKHTTPCookieStore *httpCookieStore;
@property(readonly,getter=isPersistent) BOOL persistent;
- (void)fetchDataRecordsOfTypes:(NSSet*)types completionHandler:(void(^)(NSArray*))cb;
+ (instancetype)defaultDataStore;
+ (instancetype)nonPersistentDataStore;
+ (id)allWebsiteDataTypes;
- (void)removeDataOfTypes:(id)types modifiedSince:(id)date completionHandler:(void(^)(void))cb;
@end
#define WKAudiovisualMediaTypeAll (~(NSUInteger)0)
@interface WKWebViewConfiguration (Playback)
@property NSUInteger mediaTypesRequiringUserActionForPlayback;
@property BOOL allowsPictureInPictureMediaPlayback;
@property(strong) WKWebsiteDataStore *websiteDataStore;
@end
@interface NSDate:NSObject
+ (instancetype)distantPast;
@end
@interface NSUserDefaults (Migration)
- (void)removeObjectForKey:(NSString*)key;
@end
@interface NSFileManager:NSObject
+ (instancetype)defaultManager;
- (NSURL*)URLForDirectory:(NSUInteger)dir inDomain:(NSUInteger)domain appropriateForURL:(NSURL*)url create:(BOOL)create error:(NSError**)err;
- (BOOL)createDirectoryAtURL:(NSURL*)url withIntermediateDirectories:(BOOL)intermediates attributes:(NSDictionary*)attrs error:(NSError**)err;
- (BOOL)removeItemAtURL:(NSURL*)url error:(NSError**)err;
- (BOOL)fileExistsAtPath:(NSString*)path;
@end
extern NSString *const NSURLIsExcludedFromBackupKey;
@interface NSURL (Files)
@property(readonly) NSString *path;
- (NSURL*)URLByAppendingPathComponent:(NSString*)component;
- (BOOL)setResourceValue:(id)v forKey:(NSString*)key error:(NSError**)err;
@end
@interface NSString (Files)
+ (instancetype)stringWithContentsOfURL:(NSURL*)url encoding:(NSUInteger)enc error:(NSError**)err;
- (NSData*)dataUsingEncoding:(NSUInteger)enc;
@end
@interface NSData:NSObject
- (BOOL)writeToURL:(NSURL*)url options:(NSUInteger)opts error:(NSError**)err;
@end
#define NSApplicationSupportDirectory 14
#define NSUserDomainMask 1
#define NSDataWritingAtomic 1
#define NSDataWritingFileProtectionComplete 0x10000000
#define UIControlEventTouchUpInside (1UL<<6)
#define AVKeyValueStatusLoaded 2
@interface NSBundle (Identifier)
@property(readonly) NSString *bundleIdentifier;
@end
@interface NSMutableDictionary:NSDictionary
- (void)removeObjectForKey:(id)key;
- (void)removeAllObjects;
- (void)setObject:(id)value forKeyedSubscript:(id)key;
+ (instancetype)dictionaryWithDictionary:(NSDictionary*)source;
- (void)addEntriesFromDictionary:(NSDictionary*)source;
- (void)setObject:(id)value forKey:(id)key;
@end
typedef const void *CFTypeRef;
typedef const void *CFDictionaryRef;
extern CFTypeRef const kSecClass,kSecClassGenericPassword,kSecAttrService,kSecAttrAccount;
extern CFTypeRef const kSecValueData,kSecAttrAccessible,kSecAttrAccessibleWhenUnlockedThisDeviceOnly,kSecReturnData;
extern int SecItemCopyMatching(CFDictionaryRef,CFTypeRef*);
extern int SecItemDelete(CFDictionaryRef);
extern int SecItemAdd(CFDictionaryRef,CFTypeRef*);
extern int SecItemUpdate(CFDictionaryRef,CFDictionaryRef);
#define errSecItemNotFound (-25300)
// Kadr 2 host bridge
@interface UITouch:NSObject
@property(readonly) UIView *view;
- (CGPoint)locationInView:(UIView*)view;
@end
@interface UIGestureRecognizer:NSObject
@property BOOL delaysTouchesBegan,delaysTouchesEnded;
@property(getter=isEnabled) BOOL enabled;
@property BOOL cancelsTouchesInView;
@property(weak) id delegate;
- (instancetype)initWithTarget:(id)target action:(SEL)selector;
@end
@interface UITapGestureRecognizer:UIGestureRecognizer @end
@protocol UIGestureRecognizerDelegate @end
@interface UIView (Gestures)
- (void)addGestureRecognizer:(UIGestureRecognizer*)gesture;
- (void)removeGestureRecognizer:(UIGestureRecognizer*)gesture;
@end
@interface UIScrollView:UIView
@property(readonly) UIGestureRecognizer *pinchGestureRecognizer;
@property(readonly) double minimumZoomScale;
- (void)setZoomScale:(double)scale animated:(BOOL)animated;
@end
@interface WKWebView (Zoom)
@property(readonly) UIScrollView *scrollView;
@end
typedef struct CGImage *CGImageRef;
@interface UIImage:NSObject
+ (instancetype)systemImageNamed:(NSString*)name;
+ (instancetype)imageWithCGImage:(CGImageRef)frame;
@property(readonly) CGSize size;
@end
extern NSData *UIImageJPEGRepresentation(UIImage *image,double compressionQuality);
@interface UIButton (Icon)
@property(strong) UIColor *tintColor;
- (void)setImage:(UIImage*)image forState:(NSUInteger)state;
@end
@interface NSObject (Timers)
- (void)performSelector:(SEL)selector withObject:(id)obj afterDelay:(double)delay;
+ (void)cancelPreviousPerformRequestsWithTarget:(id)target selector:(SEL)selector object:(id)obj;
@end
@interface NSDate (Intervals)
+ (instancetype)dateWithTimeIntervalSinceNow:(double)interval;
@end
@interface NSString (Equality)
- (BOOL)isEqual:(id)obj;
@end
@interface AVPlayer (Speed)
@property float defaultRate,rate;
@end

// Stable local panel, animations and optional feedback.
@class UIEvent;
@interface UIView (Panel)
- (BOOL)pointInside:(CGPoint)point withEvent:(UIEvent*)event;
- (void)layoutIfNeeded;
@property double alpha;
+ (void)animateWithDuration:(double)time delay:(double)delay options:(NSUInteger)options animations:(void(^)(void))animations completion:(void(^)(BOOL))completion;
@end
#define UIViewAnimationOptionBeginFromCurrentState (1UL<<2)
#define UIViewAnimationOptionAllowUserInteraction (1UL<<1)
extern BOOL UIAccessibilityIsReduceTransparencyEnabled(void);
extern BOOL UIAccessibilityIsReduceMotionEnabled(void);
extern BOOL UIAccessibilityIsVoiceOverRunning(void);
@interface UISelectionFeedbackGenerator:NSObject
- (void)selectionChanged;
@end
@interface UIScrollView (Panel)
@property double zoomScale;
@property BOOL bounces;
@property NSInteger contentInsetAdjustmentBehavior;
@end
#define UIScrollViewContentInsetAdjustmentNever 2
@interface WKWebView (Panel)
@property double pageZoom;
@end
// Ephemeral GitHub metadata client.
@interface NSString (Tag)
- (NSArray*)componentsSeparatedByString:(NSString*)separator;
- (unsigned short)characterAtIndex:(NSUInteger)index;
@end
@interface NSMutableData:NSData
@property(readonly) NSUInteger length;
- (void)appendData:(NSData*)data;
@end
@interface NSData (Size)
@property(readonly) NSUInteger length;
@end
@interface NSOperationQueue:NSObject
- (void)cancelAllOperations;
@property NSInteger maxConcurrentOperationCount;
- (void)addOperationWithBlock:(void(^)(void))block;
+ (instancetype)mainQueue;
@end
@interface NSURLSessionConfiguration:NSObject
+ (instancetype)ephemeralSessionConfiguration;
@property BOOL allowsCellularAccess,allowsExpensiveNetworkAccess,HTTPShouldSetCookies;
@property(strong) id HTTPCookieStorage,URLCredentialStorage,URLCache;
@property double timeoutIntervalForRequest,timeoutIntervalForResource;
@property(copy) NSDictionary *HTTPAdditionalHeaders;
@end
@protocol NSURLSessionDataDelegate @end
@interface NSURLSessionTask:NSObject
@property(readonly) NSURLResponse *response;
- (void)resume;
@end
@interface NSURLSessionDataTask:NSURLSessionTask @end
@interface NSURLSession:NSObject
+ (instancetype)sessionWithConfiguration:(NSURLSessionConfiguration*)c delegate:(id)delegate delegateQueue:(NSOperationQueue*)queue;
- (NSURLSessionDataTask*)dataTaskWithURL:(NSURL*)url;
- (void)invalidateAndCancel;
@end
@interface UIApplication (ReleaseLinks)
+ (instancetype)sharedApplication;
- (void)openURL:(NSURL*)url options:(NSDictionary*)options completionHandler:(void(^)(BOOL))handler;
@end
@interface NSString (TagVersion)
@property(readonly) NSInteger integerValue;
- (NSString*)substringFromIndex:(NSUInteger)offset;
@end

@interface UIScreen (Brightness)
@property double brightness;
@end
@interface CALayer:NSObject
@property double cornerRadius;
@end
@interface UIView (Corners)
@property(readonly) CALayer *layer;
@property BOOL clipsToBounds;
@end
@interface UIBlurEffect:NSObject
+ (instancetype)effectWithStyle:(NSInteger)style;
@end
#define UIBlurEffectStyleDark 2
@interface UIVisualEffectView:UIView
- (instancetype)initWithEffect:(UIBlurEffect*)effect;
@property(readonly) UIView *contentView;
@end
@interface AVPlayer (Level)
@property float volume;
@end
extern NSString *const AVLayerVideoGravityResizeAspect, *const AVLayerVideoGravityResizeAspectFill;
@interface AVPlayerViewController (Scaling)
@property(copy) NSString *videoGravity;
@end
typedef enum : NSInteger {
    UIGestureRecognizerStatePossible, UIGestureRecognizerStateBegan, UIGestureRecognizerStateChanged,
    UIGestureRecognizerStateEnded, UIGestureRecognizerStateCancelled, UIGestureRecognizerStateFailed
} UIGestureRecognizerState;
@interface UIGestureRecognizer (State)
@property(readonly) UIGestureRecognizerState state;
- (CGPoint)locationInView:(UIView*)view;
@end
@interface UIPanGestureRecognizer:UIGestureRecognizer
@property NSUInteger maximumNumberOfTouches;
- (CGPoint)translationInView:(UIView*)view;
@end
@interface UILongPressGestureRecognizer:UIGestureRecognizer
@property double minimumPressDuration;
@end
@interface UIPinchGestureRecognizer:UIGestureRecognizer
@property double scale;
@end
@interface UITapGestureRecognizer (Player)
@property NSUInteger numberOfTapsRequired;
- (CGPoint)locationInView:(UIView*)view;
- (void)requireGestureRecognizerToFail:(UIGestureRecognizer*)other;
@end
@interface UIView (Player)
@property(getter=isUserInteractionEnabled) BOOL userInteractionEnabled;
@property BOOL accessibilityViewIsModal,accessibilityElementsHidden;
@end
@interface AVPlayerItem (Seeking)
@property(readonly) NSArray *seekableTimeRanges;
@end
@interface NSDate (Clock)
+ (instancetype)date;
@property(readonly) double timeIntervalSince1970;
@end
@interface NSTimer:NSObject
+ (NSTimer*)scheduledTimerWithTimeInterval:(double)t target:(id)o selector:(SEL)s userInfo:(id)info repeats:(BOOL)repeat;
- (void)invalidate;
@end
@interface NSNotification:NSObject
@property(readonly) id object;
@end
@interface NSNotificationCenter:NSObject
+ (instancetype)defaultCenter;
- (void)addObserver:(id)obj selector:(SEL)s name:(NSString*)name object:(id)subject;
- (void)removeObserver:(id)obj name:(NSString*)name object:(id)subject;
@end
extern NSString *const AVPlayerItemDidPlayToEndTimeNotification;
extern NSString *const AVPlayerItemTimeJumpedNotification;

@interface NSMutableURLRequest:NSURLRequest
@property(copy) NSString *HTTPMethod;
@end
@interface NSURLSession (ResourceRequests)
- (NSURLSessionDataTask*)dataTaskWithRequest:(NSURLRequest*)request;
@end
@interface NSData (ResourceEncoding)
- (NSString*)base64EncodedStringWithOptions:(NSUInteger)options;
@end
@interface NSURL (ResourcePaths)
@property(readonly) NSString *query,*fragment;
@end
@interface NSURLResponse (ResourceType)
@property(readonly) NSString *MIMEType;
@end

// Lens, arm64 fallback only. iPhoneOS and simulator compile against Apple headers.
@interface AVPlayerLayer:CALayer
@property(strong) AVPlayer *player;
@property(copy) NSString *videoGravity;
@property(readonly,getter=isReadyForDisplay) BOOL readyForDisplay;
@end
@protocol AVPictureInPictureControllerDelegate @end
@interface AVPictureInPictureController (Lens)
- (instancetype)initWithPlayerLayer:(AVPlayerLayer*)layer;
@property(weak) id<AVPictureInPictureControllerDelegate> delegate;
@property BOOL canStartPictureInPictureAutomaticallyFromInline;
@property(readonly,getter=isPictureInPicturePossible) BOOL pictureInPicturePossible;
@property(readonly,getter=isPictureInPictureActive) BOOL pictureInPictureActive;
- (void)startPictureInPicture;
- (void)stopPictureInPicture;
@end
@interface AVRoutePickerView:UIView
@property BOOL prioritizesVideoDevices;
@property(strong) UIColor *activeTintColor;
@end
@interface UIView (Lens)
@property(readonly) UIWindow *window;
@property(strong) UIColor *tintColor;
@property(copy) NSString *accessibilityValue;
@end
@interface UIWindow (Lens)
@property(readonly) UIWindowScene *windowScene;
@end
#define UIInterfaceOrientationMaskPortrait (1UL<<1)
#define UIInterfaceOrientationMaskLandscape ((1UL<<3)|(1UL<<4))
@interface UIWindowSceneGeometryPreferencesIOS:NSObject
- (instancetype)initWithInterfaceOrientations:(NSUInteger)orientations;
@end
@interface UIWindowScene (Lens)
@property(readonly) NSInteger interfaceOrientation;
- (void)requestGeometryUpdateWithPreferences:(UIWindowSceneGeometryPreferencesIOS*)preferences errorHandler:(void(^)(NSError*))handler;
@end
@interface UIGestureRecognizer (KadrDetach)
- (void)removeTarget:(id)target action:(SEL)action;
@end
@interface UIControl (Lens)
- (void)removeTarget:(id)target action:(SEL)action forControlEvents:(NSUInteger)events;
- (void)cancelTrackingWithEvent:(UIEvent*)event;
@property(getter=isEnabled) BOOL enabled;
@property(readonly,getter=isTracking) BOOL tracking;
- (void)addTarget:(id)target action:(SEL)action forControlEvents:(NSUInteger)events;
@end
#define UIControlEventValueChanged (1UL<<12)
@interface UISlider:UIControl
@property float value;
@property(getter=isContinuous) BOOL continuous;
@property(strong) UIColor *minimumTrackTintColor;
@end
@interface NSNotificationCenter (Lens)
- (id)addObserverForName:(NSString*)name object:(id)obj queue:(NSOperationQueue*)queue usingBlock:(void(^)(NSNotification*))block;
- (void)removeObserver:(id)observer;
@end
extern NSString *const UIAccessibilityReduceTransparencyStatusDidChangeNotification;
extern NSString *const UIAccessibilityVoiceOverStatusDidChangeNotification;
extern unsigned int const UIAccessibilityLayoutChangedNotification;
extern void UIAccessibilityPostNotification(unsigned int,id);
@interface NSNotification (Lens)
@property(readonly) NSDictionary *userInfo;
@end
extern NSString *const AVAudioSessionInterruptionNotification;
extern NSString *const AVAudioSessionInterruptionTypeKey;
#define AVAudioSessionInterruptionTypeBegan 1
@interface UIFont:NSObject
+ (instancetype)monospacedDigitSystemFontOfSize:(double)size weight:(double)weight;
@end
@interface UILabel:UIView
@property(strong) UIFont *font;
@end
@interface UIButton (Lens)
@property(readonly) UILabel *titleLabel;
@end

// AVFoundation media selection. Only used by the explicit arm64 cross-build.
extern NSString *const AVMediaCharacteristicAudible, *const AVMediaCharacteristicLegible;
extern NSString *const AVPlayerItemMediaSelectionDidChangeNotification;
extern unsigned long CFGetTypeID(CFTypeRef);
extern unsigned long CFBooleanGetTypeID(void);
extern NSString *const AVMediaCharacteristicDescribesVideoForAccessibility;
extern NSString *const AVMediaCharacteristicTranscribesSpokenDialogForAccessibility;
extern NSString *const AVMediaCharacteristicContainsOnlyForcedSubtitles;
@interface AVMediaSelectionOption:NSObject
- (BOOL)hasMediaCharacteristic:(NSString*)characteristic;
@property(readonly,getter=isPlayable) BOOL playable;
@property(readonly) NSString *displayName;
- (BOOL)isEqual:(id)other;
@end
@interface AVMediaSelectionGroup:NSObject
@property(readonly) NSArray *options;
@property(readonly) BOOL allowsEmptySelection;
@end
@interface AVMediaSelection:NSObject
- (AVMediaSelectionOption*)selectedMediaOptionInMediaSelectionGroup:(AVMediaSelectionGroup*)group;
@end
@interface AVURLAsset (MediaSelection)
- (void)loadMediaSelectionGroupForMediaCharacteristic:(NSString*)kind completionHandler:(void(^)(AVMediaSelectionGroup*,NSError*))completion;
@end
@interface AVPlayerItem (MediaSelection)
@property(readonly) AVMediaSelection *currentMediaSelection;
- (void)selectMediaOption:(AVMediaSelectionOption*)option inMediaSelectionGroup:(AVMediaSelectionGroup*)group;
- (void)selectMediaOptionAutomaticallyInMediaSelectionGroup:(AVMediaSelectionGroup*)group;
@end
@interface NSLocale:NSObject
+ (instancetype)currentLocale;
@property(readonly) NSString *languageCode;
- (NSString*)localizedStringForLanguageCode:(NSString*)code;
@end
@interface AVMediaSelectionOption (Language)
@property(readonly) NSLocale *locale;
@end

// Files import and protected, sandbox-owned playback.
@interface UTType:NSObject
+ (instancetype)typeWithIdentifier:(NSString*)identifier;
@end
@protocol UIDocumentPickerDelegate @end
@interface UIDocumentPickerViewController:UIViewController
- (instancetype)initForOpeningContentTypes:(NSArray*)types asCopy:(BOOL)copy;
@property(nonatomic) BOOL allowsMultipleSelection;
@property(weak) id<UIDocumentPickerDelegate> delegate;
@end
@interface UIViewController (Archive)
@property(readonly) UIViewController *presentedViewController;
- (void)presentViewController:(UIViewController*)view animated:(BOOL)animated completion:(void(^)(void))completion;
@end
@interface NSUUID:NSObject
+ (instancetype)UUID;
@property(readonly) NSString *UUIDString;
@end
@interface NSString (Archive)
@property(readonly) const char *UTF8String;
@property(readonly) NSString *pathExtension,*stringByDeletingPathExtension;
@end
extern NSString *NSHomeDirectory(void), *NSTemporaryDirectory(void);
extern NSString *const NSFileReferenceCount;
@interface NSURL (Archive)
+ (instancetype)fileURLWithPath:(NSString*)path;
@property(readonly) NSURL *URLByDeletingLastPathComponent,*URLByResolvingSymlinksInPath;
@property(readonly,getter=isFileURL) BOOL fileURL;
@property(readonly) NSString *pathExtension,*lastPathComponent;
- (BOOL)startAccessingSecurityScopedResource;
- (void)stopAccessingSecurityScopedResource;
@end
@interface NSFileCoordinator:NSObject
- (instancetype)initWithFilePresenter:(id)p;
- (void)coordinateReadingItemAtURL:(NSURL*)url options:(NSUInteger)options error:(NSError**)error byAccessor:(void(^)(NSURL*))accessor;
- (void)cancel;
@end
extern NSString *const NSFileType, *const NSFileTypeRegular, *const NSFileTypeDirectory, *const NSFileSize, *const NSFileSystemFreeSize;
extern NSString *const NSFileProtectionKey, *const NSFileProtectionCompleteUntilFirstUserAuthentication;
@interface NSFileManager (Archive)
- (NSArray*)contentsOfDirectoryAtPath:(NSString*)path error:(NSError**)error;
- (NSDictionary*)attributesOfItemAtPath:(NSString*)path error:(NSError**)error;
- (NSDictionary*)attributesOfFileSystemForPath:(NSString*)path error:(NSError**)error;
- (BOOL)createFileAtPath:(NSString*)path contents:(NSData*)data attributes:(NSDictionary*)attrs;
- (BOOL)moveItemAtURL:(NSURL*)from toURL:(NSURL*)to error:(NSError**)error;
- (BOOL)setAttributes:(NSDictionary*)attrs ofItemAtPath:(NSString*)path error:(NSError**)error;
@end
@interface NSData (Archive)
@property(readonly) const void *bytes;
@end
@interface NSFileHandle (Archive)
+ (instancetype)fileHandleForWritingToURL:(NSURL*)url error:(NSError**)error;
- (BOOL)writeData:(NSData*)data error:(NSError**)error;
- (BOOL)seekToOffset:(unsigned long long)offset error:(NSError**)error;
@end
extern NSString *const AVURLAssetReferenceRestrictionsKey, *const AVMediaTypeVideo;
#define AVAssetReferenceRestrictionForbidAll 0xFFFF
@interface AVURLAsset (Archive)
@property(readonly,getter=isPlayable) BOOL playable;
@property(readonly) CMTime duration;
- (NSArray*)tracksWithMediaType:(NSString*)type;
- (void)cancelLoading;
@end


// Native track popup; cross-build declarations mirror UIKit/AVFoundation only.
@interface UIFontMetrics:NSObject
+ (instancetype)defaultMetrics;
- (UIFont*)scaledFontForFont:(UIFont*)font maximumPointSize:(double)cap;
@end
@interface UIView (TrackPopup)
- (CGSize)sizeThatFits:(CGSize)size;
@property NSInteger tag;
@property unsigned long long accessibilityTraits;
@end
extern unsigned long long const UIAccessibilityTraitButton, UIAccessibilityTraitHeader, UIAccessibilityTraitSelected;
#define UIControlContentHorizontalAlignmentLeft 1
@interface UIButton (TrackPopup)
@property NSInteger contentHorizontalAlignment;
@property UIEdgeInsets contentEdgeInsets;
@end
@interface UILabel (TrackPopup)
@property NSInteger textAlignment;
@property(copy) NSString *text;
@property(strong) UIColor *textColor;
@property NSInteger numberOfLines;
@end
@interface UIFont (TrackPopup)
+ (instancetype)systemFontOfSize:(double)size weight:(double)weight;
@end
@interface UIScrollView (TrackPopup)
@property CGPoint contentOffset;
@property CGSize contentSize;
@end
@interface AVMediaSelectionOption (TrackPopup)
@property(readonly) NSArray *commonMetadata;
@end

@interface NSString (ArchiveDisplay)
- (BOOL)containsString:(NSString*)value;
- (BOOL)hasPrefix:(NSString*)value;
@end
@interface AVMetadataItem:NSObject
@property(readonly) NSString *identifier,*commonKey,*stringValue;
@end
extern NSString *const AVMetadataCommonIdentifierTitle;
@interface AVURLAsset (ArchiveDisplay)
@property(readonly) NSArray *commonMetadata;
@end
typedef NSInteger AVAssetImageGeneratorResult;
#define AVAssetImageGeneratorSucceeded 0
@interface AVAssetImageGenerator:NSObject
- (instancetype)initWithAsset:(AVURLAsset*)asset;
@property BOOL appliesPreferredTrackTransform;
@property CGSize maximumSize;
@property CMTime requestedTimeToleranceBefore,requestedTimeToleranceAfter;
- (void)generateCGImagesAsynchronouslyForTimes:(NSArray*)times completionHandler:(void(^)(CMTime,CGImageRef,CMTime,AVAssetImageGeneratorResult,NSError*))handler;
- (void)cancelAllCGImageGeneration;
@end

// Public AVFoundation track identity and metadata inspection, file-local only.
#define NSUTF16StringEncoding 10
@interface NSString (TrackNames)
- (instancetype)initWithBytes:(const void*)bytes length:(NSUInteger)len encoding:(NSUInteger)encoding;
@end
extern NSString *const AVMetadataIdentifierQuickTimeUserDataTrackName, *const AVMetadataIdentifierQuickTimeMetadataTitle, *const AVMediaTypeAudio;
@interface AVMediaSelectionOption (TrackNames)
@property(readonly) NSArray *availableMetadataFormats;
- (NSArray*)metadataForFormat:(NSString*)format;
@end
@interface AVAssetTrack:NSObject
@property(readonly) NSString *mediaType;
@property(readonly) int trackID;
@end
@interface AVPlayerItemTrack:NSObject
@property(readonly) AVAssetTrack *assetTrack;
@property(getter=isEnabled) BOOL enabled;
@end
@interface AVPlayerItem (TrackNames)
@property(readonly) NSArray *tracks;
@end
@interface AVURLAsset (TrackNames)
@property(readonly) NSURL *URL;
@end

@interface NSPredicate:NSObject
+ (instancetype)predicateWithFormat:(NSString*)format,...;
- (BOOL)evaluateWithObject:(id)value;
@end
@interface NSNull:NSObject
+ (instancetype)null;
@end
@interface NSArray (Bridge)
- (BOOL)isEqual:(id)other;
- (BOOL)containsObject:(id)value;
@end
