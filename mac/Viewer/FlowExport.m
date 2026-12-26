// The Flow pane's Export menu, beside Show in Finder once a flow is saved: the flow as Maestro YAML, written by the
// agent's own export to a file a person names; and the line that runs it in CI, copied.
#import "FlowPane.h"
#import "Inspector.h"
#import "Place.h"
#import "Words.h"

MVSymbolButton *MVFlowExportMenu(id target) {
  // the share symbol, as Show in Finder beside it is a symbol: a click opens its menu under it
  MVSymbolButton *button = [MVSymbolButton buttonNamed:@"flowExport" symbol:@"square.and.arrow.up" size:14 label:@"Exports the saved flow, or copies the command that runs it in CI" target:target action:@selector(openExport:)];
  button.accessibilityLabel = MVWord(@"Export");
  button.accessibilityRole = NSAccessibilityMenuButtonRole;
  // the least a pointer is sure to land on, its symbol in the middle of it
  [button.widthAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  [button.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  button.menu = [NSMenu new];
  NSMenuItem *yaml = [button.menu addItemWithTitle:MVWord(@"Export as Maestro YAML…") action:@selector(exportYaml:) keyEquivalent:@""];
  yaml.target = target;
  yaml.representedObject = @"flowExportYaml";
  NSMenuItem *ci = [button.menu addItemWithTitle:MVWord(@"Copy CI Command") action:@selector(copyCI:) keyEquivalent:@""];
  ci.target = target;
  ci.representedObject = @"flowCopyCI";
  ci.toolTip = MVWord(@"Copies the command that runs this flow in CI");
  return button;
}

void MVFlowOpenMenu(NSButton *button) {
  // a menu kept off every screen would open on a person's: a window kept behind opens none, and its items are chosen by name
  if (MVPlaceIsBehind()) return MVOpenOutside(@"export menu");
  [button.menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, NSHeight(button.bounds) + 4) inView:button];
}

void MVFlowPickYaml(NSWindow *window, NSString *flow, void (^then)(NSString *file)) {
  NSSavePanel *panel = NSSavePanel.savePanel;
  panel.directoryURL = [NSURL fileURLWithPath:flow.stringByDeletingLastPathComponent];
  panel.nameFieldStringValue = [flow.lastPathComponent.stringByDeletingPathExtension stringByAppendingPathExtension:@"yaml"];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"yaml", @"yml"];
#pragma clang diagnostic pop
  [panel beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL.path) then(panel.URL.path);
                }];
}
