// Settings' window, as a Mac's own: a toolbar of its panes, the window titled by the pane shown and as tall as it, the
// pane last shown shown again as it opens, ⌘, from any of the app's windows. A switch is at once: nothing slides.
#import "Choices.h"
#import "Defaults.h"
#import "Figma.h"
#import "Passes.h"
#import "Place.h"
#import "SettingsParts.h"
#import "WindowTitle.h"
#import "Words.h"

NSString *const MVSettingsGeneral = @"general", *const MVSettingsWindow = @"window", *const MVSettingsFigma = @"figma", *const MVSettingsMac = @"mac";
/// Settings' width, its margins, the column its controls stand in, and the room before a group and under a box's title.
static const double kWide = 540, kMargin = 20, kColumn = 340, kGroupRoom = 14, kBoxIndent = 20;
/// The pane shown last, kept by the window's own process.
static NSString *const kLastPane = @"settingsPane";
/// A box's tag: the note under it starts where its title does.
static const NSInteger kBoxTag = 0x626f78;

/// Each pane's name in the toolbar and the title, and its symbol.
static NSDictionary<NSString *, NSArray<NSString *> *> *panes(void) {
  return @{MVSettingsGeneral: @[@"General", @"gearshape"],
           MVSettingsWindow: @[@"Window", @"macwindow"],
           MVSettingsFigma: @[@"Figma", @"paintpalette"],
           MVSettingsMac: @[@"This Mac", @"desktopcomputer"]};
}

static NSArray<NSString *> *order(void) {
  NSArray<NSString *> *all = @[MVSettingsGeneral, MVSettingsWindow, MVSettingsFigma];
  return MVAppItems.shared.hasHub ? [all arrayByAddingObject:MVSettingsMac] : all;
}

NSTextField *MVSettingsName(NSString *english) {
  NSTextField *name = [NSTextField labelWithString:MVWord(english)];
  name.alignment = NSTextAlignmentRight;
  return name;
}

NSTextField *MVSettingsNote(NSString *english) {
  NSTextField *note = MVWrappedText(english, MVStyleNote);
  note.maximumNumberOfLines = 0;
  note.preferredMaxLayoutWidth = kColumn - kBoxIndent;
  [note.widthAnchor constraintEqualToConstant:kColumn - kBoxIndent].active = YES;
  return note;
}

NSButton *MVSettingsBox(NSString *english, NSString *identifier, id target, SEL action) {
  NSButton *box = MVCheckbox(MVWord(english), target, action);
  box.identifier = identifier;
  box.tag = kBoxTag;
  // the least a pointer is sure to land on, its row as tall
  [box.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  return box;
}

NSButton *MVSettingsButton(NSString *english, NSString *identifier, id target, SEL action) {
  // what buttonWithTitle: sets, but its frame: the page's rules lay it out, and it is not laid out alone first
  NSButton *button = [NSButton new];
  button.bezelStyle = NSBezelStylePush;
  button.lineBreakMode = NSLineBreakByTruncatingTail;
  button.title = MVWord(english);
  button.target = target;
  button.action = action;
  button.identifier = identifier;
  return button;
}

NSPopUpButton *MVSettingsPopUp(NSArray<NSString *> *english, NSString *identifier, id target, SEL action) {
  NSPopUpButton *popUp = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
  for (NSString *one in english) [popUp addItemWithTitle:MVWord(one)];
  popUp.target = target;
  popUp.action = action;
  popUp.identifier = identifier;
  return popUp;
}

void MVSettingsTick(NSButton *box, BOOL on) {
  box.state = on ? NSControlStateValueOn : NSControlStateValueOff;
}

NSView *MVSettingsPage(NSArray<NSArray *> *rows) {
  NSGridView *grid = [NSGridView gridViewWithNumberOfColumns:2 rows:0];
  grid.columnSpacing = 8;
  grid.rowSpacing = 6;
  grid.rowAlignment = NSGridRowAlignmentFirstBaseline;
  [grid columnAtIndex:0].xPlacement = NSGridCellPlacementTrailing;
  [grid columnAtIndex:1].width = kColumn;
  grid.translatesAutoresizingMaskIntoConstraints = NO;
  NSView *page = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, kWide, 100)];
  [page addSubview:grid];
  [NSLayoutConstraint activateConstraints:@[
    [grid.topAnchor constraintEqualToAnchor:page.topAnchor
                                   constant:kMargin],
    [grid.bottomAnchor constraintEqualToAnchor:page.bottomAnchor
                                      constant:-kMargin],
    [grid.centerXAnchor constraintEqualToAnchor:page.centerXAnchor],
    [page.widthAnchor constraintEqualToConstant:kWide],
  ]];
  MVSettingsAddRows(page, rows);
  return page;
}

