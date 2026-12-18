# Privacy in Kadr

[Русский](PRIVACY.ru.md) · [Overview](../README.md)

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

While a page or video is open, Kadr samples device-wide network interfaces. It retains hourly aggregates by connection type for 30 days without packet contents or addresses. Records are flushed about every 30 seconds and when the system hides the panel. Abrupt termination can lose recent samples. Background playback may be undercounted.

Opting into session retention for the supported website asks WebKit to keep temporary cookies for that domain for up to seven days. They never go to the panel, library or player. Turning the option off stops future extensions. Sign out on the website or clear app data to end the current session.

## App protections

The local control panel has a dedicated command bridge, a script-hash content security policy and a temporary data store. Websites use a separate WebKit view. A sensor in an isolated content world reports video information. The app shows the host and checks the selected video again before handoff. Source URLs require HTTPS. These checks cannot establish that every website or media server is trustworthy.

Preferences and bookmarks use a directory marked for backup exclusion and [iOS Complete File Protection](https://developer.apple.com/documentation/foundation/fileprotectiontype/complete?language=objc). The old UserDefaults record is removed after successful migration. Someone using the unlocked app may still see local information. Kadr covers its window when leaving the foreground. Active PiP, system playback UI and deliberate screenshots may still reveal video.

Optional backup stores preferences, website domains and history in the app’s Keychain on this device, accessible while unlocked. The backup may survive removal of the app. Turn the switch off or clear app data to request deletion. The backup excludes cookies, credentials and pinned stream URLs. [Apple Keychain accessibility](https://developer.apple.com/documentation/security/restricting-keychain-item-accessibility).

WebKit stores website cookies and caches separately. **Settings → Clear app data** removes local preferences and website data. It cannot erase remote server records, historical backups or Safari data. Websites, embedded resources and media hosts still receive network requests and can see the client IP address. Filtering does not make browsing anonymous.

## Device checklist

UI tests simulate native events. Separately verify manual and automatic PiP, restoring the player, landscape with rotation locked, exiting with ✕, HLS quality, changing networks and relaunching on an iPhone using content you can access. Only test clearing with disposable data. Confirming the action removes local history and website sign-ins.

## Reporting an issue

Redact private URLs, account names, tokens and device IDs from reports. Provide the build number, iOS version, source type and steps to reproduce.
