// The practice fights: pick twelve warriors, fight one of three camps, change the squad and try again. The rules are in battle.js,
// and the art comes from game.js. The page around this has data-practice on its root element, so the village itself never starts.
(() => {
  const { TROOPS, FOES, troopFace, foeFace, view } = Fights;
  const SQUAD = 12, SAVE = "root-and-crown-practice";
  const CAMPS = { rats: "Rat swarm", raccoons: "Raccoon charge", badgers: "Badger wall" };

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

  let battle = null, endedAt = 0, seen = "";
  function startFight() {
    battle = Battle.create(mix, campName, Math.floor(Math.random() * 1e9));
    Fights.clear(); endedAt = 0; seen = "";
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

  const walkKing = Fights.stick(root, pad, () => battle);
  // In a fight the view settles between the King and his line, so both sides stay on the screen.
  const drawBattle = dt => Fights.draw(battle, dt, { scenery, across: 1160 });
  let last = performance.now();
  // Every fight runs in steps of the same length, so that it goes the same way on a slow phone and on a fast screen.
  const dt = Battle.STEP;
  let owed = 0;
  function advance(seconds) {
    if (!battle) return;
    owed += Math.abs(seconds - dt) < .004 ? dt : seconds;
    for (; owed > dt - 1e-6; owed -= dt) {
      if (!battle.result) { if (battle.result !== "lost") walkKing(battle.king, battle.field, dt); Battle.step(battle, dt); }
      else battle.time += dt; // the last ones fade
      villageTime = battle.time;
      Fights.effects(battle, event => { if (event.kind === "engaged") hint.hidden = true; });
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
