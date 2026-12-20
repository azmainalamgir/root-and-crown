"use strict";

// World positions use CSS pixels. The camera converts them to screen positions.
const WORLD = { width: 2240, height: 1520 };
const WALK_SPEED = 172;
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
const ctx = canvas.getContext("2d");
const camera = { x: 0, y: 0, width: 0, height: 0 };
const buttons = [...document.querySelectorAll("[data-character]")];
const help = document.querySelector("#help");
const helpToggle = document.querySelector("#help-toggle");
let selected = 0;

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

const landmarks = [
  { kind: "tree", x: 935, y: 572, radius: 24, size: 1.25, tone: 0 },
  { kind: "pine", x: 1011, y: 624, radius: 17, size: .9, tone: 1 },
  { kind: "tree", x: 1080, y: 519, radius: 20, size: 1.1, tone: 2 },
  { kind: "cottage", x: 1211, y: 648, radius: 49 },
  { kind: "pine", x: 1325, y: 558, radius: 19, size: 1.1, tone: 0 },
  { kind: "tree", x: 1403, y: 625, radius: 21, size: 1.2, tone: 1 },
  { kind: "garden", x: 1360, y: 805, radius: 0 },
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

const solidLandmarks = landmarks.filter(item => item.radius > 0);

function canStand(x, y, radius) {
  if (x < radius || y < radius || x > WORLD.width - radius || y > WORLD.height - radius) return false;

  // Sample around the character's feet so it stops just short of the bank.
  if (inWater(x, y)) return false;
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4;
    if (inWater(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius)) return false;
  }
  return !solidLandmarks.some(item => Math.hypot(item.x - x, item.y - y) < radius + item.radius);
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

  // Center immediately when switching, even if the next animal is far away.
  updateCamera();
  buttons.forEach((button, number) => button.setAttribute("aria-pressed", number === index));
  document.querySelector("#selection").textContent = animals[index].name + " selected";
}

function setHelp(open) {
  if (!open && help.contains(document.activeElement)) helpToggle.focus();
  help.hidden = !open;
  helpToggle.setAttribute("aria-expanded", open);
}

function updateCamera() {
  const animal = animals[selected];
  camera.x = clamp(animal.x - camera.width / 2, 0, WORLD.width - camera.width);
  camera.y = clamp(animal.y - camera.height / 2, 0, WORLD.height - camera.height);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * density));
  canvas.height = Math.max(1, Math.round(height * density));
  // Zoom in on big displays while keeping the camera inside the world.
  const zoom = Math.max(clamp(Math.min(width / 1250, height / 730), .76, 1.4),
    width / WORLD.width, height / WORLD.height);
  camera.width = width / zoom;
  camera.height = height / zoom;
  updateCamera();
}

