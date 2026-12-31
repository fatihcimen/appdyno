// What the checks of the hub's pages share: a real click, what it asked of the parent, and what the page says.
#import "HubParts.h"

NS_ASSUME_NONNULL_BEGIN

/// A real click, and the one word it asked of the parent.
NSDictionary *_Nullable MVPlaceClicked(MVHub *hub, NSString *name);
BOOL MVPlaceHas(MVHub *hub, NSString *name);
/// All the hub's window says, part by part.
NSString *MVPlaceSays(MVHub *hub);
/// The buttons under a view that a screen reader hears by the same words.
NSArray<NSString *> *MVHeardAlike(NSView *view);
/// The views of a kind under a view, top to bottom.
NSArray *MVKindsIn(NSView *view, Class kind);
/// AI Clients, which stands in the hub's room.
void MVCheckClients(MVHub *hub);
void MVCheckSample(void);

NS_ASSUME_NONNULL_END
