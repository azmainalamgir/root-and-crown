// The practice fights: pick twelve warriors, fight one of three camps, change the squad and try again. The rules are in battle.js,
// and the art comes from game.js. The page around this has data-practice on its root element, so the village itself never starts.
(() => {
  const SQUAD = 12, SAVE = "root-and-crown-practice", SPEED = 208;
  const TROOPS = {
    swordsman: { name: "Swordsmen", one: "swordsman", job: "Tough. Each swing hits up to three. Best against rats." },
    spearman: { name: "Spearmen", one: "spearman", job: "Stop charges and reach past a friend. Best against chargers." },
    archer: { name: "Archers", one: "archer", job: "Shoot from afar. Best against axes, poor against shields." },
    cavalry: { name: "Cavalry", one: "rider", job: "Gallop around to slingers and archers, strike and ride out." },
  };
  const FOES = {
    rat: { name: "rats", job: "Many and weak", look: { kind: "rat" } },
    ratSlinger: { name: "slingers", job: "Throw stones, and are easy to beat up close", look: { kind: "rat", role: "slinger" } },
    charger: { name: "chargers", job: "Run at someone and knock others aside", look: { kind: "raccoon" } },
    slinger: { name: "slingers", job: "Throw stones, and are easy to beat up close", look: { kind: "raccoon", role: "slinger" } },
    shield: { name: "shield bearers", job: "Tough. Arrows do little from the front", look: { kind: "badger", role: "shieldbearer" } },
    axe: { name: "axes", job: "Slow, but hit hard, swordsmen most of all", look: { kind: "badger" } },
    bowman: { name: "archers", job: "Stand behind the shields", look: { kind: "badger", role: "archer" } },
  };
  // One color for each side, worn by everyone on it. Hats, weapons and mounts tell the troops apart.
  const TEAMS = { squad: { name: "ours", cloth: "#3f7fd0", dark: "#27559c", trim: "#f4e7bf" }, camp: { name: "theirs", cloth: "#c93a34", dark: "#7f2028", trim: "#7f2028" } };
  const CAMPS = { rats: "Rat swarm", raccoons: "Raccoon charge", badgers: "Badger wall" };
  const LEVELS = { rat: 1, raccoon: 2, badger: 3 };

  let mix = { swordsman: 3, spearman: 3, archer: 3, cavalry: 3 }, campName = "rats", best = {};
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE));
    if (saved && Object.keys(TROOPS).every(job => Number.isInteger(saved.mix?.[job]))) { mix = saved.mix; best = saved.best ?? {}; if (saved.campName in CAMPS) campName = saved.campName; }
  } catch { /* storage is blocked: nothing is remembered */ }
  const save = () => { try { localStorage.setItem(SAVE, JSON.stringify({ mix, campName, best })); } catch { /* as above */ } };
  const total = () => Object.values(mix).reduce((sum, count) => sum + count, 0);

  const root = document.createElement("main");
  root.className = "practice";
  root.innerHTML = `
    <div class="practice-field"></div>
    <div class="practice-pad" aria-label="Drag to walk the King"></div>
    <div class="practice-top" hidden><span class="side ours"></span><span class="side theirs"></span></div>
    <p class="practice-hint" hidden>Drag to walk up to the camp. Your squad starts the fight.</p>
    <div class="practice-orders" hidden><button class="button" type="button" data-do="order">Retreat</button><button class="button" type="button" data-do="change">Change squad</button></div>
    <section class="practice-pick" aria-label="Choose your squad">
      <div class="camp-tabs" role="group" aria-label="Camps"></div>
      <div class="camp-card"><h2></h2><ul></ul></div>
      <div class="squad-card"><h2>Your squad <b></b></h2><ul></ul></div>
      <button class="button go" type="button" data-do="fight">Fight</button>
    </section>
    <section class="practice-result" hidden aria-live="polite"><h2></h2><p class="practice-sum"></p><ul></ul><p class="practice-tip"></p>
      <div class="button-row"><button class="button" type="button" data-do="again">Same squad</button><button class="button go" type="button" data-do="change">Change squad</button></div></section>`;
  document.body.append(root);
  const $ = selector => root.querySelector(selector);
  const pad = $(".practice-pad"), pick = $(".practice-pick"), result = $(".practice-result"), hint = $(".practice-hint"), topBar = $(".practice-top"), orders = $(".practice-orders");
  $(".practice-field").append(canvas);

  // Where an arm and its weapon are at this moment of a blow. The rules land it at `lands`, and so does the picture.
  function poseOf({ act, stats }) {
    if (!act) return null;
    const { started, lands, ends } = act, before = (villageTime - started) / Math.max(.01, lands - started), after = clamp((villageTime - lands) / (ends - lands), 0, 1);
    const x = Math.cos(act.angle), y = Math.sin(act.angle), tilt = clamp(Math.atan2(y, Math.abs(x)), -1.25, 1.25), ease = part => part * part * (3 - 2 * part);
    if (stats.shoots) return before < 1 ? { pull: ease(clamp(before * 1.15, 0, 1)), hit: 0, ready: ease(clamp(before * 3, 0, 1)), turn: 0, tilt, lunge: 0 }
      : { pull: 0, hit: 1 - after, ready: 1 - ease(after), turn: 0, tilt, lunge: -3 };
    if (before < .62) { const back = ease(clamp(before / .5, 0, 1)); return { pull: back, hit: 0, ready: back, turn: -1, tilt }; }
    if (before < 1) { const go = (before - .62) / .38; return { pull: 1 - go, hit: go, ready: 1, turn: go - 1, tilt }; }
    const rest = ease(clamp((after - .35) / .65, 0, 1));
    return { pull: 0, hit: 1 - rest, ready: 1 - rest, turn: Math.min(1, after / .35), tilt };
  }
  // The path of a blade through the air, for blows that hit several.
  function drawSweep(unit) {
    const { act, stats } = unit, since = act ? villageTime - act.lands : -1;
    if (!act || !stats.clips || since < -.05 || since > .16) return;
    const share = (since + .05) / .21, flip = Math.cos(act.angle) < 0 ? -1 : 1, reach = stats.reach * (unit.type === "axe" ? 1.15 : 1.1);
    ctx.save();
    ctx.translate(unit.x, unit.y - 14); ctx.rotate(act.angle); ctx.scale(1, flip);
    ctx.globalAlpha = (1 - share) * .8;
    ctx.strokeStyle = unit.side === "squad" ? "#fffbe6" : "#ffb59c"; ctx.lineWidth = 8 * (1 - share * .5); ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, 0, reach, -1.25, -1.25 + 2.5 * Math.min(1, share * 1.8)); ctx.stroke();
    ctx.restore();
  }
  function drawRider(paint, unit) {
    const { pose, gallop = 0, step } = unit, phase = step * .28;
    // The boar bounds: front up, then back up, with all four feet off the ground in between.
    const bound = Math.max(0, Math.sin(phase * 2)) * 7 * gallop, rock = Math.sin(phase * 2 + .8) * .12 * gallop;
    paint.save();
    paint.translate(0, -bound);
    paint.rotate((rock - (pose ? pose.hit * .06 : 0)) * unit.facing);
    paint.save();
    paint.scale(.66, .66);
    drawBoar(paint, { facing: unit.facing, step: gallop > .3 ? phase * 2 : step * 1.1, gallops: gallop > .3, coat: "#8d6a4e", mane: "#54402f", biteUntil: 0, hurtUntil: 0 });
    paint.restore();
    const hit = pose?.hit ?? 0, pull = pose?.pull ?? 0;
    paint.translate((-3 + hit * 5 - pull * 3 + gallop * 3) * unit.facing, -25 - bound * .25);
    paint.rotate(gallop * .13 * unit.facing); // the rider leans into it
    paint.scale(.86, .86);
    drawAnimal(paint, { ...unit, step: 0, knock: null, pose: null });
    // The lance is carried upright and comes down for the charge.
    paint.scale(unit.facing, 1);
    const low = Math.max(gallop, pose?.ready ?? 0), along = hit * 16 - pull * 9;
    paint.translate(11, -15);
    paint.rotate(-1.05 * (1 - low) + (pose ? pose.tilt * .8 * pose.ready : (unit.aimTilt ?? 0) * .8 * gallop));
    paint.translate(along, 0);
    smoothLine(paint, ink, 5.4, "M-20 0 L31 0");
    smoothLine(paint, "#b98352", 2.4, "M-20 0 L31 0");
    smoothOutlined(paint, "#dfe6e8", "M29 -4.4 L43 0 L29 4.4 Z", 1.6);
    paint.translate(-along * .5, 0);
    ellipse(paint, 0, 0, 4.4, 4.2, ink); ellipse(paint, 0, 0, 2.7, 2.5, "#e9843f");
    paint.restore();
  }
  const drawFoe = (paint, unit) => drawSettler(paint, { level: LEVELS[unit.kind], step: 0, facing: 1, hp: 1, maxHp: 1, team: TEAMS.camp, ...unit });
  // Small pictures for the menus.
  function face(element, draw, scale = 1) {
    const size = 44, density = Math.min(window.devicePixelRatio || 1, 3);
    element.width = element.height = size * density;
    const paint = element.getContext("2d");
    paint.scale(density, density);
    paint.translate(size / 2, size - 5);
    paint.scale(.62 * scale, .62 * scale);
    draw(paint);
  }
  const troopFace = (element, job) => face(element, paint => {
    if (job === "cavalry") { paint.translate(-2, 0); paint.scale(.78, .78); drawRider(paint, { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0, team: TEAMS.squad }); }
    else { paint.translate(-2, 0); drawAnimal(paint, { kind: "fox", assignment: job, facing: 1, step: 0, gear: TIER, team: TEAMS.squad }); }
  });
  const foeFace = (element, type) => face(element, paint => { paint.translate(-3, 0); drawFoe(paint, { ...FOES[type].look }); }, FOES[type].look.kind === "badger" ? .84 : 1);
  const TIER = { weapon: { tool: 1 }, armor: { tool: 1 } };

  function showPick() {
    battle = null;
    pick.hidden = false; result.hidden = topBar.hidden = hint.hidden = orders.hidden = true;
    refreshPick();
    save();
  }
  function refreshPick() {
    $(".camp-tabs").replaceChildren(...Object.entries(CAMPS).map(([name, label]) => {
      const tab = document.createElement("button"), art = document.createElement("canvas");
      tab.type = "button"; tab.setAttribute("aria-pressed", name === campName);
      foeFace(art, Object.keys(Battle.CAMPS[name].foes)[0]);
      const text = document.createElement("strong"), note = document.createElement("small");
      text.textContent = label;
      note.textContent = best[name] ? `Won, ${best[name]} left` : "Not beaten";
      tab.append(art, text, note);
      tab.addEventListener("click", () => { campName = name; showPick(); });
      return tab;
    }));
    $(".camp-card h2").textContent = "Who is there";
    $(".camp-card ul").replaceChildren(...Object.entries(Battle.CAMPS[campName].foes).map(([type, count]) => {
      const row = document.createElement("li"), art = document.createElement("canvas"), text = document.createElement("span");
      foeFace(art, type);
      text.innerHTML = `<strong>${count} ${FOES[type].name}</strong><small>${FOES[type].job}</small>`;
      row.append(art, text);
      return row;
    }));
    const full = total() >= SQUAD;
    $(".squad-card h2 b").textContent = `${total()} of ${SQUAD}`;
    if (!$(".squad-card li")) $(".squad-card ul").replaceChildren(...Object.entries(TROOPS).map(([job, { name, one, job: does }]) => {
      const row = document.createElement("li"), art = document.createElement("canvas"), text = document.createElement("span"), steps = document.createElement("span");
      row.dataset.job = job;
      troopFace(art, job);
      text.innerHTML = `<strong>${name}</strong><small>${does}</small>`;
      steps.className = "steps";
      steps.innerHTML = `<button type="button" aria-label="One ${one} fewer">−</button><b></b><button type="button" aria-label="One ${one} more">+</button>`;
      const [less, more] = steps.querySelectorAll("button");
      less.addEventListener("click", () => { if (mix[job]) { mix[job]--; refreshPick(); save(); } });
      more.addEventListener("click", () => { if (total() < SQUAD) { mix[job]++; refreshPick(); save(); } });
      row.append(art, text, steps);
      return row;
    }));
    for (const row of root.querySelectorAll(".squad-card li")) {
      const [less, more] = row.querySelectorAll("button");
      row.querySelector(".steps b").textContent = mix[row.dataset.job];
      less.disabled = !mix[row.dataset.job]; more.disabled = full;
    }
    const go = $("[data-do=fight]");
    go.disabled = !full;
    go.textContent = full ? "Fight" : `Pick ${SQUAD - total()} more`;
  }

  let battle = null, fading = [], says = [], puffs = [], endedAt = 0, seen = "";
  const view = { x: 0, y: 0, width: 1, height: 1, zoom: 1 };
  function startFight() {
    battle = Battle.create(mix, campName, Math.floor(Math.random() * 1e9));
    fading = []; says = []; puffs = []; endedAt = 0; seen = "";
    pick.hidden = result.hidden = true;
    topBar.hidden = hint.hidden = orders.hidden = false;
    $("[data-do=order]").textContent = "Retreat";
    view.x = battle.king.x; view.y = battle.king.y - 170;
    save();
  }
  // What decided it, in one sentence: whoever felled most of the squad, and what would have helped.
  function tipFor({ tally, result: outcome }) {
    const fell = {};
    for (const job of Battle.JOBS) for (const [foe, count] of Object.entries(tally[job].felledBy)) fell[foe] = (fell[foe] || 0) + count;
    const [worst] = Object.entries(fell).sort((a, b) => b[1] - a[1])[0] ?? [];
    const has = job => mix[job];
    if (!worst) return "Nobody fell. That squad suits this camp.";
    if (outcome === "won" && Battle.JOBS.reduce((sum, job) => sum + tally[job].fell, 0) < 5) return "That squad suits this camp.";
    const tips = {
      rat: has("swordsman") + has("cavalry") < 6 ? "The rats wore you down. More swordsmen would hit several with each swing." : "It was close. A few more swordsmen would help against so many.",
      ratSlinger: "The slingers did the most harm. Cavalry gets to them first.",
      charger: has("spearman") < 5 ? "Chargers did the most harm. Spearmen stop them and hit them hardest." : "Your spears did their part. A few swordsmen beside them would take more of the blows.",
      slinger: "The slingers did the most harm. Cavalry gets to them first.",
      shield: "Your squad wore itself out on the shields. Swordsmen or cavalry get past them sooner.",
      axe: has("archer") < 5 ? "The axes did the most harm. Archers hurt them most, before they arrive." : "The axes reached your archers. A few fighters in front would keep them busy.",
      bowman: has("cavalry") < 3 ? "Their archers did the most harm. Cavalry can ride around to them." : "Their archers did the most harm. Swordsmen in front take arrows better.",
    };
    return (outcome === "won" ? "To lose fewer: " : "") + tips[worst];
  }
  function showResult() {
    const { tally } = battle, won = battle.result === "won", left = battle.units.filter(unit => unit.side === "squad").length, foes = battle.units.filter(unit => unit.side === "camp").length;
    const record = won && left > (best[campName] || 0), before = best[campName];
    if (record) best[campName] = left;
    save();
    result.hidden = false; orders.hidden = hint.hidden = true;
    $(".practice-result h2").textContent = won ? "You won" : "Your squad fell";
    $(".practice-sum").textContent = won ? `${left} of ${total()} left${before && record ? `, your best so far (it was ${before})` : before ? `. Your best is ${best[campName]}` : ""}.` : `${foes} ${foes === 1 ? "enemy was" : "enemies were"} still standing.`;
    $(".practice-result ul").replaceChildren(...Battle.JOBS.filter(job => tally[job].sent).map(job => {
      const row = document.createElement("li"), art = document.createElement("canvas"), text = document.createElement("span");
      troopFace(art, job);
      const all = Battle.JOBS.reduce((sum, other) => sum + tally[other].damage, 0) || 1;
      text.innerHTML = `<strong>${tally[job].sent - tally[job].fell} of ${tally[job].sent} left</strong><small>${Math.round(tally[job].damage / all * 100)}% of damage</small>`;
      row.append(art, text);
      return row;
    }));
    $(".practice-tip").textContent = tipFor(battle);
  }
  root.addEventListener("click", event => {
    const what = event.target.closest("[data-do]")?.dataset.do;
    if (what === "fight" || what === "again") startFight();
    if (what === "change") showPick();
    if (what === "order" && battle) {
      battle.order = battle.order === "follow" ? "retreat" : "follow";
      event.target.textContent = battle.order === "follow" ? "Retreat" : "Attack again";
    }
  });

  // Walking: drag anywhere, or the arrow keys.
  const drag = { id: null, x: 0, y: 0 }, held = new Set();
  const knob = document.createElement("div");
  knob.className = "practice-stick"; knob.hidden = true; knob.innerHTML = "<span></span>";
  root.append(knob);
  pad.addEventListener("pointerdown", event => {
    if (drag.id !== null || !battle) return;
    Object.assign(drag, { id: event.pointerId, left: event.clientX, top: event.clientY, x: 0, y: 0 });
    pad.setPointerCapture(event.pointerId);
    knob.hidden = false; knob.style.left = event.clientX + "px"; knob.style.top = event.clientY + "px"; knob.firstChild.style.transform = "";
  });
  pad.addEventListener("pointermove", event => {
    if (event.pointerId !== drag.id) return;
    const x = event.clientX - drag.left, y = event.clientY - drag.top, far = Math.hypot(x, y), kept = Math.min(1, 45 / (far || 1));
    drag.x = far > 8 ? x / far : 0; drag.y = far > 8 ? y / far : 0;
    knob.firstChild.style.transform = `translate(${x * kept * .6}px, ${y * kept * .6}px)`;
  });
  const letGo = event => { if (event.pointerId === drag.id) { drag.id = null; drag.x = drag.y = 0; knob.hidden = true; } };
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) pad.addEventListener(name, letGo);
  addEventListener("keydown", event => { if (event.code in directions && battle) { held.add(event.code); event.preventDefault(); } });
  addEventListener("keyup", event => held.delete(event.code));
  addEventListener("blur", () => held.clear());
  function walkKing(dt) {
    const { king, field } = battle;
    let { x, y } = drag;
    for (const code of held) { x += directions[code][0]; y += directions[code][1]; }
    const far = Math.hypot(x, y);
    if (!far || battle.result === "lost") { king.step = 0; return; }
    x /= far; y /= far;
    king.x = clamp(king.x + x * SPEED * dt, 40, field.width - 40);
    king.y = clamp(king.y + y * SPEED * dt, 90, field.height - 40);
    // Turning on the spot would swing the whole line around, so the heading follows gradually.
    const { heading } = king, hx = heading.x + (x - heading.x) * Math.min(1, dt * 6), hy = heading.y + (y - heading.y) * Math.min(1, dt * 6), length = Math.hypot(hx, hy);
    if (length > .05) { heading.x = hx / length; heading.y = hy / length; } else { heading.x = x; heading.y = y; }
    if (Math.abs(x) > .2) king.facing = Math.sign(x);
    king.step += SPEED * dt * .1;
  }

  // The field: the woods' own grass, with trees around the edge and the camp's tents behind its fighters.
  const scenery = [];
  {
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let x = -120; x <= 1120; x += 62) for (const [y, deep] of [[20, 5], [1425, 4]]) for (let row = 0; row < deep; row++) scenery.push({ kind: "tree", x: x + random() * 34, y: y + (y < 100 ? -row : row) * 54 + random() * 20, size: 1.2 + random() * .4 });
    for (let y = 60; y <= 1400; y += 52) for (let row = 0; row < 4; row++) for (const side of [-1, 1]) scenery.push({ kind: "tree", x: side < 0 ? 4 - row * 58 - random() * 26 : 996 + row * 58 + random() * 26, y: y + random() * 24, size: 1.2 + random() * .4 });
    for (const [x, y] of [[330, 130], [455, 100], [590, 105], [700, 140]]) scenery.push({ kind: "tent", x, y, size: 1 });
    scenery.push({ kind: "campfire", x: 520, y: 165 });
  }
  const sprites = new Map(), tufts = Array.from({ length: 260 }, (_, i) => [(i * 397) % 1160 - 80, (i * 611) % 1560 - 60]);
  // Plain grass with a few tufts, so that nothing on the ground competes with the fighters.
  function ground(left, top, right, bottom) {
    ctx.fillStyle = "#a3cf5e";
    ctx.fillRect(left, top, right - left, bottom - top);
    for (const [x, y] of tufts) if (x > left - 10 && x < right + 10 && y > top - 10 && y < bottom + 10) line(ctx, "#86b54a", 2, [[x - 5, y - 5], [x - 1, y], [x, y - 7], [x + 2, y], [x + 6, y - 5]]);
  }
  function drawScenery(item) {
    if (item.kind === "campfire") { ctx.save(); ctx.translate(item.x, item.y); drawCampfire(ctx, 1.1); ctx.restore(); return; }
    let sprite = sprites.get(item.kind);
    if (!sprite) {
      sprite = document.createElement("canvas"); sprite.width = 480; sprite.height = 480;
      const paint = sprite.getContext("2d");
      paint.scale(3, 3); paint.translate(80, 130);
      (item.kind === "tree" ? drawTree : drawTent)(paint);
      sprites.set(item.kind, sprite);
    }
    ctx.drawImage(sprite, item.x - 80 * item.size, item.y - 130 * item.size, 160 * item.size, 160 * item.size);
  }

  function drawUnit(unit) {
    ctx.save();
    ctx.translate(unit.x, unit.y);
    ctx.scale(.86, .86); // a little smaller than in the village, so that the rows stay apart on a phone
    if (unit === battle.king) { ellipse(ctx, 0, 2, 23, 9, "#ffe28d"); drawAnimal(ctx, { ...unit, team: TEAMS.squad }); ctx.restore(); return; }
    const ours = unit.side === "squad", { x, y } = knockOffset(unit), pose = poseOf(unit), rides = unit.type === "cavalry";
    const wide = rides ? 27 : 18, high = rides ? 9 : 7;
    ellipse(ctx, 0, 2, wide + 2.5, high + 2, ours ? "#eaf4ff" : "#7d1f1a");
    ellipse(ctx, 0, 2, wide, high, TEAMS[unit.side].cloth);
    if (unit.dash) ctx.rotate(.16 * unit.facing);
    if (rides) { ctx.translate(x, y); drawRider(ctx, { ...unit, pose, team: TEAMS.squad }); }
    else if (ours) drawAnimal(ctx, { ...unit, pose, gear: TIER, team: TEAMS.squad });
    else drawFoe(ctx, { ...unit, pose });
    if (unit.stunnedUntil > villageTime || unit.tiredUntil > villageTime) {
      ctx.font = "800 17px Nunito, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 4; ctx.strokeStyle = ink;
      ctx.fillStyle = unit.stunnedUntil > villageTime ? "#f7cf57" : "#f6ead0";
      const mark = unit.stunnedUntil > villageTime ? "✦ ✦" : "…";
      ctx.strokeText(mark, 0, -74); ctx.fillText(mark, 0, -74);
    }
    if (unit.hp > 0 && unit.hp < unit.maxHp) {
      const high = unit.type === "cavalry" ? -84 : unit.kind === "rat" ? -56 : -68;
      ctx.fillStyle = "#2d211a88"; ctx.fillRect(-16, high, 32, 5);
      ctx.fillStyle = ours ? "#8fd05a" : "#e65050"; ctx.fillRect(-16, high, 32 * unit.hp / unit.maxHp, 5);
    }
    ctx.restore();
  }
  function drawBattle(dt) {
    const wide = canvas.clientWidth, tall = canvas.clientHeight, density = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(wide * density) || canvas.height !== Math.round(tall * density)) { canvas.width = Math.round(wide * density); canvas.height = Math.round(tall * density); }
    const { king, line, field } = battle;
    view.zoom = clamp(Math.min(wide / 1250, tall / 730), .76, 1.4);
    view.width = wide / view.zoom; view.height = tall / view.zoom;
    // In a fight the view settles between the King and his line, so both sides stay on the screen.
    const close = battle.engaged && battle.order === "follow";
    const aimX = close ? king.x * .35 + line.x * .65 : king.x, aimY = close ? (king.y * .3 + line.y * .7) - 20 : king.y - 170, ease = 1 - Math.exp(-dt * 2.6);
    view.x += (aimX - view.x) * ease; view.y += (aimY - view.y) * ease;
    const left = view.width > field.width + 160 ? field.width / 2 - view.width / 2 : clamp(view.x - view.width / 2, -80, field.width + 80 - view.width);
    const top = clamp(view.y - view.height / 2, -60, field.height + 150 - view.height);
    ctx.setTransform(canvas.width / view.width, 0, 0, canvas.height / view.height, 0, 0);
    ctx.translate(-left, -top);
    ground(left, top, left + view.width, top + view.height);
    puffs = puffs.filter(({ at }) => villageTime < at + .45);
    for (const { x, y, at, size } of puffs) { const age = (villageTime - at) / .45; ctx.globalAlpha = (1 - age) * .8; ellipse(ctx, x, y - age * 6, size * (.6 + age), size * .55 * (.6 + age), "#e9dcb4"); ctx.globalAlpha = 1; }
    for (const { windup: ready, act, type, stats, x, y } of battle.units) {
      const windup = ready ?? (type === "axe" && act && !act.landed ? { started: act.started, ends: act.lands } : null);
      if (!windup) continue;
      const share = clamp((villageTime - windup.started) / (windup.ends - windup.started), 0, 1);
      if (stats.charge) { // the way a charger is about to run
        ctx.globalAlpha = .16 + .2 * share;
        ctx.strokeStyle = "#c93b2c"; ctx.lineWidth = 16; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (windup.target.x - x) * share, y + (windup.target.y - y) * share); ctx.stroke();
      } else { ctx.globalAlpha = .12 + .16 * share; ellipse(ctx, x, y, 60, 42, "#c93b2c"); }
      ctx.globalAlpha = 1;
    }
    const inSight = ({ x, y }) => x > left - 90 && x < left + view.width + 90 && y > top - 30 && y < top + view.height + 150;
    fading = fading.filter(({ at }) => villageTime < at + .5);
    const items = [...scenery.filter(inSight), ...battle.units, king, ...fading.map(({ unit, at }) => ({ x: unit.x, y: unit.y, faded: unit, at }))].sort((a, b) => a.y - b.y);
    for (const item of items) {
      if (item.faded) { ctx.globalAlpha = Math.max(0, 1 - (villageTime - item.at) / .5); drawUnit(item.faded); ctx.globalAlpha = 1; }
      else if (item.side || item === king) drawUnit(item); else drawScenery(item);
    }
    for (const unit of battle.units) drawSweep(unit);
    for (const shot of battle.shots) {
      if (shot.stone) { drawSlingStone(ctx, shot.x, shot.y - 24 - Math.sin(Math.PI * Math.min(1, Math.hypot(shot.target.x - shot.x, shot.target.y - shot.y) / shot.reach)) * STONE_ARC); continue; }
      ctx.save(); ctx.translate(shot.x, shot.y - 20); ctx.rotate(Math.atan2(shot.target.y - shot.y, shot.target.x - shot.x));
      line2(shot.from.side === "squad" ? "#efe0ba" : "#d98a6a");
      ctx.restore();
    }
    says = says.filter(({ at }) => villageTime < at + 1.1);
    for (const { x, y, text, tone, at } of says) {
      const age = (villageTime - at) / 1.1, good = tone === "best";
      ctx.globalAlpha = Math.min(1, (1 - age) * 2.5);
      ctx.font = `800 ${good ? 19 : 14}px Nunito, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.lineJoin = "round";
      ctx.lineWidth = good ? 5 : 4; ctx.strokeStyle = "#493524"; ctx.fillStyle = good ? "#ffdf6b" : "#d5dde0";
      ctx.strokeText(text, x, y - 70 - 16 * age); ctx.fillText(text, x, y - 70 - 16 * age);
      ctx.globalAlpha = 1;
    }
  }
  function line2(color) {
    line(ctx, ink, 4, [[-13, 0], [8, 0]]); line(ctx, color, 1.8, [[-13, 0], [8, 0]]);
    smoothOutlined(ctx, "#f6ead0", "M-7 0 L-10 -3.4 L-16 -3.4 L-13.6 0 L-16 3.4 L-10 3.4 Z", 1.5);
    smoothOutlined(ctx, "#dcebf2", "M7 -3.4 L14 0 L7 3.4 Z", 1.5);
  }
  function refreshTop() {
    const count = (side, types) => types.map(type => [type, battle.units.filter(unit => unit.side === side && unit.type === type).length]);
    const ours = count("squad", Battle.JOBS.filter(job => mix[job])), theirs = count("camp", Object.keys(battle.camp.foes));
    const now = JSON.stringify([ours, theirs]);
    if (now === seen) return;
    for (const [selector, list, paintFace] of [[".ours", ours, troopFace], [".theirs", theirs, foeFace]]) {
      const box = $(selector);
      if (!seen) box.replaceChildren(...list.map(([type]) => { const item = document.createElement("span"), art = document.createElement("canvas"); paintFace(art, type); item.append(art, document.createElement("b")); return item; }));
      list.forEach(([, number], i) => { box.children[i].lastChild.textContent = number; box.children[i].classList.toggle("gone", !number); });
    }
    seen = now;
  }

  let last = performance.now();
  // Every fight runs in steps of the same length, so that it goes the same way on a slow phone and on a fast screen.
  const dt = Battle.STEP;
  let owed = 0;
  function advance(seconds) {
    if (!battle) return;
    owed += Math.abs(seconds - dt) < .004 ? dt : seconds;
    for (; owed > dt - 1e-6; owed -= dt) {
      if (!battle.result) { walkKing(dt); Battle.step(battle, dt); }
      else battle.time += dt; // the last ones fade
      villageTime = battle.time;
      for (const unit of battle.units) {
        if (unit.type === "cavalry") {
          unit.gallop = clamp((unit.gallop || 0) + (unit.galloping ? 6 : -5) * dt, 0, 1);
          if (unit.target) { const dx = unit.target.x - unit.x, dy = unit.target.y - unit.y; unit.aimTilt = clamp(Math.atan2(dy, Math.abs(dx)), -1.1, 1.1); }
        }
        // Dust behind whoever gallops or charges.
        if ((unit.galloping || unit.dash) && battle.time > (unit.dustAt || 0)) { unit.dustAt = battle.time + .09; puffs.push({ x: unit.x - Math.cos(unit.look) * 16, y: unit.y - Math.sin(unit.look) * 8 + 2, at: battle.time, size: 9 }); }
      }
      for (const event of battle.events.splice(0)) {
        if (event.kind === "say") says.push({ ...event, at: battle.time });
        if (event.kind === "fell") fading.push({ unit: event.unit, at: battle.time });
        if (event.kind === "hit") for (let i = 0; i < 4; i++) puffs.push({ x: event.x + Math.cos(i * 1.6) * 14, y: event.y + Math.sin(i * 1.6) * 7, at: battle.time, size: 8 });
        if (event.kind === "engaged") hint.hidden = true;
      }
      if (battle.result && !endedAt) endedAt = battle.time;
      if (endedAt && result.hidden && battle.time > endedAt + 1) { showResult(); break; }
    }
  }
  function show(now) {
    const seconds = clamp((now - last) / 1000, 0, .1);
    last = now;
    if (battle && !document.hidden) { advance(result.hidden ? seconds : 0); if (battle) { refreshTop(); drawBattle(seconds); } }
    requestAnimationFrame(show);
  }
  window.practice = { start: startFight, pick: showPick, get battle() { return battle; }, set mix(value) { mix = value; refreshPick(); }, set camp(value) { campName = value; showPick(); }, advance, view, draw: drawBattle };
  showPick();
  requestAnimationFrame(show);
})();
