// A new request of the Network window, written in the place of the card of the request chosen and sent from this Mac; and
// what came of one sent, new or again: its row is chosen, and opens there.
#import "NetworkEditor.h"
#import "NetworkPane.h"
#import "Words.h"

/// Its scheme and its host, as an address to go on from; nil where it is of no server, or only a host was seen.
static NSString *_Nullable originOf(NSDictionary *_Nullable entry) {
  NSURLComponents *url = [NSURLComponents componentsWithString:[entry[@"url"] description] ?: @""];
  if (![@[@"http", @"https"] containsObject:url.scheme.lowercaseString ?: @""] || !url.host.length) return nil;
  url.path = @"/";
  url.query = url.fragment = url.user = url.password = nil;
  return url.string;
}

@implementation MVNetworkPane (Writes)

/// The scheme and the host a new request is begun with: of the request chosen, or else of the latest that has them. nil
/// where the app has called none, as a new one goes only where the app has been.
- (nullable NSString *)newAddress {
  NSString *of = originOf([self entryOf:_list.selected.key]);
  for (NSDictionary *e in of ? @[] : _entries.reverseObjectEnumerator)
    if ((of = originOf(e))) break;
  return of;
}

- (nullable NSString *)whyNoNew {
  if (!self.probing) return @"Requires an active capture";
  return self.newAddress ? nil : @"A new request goes to an address the app has called. It has called none yet.";
}

- (void)writeNew {
  if (self.whyNoNew) return;
  // the rules stand where the card does: they close first, a form being written asking as it does for any other way out
  if (_onRules) {
    __weak MVNetworkPane *weak = self;
    return [_rules leave:^{
      [weak closeRules];
      [weak writeNew];
    }];
  }
  NSString *key = _list.selected.key;
  _writtenBeside = key;
  [self dress:self.detailView];
  [_detailView showNew:self.newAddress];
  [self showDetail:key];
  // the keyboard as the card stands: in one just opened it had no window to be in
  [_detailView showNew:self.newAddress];
}

/// The row a request sent from here made, chosen as the list with it comes, where a person still has chosen what they
/// had as they sent it: one who went on reading another is not taken from it. One sent again opens on what differs from
/// the one it came from.
- (void)chooseSent {
  NSDictionary *sent = _sent;
  NSString *key = [sent[@"sent"] description], *from = sent[@"new"] ? _writtenBeside : [sent[@"id"] description];
  if (!key || ![self entryOf:key]) return;
  _sent = nil;
  BOOL listed = [_list.rows indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
                  return [row.key isEqual:key];
                }] != NSNotFound;
  if (!listed || ![_list.selectedKeys isEqual:from ? @[from] : @[]]) return;
  [_list selectKey:key];
  if (!sent[@"new"]) [_detailView peekChanges];
}

@end
