// What an agent asks of a person, in its strip under the device: who asks, for what and until when, and the two answers,
// each pressed as a person would. In a window kept behind, in both languages.
#import "AgentStrip.h"
#import "Choices.h"
#import "SelfTest.h"
#import "SelfTestAgent.h"
#import "WindowParts.h"
#import "Words.h"

static const double kUntil = 1700000000000;
static NSString *const kLong = @"Sign in with the test account of the staging server, whose code comes by SMS to the phone on the desk, then open the basket";

/// The parent's `banner` for a request of the agent's.
static NSDictionary *asking(NSString *identifier, NSString *reason) {
  return @{@"id": identifier,
           @"text": reason,
           @"needsDone": @YES,
           @"sound": @NO,
           @"client": @"Acme Agent",
           @"until": @(kUntil)};
}

static BOOL seen(MVAgentStrip *strip, NSString *name) {
  NSView *part = MVViewNamed(strip, name);
  return part && !part.isHiddenOrHasHiddenAncestor && NSWidth(part.frame) > 0 && NSContainsRect(NSInsetRect(strip.bounds, -0.5, -0.5), [part convertRect:part.bounds toView:strip]);
}

static NSRect deviceIn(MVWindow *window) {
  NSView *frame = [window valueForKey:@"_frame"];
  return [frame convertRect:frame.bounds toView:[window valueForKey:@"_stage"]];
}

/// What is asked, in the strip's page; and how much of it stands past that page's foot.
static NSScrollView *_Nullable pageOf(MVAgentStrip *strip) {
  return (NSScrollView *)MVViewNamed(strip, @"agentAsked");
}

static double leftOver(MVAgentStrip *strip) {
  NSScrollView *page = pageOf(strip);
  [strip layoutSubtreeIfNeeded];
  return page && !page.hidden ? NSHeight(page.documentView.frame) - NSHeight(page.contentView.bounds) : NAN;
}

/// Past the time a button that took another's place takes no press.
static void settle(void) {
  MVPump(0.55);
}

/// It says who asks and for what, beside the device and never over it, with its two answers.
static void checkSaid(MVStage *stage, MVWindow *window, NSString *in) {
  [stage handle:@"banner" message:asking(@"r1", @"Sign in with the test account")];
  MVPump(0.05);
  MVAgentStrip *strip = window.agentStrip;
  NSString *who = MVFormat(@"%@ needs you", @[@"Acme Agent"]);
  MVCheck([@"asked: with no agent seen there yet its strip comes, says who needs the person and for what, and has both answers" stringByAppendingString:in], !strip.hidden && [strip.title isEqual:who] && [strip.line isEqual:@"Sign in with the test account"] && seen(strip, @"cannot") && seen(strip, @"done") && !seen(strip, @"agentTake") && !seen(strip, @"agentTell") && [[MVViewNamed(strip, @"agentTile") valueForKey:@"shows"] isEqual:@"needed"], [NSString stringWithFormat:@"%@ | %@", strip.title, strip.line]);
  NSRect device = deviceIn(window);
  MVCheck([@"asked: nothing of it stands over the device" stringByAppendingString:in], NSMinY(device) >= NSMaxY(strip.frame) && ![window.overlay valueForKey:@"_banner"], [NSString stringWithFormat:@"%@ over %@", NSStringFromRect(device), NSStringFromRect(strip.frame)]);
  NSString *at = [NSDateFormatter localizedStringFromDate:[NSDate dateWithTimeIntervalSince1970:kUntil / 1000] dateStyle:NSDateFormatterNoStyle timeStyle:NSDateFormatterShortStyle];
  NSString *tip = MVFindControl(strip, @"agentWords").toolTip, *whole = [NSString stringWithFormat:@"Sign in with the test account\n%@", MVFormat(@"Waits until %@", @[at])];
  CAShapeLayer *ring = [[window valueForKey:@"_frame"] valueForKey:@"_ring"];
  MVCheck([@"asked: the ring, the capsule and a screen reader say it too, and until when stands under the pointer" stringByAppendingString:in], [tip isEqual:whole] && CGColorEqualToColor(ring.strokeColor, MVColorIn(window.screenView, MVOrange()).CGColor) && [window.line.stringValue isEqual:@"Needs you"] && [MVLastAnnounced() isEqual:[who stringByAppendingString:@": Sign in with the test account"]], [NSString stringWithFormat:@"%@ | %@ | %@", tip, window.line.stringValue, MVLastAnnounced()]);
  NSSize one = strip.frame.size;
  [stage handle:@"banner" message:asking(@"r2", kLong)];
  MVPump(0.05);
  NSSize two = strip.frame.size;
  MVCheck([@"asked: a longer reason stands whole on as many lines as it takes, and the device makes room for it" stringByAppendingString:in], one.height == 48 && two.height > 58 && two.width == one.width && leftOver(strip) <= 0.5 && NSMinY(deviceIn(window)) >= NSMaxY(strip.frame) && [MVFindControl(strip, @"agentWords").toolTip hasPrefix:kLong], [NSString stringWithFormat:@"%@, %.1f left over", NSStringFromSize(two), leftOver(strip)]);
  // while it stands, a call, a note and a hand over change nothing under the pointer
  NSRect done = [MVFindControl(strip, @"done") frame];
  [stage handle:@"agent"
        message:@{@"driving": @YES,
                  @"client": @"Acme Agent"}];
  [stage handle:@"activity"
        message:@{@"calls": @[@{@"at": @(kUntil),
                                @"ms": @3,
                                @"ok": @YES,
                                @"said": @"Tapped Pay"}]}];
  [stage handle:@"taken" message:@{@"on": @YES}];
  MVPump(0.05);
  MVCheck([@"asked: what the agent and the person do meanwhile moves no button and takes no word of it" stringByAppendingString:in], NSEqualRects(done, MVFindControl(strip, @"done").frame) && [strip.title isEqual:who] && [strip.line isEqual:kLong] && !seen(strip, @"agentBack"), strip.title);
  [stage handle:@"taken" message:@{@"on": @NO}];
  [stage handle:@"banner" message:@{}];
  MVPump(0.05);
  MVCheck([@"asked: over, the strip says what the agent does again, as high as before" stringByAppendingString:in], [strip.title isEqual:@"Acme Agent"] && NSHeight(strip.frame) == 48 && seen(strip, @"agentTake") && !seen(strip, @"done") && [window.line.stringValue isEqual:@"Live"], strip.title);
}

