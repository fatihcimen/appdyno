// The first run in the hub's room, kept behind with its hub: the room's own button by what this Mac holds, each step
// ticked by where it was done, the welcome standing once in the first empty room with its three steps there from the
// start, each a real click that takes the hub where it says, Skip, Help → Welcome over a device that stays chosen, the
// end at once for a person who asked for less motion, and Turkish down to what VoiceOver says of a button. Each sets the
// first run it needs: nothing here hangs on what this Mac's defaults met.
#import "Defaults.h"
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "WelcomeStage.h"
#import "Words.h"
#import <AVFoundation/AVFoundation.h>

NSURL *MVTestWelcomeMovie(NSString *fixtures) {
  NSString *movie = [fixtures.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"welcome.mov"];
  return movie && [NSFileManager.defaultManager fileExistsAtPath:movie] ? [NSURL fileURLWithPath:movie] : nil;
}

static NSArray<NSString *> *stepNames(void) {
  return @[@"welcomeFirst", @"welcomeClients", @"welcomePrompts"];
}

/// A simulator as the hub's list has it: one made lean says so, and when it was made.
static NSDictionary *simulator(NSString *name, NSString *state, BOOL lean, double made) {
  NSMutableDictionary *device = [@{@"id": name, @"serial": name, @"kind": @"simulator", @"state": state, @"name": [name stringByAppendingString:@" (iOS 27.2)"], @"platform": @"ios", @"detail": @""} mutableCopy];
  if (lean) device[@"lean"] = @YES;
  if (made) device[@"made"] = @(made);
  return device;
}

/// What this Mac can make, as the list says it: a kind that cannot says why.
static NSArray *kinds(BOOL simulators, BOOL emulators) {
  return @[simulators ? @{@"kind": @"simulator"} : @{@"kind": @"simulator", @"problem": @"no-xcode"},
           emulators ? @{@"kind": @"emulator"} : @{@"kind": @"emulator", @"problem": @"no-sdk"}];
}

static NSButton *control(MVHub *hub, NSString *name) {
  return MVFindControl(hub.room.window.contentView, name);
}

static BOOL stepsStand(MVHub *hub) {
  for (NSString *name in stepNames()) {
    NSButton *step = control(hub, name);
    if (!step || step.isHiddenOrHasHiddenAncestor) return NO;
  }
  return YES;
}

static NSArray<NSString *> *ticks(MVHub *hub) {
  return [[hub startedItems:@[] detailed:NO] valueForKey:@"state"];
}

static BOOL sheetStands(MVHub *hub) {
  // it comes a few passes after it is asked for
  BOOL stood = MVPumpUntil(5, ^BOOL {
    return hub.room.window.attachedSheet != nil;
  });
  if (stood) [hub.room.window endSheet:hub.room.window.attachedSheet];
  MVPump(0.2);
  return stood;
}

