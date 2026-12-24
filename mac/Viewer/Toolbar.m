// A device's controls as the system's own toolbar: window dragging, overflow and its glass come with it. Each item is a
// button of the table, in a group by what it is for, or alone where a person put it, and the window's title and subtitle
// say which device and how it is.
#import "WindowParts.h"
#import "Words.h"

// a title is as wide as its words, up to the room the bar leaves before the capsule at its widest; it has 150 points
// wherever that room is less, narrow enough that what the capsule says while a measure runs folds no control away
static const double kSymbolSize = 14, kButtonWide = 28, kTitleWidest = 150, kTitleNarrowest = 40, kTitleGap = 12, kControlWide = 36, kBarGaps = 48;

// over a device in a window of its own narrower than `kNarrow`, where a bar's items no longer all fit: where the title
// starts, past the window's buttons; what the overflow's button, the Inspector's and Capture take; the room beside each
// item; and the least a longer name stands at beside the state
static const double kNarrow = 720, kTitleStarts = 101, kOverflowTakes = 48, kSwitchTakes = 52, kCaptureTakes = 108, kItemsApart = 8, kTitleKept = 96;

/// The groups, in the order they stand, each by what it is for: the name a person's own set keeps it by.
static NSArray<NSString *> *barGroups(void) {
  return @[@"pair", @"device", @"capture", @"view"];
}

/// What a group says in the palette a person customizes the bar from.
static NSString *groupLabel(NSString *group) {
  return MVWord(@{@"pair": @"Side by Side", @"device": @"Device Controls", @"capture": @"Capture", @"view": @"View Controls"}[group]);
}

/// A control standing alone, whose button says whether it may be pressed now as its window's menu item would.
@interface MVBarItem : NSToolbarItem
@property(nonatomic, copy) NSString *representedObject;
@end

@implementation MVBarItem
- (void)validate {
  NSButton *button = (NSButton *)self.view;
  id target = button.target;
  if ([target respondsToSelector:@selector(validateUserInterfaceItem:)]) button.enabled = [target validateUserInterfaceItem:self];
}
@end

/// The title's lines, which say when their window changed its size: the room the bar leaves them changes with it.
@interface MVTitleLines : NSStackView
@property(nonatomic, copy, nullable) void (^onRoom)(void);
@end

@implementation MVTitleLines {
  id _watch;
  BOOL _pending;
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  if (_watch) [NSNotificationCenter.defaultCenter removeObserver:_watch];
  _watch = nil;
  if (!self.window) return;
  __weak MVTitleLines *weak = self;
  _watch = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowDidResizeNotification
                                                           object:self.window
                                                            queue:NSOperationQueue.mainQueue
                                                       usingBlock:^(__unused NSNotification *note) {
                                                         [weak sayRoom];
                                                       }];
  [self sayRoom];
}

/// A turn later, as the bar has laid its items out by then.
- (void)sayRoom {
  // Both the window and the content beneath this title can resize in the same pass.
  if (_pending || !self.onRoom) return;
  _pending = YES;
  dispatch_async(dispatch_get_main_queue(), ^{
    self->_pending = NO;
    if (self.onRoom) self.onRoom();
  });
}

- (void)dealloc {
  if (_watch) [NSNotificationCenter.defaultCenter removeObserver:_watch];
}
@end

@implementation MVToolbar {
  NSMutableDictionary<NSString *, MVInk *> *_inks;
  NSTextField *_name, *_about;
  MVTitleLines *_lines;
  NSLayoutConstraint *_titleWide;
  id _watchWithin, _watchSplit;
  /// What was painted on it since it was made, to be put back for a device that takes it over.
  NSMutableSet<NSString *> *_painted;
  /// What AppKit gives a button that shows only an image where none is set: a pixel of nothing.
  NSImage *_blank;
  BOOL _switchHidden;
  /// What is recorded now, by the control that stops it.
  NSMutableSet<NSString *> *_records;
  /// The room over the device in a window of its own, and whether the Inspector stands open beside it.
  double _over;
  BOOL _beside;
}

