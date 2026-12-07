# Android signing for releases

**Signing an Android APK yourself is free.** You do not need a paid certificate, subscription, or app-store account to create a key or install a sideloaded APK. Android requires APKs to be signed before installation, so an unsigned APK is not an installable alternative. A self-generated key is sufficient; a paid Windows code-signing certificate is a separate, optional matter. An unsigned Windows executable may show reputation or publisher warnings.

There are two free choices:

- **Quick testing:** download the debug-signed APK from a successful Actions build. No key setup is required. The generated CI debug key can change between runs, so the next APK may require uninstalling the old app, which can delete its data. Back up first; do not use this as a stable update path.
- **Stable sideloading:** create your own free keystore once, keep it and its passwords safe, and configure the Actions secrets below. Builds signed with that same key and using the same application ID can update each other. You do not need to pay anyone for this. Losing the key means future builds signed with a new key cannot update those installations.


CI uses a temporary debug key when signing secrets are absent. Such APKs are for testing only: a later build with a different key cannot update an installed app. They must not be treated as a stable upgrade path.

For each app, create or securely recover its signing keystore outside the repository, retain an offline backup, and configure four GitHub Actions repository secrets. The Parley app uses `PARLEY_APP_KEYSTORE_BASE64`, `PARLEY_APP_KEYSTORE_PASSWORD`, `PARLEY_APP_KEY_ALIAS`, and `PARLEY_APP_KEY_PASSWORD`. The companion uses the same suffixes with the `PARLEY_CALLS_` prefix. The keystore secret is the base64 encoding of the entire keystore file. All four secrets for an app must be present; partial configuration fails the build. Do not commit the keystore or passwords. If a release is intended to upgrade an existing installation, its application ID and signing certificate must match the installed app. In particular, retaining the old Android application ID alone does not make a newly signed APK an upgrade. Back up data and verify an actual upgrade on a test device before distribution.

For a new installation with no existing signing key to preserve, an example on a trusted machine with a JDK is:

```sh
keytool -genkeypair -v -keystore parley-release.jks -alias parley -keyalg RSA -keysize 4096 -validity 10000
base64 < parley-release.jks | tr -d '\n' > parley-release.base64
```

On Windows PowerShell, use `keytool` from an installed JDK, then encode the keystore without printing it to the console:

```powershell
keytool -genkeypair -v -keystore parley-release.jks -alias parley -keyalg RSA -keysize 4096 -validity 10000
[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path parley-release.jks))) | Set-Content -NoNewline parley-release.base64
```

Keytool prompts for the passwords; do not paste them into a terminal command, chat, source code or an issue. Add the file's base64 contents and the corresponding passwords and alias as the four `PARLEY_APP_...` Actions secrets using the repository's Settings → Secrets and variables → Actions page. Repeat with a separate key and the `PARLEY_CALLS_...` secrets for ParleyCalls. Store both original keystores and passwords in an offline backup, then securely remove the temporary base64 files. Restrict access to the keystores and Actions secrets. For upgrading an existing app, use its original signing key instead of generating a new one; if it is unavailable, export data before installing a differently signed build and do not assume an in-place upgrade will work.
