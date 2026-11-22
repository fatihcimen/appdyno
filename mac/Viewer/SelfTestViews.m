// The Views pane in a window kept behind, on the fixture's UIKit screen as `read_screen` `views` `raw` read it on a
// simulator (fixtures/views-uikit.json): drawn from a picture painted here, a click on each of 20 points choosing the
// view the read draws there, a view's constraints as the parent tells them, and how fast 300 views turn on this Mac.
#import "Place.h"
#import "SelfTest.h"
#import "ViewsPane.h"
#import "WindowParts.h"
#import "Words.h"

/// A frame of a 60 Hz display; and how long the views are turned for, to count what is drawn.
static const double kFrameMs = 1000.0 / 60, kTurnSeconds = 2;
enum { kPoints = 20,
       kMany = 320 };
static const int kTurns = 90;

static NSRect rectOf(NSDictionary *view) {
  NSDictionary *r = view[@"rect"];
  return NSMakeRect([r[@"x"] doubleValue], [r[@"y"] doubleValue], [r[@"width"] doubleValue], [r[@"height"] doubleValue]);
}

/// The view drawn at a point as the read has it: the last of those drawn that holds it, as `viewAt` in view-lines.ts
/// names it for the tool.
static NSInteger drawnAt(NSArray<NSDictionary *> *views, NSPoint p) {
  NSIndexSet *shown = MVViewsShown(views);
  for (NSInteger at = (NSInteger)views.count - 1; at >= 0; at--) {
    NSRect r = rectOf(views[at]);
    if ([shown containsIndex:at] && p.x >= r.origin.x && p.x < NSMaxX(r) && p.y >= r.origin.y && p.y < NSMaxY(r)) return at;
  }
  return -1;
}

/// The 3D as SceneKit draws it, into the folder APPDYNO_VIEWS_LOOK names, for a person to judge by eye: a picture of the
/// window has none of it, as SceneKit draws by Metal. With no folder named it does nothing.
static void look(MVViewsScene *scene, NSString *name) {
  const char *folder = getenv("APPDYNO_VIEWS_LOOK");
  if (!folder) return;
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithData:scene.snapshot.TIFFRepresentation];
  [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:[@(folder) stringByAppendingPathComponent:[name stringByAppendingPathExtension:@"png"]] atomically:YES];
}

/// Whether a view's edge passes within a point of `p`: the 3D draws each view's edges over the picture.
static BOOL nearEdge(NSArray<NSDictionary *> *views, NSPoint p) {
  __block BOOL near = NO;
  [MVViewsShown(views) enumerateIndexesUsingBlock:^(NSUInteger at, BOOL *stop) {
    NSRect r = NSInsetRect(rectOf(views[at]), -1.5, -1.5), in = NSInsetRect(rectOf(views[at]), 1.5, 1.5);
    *stop = near = NSPointInRect(p, r) && !NSPointInRect(p, in);
  }];
  return near;
}

/// A point well inside a view, off the middle where another's edge may stand: a point on an edge is in neither view.
static NSPoint inside(NSRect r) {
  return NSMakePoint(r.origin.x + r.size.width * 0.37, r.origin.y + r.size.height * 0.41);
}

