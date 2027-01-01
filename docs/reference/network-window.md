# The Network window: read, compare and mock an app's requests by hand

[Türkçe](network-window.tr.md)

Watch the requests of the app in front, open one whole, and repeat it or make a rule of it with a click.

[Network debugging](../guides/network.md) is the short guide. This page has every part of the window.

The window shows the capture that `capture_network` keeps. What an agent started shows here, and what you start shows to the agent, with the same values hidden.

## Start a capture

Open the Inspector's Network tab (⌥⌘2) and choose **Start**, or **Open Network Window** for the full window. What is on offer depends on the device:

| device                                | what it captures                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| simulator                             | the app's requests, from inside it. The app starts again                        |
| Android 14 or later, a debug build    | the app's requests, from inside it. A host the app pins a certificate for fails |
| Android, any app                      | **Data Totals**, bytes with no addresses                                        |
| iPhone, an app signed for development | a trace. Its requests are listed when the capture stops                         |
| iPhone, any app                       | [**Wi-Fi**](#an-iphone-over-wi-fi), through appdyno's own proxy                 |

[Ways to capture](network-sources.md) says what each sees and what it needs. **What it captures**, in the window, says it for this device.

Requests show as they come, each within about a quarter of a second. A capture you start here ends when you close the device's window. Nothing after ten seconds? The window names what this way of capturing does not see.

### An iPhone over Wi-Fi

Choose **Connect iPhone**. A page shows a QR and four steps to do on the phone, with the server and the port to type there, and ticks each step as the phone does it. [The steps](network-sources.md#an-iphone-over-wi-fi) take a few minutes, once. The capture begins by itself, and the list comes as the first HTTPS request is read. Your agent can also [connect the phone](network-sources.md#your-agent-does-it) for you, and undoes it at the end.

While no capture runs, the phone has no network through this Mac. The sidebar says how the phone stands, at its foot. **Turn Off iPhone over Wi-Fi…** in the menu there ends it, and says where to turn the phone's own proxy off. Tried on 27 December 2026 with an iPhone 13 Pro Max on iOS 27.2.1.

## Find a request

- The sidebar has **All Requests** and **Problems**, **Answered by a Rule**, **Paused** and **Pinned** while there are any, and each host with its count. A red dot marks a host with a problem. A problem is a request that failed on its way, got a 4xx or a 5xx, or has errors in its GraphQL answer; what a rule made fail is none.
- What an iPhone calls by itself is folded under **iOS Services**. Its eye hides them all.
- **Filter** narrows the list by **Method**, **Status**, **Type** and **Host**.
- **Add Condition…** (⌥⇧⌘F), last in **Filter**, asks for more: the address, host, path, method, status, type, duration, size, a header, a body, or a JSON value by its path, such as `$.error.code`. Each condition is a chip over the list, and **All of** or **Any of** before them says how they go together. They are looked for in the whole capture.
- A header or a value in a card has **Add as Condition** in its menu. **Save…** keeps the conditions under a name, in the sidebar's **Saved Filters** and last in **Filter**, for other captures too.
- In a window under 1,060 points, or with the sidebar put away by ⌃⌘S, the same choices stand over the list. There ⌘ with a click adds one to another.
- The search (⌘F) looks in addresses, headers, bodies and a socket's messages, over the whole capture. `500`, `5xx`, `problems` and `#12` work too. Return or ↓ goes on to what it found. Esc empties it, and a second Esc goes back to the list.
- **Group** puts requests under their **Host** or their **Endpoint**, with calls, problems and times for each. Sorted by **Duration**, the slowest endpoint is on top.
- **Group** by **Action** puts them under what was done on the device before them: your own taps and typing in this window, and an agent's calls, with its name and the time. **At Regular Intervals** has what comes again and again at about the same interval, and **On Its Own** what came long after any action.
- **Hide This Host**, in a row's menu, takes a noisy host out of the list.

The list holds the latest 200 requests, and the counts and the search cover all of them. **Pin** (Space) holds a request in the list past those 200 and past **Clear List**.

**Color** and **Note…**, in a row's menu, mark the requests you choose. A colour is on the whole row, a note stands in the card and has a sign at the end of the path, and the search finds a note's words. Both go into the HAR file you save and come back when you open it.

The **Timeline** column draws each request as long as it took. Sorted by **Started**, those that ran at once are joined by a line.

Over a list of 20 requests or more, a low line shows when they came, across the whole capture, with problems in red. Drag along it to list only that time, click a bar for its moment, and press Esc to have all of them back. **Hide Request Density**, in the **Network** menu or with a right click on it, puts it away.

**Show as Column**, in the menu of a header or of a value in a body, puts what every request has there in the list, such as `X-Trace` or `$.error.code`, and a click on its name sorts by it. **Add Column…**, in the menu of the column names, adds one by its name.

Colours: red is a problem, amber waits or was slowed, purple came from a rule, blue is a method that writes. What went well has none. A cross after the status says that the answer began and was then cut off: a `200` with one is no good answer.

## Read a request

Choose a row and its card opens. Return or a double click opens it in a window of its own.

| tab      | what it holds                                                                           |
| -------- | --------------------------------------------------------------------------------------- |
| Request  | the query, a GraphQL operation, and the body that was sent                              |
| Response | the body that came back, as a **Tree**, as **Text**, or as its **Shape** without values |
| Headers  | both sides, then the cookies, each by its name, and what a token says                   |
| Timing   | DNS, Connect, TLS, Wait and Receive, each as a bar                                      |
| Changes  | what differs from an earlier request like it                                            |
| Messages | of a WebSocket or an event stream: the latest 50, each way                              |

**Find in Body** (⇧⌘F) marks each match. In JSON it takes a path too: `$.items[*].id` goes through the `id` of every item. Choose a value in a JSON body and the line under it shows its path, such as `$.data.items[0].price`: a click copies it. The value's menu can search the list for it, or answer with another value.

The window shows, searches and copies all that the capture kept of a body, up to 4 MB, and a picture up to 4 MB. Of a longer body it shows the text alone, and says how much: “first 4.2 MB shown”.

XML and HTML stand **Laid Out**, an element to a line, or **As Sent**. Any body that is not JSON, a picture too, can be read as its **Bytes**.

Under the host the card says what was done on the device right before the request, such as “Tapped Place order, 120 ms before”. Time alone ties the two, so a request that begins more than 10 seconds after an action ended is tied to none. A touch on the device itself is not known here, only one in this window.

Hidden values, such as tokens and passwords, say **Hidden**. **Show Real Values** shows them to you, never to an agent. With it on, **Headers** also reads the parts of a JSON Web Token, and says when it expires.

## Compare two requests

The **Changes** tab compares a request with the latest earlier one of the same method, host and path, and its pop-up offers up to 30 others. One that went wrong is compared with the last one that worked, and **Answer It Yourself…** there makes a rule of that one's answer. To choose both yourself, select two rows and press ⇧⌘D.

A line says how the two ended, and each row under it **Added**, **Removed** or **Changed**: the response body first, then the request body, the address and the query. Headers come last, folded, and those that differ every time, such as `Date`, in a line of their own.

## Send again, or send a new one

- **Repeat** (⌘↩) sends the request again as it was. It opens on **Changes** beside the first.
- **Edit and Repeat…** (⌥⌘↩) lets you change it first.
- **Repeat Several Times…** sends it up to 50 times, at most 5 at once, and says how long the answers took and where they differed. **Stop** ends it.
- **New Request…** (⌥⌘C) writes one from scratch. It goes only to an address the app has called in this capture. A cURL command pasted in its address fills in the method, the headers and the body, and what of it cannot be sent from here is named.

A request whose body was not kept whole is not repeated as it was: half of it would go. `•••` is never sent: to edit a hidden value, turn on **Show Real Values** in the editor.

All three are sent from your Mac, not from the app. A new request goes without the app's session and cookies. All go at once, and one by a method other than GET, HEAD or OPTIONS may change something on the server. In a hub started with `APPDYNO_ASK=1`, such a one asks first.

## Rules: mock, change, fail

**Answer It Yourself…** (⇧⌘M) mocks a request: it opens a rule filled with the request and its answer. Change what you like and choose **Save** (⌘↩). For one that went wrong, **Then** has **Answer Like #31** too, with what the last one like it that worked got. **New Rule…** in the Rules list starts an empty one.

**Rules** (⌥⌘L) lists every rule with its switch and how many requests it took. The first that matches is used. In a rule, **When a request is** says which requests it takes, and **Then** what happens:

- **Answer** with a status, headers and a body
- **Change** a value in the real answer
- **Fail**, in one of seven ways
- **Send to Another Host**, any you write. Cookies and tokens go there too
- **Pause**, to edit it on its way
- **Only Wait**

Any of them can wait first, and can hold for the first few times only. While a rule is open, a purple bar marks each listed request it would take, and a line over **Save** says what the rule will do as it now stands.

**Scenario**, under the rules, sets the rules of a file in your project's `appdyno-network` folder. The network's speed is a menu in the toolbar: Lossy and Flaky lose requests, and each name says what it does under the pointer.

An agent sees and changes the same rules. A rule someone else made says by whom. An agent's rule sends requests only to your Mac, its network and the addresses `--allow-urls` names; one you save here sends them to any host. [Mock rules](network.md#mock-rules) has their text form, which **As Text** shows.

## Edit a request on its way

**Pause Requests Like This** and **Pause Answers Like This**, in a request's menu, stop the next ones like it. A paused request has a pause icon and a countdown:

1. Choose its row. The editor takes the card's place.
2. Change the method, address, headers or body. For an answer, change its status, headers or body.
3. **Send** forwards it with your edits, **Send Unchanged** as it was, and **Fail** fails it.

If the countdown ends first, the original goes through. **Add 30 s** extends it, up to 10 minutes in all, and it stands still while you type. The host cannot be changed, and a hidden value has to be shown before you can edit it.

## Save it, or open a saved one

**Stop** stops at once, and nothing you set goes with it. A line over the list says what is kept for the next capture, as "Capture stopped. 2 rules and 3G are kept for the next one.", with **Remove Both** beside it. **Start** in the toolbar begins the next one with them, and you can change your rules and the speed before it too. What an agent set goes with its capture, and an agent's own capture begins with nothing of yours.

A capture that stopped stays in the window until the next one starts, whoever stopped it, and Save HAR… in the File menu keeps it.

**Save as HAR…** (⇧⌘S) writes only the requests you chose.

**Save as OpenAPI…**, under it, writes the endpoints of the requests you chose, up to 1,000, as an OpenAPI 3.0 file: their methods, paths and parameters, and the types of what was sent and came back. None of the values is in it. Choose several requests of an endpoint: its types are read from all of them.

File › **Open…** (⌘O) opens a HAR file, with no device needed: a CI's, or one a colleague sent. You can search, compare and copy its requests and make rules of them, and nothing is sent from it.

Copy as cURL, fetch, URLSession, Kotlin (OkHttp) or Python (requests) is under **Copy Request** in a request's card. Hidden values stay hidden in the copy unless **Show Real Values** is on. The Kotlin and Python copies leave out `Accept-Encoding`: each asks by itself for what it can unpack.

## Shortcuts

They work while the Network window is in front.

| action                                        | keys         |
| --------------------------------------------- | ------------ |
| Repeat, Edit and Repeat…, Answer It Yourself… | ⌘↩, ⌥⌘↩, ⇧⌘M |
| New Request…                                  | ⌥⌘C          |
| Compare with Earlier, or two chosen           | ⇧⌘D          |
| Open in Window                                | ⌥⌘O          |
| Copy the addresses, Copy as cURL              | ⌘C, ⌥⇧⌘C     |
| Add Condition…                                | ⌥⇧⌘F         |
| Find in Body, Find Next, Find Previous        | ⇧⌘F, ⌘G, ⇧⌘G |
| next tab, previous tab of the card            | ⇧⌘], ⇧⌘[     |
| Pin, Save as HAR…                             | Space, ⇧⌘S   |
| Clear List, Show Rules                        | ⌘K, ⌥⌘L      |

In a draft or a paused request ⌘↩ sends what you wrote, and in a rule it saves.

View › Customize Toolbar… changes the window's toolbar, and a right click on the column names chooses the columns. Details Under the List puts the card below.
