# Root and Crown

A playable prototype for a top-down woodland settlement game. Choose the Stag, Wolf, or Owl King, explore the woods, and spend the supplies that fox villagers gather.

## Play locally

Open `index.html` in a desktop browser. To play on a phone, serve the folder from your computer and open it in the phone's browser. The game needs no installation, build step, or account.

If you prefer a local web server, run this command in the project folder with Python 3 and open [the local game](http://localhost:8000).

```sh
python3 -m http.server 8000
```

| Action | Controls |
| --- | --- |
| Move the King | WASD, arrow keys, or drag the on-screen stick |
| Fell a tree | Approach the tree and press E or tap Fell tree |
| Toggle Help | H or click Help |
| Close Help | Esc |
| Open Build | B or click Build |
| Move the building preview | Click or tap the map, or use Shift + arrow keys |
| Cancel placement | Esc or click Cancel |

On a touchscreen, drag the stick at bottom left to move and release it to stop. The layout supports portrait and landscape.

To test on an iPhone, connect the phone and computer to the same Wi-Fi network, start the local server, and open `http://YOUR-COMPUTER-IP:8000` in Safari. Use your computer's local network IP address. This prototype runs in the browser.

The camera follows the King. Trees and rocks block movement, and the bridge crosses the river. Two foxes automatically gather food and wood and deposit their loads at the town hall entrance. Reload to choose another King.

Felling a tree clears the ground and leaves a lumber pile. The lumber fox prioritizes these piles and delivers four wood per felled tree.

The settlement starts with **20 Food**, **40 Wood**, **20 Stone**, **3 Population**, and a **Population Capacity of 5**.

## Build

Choose a building in the Build menu. Move its preview to clear land and choose **Place**. The outline and status tell you whether the site is available. Water, the bridge, scenery, buildings, and animalfolk block construction. Wood and stone are deducted when you confirm a valid placement. Buildings cost the amounts shown in the menu and stay in the settlement for the current session.

Every new building takes **4 seconds** to complete. The gold bar below the site shows progress. Production starts after construction, with the first unit arriving after the interval below. Cottages increase the population and capacity counters. Barracks raise warband strength, which this prototype displays in the HUD.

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

In `game.js`, change `WALK_SPEED` to tune movement and `landmarks` to place scenery. The terrain and all character art are drawn from shapes in Canvas 2D.

The Stag speeds up gathering and building production by 20%. The Wolf adds 20% to the displayed warband strength. The Owl is playable, with its scouting perk on hold.

The high overhead view uses broad roof planes and short front walls. The foxes share one silhouette and carry different supplies. Characters are drawn facing right with their feet at the origin.
