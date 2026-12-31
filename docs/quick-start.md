# Quick start: your agent drives an iOS simulator in five minutes

[Türkçe](quick-start.tr.md)

Your coding agent taps through an app in an iOS simulator, five minutes from now.

You need a Mac with Node 22 or newer, Xcode, and an MCP client, which is the app you talk to your agent in.

For another device, start with [an Android emulator](guides/android-emulator.md), [an iPhone](guides/iphone.md) or [an Android phone](guides/android-phone.md).

## 1. Add appdyno to your client

```sh
npx -y appdyno install
```

It lists the clients it finds on this Mac and asks before it adds itself: press Return for all of them. Then quit the client and open it again: most read their list of servers only when they start.

## 2. Start a simulator

Open Xcode's Simulator app, wait for the home screen, and check that appdyno sees it:

```sh
npx -y appdyno devices
```

A running simulator has a line with its id, the word `booted` and its name.

## 3. Ask for something

In your client:

> Open Settings in the simulator, tap General, then About, and tell me the iOS version.

The first call takes the longest, as appdyno fetches its helper for the simulator: under 1 MB, once.

Your agent now calls appdyno's tools. Each tap answers with the screen it led to, so the agent sees what it did without asking again. This is a real answer, from Wikipedia on an Android emulator:

```text
tapped @ui1z "Skip"
foreground: org.wikipedia
30 elements: ref role "label" x,y flags; 12 folded in, by selector
@dhzr tappable "Home" 100,2232 selected
@bi2r tappable "Saved" 321,2232 clickable
@p9j6 tappable "Search" 541,2232 clickable
```

## 4. Try your own app

Install it in the simulator as you always do, then ask:

> Open com.example.app, go through checkout, and tell me what breaks.

With no app at hand, `npx -y appdyno demo` installs [the shop example](examples/shop/README.md): its checkout has a crash for the agent to find.

## If it does not work

```sh
npx -y appdyno doctor
```

It says what this Mac is missing and how to fix each thing. [Troubleshooting](guides/troubleshooting.md) goes by the message on your screen.

## Next

- [Record what the agent did](guides/flows.md) and replay it with no model.
- [Catch a failing request](guides/network.md), or answer it yourself.
- [Find out whether your app got slower](guides/performance.md).
