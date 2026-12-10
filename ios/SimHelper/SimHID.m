// A Mac process that sends touches and keys into one booted simulator through its dtuhidd daemon, with no
// XCTest in between. Requests and answers are JSON lines on stdin and stdout; it ends with its stdin.
// The wire shape follows idb's DTUHID transport (MIT, see THIRD_PARTY_NOTICES). Private API: appdyno
// checks it at start and falls back to the runner's input.
#import <Carbon/Carbon.h>
#import <Foundation/Foundation.h>
#import <IOKit/IOCFSerialize.h>
#import <dlfcn.h>
#import <mach/mach.h>
#import <objc/runtime.h>
#import <os/lock.h>
#import <xpc/xpc.h>

static const char *const kService = "com.apple.coredevice.feature.remote.hid.digitizer";
// where a device's own controls go, as a foldable's hinge: a service of its own beside the digitizer's
static const char *const kVendorService = "com.apple.coredevice.feature.remote.hid.vendordefined";

@protocol Sim
+ (id)sharedServiceContextForDeveloperDir:(NSString *)dir error:(NSError **)error;
- (id)defaultDeviceSetWithError:(NSError **)error;
- (NSDictionary *)devicesByUDID;
- (mach_port_t)lookup:(NSString *)service error:(NSError **)error;
- (BOOL)setKeyboardLanguage:(NSString *)language error:(NSError **)error;
- (BOOL)setHardwareKeyboardEnabled:(BOOL)enabled keyboardType:(unsigned char)type error:(NSError **)error;
@end

static xpc_connection_t gConnection;
static id<Sim> gDevice;
// the display a touch goes to, by its screen id: 0 is the main one, and a foldable's inner display has its own
static uint64_t gTarget;

static void fail(NSString *why) {
  fprintf(stderr, "%s\n", why.UTF8String);
  exit(3);
}

static xpc_connection_t connectTo(NSString *udid, const char *service) {
  dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW);
  Class contextClass = objc_getClass("SimServiceContext");
  if (!contextClass) fail(@"CoreSimulator is missing");
  NSString *dir = NSProcessInfo.processInfo.environment[@"DEVELOPER_DIR"];
  NSError *error = nil;
  id<Sim> context = [(id<Sim>)contextClass sharedServiceContextForDeveloperDir:dir error:&error];
  id<Sim> set = [context defaultDeviceSetWithError:&error];
  id<Sim> device = set.devicesByUDID[[[NSUUID alloc] initWithUUIDString:udid]];
  if (!device) fail(@"no such simulator");
  gDevice = device;
  mach_port_t port = [device lookup:@(service) error:&error];
  if (port == MACH_PORT_NULL) fail(error.localizedDescription ?: @"the service is not there");
  // the endpoint takes over the lookup's send right; without the sim2host mark the daemon sees the peer
  // but no payload
  xpc_object_t (*endpointOf)(mach_port_t, uint64_t, uint64_t) = dlsym(RTLD_DEFAULT, "xpc_endpoint_create_mach_port_4sim");
  xpc_connection_t (*fromEndpoint)(xpc_object_t) = dlsym(RTLD_DEFAULT, "xpc_connection_create_from_endpoint");
  void (*sim2host)(xpc_connection_t) = dlsym(RTLD_DEFAULT, "xpc_connection_enable_sim2host_4sim");
  if (!endpointOf || !fromEndpoint || !sim2host) fail(@"the XPC calls are missing");
  xpc_connection_t c = fromEndpoint(endpointOf(port, 0, 0));
  xpc_connection_set_event_handler(c, ^(xpc_object_t event) {
    if (event == XPC_ERROR_CONNECTION_INVALID) fail(@"the connection to dtuhidd ended");
  });
  sim2host(c);
  xpc_connection_resume(c);
  return c;
}

static xpc_object_t messageFor(const char *service, const char *type, xpc_object_t payload, bool barrier) {
  xpc_object_t m = xpc_dictionary_create(NULL, NULL, 0);
  xpc_dictionary_set_string(m, "messageType", type);
  xpc_dictionary_set_bool(m, "isBarrier", barrier);
  xpc_dictionary_set_string(m, "featureIdentifier", service);
  xpc_dictionary_set_value(m, "payload", payload);
  return m;
}

static xpc_object_t message(const char *type, xpc_object_t payload, bool barrier) {
  return messageFor(kService, type, payload, barrier);
}