/// As long as an agent may ask, it has six lines and the start of a seventh, and goes on under the wheel and the arrows.
static void checkLongest(MVStage *stage, MVWindow *window, NSString *in) {
  MVAgentStrip *strip = window.agentStrip;
  NSString *longest = [[@"" stringByPaddingToLength:4 * (kLong.length + 2) withString:[kLong stringByAppendingString:@". "] startingAtIndex:0] substringToIndex:500];
  [stage handle:@"banner" message:asking(@"r7", longest)];
  MVPump(0.05);
  NSScrollView *page = pageOf(strip);
  double left = leftOver(strip), line = MVLineHeight([NSFont systemFontOfSize:12]), lines = NSHeight(page.frame) / line;
  BOOL top = NSMinY(page.contentView.bounds) == 0;
  NSButton *words = (NSButton *)MVFindControl(strip, @"agentWords");
  unichar down = NSDownArrowFunctionKey;
  [words keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0 context:nil characters:[NSString stringWithCharacters:&down length:1] charactersIgnoringModifiers:[NSString stringWithCharacters:&down length:1] isARepeat:NO keyCode:125]];
  double moved = NSMinY(page.contentView.bounds);
  MVCheck([@"asked: the longest an agent may ask shows six lines and that more follows, from its start, and an arrow goes on" stringByAppendingString:in], left > line && lines > 6.3 && lines < 6.7 && top && moved > 0 && NSMinY(deviceIn(window)) >= NSMaxY(strip.frame), [NSString stringWithFormat:@"%.1f lines, %.0f left over, moved %.0f", lines, left, moved]);
  NSPoint middle = [words.superview convertPoint:NSMakePoint(NSMidX(words.frame), NSMidY(words.frame)) toView:strip.superview];
  MVCheck([@"asked: a press on its words is the button's, as on any other line" stringByAppendingString:in], [strip hitTest:middle] == words, NSStringFromClass([strip hitTest:middle].class));
  [stage handle:@"banner" message:asking(@"r8", kLong)];
  MVPump(0.05);
  MVCheck([@"asked: the next one begins at its start, as high as it needs" stringByAppendingString:in], NSMinY(page.contentView.bounds) == 0 && leftOver(strip) <= 0.5, nil);
  [stage handle:@"banner" message:@{}];
}

/// Both answers: I'm Done at a press, and I Can't… with why, or with nothing.
static void checkAnswers(MVStage *stage, MVWindow *window, NSMutableArray<NSDictionary *> *sent, NSString *in) {
  MVAgentStrip *strip = window.agentStrip;
  [sent removeAllObjects];
  [stage handle:@"banner" message:asking(@"r3", @"Face ID")];
  MVPump(0.05);
  // Take Over stood there a moment ago
  [MVFindControl(strip, @"done") performClick:nil];
  MVCheck([@"asked: a press meant for the button that stood there answers nothing" stringByAppendingString:in], !sent.count && seen(strip, @"done"), sent.description);
  settle();
  [MVFindControl(strip, @"done") performClick:nil];
  MVPump(0.05);
  [MVFindControl(strip, @"agentTake") performClick:nil];
  MVCheck([@"asked: I'm Done says so once and the request goes, and the second press of a double click takes nothing over" stringByAppendingString:in], [sent isEqual:@[@{@"op": @"done", @"id": @"r3"}]] && !seen(strip, @"done"), sent.description);
  for (NSString *why in @[@"There is no test account here", @""]) {
    [stage handle:@"banner" message:@{}];
    [stage handle:@"banner" message:asking(@"r4", @"Sign in")];
    settle();
    [sent removeAllObjects];
    [MVFindControl(strip, @"cannot") performClick:nil];
    MVPump(0.05);
    NSTextField *field = strip.field;
    NSButton *send = MVFindControl(field.window.contentView, @"agentWhySend");
    BOOL ready = field && send.enabled && !sent.count;
    field.stringValue = why;
    [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:field];
    [send performClick:nil];
    MVPumpUntil(1, ^BOOL {
      return !strip.field;
    });
    MVCheck([NSString stringWithFormat:@"asked: I Can't… asks why, and sends %@%@", why.length ? @"it" : @"no word where none is given", in], ready && !strip.field && [sent isEqual:(@[@{@"op": @"done", @"id": @"r4", @"cannot": why}])] && !seen(strip, @"cannot"), sent.description);
  }
  // its time is up while the person writes why
  [stage handle:@"banner" message:@{}];
  [stage handle:@"banner" message:asking(@"r5", @"Sign in")];
  settle();
  [MVFindControl(strip, @"cannot") performClick:nil];
  MVPump(0.05);
  BOOL stood = strip.field != nil;
  [stage handle:@"banner" message:@{}];
  MVPumpUntil(1, ^BOOL {
    return !strip.field;
  });
  MVCheck([@"asked: over while its why is written, the field goes with it" stringByAppendingString:in], stood && !strip.field, nil);
}

