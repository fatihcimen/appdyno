# Web views: read, tap, measure and script a page inside an app

[Türkçe](web-views.tr.md)

How to reach the page of a web view with `inspect_app`, on which devices, and what to do when no page is listed.

## Which web views can be reached

| device    | the page shows when                                         |
| --------- | ----------------------------------------------------------- |
| Android   | the app is debuggable                                       |
| simulator | from iOS 16.4, the app sets `isInspectable` on its web view |
| iPhone    | never                                                       |

Elsewhere `read_screen` still lists what the web view tells accessibility, marked `web`. Where it can reach the page, it also adds what the page holds and accessibility does not. It waits at most 3 s for that, and says when it left the page unread.

## The actions

| `action`       | what it does                                                         |
| -------------- | -------------------------------------------------------------------- |
| `web_pages`    | lists the pages. On a simulator the one on screen reads `(showing)`  |
| `web_elements` | the elements of the page, with coordinates you can tap               |
| `web_click`    | clicks what a CSS `selector` names                                   |
| `web_eval`     | runs a script, `js`, and answers with its value                      |
| `web_measure`  | the boxes and the style of what a `selector` names, up to 5 elements |

```json
{ "action": "web_click", "selector": "#pay" }
```

```text
clicked button "Pay"
```

They take the page on screen. `page` picks another by its id, or by part of its title or address. `web_eval` is refused on a server started with `--locked`.

## Measure an element

`web_measure` gives an element's margin, border, padding and content boxes in CSS pixels. Where the web view is on screen it gives them in tap units too, so a tap can follow.

Its line of style has `width`, `height`, `font-family`, `font-size` and `color` always. `margin`, `padding` and `border` are there where a side is not 0. Others, such as `display`, `position`, `opacity`, `z-index` and `transform`, are there only where they differ from the default. For any other property use `web_eval`.

- An element that is not drawn, as with `display: none`, has no box.
- One across two lines has the box that holds both.
- No element's value is read, so a typed password is not in the answer.

## No page is listed

- The page may still be loading. Ask again once it has loaded.
- Look at the table above: a release build on Android is not debuggable, and an iOS app has to allow it.
- On a simulator, a new connection to the page can take up to 15 s. An agent's session keeps it for a minute after each call. In a terminal every command connects anew, so wait 10 s between two of them.
