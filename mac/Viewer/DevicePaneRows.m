// Where the Device pane's rows stand: each heading on a card with its rows, as each comes in a pass of its own; the rows a
// filter keeps, ⌘F into it and Esc to clear it; and what the device has none of, folded under one line at the end with
// why, where it had no row at all.
#import "DevicePane.h"
#import "Place.h"
#import "Words.h"

static const double kHeadingGap = 18, kCardTall = 8, kCardSide = 12, kRowGap = 10, kWordsWide = 288;

/// A view, or a row's views, made as they are first wanted.
static NSView *viewOf(id part) {
  return [part isKindOfClass:NSView.class] ? part : [part view];
}

/// What a filter finds a row by: a condition's title, and the certificate's.
static NSString *titleOf(id part) {
  return [part isKindOfClass:MVConditionRow.class] ? ((MVConditionRow *)part).title : MVWord(@"Certificate");
}

/// A row of what the device has none of, which stands in the fold and not in its section.
static BOOL gone(id part) {
  return [part isKindOfClass:MVConditionRow.class] && [((MVConditionRow *)part).said[@"absent"] boolValue];
}

/// A heading and the card its rows stand on, under what went before: the heading nearer what it heads than that.
static void addSection(NSStackView *column, NSView *heading, NSView *card) {
  if (column.arrangedSubviews.count) [column setCustomSpacing:kHeadingGap afterView:column.arrangedSubviews.lastObject];
  [column addArrangedSubview:heading];
  [column addArrangedSubview:card];
  [column setCustomSpacing:6 afterView:heading];
}

@implementation MVDevicePane (Rows)

- (NSSearchField *)makeFilter {
  _filter = [NSSearchField new];
  _filter.identifier = @"deviceFilter";
  _filter.placeholderString = MVWord(@"Filter");
  _filter.accessibilityLabel = MVWord(@"Filter settings");
  _filter.target = self;
  _filter.action = @selector(filtered:);
  _none = MVPaneNote(@"");
  _none.hidden = YES;
  return _filter;
}

