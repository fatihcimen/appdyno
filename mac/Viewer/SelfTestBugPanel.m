// The panel beside the device while a bug is caught, told of each moment of it with no parent: what stands there, which
// one button is filled, what a step that failed says, and that no word is cut in English or Turkish.
#import "SelfTestBugPanel.h"
#import "Paths.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"
#import "Words.h"

static NSArray<NSString *> *stepIds(void) {
  return @[@"start", @"keep", @"record", @"do", @"happened", @"save", @"replay", @"bundle"];
}

/// A bug as the parent tells it, its first `done` steps done, with what else it says.
static NSDictionary *bug(NSUInteger done, NSDictionary *more) {
  NSArray *titles = @[@"Start from a known place", @"Keep the last seconds", @"Record what you do", @"Make the bug happen", @"It happened", @"Save the steps", @"Does it happen again?", @"Review and share"];
  NSArray *acts = @[@"Start It Again", @"Turn On the Flight Recorder", @"Record", @"", @"It Happened", @"Save the Steps", @"Run It Again", @"Review and Share"];
  NSDictionary *whys = @{@"do": @"Use the live window yourself, or let the agent do it. Both are recorded.", @"happened": @"A crash or a stall is saved by itself. Any other bug is saved when you say that it happened."};
  NSMutableArray *steps = [NSMutableArray array];
  [stepIds() enumerateObjectsUsingBlock:^(NSString *id, NSUInteger at, __unused BOOL *stop) {
    NSMutableDictionary *step = [@{@"id": id,
                                   @"title": titles[at],
                                   @"why": whys[id] ?: @"The steps become a flow you can replay.",
                                   @"done": @(at < done),
                                   @"optional": @NO} mutableCopy];
    if ([acts[at] length]) step[@"act"] = acts[at];
    [steps addObject:step];
  }];
  NSMutableDictionary *all = [@{@"path": @"reproduce_bug", @"title": @"Reproduce a bug", @"dir": @"/x/appdyno-repro/1", @"steps": steps} mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

/// Two minutes after two in the afternoon, by this Mac's clock.
static NSString *twoPast(void) {
  NSDate *at = [NSCalendar.currentCalendar dateBySettingHour:14 minute:2 second:0 ofDate:NSDate.date options:0];
  return [[NSISO8601DateFormatter new] stringFromDate:at];
}

static MVPathPane *shown(NSDictionary *view) {
  MVPathPane *pane = [MVPathPane new];
  [pane show:view serial:@"u"];
  return pane;
}

/// The filled buttons, then the plain ones, by name.
static NSString *buttons(MVPathPane *pane) {
  NSMutableArray<NSString *> *filled = [NSMutableArray array], *plain = [NSMutableArray array];
  for (NSString *id in stepIds()) {
    NSString *name = [@"step:" stringByAppendingString:id];
    NSButton *button = MVFindControl(pane, name);
    if (button) [button isKindOfClass:MVAccentButton.class] && !((MVAccentButton *)button).quiet ? [filled addObject:id] : [plain addObject:id];
  }
  return [NSString stringWithFormat:@"%@ / %@", [filled componentsJoinedByString:@" "], [plain componentsJoinedByString:@" "]];
}

static NSString *said(MVPathPane *pane, NSString *key) {
  NSMutableArray *all = [NSMutableArray array];
  for (NSDictionary *item in pane.items) [all addObject:item[key] ?: @""];
  return [all componentsJoinedByString:@"|"];
}

static void checkRecords(void) {
  NSDictionary *records = @{@"recording": @{@"since": twoPast(), @"last": @30}};
  MVPathPane *pane = shown(bug(4, records));
  NSString *time = [NSDateFormatter localizedStringFromDate:[NSCalendar.currentCalendar dateBySettingHour:14 minute:2 second:0 ofDate:NSDate.date options:0] dateStyle:NSDateFormatterNoStyle timeStyle:NSDateFormatterShortStyle];
  NSString *head = [NSString stringWithFormat:@"Recording since %@. Steps, log and last 30 seconds.", time];
  MVCheck(@"bug: while it records, what was done is one line and what is left are three", [said(pane, @"title") isEqual:[head stringByAppendingString:@"|Make the bug happen|Does it happen again?|Review and share"]] && [said(pane, @"state") isEqual:@"done|now|later|later"], [NSString stringWithFormat:@"%@ // %@", said(pane, @"title"), said(pane, @"state")]);
  MVCheck(@"bug: It Happened is the one filled button there, and Stop a plain one", [buttons(pane) isEqual:@"happened / save"] && [MVFindControl(pane, @"step:save").title isEqual:@"Stop"], buttons(pane));
  NSString *early = said(shown(bug(4, @{@"recording": @{@"since": twoPast()}})), @"title");
  MVCheck(@"bug: with no flight recorder it promises no last seconds", [early hasPrefix:[NSString stringWithFormat:@"Recording since %@. The steps are kept.", time]], early);
  MVTestTurkish(YES);
  NSString *turkish = said(shown(bug(4, records)), @"title");
  MVTestTurkish(NO);
  MVCheck(@"bug: in Turkish the time takes the ending it is read with", [turkish hasPrefix:@"14.02'den beri kayıtta. Adımlar, log ve son 30 saniye."], turkish);
}

static void checkBegins(void) {
  MVPathPane *pane = shown(bug(1, @{@"doing": @"keep"}));
  MVCheck(@"bug: as it begins the step under way has the wheel, and nothing there asks for a press", [said(pane, @"state") isEqual:@"done|runs|later|later|later|later|later|later"] && [buttons(pane) isEqual:@" / "], [NSString stringWithFormat:@"%@ // %@", said(pane, @"state"), buttons(pane)]);
  pane = shown(bug(2, @{@"failed": @{@"step": @"record", @"said": @"No answer from the device", @"fix": @"The device did not answer. Try again."}}));
  MVCheck(@"bug: a step that failed stands with its own button, and says why and what to do", [buttons(pane) isEqual:@"record / "] && [pane.items[2][@"wrong"] isEqual:@"No answer from the device. The device did not answer. Try again."], [NSString stringWithFormat:@"%@ // %@", buttons(pane), said(pane, @"wrong")]);
  // the steps could not be saved: it still records, and its two buttons are what tries again
  NSMutableDictionary *unsaved = [@{@"recording": @{@"since": twoPast(), @"last": @30},
                                    @"failed": @{@"step": @"save", @"said": @"No room on the disk"}} mutableCopy];
  pane = shown(bug(5, unsaved));
  MVCheck(@"bug: what failed while it still records is said beside its two buttons", [buttons(pane) isEqual:@"happened / save"] && [pane.items[1][@"wrong"] isEqual:@"No room on the disk"], said(pane, @"wrong"));
  unsaved[@"doing"] = @"save";
  unsaved[@"failed"] = nil;
  pane = shown(bug(5, unsaved));
  MVCheck(@"bug: and once It Happened is pressed each of its steps is seen under way", [said(pane, @"state") isEqual:@"done|done|done|done|done|runs|later|later"] && [buttons(pane) isEqual:@" / "], said(pane, @"state"));
  pane = shown(bug(7, @{}));
  MVCheck(@"bug: replayed, the review is the one filled button", [buttons(pane) isEqual:@"bundle / replay"], buttons(pane));
}

void MVCheckBugPanel(void) {
  checkRecords();
  checkBegins();
  for (NSDictionary *view in @[bug(4, @{@"recording": @{@"since": twoPast(), @"last": @30}}), bug(2, @{@"failed": @{@"step": @"record", @"said": @"The device did not come up here. Choose it in the sidebar, then try again."}})])
    for (NSNumber *turkish in @[@NO, @YES]) {
      MVTestTurkish(turkish.boolValue);
      MVPathPane *pane = shown(view);
      NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 340, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
      window.releasedWhenClosed = NO;
      // held at its width, as the room holds it: a window's own view widens the window for its words
      pane.frame = NSMakeRect(0, 0, 340, 900);
      [window.contentView addSubview:pane];
      // its parts come a pass at a time
      MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
      [window layoutIfNeeded];
      NSMutableArray<NSString *> *cut = [NSMutableArray array];
      MVCutWords(pane, pane, cut);
      if (!MVFindControl(pane, @"step:happened") && !MVFindControl(pane, @"step:record")) [cut addObject:@"no steps in it"];
      MVCheck([NSString stringWithFormat:@"bug: no word is cut at 340 wide, %@ in %@", view[@"failed"] ? @"where it failed" : @"while it records", turkish.boolValue ? @"Turkish" : @"English"], cut.count == 0, [cut componentsJoinedByString:@" | "]);
    }
  MVTestTurkish(NO);
}
