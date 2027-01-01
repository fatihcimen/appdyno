// Each surface of the sweep as a person who hears it meets it: each control has a role, a name that says what it is out
// of its context, a value where it has one, and a press that works; a title is a heading; a picture says something or is
// left out. A new control with no name fails here. Where Tab goes is SelfTestWalkKeys.m's.
#import "SelfTestWalk.h"
#import "SelfTest.h"
#import <objc/runtime.h>

static NSString *const kUnnamed = @"walk: each control, list and picture has a name for a person who hears it", *const kOddly = @"walk: no name is the code's own, a symbol's or AppKit's word for one", *const kEmpty = @"walk: no empty words are read out", *const kTwice = @"walk: two controls of one window are told apart by their names, and a picture does not say again what stands beside it", *const kValueless = @"walk: what is chosen, turned or set says its state, and only what folds says it folds", *const kFlat = @"walk: each title is a heading", *const kWordless = @"walk: each row of a list says something", *const kPressless = @"walk: each button does what it does as VoiceOver presses it";
/// What each rule found, by the rule, then by what, with the first surface that showed it.
static NSMutableDictionary<NSString *, NSMutableDictionary<NSString *, NSString *> *> *gFound;
/// The words AppKit has for a symbol nobody named, in lower case and in the system's language.
static NSMutableSet<NSString *> *gDefaults;
static NSImage *(*gSymbol)(id, SEL, NSString *, NSString *);
static BOOL (*gSend)(id, SEL, SEL, id, id);
/// What the press under way sent, kept from doing it.
static NSUInteger gSent;

static NSImage *named(id self, SEL _cmd, NSString *name, NSString *says) {
  NSImage *image = gSymbol(self, _cmd, name, says);
  if (!says && image.accessibilityDescription.length) [gDefaults addObject:image.accessibilityDescription];
  return image;
}

static BOOL caught(__unused id self, __unused SEL _cmd, SEL action, __unused id target, __unused id sender) {
  if (action) gSent++;
  return YES;
}

/// AppKit holds a button lit through the next event, a tenth of a second: none comes here.
static NSEvent *nothing(__unused id self, __unused SEL _cmd, __unused NSEventMask mask, __unused NSDate *until, __unused NSRunLoopMode mode, __unused BOOL dequeue) {
  return nil;
}

void MVWalkFound(NSString *rule, NSString *surface, NSString *what) {
  NSMutableDictionary<NSString *, NSString *> *found = gFound[rule] ?: (gFound[rule] = [NSMutableDictionary dictionary]);
  if (!found[what]) found[what] = [NSString stringWithFormat:@"%@ (%@)", what, surface];
}

/// What the system draws and names by its role: a window's buttons, the head of a list's column, a splitter, and the
/// triangle of a row that opens, which ←/→ open and the row says; and what a toolbar has no room for.
static BOOL isSystems(MVHeard *one) {
  if ([one.role isEqual:@"AXPopUpButton"] && [one in:@"AXToolbar"] && !one.identifier.length) return YES;
  return [@[@"AXCloseButton", @"AXZoomButton", @"AXMinimizeButton", @"AXFullScreenButton"] containsObject:one.subrole] || [@[@"AXSplitter", @"AXScrollBar", @"AXValueIndicator"] containsObject:one.role] || [one.identifier isEqual:NSOutlineViewDisclosureButtonKey] || [one.around.role isEqual:@"AXScrollBar"];
}

static BOOL mustBeNamed(MVHeard *one) {
  NSArray *kinds = @[@"AXButton", @"AXCheckBox", @"AXRadioButton", @"AXRadioGroup", @"AXTabGroup", @"AXPopUpButton", @"AXMenuButton", @"AXDisclosureTriangle", @"AXTextField", @"AXTextArea", @"AXComboBox", @"AXSlider", @"AXTable", @"AXOutline", @"AXImage", @"AXLink", @"AXProgressIndicator", @"AXBusyIndicator", @"AXIncrementor", @"AXColorWell"];
  return [kinds containsObject:one.role] && !isSystems(one);
}

/// What a person can choose, turn or set, and hears the state of.
static BOOL mustSayItsState(MVHeard *one) {
  return [@[@"AXCheckBox", @"AXRadioButton", @"AXPopUpButton", @"AXSlider", @"AXSwitch"] containsObject:one.role] || [one.subrole isEqual:@"AXSwitch"];
}

static NSString *wordsOf(MVHeard *one) {
  return [one.value isKindOfClass:NSString.class] ? one.value : @"";
}

