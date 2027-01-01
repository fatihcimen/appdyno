// The toast by itself, in a device's own window and in the hub: at the foot of which column it stands and above what,
// that it is spoken and takes no focus, a file in it by its name, what its action does, its time and the pointer that
// holds it, a deed taken back, and less motion. Each result it says is checked with
// its own pane, and what the parent says a press came to with the stage that hears it.
#import "AgentStrip.h"
#import "HubParts.h"
#import "Inspector.h"
#import "SelfTest.h"
#import "Toast.h"
#import "Undo.h"
#import "WindowParts.h"
#import "Words.h"
#import <QuartzCore/QuartzCore.h>

static MVWindow *ownWindow(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"toast",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(600, 700)];
  return window;
}

static NSRect inWindow(NSView *view) {
  [view.window layoutIfNeeded];
  return [view convertRect:view.bounds toView:nil];
}

static void pointer(MVToastView *toast, NSEventType type) {
  NSEvent *event = [NSEvent enterExitEventWithType:type location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:toast.window.windowNumber context:nil eventNumber:0 trackingNumber:0 userData:NULL];
  if (type == NSEventTypeMouseEntered) [toast mouseEntered:event];
  else [toast mouseExited:event];
}

/// Where it stands, as it is spoken, and the keyboard left where it was.
static void checkShows(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  NSResponder *typing = nsWindow.firstResponder;
  MVToastView *toast = MVToastSaved(nsWindow, MVFormat(@"Saved to the Desktop as %@", @[@"Phone 12.00 accessibility"]), @"/p/Desktop/Phone 12.00 accessibility");
  NSRect at = inWindow(toast), room = inWindow([window valueForKey:@"_stage"]);
  MVCheck(@"toast: it stands at the foot of its window, across the middle of the device's room", MVToastOf(nsWindow) == toast && fabs(NSMinY(at) - NSMinY(room) - 16) < 1 && fabs(NSMidX(at) - NSMidX(room)) < 1,
          [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(at), NSStringFromRect(room)]);
  NSString *said = MVFormat(@"Saved to the Desktop as %@", @[@"Phone 12.00 accessibility"]);
  MVCheck(@"toast: it is spoken to a screen reader as it comes, and reads as its words", [MVLastAnnounced() isEqual:said] && [toast.accessibilityLabel isEqual:said] && [toast.accessibilityRole isEqual:NSAccessibilityGroupRole], MVLastAnnounced());
  NSPoint beside = NSMakePoint(NSMinX(toast.frame) - 4, NSMidY(toast.frame));
  NSView *hit = [toast.superview hitTest:[toast.superview convertPoint:beside toView:toast.superview.superview]];
  MVCheck(@"toast: it covers nothing but itself: a click beside it goes past it", NSWidth(toast.frame) < NSWidth(toast.superview.frame) - 30 && ![hit isDescendantOf:toast] && ![toast hitTest:beside], NSStringFromRect(toast.frame));
  NSButton *show = MVFindControl(toast, @"toastAction");
  MVCheck(@"toast: its one action is a button by its name, in the Mac's words, with the file where a person points", show == toast.action && [show.title isEqual:MVWord(@"Show in Finder")] && [show.toolTip hasSuffix:@"\n/p/Desktop/Phone 12.00 accessibility"], show.toolTip);
  [show performClick:nil];
  MVCheck(@"toast: Show in Finder shows the file it saved, and the toast goes", [MVLastOpened() isEqual:@"/p/Desktop/Phone 12.00 accessibility"] && toast.gone && !MVToastOf(nsWindow), MVLastOpened());
  MVCheck(@"toast: it takes no focus, shown or pressed: the keyboard stays where a person typed", nsWindow.firstResponder == typing && !show.acceptsFirstResponder, NSStringFromClass(nsWindow.firstResponder.class));
  MVToastView *first = MVToast(nsWindow, MVWord(@"Copied"), nil, nil), *second = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  MVCheck(@"toast: one at a time, the newest in the place of the one before", first.gone && !second.gone && MVToastOf(nsWindow) == second && !second.action, nil);
}