- (instancetype)initWithGroups:(NSDictionary<NSString *, NSArray<NSString *> *> *)groups kind:(NSString *)kind target:(id)target action:(SEL)action {
  if ((self = [super init])) {
    _groups = groups;
    _kind = [kind copy];
    _singles = @[];
    _target = target;
    _action = action;
    _buttons = [NSMutableDictionary dictionary];
    _inks = [NSMutableDictionary dictionary];
    _painted = [NSMutableSet set];
    _records = [NSMutableSet set];
    _capsule = [MVCapsule new];
    _capsule.target = target;
    _capsule.action = action;
    _buttons[@"status"] = _capsule;
  }
  return self;
}

- (NSToolbar *)toolbar {
  if (_made) return _made;
  // a name of its own, never another's: bars of one name share what they show and whether they show, and a bar's
  // address, once it is gone, may come again
  static NSUInteger named;
  NSToolbar *bar = [[NSToolbar alloc] initWithIdentifier:[NSString stringWithFormat:@"%@.%lu", _kind, (unsigned long)++named]];
  bar.delegate = self;
  bar.displayMode = NSToolbarDisplayModeIconOnly;
  bar.centeredItemIdentifiers = [NSSet setWithObject:@"status"];
  bar.allowsUserCustomization = _groups.count > 0;
  if (@available(macOS 15, *)) bar.allowsDisplayModeCustomization = NO;
  _made = bar;
  [self keepWatch];
  return bar;
}