/// A name of the code's in place of words: an identifier, a symbol's, or what AppKit calls a picture of one nobody named.
/// A button's own “Stop” is AppKit's word for its symbol too.
static BOOL isOdd(MVHeard *one) {
  BOOL picture = [one.role isEqual:@"AXImage"];
  return [one.name isEqual:one.identifier] || (picture && [gDefaults containsObject:one.name]) || [NSImage imageWithSystemSymbolName:one.name accessibilityDescription:@""];
}

static void checkNames(NSArray<MVHeard *> *all, NSString *surface) {
  NSCountedSet<NSString *> *pressed = [NSCountedSet set];
  NSMutableSet<NSString *> *texts = [NSMutableSet set];
  for (MVHeard *one in all) {
    BOOL row = [one in:@"AXRow"] != nil, text = [one.role isEqual:@"AXStaticText"];
    if (text) [texts addObject:wordsOf(one)];
    if (mustBeNamed(one) && !one.name.length) MVWalkFound(kUnnamed, surface, one.identifier.length ? one.said : [NSString stringWithFormat:@"%@ of %@ in %@", one.said, [[one.inside valueForKey:@"name"] componentsJoinedByString:@", "], one.around.said]);
    if (mustBeNamed(one) && one.name.length && isOdd(one)) MVWalkFound(kOddly, surface, one.said);
    // in a row a column may have nothing to say
    if (text && !row && !wordsOf(one).length && !one.name.length) MVWalkFound(kEmpty, surface, [NSString stringWithFormat:@"%@ in %@", one.said, one.around.said]);
    if (mustSayItsState(one) && !isSystems(one) && !one.value) MVWalkFound(kValueless, surface, one.said);
    // a button that opens nothing in place said “collapsed”
    if (one.expanded && [one.role isEqual:@"AXButton"]) MVWalkFound(kValueless, surface, [one.said stringByAppendingString:@" says it folds"]);
    BOOL press = [one.actions containsObject:@"AXPress"] && mustBeNamed(one) && !row && ![one.around.subrole isEqual:@"AXSearchField"];
    if (press && one.name.length) [pressed addObject:[NSString stringWithFormat:@"%@ “%@” in %@", one.role, one.name, [one in:@"AXToolbar"] ? @"the toolbar" : @"the window"]];
  }
  for (NSString *one in pressed)
    if ([pressed countForObject:one] > 1) MVWalkFound(kTwice, surface, one);
  // a picture beside the same words says them twice
  for (MVHeard *one in all)
    if ([one.role isEqual:@"AXImage"] && one.name.length && [texts containsObject:one.name]) MVWalkFound(kTwice, surface, [one.said stringByAppendingString:@" says the words beside it again"]);
}

/// The titles the eye finds its way by: semibold over the size of what stands under them, or a group's small quiet ones.
/// A reading as large is a number.
static void findTitles(NSView *view, NSMutableArray<NSTextField *> *titles) {
  if (view.hidden || [view isKindOfClass:NSTableView.class]) return;
  NSTextField *field = [view isKindOfClass:NSTextField.class] && !((NSTextField *)view).editable ? (NSTextField *)view : nil;
  NSInteger weight = field ? [NSFontManager.sharedFontManager weightOfFont:field.font] : 0;
  BOOL number = field.stringValue.length && [NSCharacterSet.decimalDigitCharacterSet characterIsMember:[field.stringValue characterAtIndex:0]];
  if (field.stringValue.length && !number && weight >= 8 && (field.font.pointSize >= 15 || field.font.pointSize == 12)) [titles addObject:field];
  // a button's words are the button's
  if ([view isKindOfClass:NSControl.class]) return;
  for (NSView *sub in view.subviews) findTitles(sub, titles);
}

static void checkHeadings(NSWindow *window, NSArray<MVHeard *> *all, NSString *surface) {
  NSMutableSet<NSString *> *headings = [NSMutableSet set];
  for (MVHeard *one in all)
    if ([one.role isEqual:@"AXHeading"]) [headings addObject:one.name.length ? one.name : wordsOf(one)];
  NSMutableArray<NSTextField *> *titles = [NSMutableArray array];
  findTitles(window.contentView, titles);
  for (NSTextField *title in titles)
    if (![headings containsObject:title.stringValue] && ![headings containsObject:title.accessibilityLabel ?: @""]) MVWalkFound(kFlat, surface, [NSString stringWithFormat:@"“%@”", title.stringValue]);
}

/// A row with no words is heard as “row 3”; a list is heard with the count of its rows by AppKit, from the rows it has.
static void checkRows(NSArray<MVHeard *> *all, NSString *surface) {
  for (MVHeard *row in all) {
    if (![row.role isEqual:@"AXRow"]) continue;
    BOOL says = row.name.length > 0;
    for (MVHeard *one in row.all) says = says || one.name.length || wordsOf(one).length;
    if (!says) MVWalkFound(kWordless, surface, [NSString stringWithFormat:@"a row of %@", ([row in:@"AXTable"] ?: [row in:@"AXOutline"]).said]);
  }
}

