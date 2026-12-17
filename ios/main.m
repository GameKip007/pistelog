// SKI MOTION voor iPhone (de interne naam is nog pistelog).
//
// De schermen zijn de webpagina's uit docs/ (ingepakt als "www"). Dit bestand doet wat een
// webpagina niet kan: GPS blijven meten terwijl de telefoon op slot in je zak zit, dagen als
// bestanden bewaren, en kaarttegels onthouden voor als er geen bereik is.

#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <CoreLocation/CoreLocation.h>

#pragma mark - Opname

@interface Recorder : NSObject <CLLocationManagerDelegate>
@property (nonatomic, copy) void (^onUpdate)(void);
@property (nonatomic, readonly) NSMutableArray<NSString *> *lines;
@property (nonatomic, readonly) NSString *state;   // idle, rec of pause
@property (nonatomic, readonly) NSString *dayId;
@property (nonatomic, readonly) NSString *problem;
- (void)startWithId:(NSString *)dayId seed:(NSString *)seed;
- (void)pause;
- (void)resume;
- (void)stop;
- (void)clear;
@end

@implementation Recorder {
    CLLocationManager *_manager;
    NSFileHandle *_file;
    NSURL *_url;
    id _session; // CLBackgroundActivitySession, iOS 17 en hoger
    NSTimeInterval _since;
}

