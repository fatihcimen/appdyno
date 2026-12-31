// A list of lines: rows of one line each, set in columns, under headings that stay in sight as the list scrolls. A
// mark, a status, a method, the row's words and what stands at its end; above the pane's own text size the words on a
// line of their own over the rest. A heading with how many rows it has and how many failed. Rows read again are drawn
// again only where they changed, and the row chosen keeps its place.
#import "Choices.h"
#import "List.h"
#import "Place.h"
#import "Words.h"

// the method's column holds the longest there is, CONNECT, in one of a width
static const double kLineMark = 17, kLineCode = 28, kLineMethod = 54, kLineWords = 110, kLineEnd = 12;
/// What a row of two lines has above its words: half of what a line has above and below its text.
static const double kLineTop = 6;
/// Where a column of a line starts at the text size chosen: past the mark, which keeps its size, each grows with its text.
static double from(double at) {
  return kLineCode + (at - kLineCode) * MVPaneTextScale();
}

static const double kFloatAlpha = 0.9, kChosenAlpha = 0.2, kChosenRound = 10, kChosenInset = 4;
static const double kSideAlpha = 0.1, kSideRound = 6, kSideInset = 10;

@implementation MVRowView
- (void)drawSelectionInRect:(NSRect)dirty {
  // in a sidebar the accent is its marks', and the row chosen is a neutral ground, as the Mac's own are
  NSTableView *table = (NSTableView *)self.superview;
  BOOL sidebar = [table isKindOfClass:NSTableView.class] && table.style == NSTableViewStyleSourceList;
  double round = sidebar ? kSideRound : kChosenRound;
  NSRect pill = NSInsetRect(self.bounds, sidebar ? kSideInset : kChosenInset, sidebar ? 0 : 1);
  NSBezierPath *shape = [NSBezierPath bezierPathWithRoundedRect:pill xRadius:round yRadius:round];
  [sidebar ? MVRule(kSideAlpha) : [MVAccent() colorWithAlphaComponent:kChosenAlpha] setFill];
  [shape fill];
  if (!MVWithoutColor()) return;
  [MVInkColor() setStroke];
  [shape stroke];
}

- (void)weigh {
  for (NSView *view in self.subviews)
    if ([view isKindOfClass:MVRowCell.class] && !((MVRowCell *)view).line.header) {
      MVRowCell *cell = (MVRowCell *)view;
      NSFontWeight weight = self.selected ? NSFontWeightSemibold : NSFontWeightRegular;
      // a line's words are the pane's, at the text size chosen; a sidebar's row is the system's
      NSFont *font = cell.line ? MVPaneFont(13, weight) : [NSFont systemFontOfSize:NSFont.systemFontSize weight:weight];
      if (cell.title && ![cell.title.font isEqual:font]) {
        cell.title.font = font;
        cell.needsLayout = YES;
      }
      [cell choose:self.selected];
    }
}

/// A heading held at the list's top as its rows pass under it stands on a ground of its own, so that they do not show through.
- (void)drawBackgroundInRect:(NSRect)dirty {
  if (!self.isGroupRowStyle || !self.isFloating) return;
  // held, and not merely the first heading of a list at rest: only then do rows pass under it
  NSTableView *table = (NSTableView *)self.superview;
  NSInteger row = [table isKindOfClass:NSTableView.class] ? [table rowForView:self] : -1;
  if (row < 0 || NSMinY(self.frame) <= NSMinY([table rectOfRow:row]) + 0.5) return;
  [[MVSurface() colorWithAlphaComponent:kFloatAlpha] setFill];
  NSRectFillUsingOperation(self.bounds, NSCompositingOperationSourceOver);
}

- (void)setSelected:(BOOL)selected {
  super.selected = selected;
  [self weigh];
}

- (void)didAddSubview:(NSView *)subview {
  [super didAddSubview:subview];
  // what a screen reader may do on the row is its cell's: a Start it has, whether or not the button stands
  if ([subview isKindOfClass:MVRowCell.class]) self.accessibilityCustomActions = subview.accessibilityCustomActions;
  [self weigh];
}
@end

