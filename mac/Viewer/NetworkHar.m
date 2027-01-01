// A HAR file a person opens in the Network pane, a CI's or a colleague's: read by the parent, its requests stand in the
// list and the card as a capture's do, by their place in the file, cleaned as an agent reads them. It is read only: no
// rule, no request sent again, nothing copied or made of it. Closing it brings the capture's list back.
#import "NetworkPane.h"
#import "Open.h"
#import "Place.h"
#import "Recent.h"
#import "RunPage.h"
#import "Words.h"

@implementation MVNetworkPane (Har)

/// The file a person picks, anywhere on this Mac. A window kept behind opens no panel, and a test names the file.
- (void)pickHarOn:(nullable NSWindow *)window {
  if (MVPlaceIsBehind() || !window) return;
  __weak MVNetworkPane *weak = self;
  MVChooseFile(window, @"Choose a run's report or a HAR file.", MVHarKinds(), ^(NSString *file) {
    [weak take:file];
  });
}

/// A file chosen here or dropped on the window, listed in File › Open Recent as one opened from the menu is.
- (void)take:(NSString *)file {
  if (![file.pathExtension.lowercaseString isEqual:@"har"]) return MVOpenPage(file);
  [MVRecentFiles opened:file];
  [self openHar:file];
}

- (void)takeDrops {
  self.wantsLayer = YES;
  [self registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
}

/// The window's edge says that what is held over it is taken there.
- (void)ring:(BOOL)on {
  self.layer.borderColor = MVColorIn(self, MVAccent()).CGColor;
  self.layer.borderWidth = on ? 2 : 0;
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  BOOL takes = MVFileIn(sender.draggingPasteboard, MVHarKinds()) != nil;
  [self ring:takes];
  return takes ? NSDragOperationCopy : NSDragOperationNone;
}

- (void)draggingExited:(nullable id<NSDraggingInfo>)sender {
  [self ring:NO];
}

- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  [self ring:NO];
  NSString *file = MVFileIn(sender.draggingPasteboard, MVHarKinds());
  if (file) [self take:file];
  return file != nil;
}

- (void)openHar:(NSString *)file {
  _refused = nil;
  _asked = file.lastPathComponent;
  [self foot:@{@"sending": MVWord(@"Reading the HAR file")}];
  if (_fileAlone) [self layOut];
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkHar", @"file": file});
}

- (void)closeHar {
  if (_fileAlone) return [_home close];
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkHar"});
}

- (void)heardOfFile:(NSDictionary *)m {
  // a file that opened is its list; and with one open, the foot says why another does not take its place
  _refused = [m[@"ok"] boolValue] || _har ? nil : [m[@"text"] description];
  if (_refused || [m[@"ok"] boolValue]) [_answer clear];
  [self layOut];
}

/// The HAR the list holds, by its name; nil, the capture's again.
- (void)showHar:(nullable NSString *)har {
  if (!(har == _har || [har isEqual:_har])) {
    [self forgetSource];
    // nor is a new request of its app one of a file
    [_detailView leaveNew];
  }
  _har = [har copy];
}

/// The list is another source's from here on: a file, the capture a file stood over, or one begun anew. Each numbers its
/// requests from the start, so none that was listed, chosen, kept, asked for or looked for in the one before is a
/// request of it.
- (void)forgetSource {
  _askedKey = _wholeKey = _heldAsked = _messagesAsked = _writtenBeside = nil;
  _parts = nil;
  _sent = nil;
  [_detailView forget];
  [self closeRequests];
  [self forgetSearch];
  _told = _found = _past = @[];
  _pins = nil;
  _marks = nil;
  _matched = _others = nil;
  _counts = _acts = nil;
  [_list selectKey:nil];
}

/// The file's requests in the list, each read whole from it as one of a capture that keeps bodies is. What the capture
/// is doing stands as it was told, its rules and its speed with it, and what acts on it is off while the file is open:
/// a window that closes still asks first where it ends what others set.
- (void)showHarList:(NSDictionary *)m {
  [self showHar:m[@"har"]];
  _keeps = YES;
  _noteSaid = [m[@"note"] isKindOfClass:NSString.class] ? m[@"note"] : nil;
  _told = [m[@"entries"] isKindOfClass:NSArray.class] ? m[@"entries"] : @[];
  _found = @[];
  _matched = _others = nil;
  _counts = nil;
  [self takeSpread:m];
  [self takePins:m];
  _total = _told.count;
  _latest = 0;
  [self showTold];
  // words that narrowed the list before it are looked for in the file's requests too
  [self seek];
}

@end
