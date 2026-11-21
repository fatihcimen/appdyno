// What stands under a device's glass, and a package dropped on it: installed on the device by the Apps pane, which opens.
#import "AppsPane.h"
#import "WindowParts.h"

@implementation MVRootView
- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self.backdrop repaint];
}

- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  if (self.onResize) self.onResize();
}

/// A sidebar or an Inspector that opens or closes moves the insets, and no frame.
- (void)layout {
  [super layout];
  if (self.onResize) self.onResize();
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  return self.onDrop && MVPackageIn(sender.draggingPasteboard) ? NSDragOperationCopy : NSDragOperationNone;
}

- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  NSString *path = MVPackageIn(sender.draggingPasteboard);
  return path && self.onDrop && self.onDrop(path);
}
@end

@implementation MVWindow (Drop)

- (void)takeDrops {
  [_root registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
  __weak MVWindow *weak = self;
  _root.onDrop = ^BOOL(NSString *path) {
    return [weak dropped:path];
  };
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