/// As the bar stands for a person who never changed it.
- (NSArray<NSToolbarItemIdentifier> *)defaults {
  NSMutableArray *names = [NSMutableArray arrayWithObjects:NSToolbarSidebarTrackingSeparatorItemIdentifier, @"title", NSToolbarFlexibleSpaceItemIdentifier, nil];
  // with no device there is nothing to say, and an empty capsule is a pill of glass holding nothing
  if (_groups.count) [names addObjectsFromArray:@[@"status", NSToolbarFlexibleSpaceItemIdentifier]];
  for (NSString *group in barGroups())
    if (_groups[group]) [names addObject:[@"group." stringByAppendingString:group]];
  // what acts on the device stands over it, and only the Inspector's switch over the Inspector
  if (@available(macOS 14, *)) [names addObject:NSToolbarInspectorTrackingSeparatorItemIdentifier];
  [names addObjectsFromArray:@[NSToolbarFlexibleSpaceItemIdentifier, @"inspector"]];
  return names;
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarDefaultItemIdentifiers:(NSToolbar *)toolbar {
  // the palette's default set is the bar's own; a bar made stands as a person left the bars of its window's kind
  return toolbar.customizationPaletteIsRunning ? [self defaults] : [self keptItems];
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarAllowedItemIdentifiers:(NSToolbar *)toolbar {
  NSMutableArray *names = [[self defaults] mutableCopy];
  [names addObjectsFromArray:@[NSToolbarSpaceItemIdentifier, NSToolbarFlexibleSpaceItemIdentifier]];
  [names addObjectsFromArray:_singles];
  // and the system's switch for a sidebar, which the hub puts at the bar's start where its sidebar gave way
  if ([_kind isEqual:@"hub"]) [names addObject:NSToolbarToggleSidebarItemIdentifier];
  return names;
}

- (NSSet<NSToolbarItemIdentifier> *)toolbarImmovableItemIdentifiers:(NSToolbar *)toolbar {
  return [NSSet setWithObject:@"title"];
}

/// A control's button; one for the bar is held by its name, one for the palette is a picture of it.
- (NSButton *)buttonNamed:(NSString *)name held:(BOOL)held {
  // not by `buttonWithImage:`, which sizes it by the system's cell first: its size is the constraints' below
  NSButton *button = [[MVBarButton alloc] initWithFrame:NSZeroRect];
  button.title = @"";
  button.imagePosition = NSImageOnly;
  if (!_blank) _blank = button.image;
  button.target = _target;
  button.action = _action;
  button.bezelStyle = NSBezelStyleToolbar;
  MVInk *ink = [[MVInk alloc] initWithSymbol:MVControlSymbol(name) color:MVInkColor() size:kSymbolSize];
  ink.translatesAutoresizingMaskIntoConstraints = NO;
  [button addSubview:ink];
  [NSLayoutConstraint activateConstraints:@[
    [ink.leadingAnchor constraintEqualToAnchor:button.leadingAnchor],
    [ink.trailingAnchor constraintEqualToAnchor:button.trailingAnchor],
    [ink.topAnchor constraintEqualToAnchor:button.topAnchor],
    [ink.bottomAnchor constraintEqualToAnchor:button.bottomAnchor],
  ]];
  button.identifier = name;
  button.toolTip = MVControlTitle(name);
  button.accessibilityLabel = MVControlTitle(name);
  [button.widthAnchor constraintEqualToConstant:kButtonWide].active = YES;
  [button.heightAnchor constraintEqualToConstant:30].active = YES;
  if (held) {
    _inks[name] = ink;
    _buttons[name] = button;
  }
  return button;
}

- (NSToolbarItem *)itemNamed:(NSString *)name held:(BOOL)held {
  BOOL alone = [_singles containsObject:name];
  NSToolbarItem *item = alone ? [[MVBarItem alloc] initWithItemIdentifier:name] : [[NSToolbarItem alloc] initWithItemIdentifier:name];
  if (alone) ((MVBarItem *)item).representedObject = name;
  item.view = [self buttonNamed:name held:held];
  item.bordered = YES;
  item.label = MVControlTitle(name);
  item.toolTip = MVControlTitle(name);
  return item;
}

- (NSToolbarItem *)titleItem:(BOOL)held {
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:@"title"];
  item.bordered = NO;
  item.visibilityPriority = NSToolbarItemVisibilityPriorityHigh;
  item.paletteLabel = MVWord(@"Device Name");
  // in the palette, what it stands for
  if (!held) {
    item.view = MVContentText(MVWord(@"Device Name"), MVStyleStrong);
    return item;
  }
  // a device's name and what it is are its own
  _name = MVContentText(@"", MVStyleStrong);
  _about = MVContentText(@"", MVStyleSub);
  MVTitleLines *lines = [MVTitleLines stackViewWithViews:@[_name, _about]];
  _lines = lines;
  __weak MVToolbar *weak = self;
  lines.onRoom = ^{
    [weak fitTitle];
    [weak fitCapsule];
  };
  lines.orientation = NSUserInterfaceLayoutOrientationVertical;
  lines.alignment = NSLayoutAttributeLeading;
  lines.spacing = 0;
  // the bar measures it as it is made, with no name yet: of no width it is taken for a view without sizes, each run; and
  // labels that give way would be held to that least width, so the width is said, as wide as the words up to the widest
  _titleWide = [lines.widthAnchor constraintEqualToConstant:kTitleNarrowest];
  _titleWide.active = YES;
  item.view = lines;
  return item;
}

- (NSToolbarItem *)statusItem:(BOOL)held {
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:@"status"];
  if (held) _buttons[@"status"] = _capsule;
  item.view = held ? _capsule : [MVCapsule new];
  item.bordered = YES;
  item.visibilityPriority = NSToolbarItemVisibilityPriorityHigh;
  item.paletteLabel = MVWord(@"Status");
  return item;
}

- (void)setName:(NSString *)name about:(nullable NSString *)about {
  _name.stringValue = name;
  _about.stringValue = about ?: @"";
  _about.hidden = !about.length;
  [self fitTitle];
  [_lines sayRoom];
}

