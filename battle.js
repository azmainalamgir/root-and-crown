// The rules of a fight between a squad and a camp's fighters, where the mix of troops decides. Nothing here draws or reads the
// page, so a script can run thousands of fights to tune the numbers, which are all balance guesses. practice.js shows it.
// Distances are world pixels, times are seconds and angles are radians.
const Battle = (() => {
  // `row` is a troop's place behind the front, and `leash` how far it leaves that place to fight.
  const TROOPS = {
    // Holds the line. A swing hits up to three enemies, and the shield stops arrows meant for those behind.
    swordsman: { health: 150, attack: 9, every: .9, reach: 36, speed: 125, row: 0, leash: 95, sweep: 3 },
    // Stops a charge dead, and reaches over the front row. One thrust, one enemy.
    spearman: { health: 110, attack: 13, every: 1.1, reach: 72, speed: 120, row: 1, leash: 65, brace: { reach: 76, damage: 55, stun: 1.9, every: 1.6 } },
    // Shoots from behind the line. Shoots slowly at whoever reaches them.
    archer: { health: 62, attack: 13, every: 1.2, reach: 245, speed: 115, row: 2, leash: 0 },
    // Rides around the line to whoever shoots, then to the backs of shield bearers. The first blow after a run is the hard one,
    // and a rider stuck in a crowd is soon pulled down.
    cavalry: { health: 105, attack: 11, every: .85, reach: 39, speed: 235, row: 1, leash: 0, behind: 2, impact: { run: 130, damage: 34 } },
  };
  const FOES = {
    rat: { kind: "rat", health: 46, attack: 7, every: 1, reach: 30, speed: 118, scale: .86 },
    charger: { kind: "raccoon", health: 165, attack: 10, every: 1.1, reach: 33, speed: 105, charge: { from: 215, speed: 430, damage: 42, brush: 18, ready: .9, tired: 1.8, every: 5 } },
    slinger: { kind: "raccoon", role: "slinger", health: 80, attack: 15, every: 1.7, reach: 225, speed: 85, shoots: "stone", behind: 105 },
    ratSlinger: { kind: "rat", role: "slinger", health: 40, attack: 11, every: 1.8, reach: 215, speed: 85, shoots: "stone", behind: 120 },
    shield: { kind: "badger", role: "shieldbearer", health: 110, attack: 5, every: 1.2, reach: 36, speed: 62, wall: 0 },
    axe: { kind: "badger", health: 95, attack: 36, every: 2.7, reach: 54, speed: 58, windup: .8, sweep: 5, splits: 2, wall: 46 },
    bowman: { kind: "badger", role: "archer", health: 70, attack: 16, every: 1.8, reach: 270, speed: 70, shoots: "arrow", behind: 100, wall: 95 },
  };
  const CAMPS = {
    rats: { foes: { rat: 36, ratSlinger: 5 }, width: 9, notice: 330, trickle: .22 },
    raccoons: { foes: { charger: 12, slinger: 5 }, width: 6, notice: 340 },
    badgers: { foes: { shield: 8, axe: 5, bowman: 4 }, width: 8, notice: 300, advance: 32 },
  };
  const RADIUS = 11, SLOT = 40, ROW = 42, BOW_GAP = 34, FRONT_WIDTH = 8;
  const SHIELD_ARC = 1.4; // how far to either side a shield covers
  const PULLED_DOWN = .3; // how much more a rider is hurt for each enemy around them past the second
  const ARROW_BLOCKED = .08, BLADE_BLOCKED = .4, SWORD_COVER = .35;
  const TURN_SECONDS = 2.6; // a shield bearer struck from behind looks that way this long
  const ARROW_SPEED = 520, STONE_SPEED = 330, KING_REACH = 330;
  const STEP = 1 / 60; // the numbers are tuned for steps of this length
  const JOBS = Object.keys(TROOPS);

  const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const turnBetween = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const generator = seed => () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const nearest = (list, spot) => {
    let best = null, least = Infinity;
    for (const unit of list) { const away = between(unit, spot); if (away < least) { best = unit; least = away; } }
    return best;
  };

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
  function add(battle, side, type, stats, index = 0, count = 1) {
    const unit = { side, type, stats, kind: stats.kind ?? "fox", role: stats.role, x: 0, y: 0, radius: RADIUS, facing: side === "squad" ? 1 : -1, step: 0,
      hp: stats.health, maxHp: stats.health, attackAt: .3 + battle.random() * .5, attackUntil: 0, hurtUntil: 0, look: side === "squad" ? -Math.PI / 2 : Math.PI / 2, index };
    if (side === "squad") unit.assignment = type;
    else {
      const { width } = battle.camp, row = Math.floor(index / width), across = index % width - (Math.min(width, count - row * width) - 1) / 2;
      unit.across = across;
      const back = stats.wall ?? (stats.behind ? 95 : row * 40);
      unit.x = battle.wall.x + across * 46 + (battle.random() - .5) * (stats.wall === undefined ? 16 : 0);
      unit.y = battle.wall.y - back;
      unit.home = { x: unit.x, y: unit.y };
      unit.chargeAt = .4 + index * .32;
    }
    battle.units.push(unit);
    battle.tally[type].sent++;
    return unit;
  }

  // Swordsmen in front, spearmen behind them, then archers. An empty row closes up. Cavalry waits at both ends.
  function placeInLine(battle, unit, squad) {
    const { x, y, angle } = battle.line, group = squad.filter(other => other.type === unit.type), i = group.indexOf(unit);
    const rows = job => Math.ceil(squad.filter(other => other.type === job).length / FRONT_WIDTH);
    let back, side;
    if (unit.type === "cavalry") {
      const longest = Math.max(1, ...["swordsman", "spearman", "archer"].map(job => Math.min(FRONT_WIDTH, squad.filter(other => other.type === job).length)));
      back = 18 + Math.floor(i / 2) * 26;
      side = (i % 2 ? 1 : -1) * ((longest - 1) / 2 * SLOT + 46);
    } else {
      const row = Math.floor(i / FRONT_WIDTH), inRow = Math.min(FRONT_WIDTH, group.length - row * FRONT_WIDTH);
      const ahead = unit.type === "swordsman" ? 0 : rows("swordsman") + (unit.type === "archer" ? rows("spearman") : 0);
      back = (row + ahead) * ROW + (unit.type === "archer" && ahead ? BOW_GAP : 0);
      side = (i % FRONT_WIDTH - (inRow - 1) / 2) * SLOT;
    }
    return { x: x - Math.cos(angle) * back - Math.sin(angle) * side, y: y - Math.sin(angle) * back + Math.cos(angle) * side };
  }

  // Words that would lie on top of the same words are left out.
  const say = (battle, unit, text, tone) => {
    battle.said = (battle.said ?? []).filter(old => battle.time < old.at + 1);
    if (battle.said.some(old => old.text === text && between(old, unit) < 90)) return;
    const event = { kind: "say", x: unit.x, y: unit.y, text, tone, at: battle.time };
    battle.said.push(event); battle.events.push(event);
  };
  const covers = (unit, from) => turnBetween(unit.look, angleTo(unit, from)) < SHIELD_ARC;
  function hurt(battle, unit, damage, from, { best } = {}) {
    if (unit.hp <= 0) return;
    const dealt = Math.min(unit.hp, damage), tally = battle.tally[from.type];
    unit.hp -= damage;
    unit.hurtUntil = battle.time + .16;
    tally.damage += dealt;
    if (best) tally.best += dealt;
    const away = between(unit, from) || 1;
    unit.knock = { x: (unit.x - from.x) / away * 2, y: (unit.y - from.y) / away * 2, at: battle.time };
    if (unit.hp > 0) return;
    const lost = battle.tally[unit.type];
    lost.fell++;
    lost.felledBy[from.type] = (lost.felledBy[from.type] || 0) + 1;
    battle.events.push({ kind: "fell", unit, from });
  }
  const rivalsAround = (battle, unit) => battle.units.filter(other => other.side !== unit.side && other.hp > 0 && between(other, unit) < 54).length;
  function swing(battle, unit, target, rivals) {
    const { stats } = unit, angle = angleTo(unit, target);
    unit.aim = { x: Math.cos(angle), y: Math.sin(angle) };
    unit.look = angle;
    unit.attackUntil = battle.time + .22;
    unit.attackAt = battle.time + stats.every * (.92 + battle.random() * .16);
    const struck = stats.sweep ? rivals.filter(other => other.hp > 0 && between(other, unit) < stats.reach + 16 && turnBetween(angleTo(unit, other), angle) < 1.35)
      .sort((a, b) => between(a, unit) - between(b, unit)).slice(0, stats.sweep) : [target];
    if (!struck.includes(target)) struck[0] = target;
    for (const other of struck) {
      const ridden = stats.impact && (unit.run || 0) > stats.impact.run;
      let damage = stats.attack + (ridden ? stats.impact.damage : 0), best = unit.type === "swordsman" && struck.length > 2 || Boolean(ridden);
      if (other.type === "shield") {
        if (covers(other, unit)) damage *= BLADE_BLOCKED;
        else if (stats.behind) { damage *= stats.behind; best = true; }
        if (unit.type === "cavalry" && !(other.turnedUntil > battle.time)) {
          other.turnedUntil = battle.time + TURN_SECONDS;
          other.look = angleTo(other, unit);
          say(battle, other, "Turned!", "best");
        }
      } else if (unit.type === "cavalry" && other.stats.shoots) { damage *= stats.behind; best = true; }
      if (other.type === "swordsman" && stats.splits) damage *= stats.splits;
      if (other.type === "cavalry") damage *= 1 + PULLED_DOWN * Math.max(0, rivalsAround(battle, other) - 2);
      hurt(battle, other, damage, unit, { best });
    }
    unit.run = 0;
    if (unit.type === "swordsman" && struck.length > 2 && battle.time > (unit.boastAt ?? 0)) { unit.boastAt = battle.time + 3; say(battle, unit, `Hit ${struck.length}!`, "best"); }
  }
  function shoot(battle, unit, target) {
    const angle = angleTo(unit, target), close = unit.type === "archer" && between(unit, target) < 65;
    unit.aim = { x: Math.cos(angle), y: Math.sin(angle) };
    unit.look = angle;
    unit.attackUntil = battle.time + .22;
    unit.attackAt = battle.time + unit.stats.every * (.92 + battle.random() * .16) * (close ? 1.7 : 1);
    battle.shots.push({ x: unit.x, y: unit.y, from: unit, target, stone: unit.stats.shoots === "stone", life: 2, reach: between(unit, target) });
  }
  // Whose shield an arrow would hit first on its way, if any.
  function shieldInTheWay(shot, target, shields) {
    const whole = between(shot, target) || 1, ux = (target.x - shot.x) / whole, uy = (target.y - shot.y) / whole;
    return shields.find(unit => {
      if (unit === target || unit.hp <= 0) return false;
      const dx = unit.x - shot.x, dy = unit.y - shot.y, along = dx * ux + dy * uy;
      return along > 0 && along < whole && Math.abs(dx * uy - dy * ux) < 14 && covers(unit, shot);
    });
  }
  function fly(battle, shields, swords, dt) {
    battle.shots = battle.shots.filter(shot => {
      const { target, from } = shot;
      shot.life -= dt;
      if (target.hp <= 0 || shot.life <= 0) return false;
      const angle = angleTo(shot, target), step = (shot.stone ? STONE_SPEED : ARROW_SPEED) * dt;
      if (!shot.stone) {
        const guard = (from.side === "squad" ? shields : swords).find(unit => unit !== target && unit.hp > 0 && between(unit, shot) < 15 && (from.side !== "squad" || covers(unit, from)));
        if (guard) {
          guard.hurtUntil = battle.time + .1;
          hurt(battle, guard, from.stats.attack * (guard.type === "shield" ? ARROW_BLOCKED : SWORD_COVER), from);
          if (battle.time > (guard.blockedAt ?? 0)) { guard.blockedAt = battle.time + 2; say(battle, guard, "Blocked", "dull"); }
          return false;
        }
      }
      if (between(shot, target) > step + 8) { shot.x += Math.cos(angle) * step; shot.y += Math.sin(angle) * step; return true; }
      const blocked = !shot.stone && target.type === "shield" && covers(target, from), blunted = !shot.stone && target.type === "swordsman";
      const best = from.type === "archer" && (target.type === "axe" || target.type === "shield" && !blocked);
      hurt(battle, target, from.stats.attack * (blocked ? shot.reach < 75 ? .5 : ARROW_BLOCKED : blunted ? SWORD_COVER : 1), from, { best });
      if (blocked && battle.time > (target.blockedAt ?? 0)) { target.blockedAt = battle.time + 2; say(battle, target, "Blocked", "dull"); }
      if (best && target.type === "shield" && battle.time > (target.backAt ?? 0)) { target.backAt = battle.time + 2; say(battle, target, "In the back!", "best"); }
      return false;
    });
  }

  const goTo = (unit, spot, speed) => { unit.goal = spot; unit.pace = speed; };
  function closeIn(battle, unit, target, rivals, speed = unit.stats.speed) {
    const reach = unit.stats.reach, away = between(unit, target);
    if (away > reach) goTo(unit, target, speed);
    else if (battle.time >= unit.attackAt) {
      if (!unit.stats.windup) swing(battle, unit, target, rivals);
      else { unit.windup = { started: battle.time, ends: battle.time + unit.stats.windup, target }; unit.look = angleTo(unit, target); }
    }
  }

  function commandSquad(battle, squad, foes, dt) {
    const { line, king } = battle, close = nearest(foes, line);
    if (battle.order === "follow" && battle.engaged && close) {
      const front = foes.filter(unit => between(unit, line) < between(close, line) + 130);
      const middle = { x: front.reduce((sum, unit) => sum + unit.x, 0) / front.length, y: front.reduce((sum, unit) => sum + unit.y, 0) / front.length };
      const turn = Math.atan2(Math.sin(angleTo(line, middle) - line.angle), Math.cos(angleTo(line, middle) - line.angle));
      if (between(line, middle) > 60) line.angle += Math.max(-.9 * dt, Math.min(.9 * dt, turn));
      const gap = between(close, line), speed = gap > 170 ? 95 : gap > 52 ? 42 : 0;
      line.x += Math.cos(line.angle) * speed * dt; line.y += Math.sin(line.angle) * speed * dt;
      // The line goes no farther from the King than he can call, so he can lead it back or to one side.
      const away = between(line, king);
      if (away > KING_REACH) { const pull = Math.min(away - KING_REACH, 130 * dt); line.x += (king.x - line.x) / away * pull; line.y += (king.y - line.y) / away * pull; }
    } else {
      const { heading } = king, x = king.x - heading.x * 45, y = king.y - heading.y * 45, away = Math.hypot(x - line.x, y - line.y), step = Math.min(away, 215 * dt);
      if (away > .5) { line.x += (x - line.x) / away * step; line.y += (y - line.y) / away * step; }
      const wanted = Math.atan2(heading.y, heading.x), turn = Math.atan2(Math.sin(wanted - line.angle), Math.cos(wanted - line.angle));
      line.angle += turn * Math.min(1, dt * 5);
    }
    const fighting = battle.order === "follow" && battle.engaged;
    const mass = fighting ? { x: foes.reduce((sum, unit) => sum + unit.x, 0) / foes.length, y: foes.reduce((sum, unit) => sum + unit.y, 0) / foes.length } : null;
    const shields = foes.filter(unit => unit.type === "shield");
    for (const unit of squad) {
      const { stats } = unit, place = placeInLine(battle, unit, squad), toPlace = between(unit, place);
      const home = () => { if (toPlace > 4) goTo(unit, place, fighting ? Math.min(stats.speed, 40 + toPlace * 3) : Math.min(260, toPlace * 6)); else unit.look = line.angle; };
      if (!fighting) { unit.path = null; home(); continue; }
      if (unit.type === "archer") {
        home();
        if (battle.time < unit.attackAt) continue;
        let best = null, least = Infinity;
        for (const foe of foes) {
          const away = between(unit, foe);
          if (away > stats.reach) continue;
          const stopped = foe.type === "shield" && covers(foe, unit) || shieldInTheWay(unit, foe, shields);
          const cost = away + (stopped ? 400 : 0) - (foe.type === "axe" ? 70 : 0) - (away < 60 ? 200 : 0) + foe.hp * .2;
          if (cost < least) { best = foe; least = cost; }
        }
        if (best) { shoot(battle, unit, best); unit.goal = null; }
        continue;
      }
      if (unit.type === "cavalry") { commandRider(battle, unit, foes, mass); continue; }
      // Whoever is in reach comes first, then whoever is near this one's place in the line.
      let target = null, least = Infinity;
      for (const foe of foes) {
        const away = between(unit, foe), out = between(place, foe);
        if (out > stats.leash + stats.reach && away > stats.reach) continue;
        const cost = away + (foe.type === "shield" ? 12 : 0) - (foe.tiredUntil > battle.time ? 25 : 0) + out * .3;
        if (cost < least) { target = foe; least = cost; }
      }
      if (target) closeIn(battle, unit, target, foes); else home();
    }
  }
  function commandRider(battle, unit, foes, mass) {
    const { line } = battle, ax = Math.cos(line.angle), ay = Math.sin(line.angle);
    const prey = unit.prey, wanted = foe => foe.stats.shoots ? 0 : foe.type === "shield" ? 300 : foe.type === "axe" ? 900 : foe.tiredUntil > battle.time ? 200 : 500;
    if (!prey || prey.hp <= 0 || !foes.includes(prey) || battle.time > (unit.preyUntil ?? 0)) {
      let least = Infinity;
      for (const foe of foes) {
        const cost = wanted(foe) + between(unit, foe) + (foe.hunters || 0) * 60 - (foe === prey ? 80 : 0);
        if (cost < least) { unit.prey = foe; least = cost; }
      }
      unit.preyUntil = battle.time + 1.2;
    }
    const target = unit.prey;
    target.hunters = (target.hunters || 0) + 1;
    // Around the end of their line first, never through it.
    if (!unit.path && (target.stats.shoots || target.type === "shield")) {
      const across = spot => (spot.x - mass.x) * -ay + (spot.y - mass.y) * ax, side = Math.sign(across(unit)) || 1;
      unit.path = { side, step: 0 };
    }
    if (unit.path && unit.path.step < 2) {
      const across = spot => (spot.x - mass.x) * -ay + (spot.y - mass.y) * ax, wide = Math.max(...foes.map(foe => Math.abs(across(foe)))) + 85;
      const deep = unit.path.step ? 70 : -40, side = unit.path.side;
      const spot = { x: mass.x - ay * wide * side + ax * deep, y: mass.y + ax * wide * side + ay * deep };
      if (between(unit, spot) < 40 || unit.path.step && between(unit, target) < 80) unit.path.step++;
      goTo(unit, spot, unit.stats.speed);
      return;
    }
    if (target.type === "shield" && between(unit, target) > unit.stats.reach) {
      goTo(unit, { x: target.x + ax * 22, y: target.y + ay * 22 }, unit.stats.speed);
      return;
    }
    closeIn(battle, unit, target, foes);
  }

  function commandCamp(battle, foes, squad, dt) {
    if (!battle.engaged || !squad.length) return;
    const { wall, camp } = battle, front = nearest(squad, wall);
    if (camp.advance) {
      const turn = Math.atan2(Math.sin(angleTo(wall, front) - wall.angle), Math.cos(angleTo(wall, front) - wall.angle));
      if (between(wall, front) > 70) wall.angle += Math.max(-.35 * dt, Math.min(.35 * dt, turn));
      if (between(wall, front) > 55) { wall.x += Math.cos(wall.angle) * camp.advance * dt; wall.y += Math.sin(wall.angle) * camp.advance * dt; }
    }
    const crowd = new Map();
    for (const foe of foes) if (foe.target?.hp > 0) crowd.set(foe.target, (crowd.get(foe.target) || 0) + 1);
    // With nobody left to shield, the bearers break up and go for the squad.
    const wallStands = foes.some(foe => foe.type === "shield") && foes.some(foe => foe.type !== "shield");
    for (const foe of foes) {
      const { stats } = foe;
      foe.hunters = 0;
      if (foe.stunnedUntil > battle.time || foe.tiredUntil > battle.time) continue;
      if (stats.charge) { commandCharger(battle, foe, squad, dt); continue; }
      const place = stats.wall !== undefined && wallStands ? { x: wall.x - Math.cos(wall.angle) * stats.wall - Math.sin(wall.angle) * foe.across * 42, y: wall.y - Math.sin(wall.angle) * stats.wall + Math.cos(wall.angle) * foe.across * 42 } : null;
      if (foe.windup) {
        if (battle.time < foe.windup.ends) continue;
        const { target } = foe.windup;
        foe.windup = null;
        if (target.hp > 0 && between(foe, target) < stats.reach + 16) swing(battle, foe, target, squad);
        else foe.attackAt = battle.time + stats.every * .6;
        continue;
      }
      if (stats.shoots) {
        const target = nearest(squad, foe), away = between(foe, target);
        if (away > stats.reach) goTo(foe, place ?? target, stats.speed);
        else if (stats.shoots === "stone" && away < 115 && battle.time < foe.attackAt - .5) goTo(foe, { x: foe.x * 2 - target.x, y: foe.y * 2 - target.y }, stats.speed);
        else if (battle.time >= foe.attackAt) {
          const inRange = squad.filter(unit => between(unit, foe) < stats.reach);
          shoot(battle, foe, away < 50 ? target : inRange[Math.floor(battle.random() * inRange.length)]);
        } else if (place && between(place, foe) > 12) goTo(foe, place, stats.speed);
        continue;
      }
      if (foe.type === "shield") {
        const target = nearest(squad, foe);
        if (!(foe.turnedUntil > battle.time)) foe.look = place && between(foe, target) > 70 ? wall.angle : angleTo(foe, target);
        const looking = foe.look;
        if (between(foe, target) <= stats.reach) closeIn(battle, foe, target, squad);
        else if (place) { if (between(foe, place) > 5) goTo(foe, place, stats.speed); }
        else goTo(foe, target, stats.speed);
        foe.look = looking;
        continue;
      }
      if (foe.type === "axe") {
        const target = nearest(squad, foe);
        if (place && between(foe, target) > 105) { if (between(foe, place) > 5) goTo(foe, place, stats.speed); }
        else closeIn(battle, foe, target, squad);
        continue;
      }
      if (battle.time - battle.startedAt < foe.index * (camp.trickle || 0)) continue;
      // Rats spread over the whole squad, so that they come from all sides.
      if (!(foe.target?.hp > 0) || battle.time > (foe.thinkAt ?? 0)) {
        let least = Infinity;
        const old = foe.target;
        for (const unit of squad) {
          const cost = between(unit, foe) + (crowd.get(unit) || 0) * 26 - (unit === old ? 60 : 0);
          if (cost < least) { foe.target = unit; least = cost; }
        }
        crowd.set(foe.target, (crowd.get(foe.target) || 0) + 1);
        foe.thinkAt = battle.time + .8 + battle.random() * .4;
      }
      closeIn(battle, foe, foe.target, squad);
    }
  }
  // A charger paws the ground, runs straight through the line at whoever stands in the back, and is out of breath after it.
  function commandCharger(battle, foe, squad, dt) {
    const { charge } = foe.stats, { dash } = foe;
    if (dash) {
      const step = charge.speed * dt;
      foe.x += dash.x * step; foe.y += dash.y * step; foe.step += dt * 26; dash.left -= step;
      foe.look = Math.atan2(dash.y, dash.x);
      if (Math.abs(dash.x) > .15) foe.facing = Math.sign(dash.x);
      const spear = squad.find(unit => unit.type === "spearman" && battle.time >= (unit.braceAt ?? 0) && between(unit, foe) < unit.stats.brace.reach);
      if (spear) {
        const { brace } = spear.stats;
        spear.braceAt = battle.time + brace.every;
        spear.attackUntil = battle.time + .22;
        const angle = angleTo(spear, foe);
        spear.aim = { x: Math.cos(angle), y: Math.sin(angle) }; spear.look = angle;
        foe.dash = null; foe.stunnedUntil = battle.time + brace.stun; foe.chargeAt = battle.time + charge.every;
        say(battle, foe, "Stopped!", "best");
        hurt(battle, foe, brace.damage, spear, { best: true });
        return;
      }
      for (const unit of squad) {
        if (dash.struck.has(unit) || between(unit, foe) > 25) continue;
        dash.struck.add(unit);
        const full = unit === dash.target;
        hurt(battle, unit, full ? charge.damage : unit.type === "swordsman" ? charge.brush : charge.damage * .7, foe, { best: full });
        const side = Math.sign((unit.x - foe.x) * -dash.y + (unit.y - foe.y) * dash.x) || 1;
        unit.shove = { x: -dash.y * side * 150 + dash.x * 60, y: dash.x * side * 150 + dash.y * 60, until: battle.time + .2 };
      }
      if (dash.left <= 0) { foe.dash = null; foe.tiredUntil = battle.time + charge.tired; foe.chargeAt = battle.time + charge.every; }
      return;
    }
    if (foe.windup) {
      const { target } = foe.windup;
      foe.look = angleTo(foe, target);
      if (battle.time < foe.windup.ends) return;
      foe.windup = null;
      const away = between(foe, target) || 1;
      foe.dash = { x: (target.x - foe.x) / away, y: (target.y - foe.y) / away, left: away + 35, target, struck: new Set() };
      return;
    }
    const back = ["archer", "cavalry", "spearman", "swordsman"];
    const close = nearest(squad, foe), away = between(foe, close);
    if (battle.time - battle.startedAt >= foe.chargeAt || battle.time >= foe.chargeAt && foe.charged) {
      if (away > charge.from) { goTo(foe, close, foe.stats.speed); return; }
      if (away < 95 && foe.charged && !(foe.backUntil < battle.time)) {
        // Room for another run.
        foe.backUntil ??= battle.time + 1.4;
        const angle = angleTo(close, foe);
        goTo(foe, { x: foe.x + Math.cos(angle) * 60, y: foe.y + Math.sin(angle) * 60 }, foe.stats.speed * 1.35);
        return;
      }
      const inRange = squad.filter(unit => between(unit, foe) < charge.from + 190);
      const target = inRange.sort((a, b) => back.indexOf(a.type) - back.indexOf(b.type) || between(a, foe) - between(b, foe))[Math.floor(battle.random() * Math.min(3, inRange.length))];
      if (!target) return;
      foe.charged = true; foe.backUntil = undefined;
      foe.windup = { started: battle.time, ends: battle.time + charge.ready, target };
      return;
    }
    if (foe.charged || away < 60) closeIn(battle, foe, close, squad);
    else if (away > charge.from) goTo(foe, close, foe.stats.speed);
  }

  function move(battle, units, dt) {
    const { field } = battle;
    for (const unit of units) {
      let vx = 0, vy = 0;
      if (unit.shove && battle.time < unit.shove.until) { vx = unit.shove.x; vy = unit.shove.y; }
      else if (unit.goal) {
        const away = between(unit, unit.goal) || 1, speed = Math.min(unit.pace, away * 8);
        vx = (unit.goal.x - unit.x) / away * speed; vy = (unit.goal.y - unit.y) / away * speed;
        if (unit.type !== "shield") unit.look = Math.atan2(vy, vx);
      }
      unit.moving = Math.hypot(vx, vy) > 8;
      // Speeds change over a few frames, so nobody jerks.
      unit.vx = (unit.vx || 0) + (vx - (unit.vx || 0)) * Math.min(1, dt * 11);
      unit.vy = (unit.vy || 0) + (vy - (unit.vy || 0)) * Math.min(1, dt * 11);
      unit.x += unit.vx * dt; unit.y += unit.vy * dt;
      if (unit.stats.impact) unit.run = unit.moving ? (unit.run || 0) + Math.hypot(unit.vx, unit.vy) * dt : (unit.run || 0) * .9;
      unit.step = unit.moving ? unit.step + Math.hypot(unit.vx, unit.vy) * dt * .09 : 0;
    }
    // Nobody stands inside anybody else. A line of swordsmen and spearmen holds its ground against a push.
    const firmness = unit => unit.dash ? 0 : unit.type === "swordsman" || unit.type === "shield" ? 3 : unit.type === "cavalry" || unit.type === "rat" ? .8 : 1.5;
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j], dx = b.x - a.x, dy = b.y - a.y, room = a.side === b.side ? a.type === "rat" ? 24 : 30 : 27;
      if (Math.abs(dx) >= room || Math.abs(dy) >= room || a.dash || b.dash) continue;
      const away = Math.hypot(dx, dy) || .01;
      if (away >= room) continue;
      const push = Math.min((room - away) * .5, 120 * dt), fa = firmness(a), fb = firmness(b), shareA = fb / (fa + fb);
      a.x -= dx / away * push * shareA * 2; a.y -= dy / away * push * shareA * 2;
      b.x += dx / away * push * (1 - shareA) * 2; b.y += dy / away * push * (1 - shareA) * 2;
    }
    for (const unit of units) {
      unit.x = Math.max(30, Math.min(field.width - 30, unit.x));
      unit.y = Math.max(60, Math.min(field.height - 30, unit.y));
      const looks = Math.cos(unit.look);
      if (Math.abs(looks) > .3) unit.facing = Math.sign(looks);
      unit.goal = null;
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
    commandSquad(battle, squad, foes, dt);
    commandCamp(battle, foes, squad, dt);
    fly(battle, foes.filter(unit => unit.type === "shield"), squad.filter(unit => unit.type === "swordsman"), dt);
    battle.units = battle.units.filter(unit => unit.hp > 0);
    move(battle, battle.units, dt);
    const left = side => battle.units.some(unit => unit.side === side);
    if (!left("camp")) battle.result = "won"; else if (!left("squad")) battle.result = "lost";
  }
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
  return { STEP, TROOPS, FOES, CAMPS, JOBS, create, step, simulate };
})();
if (typeof module !== "undefined") module.exports = Battle;
