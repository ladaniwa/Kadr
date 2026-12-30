# Privacy in Kadr

## 2.8.6 candidate

Local track diagnostics read the structure of the imported copy when you tap i. Container titles stay on the device. Lens background color is part of settings. If the current settings are damaged, the older UserDefaults copy can remain until a successful save or data reset.

## On-device videos

Files may download a selection from a cloud provider. Kadr’s metered permission does not control that transfer. Kadr stores a protected copy, random ID, duration, position and your chosen title separately from history and excludes them from iCloud backup. For local display only, it may retain a filtered basename supplied by Files, an embedded metadata title and a small protected JPEG thumbnail (up to 320×180 pixels and 24 KiB). A provider can supply a different basename; the external path and further access capability are not retained. These details are kept outside the settings backup and never sent to sites. Deleting the copy also removes its local display data and leaves the original intact. Clearing app data removes all copies and thumbnails. The limit is 64 copies of up to 4 GiB each. There are no stream downloads, proxies or direct NAS or LAN connections.

## Network changes

By default a metered connection requires permission. With a site open, go to Settings → Switch networks without asking again → Allow for this viewing session. The site, its embedded resources and playback can use metered data, including in the background. This in-memory permission ends on revocation, switching sources, ending playback or quitting the app. It does not authorize metered domain probes, update checks or cover requests. Enable it before opening the player. An active player may need to replace the stream once. Revoking on a metered network stops loading. The system or website can discard buffered data.

Alternatively choose Ask each time, Allow for 1 hour, Allow for 24 hours, or Allow until revoked in Mobile data for viewing. This device-only protected preference covers the saved site you select, including its resources and native playback. With startup opening enabled, the configured site can open in the foreground without a second prompt. Restored web video requires a gesture. Unrelated metered requests remain blocked. Reopen the desired site after selecting a mode. It does not extend the current viewing grant to another site; explicitly choose that site. Derived playback permission ends when the app leaves the foreground. The timed preference survives app restarts on the same boot; clock anomalies, expiry or a device restart fail closed. Revoking the preference removes authority to grant a new viewing automatically. A storage error means the durable change could not be confirmed. Clearing app data removes this preference.

## Local Wi-Fi learning

Optional Wi-Fi learning stores one local pressure score per profile without addresses, network names, timestamps or video details. New observations reduce the weight of older ones. Reset clears scores and switching it off also stops collection.

## Website data

Standard sessions use the app’s persistent WebKit store. Temporary sessions use separate non-persistent stores. Closing a page, including a handoff to the player, can end a tab session. The website controls domain rules and expiry. The controls panel uses a separate store. Confirming a full reset also removes website data. Your installer fetches the app source from GitHub.

**Check site data** runs on request for the open site. The source editor also lets you check the saved domain’s standard store before opening a site, even offline. A presence indicator does not establish whether a login is still valid. Kadr asks WebKit for the presence of cookies and local storage in its current store. It compares record labels locally and shows the store mode and two indicators. On explicit request for a saved standard domain, WebKit also supplies cookie objects locally. Kadr examines only domain, session-only status and expiry. Only aggregate categories reach the panel (session, unexpired persistent, expired or unknown, possible parent domain). No cookies are exported, replayed or extended. WebKit can group domains. Unknown means that the scope or result could not be established. The check reads no cookie names, values or page storage contents, sends no network request and saves no report. Optional login hints mark eligible same-origin HTTPS POST forms for iOS AutoFill without reading fields or submitting anything.

[Русский](PRIVACY.ru.md) · [Overview](../README.md)

## Background playback progress

With history enabled, Kadr may temporarily store the bookmark URL, entry type, episode, playback position, duration and measurement time on your iPhone during background playback. The protected file is removed after processing or when you clear app data. Temporary stream URLs with query parameters are excluded. If iOS terminates the app before you unlock your phone, the latest in-memory changes may be lost.

## Library recovery

Starting with 2.3, Kadr stores a second copy of the library in the protected app folder on the same device. It is updated when lists are saved, removed when you clear app data and excluded from Keychain. It helps recover a damaged file. It cannot protect against deleting the app or losing your phone.

The winter theme preference is stored with other settings. The artwork works offline.

## Sites and sign-in

Showing additional sites does not open them. For a selected domain, Kadr can label HTTPS login fields for iOS AutoFill. The system handles password selection. Kadr does not read or store field values or submit the form. The site can access filled fields. Check the address before signing in.

