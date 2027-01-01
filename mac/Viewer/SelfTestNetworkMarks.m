// A colour and a note put on requests of the Network window: from the menus, on the rows, on the card, for a search and
// for a screen reader.
#import "NetworkMark.h"
#import "NetworkPane.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gSent;

static NSMenuItem *_Nullable itemNamed(NSMenu *menu, NSString *name) {
  for (NSMenuItem *item in menu.itemArray)
    if ([item.identifier isEqual:name]) return item;
  return nil;
}

/// A row's menu, as it opens on the request chosen, and its colours.
static NSMenu *colorsOn(MVNetworkPane *pane) {
  NSPopUpButton *more = (NSPopUpButton *)MVFindControl([pane valueForKey:@"_detailView"], @"networkActions");
  NSMenu *colors = itemNamed(more.menu, @"networkColor").submenu;
  [colors update];
  return colors;
}

static void checkColors(MVNetworkPane *pane, MVNetworkTable *list) {
  [list selectKeys:@[@"2", @"3"]];
  NSMenu *colors = colorsOn(pane);
  MVCheck(@"marks: a request's menu has six colours and none", colors.numberOfItems == 8 && itemNamed(colors, @"networkColor.").state == NSControlStateValueOn, colors.description);
  [colors performActionForItemAtIndex:[colors indexOfItem:itemNamed(colors, @"networkColor.red")]];
  NSDictionary *sent = gSent.lastObject;
  MVCheck(@"marks: a colour goes to every request chosen", [sent[@"name"] isEqual:@"networkMark"] && [[NSSet setWithArray:sent[@"ids"]] isEqual:([NSSet setWithArray:@[@2, @3]])] && [sent[@"color"] isEqual:@"red"] && !sent[@"note"], sent.description);
  [pane show:@{@"op": @"network",
               @"marks": @{@"2": @{@"color": @"red"},
                           @"3": @{@"color": @"red",
                                   @"note": @"asks twice"}}}];
  MVPump(0.05);
  [colors update];
  MVCheck(@"marks: the colour it has is checked", itemNamed(colors, @"networkColor.red").state == NSControlStateValueOn && itemNamed(colors, @"networkColor.").state == NSControlStateValueOff, nil);
  MVNetworkRowView *row = [list.tableView rowViewAtRow:2 makeIfNecessary:YES], *plain = [list.tableView rowViewAtRow:0 makeIfNecessary:YES];
  MVCheck(@"marks: its row wears the colour, and one with none has none", row.hue && !plain.hue, row.hue.description);
  MVNetworkCell *path = [list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"path"] row:2 makeIfNecessary:YES], *bare = [list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"path"] row:1 makeIfNecessary:YES];
  MVCheck(@"marks: a note has its sign in the row, and a colour alone has none", path.noted && !bare.noted, nil);
  MVCheck(@"marks: a screen reader says the colour and the note with the row", [row.accessibilityLabel containsString:MVWord(@"Red")] && [row.accessibilityLabel containsString:@"asks twice"], row.accessibilityLabel);
}

static void checkNote(MVNetworkPane *pane) {
  [pane chooseRequest:@"1"];
  [pane chooseRequest:@"3"];
  MVPump(0.05);
  NSView *card = [pane valueForKey:@"_detailView"];
  NSTextField *noted = (NSTextField *)MVFindNamed(card, @"networkNoted");
  MVCheck(@"marks: the card shows the note", !noted.hidden && [noted.stringValue containsString:@"asks twice"], noted.stringValue);
  [gSent removeAllObjects];
  [pane choose:@"networkNote"];
  __block NSButton *save = nil;
  MVPumpUntil(2, ^BOOL {
    for (NSWindow *window in NSApp.windows)
      if (!save && window.isVisible) save = (NSButton *)MVFindNamed(window.contentView, @"networkNoteSave");
    return save != nil;
  });
  NSTextField *field = (NSTextField *)MVFindNamed(save.window.contentView, @"networkNote");
  MVCheck(@"marks: the note there is stands in its form, ready to write in", [field.stringValue isEqual:@"asks twice"] && field.currentEditor, field.stringValue);
  field.stringValue = @"  asks three times ";
  [save performClick:nil];
  MVCheck(@"marks: a note goes by itself, and leaves the colour", [gSent isEqual:@[@{@"op": @"control",
                                                                                     @"name": @"networkMark",
                                                                                     @"ids": @[@3],
                                                                                     @"note": @"asks three times"}]],
          gSent.description);
  [pane chooseRequest:@"1"];
  MVPump(0.05);
  MVCheck(@"marks: a request with no note shows none", noted.hidden, noted.stringValue);
  MVFilterField *filter = [pane valueForKey:@"_filter"];
  filter.words = @"twice";
  MVPump(0.05);
  MVCheck(@"marks: a search finds a request by its note", [MVListedKeys(pane) isEqual:@"3"], MVListedKeys(pane));
  filter.words = @"";
}

void MVCheckNetworkMarks(void) {
  gSent = [NSMutableArray array];
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"networkMark"]) [gSent addObject:message];
  };
  [pane openWindow:YES];
  NSMutableArray<NSDictionary *> *entries = [NSMutableArray array];
  for (NSInteger i = 1; i <= 4; i++) [entries addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://api.test/items/%ld", (long)i], 200, 20)];
  [pane show:MVNetworkProbing(entries)];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane chooseRequest:@"2"];
  MVPump(0.05);
  checkColors(pane, list);
  checkNote(pane);
  // a list told with no mark has none
  [pane show:MVNetworkProbing(entries)];
  MVPump(0.05);
  MVCheck(@"marks: a list told without them has none", !((MVNetworkRowView *)[list.tableView rowViewAtRow:2 makeIfNecessary:YES]).hue, nil);
  [pane leaveHome];
}
