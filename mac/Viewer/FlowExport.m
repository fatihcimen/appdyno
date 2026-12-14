// The Flow pane's Export menu, beside Show in Finder once a flow is saved: the flow as Maestro YAML, written by the
// agent's own export to a file a person names; and the line that runs it in CI, copied.
#import "FlowPane.h"
#import "Words.h"

NSPopUpButton *MVFlowExportMenu(id target) {
  NSPopUpButton *button = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:YES];
  button.identifier = @"flowExport";
  button.bordered = NO;
  button.accessibilityLabel = MVWord(@"Export");
  button.toolTip = MVWord(@"Exports the saved flow as Maestro YAML, or copies the command that runs it in CI");
  // a pull-down's first item is its title: the share symbol, as Show in Finder beside it is a symbol
  NSMenuItem *title = [button.menu addItemWithTitle:@"" action:nil keyEquivalent:@""];
  NSImageSymbolConfiguration *size = [NSImageSymbolConfiguration configurationWithPointSize:14 weight:NSFontWeightRegular];
  title.image = [[NSImage imageWithSystemSymbolName:@"square.and.arrow.up" accessibilityDescription:MVWord(@"Export")] imageWithSymbolConfiguration:size];
  NSMenuItem *yaml = [button.menu addItemWithTitle:MVWord(@"Export as Maestro YAML…") action:@selector(exportYaml:) keyEquivalent:@""];
  yaml.target = target;
  yaml.representedObject = @"flowExportYaml";
  NSMenuItem *ci = [button.menu addItemWithTitle:MVWord(@"Copy CI Command") action:@selector(copyCI:) keyEquivalent:@""];
  ci.target = target;
  ci.representedObject = @"flowCopyCI";
  ci.toolTip = MVWord(@"Copies the command that runs this flow in CI");
  return button;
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
