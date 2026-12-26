// The practice fights: pick twelve warriors, fight one of three camps, change the squad and try again. The rules are in battle.js,
// and the art comes from game.js. The page around this has data-practice on its root element, so the village itself never starts.
(() => {
  const SQUAD = 12, SAVE = "root-and-crown-practice", SPEED = 208;
  const TROOPS = {
    swordsman: { name: "Swordsmen", one: "swordsman", job: "Hold the line. Hit three at once.", color: "#e3b83e" },
    spearman: { name: "Spearmen", one: "spearman", job: "Stop a charge. Reach over the front row.", color: "#6fa6c6" },
    archer: { name: "Archers", one: "archer", job: "Shoot from the back. Shields stop arrows.", color: "#86b567" },
    cavalry: { name: "Cavalry", one: "rider", job: "Ride around to the back. Weak in a crowd.", color: "#c987a8" },
  };
  const FOES = {
    rat: { name: "rats", job: "Come from all sides", look: { kind: "rat" } },
    ratSlinger: { name: "slingers", job: "Throw over your front row", look: { kind: "rat", role: "slinger" } },
    charger: { name: "chargers", job: "Run through your line at whoever is behind it", look: { kind: "raccoon" } },
    slinger: { name: "slingers", job: "Throw over your front row", look: { kind: "raccoon", role: "slinger" } },
    shield: { name: "shield bearers", job: "Stop arrows from the front", look: { kind: "badger", role: "shieldbearer" } },
    axe: { name: "axes", job: "Slow. Break shields and hit several at once", look: { kind: "badger" } },
    bowman: { name: "archers", job: "Shoot farther than yours", look: { kind: "badger", role: "archer" } },
  };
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

  function drawRider(paint, unit) {
    paint.save();
    paint.scale(.66, .66);
    drawBoar(paint, { facing: unit.facing, step: unit.step * 1.1, coat: "#8d6a4e", mane: "#54402f", biteUntil: 0, hurtUntil: 0 });
    paint.restore();
    const lean = unit.attackUntil > villageTime ? Math.sin(Math.PI * (unit.attackUntil - villageTime) / .22) : 0;
    paint.save();
    paint.translate(-3 * unit.facing + lean * 5 * unit.facing, -25);
    paint.scale(.86, .86);
    drawAnimal(paint, { ...unit, step: 0, knock: null });
    // A short lance, held level.
    paint.scale(unit.facing, 1);
    smoothLine(paint, ink, 5.4, `M-8 -12 L${34 + lean * 12} -17`);
    smoothLine(paint, "#b98352", 2.4, `M-8 -12 L${34 + lean * 12} -17`);
    smoothOutlined(paint, "#dfe6e8", `M${33 + lean * 12} -21 L${45 + lean * 12} -18.4 L${33 + lean * 12} -13 Z`, 1.6);
    ellipse(paint, 11, -15, 4.4, 4.2, ink); ellipse(paint, 11, -15, 2.7, 2.5, "#e9843f");
    paint.restore();
  }
  const drawFoe = (paint, unit) => drawSettler(paint, { level: LEVELS[unit.kind], step: 0, facing: 1, hp: 1, maxHp: 1, ...unit });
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
    if (job === "cavalry") { paint.translate(-2, 0); paint.scale(.78, .78); drawRider(paint, { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0 }); }
    else { paint.translate(-2, 0); drawAnimal(paint, { kind: "fox", assignment: job, facing: 1, step: 0, gear: TIER }); }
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

  let battle = null, fading = [], says = [], endedAt = 0, seen = "";
  const view = { x: 0, y: 0, width: 1, height: 1, zoom: 1 };
  function startFight() {
    battle = Battle.create(mix, campName, Math.floor(Math.random() * 1e9));
    fading = []; says = []; endedAt = 0; seen = "";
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
      rat: has("swordsman") < 6 ? "The rats got around your line. More swordsmen would hit several with each swing." : "The rats wore you down while the slingers threw. Someone has to reach the slingers.",
      ratSlinger: "The slingers threw over your front row. Archers or cavalry can reach them.",
      charger: has("spearman") < 4 ? "Charges broke through your line. Spearmen stop them." : "Your spears stopped charges, but there were too many left. Hit chargers while they rest.",
      slinger: "The slingers stood safely at the back. Cavalry can ride around to them.",
      shield: "Your squad wore itself out on the shields. Strike them from behind.",
      axe: has("archer") + has("cavalry") < 5 ? "The axes hit everyone standing close together. Get them from afar or from behind." : "The axes reached your line. A few fighters in front keep them away from your archers.",
      bowman: has("cavalry") < 2 ? "Their archers shot from behind the wall. Cavalry can ride around to them." : "Their archers did the most harm. Swordsmen in front catch arrows.",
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
    if (unit === battle.king) { ellipse(ctx, 0, 2, 23, 9, "#ffe28d"); drawAnimal(ctx, unit); ctx.restore(); return; }
    const ours = unit.side === "squad", { x, y } = knockOffset(unit);
    if (ours) ellipse(ctx, 0, 2, unit.type === "cavalry" ? 27 : 18, unit.type === "cavalry" ? 9 : 7, TROOPS[unit.type].color);
    if (ours) {
      ctx.translate(x, y);
      if (unit.type === "cavalry") drawRider(ctx, unit); else drawAnimal(ctx, { ...unit, knock: null, gear: TIER });
    } else drawFoe(ctx, unit);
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
    for (const { windup, stats, x, y } of battle.units) {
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
      for (const event of battle.events.splice(0)) {
        if (event.kind === "say") says.push({ ...event, at: battle.time });
        if (event.kind === "fell") fading.push({ unit: event.unit, at: battle.time });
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
  window.practice = { start: startFight, pick: showPick, get battle() { return battle; }, set mix(value) { mix = value; refreshPick(); }, set camp(value) { campName = value; showPick(); }, advance };
  showPick();
  requestAnimationFrame(show);
})();