/// Gone by itself after its time, unless the pointer rests on it; driven by its end rather than by waiting.
static void checkTime(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  MVToastView *toast = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  double stands = toast.ends.timeIntervalSinceNow;
  toast.ends = [NSDate dateWithTimeIntervalSinceNow:0.05];
  BOOL gone = MVPumpUntil(2, ^BOOL {
    return toast.gone && !toast.superview;
  });
  MVCheck(@"toast: it stands 6 to 8 s, and goes by itself after", stands > 6 && stands <= 8 && gone && !MVToastOf(nsWindow), [NSString stringWithFormat:@"%.1f s, gone %d", stands, gone]);
  toast = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  pointer(toast, NSEventTypeMouseEntered);
  toast.ends = [NSDate dateWithTimeIntervalSinceNow:-1];
  MVPump(0.3);
  BOOL held = toast.held && !toast.gone && MVToastOf(nsWindow) == toast;
  pointer(toast, NSEventTypeMouseExited);
  double after = toast.ends.timeIntervalSinceNow;
  MVCheck(@"toast: the pointer on it holds it past its time, and leaving gives it a few seconds more", held && !toast.held && after >= 2.9, [NSString stringWithFormat:@"held %d, %.1f s after", held, after]);
  toast.ends = [NSDate dateWithTimeIntervalSinceNow:0.05];
  MVCheck(@"toast: and then it goes", MVPumpUntil(2, ^BOOL {
            return toast.gone;
          }),
          nil);
  MVToastView *wait = MVToastWaiting(nsWindow, MVWord(@"Checking for updates…"), @"updateWait");
  MVPump(0.2);
  MVCheck(@"toast: a wait in its place has no time of its own, and stands until it is told to leave", !wait.ends && !wait.gone && wait.wait.indicator && [wait.identifier isEqual:@"updateWait"], nil);
  [wait leave];
}

/// A deed done with no question is said with what takes it back: once, by its button, or by Edit › Undo in the Mac's
/// words once it has gone; the last deed first.
static void checkUndo(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  NSUndoManager *undoes = nsWindow.undoManager;
  __block NSUInteger first = 0, second = 0;
  MVToastView *toast = MVToastUndo(nsWindow, MVWord(@"Rule deleted"), @"Undo", @"Delete Rule", ^{
    first++;
  });
  double stands = toast.ends.timeIntervalSinceNow;
  // each press is an event of its own, at whose end the undo manager closes a deed's group
  MVPump(0.05);
  BOOL offered = undoes.canUndo && [undoes.undoActionName isEqual:MVWord(@"Delete Rule")];
  [toast.action performClick:nil];
  MVCheck(@"toast: a deed is said with Undo, for as long as it takes to see what it did, and its button takes it back and leaves the Edit menu nothing to", stands > 10 && [toast.action.title isEqual:MVWord(@"Undo")] && offered && first == 1 && toast.gone && !undoes.canUndo, [NSString stringWithFormat:@"%.1f s, offered %d, %lu times, still %d", stands, offered, (unsigned long)first, undoes.canUndo]);
  MVToastUndo(nsWindow, MVWord(@"Rule deleted"), @"Undo", @"Delete Rule", ^{
    first++;
  });
  MVPump(0.05);
  toast = MVToastUndo(nsWindow, MVWord(@"Rule closed without saving it"), @"Undo", @"Close Rule", ^{
    second++;
  });
  MVPump(0.05);
  [toast leave];
  MVTestTurkish(YES);
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@"Undo") action:NSSelectorFromString(@"undo:") keyEquivalent:@"z"];
  BOOL can = [(id<NSMenuItemValidation>)nsWindow validateMenuItem:item];
  NSString *turkish = item.title;
  MVTestTurkish(NO);
  [NSApp sendAction:item.action to:nsWindow from:item];
  BOOL last = second == 1 && first == 1;
  [NSApp sendAction:item.action to:nsWindow from:item];
  MVCheck(@"toast: Edit › Undo takes back the last deed, then the one before, each once, and says which in the Mac's words", can && [turkish isEqual:@"Geri Al: Kuralı Kapat"] && last && first == 2 && !undoes.canUndo && !undoes.canRedo, [NSString stringWithFormat:@"“%@” %d %d, %lu %lu, still %d %d", turkish, can, last, (unsigned long)first, (unsigned long)second, undoes.canUndo, undoes.canRedo]);
}

/// For a person who asked for less motion it comes and goes with no move, at once; for one who did not, it rises.
static void checkMotion(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  MVHoldStill(YES);
  MVToastView *still = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  BOOL none = ![still.layer animationForKey:@"rise"] && ![still.layer animationForKey:@"fade"] && still.layer.opacity == 1;
  [still leave];
  BOOL atOnce = !still.superview;
  MVHoldStill(NO);
  MVToastView *moving = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  CAAnimation *rise = [moving.layer animationForKey:@"rise"];
  // as soon as all that appears here does
  BOOL rises = rise && fabs(rise.duration - MVSpring(@"transform.translation.y", 0.18, 0).duration) < 0.001;
  [moving leave];
  MVCheck(@"toast: with less motion asked for it neither rises nor fades, and goes at once; with motion it rises from the foot, as soon as all that appears", none && atOnce && rises, [NSString stringWithFormat:@"still %d, at once %d, rise of %.2f s", none, atOnce, rise.duration]);
}

