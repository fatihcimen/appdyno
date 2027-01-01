// The line of when a capture's requests came, over the Network window's list: where it stands and where not, what it
// counts, a stretch of time drawn on it by the pointer and by the keys, and that stretch as a chip of the conditions.
#import "NetworkPane.h"
#import "NetworkSpread.h"
#import "NetworkWhere.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static const double kFrom = 1797760800000;

/// A list told with its whole capture counted: ten stretches of a second, those of the fourth and the ninth busy.
static NSDictionary *told(NSUInteger many, double from) {
  NSMutableArray *entries = [NSMutableArray array];
  for (NSUInteger i = 1; i <= many; i++) [entries addObject:MVNetworkRequest((int)i, @"GET", @"https://api.test/a", i % 9 ? 200 : 500, 5)];
  NSMutableDictionary *all = [MVNetworkProbing(entries) mutableCopy];
  all[@"counts"] = @{@"total": @(many),
                     @"failed": @3,
                     @"spread": @{@"from": @(from), @"step": @1000, @"all": @[@1, @0, @2, @20, @1, @0, @0, @3, @12, @1], @"bad": @[@0, @0, @0, @1, @0, @0, @0, @0, @2, @0]}};
  return all;
}

static MVNetworkSpread *lineOf(MVNetworkPane *pane) {
  return [pane valueForKey:@"_spread"];
}

/// The middle of a stretch, in the window.
static NSPoint at(MVNetworkSpread *line, NSUInteger i) {
  NSRect bar = [line stretch:i];
  return [line convertPoint:NSMakePoint(NSMidX(bar), NSMidY(bar)) toView:nil];
}

/// What is asked goes on a later pass, which a Mac with its cores taken comes to after a while.
static void asked(NSMutableArray<NSDictionary *> *finds, dispatch_block_t act) {
  NSUInteger had = finds.count;
  act();
  MVPumpUntil(2, ^BOOL {
    return finds.count > had;
  });
}

static void drag(MVNetworkSpread *line, NSMutableArray<NSDictionary *> *finds, NSUInteger from, NSUInteger to) {
  NSEvent * (^event)(NSEventType, NSPoint) = ^(NSEventType type, NSPoint point) {
    return [NSEvent mouseEventWithType:type location:point modifierFlags:0 timestamp:0 windowNumber:line.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  };
  asked(finds, ^{
    [line mouseDown:event(NSEventTypeLeftMouseDown, at(line, from))];
    if (to != from) [line mouseDragged:event(NSEventTypeLeftMouseDragged, at(line, to))];
    [line mouseUp:event(NSEventTypeLeftMouseUp, at(line, to))];
  });
}

static void key(MVNetworkSpread *line, NSMutableArray<NSDictionary *> *finds, unichar c, NSEventModifierFlags flags) {
  NSString *said = [NSString stringWithCharacters:&c length:1];
  asked(finds, ^{
    [line keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:flags timestamp:0 windowNumber:line.window.windowNumber context:nil characters:said charactersIgnoringModifiers:said isARepeat:NO keyCode:0]];
  });
}

static NSDictionary *stretch(NSUInteger from, NSUInteger to) {
  return @{@"from": @(kFrom + 1000 * (double)from),
           @"to": @(kFrom + 1000 * (double)to + 999)};
}

static BOOL asks(NSDictionary *_Nullable find, NSDictionary *_Nullable range) {
  NSDictionary *where = find[@"where"];
  return range ? [where[@"from"] isEqual:range[@"from"]] && [where[@"to"] isEqual:range[@"to"]] : find && !where;
}

