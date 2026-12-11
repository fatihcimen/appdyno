// A window to a file as the window server composites it, materials and picture included, with no focus and
// whatever covers it: how a window is looked at on a Mac a person is using.
#import "Place.h"
#import "Viewer.h"
#import "Window.h"
#import <SceneKit/SceneKit.h>
#import <dlfcn.h>

typedef CGImageRef (*MVCapture)(CGRect, CGWindowListOption, CGWindowID, CGWindowImageOption);

@implementation MVOffscreenWindow
@synthesize offscreen = _offscreen, poses = _poses;
- (NSRect)constrainFrameRect:(NSRect)rect toScreen:(NSScreen *)screen {
  return self.offscreen ? rect : [super constrainFrameRect:rect toScreen:screen];
}
- (BOOL)isKeyWindow {
  return self.poses || super.isKeyWindow;
}
- (BOOL)isMainWindow {
  return self.poses || super.isMainWindow;
}

- (void)sendEvent:(NSEvent *)event {
  if (event.type == NSEventTypeLeftMouseDown || event.type == NSEventTypeRightMouseDown || event.type == NSEventTypeOtherMouseDown) self.personHere = YES;
  [super sendEvent:event];
}

- (void)resignKeyWindow {
  [super resignKeyWindow];
  self.personHere = NO;
}
@end

MVShow MVShowOf(BOOL focus, BOOL behind) {
  if (behind) return MVShowBehind;
  return focus ? MVShowFocused : MVShowFront;
}

BOOL MVShortcutMayAct(NSEvent *_Nullable current, MVOffscreenWindow *window) {
  return current.type != NSEventTypeKeyDown || window.personHere;
}

/// The 3D views in sight of a window: kept off screen, the window server holds the first frame each drew and no other.
static void scenesOf(NSView *view, NSMutableArray<SCNView *> *found) {
  if (view.hidden) return;
  if ([view isKindOfClass:SCNView.class]) [found addObject:(SCNView *)view];
  for (NSView *inside in view.subviews) scenesOf(inside, found);
}

/// A window kept off screen with each of its 3D views drawn over where it stands, as each renders itself now: the
/// window server's picture of one was blank or its first frame. The picture given is let go.
CF_RETURNS_RETAINED static CGImageRef withScenes(NSWindow *window, CGImageRef CF_CONSUMED image) {
  NSMutableArray<SCNView *> *scenes = [NSMutableArray array];
  // its views are the main thread's: a picture taken on another goes as the window server has it
  if (NSThread.isMainThread && [window isKindOfClass:MVOffscreenWindow.class] && ((MVOffscreenWindow *)window).offscreen) scenesOf(window.contentView, scenes);
  if (!scenes.count) return image;
  size_t wide = CGImageGetWidth(image), high = CGImageGetHeight(image);
  double scale = wide / MAX(1, window.frame.size.width);
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef drawn = CGBitmapContextCreate(NULL, wide, high, 8, 0, space, (CGBitmapInfo)kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
  CGColorSpaceRelease(space);
  if (!drawn) return image;
  CGContextDrawImage(drawn, CGRectMake(0, 0, wide, high), image);
  CGImageRelease(image);
  CGContextScaleCTM(drawn, scale, scale);
  for (SCNView *scene in scenes) {
    CGImageRef own = [scene.snapshot CGImageForProposedRect:NULL context:nil hints:nil];
    NSRect seen = [scene convertRect:scene.visibleRect toView:nil];
    if (!own || NSIsEmptyRect(seen)) continue;
    CGContextSaveGState(drawn);
    CGContextClipToRect(drawn, seen);
    CGContextDrawImage(drawn, [scene convertRect:scene.bounds toView:nil], own);
    CGContextRestoreGState(drawn);
  }
  CGImageRef whole = CGBitmapContextCreateImage(drawn);
  CGContextRelease(drawn);
  return whole;
}

/// The window as the window server composites it now. `part` is in the window's own points, from its bottom left; empty
/// for all of it.
CF_RETURNS_RETAINED static CGImageRef _Nullable captured(NSWindow *window, NSRect part) {
  // shortcut: the SDK hides this for ScreenCaptureKit, which asks a person for Screen Recording; a process's own
  // window needs no permission here. Move when macOS drops the symbol: a nil here refuses, and no window is harmed.
  MVCapture capture = (MVCapture)dlsym(RTLD_DEFAULT, "CGWindowListCreateImage");
  if (!capture) return NULL;
  CGImageRef image = capture(CGRectNull, kCGWindowListOptionIncludingWindow, (CGWindowID)window.windowNumber, kCGWindowImageBoundsIgnoreFraming);
  if (image) image = withScenes(window, image);
  if (!image || NSIsEmptyRect(part)) return image;
  double scale = CGImageGetWidth(image) / window.frame.size.width;
  CGRect flipped = CGRectMake(part.origin.x * scale, (window.frame.size.height - NSMaxY(part)) * scale, part.size.width * scale, part.size.height * scale);
  CGImageRef cut = CGImageCreateWithImageInRect(image, flipped);
  CGImageRelease(image);
  return cut;
}

/// A picture to a PNG, from any thread; the picture is let go.
static BOOL written(CGImageRef _Nullable CF_CONSUMED image, NSString *file) {
  if (!image) return NO;
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:image];
  CGImageRelease(image);
  return [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES];
}

BOOL MVWriteWindowPart(NSWindow *window, NSRect part, NSString *file) {
  return written(captured(window, part), file);
}

