// The welcome's stage in the first empty room, kept behind with its hub: its movie read off the main thread and the end at
// once for a person who asked for less motion, its word centred alone or with the dragon beside it at the room's sizes,
// and taken to the middle in a quarter second where the movie shows no dragon after the word was drawn.
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestTestsPage.h"
#import "ToolRows.h"
#import "WelcomeStage.h"
#import <AVFoundation/AVFoundation.h>

/// With its movie, as a hub's parent names one. Asked for less motion, it is the end: no player, the word lit whole, and
/// nothing animated. With motion the three things stand in the pass that put it in the room, before the movie is read,
/// which is off the main thread: its player comes later.
static void checkMovie(NSString *_Nullable fixtures) {
  NSString *still = @"welcome: asked for less motion it is the end at once, with no player and nothing that moves";
  NSString *moving = @"welcome: its three steps stand before its movie is read, which the main thread does not wait for";
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  if (!movie) {
    for (NSString *name in @[still, moving]) MVSkip(name, @"no movie beside the fixtures");
    return;
  }
  MVResetFirstRun();
  MVWelcomeMovie(movie);
  MVHoldStill(YES);
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, YES)}];
  // the movie's frame is read off the main thread, the first time in the process too
  double stillHeld = MVLongestHold(0.1, ^{ [hub openWelcome:nil]; }, nil);
  NSView *page = hub.welcomePage;
  MVWelcomeStage *stage = [page valueForKey:@"_stage"];
  NSView *steps = [page valueForKey:@"_steps"];
  BOOL stood = MVWelcomeStepsStand(hub);
  CALayer *dragon = [stage valueForKey:@"_dragon"], *art = [stage valueForKey:@"_art"];
  CAGradientLayer *sweep = [stage valueForKey:@"_sweep"];
  [hub.room.window layoutIfNeeded];
  double placed = art.position.x;
  // its still is the movie's last frame, which comes when it is read, where the dragon was placed to stand
  BOOL drawn = MVPumpUntil(10, ^BOOL {
    return dragon.contents != nil;
  });
  [hub.room.window layoutIfNeeded];
  BOOL inPlace = drawn && art.position.x == placed && ![[stage valueForKey:@"_alone"] boolValue];
  NSUInteger moved = sweep.animationKeys.count + steps.layer.animationKeys.count + [[stage valueForKey:@"_glow"] animationKeys].count + [[stage valueForKey:@"_dim"] animationKeys].count;
  BOOL ended = ![stage valueForKey:@"_player"] && ![dragon isKindOfClass:AVPlayerLayer.class] && [sweep.locations isEqual:@[@0, @1, @1]] && (!steps.layer || steps.layer.opacity == 1);
  MVCheck(still, stood && ended && !moved, [NSString stringWithFormat:@"steps at once %d, the end %d, animations %lu, the dragon's still drawn %d", stood, ended, (unsigned long)moved, drawn]);
  [hub skipWelcome:nil];
  MVPump(0.3);
  MVHoldStill(NO);
  [hub openWelcome:nil];
  // the page stands in a pass after the room makes way for it: each looked at as it ends, the first with the steps
  for (int pass = 0; pass < 1000 && !MVWelcomeStepsStand(hub); pass++) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.001, true);
  stage = [hub.welcomePage valueForKey:@"_stage"];
  stood = MVWelcomeStepsStand(hub);
  BOOL waited = [stage valueForKey:@"_player"] != nil;
  BOOL plays = MVPumpUntil(10, ^BOOL {
    return [stage valueForKey:@"_player"] != nil;
  });
  MVCheck(moving, stood && !waited && plays, [NSString stringWithFormat:@"steps at once %d, a player in the opening pass %d, a player later %d", stood, waited, plays]);
  [hub skipWelcome:nil];
  MVPump(0.3);
  double movingHeld = MVLongestHold(1, ^{ [hub openWelcome:nil]; }, nil);
  [hub skipWelcome:nil];
  MVPump(0.3);
  MVCheck(@"welcome: with its movie no pass of its begin holds the main thread 100 ms, still or moving, and its still comes where the dragon was placed", stillHeld < 100 && movingHeld < 100 && inPlace, [NSString stringWithFormat:@"still %.1f ms, moving %.1f ms of the main thread's CPU, the still in place %d", stillHeld, movingHeld, inPlace]);
  MVWelcomeMovie(nil);
  MVResetFirstRun();
}

@interface MVWelcomeStage (Alone)
- (void)alone:(NSUInteger)showing;
@end