/// The agent's strip has the device's foot while an agent is on it, with the app's tab bar right above it: a toast comes
/// under the toolbar then, and one that was there before the agent came stands above the strip. Each stays where it came
/// as the strip goes, but for a banner, which has the top: a toast is at the foot then.
static void checkStrip(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  MVStage *stage = [[MVStage alloc] initNamed:nil room:nil windowless:NO];
  [stage setValue:window forKey:@"_window"];
  [window setPicture:CGSizeMake(1320, 2868)];
  MVToastView *toast = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  double alone = NSMinY(inWindow(toast));
  [stage handle:@"agent"
        message:@{@"driving": @YES,
                  @"tool": @"tap",
                  @"client": @"Acme Agent"}];
  BOOL over = MVPumpUntil(2, ^BOOL {
    return !window.agentStrip.hidden && NSMinY(inWindow(toast)) >= NSMaxY(inWindow(window.agentStrip)) + 8;
  });
  MVToastView *next = MVToast([window valueForKey:@"_view"], MVWord(@"Copied"), nil, nil);
  NSRect at = inWindow(next), strip = inWindow(window.agentStrip);
  // a layer has its colours once it was drawn
  MVPumpUntil(1, ^BOOL {
    return MVViewNamed(next, @"toastCard").layer.backgroundColor != NULL;
  });
  CALayer *card = MVViewNamed(next, @"toastCard").layer, *body = MVViewNamed(window.agentStrip, @"agentCard").layer;
  BOOL alike = card && CGColorEqualToColor(card.backgroundColor, body.backgroundColor) && CGColorEqualToColor(card.backgroundColor, MVColorIn(next, MVFloatColor()).CGColor) && card.cornerRadius == body.cornerRadius && card.shadowOpacity > 0 && card.shadowOpacity == body.shadowOpacity && card.shadowPath && !card.masksToBounds;
  MVCheck(@"toast: it has the body the strip has: its ground, its corners and its shadow", alike, [NSString stringWithFormat:@"%@ %@", card.backgroundColor, @(card.shadowOpacity)]);
  NSRect device = inWindow([window valueForKey:@"_frame"]);
  double bar = NSMaxY(nsWindow.contentLayoutRect);
  // a phone's status bar is the highest sixteenth of its screen, under its frame
  BOOL clear = NSHeight(device) > 300 && NSMinY(at) > NSMaxY(device) - NSHeight(device) / 12 && NSMaxY(at) <= bar;
  MVCheck(@"toast: one there before an agent comes makes room for its strip", over, NSStringFromRect(strip));
  MVCheck(@"toast: one that comes while an agent is on the device stands under the toolbar, and leaves the device's tab bar free", clear, [NSString stringWithFormat:@"%@ on %@ under %.0f", NSStringFromRect(at), NSStringFromRect(device), bar]);
  [window askPerson:@{@"id": @"1", @"text": @"A person is needed"}];
  BOOL yields = MVPumpUntil(2, ^BOOL { return NSMinY(inWindow(next)) >= NSMaxY(strip) + 8 && NSMaxY(inWindow(next)) < NSMidY(device); });
  [window askPerson:@{}];
  MVCheck(@"toast: a banner that asks for a person has the top, and the toast goes above the strip", yields, NSStringFromRect(inWindow(next)));
  next = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  at = inWindow(next);
  [stage handle:@"agent" message:@{@"driving": @NO}];
  [window.agentStrip forget];
  MVPump(0.3);
  BOOL stays = window.agentStrip.hidden && NSEqualRects(at, inWindow(next));
  MVToastView *last = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  MVCheck(@"toast: it stays where it came as the strip goes, and the next has the foot again", stays && fabs(NSMinY(inWindow(last)) - alone) < 1, [NSString stringWithFormat:@"stays %d, then %@", stays, NSStringFromRect(inWindow(last))]);
  [last leave];
}

