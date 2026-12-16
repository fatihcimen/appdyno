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
/// Each picture that is not its window whole, with what it was; each label cut where no list scrolls it clear.
static NSMutableOrderedSet<NSString *> *gPartial, *gStuck;
/// Each surface's sentences as its English windows said them, and as its Turkish ones did.
static NSMutableDictionary<NSString *, NSMutableSet<NSString *> *> *gSaidIn[2];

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

/// Words a person reads as English: they hold one of the small words English is made of, which a device's, an app's or
/// the system's name holds none of. A line with `=` in it is code, a rule's or a selector's, written as its file has it.
static BOOL readsEnglish(NSString *words) {
  if ([words containsString:@"="]) return NO;
  static NSSet<NSString *> *small;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    small = [NSSet setWithArray:@[@"a", @"an", @"and", @"are", @"as", @"at", @"be", @"by", @"can", @"cannot", @"each", @"for", @"from", @"has", @"in", @"is", @"it", @"its", @"no", @"not", @"of", @"on", @"or", @"that", @"the", @"this", @"to", @"what", @"when", @"where", @"which", @"with", @"you", @"your"]];
  });
  for (NSString *word in [words.lowercaseString componentsSeparatedByCharactersInSet:NSCharacterSet.letterCharacterSet.invertedSet])
    if ([small containsObject:word]) return YES;
  return NO;
}

/// The sentences of a view and those under it, as a person reads or hears them: a label's, a field's greyed words, a
/// button's, a tooltip, and what VoiceOver reads of a row that draws its own words. What a person typed, and a text
/// view's, are not the window's own.
static void sentences(NSView *view, NSMutableSet<NSString *> *into) {
  if (view.isHiddenOrHasHiddenAncestor || [view isKindOfClass:NSText.class]) return;
  // what was sent, as a row's words, an address or what a run said, is marked as that and is no word of the window's,
  // nor is its tooltip, which says it whole
  BOOL content = [view respondsToSelector:NSSelectorFromString(@"content")] && [[view valueForKey:@"content"] boolValue];
  NSMutableArray<NSString *> *all = content ? [NSMutableArray array] : [NSMutableArray arrayWithObjects:view.toolTip ?: @"", view.accessibilityLabel ?: @"", nil];
  if ([view isKindOfClass:NSTextField.class] && !content) [all addObject:((NSTextField *)view).editable ? ((NSTextField *)view).placeholderString ?: @"" : ((NSTextField *)view).stringValue];
  if ([view isKindOfClass:NSButton.class] && ![view isKindOfClass:NSPopUpButton.class]) [all addObject:((NSButton *)view).title];
  if (![view isKindOfClass:NSControl.class] && [view.accessibilityValue isKindOfClass:NSString.class]) [all addObject:view.accessibilityValue];
  for (NSString *one in all)
    if (readsEnglish(one)) [into addObject:one];
  for (NSView *child in view.subviews) sentences(child, into);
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
    @"hub: send Link: MVBarButton linkApps",
    @"hub: send Link: NSButton linkFresh",
    @"hub: send Push: MVBarButton pushApps",
    @"window: network rules: NSSwitch networkRuleOn.0",
    @"window: network rules: NSSwitch networkRuleOn.1",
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
  gStuck = [NSMutableOrderedSet orderedSet];
  gSaidIn[0] = [NSMutableDictionary dictionary];
  gSaidIn[1] = [NSMutableDictionary dictionary];
}