/// Whether a person acts on a view in a row: a control that does something, a field to edit or select in, a picture to
/// drop on, or a view with its own tracking or menu. Words and a picture that only stand there are the row's.
static BOOL actedOn(NSView *view) {
  if (view.menu || view.trackingAreas.count) return YES;
  if ([view isKindOfClass:NSTextField.class]) return ((NSTextField *)view).isEditable || ((NSTextField *)view).isSelectable;
  if ([view isKindOfClass:NSImageView.class]) return ((NSImageView *)view).isEditable;
  return [view isKindOfClass:NSControl.class];
}

@implementation MVRowCell {
  BOOL _chosen, _over;
  NSTrackingArea *_hovering;
}

/// On the mark of a chosen row a colour falls under 3:1, and so does the quiet ink: all of it is the main ink there, and
/// the colour comes back as the row is left.
- (void)choose:(BOOL)chosen {
  _chosen = chosen;
  [self standPress];
  if (!_line || _line.header) return;
  if ([_mark isKindOfClass:MVInk.class]) [(MVInk *)_mark paint:_line.symbol color:chosen ? MVInkColor() : _line.tint ?
                                                                                                                     : MVQuietColor()];
  [_figures enumerateObjectsUsingBlock:^(NSTextField *figure, NSUInteger at, __unused BOOL *stop) {
    figure.textColor = chosen || (at == 0 && self->_line.strong) ? MVInkColor() : MVQuietColor();
  }];
}

/// A first click, in a window of an app not in front, chooses the row wherever it lands, as one on its words always did:
/// beside them, or on its icon, it only brought the app forward. What a person acts on in the row keeps its own click,
/// and what takes a first click itself, as the words, stays what the pointer finds, for its tooltip and VoiceOver.
- (BOOL)acceptsFirstMouse:(NSEvent *)event {
  return YES;
}

- (NSView *)hitTest:(NSPoint)point {
  NSView *hit = [super hitTest:point];
  return !hit || actedOn(hit) || [hit acceptsFirstMouse:nil] ? hit : self;
}

- (BOOL)accessibilityPerformPress {
  if (!_onPress) return NO;
  _onPress();
  return YES;
}

- (void)standPress {
  if (!_press || _pressStays) return;
  BOOL shown = _chosen || _over;
  if (_press.hidden == !shown) return;
  _press.hidden = !shown;
  _rest.hidden = shown;
  self.needsLayout = YES;
}

- (void)hover:(BOOL)over {
  _over = over;
  [self standPress];
}

- (void)updateTrackingAreas {
  [super updateTrackingAreas];
  if (!_press || _pressStays || _hovering) return;
  _hovering = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil];
  [self addTrackingArea:_hovering];
}

- (void)mouseEntered:(NSEvent *)event {
  [self hover:YES];
}

- (void)mouseExited:(NSEvent *)event {
  [self hover:NO];
}

@end

@implementation MVKeyTable

/// A row brought into view, by a key, a click or a message, is brought to where it stays: the rows above it whose
/// heights were guessed are measured first.
- (void)scrollRowToVisible:(NSInteger)row {
  if (row >= 0 && [self.delegate isKindOfClass:MVList.class]) [(MVList *)self.delegate measureGuessedTo:(NSUInteger)row];
  [super scrollRowToVisible:row];
}

- (void)keyDown:(NSEvent *)event {
  NSString *typed = event.charactersIgnoringModifiers;
  unichar c = typed.length ? [typed characterAtIndex:0] : 0;
  NSString *key = c == '\r' || c == ' ' || c == NSEnterCharacter ? @"open" : c == 0x1B                                        ? @"escape"
                                                                         : c == NSDeleteCharacter || c == NSDeleteFunctionKey ? @"delete"
                                                                                                                              : nil;
  if (key && _onKey && _onKey(key)) return;
  NSInteger was = self.selectedRow;
  _keying = YES;
  [super keyDown:event];
  _keying = NO;
  if (_onPast && was == self.selectedRow && (c == NSDownArrowFunctionKey || c == NSUpArrowFunctionKey)) _onPast(c == NSDownArrowFunctionKey);
}

- (BOOL)canBecomeKeyView {
  if (_joined && self.selectedRow < 0 && (_after || _joined.selectedRow >= 0)) return NO;
  return super.canBecomeKeyView;
}

- (void)chooseByKey:(NSInteger)row {
  _keying = YES;
  [self selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)row] byExtendingSelection:NO];
  _keying = NO;
  [self scrollRowToVisible:row];
}