/// What is done in the Inspector is said at the Inspector's foot, not over the device; a pane that closes while it
/// stands leaves it at the window's. One a window, wherever the last was done.
static void checkColumn(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  // one with no buttons of its own at its foot
  [window showPane:MVPaneViews];
  MVPump(0.3);
  MVToastView *first = MVToast(nsWindow, MVWord(@"Copied"), nil, nil), *toast = MVToast(window.inspector, MVWord(@"Copied"), nil, nil);
  NSView *slot = window.inspector.superview;
  NSRect at = inWindow(toast), column = inWindow(slot);
  MVCheck(@"toast: what is done in the Inspector is said at its foot, in place of the one over the device", first.gone && MVToastOf(nsWindow) == toast && NSContainsRect(column, at) && fabs(NSMinY(at) - NSMinY(column) - 12) < 1 && fabs(NSMidX(at) - NSMidX(column)) < 1, [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(at), NSStringFromRect(column)]);
  [toast leave];
  // a pane with buttons at its foot keeps them: the way on from what was said may be one of them
  [window showPane:MVPaneFlow];
  MVPump(0.3);
  toast = MVToast(window.inspector, MVWord(@"Copied"), nil, nil);
  NSButton *record = MVFindControl(window.inspector.flow, @"recordFlow");
  NSRect button = record ? inWindow(record) : NSZeroRect;
  at = inWindow(toast);
  MVCheck(@"toast: over a pane's buttons, and not on them", record && !record.hiddenOrHasHiddenAncestor && NSMinY(at) > NSMaxY(button), [NSString stringWithFormat:@"%@ over %@", NSStringFromRect(at), NSStringFromRect(button)]);
  [toast leave];
}

