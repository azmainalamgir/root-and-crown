"use strict";

// World positions use CSS pixels. The camera converts them to screen positions.
const WORLD = { width: 2240, height: 1520 };
const WALK_SPEED = 172;
const BUILD_TIME_MS = 6000;
const BRIDGE = { y: 795, halfHeight: 30 };
const resources = { food: 20, wood: 40, stone: 20, population: 3, capacity: 5 };
const animals = [
  { kind: "fox", name: "Fox", x: 1110, y: 760, radius: 12, facing: 1, step: 0 },
  { kind: "rabbit", name: "Rabbit", x: 1241, y: 816, radius: 11, facing: -1, step: 0 },
  { kind: "badger", name: "Badger", x: 1045, y: 868, radius: 13, facing: 1, step: 0 },
];
const keys = new Set();
const moveKeys = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"]);
const canvas = document.querySelector("#world");
const ctx = canvas.getContext("2d", { alpha: false });
const camera = { x: 0, y: 0, width: 0, height: 0 };
const buttons = [...document.querySelectorAll("[data-character]")];
const help = document.querySelector("#help");
const helpToggle = document.querySelector("#help-toggle");
const buildToggle = document.querySelector("#build-toggle");
const buildMenu = document.querySelector("#build-menu");
const placementPanel = document.querySelector("#placement-panel");
const placementStatus = document.querySelector("#placement-status");
const placeButton = document.querySelector("#place-building");
const thumbstick = document.querySelector("#thumbstick");
const thumb = thumbstick.querySelector("span");
const touch = { id: null, x: 0, y: 0 };
let selected = 0;
let needsDraw = true;
let placement = null;
const constructionSites = [];

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function riverX(y) {
  return 700 + Math.sin((y - 520) / 215) * 102 + Math.sin(y / 87) * 19;
}

function riverHalfWidth(y) {
  return 81 + Math.sin(y / 143) * 16;
}

// The same river outline is used for painting and collision.
function inWater(x, y) {
  return Math.abs(y - BRIDGE.y) > BRIDGE.halfHeight &&
    Math.abs(x - riverX(y)) < riverHalfWidth(y);
}

const bridgeRows = [-1, -.5, 0, .5, 1].map(offset => BRIDGE.y + offset * BRIDGE.halfHeight);
const bridgeLeft = Math.min(...bridgeRows.map(y => riverX(y) - riverHalfWidth(y))) - 18;
const bridgeRight = Math.max(...bridgeRows.map(y => riverX(y) + riverHalfWidth(y))) + 18;
const gardenFootprint = [[-59, -42], [35, -50], [69, -6], [-25, 13]];
const cottageFootprint = [[-71, -31], [81, -31], [81, 21], [-71, 21]];
const buildings = [
  { name: "Farm", kind: "garden", cost: { wood: 8 }, footprint: gardenFootprint,
    production: { resource: "food", intervalMs: 3000 } },
  { name: "Lumber Mill", kind: "mill", cost: { wood: 12, stone: 4 }, footprint: [[-59, -41], [53, -41], [53, 16], [-59, 16]],
    production: { resource: "wood", intervalMs: 4000 } },
  { name: "Quarry", kind: "quarry", cost: { wood: 10, stone: 6 }, footprint: [[-50, -40], [52, -40], [52, 15], [-50, 15]],
    production: { resource: "stone", intervalMs: 5000 } },
  { name: "Cottage", kind: "cottage", cost: { wood: 10, stone: 6 }, footprint: cottageFootprint },
  { name: "Barracks", kind: "barracks", cost: { wood: 16, stone: 10 }, footprint: [[-77, -38], [85, -38], [85, 23], [-77, 23]] },
];

const landmarks = [
  { kind: "tree", x: 935, y: 572, radius: 24, size: 1.25, tone: 0 },
  { kind: "pine", x: 1011, y: 624, radius: 17, size: .9, tone: 1 },
  { kind: "tree", x: 1080, y: 519, radius: 20, size: 1.1, tone: 2 },
  { kind: "cottage", x: 1211, y: 648, radius: 49 },
  { kind: "fountain", x: 1148, y: 706, radius: 23 },
  { kind: "cottage", x: 1436, y: 723, radius: 36, size: .79, roof: "clay" },
  { kind: "cottage", x: 1009, y: 1000, radius: 36, size: .77, roof: "ochre" },
  { kind: "pine", x: 1325, y: 558, radius: 19, size: 1.1, tone: 0 },
  { kind: "tree", x: 1403, y: 625, radius: 21, size: 1.2, tone: 1 },
  { kind: "garden", x: 1360, y: 805, footprint: gardenFootprint },
  { kind: "rock", x: 1170, y: 854, radius: 18, size: .95 },
  { kind: "rock", x: 1305, y: 923, radius: 28, size: 1.45 },
  { kind: "rock", x: 1355, y: 932, radius: 16, size: .9 },
  { kind: "pine", x: 929, y: 948, radius: 20, size: 1.15, tone: 0 },
  { kind: "tree", x: 1125, y: 1005, radius: 23, size: 1.3, tone: 2 },
  { kind: "tree", x: 1512, y: 876, radius: 23, size: 1.2, tone: 0 },
];

// A repeatable random sequence keeps decorations from shifting between visits.
let seed = 219;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

for (let row = 55; row < WORLD.height; row += 83) {
  for (let column = 32; column < WORLD.width; column += 85) {
    const x = column + random() * 68;
    const y = row + random() * 65;
    if (Math.abs(x - riverX(y)) < riverHalfWidth(y) + 44) continue;
    if (x > 887 && x < 1550 && y > 495 && y < 1010) continue;
    if (x < 930 && Math.abs(y - BRIDGE.y) < 52) continue;
    if (x > 1440 && Math.abs(y - 720) < 60) continue;
    if (landmarks.some(item => Math.hypot(item.x - x, item.y - y) < 58)) continue;
    if (random() < .20) continue;

    const size = .75 + random() * .57;
    const choice = random();
    const kind = choice < .11 ? "rock" : choice < .59 ? "pine" : "tree";
    landmarks.push({ kind, x, y, size, radius: 18 * size, tone: Math.floor(random() * 3) });
  }
}

const solidLandmarks = landmarks.filter(item => item.radius > 0 || item.footprint);

function overlapsFootprint(x, y, radius, corners) {
  let inside = true;
  for (let index = 0; index < corners.length; index++) {
    const [ax, ay] = corners[index];
    const [bx, by] = corners[(index + 1) % corners.length];
    const dx = bx - ax;
    const dy = by - ay;
    if (dx * (y - ay) - dy * (x - ax) < 0) inside = false;
    const along = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    if (Math.hypot(x - ax - along * dx, y - ay - along * dy) < radius) return true;
  }
  return inside;
}

function canStand(x, y, radius) {
  if (x < radius || y < radius || x > WORLD.width - radius || y > WORLD.height - radius) return false;

  // Sample around the character's feet so it stops just short of the bank.
  if (inWater(x, y)) return false;
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4;
    if (inWater(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius)) return false;
  }
  return !solidLandmarks.some(item => item.footprint
    ? overlapsFootprint(x - item.x, y - item.y, radius, item.footprint)
    : Math.hypot(item.x - x, item.y - y) < radius + item.radius);
}

function moveAnimal(animal, dx, dy) {
  // Handle each axis separately so diagonal movement can slide along an obstacle.
  if (canStand(animal.x + dx, animal.y, animal.radius)) animal.x += dx;
  if (canStand(animal.x, animal.y + dy, animal.radius)) animal.y += dy;
}

function selectAnimal(index) {
  if (index === selected) return;
  animals[selected].step = 0;
  selected = index;
  needsDraw = true;

  // Center immediately when switching, even if the next animal is far away.
  updateCamera();
  buttons.forEach((button, number) => button.setAttribute("aria-pressed", number === index));
  document.querySelector("#selection").textContent = animals[index].name + " selected";
}

function setHelp(open) {
  if (!open && help.contains(document.activeElement)) helpToggle.focus();
  help.hidden = !open;
  helpToggle.setAttribute("aria-expanded", open);
  if (open) stopTouch();
  if (open) closeBuild();
}