static xpc_object_t point(double x, double y) {
  xpc_object_t p = xpc_dictionary_create(NULL, NULL, 0);
  xpc_dictionary_set_double(p, "x", x);
  xpc_dictionary_set_double(p, "y", y);
  return p;
}

// Usage 0 ("no event"): the daemon answers and the guest sees no key. A send to a dead daemon reports no
// error, so this answer is the only proof that one is there.
static BOOL barrierOn(xpc_connection_t connection, const char *service, int64_t timeoutMs) {
  xpc_object_t payload = xpc_dictionary_create(NULL, NULL, 0);
  xpc_dictionary_set_uint64(payload, "usageCode", 0);
  xpc_dictionary_set_uint64(payload, "state", 2);
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  __block BOOL ok = NO;
  xpc_connection_send_message_with_reply(connection, messageFor(service, "IndigoKeyboardButtonEvent", payload, true),
                                         dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0),
                                         ^(xpc_object_t reply) {
                                           ok = xpc_get_type(reply) != XPC_TYPE_ERROR;
                                           dispatch_semaphore_signal(done);
                                         });
  if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, timeoutMs * NSEC_PER_MSEC))) return NO;
  return ok;
}

// A connection's first answer comes once the daemon has opened its services, after that message. A touch's took 1.6 to
// 2.3 s alone, 3.2 to 3.5 s while another input helper of the simulator ended alongside, and up to 6.4 s while two did,
// as a session's do as it ends and a window opened again starts its own; the hinge's took up to 5.8 s. With 4 s, one
// went unanswered at such an end, and a touch after it could be lost. Its first wait is this long.
static const int64_t kFirstAnswerMs = 10000;
static BOOL gAnswered;

static BOOL barrier(int64_t timeoutMs) {
  BOOL answered = barrierOn(gConnection, kService, gAnswered ? timeoutMs : MAX(timeoutMs, kFirstAnswerMs));
  gAnswered = gAnswered || answered;
  return answered;
}

static xpc_connection_t gVendor;

// The hinge's service, answered: the daemon answers and drops one message sent as a barrier, and opens its services a
// moment after a connection's first, so the first answer's wait comes before the event, alone, as `hingeReady` asks.
static NSString *vendorReady(NSString *udid) {
  if (gVendor) return nil;
  gVendor = connectTo(udid, kVendorService);
  if (!barrierOn(gVendor, kVendorService, kFirstAnswerMs))
    return [NSString stringWithFormat:@"dtuhidd did not answer on the hinge's service in %lld s", kFirstAnswerMs / 1000];
  usleep(100000);
  return nil;
}

// A foldable's hinge at `degrees`, 0 closed to 180 flat, as Device Hub's slider sets it: a vendor-defined event with a
// dictionary the simulator's motion service reads, sent plain on the service answered, and a ping after.
static NSString *sendHinge(NSString *udid, double degrees) {
  NSString *error = vendorReady(udid);
  if (error) return error;
  xpc_connection_t vendor = gVendor;
  CFDataRef data = IOCFSerialize((__bridge CFTypeRef) @{@"source": @"hinge-slider-control",
                                                        @"type": @"range",
                                                        @"value": @(degrees)},
                                 kIOCFSerializeToBinary);
  if (!data) return @"the hinge's value did not serialize";
  xpc_object_t payload = xpc_dictionary_create(NULL, NULL, 0);
  xpc_dictionary_set_uint64(payload, "usagePage", 0xff61);
  xpc_dictionary_set_uint64(payload, "usage", 0x5b);
  xpc_dictionary_set_uint64(payload, "version", 0);
  xpc_dictionary_set_data(payload, "data", CFDataGetBytePtr(data), (size_t)CFDataGetLength(data));
  CFRelease(data);
  xpc_connection_send_message(vendor, messageFor(kVendorService, "IndigoVendorDefinedEvent", payload, false));
  return barrierOn(vendor, kVendorService, 2000) ? nil : @"dtuhidd did not answer after the hinge event";
}

@protocol LegacyHID
- (instancetype)initWithDevice:(id)device error:(NSError **)error;
- (void)sendWithMessage:(void *)message freeWhenDone:(BOOL)free completionQueue:(dispatch_queue_t)queue completion:(void (^)(NSError *))completion;
@end

