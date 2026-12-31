# Reading the screen: elements, refs, native views and screenshots

[Türkçe](screen.tr.md)

What `read_screen` and `take_screenshot` show, what they leave out, and how to get the views behind the screen.

## A read, line by line

```text
foreground: org.wikipedia
11 elements: ref role "label" x,y flags; 4 folded in, by selector
@b03m tappable "" id=touch_outside 540,1200 clickable
@d6bu text "Drag handle" 540,1202
@pvr5 tappable "Mount Ararat Highest mountain in Turkey Saved" 540,1381 clickable
```

Each line is one element: its ref, its role, its words, the point a touch goes to, and its flags. The first line of the list says how many elements there are, and how many repeated ones were folded in.

## Refs

A ref names an element by what it is, so it holds across scrolls and redraws. A field keeps its ref while it is typed in.

A field is listed with what it holds after its name, as `textField "Search" ="shoes"`. A selector's `text` matches the name, whether the field is filled or not. What a password field holds is left out.

A selected control, such as the tab in front, has `selected` among its flags: `tappable "Library" 270,1860 selected`. `check_element` checks it with `check` `selected`.

## What a whole screen folds

A whole screen folds what repeats, so that a model reads less. Selectors, refs, flows and `record_session` still reach every element.

- A text or an icon inside a row whose label already says it gets no line of its own.
- From 3 on, like rows in a sequence share one header, as `cell x=201 clickable: ref "label" y`.
- Rows that only their surroundings tell apart carry them after the place, as `@d62s "Add" 137 — Product 35`.
- Controls with one name and nothing around them to tell them apart show their id, as `button "Aa" 606,1978 clickable — id=button_theme_dark`.
- A paragraph of a web page is one line: `p`, its place, its texts, and each link by its ref. A tap takes that ref.
- Words an app has not drawn yet are one line, `12 placeholders (loading): their words are not drawn yet; read again`.

`read_screen` with `selector` gives the whole words of each match, where it finds 3 at most: use it to read an article or a long comment. `raw: true` gives every element as data, with its rect and its parent, as [the library](library.md) has it.

## What a read leaves out

A read lists what a person could touch now. These get no line:

