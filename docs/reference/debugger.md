# The debugger: why a running app crashed, hangs or shows a wrong value

[Türkçe](debugger.tr.md)

What `debug_app` tells of a running app, how it stops one at a line, and how it lets it go. Xcode's LLDB runs behind it: no Xcode window is needed.

An agent calls `debug_app`. On a command line it is `appdyno debug`.

## Where is it now

```sh
appdyno debug stacks --app com.example.app
```

```text
com.example.app: the main thread is in knownCost() StallScreen.swift:10, which called clock_gettime; it was there all of the 1 s looked at: it is held
main
#0 mach_absolute_time (libsystem_kernel.dylib)
   … 3 of libsystem_kernel.dylib, libsystem_c.dylib
#4 <deduplicated_symbol> (Foundation)
#5 knownCost() StallScreen.swift:10
#6 closure #3 in closure #1 in StallScreen.body.getter StallScreen.swift:30
   … 50 of SwiftUI, SwiftUICore, UIKitCore, Gestures, UIKit, UpdateCycle, CoreFoundation, GraphicsServices
```

The first line answers a hang: which of your lines the main thread is in, what that line called, and whether it stayed there. Every thread's stack follows, the main one first. Calls of the system are counted, not listed.

The app is not stopped for it on a simulator.

## Stop where it goes wrong

Put a breakpoint, then use the app as ever, by any tool or by hand. The call that meets the breakpoint answers with the stop:

```sh
appdyno debug break StallScreen.swift:9 --app com.example.app
appdyno tap-screen --selector '{"text":"Light"}'
```

```text
com.example.app is stopped at breakpoint StallScreen.swift:9
#0 knownCost() StallScreen.swift:9
#1 closure #3 in closure #1 in StallScreen.body.getter StallScreen.swift:30
   … 50 of SwiftUI, SwiftUICore, UIKitCore, Gestures, UIKit, UpdateCycle, CoreFoundation, GraphicsServices
in #0:
  ms: Double = 7
  end: Date = 2026-12-26 13:42:59 UTC
```

| a breakpoint                         | what stops the app                                                   |
| ------------------------------------ | -------------------------------------------------------------------- |
| `break Cart.swift:31`                | that line, by the file's name alone                                  |
| `break Cart.total`                   | a function, by its name                                              |
| `break throw`                        | a Swift error, an Objective-C or a C++ exception thrown in your code |
| `break Cart.swift:31 --hits 3`       | the third time it is met, and each after it                          |
| `break Cart.swift:31 --when 'n > 2'` | only where the condition holds                                       |

A crash needs no breakpoint: while a debugger is on the app, it stops at the line that crashed, before the app is gone.

## Look and step

| command                  | what it answers                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `variables --frame 2`    | the arguments and variables of a call in the stack, by its number                  |
| `evaluate 'items.count'` | an expression's value                                                              |
| `over`, `into`, `out`    | the next line, into the call, or out of the function: the new place and its values |
| `wait --seconds 30`      | the next stop, where something other than a command drives the app                 |
| `clear`                  | one breakpoint taken away by its words, or all of them                             |
| `continue`               | the app runs on, its breakpoints stay                                              |
| `detach`                 | the debugger goes, and the app runs on                                             |

`evaluate` and `--when` run code in your app, which can change or send what it holds. A simulator's app runs on this Mac, so there the code can also read and change this Mac's files as you can.

Nobody is asked first, and the answer says that the code runs as the app's own. `--locked` refuses both, and `--allow-data-loss virtual` refuses them on an iPhone. With `--ask` a person is asked, once for each debugger: `--allow-build` allows it ahead on a simulator, `--allow-data-loss all` on an iPhone. See [What goes ahead](approvals.md) and [Security in detail](security-details.md#the-debugger).

## While the app is stopped

A stopped app answers nothing. A tap or a read is refused at once with `APP_STOPPED`, which names the breakpoint and how to go on:

```text
APP_STOPPED: com.example.app is stopped at breakpoint StallScreen.swift:9: it answers nothing until it runs on
  debug_app continue lets it run on, detach ends the debugging; over, into, out, variables and evaluate look on from here
```

The app is never left stopped. It runs on, with no breakpoint in it, as soon as:

- you `continue` or `detach`
- the session ends, or the server is stopped or killed
- nobody has asked about the stop for 10 minutes
- on a command line, no command has used the debugger for 30 minutes

What ends the app lets it go first: `manage_app` `stop`, `install`, `uninstall` and `clear`. From a crash, `continue` lets the crash happen.

`run_steps` and a flow end where the app stopped, and leave it there for you to look at.

## What it works on

| device        | stacks                                                                        | breakpoints, values, steps |
| ------------- | ----------------------------------------------------------------------------- | -------------------------- |
| iOS simulator | yes, with the app running                                                     | yes                        |
| iPhone        | an app signed for development, stopped for seconds                            | the same app               |
| Android       | a debuggable app: Kotlin and Java, no native code (run on an emulator so far) | no. Use Android Studio     |

- Names and lines come from a debug build. For a release build on this Mac, its dSYM is enough. Where there are none, the answer says for which library.
- The first breakpoint takes 4 to 6 seconds, and up to 17 on a busy Mac, as LLDB reads the app's symbols. What follows takes under 3.
- Breakpoints stop an app that runs already, not its first lines as it launches.
- Where the active Xcode is older than the simulator's iOS, the debugger of an installed Xcode that is new enough is used.
- One debugger at a time: if Xcode or Android Studio holds the app, the answer says so.
