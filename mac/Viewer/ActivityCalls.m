// What the Activity pane lists, made of what the parent tells: each call in a person's words, made once, and the run of
// calls it stands in.
#import "Activity.h"
#import "Words.h"

@implementation MVCall
@end

@implementation MVRun
@end

NSString *MVClockOf(double ms) {
  static NSDateFormatter *clock;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    clock = [NSDateFormatter new];
    clock.locale = NSLocale.autoupdatingCurrentLocale;
    clock.dateStyle = NSDateFormatterNoStyle;
    clock.timeStyle = NSDateFormatterMediumStyle;
  });
  return [clock stringFromDate:[NSDate dateWithTimeIntervalSince1970:ms / 1000]];
}

/// How long a call took, in the unit a person reads it in.
static NSString *tookOf(double ms) {
  if (ms < 1000) return MVFormat(@"%@ ms", @[MVCount((NSUInteger)round(ms))]);
  return ms < 60000 ? MVFormat(@"%@ s", @[MVFigure(ms / 1000, 1)]) : MVFormat(@"%@ min", @[MVFigure(ms / 60000, 1)]);
}

/// A call as the parent tells it: what it did, in its words or the tool's, at what, and why it failed.
static MVCall *callOf(NSDictionary *told) {
  MVCall *call = [MVCall new];
  call.at = [told[@"at"] doubleValue];
  double ms = [told[@"ms"] doubleValue];
  call.end = call.at + ms;
  call.failed = ![told[@"ok"] boolValue];
  // what it did names what it touched as the app does: `Tapped Settings` keeps its Settings
  NSString *did = MVSentence([told[@"said"] isKindOfClass:NSString.class] ? told[@"said"] : @"");
  if ([told[@"on"] isKindOfClass:NSString.class] && [told[@"on"] length]) did = [NSString stringWithFormat:@"%@ “%@”", did, told[@"on"]];
  // a mark is drawn, and a person who cannot see it hears the word
  call.title = call.failed ? MVFormat(@"Failed: %@", @[did]) : did;
  NSString *when = MVClockOf(call.at), *took = tookOf(ms), *failure = [told[@"failure"] isKindOfClass:NSString.class] ? MVWord(told[@"failure"]) : nil;
  call.line = failure.length ? [NSString stringWithFormat:@"%@ · %@", failure, when] : [NSString stringWithFormat:@"%@ · %@", when, took];
  NSMutableArray<NSString *> *heard = [NSMutableArray arrayWithObject:call.title];
  if (failure.length) [heard addObject:failure];
  [heard addObjectsFromArray:@[when, MVFormat(@"Took %@", @[took])]];
  call.says = [heard componentsJoinedByString:@", "];
  call.client = [told[@"client"] isKindOfClass:NSString.class] ? told[@"client"] : @"";
  call.found = MVFolded([@[call.title, call.line, call.client] componentsJoinedByString:@" "]);
  return call;
}

void MVNameApps(MVCall *call, NSDictionary<NSString *, NSString *> *names) {
  NSMutableArray<NSString *> *words = [[call.title componentsSeparatedByString:@" "] mutableCopy];
  NSCharacterSet *around = [NSCharacterSet characterSetWithCharactersInString:@"“”\",;:"];
  for (NSUInteger i = 0; i < words.count; i++) {
    NSString *bare = [words[i] stringByTrimmingCharactersInSet:around];
    NSString *name = [bare containsString:@"."] ? names[bare] : nil;
    if (name) words[i] = [words[i] stringByReplacingOccurrencesOfString:bare withString:name];
  }
  NSString *named = [words componentsJoinedByString:@" "];
  if ([named isEqual:call.title]) return;
  call.says = [call.says stringByReplacingOccurrencesOfString:call.title withString:named];
  call.title = named;
  call.found = MVFolded([@[call.title, call.line, call.client] componentsJoinedByString:@" "]);
}

NSArray<MVCall *> *MVCallsOf(NSArray *told) {
  NSMutableArray<MVCall *> *calls = [NSMutableArray arrayWithCapacity:told.count];
  for (id one in told)
    if ([one isKindOfClass:NSDictionary.class]) [calls addObject:callOf(one)];
  return calls;
}

NSString *MVRunClient(MVRun *run) {
  return run.client.length ? run.client : MVWord(@"An AI client");
}

NSString *MVRunCount(MVRun *run) {
  return run.calls.count == 1 ? MVWord(@"1 call") : MVFormat(@"%@ calls", @[MVCount(run.calls.count)]);
}

NSString *MVRunLine(MVRun *run) {
  NSString *from = MVClockOf(run.calls.firstObject.at), *to = MVClockOf(run.calls.lastObject.end);
  NSString *line = [from isEqual:to] ? from : [NSString stringWithFormat:@"%@ – %@", from, to];
  return run.failed ? [NSString stringWithFormat:@"%@ · %@", line, MVFormat(@"%@ failed", @[MVCount(run.failed)])] : line;
}

NSString *MVCallText(MVCall *call) {
  return [NSString stringWithFormat:@"%@ · %@", call.title, call.line];
}

NSString *MVRunText(MVRun *run) {
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:[@[MVRunClient(run), MVRunCount(run), MVRunLine(run)] componentsJoinedByString:@" · "]];
  for (MVCall *call in run.calls) [lines addObject:MVCallText(call)];
  return [lines componentsJoinedByString:@"\n"];
}
