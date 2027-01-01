// What the Inspector's own files share: its tabs, and the segments of a tab of more than one pane.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVInspector () {
@package
  /// Under the row of tabs, over a tab's segments and panes; and how far under the Inspector's top: at it, or lower where
  /// the tabs stand in the Inspector and not in the window's bar.
  NSView *_rule;
  NSLayoutConstraint *_ruleTop;
  /// Each tab's segments, where it holds more than one pane.
  MVSegments *_segments[MVTabs];
  /// The pane each tab shows as it is chosen: the one it showed last, in this window.
  NSInteger _kept[MVTabs];
}
@property(nonatomic, readwrite) NSInteger chosen;
@end

static const double MVInspectorInset = 16;
/// The row of tabs, the first one chosen; and dim, for no click: what an Inspector with no device's panes shows.
MVPaneTabs *MVMadeTabs(void);
MVPaneTabs *MVDimTabs(void);

@interface MVInspector (Tabs)
/// The row of tabs: a tab's segments are made as it is first shown.
- (MVPaneTabs *)makeTabs;
/// The tabs' room in the Inspector, where they stand there and not in the window's bar.
- (void)roomForTabs:(double)room;
/// Its tab and its segment say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane;
/// What a pane stands under: its tab's segments, or the rule under the tabs.
- (NSView *)headOver:(NSInteger)pane;
@end

NS_ASSUME_NONNULL_END
