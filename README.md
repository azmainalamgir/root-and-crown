# Root and Crown

A playable command prototype for a top-down woodland settlement game. Lead the animalfolk as a single warband: set rally points, expand the village, and send rapid expeditions into the wilds.

## Play locally

Open `index.html` in a desktop browser. To play on a phone, serve the folder from your computer and open it in the phone's browser. The game needs no installation, build step, or account.

If you prefer a local web server, run this command in the project folder with Python 3 and open [the local game](http://localhost:8000).

```sh
python3 -m http.server 8000
```

| Action | Controls |
| --- | --- |
| Rally the party | Click or tap clear ground |
| Explore | Explore command |
| Skirmish | Skirmish command (requires a Barracks) |
| Toggle Help | H or click Help |
| Close Help | Esc |
| Open Build | B or click Build |
| Move the building preview | Click or tap the map, or use Shift + arrow keys |
| Cancel placement | Esc or click Cancel |

On a touchscreen, tap clear ground to rally your party and use the command buttons. The layout supports portrait and landscape.

To test on an iPhone, connect the phone and computer to the same Wi-Fi network, start the local server, and open `http://YOUR-COMPUTER-IP:8000` in Safari. Use your computer's local network IP address. This prototype runs in the browser.

The Stag King and two foxes start near the town hall. A pennant marks the party's shared destination and the camera follows the group. Trees and rocks block their path; cross the water at the bridge.

The settlement starts with **20 Food**, **40 Wood**, **20 Stone**, **3 Population**, and a **Population Capacity of 5**.

## Build

Choose a building in the Build menu. Move its preview to clear land and choose **Place**. The outline and status tell you whether the site is available. Water, the bridge, scenery, buildings, and animalfolk block construction. Wood and stone are deducted when you confirm a valid placement. Buildings cost the amounts shown in the menu and stay in the settlement for the current session.

Every new building takes **4 seconds** to complete. The gold bar below the site shows progress. Production starts after construction, with the first unit arriving after the interval below. Cottages add capacity and a new villager; Barracks add two warband strength and unlock Skirmish.

| Completed building | Output |
| --- | --- |
| Farm | 1 Food every 3 seconds |
| Lumber Camp | 1 Wood every 4 seconds |
| Quarry | 1 Stone every 5 seconds |

Construction and production use elapsed time while the page stays open. When you return to a background tab, the game counts the intervals that elapsed during the wait. Reloading starts a new settlement.

## Project files

| File | What to edit |
| --- | --- |
| `index.html` | Page structure, resource HUD, command buttons, and Help |
| `style.css` | Colors and layout of the HTML interface |
| `game.js` | World layout, Canvas drawings, keyboard input, collision, and camera |
| `README.md` | Setup, controls, and project notes |

In `game.js`, change `WALK_SPEED` to tune party travel, `animals` to adjust the starting warband, and `landmarks` to place scenery. The terrain and all character art are drawn from shapes in Canvas 2D. The game updates the party's current order, construction, and the camera each frame.

The core loop is deliberately short: rally, build, collect production, then explore or skirmish for a quick supply surge. Exploration is safe and yields a small cache; Skirmish needs a Barracks and yields a larger cache. Terrain and shared scenery drawings are cached, and the drawing buffer is capped at twice the screen's CSS resolution.

The high overhead view uses broad roof planes and short front walls. Both fox roles share the silhouette in `drawAnimal` and use gear to distinguish them. Characters are drawn facing right with their feet at the origin.