- (void)fitOver:(double)wide beside:(BOOL)inspector {
  _over = wide;
  _beside = inspector;
  [self fitTitle];
}

- (double)nameNeeds {
  return ceil(MAX(_name.intrinsicContentSize.width, _about.hidden ? 0 : _about.intrinsicContentSize.width));
}

/// What the name and the state share on a narrow window's bar, with what stops a recording where the state leaves it room.
- (double)shared {
  double room = _over - kTitleStarts - kOverflowTakes - (_beside ? 0 : kSwitchTakes), left = room - kCaptureTakes;
  return !_beside && _records.count && _capsule.briefNeeds + kItemsApart <= left ? left : room;
}

/// Whether the name stays as long as the state does, or goes before it and before what stops a recording.
- (void)keepName:(BOOL)keeps {
  for (NSToolbarItem *item in _made.items)
    if ([item.itemIdentifier isEqual:@"title"]) item.visibilityPriority = keeps ? NSToolbarItemVisibilityPriorityHigh : NSToolbarItemVisibilityPriorityHigh - 2;
}

/// In a window made narrow the bar let go of the state, and an agent driving or a recording was a ring of colour alone;
/// beside an open Inspector it let go of the device's name, and two windows could not be told apart. Both stand whole, or
/// the name at its least, or the state brief; if not, the state has the room, and beside an Inspector the name.
- (void)fitNarrow {
  double whole = MIN(self.nameNeeds, kTitleWidest), kept = MIN(whole, kTitleKept), says = _capsule.needs, brief = _capsule.briefNeeds, room = self.shared - 2 * kItemsApart;
  double tries[][2] = {{whole, says}, {_capsule.calm ? whole : kept, _capsule.calm ? MVCapsuleLeast : says}, {whole, brief}, {kept, brief}};
  double name = kept, state = 0;
  for (size_t at = 0; at < sizeof tries / sizeof tries[0] && !state; at++) {
    if (tries[at][0] + tries[at][1] > room) continue;
    state = tries[at][1];
    name = MIN(whole, room - state);
  }
  BOOL both = state > 0 || _beside;
  _capsule.most = state ?: both ? room - name
                                : room + kItemsApart;
  [self keepName:both];
  if (_titleWide.constant != MAX(kTitleNarrowest, name)) _titleWide.constant = MAX(kTitleNarrowest, name);
}

/// As wide as its words, up to the room the bar leaves before the capsule's widest, which stands in the bar's middle.
- (void)fitTitle {
  if (_over && _over < kNarrow) return [self fitNarrow];
  if (_over) {
    _capsule.most = MVCapsuleWidest;
    [self keepName:YES];
  }
  CGFloat needs = self.nameNeeds;
  // A short name fits at every width. Measuring the other toolbar items can
  // force a second layout while AppKit is moving them into the overflow menu.
  if (needs <= kTitleWidest) {
    CGFloat width = MAX(kTitleNarrowest, needs);
    if (_titleWide.constant != width) _titleWide.constant = width;
    return;
  }
  CGFloat room = kTitleWidest;
  if (_lines.window && _capsule.window == _lines.window && !_capsule.isHiddenOrHasHiddenAncestor && NSWidth(_capsule.frame) > 0) {
    NSRect title = [_lines convertRect:_lines.bounds toView:nil], capsule = [_capsule convertRect:_capsule.bounds toView:nil];
    room = MAX(kTitleWidest, NSMidX(capsule) - MVCapsuleWidest / 2 - kTitleGap - NSMinX(title));
  } else if (_lines.window && self.within.window == _lines.window) {
    // with no capsule, up to the end of what it stands over, or its Inspector's switch where that comes first
    NSRect title = [_lines convertRect:_lines.bounds toView:nil];
    CGFloat end = NSMaxX([self.within convertRect:self.within.bounds toView:nil]);
    NSView *inspector = _buttons[@"inspector"];
    if (inspector.window && !inspector.isHiddenOrHasHiddenAncestor) end = MIN(end, NSMinX([inspector convertRect:inspector.bounds toView:nil]));
    room = MAX(kTitleWidest, end - kTitleGap - NSMinX(title));
  }
  CGFloat width = MIN(room, needs);
  if (_titleWide.constant != width) _titleWide.constant = width;
}

