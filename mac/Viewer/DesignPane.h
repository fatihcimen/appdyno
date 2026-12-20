// The Inspector's Design pane: the screen shown compared with a design's frame, by a Figma link or a frame's file, as
// `check_screen` `design` compares it for an agent; the differences by kind; and a comment a person writes, posted in Figma.
#import "Inspector.h"
#import "PaneHead.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// A difference's words in the Mac's language: what stands apart, part by part, as compare.ts says each.
NSString *MVDesignSays(NSDictionary *row);
/// Where a difference stands on the screen, as the mark takes it: where the screen has it, else where the design does.
NSDictionary *_Nullable MVDesignPlaceOf(NSDictionary *row);
/// The symbol of a kind of difference, and its word, in English: a colour is never all that tells one from another.
NSString *MVDesignSymbol(NSString *kind);
NSString *MVDesignKind(NSString *kind);
/// A Figma link, or the path of a frame's file, `.json` or `.xml`, that a drag holds; nil where it holds neither.
NSString *_Nullable MVDesignIn(NSPasteboard *board);

/// The differences by kind, Differs, Missing and Extra, each saying how sure it is; one chosen is marked on the picture and
/// said whole under the list, with Open in Figma, Copy, and Comment in Figma… where the token has the scope to comment. A
/// link compared with no token saved says where to save one; a frame's file needs none. The parent compares; this pane
/// lists what it was told, and the window draws it over the device by the compare bar.
@interface MVDesignPane : NSView <MVAsks, MVHeaded, NSTextFieldDelegate>
@property(nonatomic, copy, nullable) void (^onMark)(NSDictionary *_Nullable rect);
/// A comparison came: the window draws it over the device; nil, none.
@property(nonatomic, copy, nullable) void (^onCompare)(NSDictionary *_Nullable compared);
/// It shows, as the Inspector says: how Figma's token stands is asked as it comes into sight.
@property(nonatomic) BOOL watching;
/// A link or a frame's file put in the field and compared, as Compare does with what was typed.
- (void)compare:(NSString *)design;
/// The field takes the keyboard.
- (void)focus;
/// A difference chosen by its key, as a click on its row chooses it; nil, none.
- (void)choose:(nullable NSString *)key;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
@property(nonatomic, readonly) NSString *said;
/// The comparison shown, as the parent told it; nil, none.
@property(nonatomic, readonly, nullable) NSDictionary *compared;
@end

/// The pane's state, which its parts in two files share.
@interface MVDesignPane () {
  MVPaneHead *_head;
  NSTextField *_field;
  NSButton *_compare, *_choose, *_settings;
  /// Where a link needs a token and none is saved: the words, and Open Settings… beside them.
  NSView *_token;
  MVList *_list;
  NSView *_card;
  NSTextField *_cardTitle, *_cardWords, *_notes;
  NSButton *_open, *_copy, *_comment;
  /// What was last asked to be compared, which Refresh compares again.
  NSString *_asked;
  NSString *_chosen;
  BOOL _marked;
}
/// The difference chosen, as the parent told it; nil, none.
- (nullable NSDictionary *)chosenRow;
@end

/// What a person does with a difference: open its node in Figma, copy it, or post a comment pinned to it.
@interface MVDesignPane (Acts) <NSMenuItemValidation>
/// The buttons under the chosen difference.
- (NSView *)cardButtons;
/// The list's rows offer Open in Figma and Copy too.
- (void)offerOnRows;
/// What may be done with the difference chosen, as it and the token stand.
- (void)enableActs;
- (void)openInFigma:(nullable id)sender;
- (void)copyDifference:(nullable id)sender;
- (void)commentInFigma:(nullable id)sender;
/// The parent's word of a comment posted, or why not.
- (void)posted:(NSDictionary *)answer;
/// For a test: the comment sheet that stands, its words, and Post, as a click presses it.
@property(nonatomic, readonly, nullable) NSWindow *commentSheet;
@property(nonatomic, readonly) NSString *commentWords;
- (void)postComment:(nullable id)sender;
@end

NS_ASSUME_NONNULL_END