function updateResourceHud() {
  for (const [name, amount] of Object.entries(resources)) {
    document.getElementById(name).textContent = amount;
  }
}

function costLabel(cost) {
  return Object.entries(cost).map(([name, amount]) => amount + " " + name).join(" · ");
}

function closeBuild(restoreFocus = false) {
  buildMenu.hidden = true;
  placementPanel.hidden = true;
  buildToggle.setAttribute("aria-expanded", "false");
  delete canvas.parentElement.dataset.placing;
  placement = null;
  needsDraw = true;
  if (restoreFocus) buildToggle.focus();
}

function toggleBuild() {
  if (!buildMenu.hidden || placement) {
    closeBuild(true);
    return;
  }
  setHelp(false);
  buildMenu.hidden = false;
  buildToggle.setAttribute("aria-expanded", "true");
  buildMenu.querySelector("button").focus();
}

function footprintBounds(item, footprint) {
  const scale = item.size || 1;
  return {
    left: item.x + scale * Math.min(...footprint.map(([x]) => x)),
    right: item.x + scale * Math.max(...footprint.map(([x]) => x)),
    top: item.y + scale * Math.min(...footprint.map(([, y]) => y)),
    bottom: item.y + scale * Math.max(...footprint.map(([, y]) => y)),
  };
}

function boundsOverlap(a, b) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

function circleOverlaps(bounds, item, radius) {
  const x = clamp(item.x, bounds.left, bounds.right);
  const y = clamp(item.y, bounds.top, bounds.bottom);
  return Math.hypot(x - item.x, y - item.y) <= radius;
}

function placementProblem(item) {
  const bounds = footprintBounds(item, item.footprint);
  if (bounds.left < 0 || bounds.top < 0 || bounds.right > WORLD.width || bounds.bottom > WORLD.height) {
    return "Keep the whole building inside the map.";
  }
  const bridge = { left: bridgeLeft, right: bridgeRight, top: BRIDGE.y - 33, bottom: BRIDGE.y + 41 };
  if (boundsOverlap(bounds, bridge)) return "Leave the bridge clear.";
  // Sample the full depth of the footprint. A two-pixel margin covers bends between rows.
  for (let row = bounds.top; ; row = Math.min(row + 4, bounds.bottom)) {
    const reach = riverHalfWidth(row) + 2;
    if (bounds.left <= riverX(row) + reach && bounds.right >= riverX(row) - reach) return "Build on dry land.";
    if (row === bounds.bottom) break;
  }
  for (const obstacle of solidLandmarks) {
    const footprint = obstacle.footprint || (obstacle.kind === "cottage" ? cottageFootprint : null);
    const overlaps = footprint
      ? boundsOverlap(bounds, footprintBounds(obstacle, footprint))
      : circleOverlaps(bounds, obstacle, obstacle.kind === "fountain" ? 34 : obstacle.radius);
    if (overlaps) return "Leave space around scenery and buildings.";
  }
  if (animals.some(animal => circleOverlaps(bounds, animal, animal.radius))) return "Move the animalfolk out of the way.";
  if (Object.entries(item.cost).some(([name, amount]) => resources[name] < amount)) return "You need more supplies.";
  return "";
}

function refreshPlacement() {
  if (!placement) return;
  const problem = placementProblem(placement);
  const message = problem || "Ready to place.";
  if (placementStatus.textContent !== message) {
    placementStatus.textContent = message;
    placeButton.disabled = Boolean(problem);
    needsDraw = true;
  }
}

function startPlacement(building) {
  const animal = animals[selected];
  placement = { ...building, x: animal.x + animal.facing * 100, y: animal.y + 46 };
  buildMenu.hidden = true;
  placementPanel.hidden = false;
  buildToggle.setAttribute("aria-expanded", "false");
  canvas.parentElement.dataset.placing = "";
  document.querySelector("#placement-title").textContent = building.name + " · " + costLabel(building.cost);
  refreshPlacement();
  (placeButton.disabled ? document.querySelector("#cancel-building") : placeButton).focus();
  needsDraw = true;
}

function movePlacement(x, y) {
  placement.x = Math.round(x);
  placement.y = Math.round(y);
  refreshPlacement();
  needsDraw = true;
}

function confirmPlacement() {
  if (!placement) return;
  if (placementProblem(placement)) {
    refreshPlacement();
    return;
  }
  const { name, kind, x, y, footprint, cost, production } = placement;
  const landmark = { kind, x, y, footprint };
  const readyAt = performance.now() + BUILD_TIME_MS;
  const site = { ...landmark, ...getScenerySprite(landmark), name, production, readyAt, progress: 0 };
  if (production) site.nextYieldAt = readyAt + production.intervalMs;
  solidLandmarks.push(landmark);
  scenery.push(site);
  constructionSites.push(site);
  for (const [resource, amount] of Object.entries(cost)) resources[resource] -= amount;
  updateResourceHud();
  document.querySelector("#build-announcement").textContent = name + " construction started.";
  closeBuild(true);
}

function updateConstruction(now) {
  const completed = [];
  let suppliesChanged = false;
  for (const site of constructionSites) {
    if (site.progress < 1) {
      site.progress = clamp(1 - (site.readyAt - now) / BUILD_TIME_MS, 0, 1);
      if (site.progress === 1) completed.push(site.name);
      if (isVisible(site)) needsDraw = true;
    }
    if (site.production && now >= site.nextYieldAt) {
      // Count every elapsed interval and retain the time toward the next one.
      const { resource, intervalMs } = site.production;
      const units = 1 + Math.floor((now - site.nextYieldAt) / intervalMs);
      resources[resource] += units;
      site.nextYieldAt += units * intervalMs;
      suppliesChanged = true;
    }
  }
  if (completed.length) {
    document.querySelector("#build-announcement").textContent = completed.join(", ") + " construction complete.";
  }
  if (suppliesChanged) {
    updateResourceHud();
    refreshPlacement();
  }
}

function updateCamera() {
  const animal = animals[selected];
  camera.x = clamp(animal.x - camera.width / 2, 0, WORLD.width - camera.width);
  camera.y = clamp(animal.y - camera.height / 2, 0, WORLD.height - camera.height);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  // Keep curves crisp on Retina screens while limiting the drawing buffer on phones.
  const density = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * density));
  canvas.height = Math.max(1, Math.round(height * density));
  // Zoom in on big displays while keeping the camera inside the world.
  const zoom = Math.max(clamp(Math.min(width / 1250, height / 730), .76, 1.4),
    width / WORLD.width, height / WORLD.height);
  camera.width = width / zoom;
  camera.height = height / zoom;
  updateCamera();
  needsDraw = true;
}

function update(dt) {
  const animal = animals[selected];
  const right = keys.has("d") || keys.has("arrowright");
  const left = keys.has("a") || keys.has("arrowleft");
  const down = keys.has("s") || keys.has("arrowdown");
  const up = keys.has("w") || keys.has("arrowup");
  const dx = Number(right) - Number(left) + touch.x;
  const dy = Number(down) - Number(up) + touch.y;
  const length = Math.hypot(dx, dy);
  const x = animal.x;
  const y = animal.y;
  if (length > 0) {
    const distance = WALK_SPEED * dt / Math.max(1, length);
    moveAnimal(animal, dx * distance, dy * distance);
    if (dx !== 0 && animal.facing !== Math.sign(dx)) {
      animal.facing = Math.sign(dx);
      needsDraw = true;
    }
  }
  const walked = Math.hypot(animal.x - x, animal.y - y);
  if (walked > 0 || animal.step !== 0) needsDraw = true;
  if (walked > 0) refreshPlacement();
  animal.step = walked > 0 ? animal.step + walked * .18 : 0;
  updateCamera();
}

// Drawing helpers work with any 2D context so portraits can reuse the animals.
function ellipse(paint, x, y, rx, ry, color) {
  paint.fillStyle = color;
  paint.beginPath();
  paint.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  paint.fill();
}

function polygon(paint, color, points) {
  paint.fillStyle = color;
  paint.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) paint.moveTo(x, y);
    else paint.lineTo(x, y);
  });
  paint.closePath();
  paint.fill();
}

