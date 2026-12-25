// The Links pane: a link a person types goes to the device by `open_link`, the op an agent calls, and the answer comes
// back as it comes, a refusal and what to do about it too. The parent keeps the links opened, for each device.
#import "List.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBetween = 10;

@interface MVLinkPane () <NSTextFieldDelegate>
@end

@implementation MVLinkPane {
  NSTextField *_field, *_app, *_why;
  NSButton *_fresh;
  NSString *_suggested, *_linksWhy;
  NSArray *_recentLinks, *_appLinks;
  /// The person's own apps, from the links' answer, and all the device lists, from the Apps pane's.
  NSArray<NSDictionary *> *_own, *_listed;
  NSView *_appPlate;
  MVAccentButton *_open;
  MVList *_recent;
  NSView *_none;
}

@synthesize onSend = _onSend, answer = _answer;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _field = MVSendField(@"linkField", @"https://… or yourapp://…", @"Link to open", self, @selector(open:));
    _field.usesSingleLineMode = YES;
    _field.lineBreakMode = NSLineBreakByTruncatingMiddle;
    // an iPhone opens a web link in Safari when no app is named, any other only in a named app; elsewhere none lets the system choose
    _app = MVSendField(@"linkApp", @"Any app, or one app's id", @"App to open it in", self, @selector(open:));
    _app.delegate = _field.delegate = self;
    _appPlate = MVAppPlate(_app, @"linkApps", self, @selector(listApps:));
    // a cold start: the app ends first, so that the link starts it
    _fresh = [NSButton checkboxWithTitle:MVWord(@"Start the app fresh for it") target:nil action:nil];
    _fresh.identifier = @"linkFresh";
    // the least a pointer is sure to land on, as the Apps pane's
    [_fresh.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
    _open = MVPlacePrimary(@"Open", @"openLinkGo", self, @selector(open:));
    _open.accessibilityLabel = MVControlTitle(@"openLink");
    _open.enabled = NO;
    NSStackView *ask = [NSStackView stackViewWithViews:@[MVFieldPlate(_field, nil), _open]];
    ask.spacing = 8;
    _answer = [MVAnswerView new];
    _none = MVEmptyCard(@"clock.arrow.circlepath", @"Links opened here stay, for this device.");
    // why the device cannot tell an app's links, whole: a row of the list has one line, and cut it
    _why = MVPaneNote(@"");
    _why.maximumNumberOfLines = 0;
    _why.hidden = YES;
    NSStackView *stack = [NSStackView stackViewWithViews:@[ask, _appPlate, MVPaneOwnWidth(_fresh), MVPaneNote(@"Any scheme: a web link, a universal link or App Link, or the app's own."), _answer, _why, _none]];
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeWidth;
    stack.spacing = 6;
    [stack setCustomSpacing:kBetween afterView:_answer];
    _recent = [MVList new];
    _recent.inColumn = YES;
    _recent.accessibilityLabel = MVWord(@"Recent links");
    _recent.hidden = YES;
    __weak MVLinkPane *weak = self;
    _recent.onSelect = ^(MVRow *row) {
      if (row) [weak fill:row.key app:nil];
    };
    // the list takes what room is left under the rest
    for (NSView *part in @[stack, _recent]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
      [part.leadingAnchor constraintEqualToAnchor:self.leadingAnchor].active = YES;
      [part.trailingAnchor constraintEqualToAnchor:self.trailingAnchor].active = YES;
    }
    [NSLayoutConstraint activateConstraints:@[
      [stack.topAnchor constraintEqualToAnchor:self.topAnchor],
      [_recent.topAnchor constraintEqualToAnchor:stack.bottomAnchor
                                        constant:kBetween],
      [_recent.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
    ]];
  }
  return self;
}

/// The recent links, the app in front, and the links the app named opens, asked again each time: the app may have changed.
- (void)ask {
  MVPaneSend(self, @{@"op": @"control", @"name": @"links", @"app": self.appNamed});
}

/// The apps the device named, the person's own first.
- (NSArray<NSDictionary *> *)knownApps {
  return [_own ?: @[] arrayByAddingObjectsFromArray:_listed ?: @[]];
}

