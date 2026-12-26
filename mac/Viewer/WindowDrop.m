// What stands under a device's glass, and a package dropped on it or chosen by File › Install App…: installed on the
// device by the Apps pane, which opens. A Figma link or a frame's file dropped there is compared by the Design pane.
#import "AppsPane.h"
#import "DesignPane.h"
#import "WindowParts.h"

NSString *const MVDropInstalls = @"Drop to install", *const MVDropCompares = @"Drop to compare";

@implementation MVRootView
- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self.backdrop repaint];
}

- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  // The split view can set the size several times before the safe area settles.
  // Lay out the screen, bezel and controls together on the ensuing layout pass.
  self.needsLayout = YES;
}

/// A sidebar or an Inspector that opens or closes moves the insets, and no frame.
- (void)layout {
  [super layout];
  if (self.onResize) self.onResize();
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  NSString *does = self.onDrop && MVPackageIn(sender.draggingPasteboard) ? MVDropInstalls : self.onDesign && MVDesignIn(sender.draggingPasteboard) ? MVDropCompares
                                                                                                                                                   : nil;
  if (self.onOver) self.onOver(does);
  return does ? NSDragOperationCopy : NSDragOperationNone;
}

- (void)draggingExited:(id<NSDraggingInfo>)sender {
  if (self.onOver) self.onOver(nil);
}

- (void)draggingEnded:(id<NSDraggingInfo>)sender {
  if (self.onOver) self.onOver(nil);
}

- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  NSString *design = self.onDesign ? MVDesignIn(sender.draggingPasteboard) : nil;
  if (design) return self.onDesign(design);
  NSString *path = MVPackageIn(sender.draggingPasteboard);
  return path && self.onDrop && self.onDrop(path);
}
@end

@implementation MVWindow (Drop)

- (void)takeDrops {
  [_root registerForDraggedTypes:@[NSPasteboardTypeFileURL, NSPasteboardTypeURL, NSPasteboardTypeString]];
  __weak MVWindow *weak = self;
  _root.onDrop = ^BOOL(NSString *path) {
    return [weak dropped:path];
  };
  _root.onDesign = ^BOOL(NSString *design) {
    return [weak compareDropped:design];
  };
  _root.onOver = ^(NSString *does) {
    [weak dropOver:does];
  };
}

/// A package or a design held over the device: its edge says it is taken there, and the capsule what for. A package is,
/// where an install could start now.
- (void)dropOver:(nullable NSString *)does {
  if ([does isEqual:MVDropInstalls] && [(MVAppsPane *)[_inspector madePane:MVPaneApps] answer].waiting) does = nil;
  if (does == _line.over) return;
  _line.over = does;
  [self showState];
}

/// File › Install App…: a package chosen in a panel, installed as one dropped on the device is.
- (void)chooseInstall {
  __weak MVWindow *weak = self;
  MVChoosePackage(_window, ^(NSString *path) {
    [weak dropped:path];
  });
}

/// The Apps pane shows what comes of it, so it opens; one install at a time, as the pane takes them.
- (BOOL)dropped:(NSString *)path {
  if (_inspector.apps.answer.waiting) return NO;
  // as the toolbar's Inspector button opens it: a window of its own grows to take it, where a narrow one gave it way
  if (!self.inspecting) [self toggleInspector];
  [self showPane:MVPaneApps];
  [_inspector.apps install:path];
  return YES;
}

@end
