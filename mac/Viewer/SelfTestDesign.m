// The Design pane in a window kept behind, told as the parent tells it: the sign-up frame of the repo's tests (SIGN_UP,
// packages/testing) compared with a screen planted with three changes, its title moved, its button recoloured and its
// hint removed, and a word the screen adds. Real clicks where a person clicks: Compare, the card's buttons and Post. Figma
// is never reached: what the parent is asked is kept, and its answers are told as the hub's part gives them.
#import "DesignPane.h"
#import "Figma.h"
#import "List.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

static NSString *const kFile = @"https://www.figma.com/design/AbCdEf1234567890/Sign-up";
static const double kFrameWide = 393, kFrameTall = 852;

/// A box of the frame, in its points, as parts of the screen it stands on whole.
static NSDictionary *part(double x, double y, double w, double h) {
  return @{@"x": @(x / kFrameWide),
           @"y": @(y / kFrameTall),
           @"w": @(w / kFrameWide),
           @"h": @(h / kFrameTall)};
}

static NSDictionary *nodeOf(NSString *id, NSString *type, NSString *name) {
  NSString *link = [NSString stringWithFormat:@"%@?node-id=%@", kFile, [id stringByReplacingOccurrencesOfString:@":" withString:@"-"]];
  return name ? @{@"id": id, @"type": type, @"name": name, @"link": link} : @{@"id": id, @"type": type, @"link": link};
}

/// A difference as the hub's part tells it, its line as `check_screen` says it.
static NSDictionary *row(NSString *kind, NSString *label, NSString *says, NSString *sure, NSDictionary *_Nullable node, NSDictionary *_Nullable screen, NSDictionary *_Nullable design) {
  NSString *mark = [kind isEqual:@"differs"] ? @"≠" : [kind isEqual:@"missing"] ? @"−"
                                                                                : @"+";
  NSMutableDictionary *d = [@{@"kind": kind,
                              @"label": label,
                              @"says": @[says],
                              @"confidence": sure,
                              @"line": [NSString stringWithFormat:@"%@ \"%@\": %@. %@. node %@", mark, label, says, sure, node[@"id"] ?: @""]} mutableCopy];
  if (node) d[@"node"] = node;
  if (screen) d[@"screen"] = screen;
  if (design) d[@"design"] = design;
  return d;
}

NSDictionary *MVDesignSaid(NSUInteger more, NSString *_Nullable picture) {
  NSMutableArray *rows = [@[
    row(@"differs", @"Create your account", @"12 pt lower", @"certain", nodeOf(@"1:2", @"TEXT", nil), part(24, 112, 345, 34), part(24, 100, 345, 34)),
    row(@"differs", @"Sign up", @"fill #1E88E5, design #0D47A1", @"certain", nodeOf(@"1:4", @"INSTANCE", @"Button/Primary"), part(24, 610, 345, 50), part(24, 610, 345, 50)),
    row(@"missing", @"We never share your email", @"not on the screen", @"likely", nodeOf(@"1:3", @"TEXT", nil), nil, part(24, 150, 345, 20)),
    row(@"extra", @"Skip", @"not in the design", @"likely", nil, part(320, 56, 49, 20), nil),
  ] mutableCopy];
  // a long list's worth more, each a box of its own on a grid
  for (NSUInteger i = 0; i < more; i++)
    [rows addObject:row(@"differs", [NSString stringWithFormat:@"Row %lu", (unsigned long)i], @"3 pt to the right", @"likely", nodeOf([NSString stringWithFormat:@"2:%lu", (unsigned long)i], @"TEXT", nil), part(8 + (i % 6) * 64, 180 + (i / 6) * 11, 56, 9), nil)];
  NSMutableDictionary *said = [@{@"headline": @"Design \"Sign up\" 393×852 on iPhone 17 Pro 402×874",
                                 @"frame": @{@"name": @"Sign up", @"width": @393, @"height": @852, @"url": [kFile stringByAppendingString:@"?node-id=1-1"]},
                                 @"device": @"iPhone 17 Pro",
                                 @"unit": @"pt",
                                 @"compared": @(8 + more),
                                 @"matched": @(7 + more),
                                 @"below": @0,
                                 @"rows": rows,
                                 @"notCompared": @[@"type sizes: the screen gives none"],
                                 @"unread": @[]} mutableCopy];
  if (picture) {
    said[@"picture"] = picture;
    said[@"place"] = @{@"x": @0,
                       @"y": @0,
                       @"w": @1,
                       @"h": @1};
  } else said[@"noPicture"] = @"no sign-up.png beside the frame";
  return @{@"op": @"answer",
           @"name": @"design",
           @"ok": @YES,
           @"text": said[@"headline"],
           @"compared": said};
}

