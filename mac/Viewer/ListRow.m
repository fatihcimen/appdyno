// A list's row and its cell: the ground a chosen row has, the ink of all that stands on it, the button that comes with the
// pointer, and a heading held at the list's top.
#import "List.h"
#import "Place.h"
#import "Words.h"

static const double kFloatAlpha = 0.9;
/// How far in from its sides the ground of a line's row stands: a list of lines goes from edge to edge.
static const double kLineInset = 4;

@implementation MVRowView
- (void)drawSelectionInRect:(NSRect)dirty {
  NSTableView *table = (NSTableView *)self.superview;
  MVDrawChosen(self, [table isKindOfClass:NSTableView.class] && table.style == NSTableViewStylePlain ? kLineInset : MVRowInset);
}

/// Its cells told how it stands, each only as that changes: a row is told many times that it is chosen.
- (void)weigh {
  BOOL keyed = self.selected && self.emphasized;
  for (NSView *view in self.subviews)
    if ([view isKindOfClass:MVRowCell.class] && !((MVRowCell *)view).line.header) {
      MVRowCell *cell = (MVRowCell *)view;
      NSFontWeight weight = self.selected ? NSFontWeightSemibold : NSFontWeightRegular;
      // a line's words are the pane's, at the text size chosen; any other row's are the system's
      NSFont *font = cell.line ? MVPaneFont(13, weight) : [NSFont systemFontOfSize:NSFont.systemFontSize weight:weight];
      if (cell.title && ![cell.title.font isEqual:font]) {
        cell.title.font = font;
        cell.needsLayout = YES;
      }
      if (cell.chosen == self.selected && cell.keyed == keyed) continue;
      // its own colours come back before they are changed
      cell.keyed = NO;
      [cell choose:self.selected];
      cell.keyed = keyed;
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

- (void)setEmphasized:(BOOL)emphasized {
  super.emphasized = emphasized;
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

/// All that says something under a view in one ink; `was` keeps the ink each word had. A symbol to press has the ink of the
/// look its cell wears.
static void paintOver(NSView *view, NSColor *ink, NSMapTable<NSTextField *, NSColor *> *was) {
  if ([view isKindOfClass:NSTextField.class]) {
    NSTextField *field = (NSTextField *)view;
    [was setObject:field.textColor forKey:field];
    field.textColor = ink;
  } else if ([view conformsToProtocol:@protocol(MVOver)]) {
    ((NSView<MVOver> *)view).over = ink;
  } else if (![view isKindOfClass:NSButton.class]) {
    for (NSView *part in view.subviews) paintOver(part, ink, was);
  }
}

@implementation MVRowCell {
  BOOL _over;
  NSTrackingArea *_hovering;
  NSMapTable<NSTextField *, NSColor *> *_inks;
}

/// White on the accent's ground, whatever each was: a mark's colour and the quiet ink fall under what a person can read
/// there. What has a look of its own, as a spinner, wears the dark one.
- (void)setKeyed:(BOOL)keyed {
  if (keyed == _keyed) return;
  _keyed = keyed;
  self.appearance = keyed ? [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua] : nil;
  if (keyed) _inks = [NSMapTable strongToStrongObjectsMapTable];
  for (NSView *part in self.subviews) paintOver(part, keyed ? NSColor.alternateSelectedControlTextColor : nil, _inks);
  if (keyed) return;
  for (NSTextField *field in _inks) field.textColor = [_inks objectForKey:field];
  _inks = nil;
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