// A watch's Digital Crown turned `count` times by `delta` each, by the call Simulator.app's crown makes: SimulatorKit's HID
// client, of the Xcode in DEVELOPER_DIR, beside dtuhidd. A turn's distance is the list's own (momentum): 5 of
// +20 moved a watch list 139 to 200 points.
static NSString *sendCrown(NSString *udid, double delta, long count) {
  static id<LegacyHID> client;
  static void *(*crownMessage)(double);
  if (!client) {
    NSString *dir = NSProcessInfo.processInfo.environment[@"DEVELOPER_DIR"];
    NSString *kit = [dir stringByAppendingPathComponent:@"../SharedFrameworks/SimulatorKit.framework/SimulatorKit"];
    if (!dir.length || !dlopen(kit.stringByStandardizingPath.UTF8String, RTLD_NOW)) return @"SimulatorKit is missing";
    crownMessage = dlsym(RTLD_DEFAULT, "IndigoHIDMessageForDigitalCrownEvent");
    Class kind = objc_getClass("_TtC12SimulatorKit24SimDeviceLegacyHIDClient");
    if (!crownMessage || !kind) return @"SimulatorKit has no crown";
    NSError *error = nil;
    id<Sim> context = [(id<Sim>)objc_getClass("SimServiceContext") sharedServiceContextForDeveloperDir:dir error:&error];
    id device = [[context defaultDeviceSetWithError:&error] devicesByUDID][[[NSUUID alloc] initWithUUIDString:udid]];
    client = device ? [(id<LegacyHID>)[kind alloc] initWithDevice:device error:&error] : nil;
    if (!client) return error.localizedDescription ?: @"no HID client for the crown";
  }
  dispatch_queue_t queue = dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0);
  for (long i = 0; i < count; i++) {
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    __block NSError *failed = nil;
    [client sendWithMessage:crownMessage(delta)
               freeWhenDone:YES
            completionQueue:queue
                 completion:^(NSError *e) {
                   failed = e;
                   dispatch_semaphore_signal(done);
                 }];
    if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC))) return @"the crown's turn went unanswered";
    if (failed) return failed.localizedDescription;
    // a person's turn comes in steps a frame apart
    usleep(16000);
  }
  return nil;
}

// What is down now, let go of when the helper ends, however it ends (its stdin closed, or a SIGTERM in the middle of a
// request): a daemon that kept a key or a finger down for a client gone would hold it for the next. Nothing is sent
// once that is done.
static os_unfair_lock gHeldLock = OS_UNFAIR_LOCK_INIT;
static NSMutableSet<NSArray<NSNumber *> *> *gHeldKeys; // [page, usage]
static NSDictionary *gFinger;                          // the last event of a touch not ended
static BOOL gEnded;

static void postTouch(NSDictionary *e, uint64_t phase) {
  xpc_object_t payload = xpc_dictionary_create(NULL, NULL, 0);
  xpc_dictionary_set_value(payload, "pointOne", point([e[@"x"] doubleValue], [e[@"y"] doubleValue]));
  if (e[@"x2"]) xpc_dictionary_set_value(payload, "pointTwo", point([e[@"x2"] doubleValue], [e[@"y2"] doubleValue]));
  xpc_dictionary_set_uint64(payload, "eventType", phase);
  xpc_dictionary_set_uint64(payload, "edge", 0);
  xpc_dictionary_set_uint64(payload, "target", gTarget);
  xpc_connection_send_message(gConnection, message("IndigoDigitizerEvent", payload, false));
}

static void postKeyState(uint64_t page, uint64_t usage, uint64_t state) {
  xpc_object_t payload = xpc_dictionary_create(NULL, NULL, 0);
  if (page != 7) xpc_dictionary_set_uint64(payload, "usagePage", page);
  xpc_dictionary_set_uint64(payload, "usageCode", usage);
  xpc_dictionary_set_uint64(payload, "state", state);
  xpc_connection_send_message(gConnection, message(page == 7 ? "IndigoKeyboardButtonEvent" : "IndigoButtonEvent", payload, false));
}

// [{p: 0 start, 1 move, 2 end; x, y, x2?, y2? normalized; at: ms from the first}], on the display `target` names
// `quick`: a person's finger in a live window, where the next move is the proof, not a round trip
static NSString *sendTouches(NSArray<NSDictionary *> *events, uint64_t target, BOOL quick) {
  os_unfair_lock_lock(&gHeldLock);
  // a finger still down ends on the display it came down on
  if (!gFinger) gTarget = target;
  os_unfair_lock_unlock(&gHeldLock);
  uint64_t start = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
  for (NSDictionary *e in events) {
    uint64_t due = start + (uint64_t)([e[@"at"] doubleValue] * NSEC_PER_MSEC);
    uint64_t now = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    if (due > now) usleep((useconds_t)((due - now) / 1000));
    uint64_t phase = [e[@"p"] unsignedLongLongValue];
    os_unfair_lock_lock(&gHeldLock);
    if (!gEnded) {
      postTouch(e, phase);
      gFinger = phase == 2 ? nil : e;
    }
    os_unfair_lock_unlock(&gHeldLock);
  }
  return quick || barrier(2000) ? nil : @"dtuhidd did not answer after the touches";
}