/// A picture of the screen at a pixel a tap unit, in which each view drawn paints a colour of its own over those before.
static NSImage *painted(NSArray<NSDictionary *> *views, CGSize screen) {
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
static NSArray<NSDictionary *> *many(NSUInteger count) {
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

/// A click on each of 20 points, faced straight: each must choose the view the read draws there.
static void checkClicks(MVViewsScene *scene, NSArray<NSDictionary *> *views, NSString *how) {
  NSIndexSet *shown = MVViewsShown(views);
  NSMutableArray<NSString *> *missed = [NSMutableArray array];
  NSMutableIndexSet *named = [NSMutableIndexSet indexSet];
  NSUInteger step = MAX(1, shown.count / kPoints), tried = 0;
  for (NSUInteger at = shown.firstIndex; at != NSNotFound && tried < kPoints; at = [shown indexGreaterThanIndex:at]) {
    if ([shown countOfIndexesInRange:NSMakeRange(0, at)] % step) continue;
    NSRect r = rectOf(views[at]);
    NSPoint tap = inside(r);
    NSInteger want = drawnAt(views, tap), got = [scene viewAt:[scene pointOf:tap]];
    [named addIndex:(NSUInteger)want];
    tried++;
    if (got != want) [missed addObject:[NSString stringWithFormat:@"%.0f,%.0f: %ld, not %ld", tap.x, tap.y, (long)got, (long)want]];
  }
  MVCheck([NSString stringWithFormat:@"views: a click chooses the view the read draws at that point, %lu of %d, %@", (unsigned long)(tried - missed.count), kPoints, how], tried == kPoints && !missed.count, missed.count ? [missed componentsJoinedByString:@"; "] : [NSString stringWithFormat:@"%lu views named by the points", (unsigned long)named.count]);
}

/// Faced straight with the layers together, the planes give back the picture they were cut from.
static void checkPicture(MVViewsScene *scene, NSArray<NSDictionary *> *views, NSImage *picture) {
  if (!scene.device) return MVSkip(@"views: faced straight, the planes give back the screen's picture", @"this Mac gives SceneKit no Metal device");
  NSImage *drawn = scene.snapshot;
  NSBitmapImageRep *seen = [[NSBitmapImageRep alloc] initWithData:drawn.TIFFRepresentation];
  NSBitmapImageRep *given = [[NSBitmapImageRep alloc] initWithData:picture.TIFFRepresentation];
  if (!seen || !given) return MVCheck(@"views: faced straight, the planes give back the screen's picture", NO, @"no picture drawn");
  CGSize screen = scene.screen;
  NSMutableArray<NSString *> *off = [NSMutableArray array];
  NSIndexSet *shown = MVViewsShown(views);
  NSMutableSet<NSColor *> *colours = [NSMutableSet set];
  NSUInteger compared = 0;
  for (NSUInteger at = shown.firstIndex; at != NSNotFound; at = [shown indexGreaterThanIndex:at]) {
    NSRect r = rectOf(views[at]);
    NSPoint tap = inside(r);
    if (nearEdge(views, tap)) continue;
    compared++;
    NSPoint in = [scene pointOf:tap];
    // a snapshot's pixels run from the top, a view's points from the bottom
    NSColor *a = [[seen colorAtX:(NSInteger)(in.x * seen.pixelsWide / scene.bounds.size.width) y:(NSInteger)((scene.bounds.size.height - in.y) * seen.pixelsHigh / scene.bounds.size.height)] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    NSColor *b = [[given colorAtX:(NSInteger)(tap.x * given.pixelsWide / screen.width) y:(NSInteger)(tap.y * given.pixelsHigh / screen.height)] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    double apart = fabs(a.redComponent - b.redComponent) + fabs(a.greenComponent - b.greenComponent) + fabs(a.blueComponent - b.blueComponent);
    if (apart > 0.12) [off addObject:[NSString stringWithFormat:@"%.0f,%.0f %@ for %@", tap.x, tap.y, a, b]];
    [colours addObject:b];
  }
  NSString *said = off.count ? [off componentsJoinedByString:@"; "] : [NSString stringWithFormat:@"%lu points of %lu colours", (unsigned long)compared, (unsigned long)colours.count];
  MVCheck(@"views: faced straight, the planes give back the screen's picture", compared >= kPoints && colours.count > 5 && !off.count, said);
}

/// How fast 300 views turn: each frame drawn as a person's drag would turn them, timed whole, and what the window drew.
static void checkFrameRate(MVViewsScene *scene) {
  NSArray *views = many(kMany);
  [scene showViews:views picture:painted(views, CGSizeMake(402, 874))];
  scene.spread = 1;
  MVCheck(@"views: a screen of 322 views stands whole in 3D, a plane for each", scene.planes == MVViewsShown(views).count && scene.planes >= 300, @(scene.planes).stringValue);
  NSString *name = @"views: 300 views turn, each frame drawn and read back within a frame of a 60 Hz display";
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
  NSString *said = [NSString stringWithFormat:@"%lu planes; a frame drawn and read back %.1f ms p50, %.1f ms p95 (%.0f a second at p95); the window drew %.0f frames a second", (unsigned long)scene.planes, p50, p95, 1000 / p95, fps];
  MVEmit(@{@"views": @"frame rate",
           @"planes": @(scene.planes),
           @"p50": @(p50),
           @"p95": @(p95),
           @"windowFps": @(fps)});
  // this Mac's time: judged where the release's sweep asks it, and only said elsewhere, as a busy Mac times itself
  MVJudgeTime(name, p95 <= kFrameMs, said);
}

/// A drag across the picture turns the views, chooses none and leaves the window where it stands.
static void checkDrag(MVWindow *window, MVViewsScene *scene) {
  [scene turnTo:0 pitch:0];
  NSInteger chosen = scene.chosen;
  NSRect frame = window.nsWindow.frame;
  NSPoint from = [scene convertPoint:NSMakePoint(NSMidX(scene.bounds), NSMidY(scene.bounds)) toView:nil];
  NSArray *steps = @[@[@(NSEventTypeLeftMouseDown), @0], @[@(NSEventTypeLeftMouseDragged), @20], @[@(NSEventTypeLeftMouseDragged), @50], @[@(NSEventTypeLeftMouseUp), @50]];
  for (NSArray *step in steps)
    [window.nsWindow sendEvent:[NSEvent mouseEventWithType:(NSEventType)[step[0] unsignedIntegerValue] location:NSMakePoint(from.x + [step[1] doubleValue], from.y) modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.nsWindow.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  MVPump(0.1);
  MVCheck(@"views: a drag turns the views, chooses none and moves no window", scene.yaw > 10 && scene.chosen == chosen && NSEqualRects(frame, window.nsWindow.frame), [NSString stringWithFormat:@"turned %.0f°, %ld chosen", scene.yaw, (long)scene.chosen]);
}

void MVCheckViews(NSString *fixtures) {
  NSData *data = [NSData dataWithContentsOfFile:[fixtures stringByAppendingPathComponent:@"views-uikit.json"]];
  NSArray<NSDictionary *> *views = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
  if (![views isKindOfClass:NSArray.class]) return MVCheck(@"views: the fixture's screen, as a simulator read it", NO, fixtures);
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"views",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  // the Inspector opens with its first pane
  [window showPane:MVPanePerf];
  MVPump(0.3);
  MVViewsPane *pane = window.inspector.views;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  NSMutableArray *marked = [NSMutableArray array];
  void (^marks)(NSDictionary *) = pane.onMark;
  pane.onMark = ^(NSDictionary *rect) {
    [marked addObject:rect ?: NSNull.null];
    marks(rect);
  };
  [window pokeClick:@"tabViews"];
  MVPump(0.2);
  MVCheck(@"views: shown, it asks for the app's views", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                   @"pane": @"views",
                                                                                   @"on": @YES}],
          sent.description);
  MVViewsScene *scene = pane.scene;
  CGSize screen = CGSizeMake(402, 874);
  NSImage *picture = painted(views, screen);
  NSString *file = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-views-test-%d.png", getpid()]];
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithData:picture.TIFFRepresentation];
  [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES];
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": views,
               @"picture": file,
               @"framework": @"UIKit inside SwiftUI",
               @"platform": @"ios"}];
  MVPump(0.2);
  NSUInteger drawn = MVViewsShown(views).count;
  MVCheck(@"views: the fixture's UIKit screen stands as a plane for each view drawn, and a row for each", scene.planes == drawn && pane.rows.count == drawn && drawn > 100 && CGSizeEqualToSize(scene.screen, screen), [NSString stringWithFormat:@"%lu planes, %lu rows, %lu drawn", (unsigned long)scene.planes, (unsigned long)pane.rows.count, (unsigned long)drawn]);
  MVCheck(@"views: it says how many views are drawn, and by what most", [pane.said isEqual:MVFormat(@"%@ views drawn, most by %@", @[@(drawn).stringValue, @"UIKit inside SwiftUI"])], pane.said);
  // beside Read Again it has less than a pane's width: what it says takes a second line, and the line is not cut
  __block NSTextField *said = nil;
  __block __weak void (^find)(NSView *);
  void (^seek)(NSView *) = ^(NSView *view) {
    if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:pane.said]) said = (NSTextField *)view;
    for (NSView *inside in view.subviews) find(inside);
  };
  find = seek;
  seek(pane);
  [pane layoutSubtreeIfNeeded];
  double needs = [said.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(said.frame), CGFLOAT_MAX)].height;
  MVCheck(@"views: what it says beside Read Again stands whole, a second line if it needs one", said && NSHeight(said.frame) + 0.5 >= needs, [NSString stringWithFormat:@"%.0f high, needs %.0f, %.0f wide", NSHeight(said.frame), needs, NSWidth(said.frame)]);
  NSInteger stack = [views indexOfObjectPassingTest:^BOOL(NSDictionary *v, __unused NSUInteger at, __unused BOOL *stop) {
    return [v[@"class"] isEqual:@"UIStackView"];
  }];
  NSInteger label = [views indexOfObjectPassingTest:^BOOL(NSDictionary *v, __unused NSUInteger at, __unused BOOL *stop) {
    return [v[@"id"] isEqual:@"uikit_label"];
  }];
  MVCheck(@"views: a view stands over its parent and over what it covers", [scene layerOf:label] > [scene layerOf:stack] && [scene layerOf:stack] > [scene layerOf:0], nil);
  for (NSNumber *spread in @[@0, @1]) {
    [scene turnTo:0 pitch:0];
    scene.spread = spread.doubleValue;
    checkClicks(scene, views, spread.intValue ? @"faced straight, the layers spread" : @"faced straight, the layers together");
    // and a screen whose points name many views: one of cards, each with a picture, words and a button
    NSArray *feed = many(kMany);
    [scene showViews:feed picture:nil];
    checkClicks(scene, feed, spread.intValue ? @"on 322 views, the layers spread" : @"on 322 views, the layers together");
    [scene showViews:views picture:picture];
  }
  scene.spread = 0;
  checkPicture(scene, views, picture);
  look(scene, @"views-straight");
  // a real click, as a person's: the view drawn there is chosen, asked for its constraints and marked on the device's
  // picture; a click again at the same place chooses the one behind it
  scene.spread = 1;
  NSRect r = rectOf(views[label]);
  NSPoint tap = NSMakePoint(NSMidX(r), NSMidY(r)), at = [scene convertPoint:[scene pointOf:tap] toView:nil];
  NSMutableArray<NSNumber *> *behind = [NSMutableArray array];
  [MVViewsShown(views) enumerateIndexesWithOptions:NSEnumerationReverse
                                        usingBlock:^(NSUInteger v, __unused BOOL *stop) {
                                          if (NSPointInRect(tap, rectOf(views[v]))) [behind addObject:@(v)];
                                        }];
  NSMutableArray<NSNumber *> *chosen = [NSMutableArray array];
  [sent removeAllObjects];
  for (NSUInteger i = 0; i < MIN(3, behind.count); i++) {
    MVRealClick(window.nsWindow, at);
    MVPump(0.2);
    [chosen addObject:@(scene.chosen)];
  }
  NSInteger first = behind.firstObject.integerValue;
  NSRect front = rectOf(views[first]);
  NSDictionary *mark = @{@"x": @(front.origin.x / 402),
                         @"y": @(front.origin.y / 874),
                         @"w": @(front.size.width / 402),
                         @"h": @(front.size.height / 874)};
  MVCheck(@"views: a click on a plane chooses its view, asks for its constraints and marks it on the device", chosen.count && chosen[0].integerValue == first && [sent.firstObject isEqual:@{@"op": @"control",
                                                                                                                                                                                             @"name": @"viewsPick",
                                                                                                                                                                                             @"at": @(first)}] &&
                                                                                                                  [marked[marked.count - chosen.count] isEqual:mark],
          [NSString stringWithFormat:@"%@ for %@", chosen, behind]);
  MVCheck(@"views: a click again at the same place chooses the view behind, each in turn", behind.count >= 3 && [chosen isEqual:[behind subarrayWithRange:NSMakeRange(0, 3)]], [NSString stringWithFormat:@"%@ for %@", chosen, behind]);
  [pane choose:label];
  MVCheck(@"views: the row of the view chosen is chosen too", [[pane.rows valueForKey:@"key"] containsObject:@(label).stringValue] && [[[pane valueForKey:@"_list"] selected].key isEqual:@(label).stringValue], nil);
  // Copy Picture: the view chosen alone, cut from the picture at its frame, to the board of a viewer kept behind
  [MVPlaceBoard() clearContents];
  [window pokeClick:@"viewsCopy"];
  NSImage *copied = [[NSImage alloc] initWithPasteboard:MVPlaceBoard()];
  NSBitmapImageRep *cut = copied ? [[NSBitmapImageRep alloc] initWithData:copied.TIFFRepresentation] : nil;
  NSRect frame = NSIntegralRect(rectOf(views[label]));
  NSColor *middle = [[cut colorAtX:cut.pixelsWide / 2 y:cut.pixelsHigh / 2] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  NSColor *drawnThere = [[rep colorAtX:(NSInteger)NSMidX(frame) y:(NSInteger)NSMidY(frame)] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  MVCheck(@"views: Copy Picture puts the view chosen on the board, cut from the screen's picture at its frame", cut && cut.pixelsWide == (NSInteger)NSWidth(frame) && cut.pixelsHigh == (NSInteger)NSHeight(frame) && fabs(middle.redComponent - drawnThere.redComponent) < 0.02 && fabs(middle.greenComponent - drawnThere.greenComponent) < 0.02, [NSString stringWithFormat:@"%ldx%ld for %@", (long)cut.pixelsWide, (long)cut.pixelsHigh, NSStringFromRect(frame)]);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"picked": @(label),
               @"ok": @YES,
               @"constraints": @[@"top = superview.top @1000 (UISV-canvas-connection)", @"bottom = #uikit_table.top - 8 @1000 (UISV-spacing)"]}];
  MVCheck(@"views: the view chosen shows whole, its constraints as an agent reads them", [pane.detail containsString:@"UILabel"] && [pane.detail containsString:@"#uikit_label"] && [pane.detail containsString:@"bottom = #uikit_table.top - 8 @1000 (UISV-spacing)"], pane.detail);
  MVTestTurkish(YES);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"picked": @(label),
               @"ok": @YES,
               @"constraints": @[@"placed by SwiftUI: no constraints"]}];
  MVCheck(@"views: what places a view with no constraints is said in Turkish, the code of one kept", [pane.detail containsString:@"yerleştiren SwiftUI: constraint yok"] && [pane.detail containsString:@"Constraint'ler"], pane.detail);
  MVTestTurkish(NO);
  // what the emulator's read gave for the fixture's layouts screen
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": views,
               @"platform": @"android",
               @"picture": file}];
  [pane choose:label];
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"picked": @(label),
               @"ok": @YES,
               @"constraints": @[@"in ConstraintLayout", @"width = 0dp (match_constraint)", @"start = @id/layouts_title.start", @"top = @id/layouts_title.bottom + 8dp", @"horizontal bias = 0.3"]}];
  MVCheck(@"views: on Android the card shows the layout parameters an agent reads, under their own name", [pane.detail containsString:@"Layout parameters"] && ![pane.detail containsString:@"Constraints"] && [pane.detail containsString:@"in ConstraintLayout\nwidth = 0dp (match_constraint)\nstart = @id/layouts_title.start\ntop = @id/layouts_title.bottom + 8dp\nhorizontal bias = 0.3"], pane.detail);
  MVTestTurkish(YES);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"picked": @(label),
               @"ok": @YES,
               @"constraints": @[@"placed by Compose: no layout parameters"]}];
  MVCheck(@"views: what Compose places is said in Turkish, under the name of layout parameters", [pane.detail containsString:@"yerleştiren Compose: layout parametresi yok"] && [pane.detail containsString:@"Layout parametreleri"], pane.detail);
  MVTestTurkish(NO);
  MVCheck(@"views: to a screen reader the 3D is a picture, its views a list it reads", [scene.accessibilityRole isEqual:NSAccessibilityImageRole] && scene.accessibilityLabel.length > 0 && [[pane valueForKey:@"_list"] accessibilityLabel].length > 0, scene.accessibilityLabel);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @NO,
               @"text": @"no activity has the focus to read its views",
               @"views": @[]}];
  MVCheck(@"views: why none were read begins as a sentence does, an app's id as it is", [pane.said isEqual:@"No activity has the focus to read its views"], pane.said);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @NO,
               @"text": @"dev.app runs without the view probe",
               @"views": @[],
               @"probe": @YES}];
  [sent removeAllObjects];
  [window pokeClick:@"viewsProbe"];
  MVPump(0.1);
  MVCheck(@"views: where the app has no probe, it offers to start it with one", scene.planes == 0 && [pane.said isEqual:@"dev.app runs without the view probe"] && [sent.lastObject isEqual:@{@"op": @"control", @"name": @"viewsProbe"}], sent.description);
  // a Flutter app's own widgets after its views, as read_screen views raw gives them
  NSArray *widgets = @[@{@"type": @"HomePage", @"source": @"main.dart:20"},
                       @{@"type": @"ElevatedButton",
                         @"source": @"main.dart:71",
                         @"parent": @0},
                       @{@"type": @"Text",
                         @"source": @"main.dart:73",
                         @"text": @"Send",
                         @"ref": @"@xzbf",
                         @"rect": @{@"x": @40, @"y": @180, @"width": @80, @"height": @40},
                         @"parent": @1}];
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": views,
               @"widgets": widgets,
               @"framework": @"Flutter",
               @"platform": @"android",
               @"picture": file}];
  MVCheck(@"views: a Flutter app's own widgets stand as rows under their heading, and are counted", pane.rows.count == drawn + 4 && pane.rows[drawn].header && [pane.rows[drawn + 3].detail isEqual:@"main.dart:73  “Send”  @xzbf"] && [pane.said isEqual:MVFormat(@"%@; %@ Flutter widgets of the app's own", @[MVFormat(@"%@ views drawn, most by %@", @[@(drawn).stringValue, @"Flutter"]), @"3"])], [NSString stringWithFormat:@"%lu rows; %@", (unsigned long)pane.rows.count, pane.said]);
  [pane chooseWidget:2];
  NSDictionary *sendMark = @{@"x": @(40.0 / 402),
                             @"y": @(180.0 / 874),
                             @"w": @(80.0 / 402),
                             @"h": @(40.0 / 874)};
  MVCheck(@"views: a widget chosen is marked where the element that shows its words stands, and said whole", [marked.lastObject isEqual:sendMark] && [pane.detail containsString:@"Its words are those of @xzbf on the screen"], pane.detail);
  [pane chooseWidget:0];
  MVCheck(@"views: a widget whose words no element shows takes the mark away, and says so", marked.lastObject == NSNull.null && [pane.detail containsString:@"Its words are on no one element of the screen"], pane.detail);
  // a simulator's Flutter app with no view probe: no view says how big the screen is, the parent does
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": @[],
               @"widgets": widgets,
               @"framework": @"Flutter",
               @"platform": @"ios",
               @"screen": @{@"w": @402, @"h": @874}}];
  [pane chooseWidget:2];
  MVCheck(@"views: with no view read, a widget chosen is marked by the screen's size the parent gives", [marked.lastObject isEqual:sendMark], [marked.lastObject description]);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": views,
               @"picture": file}];
  [scene turnTo:-28 pitch:12];
  scene.spread = 0.5;
  look(scene, @"views-turned");
  checkDrag(window, scene);
  checkFrameRate(scene);
  [window pokeClick:@"tabPerformance"];
  MVPump(0.1);
  MVCheck(@"views: hidden, it stops reading and takes its mark away", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                                 @"pane": @"views",
                                                                                                 @"on": @NO}] &&
                                                                          marked.lastObject == NSNull.null,
          sent.description);
  [NSFileManager.defaultManager removeItemAtPath:file error:nil];
}