void MVRulesLook(NSArray<NSView *> *roots, NSString *surface, BOOL english) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL progress = NO;
  for (NSView *root in roots) {
    small(root, surface);
    if (english) worded(root, surface);
    waiting(root, said, &progress);
    NSMutableDictionary<NSString *, NSMutableSet<NSString *> *> *by = gSaidIn[english ? 0 : 1];
    sentences(root, by[surface] ?: (by[surface] = [NSMutableSet set]));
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

/// What a Turkish window said as its English one does, word for word, before 1.6's Turkish step: a system's own words
/// stay, each with why; anything else leaves the list as it is said in Turkish.
static NSSet<NSString *> *knownTwins(void) {
  return [NSSet setWithArray:@[
    // what an agent asked a person to do, in its own words: no window puts them in another language
    @"state: a person asked for: Sign in with the test account on the device, then press I'm Done",
  ]];
}

static void checkSeenWhole(void);

void MVRulesCheck(void) {
  checkTriangleOnly();
  checkSeenWhole();
  NSMutableDictionary<NSString *, NSString *> *twins = [NSMutableDictionary dictionary];
  for (NSString *surface in gSaidIn[1]) {
    NSMutableSet<NSString *> *both = [gSaidIn[1][surface] mutableCopy];
    [both intersectSet:gSaidIn[0][surface] ?: [NSSet set]];
    for (NSString *one in both) twins[[NSString stringWithFormat:@"%@: %@", surface, one]] = [NSString stringWithFormat:@"%@: “%@”", surface, one];
  }
  MVCheckKnown(@"sweep: a Turkish window says no sentence in English, but for a device's, an app's or the system's own words", twins, knownTwins());
  NSMutableDictionary<NSString *, NSString *> *sized = [NSMutableDictionary dictionary];
  for (NSString *found in gSmall) sized[found] = [NSString stringWithFormat:@"%@ %@", found, gSmall[found]];
  MVCheckKnown(@"sweep: each control a person clicks is at least 20×20 points, but for those known before 1.6", sized, knownSmall());
  MVCheckKnown(@"sweep: each button's words in title case and each tooltip within 75 characters, but for those known before 1.6", MVSaidAsIs(gWords.array), knownWords());
  MVCheckKnown(@"sweep: what says it waits shows progress beside it, but for what was known before 1.6", MVSaidAsIs(gWaits.array), knownWaits());
}

/// Whether a material, as a menu's, stands over `middle` in `view` or in a view in it that its bounds hold.
static BOOL floatsOver(NSView *view, NSPoint middle) {
  if (view.isHidden || view.alphaValue == 0 || !NSPointInRect(middle, [view convertRect:view.bounds toView:nil])) return NO;
  if ([view isKindOfClass:NSVisualEffectView.class]) return YES;
  for (NSView *child in view.subviews)
    if (floatsOver(child, middle)) return YES;
  return NO;
}

/// Whether a view cuts what is drawn in it at its bounds: a scroll view's clip view does, and before macOS 14 each view.
static BOOL clips(NSView *view) {
  if ([view isKindOfClass:NSClipView.class]) return YES;
  if (@available(macOS 14, *)) return view.clipsToBounds;
  return YES;
}

/// Whether nothing cuts a label where its words stand, its alignment rect (its frame runs 2 points past them each side,
/// blank): not the window's edge, nor a view over it that clips, nor a list's edge effect, which AppKit lays in its
/// content insets. With `scrolled`, as each list it is in scrolls as far as it goes to bring it clear: the move, in the
/// window, y up, that brings it within the list, if the list's bounds take it.
static BOOL uncut(NSView *view, BOOL scrolled) {
  // by hand: AppKit's visibleRect of a view that doesn't clip is what a view over it sees, whether it stands there or not
  NSRect at = [view.superview convertRect:[view alignmentRectForFrame:view.frame] toView:nil];
  for (NSView *in = view.superview; in; in = in.superview) {
    if (!clips(in)) continue;
    NSRect clear = [in convertRect:in.bounds toView:nil];
    NSScrollView *list = [in isKindOfClass:NSClipView.class] && [in.superview isKindOfClass:NSScrollView.class] ? (NSScrollView *)in.superview : nil;
    if (list) {
      NSEdgeInsets inset = list.contentInsets;
      NSRect whole = [list convertRect:list.bounds toView:nil];
      clear = NSIntersectionRect(clear, NSMakeRect(NSMinX(whole) + inset.left, NSMinY(whole) + inset.bottom, NSWidth(whole) - inset.left - inset.right, NSHeight(whole) - inset.top - inset.bottom));
    }
    CGFloat dx = MAX(0, NSMinX(clear) - NSMinX(at)) - MAX(0, NSMaxX(at) - NSMaxX(clear)), dy = MAX(0, NSMinY(clear) - NSMinY(at)) - MAX(0, NSMaxY(at) - NSMaxY(clear));
    if (fabs(dx) <= 0.5 && fabs(dy) <= 0.5) continue;
    if (!scrolled || !list || NSWidth(at) > NSWidth(clear) + 0.5 || NSHeight(at) > NSHeight(clear) + 0.5) return NO;
    NSRect want = NSOffsetRect(in.bounds, -dx, in.isFlipped ? dy : -dy), may = [(NSClipView *)in constrainBoundsRect:want];
    if (fabs(NSMinX(may) - NSMinX(want)) > 0.5 || fabs(NSMinY(may) - NSMinY(want)) > 0.5) return NO;
    at = NSOffsetRect(at, dx, dy);
  }
  return NSContainsRect(NSInsetRect((NSRect){NSZeroPoint, view.window.frame.size}, -0.5, -0.5), at);
}

/// Whether a person sees all of a label: nothing cuts it, and no material drawn after it, in a later sibling of it or of
/// a view it is in, stands over its middle.
static BOOL seenWhole(NSView *view) {
  if (!uncut(view, NO)) return NO;
  NSRect at = [view convertRect:view.bounds toView:nil];
  NSPoint middle = NSMakePoint(NSMidX(at), NSMidY(at));
  for (NSView *in = view; in.superview; in = in.superview) {
    NSArray<NSView *> *siblings = in.superview.subviews;
    for (NSUInteger i = [siblings indexOfObjectIdenticalTo:in] + 1; i < siblings.count; i++)
      if (floatsOver(siblings[i], middle)) return NO;
  }
  return YES;
}

/// Whether a label is the words of a control that is off as it is pictured: a control it stands in, or a menu item its
/// cell names, whose isEnabled is NO. WCAG 1.4.3 asks nothing of them; how dim a label looks is no part of it.
static BOOL inactive(NSTextField *field) {
  NSMenuItem *item = [field.cell.representedObject isKindOfClass:NSMenuItem.class] ? field.cell.representedObject : nil;
  if (item) return !item.isEnabled;
  for (NSView *in = field.superview; in; in = in.superview)
    if ([in isKindOfClass:NSControl.class] && !((NSControl *)in).isEnabled) return YES;
  return NO;
}

/// Each label's words, frame and font, for the contrast of the app's own words read from its picture: in points from the
/// window's top left, as the picture is taken of the whole window. A label a person can't see whole is not read: its
/// picture is of what clips or covers it. One of an inactive control says so.
static void labelsOf(NSView *view, NSWindow *window, NSMutableArray<NSDictionary *> *labels, NSMutableArray<NSString *> *stuck) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  if ([view isKindOfClass:NSButton.class] && seenWhole(view)) MVTitleRunLabels((NSButton *)view, window, labels);
  BOOL words = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length;
  if (words && !uncut(view, YES)) [stuck addObject:((NSTextField *)view).stringValue];
  if (words && seenWhole(view)) {
    NSTextField *field = (NSTextField *)view;
    NSRect at = [view convertRect:view.bounds toView:nil];
    NSFontWeight weight = [[field.font.fontDescriptor objectForKey:NSFontTraitsAttribute][NSFontWeightTrait] doubleValue];
    NSMutableDictionary *label = [@{@"text": field.stringValue,
                                    @"x": @(NSMinX(at)),
                                    @"y": @(NSHeight(window.frame) - NSMaxY(at)),
                                    @"w": @(NSWidth(at)),
                                    @"h": @(NSHeight(at)),
                                    @"size": @(field.font.pointSize),
                                    @"bold": @(weight >= NSFontWeightSemibold)} mutableCopy];
    if (inactive(field)) label[@"enabled"] = @NO;
    [labels addObject:label];
  }
  for (NSView *child in view.subviews) labelsOf(child, window, labels, stuck);
}