function update(dt) {
  const animal = animals[selected];
  const right = keys.has("d") || keys.has("arrowright");
  const left = keys.has("a") || keys.has("arrowleft");
  const down = keys.has("s") || keys.has("arrowdown");
  const up = keys.has("w") || keys.has("arrowup");
  const dx = Number(right) - Number(left);
  const dy = Number(down) - Number(up);
  const length = Math.hypot(dx, dy);
  const x = animal.x;
  const y = animal.y;
  if (length > 0) {
    const distance = WALK_SPEED * dt / length;
    moveAnimal(animal, dx * distance, dy * distance);
    if (dx !== 0) animal.facing = dx;
  }
  const walked = Math.hypot(animal.x - x, animal.y - y);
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

function riverBand(paint, color, extra, offset = 0) {
  const points = [];
  for (let y = -12; y <= WORLD.height + 12; y += 4) points.push([riverX(y) - riverHalfWidth(y) - extra + offset, y]);
  for (let y = WORLD.height + 12; y >= -12; y -= 4) points.push([riverX(y) + riverHalfWidth(y) + extra + offset, y]);
  polygon(paint, color, points);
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
  for (const [width, color] of [[78, "#a8ad69"], [66, "#c2b47b"], [55, "#d8c28b"]]) {
    paint.strokeStyle = color;
    paint.lineWidth = width;
    paint.stroke();
  }
}

function drawBridge(paint) {
  const width = bridgeRight - bridgeLeft;
  paint.fillStyle = "#284b4a70";
  paint.fillRect(bridgeLeft + 7, BRIDGE.y - 27, width, 66);
  paint.fillStyle = "#795435";
  paint.fillRect(bridgeLeft, BRIDGE.y - 33, width, 66);
  for (let plank = 0; plank < width - 2; plank += 11) {
    paint.fillStyle = plank % 3 === 0 ? "#ba8852" : "#a97647";
    paint.fillRect(bridgeLeft + plank, BRIDGE.y - 30, Math.min(10, width - plank), 60);
  }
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
  const paint = ground.getContext("2d");
  paint.fillStyle = "#829457";
  paint.fillRect(0, 0, WORLD.width, WORLD.height);
  const lawn = paint.createRadialGradient(1140, 764, 75, 1140, 764, 960);
  lawn.addColorStop(0, "#aebb73");
  lawn.addColorStop(.45, "#9dab64");
  lawn.addColorStop(1, "#677e4c");
  paint.fillStyle = lawn;
  paint.fillRect(0, 0, WORLD.width, WORLD.height);

  for (let index = 0; index < 360; index++) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    const color = random() < .5 ? "#d3cc861a" : "#3c62331a";
    ellipse(paint, x, y, 12 + random() * 82, 8 + random() * 44, color);
  }

  drawTrail(paint);
  for (let index = 0; index < 6800; index++) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    const color = random() < .55 ? "#fff3b82b" : "#486d3828";
    ellipse(paint, x, y, 1 + random() * 3.5, 1 + random() * 1.2, color);
  }

  riverBand(paint, "#5d784c", 13);
  riverBand(paint, "#bdad7e", 8);
  riverBand(paint, "#87bdb0", 2);
  riverBand(paint, "#609f9e", 0);
  riverBand(paint, "#518e95", -10);
  riverBand(paint, "#4c858f", -32, -8);
  for (let index = 0; index < 215; index++) {
    const y = random() * WORLD.height;
    const x = riverX(y) + (random() * 2 - 1) * (riverHalfWidth(y) - 19);
    const width = 4 + random() * 15;
    line(paint, index % 4 === 0 ? "#c5e2c68a" : "#8bc9bb70", 1.6,
      [[x, y], [x + width * .6, y + 1.6], [x + width, y]]);
  }
  drawBridge(paint);
  return ground;
}

const ground = makeGround();

const flowers = [];
for (let index = 0; index < 1100; index++) {
  const x = random() * WORLD.width;
  const y = random() * WORLD.height;
  if (Math.abs(x - riverX(y)) < riverHalfWidth(y) + 8) continue;
  if (!canStand(x, y, 5)) continue;
  flowers.push({ x, y, petals: index % 5 === 0, color: index % 2 ? "#ead78a" : "#f7e9c5" });
}

function drawFlowers(paint, x, y, petals, color) {
  line(paint, "#5b7e48a3", 1.6, [[x - 4, y - 4], [x, y], [x + 3, y - 6]]);
  if (!petals) return;
  ellipse(paint, x - 4, y - 5, 3.1, 2.2, color);
  ellipse(paint, x + 3, y - 7, 2.8, 2.3, color);
}

