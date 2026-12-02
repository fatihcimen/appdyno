// A device's controls as the system's own toolbar: window dragging, overflow and its glass come with it. Each item is a
// button of the table, in a group by what it is for, and the window's title and subtitle say which device and how it is.
#import "WindowParts.h"

// a title is as wide as its words, up to the room the bar leaves before the capsule at its widest; it has 150 points
// wherever that room is less, narrow enough that what the capsule says while a measure runs folds no control away
static const double kSymbolSize = 14, kButtonWide = 28, kTitleWidest = 150, kTitleNarrowest = 40, kTitleGap = 12;

/// The title's lines, which say when their window changed its size: the room the bar leaves them changes with it.
@interface MVTitleLines : NSStackView
@property(nonatomic, copy, nullable) void (^onRoom)(void);
@end

@implementation MVTitleLines {
  id _watch;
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
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self.onRoom) self.onRoom();
  });
}

- (void)dealloc {
  if (_watch) [NSNotificationCenter.defaultCenter removeObserver:_watch];
}
@end

@implementation MVToolbar {
  NSArray<NSArray<NSString *> *> *_groups;
  // its window's, which holds it: held strongly, the two kept each other and every device window ever shown
  __weak id _target;
  SEL _action;
  NSMutableDictionary<NSString *, NSButton *> *_buttons;
  NSMutableDictionary<NSString *, MVInk *> *_inks;
  NSTextField *_name, *_about;
  MVTitleLines *_lines;
  NSLayoutConstraint *_titleWide;
  id _watchWithin;
  NSToolbar *_made;
  /// What was painted on it since it was made, to be put back for a device that takes it over.
  NSMutableSet<NSString *> *_painted;
  /// What AppKit gives a button that shows only an image where none is set: a pixel of nothing.
  NSImage *_blank;
  BOOL _switchHidden;
}

- (instancetype)initWithGroups:(NSArray<NSArray<NSString *> *> *)groups target:(id)target action:(SEL)action {
  if ((self = [super init])) {
    _groups = groups;
    _target = target;
    _action = action;
    _buttons = [NSMutableDictionary dictionary];
    _inks = [NSMutableDictionary dictionary];
    _painted = [NSMutableSet set];
    _capsule = [MVCapsule new];
    _capsule.target = target;
    _capsule.action = action;
    _buttons[@"status"] = _capsule;
  }
  return self;
}