/// A list scrolled part way, as the Device pane and Network's rule form stand in one: a card that clips, a column in it
/// that doesn't, a row past the list's foot, and two columns side by side from the list's one edge to the other, each a
/// name over its field. The row past the foot is not read; the rest are. Over it a list under a bar's edge effect, with
/// a row under the bar and one past its content's end: neither is read, and the last is one no scroll brings clear.
static void checkSeenWhole(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 380) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  NSScrollView *barred = [[NSScrollView alloc] initWithFrame:NSMakeRect(0, 260, 300, 100)];
  barred.documentView = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 300, 300)];
  barred.automaticallyAdjustsContentInsets = NO;
  barred.contentInsets = NSEdgeInsetsMake(30, 0, 0, 0);
  [barred.contentView scrollToPoint:NSZeroPoint];
  [window.contentView addSubview:barred];
  for (NSString *words in @[@"under the bar", @"past the list's end"]) {
    NSTextField *label = [NSTextField labelWithString:words];
    label.frame = NSMakeRect(10, [words isEqual:@"under the bar"] ? 75 : 290, 200, 16);
    [barred.documentView addSubview:label];
  }
  NSScrollView *scroll = [[NSScrollView alloc] initWithFrame:NSMakeRect(0, 30, 300, 200)];
  scroll.documentView = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 300, 600)];
  [window.contentView addSubview:scroll];
  // the list shows the page's first 200 points: the card's lower 100 in sight, the rest of it past the foot
  NSView *card = [[NSView alloc] initWithFrame:NSMakeRect(0, 100, 300, 300)], *column = [[NSView alloc] initWithFrame:card.bounds];
  if (@available(macOS 14, *)) {
    card.clipsToBounds = YES;
    column.clipsToBounds = NO;
  }
  [scroll.documentView addSubview:card];
  [card addSubview:column];
  for (NSString *words in @[@"in sight", @"past the foot"]) {
    NSTextField *label = [NSTextField labelWithString:words];
    label.frame = NSMakeRect(10, [words isEqual:@"in sight"] ? 5 : 200, 200, 16);
    [column addSubview:label];
  }
  NSMutableArray<NSView *> *pairs = [NSMutableArray array];
  for (NSString *name in @[@"Method", @"Host"]) [pairs addObject:[NSStackView stackViewWithViews:@[[NSTextField labelWithString:name], [NSTextField textFieldWithString:@""]]]];
  for (NSStackView *pair in pairs) pair.orientation = NSUserInterfaceLayoutOrientationVertical;
  NSStackView *row = [NSStackView stackViewWithViews:pairs];
  row.frame = NSMakeRect(0, 30, 300, 60);
  row.distribution = NSStackViewDistributionFillEqually;
  [column addSubview:row];
  [row layoutSubtreeIfNeeded];
  NSMutableArray *labels = [NSMutableArray array], *stuck = [NSMutableArray array];
  labelsOf(window.contentView, window, labels, stuck);
  NSArray *read = [labels valueForKey:@"text"];
  MVCheck(@"sweep: a label scrolled past its list's foot or under its edge effect is not read for contrast, and one in sight is, in a column that doesn't clip or side by side with another at the list's edges", [read isEqual:@[@"in sight", @"Method", @"Host"]], [read componentsJoinedByString:@" | "]);
  MVCheck(@"sweep: a label a list cuts is one it scrolls clear, but for one past the list's end", [stuck isEqual:@[@"past the list's end"]], [stuck componentsJoinedByString:@" | "]);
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

