// The first land: walk out from a small home with a squad of your choice, win three guarded places, put villagers to work on them once,
// grow into a Village and beat the first rat camp. Fights follow battle.js and look as in fights.js, and the art comes from game.js.
// The page around this has data-land on its root element, so the village itself never starts. Numbers are balance guesses.
(() => {
  const { TROOPS, FOES, COLORS, view, troopFace, foeFace } = Fights;
  const FIELD = { width: 3640, height: 3510 }, HOME = { x: 1820, y: 2900 };
  const FIGHTER_FOOD = 8, TRAIN_SECONDS = 2.5, NEAR_HOME = 330, CRATE_FOOD = 8, BUSH_FOOD = .4, FARM_FOOD = .8, BUILD_SECONDS = 12;
  const PLACES = [
    { id: "farm", name: "Farmland", gives: "4 more fighters", thanks: "Food comes in faster too. Pick your new fighters under Squad.", room: 4, x: 3000, y: 2130, job: "food",
      camp: { foes: { rat: 25, ratSlinger: 2 }, width: 8, notice: 320, trickle: .1 } },
    { id: "meadow", name: "Boar meadow", gives: "Cavalry", thanks: "Swap some fighters for riders under Squad.", unlocks: "cavalry", x: 1820, y: 1600, job: "food",
      camp: { foes: { charger: 7, slinger: 2 }, width: 6, notice: 330 } },
    { id: "woods", name: "Yew woods", gives: "Archers", thanks: "Swap some fighters for archers under Squad.", unlocks: "archer", x: 625, y: 2080, job: "wood",
      camp: { foes: { shield: 4, axe: 2, bowman: 2 }, width: 4, notice: 310, advance: 40 } },
    { id: "camp", name: "Rat camp", last: true, x: 1820, y: 545,
      camp: { foes: { rat: 32, ratSlinger: 5, charger: 6 }, width: 11, notice: 340, trickle: .09 } },
    // Off the paths, and not on the list of goals.
    { id: "supplies 1", name: "Stolen supplies", extra: true, food: 25, x: 1150, y: 3170, camp: { foes: { rat: 7 }, width: 4, notice: 300, trickle: .1 } },
    { id: "supplies 2", name: "Stolen supplies", extra: true, food: 35, x: 2560, y: 3060, camp: { foes: { rat: 11, ratSlinger: 1 }, width: 5, notice: 300, trickle: .1 } },
    { id: "supplies 3", name: "Stolen supplies", extra: true, food: 50, x: 900, y: 1120, camp: { foes: { charger: 4, slinger: 2 }, width: 4, notice: 320 } },
    { id: "supplies 4", name: "Stolen supplies", extra: true, food: 60, x: 2740, y: 1200, camp: { foes: { shield: 3, axe: 2, bowman: 1 }, width: 4, notice: 300, advance: 40 } },
  ].map(place => place.extra ? { ...place, gives: `${place.food} food` } : place);

  const root = document.createElement("main");
  root.className = "practice land";
  root.innerHTML = `
    <div class="practice-field"></div>
    <div class="practice-pad" aria-label="Drag to walk the King"></div>
    <div class="land-bar"><span class="side"><canvas class="berries"></canvas><b class="food"></b><span class="fighters"></span></span></div>
    <p class="land-goal"></p>
    <div class="side theirs land-foes" hidden></div>
    <p class="land-toast" role="status" hidden></p>
    <div class="land-orders"><button class="button" type="button" data-do="squad">Squad</button><button class="button" type="button" data-do="retreat" hidden>Retreat</button><button class="button go" type="button" data-do="settle" hidden>Put 2 villagers to work</button></div>
    <section class="land-sheet" aria-label="Your squad" hidden><div><div class="squad-card"><h2>Your squad <b></b></h2><ul></ul><p></p><button class="button go" type="button" data-do="done">Done</button></div></div></section>
    <section class="practice-result land-end" hidden><h2>The rat camp is beaten</h2><p class="practice-sum"></p><p class="practice-tip">This is where the preview ends. In the full game, more land would open up from here.</p><div class="button-row"><button class="button" type="button" data-do="stay">Keep walking</button><button class="button go" type="button" data-do="again">Start over</button></div></section>`;
  document.body.append(root);
  const $ = selector => root.querySelector(selector);
  const goal = $(".land-goal"), toast = $(".land-toast"), sheet = $(".land-sheet"), end = $(".land-end"), theirs = $(".side.theirs"), pad = $(".practice-pad");
  $(".practice-field").append(canvas);

  let battle, game, toastUntil = 0;
  const isGoal = place => !place.last && !place.extra;
  const total = mix => Object.values(mix).reduce((sum, count) => sum + count, 0);
  const placeOf = id => game.places.find(place => place.id === id);
  const near = (a, b, far) => Math.hypot(a.x - b.x, a.y - b.y) < far;
  function start() {
    battle = Battle.createLand(FIELD, { x: HOME.x, y: HOME.y + 95 }, Math.floor(Math.random() * 1e9));
    game = { food: 20, room: 8, plan: { swordsman: 4, spearman: 4, archer: 0, cavalry: 0 }, unlocked: new Set(["swordsman", "spearman"]), grown: 0, trainAt: 0, lost: 0, waiting: [],
      places: PLACES.map(place => ({ ...place, state: "guarded" })), at: null, villagers: [], crates: CRATES.map(crate => ({ ...crate, kind: "crate" })) };
    for (const type of ["swordsman", "spearman"]) for (let i = 0; i < 4; i++) Battle.recruit(battle, type, { x: HOME.x - 70 + i * 45, y: HOME.y + (type === "swordsman" ? 80 : 125) });
    for (const [i, bush] of BUSHES.entries()) game.villagers.push(villager(HOME, bush, "food", i));
    Fights.clear();
    view.x = battle.king.x; view.y = battle.king.y - 40;
    end.hidden = sheet.hidden = toast.hidden = true;
    battle.king.heading.y = -1;
  }
  const villager = (from, to, job, i) => ({ kind: "fox", assignment: job, facing: 1, step: 0, x: to.x + 26, y: to.y + 12, from: { x: from.x + (i - 1) * 30, y: from.y + 34 }, to: { x: to.x + 26, y: to.y + 12 }, restUntil: i * 1.3, out: false });

  function say(title, text = "", seconds = 4.5) {
    toast.innerHTML = "<strong></strong><span></span>";
    toast.firstChild.textContent = title; toast.lastChild.textContent = text;
    toast.hidden = false; toastUntil = battle.time + seconds;
  }
  function goalText() {
    const left = game.places.filter(place => isGoal(place) && place.state !== "worked"), freed = game.places.find(place => place.state === "won" && isGoal(place));
    if (placeOf("camp").state === "won") return "The land is yours.";
    if (freed) return `Put villagers to work at the ${freed.name.toLowerCase()}.`;
    if (left.length === 3) return "Win one of the three places near home.";
    if (left.length) return `${left.length} more ${left.length === 1 ? "place" : "places"} to grow into a Village.`;
    return "Beat the rat camp in the north.";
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
    if (!missing || squad.length + game.waiting.length >= total(game.plan) || game.food < FIGHTER_FOOD || battle.time < game.trainAt) return;
    game.food -= FIGHTER_FOOD; game.trainAt = battle.time + TRAIN_SECONDS;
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
    if (place.unlocks) game.unlocked.add(place.unlocks);
    game.room += place.room ?? 0;
    if (game.places.every(other => !isGoal(other) || other.state === "worked")) { game.grown = 1; game.room += 4; say("Your home is a Village now", `There is room for 4 more fighters. ${place.unlocks ? `${place.gives} can join your squad.` : place.thanks}`, 7); }
    else say(`${place.name}: ${place.gives.toLowerCase()}`, place.thanks, 6);
  }

  function update(dt) {
    const { king } = battle;
    game.food += (BUSH_FOOD + (placeOf("farm").state === "worked" ? FARM_FOOD : 0)) * dt;
    if (!battle.engaged) {
      const far = place => Math.hypot(place.x - king.x, place.y - king.y), at = game.places.filter(place => place.state === "guarded" && far(place) < 900).sort((a, b) => far(a) - far(b))[0];
      if (at !== game.at) { game.at = at; if (at) Battle.muster(battle, at.camp, at); else Battle.dismiss(battle); }
      // Wounds close slowly on the road and quickly at home.
      const rate = near(king, HOME, NEAR_HOME) ? .2 : .025;
      for (const unit of battle.units) if (unit.side === "squad") unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * rate * dt);
    }
    updateHome();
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
    for (const block of blocks) if (near(block, king, 760)) for (const unit of [king, ...battle.units]) {
      const dx = unit.x - block.x, dy = (unit.y - block.y) * (block.squash ?? 1), away = Math.hypot(dx, dy);
      if (away >= block.r || unit.dash || !battle.engaged && !near(unit, king, 240)) continue; // whoever falls behind cuts through
      unit.x += dx / (away || 1) * (block.r - away); unit.y += dy / (away || 1) * (block.r - away) / (block.squash ?? 1);
    }
  }
  function heard(event) {
    const { at } = game;
    if (event.kind === "fell" && event.unit.side === "squad") game.lost++;
    if (event.kind === "won" && at) {
      at.state = "won"; game.at = null; battle.camp = null;
      if (at.extra) { at.state = "worked"; game.food += at.food; say(`${at.food} food won back`, "", 3.5); return; }
      if (at.last) { game.endAt = battle.time + 1.6; return; }
      say(`${at.name} is yours`, "You freed 2 villagers here.", 5);
    }
    if (event.kind === "lost") {
      Object.assign(battle.king, { x: HOME.x, y: HOME.y + 95 });
      Battle.dismiss(battle); game.at = null;
      view.x = battle.king.x; view.y = battle.king.y - 40;
      say("Your squad fell", "You are back home, where new fighters train. A different squad may do better.", 7);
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
  function drawFlag(x, y, color) {
    line(ctx, ink, 7, [[x, y], [x, y - 92]]); line(ctx, "#a5713f", 3, [[x, y - 1], [x, y - 90]]);
    ctx.save(); ctx.translate(x, y - 90); smoothOutlined(ctx, color, "M0 0 C12 -5 24 5 40 0 L36 13 L40 26 C24 31 12 21 0 26 Z", 2.4); ctx.restore();
  }
  function drawItem(item) {
    const { x, y, kind } = item;
    if (kind === "hall") { put(game.grown ? picture("village hall", paint => drawVillageHall(paint, false), 1.05) : picture("hall", paint => drawBuilding(paint, "hall"), 1.05), x, y); return true; }
    if (kind === "bush") { put(picture("bush", paint => drawBerryBush(paint, true)), x, y); return true; }
    if (kind === "crate") { put(item.smashedAt ? picture("splinters", drawSplinters) : picture("crate", drawCrate), x, y); return true; }
    if (kind === "fox" || kind === "fighter") {
      ctx.save(); ctx.translate(x, y); ctx.scale(.86, .86);
      if (kind === "fox") drawAnimal(ctx, item); else if (item.type === "cavalry") Fights.drawRider(ctx, { kind: "fox", assignment: "cavalry", facing: 1, step: 0, team: COLORS.cavalry });
      else drawAnimal(ctx, { kind: "fox", assignment: item.type, facing: 1, step: 0, gear: { weapon: { tool: 1 }, armor: { tool: 1 } }, team: COLORS[item.type] });
      ctx.restore(); return true;
    }
    if (kind === "boar") { ctx.save(); ctx.translate(x, y); ctx.scale(.7, .7); drawBoar(ctx, { facing: item.facing, step: 0, coat: "#8d6a4e", mane: "#54402f", biteUntil: 0, hurtUntil: 0 }); ctx.restore(); return true; }
    if (kind === "work") {
      const { place } = item;
      if (place.state === "building") ctx.globalAlpha = .35 + .4 * (1 - (place.readyAt - battle.time) / BUILD_SECONDS);
      put(place.id === "farm" ? picture("farm", drawGarden, 1.25) : place.id === "woods" ? picture("lumber", drawLumberCamp, 1.25) : picture("stable", paint => drawBuilding(paint, "cottage"), 1.1), x, y);
      ctx.globalAlpha = 1; return true;
    }
    if (kind === "flag") { drawFlag(x, y, item.place.state === "guarded" ? COLORS.camp.cloth : COLORS.king.cloth); return true; }
    return false;
  }
  function itemsOf(place) {
    const { x, y, state } = place;
    if (place.extra) return state === "guarded" ? [{ kind: "tent", x: x - 80, y: y - 100, size: 1 }, ...[[20, -96], [66, -88], [42, -70]].map(([dx, dy]) => ({ kind: "crate", x: x + dx, y: y + dy }))] : [];
    const list = [{ kind: "flag", place, x: x + 150, y: y - 70 }];
    if (state === "guarded" || state === "won") {
      for (const dx of place.last ? [-230, -110, 10, 130, 240] : [-105, 15]) list.push({ kind: "tent", x: x + dx, y: y - 118 - Math.abs(dx) % 30, size: 1 });
      list.push({ kind: "campfire", x: x + 70, y: y - 84 });
    } else list.push({ kind: "work", place, x: x + 20, y: y - 70 });
    if (place.id === "meadow") for (const [dx, dy, facing] of [[-230, -40, 1], [255, 10, -1], [225, -130, 1]]) list.push({ kind: "boar", x: x + dx, y: y + dy, facing });
    return list;
  }
  function under() {
    const { left, top, width, height } = view;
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
    const home = { x: HOME.x, y: HOME.y, home: true }, targets = battle.engaged ? [] : [...game.places.filter(place => !place.extra && !["worked", "building"].includes(place.state) && !(place.last && place.state === "won")), home];
    for (const place of game.places) if (!battle.engaged && place.x > left - 100 && place.x < left + width + 100 && place.y > top && place.y < top + height + 200) {
      if (!place.extra || place.state === "guarded") label(place.name, place.x + 20, place.y - 212, 21, "#fff6de");
      if (place.gives && place.state === "guarded") label(`Gives: ${place.gives.toLowerCase()}`, place.x + 20, place.y - 190, 16, "#ffdf6b");
    }
    const box = { left: left + 34 * unit, right: left + width - 34 * unit, top: top + 130 * unit, bottom: top + height - 100 * unit };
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
    const won = game.places.find(place => place.state === "won" && isGoal(place) && near(battle.king, place, 420));
    const strip = game.at && (battle.engaged || near(battle.king, game.at, 600)) ? foes.map(type => [type, battle.units.filter(unit => unit.side === "camp" && unit.type === type).length]) : [];
    const now = JSON.stringify([Math.floor(game.food), squad, game.waiting.length, game.room, free, won?.id, strip, battle.engaged, goalText()]);
    if (now === shown) return;
    shown = now;
    $(".food").textContent = Math.floor(game.food);
    $(".fighters").textContent = `${squad} of ${game.room} fighters` + (game.waiting.length ? `, ${game.waiting.length} at home` : "");
    goal.textContent = goalText();
    $("[data-do=retreat]").hidden = !battle.engaged; $("[data-do=settle]").hidden = !won || battle.engaged;
    $("[data-do=squad]").innerHTML = free ? `Squad<b>+${free}</b>` : "Squad";
    $("[data-do=squad]").hidden = battle.engaged;
    theirs.hidden = !strip.length; goal.hidden = Boolean(strip.length);
    theirs.replaceChildren(...strip.map(([type, count]) => { const item = document.createElement("span"), art = document.createElement("canvas"), number = document.createElement("b"); foeFace(art, type); number.textContent = count; item.classList.toggle("gone", !count); item.append(art, number); return item; }));
  }
  function showSquad() {
    sheet.hidden = false;
    const full = total(game.plan) >= game.room;
    $(".land-sheet h2 b").textContent = `${total(game.plan)} of ${game.room}`;
    $(".land-sheet p").textContent = `Swapping is free and happens at the town hall. Each new fighter costs ${FIGHTER_FOOD} food.`;
    $(".land-sheet ul").replaceChildren(...Object.entries(TROOPS).map(([job, { name, one, job: does }]) => {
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
    if (what === "settle") settle(game.places.find(place => place.state === "won" && isGoal(place) && near(battle.king, place, 420)));
    if (what === "stay") end.hidden = true;
    if (what === "again") start();
  });
  function showEnd() {
    const minutes = Math.round(battle.time / 60);
    $(".land-end .practice-sum").textContent = `It took ${minutes} ${minutes === 1 ? "minute" : "minutes"}, and ${game.lost} of your fighters fell on the way.`;
    end.hidden = false; game.endAt = 0;
  }

  const walkKing = Fights.stick(root, pad, () => battle), dt = Battle.STEP;
  const draw = seconds => Fights.draw(battle, seconds, { scenery: [...scenery, ...game.crates, ...game.places.flatMap(itemsOf), ...game.villagers, ...game.waiting], across: FIELD.width + 160, ahead: 40 - battle.king.heading.y * 90, drawItem, under, over });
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
    if (!document.hidden) { if (sheet.hidden && end.hidden) advance(seconds); refresh(); draw(seconds); }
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
