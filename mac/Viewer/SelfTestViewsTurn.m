// How fast the Views pane turns what a screen holds, on this Mac: 100, 322, 500 and 2,000 views, each frame drawn as a
// person's drag turns them and timed whole, and what a turn moves.
#import "SelfTest.h"
#import "ViewsPane.h"

/// A frame of a 60 Hz display; how long the views are turned for, to count what is drawn; and the longest 2,000 views may
/// take to stand up, as a pane's first show may: 87 to 99 ms on an M1 Pro, where each view's frame read again for each one
/// drawn before it took 464 to 490.
static const double kFrameMs = 1000.0 / 60, kTurnSeconds = 2, kStandMs = 250;
static const int kTurns = 90;

static NSRect rectOf(NSDictionary *view) {
  NSDictionary *r = view[@"rect"];
  return NSMakeRect([r[@"x"] doubleValue], [r[@"y"] doubleValue], [r[@"width"] doubleValue], [r[@"height"] doubleValue]);
}

/// A picture of the screen at a pixel a tap unit, in which each view drawn paints a colour of its own over those before.
NSImage *MVViewsPainted(NSArray<NSDictionary *> *views, CGSize screen) {
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:(NSInteger)screen.width pixelsHigh:(NSInteger)screen.height bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  // in the colours a screenshot is in, as SceneKit reads a picture by its own
  rep = [rep bitmapImageRepByRetaggingWithColorSpace:NSColorSpace.sRGBColorSpace];
  [NSGraphicsContext saveGraphicsState];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
  // a view's points run down from the top, as the picture's rows do
  NSAffineTransform *down = [NSAffineTransform transform];
  [down translateXBy:0 yBy:screen.height];
  [down scaleXBy:1 yBy:-1];
  [down concat];
  [MVViewsShown(views) enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    // a clear layer over the screen paints nothing, as a bar's container does not
    NSRect r = rectOf(views[at]);
    if (at && r.size.width * r.size.height >= 0.9 * screen.width * screen.height) return;
    [[[NSColor colorWithHue:(at * 37 % 360) / 360.0 saturation:0.7 brightness:0.4 + (at % 5) * 0.12 alpha:1] colorUsingColorSpace:NSColorSpace.sRGBColorSpace] setFill];
    NSRectFill(rectOf(views[at]));
  }];
  [NSGraphicsContext restoreGraphicsState];
  NSImage *image = [[NSImage alloc] initWithSize:screen];
  [image addRepresentation:rep];
  return image;
}

/// A screen of `count` views: cards in a column, each with a picture, two labels and a button, as a feed has them.
NSArray<NSDictionary *> *MVViewsMany(NSUInteger count) {
  NSMutableArray *views = [NSMutableArray arrayWithObject:@{@"class": @"UIWindow",
                                                            @"rect": @{@"x": @0, @"y": @0, @"width": @402, @"height": @874}}];
  [views addObject:@{@"class": @"UIScrollView",
                     @"parent": @0,
                     @"rect": @{@"x": @0, @"y": @0, @"width": @402, @"height": @874}}];
  for (NSUInteger card = 0; views.count < count; card++) {
    NSNumber *y = @(card * 92 % 860), *at = @(views.count);
    [views addObject:@{@"class": @"CardView",
                       @"parent": @1,
                       @"rect": @{@"x": @12, @"y": y, @"width": @378, @"height": @84}}];
    for (NSArray *part in @[@[@"UIImageView", @20, @56, @64], @[@"UILabel", @92, @220, @20], @[@"UILabel", @92, @220, @16], @[@"UIButton", @320, @56, @32]])
      [views addObject:@{@"class": part[0],
                         @"parent": at,
                         @"rect": @{@"x": part[1], @"y": @(y.doubleValue + 10), @"width": part[2], @"height": part[3]}}];
  }
  return views;
}

static double percentile(NSArray<NSNumber *> *values, double p) {
  NSArray<NSNumber *> *sorted = [values sortedArrayUsingSelector:@selector(compare:)];
  return sorted.count ? sorted[MIN(sorted.count - 1, (NSUInteger)(sorted.count * p))].doubleValue : -1;
}

