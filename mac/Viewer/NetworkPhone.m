// The Network pane's iPhone over Wi-Fi card, on an iPhone: off until a person turns it on; then where appdyno's proxy
// takes the phone on this Mac's network, the QR whose one-time code pairs the phone that opens it, the steps a person
// takes on the phone in its own Settings' words, and whom it paired. Paired, it folds to one line of whom, Unpair and its
// switch, its details a click away. Nothing here sets anything on the phone.
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"
#import <CoreImage/CoreImage.h>

/// The QR's side in points, and its plate's white margin, which a camera finds it by on a dark card.
static const CGFloat kQrSide = 148, kQrMargin = 8;

/// Each step on the phone; the profile's name and the CA's go in the third and the fourth.
static NSString *const kSteps[] = {
    @"On the iPhone, on the same Wi-Fi as this Mac: Settings, Wi-Fi, ⓘ beside the network, Configure Proxy, Manual: the Server and Port above.",
    @"Scan the QR with the Camera, open it in Safari, then Allow.",
    @"Settings, General, VPN & Device Management: %@, Install.",
    @"Settings, General, About, Certificate Trust Settings: full trust for %@.",
    @"To undo: Remove Profile there, and Configure Proxy: Off.",
};

/// One context for every QR: its first start is what a QR costs most.
static CIContext *qrContext(void) {
  static CIContext *context;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    context = [CIContext contextWithOptions:nil];
  });
  return context;
}

/// A text's QR, at least `pixels` wide, each module a whole number of pixels so that it stays sharp.
static CGImageRef _Nullable makeQr(NSString *text, CGFloat pixels) CF_RETURNS_RETAINED {
  CIFilter *filter = [CIFilter filterWithName:@"CIQRCodeGenerator"];
  [filter setValue:[text dataUsingEncoding:NSUTF8StringEncoding] forKey:@"inputMessage"];
  [filter setValue:@"M" forKey:@"inputCorrectionLevel"];
  CIImage *code = filter.outputImage;
  if (!code || code.extent.size.width < 1) return NULL;
  CGFloat scale = ceil(pixels / code.extent.size.width);
  CIImage *sized = [code imageByApplyingTransform:CGAffineTransformMakeScale(scale, scale)];
  return [qrContext() createCGImage:sized fromRect:sized.extent];
}

static NSString *_Nullable textOf(id value) {
  return [value isKindOfClass:NSString.class] && [value length] ? value : nil;
}

/// The card's row in the pane's column, as wide as the column: a view put in a column after it is made is held to the
/// column's width only as weakly as what is in it pulls; pinned again each time it comes back into one.
@interface MVPhonePlace : NSStackView
@end

@implementation MVPhonePlace
- (void)viewDidMoveToSuperview {
  [super viewDidMoveToSuperview];
  NSStackView *column = (NSStackView *)self.superview;
  if (![column isKindOfClass:NSStackView.class]) return;
  [self.widthAnchor constraintEqualToAnchor:column.widthAnchor constant:-(column.edgeInsets.left + column.edgeInsets.right)].active = YES;
}
@end

@implementation MVPhoneCard {
  __weak NSView<MVAsks> *_pane;
  NSSwitch *_switch;
  NSTextField *_about, *_server, *_port, *_paired, *_note, *_steps;
  NSPopUpButton *_servers;
  NSImageView *_qr;
  NSView *_where, *_qrRow;
  NSButton *_unpair, *_fresh, *_fold;
  /// A person opened its details while paired, which it folds over by itself.
  BOOL _open;
  NSStackView *_buttons;
  NSView *_card;
  /// At the width of the card that starts a capture while none runs; as wide as the list while one does.
  NSLayoutConstraint *_narrow, *_full;
  NSDictionary *_said;
  /// The address whose QR is drawn, or being drawn.
  NSString *_drawn;
}

