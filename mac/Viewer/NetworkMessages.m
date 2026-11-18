// A WebSocket's or a stream's messages in the Network pane, as `capture_network` reads them by the request's id: each
// with when it came, which way, what it is and how long, then its text, cleaned as an agent reads it. The op chooses
// which, by the words a person types too, so what the pane finds is what an agent's `contains` finds.
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// When a message came, as a clock says it to the thousandth, in this Mac's time: the op writes it in UTC.
static NSString *clockOf(NSString *at) {
  static NSISO8601DateFormatter *read;
  static NSDateFormatter *said;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    read = [NSISO8601DateFormatter new];
    read.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
    said = [NSDateFormatter new];
    said.dateFormat = @"HH:mm:ss.SSS";
  });
  NSDate *date = [read dateFromString:at];
  return date ? [said stringFromDate:date] : at;
}

/// What a message is, as a person reads it: a text, bytes, or an event by its name where it has one.
static NSString *kindOf(NSDictionary *m) {
  if ([m[@"type"] isEqual:@"event"]) return [m[@"event"] length] ? MVFormat(@"Event %@", @[[m[@"event"] description]]) : MVWord(@"Event");
  return MVWord([m[@"type"] isEqual:@"binary"] ? @"Binary" : @"Text");
}

NSAttributedString *MVNetworkMessagesText(NSArray *messages) {
  NSDictionary *head = @{NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:10 weight:NSFontWeightMedium], NSForegroundColorAttributeName: MVQuietColor()};
  NSDictionary *body = @{NSFontAttributeName: [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular], NSForegroundColorAttributeName: MVInkColor()};
  NSMutableAttributedString *all = [NSMutableAttributedString new];
  for (NSDictionary *m in [messages isKindOfClass:NSArray.class] ? messages : @[]) {
    if (![m isKindOfClass:NSDictionary.class]) continue;
    BOOL sent = [m[@"dir"] isEqual:@"out"];
    // a line between two, and none before the first
    NSString *line = [NSString stringWithFormat:@"%@%@  %@ %@ · %@ · %@", all.length ? @"\n\n" : @"", clockOf([m[@"at"] description] ?: @""), sent ? @"↑" : @"↓", MVWord(sent ? @"Sent" : @"Received"), kindOf(m), MVNetworkSize([m[@"bytes"] doubleValue])];
    [all appendAttributedString:[[NSAttributedString alloc] initWithString:line attributes:head]];
    if ([m[@"text"] isKindOfClass:NSString.class]) [all appendAttributedString:[[NSAttributedString alloc] initWithString:[@"\n" stringByAppendingString:m[@"text"]] attributes:body]];
  }
  return all;
}

NSString *MVNetworkMessagesCount(NSDictionary *said) {
  NSUInteger shown = [said[@"list"] count], matched = [said[@"matched"] unsignedIntegerValue], kept = [said[@"kept"] unsignedIntegerValue];
  NSString *count = [said[@"words"] length] ? MVFormat(@"%@ of %@ messages match", @[MVCount(matched), MVCount(kept)]) : MVFormat(kept == 1 ? @"%@ message" : @"%@ messages", @[MVCount(kept)]);
  return shown < matched ? [NSString stringWithFormat:@"%@ · %@", count, MVFormat(@"the last %@ shown", @[MVCount(shown)])] : count;
}

NSString *_Nullable MVNetworkMessagesNone(NSDictionary *_Nullable said, NSDictionary *entry, BOOL live) {
  if (!said) return MVWord(live ? @"Reading" : @"The capture has ended, and the messages it kept went with it.");
  if ([said[@"list"] count]) return nil;
  if ([said[@"words"] length]) return MVWord(@"No message has these words.");
  NSDictionary *counted = [entry[@"messages"] isKindOfClass:NSDictionary.class] ? entry[@"messages"] : @{};
  return MVWord([counted[@"in"] integerValue] + [counted[@"out"] integerValue] > 0 ? @"Its messages are counted. Start a capture with headers and bodies kept to read them." : @"No message yet.");
}

NSSearchField *MVNetworkMessagesFind(id target, SEL action) {
  NSSearchField *find = [NSSearchField new];
  find.identifier = @"networkMessagesFind";
  find.placeholderString = MVWord(@"Search Messages");
  find.accessibilityLabel = find.placeholderString;
  find.controlSize = NSControlSizeSmall;
  find.font = [NSFont systemFontOfSize:NSFont.smallSystemFontSize];
  // the op is asked once a person pauses, not at each key
  find.sendsSearchStringImmediately = NO;
  find.sendsWholeSearchString = NO;
  find.target = target;
  find.action = action;
  find.hidden = YES;
  return find;
}