/// A plate with a field to type in.
static BOOL holdsField(NSView *control) {
  NSTextField *field = (NSTextField *)control.subviews.firstObject;
  return [field isKindOfClass:NSTextField.class] && field.editable;
}

void MVSettingsAddRows(NSView *page, NSArray<NSArray *> *rows) {
  NSGridView *grid = page.subviews.firstObject;
  for (NSArray *row in rows) {
    NSView *control = row.lastObject;
    // a control that holds a value is heard by the name beside it, which VoiceOver reads on the control alone
    BOOL value = [control isKindOfClass:NSPopUpButton.class] || [control isKindOfClass:NSSwitch.class] || [control isKindOfClass:NSSlider.class] || ([control isKindOfClass:NSTextField.class] && ((NSTextField *)control).isEditable);
    if (value && [row.firstObject isKindOfClass:NSTextField.class] && !control.accessibilityLabel.length) control.accessibilityLabel = [((NSTextField *)row.firstObject).stringValue stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@": "]];
    NSView *before = grid.numberOfRows ? [grid cellAtColumnIndex:1 rowIndex:grid.numberOfRows - 1].contentView : nil;
    BOOL named = [row.firstObject isKindOfClass:NSView.class];
    NSGridRow *added = [grid addRowWithViews:@[named ? row.firstObject : NSGridCell.emptyContentView, control]];
    // a new group stands apart from the one before; a note under a box starts where the box's title does
    if (named && before) added.topPadding = kGroupRoom;
    // a box is taller than its words, and says the baseline they would have in one that is not: its name stood 2 points
    // over them. A field's plate says none
    if (named && (control.tag == kBoxTag || holdsField(control))) {
      NSView *name = row.firstObject;
      added.rowAlignment = NSGridRowAlignmentNone;
      NSGridCell *beside = [grid cellForView:name];
      beside.yPlacement = NSGridCellPlacementNone;
      beside.customPlacementConstraints = @[[name.centerYAnchor constraintEqualToAnchor:control.centerYAnchor]];
    }
    BOOL note = [control isKindOfClass:NSTextField.class] && !((NSTextField *)control).isEditable;
    if (note && before.tag == kBoxTag) {
      NSGridCell *under = [grid cellForView:control];
      under.xPlacement = NSGridCellPlacementNone;
      under.customPlacementConstraints = @[[control.leadingAnchor constraintEqualToAnchor:before.leadingAnchor constant:kBoxIndent]];
    }
  }
}

@interface MVSettings () <NSToolbarDelegate>
@property(nonatomic, readwrite) BOOL noticesOn;
@property(nonatomic, readwrite) BOOL otherAppsOn;
@property(nonatomic, readwrite) BOOL askFirstOn;
@end

BOOL MVSettingsHeard(NSDictionary *message) {
  if ([message[@"figma"] isKindOfClass:NSDictionary.class]) [MVFigma.shared heard:message[@"figma"]];
  else if ([message[@"notices"] isKindOfClass:NSNumber.class]) MVSettings.shared.noticesOn = [message[@"notices"] boolValue];
  else if ([message[@"otherApps"] isKindOfClass:NSNumber.class]) MVSettings.shared.otherAppsOn = [message[@"otherApps"] boolValue];
  else if ([message[@"askFirst"] isKindOfClass:NSNumber.class]) MVSettings.shared.askFirstOn = [message[@"askFirst"] boolValue];
  else return NO;
  return YES;
}

@implementation MVSettings {
  MVOffscreenWindow *_window;
  NSMutableDictionary<NSString *, id<MVSettingsPane>> *_made;
  NSString *_pane;
}

+ (instancetype)shared {
  static MVSettings *one;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    one = [MVSettings new];
  });
  return one;
}

- (instancetype)init {
  if ((self = [super init])) {
    // a hub started with them turned says so as it starts; any window asks its parent as Settings shows
    _noticesOn = ![NSProcessInfo.processInfo.arguments containsObject:@"--notices-off"];
    _otherAppsOn = ![NSProcessInfo.processInfo.arguments containsObject:@"--other-apps-off"];
    _askFirstOn = [NSProcessInfo.processInfo.arguments containsObject:@"--ask-first-on"];
    NSString *last = MVPlaceIsBehind() ? nil : [MVDefaults() stringForKey:kLastPane];
    _pane = last ?: MVSettingsGeneral;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(chosen:) name:MVChoicesChanged object:nil];
  }
  return self;
}

- (NSWindow *)window {
  return _window;
}

- (NSString *)pane {
  return _pane;
}

- (void)setNoticesOn:(BOOL)on {
  _noticesOn = on;
  [NSNotificationCenter.defaultCenter postNotificationName:MVChoicesChanged object:@"notices"];
}