// A key of a keyboard (page 7) or a hardware button (another page) going down (1) or up (2).
static void sendKeyState(uint64_t page, uint64_t usage, uint64_t state) {
  os_unfair_lock_lock(&gHeldLock);
  if (!gEnded) {
    postKeyState(page, usage, state);
    NSArray<NSNumber *> *key = @[@(page), @(usage)];
    if (state == 1) [gHeldKeys addObject:key];
    else [gHeldKeys removeObject:key];
  }
  os_unfair_lock_unlock(&gHeldLock);
}

// Each key still down goes up, and a finger still down ends where it is, as a person's lifted would; once. A second
// caller (the end of stdin and a SIGTERM together) waits for the first, so that the process ends after the sends.
static void letGo(void) {
  os_unfair_lock_lock(&gHeldLock);
  if (!gEnded) {
    gEnded = YES;
    for (NSArray<NSNumber *> *key in gHeldKeys) postKeyState(key[0].unsignedLongLongValue, key[1].unsignedLongLongValue, 2);
    if (gFinger) postTouch(gFinger, 2);
    if (gHeldKeys.count || gFinger) {
      fprintf(stderr, "let go of %lu keys and %d fingers it held\n", (unsigned long)gHeldKeys.count, gFinger ? 1 : 0);
      // the sends go out in order: an answer after them is their delivery, and an end waits no first answer's while
      barrierOn(gConnection, kService, 500);
    }
  }
  os_unfair_lock_unlock(&gHeldLock);
}

// One press, with the keyboard's `modifiers` held during it.
static NSString *sendKey(uint64_t page, uint64_t usage, NSArray<NSNumber *> *modifiers) {
  for (NSNumber *m in modifiers) sendKeyState(7, m.unsignedLongLongValue, 1);
  sendKeyState(page, usage, 1);
  usleep(40000);
  sendKeyState(page, usage, 2);
  for (NSNumber *m in modifiers.reverseObjectEnumerator) sendKeyState(7, m.unsignedLongLongValue, 2);
  return barrier(2000) ? nil : @"dtuhidd did not answer after the key";
}

// A simulator reads a key by the language its keyboard had as an app last saw it come with a type new to the app: a
// language given with the type before, as Simulator.app gives it each time, is not read, and a simulator switched to
// Turkish and started again reads a US Shift-2 as '. Here the keyboard comes with one type of ours, which the app sees
// by a Shift, then with the other, which it has not: it builds its layout anew, from the language given.
static const unsigned char kOurTypes[2] = {40, 58}; // two the Mac takes for ANSI, as a US keyboard is; neither is Simulator.app's
static unsigned gTurn;

static NSString *giveKeyboard(NSString *language) {
  if (![(NSObject *)gDevice respondsToSelector:@selector(setKeyboardLanguage:error:)] ||
      ![(NSObject *)gDevice respondsToSelector:@selector(setHardwareKeyboardEnabled:keyboardType:error:)])
    return @"this Xcode's CoreSimulator gives a keyboard no language";
  NSError *error = nil;
  if (![gDevice setKeyboardLanguage:language error:&error]) return error.localizedDescription ?: @"the keyboard took no language";
  // it reaches the simulator after the call returns: a layout built at once went by the language before, four of four,
  // and none of twelve built 300 ms or more after
  usleep(600000);
  for (unsigned i = 0; i < 2; i++) {
    unsigned char type = kOurTypes[(gTurn + i) % 2];
    if (![gDevice setHardwareKeyboardEnabled:NO keyboardType:type error:&error] || ![gDevice setHardwareKeyboardEnabled:YES keyboardType:type error:&error])
      return error.localizedDescription ?: @"the keyboard did not connect again";
    sendKeyState(7, 0xe1, 1);
    sendKeyState(7, 0xe1, 2);
    usleep(200000);
  }
  gTurn++;
  return nil;
}