/// The capsule's room: what the device's column leaves beside its name and its controls. Those stand over the device
/// alone, so a narrow one has the capsule say less before a control goes into the overflow menu.
- (void)fitCapsule {
  NSView *over = self.within;
  if (!_groups.count || !_lines.window || over.window != _lines.window) return;
  double end = NSMaxX([over convertRect:over.safeAreaRect toView:nil]);
  // folded, the Inspector leaves its switch at the end of the same column
  NSView *inspector = _buttons[@"inspector"];
  if (inspector.window == over.window) end = MIN(end, NSMinX([inspector convertRect:inspector.bounds toView:nil]) - kTitleGap);
  double room = end - NSMaxX([_lines convertRect:_lines.bounds toView:nil]) - kBarGaps;
  for (NSToolbarItem *item in _made.items)
    if ([item isKindOfClass:NSToolbarItemGroup.class]) room -= ((NSToolbarItemGroup *)item).subitems.count * kControlWide;
    else if ([_singles containsObject:item.itemIdentifier]) room -= kControlWide;
  _capsule.spare = MAX(room, 0);
}

- (void)setWithin:(nullable NSView *)within {
  _within = within;
  if (_watchWithin) [NSNotificationCenter.defaultCenter removeObserver:_watchWithin];
  within.postsFrameChangedNotifications = YES;
  __weak MVToolbar *weak = self;
  // it narrows as the window does and as the Inspector opens beside it
  _watchWithin = [NSNotificationCenter.defaultCenter addObserverForName:NSViewFrameDidChangeNotification
                                                                 object:within
                                                                  queue:NSOperationQueue.mainQueue
                                                             usingBlock:^(__unused NSNotification *note) {
                                                               [[weak titleLines] sayRoom];
                                                             }];
  // and where it runs on under the Inspector, as the hub's room does, only the split's own word says so
  if (_watchSplit) [NSNotificationCenter.defaultCenter removeObserver:_watchSplit];
  _watchSplit = [NSNotificationCenter.defaultCenter addObserverForName:NSSplitViewDidResizeSubviewsNotification
                                                                object:nil
                                                                 queue:NSOperationQueue.mainQueue
                                                            usingBlock:^(NSNotification *note) {
                                                              MVToolbar *bar = weak;
                                                              if ([bar.within isDescendantOf:note.object]) [[bar titleLines] sayRoom];
                                                            }];
}

- (nullable MVTitleLines *)titleLines {
  return _lines;
}

- (void)dealloc {
  if (_watchWithin) [NSNotificationCenter.defaultCenter removeObserver:_watchWithin];
  if (_watchSplit) [NSNotificationCenter.defaultCenter removeObserver:_watchSplit];
  [self stopWatch];
}

/// A place has no use for the Inspector's switch. Before macOS 15 an item cannot hide, and it opens a pane that says so.
- (void)hideInspectorSwitch:(BOOL)hidden {
  _switchHidden = hidden;
  // the bar it stands on, which need not be the window's yet: a device's bar comes down a moment after its place is chosen
  for (NSToolbarItem *item in _made.items)
    if ([item.itemIdentifier isEqual:@"inspector"] && [item respondsToSelector:@selector(setHidden:)]) [item setValue:@(hidden) forKey:@"hidden"];
}

- (void)paint:(NSString *)name symbol:(NSString *)symbol color:(NSColor *)color {
  [_inks[name] paint:symbol color:color];
  [_painted addObject:name];
}

