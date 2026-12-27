// The rules of a fight between a squad and a camp's fighters. Nothing here draws or reads the page, so a script can run thousands
// of fights to tune the numbers, which are all balance guesses. practice.js shows it.
// They follow Age of Empires 2: a hit does attack plus a bonus against some kinds of fighter, minus armor, and never nothing. So
// every troop can fight everyone, and the right one is better at it. Fighters run, stop, strike and wait for the next blow.
// Distances are world pixels, times are seconds and angles are radians.
const Battle = (() => {
  // `every` is the time between blows, and `strike` how far into a blow it lands. `armor` is against blades, then against arrows and stones.
  // `bonus` is extra attack against a class of fighter.
  const TROOPS = {
    // Tough, and each blow also clips up to two others beside the target.
    swordsman: { class: "sword", health: 150, attack: 15, every: 1.15, strike: .2, reach: 46, speed: 128, armor: [3, 4], bonus: { light: 5 }, clips: { others: 2, share: .5 } },
    // Reaches past a friend in front, and stops a charge.
    spearman: { class: "spear", health: 115, attack: 14, every: 1.25, strike: .16, reach: 76, speed: 124, armor: [1, 1], bonus: { charger: 18, heavy: 4, beast: 14 }, brace: { reach: 80, damage: 40, stun: 1.6, every: 1.5 } },
    archer: { class: "bow", health: 72, attack: 16, every: 1.45, strike: .42, reach: 240, speed: 118, armor: [0, 0], bonus: { heavy: 8 }, shoots: "arrow" },
    // Rides around to whoever shoots, hits hardest at a gallop, and rides out again for another run instead of standing in a crowd.
    cavalry: { class: "horse", health: 95, attack: 10, every: .95, strike: .14, reach: 52, speed: 185, armor: [1, 1], bonus: { shooter: 10 }, gallop: { speed: 300, from: 170, run: 70, damage: 14, blows: 3 } },
  };
  const FOES = {
    rat: { class: "light", kind: "rat", health: 67, attack: 17, every: 1.15, strike: .16, reach: 40, speed: 122, armor: [0, 0] },
    ratSlinger: { class: "shooter", kind: "rat", role: "slinger", health: 42, attack: 11, every: 2.3, strike: .4, reach: 165, speed: 92, armor: [0, 0], shoots: "stone", behind: 70 },
    charger: { class: "charger", kind: "raccoon", health: 200, attack: 20, every: 1.25, strike: .24, reach: 45, speed: 108, armor: [1, 0], bonus: { horse: 7 }, charge: { from: 215, speed: 410, damage: 34, brush: 16, ready: .9, tired: 1.8, every: 6, through: 2 } },
    slinger: { class: "shooter", kind: "raccoon", role: "slinger", health: 80, attack: 14, every: 2.3, strike: .4, reach: 175, speed: 88, armor: [0, 0], shoots: "stone", behind: 70 },
    shield: { class: "shield", kind: "badger", role: "shieldbearer", health: 182, attack: 12, every: 1.4, strike: .2, reach: 46, speed: 66, armor: [3, 9], wall: 0 },
    axe: { class: "heavy", kind: "badger", health: 200, attack: 40, every: 2.5, strike: .75, reach: 56, speed: 64, armor: [1, 0], bonus: { sword: 14 }, clips: { others: 2, share: .6 }, wall: 52 },
    bowman: { class: "shooter", kind: "badger", role: "archer", health: 72, attack: 17, every: 2, strike: .42, reach: 215, speed: 74, armor: [0, 0], shoots: "arrow", wall: 100 },
  };
  const CAMPS = {
    rats: { foes: { rat: 38, ratSlinger: 4 }, width: 10, notice: 330, trickle: .08 },
    raccoons: { foes: { charger: 11, slinger: 4 }, width: 6, notice: 340 },
    badgers: { foes: { shield: 7, axe: 4, bowman: 4 }, width: 7, notice: 310, advance: 40 },
  };
  const RADIUS = 11, SLOT = 44, ROW = 46, BOW_GAP = 34, FRONT_WIDTH = 8;
  const LEAST = 3; // a hit always does at least this much
  const SHIELD_ARC = 1.4; // how far to either side a shield covers. From behind, its bearer has no armor
  const TURN_SECONDS = 2.2; // a shield bearer struck from behind looks that way this long
  const ARROW_SPEED = 520, STONE_SPEED = 330;
  const KING_REACH = 520; // warriors go for whoever is this near the King, so he can lead them away
  const SWING = .24; // how long a blow is still seen after it has landed
  const STEP = 1 / 60; // the numbers are tuned for steps of this length
  const JOBS = Object.keys(TROOPS);

  const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const turnBetween = (a, b) => Math.abs(turnTo(a, b));
  const generator = seed => () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  function cheapest(list, cost) {
    let best = null, least = Infinity;
    for (const unit of list) { const price = cost(unit); if (price < least) { best = unit; least = price; } }
    return best;
  }
  const nearest = (list, spot) => cheapest(list, unit => between(unit, spot));

  function create(mix, campName, seed = 1, field = { width: 1000, height: 1300 }) {
    const camp = CAMPS[campName], random = generator(seed);
    const battle = { time: 0, campName, camp, field, random, order: "follow", engaged: false, result: null, units: [], shots: [], events: [],
      king: { kind: "stag", x: field.width / 2, y: field.height - 200, heading: { x: 0, y: -1 }, radius: 12, facing: 1, step: 0, hp: 1, maxHp: 1 },
      line: { x: field.width / 2, y: field.height - 150, angle: -Math.PI / 2 },
      wall: { x: field.width / 2, y: 330, angle: Math.PI / 2 },
      tally: Object.fromEntries([...JOBS, ...Object.keys(FOES)].map(name => [name, { sent: 0, fell: 0, damage: 0, best: 0, felledBy: {} }])) };
    for (const type of JOBS) for (let i = 0; i < (mix[type] || 0); i++) add(battle, "squad", type, TROOPS[type]);
    for (const [type, count] of Object.entries(camp.foes)) for (let i = 0; i < count; i++) add(battle, "camp", type, FOES[type], i, count);
    const squad = battle.units.filter(unit => unit.side === "squad");
    for (const unit of squad) Object.assign(unit, placeInLine(battle, unit, squad));
    return battle;
  }
  // On open land the King walks between camps with a squad that lasts. One camp at a time has its fighters standing.
  const createLand = (field, king, seed = 1) => {
    const battle = create({}, "rats", seed, field);
    battle.units = []; battle.camp = null; battle.open = true;
    Object.assign(battle.king, king); Object.assign(battle.line, { x: king.x, y: king.y + 45 });
    return battle;
  };
  function muster(battle, camp, spot) {
    dismiss(battle);
    battle.camp = camp; battle.wall = { x: spot.x, y: spot.y, angle: Math.PI / 2 };
    for (const [type, count] of Object.entries(camp.foes)) for (let i = 0; i < count; i++) add(battle, "camp", type, FOES[type], i, count);
  }
  function dismiss(battle) {
    battle.units = battle.units.filter(unit => unit.side === "squad");
    calmDown(battle);
    battle.camp = null;
  }
  const recruit = (battle, type, spot) => Object.assign(add(battle, "squad", type, TROOPS[type]), { x: spot.x, y: spot.y });
  // Another weapon for a fighter who already walks with the King. Wounds stay in proportion.
  function rearm(unit, type) {
    const share = unit.hp / unit.maxHp, stats = TROOPS[type];
    Object.assign(unit, { type, stats, assignment: type, maxHp: stats.health, hp: stats.health * share, act: null, target: null, ride: null, galloping: false });
  }
  // The King got away, or there is nobody left to fight. The camp's fighters walk back and are fresh for the next try.
  function calmDown(battle) {
    battle.engaged = false; battle.metAt = 0; battle.order = "follow";
    battle.wall = { ...battle.wall, angle: Math.PI / 2 };
    for (const unit of battle.units) {
      Object.assign(unit, { target: null, ride: null, windup: null, dash: null });
      if (unit.side === "camp") unit.chargeAt = .4 + unit.index * .38;
    }
  }
  const GOT_AWAY = 620;
  function add(battle, side, type, stats, index = 0, count = 1) {
    const unit = { side, type, stats, kind: stats.kind ?? "fox", role: stats.role, x: 0, y: 0, radius: RADIUS, facing: side === "squad" ? 1 : -1, step: 0,
      hp: stats.health, maxHp: stats.health, attackAt: battle.random() * .4, hurtUntil: 0, look: side === "squad" ? -Math.PI / 2 : Math.PI / 2, index };
    if (side === "squad") unit.assignment = type;
    else {
      const { width } = battle.camp, row = Math.floor(index / width), across = index % width - (Math.min(width, count - row * width) - 1) / 2;
      unit.across = across;
      const back = stats.wall ?? (stats.behind ? -46 : row * 40); // slingers stand in front until the fight starts, in reach of all
      unit.x = battle.wall.x + across * (stats.behind ? 90 : 48) + (battle.random() - .5) * (stats.wall === undefined ? 16 : 0);
      unit.y = battle.wall.y - back;
      unit.chargeAt = .4 + index * .38;
    }
    unit.post = { x: unit.x, y: unit.y };
    battle.units.push(unit);
    battle.tally[type].sent++;
    return unit;
  }

  // On the walk: swordsmen in front, spearmen behind them, then archers. An empty row closes up. Cavalry rides at both ends.
  function placeInLine(battle, unit, squad) {
    const { x, y, angle } = battle.line, group = squad.filter(other => other.type === unit.type), i = group.indexOf(unit);
    const rows = job => Math.ceil(squad.filter(other => other.type === job).length / FRONT_WIDTH);
    let back, side;
    if (unit.type === "cavalry") {
      const longest = Math.max(1, ...["swordsman", "spearman", "archer"].map(job => Math.min(FRONT_WIDTH, squad.filter(other => other.type === job).length)));
      back = 14 + Math.floor(i / 2) * 44;
      side = (i % 2 ? 1 : -1) * ((longest - 1) / 2 * SLOT + 56);
    } else {
      const row = Math.floor(i / FRONT_WIDTH), inRow = Math.min(FRONT_WIDTH, group.length - row * FRONT_WIDTH);
      const ahead = unit.type === "swordsman" ? 0 : rows("swordsman") + (unit.type === "archer" ? rows("spearman") : 0);
      back = (row + ahead) * ROW + (unit.type === "archer" && ahead ? BOW_GAP : 0);
      side = (i % FRONT_WIDTH - (inRow - 1) / 2) * SLOT;
    }
    return { x: x - Math.cos(angle) * back - Math.sin(angle) * side, y: y - Math.sin(angle) * back + Math.cos(angle) * side };
  }

  // In the village the fight takes place on real ground, among trees, walls and water, and beside enemies that move by rules of their own,
  // such as animals and chieftains. `battle.world` answers for all of that, and the practice pages have none. See `clash`.
  // Large enemies are struck from farther out.
  const reachOf = (unit, target) => unit.stats.reach + Math.max(0, (target.radius ?? RADIUS) - RADIUS);
  const seesClear = (battle, unit, target) => !battle.world || battle.world.clearShot(unit, target);
  // Moves someone by a step, and says whether the ground let them.
  function shift(battle, unit, dx, dy) {
    if (!battle.world) { unit.x += dx; unit.y += dy; return true; }
    const { x, y } = unit;
    battle.world.travel(unit, dx, dy);
    return Math.hypot(unit.x - x, unit.y - y) > Math.hypot(dx, dy) * .4;
  }
  // A place to ride to, inside the field.
  const within = ({ field, world }, x, y) => world ? { x, y } : { x: Math.max(50, Math.min(field.width - 50, x)), y: Math.max(90, Math.min(field.height - 60, y)) };

  // Words that would lie on top of the same words are left out.
  const say = (battle, unit, text, tone) => {
    battle.said = (battle.said ?? []).filter(old => battle.time < old.at + 1.6);
    if (battle.said.some(old => old.text === text && between(old, unit) < 130)) return;
    const event = { kind: "say", x: unit.x, y: unit.y, text, tone, at: battle.time };
    battle.said.push(event); battle.events.push(event);
  };
  const covers = (unit, from) => turnBetween(unit.look, angleTo(unit, from)) < SHIELD_ARC;
  function damageOf(from, target, extra = 0) {
    const open = target.type === "shield" && !covers(target, from);
    // Better weapons multiply the whole blow and better armor divides it, so that they never change who is good against whom.
    return Math.max(LEAST, (from.stats.attack + extra + (from.stats.bonus?.[target.stats.class] ?? 0)) * (from.might ?? 1) - (open ? 0 : target.stats.armor[from.stats.shoots ? 1 : 0])) / (target.tough ?? 1);
  }
  function hurt(battle, unit, damage, from, hard = 1) {
    if (unit.hp <= 0) return;
    if (battle.world?.takes(unit, damage, from)) return;
    const dealt = Math.min(unit.hp, damage), tally = battle.tally[from.type];
    unit.hp -= damage;
    unit.hurtUntil = battle.time + .12;
    tally.damage += dealt;
    if (from.stats.bonus?.[unit.stats.class]) tally.best += dealt;
    const away = between(unit, from) || 1;
    unit.knock = { x: (unit.x - from.x) / away * 3 * hard, y: (unit.y - from.y) / away * 3 * hard, at: battle.time };
    // Whoever is struck up close turns to the one who did it, unless already busy with someone in reach.
    if (!from.stats.shoots && unit.target !== from && !(unit.target?.hp > 0 && between(unit, unit.target) <= reachOf(unit, unit.target) + 6)) unit.target = from;
    battle.world?.struck(unit, damage, from);
    if (unit.hp > 0) return;
    const lost = battle.tally[unit.type];
    lost.fell++;
    lost.felledBy[from.type] = (lost.felledBy[from.type] || 0) + 1;
    battle.events.push({ kind: "fell", unit, from });
  }

  // A blow: `act` runs from the moment the arm goes back until it is still again, and lands at `lands`.
  function begin(battle, unit, target) {
    const { stats } = unit, angle = angleTo(unit, target);
    unit.act = { started: battle.time, lands: battle.time + stats.strike, ends: battle.time + stats.strike + SWING, target, angle };
    unit.attackAt = battle.time + stats.every * (.94 + battle.random() * .12);
    unit.aim = { x: Math.cos(angle), y: Math.sin(angle) };
    if (unit.type !== "shield") unit.look = angle;
  }
  function land(battle, unit, rivals) {
    const { act, stats } = unit, { target } = act;
    act.landed = true;
    if (stats.shoots) {
      if (target.hp > 0) battle.shots.push({ x: unit.x, y: unit.y, from: unit, target, stone: stats.shoots === "stone", life: 2, reach: between(unit, target) });
      return;
    }
    const rode = stats.gallop && unit.run > stats.gallop.run;
    unit.run = 0;
    if (target.hp <= 0 || between(unit, target) > reachOf(unit, target) + 16) return;
    if (target.type === "shield" && !covers(target, unit) && !(target.turnedUntil > battle.time)) {
      target.turnedUntil = battle.time + TURN_SECONDS;
      say(battle, target, "From behind!", "best");
    }
    hurt(battle, target, damageOf(unit, target, rode ? stats.gallop.damage : 0), unit, rode ? 4 : stats.windup ? 2 : 1);
    if (rode) battle.events.push({ kind: "hit", x: target.x, y: target.y, big: true });
    if (target.turnedUntil > battle.time) target.look = angleTo(target, unit);
    if (!stats.clips) return;
    const others = rivals.filter(other => other !== target && other.hp > 0 && between(other, unit) < stats.reach + 14 && turnBetween(angleTo(unit, other), act.angle) < 1.3)
      .sort((a, b) => between(a, unit) - between(b, unit)).slice(0, stats.clips.others);
    for (const other of others) hurt(battle, other, Math.max(LEAST, damageOf(unit, other) * stats.clips.share), unit);
  }
  function fly(battle, dt) {
    battle.shots = battle.shots.filter(shot => {
      const { target, from } = shot;
      shot.life -= dt;
      if (target.hp <= 0 || shot.life <= 0) return false;
      const angle = angleTo(shot, target), step = (shot.stone ? STONE_SPEED : ARROW_SPEED) * dt;
      if (between(shot, target) > step + 8) { shot.x += Math.cos(angle) * step; shot.y += Math.sin(angle) * step; return true; }
      if (target.type === "shield" && covers(target, from)) say(battle, target, "Blocked", "dull");
      hurt(battle, target, damageOf(from, target), from);
      return false;
    });
  }

  const goTo = (unit, spot, speed = unit.stats.speed) => { unit.goal = spot; unit.pace = speed; };
  // Fighters stay with the one they picked. They look again when that one falls, or now and then while still on the way.
  function pick(battle, unit, rivals, cost) {
    const old = unit.target?.hp > 0 && rivals.includes(unit.target) ? unit.target : null;
    if (old && (between(unit, old) <= reachOf(unit, old) + 4 || battle.time < (unit.lookAgainAt ?? 0))) return old;
    unit.lookAgainAt = battle.time + .45 + battle.random() * .2;
    if (old) old.crowd--;
    const best = cheapest(rivals, rival => cost(rival) - (rival === old ? 45 : 0));
    if (best) best.crowd++;
    return unit.target = best;
  }
  // Runs up, stops dead and strikes.
  function closeIn(battle, unit, target, speed) {
    if (between(unit, target) > reachOf(unit, target) || unit.stats.shoots && !seesClear(battle, unit, target)) goTo(unit, target, speed);
    else { unit.planted = true; if (battle.time >= unit.attackAt) begin(battle, unit, target); else if (unit.type !== "shield") unit.look = angleTo(unit, target); }
  }

  function commandSquad(battle, squad, foes, dt) {
    if (!squad.length) return;
    const { line, king } = battle, fighting = battle.order === "follow" && battle.engaged;
    const front = squad.filter(unit => unit.type !== "cavalry"), near = foes.filter(foe => between(foe, king) < KING_REACH);
    if (fighting && near.length) {
      // Nobody keeps to a place in the line now. It only says where the fight is, for the view.
      const all = front.length ? front : squad, middle = { x: all.reduce((sum, unit) => sum + unit.x, 0) / all.length, y: all.reduce((sum, unit) => sum + unit.y, 0) / all.length };
      line.x += (middle.x - line.x) * Math.min(1, dt * 1.5); line.y += (middle.y - line.y) * Math.min(1, dt * 1.5);
    } else {
      const { heading } = king, x = king.x - heading.x * 45, y = king.y - heading.y * 45, away = Math.hypot(x - line.x, y - line.y), step = Math.min(away, 215 * dt);
      if (away > .5) { line.x += (x - line.x) / away * step; line.y += (y - line.y) / away * step; }
      line.angle += turnTo(line.angle, Math.atan2(heading.y, heading.x)) * Math.min(1, dt * 5);
    }
    for (const unit of squad) {
      if (unit.act) continue;
      if (!fighting || !near.length) {
        const place = placeInLine(battle, unit, squad), away = between(unit, place);
        unit.target = null; unit.ride = null;
        if (away > 4) goTo(unit, place, Math.min(245, 30 + away * 7)); else unit.look = line.angle;
        continue;
      }
      commandFighter(battle, unit, near, squad);
    }
  }
  function commandFighter(battle, unit, near, squad) {
    if (unit.type === "cavalry") { commandRider(battle, unit, near, squad); return; }
    if (unit.type === "archer") {
      // Best against the big slow ones, and arrows do little to a shield in front.
      const target = pick(battle, unit, near, foe => Math.max(between(unit, foe), 60) + (foe.type === "shield" && covers(foe, unit) ? 130 : 0) - (unit.stats.bonus[foe.stats.class] ? 60 : 0) + Math.min(foe.hp, 400) * .15);
      closeIn(battle, unit, target);
      return;
    }
    // The nearest, unless friends stand all around that one already. Slingers and archers are worth a few more steps.
    closeIn(battle, unit, pick(battle, unit, near, foe => between(unit, foe) + foe.crowd * (foe.radius > 15 ? 12 : 30) - (unit.stats.bonus[foe.stats.class] ? 35 : 0) - (foe.stats.shoots ? 60 : 0)));
  }
  // Riders wait for the lines to meet, go around the end of theirs, gallop in, strike a few times and ride out for another run.
  function commandRider(battle, unit, foes, squad) {
    const { gallop } = unit.stats, ride = unit.ride ??= { step: "wait", until: battle.time + (squad.some(other => other.type !== "cavalry") ? .9 : 0) };
    if (ride.step === "wait") { if (battle.time < ride.until) return; ride.step = "around"; }
    const target = pick(battle, unit, foes, foe => between(unit, foe) * .6 + foe.crowd * 60 - (foe.stats.class === "shooter" ? 260 : 0) + (foe.type === "axe" ? 60 : 0));
    const away = between(unit, target);
    if (ride.step === "out") {
      if (battle.time < ride.until && between(unit, ride.spot) > 24) { goTo(unit, ride.spot, gallop.speed * .85); unit.galloping = true; return; }
      ride.step = "in"; ride.blows = 0;
    }
    if (ride.step === "around") {
      // Aside of everyone who stands between, if anyone does.
      const angle = angleTo(unit, target), wall = foes.filter(foe => foe !== target && between(foe, unit) < away && turnBetween(angleTo(unit, foe), angle) < .5);
      if (!wall.length || away < 90) { ride.step = "in"; ride.blows = 0; }
      else if (battle.world) {
        // The same on open ground, where the enemy may lie any way from the King.
        const { king } = battle, ahead = angleTo(king, target), side = spot => (spot.x - king.x) * -Math.sin(ahead) + (spot.y - king.y) * Math.cos(ahead);
        ride.side ??= Math.sign(side(unit)) || (unit.index % 2 ? 1 : -1);
        ride.aroundUntil ??= battle.time + 3.5;
        const wide = ride.side * Math.min(430, Math.max(...foes.filter(foe => between(foe, target) < 350).map(foe => side(foe) * ride.side)) + 75), deep = between(king, target);
        const spot = { x: king.x + Math.cos(ahead) * deep - Math.sin(ahead) * wide, y: king.y + Math.sin(ahead) * deep + Math.cos(ahead) * wide };
        const depth = (unit.x - king.x) * Math.cos(ahead) + (unit.y - king.y) * Math.sin(ahead);
        if (depth > deep - 30 || battle.time > ride.aroundUntil || !battle.world.open(spot)) { ride.step = "in"; ride.blows = 0; }
        else { goTo(unit, spot, unit.stats.speed * 1.2); return; }
      } else {
        ride.side ??= Math.sign(unit.x - battle.king.x) || (unit.index % 2 ? 1 : -1);
        const wide = Math.max(...foes.map(foe => (foe.x - battle.king.x) * ride.side)) + 75;
        const spot = { x: Math.max(50, Math.min(battle.field.width - 50, battle.king.x + wide * ride.side)), y: target.y + (unit.y > target.y ? 30 : -30) };
        if (between(unit, spot) < 45 || Math.abs(unit.y - spot.y) < 30) ride.step = "in", ride.blows = 0;
        else { goTo(unit, spot, unit.stats.speed * 1.2); return; }
      }
    }
    if (away <= reachOf(unit, target) && ride.blows >= gallop.blows && battle.time >= unit.attackAt) {
      // Out the way it came, where there is room.
      const angle = angleTo(target, unit) + (battle.random() - .5) * .9;
      ride.spot = within(battle, unit.x + Math.cos(angle) * 165, unit.y + Math.sin(angle) * 165);
      if (battle.world && !battle.world.open(ride.spot)) ride.spot = within(battle, unit.x + Math.cos(angle) * 80, unit.y + Math.sin(angle) * 80);
      ride.step = "out"; ride.until = battle.time + 1; unit.target = null;
      return;
    }
    if (away <= reachOf(unit, target) && battle.time >= unit.attackAt) ride.blows = (ride.blows || 0) + 1;
    unit.galloping = away > reachOf(unit, target) && away < gallop.from || unit.galloping && away > reachOf(unit, target);
    closeIn(battle, unit, target, unit.galloping ? gallop.speed : unit.stats.speed);
  }

  // `band` holds how a camp fights together: its wall of shields, and since when it has been at it. In the village several may at once.
  function commandCamp(battle, foes, squad, dt, band = battle) {
    if (band === battle && (!battle.engaged || !squad.length)) {
      if (battle.open) for (const foe of foes) {
        foe.hp = Math.min(foe.maxHp, foe.hp + foe.maxHp * .25 * dt);
        if (between(foe, foe.post) > 8) goTo(foe, foe.post); else foe.look = Math.PI / 2;
      }
      return;
    }
    const { wall, camp } = band, front = nearest(squad, wall), since = battle.time - band.startedAt;
    if (camp.advance) {
      if (between(wall, front) > 70) wall.angle += Math.max(-.5 * dt, Math.min(.5 * dt, turnTo(wall.angle, angleTo(wall, front))));
      if (between(wall, front) > 60) { wall.x += Math.cos(wall.angle) * camp.advance * dt; wall.y += Math.sin(wall.angle) * camp.advance * dt; }
    }
    // The wall holds until its fighters have met the squad for a while. Then each goes for whoever is near.
    if (camp.advance && !band.metAt && foes.some(foe => foe.type === "shield" && between(foe, nearest(squad, foe)) < 60)) band.metAt = battle.time;
    const holds = camp.advance && !(battle.time > band.metAt + 6) && !(since > band.holdsFor) && foes.some(foe => foe.type === "shield") && foes.some(foe => foe.type !== "shield");
    for (const foe of foes) {
      const { stats } = foe;
      if (foe.act || foe.stunnedUntil > battle.time || foe.tiredUntil > battle.time) continue;
      if (stats.charge) { commandCharger(battle, foe, squad, dt, since); continue; }
      if (since < foe.index * (camp.trickle || 0)) continue;
      const place = stats.wall !== undefined && holds ? { x: wall.x - Math.cos(wall.angle) * stats.wall - Math.sin(wall.angle) * foe.across * 48, y: wall.y - Math.sin(wall.angle) * stats.wall + Math.cos(wall.angle) * foe.across * 48 } : null;
      const target = pick(battle, foe, squad, unit => between(unit, foe) + (stats.shoots ? battle.random() * 70 : unit.crowd * 28));
      const away = between(foe, target);
      if (foe.type === "shield" && !(foe.turnedUntil > battle.time)) foe.look = place && away > 80 ? wall.angle : angleTo(foe, target);
      // Whoever has a place in the wall leaves it only for someone close by.
      if (place && away > stats.reach && away > (foe.type === "axe" ? 95 : 0)) { if (between(foe, place) > 6) goTo(foe, place); }
      else closeIn(battle, foe, target);
    }
  }
  // A charger paws the ground, runs at someone, knocks two or three aside, and is out of breath after it.
  function commandCharger(battle, foe, squad, dt, since) {
    const { charge } = foe.stats, { dash } = foe;
    if (dash) {
      const step = charge.speed * dt;
      if (!shift(battle, foe, dash.x * step, dash.y * step)) dash.left = 0; // a tree or a wall ends it
      dash.left -= step;
      foe.step += dt * 24;
      foe.look = Math.atan2(dash.y, dash.x);
      const spear = squad.find(unit => unit.type === "spearman" && battle.time >= (unit.braceAt ?? 0) && between(unit, foe) < unit.stats.brace.reach);
      const halt = seconds => { foe.dash = null; foe.tiredUntil = battle.time + seconds; foe.restUntil = battle.time + charge.every; foe.vx = foe.vy = 0; };
      if (spear) {
        const { brace } = spear.stats;
        spear.braceAt = battle.time + brace.every;
        begin(battle, spear, foe);
        spear.act.started -= spear.stats.strike; spear.act.lands = battle.time; spear.act.ends = battle.time + SWING; spear.act.landed = true;
        halt(0); foe.stunnedUntil = battle.time + brace.stun;
        say(battle, foe, "Stopped!", "best");
        hurt(battle, foe, brace.damage, spear, 3);
        return;
      }
      for (const unit of squad) {
        if (dash.struck.has(unit) || between(unit, foe) > 25) continue;
        dash.struck.add(unit);
        hurt(battle, unit, Math.max(LEAST, (unit === dash.target ? charge.damage : charge.brush) - unit.stats.armor[0]), foe, 3);
        battle.events.push({ kind: "hit", x: unit.x, y: unit.y, big: true });
        const side = Math.sign((unit.x - foe.x) * -dash.y + (unit.y - foe.y) * dash.x) || 1;
        unit.shove = { x: -dash.y * side * 150 + dash.x * 60, y: dash.x * side * 150 + dash.y * 60, until: battle.time + .18 };
        // Swordsmen are heavy enough to take the speed out of it.
        dash.bumps = (dash.bumps || 0) + (unit.type === "swordsman" ? 1 : .5);
      }
      if (dash.left <= 0 || dash.bumps >= charge.through) halt(charge.tired);
      return;
    }
    if (foe.windup) {
      const { target } = foe.windup;
      foe.look = angleTo(foe, target); foe.planted = true;
      if (battle.time < foe.windup.ends) return;
      foe.windup = null;
      const away = between(foe, target) || 1;
      foe.dash = { x: (target.x - foe.x) / away, y: (target.y - foe.y) / away, left: away + 30, target, struck: new Set() };
      return;
    }
    const target = pick(battle, foe, squad, unit => between(unit, foe) + unit.crowd * 28), away = between(foe, target);
    if (since >= foe.chargeAt && battle.time >= (foe.restUntil ?? 0) && away > 90 && away < charge.from) {
      const inRange = squad.filter(unit => between(unit, foe) < charge.from + 90);
      foe.windup = { started: battle.time, ends: battle.time + charge.ready, target: inRange[Math.floor(battle.random() * inRange.length)] };
      return;
    }
    if (since < foe.chargeAt && away > 130) { if (away > charge.from - 20) goTo(foe, target); return; }
    closeIn(battle, foe, target);
  }

  function move(battle, units, dt) {
    const { field } = battle;
    for (const unit of units) {
      let vx = 0, vy = 0;
      const still = unit.act || unit.stunnedUntil > battle.time || unit.tiredUntil > battle.time || unit.heldUntil > battle.time;
      if (unit.shove && battle.time < unit.shove.until) { vx = unit.shove.x; vy = unit.shove.y; }
      else if (unit.goal && !still) {
        const goal = battle.world?.way(unit, unit.goal) ?? unit.goal, away = between(unit, goal) || 1;
        let ux = (goal.x - unit.x) / away, uy = (goal.y - unit.y) / away;
        // Around whoever stands in the way, always by the same side for a moment, so nobody dithers.
        const inWay = cheapest(units, other => {
          if (other === unit || other === unit.target || !other.planted && other.side === unit.side) return Infinity;
          const dx = other.x - unit.x, dy = other.y - unit.y, along = dx * ux + dy * uy;
          return along > 4 && along < 56 && along < away - 12 && Math.abs(dx * uy - dy * ux) < 32 ? along : Infinity;
        });
        if (inWay) {
          if (!(battle.time < unit.roundUntil)) { unit.roundSide = Math.sign((inWay.x - unit.x) * uy - (inWay.y - unit.y) * ux) || 1; unit.roundUntil = battle.time + .7; }
          const side = unit.roundSide; [ux, uy] = [ux * .35 - uy * side * .94, uy * .35 + ux * side * .94];
        }
        // A constant pace, and no gliding to a stop.
        const pace = Math.min(unit.pace, away / dt);
        vx = ux * pace; vy = uy * pace;
        const wanted = Math.atan2(uy, ux);
        if (unit.type !== "shield") unit.look += turnTo(unit.look, wanted) * Math.min(1, dt * 14);
      }
      unit.moving = Math.hypot(vx, vy) > 8;
      if (!unit.goal || still) unit.galloping = false;
      // Off the mark within a tenth of a second, and a dead stop. Riders are heavier and take a little longer.
      const grip = !unit.moving ? 1 : Math.min(1, dt * (unit.type === "cavalry" ? 9 : 26));
      unit.vx = (unit.vx || 0) + (vx - (unit.vx || 0)) * grip;
      unit.vy = (unit.vy || 0) + (vy - (unit.vy || 0)) * grip;
      const pace = Math.hypot(unit.vx, unit.vy);
      if (pace) shift(battle, unit, unit.vx * dt, unit.vy * dt);
      if (unit.stats.gallop && unit.galloping) unit.run = (unit.run || 0) + pace * dt; else if (unit.stats.gallop && !unit.act) unit.run = unit.moving ? unit.run || 0 : 0;
      if (!unit.dash) unit.step = unit.moving ? unit.step + pace * dt * .11 : 0;
    }
    // Nobody stands inside anybody else. Those who fight hold their ground, and those on the move give way.
    const weight = unit => unit.planted || unit.act ? 12 : unit.type === "shield" ? 6 : 1;
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j], dx = b.x - a.x, dy = b.y - a.y, room = a.type === "cavalry" || b.type === "cavalry" ? 48 : a.kind === "rat" && b.kind === "rat" ? 33 : 41;
      if (Math.abs(dx) >= room || Math.abs(dy) >= room || a.dash || b.dash) continue;
      const away = Math.hypot(dx, dy) || .01;
      if (away >= room) continue;
      const wa = weight(a), wb = weight(b), push = Math.min(room - away, (wa > 6 && wb > 6 ? 70 : 170) * dt), shareA = wb / (wa + wb);
      shift(battle, a, -dx / away * push * shareA, -dy / away * push * shareA);
      shift(battle, b, dx / away * push * (1 - shareA), dy / away * push * (1 - shareA));
    }
    for (const unit of units) {
      if (!battle.world) {
        unit.x = Math.max(30, Math.min(field.width - 30, unit.x));
        unit.y = Math.max(60, Math.min(field.height - 30, unit.y));
      }
      const looks = Math.cos(unit.look);
      if (Math.abs(looks) > .3) unit.facing = Math.sign(looks);
      unit.goal = null; unit.planted = false;
    }
  }

  function step(battle, dt) {
    if (battle.result) return;
    battle.time += dt;
    const squad = battle.units.filter(unit => unit.side === "squad"), foes = battle.units.filter(unit => unit.side === "camp");
    if (!battle.engaged && foes.some(foe => squad.some(unit => between(unit, foe) < battle.camp.notice))) {
      battle.engaged = true; battle.startedAt = battle.time;
      battle.events.push({ kind: "engaged" });
    }
    for (const unit of battle.units) unit.crowd = 0;
    for (const { target } of battle.units) if (target?.hp > 0) target.crowd++;
    for (const unit of battle.units) {
      const { act } = unit;
      if (!act || unit.hp <= 0) continue;
      if (!act.landed && battle.time >= act.lands) land(battle, unit, unit.side === "squad" ? foes : squad);
      if (battle.time >= act.ends) unit.act = null;
    }
    const alive = unit => unit.hp > 0;
    commandSquad(battle, squad.filter(alive), foes.filter(alive), dt);
    commandCamp(battle, foes.filter(alive), squad.filter(alive), dt);
    fly(battle, dt);
    battle.units = battle.units.filter(alive);
    move(battle, battle.units, dt);
    if (battle.open) {
      const foesLeft = battle.units.filter(unit => unit.side === "camp"), ours = battle.units.length > foesLeft.length;
      if (foes.length && !foesLeft.length) { calmDown(battle); battle.events.push({ kind: "won" }); }
      else if (squad.length && !ours) { calmDown(battle); battle.events.push({ kind: "lost" }); }
      else if (battle.engaged && foesLeft.every(foe => between(foe, battle.king) > GOT_AWAY)) { calmDown(battle); battle.events.push({ kind: "away" }); }
      return;
    }
    const left = side => battle.units.some(unit => unit.side === side);
    if (!left("camp")) battle.result = "won"; else if (!left("squad")) battle.result = "lost";
  }
  // One step of the fights going on in the village. `squad` are the King's warriors in them and `near` everyone they may strike, some of whom
  // move by rules of their own. `bands` are the camps and packs that fight by these rules, each with its `foes`, and `prey` everyone those may strike.
  function clash(battle, { squad, near, bands, prey }, dt) {
    battle.time += dt;
    const alive = unit => unit.hp > 0, foes = bands.flatMap(band => band.foes), units = [...squad, ...foes];
    for (const unit of [...near, ...units, ...prey]) unit.crowd = 0;
    for (const { target } of units) if (target?.hp > 0) target.crowd = (target.crowd ?? 0) + 1;
    for (const [side, rivals] of [[squad, near], [foes, prey]]) for (const unit of side) {
      const { act } = unit;
      if (!act || unit.hp <= 0) continue;
      if (!act.landed && battle.time >= act.lands) land(battle, unit, rivals);
      if (battle.time >= act.ends) unit.act = null;
    }
    const left = near.filter(alive), low = left.filter(foe => !foe.high), standing = squad.filter(alive), preyLeft = prey.filter(alive);
    for (const unit of standing) {
      const reachable = unit.stats.shoots ? left : low;
      if (!unit.act && reachable.length) commandFighter(battle, unit, reachable, standing);
    }
    if (preyLeft.length) for (const band of bands) commandCamp(battle, band.foes.filter(alive), preyLeft, dt, band);
    fly(battle, dt);
    move(battle, units.filter(alive), dt);
  }
  const createWorld = (king, world) => ({ time: 0, king, world, random: Math.random, units: [], shots: [], events: [],
    tally: Object.fromEntries([...JOBS, ...Object.keys(FOES), "king"].map(name => [name, { sent: 0, fell: 0, damage: 0, best: 0, felledBy: {} }])) });

  // A King who walks up to the camp and then stands still behind his squad: the least a player can do.
  function simulate(mix, camp, seed, limit = 150) {
    const battle = create(mix, camp, seed), dt = STEP;
    while (!battle.result && battle.time < limit) {
      if (!battle.engaged) battle.king.y -= 208 * dt;
      step(battle, dt);
      battle.events.length = 0;
    }
    return { result: battle.result ?? "timeout", left: battle.units.filter(unit => unit.side === "squad").length, foes: battle.units.filter(unit => unit.side === "camp").length,
      seconds: battle.time - (battle.startedAt ?? 0), tally: battle.tally };
  }
  return { STEP, SWING, TROOPS, FOES, CAMPS, JOBS, damageOf, create, createLand, createWorld, clash, muster, dismiss, recruit, rearm, step, simulate };
})();
if (typeof module !== "undefined") module.exports = Battle;
