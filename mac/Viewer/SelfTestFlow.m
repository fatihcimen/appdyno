// The Flow pane and what a click does there: what a window draws of a recording and an element, with no device.
#import "SelfTest.h"
#import "Window.h"
#import "Words.h"

/// A step chosen in the list is named in a field under it: what the pane asks, with the file it shows where it shows one.
static void checkNaming(MVFlowPane *pane) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  MVList *steps = [pane valueForKey:@"_steps"];
  NSTextField *field = [pane valueForKey:@"_name"];
  MVCheck(@"flow: with no step chosen there is no name to write", field.superview.hidden, nil);
  [steps selectKey:@"2"];
  MVCheck(@"flow: a step chosen has a field for its name", !field.superview.hidden && [field.stringValue isEqual:@""], field.stringValue);
  field.stringValue = @"checkout.submit";
  [(NSButton *)MVFindControl(pane, @"nameStep") performClick:nil];
  NSDictionary *asked = sent.lastObject;
  MVCheck(@"flow: Name Step asks for that step by its number, in the recording", [asked[@"name"] isEqual:@"nameStep"] && [asked[@"step"] isEqual:@2] && [asked[@"as"] isEqual:@"checkout.submit"] && !asked[@"file"], asked.description);
  [pane show:@{@"on": @YES,
               @"starting": @NO,
               @"lines": @[@"launch", @"tap id=submit as=checkout.submit", @"tap x=1 y=2 !coordinates", @"type \"Ada\""],
               @"look": @[]}];
  MVCheck(@"flow: the step named stays chosen as the next lines come", [steps.selected.key isEqual:@"2"] && [field.stringValue isEqual:@"checkout.submit"], field.stringValue);
  [pane show:@{@"on": @NO,
               @"starting": @NO,
               @"file": @"/x/a b.flow",
               @"lines": @[@"launch", @"tap id=submit as=checkout.submit", @"tap id=send as=checkout.send"],
               @"look": @[]}];
  [steps selectKey:@"3"];
  MVCheck(@"flow: a named step's field holds its name", [field.stringValue isEqual:@"checkout.send"], field.stringValue);
  [field sendAction:field.action to:field.target];
  asked = sent.lastObject;
  MVCheck(@"flow: once saved, a name goes to the file the pane shows", [asked[@"step"] isEqual:@3] && [asked[@"file"] isEqual:@"/x/a b.flow"] && [asked[@"as"] isEqual:@"checkout.send"], asked.description);
  MVTapEmits(nil);
}

void MVCheckFlow(void) {
  id target = NSNull.null;
  MVFlowPane *pane = [[MVFlowPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 600) target:target];
  MVCheck(@"flow: its record button is the table's", MVFindControl(pane, @"recordFlow") != nil, nil);
  MVCheck(@"flow: a click touches the device until a person says otherwise", pane.clickDoes == nil, nil);
  // its column starts where the pane's title does, as every other pane's, and an empty list of steps says what to do
  [pane layoutSubtreeIfNeeded];
  NSView *record = MVFindControl(pane, @"recordFlow");
  NSTextField *naming = [pane valueForKey:@"_naming"];
  double left = NSMinX([record convertRect:record.bounds toView:pane]);
  NSView *steps = [pane valueForKey:@"_steps"];
  MVCheck(@"flow: its column stands at the pane's edge, and no steps yet says how to make them", left < 0.5 && !naming.hidden && steps.hidden && [naming.stringValue isEqual:MVWord(@"No steps yet. Press Record, then click the device: each click is a step here.")], [NSString stringWithFormat:@"%.1f from the edge; list %@; %@ %@", left, steps.hidden ? @"hidden" : @"shown", naming.hidden ? @"hidden" : @"shown", naming.stringValue]);
  [pane chooseClick:@"copy"];
  MVCheck(@"flow: a click can copy", [pane.clickDoes isEqual:@"copy"], nil);
  [pane chooseClick:@"assert"];
  MVCheck(@"flow: a click can assert", [pane.clickDoes isEqual:@"assert"], nil);

  [pane show:@{@"on": @YES,
               @"starting": @NO,
               @"lines": @[@"launch", @"tap id=submit", @"tap x=1 y=2 !coordinates"],
               @"look": @[@"step 3: coordinates"]}];
  MVCheck(@"flow: the button stops what is recording", [pane.recordTitle isEqual:@"Stop"], pane.recordTitle);
  MVCheck(@"flow: each step has its row", pane.rows.count == 3 && [pane.rows[1].title isEqual:@"tap id=submit"], nil);
  MVCheck(@"flow: a step to look at says why, in words as well as a colour", [pane.rows[2].detail isEqual:@"coordinates"] && [pane.rows[2].symbol isEqual:@"exclamationmark.triangle.fill"], pane.rows[2].detail);
  checkNaming(pane);
  [pane show:@{@"on": @NO,
               @"starting": @YES,
               @"lines": @[]}];
  MVCheck(@"flow: a start can't be pressed twice", ![pane.recordTitle isEqual:@"Record"], pane.recordTitle);

  [pane showElement:@{@"role": @"button",
                      @"label": @"Send",
                      @"ref": @"@k3f9",
                      @"id": @"submit",
                      @"tap": @"tap id=submit",
                      @"contrast": @[@"text contrast 2.1:1"]}];
  NSString *shown = pane.elementShown;
  MVCheck(@"flow: an element says its role, words, ref and id", [shown containsString:@"button Send"] && [shown containsString:@"@k3f9"] && [shown containsString:@"id submit"], shown);
  MVCheck(@"flow: an element says what a click writes, and its contrast", [shown containsString:@"tap id=submit"] && [shown containsString:@"2.1:1"], shown);
  [pane showElement:@{@"role": @"text",
                      @"label": @"",
                      @"ref": @"@a",
                      @"tap": @"tap x=1 y=2",
                      @"contrast": @[],
                      @"contrastNote": @"Reading contrast"}];
  MVCheck(@"flow: contrast not yet read says so, and is no pass", [pane.elementShown containsString:@"Reading contrast"], pane.elementShown);
  [pane showElement:@{@"tap": @"tap x=1 y=2 !coordinates"}];
  MVCheck(@"flow: a place nothing names says a click there is coordinates", [pane.elementShown containsString:@"coordinates"], pane.elementShown);

  NSRect mark = MVMarkFrame(@{@"x": @0.1,
                              @"y": @0.2,
                              @"w": @0.5,
                              @"h": @0.25},
                            CGSizeMake(200, 400));
  MVCheck(@"flow: a mark stands from the picture's top", fabs(mark.origin.x - 20) < 0.01 && fabs(mark.origin.y - 220) < 0.01 && fabs(mark.size.height - 100) < 0.01, NSStringFromRect(mark));

  NSPasteboard *board = [NSPasteboard pasteboardWithUniqueName];
  MVCopyText(@"id=submit", board);
  MVCheck(@"flow: what is copied is on the pasteboard", [[board stringForType:NSPasteboardTypeString] isEqual:@"id=submit"], nil);
  [board releaseGlobally];
}