- what is off the screen, or scrolled under a status bar or a navigation bar
- rows a list has not placed yet
- a nameless control on the very place of a named one
- a character that an icon font draws as an icon, which says nothing to a reader
- what a sheet, a dialog or another view covers, as [No match, or several](answers.md#no-match-or-several) says

A picture on a web page with no words of its own is named by its file, as `120px-Harbour_map.svg.png`.

## The on-screen keyboard

The on-screen keyboard is one element, `@keyboard keyboard`. Its keys are not listed, and a touch on it is refused.

| to                   | call                        |
| -------------------- | --------------------------- |
| type                 | `type_text`                 |
| press its return key | `press_key` `enter`         |
| close it             | `press_key` `hide_keyboard` |

`type_text` with no field in focus is refused with `NO_FOCUS`. Tap the field first, or give it as the target.

On iOS the keyboard may rewrite what was typed, with a capital first letter, autocorrection or curled quotes. On a simulator a session's first `type_text` turns that off, and it is put back at the end. On an iPhone it cannot be set: check the field after typing.

An editor the app draws itself, as a rich-text page in Flutter, takes plain ASCII only. Other letters and `replace` are refused there with `UNSUPPORTED`.

## Screenshots

A picture's answer says where its pixel is tapped: `image 540x1200 px; its pixel x,y is tapped at x × 2.000, y × 2.000`.

| input             | what it does                                                                |
| ----------------- | --------------------------------------------------------------------------- |
| `width`, `points` | how wide the picture is. Without them it is at most 800 px on its long side |
| `file`            | saves the picture at full size, and shows it. `inline: false` only saves it |
| `ref`             | cuts the picture to one element                                             |
| `marks`           | draws each element's outline and its ref on the picture                     |
| `watchMs`         | says what moved in that many ms, with no picture                            |
| `strip`           | adds timed frames to `watchMs`                                              |

`ref` and `marks` go together, and give a PNG. Neither goes with `watchMs` or `strip`.

A second picture of a screen that has not changed is not sent: the answer says so, with how long ago the last one was. Ask once more and it is sent. `watchMs` needs the device's live picture: an iPhone gives one from iOS 27, and one that gives none is refused `UNSUPPORTED`, with why.

## Native views on Android

`read_screen` with `views` lists the views of the activity in front, of any build, debuggable or not. Each line has the view's class, its place, its resource id and its flags. The first line names the framework that draws most of the screen.

It gives no words: `read_screen` without `views` reads them. Dialogs and menus are windows of their own, and are not in it.

Compose's own content is listed by the nodes it gives accessibility, each with its role. A `Row`, `Column` or `Box` with no semantics is not among them, and a release build names no composable.

### What places one view

With a `selector` as well, the answer is that one view and its layout parameters: its parent, `width` and `height`, then its anchors, weight or gravity, with margins and padding in dp. They are read from inside a debuggable build. Another build says `no layout parameters: they are read from inside a debuggable build, which this app is not`.

A view that Compose lays out says `placed by Compose: no layout parameters`. An app that another debugger holds, as Android Studio's does, is refused with `UNSUPPORTED`.

## Native views on a simulator

On a simulator the views come from a probe inside the app. Put it in with `launch_app` `restart: true` `probe: true`. It stays for this session's later launches, and a read never starts the app again.

Each line has the view's class, its place, its accessibility identifier and label, its text, and the view controller where it changes. What a secure field holds is left out.

SwiftUI draws its own text, so a SwiftUI screen has few views and hardly any words. Read the words with `read_screen` without `views`.

An iPhone gives no views: `views` and `probe` are refused there. An app with no probe is refused with `UNSUPPORTED`, and the hint has the launch to make.

### Whose API changes a view

A line such as `origins: 212 SwiftUI, 31 UIKit, 9 system` follows the framework, on a simulator and on Android. A view whose origin differs from the line above it carries a tag: `[SwiftUI]`, `[UIKit]`, `[Compose]` or `[Android views]`. `raw` has the origin of each view, and the layers left out of the lines.

### What constrains one view

With a `selector` as well, the answer is that one view and the constraints that place it, a line each: `leading = superview.margins.leading + 16 @1000`. A constraint the app did not make says what did, as a stack view's `(UISV-spacing)`. A view with none says `placed by SwiftUI` or `placed by its frame`.

The selector takes `id`, `text`, `role` (the class, as `UILabel`) and `index`. Where several match, each is listed with its index. A screen that keeps moving is refused with `STALE`.

A probe put in from the command line stays until `set_device restore`. The network probe of a capture that still runs stays with it: `capture_network` `stop` lets it go.

## A Flutter app's widgets

`read_screen` with `views` on a Flutter debug build adds the app's own widgets, on Android and on a simulator. Each has the file and line that made it, its words, and the ref of the element that shows them. No Flutter tool needs to run, and on a simulator no probe is needed for them.

On an API 37 emulator, appdyno's test app gave:

```
Flutter widgets the app made, as built, a covered page's too (type file:line, :line in the file before it, "text" @ref of the element that shows it):
FixtureApp main.dart:13 > MaterialApp :20 > HomePage :20 > Scaffold :57
 Column main.dart:59
  Wrap main.dart:68
   ElevatedButton main.dart:71 > Text :73 "Send" @xzbf
```

- The tree is what the app has built, so a page under the one on top is in it too. Past 500 widgets the last built are kept, and the answer counts the rest.
- The file and line need a build that records them: `flutter run`, or `flutter build apk --debug`. `flutter build ios --debug` does not, and the answer says so.
- A release build has no widgets to give. Its screen reads as any other app's.
- `raw: true` gives each widget as data too, in `widgets`.
