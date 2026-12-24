// What a person does with a difference the Design pane lists: its node opened in Figma, the difference copied, and a
// comment they write, posted in Figma pinned to the node, on their Post alone. A comment is offered only where the token
// was saved with the scope to write one; what Figma refuses is said in the sheet, and the words written stay as written.
#import "DesignPane.h"
#import "Figma.h"
#import "Place.h"
#import "Words.h"

static const double kSheetWide = 440, kSheetTall = 260, kSheetInset = 20;
/// The scope Figma asks of a token that writes a comment.
static NSString *const kCommentScope = @"file_comments:write";

/// The sheet a comment is written in: Esc and Cancel close it, ⌘Return and Post post it, Return adds a line.
@interface MVCommentSheet : NSWindow
@property(nonatomic) NSTextView *text;
@property(nonatomic) MVAnswerView *answer;
@property(nonatomic) NSButton *post;
@end

@implementation MVCommentSheet
- (void)cancel:(id)sender {
  [self.sheetParent endSheet:self];
}
@end

static NSDictionary *_Nullable nodeOf(NSDictionary *_Nullable row) {
  return [row[@"node"] isKindOfClass:NSDictionary.class] ? row[@"node"] : nil;
}

/// The Figma link of the node a difference is of; nil where its frame came with none.
static NSString *_Nullable linkOf(NSDictionary *_Nullable row) {
  NSString *link = nodeOf(row)[@"link"];
  return [link isKindOfClass:NSString.class] && link.length ? link : nil;
}

@implementation MVDesignPane (Acts)

- (NSView *)cardButtons {
  _open = MVPlaceButton(@"Open in Figma", @"designOpen", self, @selector(openInFigma:));
  _copy = MVPlaceButton(@"Copy", @"designCopy", self, @selector(copyDifference:));
  _copy.toolTip = MVWord(@"Copies what the comparison says of it, its node and its element");
  _comment = MVPlaceButton(@"Comment in Figma…", @"designComment", self, @selector(commentInFigma:));
  _comment.toolTip = MVWord(@"Pins a comment you write to its node, for everyone who opens the file");
  return MVPaneFoot(@[_open, _copy], @[_comment]);
}

/// Each row offers what its card does, to a secondary click and to a screen reader: Open in Figma and Copy, of that row.
- (void)offerOnRows {
  NSMenu *menu = [NSMenu new];
  [menu addItemWithTitle:MVWord(@"Open in Figma") action:@selector(openRowInFigma:) keyEquivalent:@""].target = self;
  [menu addItemWithTitle:MVWord(@"Copy") action:@selector(copyRow:) keyEquivalent:@""].target = self;
  _list.rowMenu = menu;
  __weak MVDesignPane *weak = self;
  _list.rowActions = ^NSArray<NSAccessibilityCustomAction *> *(MVRow *row) {
    NSAccessibilityCustomAction *open = [[NSAccessibilityCustomAction alloc] initWithName:MVWord(@"Open in Figma")
                                                                                  handler:^BOOL {
                                                                                    if (![weak chooseRow:row.key]) return NO;
                                                                                    [weak openInFigma:nil];
                                                                                    return YES;
                                                                                  }];
    NSAccessibilityCustomAction *copy = [[NSAccessibilityCustomAction alloc] initWithName:MVWord(@"Copy")
                                                                                  handler:^BOOL {
                                                                                    if (![weak chooseRow:row.key]) return NO;
                                                                                    [weak copyDifference:nil];
                                                                                    return YES;
                                                                                  }];
    NSDictionary *at = [weak rowAt:row.key];
    return !at ? @[] : linkOf(at) ? @[open, copy]
                                  : @[copy];
  };
}

- (nullable NSDictionary *)rowAt:(nullable NSString *)key {
  NSArray *rows = [self.compared[@"rows"] isKindOfClass:NSArray.class] ? self.compared[@"rows"] : @[];
  NSInteger at = key.length ? key.integerValue : -1;
  return at >= 0 && at < (NSInteger)rows.count ? rows[at] : nil;
}

/// That row chosen, as a click on it chooses it, for its card's buttons to act on; none where it is no difference.
- (BOOL)chooseRow:(nullable NSString *)key {
  if (![self rowAt:key]) return NO;
  [self choose:key];
  return YES;
}

- (void)openRowInFigma:(id)sender {
  if ([self chooseRow:_list.clickedKey]) [self openInFigma:sender];
}

- (void)copyRow:(id)sender {
  if ([self chooseRow:_list.clickedKey]) [self copyDifference:sender];
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  NSDictionary *row = [self rowAt:_list.clickedKey];
  return item.action == @selector(openRowInFigma:) ? linkOf(row) != nil : row != nil;
}

- (void)enableActs {
  NSDictionary *row = [self chosenRow];
  NSString *link = linkOf(row);
  _open.enabled = link != nil;
  _open.toolTip = MVWord(link ? @"Opens its node in Figma" : @"Its frame came with no Figma link");
  _copy.enabled = row != nil;
  // never offered before the parent has said the token has the scope: Figma tells no one a token's scopes
  MVFigma *figma = MVFigma.shared;
  _comment.hidden = !(link && figma.known && figma.saved && [figma hasScope:kCommentScope]);
}

