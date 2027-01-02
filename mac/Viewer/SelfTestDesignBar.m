// The compare bar under the device, by real clicks on its modes and its slider, and Esc; and how long a long comparison,
// the slider dragged, Overlay chosen, and Overlay over a moving picture hold the main thread.
#import "DesignPane.h"
#import "Passes.h"
#import "Poke.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// How long a drag and a moving picture are timed.
static const double kDragSeconds = 1;
/// A display's frame, at which a drag moves the slider and a live picture comes.
static const double kFrameSeconds = 1.0 / 60;
/// What was measured, the longest of six runs at -O2 in two sittings: 69.5, 9.8 and 4.7 ms; and a fifth more. Overlay
/// chosen over 300 differences, in nine runs: 10.3 to 17.0 ms; and a fifth more. Onion Skin chosen is held to the same.
static const double kLongListMs = 84, kDragMs = 12, kMovingMs = 6, kOverlayMs = 20.4;

/// A mode of the bar, as its segment has it.
static NSButton *modeOf(MVDesignShow *show, MVDesignMode mode) {
  return (NSButton *)MVViewNamed(show.modes, [NSString stringWithFormat:@"designMode:%ld", (long)mode]);
}

/// A mode chosen by a real click on its segment.
static void clickMode(MVWindow *window, MVDesignShow *show, MVDesignMode mode) {
  NSButton *segment = modeOf(show, mode);
  MVRealClick(window.nsWindow, [segment convertPoint:NSMakePoint(NSMidX(segment.bounds), NSMidY(segment.bounds)) toView:nil]);
}

/// Every outline stands with a symbol and words over it, not its colour alone.
static BOOL outlinesSay(MVDesignShow *show) {
  CALayer *outlines = show.picture.superlayer.sublayers.lastObject;
  NSArray<CALayer *> *layers = outlines.sublayers;
  if (outlines.hidden || layers.count != 2 * show.outlined) return NO;
  for (NSUInteger i = 1; i < layers.count; i += 2) {
    CALayer *mark = layers[i].sublayers.firstObject;
    CATextLayer *words = (CATextLayer *)layers[i].sublayers.lastObject;
    if (!mark.contents || ![words isKindOfClass:CATextLayer.class] || ![words.string length]) return NO;
  }
  return YES;
}

/// A colour's light, by which WCAG weighs two.
static double lightOf(NSColor *color) {
  NSColor *rgb = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  double parts[] = {rgb.redComponent, rgb.greenComponent, rgb.blueComponent}, light = 0;
  const double weighs[] = {0.2126, 0.7152, 0.0722};
  for (int i = 0; i < 3; i++) light += weighs[i] * (parts[i] <= 0.04045 ? parts[i] / 12.92 : pow((parts[i] + 0.055) / 1.055, 2.4));
  return light;
}

/// How far the worst mark's ink stands from its tag's ground over a white screen, in a window of this look: 3 is the
/// least for a mark. 0 where an outline has no dark edge of its own to stand by on a white screen.
static double marksStand(MVWindow *window, NSAppearanceName look) {
  NSAppearance *was = window.nsWindow.appearance;
  window.nsWindow.appearance = [NSAppearance appearanceNamed:look];
  MVDesignShow *show = window.designShow;
  [window.inspector.design show:MVDesignSaid(0, nil)];
  NSArray<CALayer *> *layers = show.picture.superlayer.sublayers.lastObject.sublayers;
  double worst = layers.count ? 21 : 0;
  for (NSUInteger i = 1; i < layers.count; i += 2) {
    CALayer *box = layers[i - 1];
    if (!box.shadowColor || lightOf([NSColor colorWithCGColor:box.shadowColor]) > 0 || box.shadowOpacity < 0.69 || box.shadowRadius <= 0) worst = 0;
    double ground = lightOf([NSColor colorWithSRGBRed:1 - CGColorGetAlpha(layers[i].backgroundColor) green:1 - CGColorGetAlpha(layers[i].backgroundColor) blue:1 - CGColorGetAlpha(layers[i].backgroundColor) alpha:1]);
    double ink = lightOf([NSColor colorWithCGColor:box.borderColor]);
    worst = MIN(worst, (MAX(ink, ground) + 0.05) / (MIN(ink, ground) + 0.05));
  }
  window.nsWindow.appearance = was;
  return worst;
}

