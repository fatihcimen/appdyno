// The app's own question in a window kept behind: what its sheet says, in English and in Turkish with no word cut, what
// each of its two buttons answers and under which id, that it goes with its question, and that a screen reader reaches
// the question before the buttons. Then a device that waits for a person, as its banner says it, and the hub's switch
// for those notices.
#import "SelfTest.h"
#import "Window.h"
#import "Words.h"

static NSDictionary *question(NSString *id) {
  return @{@"id": id,
           @"client": @"Test Client",
           @"name": @"manage_app clear",
           @"device": @"Fake Phone (emulator-5580)",
           @"doing": @"Clear the data of dev.app",
           @"lost": @"All it keeps there is lost for good",
           @"sound": @NO};
}

/// What a screen reader meets, in its order: each element's words, and a button's marked as one.
static void reached(id element, NSMutableArray<NSString *> *said) {
  NSString *role = [element accessibilityRole];
  if ([role isEqual:NSAccessibilityButtonRole] && [element accessibilityTitle].length)
    [said addObject:[@"button " stringByAppendingString:[element accessibilityTitle]]];
  else if ([role isEqual:NSAccessibilityStaticTextRole] && [[element accessibilityValue] length])
    [said addObject:[element accessibilityValue]];
  for (id child in [element accessibilityChildren] ?: @[]) reached(child, said);
}

/// The sheet standing on the window, with every word and button a person sees on it, and whether any is cut.
static NSDictionary *sheetOf(MVWindow *window) {
  NSWindow *sheet = window.nsWindow.attachedSheet;
  NSMutableArray<NSString *> *words = [NSMutableArray array], *buttons = [NSMutableArray array];
  __block BOOL cut = NO;
  __block void (^walk)(NSView *) = nil;
  void (^each)(NSView *) = ^(NSView *view) {
    if (view.isHiddenOrHasHiddenAncestor) return;
    if ([view isKindOfClass:NSButton.class] && ((NSButton *)view).title.length) {
      NSButton *button = (NSButton *)view;
      [buttons addObject:button.title];
      cut |= button.intrinsicContentSize.width > NSWidth(button.frame) + 0.5 || !MVStands(button, sheet.contentView);
    } else if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length) {
      NSTextField *field = (NSTextField *)view;
      [words addObject:field.stringValue];
      NSSize needs = [field.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(field.frame), CGFLOAT_MAX)];
      cut |= needs.height > NSHeight(field.frame) + 1 || !MVStands(field, sheet.contentView);
    }
    for (NSView *sub in view.subviews) walk(sub);
  };
  walk = each;
  if (sheet) each(sheet.contentView);
  walk = nil;
  NSMutableArray<NSString *> *order = [NSMutableArray array];
  if (sheet) reached(sheet, order);
  return @{@"name": sheet.identifier ?: @"",
           @"words": [words componentsJoinedByString:@"\n"],
           @"buttons": buttons,
           @"cut": @(cut),
           @"order": order};
}

static void checkQuestion(MVWindow *window, NSMutableArray<NSDictionary *> *said) {
  [window askApproval:question(@"q1")];
  MVPump(0.3);
  NSDictionary *sheet = sheetOf(window);
  NSString *words = sheet[@"words"];
  MVCheck(@"approval: the sheet names the client, the question, what is lost and on which device", [sheet[@"name"] isEqual:@"approval"] && [words containsString:@"Test Client asks you"] && [words containsString:@"Clear the data of dev.app?"] && [words containsString:@"All it keeps there is lost for good."] && [words containsString:@"Asked for manage_app clear on Fake Phone (emulator-5580)"], words);
  NSArray *buttons = sheet[@"buttons"];
  MVCheck(@"approval: Deny and Allow Once and nothing more", [[NSSet setWithArray:buttons] isEqual:[NSSet setWithArray:@[@"Deny", @"Allow Once"]]] && buttons.count == 2, [buttons componentsJoinedByString:@"|"]);
  NSArray<NSString *> *order = sheet[@"order"];
  NSUInteger asked = [order indexOfObjectPassingTest:^BOOL(NSString *line, __unused NSUInteger at, __unused BOOL *stop) {
    return [line containsString:@"Clear the data of dev.app?"];
  }];
  NSUInteger button = [order indexOfObjectPassingTest:^BOOL(NSString *line, __unused NSUInteger at, __unused BOOL *stop) {
    return [line hasPrefix:@"button "];
  }];
  MVCheck(@"approval: a screen reader reaches the question before the buttons", asked != NSNotFound && button != NSNotFound && asked < button, [order componentsJoinedByString:@"|"]);
  NSWindow *standing = window.nsWindow.attachedSheet;
  MVCheck(@"approval: Return presses Deny, never Allow Once", standing.defaultButtonCell && standing.defaultButtonCell == MVFindControl(standing.contentView, @"approvalDeny").cell, nil);
  [window pokeClick:@"approvalAllow"];
  MVPump(0.3);
  // a boolean, which JSON says as true and the server takes, and not a number that equals one
  BOOL boolean = said.lastObject[@"allow"] == (id)kCFBooleanTrue;
  MVCheck(@"approval: Allow Once says yes under the question's id, as a boolean, and the sheet goes", boolean && [said.lastObject isEqual:@{@"op": @"done",
                                                                                                                                            @"id": @"q1",
                                                                                                                                            @"allow": @YES}] &&
                                                                                                          !window.nsWindow.attachedSheet,
          said.description);
  [window askApproval:question(@"q2")];
  MVPump(0.3);
  [window pokeClick:@"approvalDeny"];
  MVPump(0.3);
  MVCheck(@"approval: Deny says no under its id", [said.lastObject isEqual:@{@"op": @"done",
                                                                             @"id": @"q2",
                                                                             @"allow": @NO}],
          said.description);
  [said removeAllObjects];
  [window askApproval:question(@"q3")];
  MVPump(0.3);
  [window askApproval:@{}];
  MVPump(0.3);
  MVCheck(@"approval: a question that goes takes its sheet, which answers nothing", !window.nsWindow.attachedSheet && said.count == 0, said.description);
}

