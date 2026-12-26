// The Device pane's presets, in its foot beside Restore All: a menu of those saved on this Mac, each set by choosing it,
// and Save Current…, which names what is changed now in a popover of its own. A preset sets several conditions at once,
// each by the op as a row sets one, so that each goes back with the rest.
#import "DevicePane.h"
#import "Place.h"
#import "Words.h"

@implementation MVDevicePane (Presets)

- (NSPopUpButton *)makePresets {
  _presets = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:YES];
  _presets.identifier = @"devicePresets";
  _presets.accessibilityLabel = MVWord(@"Presets");
  _presets.toolTip = MVWord(@"Sets several conditions at once, or saves what is changed now");
  [self showPresets:@[]];
  return _presets;
}

/// The presets as the parent last said them, each by its name, its line under the pointer, and Save Current… after.
- (void)showPresets:(NSArray *)presets {
  NSMenu *menu = _presets.menu;
  [menu removeAllItems];
  // a pull-down's first item is its title
  [menu addItemWithTitle:MVWord(@"Presets") action:nil keyEquivalent:@""];
  for (NSDictionary *one in presets) {
    if (![one isKindOfClass:NSDictionary.class] || ![one[@"name"] isKindOfClass:NSString.class]) continue;
    NSMenuItem *item = [menu addItemWithTitle:one[@"name"] action:@selector(applyPreset:) keyEquivalent:@""];
    item.target = self;
    item.representedObject = one[@"name"];
    item.toolTip = [one[@"line"] description];
  }
  if (menu.numberOfItems == 1) [menu addItemWithTitle:MVWord(@"No preset saved") action:nil keyEquivalent:@""];
  [menu addItem:NSMenuItem.separatorItem];
  NSMenuItem *save = [menu addItemWithTitle:MVWord(@"Save Current…") action:@selector(saveCurrent:) keyEquivalent:@""];
  save.target = self;
  save.representedObject = @"devicePresetSaveCurrent";
}

- (void)applyPreset:(NSMenuItem *)sender {
  NSString *name = sender.representedObject;
  if (name) [self send:@"deviceSet" args:@{@"name": @"preset", @"value": name} asked:@{@"name": @"preset", @"value": name} saying:MVFormat(@"Applying %@", @[name])];
}

/// A name for what is changed now, asked in a popover under the menu: Save, or Return, saves it; a click outside leaves it.
- (void)saveCurrent:(id)sender {
  if (!_saving) {
    _presetName = MVSendField(@"devicePresetName", @"Name", @"Preset name", self, @selector(savePreset:));
    NSButton *save = MVPlaceButton(@"Save", @"devicePresetSave", self, @selector(savePreset:));
    save.keyEquivalent = @"\r";
    NSTextField *about = MVPaneNote(@"Saves what is changed now as a preset under this name");
    about.preferredMaxLayoutWidth = 240;
    NSStackView *column = MVPlaceColumn(@[about, MVFieldPlate(_presetName, nil), MVPlaceRow([NSView new], @[save])], 10);
    // on the popover's own glass, with no card of its own
    NSView *inside = [NSView new];
    column.translatesAutoresizingMaskIntoConstraints = NO;
    [inside addSubview:column];
    [NSLayoutConstraint activateConstraints:@[
      [column.topAnchor constraintEqualToAnchor:inside.topAnchor
                                       constant:14],
      [column.bottomAnchor constraintEqualToAnchor:inside.bottomAnchor
                                          constant:-14],
      [column.leadingAnchor constraintEqualToAnchor:inside.leadingAnchor
                                           constant:14],
      [column.trailingAnchor constraintEqualToAnchor:inside.trailingAnchor
                                            constant:-14],
    ]];
    NSViewController *holder = [NSViewController new];
    holder.view = inside;
    holder.preferredContentSize = NSMakeSize(268, inside.fittingSize.height);
    _saving = [NSPopover new];
    _saving.behavior = NSPopoverBehaviorTransient;
    _saving.contentViewController = holder;
  }
  _presetName.stringValue = @"";
  [_saving showRelativeToRect:_presets.bounds ofView:_presets preferredEdge:NSRectEdgeMaxY];
  [_presetName.window makeFirstResponder:_presetName];
}

- (void)savePreset:(id)sender {
  NSString *name = [_presetName.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  if (!name.length) return [self.answer show:@{@"ok": @NO, @"text": MVWord(@"Name the preset first")}];
  [_saving close];
  [self send:@"deviceSet" args:@{@"name": @"preset", @"title": name} asked:@{@"name": @"preset"} saying:MVFormat(@"Saving %@", @[name])];
}

@end
