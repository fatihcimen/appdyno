// What stands where there is nothing to show, or not yet: in the middle of the Network window, and of a pane's room.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// One state of a window or a pane with nothing to list, in the middle of the room it has: its mark, a title, a sentence of
/// what to do or why, and under them the one button a person came for with what is chosen beside it. Its words
/// run no wider than a person reads; its buttons take what theirs need. A part of a pane with nothing in it, as Performance's
/// results, has a quiet sentence in its place and none of this.
@interface MVEmptyState : NSStackView
/// Found by `name`, and its title, its words and its sign of a wait by that with Title, Words and Waits after it. `acts`
/// stand under the words, in their order. `inPane`: smaller, for the Inspector's width.
- (instancetype)initWithName:(NSString *)name symbol:(NSString *)symbol acts:(NSArray<NSView *> *)acts inPane:(BOOL)inPane;
@property(nonatomic, readonly) NSTextField *title, *words;
/// Its mark: quiet ink, but for one a person has to see to.
- (void)mark:(NSString *)symbol color:(NSColor *)color;
/// Something is waited for: a small wheel turns in the mark's place while a person sees it, once it has taken longer
/// than a quick answer does.
@property(nonatomic) BOOL waits;
/// What there is to know past the sentence, folded under `name`More until a person opens it; none, and no fold.
@property(nonatomic, copy, nullable) NSString *detail;
- (void)say:(NSString *)title words:(NSString *)words;
/// Sentences that came whole, as a request's card says why it shows nothing: the first, without its stop, is the title.
- (void)sayWhole:(NSString *)sentences;
/// Its words at the size chosen for text, in a part whose other words stand at it.
- (void)takeTextSize;
/// Its buttons under the words, where they stood elsewhere meanwhile.
- (void)offer:(NSArray<NSView *> *)acts;
/// The room it stands in the middle of, a little over the half, which takes the height left to it. One too short for all of
/// it goes without the mark, which says the least.
- (NSView *)room;
@end

NS_ASSUME_NONNULL_END
