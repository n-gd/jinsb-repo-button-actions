# Contributing

Ideas, fixes and test reports are all welcome, and so is your first pull request. If you get stuck, open a draft or DM me on [X](https://x.com/Jond_ie).

## Triggr Lite

The script is `tweaks/TriggrLite/tweak.js`. Settings are in the `package.json` next to it.

- **Action:** add an entry to `ACTIONS`, under the `// # Title` where it belongs. It shows up in every menu after a build.
- **Situation for rules:** add an entry to `WHEN`.
- **Settings:** jinsb shows them in one list and puts all notes at the end. Use `"kind": "section"` with a `help` text to start a group.
- **Trigger:** add the hook, a setting and an entry in `BUTTONS`. With nothing assigned, the press has to go to iOS as before.

jinsb scripts can call Objective-C methods, but not C functions, and they can't create blocks. The [jinsb repo](https://github.com/34306/jinsb) documents the API.

## The other tweaks

They work the same way: `tweak.js` is the script and `package.json` has the settings. In PullOver Pro, keep the drag code short. Every message to SpringBoard takes about a millisecond, and the test fails if one movement sends more than four.

## Two things that crash SpringBoard

Don't pass Core Graphics colors or paths (`CGColor`, `CGPath`) from a script. SpringBoard can free them before they are used.

Catch errors in a hook that handles your own gestures. If the script fails there, jinsb calls the original method, and that one doesn't know your gesture.

## Build and test

You need Python 3 and Node.

```
python3 build.py
node tests/TriggrLite.test.js
node tests/PullOverPro.test.js
node tests/FaceSkip.test.js
node tests/BounceIt.test.js
node tests/NoHomeBar.test.js
node tests/CleanLock.test.js
node tests/DottoPlus.test.js
node tests/FloatingDock.test.js
node tests/NoDockBackground.test.js
node tests/NoCameraSwipe.test.js
node tests/AppData.test.js
node tests/DittoLink.test.js
node tests/NoFavorite.test.js
```

The tests run the scripts against a fake SpringBoard, so they can't tell you if something works on a phone. To try it on yours, serve the build and add `http://<your computer>:8027` in jinsb under Sources:

```
python3 -m http.server 8027 --directory public
```

Close jinsb in the app switcher after each update, then open it and tap Inject.

## Pull requests

- One change per pull request.
- Name every private class and method you add, and the iOS build you found it in. I check them against 27.0.1 and 27.2.1.
- Say which iPhone and iOS version you tested on. If you couldn't test it, say that.
- Add a test for a new trigger or a fix.
- Leave the version numbers and the changelog alone. I change them when I release.

A merged change isn't live right away. I test it on a phone and publish it with the next version.

For a new tweak, open an issue before you write it.

By sending a pull request you agree to release your change under the GPL-3.0.