## Player gestures in 2.2

Gesture, auto-hide and haptic preferences are saved in settings and included in the optional settings backup. Kadr does not write touch coordinates, brightness or volume levels to its files.

## Library and websites in 2.1 build 2

The library may store a title, a public image path, type, viewing date and watched status. Clear favorites and Watch later separately from history. Site names, domains, home paths, order and hidden presets are local settings included in the optional settings backup. Changing a domain does not copy website cookies to it.

Opening the source list sends no probes. Check domain sends an HTTPS HEAD request to the root of the selected host. Website artwork is off by default. If enabled, Kadr requests nearby images from the saved site's own origin over HTTPS. Metered artwork also needs network approval. Both operations omit cookies and saved credentials and reject redirects. The site sees your IP address and the requested path. Use only public paths. Filtering common sensitive patterns cannot identify every private path.

The panel accepts JPEG or PNG images up to 256 KiB and two megapixels, without URL parameters or fragments. Up to 12 images are cached in memory. Clear artwork cache in Settings. This is separate from the site's own WebKit data.

## Player and data alerts in 2.1

The skip interval, preferred speed, quality limit, buffer target and optional alert settings are local preferences. A settings backup can include them. The sleep timer belongs to the current native item. Session counters stay in memory. Observed daily and monthly usage totals stay in the protected traffic file and are removed by clearing traffic records. Background playback, network switches and late reports can affect these estimates. No external measurement endpoint is used.

## Release checks

When automatic checks are enabled, Kadr contacts `api.github.com/repos/ladaniwa/Kadr/releases/latest` on launch over an allowed network. Unmetered Wi-Fi is required by default. GitHub receives your IP address and normal request metadata. The check sends no token, website cookies, history or device identifier. Download and release links open GitHub in your browser, which uses its own settings.

Check preferences, timestamp, status, skipped release, reminder and a short description of the newer release stay on the phone. Clearing app data removes them. Disable automatic checks under Kadr updates to prevent automatic requests.

## Data in version 2.0

The library stores titles, URLs, episode numbers and positions. Direct links require an explicit save. Turning off history clears positions but retains favorites. Remove favorites separately. The new library and hourly usage records are excluded from Keychain backup. The settings backup can contain last pages and positions per site.

While a page or video is open, Kadr samples device-wide network interfaces. It retains hourly totals by connection type for 30 days and daily totals for the previous 60 days without packet contents or addresses. Records are flushed about every 30 seconds and when the system hides the panel. Abrupt termination can lose recent samples. Background playback may be undercounted.

By default, WebKit stores website data according to each site’s rules. Kadr no longer extends cookie lifetimes. A temporary session uses separate in-memory storage until the web view closes. Switching modes leaves existing website data intact. Return to normal mode to sign out on the site. History and library settings are independent.

While your iPhone is locked, pending file changes stay in memory until unlock. If iOS terminates the app first, those changes may be lost.

## App protections

The local control panel has a dedicated command bridge, a script-hash content security policy and a temporary data store. Websites use a separate WebKit view. A sensor in an isolated content world reports video information. The app shows the host and checks the selected video again before handoff. Source URLs require HTTPS. These checks cannot establish that every website or media server is trustworthy.

Preferences and bookmarks use a directory marked for backup exclusion and [iOS Complete File Protection](https://developer.apple.com/documentation/foundation/fileprotectiontype/complete?language=objc). The old UserDefaults record is removed after successful migration. Someone using the unlocked app may still see local information. Kadr covers its window when leaving the foreground. Active PiP, system playback UI and deliberate screenshots may still reveal video.

Optional backup stores preferences and website domains, including each remembered site’s last page, episode, playback position and duration in the app’s Keychain on this device, accessible while unlocked. The backup may survive removal of the app. Turn the switch off or clear app data to request deletion. The backup excludes cookies, credentials and pinned stream URLs. [Apple Keychain accessibility](https://developer.apple.com/documentation/security/restricting-keychain-item-accessibility).

WebKit stores website cookies and caches separately. **Settings → Clear app data** removes local preferences and website data. It cannot erase remote server records, historical backups or Safari data. Websites, embedded resources and media hosts still receive network requests and can see the client IP address. Filtering does not make browsing anonymous.

## Clearing data

Clearing app data removes local history and signs you out of websites.

## Reporting an issue

Redact private URLs, account names, tokens and device IDs from reports. Provide the build number, iOS version, source type and steps to reproduce.
