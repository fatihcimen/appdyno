// The head of a request's card: how it ended, on a line of its own and whole however long the server's reason, to be
// selected and copied; then its address, with what there is to do with it beside it in a pull-down, each deed by name
// and key as the menu bar and a row's menu have it.
#import "Choices.h"
#import "Network.h"
#import "NetworkCard.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// The words wrap at the card's width once it is laid out; till then at the least the window gives it, its inset taken.
static const double kWordsWide = 360;

@interface MVNetworkHead () <NSMenuItemValidation>
@end

@implementation MVNetworkHead {
  MVInk *_mark;
  NSTextField *_code, *_reason, *_address;
  NSPopUpButton *_actions;
}

/// Words that wrap, as many lines as they need or `most`, selectable, and narrowed before anything beside them is.
static NSTextField *wrapping(MVStyle style, NSInteger most, NSLineBreakMode cut) {
  NSTextField *field = MVContentText(@"", style);
  field.selectable = YES;
  field.lineBreakMode = cut;
  field.cell.wraps = YES;
  field.cell.truncatesLastVisibleLine = most > 0;
  field.maximumNumberOfLines = most;
  field.preferredMaxLayoutWidth = kWordsWide;
  [field setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  [field setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  return field;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _mark = [[MVInk alloc] initWithSymbol:@"circle" color:MVQuietColor() size:13];
    [_mark.widthAnchor constraintEqualToConstant:16].active = YES;
    _code = MVContentText(@"", MVStyleStrong);
    _code.font = [NSFont monospacedDigitSystemFontOfSize:13 weight:NSFontWeightSemibold];
    _code.selectable = YES;
    [_code setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    _reason = wrapping(MVStyleCallout, 0, NSLineBreakByWordWrapping);
    _reason.textColor = MVQuietColor();
    NSStackView *words = [NSStackView stackViewWithViews:@[_code, _reason]];
    words.spacing = 6;
    words.alignment = NSLayoutAttributeFirstBaseline;
    NSStackView *ended = [NSStackView stackViewWithViews:@[_mark, words]];
    ended.spacing = 6;
    ended.alignment = NSLayoutAttributeTop;
    // the mark as high as the status's line, and beside it however many lines the reason takes
    [_mark.heightAnchor constraintEqualToAnchor:_code.heightAnchor].active = YES;
    _address = wrapping(MVStyleSub, 3, NSLineBreakByTruncatingMiddle);
    _actions = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:YES];
    _actions.identifier = @"networkActions";
    _actions.controlSize = NSControlSizeSmall;
    _actions.font = [NSFont systemFontOfSize:NSFont.smallSystemFontSize];
    _actions.menu = MVNetworkDeedsMenu(@"", self, @selector(deedChosen:));
    [_actions.menu insertItemWithTitle:MVWord(@"Actions") action:NULL keyEquivalent:@"" atIndex:0];
    _actions.accessibilityLabel = MVWord(@"Actions");
    [_actions setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_actions setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *where = [NSStackView stackViewWithViews:@[_address, _actions]];
    where.spacing = 10;
    where.alignment = NSLayoutAttributeFirstBaseline;
    for (NSView *row in @[ended, where]) [self addArrangedSubview:row];
    self.orientation = NSUserInterfaceLayoutOrientationVertical;
    self.alignment = NSLayoutAttributeWidth;
    self.spacing = 8;
    [self setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  }
  return self;
}

/// The status and the address wrap at the width the card gives them, which the window gives it.
- (void)layout {
  [super layout];
  CGFloat address = NSWidth(_address.frame), reason = NSWidth(_reason.frame);
  if (address <= 0 || (fabs(_address.preferredMaxLayoutWidth - address) < 0.5 && fabs(_reason.preferredMaxLayoutWidth - reason) < 0.5)) return;
  _address.preferredMaxLayoutWidth = address;
  _reason.preferredMaxLayoutWidth = reason;
  [super layout];
}

/// Its Actions show the keys the menu bar takes, and take none: a pull-down is asked for a key before the menu bar is,
/// and took ⌘Return from the draft under it, which sent the request as it was.
- (BOOL)performKeyEquivalent:(NSEvent *)event {
  return NO;
}

- (void)deedChosen:(NSMenuItem *)item {
  if (self.onDeed) self.onDeed(item.identifier);
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return MVNetworkDeedValid(item, self.whyOff ? self.whyOff(item.identifier) : @"", _real);
}

/// While no capture runs, what reads or acts on one is off in Actions, and the pull-down says why under the pointer.
- (void)showLive:(BOOL)live why:(nullable NSString *)why {
  _actions.toolTip = live ? nil : why ?
                                      : MVWord(@"You can still search. Copying, mocking and saving require an active capture.");
}

- (void)showEntry:(NSDictionary *)entry {
  MVRow *row = MVNetworkRow(entry, 0);
  NSInteger status = [entry[@"status"] integerValue];
  [_mark paint:row.symbol ?: @"checkmark.circle" color:row.tint ?: MVQuietColor()];
  _code.stringValue = row.code ?: @"";
  _code.hidden = !row.code;
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  NSString *how = MVNetworkFigures(@{@"how": entry[@"how"] ?: @"", @"to": entry[@"to"] ?: @"", @"unset": entry[@"unset"] ?: @""});
  if (how.length) [says addObject:how];
  else if ([entry[@"inFlight"] boolValue]) [says addObject:MVNetworkFigures(entry)];
  else if ([entry[@"error"] length]) [says addObject:[entry[@"error"] description]];
  // the system calls 200 "no error", which reads as if one had been looked for
  else if (status > 0) [says addObject:status == 200 ? @"OK" : [NSHTTPURLResponse localizedStringForStatusCode:status].capitalizedString];
  if ([entry[@"graphqlErrors"] boolValue]) [says addObject:MVWord(@"GraphQL errors")];
  if (entry[@"ms"] && ![entry[@"inFlight"] boolValue] && [entry[@"ms"] doubleValue] > 0) [says addObject:MVNetworkTook([entry[@"ms"] doubleValue])];
  if ([entry[@"bytes"] doubleValue] > 0) [says addObject:MVNetworkSize([entry[@"bytes"] doubleValue])];
  if (entry[@"unasked"]) [says addObject:MVNetworkFigures(@{@"unasked": entry[@"unasked"]})];
  _reason.stringValue = [says componentsJoinedByString:@" · "];
  NSMutableAttributedString *address = [[NSMutableAttributedString alloc] initWithString:[[(entry[@"method"] ?: @"GET") description].uppercaseString stringByAppendingString:@"  "] attributes:@{NSFontAttributeName: MVPaneFont(11, NSFontWeightSemibold), NSForegroundColorAttributeName: MVNetworkMethodInk([entry[@"method"] description])}];
  [address appendAttributedString:[[NSAttributedString alloc] initWithString:[entry[@"url"] description] ?: @"" attributes:@{NSFontAttributeName: MVPaneMono(11, NSFontWeightRegular), NSForegroundColorAttributeName: MVInkColor()}]];
  _address.attributedStringValue = address;
  _address.toolTip = [NSString stringWithFormat:@"#%@ %@", entry[@"id"] ?: @"", entry[@"url"] ?: @""];
}

- (NSString *)said {
  return [@[_code.stringValue, _reason.stringValue, _address.stringValue] componentsJoinedByString:@" | "];
}

@end