/// The sign-up screen in `size`: as designed, or as the app draws it with its three changes and the word it adds.
static void paint(CGContextRef c, CGSize size, BOOL designed, double shift) {
  NSGraphicsContext *was = NSGraphicsContext.currentContext;
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithCGContext:c flipped:YES];
  CGContextTranslateCTM(c, 0, size.height);
  CGContextScaleCTM(c, size.width / kFrameWide, -size.height / kFrameTall);
  [NSColor.whiteColor setFill];
  NSRectFill(NSMakeRect(0, 0, kFrameWide, kFrameTall));
  NSDictionary *title = @{NSFontAttributeName: [NSFont systemFontOfSize:28 weight:NSFontWeightBold], NSForegroundColorAttributeName: [NSColor colorWithWhite:0.07 alpha:1]};
  NSDictionary *body = @{NSFontAttributeName: [NSFont systemFontOfSize:15], NSForegroundColorAttributeName: [NSColor colorWithWhite:0.62 alpha:1]};
  NSDictionary *button = @{NSFontAttributeName: [NSFont systemFontOfSize:17 weight:NSFontWeightSemibold], NSForegroundColorAttributeName: NSColor.whiteColor};
  [@"Create your account" drawAtPoint:NSMakePoint(24, designed ? 100 : 112) withAttributes:title];
  if (designed) [@"We never share your email" drawAtPoint:NSMakePoint(24, 150) withAttributes:body];
  else [@"Skip" drawAtPoint:NSMakePoint(330, 56) withAttributes:body];
  [(designed ? [NSColor colorWithRed:0.05 green:0.28 blue:0.63 alpha:1] : [NSColor colorWithRed:0.12 green:0.53 blue:0.9 alpha:1]) setFill];
  [[NSBezierPath bezierPathWithRoundedRect:NSMakeRect(24, 610, 345, 50) xRadius:12 yRadius:12] fill];
  [@"Sign up" drawAtPoint:NSMakePoint(164, 624) withAttributes:button];
  [[NSColor colorWithWhite:0.96 alpha:1] setFill];
  NSRectFill(NSMakeRect(0, 769, kFrameWide, 83));
  // what moves on a live screen: a bar that slides as a list scrolls
  [[NSColor colorWithWhite:0.85 alpha:1] setFill];
  NSRectFill(NSMakeRect(24 + shift, 300, 120, 8));
  [@"Home" drawAtPoint:NSMakePoint(36, 805) withAttributes:@{NSFontAttributeName: [NSFont systemFontOfSize:11], NSForegroundColorAttributeName: [NSColor colorWithWhite:0.26 alpha:1]}];
  NSGraphicsContext.currentContext = was;
}