function line(paint, color, width, points) {
  paint.strokeStyle = color;
  paint.lineWidth = width;
  paint.lineCap = "round";
  paint.lineJoin = "round";
  paint.beginPath();
  paint.moveTo(...points[0]);
  for (const point of points.slice(1)) paint.lineTo(...point);
  paint.stroke();
}

function riverPath(extra, offset = 0) {
  const path = new Path2D();
  path.moveTo(riverX(-12) - riverHalfWidth(-12) - extra + offset, -12);
  for (let y = -8; y <= WORLD.height + 12; y += 4) path.lineTo(riverX(y) - riverHalfWidth(y) - extra + offset, y);
  for (let y = WORLD.height + 12; y >= -12; y -= 4) path.lineTo(riverX(y) + riverHalfWidth(y) + extra + offset, y);
  path.closePath();
  return path;
}

function drawRiver(paint) {
  const water = riverPath(0);
  fillShape(paint, riverPath(19), "#628744");
  fillShape(paint, riverPath(12), "#bd965e");

  // Slanted cuts give the earthen banks a top edge and exposed faces.
  for (const side of [-1, 1]) {
    for (let y = -10; y < WORLD.height; y += 12 + random() * 10) {
      const edge = riverX(y) + side * riverHalfWidth(y);
      const next = riverX(y + 15) + side * riverHalfWidth(y + 15);
      polygon(paint, side === 1 ? "#967949" : "#bea16d", [
        [edge, y - 3], [edge + side * 11, y + 1], [next + side * 11, y + 13], [next, y + 16],
      ]);
      line(paint, "#d6b77c", 1.8, [[edge + side * 11, y + 1], [next + side * 11, y + 13]]);
    }
  }

  fillShape(paint, water, "#92c6b7");
  paint.save();
  paint.clip(water);
  fillShape(paint, riverPath(-5), "#63b2b7");
  fillShape(paint, riverPath(-16, -6), "#4e9faf");
  fillShape(paint, riverPath(-37, 5), "#398b9f");
  for (let index = 0; index < 105; index++) {
    const y = random() * WORLD.height;
    const x = riverX(y) + (random() * 2 - 1) * riverHalfWidth(y);
    const length = 7 + random() * 26;
    const ripple = new Path2D();
    ripple.moveTo(x - length, y + 2);
    ripple.bezierCurveTo(x - 6, y - 4, x + 6, y + 5, x + length, y - 1);
    paint.strokeStyle = index % 4 === 0 ? "#b9dad09a" : "#89c6c361";
    paint.lineWidth = index % 4 === 0 ? 2 : 1.5;
    paint.stroke(ripple);
  }
  paint.restore();

  // Anchor occasional stones into the banks with warm and cool facets.
  for (let index = 0; index < 62; index++) {
    const y = random() * WORLD.height;
    if (Math.abs(y - BRIDGE.y) < 47) continue;
    const side = index % 2 ? 1 : -1;
    const x = riverX(y) + side * (riverHalfWidth(y) + 7 + random() * 9);
    const size = 3 + random() * 8;
    ellipse(paint, x + 2, y + 1, size + 1, size * .5, "#566d5b86");
    polygon(paint, "#909988", [[x - size, y], [x - size * .65, y - size * .65],
      [x + size * .4, y - size * .72], [x + size, y - 1], [x + size * .45, y + size * .4], [x - size * .5, y + 3]]);
    polygon(paint, "#c0bea0", [[x - size * .9, y - 1], [x - size * .65, y - size * .65],
      [x + size * .4, y - size * .72], [x + size * .5, y - size * .35]]);
  }
}

function drawTrail(paint) {
  paint.lineCap = "round";
  paint.lineJoin = "round";
  paint.beginPath();
  paint.moveTo(282, 840);
  paint.bezierCurveTo(450, 900, 480, 791, bridgeLeft, BRIDGE.y);
  paint.lineTo(bridgeRight, BRIDGE.y);
  paint.bezierCurveTo(954, 799, 1048, 830, 1103, 785);
  paint.bezierCurveTo(1217, 692, 1312, 723, 1410, 736);
  paint.bezierCurveTo(1525, 755, 1610, 667, 1830, 671);
  paint.moveTo(1085, 798);
  paint.bezierCurveTo(1124, 829, 1202, 839, 1218, 913);
  paint.bezierCurveTo(1240, 1010, 1298, 1110, 1465, 1150);
  paint.moveTo(1128, 765);
  paint.quadraticCurveTo(1147, 697, 1211, 660);
  for (const [width, color] of [[79, "#9d9b57"], [70, "#c3a36a"], [59, "#e6c391"]]) {
    paint.strokeStyle = color;
    paint.lineWidth = width;
    paint.stroke();
  }
  const square = new Path2D("M 1028 777 Q 1031 741 1058 718 Q 1089 679 1154 670 Q 1202 662 1234 690 Q 1278 714 1245 749 Q 1228 775 1197 787 Q 1156 818 1109 811 Q 1053 817 1028 777 Z");
  fillShape(paint, square, "#e9ca98");
  // Inset stones create worn paving, with a quieter surface between buildings.
  const stones = [];
  paint.lineWidth = 44;
  for (let y = 516; y < 1165; y += 13) {
    for (let x = 300; x < 1850; x += 19) {
      const offset = x + random() * 13;
      const inSquare = paint.isPointInPath(square, offset, y);
      if (random() < (inSquare ? .26 : .73) || (!inSquare && !paint.isPointInStroke(offset, y))) continue;
      stones.push([offset, y, 8 + random() * 13]);
    }
  }
  for (const [x, y, width] of stones) {
    polygon(paint, "#be9e72", [[x - 1, y + 2], [x + 3, y - 2], [x + width, y - 1],
      [x + width + 3, y + 4], [x + width - 1, y + 8], [x + 2, y + 7]]);
    polygon(paint, "#f2dcb0", [[x - 1, y + 1], [x + 3, y - 3], [x + width, y - 2],
      [x + width + 2, y + 3], [x + width - 1, y + 6], [x + 2, y + 5]]);
  }
}

function drawBridge(paint) {
  const width = bridgeRight - bridgeLeft;
  paint.fillStyle = "#284b4a70";
  paint.fillRect(bridgeLeft + 7, BRIDGE.y - 27, width, 66);
  paint.fillStyle = "#654530";
  paint.fillRect(bridgeLeft, BRIDGE.y - 33, width, 74);
  const plankColors = ["#cd9b62", "#b88752", "#c39259"];
  for (let plank = 0; plank < width - 2; plank += 11) {
    const x = bridgeLeft + plank;
    paint.fillStyle = plankColors[Math.floor(plank / 11) % plankColors.length];
    paint.fillRect(x, BRIDGE.y - 30, Math.min(10, width - plank), 60);
    if (plank + 8 < width) {
      line(paint, "#875c3f6e", 1.5, [[x + 3, BRIDGE.y - 16], [x + 5, BRIDGE.y - 2], [x + 4, BRIDGE.y + 13]]);
    }
  }
  line(paint, "#9e6c46", 2, [[bridgeLeft + 3, BRIDGE.y + 37], [bridgeRight - 3, BRIDGE.y + 37]]);
  for (const y of [BRIDGE.y - 32, BRIDGE.y + 32]) {
    line(paint, "#664a36", 8, [[bridgeLeft, y], [bridgeRight, y]]);
    line(paint, "#c49964", 3, [[bridgeLeft, y - 2], [bridgeRight, y - 2]]);
    for (const x of [bridgeLeft, bridgeLeft + width / 3, bridgeRight - width / 3, bridgeRight]) {
      paint.fillStyle = "#6c4f35";
      paint.fillRect(x - 4, y - 7, 8, 11);
      ellipse(paint, x, y - 7, 5, 3, "#ddad73");
    }
  }
}