- (void)setOtherAppsOn:(BOOL)on {
  _otherAppsOn = on;
  [NSNotificationCenter.defaultCenter postNotificationName:MVChoicesChanged object:@"otherApps"];
}

- (void)setAskFirstOn:(BOOL)on {
  _askFirstOn = on;
  [NSNotificationCenter.defaultCenter postNotificationName:MVChoicesChanged object:@"askFirst"];
}

- (void)show {
  if (!_window) [self make];
  // the pane kept may be one that only the hub's process has
  [self showPane:[order() containsObject:_pane] ? _pane : MVSettingsGeneral];
  // what the parent keeps is asked of it each time: a terminal may have changed it meanwhile
  MVEmit(@{@"op": @"hub", @"action": @"notices"});
  MVEmit(@{@"op": @"hub", @"action": @"otherApps"});
  MVEmit(@{@"op": @"hub", @"action": @"askFirst"});
  MVFigmaAsk(@"status", nil);
  MVPresent(_window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
  // Figma's pane made as Settings stands open, a part a pass, ahead of its first click: made at it, it held 42 to 44 ms
  MVInPasses([(MVFigmaSettings *)[self paneNamed:MVSettingsFigma] partsAhead]);
}

- (id<MVSettingsPane>)paneNamed:(NSString *)name {
  id<MVSettingsPane> pane = _made[name];
  if (pane) return pane;
  NSDictionary<NSString *, Class> *kinds = @{MVSettingsGeneral: MVGeneralSettings.class, MVSettingsWindow: MVWindowSettings.class, MVSettingsFigma: MVFigmaSettings.class, MVSettingsMac: MVMacSettings.class};
  pane = [kinds[name] new];
  _made[name] = pane;
  return pane;
}

/// A pane at once: the window as tall as it, its top where it stood, and titled by it.
- (void)showPane:(NSString *)name {
  if (![order() containsObject:name]) return;
  if (!_window) [self make];
  _pane = name;
  if (!MVPlaceIsBehind()) [MVDefaults() setObject:name forKey:kLastPane];
  id<MVSettingsPane> pane = [self paneNamed:name];
  [pane refresh];
  NSView *view = pane.view;
  _window.toolbar.selectedItemIdentifier = name;
  _window.title = MVWord(panes()[name][0]);
  if (_window.contentView != view) _window.contentView = view;
  [self fit];
}

- (void)heardRun:(NSDictionary *)run {
  [(MVMacSettings *)_made[MVSettingsMac] heard:run];
}

- (void)fit {
  NSRect was = _window.frame;
  NSRect frame = [_window frameRectForContentRect:NSMakeRect(0, 0, kWide, _window.contentView.fittingSize.height)];
  if (NSEqualSizes(frame.size, was.size)) return;
  frame.origin = NSMakePoint(NSMinX(was), NSMaxY(was) - NSHeight(frame));
  [_window setFrame:frame display:YES animate:NO];
}

- (void)paneClicked:(NSToolbarItem *)item {
  [self showPane:item.itemIdentifier];
}

/// A choice changed here or in another of the app's windows: the pane shown says how it stands now.
- (void)chosen:(NSNotification *)note {
  if (!_window) return;
  [_made[_pane] refresh];
  [self fit];
}

- (void)make {
  _made = [NSMutableDictionary dictionary];
  _window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, kWide, 160) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
  _window.identifier = @"appdynoSettings";
  _window.releasedWhenClosed = NO;
  _window.offscreen = MVPlaceIsBehind();
  // the page every other window of the app has, which is a little blue in dark. Its bar keeps the system's ground: over
  // the page's own the plate of the tab chosen is darker than what it stands on, and not seen
  _window.backgroundColor = MVPageColor();
  _window.toolbarStyle = NSWindowToolbarStylePreference;
  NSToolbar *bar = [[NSToolbar alloc] initWithIdentifier:@"appdynoSettings"];
  bar.delegate = self;
  bar.displayMode = NSToolbarDisplayModeIconAndLabel;
  bar.allowsUserCustomization = NO;
  _window.toolbar = bar;
  MVTitleInBar(_window);
  [_window center];
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarDefaultItemIdentifiers:(NSToolbar *)toolbar {
  return order();
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarAllowedItemIdentifiers:(NSToolbar *)toolbar {
  return order();
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarSelectableItemIdentifiers:(NSToolbar *)toolbar {
  return order();
}

- (NSToolbarItem *)toolbar:(NSToolbar *)toolbar itemForItemIdentifier:(NSToolbarItemIdentifier)name willBeInsertedIntoToolbar:(BOOL)flag {
  NSArray<NSString *> *pane = panes()[name];
  if (!pane) return nil;
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:name];
  item.label = MVWord(pane[0]);
  item.image = MVSystemSymbol(pane[1], item.label);
  item.target = self;
  item.action = @selector(paneClicked:);
  return item;
}

@end