- (void)cancelOperation:(id)sender {
  if (_onKey) _onKey(@"escape");
}

- (void)mouseDown:(NSEvent *)event {
  _chosenBefore = self.selectedRow;
  [super mouseDown:event];
}

/// Edit › Deselect All lets go of what a list chose; a sidebar's row is where a person is, and stays, the item dimmed.
- (BOOL)respondsToSelector:(SEL)selector {
  if (selector == @selector(deselectAll:) && (self.style == NSTableViewStyleSourceList || self.selectedRow < 0)) return NO;
  return [super respondsToSelector:selector];
}

@end

/// The red of a mark: the palette's own, lifted in the dark look, where that one falls under 3:1 on a card.
NSColor *MVMarkRed(void) {
  static NSColor *red;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    red = [NSColor colorWithName:nil
                 dynamicProvider:^NSColor *(NSAppearance *look) {
                   return MVIsDark(look) ? [NSColor colorWithSRGBRed:1 green:0x9C / 255.0 blue:0x92 / 255.0 alpha:1] : MVSolid(MVRed());
                 }];
  });
  return red;
}

/// Something under way: a part of a ring that turns about its middle, in the quiet ink of the look it stands in.
@interface MVWheel : NSView
@end

@implementation MVWheel {
  CAShapeLayer *_ring;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.wantsLayer = YES;
    _ring = [CAShapeLayer layer];
    _ring.fillColor = nil;
    _ring.lineWidth = 1.6;
    _ring.lineCap = kCALineCapRound;
    [self.layer addSublayer:_ring];
  }
  return self;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  _ring.strokeColor = MVQuietColor().CGColor;
}

- (void)layout {
  [super layout];
  _ring.frame = self.bounds;
  CGMutablePathRef arc = CGPathCreateMutable();
  CGPathAddArc(arc, NULL, NSMidX(self.bounds), NSMidY(self.bounds), MIN(NSWidth(self.bounds), NSHeight(self.bounds)) / 2 - 2, 0, 1.5 * M_PI, false);
  _ring.path = arc;
  CGPathRelease(arc);
  if ([_ring animationForKey:@"turn"] || !self.window) return;
  CABasicAnimation *turn = [CABasicAnimation animationWithKeyPath:@"transform.rotation.z"];
  turn.fromValue = @0;
  turn.toValue = @(-2 * M_PI);
  turn.duration = 0.9;
  turn.repeatCount = HUGE_VALF;
  [_ring addAnimation:turn forKey:@"turn"];
}

@end

/// All a row of one line shows: two that are alike here are drawn alike.
static NSString *shown(MVRow *row) {
  return [@[row.title ?: @"", row.code ?: @"", row.ends ?: @"", row.symbol ?: @"", row.detail ?: @"", @(row.count), @(row.failed), @(row.closed), @(row.spins)] componentsJoinedByString:@"\x1f"];
}

/// A figure of a row: in digits of one width, so that a column of them reads down.
static NSTextField *figure(NSString *_Nullable text, NSFontWeight weight, NSColor *color) {
  NSTextField *field = MVContentText(text ?: @"", MVStyleSub);
  field.font = MVPaneDigits(11, weight);
  field.textColor = color;
  return field;
}

/// Views of a cell on its middle line, each from where its column starts.
static void setOut(NSTableCellView *cell, NSArray<NSView *> *views, NSArray<NSNumber *> *from) {
  [views enumerateObjectsUsingBlock:^(NSView *view, NSUInteger at, __unused BOOL *stop) {
    view.translatesAutoresizingMaskIntoConstraints = NO;
    [cell addSubview:view];
    [view.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor].active = YES;
    if (from[at].doubleValue >= 0) [view.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor constant:from[at].doubleValue].active = YES;
  }];
}

