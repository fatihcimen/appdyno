// What the item in the menu bar says of the devices: who needs the person first, then each device by the name it has in
// the hub, with whose it is now, and Hand Back for one the person has.
#import <Cocoa/Cocoa.h>

NS_ASSUME_NONNULL_BEGIN

/// The devices' part of the menu, as `appdyno devices --json` lists them; nil before it was asked. A device's item is sent
/// to `target` by `open`, one that hands it back by `back`, each with the device's serial as its represented object.
void MVAddDevices(NSMenu *menu, NSArray<NSDictionary *> *_Nullable devices, id target, SEL open, SEL back);
/// The name a device has in that list, and its serial where it has none.
NSString *MVNameOf(NSString *serial, NSArray<NSDictionary *> *_Nullable devices);
/// The first device on which an agent asks the person for something, which the item's icon says too.
NSDictionary *_Nullable MVAskedOn(NSArray<NSDictionary *> *_Nullable devices);
/// The item's icon, with a hand beside it while an agent asks the person for something.
NSImage *_Nullable MVItemIcon(NSDictionary *_Nullable asked);
/// Tells `changed` on the main queue of each file put in or taken out of `folder`, `gone` where the folder itself was: a
/// request for the person, its answer, and a device taken over or handed back are each such a file. Nil where it cannot.
dispatch_source_t _Nullable MVWatchFolder(NSString *folder, void (^changed)(BOOL gone));
/// An item in one line, with what stands at its right.
NSString *MVItemLine(NSMenuItem *item);

NS_ASSUME_NONNULL_END
