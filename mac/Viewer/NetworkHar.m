// A HAR file a person opens in the Network pane, a CI's or a colleague's: read by the parent, its requests stand in the
// list and the card as a capture's do, by their place in the file, cleaned as an agent reads them. It is read only: no
// rule, no request sent again, nothing copied or made of it. Closing it brings the capture's list back.
#import "NetworkPane.h"
#import "Open.h"
#import "Place.h"
#import "RunPage.h"
#import "Words.h"

@implementation MVNetworkPane (Har)

/// The file a person picks, anywhere on this Mac. A window kept behind opens no panel, and a test names the file.
- (void)pickHarOn:(nullable NSWindow *)window {
  if (MVPlaceIsBehind() || !window) return;
  __weak MVNetworkPane *weak = self;
  MVChooseFile(window, @"Choose a run's report or a HAR file.", @[@"html", @"har"], ^(NSString *file) {
    if ([file.pathExtension.lowercaseString isEqual:@"har"]) [weak openHar:file];
    else MVOpenPage(file);
  });
}

- (void)openHar:(NSString *)file {
  [self foot:@{@"sending": MVWord(@"Reading the HAR file")}];
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkHar", @"file": file});
}

- (void)closeHar {
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkHar"});
}

/// The HAR the list holds, by its name; nil, the capture's again. A request of one file is no request of another, nor
/// of the capture, so what was asked of the one before is forgotten.
- (void)showHar:(nullable NSString *)har {
  if (!(har == _har || [har isEqual:_har])) {
    _askedKey = _wholeKey = nil;
    _parts = nil;
    [_detailView forget];
    [self closeRequests];
  }
  _har = [har copy];
  if (!_har) _state.lineBreakMode = NSLineBreakByTruncatingTail;
}

/// The file's requests in the list, each read whole from it as one of a capture that keeps bodies is. What the capture
/// is doing stands as it was told, its rules and its speed with it, and what acts on it is off while the file is open:
/// a window that closes still asks first where it ends what others set.
- (void)showHarList:(NSDictionary *)m {
  [self showHar:m[@"har"]];
  // the file's name is the person's, and where the row has no room for it, it is cut in its middle: said whole here
  _state.lineBreakMode = NSLineBreakByTruncatingMiddle;
  _state.toolTip = _har;
  _keeps = YES;
  _told = [m[@"entries"] isKindOfClass:NSArray.class] ? m[@"entries"] : @[];
  _found = @[];
  _matched = nil;
  _counts = nil;
  _total = _told.count;
  _latest = 0;
  [self showTold];
}

@end