NSString *MVDesignPicture(void) {
  NSString *file = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-design-test-%d.png", getpid()]];
  if ([NSFileManager.defaultManager fileExistsAtPath:file]) return file;
  NSBitmapImageRep *bits = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:786 pixelsHigh:1704 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  paint([NSGraphicsContext graphicsContextWithBitmapImageRep:bits].CGContext, CGSizeMake(786, 1704), YES, 0);
  [[bits representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES];
  return file;
}

CVPixelBufferRef MVDesignScreen(double shift) {
  CVPixelBufferRef picture = NULL;
  CVPixelBufferCreate(NULL, 786, 1704, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef) @{(id)kCVPixelBufferIOSurfacePropertiesKey: @{}}, &picture);
  CVPixelBufferLockBaseAddress(picture, 0);
  CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
  CGContextRef c = CGBitmapContextCreate(CVPixelBufferGetBaseAddress(picture), 786, 1704, 8, CVPixelBufferGetBytesPerRow(picture), space, (CGBitmapInfo)kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Little);
  paint(c, CGSizeMake(786, 1704), NO, shift);
  CGContextRelease(c);
  CGColorSpaceRelease(space);
  CVPixelBufferUnlockBaseAddress(picture, 0);
  return picture;
}

@implementation MVWindow (DesignTest)
- (void)showScreen:(CVPixelBufferRef)picture {
  [_layers showImage:picture];
}
@end

MVWindow *MVDesignWindow(NSAppearanceName appearance, NSSize size) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"iPhone 17 Pro",
                      @"look": @{@"name": @"iPhone 17 Pro", @"frame": @{@"model": @"iPhone 17 Pro", @"platform": @"ios"}, @"controls": @[@"home", @"lock"]}}];
  [window setPicture:CGSizeMake(786, 1704)];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:appearance];
  [window.nsWindow setContentSize:size];
  CVPixelBufferRef screen = MVDesignScreen(0);
  [window showScreen:screen];
  CVBufferRelease(screen);
  [window showPane:MVPaneDesign];
  [window.nsWindow setContentSize:size];
  MVPump(0.05);
  return window;
}

/// A view by its name, a field or a text as well as a control, the nearest first.
static id _Nullable found(NSView *root, NSString *name) {
  NSMutableArray<NSView *> *queue = [NSMutableArray arrayWithObject:root];
  while (queue.count) {
    NSView *one = queue.firstObject;
    [queue removeObjectAtIndex:0];
    if ([one.identifier isEqual:name]) return one;
    [queue addObjectsFromArray:one.subviews];
  }
  return nil;
}

/// The same place within half a point: a layer's frame is kept as its position and bounds.
static BOOL near(NSRect a, NSRect b) {
  return fabs(NSMinX(a) - NSMinX(b)) < 0.5 && fabs(NSMinY(a) - NSMinY(b)) < 0.5 && fabs(NSWidth(a) - NSWidth(b)) < 0.5 && fabs(NSHeight(a) - NSHeight(b)) < 0.5;
}

static NSArray<NSString *> *titles(MVDesignPane *pane) {
  return [pane.rows valueForKey:@"title"];
}

static void typed(NSTextField *field, NSString *words) {
  field.stringValue = words;
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:field];
}

/// With nothing typed there is nothing to compare: Compare is dimmed and says what it waits for, and so is Refresh, which
/// compares the same frame again, until one was compared.
static void checkEmpty(MVDesignPane *pane) {
  NSTextField *field = found(pane, @"designFrame");
  NSButton *compare = (NSButton *)MVFindControl(pane, @"designCompare"), *again = pane.head.refresh;
  BOOL held = !compare.enabled && !again.enabled && [compare.toolTip isEqual:MVWord(@"Paste a Figma link or choose a frame's file first")];
  typed(field, @"   ");
  held = held && !compare.enabled;
  typed(field, kFile);
  BOOL offered = compare.enabled && !again.enabled && [compare.toolTip isEqual:MVWord(@"Compares the screen shown with the frame")];
  typed(field, @"");
  MVCheck(@"design: with no frame named, Compare and Refresh are dimmed, and Compare says what it waits for", held && !compare.enabled, compare.toolTip);
  MVCheck(@"design: Compare is offered as soon as a frame is named", offered, nil);
}

