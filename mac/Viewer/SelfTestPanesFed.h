// Panes fed messages that are wrong: each stays up, and shows the next that is right.
#import "Window.h"

/// The Logs pane's lines and its crash reports.
void MVCheckLogsFed(void);
/// The Links pane's links and apps.
void MVCheckLinksFed(void);
/// A goal's steps.
void MVCheckPathFed(void);
/// The pool's devices and figures, and a run's lanes.
void MVCheckPoolFed(void);
/// The Push pane's types and apps.
void MVCheckPushFed(void);
/// The app's own question, asked in the window's sheet.
void MVCheckApprovalFed(MVWindow *window);
/// The sheet a run in lanes starts from, on `window`.
void MVCheckRunSheetFed(NSWindow *window);
