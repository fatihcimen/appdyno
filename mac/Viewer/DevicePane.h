// The Device pane's state, which its two files share: the one that lays it out and says what the parent read, and the
// one that turns what a person does with a row into what it sends.
#import "DeviceCertificate.h"
#import "EmptyState.h"
#import "Wait.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVDevicePane () {
  NSArray<MVConditionRow *> *_ordered;
  NSMutableDictionary<NSString *, MVConditionRow *> *_rows;
  /// The one wait of all its rows, and the row that keeps it at the column's edge, gone with it.
  MVWaitView *_reading;
  NSView *_readingRow;
  /// The rows, and in their place why the filter keeps none.
  NSScrollView *_scroll;
  NSButton *_back;
  /// The change on its way, and those asked after it, each sent once the one before it is answered.
  NSDictionary *_asked;
  NSMutableArray<NSDictionary *> *_queue;
  MVCertificateRow *_certificate;
  /// The presets saved, each set as it is chosen, and the popover that names what is changed now, made as first asked.
  NSPopUpButton *_presets;
  NSPopover *_saving;
  NSTextField *_presetName;
  NSString *_platform;
  /// What it adds once first in a window, a pass at a time, while none is asked for.
  NSMutableArray<dispatch_block_t> *_later;
  /// The passes its rows took to come, for the self test.
  NSInteger _steps;
  /// What a person types to keep the rows that name it, and what is said in a room of its own where it keeps none.
  NSSearchField *_filter;
  MVEmptyState *_none;
  NSView *_room;
  /// Each heading with its card, the stack its rows stand in, and its rows; and the rows come so far, of every section.
  NSArray<NSDictionary *> *_sections;
  NSMutableSet *_arrived;
  /// What the device has none of: the line that opens to it, and each by its title with why, as last said.
  NSButton *_foldOpen;
  NSTextField *_foldTitle;
  NSView *_foldHead, *_foldCard;
  NSStackView *_foldLines;
  NSString *_foldSaid;
  /// The device is a phone, whose rows it has none of fold under a phone's word.
  BOOL _phone;
}
/// The rows changed here, by name, and the certificate where one put on from here is trusted.
- (NSSet<NSString *> *)changedNow;
- (void)sendNext;
- (void)markWaiting;
@end

/// Where its rows stand: by the filter, by section, and folded where the device has none of them.
@interface MVDevicePane (Rows)
/// The filter, made: it stands above the rows.
- (NSSearchField *)makeFilter;
/// What adds each heading and its card, then each of its rows, a block a step, and the fold last, to `column`.
- (NSMutableArray<dispatch_block_t> *)laterFor:(NSArray<NSArray *> *)groups in:(NSStackView *)column;
/// Every section and the fold again, as a filter or a read left them.
- (void)placeRows;
@end

/// A choice as wide as its row gives it: its height alone is its own, asked of the system once. On macOS 26 a pop-up's size is
/// a layout of SwiftUI's, five milliseconds each, which a width set in advance does not spare.
@interface MVFixedChoice : NSPopUpButton
@end
/// A switch whose size is asked of the system once: every switch's is the same, and each ask a layout of SwiftUI's.
@interface MVSizedSwitch : NSSwitch
@end

/// The presets in the foot.
@interface MVDevicePane (Presets)
- (NSPopUpButton *)makePresets;
/// The presets as the parent last said them.
- (void)showPresets:(NSArray *)presets;
@end

/// What a person does with a row, sent as the op takes it, and Restore All.
@interface MVDevicePane (Acts) <MVConditionTarget>
- (void)putBack:(id)sender;
@end

NS_ASSUME_NONNULL_END
