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

/// Apps a device listed, as dictionaries with an id, by their names as a person reads them.
NSArray<NSDictionary *> *MVPushApps(id apps) {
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
  NSButton *list = [MVBarButton buttonWithImage:MVSymbol(@"chevron.down", MVQuietColor(), 11, NSFontWeightSemibold) target:self action:@selector(listApps:)];
  list.bordered = NO;
  list.identifier = @"pushApps";
  list.accessibilityLabel = MVWord(@"Choose an app, or type its id");
  return MVFieldPlate(_app, list);
}

/// The apps to choose from: the one in front, the person's own, then the rest the device lists.
- (NSArray<NSArray *> *)appSections {
  NSMutableSet<NSString *> *seen = [NSMutableSet set];
  NSMutableArray *sections = [NSMutableArray array];
  NSDictionary *front;
  for (NSDictionary *app in [_own arrayByAddingObjectsFromArray:_listed ?: @[]] ?: _listed)
    if ([app[@"id"] isEqual:_front]) front = app;
  for (NSArray *section in @[@[@"In Front", front ? @[front] : @[]], @[@"Your Apps", _own ?: @[]], @[@"Other Apps", _listed ?: @[]]]) {
    NSMutableArray *apps = [NSMutableArray array];
    for (NSDictionary *app in section[1])
      if (![seen containsObject:app[@"id"]]) {
        [seen addObject:app[@"id"]];
        [apps addObject:app];
      }
    if (apps.count) [sections addObject:@[section[0], apps]];
  }
  return sections;
}

/// Each app by its name, its id beside it in the quieter ink: the id is what goes in the field.
- (NSMenu *)appMenu {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:@""];
  menu.autoenablesItems = NO;
  NSDictionary *quiet = @{NSForegroundColorAttributeName: NSColor.secondaryLabelColor, NSFontAttributeName: [NSFont menuFontOfSize:NSFont.smallSystemFontSize]};
  for (NSArray *section in self.appSections) {
    if (menu.numberOfItems) [menu addItem:NSMenuItem.separatorItem];
    [menu addItemWithTitle:MVWord(section[0]) action:nil keyEquivalent:@""].enabled = NO;
    for (NSDictionary *app in section[1]) {
      NSString *name = [app[@"name"] description] ?: app[@"id"];
      NSMenuItem *item = [menu addItemWithTitle:name action:@selector(appPicked:) keyEquivalent:@""];
      item.target = self;
      item.representedObject = app[@"id"];
      item.indentationLevel = 1;
      item.state = [app[@"id"] isEqual:self.appNamed] ? NSControlStateValueOn : NSControlStateValueOff;
      if (![name isEqual:app[@"id"]]) {
        NSMutableAttributedString *title = [[NSMutableAttributedString alloc] initWithString:name attributes:@{NSFontAttributeName: [NSFont menuFontOfSize:0]}];
        [title appendAttributedString:[[NSAttributedString alloc] initWithString:[@"  " stringByAppendingString:app[@"id"]] attributes:quiet]];
        item.attributedTitle = title;
      }
    }
  }
  return menu;
}

/// The device's apps, for a click: a menu takes the screen, which a window kept behind never does.
- (void)listApps:(NSButton *)sender {
  NSMenu *menu = self.appMenu;
  if (MVPlaceIsBehind() || !menu.numberOfItems) return;
  [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, _appPlate.isFlipped ? NSHeight(_appPlate.bounds) + 4 : -4) inView:_appPlate];
}

- (void)appPicked:(NSMenuItem *)item {
  _app.stringValue = [item.representedObject description];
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