/// A row's words on a line of their own, as wide as the row, over its status, method and end in their columns: at a text
/// size larger than the pane's own, one line left an address no room beside its figures ("/…2").
static void setOutTwo(NSTableCellView *cell, NSTextField *words, NSArray<NSTextField *> *figures) {
  NSTextField *code = figures[0], *method = figures[1], *ends = figures[2];
  for (NSView *view in @[words, code, method, ends]) {
    view.translatesAutoresizingMaskIntoConstraints = NO;
    [cell addSubview:view];
  }
  [NSLayoutConstraint activateConstraints:@[
    [words.topAnchor constraintEqualToAnchor:cell.topAnchor
                                    constant:kLineTop],
    [words.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                        constant:kLineCode],
    [words.trailingAnchor constraintLessThanOrEqualToAnchor:cell.trailingAnchor
                                                   constant:-kLineEnd],
    [code.topAnchor constraintEqualToAnchor:words.bottomAnchor],
    [code.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                       constant:kLineCode],
    [method.centerYAnchor constraintEqualToAnchor:code.centerYAnchor],
    [method.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                         constant:from(kLineMethod)],
    [ends.centerYAnchor constraintEqualToAnchor:code.centerYAnchor],
    [ends.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                        constant:-kLineEnd],
  ]];
}

/// A mark in a square of its own, its middle where every row's mark has it.
static void setMark(NSTableCellView *cell, NSView *mark, CGFloat side) {
  mark.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:mark];
  [NSLayoutConstraint activateConstraints:@[
    [mark.centerXAnchor constraintEqualToAnchor:cell.leadingAnchor
                                       constant:kLineMark],
    [mark.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    [mark.widthAnchor constraintEqualToConstant:side],
    [mark.heightAnchor constraintEqualToConstant:side],
  ]];
}

@implementation MVList (Lines)

/// A click on a heading opens or closes it; one on a row chooses it, as the table has done by now.
- (void)lineClicked:(id)sender {
  NSInteger at = _table.clickedRow;
  if (at >= 0 && (NSUInteger)at < _rows.count && _rows[at].header && self.onToggle) self.onToggle(_rows[at]);
}

/// The same rows again, as a list read every few seconds gives them: only those that changed are drawn again, so that
/// the row under a pointer, an open menu and a screen reader's place all stay. Other rows: the list whole, with the row
/// chosen still chosen and no word of its having been left, and a list that stood at its end still at its end.
- (void)setLines:(NSArray<MVRow *> *)rows {
  NSArray<MVRow *> *old = _rows;
  NSString *chosen = self.selected.key;
  // asked before the rows change: the table lays itself out to answer, by the rows it still has
  NSRect seen = _table.visibleRect;
  BOOL atEnd = old.count > 0 && NSMaxY(seen) >= NSMaxY(_table.bounds) - 2 && NSHeight(_table.bounds) > NSHeight(seen);
  _rows = [rows copy];
  if ([[old valueForKey:@"identity"] isEqual:[rows valueForKey:@"identity"]]) {
    NSIndexSet *changed = [rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, NSUInteger at, __unused BOOL *stop) {
      return ![shown(row) isEqual:shown(old[at])];
    }];
    if (changed.count) [_table reloadDataForRowIndexes:changed columnIndexes:[NSIndexSet indexSetWithIndex:0]];
    return;
  }
  _still = YES;
  [_table reloadData];
  [self selectKey:chosen];
  _still = NO;
  if (chosen && !self.selected && self.onSelect) self.onSelect(nil);
  if (atEnd && rows.count > old.count) [self scrollToEnd];
}

/// What a screen reader has of a row: its words whole, and what there is to do with it.
- (void)name:(MVRowCell *)cell as:(MVRow *)row {
  cell.accessibilityElement = YES;
  cell.accessibilityRole = NSAccessibilityStaticTextRole;
  cell.accessibilityLabel = row.says ?: row.title;
  cell.accessibilityChildren = @[];
  if (self.rowActions && !row.header) cell.accessibilityCustomActions = self.rowActions(row);
}

