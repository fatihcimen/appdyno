// The Design pane's states for the sweep, each looked at as the sweep looks at a surface, and pictured where pictures are
// asked for: nothing compared with no token saved, a difference chosen and outlined over the device, Onion Skin, Side by
// Side, and the sheet a comment is written in.
#import "DesignPane.h"
#import "Figma.h"
#import "SelfTest.h"
#import "WindowParts.h"

/// Only the variants the book compares, English in the light look and Turkish in the dark, at the two sizes where the
/// Inspector stands beside a device as a person has it: the hub's and the largest.
void MVSweepDesign(NSAppearanceName appearance, NSSize size, NSString *variant) {
  if (!([variant hasPrefix:@"en-light-"] || [variant hasPrefix:@"tr-dark-"]) || (size.width != 1240 && size.width != 1600)) return;
  // what the window says to its parent stays here: how Figma's token stands, asked as the pane shows
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *window = MVDesignWindow(appearance, size);
  MVDesignPane *pane = window.inspector.design;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [MVFigma.shared heard:@{@"saved": @NO,
                          @"cache": @{}}];
  MVSweepLook(window.nsWindow, @"window: design, nothing compared, no token saved");
  [MVFigma.shared heard:@{@"saved": @YES,
                          @"scopes": @[@"file_content:read", @"file_comments:write"],
                          @"cache": @{}}];
  [pane show:MVDesignSaid(0, MVDesignPicture())];
  MVPumpUntil(2, ^BOOL {
    return window.designShow.picture.contents != nil;
  });
  [pane choose:@"1"];
  MVSweepLook(window.nsWindow, @"window: design, a difference chosen, outlined over the device");
  window.designShow.mode = MVDesignOnion;
  MVSweepLook(window.nsWindow, @"window: design, onion skin");
  window.designShow.mode = MVDesignBeside;
  MVSweepLook(window.nsWindow, @"window: design, side by side");
  window.designShow.mode = MVDesignOverlay;
  [pane commentInFigma:nil];
  MVPump(0.1);
  if (pane.commentSheet) {
    MVSweepLook(pane.commentSheet, @"window: design, comment in Figma");
    [window.nsWindow endSheet:pane.commentSheet];
  } else MVSweepMissing(@"window: design, comment in Figma");
  [window.nsWindow orderOut:nil];
  MVTapEmits(nil);
}
