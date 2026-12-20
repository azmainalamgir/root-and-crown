# Root and Crown

A playable movement prototype for a top-down woodland settlement game. Walk the trails, cross the river bridge, and switch between the three animalfolk. Each character stays where you leave them.

## Play locally

Open `index.html` in a desktop browser. To play on a phone, serve the folder from your computer and open it in the phone's browser. The game needs no installation, build step, or account.

If you prefer a local web server, run this command in the project folder with Python 3 and open [the local game](http://localhost:8000).

```sh
python3 -m http.server 8000
```

| Action | Controls |
| --- | --- |
| Walk | WASD or arrow keys |
| Select the Fox (Warrior) | 1 or click the Fox portrait |
| Select the Rabbit (Farmer) | 2 or click the Rabbit portrait |
| Select the Badger (Builder) | 3 or click the Badger portrait |
| Toggle Help | H or click Help |
| Close Help | Esc |
| Open Build | B or click Build |
| Move the building preview | Click or tap the map, or use Shift + arrow keys |
| Cancel placement | Esc or click Cancel |

On a touchscreen, drag the on-screen thumbstick to walk and tap a portrait to switch characters. The layout supports portrait and landscape.

To test on an iPhone, connect the phone and computer to the same Wi-Fi network, start the local server, and open `http://YOUR-COMPUTER-IP:8000` in Safari. Use your computer's local network IP address. This prototype runs in the browser.

The Fox starts selected. A gold ring marks the active character, and the camera follows them. Trees and rocks block your path. Cross the water at the bridge.

The settlement starts with **20 Food**, **40 Wood**, **20 Stone**, **3 Population**, and a **Population Capacity of 5**.

## Build

Choose a building in the Build menu. Move its preview to clear land and choose **Place**. The outline and status tell you whether the site is available. Water, the bridge, scenery, buildings, and animalfolk block construction. Wood and stone are deducted when you confirm a valid placement. Buildings cost the amounts shown in the menu and stay in the settlement for the current session.

Every new building takes **6 seconds** to complete. The gold bar below the site shows progress. Production starts after construction, with the first unit arriving after the interval below.

| Completed building | Output |
| --- | --- |
| Farm | 1 Food every 3 seconds |
| Lumber Mill | 1 Wood every 4 seconds |
| Quarry | 1 Stone every 5 seconds |

Construction and production use elapsed time while the page stays open. When you return to a background tab, the game counts the intervals that elapsed during the wait. Reloading starts a new settlement.

## Project files

| File | What to edit |
| --- | --- |
| `index.html` | Page structure, resource HUD, character buttons, and Help |
| `style.css` | Colors and layout of the HTML interface |
| `game.js` | World layout, Canvas drawings, keyboard input, collision, and camera |
| `README.md` | Setup, controls, and project notes |

In `game.js`, change `WALK_SPEED` to tune movement, `animals` to move the starting characters, and `landmarks` to place scenery. The terrain and all character art are drawn from shapes in Canvas 2D. The project uses the same broad loop structure as the Dam Beaver reference: read held keys, update positions and the camera, then draw the next frame.

The game uses smooth, layered Canvas shapes. Terrain and shared scenery drawings are cached, and the drawing buffer is capped at twice the screen's CSS resolution.

To replace a character with original sprite artwork, change its callback in `characterArtwork` in `game.js`. The same callback draws the world character and its roster portrait. Draw the sprite facing right with its feet at the origin. The callback receives `null` for the idle pose or a frame index from 0 to 3 for walking. The caller handles facing, placement, and the selection ring.