/// A link typed and Compare clicked: the parent is asked, and with no token saved it says where to save one.
static void checkLink(MVWindow *window, MVDesignPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSString *link = [kFile stringByAppendingString:@"?node-id=1-1"];
  NSTextField *field = found(pane, @"designFrame");
  typed(field, link);
  [sent removeAllObjects];
  MVClickControl(window.nsWindow, MVFindControl(pane, @"designCompare"), @"designCompare");
  MVCheck(@"design: Compare asks the parent to compare the screen with the link typed, once", [sent isEqual:@[@{@"op": @"control", @"name": @"designCompare", @"design": link}]], sent.description);
  MVCheck(@"design: with no token saved, the pane says a link needs one and where to save it", MVStands(MVFindControl(pane, @"designSettings"), pane), nil);
  [pane show:@{@"op": @"answer",
               @"name": @"design",
               @"ok": @NO,
               @"text": @"No Figma token is saved",
               @"hint": @"Add one in Settings › Figma, or drop the frame's file here"}];
  MVCheck(@"design: a link refused for its token says so, and what to do, in the window's words", [pane.head.band.said isEqual:MVWord(@"No Figma token is saved")] && [pane.head.band.hint isEqual:MVWord(@"Add one in Settings › Figma, or drop the frame's file here")], pane.head.band.said);
}

/// The comparison listed by kind, each with its words and how sure; one chosen, said whole and marked on the picture.
static void checkList(MVWindow *window, MVDesignPane *pane) {
  [pane show:MVDesignSaid(0, MVDesignPicture())];
  NSArray *expected = @[[NSString stringWithFormat:@"%@ · 2", MVWord(@"Differs")], @"“Create your account”", @"“Sign up”", [NSString stringWithFormat:@"%@ · 1", MVWord(@"Missing")], @"“We never share your email”", [NSString stringWithFormat:@"%@ · 1", MVWord(@"Extra")], @"“Skip”"];
  MVCheck(@"design: the differences by kind, Differs, Missing and Extra, each counted", [titles(pane) isEqual:expected], titles(pane).description);
  MVRow *moved = pane.rows[1];
  NSString *says = [NSString stringWithFormat:@"%@ · %@", MVFindingWords(@"12 pt lower"), MVWord(@"Certain")];
  MVCheck(@"design: a row says what stands apart and how sure, with its kind's own symbol", [moved.detail isEqual:says] && [moved.symbol isEqual:MVDesignSymbol(@"differs")] && ![pane.rows[4].symbol isEqual:moved.symbol], moved.detail);
  MVCheck(@"design: the head says what was compared, on what, and what was found", [pane.said containsString:MVFormat(@"“%@” on %@", @[@"Sign up", @"iPhone 17 Pro"])], pane.said);
  MVCheck(@"design: the comparison is drawn over the device with the compare bar under it", window.designShow.compared && !window.designShow.bar.hidden && window.designShow.outlined == 4 && window.designRoom > 0, nil);
  [pane choose:@"0"];
  NSView *card = MVFindControl(pane, @"designOpen").superview;
  CALayer *mark = nil;
  for (CALayer *layer in window.screenView.layer.sublayers)
    if (layer.zPosition == 19) mark = layer;
  NSRect want = MVMarkFrame(MVDesignPlaceOf(MVDesignSaid(0, nil)[@"compared"][@"rows"][0]), window.screenView.bounds.size);
  MVCheck(@"design: a difference chosen is marked where the screen has it, with the mark the other panes use", mark && !mark.hidden && near(NSRectFromCGRect(mark.frame), want), NSStringFromRect(NSRectFromCGRect(mark.frame)));
  MVCheck(@"design: and said whole under the list, its buttons with it", card && MVStands(card, pane), nil);
  [pane choose:@"2"];
  MVCheck(@"design: one the screen is missing is marked where the design has it", mark && !mark.hidden && NSMinY(NSRectFromCGRect(mark.frame)) > NSMidY(window.screenView.bounds), nil);
}

