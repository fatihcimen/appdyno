// What a push goes to: the app, typed or chosen from the device's apps under the chevron, the app in front first and
// the person's own next, and a token a person types where a route takes one, which goes to the parent alone.
#import "PushPane.h"
#import "Words.h"

/// The kinds of token, by the op's names, as a person reads them.
static NSString *const kKinds[][2] = {{@"device", @"Device"}, {@"activity", @"Activity"}, {@"start", @"Push to Start"}, {@"voip", @"VoIP"}, {@"widget", @"Widget"}};

/// A kind of token in English, where the table has it.
static NSString *kindTitle(NSString *kind) {
  for (size_t i = 0; i < sizeof kKinds / sizeof kKinds[0]; i++)
    if ([kKinds[i][0] isEqual:kind]) return kKinds[i][1];
  return kind;
}

NSArray<NSDictionary *> *MVOfferedApps(id apps) {
  NSMutableArray *kept = [NSMutableArray array];
  for (id app in [apps isKindOfClass:NSArray.class] ? apps : @[])
    // a UI test's runner, installed as a person's app is, is none of theirs
    if ([app isKindOfClass:NSDictionary.class] && [app[@"id"] isKindOfClass:NSString.class] && ![app[@"id"] hasSuffix:@".xctrunner"]) [kept addObject:app];
  return [kept sortedArrayUsingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
    return [[a[@"name"] ?: a[@"id"] description] localizedStandardCompare:[b[@"name"] ?: b[@"id"] description]];
  }];
}

@implementation MVPushPane (Apps)

/// A token for the app in the field, of a kind to choose, and what becomes of it, said before it is typed.
- (NSView *)tokenCard {
  _token = MVSecretField(@"push:token", @"Push token", @"Push token", self, @selector(keepToken:));
  _kind = [NSPopUpButton new];
  _kind.identifier = @"pushTokenKind";
  _kind.target = self;
  _kind.action = @selector(sayToken);
  _kind.accessibilityLabel = MVWord(@"Kind of token");
  NSButton *keep = MVPlaceButton(@"Keep", @"pushTokenGo", self, @selector(keepToken:));
  keep.accessibilityLabel = MVWord(@"Keep push token");
  NSStackView *field = [NSStackView stackViewWithViews:@[MVFieldPlate(_token, nil), keep]];
  field.spacing = 8;
  _tokenNote = MVPaneNote(@"");
  MVHoldContent(_tokenNote);
  NSStackView *card = [NSStackView stackViewWithViews:@[_kind, field, _tokenNote]];
  card.orientation = NSUserInterfaceLayoutOrientationVertical;
  card.alignment = NSLayoutAttributeLeading;
  card.spacing = 6;
  for (NSView *view in card.arrangedSubviews) [view.widthAnchor constraintEqualToAnchor:card.widthAnchor].active = YES;
  return card;
}

/// The app's id, typed or chosen from the device's apps under the chevron, as the Tools page's app is.
- (NSView *)appPlate {
  _app = MVSendField(@"push:app", @"Choose an app, or type its id", @"App", self, @selector(sendPush:));
  _app.delegate = self;
  return MVAppPlate(_app, @"pushApps", self, @selector(listApps:));
}

NSMenu *MVAppsMenu(NSString *front, NSArray<NSDictionary *> *own, NSArray<NSDictionary *> *listed, NSString *chosen, id target, SEL action) {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:@""];
  menu.autoenablesItems = NO;
  NSDictionary *quiet = @{NSForegroundColorAttributeName: NSColor.secondaryLabelColor, NSFontAttributeName: [NSFont menuFontOfSize:NSFont.smallSystemFontSize]};
  NSMutableSet<NSString *> *seen = [NSMutableSet set];
  NSDictionary *inFront;
  for (NSDictionary *app in [own ?: @[] arrayByAddingObjectsFromArray:listed ?: @[]])
    if ([app[@"id"] isEqual:front]) inFront = app;
  for (NSArray *section in @[@[@"In Front", inFront ? @[inFront] : @[]], @[@"Your Apps", own ?: @[]], @[@"Other Apps", listed ?: @[]]]) {
    BOOL headed = NO;
    for (NSDictionary *app in section[1]) {
      if ([seen containsObject:app[@"id"]]) continue;
      [seen addObject:app[@"id"]];
      if (!headed) {
        if (menu.numberOfItems) [menu addItem:NSMenuItem.separatorItem];
        [menu addItemWithTitle:MVWord(section[0]) action:nil keyEquivalent:@""].enabled = NO;
        headed = YES;
      }
      NSString *name = [app[@"name"] description] ?: app[@"id"];
      NSMenuItem *item = [menu addItemWithTitle:name action:action keyEquivalent:@""];
      item.target = target;
      item.representedObject = app[@"id"];
      item.indentationLevel = 1;
      item.state = [app[@"id"] isEqual:chosen] ? NSControlStateValueOn : NSControlStateValueOff;
      if (![name isEqual:app[@"id"]]) {
        NSMutableAttributedString *title = [[NSMutableAttributedString alloc] initWithString:name attributes:@{NSFontAttributeName: [NSFont menuFontOfSize:0]}];
        [title appendAttributedString:[[NSAttributedString alloc] initWithString:[@"  " stringByAppendingString:app[@"id"]] attributes:quiet]];
        item.attributedTitle = title;
      }
    }
  }
  return menu;
}

