// The Views pane in a window kept behind, on the fixture's UIKit screen as `read_screen` `views` `raw` read it on a
// simulator (fixtures/views-uikit.json): drawn from a picture painted for it, a click on each of 20 points choosing the
// view the read draws there, and a view's constraints as the parent tells them.
#import "EmptyState.h"
#import "Place.h"
#import "SelfTest.h"
#import "Toast.h"
#import "ViewsPane.h"
#import "WindowParts.h"
#import "Words.h"

enum { kPoints = 20,
       kMany = 320 };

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

/// Whether a view's edge passes near `p`: the 3D draws each view's edges over the picture.
/// `by`: how near, in the screen's points, as a point of the scene covers them: an edge blends what is on its sides.
static BOOL nearEdge(NSArray<NSDictionary *> *views, NSPoint p, CGFloat by) {
  __block BOOL near = NO;
  [MVViewsShown(views) enumerateIndexesUsingBlock:^(NSUInteger at, BOOL *stop) {
    NSRect r = NSInsetRect(rectOf(views[at]), -by, -by), in = NSInsetRect(rectOf(views[at]), by, by);
    *stop = near = NSPointInRect(p, r) && !NSPointInRect(p, in);
  }];
  return near;
}

/// A point well inside a view, off the middle where another's edge may stand: a point on an edge is in neither view.
static NSPoint inside(NSRect r) {
  return NSMakePoint(r.origin.x + r.size.width * 0.37, r.origin.y + r.size.height * 0.41);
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
    if (nearEdge(views, tap, MAX(1.5, screen.height / NSHeight(scene.bounds)))) continue;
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

/// A drag across the picture turns the views, chooses none and leaves the window where it stands.
static void checkDrag(MVWindow *window, MVViewsScene *scene) {
  [scene turnTo:0 pitch:0];
  // a picture hidden while no views were read is laid out again as it shows: the drag aims at where it stands now
  [window.nsWindow.contentView layoutSubtreeIfNeeded];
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
  // Screen's tab, then its Views: a tab's segments stand once it is shown. Where macOS posts no click, the pane is shown
  // without one, for the checks below, which claim none
  if (MVMayClick()) {
    [window pokeClick:@"tabScreen"];
    MVPump(0.2);
    [window pokeClick:@"screenViews"];
  } else [window showPane:MVPaneViews];
  MVPump(0.2);
  MVCheck(@"views: shown, it asks for the app's views", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                   @"pane": @"views",
                                                                                   @"on": @YES}],
          sent.description);
  MVViewsScene *scene = pane.scene;
  CGSize screen = CGSizeMake(402, 874);
  NSImage *picture = MVViewsPainted(views, screen);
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
  MVCheck(@"views: it says how many views are drawn, and by what most", [pane.said isEqual:MVFormat(@"%@ views. Most are drawn by %@.", @[@(drawn).stringValue, @"UIKit inside SwiftUI"])], pane.said);
  MVTestTurkish(YES);
  NSString *turkish = MVFormat(@"%@ views. Most are drawn by %@.", @[@"3", MVWord(@"UIKit inside SwiftUI")]);
  MVTestTurkish(NO);
  MVCheck(@"views: and in Turkish, the framework that hosts them said in Turkish too", [turkish isEqual:@"3 görünüm. Çoğunu SwiftUI içindeki UIKit çiziyor."], turkish);
  // what it says takes the lines it needs, and no line is cut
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
  MVCheck(@"views: what it says stands whole, on as many lines as it needs", said && NSHeight(said.frame) + 0.5 >= needs, [NSString stringWithFormat:@"%.0f high, needs %.0f, %.0f wide", NSHeight(said.frame), needs, NSWidth(said.frame)]);
  // it read by itself as the screen changed, and said nothing of it: a person pressed Refresh to be sure
  NSDate *readAt = [NSDate dateWithTimeIntervalSince1970:1795000000];
  NSDateFormatter *clock = [NSDateFormatter new];
  clock.timeStyle = NSDateFormatterMediumStyle;
  clock.dateStyle = NSDateFormatterNoStyle;
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"read": @(readAt.timeIntervalSince1970 * 1000)}];
  NSArray<MVOutlineRow *> *named = [pane.rows filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"help CONTAINS '.'"]];
  MVCheck(@"views: a row names a view's class without its package or module, the help whole", named.count && ![named.firstObject.title containsString:@"."] && [named.firstObject.help containsString:[named.firstObject.title stringByReplacingOccurrencesOfString:@"<…>" withString:@""]], [NSString stringWithFormat:@"%@ for %@", named.firstObject.title, named.firstObject.help]);
  MVCheck(@"views: it says when it read, and that it reads again as the screen changes, its views kept", [pane.when isEqual:MVFormat(@"Read at %@, and again as the screen changes", @[[clock stringFromDate:readAt]])] && pane.rows.count == drawn && scene.planes == drawn, pane.when);
  NSView *list = [pane valueForKey:@"_tree"];
  NSTextField *hint = [pane valueForKey:@"_hint"];
  [pane layoutSubtreeIfNeeded];
  // the picture and the card left the list two rows at the Inspector's height
  MVCheck(@"views: the outline has room for six rows at least, and the card with no view chosen says so in words", NSHeight(list.frame) >= 6 * ((MVOutline *)list).rowHeight && !hint.isHiddenOrHasHiddenAncestor && !(hint.font.fontDescriptor.symbolicTraits & NSFontDescriptorTraitMonoSpace) && [pane.detail isEqual:MVWord(@"Choose a view on the picture or in the list")], [NSString stringWithFormat:@"%.0f high in %.0f; %@", NSHeight(list.frame), NSHeight(pane.bounds), pane.detail]);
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
    NSArray *feed = MVViewsMany(kMany);
    [scene showViews:feed picture:nil];
    checkClicks(scene, feed, spread.intValue ? @"on 322 views, the layers spread" : @"on 322 views, the layers together");
    [scene showViews:views picture:picture];
  }
  scene.spread = 0;
  checkPicture(scene, views, picture);
  look(scene, @"views-straight");
  // a picture of a window kept behind held the 3D's first frame, or none: what a person checking the pane was shown
  NSString *taken = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-views-window-%d.png", getpid()]];
  [scene setNeedsDisplay:YES];
  MVWriteWindowPart(window.nsWindow, [scene convertRect:scene.bounds toView:nil], taken);
  NSBitmapImageRep *inWindow = [[NSBitmapImageRep alloc] initWithData:[NSData dataWithContentsOfFile:taken]];
  [NSFileManager.defaultManager removeItemAtPath:taken error:nil];
  NSMutableSet<NSString *> *tones = [NSMutableSet set];
  for (NSInteger x = 1; x < 10; x++)
    for (NSInteger y = 1; y < 10; y++) {
      NSColor *c = [[inWindow colorAtX:inWindow.pixelsWide * x / 10 y:inWindow.pixelsHigh * y / 10] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
      [tones addObject:[NSString stringWithFormat:@"%.1f %.1f %.1f", c.redComponent, c.greenComponent, c.blueComponent]];
    }
  MVCheck(@"views: a picture of the window kept behind shows the 3D as it stands now", !scene.device || tones.count > 5, [NSString stringWithFormat:@"%lu tones in %ldx%ld", (unsigned long)tones.count, (long)inWindow.pixelsWide, (long)inWindow.pixelsHigh]);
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
  NSString *labelKey = [pane valueForKey:@"_keys"][(NSUInteger)label];
  MVCheck(@"views: the row of the view chosen is chosen too, and stands open in the outline", [[pane.rows valueForKey:@"key"] containsObject:labelKey] && [[[pane valueForKey:@"_tree"] selected].key isEqual:labelKey], labelKey);
  // Copy Picture: the view chosen alone, cut from the picture at its frame, to the board of a viewer kept behind
  [MVPlaceBoard() clearContents];
  [window pokeClick:@"viewsCopy"];
  NSImage *copied = [[NSImage alloc] initWithPasteboard:MVPlaceBoard()];
  NSBitmapImageRep *cut = copied ? [[NSBitmapImageRep alloc] initWithData:copied.TIFFRepresentation] : nil;
  NSRect frame = NSIntegralRect(rectOf(views[label]));
  NSColor *middle = [[cut colorAtX:cut.pixelsWide / 2 y:cut.pixelsHigh / 2] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  NSColor *drawnThere = [[rep colorAtX:(NSInteger)NSMidX(frame) y:(NSInteger)NSMidY(frame)] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  MVCheck(@"views: Copy Picture puts the view chosen on the board, cut from the screen's picture at its frame", cut && cut.pixelsWide == (NSInteger)NSWidth(frame) && cut.pixelsHigh == (NSInteger)NSHeight(frame) && fabs(middle.redComponent - drawnThere.redComponent) < 0.02 && fabs(middle.greenComponent - drawnThere.greenComponent) < 0.02, [NSString stringWithFormat:@"%ldx%ld for %@", (long)cut.pixelsWide, (long)cut.pixelsHigh, NSStringFromRect(frame)]);
  MVCheck(@"views: and says Copied, under the toolbar and to a screen reader, as its button has no words to turn", [MVToastOf(window.nsWindow).words isEqual:MVWord(@"Copied")] && [MVLastAnnounced() isEqual:MVWord(@"Copied")], MVToastOf(window.nsWindow).words);
  // a read by itself found the same views, as a counter's words SwiftUI draws changed: the screen's picture taken anew,
  // of one colour here, is the one drawn and cut from, the view chosen kept
  NSBitmapImageRep *anew = [[NSBitmapImageRep alloc] initWithData:MVViewsPainted(@[views[0]], screen).TIFFRepresentation];
  NSString *now = [file stringByAppendingString:@"-now.png"];
  [[anew representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:now atomically:YES];
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"read": @(readAt.timeIntervalSince1970 * 1000),
               @"picture": now}];
  [MVPlaceBoard() clearContents];
  [window pokeClick:@"viewsCopy"];
  cut = [[NSBitmapImageRep alloc] initWithData:[[NSImage alloc] initWithPasteboard:MVPlaceBoard()].TIFFRepresentation];
  middle = [[cut colorAtX:cut.pixelsWide / 2 y:cut.pixelsHigh / 2] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  NSColor *painted = [[anew colorAtX:1 y:1] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  MVCheck(@"views: a read by itself that found the same views shows the screen's picture taken anew, the view chosen kept", scene.chosen == label && scene.planes == drawn && cut && fabs(middle.redComponent - painted.redComponent) < 0.02 && fabs(middle.greenComponent - painted.greenComponent) < 0.02, [NSString stringWithFormat:@"%ld chosen; %@ for %@", (long)scene.chosen, middle, painted]);
  [NSFileManager.defaultManager removeItemAtPath:now error:nil];
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"picked": @(label),
               @"ok": @YES,
               @"constraints": @[@"top = superview.top @1000 (UISV-canvas-connection)", @"bottom = #uikit_table.top - 8 @1000 (UISV-spacing)"]}];
  MVCheck(@"views: the view chosen shows whole, its constraints as an agent reads them", [pane.detail hasPrefix:@"UILabel\nName\tuikit_label\n"] && [pane.detail containsString:@"\nPlace\t"] && [pane.detail containsString:@"\nSize\t"] && ![pane.detail containsString:@"#uikit_label"] && [pane.detail containsString:@"bottom = #uikit_table.top - 8 @1000 (UISV-spacing)"], pane.detail);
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
  MVCheck(@"views: to a screen reader the 3D is a picture, its views a list it reads", [scene.accessibilityRole isEqual:NSAccessibilityImageRole] && scene.accessibilityLabel.length > 0 && [[pane valueForKey:@"_tree"] accessibilityLabel].length > 0, scene.accessibilityLabel);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @NO,
               @"text": @"no activity has the focus to read its views",
               @"views": @[]}];
  MVEmptyState *none = [pane valueForKey:@"_none"];
  MVCheck(@"views: why none were read begins as a sentence does, whole in the views' place", !none.isHiddenOrHasHiddenAncestor && !none.waits && [none.title.stringValue isEqual:MVWord(@"No views to show")] && [none.words.stringValue isEqual:@"No activity has the focus to read its views"] && [pane.said isEqual:MVWord(@"The app's views")], none.words.stringValue);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @NO,
               @"text": @"dev.app runs without the view probe",
               @"views": @[],
               @"probe": @YES}];
  [sent removeAllObjects];
  [window pokeClick:@"viewsProbe"];
  MVPump(0.1);
  MVCheck(@"views: where the app has no probe, it says so in their place, an app's id as it is, and offers to start it with one", scene.planes == 0 && [none.words.stringValue isEqual:@"dev.app runs without the view probe"] && [sent.lastObject isEqual:@{@"op": @"control", @"name": @"viewsProbe"}], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @NO,
               @"text": @"In-app capture restarts the app: stop the recording first",
               @"views": @[],
               @"probe": @YES}];
  MVCheck(@"views: one refused while a recording runs waits for nothing, and its button stays to be pressed after it", !none.waits && [none.words.stringValue isEqual:MVWord(@"In-app capture restarts the app: stop the recording first")] && MVFindControl(pane, @"viewsProbe") != nil && !MVFindControl(pane, @"viewsProbe").isHiddenOrHasHiddenAncestor, none.words.stringValue);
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
  MVCheck(@"views: a Flutter app's own widgets stand as rows under their heading, and are counted", pane.rows.count == drawn + 4 && [pane.rows[drawn].key isEqual:@"widgets"] && [pane.rows[drawn].title isEqual:MVWord(@"Flutter widgets")] && [pane.rows[drawn + 3].detail isEqual:@"main.dart:73  “Send”  @xzbf"] && [pane.said isEqual:[NSString stringWithFormat:@"%lu views. Most are drawn by Flutter. 3 Flutter widgets are the app's own.", (unsigned long)drawn]], [NSString stringWithFormat:@"%lu rows; %@", (unsigned long)pane.rows.count, pane.said]);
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
  // an Android view's id began with its app's package, and the row was cut off at the Inspector's width
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": @[@{@"class": @"UIKit.(FloatingBarHostingView in $1c568131c)<UIKit.FloatingBarContainer>",
                             @"rect": @{@"x": @0, @"y": @0, @"width": @402, @"height": @874}}]}];
  MVCheck(@"views: a row names a Swift type private to its file by its name alone", [pane.rows.firstObject.title isEqual:@"FloatingBarHostingView<…>"], pane.rows.firstObject.title);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"platform": @"android",
               @"views": @[@{@"class": @"android.widget.FrameLayout",
                             @"id": @"android:id/content",
                             @"rect": @{@"x": @0, @"y": @0, @"width": @1080, @"height": @2400}},
                           @{@"class": @"android.widget.Button",
                             @"id": @"dev.appdyno.fixture:id/fetch",
                             @"rect": @{@"x": @32, @"y": @214, @"width": @1016, @"height": @126},
                             @"parent": @0}]}];
  MVCheck(@"views: a row names an Android view's id without its app's package, the system's as they are", pane.rows.count == 2 && [pane.rows.lastObject.detail hasPrefix:@"#fetch  "] && [pane.rows.firstObject.detail hasPrefix:@"#android:id/content  "], [[pane.rows valueForKey:@"detail"] componentsJoinedByString:@" | "]);
  NSOutlineView *outline = ((MVOutline *)[pane valueForKey:@"_tree"]).outlineView;
  MVCheck(@"views: a view's row stands under the view it is in, open, with a symbol of its kind", [outline levelForRow:0] == 0 && [outline levelForRow:1] == 1 && [outline parentForItem:pane.rows.lastObject] == pane.rows.firstObject && ![pane.rows.lastObject.title hasPrefix:@" "] && [pane.rows.lastObject.symbol isEqual:@"capsule"] && [pane.rows.firstObject.symbol isEqual:@"rectangle"], pane.rows.lastObject.title);
  NSArray *deep = @[@{}, @{@"parent": @0}, @{@"parent": @1}, @{@"parent": @5}];
  MVCheck(@"views: a view's depth counts its parents, and stops at one listed after it", MVViewDepth(deep, 2) == 2 && MVViewDepth(deep, 3) == 0, nil);
  [pane show:@{@"op": @"answer",
               @"name": @"views",
               @"ok": @YES,
               @"views": views,
               @"picture": file}];
  [scene turnTo:-28 pitch:12];
  scene.spread = 0.5;
  look(scene, @"views-turned");
  checkDrag(window, scene);
  MVCheckViewsTree(window);
  MVCheckViewsTurn(scene);
  [window pokeClick:@"tabPerformance"];
  MVPump(0.1);
  MVCheck(@"views: hidden, it stops reading and takes its mark away", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                                 @"pane": @"views",
                                                                                                 @"on": @NO}] &&
                                                                          marked.lastObject == NSNull.null,
          sent.description);
  // it reads again as it next shows: nothing of this read stays meanwhile
  MVCheck(@"views: hidden, it keeps no view, plane or row of its last read", scene.planes == 0 && pane.rows.count == 0 && scene.screen.width == 0, [NSString stringWithFormat:@"%lu planes, %lu rows", (unsigned long)scene.planes, (unsigned long)pane.rows.count]);
  [NSFileManager.defaultManager removeItemAtPath:file error:nil];
}
