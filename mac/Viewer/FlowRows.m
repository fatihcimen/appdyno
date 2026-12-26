// The Flow pane's rows: a step in a person's words, its symbol by what it does, and its outcome in a replay, else why to
// look at it, else its number and when it was recorded.
#import "FlowPane.h"
#import "List.h"
#import "Place.h"
#import "Words.h"

/// A step's symbol, by the first word of what it does: a touch, typing, a check, a wait, a gesture.
static NSString *symbolOf(NSString *says) {
  NSString *first = [says componentsSeparatedByString:@" "].firstObject ?: @"";
  NSDictionary *symbols = @{@"Tap": @"hand.tap", @"Double-tap": @"hand.tap", @"Touch": @"hand.point.up", @"Type": @"keyboard", @"Press": @"keyboard", @"Open": @"arrow.up.forward.app", @"Close": @"xmark.app", @"Swipe": @"hand.draw", @"Scroll": @"hand.draw", @"Drag": @"hand.draw", @"Check": @"checkmark.seal", @"Wait": @"clock", @"Hide": @"keyboard.chevron.compact.down"};
  return symbols[first] ?: @"circle.dashed";
}

NSString *MVFlowSeconds(id ms) {
  return MVDecimal([ms doubleValue] / 1000);
}

MVRow *MVFlowRow(NSDictionary *step, NSUInteger i, BOOL replaying) {
  MVRow *row = [MVRow new];
  NSArray *says = [step[@"says"] isKindOfClass:NSArray.class] ? step[@"says"] : @[];
  row.title = MVStepWords(says);
  NSString *ran = [step[@"ran"] description], *note = [step[@"note"] description];
  NSString *number = MVFormat(@"Step %@", @[@(i + 1).stringValue]);
  row.symbol = symbolOf([says.firstObject description] ?: @"");
  // a check stands apart from the touches around it
  row.tint = [row.symbol isEqual:@"checkmark.seal"] ? MVAccent() : MVQuietColor();
  // how a replay finds what it acts on, in a person's words
  NSArray *by = [step[@"by"] isKindOfClass:NSArray.class] ? step[@"by"] : @[];
  NSString *found = MVStepWords(by);
  if (replaying) {
    NSDictionary *said = @{@"running": @"Running", @"skipped": @"Not run on this platform"};
    row.detail = MVWord(said[ran] ?: @"Not run");
    if ([ran isEqual:@"passed"]) row.detail = MVFormat(@"Passed in %@ s", @[MVFlowSeconds(step[@"ms"])]);
    if ([ran isEqual:@"failed"]) row.detail = MVFormat(@"Failed after %@ s", @[MVFlowSeconds(step[@"ms"])]);
    NSDictionary *marks = @{@"passed": @[@"checkmark.circle.fill", MVGreen()],
                            @"failed": @[@"xmark.circle.fill", MVRed()],
                            @"running": @[@"play.circle.fill", MVAccent()]};
    if (marks[ran]) {
      row.symbol = marks[ran][0];
      row.tint = marks[ran][1];
    }
  } else if (note.length) {
    row.detail = MVSentence(note);
    // its middle says why, which a line cut there kept to itself
    row.wraps = YES;
    row.symbol = @"exclamationmark.triangle.fill";
    row.tint = MVMarkAmber();
  } else {
    double at = [step[@"at"] doubleValue] / 1000;
    row.detail = step[@"at"] ? [NSString stringWithFormat:@"%@ · %d:%02d", number, (int)at / 60, (int)at % 60] : number;
    if (found.length) row.detail = [NSString stringWithFormat:@"%@ · %@", row.detail, found];
  }
  NSMutableArray<NSString *> *help = [@[number, row.title, row.detail] mutableCopy];
  if (found.length && ![row.detail containsString:found]) [help addObject:found];
  // why to look at it, whole where its row cuts it: a tooltip is a line or two
  row.help = note.length && !replaying ? row.detail : [help componentsJoinedByString:@"\n"];
  row.key = @(i + 1).stringValue;
  row.identity = row.key;
  // its name, which the field shows as the step is chosen
  row.entry = step;
  return row;
}
