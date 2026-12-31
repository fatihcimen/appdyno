// What a test presses on a stage, as a person would: each poke handed to the part of its window it is for, a click, a
// key, a pane chosen or filled, and the device touched at a point of its picture.
#import "AgentStrip.h"
#import "AuditPane.h"
#import "NetworkPane.h"
#import "SendPanel.h"
#import "StageParts.h"
#import "ViewsPane.h"
#import "WindowParts.h"

@implementation MVStage (Poke)

- (void)poke:(NSDictionary *)m {
  if (m[@"clickOn"]) return [_window pokeClick:m[@"clickOn"]];
  if (m[@"menu"]) return [_window pokeMenu:m[@"menu"]];
  if (m[@"key"]) return [_window pokeKey:m[@"key"]];
  if (m[@"text"]) return [_window pokeText:m[@"text"]];
  if (m[@"button"]) return [_window pokeButton:m[@"button"]];
  if ([m[@"done"] boolValue]) return [_window.agentStrip finish];
  if (m[@"pane"]) return [_window showPane:[m[@"pane"] integerValue]];
  if (m[@"journey"]) return [self say:@{@"op": @"control", @"name": @"journey", @"file": m[@"journey"]}];
  if (m[@"control"]) return [_window perform:m[@"control"]];
  if (m[@"link"]) return [_window.inspector.links fill:m[@"link"] app:m[@"app"]];
  if (m[@"push"]) return [_window.inspector.push fill:m[@"push"]];
  if (m[@"design"]) return (void)[_window compareDropped:[m[@"design"] description]];
  if (m[@"pushState"]) return [self say:_window.inspector.push.state];
#ifdef MV_SELFTEST
  // the Send panel as it stands beside its window, which a snapshot of the window leaves out: the README pictures both
  if (m[@"sendPanel"]) return [self pictureSendPanel:[m[@"sendPanel"] description]];
#endif
  if ([m[@"pushPick"] isKindOfClass:NSDictionary.class]) return [self say:[_window.inspector.push pick:m[@"pushPick"]]];
  if (m[@"condition"]) return [_window.inspector.device set:m[@"condition"] to:m[@"value"] ?: @""];
  if (m[@"issue"]) return [_window.inspector.audit choose:[m[@"issue"] description]];
  // a HAR opened and a request chosen in the Network window, as a person does both
  MVNetworkPane *network = _window.inspector.network;
  if (m[@"har"]) return [network openWindowThen:^{
    [network openHar:[m[@"har"] description]];
  }];
  if (m[@"request"]) return [network openWindowThen:^{
    [network chooseRequest:[m[@"request"] description]];
  }];
  if (m[@"network"]) return [_window.inspector.network openWindow:[m[@"network"] isEqual:@"open"]];
  if ([m[@"viewsAt"] isKindOfClass:NSDictionary.class]) return [self say:[_window.inspector.views clickAt:m[@"viewsAt"]]];
  if (m[@"app"]) return [_window.inspector pokeApp:[m[@"app"] description]];
  if (m[@"click"]) return [_window chooseClick:m[@"click"]];
  double x = [m[@"x"] doubleValue], y = [m[@"y"] doubleValue];
  if ([m[@"hover"] boolValue]) return [_window pokeHoverX:x y:y];
  if (m[@"seconds"]) return [_window pokeX:x y:y toX:[(m[@"x2"] ?: m[@"x"]) doubleValue] toY:[(m[@"y2"] ?: m[@"y"]) doubleValue] seconds:[m[@"seconds"] doubleValue]];
  [_window pokeX:x y:y right:[m[@"right"] boolValue]];
}

#ifdef MV_SELFTEST
- (void)pictureSendPanel:(NSString *)file {
  NSPanel *panel = _window.inspector.send.shown ? _window.inspector.send.panel : nil;
  void (^said)(BOOL) = ^(BOOL ok) {
    [self say:@{@"op": @"snapped", @"file": file, @"ok": @(ok)}];
  };
  if (!panel) return said(NO);
  MVWriteWindowLater(panel, NSZeroRect, file, said);
}
#endif

@end