/// No tag covers another outline, and each stands inside the screen's rounded corners.
static BOOL tagsClear(MVDesignShow *show) {
  CALayer *outlines = show.picture.superlayer.sublayers.lastObject, *screen = show.picture.superlayer.superlayer;
  NSArray<CALayer *> *layers = outlines.sublayers;
  double radius = MIN(screen.cornerRadius, NSWidth(outlines.bounds) / 2);
  CGPathRef inside = CGPathCreateWithRoundedRect(outlines.bounds, radius, radius, NULL);
  BOOL clear = layers.count > 0;
  for (NSUInteger i = 1; i < layers.count && clear; i += 2) {
    CGRect tag = layers[i].frame;
    for (NSUInteger j = 0; j < layers.count && clear; j += 2) clear = j + 1 == i || !CGRectIntersectsRect(tag, layers[j].frame);
    CGPoint corners[] = {{CGRectGetMinX(tag), CGRectGetMinY(tag)}, {CGRectGetMaxX(tag), CGRectGetMinY(tag)}, {CGRectGetMinX(tag), CGRectGetMaxY(tag)}, {CGRectGetMaxX(tag), CGRectGetMaxY(tag)}};
    for (int k = 0; k < 4 && clear; k++) clear = CGPathContainsPoint(inside, NULL, corners[k], false);
  }
  CGPathRelease(inside);
  return clear;
}

void MVCheckDesignBar(MVWindow *window) {
  MVDesignShow *show = window.designShow;
  MVDesignPane *pane = window.inspector.design;
  [pane show:MVDesignSaid(0, MVDesignPicture())];
  MVPumpUntil(2, ^BOOL {
    return show.picture.contents != nil;
  });
  MVCheck(@"design bar: the frame's picture is read off the main thread, and stands ready", show.picture.contents != nil, nil);
  MVCheck(@"design bar: Overlay outlines only what differs, each with its kind's symbol and words", show.mode == MVDesignOverlay && outlinesSay(show) && show.picture.hidden, nil);
  MVCheck(@"design bar: no tag covers another outline, and none is cut by the screen's rounded corners", tagsClear(show), nil);
  double light = marksStand(window, NSAppearanceNameAqua), dark = marksStand(window, NSAppearanceNameDarkAqua);
  MVCheck(@"design bar: each mark stands off its tag, and each outline off a white screen, in the light look as in the dark", light >= 3 && dark >= 3, [NSString stringWithFormat:@"light %.2f, dark %.2f", light, dark]);
  [pane show:MVDesignSaid(0, MVDesignPicture())];
  MVPumpUntil(2, ^BOOL {
    return show.picture.contents != nil;
  });
  clickMode(window, show, MVDesignOnion);
  MVCheck(@"design bar: Onion Skin lays the frame's picture over the screen, as clear as the slider says", show.mode == MVDesignOnion && !show.picture.hidden && fabs(show.picture.opacity - show.opacity.doubleValue) < 0.01 && show.opacity.enabled, @(show.mode).stringValue);
  NSSlider *slider = show.opacity;
  MVRealClick(window.nsWindow, [slider convertPoint:NSMakePoint(NSWidth(slider.bounds) * 0.15, NSMidY(slider.bounds)) toView:nil]);
  MVCheck(@"design bar: a click on the slider sets how much of the design shows", slider.doubleValue < 0.35 && fabs(show.picture.opacity - slider.doubleValue) < 0.01, @(slider.doubleValue).stringValue);
  NSRect device = window.deviceInWindow;
  clickMode(window, show, MVDesignBeside);
  NSRect moved = window.deviceInWindow, beside = [show.bar.superview convertRect:show.beside.frame toView:nil];
  MVCheck(@"design bar: Side by Side stands the frame beside the device, which takes the stage's other half", show.mode == MVDesignBeside && !show.beside.hidden && show.picture.superlayer.hidden && NSMidX(moved) < NSMidX(device) - 1 && NSMinX(beside) > NSMaxX(moved) - 1, NSStringFromRect(beside));
  double round = show.beside.cornerRadius, screens = ((NSView *)[window valueForKey:@"_view"]).layer.cornerRadius;
  MVCheck(@"design bar: Side by Side's frame of the whole screen has the screen's corners", round > 0 && fabs(round - screens) < 0.01 && show.beside.masksToBounds, [NSString stringWithFormat:@"%.1f beside %.1f", round, screens]);
  clickMode(window, show, MVDesignOff);
  MVCheck(@"design bar: Off draws nothing over the device, and the bar stays to choose again", show.mode == MVDesignOff && show.picture.superlayer.hidden && show.beside.hidden && !show.bar.hidden, nil);
  // the keyboard in the window and not on the device, as after a click on the bar's modes
  [window.nsWindow makeFirstResponder:nil];
  NSEvent *esc = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.nsWindow.windowNumber context:nil characters:@"\e" charactersIgnoringModifiers:@"\e" isARepeat:NO keyCode:53];
  [window.nsWindow sendEvent:esc];
  MVCheck(@"design bar: Esc, with the keyboard not on the device, closes it, and the device has its room back", show.bar.hidden && !show.compared && window.designRoom == 0, nil);
  [pane show:MVDesignSaid(0, nil)];
  MVCheck(@"design bar: a frame that came with no picture offers its outlines alone", !modeOf(show, MVDesignOnion).enabled && !modeOf(show, MVDesignBeside).enabled && show.mode != MVDesignOnion && show.mode != MVDesignBeside, nil);
  show.mode = MVDesignOverlay;
}

