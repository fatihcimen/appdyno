// The Accessibility pane in a window kept behind: the rules' findings by outcome and how sure each is, the standard
// it judged by, what the last check found, what was not tested and a sweep's settings, and never a word that the app
// passes. Its rows were once titled by the criterion alone, seven of nine `1.4.3 Contrast (Minimum)`, the element and
// the measure cut in the middle of the line under: each row now names its element, and the one chosen is said whole.
#import "SelfTestAudit.h"
#import "AuditPane.h"
#import "DeviceSaid.h"
#import "EmptyState.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTest.h"
#import "Toast.h"
#import "Window.h"
#import "Words.h"

/// What a check of the pane must never say of an app, in either language: only "Not a conformance result" names it.
BOOL MVClaimsConformance(NSString *words) {
  NSString *pattern = @"complian|conformant|\\bconforms?\\b|passes (WCAG|EN|508)|fully accessible|accessible app|certif|uyumlu|uygundur|erişilebilirdir";
  return [words rangeOfString:pattern options:NSRegularExpressionSearch | NSCaseInsensitiveSearch].location != NSNotFound;
}

/// What a pane's rows and its head say, all of it, the words under the pointer too.
static NSString *paneWords(MVAuditPane *pane) {
  NSMutableArray<NSString *> *all = [NSMutableArray arrayWithObjects:pane.said, pane.head.band.said, nil];
  for (MVRow *row in pane.rows) [all addObjectsFromArray:@[row.title ?: @"", row.detail ?: @"", row.help ?: @""]];
  return [all componentsJoinedByString:@"\n"];
}

/// A group chosen opens or closes on a later pass of the main thread, after the choice: waited for, as a busy Mac comes
/// to that pass when it can.
static void toggled(MVAuditPane *pane, NSString *group) {
  NSUInteger before = pane.rows.count;
  [pane choose:group];
  MVPumpUntil(5, ^BOOL {
    return pane.rows.count != before;
  });
}

/// An item of ⋯ by its name, a setting's under Check With One Setting among them.
static NSMenuItem *moreItem(MVAuditPane *pane, NSString *name) {
  NSPopUpButton *more = [pane valueForKey:@"_more"];
  NSMutableArray<NSMenuItem *> *items = [more.menu.itemArray mutableCopy];
  for (NSUInteger i = 0; i < items.count; i++) {
    if ([items[i].identifier isEqual:name]) return items[i];
    if (items[i].submenu) [items addObjectsFromArray:items[i].submenu.itemArray];
  }
  return nil;
}

/// That item chosen, as a person chooses it from the menu.
static void chooseMore(MVAuditPane *pane, NSString *name) {
  NSMenuItem *item = moreItem(pane, name);
  if (item) [item.menu performActionForItemAtIndex:[item.menu indexOfItem:item]];
  MVPump(0.1);
}

/// The question answered by Escape where `button` is nil, a real key, else by Return's button, which must be `button`: nil
/// once gone, else why not. A test's window, kept behind, is never key: posed so, its sheet takes Escape as a person's,
/// but AppKit gives Return to the default button only in a window truly key: that button is read where AppKit keeps it,
/// and clicked once the sheet stands (a hosted Mac's, posted as it slid in, came to nothing). One unanswered is ended.
static NSString *_Nullable press(MVWindow *window, NSString *_Nullable button) {
  NSWindow *sheet = window.nsWindow.attachedSheet;
  NSView *returns = sheet.defaultButtonCell.controlView;
  NSString *named = button ? @"Return's button" : @"Escape", *why = [NSString stringWithFormat:@"Return's button is %@, not %@", returns.identifier ?: @"none", button];
  if (!sheet) return [NSString stringWithFormat:@"no sheet stood to take %@", named];
  if (!button || [returns.identifier isEqual:button]) {
    NSEvent *escape = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:sheet.windowNumber context:nil characters:@"\033" charactersIgnoringModifiers:@"\033" isARepeat:NO keyCode:53];
    if (button) MVSheetIn(window.nsWindow, NULL);
    __block NSDictionary *clicked = nil;
    MVSheetPoseKey(sheet, ^{
      if (button) clicked = MVClickControl(sheet, returns, button);
      else if (![sheet performKeyEquivalent:escape]) [sheet sendEvent:escape];
    });
    // answered, it slides out over passes of its own
    if (MVPumpUntil(5, ^BOOL {
          return window.nsWindow.attachedSheet != sheet;
        }))
      return nil;
    why = [NSString stringWithFormat:@"%@ left the sheet standing%@", named, clicked ? [NSString stringWithFormat:@", its click on %@: %@, the sheet is window %ld", clicked[@"under"], MVClickCame(), (long)sheet.windowNumber] : @""];
  }
  [window.nsWindow endSheet:sheet returnCode:NSModalResponseAbort];
  MVPump(0.1);
  return why;
}

