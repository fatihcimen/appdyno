// A device whose system downloads first is made on its own row in the sidebar from the press of Download and Create: the
// sheet goes, the row fills a bar and says how much has come, and its Stop ends the download, while the hub answers all
// else. A download takes minutes, and a sheet that stood through it held the hub's window. How it ended is said on the
// row a moment, then the row gives way to the device made, or goes.
#import "HubParts.h"
#import "List.h"
#import "Words.h"

NSString *const MVMakingKey = @"making:";

/// How long a row says a stop, and a failure, before it goes: a failure has more to read. One made waits for the list.
static const NSTimeInterval kStoppedStands = 4, kFailedStands = 12, kMadeWaits = 30;

@implementation MVMaking
@end

/// What a making's row says: how much has come of how much, or how far where the size is not known, and what it does
/// once it has no measure, as it unpacks.
static NSString *doneWords(MVMaking *making) {
  if (!making.part) return MVWord(@"Making it…");
  double part = MIN(MAX(making.part.doubleValue, 0), 1);
  if (making.bytes <= 0) return MVPercent(round(part * 100));
  return MVFormat(@"%@ of %@ GB", @[MVDecimal(part * making.bytes / 1e9), MVDecimal(making.bytes / 1e9)]);
}

static MVRow *makingRow(MVMaking *making) {
  MVRow *row = [MVRow new];
  row.title = making.title;
  row.key = [MVMakingKey stringByAppendingString:making.ask];
  row.symbol = [making.kind isEqual:@"emulator"] ? @"smartphone" : @"iphone";
  if (making.ended) {
    // the row stays a moment to say so; a failure whole, with what to do
    row.detail = making.ended;
    row.help = [NSString stringWithFormat:@"%@\n%@", making.title, making.ended];
    row.tint = making.failed ? MVMarkAmber() : MVQuietColor();
    if (making.failed) row.symbol = @"exclamationmark.triangle";
    row.wraps = making.failed;
    return row;
  }
  row.tint = MVQuietColor();
  row.waitsSince = making.since;
  // made, it starts, which the hub does by itself: a Stop then would stop nothing
  if (making.stopping || making.madeAs) {
    row.detail = making.madeAs ? MVWord(@"Starting…") : MVWord(@"Stopping…");
    return row;
  }
  row.detail = doneWords(making);
  row.waitsPart = making.part;
  row.button = @"Stop";
  // whose download it is, as the sheet said it
  NSArray *percent = @[MVPercent(round(making.part.doubleValue * 100))];
  NSString *from = [making.kind isEqual:@"simulator"] ? MVFormat(@"Downloading from Apple, %@", percent) : MVFormat(@"Downloading from Google, %@", percent);
  row.help = [NSString stringWithFormat:@"%@\n%@", making.title, making.part ? from : row.detail];
  return row;
}

@implementation MVHub (Making)

- (void)beginMaking:(NSString *)ask kind:(NSString *)kind title:(NSString *)title bytes:(double)bytes {
  if (!_makings) _makings = [NSMutableDictionary dictionary];
  MVMaking *making = [MVMaking new];
  making.ask = ask;
  making.kind = kind;
  making.title = title;
  making.bytes = bytes;
  making.since = [NSDate date];
  _makings[ask] = making;
  [self listDevices];
  // the sheet that said it is gone: a person who cannot see the sidebar hears where it went
  MVAnnounce(MVFormat(@"%@: the download goes on in the sidebar", @[title]));
}

- (void)heardMaking:(NSDictionary *)said {
  MVMaking *making = [said[@"ask"] isKindOfClass:NSString.class] ? _makings[said[@"ask"]] : nil;
  if (!making) return [_asking making:said];
  if (making.ended || making.stopping) return;
  NSNumber *done = [said[@"done"] isKindOfClass:NSNumber.class] ? said[@"done"] : nil;
  // the same measure told again draws nothing anew
  if (done == making.part || [done isEqual:making.part]) return;
  making.part = done;
  [self listDevices];
}

- (BOOL)madeOnRow:(NSDictionary *)made {
  MVMaking *making = [made[@"ask"] isKindOfClass:NSString.class] ? _makings[made[@"ask"]] : nil;
  if (!making) return NO;
  if ([made[@"id"] isKindOfClass:NSString.class]) {
    // the hub starts what it made as soon as it is made: its row says so once listed, and this one gives way to it
    making.madeAs = made[@"id"];
    if (!_starting) {
      _starting = made[@"id"];
      _startingSince = [NSDate date];
    }
    // chosen where nothing a person chose stands: one who went on to another device in the minutes it took stays there
    if (!_shown && (!_placeShown || _placeByItself)) _made = made[@"id"];
    MVAnnounce(MVFormat(@"%@ is made, and starts", @[making.title]));
    [self endMaking:making after:kMadeWaits];
    [self listDevices];
    [self chooseMade];
    return YES;
  }
  BOOL stopped = [made[@"stopped"] boolValue];
  making.failed = !stopped;
  making.ended = stopped ? MVWord(@"Download stopped") : MVProblemWords([made[@"problem"] isKindOfClass:NSDictionary.class] ? made[@"problem"] : @{});
  [self endMaking:making after:stopped ? kStoppedStands : kFailedStands];
  [self listDevices];
  // what failed needs a person: in the band over a live picture, which stays, as any failure of the hub's; else heard
  if (!stopped && ((MVRoomView *)_room).stages.count) [self sayOverPicture:making.ended];
  else MVAnnounce(making.ended);
  return YES;
}

/// Its row goes once `seconds` have passed, whatever else is heard meanwhile.
- (void)endMaking:(MVMaking *)making after:(NSTimeInterval)seconds {
  making.ends = [NSDate dateWithTimeIntervalSinceNow:seconds];
  __weak MVHub *weak = self;
  NSTimer *timer = [NSTimer timerWithTimeInterval:seconds
                                          repeats:NO
                                            block:^(__unused NSTimer *fired) {
                                              [weak forgetEnded];
                                            }];
  timer.tolerance = 0.5;
  [NSRunLoop.mainRunLoop addTimer:timer forMode:NSRunLoopCommonModes];
}

- (void)forgetEnded {
  NSUInteger was = _makings.count;
  for (MVMaking *making in _makings.allValues)
    if (making.ends && making.ends.timeIntervalSinceNow <= 0) [_makings removeObjectForKey:making.ask];
  if (_makings.count != was) [self listDevices];
}

/// The hub ends the download, and says it stopped, which the row says a moment: until then it says it is stopping.
- (void)stopMaking:(NSString *)ask {
  MVMaking *making = _makings[ask];
  if (!making || making.ended || making.stopping) return;
  making.stopping = YES;
  MVEmit(@{@"op": @"hub", @"action": @"cancel", @"kind": making.kind, @"ask": ask});
  [self listDevices];
  MVAnnounce(MVWord(@"Stopping…"));
}

- (nullable NSString *)makingNow {
  for (MVMaking *making in _makings.allValues)
    if (!making.ended && !making.stopping) return making.title;
  return nil;
}

- (NSArray<MVRow *> *)makingRowsOf:(NSString *)kind words:(NSString *)words {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  NSArray<MVMaking *> *oldest = [_makings.allValues sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"since" ascending:YES]]];
  for (MVMaking *making in oldest) {
    if (making.madeAs && [self deviceKeyed:making.madeAs]) {
      [_makings removeObjectForKey:making.ask];
      continue;
    }
    BOOL found = MVHoldsWords(making.title, words);
    if ([making.kind isEqual:kind] && found) [rows addObject:makingRow(making)];
  }
  return rows;
}

@end
