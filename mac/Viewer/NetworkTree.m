// A JSON body as a tree in the card of the Network pane, beside its text: a switch in the corner of the well, and in the
// text's place a row for each value, its key and what it holds, an object or a list opened and closed by its arrow.
// Words narrow the rows to those that hold them, the rows above them and what they hold, opened. A row's menu copies its
// value, or its path as an agent's `read` `path` takes it. The colours are the text's: a key and a string in the main
// ink, the marks and a hidden value quiet, a number, true, false and null the accent.
#import "Choices.h"
#import "NetworkCard.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// What the well's corner holds beside the tree's own words: its switch, the body's Body and Shape, and what the body is.
static const double kRowHigh = 17, kIndent = 14, kInset = 10, kCornerRoom = 232;

/// Whether a value holds every word, in its key or its text, in any case and with or without the marks on a letter.
static BOOL holds(MVJsonNode *node, NSArray<NSString *> *words) {
  NSString *all = MVFolded([NSString stringWithFormat:@"%@ %@", node.key, node.text]);
  for (NSString *word in words)
    if (word.length && ![all containsString:word]) return NO;
  return YES;
}

/// How many values under `node` hold the words; each that does is kept with what is above it and what it holds.
static NSUInteger seek(MVJsonNode *node, NSArray<NSString *> *words, NSMutableSet *kept, BOOL within) {
  BOOL hit = holds(node, words);
  NSUInteger found = hit;
  for (MVJsonNode *child in node.children) found += seek(child, words, kept, within || hit);
  if (found || within) [kept addObject:node];
  return found;
}

static NSUInteger counted(MVJsonNode *node) {
  NSUInteger all = 1;
  for (MVJsonNode *child in node.children) all += counted(child);
  return all;
}

@interface MVJsonTree () <NSOutlineViewDataSource, NSOutlineViewDelegate, NSSearchFieldDelegate, NSMenuDelegate, NSMenuItemValidation, MVTakesTextSize>
@end

NSArray<NSMenuItem *> *MVJsonTreeItems(id _Nullable target) {
  NSMutableArray<NSMenuItem *> *items = [NSMutableArray array];
  for (NSArray<NSString *> *one in @[@[@"copyValue", @"Copy Value"], @[@"copyPath", @"Copy Path"]]) {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(one[1]) action:NSSelectorFromString([one[0] stringByAppendingString:@":"]) keyEquivalent:@""];
    item.identifier = one[0];
    item.target = target;
    [items addObject:item];
  }
  return items;
}

@implementation MVJsonTree {
  MVSymbolButton *_switch;
  NSSearchField *_find;
  NSTextField *_counted;
  NSOutlineView *_outline;
  NSString *_json;
  MVJsonNode *_root;
  BOOL _read;
  /// While words narrow it: what each value shows of what it holds; nil, all of it.
  NSMapTable<MVJsonNode *, NSArray<MVJsonNode *> *> *_shown;
  NSUInteger _matches, _all;
  void (^_onSwitch)(void);
}