/// The picture `MVWriteWindowPart` writes, Snapshot.m's: its name says, as Core Foundation's do, that the caller lets it go.
CGImageRef _Nullable MVWindowImageCreate(NSWindow *window, NSRect part) CF_RETURNS_RETAINED;

/// What a popover's notes say of its picture. Its glass is the window server's, which off every screen has nothing to show
/// through it and draws it dark and opaque, a light popover's words dark on dark; and no window of ours under it, nor its
/// material set otherwise, changed that. So it is pictured flat: its content on a fill of its window's own colour, over
/// its window where it stands, and never as the glass it is.
static NSString *const kDrawnFlat = @"popover drawn flat; glass isn't pictured off screen";

/// A popover's picture drawn flat, as `kDrawnFlat` says, its own size; NO where its content could not be taken.
static BOOL writtenFlat(NSWindow *popover, NSString *png) {
  NSWindow *under = popover.parentWindow;
  NSView *content = popover.contentView;
  NSColor *fill = MVColorIn(content, NSColor.windowBackgroundColor);
  id was = (__bridge id)content.layer.backgroundColor;
  content.layer.backgroundColor = fill.CGColor;
  [popover displayIfNeeded];
  [CATransaction flush];
  MVPump(0.05);
  NSRect body = [content convertRect:content.bounds toView:nil];
  CGImageRef words = MVWindowImageCreate(popover, body);
  content.layer.backgroundColor = (__bridge CGColorRef)was;
  // where it stands over its window, in the window's own points
  NSRect place = NSOffsetRect(popover.frame, -NSMinX(under.frame), -NSMinY(under.frame));
  // held as its own picture is: its spinners stand at one frame
  NSArray *held = MVSweepHold(under);
  CGImageRef ground = NSContainsRect((NSRect){NSZeroPoint, under.frame.size}, place) ? MVWindowImageCreate(under, place) : NULL;
  MVSweepLetGo(held);
  double scale = popover.backingScaleFactor;
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef drawn = words ? CGBitmapContextCreate(NULL, (size_t)round(NSWidth(popover.frame) * scale), (size_t)round(NSHeight(popover.frame) * scale), 8, 0, space, (CGBitmapInfo)kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host) : NULL;
  CGColorSpaceRelease(space);
  if (drawn) {
    CGContextScaleCTM(drawn, scale, scale);
    CGContextSetFillColorWithColor(drawn, fill.CGColor);
    CGContextFillRect(drawn, (CGRect){CGPointZero, popover.frame.size});
    if (ground) CGContextDrawImage(drawn, (CGRect){CGPointZero, popover.frame.size}, ground);
    // its corners round about as its glass's do; the arrow, the glass's own, is left out
    CGPathRef card = CGPathCreateWithRoundedRect(body, 12, 12, NULL);
    CGContextAddPath(drawn, card);
    CGContextClip(drawn);
    CGPathRelease(card);
    CGContextDrawImage(drawn, body, words);
  }
  CGImageRef whole = drawn ? CGBitmapContextCreateImage(drawn) : NULL;
  if (drawn) CGContextRelease(drawn);
  if (words) CGImageRelease(words);
  if (ground) CGImageRelease(ground);
  if (!whole) return NO;
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:whole];
  CGImageRelease(whole);
  return [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:png atomically:YES];
}

