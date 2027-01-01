// What the checks of a request's card share: the checks of each of its parts, and the words of a window cut in it.
#import "NetworkCard.h"
#import "NetworkPane.h"

NS_ASSUME_NONNULL_BEGIN

/// A body on the card: a JSON one as a tree and as its text, what is looked for in it, what is done with a value, and a
/// picture; with its parts as the parent gave them.
void MVCheckNetworkBody(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts);
/// The ways a body that is no JSON is shown.
void MVCheckNetworkForms(MVNetworkPane *pane, NSDictionary *parts);
/// The paths a person writes to a value of a JSON body, and the ones its rows copy.
void MVCheckNetworkPaths(void);
/// Names and what each holds on the card, `NetworkFields.swift`: a request's headers.
void MVCheckNetworkFields(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts);
/// The head of the card, `NetworkHead.swift`: how a request ended, what it is called by and what is done with it.
void MVCheckNetworkHead(void);
/// The tabs of the card, `NetworkTabs.swift`, and the pages of what was sent and of how its time was spent.
void MVCheckNetworkTabs(void);
/// Which tab a request opens on, `NetworkDetailOpens.m`.
void MVCheckNetworkOpens(void);
/// Changes, `NetworkChanges.swift`: what a request is compared with, and what comes of it.
void MVCheckNetworkChanges(void);
/// The page a request's card holds under a tab, where it has shown it; and that tab chosen, as a person's press does.
NSView<MVCardPage> *_Nullable MVNetworkPageOf(MVNetworkDetailView *card, NSString *tab);
void MVNetworkChooseTab(MVNetworkDetailView *card, NSString *tab);
/// The window's own words cut in a pane made anew, in its window at the least size it takes, in English and in Turkish,
/// as `set` leaves it, its toolbar with it.
NSArray<NSString *> *MVNetworkCutIn(void (^set)(MVNetworkPane *fresh));

/// A picture of so many points with two pixels each way in every one, on any screen: with one, a thin digit has too few
/// of its colour to be told from an edge.
NSBitmapImageRep *MVTwoPixels(NSSize size);

@class MVPhonePage;
/// The code on the page is as many pixels as its window's screen has where it stands; and that on each kind of screen.
BOOL MVSharpCode(MVPhonePage *page);
void MVCheckNetworkScreens(NSDictionary *phone);

NS_ASSUME_NONNULL_END