static void checkDrawn(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *finds) {
  MVNetworkSpread *line = lineOf(pane);
  MVNetworkWhereBar *bar = [pane valueForKey:@"_conditions"];
  drag(line, finds, 2, 4);
  NSDictionary *first = finds.lastObject;
  NSView *chip = MVFindNamed(bar, @"networkWhereRange");
  BOOL stands = !bar.hidden && chip && !chip.hidden && MVFindNamed(bar, @"networkWhereKeep").hidden && MVFindNamed(bar, @"networkWhereAny").hidden;
  MVCheck(@"density: a stretch drawn on it narrows the whole capture to it, as a chip that takes it away", asks(first, stretch(2, 4)) && stands, [NSString stringWithFormat:@"%@ %d %@", first, stands, [(NSButton *)chip title]]);
  drag(line, finds, 4, 2);
  drag(line, finds, 8, 8);
  NSDictionary *one = finds.lastObject;
  drag(line, finds, 8, 8);
  MVCheck(@"density: a click takes the one stretch under it, and a second click lets it go", asks(one, stretch(8, 8)) && asks(finds.lastObject, nil) && bar.hidden, [NSString stringWithFormat:@"%@ %@", one, finds.lastObject]);
  // a stretch with none in it has no bar to hit: the one right beside it is meant
  drag(line, finds, 1, 1);
  MVCheck(@"density: a click where no request came takes the nearest that has one", asks(finds.lastObject, stretch(0, 0)) || asks(finds.lastObject, stretch(2, 2)), [finds.lastObject description]);
  void (^clear)(void) = ((MVScopeMenu *)chip).onClear;
  if (clear) clear();
  MVPump(0.05);
  MVCheck(@"density: its chip's mark lets it go", asks(finds.lastObject, nil), [finds.lastObject description]);
}

static void checkKeys(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *finds) {
  MVNetworkSpread *line = lineOf(pane);
  key(line, finds, NSLeftArrowFunctionKey, 0);
  NSDictionary *last = finds.lastObject;
  key(line, finds, NSLeftArrowFunctionKey, 0);
  NSDictionary *before = finds.lastObject;
  key(line, finds, NSLeftArrowFunctionKey, NSEventModifierFlagShift);
  NSDictionary *both = finds.lastObject;
  NSString *heard = [line accessibilityValue];
  key(line, finds, 27, 0);
  MVCheck(@"density: by the keys an arrow takes a stretch and the next one, Shift adds, and Esc lets go", asks(last, stretch(9, 9)) && asks(before, stretch(8, 8)) && asks(both, stretch(7, 8)) && asks(finds.lastObject, nil), [NSString stringWithFormat:@"%@ %@ %@", last, before, both]);
  NSString *whole = [line accessibilityValue];
  BOOL steps = [line.accessibilityRole isEqual:NSAccessibilitySliderRole] && [line accessibilityPerformDecrement];
  MVPump(0.05);
  MVCheck(@"density: it says to a screen reader what stands in it, and steps as a slider does", [heard hasSuffix:@"15 requests, 2 problems"] && [whole hasSuffix:@"40 requests, 3 problems"] && steps && asks(finds.lastObject, stretch(9, 9)), [NSString stringWithFormat:@"%@ | %@ %d %@", heard, whole, steps, finds.lastObject]);
}

void MVCheckNetworkSpread(void) {
  NSMutableArray<NSDictionary *> *finds = [NSMutableArray array];
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"networkFind"]) [finds addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 760)];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://api.test/a", 200, 5)])];
  MVNetworkSpread *line = lineOf(pane);
  BOOL few = line.hidden;
  [pane show:told(40, kFrom)];
  MVPump(0.05);
  [pane.home layoutIfNeeded];
  MVCheck(@"density: it stands over a list of some length, and over no few", few && !line.hidden && NSHeight(line.frame) < 40, NSStringFromRect(line.frame));
  checkDrawn(pane, finds);
  checkKeys(pane, finds);
  // another capture, and a list begun again, have nothing of that time
  [pane show:told(40, kFrom + 3600000)];
  MVPump(0.05);
  MVCheck(@"density: a stretch of time that the capture no longer has goes with it", asks(finds.lastObject, nil), [finds.lastObject description]);
  [pane choose:@"networkSpread"];
  BOOL away = line.hidden;
  [pane choose:@"networkSpread"];
  MVCheck(@"density: the Network menu puts it away and brings it back", away && !line.hidden, [NSString stringWithFormat:@"%d %d", away, line.hidden]);
  [pane leaveHome];
}
