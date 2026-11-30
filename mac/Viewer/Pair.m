// Two windows side by side: what this one says of the other, where it stands, and the flow both are to run; and a
// window's place in a row of them, as Side by Side lays out the devices an agent holds.
#import "Viewer.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

static const double kBetween = 12, kFromTop = 24;

NSPoint MVBesideOrigin(NSRect room, NSSize size, BOOL left) {
  double x = NSMidX(room) + (left ? -size.width - kBetween / 2 : kBetween / 2);
  return NSMakePoint(MAX(x, NSMinX(room)), NSMaxY(room) - size.height - kFromTop);
}

NSPoint MVRowOrigin(NSRect room, NSSize size, NSInteger at, NSInteger of) {
  double slot = NSWidth(room) / MAX(of, 1);
  double x = NSMinX(room) + slot * (MAX(at, 1) - 1) + MAX(0, (slot - size.width) / 2);
  return NSMakePoint(MAX(NSMinX(room), MIN(x, NSMaxX(room) - size.width)), NSMaxY(room) - size.height - kFromTop);
}

@implementation MVWindow (Pair)

- (void)setPair:(NSDictionary *)message {
  BOOL ended = [message[@"ended"] boolValue], both = [message[@"both"] boolValue];
  NSString *with = message[@"with"] ?: @"the other";
  self.line.both = both;
  self.line.failing = message[@"failing"];
  self.line.pairing = ended ? nil : both ? @"To both"
                                         : @"Here only";
  NSButton *button = [self.bar buttonNamed:@"both"];
  button.enabled = !ended;
  [self.bar paint:@"both" symbol:@"link" color:both ? MVAccent() : MVInkColor()];
  button.toolTip = MVWord(ended ? @"The other window has closed" : [NSString stringWithFormat:both ? @"Touches go here and to %@" : @"Touches stay here, and do not reach %@", with]);
  [self showState];
}

- (void)showSide {
  _side = _room ? [_room sideOf:_root] : -1;
  _sideName.hidden = _side < 0;
  if (_side < 0) return;
  if (!_sideName) {
    _sideName = MVContentText(@"", MVStyleCallout);
    _sideName.alignment = NSTextAlignmentCenter;
    _sideName.lineBreakMode = NSLineBreakByTruncatingTail;
    [_stage addSubview:_sideName];
  }
  // the room's bar speaks of one side: each says its own, a failure where the person looks, in its colour
  NSString *how = _line.failing ?: _line.pairing;
  NSString *name = _line.name ?: @"";
  // the device's name is its own, and what is said of it names the other device as it is
  _sideName.stringValue = how.length ? [NSString stringWithFormat:@"%@ · %@", name, MVSentence(how)] : name;
  _sideName.textColor = _line.failing ? MVToneColor(MVToneFailed) : MVInkColor();
  _sideName.frame = NSMakeRect(8, MAX(2, NSMinY(_frame.frame) - 24), _stage.bounds.size.width - 16, 20);
}

- (void)placeBeside {
  NSWindow *window = self.nsWindow;
  NSString *side = self.look[@"pair"];
  NSArray<NSString *> *row = [self.look[@"row"] isKindOfClass:NSString.class] ? [self.look[@"row"] componentsSeparatedByString:@"/"] : nil;
  if ((!side && row.count != 2) || self.behind) return;
  NSRect room = (window.screen ?: NSScreen.mainScreen).visibleFrame;
  [window setFrameOrigin:side ? MVBesideOrigin(room, window.frame.size, [side isEqual:@"left"]) : MVRowOrigin(room, window.frame.size, row[0].integerValue, row[1].integerValue)];
}

- (void)askJourney {
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.message = MVWord(self.look[@"pair"] ? @"A flow to run on both devices, one after the other" : @"A flow to run and measure");
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"flow"];
#pragma clang diagnostic pop
  [panel beginSheetModalForWindow:self.nsWindow
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK) MVEmitFrom(self.screenView, @{@"op": @"control", @"name": @"journey", @"file": panel.URL.path ?: @""});
                }];
}

@end