- (NSToolbar *)toolbar {
  if (_made) return _made;
  NSToolbar *bar = [[NSToolbar alloc] initWithIdentifier:@"device"];
  bar.delegate = self;
  bar.displayMode = NSToolbarDisplayModeIconOnly;
  bar.centeredItemIdentifiers = [NSSet setWithObject:@"status"];
  _made = bar;
  return bar;
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarDefaultItemIdentifiers:(NSToolbar *)toolbar {
  NSMutableArray *names = [NSMutableArray arrayWithObjects:NSToolbarSidebarTrackingSeparatorItemIdentifier, @"title", NSToolbarFlexibleSpaceItemIdentifier, nil];
  // with no device there is nothing to say, and an empty capsule is a pill of glass holding nothing
  if (_groups.count) [names addObjectsFromArray:@[@"status", NSToolbarFlexibleSpaceItemIdentifier]];
  for (NSUInteger i = 0; i < _groups.count; i++) [names addObject:[NSString stringWithFormat:@"group%lu", (unsigned long)i]];
  if (@available(macOS 14, *)) [names addObject:NSToolbarInspectorTrackingSeparatorItemIdentifier];
  [names addObjectsFromArray:@[NSToolbarFlexibleSpaceItemIdentifier, @"inspector"]];
  return names;
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarAllowedItemIdentifiers:(NSToolbar *)toolbar {
  // and the system's switch for a sidebar, which the hub puts at the bar's start where its sidebar gave way
  return [[self toolbarDefaultItemIdentifiers:toolbar] arrayByAddingObject:NSToolbarToggleSidebarItemIdentifier];
}

- (NSToolbarItem *)itemNamed:(NSString *)name {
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
  _inks[name] = ink;
  button.identifier = name;
  button.toolTip = MVControlTitle(name);
  button.accessibilityLabel = MVControlTitle(name);
  [button.widthAnchor constraintEqualToConstant:kButtonWide].active = YES;
  [button.heightAnchor constraintEqualToConstant:30].active = YES;
  _buttons[name] = button;
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:name];
  item.view = button;
  item.bordered = YES;
  item.label = MVControlTitle(name);
  item.toolTip = MVControlTitle(name);
  return item;
}

- (NSToolbarItem *)titleItem {
  // a device's name and what it is are its own
  _name = MVContentText(@"", MVStyleStrong);
  _about = MVContentText(@"", MVStyleSub);
  MVTitleLines *lines = [MVTitleLines stackViewWithViews:@[_name, _about]];
  _lines = lines;
  __weak MVToolbar *weak = self;
  lines.onRoom = ^{
    [weak fitTitle];
  };
  lines.orientation = NSUserInterfaceLayoutOrientationVertical;
  lines.alignment = NSLayoutAttributeLeading;
  lines.spacing = 0;
  // the bar measures it as it is made, with no name yet: of no width it is taken for a view without sizes, each run; and
  // labels that give way would be held to that least width, so the width is said, as wide as the words up to the widest
  _titleWide = [lines.widthAnchor constraintEqualToConstant:kTitleNarrowest];
  _titleWide.active = YES;
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:@"title"];
  item.view = lines;
  item.bordered = NO;
  item.visibilityPriority = NSToolbarItemVisibilityPriorityHigh;
  return item;
}

- (NSToolbarItem *)statusItem {
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:@"status"];
  item.view = _capsule;
  item.bordered = YES;
  item.visibilityPriority = NSToolbarItemVisibilityPriorityHigh;
  return item;
}

- (void)setName:(NSString *)name about:(nullable NSString *)about {
  _name.stringValue = name;
  _about.stringValue = about ?: @"";
  _about.hidden = !about.length;
  [self fitTitle];
  [_lines sayRoom];
}

/// As wide as its words, up to the room the bar leaves before the capsule's widest, which stands in the bar's middle.
- (void)fitTitle {
  CGFloat needs = ceil(MAX(_name.intrinsicContentSize.width, _about.hidden ? 0 : _about.intrinsicContentSize.width));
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
  _titleWide.constant = MIN(room, MAX(kTitleNarrowest, needs));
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
}

- (nullable MVTitleLines *)titleLines {
  return _lines;
}

- (void)dealloc {
  if (_watchWithin) [NSNotificationCenter.defaultCenter removeObserver:_watchWithin];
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

- (NSArray<NSArray<NSString *> *> *)groups {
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
  [self setName:@"" about:nil];
}

- (nullable NSToolbarItem *)toolbar:(NSToolbar *)toolbar itemForItemIdentifier:(NSToolbarItemIdentifier)name willBeInsertedIntoToolbar:(BOOL)flag {
  if ([name isEqual:@"title"]) return [self titleItem];
  if ([name isEqual:@"status"]) return [self statusItem];
  if ([name isEqual:@"inspector"]) {
    NSToolbarItem *item = [self itemNamed:name];
    if (_switchHidden && [item respondsToSelector:@selector(setHidden:)]) [item setValue:@YES forKey:@"hidden"];
    return item;
  }
  if (![name hasPrefix:@"group"]) return nil;
  NSArray<NSString *> *names = _groups[[name substringFromIndex:5].integerValue];
  NSMutableArray *items = [NSMutableArray array];
  for (NSString *control in names) [items addObject:[self itemNamed:control]];
  NSToolbarItemGroup *group = [[NSToolbarItemGroup alloc] initWithItemIdentifier:name];
  group.subitems = items;
  return group;
}

- (nullable NSButton *)buttonNamed:(NSString *)name {
  return _buttons[name];
}

@end
