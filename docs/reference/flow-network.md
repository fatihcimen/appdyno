# A flow's network: mock rules, recordings, scenarios and faults

[Türkçe](flow-network.tr.md)

Every line and flag that answers, records, checks or breaks an app's requests while a flow runs.

To do it step by step, read [Network debugging](../guides/network.md) and [Breaking an app's network on purpose](../guides/network-faults.md). What a capture sees on each kind of device is in [Tools](network.md#network-on-a-simulator).

## Mock rules

A `mock` line answers the app's requests in place of its server:

```
mock api.example.com/v1/items* status=200 body=@items.json
mock api.example.com/v1/pay method=POST fail=timeout
mock "*.example.com" regex="/v\\d+/profile" query="lang=tr" status=404 body="{}" header="X-Test: 1"
mock cdn.example.com to=http://127.0.0.1:8080 delayMs=300
mock api.example.com/v1/me set="data.user.plan=premium" set="request X-Debug: 1"
launch
```

Put `mock` lines before `launch`. The first one starts a capture where none runs, and that restarts the app. The first rule that takes a request wins, and at most 50 rules hold at once.

It works on a simulator, and on Android 14 or later in a debuggable build. An iPhone, an older Android and a build that is not debuggable refuse the step, and `appdyno test` prints why under its `FAIL` line.

### Which requests a rule takes

All that is given must hold.

| part                        | takes                                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `api.example.com/v1/items*` | a host and a path, where `*` is any run of characters; `*` alone takes every request                              |
| `regex=`                    | a pattern for the whole path, in place of the path                                                                |
| `method=`                   | one method                                                                                                        |
| `query="lang=tr&page=2"`    | requests whose query holds these pairs; a name alone is refused                                                   |
| `has=operationName=Cart`    | a value by its path in a JSON body, as `has=variables.items[0].id=7`, or any text of the body; can be given again |
| `when="Name: value"`        | a header the request carries, with `*` in the value; can be given again                                           |
| `op=Cart`                   | one GraphQL operation; with `method=GET` it is looked for in the query                                            |

So one GraphQL address can answer each operation apart: `mock api.example.com/graphql op=Cart body=@cart.json`.

A body is looked in whole, to 4 MB, opened first where it was sent compressed. The request's line says which rule passed over one that could not be read so.

### What a rule does

One of these five:

| part                                   | does                                                                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `status=`, `type=`, `header=`, `body=` | answers by itself: 200 unless `status=` says otherwise, one `header=` for each header; `body=@file` is a file beside the flow                |
| `fail=`                                | fails it: `offline`, `timeout`, `reset`, `dns`, `tls`, `stall` or `cut`, as [Tools](network-sources.md#appdynos-network-proxy) explains      |
| `to=`                                  | sends it to another host                                                                                                                     |
| `set=`                                 | lets it go to its server and changes a value or a header on the way, as [Tools](network.md#mock-rules) says                                  |
| `hold`, `hold=answer`                  | holds the request, or its answer, until someone lets it go or `holdMs=` has passed (30 s): [Holding a request](network.md#holding-a-request) |

And three that go with any of them:

| part       | does                                           |
| ---------- | ---------------------------------------------- |
| `delayMs=` | waits first; alone, it delays the real request |
| `times=`   | the rule takes that many requests, then none   |
| `off`      | keeps the rule without effect                  |

A request sent by `to=` carries its cookies and tokens. So the host must be on this Mac or its own network: `127.0.0.1`, `10.…`, `192.168.…` or `name.local`. Any other needs a server started with `--allow-urls` naming it. A bare `to=localhost:8080` means `http://127.0.0.1:8080`.

### Two rules used often

A request that fails once and then works, to see the app try again:

```
mock api.example.com/v1/pay fail=timeout times=1
```

Nothing leaves this Mac: every request no rule takes fails as with no network, and the list marks it `[failed: no rule took it]`:

```
mock unmatched=fail
```

### Rules from a saved capture

`mock from=checkout.har` makes a rule of each answer in a HAR file, found from the flow's folder. `capture_network` `read` with `save` writes such a file, and so does `--record-network`.

- A request that got different answers in turn gets them in that order, then the last one again. The step's answer names those requests.
- Requests to one address answered apart are told apart as in [a recorded run](#a-runs-network-recorded-and-replayed).
- `mock from=checkout.har unmatched=fail` runs the flow with no server, and fails it when the app asks for something the recording lacks. Answers in turn are then given once each.
- Without `unmatched=fail`, a body the recording lacks gets the answer that came last at its address, and the step's answer says so.
- An answer the file holds only a part of is given so, and one it does not hold is given with no body. The step's answer names both.
- A saved HAR has its credentials hidden (`•••`), and the rule answers with that. A login that must return a working token needs a rule of its own.

The bodies are written to `appdyno-network/`, in a folder named by the HAR's path: `appdyno-network/flows-checkout/` for `flows/checkout.har`. Keep it out of git, as it is made again from the HAR.

### How long a rule holds, and what it reaches

A flow's rule is taken out when its file has run, passed or failed. A rule set before the run, by an agent or in the Mac app, stays. The capture runs on until `capture_network` `stop` or the session's end.

On a simulator the rules reach the app's own URLSession requests, and a web view's where [the capture reads them](network-sources.md#web-views-on-a-simulator), but not a background session's or a WebSocket's. On Android they reach a client that asks the system's proxy, as [Tools](network-sources.md#the-probe-in-an-android-app) says.

## A slow or lossy network

`network throttle` slows the app's requests, by a name or by its parts:

```
network throttle lossy
network throttle delayMs=300 loss=5
network throttle full
```

| name                                   | what it does                                                |
| -------------------------------------- | ----------------------------------------------------------- |
| `lossy`                                | waits 50 to 500 ms before each request and loses one in ten |
| `flaky`                                | full speed, and loses one in five                           |
| `slow`, `edge`, `3g`, `lte`, `offline` | as [Tools](network.md#throttle) lists them, with the others |
| `full`                                 | ends the throttle                                           |

A lost request is reset, as when a connection drops. Which ones are lost is drawn for each request, so do not write a check that counts on one of them.

It holds until its file has run, and then the throttle from before the file is put back. It starts a capture where none runs, which restarts the app: put it before `launch`.

It slows this app alone. `setting network 3g` slows the whole device, as far as the device can: see [A slow network](device-settings.md#a-slow-network). `setting restore` puts that back.

## Checking requests

While a capture by the network probe runs, a step's warnings name the requests its action began, by their ids, and the problems among them:

```
requests: ids 41–43; 1 problem: POST api.example.com/v1/pay 500 (id 42)
```

A problem is a 4xx, a 5xx, no answer, or errors in a GraphQL answer where the capture keeps bodies. What a `mock` rule or the throttle did is told apart, `1 by a rule or the throttle`. A request that broke and that the step's action did not begin has a line of its own:

```
network: POST api.example.com/v1/pay 500 (id 44, before this action)
```

### Fail on a broken request: `network strict`

`network strict` makes that a failure. From that line on, a step fails when a request got a 5xx or failed on its way, and no rule made it. So a flow does not pass on what the screen shows while a call behind it broke.

A 4xx, and what a `mock` rule answers or fails, stay warnings. `network strict off` ends it, and so does the end of the file.

It starts a capture by the probe where none runs, which restarts the app, so put it before `launch`. A request is looked at when the step it happened under ends: one that fails later fails the next step, and says it came before it.

### Wait for one request: `request`

`request` passes when the app made a request that fits, and waits for one that has not come yet, 10 s unless `timeoutMs=` says otherwise: `request "/v1/profile" method=PUT status=2xx has="name=Grace"`.

The first word is a part of the address; `status=` is one status, a class of them (`2xx`), `problem` for all that went wrong or `failed` for no answer; `has=` is what the request's body holds, a value by its path in a JSON body (`user.name=Grace`, `items[0].id=7`) or any text of it, `has="response: ok=true"` asks the same of the answer's body, and `has="header: X-Trace-Id=abc"` of the headers of both.

`has=` needs a capture that keeps bodies, and so does `status=problem` for a GraphQL answer's errors: the one a `mock` or `network strict` step of the same flow starts keeps them, as does one that runs already once such a step has run, and a capture started by `network` `start` keeps them with `bodies`.

Only requests since the run began count, so one from before it cannot pass the step. A run whose capture cannot be read as it begins is refused. If the capture cannot be read later, these steps are refused, and a step under `network strict` fails.

A miss names the request that came nearest and what of it differed: `nearest: PUT api.example.com/v1/profile 409 (id 52): 409, not 2xx`.

### That none came, or how many: `none` and `count=`

`none` turns it around: `request none "/v1/pay" method=POST` waits out the whole of its time, 10 s unless `timeoutMs=` says otherwise, and passes only where no such request came, as an app offline must send no payment; the first that comes fails the step, named: `1 request POST /v1/pay after id 41 came, where none may: POST api.example.com/v1/pay 200 (id 44)`.

`count=1` passes on exactly that many in the whole wait, as an event an app must send once, and fails at once on one more, or at the end on fewer, naming those it saw.

Both also fail where a request that counts may be among what was not seen:

- a request that fits by its address and method, and is still under way at the end
- one that `has=` could not be looked for in whole: a body past 4 MB, one that is no text or was not kept, or a header that is hidden, as `Authorization`, by its name or by a text that names no header
- a capture that may lack a request, as where the app runs as a process the probe is not in

A recording writes a `check` with `absent` as `none`, and its `count` as `count=`.

## Answers that change shape

A flow that passes on the screen can still miss that the server's answers changed under it: a field gone, a number now a string. Where the project keeps `.appdyno/network-baseline.json`, `appdyno test` reads the shape of each JSON answer the server gave a file, and says where one is not what the file holds. Start with an empty file, write it from a run, and commit it with the flows:

```sh
mkdir -p .appdyno && echo '{"version": 1}' > .appdyno/network-baseline.json
appdyno test flows --update-baselines
git add .appdyno/network-baseline.json
```

### Which answers count

The answers come from the capture the flow's own `mock` or `network` steps start or find running, which then keep its bodies while the file is there, as a `request` step's `has=` does. Nothing starts a capture for them, so a file with no such step and no capture running is compared with nothing.

A go's answers count from when it began: each that ended as a `2xx` with a JSON body, that no rule made, changed or held, and that is no picture. A body cut at the capture's cap is no JSON and counts for nothing.

Each answer is read as its paths and their types, with no value: `response.items[].price: number`, a list's elements as one under `[]`, and `absent` beside a field some of the answers lacked.

An endpoint is a method, a host and a path with its query's names: `GET api.example.com/v1/orders/{id}?page`. A part of the path that is a number, a UUID or a long hex is written `{id}`, and so is the key of a map keyed by ids. Each flow has its own endpoints in the file, by its path from the project's root.

### What a change says

A path that now holds a type the file does not list for it, `absent` among them, is a line: `DRIFT emulator-5554 cart.flow: GET api.example.com/v1/cart: response.total was number, now string`.

A field that is gone is said once, not each field under it. A new endpoint or a new field says nothing, nor does what is under a list that came empty or a value that came `null`, and past 10 lines a file's rest are counted.

It is a warning: the verdict and the exit code stay what the steps made them. The lines come after the verdict in the output, `verdict.txt` and `pr.md`; the page marks the file `drift` among the files and devices, JUnit adds each to the case's `system-out` as a `drift:` line, and `run.json` keeps them as the case's `drift`.

### Bringing the file up to date

With `--update-baselines`, a go that passed writes what it saw of each endpoint in place of comparing: each path with every type it held there before too, so that a field that is sometimes `null` or not there warns once and not on every other run. An endpoint the go did not call stays as it is, and one that should start afresh is taken out of the file by hand.

A measured file reads no shapes, as keeping bodies would be in its numbers. A file that is not one, as one a newer appdyno wrote, fails each file of the project before its first step, saying what it holds.

## A run's network, recorded and replayed

`appdyno test --record-network` runs each file against its server and writes what the server answered to a HAR beside the file: `login.flow` gets `login.har`.

`appdyno test --replay-network` then runs each file on its own recording, with no server, as `mock from=login.har unmatched=fail` first in the file would. A request the recording does not hold fails as with no network, and is named under the step it happened in. So a pull request's job needs no server, and a change to what the app asks fails there.

```sh
appdyno test flows/ --record-network     # against the server, once, and again when the API changes
git add flows/*.har
appdyno test flows/ --replay-network     # in each job, with no server
```

### What a recording holds

A recording starts a capture by the probe before the file's first step, which keeps bodies and restarts the app where none runs, as a `mock` line first in the file does. Only a go that passed is written, in place of the recording there; a go that failed writes nothing, and says so. It keeps the server's own answers that ended: none a rule made, changed, held or sent elsewhere, no request that failed on its way, no stream or socket.

They are cleaned as a saved HAR is, what names a credential hidden (`•••`), so a login that must return a working token needs a rule of its own; what else the server answered the test's account is there as it was, so look over a recording before it is committed.

An answer the capture kept only in part is replayed so, and one that is no text, or was not kept, with no body: the run's line says how many of each. A file that made no request has a recording of none, and a replay fails each request it makes. A recording that would need more than the 50 rules a replay holds, the file's own `mock` lines among them, is not written.

A recording is of one go, on one device: `--record-network` goes without `--parallel`, `--each-device` and a second `--device`.

### How a replay picks an answer

A replay tells requests to one address apart, so the same call for two ids answers each as it was answered. A GraphQL request is matched first by the operation its body names; then requests answered apart by values of each one's body that no other one held, three at most, as `has=` reads a body, and by the pairs of their query where several answers share an address.

A body the recording does not have gets no answer, and the request fails: where `attempt` 1 got `401` and 2 got `201`, a third try is not given the success. A recorded body whose values all stand in others too takes each body that holds them. Where every body sent to an address got the same answer, any body gets it.

No rule asks for a value that changes at each request: a time or a date, a nonce, a random or once-only word, a request's own id or signature. Such a value is known by its name (`timestamp`, `nonce`, `requestId`, `_` and the like) or by its shape (an ISO time, seconds or milliseconds since 1970).

Nor does a rule ask for a value that was hidden, or that the cleaning would hide, as the live request carries the real one. A part of a path that was hidden is taken as any (`*`).

Each answer is given as it was recorded, its times among it: a step that checks a date the server sends sees the recorded one.

### Answers given in turn

A request that got different answers in turn gets them in that order, each once: a checkout answered `401`, `500` and then `201` is answered so again, also where the app was started anew between two of them. A file whose steps all passed still fails, at its last step, where the app did not keep to that order, and says what it did:

- **An answer was not asked for.** The recording has a third try, and the app stopped after two.
- **One more was asked for** than the recording has. It gets no answer.
- **A try came out of order**, before the failed one it followed in the recording. This is asked of a request sent again after one had failed, and not of requests under way at once.

Answers that differ only in a time or in an id of the request count as one, and are given as often as they are asked for. A screen that asks on a timer may ask more or less often than it did when it was recorded. Begin such a file with a `mock` line for the request, which wins over the recording: `mock api.example.com/v1/status method=GET status=200`.

### When a replay refuses

A replay refuses a recording in which different bodies, or queries, got different answers and no value tells them apart. A number with a fraction, a `null`, a text over 100 characters or on several lines, and a body that is neither JSON nor a form tell nothing apart. The file fails before its first step, with each such request named, and nothing goes to the server. A recording like that is not written either. A `mock` line first in the file answers such a request too.

A file's own `mock` lines go before the recording's rules, so a flow's own rule wins over what was recorded. Neither flag goes with `--measure`. A file run again from a replay's page runs on its recording too.

## Scenarios

A scenario is a file of rules, `.rules`: a rule a line, as a `mock` step's words after `mock`, a blank line or one that starts with `#` passed over, and a file a rule answers with (`body=@file`) found from the scenario's folder. One kept in `appdyno-network/` is named by its name:

```
# appdyno-network/offline.rules: the catalog is down, the profile is slow
api.example.com/v1/items* fail=offline
api.example.com/v1/me delayMs=3000
```

`appdyno test flows/ --scenarios offline,slow` runs each file once in each scenario. Its rules are set before the file's first step, as `mock from=offline.rules` there would set them, and are taken out at its end.

- Each pair is a case of its own, named `login.flow@offline` in the output, the page, `run.json` and JUnit. Run again from the page, it runs in its scenario.
- A path names a scenario elsewhere, as `--scenarios flows/net/offline.rules`. It goes by its file's name, and two of one name are refused.
- `--scenarios` does not go with `--record-network`, `--replay-network` or `--measure`.

In a file, `mock from=slow.rules` brings in a scenario where the flow stands, found from the flow's folder, or else in `appdyno-network/`: the rules of the scenario there go, the run's own among them, and the rest of what the file set stays. A file's own `mock` lines go before a scenario's rules, so a rule of the flow's own wins over it. `capture_network` `mock` with `from` takes a `.rules` file too.

## Faults

`appdyno test flows/ --faults` asks of each file what the app does when its server fails. Each file runs once clean, under a capture by the network probe, which keeps bodies and restarts the app where none runs; a file whose clean go fails is not swept.

### Which endpoints are tried

The endpoints the clean go called are then taken in the order it first called them: the server's own answers that ended, none a rule made, changed or held, no picture, no stream or socket. An endpoint is a method, a host and a path, a part of the path that is a number, a UUID or a long hex taken as any, as [Answers that change shape](#answers-that-change-shape) names one: `GET api.example.com/v1/items/{id}`.

The first 3 of each file are swept, `--fault-budget N` up to 50. An endpoint past the budget, such as a checkout called last, is not tested until the budget reaches it.

Before the first go the run names the endpoints it takes of each file, and those it leaves with the reason: past the budget, a picture, a stream or a socket, answered by a rule, still open, or failed in the clean go. A file whose requests could not be read fails, as nothing was tried on it.

### The four faults

Each endpoint goes again four times, a fault each, its rule set before the file's first step as a scenario's is. Each go, the clean one too, stops the app before its rules are set and starts it after them, as the probe's start does, so that no go begins on what the go before it left: a screen's state, a stack of screens, an answer kept in memory. A file's `fresh clear` still clears the app's data first. The faults:

- `500`: the server's error, with no body.
- `offline`: as with no network.
- `timeout`: no answer, held 2 s first. On iOS it then fails as timed out; on Android it is held until the app gives up.
- `cut-json`: the clean go's status and `Content-Type`, with a JSON body cut short, so the app parses it as it would.

### How long it takes

The run says its plan before the first go, with the least time it takes, then what is left after the first, and at the end how long it took:

```
sweeping 1 file: 2 endpoints × 4 faults, 8 more goes, at least 1m17s at the clean go's pace
about 2m05s more for the 7 goes left, at the first go's pace
swept 8 goes in 2m20s
```

A go that fails takes longer than the clean one, as it waits on the step that failed and reads what it left.

### What each go comes to

Each go is then judged against the clean one, the first that holds:

- **crash**: the app died.
- **stuck**: from the step that first called the endpoint, a step's screen did not settle where the clean go's did.
- **held**: the flow passed, and the fault's rule answered a request in it. Where the app asked for none, as it kept the clean go's answer, no fault happened: the go is **not run**, with why, and fails nothing. The table counts these apart.
- **blank**: the screen the failure left lists nothing.
- **handled**: the screen shows the failure, by one of these. A line the clean go's screens had too does not count.
  - An alert or a sheet on iOS, or a dialog on Android, whatever its words. A dialog is told by its window, narrower than the screen or smaller than another of the app's.
  - A line whose id names an error or a retry, as `cartErrorText` or `retry_button`, whatever the app's language.
  - A line with an error's words, whole and in any case. In English: `error`, `couldn't`, `try again`, `offline`, `no connection`, `timed out`. In Turkish: "hata", "yüklenemedi", "tekrar dene", "çevrimdışı", "bağlantı yok", "zaman aşımı".
  - A button that asks again is named beside the failure: `No connection, with "Try again" to try again`.
- **unchanged**: nothing on the screen shows the failure, and the step that first called the endpoint changed nothing on it, where the clean go's did. A failure the app shows only after that step settled, as a timeout's with no spinner before it, is handled though the step changed nothing.
- **no error shown**: the flow failed and nothing known as an error stood on the screen. An app's own words, or another language, may say none of those words, so this is a warning, and it names what the clean go's screens never had, for a person to read: `new on the screen: "Brak połączenia"`. The table counts these apart: that nothing broke does not say that a person was told.

### Where the result is

A crash, a stuck, a blank or an unchanged screen fails the go's case, and the run. Each go is a case of its own, named `list.flow@500 GET api.example.com/v1/items/{id}` in the output, the page, `run.json` and JUnit.

- `run.json` keeps the endpoint, the fault, the rule, the outcome and its step as the case's `fault`. In JUnit the `system-out` opens with them.
- The rule is in `fault.rules` in the case's folder, under a line that says what it answered with. A go run again from the page runs on it, as `--scenarios` does.

After the verdict a table has a row each go, with the picture of each broken one:

```
faults: 8 goes on 1 file, 4 broken
  list.flow  GET api.example.com/v1/items  500      handled at step 6: Couldn't load the list. Try again
  list.flow  GET api.example.com/v1/promo  500      CRASH at step 7, emulator-5554/list.flow_500_GET_api.example.com_v1_promo/screen.jpg
```

A go with a fault runs once: `--retries` is the clean go's. `--faults` sweeps on one device, and goes without `--parallel`, `--each-device`, `--scenarios`, `--record-network`, `--replay-network` and `--measure`.
