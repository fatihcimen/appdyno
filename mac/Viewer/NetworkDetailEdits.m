// The editor on a request's card, in place of its tabs and its well: a request a rule holds, one opened to send it again,
// and a new one. A request held or sent again has the card for as long as it is the one shown; a new one stands there
// whichever request is chosen, till it is sent, cancelled or left for another.
#import "NetworkDetail.h"
#import "NetworkEditor.h"

@implementation MVNetworkDetailView (Editors)

/// Sent or cancelled: the card is the request's again, or the pane's to put away where there is none.
- (void)closeEditor:(MVRequestEditor *)editor {
  if (editor == _new) {
    _writes = NO;
    if (self.onWritten) self.onWritten();
  } else if (_repeating) {
    _repeating = nil;
    [self fill];
  }
}

- (MVRequestEditor *)newEditor {
  MVRequestEditor *editor = [MVRequestEditor new];
  // it takes the room the well had, and gives it up as the card shrinks
  [editor setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  [editor setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  [_rows addArrangedSubview:editor];
  [editor.widthAnchor constraintEqualToAnchor:_rows.widthAnchor].active = YES;
  editor.real = self.real;
  __weak MVNetworkDetailView *weak = self;
  __weak MVRequestEditor *own = editor;
  editor.onReal = ^{
    if (weak.onAct) weak.onAct(@"networkReal");
  };
  // Cancel closes it at once; what is sent, as the parent says it went, and a refusal leaves what was typed
  editor.onSend = ^(NSDictionary *control) {
    MVRequestEditor *editor = own;
    if (!control.count && editor) [weak closeEditor:editor];
    else if (weak.onHeld) weak.onHeld(control);
  };
  return editor;
}

- (BOOL)fillEditor {
  // the editor opened to send it again stays while that request is shown, and closes as another is
  if (![_repeating isEqual:[_entry[@"id"] description]]) _repeating = nil;
  BOOL holds = [_entry[@"holding"] isKindOfClass:NSDictionary.class] || _repeating, edits = _writes || holds;
  if (_writes && !_new) _new = [self newEditor];
  if (holds && !_held) _held = [self newEditor];
  _new.hidden = !_writes;
  _held.hidden = _writes || !holds;
  _tabs.hidden = _well.hidden = edits;
  if (holds) [_held showEntry:_entry];
  // the address is the editor's to say where it can be changed there
  _top.hidden = _writes || (holds && _held.addressed);
  _all.edgeInsets = NSEdgeInsetsMake(0, 0, edits ? MVCardInsetWide : 0, 0);
  if (edits && !_top.hidden) [self fillHead];
  return edits;
}

@end

@implementation MVNetworkDetailView (Edits)

/// A held request's parts, where they are the request's shown, to edit.
- (void)showHeld:(NSDictionary *)held {
  [_held showHeld:held];
}

/// A request's parts to edit and send again, where they are the request's shown: the editor opens on them.
- (void)showRepeat:(NSDictionary *)form {
  if (![[form[@"id"] description] isEqual:[_entry[@"id"] description]]) return;
  _repeating = [form[@"id"] description];
  _writes = NO;
  [self fill];
  [_held showRepeat:form];
}

- (BOOL)writes {
  return _writes;
}

- (void)showNew:(NSString *)address {
  _writes = YES;
  [self fill];
  [_new showNew:address];
}

- (void)leaveNew {
  if (!_writes) return;
  _writes = NO;
  [self fill];
}

- (BOOL)editorAnswered:(NSDictionary *)answer {
  BOOL written = [_new answered:answer], taken = written || [_held answered:answer];
  if (taken && [answer[@"ok"] boolValue]) [self closeEditor:written ? _new : _held];
  return taken;
}

@end
