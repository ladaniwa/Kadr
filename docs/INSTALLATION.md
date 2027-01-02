# Installation

## Installing 3.0.8

The [latest published unsigned IPA](https://github.com/ladaniwa/Kadr/releases/tag/v3.0-build.8) targets iOS 16 or later. Before signing, compare the IPA size and SHA-256 with the release. Signing changes the file. Keep the same bundle identifier and signing team for an in-place update. Uninstalling removes local copies, so keep originals separately. Playback was checked on iPhone 14 Pro; website sign-in persistence and further physical LTE checks remain open. Historical builds 2.8.1–2.8.8 are not recommended for installation.

The unsigned file `Kadr-3.0-build8-unsigned.ipa` is 447,916 bytes. Android 3.0.7 is available as [source only](../android/README.md).

**SHA-256** `2ee36a3c3e1de25efefbb9ba703906808164482d96055c6618b1ab3f0634d3c1`

## AltStore Classic, SideStore and Feather

The public source is already available and lists published builds only. Add the URL under Sources in your installer. If a listed download is missing, the installer may not automatically fall back to an earlier build. The feed includes 3.0.8, 2.9.10, 2.9.9 and 2.9.8; earlier intermediate 2.9 builds are installed manually. If the source is unavailable or the checksum differs from the release, use manual installation below.

`https://raw.githubusercontent.com/ladaniwa/Kadr/main/source.json`

1. Open Sources, add the URL, verify the owner ladaniwa and select Kadr. Button names vary by installer.
2. Check the version, size and SHA-256 of the unsigned IPA before signing. Sign it yourself. This is a Classic feed without AltStore PAL notarization or a signing service.
3. To upgrade, refresh sources and update the existing installation. Keep your signing team and effective bundle ID. Do not delete the app. Check your library, settings and sign-in after launch. To renew just the signature, use the installer’s refresh feature.

## Manual installation

Open the [latest release](https://github.com/ladaniwa/Kadr/releases/tag/v3.0-build.8). Under **Assets**, download the file ending in `-unsigned.ipa`. Compare its SHA-256 with `SHA256SUMS.txt` and sign the IPA with your own certificate and provisioning profile. Requires iOS 16 or later. To update in place, keep a compatible signature and the same bundle identifier `app.ladaniwa.kadr`.

[Русский](INSTALLATION.ru.md)
