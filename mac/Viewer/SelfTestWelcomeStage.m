// The welcome's stage in the first empty room, kept behind with its hub: its movie read off the main thread and the end at
// once for a person who asked for less motion, its word centred alone or with the dragon beside it at the room's sizes,
// and taken to the middle in a quarter second where the movie shows no dragon after the word was drawn.
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"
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
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, YES)}];
  // the movie's frame is read off the main thread, the first time in the process too
  double stillHeld = MVLongestHold(0.1, ^{ [hub openWelcome:nil]; }, nil);
  NSView *page = hub.welcomePage;
  MVWelcomeStage *stage = [page valueForKey:@"_stage"];
  NSView *card = [page valueForKey:@"_card"];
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
  NSUInteger moved = sweep.animationKeys.count + card.layer.animationKeys.count + [[stage valueForKey:@"_glow"] animationKeys].count + [[stage valueForKey:@"_dim"] animationKeys].count;
  BOOL ended = ![stage valueForKey:@"_player"] && ![dragon isKindOfClass:AVPlayerLayer.class] && [sweep.locations isEqual:@[@0, @1, @1]] && (!card.layer || card.layer.opacity == 1);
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
    MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
      MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
      [hub.room.window setContentSize:size.sizeValue];
      [hub show:@{@"devices": @[],
                  @"kinds": MVTestKinds(YES, YES)}];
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

void MVCheckWelcomeStage(NSString *fixtures) {
  checkMovie(fixtures);
  checkCentred(fixtures);
  checkAloneLate(fixtures);
}
