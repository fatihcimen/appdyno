// The Logs pane's state, which its parts in two files share: the log and its search in `LogPane.m`, the app's crash
// reports in `LogCrashes.m`.
#import "EmptyState.h"
#import "Inspector.h"
#import "LogText.h"
#import "PaneHead.h"
#import "Place.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVLogPane () {
  MVSegments *_sections;
  NSView *_logPart, *_crashPart, *_find, *_buttons, *_logCard;
  NSPopUpButton *_level;
  NSSearchField *_search;
  /// How many times the search's words stand in the lines kept, beside the search; while a long log is searched past a
  /// hitch, a spinner in its place.
  NSTextField *_found;
  NSProgressIndicator *_searching;
  /// The search the pane's width, or beside what stands at its end.
  NSLayoutConstraint *_toEnd, *_beside;
  /// How the lines are set.
  MVLogLook *_look;
  MVSymbolButton *_pause, *_copy;
  /// Whose log it follows, or that it is paused; and what a device says of its log, in the band under.
  MVPaneHead *_head;
  /// What an empty card says: that the search holds no line; and that the app's first line is awaited, with a spinner.
  NSTextField *_crashNote;
  /// Over the card while no line stands in it, in a room of its own: the first is waited for, or none holds what is sought.
  MVEmptyState *_none;
  NSView *_room;
  /// In place of the search and the card where the device gives no log at all, or no app is in front: why, in a room of its
  /// own.
  MVEmptyState *_away;
  NSView *_awayRoom;
  NSTextView *_text, *_report;
  MVList *_crashes;
  NSMutableArray<NSDictionary *> *_lines, *_held;
  /// How long each kept line stands in the text: none for one the level or the search leaves out.
  NSMutableArray<NSNumber *> *_shown;
  /// How many times the search's words stand in each kept line.
  NSMutableArray<NSNumber *> *_hits;
  /// Each kept line's text as it reads with no search, or NSNull where it was made under one: the whole log again after
  /// a search is joined from these, where making each line anew held that pass past 100 ms on a hosted Mac.
  NSMutableArray *_made;
  /// Lines that came while a long log was made under a search, off the main thread: they follow it in.
  NSMutableArray<NSDictionary *> *_later;
  /// Each making's number, the newest the only one shown; and whether one is under way.
  NSUInteger _generation;
  BOOL _making;
  NSArray<NSDictionary *> *_reports;
  NSString *_app, *_note, *_said;
  BOOL _paused;
}
@end

/// The app's crash reports, beside its log.
@interface MVLogPane (Crashes)
- (NSView *)crashPart;
/// The parent's `crashes`, listed.
- (void)listCrashes:(NSDictionary *)message;
- (void)showReport:(nullable NSString *)key;
@end

NS_ASSUME_NONNULL_END
