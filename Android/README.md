# Speed Credit Android background location

This is an Android wrapper for the existing Speed Credit web app. It is separate from the browser PWA because Android must own a visible location foreground service to continue tracking while the app is backgrounded.

## Consent and permissions
- A user must sign in and explicitly enable background sharing from the app UI.
- Android asks for precise location and notification permission.
- On Android 10+, the user must separately allow background location in system settings. The app opens its application settings screen for this step.
- A persistent Android notification identifies active location sharing. Users can stop sharing from Speed Credit.
- Android may still stop the service under battery restrictions or force-stop; no app can promise tracking after force-stop or revoked permission.

## Build
Open the `Android/` directory in Android Studio, allow Gradle sync, then build the app. Before publishing, add a launcher icon, privacy policy URL, data-safety declaration, and test background-location permission flows on supported Android versions.
