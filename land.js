// The first land: walk out from a small home with a squad of your choice, win three guarded places, put villagers to work on them once,
// grow into a Village and beat the first rat camp. Fights follow battle.js and look as in fights.js, and the art comes from game.js.
// The page around this has data-land on its root element, so the village itself never starts. Numbers are balance guesses.
(() => {
  const { TROOPS, FOES, COLORS, view, troopFace, foeFace } = Fights;
  const FIELD = { width: 3640, height: 3510 }, HOME = { x: 1820, y: 2900 };
  const FIGHTER_FOOD = 8, TRAIN_SECONDS = 2.5, BACK_SECONDS = .5, NEAR_HOME = 330, CRATE_FOOD = 8, BUSH_FOOD = .4, BUILD_SECONDS = 8, VILLAGE_ROOM = 4;
  const PLACES = [
    { id: "farm", name: "Farmland", gives: "4 fighters", brings: { swordsman: 2, spearman: 2 }, thanks: "A new cottage at home makes room for them.", work: "They bring in a lot more food.", food: .8, x: 3000, y: 2130, job: "food",
      camp: { foes: { rat: 30, ratSlinger: 2 }, width: 8, notice: 320, trickle: .1 }, grows: { meadow: { rat: 8, ratSlinger: 1 }, woods: { rat: 8, ratSlinger: 1 } },
      suits: ["swordsman"], tip: () => "Swordsmen hit several rats at once. Try mostly swordsmen here." },
    { id: "meadow", name: "Boar meadow", gives: "2 riders", brings: { cavalry: 2 }, thanks: "You can train more cavalry at home now.", work: "They bring in more food.", food: .4, unlocks: "cavalry", x: 1820, y: 1600, job: "food",
      camp: { foes: { charger: 9, slinger: 2 }, width: 6, notice: 330 }, grows: { farm: { charger: 6 }, woods: { charger: 2 } },
      suits: ["spearman"], tip: () => "Spearmen stop the chargers. Try mostly spearmen here, with a few swordsmen." },
    { id: "woods", name: "Yew woods", gives: "2 archers", brings: { archer: 2 }, thanks: "You can train more archers at home now.", work: "New fighters train twice as fast.", unlocks: "archer", x: 625, y: 2080, job: "wood",
      camp: { foes: { shield: 4, axe: 2, bowman: 2 }, width: 4, notice: 310, advance: 40 }, grows: { farm: { shield: 3, bowman: 1 }, meadow: { shield: 1, bowman: 4 } },
      suits: ["swordsman", "cavalry"], tip: riders => riders ? "Riders get to the archers behind the shields. Try swordsmen and plenty of riders here." : "Swordsmen do better than spearmen here. Riders from the boar meadow would help a lot." },
    { id: "camp", name: "Rat camp", last: true, x: 1820, y: 545,
      camp: { foes: { rat: 38, ratSlinger: 6, charger: 8 }, width: 11, notice: 340, trickle: .09 },
      suits: ["swordsman", "spearman"], tip: () => "Swordsmen for the rats and spearmen for the chargers. Try mostly those two here." },
    // Off the paths, and not on the list of goals.
    { id: "supplies 1", name: "Stolen supplies", extra: true, prize: 25, x: 1150, y: 3170, camp: { foes: { rat: 7 }, width: 4, notice: 300, trickle: .1 } },
    { id: "supplies 2", name: "Stolen supplies", extra: true, prize: 35, x: 2560, y: 3060, camp: { foes: { rat: 11, ratSlinger: 1 }, width: 5, notice: 300, trickle: .1 } },
    { id: "supplies 3", name: "Stolen supplies", extra: true, prize: 50, x: 900, y: 1120, camp: { foes: { charger: 4, slinger: 2 }, width: 4, notice: 320 } },
    { id: "supplies 4", name: "Stolen supplies", extra: true, prize: 60, x: 2740, y: 1200, camp: { foes: { shield: 3, axe: 2, bowman: 1 }, width: 4, notice: 300, advance: 40 } },
  ].map(place => place.extra ? { ...place, gives: `${place.prize} food` } : place);

  const root = document.createElement("main");
  root.className = "practice land";
  root.innerHTML = `
    <div class="practice-field"></div>
    <div class="practice-pad" aria-label="Drag to walk the King"></div>
    <div class="land-bar"><span class="side"><canvas class="berries"></canvas><b class="food"></b><span class="fighters"></span></span></div>
    <p class="land-goal"></p>
    <div class="side theirs land-foes" hidden></div>
    <div class="land-scout" hidden></div>
    <p class="land-toast" role="status" hidden></p>
    <div class="land-orders"><button class="button" type="button" data-do="squad">Squad</button><button class="button" type="button" data-do="retreat" hidden>Retreat</button></div>
    <section class="land-sheet" aria-label="Your squad" hidden><div><div class="camp-card"><h2>Who guards what</h2><div class="camp-tabs"></div><div class="guards"></div></div><div class="squad-card"><h2>Your squad <b></b></h2><ul></ul><p></p><button class="button go" type="button" data-do="done">Done</button></div></div></section>
    <section class="practice-result land-won" hidden><h2></h2><div class="won-art"><canvas></canvas><canvas width="330" height="318"></canvas></div><strong></strong><p class="land-thanks"></p><p class="practice-tip"></p><button class="button go" type="button" data-do="settle"></button></section>
    <section class="practice-result land-end" hidden><h2>The rat camp is beaten</h2><p class="practice-sum"></p><p class="practice-tip">This is where the preview ends. In the full game, more land would open up from here.</p><div class="button-row"><button class="button" type="button" data-do="stay">Keep walking</button><button class="button go" type="button" data-do="again">Start over</button></div></section>`;
  document.body.append(root);
  const $ = selector => root.querySelector(selector);
  const goal = $(".land-goal"), toast = $(".land-toast"), sheet = $(".land-sheet"), end = $(".land-end"), card = $(".land-won"), scout = $(".land-scout"), theirs = $(".side.theirs"), pad = $(".practice-pad");
  $(".practice-field").append(canvas);

  let battle, game, toastUntil = 0;
  const isGoal = place => !place.last && !place.extra;
  const total = mix => Object.values(mix).reduce((sum, count) => sum + count, 0);
  const placeOf = id => game.places.find(place => place.id === id);
  const near = (a, b, far) => Math.hypot(a.x - b.x, a.y - b.y) < far;
  function start() {
    battle = Battle.createLand(FIELD, { x: HOME.x, y: HOME.y + 95 }, Math.floor(Math.random() * 1e9));
    game = { food: 20, room: 8, plan: { swordsman: 4, spearman: 4, archer: 0, cavalry: 0 }, unlocked: new Set(["swordsman", "spearman"]), grown: 0, trainAt: 0, lost: 0, waiting: [], news: [], seen: "farm", free: 0,
      places: PLACES.map(place => ({ ...place, camp: { ...place.camp, foes: { ...place.camp.foes } }, state: "guarded" })), at: null, villagers: [], crates: CRATES.map(crate => ({ ...crate, kind: "crate" })) };
    for (const type of ["swordsman", "spearman"]) for (let i = 0; i < 4; i++) Battle.recruit(battle, type, { x: HOME.x - 70 + i * 45, y: HOME.y + (type === "swordsman" ? 80 : 125) });
    for (const [i, bush] of BUSHES.entries()) game.villagers.push(villager(HOME, bush, "food", i));
    Fights.clear();
    view.x = battle.king.x; view.y = battle.king.y - 40;
    end.hidden = sheet.hidden = toast.hidden = card.hidden = true;
    battle.king.heading.y = -1;
    redrawLand();
  }
  const villager = (from, to, job, i) => ({ kind: "fox", assignment: job, facing: 1, step: 0, x: to.x + 26, y: to.y + 12, from: { x: from.x + (i - 1) * 30, y: from.y + 34 }, to: { x: to.x + 26, y: to.y + 12 }, restUntil: i * 1.3, out: false });

  function say(title, text = "", seconds = 4.5) {
    toast.innerHTML = "<strong></strong><span></span>";
    toast.firstChild.textContent = title; toast.lastChild.textContent = text;
    toast.hidden = false; toastUntil = battle.time + seconds;
  }
  function goalText() {
    const left = game.places.filter(place => isGoal(place) && place.state === "guarded");
    if (placeOf("camp").state === "won") return "The land is yours.";
    if (left.length === 3) return "Win one of the three places near home.";
    if (left.length) return `${left.length} more ${left.length === 1 ? "place" : "places"} to grow into a Village.`;
    return game.grown ? "Beat the rat camp in the north." : "Your home is about to grow into a Village.";
  }

  // Home: fallen fighters are replaced for food, and those near the town hall take up whatever weapons you ask for.
  function updateHome() {
    const squad = battle.units.filter(unit => unit.side === "squad"), have = Object.fromEntries(Battle.JOBS.map(job => [job, 0]));
    for (const { type } of [...squad, ...game.waiting]) have[type]++;
    const home = near(battle.king, HOME, NEAR_HOME) && !battle.engaged, missing = Battle.JOBS.find(job => have[job] < game.plan[job]);
    if (home) {
      for (const { type, x, y } of game.waiting) Battle.recruit(battle, type, { x, y });
      game.waiting = [];
      const spare = missing && squad.find(unit => have[unit.type] > game.plan[unit.type] && near(unit, HOME, NEAR_HOME + 60));
      if (spare) { Battle.rearm(spare, missing); return; }
    }
    // With fewer asked for than there are, the rest stay home.
    if (home && squad.length > total(game.plan)) { const extra = squad.find(unit => have[unit.type] > game.plan[unit.type]); battle.units = battle.units.filter(unit => unit !== extra); return; }
    if (!missing || squad.length + game.waiting.length >= total(game.plan) || !game.free && game.food < FIGHTER_FOOD || battle.time < game.trainAt) return;
    // After a lost fight everyone comes back, quickly and for nothing.
    if (game.free) { game.free--; game.trainAt = battle.time + BACK_SECONDS; }
    else { game.food -= FIGHTER_FOOD; game.trainAt = battle.time + TRAIN_SECONDS / (placeOf("woods").state === "worked" ? 2 : 1); }
    const i = game.waiting.length;
    game.waiting.push({ kind: "fighter", type: missing, x: HOME.x - 96 + i % 6 * 38, y: HOME.y + 62 + Math.floor(i / 6) * 34 });
  }
  function settle(place) {
    if (place?.state !== "won" || !isGoal(place)) return;
    place.state = "building"; place.readyAt = battle.time + BUILD_SECONDS;
    for (let i = 0; i < 2; i++) game.villagers.push(villager({ x: place.x + 20, y: place.y - 40 }, { x: place.x - 120 + i * 215, y: place.y + 10 + i * 24 }, place.job, i));
  }
  function open(place) {
    place.state = "worked";
    if (game.places.every(other => !isGoal(other) || other.state === "worked")) { game.grown = 1; game.room += VILLAGE_ROOM; game.news.push({ at: battle.time }); }
    else say(`Your villagers settled at the ${place.name.toLowerCase()}`, place.work, 5);
  }
  // Fighters who were held at the place join the squad on the spot, and there is room for them from now on.
  function reward(place) {
    if (place.unlocks) game.unlocked.add(place.unlocks);
    for (const [type, count] of Object.entries(place.brings)) {
      game.room += count; game.plan[type] += count;
      for (let i = 0; i < count; i++) Battle.recruit(battle, type, { x: place.x - 80 + i * 46 + (type === "spearman" ? 100 : 0), y: place.y - 70 });
    }
    // The places still held are guarded by more, so that the squad you happen to have is not enough there.
    for (const other of game.places) if (other.state === "guarded") for (const [type, count] of Object.entries(other.grows?.[place.id] ?? {})) other.camp.foes[type] += count;
    battle.events.push({ kind: "say", x: place.x, y: place.y - 80, text: `+${place.gives}`, tone: "best" });
    game.news.push({ place, at: battle.time + 1.3 });
  }
  const tipFor = place => place.tip(game.unlocked.has("cavalry"));
  // What you just won or lost, on one card with one thing to tap. The game waits while it is open.
  function showNews({ place, fellAt }) {
    const suits = fellAt?.suits.filter(type => game.unlocked.has(type)) ?? [];
    const crew = fellAt ? suits.flatMap(type => Array(4 / suits.length).fill(type)) : place ? Object.entries(place.brings).flatMap(([type, count]) => Array(count).fill(type)) : [], art = card.querySelector("canvas"), paint = art.getContext("2d");
    art.width = 720; art.height = 300; paint.scale(3, 3);
    if (crew.length) crew.forEach((type, i) => { paint.save(); paint.translate(120 + (i - (crew.length - 1) / 2) * (crew.length > 2 ? 48 : 82), 82); paint.scale(1.35, 1.35); drawFighter(paint, type); paint.restore(); });
    else { paint.translate(120, 92); paint.scale(.56, .56); drawVillageHall(paint, false); }
    card.querySelector("h2").textContent = place ? `${place.name} joins your land` : "Your home is a Village";
    card.querySelector("strong").textContent = place ? `${place.gives} join your squad` : `Room for ${VILLAGE_ROOM} more fighters`;
    card.querySelector(".land-thanks").textContent = place ? place.thanks : "Pick them under Squad, then go home to fetch them.";
    const tip = card.querySelector(".practice-tip");
    tip.textContent = place ? `You also freed 2 villagers. ${place.work}` : "You are ready for the rat camp in the north.";
    if (fellAt) {
      card.querySelector("h2").textContent = "Your squad fell";
      card.querySelector("strong").textContent = `${fellAt.name} still stands`;
      card.querySelector(".land-thanks").textContent = "You lost no land, and your fighters all come back for free.";
      tip.textContent = tipFor(fellAt);
    }
    card.querySelector("button").textContent = place ? "Put them to work" : "Pick fighters";
    const map = card.querySelector("canvas + canvas");
    map.hidden = Boolean(fellAt);
    if (!fellAt) drawMap(map);
    card.place = place; toast.hidden = true; card.hidden = false;
  }

  function update(dt) {
    const { king } = battle;
    game.food += game.places.reduce((sum, place) => sum + (place.state === "worked" && place.food || 0), BUSH_FOOD) * dt;
    if (!battle.engaged) {
      const far = place => Math.hypot(place.x - king.x, place.y - king.y), at = game.places.filter(place => place.state === "guarded" && far(place) < 900).sort((a, b) => far(a) - far(b))[0];
      if (at !== game.at) { game.at = at; if (at) Battle.muster(battle, at.camp, at); else Battle.dismiss(battle); }
      // Wounds close slowly on the road and quickly at home.
      const rate = near(king, HOME, NEAR_HOME) ? .2 : .025;
      for (const unit of battle.units) if (unit.side === "squad") unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * rate * dt);
    }
    updateHome();
    if (game.news.length && !battle.engaged && card.hidden && battle.time >= game.news[0].at) showNews(game.news.shift());
    for (const place of game.places) if (place.state === "building" && battle.time >= place.readyAt) open(place);
    for (const fox of game.villagers) {
      if (battle.time < fox.restUntil) { fox.step = 0; continue; }
      const aim = fox.out ? fox.to : fox.from, away = Math.hypot(aim.x - fox.x, aim.y - fox.y), step = Math.min(away, 62 * dt);
      if (away < 1) { fox.restUntil = battle.time + (fox.out ? 3.2 : .8); fox.out = !fox.out; continue; }
      fox.x += (aim.x - fox.x) / away * step; fox.y += (aim.y - fox.y) / away * step; fox.step += step * .16;
      if (Math.abs(aim.x - fox.x) > 2) fox.facing = Math.sign(aim.x - fox.x);
    }
    const walkers = [king, ...battle.units.filter(unit => unit.side === "squad")];
    for (const crate of game.crates) if (!crate.smashedAt && walkers.some(unit => near(unit, crate, 38))) {
      crate.smashedAt = battle.time; game.food += CRATE_FOOD;
      battle.events.push({ kind: "say", x: crate.x, y: crate.y + 20, text: `+${CRATE_FOOD} food`, tone: "best" });
    }
    game.crates = game.crates.filter(crate => !crate.smashedAt || battle.time < crate.smashedAt + 1.5);
    // Trees and the town hall are solid.
    for (const block of [...blocks, ...COTTAGES.slice(0, winsOf(game.places))]) if (near(block, king, 760)) for (const unit of [king, ...battle.units]) {
      const dx = unit.x - block.x, dy = (unit.y - block.y) * (block.squash ?? 1), away = Math.hypot(dx, dy);
      if (away >= block.r || unit.dash || !battle.engaged && !near(unit, king, 240)) continue; // whoever falls behind cuts through
      unit.x += dx / (away || 1) * (block.r - away); unit.y += dy / (away || 1) * (block.r - away) / (block.squash ?? 1);
    }
  }
  function heard(event) {
    const { at } = game;
    if (event.kind === "fell" && event.unit.side === "squad") game.lost++;
    if (event.kind === "won" && at) {
      at.state = "won"; game.at = null; battle.camp = null; redrawLand(at);
      if (at.extra) { at.state = "worked"; game.food += at.prize; say(`${at.prize} food won back`, "", 3.5); return; }
      if (at.last) { game.endAt = battle.time + 1.6; return; }
      reward(at);
    }
    if (event.kind === "lost") {
      if (at && !at.extra) { at.triedAt = battle.time; game.seen = at.id; }
      game.free = total(game.plan); game.trainAt = battle.time;
      Object.assign(battle.king, { x: HOME.x, y: HOME.y + 95 });
      Battle.dismiss(battle); game.at = null;
      view.x = battle.king.x; view.y = battle.king.y - 40;
      if (at && !at.extra) game.news.push({ fellAt: at, at: battle.time + .4 });
      else say("Your squad fell", "They all come back to you at home.", 5);
    }
  }

  // The land, always the same: a wood around the edge, copses between the paths, and something to smash off to the side.
  const BUSHES = [[-190, 40], [-235, 105], [-150, 120]].map(([x, y]) => ({ kind: "bush", x: HOME.x + x, y: HOME.y + y }));
  const CRATES = [[1469, 2613], [2236, 2704], [2587, 2548], [1118, 2678], [1625, 2236], [2132, 2028], [2769, 2925], [793, 3029], [1170, 1729], [2509, 1534], [546, 1560], [1404, 1118], [2288, 1079], [3055, 988], [650, 936], [3302, 3055], [390, 2275], [2600, 3276]].map(([x, y]) => ({ x, y }));
  const scenery = [...BUSHES, { kind: "hall", x: HOME.x, y: HOME.y }], blocks = [{ x: HOME.x, y: HOME.y - 18, r: 88, squash: 1.7 }];
  const paths = PLACES.filter(place => !place.extra).map(place => place.last ? [[1820, 1430], [1768, 1040], [place.x, place.y + 40]] : [[HOME.x, HOME.y + 60], [(HOME.x + place.x) / 2 + (place.x === HOME.x ? 60 : 0), (HOME.y + place.y) / 2 + 60], [place.x, place.y + 30]]);
  {
    let seed = 11;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const tree = (x, y, solid) => { scenery.push({ kind: "tree", x, y, size: 1.2 + random() * .4 }); if (solid) blocks.push({ x, y: y - 2, r: 24 }); };
    for (let x = -120; x <= FIELD.width + 120; x += 62) for (const [y, way] of [[30, -1], [FIELD.height + 30, 1]]) for (let row = 0; row < 4; row++) tree(x + random() * 34, y + way * row * 54 + random() * 20);
    for (let y = 70; y <= FIELD.height; y += 54) for (let row = 0; row < 4; row++) for (const [x, way] of [[4, -1], [FIELD.width - 4, 1]]) tree(x + way * (row * 58 + random() * 26), y + random() * 24);
    const onPath = (x, y) => paths.some(points => points.some(([ax, ay], i) => {
      const [bx, by] = points[i + 1] ?? [ax, ay], along = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1), 0, 1);
      return Math.hypot(x - ax - (bx - ax) * along, y - ay - (by - ay) * along) < 130;
    }));
    for (let i = 0; i < 80; i++) {
      const cx = 150 + random() * (FIELD.width - 300), cy = 150 + random() * (FIELD.height - 300);
      for (let k = 0; k < 4; k++) {
        const x = cx + (random() - .5) * 170, y = cy + (random() - .5) * 120;
        if (onPath(x, y) || near({ x, y }, HOME, 330) || PLACES.some(place => near({ x, y }, place, place.last ? 460 : place.extra ? 260 : 390)) || CRATES.some(crate => near({ x, y }, crate, 70))) continue;
        tree(x, y, true);
      }
    }
    // The yew woods stand among trees.
    for (let k = 0; k < 16; k++) { const angle = Math.PI * (1.02 + k / 16 * .96); tree(625 + Math.cos(angle) * (250 + k % 3 * 45), 2070 + Math.sin(angle) * (190 + k % 2 * 50), true); }
  }
  // Whose land is whose. Enemy ground is dry and dark behind a black border. Yours is fresh and bright behind a blue one, and it is one land:
  // every place you win is joined to home along its path, and the ground around home widens too.
  const LAND = { mine: { ground: "#c9ec7a", border: "#3f7fd0", solid: "#a9d95c" }, theirs: { ground: "#6b5134", border: "#34323c", solid: "#8a7650" } };
  const LAND_SCALE = .5, SPREAD_SECONDS = 1.8, COTTAGES = [[165, 34], [-158, -84], [172, -112]].map(([x, y]) => ({ kind: "cottage", x: HOME.x + x, y: HOME.y + y, r: 46, squash: 1.7 }));
  const reachOf = place => place.last ? 560 : place.extra ? 235 : 430;
  const isMine = place => place.state !== "guarded", winsOf = places => places.filter(place => isGoal(place) && isMine(place)).length;
  function outlineLand(paint, places, mine, more) {
    const blob = (x, y, r) => { for (let i = 0; i < 9; i++) { const angle = i / 9 * Math.PI * 2, wide = r * (.36 + .07 * Math.sin(i * 2.4 + x)); paint.moveTo(x, y); paint.arc(x + Math.cos(angle) * r * .66, y + Math.sin(angle) * r * .5, wide + more, 0, 7); } paint.moveTo(x, y); paint.ellipse(x, y, r * .7 + more, r * .56 + more, 0, 0, 7); };
    paint.beginPath();
    if (mine) blob(HOME.x, HOME.y + 20, 450 + winsOf(places) * 60);
    for (const place of places) if (isMine(place) === mine) blob(place.x, place.y - 20, reachOf(place));
    paint.fill();
    if (!mine) return;
    paint.lineWidth = 250 + more * 2; paint.lineCap = "round"; paint.beginPath();
    PLACES.filter(place => !place.extra).forEach((place, i) => {
      if (!isMine(places.find(other => other.id === place.id))) return;
      const [a, b, c] = paths[i];
      paint.moveTo(...a); paint.quadraticCurveTo(...b, ...c);
    });
    paint.stroke();
  }
  function paintLand(places, scale, solid = false) {
    const sheet = document.createElement("canvas"), layer = document.createElement("canvas");
    for (const each of [sheet, layer]) { each.width = Math.ceil(FIELD.width * scale); each.height = Math.ceil(FIELD.height * scale); }
    const paint = layer.getContext("2d"), all = sheet.getContext("2d");
    paint.scale(scale, scale);
    for (const mine of [false, true]) {
      const { ground, border, solid: plain } = LAND[mine ? "mine" : "theirs"], edge = solid ? 40 : 5;
      paint.globalCompositeOperation = "source-over"; paint.clearRect(0, 0, FIELD.width, FIELD.height);
      paint.fillStyle = paint.strokeStyle = border; outlineLand(paint, places, mine, edge);
      paint.globalCompositeOperation = "destination-out"; outlineLand(paint, places, mine, 0);
      paint.globalCompositeOperation = "destination-over"; paint.fillStyle = paint.strokeStyle = solid ? plain : ground;
      if (solid) outlineLand(paint, places, mine, 0);
      else {
        // The ground is see-through, so it is laid down on its own first.
        const flat = document.createElement("canvas"); flat.width = layer.width; flat.height = layer.height;
        const wash = flat.getContext("2d"); wash.scale(scale, scale); wash.fillStyle = wash.strokeStyle = ground; outlineLand(wash, places, mine, 0);
        all.globalAlpha = mine ? .5 : .34; all.drawImage(flat, 0, 0); all.globalAlpha = .85;
      }
      // Your land covers theirs where the two meet.
      all.drawImage(layer, 0, 0); all.globalAlpha = 1;
    }
    return sheet;
  }
  let land = null, before = null, spreadFrom = null;
  // Called when a place changes hands: the new color runs out from its middle, once.
  function redrawLand(from) { before = from ? land : null; spreadFrom = from ? { x: from.x, y: from.y - 20, at: battle.time } : null; land = paintLand(game.places, LAND_SCALE); }
  const spreadAt = () => spreadFrom ? (battle.time - spreadFrom.at) / SPREAD_SECONDS * 1500 : Infinity;
  function drawLand() {
    const { left, top, width, height } = view, x = Math.max(0, left), y = Math.max(0, top), w = Math.min(FIELD.width, left + width) - x, h = Math.min(FIELD.height, top + height) - y, reach = spreadAt();
    const lay = sheet => ctx.drawImage(sheet, x * LAND_SCALE, y * LAND_SCALE, w * LAND_SCALE, h * LAND_SCALE, x, y, w, h);
    if (w <= 0 || h <= 0) return;
    if (reach > 1500) { before = spreadFrom = null; lay(land); return; }
    for (const inside of [false, true]) {
      ctx.save(); ctx.beginPath(); ctx.arc(spreadFrom.x, spreadFrom.y, Math.max(1, reach), 0, 7);
      if (inside) ctx.clip(); else { ctx.rect(x, y, w, h); ctx.clip("evenodd"); }
      lay(inside ? land : before); ctx.restore();
    }
  }
  // The whole land at a glance, on the card for a win.
  function drawMap(element) {
    const paint = element.getContext("2d"), scale = element.width / FIELD.width;
    paint.fillStyle = "#7fae4c"; paint.fillRect(0, 0, element.width, element.height);
    paint.drawImage(paintLand(game.places, scale, true), 0, 0);
    paint.save(); paint.translate(HOME.x * scale, HOME.y * scale + 14); paint.scale(.4, .4); if (game.grown) drawVillageHall(paint, false); else drawBuilding(paint, "hall"); paint.restore();
    for (const place of game.places) if (!place.extra) { paint.save(); paint.translate(place.x * scale - 10, place.y * scale + 24); paint.scale(.55, .55); paint.lineJoin = "round"; flagShape(paint, isMine(place) ? COLORS.king.cloth : COLORS.camp.cloth); paint.restore(); }
  }
  const art = new Map();
  function picture(name, draw, scale = 1) {
    if (!art.has(name)) {
      const sprite = document.createElement("canvas"); sprite.width = 600; sprite.height = 600;
      const paint = sprite.getContext("2d");
      paint.translate(300, 480); paint.scale(2.5 * scale, 2.5 * scale); draw(paint);
      art.set(name, sprite);
    }
    return art.get(name);
  }
  const put = (sprite, x, y) => ctx.drawImage(sprite, x - 120, y - 192, 240, 240);
  function flagShape(paint, color) {
    line(paint, ink, 7, [[0, 0], [0, -92]]); line(paint, "#a5713f", 3, [[0, -1], [0, -90]]);
    paint.translate(0, -90); smoothOutlined(paint, color, "M0 0 C12 -5 24 5 40 0 L36 13 L40 26 C24 31 12 21 0 26 Z", 2.4);
  }
  function drawFlag(x, y, color, size = 1) { ctx.save(); ctx.translate(x, y); ctx.scale(size, size); flagShape(ctx, color); ctx.restore(); }
  function drawFighter(paint, type) {
    if (type === "cavalry") Fights.drawRider(paint, { kind: "fox", assignment: type, facing: 1, step: 0, team: COLORS[type] });
    else drawAnimal(paint, { kind: "fox", assignment: type, facing: 1, step: 0, gear: { weapon: { tool: 1 }, armor: { tool: 1 } }, team: COLORS[type] });
  }
  function drawItem(item) {
    const { x, y, kind } = item;
    if (kind === "hall") { put(game.grown ? picture("village hall", paint => drawVillageHall(paint, false), 1.05) : picture("hall", paint => drawBuilding(paint, "hall"), 1.05), x, y); return true; }
    if (kind === "bush") { put(picture("bush", paint => drawBerryBush(paint, true)), x, y); return true; }
    if (kind === "crate") { put(item.smashedAt ? picture("splinters", drawSplinters) : picture("crate", drawCrate), x, y); return true; }
    if (kind === "fox" || kind === "fighter") {
      ctx.save(); ctx.translate(x, y); ctx.scale(.86, .86);
      if (kind === "fox") drawAnimal(ctx, item); else drawFighter(ctx, item.type);
      ctx.restore(); return true;
    }
    if (kind === "boar") { ctx.save(); ctx.translate(x, y); ctx.scale(.7, .7); drawBoar(ctx, { facing: item.facing, step: 0, coat: "#8d6a4e", mane: "#54402f", biteUntil: 0, hurtUntil: 0 }); ctx.restore(); return true; }
    if (kind === "work") {
      const { place } = item;
      if (place.state === "building") ctx.globalAlpha = .35 + .4 * (1 - (place.readyAt - battle.time) / BUILD_SECONDS);
      put(place.id === "farm" ? picture("farm", drawGarden, 1.25) : place.id === "woods" ? picture("lumber", drawLumberCamp, 1.25) : picture("stable", paint => drawBuilding(paint, "cottage"), 1.1), x, y);
      ctx.globalAlpha = 1; return true;
    }
    if (kind === "cottage") { put(picture("cottage", paint => drawBuilding(paint, "cottage"), .95), x, y); return true; }
    if (kind === "banner") { drawFlag(x, y, isMine(item.place) && !(spreadFrom && Math.hypot(x - spreadFrom.x, y - spreadFrom.y) > spreadAt()) ? COLORS.king.cloth : COLORS.camp.cloth, .62); return true; }
    if (kind === "flag") { drawFlag(x, y, item.place.state === "guarded" ? COLORS.camp.cloth : COLORS.king.cloth); return true; }
    return false;
  }
  function itemsOf(place) {
    const { x, y, state } = place;
    if (place.extra) return state === "guarded" ? [{ kind: "tent", x: x - 80, y: y - 100, size: 1 }, ...[[20, -96], [66, -88], [42, -70]].map(([dx, dy]) => ({ kind: "crate", x: x + dx, y: y + dy }))] : [];
    const list = [{ kind: "flag", place, x: x + 150, y: y - 70 }];
    // Small banners along the border say whose land you are about to enter.
    for (const angle of [.12, .3, .7, .88, 1.2, 1.8]) list.push({ kind: "banner", place, x: x + Math.cos(angle * Math.PI) * reachOf(place) * .92, y: y - 20 + Math.sin(angle * Math.PI) * reachOf(place) * .76 });
    if (state === "guarded" || state === "won") {
      for (const dx of place.last ? [-230, -110, 10, 130, 240] : [-105, 15]) list.push({ kind: "tent", x: x + dx, y: y - 118 - Math.abs(dx) % 30, size: 1 });
      list.push({ kind: "campfire", x: x + 70, y: y - 84 });
    } else list.push({ kind: "work", place, x: x + 20, y: y - 70 });
    if (place.id === "meadow") for (const [dx, dy, facing] of [[-230, -40, 1], [255, 10, -1], [225, -130, 1]]) list.push({ kind: "boar", x: x + dx, y: y + dy, facing });
    return list;
  }
  function under() {
    const { left, top, width, height } = view;
    drawLand();
    ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = "#cbb679"; ctx.lineWidth = 46; ctx.globalAlpha = .75;
    ctx.beginPath();
    for (const [a, b, c] of paths) { ctx.moveTo(...a); ctx.quadraticCurveTo(...b, ...c); }
    ctx.stroke(); ctx.globalAlpha = 1;
    for (const place of game.places) if (place.x > left - 400 && place.x < left + width + 400 && place.y > top - 400 && place.y < top + height + 400) {
      if (place.id === "farm") for (let i = 0; i < 6; i++) {
        const y = place.y - 6 + i * 23;
        smoothLine(ctx, "#a9793f", 15, `M${place.x - 205} ${y} L${place.x + 205} ${y}`);
        for (let x = place.x - 196; x < place.x + 200; x += 28) line(ctx, "#e2b84a", 4, [[x, y + 2], [x + 2, y - 9]]);
      } else ellipse(ctx, place.x, place.y - 10, place.last ? 330 : place.extra ? 150 : 225, place.last ? 170 : place.extra ? 80 : 125, "#c9b27a88");
    }
  }
  // Names over the places in sight, and at the edge of the screen the way to those that are not.
  function over() {
    const { left, top, width, height, zoom } = view, unit = 1 / zoom, middle = { x: left + width / 2, y: top + height / 2 };
    ctx.textAlign = "center"; ctx.lineJoin = "round";
    const label = (text, x, y, size, color) => { ctx.font = `800 ${size}px Nunito, system-ui, sans-serif`; ctx.lineWidth = 5; ctx.strokeStyle = "#493524"; ctx.fillStyle = color; ctx.strokeText(text, x, y); ctx.fillText(text, x, y); };
    const home = { x: HOME.x, y: HOME.y, home: true }, targets = battle.engaged ? [] : [...game.places.filter(place => !place.extra && place.state === "guarded"), home];
    for (const place of game.places) if (!battle.engaged && place.x > left - 100 && place.x < left + width + 100 && place.y > top && place.y < top + height + 200) {
      if (!place.extra || place.state === "guarded") label(place.name, place.x + 20, place.y - 212, 21, "#fff6de");
      if (place.extra && place.state === "guarded") label(`Holds: ${place.gives.toLowerCase()}`, place.x + 20, place.y - 190, 16, "#ffdf6b");
    }
    const box = { left: left + 34 * unit, right: left + width - 34 * unit, top: top + (scout.hidden || width * zoom > 700 ? 130 : scout.offsetTop + scout.offsetHeight + 40) * unit, bottom: top + height - 100 * unit };
    for (const target of targets) {
      if (target.x > box.left - 20 && target.x < box.right + 20 && target.y > box.top && target.y < box.bottom + 60) continue;
      const dx = target.x - middle.x, dy = target.y - 60 - middle.y, share = Math.min(dx ? (dx > 0 ? box.right - middle.x : middle.x - box.left) / Math.abs(dx) : 9, dy ? (dy > 0 ? box.bottom - middle.y : middle.y - box.top) / Math.abs(dy) : 9);
      const x = middle.x + dx * share, y = middle.y + dy * share, angle = Math.atan2(dy, dx), size = 23 * unit;
      ctx.save(); ctx.translate(x, y);
      ctx.save(); ctx.rotate(angle); ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(size * 1.5, 0); ctx.lineTo(size * .7, -size * .75); ctx.lineTo(size * .7, size * .75); ctx.fill(); ctx.restore();
      ellipse(ctx, 0, 0, size + 2.5 * unit, size + 2.5 * unit, ink); ellipse(ctx, 0, 0, size, size, target.home ? "#b9d6f2" : target.last ? "#d98f7a" : "#f3e2b8");
      const icon = iconOf(target);
      ctx.drawImage(icon, -size * .85, -size * .85, size * 1.7, size * 1.7);
      ctx.restore();
    }
  }
  const icons = new Map();
  function iconOf(target) {
    const name = target.home ? "home" : target.id;
    if (!icons.has(name)) {
      const icon = document.createElement("canvas");
      if (target.unlocks) troopFace(icon, target.unlocks); else if (target.last) foeFace(icon, "rat");
      else {
        icon.width = icon.height = 132;
        const paint = icon.getContext("2d");
        if (target.home) { paint.translate(66, 104); paint.scale(.78, .78); drawBuilding(paint, "hall"); }
        else { paint.translate(66, 98); paint.scale(.85, .85); drawGarden(paint); }
      }
      icons.set(name, icon);
    }
    return icons.get(name);
  }

  let shown = "";
  function refresh() {
    const squad = battle.units.filter(unit => unit.side === "squad").length, foes = Object.keys(battle.camp?.foes ?? {}), free = game.room - total(game.plan);
    const ahead = !battle.engaged && !near(battle.king, HOME, NEAR_HOME) && game.at && (!game.at.extra || near(battle.king, game.at, 560)) ? game.at : null;
    const strip = battle.engaged ? foes.map(type => [type, battle.units.filter(unit => unit.side === "camp" && unit.type === type).length]) : [];
    const now = JSON.stringify([Math.floor(game.food), squad, game.waiting.length, game.room, free, ahead?.id, ahead?.triedAt, strip, battle.engaged, goalText()]);
    if (now === shown) return;
    shown = now;
    $(".food").textContent = Math.floor(game.food);
    $(".fighters").textContent = `${squad} of ${game.room} fighters` + (game.waiting.length ? `, ${game.waiting.length} at home` : "");
    goal.textContent = goalText();
    $("[data-do=retreat]").hidden = !battle.engaged;
    $("[data-do=squad]").innerHTML = free ? `Squad<b>+${free}</b>` : "Squad";
    $("[data-do=squad]").hidden = battle.engaged;
    theirs.hidden = !strip.length; goal.hidden = Boolean(strip.length || ahead); scout.hidden = !ahead;
    if (ahead) scout.replaceChildren(...guardsOf(ahead));
    theirs.replaceChildren(...strip.map(([type, count]) => { const item = document.createElement("span"), art = document.createElement("canvas"), number = document.createElement("b"); foeFace(art, type); number.textContent = count; item.classList.toggle("gone", !count); item.append(art, number); return item; }));
  }
  // Who stands at a place, large enough to read at a glance, and what it is worth.
  function guardsOf(place) {
    const title = document.createElement("h2"), list = document.createElement("ul"), prize = document.createElement("p");
    title.textContent = place.name;
    list.replaceChildren(...Object.entries(place.camp.foes).map(([type, count]) => {
      const item = document.createElement("li"), art = document.createElement("canvas"), number = document.createElement("b"), name = document.createElement("small");
      foeFace(art, type); number.textContent = count; name.textContent = FOES[type].name; item.append(art, number, name);
      return item;
    }));
    prize.className = "prize";
    if (place.last) prize.textContent = "Beat them to win the land";
    else {
      prize.textContent = `You win ${place.gives}${place.unlocks ? ", and can train more" : ""}`;
      for (const type of Object.keys(place.brings ?? {}).reverse()) { const art = document.createElement("canvas"); troopFace(art, type); prize.prepend(art); }
    }
    if (!place.triedAt) return [title, list, prize];
    const tip = document.createElement("p");
    tip.className = "guards-tip"; tip.textContent = tipFor(place);
    return [title, list, prize, tip];
  }
  function showSquad() {
    if (sheet.hidden && game.at && !game.at.extra) game.seen = game.at.id;
    sheet.hidden = false;
    const guarded = game.places.filter(place => !place.extra && place.state === "guarded");
    if (!guarded.some(place => place.id === game.seen)) game.seen = guarded[0]?.id;
    $(".land-sheet .camp-card").hidden = !guarded.length;
    if (guarded.length) {
      $(".camp-tabs").replaceChildren(...guarded.map(place => {
        const tab = document.createElement("button");
        tab.type = "button"; tab.textContent = place.name; tab.setAttribute("aria-pressed", place.id === game.seen);
        tab.addEventListener("click", () => { game.seen = place.id; showSquad(); });
        return tab;
      }));
      $(".guards").replaceChildren(...guardsOf(placeOf(game.seen)).slice(1));
    }
    const full = total(game.plan) >= game.room;
    $(".squad-card h2 b").textContent = `${total(game.plan)} of ${game.room}`;
    $(".squad-card p").textContent = `Swapping is free, at the town hall. A new fighter costs ${FIGHTER_FOOD} food.`;
    $(".squad-card ul").replaceChildren(...Object.entries(TROOPS).map(([job, { name, one, job: does }]) => {
      const row = document.createElement("li"), face = document.createElement("canvas"), text = document.createElement("span"), open = game.unlocked.has(job);
      row.dataset.job = job; row.classList.toggle("locked", !open);
      troopFace(face, job);
      text.innerHTML = `<strong>${name}</strong><small>${open ? does : `Win the ${PLACES.find(place => place.unlocks === job).name.toLowerCase()} to have these.`}</small>`;
      row.append(face, text);
      if (open) {
        const steps = document.createElement("span");
        steps.className = "steps";
        steps.innerHTML = `<button type="button" aria-label="One ${one} fewer"${game.plan[job] ? "" : " disabled"}>−</button><b>${game.plan[job]}</b><button type="button" aria-label="One ${one} more"${full ? " disabled" : ""}>+</button>`;
        const [less, more] = steps.querySelectorAll("button");
        less.addEventListener("click", () => { game.plan[job]--; showSquad(); });
        more.addEventListener("click", () => { game.plan[job]++; showSquad(); });
        row.append(steps);
      }
      return row;
    }));
  }
  root.addEventListener("click", event => {
    const what = event.target.closest("[data-do]")?.dataset.do;
    if (what === "squad") showSquad();
    if (what === "done") sheet.hidden = true;
    if (what === "retreat") { battle.order = "retreat"; say("Walk away from them", "Your squad follows you.", 3); }
    if (what === "settle") { card.hidden = true; if (card.place) settle(card.place); else showSquad(); }
    if (what === "stay") end.hidden = true;
    if (what === "again") start();
  });
  function showEnd() {
    const minutes = Math.round(battle.time / 60);
    $(".land-end .practice-sum").textContent = `It took ${minutes} ${minutes === 1 ? "minute" : "minutes"}, and ${game.lost} of your fighters fell on the way.`;
    end.hidden = false; game.endAt = 0;
  }

  const walkKing = Fights.stick(root, pad, () => battle), dt = Battle.STEP;
  const draw = seconds => Fights.draw(battle, seconds, { scenery: [...scenery, ...COTTAGES.slice(0, winsOf(game.places)), ...game.crates, ...game.places.flatMap(itemsOf), ...game.villagers, ...game.waiting], across: FIELD.width + 160, ahead: 40 - battle.king.heading.y * 90, drawItem, under, over });
  let last = performance.now(), owed = 0;
  function advance(seconds) {
    owed += Math.abs(seconds - dt) < .004 ? dt : seconds;
    for (; owed > dt - 1e-6; owed -= dt) {
      walkKing(battle.king, battle.field, dt);
      Battle.step(battle, dt);
      villageTime = battle.time;
      Fights.effects(battle, heard); // first, as a place just won must not be mistaken for the next one
      update(dt);
      if (!toast.hidden && battle.time > toastUntil) toast.hidden = true;
      if (game.endAt && battle.time > game.endAt) showEnd();
    }
  }
  function show(now) {
    const seconds = clamp((now - last) / 1000, 0, .1);
    last = now;
    if (!document.hidden) { if (sheet.hidden && end.hidden && card.hidden) advance(seconds); refresh(); draw(seconds); }
    requestAnimationFrame(show);
  }
  {
    const berries = $(".berries"), paint = berries.getContext("2d");
    berries.width = berries.height = 132; paint.translate(66, 92); paint.scale(1.8, 1.8); drawBerryBush(paint, true);
  }
  window.land = { get battle() { return battle; }, get game() { return game; }, advance, draw, view, settle, start };
  start();
  requestAnimationFrame(show);
})();