/// Open in Figma opens its node's link, and Copy copies what the comparison says of it with the link.
static void checkActs(MVWindow *window, MVDesignPane *pane) {
  [pane choose:@"1"];
  MVClickControl(window.nsWindow, MVFindControl(pane, @"designOpen"), @"designOpen");
  MVCheck(@"design: Open in Figma opens the node of the difference chosen", [MVLastOpened() isEqual:[kFile stringByAppendingString:@"?node-id=1-4"]], MVLastOpened());
  [MVPlaceBoard() clearContents];
  MVClickControl(window.nsWindow, MVFindControl(pane, @"designCopy"), @"designCopy");
  NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
  MVCheck(@"design: Copy copies its line, its node and element, and the node's link", [copied hasPrefix:@"≠ \"Sign up\": fill #1E88E5"] && [copied hasSuffix:@"node-id=1-4"], copied);
  MVList *list = nil;
  for (NSMutableArray<NSView *> *queue = [NSMutableArray arrayWithObject:pane]; queue.count && !list; [queue removeObjectAtIndex:0]) {
    if ([queue[0] isKindOfClass:MVList.class]) list = (MVList *)queue[0];
    [queue addObjectsFromArray:queue[0].subviews];
  }
  NSArray *offered = [list.rowMenu.itemArray valueForKey:@"title"];
  NSArray<NSAccessibilityCustomAction *> * (^actions)(MVRow *) = list.rowActions ?: ^NSArray<NSAccessibilityCustomAction *> *(__unused MVRow *row) {
    return @[];
  };
  NSArray<NSAccessibilityCustomAction *> *onHint = actions(pane.rows[4]), *onSkip = actions(pane.rows[6]);
  [MVPlaceBoard() clearContents];
  BOOL byReader = onHint.lastObject.handler() && [[MVPlaceBoard() stringForType:NSPasteboardTypeString] hasPrefix:@"− \"We never share your email\""];
  MVCheck(@"design: each row offers Open in Figma and Copy to a secondary click and to a screen reader, Open where it has a node, and a heading none", [offered isEqual:@[MVWord(@"Open in Figma"), MVWord(@"Copy")]] && onHint.count == 2 && onSkip.count == 1 && !actions(pane.rows[0]).count && byReader, offered.description);
  [pane choose:@"3"];
  MVCheck(@"design: one with no node in Figma cannot be opened there", !((NSButton *)MVFindControl(pane, @"designOpen")).enabled, nil);
}

/// Comment in Figma… only where the token was saved with the scope to comment; Post sends the words once, a refusal
/// keeps them, and one posted closes the sheet.
static void checkComment(MVWindow *window, MVDesignPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane choose:@"1"];
  NSButton *comment = MVFindControl(pane, @"designComment");
  [MVFigma.shared heard:@{@"saved": @YES,
                          @"scopes": @[@"file_content:read"],
                          @"cache": @{}}];
  MVCheck(@"design: no Comment in Figma where the token was not given the scope to comment", comment.isHiddenOrHasHiddenAncestor, nil);
  [MVFigma.shared heard:@{@"saved": @YES,
                          @"scopes": @[@"file_content:read", @"file_comments:write"],
                          @"cache": @{}}];
  MVCheck(@"design: Comment in Figma where it was", !comment.isHiddenOrHasHiddenAncestor, nil);
  // where macOS posts no click, the sheet is opened by the button's own press, for the checks below that claim none
  if (MVMayClick()) MVClickControl(window.nsWindow, comment, @"designComment");
  else [comment performClick:nil];
  MVPumpUntil(1, ^BOOL {
    return pane.commentSheet != nil;
  });
  NSString *draft = MVFormat(@"“%@”: %@. Seen on %@.", @[@"Sign up", MVFindingWords(@"fill #1E88E5, design #0D47A1"), @"iPhone 17 Pro"]);
  MVCheck(@"design: the sheet stands with the words written for the person to change", [pane.commentWords isEqual:draft], pane.commentWords);
  NSWindow *sheet = pane.commentSheet;
  ((NSTextView *)found(sheet.contentView, @"designCommentText")).string = @"Sign up is a lighter blue than the design.";
  [sent removeAllObjects];
  MVClickControl(sheet, MVFindControl(sheet.contentView, @"designCommentPost"), @"designCommentPost");
  MVClickControl(sheet, MVFindControl(sheet.contentView, @"designCommentPost"), @"designCommentPost");
  NSDictionary *asked = @{@"op": @"control", @"name": @"designComment", @"link": [kFile stringByAppendingString:@"?node-id=1-4"], @"message": @"Sign up is a lighter blue than the design."};
  MVCheck(@"design: Post asks the parent to post the words to the node, once until it answers", [sent isEqual:@[asked]], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"design",
               @"posted": @NO,
               @"ok": @NO,
               @"text": @"Figma refused the saved token (403, \"Token expired\")",
               @"hint": @"Make a new token in Figma, then save it in Settings › Figma"}];
  MVCheck(@"design: a refusal is said in the sheet, and the words written stay", pane.commentSheet && [pane.commentWords isEqual:@"Sign up is a lighter blue than the design."], pane.commentWords);
  [pane show:@{@"op": @"answer",
               @"name": @"design",
               @"posted": @YES,
               @"ok": @YES,
               @"text": @"Posted in Figma"}];
  MVPump(0.05);
  MVCheck(@"design: posted, the sheet closes and the pane says so", !pane.commentSheet && [pane.head.band.said isEqual:MVWord(@"Posted in Figma")], pane.head.band.said);
}

