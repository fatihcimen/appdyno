// What a pane does with a message it cannot use: each key of a real one gone in turn, or holding a value of another
// kind, an empty list, or a number that no one can have measured. A phone, a file or an older parent may send any of
// them, and none may stop the app.
#import "SelfTestTold.h"
#import "FlowPane.h"
#import "Inspector.h"
#import "SelfTest.h"
#import "Words.h"

/// What more than one pane says by one function: a null, or a list where a word belongs, threw in each of them.
static void checkShared(void) {
  NSMutableArray<NSString *> *threw = [NSMutableArray array];
  void (^tries)(NSString *, BOOL (^)(void)) = ^(NSString *name, BOOL (^stands)(void)) {
    NSString *why = @"another answer";
    BOOL stood = NO;
    @try {
      stood = stands();
    } @catch (NSException *problem) {
      why = problem.reason;
    }
    if (!stood) [threw addObject:[NSString stringWithFormat:@"%@: %@", name, why]];
  };
  tries(@"an answer's band", ^{
    MVAnswerView *band = [MVAnswerView new];
    [band show:@{@"ok": NSNull.null, @"text": @"saved"}];
    BOOL quiet = band.hidden;
    [band show:@{@"ok": @YES,
                 @"caution": NSNull.null,
                 @"text": @[],
                 @"hint": NSNull.null}];
    return (BOOL)(quiet && band.tone == MVAnswerDone);
  });
  tries(@"the frames' state", ^{
    return (BOOL)(MVFramesState(@{@"framesDrawn": NSNull.null,
                                  @"jankyFrames": @2}) == MVLiveNeutral &&
                  MVFramesState(@{@"framesDrawn": @(NAN),
                                  @"jankyFrames": @2}) == MVLiveNeutral);
  });
  tries(@"a recording's line", ^{
    return [MVRecordingSaid(@[NSNull.null, @5, @{@"note": @"look"}], nil) isEqual:MVFormat(@"Recording this device: %@ steps, %@ to look at", @[@"3", @"1"])];
  });
  MVCheck(@"panes: an answer, a count of frames and a recording's steps of another kind are as none given", !threw.count, [threw componentsJoinedByString:@"\n"]);
}

void MVCheckTold(void) {
  checkShared();
}