/// The room's button with nothing chosen, by what this Mac holds, each by a real click: the newest of the simulators made
/// lean and shut down started, not one made anew; else a new simulator; else a new emulator; else a phone connected.
static void checkPrimary(void) {
  NSMutableArray<NSDictionary *> *emitted = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [emitted addObject:message];
  });
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSArray *three = @[simulator(@"iPhone 17", @"stopped", YES, 1000), simulator(@"iPhone 17 Pro", @"stopped", YES, 2000), simulator(@"iPhone Air", @"stopped", NO, 3000)];
  [hub show:@{@"devices": three, @"kinds": kinds(YES, YES)}];
  MVPump(0.2);
  NSButton *start = control(hub, @"start");
  MVCheck(@"room: with simulators made lean and shut down, its button starts the newest of them", [start.title isEqual:MVFormat(@"Start %@", @[@"iPhone 17 Pro"])], start.title);
  [emitted removeAllObjects];
  NSDictionary *clicked = MVClickControl(hub.room.window, start, @"start");
  MVPump(0.2);
  NSDictionary *asked = [emitted filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'start'"]].firstObject;
  MVCheck(@"room: and its click starts that one, with no sheet to make another", [clicked[@"isIt"] boolValue] && [asked[@"id"] isEqual:@"iPhone 17 Pro"] && !hub.room.window.attachedSheet, [NSString stringWithFormat:@"%@ %@", clicked, emitted]);
  [hub show:@{@"devices": @[three[2]],
              @"kinds": kinds(YES, YES)}];
  MVPump(0.2);
  MVCheck(@"room: with none made lean, it makes a new simulator", [start.title isEqual:MVWord(@"New Simulator…")], start.title);
  MVClickControl(hub.room.window, start, @"start");
  MVCheck(@"room: and its click asks what to make", sheetStands(hub), nil);
  [hub show:@{@"devices": @[three[2]],
              @"kinds": kinds(NO, YES)}];
  MVPump(0.2);
  MVCheck(@"room: where Xcode makes none, it makes a new emulator", [start.title isEqual:MVWord(@"New Emulator…")], start.title);
  MVClickControl(hub.room.window, start, @"start");
  MVCheck(@"room: and its click asks what to make", sheetStands(hub), nil);
  [hub show:@{@"devices": @[three[2]],
              @"kinds": kinds(NO, NO)}];
  MVPump(0.2);
  MVCheck(@"room: where this Mac makes neither, it connects a phone, said once", [start.title isEqual:MVWord(@"Connect a Phone")] && control(hub, @"roomPhone").isHiddenOrHasHiddenAncestor, start.title);
  MVClickControl(hub.room.window, start, @"start");
  MVPump(0.3);
  MVCheck(@"room: and its click goes to Connect a Phone", [hub.placeShown isKindOfClass:MVConnectPane.class], nil);
  MVHub *other = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [other show:@{@"devices": @[],
                @"kinds": kinds(YES, YES)}];
  MVPump(0.2);
  NSButton *phone = control(other, @"roomPhone");
  BOOL there = phone && !phone.isHiddenOrHasHiddenAncestor;
  NSDictionary *went = MVClickControl(other.room.window, phone, @"roomPhone");
  MVPump(0.3);
  MVCheck(@"room: where its button makes a device, Connect a Phone is a click away beside it", there && [went[@"isIt"] boolValue] && [other.placeShown isKindOfClass:MVConnectPane.class], went.description);
  MVTapEmits(nil);
}

/// Each step ticked by what is so, wherever it was done, and kept done after.
static void checkTicks(void) {
  MVResetFirstRun();
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSDictionary *locked = @{@"id": @"P", @"serial": @"P", @"kind": @"phone", @"state": @"running", @"name": @"Test Phone", @"need": @"locked"};
  [hub show:@{@"devices": @[locked],
              @"kinds": kinds(YES, NO)}];
  MVPump(0.1);
  NSArray *none = @[@"now", @"later", @"later"];
  MVCheck(@"ticks: none at first; a phone that waits for a person runs no device yet", [ticks(hub) isEqual:none], ticks(hub).description);
  [hub show:@{@"devices": @[simulator(@"Ran", @"running", YES, 1)],
              @"kinds": kinds(YES, NO)}];
  MVCheck(@"ticks: a device that runs ticks the first, from the CLI, an agent or the app", [ticks(hub) isEqual:(@[@"done", @"now", @"later"])], ticks(hub).description);
  [hub show:@{@"devices": @[],
              @"kinds": kinds(YES, NO),
              @"started": @{@"client": @YES, @"tried": @NO}}];
  MVCheck(@"ticks: an AI client's call ticks the second, and a device shut down since stays ticked", [ticks(hub) isEqual:(@[@"done", @"done", @"now"])], ticks(hub).description);
  [hub show:@{@"devices": @[],
              @"kinds": kinds(YES, NO),
              @"started": @{@"client": @NO, @"tried": @YES}}];
  MVCheck(@"ticks: a prompt tried ticks the third, and the client taken out since stays ticked", [ticks(hub) isEqual:(@[@"done", @"done", @"done"])], ticks(hub).description);
  MVResetFirstRun();
}

