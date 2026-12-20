# Root and Crown

A playable movement prototype for a top-down woodland settlement game. Walk the trails, cross the river bridge, and switch between the three animalfolk. Each character stays where you leave them.

## Play locally

Open `index.html` in a desktop browser. A keyboard is needed to move. The game runs offline and needs no installation, build step, or account.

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

The Fox starts selected. A gold ring marks the active character, and the camera follows them. Trees and rocks block your path. Cross the water at the bridge.

The settlement starts with **20 Food**, **40 Wood**, **20 Stone**, **3 Population**, and a **Population Capacity of 5**. These values are fixed for the movement milestone.

## Project files

| File | What to edit |
| --- | --- |
| `index.html` | Page structure, resource HUD, character buttons, and Help |
| `style.css` | Colors and layout of the HTML interface |
| `game.js` | World layout, Canvas drawings, keyboard input, collision, and camera |
| `README.md` | Setup, controls, and project notes |

In `game.js`, change `WALK_SPEED` to tune movement, `animals` to move the starting characters, and `landmarks` to place scenery. The terrain and all character art are drawn from shapes in Canvas 2D. The project uses the same broad loop structure as the Dam Beaver reference: read held keys, update positions and the camera, then draw the next frame.

## Suggested next milestone

Add one interaction at the garden. Let the Rabbit harvest a ripe crop with a key press and increase the Food counter once per harvest. That gives you a small, testable loop before introducing automated work or construction.