// Paint the static terrain once; each frame only draws the portion the camera sees.
function makeGround() {
  const ground = document.createElement("canvas");
  ground.width = WORLD.width;
  ground.height = WORLD.height;
  const paint = ground.getContext("2d", { alpha: false });
  paint.fillStyle = "#829457";
  paint.fillRect(0, 0, WORLD.width, WORLD.height);
  const lawn = paint.createRadialGradient(1140, 764, 75, 1140, 764, 960);
  lawn.addColorStop(0, "#b5c574");
  lawn.addColorStop(.45, "#97b266");
  lawn.addColorStop(1, "#658954");
  paint.fillStyle = lawn;
  paint.fillRect(0, 0, WORLD.width, WORLD.height);

  for (let index = 0; index < 360; index++) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    const color = random() < .5 ? "#d3cc861a" : "#3c62331a";
    ellipse(paint, x, y, 12 + random() * 82, 8 + random() * 44, color);
  }

  drawTrail(paint);
  for (let index = 0; index < 4200; index++) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    const color = random() < .55 ? "#fff3b82b" : "#486d3828";
    ellipse(paint, x, y, 1 + random() * 3.5, 1 + random() * 1.2, color);
  }

  drawRiver(paint);
  for (let index = 0; index < 82; index++) {
    const y = 14 + random() * (WORLD.height - 28);
    if (Math.abs(y - BRIDGE.y) < 43) continue;
    const side = index % 2 ? 1 : -1;
    const x = riverX(y) + side * (riverHalfWidth(y) + 5);
    line(paint, "#355f49", 2, [[x, y], [x - 4, y - 7]]);
    line(paint, "#608449", 2, [[x, y], [x + 2, y - 10]]);
    line(paint, "#b29c59", 2, [[x + 2, y - 10], [x + 2, y - 13]]);
    line(paint, "#6b944e", 2, [[x + 1, y], [x + 7, y - 6]]);
  }
  drawBridge(paint);
  for (let index = 0; index < 1800; index++) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    if (Math.abs(x - riverX(y)) < riverHalfWidth(y) + 12) continue;
    if (!canStand(x, y, 5)) continue;
    drawFlowers(paint, x, y, index % 8 === 0, index % 3 === 0 ? "#e9aa7f" : "#fff0bb");
  }
  // Low plantings frame the village entrances without changing walkable ground.
  for (const [x, y] of [[884, 753], [935, 855], [1007, 650], [1081, 668], [1240, 544],
    [1294, 677], [1281, 851], [1453, 818], [1410, 917], [1068, 963]]) {
    ellipse(paint, x + 3, y + 1, 22, 7, "#4c6a404c");
    for (const [dx, dy, size] of [[-12, -3, 7], [-4, -8, 10], [7, -5, 9], [15, -2, 6]]) {
      ellipse(paint, x + dx, y + dy, size, size * .75, "#507b49");
      ellipse(paint, x + dx - 2, y + dy - 3, size * .7, size * .47, "#7ea156");
      ellipse(paint, x + dx + 1, y + dy - 4, 2.2, 1.8, dx < 0 ? "#f4cc7f" : "#d78161");
    }
  }
  return ground;
}

const ground = makeGround();

function drawFlowers(paint, x, y, petals, color) {
  line(paint, "#618746a6", 1.5, [[x - 3, y - 3], [x, y], [x + 2, y - 5]]);
  if (!petals) return;
  ellipse(paint, x - 3, y - 4, 2.8, 2.1, color);
  ellipse(paint, x + 3, y - 6, 2.5, 2.1, color);
}

const pineBough = new Path2D("M -43 0 Q -33 -10 -32 -20 Q -22 -26 -20 -38 Q -9 -44 0 -63 Q 11 -45 21 -38 Q 21 -30 32 -21 Q 34 -9 43 -3 Q 36 6 23 3 Q 12 11 2 6 Q -10 12 -24 5 Q -37 8 -43 0 Z");
const pineLight = new Path2D("M -37 -2 Q -26 -13 -26 -24 Q -18 -28 -14 -41 Q -4 -47 0 -61 Q 5 -45 9 -41 Q 6 -34 17 -28 Q 12 -25 19 -21 Q 12 -13 3 -16 Q -5 -6 -16 -8 Q -27 2 -37 -2 Z");
const oakCrown = new Path2D("M -41 -34 C -57 -43 -50 -59 -42 -64 C -48 -77 -36 -84 -24 -84 C -25 -96 -7 -104 7 -95 C 18 -100 34 -91 34 -79 C 49 -78 54 -62 48 -54 C 57 -45 51 -33 43 -30 C 40 -17 21 -14 12 -23 C 2 -14 -13 -17 -19 -24 C -30 -19 -42 -25 -41 -34 Z");
const oakSun = new Path2D("M -43 -56 C -46 -66 -35 -76 -27 -76 C -34 -87 -18 -94 -10 -93 C -1 -100 12 -94 14 -87 C 26 -88 35 -79 30 -70 C 43 -67 44 -54 33 -49 C 29 -40 15 -42 10 -47 C 2 -38 -12 -41 -17 -49 C -29 -43 -42 -47 -43 -56 Z");

function drawTree(paint, tree) {
  const palettes = [
    ["#2f5b47", "#407554", "#629660", "#91b575"],
    ["#3c6747", "#537f4c", "#7fa659", "#a9bd6e"],
    ["#4a6f43", "#6f934d", "#99b664", "#bfcb7d"],
  ];
  const [edge, dark, middle, light] = palettes[tree.tone];
  paint.scale(tree.size, tree.size);
  ellipse(paint, 16, 3, 40, 14, "#3c583e49");
  ellipse(paint, 1, 2, 17, 7, "#3f573d42");
  polygon(paint, "#76573c", [[-12, 4], [-7, -11], [-5, -46], [6, -51],
    [8, -17], [12, 2], [6, 5], [0, 1], [-7, 5]]);
  line(paint, "#b0885a", 3.5, [[-7, 0], [-3, -13], [-2, -36]]);
  if (tree.kind === "pine") {
    for (const [x, y, width, height, shade] of [[0, -12, 1, .76, edge],
      [-3, -30, .85, .83, dark], [2, -49, .67, .91, dark]]) {
      paint.save();
      paint.translate(x, y);
      paint.scale(width, height);
      fillShape(paint, pineBough, shade);
      fillShape(paint, pineLight, middle);
      ellipse(paint, -14, -20, 7, 3, light);
      paint.restore();
    }
    return;
  }

  fillShape(paint, oakCrown, edge, "#36543f");
  paint.save();
  paint.translate(-1, -5);
  paint.scale(.94, .93);
  fillShape(paint, oakCrown, dark);
  paint.restore();
  fillShape(paint, oakSun, middle);
  for (const [x, y, width] of [[-20, -75, 11], [-6, -85, 9], [10, -71, 12], [-35, -57, 7]]) {
    ellipse(paint, x, y, width, 4, light);
    ellipse(paint, x - 3, y - 3, width * .55, 4.2, light);
  }
  for (const [x, y] of [[-19, -40], [3, -33], [29, -49]]) {
    ellipse(paint, x, y, 7, 4, dark);
    ellipse(paint, x - 2, y - 2, 4, 2.5, middle);
  }
}

function drawRock(paint, rock) {
  paint.scale(rock.size, rock.size);
  ellipse(paint, 6, 2, 25, 11, "#344d3650");
  polygon(paint, "#586865", [[-22, 1], [-21, -12], [-10, -25], [8, -29], [23, -19], [26, -3],
    [16, 7], [-6, 10]]);
  polygon(paint, "#7e8c80", [[-20, -12], [-10, -24], [8, -28], [22, -19], [12, -12], [-8, -7]]);
  polygon(paint, "#a3aa92", [[-10, -23], [6, -26], [17, -20], [6, -15], [-7, -14]]);
  polygon(paint, "#6e8051", [[-21, 0], [-11, 1], [-8, 6], [-17, 5]]);
}

const roofColors = {
  blue: ["#344c5b", "#517e9e", "#33566e", "#91b2c0"],
  clay: ["#704137", "#c76b4b", "#98483b", "#e99c75"],
  ochre: ["#765232", "#d4984f", "#a96c31", "#efc078"],
};

