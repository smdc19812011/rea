# Site Director

An offline Android game about running a call center (BPO) site. Self-contained: it shares nothing with the
REA tool in the rest of this repository.

The game is plain HTML, CSS and JavaScript in `app/src/main/assets/www`, hosted by a one-activity Android app.
No permissions, network access or third-party libraries. Open `index.html` in a browser to play it there.

| File | Holds |
| --- | --- |
| `data.js` | Clients and their SLAs, industries, roles, departments, labour market, benefits, activities, upgrades, incidents, goals. Tune the game here. |
| `ai.js` | The AI engine: characters and what they choose to do, seasons, incidents, the rival, deputies. Rules on the device, no cloud model. |
| `sim.js` | Rules and state, no graphics. One tick is one hour. |
| `campaign.js` | Story chapters, missions, board reviews, other sites. |
| `saves.js` | Ten save slots for each mode, in the app's local storage. |
| `view.js` | Animated building: floor plans, characters, pathfinding, camera. |
| `art/` | Pre-rendered 3D sprites, floors, city and sky. Generated, see below. |
| `ui.js`, `style.css` | Top bar, sheets, dialogs. |
| `main.js` | Clock, sound, saving, start-up. |

## Build

Saves from earlier versions are upgraded on load (`upgradeSave` in `sim.js`, fixture `tests/save-1.0.json`).

Needs JDK 17 or newer, Gradle 8.9+ and Android SDK platform 35 (`local.properties` with `sdk.dir=...`).

    gradle assembleDebug     # app/build/outputs/apk/debug/app-debug.apk

A Play Store release also needs your own signing key and `gradle bundleRelease`.

## Test

    node tests/bot.cjs 200 5     # headless autoplay: checks state invariants and balance
    node tests/ai.cjs            # the AI engine: decisions, seasons, processes, deputies, old saves
    node tests/campaign.cjs      # plays the story and every mission, well and badly
    node tests/ui.cjs            # plays the opening through the interface (needs Playwright)

## Art

`art/` renders everything with Blender's Python module (`pip install bpy pillow numpy`) on the game's isometric grid.
It needs `ART_SRC` with a checkout of `microsoft/Microsoft-Rocketbox` in `rocketbox/` and the Poly Haven models,
textures and panoramas named in the scripts in `ph/`. A full render takes about an hour on four cores.

    python art/screens.py && python art/people.py 0 1 && python art/props.py 0 1
    python art/places.py ops support raw city_day city_night && python art/skies.py && python art/pack.py

People and motion: Microsoft Rocketbox, MIT License (`app/src/main/assets/www/art/LICENSES.txt`).
Plants, books, floor textures, trees and skies: Poly Haven, CC0. Other furniture is modelled in `art/props.py`.

Fonts: Barlow and Barlow Condensed, SIL Open Font License (`fonts/OFL.txt`).