- (void)openInFigma:(id)sender {
  NSString *link = linkOf([self chosenRow]);
  if (link) MVOpenOutside(link);
}

- (void)copyDifference:(id)sender {
  NSDictionary *row = [self chosenRow];
  if (!row) return;
  NSString *line = [row[@"line"] description] ?: @"";
  NSString *link = linkOf(row);
  MVCopyText(link ? [NSString stringWithFormat:@"%@\n%@", line, link] : line, MVPlaceBoard());
  MVSayCopied(_copy);
}

- (nullable NSWindow *)commentSheet {
  NSWindow *sheet = self.window.attachedSheet;
  return [sheet isKindOfClass:MVCommentSheet.class] ? sheet : nil;
}

- (NSString *)commentWords {
  return ((MVCommentSheet *)self.commentSheet).text.string ?: @"";
}

/// The words a comment starts with, the person's to change: what stands apart, and the screen it was seen on.
- (NSString *)commentDraftOf:(NSDictionary *)row {
  return MVFormat(@"“%@”: %@. Seen on %@.", @[[row[@"label"] description] ?: @"", MVDesignSays(row), [self.compared[@"device"] description] ?: @""]);
}

- (void)commentInFigma:(id)sender {
  NSDictionary *row = [self chosenRow];
  if (!linkOf(row) || _comment.hidden || self.commentSheet) return;
  MVCommentSheet *sheet = [[MVCommentSheet alloc] initWithContentRect:NSMakeRect(0, 0, kSheetWide, kSheetTall) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:YES];
  sheet.releasedWhenClosed = NO;
  sheet.contentMinSize = NSMakeSize(kSheetWide, kSheetTall);
  NSTextField *title = MVContentText(MVFormat(@"Comment on “%@” in Figma", @[[row[@"label"] description] ?: @""]), MVStyleStrong);
  NSScrollView *well = [NSTextView scrollableTextView];
  sheet.text = well.documentView;
  sheet.text.identifier = @"designCommentText";
  sheet.text.accessibilityLabel = MVWord(@"Comment");
  sheet.text.richText = NO;
  sheet.text.font = [NSFont systemFontOfSize:NSFont.systemFontSize];
  sheet.text.string = [self commentDraftOf:row];
  well.borderType = NSBezelBorder;
  [well setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  NSTextField *pinned = MVPaneNote(MVFormat(@"Pinned to node %@ of the design. Everyone who can open the file reads it.", @[[nodeOf(row)[@"id"] description] ?: @""]));
  sheet.answer = [MVAnswerView new];
  NSButton *cancel = [NSButton buttonWithTitle:MVWord(@"Cancel") target:sheet action:@selector(cancel:)];
  cancel.identifier = @"designCommentCancel";
  cancel.keyEquivalent = @"\e";
  sheet.post = [NSButton buttonWithTitle:MVWord(@"Post") target:self action:@selector(postComment:)];
  sheet.post.identifier = @"designCommentPost";
  // Return writes a line, so ⌘↩ posts, and AppKit draws only Return's button as the main one
  sheet.post.bezelColor = NSColor.controlAccentColor;
  sheet.post.keyEquivalent = @"\r";
  sheet.post.keyEquivalentModifierMask = NSEventModifierFlagCommand;
  NSStackView *column = MVPaneStack(@[title, well, pinned, sheet.answer, MVPaneFoot(@[], @[cancel, sheet.post])], 10);
  column.edgeInsets = NSEdgeInsetsMake(kSheetInset, kSheetInset, kSheetInset, kSheetInset);
  sheet.contentView = column;
  [self.window beginSheet:sheet completionHandler:nil];
  [sheet makeFirstResponder:sheet.text];
}

/// Only here, on a person's Post: the words they left, to the node of the difference chosen, once.
- (void)postComment:(id)sender {
  MVCommentSheet *sheet = (MVCommentSheet *)self.commentSheet;
  NSString *link = linkOf([self chosenRow]);
  NSString *words = [sheet.text.string stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  if (!sheet || !link || sheet.answer.waiting) return;
  if (!words.length) return [sheet.answer tell:MVWord(@"Write a comment first") what:@"" tone:MVAnswerFailed];
  sheet.post.enabled = NO;
  [sheet.answer sending:MVWord(@"Posting in Figma")];
  MVPaneSend(self, @{@"op": @"control", @"name": @"designComment", @"link": link, @"message": words});
}

- (void)posted:(NSDictionary *)answer {
  MVCommentSheet *sheet = (MVCommentSheet *)self.commentSheet;
  if ([answer[@"posted"] boolValue]) {
    if (sheet) [self.window endSheet:sheet];
    return [_head show:answer];
  }
  // refused: said where it was asked, and what the person wrote stays for them to post again
  if (!sheet) return [_head show:answer];
  [sheet.answer show:answer];
  sheet.post.enabled = YES;
}

@end
