// The Logs pane's state, which its parts in two files share: the log and its search in `LogPane.m`, the app's crash
// reports in `LogCrashes.m`.
#import "Inspector.h"
#import "LogText.h"
#import "PaneHead.h"
#import "Place.h"
#import "Wait.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVLogPane () {
  NSArray<MVAccentButton *> *_sections;
  NSView *_logPart, *_crashPart, *_find, *_buttons, *_logCard, *_slack;
  NSPopUpButton *_level;
  NSSearchField *_search;
  /// How many times the search's words stand in the lines kept, beside the search.
  NSTextField *_found;
  MVSymbolButton *_pause, *_copy;
  /// Whose log it follows, or that it is paused; and what a device says of its log, in the band under.
  MVPaneHead *_head;
  /// What an empty card says: that the search holds no line; and that the app's first line is awaited, with a spinner.
  NSTextField *_crashNote, *_empty;
  MVWaitView *_waiting;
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
