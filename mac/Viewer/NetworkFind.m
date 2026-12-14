// What a person looks for in the Network pane past the latest requests its list holds: their words and the scope of
// what failed are asked of the op once they stop typing, as an agent's `contains`, `status` and `id` are, and what the
// op finds stands in the list beside what it holds, each request once, narrowed by the same words.
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

/// How long after a person's last key the op is asked.
static const double kSeekSeconds = 0.3;

@implementation MVNetworkPane (Finds)

/// The words and the scope a person set, asked of the parent once they stop typing, and only where they changed: a read
/// that lists requests runs, and none is asked of a capture that ended.
- (void)seek {
  [_seeking invalidate];
  _seeking = nil;
  NSString *words = [_filter.words stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  NSString *key = [NSString stringWithFormat:@"%d %@", _filter.failedOnly, words];
  if ([key isEqual:_soughtKey ?: @"0 "] || !MVNetworkLists(_capturing) || _har) return;
  __weak MVNetworkPane *weak = self;
  _seeking = [NSTimer scheduledTimerWithTimeInterval:kSeekSeconds
                                             repeats:NO
                                               block:^(__unused NSTimer *timer) {
                                                 MVNetworkPane *pane = weak;
                                                 if (!pane) return;
                                                 pane->_soughtKey = key;
                                                 NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkFind"} mutableCopy];
                                                 if (words.length) m[@"words"] = words;
                                                 if (pane->_filter.failedOnly) m[@"failed"] = @YES;
                                                 MVPaneSend(pane, m);
                                                 // looked for in the whole capture, which may take a while
                                                 pane->_filter.searching = YES;
                                               }];
}

/// A list told: the search asked last is done where the parent read it for the same words and scope, as it says, or
/// where nothing is read for one any more.
- (void)searched:(NSDictionary *)m {
  if (!_filter.searching) return;
  NSDictionary *sought = [m[@"sought"] isKindOfClass:NSDictionary.class] ? m[@"sought"] : @{};
  NSString *words = [sought[@"words"] isKindOfClass:NSString.class] ? [sought[@"words"] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] : @"";
  NSString *key = [NSString stringWithFormat:@"%d %@", [sought[@"failed"] boolValue], words];
  if ([key isEqual:_soughtKey] || !MVNetworkLists(_capturing) || _har) _filter.searching = NO;
}

/// The requests told, and those the op found past them, each once: found ones that are older stand by when they began.
- (void)join {
  if (!_found.count) {
    _entries = _told;
    return;
  }
  NSMutableSet *held = [NSMutableSet set];
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSDictionary *e in [_told arrayByAddingObjectsFromArray:_found]) {
    if (![e isKindOfClass:NSDictionary.class]) continue;
    if (e[@"id"] && [held containsObject:e[@"id"]]) continue;
    if (e[@"id"]) [held addObject:e[@"id"]];
    [all addObject:e];
  }
  _entries = [all sortedArrayWithOptions:NSSortStable
                         usingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
                           return [@([a[@"id"] integerValue]) compare:@([b[@"id"] integerValue])];
                         }];
}

/// What the note says of the list where it is the latest of more: how many it shows, or how many of the whole match
/// what a person looks for, the op's count where it was asked all they said.
- (nullable NSString *)cutSays:(NSUInteger)shown narrowed:(BOOL)narrowed {
  if (!_latest) return nil;
  if (!narrowed) return MVFormat(@"Showing the latest %@ of %@ requests", @[MVCount(_latest), MVCount(_total)]);
  NSUInteger matched = MAX(shown, _matched.unsignedIntegerValue);
  return MVFormat(@"%@ of %@ match", @[MVCount(matched), MVCount(_total)]);
}

@end