- (instancetype)init {
    if ((self = [super init])) {
        NSURL *dir = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
        [NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
        _url = [dir URLByAppendingPathComponent:@"opname.csv"];

        _manager = [[CLLocationManager alloc] init];
        _manager.delegate = self;
        _manager.desiredAccuracy = kCLLocationAccuracyBest;
        _manager.distanceFilter = kCLDistanceFilterNone;
        _manager.activityType = CLActivityTypeOtherNavigation;
        _manager.pausesLocationUpdatesAutomatically = NO;

        // Was de app afgesloten tijdens een opname? Ga dan verder waar hij was.
        NSUserDefaults *d = NSUserDefaults.standardUserDefaults;
        _state = [d stringForKey:@"state"] ?: @"idle";
        _dayId = [d stringForKey:@"dayId"] ?: @"";
        _lines = [NSMutableArray array];
        if (![_state isEqualToString:@"idle"]) {
            NSString *text = [NSString stringWithContentsOfURL:_url encoding:NSUTF8StringEncoding error:nil] ?: @"";
            for (NSString *line in [text componentsSeparatedByString:@"\n"]) if (line.length) [_lines addObject:line];
            [self openFile];
            if ([_state isEqualToString:@"rec"]) [self beginUpdates];
        }
    }
    return self;
}

- (void)openFile {
    NSFileManager *fm = NSFileManager.defaultManager;
    if (![fm fileExistsAtPath:_url.path]) {
        // ook schrijfbaar terwijl de telefoon op slot is
        [fm createFileAtPath:_url.path contents:nil attributes:@{ NSFileProtectionKey: NSFileProtectionCompleteUntilFirstUserAuthentication }];
    }
    _file = [NSFileHandle fileHandleForWritingToURL:_url error:nil];
    [_file seekToEndReturningOffset:nil error:nil];
}

- (void)add:(NSString *)line {
    [_lines addObject:line];
    [_file writeData:[[line stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding] error:nil];
}

- (void)mark:(NSString *)letter {
    [self add:[NSString stringWithFormat:@"%@,%.0f", letter, NSDate.date.timeIntervalSince1970 * 1000]];
}

- (void)setState:(NSString *)state dayId:(NSString *)dayId {
    _state = [state copy];
    _dayId = [dayId copy];
    NSUserDefaults *d = NSUserDefaults.standardUserDefaults;
    [d setObject:_state forKey:@"state"];
    [d setObject:_dayId forKey:@"dayId"];
}

- (void)beginUpdates {
    CLAuthorizationStatus status = _manager.authorizationStatus;
    if (status == kCLAuthorizationStatusNotDetermined) {
        [_manager requestWhenInUseAuthorization]; // gaat verder in locationManagerDidChangeAuthorization
        return;
    }
    if (status == kCLAuthorizationStatusDenied || status == kCLAuthorizationStatusRestricted) {
        _problem = @"denied";
        return;
    }
    _problem = _manager.accuracyAuthorization == CLAccuracyAuthorizationReducedAccuracy ? @"reduced" : nil;
    _since = NSDate.date.timeIntervalSince1970;
    _manager.allowsBackgroundLocationUpdates = YES;
    _manager.showsBackgroundLocationIndicator = YES;
    if (@available(iOS 17.0, *)) {
        if (!_session) _session = [CLBackgroundActivitySession backgroundActivitySession];
    }
    [_manager startUpdatingLocation];
}

- (void)endUpdates {
    [_manager stopUpdatingLocation];
    _manager.allowsBackgroundLocationUpdates = NO;
    if (@available(iOS 17.0, *)) [(CLBackgroundActivitySession *)_session invalidate];
    _session = nil;
}

- (void)startWithId:(NSString *)dayId seed:(NSString *)seed {
    [self clear];
    [self setState:@"rec" dayId:dayId];
    [self openFile];
    if (seed.length) {
        [_file writeData:[seed dataUsingEncoding:NSUTF8StringEncoding] error:nil];
        for (NSString *line in [seed componentsSeparatedByString:@"\n"]) if (line.length) [_lines addObject:line];
    }
    [self mark:@"R"];
    [self beginUpdates];
}

- (void)pause {
    if (![_state isEqualToString:@"rec"]) return;
    [self endUpdates];
    [self mark:@"P"];
    [self setState:@"pause" dayId:_dayId];
}

- (void)resume {
    if (![_state isEqualToString:@"pause"]) return;
    [self mark:@"R"];
    [self setState:@"rec" dayId:_dayId];
    [self beginUpdates];
}

- (void)stop { [self pause]; }

- (void)clear {
    [self endUpdates];
    [_file closeAndReturnError:nil];
    _file = nil;
    [NSFileManager.defaultManager removeItemAtURL:_url error:nil];
    [_lines removeAllObjects];
    _problem = nil;
    [self setState:@"idle" dayId:@""];
}

- (void)locationManagerDidChangeAuthorization:(CLLocationManager *)manager {
    if ([_state isEqualToString:@"rec"] && manager.authorizationStatus != kCLAuthorizationStatusNotDetermined) [self beginUpdates];
}

- (void)locationManager:(CLLocationManager *)manager didUpdateLocations:(NSArray<CLLocation *> *)locations {
    if (![_state isEqualToString:@"rec"]) return;
    BOOL added = NO;
    for (CLLocation *l in locations) {
        NSTimeInterval t = l.timestamp.timeIntervalSince1970;
        if (l.horizontalAccuracy < 0 || t < _since - 2) continue; // ongeldig of oude positie uit het geheugen
        double speed = l.speed;
        if (speed < 0 || l.speedAccuracy < 0 || l.speedAccuracy > 4) speed = -1;
        [self add:[NSString stringWithFormat:@"%.0f,%.6f,%.6f,%.1f,%.0f,%.0f,%.2f",
                   t * 1000, l.coordinate.latitude, l.coordinate.longitude, l.altitude,
                   l.horizontalAccuracy, l.verticalAccuracy > 0 ? l.verticalAccuracy : -1.0, speed]];
        added = YES;
    }
    if (added && self.onUpdate) self.onUpdate();
}

- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error {
    if (error.code == kCLErrorDenied) _problem = @"denied";
}

@end

#pragma mark - Bestanden en kaarttegels voor de webpagina

@interface Files : NSObject <WKURLSchemeHandler>
@end

@implementation Files {
    NSURLSession *_net;
    NSMutableSet<NSNumber *> *_stopped;
    NSSet<NSString *> *_hosts;
    NSString *_home;
}

static NSNumber *TaskKey(id<WKURLSchemeTask> task) { return @((uintptr_t)(__bridge void *)task); }

- (instancetype)init {
    if ((self = [super init])) {
        _stopped = [NSMutableSet set];
        _hosts = [NSSet setWithObjects:@"server.arcgisonline.com", @"a.tile.opentopomap.org", @"tiles.opensnowmap.org", nil];
        _home = [NSBundle.mainBundle objectForInfoDictionaryKey:@"PLHome"] ?: @"https://github.com";
        NSURLSessionConfiguration *c = NSURLSessionConfiguration.defaultSessionConfiguration;
        c.URLCache = [[NSURLCache alloc] initWithMemoryCapacity:16 << 20 diskCapacity:400 << 20 directoryURL:nil];
        c.requestCachePolicy = NSURLRequestReturnCacheDataElseLoad; // eerder bekeken stukken kaart werken zonder bereik
        c.timeoutIntervalForRequest = 20;
        c.HTTPAdditionalHeaders = @{ @"User-Agent": @"SkiMotion/1.1 (persoonlijke ski-app; iOS)" };
        _net = [NSURLSession sessionWithConfiguration:c];
    }
    return self;
}

- (void)finish:(id<WKURLSchemeTask>)task status:(NSInteger)status type:(NSString *)type data:(NSData *)data {
    NSDictionary *head = @{ @"Content-Type": type, @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)data.length], @"Cache-Control": @"no-cache" };
    [task didReceiveResponse:[[NSHTTPURLResponse alloc] initWithURL:task.request.URL statusCode:status HTTPVersion:@"HTTP/1.1" headerFields:head]];
    [task didReceiveData:data];
    [task didFinish];
}

- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSString *path = task.request.URL.path;
    if ([path hasPrefix:@"/tegel/"]) {
        NSURL *url = [NSURL URLWithString:[@"https://" stringByAppendingString:[path substringFromIndex:7]]];
        if (!url || ![_hosts containsObject:url.host ?: @""]) { [self finish:task status:404 type:@"text/plain" data:[NSData data]]; return; }
        NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
        [request setValue:_home forHTTPHeaderField:@"Referer"]; // kaartdiensten willen weten wie er vraagt
        NSNumber *key = TaskKey(task);
        [_stopped removeObject:key];
        [[_net dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                // de webpagina kan de tegel intussen hebben afgezegd; dan mag je niet meer antwoorden
                if ([self->_stopped containsObject:key]) { [self->_stopped removeObject:key]; return; }
                NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)response).statusCode : 504;
                [self finish:task status:error ? 504 : status type:response.MIMEType ?: @"image/png" data:data ?: [NSData data]];
            });
        }] resume];
        return;
    }
    if ([path isEqualToString:@"/"] || !path.length) path = @"/index.html";
    NSString *root = [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"www"];
    NSString *file = [root stringByAppendingPathComponent:path].stringByStandardizingPath;
    NSData *data = [file hasPrefix:root.stringByStandardizingPath] ? [NSData dataWithContentsOfFile:file] : nil;
    NSDictionary *types = @{ @"html": @"text/html; charset=utf-8", @"js": @"text/javascript; charset=utf-8", @"css": @"text/css; charset=utf-8",
                             @"png": @"image/png", @"woff2": @"font/woff2", @"webmanifest": @"application/manifest+json" };
    [self finish:task status:data ? 200 : 404 type:types[path.pathExtension] ?: @"text/plain" data:data ?: [NSData data]];
}

- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)task {
    [_stopped addObject:TaskKey(task)];
}

@end

#pragma mark - Scherm

@interface MainController : UIViewController <WKScriptMessageHandlerWithReply, WKNavigationDelegate>
@end

@implementation MainController {
    WKWebView *_web;
    Recorder *_recorder;
}

- (NSURL *)fileNamed:(NSString *)name {
    NSCharacterSet *bad = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"].invertedSet;
    NSString *safe = [[name componentsSeparatedByCharactersInSet:bad] componentsJoinedByString:@"_"];
    NSURL *dir = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask].firstObject;
    return [dir URLByAppendingPathComponent:[safe stringByAppendingPathExtension:@"txt"]];
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = [UIColor colorWithRed:1 green:0.478 blue:0.102 alpha:1];

    WKWebViewConfiguration *c = [[WKWebViewConfiguration alloc] init];
    [c setURLSchemeHandler:[[Files alloc] init] forURLScheme:@"pistelog"];
    [c.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"pistelog"];
    _web = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:c];
    _web.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    _web.navigationDelegate = self;
    _web.opaque = NO;
    _web.backgroundColor = UIColor.clearColor;
    _web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    _web.scrollView.bounces = NO;
    [self.view addSubview:_web];

    _recorder = [[Recorder alloc] init];
    __weak MainController *weakSelf = self;
    _recorder.onUpdate = ^{
        MainController *me = weakSelf;
        // op slot alleen opslaan, niets tekenen: dat spaart de batterij
        if (!me || UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;
        [me->_web evaluateJavaScript:@"window.onGps && window.onGps(); 0" completionHandler:nil];
    };
    [self load];
}

