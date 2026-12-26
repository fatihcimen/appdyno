// The Push pane's state, which its parts in two files share: the form in PushPane.m, and what the push goes to, an app
// chosen from the device's and a token kept for it, in PushPaneApps.m.
#import "Inspector.h"
#import "Place.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// A field of the form whose words run to lines: it grows with them, as many as a few, then scrolls.
@interface MVLinesField : NSTextField
/// Its font set again at the size a person chose for the panes' text, as that changes.
- (void)sizeChosen:(nullable NSNotification *)note;
@end

/// One named as a pane's fields are, its delegate the pane, which says what Return does in it.
MVLinesField *MVLinesFieldNamed(NSString *name, NSString *placeholder, NSString *label, id<NSTextFieldDelegate> delegate);
/// It on a plate as the form's other fields are, the plate as tall as its lines.
NSView *MVLinesPlate(MVLinesField *field);

@interface MVPushPane () <NSTextFieldDelegate> {
  NSTextField *_app, *_how, *_cannot, *_token, *_tokenNote;
  NSString *_template, *_front;
  /// The app last asked for, and the one whose types the pane shows: Send waits for the app in the field's.
  NSString *_asked, *_shownFor;
  /// The person's own apps, from the types' answer, and all the device lists, from the Apps pane's.
  NSArray<NSDictionary *> *_own, *_listed;
  NSPopUpButton *_type, *_kind;
  /// What is sent: the fields the type takes, or a payload written in their place.
  MVSegments *_modes;
  NSGridView *_form;
  NSDictionary<NSString *, NSTextField *> *_inputs;
  NSView *_appPlate, *_tokenCard;
  NSTextView *_payload;
  MVAccentButton *_send;
  /// A type a person chose, which another app keeps where it takes it.
  BOOL _typePicked;
  /// An app a person typed or chose, which the app in front no longer replaces: one who emptied the field types another.
  BOOL _appPicked;
  /// The device is an Android one, where a Live Activity's type is a Live Update the app draws.
  BOOL _android;
}
/// The type chosen, as the op said it; none where the device takes none.
@property(nonatomic, readonly, nullable) NSDictionary *chosen;
/// Another app in the field: what it takes, unless that is what the pane shows or has asked for already.
- (void)appChanged;
- (void)enableSend;
/// The fields the type takes, what it does, and its payload to start from where a person has not changed it.
- (void)typeChosen:(nullable id)sender;
/// What the type takes, filled, to the app named: Return in a field, or Send.
- (void)sendPush:(id)sender;
@end

/// What the push goes to: the app, typed or chosen from the device's, and a token kept for it.
@interface MVPushPane (Apps)
/// The app the field names, by its id, as the device names it or as typed, without the spaces around it.
@property(nonatomic, readonly) NSString *appNamed;
- (void)showApp:(NSString *)app;
- (NSView *)appPlate;
- (NSView *)tokenCard;
/// The device's apps, as a menu: the app in front, the person's own, then the rest.
@property(nonatomic, readonly) NSMenu *appMenu;
/// The kinds of token the types' routes go by, to choose from.
- (void)listKinds:(NSArray<NSString *> *)kinds;
/// The kind of token a route goes by first, chosen.
- (void)chooseKind:(nullable NSString *)kind;
/// What becomes of a token typed here, said before it is.
- (void)sayToken;
@end

NS_ASSUME_NONNULL_END
