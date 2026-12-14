// The Mac's own rules the sweep holds each surface to besides whole words and named controls: a control a pointer is sure
// to land on, words as the Mac writes them, and progress beside what says it waits. What broke a rule before 1.6 is known
// by name and leaves its list as it is fixed. And a surface's picture, with its labels beside it, where one is asked for.
#import "SelfTest.h"
#import "Window.h"

/// Each control found under 20×20 points, by its surface and name, with the size it had; each button's words not in
/// title case and each tooltip over 75 characters, by surface, in English.
static NSMutableDictionary<NSString *, NSString *> *gSmall;
static NSMutableOrderedSet<NSString *> *gWords;
/// Each surface whose words say it waits with no progress in sight, with those words.
static NSMutableOrderedSet<NSString *> *gWaits;
/// Each picture that is not its window whole, with what it was.
static NSMutableOrderedSet<NSString *> *gPartial;

/// Every control a person clicks that is under 20×20 points, the least a pointer is sure to land on (AX1). A button with
/// words is clicked on its words too, and is judged with them.
static void small(NSView *view, NSString *surface) {
  // a search field's own buttons are the system's, drawn at the size it gives every search field
  if (view.isHiddenOrHasHiddenAncestor || [view isKindOfClass:NSSearchField.class]) return;
  // an outline's disclosure triangle is AppKit's own, at AppKit's size: its row is what VoiceOver reads, and ←/→ open it
  if ([view.identifier isEqual:NSOutlineViewDisclosureButtonKey] && [view.superview isKindOfClass:NSTableRowView.class] && [view.superview.superview isKindOfClass:NSOutlineView.class]) return;
  BOOL control = [view isKindOfClass:NSButton.class] || [view isKindOfClass:NSSegmentedControl.class] || [view isKindOfClass:NSSwitch.class] || [view isKindOfClass:NSSlider.class];
  NSSize size = view.frame.size;
  if (control && (size.width < 20 || size.height < 20))
    gSmall[[NSString stringWithFormat:@"%@: %@ %@", surface, view.className, view.identifier ?: @"(no name)"]] = [NSString stringWithFormat:@"%.0f×%.0f", size.width, size.height];
  for (NSView *child in view.subviews) small(child, surface);
}

/// A button's or a menu item's words as the Mac writes them (WR1): each word capitalised, but for short articles,
/// conjunctions and prepositions inside, a name written its own way (iPhone, macOS, appdyno, fetch) and what stands in
/// quotes.
BOOL MVTitleCased(NSString *title) {
  NSSet *small = [NSSet setWithArray:@[@"a", @"an", @"and", @"as", @"at", @"but", @"by", @"for", @"from", @"in", @"into", @"nor", @"of", @"off", @"on", @"onto", @"or", @"over", @"per", @"so", @"the", @"to", @"up", @"via", @"with", @"yet"]];
  NSSet *names = [NSSet setWithArray:@[@"appdyno", @"adb", @"fetch"]];
  NSRegularExpression *quoted = [NSRegularExpression regularExpressionWithPattern:@"“[^”]*”|\"[^\"]*\"|%@" options:0 error:nil];
  NSString *bare = [quoted stringByReplacingMatchesInString:title options:0 range:NSMakeRange(0, title.length) withTemplate:@"X"];
  NSArray<NSString *> *words = [bare componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  for (NSUInteger i = 0; i < words.count; i++) {
    NSString *word = [words[i] stringByTrimmingCharactersInSet:NSCharacterSet.punctuationCharacterSet];
    if (!word.length || ![NSCharacterSet.lowercaseLetterCharacterSet characterIsMember:[word characterAtIndex:0]]) continue;
    BOOL inside = i > 0 && i + 1 < words.count;
    if ((inside && [small containsObject:word]) || [names containsObject:word]) continue;
    if ([word rangeOfCharacterFromSet:NSCharacterSet.uppercaseLetterCharacterSet].location != NSNotFound) continue;
    return NO;
  }
  return YES;
}

/// Each push button's words in title case (WR1), and each tooltip short enough to read at a glance (WR3), in English.
static void worded(NSView *view, NSString *surface) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  NSString *title = [view isKindOfClass:NSButton.class] && [view.accessibilityRole isEqual:NSAccessibilityButtonRole] ? ((NSButton *)view).title : nil;
  if (title.length && !MVTitleCased(title)) [gWords addObject:[NSString stringWithFormat:@"%@: title case: %@", surface, title]];
  if (view.toolTip.length > 75) [gWords addObject:[NSString stringWithFormat:@"%@: tooltip over 75: %@", surface, view.toolTip]];
  for (NSView *child in view.subviews) worded(child, surface);
}

