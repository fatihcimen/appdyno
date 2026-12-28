// The Network window on a screen of one pixel a point, as one beside a Mac may be: this Mac's own has two, and a hosted
// runner's one.
#import "NetworkPhone.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"

@interface MVScreenWindow : NSWindow
@property(nonatomic) CGFloat pixels;
@end

@implementation MVScreenWindow
- (CGFloat)backingScaleFactor {
  return _pixels ?: super.backingScaleFactor;
}
@end

NSBitmapImageRep *MVTwoPixels(NSSize size) {
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:(NSInteger)ceil(size.width * 2) pixelsHigh:(NSInteger)ceil(size.height * 2) bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  // in a space of its own: a device's is the main screen's, and what was read of a picture went by the Mac's display
  rep = [rep bitmapImageRepByRetaggingWithColorSpace:NSColorSpace.sRGBColorSpace];
  rep.size = size;
  return rep;
}

BOOL MVSharpCode(MVPhonePage *page) {
  double wide = page.picture.size.width * page.window.backingScaleFactor;
  return page.picture.size.width > 150 && wide == floor(wide) && page.picture.representations.firstObject.pixelsWide == (NSInteger)wide;
}

void MVCheckNetworkScreens(NSDictionary *phone) {
  MVPhonePage *page = [[MVPhonePage alloc] initWithAsk:^(__unused NSString *act, __unused NSDictionary *more){}];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  // each held till the end: one let go takes the page with it
  NSMutableArray<NSWindow *> *windows = [NSMutableArray array];
  BOOL all = YES;
  for (NSNumber *scale in @[@1, @2, @1]) {
    MVScreenWindow *window = [[MVScreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 900, 600) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
    window.releasedWhenClosed = NO;
    window.pixels = scale.doubleValue;
    [windows addObject:window];
    [window.contentView addSubview:page];
    if (!said.count) [page show:phone];
    all &= MVPumpUntil(2, ^BOOL {
      return MVSharpCode(page);
    });
    [said addObject:[NSString stringWithFormat:@"%.1f at %@", page.picture.size.width, scale]];
  }
  MVCheck(@"phone: the code is as sharp on a screen of one pixel a point as on a Mac's own, and drawn anew as its window moves between them", all && windows.count == 3, [said componentsJoinedByString:@", "]);
}