/// Once, in a first run's empty room, a pass after the list: its steps there at once, the room's button its first, a device
/// that starts behind it ticked there, Skip to the room, and never again by itself.
static void checkStands(void) {
  MVResetFirstRun();
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub welcomeOnce];
  [hub show:@{@"devices": @[],
              @"kinds": kinds(YES, YES)}];
  BOOL waited = hub.welcomePage == nil;
  MVPump(0.3);
  MVCheck(@"welcome: a first run's empty room has it, a pass after the list, its three steps there at once", waited && hub.welcomePage && stepsStand(hub) && MVFirstRunMet(@"welcomed"), nil);
  NSButton *first = control(hub, @"welcomeFirst");
  MVCheck(@"welcome: its first step's button is the room's, with Return", [first.title isEqual:MVWord(@"New Simulator…")] && [first.keyEquivalent isEqual:@"\r"], first.title);
  MVCheck(@"welcome: and Connect a Phone under it, a click away", !control(hub, @"welcomePhone").isHiddenOrHasHiddenAncestor, nil);
  NSDictionary *ran = simulator(@"Ran", @"running", NO, 0);
  [hub show:@{@"devices": @[ran],
              @"kinds": kinds(YES, YES)}];
  MVPump(0.2);
  NSButton *clients = control(hub, @"welcomeClients");
  MVCheck(@"welcome: a device that starts behind it ticks its step there, and the next step takes Return", hub.welcomePage && !control(hub, @"welcomeFirst") && [clients.keyEquivalent isEqual:@"\r"], nil);
  NSDictionary *skipped = MVClickControl(hub.room.window, control(hub, @"welcomeSkip"), @"welcomeSkip");
  MVPump(0.3);
  MVCheck(@"welcome: Skip is a real click, and the room shows the device that runs", [skipped[@"isIt"] boolValue] && !hub.welcomePage && [hub.chosen isEqual:@"Ran"], hub.chosen);
  MVHub *again = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [again welcomeOnce];
  [again show:@{@"devices": @[],
                @"kinds": kinds(YES, YES)}];
  MVPump(0.3);
  MVCheck(@"welcome: once played, it never comes again by itself", !again.welcomePage, nil);
  MVResetFirstRun();
  MVHub *busy = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [busy welcomeOnce];
  // simulators still being listed: the list is not whole, and the one that runs comes in the next
  [busy show:@{@"devices": @[],
               @"kinds": @[@{@"kind": @"simulator",
                             @"waiting": @YES},
                           @{@"kind": @"emulator"}]}];
  MVPump(0.3);
  BOOL held = !busy.welcomePage;
  [busy show:@{@"devices": @[ran],
               @"kinds": kinds(YES, YES)}];
  MVPump(0.3);
  MVCheck(@"welcome: it waits for a list whole, and where a device runs in it, the room is the device's, the welcome left for a later launch", held && !busy.welcomePage && [busy.chosen isEqual:@"Ran"] && !MVFirstRunMet(@"welcomed"), busy.chosen);
  [MVDefaults() setBool:YES forKey:@"welcomed"];
  MVHub *before = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [before welcomeOnce];
  [before show:@{@"devices": @[],
                 @"kinds": kinds(YES, YES)}];
  MVPump(0.3);
  MVCheck(@"welcome: one who saw the welcome window of 1.5 is not welcomed again", !before.welcomePage, nil);
  MVResetFirstRun();
}

/// A step's button by a real click, from the welcome Help plays: where the hub is after.
static NSView *_Nullable clickStep(MVHub *hub, NSString *name) {
  [hub openWelcome:nil];
  MVPump(0.3);
  NSDictionary *clicked = MVClickControl(hub.room.window, control(hub, name), name);
  MVPump(0.3);
  MVCheck([NSString stringWithFormat:@"welcome: %@ is a real click on its button, which takes the welcome away", name], [clicked[@"isIt"] boolValue] && !hub.welcomePage, clicked.description);
  return hub.placeShown;
}