/// At the least a window is wide who asks is said whole, with both answers beside it.
static void checkNarrow(MVStage *stage, MVWindow *window, NSString *in) {
  MVAgentStrip *strip = window.agentStrip;
  [window.nsWindow setContentSize:NSMakeSize(380, 700)];
  [stage handle:@"banner" message:asking(@"r6", kLong)];
  MVPump(0.05);
  [strip layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVWordsCut(strip, strip, cut);
  for (NSString *name in @[@"cannot", @"done", @"agentWords"])
    if (!seen(strip, name)) [cut addObject:name];
  BOOL said = leftOver(strip) <= 0.5 || NSHeight(pageOf(strip).frame) > 6 * MVLineHeight([NSFont systemFontOfSize:12]);
  double needs = ceil([strip.title sizeWithAttributes:@{NSFontAttributeName: [NSFont systemFontOfSize:13 weight:NSFontWeightSemibold]}].width), has = NSWidth(MVFindControl(strip, @"agentWords").frame);
  MVCheck([@"asked: at the least a window is wide who asks is whole, what it asks too, and both answers stand" stringByAppendingString:in], !cut.count && said && has >= needs && NSMinY(deviceIn(window)) >= NSMaxY(strip.frame), [NSString stringWithFormat:@"%@, %.0f for %.0f", [cut componentsJoinedByString:@", "], has, needs]);
  // an agent whose client gave no name, and one with a long name
  [stage handle:@"banner" message:@{}];
  [stage handle:@"agent" message:@{@"driving": @YES}];
  NSMutableArray<NSString *> *titles = [NSMutableArray array];
  for (NSString *client in @[@"", @"Acme Agent for the Teams of Two Offices"]) {
    NSMutableDictionary *asks = [asking([@"r9" stringByAppendingString:client], @"Sign in") mutableCopy];
    asks[@"client"] = client.length ? client : nil;
    [stage handle:@"banner" message:asks];
    MVPump(0.05);
    [strip layoutSubtreeIfNeeded];
    MVWordsCut(strip, strip, cut);
    if ([(id<MVFitsWords>)MVFindControl(strip, @"agentWords") cut]) [cut addObject:strip.title];
    [titles addObject:[NSString stringWithFormat:@"%@ %.0f", strip.title, NSHeight(strip.frame)]];
  }
  double line = MVLineHeight([NSFont systemFontOfSize:13 weight:NSFontWeightSemibold]);
  NSArray<NSString *> *want = @[[MVWord(@"An agent needs you") stringByAppendingString:@" 48"], [NSString stringWithFormat:@"%@ %.0f", MVFormat(@"%@ needs you", @[@"Acme Agent for the Teams of Two Offices"]), 48 + line]];
  MVCheck([@"asked: one with no name is an agent, and a long name has a second line" stringByAppendingString:in], !cut.count && [titles isEqual:want], [NSString stringWithFormat:@"%@ cut %@", [titles componentsJoinedByString:@" | "], [cut componentsJoinedByString:@", "]]);
  [stage handle:@"banner" message:@{}];
}

void MVCheckAsked(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSString *in = turkish.boolValue ? @", in Turkish" : @"";
    MVStage *stage = [[MVStage alloc] initNamed:@"asked" room:nil windowless:NO];
    stage.behind = YES;
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"asked",
                        @"look": @{@"controls": @[@"home"]}}];
    [stage setValue:window forKey:@"_window"];
    NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
    MVTapEmits(^(NSDictionary *message) {
      if ([@[@"control", @"done"] containsObject:message[@"op"]]) [sent addObject:message];
    });
    [window setStatus:@{@"state": @"live"}];
    [window setPicture:CGSizeMake(1320, 2868)];
    [window.nsWindow setContentSize:NSMakeSize(1000, 800)];
    MVPump(0.1);
    checkSaid(stage, window, in);
    checkLongest(stage, window, in);
    checkAnswers(stage, window, sent, in);
    checkNarrow(stage, window, in);
    MVTapEmits(nil);
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
}
