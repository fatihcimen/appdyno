// What a window stands on: one flat colour behind a device, another under what is read, whatever the device shows; and
// each as the Mac's look turns.
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"

/// A ground's colour as it stands: nil where it is not one flat colour.
static NSColor *_Nullable flat(MVBackdrop *backdrop) {
  CALayer *layer = [backdrop valueForKey:@"_layer"];
  return layer.contents || !layer.backgroundColor ? nil : [[NSColor colorWithCGColor:layer.backgroundColor] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
}

static BOOL is(NSColor *_Nullable color, NSColor *wanted, NSView *in) {
  NSColor *fixed = [MVColorIn(in, wanted) colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return color && fabs(color.redComponent - fixed.redComponent) + fabs(color.greenComponent - fixed.greenComponent) + fabs(color.blueComponent - fixed.blueComponent) < 0.01;
}

/// A bright red screen, as a device may show: the ground under it was drawn in its hue, and a device's own colours read
/// otherwise beside it.
static void checkFlat(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"ground",
                      @"look": @{@"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(64, 64)];
  CVPixelBufferRef red = NULL;
  CVPixelBufferCreate(NULL, 64, 64, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef) @{(id)kCVPixelBufferIOSurfacePropertiesKey: @{}}, &red);
  CVPixelBufferLockBaseAddress(red, 0);
  uint32_t color = 0xFFFF2010;
  memset_pattern4(CVPixelBufferGetBaseAddress(red), &color, CVPixelBufferGetBytesPerRow(red) * 64);
  CVPixelBufferUnlockBaseAddress(red, 0);
  [window showImage:red];
  CVPixelBufferRelease(red);
  MVPump(0.1);
  MVBackdrop *backdrop = [window valueForKey:@"_backdrop"];
  NSView *in = window.nsWindow.contentView;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  // as the Mac does by itself at night where its look is Auto: the ground goes with the words on it
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    window.nsWindow.appearance = [NSAppearance appearanceNamed:look];
    MVPump(0.1);
    if (!is(flat(backdrop), MVGroundColor(), in)) [wrong addObject:[NSString stringWithFormat:@"%@: a device on %@", look, flat(backdrop)]];
    backdrop.ground = MVGroundPage;
    if (!is(flat(backdrop), MVPageColor(), in)) [wrong addObject:[NSString stringWithFormat:@"%@: a page on %@", look, flat(backdrop)]];
    backdrop.ground = MVGroundStage;
  }
  MVCheck(@"ground: a device stands on one flat colour and a page on another, whatever a screen shows and as the look turns", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [window.nsWindow orderOut:nil];
}

/// The Inspector is read, so it stands on the page's ground, and so does what it says with no device beside it.
static void checkInspectorGround(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"ground",
                      @"look": @{@"controls": @[@"home"]}}];
  [window openInspector:YES];
  MVPump(0.2);
  NSView *under = [window valueForKey:@"_inspector"];
  while (under && ![under isKindOfClass:MVPageGround.class]) under = under.superview;
  [under updateLayer];
  MVCheck(@"ground: the Inspector stands on the page's, edge to edge", under && under.layer.backgroundColor && CGColorGetAlpha(under.layer.backgroundColor) == 1 && NSHeight(under.frame) >= NSHeight(window.nsWindow.contentView.frame) - 0.5, NSStringFromRect(under.frame));
  [window.nsWindow orderOut:nil];
}

/// A setting of the Mac's reaches every ground there is, one whose window has just gone too: it keeps the colour it had.
static void checkLeft(void) {
  NSView *view = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 64, 64)];
  view.wantsLayer = YES;
  MVBackdrop *backdrop;
  @autoreleasepool {
    NSWindow *window = [[NSWindow alloc] initWithContentRect:view.frame styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
    window.releasedWhenClosed = NO;
    backdrop = [[MVBackdrop alloc] initInView:view window:window];
    [window close];
  }
  NSColor *had = flat(backdrop);
  [backdrop repaint];
  MVCheck(@"ground: one whose window has gone keeps its colour as a setting of the Mac's changes", had && ![backdrop valueForKey:@"_window"] && [flat(backdrop) isEqual:had], [NSString stringWithFormat:@"%@, then %@", had, flat(backdrop)]);
}

void MVCheckGround(void) {
  checkFlat();
  checkLeft();
  checkInspectorGround();
}