function drawTree(paint, tree) {
  const palettes = [
    ["#294f42", "#39684b", "#618457", "#86a167"],
    ["#315740", "#477348", "#719451", "#9aaf66"],
    ["#3d5c3f", "#5b7946", "#8b9b50", "#afba67"],
  ];
  const [edge, dark, middle, light] = palettes[tree.tone];
  paint.scale(tree.size, tree.size);
  ellipse(paint, 10, 1, 42, 15, "#344d3652");
  line(paint, "#644e35", 12, [[-1, 1], [-1, -40]]);
  line(paint, "#997550", 4, [[-4, -2], [-4, -36]]);
  if (tree.kind === "pine") {
    for (let tier = 0; tier < 3; tier++) {
      const bottom = -10 - tier * 17;
      const width = 42 - tier * 7;
      polygon(paint, edge, [[-width, bottom - 3], [-width * .73, bottom - 23], [0, bottom - 63],
        [width * .74, bottom - 22], [width, bottom - 4], [width * .72, bottom + 3],
        [0, bottom + 7], [-width * .75, bottom + 3]]);
      polygon(paint, dark, [[-width + 3, bottom - 7], [0, bottom - 61], [width - 4, bottom - 8],
        [width * .57, bottom - 3], [-width * .5, bottom]]);
      polygon(paint, middle, [[-width + 5, bottom - 8], [0, bottom - 58], [width * .27, bottom - 17],
        [-width * .2, bottom - 9]]);
      line(paint, light, 1.5, [[-width * .7, bottom - 11], [-width * .46, bottom - 14]]);
    }
    return;
  }

  ellipse(paint, 0, -44, 45, 34, edge);
  ellipse(paint, -25, -49, 24, 26, dark);
  ellipse(paint, 23, -48, 26, 27, dark);
  ellipse(paint, -6, -68, 33, 28, dark);
  ellipse(paint, -17, -69, 25, 22, middle);
  ellipse(paint, 12, -68, 25, 21, middle);
  ellipse(paint, -32, -50, 13, 12, middle);
  line(paint, light, 2.5, [[-29, -73], [-23, -78], [-15, -79]]);
  line(paint, light, 2, [[4, -80], [11, -83], [17, -81]]);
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

function drawCottage(paint) {
  ellipse(paint, 12, 1, 89, 24, "#414b3560");
  polygon(paint, "#736044", [[-69, -42], [54, -41], [66, -5], [43, 8], [-60, 8], [-74, -2]]);
  polygon(paint, "#edc88b", [[-61, -56], [-21, -89], [44, -62], [44, 0], [-61, 0]]);
  polygon(paint, "#bd905f", [[44, -62], [66, -79], [66, -10], [44, 0]]);
  line(paint, "#8e593e", 5, [[-57, -40], [-57, -1], [42, -1], [42, -43]]);
  line(paint, "#8e593e", 4, [[-57, -13], [-18, -13], [-18, -45], [-57, -45]]);
  polygon(paint, "#375454", [[-77, -51], [-32, -109], [29, -126], [76, -81], [32, -44], [-38, -37]]);
  polygon(paint, "#587e78", [[-74, -55], [-32, -108], [29, -123], [37, -64], [-37, -41]]);
  polygon(paint, "#476762", [[-32, -108], [29, -123], [74, -81], [35, -50]]);
  polygon(paint, "#3c605d", [[-74, -54], [-32, -109], [35, -51], [-38, -37]]);
  polygon(paint, "#cc9d6a", [[-62, -50], [-32, -92], [17, -50], [-38, -42]]);
  line(paint, "#93a688", 3, [[-74, -55], [-32, -108], [28, -124]]);
  line(paint, "#759389", 2, [[-18, -96], [41, -111], [52, -99], [-7, -84]]);
  line(paint, "#759389", 2, [[5, -72], [63, -92], [72, -82], [16, -62]]);
  polygon(paint, "#875b4b", [[42, -96], [42, -131], [53, -134], [60, -128], [60, -104]]);
  line(paint, "#dc9b76", 5, [[40, -130], [53, -134], [61, -130]]);
  paint.fillStyle = "#57473a";
  paint.fillRect(1, -37, 25, 40);
  ellipse(paint, 13.5, -36, 12.5, 10, "#57473a");
  paint.fillStyle = "#86603f";
  paint.fillRect(6, -36, 15, 35);
  ellipse(paint, 18, -16, 2.5, 2.5, "#f1bf59");
  paint.fillStyle = "#537375";
  paint.fillRect(-47, -33, 19, 17);
  line(paint, "#f0ce8a", 2, [[-38, -33], [-38, -17]]);
  line(paint, "#f0ce8a", 2, [[-46, -25], [-29, -25]]);
  line(paint, "#b4a382", 6, [[-1, 6], [30, 6]]);
  line(paint, "#d6c198", 4, [[-7, 12], [33, 12]]);

  for (const x of [-55, 48]) {
    ellipse(paint, x, 4, 13, 7, "#587043");
    ellipse(paint, x - 5, 0, 8, 6, "#77934f");
    ellipse(paint, x + 6, -2, 7, 7, "#8fa25b");
    ellipse(paint, x + 6, -5, 3, 2, "#e6a56e");
  }
}

function drawGarden(paint) {
  polygon(paint, "#82774c", [[-57, -42], [36, -47], [69, -3], [-25, 13]]);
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
}

function drawAnimal(paint, animal, active = false, portrait = false) {
  const { kind, facing } = animal;
  const bob = Math.sin(animal.step) * 2;
  if (!portrait) {
    ellipse(paint, 3, 1, 21, 9, "#26392f55");
    if (active) {
      ellipse(paint, 0, 0, 21, 10, "#5f61396b");
      paint.beginPath();
      paint.ellipse(0, 0, 21, 10, 0, 0, Math.PI * 2);
      paint.strokeStyle = "#ffe397";
      paint.lineWidth = 2.4;
      paint.stroke();
    }
  }

  paint.save();
  paint.scale(facing, 1);
  paint.translate(0, -Math.abs(bob));
  const outline = "#41372e";
  const coat = { fox: "#a6473b", rabbit: "#71854d", badger: "#63848b" }[kind];
  const fur = { fox: "#db793f", rabbit: "#e5c7a0", badger: "#676d68" }[kind];

  if (kind === "fox") {
    polygon(paint, outline, [[-8, -10], [-22, -8], [-30, -12], [-36, -23], [-32, -27], [-22, -23], [-12, -24]]);
    polygon(paint, fur, [[-9, -12], [-22, -10], [-29, -14], [-33, -24], [-22, -21], [-12, -22]]);
    polygon(paint, "#f8e5bc", [[-33, -24], [-27, -22], [-25, -17], [-29, -14]]);
  } else if (kind === "rabbit") {
    ellipse(paint, -14, -13, 7, 6, "#f5dfb9");
  }

  ellipse(paint, -7, -4 + bob, 6, 5, outline);
  ellipse(paint, 8, -4 - bob, 6, 5, outline);
  ellipse(paint, 0, -15, kind === "badger" ? 17 : 14, 14, outline);
  ellipse(paint, 0, -16, kind === "badger" ? 15 : 12, 12, coat);

  if (kind === "fox") {
    polygon(paint, outline, [[-18, -33], [-18, -52], [-15, -55], [-4, -46], [5, -47], [14, -56],
      [17, -54], [19, -39], [25, -30], [15, -22], [-9, -21], [-21, -27]]);
    polygon(paint, fur, [[-16, -34], [-16, -51], [-5, -44], [6, -45], [14, -53], [17, -39],
      [22, -30], [14, -24], [-8, -23], [-19, -28]]);
    polygon(paint, "#973e31", [[-14, -48], [-8, -43], [-14, -39]]);
    polygon(paint, "#973e31", [[13, -49], [15, -41], [8, -43]]);
    polygon(paint, "#fae5c2", [[-17, -30], [-6, -34], [4, -29], [15, -34], [22, -30],
      [14, -24], [-8, -23]]);
    ellipse(paint, 15, -13, 7, 9, "#523f37");
    ellipse(paint, 15, -14, 5, 7, "#e0a459");
    ellipse(paint, 15, -14, 2, 3, "#fff0c3");
  } else if (kind === "rabbit") {
    for (const x of [-7, 8]) {
      ellipse(paint, x, -46, 6, 15, outline);
      ellipse(paint, x, -46, 4, 13, fur);
      ellipse(paint, x, -48, 2, 9, "#cf8a7a");
    }
    ellipse(paint, 0, -34, 17, 14, outline);
    ellipse(paint, 0, -34, 15, 12, fur);
    ellipse(paint, 4, -29, 11, 5, "#f8e6c6");
    ellipse(paint, 0, -41, 18, 4.5, "#b7834f");
    ellipse(paint, -1, -43, 13, 4, "#e9b864");
    ellipse(paint, -5, -13, 6, 5, "#8e5e40");
    ellipse(paint, -5, -15, 5, 2.8, "#d7a25f");
  } else {
    ellipse(paint, -13, -44, 6.5, 6.5, outline);
    ellipse(paint, 13, -44, 6.5, 6.5, outline);
    ellipse(paint, -13, -44, 4, 4, "#969587");
    ellipse(paint, 13, -44, 4, 4, "#969587");
    ellipse(paint, 0, -34, 20, 15, outline);
    ellipse(paint, 0, -34, 18, 13, fur);
    polygon(paint, "#ede4c9", [[-8, -45], [7, -47], [13, -40], [7, -33], [17, -30], [12, -23],
      [-4, -22], [-8, -28], [0, -34]]);
    line(paint, "#503d32", 4, [[-10, -18], [8, -8], [13, -10]]);
    line(paint, "#e2b26e", 3, [[-2, -15], [2, -13]]);
  }

  const eye = kind === "badger" ? "#292922" : outline;
  ellipse(paint, -7, -35, 2, 2.6, eye);
  ellipse(paint, 11, -35, 2, 2.6, eye);
  ellipse(paint, 6, -29, 2.5, 1.9, outline);
  paint.restore();
}

function isVisible(item) {
  const margin = 145;
  return item.x > camera.x - margin && item.x < camera.x + camera.width + margin &&
    item.y > camera.y - margin && item.y < camera.y + camera.height + margin;
}

function draw() {
  ctx.setTransform(canvas.width / camera.width, 0, 0, canvas.height / camera.height, 0, 0);
  ctx.drawImage(ground, camera.x, camera.y, camera.width, camera.height, 0, 0, camera.width, camera.height);
  ctx.translate(-camera.x, -camera.y);

  for (const flower of flowers) {
    if (isVisible(flower)) drawFlowers(ctx, flower.x, flower.y, flower.petals, flower.color);
  }

  // Objects lower on the screen appear in front of objects behind them.
  const visible = [...landmarks, ...animals].filter(isVisible).sort((a, b) => a.y - b.y);
  for (const item of visible) {
    ctx.save();
    ctx.translate(item.x, item.y);
    switch (item.kind) {
      case "tree":
      case "pine": drawTree(ctx, item); break;
      case "rock": drawRock(ctx, item); break;
      case "cottage": drawCottage(ctx); break;
      case "garden": drawGarden(ctx); break;
      default: drawAnimal(ctx, item, item === animals[selected]);
    }
    ctx.restore();
  }

  // Keep the selection marker visible when a tree canopy hides the animal.
  const { x, y } = animals[selected];
  polygon(ctx, "#635035", [[x - 8, y - 70], [x + 8, y - 70], [x, y - 59]]);
  polygon(ctx, "#ffe194", [[x - 6, y - 70], [x + 6, y - 70], [x, y - 62]]);
}

for (const [name, amount] of Object.entries(resources)) {
  document.getElementById(name).textContent = amount;
}
buttons.forEach((button, index) => {
  button.addEventListener("click", () => selectAnimal(index));
  const portrait = button.querySelector(".portrait").getContext("2d");
  portrait.translate(32, 61);
  portrait.scale(.83, .83);
  drawAnimal(portrait, animals[index], false, true);
});
helpToggle.addEventListener("click", () => setHelp(help.hidden));

window.addEventListener("keydown", event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (moveKeys.has(key)) {
    event.preventDefault();
    keys.add(key);
  }
  if (event.repeat) return;
  if (key === "1" || key === "2" || key === "3") selectAnimal(Number(key) - 1);
  if (key === "h") setHelp(help.hidden);
  if (key === "escape") setHelp(false);
});
window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());
document.addEventListener("visibilitychange", () => keys.clear());
window.addEventListener("resize", resize);

let lastFrame = performance.now();
function frame(now) {
  // Limit a long frame so returning to the tab cannot jump through an obstacle.
  const seconds = clamp((now - lastFrame) / 1000, 0, .05);
  lastFrame = now;
  update(seconds);
  draw();
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
