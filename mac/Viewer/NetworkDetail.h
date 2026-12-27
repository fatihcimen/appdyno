// What the files of a request's card share: its head, its tabs and their pages, and the editors that stand in their place.
#import "EmptyState.h"
#import "Network.h"
#import "NetworkCard.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

@class MVRequestEditor;

/// What stands between the card's edge and what it holds.
#define MVCardInsetWide 14.0

@interface MVNetworkDetailView () <MVTakesTextSize> {
  MVNetworkHead *_top;
  NSLayoutConstraint *_topHigh;
  /// Why the tab chosen has nothing to read, in the middle of the well; and the same as it was given.
  MVEmptyState *_none;
  NSString *_noneSaid;
  /// The request the editor was opened on to send it again, by its id.
  NSString *_repeating;
  /// A new request is written in the card's place.
  BOOL _writes;
  MVCardTabs *_tabs;
  /// The tab a person chose last, which the next request opens on; a socket or a stream has its own.
  NSString *_tab, *_socketTab;
  /// The tab of the request shown is not settled yet, by a person or by what there is of it to read.
  BOOL _opens;
  /// Each tab's page, by its name, made as it first shows: one keeps its place while another is read.
  NSMutableDictionary<NSString *, NSView<MVCardPage> *> *_pages;
  NSStackView *_rows, *_all;
  /// The editor of a request held or sent again, and that of a new one, which keeps what was written of it while another
  /// request is read: each made as it is first shown, in place of the tabs and the well.
  MVRequestEditor *_held, *_new;
  NSView *_well;
  NSDictionary *_entry, *_parts;
  BOOL _reading;
}
/// The page of the tab chosen, or in its place why there is nothing to read in it.
- (void)fill;
/// The head of the card, and how many of what each tab holds.
- (void)fillHead;
@end

@interface MVNetworkDetailView (Opens)
/// The tab the request opens on, till one is chosen for it.
- (void)openTab;
@end

/// What the card asks of its editors.
@interface MVNetworkDetailView (Editors)
/// An editor stands in place of the tabs and the well: a new request's, or that of one a rule holds or that is sent
/// again.
- (BOOL)fillEditor;
@end

NS_ASSUME_NONNULL_END