/// The app the field names, by its id: where it shows an app's name, that app's; else what was typed, an id.
- (NSString *)appNamed {
  NSString *typed = [_app.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  for (NSDictionary *app in self.knownApps)
    if ([[app[@"name"] description] isEqual:typed]) return app[@"id"];
  return typed;
}

/// An app in the field by its name, where the device gives one: its id is not what a person knows it by.
- (void)showApp:(NSString *)app {
  NSString *name = app;
  for (NSDictionary *known in self.knownApps)
    if ([known[@"id"] isEqual:app] && [known[@"name"] isKindOfClass:NSString.class]) name = known[@"name"];
  _app.stringValue = name;
}

/// Another app named: the links it opens.
- (void)controlTextDidEndEditing:(NSNotification *)note {
  if (note.object == _app) [self ask];
}

- (void)controlTextDidChange:(NSNotification *)note {
  if (note.object == _field) [self enableOpen];
}

/// The link in the field, without what a paste brings at its ends.
- (NSString *)link {
  return [_field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
}

- (void)enableOpen {
  _open.enabled = self.link.length && !_answer.waiting;
}

/// All the device lists, as the Apps pane is told them: under the person's own in the chevron's menu.
- (void)showApps:(NSDictionary *)message {
  _listed = MVOfferedApps(message[@"apps"]);
  // the app in front, named by them where the person's own did not
  if (_suggested && [self.appNamed isEqual:_suggested]) [self showApp:_suggested];
}

/// The device's apps under the chevron, the one in front first: one picked is where the link opens, and its links are asked.
- (NSMenu *)appMenu {
  return MVAppsMenu(_suggested, _own, _listed, self.appNamed, self, @selector(appPicked:));
}

- (void)listApps:(NSButton *)sender {
  MVPopAppsMenu(self.appMenu, _appPlate);
}

- (void)appPicked:(NSMenuItem *)item {
  [self showApp:[item.representedObject description]];
  [self ask];
}

- (void)focus {
  [self.window makeFirstResponder:_field];
}

- (void)fill:(NSString *)url app:(nullable NSString *)app {
  _field.stringValue = url;
  [self enableOpen];
  if (app) [self showApp:app];
  [self focus];
}

/// One at a time: a second would race the first for what the pane says.
- (void)open:(id)sender {
  NSString *url = self.link;
  if (!url.length || _answer.waiting) return;
  [_answer sending:MVFormat(@"Opening %@", @[url])];
  [self enableOpen];
  MVPaneSend(self, @{@"op": @"control", @"name": @"openLink", @"url": url, @"app": self.appNamed, @"restart": @(_fresh.state == NSControlStateValueOn)});
}

- (void)show:(NSDictionary *)m {
  // the apps first, which name the one in front
  if ([m[@"apps"] isKindOfClass:NSArray.class]) _own = MVOfferedApps(m[@"apps"]);
  // the app in front, unless a person has put another
  if ([m[@"app"] isKindOfClass:NSString.class] && (!_app.stringValue.length || [self.appNamed isEqual:_suggested])) {
    _suggested = m[@"app"];
    [self showApp:_suggested];
  }
  if ([m[@"recent"] isKindOfClass:NSArray.class]) _recentLinks = m[@"recent"];
  if ([m[@"suggested"] isKindOfClass:NSArray.class]) _appLinks = m[@"suggested"];
  if (m[@"suggested"]) _linksWhy = [m[@"linksWhy"] isKindOfClass:NSString.class] ? m[@"linksWhy"] : nil;
  if (m[@"recent"] || m[@"suggested"]) [self list];
  [_answer show:m];
  [self enableOpen];
}

/// A link's kind, and an App Link's verification as Android names it, in words: a verified one opens in the app.
static NSString *linkDetail(NSDictionary *link) {
  // the op's word for each kind, `filter` for one an Android manifest's intent filter names, is no person's
  NSString *named = [link[@"kind"] description] ?: @"";
  NSString *kind = MVWord(@{@"scheme": @"The app's own scheme", @"domain": @"A web address the app claims", @"filter": @"Named in the app's manifest"}[named] ?: named);
  NSString *state = [link[@"state"] isKindOfClass:NSString.class] ? link[@"state"] : nil;
  if (!state) return kind;
  if ([@[@"verified", @"approved", @"migrated", @"restored", @"system_configured"] containsObject:state]) return MVWord(@"Verified: opens in the app");
  if ([state isEqual:@"none"]) return MVWord(@"Not verified yet: may open in the browser");
  // a failure has a word, or a number of 1024 and up
  if ([state isEqual:@"legacy_failure"] || state.integerValue >= 1024) return MVWord(@"Failed verification: opens in the browser");
  return MVWord([NSString stringWithFormat:@"Verification: %@", state]);
}

/// A row a click puts in the field: a filter's `*` stands for what a person writes there.
static MVRow *linkRow(NSString *url, NSString *detail, NSString *symbol) {
  MVRow *row = [MVRow new];
  row.title = url;
  row.detail = detail;
  row.symbol = symbol;
  row.key = [url hasSuffix:@"*"] ? [url substringToIndex:url.length - 1] : url;
  return row;
}

/// The links opened here, then those the app named opens, as `open_link` lists them.
- (void)list {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSString *link in _recentLinks)
    if ([link isKindOfClass:NSString.class]) [rows addObject:linkRow(link, [link componentsSeparatedByString:@":"].firstObject, @"link")];
  if (rows.count) [rows insertObject:[MVRow headerNamed:MVWord(@"Recent")] atIndex:0];
  NSUInteger before = rows.count;
  for (NSDictionary *link in _appLinks) {
    if (![link isKindOfClass:NSDictionary.class] || ![link[@"url"] isKindOfClass:NSString.class]) continue;
    [rows addObject:linkRow(link[@"url"], linkDetail(link), @"arrow.up.forward.app")];
  }
  // where the device cannot tell them, it says why, over where they would stand
  BOOL why = rows.count == before && _linksWhy.length;
  _why.stringValue = why ? MVWord(MVCapitalized(_linksWhy)) : @"";
  _why.hidden = !why;
  if (rows.count > before) [rows insertObject:[MVRow headerNamed:MVWord(@"This app's links")] atIndex:before];
  _recent.rows = rows;
  [_recent selectKey:nil];
  _recent.hidden = rows.count == 0;
  _none.hidden = !_recent.hidden;
}

- (NSArray<MVRow *> *)rows {
  return _recent.rows;
}

- (NSString *)why {
  return _why.hidden ? @"" : _why.stringValue;
}

@end