/// A movie that shows no dragon after the word was drawn: the word goes to the room's middle in a quarter second, and at
/// once where less motion is asked.
static void checkAloneLate(NSString *_Nullable fixtures) {
  NSString *name = @"welcome: a movie that shows no dragon after its word was drawn takes the word to the middle in a quarter second, at once with less motion";
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  if (!movie) return MVSkip(name, @"no movie beside the fixtures");
  MVResetFirstRun();
  MVWelcomeMovie(movie);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL right = YES;
  for (NSNumber *still in @[@NO, @YES]) {
    MVHoldStill(still.boolValue);
    MVHub *hub = MVOpenHub(NO);
    [hub show:@{@"devices": @[],
                @"kinds": MVTestKinds(YES, YES)}];
    [hub openWelcome:nil];
    MVPump(0.2);
    [hub.room.window layoutIfNeeded];
    MVWelcomeStage *stage = [hub.welcomePage valueForKey:@"_stage"];
    CALayer *art = [stage valueForKey:@"_art"];
    double before = art.position.x;
    [stage alone:[[stage valueForKey:@"_showing"] unsignedIntegerValue]];
    [hub.room.window layoutIfNeeded];
    CAAnimation *glide = [art animationForKey:@"position"];
    BOOL moved = art.position.x != before, timed = still.boolValue ? glide == nil : fabs(glide.duration - 0.25) < 0.01;
    right = right && moved && timed;
    [said addObject:[NSString stringWithFormat:@"%@: from %.1f to %.1f, %@", still.boolValue ? @"still" : @"moving", before, art.position.x, glide ? [NSString stringWithFormat:@"in %.2f s", glide.duration] : @"at once"]];
    [hub skipWelcome:nil];
    MVPump(0.3);
  }
  MVHoldStill(NO);
  MVWelcomeMovie(nil);
  MVResetFirstRun();
  MVCheck(name, right, [said componentsJoinedByString:@"; "]);
}

