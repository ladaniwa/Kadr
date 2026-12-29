# FAQ

## Local videos

**Can I watch without a network?** Open Library → On Device and import a permitted MP4/MOV through Files. A cloud provider may need a connection for the initial download. Playback of the app’s local copy and restoring its position do not need mobile consent. Deleting the copy leaves the original in Files; clearing app data removes local copies.

**Why are audio tracks identified only by language or number?** Lens shows a specific local title only when the metadata is supported and AVFoundation confirms the track identity. In the current release the mapping can be unavailable even if another player displays the titles. Select the desired track manually; optional numeric diagnostics in the local Lens popup can help identify the limitation.

## Sign-in and playback

**Why does the website ask me to sign in again?** Check the address and choose a standard session. Temporary sessions are isolated. Closing the page or handing off to the player can discard per-tab state. Sites set their own cookie expiry. Bitwarden AutoFill can help enter a password but cannot extend a session. Avoid clearing app data when diagnosing sign-in.

**How do I compare sign-in after a cold launch?** Keep the same installation, signing identity, mirror and account. Turn Temporary session off for that source. With the website open, go to **Settings → Sources and privacy → Check site data**. Compare the two presence indicators while signed in and after closing the app completely and reopening the same address. A grouped or missing record can be inconclusive. Safari has a separate store. A site can revoke a session even when both indicators are present.

If you trust the site, you can repeat once with the ad filter off and restore your original setting immediately afterward. Change only one setting at a time. Never send passwords, cookies, full URLs or private screenshots. To use Bitwarden, select it as the AutoFill provider in iOS and enable iOS password hints in the source editor. Tap the login field and confirm using the system prompt. Hints cannot keep you signed in.

**Where are speed and quality?** In the iOS player, tap the speed and choose a value. Quality sets a ceiling. Check Diagnostics for the actual resolution, which can be lower.

- **What should I download?** Choose the IPA under Assets. The ZIP contains source code. [Installation](INSTALLATION.md)
- **Why does playback stall?** If the connection stays too slow, lower the quality when the source supports it. [Network](NETWORK.md)
- **Do I need a Kadr account?** Preferences and the library stay on your device. Websites may ask for their own accounts. [Privacy](PRIVACY.md)

[Русский](FAQ.ru.md)