/// How long Capture stays on a bar with too little room: while it holds what stops a recording, longer than any but the
/// capsule, and the name where that keeps its place. In a narrow hub it makes room for the device controls and More together.
- (NSToolbarItemVisibilityPriority)capturePriority {
  if (_records.count) return NSToolbarItemVisibilityPriorityHigh - 1;
  return [_kind isEqual:@"hub"] ? NSToolbarItemVisibilityPriorityLow : NSToolbarItemVisibilityPriorityStandard;
}

- (void)setRecording:(NSString *)name symbol:(NSString *)symbol says:(NSString *)stop on:(BOOL)on {
  [self paint:name symbol:on ? symbol : MVControlSymbol(name) color:on ? MVRed() : MVInkColor()];
  NSString *title = on ? MVWord(stop) : MVControlTitle(name);
  _buttons[name].toolTip = title;
  _buttons[name].accessibilityLabel = title;
  if (on) [_records addObject:name];
  else [_records removeObject:name];
  for (NSToolbarItem *item in _made.items) {
    if (![item.itemIdentifier isEqual:@"group.capture"]) continue;
    item.visibilityPriority = self.capturePriority;
    // the overflow's menu says what the button does now, too
    for (NSToolbarItem *one in ((NSToolbarItemGroup *)item).subitems)
      if ([one.itemIdentifier isEqual:name]) one.label = title;
  }
  [self fitTitle];
}

- (NSDictionary<NSString *, NSArray<NSString *> *> *)groups {
  return _groups;
}

- (void)serve:(id)target {
  _target = target;
  for (NSString *name in _buttons) {
    NSButton *button = _buttons[name];
    button.target = target;
    if (button == _capsule) continue;
    // as a bar is made: a recording, a flow's or the pair's said here was the device's before
    button.enabled = YES;
    button.state = NSControlStateValueOff;
    button.image = _blank;
    button.contentTintColor = nil;
    button.toolTip = MVControlTitle(name);
    button.accessibilityLabel = MVControlTitle(name);
  }
  for (NSString *name in _painted) [_inks[name] paint:MVControlSymbol(name) color:MVInkColor()];
  [_painted removeAllObjects];
  for (NSString *name in _records.allObjects) [self setRecording:name symbol:MVControlSymbol(name) says:@"" on:NO];
  [self setName:@"" about:nil];
  [self standAsKept];
}

- (nullable NSToolbarItem *)toolbar:(NSToolbar *)toolbar itemForItemIdentifier:(NSToolbarItemIdentifier)name willBeInsertedIntoToolbar:(BOOL)flag {
  if ([name isEqual:@"title"]) return [self titleItem:flag];
  if ([name isEqual:@"status"]) return [self statusItem:flag];
  if ([name isEqual:@"inspector"]) {
    NSToolbarItem *item = [self itemNamed:name held:flag];
    if (_switchHidden && [item respondsToSelector:@selector(setHidden:)]) [item setValue:@YES forKey:@"hidden"];
    return item;
  }
  if ([_singles containsObject:name]) return [self itemNamed:name held:flag];
  NSArray<NSString *> *names = [name hasPrefix:@"group."] ? _groups[[name substringFromIndex:6]] : nil;
  if (!names) return nil;
  NSMutableArray *items = [NSMutableArray array];
  for (NSString *control in names) [items addObject:[self itemNamed:control held:flag]];
  NSToolbarItemGroup *group = [[NSToolbarItemGroup alloc] initWithItemIdentifier:name];
  group.subitems = items;
  if ([name isEqual:@"group.capture"]) group.visibilityPriority = self.capturePriority;
  group.label = groupLabel([name substringFromIndex:6]);
  group.paletteLabel = group.label;
  return group;
}

- (nullable NSButton *)buttonNamed:(NSString *)name {
  return _buttons[name];
}

- (BOOL)current {
  return _keptAt == MVBarsKept();
}

@end