function drawWindow(paint, x, y, slope) {
  paint.save();
  paint.transform(1, slope, 0, 1, x, y);
  polygon(paint, "#704e38", [[-11, -13], [11, -13], [11, 11], [-11, 11]]);
  polygon(paint, "#395359", [[-8, -10], [8, -10], [8, 8], [-8, 8]]);
  polygon(paint, "#75949a", [[-7, -9], [7, -9], [-1, 0], [-7, 1]]);
  line(paint, "#dfb580", 2, [[0, -9], [0, 8]]);
  line(paint, "#dfb580", 2, [[-7, -1], [7, -1]]);
  line(paint, "#a97b55", 4, [[-13, 11], [13, 11]]);
  line(paint, "#ecc392", 2, [[-13, 9], [13, 9]]);
  paint.restore();
}

function drawCottage(paint, roof) {
  const [edge, sun, shade, trim] = roofColors[roof];
  ellipse(paint, 14, 3, 88, 26, "#4d56394d");
  polygon(paint, "#697366", [[-71, -13], [7, 9], [81, -18], [81, -7], [8, 21], [-71, -3]]);
  polygon(paint, "#a4a38c", [[-71, -13], [7, 9], [81, -18], [75, -23], [8, 2], [-64, -19]]);
  polygon(paint, "#d7a877", [[-64, -54], [8, -33], [8, 11], [-64, -10]]);
  polygon(paint, "#f1d39b", [[8, -33], [42, -91], [75, -54], [75, -16], [8, 11]]);
  polygon(paint, "#976b50", [[-64, -54], [8, -33], [8, -24], [-64, -45]]);
  polygon(paint, "#ba9268", [[8, -33], [42, -91], [75, -54], [75, -46], [43, -76], [8, -24]]);
  line(paint, "#774f3c", 5, [[-62, -51], [-62, -12], [8, 9], [73, -17], [73, -53]]);
  line(paint, "#865a40", 5, [[8, -34], [8, 9]]);
  line(paint, "#926347", 4, [[-27, -37], [-27, -2]]);
  line(paint, "#b58259", 5, [[13, -28], [71, -49]]);
  line(paint, "#a37551", 4, [[42, -77], [42, -40]]);
  line(paint, "#ad7e56", 3, [[22, -40], [33, -32]]);
  drawWindow(paint, -46, -29, .28);
  drawWindow(paint, 60, -34, -.38);

  // A recessed door and three offset stone treads share the gable's angle.
  polygon(paint, "#604437", [[25, 3], [25, -22], [29, -30], [43, -35], [49, -31], [49, -6]]);
  polygon(paint, "#a06b45", [[29, 0], [29, -23], [34, -28], [44, -32], [44, -6]]);
  line(paint, "#83553d", 1.5, [[34, -23], [34, -3]]);
  line(paint, "#bd885a", 1.5, [[41, -28], [41, -6]]);
  ellipse(paint, 40, -13, 2, 2.5, "#efc170");
  polygon(paint, "#797766", [[23, 6], [50, -4], [60, -1], [60, 8], [33, 18], [23, 14]]);
  polygon(paint, "#b2a184", [[23, 6], [50, -4], [55, -2], [28, 8]]);
  polygon(paint, "#ccbda0", [[28, 11], [55, 1], [60, 4], [33, 14]]);

  // Tiles follow the roof's two receding axes.
  polygon(paint, shade, [[-42, -117], [42, -93], [83, -56], [0, -79]]);
  polygon(paint, edge, [[-76, -53], [4, -29], [42, -89], [80, -51], [84, -56],
    [43, -97], [-42, -121], [-77, -59]]);
  polygon(paint, sun, [[-75, -59], [-42, -121], [43, -97], [4, -35]]);
  for (let row = 1; row <= 4; row++) {
    const x = -42 - row * 6.8;
    const y = -121 + row * 12.4;
    line(paint, edge, 1.25, [[x + 1, y], [x + 82 - row, y + 24]]);
    line(paint, trim, 1.3, [[x + 2, y + 2], [x + 80 - row, y + 25]]);
    for (let tile = 1; tile <= 4; tile++) {
      const offset = tile * 16 - (row % 2) * 7;
      line(paint, edge, 1.25, [[x + offset, y + offset * .29],
        [x + offset + 5, y + offset * .29 - 9]]);
    }
  }
  line(paint, trim, 3, [[-42, -121], [43, -97], [81, -55]]);
  line(paint, trim, 2, [[-74, -59], [4, -36], [43, -97]]);
  polygon(paint, "#92644e", [[-18, -106], [-18, -133], [-3, -129], [-3, -102]]);
  polygon(paint, "#6f4c43", [[-3, -129], [9, -134], [9, -108], [-3, -102]]);
  polygon(paint, "#d69e78", [[-21, -134], [-8, -140], [12, -134], [-3, -127]]);
  polygon(paint, "#674944", [[-15, -134], [-8, -137], [5, -134], [-3, -131]]);
  line(paint, "#654a38", 3, [[54, -48], [54, -24]]);
  polygon(paint, "#a7463a", [[51, -47], [66, -52], [66, -33], [59, -35], [51, -28]]);
  polygon(paint, "#f2cc80", [[55, -39], [59, -43], [63, -42], [59, -37]]);

  for (const [x, y] of [[-57, -7], [-39, 2], [70, -13]]) {
    ellipse(paint, x, y, 12, 6, "#515b3b85");
    ellipse(paint, x - 4, y - 3, 7, 6, "#628348");
    ellipse(paint, x + 4, y - 5, 7, 6, "#87a25a");
    ellipse(paint, x + 4, y - 8, 2.5, 2, "#ebad74");
  }
}

function drawFountain(paint) {
  ellipse(paint, 8, 4, 38, 20, "#4e503638");
  ellipse(paint, 0, 2, 34, 21, "#a58c62");
  ellipse(paint, 0, -1, 33, 19, "#efd5a2");
  ellipse(paint, 0, -4, 27, 16, "#818379");
  ellipse(paint, 0, -10, 27, 16, "#dedbba");
  ellipse(paint, 0, -10, 22, 12, "#65a3a4");
  line(paint, "#b1d3c4", 1.5, [[-18, -8], [-13, -5], [-7, -4]]);
  ellipse(paint, 1, -11, 9, 5, "#477c84");
  line(paint, "#b7b8a5", 8, [[0, -11], [0, -30]]);
  ellipse(paint, 0, -30, 12, 5, "#979e91");
  ellipse(paint, 0, -33, 12, 4, "#d4d5c0");
  line(paint, "#e1f5e4", 2, [[0, -34], [1, -42], [4, -37]]);
}

function drawGarden(paint) {
  polygon(paint, "#82774c", gardenFootprint);
  polygon(paint, "#a88155", [[-52, -39], [36, -43], [64, -6], [-24, 9]]);
  for (let row = 0; row < 3; row++) {
    line(paint, "#866443", 6, [[-39 + row * 8, -31 + row * 13], [34 + row * 9, -38 + row * 13]]);
    for (let column = 0; column < 5; column++) {
      const x = -35 + column * 16 + row * 8;
      const y = -34 + row * 13 - column * 1.5;
      ellipse(paint, x, y, 6, 4, "#4f7346");
      ellipse(paint, x - 2, y - 3, 3, 3, "#8b9b4c");
      ellipse(paint, x + 3, y - 2, 2, 2, "#e9af59");
    }
  }
  for (const offset of [-45, -38]) {
    line(paint, "#875f40", 4, [[-59, offset], [35, offset - 8], [69, offset + 37]]);
    line(paint, "#c09865", 2, [[-59, offset - 2], [35, offset - 10], [69, offset + 35]]);
  }
  for (const [x, y] of [[-59, -42], [-30, -45], [3, -48], [35, -50], [54, -27], [69, -6]]) {
    line(paint, "#654a35", 5, [[x, y - 11], [x, y + 6]]);
    line(paint, "#e0b478", 2, [[x - 1, y - 12], [x + 2, y - 12]]);
  }
}

