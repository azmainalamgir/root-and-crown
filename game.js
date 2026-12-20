"use strict";

// World positions use CSS pixels. The camera converts them to screen positions.
const WORLD = { width: 2240, height: 1520 };
const WALK_SPEED = 172;
const BUILD_TIME_MS = 4000;
const BRIDGE = { y: 795, halfHeight: 30 };
const resources = { food: 20, wood: 40, stone: 20, population: 3, capacity: 5 };
const animals = [
  { kind: "stag", x: 1110, y: 760, radius: 12, facing: 1, step: 0 },
  { kind: "fox", gear: "basket", x: 1241, y: 816, radius: 11, facing: -1, step: 0 },
  { kind: "fox", gear: "shield", x: 1045, y: 868, radius: 13, facing: 1, step: 0 },
];
const canvas = document.querySelector("#world");
const ctx = canvas.getContext("2d", { alpha: false });
const camera = { x: 0, y: 0, width: 0, height: 0 };
const help = document.querySelector("#help");
const helpToggle = document.querySelector("#help-toggle");
const buildToggle = document.querySelector("#build-toggle");
const buildMenu = document.querySelector("#build-menu");
const placementPanel = document.querySelector("#placement-panel");
const placementStatus = document.querySelector("#placement-status");
const placeButton = document.querySelector("#place-building");
const party = {
  target: { x: 1145, y: 758 },
  state: "At the hearth",
  operation: null,
  exploreIndex: 0,
  completedBuildings: new Set(),
};
const expeditionSites = [
  { x: 1540, y: 630, name: "Old watchtower" },
  { x: 1265, y: 1115, name: "Sunken ruin" },
  { x: 428, y: 900, name: "Mosswood edge" },
  { x: 1650, y: 1050, name: "Amber grove" },
];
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
const gardenFootprint = [[-59, -50], [69, -50], [69, 13], [-59, 13]];
const cottageFootprint = [[-71, -31], [81, -31], [81, 21], [-71, 21]];
const buildings = [
  { name: "Farm", kind: "garden", cost: { wood: 8 }, footprint: gardenFootprint,
    production: { resource: "food", intervalMs: 3000 } },
  { name: "Lumber Camp", kind: "mill", cost: { wood: 12, stone: 4 }, footprint: [[-59, -41], [53, -41], [53, 16], [-59, 16]],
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
  { kind: "hall", x: 1211, y: 648, footprint: cottageFootprint },
  { kind: "fountain", x: 1148, y: 706, radius: 23 },
  { kind: "cottage", x: 1436, y: 723, radius: 36, size: .79 },
  { kind: "cottage", x: 1009, y: 1000, radius: 36, size: .77 },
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
    if (random() < .53) continue;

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

function partyCenter() {
  return animals.reduce((center, animal) => ({ x: center.x + animal.x / animals.length, y: center.y + animal.y / animals.length }), { x: 0, y: 0 });
}

function updatePartyHud() {
  const barracks = scenery.filter(item => item.kind === "barracks" && item.progress === 1).length;
  document.querySelector("#might").textContent = 1 + barracks * 2;
  document.querySelector("#party-status").textContent = party.state + " · " + resources.population + " folk";
  const busy = Boolean(party.operation);
  document.querySelector("#explore-command").disabled = busy;
  document.querySelector("#skirmish-command").disabled = busy;
}

function orderParty(x, y, state = "Moving") {
  party.target = { x: clamp(x, 30, WORLD.width - 30), y: clamp(y, 30, WORLD.height - 30) };
  party.state = state;
  document.querySelector("#selection").textContent = state + ".";
  updatePartyHud();
  needsDraw = true;
}

function startExpedition(kind) {
  if (party.operation) return;
  const site = expeditionSites[party.exploreIndex++ % expeditionSites.length];
  const barracks = scenery.filter(item => item.kind === "barracks" && item.progress === 1).length;
  if (kind === "skirmish" && !barracks) {
    party.state = "Build Barracks to skirmish";
    updatePartyHud();
    return;
  }
  party.operation = { kind, site, arrived: false, finishAt: 0 };
  orderParty(site.x, site.y, kind === "explore" ? "Exploring " + site.name : "Marching to " + site.name);
}

function finishExpedition() {
  const operation = party.operation;
  if (!operation) return;
  const loot = operation.kind === "explore"
    ? { food: 5, wood: 7, stone: 4 }
    : { food: 8, wood: 11, stone: 9 };
  for (const [resource, amount] of Object.entries(loot)) resources[resource] += amount;
  party.operation = null;
  party.state = operation.kind === "explore" ? "Cache secured" : "Skirmish won";
  party.target = { x: 1145, y: 758 };
  document.querySelector("#build-announcement").textContent = party.state + ": supplies brought home.";
  updateResourceHud();
  updatePartyHud();
}

function setHelp(open) {
  if (!open && help.contains(document.activeElement)) helpToggle.focus();
  help.hidden = !open;
  helpToggle.setAttribute("aria-expanded", open);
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
  const center = partyCenter();
  placement = { ...building, x: center.x + 100, y: center.y + 46 };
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
      if (site.progress === 1) {
        completed.push(site.name);
        if (!party.completedBuildings.has(site)) {
          party.completedBuildings.add(site);
          if (site.kind === "cottage") {
            resources.capacity += 2;
            resources.population = Math.min(resources.population + 1, resources.capacity);
          }
          updatePartyHud();
        }
      }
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
  const center = partyCenter();
  camera.x = clamp(center.x - camera.width / 2, 0, WORLD.width - camera.width);
  camera.y = clamp(center.y - camera.height / 2, 0, WORLD.height - camera.height);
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
  const center = partyCenter();
  const distanceToTarget = Math.hypot(party.target.x - center.x, party.target.y - center.y);
  const moving = distanceToTarget > 8;
  for (const [index, animal] of animals.entries()) {
    const formation = [[-22, 5], [17, 11], [4, -17]][index];
    const goalX = party.target.x + formation[0];
    const goalY = party.target.y + formation[1];
    const dx = goalX - animal.x;
    const dy = goalY - animal.y;
    const length = Math.hypot(dx, dy);
    const beforeX = animal.x;
    const beforeY = animal.y;
    if (length > 4) {
      const step = Math.min(WALK_SPEED * dt, length);
      moveAnimal(animal, dx / length * step, dy / length * step);
      if (Math.abs(dx) > 1) animal.facing = Math.sign(dx);
    }
    const walked = Math.hypot(animal.x - beforeX, animal.y - beforeY);
    animal.step = walked > 0 ? animal.step + walked * .18 : 0;
    if (walked > 0 || animal.step !== 0) needsDraw = true;
  }
  if (!moving && party.operation && !party.operation.arrived) {
    party.operation.arrived = true;
    party.operation.finishAt = performance.now() + (party.operation.kind === "explore" ? 2600 : 3400);
    party.state = party.operation.kind === "explore" ? "Searching the wilds" : "Skirmish underway";
    updatePartyHud();
  }
  if (party.operation && party.operation.arrived && performance.now() >= party.operation.finishAt) finishExpedition();
  updateCamera();
}

// The ground, cached scenery and moving characters share these drawing helpers.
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

const ink = "#443224";

function block(paint, x, y, width, height, radius, color, border = ink, weight = 3) {
  paint.beginPath();
  paint.roundRect(x, y, width, height, radius);
  paint.fillStyle = color;
  paint.fill();
  if (border) {
    paint.strokeStyle = border;
    paint.lineWidth = weight;
    paint.stroke();
  }
}

function outlined(paint, color, points, weight = 3) {
  polygon(paint, color, points);
  line(paint, ink, weight, [...points, points[0]]);
}

function riverPath(extra) {
  const path = new Path2D();
  path.moveTo(riverX(0) - riverHalfWidth(0) - extra, 0);
  for (let y = 4; y <= WORLD.height; y += 4) {
    path.lineTo(riverX(y) - riverHalfWidth(y) - extra, y);
  }
  for (let y = WORLD.height; y >= 0; y -= 4) {
    path.lineTo(riverX(y) + riverHalfWidth(y) + extra, y);
  }
  path.closePath();
  return path;
}

function makeGround() {
  const ground = document.createElement("canvas");
  ground.width = WORLD.width;
  ground.height = WORLD.height;
  const paint = ground.getContext("2d", { alpha: false });
  paint.fillStyle = "#8bc355";
  paint.fillRect(0, 0, WORLD.width, WORLD.height);

  for (let index = 0; index < 145; index++) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    ellipse(paint, x, y, 10 + random() * 20, 4 + random() * 10, "#72ad48");
  }

  // Keep the central lawn open and use a single path to show the crossing.
  line(paint, "#dfbe78", 42, [[390, 850], [535, BRIDGE.y], [905, BRIDGE.y],
    [1035, BRIDGE.y], [1115, 765]]);
  ellipse(paint, 1190, 719, 126, 61, "#e6c684");

  paint.fillStyle = "#efcf86";
  paint.fill(riverPath(8));
  paint.fillStyle = "#3b96c6";
  paint.fill(riverPath(0));
  for (let y = 42; y < WORLD.height; y += 51) {
    const x = riverX(y) + (random() - .5) * riverHalfWidth(y);
    line(paint, "#68b0d5", 2.5, [[x, y], [x + 13, y]]);
  }

  const width = bridgeRight - bridgeLeft;
  block(paint, bridgeLeft, BRIDGE.y - 29, width, 58, 5, "#be894f");
  for (let x = bridgeLeft + 15; x < bridgeRight - 5; x += 16) {
    line(paint, "#a2693f", 2, [[x, BRIDGE.y - 24], [x, BRIDGE.y + 24]]);
  }
  for (const y of [BRIDGE.y - 29, BRIDGE.y + 29]) {
    line(paint, "#62412d", 5, [[bridgeLeft, y], [bridgeRight, y]]);
  }
  return ground;
}

const ground = makeGround();

function drawTree(paint, tree) {
  const colors = ["#56a34d", "#47884b", "#6dae49"];
  const green = colors[tree.tone];
  ellipse(paint, 0, 2, 29, 11, "#649640");
  block(paint, -8, -29, 16, 34, 4, "#a2683b");
  if (tree.kind === "pine") {
    for (const [y, width] of [[-20, 32], [-37, 27], [-53, 21]]) {
      outlined(paint, green, [[-width, y], [0, y - 39], [width, y]]);
    }
  } else {
    block(paint, -32, -74, 64, 64, 31, green);
    ellipse(paint, -11, -58, 12, 7, "#ffffff23");
  }
}

function drawRock(paint) {
  outlined(paint, "#8d9996", [[-23, 5], [-19, -14], [-5, -22], [14, -19],
    [24, -7], [19, 7], [-10, 10]]);
  polygon(paint, "#b8c1ad", [[-17, -12], [-5, -20], [13, -17], [19, -10], [-1, -7]]);
}

function drawBuilding(paint, kind) {
  const hall = kind === "hall";
  const barracks = kind === "barracks";
  const width = hall || barracks ? 144 : 122;
  const left = -width / 2;
  const roof = barracks ? ["#578ab5", "#35648d"] : ["#e47246", "#bd4936"];

  // The ridge runs horizontally across the screen. Two broad roof planes
  // project above the short south wall without rotating the map grid.
  block(paint, left, -25, width, 44, 5, "#e1ae65");
  block(paint, left - 7, -86, width + 14, 65, 9, roof[0]);
  block(paint, left - 7, -59, width + 14, 38, 7, roof[1]);
  line(paint, ink, 3, [[left - 5, -59], [-left + 5, -59]]);
  block(paint, -10, -13, 20, 32, 4, "#885034");
  for (const x of [-width / 3, width / 3]) {
    block(paint, x - 8, -12, 16, 15, 3, "#a5d9df");
  }
  if (hall || barracks) {
    block(paint, -17, -51, 34, 23, 5, hall ? "#fff1b5" : "#e4eef0");
    const emblem = hall
      ? [[-10, -45], [-5, -41], [0, -47], [5, -41], [10, -45], [8, -34], [-8, -34]]
      : [[-8, -46], [8, -46], [6, -37], [0, -32], [-6, -37]];
    polygon(paint, hall ? "#be8027" : "#35648d", emblem);
  }
}

function drawFountain(paint) {
  block(paint, -21, -22, 42, 35, 15, "#dfcfaa");
  block(paint, -15, -17, 30, 23, 11, "#6bb7cf", "#667971", 2);
}

function drawGarden(paint) {
  block(paint, -58, -49, 126, 61, 8, "#a86b40");
  for (const y of [-36, -18, 0]) {
    line(paint, "#845035", 4, [[-45, y], [55, y]]);
    for (let x = -40; x < 55; x += 18) {
      ellipse(paint, x, y, 5, 5, "#ed9c47");
      ellipse(paint, x, y - 5, 6, 3, "#507c37");
    }
  }
}

function drawLumberMill(paint) {
  block(paint, -56, -34, 107, 49, 6, "#956037");
  block(paint, -61, -61, 116, 37, 6, "#e39a50");
  line(paint, "#915330", 3, [[-59, -35], [53, -35]]);
  for (const [x, y] of [[-43, 0], [-4, 0], [-23, -12]]) {
    block(paint, x, y - 7, 42, 15, 7, "#bb7d46");
    ellipse(paint, x + 34, y, 6, 5, "#f4ca86");
  }
}

function drawQuarry(paint) {
  block(paint, -49, -39, 100, 54, 9, "#b6a689", "#645648");
  for (const [x, y, scale] of [[-23, -10, .75], [15, -13, 1], [30, 4, .53]]) {
    paint.save();
    paint.translate(x, y);
    paint.scale(scale, scale);
    drawRock(paint);
    paint.restore();
  }
}

function drawAnimal(paint, animal) {
  ellipse(paint, 0, 0, 18, 6, "#4f773d80");
  paint.save();
  paint.scale(animal.facing, 1);
  const sway = Math.sin(animal.step) * 3;
  const stag = animal.kind === "stag";
  const tunic = stag ? "#c84f3b" : animal.gear === "shield" ? "#5381ae" : "#638f46";

  if (!stag) {
    outlined(paint, "#db793c", [[-10, -14], [-24, -9], [-34, -18], [-30, -3], [-19, 1], [-8, -5]]);
    polygon(paint, "#ffedc9", [[-34, -18], [-30, -3], [-25, -1], [-25, -7]]);
  }
  block(paint, -9 + sway, -8, 7, 9, 3, "#684736");
  block(paint, 4 - sway, -8, 7, 9, 3, "#684736");
  block(paint, -14, -29, 27, 25, 8, tunic);

  const fur = stag ? "#bd854c" : "#ee863e";
  if (stag) {
    for (const x of [-10, 5]) {
      line(paint, ink, 3.5, [[x, -44], [x - 4, -55], [x - 4, -62]]);
      line(paint, ink, 3, [[x - 4, -54], [x - 11, -57], [x - 12, -61]]);
    }
    outlined(paint, fur, [[-8, -44], [-21, -49], [-18, -40], [-9, -36]]);
  } else {
    outlined(paint, fur, [[-14, -35], [-14, -53], [-3, -43], [3, -43], [9, -54], [14, -36]]);
  }
  outlined(paint, fur, [[-15, -40], [-4, -45], [11, -42], [14, -36], [24, -33],
    [21, -28], [9, -23], [-6, -24], [-15, -30]]);
  polygon(paint, "#fff0ce", [[-11, -31], [2, -34], [12, -31], [22, -32], [18, -28], [8, -24], [-5, -25]]);
  ellipse(paint, 9, -36, 2, 2, ink);
  ellipse(paint, 23, -32, 2.2, 2, ink);
  if (stag) {
    outlined(paint, "#f8cf56", [[-9, -48], [-11, -58], [-4, -54], [0, -62],
      [5, -55], [12, -59], [10, -48]], 2.5);
  } else if (animal.gear === "basket") {
    block(paint, 7, -17, 17, 12, 4, "#ba7e42");
    ellipse(paint, 16, -18, 4, 3, "#e5814f");
  } else if (animal.gear === "shield") {
    outlined(paint, "#f1ca65", [[5, -21], [20, -21], [19, -10], [13, -5], [7, -10]]);
  }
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
  const key = item.kind + ":" + (item.tone ?? "");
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
    case "rock": drawRock(paint); break;
    case "hall": drawBuilding(paint, "hall"); break;
    case "cottage": drawBuilding(paint, "cottage"); break;
    case "garden": drawGarden(paint); break;
    case "mill": drawLumberMill(paint); break;
    case "quarry": drawQuarry(paint); break;
    case "barracks": drawBuilding(paint, "barracks"); break;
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
      drawAnimal(ctx, item);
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

  // A shared pennant marks the order destination rather than a selected individual.
  const { x, y } = party.target;
  line(ctx, "#624a36", 3, [[x, y], [x, y - 31]]);
  polygon(ctx, party.operation ? "#ad4c3b" : "#e4bd67", [[x, y - 31], [x + 17, y - 25], [x, y - 17]]);
  polygon(ctx, "#fff1b7", [[x + 2, y - 28], [x + 10, y - 25], [x + 2, y - 21]]);
}

updateResourceHud();
updatePartyHud();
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
  const bounds = canvas.getBoundingClientRect();
  const x = camera.x + (event.clientX - bounds.left) * camera.width / bounds.width;
  const y = camera.y + (event.clientY - bounds.top) * camera.height / bounds.height;
  if (placement) movePlacement(x, y);
  else if (!party.operation) orderParty(x, y, "Rallying the party");
});
document.querySelector("#explore-command").addEventListener("click", () => startExpedition("explore"));
document.querySelector("#skirmish-command").addEventListener("click", () => startExpedition("skirmish"));
helpToggle.addEventListener("click", () => setHelp(help.hidden));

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
  if (event.repeat) return;
  if (key === "b") toggleBuild();
  if (key === "h") setHelp(help.hidden);
  if (key === "escape") {
    if (placement || !buildMenu.hidden) closeBuild(true);
    else setHelp(false);
  }
});
function clearInput() {
}
window.addEventListener("blur", clearInput);
document.addEventListener("visibilitychange", clearInput);
window.addEventListener("resize", () => {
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