/// The standing dragon's left and right on the stage, in its points, by what has any alpha in the frame its still is.
static BOOL dragonAcross(NSURL *movie, double *left, double *right) {
  AVAssetImageGenerator *frames = [AVAssetImageGenerator assetImageGeneratorWithAsset:[AVURLAsset assetWithURL:movie]];
  frames.requestedTimeToleranceBefore = frames.requestedTimeToleranceAfter = kCMTimeZero;
  __block CGImageRef last = NULL;
  __block BOOL came = NO;
  [frames generateCGImageAsynchronouslyForTime:CMTimeMakeWithSeconds(MVWelcomeStill, 600)
                             completionHandler:^(CGImageRef image, __unused CMTime at, __unused NSError *error) {
                               if (image) CGImageRetain(image);
                               dispatch_async(dispatch_get_main_queue(), ^{
                                 last = image;
                                 came = YES;
                               });
                             }];
  MVPumpUntil(5, ^BOOL {
    return came;
  });
  if (!last) return NO;
  size_t wide = CGImageGetWidth(last), high = CGImageGetHeight(last);
  NSMutableData *pixels = [NSMutableData dataWithLength:wide * high * 4];
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef context = CGBitmapContextCreate(pixels.mutableBytes, wide, high, 8, wide * 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
  CGContextDrawImage(context, CGRectMake(0, 0, wide, high), last);
  const uint8_t *at = pixels.bytes;
  long from = -1, to = -1;
  for (size_t i = 0; i < wide * high; i++)
    if (at[i * 4 + 3] > 8) {
      long x = (long)(i % wide);
      if (from < 0 || x < from) from = x;
      if (x > to) to = x;
    }
  CGContextRelease(context);
  CGColorSpaceRelease(space);
  CGImageRelease(last);
  *left = from * MVWelcomeWide / wide;
  *right = (to + 1) * MVWelcomeWide / wide;
  return from >= 0;
}

/// Where a point of one of the stage's layers stands across the window.
static double windowX(MVWelcomeStage *stage, CALayer *layer, double x) {
  return [stage convertPoint:NSMakePoint([layer convertPoint:CGPointMake(x, 0) toLayer:stage.layer].x, 0) toView:nil].x;
}

/// The word alone with no dragon, and the dragon and its word as one, centred over the steps at both sizes the room has.
static void checkCentred(NSString *_Nullable fixtures) {
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  double left = 0, right = 0;
  BOOL across = movie && dragonAcross(movie, &left, &right);
  NSMutableDictionary<NSString *, NSMutableArray<NSString *> *> *off = [@{@"alone": [NSMutableArray array], @"dragon": [NSMutableArray array]} mutableCopy];
  for (NSValue *size in @[[NSValue valueWithSize:NSMakeSize(1240, 820)], [NSValue valueWithSize:NSMakeSize(520, 520)]])
    for (NSString *shown in across ? @[@"alone", @"dragon"] : @[@"alone"]) {
      MVResetFirstRun();
      MVWelcomeMovie([shown isEqual:@"dragon"] ? movie : nil);
      MVHub *hub = MVOpenHub(NO);
      [hub.room.window setContentSize:size.sizeValue];
      [hub show:@{@"devices": @[],
                  @"kinds": MVTestKinds(YES, YES)}];
      [hub openWelcome:nil];
      MVPump(0.3);
      [hub.room.window layoutIfNeeded];
      MVWelcomeStage *stage = [hub.welcomePage valueForKey:@"_stage"];
      NSView *steps = [hub.welcomePage valueForKey:@"_steps"];
      CALayer *word = [stage valueForKey:@"_dim"], *dragon = [stage valueForKey:@"_dragon"];
      double from = windowX(stage, word, 0), to = windowX(stage, word, word.bounds.size.width);
      if ([shown isEqual:@"dragon"]) {
        from = MIN(from, windowX(stage, dragon, left));
        to = MAX(to, windowX(stage, dragon, right));
      }
      double middle = [steps convertPoint:NSMakePoint(NSMidX(steps.bounds), 0) toView:nil].x;
      [off[shown] addObject:[NSString stringWithFormat:@"%.0f: %.2f", size.sizeValue.width, (from + to) / 2 - middle]];
      [hub skipWelcome:nil];
      [hub.room.window orderOut:nil];
    }
  MVWelcomeMovie(nil);
  MVResetFirstRun();
  BOOL (^within)(NSArray<NSString *> *) = ^BOOL(NSArray<NSString *> *said) {
    for (NSString *one in said)
      if (fabs([one componentsSeparatedByString:@": "][1].doubleValue) >= 1) return NO;
    return said.count == 2;
  };
  MVCheck(@"welcome: with no dragon its word stands centred over its steps, at the room's large size and its small", within(off[@"alone"]), [off[@"alone"] componentsJoinedByString:@", "]);
  if (!across) return MVSkip(@"welcome: the dragon and its word stand centred as one over its steps", @"no movie beside the fixtures");
  MVCheck(@"welcome: the dragon and its word stand centred as one over its steps, at the room's large size and its small", within(off[@"dragon"]), [NSString stringWithFormat:@"%@; the dragon from %.1f to %.1f", [off[@"dragon"] componentsJoinedByString:@", "], left, right]);
}

/// The first empty room: the dragon as the welcome leaves it, in the place of a phone's symbol, whose room is kept until
/// it is read, so that no button moves under a pointer. It makes way for a device, and with no movie the symbol stands.
static void checkFace(NSString *_Nullable fixtures) {
  NSString *name = @"room: with no device yet the dragon stands over what to do, whole and still, its place kept until it is read; one to choose, or no movie, has a symbol";
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  if (!movie) return MVSkip(name, @"no movie beside the fixtures");
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSURL *shown in @[movie, [movie URLByAppendingPathExtension:@"none"]]) {
    BOOL there = shown == movie;
    MVWelcomeMovie(there ? shown : nil);
    MVHub *hub = MVOpenHub(NO);
    NSView *page = hub.room.window.contentView, *mark = [hub valueForKey:@"_mark"], *start = [hub valueForKey:@"_start"];
    void (^stands)(NSArray *) = ^(NSArray *devices) {
      [hub show:@{@"devices": devices,
                  @"kinds": MVTestKinds(YES, YES)}];
      [hub.room.window layoutIfNeeded];
    };
    stands(@[]);
    NSView *dragon = MVViewNamed(page, @"roomDragon");
    BOOL face = dragon && !dragon.isHiddenOrHasHiddenAncestor;
    if (face != there || mark.isHiddenOrHasHiddenAncestor != there) [wrong addObject:[NSString stringWithFormat:@"movie %d: dragon %d, symbol hidden %d", there, face, mark.isHiddenOrHasHiddenAncestor]];
    if (there) {
      NSRect at = [start convertRect:start.bounds toView:nil];
      BOOL read = MVPumpUntil(10, ^BOOL {
        return dragon.layer.contents != nil;
      });
      [hub.room.window layoutIfNeeded];
      CGImageRef image = (__bridge CGImageRef)dragon.layer.contents;
      double wide = read ? CGImageGetWidth(image) : 0, high = read ? CGImageGetHeight(image) : 0;
      // cut to the dragon itself, as far across as it stands on the stage, and drawn whole
      double left = 0, right = 0;
      dragonAcross(movie, &left, &right);
      if (!read || fabs(wide / (right - left) - 2) > 0.1 || NSHeight(dragon.frame) != 96 || ![dragon.layer.contentsGravity isEqual:kCAGravityResizeAspect]) [wrong addObject:[NSString stringWithFormat:@"read %d, %.0fx%.0f in %@", read, wide, high, NSStringFromRect(dragon.frame)]];
      if (!NSEqualRects(at, [start convertRect:start.bounds toView:nil]) || dragon.layer.animationKeys.count) [wrong addObject:@"it moved"];
    }
    stands(@[MVHubDevice(@"off", @"simulator", @"stopped")]);
    if (!dragon.isHiddenOrHasHiddenAncestor || mark.isHiddenOrHasHiddenAncestor) [wrong addObject:@"with a device to choose"];
    [hub.room.window orderOut:nil];
  }
  MVWelcomeMovie(nil);
  MVCheck(name, !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// The dragon beside a verdict of Tests, in each of the two places that say one: with a good one alone, as high as its two
/// lines, drawn and still. One that is bad, was stopped or could not be told has none, as it would look glad of it.
static void checkVerdictDragon(NSString *_Nullable fixtures) {
  NSString *name = @"tests: the dragon stands still beside a verdict that is good, and beside no other";
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  if (!movie) return MVSkip(name, @"no movie beside the fixtures");
  MVWelcomeMovie(movie);
  MVTestsPane *tests = [MVTestsPane new];
  tests.devices = @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  [tests fillDevice:tests.devices.firstObject];
  [tests chooseApp:@"com.acme.shop" folder:@"/flows"];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^look)(NSString *, NSView *, BOOL) = ^(NSString *what, NSView *in, BOOL good) {
    NSView *dragon = MVViewNamed(in, @"verdictDragon");
    BOOL stands = dragon && !dragon.isHiddenOrHasHiddenAncestor;
    if (stands != good) return [wrong addObject:[NSString stringWithFormat:@"%@: stands %d", what, stands]];
    if (!good) return;
    BOOL drawn = MVPumpUntil(10, ^BOOL { return dragon.layer.contents != nil; });
    [tests layoutSubtreeIfNeeded];
    if (!drawn || NSHeight(dragon.frame) != 32 || dragon.layer.animationKeys.count) [wrong addObject:[NSString stringWithFormat:@"%@: drawn %d, %@, moves %@", what, drawn, NSStringFromRect(dragon.frame), dragon.layer.animationKeys]];
  };
  tests.frame = NSMakeRect(0, 0, 700, 800);
  [tests openPage:@"run"];
  [tests showResults:@{@"rows": @[],
                       @"flows": @{@"count": @4}}];
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  for (NSArray *run in @[@[@"passed", @YES, @{@"code": @0}], @[@"failed", @NO, @{@"code": @1,
                                                                                 @"count": @{@"passed": @3, @"failed": @1, @"all": @4}}],
                         @[@"stopped", @NO, @{@"code": @0,
                                              @"stopped": @YES}],
                         @[@"on a retry", @NO, @{@"code": @0,
                                                 @"count": @{@"flaky": @1}}],
                         @[@"not judged", @NO, @{@"code": @3}], @[@"passed again", @YES, @{@"code": @0}]]) {
    [tests heard:@{@"name": @"flows",
                   @"started": @YES,
                   @"command": @"appdyno test"}];
    NSView *row = [tests.toolRows rowNamed:@"flows"].view;
    look([run[0] stringByAppendingString:@", as it runs"], row, NO);
    NSMutableDictionary *ended = [@{@"name": @"flows"} mutableCopy];
    [ended addEntriesFromDictionary:run[2]];
    [tests heard:ended];
    look(run[0], row, [run[1] boolValue]);
  }
  [tests openPage:@"slower"];
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  for (NSArray *verdict in @[@[@"slower", @NO], @[@"faster", @YES], @[@"other", @NO], @[@"same", @YES], @[@"undecided", @NO]]) {
    [tests showResults:@{@"rows": @[],
                         @"compared": @{@"app": @"com.acme.shop", @"measure": @"launch", @"stands": @"compared", @"verdict": verdict[0], @"before": @812, @"now": @640, @"unit": @"ms"}}];
    MVPump(0.05);
    look(verdict[0], MVViewNamed(tests, @"testsAnswer"), [verdict[1] boolValue]);
  }
  MVWelcomeMovie(nil);
  MVCheck(name, !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

void MVCheckWelcomeStage(NSString *fixtures) {
  checkFace(fixtures);
  checkVerdictDragon(fixtures);
  checkMovie(fixtures);
  checkCentred(fixtures);
  checkAloneLate(fixtures);
}
