# Root and Crown

A playable prototype for a top-down woodland settlement game. Choose the Stag, Wolf, or Owl King, explore the woods, and spend the supplies that villagers gather.

## Play locally

Open `index.html` in a desktop browser. To play on a phone, serve the folder from your computer and open it in the phone's browser. The game needs no installation, build step, or account.

If you prefer a local web server, run this command in the project folder with Python 3 and open [the local game](http://localhost:8000).

```sh
python3 -m http.server 8000
```

| Action | Controls |
| --- | --- |
| Move the King | WASD, arrow keys, or drag the on-screen stick |
| Settlement action | Press E near a barracks to manage training |
| Field action | Click or tap a visible enemy, tree or rock to order warriors or workers there; or press F for the nearest action (fighting takes priority) |
| See the whole map | Tap the minimap, or press M; the game waits while the map is open |
| Main menus | Tap Build, Village, Train or Upgrades along the bottom, or press B, V, G or U from anywhere |
| Get more villagers | Build a cottage, from the Build menu or its picture in the Village menu |
| Open town hall by keyboard | Approach the town hall and press T |
| Queue a villager | Press E near the hall, or use the Village menu from anywhere |
| Change a villager's job | Click or tap the villager |
| Manage staffing | Open Village, or tap the town hall, and use the Wood, Stone, and Food counters |
| Open workforce or troop management | Select Workers or the warriors under the resource bar |
| Close a menu | Tap its button again, the ×, or the world beside it; or press Esc |
| Read a goal's hint | Tap the goal under the resource bar |
| Fly or land (Owl King) | Press Q or tap Fly / Land |
| Toggle Help | H or click Help |
| Close Help | Esc |
| Open Build | B or click Build |
| Choose a building by keyboard | Press B, use the arrow keys, then Enter |
| Move the building preview | With a mouse, point and click to place it. On a touchscreen, drag the building or tap a spot for it, then tap Place; dragging anywhere else walks the King. With a keyboard, walking carries the preview along |
| Zoom in or out | Pinch with two fingers on a touchscreen |
| Place the preview | Press Enter or click Place |
| Cancel placement | Esc, right-click or Cancel |
| See what a click will do | Point at a villager, tree, rock, enemy, town hall or barracks |

On a touchscreen, tap visible resources or enemies for a specific order; drag on the world to move using a floating stick. Tap a villager or town hall to interact; during building placement, drag the building or tap a spot for it, and drag anywhere else to walk. Pinch to zoom (`ZOOM_LIMITS`); the browser remembers the setting. A second finger that slides, or lands together with the first, starts a pinch, so tapping trees while walking still works. The Build, Village and Warriors buttons toggle their panels. Follow and Retreat appear once the village has a warrior. A completed barracks is required for training; if there are multiple, the nearest is used. Menus do not pause the game. The layout supports portrait and landscape.

To test on an iPhone, connect the phone and computer to the same Wi-Fi network, start the local server, and open `http://YOUR-COMPUTER-IP:8000` in Safari. Use your computer's local network IP address. This prototype runs in the browser.

The camera follows the King. Trees and rocks block movement, and bridges cross the rivers. Three villagers start at the town hall: one farms and two wait for a first order, or start by themselves after 30 seconds. The King does not count toward the five-villager capacity. Each resource goes to the nearest reachable eligible drop-off: the town hall accepts all supplies, farms accept food, lumber camps accept wood, and quarries accept stone. To choose another King, reload and start a new village.

With the new fights, a tap on a tree, berry bush or farm places a villager there (`placeWorker`, `tapBush`, `useWorkplace`): the nearest one who is free, meaning without a job or in a job nobody gave them (`isFree`). They keep that job, go on with whatever is closest to the spot (`startNearPost`), and are never taken for training. Tapping a queued tree or rock again cancels the order and frees the villager. If nobody is free, the order waits for the next one. A golden grove is a one-time order. A white outline marks each ordered tree or rock until it is cleared. The 10-second timer starts when the worker arrives. The resulting pile holds 50 wood or stone and shrinks as villagers take 15 units per trip.

Homes fill by themselves, for free (`fillHomes`). The village starts with 3 villagers and room for 5. Every cottage brings 4 and every new town hall 5, one villager at a time, 15 seconds apart (`ARRIVAL_SECONDS`), or faster with more town halls. A cottage costs 100 wood and 20 stone, and 15 more wood for each cottage already there (`COTTAGE_COST_RISE`); repairs go by the first price. The place of a fallen warrior stays empty for 45 seconds (`emptyPlaces`), and then a new, untrained villager is on the way. The first loss explains this in a small card (`fallenExplained`), and so does Help. In the Village menu, the cottage's picture starts placing the next one, and the line over it shows the time until the next villager. The Workers button on the main screen shows the same progress. If the entrance is blocked, the arriving villager waits until it is clear. If a new building closes the way to a drop-off, whoever carries supplies there looks for another (`rerouteDelivery`). A villager without a job picks one after five seconds (`updateJobs`, `pickJob`): the one the player chose for newcomers in the Village menu (`newcomerJob`), or whatever the village is shortest of, counting who already works on it (`supplyLevel`, `JOB_NEEDS`). Nobody changes jobs by themselves after that, except when their work runs out, or when a berry picker whom nobody placed moves to a farm without a villager. Training and the + buttons take from the job that can best spare someone (`freeVillagers`), and never someone the player placed. When nobody else is free, the line waits for the next villager or cottage.

Wood and stone villagers look for trees and rocks up to 1,200 pixels from any drop-off that takes the resource (`wildInReach`), and choose by the length of the walk, mostly the haul back (`bestWild`). More than 346 pixels from a drop-off they keep clear of uncleared camps and wild animals. Golden trees wait for the player's tap. Stone villagers fill completed quarries first.

**Berry bushes** (`berryBushes`) stand in pairs around the town hall. After 6 pickings (`BUSH_TRIPS`) a bush is bare for 3 minutes (`BUSH_REGROWS`), and that is saved. Each has room for three villagers, who bring between 3 and 4 food a minute each. The bushes block nothing, and come from the map's number rather than the save. A building hides the ones it covers, and as many appear a little farther out, so there are always 14.

Villagers choose trees and rocks themselves. To clear a certain one, tap it. A pop-up appears only when nothing is left within reach of any drop-off. When that is stone and there is no quarry, building one becomes the goal in a normal game (`noticeStoneGone`, `quarryFirst`). Each farm takes one villager, who keeps that farm; an unstaffed farm shows a label while the village has less than 300 food. Tap a farm or quarry to send someone there, or to see who works there. Tap a villager to see what they are doing or why they stopped.

The settlement starts with **40 Food**, **40 Wood**, **20 Stone**, **3 Population**, and a **Population Capacity of 5**.

## Build

Choose a building from the Build menu. Select the circled i on a card for its description and cost. Its preview starts on the King’s right side and keeps its distance from him as he walks. Tapping moves only the preview. Move the preview to clear land and choose **Place**. The outline and status tell you whether the site is available. Water, the bridge, scenery and buildings block construction, and so does a camp that isn't beaten yet: nothing can stand within 100 pixels of its edge (`CAMP_GAP`). Wood and stone are deducted when you confirm a valid placement. Buildings cost the amounts shown in the menu and stay in the settlement for the current session.

Nobody has to make room for a new building: the King, villagers, warriors and animals inside it hop aside, and loose supplies are laid beside it (`stepAside`). Enemies that a building had shut in come free when a saved village loads (`freeEnemies`). Construction takes **4 seconds after a villager arrives**. A nearby villager without a job is preferred, then one who picked their own job. If the chosen villager is carrying supplies, they deliver their load before traveling to the worksite. The timer below the site shows progress, and the villager resumes their previous job afterward. A builder who wasn't given a job by the player starts working at the finished farm or quarry, or looks for trees near the new lumber camp. Farms and quarries provide recurring work when staffed. Lumber camps are wood drop-off points. Cottages bring four villagers, and barracks train warriors.

| Completed building | Output |
| --- | --- |
| Farm | About 12 Food per minute (`FARM_YIELD` in each harvest) from one villager at the starting farm; closer farms are faster |
| Lumber Camp | Accepts wood deliveries; no passive production |
| Quarry | 1 Stone per delivery, at least 2.5 seconds between pickups |

Supplies are credited when a villager reaches the appropriate drop-off. After delivering, the villager chooses its next task from that location. A villager set to Auto finishes a carried load, then picks a job. Villagers without a job haul loose supplies of any kind. Villager movement and deliveries run during active play. The village saves itself in the browser every few seconds and when the page is hidden, and time stands still while you are away. On return, choose Continue or New village. One village is kept per browser, and a `?map=` test map is never saved. Clearing the browser's site data removes it, and Safari may do so after a week without a visit.

## Project files

| File | What to edit |
| --- | --- |
| `index.html` | Page structure, resource HUD, command buttons, and Help |
| `style.css` | Colors and layout of the HTML interface |
| `game.js` | World layout, Canvas drawings, keyboard input, collision, and camera |
| `README.md` | Setup, controls, and project notes |

In `game.js`, change `WALK_SPEED` to tune movement and `landmarks` to place scenery. Trees, rocks and buildings are also filed by map square in `solidIndex` and `sceneryIndex`, so add or remove them there as well as in their lists. The ground is painted in 512-pixel pieces near the screen (`paintGroundPiece`). The terrain and all character art are drawn from shapes in Canvas 2D.

Each King has a boost that grows with an upgrade of his own (the Stag's antlers, the Wolf's war banner, the Owl's flight feathers), and his own health. The King does not attack, and enemies go for him only when no warrior is close. Both are in `rulers` in `game.js`.

| King | Boost | At the start | Second tier | Third tier | Health |
| --- | --- | --- | --- | --- | --- |
| Stag | Gathering speed: chopping, mining, farm and quarry output, and villager walking | +5% | +8% | +10% | 200 |
| Wolf | Warrior attack | +5% | +8% | +10% | 220 |
| Owl | Flight range from takeoff / grounded cooldown | 85 steps / 10 seconds | 110 steps / 5 seconds | Unlimited / none | 160 |

Attack keeps its fractions in a fight, but the menu shows whole numbers.

The Owl King takes off with **Fly** and glides over trees, rocks, and the river at 1.6 times walking speed. His takeoff spot sets the center of flights with Downy or Swift feathers. The maps mark takeoff with a pale green diamond and show a dashed circle for those flights. The Owl slows near the edge of the circle. Golden feathers let him fly as far as the map extends. His warriors wait at takeoff, and enemies ignore him in the air. He must land on clear ground with a walking route home before fighting, building, or giving orders. The grounded cooldown starts at touchdown and the Fly button counts down any remaining wait. A hit also blocks takeoff for three seconds. The two waits can overlap.

The high overhead view uses broad roof planes and short front walls. Every character uses the same style: smooth curves, a dark outline, and flat color, drawn with the `smooth` helpers in `game.js`. Buildings and trees match them, with rounded corners and outlines about as thick as the characters’. Rocks keep their angles and facets, and grass and dirt keep their small specks. The villagers share one silhouette and carry different supplies. Characters are drawn facing right with their feet at the origin.

## The land

The map is 10,080 by 6,880 pixels and ends in woods too thick to pass. The town hall sits near one of the four corners, a different one from game to game (`AWAY` in `game.js` is the way to the opposite corner), and the badger stronghold waits near the opposite one, about 40 seconds' walk away. The area around the town hall (`HOME`) is the same in every game. Villages saved before the corner start keep the 12,600 by 8,600 map they grew on, with the town hall in the middle (`OLD_LAYOUT`). Everything beyond it is grown from `GAME_NUMBER`, which is random for each game: open meadow, woods rich in trees, and hills rich in rocks. Add `?map=123` to the address to grow the same land every time.

`LANDS` sets each kind of land's color and how much grows there, and `WORLD` sets the size. Positions north or west of the home area are negative, so compare against `WORLD.left` and `WORLD.top`, not 0.

Each kind of enemy colors the land around its camps (`COUNTRIES`, `countryShares`): deep green for rats, dry gold for raccoons and cold blue-gray for badgers, with autumn versions in New game plus. The colors follow the camps wherever a game puts them, blend over about 900 pixels, and leave the land around the town hall alone. Scenery that should wear them, or stand in their shade, is listed in `COUNTRY_ART`.

New normal villages start in a clearing (`ROOMY`, saved as `layout: "clearing"`) on an 11,080 × 7,540 map, with the river about 5 seconds' walk from the town hall. `HOME_GROUPS` places small groups of trees near the town hall, and woods and stone around the edge of the clearing. Danger grows with distance: boars, a cart and two lost villagers without guards come first, then a wildcat, weasels and small groups of rats (`WILD_RINGS`, `firstBands`), the first rat camp about 10 seconds away, and the bear past it. The side facing the map's corner stays calm. Villages saved with `layout: "corner"` keep the older land, where the first camp and the bear are close to home.

In the same villages the King hunts (`HUNTING`): he swings by himself, with his warriors' steps and lunges (`warriorMotion`), at rabbits, wild turkeys (`PREY`) and boars beside him, and leaves every other enemy to his warriors. Prey lives 340 to 850 px from the town hall, darts away once as he comes near, and comes back a few minutes after it is caught, farther out as buildings fill the land.

In villages with the new fights (`NEW_FIGHTS`), land lets the village grow: with 1 camp held it can become a Village and with 3 a Town (`GROWTH`, `canGrow`). The player taps **Grow** on the goal or in the Village menu, free of charge and from anywhere, and each brings 5 more villagers. A camp holds 500 wood, a Village 1,500 and a Town 3,000 (`WOOD_STORE`, `watchStore`): once full, nobody gathers wood until a fifth of it is spent, while loot comes on top. The barracks can be built from the start. These villages have no stone (`withoutStone`), quarry, Dock or side rivers, and a warrior costs 20 food and 20 wood (`TRAIN_COST`). Healing a knocked out warrior takes 20 food (`RECOVER_FOOD`), and from bronze on the small levels of armor cost food instead of wood (`levelSupply`), so that spare food has a use. Only they have villagers who stay where the player places them; older villages and New game plus keep villagers who swap jobs (`swapJobs`, `pickOwnJob`), and what the next paragraph says.

The town hall there starts as a camp and grows into a village (`GROWTH`, saved as `stage`) once 12 people live there, for 500 wood and 100 stone. Until then the barracks and quarry (`STAGE_BUILDINGS`) can't be built. At 24 people, after the first rat camp's goal, it grows again into a town for 1,500 wood and 200 stone, which opens bronze gear.

A chopped tree, a mined rock and a beaten enemy fade for a third of a second, and a finished building settles in a little dust (`fadeAway` and `raiseDust`). These happen constantly, so keep them quiet: no bouncing, spinning or shaking.

Three narrower rivers join the main one, two on the way to the far corner and one from the near side (`streams` in `game.js`). Nobody can walk through a river. Bridges join the five lands between them: four across the main river, and one about every 1,300 pixels along each of the others (`STREAM_BRIDGE_GAP`).

## Moving buildings

**Move a building** in the Build menu outlines every building of the village. A tap picks one, and it is then placed like a new one (`picking`, `pickToMove`, `moveBuilding`). It costs nothing, and a villager puts it up again in `BUILD_SECONDS`. Until then it is `moved`, unfinished like a broken building, but a cottage keeps its room and a farm or quarry its villager. A broken building is repaired first, and a barracks finishes training first. Town halls and outposts stay where they are. The farm that a village starts with becomes a building like the others once it is moved (`firstFarmMoved`).

## The boat

A **Dock** (120 wood, 30 stone) goes on the bank of the main river or of a narrower one (`riverBank`, `streamBank`) and comes with a boat. On a narrower river the Dock faces up or down the screen (`facing`, `drawStreamDock`). A settlement has one Dock. The King steers the boat with the usual controls, at 2.5 times walking speed, along the river, under the bridges, and up the narrower rivers. Warriors within 260 pixels board with him and ride on rafts of four. Nobody can fight or be attacked on the water.

- **Board boat** or **Back to boat** (`C`) shows beside the boat, and anywhere while the boat isn't at its Dock. It walks the King to the boat, with his warriors, and boards after waiting a moment for them. Warriors who come later climb aboard while the boat is near them. Those told to Defend stay ashore until the order is Follow. Steering the King stops the walk.
- The brown house pointer leads to the nearest town hall whenever it is out of view, on foot and aboard, next to the goal's or event's pointer. On foot it hides in fights and behind menus.
- **Step off** (`C`) lands everyone on the closest bank, preferring the direction the King is heading. The boat stays there.
- **Dock at village** (`X`) sails back to the Dock and steps off. Steering takes over again.

**Supplies float on the rivers**: tied logs, and crates of stone or apples. Sailing within 80 pixels collects them straight into the village's supplies. There is one in every 1,200 pixels of river, and 5 minutes after it is collected another drifts in elsewhere along the same stretch. A load is 40 wood, 25 stone or 20 food, plus 10 for each threat level past the first. Wood is the most common.

"Build a Dock" is a goal after the second rat camp, but not in New game plus, because the camps after it are a long walk. It goes away once there is a Dock, or once a raccoon village or the stronghold is beaten without one. The small raccoon camp doesn't count, because it lies close to the second rat camp and is often beaten first.

The numbers are guesses to tune in play: `BOAT_SPEED`, the Dock's cost in `buildings`, and the `FLOAT_` constants.

## Opening goals

The game opens without a goal: a tree near the King says that it can be tapped. After `FIRST_GOAL_AT` seconds the guide leads through sending one villager to chop wood and one to pick berries, a second farm with its own villager, a cottage, a lumber camp, a barracks, two swordsmen, stray rats, a rest at the campfire, two spearmen, stray raccoons, a better weapon and the first rat camp. The strays (`STRAYS`, `updateStrays`) are two small groups that wait near home, only in the tutorial, each the kind of enemy that one troop is best at. That troop's card comes after its fight. Villages saved with older fights have the boar and the wildcat there instead. A village with less than `SHORT_OF_STONE` stone is then told to build a quarry. Then come the farther camps, with a spearman and a Dock after the second rat camp. Before any fight, a badly hurt squad turns the goal into "Heal at a campfire" until it is nearly well (`HEAL_GOAL`, `refreshHealingGoal`). A goal marked `passes` in `refreshOpeningGuide` drops the ones before it, so the guide keeps up with players who move ahead. Under a goal's title, `blocker` says what holds it back, with a button where one tap helps. It shows on a folded goal only when the village is standing still. **Hide goals** can be undone from Help. A finished goal shows a check mark for 3 seconds, and the next one waits until 8 have passed (`GOAL_REST_SECONDS`). A blue pointer with a flag leads to the current destination. Only one pointer shows at a time: a special event takes it over while its box is open, or until it ends once the player taps it, and tapping the goal gives it back. A brown pointer with a house replaces both when the squad or the King is badly hurt, retreating, or out of warriors, and leads to the nearest campfire, unless the goal already does. An orange pointer may show beside the goal's: it leads to a find close by (`updateFindAhead`).

Until the player has ordered a tree and a rock by hand, one near the King glows and says that it can be tapped. Building costs and the 50-unit piles (`buildings` and `WILD_YIELD` in `game.js`) set the pace.

First-time cards (`explainOnce`) appear once per village: the first villager to arrive, the first hurt warrior and the first ore deposit. The first two belong to the tutorial. The list of camps shows the next `CAMPS_LISTED`, and the rest on tap.

The goals marked `basic` are the tutorial: everything up to a better weapon, the quarry and learning spearmen. With the tutorial off they are left out, along with the healing goal, the glowing tree and rock, and the jobs villagers call out. The camps, the Dock and the hidden places always stay. The switch is on the start screen and in Help. It starts on, and off for a player who has won before (`setTutorial`). New game plus never has it.

Every goal shows how it is done with a ring in a brighter blue than the goal's flag, used only in menus, also while the goal is folded. A goal's `blocker` has a `path`: the menu it needs and the button in that menu. The ring is on the menu's button first, then on the button in it (`goalMark`). While supplies are short, the missing ones are marked in red in the resource bar instead. On the map it lies around the animal to beat or the campfire to rest at (`drawGoalRing`). New goals should come with a path.

After the first rat camp the player finds the camps. Until the King has seen one (`camp.spotted`), its goal leads only to a wide circle around it (`searchArea`, `SEARCH_RADIUS`), drawn on both maps. The pointer goes away inside the circle, and after a minute of looking around there the circle shrinks (`SEARCH_NARROW`). The stronghold keeps its pointer, because its tower is on the map from the start. A goal never says what squad or gear a camp takes. The Danger sign warns when the squad in view would probably lose.

Placing a lumber camp shows the trees within `LUMBER_REACH` and says when there are few, or when it stands close to another place that takes wood (`lumberSpot`). Early on, villagers say which job they picked, until the player has looked at a villager's jobs once or has two warriors. Nothing on the map asks the player to change jobs; Help says how.

## Words on the screen

Keep them few. A popup has about five words, a goal's line about eight, and a row in Help one or two short sentences with a picture. Don't announce what the player can already see. Longer explanations go behind the round i in the Build menu.

## Combat test

Build a barracks and open **Train** (or press G anywhere). Each kind of warrior has one large picture, which is its button: a tap adds one to the line (`orderWarrior`), up to `LINE_MOST`. The strip over its foot shows how many are in line and the time left for the first, and its × cancels the last one for a full refund (`showLine`, `cancelOrder`). Each is paid for with the tap and waits in `trainingOrders` (`payForWarriors`), so one can join the line only while the village has the supplies (`canOrder`), and the price turns red when it has not. The village sends whoever has no job from the player, even in the middle of work (`updateArmy`). A few always stay at work (`WORKERS_KEPT`). Training costs 25 food and takes 10 seconds after the villager reaches the barracks, one at a time per barracks. Beside the title, green says how many more can train right now, red how much food is missing, and gold that nobody is free or that some in line wait for new villagers (`trainingOutlook`, `armyStatus`). **Auto** in the title row is a switch, off in a new village (`selfTraining`): the village then trains by itself whenever there is food and a free villager, until half of it are warriors, always leaving eight people at other work (`armyLimit`). That also replaces the fallen. It keeps the shares the player last chose by tapping or switching (`changeMix`, `nextInMix`), and taps still add more. The colored bar with − and + under each picture balances the squad (`refreshSquadSplit`). **Full menu** adds everyone's strength and the home guard.

Warriors switch to another kind for free, at once and anywhere, except during a fight (`switchWarrior`). They use the new kind's gear at once and keep their share of health. The row under the resources shows the workers, the King's squad with a colored badge for each kind (`refreshSquadCount`), and how many are in line. A tap on the squad opens Train.

Follow makes warriors escort the King and fight nearby enemies; Retreat immediately stops squad attacks and keeps them following without re-engaging. Select Follow to fight again. In New game plus, near a town hall or outpost, Defend posts the warriors around its campfire clearing: they stay when the King leaves, heal there, and fight only enemies that come within `GUARD_RANGE` of it. Follow, Retreat or an order to fight calls them away. A normal game has no Defend button, because nobody attacks the village there and a resting squad guards its campfire anyway. A boar roams a territory southeast of town. Defeating it adds 15 food at once; after it or the wildcat falls, a boar, a wildcat or two or three weasels appear somewhere else near home after 3–5 minutes of active play, out of view (`returningNearHome`). The first boar and wildcat always wait where the goals lead. Villager warriors die permanently; the King returns to town with surviving warriors and no resource penalty for this test. Refreshing resets the settlement.

Warriors follow in ranks behind the King and catch up when left behind. In a fight, swordsmen lunge and shift a short step from side to side, while archers fan out well behind them and hold their place. An archer moves only when hit, or when the enemy is out of range or hidden behind a tree or building. The boar wanders near its territory and trees fade when they obscure it.

Near the boar, tap **Fight boar** or press F to send the squad in, including from Retreat. Follow and Retreat remain available. Injured swordsmen and archers regain 20 HP per second while near the town hall; defeated warriors remain lost. Hurt warriors show a plain red health bar; enemies show theirs only during a fight and for a moment after. The squad brings back the food from every animal it beats, so it is added as the animal falls. A steak drops there for show, lies for two seconds and flies to the King (`meatDrops`).

The boar has an elongated, rounded woodland silhouette with a dark mane and pale tusks. It wanders to reachable points 40–115 pixels from its territory center.

The enlarged dirt clearing in front of the Town Hall is the campfire healing area. Enter it with the King to gather warriors around the fire; the King and warriors inside recover 10 HP per second. A resting squad fights off raiders and enemies that have followed it, within `GUARD_RANGE` of the fire, even on Retreat. The clearing shows group healing progress, then briefly turns green when everyone present is fully healed. Leaving interrupts recovery. Beaten raccoon villages and the badger lookout have a smaller campfire that heals for free, before anything is built there.

### Attack, defense and threat

A hit takes the attacker's attack minus the target's defense, and never less than 3. Starting numbers are in `FIGHTERS` and `ENEMY_KINDS` in `game.js`.

| | Health | Attack | Defense |
| --- | --- | --- | --- |
| Swordsman | 150 | 16 | 5 |
| Archer | 75 | 13 | 1 |
| Boar | 180 | 17 | 0 |
| Wildcat | 220 | 20 | 2 |
| Bear | 550 | 45 | 10 |

Archers stand still to shoot, step back after being hit, and shoot more slowly when an enemy is close, so they need swordsmen in front.

Spearmen (`FIGHTERS.spearman`: 120 health, 13 attack, 3 defense) stand between the two and strike from behind the swordsmen (`SPEAR_REACH`). They do 10 more attack (`BIG_BONUS`) against big targets: boars, bears, porcupines and chieftains (`isBig`), and go for those first. They have a spear ladder of their own and share the swordsmen's armor ladder.

In the new fights cavalry has two ladders of its own, a lance and boar armor (`upgrades.cavalry`), both drawn on the rider. They have no small levels: each of the four purchases is a whole new piece worth `RIDER_PER_TOOL` points, for `riderToolCosts`. The first riders come with gear about as good as the spears and shields the village has by then (`equipRiders`), and so do riders in villages saved while they shared that gear.

Notices appear under the resource bar, so they don't cover the action. An open goal folds to its title while one shows, and hides during a fight. Hover labels and the tree and rock buttons wait until the King stops (`QUIET_SECONDS`), though their keys work on the move. Small news, such as a delivery or a new villager, floats up where it happens, and so does the reason an order didn't work, over the King. A band across the screen marks a beaten camp, a new outpost or town hall, and, in orange, a find or a special event (`showBanner`). A card says when spearmen or steel gear are unlocked, and its button leads there (`showUnlock`).

Warriors attack about every .75 seconds (`ATTACK_SECONDS`). An enemy's `interval` and `windup` are in `ENEMY_KINDS`. Warnings before a slam are longer, so there is time to tap Dodge.

A red **Danger** sign over an enemy means the King's squad would probably lose to it and everyone fighting beside it. `fightOdds` compares how fast each side wears the other down with how much each can take, and the sign shows below `DANGER_BELOW` (`isDangerous`), which is lower for camps than for wild animals because the estimate runs low against camps. It counts warriors within `SQUAD_RANGE` of the King, shows only when the King is within `SIGN_RANGE` and an enemy or a camp's tent is clearly in the open part of the screen (`signPlace`) or an enemy has noticed the squad or stands within `NEAR_SIGN_RANGE` on the screen, (at the two rat camps within `EARLY_SIGN_RANGE`, even off the screen, as they are small and show late on a phone), goes just before the enemies leave the screen when he walks away, stays during the fight while the squad is losing, and never prevents a fight. A lone strong animal counts for more than several weak fighters of the same total strength (`lastingPower`). In scripted fights it was right about 9 times in 10.

Enemies get stronger with distance from the town hall. Everything within 1,200 pixels (`SAFE_DISTANCE`) is threat 1. Past that, `THREAT_SHARES` sets where threats 2 to 5 begin: 20%, 45%, 70% and 90% of the distance from the town hall to the far corner. An enemy's level is the threat at its home, except that every defender of a settlement has the settlement's level. Each level above 1 adds 5 attack and 5 defense, which matches one full warrior tool. Enemies above level 1 show their level overhead. The boar, wildcat and bear all live within threat 1.

### Enemy settlements

Nine settlements can be raided, or seven in New game plus and in villages saved before the war camps. They are listed in `settlements` in `game.js`. The first rat camp lies 1,150 to 1,450 pixels from the town hall, on a different side from game to game (`placeFirstCamp`), and 740 pixels south of it in New game plus and in older villages. The other four fan out toward the three far corners, each near its `spot`, which is a share of the way across and down to the far edges. The raccoon villages swap sides in some games, and the smaller one is always the shorter walk. Villages lie at least 2,910 pixels from the stronghold (`STRONGHOLD_SPACING`), and the other far camps at least 2,080 apart (`FAR_CAMP_SPACING`).

The two small camps are stepping stones. In New game plus each holds 20 iron and gives no perk. Each has a `stop`: the camp it comes before, and how near and far from it it may lie. `placeStop` puts it on the way there (`wayOverBridges`). A saved village keeps its small camps. One saved before they existed gets those that still lie ahead, where there is room.

| Settlement | Place | Level | Defenders | Loot: food, wood, stone, iron |
| --- | --- | --- | --- | --- |
| Rat camp | South of home | 1 | 3 rats, one a slinger | 60, 60, 30, 25 |
| Rat camp | On the way out, about 15 seconds from home | 2 | 11 rats, 8 of them in tents, 3 of those slingers | 80, 120, 60, 25 |
| Raccoon camp | On the way to a raccoon village, about 14 seconds | 3 | 7 raccoons, 4 of them in tents, with 1 trapper and 1 archer | 60, 80, 40, 10 |
| Raccoon village | Toward one side corner, about 24 seconds | 3 | A chieftain and 14 raccoons, 6 of them in tents and one a trapper | 120, 200, 100, 50 |
| Larger raccoon village | Toward the other side corner, about 29 seconds | 3 | A chieftain and 25 raccoons, 15 of them in tents and 2 of them trappers | 120, 200, 100, 100 |
| Badger lookout | On the way to the stronghold, about 29 seconds | 4 | 10 badgers, 6 of them in tents, with 2 tall shields and 3 archers | 80, 300, 60, 30 |
| Badger stronghold | Near the opposite corner, about 40 seconds | 4 (chieftain 5) | A chieftain and 26 badgers, 14 of them in tents, 6 on towers and 3 with tall shields, then 4 more from the keep, 2 with tall shields | 120, 350, 180, 60 |

Clearing the second rat camp frees 2 villagers, and the raccoon villages free 3 and 4 (`captives` in `settlements`). They join the village even if it's full, and wait at the camp for a town hall or outpost (see "Freed villagers").

Once a camp is cleared, the King can build on some of them. A green hammer marks the spot there and on the maps. Walk into the camp and tap the spot or the gold button (or press N). The squad builds it in 8 seconds, and the enemy buildings make way. Until then the spot is kept free.

| Built at | Building | Cost | What it does |
| --- | --- | --- | --- |
| Second rat camp | Outpost | 100 wood, 30 stone | Campfire that heals, drop-off for every supply, view of the land around it |
| Raccoon villages | Town hall | 300 wood, 100 stone | All of that, 5 more villagers, and one more villager arriving at a time |

New villagers arrive at the hall nearest the King. Costs and effects are in `BASES` in `game.js`.

In the new fights the war camps are level 5 (`WAR_LEVEL`), one above the other badgers, so that they ask for iron gear. The two war camps (`WAR_CAMPS`, `placeWarCamps`) lie in the badgers' land, off the ways to the stronghold and at least 1,600 pixels from it, and open once a raccoon village has fallen. The badger armory has 30 badgers behind a rampart with no towers, 10 of them with tall shields. The badger archery camp is open, with 28 badgers, 11 of them archers, and 6 archers held there join the squad. The armory improves all warriors' gear by one level (`improveGear`). Each gives 200 food, 100 wood and 50 iron, and keeps its campfire burning. The stronghold has 45 defenders in these villages (`moreGuards`), 14 more than elsewhere, however many war camps have fallen.

Up to five bands roam at a time, two of them badgers until the stronghold falls (`BANDS`, `updateWarbands`, `warbandWay`): 3 to 5 rats from the first rat camp's fall, 5 to 8 raccoons after the next camp, and 12 to 22 badgers after the first raccoon village. The rats and raccoons often wander toward where the King is. They show on the maps, keep away from the village, its halls and camps, and never attack them. The last to fall drops food or wood, whichever the village has less of (`bandLoot`): 40 from rats, 60 from raccoons, and 100 with 5 iron from badgers. It flies to the King from any distance. Only badgers give Renown, 1 a band, and their next band is larger. Bands aren't saved: new ones form after a visit. Smashed crates come back too, a heap every 75 seconds (`refillCrates`), out of view beside the ways between camps, without iron. After each camp the goal reads "Roam, or pick a camp" and points nowhere until the player picks one.

**Camps grow with wins** in a village that starts in a clearing (`growCamps`, `calledIn`): every camp beaten after the first rat camp makes all the camps still standing call in more fighters, so whichever comes next is tougher. `CALLED_IN` says how many more each camp has in all, by the number of camps beaten: 1 after the first and 10 after the seventh, which takes the stronghold from 56 to 66. Every third one, starting with the first, walks outside, and the others wait in the tents. The band for a beaten camp says so, and the camp list shows each camp's fighters and how many are new. The number follows from the camps beaten, so saves need nothing extra.

**The badger town.** In the same villages the stronghold is a town (`BADGER_TOWN`, `TOWN_WALL`, `TOWN_BUILDINGS`): an outer wall with the towers, two barracks, a forge and houses around the keep and its own wall. The buildings are only for the look. Guards wait behind their doors, and those behind the inner wall (`holdsKeep`) join the fight once someone comes near it or strikes one of them (`updateBreach`). More wait in the keep itself, where nobody can draw them out: `KEEP_GUARDS` come out once the squad is inside the inner wall, and `CHIEFTAIN_GUARDS` when the chieftain is half beaten. `townFits` looks for dry ground in the town's own shape. A village saved with the small stronghold keeps it (`badgerTown` in the save).

Rats live in tents, raccoons around a timber hall inside a log fence, and badgers around a stone keep inside a rampart. Walled camps have an open gate on each of their four sides; the back one at the stronghold is beside the keep, which would hide it. The badger chieftain keeps to one side of the keep, a different one from game to game (`HELD_SIDE`). Six of the stronghold's archers stand on towers, two at each gate except the one across from him (`OPEN_GATE`). They shoot from up to 250 pixels, over walls, and only arrows can reach them. When nobody else is left they climb down to fight. Near one, the view draws back and leans toward its hall. A few defenders patrol outside; the ones in the tents come out when the camp is alarmed and go back in once it has been quiet for 5 seconds. An alarmed camp attacks all at once, chieftain included, however far apart its defenders are, and gives up 450 pixels outside its clearing. Settlers and warriors who haven't met notice each other from 135 pixels.

Each kind has a fighter of its own, listed in `SETTLER_ROLES`:

- **Rat slingers** lob stones from up to 150 pixels, over the rats in front. They are weaker than sword rats, so archers or a quick rush deal with them.
- **Raccoon trappers** throw rope snares in front of warriors who come closer. A village also has snares on the ground outside three of its four gates, and the free gate differs from game to game. A snare holds every warrior standing in it for 1.9 seconds and hurts a little, but never kills. Held warriors can still fight whoever is in reach, and Dodge frees them. The King steps over snares.
- **Badger shield bearers** let only a quarter of the harm from arrows through on the side they face. Archers shoot at someone else when they can, so swordsmen should take these on.

The squad fights as one. While it follows the King, every warrior joins as soon as one of them starts to fight (`updateSkirmish`), archers at the back included; only swordsmen stay out of a fight with a hawk. The squad breaks off and catches up once the King is far enough from every enemy in the fight (`FIGHT_DISENGAGE_RANGE`).

Touch screens have no Fight button, so fights start from farther away there (`TOUCH`): the squad goes for an enemy on the screen once the King is within 380 pixels of it (`AUTO_FIGHT_KING_RANGE`), though a camp's wall hides its fighters until he has a clear line to them.

| Distance in pixels | Touch screen | Mouse |
| --- | --- | --- |
| Warriors start on a camp's fighters by themselves | 380 from the King | 135 from a warrior |
| Warriors start on an animal by themselves | 380 from the King | 250 from a warrior |
| Camps and animals notice the squad (`NOTICE_RANGE`) | 200 and 235 | 135 and 188 |
| The squad breaks off | 480 from the King | 375 from the King |

Enemies with a Danger sign are different, so that the player can still turn back: on touch screens too the squad starts on them only from close by (`WARY_KING_RANGE`, `WARY_SETTLER_RANGE`) and they notice it later (`DANGEROUS_NOTICE_RANGE`), and when the King walks away within the first 3 seconds the squad leaves with him (`turnsBack`).

Most fighters with a blade go for swordsmen, but about three in ten of those without a special role dash past them to the archers (`FLANKERS`). Archers and slingers, those on towers included, pick a target for each shot, an archer a little less than half the time (`SHOTS_AT_ARCHERS`).

While a warrior is within 480 pixels of an enemy (`KING_GUARD_RANGE`), that enemy leaves the King alone, and a slam only throws him back. Alone, he is attacked.

Rats carry forks, raccoons clubs and badgers axes, and each kind has its own build and walk. The swordsmen's helmet and shield and the archers' hood and bow change with every new tool. Head coverings belong to the armor ladder: warriors with starting armor go bareheaded.

Chieftains slam the ground and throw back anyone inside the red circle. Tap **Dodge** or press **F** as soon as the circle appears. The circle fills toward impact and the bar on the Dodge button drains. Warriors need time and a clear path to reach safety, so a last-second tap can still leave them in the circle. The button stays visible as **Dodging** until the slam lands. It has the place right above the squad orders to itself (`.fight-slot`); other nearby actions stand to its left, above the warrior counts.

The badger chieftain gives 1.7 seconds on the first slam and 1.5 seconds on later slams before half health. The first slam cannot kill. At half health four reinforcements leave the keep one by one. New slams in this phase give 1.6 seconds of warning, cover a 125-pixel radius, and throw warriors back 95 pixels. The chieftain takes longer to attack again after each one. A slam that has already started keeps its original timing and radius.

The scripted squad targets are 4 swordsmen and 3 archers with level-three stone gear, 8 and 8 with level-three bronze, then 11 and 11 with level-three iron weapons. For the stronghold, aim for 15 swordsmen and 15 archers with level-one steel weapons and level-three iron armor. Armor matters most there: with bronze, the same squad lost all 12 scripted fights from the front. With the full gear it won 10 of 14 at the chieftain's own gate and 71 of 74 at the others. These numbers are for tuning only. The goals don't tell the player what a camp takes: the Danger sign is the warning.

A raccoon chieftain takes half damage while three or more of his fighters stand (`isGuarded`), shown by a shield over his head. Warriors leave him for last unless the player orders them to attack him.

A beaten raccoon village or badger lookout keeps its campfire burning (`restFires`), where warriors heal for free until a town hall is built at the village. Set `restful` on another camp to give it one too.

At a walled camp, **Fall back** appears once a fight has cost half the squad. The King then leads the squad to the nearest campfire until the player steers him, and only the camp he left gives chase. The defenders beaten in such a fight stay beaten. After any other fight each one returns `WALLED_RETURN` seconds after it fell, however often the squad attacks (`reinforceWalled`).

In a raid each warrior keeps one opponent until it falls, then takes the nearest one that isn't crowded, starting with the enemy the player chose. Defenders fight as a group: hurting or alarming one brings the others, and an order to fight one carries on to the rest. Archers shoot from up to 205 pixels and need a clear shot. Beating every defender clears a settlement for good, and its loot goes straight into the village's supplies. If a settlement without walls is left alone for 180 seconds before that, its lost defenders return. At rest, sword-bearers walk a loop around their settlement, archers stay near their posts and the chieftain walks around the campfire. Defenders never leave to attack the village. A saved village keeps its settlements in place; one saved before they existed gets them clear of its buildings.

These numbers are guesses to tune in play. Raccoon and badger art is ready in `settlerLooks` for settlements farther out on a larger map.

### Victory

The game is won when the badger stronghold falls. The keep then flies the King's green banners for good (`flyOwnColors`), and four seconds after the last blow (`VICTORY_DELAY`) a full screen shows the King with up to 12 of his warriors in front of it, the playing time, and the number of villagers, warriors and cleared camps. The village waits while it is open. **Keep playing** goes on with the same village. **New village** leads to the choice of King, where the player can still go back to the old one. Each village shows the screen once; one that won before the screen existed shows it the next time it is opened.

Wins and the best time are recorded for each King in this browser under `root-and-crown-wins`, apart from the village, so they outlast it. Once any King has won, the choice of King shows each one's record. Test maps are not recorded.

### New game plus

Any recorded win opens **New game plus**, a switch in the choice of King. It is the same game with the same fights, land and village, but harder and without the tutorial. The village stands in the middle of autumn woods (`PLUS`, saved as `layout: "middle"`) with the main settlements in the corners around it. Wins are recorded apart from the normal game. For testing, add `&plus=1` to a `?map=` address.

Camps are the challenge (`PLUS_CAMPS`). Every game gives each camp one of two or three mixes of fighters, so the squad that won last time may be the wrong one: raccoon villages are full of chargers or of slingers, and badgers lean toward shields, axes or bows. Fighters are also `might` times as strong as usual, in health and in blows, so that an army of any mix no longer wins. The stronghold has `PLUS_TOWN_ROLES` and `PLUS_TOWN_MIGHT`.

#### New game plus before the new fights

Villages of New game plus saved before that (`OLD_PLUS`) keep the older game, with the older fights, sieges, towers and perks. Rats, raccoons and badgers have a fifth more health there, and 2, 4 and 6 more attack. Animal packs keep 1,100 pixels apart beside the ways from home and from camp to camp, and 8 more heaps of crates, all with iron, lie beside the ways from home (`HOME_HEAPS`).

Two **sieges** hit the village (`SIEGES`), once two and once four main camps are cleared. The weakest camp still standing sends them: 12 raiders from one side, then 24 with a chieftain from two. Each is announced 3 minutes ahead with a banner and a card that shows who is coming, counts down, and then counts the raiders left. No special event starts meanwhile. Raiders go in bands, each for its own building, and hit it for a flat 5. A broken building stops working until a villager repairs it for half its wood, which happens by itself afterwards. They leave after breaking 6 buildings or running out of time. Beating them all wins food, supplies and iron. Nothing is lost for good, and docks are left alone. **Towers** (4 at most) shoot raiders. Warriors on **home guard**, set for each kind in Warriors > Train, stay behind to defend. A siege under way when the game is closed starts over a minute ahead.

A camp can't be worn down by shooting and running: each time the King draws his squad out of a fight, up to 3 of the fighters beaten since the last time are back (`REGROUPS`). Falling back after losing half the squad keeps what was won.

In both modes, once the tutorial is over, a message suggests another farm when food has run short and every farm has its villager.

Each main camp cleared before the stronghold gives a **perk** for this village only (`PERKS`): rat camps offer militia, sturdy walls or watchful towers, and raccoon villages offer thorned armor, piercing arrows or first strike. The choice waits until the fight is over.

### Special events

Once the stray raccoons or the wildcat are beaten, a special event is announced about every 5 minutes, with a banner, a card under the supplies whose icon pulses until it is tapped, an orange pointer and a mark on the maps. None starts while a menu is open. It lasts 3 minutes, and ignoring it costs nothing. A fight event waits while the King is near it. Events don't start during a fight, beside a settlement, or on the boat. Kinds seen least come first. An event's level rises with the settlements cleared.

| Event | What happens | Reward |
| --- | --- | --- |
| Golden grove | Six trees near home turn gold; tapping one sends the villagers to chop them all | 100 wood each |
| Traveling trader | An otter waits by the campfire for up to two swaps, one by one or both at once | Takes whichever of food, wood and stone there is most of, for one of the other two (`TRADES`). Never iron |
| Stranded villagers | Wild animals have three villagers cornered; needs 2 warriors | All three join, and bring their own room (`newcomers`) |
| Giant boar | One huge boar with a ground slam to dodge; needs 5 warriors and a cleared settlement | Wood and stone (`BEAST_LOOT`) |

Three **Ore Deposits** (`oreVeins`) also lie on the map from the start of a game until the King finds them, which a banner announces, after the fight if one has begun. Wild animals guard each one, and beating them wins 10 iron. Hawks guard one of them, so it takes archers. They show on the maps as orange diamonds once found.

**Finds** (`FINDS`, `placeFinds`) also wait from the start of a game, away from the ways to the camps (`nearTrail`): six abandoned carts with wood and stone (`CART_LOADS`), free for a King who walks up to one, and two pairs of lost villagers with wild animals around them. They show on the maps once seen, carts as yellow diamonds and villagers as blue ones. An orange sign stands over a cart or an ore vein, and an orange pointer leads to one that was seen or marked, within `FIND_NEAR`. Lost villagers call for help from `CALL_CARRIES` away, before they are seen. Older saved villages get them too.

Rewards and strengths are guesses to tune in play: `EVENT_EVERY`, `EVENT_SECONDS`, `GROVE_WOOD`, `TRADES`, `BEAST_HEALTH`, `BEAST_LOOT`, `STRANDED_GUARDS`, `VEINS` and `VEIN_IRON` in `game.js`. To add an event, add it to `eventKinds` and `eventMakers`.

### Freed villagers

Villagers freed at a camp where a town hall or outpost can be built wait there (`waitsAt`, `updateFreed`). Once it is built they gather around it. If the King goes `FREED_WAIT_RANGE` away without building, they walk home.

### Renown

Every group of enemies beaten earns Renown: 1 for wild animals, 2 for a camp, an Ore Deposit, lost villagers or a fight event. Raiders in New game plus earn none. At 4, 9, 15 and 20, or 4, 9, 13 and 14 without war camps (`RENOWN_RANKS`), all warriors gain 1 attack or 1 defense, new ones included, so it outlasts a lost squad. Enemies don't grow to match. In scripted fights all four ranks together cut the losses at a camp by about half, and twice as much was too easy. The Upgrades tab shows it, and a banner announces a rank once the fight is over. A village saved before there was Renown gets it for what it had beaten.

### Things to smash, and drops

About 40 crates and barrels lie in 14 heaps (`CRATE_HEAPS`) beside the ways between camps (`placeCrates`). The King breaks any he walks into. Those beside his way draw one warrior each, who runs over and breaks it (`chooseSmashes`, `smashOn`), but never during a fight, and never one right ahead of a walking King (`kingWalksInto`). Abandoned carts and the tents of beaten camps break the same way, and a King without warriors opens carts himself. Each crate holds a little food, wood or iron (`CRATE_LOOT`), 40 iron in all. A camp's loot is shared out among its tents, so its total is unchanged. Smashing gives no Renown.

What comes out lies on the ground and flies to the King when he is near (`updatePickups`). Whatever he leaves comes home by itself, in full, after 20 seconds, and the loot of tents still standing after 30, so nothing is ever lost. A saved village counts loose loot as delivered (`withLooseLoot`), and remembers broken crates and torn tents. A village saved before there were crates gets them all.

### Plans

Two plans are won at camps (`plans`). The larger rat camp has the one for spearmen, who are then learned in the Upgrades menu for 100 wood and 10 iron. Whichever raccoon village falls first (always the larger one in New game plus) has the one for steel, the fifth tool of every warrior ladder. Until then the menu shows them as dark outlines and says who has the plan. A plan counts as found once its camp is beaten, in older saves too, and a village that already owns steel knows it.

### Upgrades and the bear

The Train menu sets the size of the army. Spearmen are learned there too, once their plan is found; until then their row shows an outline. All main menus share one height (`--menu`), except on a sideways phone. The Upgrades button (or U) opens the full Upgrades menu. The browser remembers the size chosen last (`openUpgrades`). **Show less** there swaps it for a low tray over the running game with the next upgrade of every kind of gear, under the warrior it is for and always in the same place (`traySpots`, `trayOffer`); the shield lies under both swordsmen and spearmen, who share it. A tap buys it. A number on the button and in the title counts what the village can pay for now. The tray closes when a fight starts. The full menu shows the gear of swordsmen, spearmen, archers or the King, starting with swordsmen each time. Swordsmen and archers each have a weapon ladder and an armor ladder, and an upgrade applies to every warrior of that kind. A ladder has five tools with three small levels each: buy all three levels, then the next tool. Each level adds 1 point and each new tool starts 5 points above the last one's start. Weapons add attack; armor adds defense. Each King instead has three levels of his own gear: antlers for the Stag, a war banner for the Wolf, flight feathers for the Owl. The second costs 200 wood and 40 stone, the third 400 wood and 80 stone, and each raises his boost.

| Tool | Buying the tool | Its three levels |
| --- | --- | --- |
| First | Free | 25, 35, 45 wood |
| Second | 100 wood, 40 stone | 60, 70, 80 wood |
| Third | 10 iron | 100, 110, 120 wood |
| Fourth | 20 iron | 100, 110, 120 wood |
| Fifth | 40 iron | 100, 120, 140 wood |

The third, fourth and fifth tools cost only iron, so a won raid pays for the next tool on its own. Iron comes from raiding enemy settlements, with a little more from ore veins and crates, so each one pays for the gear the next calls for: the rat camps for bronze, the smaller raccoon village for iron weapons and the larger one for steel weapons, with 70 iron to spare, counting the two small camps. The resource bar shows iron from the first piece on.

A bear lives in a den in the northeast. It has 550 health, 45 attack and 10 defense, so better weapons matter more than numbers. It rests back to full health when left alone, awards 69 food, and stays defeated for the rest of that village. After the bear, the guided goals are to clear the other settlements from nearest to farthest. The hint for each of the farther ones gives its direction from the town hall.

### Wild animals

Past threat 1, wild packs live on the land between the camps, in new places each game (`WILD_PACKS` and `placeWildPacks` in `game.js`). There are about 26, at least 1,000 pixels apart (`PACK_SPACING`). They settle beside the ways the player walks first (`packsBesideWays`), then on the rest of the land, shared out between the kinds as far as it allows. New game plus has about 20, at least 1,200 pixels apart, and at level 4 only hawks, which hunt there over every kind of land. A saved village keeps its packs where they were. Each asks for a different answer. They heal when left alone. The food an animal gives is its full health divided by 8 (`meatOf`), and more food drops more and larger steaks (`dropMeat`). Once the whole pack is beaten, another takes its place after 4–6 minutes of active play (`returningPack`): at least 900 pixels away at the same threat level, beside a way to a camp still standing where there is room, as any kind that lives on that land and in a new number. At threat 3 and 4 about a third of them are mixed, such as weasels with a porcupine (`MIXED_PACKS`), except at threat 4 in New game plus. They wait longer if suitable ground is in view or too close to the village.

| | Land | How many at threat 2, 3, 4 | Health, attack, defense at level 1 | Food | How it fights |
| --- | --- | --- | --- | --- | --- |
| Weasel | Woods | 4 to 5, 7 to 8, 8 to 9 | 115, 15, 0 | 14 | The pack runs past the swordsmen to the archers |
| Porcupine | Meadow | 1, 2 to 3, 3 to 4 | 750, 18, 2 | 94 | Slow. Its quills hit everyone close by, after a red circle that Dodge gets warriors out of |
| Hawk | Hills | 1 to 2, 3 to 4, 4 to 5 | 190, 36, 0 | 15 | Stays in the air, where only archers can hit it, and dives at one warrior after hanging still for a moment |

In a pack, porcupines and hawks take turns with their big attacks. An enemy with a `slam` entry in `ENEMY_KINDS` uses the same warning and Dodge button as the chieftains.

These are balance guesses to tune in play. In `game.js`, change `upgradeLevelCosts`, `upgradeToolCosts`, `UPGRADE_PER_LEVEL`, and `UPGRADE_PER_TOOL` for upgrades, `ENEMY_KINDS` for enemies, and the Owl ruler settings and `FLY_` constants for flight.

The minimap shows the land around the King, with settlement buildings, the river, bridges, and the current camera view. Icons (`MAP_ICONS`) mark town halls, outposts, free campfires at beaten camps and the boat, unless the King is aboard. The home town hall stays at the rim when out of range, pointing the way home. A key under the full map explains the marks that are on it (`showMapKey`). A tap on the full map pins that place (`mapPin`), and a teal pointer leads there until the King arrives or the pin is tapped. Land stays blank on both maps until the King has been near it. The badger stronghold is the exception: its ground shows from the start under a dark tower mark (`drawTowerMark`), which waits at the minimap's rim to point the way and goes once the stronghold is cleared. Each enemy appears as a red dot once it has been on screen, and is shown again whenever it returns. No part of a new building, roof included, may come within 10 pixels of the campfire clearing or the town hall (`CENTER_GAP`), or within 8 of the smaller clearing at an outpost or beaten camp (`SMALL_FIRE_GAP`). A stone assignment shows a notice if no stone is within reach and no usable quarry.
