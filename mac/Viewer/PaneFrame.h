// The one column every pane of the Inspector stands in: its segments, a line of state, what narrows what it lists, what it
// shows, and its foot, each at one height whichever pane is chosen, so that the eye finds a part where the pane before had
// it. A pane gives its parts and lays none of them out.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVPaneFrame : NSView
/// Stands in `pane` and fills it. `segments`: the pane's own, where its tab has none. `narrows`: a filter, a level or a
/// standard, in one row. `shows`: one under another, in what room is left. `adds` stands at the foot's leading edge, and
/// `acts` at its trailing one, what the pane is for last. A part a pane has not gives its place to the next.
- (instancetype)initIn:(NSView *)pane segments:(nullable MVSegments *)segments head:(MVPaneHead *)head narrows:(NSArray<NSView *> *)narrows shows:(NSArray<NSView *> *)shows adds:(NSArray<NSView *> *)adds acts:(NSArray<NSView *> *)acts;
@property(nonatomic, readonly, nullable) MVSegments *segments;
@property(nonatomic, readonly) MVPaneHead *head;
/// The row of what narrows, and the foot, its rule at its top.
@property(nonatomic, readonly) NSView *narrows, *foot;
/// What the pane shows, an answer first where there is one.
@property(nonatomic, readonly) NSStackView *shows;
/// Whether what the pane shows now has parts to choose from, something to narrow, or something to press at the foot.
@property(nonatomic) BOOL hasSegments, hasNarrows, hasFoot;
@end

@interface MVInspector (Column)
/// How far under this view's top the first line of a state's title has its middle, whatever pane says it.
@property(nonatomic, readonly) double stateLine;
@end

NS_ASSUME_NONNULL_END