+ (instancetype)treeIn:(NSView *)well beside:(NSView *)corner onSwitch:(void (^)(void))onSwitch {
  MVJsonTree *tree = [MVJsonTree new];
  tree->_onSwitch = [onSwitch copy];
  tree->_switch = [MVSymbolButton buttonNamed:@"networkTree" symbol:@"list.bullet.indent" size:12 label:@"Show as Tree" target:tree action:@selector(switched:)];
  tree.hidden = tree->_switch.hidden = YES;
  tree.translatesAutoresizingMaskIntoConstraints = tree->_switch.translatesAutoresizingMaskIntoConstraints = NO;
  // under what the corner says, which stands over the tree's first line as it stands over the text's
  [well addSubview:tree positioned:NSWindowBelow relativeTo:corner];
  [well addSubview:tree->_switch];
  [NSLayoutConstraint activateConstraints:@[
    [tree.topAnchor constraintEqualToAnchor:well.topAnchor],
    [tree.bottomAnchor constraintEqualToAnchor:well.bottomAnchor],
    [tree.leadingAnchor constraintEqualToAnchor:well.leadingAnchor],
    [tree.trailingAnchor constraintEqualToAnchor:well.trailingAnchor],
    [tree->_switch.centerYAnchor constraintEqualToAnchor:corner.centerYAnchor],
    [tree->_switch.trailingAnchor constraintEqualToAnchor:corner.leadingAnchor
                                                 constant:-2],
  ]];
  return tree;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _words = @"";
    _find = [NSSearchField new];
    _find.identifier = @"networkTreeFind";
    _find.placeholderString = MVWord(@"Search JSON");
    _find.accessibilityLabel = _find.placeholderString;
    _find.controlSize = NSControlSizeSmall;
    _find.font = [NSFont systemFontOfSize:NSFont.smallSystemFontSize];
    _find.delegate = self;
    [_find setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _counted = MVText(@"", MVStyleSub);
    _counted.font = MVPaneDigits(11, NSFontWeightRegular);
    [_counted setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:@"value"];
    column.resizingMask = NSTableColumnAutoresizingMask;
    _outline = [NSOutlineView new];
    _outline.identifier = @"networkTreeRows";
    _outline.accessibilityLabel = MVWord(@"The body as a tree");
    [_outline addTableColumn:column];
    _outline.outlineTableColumn = column;
    _outline.headerView = nil;
    _outline.rowHeight = ceil(kRowHigh * MVPaneTextScale());
    _outline.indentationPerLevel = kIndent;
    _outline.backgroundColor = NSColor.clearColor;
    _outline.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _outline.style = NSTableViewStylePlain;
    _outline.dataSource = self;
    _outline.delegate = self;
    _outline.menu = [NSMenu new];
    _outline.menu.delegate = self;
    NSScrollView *scroll = [NSScrollView new];
    scroll.documentView = _outline;
    scroll.drawsBackground = NO;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    for (NSView *part in @[_find, _counted, scroll]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
    }
    [NSLayoutConstraint activateConstraints:@[
      [_find.topAnchor constraintEqualToAnchor:self.topAnchor
                                      constant:6],
      [_find.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                          constant:kInset],
      [_counted.centerYAnchor constraintEqualToAnchor:_find.centerYAnchor],
      [_counted.leadingAnchor constraintEqualToAnchor:_find.trailingAnchor
                                             constant:6],
      [_counted.trailingAnchor constraintLessThanOrEqualToAnchor:self.trailingAnchor
                                                        constant:-kCornerRoom],
      [_find.widthAnchor constraintGreaterThanOrEqualToConstant:80],
      [scroll.topAnchor constraintEqualToAnchor:_find.bottomAnchor
                                       constant:6],
      [scroll.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [scroll.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [scroll.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    ]];
    // as wide as it may be, up to what the corner holds
    NSLayoutConstraint *wide = [_counted.trailingAnchor constraintEqualToAnchor:self.trailingAnchor constant:-kCornerRoom];
    wide.priority = NSLayoutPriorityDefaultLow;
    wide.active = YES;
    MVTakeTextSizes(self);
  }
  return self;
}

/// Rows as tall as a line at the text size chosen, each drawn in it.
- (void)takeTextSize {
  _counted.font = MVPaneDigits(11, NSFontWeightRegular);
  _outline.rowHeight = ceil(kRowHigh * MVPaneTextScale());
  [_outline reloadData];
}

/// The body read into its tree only while the tree is asked for, and once for each body: read again every few seconds,
/// the same body keeps what a person opened, chose and scrolled to.
- (void)showJson:(NSString *)text {
  if (!(text == _json || [text isEqual:_json])) {
    _json = [text copy];
    _root = nil;
    _read = NO;
  }
  if (_on && _json && !_read) {
    _read = YES;
    _root = MVJsonParse(_json);
    _all = _root ? counted(_root) - 1 : 0;
    [self sift];
  }
  // a body that is not one whole JSON value has its text alone
  _switch.hidden = !_json || (_read && !_root);
  self.hidden = !self.showing;
  // shown, a text size chosen while it stood hidden is taken before it is drawn
  MVTakeTextSizesNow(self);
  [_switch paint:_on ? @"text.alignleft" : @"list.bullet.indent" color:MVInkColor()];
  _switch.toolTip = MVWord(_on ? @"Show as Text" : @"Show as Tree");
  _switch.accessibilityLabel = _switch.toolTip;
}

- (BOOL)showing {
  return _on && _root;
}

- (void)switched:(id)sender {
  _on = !_on;
  [self showJson:_json];
  if (_onSwitch) _onSwitch();
}

- (void)setWords:(NSString *)words {
  _words = [words copy];
  if (![_find.stringValue isEqual:_words]) _find.stringValue = _words;
  [self sift];
}

- (void)controlTextDidChange:(NSNotification *)note {
  self.words = _find.stringValue;
}

/// The rows the words leave, all of them opened; with none, every row, the first level opened.
- (void)sift {
  NSArray<NSString *> *words = [MVFolded(_words) componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  BOOL sought = [_words stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet].length > 0;
  _shown = nil;
  _matches = 0;
  if (sought && _root) {
    NSMutableSet *kept = [NSMutableSet set];
    for (MVJsonNode *child in _root.children) _matches += seek(child, words, kept, NO);
    _shown = [NSMapTable strongToStrongObjectsMapTable];
    [kept addObject:_root];
    for (MVJsonNode *node in kept) [_shown setObject:[node.children filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(MVJsonNode *child, __unused NSDictionary *bindings) {
                                                                      return [kept containsObject:child];
                                                                    }]]
                                              forKey:node];
  }
  _counted.stringValue = sought ? self.count : @"";
  [_outline reloadData];
  // what words opened closes again with them
  [_outline collapseItem:nil collapseChildren:YES];
  if (sought) [_outline expandItem:nil expandChildren:YES];
  else
    for (MVJsonNode *child in _root.children) [_outline expandItem:child];
}

- (NSString *)count {
  return MVFormat(@"%@ match", @[MVCount(_matches)]);
}

- (NSArray<MVJsonNode *> *)held:(nullable MVJsonNode *)node {
  MVJsonNode *at = node ?: _root;
  return (_shown ? [_shown objectForKey:at] : at.children) ?: @[];
}

- (NSArray<NSString *> *)rows {
  NSMutableArray<NSString *> *rows = [NSMutableArray array];
  for (NSInteger at = 0; at < _outline.numberOfRows; at++) {
    MVJsonNode *node = [_outline itemAtRow:at];
    [rows addObject:[NSString stringWithFormat:@"%@%@: %@", [@"" stringByPaddingToLength:2 * [_outline levelForRow:at] withString:@" " startingAtIndex:0], node.key, node.text]];
  }
  return rows;
}

- (NSInteger)outlineView:(NSOutlineView *)outline numberOfChildrenOfItem:(nullable id)item {
  return (NSInteger)[self held:item].count;
}

- (id)outlineView:(NSOutlineView *)outline child:(NSInteger)at ofItem:(nullable id)item {
  return [self held:item][(NSUInteger)at];
}

- (BOOL)outlineView:(NSOutlineView *)outline isItemExpandable:(id)item {
  return [self held:item].count > 0;
}

/// A row: its key, a list's place quiet, and what it holds in the ink of what it is.
- (id)outlineView:(NSOutlineView *)outline objectValueForTableColumn:(nullable NSTableColumn *)column byItem:(nullable id)item {
  MVJsonNode *node = item;
  NSFont *font = MVPaneMono(11, NSFontWeightRegular);
  MVJsonNode *parent = [outline parentForItem:item] ?: _root;
  BOOL listed = [parent.text hasPrefix:@"["];
  BOOL string = [node.text hasPrefix:@"\""], hidden = [node.text isEqual:@"\"•••\""];
  NSColor *ink = node.children || hidden ? MVQuietColor() : string ? MVInkColor()
                                                                   : MVAccent();
  NSMutableAttributedString *row = [[NSMutableAttributedString alloc] initWithString:node.key attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: listed ? MVQuietColor() : MVInkColor()}];
  [row appendAttributedString:[[NSAttributedString alloc] initWithString:@": " attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: MVQuietColor()}]];
  [row appendAttributedString:[[NSAttributedString alloc] initWithString:node.text attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: ink}]];
  return row;
}