/// Each frame drawn and read back as the views turn, and what the window drew meanwhile: said, and judged for 322 views.
static void checkFrameRate(MVViewsScene *scene, NSUInteger count) {
  NSArray *views = MVViewsMany(count);
  NSImage *picture = MVViewsPainted(views, CGSizeMake(402, 874));
  double stood = MVNowMs();
  [scene showViews:views picture:picture];
  stood = MVNowMs() - stood;
  scene.spread = 1;
  if (count == 320) MVCheck(@"views: a screen of 322 views stands whole in 3D, a plane for each", scene.planes == MVViewsShown(views).count && scene.planes >= 300, @(scene.planes).stringValue);
  NSString *name = [NSString stringWithFormat:@"views: %lu views turn, each frame drawn and read back within a frame of a 60 Hz display", (unsigned long)views.count];
  if (!scene.device) return MVSkip(name, @"this Mac gives SceneKit no Metal device");
  NSMutableArray<NSNumber *> *took = [NSMutableArray array];
  for (int i = 0; i < kTurns; i++) {
    double start = MVNowMs();
    [scene turnTo:-60 + i * 120.0 / kTurns pitch:15];
    (void)scene.snapshot;
    [took addObject:@(MVNowMs() - start)];
  }
  double p50 = percentile(took, 0.5), p95 = percentile(took, 0.95);
  // and the window's own drawing, as the display asks for frames, where a window kept behind is drawn at all
  NSUInteger before = scene.rendered;
  scene.rendersContinuously = YES;
  double start = MVNowMs();
  while (MVNowMs() - start < kTurnSeconds * 1000) {
    [scene turnTo:-60 + fmod((MVNowMs() - start) / 10, 120) pitch:15];
    MVPump(0.008);
  }
  scene.rendersContinuously = NO;
  double fps = (scene.rendered - before) / kTurnSeconds;
  NSString *said = [NSString stringWithFormat:@"%lu planes, stood up in %.0f ms; a frame drawn and read back %.1f ms p50, %.1f ms p95 (%.0f a second at p95); the window drew %.0f frames a second", (unsigned long)scene.planes, stood, p50, p95, 1000 / p95, fps];
  MVEmit(@{@"views": @"frame rate",
           @"planes": @(scene.planes),
           @"stoodMs": @(stood),
           @"p50": @(p50),
           @"p95": @(p95),
           @"windowFps": @(fps)});
  // this Mac's time: judged where the release's sweep asks it, and only said elsewhere, as a busy Mac times itself
  if (count == 320) MVJudgeTime(name, p95 <= kFrameMs, said);
  else MVSkip(name, said);
}

static NSArray<NSValue *> *positions(SCNNode *stack) {
  NSMutableArray<NSValue *> *at = [NSMutableArray array];
  for (SCNNode *n in stack.childNodes) [at addObject:[NSValue valueWithSCNVector3:n.position]];
  return at;
}

/// A turn moves the stack the planes stand in and none of them, and the edges of all are one geometry, drawn at once.
/// The planes stand in one node of the stack, beside the edges', as they were made apart from the scene and shown at once.
static void checkTurn(MVViewsScene *scene) {
  NSArray *views = MVViewsMany(2000);
  NSImage *picture = MVViewsPainted(views, CGSizeMake(402, 874));
  double stood = MVNowMs();
  [scene showViews:views picture:picture];
  stood = MVNowMs() - stood;
  MVJudgeTime(@"views: 2,000 views stand up within a quarter of a second", stood <= kStandMs, [NSString stringWithFormat:@"%.0f ms", stood]);
  scene.spread = 1;
  SCNNode *stack = [scene valueForKey:@"_stack"], *all = [scene valueForKey:@"_all"];
  NSArray<NSValue *> *before = positions(all);
  [scene turnTo:40 pitch:-20];
  SCNGeometry *edges = [[scene valueForKey:@"_edges"] geometry];
  NSUInteger lines = (NSUInteger)edges.geometryElements.firstObject.primitiveCount;
  MVCheck(@"views: a turn moves no plane, and every edge is drawn at once", [positions(all) isEqual:before] && all.parentNode == stack && stack.childNodes.count == 3 && all.childNodes.count == scene.planes && lines == scene.planes * 4,
          [NSString stringWithFormat:@"%lu nodes in the stack, %lu for %lu planes, %lu lines", (unsigned long)stack.childNodes.count, (unsigned long)all.childNodes.count, (unsigned long)scene.planes, (unsigned long)lines]);
}

void MVCheckViewsTurn(MVViewsScene *scene) {
  checkTurn(scene);
  for (NSNumber *count in @[@100, @320, @500, @2000]) checkFrameRate(scene, count.unsignedIntegerValue);
}