/// The longest pass of `seconds` in which `step` runs at each display frame.
static double framesHold(double seconds, void (^step)(NSUInteger at), NSString *__autoreleasing *said) {
  __block NSUInteger at = 0;
  __block NSTimer *timer;
  double held = MVLongestHold(seconds + 0.2, ^{ timer = [NSTimer scheduledTimerWithTimeInterval:kFrameSeconds
                                                                                        repeats:YES
                                                                                          block:^(NSTimer *t) {
                                                                                            if (++at * kFrameSeconds > seconds) return [t invalidate];
                                                                                            step(at);
                                                                                          }]; }, said);
  [timer invalidate];
  return held;
}

void MVCheckDesignSpeed(void) {
  MVWindow *window = MVDesignWindow(NSAppearanceNameAqua, NSMakeSize(1240, 820));
  MVDesignPane *pane = window.inspector.design;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  NSString *picture = MVDesignPicture(), *said = nil;
  NSDictionary *many = MVDesignSaid(296, picture);
  double listed = MVLongestHold(0.3, ^{ [pane show:many]; }, &said);
  MVJudgeTime(@"speed: a comparison of 300 differences listed and outlined over the device", listed < kLongListMs && pane.rows.count == 303, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms): %@", listed, kLongListMs, said]);
  MVDesignShow *show = window.designShow;
  MVPumpUntil(2, ^BOOL {
    return show.picture.contents != nil;
  });
  // Onion Skin chosen, its slider laid out, an act of its own as Overlay's is below; a drag moves once that has settled
  double laid = MVLongestHold(0.3, ^{ show.mode = MVDesignOnion; }, &said);
  MVPumpUntil(2, ^BOOL {
    return !MVPassesDue();
  });
  MVJudgeTime(@"speed: Onion Skin chosen over 300 differences", laid < kOverlayMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.1f ms): %@", laid, kOverlayMs, said]);
  NSSlider *slider = show.opacity;
  double dragged = framesHold(kDragSeconds, ^(NSUInteger at) {
    slider.doubleValue = (double)(at % 60) / 60;
    [slider sendAction:slider.action to:slider.target]; }, &said);
  MVJudgeTime(@"speed: Onion Skin's slider dragged, a step at each frame", dragged < kDragMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms): %@", dragged, kDragMs, said]);
  // Overlay chosen over 300 differences, its outlines laid out and drawn, an act of its own; the picture that moves comes
  // once it has settled
  double chosen = MVLongestHold(0.3, ^{ show.mode = MVDesignOverlay; }, &said);
  MVPumpUntil(2, ^BOOL {
    return !MVPassesDue();
  });
  MVJudgeTime(@"speed: Overlay chosen over 300 differences", chosen < kOverlayMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.1f ms): %@", chosen, kOverlayMs, said]);
  CVPixelBufferRef one = MVDesignScreen(0), two = MVDesignScreen(40);
  double moving = framesHold(kDragSeconds, ^(NSUInteger at) { [window showScreen:at % 2 ? one : two]; }, &said);
  CVBufferRelease(one);
  CVBufferRelease(two);
  MVJudgeTime(@"speed: Overlay's 300 outlines over a picture that moves at each frame", moving < kMovingMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms): %@", moving, kMovingMs, said]);
  [window.nsWindow orderOut:nil];
  // its last acts come up to half a second after it is gone: left to come, they stood in what the next check times
  MVPump(0.6);
  MVPumpUntil(2, ^BOOL {
    return !MVPassesDue();
  });
}
