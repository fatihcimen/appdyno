// Select Element: one click on the device's picture that copies what names the element there, whatever pane shows, and
// gives the click back to the device by itself. In a window kept behind, with what its parent answers handed to it.
#import "Peers.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

static void click(MVView *screen) {
  NSPoint middle = [screen convertPoint:NSMakePoint(NSMidX(screen.bounds), NSMidY(screen.bounds)) toView:nil];
  [screen mouseDown:[NSEvent mouseEventWithType:NSEventTypeLeftMouseDown location:middle modifierFlags:0 timestamp:0 windowNumber:screen.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
}

static void escape(MVView *screen) {
  [screen keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:screen.window.windowNumber context:nil characters:@"\x1b" charactersIgnoringModifiers:@"\x1b" isARepeat:NO keyCode:kVK_Escape]];
}

/// Device › Select Element, as a window's menu and its bar have it.
static NSMenuItem *selectItem(MVWindow *window) {
  NSMenu *menu = [NSMenu new];
  MVFillDeviceMenu(menu, @[@"home"]);
  NSInteger at = [menu indexOfItemWithRepresentedObject:@"selectElement"];
  if (at < 0) return nil;
  NSMenuItem *item = [menu itemAtIndex:at];
  item.enabled = [(id)window validateUserInterfaceItem:item];
  return item;
}

void MVCheckSelect(void) {
  MVStage *stage = [[MVStage alloc] initNamed:@"select" room:nil windowless:NO];
  stage.behind = YES;
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"select",
                      @"look": @{@"controls": @[@"home"]}}];
  [stage setValue:window forKey:@"_window"];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([@[@"inspect", @"pick", @"touch", @"key"] containsObject:message[@"op"]]) [sent addObject:message];
  });
  [window setStatus:@{@"state": @"live"}];
  [window setPicture:CGSizeMake(1320, 2868)];
  [window showPane:MVPaneLogs];
  MVPump(0.1);
  MVView *screen = (MVView *)window.screenView;
  NSMenuItem *item = selectItem(window);
  MVCheck(@"select: the Device menu has Select Element, on a key of its own", [item.title isEqual:MVWord(@"Select Element")] && [item.keyEquivalent isEqual:@"i"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagShift) && item.enabled, item.description);
  if (!item) return;
  NSToolbarItem *offered = [window.bar toolbar:window.bar.toolbar itemForItemIdentifier:@"selectElement" willBeInsertedIntoToolbar:NO];
  MVCheck(@"select: More Controls has it, and the toolbar's customization sheet offers it", [[window moreMenu] indexOfItemWithRepresentedObject:@"selectElement"] >= 0 && [[window.bar toolbarAllowedItemIdentifiers:window.bar.toolbar] containsObject:@"selectElement"] && [offered.label isEqual:MVWord(@"Select Element")], offered.label);
  [window control:item];
  MVCheck(@"select: chosen beside any pane, the picture is read under the pointer, and a click copies", [sent isEqual:@[@{@"op": @"inspect",
                                                                                                                          @"on": @YES}]] &&
                                                                                                            screen.inspects && [screen.clickDoes isEqual:@"copy"] && window.inspector.chosen == MVPaneLogs && window.nsWindow.firstResponder == screen,
          sent.description);
  MVCheck(@"select: the capsule says what a click does, and the menu that it is on", [window.line.stringValue hasSuffix:MVWord(@"A click copies how to find it")] && selectItem(window).state == NSControlStateValueOn, window.line.stringValue);
  [stage handle:@"element"
        message:@{@"role": @"button",
                  @"label": @"Send",
                  @"rect": @{@"x": @0.1, @"y": @0.1, @"w": @0.2, @"h": @0.1}}];
  CALayer *mark = [screen valueForKey:@"_mark"];
  BOOL marked = mark && !mark.hidden;
  [sent removeAllObjects];
  click(screen);
  BOOL asked = sent.count == 1 && [sent[0][@"op"] isEqual:@"pick"] && [sent[0][@"as"] isEqual:@"copy"];
  // nothing is named where it was clicked: a person tries again
  [stage handle:@"toast" message:@{@"text": @"Nothing is named there"}];
  // nor is a line for CI, copied beside it from the Flow pane, what was clicked
  [stage handle:@"copyText" message:@{@"text": @"appdyno test a.flow"}];
  BOOL stays = [screen.clickDoes isEqual:@"copy"];
  [stage handle:@"copyText"
        message:@{@"text": @"text=\"Send\"",
                  @"picked": @YES}];
  MVCheck(@"select: a click copies what names the element, and the next one touches the device again", marked && asked && stays && !screen.clickDoes && !screen.inspects && mark.hidden && [sent.lastObject isEqual:@{@"op": @"inspect",
                                                                                                                                                                                                                      @"on": @NO}] &&
                                                                                                           selectItem(window).state == NSControlStateValueOff,
          [NSString stringWithFormat:@"marked %d, asked %d, stays %d, does %@, %@", marked, asked, stays, screen.clickDoes, sent]);
  // Esc, and the control itself pressed again, end it with nothing copied
  [window control:item];
  [sent removeAllObjects];
  escape(screen);
  BOOL escaped = !screen.clickDoes && [sent isEqual:@[@{@"op": @"inspect",
                                                        @"on": @NO}]];
  [window control:item];
  [window control:item];
  MVCheck(@"select: Esc ends it and reaches no device, and so does choosing it again", escaped && !screen.clickDoes, sent.description);
  // beside the Flow pane, which says itself what a click does
  [window showPane:MVPaneFlow];
  MVPump(0.05);
  MVFlowPane *pane = window.inspector.flow;
  [window control:item];
  BOOL says = [pane.clickDoes isEqual:@"copy"];
  [stage handle:@"copyText"
        message:@{@"text": @"text=\"Send\"",
                  @"picked": @YES}];
  BOOL back = !pane.clickDoes && !screen.clickDoes && screen.inspects;
  [pane chooseClick:@"copy"];
  [stage handle:@"copyText"
        message:@{@"text": @"text=\"Send\"",
                  @"picked": @YES}];
  MVCheck(@"select: the Flow pane says Copy while it is on and Touch after, and a Copy chosen there stays", says && back && [screen.clickDoes isEqual:@"copy"], [NSString stringWithFormat:@"says %d, back %d, then %@", says, back, screen.clickDoes]);
  [pane chooseClick:@""];
  [window control:item];
  [pane chooseClick:@"assert"];
  [stage handle:@"copyText"
        message:@{@"text": @"text=\"Send\"",
                  @"picked": @YES}];
  MVCheck(@"select: what a person chooses in the Flow pane takes its place", [screen.clickDoes isEqual:@"assert"] && selectItem(window).state == NSControlStateValueOff, screen.clickDoes);
  // Assert chosen there before it: the click wrote a check into the recording, and copied nothing
  [window control:item];
  [sent removeAllObjects];
  click(screen);
  MVCheck(@"select: chosen after Assert in the Flow pane, a click copies and asserts nothing", sent.count == 1 && [sent[0][@"as"] isEqual:@"copy"] && selectItem(window).state == NSControlStateValueOn, sent.description);
  // another pane chosen meanwhile ends it: the mark went on after the pointer, and the device's screen was read for it
  [window showPane:MVPaneLogs];
  MVCheck(@"select: leaving the Flow pane with it on ends it whole, with no element read any more", !screen.inspects && !screen.clickDoes && selectItem(window).state == NSControlStateValueOff && [sent.lastObject isEqual:@{@"op": @"inspect",
                                                                                                                                                                                                                              @"on": @NO}],
          sent.description);
  [window showPane:MVPaneFlow];
  [pane chooseClick:@""];
  [window control:item];
  [window giveBackBar];
  MVCheck(@"select: a device that leaves the room touches again as it comes back", !screen.clickDoes && !pane.clickDoes, screen.clickDoes);
  // a page of the app's hides the picture, and keeps the device behind it
  NSView *room = screen.superview;
  room.hidden = YES;
  BOOL dimmed = !selectItem(window).enabled;
  room.hidden = NO;
  MVCheck(@"select: it is dimmed while a page hides the picture", dimmed && selectItem(window).enabled, nil);
  // with the stream down there is no picture to select on
  [window setStatus:@{@"state": @"offline"}];
  MVCheck(@"select: it is dimmed while no picture comes", !selectItem(window).enabled, nil);
  MVTapEmits(nil);
  [window.nsWindow orderOut:nil];
}
