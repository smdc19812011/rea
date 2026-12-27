# Site Director

An offline Android game about running a call center (BPO) site. Self-contained: it shares nothing with the
REA tool in the rest of this repository.

The game is plain HTML, CSS and JavaScript in `app/src/main/assets/www`, hosted by a one-activity Android app.
No permissions, network access, image files or third-party libraries. Open `index.html` in a browser to play it there.

| File | Holds |
| --- | --- |
| `data.js` | Clients and their SLAs, industries, roles, departments, labour market, benefits, activities, upgrades, incidents, goals. Tune the game here. |
| `sim.js` | Rules and state, no graphics. One tick is one hour. |
| `view.js` | Animated building: floor plans, characters, pathfinding, camera. |
| `ui.js`, `style.css` | Top bar, sheets, dialogs. |
| `main.js` | Clock, sound, saving, start-up. |

## Build

Saves from version 1.0 are upgraded on load (`upgradeSave` in `sim.js`, fixture `tests/save-1.0.json`).

Needs JDK 17 or newer, Gradle 8.9+ and Android SDK platform 35 (`local.properties` with `sdk.dir=...`).

    gradle assembleDebug     # app/build/outputs/apk/debug/app-debug.apk

A Play Store release also needs your own signing key and `gradle bundleRelease`.

## Test

    node tests/bot.cjs 200 5     # headless autoplay: checks state invariants and balance
    node tests/ui.cjs            # plays the opening through the interface (needs Playwright)

Fonts: Barlow and Barlow Condensed, SIL Open Font License (`fonts/OFL.txt`).
