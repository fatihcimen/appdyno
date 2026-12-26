// What the Inspector's own files share: its tabs, and the segments of a tab of more than one pane.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVInspector () {
@package
  NSArray<NSButton *> *_tabs;
  /// Each tab's width: its symbol's, and the chosen one's with its name.
  NSLayoutConstraint *_tabWide[MVTabs];
  /// Under the row of tabs, over a tab's segments and panes.
  NSView *_rule;
  /// Each tab's segments, where it holds more than one pane.
  MVSegments *_segments[MVTabs];
  /// The pane each tab shows as it is chosen: the one it showed last, in this window.
  NSInteger _kept[MVTabs];
}
@property(nonatomic, readwrite) NSInteger chosen;
@end

/// The chosen tab's ground: the accent this strong.
extern const double MVTabAlpha;

@interface MVInspector (Tabs)
/// The row of tabs: a tab's segments are made as it is first shown.
- (NSStackView *)makeTabs;
/// Its tab, by its name, and its segment say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane;
/// What a pane stands under: its tab's segments, or the rule under the tabs.
- (NSView *)headOver:(NSInteger)pane;
@end

NS_ASSUME_NONNULL_END