/// Help → Welcome over a device that runs: the device stays chosen behind it, its stream with it, and comes back after.
static void checkOverDevice(void) {
  MVResetFirstRun();
  NSMutableArray<NSDictionary *> *emitted = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [emitted addObject:message];
  });
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSDictionary *ran = simulator(@"Ran", @"running", NO, 0);
  [hub show:@{@"devices": @[ran],
              @"kinds": kinds(YES, YES)}];
  MVPump(0.2);
  [emitted removeAllObjects];
  [hub openWelcome:nil];
  MVPump(0.3);
  NSArray *letGo = [emitted filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'select' AND serial == nil"]];
  MVCheck(@"welcome: Help → Welcome stands over a device that runs, which stays chosen behind it", hub.welcomePage && [hub.chosen isEqual:@"Ran"] && !letGo.count, emitted.description);
  [hub skipWelcome:nil];
  MVPump(0.3);
  MVCheck(@"welcome: and Skip gives the room back to it", !hub.welcomePage && hub.placeShown == nil && [hub.chosen isEqual:@"Ran"], hub.chosen);
  MVTapEmits(nil);
  MVCheck(@"welcome: AI Clients takes the hub to AI Clients", [clickStep(hub, @"welcomeClients") isKindOfClass:MVClientsPane.class], nil);
  MVCheck(@"welcome: Open Help takes the hub to Help, where the prompts are", [clickStep(hub, @"welcomePrompts") isKindOfClass:MVHelpPane.class], nil);
  // a first step not done, which Connect a Phone stands beside
  MVResetFirstRun();
  [hub show:@{@"devices": @[],
              @"kinds": kinds(YES, YES)}];
  MVCheck(@"welcome: Connect a Phone takes the hub to Connect a Phone", [clickStep(hub, @"welcomePhone") isKindOfClass:MVConnectPane.class], nil);
  MVResetFirstRun();
}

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
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[],
              @"kinds": kinds(YES, YES)}];
  // the movie's frame is read off the main thread, the first time in the process too
  double stillHeld = MVLongestHold(0.1, ^{ [hub openWelcome:nil]; }, nil);
  NSView *page = hub.welcomePage;
  MVWelcomeStage *stage = [page valueForKey:@"_stage"];
  NSView *card = [page valueForKey:@"_card"];
  BOOL stood = stepsStand(hub);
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
  NSUInteger moved = sweep.animationKeys.count + card.layer.animationKeys.count + [[stage valueForKey:@"_glow"] animationKeys].count + [[stage valueForKey:@"_dim"] animationKeys].count;
  BOOL ended = ![stage valueForKey:@"_player"] && ![dragon isKindOfClass:AVPlayerLayer.class] && [sweep.locations isEqual:@[@0, @1, @1]] && (!card.layer || card.layer.opacity == 1);
  MVCheck(still, stood && ended && !moved, [NSString stringWithFormat:@"steps at once %d, the end %d, animations %lu, the dragon's still drawn %d", stood, ended, (unsigned long)moved, drawn]);
  [hub skipWelcome:nil];
  MVPump(0.3);
  MVHoldStill(NO);
  [hub openWelcome:nil];
  // the page stands in a pass after the room makes way for it: each looked at as it ends, the first with the steps
  for (int pass = 0; pass < 1000 && !stepsStand(hub); pass++) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.001, true);
  stage = [hub.welcomePage valueForKey:@"_stage"];
  stood = stepsStand(hub);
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

static void checkTurkish(void) {
  MVResetFirstRun();
  MVTestTurkish(YES);
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[simulator(@"iPhone 17 Pro", @"stopped", YES, 1)],
              @"kinds": kinds(YES, YES)}];
  [hub openWelcome:nil];
  MVPump(0.3);
  NSString *first = control(hub, @"welcomeFirst").title;
  MVCheck(@"welcome: says its first step's button in the Mac's language, the device's name as it is", [first isEqual:@"iPhone 17 Pro Cihazını Başlat"], first);
  NSString *help = control(hub, @"welcomeClients").accessibilityHelp;
  MVCheck(@"welcome: a button says what it is for to VoiceOver, in the Mac's language", [help isEqual:@"Cihazlarınızı görebilsin ve yönetebilsin."], help);
  [hub skipWelcome:nil];
  MVTestTurkish(NO);
  MVPump(0.2);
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
    MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
    [hub show:@{@"devices": @[],
                @"kinds": kinds(YES, YES)}];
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
      MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
      [hub.room.window setContentSize:size.sizeValue];
      [hub show:@{@"devices": @[],
                  @"kinds": kinds(YES, YES)}];
      [hub openWelcome:nil];
      MVPump(0.3);
      [hub.room.window layoutIfNeeded];
      MVWelcomeStage *stage = [hub.welcomePage valueForKey:@"_stage"];
      NSView *card = [hub.welcomePage valueForKey:@"_card"];
      CALayer *word = [stage valueForKey:@"_dim"], *dragon = [stage valueForKey:@"_dragon"];
      double from = windowX(stage, word, 0), to = windowX(stage, word, word.bounds.size.width);
      if ([shown isEqual:@"dragon"]) {
        from = MIN(from, windowX(stage, dragon, left));
        to = MAX(to, windowX(stage, dragon, right));
      }
      double middle = [card convertPoint:NSMakePoint(NSMidX(card.bounds), 0) toView:nil].x;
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

void MVCheckWelcome(NSString *fixtures) {
  MVPlaceBehind(YES);
  checkPrimary();
  checkTicks();
  checkStands();
  checkOverDevice();
  checkTurkish();
  checkMovie(fixtures);
  checkCentred(fixtures);
  checkAloneLate(fixtures);
  MVCheckTips();
  MVPump(0.2);
}