- (NSMutableArray<dispatch_block_t> *)laterFor:(NSArray<NSArray *> *)groups in:(NSStackView *)column {
  _arrived = [NSMutableSet set];
  NSMutableArray<NSDictionary *> *sections = [NSMutableArray array];
  NSMutableArray<dispatch_block_t> *later = [NSMutableArray array];
  __weak MVDevicePane *weak = self;
  for (NSArray *group in groups) {
    NSStackView *rows = MVPlaceColumn(@[], kRowGap);
    NSDictionary *section = @{@"heading": group.firstObject,
                              @"card": MVCardInset(rows, kCardTall, kCardSide),
                              @"rows": rows,
                              @"parts": [group subarrayWithRange:NSMakeRange(1, group.count - 1)]};
    [sections addObject:section];
    [later addObject:^{
      addSection(column, section[@"heading"], section[@"card"]);
      [weak place:section];
    }];
    for (id part in section[@"parts"])
      [later addObject:^{
        [weak arrived:part in:section];
      }];
  }
  _sections = sections;
  // what the device has none of, last: a line that opens to each, with why
  _foldOpen = [NSButton new];
  _foldOpen.bezelStyle = NSBezelStyleDisclosure;
  [_foldOpen setButtonType:NSButtonTypePushOnPushOff];
  _foldOpen.title = @"";
  _foldOpen.identifier = @"deviceFold";
  _foldOpen.target = self;
  _foldOpen.action = @selector(foldTurned:);
  // the least a pointer is sure to land on, its triangle in the middle of it
  [_foldOpen.widthAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  [_foldOpen.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  _foldTitle = MVText(@"", MVStyleHeading);
  NSStackView *head = [NSStackView stackViewWithViews:@[_foldOpen, _foldTitle]];
  head.spacing = 2;
  _foldHead = head;
  _foldLines = MVPlaceColumn(@[], kRowGap);
  _foldCard = MVCardInset(_foldLines, kCardTall, kCardSide);
  NSView *card = _foldCard;
  head.hidden = card.hidden = YES;
  [later addObject:^{
    addSection(column, head, card);
  }];
  return later;
}

- (void)arrived:(id)part in:(NSDictionary *)section {
  [_arrived addObject:part];
  [self place:section];
}

/// A section's rows that have come and that the filter keeps, in their order, the section hidden where it keeps none of
/// what the device has: a filter that names its heading keeps it whole.
- (void)place:(NSDictionary *)section {
  NSString *words = _filter.stringValue;
  NSTextField *heading = section[@"heading"];
  BOOL whole = !words.length || [heading.stringValue localizedStandardContainsString:words], any = NO;
  NSMutableArray<NSView *> *views = [NSMutableArray array];
  for (id part in section[@"parts"]) {
    BOOL kept = whole || [titleOf(part) localizedStandardContainsString:words], came = [_arrived containsObject:part];
    // a row of another platform's stands hidden, and holds up its section no more than one the device has none of
    any = any || (kept && !gone(part) && !(came && viewOf(part).hidden));
    if (kept && came) [views addObject:viewOf(part)];
  }
  NSStackView *rows = section[@"rows"];
  if (![rows.arrangedSubviews isEqualToArray:views]) {
    for (NSView *view in rows.arrangedSubviews)
      if (![views containsObject:view]) [rows removeView:view];
    [views enumerateObjectsUsingBlock:^(NSView *view, NSUInteger at, __unused BOOL *stop) {
      if (at < rows.arrangedSubviews.count && rows.arrangedSubviews[at] == view) return;
      // as wide as its card, as the column's own add makes it, so that each control stands at one left edge
      [rows insertArrangedSubview:view atIndex:at];
      [view.widthAnchor constraintEqualToAnchor:rows.widthAnchor].active = YES;
    }];
  }
  NSView *card = section[@"card"];
  heading.hidden = card.hidden = !any;
}

/// Every section and the fold again, as a filter or a read left them.
- (void)placeRows {
  BOOL any = NO;
  for (NSDictionary *section in _sections) {
    [self place:section];
    any = any || ![section[@"card"] isHidden];
  }
  [self fold];
  NSString *words = _filter.stringValue;
  _none.stringValue = words.length ? MVFormat(@"No setting matches “%@”", @[words]) : @"";
  _none.hidden = !words.length || any || !_foldHead.hidden;
}

/// What the device has none of, each by its title with why, under a line that counts them by the kind of device it is.
- (void)fold {
  NSString *words = _filter.stringValue;
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (MVConditionRow *row in _ordered)
    if (gone(row) && (!words.length || [row.title localizedStandardContainsString:words])) [lines addObjectsFromArray:@[row.title, MVSentence([row.said[@"why"] description] ?: @"")]];
  NSString *said = [lines componentsJoinedByString:@"\n"];
  if (![said isEqual:_foldSaid]) {
    _foldSaid = said;
    for (NSView *view in _foldLines.arrangedSubviews) [_foldLines removeView:view];
    for (NSUInteger at = 0; at + 1 < lines.count; at += 2) {
      // wrapped at the width it is given, as the pane's other notes are
      NSTextField *why = MVPaneNote(lines[at + 1]);
      MVWrapsAtItsWidth(why, kWordsWide);
      [_foldLines addArrangedSubview:MVPlaceColumn(@[MVText(lines[at], MVStyleBody), why], 2)];
    }
  }
  NSString *kind = _phone ? @"Not on this phone (%@)" : [_platform isEqual:@"android"] ? @"Not on this emulator (%@)"
                                                                                       : @"Not on this simulator (%@)";
  _foldTitle.stringValue = MVFormat(kind, @[@(lines.count / 2).stringValue]);
  _foldOpen.accessibilityLabel = _foldTitle.stringValue;
  _foldOpen.toolTip = MVWord(_foldOpen.state == NSControlStateValueOn ? @"Hides the settings this device does not have" : @"Shows the settings this device does not have, each with why");
  _foldHead.hidden = !lines.count;
  // what a filter finds stands open, as an outline's rows do
  _foldCard.hidden = !lines.count || (_foldOpen.state != NSControlStateValueOn && !words.length);
}

- (void)filtered:(id)sender {
  [self placeRows];
}

- (void)foldTurned:(id)sender {
  [self fold];
}

@end