static void checkTurkish(MVWindow *window) {
  MVTestTurkish(YES);
  [window askApproval:question(@"q4")];
  MVPump(0.3);
  NSDictionary *sheet = sheetOf(window);
  [window askApproval:@{}];
  MVPump(0.2);
  MVTestTurkish(NO);
  NSString *words = sheet[@"words"];
  MVCheck(@"approval: in Turkish, the sheet's own words and the question's, a name kept as it came", [words containsString:@"Test Client size soruyor"] && [words containsString:@"dev.app verileri silinsin mi?"] && [words containsString:@"Orada tuttuğu her şey kalıcı olarak gider."] && [words containsString:@"Fake Phone (emulator-5580) üzerinde manage_app clear için soruldu"] && [[NSSet setWithArray:sheet[@"buttons"]] isEqual:[NSSet setWithArray:@[@"Reddet", @"Bir Kez İzin Ver"]]], words);
  MVCheck(@"approval: no word cut, in Turkish", ![sheet[@"cut"] boolValue], words);
}

/// Every label's words in a window, as it shows them.
static NSString *shown(NSView *view) {
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  if ([view isKindOfClass:NSTextField.class] && !view.isHiddenOrHasHiddenAncestor) [words addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) [words addObject:shown(sub)];
  return [words componentsJoinedByString:@"\n"];
}

static void checkNotice(MVWindow *window) {
  MVTestTurkish(YES);
  [window askPerson:@{@"id": @"n1",
                      @"text": @"Waits for Face ID",
                      @"sound": @NO}];
  MVPump(0.2);
  NSString *words = shown(window.nsWindow.contentView), *capsule = window.line.stringValue;
  // under the toolbar, at the top of the stage: at the device's foot it hid what a person was asked to tap
  NSView *banner = [window.overlay valueForKey:@"_banner"];
  NSRect at = [banner convertRect:banner.bounds toView:nil], room = window.nsWindow.contentLayoutRect;
  [window askPerson:@{}];
  MVTestTurkish(NO);
  MVCheck(@"notice: a device that waits for a person says so in the window's language", [words containsString:@"Face ID bekliyor"], words);
  MVCheck(@"notice: its banner stands under the toolbar at the top of the stage, and the capsule says the device waits for you", banner && NSMaxY(at) <= NSMaxY(room) + 0.5 && NSMaxY(room) - NSMaxY(at) < 60 && [capsule isEqual:@"Waits for you"], [NSString stringWithFormat:@"%@ in %@, %@", NSStringFromRect(at), NSStringFromRect(room), capsule]);
}

static void checkSwitch(NSMutableArray<NSDictionary *> *said) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSMenu *app = MVHubMenu(hub).itemArray.firstObject.submenu;
  NSInteger at = [app.itemArray indexOfObjectPassingTest:^BOOL(NSMenuItem *one, __unused NSUInteger i, __unused BOOL *stop) {
    return [one.identifier isEqual:@"notices"];
  }];
  if (at == NSNotFound) at = -1;
  NSMenuItem *item = at >= 0 ? [app itemAtIndex:at] : nil;
  MVCheck(@"notices: the hub's app menu has its switch, on unless the hub was started with it off", item && item.state == NSControlStateValueOn && [item.title isEqual:@"Notify When a Device Waits for You"], item.title);
  [app performActionForItemAtIndex:at];
  BOOL off = item.state == NSControlStateValueOff && [said.lastObject isEqual:@{@"op": @"hub",
                                                                                @"action": @"notices",
                                                                                @"on": @NO}];
  [app performActionForItemAtIndex:at];
  MVCheck(@"notices: the switch says each change to the hub", off && item.state == NSControlStateValueOn && [said.lastObject isEqual:@{@"op": @"hub",
                                                                                                                                       @"action": @"notices",
                                                                                                                                       @"on": @YES}],
          said.description);
}

void MVCheckAsk(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"asks",
                      @"look": @{@"controls": @[@"home"]}}];
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    // the answers and the switch alone: a hub another check left standing still asks its own
    if ([message[@"op"] isEqual:@"done"] || [message[@"action"] isEqual:@"notices"]) [said addObject:message];
  });
  checkQuestion(window, said);
  checkTurkish(window);
  checkNotice(window);
  checkSwitch(said);
  MVTapEmits(nil);
}