void MVSweepPicture(NSWindow *window, NSString *surface, NSString *variant, NSArray<NSView *> *roots) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_SWEEP_LOOK"];
  if (!folder.length) return;
  NSString *name = [[surface stringByReplacingOccurrencesOfString:@" " withString:@"-"] stringByReplacingOccurrencesOfString:@":" withString:@""].lowercaseString;
  NSString *file = [folder stringByAppendingPathComponent:[NSString stringWithFormat:@"%@-%@", name, variant]];
  NSString *png = [file stringByAppendingPathExtension:@"png"];
  // a popover is a child of the window it stands over; a sheet is none
  BOOL flat = window.parentWindow != nil;
  NSString *partial = (flat ? writtenFlat(window, png) : MVWriteWindow(window, png)) ? shortOf(window, png) : @"no picture";
  if (partial) [gPartial addObject:[NSString stringWithFormat:@"%@ %@: %@", surface, variant, partial]];
  if ([partial isEqual:@"no picture"]) return;
  NSMutableArray *labels = [NSMutableArray array], *stuck = [NSMutableArray array];
  for (NSView *root in roots) labelsOf(root, window, labels, stuck);
  for (NSString *words in stuck) [gStuck addObject:[NSString stringWithFormat:@"%@ %@: “%@”", surface, variant, words]];
  NSMutableDictionary *said = [@{@"surface": surface,
                                 @"variant": variant,
                                 @"window": @{@"w": @(NSWidth(window.frame)), @"h": @(NSHeight(window.frame))},
                                 @"labels": labels} mutableCopy];
  if (flat) said[@"note"] = kDrawnFlat;
  [[NSJSONSerialization dataWithJSONObject:said options:NSJSONWritingSortedKeys error:nil] writeToFile:[file stringByAppendingPathExtension:@"json"] atomically:YES];
}

void MVPicturesCheck(void) {
  MVCheck(@"sweep: each picture is its window's whole frame at its backing scale", !gPartial.count, [gPartial.array componentsJoinedByString:@"; "]);
  MVCheck(@"sweep: a label left unread for what cuts it is cut at a list's edge or under its edge effect, and comes clear as the list scrolls", !gStuck.count, [gStuck.array componentsJoinedByString:@"; "]);
}
