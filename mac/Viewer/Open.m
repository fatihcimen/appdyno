// File › Open…, one panel for what the app opens, as a Mac app's ⌘O is: a run's report, a HAR file, a flow and a
// Maestro test. Each goes where it is read: a report on the run page, a HAR file in the device's Network window, a flow
// in its Flow Recording, and a Maestro test there too, as the flow the parent makes of it.
#import "Open.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Recent.h"
#import "RunPage.h"
#import "WindowParts.h"
#import "Words.h"

void MVChooseFile(NSWindow *window, NSString *message, NSArray<NSString *> *kinds, void (^chosen)(NSString *file)) {
  NSOpenPanel *panel = NSOpenPanel.openPanel;
  panel.canChooseDirectories = NO;
  panel.message = MVWord(message);
  // by extension: the types' own framework is not one the viewer is built with
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = kinds;
#pragma clang diagnostic pop
  [panel beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL.path) chosen(panel.URL.path);
                }];
}

NSString *_Nullable MVFileIn(NSPasteboard *board, NSArray<NSString *> *kinds) {
  NSArray<NSURL *> *urls = [board readObjectsForClasses:@[NSURL.class] options:@{NSPasteboardURLReadingFileURLsOnlyKey: @YES}];
  return urls.count == 1 && [kinds containsObject:urls[0].pathExtension.lowercaseString] ? urls[0].path : nil;
}

NSArray<NSString *> *MVOpenKinds(BOOL device) {
  return device ? @[@"html", @"har", @"flow", @"yaml", @"yml"] : MVHarKinds();
}

NSArray<NSString *> *MVHarKinds(void) {
  return @[@"html", @"har"];
}

NSString *MVOpenName(NSArray<NSString *> *kinds) {
  return MVWord([kinds containsObject:@"flow"] ? @"Open Report, HAR or Flow…" : @"Open HAR or Report…");
}

@implementation MVWindow (Open)

/// A window kept behind opens no panel: its test names the file.
- (void)openDocument:(id)sender {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"open panel");
  __weak MVWindow *weak = self;
  MVChooseFile(_window, @"Choose a run's report, a HAR file, a flow or a Maestro test.", MVOpenKinds(YES), ^(NSString *file) {
    [weak openFile:file];
  });
}

- (BOOL)opensFlows {
  return YES;
}

- (void)openFile:(NSString *)file {
  NSString *kind = file.pathExtension.lowercaseString;
  [MVRecentFiles opened:file];
  if ([kind isEqual:@"har"]) {
    [self showPane:MVPaneNetwork];
    MVNetworkPane *network = _inspector.network;
    return [network openWindowThen:^{
      [network openHar:file];
    }];
  }
  // read by the parent, which shows its steps as a recording's, its Replay ready
  if (![MVHarKinds() containsObject:kind]) {
    [self showPane:MVPaneFlow];
    return MVEmitFrom(_view, @{@"op": @"control", @"name": @"openFlow", @"file": file});
  }
  MVOpenPage(file);
}

@end
