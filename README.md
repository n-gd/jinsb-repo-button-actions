# Tweaks for jinsb

> An unofficial copy of [Jond-ie/jinsb-repo](https://github.com/Jond-ie/jinsb-repo) with changes to Triggr Lite: Previous Track, more triggers, Camera Control, AirPods actions, shortcuts, photos and videos, rules, combos and scripts made from blocks. They are not tested on a phone yet. Everything else is Jond_ie's work, and "I" below is Jond_ie. Please report problems with this copy here, not there.

Script tweaks for [jinsb](https://github.com/34306/jinsb) by 34306, which runs tweaks in SpringBoard on iOS 27.0 to 27.2.1.

Everything here is open source, and [pull requests are welcome](#contributing).

## Install

In jinsb, open Sources and add:

```
https://raw.githubusercontent.com/n-gd/jinsb-repo-button-actions/source
```

After updating a tweak, close jinsb in the app switcher, open it and tap Inject. Until then the old version keeps running.

## Triggr Lite

A smaller version of [Triggr](https://jond-ie.github.io/repo/triggr/), rewritten for jinsb. It runs an action when you press a button.

| Trigger | Presses |
|---|---|
| Action button | once, twice, three times, hold |
| Camera Control | once, twice, three times, hold |
| Lock button | once, twice, three times, hold |
| Lock + volume | Up, Down |
| Lock + Action button | both together |
| Volume buttons | Up, Down, twice, hold, Up then Down, Down then Up, both together |

Actions:

- Home Screen, App Switcher, Control Center, Notification Center, Spotlight, Siri, Reachability
- Apple Pay, Camera Control, Camera, Screenshot, Lock, Power Off Slider, Flashlight, Silent Mode, Rotation Lock
- Wi-Fi, Bluetooth, Airplane Mode, Do Not Disturb, Vibration, Low Power Mode, Dark Mode, Keep Screen Awake
- Volume, brightness, media controls, skip 15 seconds, shuffle, repeat, AirPlay, answer or end a call
- AirPods noise control: Noise Cancellation, Transparency, Adaptive, Off, toggle, next mode
- Take a photo or record a video at once in the Camera app, with the 0.5x camera if iOS offers it
- Run a shortcut by its name, without opening the Shortcuts app
- Send what is copied to your PC, with DittoLink
- Open an app or URL, go to the last app, quit the current app, close background apps

A button with nothing assigned goes to iOS. So do Emergency SOS, the volume buttons in Camera or while a call rings, and the lock button while Apple Pay waits for a double press.

**Rules** give a button another action in an app or a situation: on the Home Screen or Lock Screen, while music plays or not, in a call, with AirPods, while charging, or at night. The first rule that fits wins. "iOS Default" gives the button back to iOS. Rules also have one more press: once, then hold.

**Combos** run up to three actions with one press. Apps can be given by their name, and a light vibration tells you that a press was recognized.

**Time between presses** and **Time to hold** set how presses are told apart. A press waits for another one only if two or three presses have an action too.

**Script** does what you build from blocks, like in Scratch: conditions, loops, waits, a different action at each press, or something when an app opens or closes. Make it in the block editor (`site/blocks.html`, one file that works in any browser), copy its code and paste it into the setting. Rules come before scripts, and scripts before the other settings. If there is a mistake in the code, the log says which, and the buttons do what they are set to.

The Camera Control action clicks the button for you. It only works if the iPhone has Camera Control or iOS has been set to think so through MobileGestalt.

Previous Track goes to the previous song, also when the current one has played for a while. The AirPods actions need AirPods or Beats with noise control as the sound output.

There is no Cellular Data or Auto-Brightness toggle, because jinsb scripts can't call C functions.

I tested it on an iPhone 17e with iOS 27.0.1. I haven't tested the Camera Control, AirPods, Run Shortcut, Take Photo and Record Video actions, rules, combos, scripts, or the triggers for the Lock and Action buttons together, Camera Control, three Action button presses, a volume button twice and both volume buttons yet.

## Vibration Tile

A Control Center button for the Vibration setting under Accessibility, Touch. Scripts can't add a button of their own, so it takes over one that iOS has: Dark Mode, Rotation Lock or Silent Mode. Changing the setting works on an iPhone with iOS 27, the button itself is not tested yet. This tweak is by n-gd.

## DittoLink

Sends each text, link or phone number you copy on the iPhone to [Ditto](https://github.com/sabrogden/Ditto), the clipboard manager for Windows. Images and files are optional. With the action Send to PC in Triggr Lite, a button sends what is copied when you want, files up to 50 MB included. The PC runs the small server in [server/ditto](server/ditto). Its guide, in French, also has shortcuts for the way back, from the PC to the iPhone. Enter the address and the token that the server shows in the tweak's settings.

Everything you copy goes to the PC over your network without encryption, except what a password manager marks as concealed. iOS asks to allow the paste at each copy, so the tweak answers for its own reads. You can turn that off. Sending text works on an iPhone with iOS 27, the answer to iOS's question, files and Send to PC aren't tested yet. This tweak is by n-gd.

## PullOver Pro

Pull an app over the one you are using, from a handle at the edge of the screen. It is [PullOver Pro](https://github.com/Jond-ie/pulloverpro) by c1d3r (Will Smillie), rewritten as a script for jinsb.

- **Tap or pull the handle** to bring the app in. Tap it again or push the app back to close it.
- **Hold the handle** for QuickSwitch, with your recent apps or favorites. Slide to an app and let go to pull it over, or drop it in the middle of the screen to open it full screen.
- **Drag the handle up or down** to move it.

It closes when you lock the phone, go home, or open Control Center or Notification Center. An app that is already on screen can't be pulled over. It doesn't work on iPhone Duo.

I tested it on an iPhone 17e with iOS 27.0.1.

## FaceSkip

Face ID opens the phone without a swipe. You can also make the unlock animation up to three times as fast.

The Lock Screen stays when you have notifications, when media plays, and in StandBy. The first two are optional, and it can also stay while the flashlight is on.

I tested it on an iPhone 17e with iOS 27.0.1.

## Bounce It!

Apps bounce as they open and close. The original is by [Jake James](https://github.com/jakeajames), and this version is written from scratch. The app switcher keeps its own animations. You can set the damping, and a lower value bounces more.

If you close jinsb, the bounce stays until the next respring. I tested it on an iPhone 17e with iOS 27.0.1.

## No Home Bar

Hides the home indicator in apps and on the Lock Screen. Swiping up still works.

If you close jinsb, bars that are already hidden can stay hidden until the next respring. I tested it on an iPhone 17e with iOS 27.0.1.

## CleanLock

Hides the flashlight and camera buttons on the Lock Screen. I tested it on an iPhone 17e with iOS 27.0.1.

## dotto+

Shows a dot instead of the number on app and folder badges. The dot takes its color from the app's icon, or you can pick one. You can also set the size.

The original is by ConorTheDev and Mirac, and this version is written from scratch. I tested it on an iPhone 17e with iOS 27.0.1.

## Floating Dock

The Home Screen dock, laid out like the one on an iPad. It holds up to six apps, then a divider, your recent apps and the App Library. You can choose how many recent apps it shows, or turn off the divider and the App Library.

While you move icons, only your own dock apps are there. It stays on the Home Screen and doesn't show up in apps. The idea is from FloatingDockXVI by nahtedetihw, and this version is written from scratch. I tested it on an iPhone 17e with iOS 27.0.1.

## No Dock Background

Removes the glass behind the dock. The icons stay where they are, and it works together with Floating Dock. I tested it on an iPhone 17e with iOS 27.0.1.

## No Camera Swipe

Swiping on the Lock Screen no longer opens the camera. The camera button still works. I tested it on an iPhone 17e with iOS 27.0.1.

## AppData

Hold an app icon and pick AppData, or swipe up on the icon. You can turn off either one.

- **More Info** shows the version, build, size, URL schemes and background modes, and the paths of the app, data and app group folders. You can copy them.
- **Edit Badge** sets the number on the icon until the app changes it again.
- **Clear Caches** deletes the app's caches and temporary files. It asks first, and documents and logins stay. Close the app before you use it.
- **App Settings, iPhone Storage and App Store Page** take you straight there.

It can't offload or reset an app. The idea is from [AppData](https://github.com/FouadRaheb/AppData) by Fouad Raheb, and this version is written from scratch. I tested it on an iPhone 17e with iOS 27.0.1.

## Contributing

I want other people to work on these too, Triggr Lite most of all. Add an action or a trigger, fix something, or tell me what's missing. You don't need to know Theos. Each tweak is one JavaScript file, and [CONTRIBUTING.md](CONTRIBUTING.md) shows where things go and how to run it on your phone.

You can also help by testing. I haven't checked Triggr Lite's Camera Control action or iOS 27.2.1 yet. [Open an issue](https://github.com/Jond-ie/jinsb-repo/issues/new/choose) with what worked and what didn't. I review and test every pull request before it goes out, and I credit you in the changelog.

## Bugs

[Open an issue](https://github.com/Jond-ie/jinsb-repo/issues/new/choose) for any tweak on this page, with the lines from jinsb's Log tab that name it. If SpringBoard crashes, all tweaks are gone until you tap Inject again.

Problems with jinsb itself go to [34306/jinsb](https://github.com/34306/jinsb/issues). For questions, DM me on [X](https://x.com/Jond_ie). There is also a [Discord](https://discord.gg/PGwp7q2xW2) you can request to join, but I answer on X.

For jailbroken iPhones, the full versions are in [my Sileo repo](https://jond-ie.github.io/repo/).

## License

[GPL-3.0](LICENSE). PullOver Pro is copyright c1d3r (Will Smillie), with changes by Jond_ie.

## No Favorite Button

Removes the star from the player on the Lock Screen and in Control Center, for Apple Music or for every app. The button inside the Music app stays, as scripts only reach SpringBoard. Not tested on a phone yet. This tweak is by n-gd.
