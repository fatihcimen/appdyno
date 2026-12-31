# Record a flow by hand: click through your app and keep it as a test

[Türkçe](record-a-flow.tr.md)

Use your app in the device's window, and appdyno writes each click as a step of a flow you can replay and run in CI.

You need the device open in [the Mac app](mac-app.md), or in a window by `appdyno mirror`. To have your agent record instead, see [Flows](flows.md).

## Record

1. Bring your app to the screen where the test begins, best its first.
2. Press ⌥⇧⌘R, or choose Record Flow in More Controls. The Flow Recording pane opens and lists each step as it is written.
3. Click, type and scroll on the device as a user would.
4. Add a check at the end. In the pane, set **A click will** to **Check It Is There**, then click the element that proves it worked. Set it back to **Tap** to go on.
5. Press ⌥⇧⌘R again. The flow is saved to the Desktop as `<device> <date>.flow`.

While you record, the pane shows what is under the pointer and the step a click there would write. An element with no id and no words is written by its place, marked `!coordinates`: give it an id in the app, and record that step again.

A flow is a text file. To take a step out, delete its line. [Flow files](../reference/flow-files.md) has every step.

## Replay it

**Replay** runs the flow from the app's start, with each step's outcome and time in its row. At a step that fails, **Details** says what the screen showed and what came nearest. **Replay From Step 5** goes on from there, on the screen as it is.

## Run it in CI

**Copy CI Command**, in the Export menu, copies the line for your pipeline:

```sh
npx -y appdyno test flows/login.flow --artifacts report
```

[Flows in CI](flows-ci.md) has the rest of the job. The same menu writes the flow as Maestro YAML.

## What becomes of each gesture

| in the window                                   | in the file                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| a click                                         | `tap id=submit`                                                                     |
| a double click                                  | `double_tap id=submit`                                                              |
| a hold, a right click                           | `long_press id=submit`                                                              |
| a drag, a wheel, two fingers                    | `swipe up`, or `scroll_to` where it brought what you clicked next into view         |
| typing, a paste                                 | `type "Ada"`, with `replace` if the field was empty and `submit` if Return ended it |
| typing into a password field                    | `type "${PASSWORD_INPUT}"`. The password reaches neither the file nor the disk      |
| typing where no field is seen                   | `type "${TYPED}"`, as it may be a password's                                        |
| a click under Asserts                           | `assert id=result check=text equals="Sent: Ada"`                                    |
| Home, Back, another button or key               | `press_key home`                                                                    |
| Launch and Quit in the Apps pane                | `launch`, `stop`                                                                    |
| Rotate Left, Rotate Right                       | `setting orientation landscape_left`                                                |
| a drag after a hold                             | `drag id=card to="540,1700"`, with the size of screen it holds for                  |
| a push, a link or a change in the Settings pane | `push alert title="Order 42"`, `open_link`, `setting`                               |

A swipe keeps its direction and not its length: a replay's goes 40 % of the screen.

A pinch, Quick Settings and removing an app have no step. The window says so at that moment and writes `unrecorded`, where a replay stops rather than go on without it.

## Name a step to measure it

Click a step in the list and type a name, such as `checkout.submit`. The file then holds `as=checkout.submit` on that line, and a measure keeps the step's time under that name even when the step moves. See [A journey, measured and gated](../reference/flow-runs.md#a-journey-measured-and-gated).

## Keep what your agent does

**Record Flow**, at the foot of AI Client's Steps in the Inspector's Flow tab, starts the same recording for what your agent does next. Its calls and your clicks are written in the order they came, and **Stop** saves the flow.

Start it before the agent begins: a run that is already over cannot be made into a flow.

## Copy one selector

**Select Element** (⇧⌘I) copies the selector of the next element you click, and touches nothing. Esc ends it.
