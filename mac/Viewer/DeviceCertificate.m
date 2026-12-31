// The Device pane's Trust a Certificate row: a CA certificate a person picks is trusted on the device at once by
// `set_device certificate`, the op an agent calls. While one put on from here is trusted, the row says whose it is and
// wears a badge whose tip has its SHA-256, with Take Back beside it; it goes back with the rest as the device leaves the
// window. On a device appdyno puts none on, a phone, a sheet gives the steps a person takes on it instead.
#import "DeviceCertificate.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static NSString *const kSheet = @"certificate";

@implementation MVCertificateRow {
  __weak MVDevicePane *_pane;
  MVInk *_badge;
  NSTextField *_label, *_note;
  NSButton *_choose, *_capture, *_back;
  NSDictionary *_held;
  BOOL _offered, _on;
}

- (instancetype)initWithPane:(MVDevicePane *)pane {
  if ((self = [super init])) {
    _pane = pane;
    _label = MVText(@"Certificate", MVStyleBody);
    [_label setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _badge = [[MVInk alloc] initWithSymbol:@"checkmark.seal.fill" color:MVAccent() size:13];
    _badge.hidden = YES;
    [_badge.widthAnchor constraintEqualToConstant:16].active = YES;
    NSView *gap = [NSView new];
    [gap setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *line = [NSStackView stackViewWithViews:@[_label, _badge, gap]];
    line.spacing = 6;
    _choose = MVPlaceButton(@"Choose File…", @"certificateChoose", self, @selector(choose:));
    _choose.toolTip = MVWord(@"A CA certificate as PEM or DER, trusted on this device at once");
    _capture = MVPlaceButton(@"Capture's CA", @"certificateCapture", self, @selector(captureCa:));
    _capture.toolTip = MVWord(@"The CA appdyno's proxy uses for this device, to read HTTPS where trusted");
    _back = MVPlaceButton(@"Take Back", @"certificateBack", self, @selector(takeBack:));
    NSStackView *under = [NSStackView stackViewWithViews:@[_choose, _capture, _back]];
    under.spacing = 6;
    // one under another: side by side, a language of longer words cut them where scroll bars always show
    under.orientation = NSUserInterfaceLayoutOrientationVertical;
    under.alignment = NSLayoutAttributeLeading;
    _note = MVPaneNote(@"");
    MVHoldContent(_note);
    _view = MVPlaceColumn(@[line, under, _note], 4);
    [self show:@{}];
  }
  return self;
}

- (BOOL)held {
  return _held != nil;
}

- (void)enable:(BOOL)on {
  _on = on;
  _choose.enabled = _capture.enabled = on && !_held;
  _back.enabled = on && _held;
}

/// What the parent said: what is trusted from here and whether a capture's CA can be, or a certificate read to be trusted.
- (void)show:(NSDictionary *)m {
  if ([m[@"ca"] isKindOfClass:NSDictionary.class]) return [self read:m[@"ca"]];
  NSDictionary *now = [m[@"certificate"] isKindOfClass:NSDictionary.class] ? m[@"certificate"] : nil;
  if (!now && m.count) return;
  _held = [now[@"held"] isKindOfClass:NSDictionary.class] ? now[@"held"] : nil;
  _offered = [now[@"capture"] boolValue];
  _badge.hidden = !_held;
  _badge.toolTip = _held ? [NSString stringWithFormat:@"%@\nSHA-256 %@", _held[@"who"], _held[@"sha256"]] : nil;
  _choose.hidden = _held != nil;
  _capture.hidden = _held || !_offered;
  _back.hidden = !_held;
  _note.stringValue = _held ? MVFormat(@"Trusted: %@", @[[_held[@"who"] description]]) : MVWord(@"Lets an app's HTTPS be read through a proxy. Whoever holds its key can read and change this device's HTTPS. It is taken back when the device leaves this window.");
  [self enable:_on];
}

/// A panel takes the keyboard, which a window kept behind never does: a test gives the file as a panel would.
- (void)choose:(id)sender {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"certificate panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = NO;
  panel.message = MVWord(@"Choose a CA certificate, as PEM or DER");
  [panel beginSheetModalForWindow:_pane.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK) [self picked:panel.URL.path];
                }];
}

- (void)picked:(NSString *)file {
  MVPaneSend(_pane, @{@"op": @"control", @"name": @"deviceCaRead", @"args": @{@"file": file}});
}

- (void)captureCa:(id)sender {
  [self picked:@"appdyno"];
}

- (void)takeBack:(id)sender {
  [_pane send:@"deviceCaBack" args:@{} asked:@{} saying:MVWord(@"Taking the certificate back")];
}

/// The certificate read, trusted as it was read, by its SHA-256; on a phone, the steps in a sheet.
- (void)read:(NSDictionary *)ca {
  if (![ca[@"steps"] isKindOfClass:NSString.class]) return [_pane send:@"deviceCaTrust" args:@{@"file": ca[@"file"], @"sha256": ca[@"sha256"]} asked:@{} saying:MVWord(@"Trusting the certificate")];
  NSWindow *window = _pane.window;
  if (!window || [window.attachedSheet.identifier isEqual:kSheet]) return;
  // the row it is about stands in sight while it asks, and when it is answered
  [_view scrollRectToVisible:_view.bounds];
  NSAlert *alert = [NSAlert new];
  alert.alertStyle = NSAlertStyleInformational;
  alert.messageText = MVWord(@"Only a person can trust it on this device");
  // its days as the op gives them, `2026-11-18 to 2026-11-25`, said in the window's language
  NSArray<NSString *> *days = [[ca[@"valid"] description] componentsSeparatedByString:@" to "];
  NSString *valid = days.count == 2 ? MVFormat(@"Valid from %@ to %@", days) : [ca[@"valid"] description];
  alert.informativeText = [NSString stringWithFormat:@"%@\n%@\nSHA-256 %@\n\n%@", ca[@"who"], valid, ca[@"sha256"], MVCapitalized(MVSentence(ca[@"steps"]))];
  [alert addButtonWithTitle:MVWord(@"Done")].identifier = @"certificateDone";
  [alert addButtonWithTitle:MVWord(@"Show in Finder")].identifier = @"certificateFinder";
  alert.window.identifier = kSheet;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer != NSAlertSecondButtonReturn) return;
                  // the file the steps name, which for the capture's CA is a copy of the certificate alone
                  NSURL *file = [NSURL fileURLWithPath:ca[@"path"] ?: ca[@"file"]];
                  if (MVPlaceIsBehind()) MVOpenOutside(file.path);
                  else [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[file]];
                }];
}

- (NSString *)shown {
  return _held ? [NSString stringWithFormat:@"trusted %@", _held[@"sha256"]] : _offered ? @"none, capture"
                                                                                        : @"none";
}

@end
