// A device's controls as the system's own toolbar: window dragging, overflow and its glass come with it. Each item is a
// button of the table, in a group by what it is for, or alone where a person put it, and the window's title and subtitle
// say which device and how it is.
#import "BarItem.h"
#import "WindowParts.h"
#import "Words.h"

static const double kSymbolSize = 14, kButtonWide = 28;

/// The groups, in the order they stand, each by what it is for: the name a person's own set keeps it by.
static NSArray<NSString *> *barGroups(void) {
  return @[@"pair", @"device", @"capture", @"view"];
}

/// What a group says in the palette a person customizes the bar from.
static NSString *groupLabel(NSString *group) {
  return MVWord(@{@"pair": @"Side by Side", @"device": @"Device Controls", @"capture": @"Capture", @"view": @"View Controls"}[group]);
}

/// A control standing alone, whose button says whether it may be pressed now as its window's menu item would.
@interface MVBarItem : MVHeardItem
@property(nonatomic, copy) NSString *representedObject;
@end

@implementation MVBarItem
- (void)validate {
  NSButton *button = (NSButton *)self.view;
  id target = button.target;
  if ([target respondsToSelector:@selector(validateUserInterfaceItem:)]) button.enabled = [target validateUserInterfaceItem:self];
}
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
  id _watchWithin, _watchSplit;
  /// What was painted on it since it was made, to be put back for a device that takes it over.
  NSMutableSet<NSString *> *_painted;
  /// What AppKit gives a button that shows only an image where none is set: a pixel of nothing.
  NSImage *_blank;
  BOOL _switchHidden;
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
  NSMutableArray *names = [NSMutableArray arrayWithObjects:@"title", NSToolbarFlexibleSpaceItemIdentifier, nil];
  // the line at the sidebar's edge is the hub's: in a device's own window, which has none, it stood alone beside the
  // window's buttons and held the device's name a hundred points from them
  if ([_kind isEqual:@"hub"]) [names insertObject:NSToolbarSidebarTrackingSeparatorItemIdentifier atIndex:0];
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
  NSToolbarItem *item = alone ? [[MVBarItem alloc] initWithItemIdentifier:name] : [[MVHeardItem alloc] initWithItemIdentifier:name];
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
  _titleWide = [lines.widthAnchor constraintEqualToConstant:MVTitleLeast];
  _titleWide.active = YES;
  item.view = lines;
  return item;
}

- (NSToolbarItem *)statusItem:(BOOL)held {
  NSToolbarItem *item = [[MVHeardItem alloc] initWithItemIdentifier:@"status"];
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
  NSToolbarItemGroup *group = [[MVHeardGroup alloc] initWithItemIdentifier:name];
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
