# Installation

## Installing 2.9.4

The [latest published unsigned IPA](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.4) targets iOS 16 or later. Before signing, compare the IPA size and SHA-256 with the release. Signing changes the file. Keep the same bundle identifier and signing team for an in-place update. Uninstalling removes local copies, so keep originals separately. The cross-build startup fix was confirmed on iPhone 14 Pro; repeated LTE consent and other limitations are documented in the release notes. Historical builds 2.8.1–2.8.8 are not recommended for installation.

2.9.5 is Android source only; neither an IPA nor a public APK was released.

## AltStore Classic, SideStore and Feather

The public source is already available and lists published builds only. Add the URL under Sources in your installer. If a listed download is missing, the installer may not automatically fall back to an earlier build. Private test candidates and published intermediate 2.9 builds are installed manually; the feed remains on 2.8.10 for now. If the source is unavailable or the checksum differs from the release, use manual installation below.

`https://raw.githubusercontent.com/ladaniwa/Kadr/main/source.json`

1. Open Sources, add the URL, verify the owner ladaniwa and select Kadr. Button names vary by installer.
2. Check the version, size and SHA-256 of the unsigned IPA before signing. Sign it yourself. This is a Classic feed without AltStore PAL notarization or a signing service.
3. To upgrade, refresh sources and update the existing installation. Keep your signing team and effective bundle ID. Do not delete the app. Check your library, settings and sign-in after launch. To renew just the signature, use the installer’s refresh feature.

## Manual installation

Open the [latest release](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.4). Under **Assets**, download the file ending in `-unsigned.ipa`. Compare its SHA-256 with `SHA256SUMS.txt` and sign the IPA with your own certificate and provisioning profile. Requires iOS 16 or later. To update in place, keep a compatible signature and the same bundle identifier `app.ladaniwa.kadr`.

[Русский](INSTALLATION.ru.md)