function drawLumberMill(paint) {
  ellipse(paint, 1, -5, 59, 22, "#be945f");
  paint.save();
  paint.translate(13, -13);
  paint.scale(.54, .54);
  drawCottage(paint, "ochre");
  paint.restore();
  for (const [x, y] of [[-44, -11], [-36, -5], [-27, 1], [-41, -18], [-32, -12]]) {
    line(paint, "#74513a", 10, [[x, y], [x + 28, y - 8]]);
    line(paint, "#b37b4a", 3, [[x, y - 3], [x + 26, y - 10]]);
    ellipse(paint, x, y, 4.5, 5, "#e3b475");
    ellipse(paint, x, y, 2.1, 2.5, "#b07a4f");
  }
}

function drawQuarry(paint) {
  ellipse(paint, 0, -5, 54, 22, "#9c927a");
  ellipse(paint, -4, -11, 46, 19, "#baaf96");
  for (const [x, y, size] of [[13, -19, .9], [-17, -11, 1.05], [37, -5, .49], [16, 5, .58]]) {
    paint.save();
    paint.translate(x, y);
    drawRock(paint, { size });
    paint.restore();
  }
  line(paint, "#92653c", 5, [[-42, 8], [-29, -7]]);
  line(paint, "#5a6460", 5, [[-37, -12], [-24, -4], [-22, 2]]);
  line(paint, "#aab6aa", 2, [[-37, -13], [-25, -6]]);
}

function drawBarracks(paint) {
  drawCottage(paint, "clay");
  line(paint, "#624a38", 4, [[-45, 1], [-45, -58]]);
  polygon(paint, "#385c70", [[-44, -56], [-21, -50], [-23, -31], [-33, -37], [-44, -36]]);
  line(paint, "#f1ce8b", 2, [[-43, -55], [-23, -50]]);
  polygon(paint, "#e8c47b", [[-36, -49], [-31, -46], [-36, -42], [-40, -46]]);
  line(paint, "#775237", 3, [[-53, 8], [-43, -7]]);
  ellipse(paint, -48, -6, 10, 11, "#684636");
  ellipse(paint, -48, -6, 8, 9, "#d1a475");
  ellipse(paint, -48, -6, 4.3, 5, "#aa533c");
}

const animalInk = "#49372f";
const costumes = {
  fox: { jacket: "#515056", light: "#847366", boot: "#805139", stance: 3, stride: 7, lean: 3 },
  rabbit: { jacket: "#527c4d", light: "#a3b677", boot: "#9d7352", stance: 0, stride: 6, lean: 1 },
  badger: { jacket: "#537f9c", light: "#90b3c5", boot: "#655045", stance: 4, stride: 5, lean: 4 },
};

// Reuse curved outlines for the world drawings and the roster portraits.
const animalShapes = {
  tail: new Path2D("M -9 -15 C -19 4 -44 -5 -43 -29 C -37 -21 -23 -26 -17 -22 Z"),
  tailTip: new Path2D("M -43 -29 C -39 -24 -34 -23 -30 -23 Q -32 -16 -37 -14 Q -44 -21 -43 -29 Z"),
  jacket: new Path2D("M -10 -30 Q 0 -35 13 -27 L 17 -15 Q 17 -6 5 -5 L -9 -8 Q -16 -11 -15 -21 Z"),
  foxHead: new Path2D("M -16 -41 Q -17 -57 -11 -67 Q -3 -64 2 -54 Q 10 -56 16 -53 Q 22 -66 26 -63 Q 30 -59 26 -46 Q 29 -39 34 -37 Q 27 -25 9 -26 Q -6 -25 -16 -32 L -13 -35 L -19 -38 Z"),
  foxBrow: new Path2D("M -12 -53 Q -7 -51 1 -51 Q 8 -55 15 -50 Q 9 -49 5 -44 Q -1 -48 -11 -47 Z"),
  foxCheek: new Path2D("M -16 -34 Q -6 -41 6 -36 Q 9 -32 15 -36 Q 23 -40 33 -37 Q 26 -27 10 -27 Q -5 -26 -16 -34 Z"),
  scarf: new Path2D("M -13 -30 Q 0 -24 20 -29 L 17 -23 Q 3 -19 -6 -23 L -17 -15 L -15 -25 Z"),
  shield: new Path2D("M -9 -9 Q 0 -14 9 -9 L 8 0 Q 6 8 0 12 Q -7 8 -9 0 Z"),
  rabbitEar: new Path2D("M -4 1 C -10 -7 -8 -26 -2 -29 C 4 -31 9 -15 4 0 Z"),
  badgerHead: new Path2D("M -18 -36 Q -22 -50 -10 -56 Q 1 -60 12 -52 Q 17 -49 19 -44 Q 22 -40 29 -39 Q 31 -34 22 -30 Q 7 -24 -9 -27 Q -18 -29 -18 -36 Z"),
  badgerCheek: new Path2D("M -17 -37 Q -19 -47 -10 -51 Q -11 -43 -6 -38 Q -1 -35 2 -30 Q -10 -27 -17 -37 Z"),
  badgerStripe: new Path2D("M -13 -53 Q -3 -60 8 -54 Q 13 -50 15 -45 Q 15 -41 24 -39 L 28 -37 Q 25 -29 13 -29 Q 9 -35 7 -43 Q 3 -52 -3 -50 Z"),
};

function fillShape(paint, shape, fill, outline) {
  paint.fillStyle = fill;
  paint.fill(shape);
  if (outline) {
    paint.strokeStyle = outline;
    paint.lineWidth = 1.7;
    paint.lineJoin = "round";
    paint.stroke(shape);
  }
}

function drawFox(paint, swing) {
  paint.save();
  paint.translate(-13, -20);
  paint.rotate(.64 + swing * .18);
  polygon(paint, "#555357", [[-4, 2], [4, 2], [4, 19], [-1, 27], [-5, 19]]);
  polygon(paint, "#c0cbd0", [[-3, 5], [2, 5], [2, 18], [-1, 24]]);
  line(paint, "#d9ad67", 3, [[-6, 3], [5, 3]]);
  ellipse(paint, 0, -1, 5, 4.5, "#a76442");
  paint.restore();

  fillShape(paint, animalShapes.foxHead, "#df8248", animalInk);
  fillShape(paint, animalShapes.foxBrow, "#eea465");
  polygon(paint, "#a65740", [[-12, -60], [-5, -55], [-13, -48]]);
  polygon(paint, "#f0aa80", [[-11, -58], [-6, -54], [-12, -51]]);
  polygon(paint, "#a6533e", [[24, -60], [23, -50], [19, -51]]);
  fillShape(paint, animalShapes.foxCheek, "#f7e4c5");
  ellipse(paint, 11, -43, 2.5, 3.7, animalInk);
  ellipse(paint, 23, -44, 1.7, 2.9, animalInk);
  ellipse(paint, 12, -44.2, .8, 1, "#fff2d7");
  ellipse(paint, 31, -37, 3.2, 2.4, animalInk);
  line(paint, "#874530", 1.6, [[8, -49], [11, -50], [15, -48]]);
  line(paint, "#895b47", 1.2, [[21, -34], [24, -32], [27, -33]]);
  fillShape(paint, animalShapes.scarf, "#b94d40", "#723931");
  line(paint, "#ef9270", 1.7, [[-10, -28], [0, -24], [11, -25]]);

  paint.save();
  paint.translate(18, -14 - swing);
  paint.rotate(-.18);
  fillShape(paint, animalShapes.shield, "#7f583e", animalInk);
  paint.scale(.77, .78);
  fillShape(paint, animalShapes.shield, "#536672", "#c6c2a6");
  polygon(paint, "#e4b66a", [[0, -5], [4, 0], [0, 5], [-4, 0]]);
  paint.restore();
}