/// Device › Compare with Design… and a link or a frame's file dropped: the pane, its field, and a compare asked.
static void checkWays(MVWindow *window, NSMutableArray<NSDictionary *> *sent) {
  [window showPane:MVPaneLogs];
  NSMenu *menu = [NSMenu new];
  MVFillDeviceMenu(menu, @[@"home"]);
  NSMenuItem *item = [menu itemAtIndex:[menu indexOfItemWithRepresentedObject:@"compareDesign"]];
  [window control:item];
  MVCheck(@"design: Device › Compare with Design… shows the pane, its field taking the keyboard", [item.title isEqual:MVWord(@"Compare with Design…")] && window.inspector.chosen == MVPaneDesign && [window.nsWindow.firstResponder isKindOfClass:NSText.class], item.title);
  NSToolbarItem *offered = [window.bar toolbar:window.bar.toolbar itemForItemIdentifier:@"compareDesign" willBeInsertedIntoToolbar:NO];
  MVCheck(@"design: the toolbar's customization sheet offers it, with its words", [[window.bar toolbarAllowedItemIdentifiers:window.bar.toolbar] containsObject:@"compareDesign"] && [offered.label isEqual:MVWord(@"Compare with Design…")], offered.label);
  NSPasteboard *board = [NSPasteboard pasteboardWithUniqueName];
  NSDictionary<NSString *, id> *drops = @{
    @"https://www.figma.com/design/AbCdEf1234567890/Sign-up?node-id=1-1": @YES,
    @"http://www.figma.com/design/AbCdEf1234567890/Sign-up": @NO,
    @"https://figma.com.example.org/design/x": @NO,
    @"/tmp/sign-up.json": @YES,
    @"/tmp/sign-up.png": @NO,
  };
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *drop in drops) {
    [board clearContents];
    [board writeObjects:@[[drop hasPrefix:@"/"] ? [NSURL fileURLWithPath:drop] : [NSURL URLWithString:drop]]];
    NSString *taken = MVDesignIn(board);
    if ((taken != nil) != [drops[drop] boolValue]) [wrong addObject:drop];
  }
  [board releaseGlobally];
  MVCheck(@"design: a dropped figma.com link over https or a frame's file is taken, and nothing else", !wrong.count, wrong.description);
  [sent removeAllObjects];
  [window compareDropped:@"/tmp/sign-up.json"];
  MVCheck(@"design: one dropped on the window is compared by the pane", [sent.lastObject[@"design"] isEqual:@"/tmp/sign-up.json"], sent.description);
}