/// Words that say a surface waits, as "Reading apps…" does, and whether a progress indicator stands in sight (ST3).
static void waiting(NSView *view, NSMutableArray<NSString *> *said, BOOL *progress) {
  // a button's words that end in an ellipsis ask for more before it acts, as Measure Journey… asks for a file: no wait
  if (view.isHiddenOrHasHiddenAncestor || [view isKindOfClass:NSButton.class]) return;
  if ([view isKindOfClass:NSProgressIndicator.class]) *progress = YES;
  if ([view isKindOfClass:NSTextField.class] && !((NSTextField *)view).editable && [((NSTextField *)view).stringValue hasSuffix:@"…"]) [said addObject:((NSTextField *)view).stringValue];
  for (NSView *child in view.subviews) waiting(child, said, progress);
}

/// What said it waited with no progress in sight before 1.6's step on state: each leaves the list as it is fixed.
static NSSet<NSString *> *knownWaits(void) {
  return [NSSet set];
}

/// What the sweep found of each rule before 1.6's words step: each leaves its list as it is fixed, and nothing joins it.
static NSSet<NSString *> *knownWords(void) {
  return [NSSet set];
}

/// What the sweep found under 20×20 points before 1.6 made its controls the least a pointer is sure of: each leaves the
/// list as it is fixed, and nothing joins it.
static NSSet<NSString *> *knownSmall(void) {
  return [NSSet setWithArray:@[
    @"hub: Tools: MVBarButton appList",
    @"hub: Tools: MVBarButton index:0",
    @"hub: Tools: MVBarButton index:1",
    @"hub: Tools: MVBarButton index:2",
    @"hub: Tools: MVBarButton index:3",
    @"hub: Tools: MVBarButton index:4",
    @"hub: Tools: MVBarButton index:5",
    @"hub: pane Apps: NSButton appFresh",
    @"hub: pane Data: NSButton dataReal",
    @"hub: send Link: MVBarButton linkApps",
    @"hub: send Link: NSButton linkFresh",
    @"hub: send Push: MVBarButton pushApps",
    @"settings: NSButton updatesByItself",
    @"window: network rules: NSSwitch networkRuleOn.0",
    @"window: network rules: NSSwitch networkRuleOn.1",
    @"window: pane Apps: NSButton appFresh",
    @"window: pane Data: NSButton dataReal",
    @"window: send Link: MVBarButton linkApps",
    @"window: send Link: NSButton linkFresh",
    @"window: send Push: MVBarButton pushApps",
    @"window: pane Views: NSSlider viewsSpread"
  ]];
}

void MVRulesBegin(void) {
  gSmall = [NSMutableDictionary dictionary];
  gWords = [NSMutableOrderedSet orderedSet];
  gWaits = [NSMutableOrderedSet orderedSet];
  gPartial = [NSMutableOrderedSet orderedSet];
}

void MVRulesLook(NSArray<NSView *> *roots, NSString *surface, BOOL english) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL progress = NO;
  for (NSView *root in roots) {
    small(root, surface);
    if (english) worded(root, surface);
    waiting(root, said, &progress);
  }
  if (said.count && !progress && english) [gWaits addObject:[NSString stringWithFormat:@"%@: %@", surface, [said componentsJoinedByString:@" | "]]];
}

NSDictionary<NSString *, NSString *> *MVSaidAsIs(NSArray<NSString *> *found) {
  return [NSDictionary dictionaryWithObjects:found forKeys:found];
}