void MVWriteWindowLater(NSWindow *window, NSRect part, NSString *file, void (^done)(BOOL ok)) {
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    queue = dispatch_queue_create("appdyno.snapshot", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
  });
  // only the taking is the main thread's: a whole window's PNG held it 100 ms and more
  CGImageRef image = captured(window, part);
  dispatch_async(queue, ^{
    done(written(image, file));
  });
}

void MVCopyImage(NSString *file) {
  NSImage *image = [[NSImage alloc] initWithContentsOfFile:file];
  if (!image) return;
  NSPasteboard *board = MVPlaceBoard();
  [board clearContents];
  [board writeObjects:@[image]];
}

NSImage *_Nullable MVPictureFitting(id source, NSSize points, CGSize *_Nullable pixels) {
  CGImageSourceRef from = [source isKindOfClass:NSData.class] ? CGImageSourceCreateWithData((__bridge CFDataRef)source, NULL) : CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:source], NULL);
  if (!from) return nil;
  NSDictionary *about = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(from, 0, NULL));
  CGSize whole = CGSizeMake([about[(id)kCGImagePropertyPixelWidth] doubleValue], [about[(id)kCGImagePropertyPixelHeight] doubleValue]);
  // a photo taken on its side is stood up, its sides with it
  if ([about[(id)kCGImagePropertyOrientation] integerValue] >= kCGImagePropertyOrientationLeftMirrored) whole = CGSizeMake(whole.height, whole.width);
  CGFloat scale = 1;
  for (NSScreen *screen in NSScreen.screens) scale = MAX(scale, screen.backingScaleFactor);
  // its longest side as the view fits it in, never larger than it is
  double fitted = MIN(1, MIN(points.width / MAX(1, whole.width), points.height / MAX(1, whole.height)));
  NSDictionary *fit = @{(id)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
                        (id)kCGImageSourceCreateThumbnailWithTransform: @YES,
                        (id)kCGImageSourceThumbnailMaxPixelSize: @(MAX(1, ceil(MAX(whole.width, whole.height) * fitted * scale)))};
  CGImageRef image = whole.width > 0 && whole.height > 0 ? CGImageSourceCreateThumbnailAtIndex(from, 0, (__bridge CFDictionaryRef)fit) : NULL;
  CFRelease(from);
  if (!image) return nil;
  if (pixels) *pixels = whole;
  NSImage *picture = [[NSImage alloc] initWithCGImage:image size:NSMakeSize(whole.width, whole.height)];
  CGImageRelease(image);
  return picture;
}

NSView *_Nullable MVViewNamed(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name]) return view;
  for (NSView *sub in view.subviews) {
    NSView *named = MVViewNamed(sub, name);
    if (named) return named;
  }
  return nil;
}

NSButton *_Nullable MVFindControl(NSView *view, NSString *name) {
  // a switch is clicked as a button is, and read by its state and whether it is enabled, which a button has too
  BOOL clicked = [view isKindOfClass:NSButton.class] || [view isKindOfClass:NSSwitch.class];
  if (clicked && [view.identifier isEqual:name]) return (NSButton *)view;
  NSMutableArray<NSView *> *inside = [NSMutableArray arrayWithArray:view.subviews];
  if ([view respondsToSelector:@selector(contentView)]) {
    NSView *content = [(id)view contentView];
    if (content) [inside addObject:content];
  }
  for (NSView *child in inside) {
    NSButton *found = MVFindControl(child, name);
    if (found) return found;
  }
  return nil;
}

static void addParts(NSView *view, NSView *top, double height, NSMutableArray *parts) {
  if (view.isHiddenOrHasHiddenAncestor || view.alphaValue < 0.05) return;
  // a secure field's text is a secret, and no part of what the window shows
  NSString *text = [view isKindOfClass:NSSecureTextField.class] ? nil : [view isKindOfClass:NSTextField.class]          ? ((NSTextField *)view).stringValue
                                                                    : [view isKindOfClass:NSButton.class]               ? ((NSButton *)view).title
                                                                    : [view conformsToProtocol:@protocol(MVShowsWords)] ? ((id<MVShowsWords>)view).shownWords
                                                                                                                        : nil;
  NSImage *symbol = [view isKindOfClass:NSImageView.class] ? ((NSImageView *)view).image : [view isKindOfClass:NSButton.class] ? ((NSButton *)view).image
                                                                                                                               : nil;
  // a text view's words, as a log or a body shows them, by their head: lines, apart from a field's one
  BOOL lines = [view isKindOfClass:NSTextView.class];
  if (lines) text = ((NSTextView *)view).string;
  if (lines && text.length > 500) text = [text substringToIndex:[text rangeOfComposedCharacterSequenceAtIndex:500].location];
  if (text.length || symbol.size.width > 0 || [view isKindOfClass:MVInk.class]) {
    NSRect at = [view convertRect:view.bounds toView:top];
    NSString *kind = lines ? @"lines" : @"text";
    [parts addObject:@{@"text": text ?: @"",
                       @"kind": text.length ? kind : @"symbol",
                       @"x": @(NSMinX(at)),
                       @"y": @(height - NSMaxY(at)),
                       @"w": @(at.size.width),
                       @"h": @(at.size.height)}];
  }
  for (NSView *child in view.subviews) addParts(child, top, height, parts);
}

NSArray<NSDictionary *> *MVWindowParts(NSWindow *window) {
  NSView *top = window.contentView.superview;
  NSMutableArray *parts = [NSMutableArray array];
  addParts(top, top, top.bounds.size.height, parts);
  return parts;
}

BOOL MVWriteWindow(NSWindow *window, NSString *file) {
  return MVWriteWindowPart(window, NSZeroRect, file);
}
