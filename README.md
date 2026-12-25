# Tallypot

A dinner planner that fits the week to your budget and gives you one shopping list, sorted by aisle.

## Get it on Android

Open [Releases](https://github.com/nardom6/tallypot/releases/latest) on your phone, download the `.apk` file and open it.
Android asks you to allow installs from your browser the first time. It needs Android 8 or later.

Everything is inside the app, so it works without internet; it doesn't even ask for internet access. Your plans stay on your
phone. Save a backup from Settings now and then. Restarting the phone stops a running cooking timer until you open the app again.

It also runs in a browser at <https://nardom6.github.io/tallypot/>.

## What the numbers are

Prices are hand-made estimates, not live store prices. Tap any price on the list to put in what you really pay. Diets and
allergens are worked out from typical ingredients, so always read the label if you have an allergy.

## How it's built

`android/build.sh . out 1 1.0.0` packs the web files in this folder into an unsigned Android app, using only the Android SDK.
Every change is built and tested on Android emulators by GitHub Actions, and each release is downloaded and tested again.

Fonts: Bricolage Grotesque and Figtree, both under the SIL Open Font License.