void MVCheckKnown(NSString *name, NSDictionary<NSString *, NSString *> *found, NSSet<NSString *> *known) {
  NSMutableArray<NSString *> *added = [NSMutableArray array];
  for (NSString *one in [found.allKeys sortedArrayUsingSelector:@selector(compare:)])
    if (![known containsObject:one]) [added addObject:found[one]];
  MVCheck(name, !added.count, [added componentsJoinedByString:@"; "]);
  NSMutableSet<NSString *> *fixed = [known mutableCopy];
  [fixed minusSet:[NSSet setWithArray:found.allKeys]];
  MVCheck([name stringByAppendingString:@": and what is known holds none fixed"], !fixed.count, [[fixed.allObjects sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@"; "]);
}

/// The triangle let through above is an outline's own alone: a button as small in an outline's row, by any other name, is
/// still found.
static void checkTriangleOnly(void) {
  NSOutlineView *outline = [[NSOutlineView alloc] initWithFrame:NSMakeRect(0, 0, 200, 38)];
  NSTableRowView *row = [[NSTableRowView alloc] initWithFrame:outline.bounds];
  [outline addSubview:row];
  for (NSString *name in @[NSOutlineViewDisclosureButtonKey, @"rowOwn"]) {
    NSButton *button = [[NSButton alloc] initWithFrame:NSMakeRect(0, 0, 13, 38)];
    button.identifier = name;
    [row addSubview:button];
  }
  small(outline, @"rules trial");
  NSArray<NSString *> *found = [[gSmall.allKeys filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF BEGINSWITH 'rules trial: '"]] sortedArrayUsingSelector:@selector(compare:)];
  [gSmall removeObjectsForKeys:found];
  MVCheck(@"sweep: an outline's own triangle is let through at its size, and a button as small by another name is not", [found isEqual:@[@"rules trial: NSButton rowOwn"]], [found componentsJoinedByString:@"; "]);
}

void MVRulesCheck(void) {
  checkTriangleOnly();
  NSMutableDictionary<NSString *, NSString *> *sized = [NSMutableDictionary dictionary];
  for (NSString *found in gSmall) sized[found] = [NSString stringWithFormat:@"%@ %@", found, gSmall[found]];
  MVCheckKnown(@"sweep: each control a person clicks is at least 20×20 points, but for those known before 1.6", sized, knownSmall());
  MVCheckKnown(@"sweep: each button's words in title case and each tooltip within 75 characters, but for those known before 1.6", MVSaidAsIs(gWords.array), knownWords());
  MVCheckKnown(@"sweep: what says it waits shows progress beside it, but for what was known before 1.6", MVSaidAsIs(gWaits.array), knownWaits());
}

/// Each label's words, frame and font, for the contrast of the app's own words read from its picture: in points from the
/// window's top left, as the picture is taken of the whole window.
static void labelsOf(NSView *view, NSWindow *window, NSMutableArray<NSDictionary *> *labels) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length) {
    NSTextField *field = (NSTextField *)view;
    NSRect at = [view convertRect:view.bounds toView:nil];
    NSFontWeight weight = [[field.font.fontDescriptor objectForKey:NSFontTraitsAttribute][NSFontWeightTrait] doubleValue];
    [labels addObject:@{@"text": field.stringValue,
                        @"x": @(NSMinX(at)),
                        @"y": @(NSHeight(window.frame) - NSMaxY(at)),
                        @"w": @(NSWidth(at)),
                        @"h": @(NSHeight(at)),
                        @"size": @(field.font.pointSize),
                        @"bold": @(weight >= NSFontWeightSemibold)}];
  }
  for (NSView *child in view.subviews) labelsOf(child, window, labels);
}

/// How a picture written falls short of its window's whole frame at its backing scale, or nil where it is that: one taken
/// as the window grew in was 4 to 12 px short, and its words resampled.
static NSString *_Nullable shortOf(NSWindow *window, NSString *png) {
  CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:png], NULL);
  NSDictionary *about = source ? CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, NULL)) : nil;
  if (source) CFRelease(source);
  double scale = window.backingScaleFactor;
  NSSize want = NSMakeSize(round(NSWidth(window.frame) * scale), round(NSHeight(window.frame) * scale));
  NSSize got = NSMakeSize([about[(id)kCGImagePropertyPixelWidth] doubleValue], [about[(id)kCGImagePropertyPixelHeight] doubleValue]);
  return NSEqualSizes(want, got) ? nil : [NSString stringWithFormat:@"%.0f×%.0f px of %.0f×%.0f", got.width, got.height, want.width, want.height];
}

void MVSweepPicture(NSWindow *window, NSString *surface, NSString *variant, NSArray<NSView *> *roots) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_SWEEP_LOOK"];
  if (!folder.length) return;
  NSString *name = [[surface stringByReplacingOccurrencesOfString:@" " withString:@"-"] stringByReplacingOccurrencesOfString:@":" withString:@""].lowercaseString;
  NSString *file = [folder stringByAppendingPathComponent:[NSString stringWithFormat:@"%@-%@", name, variant]];
  NSString *png = [file stringByAppendingPathExtension:@"png"];
  NSString *partial = MVWriteWindow(window, png) ? shortOf(window, png) : @"no picture";
  if (partial) [gPartial addObject:[NSString stringWithFormat:@"%@ %@: %@", surface, variant, partial]];
  if ([partial isEqual:@"no picture"]) return;
  NSMutableArray<NSDictionary *> *labels = [NSMutableArray array];
  for (NSView *root in roots) labelsOf(root, window, labels);
  NSDictionary *said = @{@"surface": surface,
                         @"variant": variant,
                         @"window": @{@"w": @(NSWidth(window.frame)), @"h": @(NSHeight(window.frame))},
                         @"labels": labels};
  [[NSJSONSerialization dataWithJSONObject:said options:NSJSONWritingSortedKeys error:nil] writeToFile:[file stringByAppendingPathExtension:@"json"] atomically:YES];
}

void MVPicturesCheck(void) {
  MVCheck(@"sweep: each picture is its window's whole frame at its backing scale", !gPartial.count, [gPartial.array componentsJoinedByString:@"; "]);
}