- (instancetype)initWithPane:(NSView<MVAsks> *)pane {
  if ((self = [super init])) {
    _pane = pane;
    _switch = [NSSwitch new];
    _switch.identifier = @"networkPhoneSwitch";
    _switch.accessibilityLabel = MVWord(@"iPhone over Wi-Fi");
    _switch.target = self;
    _switch.action = @selector(switched:);
    _fold = [NSButton new];
    _fold.bezelStyle = NSBezelStyleDisclosure;
    [_fold setButtonType:NSButtonTypePushOnPushOff];
    _fold.title = @"";
    _fold.identifier = @"networkPhoneDetails";
    _fold.accessibilityLabel = _fold.toolTip = MVWord(@"Show Details");
    _fold.target = self;
    _fold.action = @selector(folded:);
    // the least a pointer is sure to land on, its triangle in the middle of it
    [_fold.widthAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
    [_fold.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
    NSStackView *title = [NSStackView stackViewWithViews:@[_fold, MVText(@"iPhone over Wi-Fi", MVStyleStrong)]];
    title.spacing = 2;
    _paired = MVText(@"", MVStyleBody);
    _paired.lineBreakMode = NSLineBreakByTruncatingTail;
    // a long name gives way first, the card's own words and controls whole
    [_paired setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _unpair = MVPlaceButton(@"Unpair", @"networkPhoneUnpair", self, @selector(unpair:));
    // whom it paired and Unpair stand beside its switch, as one line once paired
    NSView *head = MVPlaceRow(title, @[_paired, _unpair, _switch]);
    _about = MVParagraph(@"Lets this iPhone send its requests through appdyno's proxy on this Mac over Wi-Fi, with no cable. While it is on, this Mac listens on its network for the one iPhone that scans its QR.", MVStyleCallout);
    _about.textColor = MVQuietColor();
    _server = MVCodeText(@"");
    _servers = [NSPopUpButton new];
    _servers.identifier = @"networkPhoneServer";
    _servers.accessibilityLabel = MVWord(@"Server");
    _servers.target = self;
    _servers.action = @selector(serverChosen:);
    _port = MVCodeText(@"");
    NSView *gap = [NSView new];
    [gap setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *where = [NSStackView stackViewWithViews:@[MVText(@"Server", MVStyleCallout), _server, _servers, gap, MVText(@"Port", MVStyleCallout), _port]];
    where.spacing = 6;
    _where = where;
    _qr = [NSImageView new];
    _qr.imageScaling = NSImageScaleProportionallyUpOrDown;
    _qr.accessibilityLabel = MVWord(@"QR code that pairs this iPhone");
    NSView *plate = [NSView new];
    plate.wantsLayer = YES;
    plate.layer.backgroundColor = NSColor.whiteColor.CGColor;
    plate.layer.cornerRadius = 8;
    _qr.translatesAutoresizingMaskIntoConstraints = NO;
    [plate addSubview:_qr];
    [NSLayoutConstraint activateConstraints:@[
      [_qr.widthAnchor constraintEqualToConstant:kQrSide], [_qr.heightAnchor constraintEqualToConstant:kQrSide],
      [_qr.centerXAnchor constraintEqualToAnchor:plate.centerXAnchor], [_qr.centerYAnchor constraintEqualToAnchor:plate.centerYAnchor],
      [plate.widthAnchor constraintEqualToConstant:kQrSide + 2 * kQrMargin], [plate.heightAnchor constraintEqualToConstant:kQrSide + 2 * kQrMargin]
    ]];
    NSStackView *qrRow = [NSStackView new];
    [qrRow addView:plate inGravity:NSStackViewGravityCenter];
    _qrRow = qrRow;
    // as tall as its lines at the card's width
    _note = MVParagraph(@"", MVStyleSub);
    _note.textColor = MVOrange();
    _steps = MVParagraph(@"", MVStyleSub);
    _fresh = MVPlaceButton(@"New QR", @"networkPhoneFresh", self, @selector(fresh:));
    _buttons = [NSStackView stackViewWithViews:@[_fresh]];
    _buttons.spacing = 6;
    _card = MVCard(MVPlaceColumn(@[head, _about, _where, _qrRow, _note, _steps, _buttons], 8), 12);
    // under the card that starts a capture, its edges under that card's; over a capture's list, as wide as the list
    NSStackView *place = [MVPhonePlace stackViewWithViews:@[_card]];
    place.orientation = NSUserInterfaceLayoutOrientationVertical;
    place.alignment = NSLayoutAttributeCenterX;
    _narrow = [_card.widthAnchor constraintEqualToConstant:kCardWide];
    _full = [_card.widthAnchor constraintEqualToAnchor:place.widthAnchor];
    _narrow.active = YES;
    _view = place;
    [self show:@{}];
  }
  return self;
}

- (void)setCompact:(BOOL)compact {
  if (compact == _compact) return;
  _compact = compact;
  _narrow.active = _full.active = NO;
  (compact ? _full : _narrow).active = YES;
  [self show:_said];
}

/// What the parent says of the card: off, or where it listens, the QR's address while its code is good, and whom.
- (void)show:(NSDictionary *)phone {
  _said = phone;
  BOOL on = [phone[@"on"] boolValue];
  NSString *url = textOf(phone[@"url"]), *paired = textOf(phone[@"paired"]), *address = textOf(phone[@"address"]), *fault = textOf(phone[@"fault"]);
  NSArray<NSString *> *addresses = [phone[@"addresses"] isKindOfClass:NSArray.class] ? phone[@"addresses"] : @[];
  _switch.state = on ? NSControlStateValueOn : NSControlStateValueOff;
  // paired, its details fold away until a person opens them; unpaired, they stand
  if (!on || !paired) _open = NO;
  BOOL folded = on && paired && !_open;
  _fold.hidden = !on || !paired;
  _fold.state = folded ? NSControlStateValueOff : NSControlStateValueOn;
  _fold.accessibilityLabel = _fold.toolTip = MVWord(folded ? @"Show Details" : @"Hide Details");
  _switch.enabled = on || addresses.count > 0;
  _about.hidden = on;
  _where.hidden = !on || folded;
  _server.stringValue = address ?: @"";
  _server.hidden = addresses.count > 1;
  _servers.hidden = addresses.count < 2;
  if (addresses.count > 1 && ![_servers.itemTitles isEqual:addresses]) {
    [_servers removeAllItems];
    [_servers addItemsWithTitles:addresses];
  }
  if (address) [_servers selectItemWithTitle:address];
  _port.stringValue = [phone[@"port"] isKindOfClass:NSNumber.class] ? [phone[@"port"] stringValue] : @"";
  _qrRow.hidden = !on || !url || folded;
  // what the camera reads, for the pointer
  _qr.toolTip = url;
  if (on && url) [self drawQr:url];
  _paired.hidden = !on || !paired;
  _paired.stringValue = paired ? MVFormat(@"Paired: %@", @[paired]) : @"";
  // a name too long for its line is whole under the pointer
  _paired.toolTip = paired ? _paired.stringValue : nil;
  NSString *note = fault ? MVSentence(fault) : nil;
  if (!note && on && [phone[@"moved"] boolValue]) note = MVWord(@"The port the iPhone was set to was taken: set its proxy to this one.");
  if (!note && on && !paired && !url) note = MVWord(@"This QR has expired. Make a new one to pair the iPhone.");
  // the phone goes through this Mac only while a capture takes it
  if (!note && on && paired && !_compact) note = MVWord(@"While no capture runs, the iPhone's requests through this Mac fail: start one above, or turn its proxy off.");
  _note.stringValue = note ?: @"";
  _note.hidden = !note;
  NSString *profile = textOf(phone[@"profile"]) ?: @"appdyno", *ca = textOf(phone[@"ca"]) ?: @"appdyno";
  NSMutableArray<NSString *> *steps = [NSMutableArray array];
  for (NSUInteger i = 0; i < sizeof kSteps / sizeof kSteps[0]; i++) {
    NSString *step = i == 2 ? MVFormat(kSteps[i], @[profile]) : i == 3 ? MVFormat(kSteps[i], @[ca])
                                                                       : MVWord(kSteps[i]);
    [steps addObject:[NSString stringWithFormat:@"%lu. %@", (unsigned long)i + 1, step]];
  }
  _steps.stringValue = [steps componentsJoinedByString:@"\n"];
  // set up once, the steps give the room to a capture's list
  _steps.hidden = !on || _compact || folded;
  _unpair.hidden = !paired;
  _fresh.hidden = !on || url || folded;
  _buttons.hidden = _fresh.hidden;
}

/// The QR of a code, made once and off the main thread: the first takes CoreImage's start, tens of milliseconds.
- (void)drawQr:(NSString *)url {
  if ([url isEqual:_drawn]) return;
  _drawn = url;
  _qr.image = nil;
  _made++;
  __weak MVPhoneCard *weak = self;
  // each module whole on a Retina screen
  CGFloat pixels = kQrSide * 2;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    CFAbsoluteTime began = CFAbsoluteTimeGetCurrent();
    CGImageRef made = makeQr(url, pixels);
    double ms = (CFAbsoluteTimeGetCurrent() - began) * 1000;
    NSImage *image = made ? [[NSImage alloc] initWithCGImage:made size:NSMakeSize(kQrSide, kQrSide)] : nil;
    if (made) CGImageRelease(made);
    dispatch_async(dispatch_get_main_queue(), ^{
      MVPhoneCard *card = weak;
      if (!card || ![card->_drawn isEqual:url]) return;
      card->_qrMs = ms;
      card->_qr.image = image;
    });
  });
}

- (NSImage *)qr {
  return _qr.image;
}

- (BOOL)folded {
  return !_fold.hidden && _fold.state == NSControlStateValueOff;
}

/// Its details opened or folded again by a person.
- (void)folded:(id)sender {
  _open = _fold.state == NSControlStateValueOn;
  [self show:_said];
}

- (NSString *)said {
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:MVWord(@"iPhone over Wi-Fi")];
  for (NSTextField *field in @[_about, _server, _port, _paired, _note, _steps])
    if (!field.isHiddenOrHasHiddenAncestor && field.stringValue.length) [lines addObject:field.stringValue];
  return [lines componentsJoinedByString:@"\n"];
}

- (void)send:(NSString *)act more:(nullable NSDictionary *)more {
  NSMutableDictionary *message = [@{@"op": @"control", @"name": @"networkPhone", @"act": act} mutableCopy];
  if (more) [message addEntriesFromDictionary:more];
  MVPaneSend(_pane, message);
}

- (void)switched:(id)sender {
  [self send:_switch.state == NSControlStateValueOn ? @"on" : @"off" more:nil];
}

- (void)serverChosen:(id)sender {
  NSString *address = _servers.titleOfSelectedItem;
  if (address) [self send:@"on" more:@{@"address": address}];
}

- (void)unpair:(id)sender {
  [self send:@"unpair" more:nil];
}

- (void)fresh:(id)sender {
  [self send:@"fresh" more:nil];
}

@end

@implementation MVNetworkPane (Phone)

/// The card under the one that starts a capture, made as the parent first tells of it: it tells of one for an iPhone alone.
- (void)showPhone:(NSDictionary *)phone {
  if (!_phone) {
    _phone = [[MVPhoneCard alloc] initWithPane:self];
    [_column insertArrangedSubview:_phone.view atIndex:[_column.arrangedSubviews indexOfObject:_cardPlace] + 1];
    _phone.compact = _capturing != nil;
  }
  [_phone show:[phone isKindOfClass:NSDictionary.class] ? phone : @{}];
}

@end
