// A Mac process that prints when a booted simulator's screen presents a new frame, one line each, in ms since the epoch:
// CoreSimulator calls back on each present, and a still screen presents nothing, so these are the frames something drew.
// It starts nothing in the simulator and reads nothing of the picture. It ends with its stdin. Private API, loaded at
// run time; selector names follow idb's public headers (see THIRD_PARTY_NOTICES).
#import <Foundation/Foundation.h>
#import <dlfcn.h>
#import <objc/runtime.h>

@protocol Sim
+ (id)sharedServiceContextForDeveloperDir:(NSString *)dir error:(NSError **)error;
- (id)defaultDeviceSetWithError:(NSError **)error;
- (NSDictionary *)devicesByUDID;
- (id)io;
- (NSArray *)ioPorts;
- (id)descriptor;
- (void)enumerateScreensWithCompletionQueue:(dispatch_queue_t)queue completionHandler:(void (^)(NSArray *, NSError *))handler;
- (void)registerScreenCallbacksWithUUID:(NSUUID *)uuid callbackQueue:(dispatch_queue_t)queue frameCallback:(void (^)(void))frame surfacesChangedCallback:(void (^)(id, id))surfaces propertiesChangedCallback:(void (^)(id))properties;
- (void)unregisterScreenCallbacksWithUUID:(NSUUID *)uuid;
@end

static void fail(NSString *why) {
  fprintf(stderr, "%s\n", why.UTF8String);
  exit(3);
}

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc < 2) fail(@"usage: SimPresents <udid>");
    dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW);
    Class contextClass = objc_getClass("SimServiceContext");
    if (!contextClass) fail(@"CoreSimulator is missing");
    NSError *error = nil;
    id<Sim> context = [(id<Sim>)contextClass sharedServiceContextForDeveloperDir:NSProcessInfo.processInfo.environment[@"DEVELOPER_DIR"] error:&error];
    NSUUID *udid = [[NSUUID alloc] initWithUUIDString:@(argv[1])];
    id<Sim> device = udid ? [[context defaultDeviceSetWithError:&error] devicesByUDID][udid] : nil;
    if (!device) fail(@"no such simulator");
    NSUUID *uuid = NSUUID.UUID;
    dispatch_queue_t queue = dispatch_queue_create("presents", DISPATCH_QUEUE_SERIAL);
    // a device may report several screens, as a foldable's two: each present of any is a frame drawn
    for (id<Sim> port in [[device io] ioPorts]) {
      id<Sim> descriptor = [port descriptor];
      if (![(id)descriptor respondsToSelector:@selector(enumerateScreensWithCompletionQueue:completionHandler:)]) continue;
      [descriptor enumerateScreensWithCompletionQueue:queue
                                    completionHandler:^(NSArray *screens, __unused NSError *e) {
                                      for (id<Sim> screen in screens) {
                                        if (![(id)screen respondsToSelector:@selector(registerScreenCallbacksWithUUID:callbackQueue:frameCallback:surfacesChangedCallback:propertiesChangedCallback:)]) continue;
                                        [screen registerScreenCallbacksWithUUID:uuid
                                            callbackQueue:queue
                                            frameCallback:^{
                                              printf("%.1f\n", NSDate.date.timeIntervalSince1970 * 1000);
                                              fflush(stdout);
                                            }
                                            surfacesChangedCallback:^(__unused id surface, __unused id masked) {}
                                            propertiesChangedCallback:^(__unused id properties){}];
                                      }
                                    }];
    }
    // ends with its stdin, as its parent does
    dispatch_source_t input = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, STDIN_FILENO, 0, queue);
    dispatch_source_set_event_handler(input, ^{
      char buffer[256];
      if (read(STDIN_FILENO, buffer, sizeof buffer) <= 0) exit(0);
    });
    dispatch_resume(input);
    dispatch_main();
  }
}