function drawRabbit(paint, swing) {
  for (const [x, angle] of [[1, -.28], [13, .24]]) {
    paint.save();
    paint.translate(x, -45);
    paint.rotate(angle + swing * .09);
    fillShape(paint, animalShapes.rabbitEar, "#e7c19a", animalInk);
    ellipse(paint, 0, -13, 2.8, 11, "#d28f83");
    paint.restore();
  }
  ellipse(paint, 8, -38, 18, 14, animalInk);
  ellipse(paint, 8, -38, 17, 13, "#e8c7a1");
  ellipse(paint, 15, -33, 11, 7, "#f9e6c5");
  ellipse(paint, 3, -36, 3.3, 2, "#d99c82");
  ellipse(paint, 10, -40, 2.1, 3, animalInk);
  ellipse(paint, 21, -41, 1.7, 2.7, animalInk);
  ellipse(paint, 10.5, -41, .7, .9, "#fff5dd");
  ellipse(paint, 20, -35, 2.5, 1.7, "#9b5c53");
  line(paint, "#9b6657", 1.25, [[19, -33], [16, -30], [13, -31]]);
  ellipse(paint, 5, -49, 14, 8, "#a77a44");
  ellipse(paint, 4, -51, 12, 6, "#e7b96d");
  ellipse(paint, 5, -46, 22, 4.7, "#a77a44");
  ellipse(paint, 5, -47.5, 21, 3.4, "#f1cc84");
  line(paint, "#bd9059", 2, [[-7, -49], [8, -50], [16, -49]]);
  line(paint, "#ebe1b0", 2.3, [[-6, -24], [-4, -16]]);
  line(paint, "#ebe1b0", 2.3, [[8, -24], [10, -17]]);
  polygon(paint, "#7d9f5e", [[-4, -17], [8, -18], [7, -12], [-3, -11]]);
  ellipse(paint, -4, -17, 1.1, 1.1, "#f4d18b");
  ellipse(paint, 8, -18, 1.1, 1.1, "#f4d18b");
  ellipse(paint, -12, -13, 9, 7.5, "#8d5c42");
  ellipse(paint, -12, -17, 8, 3.6, "#bd8f59");
  ellipse(paint, -12, -19, 3, 4.3, "#7b994e");
  ellipse(paint, -7.5, -18, 3.3, 2.7, "#dc954f");

  paint.save();
  paint.translate(19, -15 + swing);
  paint.rotate(.24);
  line(paint, "#654b39", 3.8, [[0, 14], [0, -22]]);
  line(paint, "#acbfc0", 2.4, [[-5, -28], [-5, -22], [0, -19], [5, -22], [5, -28]]);
  line(paint, "#acbfc0", 2.3, [[0, -20], [0, -29]]);
  ellipse(paint, 0, 0, 5, 4.5, "#e4c29e");
  paint.restore();
}

function drawBadger(paint, swing) {
  ellipse(paint, -15, -48, 7, 7, animalInk);
  ellipse(paint, -15, -48, 4, 4.3, "#8a8884");
  ellipse(paint, 8, -53, 6.5, 6, animalInk);
  fillShape(paint, animalShapes.badgerHead, "#606665", animalInk);
  fillShape(paint, animalShapes.badgerCheek, "#4c5353");
  fillShape(paint, animalShapes.badgerStripe, "#f0e7d0");
  ellipse(paint, 11, -44, 2.4, 3.1, "#292827");
  ellipse(paint, 12, -45, .8, 1, "#f3e7d0");
  ellipse(paint, 27, -38, 3.2, 2.7, "#292827");
  line(paint, "#786758", 1.2, [[18, -35], [22, -33], [25, -34]]);
  line(paint, "#b48152", 4, [[-10, -24], [-5, -13], [3, -6]]);
  line(paint, "#513e37", 4, [[-11, -11], [1, -8], [12, -11]]);
  polygon(paint, "#edb878", [[0, -11], [5, -11], [5, -7], [0, -7]]);

  paint.save();
  paint.translate(19, -16 - swing);
  paint.rotate(.56 + swing * .12);
  line(paint, "#553f34", 5, [[0, 13], [0, -17]]);
  line(paint, "#9f764d", 2.2, [[0, 11], [0, -15]]);
  polygon(paint, "#44484a", [[-9, -22], [7, -22], [10, -19], [10, -12], [-8, -12], [-10, -15]]);
  polygon(paint, "#9da9a8", [[-7, -21], [6, -21], [9, -18], [-7, -17]]);
  ellipse(paint, 0, 2, 5.5, 5, "#676760");
  paint.restore();
}

// Artwork callbacks draw at the animal's feet, facing right. A sprite renderer
// can use the same idle pose (null) and four walking frame indices (0–3).
const characterArtwork = {
  fox: (paint, frame) => drawCostumedAnimal(paint, "fox", frame, drawFox),
  rabbit: (paint, frame) => drawCostumedAnimal(paint, "rabbit", frame, drawRabbit),
  badger: (paint, frame) => drawCostumedAnimal(paint, "badger", frame, drawBadger),
};

function drawCostumedAnimal(paint, kind, frame, drawDetails) {
  const costume = costumes[kind];
  const walking = frame !== null;
  const swing = walking ? [1, 0, -1, 0][frame] : 0;
  const rise = walking ? [0, 2.4, 0, 2.4][frame] : 0;
  const stride = costume.stance + swing * costume.stride;
  line(paint, animalInk, 8, [[-5, -13], [-8 - stride, -3]]);
  ellipse(paint, -7 - stride, -2, 6, 3.7, animalInk);
  if (kind === "fox") {
    paint.save();
    paint.rotate(swing * .07);
    fillShape(paint, animalShapes.tail, "#c76b41", animalInk);
    fillShape(paint, animalShapes.tailTip, "#f2dbb7");
    paint.restore();
  } else if (kind === "rabbit") {
    ellipse(paint, -16, -16, 6, 6, "#f3dcb9");
  } else {
    ellipse(paint, -15, -22, 10, 13, animalInk);
    ellipse(paint, -16, -23, 8, 11, "#a6754a");
    ellipse(paint, -18, -25, 5, 7, "#c28d58");
    line(paint, "#694c39", 1.5, [[-23, -24], [-17, -21], [-11, -23]]);
    ellipse(paint, -17, -20, 1.4, 2, "#e4bd79");
  }
  line(paint, costume.boot, 8, [[6, -13], [7 + stride, -3 - rise]]);
  ellipse(paint, 10 + stride, -2 - rise, 6.5, 4, animalInk);
  ellipse(paint, 10 + stride, -3 - rise, 5.3, 2.6, costume.boot);
  paint.translate(walking ? costume.lean : 0, -rise);
  fillShape(paint, animalShapes.jacket, costume.jacket, animalInk);
  ellipse(paint, -6, -23, 5.5, 5, costume.light);
  line(paint, "#644836", 3.6, [[-9, -13], [2, -11], [12, -14]]);
  drawDetails(paint, swing);
}

function drawAnimal(paint, animal, active = false, portrait = false) {
  const frame = animal.step > 0 ? Math.floor(animal.step / (Math.PI / 2)) % 4 : null;
  if (!portrait) {
    ellipse(paint, 3, 1, 22, 8, "#26392f55");
    if (active) {
      paint.beginPath();
      paint.ellipse(0, 0, 23, 10, 0, 0, Math.PI * 2);
      paint.strokeStyle = "#825529";
      paint.lineWidth = 4;
      paint.stroke();
      paint.strokeStyle = "#ffe397";
      paint.lineWidth = 2.4;
      paint.stroke();
    }
  }
  paint.save();
  paint.scale(animal.facing, 1);
  characterArtwork[animal.kind](paint, frame);
  paint.restore();
}

function isVisible(item) {
  const margin = 145;
  return item.x > camera.x - margin && item.x < camera.x + camera.width + margin &&
    item.y > camera.y - margin && item.y < camera.y + camera.height + margin;
}

// Share drawings between props of the same kind and palette.
const scenerySprites = new Map();
function getScenerySprite(item) {
  const roof = item.roof || "blue";
  const key = item.kind + ":" + (item.tone ?? roof);
  if (scenerySprites.has(key)) return scenerySprites.get(key);
  const sprite = document.createElement("canvas");
  const originX = 104;
  const originY = 152;
  sprite.width = originX * 2;
  sprite.height = originY + 32;
  const paint = sprite.getContext("2d");
  paint.translate(originX, originY);
  switch (item.kind) {
    case "tree":
    case "pine": drawTree(paint, { ...item, size: 1 }); break;
    case "rock": drawRock(paint, { size: 1 }); break;
    case "cottage": drawCottage(paint, roof); break;
    case "garden": drawGarden(paint); break;
    case "mill": drawLumberMill(paint); break;
    case "quarry": drawQuarry(paint); break;
    case "barracks": drawBarracks(paint); break;
    case "fountain": drawFountain(paint); break;
  }
  // Sample the painted silhouette, including transparent gaps between fence posts.
  const pixels = paint.getImageData(0, 0, sprite.width, sprite.height).data;
  const opacity = Uint8Array.from({ length: sprite.width * sprite.height }, (_, index) => pixels[index * 4 + 3]);
  const artwork = { sprite, originX, originY, opacity };
  scenerySprites.set(key, artwork);
  return artwork;
}
const scenery = landmarks.map(item => ({ ...item, ...getScenerySprite(item) }));

