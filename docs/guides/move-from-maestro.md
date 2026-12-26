# Move from Maestro: import your YAML tests as flows

[Türkçe](move-from-maestro.tr.md)

Import a folder of Maestro tests, see which commands have no step here, and run the rest with appdyno.

The import needs no device, and it leaves your YAML as it is.

## Import a folder

1. Look first. This prints the flows it would make, and writes nothing:

   ```sh
   appdyno run-flow import .maestro
   ```

2. Write them into a folder of their own. To have each flow beside its YAML, name `.maestro` again:

   ```sh
   appdyno run-flow import .maestro --to flows
   ```

3. Run them on a device:

   ```sh
   appdyno test flows
   ```

A flow that is already there stops the import before it writes anything. `--overwrite` replaces it, with what you changed in it since.

One file works too, with the files it runs: `appdyno run-flow import .maestro/login.yaml`. Your agent does the same by `run_flow` with `import`, and a program by [`importMaestro`](../reference/library.md#tests-from-maestro).

In the Mac app, File › Open… takes a Maestro file with a device chosen. It writes the flow beside the file and shows its steps in Flow Recording. Opened again, it shows the flow as you have changed it since.

## Read what it says

```text
2 flows, 14 steps, written to …/flows
  login.flow: 11 steps
  parts/_sign-out.flow: 3 steps

commands: 11 the same, 1 nearly, 1 with no step

no step: an `unrecorded` line stands there, and a run fails at it until it is replaced or deleted
  tapOn: a flow has no point in percents. Instead: the id or text of what is there; or x= y= !coordinates, for one screen size
    login.yaml:19
```

| a command is    | in the flow                                                          | do this                               |
| --------------- | -------------------------------------------------------------------- | ------------------------------------- |
| the same        | its steps                                                            | nothing                               |
| nearly the same | its steps, under a comment that says how they differ                 | read the comment                      |
| with no step    | an `unrecorded` line, under a comment that says what to put in place | write the step yourself, or delete it |

A run fails at an `unrecorded` line. So no test passes with a part of it missing, and the steps before that line can be run today.

A file that cannot be read is named, the others are written, and the command exits 1.

## What each command becomes

| Maestro                                                               | flow                                                                               |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `launchApp`                                                           | `stop`, then `launch`; with `clearState: true`, `clear` and `launch`               |
| `launchApp` with `stopApp: false`                                     | `launch`                                                                           |
| `launchApp` with `arguments`                                          | `only ios launch arg=` and `only android launch arg=`, as each platform takes them |
| `stopApp`, `killApp`, `clearState`, `clearKeychain`                   | `stop`, `stop background`, `clear`, `setting keychain reset`                       |
| `tapOn`, `doubleTapOn`, `longPressOn`                                 | `tap`, `double_tap`, `long_press`                                                  |
| `index: 2` on a target                                                | `index=2 !ambiguous`                                                               |
| `enabled`, `checked`, `selected`, `focused` on a target               | an `assert` with `check=` before the step                                          |
| `assertVisible`, `assertNotVisible`                                   | `assert`, `assert` with `check=absent`                                             |
| `extendedWaitUntil`                                                   | `wait_for`, with `gone` for `notVisible`; 10 minutes at most                       |
| `inputText`, `eraseText`                                              | `type`, `press_key delete count=50`                                                |
| `pressKey`, `back`, `hideKeyboard`                                    | `press_key`, `press_key back`, `hide_keyboard`                                     |
| `scroll`, `swipe` with `direction`                                    | `swipe up`, `swipe` in that direction                                              |
| `scrollUntilVisible`                                                  | `scroll_to`, by the way the finger goes: `UP` there is `direction=down`            |
| `openLink`, `takeScreenshot`, `assertScreenshot`                      | `open_link`, `screenshot`, `visual`                                                |
| `setLocation`                                                         | `set_location`                                                                     |
| `setOrientation`, `setAirplaneMode`, `setDarkMode`, `addMedia`        | `setting`                                                                          |
| `copyTextFrom`, then `assertTrue` that `maestro.copiedText` is a text | `assert` with `check=text equals=`                                                 |
| `runFlow` with a file                                                 | `run` of its flow; with `env`, or for another app, its steps in that place         |
| `runFlow` with `when: platform`                                       | `only ios`, `only android`                                                         |
| `repeat` with `times`                                                 | its steps, written out as many times, up to 200 lines                              |
| `retry`                                                               | its steps once: `appdyno test --retries 1` runs a failed file again                |
| `waitForAnimationToEnd`                                               | a comment: each step waits for the screen to settle                                |
| `startRecording`, `stopRecording`                                     | a comment: `appdyno test --video always` keeps a video of each file                |

A text that is a pattern only at its ends, such as `"Total.*"`, becomes `text="Total"`: a flow's text matches a part of a label too. A question mark or brackets in plain words, such as `"Are you sure?"`, stay as they are. In a check that a text is gone, `"Error$"` and `"(Error)"` become `Error`, and `"colou?r"` has no step: a check for the marks themselves would pass while the text shows. With `optional: true` the step has to pass here, and a comment says so.

## What has no step

| Maestro                                                           | write instead                                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `runFlow` with `when: visible` or `notVisible`                    | `fresh clear`, so that the same screens come each time, and `alert allow` for a system prompt |
| `repeat` with `while`                                             | the steps as often as they are needed, or `scroll_to`                                         |
| `point: "50%,50%"`, `swipe` from point to point                   | the element's `id=` or `text=`; `swipe up id=list`                                            |
| `below`, `childOf` and the others that name an element by another | the element's own `id=` or `text=`, with `index=` where several have it                       |
| a pattern, `"Buy\|Get"` or `row_.*`                               | the words on the screen; two lines, `only ios` and `only android`, where they differ          |
| `runScript`, `evalScript`, `assertTrue` and other JavaScript      | [`prepare`](../reference/flow-files.md#preparing-data) for data, `assert` for a check         |
| `inputRandomEmail` and its like                                   | `param EMAIL` and `type "${EMAIL}"`, with `--param EMAIL=…`                                   |
| `permissions` that deny                                           | `alert deny` where the app asks                                                               |
| `travel`                                                          | `setting location route.gpx`                                                                  |
| `assertWithAI` and its like                                       | `assert` with the words to be seen, `audit` for accessibility                                 |

Under a condition the import keeps the steps it would have run as comments, `#   tap text="Allow"`. Take back the ones your test needs.

A flow has no conditions and no scripts [by design](../reference/flow-files.md#one-file-for-two-platforms): a test that takes another way each time can pass without testing anything.

## What differs in every flow

The import says these once, as they hold for every file:

- **Text.** `text=` takes the element whose label is the words, and where none is, one whose label holds them. Maestro takes the whole label alone.
- **Several matches.** A target that fits several elements is refused. Maestro takes the first. Name it further, or add `index=`.
- **Waiting.** A step waits 10 s for its element, where Maestro waits 17 s. A slow screen needs a `wait_for` with `timeoutMs=`.
- **Permissions.** A launch grants none, where Maestro grants them all. `alert allow` answers each prompt.

## Files, names and settings

- **Files.** The flows keep their folders. A file that only other files run begins with `_`, so `appdyno test` does not run it by itself. `config.yaml` decides which files are tests, as it does for Maestro.
- **Constants.** A value in `env` is written into the steps. `${NAME}` with no value becomes a `param`, given by `--param NAME=…`.
- **Defaults.** `${STORE || "test"}` is written as `test`. To give it at a run, declare `param STORE` and write `${STORE}` in its place.
- **Secrets.** A name such as `PASSWORD` or `API_TOKEN` becomes a `secret`, and its value stays out of the flow. The import says where it stands in your YAML: put it in an [env file](../reference/flow-files.md#values-and-secrets).
- **Before and after.** `onFlowStart` becomes the first steps, and `onFlowComplete` a [teardown](../reference/flow-files.md#setup-and-teardown).
- **Tags.** `tags` become `tag`, and a tag of two words is joined by `-`. The tags of `config.yaml` are the command's: `appdyno test --tag smoke`.

## Go back to YAML

`appdyno run-flow export flows/login.flow --to login.yaml` writes a flow as Maestro YAML. Imported again, it is the same flow: [Export](../reference/flow-files.md#export).