NSView *MVAppPlate(NSTextField *field, NSString *name, id target, SEL list) {
  NSButton *chevron = [MVBarButton buttonWithImage:MVSymbol(@"chevron.down", MVQuietColor(), 11, NSFontWeightSemibold) target:target action:list];
  chevron.bordered = NO;
  chevron.identifier = name;
  chevron.accessibilityLabel = MVWord(@"Choose an app");
  // the symbol alone is 13 by 8 points, less than a pointer is sure to land on
  [chevron.widthAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  [chevron.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  return MVFieldPlate(field, chevron);
}

void MVPopAppsMenu(NSMenu *menu, NSView *plate) {
  if (MVPlaceIsBehind() || !menu.numberOfItems) return;
  [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, plate.isFlipped ? NSHeight(plate.bounds) + 4 : -4) inView:plate];
}

/// The device's apps under the chevron: the one in front, the person's own, then the rest the device lists.
- (NSMenu *)appMenu {
  return MVAppsMenu(_front, _own, _listed, self.appNamed, self, @selector(appPicked:));
}

/// The device's apps, for a click: a menu takes the screen, which a window kept behind never does.
- (void)listApps:(NSButton *)sender {
  MVPopAppsMenu(self.appMenu, _appPlate);
}

/// The app the field names, by its id: where it shows an app's name, that app's; else what was typed, an id.
- (NSString *)appNamed {
  NSString *typed = [_app.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  for (NSDictionary *app in [_own ?: @[] arrayByAddingObjectsFromArray:_listed ?: @[]])
    if ([[app[@"name"] description] isEqual:typed]) return app[@"id"];
  return typed;
}

/// An app in the field by its name, where the device gives one: its id is not what a person knows it by.
- (void)showApp:(NSString *)app {
  NSString *name = app;
  for (NSDictionary *known in [_own ?: @[] arrayByAddingObjectsFromArray:_listed ?: @[]])
    if ([known[@"id"] isEqual:app] && [known[@"name"] isKindOfClass:NSString.class]) name = known[@"name"];
  _app.stringValue = name;
}

- (void)appPicked:(NSMenuItem *)item {
  [self showApp:[item.representedObject description]];
  _appPicked = YES;
  [self sayToken];
  [self appChanged];
}

- (void)listKinds:(NSArray<NSString *> *)kinds {
  // the kinds of token the routes go by: none until a person sets APNs or FCM up for this device
  [_kind removeAllItems];
  for (NSString *kind in kinds) {
    [_kind addItemWithTitle:MVWord(kindTitle(kind))];
    _kind.lastItem.representedObject = kind;
  }
}

- (void)chooseKind:(nullable NSString *)kind {
  NSInteger at = kind ? [_kind indexOfItemWithRepresentedObject:kind] : -1;
  if (at >= 0) [_kind selectItemAtIndex:at];
}

/// What becomes of a token typed here, said before it is: whose it is, which, and for how long.
- (void)sayToken {
  NSString *app = self.appNamed, *kind = _kind.selectedItem.representedObject;
  // the app's id is its own
  _tokenNote.stringValue = app.length && kind ? MVFormat(@"Kept for this session only, as %@'s %@ token", @[app, MVWord(kindTitle(kind))]) : MVWord(@"Kept for this session only, for the app above");
}

/// To the parent alone, and out of the field as it goes: a token is never shown back.
- (void)keepToken:(id)sender {
  NSString *token = [_token.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  NSString *kind = _kind.selectedItem.representedObject;
  if ([_form cellForView:_tokenCard].row.hidden || !token.length || !kind || self.answer.waiting) return;
  _token.stringValue = @"";
  [self.answer sending:MVWord(@"Keeping the token")];
  [self enableSend];
  MVPaneSend(self, @{@"op": @"control", @"name": @"pushToken", @"app": self.appNamed, @"token": token, @"kind": kind});
}

@end