/// The picture `MVWriteWindowPart` writes, Snapshot.m's, for the caller to let go.
CGImageRef _Nullable MVWindowImageCreate(NSWindow *window, NSRect part) CF_RETURNS_RETAINED;

/// How far from its row's middle the mark of row `at` stands, as the window server has the window: the middle of what in
/// the mark's column is not the row's ground, NAN where nothing is.
static double markOff(NSWindow *window, NSTableView *table, NSInteger at) {
  NSView *cell = [table viewAtColumn:0 row:at makeIfNecessary:NO];
  NSRect row = [table convertRect:[table rectOfRow:at] toView:nil];
  NSRect column = [cell convertRect:NSMakeRect([[cell valueForKey:@"indent"] doubleValue], 0, 18, 1) toView:nil];
  CGImageRef image = cell ? MVWindowImageCreate(window, NSMakeRect(NSMinX(column), NSMinY(row), 18, NSHeight(row))) : NULL;
  if (!image) return NAN;
  size_t wide = CGImageGetWidth(image), high = CGImageGetHeight(image);
  NSMutableData *pixels = [NSMutableData dataWithLength:wide * high * 4];
  uint8_t *px = pixels.mutableBytes;
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef drawn = CGBitmapContextCreate(px, wide, high, 8, wide * 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
  CGContextDrawImage(drawn, CGRectMake(0, 0, wide, high), image);
  CGContextRelease(drawn);
  CGColorSpaceRelease(space);
  CGImageRelease(image);
  // the ground beside the mark, at the row's middle; the rows' edges, where the chosen row's fill ends, left out
  double scale = (double)high / NSHeight(row);
  const uint8_t *ground = px + ((high / 2) * wide + 1) * 4;
  long first = -1, last = -1;
  for (size_t y = (size_t)(3 * scale); y + 3 * scale < high; y++)
    for (size_t x = 0; x < wide; x++) {
      const uint8_t *p = px + (y * wide + x) * 4;
      if (MAX(MAX(abs(p[0] - ground[0]), abs(p[1] - ground[1])), abs(p[2] - ground[2])) < 48) continue;
      if (first < 0) first = (long)y;
      last = (long)y;
      break;
    }
  return first < 0 ? NAN : (first + last + 1) / 2.0 / scale - NSHeight(row) / 2;
}

/// Where row `at` stands as the list has it now: its height, the width its words wrap at, and the Inspector's width.
static NSString *rowNow(MVWindow *window, NSTableView *table, MVRow *row, NSInteger at) {
  return [NSString stringWithFormat:@"row %.0f high, wrapping at %.0f, Inspector %.0f", NSHeight([table frameOfCellAtColumn:0 row:at]), MVWrapWidth(table, row), NSWidth(window.inspectorInWindow)];
}

/// Whether row `at` stands whole at its row's middle now, its mark and its cell; `said` takes what it was found as.
static BOOL atMiddle(MVWindow *window, NSTableView *table, MVRow *row, NSInteger at, NSMutableArray<NSString *> *said) {
  [window.nsWindow layoutIfNeeded];
  [window.nsWindow displayIfNeeded];
  [CATransaction flush];
  MVPump(0.05);
  NSView *cell = [table viewAtColumn:0 row:at makeIfNecessary:NO];
  NSRect place = [table frameOfCellAtColumn:0 row:at], framed = [table convertRect:cell.bounds fromView:cell];
  double off = cell ? markOff(window.nsWindow, table, at) : NAN;
  [said addObject:[NSString stringWithFormat:@"%@: mark %.1f pt from the row's middle, cell %.0f high from %.0f where the row has %.0f from %.0f, drawn wrapping at %.0f", rowNow(window, table, row, at), off, NSHeight(framed), NSMinY(framed), NSHeight(place), NSMinY(place), [[cell valueForKey:@"wrapWide"] doubleValue]]];
  return cell && fabs(off) < 1.5 && fabs(NSMinY(framed) - NSMinY(place)) < 0.5 && fabs(NSHeight(framed) - NSHeight(place)) < 0.5;
}

/// A row whose words take another height as the Inspector's width changes under it stands at its row's middle: in the
/// sweep, Turkish "Sign up", 225 points of words, had its mark and words 7 points above its row's middle in each picture,
/// the Inspector made 326 points wide under it by the Turkish tabs, and English never. Here the Inspector's edge is drawn
/// to 400 points, as a person drags it, with the row chosen, and back: its cell, made anew as the column widened, took the
/// row's new height while the row stood at the old, and the row's resize carried it by the difference, 7 points either way.
static void checkWrapWidened(void) {
  MVTestTurkish(YES);
  MVWindow *window = MVDesignWindow(NSAppearanceNameDarkAqua, NSMakeSize(1240, 820));
  MVDesignPane *pane = window.inspector.design;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [MVFigma.shared heard:@{@"saved": @YES,
                          @"cache": @{}}];
  [pane show:MVDesignSaid(0, MVDesignPicture())];
  MVPumpUntil(2, ^BOOL {
    return window.designShow.picture.contents != nil;
  });
  [window.nsWindow displayIfNeeded];
  NSUInteger found = [pane.rows indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return [row.key isEqual:@"1"];
  }];
  MVList *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.documentView;
  NSView *in = window.inspector;
  while (in && ![in isKindOfClass:NSSplitView.class]) in = in.superview;
  NSSplitView *split = (NSSplitView *)in;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL whole = found != NSNotFound && split;
  if (whole) {
    MVRow *row = pane.rows[found];
    NSInteger at = (NSInteger)found;
    MVChooseRowForSetUp(list, row.title);
    MVPump(0.3);
    double was = MVWrapWidth(table, row), from = NSWidth(window.inspectorInWindow);
    whole = atMiddle(window, table, row, at, said);
    [split setPosition:NSWidth(split.bounds) - 400 ofDividerAtIndex:(NSInteger)split.arrangedSubviews.count - 2];
    MVPump(0.3);
    whole = atMiddle(window, table, row, at, said) && MVWrapWidth(table, row) > was + 0.5 && whole;
    [split setPosition:NSWidth(split.bounds) - from ofDividerAtIndex:(NSInteger)split.arrangedSubviews.count - 2];
    MVPump(0.3);
    whole = atMiddle(window, table, row, at, said) && fabs(MVWrapWidth(table, row) - was) < 0.5 && whole;
  } else [said addObject:found == NSNotFound ? @"no row 1" : @"no split"];
  MVCheck(@"design: a row whose words wrap anew as the Inspector's edge is dragged wider and back is drawn at its row's middle, in Turkish", whole, [said componentsJoinedByString:@"; then "]);
  [window.nsWindow orderOut:nil];
  MVTestTurkish(NO);
}

void MVCheckDesign(void) {
  MVWindow *window = MVDesignWindow(NSAppearanceNameAqua, NSMakeSize(1240, 820));
  MVDesignPane *pane = window.inspector.design;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array], *emitted = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [window showPane:MVPaneLogs];
  MVTapEmits(^(NSDictionary *message) {
    [emitted addObject:message];
  });
  [window showPane:MVPaneDesign];
  MVTapEmits(nil);
  MVCheck(@"design: shown, the pane asks how Figma's token stands, and never for the token", [emitted containsObject:@{@"op": @"hub", @"action": @"figma", @"do": @"status"}], emitted.description);
  MVCheck(@"design: nothing is said of a token before the parent has said how it stands", !MVStands(MVFindControl(pane, @"designSettings"), pane) || MVFigma.shared.known, nil);
  [MVFigma.shared heard:@{@"saved": @NO,
                          @"cache": @{}}];
  checkEmpty(pane);
  checkLink(window, pane, sent);
  checkList(window, pane);
  checkActs(window, pane);
  checkComment(window, pane, sent);
  MVCheckDesignBar(window);
  checkWays(window, sent);
  [window.nsWindow orderOut:nil];
  checkWrapWidened();
}
