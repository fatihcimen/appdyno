// The Device pane's state, which its two files share: the one that lays it out and says what the parent read, and the
// one that turns what a person does with a row into what it sends.
#import "DeviceCertificate.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVDevicePane () {
  NSArray<MVConditionRow *> *_ordered;
  NSMutableDictionary<NSString *, MVConditionRow *> *_rows;
  NSTextField *_reading;
  /// What was changed here, by name, beside Restore All.
  NSTextField *_changes;
  NSButton *_back;
  NSDictionary *_asked;
  MVCertificateRow *_certificate;
  /// The presets saved, Apply for the one chosen, and a name to save what is set now under.
  NSPopUpButton *_preset;
  NSButton *_apply, *_save;
  NSTextField *_presetName;
  NSString *_platform;
  /// What it adds once first in a window, a pass at a time, while none is asked for.
  NSMutableArray<dispatch_block_t> *_later;
  /// The passes its rows took to come, for the self test.
  NSInteger _steps;
}
/// The rows changed here, by name, and the certificate where one put on from here is trusted.
- (NSSet<NSString *> *)changedNow;
@end

/// What a person does with a row, sent as the op takes it, and Restore All.
@interface MVDevicePane (Acts) <MVConditionTarget>
- (void)putBack:(id)sender;
@end

NS_ASSUME_NONNULL_END
