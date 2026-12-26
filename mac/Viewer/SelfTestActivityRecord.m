// The AI Client pane's Record Flow: what the client does next on this device, written as a flow, said before it starts;
// while it records, what it records, its steps and its time beside Stop, the window staying on the pane. And its rows at
// the text's size a person chose.
#import "Activity.h"
#import "Choices.h"
#import "Outline.h"
#import "Poke.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// The parent's word that a recording runs, begun `ago` seconds before now with `steps` steps; or that none does.
static NSDictionary *recording(BOOL on, double ago, NSUInteger steps) {
  NSMutableArray *said = [NSMutableArray array];
  for (NSUInteger i = 0; i < steps; i++) [said addObject:@{@"says": @[@"Tap “%@”", @"Send"]}];
  if (!on) return @{@"op": @"flow",
                    @"on": @NO,
                    @"starting": @NO,
                    @"lines": @[]};
  return @{@"op": @"flow",
           @"on": @YES,
           @"starting": @NO,
           @"lines": @[],
           @"steps": said,
           @"since": @((MVNow().timeIntervalSince1970 - ago) * 1000)};
}

static MVWindow *windowOn(NSInteger pane) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"record",
                      @"look": @{@"controls": @[@"home"]}}];
  [window showPane:pane];
  return window;
}

void MVCheckActivityRecord(void) {
  MVWindow *window = windowOn(MVPaneActivity);
  MVActivityPane *pane = window.inspector.activity;
  MVPumpUntil(1, ^BOOL {
    return pane.window != nil;
  });
  NSButton *record = (NSButton *)MVFindControl(pane, @"recordFlow");
  NSTextField *said = [pane valueForKey:@"_recording"];
  [window.nsWindow layoutIfNeeded];
  NSRect at = [record convertRect:record.bounds toView:pane];
  // it stood in bold over the list the pane is for, three lines of words beside it
  MVCheck(@"activity: Record Flow stands at the pane's foot, trailing, and what it records is under the pointer", [record.title isEqual:MVWord(@"Record Flow")] && !said.stringValue.length && [record.toolTip isEqual:MVWord(@"Records what the client does next on this device")] && NSMinY(at) < 4 && NSMaxX(at) > NSWidth(pane.bounds) - 2, [NSString stringWithFormat:@"%@ in %@: %@", NSStringFromRect(at), NSStringFromRect(pane.bounds), said.stringValue]);
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  MVClickControl(window.nsWindow, record, @"recordFlow");
  MVPumpUntil(1, ^BOOL {
    return sent.count > 0;
  });
  MVTapEmits(nil);
  MVCheck(@"activity: a real click on it asks the parent to record, as the toolbar's does", [sent.lastObject[@"op"] isEqual:@"control"] && [sent.lastObject[@"name"] isEqual:@"recordFlow"], sent.description);
  [window showFlow:recording(YES, 65, 2)];
  NSString *counted = [NSString stringWithFormat:@"%@ · 1:05", MVFormat(@"Recording this device: %@ steps", @[@"2"])];
  MVCheck(@"activity: while it records the window stays on the pane, which says what it records, its steps and its time beside Stop", window.inspector.chosen == MVPaneActivity && [record.title isEqual:MVWord(@"Stop")] && [said.stringValue isEqual:counted], [NSString stringWithFormat:@"pane %ld, %@: %@", (long)window.inspector.chosen, record.title, said.stringValue]);
  [window showFlow:recording(NO, 0, 0)];
  MVCheck(@"activity: and stopped, it offers Record Flow again", [record.title isEqual:MVWord(@"Record Flow")] && !said.stringValue.length, said.stringValue);
  [window.nsWindow orderOut:nil];
  // one begun from the toolbar shows its steps in the Flow pane, and the AI Client pane made after says it as well
  MVWindow *later = windowOn(MVPaneLogs);
  [later showFlow:recording(YES, 3, 1)];
  MVActivityPane *made = later.inspector.activity;
  NSString *one = [NSString stringWithFormat:@"%@ · 0:03", MVWord(@"Recording this device: one step")];
  MVCheck(@"activity: a recording begun elsewhere shows in the Flow pane, and in the AI Client pane made after it", later.inspector.chosen == MVPaneFlow && [((NSButton *)MVFindControl(made, @"recordFlow")).title isEqual:MVWord(@"Stop")] && [[[made valueForKey:@"_recording"] stringValue] isEqual:one], [[made valueForKey:@"_recording"] stringValue]);
  [later showFlow:recording(NO, 0, 0)];
  [later.nsWindow orderOut:nil];
}

void MVCheckActivitySize(void) {
  MVWindow *window = windowOn(MVPaneActivity);
  MVActivityPane *pane = window.inspector.activity;
  [window addActivity:@{@"calls": @[@{@"at": @0,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tapped Next"}]}];
  MVPumpUntilLines(pane, 1);
  MVOutline *outline = [pane valueForKey:@"_outline"];
  CGFloat small = outline.rowHeight;
  MVSetPaneText(MVPaneTextLarge);
  CGFloat large = outline.rowHeight;
  MVSetPaneText(MVPaneTextSmall);
  MVCheck(@"activity: a row is 38 points at the panes' own text size, and taller at once in the open pane at a larger one", small == 38 && large > 50 && outline.rowHeight == 38, [NSString stringWithFormat:@"%.0f, %.0f, then %.0f", small, large, outline.rowHeight]);
  [window.nsWindow orderOut:nil];
}