// Simulator.app's own setting, as a device's or the app's: unset is on.
static BOOL simulatorSets(NSString *key, NSString *udid) {
  NSDictionary *devices = CFBridgingRelease(CFPreferencesCopyAppValue(CFSTR("DevicePreferences"), CFSTR("com.apple.iphonesimulator")));
  NSDictionary *own = [devices isKindOfClass:NSDictionary.class] ? devices[udid] : nil;
  id set = ([own isKindOfClass:NSDictionary.class] ? own[key] : nil) ?: CFBridgingRelease(CFPreferencesCopyAppValue((__bridge CFStringRef)key, CFSTR("com.apple.iphonesimulator")));
  return ![set respondsToSelector:@selector(boolValue)] || [set boolValue];
}

// The window sends where a Mac's key is, which the simulator reads by its keyboard's language: given the Mac's, as
// Simulator.app's "Use the Same Keyboard Language as macOS" means to, unless a person turned that or the hardware
// keyboard off there. Every English source names "en", which a simulator reads as US: a text typed as keys is given it.
static NSString *gGiven;
static NSString *keyboardFor(NSString *udid, BOOL text) {
  if (!simulatorSets(@"EnableKeyboardSync", udid) || !simulatorSets(@"ConnectHardwareKeyboard", udid)) return nil;
  NSString *language = @"en";
  if (!text) {
    TISInputSourceRef source = TISCopyCurrentKeyboardInputSource();
    if (!source) return nil;
    NSArray *languages = (__bridge NSArray *)TISGetInputSourceProperty(source, kTISPropertyInputSourceLanguages);
    language = [languages.firstObject copy];
    CFRelease(source);
  }
  if (![language isKindOfClass:NSString.class] || [language isEqual:gGiven]) return nil;
  // once a language, given or not: one that could not be would hold each run of keys a second
  gGiven = language;
  return giveKeyboard(language);
}

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 2) fail(@"usage: SimHID <udid>");
    NSString *udid = @(argv[1]);
    gConnection = connectTo(udid, kService);
    gHeldKeys = [NSMutableSet set];
    // the host ends a helper by closing its stdin and a SIGTERM at once, which may come inside a request
    signal(SIGTERM, SIG_IGN);
    static dispatch_source_t term;
    term = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, SIGTERM, 0, dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0));
    dispatch_source_set_event_handler(term, ^{
      letGo();
      exit(0);
    });
    dispatch_resume(term);
    char *line = NULL;
    size_t capacity = 0;
    while (getline(&line, &capacity, stdin) > 0) {
      @autoreleasepool {
        NSDictionary *q = [NSJSONSerialization JSONObjectWithData:[NSData dataWithBytesNoCopy:line length:strlen(line) freeWhenDone:NO] options:0 error:NULL];
        NSString *op = q[@"op"];
        NSString *error = nil;
        uint64_t t0 = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
        if ([op isEqual:@"ping"]) error = barrier([q[@"timeoutMs"] longLongValue] ?: 4000) ? nil : @"dtuhidd did not answer";
        else if ([op isEqual:@"touch"]) error = sendTouches(q[@"events"], [q[@"target"] unsignedLongLongValue], [q[@"quick"] boolValue]);
        else if ([op isEqual:@"hingeReady"]) error = vendorReady(udid);
        else if ([op isEqual:@"hinge"]) error = sendHinge(udid, [q[@"degrees"] doubleValue]);
        else if ([op isEqual:@"crown"]) error = sendCrown(udid, [q[@"delta"] doubleValue], [q[@"count"] longValue] ?: 1);
        else if ([op isEqual:@"keyState"]) sendKeyState([q[@"page"] unsignedLongLongValue], [q[@"usage"] unsignedLongLongValue], [q[@"state"] unsignedLongLongValue]);
        else if ([op isEqual:@"key"]) error = sendKey([q[@"page"] unsignedLongLongValue], [q[@"usage"] unsignedLongLongValue], q[@"modifiers"]);
        else if ([op isEqual:@"keyboard"]) error = keyboardFor(udid, [q[@"text"] boolValue]);
        else if ([op isEqual:@"keyboardLanguage"]) {
          // as Simulator.app gives one, for a test of the window's keys against it
          error = giveKeyboard(q[@"language"]);
          gGiven = nil;
        } else error = @"unknown request";
        NSMutableDictionary *a = [@{@"id": q[@"id"] ?: @0,
                                    @"ok": @(error == nil),
                                    @"ms": @((clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - t0) / 1000000)} mutableCopy];
        if (error) a[@"error"] = error;
        NSData *out = [NSJSONSerialization dataWithJSONObject:a options:0 error:NULL];
        fwrite(out.bytes, 1, out.length, stdout);
        fputc('\n', stdout);
        fflush(stdout);
      }
    }
    free(line);
    letGo();
  }
  return 0;
}
