// The Performance pane's rows: a measure's, the whole width of the pane, and a result's as its list shows it, with when it
// was measured said as it draws.
#import "List.h"
#import "Place.h"
#import "Readings.h"
#import "Words.h"

static const double kRowHeight = 36, kRowInset = 10, kMark = 15, kMarkWide = 20;

NSButton *MVPerfRowButton(NSString *name, id target) {
  // its size is its row's: `buttonWithTitle:` would size it by the system's cell first
  NSButton *button = [[MVBarButton alloc] initWithFrame:NSZeroRect];
  button.title = @"";
  button.target = target;
  button.action = @selector(control:);
  button.identifier = name;
  button.accessibilityLabel = MVControlTitle(name);
  button.bordered = NO;
  NSView *mark = [[MVInk alloc] initWithSymbol:MVControlSymbol(name) color:MVAccent() size:kMark];
  NSTextField *words = MVText(MVControlTitle(name), MVStyleBody);
  NSStackView *row = [NSStackView stackViewWithViews:@[mark, words]];
  row.spacing = 8;
  row.translatesAutoresizingMaskIntoConstraints = NO;
  [button addSubview:row];
  [NSLayoutConstraint activateConstraints:@[
    [button.heightAnchor constraintEqualToConstant:kRowHeight],
    [mark.widthAnchor constraintEqualToConstant:kMarkWide],
    [row.leadingAnchor constraintEqualToAnchor:button.leadingAnchor
                                      constant:kRowInset],
    [row.centerYAnchor constraintEqualToAnchor:button.centerYAnchor],
  ]];
  return button;
}

NSView *MVPerfGrouped(NSArray<NSView *> *rows) {
  NSMutableArray<NSView *> *lines = [NSMutableArray array];
  for (NSView *row in rows) {
    if (lines.count) [lines addObject:MVSeparator()];
    [lines addObject:row];
  }
  return MVCardInset(MVPlaceColumn(lines, 0), 2, 0);
}

/// How long ago, as a person says it, of a time in ms since 1970: said as the row draws, so that it moves on.
static NSString *agoOf(double at) {
  double gone = NSDate.date.timeIntervalSince1970 * 1000 - at;
  NSString *const ones[] = {@"1 second ago", @"1 minute ago", @"1 hour ago", @"1 day ago"};
  NSString *const manies[] = {@"%@ seconds ago", @"%@ minutes ago", @"%@ hours ago", @"%@ days ago"};
  const double units[] = {1e3, 60e3, 3600e3, 86400e3};
  int unit = 0;
  while (unit < 3 && gone >= units[unit + 1]) unit++;
  long n = MAX(1, lround(gone / units[unit]));
  return n == 1 ? MVWord(ones[unit]) : MVFormat(manies[unit], @[@(n).stringValue]);
}

MVRow *MVResultRow(NSDictionary *result) {
  MVRow *row = [MVRow new];
  // that it ran is no verdict: only what its tool found in it, or that it did not run, gets a mark of its own. A journey
  // the gate judged has one of three: slower, fine, or could not decide; a kept run judged by the ones before it, slower,
  // faster, or could not decide
  NSString *verdict = result[@"verdict"];
  BOOL plain = [result[@"ok"] boolValue] && ![result[@"flagged"] boolValue], regression = [verdict isEqual:@"regression"];
  BOOL undecided = [verdict isEqual:@"inconclusive"], fine = plain && [verdict isEqual:@"pass"], better = plain && [verdict isEqual:@"improvement"];
  // its name and its value said in the Mac's language, each on its own: joined first, the two had no row
  NSString *title = MVWord(result[@"title"] ?: @"");
  row.title = [result[@"value"] length] ? [NSString stringWithFormat:@"%@  %@", title, MVSentence(result[@"value"])] : title;
  // a refusal names the app in front as it is, and whole: a launcher's id was cut in its middle. What was measured says
  // the hub's own words, its runs and what stands behind the number, joined: no name is in it
  NSString *detail = result[@"detail"] ?: @"";
  detail = [result[@"ok"] boolValue] ? MVWord(detail) : MVSentence(detail);
  // a kept run's when, said as it draws
  if ([result[@"at"] isKindOfClass:NSNumber.class]) {
    NSString *when = agoOf([result[@"at"] doubleValue]);
    detail = detail.length ? [NSString stringWithFormat:@"%@ · %@", detail, when] : when;
  }
  row.detail = detail;
  // read whole: a cut would leave a refusal's reason unread, or how many samples a number is of and what stood behind it
  row.wraps = YES;
  // what to keep in mind of the number, in the Mac's language: a kept run's line keeps the measure's caution
  row.help = [result[@"why"] isKindOfClass:NSString.class] ? MVFindingWords(result[@"why"]) : nil;
  row.symbol = regression ? @"arrow.up.circle.fill" : undecided ? @"questionmark.circle.fill"
                                                  : better      ? @"arrow.down.circle.fill"
                                                  : fine        ? @"checkmark.circle.fill"
                                                  : plain       ? @"chart.bar"
                                                                : @"exclamationmark.triangle.fill";
  row.tint = regression ? MVRed() : undecided    ? MVOrange()
                                : better || fine ? MVGreen()
                                : plain          ? MVHue(0)
                                                 : MVOrange();
  return row;
}

double MVMeasuredAt(NSDictionary *result) {
  id at = result[@"at"] ?: result[@"came"];
  return [at isKindOfClass:NSNumber.class] ? [at doubleValue] : 0;
}