/// Update Baseline… asks the parent what it would write first, then the person, by name, with no default: Escape
/// writes nothing, and Update asks to write the file shown, by the standard shown.
static void checkUpdate(MVWindow *window, MVAuditPane *pane, NSMutableArray<NSDictionary *> *sent, NSString *file) {
  NSMenuItem *update = [pane valueForKey:@"_update"];
  chooseMore(pane, @"auditBaselineUpdate");
  MVCheck(@"audit: Update Baseline… asks what it would write first, and holds itself", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditBaselinePreview"}] && !update.enabled, sent.description);
  NSDictionary *preview = @{@"op": @"answer",
                            @"name": @"accessibility",
                            @"baselinePreview": @{@"ok": @YES, @"file": file, @"added": @[@"7kq2"], @"removed": @[@{@"id": @"x9pa",
                                                                                                                    @"rule": @"text-contrast",
                                                                                                                    @"criteria": @[@"1.4.11"],
                                                                                                                    @"anchor": @"#icon_back"}]}};
  [sent removeAllObjects];
  [pane show:preview];
  NSString *cut = nil;
  NSString *asked = [MVSheetSays(window, 0, &cut) componentsJoinedByString:@"\n"];
  NSString *returns = window.nsWindow.attachedSheet.defaultButtonCell.controlView.identifier;
  NSString *notKept = returns ? [@"Return is " stringByAppendingString:returns] : press(window, nil);
  NSArray<NSString *> *wants = @[MVWord(@"Update the baseline file?"), MVFormat(@"Puts in %@:", @[MVCount(1)]), @"“Faint text” · 1.4.3", MVFormat(@"Takes out %@, no longer found here:", @[MVCount(1)]), @"#icon_back · 1.4.11", [NSString stringWithFormat:@"button: %@\nbutton: %@", MVWord(@"Cancel"), MVWord(@"Update")]];
  BOOL says = YES;
  for (NSString *want in wants) says = says && [asked containsString:want];
  MVCheck(@"audit: it says what the write puts in and takes out, by name; Return answers nothing, and Escape writes nothing", says && !notKept && !cut.length && !sent.count && update.enabled, [NSString stringWithFormat:@"%@ / cut %@; %@, sent %lu, Update offered %d", asked, cut, notKept ?: @"Escape pressed", (unsigned long)sent.count, update.enabled]);
  [pane show:preview];
  MVSheetSays(window, NSAlertFirstButtonReturn, nil);
  MVCheck(@"audit: Update writes the file shown, by the standard shown, and holds itself", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditBaselineUpdate", @"file": file, @"standard": @"wcag22-aa"}] && !update.enabled, sent.description);
}

void MVCheckAudit(MVWindow *window, NSMutableArray<NSDictionary *> *sent) {
  MVCheckAuditFits();
  MVAuditPane *pane = window.inspector.audit;
  void (^marks)(NSDictionary *) = pane.onMark;
  NSMutableArray *marked = [NSMutableArray array];
  pane.onMark = ^(NSDictionary *rect) {
    [marked addObject:rect ?: NSNull.null];
    marks(rect);
  };
  [window pokeClick:@"tabScreen"];
  MVPump(0.2);
  MVCheck(@"audit: shown, it asks for the screen shown to be audited", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                                  @"pane": @"accessibility",
                                                                                                  @"on": @YES}],
          sent.description);
  [pane show:@{@"op": @"audit",
               @"state": @"reading",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  NSButton *export = [pane valueForKey:@"_export"];
  MVEmptyState *unchecked = [pane valueForKey:@"_unchecked"];
  MVCheck(@"audit: with no check yet it says in the findings' place that it is reading, and holds Refresh and Export", !unchecked.isHiddenOrHasHiddenAncestor && unchecked.waits && [unchecked.title.stringValue isEqual:MVWord(@"Auditing the screen shown")] && [pane.said isEqual:MVWord(@"Checks the screen shown")] && pane.head.refresh && !pane.head.refresh.enabled && !pane.head.canRefresh && !export.enabled, unchecked.title.stringValue);
  MVCheck(@"audit: while it reads, a spinner stands in Refresh's place, at full ink", pane.head.refresh.busy && pane.head.refresh.spinner && !pane.head.refresh.spinner.hidden && pane.head.refresh.imagePosition == NSNoImage && pane.head.refresh.alphaValue == 1, nil);
  NSDictionary *rect = @{@"x": @0,
                         @"y": @0.1,
                         @"w": @1,
                         @"h": @0.05};
  NSString *head = @"WCAG 2.2 AA, this screen: 2 failed, 2 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.";
  NSDictionary *faintText = @{@"id": @"7kq2",
                              @"type": @"contrast",
                              @"rule": @"text-contrast",
                              @"message": @"1.6671:1 #C8C8C8 on #FFFFFF",
                              @"label": @"Faint text",
                              @"rect": rect,
                              @"outcome": @"failed",
                              @"confidence": @"likely",
                              @"class": @"wcag",
                              @"criteria": @[@"1.4.3"],
                              @"advisory": @[@"1.4.6"],
                              @"key": @"id/a11y_faint"};
  // as the parent sends them: WCAG's failed, certain before likely, then for a person, then the platform's
  [pane show:MVAuditCounted(@{@"op": @"audit",
                              @"state": @"done",
                              @"standard": @"wcag22-aa",
                              @"issues": @[
                                @{@"id": @"m3wd",
                                  @"type": @"sufficientElementDescription",
                                  @"rule": @"name",
                                  @"message": @"image control, no name",
                                  @"outcome": @"failed",
                                  @"confidence": @"certain",
                                  @"class": @"wcag",
                                  @"criteria": @[@"1.1.1", @"4.1.2"],
                                  @"key": @"id/a11y_icon",
                                  @"verdict": @"new"},
                                faintText,
                                @{@"id": @"c2ve",
                                  @"type": @"duplicateLabel",
                                  @"rule": @"duplicate-name",
                                  @"message": @"2 controls are read as \"Add\"",
                                  @"outcome": @"cantTell",
                                  @"confidence": @"needs-human",
                                  @"class": @"wcag",
                                  @"criteria": @[@"2.4.6"],
                                  @"baseline": @"known",
                                  @"count": @2},
                                @{@"id": @"p4xs",
                                  @"type": @"hitRegion",
                                  @"rule": @"target-size",
                                  @"message": @"30×30 dp",
                                  @"outcome": @"failed",
                                  @"confidence": @"likely",
                                  @"class": @"platform",
                                  @"criteria": @[],
                                  @"guidance": @"under 48 dp"},
                              ],
                              @"untested": @[@"1.2.1", @"2.4.2"],
                              @"names": @{@"1.1.1": @"Non-text Content", @"4.1.2": @"Name, Role, Value", @"1.4.3": @"Contrast (Minimum)", @"1.4.6": @"Contrast (Enhanced)", @"1.4.11": @"Non-text Contrast", @"2.4.6": @"Headings and Labels", @"1.2.1": @"Audio-only and Video-only (Prerecorded)", @"2.4.2": @"Page Titled"},
                              @"was": @[@{@"id": @"x9pa",
                                          @"verdict": @"fixed",
                                          @"message": @"icon 1.2961:1 #E2E2E2 on #FFFFFF",
                                          @"class": @"wcag",
                                          @"criteria": @[@"1.4.11"]}]},
                            2, 2, 8, 2)];
  NSArray<NSString *> *titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"audit: its result in, Refresh is its symbol again and may be pressed", !pane.head.refresh.busy && pane.head.canRefresh && pane.head.refresh.imagePosition == NSImageOnly && pane.head.refresh.alphaValue == 1, nil);
  NSString * (^group)(NSString *, NSUInteger) = ^(NSString *name, NSUInteger count) {
    return [NSString stringWithFormat:@"%@ · %@", MVWord(name), MVCount(count)];
  };
  NSArray<NSString *> *want = @[group(@"Failed", 2), MVCapitalized(MVFindingWords(@"image control, no name")), @"“Faint text”", group(@"For a person to check", 2), MVCapitalized(MVFindingWords(@"2 controls are read as \"Add\"")), group(@"Platform guidance", 1), group(@"Since the last check", 1), @"Non-text Contrast", group(@"Not tested here", 2)];
  MVCheck(@"audit: WCAG's failures first, certain before likely, then what is a person's, each group counted as the head counts, the platform's apart and closed, what the last check found and what was not tested; each by its element's words, else by what is wrong", [titles isEqual:want] && [pane.said hasPrefix:MVFormat(@"%@ failed, %@ to check by hand", @[@"2", @"2"])] && export.enabled, [titles componentsJoinedByString:@"|"]);
  MVRow *faint = pane.rows[2], *icon = pane.rows[1], *fixed = pane.rows[7];
  MVCheck(@"audit: a finding says what it fails, how sure it is in a word with a symbol of its own, what a baseline file says of it, what changed since the last check and how many say the same there, its line under wrapped whole and never cut in its middle", [icon.detail isEqual:[@[@"Non-text Content · Name, Role, Value", MVWord(@"Certain"), MVWord(@"New")] componentsJoinedByString:@" · "]] && [faint.detail isEqual:[@[@"Contrast (Minimum)", MVWord(@"Likely")] componentsJoinedByString:@" · "]] && ![faint.symbol isEqual:icon.symbol] && ![icon.tint isEqual:faint.tint] && icon.wraps && faint.wraps && fixed.wraps && [pane.rows[4].detail hasPrefix:[NSString stringWithFormat:@"Headings and Labels · %@ · %@", MVWord(@"Needs a person"), MVWord(@"In the baseline")]] && [pane.rows[4].detail hasSuffix:@" · ×2"] && [fixed.detail hasPrefix:MVWord(@"Fixed")], [@[icon.detail, faint.detail, pane.rows[4].detail, fixed.detail] componentsJoinedByString:@"|"]);
  MVCheck(@"audit: under the pointer, its id", [faint.help containsString:MVFormat(@"Finding %@", @[@"7kq2"])], faint.help);
  NSTableView *table = [[pane valueForKey:@"_list"] valueForKey:@"_table"];
  NSView *drawn = [table viewAtColumn:0 row:2 makeIfNecessary:YES];
  NSRect chips = [drawn respondsToSelector:NSSelectorFromString(@"beneathRect")] ? [[drawn valueForKey:@"beneathRect"] rectValue] : NSZeroRect;
  MVCheck(@"audit: a finding's line stands as its words over a chip for each part, all in the row", faint.chips && icon.chips && [[drawn valueForKey:@"chips"] boolValue] && NSHeight(chips) >= 14 && NSContainsRect(NSInsetRect(drawn.bounds, -0.5, -0.5), chips), NSStringFromRect(chips));
  MVCheck(@"audit: no word of it says the app passes", !MVClaimsConformance(paneWords(pane)), paneWords(pane));
  // a re-check of the screen comes while they are read: they stay, dimmed, until its result takes their place
  [pane show:@{@"op": @"audit",
               @"state": @"reading",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  MVCheck(@"audit: a re-check keeps the findings shown, dimmed, until its result comes, and holds Export meanwhile", [[pane.rows valueForKey:@"title"] isEqual:want] && [[pane valueForKey:@"_list"] alphaValue] < 1 && !export.enabled, [[pane.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  NSMenuItem *choosing = [pane valueForKey:@"_baseline"];
  MVCheck(@"audit: Export and Baseline… held by a re-check say what they wait for", [export.toolTip isEqual:MVWord(@"Waits for the check under way, then saves it")] && [choosing.toolTip isEqual:MVWord(@"Waits for the check under way")], [NSString stringWithFormat:@"%@ | %@", export.toolTip, choosing.toolTip]);
  toggled(pane, @"group:Platform guidance");
  toggled(pane, @"group:Not tested here");
  titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"audit: the platform's guidance and what was not tested open as they are chosen, each criterion by its name", [titles containsObject:MVCapitalized(MVFindingWords(@"30×30 dp"))] && [pane.rows[[titles indexOfObject:MVCapitalized(MVFindingWords(@"30×30 dp"))]].detail hasPrefix:MVCapitalized(MVSentence(@"under 48 dp"))] && [titles containsObject:@"1.2.1 Audio-only and Video-only (Prerecorded)"] && [titles containsObject:@"2.4.2 Page Titled"], [titles componentsJoinedByString:@"|"]);
  NSView *wholeCard = [pane valueForKey:@"_card"];
  MVCheck(@"audit: with none chosen, no card stands under the list", wholeCard.hidden, nil);
  MVList *findings = [pane valueForKey:@"_list"];
  if (!MVPokeListRow(findings, @"“Faint text”")) MVChooseRowForSetUp(findings, @"“Faint text”");
  MVPump(0.1);
  MVCheckRowClick(@"audit: a real click on a finding's row chooses it", [findings.selected.title isEqual:MVWord(@"“Faint text”")], findings.selected.title);
  NSString *whole = [NSString stringWithFormat:@"%@\n%@", [[pane valueForKey:@"_cardTitle"] stringValue], [[pane valueForKey:@"_cardWords"] stringValue]];
  NSArray<NSString *> *wholeWants = @[@"1.4.3 Contrast (Minimum)", [NSString stringWithFormat:@"%@ · %@", MVWord(@"Failed"), MVWord(@"Likely")], MVCapitalized(MVFindingWords(@"1.6671:1 #C8C8C8 on #FFFFFF")), MVFormat(@"On the element %@", @[@"“Faint text”"]), MVFormat(@"Search the source for %@", @[@"id/a11y_faint"]), MVFormat(@"Also misses, as advice: %@", @[@"1.4.6 Contrast (Enhanced)"])];
  MVCheck(@"audit: one chosen is marked where it stands on the picture, and said whole under the list: what it fails, how bad, what is wrong, where and what to search the source for", [marked.lastObject isEqual:rect] && !wholeCard.hidden && [[whole componentsSeparatedByString:@"\n"] isEqual:wholeWants], [NSString stringWithFormat:@"%@ / %@", whole, [marked description]]);
  [sent removeAllObjects];
  NSPopUpButton *standard = [pane valueForKey:@"_standard"];
  [standard selectItemAtIndex:1];
  [NSApp sendAction:standard.action to:standard.target from:standard];
  MVCheck(@"audit: another standard is asked of the parent", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditStandard", @"standard": @"wcag21-aa"}], sent.description);
  [pane show:@{@"op": @"audit",
               @"state": @"waiting",
               @"standard": @"wcag22-aaa",
               @"issues": @[]}];
  MVCheck(@"audit: the menu stands at the standard the parent judged by", standard.indexOfSelectedItem == 3 && [standard.titleOfSelectedItem isEqual:@"WCAG 2.2 AAA"], standard.titleOfSelectedItem);
  [window pokeClick:@"auditExport"];
  MVPump(0.1);
  MVCheck(@"audit: Export asks for the check shown", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditExport"}], sent.description);
  [window pokeClick:@"auditAgain"];
  MVPump(0.1);
  MVCheck(@"audit: Refresh asks for it", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditAgain"}], sent.description);
  // the group opened above closes as it opened
  toggled(pane, @"group:Not tested here");
  NSMutableArray<NSString *> *untested = [NSMutableArray array];
  for (int i = 0; i < 47; i++) [untested addObject:[NSString stringWithFormat:@"9.%d", i]];
  [pane show:MVAuditCounted(@{@"op": @"audit",
                              @"state": @"done",
                              @"standard": @"wcag22-aa",
                              @"issues": @[],
                              @"untested": untested},
                            0, 0, 8, -1)];
  NSTextField *none = [pane valueForKey:@"_none"], *card = none;
  MVCheck(@"audit: nothing found says no failure was found by these checks and what was not tested, never that it passes", !none.hidden && [card.stringValue isEqual:MVFormat(@"No failure found by these checks. %@ criteria were not tested here.", @[MVCount(47)])] && [[pane.rows valueForKey:@"title"] isEqual:@[group(@"Not tested here", 47)]] && !MVClaimsConformance(card.stringValue), card.stringValue);
  // a check with settings, as the parent answers it by name: asked from its menu, its steps as they come, then each
  // setting, what a setting showed, and what was not restored, plainly, with Restore Settings
  [sent removeAllObjects];
  NSButton *settings = (NSButton *)MVFindControl(pane, @"auditSweep");
  chooseMore(pane, @"auditSweep:text");
  NSString *asked = [MVSheetSays(window, NSAlertFirstButtonReturn, nil) componentsJoinedByString:@"\n"];
  MVCheck(@"audit: a setting chosen under ⋯ asks first, by its name, and Check asks for it by the standard shown", [asked containsString:MVWord(@"Check the screen with settings?")] && [asked containsString:MVFormat(@"Changes %@, then restores it.", @[MVWord(@"Largest Text")])] && [sent.lastObject isEqual:@{@"op": @"control",
                                                                                                                                                                                                                                                                                                                    @"name": @"auditSweep",
                                                                                                                                                                                                                                                                                                                    @"settings": @[@"text"],
                                                                                                                                                                                                                                                                                                                    @"standard": @"wcag22-aa"}],
          [NSString stringWithFormat:@"%@ / %@", asked, sent]);
  [sent removeAllObjects];
  [window pokeClick:@"auditSweep"];
  MVPump(0.1);
  // Escape asks for nothing, and Return's button asks for each setting. The alert stands Cancel first whichever way its
  // buttons were added, and gives them their keys as it shows: they are read by what Escape and Return's button do
  asked = [MVSheetSays(window, 0, nil) componentsJoinedByString:@"\n"];
  NSString *notEscaped = press(window, nil);
  NSString *five = [NSString stringWithFormat:@"%@\n%@", MVFormat(@"Changes %@ settings, each restored after.", @[MVCount(5)]), [@[MVWord(@"Largest Text"), MVWord(@"The Other Appearance"), MVWord(@"Increase Contrast"), MVWord(@"Bold Text"), MVWord(@"Landscape")] componentsJoinedByString:@", "]];
  MVCheck(@"audit: Check With Settings… asks first how many settings it changes, each restored after, by name, and Escape, as Cancel, asks for nothing", [asked containsString:five] && [asked containsString:[@"button: " stringByAppendingString:MVWord(@"Check")]] && [asked containsString:[@"button: " stringByAppendingString:MVWord(@"Cancel")]] && !notEscaped && !sent.count, [NSString stringWithFormat:@"%@ / %@, sent %@", asked, notEscaped ?: @"Escape answered it", sent]);
  [window pokeClick:@"auditSweep"];
  NSString *notReturned = press(window, @"auditSweepCheck");
  MVCheck(@"audit: Return's button on the sweep question is Check, and a click on it asks for each setting", !notReturned && [sent.lastObject[@"settings"] isEqual:@[@"text", @"dark", @"contrast", @"bold", @"landscape"]], [NSString stringWithFormat:@"%@, sent %@", notReturned ?: @"Check clicked", sent]);
  id<MVAsks> answers = [window.inspector answering:@"accessibility"];
  [answers show:@{@"op": @"answer", @"name": @"accessibility", @"sweep": @"running"}];
  [answers show:@{@"op": @"answer", @"name": @"accessibility", @"line": @"Text 2.0: setting"}];
  [answers show:@{@"op": @"answer", @"name": @"accessibility", @"line": @"Text 2.0: checking"}];
  titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"audit: a check with settings lists its steps as they come, each setting by its menu's name, and holds its button", answers == pane && [titles isEqual:@[group(@"Checking with settings", 2), MVFormat(@"%@: setting", @[MVWord(@"Largest Text")]), MVFormat(@"%@: checking", @[MVWord(@"Largest Text")]), group(@"Not tested here", 47)]] && !settings.enabled, [titles componentsJoinedByString:@"|"]);
  MVWaitView *sweeping = [pane valueForKey:@"_sweeping"];
  MVCheck(@"audit: one under way says its step in a wait with Stop", !sweeping.hidden && [sweeping.words isEqual:MVFormat(@"%@: checking", @[MVWord(@"Largest Text")])] && sweeping.stop.enabled, sweeping.words);
  [window pokeClick:@"auditSweepStop"];
  MVPump(0.1);
  MVCheck(@"audit: Stop asks the parent to stop it, and says it stops until it has", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditSweepStop"}] && !sweeping.stop.enabled && [sweeping.words isEqual:MVWord(@"Stopping…")], sent.description);
  NSDictionary *bigger = @{@"id": @"t9cl",
                           @"type": @"textClipped",
                           @"rule": @"text-clipped",
                           @"message": @"cut at the default size",
                           @"label": @"Pay",
                           @"outcome": @"failed",
                           @"confidence": @"likely",
                           @"class": @"wcag",
                           @"criteria": @[@"1.4.4"],
                           @"rect": @{@"x": @0.1, @"y": @0.5, @"w": @0.3, @"h": @0.05},
                           @"variant": @"text 2.0"};
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"sweep": @"done",
                  @"ok": @YES,
                  @"text": head,
                  @"ran": @[@{@"setting": @"text", @"value": @"2.0", @"outcome": @"checked"}, @{@"setting": @"bold", @"value": @"on", @"outcome": @"not-set", @"why": @"bold_text is on already"}],
                  @"restored": @[],
                  @"notRestored": @[@"text_size (was default): it reads 2.0"],
                  @"issues": @[bigger],
                  @"names": @{@"1.4.4": @"Resize Text"}}];
  NSArray<MVRow *> *swept = pane.rows;
  NSButton *restore = [pane valueForKey:@"_restore"];
  MVCheck(@"audit: then each setting by its menu's name with what it came to, what was not restored said plainly, and what a setting showed", [[swept valueForKey:@"title"] isEqual:@[group(@"Settings checked", 2), MVWord(@"Largest Text"), MVWord(@"Bold Text"), MVWord(@"Not restored"), MVWord(@"Not all restored"), group(@"Found under a setting", 1), @"“Pay”", group(@"Not tested here", 47)]] && [swept[2].detail isEqual:[NSString stringWithFormat:@"%@ · %@", MVWord(@"Not set"), MVWord(@"On already")]] && [swept[3].detail isEqual:[NSString stringWithFormat:MVWord(@"%1$@: was %2$@, reads %3$@"), MVWord(@"Text Size"), MVWord(@"Default"), MVScalePercent(@"2.0")]] && [swept[6].detail hasSuffix:MVWord(@"Largest Text")] && [swept[6].key isEqual:@"t9cl text 2.0"] && settings.enabled && sweeping.hidden && !restore.hidden, [[[swept valueForKey:@"title"] componentsJoinedByString:@"|"] stringByAppendingFormat:@" / %@ / %@", swept[2].detail, swept[3].detail]);
  NSString *told = [@[paneWords(pane), restore.toolTip ?: @"", [[pane valueForKey:@"_update"] toolTip] ?: @""] componentsJoinedByString:@"\n"];
  MVCheck(@"audit: and no tool's name, nor a setting's as an agent reads it, in its rows or under the pointer", [told rangeOfString:@"set_device|check_screen|accessibility_baseline|bold_text|text_size" options:NSRegularExpressionSearch].location == NSNotFound, told);
  MVCheck(@"audit: no word of a check with settings says the app passes", !MVClaimsConformance(paneWords(pane)), paneWords(pane));
  [pane choose:@"t9cl text 2.0"];
  MVPump(0.1);
  MVCheck(@"audit: a setting's finding chosen is marked where it stands on the picture", [marked.lastObject isEqual:bigger[@"rect"]], [marked description]);
  [window pokeClick:@"auditRestore"];
  MVPump(0.1);
  MVCheck(@"audit: Restore Settings asks for what was not restored", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditRestore"}] && !restore.enabled, sent.description);
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"restore": @"done",
                  @"ok": @YES,
                  @"text": @"Restored text_size: 1.0"}];
  MVCheck(@"audit: what restoring came to is said where it was asked, each setting by its name, and the button goes", restore.hidden && [[pane.rows valueForKey:@"title"] containsObject:MVFormat(@"Restored: %@", @[MVConditionTitle(@"text_size")])], [[pane.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"sweep": @"done",
                  @"ok": @YES,
                  @"text": head,
                  @"ran": @[@{@"setting": @"dark", @"value": @"on", @"outcome": @"checked"}],
                  @"restored": @[@"dark_mode: off"],
                  @"notRestored": @[],
                  @"issues": @[]}];
  MVCheck(@"audit: all restored is said so", [[pane.rows valueForKey:@"title"] containsObject:MVWord(@"All restored")] && restore.hidden, [[pane.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"sweep": @"done",
                  @"ok": @YES,
                  @"text": head,
                  @"ran": @[@{@"setting": @"text", @"value": @"2.0", @"outcome": @"checked"}, @{@"setting": @"dark", @"value": @"on", @"outcome": @"failed", @"why": @"not tried: stopped"}],
                  @"restored": @[@"text_size: default"],
                  @"notRestored": @[],
                  @"stopped": @YES,
                  @"issues": @[]}];
  NSArray<MVRow *> *stopped = pane.rows;
  NSString *notTried = [NSString stringWithFormat:@"%@ · %@", MVWord(@"Failed"), MVSentence(@"not tried: stopped")];
  MVCheck(@"audit: a check stopped keeps what it checked, says the rest were not tried, and all restored", [[stopped valueForKey:@"title"] containsObject:MVWord(@"Stopped")] && [[stopped valueForKey:@"detail"] containsObject:MVWord(@"The rest were not tried")] && [stopped[2].detail isEqual:notTried] && [[stopped valueForKey:@"title"] containsObject:MVWord(@"All restored")], [[stopped valueForKey:@"detail"] componentsJoinedByString:@"|"]);
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"sweep": @"stopped",
                  @"ok": @NO,
                  @"text": @"check_screen: cancelled by the client"}];
  MVCheck(@"audit: one stopped before a setting was checked says so in a person's words", [[pane.rows valueForKey:@"detail"] containsObject:MVWord(@"Nothing was checked with settings")] && ![paneWords(pane) containsString:@"check_screen"] && settings.enabled, paneWords(pane));
  // a baseline file for the app shown: chosen by the open panel's path, written by Update Baseline, its answer under the head
  NSMenuItem *update = [pane valueForKey:@"_update"], *choose = [pane valueForKey:@"_baseline"];
  MVCheck(@"audit: with no baseline file, Update Baseline takes no room", update.hidden, nil);
  NSString *file = @"/p/.appdyno/a11y-baseline.json";
  [pane show:MVAuditCounted(@{@"op": @"audit",
                              @"state": @"done",
                              @"standard": @"wcag22-aa",
                              @"issues": @[faintText],
                              @"baselineFile": file},
                            1, 0, 8, 1)];
  MVCheck(@"audit: the baseline file chosen stands under Baseline…, its line under the head, and Update Baseline is offered", choose.enabled && [choose.toolTip isEqual:file] && update.enabled && !update.hidden && [pane.said hasSuffix:MVFormat(@"%@ new since the baseline", @[@"1"])], pane.said);
  [sent removeAllObjects];
  chooseMore(pane, @"auditBaselineChoose");
  MVCheck(@"audit: a window kept behind opens no panel for Baseline…", [MVLastOpened() isEqual:@"baseline panel"] && !sent.count, MVLastOpened());
  [pane chooseBaseline:@"/p/other.json"];
  MVCheck(@"audit: a file chosen is sent as the app's baseline", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditBaseline", @"file": @"/p/other.json"}], sent.description);
  chooseMore(pane, @"auditSweep:text");
  MVSheetSays(window, NSAlertFirstButtonReturn, nil);
  MVCheck(@"audit: a check with settings is judged against the baseline file too", [sent.lastObject[@"baseline"] isEqual:file], sent.description);
  checkUpdate(window, pane, sent, file);
  NSString *written = [NSString stringWithFormat:@"%@ written: 1 put in, 0 taken out", file];
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"baselineWrite": @"done",
                  @"ok": @YES,
                  @"text": written}];
  MVCheck(@"audit: what the write put in and took out is said in the band under the head", [pane.head.band.said isEqual:MVFindingWords(written)] && pane.head.band.tone == MVAnswerDone && ![pane.said containsString:MVFindingWords(written)] && update.enabled, pane.head.band.said);
  NSString *writtenTR = MVInTurkish(@"/p/b.json written: 1 put in, 0 taken out");
  MVCheck(@"words: what a baseline's write put in and took out is said in Turkish", [writtenTR isEqual:@"/p/b.json yazıldı: 1 eklendi, 0 çıkarıldı"], writtenTR);
  // as the head says a line of the tool's: its values kept, the pane's own step by its Turkish name
  MVTestTurkish(YES);
  NSString *fixedTR = MVFindingWords(@"against /p/b.json: new 0; fixed a1b2, in it and gone now: Update Baseline takes them out");
  MVTestTurkish(NO);
  MVCheck(@"words: and the pane's own step that takes the fixed out, by its Turkish name", [fixedTR isEqual:@"/p/b.json dosyasına göre: yeni 0; düzelen a1b2: dosyada var, artık bulunmuyor; Baseline'ı Güncelle onları çıkarır"], fixedTR);
  NSButton *reveal = [pane valueForKey:@"_reveal"];
  MVCheck(@"audit: Show in Finder waits for an export", reveal.hidden, @"shown");
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"exported": @"/p/Desktop/Phone 12.00 accessibility",
                  @"ok": @YES,
                  @"text": @"Saved to the Desktop"}];
  // said once, under the toolbar, where the next check took it from under the head in seconds; offered beside Export still
  MVToastView *saved = MVToastOf(pane.window);
  MVCheck(@"audit: an export says the folder it wrote in a toast under the toolbar, with Show in Finder, and offers it beside Export too", [saved.words isEqual:MVFormat(@"Saved to the Desktop as %@", @[@"Phone 12.00 accessibility"])] && [saved.action.toolTip hasSuffix:@"\n/p/Desktop/Phone 12.00 accessibility"] && ![pane.said containsString:saved.words] && !reveal.hidden && [reveal.toolTip hasSuffix:@"\n/p/Desktop/Phone 12.00 accessibility"] && [reveal.accessibilityLabel isEqual:MVWord(@"Show in Finder")], saved.words ?: pane.said);
  [saved.action performClick:nil];
  MVCheck(@"audit: the toast's Show in Finder shows the folder the export wrote", [MVLastOpened() isEqual:@"/p/Desktop/Phone 12.00 accessibility"] && saved.gone, MVLastOpened());
  NSString *refused = @"/p/.appdyno/a11y-baseline.json is outside the folders this server reads and writes in";
  [answers show:@{@"op": @"answer",
                  @"name": @"accessibility",
                  @"baselineWrite": @"failed",
                  @"ok": @NO,
                  @"text": refused}];
  MVCheck(@"audit: the policy's refusal of the folder is said plainly, whole, in the band under the head", [pane.head.band.said isEqual:MVCapitalized(MVSentence(refused))] && pane.head.band.tone == MVAnswerFailed && ![pane.said containsString:pane.head.band.said], pane.head.band.said);
  [pane show:@{@"op": @"audit",
               @"state": @"reading",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  [pane show:MVAuditCounted(@{@"op": @"audit",
                              @"state": @"done",
                              @"standard": @"wcag22-aa",
                              @"issues": @[],
                              @"baselineFile": @"/p/gone.json",
                              @"baselineWhy": @"no accessibility baseline /p/gone.json"},
                            2, 2, 8, -1)];
  MVCheck(@"audit: a file that cannot be read says why under the head, and a new check says nothing of the last write", [pane.said hasSuffix:MVCapitalized(MVSentence(@"no accessibility baseline /p/gone.json"))] && !pane.head.band.said.length, pane.said);
  [pane show:@{@"op": @"audit",
               @"state": @"recording",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  MVCheck(@"audit: it says it reads nothing during a recording", [pane.said isEqual:MVWord(@"Not read while recording")], pane.said);
  [pane show:@{@"op": @"audit",
               @"state": @"failed",
               @"standard": @"wcag22-aa",
               @"why": @"the target app is not in front",
               @"issues": @[]}];
  MVCheck(@"audit: why it failed begins as a sentence does, in the findings' place, under that the screen was not checked", !unchecked.isHiddenOrHasHiddenAncestor && [unchecked.words.stringValue isEqual:MVCapitalized(MVSentence(@"the target app is not in front"))] && [unchecked.title.stringValue isEqual:MVWord(@"The screen was not checked")] && !unchecked.waits && none.hidden, unchecked.words.stringValue);
  [pane show:MVAuditCounted(@{@"op": @"audit",
                              @"state": @"done",
                              @"standard": @"wcag22-aa",
                              @"issues": @[faintText]},
                            2, 2, 8, -1)];
  [pane choose:@"7kq2"];
  MVPump(0.1);
  BOOL shown = [marked.lastObject isEqual:rect];
  [window pokeClick:@"tabPerformance"];
  MVPump(0.1);
  MVCheck(@"audit: hidden, it stops and takes its mark away", shown && [sent.lastObject[@"on"] isEqual:@NO] && marked.lastObject == NSNull.null, [marked description]);
}