- (void)load { [_web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"pistelog://app/index.html"]]]; }

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView { [self load]; }

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *url = action.request.URL;
    if ([url.scheme isEqualToString:@"pistelog"] || [url.scheme isEqualToString:@"about"]) { decide(WKNavigationActionPolicyAllow); return; }
    decide(WKNavigationActionPolicyCancel);
    if ([url.scheme isEqualToString:@"https"]) [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
}

// Het gewone deelmenu van de iPhone: de gebruiker kiest zelf met wie hij deelt.
- (void)openShareSheet:(id)item {
    if (self.presentedViewController) return;
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[item] applicationActivities:nil];
    sheet.popoverPresentationController.sourceView = self.view;
    [self presentViewController:sheet animated:YES completion:nil];
}

// Opdrachten uit gps.js
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message replyHandler:(void (^)(id _Nullable, NSString *_Nullable))reply {
    NSDictionary *m = [message.body isKindOfClass:NSDictionary.class] ? message.body : @{};
    NSString *cmd = m[@"cmd"] ?: @"";
    NSDictionary *ok = @{ @"ok": @YES };

    if ([cmd isEqualToString:@"status"]) {
        reply(@{ @"state": _recorder.state, @"id": _recorder.dayId, @"error": _recorder.problem ?: NSNull.null }, nil);
    } else if ([cmd isEqualToString:@"points"]) {
        NSUInteger from = MIN((NSUInteger)MAX([m[@"from"] integerValue], 0), _recorder.lines.count);
        reply([[_recorder.lines subarrayWithRange:NSMakeRange(from, _recorder.lines.count - from)] componentsJoinedByString:@"\n"], nil);
    } else if ([cmd isEqualToString:@"start"]) {
        [_recorder startWithId:m[@"id"] seed:m[@"seed"]]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"pause"]) {
        [_recorder pause]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"resume"]) {
        [_recorder resume]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"stop"]) {
        [_recorder stop]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"clear"]) {
        [_recorder clear]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"save"]) {
        NSError *error = nil;
        BOOL saved = [(NSString *)m[@"text"] writeToURL:[self fileNamed:m[@"name"]] atomically:YES encoding:NSUTF8StringEncoding error:&error];
        reply(saved ? ok : nil, saved ? nil : error.localizedDescription ?: @"Opslaan mislukt");
    } else if ([cmd isEqualToString:@"load"]) {
        reply([NSString stringWithContentsOfURL:[self fileNamed:m[@"name"]] encoding:NSUTF8StringEncoding error:nil] ?: @"", nil);
    } else if ([cmd isEqualToString:@"remove"]) {
        [NSFileManager.defaultManager removeItemAtURL:[self fileNamed:m[@"name"]] error:nil]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"shareText"]) {
        [self openShareSheet:m[@"text"] ?: @""]; reply(ok, nil);
    } else if ([cmd isEqualToString:@"share"]) {
        NSString *name = [(NSString *)m[@"name"] stringByReplacingOccurrencesOfString:@"/" withString:@"-"];
        NSURL *url = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:name];
        [(NSString *)m[@"text"] writeToURL:url atomically:YES encoding:NSUTF8StringEncoding error:nil];
        [self openShareSheet:url]; reply(ok, nil);
    } else {
        reply(nil, @"Onbekende opdracht");
    }
}

@end

#pragma mark - Start van de app

@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneDelegate
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    if (![scene isKindOfClass:UIWindowScene.class]) return;
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.rootViewController = [[MainController alloc] init];
    [self.window makeKeyAndVisible];
}
@end

@interface AppDelegate : UIResponder <UIApplicationDelegate>
@end

@implementation AppDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options { return YES; }
@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(AppDelegate.class));
    }
}