function obscuresAnimal(item, animal) {
  if (animal.y >= item.y) return false;
  const size = item.size || 1;
  const x = (animal.x - item.x) / size + item.originX;
  const y = (animal.y - item.y) / size + item.originY;
  if (x < -16 || x > item.sprite.width + 16 || y < 0) return false;
  for (const height of [9, 23, 36, 48]) {
    const row = Math.floor(y - height / size);
    if (row < 0 || row >= item.sprite.height) continue;
    for (const offset of [-9, 0, 10]) {
      const column = Math.floor(x + offset / size);
      if (column < 0 || column >= item.sprite.width) continue;
      if (item.opacity[row * item.sprite.width + column] > 160) return true;
    }
  }
  return false;
}

function draw() {
  ctx.setTransform(canvas.width / camera.width, 0, 0, canvas.height / camera.height, 0, 0);
  ctx.drawImage(ground, camera.x, camera.y, camera.width, camera.height, 0, 0, camera.width, camera.height);
  ctx.translate(-camera.x, -camera.y);

  // Objects lower on the screen appear in front of objects behind them.
  const visible = [...scenery, ...animals].filter(isVisible).sort((a, b) => a.y - b.y);
  for (const item of visible) {
    if (item.sprite) {
      const size = item.size || 1;
      // Keep depth order and let the character show through foreground scenery.
      const underConstruction = item.progress < 1;
      ctx.globalAlpha = underConstruction ? .50 : 1;
      if (animals.some(animal => obscuresAnimal(item, animal))) ctx.globalAlpha *= .30;
      ctx.drawImage(item.sprite, item.x - item.originX * size, item.y - item.originY * size,
        item.sprite.width * size, item.sprite.height * size);
      ctx.globalAlpha = 1;
    } else {
      ctx.save();
      ctx.translate(item.x, item.y);
      drawAnimal(ctx, item, item === animals[selected]);
      ctx.restore();
    }
  }

  for (const site of constructionSites) {
    if (site.progress === 1 || !isVisible(site)) continue;
    const bounds = footprintBounds(site, site.footprint);
    const y = bounds.bottom + 8;
    line(ctx, "#62452e", 10, [[site.x - 28, y], [site.x + 28, y]]);
    line(ctx, "#d3b189", 5, [[site.x - 28, y], [site.x + 28, y]]);
    if (site.progress > 0) {
      line(ctx, "#f3cc73", 5, [[site.x - 28, y], [site.x - 28 + 56 * site.progress, y]]);
    }
  }

  if (placement) {
    ctx.save();
    ctx.translate(placement.x, placement.y);
    const valid = !placeButton.disabled;
    polygon(ctx, valid ? "#709f4a9e" : "#bf594da1", placement.footprint);
    line(ctx, valid ? "#416433" : "#8a372b", 3, [...placement.footprint, placement.footprint[0]]);
    const art = getScenerySprite(placement);
    ctx.globalAlpha = .60;
    ctx.drawImage(art.sprite, -art.originX, -art.originY);
    ctx.restore();
  }

  // Keep the selection marker visible when a tree canopy hides the animal.
  const { x, y } = animals[selected];
  const markerY = y - (animals[selected].kind === "rabbit" ? 88 : 79);
  polygon(ctx, "#635035", [[x - 8, markerY], [x + 8, markerY], [x, markerY + 11]]);
  polygon(ctx, "#ffe194", [[x - 6, markerY], [x + 6, markerY], [x, markerY + 8]]);
}

updateResourceHud();
const buildingOptions = document.querySelector("#building-options");
for (const building of buildings) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "help-toggle";
  button.textContent = building.name;
  const price = document.createElement("small");
  price.textContent = costLabel(building.cost);
  button.append(price);
  button.addEventListener("click", () => startPlacement(building));
  buildingOptions.append(button);
}
buildToggle.addEventListener("click", toggleBuild);
placeButton.addEventListener("click", confirmPlacement);
document.querySelector("#cancel-building").addEventListener("click", () => closeBuild(true));
canvas.addEventListener("click", event => {
  if (!placement) return;
  const bounds = canvas.getBoundingClientRect();
  movePlacement(camera.x + (event.clientX - bounds.left) * camera.width / bounds.width,
    camera.y + (event.clientY - bounds.top) * camera.height / bounds.height);
});
buttons.forEach((button, index) => {
  button.addEventListener("click", () => selectAnimal(index));
  const portrait = button.querySelector(".portrait").getContext("2d");
  portrait.translate(32, 58);
  portrait.scale(.72, .72);
  drawAnimal(portrait, animals[index], false, true);
});
helpToggle.addEventListener("click", () => setHelp(help.hidden));

function moveThumb(event) {
  if (event.pointerId !== touch.id) return;
  const bounds = thumbstick.getBoundingClientRect();
  const x = event.clientX - bounds.left - bounds.width / 2;
  const y = event.clientY - bounds.top - bounds.height / 2;
  const distance = Math.hypot(x, y);
  const reach = bounds.width * .29;
  const strength = clamp((distance - 5) / (reach - 5), 0, 1);
  touch.x = distance ? x / distance * strength : 0;
  touch.y = distance ? y / distance * strength : 0;
  thumb.style.transform = "translate(" + touch.x * reach + "px, " + touch.y * reach + "px)";
}

function stopTouch() {
  const id = touch.id;
  touch.id = null;
  touch.x = 0;
  touch.y = 0;
  thumb.style.transform = "";
  if (id !== null && thumbstick.hasPointerCapture(id)) thumbstick.releasePointerCapture(id);
}

thumbstick.addEventListener("pointerdown", event => {
  if (touch.id !== null || !help.hidden) return;
  touch.id = event.pointerId;
  thumbstick.setPointerCapture(event.pointerId);
  moveThumb(event);
});
thumbstick.addEventListener("pointermove", moveThumb);
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  thumbstick.addEventListener(type, event => {
    if (event.pointerId === touch.id) stopTouch();
  });
}
thumbstick.addEventListener("contextmenu", event => event.preventDefault());

window.addEventListener("keydown", event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (placement && event.shiftKey && key.startsWith("arrow")) {
    event.preventDefault();
    const distance = 12;
    const dx = (Number(key === "arrowright") - Number(key === "arrowleft")) * distance;
    const dy = (Number(key === "arrowdown") - Number(key === "arrowup")) * distance;
    movePlacement(clamp(placement.x + dx, camera.x, camera.x + camera.width),
      clamp(placement.y + dy, camera.y, camera.y + camera.height));
    return;
  }
  if (moveKeys.has(key)) {
    event.preventDefault();
    keys.add(key);
  }
  if (event.repeat) return;
  if (key === "1" || key === "2" || key === "3") selectAnimal(Number(key) - 1);
  if (key === "b") toggleBuild();
  if (key === "h") setHelp(help.hidden);
  if (key === "escape") {
    if (placement || !buildMenu.hidden) closeBuild(true);
    else setHelp(false);
  }
});
window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
function clearInput() {
  keys.clear();
  stopTouch();
}
window.addEventListener("blur", clearInput);
document.addEventListener("visibilitychange", clearInput);
window.addEventListener("resize", () => {
  stopTouch();
  resize();
});

let lastFrame = performance.now();
function frame(now) {
  // Limit a long frame so returning to the tab cannot jump through an obstacle.
  const seconds = clamp((now - lastFrame) / 1000, 0, .05);
  lastFrame = now;
  update(seconds);
  updateConstruction(now);
  if (needsDraw) {
    draw();
    needsDraw = false;
  }
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