/// A heading of a list of lines: open or closed, its name, how many of its rows failed and how many it has.
- (NSView *)hostCell:(MVRow *)row {
  MVRowCell *cell = [MVRowCell new];
  cell.line = row;
  setMark(cell, [[MVInk alloc] initWithSymbol:row.closed ? @"chevron.right" : @"chevron.down" color:MVQuietColor() size:9], 14);
  NSMutableAttributedString *name = [[NSMutableAttributedString alloc] initWithString:row.line ?: row.title attributes:@{NSFontAttributeName: MVPaneFont(12, NSFontWeightSemibold), NSForegroundColorAttributeName: MVInkColor()}];
  if (row.ends.length) [name appendAttributedString:[[NSAttributedString alloc] initWithString:row.ends attributes:@{NSFontAttributeName: MVPaneDigits(12, NSFontWeightRegular), NSForegroundColorAttributeName: MVQuietColor()}]];
  NSTextField *host = MVContentText(@"", MVStyleHeading);
  host.attributedStringValue = name;
  host.lineBreakMode = NSLineBreakByTruncatingMiddle;
  [host setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSTextField *count = figure(MVCount(row.count), NSFontWeightRegular, MVQuietColor());
  NSTextField *failed = figure(MVCount(row.failed), NSFontWeightSemibold, MVInkColor());
  MVInk *mark = [[MVInk alloc] initWithSymbol:@"exclamationmark.triangle.fill" color:MVMarkRed() size:10];
  failed.hidden = mark.hidden = row.failed == 0;
  setOut(cell, @[host, mark, failed, count], @[@(kLineCode), @-1, @-1, @-1]);
  for (NSView *end in @[mark, failed, count]) [end setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [NSLayoutConstraint activateConstraints:@[
    [count.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                         constant:-kLineEnd],
    [failed.trailingAnchor constraintEqualToAnchor:count.leadingAnchor
                                          constant:-10],
    [mark.trailingAnchor constraintEqualToAnchor:failed.leadingAnchor
                                        constant:-3],
    [mark.widthAnchor constraintEqualToConstant:12],
    [mark.heightAnchor constraintEqualToConstant:12],
    [host.trailingAnchor constraintLessThanOrEqualToAnchor:mark.leadingAnchor
                                                  constant:-8],
  ]];
  [self name:cell as:row];
  cell.accessibilityRole = NSAccessibilityButtonRole;
  cell.accessibilityValue = MVWord(row.closed ? @"closed" : @"open");
  __weak MVList *weak = self;
  cell.onPress = ^{
    if (weak.onToggle) weak.onToggle(row);
  };
  return cell;
}

/// A row of one line: its mark, its status, its method, its words, and what stands at its end.
- (NSView *)lineCell:(MVRow *)row {
  MVRowCell *cell = [MVRowCell new];
  cell.line = row;
  cell.toolTip = row.help;
  if (row.spins && MVMoves()) {
    cell.mark = [MVWheel new];
  } else if (row.symbol) cell.mark = [[MVInk alloc] initWithSymbol:row.symbol color:row.tint ?: MVQuietColor() size:row.tint ? 13 : 12];
  if (cell.mark) setMark(cell, cell.mark, 14);
  NSTextField *code = figure(row.code, row.strong ? NSFontWeightSemibold : NSFontWeightRegular, row.strong ? MVInkColor() : MVQuietColor());
  NSTextField *method = MVContentText(@"", MVStyleSub);
  method.attributedStringValue = [[NSAttributedString alloc] initWithString:row.method.uppercaseString ?: @"" attributes:@{NSFontAttributeName: MVPaneFont(10, NSFontWeightSemibold), NSKernAttributeName: @0.2, NSForegroundColorAttributeName: MVQuietColor()}];
  method.allowsDefaultTighteningForTruncation = YES;
  method.maximumNumberOfLines = 1;
  method.lineBreakMode = NSLineBreakByClipping;
  NSTextField *words = MVContentText(row.line ?: row.title ?
                                                           : @"",
                                     MVStyleBody);
  words.font = MVPaneFont(13, NSFontWeightRegular);
  words.lineBreakMode = NSLineBreakByTruncatingMiddle;
  [words setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSTextField *ends = figure(row.ends, NSFontWeightRegular, MVQuietColor());
  [ends setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [ends setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  cell.title = words;
  cell.figures = @[code, method, ends];
  [method.widthAnchor constraintEqualToConstant:from(kLineWords) - from(kLineMethod) - 2].active = YES;
  if (MVPaneTextScale() > 1) setOutTwo(cell, words, cell.figures);
  else {
    setOut(cell, @[code, method, words, ends], @[@(kLineCode), @(from(kLineMethod)), @(row.method ? from(kLineWords) : kLineCode), @-1]);
    [NSLayoutConstraint activateConstraints:@[
      [ends.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                          constant:-kLineEnd],
      [words.trailingAnchor constraintLessThanOrEqualToAnchor:ends.leadingAnchor
                                                     constant:-8],
    ]];
  }
  [self name:cell as:row];
  return cell;
}

@end
