# Installation

## Testing 2.8.6

The candidate is unpublished. Before signing, compare the unsigned IPA size and SHA-256 with the build record. Signing changes the file. Install over the previous version with the same bundle ID and team. Check the library, position, settings and mobile permission after launch. The site also controls whether sign-in survives.

## Installing 2.7.3

The published unsigned IPA is cross-compiled for iOS 16 or later. Keep the same bundle identifier and signing team for an in-place update. Uninstalling removes local copies. Keep the originals separately. Local video import, offline playback, position after relaunch and native controls were checked on an iPhone 14 Pro. The [release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.7-build.3) describe the remaining limitations.

## AltStore Classic, SideStore and Feather

The public source is already available and lists published builds only. Add the URL under Sources in your installer. If a listed download is missing, the installer may not automatically fall back to an earlier build. Private test candidates are installed manually. If the source is unavailable or the checksum differs from the release, use manual installation below.

`https://raw.githubusercontent.com/ladaniwa/Kadr/main/source.json`

1. Open Sources, add the URL, verify the owner ladaniwa and select Kadr. Button names vary by installer.
2. Check the version, size and SHA-256 of the unsigned IPA before signing. Sign it yourself. This is a Classic feed without AltStore PAL notarization or a signing service.
3. To upgrade, refresh sources and update the existing installation. Keep your signing team and effective bundle ID. Do not delete the app. Check your library, settings and sign-in after launch. To renew just the signature, use the installer’s refresh feature.

## Manual installation

Open the [latest release](https://github.com/ladaniwa/Kadr/releases/latest). Under **Assets**, download the file ending in `-unsigned.ipa`. Compare its SHA-256 with `SHA256SUMS.txt` and sign the IPA with your own certificate and provisioning profile. Requires iOS 16 or later. To update in place, keep a compatible signature and the same bundle identifier `app.ladaniwa.kadr`.

[Русский](INSTALLATION.ru.md)