/// Each button pressed once as VoiceOver presses it: what it sends is caught, and nothing is done. What opens a menu or
/// turns keeps AppKit's own press, and would stay open or turned.
static void checkPresses(NSArray<MVHeard *> *all, NSString *surface) {
  static NSMutableSet<NSString *> *pressed;
  if (!pressed) pressed = [NSMutableSet set];
  Method send = class_getInstanceMethod(NSApplication.class, @selector(sendAction:to:from:)), next = class_getInstanceMethod(NSApplication.class, @selector(nextEventMatchingMask:untilDate:inMode:dequeue:));
  gSend = (BOOL (*)(id, SEL, SEL, id, id))method_setImplementation(send, (IMP)caught);
  IMP waits = method_setImplementation(next, (IMP)nothing);
  for (MVHeard *one in all) {
    if (![one.role isEqual:@"AXButton"] || !one.enabled || isSystems(one) || [one.subrole isEqual:@"AXSortButton"] || [one.subrole isEqual:@"AXSwitch"] || [pressed containsObject:one.said]) continue;
    [pressed addObject:one.said];
    gSent = 0;
    if ([one.actions containsObject:@"AXPress"]) [one press];
    if (!gSent) MVWalkFound(kPressless, surface, one.identifier.length ? [@"AXButton " stringByAppendingString:one.identifier] : one.said);
  }
  method_setImplementation(next, waits);
  method_setImplementation(send, (IMP)gSend);
}

/// What takes VoiceOver's press itself and sends no action of a control's, each pressed in a check of its own,
/// SelfTestWalkActs.m's or its own group's: a side key of the device's picture, and the row of a group, which opens and
/// closes.
static NSSet<NSString *> *pressedElsewhere(void) {
  return [NSSet setWithArray:@[@"AXButton “Lock”", @"AXButton “Volume Up”", @"AXButton “Volume Down”", @"AXButton networkGroup", @"AXButton activityRow"]];
}

/// One deed offered at two places of a window: beside the reading it gives, and among the measures.
static NSSet<NSString *> *offeredTwice(void) {
  return [NSSet setWithArray:@[@"AXButton “Measure Scroll” in the window"]];
}

/// The pairs and threes of the Inspector's tabs, which its head names as it is built again: each comes out of here then.
static NSSet<NSString *> *unnamedYet(void) {
  return [NSSet setWithArray:@[@"AXRadioGroup of Accessibility, Views, Design in AXSplitGroup", @"AXRadioGroup of Flow Recording, AI Client's Steps in AXSplitGroup", @"AXRadioGroup of Settings, Apps in AXSplitGroup"]];
}

void MVWalkBegin(void) {
  gFound = [NSMutableDictionary dictionary];
  gDefaults = [NSMutableSet set];
  Method symbol = class_getClassMethod(NSImage.class, @selector(imageWithSystemSymbolName:accessibilityDescription:));
  gSymbol = (NSImage * (*)(id, SEL, NSString *, NSString *)) method_setImplementation(symbol, (IMP)named);
}

void MVWalkLook(NSWindow *window, NSString *surface, NSString *variant) {
  // the least a hub's window is, where what gives way is gone and what scrolls does, and the largest, where all stands
  BOOL large = [variant isEqual:@"en-light-1600"];
  if (!large && ![variant isEqual:@"en-light-520"]) return;
  MVHeard *heard = MVHear(window);
  if (!heard) return MVWalkFound(kUnnamed, surface, [NSString stringWithFormat:@"no window named “%@”", window.title]);
  NSArray<MVHeard *> *all = heard.all;
  checkNames(all, surface);
  checkHeadings(window, all, surface);
  checkRows(all, surface);
  checkPresses(all, surface);
  MVWalkKeysLook(window, heard, surface);
}

void MVWalkCheck(void) {
  Method symbol = class_getClassMethod(NSImage.class, @selector(imageWithSystemSymbolName:accessibilityDescription:));
  method_setImplementation(symbol, (IMP)gSymbol);
  MVCheckKnown(kTwice, gFound[kTwice] ?: @{}, offeredTwice());
  MVCheckKnown(kUnnamed, gFound[kUnnamed] ?: @{}, unnamedYet());
  for (NSString *rule in @[kOddly, kEmpty, kValueless, kFlat, kWordless]) MVCheckKnown(rule, gFound[rule] ?: @{}, [NSSet set]);
  MVCheckKnown(kPressless, gFound[kPressless] ?: @{}, pressedElsewhere());
  MVWalkKeysCheck(gFound);
}
