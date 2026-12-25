// The Network list's groups turned: a press on a group's row, by the pointer or a screen reader, closes it over its
// requests or opens it; and what is chosen or shown from elsewhere has its group opened.
#import "NetworkColumns.h"
#import "Window.h"

@implementation MVNetworkTable (Hosts)

- (BOOL)narrowed {
  return self.groups.narrowed;
}

- (void)setNarrowed:(BOOL)narrowed {
  self.groups.narrowed = narrowed;
}

- (BOOL)allClosed {
  return self.groups.allClosed;
}

- (void)closeAll:(BOOL)closed {
  [self.groups closeAll:closed];
  [self turned];
}

- (void)pressed:(id)sender {
  NSInteger at = self.tableView.clickedRow;
  MVRow *row = at >= 0 && at < (NSInteger)self.shown.count ? self.shown[(NSUInteger)at] : nil;
  if (!row.header) return;
  if (NSApp.currentEvent.modifierFlags & NSEventModifierFlagOption) return [self closeAll:!row.closed];
  [self turnHost:row.title];
}

- (void)turnHost:(NSString *)host {
  [self.groups turn:host];
  [self turned];
}

/// The rows as the hosts are closed now, the list standing where it stood. What was chosen under one that closed is
/// chosen no more, which is told as a person's own choice is.
- (void)turned {
  NSUInteger chosen = self.selectedKeys.count;
  [self take:self.rows];
  if (chosen != self.selectedKeys.count && self.onSelect) self.onSelect(self.selected);
}

- (void)reveal:(NSArray<NSString *> *)keys {
  // most lists have none closed, and one of thousands is chosen in with each arrow key
  if (!self.byHost || !self.groups.anyClosed) return;
  NSSet<NSString *> *asked = [NSSet setWithArray:keys];
  BOOL opened = NO;
  for (MVRow *row in self.rows)
    if ([asked containsObject:row.key]) opened |= [self.groups open:[self hostOf:row]];
  if (opened) [self turned];
}

@end
