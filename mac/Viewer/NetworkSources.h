// The sidebar of the Network window, left of its list where the window has the room: a row for all the requests, for the
// problems, for those that were mocked, are paused or pinned, and for each host, with an iPhone's own services under a heading of
// theirs. A row chosen narrows the list as the scope bar's chips and menus do, and shows what they chose.
#import "Choices.h"
#import "NetworkPane.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkSources : NSView
- (instancetype)initWithFilter:(MVFilterField *)filter scope:(MVNetworkScope *)scope;
/// Each host with how many requests it has and how many are problems. Of an iPhone's capture, the hosts of the phone's own
/// services stand apart; and those that come after a person hid them all are hidden too, so it is told before the list is
/// narrowed.
- (void)tellHosts:(NSDictionary<NSString *, NSArray<NSNumber *> *> *)hosts ofPhone:(BOOL)iPhone;
/// The rows and the one chosen, as the scope bar last counted and as the list is narrowed now.
- (void)tell;
/// What the hosts were last counted of: the same is not counted twice.
@property(nonatomic, weak, nullable) id countedOf, countedBy;
/// Another text size, before it takes it: it goes where the window has no room for it now, in a pass before the list's.
/// After it, the details stood under the list for the pass between.
@property(nonatomic, copy, nullable) void (^onSize)(void);
/// It comes or goes in the pass that runs: its room is the list's, and the card beside the list keeps its width.
@property(nonatomic) BOOL turning;
/// A person hid all of the phone's own services.
@property(nonatomic, readonly) BOOL hidesServices;
/// What stands at its foot under a thin rule, as tall as it asks; nothing where nil.
@property(nonatomic, nullable) NSView *foot;
@property(nonatomic, readonly) NSTableView *tableView;
/// Each row as a person reads it: its words, how many, and what its marks say. And the one chosen.
@property(nonatomic, readonly) NSArray<NSString *> *said;
@property(nonatomic, readonly, nullable) NSString *chosen;
@end

@interface MVNetworkPane (Sources) <MVTakesTextSize>
/// Made with the pane: the sidebar and, right of it, the room for the rest, which is returned.
- (NSView *)makeSources;
/// It stands where there is a list, the window has the room, and a person did not put it away.
- (void)fitSources;
@property(nonatomic, readonly) BOOL sourcesStand, roomForSources;
/// An iPhone over Wi-Fi at its foot, by the name the window has for it.
- (void)tellFoot;
/// How wide the room right of it is.
@property(nonatomic, readonly) CGFloat listRoom;
/// The hosts counted, before the list is narrowed; nothing is counted twice, or for a sidebar that is not there.
- (void)countHosts;
/// A person shows it or puts it away, kept for the next window too: by the toolbar, the menu bar, or Control-Command-S.
- (void)toggleSidebar:(nullable id)sender;
- (BOOL)validateSidebar:(NSMenuItem *)item;
@end

/// The least room in which the list and the card stand side by side.
@interface MVNetworkPane (Beside)
@property(nonatomic, readonly) CGFloat besideLeast;
@end

NS_ASSUME_NONNULL_END
