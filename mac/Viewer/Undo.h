// A deed done with no question, and what takes it back: the window's toast with its button, and Edit › Undo by its name.
#import "Toast.h"

NS_ASSUME_NONNULL_BEGIN

/// What a person did at once, with no question before it, said with what takes it back, `action`, which `back` does once:
/// by the toast's button, and by Edit › Undo as `name` once it has gone, as a Mac app undoes what was done in its window;
/// with no `name`, by the button alone. `at`: the view it was done in, or the window.
MVToastView *_Nullable MVToastUndo(NSResponder *_Nullable at, NSString *words, NSString *action, NSString *_Nullable name, dispatch_block_t back);
/// The same for a deed the parent answered it can put back, which `send` asks of it: nil where it answered none.
MVToastView *_Nullable MVToastAnswered(NSResponder *_Nullable at, NSDictionary *answer, void (^send)(NSDictionary *message));

NS_ASSUME_NONNULL_END
