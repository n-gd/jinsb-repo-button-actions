#!/usr/bin/env python3
"""Builds PC Icons, an unsigned .ipa, on Linux with clang and lld, without Apple's SDK.   build.py <out.ipa>

The Batteries widget of iOS asks which type of device "Bluetooth product 76:N" is and draws the symbol of that type. An
installed app may declare such types. The numbers here are the ones in tweaks/PCBattery/tweak.js.
(The idea comes from AirBridge, github.com/ShazanZaidii/AirBridge, which does this on the Mac.)
"""
import pathlib, plistlib, subprocess, sys, tempfile, zipfile
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
ID = "com.ngd.pcicons"
ICONS = {64101: ("macbook", "MacBook"), 64102: ("laptopcomputer", "Laptop"), 64103: ("pc", "PC tower"), 64104: ("desktopcomputer", "Desktop")}
ABOUT = {"en": "Keep this app installed.\n\nIt does nothing by itself: it gives your PC its icon in the Batteries widget.",
         "fr": "Laisse cette app installée.\n\nElle ne fait rien toute seule : elle donne son icône à ton PC dans le widget Batteries."}
STUBS = {"/usr/lib/libSystem.B.dylib": "dyld_stub_binder", "/usr/lib/libobjc.A.dylib": "_objc_msgSend, _objc_msgSendSuper2, _objc_alloc, _objc_alloc_init, _objc_opt_new, _objc_autoreleasePoolPush, __objc_empty_cache",
         "/System/Library/Frameworks/Foundation.framework/Foundation": "", "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation": "___CFConstantStringClassReference",
         "/System/Library/Frameworks/UIKit.framework/UIKit": "_UIApplicationMain"}
CLASSES = {"/usr/lib/libobjc.A.dylib": "NSObject", "/System/Library/Frameworks/Foundation.framework/Foundation": "NSBundle",
           "/System/Library/Frameworks/UIKit.framework/UIKit": "UIColor, UIFont, UIView, UILabel, UIScreen, UIViewController, UIWindow, UIResponder"}


def info():
    types = [{"UTTypeIdentifier": f"{ID}.{symbol}", "UTTypeDescription": name, "UTTypeConformsTo": ["com.apple.accessory-device"],
              "UTTypeIcons": {"UTTypeSymbolName": symbol}, "UTTypeTagSpecification": {"public.bluetooth-vendor-product-id": [f"76:{number}"]}}
             for number, (symbol, name) in ICONS.items()]
    icon = {"CFBundlePrimaryIcon": {"CFBundleIconFiles": ["AppIcon60x60"]}}
    return {"CFBundleIdentifier": ID, "CFBundleName": "PC Icons", "CFBundleDisplayName": "PC Icons", "CFBundleExecutable": "PCIcons", "CFBundlePackageType": "APPL",
            "CFBundleInfoDictionaryVersion": "6.0", "CFBundleVersion": "1", "CFBundleShortVersionString": "1.0", "CFBundleSupportedPlatforms": ["iPhoneOS"], "CFBundleDevelopmentRegion": "en",
            "MinimumOSVersion": "17.0", "DTPlatformName": "iphoneos", "UIDeviceFamily": [1, 2], "LSRequiresIPhoneOS": True, "UIRequiredDeviceCapabilities": ["arm64"], "UILaunchScreen": {},
            "UISupportedInterfaceOrientations": ["UIInterfaceOrientationPortrait"], "CFBundleIcons": icon, "CFBundleIcons~ipad": icon, "UTExportedTypeDeclarations": types}


def binary(folder):
    libraries = []
    for number, (path, symbols) in enumerate(STUBS.items()):
        names = ", ".join(filter(None, [f"'{s.strip()}'" for s in symbols.split(",") if s.strip()]))
        classes = CLASSES.get(path, "")
        stub = folder / f"{number}.tbd"
        stub.write_text(f"--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '{path}'\nexports:\n  - targets: [ arm64-ios ]\n"
                        + (f"    symbols: [ {names} ]\n" if names else "") + (f"    objc-classes: [ {classes} ]\n" if classes else "") + "...\n")
        libraries.append(str(stub))
    run = lambda *command: subprocess.run(command, check=True)
    run("clang", "-target", "arm64-apple-ios17.0", "-Os", "-fno-objc-arc", "-c", str(HERE / "main.m"), "-o", str(folder / "main.o"))
    run("ld64.lld-18", "-arch", "arm64", "-platform_version", "ios", "17.0", "18.0", "-e", "_main", "-dead_strip", "-headerpad", "0x1000", "-o", str(folder / "PCIcons"), str(folder / "main.o"), *libraries)
    return (folder / "PCIcons").read_bytes()


def main(out):
    with tempfile.TemporaryDirectory() as temp:
        folder = pathlib.Path(temp)
        files = {"PCIcons": binary(folder), "Info.plist": plistlib.dumps(info(), fmt=plistlib.FMT_BINARY), "PkgInfo": b"APPL????"}
        for size, name in ((120, "AppIcon60x60@2x.png"), (180, "AppIcon60x60@3x.png")):
            Image.open(HERE.parent / "tweaks/PCBattery/icon.png").convert("RGB").resize((size, size), Image.LANCZOS).save(folder / name)
            files[name] = (folder / name).read_bytes()
    for language, text in ABOUT.items():
        files[f"{language}.lproj/Localizable.strings"] = plistlib.dumps({"about": text}, fmt=plistlib.FMT_BINARY)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as ipa:
        for name, data in files.items():
            entry = zipfile.ZipInfo(f"Payload/PCIcons.app/{name}", (2027, 1, 1, 0, 0, 0))
            entry.external_attr, entry.compress_type = (0o100755 if name == "PCIcons" else 0o100644) << 16, zipfile.ZIP_DEFLATED
            ipa.writestr(entry, data)


if __name__ == "__main__":
    main(sys.argv[1])
