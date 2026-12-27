// The Push form's fields of lines as a person types in them, by real keys: Return begins a line in Body and Data and the
// field grows with it, its name on the line of its first; ⌘Return sends from any field, and begins no line where nothing
// can be sent.
#import "Choices.h"
#import "SelfTest.h"
#import "SendPanel.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

/// What a simulator takes for the app in front: an alert, its body and data among its fields.
static NSDictionary *typesSaid(void) {
  return @{@"op": @"answer",
           @"name": @"push",
           @"app": @"dev.app",
           @"asked": @"",
           @"apps": @[@{@"id": @"dev.app", @"name": @"Shop"}],
           @"types": @[@{@"type": @"alert",
                         @"route": @"simctl push",
                         @"fields": @[@"title", @"body", @"data"],
                         @"template": @"{}"}]};
}

/// Return as AppKit gives it: with Command, to the window's key equivalents first, then to what has the keyboard.
static void pressReturn(NSWindow *window, NSEventModifierFlags flags) {
  NSEvent *key = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:flags timestamp:0 windowNumber:window.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:kVK_Return];
  if (!(flags & NSEventModifierFlagCommand) || ![window performKeyEquivalent:key]) [window sendEvent:key];
  MVPump(0.1);
}

/// Words typed where the keyboard is, as keys type them.
static void typeIn(NSWindow *window, NSString *words) {
  id editing = window.firstResponder;
  if ([editing isKindOfClass:NSTextView.class]) [(NSTextView *)editing insertText:words replacementRange:((NSTextView *)editing).selectedRange];
  MVPump(0.05);
}

/// What a field holds while it is edited, else what it holds.
static NSString *heldIn(NSTextField *field) {
  return field.currentEditor ? field.currentEditor.string : field.stringValue;
}

/// How far the first line of a field's name stands from its field's first line, in points.
static CGFloat offLine(NSTextField *field, NSView *pane) {
  NSGridView *form = [pane valueForKey:@"_form"];
  NSGridCell *at = [form cellForView:field.superview];
  NSView *name = [form cellAtColumnIndex:0 rowIndex:[form indexOfRow:at.row]].contentView;
  CGFloat fieldLine = NSMinY([field convertRect:field.bounds toView:nil]) + NSHeight(field.bounds) - field.firstBaselineOffsetFromTop;
  CGFloat nameLine = NSMinY([name convertRect:name.bounds toView:nil]) + NSHeight(name.bounds) - name.firstBaselineOffsetFromTop;
  return fabs(fieldLine - nameLine);
}

void MVCheckPushLines(void) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVWindow *window = MVPushWindow(sent);
  MVPushPane *pane = window.inspector.push;
  [pane show:typesSaid()];
  NSWindow *panel = pane.window;
  [panel layoutIfNeeded];
  NSDictionary<NSString *, NSTextField *> *inputs = [pane valueForKey:@"_inputs"];
  NSMutableArray<NSNumber *> *high = [NSMutableArray array];
  for (NSString *name in @[@"title", @"body", @"data"]) [high addObject:@(NSHeight(inputs[name].superview.frame))];
  MVCheck(@"push: a field of lines with one line stands as tall as a field of one line", [NSSet setWithArray:high].count == 1, [high componentsJoinedByString:@", "]);
  NSTextField *body = inputs[@"body"], *data = inputs[@"data"];
  NSView *plate = body.superview;
  CGFloat one = NSHeight(plate.frame);
  [sent removeAllObjects];
  [panel makeFirstResponder:body];
  typeIn(panel, @"It has shipped");
  pressReturn(panel, 0);
  typeIn(panel, @"Order 42");
  [panel layoutIfNeeded];
  NSString *held = heldIn(body);
  MVCheck(@"push: Return in Body begins a line and sends nothing", [held isEqual:@"It has shipped\nOrder 42"] && !sent.count, [NSString stringWithFormat:@"%@ | %@", held, sent]);
  MVCheck(@"push: and Body grows with its lines, its name on the line of its first", NSHeight(plate.frame) > one + 8 && offLine(body, pane) < 1.5, [NSString stringWithFormat:@"%.0f then %.0f high, name %.1f off", one, NSHeight(plate.frame), offLine(body, pane)]);
  [panel makeFirstResponder:data];
  typeIn(panel, @"order=42");
  pressReturn(panel, 0);
  typeIn(panel, @"kind=shipped");
  MVCheck(@"push: Data takes Return as a new line too, a key a line", [heldIn(data) isEqual:@"order=42\nkind=shipped"] && !sent.count, heldIn(data));
  NSButton *go = (NSButton *)MVFindControl(panel.contentView, @"pushGo");
  pressReturn(panel, NSEventModifierFlagCommand);
  NSDictionary *args = sent.lastObject[@"args"];
  NSDictionary *wanted = @{@"app": @"dev.app",
                           @"type": @"alert",
                           @"body": @"It has shipped\nOrder 42",
                           @"data": @{@"order": @"42", @"kind": @"shipped"}};
  MVCheck(@"push: ⌘Return in a field of lines sends what the form holds, each line whole", sent.count == 1 && [args isEqual:wanted] && !go.enabled, args.description);
  pressReturn(panel, NSEventModifierFlagCommand);
  MVCheck(@"push: ⌘Return while Send waits for its answer sends nothing and begins no line", sent.count == 1 && [heldIn(data) isEqual:@"order=42\nkind=shipped"], heldIn(data));
  MVCheck(@"push: Send and the fields of lines say what Return and ⌘Return do", [go.toolTip isEqual:MVWord(@"Sends the push: ⌘Return in any field, Return in a one-line one")] && [body.toolTip isEqual:MVWord(@"Return begins a new line; ⌘Return sends")], go.toolTip);
  // the text's size a person chose reaches the open pane: Body, Data and the payload grow, a line's field keeps its own
  NSTextView *payload = [pane valueForKey:@"_payload"];
  CGFloat small = body.font.pointSize, json = payload.font.pointSize;
  MVSetPaneText(MVPaneTextLarge);
  [panel layoutIfNeeded];
  NSString *sizes = [NSString stringWithFormat:@"body %.0f, data %.0f, payload %.0f, title %.0f", body.font.pointSize, data.font.pointSize, payload.font.pointSize, inputs[@"title"].font.pointSize];
  BOOL grown = body.font.pointSize == small * 2 && data.font.pointSize == small * 2 && payload.font.pointSize == json * 2 && inputs[@"title"].font.pointSize == small && NSHeight(plate.frame) > one * 1.5;
  MVSetPaneText(MVPaneTextSmall);
  MVCheck(@"push: the text's size chosen reaches Body, Data and the payload of the open pane, and not Title", grown && body.font.pointSize == small, sizes);
  [window leave];
}
