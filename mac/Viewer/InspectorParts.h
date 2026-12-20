// What the Inspector's own files share: its tabs, the segments of a tab of more than one pane, and the line of its name.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVInspector () {
@package
  NSArray<NSButton *> *_tabs;
  NSTextField *_paneName, *_paneOf;
  NSString *_state;
  /// Each tab's segments, where it holds more than one pane.
  MVSegments *_segments[MVTabs];
  /// The pane each tab shows as it is chosen: the one it showed last, in this window.
  NSInteger _kept[MVTabs];
}
@property(nonatomic, readwrite) NSInteger chosen;
@end

@interface MVInspector (Tabs)
/// The row of tabs: a tab's segments are made as it is first shown.
- (NSStackView *)makeTabs;
/// Its tab, its segment and the line of its name say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane;
/// The line under the pane's name: the device it reads, and how that one's stream stands.
- (NSTextField *)makeOf;
- (void)sayOf;
/// What a pane stands under: its tab's segments, or the line of what it reads.
- (NSView *)headOver:(NSInteger)pane;
@end

NS_ASSUME_NONNULL_END
