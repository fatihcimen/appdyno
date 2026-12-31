// What the Inspector's own files share: its tabs, and the segments of a tab of more than one pane.
#import "Inspector.h"
#import "SlidingPlate.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVInspector () {
@package
  NSArray<NSButton *> *_tabs;
  /// What the tab chosen stands on.
  MVSlidingPlate *_plate;
  /// How far under the Inspector's top the row of tabs stands: lower where the name of the tab chosen stands over it.
  NSLayoutConstraint *_rowTop;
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
/// How far under the Inspector's top its tabs stand.
static const double MVTabsUnder = 8, MVInspectorInset = 16;
/// The tabs as they stand, dim and for no click: what an Inspector with no device's panes shows, and nothing in words.
NSStackView *MVDimTabs(void);

@interface MVInspector (Tabs)
/// The row of tabs: a tab's segments are made as it is first shown.
- (NSStackView *)makeTabs;
/// The name's room over the tabs, where it stands there.
- (void)roomForName:(double)room;
/// The plate under the tab chosen, from under the one before where a person chose it.
- (void)standPlate:(BOOL)slides;
/// Its tab and its segment say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane;
/// What a pane stands under: its tab's segments, or the rule under the tabs.
- (NSView *)headOver:(NSInteger)pane;
@end

NS_ASSUME_NONNULL_END