- (void)outlineView:(NSOutlineView *)outline willDisplayCell:(NSCell *)cell forTableColumn:(nullable NSTableColumn *)column item:(id)item {
  cell.lineBreakMode = NSLineBreakByTruncatingTail;
}

- (BOOL)outlineView:(NSOutlineView *)outline shouldEditTableColumn:(nullable NSTableColumn *)column item:(id)item {
  return NO;
}

/// The menu of the row it opens on: its value, and its path where an agent's path can name it. The Network menu has both,
/// for the row chosen while the tree has the keyboard.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  [menu removeAllItems];
  MVJsonNode *node = _outline.clickedRow >= 0 ? [_outline itemAtRow:_outline.clickedRow] : nil;
  if (!node) return;
  for (NSMenuItem *item in MVJsonTreeItems(self))
    if (item.action != @selector(copyPath:) || node.path.length) [menu addItem:item];
}

/// The row a menu's item is for: the one its menu opened on, or in the menu bar the one chosen.
- (nullable MVJsonNode *)nodeOf:(NSMenuItem *)item {
  NSInteger row = item.menu == _outline.menu && _outline.clickedRow >= 0 ? _outline.clickedRow : _outline.selectedRow;
  return row >= 0 && row < _outline.numberOfRows ? [_outline itemAtRow:row] : nil;
}

- (void)copyValue:(NSMenuItem *)item {
  MVJsonNode *node = [self nodeOf:item];
  if (node) MVCopyText(node.value, MVPlaceBoard());
}

- (void)copyPath:(NSMenuItem *)item {
  MVJsonNode *node = [self nodeOf:item];
  if (node.path.length) MVCopyText(node.path, MVPlaceBoard());
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  MVJsonNode *node = [self nodeOf:item];
  return item.action == @selector(copyPath:) ? node.path.length > 0 : node != nil;
}

@end
