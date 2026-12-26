// The Device pane's Trust a Certificate row: a CA certificate a person picks, shown whole, whose it is, until when and
// its SHA-256, before anything is done with it; then trusted on the device by `set_device certificate`, the op an agent
// calls, the click on Trust being the yes that op asks for. While one put on from here is trusted, the row wears a
// badge with whose it is, and Take Back takes it off; it goes back with the rest as the device leaves the window. On a
// device appdyno puts none on, a phone, the sheet gives the steps a person takes on it instead, and trusts nothing.
#import "DeviceCertificate.h"
#import "Place.h"
#import "Updates.h"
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
    _choose.toolTip = MVWord(@"A CA certificate as PEM or DER. It is shown before anything is trusted.");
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

/// What the parent said: what is trusted from here and whether a capture's CA can be, or a certificate read to be asked about.
- (void)show:(NSDictionary *)m {
  if ([m[@"ca"] isKindOfClass:NSDictionary.class]) return [self ask:m[@"ca"]];
  NSDictionary *now = [m[@"certificate"] isKindOfClass:NSDictionary.class] ? m[@"certificate"] : nil;
  if (!now && m.count) return;
  _held = [now[@"held"] isKindOfClass:NSDictionary.class] ? now[@"held"] : nil;
  _offered = [now[@"capture"] boolValue];
  _badge.hidden = !_held;
  _badge.toolTip = _held ? [NSString stringWithFormat:@"%@\nSHA-256 %@", _held[@"who"], _held[@"sha256"]] : nil;
  _choose.hidden = _held != nil;
  _capture.hidden = _held || !_offered;
  _back.hidden = !_held;
  _note.stringValue = _held ? MVFormat(@"Trusted: %@", @[[_held[@"who"] description]]) : MVWord(@"Lets an app's HTTPS be read through a proxy. Asked before it is trusted, and taken back when the device leaves this window.");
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

/// The certificate read, in a sheet: Trust, which Return does not press, and Cancel; on a phone, the steps.
- (void)ask:(NSDictionary *)ca {
  NSWindow *window = _pane.window;
  if (!window || [window.attachedSheet.identifier isEqual:kSheet]) return;
  // the row it is about stands in sight while it asks, and when it is answered
  [_view scrollRectToVisible:_view.bounds];
  NSString *steps = [ca[@"steps"] isKindOfClass:NSString.class] ? ca[@"steps"] : nil;
  NSAlert *alert = [NSAlert new];
  alert.alertStyle = steps ? NSAlertStyleInformational : NSAlertStyleWarning;
  alert.messageText = MVWord(steps ? @"Only a person can trust it on this device" : @"Trust this certificate on the device?");
  // its days as the op gives them, `2026-11-18 to 2026-11-25`, said in the window's language
  NSArray<NSString *> *days = [[ca[@"valid"] description] componentsSeparatedByString:@" to "];
  NSString *valid = days.count == 2 ? MVFormat(@"Valid from %@ to %@", days) : [ca[@"valid"] description];
  NSString *about = [NSString stringWithFormat:@"%@\n%@\nSHA-256 %@", ca[@"who"], valid, ca[@"sha256"]];
  alert.informativeText = [NSString stringWithFormat:@"%@\n\n%@", about, steps ? MVCapitalized(MVSentence(steps)) : MVWord(@"Whoever holds its key can read and change this device's HTTPS. It is taken back when the device leaves this window.")];
  if (steps) {
    [alert addButtonWithTitle:MVWord(@"Done")].identifier = @"certificateDone";
    [alert addButtonWithTitle:MVWord(@"Show in Finder")].identifier = @"certificateFinder";
  } else {
    NSButton *trust = [alert addButtonWithTitle:MVWord(@"Trust")];
    trust.identifier = @"certificateTrust";
    trust.keyEquivalent = @"";
    MVAlertCancel(alert, @"certificateCancel");
  }
  alert.window.identifier = kSheet;
  __weak MVDevicePane *pane = _pane;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer != (steps ? NSAlertSecondButtonReturn : NSAlertFirstButtonReturn)) return;
                  if (!steps) return [pane send:@"deviceCaTrust" args:@{@"file": ca[@"file"], @"sha256": ca[@"sha256"]} asked:@{} saying:MVWord(@"Trusting the certificate")];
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
