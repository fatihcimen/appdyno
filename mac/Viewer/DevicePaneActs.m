// What a person does in the Device pane: a switch turned, a choice made, a field sent or a button pressed on a row, each
// sent as `set_device` takes it; a route picked by a panel; and Restore All.
#import "DevicePane.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

@implementation MVDevicePane (Acts)

- (MVConditionRow *)rowOf:(NSControl *)control {
  NSArray<NSString *> *parts = [control.identifier componentsSeparatedByString:@":"];
  return _rows[parts.count > 1 && [parts[0] isEqual:@"condition"] ? parts[1] : parts.firstObject];
}

/// A condition to a value, as the op takes it.
- (void)set:(MVConditionRow *)row value:(NSString *)value {
  [self send:@"deviceSet" args:@{@"name": row.name, @"value": value} asked:@{@"name": row.name, @"value": value} saying:MVFormat(@"Setting %@", @[row.title])];
}

- (void)switched:(NSSwitch *)sender {
  [self set:[self rowOf:sender] value:sender.state == NSControlStateValueOn ? @"on" : @"off"];
}

- (void)chosen:(NSPopUpButton *)sender {
  [self set:[self rowOf:sender] value:sender.selectedItem.representedObject ?: @""];
}

/// A slider's value as the op takes an opacity, a dot before its two places whatever the Mac's language.
- (void)slid:(NSSlider *)sender {
  [self set:[self rowOf:sender] value:[NSString stringWithFormat:@"%.2f", sender.doubleValue]];
}

- (void)typed:(NSTextField *)sender {
  MVConditionRow *row = [self rowOf:sender];
  NSString *text = [row.field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  if (row.kind == MVRowField) return [self set:row value:text.length || ![row.name isEqual:@"proxy"] ? text : @"none"];
  if (row.kind == MVRowLocation) return [self locate:text];
  if (row.kind == MVRowCall) return [self call:text act:@"call"];
  [self message];
}

- (void)pressed:(NSButton *)sender {
  MVConditionRow *row = [self rowOf:sender];
  NSString *what = [sender.identifier componentsSeparatedByString:@":"].lastObject;
  NSString *number = [row.field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  if (row.kind == MVRowBiometric)
    [self send:@"deviceSet" args:@{@"name": @"biometric", @"value": what} asked:@{@"name": row.name, @"value": what} saying:MVWord([NSString stringWithFormat:@"Sending %@", sender.title])];
  else if (row.kind == MVRowLocation && [what isEqual:@"route"])
    [self pickRoute];
  else if (row.kind == MVRowLocation)
    [self send:@"deviceLocation" args:@{@"clear": @YES} asked:@{@"name": row.name, @"value": @"clear"} saying:MVWord(@"Setting the location")];
  else if (row.kind == MVRowCall)
    [self call:number act:what];
  else
    [self message];
}

/// A GPX route a person picks, played on the device at its own times until it is cleared or restored.
- (void)pickRoute {
  // a panel takes the keyboard, which a window kept behind never does
  if (MVPlaceIsBehind()) return MVOpenOutside(@"route panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = NO;
  panel.message = MVWord(@"Choose a route, as a GPX file");
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK)
                    [self send:@"deviceLocation" args:@{@"route": panel.URL.path} asked:@{@"name": @"location"} saying:MVWord(@"Setting the location")];
                }];
}

/// A place by its latitude and longitude, as a map writes them.
- (void)locate:(NSString *)text {
  NSArray<NSString *> *parts = [text componentsSeparatedByString:@","];
  NSNumberFormatter *number = [NSNumberFormatter new];
  number.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
  NSNumber *lat = parts.count == 2 ? [number numberFromString:[parts[0] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]] : nil;
  NSNumber *lon = parts.count == 2 ? [number numberFromString:[parts[1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]] : nil;
  if (!lat || !lon) return [self.answer show:@{@"ok": @NO, @"text": MVWord(@"Give a latitude and a longitude, such as 41.0082, 28.9784")}];
  [self send:@"deviceLocation" args:@{@"lat": lat, @"lon": lon} asked:@{@"name": @"location"} saying:MVWord(@"Setting the location")];
}

/// A call by the button pressed: one comes in from the number, is answered, or ends.
- (void)call:(NSString *)number act:(NSString *)act {
  NSString *value = [act isEqual:@"call"] ? number : [NSString stringWithFormat:@"%@ %@", act, number];
  [self send:@"deviceSet" args:@{@"name": @"call", @"value": value} asked:@{@"name": @"call", @"value": value, @"number": number} saying:MVWord([NSString stringWithFormat:@"Sending %@", _rows[@"call"].title])];
}

- (void)message {
  MVConditionRow *row = _rows[@"sms"];
  NSString *from = [row.from.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  // an empty field sends what it shows greyed, in the window's language
  NSString *words = row.field.stringValue.length ? row.field.stringValue : MVWord(@"Sent from the window");
  NSMutableDictionary *args = [NSMutableDictionary dictionaryWithDictionary:@{@"name": @"sms", @"value": words}];
  if (from.length) args[@"title"] = from;
  [self send:@"deviceSet" args:args asked:@{@"name": @"sms"} saying:MVWord([NSString stringWithFormat:@"Sending %@", row.title])];
}

/// Everything this session changed, by `set_device restore`: what another program changed stays, as it puts it back.
- (void)putBack:(id)sender {
  [self send:@"deviceRestore" args:@{} asked:@{} saying:MVWord(@"Restoring what changed")];
}

@end
