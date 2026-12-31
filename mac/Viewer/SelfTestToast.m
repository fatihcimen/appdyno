// The toast by itself, in a device's own window and in the hub: where it stands, that it is spoken and takes no focus,
// what its action does, its time and the pointer that holds it, a deed taken back, and less motion. Each result it says is checked with
// its own pane, and what the parent says a press came to with the stage that hears it.
#import "HubParts.h"
#import "SelfTest.h"
#import "Toast.h"
#import "Undo.h"
#import "Window.h"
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

static NSView *_Nullable bannerIn(NSView *view) {
  if ([view.identifier isEqual:MVBannerName]) return view;
  for (NSView *child in view.subviews) {
    NSView *found = bannerIn(child);
    if (found) return found;
  }
  return nil;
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
  NSRect at = inWindow(toast), under = nsWindow.contentLayoutRect;
  MVCheck(@"toast: it stands under the toolbar of its window, across the middle of the device's room", MVToastOf(nsWindow) == toast && NSMaxY(at) <= NSMaxY(under) && NSMaxY(at) >= NSMaxY(under) - 20 && fabs(NSMidX(at) - NSMidX([toast.superview convertRect:toast.superview.safeAreaRect toView:nil])) < 2 && !toast.hiddenOrHasHiddenAncestor,
          [NSString stringWithFormat:@"%@ under %@", NSStringFromRect(at), NSStringFromRect(under)]);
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

/// For a person who asked for less motion it comes and goes with no drop, at once; for one who did not, it drops in.
static void checkMotion(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  MVHoldStill(YES);
  MVToastView *still = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  BOOL none = ![still.layer animationForKey:@"drop"] && ![still.layer animationForKey:@"fade"] && still.layer.opacity == 1;
  [still leave];
  BOOL atOnce = !still.superview;
  MVHoldStill(NO);
  MVToastView *moving = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  CAAnimation *drop = [moving.layer animationForKey:@"drop"];
  // as soon as all that appears here does
  BOOL drops = drop && fabs(drop.duration - MVSpring(@"transform.translation.y", 0.18, 0).duration) < 0.001;
  [moving leave];
  MVCheck(@"toast: with less motion asked for it neither drops nor fades, and goes at once; with motion it drops in from the toolbar, as soon as all that appears", none && atOnce && drops, [NSString stringWithFormat:@"still %d, at once %d, drop of %.2f s", none, atOnce, drop.duration]);
}

/// A banner asks for a person: a toast stands below it, and rises again as it goes.
static void checkBanner(MVWindow *window) {
  NSWindow *nsWindow = window.nsWindow;
  MVToastView *toast = MVToast(nsWindow, MVWord(@"Copied"), nil, nil);
  double alone = NSMaxY(inWindow(toast));
  [window askPerson:@{@"id": @"toast",
                      @"text": @"Tap Allow on the phone"}];
  NSView *banner = bannerIn(nsWindow.contentView);
  NSRect at = inWindow(toast), over = banner ? inWindow(banner) : NSZeroRect;
  MVCheck(@"toast: with a banner that asks for a person, it stands below the banner, never over it", banner && NSMaxY(at) <= NSMinY(over), [NSString stringWithFormat:@"%@ under %@", NSStringFromRect(at), NSStringFromRect(over)]);
  [window askPerson:@{}];
  MVCheck(@"toast: and it rises under the toolbar again once the banner goes", fabs(NSMaxY(inWindow(toast)) - alone) < 1, nil);
  [toast leave];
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
  checkBanner(window);
  checkFromParent(window);
  checkHub();
  // put away, never closed: a viewer's window closed ends the viewer, and with it every check after this one
  [window.nsWindow orderOut:nil];
}
