// The parts of the hub's places. Text is solid and never vibrant, as everywhere in the hub: this window is usually behind
// the one a person types in, and its words hold 4.5:1 there too.
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kPageWide = 660, kMargin = 24, kCardRound = 10, kCardInset = 12;
static const double kCopiedSeconds = 1.5, kPlateHigh = 24, kPlateInset = 8;
static NSString *gFrontApp, *gFrontAppId;

void MVNoteFrontApp(NSString *name, NSString *appId) {
  gFrontApp = name;
  gFrontAppId = appId;
}

NSString *_Nullable MVFrontApp(void) {
  return gFrontApp;
}

NSString *_Nullable MVFrontAppId(void) {
  return gFrontAppId;
}

@implementation MVPageView
- (BOOL)isFlipped {
  return YES;
}
@end

NSScrollView *MVPlacePage(NSView *column) {
  NSScrollView *scroll = [NSScrollView new];
  scroll.drawsBackground = NO;
  scroll.hasVerticalScroller = YES;
  scroll.autohidesScrollers = YES;
  MVPageView *page = [MVPageView new];
  page.translatesAutoresizingMaskIntoConstraints = NO;
  column.translatesAutoresizingMaskIntoConstraints = NO;
  [page addSubview:column];
  scroll.documentView = page;
  NSClipView *clip = scroll.contentView;
  NSLayoutConstraint *wide = [column.widthAnchor constraintEqualToConstant:kPageWide];
  wide.priority = NSLayoutPriorityDefaultHigh;
  // a page not yet given its width has none: a margin required there broke a constraint, and AppKit's log of it held
  // the main thread for a tenth of a second as a place came
  NSLayoutConstraint *margins = [column.widthAnchor constraintLessThanOrEqualToAnchor:page.widthAnchor constant:-2 * kMargin];
  margins.priority = NSLayoutPriorityRequired - 1;
  [NSLayoutConstraint activateConstraints:@[
    [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
    [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
    [page.trailingAnchor constraintEqualToAnchor:clip.trailingAnchor],
    wide,
    margins,
    [column.centerXAnchor constraintEqualToAnchor:page.centerXAnchor],
    [column.topAnchor constraintEqualToAnchor:page.topAnchor
                                     constant:kMargin],
    [column.bottomAnchor constraintEqualToAnchor:page.bottomAnchor
                                        constant:-kMargin],
  ]];
  return scroll;
}

NSTextField *MVParagraph(NSString *text, MVStyle style) {
  NSTextField *field = MVWrappedText(text, style);
  field.maximumNumberOfLines = 0;
  field.preferredMaxLayoutWidth = 0;
  [field setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  return field;
}

@interface MVColumn : NSStackView
/// What the column adds once it is first in a window, a view a pass.
@property(nonatomic, nullable) NSArray<dispatch_block_t> *later;
@end

@implementation MVColumn
- (void)addArrangedSubview:(NSView *)view {
  [super addArrangedSubview:view];
  [view.widthAnchor constraintEqualToAnchor:self.widthAnchor].active = YES;
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  if (!self.window || !_later) return;
  MVInPasses(_later);
  _later = nil;
}
@end

void MVPlaceLater(NSStackView *column, NSUInteger shown) {
  NSArray<NSView *> *parts = column.arrangedSubviews;
  NSMutableArray<dispatch_block_t> *later = [NSMutableArray array];
  for (NSUInteger at = shown; at < parts.count; at++) {
    NSView *part = parts[at];
    CGFloat gap = [column customSpacingAfterView:part];
    [part removeFromSuperview];
    [later addObject:^{
      [column addArrangedSubview:part];
      if (gap != NSStackViewSpacingUseDefault) [column setCustomSpacing:gap afterView:part];
    }];
  }
  ((MVColumn *)column).later = later;
}

NSStackView *MVPlaceColumn(NSArray<NSView *> *views, CGFloat spacing) {
  NSStackView *column = [MVColumn new];
  column.orientation = NSUserInterfaceLayoutOrientationVertical;
  column.alignment = NSLayoutAttributeLeading;
  column.spacing = spacing;
  for (NSView *view in views) [column addArrangedSubview:view];
  return column;
}

NSTextField *MVNoteText(NSString *text) {
  NSTextField *field = MVParagraph(@"", MVStyleNote);
  NSMutableAttributedString *all = [NSMutableAttributedString new];
  [[text componentsSeparatedByString:@"`"] enumerateObjectsUsingBlock:^(NSString *part, NSUInteger at, __unused BOOL *stop) {
    NSFont *font = at % 2 ? [NSFont monospacedSystemFontOfSize:field.font.pointSize weight:NSFontWeightRegular] : field.font;
    [all appendAttributedString:[[NSAttributedString alloc] initWithString:part attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: field.textColor}]];
  }];
  field.attributedStringValue = all;
  return field;
}

id MVMadeButton(Class kind, NSString *title, id _Nullable target, SEL _Nullable action) {
  NSButton *button = [[kind alloc] initWithFrame:NSZeroRect];
  button.title = title;
  button.target = target;
  button.action = action;
  [button setFrameSize:button.intrinsicContentSize];
  return button;
}

NSButton *MVCheckbox(NSString *title, id target, SEL action) {
  NSButton *box = [NSButton new];
  [box setButtonType:NSButtonTypeSwitch];
  // what checkboxWithTitle: sets, but its frame
  box.bezelStyle = NSBezelStyleRegularSquare;
  box.lineBreakMode = NSLineBreakByTruncatingTail;
  box.title = title;
  box.target = target;
  box.action = action;
  return box;
}

static MVAccentButton *buttonNamed(NSString *title, NSString *name, id target, SEL action) {
  MVAccentButton *button = MVMadeButton(MVAccentButton.class, MVWord(title), target, action);
  button.identifier = name;
  button.bordered = NO;
  [button setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [button setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  return button;
}

NSButton *MVPlaceButton(NSString *title, NSString *name, id target, SEL action) {
  MVAccentButton *button = buttonNamed(title, name, target, action);
  button.quiet = YES;
  return button;
}

NSButton *MVPlaceMain(NSString *title, NSString *name, id target, SEL action) {
  MVAccentButton *button = (MVAccentButton *)MVPlaceButton(title, name, target, action);
  button.hue = MVAccent();
  return button;
}

MVAccentButton *MVPlacePrimary(NSString *title, NSString *name, id target, SEL action) {
  return buttonNamed(title, name, target, action);
}

MVAccentButton *MVPlaceBegin(NSString *title, NSString *name, id target, SEL action) {
  MVAccentButton *button = MVPlacePrimary(title, name, target, action);
  button.begins = YES;
  return button;
}

@interface MVCardView : NSView
@end

@implementation MVCardView
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVGroupColor().CGColor;
  self.layer.borderColor = MVCardEdge().CGColor;
  // its ground is near the page's: a person who asked for more contrast has its edge drawn
  self.layer.borderWidth = MVStrongContrast() ? 1 : 0;
}
@end

NSView *MVCard(NSView *content, CGFloat tall) {
  return MVCardInset(content, tall, kCardInset);
}

NSView *MVInsetIn(NSView *holder, NSView *content, NSEdgeInsets by) {
  content.translatesAutoresizingMaskIntoConstraints = NO;
  [holder addSubview:content];
  [NSLayoutConstraint activateConstraints:@[
    [content.topAnchor constraintEqualToAnchor:holder.topAnchor
                                      constant:by.top],
    [content.bottomAnchor constraintEqualToAnchor:holder.bottomAnchor
                                         constant:-by.bottom],
    [content.leadingAnchor constraintEqualToAnchor:holder.leadingAnchor
                                          constant:by.left],
    [content.trailingAnchor constraintEqualToAnchor:holder.trailingAnchor
                                           constant:-by.right],
  ]];
  return holder;
}

NSView *MVCardInset(NSView *content, CGFloat tall, CGFloat wide) {
  NSView *card = [MVCardView new];
  card.wantsLayer = YES;
  card.layer.cornerRadius = kCardRound;
  card.layer.cornerCurve = kCACornerCurveContinuous;
  return MVInsetIn(card, content, NSEdgeInsetsMake(tall, wide, tall, wide));
}

@implementation MVNoteView
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVSurface().CGColor;
  self.layer.borderColor = MVCardEdge().CGColor;
}
@end

NSView *MVNote(NSView *content) {
  NSView *note = [MVNoteView new];
  note.wantsLayer = YES;
  note.layer.cornerRadius = kCardRound;
  note.layer.cornerCurve = kCACornerCurveContinuous;
  note.layer.borderWidth = 1;
  content.translatesAutoresizingMaskIntoConstraints = NO;
  [note addSubview:content];
  [NSLayoutConstraint activateConstraints:@[
    [content.topAnchor constraintEqualToAnchor:note.topAnchor
                                      constant:kCardInset],
    [content.bottomAnchor constraintEqualToAnchor:note.bottomAnchor
                                         constant:-kCardInset],
    [content.leadingAnchor constraintEqualToAnchor:note.leadingAnchor
                                          constant:kCardInset],
    [content.trailingAnchor constraintEqualToAnchor:note.trailingAnchor
                                           constant:-kCardInset],
  ]];
  return note;
}

NSView *MVIndented(NSView *view, CGFloat left) {
  NSView *holder = [NSView new];
  view.translatesAutoresizingMaskIntoConstraints = NO;
  [holder addSubview:view];
  [NSLayoutConstraint activateConstraints:@[
    [view.topAnchor constraintEqualToAnchor:holder.topAnchor],
    [view.bottomAnchor constraintEqualToAnchor:holder.bottomAnchor],
    [view.leadingAnchor constraintEqualToAnchor:holder.leadingAnchor
                                       constant:left],
    [view.trailingAnchor constraintEqualToAnchor:holder.trailingAnchor],
  ]];
  return holder;
}

NSView *MVPlaceRow(NSView *words, NSArray<NSView *> *ends) {
  NSView *row = [NSView new];
  NSStackView *end = [NSStackView stackViewWithViews:ends];
  end.spacing = 8;
  [end setHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  for (NSView *part in @[words, end]) {
    part.translatesAutoresizingMaskIntoConstraints = NO;
    [row addSubview:part];
  }
  [NSLayoutConstraint activateConstraints:@[
    [words.leadingAnchor constraintEqualToAnchor:row.leadingAnchor],
    // with nothing at its end the words have the row to themselves
    [words.trailingAnchor constraintEqualToAnchor:end.leadingAnchor
                                         constant:ends.count ? -kCardInset : 0],
    [end.trailingAnchor constraintEqualToAnchor:row.trailingAnchor],
    [words.centerYAnchor constraintEqualToAnchor:row.centerYAnchor],
    [end.centerYAnchor constraintEqualToAnchor:row.centerYAnchor],
    [words.topAnchor constraintGreaterThanOrEqualToAnchor:row.topAnchor],
    [words.bottomAnchor constraintLessThanOrEqualToAnchor:row.bottomAnchor],
    [end.topAnchor constraintGreaterThanOrEqualToAnchor:row.topAnchor],
    [end.bottomAnchor constraintLessThanOrEqualToAnchor:row.bottomAnchor],
  ]];
  NSLayoutConstraint *tight = [row.heightAnchor constraintEqualToConstant:0];
  tight.priority = NSLayoutPriorityDefaultLow;
  tight.active = YES;
  return row;
}

NSView *MVEditorPlate(NSScrollView *scroll) {
  scroll.drawsBackground = NO;
  scroll.borderType = NSNoBorder;
  return MVInsetIn(MVPlate(), scroll, NSEdgeInsetsMake(1, 1, 1, 1));
}

void MVFieldHint(NSTextField *field, NSString *words) {
  field.placeholderAttributedString = [[NSAttributedString alloc] initWithString:words attributes:@{NSForegroundColorAttributeName: MVQuietColor(), NSFontAttributeName: field.font}];
}

NSView *MVFieldPlate(NSTextField *field, NSView *_Nullable end) {
  field.bezeled = NO;
  field.bordered = NO;
  field.drawsBackground = NO;
  field.focusRingType = NSFocusRingTypeNone;
  field.textColor = MVInkColor();
  if (field.placeholderString) MVFieldHint(field, field.placeholderString);
  NSView *plate = MVPlate();
  field.translatesAutoresizingMaskIntoConstraints = NO;
  [plate addSubview:field];
  [NSLayoutConstraint activateConstraints:@[
    [plate.heightAnchor constraintEqualToConstant:kPlateHigh],
    [field.centerYAnchor constraintEqualToAnchor:plate.centerYAnchor],
    [field.leadingAnchor constraintEqualToAnchor:plate.leadingAnchor
                                        constant:kPlateInset],
  ]];
  if (!end) {
    [field.trailingAnchor constraintEqualToAnchor:plate.trailingAnchor constant:-kPlateInset].active = YES;
    return plate;
  }
  end.translatesAutoresizingMaskIntoConstraints = NO;
  [plate addSubview:end];
  [NSLayoutConstraint activateConstraints:@[
    [end.centerYAnchor constraintEqualToAnchor:plate.centerYAnchor],
    [end.trailingAnchor constraintEqualToAnchor:plate.trailingAnchor
                                       constant:-kPlateInset],
    [field.trailingAnchor constraintEqualToAnchor:end.leadingAnchor
                                         constant:-kPlateInset / 2],
  ]];
  return plate;
}

static void (^gAskTap)(NSDictionary *);

void MVTapAsks(void (^_Nullable tap)(NSDictionary *message)) {
  gAskTap = tap;
}

void MVAskClients(NSString *what, NSDictionary *more) {
  NSMutableDictionary *message = [@{@"op": @"hub", @"action": @"clients", @"do": what} mutableCopy];
  [message addEntriesFromDictionary:more];
  if (gAskTap) return gAskTap(message);
  MVEmit(message);
}

NSTextField *MVCodeText(NSString *text) {
  NSTextField *field = MVWrappedText(@"", MVStyleCallout);
  // a path, a command or what a program said: as it came, in no language of ours, however many lines it has
  MVHoldContent(field);
  field.stringValue = text;
  field.maximumNumberOfLines = 0;
  field.preferredMaxLayoutWidth = 0;
  field.font = [NSFont monospacedSystemFontOfSize:12 weight:NSFontWeightRegular];
  field.textColor = MVInkColor();
  field.selectable = YES;
  [field setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  return field;
}

static BOOL gBehind;
const double MVOffscreenAt = -30000;

void MVPlaceBehind(BOOL behind) {
  gBehind = behind;
}

BOOL MVPlaceIsBehind(void) {
  return gBehind;
}

static NSString *gOpened;

void MVOpenOutside(NSString *where) {
  gOpened = where;
  if (gBehind) return;
  [NSWorkspace.sharedWorkspace openURL:[where hasPrefix:@"/"] ? [NSURL fileURLWithPath:where] : [NSURL URLWithString:where]];
}

NSString *_Nullable MVLastOpened(void) {
  return gOpened;
}

/** A board to each viewer kept behind, as viewers side by side read each other's, and it goes with it: a named board outlives its writer until logout. */
NSPasteboard *MVPlaceBoard(void) {
  if (!gBehind) return NSPasteboard.generalPasteboard;
  static NSPasteboard *board;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    board = [NSPasteboard pasteboardWithName:[NSString stringWithFormat:@"dev.appdyno.behind.%d", NSProcessInfo.processInfo.processIdentifier]];
    atexit_b(^{ [board releaseGlobally]; });
  });
  return board;
}

void MVSayCopied(NSButton *button) {
  NSString *before = button.title;
  if ([before isEqual:MVWord(@"Copied")]) return;
  button.title = MVWord(@"Copied");
  MVAnnounce(@"Copied");
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kCopiedSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    button.title = before;
  });
}

NSString *MVSaid(NSDictionary *said) {
  return (MVTurkish() ? said[@"tr"] : said[@"en"]) ?: @"";
}
