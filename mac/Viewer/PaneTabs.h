// The row of the Inspector's tabs, each by its name: its symbol over its word, as wide as the word. Where the row is too
// narrow for all seven words, the tabs are their symbols and the one chosen has its word beside it.
#import "SlidingPlate.h"
#import "Style.h"

NS_ASSUME_NONNULL_BEGIN

/// One of them: what it is found by, its word and its symbol.
NS_SWIFT_UI_ACTOR
@interface MVPaneTab : MVBarButton <MVFitsWords>
@end

NS_SWIFT_UI_ACTOR
@interface MVPaneTabs : NSView
- (instancetype)initWithNames:(NSArray<NSString *> *)names titles:(NSArray<NSString *> *)titles symbols:(NSArray<NSString *> *)symbols;
@property(nonatomic, readonly) NSArray<MVPaneTab *> *tabs;
@property(nonatomic) NSInteger chosen;
/// A person chose another, with the pointer, a key or VoiceOver.
@property(nonatomic, copy, nullable) void (^onChoose)(NSInteger at);
/// Whether each says its word in the room there is.
@property(nonatomic, readonly) BOOL named;
@end

/// As high as a group of the window's bar, whose band the row stands in.
static const double MVPaneTabsHigh = 36;
/// The chosen tab's ground: the accent this strong.
static const double MVTabAlpha = 0.14;

NS_ASSUME_NONNULL_END
