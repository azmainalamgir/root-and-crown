// How a fight looks and how the King is steered, shared by the practice fights (practice.js) and the first land (land.js).
// The rules are in battle.js, and the art comes from game.js.
const Fights = (() => {
  const SPEED = 208;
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
  // Each of your troops has a bright color of its own, as in the village, where villagers wear yellow. Enemies of every kind wear black.
  const COLORS = {
    swordsman: { name: "red", cloth: "#c4492f", dark: "#8f3323", ring: "#e0573a" },
    spearman: { name: "blue", cloth: "#4d86a8", dark: "#34607c", trim: "#2f5a78", ring: "#5b9cc4" },
    archer: { name: "green", cloth: "#638f46", dark: "#3f6d31", ring: "#4f8a3c" },
    cavalry: { name: "plum", cloth: "#a9527c", dark: "#7f3a5c", ring: "#b7649a" },
    king: { name: "royal", cloth: "#3f7fd0", dark: "#27559c", trim: "#f4e7bf" },
    camp: { name: "black", cloth: "#34323c", dark: "#1f1d26", trim: "#55505e", ring: "#26242d" },
  };
  const LEVELS = { rat: 1, raccoon: 2, badger: 3 };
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
  const drawFoe = (paint, unit) => drawSettler(paint, { level: LEVELS[unit.kind], step: 0, facing: 1, hp: 1, maxHp: 1, team: COLORS.camp, ...unit });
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
    if (job === "cavalry") { paint.translate(-2, 0); paint.scale(.78, .78); drawRider(paint, { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0, team: COLORS.cavalry }); }
    else { paint.translate(-2, 0); drawAnimal(paint, { kind: "fox", assignment: job, facing: 1, step: 0, gear: TIER, team: COLORS[job] }); }
  });
  const foeFace = (element, type) => face(element, paint => { paint.translate(-3, 0); drawFoe(paint, { ...FOES[type].look }); }, FOES[type].look.kind === "badger" ? .84 : 1);
  const TIER = { weapon: { tool: 1 }, armor: { tool: 1 } };

  // Paints every fighter once in each of their stances. Art is kept after its first use, so a fight that starts later has nothing left to prepare.
  const everyone = () => [...Object.entries(Battle.TROOPS).map(([type, stats]) => ({ side: "squad", type, stats, kind: "fox", assignment: type })), ...Object.entries(Battle.FOES).map(([type, stats]) => ({ side: "camp", type, stats, kind: stats.kind, role: stats.role }))];
  function warm(who, king) {
    const now = villageTime, strike = (before, after) => ({ started: now - before, lands: now + after, ends: now + after + .3, angle: 0 });
    const stances = king ? [{}, { step: 3 }] : [{}, { hurtUntil: now + .1 }, { act: strike(.1, .1) }, { act: strike(.3, .01) }, { act: strike(.3, -.1) }, { gallop: 1, step: 2 }, { hurtUntil: now + .1, act: strike(.1, .1) }];
    for (const stance of stances) {
      const unit = { x: view.left + 60, y: view.top + 90, facing: 1, step: 0, hp: 1, maxHp: 2, look: 0, aim: { x: 1, y: 0 }, hurtUntil: 0, stunnedUntil: now + 1, ...(king ?? who), ...stance };
      drawUnit(unit, Boolean(king));
    }
  }

  let fading = [], says = [], puffs = [];
  const view = { x: 0, y: 0, width: 1, height: 1, zoom: 1, left: 0, top: 0, density: 2 };
  const clear = () => { fading = []; says = []; puffs = []; };
  // Everything a step of the fight leaves behind for the eye. `heard` gets each event too.
  function effects(battle, heard) {
    for (const unit of battle.units) {
      if (unit.type === "cavalry") {
        unit.gallop = clamp((unit.gallop || 0) + (unit.galloping ? 6 : -5) * Battle.STEP, 0, 1);
        if (unit.target) { const dx = unit.target.x - unit.x, dy = unit.target.y - unit.y; unit.aimTilt = clamp(Math.atan2(dy, Math.abs(dx)), -1.1, 1.1); }
      }
      // Dust behind whoever gallops or charges.
      if ((unit.galloping || unit.dash) && battle.time > (unit.dustAt || 0)) { unit.dustAt = battle.time + .09; puffs.push({ x: unit.x - Math.cos(unit.look) * 16, y: unit.y - Math.sin(unit.look) * 8 + 2, at: battle.time, size: 9 }); }
    }
    for (const event of battle.events.splice(0)) {
      if (event.kind === "say") says.push({ ...event, at: battle.time });
      if (event.kind === "fell") fading.push({ unit: event.unit, at: battle.time });
      if (event.kind === "hit") for (let i = 0; i < 4; i++) puffs.push({ x: event.x + Math.cos(i * 1.6) * 14, y: event.y + Math.sin(i * 1.6) * 7, at: battle.time, size: 8 });
      heard?.(event);
    }
  }

  // Walking: drag anywhere, or the arrow keys. Returns what moves the King.
  function stick(root, pad, battleOf) {
    const drag = { id: null, x: 0, y: 0 }, held = new Set();
    const knob = document.createElement("div");
    knob.className = "practice-stick"; knob.hidden = true; knob.innerHTML = "<span></span>";
    root.append(knob);
    pad.addEventListener("pointerdown", event => {
      if (drag.id !== null || !battleOf()) return;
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
    addEventListener("keydown", event => { if (event.code in directions && battleOf()) { held.add(event.code); event.preventDefault(); } });
    addEventListener("keyup", event => held.delete(event.code));
    addEventListener("blur", () => held.clear());
    return (king, field, dt) => {
      let { x, y } = drag;
      for (const code of held) { x += directions[code][0]; y += directions[code][1]; }
      const far = Math.hypot(x, y);
      if (!far) { king.step = 0; return; }
      x /= far; y /= far;
      king.x = clamp(king.x + x * SPEED * dt, 40, field.width - 40);
      king.y = clamp(king.y + y * SPEED * dt, 90, field.height - 40);
      // Turning on the spot would swing the whole line around, so the heading follows gradually.
      const { heading } = king, hx = heading.x + (x - heading.x) * Math.min(1, dt * 6), hy = heading.y + (y - heading.y) * Math.min(1, dt * 6), length = Math.hypot(hx, hy);
      if (length > .05) { heading.x = hx / length; heading.y = hy / length; } else { heading.x = x; heading.y = y; }
      if (Math.abs(x) > .2) king.facing = Math.sign(x);
      king.step += SPEED * dt * .1;
    };
  }

  const sprites = new Map(), TUFTS = { wide: 1160, high: 1560 }, tufts = Array.from({ length: 260 }, (_, i) => [(i * 397) % TUFTS.wide - 80, (i * 611) % TUFTS.high - 60]);
  // Plain grass with a few tufts, so that nothing on the ground competes with the fighters.
  function ground(left, top, right, bottom, land) {
    ctx.fillStyle = "#a3cf5e";
    ctx.fillRect(left, top, right - left, bottom - top);
    land?.();
    // The same patch of tufts, over and over, in one stroke.
    ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = "#86b54a"; ctx.lineWidth = 2; ctx.beginPath();
    for (let ox = Math.floor((left + 80) / TUFTS.wide) * TUFTS.wide; ox < right + 80; ox += TUFTS.wide) for (let oy = Math.floor((top + 60) / TUFTS.high) * TUFTS.high; oy < bottom + 60; oy += TUFTS.high)
      for (const [tx, ty] of tufts) {
        const x = tx + ox, y = ty + oy;
        if (x > left - 10 && x < right + 10 && y > top - 10 && y < bottom + 10) { ctx.moveTo(x - 5, y - 5); ctx.lineTo(x - 1, y); ctx.lineTo(x, y - 7); ctx.lineTo(x + 2, y); ctx.lineTo(x + 6, y - 5); }
      }
    ctx.stroke();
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

  // A fighter with the ring in his troop's color, standing at the origin. In the village they carry the gear made so far, so no `gear` is given.
  function figure(paint, unit, gear) {
    const ours = unit.side === "squad", { x, y } = knockOffset(unit), pose = poseOf(unit), rides = unit.type === "cavalry", colors = COLORS[ours ? unit.type : "camp"];
    const wide = rides ? 27 : 18, high = rides ? 9 : 7;
    ellipse(paint, 0, 2, wide + 2.5, high + 2, ours ? "#fffbe8" : "#0f0e13");
    ellipse(paint, 0, 2, wide, high, colors.ring);
    if (unit.dash) paint.rotate(.16 * unit.facing);
    if (rides) { paint.translate(x, y); drawRider(paint, { ...unit, pose, team: colors }); }
    else if (ours) drawAnimal(paint, { ...unit, pose, ...(gear && { gear }), team: colors });
    else drawFoe(paint, { ...unit, pose });
  }
  function drawUnit(unit, isKing) {
    ctx.save();
    ctx.translate(unit.x, unit.y);
    ctx.scale(.86, .86); // a little smaller than in the village, so that the rows stay apart on a phone
    if (isKing) { ellipse(ctx, 0, 2, 23, 9, "#ffe28d"); drawAnimal(ctx, { ...unit, team: COLORS.king }); ctx.restore(); return; }
    const ours = unit.side === "squad";
    figure(ctx, unit, TIER);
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
  // `scenery` is a list of things with a place, `drawItem` draws those it knows, and `under` draws on the ground.
  function draw(battle, dt, { scenery, across, ahead = 170, drawItem, land, under, over }) {
    const { king } = battle, drawOne = unit => drawUnit(unit, unit === king);
    const wide = canvas.clientWidth, tall = canvas.clientHeight, density = Math.min(window.devicePixelRatio || 1, view.density);
    if (canvas.width !== Math.round(wide * density) || canvas.height !== Math.round(tall * density)) { canvas.width = Math.round(wide * density); canvas.height = Math.round(tall * density); }
    const { line, field } = battle;
    view.zoom = clamp(Math.min(wide / 1250, tall / 730), .76, 1.4);
    view.width = wide / view.zoom; view.height = tall / view.zoom;
    // In a fight it settles between the King and his line, so both sides stay on the screen.
    const close = battle.engaged && battle.order === "follow";
    const aimX = close ? king.x * .35 + line.x * .65 : king.x, aimY = close ? (king.y * .3 + line.y * .7) - 20 : king.y - ahead, ease = 1 - Math.exp(-dt * 2.6);
    view.x += (aimX - view.x) * ease; view.y += (aimY - view.y) * ease;
    const left = view.width > across ? field.width / 2 - view.width / 2 : clamp(view.x - view.width / 2, -80, field.width + 80 - view.width);
    const top = clamp(view.y - view.height / 2, -60, field.height + 150 - view.height);
    ctx.setTransform(canvas.width / view.width, 0, 0, canvas.height / view.height, 0, 0);
    ctx.translate(-left, -top);
    ground(left, top, left + view.width, top + view.height, land);
    view.left = left; view.top = top;
    under?.();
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
    const items = [...scenery.filter(inSight), ...battle.units.filter(inSight), king, ...fading.map(({ unit, at }) => ({ x: unit.x, y: unit.y, faded: unit, at }))].sort((a, b) => a.y - b.y);
    for (const item of items) {
      if (item.faded) { ctx.globalAlpha = Math.max(0, 1 - (villageTime - item.at) / .5); drawOne(item.faded); ctx.globalAlpha = 1; }
      else if (item.side || item === king) drawOne(item); else if (!drawItem?.(item)) drawScenery(item);
    }
    for (const unit of battle.units) drawSweep(unit);
    for (const shot of battle.shots) {
      if (shot.stone) { drawSlingStone(ctx, shot.x, shot.y - 24 - Math.sin(Math.PI * Math.min(1, Math.hypot(shot.target.x - shot.x, shot.target.y - shot.y) / shot.reach)) * STONE_ARC); continue; }
      ctx.save(); ctx.translate(shot.x, shot.y - 20); ctx.rotate(Math.atan2(shot.target.y - shot.y, shot.target.x - shot.x));
      line2(shot.from.side === "squad" ? "#efe0ba" : "#d98a6a");
      ctx.restore();
    }
    over?.();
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
  return { SPEED, TROOPS, FOES, COLORS, figure, drawSweep, view, clear, effects, stick, draw, drawScenery, everyone, warm, drawRider, troopFace, foeFace };
})();
