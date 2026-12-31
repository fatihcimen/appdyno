# Flow files: every step, option and check of a .flow

[Türkçe](flow-files.tr.md)

Look up a line of a flow: what it does, what it takes, and what a recording writes for each call.

To record and run your first one, read [Flows](../guides/flows.md). The lines for requests and mocks are in [A flow's network](flow-network.md), and the command that runs a folder in [The appdyno test command](flow-runs.md).

## The shape of a file

A flow is a text file, one step per line. `#` starts a comment, to the end of its line. The first lines say what the file needs, and the steps follow:

```text
app dev.appdyno.fixture
tag smoke login
param NAME
secret PASSWORD_INPUT

stop
launch
tap role=button text="Form"
type "${NAME}" id=name_input replace
type "${PASSWORD_INPUT}" id=password_input
tap id=submit
assert id=result check=text equals="Sent: ${NAME}"
tap id=add_button index=1 !ambiguous
```

| first line                                                   | says                                                                                     |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `app com.example.app`                                        | the app the flow is for                                                                  |
| `tag smoke login`                                            | names to choose files by, with `--tag` and `--exclude-tag`                               |
| `param NAME`                                                 | a value the run gives                                                                    |
| `secret PASSWORD`                                            | a value the run gives and hides                                                          |
| `setup shared/sign-in.flow`, `teardown shared/sign-out.flow` | a file to run before the steps, and one after: [Setup and teardown](#setup-and-teardown) |
| `fresh stop`                                                 | how the app starts each attempt: [A fresh start](#a-fresh-start)                         |

All lines are checked before the first step acts. A bad line or a missing value stops the run by name.

## Naming an element

A step names its target by `id=`, `role=` and `text=`, any of them or several together. `index=`, from 0, picks one of several matches and never stands alone. Text matches [as it does in the tools](answers.md#how-text-matches). `id=` also finds a view with no words, such as a layout, which a read of the screen leaves out.

`tap`, `long_press`, `double_tap`, `type`, `swipe` and `drag` also take a point: `x= y=` with `screen=` and `!coordinates`. A recording writes that where nothing names the place. A `ref=` is refused, as a ref holds for one session only.

## Steps that act

| step                                                                        | does                                                                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `launch [app] [language=] [arg=] [env=NAME=value] [probe]`                  | opens the app; `arg=` and `env=` can be given again                                            |
| `stop [app] [background]`                                                   | stops it; `background` ends it as the system ends an app in the background                     |
| `clear [app]`                                                               | deletes the app's data, as [`fresh clear`](#a-fresh-start) does before the steps               |
| `tap`, `long_press [durationMs=]`, `double_tap`                             | touches the target                                                                             |
| `type "text" [target] [replace] [submit]`                                   | types; `replace` clears the field first                                                        |
| `press_key back [count=]`                                                   | presses a key                                                                                  |
| `hide_keyboard`                                                             | closes the keyboard                                                                            |
| `swipe up [target] [distance=] [durationMs=] [exact]`                       | swipes                                                                                         |
| `scroll_to <selector> [direction=] [maxSwipes=]`                            | swipes until the element is there                                                              |
| `drag <target> to="id=bin"`                                                 | drags to an element, or to a point: `to="120,640" !coordinates`; also `holdMs=`, `durationMs=` |
| `open_link "url"`, `open_link settings=`                                    | opens a link, or a settings page                                                               |
| `alert allow`                                                               | answers a system prompt; passes when none is up                                                |
| `web_click "#pay" [page=]`                                                  | clicks in a web view, by CSS                                                                   |
| `push alert title="Hi" [body=] [image=] [data=key=value] [payload=] [app=]` | sends the app a push                                                                           |

## Steps that look and wait

| step                                                               | passes when                                                                                |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `assert <selector> [check=] [equals=] [expect=false] [timeoutMs=]` | the element is as `check=` says                                                            |
| `wait_for <selector> [gone] [timeoutMs=]`                          | the element came, or went                                                                  |
| `wait 5000`                                                        | that many ms have passed, 1 to 15000; prefer `wait_for`                                    |
| `clipboard equals="text"`, `clipboard contains="text"`             | the clipboard holds it; `clipboard "text"` puts it there                                   |
| `notification contains="Order shipped"`                            | the app shows a notification with these words, on Android                                  |
| `audit`                                                            | the screen has no more accessibility findings than allowed: [below](#accessibility-audits) |
| `visual home`                                                      | the screen looks as its baseline: [below](#pictures)                                       |
| `screenshot home`                                                  | always; it saves the picture                                                               |
| `request "/v1/profile"`                                            | the app made that request: [A flow's network](flow-network.md#checking-requests)           |

`check=` is `exists` unless given. The others are `absent`, `text`, `enabled`, `checked`, `selected`, `focused`, `moves` and `count`.

A step that waits has 10 s unless `timeoutMs=` says otherwise: up to 600000, which is 10 minutes, for `wait_for` and `assert`. A count and `check=moves` have 15000 at most.

### Counting

```text
assert id=row_name check=count equals=3
assert role=button text="Add" check=count min=1 max=20
```

`check=count` counts the elements the selector names on the screen. Rows a lazy list has not drawn are not there to count. An `index=` is refused.

### The clipboard and notifications

A failed `clipboard` check says what the clipboard held, a secret hidden. A real iPhone's clipboard cannot be read, so the check fails there. `clipboard "text"` refuses a secret.

`notification` reads the app's own notifications [as `read_logs` does](logs.md#notifications). A dismissed one does not count, and the failure names what the app shows.

## Steps that change the device

| step                                                                                                       | does                                                                                                         |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `setting dark_mode on [app=]`                                                                              | any setting of [`set_device`](device-settings.md#every-setting), by its name and value                       |
| `setting text_size accessibility-large`, `setting locale tr-TR app=org.example`, `setting biometric match` | the same: text size, one app's language, a face or finger                                                    |
| `setting orientation landscape_left`                                                                       | turns the screen                                                                                             |
| `setting sms "Your code is 1234" title=5551234`                                                            | a text message, on an emulator                                                                               |
| `setting shake`, `setting memory_warning`                                                                  | need no value; on Android `memory_warning` takes a trim level                                                |
| `set_location 41.0 29.0`                                                                                   | a fixed place                                                                                                |
| `setting location route.gpx`                                                                               | plays [a GPX route](device-settings.md#a-route-the-screen-reader-and-colour-filters), a file beside the flow |
| `setting media photo.jpg`                                                                                  | adds a picture or a video to the gallery                                                                     |
| `setting restore`                                                                                          | puts back every one changed                                                                                  |

`appdyno test` puts back what a file changed once it has run, after each retry too. What was changed before the run stays. Media is taken out again on Android; a simulator's Photos has no delete, so it stays there.

What cannot be put back fails the run, though the file's steps passed. The line reads `CLEANUP FAILED a.flow: put back failed: dark_mode (was off): …`. The files after it on that device then do not run, as each would start from what it left.

`run_flow` `run` and the library's `replay` put back no setting: the session's end does. They take out their `mock` rules, and a run that cannot is no pass: `run_flow run` refuses with `CHECK_FAILED`, and `replay` answers `passed: false` with `cleanup`.

## Other lines

| line                                             | does                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `run shared/login.flow`                          | runs that file's steps in its place: [One flow running another](#one-flow-running-another)              |
| `only ios <step>`, `only android <step>`         | a step for one platform: [One file for two platforms](#one-file-for-two-platforms)                      |
| `prepare seed-user [gives=NAME]`                 | runs a command of the project's: [Preparing data](#preparing-data)                                      |
| `mock …`, `network strict`, `network throttle …` | the app's requests: [A flow's network](flow-network.md)                                                 |
| `unrecorded "…"`                                 | stops the run: a recording writes it for a call that has no step, an import for a command that has none |

A step can carry a name, `tap id=pay as=checkout.submit`, by which a measure keeps its history: [A journey, measured and gated](flow-runs.md#a-journey-measured-and-gated).

### Marks

A recording marks a step that you should look at:

| mark           | why                                                                                  |
| -------------- | ------------------------------------------------------------------------------------ |
| `!ambiguous`   | several elements matched, so it is told apart by `index=`                            |
| `!coordinates` | no element was under the touch; it holds for one screen size, and another refuses it |
| `!running`     | `launch !running` goes on from the screen the app is on                              |
| `!review`      | the number is what the screen held, not what it should hold: set it                  |

## Accessibility audits

```text
audit
audit types="contrast,hitRegion" max=2
audit each settings=text,dark,rtl,long max=3
```

`audit` fails when more findings pass `gate=` than `max=` allows, 0 unless given. It also fails when the audit was cut short. The failure lists the first findings by id, criteria and value.

| option         | meaning                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `gate=all`     | counts every finding, also those for a person and the platform's own guidance; the default         |
| `gate=likely`  | counts failed WCAG findings that are certain or likely                                             |
| `gate=certain` | counts the certain ones alone                                                                      |
| `types=`       | which kinds, by commas                                                                             |
| `standard=`    | the WCAG standard to count against, as `check_screen` takes it                                     |
| `baseline=`    | a file of accepted findings; only new ones then count                                              |
| `settings=`    | checks the screen again under each: `text`, `dark`, `contrast`, `bold`, `landscape`, `rtl`, `long` |
| `each`         | audits every new screen from this line to the end, with this line's options                        |

**With a baseline.** A step that names none takes the project's `.appdyno/a11y-baseline.json` where there is one. Its line ends with what the file said: `against .appdyno/a11y-baseline.json: new 0; known 5; waived 2`. `--update-baselines` writes the file in place of comparing. A finding known at the default is new under a setting until the file holds it there too. [Accessibility baseline](../guides/accessibility-baseline.md) says how a team keeps the file.

**`rtl` and `long`.** After the flow passed, it runs again with the app in a pseudo-language: right to left (`ar-XB`), or every text twice as long (`en-XA`). What they find is for a person and fails no step, and meets no baseline.

- A flow with no launch line or with a `prepare` step is not run again, nor a measured one. Its `visual` and `screenshot` steps are passed over.
- A step that finds its element by words may find none, as the words change. That run then ends, and the `accessibility:` line says why.
- The app's language is put back on Android. On iOS the app stays in the pseudo-language until it is started again.

A run's answer ends with an `accessibility:` line that counts what its audits found and on how many screens. It is not a conformance result.

A flow recorded with 1.5.1 needs `gate=certain` to keep its `max=`, as that version counted only the certain ones.

## Pictures

`screenshot home` saves `home.png`: with `appdyno test` in `<artifacts>/<device>/<file>/`, with `run_flow run` in `./appdyno-screenshots/`.

`visual home` compares the screen with `baselines/home.png` in the flow's folder and fails where it differs. The failure names a picture with the difference in red.

| option       | meaning                                                                              |
| ------------ | ------------------------------------------------------------------------------------ |
| `tolerance=` | the percent of pixels that may differ, `0.1` unless given                            |
| `mask=`      | leaves a part out: `x,y,w,h`, or a selector as `mask="id=clock"`; can be given again |

- Both wait until the screen has looked the same for 500 ms, at most 5 s. The status bar is always left out.
- `--update-baselines` saves each baseline in place of comparing. It refuses a flow in which a step marked `!ambiguous` acts before a `visual`, as that step may reach another element on that run.
- A flow whose baseline is missing is refused before its first step.
- A baseline holds for one screen size, and a device of another size fails the step. With several `--device`s, `--update-baselines` keeps the last one's.

## Values and secrets

`${NAME}` in a step is a value the run gives. `$${` is a plain `${`. A name is capitals, digits and `_`. A value comes from the first of these that has it:

1. `--param NAME=value`, or `params` in the tool;
2. `--env-file ci.env`, or `envFile`: lines of `NAME=value`. Keep that file out of the repository;
3. the environment variable of that name, on the command line and in the library. A server takes nothing from its environment.

A `secret` is hidden from the answers, the report and the saved tree. A screenshot shows what the screen shows, so a secret typed into a plain field can be seen in it.

A recording never writes a secret's value. Text typed into a password field, and text listed in `APPDYNO_SECRETS`, become a `secret` by name: the field's id in capitals, `PASSWORD` for a field with none, or `SECRET_1` for the first of `APPDYNO_SECRETS`. The same text anywhere else becomes that name too.

To make any other value a parameter, name it when you record or save: `--param NAME=Grace`, or `params` on `run_flow` `record`, `stop` or `save`. Every step that typed or read it then holds `${NAME}`.

## What a recording writes

Each action that succeeded is one step. Its target is written by the first of these that finds it alone on that screen: its id, its role and text, its text. A control and the words inside it count as one. A role is kept when both platforms name it alike, and Android's own ids (`android:id/button1`) are not kept.

| call                                                                                      | step                                                                                                  |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `launch_app` that started the app                                                         | `stop`, then `launch` with its language, arguments and `probe`                                        |
| `launch_app` of a running app                                                             | `launch !running`                                                                                     |
| `manage_app` `stop` with `background`                                                     | `stop background`                                                                                     |
| `manage_app` `clear`                                                                      | `clear`                                                                                               |
| `swipe_screen` with `until`, with `to`                                                    | `scroll_to`, `drag`                                                                                   |
| `set_device` with a value                                                                 | `setting`, or `clipboard` for the clipboard                                                           |
| `transfer_files` `media`                                                                  | `setting media`                                                                                       |
| `check_screen` `accessibility`                                                            | `audit gate=all max=`, with the count it found, marked `!review`; with a baseline, the new ones alone |
| `check_screen` `visual`                                                                   | `visual`: run the flow once with `--update-baselines`                                                 |
| `take_screenshot` to a file                                                               | `screenshot`                                                                                          |
| `send_push` that sent something                                                           | `push`                                                                                                |
| `inspect_app` `web_click`                                                                 | `web_click`                                                                                           |
| `capture_network` `mock`, `strict`, `throttle`, `check`                                   | `mock`, `network strict`, `network throttle`, `request`                                               |
| `measure_performance`                                                                     | the plain steps it did on the screen                                                                  |
| a pinch, a free path, a script, any other `capture_network` action that changes something | `unrecorded "…"`, where a replay stops                                                                |

The answer to a call that has no step says so at once, in a line that begins `not recorded:`.

`run_flow` `stop` and `save` list each step to look at. They also say when the app ends on another screen than the recording began on (`look at the end: …`): an app that opens on its last screen then needs [`fresh clear`](#a-fresh-start).

`stop` with `file` saves the flow, and `save` writes the last recording again. The file goes inside the folder the server runs in, its state folder's folders for what tools make, or a folder `--allow-write` names. A file that is there is refused unless `overwrite`.

## How a replay runs

A replay runs each step through the operation an agent calls:

- After a step it waits until the screen has held still for 200 ms, at most 3 s.
- A target gets 10 s to come, and must hold its place for 300 ms before it is touched.
- Several matches are refused. There is no second try and no near match, as either would be a guess.
- A step during which the app died fails with the crash's reason.
- A failure gives the file and line, the step's number, the nearest candidates and the screen.

Each step's time is in the answer and the report: the device's own time for a tap or a key, all of the step for `launch`, `open_link` and `scroll_to`.

A system prompt comes once, so an `alert` step that finds none passes. An app's own welcome page is a screen like any other: a tap on it fails a run where it did not come. [`fresh clear`](#a-fresh-start) makes it come each time.

## One file for two platforms

```text
launch
only ios tap text="Allow Once"
only android
  press_key back
  tap text="While using the app"
end
only android run shared/android-intro.flow
```

`only ios` or `only android` before a step keeps it to that platform. Alone on a line it opens a block that `end` closes. Before a `run` it keeps every step of that file.

On the other platform the step is skipped, keeps its number, and reads `skipped, ios only`. It needs no value and no baseline there. A flow with no step left for the device's platform fails, as nothing ran.

There is no other condition, no optional step, no repeat and no retry inside a flow: each would let a run pass by a path nobody wrote.

## One flow running another

`run shared/login.flow` puts that file's steps in its place. The path is taken from the file that names it.

- The files are read before the first step acts. A missing file, a bad line and a loop are refused.
- All files take their values from one place. A name that is secret in one is secret in all, and you cannot pass a value to one `run`.
- A file for another app is refused.
- A failure names the file and line it is on. Steps are counted as they run.
- A tag belongs to the file it is in.

## Setup and teardown

A flow can name a file to run before its steps and one after, among its first lines:

```text
app dev.appdyno.fixture
setup shared/sign-in.flow
teardown shared/sign-out.flow

tap id=open_basket
```

For every flow in a folder, and in the folders under it, put `_setup.flow` and `_teardown.flow` there. Folders count from the flow's own up to the project's root: the nearest folder above that holds `.appdyno` or `.git`. Setups run outermost first, then the file's own. Teardowns run the other way round.

- The teardown runs after a failed step and a failed setup too, and all its steps run.
- A failed setup fails the flow, and none of its own steps run: `setup step 1 failed`.
- A failed teardown leaves the flow's own result as it was and fails the run: `TEARDOWN FAILED login.flow`, with a case of its own in JUnit.
- The failure's picture and tree are taken before the teardown changes the screen.
- Only the file a run starts from has a setup and a teardown, not one that `run` brings in.
- A file whose name starts with `_` is not run as a test when its folder is given.
- A cancelled run stops where it is and runs no teardown.

`--no-setup` runs the file's own steps alone, on the app as it stands: no setup, teardown, `fresh` or `cleanup`. Use it to debug. A name that a `prepare` in the setup gives then needs `--param`.

## A fresh start

`fresh` among the first lines says what happens to the app before each attempt, before its setup:

| line          | the app                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| `fresh keep`  | stays as it is; the default                                                                             |
| `fresh stop`  | is stopped, so its `launch` starts it from its first screen; choose this one                            |
| `fresh clear` | loses its data, as with `manage_app` `clear`; on Android its permissions too, so its prompts come again |

To say it for every flow, put `{"fresh": "stop"}` in the project's `.appdyno/test.json`. The app is the flow's `app`, else the selected one; with neither the flow is refused.

`appdyno test` says before its first file what it will stop or clear. A tool call says in its answer that it cleared. A `fresh` that cannot be done fails the file, with no retry. One in a file that `run` brings in, or in a setup, counts for nothing.

## Preparing data

`prepare seed-user gives=USER_EMAIL` runs a command of your project before the steps after it, for example to make a user on a server. The flow holds only the name. The command is in `.appdyno/test.json` at the project's root:

```json
{
  "prepare": {
    "seed-user": ["node", "scripts/seed-user.mjs"],
    "signed-in": "flows/shared/sign-in.flow"
  },
  "cleanup": ["node", "scripts/drop-user.mjs"]
}
```

A list is a command and its arguments, run with no shell in the project's root. A path is a flow, run in the step's place. The command finds these in its environment: `APPDYNO_DEVICE`, `APPDYNO_PLATFORM`, `APPDYNO_APP`, `APPDYNO_FLOW` and `APPDYNO_ATTEMPT` (1, then 2 at the first retry).

For each `gives=` name the command prints a line, `USER_EMAIL=ada@example.com`, and later steps take it as `${USER_EMAIL}`. A value given by `--param` wins over it. A command that exits with an error, takes longer than 120 s or prints no value for a name fails the step.

`cleanup` runs after each attempt at each file, once the device is put back. It has the same environment, the values the attempt's `prepare` steps printed, and `APPDYNO_OUTCOME`, `passed` or `failed`. One that fails leaves the file's own result and fails the run: `CLEANUP FAILED login.flow`. `run_flow` `run` and `--no-setup` run none.

**Who may start a command.** It is your project's own code, running on this Mac. `appdyno test` runs it and says so first: `prepare seed-user runs the project's own command: node scripts/seed-user.mjs (in /path/to/project)`. `run_flow` with `run` runs it too, and says so in its answer. A server started with `--ask` asks a person each time, unless `--allow-build` is given too. `--locked` refuses it.

## Export

`run_flow` `export` writes a flow as Maestro YAML. It refuses a flow with a step that format has no form for, and names each one. `to`, or `--to` on the command line, writes a `.yaml` file as well, where [a recording may be saved](#what-a-recording-writes).

These have no form there:

- `alert`, `visual`, `setting`, `drag`, `push`, `web_click`, `clipboard`, `audit`, `prepare`, `mock`, `network` and `request`;
- a count, a step for one platform, `replace`, coordinates, and a role with no id or text;
- `launch language=` and `stop background`;
- a setup or a teardown.

A `screenshot` becomes `takeScreenshot`, and `fresh` becomes `stopApp` or `clearState`. A role beside a text is left out, and a comment in the YAML says so. A text there matches a whole label, where a flow's also takes a part of one. The steps of a file that `run` brings in are written in its place.

What the commands do not say of a step stands above them as the step's own line, in a comment: `# flow: type "hi" id=name`. Maestro passes over it, and an import reads it, so a flow exported and imported again is the same flow. Where the commands under such a line were changed since, the import goes by the commands.

A flow that holds a listed secret as it is, such as `type "the-password"`, is not exported. Write it as `${SECRET_1}`, with `secret SECRET_1` among the first lines: the YAML keeps `${SECRET_1}`, which Maestro fills from `-e SECRET_1=…`.

## Import

`run_flow` `import` makes flows of a Maestro `.yaml` file and the files it runs, or of a folder of them. With no `to` it shows them and writes nothing. `to`, or `--to` on the command line, names the folder to write in, and `overwrite` replaces what is there. [Move from Maestro](../guides/move-from-maestro.md) lists what each command becomes.

- A command that has no step becomes an `unrecorded` line, where a run fails. The comment above it gives the file, the line and what to write instead.
- The answer names each difference once, with every place it is at. A folder in which a file could not be read exits 1, once the others are written.
- A file is read only where a tool may read, and it may hold 2 MB. A flow that would hold a listed secret as it is refuses the whole import.