/// It stands on a foot and never moves it: a line at a pane's foot is as high under a toast as with none, and what stands
/// over that line is not pressed down, to jump up under a person's pointer as the toast goes.
static void checkPushes(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(-20000, -20000, 600, 400) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVAnswerView *foot = [MVAnswerView new];
  foot.edgeInsets = NSEdgeInsetsMake(0, 14, 14, 14);
  MVToastAbove(foot);
  NSView *list = [NSView new];
  [list setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  NSStackView *column = [NSStackView stackViewWithViews:@[list, foot]];
  column.orientation = NSUserInterfaceLayoutOrientationVertical;
  MVPinEdges(column, window.contentView);
  [foot show:@{@"ok": @YES,
               @"text": @"Saved"}];
  double high = NSHeight(inWindow(foot)), low = NSMinY(inWindow(list));
  MVToastView *toast = MVToast(window.contentView, MVWord(@"Copied"), nil, nil);
  NSRect at = inWindow(toast), under = inWindow(foot);
  MVCheck(@"toast: it stands over a line at the foot, which keeps its height, as what stands over that keeps its place", NSMinY(at) >= NSMaxY(under) + 8 && NSMinY(at) <= NSMaxY(under) + 12 && fabs(NSHeight(under) - high) < 0.5 && fabs(NSMinY(inWindow(list)) - low) < 0.5, [NSString stringWithFormat:@"%.1f high, then %@ under %@; the list from %.1f, then %.1f", high, NSStringFromRect(under), NSStringFromRect(at), low, NSMinY(inWindow(list))]);
  // two columns with a line between them that a person set: a long result wraps in its own
  NSSplitView *split = [[NSSplitView alloc] initWithFrame:NSMakeRect(0, 0, 600, 400)];
  split.vertical = YES;
  for (int i = 0; i < 2; i++) [split addSubview:[[NSView alloc] initWithFrame:NSMakeRect(0, 0, 300, 400)]];
  window.contentView = [NSView new];
  MVPinEdges(split, window.contentView);
  [window layoutIfNeeded];
  [split setPosition:240 ofDividerAtIndex:0];
  NSView *narrow = split.subviews[0];
  MVToastColumn(narrow, 12);
  [window layoutIfNeeded];
  double wide = NSWidth(narrow.frame);
  MVToastView *longer = MVToast(narrow, @"Copied without headers or body. They were not saved, as this capture began with neither of them.", MVWord(@"Undo"), nil);
  NSRect held = inWindow(longer), room = inWindow(narrow);
  MVCheck(@"toast: a long one wraps in its column and moves no line between two", fabs(NSWidth(narrow.frame) - wide) < 0.5 && NSContainsRect(room, held) && NSHeight(held) > 40, [NSString stringWithFormat:@"%.1f wide, then %@ in %@", wide, NSStringFromRect(held), NSStringFromRect(room)]);
  [longer leave];
  [window close];
}

/// A file is said by its name, its path under the pointer: a whole path is a line nobody reads in the time it stands.
static void checkNames(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  NSString *path = @"/p/My App/.appdyno/a11y-baseline.json";
  NSArray<NSArray<NSString *> *> *cases = @[
    @[[path stringByAppendingString:@" written: 3 put in, 1 taken out"], @"a11y-baseline.json written: 3 put in, 1 taken out", path],
    @[@"~/Desktop/cart.har", @"cart.har", @"~/Desktop/cart.har"],
    @[@"Replaced Documents/notes.json in Dev App", @"Replaced Documents/notes.json in Dev App", @""],
    @[@"GET /v1/items: 3/4 took over 1 s", @"GET /v1/items: 3/4 took over 1 s", @""],
    @[@"Copied", @"Copied", @""],
  ];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray<NSString *> *one in cases) {
    MVToastView *toast = MVToast(nsWindow, one[0], nil, nil);
    if (![toast.words isEqual:one[1]] || ![toast.toolTip ?: @"" isEqual:one[2]] || ![toast.accessibilityLabel isEqual:one[1]]) [wrong addObject:[NSString stringWithFormat:@"“%@” under “%@”", toast.words, toast.toolTip]];
  }
  MVToastView *saved = MVToastSaved(nsWindow, @"Saved to /p/a b/cart 2.har", @"/p/a b/cart 2.har");
  if (![saved.words isEqual:@"Saved to cart 2.har"] || ![saved.toolTip isEqual:@"/p/a b/cart 2.har"]) [wrong addObject:saved.words];
  MVCheck(@"toast: a file in it is said by its name, with its path where a person points", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  [saved leave];
}

/// What the parent says a press came to reaches the window as the parent sends it, through the stage: said whole in the
/// toast, its file a click away; a note on how the device stands stays in the capsule, and makes none.
static void checkFromParent(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  MVStage *stage = [[MVStage alloc] initNamed:nil room:nil windowless:NO];
  [stage setValue:window forKey:@"_window"];
  NSString *file = @"/p/Desktop/Phone 2026-12-09 07.12.03.png";
  [stage handle:@"toast" message:@{@"op": @"toast", @"text": @"Saved to the Desktop and copied", @"file": file}];
  MVToastView *toast = MVToastOf(nsWindow);
  NSString *said = MVWord(@"Saved to the Desktop and copied");
  MVCheck(@"toast: a screenshot the parent saved is said whole in the toast, spoken, with Show in Finder", [toast.words isEqual:said] && [MVLastAnnounced() isEqual:said] && [toast.action.title isEqual:MVWord(@"Show in Finder")], toast.words);
  [toast.action performClick:nil];
  MVCheck(@"toast: its Show in Finder shows the file the parent named", [MVLastOpened() isEqual:file] && toast.gone, MVLastOpened());
  [stage handle:@"toast" message:@{@"op": @"toast", @"text": @"Saved to Movies: 90 frames in 3.0 s"}];
  toast = MVToastOf(nsWindow);
  NSString *movie = MVCapitalized(MVSentence(@"Saved to Movies: 90 frames in 3.0 s"));
  MVCheck(@"toast: a result past a colon is said whole, as the capsule cut it there, and with no file it offers no action", [toast.words isEqual:movie] && !toast.action, toast.words);
  [toast leave];
  [stage handle:@"note" message:@{@"op": @"note", @"text": @"Rotating"}];
  MVCheck(@"toast: a note on how the device stands stays in the capsule, and makes no toast", !MVToastOf(nsWindow) && [window.line.stringValue isEqual:MVWord(@"Rotating")], window.line.stringValue);
}

/// In the hub it stands in the room, over a place and over a device's stage that comes after it.
static void checkHub(void) {
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  MVToastView *toast = MVToast(window, MVWord(@"Copied"), nil, nil);
  MVWindow *device = [[MVWindow alloc] initInRoom:hub.room];
  [hub.room layoutSubtreeIfNeeded];
  MVCheck(@"toast: in the hub it stands in the room, shown over a device's stage that came after it", toast.superview == hub.room && hub.room.subviews.lastObject == toast && !toast.hiddenOrHasHiddenAncestor, [[hub.room.subviews valueForKey:@"className"] componentsJoinedByString:@"|"]);
  [device leave];
  [toast leave];
  [device sayResult:@{@"op": @"toast", @"text": @"Copied"}];
  MVCheck(@"toast: a device kept out of sight says its result in its own capsule, never over the one that stands", !MVToastOf(window) && [device.line.stringValue isEqual:MVWord(@"Copied")], device.line.stringValue);
  MVCheck(@"toast: a window that shows nothing has none", !MVToast(nil, MVWord(@"Copied"), nil, nil), nil);
}

void MVCheckToast(void) {
  MVWindow *window = ownWindow();
  checkShows(window);
  checkTime(window);
  checkUndo(window);
  checkMotion(window);
  checkStrip(window);
  checkPushes();
  checkNames(window);
  checkFromParent(window);
  checkColumn(window);
  checkHub();
  // put away, never closed: a viewer's window closed ends the viewer, and with it every check after this one
  [window.nsWindow orderOut:nil];
}
