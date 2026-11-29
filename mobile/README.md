# The Shadow Forum app (mobile/)

One Expo app for iPhone and Android. Builds run in EAS's cloud from GitHub: Actions → **EAS mobile** → Run workflow.

## iPhone
TestFlight, under the Talent Edge Apple account (App Store Connect app 6840256415). Production builds with "submit" ticked go to TestFlight.

## Android
Google Play, developer account **Edge8 AI**, package `com.talentedge.shadowforum`.

- The app stays on Google Play's **internal testing** track and is never published to production (Dave, 29 Nov 2026). No store listing or content rating is kept up.
- **Adding an Android member:** in Play Console → The Shadow Forum → Testing → Internal testing → Testers, add the member's **Google account email** (the one their phone uses for Google Play) to the testers list. Then send them the opt-in link from that page. They accept it once, then install from Google Play.
- Opt-in link for members: https://play.google.com/apps/internaltest/4700997685758962552 (it only works for Google accounts on the testers list).
- New builds: run the workflow with platform `android`, profile `production`, and tick "submit". `eas.json` sends Android submits to the internal track only, released straight to testers. Submitting needs a Google Play service-account key stored in EAS (Credentials → Android → Google Service Account Key for Play Store submissions). Until that exists, upload the AAB by hand in Play Console → Internal testing → Create new release.
- `preview` builds an APK for sideloading. Google Play Protect blocks it on most phones, so members use the Play internal test instead.
- Push on Android needs Firebase: the `GOOGLE_SERVICES_JSON` EAS file variable and an FCM V1 key in EAS credentials. Until those exist, Android has no push.
