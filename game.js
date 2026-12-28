"use strict";

// World positions use CSS pixels. The camera converts them to screen positions.
// HOME is the hand-tuned area around the town hall and is the same in every game. The land around it is grown from the
// game's number, so each game gets new woods. Positions outside HOME can be negative.
// The normal game has two war camps in the badgers' land, in any order, and more guards in the stronghold, whichever camps
// have fallen. A village saved before there were any stays without them.
const WAR_CAMPS = ["badger armory", "badger archery camp"];
const HOME = { left: 0, top: 0, right: 2240, bottom: 1520 };
// Adding ?map=123 to the address grows the same land every time, for testing.
const ADDRESS = new URLSearchParams(location.search), TEST_MAP = Number(ADDRESS.get("map"));
// The village saved in this browser, read before anything else because its land has to be grown again. Test maps are
// never saved, so they can't replace it. See "Saving" near the end.
const SAVE_KEY = "root-and-crown-village", RELOAD_KEY = "root-and-crown-reload", SAVE_VERSION = 1;
const savedVillage = (() => {
  if (TEST_MAP) return null;
  try {
    const save = JSON.parse(localStorage.getItem(SAVE_KEY));
    return save?.version === SAVE_VERSION && save.map > 0 ? save : null;
  } catch { return null; }
})();
// What the player chose before the page loaded again: "new" for a new village, "unreadable" when the saved one didn't
// open, "new plus" for a village in New game plus, or "continue".
const reloadReason = (() => {
  try {
    const reason = sessionStorage.getItem(RELOAD_KEY);
    sessionStorage.removeItem(RELOAD_KEY);
    return reason;
  } catch { return null; }
})();
const freshStart = ["new", "new plus", "unreadable"].includes(reloadReason);
// New game plus is a harder game that opens once any King has won. HOME sits in the middle of an autumn wood with camps on
// all sides, stronger than usual and with other troops in every game (`PLUS_CAMPS`). A test map
// plays it with &plus=1 in the address.
const PLUS = freshStart ? reloadReason === "new plus" : savedVillage ? savedVillage.layout === "middle" : Boolean(TEST_MAP && ADDRESS.get("plus"));
// Villages of New game plus saved before it had the new fights keep the game they know: sieges, towers, perks and the older camps.
const OLD_PLUS = PLUS && !freshStart && Boolean(savedVillage) && !savedVillage.newFights;
const GAME_NUMBER = TEST_MAP || (!freshStart && savedVillage?.map) || 1 + Math.floor(Math.random() * 999999);
const WAR_LAND = !OLD_PLUS && (freshStart || savedVillage?.map !== GAME_NUMBER || WAR_CAMPS.some(name => savedVillage.stops?.[name]));
// HOME sits near one corner of the map, a different one from game to game, and the journey leads to the opposite corner.
// `AWAY` is the way there: 1 for east or south, -1 for west or north. Villages saved before the corner start have no
// `layout` and keep the larger map they grew on, with HOME in the middle.
const OLD_LAYOUT = !TEST_MAP && !freshStart && Boolean(savedVillage) && !["corner", "middle", "clearing"].includes(savedVillage.layout);
const AWAY = { x: chance(0, 0, 80) < .5 ? 1 : -1, y: chance(1, 0, 80) < .5 ? 1 : -1 };
// New normal villages stand in an open clearing with the river, the wildlife and the first camps farther off, on a map about a tenth
// larger. Villages saved with the "corner" layout keep the land they grew on. See "The clearing" below.
const ROOMY = !OLD_PLUS && !OLD_LAYOUT && (freshStart || !savedVillage || PLUS || savedVillage.layout === "clearing");
// There the stronghold is a whole badger town (`TOWN_WALL`). A village saved before that keeps the small one.
const BADGER_TOWN = ROOMY && (freshStart || !savedVillage || Boolean(savedVillage.badgerTown));
// Its courtyard has room for two armies. A village saved before that keeps the narrow one, with its fighters where they stood.
const WIDE_COURTYARD = BADGER_TOWN && (freshStart || !savedVillage || Boolean(savedVillage.wideCourtyard));
// There, too, fights follow the rules in battle.js, where the mix of troops decides, and look as in fights.js. Villages saved before
// that and New game plus keep the fights they know, and with them the older numbers and camps further down.
const NEW_FIGHTS = ROOMY && typeof Battle !== "undefined" && (freshStart || !savedVillage || Boolean(savedVillage.newFights));
// Villages with those fights also have the simpler village: villagers stay where the player's tap puts them (`placeWorker`), land won
// makes the village grow, and there is no stone, quarry, Dock or side river. The others keep villagers who swap jobs as needs change.
const withoutStone = amounts => { if (NEW_FIGHTS) delete amounts.stone; return amounts; };
const RIVER_SHIFT = ROOMY ? -530 : 0;
// Land between HOME and the two near edges. Rows of the squares that routes are searched on have to stay in line with the home
// bridge, so heights and margins up and down change in steps of 60.
const HOME_MARGIN = ROOMY ? { x: 1620, y: 1390 } : { x: 1090, y: 1090 };
const WORLD = OLD_LAYOUT ? { left: -5090, top: -3690, width: 12600, height: 8600 } : ROOMY ? { width: 11080, height: 7540 } : { width: 10080, height: 6880 };
if (PLUS) {
  // The town hall stands in the middle. The squares that routes are searched on start here, and their rows have to line up
  // with the home bridge as they do in other games, or large animals find no way over it.
  WORLD.left = OLD_PLUS ? -3830 : -4330;
  WORLD.top = OLD_PLUS ? -2830 : -3190;
} else if (!OLD_LAYOUT) {
  WORLD.left = AWAY.x > 0 ? HOME.left - HOME_MARGIN.x : HOME.right + HOME_MARGIN.x - WORLD.width;
  WORLD.top = AWAY.y > 0 ? HOME.top - HOME_MARGIN.y : HOME.bottom + HOME_MARGIN.y - WORLD.height;
}
WORLD.right = WORLD.left + WORLD.width;
WORLD.bottom = WORLD.top + WORLD.height;
const WALK_SPEED = 208.12;
const BUILD_SECONDS = 4;
const CLEAR_SECONDS = 10;
const WORK_RANGE = 70;
const DOORSTEP = 346; // this close to a drop-off villagers gather whatever is around
const GATHER_REACH = 1200; // how far from a drop-off villagers look for trees and rocks by themselves
const WILD_YIELD = 50;
const HAUL_LIMIT = 15;
const FARM_YIELD = 1.4; // food in each harvest; what is left over waits at the farm for the next one
// Homes fill by themselves, one villager at a time for each town hall. The place of a fallen warrior stays empty a while first.
const ARRIVAL_SECONDS = 15, HALL_ROOM = 5, COTTAGE_ROOM = 4, MOURNING_SECONDS = 45;
// Every cottage costs more wood than the one before, so the village can't grow without end.
const COTTAGE_COST = withoutStone({ wood: 100, stone: 20 }), COTTAGE_COST_RISE = 15;
const FOX_SPEED = 81.07;
const BRIDGE = { y: 795, halfHeight: 30 };
const resources = { food: 40, wood: 40, stone: NEW_FIGHTS ? 0 : 20, iron: 0, population: 3, capacity: HALL_ROOM };
const king = { kind: "stag", x: 1110, y: 760, radius: 12, facing: 1, step: 0 };
const townHall = { x: 1211, y: 611 };
const HALL_SCALE = 1.1;
const BUILDING_SCALE = 1.2;
// Each King's boost starts at the first number and moves to the next with each upgrade of his own gear.
// Gathering speed, warrior attack or flight range is multiplied by it. The King himself doesn't fight, so health is his only stat.
// These are balance guesses, to tune in play.
const rulers = {
  stag: { name: "Stag King", boost: "Gathering speed", shortBoost: "speed", gear: ["Mossy antlers", "Leafy antlers", "Golden antlers"], effect: "Villagers chop, mine, farm and walk faster.", gathering: [1.05, 1.08, 1.1], health: 200 },
  wolf: { name: "Wolf King", boost: "Warrior attack", shortBoost: "attack", gear: ["Tattered banner", "Pack banner", "Royal banner"], effect: "Swordsmen and archers hit harder.", might: [1.05, 1.08, 1.1], health: 220 },
  owl: { name: "Owl King", boost: "Flight range", gear: ["Downy feathers", "Swift feathers", "Golden feathers"], effect: "Range is how far he can fly.", range: [850, 1100, null], cooldown: [10, 5, 0], health: 160 },
};
const deliveryPoint = [townHall.x, townHall.y + 35];
let villageTime = 0;
const workers = [];
const animals = [king];

function createWorker(x, y, assignment = "idle") {
  const fox = {
    kind: "fox", name: "Villager " + (workers.length + 1), x, y, radius: 11, facing: 1, step: 0,
    assignment, auto: false, idleSince: villageTime, task: null, load: null, retryAt: 0, parking: [x, y], returnHome: false,
  };
  workers.push(fox);
  animals.push(fox);
  return fox;
}

createWorker(1220, 703, "food").auto = true;
createWorker(1202, 685, "idle");
createWorker(1248, 704, "idle");
let ruler = null;
const keys = new Set();
const stick = { pointer: null, x: 0, y: 0 };
// The King walks at full speed once the finger is this many pixels from the stick's center, and past the reach the center
// follows the finger, so turning back never takes a long drag.
const STICK_START = 8, STICK_REACH = 45;
const directions = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const canvas = document.querySelector("#world");
const ctx = canvas.getContext("2d", { alpha: false });
const camera = { x: 0, y: 0, width: 0, height: 0 };
const help = document.querySelector("#help");
const helpToggle = document.querySelector("#help-toggle");
const buildToggle = document.querySelector("#build-toggle");
const buildMenu = document.querySelector("#build-menu");
const buildingOptions = document.querySelector("#building-options");
const placementPanel = document.querySelector("#placement-panel");
const placementStatus = document.querySelector("#placement-status");
const placeButton = document.querySelector("#place-building");
const kingPicker = document.querySelector("#king-picker");
const moveStick = document.querySelector("#move-stick");
const stickKnob = moveStick.querySelector("span");
const orderButton = document.querySelector("#resource-order");
const flyButton = document.querySelector("#fly-action");
const boatButton = document.querySelector("#boat-action");
const sailHomeButton = document.querySelector("#sail-home");
const fightButton = document.querySelector("#fight-boar");
const defendButton = document.querySelector('[data-squad="defend"]');
const barracksButton = document.querySelector("#barracks-action");
const barracksPanel = document.querySelector("#barracks-panel");
const villagersPanel = document.querySelector("#villagers-panel");
let selectedBarracks = null;
// The Upgrades menu shows one kind of warrior at a time.
let shownWarrior = "swordsman", barracksTab = "train";
const arrows = [];
const snares = [];
let kingHeading = {x: 0, y: 1};
const villageDialog = document.querySelector("#village-dialog");
const cottageButton = document.querySelector("#more-homes");
const villageStatus = document.querySelector("#village-status");
const notice = document.querySelector("#game-notice");
let noticeTimeout;
const openingGuide = document.querySelector("#opening-guide");
const openingGoal = document.querySelector("#opening-goal");
const openingProgress = {
  assignedWood: false, woodPile: false, deliveredWood: false, farm: false, cottage: false,
  secondFarmer: false, mill: false, quarry: false, barracks: false, twoWarriors: false, boar: false, healed: false,
  wildcat: false, strayRats: false, strayRaccoons: false, newWeapon: false, bear: false, ratCamp: false, gaveJob: false, spearman: false,
  // Not goals: whether the player has ever ordered one by hand. Until then a tree and a rock say that they can be tapped.
  tappedTree: false, tappedRock: false, tappedBush: false,
  // The player may leave the hidden places be.
  skippedPlaces: false,
  skippedDock: false,
  skippedQuarry: false,
  skippedSpear: false,
  skippedArcher: false, skippedCavalry: false,
  // Whether the player has ever looked at a villager's job. Until then, early on, villagers say which one they picked.
  sawJobs: false,
};
let openingDismissed = false;
// The tutorial is the goals and hints that teach the basics. It starts on, and off for a player who has won before. The choice
// belongs to the player, not to one village. New game plus never has it.
const TUTORIAL_KEY = "root-and-crown-tutorial";
let tutorial = false;
function setTutorial(on) {
  tutorial = on && !PLUS;
  for (const button of document.querySelectorAll(".tutorial-switch")) {
    button.hidden = PLUS;
    button.setAttribute("aria-checked", String(tutorial));
  }
}
function toggleTutorial() {
  setTutorial(!tutorial);
  try { localStorage.setItem(TUTORIAL_KEY, tutorial ? "on" : "off"); } catch { /* it holds until the page closes */ }
  openingStep = ""; goalRest = null;
  refreshOpeningGuide();
  needsDraw = true;
}
let openingShown = "";

let openingStep = "";
// A finished goal says so for a moment. Then the box stays away for a while, so that goals don't chase the player.
const GOAL_DONE_SECONDS = 3, GOAL_REST_SECONDS = 8; // the rest includes the moment
const REST_AFTER_CAMP = 1; // seconds without a goal once the banner of a beaten camp is gone. Small cards after it show beside the goal
let goalRest = null;
const GOAL_FOLD_DISTANCE = 90;
let goalOpenedAt = null; // where the King stood when a choice of camps opened by itself
function setOpeningDetails(open) {
  goalOpenedAt = null;
  openingGoal.setAttribute("aria-expanded", String(open));
  document.querySelector("#opening-details").hidden = !open;
  refreshGoalPath();
}
// The way through the menus to the open goal, in the blue of its flag: first the button of the menu, then the button in it.
// While supplies are short, the missing ones are marked in the resource bar instead.
let goalPath = null; // { menu, target() } or { menu: "build", building }, and `short`, the names of missing supplies
let goalMarks = [];
const guideTo = (menu, target) => ({ menu, target });
function goalMark() {
  const path = goalPath, { menu, target, building, short } = path;
  if (short?.length) return null;
  if (placement) return placement.name === building && !placeButton.disabled ? placeButton : null;
  const open = buildMenu.hidden ? shownMenu() : "build";
  const tile = !upgradeTray.hidden && upgradeTray.querySelector(`[data-offer="${path.offer}"]`);
  if (tile) return tile.disabled ? null : tile;
  if (open !== menu) return document.querySelector(menu === "build" ? "#build-toggle" : MENU_BUTTONS[menu]);
  const button = target?.();
  return button && !button.disabled ? button : null;
}
function refreshGoalPath() {
  const path = openingGuide.hidden ? null : goalPath;
  for (const card of buildingOptions.children) {
    const chosen = card.dataset.building === path?.building;
    if (card.classList.contains("goal-next") === chosen) continue;
    card.classList.toggle("goal-next", chosen);
    const button = card.querySelector(".build-card"), label = button.getAttribute("aria-label").replace("Your goal: ", "");
    button.setAttribute("aria-label", chosen ? `Your goal: ${label}` : label);
  }
  // One ring at a time, and the goal's comes first, so that it never points somewhere else than the goal says.
  const marks = (path ? [goalMark(), ...(path.short ?? []).map(name => document.getElementById(name).parentElement)] : villageTime < renown.pointUntil ? [renownMark()] : []).filter(Boolean);
  for (const mark of goalMarks) if (!marks.includes(mark)) mark.classList.remove("goal-next");
  for (const mark of marks) mark.classList.add("goal-next");
  goalMarks = marks;
}
openingGoal.addEventListener("click", () => {
  events.followed = false; // the pointer goes with the box that was tapped last
  setOpeningDetails(openingGoal.getAttribute("aria-expanded") !== "true");
  needsDraw = true;
});
// What holds a goal back, in a few words, and a button for it where one tap helps. An urgent one shows even while the goal
// is folded to its title, because the village is standing still.
const idleVillagers = () => workers.filter(fox => fox.assignment === "idle").length;
// Villagers without a job, and those in a job they picked themselves, are free for whatever the player wants. Those the player gave
// a job, or who work at what they built, are not.
const isFree = fox => !isWarrior(fox) && fox.assignment !== "training" && (fox.assignment === "idle" || fox.auto);
const canTakeJob = job => workers.some(fox => isFree(fox) && fox.assignment !== job);
const jobAction = (job, label) => ({ label, act: () => changeStaffing(job, 1) });
const staffButton = job => document.querySelector(`[data-staff="${job}"] [data-change="1"]`);
const openTrain = job => ({ label: "Open Train", act: () => openBarracks(), path: guideTo("train", () => barracksPanel.querySelector(`[data-train="${job}"] [data-order]`)) });
function supplyBlocker(cost) {
  const missing = missingSupplies(cost);
  if (!missing.length) return null;
  const text = `You need ${missing.join(" and ")}.`;
  const short = Object.keys(cost).filter(name => resources[name] < cost[name]), [resource] = short;
  if (!NEW_FIGHTS && idleVillagers() && ["wood", "stone"].includes(resource)) {
    return hasWork(resource) ? { text, urgent: true, path: { short }, ...jobAction(resource, `Assign to ${resource}`) }
      : { text: `${text} Tap ${resource === "wood" ? "trees" : "rocks"} farther away.`, urgent: true, path: { short } };
  }
  if (!NEW_FIGHTS || resource !== "wood" || countOf("wood")) return { text, path: { short } };
  return { text: `${text} Tap a tree to send a villager.`, urgent: true, path: { short } };
}
// Work starts once a villager gets there, so until then the goal says the same as the label on the site.
function siteProgress(sites) {
  const open = sites.filter(site => site.progress < 1);
  if (!open.length || open.some(site => isTimedWork(site.claimed?.task))) return "Being built.";
  return open.some(site => site.claimed) ? "A villager is on the way to build it." : "Waiting for a villager to build it.";
}
function buildingBlocker(name, kind, count = 1) {
  const sites = constructionSites.filter(site => site.kind === kind);
  if (sites.length >= count) return { text: siteProgress(sites) };
  const short = supplyBlocker(buildings.find(building => building.name === name).cost);
  if (short) return { ...short, path: { ...short.path, menu: "build", building: name } };
  return { text: "You can build it now.", label: "Open Build", path: { menu: "build", building: name, target: () => null }, act: () => { if (buildMenu.hidden) toggleBuild(); } };
}
function farmBlocker() {
  if (!openingProgress.farm) return buildingBlocker("Farm", "garden");
  return canTakeJob("food") ? NEW_FIGHTS ? { text: "Tap the farm to send a villager.", urgent: true }
    : { text: "It needs a farmer.", urgent: true, ...jobAction("food", "Assign a farmer"), path: guideTo("villagers", () => staffButton("food")) }
    : { text: recruitment.length ? "A villager is on the way." : "No villager is free." };
}
// The first job a player gives by hand. Wood comes first, since the village always needs more of it.
function jobBlocker() {
  const job = ["wood", "stone", "food"].find(name => canTakeJob(name) && hasWork(name));
  return job ? { text: "Tap + beside a job.", label: "Open Village", act: () => openVillageDialog(), path: guideTo("villagers", () => staffButton(job)) } : null;
}
// What holds back an army of `size`, or of one kind: the player hasn't ordered that many yet, or they are still in line.
function armyBlocker(size, kind = null) {
  const have = job => countOf(job) + inLine(job), kinds = kind ? [kind] : WARRIOR_JOBS;
  // Swordsmen and archers in turn, so that a new squad has both.
  if (kinds.reduce((sum, job) => sum + have(job), 0) < size)
    return { text: kind ? NEW_FIGHTS ? `Tap the ${JOB_NAMES[kind][0]} under Train.` : "Tap Train beside them." : `Train ${size} warriors.`, ...openTrain(kind ?? (have(SECOND_JOB) < have("swordsman") ? SECOND_JOB : "swordsman")) };
  const { text, need } = armyStatus(), line = text + ".";
  if (need === "room" && !constructionSites.some(site => site.kind === "cottage" && site.progress < 1)) return { ...buildingBlocker("Cottage", "cottage", Infinity), text: line };
  return { text: line };
}
const isHurt = unit => unit.hp < unit.maxHp;
function squadHurt() {
  const squad = workers.filter(isWarrior);
  return squad.reduce((sum, fox) => sum + fox.hp, 0) < .75 * squad.reduce((sum, fox) => sum + fox.maxHp, 0);
}
// Fights ask for a big enough squad in good health.
function squadBlocker(size) {
  if (!tutorial) return null;
  const squad = workers.filter(isWarrior);
  return squad.length < size ? armyBlocker(size) : null;
}
// A goal to fight gives way to a goal to heal while the squad is badly hurt, until it is nearly well again.
const HEALED_ENOUGH = .95;
let healingGoal = false;
function refreshHealingGoal(fights) {
  const squad = workers.filter(isWarrior), share = units => units.reduce((sum, unit) => sum + unit.hp, 0) / units.reduce((sum, unit) => sum + unit.maxHp, 0);
  healingGoal = Boolean(fights && squad.length) && !inFight() && (healingGoal ? share(squad) < HEALED_ENOUGH : squadHurt());
}
const HEAL_GOAL = { title: "Heal at a campfire", waypoint: () => nearestFire(king), hint: "Stand by the fire until everyone is well.", heals: true };
// The next step toward a better weapon, for whoever is closest to one.
function weaponBlocker() {
  const progress = ({ weapon: { tool, level } }) => tool * 10 + level;
  const job = progress(upgrades.archer) > progress(upgrades.swordsman) ? "archer" : "swordsman", next = nextUpgrade(job, "weapon");
  return supplyBlocker(next.cost) ?? { text: next.label === "Improve" ? "You can buy a level now." : "You can buy it now.", label: "Open Upgrades", act: openUpgrades,
    path: { offer: `${job}-weapon`, ...guideTo("upgrades", () => shownWarrior === job ? barracksPanel.querySelector('[data-upgrade="weapon"]') : warriorTab(job)) } };
}
const warriorTab = job => barracksPanel.querySelector(`[data-warrior-tab="${job}"]`);
const spearLesson = { offer: "spearman-weapon", ...guideTo("train", () => barracksPanel.querySelector('[data-train="spearman"] [data-learn]')) };
function spearmanBlocker() {
  if (!learned.spearman) return supplyBlocker(SPEAR_COST) ?? { text: "You can learn it now.", label: "Open Train", act: () => openBarracks(), path: spearLesson };
  return armyBlocker(1, "spearman");
}
// The goal to beat a camp. Until the King has seen it, the goal leads to a wide area around it, and says nothing more once he
// is inside. A full minute of looking around makes the area smaller. It never says what squad or gear to bring: that is
// for the player to judge, with the Danger sign as the warning.
const SEARCH_RADIUS = 850, SEARCH_NARROW = 420, SEARCH_SECONDS = 60;
function campGoal(camp, name, hint, count = "") {
  const spotted = camp.spotted || camp.cleared || camp.hall?.kind === "keep", inside = !spotted && inSearchArea(camp);
  return { fights: true, camp, waypoint: () => spotted ? camp : searchArea(camp), blocker: () => squadBlocker(1),
    title: (spotted ? `Clear ${name}` : inside ? `Look around for ${name}` : `Find ${name}`) + count, hint: spotted ? hint : inside ? "Your scouts say it is close by." : "Your scouts say it is somewhere in the blue circle." };
}
// The camp lies off the middle, toward a side that stays the same in one village.
function searchArea(camp) {
  const radius = (camp.searched ?? 0) < SEARCH_SECONDS ? SEARCH_RADIUS : SEARCH_NARROW, angle = chance(camp.x, camp.y, 98) * Math.PI * 2;
  return { x: camp.x + Math.cos(angle) * radius * .55, y: camp.y + Math.sin(angle) * radius * .55, radius, search: true };
}
function inSearchArea(camp) {
  const { x, y, radius } = searchArea(camp);
  return Math.hypot(king.x - x, king.y - y) < radius;
}
function updateSearch(dt) {
  for (const camp of settlements) {
    if (camp.spotted) continue;
    const edge = camp.radius * .6;
    if (camp.x > camera.x - edge && camp.x < camera.x + camera.width + edge && camp.y > camera.y - edge && camp.y < camera.y + camera.height + edge) {
      camp.spotted = true;
      needsDraw = true;
    } else if (openingWaypoint?.()?.search && inSearchArea(camp)) camp.searched = (camp.searched ?? 0) + dt;
  }
}
// After the first rat camp, a normal game leaves the order to the player: three camps are open at once, and once two of them are
// beaten all the others are. The goal lists them with their prizes, and leads to the one the player picks. New game plus keeps
// its order.
const villageBeaten = () => mainCamps.some(camp => camp.kind === "raccoon" && camp.cleared);
const OPEN_FIRST = 3, OPEN_REST_AFTER = 2;
const CAMP_CHOICES = [
  { camp: () => mainCamps[1], name: "larger rat camp", prize: NEW_FIGHTS ? "Cavalry, 2 villagers" : "Spearmen and 25 iron", hint: "More rats wait in its tents." },
  { camp: () => settlements.find(({ stop }) => stop?.before === 2), name: "raccoon camp", prize: NEW_FIGHTS ? "2 villagers, hidden places" : "Hidden places, 10 iron", plain: "10 iron", hint: NEW_FIGHTS ? "Its slingers stay back and throw." : "Watch out for snares." },
  { camp: () => mainCamps[2], name: "smaller raccoon village", get prize() { return hasPlan("steel") ? "Town hall and 50 iron" : NEW_FIGHTS ? "Town hall, steel gear" : "Steel gear, 50 iron"; }, hint: "Beat the chieftain's guards first." },
  { camp: () => mainCamps[3], name: "larger raccoon village", get prize() { return hasPlan("steel") ? "Town hall and 100 iron" : NEW_FIGHTS ? "Town hall, steel gear" : "Steel gear, 100 iron"; }, hint: "Beat the chieftain's guards first." },
  { camp: () => settlements.find(({ stop }) => stop?.before === 4), name: "badger lookout", prize: NEW_FIGHTS ? "3 spearmen, 30 iron" : "Healing fire, 30 iron", hint: "Its campfire heals you afterward." },
  { camp: () => settlements.find(({ name }) => name === WAR_CAMPS[0]), name: WAR_CAMPS[0], prize: "Better gear, 50 iron", hint: "Shields stop arrows from the front. Watch for axes behind them.",
    tip: "Try an even mix there. No single kind of warrior beats both shields and axes." },
  { camp: () => settlements.find(({ name }) => name === WAR_CAMPS[1]), name: WAR_CAMPS[1], prize: "6 archers, 50 iron", hint: "Its archers shoot from afar." },
  { camp: () => mainCamps[4], name: "badger stronghold", prize: "Win the game", hint: "" },
].map(choice => Object.defineProperty(choice, "camp", { get: choice.camp }));
let chosenCamp = null; // the camp the player picked from the list
const beatenChoices = () => CAMP_CHOICES.filter(({ camp }) => camp?.cleared).length;
function campChoices() {
  const first = CAMP_CHOICES.slice(0, OPEN_FIRST), open = first.filter(({ camp }) => !camp || camp.cleared).length >= OPEN_REST_AFTER ? CAMP_CHOICES : first;
  return open.filter(({ camp }) => camp && !camp.cleared && (!camp.stop?.war || villageBeaten()));
}
function campChoiceGoal(done) {
  if (chosenCamp?.cleared) chosenCamp = null;
  // A beaten camp has its own news, so the next choice waits a moment.
  const beaten = beatenChoices();
  if (beaten > (beatenBefore ?? beaten)) goalRest = { title: "", startedAt: villageTime, camp: true };
  beatenBefore = beaten;
  const choice = chosenCamp && CAMP_CHOICES.find(({ camp }) => camp === chosenCamp);
  if (!choice) return { title: OLD_PLUS ? "Choose your next camp" : "Roam, or pick a camp", hint: OLD_PLUS ? "" : NEW_FIGHTS && nextStage() ? growthNeeds() : "Explore and collect. Fight camps whenever you are ready.", choices: campChoices(), done };
  const gate = chosenCamp.everHalved || chosenCamp.tried ? `No towers guard its ${SIDE_NAMES[OPEN_GATE]} gate.` : "Look for the gate without towers.";
  return { ...campGoal(chosenCamp, `the ${choice.name}`, chosenCamp === mainCamps[4] ? gate : choice.hint), changes: true, done };
}
const campList = document.querySelector("#camp-choices"), changeCamp = document.querySelector("#change-camp");
let goalSkips = "skippedDock"; // what the button marks when it passes over a goal that isn't a camp
let listedCamps = "", choosing = false, beatenBefore = null;
// The list shows the next few camps, and the rest on tap.
const CAMPS_LISTED = 3, moreCamps = document.querySelector("#more-camps");
let allCamps = false;
function showCampChoices(every, changes) {
  if (!every) allCamps = false;
  const choices = allCamps ? every : every?.slice(0, CAMPS_LISTED);
  const listed = (choices ?? []).map(({ name, camp }) => name + tooStrong(camp) + fightersAt(camp)).join("|");
  changeCamp.hidden = !changes;
  changeCamp.textContent = chosenCamp ? "Other camps" : beatenChoices() ? "Choose a camp" : "Not now";
  moreCamps.hidden = !choices || choices.length === every.length;
  moreCamps.textContent = `More camps (${(every?.length ?? 0) - (choices?.length ?? 0)})`;
  campList.hidden = !choices;
  if (listed === listedCamps) return;
  listedCamps = listed;
  campList.replaceChildren(...(choices ?? []).map(({ name, prize, plain, camp }) => {
    const button = document.createElement("button"), title = document.createElement("strong"), text = document.createElement("span");
    button.type = "button";
    title.textContent = capitalized(name);
    text.textContent = plain && !places().length ? plain : prize; // villages saved before hidden places have none
    if (tooStrong(camp)) { const tag = document.createElement("em"); tag.className = "danger-tag"; tag.textContent = "Danger"; button.append(tag); }
    button.prepend(title, text);
    if (growsWithWins(camp)) {
      const fighters = document.createElement("span");
      fighters.className = "fighters";
      fighters.textContent = `${fightersAt(camp)} fighters` + (camp.calledIn ? `, ${camp.calledIn} new` : "");
      button.append(fighters);
    }
    button.addEventListener("click", () => {
      chosenCamp = camp;
      setOpeningDetails(false);
      refreshOpeningGuide();
      needsDraw = true;
    });
    return button;
  }));
}
changeCamp.addEventListener("click", () => { if (!chosenCamp) markOpeningProgress(goalSkips); chosenCamp = null; refreshOpeningGuide(); setOpeningDetails(true); needsDraw = true; });
moreCamps.addEventListener("click", () => { allCamps = true; refreshOpeningGuide(); });
const goalDanger = document.querySelector("#goal-danger");
let openingAction = null;
let openingWaypoint = null;
let goalHeals = false; // the goal leads to a campfire
document.querySelector("#opening-action").addEventListener("click", () => {
  openingAction?.();
  refreshOpeningGuide();
});
// The camps after the second one are a long walk. Whoever has beaten one of them anyway doesn't need the advice.
const spearGoal = () => ({ basic: true, title: learned.spearman ? "Train a spearman" : "Learn to train spearmen", blocker: spearmanBlocker, hint: "Strong against boars, bears and chieftains." });
const quarryGoal = () => ({ title: "Build a quarry", blocker: () => buildingBlocker("Quarry", "quarry"), hint: stoneGone ? "The stone near home is gone. A quarry never runs out." : "Its stone never runs out. Better gear and town halls need plenty." });
// Once the rocks near home are gone, the quarry comes before any other goal, unless it comes too early to afford one.
let stoneGone = false;
const quarryFirst = done => stoneGone && !isCamp() && !OLD_PLUS && (done.barracks || !tutorial) && !done.quarry && !done.skippedQuarry;
const dockGoal = () => ({ title: "Build a Dock", waypoint: () => ({ x: riverX(DOCK_GOAL_Y), y: DOCK_GOAL_Y }), blocker: () => buildingBlocker("Dock", "dock"),
  hint: "Sail the rivers to reach far camps fast. Build it on the riverbank." });
// Before the badgers there is time to roam. Nobody has to.
const placesGoal = () => ({ title: `Explore hidden places (${Math.min(wonPlaces(), PLACES_WANTED)} / ${PLACES_WANTED})`, waypoint: placeWaypoint,
  hint: "Your scouts found places with rewards. They help against the badgers.",
  blocker: () => ({ text: "Only if you like.", label: "Skip", act: () => markOpeningProgress("skippedPlaces") }) });
// New game plus names the camps one by one.
function campsInOrder() {
  const done = openingProgress;
  return [["rat", "second rat camp", "More rats wait in its tents."], ["raccoon", "raccoon village", "Beat the chieftain's guards first."],
    ["badger", "badger stronghold", ""]].flatMap(([kind, name, advice]) => {
    const camps = mainCamps.filter(camp => camp.kind === kind && camp !== settlements[0]), cleared = camps.filter(camp => camp.cleared).length;
    const camp = camps.find(camp => !camp.cleared) ?? camps[0]; // the smaller raccoon village comes first
    const count = camps.length > 1 ? ` (${cleared} / ${camps.length})` : "", the = camps.length > 1 ? "a" : "the";
    const gate = camp.everHalved || camp.tried ? `No towers guard its ${SIDE_NAMES[OPEN_GATE]} gate.` : "Look for the gate without towers.";
    const goal = { ...campGoal(camp, `${the} ${name}`, kind === "badger" ? gate : advice, count), done: cleared === camps.length, passes: kind === "rat" };
    // A small camp on the way comes before them, unless the player has already gone past it.
    const stop = settlements.find(({ stop }) => stop && camps.includes(mainCamps[stop.before]));
    const stopGoal = stop && { ...campGoal(stop, `the ${stop.name}`, kind === "badger" ? "Its campfire heals you afterward." : NEW_FIGHTS ? "Its slingers stay back and throw." : "Watch out for snares."), done: stop.cleared || cleared > 0 };
    // Whoever has beaten a village anyway doesn't need the advice.
    const farAlready = mainCamps.slice(2).some(camp => camp.cleared);
    return kind !== "rat" ? [...(stopGoal ? [stopGoal] : []), goal] : [goal, { ...spearGoal(), done: NEW_FIGHTS || done.spearman || farAlready || !hasPlan("spearman") }];
    });
}
function growGoal(stage) {
  const { name, people } = GROWTH[stage], count = resources.population < people ? ` (${resources.population} / ${people})` : "";
  return { done: town.stage > stage, title: `Grow into a ${name}${count}`, blocker: () => nextStage() ? growBlocker() : null };
}
// With the new fights the village grows as soon as the player says so, once it holds enough land. That goal comes before any other.
const growStep = ({ name, news }, stage) => ({ grows: true, done: town.stage > stage, title: `Grow into a ${name}`, hint: news,
  blocker: () => ({ text: "Your land is large enough.", label: "Open Village", act: () => openVillageDialog(), urgent: true, path: guideTo("villagers", () => growButton) }) });
// Nobody becomes a new kind of warrior before the player has trained the first, so that they learn where that is.
const untried = job => NEW_FIGHTS && Boolean(plans[job]) && learned[job] && !selfTraining.mix[job] && !countOf(job);
const firstOfKind = (job, skips) => ({ basic: true, changes: true, skips, done: openingProgress[skips] || armyFull() || !untried(job), title: `Train your first ${JOB_NAMES[job][0]}`,
  blocker: () => armyBlocker(1, job), hint: "Then Auto keeps whatever mix you choose." });
const FIRST_GOAL_AT = 4; // seconds to look around first
function refreshOpeningGuide() {
  const done = openingProgress;
  if (done.farm && workers.filter(fox => fox.assignment === "food").length >= 2) done.secondFarmer = true;
  if (workers.some(fox => fox.assignment === "spearman")) done.spearman = true;
  const fighters = workers.filter(isWarrior).length;
  // `passes` marks goals that show the player has moved on: reaching one drops every goal before it. `basic` ones are the
  // tutorial, and are left out without it.
  const steps = [
    ...(NEW_FIGHTS ? GROWTH.map(growStep) : []),
    ...(NEW_FIGHTS ? [
      { basic: true, done: done.tappedTree || done.cottage, title: "Send a villager to chop wood", blocker: () => ({ text: "Tap a tree." }),
        hint: "The nearest free villager goes there, and keeps that job." },
      { basic: true, done: done.tappedBush || done.cottage, title: "Send one to pick berries", blocker: () => ({ text: "Tap a berry bush." }),
        hint: "Later villagers find work by themselves." },
    ] : [{ basic: true, done: done.gaveJob, title: "Give a villager a job", blocker: jobBlocker, hint: "They find work, but your word comes first." }]),
    { basic: true, done: done.secondFarmer, title: done.farm ? "Staff the second farm" : "Build a second farm", blocker: farmBlocker,
      hint: "Each farm needs one villager." },
    { basic: true, done: done.cottage, title: "Build a cottage", blocker: () => buildingBlocker("Cottage", "cottage"),
      hint: "Four more villagers move in." },
    { basic: true, done: done.mill, title: "Build a lumber camp", blocker: () => buildingBlocker("Lumber Camp", "mill"),
      hint: "Build it by trees, far from home." },
    ...(ROOMY && !NEW_FIGHTS ? [{ ...growGoal(0), passes: true, hint: "Opens the barracks and the quarry. Cottages and rescued villagers add people." }] : []),
    { basic: true, done: done.barracks, passes: true, title: "Build a barracks", blocker: () => buildingBlocker("Barracks", "barracks"),
      hint: "It turns villagers into warriors." },
    // Two small fights near home each teach one kind of warrior, in place of the animals that older villages hunt.
    ...(NEW_FIGHTS ? [
      { basic: true, done: done.strayRats || countOf("swordsman") >= 2, passes: true, title: `Train 2 swordsmen (${countOf("swordsman")} / 2)`, blocker: () => armyBlocker(2, "swordsman"),
        hint: "Each swing hits several enemies." },
      { basic: true, done: done.strayRats, fights: true, waypoint: () => strayBand("strayRats"), passes: true, title: "Beat the stray rats", blocker: () => squadBlocker(2),
        hint: "Rats come in packs. Swordsmen hit several at once." },
      { ...HEAL_GOAL, basic: true, done: done.healed },
      { basic: true, done: done.strayRaccoons || countOf("spearman") >= 2, title: `Train 2 spearmen (${countOf("spearman")} / 2)`, blocker: () => armyBlocker(2, "spearman"),
        hint: "Their long spears stop a charge." },
      { basic: true, done: done.strayRaccoons, fights: true, waypoint: () => strayBand("strayRaccoons"), passes: true, title: "Beat the stray raccoons", blocker: () => squadBlocker(4),
        hint: "Raccoons charge. Watch your spearmen stop them." },
    ] : [
      { basic: true, done: done.twoWarriors, passes: true, title: `Train 2 warriors (${fighters} / 2)`, blocker: () => armyBlocker(2),
        hint: "They stay warriors for good." },
      // A King who hunts one alone early on hasn't moved past the village's first steps.
      { basic: true, done: done.boar, fights: true, waypoint: () => huntWaypoint("boar"), passes: !HUNTING || done.twoWarriors, title: "Defeat the boar", blocker: () => squadBlocker(2),
        hint: TOUCH ? "Walk up to it. Your warriors attack by themselves." : "Walk up to it, then press Fight." },
      { ...HEAL_GOAL, basic: true, done: done.healed },
      { basic: true, done: done.wildcat, fights: true, waypoint: () => huntWaypoint("wildcat"), passes: true, title: "Defeat the wildcat", blocker: () => squadBlocker(2),
        hint: "If it goes badly, tap Retreat." },
    ]),
    { basic: true, done: done.newWeapon, title: "Make a better weapon", blocker: weaponBlocker,
      hint: "Buy three levels, then the next weapon." },
    { done: done.ratCamp, fights: true, camp: settlements[0], waypoint: () => settlements[0], passes: true, title: "Clear the rat camp", blocker: () => squadBlocker(PLUS ? 6 : 4),
      hint: NEW_FIGHTS ? `Bring ${PLUS ? 6 : 4} healthy warriors. Win it, and you can grow into a Village.` : "Bring 4 healthy warriors. Win iron." },
    ...(NEW_FIGHTS ? [firstOfKind("archer", "skippedArcher"), firstOfKind("cavalry", "skippedCavalry")] : []),
    // From here on the player looks for the camps: a goal knows only roughly where its camp lies until the King has seen it.
    ...(OLD_PLUS ? campsInOrder() : [
      { ...quarryGoal(), changes: true, skips: "skippedQuarry", done: NEW_FIGHTS || done.quarry || done.skippedQuarry || !stoneGone && (Boolean(chosenCamp) || beatenChoices() > 1) },
      // Camps are open at any time, so whoever goes on without growing is left to it.
      ...(ROOMY && !NEW_FIGHTS ? [{ ...growGoal(1), done: town.stage > 1 || Boolean(chosenCamp) || beatenChoices() > 0, hint: "Opens bronze gear for the next camps. Warriors count as villagers too." }] : []),
      campChoiceGoal(beatenChoices() > 0),
      { ...spearGoal(), changes: true, skips: "skippedSpear", done: NEW_FIGHTS || done.spearman || done.skippedSpear || !hasPlan("spearman") || Boolean(chosenCamp) || !campChoices().length },
      { ...dockGoal(), changes: true, done: NEW_FIGHTS || Boolean(boat.dock) || done.skippedDock || beatenChoices() > 1 },
      { ...placesGoal(), done: places().length < PLACES_WANTED || done.skippedPlaces || wonPlaces() >= PLACES_WANTED || Boolean(chosenCamp) || campChoices().some(({ camp }) => camp.kind !== "badger") || !campChoices().length },
      campChoiceGoal(mainCamps[4].cleared),
    ]),
  ].filter(step => tutorial || !step.basic);
  const passed = steps.findLastIndex(step => step.done && step.passes), grows = canGrow() && steps.find(step => step.grows && !step.done);
  // The game opens on the woods alone. In the tutorial, goals start after a moment. In older villages that is once the first
  // wood is home, or with the first step beyond it.
  const started = !tutorial || NEW_FIGHTS && villageTime >= FIRST_GOAL_AT || done.deliveredWood || done.cottage || done.mill || passed >= 0;
  const next = grows ? grows : !started ? undefined : quarryFirst(done) ? steps.find(({ skips }) => skips === "skippedQuarry") : steps.find((step, index) => index > passed && !step.done && !step.grows);
  document.querySelector("#show-goals").hidden = !openingDismissed || started && !next;
  openingGuide.hidden = !ruler || openingDismissed || !next;
  refreshHealingGoal(tutorial && next?.fights);
  const step = next ? String(steps.indexOf(next) + 1) : "";
  if (openingDismissed) { openingStep = step; goalRest = null; }
  if (openingStep && openingStep !== step && !goalRest) {
    const last = steps[openingStep - 1];
    goalRest = { title: last.done && !last.choices && !last.camp && !done[last.skips ?? (last.changes && "skippedDock")] ? `Done: ${last.title.replace(/ \(\d+ \/ \d+\)$/, "")}` : "", startedAt: villageTime, camp: Boolean(last.camp && last.done) };
  }
  // No rest while the menu that the next goal needs is already open.
  if (goalRest && next && shownMenu() && next.blocker?.()?.path?.menu === shownMenu()) goalRest = null;
  if (goalRest?.camp && !banner.hidden) goalRest.quietUntil = villageTime + REST_AFTER_CAMP;
  if (goalRest && villageTime - goalRest.startedAt >= GOAL_REST_SECONDS && villageTime >= (goalRest.quietUntil ?? 0)) {
    goalRest = null;
    if (!next) openingStep = "";
  }
  const celebrating = Boolean(goalRest?.title) && villageTime - goalRest.startedAt < GOAL_DONE_SECONDS;
  if (goalRest) openingGuide.hidden = !ruler || openingDismissed || !celebrating;
  openingGuide.classList.toggle("done", celebrating);
  const shownGoal = healingGoal ? HEAL_GOAL : next;
  const waypoint = openingGuide.hidden || goalRest ? null : shownGoal.waypoint ?? null;
  const heals = Boolean(waypoint && shownGoal.heals), turned = heals !== goalHeals;
  goalHeals = heals;
  if (turned || Boolean(waypoint) !== Boolean(openingWaypoint) || (waypoint && openingStep !== step)) needsDraw = true;
  openingWaypoint = waypoint;
  showTheWay.hidden = !waypoint;
  // A camp's goal carries the Danger sign from the start, so the player knows before the walk, and loses it once the squad would do.
  goalSkips = next?.skips ?? "skippedDock";
  showCampChoices(openingGuide.hidden || goalRest ? null : next.choices, next?.changes);
  goalDanger.hidden = !waypoint || !shownGoal.camp || !tooStrong(shownGoal.camp);
  if (openingGuide.hidden || goalRest) goalPath = null;
  if (openingGuide.hidden) { refreshGoalPath(); return; }
  if (goalOpenedAt && Math.hypot(king.x - goalOpenedAt.x, king.y - goalOpenedAt.y) > GOAL_FOLD_DISTANCE) setOpeningDetails(false);
  if (celebrating) {
    refreshGoalPath();
    if (openingShown === goalRest.title) return;
    openingShown = document.querySelector("#opening-title").textContent = goalRest.title;
    setOpeningDetails(false);
    return;
  }
  const { title, hint } = shownGoal, blocker = shownGoal.blocker?.() ?? null;
  openingAction = blocker?.act ?? null;
  goalPath = blocker?.path ?? null;
  refreshGoalPath();
  const shown = [title, hint, listedCamps, blocker?.text, blocker?.label, blocker?.urgent].join("|");
  if (openingShown === shown) return;
  openingShown = shown;
  // The first goal opens with its line, and so does the first choice of camps, until the King walks on. Later ones arrive folded and open on tap.
  if (openingStep !== step || next.choices && !choosing) {
    const opens = Boolean(next.choices) && !beatenChoices();
    setOpeningDetails(!openingStep || opens);
    if (opens) goalOpenedAt = { x: king.x, y: king.y };
  }
  choosing = Boolean(next.choices);
  openingStep = step;
  const titleText = document.querySelector("#opening-title");
  if (titleText.textContent !== title) titleText.textContent = title; // announced to screen readers when it changes
  document.querySelector("#opening-hint").textContent = hint;
  const row = document.querySelector("#opening-blocker"), button = document.querySelector("#opening-action");
  row.hidden = !blocker;
  row.classList.toggle("urgent", Boolean(blocker?.urgent));
  // A lone + looks like the button it stands for.
  document.querySelector("#opening-reason").replaceChildren(...(blocker?.text ?? "").split(/(?<= )(\+)(?= )/).map(part => {
    if (part !== "+") return part;
    const key = document.createElement("b");
    key.className = "plus-key"; key.textContent = part;
    return key;
  }));
  button.hidden = !blocker?.act;
  button.textContent = blocker?.label ?? "";
}

function markOpeningProgress(milestone) {
  if (openingProgress[milestone]) return;
  openingProgress[milestone] = true;
  // Wood from a one-time order counts too, even if nobody holds the wood job.
  if (milestone === "deliveredWood") openingProgress.assignedWood = true;
  refreshOpeningGuide();
}

document.querySelector("#dismiss-opening-guide").addEventListener("click", () => {
  openingDismissed = true;
  refreshOpeningGuide();
  showNotice("Goals hidden. Find them in Help.");
});
// The flag that points to the goal can be turned off. The choice belongs to the player, not to one village.
const POINTER_KEY = "root-and-crown-goal-pointer";
const showTheWay = document.querySelector("#show-the-way");
let goalPointer = true;
try { goalPointer = localStorage.getItem(POINTER_KEY) !== "off"; } catch { /* storage is blocked: it starts on */ }
showTheWay.setAttribute("aria-checked", String(goalPointer));
showTheWay.addEventListener("click", () => {
  goalPointer = !goalPointer;
  showTheWay.setAttribute("aria-checked", String(goalPointer));
  try { localStorage.setItem(POINTER_KEY, goalPointer ? "on" : "off"); } catch { /* it holds until the page closes */ }
  needsDraw = true;
});
document.querySelector("#show-goals").addEventListener("click", () => {
  openingDismissed = false;
  setHelp(false);
  refreshOpeningGuide();
  setOpeningDetails(true);
});
const floatingEvents = [];
// The pictures from the resource bar, for drawing on the map. Firefox only draws an SVG that states its size.
const resourcePictures = Object.fromEntries(["food", "wood", "stone", "iron"].map(resource => {
  const picture = new Image(), style = getComputedStyle(document.querySelector(`.supplies .icon.${resource}`));
  picture.src = style.backgroundImage.slice(5, -2).replace("viewBox", "width='64' height='64' viewBox");
  return [resource, picture];
}));
// What was won, as pictures with amounts.
function lootChips(loot) {
  const chips = document.createElement("span");
  chips.className = "loot";
  chips.append(...Object.entries(loot).map(([resource, amount]) => {
    const chip = document.createElement("span"), icon = document.createElement("span");
    icon.className = `icon ${resource}`;
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", resource);
    chip.append(icon, `+${amount}`);
    return chip;
  }));
  return chips;
}
const lootLabel = loot => Object.entries(loot).map(([resource, amount]) => `${amount} ${resource}`).join(", ");
// `loot` is what the player just won, if anything. Its pictures follow the message.
let waitingOrder = null; // the tree or rock that the notice says is waiting for a villager
function hideNotice() {
  clearTimeout(noticeTimeout);
  notice.hidden = true;
  document.querySelector("#village-notice").hidden = true;
  waitingOrder = null;
  needsDraw = true;
}
function showNotice(message, loot) {
  waitingOrder = null;
  const fill = holder => holder.replaceChildren(message, ...(loot ? [" ", lootChips(loot)] : []));
  fill(notice);
  notice.hidden = false;
  notice.classList.remove("event-active");
  notice.classList.toggle("in-fight", inFight());
  void notice.offsetWidth;
  const seconds = clamp(5.5 + message.length * .045, loot ? 8 : 6.5, 10); // time to read it
  notice.style.animationDuration = `${seconds}s`;
  notice.classList.add("event-active");
  const panelNotice = document.querySelector("#village-notice");
  fill(panelNotice.firstElementChild);
  panelNotice.hidden = !villageDialog.open;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(hideNotice, seconds * 1000);
}
// A pop-up for events that leave foxes without work. It outlasts ordinary notices.
const villageAlert = document.querySelector("#village-alert");
let villageAlertTimeout;
function closeVillageAlert() {
  clearTimeout(villageAlertTimeout);
  villageAlert.hidden = true;
}
function showVillageAlert(title, message) {
  clearTimeout(villageAlertTimeout);
  document.querySelector("#village-alert-title").textContent = title;
  document.querySelector("#village-alert-text").textContent = message;
  villageAlert.hidden = false;
  villageAlertTimeout = setTimeout(closeVillageAlert, 15000);
}
document.querySelector("#close-village-alert").addEventListener("click", closeVillageAlert);
function floatEvent(x, y, label, color = "#fff5d7", seconds = .8) {
  floatingEvents.push({ x, y, label, color, seconds, started: villageTime });
  needsDraw = true;
}
const NEWS_SECONDS = 2.8;
function floatLoot(x, y, resource, amount, seconds = NEWS_SECONDS) {
  floatEvent(x, y, `+${amount}`, "#fff2ce", seconds);
  floatingEvents.at(-1).picture = resourcePictures[resource];
}
// Small news floats up from where it happens. Off screen, or behind an open menu, it stays quiet: the counts at the top tell it.
function showNews(x, y, label, message = label) {
  const inView = x > camera.x + 40 && x < camera.x + camera.width - 40 && y > camera.y + 60 && y < camera.y + camera.height - 60;
  villageStatus.textContent = message;
  if (!inView || villageDialog.open || !buildMenu.hidden) return;
  floatEvent(x, y, label, "#fff5d7", NEWS_SECONDS);
}
// Why something the player tried didn't work, over the King.
function refuse(reason) {
  for (const event of floatingEvents) if (event.refusal) event.seconds = 0;
  if (villageDialog.open || !buildMenu.hidden) { showNotice(reason); return; }
  villageStatus.textContent = reason;
  floatEvent(king.x, king.y - 95 - (flight.airborne ? FLY_LIFT : 0), reason, "#ffc9a8", NEWS_SECONDS);
  floatingEvents.at(-1).refusal = true;
}
// Announcements come one at a time, with a pause between them, and never behind a menu. `showBanner` is the band across the screen for
// the few big moments. `showPopup` is a small card under the goal, for finds and other good news.
const banner = document.querySelector("#banner"), popup = document.querySelector("#news-popup");
const BANNER_SECONDS = 5.5, POPUP_SECONDS = 4.5, ANNOUNCE_FADE = .6;
const ANNOUNCE_AFTER = 1, ANNOUNCE_GAP = 1.5; // a breath after what happened, and between two announcements
const announcements = [];
let announced = null, announceAt = 0;
const announcing = () => Boolean(announced) || announcements.length > 0 || villageTime < announceAt;
function announce(news) {
  announcements.push({ ...news, at: villageTime + ANNOUNCE_AFTER });
  announcements.sort((a, b) => b.big - a.big); // the sort keeps the order of equals
}
const showBanner = (title, hint, loot) => announce({ big: true, title, hint, loot });
// `sign` is the picture beside it. `then` runs as it appears.
const showPopup = (title, hint, sign = "event", then) => announce({ big: false, title, hint, sign, ...(typeof then === "object" ? then : { then }) });
function updateAnnouncements() {
  if (announced) {
    if (villageTime < announced.until) return;
    announced.panel.classList.remove("shown");
    if (villageTime < announced.until + ANNOUNCE_FADE) return;
    announced.panel.hidden = true;
    announced = null;
    announceAt = villageTime + ANNOUNCE_GAP;
    needsDraw = true;
    return;
  }
  const next = announcements[0];
  if (!next || villageTime < Math.max(next.at, announceAt) || placement || villageDialog.open || !buildMenu.hidden || !help.hidden) return;
  if (!next.big && (inFight() || !unlockCard.hidden || !healCard.hidden || unlocked?.now)) return;
  announcements.shift();
  if (next.still?.() === false) return;
  const { big, title, hint, loot, sign, then } = next, panel = big ? banner : popup;
  const words = text => typeof text === "function" ? text() : text; // some depend on what happened while they waited
  panel.querySelector("strong").textContent = words(title);
  panel.querySelector(".hint").replaceChildren(...(loot ? [lootChips(loot)] : []), words(hint));
  if (!big) panel.querySelector(".icon").className = `icon ${sign}`;
  panel.hidden = false;
  void panel.offsetWidth; // so that it fades in
  panel.classList.add("shown");
  announced = { panel, until: villageTime + (big ? BANNER_SECONDS : POPUP_SECONDS) };
  then?.();
  needsDraw = true;
}
// A card for something new to train or make. It waits for the band and any fight to end, and stays until it is tapped,
// closed or a while has passed.
const unlockCard = document.querySelector("#unlock-card");
const UNLOCK_SECONDS = 25;
let unlocked = null, unlockShownAt = null;
function showUnlock(plan) { unlocked = plan; unlockShownAt = null; }
function closeUnlock() { unlocked = unlockShownAt = null; unlockCard.hidden = true; }
// Each kind of troop is explained once, when it can first be trained or has first been trained: what it does, whom it beats and whom it should avoid.
// In the tutorial, swordsmen and spearmen have theirs after the small fight that shows it (`learned`).
const TROOP_CARDS = {
  swordsman: { title: "Swordsmen", text: "Tough, and each swing hits several. Best against rats. Careful with axes.", learned: ["Swordsmen beat rats", "Each swing hits several. Careful with axes."], beats: "rat", fears: "axe" },
  spearman: { title: "Spearmen", text: "Stop anyone who charges. Best against raccoons and big animals. Careful with rat packs.", learned: ["Spearmen beat raccoons", "They stop a charge. Careful with rat packs."], beats: "charger", fears: "rat" },
  archer: { title: "Archers", text: "Shoot from afar. Best against badgers with axes. Shields stop their arrows.", beats: "axe", fears: "shield" },
  cavalry: { title: "Cavalry", text: "Ride around to slingers and archers. Careful with chargers.", beats: "bowman", fears: "charger" },
};
const troopCards = [];
function introduce(job, won = false, fought = false) {
  if (explained.has("troop " + job)) return;
  explained.add("troop " + job);
  const card = TROOP_CARDS[job], [title, text] = fought ? card.learned : [card.title, card.text];
  troopCards.push({ title: won ? `${capitalized(JOB_NAMES[job][1])} unlocked!` : title, text, draw: canvas => drawTroopCard(canvas, job), open: () => openBarracks(), label: won ? "Open Train" : "Got it", ...(!won && { open() {} }) });
}
// The troop with the enemy it beats, under a green tick, and the one it should avoid, under a red cross.
function drawTroopCard(canvas, job) {
  const paint = canvas.getContext("2d"), { beats, fears } = TROOP_CARDS[job];
  canvas.width = 432; canvas.height = 144; canvas.classList.add("wide");
  const put = (x, scale, draw) => { paint.save(); paint.translate(x, 124); paint.scale(scale, scale); draw(); paint.restore(); };
  put(72, job === "cavalry" ? 1.35 : 1.75, () => job === "cavalry" ? Fights.drawRider(paint, { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0, team: Fights.COLORS[job] })
    : drawAnimal(paint, { kind: "fox", assignment: job, facing: 1, step: 0, team: Fights.COLORS[job] }));
  for (const [x, type, good] of [[222, beats, true], [362, fears, false]]) {
    put(x, 1.45, () => { const { kind, role } = foeLook(type); drawSettler(paint, { kind, role, level: 2, step: 0, facing: -1, hp: 1, maxHp: 1, team: Fights.COLORS.camp }); });
    paint.save(); paint.translate(x + 40, 32);
    ellipse(paint, 0, 0, 21, 21, ink); ellipse(paint, 0, 0, 17, 17, good ? "#4f8a3c" : "#c93b2c");
    paint.strokeStyle = "#fffbea"; paint.lineWidth = 6; paint.lineCap = paint.lineJoin = "round"; paint.beginPath();
    if (good) { paint.moveTo(-8, 1); paint.lineTo(-2, 7); paint.lineTo(8, -6); } else { paint.moveTo(-6, -6); paint.lineTo(6, 6); paint.moveTo(6, -6); paint.lineTo(-6, 6); }
    paint.stroke(); paint.restore();
  }
}
// One of each kind of warrior the player has, side by side.
function drawEvenMix(canvas) {
  const paint = canvas.getContext("2d"), jobs = WARRIOR_JOBS.filter(knows);
  canvas.width = 432; canvas.height = 144; canvas.classList.add("wide");
  for (const [i, job] of jobs.entries()) {
    const fox = { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0, team: Fights.COLORS[job] }, rider = job === "cavalry";
    paint.save(); paint.translate(canvas.width * (i + .5) / jobs.length, 124); paint.scale(rider ? 1.2 : 1.55, rider ? 1.2 : 1.55);
    if (rider) Fights.drawRider(paint, fox); else drawAnimal(paint, fox);
    paint.restore();
  }
}
// Who waits at a camp, as the King comes near it, and whether they would probably win. It takes the place of the goal, and goes once the fight has begun.
const campCard = document.querySelector("#camp-card"), CAMP_CARD_RANGE = 520, CAMP_CARD_KEPT = 90;
const FOE_SHORT = { rat: "rats", ratSlinger: "slingers", charger: "chargers", slinger: "slingers", shield: "shields", axe: "axes", bowman: "archers", chieftain: "chieftain" };
const campCardState = { camp: null, shown: "", checkAt: 0 };
function updateCampCard() {
  if (!NEW_FIGHTS || villageTime < campCardState.checkAt && !inFight()) return;
  campCardState.checkAt = villageTime + .25;
  const away = camp => kingToCamp(camp) - (camp === campCardState.camp ? CAMP_CARD_KEPT : 0), hides = inFight() || flight.airborne || boat.aboard || placement || villageDialog.open || !buildMenu.hidden || !upgradeTray.hidden || !help.hidden || !unlockCard.hidden || !healCard.hidden;
  const camp = hides || !workers.some(isWarrior) ? null : scout.camp ?? settlements.filter(camp => !camp.cleared && away(camp) < CAMP_CARD_RANGE).sort((a, b) => away(a) - away(b))[0] ?? null;
  campCardState.camp = camp;
  campCard.hidden = !camp;
  document.body.classList.toggle("near-camp", Boolean(camp) || inFight());
  if (!camp) return;
  const first = combat.enemies.find(enemy => enemy.hp > 0 && enemy.site.settlement === camp), foes = first ? foesOf(first) : [], dangerTag = campCard.querySelector(".danger-tag");
  // Its sign on the ground says the same, so the card only does while that one has no open spot or the camp is still far.
  dangerTag.hidden = !first || !isDangerous(first) || danger.signs.some(({ site }) => site.settlement === camp);
  const shown = camp.name + foes.join() + camp.tried;
  if (campCardState.shown === shown) return;
  campCardState.shown = shown;
  campCard.querySelector("strong").textContent = capitalized(camp.name);
  campCard.querySelector("ul").replaceChildren(...foes.map(([type, count]) => {
    const item = document.createElement("li"), art = document.createElement("canvas"), number = document.createElement("b"), name = document.createElement("small");
    number.textContent = count; name.textContent = count === 1 && type !== "chieftain" ? FOE_SHORT[type].replace(/s$/, "") : FOE_SHORT[type];
    if (type === "chieftain") number.hidden = true;
    drawFoeFace(art, type, camp.kind);
    item.append(art, number, name);
    return item;
  }));
  // Whom to bring is for the player to find out. Only whoever has tried and failed here gets a hint.
  const tip = campCard.querySelector("p");
  tip.hidden = !camp.tried; tip.textContent = camp.tried ? tipAgainst(foes, camp).replace(" there", "") : "";
}
// Kept once painted, so that a card that comes and goes makes nothing anew.
const foeFaces = new Map();
function drawFoeFace(canvas, type, kind) {
  const size = canvas.width = canvas.height = 132, key = type + kind;
  if (!foeFaces.has(key)) {
    const drawn = document.createElement("canvas"), paint = drawn.getContext("2d", { willReadFrequently: true }), wide = size * 2;
    drawn.width = drawn.height = wide;
    paint.translate(wide / 2, wide * .75); paint.scale(kind === "badger" ? 1.4 : 1.65, kind === "badger" ? 1.4 : 1.65);
    if (type === "chieftain") paint.scale(.76, .76);
    drawSettler(paint, { ...(type === "chieftain" ? { kind, role: "chieftain" } : foeLook(type)), level: 2, step: 0, facing: 1, hp: 1, maxHp: 1, team: Fights.COLORS.camp });
    // Axes and tails reach far to the sides, so the picture is centered and, where it must be, made smaller to show whole.
    const { data } = paint.getImageData(0, 0, wide, wide);
    let left = wide, right = 0, top = wide, bottom = 0;
    for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) if (data[(y * wide + x) * 4 + 3]) {
      left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
    const face = document.createElement("canvas"), width = right - left, height = bottom - top, scale = Math.min(1, (size - 4) / width, (size - 4) / height);
    face.width = face.height = size;
    face.getContext("2d").drawImage(drawn, left, top, width, height, (size - width * scale) / 2, size - 2 - height * scale, width * scale, height * scale);
    foeFaces.set(key, face);
  }
  canvas.getContext("2d").drawImage(foeFaces.get(key), 0, 0);
}
const foeLook = type => Fights.FOES[type].look;
function updateUnlock() {
  if (!unlocked && troopCards.length) showUnlock(troopCards.shift());
  if (!unlocked) return;
  if (!healCard.hidden) { unlockShownAt = null; unlockCard.hidden = true; return; } // the wounded come first
  if (unlockShownAt === null) {
    if (announcing() && !unlocked.now || inFight() || placement || villageDialog.open || !buildMenu.hidden || !upgradeTray.hidden || !help.hidden) return;
    unlockShownAt = villageTime;
    unlockCard.querySelector("strong").textContent = unlocked.title;
    unlockCard.querySelector("p").textContent = unlocked.text;
    unlockCard.querySelector(".button").textContent = unlocked.label ?? "Show me";
    const picture = unlockCard.querySelector("canvas");
    picture.width = picture.height = 144; picture.classList.remove("wide");
    unlocked.draw(picture);
  }
  if (villageTime - unlockShownAt > UNLOCK_SECONDS || villageDialog.open) { closeUnlock(); return; }
  unlockCard.hidden = inFight() || Boolean(placement) || !buildMenu.hidden || !upgradeTray.hidden || !help.hidden;
}
unlockCard.querySelector(".button").addEventListener("click", () => { const { open } = unlocked; closeUnlock(); open(); });
unlockCard.querySelector(".close-button").addEventListener("click", closeUnlock);
let needsDraw = true;
let placement = null;
let nearbyResource = null;
let terrainVersion = 0;
let selectedFox = null;
const recruitment = []; // villagers on their way, each with the time they arrive
const emptyPlaces = []; // until when the place of each fallen warrior stays empty
let fallenExplained = false; // the first loss says that a new villager will come
// First-time cards that this village has seen, by name: "arrival", "hurt" and "ore".
const explained = new Set();
// Says something once, in a small card. `basic` ones belong to the tutorial. `still` tells whether it is still true when its turn comes.
function explainOnce(name, title, hint, sign, { basic = false, still } = {}) {
  if (explained.has(name) || basic && !tutorial) return;
  explained.add(name);
  announce({ big: false, title, hint, sign, still });
}
const combat = { order: "follow", enemies: [], discovered: new Set(), fightTarget: null, skirmish: null, searches: 0, lastBlowAt: -Infinity, leavingAt: Infinity };
const inFight = () => combat.order === "fight" || villageTime - combat.lastBlowAt < FIGHT_NOTICE_SECONDS;
// Settlers resting in a tent or the keep are out of sight and out of reach until their camp is alarmed.
const activeEnemies = () => combat.enemies.filter(enemy => !enemy.inside);
// Every fighter has health, attack and defense. A hit takes attack minus defense, never less than MIN_DAMAGE.
// These numbers are balance guesses, to tune in play.
const MIN_DAMAGE = 3;
const FIGHTERS = NEW_FIGHTS ? Object.fromEntries(Object.entries(Battle.TROOPS).map(([job, { health, attack, armor }]) => [job, { health, attack, defense: armor[0] }])) : {
  swordsman: { health: 150, attack: 16, defense: 5 },
  spearman: { health: 120, attack: 13, defense: 3 },
  archer: { health: 75, attack: 13, defense: 1 },
};
// From the front of the squad to the back.
const WARRIOR_JOBS = Object.keys(FIGHTERS);
const SECOND_JOB = NEW_FIGHTS ? "spearman" : "archer"; // trained beside swordsmen from the start
const JOB_NAMES = { swordsman: ["swordsman", "swordsmen"], spearman: ["spearman", "spearmen"], archer: ["archer", "archers"], cavalry: ["rider", "cavalry"] };
const capitalized = text => text[0].toUpperCase() + text.slice(1);
// Spearmen hit big targets harder, and reach them from behind the swordsmen. A guess, to tune in play.
const BIG_BONUS = 10, SPEAR_REACH = 24;
const isBig = enemy => ["boar", "bear", "beast", "porcupine"].includes(enemy.kind) || enemy.role === "chieftain";
const hitDamage = (attack, defense) => Math.max(MIN_DAMAGE, attack - defense);
// The numbers are for a level 1 enemy. Each further level adds LEVEL_POINTS attack and defense, as a full warrior tool does.
const LEVEL_POINTS = 5;
const ENEMY_KINDS = {
  boar: { health: 180, attack: 17, defense: 0, radius: 22, facing: 1, windup: .32, interval: .75, roamSpeed: 52, chaseSpeed: 90, respawn: [180, 300], meat: true },
  wildcat: { health: 220, attack: 20, defense: 2, radius: 25, facing: 1, windup: .26, interval: .64, roamSpeed: 72, chaseSpeed: 135, respawn: [180, 300], meat: true },
  bear: { health: 550, attack: 45, defense: 10, radius: 30, facing: -1, windup: .45, interval: 1.05, roamSpeed: 52, chaseSpeed: 105, respawn: Infinity, meat: true, restPerSecond: 15 },
  beast: { health: 900, attack: 36, defense: 4, radius: 38, facing: 1, windup: .41, interval: .98, roamSpeed: 40, chaseSpeed: 92, respawn: Infinity,
    slam: { radius: 125, push: 90, slam: 42, warning: 1.7, first: 1.5, every: 4.5, opening: { slam: 8, warning: 2 }, angry: { every: 3.75 } } },
  // A weasel is weak, but the pack goes straight for the archers. A porcupine is slow and throws its quills all around.
  // A hawk stays in the air, where only arrows reach it, and dives at one spot.
  weasel: { health: 115, attack: 15, defense: 0, radius: 12, facing: 1, windup: .21, interval: .71, roamSpeed: 70, chaseSpeed: 150, respawn: [240, 360], meat: true, restPerSecond: 6 },
  porcupine: { health: 750, attack: 18, defense: 2, radius: 20, facing: 1, windup: .38, interval: 1.13, roamSpeed: 30, chaseSpeed: 52, respawn: [240, 360], meat: true, restPerSecond: 10,
    slam: { radius: 100, push: 45, slam: 26, warning: 1.6, first: .8, every: 4.13, notice: "Flying quills! Tap Dodge." } },
  hawk: { health: 190, attack: 16, defense: 0, radius: 16, facing: 1, windup: .56, interval: 1.35, roamSpeed: 90, chaseSpeed: 170, respawn: [240, 360], meat: true, restPerSecond: 8 },
  rat: { health: 106, attack: 20, defense: 0, radius: 11, facing: 1, windup: .26, interval: .83, roamSpeed: 48, chaseSpeed: 95, respawn: Infinity, restPerSecond: 8 },
  raccoon: { health: 156, attack: 25, defense: 0, radius: 11, facing: 1, windup: .26, interval: .83, roamSpeed: 48, chaseSpeed: 95, respawn: Infinity, restPerSecond: 8 },
  badger: { health: 200, attack: 24, defense: 0, radius: 12, facing: 1, windup: .3, interval: .9, roamSpeed: 44, chaseSpeed: 88, respawn: Infinity, restPerSecond: 8 },
};
// New game plus: more health for all three, and extra attack that grows toward the stronghold.
if (OLD_PLUS) for (const [kind, attack] of [["rat", 2], ["raccoon", 4], ["badger", 6]]) {
  ENEMY_KINDS[kind].health = Math.round(ENEMY_KINDS[kind].health * 1.2);
  ENEMY_KINDS[kind].attack += attack;
}
// The new fights have fewer blows a second, so animals have less health there.
const WILD_HEALTH = .65, SHARE_PER_LEVEL = .12;
if (NEW_FIGHTS) for (const kind of ["boar", "wildcat", "bear", "beast", "weasel", "porcupine", "hawk"]) ENEMY_KINDS[kind].health = Math.round(ENEMY_KINDS[kind].health * WILD_HEALTH);
// Which of the fighters in battle.js a settler is. Chieftains and animals move by the older rules, and only take blows by the new ones.
const foeType = (kind, role) => role === "chieftain" ? undefined : kind === "rat" ? role ? "ratSlinger" : "rat" : kind === "raccoon" ? role ? "slinger" : "charger" :
  kind === "badger" ? role === "archer" ? "bowman" : role === "shieldbearer" ? "shield" : "axe" : undefined;
const BLOW_CLASSES = { boar: "beast", bear: "beast", beast: "beast", porcupine: "beast", wildcat: "beast", weasel: "light" };
// What a settler's role changes: health is a share of the usual, attack and defense are added.
const SETTLER_ROLES = {
  archer: { health: .55, attack: -4, defense: 0 },
  slinger: { health: .8, attack: 0, defense: 0 },
  trapper: { health: .9, attack: -4, defense: 0 },
  shieldbearer: { health: .9, attack: -10, defense: 0 },
};
// Slingers lob stones over whoever is in front of them, from closer than an archer shoots.
const SLINGER_RANGE = 150, STONE_SPEED = 385, STONE_ARC = 34;
const shootsFrom = enemy => enemy.perched ? TOWER_RANGE : enemy.role === "archer" ? SETTLER_ARCHER_RANGE : enemy.role === "slinger" ? SLINGER_RANGE : 0;
// A shield bearer's tall shield takes most of the harm out of arrows from the side it faces.
const SHIELD_LETS_THROUGH = .25;
const stopsArrows = (enemy, archer) => enemy.role === "shieldbearer" && (archer.x - enemy.x) * enemy.facing > -8;
// Rope snares hold every warrior standing in them for a while. Held warriors can still fight whoever is in reach. Raccoons
// lay them outside all gates but one, and trappers throw more in a fight. The King steps over them.
const SNARE_REACH = 32, SNARE_SECONDS = 1.9, SNARE_ATTACK = 8, SNARE_FLIGHT = .55, SNARE_ARMING = .3, SNARE_EVERY = 5.25;
const isHeld = unit => unit.heldUntil > villageTime;
// Chieftains, with health, attack and defense changed as for a role. Their ground slam hits everyone close by and throws
// them back, after a warning long enough to tap Dodge. The raccoon's is a small one, to learn from. `first` and `every`
// are seconds, counted from when warriors get close. The first slam uses `opening` and never kills, so it teaches the
// player what to do. At half health the chieftain uses `angry`.
const CHIEFTAINS = {
  raccoon: { health: 4.5, attack: 7, defense: 3, radius: 90, push: 60, slam: 5, warning: 2, first: 2, every: 6.75 },
  badger: { health: 10, attack: 8, defense: 5, radius: 145, push: 120, slam: 18, warning: 1.5, first: 1, every: 4.13,
    opening: { slam: 5, warning: 1.7 }, angry: { slam: 16, warning: 1.6, every: 4.6, radius: 125, push: 95, recovery: 1.1 } },
};
// While enough of a raccoon chieftain's fighters stand, they shield him, so warriors leave him for last.
const GUARDS_NEEDED = 3, GUARDED_SHARE = .5;
const isGuarded = enemy => enemy.role === "chieftain" && enemy.kind === "raccoon" &&
  groupOf(enemy).filter(other => other !== enemy && other.hp > 0).length >= GUARDS_NEEDED;
const kindName = enemy => enemy.kind === "beast" ? "giant boar" : enemy.kind;
const slamBase = enemy => enemy.role === "chieftain" ? CHIEFTAINS[enemy.kind] : ENEMY_KINDS[enemy.kind]?.slam;
const slamOf = enemy => {
  const slam = slamBase(enemy);
  if (!slam) return null;
  return { ...slam, ...(!enemy.slams ? slam.opening : enemy.hp <= enemy.maxHp / 2 ? slam.angry : null) };
};
const PUSH_SECONDS = .3;
// Archers on towers stand higher, see farther and shoot over walls. Only arrows reach them. They climb down to fight when
// nobody else is left.
const TOWER_LIFT = 76, TOWER_RANGE = 250;
const liftOf = unit => unit.perched ? TOWER_LIFT : unit.lift ?? 0;
const HAWK_LIFT = 78, HAWK_DIVE_SPEED = 460, HAWK_STRIKE = 34;
const outOfReach = (enemy, fighter) => (enemy.perched || enemy.kind === "hawk") && fighter.assignment !== "archer";
const clearShot = (from, to) => from.perched || to.perched || to.lift !== undefined || clearSegment([from.x, from.y], [to.x, to.y], 4);
const SETTLER_ARCHER_RANGE = 205, CHIEFTAIN_SCALE = 1.35, SETTLER_SLACK = 14;
// Rats and other settlers walk upright, carry weapons and fight as a group.
const SETTLER_BUILD = { rat: [.86, .86], raccoon: [1, 1], badger: [1.2, 1.1] };
const isSettler = enemy => enemy.kind in settlerLooks;
// Enemies get stronger with distance from the town hall. Threat 1 covers everything within SAFE_DISTANCE pixels.
// Past that, threats 2 to 5 begin at these shares of the way from the hall to the far corner, so they fit a map of any
// size. An enemy's level is the threat at its home, unless its settlement sets one.
const SAFE_DISTANCE = 1200, THREAT_SHARES = PLUS ? [.2, .54, .72, .93] : [.2, .45, .7, .9];
// How far a spot is from the town hall, across and down, at these shares of the way to the far edges.
const farCorner = (across, down) => [
  across * (AWAY.x > 0 ? WORLD.right - townHall.x : WORLD.left - townHall.x),
  down * (AWAY.y > 0 ? WORLD.bottom - townHall.y : WORLD.top - townHall.y)];
function threatAt(x, y) {
  const dx = x - townHall.x, dy = y - townHall.y;
  if (Math.hypot(dx, dy) < SAFE_DISTANCE) return 1;
  const share = OLD_LAYOUT
    ? Math.max(Math.abs(dx) / (dx < 0 ? townHall.x - WORLD.left : WORLD.right - townHall.x),
      Math.abs(dy) / (dy < 0 ? townHall.y - WORLD.top : WORLD.bottom - townHall.y))
    : Math.hypot(dx, dy) / Math.hypot(...farCorner(1, 1));
  return 1 + THREAT_SHARES.filter(start => share >= start).length;
}
king.hp = king.maxHp = rulers.stag.health;
const TRAIN_SECONDS = 10, TRAIN_COST = NEW_FIGHTS ? { food: 20, wood: 20 } : { food: 25 };
const RECOVER_FOOD = 20; // heals one warrior who was knocked out
const WILDCAT_POUNCE_SECONDS = .36, WILDCAT_SWIPE_SECONDS = .32;
// Phones and tablets show no Fight button (the same rule is in style.css), so fights start from farther away there. With a
// mouse, the button gives that order from a distance, and warriors start by themselves only from close by.
const TOUCH = matchMedia("(hover: none) and (pointer: coarse)").matches;
// In the new fights those distances are a fifth larger than they were with a mouse, so that nobody stands idle right beside an enemy.
const MOUSE_REACH = NEW_FIGHTS && !TOUCH ? 1.2 : 1, reachOf = distance => Math.round(distance * MOUSE_REACH);
const FIGHT_COMMAND_RANGE = TOUCH ? 420 : reachOf(320), FIGHT_DISENGAGE_RANGE = TOUCH ? 480 : reachOf(375), TOWN_HEAL_PER_SECOND = 10;
// On touch screens, warriors go for an enemy in view once the King is this close to it. They hold back from one that would probably win until
// it is as near as WARY_KING_RANGE to him and WARY_WARRIOR_RANGE to one of them, so the player can still turn away.
const AUTO_FIGHT_KING_RANGE = 380, AUTO_FIGHT_WARRIOR_RANGE = 480, WARY_KING_RANGE = reachOf(300), WARY_WARRIOR_RANGE = reachOf(250), WARY_SETTLER_RANGE = TOUCH ? 150 : reachOf(135), WARY_DISENGAGE_RANGE = reachOf(375);
const KING_GUARD_RANGE = 480; // enemies ignore the King while a warrior is this close to them
const ENEMY_HOME_RANGE = 325;
// How far away enemies notice the squad. Those that would probably win notice it later, so that there is time to see their
// Danger sign and turn back, and a King on his own can look a camp over.
const NOTICE_RANGE = TOUCH ? { animal: 235, settler: 200 } : { animal: reachOf(188), settler: reachOf(135) };
const DANGEROUS_NOTICE_RANGE = { animal: 188, settler: WARY_SETTLER_RANGE };
const noticeRange = enemy => (isDangerous(enemy) ? DANGEROUS_NOTICE_RANGE : NOTICE_RANGE)[isSettler(enemy) ? "settler" : "animal"];
const WARRIOR_SPEED = WALK_SPEED * 1.15, FIGHT_SPEED = WALK_SPEED * .75; // keeping up with the King, and in a fight
// How quickly warriors reach their speed: following (share per second), nearing their place, and in a fight (px/s each second).
const FOLLOW_EASE = 24, FOLLOW_SETTLE = 12, FIGHT_RAMP = 1200, CATCH_UP = .3;
// Archers shoot from ARCHER_DISTANCE, on the far side of the swordsmen from the enemy.
const ARCHER_RANGE = 235, ARCHER_DISTANCE = 190, ARCHER_FORMATION_GAP = 30, ARROW_SPEED = 620, ARCHER_BACK_SECONDS = .3, ARCHER_CROWDED = 100, ARCHER_NEAREST = 90, ARCHER_SETTLE_SECONDS = .6;
const SIDE_STEP = .22; // radians around the enemy, about 8 pixels
const ATTACK_SECONDS = .75, SWING_SECONDS = .22, KNOCK_SECONDS = .18, FIGHT_NOTICE_SECONDS = 4;
// A settlement left alone this many seconds replaces its lost defenders. A guess, to tune in play.
const REINFORCE_AFTER = 180;
// At a walled camp, each lost defender comes back this long after it fell, however often the squad attacks. Once a fight
// has cost half the squad, those beaten in it stay beaten.
const WALLED_RETURN = 180, FALL_BACK_AT = .5;
// The ellipse is both the visible clearing and the exact healing boundary.
const clearing = { x: townHall.x, y: 719, rx: 126 * Math.SQRT2 * Math.sqrt(1.1 * 1.2), ry: 61 * Math.SQRT2 * Math.sqrt(1.1 * 1.2) };
const healingDisplay = { fires: [], active: false, initialRemaining: 0, progress: 0, completedAt: -Infinity };
// The home town hall, and what the King has built at cleared camps. Each has a campfire clearing (`fire`), where warriors
// heal and nothing else is built, and a `door`, where villagers deliver.
const bases = [{ kind: "hall", x: townHall.x, y: townHall.y, fire: clearing, door: deliveryPoint, progress: 1 }];
const finishedBases = () => bases.filter(base => base.progress === 1);
const halls = () => finishedBases().filter(base => base.kind === "hall");
const nearestOf = (list, { x, y }) => list.reduce((best, base) =>
  Math.hypot(base.x - x, base.y - y) < Math.hypot(best.x - x, best.y - y) ? base : best);
// A beaten camp with `rest` lights a campfire where warriors heal, for free. When the King builds a base there, its larger fire
// takes over at once, so that nobody waits for the building to heal.
const restFires = () => settlements.filter(camp => camp.rest && camp.cleared && !baseAt(camp)).map(camp => camp.rest);
const litBases = () => bases.filter(base => base.progress === 1 || base.camp.rest);
const nearestFire = unit => nearestOf([...litBases(), ...restFires()], unit).fire;
const villageFire = unit => nearestOf(finishedBases(), unit).fire; // where villagers wait
const inClearing = unit => {
  const fire = nearestFire(unit);
  return ((unit.x-fire.x)/fire.rx)**2 + ((unit.y-fire.y)/fire.ry)**2 <= 1;
};
// Swordsmen and archers each have a weapon and an armor ladder: buy a tool's three
// small levels, then the next tool. The last three tools cost only iron, which comes from raids.
// Prices and strengths are balance guesses, to tune in play.
const UPGRADE_LEVELS = 3, UPGRADE_PER_LEVEL = 1, UPGRADE_PER_TOOL = LEVEL_POINTS;
const upgrades = {
  swordsman: {
    weapon: { tool: 0, level: 0, names: ["Wooden sword", "Stone sword", "Bronze sword", "Iron sword", "Steel sword"] },
    armor: { tool: 0, level: 0, names: ["Hide shield", "Bark shield and cap", "Bronze shield and helmet", "Iron shield and helmet", "Steel shield and helmet"] },
  },
  // Their armor is the swordsmen's, set below.
  spearman: {
    weapon: { tool: 0, level: 0, names: ["Wooden spear", "Stone spear", "Bronze spear", "Iron spear", "Steel spear"] },
  },
  archer: {
    weapon: { tool: 0, level: 0, names: ["Short bow", "Hunting bow", "Longbow", "Iron-tipped bow", "Steel-tipped bow"] },
    armor: { tool: 0, level: 0, names: ["Leaf cloak", "Padded jerkin and hood", "Studded leather and hood", "Iron mail and hood", "Steel mail and hood"] },
  },
  // Each King improves something of his own: antlers, a war banner or flight feathers. There are no small levels.
  king: {
    emblem: { tool: 0, level: 0, levels: 0, get names() { return ruler.gear; } },
  },
};
upgrades.spearman.armor = upgrades.swordsman.armor;
// Riders have a lance and armor for their boars. There are no small levels: each purchase is a whole new piece, worth a little more than
// other troops' tools, so that complete gear is about as strong as theirs.
const RIDER_PER_TOOL = 6;
if (NEW_FIGHTS) upgrades.cavalry = {
  weapon: { tool: 0, level: 0, levels: 0, perTool: RIDER_PER_TOOL, names: ["Wooden lance", "Stone lance", "Bronze lance", "Iron lance", "Steel lance"] },
  armor: { tool: 0, level: 0, levels: 0, perTool: RIDER_PER_TOOL, names: ["Leather saddle", "Quilted cover", "Bronze plates", "Iron plates", "Steel plates"] },
};
// What a shared ladder calls its tools when it is the spearmen who wear them: "Bronze armor".
const gearName = (job, part, tool) => {
  const name = upgrades[job][part].names[tool];
  return job === "spearman" && part === "armor" ? name.split(" ")[0] + " armor" : name;
};
const upgradeLevelCosts = [[25, 35, 45], [60, 70, 80], [100, 110, 120], [100, 110, 120], [100, 120, 140]];
// In the new fights the small levels of armor take food from bronze on, when there is food to spare, which leaves more wood to build with.
const levelSupply = (part, tool) => NEW_FIGHTS && part === "armor" && tool >= BRONZE ? "food" : "wood";
const upgradeToolCosts = [null, { wood: 100, stone: 40 }, { iron: 10 }, { iron: 20 }, { iron: 40 }];
const riderToolCosts = [null, { wood: 200 }, { wood: 200, iron: 10 }, { wood: 300, iron: 20 }, { wood: 300, iron: 40 }];
const emblemCosts = [null, { wood: 200, stone: 40 }, { wood: 400, stone: 80 }];
[...upgradeToolCosts, ...emblemCosts].filter(Boolean).forEach(withoutStone);
// Plans are won at camps. Steel gear can't be bought, or spearmen learned, before their plan is found. Whoever has steel knows it.
const STEEL = 4, SPEAR_COST = { wood: 100, iron: 10 };
const plans = {
  ...(NEW_FIGHTS ? {
    archer: { camp: () => mainCamps[0], learns: "archer", from: "Beat the rat camp" },
    cavalry: { camp: () => mainCamps[1], learns: "cavalry", from: "Beat the larger camp" },
  } : { spearman: { camp: () => mainCamps[1], title: "Spearmen unlocked!", text: "Strong against boars, bears and chieftains.",
    draw: canvas => drawPortrait(canvas, "fox", "spearman"), open: () => { openBarracks(); refreshGoalPath(); }, from: "The larger rat camp has the plan." } }),
  // Whichever raccoon village falls first has it. In New game plus it is always the larger one.
  steel: { camp: () => OLD_PLUS ? mainCamps[3] : mainCamps.filter(camp => camp.kind === "raccoon" && camp.cleared).sort((a, b) => a.foughtAt - b.foughtAt)[0] ?? mainCamps[3], title: "Steel gear unlocked!", text: "The best weapons and armor.",
    draw: canvas => drawTool(canvas, "swordsman", "weapon", STEEL), open: () => openBarracks("upgrades"), from: OLD_PLUS ? "The larger raccoon village has the plan" : "The raccoon villages have the plan" },
};
const hasPlan = name => name === "spearman" && NEW_FIGHTS || plans[name].camp().cleared ||
  name === "steel" && WARRIOR_JOBS.some(job => Object.values(upgrades[job]).some(({ tool }) => tool === STEEL));
const learned = NEW_FIGHTS ? { spearman: true, archer: false, cavalry: false } : { spearman: false };
const knows = job => learned[job] ?? true;
const needsTown = (job, tool) => ROOMY && job !== "king" && tool === BRONZE && town.stage < 2;
const toolLocked = (job, tool) => needsTown(job, tool) || job !== "king" && tool === STEEL && !hasPlan("steel");
const lockReason = (job, tool) => needsTown(job, tool) ? NEW_FIGHTS ? canGrow() && town.stage === 1 ? "Grow into a Town first" : `Hold ${GROWTH[1].camps} camps first` : "Grow into a Town first" : plans.steel.from;
const toolCost = (job, tool) => ({ king: emblemCosts, cavalry: riderToolCosts }[job] ?? upgradeToolCosts)[tool];
const ladderPoints = ({ tool, level, perTool = UPGRADE_PER_TOOL }) => tool * perTool + level * UPGRADE_PER_LEVEL;
// The first riders come with gear about as good as the spearmen's spears and the swordsmen's shields, so that they never start far behind.
function equipRiders() {
  for (const [part, like] of [["weapon", upgrades.spearman.weapon], ["armor", upgrades.swordsman.armor]]) {
    const ladder = upgrades.cavalry[part];
    ladder.tool = Math.max(ladder.tool, Math.min(like.tool + 1, Math.round(ladderPoints(like) / ladder.perTool)));
    while (ladder.tool && toolLocked("cavalry", ladder.tool)) ladder.tool--;
  }
}
// The King has upgrades of his own, so he stays at his starting numbers until `upgrades` has a king entry.
// What the King multiplies: "gathering" or "might" (warrior attack). 1 when he has no such boost.
const rulerBoost = (kind, tier = upgrades.king.emblem.tool) => ruler?.[kind]?.[tier] ?? 1;
const boostText = tier => {
  if (ruler.range) {
    const range = ruler.range[tier];
    return range === null ? "Unlimited" : `${range / STEP_LENGTH} steps`;
  }
  const steps = ruler.gathering || ruler.might;
  return `+${Math.round((steps[tier] - 1) * 100)}%`;
};
const upgradePoints = (job, part) => upgrades[job] ? ladderPoints(upgrades[job][part]) : 0;
// What hidden places have given all warriors for the rest of the game: see PLACES.
const trophies = { attack: 0, health: 0 };
// In the new fights a point of attack or defense is worth a share, so that gear never changes which troop is good against which enemy.
const SHARE_PER_POINT = .03;
const mightOf = (job, extra = 0) => (1 + (trophies.attack + upgradePoints(job, "weapon") + renownBonus("attack") + extra) * SHARE_PER_POINT) * rulerBoost("might");
const toughnessOf = (job, extra = 0) => 1 + (upgradePoints(job, "armor") + renownBonus("defense") + extra) * SHARE_PER_POINT;
const healthOf = job => Math.round(FIGHTERS[job].health * (1 + trophies.health));
const attackOf = (job, extra = 0) => NEW_FIGHTS ? FIGHTERS[job].attack * mightOf(job, extra) : (FIGHTERS[job].attack + trophies.attack + upgradePoints(job, "weapon") + renownBonus("attack") + extra) * rulerBoost("might");
const attackAgainst = (job, enemy) => attackOf(job, job === "spearman" && isBig(enemy) ? BIG_BONUS : 0);
const defenseOf = (job, extra = 0) => FIGHTERS[job].defense + upgradePoints(job, "armor") + renownBonus("defense") + extra;
// Renown: every camp or band of rats, raccoons or badgers beaten counts, and wild animals don't. Each rank strengthens all warriors for the
// rest of the game, new ones too, so a lost squad doesn't lose it. In scripted fights the four ranks together cut the losses at a
// camp by about half. The camps before the stronghold are only enough for two ranks, so that the badgers stay hard. Each band
// around lost villagers is worth one more, and so is each warband. War camps make room for a third rank. New game plus has fewer camps.
const CAMP_RENOWN = 2, BAND_RENOWN = 1; // for a camp, and for the rats or raccoons around lost villagers
// A New game plus village from before it had the small camps has less to earn.
const FEWER_CAMPS = OLD_PLUS && !freshStart && savedVillage && !savedVillage.stops?.["raccoon camp"];
// In the new fights land takes the place of Renown: the camps held count, and nothing else does.
const RENOWN_RANKS = (NEW_FIGHTS ? [2, 4, 6] : FEWER_CAMPS ? [3, 6, 9, 10] : WAR_LAND ? [4, 9, 15, 20] : [4, 9, 13, 14]).map((at, index) => ({ at, stat: index % 2 ? "defense" : "attack" }));
const renown = { points: 0, announced: 0, explained: false, pointUntil: 0 };
const renownPoints = () => NEW_FIGHTS ? landHeld() : renown.points;
const renownRank = () => RENOWN_RANKS.filter(({ at }) => renownPoints() >= at).length;
const renownBonus = stat => RENOWN_RANKS.filter(rank => rank.stat === stat && renownPoints() >= rank.at).length;
const renownLabel = () => ["attack", "defense"].filter(renownBonus).map(stat => `+${renownBonus(stat)} ${stat}`).join(", ");
function gainRenown(points, { x, y }) {
  if (NEW_FIGHTS || renownRank() === RENOWN_RANKS.length) return;
  renown.points += points;
  floatEvent(x, y - 112, `+${points} Renown`, "#ffe28d", NEWS_SECONDS);
}
// The first Renown is explained, with a blue ring on the way to it in the Upgrades menu. New ranks are announced after the fight.
const RENOWN_POINTS_FOR = 45; // seconds that the ring stays, unless the player opens it first
function renownMark() {
  if (shownMenu() === "upgrades") return document.querySelector("#perks-owned");
  return upgradeTray.hidden ? document.querySelector(MENU_BUTTONS.upgrades) : document.querySelector("#tray-all");
}
// It is told with the camp that brought it. A rank won elsewhere only floats up from the King.
function announceRenown() {
  if (NEW_FIGHTS || renown.announced >= renownRank() || inFight() || announcing()) return;
  floatEvent(king.x, king.y - 95, `Renown rank ${renown.announced + 1}: +1 ${RENOWN_RANKS[renown.announced++].stat}`, "#ffe28d", NEWS_SECONDS);
}
const nextRankGain = () => `All your warriors gain +1 ${RENOWN_RANKS[renown.announced].stat}`;
// The Owl King's flight. Speed, feather tiers and the delays after landing or taking a hit can be tuned.
const FLY_SPEED = WALK_SPEED * 1.6, STEP_LENGTH = 10, FLY_EDGE = 110, FLY_LIFT = 58, FLY_HIT_DELAY = 3, FLY_EASE = 7;
const flyRange = () => rulers.owl.range[upgrades.king.emblem.tool];
const flyCooldown = () => rulers.owl.cooldown[upgrades.king.emblem.tool];
// The perch marks both the start of the flight and where the warriors wait.
const flight = { airborne: false, landing: null, height: 0, vx: 0, vy: 0, perch: null, range: 0, readyAt: 0, edgeNoticed: false };
const flyWait = () => Math.max(0, flight.readyAt - villageTime, (king.struckAt ?? -Infinity) + FLY_HIT_DELAY - villageTime);
// Warriors, enemies and healing treat an airborne King as if he were away.
// The boat a Dock provides. The King steers it, and his warriors ride behind on rafts of four. It stays where he leaves it.
// `walk` is his way back to it, and `perch` is where warriors who missed the boat wait. Speeds are guesses, to tune in play.
const BOAT_SPEED = WALK_SPEED * 2.5, BOAT_MARGIN = 22, RAFT_ROOM = 4, RAFT_GAP = 62, LANDING_REACH = 190;
const DOCK_GOAL_Y = 660; // where the goal points on the river, straight across from the town hall
const LEAP_SECONDS = .38, BOARDING_REACH = 700;
const boat = { kind: "boat", x: 0, y: 0, vx: 0, vy: 0, angle: Math.PI / 2, dock: null, aboard: false, sailingHome: false,
  walk: null, perch: null, rafts: [] };
const isAboard = unit => boat.aboard && (unit === king || Boolean(unit.raft));
const squadLeader = () => flight.airborne ? flight.perch : boat.aboard ? boat.perch : king;
// On the Defend order, warriors ring the campfire clearing and leave it only for enemies this close to it.
const GUARD_RANGE = 430;
let guardedFire = clearing;
const isWarrior = fox => WARRIOR_JOBS.includes(fox.assignment);

let nextStaffRefresh = 0;
let staffSnapshot = "";
const constructionSites = [];
const supplyPiles = [];
// Meat that a beaten animal drops. It is only for show, as its food counts at once: it falls, lies there for a moment and
// then flies to the King.
const meatDrops = [];
// Meat goes by an animal's full health, so a bear feeds far more people than a rabbit. A bigger catch drops more and larger steaks.
const HEALTH_PER_FOOD = 8, FOOD_PER_STEAK = 25, STEAKS_MOST = 5;
const meatOf = health => Math.max(1, Math.round(health / HEALTH_PER_FOOD));
const MEAT_FALL = .4, MEAT_LIES = 2, MEAT_FLIES = .5;
function dropMeat(animal, food) {
  const steaks = clamp(Math.ceil(food / FOOD_PER_STEAK), 1, STEAKS_MOST), size = clamp(.5 + food / 50, .6, 1.1);
  for (let index = 0; index < steaks; index++) {
    const angle = Math.PI * (.5 + 2 * index / steaks), apart = steaks > 1 ? 24 : 0;
    meatDrops.push({ x: animal.x + Math.cos(angle) * apart, y: animal.y + Math.sin(angle) * apart * .6, size, from: liftOf(animal), at: villageTime });
  }
}
function updateMeatDrops() {
  if (!meatDrops.length) return;
  for (let i = meatDrops.length - 1; i >= 0; i--) if (villageTime - meatDrops[i].at >= MEAT_FALL + MEAT_LIES + MEAT_FLIES) meatDrops.splice(i, 1);
  needsDraw = true;
}
function drawMeat() {
  // Dam Beaver uses a steak emoji too.
  ctx.font = "36px Nunito, system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff"; // a see-through fill would fade the emoji too
  ctx.filter = "saturate(1.65) contrast(1.12)";
  ctx.fillText("🥩", 0, -2);
  ctx.filter = "none";
  ctx.textBaseline = "alphabetic";
}
function drawMeatDrop({ x, y, size, from, at }) {
  const age = villageTime - at, fall = clamp(age / MEAT_FALL, 0, 1), fly = clamp((age - MEAT_FALL - MEAT_LIES) / MEAT_FLIES, 0, 1);
  // Too far from the King, it fades where it lies.
  const near = Math.hypot(king.x - x, king.y - y) < 700, pull = near ? fly * fly : 0;
  const lift = (1 - fall) * from + Math.sin(Math.PI * fall) * 34;
  ctx.save();
  ctx.translate(x + (king.x - x) * pull, y + (king.y - 34 - y) * pull);
  if (!fly) ellipse(ctx, 0, 7 * size, 17 * size, 6 * size, "#3c382b77");
  ctx.globalAlpha = near ? 1 - Math.max(0, fly - .75) * 4 : 1 - fly;
  ctx.translate(0, -lift);
  const scale = size * (near ? 1 - fly * .5 : 1);
  ctx.scale(scale, scale);
  drawMeat();
  ctx.restore();
}
const harvestOrders = [];
const clearedLand = []; // where each chopped tree and mined rock stood, for the saved village

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

// Repeatable values from 0 to 1 for this game's land. The same position and channel always give the same answer.
function chance(x, y, channel) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(channel, 2246822519) + Math.imul(GAME_NUMBER, 3266489917)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smoothStep = t => t * t * (3 - 2 * t);
function chanceField(x, y, channel) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smoothStep(x - ix), fy = smoothStep(y - iy);
  const top = chance(ix, iy, channel) * (1 - fx) + chance(ix + 1, iy, channel) * fx;
  const bottom = chance(ix, iy + 1, channel) * (1 - fx) + chance(ix + 1, iy + 1, channel) * fx;
  return top * (1 - fy) + bottom * fy;
}

// The kinds of land outside HOME. `trees` is how often a spot holds something, `rocks` how much of that is rock.
const LANDS = {
  meadow: { ground: PLUS ? [176, 196, 116] : [167, 207, 98], filled: .12, rocks: .06 },
  woods: { ground: PLUS ? [149, 178, 98] : [139, 195, 85], filled: .56, rocks: .06 },
  hills: { ground: PLUS ? [164, 174, 128] : [163, 181, 122], filled: .4, rocks: .55 },
};
const GRASS = `rgb(${LANDS.woods.ground})`, GRASS_SHADE = PLUS ? "#6b8745" : "#649640";
let groundShade = GRASS_SHADE; // the shadow color of the scenery being painted, which follows the country it stands in
const LAND_SIZE = 1500, MEADOW_BELOW = .42, HILLS_ABOVE = .58;
// Low values are meadow, high ones hills and the middle woods, which also surround HOME.
function landValue(x, y) {
  const beyond = Math.hypot(Math.max(HOME.left - x, 0, x - HOME.right), Math.max(HOME.top - y, 0, y - HOME.bottom));
  if (!beyond) return .5;
  const value = chanceField(x / LAND_SIZE, y / LAND_SIZE, 1) * .75 + chanceField(x / 500, y / 500, 2) * .25;
  return .5 + (value - .5) * Math.min(1, beyond / 350);
}
const landAt = (x, y) => {
  const value = landValue(x, y);
  return value < MEADOW_BELOW ? LANDS.meadow : value > HILLS_ABOVE ? LANDS.hills : LANDS.woods;
};
// Ground colors blend over a short distance where two kinds of land meet.
function landColor(x, y) {
  const value = landValue(x, y);
  const other = value < .5 ? LANDS.meadow : LANDS.hills;
  const edge = value < .5 ? MEADOW_BELOW - value : value - HILLS_ABOVE;
  const amount = smoothStep(clamp(edge / .04 + .5, 0, 1));
  const shares = countryShares(x, y);
  return LANDS.woods.ground.map((base, i) => {
    let color = base + (other.ground[i] - base) * amount;
    const own = color;
    // Meadows and hills still show a little inside a country.
    for (const kind in shares) color += (COUNTRIES[kind].ground[i] + (own - base) * .2 - own) * shares[kind];
    return color;
  });
}

// Each kind of enemy colors the land around its camps, so that a journey leads through different country. HOME keeps its
// own green, and so does the first rat camp beside it. The colors belong to the camps, wherever a game puts them.
// `leaves` holds palettes for the trees, and `shade` is the shadow that things cast on that ground.
const COUNTRIES = PLUS ? {
  rat: { ground: [122, 158, 96], shade: "#58763f", leaves: [["#9c3a35", "#b64c42", "#cf6d5c"], ["#7d3038", "#98404a", "#b35d64"], ["#5a8a4c", "#6f9f5a", "#8fb873"]] },
  raccoon: { ground: [196, 188, 116], shade: "#918a4c", leaves: [["#d9a02c", "#ebbb48", "#f8d982"], ["#c98a2a", "#dfa540", "#f0c46c"], ["#a3933c", "#b9aa50", "#d2c676"]] },
  badger: { ground: [158, 176, 170], shade: "#75897f", leaves: [["#6d5a78", "#836f8e", "#a08cab"], ["#4f6a72", "#63808a", "#839fa8"], ["#7d6468", "#957a7e", "#b2989b"]] },
  ...(NEW_FIGHTS && { own: { ground: [150, 200, 98], shade: "#6b8745", leaves: [undefined] } }),
} : {
  rat: { ground: NEW_FIGHTS ? [112, 152, 84] : [126, 172, 92], shade: "#5a8544", leaves: [["#3f8a5c", "#55a26c", "#74b983"]] },
  raccoon: { ground: NEW_FIGHTS ? [182, 176, 96] : [190, 190, 104], shade: "#8f9148", leaves: [["#8f9a3c", "#a8b24c", "#c6cb6c"]] },
  badger: { ground: NEW_FIGHTS ? [108, 130, 116] : [122, 146, 122], shade: "#5b7262", leaves: [["#3c6660", "#4d7b72", "#6a968a"]] },
  // The player's own land, around home and every camp won.
  ...(NEW_FIGHTS && { own: { ground: [160, 216, 94], shade: "#6c9f43", leaves: [undefined] } }),
};
const holderOf = camp => NEW_FIGHTS && camp.cleared && !(paintingBefore && landTurn.camps.includes(camp)) ? "own" : camp.kind;
const COUNTRY_CORE = 1050, COUNTRY_EDGE = 1950, HOME_CORE = 1000, HOME_EDGE = 1700; // px from a camp, and from the town hall
// How strongly each kind's colors show at a spot, from 0 to 1. The border wanders, as the kinds of land do.
function countryShares(x, y) {
  const wander = (chanceField(x / 620, y / 620, 90) - .5) * 700, shares = {};
  const home = smoothStep(clamp((Math.hypot(x - townHall.x, y - townHall.y) + wander - HOME_CORE) / (HOME_EDGE - HOME_CORE), 0, 1));
  if (!home) return NEW_FIGHTS ? { own: 1 } : shares;
  let total = 0, most = 0;
  for (const kind in COUNTRIES) {
    let nearest = Infinity;
    for (const camp of settlements) if (holderOf(camp) === kind && (NEW_FIGHTS || camp !== settlements[0])) nearest = Math.min(nearest, Math.hypot(camp.x - x, camp.y - y));
    const share = smoothStep(clamp((COUNTRY_EDGE - nearest - wander) / (COUNTRY_EDGE - COUNTRY_CORE), 0, 1));
    if (!share) continue;
    // Where two countries meet, the nearer camp's soon wins, so that their colors don't turn to mud.
    total += shares[kind] = (100 / (nearest + 1)) ** 8;
    most = Math.max(most, share);
  }
  for (const kind in shares) shares[kind] *= home * most / total;
  if (NEW_FIGHTS && home < 1) shares.own = (shares.own ?? 0) + 1 - home;
  return shares;
}
// The country that a tree or a thing on the ground takes its colors from. Along a border the trees mix.
function countryOf({ x, y }) {
  let pick = chance(Math.round(x), Math.round(y), 96);
  const shares = countryShares(x, y);
  for (const kind in shares) if ((pick -= shares[kind]) < 0) return kind;
  return "";
}

// Past HOME the river wanders away from its home course. The drift is worked out once, every few pixels.
const DRIFT_STEP = 8;
const riverDrift = Float64Array.from({ length: Math.ceil(WORLD.height / DRIFT_STEP) + 3 }, (_, i) => {
  const y = WORLD.top + (i - 1) * DRIFT_STEP;
  const beyond = Math.max(HOME.top - y, y - HOME.bottom) - 100;
  return beyond > 0 ? smoothStep(Math.min(1, beyond / 1300)) * (chanceField(y / 1700, 0, 3) - .5) * 1700 : 0;
});
function riverX(y) {
  const at = clamp((y - WORLD.top) / DRIFT_STEP + 1, 0, riverDrift.length - 2), i = Math.floor(at);
  const drift = riverDrift[i] + (riverDrift[i + 1] - riverDrift[i]) * (at - i);
  return 538 + RIVER_SHIFT + Math.sin((y - 520) / 215) * 102 + Math.sin(y / 87) * 19 + drift;
}

const RIVER_HALF_WIDTH = 95;
const RIVER_BANK_WIDTH = 36;
const RIVER_MAX_SLOPE = 2; // the river never moves sideways faster than this

// The height at a share of the way from HOME to the far north or south edge.
const farY = share => AWAY.y > 0 ? HOME.bottom + share * (WORLD.bottom - HOME.bottom) : HOME.top + share * (WORLD.top - HOME.top);
// The home bridge, then two on the way to the far edge and one toward the near edge, each where the river runs straightest.
function makeBridge(y) {
  const rows = Array.from({ length: BRIDGE.halfHeight * 2 + 1 }, (_, i) => riverX(y - BRIDGE.halfHeight + i));
  const reach = RIVER_HALF_WIDTH + RIVER_BANK_WIDTH + 8;
  return { y, left: Math.floor(Math.min(...rows) - reach), right: Math.ceil(Math.max(...rows) + reach),
    top: y - BRIDGE.halfHeight, bottom: y + BRIDGE.halfHeight };
}
function straightestBridge(middle) {
  const choices = Array.from({ length: 41 }, (_, i) => makeBridge(Math.round(middle + (i - 20) * 15)));
  return choices.sort((a, b) => (a.right - a.left) - (b.right - b.left))[0];
}
const bridges = [makeBridge(BRIDGE.y), ...(OLD_LAYOUT
  ? [WORLD.top, WORLD.bottom].flatMap(edge => [.55, .85].map(share => townHall.y + (edge - townHall.y) * share))
  : PLUS ? [WORLD.top, WORLD.bottom].flatMap(edge => [.4, .75].map(share => townHall.y + (edge - townHall.y) * share))
  : [farY(.45), farY(.8), AWAY.y > 0 ? HOME.top - HOME_MARGIN.y / 2 : HOME.bottom + HOME_MARGIN.y / 2]).map(straightestBridge)];
const nearBridge = (y, margin = 0) => bridges.some(bridge => Math.abs(y - bridge.y) <= BRIDGE.halfHeight + margin);

// Three narrower rivers, called streams here, run from the river to the side edges. The course is worked out once: its middle, and how much taller than wide a slanted part is.
const STREAM_HALF_WIDTH = 58;
function makeStream(side, from, to, channel) {
  const start = riverX(from), length = side * ((side > 0 ? WORLD.right : WORLD.left) - start);
  const course = Float64Array.from({ length: Math.ceil(length / DRIFT_STEP) + 4 }, (_, i) => {
    const along = clamp((i - 1) * DRIFT_STEP / length, 0, 1), x = start + side * (i - 1) * DRIFT_STEP;
    return from + (to - from) * smoothStep(along) + (chanceField(x / 900, 0, channel) - .5) * 700 * Math.min(1, along * 4);
  });
  const read = (values, x) => {
    const at = clamp(side * (x - start) / DRIFT_STEP + 1, 0, values.length - 2), i = Math.floor(at);
    return values[i] + (values[i + 1] - values[i]) * (at - i);
  };
  const stretch = course.map((y, i) => {
    const slope = (course[Math.min(i + 1, course.length - 1)] - course[Math.max(i - 1, 0)]) / (DRIFT_STEP * 2);
    return Math.hypot(1, slope);
  });
  return { side, start, y: x => read(course, x),
    reach: (x, margin = 0) => (STREAM_HALF_WIDTH + margin) * read(stretch, x), // from the middle, straight up or down
    has: x => side * (x - start) >= 0,
    top: Math.min(...course) - 200, bottom: Math.max(...course) + 200 };
}
// Two cross the land between HOME and the far corner. The third runs to the near side. In New game plus one runs east in the
// north, one east in the south, and one west in either.
const streams = NEW_FIGHTS ? [] : OLD_LAYOUT ? [makeStream(1, -900, -2100, 41), makeStream(1, 2050, 2500, 42), makeStream(-1, 1900, 500, 43)]
  : OLD_PLUS ? [makeStream(1, -1390, -1050, 41), makeStream(1, 2590, 2300, 42), makeStream(-1, ...(AWAY.y > 0 ? [2590, 2250] : [-1390, -1000]), 43)]
  : [makeStream(AWAY.x, farY(.115), farY(.3), 41), makeStream(AWAY.x, farY(.58), farY(.68), 42), makeStream(-AWAY.x, farY(.27), farY(.3), 43)];
const inStream = (x, y, margin = 0) => streams.some(stream => y > stream.top && y < stream.bottom && stream.has(x) &&
  Math.abs(y - stream.y(x)) < stream.reach(x, margin));

// Bridges are scattered along each stream, one in every stretch of this length, where the stream runs straightest nearby.
const STREAM_BRIDGE_GAP = 1300;
const streamBridges = streams.flatMap((stream, number) => {
  const found = [], length = Math.abs((stream.side > 0 ? WORLD.right : WORLD.left) - stream.start);
  for (let from = 450; from + STREAM_BRIDGE_GAP * .6 < length; from += STREAM_BRIDGE_GAP) {
    const middle = from + STREAM_BRIDGE_GAP * (.15 + .4 * chance(number, found.length, 44));
    const choices = Array.from({ length: 21 }, (_, i) => {
      const x = Math.round(stream.start + stream.side * (middle + (i - 10) * 15));
      const columns = Array.from({ length: BRIDGE.halfHeight * 2 + 1 }, (_, j) => x - BRIDGE.halfHeight + j);
      const reach = RIVER_BANK_WIDTH + 8;
      return { stream, x, left: x - BRIDGE.halfHeight, right: x + BRIDGE.halfHeight,
        top: Math.floor(Math.min(...columns.map(column => stream.y(column) - stream.reach(column))) - reach),
        bottom: Math.ceil(Math.max(...columns.map(column => stream.y(column) + stream.reach(column))) + reach) };
    });
    found.push(choices.sort((a, b) => (a.bottom - a.top) - (b.bottom - b.top))[0]);
  }
  return found;
});
const allBridges = [...bridges, ...streamBridges];
const onStreamBridge = (x, y, margin = 0) => streamBridges.some(bridge => x >= bridge.left - margin && x <= bridge.right + margin &&
  y >= bridge.top - margin && y <= bridge.bottom + margin);

// The same outlines are used for painting and collision.
const inRiver = (x, y) => Math.abs(x - riverX(y)) < RIVER_HALF_WIDTH;
const inWater = (x, y) => (inRiver(x, y) && !nearBridge(y)) || (inStream(x, y) && !onStreamBridge(x, y));

// The rivers divide the map into five lands, joined only by bridges. Each bridge knows the two it joins.
function landNumber(x, y) {
  const side = x < riverX(y) ? -1 : 1;
  let land = side < 0 ? 0 : streams.length + 1; // then one more for each stream on this side that lies to the north
  for (const stream of streams) if (stream.side === side && y >= stream.y(x)) land++;
  return land;
}
for (const bridge of allBridges) {
  const { left, right, top, bottom } = bridge, x = (left + right) / 2, y = (top + bottom) / 2;
  bridge.middle = [x, y];
  bridge.joins = bridge.stream ? [landNumber(x, top), landNumber(x, bottom)] : [landNumber(left, y), landNumber(right, y)];
}

const gardenFootprint = [[-59, -50], [69, -50], [69, 13], [-59, 13]];
const dockFootprint = [[-20, -24], [30, -24], [30, 14], [-20, 14]]; // the hut on the bank; the deck reaches over the water
// On a stream the Dock stands north of the water and faces down, or south of it and faces up, with the deck beside the hut.
const streamDockFootprints = { down: [[-25, -24], [25, -24], [25, 14], [-25, 14]], up: [[-38, -24], [38, -24], [38, 14], [-38, 14]] };
const dockFootprintFor = (side, facing) => streamDockFootprints[facing] ?? // corners always run clockwise, as overlapsFootprint() needs
  (side < 0 ? dockFootprint.map(([x, y]) => [-x, y]).reverse() : dockFootprint);
const cottageFootprint = [[-71, -31], [81, -31], [81, 21], [-71, 21]];
const buildings = [
  { name: "Farm", kind: "garden", cost: { wood: 50 }, footprint: gardenFootprint,
    production: { resource: "food", interval: 6 } },
  { name: "Lumber Camp", kind: "mill", cost: { wood: 80, stone: 15 }, footprint: [[-59, -41], [53, -41], [53, 16], [-59, 16]] },
  { name: "Quarry", kind: "quarry", cost: { wood: 150, stone: 25 }, footprint: [[-50, -40], [52, -40], [52, 15], [-50, 15]],
    production: { resource: "stone", interval: 2.5 } },
  { name: "Cottage", kind: "cottage", cost: COTTAGE_COST, footprint: cottageFootprint },
  { name: "Barracks", kind: "barracks", cost: { wood: 250, stone: 50 }, footprint: [[-77, -38], [85, -38], [85, 23], [-77, 23]] },
  { name: "Dock", kind: "dock", cost: { wood: 120, stone: 30 }, footprint: dockFootprint },
  ...(OLD_PLUS ? [{ name: "Tower", kind: "tower", cost: { wood: 120, stone: 40 }, footprint: [[-27, -20], [27, -20], [27, 8], [-27, 8]] }] : []),
].filter(({ kind }) => !NEW_FIGHTS || !["quarry", "dock"].includes(kind))
  .map(building => ({ ...building, size: BUILDING_SCALE, cost: withoutStone(building.cost) }));
const ARMY_MOST = [40, 40, 50]; // the most warriors with the new fights, for a camp, a village and a town
// With the new fights, holding `camps` camps is all it takes. `room` is how many more villagers move in. Numbers are guesses, to tune in play.
const GROWTH = NEW_FIGHTS ? [
  { name: "Village", camps: 1, room: 5, news: "It holds 1,500 wood, and 5 more villagers are on their way." },
  { name: "Town", camps: 3, room: 5, news: `Up to ${ARMY_MOST[2]} warriors, bronze gear, room for 3,000 wood, and 5 more villagers.` },
] : [
  { name: "Village", people: 12, cost: { wood: 500, stone: 100 }, opens: "Opens the barracks and quarry", news: "You can build a barracks and a quarry." },
  { name: "Town", people: 24, cost: { wood: 1500, stone: 200 }, opens: "Opens bronze gear", news: "You can now make bronze gear." },
];
const STAGE_BUILDINGS = ["barracks", "quarry"], BRONZE = 2;
const town = { stage: 0 }; // 0 for a camp, 1 for a village and 2 for a town
const growButton = document.querySelector("#grow-hall");
const nextStage = () => ROOMY ? GROWTH[town.stage] : undefined;
const isCamp = () => ROOMY && town.stage === 0;
const barracksLocked = () => !NEW_FIGHTS && isCamp();
const isLocked = building => barracksLocked() && STAGE_BUILDINGS.includes(building.kind);
const cottage = buildings.find(({ kind }) => kind === "cottage");
Object.defineProperty(cottage, "cost", { enumerable: true, get() {
  return { ...COTTAGE_COST, wood: COTTAGE_COST.wood + COTTAGE_COST_RISE * constructionSites.filter(site => site.kind === "cottage").length };
} });

const landmarks = [
  { kind: "tree", x: 935, y: 572, radius: 19 },
  { kind: "tree", x: 1011, y: 624, radius: 19 },
  { kind: "tree", x: 1080, y: 519, radius: 19 },
  { kind: "hall", ...townHall, footprint: cottageFootprint, size: HALL_SCALE },
  { kind: "tree", x: 1325, y: 558, radius: 19 },
  { kind: "tree", x: 1403, y: 625, radius: 19 },
  { ...buildings[0], x: 1553, y: 735 },
  { kind: "rock", x: 1170, y: 854, radius: 18, size: .95 },
  { kind: "rock", x: 1305, y: 923, radius: 28, size: 1.45 },
  { kind: "rock", x: 1355, y: 932, radius: 16, size: .9 },
  { kind: "tree", x: 929, y: 948, radius: 19 },
  { kind: "tree", x: 1125, y: 1005, radius: 19 },
  { kind: "tree", x: 1512, y: 876, radius: 19 },
];

// A repeatable random sequence keeps decorations from shifting between visits.
let seed = 219;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

for (let row = 55; !ROOMY && row < HOME.bottom; row += 83) {
  for (let column = 32; column < HOME.right; column += 85) {
    const x = column + random() * 68;
    const y = row + random() * 65;
    // Keep the original scenery setback so river art changes don't reshuffle the map.
    const scenerySetback = 125 + Math.sin(y / 143) * 16;
    if (Math.abs(x - riverX(y)) < scenerySetback) continue;
    if (x > 887 && x < 1550 && y > 495 && y < 1010) continue;
    if (x < 930 && Math.abs(y - BRIDGE.y) < 52) continue;
    if (x > 1440 && Math.abs(y - 720) < 60) continue;
    if (landmarks.some(item => Math.hypot(item.x - x, item.y - y) < 58)) continue;
    if (random() < .53) continue;

    const size = .75 + random() * .57;
    const rock = random() < .11;
    random(); // Preserve the generated scenery positions across the tree art update.
    landmarks.push(rock ? { kind: "rock", x, y, size, radius: 18 * size } : { kind: "tree", x, y, radius: 19 });
  }
}

// The clearing. Around the town hall lies open ground to build on, with a few small groups of trees and some stone for the first
// buildings. Woods and patches of stone stand around its edge, in new places each game, so that it matters where a lumber camp
// goes. Distances are px from the town hall. They and the counts are guesses, to tune in play.
const CLEARING_EDGE = 540, HOME_SCENERY = 1000, SCENERY_GAP = 64;
const HOME_GROUPS = [
  { kind: "rock", groups: 1, count: 4, away: [330, 420], reach: 75 },
  { kind: "tree", groups: 8, count: 6, away: [290, 490], reach: 100 },
  { kind: "tree", groups: 7, count: 17, away: [690, 850], reach: 215 },
  { kind: "rock", groups: 3, count: 7, away: [600, 720], reach: 120 },
].filter(({ kind }) => !NEW_FIGHTS || kind === "tree");
const onHomePath = (x, y) => x < 930 && x > riverX(y) && Math.abs(y - BRIDGE.y) < 60 || x > 1440 && x < 1720 && Math.abs(y - 720) < 80;
const beyondHall = (x, y) => Math.hypot(x - townHall.x, y - townHall.y);
function growClearing() {
  for (let i = landmarks.length - 1; i >= 0; i--) if (["tree", "rock"].includes(landmarks[i].kind)) landmarks.splice(i, 1);
  HOME_GROUPS.forEach(({ kind, groups, count, away, reach }, row) => {
    const turn = chance(row, 0, 150);
    for (let group = 0; group < groups; group++) {
      const id = row * 100 + group, angle = (group + turn + chance(id, 1, 150) * .45) / groups * Math.PI * 2;
      const distance = away[0] + chance(id, 2, 150) * (away[1] - away[0]);
      const middleX = townHall.x + Math.cos(angle) * distance, middleY = townHall.y + 40 + Math.sin(angle) * distance;
      for (let attempt = 0, grown = 0; attempt < 160 && grown < count; attempt++) {
        const at = chance(attempt, id, 151) * Math.PI * 2, out = Math.sqrt(chance(attempt, id, 152)) * reach;
        const x = middleX + Math.cos(at) * out, y = middleY + Math.sin(at) * out * .85, size = .75 + chance(attempt, id, 153) * .57;
        if (onHomePath(x, y) || reach > 110 && beyondHall(x, y) < CLEARING_EDGE || landmarks.some(item => Math.hypot(item.x - x, item.y - y) < (item.radius ? SCENERY_GAP : 130))) continue;
        landmarks.push(kind === "rock" ? { kind, x, y, size, radius: 18 * size } : { kind, x, y, radius: 19 });
        grown++;
      }
    }
  });
}
if (ROOMY) growClearing();

// The bear's den replaces the scenery right around it and in front of its mouth. Beside a clearing it lies far off, see placeBear().
const bearDen = { kind: "den", x: 1950, y: 330, size: 1.15, footprint: [[-62, -34], [62, -34], [62, 6], [-62, 6]] };
function settleBear() {
  for (let i = landmarks.length - 1; i >= 0; i--) {
    if (["tree", "rock"].includes(landmarks[i].kind) && Math.abs(landmarks[i].x - bearDen.x) < 115 && landmarks[i].y > bearDen.y - 70 && landmarks[i].y < bearDen.y + 150) landmarks.splice(i, 1);
  }
  landmarks.push(bearDen);
}
if (ROOMY) bearDen.x = bearDen.y = Infinity; // until it has a place
else settleBear();
const nearDen = (x, y, distance) => ROOMY && Math.hypot(bearDen.x - x, bearDen.y - y) < distance;

// Clear wild resources from the dirt clearing and a perimeter around the hall.
const hallBounds = footprintBounds({ ...townHall, size: HALL_SCALE }, cottageFootprint);
const hallCenterX = (hallBounds.left + hallBounds.right) / 2;
const hallCenterY = (hallBounds.top + hallBounds.bottom) / 2;
// Scaling both dimensions by sqrt(1.25) makes the protected area 1.25 times the footprint area.
const hallHalfWidth = (hallBounds.right - hallBounds.left) * Math.sqrt(1.25) / 2;
const hallHalfHeight = (hallBounds.bottom - hallBounds.top) * Math.sqrt(1.25) / 2;
const hallPerimeter = {
  left: hallCenterX - hallHalfWidth, right: hallCenterX + hallHalfWidth,
  top: hallCenterY - hallHalfHeight, bottom: hallCenterY + hallHalfHeight,
};
// Include the visible roof and walls, plus breathing room around their edges.
const hallVisualClearance = {
  left: townHall.x - 82 * HALL_SCALE - 24,
  right: townHall.x + 82 * HALL_SCALE + 24,
  top: townHall.y - 96 * HALL_SCALE - 24,
  bottom: townHall.y + 23 * HALL_SCALE + 24,
};
for (let i = landmarks.length - 1; i >= 0; i--) {
  const item = landmarks[i];
  if (!["tree", "rock"].includes(item.kind)) continue;
  if (Math.abs(item.x - riverX(item.y)) < RIVER_HALF_WIDTH + RIVER_BANK_WIDTH + item.radius) {
    landmarks.splice(i, 1);
    continue;
  }
  const dx = (item.x - clearing.x) / (clearing.rx * 1.25);
  const dy = (item.y - clearing.y) / (clearing.ry * 1.25);
  // Tree canopies extend much farther than their collision circles.
  const size = item.size || 1;
  const visualBounds = item.kind === "tree"
    ? { left: item.x - 35 * size, right: item.x + 35 * size,
        top: item.y - 78 * size, bottom: item.y + 7 * size }
    : { left: item.x - 26 * size, right: item.x + 26 * size,
        top: item.y - 25 * size, bottom: item.y + 13 * size };
  if (dx * dx + dy * dy <= 1 || circleOverlaps(hallPerimeter, item, item.radius) ||
      boundsOverlap(hallVisualClearance, visualBounds)) {
    landmarks.splice(i, 1);
  }
}

// Grow this game's land around HOME.
const EDGE_WOODS = 150; // trees too close together to pass, so the map ends in forest
function growLand() {
  const free = (x, y) => Math.abs(x - riverX(y)) > RIVER_HALF_WIDTH + RIVER_BANK_WIDTH + 30 &&
    !bridges.some(bridge => Math.abs(y - bridge.y) < 75 && x > bridge.left - 130 && x < bridge.right + 130) &&
    !streamBridges.some(bridge => Math.abs(x - bridge.x) < 75 && y > bridge.top - 130 && y < bridge.bottom + 130) &&
    !inStream(x, y, RIVER_BANK_WIDTH + 30);
  const distanceToEdge = (x, y) => Math.min(x - WORLD.left, WORLD.right - x, y - WORLD.top, WORLD.bottom - y);
  const spots = (step, channel, visit) => {
    for (let row = Math.floor(WORLD.top / step); row * step < WORLD.bottom; row++) {
      for (let column = Math.floor(WORLD.left / step); column * step < WORLD.right; column++) {
        visit(column, row, (column + .15 + chance(column, row, channel) * .7) * step,
          (row + .15 + chance(column, row, channel + 1) * .7) * step);
      }
    }
  };
  spots(85, 10, (column, row, x, y) => {
    const away = beyondHall(x, y);
    if (ROOMY ? away < HOME_SCENERY : x > HOME.left - 25 && x < HOME.right + 25 && y > HOME.top - 25 && y < HOME.bottom + 25) return;
    if (distanceToEdge(x, y) < EDGE_WOODS + 20 || !free(x, y) || ROOMY && onHomePath(x, y)) return;
    const land = landAt(x, y);
    // Woods and open ground take turns beside the clearing, and mix farther out.
    const grouped = ROOMY && away < 2000 ? chanceField(x / 330, y / 330, 154) > .5 ? 1.35 : .3 : 1;
    if (chance(column, row, 12) > land.filled * grouped) return;
    const size = .75 + chance(column, row, 14) * .57;
    landmarks.push(chance(column, row, 13) < land.rocks ? { kind: "rock", x, y, size, radius: 18 * size }
      : { kind: "tree", x, y, radius: 19 });
  });
  spots(46, 20, (column, row) => {
    const x = (column + .4 + chance(column, row, 20) * .2) * 46, y = (row + .4 + chance(column, row, 21) * .2) * 46;
    const distance = distanceToEdge(x, y);
    if (distance > 5 && distance < EDGE_WOODS && Math.abs(x - riverX(y)) > RIVER_HALF_WIDTH + 20 &&
        !inStream(x, y, 20)) landmarks.push({ kind: "tree", x, y, radius: 19 });
  });
}
growLand();

// Enemy settlements. Each keeps a round clearing free of trees and rocks. Defenders fight with swords unless given a role.
// The first camp is always south of home. The others have a `spot`: how far across and down they lie, as shares of the
// way from the town hall to the far edges. They fan out toward the other three corners, and the raccoons swap places in
// some games. Every defender has the settlement's `level`. Loot is a guess, to tune in play.
const RAT_TENTS = [[-78, -38], [6, -72], [86, -30]], RACCOON_TENTS = [[-186, -100], [186, -100], [-186, 30], [186, 30]];
// In the wide courtyard the tents stand against the side walls, and the keep farther back, out of the way of the fight. Fewer badgers wait
// in those tents, since more of them can fight at once there.
const BADGER_TENTS = WIDE_COURTYARD ? [[-345, -150], [345, -150], [-345, -20], [345, -20]] : [[-282, -128], [282, -128], [-278, 34], [278, 34]];
const KEEP_BACK = WIDE_COURTYARD ? 60 : 0;
// The loop that sword-bearers patrol. `along` goes from 0 to 1: just inside the clearing of an open camp, and just
// outside the wall of a walled one, starting in front.
function patrolSpot({ radius, wall }, along) {
  if (!wall) {
    const angle = (along + .25) * Math.PI * 2;
    return [Math.round(Math.cos(angle) * (radius - 26)), Math.round(Math.sin(angle) * (radius - 26) * .86 - 22)];
  }
  const half = wall.half + 46, top = wall.top - 30, bottom = wall.bottom + 46, wide = half * 2, high = bottom - top;
  let way = (along % 1) * (wide + high) * 2 + half;
  for (const [length, spot] of [[wide, d => [half - d, bottom]], [high, d => [-half, bottom - d]], [wide, d => [d - half, top]],
    [high, d => [half, top + d]], [half, d => [half - d, bottom]]]) {
    if (way <= length) return spot(way).map(Math.round);
    way -= length;
  }
}
// `some` of the patrol, every other one, have a role of their own.
const patrol = (count, camp, role, some = 0) => Array.from({ length: count }, (_, i) =>
  [...patrolSpot(camp, (i + .5) / count), i % 2 === 0 && i < some * 2 ? role : undefined]);
// Defenders who rest in the tents, a few steps from their doors, until the camp is alarmed.
const inTents = (tents, count, some, role = "archer") => Array.from({ length: count }, (_, i) => {
  const [x, y] = tents[i % tents.length];
  return [x + (Math.floor(i / tents.length) - 1) * 14, y + 26, i < some ? role : undefined, "tent"];
});
const RACCOON_WALL = { kind: "fence", half: 288, top: -200, bottom: 180, back: 0 };
// The keep would hide a gate in the middle of the back wall, so it is to one side. `gate` is half the width of the front gate, where that
// is wider than GATE_HALF, so that a large squad doesn't jam in it.
const BADGER_WALL = { kind: "rampart", half: 402, top: -246, bottom: WIDE_COURTYARD ? 290 : 228, back: 296, gate: WIDE_COURTYARD ? 170 : undefined, towers: true };
const GATE_HALF = 92, BACK_GATE_HALF = 76, sideGateOf = ({ bottom }) => [bottom - 176, bottom - 30];
// The badgers' town lies around their keep, behind a wall of its own with the towers on it. Its barracks, forge and houses are there
// for the look, and guards wait behind their doors. [kind, x, y, side]
const TOWN_WALL = { kind: "rampart", half: 720, top: -480, bottom: 500, back: 0, towers: true };
const TOWN_BUILDINGS = [["badger barracks", -555, 345], ["badger barracks", 555, 345], ["forge", -560, -40], ["badger house", -575, -270], ["badger house", -245, -350],
  ["badger house", WIDE_COURTYARD ? 235 : 135, -350], ["badger house", 575, -270], ["badger house", 565, -70]];
const TOWN_ROADS = [[[0, 700], [0, 90]], [[-560, 402], [560, 402]]];
const STRONGHOLD_WALL = BADGER_TOWN ? TOWN_WALL : BADGER_WALL;
// The badgers' chieftain keeps to one side of the keep, a different one from game to game, and the gate across from him has no
// towers. The other three have two each. Sides go front, right, back, left, which is also how the map lies.
const HELD_SIDE = Math.floor(chance(0, 0, 97) * 4), OPEN_GATE = (HELD_SIDE + 2) % 4, SIDE_NAMES = ["south", "east", "north", "west"];
const CHIEFTAIN_POST = [[0, WIDE_COURTYARD ? 30 : 44], [225, -20], WIDE_COURTYARD ? [235, -170] : [150, -165], [-225, -20]][HELD_SIDE];
function towerSpots(wall) {
  const [high, low] = sideGateOf(wall), { half, top, bottom, back } = wall;
  return [[[-GATE_HALF, bottom], [GATE_HALF, bottom]], [[half, high], [half, low]], [[back - BACK_GATE_HALF, top], [back + BACK_GATE_HALF, top]],
    [[-half, high], [-half, low]]].filter((_, side) => side !== OPEN_GATE).flat();
}
const raccoonVillage = (spot, outside, trappers, inside, archersInside, iron, captives) => ({ name: "raccoon village", kind: "raccoon", spot, level: 3, radius: 400, base: "hall",
  defenders: [[0, 40, "chieftain"], ...patrol(outside, { wall: RACCOON_WALL }, "trapper", trappers), [-110, 100, "archer"], [110, 100, "archer"], [-200, 110, "archer"], [200, 110, "archer"],
    ...inTents(RACCOON_TENTS, inside, archersInside)],
  hall: { kind: "lodge", y: -46, size: 1, footprint: [[-76, -31], [76, -31], [76, 14], [-76, 14]] },
  wall: RACCOON_WALL, tents: RACCOON_TENTS, snared: true, restful: true, loot: { food: 120, wood: 200, stone: 100, iron }, captives });
// More guards wait in the stronghold's tents, a step farther out than the others, or behind the doors of the town.
const TOWN_DOORS = TOWN_BUILDINGS.filter(([kind]) => kind !== "forge");
const townGuards = (role, across) => Array.from({ length: 7 }, (_, i) => [TOWN_DOORS[i][1] + across, TOWN_DOORS[i][2] + 40, i % 2 ? undefined : role, "tent"]);
// Most of the town's strength waits in the keep itself: some come out once the squad is inside the inner wall, the rest for the chieftain.
const KEEP_GUARDS = 8, CHIEFTAIN_GUARDS = 7;
const keepGuards = (count, y, shelter) => Array.from({ length: count }, (_, i) =>
  [Math.round((i - (count - 1) / 2) * 20), y, [undefined, "shieldbearer", "archer"][i % 3], shelter]);
const moreGuards = (role, down) => Array.from({ length: 7 }, (_, i) => {
  const [x, y] = BADGER_TENTS[i % BADGER_TENTS.length];
  return [x + (Math.floor(i / BADGER_TENTS.length) - .5) * 18, y + down, i < 4 ? role : undefined, "tent"];
});
const ARMORY_WALL = { kind: "rampart", half: 300, top: -204, bottom: 188, back: 0 }, RANGE_TENTS = [[-150, -40], [-92, -104], [0, -132], [92, -104], [150, -40]];
// New game plus has about a tenth more defenders in every camp but the stronghold, and a camp on each side of home.
const plusOnly = count => OLD_PLUS ? count : 0;
// In the new fights every camp has a mix of its own, which some squads suit and others don't: [fighters with blades, their second kind, their
// third], counted without the chieftain and the towers. Most wait in the tents. Numbers come from scripted fights.
const CAMP_MIXES = {
  "rat camp": { undefined: 10, slinger: 2 }, "larger rat camp": { undefined: 24, slinger: 5 },
  "raccoon camp": { undefined: 8, slinger: 3 }, "smaller raccoon village": { undefined: 10, slinger: 5 }, "larger raccoon village": { undefined: 14, slinger: 7 },
  "badger lookout": { shieldbearer: 7, undefined: 4, archer: 5 },
  [WAR_CAMPS[0]]: { shieldbearer: 14, undefined: 10, archer: 4 }, [WAR_CAMPS[1]]: { shieldbearer: 7, undefined: 6, archer: 16 },
};
// New game plus: every game gives each camp one of these mixes instead, so that the squad that won last time may be the wrong one. Its
// fighters are stronger too, `might` times in health and in blows, so that an army of any mix no longer does. Numbers come from
// scripted fights, to tune in play.
const PLUS_CAMPS = {
  "rat camp": { might: 1.5, mixes: [{ undefined: 11, slinger: 1 }, { undefined: 7, slinger: 5 }] },
  "larger rat camp": { might: 1.65, mixes: [{ undefined: 27, slinger: 2 }, { undefined: 16, slinger: 13 }] },
  "raccoon camp": { might: 1.7, mixes: [{ undefined: 10, slinger: 1 }, { undefined: 5, slinger: 6 }] },
  "smaller raccoon village": { might: 1.9, mixes: [{ undefined: 14, slinger: 1 }, { undefined: 6, slinger: 9 }] },
  "larger raccoon village": { might: 1.55, mixes: [{ undefined: 19, slinger: 2 }, { undefined: 8, slinger: 13 }] },
  "badger lookout": { might: 1.9, mixes: [{ shieldbearer: 11, undefined: 2, archer: 3 }, { shieldbearer: 3, undefined: 10, archer: 3 }, { shieldbearer: 4, undefined: 2, archer: 10 }] },
  [WAR_CAMPS[0]]: { might: 1.4, mixes: [{ shieldbearer: 19, undefined: 5, archer: 4 }, { shieldbearer: 7, undefined: 17, archer: 4 }] },
  [WAR_CAMPS[1]]: { might: 1.2, mixes: [{ shieldbearer: 11, undefined: 2, archer: 16 }, { shieldbearer: 2, undefined: 11, archer: 16 }] },
};
// Who fills the stronghold, in turn: mostly shields, axes or bows.
const PLUS_TOWN_MIGHT = 1.3;
const PLUS_TOWN_ROLES = [["shieldbearer", undefined, "shieldbearer", "archer", "shieldbearer"], [undefined, "shieldbearer", undefined, "archer", undefined], ["archer", undefined, "archer", "shieldbearer", "archer"]];
const mixThisGame = (mixes, number) => mixes[Math.floor(chance(number, 0, 160) * mixes.length)];
const OUTSIDE_SHARE = .3;
// Every camp but the stronghold becomes a place of the player's once it is won: a building of its own, villagers who were held there and
// troops who join, never of the kind that the camp unlocks: the player trains the first of those. [kind of troop, how many]. Numbers are guesses, to tune in play.
const CAMP_SETTLERS = {
  "rat camp": { joins: ["spearman", 2] }, "larger rat camp": { joins: ["swordsman", 2] }, "raccoon camp": { captives: 2 },
  "badger lookout": { joins: ["spearman", 3] }, [WAR_CAMPS[1]]: { joins: ["archer", 6] },
};
const settled = camp => camp.kind === "badger" && camp.wall && !camp.gear ? camp
  : { base: "outpost", ...camp, restful: true, ...CAMP_SETTLERS[camp.name === "rat camp" && camp.level ? "larger rat camp" : camp.name] };
function remanned(camp) {
  const { kind, level, loot, captives, name } = camp;
  const place = name === "rat camp" && level ? "larger rat camp" : name === "raccoon village" ? (captives > 3 ? "larger " : "smaller ") + name : name;
  const harder = PLUS ? PLUS_CAMPS[place] : undefined;
  const mix = harder ? mixThisGame(harder.mixes, Object.keys(PLUS_CAMPS).indexOf(place)) : CAMP_MIXES[place];
  // The stronghold keeps its towers, its keep and who waits where, with fewer in the houses and tents, as each badger is worth more now.
  if (!mix) {
    let tents = 0, turn = 0;
    const roles = PLUS ? mixThisGame(PLUS_TOWN_ROLES, 20) : ["shieldbearer", undefined, "archer", "shieldbearer", undefined];
    return { ...camp, might: PLUS ? PLUS_TOWN_MIGHT : 1, snared: false, defenders: camp.defenders.filter(([, , , inside]) => inside !== "tent" || tents++ % 3 !== 2).map(([x, y, role, inside, perch]) =>
      [x, y, role === "chieftain" || perch ? role : roles[turn++ % roles.length], inside, perch]) };
  }
  const people = Object.entries(mix).flatMap(([role, count]) => Array.from({ length: count }, (_, i) => ({ role: role === "undefined" ? undefined : role, share: (i + .5) / count }))).sort((a, b) => a.share - b.share);
  const outside = Math.min(10, Math.max(4, Math.round(people.length * OUTSIDE_SHARE)));
  const defenders = people.map(({ role }, i) => {
    if (i < outside) return [...patrolSpot(camp, (i + .5) / outside), role];
    const [x, y] = camp.tents[i % camp.tents.length], row = Math.floor((i - outside) / camp.tents.length);
    return [x + (row % 5 - 2) * 13, y + 26 + Math.floor(row / 5) * 9, role, "tent"];
  });
  return { ...camp, might: harder?.might ?? 1, snared: false, defenders: [...camp.defenders.filter(([, , role]) => role === "chieftain"), ...defenders] };
}
// In the new fights the war camps are a level above the other badgers, so that they ask for iron gear, between the bronze of the raccoon
// villages and the steel of the stronghold.
const WAR_LEVEL = NEW_FIGHTS ? 5 : 4;
const settlements = [
  { name: "rat camp", kind: "rat", x: 1120, y: 1345, radius: 150, earlySign: true, defenders: [[-62, 12], [58, 22], [0, 62, "slinger"], ...(OLD_PLUS ? [[4, -28]] : [])],
    tents: RAT_TENTS, loot: { food: 60, wood: 60, stone: 30, iron: 25 } },
  { name: "rat camp", kind: "rat", spot: [.28, .3], level: 2, radius: 160, base: "outpost", earlySign: true, defenders: [...patrol(3, { radius: 160 }), ...inTents(RAT_TENTS, 8 + plusOnly(2), 3, "slinger")],
    tents: RAT_TENTS, loot: { food: 80, wood: 120, stone: 60, iron: 25 }, captives: 2 },
  raccoonVillage([.58, .13], 4, 1, 6 + plusOnly(2), 1, 50, 3),
  raccoonVillage([.42, .84], 6, 2, 15 + plusOnly(3), 5, 100, 4),
  { name: "badger stronghold", kind: "badger", spot: [.87, .81], level: 4, radius: BADGER_TOWN ? 880 : 530,
    defenders: [[...CHIEFTAIN_POST, "chieftain"], ...patrol(6, { wall: STRONGHOLD_WALL }, "shieldbearer", 3), ...inTents(BADGER_TENTS, WIDE_COURTYARD ? 10 : 14, OLD_PLUS ? 4 : 3),
      ...(BADGER_TOWN ? [...keepGuards(KEEP_GUARDS, 4 - KEEP_BACK, "keep"), ...keepGuards(CHIEFTAIN_GUARDS, -22 - KEEP_BACK, "reserve")]
        : [-60, -36, 36, 60].map(x => [x, -22, Math.abs(x) === 36 ? "shieldbearer" : undefined, "reserve"])),
      ...towerSpots(STRONGHOLD_WALL).map(([x, y]) => [x, y + 9, "archer", undefined, true]),
      ...(BADGER_TOWN ? [...townGuards("shieldbearer", -16), ...townGuards("archer", 16)] : WAR_LAND ? [...moreGuards("shieldbearer", 48), ...moreGuards("archer", 62)] : [])],
    hall: { kind: "keep", y: -60 - KEEP_BACK, size: 1, footprint: [[-160, -56], [160, -56], [160, 14], [-160, 14]] },
    wall: STRONGHOLD_WALL, ...(BADGER_TOWN && { innerWall: { ...BADGER_WALL, towers: false }, buildings: TOWN_BUILDINGS, roads: TOWN_ROADS }), tents: BADGER_TENTS, chieftainLevel: 5, loot: { food: 120, wood: 350, stone: 180, iron: 60 } },
  // Two small camps lie on the way to the harder ones: raccoons before the smaller village, and badgers before the stronghold. `stop`
  // says which camp they come before, and how near and far from it they may lie. New game plus has less iron elsewhere, so they hold 40 there.
  { name: "raccoon camp", kind: "raccoon", prize: OLD_PLUS ? undefined : "map", stop: { before: 2, near: 1250, far: 2300 }, level: 3, radius: 150, defenders: [...patrol(3, { radius: 150 }, "trapper", 1), ...inTents(RAT_TENTS, 4, 1)],
    tents: RAT_TENTS, loot: { food: 60, wood: 80, stone: 40, iron: OLD_PLUS ? 20 : 10 } },
  { name: "badger lookout", kind: "badger", stop: { before: 4, near: 1500, far: 2900 }, level: 4, radius: 170, restful: true, defenders: [...patrol(4, { radius: 170 }, "shieldbearer", 2), ...inTents(RAT_TENTS, 6, 3)],
    tents: RAT_TENTS, loot: { food: 80, wood: 300, stone: 60, iron: OLD_PLUS ? 20 : 30 } },
  // The war camps: one behind a wall around its forge, with many shields, and an open one full of archers. Numbers are guesses, to tune in play.
  ...(WAR_LAND ? [
    { name: WAR_CAMPS[0], kind: "badger", stop: { war: true }, level: WAR_LEVEL, radius: 420, restful: true,
      defenders: [...patrol(6, { wall: ARMORY_WALL }, "shieldbearer", 3), ...inTents(RACCOON_TENTS, 22, 7, "shieldbearer"), [-60, 70, "archer"], [60, 70, "archer"]],
      hall: { kind: "forge", y: -70, size: 1, footprint: [[-58, -30], [58, -30], [58, 4], [-58, 4]] },
      wall: ARMORY_WALL, tents: RACCOON_TENTS, gear: true, loot: { food: 200, wood: 100, stone: 100, iron: 50 } },
    { name: WAR_CAMPS[1], kind: "badger", stop: { war: true }, level: WAR_LEVEL, radius: 240, restful: true,
      defenders: [...patrol(6, { radius: 240 }, "shieldbearer", 2), ...inTents(RANGE_TENTS, 22, 11)],
      tents: RANGE_TENTS, loot: { food: 200, wood: 100, stone: 60, iron: 50 }, archers: 6 },
  ] : []),
].map(camp => ({ ...(NEW_FIGHTS ? remanned(settled(camp)) : camp), loot: withoutStone(camp.loot), cleared: false, foughtAt: -Infinity }));
const landHeld = () => settlements.filter(camp => camp.cleared).length;
const canGrow = () => NEW_FIGHTS && Boolean(nextStage()) && landHeld() >= nextStage().camps;
function growthNeeds() {
  const { camps, name } = nextStage(), more = camps - landHeld();
  return more > 0 ? `Win ${more}${landHeld() ? " more" : ""} ${more === 1 ? "camp" : "camps"} to grow into a ${name}.` : `You can grow into a ${name} now.`;
}
const mainCamps = settlements.filter(camp => !camp.stop);
const warCamps = settlements.filter(camp => camp.stop?.war), warCampsLeft = () => warCamps.filter(camp => !camp.cleared);
const CAMP_SPACING = 1100;
// In the normal game the far camps keep a longer walk between them, above all the villages and the stronghold.
const FAR_CAMP_SPACING = 2080, STRONGHOLD_SPACING = 2910;
const VEIN_FROM_PACKS = 700;
const CAMP_EDGE = 260; // open land between a camp's clearing and the edge of the map
// A wall around a camp, in pieces: open gates in the front, both sides and the back (`back` is its middle), and a taller post at each corner and gate.
const WALL_PIECE = 48;
function wallPieces({ x, y, wall }) {
  const { kind, half, top, bottom, back, gate = GATE_HALF } = wall, pieces = [], sideGate = sideGateOf(wall), towers = wall.towers ? towerSpots(wall) : [];
  const add = (part, dx, dy, footprint) => pieces.push({ kind: `${kind} ${part}`, x: x + dx, y: y + dy, size: 1, footprint });
  const across = [[-24, -12], [24, -12], [24, 8], [-24, 8]], down = [[-13, -46], [13, -46], [13, 6], [-13, 6]], post = [[-16, -14], [16, -14], [16, 8], [-16, 8]];
  const run = (from, to, place) => {
    const count = Math.ceil((to - from) / WALL_PIECE);
    for (let i = 0; i < count; i++) place(from + (to - from) * (i + .5) / count);
  };
  run(-half, back - BACK_GATE_HALF, dx => add("across", dx, top, across));
  run(back + BACK_GATE_HALF, half, dx => add("across", dx, top, across));
  for (const side of [-1, 1]) {
    run(gate, half, dx => add("across", side * dx, bottom, across));
    run(top, sideGate[0], dy => add("down", side * half, dy + 24, down));
    for (const [dx, dy] of [[back + side * BACK_GATE_HALF, top], ...[[half, top], [half, sideGate[0]], [half, sideGate[1]], [half, bottom], [gate, bottom]].map(([dx, dy]) => [side * dx, dy])]) {
      add(towers.some(([tx, ty]) => tx === dx && ty === dy) ? "tower" : "post", dx, dy, post);
    }
  }
  return pieces;
}
// How a save names a camp, or an enemy's site.
const siteName = ({ kind, x, y }) => `${kind} ${Math.round(x)},${Math.round(y)}`;
// A saved village keeps its camps where they were. One saved before these camps existed gets them clear of what it has built.
const loadedVillage = !freshStart && savedVillage?.map === GAME_NUMBER ? savedVillage : null;
const settledSpots = loadedVillage ? [loadedVillage.king, ...loadedVillage.sites] : [];
// Whether a camp fits here: on dry land, clear of bridges and away from HOME and the camps already placed.
function campFits(x, y, radius, spacing = CAMP_SPACING) {
  const room = radius + 45;
  if (nearDen(x, y, radius + 600)) return false;
  if (x > HOME.left - room && x < HOME.right + room && y > HOME.top - room && y < HOME.bottom + room) return false;
  if (settledSpots.some(spot => Math.hypot(spot.x - x, spot.y - y) < radius + 250)) return false;
  if (settlements.some(camp => camp.x !== undefined && Math.hypot(camp.x - x, camp.y - y) < spacing)) return false;
  if (allBridges.some(({ left, right, top, bottom }) =>
    Math.hypot(x - clamp(x, left, right), y - clamp(y, top, bottom)) < room + 60)) return false;
  for (let distance = 0; distance <= room; distance += room / 4) {
    for (let i = 0; i < 16; i++) {
      const px = x + Math.cos(i * Math.PI / 8) * distance, py = y + Math.sin(i * Math.PI / 8) * distance;
      if (Math.abs(px - riverX(py)) < RIVER_HALF_WIDTH + RIVER_BANK_WIDTH || inStream(px, py, RIVER_BANK_WIDTH)) return false;
    }
  }
  return true;
}
// The way the King walks between two places, over the bridges that make it shortest, as points STEP apart. It ignores trees and
// rocks, which only shift it a little, so it takes far less time than findFoxPath and can be asked before the woods are there.
const WAY_STEP = 60;
function wayOverBridges(from, to) {
  const dry = (a, b) => {
    const parts = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 30);
    for (let i = 1; i < parts; i++) if (inWater(a.x + (b.x - a.x) * i / parts, a.y + (b.y - a.y) * i / parts)) return false;
    return true;
  };
  const ends = allBridges.flatMap(({ left, right, top, bottom }) => right - left > bottom - top
    ? [{ x: left - 20, y: (top + bottom) / 2 }, { x: right + 20, y: (top + bottom) / 2 }]
    : [{ x: (left + right) / 2, y: top - 20 }, { x: (left + right) / 2, y: bottom + 20 }]);
  const open = [{ x: from.x, y: from.y, walked: 0, last: null }, ...ends.map(end => ({ ...end, walked: Infinity, last: null })), { x: to.x, y: to.y, walked: Infinity, last: null }];
  const goal = open.at(-1);
  while (open.length) {
    const next = open.reduce((best, place) => place.walked < best.walked ? place : best);
    if (next === goal || next.walked === Infinity) break;
    open.splice(open.indexOf(next), 1);
    for (const place of open) {
      const walked = next.walked + Math.hypot(place.x - next.x, place.y - next.y);
      if (walked < place.walked && dry(next, place)) Object.assign(place, { walked, last: next });
    }
  }
  const way = [];
  for (let place = goal; place.last; place = place.last) {
    const { x, y } = place.last, parts = Math.ceil(Math.hypot(place.x - x, place.y - y) / WAY_STEP);
    for (let i = parts; i > 0; i--) way.unshift({ x: x + (place.x - x) * i / parts, y: y + (place.y - y) * i / parts });
  }
  return way;
}
// The ways the player walks: from home to each far camp, and from the villages on to the stronghold. New game plus has a camp in each
// corner, so there the player goes from one to the next.
let campWays = [];
function findCampWays() {
  const [, , smaller, larger, fort] = mainCamps;
  const walks = [...mainCamps.slice(1).map(camp => [clearing, camp]), ...(PLUS ? [[mainCamps[1], smaller], [smaller, larger]] : [[smaller, fort]]), [larger, fort]];
  campWays = walks.map(([from, to]) => ({ to, way: wayOverBridges(from, to) }));
}
// A small camp goes on a way to the camp it comes before, or beside one, in the middle of the distance it may have. With no room it
// looks farther from the way, and then nearer and farther from that camp. Returns whether it found a place.
function placeStop(camp) {
  const { before, near, far } = camp.stop, end = mainCamps[before];
  const ways = campWays.filter(({ to }) => to === end || before === 2 && to === mainCamps[3]);
  const places = [[260, 0], [520, 0], [800, 200], [1100, 500]];
  for (const [beside, slack, routeRoom] of [...(OFF_ROUTES ? ROUTE_ROOM.flatMap(room => [...places, [1500, 700]].map(place => [...place, room])) : []), ...places]) {
    let best = null;
    for (const { way } of ways) for (const point of way) for (let i = 0; i <= 8; i++) {
      const x = Math.round(point.x + (i && Math.cos(i * Math.PI / 4) * beside)), y = Math.round(point.y + (i && Math.sin(i * Math.PI / 4) * beside));
      if (ROOMY && beyondHall(x, y) < SECOND_CAMP_AWAY) continue;
      const away = Math.hypot(x - end.x, y - end.y), score = Math.abs(away - (near + far) / 2) + (i && 60);
      if (away < near - slack / 2 || away > far + slack || best && score >= best.score) continue;
      if (settlements.some(other => other.x !== undefined && Math.hypot(other.x - x, other.y - y) < other.radius + camp.radius + 700) ||
        loadedVillage?.packs?.some(pack => Math.hypot(pack.x - x, pack.y - y) < camp.radius + 550) ||
        loadedVillage?.veins?.some(vein => Math.hypot(vein.x - x, vein.y - y) < VEIN_FROM_PACKS)) continue;
      const room = camp.radius + CAMP_EDGE;
      if (x < WORLD.left + room || x > WORLD.right - room || y < WORLD.top + room || y > WORLD.bottom - room || !campFits(x, y, camp.radius) || routeRoom && !keepsRoutesClear(camp, x, y, routeRoom)) continue;
      best = { x, y, score };
    }
    if (best) { camp.x = best.x; camp.y = best.y; return true; }
  }
  return false;
}
// A village saved with these camps keeps them as they were. An older one gets those that still lie ahead, where there is room.
function placeStops() {
  findCampWays();
  for (const camp of settlements.filter(camp => camp.stop && !camp.stop.war)) {
    const before = mainCamps[camp.stop.before], saved = loadedVillage?.stops?.[camp.name];
    if (saved) Object.assign(camp, saved);
    else if (loadedVillage && (loadedVillage.stops || loadedVillage.settlements?.[siteName(before)]?.cleared) || !placeStop(camp)) settlements.splice(settlements.indexOf(camp), 1);
  }
}
// A town is wider than it is high, so it needs dry ground in its own shape instead of a circle.
function townFits(x, y, { half, top, bottom }) {
  if (!campFits(x, y, bottom)) return false;
  const room = RIVER_BANK_WIDTH + 70;
  for (let across = -half; across <= half; across += half / 12) for (let down = top; down <= bottom; down += (bottom - top) / 14) {
    if (Math.abs(x + across - riverX(y + down)) < RIVER_HALF_WIDTH + room || inStream(x + across, y + down, room)) return false;
  }
  return true;
}
const SECOND_CAMP_AWAY = 2400; // no camp but the first lies nearer to a clearing than this
const campEdges = ({ wall, radius }) => wall ?? (radius > 200 ? { half: 180, top: -190, bottom: 120 } : { half: 116, top: -130, bottom: 60 });
// Going to one camp must not lead past another that the player may not have beaten yet, or the squad starts a fight on the way. So in
// new villages the direct ways from home keep `room` clear of the camps of the same step of the game or a later one. The first camp is
// left out, as everyone beats it first.
const OFF_ROUTES = !OLD_PLUS && !OLD_LAYOUT, ROUTE_ROOM = [420, 300];
const stepOf = camp => camp === mainCamps[4] ? 3 : camp === mainCamps[3] || camp.stop?.war || camp.stop?.before === 4 ? 2 : 1;
const homeRoutes = new Map();
function keepsRoutesClear(camp, x, y, room) {
  const at = { ...camp, x, y }, others = settlements.filter(other => other !== camp && other !== mainCamps[0] && other.x !== undefined);
  const clear = (way, { x, y, ...other }) => {
    const { half, top, bottom } = campEdges(other);
    return way.every(point => Math.hypot(Math.max(0, Math.abs(point.x - x) - half), Math.max(0, y + top - point.y, point.y - y - bottom)) >= room);
  };
  if (others.some(other => stepOf(camp) >= stepOf(other) && !clear(homeRoutes.get(other) ?? homeRoutes.set(other, wayOverBridges(clearing, other)).get(other), at))) return false;
  const later = others.filter(other => stepOf(other) >= stepOf(camp));
  if (!later.length) return true;
  const way = wayOverBridges(clearing, at);
  return later.every(other => clear(way, other));
}
// Each camp goes near its spot, a little off it in a new way each game and farther off until it fits. Farther camps are
// larger and harder to fit, so they choose first.
function placeSettlements() {
  if (loadedVillage?.camps?.length === mainCamps.length) {
    mainCamps.forEach((camp, index) => Object.assign(camp, loadedVillage.camps[index]));
    return;
  }
  const camps = settlements.filter(camp => camp.spot), [, one, other] = camps;
  if (PLUS) {
    // One camp in each corner, in a new order every game. The distances keep the camps in their usual order.
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map((corner, i) => ({ corner, turn: chance(i, 0, 57) })).sort((a, b) => a.turn - b.turn);
    camps.forEach((camp, i) => { camp.spot = [[.46, .5], [.63, .6], [.63, .6], [.78, .72]][i].map((share, axis) => share * corners[i].corner[axis]); });
  } else if (ROOMY) camps[0].spot = [.28, .29]; // farther than the first one
  if (!PLUS) [one.spot, other.spot] = chance(0, 0, 50) < .5 ? [[.58, .13], [.42, .84]] : [[.3, .7], [.74, .14]]; // the smaller village is the nearer one
  for (const [number, camp] of [...camps.entries()].reverse()) {
    for (let attempt = 0; attempt < 5000 && camp.x === undefined; attempt++) {
      const wander = .1 + attempt * .0002;
      const [across, down] = farCorner(...camp.spot.map((share, i) => share + (chance(number, attempt, 51 + i) - .5) * wander));
      const x = Math.round(townHall.x + across), y = Math.round(townHall.y + down), room = (camp.innerWall ? camp.wall.half : camp.radius) + CAMP_EDGE, high = camp.innerWall ? camp.wall.bottom + CAMP_EDGE : room;
      if (x < WORLD.left + room || x > WORLD.right - room || y < WORLD.top + high || y > WORLD.bottom - high) continue;
      if (!OLD_LAYOUT && attempt < 2500 && threatAt(x, y) !== camp.level) continue;
      if (!PLUS && attempt < 4000 && camps.some(other => other.x !== undefined &&
        Math.hypot(other.x - x, other.y - y) < (other.wall?.kind === "rampart" ? STRONGHOLD_SPACING : FAR_CAMP_SPACING))) continue;
      if (camp.innerWall ? !townFits(x, y, camp.wall) : !campFits(x, y, camp.radius)) continue;
      if (ROOMY && beyondHall(x, y) < SECOND_CAMP_AWAY) continue;
      // Bridges can make the nearer village the longer walk.
      if (!PLUS && attempt < 4000 && camp === one && wayOverBridges(clearing, { x, y }).length >= wayOverBridges(clearing, other).length) continue;
      if (OFF_ROUTES && attempt < 4500 && !keepsRoutesClear(camp, x, y, ROUTE_ROOM[attempt < 3000 ? 0 : 1])) continue;
      Object.assign(camp, { x, y });
    }
  }
}
// The first rat camp lies outside HOME, a short march from the town hall and on a different side from game to game. With no room it
// stays at its old place south of the town hall. New game plus keeps it there.
const FIRST_CAMP_AWAY = ROOMY ? [1400, 1650] : [1150, 1450], BEAR_CLEAR = 700;
// The side of home that faces the map's corner stays calm: dangers lie on the way the journey goes, or beside it.
const awayFromCorner = (x, y) => ((x - townHall.x) * AWAY.x + (y - townHall.y) * AWAY.y) / Math.SQRT2 > -.2 * beyondHall(x, y);
function placeFirstCamp() {
  if (OLD_PLUS || OLD_LAYOUT || loadedVillage) return;
  const camp = mainCamps[0], { x: oldX, y: oldY } = camp, room = camp.radius + CAMP_EDGE;
  camp.x = undefined;
  for (let attempt = 0; attempt < 3000 && camp.x === undefined; attempt++) {
    const angle = chance(attempt, 0, 140) * Math.PI * 2, away = FIRST_CAMP_AWAY[0] + chance(attempt, 1, 140) * (FIRST_CAMP_AWAY[1] - FIRST_CAMP_AWAY[0]);
    const x = Math.round(townHall.x + Math.cos(angle) * away), y = Math.round(townHall.y + Math.sin(angle) * away);
    if (x < WORLD.left + room || x > WORLD.right - room || y < WORLD.top + room || y > WORLD.bottom - room || !campFits(x, y, camp.radius) || ROOMY && !PLUS && !awayFromCorner(x, y)) continue;
    // The way there leads well past the bear, which a first squad can't beat.
    const way = wayOverBridges(clearing, { x, y });
    if (way.length && way.length * WAY_STEP < FIRST_CAMP_AWAY[1] * 1.25 && (ROOMY || way.every(point => Math.hypot(point.x - bearDen.x, point.y - bearDen.y) > BEAR_CLEAR))) Object.assign(camp, { x, y });
  }
  if (camp.x === undefined) Object.assign(camp, { x: oldX, y: oldY });
}
// Beside a clearing the bear lives past the first rat camp, off the way to it and to the other camps, where only a real squad goes.
const BEAR_AWAY = [1850, 2450];
function placeBear() {
  if (!ROOMY) return;
  if (loadedVillage?.bear) Object.assign(bearDen, loadedVillage.bear);
  const first = wayOverBridges(clearing, mainCamps[0]);
  for (let attempt = 0; attempt < 4000 && bearDen.x === Infinity; attempt++) {
    const angle = chance(attempt, 0, 155) * Math.PI * 2, away = BEAR_AWAY[0] + chance(attempt, 1, 155) * (BEAR_AWAY[1] - BEAR_AWAY[0]);
    const x = Math.round(townHall.x + Math.cos(angle) * away), y = Math.round(townHall.y + Math.sin(angle) * away), room = 400;
    if (x < WORLD.left + room || x > WORLD.right - room || y < WORLD.top + room || y > WORLD.bottom - room || !campFits(x, y, 130, 800)) continue;
    if (first.some(point => Math.hypot(point.x - x, point.y - y) < BEAR_CLEAR) || attempt < 2500 && campWays.some(({ way }) => way.some(point => Math.hypot(point.x - x, point.y - y) < 450))) continue;
    if (wayOverBridges(clearing, { x, y }).length) Object.assign(bearDen, { x, y });
  }
  if (bearDen.x !== Infinity) settleBear();
}
// The war camps lie in open country off the ways to the stronghold, well apart, so that going there is a trip of its own. With no room
// they settle closer.
function placeWarCamps() {
  const fort = mainCamps[4];
  for (const [number, camp] of [...warCamps.entries()]) {
    const saved = loadedVillage?.stops?.[camp.name];
    if (saved) { Object.assign(camp, saved); continue; }
    for (let attempt = 0; attempt < 6000 && camp.x === undefined; attempt++) {
      const x = Math.round(WORLD.left + chance(attempt, number, 130) * WORLD.width), y = Math.round(WORLD.top + chance(attempt, number, 131) * WORLD.height);
      const room = camp.radius + CAMP_EDGE, closer = Math.min(400, attempt / 8), apart = other => Math.hypot(other.x - x, other.y - y);
      if (x < WORLD.left + room || x > WORLD.right - room || y < WORLD.top + room || y > WORLD.bottom - room || threatAt(x, y) < 3) continue;
      if (apart(fort) < 1900 - closer || apart(fort) > 3600 + attempt || !campFits(x, y, camp.radius)) continue;
      if (settlements.some(other => other.x !== undefined && apart(other) < (other.stop?.war ? 2000 : 1500) - closer)) continue;
      if (OFF_ROUTES && attempt < 5000 && !keepsRoutesClear(camp, x, y, ROUTE_ROOM[attempt < 3000 ? 0 : 1])) continue;
      if (wayOverBridges(clearing, { x, y }).length) Object.assign(camp, { x, y });
    }
    if (camp.x !== undefined) continue;
    warCamps.splice(warCamps.indexOf(camp), 1);
    settlements.splice(settlements.indexOf(camp), 1);
  }
}
placeSettlements();
placeFirstCamp();
placeStops();
placeWarCamps();
placeBear();
const COMPASS = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"];
const compassFromHall = ({ x, y }) => COMPASS[Math.round(Math.atan2(y - townHall.y, x - townHall.x) / (Math.PI / 4)) + 8 & 7];
for (const camp of settlements) {
  for (let i = landmarks.length - 1; i >= 0; i--) {
    if (["tree", "rock"].includes(landmarks[i].kind) && (Math.hypot(landmarks[i].x - camp.x, landmarks[i].y - camp.y) < camp.radius ||
      camp.innerWall && Math.abs(landmarks[i].x - camp.x) < camp.wall.half + 110 && landmarks[i].y > camp.y + camp.wall.top - 110 && landmarks[i].y < camp.y + camp.wall.bottom + 110)) landmarks.splice(i, 1);
  }
  if (camp.wall) landmarks.push(...wallPieces(camp));
  if (camp.innerWall) landmarks.push(...wallPieces({ ...camp, wall: camp.innerWall }));
  for (const [kind, x, y] of camp.buildings ?? []) {
    const half = kind === "badger barracks" ? 76 : 60;
    landmarks.push({ kind, x: camp.x + x, y: camp.y + y, size: 1.15, footprint: [[-half, -31], [half, -31], [half, 18], [-half, 18]] });
  }
  if (camp.hall) landmarks.push({ ...camp.hall, x: camp.x, y: camp.y + camp.hall.y });
  for (const [x, y] of camp.tents) landmarks.push({ kind: "tent", x: camp.x + x, y: camp.y + y, size: 1, footprint: [[-30, -22], [30, -22], [30, 4], [-30, 4]] });
}

// Ore veins wait out on the map, the same way from the start of a game, until the King finds them. Wild animals guard
// each one, and beating them all wins its iron. Three veins make up the iron that raids leave short.
const VEIN_IRON = 10, VEIN_RADIUS = 120, VEIN_SPACING = 1500;
const VEINS = [
  { level: 2, guards: ["weasel", "porcupine", "weasel", "weasel"] },
  { level: 3, guards: ["weasel", "bear", "weasel", "weasel", "bear", "weasel"] },
  { level: 3, guards: ["hawk", "bear", "porcupine", "hawk"] },
];
function placeVeins() {
  if (loadedVillage?.veins) return loadedVillage.veins.map(vein => ({ ...vein, radius: VEIN_RADIUS }));
  const veins = [];
  VEINS.forEach(({ level }, number) => {
    for (let attempt = 0; attempt < 1500; attempt++) {
      const x = Math.round(WORLD.left + 300 + chance(attempt, number, 90) * (WORLD.width - 600));
      const y = Math.round(WORLD.top + 300 + chance(attempt, number, 91) * (WORLD.height - 600));
      if (threatAt(x, y) !== level || veins.some(vein => Math.hypot(vein.x - x, vein.y - y) < VEIN_SPACING) || !campFits(x, y, VEIN_RADIUS) ||
        loadedVillage?.packs?.some(pack => Math.hypot(pack.x - x, pack.y - y) < VEIN_FROM_PACKS)) continue;
      veins.push({ x, y, level, claimed: false, found: false, radius: VEIN_RADIUS });
      break;
    }
  });
  return veins;
}
const oreVeins = placeVeins();
for (const vein of oreVeins) {
  for (let i = landmarks.length - 1; i >= 0; i--) {
    if (["tree", "rock"].includes(landmarks[i].kind) && Math.hypot(landmarks[i].x - vein.x, landmarks[i].y - vein.y) < VEIN_RADIUS) landmarks.splice(i, 1);
  }
  vein.rocks = { kind: "ore vein", x: vein.x, y: vein.y, size: 1, footprint: [[-46, -26], [46, -26], [46, 8], [-46, 8]], skin: vein.claimed ? "mined vein" : undefined };
  landmarks.push(vein.rocks);
}

const solidLandmarks = landmarks.filter(item => item.radius > 0 || item.footprint);

// Things are also filed by the map square they stand in, so a question about one spot never has to look through the
// whole map. Keep each index in step with its list: add and remove through these functions.
const SQUARE = 256;
function makeIndex(items, changed = () => {}) {
  const squares = new Map();
  let reach = 0; // how far the largest thing extends from its own position
  const keyAt = (x, y) => Math.floor(y / SQUARE) * 65536 + Math.floor(x / SQUARE);
  const index = {
    add(item) {
      const key = keyAt(item.x, item.y);
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key).push(item);
      const size = item.size || 1;
      reach = Math.max(reach, item.radius || 0, ...(item.footprint || []).map(([x, y]) => Math.hypot(x, y) * size));
      changed(item);
    },
    remove(item) {
      const square = squares.get(keyAt(item.x, item.y));
      square.splice(square.indexOf(item), 1);
      changed(item);
    },
    // Everything positioned inside these bounds, and some things just outside them.
    within(left, top, right, bottom) {
      const found = [];
      for (let row = Math.floor(top / SQUARE); row <= Math.floor(bottom / SQUARE); row++) {
        for (let column = Math.floor(left / SQUARE); column <= Math.floor(right / SQUARE); column++) {
          const square = squares.get(row * 65536 + column);
          if (square) found.push(...square);
        }
      }
      return found;
    },
    around: (x, y, distance) => index.within(x - distance, y - distance, x + distance, y + distance),
    // Whether anything whose body could come within `distance` of this spot passes the test.
    someTouching(x, y, distance, test) {
      const range = reach + distance;
      const right = Math.floor((x + range) / SQUARE), bottom = Math.floor((y + range) / SQUARE);
      for (let row = Math.floor((y - range) / SQUARE); row <= bottom; row++) {
        for (let column = Math.floor((x - range) / SQUARE); column <= right; column++) {
          const square = squares.get(row * 65536 + column);
          if (square?.some(test)) return true;
        }
      }
      return false;
    },
  };
  items.forEach(index.add);
  return index;
}
const knownSteps = new Map(); // which steps between route cells are clear, see stepClear()
const solidIndex = makeIndex(solidLandmarks, forgetSteps);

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
  if (x < WORLD.left + radius || y < WORLD.top + radius || x > WORLD.right - radius || y > WORLD.bottom - radius) return false;

  // Sample around the character's feet so it stops just short of the bank.
  if (Math.abs(x - riverX(y)) < RIVER_HALF_WIDTH + radius * (1 + RIVER_MAX_SLOPE) || inStream(x, y, radius * 1.5)) {
    if (inWater(x, y)) return false;
    for (let index = 0; index < 8; index++) {
      const angle = index * Math.PI / 4;
      if (inWater(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius)) return false;
    }
  }
  return !solidIndex.someTouching(x, y, radius, item => {
    if (!item.footprint) return Math.hypot(item.x - x, item.y - y) < radius + item.radius;
    const scale = item.size || 1;
    return overlapsFootprint((x - item.x) / scale, (y - item.y) / scale, radius / scale, item.footprint);
  });
}

function moveAnimal(animal, dx, dy) {
  // A long step, as when the game runs slowly, is taken in parts so that it can't pass through a wall.
  const parts = Math.ceil(Math.hypot(dx, dy) / 6);
  if (parts > 1) {
    for (let i = 0; i < parts; i++) moveAnimal(animal, dx / parts, dy / parts);
    return;
  }
  if (canStand(animal.x + dx, animal.y + dy, animal.radius)) {
    animal.x += dx; animal.y += dy;
    return;
  }
  // Otherwise handle each axis separately, to slide along the obstacle.
  if (canStand(animal.x + dx, animal.y, animal.radius)) animal.x += dx;
  if (canStand(animal.x, animal.y + dy, animal.radius)) animal.y += dy;
}

function chooseKing(kind) {
  king.kind = kind;
  ruler = rulers[kind];
  king.hp = king.maxHp = ruler.health;
  kingPicker.close();
  for (const fox of workers) if (fox.assignment === "idle") fox.parking = campfireSpot(fox);
  refreshOpeningGuide();
  needsDraw = true;
  saveVillage();
}

function drawPortrait(icon, kind, assignment) {
  const density = Math.min(window.devicePixelRatio || 1, 3);
  const size = Number(icon.dataset.size) || 80, scale = density * size / 80;
  icon.width = icon.height = Math.round(size * density);
  const paint = icon.getContext("2d");
  // A King stands a little smaller, so that his antlers or banner fit.
  const royal = assignment === "king" || kind in rulers;
  paint.translate(icon.width * (kind === "wolf" ? .58 : .48), icon.height * (royal ? .9 : .87));
  paint.scale(scale * (royal ? .8 : 1), scale * (royal ? .8 : 1));
  const team = NEW_FIGHTS && Fights.COLORS[assignment];
  if (assignment === "cavalry") { paint.scale(.8, .8); Fights.drawRider(paint, { kind, assignment, facing: 1, step: 0, attackUntil: 0, team }); return; }
  drawAnimal(paint, { kind, assignment, facing: 1, step: 0, ...(team && { team }) });
}

function setHelp(open) {
  if (open) { clearInput(); closeVillageDialog(); }
  if (!open && help.contains(document.activeElement)) helpToggle.focus();
  help.hidden = !open;
  helpToggle.setAttribute("aria-expanded", String(open));
  if (open) closeBuild();
}

function updateResourceHud() {
  for (const [name, amount] of Object.entries(resources)) {
    const element = document.getElementById(name);
    // Iron joins the bar with the first piece found, and stays.
    if (name === "iron" && amount) element.parentElement.hidden = false;
    element.textContent = name === "capacity" ? "/" + amount : amount < 1000 ? amount : (Math.floor(amount / 100) / 10) + "k";
  }
  if (villageDialog.open && !selectedFox) refreshHomes();
  refreshOpeningGuide();
  refreshBuildCosts();
}

function refreshBuildCosts() {
  for (const part of document.querySelectorAll("[data-cost-resource]")) {
    const insufficient = resources[part.dataset.costResource] < Number(part.dataset.costAmount);
    part.classList.toggle("insufficient", insufficient);
  }
}

// Icon-and-number prices. Amounts the village can't afford turn red in refreshBuildCosts.
function showCost(holder, cost) {
  const label = costLabel(cost);
  if (holder.dataset.cost === label) return;
  holder.dataset.cost = label;
  holder.replaceChildren(...Object.entries(cost).map(([resource, amount]) => {
    const part = document.createElement("span"); part.className = "cost-part";
    part.dataset.costResource = resource; part.dataset.costAmount = String(amount);
    const icon = document.createElement("span"); icon.className = `icon ${resource}`; icon.setAttribute("aria-hidden", "true");
    part.append(icon, String(amount));
    return part;
  }));
  refreshBuildCosts();
}
function costLabel(cost) {
  return Object.entries(cost).map(([name, amount]) => amount + " " + name).join(" · ");
}

function closeBuild(restoreFocus = false) {
  buildMenu.hidden = true;
  placementPanel.hidden = true;
  buildToggle.setAttribute("aria-expanded", "false");
  delete canvas.parentElement.dataset.placing;
  delete canvas.parentElement.dataset.buildMenu;
  placement = null;
  picking = false;
  refreshGoalPath();
  resize();
  needsDraw = true;
  if (restoreFocus) buildToggle.focus();
}

function toggleBuild() {
  if (!buildMenu.hidden || placement || picking) {
    closeBuild(true);
    return;
  }
  clearInput();
  closeVillageDialog();
  setHelp(false);
  buildMenu.hidden = false;
  moveButton.hidden = !constructionSites.length;
  const card = buildingOptions.querySelector('[data-building="Cottage"]'), choice = card.querySelector(".build-card");
  showCost(card.querySelector(".cost"), cottage.cost);
  choice.setAttribute("aria-label", choice.getAttribute("aria-label").replace(/Cost: .*/, "Cost: " + costLabel(cottage.cost)));
  canvas.parentElement.dataset.buildMenu = "";
  buildToggle.setAttribute("aria-expanded", "true");
  refreshGoalPath();
  const first = buildingOptions.querySelector(".goal-next .build-card") ?? buildingOptions.querySelector(".build-card");
  first.focus();
  first.scrollIntoView({ block: "nearest" });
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

// Points spread over a building's artwork, roof included, measured from its position and at the size it is drawn.
function artworkPoints(item) {
  const art = getScenerySprite(item);
  if (!art.points) {
    art.points = [];
    for (let y = 0; y < art.artHeight; y += 4) for (let x = 0; x < art.artWidth; x += 4) {
      if (art.opacity[y * art.artWidth + x] > 160) art.points.push([x - art.originX, y - art.originY]);
    }
  }
  const size = item.size || 1;
  return art.points.map(([x, y]) => [x * size, y * size]);
}
// The strip of grass kept free around the campfire clearing and the town hall.
const CENTER_GAP = 10;
// The small fires of outposts and beaten camps need less room, but no roof may touch them either.
const SMALL_FIRE_GAP = 8;
// How far buildings stay from the edge of a camp that isn't beaten yet, so that none traps its defenders or blocks the way in.
const CAMP_GAP = 100;
function crowdsClearing(item, fire) {
  const gap = fire.rx < clearing.rx ? SMALL_FIRE_GAP : CENTER_GAP;
  return artworkPoints(item).some(([x, y]) =>
    ((item.x + x - fire.x) / (fire.rx + gap)) ** 2 + ((item.y + y - fire.y) / (fire.ry + gap)) ** 2 <= 1);
}
// Squares of 4 pixels within the gap of the town hall's artwork, worked out once.
let hallSurroundings = null;
const gridKey = (x, y) => Math.round(x / 4) * 10000 + Math.round(y / 4);
function crowdsTownHall(item, hall) {
  if (!hallSurroundings) {
    hallSurroundings = new Set();
    for (const [x, y] of artworkPoints({ kind: "hall", size: HALL_SCALE })) {
      for (let dy = -CENTER_GAP; dy <= CENTER_GAP; dy += 4) for (let dx = -CENTER_GAP; dx <= CENTER_GAP; dx += 4) {
        if (Math.hypot(dx, dy) <= CENTER_GAP) hallSurroundings.add(gridKey(x + dx, y + dy));
      }
    }
  }
  return artworkPoints(item).some(([x, y]) => hallSurroundings.has(gridKey(item.x + x - hall.x, item.y + y - hall.y)));
}

function placementProblem(item) {
  const bounds = footprintBounds(item, item.footprint);
  for (const { kind, x, y, fire, door } of bases) {
    if (Math.hypot(item.x - x, item.y - y) > 700) continue;
    if (crowdsClearing(item, fire)) return "Leave space around the campfire clearing.";
    if (kind === "hall" && crowdsTownHall(item, { x, y })) return "Leave space around the town hall.";
    if (circleOverlaps(bounds, { x: door[0], y: door[1] + 12 }, 30)) return `Keep the ${BASES[kind].label} entrance clear.`;
  }
  if (restFires().some(({ fire }) => crowdsClearing(item, fire))) return "Leave space around the campfire clearing.";
  const enemyCamp = settlements.find(camp => !camp.cleared && Math.hypot(item.x - camp.x, item.y - camp.y) < camp.radius + CAMP_GAP);
  if (enemyCamp) return `Too close to the ${enemyCamp.name}.`;
  for (const camp of settlements) {
    if (!camp.base || !camp.cleared || baseAt(camp) || Math.hypot(item.x - camp.x, item.y - camp.y) > 700) continue;
    const plan = planBase(camp);
    const crowds = camp.base === "hall" ? crowdsTownHall(item, plan) : boundsOverlap(bounds, footprintBounds({ ...plan, size: BASES[camp.base].size }, BASES[camp.base].footprint));
    if (crowdsClearing(item, plan.fire) || crowds) return `This spot is kept for ${BASES[camp.base].article} ${BASES[camp.base].label}.`;
  }
  if (item.moving && Math.hypot(item.x - item.moving.x, item.y - item.moving.y) < 12) return "Choose a new place.";
  if (item.kind === "tower" && !item.moving && towers().length >= TOWER_MOST) return `You can have ${TOWER_MOST} towers.`;
  if (item.kind === "dock") {
    if (!item.moving && constructionSites.some(site => site.kind === "dock")) return "You already have a Dock.";
    if (!item.side) return "Place it on the bank of a river.";
    const stream = dockStream(item);
    if (stream ? streamBridges.some(bridge => bridge.stream === stream && Math.abs(item.x - bridge.x) < BRIDGE.halfHeight + 70) : nearBridge(item.y, 70)) return "Leave the bridge clear.";
  }
  if (bounds.left < WORLD.left || bounds.top < WORLD.top || bounds.right > WORLD.right || bounds.bottom > WORLD.bottom) {
    return "Keep the whole building inside the map.";
  }
  if (allBridges.some(({ left, right, top, bottom }) => boundsOverlap(bounds, { left, right, top: top - 3, bottom: bottom + 11 }))) return "Leave the bridge clear.";
  // Sample the full depth of the footprint. A two-pixel margin covers bends between rows.
  for (let row = bounds.top; ; row = Math.min(row + 4, bounds.bottom)) {
    const reach = RIVER_HALF_WIDTH + 2;
    if (bounds.left <= riverX(row) + reach && bounds.right >= riverX(row) - reach) return "Build on dry land.";
    if (row === bounds.bottom) break;
  }
  for (let column = bounds.left; ; column = Math.min(column + 8, bounds.right)) {
    if (streams.some(stream => stream.has(column) && bounds.top <= stream.y(column) + stream.reach(column, 4) &&
        bounds.bottom >= stream.y(column) - stream.reach(column, 4))) return "Build on dry land.";
    if (column === bounds.right) break;
  }
  const besides = 160; // farther than any building reaches from its own position
  for (const obstacle of solidIndex.within(bounds.left - besides, bounds.top - besides, bounds.right + besides, bounds.bottom + besides)) {
    if (item.moving && obstacle.kind === item.kind && obstacle.x === item.moving.x && obstacle.y === item.moving.y) continue;
    const footprint = obstacle.footprint || (obstacle.kind === "cottage" ? cottageFootprint : null);
    const overlaps = footprint
      ? boundsOverlap(bounds, footprintBounds(obstacle, footprint))
      : circleOverlaps(bounds, obstacle, obstacle.kind === "fountain" ? 34 : obstacle.radius);
    if (overlaps) return "Leave space around scenery and buildings.";
  }
  if (Object.entries(item.cost).some(([name, amount]) => resources[name] < amount)) return "You need more supplies.";
  return "";
}

// How good a spot is for a lumber camp: many trees close by, and none of the other places that take wood.
const LUMBER_REACH = 240, LUMBER_TREES = 6, LUMBER_APART = 600;
function lumberSpot(item) {
  const trees = solidIndex.around(item.x, item.y, LUMBER_REACH).filter(({ kind, x, y }) => kind === "tree" && Math.hypot(x - item.x, y - item.y) <= LUMBER_REACH).length;
  const near = nearestOf(dropOffSites("wood"), item);
  if (Math.hypot(near.x - item.x, near.y - item.y) < LUMBER_APART) {
    return { text: `Close to ${near.kind === "mill" ? "another lumber camp" : `the ${BASES[near.kind]?.label ?? "town hall"}`}. Try farther away.`, weak: true };
  }
  const count = `${trees} ${trees === 1 ? "tree" : "trees"} close by.`;
  return trees < LUMBER_TREES ? { text: `Only ${count}`, weak: true } : { text: `${count} Good spot.`, weak: false };
}
function refreshPlacement() {
  if (!placement) return;
  const problem = placementProblem(placement);
  const { text, weak } = problem || placement.kind !== "mill" ? { text: problem || "Good spot.", weak: false } : lumberSpot(placement);
  const message = text;
  placementStatus.classList.toggle("weak", weak);
  if (placementStatus.textContent !== message) {
    placementStatus.textContent = message;
    placeButton.disabled = Boolean(problem);
    needsDraw = true;
  }
}

function startPlacement(building) {
  if (flight.airborne) { closeBuild(); refuse("Land first"); return; }
  if (boat.aboard) { closeBuild(); refuse("Step off the boat first"); return; }
  if (building.kind === "dock" && constructionSites.some(site => site.kind === "dock")) {
    closeBuild(); showNotice("You already have a Dock."); return;
  }
  boat.walk = null;
  placement = { ...building, x: king.x, y: king.y };
  placeBesideKing();
  showPlacementPanel(building.name, building.cost);
  refreshPlacement();
}
function showPlacementPanel(title, cost) {
  buildMenu.hidden = true;
  delete canvas.parentElement.dataset.buildMenu;
  placementPanel.hidden = false;
  placementPanel.classList.toggle("picking", picking);
  placeButton.hidden = picking;
  buildToggle.setAttribute("aria-expanded", "false");
  canvas.parentElement.dataset.placing = "";
  resize();
  document.querySelector("#placement-title").textContent = title;
  showCost(document.querySelector("#placement-cost"), cost);
  placementPanel.focus();
  needsDraw = true;
}

// Moving a building: the King taps one, then places it like a new one. It costs nothing, and a villager puts it up again.
// Until then it counts as unfinished, like a broken one, but a cottage keeps its room and a villager their workplace.
let picking = false; // the next tap chooses the building to move
let firstFarmMoved = false; // the farm that every village starts with is part of the land
const moveButton = document.querySelector("#move-building");
moveButton.addEventListener("click", () => {
  if (flight.airborne) { closeBuild(); refuse("Land first"); return; }
  if (boat.aboard) { closeBuild(); refuse("Step off the boat first"); return; }
  boat.walk = null;
  picking = true;
  showPlacementPanel("Move a building", {});
  setPickingStatus("Tap the building to move. It's free.");
});
function setPickingStatus(text) {
  placementStatus.classList.remove("weak");
  placementStatus.textContent = text;
}
const movableBuildings = () => [...landmarks.filter(site => site.kind === "garden"), ...constructionSites];
const isMovable = item => movableBuildings().includes(item.source ?? item);
function pickToMove(x, y) {
  // A roof can reach over the building behind it, so the one whose foot was tapped comes first.
  const touches = (site, roof) => {
    const { left, right, top, bottom } = footprintBounds(site, site.footprint);
    return x > left - 10 && x < right + 10 && y > top - roof && y < bottom + 12;
  };
  const near = movableBuildings().sort((a, b) => b.y - a.y);
  const site = near.find(site => touches(site, 0)) ?? near.find(site => touches(site, site.kind === "garden" ? 5 : 65));
  if (!site) { setPickingStatus("Tap one of your buildings."); return; }
  if (site.broken) { setPickingStatus("Repair it first."); return; }
  if (raid.party) { setPickingStatus("Beat the raiders first."); return; }
  if (site.trainingQueue?.length) { setPickingStatus("Wait until training is done."); return; }
  const building = buildings.find(({ kind }) => kind === site.kind);
  picking = false;
  placement = { ...building, cost: {}, footprint: site.footprint, side: site.side, facing: site.facing, moving: site, follow: "ground" };
  setPlacement(site.x, site.y);
  showPlacementPanel("Move " + building.name.toLowerCase(), {});
  refreshPlacement();
}
function moveBuilding(site, spot) {
  const landmark = solidLandmarks.find(item => item.kind === site.kind && item.x === site.x && item.y === site.y);
  const drawn = scenery.find(item => item.kind === site.kind && item.x === site.x && item.y === site.y);
  const docked = site.kind === "dock" && boat.dock === site && atMooring();
  for (const fox of workers) {
    if (fox.pendingOrder?.target === site) fox.pendingOrder = null;
    if (fox.task?.target === site) releaseTask(fox);
  }
  solidIndex.remove(landmark); sceneryIndex.remove(drawn);
  let moved = site;
  if (constructionSites.includes(site)) {
    Object.assign(landmark, spot);
    Object.assign(site, spot, getScenerySprite(spot), { moved: site.moved || site.progress === 1, progress: 0, claimed: null, blockedVersion: null });
    solidIndex.add(landmark); sceneryIndex.add(site);
  } else {
    dropFirstFarm(landmark, drawn);
    moved = Object.assign(addConstructionSite(spot, "Farm", site.production), { moved: true });
    for (const fox of workers) if (fox.workplace === site) fox.workplace = moved;
  }
  if (docked) { Object.assign(boat, mooring(), { angle: spot.facing ? 0 : Math.PI / 2 }); boat.rafts.length = 0; }
  // Whoever was bringing supplies here takes them elsewhere.
  for (const fox of workers) if (fox.load && fox.task?.type === "deliver") startDelivery(fox, fox.load.resource, fox.load.amount);
}
function dropFirstFarm(landmark, drawn) {
  firstFarmMoved = true;
  landmarks.splice(landmarks.indexOf(landmark), 1);
  solidLandmarks.splice(solidLandmarks.indexOf(landmark), 1);
  scenery.splice(scenery.indexOf(drawn), 1);
}
function finishMove(site) {
  Object.assign(site, { moved: false, progress: 1 });
  const { left, right, bottom } = footprintBounds(site, site.footprint);
  raiseDust(site.x, bottom - 4, (right - left) / 2 + 8);
  for (const fox of workers) if (fox.workplace === site) fox.retryAt = 0;
  showNews(site.x, site.y - 60, site.name + " moved");
  updateResourceHud();
}

function placeBesideKing() {
  const left = Math.min(...placement.footprint.map(([x]) => x)) * placement.size;
  setPlacement(king.x + king.radius + 10 - left, king.y);
}

// `spot` is where the preview was moved to. A Dock near a river or stream then slides to the closest bank and faces the water.
function setPlacement(x, y) {
  placement.spot = { x, y };
  placement.x = x;
  placement.y = y;
  if (placement.kind !== "dock") return;
  const bank = [riverBank(x, y), ...streams.map(stream => streamBank(stream, x, y))].filter(Boolean)
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  const near = Math.hypot(bank.x - x, bank.y - y) < 240;
  Object.assign(placement, near ? bank : { side: 0, facing: undefined });
}
const BANK_GAP = 6; // between the hut and the water
function riverBank(x, y) {
  const side = x < riverX(y) ? -1 : 1, footprint = dockFootprintFor(side);
  const { top, bottom } = footprintBounds({ x, y, size: BUILDING_SCALE }, footprint);
  let bank = -Infinity;
  for (let row = top; row <= bottom; row += 4) bank = Math.max(bank, side * riverX(row));
  return { x: side * (bank + RIVER_HALF_WIDTH + BANK_GAP - dockFootprint[0][0] * BUILDING_SCALE), y, side, facing: undefined, footprint };
}
function streamBank(stream, x, y) {
  const facing = y < stream.y(x) ? "down" : "up", down = facing === "down", footprint = dockFootprintFor(1, facing);
  const { left, right, top, bottom } = footprintBounds({ x, y: 0, size: BUILDING_SCALE }, footprint);
  if (!stream.has(left) || !stream.has(right)) return null;
  let bank = down ? Infinity : -Infinity;
  for (let column = left; column <= right; column += 4) {
    bank = down ? Math.min(bank, stream.y(column) - stream.reach(column, BANK_GAP)) : Math.max(bank, stream.y(column) + stream.reach(column, BANK_GAP));
  }
  return { x, y: bank - (down ? bottom : top), side: 1, facing, footprint };
}

function placeUnderCursor() {
  if (cursor.inside) centerPlacement(...worldPoint(cursor));
}

// Center the footprint, not the roof, on a point.
function centerPlacement(x, y) {
  const bounds = footprintBounds({ x: 0, y: 0, size: placement.size }, placement.footprint);
  movePlacement(x - (bounds.left + bounds.right) / 2, y - (bounds.top + bounds.bottom) / 2);
}

function movePlacement(x, y) {
  // Walking or rotating a phone could otherwise leave the preview off screen.
  setPlacement(clamp(x, camera.x, camera.x + camera.width), clamp(y, camera.y, camera.y + camera.height));
  refreshPlacement();
  needsDraw = true;
}

// Whether a finger at this point is on the building being placed, with some room around it.
function touchesPreview(x, y) {
  const { left, right, top, bottom } = footprintBounds(placement, placement.footprint), room = 14 * camera.width / canvas.clientWidth;
  return x > left - room && x < right + room && y > top - 60 * placement.size - room && y < bottom + room;
}

// A building that was put somewhere by touch stays there while the King walks. Once it is out of view, he carries it again.
function keepPlacementOnGround() {
  const { x, y } = placement.spot;
  if (x < camera.x - 1 || x > camera.x + camera.width + 1 || y < camera.y - 1 || y > camera.y + camera.height + 1) {
    placement.follow = "king";
    placeBesideKing();
  }
  refreshPlacement();
  needsDraw = true;
}

function confirmPlacement() {
  if (!placement) return;
  if (placementProblem(placement)) {
    refreshPlacement();
    return;
  }
  const { name, kind, x, y, footprint, cost, size, side, facing, moving } = placement, spot = { kind, x, y, footprint, size, side, facing };
  if (moving) moveBuilding(moving, spot);
  else addConstructionSite(spot, name, placement.production);
  terrainVersion++;
  stepAside();
  for (const [resource, amount] of Object.entries(cost)) resources[resource] -= amount;
  updateResourceHud();
  document.querySelector("#build-announcement").textContent = name + (moving ? " is being moved." : " queued for construction.");
  closeBuild(true);
}

function addConstructionSite(landmark, name, production) {
  const site = { ...landmark, ...getScenerySprite(landmark), name, production, progress: 0 };
  solidLandmarks.push(landmark);
  solidIndex.add(landmark);
  scenery.push(site);
  sceneryIndex.add(site);
  constructionSites.push(site);
  return site;
}

// Nothing that moves has to be out of the way before the King builds. Whoever stands inside a new building hops to the nearest
// clear ground, and loose supplies are laid beside it.
function clearSpot({ x, y, radius }, fits = () => true) {
  for (let distance = 10; distance <= 240; distance += 10) {
    for (let turn = 0; turn < 16; turn++) {
      const spot = [x + Math.cos(turn * Math.PI / 8) * distance, y + Math.sin(turn * Math.PI / 8) * distance];
      if (canStand(...spot, radius) && fits(spot)) return spot;
    }
  }
  return null;
}
function hopTo(unit, [x, y]) {
  leapFrom(unit, unit.x, unit.y);
  if (unit === king) { viewOffset.x += king.x - x; viewOffset.y += king.y - y; } // the view follows gently, without a jump
  unit.x = x; unit.y = y;
  unit.combatPath = null;
}
// An enemy inside a building, or shut in beside one, could never be reached, and its camp never beaten.
function freeEnemies() {
  const shutIn = ({ x, y }, radius) => constructionSites.some(site => Math.hypot(site.x - x, site.y - y) < 250) &&
    (!canStand(x, y, radius) || walledIn([x, y], radius));
  const clearGround = (from, radius) => clearSpot({ x: from.x, y: from.y, radius }, spot => !walledIn(spot, radius));
  for (const site of enemySites) {
    const { radius } = ENEMY_KINDS[site.kind];
    if (!site.home || site.perch || !shutIn(site.home, radius)) continue;
    const spot = clearGround(site.home, radius);
    if (!spot) continue;
    site.home = { x: spot[0], y: spot[1] };
    if (site.enemy) site.enemy.home = site.home;
  }
  for (const enemy of combat.enemies) {
    if (enemy.inside || enemy.perched || enemy.lift || !shutIn(enemy, enemy.radius)) continue;
    const spot = clearGround(enemy, enemy.radius);
    if (spot) hopTo(enemy, spot);
  }
}
function stepAside() {
  freeEnemies();
  if (!flight.airborne && !boat.aboard && !canStand(king.x, king.y, king.radius)) {
    const land = landNumber(king.x, king.y);
    const spot = clearSpot(king, spot => landNumber(...spot) === land && !walledIn(spot, king.radius));
    if (spot) hopTo(king, spot);
  }
  for (const fox of workers) {
    if (!canStand(...fox.parking, fox.radius)) fox.parking = campfireSpot(fox);
    if (fox.raft || canStand(fox.x, fox.y, fox.radius)) continue;
    const spot = clearSpot(fox, spot => findFoxPath({ x: spot[0], y: spot[1], radius: fox.radius }, [king.x, king.y])) ??
      clearSpot(fox, spot => !walledIn(spot, fox.radius));
    if (spot) hopTo(fox, spot);
  }
  for (const pile of supplyPiles) {
    if (canStand(pile.x, pile.y, 11)) continue;
    const spot = clearSpot({ ...pile, radius: 11 }, spot => !walledIn(spot, 11));
    if (!spot) continue;
    [pile.x, pile.y] = spot;
    // Those already on their way walk to the new place.
    for (const { task } of workers) if (task?.type === "pickup" && task.target === pile) task.goal = spot;
  }
}

function completeConstruction(site, builder) {
  if (site.broken) { finishRepair(site); return; }
  if (site.moved) { finishMove(site); return; }
  site.progress = 1;
  const { left, right, bottom } = footprintBounds(site, site.footprint);
  raiseDust(site.x, bottom - 4, (right - left) / 2 + 8);
  const milestone = site.kind === "garden" ? "farm" : site.kind;
  if (milestone in openingProgress) markOpeningProgress(milestone);
  if (!["garden", "dock"].includes(site.kind)) showNews(site.x, site.y - 60, site.name + " built", site.name + " constructed");
  if (site.kind === "cottage") resources.capacity += COTTAGE_ROOM;
  if (site.kind === "dock") {
    boat.dock = site;
    Object.assign(boat, mooring(), site.facing && { angle: 0 });
    showPopup("Your boat is ready!", "Walk up to it and tap Board boat to travel the rivers.", "home");
  }
  if (site.kind === "mill") {
    // Whoever is still walking to a tree looks again, as there may be better ones beside the new camp.
    for (const fox of workers) {
      if (fox.assignment === "wood" && fox.task?.type === "extract" && fox.task.readyAt === null && !fox.task.target.queued) releaseTask(fox);
    }
  }
  if (site.kind === "quarry") {
    for (const fox of workers) {
      if (fox.assignment === "stone" && fox.task?.type === "extract" && !fox.task.target.queued) releaseTask(fox);
      if (fox.assignment === "stone") fox.retryAt = 0;
    }
  }
  const assignment = site.production?.resource ?? (site.kind === "mill" ? "wood" : null);
  if (assignment && isFree(builder)) staffNewBuilding(site, builder, assignment);
  else if (site.kind === "garden" && !canTakeJob("food")) showNotice("Farm built. It needs a villager.");
  updateResourceHud();
  document.querySelector("#build-announcement").textContent = site.name + " construction complete.";
}

function staffNewBuilding(site, builder, assignment) {
  const started = site.kind === "mill"
    ? assignRecurringTask(builder, assignment) : sendWorker(builder, "work", site);
  if (started) {
    assignWorker(builder, assignment, true);
    builder.resumeJob = false; // whoever starts at what they built stays there, as if the player had sent them
    if (site.kind !== "mill") builder.workplace = site;
    showNotice(`${site.name} built.`);
  } else {
    const reason = site.kind === "mill" ? "No trees nearby." : "The way is blocked.";
    builder.idleReason = reason;
    showNotice(`${site.name} built. ${reason}`);
  }
}

// The view normally centers on the King. When he hops aside, it catches up gently.
const viewOffset = { x: 0, y: 0 };
// Near a walled camp the view draws back and leans toward its hall, so the player sees what they are about to attack.
// `amount` goes from 0, the usual view, to 1.
const raidView = { amount: 0, x: 0, y: 0, camp: null, released: false }; // `released` once the player pinches there
const RAID_VIEW_FROM = 620;
// On a phone, zoomed out until the wall fits, but no farther than this.
const RAID_VIEW_ZOOM = [.6, .8];
function updateRaidView(dt) {
  const edge = ({ x, y, wall }) => Math.hypot(Math.max(0, Math.abs(king.x - x) - wall.half), Math.max(0, y + wall.top - king.y, king.y - y - wall.bottom));
  const camp = settlements.find(camp => camp.wall && !camp.cleared && edge(camp) < RAID_VIEW_FROM);
  const wanted = camp && !flight.airborne && !placement ? smoothStep(clamp((RAID_VIEW_FROM - edge(camp)) / 180, 0, 1)) : 0;
  if (!wanted && !raidView.amount) return;
  if (camp) raidView.camp = camp;
  const blend = 1 - Math.exp(-dt * 3);
  raidView.amount += (wanted - raidView.amount) * blend;
  if (!wanted && raidView.amount < .002) raidView.amount = 0;
  // Lean straight toward the hall, but never so far that the King nears the buttons.
  const { x, y, hall } = raidView.camp, dx = x - king.x, dy = y + hall.y - 130 - king.y, far = Math.hypot(dx, dy) || 1;
  const lean = Math.min(1, far / 150) * wanted;
  raidView.x += (dx / far * camera.width * .2 * lean - raidView.x) * blend;
  raidView.y += (dy / far * camera.height * .2 * lean - raidView.y) * blend;
  if (!raidView.amount) { raidView.x = raidView.y = 0; raidView.released = false; }
  needsDraw = true;
}
// How close the player has set the view by pinching. 1 is the usual view. Like the goal pointer, it belongs to the player.
const ZOOM_KEY = "root-and-crown-zoom", ZOOM_LIMITS = [.65, 1.6];
let playerZoom = 1;
try { playerZoom = clamp(Number(localStorage.getItem(ZOOM_KEY)) || 1, ...ZOOM_LIMITS); } catch { /* storage is blocked: the usual view */ }
// Scouting. Near a camp the player can have the squad wait while the view draws back over the whole camp. It lasts until the King walks,
// a fight starts or the button is tapped again. `amount` goes from 0, the usual view, to 1. Afterward the squad still leaves the camp
// `held` alone, until the King has come `SCOUT_ADVANCE` closer to it than he stood.
const scout = { camp: null, near: null, held: null, from: 0, amount: 0, shown: null }; // `near` is the camp that the button would show
// The view also draws back over a camp while the squad fights it. Then the King may walk, and he always stays in the picture.
// `withKing` goes from 0, the camp alone, to 1. A pinch hands the view back to the player until that fight is over.
const campFight = { camp: null, seenAt: -Infinity, withKing: 0, released: false };
const CAMP_FIGHT_RANGE = 500, CAMP_FIGHT_KEPT = 60, CAMP_FIGHT_LINGERS = 1.5;
const SCOUT_RANGE = 700, SCOUT_ADVANCE = 40, SCOUT_ZOOM = .3, SCOUT_MARGIN = 45;
const scoutButton = document.querySelector("#scout-action");
function campToScout() {
  if (!NEW_FIGHTS || !ruler || inFight() || flight.airborne || boat.aboard || placement || fallingBack || combat.order === "defend") return null;
  const near = settlements.filter(camp => !camp.cleared && kingToCamp(camp) < SCOUT_RANGE);
  return near.sort((a, b) => kingToCamp(a) - kingToCamp(b))[0] ?? null;
}
function startScouting() {
  const camp = campToScout();
  if (!camp) return;
  clearInput();
  Object.assign(scout, { camp, held: camp, from: kingToCamp(camp) });
  combat.skirmish = null;
  if (combat.order === "fight") setSquadOrder("follow");
  // The King turns to the camp, so that the squad lines up behind him, out of its sight.
  const apart = Math.hypot(camp.x - king.x, camp.y - king.y) || 1;
  kingHeading = { x: (camp.x - king.x) / apart, y: (camp.y - king.y) / apart };
  explored.reveal(camp.x, camp.y, Math.max(900, campEdges(camp).half + 300));
  needsDraw = true;
}
function stopScouting() { scout.camp = null; needsDraw = true; }
function updateScouting(dt) {
  if (scout.held) {
    const attacked = combat.enemies.some(enemy => enemy.hp > 0 && enemy.target && Math.hypot(enemy.x - king.x, enemy.y - king.y) < CAMP_LEASH);
    if (scout.camp && (attacked || scout.camp.cleared || flight.airborne || boat.aboard || placement)) stopScouting();
    const away = kingToCamp(scout.held);
    if (!scout.camp && (attacked || scout.held.cleared || combat.order === "fight" || away < scout.from - SCOUT_ADVANCE || away > SCOUT_RANGE)) scout.held = null;
  }
  updateCampFight();
  const watched = scout.camp ?? (campFight.released ? null : campFight.camp);
  if (watched && !scout.amount) { scout.shown = watched; campFight.withKing = scout.camp ? 0 : 1; }
  // From one camp to another, the view first goes back to the King.
  const wanted = watched && watched === scout.shown ? 1 : 0, kingShown = scout.camp ? 0 : 1;
  if (scout.amount && campFight.withKing !== kingShown) {
    campFight.withKing += (kingShown - campFight.withKing) * (1 - Math.exp(-dt * 4));
    if (Math.abs(kingShown - campFight.withKing) < .002) campFight.withKing = kingShown;
    needsDraw = true;
  }
  if (scout.amount !== wanted) {
    scout.amount += (wanted - scout.amount) * (1 - Math.exp(-dt * (scout.camp ? 5 : 3)));
    if (Math.abs(wanted - scout.amount) < .002) scout.amount = wanted;
    needsDraw = true;
  }
  scout.near = campToScout();
  scoutButton.hidden = !scout.camp && !scout.near || !help.hidden || !buildMenu.hidden || villageDialog.open || !upgradeTray.hidden;
  if (scoutButton.getAttribute("aria-pressed") !== String(Boolean(scout.camp))) {
    scoutButton.setAttribute("aria-pressed", String(Boolean(scout.camp)));
    scoutButton.querySelector("span").textContent = scout.camp ? "Done" : "Scout";
  }
}
// When the King is suddenly somewhere else, the view doesn't travel across the map after him.
function dropCampView() { campFight.camp = scout.camp = null; scout.amount = 0; campFight.released = false; }
// The camp that the squad is fighting, from the moment it charges until shortly after the last blow.
function updateCampFight() {
  const fits = camp => camp && !camp.cleared && kingToCamp(camp) < CAMP_FIGHT_RANGE + (camp === campFight.camp ? CAMP_FIGHT_KEPT : 0);
  const leaves = scout.camp || march || fallingBack || combat.order === "retreat" || flight.airborne || boat.aboard || placement;
  const foe = leaves ? null : [combat.skirmish, ...combat.enemies].find(enemy => enemy && enemy.hp > 0 && !enemy.site.raid &&
    (enemy === combat.skirmish || enemy.target) && fits(enemy.site.settlement));
  if (foe) {
    if (campFight.camp !== foe.site.settlement) campFight.released = false;
    campFight.camp = foe.site.settlement;
    campFight.seenAt = villageTime;
  } else if (campFight.camp && (leaves || kingToCamp(campFight.camp) > CAMP_FIGHT_RANGE + CAMP_FIGHT_KEPT || villageTime - campFight.seenAt > CAMP_FIGHT_LINGERS)) {
    campFight.camp = null;
    campFight.released = false;
  }
}
scoutButton.addEventListener("click", () => scout.camp ? stopScouting() : startScouting());
// Fits the whole camp, and in a fight the King too, between the counts at the top and the buttons at the bottom.
function lookOverCamp() {
  const { x, y } = scout.shown, edges = campEdges(scout.shown), share = scout.amount, upright = camera.fullHeight > camera.fullWidth;
  const above = upright ? .22 : .12, below = upright ? .2 + .08 * campFight.withKing : .16; // in a fight, Dodge is above the orders
  const view = { left: x - edges.half - SCOUT_MARGIN, right: x + edges.half + SCOUT_MARGIN,
    top: y + edges.top - SCOUT_MARGIN - 60, bottom: y + edges.bottom + SCOUT_MARGIN }; // roofs reach above their place
  const reach = (side, beyond) => { view[side] += beyond * campFight.withKing; };
  reach("left", Math.min(0, king.x - 60 - view.left));
  reach("right", Math.max(0, king.x + 60 - view.right));
  reach("top", Math.min(0, king.y - 90 - view.top));
  reach("bottom", Math.max(0, king.y + 40 - view.bottom));
  const zoom = clamp(Math.min(camera.fullWidth / (view.right - view.left), camera.fullHeight * (1 - above - below) / (view.bottom - view.top)), SCOUT_ZOOM, camera.zoom);
  const middle = { x: camera.x + camera.width / 2, y: camera.y + camera.height / 2 };
  camera.zoom += (zoom - camera.zoom) * share;
  camera.width = camera.fullWidth / camera.zoom;
  camera.height = camera.fullHeight / camera.zoom;
  const overX = (view.left + view.right) / 2, overY = (view.top + view.bottom) / 2 - camera.height * (above - below) / 2;
  // On the way to and from the camp the King could be left behind, so the view gives way to him.
  const give = (start, spot, from, to) => start + (clamp(start, spot - to, spot - from) - start) * campFight.withKing;
  middle.x += (overX - middle.x) * share;
  middle.y += (overY - middle.y) * share;
  const left = give(middle.x - camera.width / 2, king.x, 50, camera.width - 50);
  const top = give(middle.y - camera.height / 2, king.y, camera.height * above * .8, camera.height * (1 - below));
  camera.x = clamp(left, WORLD.left, Math.max(WORLD.left, WORLD.right - camera.width));
  camera.y = clamp(top, WORLD.top - camera.height * above * share, WORLD.bottom + camera.covered * camera.height - camera.height);
}
function updateCamera() {
  const fits = raidView.camp ? clamp(camera.fullWidth / (raidView.camp.wall.half * 2 + 40), ...RAID_VIEW_ZOOM) : 1;
  const zoom = playerZoom - (raidView.released ? 0 : Math.max(0, playerZoom - fits) * raidView.amount);
  camera.zoom = zoom;
  camera.width = camera.fullWidth / zoom;
  camera.height = camera.fullHeight / zoom;
  camera.x = clamp(king.x + viewOffset.x + raidView.x - camera.width / 2, WORLD.left, WORLD.right - camera.width);
  // On a phone the buttons cover the bottom of the screen, so the view may go past the map's south edge to keep the King above them.
  const covered = camera.covered * camera.height;
  camera.y = clamp(king.y + viewOffset.y + raidView.y - camera.height / 2, WORLD.top, WORLD.bottom + covered - camera.height);
  if (scout.amount) lookOverCamp();
}
function easeView(dt) {
  if (!viewOffset.x && !viewOffset.y) return;
  const left = Math.hypot(viewOffset.x, viewOffset.y) < .5 ? 0 : Math.exp(-dt * 6);
  viewOffset.x *= left;
  viewOffset.y *= left;
  needsDraw = true;
}

const measured = { width: 0, height: 0 }; // the canvas size the picture was last fitted to
function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  Object.assign(measured, { width, height });
  // Keep curves crisp on Retina screens while limiting the drawing buffer on phones.
  const density = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * density));
  canvas.height = Math.max(1, Math.round(height * density));
  // Zoom in on big displays while keeping the camera inside the world.
  const zoom = Math.max(clamp(Math.min(width / 1250, height / 730), .76, 1.4),
    width / WORLD.width, height / WORLD.height);
  camera.fullWidth = width / zoom;
  camera.fullHeight = height / zoom;
  camera.covered = height > width ? 250 / height : 0; // measured here, because asking the page on every frame is slow
  updateCamera();
  needsDraw = true;
}

function walk(animal, dx, dy) {
  const x = animal.x;
  const y = animal.y;
  moveAnimal(animal, dx, dy);
  if (dx) animal.facing = Math.sign(dx);
  const distance = Math.hypot(animal.x - x, animal.y - y);
  if (distance || animal.step) needsDraw = true;
  animal.step = distance ? animal.step + distance * .18 : 0;
}

function refreshResourceAction() {
  let closest = null;
  let range = WORK_RANGE;
  if (ruler && !flight.airborne && !boat.aboard && !placement && help.hidden && buildMenu.hidden && !villageDialog.open) {
    for (const item of solidIndex.around(king.x, king.y, WORK_RANGE)) {
      if (!wildResource(item) || item.queued || item.claimed) continue;
      const distance = Math.hypot(item.x - king.x, item.y - king.y);
      if (distance < range) {
        closest = item;
        range = distance;
      }
    }
  }
  const hallNearby = nearTownHall();
  orderButton.setAttribute("aria-keyshortcuts", "F");
  const previous = nearbyResource;
  nearbyResource = closest;
  orderButton.hidden = !closest;
  if (closest) {
    const label = closest.kind === "tree" ? "Chop tree" : "Mine rock";
    if (orderButton.dataset.label !== label) {
      orderButton.textContent = label;
      orderButton.dataset.label = label;
      const shortcut = document.createElement("kbd");
      shortcut.textContent = "F";
      orderButton.append(" ", shortcut);
    }
    orderButton.title = hallNearby ? "Use this button to harvest while near the town hall." : "";
  }
  if (previous !== closest) needsDraw = true;
}

function wildResource(item) {
  return item.kind === "tree" ? "wood" : item.kind === "rock" && !NEW_FIGHTS ? "stone" : null;
}

function orderHarvest(target = null) {
  if (flight.airborne) { refuse("Land to give orders"); return; }
  refreshResourceAction();
  const resource = target && wildResource(target) ? target : nearbyResource;
  if (!resource) return;
  if (!target && Math.hypot(resource.x - king.x, resource.y - king.y) >= WORK_RANGE) return;
  openingProgress[resource.kind === "tree" ? "tappedTree" : "tappedRock"] = true;
  // Ordering a tree or rock that a fox is already working on keeps their progress, and they stay in the job.
  if (!resource.queued && resource.claimed?.task?.type === "extract") {
    if (resource.skin !== "golden tree") placeWorker(resource.claimed, wildResource(resource), resource);
    resource.queued = true;
    harvestOrders.push(resource);
    villageStatus.textContent = resource.kind === "tree" ? "Tree chopping ordered" : "Rock mining ordered";
    refreshResourceAction();
    needsDraw = true;
    return;
  }
  if (resource.queued) {
    const fox = resource.claimed;
    if (fox?.pendingOrder?.target === resource) fox.pendingOrder = null;
    if (fox?.task?.type === "extract" && fox.task.target === resource) releaseTask(fox);
    if (fox?.post && fox.post.x === resource.x && fox.post.y === resource.y) assignWorker(fox, "idle");
    resource.claimed = null;
    resource.queued = false;
    resource.progress = 0;
    resource.cancelled = true;
    const index = harvestOrders.indexOf(resource);
    if (index !== -1) harvestOrders.splice(index, 1);
    for (const worker of workers) worker.retryAt = 0;
    villageStatus.textContent = resource.kind === "tree" ? "Tree chopping cancelled" : "Rock mining cancelled";
    refreshResourceAction();
    needsDraw = true;
    return;
  }
  if (resource.claimed) return;
  // One tap sends villagers to the whole golden grove.
  const more = resource.skin === "golden tree" ? events.active.trees.filter(tree => tree !== resource && !tree.queued && !tree.claimed) : [];
  for (const item of [resource, ...more]) {
    Object.assign(item, { cancelled: false, queued: true, waitNoticed: item !== resource, waitingSince: null, progress: 0 });
    harvestOrders.push(item);
  }
  villageStatus.textContent = resource.kind === "tree" ? "Tree chopping ordered" : "Rock mining ordered";
  refreshResourceAction();
  needsDraw = true;
}

// Until the player has ordered a tree by hand, one near the King glows and says that it can be tapped. A rock follows once
// the first wood is home.
const harvestTip = { target: null, checkAt: 0, boxes: [] }; // `boxes` are the bars and messages over the map, measured at each check
const TIP_WORD = TOUCH ? "Tap" : "Click";
const tipsFit = () => ruler && !flight.airborne && !boat.aboard && !placement && !picking && !villageDialog.open && help.hidden && buildMenu.hidden && !inFight();
function tipKind() {
  if (!tipsFit()) return null;
  if (!tutorial) return null;
  if (!openingProgress.tappedTree) return "tree";
  if (NEW_FIGHTS) return !openingProgress.tappedBush ? "berries" : null;
  return !openingProgress.tappedRock && openingProgress.deliveredWood ? "rock" : null;
}
function updateHarvestTip() {
  const kind = tipKind();
  if (!kind) {
    if (harvestTip.target) needsDraw = true;
    harvestTip.target = null;
    return;
  }
  const due = villageTime >= harvestTip.checkAt, view = camera.width / canvas.clientWidth;
  if (due) {
    harvestTip.checkAt = villageTime + .5;
    const { left, top } = canvas.getBoundingClientRect();
    harvestTip.boxes = [...coveringPanels, menuBar, actionStack].map(panel => panel.getBoundingClientRect()).filter(box => box.height)
      .map(box => ({ left: box.left - left, right: box.right - left, top: box.top - top, bottom: box.bottom - top }));
  }
  const inTheOpen = item => {
    const x = (item.x - camera.x) / view, y = (item.y - camera.y) / view, side = 60 / view, above = 90 / view, below = 50 / view;
    return x > side && x < canvas.clientWidth - side && y > above && y < canvas.clientHeight - below &&
      !harvestTip.boxes.some(box => x + side > box.left && x - side < box.right && y + below > box.top && y - above < box.bottom);
  };
  const hidesKing = ({ x, y }) => kind === "tree" && Math.abs(x - king.x) < 50 && y > king.y && y < king.y + 105; // drawn see-through
  const fits = item => item.kind === kind && !item.queued && !item.claimed && inTheOpen(item) && !hidesKing(item);
  const { target } = harvestTip;
  if (target) needsDraw = true;
  const around = (x, y, reach) => kind === "berries" ? openBerries().filter(bush => hasBerries(bush) && Math.hypot(bush.x - x, bush.y - y) <= reach) : solidIndex.around(x, y, reach);
  if (target && !(fits(target) && around(target.x, target.y, 1).includes(target))) harvestTip.target = null;
  if (harvestTip.target || !due) return;
  const away = item => Math.hypot(item.x - king.x, item.y - king.y);
  harvestTip.target = around(king.x, king.y, 420).filter(fits).sort((a, b) => away(a) - away(b))[0] ?? null;
}
const tipGlow = () => .6 + .4 * Math.sin(villageTime * 4);
function drawHarvestTip() {
  const { target } = harvestTip;
  if (target) drawPill(target.x, target.y + 20, `${TIP_WORD} to ${{ tree: "chop", rock: "mine", berries: "pick" }[target.kind]}`, 16);
}

// What a chopped tree, a mined rock or a beaten enemy leaves for a moment: it fades instead of vanishing. These happen all
// the time, so they stay quiet: nothing bounces, spins or shakes. Finished buildings settle in a little dust.
const FADE_SECONDS = .35, DUST_SECONDS = .6;
const leaving = [];
function fadeAway(item, art) { leaving.push({ ...art, kind: "leaving", x: item.x, y: item.y, started: villageTime, seconds: FADE_SECONDS }); }
function raiseDust(x, y, reach) { leaving.push({ kind: "leaving", dust: reach, x, y, started: villageTime, seconds: DUST_SECONDS }); }
function drawLeaving(paint, item) {
  const progress = clamp((villageTime - item.started) / item.seconds, 0, 1), slowing = 1 - (1 - progress) ** 2;
  paint.save();
  paint.translate(item.x, item.y);
  paint.globalAlpha = 1 - progress;
  if (item.dust) { // along the front and the sides
    paint.globalAlpha *= .75;
    for (let i = 0; i < 10; i++) {
      const angle = (i / 9 * 1.2 - .1) * Math.PI, size = (6 + i % 3 * 2) * (1 - progress * .4);
      ellipse(paint, Math.cos(angle) * item.dust * (.85 + .3 * slowing), Math.sin(angle) * item.dust * .32 * (.85 + .3 * slowing) - 5 * slowing, size, size * .75, "#efe0ba");
    }
  } else if (item.enemy) {
    paint.translate(item.away.x * slowing, item.away.y * slowing - liftOf(item.enemy));
    drawEnemy(paint, item.enemy);
  } else if (item.sprite) paint.drawImage(item.sprite, -item.originX * item.size, -item.originY * item.size, item.artWidth * item.size, item.artHeight * item.size);
  else drawRock(paint, item.size);
  paint.restore();
}

function removeWildSource(target) {
  const [drawn] = scenery.splice(scenery.findIndex(item => item.kind === target.kind && item.x === target.x && item.y === target.y), 1);
  sceneryIndex.remove(drawn);
  solidLandmarks.splice(solidLandmarks.indexOf(target), 1);
  solidIndex.remove(target);
  clearedLand.push(spotName(target));
}
const spotName = ({ x, y }) => Math.round(x) + "," + Math.round(y);
function clearWildSource(target) {
  const size = target.size || 1;
  fadeAway(target, target.kind === "rock" ? { size } : { ...getScenerySprite({ ...target, kind: target.skin ?? target.kind }), size });
  removeWildSource(target);
  const orderIndex = harvestOrders.indexOf(target);
  if (orderIndex !== -1) harvestOrders.splice(orderIndex, 1);
  const resource = wildResource(target);
  floatEvent(target.x, target.y - (target.kind === "tree" ? 90 : 35), resource === "wood" ? "🪵" : "🪨");
  if (resource === "wood") markOpeningProgress("woodPile");
  if (target.skin === "golden tree") goldenTreeChopped(target);
  else supplyPiles.push({ x: target.x, y: target.y, resource, amount: WILD_YIELD, reserved: 0 });
  for (const fox of workers) {
    fox.retryAt = 0;
    // Idle foxes strolling back to the campfire can turn around and haul.
    if (fox.assignment === "idle" && fox.task?.type === "leave") {
      releaseTask(fox);
      fox.returnHome = false;
    }
  }
  terrainVersion++;
  needsDraw = true;
}

function clearSegment([x, y], [targetX, targetY], radius) {
  const steps = Math.max(1, Math.ceil(Math.hypot(targetX - x, targetY - y) / 5));
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    if (!canStand(x + (targetX - x) * t, y + (targetY - y) * t, radius)) return false;
  }
  return true;
}

function findFoxPath(fox, goal) {
  const start = [fox.x, fox.y];
  const radius = fox.radius;
  if (clearSegment(start, goal, radius)) return [goal];

  // Search a small grid using the same terrain and bridge collision as movement. Cells that look closest to the goal
  // are tried first (A*), so a normal route touches only the ground between the two ends.
  const { spacing, columns, rows, parent, cost, seen } = routes;
  const search = ++routes.search;
  const point = routePoint;
  // The length of a route over open ground, in straight and diagonal steps.
  const between = (x, y, [toX, toY]) => {
    const across = Math.abs(x - toX), down = Math.abs(y - toY);
    return Math.max(across, down) + (Math.SQRT2 - 1) * Math.min(across, down);
  };
  // Only bridges lead from one land to another. Work out how far the goal is from each bridge, crossing others if needed,
  // so that a search heads for the best bridge.
  const goalLand = landNumber(...goal);
  const onward = allBridges.map(({ middle, joins }) => joins.includes(goalLand) ? between(...middle, goal) : Infinity);
  for (let round = 0; round < 4; round++) {
    allBridges.forEach((bridge, i) => allBridges.forEach((other, j) => {
      if (i !== j && bridge.joins.some(land => other.joins.includes(land))) {
        onward[i] = Math.min(onward[i], between(...bridge.middle, other.middle) + onward[j]);
      }
    }));
  }
  const estimate = id => {
    const [x, y] = point(id), land = landNumber(x, y);
    if (land === goalLand) return between(x, y, goal) / spacing;
    let shortest = Infinity;
    allBridges.forEach(({ middle, joins }, i) => {
      if (joins.includes(land)) shortest = Math.min(shortest, between(x, y, middle) + onward[i]);
    });
    return shortest / spacing;
  };
  const open = makeQueue();
  const visit = (id, from, steps) => {
    seen[id] = search;
    parent[id] = from;
    cost[id] = steps;
    // The tiny extra weight breaks ties toward the goal without lengthening the route.
    open.add(id, steps + estimate(id) * 1.001);
  };
  const column = Math.floor((fox.x - WORLD.left) / spacing);
  const row = Math.floor((fox.y - WORLD.top) / spacing);
  // Between close trees and rocks the nearest cells may all be blocked, so look a little farther out for a way to start.
  for (let reach = 1; !open.size && reach <= 4; reach++) {
    for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y++) {
      for (let x = Math.max(0, column - reach); x <= Math.min(columns - 1, column + reach); x++) {
        const id = y * columns + x;
        if (clearSegment(start, point(id), radius)) visit(id, -1, 0);
      }
    }
  }
  for (let tried = 1; open.size && tried <= ROUTE_LIMIT; tried++) {
    // A long search may mean the goal is walled in, which is quicker to see from its own side.
    if (tried === 800 && walledIn(goal, radius)) return null;
    const id = open.take();
    const from = point(id);
    if (Math.hypot(from[0] - goal[0], from[1] - goal[1]) <= spacing * 1.5 &&
        clearSegment(from, goal, radius)) {
      const path = [goal];
      for (let cell = id; cell !== -1; cell = parent[cell]) path.push(point(cell));
      return path.reverse();
    }
    for (const [next, length, way] of neighborCells(id)) {
      const steps = cost[id] + length;
      if (seen[next] === search && cost[next] <= steps + .001) continue;
      if (stepClear(id, next, way, radius)) visit(next, id, steps);
    }
  }
  return null;
}

const ROUTE_LIMIT = 90000; // cells tried before giving up

// Whether someone this large can walk from a cell to the one beside it. Testing the ground is by far the slowest part of a search,
// and villagers and warriors cross the same ground again and again, so each answer is kept until something there changes.
function stepClear(id, next, way, radius) {
  let steps = knownSteps.get(radius);
  if (!steps) knownSteps.set(radius, steps = { known: new Uint8Array(routes.seen.length), clear: new Uint8Array(routes.seen.length) });
  const bit = 1 << way;
  if (!(steps.known[id] & bit)) {
    steps.known[id] |= bit;
    if (clearSegment(routePoint(id), routePoint(next), radius)) steps.clear[id] |= bit;
    else steps.clear[id] &= ~bit;
  }
  return Boolean(steps.clear[id] & bit);
}
// Something solid came or went, so the steps around it have to be tested again.
function forgetSteps(item) {
  if (!knownSteps.size) return;
  const { spacing, columns, rows } = routes, size = item.size || 1;
  const reach = Math.max(item.radius || 0, ...(item.footprint || []).map(([x, y]) => Math.hypot(x, y) * size));
  for (const [radius, { known }] of knownSteps) {
    const far = reach + radius + spacing * 2;
    const left = Math.max(0, Math.floor((item.x - far - WORLD.left) / spacing)), right = Math.min(columns - 1, Math.floor((item.x + far - WORLD.left) / spacing));
    const top = Math.max(0, Math.floor((item.y - far - WORLD.top) / spacing)), bottom = Math.min(rows - 1, Math.floor((item.y + far - WORLD.top) / spacing));
    for (let row = top; row <= bottom; row++) known.fill(0, row * columns + left, row * columns + right + 1);
  }
}

// The eight cells around a cell, each with the length of the step there and a number for its direction.
function neighborCells(id) {
  const { columns, rows } = routes, x = id % columns, y = Math.floor(id / columns), found = [];
  let way = -1;
  for (let down = -1; down <= 1; down++) {
    for (let across = -1; across <= 1; across++) {
      if (!across && !down) continue;
      way++;
      if (x + across < 0 || x + across >= columns || y + down < 0 || y + down >= rows) continue;
      found.push([id + down * columns + across, across && down ? Math.SQRT2 : 1, way]);
    }
  }
  return found;
}

// The middle of a cell.
function routePoint(id) {
  const { spacing, columns } = routes;
  return [WORLD.left + (id % columns + .5) * spacing, WORLD.top + (Math.floor(id / columns) + .5) * spacing];
}

// Whether the ground around a spot is a small pocket with no way out.
function walledIn([x, y], radius) {
  const { spacing, columns, rows } = routes;
  const column = Math.floor((x - WORLD.left) / spacing), row = Math.floor((y - WORLD.top) / spacing);
  const pocket = new Set();
  for (let cellY = Math.max(0, row - 2); cellY <= Math.min(rows - 1, row + 2); cellY++) {
    for (let cellX = Math.max(0, column - 2); cellX <= Math.min(columns - 1, column + 2); cellX++) {
      const id = cellY * columns + cellX;
      if (clearSegment(routePoint(id), [x, y], radius)) pocket.add(id);
    }
  }
  for (const id of pocket) { // cells added on the way are visited too
    if (pocket.size > 400) return false;
    for (const [next, , way] of neighborCells(id)) if (!pocket.has(next) && stepClear(id, next, way, radius)) pocket.add(next);
  }
  return true;
}

// Working space for route searches, kept between them. A cell counts only if `seen` holds the current search's number.
const routes = (() => {
  const spacing = 20, columns = Math.floor(WORLD.width / spacing), rows = Math.floor(WORLD.height / spacing);
  const cells = columns * rows;
  return { spacing, columns, rows, search: 0,
    parent: new Int32Array(cells), cost: new Float32Array(cells), seen: new Uint32Array(cells) };
})();

// A binary heap: take() returns the id that was added with the lowest score.
function makeQueue() {
  const ids = [], scores = [];
  const swap = (a, b) => {
    [ids[a], ids[b]] = [ids[b], ids[a]];
    [scores[a], scores[b]] = [scores[b], scores[a]];
  };
  return {
    get size() { return ids.length; },
    add(id, score) {
      let at = ids.push(id) - 1;
      scores.push(score);
      while (at > 0) {
        const above = (at - 1) >> 1;
        if (scores[above] <= scores[at]) break;
        swap(at, above);
        at = above;
      }
    },
    take() {
      swap(0, ids.length - 1);
      const id = ids.pop();
      scores.pop();
      for (let at = 0; ;) {
        let below = at * 2 + 1;
        if (below >= ids.length) break;
        if (below + 1 < ids.length && scores[below + 1] < scores[below]) below++;
        if (scores[at] <= scores[below]) break;
        swap(at, below);
        at = below;
      }
      return id;
    },
  };
}

function walkTo(fox, [x, y], dt) {
  const dx = x - fox.x;
  const dy = y - fox.y;
  const distance = Math.hypot(dx, dy);
  const fraction = distance ? Math.min(1, FOX_SPEED * rulerBoost("gathering") * dt / distance) : 0;
  walk(fox, dx * fraction, dy * fraction);
  return Math.hypot(x - fox.x, y - fox.y) <= .01;
}

function workTargets(target) {
  if (target.kind === "berries") return [[target.x, target.y]];
  if (target.footprint) {
    const bounds = footprintBounds(target, target.footprint);
    return [
      [target.x, bounds.bottom + 15], [bounds.left - 15, target.y],
      [bounds.right + 15, target.y], [target.x, bounds.top - 15],
    ];
  }
  return Array.from({ length: 8 }, (_, index) => {
    const angle = index * Math.PI / 4;
    const reach = target.radius + 15;
    return [target.x + Math.cos(angle) * reach, target.y + Math.sin(angle) * reach];
  });
}

function sendWorker(fox, type, target) {
  const load = type === "pickup" ? Math.min(HAUL_LIMIT, target.amount - target.reserved) : 0;
  if (type === "pickup" && load <= 0) return false;
  let goals = type === "pickup" ? [[target.x, target.y]] : workTargets(target);
  // Work at a different side of a production building from its delivery entrance.
  if (type === "work" && ["garden", "quarry"].includes(target.kind)) goals = goals.slice(1);
  const distance = ([x, y]) => Math.hypot(x - fox.x, y - fox.y);
  // Training foxes prefer the front entrance; other jobs keep their nearest-first behavior.
  if (type !== "train") goals.sort((a, b) => distance(a) - distance(b));
  for (const goal of goals) {
    if (!canStand(...goal, fox.radius)) continue;
    const path = findFoxPath(fox, goal);
    if (!path) continue;
    releaseTask(fox);
    fox.returnHome = false;
    if (type === "pickup") target.reserved += load;
    else target.claimed = fox;
    fox.task = { type, target, goal, path, version: terrainVersion, load, readyAt: null };
    return true;
  }
  return false;
}

function releaseTask(fox) {
  const { task } = fox;
  if (task?.type === "pickup") task.target.reserved -= task.load;
  else if (task?.target) {
    task.target.claimed = null;
    if (task.type === "extract" || (task.type === "build" && task.target.progress < 1)) {
      task.target.progress = 0;
    }
  }
  fox.task = null;
}

function assignWorker(fox, assignment, keepTask = false) {
  if (isWarrior(fox) || fox.assignment === "training") return; // military training is permanent
  fox.auto = false;
  fox.avoid = null;
  delete fox.post;
  delete fox.waitsAt;
  if (fox.assignment === assignment && assignment !== "idle") return;
  fox.assignment = assignment;
  fox.workplace = null;
  fox.idleSince = villageTime;
  fox.idleReason = "";
  if (assignment === "food") claimWorkplace(fox, completedFarms());
  if (assignment === "stone") claimWorkplace(fox, finishedQuarries());
  if (assignment === "wood") markOpeningProgress("assignedWood");
  if (assignment !== "idle") closeVillageAlert();
  fox.returnHome = assignment === "idle";
  if (fox.returnHome) fox.parking = campfireSpot(fox);
  if (assignment === "idle" && fox.pendingOrder) {
    fox.pendingOrder.target.claimed = null;
    fox.pendingOrder = null;
  }
  if (!keepTask && ((!fox.load && assignment === "idle" && fox.task) ||
      fox.task?.type === "leave" || fox.task?.type === "work" ||
      (fox.task?.type === "extract" && !fox.task.target.queued))) {
    releaseTask(fox);
  }
  fox.retryAt = 0;
  needsDraw = true;
}

// Idle foxes wait in rings around the campfire, leaving the town hall door clear.
function campfireSpot(fox) {
  const fire = isWaiting(fox) ? planBase(settlements[fox.waitsAt]).fire : villageFire(fox);
  const taken = workers.filter(other => other !== fox && other.assignment === "idle").map(other => other.parking);
  const spots = [];
  for (const [rx, ry, count] of [[100, 50, 8], [148, 74, 11]]) {
    for (let index = 0; index < count; index++) {
      const angle = Math.PI * (-.08 + 1.16 * index / (count - 1));
      spots.push([fire.x + Math.cos(angle) * rx, fire.y + Math.sin(angle) * ry]);
    }
  }
  const open = spots.filter(spot => canStand(...spot, fox.radius) &&
    !taken.some(([x, y]) => Math.hypot(x - spot[0], y - spot[1]) < 24));
  const inner = open.filter(([x, y]) => Math.hypot(x - fire.x, (y - fire.y) * 2) < 110);
  const choices = inner.length ? inner : open;
  return choices.sort((a, b) => Math.hypot(a[0] - fox.x, a[1] - fox.y) - Math.hypot(b[0] - fox.x, b[1] - fox.y))[0] ?? fox.parking;
}

function completedFarms() {
  return landmarks.filter(site => site.kind === "garden")
    .concat(constructionSites.filter(site => site.kind === "garden" && site.progress === 1));
}

// Berry bushes stand in pairs around the town hall. After BUSH_TRIPS pickings one is bare for BUSH_REGROWS seconds. Villagers who picked their own job go there once there is
// enough wood. The land places them, so only the pickings are saved. They block nothing. When something is built over one, the next
// place on the list, a little farther out, gets a bush instead.
const BERRY_BUSHES = 14, BERRY_RINGS = [[270, 430], [400, 560], [560, 700], [700, 840], [840, 980]], BERRY_PAIRS = 7, BERRY_TRIP = 3, PICK_SECONDS = 36; // under 4 food a minute each, a quarter to a third of a farm
const BERRY_SPOTS = [[-36, 1], [36, 1], [0, 19]]; // where the pickers stand
const BUSH_TRIPS = 6, BUSH_REGROWS = 180;
const berryBushes = [];
function growBerries() {
  const fits = (x, y) => !inWater(x, y) && canStand(x, y, 45) && Math.hypot(x - clearing.x, y - clearing.y) > 235 &&
    !allBridges.some(({ left, right, top, bottom }) => x > left - 70 && x < right + 70 && y > top - 60 && y < bottom + 60) &&
    !settlements.some(camp => Math.hypot(camp.x - x, camp.y - y) < camp.radius + 300) && ![...landmarks, ...berryBushes].some(item => Math.hypot(item.x - x, item.y - y) < (item.radius ? 62 : 130));
  for (let pair = 0; pair < BERRY_PAIRS * BERRY_RINGS.length; pair++) {
    const [near, far] = BERRY_RINGS[Math.floor(pair / BERRY_PAIRS)];
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = (pair + chance(attempt, pair, 160)) / BERRY_PAIRS * Math.PI * 2, away = near + chance(attempt, pair, 161) * (far - near);
      const x = townHall.x + Math.cos(angle) * away, y = townHall.y + 40 + Math.sin(angle) * away, lower = chance(attempt, pair, 162) * 36 - 18;
      if (!fits(x, y) || !fits(x + 84, y + lower)) continue;
      for (const [left, top] of [[x, y], [x + 84, y + lower]]) berryBushes.push({ kind: "berries", x: left, y: top, radius: 24, trips: BUSH_TRIPS });
      break;
    }
  }
  for (const bush of berryBushes) bush.spots = BERRY_SPOTS.map(([x, y]) => ({ kind: "berries", bush, x: bush.x + x, y: bush.y + y }));
}
growBerries();
let berryVersion = null, shownBerries = [];
function openBerries() {
  if (berryVersion !== terrainVersion) {
    berryVersion = terrainVersion;
    const sites = [...landmarks, ...constructionSites].filter(site => site.footprint).map(site => footprintBounds(site, site.footprint));
    shownBerries = berryBushes.filter(bush => !sites.some(bounds => circleOverlaps(bounds, bush, 26))).slice(0, BERRY_BUSHES);
    for (const bush of berryBushes) bush.hidden = !shownBerries.includes(bush);
  }
  return shownBerries;
}
// A bush takes no more pickers than it has pickings left.
const hasBerries = ({ trips, spots }) => trips > spots.filter(spot => spot.claimed).length;
const berrySpots = () => openBerries().filter(hasBerries).flatMap(({ spots }) => spots).filter(isUntouched);
function pickBush(bush) {
  bush.trips--;
  if (bush.trips > 0) return;
  bush.ripeAt = villageTime + BUSH_REGROWS;
  bush.skin = "bare berries";
}
function regrowBerries() {
  for (const bush of berryBushes) if (bush.ripeAt <= villageTime) {
    Object.assign(bush, { trips: BUSH_TRIPS, ripeAt: undefined, skin: undefined });
    if (isVisible(bush)) needsDraw = true;
  }
}
const picksBerries = fox => fox.assignment === "food" && !fox.workplace;

const finishedQuarries = () => constructionSites.filter(site => site.kind === "quarry" && site.progress === 1);
// Each farm and quarry keeps one villager, so two never compete for the same harvest.
const staffOf = site => workers.find(fox => fox.workplace === site);
function claimWorkplace(fox, sites) {
  if (!sites.includes(fox.workplace) && !fox.workplace?.broken && !fox.workplace?.moved) {
    fox.workplace = sites.filter(site => !staffOf(site))
      .sort((a, b) => Math.hypot(a.x - fox.x, a.y - fox.y) - Math.hypot(b.x - fox.x, b.y - fox.y))[0] ?? null;
  }
  return fox.workplace;
}

// Someone the player placed goes on with what is closest to that place, and only looks elsewhere once nothing is left around it.
const POST_REACH = 420;
function startNearPost(fox, job) {
  const away = ({ x, y }) => Math.hypot(x - fox.post.x, y - fox.post.y), near = list => list.filter(item => away(item) < POST_REACH).sort((a, b) => away(a) - away(b));
  if (job === "food") return fox.post.kind === "berries" && startNearestTask(fox, "work", near(berrySpots()));
  const drops = dropOffSites(job).length, open = [];
  for (const item of near(wildInReach(job).filter(isUntouched)).slice(0, 6)) {
    if (!(item.haul?.drops === drops && villageTime < item.haul.until)) {
      if (haulsLeft <= 0) break;
      haulsLeft--;
      measureHaul(item, job);
    }
    if (item.haul.length !== Infinity) open.push(item);
  }
  return startNearestTask(fox, "extract", open);
}
function assignRecurringTask(fox, assignment = fox.assignment) {
  if (assignment === "idle" || assignment === "wood" && woodFull) return false;
  if (fox.post && !fox.workplace && startNearPost(fox, assignment)) return true;
  if (assignment !== "wood") {
    const site = claimWorkplace(fox, assignment === "food" ? completedFarms() : finishedQuarries());
    if (site) return !site.broken && !site.moved && isUntouched(site) && startNearestTask(fox, "work", [site]);
    if (assignment === "food") {
      const away = ({ x, y }) => Math.hypot(x - fox.x, y - fox.y) + Math.hypot(x - townHall.x, y - townHall.y);
      return startNearestTask(fox, "work", berrySpots().sort((a, b) => away(a) - away(b)));
    }
  }
  return startNearestTask(fox, "extract", bestWild(fox, assignment));
}
const isUntouched = item => !item.claimed && !item.queued && !item.cancelled && item.blockedVersion !== terrainVersion;

// Villagers gather around every place that takes the resource, up to GATHER_REACH away. Beyond the doorstep they keep clear
// of camps and wild animals. A golden grove waits for the player's tap.
const wildFound = { wood: {}, stone: {} };
function wildInReach(resource) {
  const found = wildFound[resource], drops = dropOffSites(resource);
  if (found.terrain === terrainVersion && found.drops === drops.length && villageTime < found.until && villageTime >= found.since) return found.items;
  const near = (list, { x, y }, reach) => list.some(spot => Math.hypot(spot.x - x, spot.y - y) < reach);
  const camps = settlements.filter(camp => !camp.cleared);
  const dens = combat.enemies.filter(enemy => enemy.home && !enemy.site.settlement && !enemy.site.raid).map(enemy => enemy.home);
  const items = new Set(drops.flatMap(({ x, y }) => solidIndex.around(x, y, GATHER_REACH).filter(item =>
    wildResource(item) === resource && Math.hypot(item.x - x, item.y - y) <= GATHER_REACH)));
  Object.assign(found, { terrain: terrainVersion, drops: drops.length, since: villageTime, until: villageTime + 1,
    items: [...items].filter(item => item.skin !== "golden tree" && (near(drops, item, DOORSTEP) ||
      !near(dens, item, ENEMY_HOME_RANGE) && !camps.some(camp => near([camp], item, camp.radius + 300)))) });
  return found.items;
}
// The walk from a tree or rock to the nearest drop-off. Rivers can make it far longer than it looks, so it is measured once
// and kept until there is another drop-off.
function measureHaul(item, resource) {
  const drops = dropOffSites(resource).length;
  const start = workTargets(item).find(spot => canStand(...spot, 11));
  const route = start && shortestDropOff({ x: start[0], y: start[1], radius: 11 }, resource);
  item.haul = { drops, length: route ? route.length : Infinity, until: route ? Infinity : villageTime + 60 };
}
// Routes take time to work out, so only a few are measured at once and the other villagers wait a moment.
const HAULS_AT_ONCE = 3;
let haulsLeft = HAULS_AT_ONCE;
const WILD_TRIPS = 2 * Math.ceil(WILD_YIELD / HAUL_LIMIT); // there and back until a pile is home
function bestWild(fox, resource) {
  const drops = dropOffSites(resource), best = [];
  const known = item => item.haul?.drops === drops.length && villageTime < item.haul.until;
  const guess = item => Math.min(...drops.map(drop => Math.hypot(drop.x - item.x, drop.y - item.y)));
  const effort = item => Math.hypot(item.x - fox.x, item.y - fox.y) + WILD_TRIPS * (known(item) ? item.haul.length : guess(item));
  const queue = wildInReach(resource).filter(isUntouched).map(item => ({ item, effort: effort(item) }));
  while (queue.length && best.length < 3) {
    const next = queue.reduce((a, b) => b.effort < a.effort ? b : a);
    if (next.effort === Infinity) break;
    if (known(next.item)) {
      best.push(next.item);
      queue.splice(queue.indexOf(next), 1);
    } else if (haulsLeft > 0) {
      haulsLeft--;
      measureHaul(next.item, resource);
      next.effort = effort(next.item);
    } else break;
  }
  return best;
}

// Told once, when the last rocks that villagers can reach are gone and no quarry stands. The quarry becomes the goal.
function tellStoneGone() {
  stoneGone = true;
  showVillageAlert("Nearby stone is gone", "Build a quarry. It never runs out.");
  refreshOpeningGuide();
}
let stoneCheckAt = 0;
function noticeStoneGone() {
  if (NEW_FIGHTS || stoneGone || isCamp() || villageTime < stoneCheckAt || inFight()) return; // a camp can't build a quarry yet
  stoneCheckAt = villageTime + 2;
  // One on the way or still at a rock counts as stone left.
  if (constructionSites.some(site => site.kind === "quarry") || hasWork("stone") || workers.some(fox => fox.assignment === "stone" && (fox.task || fox.load))) return;
  tellStoneGone();
}
// How much wood a camp, a Village and a Town can hold. Nobody gathers more, and work starts again once a good part of it is spent. What
// is won in fights and found on the way comes on top.
const WOOD_STORE = [500, 1500, 3000], STORE_REOPENS = .8;
const woodRoom = () => NEW_FIGHTS ? WOOD_STORE[town.stage] : Infinity;
let woodFull = false;
function watchStore() {
  const full = resources.wood >= woodRoom() * (woodFull ? STORE_REOPENS : 1);
  if (full !== woodFull) {
    woodFull = full;
    if (full) explainOnce("store", "Your wood store is full", `A ${["camp", "Village", "Town"][town.stage]} holds ${woodRoom().toLocaleString("en-US")} wood. ${nextStage() ? "Spend it, or win land to hold more." : "Spend it, and your woodcutters go back to work."}`, "home");
    else for (const fox of workers) if (fox.assignment === "wood") { fox.retryAt = 0; fox.stuckSince = null; }
  }
  document.querySelector("#wood").parentElement.classList.toggle("full", full);
  if (!full) return;
  // Woodcutters keep their job and rest by the campfire. Training takes them first, unless the player placed them.
  for (const fox of workers) {
    if (fox.assignment !== "wood" || fox.task || fox.load || fox.pendingOrder || fox === selectedFox) continue;
    fox.stuckSince = null;
    if (fox.returnHome || Math.hypot(fox.x - fox.parking[0], fox.y - fox.parking[1]) < 1) continue;
    fox.parking = campfireSpot(fox);
    fox.returnHome = true;
    fox.retryAt = 0;
  }
}
const wantsMore = job => hasWork(job) && !(job === "wood" && woodFull);
// Whether a job has anything to do for one more villager.
function hasWork(job) {
  if (job === "food") return completedFarms().some(farm => !staffOf(farm)) || berrySpots().length > 0;
  if (job === "stone" && finishedQuarries().some(site => !staffOf(site))) return true;
  return wildInReach(job).some(item => !item.cancelled && item.blockedVersion !== terrainVersion && item.haul?.length !== Infinity) ||
    supplyPiles.some(pile => pile.resource === job);
}

// Newcomers pick a job themselves: a farm without a villager, or what the player chose for them in the Village menu, or else whatever
// the village is shortest of.
// Nobody changes jobs by themselves after that, unless their work runs out. The first few seconds are the player's, and so is the first
// order of a new game.
const JOB_WAIT = 5, FIRST_ORDER_WAIT = 30;
// How much of each supply a village uses, compared with the others.
const JOB_NEEDS = { wood: 3, food: 3 };
let newcomerJob = null; // "wood" or "food", or null for the shortest supply
// How well a supply is doing, counting who works on it. In older villages, the village uses at least four times as much wood as stone.
const supplyLevel = job => NEW_FIGHTS ? (resources[job] + 40 * countOf(job)) / JOB_NEEDS[job] : (resources[job] + 40 * workers.filter(fox => fox.assignment === job).length) / (job === "wood" ? 4 : 1);
function pickJob(fox) {
  if (!NEW_FIGHTS) return pickOwnJob(fox);
  if (completedFarms().some(farm => !staffOf(farm)) && !(fox.avoid?.job === "food" && villageTime < fox.avoid.until)) return "food"; // a farm without a villager comes first
  const open = Object.keys(JOB_NEEDS).filter(job => wantsMore(job) && !(fox.avoid?.job === job && villageTime < fox.avoid.until));
  return open.includes(newcomerJob) ? newcomerJob : open.sort((a, b) => supplyLevel(a) - supplyLevel(b))[0] ?? null;
}
function takeJob(fox, job) {
  const { avoid } = fox;
  if (fox.assignment === job) assignWorker(fox, "idle"); // from the berries to a farm
  assignWorker(fox, job);
  Object.assign(fox, { auto: true, avoid });
}
// Each farm keeps one villager, so once every farm has a villager and food still runs out, only another farm helps.
const FOOD_SHORT = 25, FOOD_SHORT_SECONDS = 20, FARM_HINT_EVERY = 150; // food for a new villager and their training
const farmHint = { since: null, nextAt: 0 };
function suggestFarm() {
  const farms = constructionSites.filter(site => site.kind === "garden");
  if (tutorial || resources.food >= FOOD_SHORT || !hasBarracks() || farms.some(site => !site.broken && (site.progress < 1 || !staffOf(site)))) { farmHint.since = null; return; }
  farmHint.since ??= villageTime;
  if (villageTime - farmHint.since < FOOD_SHORT_SECONDS || villageTime < farmHint.nextAt || resources.wood < 50 || inFight() || raid.party || !notice.hidden) return;
  farmHint.nextAt = villageTime + FARM_HINT_EVERY;
  showNotice("Food is short and every farm is full. Build another Farm.");
}
// In older villages, those left without a job pick one and change it as the village's needs change.
// Wood is what buildings and gear mostly cost, so food and stone only get villagers while they run short. Warriors waiting
// in line need more food.
const PLENTY = { get food() { return hasBarracks() ? 300 : 150; }, stone: 120 }, TOO_MUCH = 1.4;
// Training takes woodcutters before farmers, so without this a small village can end up with farmers alone, and no wood for a
// cottage. One villager stays on wood while it is scarce, unless there is hardly any food. `least` is the food that allows it, but
// with a few villagers farming one can always be spared: a long line of warriors keeps food near zero however many farm.
const SCARCE_WOOD = 150; // enough for a cottage or a quarry
const FARMERS_ENOUGH = 3;
const needsWoodcutter = (least, others = workers) => resources.wood < SCARCE_WOOD && (resources.food >= least || countOf("food") >= FARMERS_ENOUGH) && hasWork("wood") && !others.some(fox => fox.assignment === "wood");
// Villagers who picked their own job chop only until the village can afford what comes next, with a little to spare. Then they
// pick berries. Between WOOD_ENOUGH and the point where they stop, nobody changes jobs, so that they don't run back and forth.
const WOOD_SPARE = 100, WOOD_ENOUGH = 1.2;
const woodGoal = () => WOOD_SPARE + Math.max(400, cottage.cost.wood, nextStage()?.cost.wood ?? 0); // 400 for the King's dearest emblem
// Even then only about half of the village chops, so that food keeps coming in while it saves for something big.
const WOOD_SHARE = .5;
const wantsWood = () => resources.wood < woodGoal() && countOf("wood") < WOOD_SHARE * workers.filter(fox => !isWarrior(fox)).length && hasWork("wood");
function pickOwnJob(fox) {
  const open = ["food", "stone", "wood"].filter(job => (job === "wood" ? wantsWood() : hasWork(job)) && !(fox.avoid?.job === job && villageTime < fox.avoid.until));
  if (open.includes("wood") && needsWoodcutter(3 * TRAIN_COST.food)) return "wood";
  if (open.includes("food") && resources.food < PLENTY.food && completedFarms().some(farm => !staffOf(farm))) return "food";
  if (open.includes("wood") && open.includes("stone")) {
    const spare = finishedQuarries().some(site => !staffOf(site));
    const stone = supplyLevel("stone"), wood = supplyLevel("wood");
    return resources.stone < PLENTY.stone && (stone < wood || spare && stone < 2 * wood) ? "stone" : "wood";
  }
  if (open.includes("wood")) return "wood";
  if (open.includes("stone") && supplyLevel("stone") < PLENTY.stone * TOO_MUCH) return "stone";
  return open.find(job => job !== "stone") ?? ["wood", "stone", "food"].filter(hasWork).sort((a, b) => supplyLevel(a) - supplyLevel(b))[0] ?? null; // nobody stands idle while there is anything to gather
}
let nextJobCheck = 0;
const JOB_NEWS = { wood: "Off to chop", stone: "Off to mine", food: "Off to pick berries" };
function updateJobs() {
  if (villageTime < nextJobCheck) return;
  nextJobCheck = villageTime + 1;
  watchStore();
  suggestFarm();
  if (!openingProgress.assignedWood && !openingProgress.tappedTree && villageTime < FIRST_ORDER_WAIT) return;
  const settled = fox => fox !== selectedFox && !fox.militia && !fox.pendingOrder && !fox.load && fox.task?.type !== "build" &&
    !(fox.task?.type === "extract" && (fox.task.target.queued || fox.task.readyAt !== null));
  for (const fox of workers) {
    if (fox.assignment !== "idle" || isWaiting(fox) || villageTime - fox.idleSince < JOB_WAIT || !settled(fox)) continue;
    const job = pickJob(fox);
    if (!job) continue;
    takeJob(fox, job);
    if (tutorial && !openingProgress.twoWarriors && isVisible(fox) && (NEW_FIGHTS || !openingProgress.sawJobs)) floatEvent(fox.x, fox.y - 70, fox.workplace && job === "food" ? "Off to farm" : JOB_NEWS[job], "#fff5d7", NEWS_SECONDS);
  }
  if (!NEW_FIGHTS) { swapJobs(settled); return; }
  // A farm without a villager gets a berry picker whom nobody placed there.
  const farm = completedFarms().find(farm => !staffOf(farm));
  const picker = farm && workers.filter(fox => fox.auto && picksBerries(fox) && settled(fox)).sort((a, b) => Math.hypot(a.x - farm.x, a.y - farm.y) - Math.hypot(b.x - farm.x, b.y - farm.y))[0];
  if (picker) takeJob(picker, "food");
  // Whoever has found nothing to do for a while, placed or not, looks for other work, one a second.
  const stuck = workers.find(fox => JOB_NEEDS[fox.assignment] && !(fox.assignment === "wood" && woodFull) && fox.stuckSince && settled(fox) && !fox.workplace?.moved && !fox.workplace?.broken && villageTime - fox.stuckSince > JOB_WAIT);
  if (!stuck) return;
  const { assignment } = stuck;
  assignWorker(stuck, "idle");
  stuck.avoid = { job: assignment, until: villageTime + 60 };
}
function swapJobs(settled) {
  // With every bush bare, the pickers find other work at once instead of standing around.
  if (!berrySpots().length) for (const fox of workers) {
    if (!fox.auto || !picksBerries(fox) || fox.task || !settled(fox)) continue;
    const job = pickJob(fox);
    if (job && job !== "food") takeJob(fox, job);
  }
  // At most one villager a second changes from a job they picked.
  const picked = workers.filter(fox => fox.auto && settled(fox));
  const stuck = picked.find(fox => fox.stuckSince && !fox.workplace?.moved && villageTime - fox.stuckSince > JOB_WAIT);
  if (stuck) {
    const { assignment } = stuck;
    assignWorker(stuck, "idle");
    stuck.avoid = { job: assignment, until: villageTime + 60 };
    return;
  }
  const on = job => picked.filter(fox => fox.assignment === job && !(fox.workplace && job === "stone"));
  const pickers = picked.filter(picksBerries), gatherers = () => [...on("wood"), ...on("stone")];
  const move = (list, job, { x, y } = townHall) => {
    const fox = list.filter(fox => !(fox.avoid?.job === job && villageTime < fox.avoid.until))
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (fox) takeJob(fox, job);
    return Boolean(fox);
  };
  if (needsWoodcutter(3 * TRAIN_COST.food) && move(pickers.length ? pickers : on("food"), "wood")) return;
  const lastWoodcutter = fox => fox.assignment === "wood" && needsWoodcutter(TRAIN_COST.food, workers.filter(other => other !== fox));
  const farm = resources.food < PLENTY.food && completedFarms().find(farm => !staffOf(farm));
  if (farm && (move(pickers, "food", farm) || move(gatherers().filter(fox => !lastWoodcutter(fox)), "food", farm))) return;
  const stone = supplyLevel("stone"), wood = supplyLevel("wood"), chop = wantsWood();
  const quarry = resources.stone < PLENTY.stone && stone < 2 * wood && finishedQuarries().find(site => !staffOf(site));
  if (quarry && move([...on("wood"), ...pickers], "stone", quarry)) return;
  if (chop && move(pickers, "wood")) return;
  if (resources.food > PLENTY.food * TOO_MUCH && chop && move(picked.filter(fox => fox.assignment === "food"), "wood")) return;
  if (chop && (resources.stone > PLENTY.stone * TOO_MUCH || stone > 2 * wood + 60) &&
      move(picked.filter(fox => fox.assignment === "stone"), "wood")) return;
  if (chop && stone > 2 * wood + 40 && move(on("stone"), "wood")) return;
  if (resources.stone < PLENTY.stone && wood > 2 * stone + 40 && hasWork("stone") && move([...on("wood"), ...pickers], "stone")) return;
  if (berrySpots().length && (resources.wood > woodGoal() * WOOD_ENOUGH && move(on("wood"), "food") ||
      !chop && resources.stone > PLENTY.stone * TOO_MUCH)) move(picked.filter(fox => fox.assignment === "stone"), "food");
}
// Everyone free for a new job or training, best choice first: those without a job, then someone gathering what there is most of.
function freeVillagers({ x, y } = townHall) {
  if (!NEW_FIGHTS) {
    const bother = ({ assignment, workplace, load, pendingOrder, task, waitsAt }) =>
      waitsAt !== undefined ? 3 : task?.type === "build" || pendingOrder?.type === "build" ? 6 : assignment === "food" && workplace ? 5 : pendingOrder || task?.type === "extract" && task.target.queued ? 4
      : load ? 3 : workplace ? 2 : assignment !== "idle" || task && task.type !== "leave" ? 1 : 0;
    return workers.filter(isFree).sort((a, b) => bother(a) - bother(b) || Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  }
  const plenty = Object.fromEntries(Object.keys(JOB_NEEDS).map(job => [job, supplyLevel(job)]));
  const bother = ({ assignment, workplace, load, pendingOrder, task, waitsAt }) =>
    waitsAt !== undefined ? 4 : task?.type === "build" || pendingOrder ? 3 : assignment === "idle" ? 0 : 1 - Math.min(.9, (plenty[assignment] ?? 0) / 1e5) + (workplace ? .0002 : 0) + (load ? .0001 : 0);
  return workers.filter(isFree).sort((a, b) => bother(a) - bother(b) || Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
}
// The free villager who can best walk over to what the player tapped.
function nearestFree(target) {
  const effort = fox => Math.hypot(fox.x - target.x, fox.y - target.y) + (fox.assignment === "idle" ? 0 : fox.workplace ? 600 : 200);
  return workers.filter(fox => isFree(fox) && !isWaiting(fox) && !fox.militia && !fox.pendingOrder && fox.task?.type !== "build").sort((a, b) => effort(a) - effort(b))[0];
}
// The player's tap places a villager: from then on they keep this job, and work close to the place that was tapped (`post`).
function placeWorker(fox, job, { x, y, kind }) {
  if (!NEW_FIGHTS) return;
  assignWorker(fox, job, true);
  fox.workplace = null;
  fox.post = { x, y, kind };
  openingProgress.gaveJob = true;
}
function tapBush(bush) {
  if (flight.airborne) { refuse("Land to give orders"); return; }
  if (bush.trips <= 0) { showNotice("This bush is bare. Its berries grow back."); return; }
  const pickers = workers.filter(fox => fox.task?.target?.bush === bush), own = pickers.find(fox => fox.auto);
  if (!own && !hasBerries(bush) || pickers.length >= BERRY_SPOTS.length && !own) { showNotice("Enough villagers pick here already."); return; }
  const fox = own ?? nearestFree(bush);
  if (!fox) { refuse("No villager is free"); return; }
  openingProgress.tappedBush = true;
  placeWorker(fox, "food", bush);
  if (!own && fox.task && !fox.load && fox.task.type !== "build") releaseTask(fox);
  fox.returnHome = false;
  fox.retryAt = 0;
  showNews(bush.x, bush.y - 40, "Villager on the way", "A villager is on the way to the berries");
  refreshOpeningGuide();
}

function startNearestTask(fox, type, candidates, limit = 3) {
  for (const target of candidates.slice(0, limit)) {
    if (sendWorker(fox, type, target)) return true;
    target.blockedVersion = terrainVersion;
  }
  return false;
}

function dispatchWorkOrders(targets, type) {
  for (const target of targets) {
    if (target.claimed || target.blockedVersion === terrainVersion) continue;
    const resource = wildResource(target);
    const building = type === "build";
    const available = workers.filter(fox => {
      if (isWarrior(fox) || fox.militia || fox.assignment === "training") return false;
      if (isWaiting(fox) && Math.hypot(fox.x - target.x, fox.y - target.y) > NEARBY_WORK) return false;
      const idle = isFree(fox);
      if (!building && !idle && fox.assignment !== resource) return false;
      if (fox.pendingOrder && !(building && idle && fox.pendingOrder.type === "extract")) return false;
      const { task } = fox;
      if (!task || task.type === "work" || (task.type === "leave" && !fox.load) || (fox.load && task.type === "deliver")) return true;
      if (idle && task.type === "pickup") return true;
      return task.type === "extract" && task.readyAt === null &&
        (!task.target.queued || (building && idle));
    });
    // Villagers without a job go first, then those free to change, unless they are much farther away.
    const away = fox => Math.hypot(fox.x - target.x, fox.y - target.y);
    const effort = new Map(available.map(fox => [fox, away(fox) + (fox.assignment === "idle" ? 0 : fox.assignment === "food" && fox.workplace ? 600 : fox.auto ? 200 : NEW_FIGHTS ? 900 : 400)]));
    available.sort((a, b) => effort.get(a) - effort.get(b));
    // Someone close by who is about to finish a tree beats a walk from another settlement.
    if (available.length && away(available[0]) > 900 && workers.some(fox => fox.task?.type === "extract" && fox.task.readyAt !== null &&
        !fox.task.target.queued && (building || fox.auto || fox.assignment === resource) && away(fox) < 450)) continue;
    if (!available.length) {
      if (type === "extract") villageStatus.textContent = "Waiting for idle or " + resource + " villager";
      // Someone is often free a moment later, so only a real wait is worth a notice.
      if (type === "extract" && !target.waitNoticed && villageTime - (target.waitingSince ??= villageTime) > 2) {
        target.waitNoticed = true;
        showNotice(NEW_FIGHTS ? "Nobody is free. The next free villager will go." : "Waiting for a free villager.");
        waitingOrder = target;
      }
      continue;
    }
    const assigned = available.findIndex(fox => {
      if (fox.load) {
        if (fox.pendingOrder) fox.pendingOrder.target.claimed = null;
        target.claimed = fox;
        fox.pendingOrder = { type, target };
        if (building) showNotice("A villager is on the way.");
        needsDraw = true;
        return true;
      }
      return sendWorker(fox, type, target);
    });
    if (assigned >= 0) {
      if (!building && target.skin !== "golden tree") placeWorker(available[assigned], resource, target);
    } else target.blockedVersion = terrainVersion;
  }
}

const DROP_OFF_KINDS = { wood: "mill", stone: "quarry", food: "garden" };
const dropOffSites = resource => [...finishedBases(), ...landmarks.filter(item => item.kind === DROP_OFF_KINDS[resource]),
  ...constructionSites.filter(item => item.kind === DROP_OFF_KINDS[resource] && item.progress === 1)];
function shortestDropOff(from, resource, townHallsOnly = false) {
  const destinations = [];
  for (const site of dropOffSites(resource)) {
    if (site.door) destinations.push({ name: BASES[site.kind].name, goal: site.door });
    else if (!townHallsOnly) {
      const goals = workTargets(site);
      // Farms and quarries use their front entrance as a visible drop-off.
      for (const goal of resource === "wood" ? goals : goals.slice(0, 1)) destinations.push({ name: site.name, goal });
    }
  }
  const straight = ({ goal }) => Math.hypot(goal[0] - from.x, goal[1] - from.y);
  destinations.sort((a, b) => straight(a) - straight(b));
  let chosen = null;
  for (const destination of destinations) {
    // Nearest first, so once a route is shorter than the straight line to the next one, no other can beat it.
    if (chosen && straight(destination) >= chosen.length) break;
    if (!canStand(...destination.goal, from.radius)) continue;
    const path = findFoxPath(from, destination.goal);
    if (!path) continue;
    const points = [[from.x, from.y], ...path];
    const length = points.slice(1).reduce((total, point, index) =>
      total + Math.hypot(point[0] - points[index][0], point[1] - points[index][1]), 0);
    if (!chosen || length < chosen.length) chosen = { ...destination, path, length };
  }
  return chosen;
}

function startDelivery(fox, resource, amount) {
  // Harvested food must leave its source farm and reach the Town Hall.
  const farmHarvest = resource === "food" && fox.task?.type === "work" && fox.task.target?.kind === "garden";
  releaseTask(fox);
  fox.load = { resource, amount };
  const chosen = shortestDropOff(fox, resource, farmHarvest);
  fox.task = {
    type: "deliver", goal: chosen?.goal ?? deliveryPoint, destination: chosen?.name ?? "Town Hall",
    version: terrainVersion, path: chosen?.path ?? null,
  };
  needsDraw = true;
}

// A new building can close the way to a drop-off. Whoever carries a load there then looks for another one, once a second,
// so that they never stand still for good with a job waiting for them.
function rerouteDelivery(fox) {
  const { task, load: { resource } } = fox;
  if (villageTime < (task.rerouteAt ?? 0)) return;
  task.rerouteAt = villageTime + 1;
  const chosen = shortestDropOff(fox, resource, resource === "food");
  if (chosen) Object.assign(task, { goal: chosen.goal, destination: chosen.name, path: chosen.path, version: terrainVersion });
}

function updateWorkerTask(fox, dt) {
  const task = fox.task;
  if (task.version !== terrainVersion) {
    task.path = findFoxPath(fox, task.goal);
    task.version = terrainVersion;
  }
  if (!task.path) {
    if (fox.load) { rerouteDelivery(fox); return; }
    if (task.target) {
      task.target.blockedVersion = terrainVersion;
      if (task.type === "build" || task.type === "extract") task.target.progress = 0;
    }
    fox.retryAt = villageTime + .6;
    releaseTask(fox);
    return;
  }
  if (task.path.length && walkTo(fox, task.path[0], dt)) task.path.shift();
  if (task.path.length) return;

  fox.step = 0;
  if (task.type === "train") {
    // The barracks queue owns the timer, including while this fox is walking.
    return;
  } else if (task.type === "deliver") {
    const { resource, amount } = fox.load;
    resources[resource] = Math.max(resources[resource], Math.min(resources[resource] + amount, resource === "wood" ? woodRoom() : Infinity));
    if (resource === "wood") markOpeningProgress("deliveredWood");
    fox.load = null;
    releaseTask(fox);
    if (fox.pendingOrder) {
      const pending = fox.pendingOrder;
      fox.pendingOrder = null;
      pending.target.claimed = null;
      if (!sendWorker(fox, pending.type, pending.target)) {
        villageStatus.textContent = "Worker cannot reach the worksite";
        showNotice(villageStatus.textContent);
      }
    }
    if (amount === HAUL_LIMIT) {
      villageStatus.textContent = amount + " " + resource + " delivered";
      if (isVisible(fox)) floatLoot(fox.x, fox.y - 70, resource, amount, 1.4);
    }
    updateResourceHud();
    needsDraw = true;
  } else if (task.type === "leave") {
    fox.facing = fox.x <= villageFire(fox).x ? 1 : -1;
    fox.returnHome = false;
    releaseTask(fox);
  } else if (task.type === "pickup") {
    const pile = task.target;
    pile.amount -= task.load;
    if (!pile.amount) supplyPiles.splice(supplyPiles.indexOf(pile), 1);
    startDelivery(fox, pile.resource, task.load);
  } else if (task.type === "extract" || task.type === "build") {
    const duration = task.type === "build" ? task.target.broken ? REPAIR_SECONDS : BUILD_SECONDS : CLEAR_SECONDS / rulerBoost("gathering");
    task.readyAt ??= villageTime + duration;
    task.target.progress = clamp(1 - (task.readyAt - villageTime) / duration, 0, 1);
    needsDraw = true;
    if (villageTime + 1e-8 < task.readyAt) return;
    if (task.type === "build") {
      fox.resumeJob = true;
      releaseTask(fox);
      completeConstruction(task.target, fox);
      return;
    } else {
      fox.resumeJob = NEW_FIGHTS ? task.target.skin === "golden tree" : task.target.queued; // everyone else brings the pile home first
      clearWildSource(task.target);
      villageStatus.textContent = task.target.kind === "tree" ? "Tree chopped" : "Rock mined";
    }
    releaseTask(fox);
  } else if (task.target.kind === "berries") {
    fox.facing = Math.sign(task.target.bush.x - fox.x) || 1;
    task.readyAt ??= villageTime + PICK_SECONDS / rulerBoost("gathering");
    if (villageTime >= task.readyAt) {
      pickBush(task.target.bush);
      startDelivery(fox, "food", BERRY_TRIP);
    }
  } else if (villageTime >= (task.target.nextHarvestAt ?? 0)) {
    const { resource, interval } = task.target.production;
    task.target.nextHarvestAt = villageTime + interval / rulerBoost("gathering");
    const ready = (resource === "food" ? FARM_YIELD : 1) + (task.target.leftOver ?? 0), amount = Math.floor(ready);
    task.target.leftOver = ready - amount;
    startDelivery(fox, resource, amount);
  }
}

// Villagers at one settlement leave the supplies lying around another to whoever is closer.
function leftToOthers(fox, pile) {
  const away = ({ x, y }) => Math.hypot(x - pile.x, y - pile.y), far = away(fox);
  return far > GATHER_REACH && workers.some(other => other !== fox && !isWarrior(other) && other.assignment !== "training" && !isWaiting(other) &&
    (isFree(other) || other.assignment === pile.resource) && away(other) < far - NEARBY_WORK);
}
function updateWorkers(dt) {
  villageTime += dt;
  haulsLeft = HAULS_AT_ONCE;
  regrowBerries();
  fillHomes();
  const arriving = recruitment.findIndex(({ readyAt }) => villageTime >= readyAt);
  if (arriving !== -1) {
    const spot = recruitmentSpot();
    if (spot) {
      const recruit = createWorker(...spot);
      recruit.parking = campfireSpot(recruit);
      resources.population++;
      recruitment.splice(arriving, 1);
      explainOnce("arrival", "A villager joined you!", NEW_FIGHTS ? "They come while homes have room, and work where supplies are lowest." : "They come by themselves while homes have room. Cottages add more.", "fox", { basic: true });
      updateResourceHud();
      floatEvent(recruit.x, recruit.y - 64, "New villager", "#fff5d7", NEWS_SECONDS);
      villageStatus.textContent = "New villager arrived";
      needsDraw = true;
    }
  }
  if (recruitment.length && halls().some(isVisible)) needsDraw = true;
  updateBases();
  if (constructionSites.some(s => s.trainingQueue?.length && isVisible(s))) needsDraw = true;
  dispatchWorkOrders(constructionSites.filter(site => site.progress < 1 && (!site.broken || canBeRepaired(site))), "build");
  if (OLD_PLUS) payForRepairs();
  dispatchWorkOrders(harvestOrders, "extract");
  if (waitingOrder && (waitingOrder.claimed || !harvestOrders.includes(waitingOrder))) hideNotice();
  updateFreed();
  updateJobs();
  const byHaulPriority = [...workers].sort((a, b) => Number(a.assignment !== "idle") - Number(b.assignment !== "idle"));
  for (const fox of byHaulPriority) {
    if (isWarrior(fox) || fox.militia || (fox.assignment === "training" && !fox.task)) continue;
    if (fox.task) {
      updateWorkerTask(fox, dt);
      continue;
    }
    if (villageTime < fox.retryAt) continue;
    if (fox.returnHome) {
      const goal = fox.parking;
      if (Math.hypot(fox.x - goal[0], fox.y - goal[1]) < 1) {
        fox.returnHome = false;
      } else {
        fox.task = { type: "leave", goal, version: terrainVersion, path: findFoxPath(fox, goal) };
        continue;
      }
    }
    if (fox.resumeJob) {
      fox.resumeJob = false;
      if (assignRecurringTask(fox)) continue;
    }
    if (isWaiting(fox)) {
      fox.returnHome = Math.hypot(fox.x - fox.parking[0], fox.y - fox.parking[1]) >= 1;
      if (!fox.returnHome) fox.retryAt = villageTime + .6;
      continue;
    }
    // Villagers without a job bring in supplies of any kind, and gatherers whom nobody placed those that no one else would.
    const hauls = resource => !(resource === "wood" && woodFull) && (fox.assignment === resource || isFree(fox) && !fox.workplace && (!NEW_FIGHTS || fox.assignment === "idle" || !countOf(resource)));
    const piles = supplyPiles.filter(pile => pile.amount > pile.reserved &&
      pile.blockedVersion !== terrainVersion && hauls(pile.resource) && !leftToOthers(fox, pile));
    piles.sort((a, b) => Math.hypot(a.x - fox.x, a.y - fox.y) - Math.hypot(b.x - fox.x, b.y - fox.y));
    if (!startNearestTask(fox, "pickup", piles) && !assignRecurringTask(fox)) {
      fox.retryAt = villageTime + .6;
      if (fox.assignment === "idle" && Math.hypot(fox.x - fox.parking[0], fox.y - fox.parking[1]) >= 1) {
        fox.parking = campfireSpot(fox);
        fox.returnHome = true;
        fox.retryAt = 0;
      }
    }
    if (fox.task || fox.assignment === "idle") fox.stuckSince = null;
    else fox.stuckSince ??= villageTime;
  }
  for (const resource of ["wood", "stone"]) {
    const things = resource === "wood" ? "trees" : "rocks";
    // Nothing is left within reach of any drop-off, so everyone on it looks for another job.
    const affected = workers.filter(fox => fox.assignment === resource && !fox.workplace);
    if (!affected.length || affected.some(fox => fox.task || fox.load) || hasWork(resource)) continue;
    for (const fox of affected) {
      assignWorker(fox, "idle");
      fox.idleReason = `No more ${things} to ${resource === "wood" ? "chop" : "mine"} within reach`;
    }
    villageStatus.textContent = `No ${things} within reach`;
    if (resource === "wood") showVillageAlert("Out of trees", "Build a lumber camp by more trees.");
    else if (!isCamp()) tellStoneGone();
    else showVillageAlert("Nearby stone is gone", "Tap rocks farther away.");
    needsDraw = true;
  }
  noticeStoneGone();
  if (villageDialog.open && !villagersPanel.hidden) refreshArrivals(); // every frame, so that its bar fills smoothly
  if (villageDialog.open && villageTime >= nextStaffRefresh) {
    if (selectedFox) refreshFoxJobs();
    else {
      refreshStaffing();
      refreshHomes();
    }
    nextStaffRefresh = villageTime + .25;
  }
}

function nearBarracks() {
  return constructionSites.filter(site => site.kind === "barracks" && site.progress === 1 &&
    circleOverlaps(footprintBounds(site, site.footprint), king, 92))
    .sort((a, b) => Math.hypot(a.x-king.x,a.y-king.y)-Math.hypot(b.x-king.x,b.y-king.y))[0] || null;
}
function refreshBarracksAction() {
  barracksButton.hidden = !ruler || !help.hidden || !buildMenu.hidden || !!placement ||
    villageDialog.open || (villageDialog.open && !barracksPanel.hidden) || !nearBarracks();
}
// Shows "villagers", "train" or "upgrades". The last two share the barracks panel.
// Upgrades start on swordsmen, whatever was shown last.
function showVillageTab(tab) {
  const barracks = tab !== "villagers";
  if (barracks) { barracksTab = tab; shownWarrior = "swordsman"; }
  selectedFox = null;
  villagersPanel.hidden = barracks;
  barracksPanel.hidden = !barracks;
  document.querySelector("#village-title").textContent = { villagers: "Village", train: "Train", upgrades: "Upgrades" }[tab];
  document.querySelector("#village-homes").hidden = barracks;
  villageDialog.classList.toggle("slim", barracks);
  showFullTrain(false);
  document.querySelector("#army-line").hidden = document.querySelector("#perks-owned").hidden = document.querySelector("#upgrades-less").hidden = true;
  document.querySelector("#recruit-panel").hidden = false;
  document.querySelector("#village-details").hidden = true;
  document.querySelector("#fox-jobs").hidden = true;
  if (villageDialog.open) refreshMenuButtons();
  if (barracks) {
    selectedBarracks = nearBarracks() || constructionSites.filter(site => site.kind === "barracks" && site.progress === 1)
      .sort((a, b) => Math.hypot(a.x - king.x, a.y - king.y) - Math.hypot(b.x - king.x, b.y - king.y))[0] || null;
    refreshBarracks();
  } else { refreshHomes(); refreshStaffing(); refreshNewcomers(); }
  villageDialog.scrollTop = 0;
}
// Three of the main buttons share one dialog, so light up the one being shown.
const MENU_BUTTONS = { villagers: "#village-shortcut", train: "#warriors-shortcut", upgrades: "#upgrades-shortcut" };
const shownMenu = () => !villageDialog.open ? null : barracksPanel.hidden ? "villagers" : barracksTab;
function refreshMenuButtons() {
  const shown = shownMenu();
  for (const [menu, button] of Object.entries(MENU_BUTTONS))
    document.querySelector(button).setAttribute("aria-expanded", String(menu === shown || menu === "upgrades" && !upgradeTray.hidden));
}
function showVillageDialog() {
  if (!villageDialog.open) villageDialog.show();
  refreshMenuButtons();
}
function closeVillageDialog() {
  if (villageDialog.open) villageDialog.close();
  refreshMenuButtons();
}
function openBarracks(tab = "train") {
  clearInput(); setHelp(false); closeBuild();
  showVillageTab(tab);
  showVillageDialog();
}

function refreshBarracks() {
  document.querySelector("#barracks-empty").hidden = Boolean(selectedBarracks);
  const broken = constructionSites.some(site => site.kind === "barracks" && site.broken);
  document.querySelector("#barracks-empty p").textContent = broken ? "Broken. Waiting for repairs."
    : barracksLocked() ? `Grow into a ${GROWTH[0].name} to build a barracks.` : barracksTab === "upgrades" ? "Build a barracks to unlock upgrades." : "Build a barracks to train warriors.";
  document.querySelector("#barracks-build").hidden = broken;
  document.querySelector("#barracks-build").textContent = barracksLocked() ? "Open Village" : "Open Build";
  document.querySelector("#barracks-ready").hidden = !selectedBarracks;
  refreshSpearmen();
  refreshHomeGuard();
  refreshPerks();
  document.querySelector("#train-view").hidden = barracksTab !== "train";
  document.querySelector("#upgrade-view").hidden = barracksTab !== "upgrades";
  document.querySelector("#army-line").hidden = barracksTab !== "train" || !selectedBarracks;
  document.querySelector("#upgrades-less").hidden = barracksTab !== "upgrades" || !hasBarracks();
  if (barracksTab === "train") refreshTraining();
  for (const tab of barracksPanel.querySelectorAll("[data-warrior-tab]"))
    tab.setAttribute("aria-pressed", String(tab.dataset.warriorTab === shownWarrior));
  // The King has health and a boost, and only ever gets upgrades.
  document.querySelector("#king-stats").hidden = shownWarrior !== "king";
  const owlRecovery = king.kind === "owl" ? flyCooldown() : null;
  document.querySelector("#king-effect").textContent = ruler.effect;
  document.querySelector("#king-rest").parentElement.hidden = owlRecovery === null;
  document.querySelector("#king-rest").textContent = owlRecovery ? `${owlRecovery}s` : "None";
  document.querySelector("#king-health").textContent = ruler.health;
  document.querySelector("#king-boost").textContent = boostText(upgrades.king.emblem.tool);
  document.querySelector("#king-boost-name").textContent = ruler.boost;
  if (!selectedBarracks) document.querySelector("#training-status").textContent = "";
  refreshUpgrades();
}
// The Train menu: a picture for each kind that trains one, with its own line right below. What holds the line up is in the title row.
function refreshTraining() {
  const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  const full = !canOrder(), { brief, need } = trainingOutlook(), short = need !== "ready";
  const status = document.querySelector("#army-status");
  status.dataset.need = need;
  document.querySelector("#self-train").setAttribute("aria-checked", String(selfTraining.on));
  setText(status, brief);
  for (const card of barracksPanel.querySelectorAll("[data-train]")) {
    const job = card.dataset.train, order = card.querySelector("[data-order]"), count = inLine(job);
    order.disabled = full;
    order.classList.toggle("short", short); // with enough food it still joins the line, and waits there for a villager
    for (const [name, value] of Object.entries({ health: healthOf(job), attack: Math.round(attackOf(job)), defense: NEW_FIGHTS ? gearShare(job, "armor") : defenseOf(job) }))
      setText(card.querySelector(`[data-stat="${name}"]`), String(value));
    const readyAt = Math.min(...trainingLine().filter(entry => entry.job === job && entry.readyAt).map(entry => entry.readyAt));
    const left = readyAt < Infinity ? Math.max(0, readyAt - villageTime) : null;
    showLine(card.querySelector("[data-cancel]"), count, left, left === null ? 0 : 1 - left / TRAIN_SECONDS, `${JOB_NAMES[job][count === 1 ? 0 : 1]} in line`);
  }
  refreshSquadSplit();
}
// Who is on the way, over the foot of the picture that called them: how many are in line, and the time left for the first. Only
// its × cancels one, as a tap anywhere else on the picture calls another.
function showLine(cancel, count, left, progress, name) {
  const line = cancel.parentElement;
  line.hidden = !count;
  const [waiting, time] = line.querySelectorAll("b, small");
  for (const [label, text] of [[waiting, `+${count}`], [time, left === null ? "in line" : `${Math.ceil(left)}s`]])
    if (label.textContent !== text) label.textContent = text;
  line.style.setProperty("--done", clamp(progress, 0, 1) * 100 + "%");
  cancel.setAttribute("aria-label", `${count} ${name}. Cancel one`);
}
// The small menu holds what is used most. The full one adds everyone's strength and the home guard.
function showFullTrain(full) {
  villageDialog.classList.toggle("full", full);
  const button = document.querySelector("#train-full");
  button.querySelector("span").textContent = full ? "Show less" : "Full menu";
  button.setAttribute("aria-expanded", String(full));
  document.querySelector("#train-more").hidden = !full;
  if (full) clearInput();
  clearSpare();
}
// A bar split between the kinds of warriors in exact proportion, with a − and a + for each kind below it. A − moves a warrior to the
// gray part of the bar, and a + gives a gray one its kind, or takes one from the largest other kind when none is gray. Gray is
// only a mark in this menu: until a + changes them, warriors keep their kind, and closing the menu clears the marks.
const spare = Object.fromEntries(WARRIOR_JOBS.map(job => [job, 0]));
const spareCount = () => Object.values(spare).reduce((sum, count) => sum + count, 0);
function clearSpare() { for (const job of WARRIOR_JOBS) spare[job] = 0; }
function refreshSquadSplit() {
  const counts = Object.fromEntries(WARRIOR_JOBS.map(job => [job, countOf(job)])), split = document.querySelector("#squad-split");
  for (const job of WARRIOR_JOBS) spare[job] = inFight() ? 0 : Math.min(spare[job], counts[job]); // some may have fallen
  const free = spareCount();
  split.style.setProperty("--found", WARRIOR_JOBS.filter(knows).length);
  if (NEW_FIGHTS) split.querySelector("strong").textContent = armySize() > armyMost() ? `Your army: ${armySize()}, full at ${armyMost()}` : `Your army: ${armySize()} of ${armyMost()}`;
  document.querySelector("#squad-free").textContent = inFight() ? "Not during a fight" : free ? `${free} to place` : "Switching is free";
  for (const [job, count] of [...Object.entries(counts), ["free", free]]) {
    const part = split.querySelector(`[data-split="${job}"]`), shown = count - (spare[job] ?? 0);
    part.hidden = !shown;
    part.style.flexGrow = shown;
    if (job === "free") continue;
    split.querySelector(`[data-split-count="${job}"]`).textContent = shown;
    split.querySelector(`[data-free="${job}"]`).disabled = !shown || inFight();
    split.querySelector(`[data-switch="${job}"]`).disabled = inFight() || !spare[job] && !counts[giverTo(job)];
  }
}
function freeWarrior(job) {
  if (inFight() || countOf(job) <= spare[job]) return;
  spare[job]++;
  refreshBarracks();
}
const warriorCount = (job, count) => `${count} ${JOB_NAMES[job][count === 1 ? 0 : 1]}`;
// In the new fights the Train menu has a place for each of the four troops in the order they are found, and a shadow until then.
if (NEW_FIGHTS) {
  document.body.classList.add("new-fights");
  for (const order of document.querySelectorAll("[data-order]")) {
    order.setAttribute("aria-label", order.getAttribute("aria-label").replace("25 food", costLabel(TRAIN_COST)));
    const price = order.querySelector(".tile-price"), cost = price.querySelector(".cost");
    price.replaceChildren(cost); // two supplies leave no room for a word
    showCost(cost, TRAIN_COST);
  }
  const names = { cavalry: "Rider" }, cards = document.querySelector(".train-cards"), kinds = document.querySelector(".squad-switch"), split = document.querySelector(".split-bar"), counts = document.querySelector("#squad-count");
  const copy = (element, job) => {
    const made = element.cloneNode(true), swap = text => text.replaceAll("archers", "cavalry").replaceAll("Archers", "Cavalry").replaceAll("Archer", names[job]).replaceAll("archer", job);
    for (const part of [made, ...made.querySelectorAll("*")]) for (const { name, value } of [...part.attributes]) if (/archer/i.test(value)) part.setAttribute(name, name === "aria-label" ? swap(value).replace("One cavalry", "One rider").replace("one to cavalry", "one to rider") : swap(value));
    for (const part of made.querySelectorAll("strong, .kind > span:first-child")) part.textContent = swap(part.textContent);
    if (made.matches(".kind")) made.firstElementChild.textContent = "Cavalry";
    return made;
  };
  const archer = cards.querySelector('[data-train="archer"]'), order = (holder, name, last) => holder.append(...["swordsman", "spearman", "archer", "cavalry"].map(job => holder.querySelector(`[${name}="${job}"]`)), ...(last ? [holder.querySelector(last)] : []));
  cards.append(copy(archer, "cavalry"));
  kinds.append(copy(kinds.querySelector('[data-kind="archer"]'), "cavalry"));
  split.append(copy(split.querySelector('[data-split="archer"]'), "cavalry"));
  counts.append(copy(counts.querySelector('[data-part="archer"]'), "cavalry"));
  order(cards, "data-train"); order(kinds, "data-kind"); order(split, "data-split", '[data-split="free"]'); order(counts, "data-part", '[data-part="home"]');
  for (const job of ["archer", "cavalry"]) {
    const note = cards.querySelector(".learn-note").cloneNode(true);
    note.querySelector("strong").textContent = job === "archer" ? "Archer" : "Rider";
    note.querySelector("canvas").dataset.warriorFace = job;
    note.querySelector(".tile-price").textContent = plans[job].from;
    cards.querySelector(`[data-train="${job}"]`).append(note);
  }
}
if (NEW_FIGHTS) {
  document.querySelector("#help-build span + span").innerHTML = "Every camp you win is <strong>your land</strong>. An outpost rises there, or you build a town hall for wood, and freed villagers farm the land. At its campfire, tap <strong>Travel</strong> to go to any other place you hold.";
  document.querySelector("#help-train-cost").textContent = costLabel(TRAIN_COST);
  document.querySelector("#help-jobs").innerHTML = "<strong>Tap</strong> a tree, berry bush or farm. The nearest free villager works there and stays in that job.";
  document.querySelector("#help-newcomers").innerHTML = "New villagers go to an empty farm, or join whatever you are shortest of. Choose another job for them under <strong>Village</strong>, or <strong>tap one</strong> to change theirs.";
  document.querySelector("#help-food").innerHTML = "Each farm needs one villager. Three can <strong>pick berries</strong> at one bush.";
  document.querySelector("#grow-help span + span").innerHTML = `Win land to grow. <strong>${GROWTH[0].camps} camp</strong> lets you grow into a Village, and <strong>${GROWTH[1].camps} camps</strong> into a Town with bronze gear and an army of up to ${ARMY_MOST[2]}. Each holds more wood.`;
  document.querySelector("#help-renown span + span").innerHTML = "The more camps you hold, the <strong>stronger</strong> all your warriors are.";
  document.querySelector("#help-fallen").innerHTML = `Warriors who are <strong>knocked out</strong> wake up at your nearest town hall or outpost after the fight. Each takes <strong>${RECOVER_FOOD} food</strong> to heal, or a long rest.`;
}
// Spearmen always have a card in the Train menu, so its height never changes: an outline, then a gold button to learn them, then
// their count. The Upgrades menu shows
// their outline until then, and offers the same.
function refreshSpearmen() {
  const known = learned.spearman, found = hasPlan("spearman"), waiting = found && !known;
  document.querySelector("#train-view").classList.toggle("three", known);
  if (NEW_FIGHTS) barracksPanel.querySelector('[data-warrior-tab="archer"]').hidden = !learned.archer;
  barracksPanel.querySelector('[data-warrior-tab="cavalry"]').hidden = !learned.cavalry;
  if (NEW_FIGHTS) for (const job of ["archer", "cavalry"]) {
    document.querySelector(`[data-train="${job}"]`).classList.toggle("unknown", !learned[job]);
    document.querySelector(`[data-train="${job}"] [data-order]`).classList.toggle("new-kind", untried(job));
    document.querySelector(`[data-kind="${job}"]`).hidden = !learned[job] && !countOf(job);
  }
  for (const part of document.querySelectorAll("#train-view .spear-part")) {
    if (!part.matches("[data-train], [data-cancel]")) part.hidden = !known;
  }
  const row = barracksPanel.querySelector('[data-train="spearman"]');
  row.classList.toggle("learn", waiting);
  row.classList.toggle("unknown", !found && !known);
  document.querySelector("#upgrade-view").classList.toggle("unlearned", shownWarrior === "spearman" && !known);
  const tab = barracksPanel.querySelector('[data-warrior-tab="spearman"]'), card = document.querySelector("#spear-plan");
  tab.classList.toggle("unknown", !found);
  card.hidden = known || shownWarrior !== "spearman";
  card.classList.toggle("unknown", !found);
  card.querySelector("h3").textContent = found ? "Spearmen" : "Not learned yet";
  card.querySelector("p").textContent = found ? "Strong against boars, bears, porcupines and chieftains." : plans.spearman.from;
  const missing = missingSupplies(SPEAR_COST);
  for (const button of barracksPanel.querySelectorAll("[data-learn]")) {
    button.hidden = !waiting;
    button.disabled = !hasBarracks() || missing.length > 0;
    button.querySelector("b").textContent = missing.length ? `Need ${missing.join(" and ")}` : button.closest("[data-train]") ? "Learn" : "Learn to train spearmen";
    showCost(button.querySelector(".cost"), missing.length ? {} : SPEAR_COST);
  }
}
function learnSpearmen() {
  if (learned.spearman || !hasPlan("spearman") || !hasBarracks() || missingSupplies(SPEAR_COST).length) return;
  for (const [name, amount] of Object.entries(SPEAR_COST)) resources[name] -= amount;
  learned.spearman = true;
  // Their first spear is as good as the swordsmen's swords, so that they don't start far behind.
  const { tool, level } = upgrades.swordsman.weapon;
  Object.assign(upgrades.spearman.weapon, { tool, level });
  updateResourceHud(); refreshBarracks();
  showNotice("Spearmen can join you now.");
  needsDraw = true;
}
for (const button of barracksPanel.querySelectorAll("[data-learn]")) button.addEventListener("click", learnSpearmen);
function nextUpgrade(job, part) {
  const { tool, level, levels = UPGRADE_LEVELS, names } = upgrades[job][part];
  if (level < levels) return { cost: { [levelSupply(part, tool)]: upgradeLevelCosts[tool][level] }, label: "Improve" };
  if (tool + 1 === names.length) return null;
  const locked = toolLocked(job, tool + 1);
  return { cost: locked ? {} : toolCost(job, tool + 1), label: gearName(job, part, tool + 1), locked };
}
function upgradeEffect(job, part) {
  if (part === "emblem") return `${ruler.boost} ${boostText(upgrades.king.emblem.tool)}`;
  if (NEW_FIGHTS) return `${capitalized(part === "weapon" ? "attack" : "defense")} ${gearShare(job, part)}`;
  return part === "weapon" ? `Attack ${Math.round(attackOf(job))}` : `Defense ${defenseOf(job)}`;
}
const gearShare = (job, part, extra = 0) => `+${Math.round(((part === "weapon" ? mightOf : toughnessOf)(job, extra) - 1) * 100)}%`;
// What the next purchase adds, in points.
function upgradeGain({ level, levels, perTool }) {
  if (levels === 0 && perTool) return perTool;
  return level < UPGRADE_LEVELS ? UPGRADE_PER_LEVEL : UPGRADE_PER_TOOL - UPGRADE_LEVELS * UPGRADE_PER_LEVEL;
}
function missingSupplies(cost) {
  return Object.entries(cost).filter(([name, amount]) => resources[name] < amount)
    .map(([name, amount]) => `${amount - resources[name]} more ${name}`);
}
// Stars for the ranks reached, what they add, and how far the next one is.
const shownTab = () => barracksPanel.hidden ? "villagers" : barracksTab;
function refreshRenown() {
  const row = document.querySelector("#renown"), rank = renownRank(), next = RENOWN_RANKS[rank];
  row.hidden = !renownPoints();
  if (NEW_FIGHTS) row.querySelector("strong").textContent = "Camps held";
  row.querySelector(".pips").replaceChildren(...RENOWN_RANKS.map((_, index) => {
    const pip = document.createElement("i");
    pip.classList.toggle("on", index < rank);
    return pip;
  }));
  row.querySelector("small").textContent = renownLabel() || (NEW_FIGHTS ? "Win more land for stronger warriors" : "Beat camps for stronger warriors");
  row.querySelector("output").textContent = next ? `${renownPoints()} / ${next.at}` : "Complete";
}
function refreshUpgrades() {
  refreshRenown();
  const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  // Each tab says how many upgrades the village can pay for there. A shield that swordsmen and spearmen share counts on both.
  for (const badge of barracksPanel.querySelectorAll("[data-tab-ready]")) {
    const kind = badge.dataset.tabReady, parts = kind === "king" ? ["emblem"] : kind === "spearman" && !learned.spearman ? ["weapon"] : ["weapon", "armor"];
    const ready = kind === "cavalry" && !learned.cavalry ? 0 : parts.filter(part => trayOffer(kind, part, "").open).length;
    badge.hidden = !ready;
    setText(badge, String(ready));
  }
  const job = shownWarrior;
  const gear = job + king.kind + hasPlan("steel") + Object.values(upgrades).flatMap(ladders => Object.values(ladders).map(ladder => ladder.tool)).join();
  if (barracksPanel.dataset.gear !== gear) {
    barracksPanel.dataset.gear = gear;
    for (const face of barracksPanel.querySelectorAll("[data-warrior-face]")) {
      const shown = face.dataset.warriorFace;
      drawPortrait(face, shown === "king" ? king.kind : "fox", shown);
    }
    for (const card of barracksPanel.querySelectorAll("[data-ladder]")) {
      const ladder = upgrades[job][card.dataset.ladder];
      card.hidden = !ladder;
      if (ladder) drawToolPath(card.querySelector(".tool-path"), job, card.dataset.ladder);
    }
  }
  for (const card of barracksPanel.querySelectorAll("[data-ladder]")) {
    const part = card.dataset.ladder, ladder = upgrades[job][part], button = card.querySelector("[data-upgrade]");
    if (!ladder) continue;
    const next = nextUpgrade(job, part), missing = next ? missingSupplies(next.cost) : [];
    const levels = ladder.levels ?? UPGRADE_LEVELS, newTool = Boolean(next) && ladder.level === levels;
    const after = part === "emblem" ? boostText(Math.min(ladder.tool + 1, ladder.names.length - 1))
      : NEW_FIGHTS ? gearShare(job, part, upgradeGain(ladder)) : Math.round((part === "weapon" ? attackOf : defenseOf)(job, upgradeGain(ladder)));
    const effect = next ? `${upgradeEffect(job, part).replace(" steps", "")}\u00a0→\u00a0${after}` : upgradeEffect(job, part);
    setText(card.querySelector("strong"), gearName(job, part, ladder.tool).split(" and ")[0]);
    const shared = card.querySelector(".shared");
    if (shared) shared.hidden = job !== "spearman" && !(NEW_FIGHTS && job === "swordsman");
    card.querySelectorAll(".pips").forEach((pips, tool) => {
      const bought = tool < ladder.tool ? levels : tool === ladder.tool ? ladder.level : 0;
      [...pips.children].forEach((pip, index) => pip.classList.toggle("on", index < bought));
    });
    button.classList.toggle("new-tool", newTool && !next.locked);
    button.classList.toggle("complete", !next);
    const shownEffect = part === "emblem" ? effect.replace(ruler.boost, "").trim() : effect;
    setText(button.querySelector("b"), next?.locked ? "" : newTool ? next.label.split(" and ")[0] : next ? shownEffect : "Complete");
    setText(button.querySelector("small"), next?.locked ? lockReason(job, ladder.tool + 1) : newTool || !next ? shownEffect : "");
    showCost(button.querySelector(".cost"), next ? next.cost : {});
    button.disabled = !selectedBarracks || !next || next.locked || missing.length > 0;
    const ironNote = card.querySelector(".iron-note");
    if (ironNote) ironNote.hidden = !next?.cost.iron || resources.iron >= next.cost.iron;
    const label = !next ? `${ladder.names[ladder.tool]} complete` : next.locked ? `${next.label}: ${lockReason(job, ladder.tool + 1)}` :
      `${newTool ? "Buy " + next.label : "Improve " + ladder.names[ladder.tool]}, ${effect.replace("→", "to")}, ${costLabel(next.cost)}` +
        (levels ? `. Level ${ladder.level} of ${levels}` : "") + (missing.length ? `. Needs ${missing.join(", ")}` : "");
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
  }
}
// Every tool of a ladder in order: owned ones, the one in use, and the ones ahead. A padlock marks tools that need iron.
function drawToolPath(path, job, part) {
  const { tool: current, names } = upgrades[job][part];
  path.replaceChildren(...names.map((name, tool) => {
    const step = document.createElement("li"), art = document.createElement("canvas");
    step.className = tool < current ? "owned" : tool === current ? "current" : "ahead";
    step.title = name;
    step.classList.toggle("unknown", toolLocked(job, tool) && !needsTown(job, tool));
    drawTool(art, job, part, tool);
    step.append(art);
    // Under each tool, a dot for each small level. A King's gear has none, so each tier is a level of its own.
    const label = document.createElement("small");
    if (job === "king") label.textContent = `Level ${tool + 1}`;
    else if (job === "cavalry") label.textContent = tool ? `+${Math.round(tool * RIDER_PER_TOOL * SHARE_PER_POINT * 100)}%` : "";
    else {
      label.className = "pips";
      label.append(...Array.from({ length: UPGRADE_LEVELS }, () => document.createElement("i")));
    }
    step.append(label);
    if (tool > current && toolCost(job, tool).iron) {
      const lock = document.createElement("span");
      lock.className = "icon lock";
      step.append(lock);
    }
    return step;
  }));
}
function buyUpgrade(job, part) {
  const ladder = upgrades[job][part], next = nextUpgrade(job, part);
  if (!hasBarracks() || !next || next.locked || missingSupplies(next.cost).length) return;
  for (const [name, amount] of Object.entries(next.cost)) resources[name] -= amount;
  if (ladder.level < (ladder.levels ?? UPGRADE_LEVELS)) ladder.level++;
  else { ladder.tool++; ladder.level = 0; }
  if (job !== "king" && part === "weapon" && ladder.tool > 0) markOpeningProgress("newWeapon");
  updateResourceHud(); refreshBarracks();
  document.querySelector("#training-status").textContent =
    `${gearName(job, part, ladder.tool)}: ${upgradeEffect(job, part)} for ${job === "king" ? "the King" : "every " + JOB_NAMES[job][0]}.`;
  needsDraw = true;
}
// Warriors the player ordered who haven't started yet, first come, first served. Each needs enough food in store to join, and pays
// once there is a villager for them. A few villagers always stay at work.
const trainingOrders = [];
const LINE_MOST = 40, WORKERS_KEPT = [4, 8], LINE_AT_ONCE = 2, ROOM_NOTICE_EVERY = 180;
const army = { nextCheck: 0, roomNoticeAt: 0 };
// The switch in the Train menu: the village trains warriors by itself until half of it are warriors, which also replaces the fallen.
// Taps still add more. `mix` is how many of each kind there were when the player last chose, so losses don't change its shares.
const selfTraining = { on: false, mix: Object.fromEntries(WARRIOR_JOBS.map(job => [job, 0])) };
const armyMost = () => ARMY_MOST[town.stage];
const armySize = () => WARRIOR_JOBS.reduce((sum, job) => sum + countOf(job) + inLine(job), 0) + losses.knocked.length; // those knocked out come back
const armyLimit = () => Math.max(0, Math.min(NEW_FIGHTS ? armyMost() : Infinity, Math.floor(resources.population / 2), resources.population - WORKERS_KEPT[1])); // a small village needs its workers first
const mixTotal = () => Object.values(selfTraining.mix).reduce((sum, count) => sum + count, 0);
function setSelfTraining(on) {
  selfTraining.on = on;
  if (!mixTotal()) for (const job of WARRIOR_JOBS) selfTraining.mix[job] = countOf(job) + inLine(job);
  army.nextCheck = 0;
  document.querySelector("#training-status").textContent = on ? "The village trains warriors by itself" : "Warriors train only when you tap";
  updateArmy(); refreshBarracks(); needsDraw = true;
}
// The player adds one of a kind, takes one away, or switches one. The shares are first brought to the size the army has now.
function changeMix(changes) {
  const { mix } = selfTraining, total = mixTotal(), size = armySize();
  for (const job of WARRIOR_JOBS) mix[job] = Math.max(0, (total ? mix[job] * size / total : 0) + (changes[job] ?? 0));
}
// The kind that is furthest behind its share. With no choice made yet, swordsmen and archers in turn.
// With the new fights, a kind that was unlocked waits until the player has trained one.
function nextInMix() {
  const known = WARRIOR_JOBS.filter(job => knows(job) && !(NEW_FIGHTS && plans[job] && !selfTraining.mix[job])), chosen = known.some(job => selfTraining.mix[job] > 0);
  const filled = job => (countOf(job) + inLine(job) + 1) / (chosen ? selfTraining.mix[job] : job === "spearman" && !NEW_FIGHTS ? 0 : 1);
  return known.sort((a, b) => filled(a) - filled(b))[0];
}
const finishedBarracks = () => constructionSites.filter(site => site.kind === "barracks" && site.progress === 1);
const hasBarracks = () => finishedBarracks().length > 0;
const countOf = job => workers.filter(fox => fox.assignment === job).length;
const trainingLine = () => constructionSites.flatMap(site => site.trainingQueue ?? []);
// Everyone of a kind on the way, training or not.
const inLine = job => trainingLine().filter(entry => entry.job === job).length + trainingOrders.filter(order => order === job).length;
const hasRoom = () => resources.population + recruitment.length < resources.capacity;
// Whether someone can leave their work to train, with enough villagers left to feed and supply the rest.
function spareVillagers() {
  const working = workers.filter(fox => !isWarrior(fox) && fox.assignment !== "training" && !fox.militia).length;
  return Math.max(0, Math.min(working - clamp(Math.ceil(resources.population / 4), ...WORKERS_KEPT), workers.filter(isFree).length));
}
const canSpareVillager = () => spareVillagers() > 0;
// What one more warrior still lacks, given how much there is of each supply.
function shortFor(have) {
  const name = Object.keys(TRAIN_COST).find(name => have(name) < TRAIN_COST[name]);
  return name && { name, words: `${Math.ceil(TRAIN_COST[name] - have(name))} ${name}` };
}
// What the line waits for, in words, whether that is room or a villager, and a brief version for the Train menu's title row. Everyone in
// line is already paid for.
function armyStatus() {
  if (!trainingOrders.length) return { text: trainingLine().length ? "In training" : "Tap a warrior to train one" };
  if (canSpareVillager()) return { text: "In training" };
  if (recruitment.length) {
    const wait = Math.max(1, Math.ceil(nextRecruitAt() - villageTime));
    return { need: "villager", brief: `Villager in ${wait}s`, text: `Next villager in ${wait}s` };
  }
  return hasRoom() ? { need: "villager", brief: "On the way", text: "New villagers are on the way" }
    : { need: "room", brief: "Build a cottage", text: "Too few villagers. Build a cottage" };
}
// What the next tap on a warrior would do, for the Train menu's title row: how many more can train at once, or what they would wait
// for. Those already in line count first.
// What is left of a supply for new orders. Food for the wounded stays aside until the player has decided about them.
const leftForOrders = name => Math.floor(resources[name]) - (name === "food" && healing.open ? owing().length * RECOVER_FOOD : 0);
const armyFull = () => NEW_FIGHTS && armySize() >= armyMost();
const canOrder = () => !armyFull() && trainingLine().length + trainingOrders.length < LINE_MOST && !shortFor(leftForOrders);
function trainingOutlook() {
  if (armyFull()) return { brief: `Full (${armyMost()})`, need: "villager" };
  const { brief, need } = armyStatus(), orders = trainingOrders.length;
  const short = shortFor(leftForOrders);
  if (short) return { brief: `Need ${short.words}`, need: short.name };
  if (need) return { brief, need };
  const free = spareVillagers() - orders - trainingLine().filter(entry => !entry.fox).length;
  if (free < 0) return { brief: `${-free} waiting`, need: "villager" };
  if (!free) return { brief: "Nobody free", need: "villager" };
  return { brief: `${Math.min(free, NEW_FIGHTS ? armyMost() - armySize() : Infinity, ...Object.keys(TRAIN_COST).map(name => Math.floor(leftForOrders(name) / TRAIN_COST[name])))} can train`, need: "ready" };
}
// Each warrior is paid for as they join the line, and whoever leaves it is paid back.
function payForWarriors(count) {
  for (const [name, amount] of Object.entries(TRAIN_COST)) resources[name] -= amount * count;
  updateResourceHud();
}
function orderWarrior(job) {
  if (!hasBarracks() || !knows(job) || !canOrder()) return;
  payForWarriors(1);
  changeMix({ [job]: 1 });
  trainingOrders.push(job);
  army.nextCheck = 0;
  document.querySelector("#training-status").textContent = `${capitalized(job)} added to the line`;
  updateArmy(); refreshBarracks(); needsDraw = true;
}
// The last one of that kind leaves the line, and the one in training only when nobody waits.
function cancelOrder(job) {
  if (inLine(job)) changeMix({ [job]: -1 });
  const index = trainingOrders.lastIndexOf(job), entries = trainingLine().filter(entry => entry.job === job);
  if (index < 0) { cancelTraining(entries.findLast(entry => !entry.readyAt) ?? entries.at(-1)); return; }
  trainingOrders.splice(index, 1);
  payForWarriors(-1);
  army.nextCheck = 0;
  document.querySelector("#training-status").textContent = "Training canceled";
  refreshBarracks(); needsDraw = true;
}
function updateArmy() {
  if (villageTime < army.nextCheck) return;
  army.nextCheck = villageTime + 1;
  if (hasBarracks() && trainingOrders.length && canSpareVillager() && trainWarrior(trainingOrders[0], true)) trainingOrders.shift();
  if (selfTraining.on && !healing.open && hasBarracks() && !trainingOrders.length && armySize() < armyLimit() && canSpareVillager()) trainWarrior(nextInMix());
  if (trainingOrders.length && armyStatus().need === "room" && !inFight() && villageTime >= army.roomNoticeAt) {
    army.roomNoticeAt = villageTime + ROOM_NOTICE_EVERY;
    showNotice("Too few villagers to train. Build a cottage.");
  }
}
// Joins the shortest line. Only a few wait at once, so that supplies aren't tied up when the village trains by itself.
function trainWarrior(job, paid = false) {
  const site = finishedBarracks().sort((a, b) => (a.trainingQueue?.length ?? 0) - (b.trainingQueue?.length ?? 0))[0];
  if (!site || (site.trainingQueue?.length ?? 0) >= LINE_AT_ONCE || !paid && missingSupplies(TRAIN_COST).length) return false;
  (site.trainingQueue ||= []).push({ fox: null, job });
  if (!paid) payForWarriors(1);
  enlistTrainees(site);
  villageStatus.textContent = "Warrior training queued";
  needsDraw = true;
  return true;
}
// "Show less" in the Upgrades menu opens a low tray over the running game, with the next upgrade of every kind of gear under the warrior it is
// for, each always in the same place. The shield lies under swordsmen and spearmen, who share it. A tap buys it and shows the one after. The button counts those the village can pay for. The full ladders
// are behind "Full menu".
const upgradeTray = document.querySelector("#upgrade-tray"), traySpots = [["swordsman", "weapon", "Sword"], ["swordsman", "armor", "Shield"],
  ["archer", "weapon", "Bow"], ["archer", "armor", "Archer armor"], ["spearman", "weapon", "Spear"], ...(NEW_FIGHTS ? [["cavalry", "weapon", "Lance"], ["cavalry", "armor", "Boar armor"]] : []), ["king", "emblem", "King"]];
let trayCheckAt = 0;
const trayTiles = traySpots.map(([job, part]) => {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.dataset.offer = `${job}-${part}`;
  tile.innerHTML = '<canvas width="96" height="96" aria-hidden="true"></canvas><span class="cost"></span><small></small>';
  tile.addEventListener("click", () => {
    if (job === "spearman" && !learned.spearman) learnSpearmen(); else buyUpgrade(job, part);
    trayCheckAt = 0;
    refreshUpgradeTray();
  });
  return tile;
});
upgradeTray.querySelector(".tray-groups").append(...trayTiles);
// What a tile offers now: its name, what it adds, its price, and whether it can be bought.
function trayOffer(job, part, name) {
  if (job === "cavalry" && !learned.cavalry) return { tool: 0, title: "Cavalry", gain: "Not found", cost: {}, unknown: true };
  if (job === "spearman" && !learned.spearman) return hasPlan("spearman")
    ? { tool: 0, title: "Spearmen", gain: "Learn", cost: SPEAR_COST, fresh: true, open: !missingSupplies(SPEAR_COST).length }
    : { tool: 0, title: "Spearmen", gain: "Not found", cost: {}, unknown: true };
  const ladder = upgrades[job][part], next = nextUpgrade(job, part), fresh = ladder.level === (ladder.levels ?? UPGRADE_LEVELS);
  if (!next) return { tool: ladder.tool, title: gearName(job, part, ladder.tool), gain: "Complete", cost: {} };
  if (next.locked && needsTown(job, ladder.tool + 1)) return { tool: ladder.tool + 1, title: "Bronze", gain: "Needs a Town", cost: {} };
  if (next.locked) return { tool: ladder.tool + 1, title: "Steel", gain: "Not found", cost: {}, unknown: true };
  const gain = part === "emblem" ? `${boostText(ladder.tool + 1)} ${ruler.shortBoost ?? ""}`.trim() : `+${upgradeGain(ladder) * (NEW_FIGHTS ? SHARE_PER_POINT * 100 : 1)}${NEW_FIGHTS ? "%" : ""} ${part === "weapon" ? "attack" : "defense"}`;
  return { tool: ladder.tool + fresh, title: fresh ? gearName(job, part, ladder.tool + 1).split(" and ")[0] : name, gain, cost: next.cost, fresh, open: !missingSupplies(next.cost).length };
}
function refreshUpgradeTray() {
  if (!upgradeTray.hidden && (inFight() || placement || villageDialog.open || !help.hidden || !buildMenu.hidden)) closeUpgradeTray();
  if (villageTime < trayCheckAt) return;
  trayCheckAt = villageTime + .25;
  let ready = 0;
  if (!upgradeTray.hidden) upgradeTray.querySelector('[data-group="spearman"]').classList.toggle("unknown", !hasPlan("spearman") && !learned.spearman);
  if (NEW_FIGHTS && !upgradeTray.hidden) upgradeTray.querySelector('[data-group="cavalry"]').classList.toggle("unknown", !learned.cavalry);
  traySpots.forEach(([job, part, name], index) => {
    const { tool, title, gain, cost, fresh = false, open = false, unknown = false } = trayOffer(job, part, name), tile = trayTiles[index];
    if (open) ready++;
    if (upgradeTray.hidden) return;
    const shown = [tool, title, gain, costLabel(cost), fresh, open].join();
    if (tile.dataset.shown === shown) return;
    tile.dataset.shown = shown;
    drawTool(tile.querySelector("canvas"), job, part, tool);
    tile.querySelector("small").textContent = NEW_FIGHTS ? gain.replace(/ (attack|defense)$/, "") : gain; // five columns leave no room for the word
    showCost(tile.querySelector(".cost"), cost);
    tile.classList.toggle("new-tool", fresh && open);
    tile.classList.toggle("unknown", unknown);
    tile.disabled = !open;
    const missing = missingSupplies(cost);
    tile.setAttribute("aria-label", `${title}, ${gain}` + (Object.keys(cost).length ? `, ${costLabel(cost)}` : "") + (missing.length ? `. Needs ${missing.join(", ")}` : ""));
  });
  // How many kinds of gear can be improved now. It can stay the same after a purchase, when the next level can be paid for as well.
  const badge = document.querySelector("#upgrades-ready"), count = hasBarracks() ? ready : 0;
  badge.hidden = !count;
  if (badge.textContent !== String(count)) badge.textContent = count;
}
function openUpgradeTray() {
  if (!hasBarracks()) { openBarracks("upgrades"); return; }
  if (inFight()) { refuse("Finish the fight first"); return; }
  clearInput(); setHelp(false); closeBuild(); closeVillageDialog();
  upgradeTray.hidden = false;
  trayCheckAt = 0;
  refreshUpgradeTray();
  refreshMenuButtons();
}
function closeUpgradeTray() {
  upgradeTray.hidden = true;
  refreshMenuButtons();
}
// Upgrades opens in full until the player chooses "Show less", and from then on in whichever size they chose last. The choice belongs
// to the player, not to one village.
const SMALL_UPGRADES_KEY = "root-and-crown-small-upgrades";
let smallUpgrades = false;
try { smallUpgrades = localStorage.getItem(SMALL_UPGRADES_KEY) === "on"; } catch { /* starts in full */ }
function openUpgrades() { if (smallUpgrades) openUpgradeTray(); else openBarracks("upgrades"); }
function chooseUpgradesSize(small) {
  smallUpgrades = small;
  try { localStorage.setItem(SMALL_UPGRADES_KEY, small ? "on" : "off"); } catch { /* it holds until the page closes */ }
  if (!small) closeUpgradeTray();
  openUpgrades();
}
// The Upgrades button closes whichever of the two is open.
function toggleUpgrades() {
  if (!upgradeTray.hidden) closeUpgradeTray();
  else if (shownMenu() === "upgrades") closeVillageDialog();
  else openUpgrades();
}
document.querySelector("#tray-close").addEventListener("click", closeUpgradeTray);
document.querySelector("#tray-all").addEventListener("click", () => chooseUpgradesSize(false));
document.querySelector("#upgrades-less").addEventListener("click", () => chooseUpgradesSize(true));

// Gives the orders in line a villager each, as long as anyone is free. The rest wait for the next one.
function enlistTrainees(site) {
  for (const entry of site.trainingQueue) {
    if (entry.fox) continue;
    // Training comes before any work the village picked. A villager carrying supplies drops them off first, so nothing is lost.
    const [fox] = freeVillagers(site);
    if (!fox) return;
    if (fox.pendingOrder) fox.pendingOrder.target.claimed = null;
    if (fox.task && !fox.load) releaseTask(fox); // releases its pickup reservation
    Object.assign(fox, { assignment: "training", auto: false, workplace: null, pendingOrder: null, resumeJob: false });
    fox.returnHome = false;
    entry.fox = fox;
    needsDraw = true;
  }
}
// The food comes back. The villager stays, and finds work like any other.
function cancelTraining(entry) {
  const site = constructionSites.find(({ trainingQueue }) => trainingQueue?.includes(entry));
  if (!site) return;
  site.trainingQueue.splice(site.trainingQueue.indexOf(entry), 1);
  payForWarriors(-1);
  const { fox } = entry;
  if (fox) {
    if (fox.task?.type === "train") releaseTask(fox);
    Object.assign(fox, { assignment: "idle", idleSince: villageTime });
  }
  updateResourceHud();
  document.querySelector("#training-status").textContent = "Training canceled";
  refreshBarracks(); needsDraw = true;
}
// Who gives up a warrior when one switches to this job: a gray one, from the kind with the most of them, or else the largest other kind.
function giverTo(job) {
  const others = WARRIOR_JOBS.filter(other => other !== job);
  return others.filter(other => spare[other]).sort((a, b) => spare[b] - spare[a])[0] ?? others.sort((a, b) => countOf(b) - countOf(a))[0];
}
// Free, and anywhere but in the middle of a fight. The healthiest goes first. They pick up the gear of their new job at once. Wounds
// carry over as a share of health, so switching never heals.
function switchWarrior(job) {
  if (inFight() || !knows(job)) return;
  if (spare[job]) { spare[job]--; refreshBarracks(); return; } // a gray one of this very kind just stays what it is
  const from = giverTo(job), fox = workers.filter(fox => fox.assignment === from).sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
  if (!fox) return;
  if (spare[from]) spare[from]--;
  changeMix({ [from]: -1, [job]: 1 });
  const share = fox.hp / fox.maxHp;
  fox.assignment = job;
  fox.maxHp = healthOf(job); fox.hp = fox.maxHp * share;
  Object.assign(fox, { combatPath: null, opponent: null, positionTarget: null, archerSpot: null, backUntil: 0 });
  document.querySelector("#training-status").textContent = `Switched to ${job}`;
  updateResourceHud(); refreshBarracks(); needsDraw = true;
}
function updateTrainingQueues() {
  for (const site of constructionSites) {
    const queue = site.trainingQueue;
    if (!queue?.length || site.progress !== 1) continue;
    enlistTrainees(site);
    const entry = queue[0], fox = entry.fox;
    if (!fox) continue; // waiting for a villager to arrive
    if (!workers.includes(fox)) { queue.shift(); continue; }
    entry.readyAt ??= villageTime + TRAIN_SECONDS;
    if (villageTime >= entry.readyAt && !fox.load) {
      if (fox.task) releaseTask(fox);
      queue.shift(); fox.assignment = entry.job;
      if (workers.filter(isWarrior).length >= 2) markOpeningProgress("twoWarriors");
      refreshOpeningGuide();
      fox.maxHp = healthOf(entry.job); fox.hp = fox.maxHp;
      fox.attackAt = 0; fox.combatPath = null;
      if (NEW_FIGHTS && !Object.entries(STRAYS).some(([lesson, { teaches }]) => teaches === entry.job && strayAhead(lesson))) introduce(entry.job);
      villageStatus.textContent = capitalized(JOB_NAMES[entry.job][0]) + " trained";
      if (!villageDialog.open || barracksPanel.hidden) showNews(fox.x, fox.y - 70, villageStatus.textContent); // the open menu shows it
      needsDraw = true; continue;
    }
    if (fox.load) continue;
    if (fox.task) { fox.task.readyAt = entry.readyAt; continue; }
    if (villageTime < (entry.retryAt || 0)) continue;
    if (sendWorker(fox, "train", site)) { fox.task.job = entry.job; fox.task.readyAt = entry.readyAt; }
    else { entry.retryAt = villageTime + 2; villageStatus.textContent = "Training route blocked"; }
  }
  if ((villageDialog.open && !barracksPanel.hidden)) refreshBarracks();
}

// How high above an animal's feet its health bar is. Everyone walking upright shares one height.
const barHeights = { beast: -128, boar: -64, wildcat: -76, bear: -117, weasel: -60, porcupine: -76, hawk: -76 };
// An enemy's bar shows only while it fights and for a moment after, so a hurt boar roams without one.
const BAR_LINGERS = 3;
function showsHealth(unit) {
  if (unit.hp === undefined || unit.hp >= unit.maxHp) return false;
  if (!combat.enemies.includes(unit)) return true;
  if (unit.target || combat.order === "fight" && combat.fightTarget === unit) unit.barUntil = villageTime + BAR_LINGERS;
  return unit.barUntil > villageTime;
}
function drawCombatHealth(paint, unit) {
  const y = barHeights[unit.kind] ?? (unit.role === "chieftain" ? -101 : -72);
  paint.fillStyle = "#e65050";
  if (NEW_FIGHTS && !combat.enemies.includes(unit)) paint.fillStyle = "#7fc648"; // your own, apart from theirs in a crowd
  const wide = unit.kind === "beast" ? 90 : 38;
  paint.fillRect(-wide / 2, y, wide * clamp(unit.hp / unit.maxHp, 0, 1), wide > 38 ? 7 : 5);
}
// In the new fights everyone stands a little smaller, so that the rows stay apart, on a ring in the color of their troop.
const FIGHTER_SCALE = .92;
function drawFighter(paint, unit) {
  if (unit.healing) { drawGlowing(paint, 1.25 + .55 * (1 + Math.sin(villageTime * 3)) / 2, unit, surface => drawFighter(surface, { ...unit, healing: false })); return; }
  paint.save();
  paint.scale(FIGHTER_SCALE, FIGHTER_SCALE);
  Fights.figure(paint, unit);
  paint.restore();
}
// Stars over someone a spear has stopped, and dots over someone out of breath.
function drawDaze(paint, unit) {
  const stunned = unit.stunnedUntil > villageTime;
  paint.font = "800 17px Nunito, system-ui, sans-serif"; paint.textAlign = "center"; paint.lineWidth = 4; paint.strokeStyle = ink;
  paint.fillStyle = stunned ? "#f7cf57" : "#f6ead0";
  paint.strokeText(stunned ? "✦ ✦" : "…", 0, -78); paint.fillText(stunned ? "✦ ✦" : "…", 0, -78);
  needsDraw = true;
}
// The way a charger is about to run, and the ground under an axe that is about to fall.
function drawWarnings() {
  for (const { type, windup, act, stats, x, y, hp, inside } of combat.enemies) {
    if (!type || hp <= 0 || inside) continue;
    const ready = stats.charge && windup ? windup : type === "axe" && act && !act.landed ? { started: act.started, ends: act.lands } : null;
    if (!ready) continue;
    const share = clamp((villageTime - ready.started) / (ready.ends - ready.started), 0, 1);
    if (stats.charge) {
      ctx.globalAlpha = .16 + .2 * share;
      ctx.strokeStyle = "#c93b2c"; ctx.lineWidth = 16; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (ready.target.x - x) * share, y + (ready.target.y - y) * share); ctx.stroke();
    } else { ctx.globalAlpha = .12 + .16 * share; ellipse(ctx, x, y, 60, 42, "#c93b2c"); }
    ctx.globalAlpha = 1;
  }
}
function drawEnemyLevel(paint, enemy) {
  const y = (barHeights[enemy.kind] ?? (enemy.role === "chieftain" ? -101 : -72)) - 7;
  const label = (enemy.role === "chieftain" ? "Chieftain, level " : "Level ") + enemy.level;
  paint.font = "700 13px sans-serif"; paint.textAlign = "center";
  paint.lineWidth = 3; paint.strokeStyle = "#2d211a"; paint.fillStyle = "#fff6e0";
  paint.strokeText(label, 0, y); paint.fillText(label, 0, y);
  if (!isGuarded(enemy)) return;
  paint.save(); paint.translate(0, y - 27);
  smoothOutlined(paint, "#9fb6c4", "M-10 -10 L0 -13 L10 -10 L10 0 C10 7 4 11 0 13 C-4 11 -10 7 -10 0 Z", 2.4);
  smoothLine(paint, "#f6ead0", 2.4, "M0 -8 L0 7 M-5 -2 L5 -2");
  paint.restore();
}
function windupProgress(enemy) {
  const windup = enemy.windup;
  return windup ? clamp((villageTime - windup.started) / (windup.ends - windup.started), 0, 1) : 0;
}
// Every character shares one look: smooth curves, a dark outline and flat color.
// Shapes are SVG paths, kept so that they aren't parsed again each frame.
const smoothPaths = new Map();
function smoothPath(path) {
  let shape = smoothPaths.get(path);
  if (!shape) {
    if (smoothPaths.size > 500) smoothPaths.clear();
    smoothPaths.set(path, shape = new Path2D(path));
  }
  return shape;
}
function smoothFill(paint, color, path) {
  paint.fillStyle = color;
  paint.fill(smoothPath(path));
}
// Gear in the menus has thinner outlines than the characters: this is how much is left of them while it is drawn.
let outlineScale = 1;
const GEAR_OUTLINE = .7;
function smoothLine(paint, color, width, path) {
  paint.strokeStyle = color;
  // A wide dark line lies under a narrower colored one, so only what sticks out on either side gets thinner.
  paint.lineWidth = outlineScale === 1 || color !== ink || width <= 3 ? width : width > 4.4 ? Math.max(width - 3.2 * (1 - outlineScale), width / 2) : width * outlineScale;
  paint.lineCap = paint.lineJoin = "round";
  paint.stroke(smoothPath(path));
}
function smoothOutlined(paint, color, path, weight = 2.4) {
  const scale = outlineScale;
  outlineScale = 1;
  smoothLine(paint, ink, weight * 2 * scale, path);
  outlineScale = scale;
  smoothFill(paint, color, path);
}
function drawEye(paint, x, y, size = 2) {
  ellipse(paint, x, y, size, size * 1.08, "#2d211a");
  ellipse(paint, x + size * .3, y - size * .38, size * .31, size * .31, "#fff1d1");
}
// Only the lower leg has an outline, so the thigh and shoulder melt into the body.
function beastLeg(paint, x, y, height, width, color, claws = false) {
  const w = width, h = -height;
  const foot = `C${-w * .7} ${h * .5} ${-w * .55} -6 ${-w * .5} -3 C${-w * .5} 1 ${w * .75} 1.4 ${w * .8} -2.4 ` +
    `C${w * .8} -6 ${w * .42} -7 ${w * .45} -9 C${w * .5} ${h * .55} ${w * .66} ${h * .6} ${w * .74} ${h * .72}`;
  paint.save(); paint.translate(x, y);
  smoothLine(paint, ink, 3.2, `M${-w * .72} ${h * .62} ${foot}`);
  smoothFill(paint, color, `M${-w * .8} ${h * .8} L${-w * .72} ${h * .62} ${foot} ` +
    `C${w * .8} ${h * 1.15} ${-w * .6} ${h * 1.2} ${-w * .8} ${h * .8} Z`);
  if (claws) for (const claw of [.26, .48, .7]) smoothLine(paint, "#f0e0bf", 1.3, `M${w * claw} -1.8 l1.8 1.8`);
  paint.restore();
}
function drawBoar(paint, boar) {
  paint.save(); paint.scale((boar.facing || 1) * BOAR_SCALE, BOAR_SCALE);
  // At a gallop the front pair of legs and the back pair each move together, and reach much farther.
  const stride = Math.sin(boar.step || 0) * (boar.gallops ? 10 : 4), far = boar.gallops ? -.75 : 1;
  const bite = boar.biteUntil > villageTime ? 6 * Math.sin(Math.PI * (boar.biteUntil-villageTime)/.272) : 0;
  const windup = windupProgress(boar);
  const coat = boar.hurtUntil > villageTime ? "#e3b298" : boar.coat ?? "#9b704b", dark = boar.mane ?? "#624735", hoof = "#513b2c";
  const tail = "M-28 -20 C-34 -22 -36 -26 -35 -30";
  smoothLine(paint, ink, 6, tail); smoothLine(paint, dark, 2.6, tail);
  beastLeg(paint, -14 - stride * far, 0, 13, 7.5, hoof);
  beastLeg(paint, 14 + stride * far, 0, 13, 7.5, hoof);
  smoothOutlined(paint, coat, "M-32 -19 C-33 -31 -24 -36 -12 -36.5 C0 -38 14 -37 20 -28 C25 -18 18 -8 4 -6.5 C-10 -5 -30 -5 -32 -19 Z", 2);
  beastLeg(paint, -21 + stride, 0, 14, 8.6, dark);
  beastLeg(paint, 9 - stride, 0, 14, 8.6, dark);
  // The dark tufted mane sets the boar apart at a glance.
  smoothOutlined(paint, dark, "M-26 -29 C-29 -33 -27 -37 -23 -35 C-22 -41 -17 -42 -14 -37 C-12 -44 -5 -45 -2 -39 C2 -45 9 -44 10 -37 C15 -38 19 -33 20 -27 C14 -30 8 -27 2 -29 C-8 -32 -17 -28 -26 -29 Z", 1.7);
  if (boar.barding !== undefined) drawBarding(paint, boar.barding);
  paint.translate(bite - 4 * windup, 5 * windup);
  smoothOutlined(paint, coat, "M8 -29 C6 -36 9 -40 14 -37 C19 -35 20 -31 18 -28 Z", 1.6);
  smoothFill(paint, "#d5a77b", "M11 -31 C10.4 -35 13 -36 16 -31 Z");
  smoothOutlined(paint, coat, "M3 -19 C3 -29 10 -33.5 18 -31.6 C25 -30 28 -24.6 34 -23.6 C39.4 -22.4 39.4 -10 33.4 -9.4 C27 -7 19 -6 13 -7.6 C6 -9.4 3 -13 3 -19 Z", 1.8);
  smoothFill(paint, "#bd9166", "M16 -14 C19 -19 27 -20 31 -18 C32 -12 27 -9 21 -9 C17 -9 15 -11 16 -14 Z");
  smoothFill(paint, "#ca957a", "M29.6 -21 C33 -24 38 -21 37.6 -16 C37.4 -11 33 -9.6 30.6 -12 C28.6 -14 28.4 -19 29.6 -21 Z");
  ellipse(paint, 32, -16.6, 1.1, 1.8, "#633c31"); ellipse(paint, 35.4, -16.4, 1, 1.7, "#633c31");
  smoothOutlined(paint, "#fffdf1", "M26 -9 C20 -8 17 -13 19 -20 C19 -22 21 -23 21.4 -20 C21 -16 23 -13 26 -12.6 Z", 1.1);
  smoothOutlined(paint, "#fffdf1", "M33 -9 C38 -9 41 -15 39.6 -22 C39 -24 37 -23 37 -20 C37.6 -15 35 -13 33 -12.6 Z", 1.1);
  drawEye(paint, 20, -24.6);
  smoothLine(paint, "#3e291d", 2, "M16 -29 L22.6 -27");
  if (boar.barding >= 3) { // a plate over the brow
    smoothOutlined(paint, SHIELD_COLORS[boar.barding], "M12 -32.6 C17 -36 25 -31 31 -24.4 C27 -23.6 24 -25.4 21 -28 C18 -29.4 15 -30 12 -32.6 Z", 1.6);
    if (boar.barding === STEEL) smoothLine(paint, GOLD, 1.6, "M15 -32.4 C20 -31.6 24 -28.4 28 -25.4");
  }
  paint.restore();
}
// What a rider's boar wears on its back: a saddle, a quilted blanket, then plates of bronze, iron and steel.
function drawBarding(paint, tool) {
  if (!tool) { smoothOutlined(paint, "#7a4a2f", "M-15 -38 C-10 -35 -4 -35 2 -39 L4 -27 C-2 -24 -11 -24 -16 -27 Z", 1.7); return; }
  smoothOutlined(paint, SHIELD_COLORS[tool], "M-27 -35 C-18 -41 -2 -42 8 -38 C11 -29 11 -20 8 -13 C-3 -9.6 -18 -9.6 -27 -13 C-31 -20 -31 -29 -27 -35 Z", 1.9);
  if (tool === 1) { smoothLine(paint, "#e3d2a4", 1.6, "M-23 -33 L-11 -12 M-11 -38 L4 -13 M3 -38 L-11 -12 M-10 -38 L-25 -15"); return; }
  smoothLine(paint, ink, 1.5, "M-29.6 -27 C-18 -23.6 0 -23.6 10 -27 M-29.4 -19.4 C-18 -16 0 -16 9.6 -19.4");
  if (tool === STEEL) smoothLine(paint, GOLD, 2.4, "M-26 -14.4 C-17 -11.4 -3 -11.4 7 -14.4");
  else for (const x of [-22, -10, 2]) ellipse(paint, x, -30.4, 1.5, 1.5, "#f7e3b4");
}
// A lance lying flat, held at its middle.
function drawLance(paint, tool) {
  const wide = 4.4 + tool * .4, tip = 43 + tool;
  smoothLine(paint, ink, 5.4, "M-20 0 L31 0");
  smoothLine(paint, "#b98352", 2.4, "M-20 0 L31 0");
  smoothOutlined(paint, SWORD_COLORS[tool], `M29 ${-wide} L${tip} 0 L29 ${wide} Z`, 1.6);
  if (tool >= 2) { smoothLine(paint, ink, 5.4, "M27.6 -3 L27.6 3"); smoothLine(paint, tool === STEEL ? GOLD : "#d9553f", 2.8, "M27.6 -3 L27.6 3"); }
}
// Follow moving goals directly when clear, otherwise reuse the terrain-aware pathfinder.
// Keep a route to a moving target up to date. A blocked target is replaced by the nearest clear spot around it.
function refreshCombatPath(unit, target) {
  const goalChanged = !unit.pathGoal || Math.hypot(target.x-unit.pathGoal.x,target.y-unit.pathGoal.y) > 24;
  // After a search finds no way, wait before the next one instead of searching in every frame.
  if (villageTime < (unit.noWayUntil || 0) && unit.pathVersion === terrainVersion) return;
  if (!unit.combatPath || !unit.combatPath.length || unit.pathVersion !== terrainVersion ||
      (goalChanged && villageTime >= (unit.repathAt || 0))) {
    let goal = null;
    if (canStand(target.x,target.y,unit.radius)) goal = [target.x,target.y];
    else {
      for (const radius of [16,28,44,64]) {
        for (let i=0; i<12; i++) {
          const a=Math.atan2(unit.y-target.y,unit.x-target.x)+i*Math.PI/6;
          const p=[target.x+Math.cos(a)*radius,target.y+Math.sin(a)*radius];
          if (canStand(...p,unit.radius)) {goal=p; break;}
        }
        if (goal) break;
      }
    }
    if (goal && !clearSegment([unit.x, unit.y], goal, unit.radius)) {
      // Searching for a way around is slow, so only one fighter does it in each frame. The others go on as before.
      if (combat.searches <= 0) return;
      combat.searches--;
      unit.combatPath = findFoxPath(unit, goal);
    } else unit.combatPath = goal && [goal];
    if (!unit.combatPath) unit.noWayUntil = villageTime + .6;
    unit.noWaySince = unit.combatPath ? null : unit.noWaySince ?? villageTime;
    // Between buildings there are pockets that a fighter can slip into but finds no way out of.
    if (NEW_FIGHTS && !unit.combatPath && villageTime - unit.noWaySince > 3 && workers.includes(unit)) {
      const spot = clearSpot(unit, spot => findFoxPath({ x: spot[0], y: spot[1], radius: unit.radius }, [king.x, king.y]));
      if (spot) { hopTo(unit, spot); unit.noWayUntil = 0; }
      unit.noWaySince = null;
    }
    unit.pathGoal = {x:target.x,y:target.y}; unit.pathVersion=terrainVersion;
    // Around a town's walls the way is long and hardly changes with each step of the target, and only one fighter searches at a time.
    unit.repathAt = villageTime + .5 + (isSettler(unit) && unit.combatPath ? Math.min(2, unit.combatPath.length * .04) : 0);
  }
}
// Go straight to the farthest of the next few points on a route that is in plain view, instead of zigzagging between cells.
function straightenPath(unit, path) {
  for (let i = 0; i < 3 && path.length > 1 && clearSegment([unit.x, unit.y], path[1], unit.radius); i++) path.shift();
}
// Warriors keeping up with the King glide: their speed changes gradually, and they don't slow down at each point on the route.
function followMove(unit, target, dt, speed) {
  if (isHeld(unit)) { unit.step = 0; return; }
  if (Math.hypot(target.x - unit.x, target.y - unit.y) <= 3) speed = 0;
  unit.glide = (unit.glide || 0) + (speed - (unit.glide || 0)) * (1 - Math.exp(-FOLLOW_EASE * dt));
  if (unit.glide < 6) { unit.glide = 0; unit.step = 0; return; }
  // With a clear way, head for where the target is now instead of where it was when the route was made.
  const near = Math.hypot(target.x - unit.x, target.y - unit.y) < 300;
  if (near && clearSegment([unit.x, unit.y], [target.x, target.y], unit.radius)) unit.combatPath = [[target.x, target.y]];
  else refreshCombatPath(unit, target);
  const path = unit.combatPath, { x: startX, facing } = unit;
  if (!path?.length) { unit.glide = 0; unit.step = 0; return; }
  straightenPath(unit, path);
  let left = unit.glide * dt;
  const reach = left;
  while (left > 0 && path.length) {
    const [x, y] = path[0], distance = Math.hypot(x - unit.x, y - unit.y), step = Math.min(left, distance);
    if (step) walk(unit, (x - unit.x) * step / distance, (y - unit.y) * step / distance);
    if (step === distance) path.shift();
    left -= step;
  }
  if (Math.abs(unit.x - startX) < reach * .3) unit.facing = facing; // small sideways steps don't turn a warrior around
}
function combatMove(unit, target, dt, speed, stop) {
  if (isHeld(unit)) { unit.step = 0; return; }
  const distance = Math.hypot(target.x-unit.x,target.y-unit.y);
  if (distance <= stop) { unit.moveSpeed = unit.fightPace = 0; if (isWarrior(unit)) unit.step = 0; return; }
  refreshCombatPath(unit, target);
  const path=unit.combatPath;
  if (!path?.length) { unit.moveSpeed=0; return; }
  const [x,y]=path[0], dx=x-unit.x,dy=y-unit.y,d=Math.hypot(dx,dy);
  // The boar eases into its stride instead of instantly reaching full speed.
  if (unit.kind === "boar") {
    unit.moveSpeed = (unit.moveSpeed || 0) + (speed-(unit.moveSpeed || 0))*Math.min(1,dt*6);
    speed = unit.moveSpeed;
  } else if (isWarrior(unit) || isSettler(unit)) {
    // Fighters ease into each move, so that a crowd shifts places calmly.
    unit.fightPace = Math.min(speed, (unit.fightPace || 0) + FIGHT_RAMP * dt);
    speed = unit.fightPace;
  }
  const step=Math.min(d,speed*dt,Math.max(0,distance-stop));
  if (d && step) {
    const startX = unit.x, startY = unit.y;
    walk(unit,dx*step/d,dy*step/d);
    if (unit.kind === "wildcat") unit.moveSpeed = Math.hypot(unit.x - startX, unit.y - startY) / dt;
  } else if (unit.kind === "wildcat") {
    unit.moveSpeed = 0;
  }
  if (d <= step+.1) path.shift();
}

// Wild packs live between the camps, each kind on its own land. `sizes` is how many live together at each level. Every game puts them in new places.
// The numbers are guesses, to tune in play.
const WILD_PACKS = [
  { kind: "weasel", land: LANDS.woods, sizes: OLD_PLUS ? { 2: [4, 5], 3: [7, 8] } : { 2: [4, 5], 3: [6, 7], 4: [8, 9] } },
  { kind: "porcupine", land: LANDS.meadow, sizes: OLD_PLUS ? { 2: [1, 1], 3: [2, 3] } : { 2: [1, 1], 3: [2, 3], 4: [3, 4] } },
  { kind: "hawk", land: LANDS.hills, sizes: { 2: [1, 2], 3: [3, 4], 4: [4, 5] } },
];
const PACK_SPACING = OLD_PLUS ? 1100 : 1000, TRAIL_WIDTH = 450, PACK_SEARCH_STEP = 300;
const awayFromBounds = (x, y, { left, right, top, bottom }) => Math.hypot(x - clamp(x, left, right), y - clamp(y, top, bottom));
// Whether a pack fits here: on open ground, clear of the map's edge, of bridges, and of the land a camp chases over.
const packFits = (x, y, occupied = settledSpots) => canStand(x, y, 60) && !nearDen(x, y, 700) &&
  Math.min(x - WORLD.left, WORLD.right - x, y - WORLD.top, WORLD.bottom - y) >= EDGE_WOODS + 250 &&
  !settlements.some(camp => Math.hypot(camp.x - x, camp.y - y) < camp.radius + 550) &&
  !occupied.some(spot => Math.hypot(spot.x - x, spot.y - y) < 450) &&
  !oreVeins.some(vein => Math.hypot(vein.x - x, vein.y - y) < VEIN_FROM_PACKS) &&
  !allBridges.some(bridge => awayFromBounds(x, y, bridge) < 260);
// Whether the player is likely to pass near a spot.
const nearTrail = (x, y) => campWays.some(({ way }) => way.some(point => Math.hypot(point.x - x, point.y - y) < TRAIL_WIDTH));
// Packs first settle beside the ways the player walks, near enough to be seen in passing: the way to the
// stronghold gets its packs first.
function packsBesideWays() {
  const packs = [];
  for (const [number, { way }] of [...campWays].reverse().entries()) for (const [step, point] of way.entries()) for (let attempt = 0; attempt < 16; attempt++) {
    const at = number * 1000 + step, angle = chance(at, attempt, 64) * Math.PI * 2, away = 100 + chance(at, attempt, 65) * 200;
    const x = Math.round(point.x + Math.cos(angle) * away), y = Math.round(point.y + Math.sin(angle) * away), level = threatAt(x, y), land = landAt(x, y);
    const wild = WILD_PACKS.find(item => item.sizes[level] && item.land === land);
    if (!wild || packs.some(pack => Math.hypot(pack.x - x, pack.y - y) < PACK_SPACING) || !packFits(x, y)) continue;
    const [least, most] = wild.sizes[level];
    packs.push({ kind: wild.kind, x, y, count: least + Math.floor(chance(at, attempt, 62) * (most - least + 1)) });
    break;
  }
  return packs;
}
// The packs share the land out, spots along the ways to the camps first: the kind with the fewest packs so far takes the next spot, until no more fit
// PACK_SPACING apart. A saved village keeps its packs where they were.
function placeWildPacks() {
  if (loadedVillage?.packs) return loadedVillage.packs.filter(pack => (pack.kinds ?? [pack.kind]).every(kind => kind in ENEMY_KINDS));
  let spots = [];
  for (let row = Math.floor(WORLD.top / PACK_SEARCH_STEP); row * PACK_SEARCH_STEP < WORLD.bottom; row++) {
    for (let column = Math.floor(WORLD.left / PACK_SEARCH_STEP); column * PACK_SEARCH_STEP < WORLD.right; column++) {
      const x = Math.round((column + chance(column, row, 60)) * PACK_SEARCH_STEP), y = Math.round((row + chance(column, row, 61)) * PACK_SEARCH_STEP);
      const level = threatAt(x, y), hunters = WILD_PACKS.filter(({ sizes }) => sizes[level]);
      // In New game plus only hawks are left at level 4, and they hunt over every kind of land.
      const wild = OLD_PLUS && level === 4 ? hunters[0] : hunters.find(({ land }) => land === landAt(x, y));
      if (!wild || !packFits(x, y)) continue;
      const [least, most] = wild.sizes[level];
      spots.push({ kind: wild.kind, x, y, count: least + Math.floor(chance(column, row, 62) * (most - least + 1)), turn: chance(column, row, 63) + (nearTrail(x, y) ? 0 : 1) });
    }
  }
  spots.sort((a, b) => a.turn - b.turn);
  const packs = packsBesideWays();
  spots = spots.filter(spot => packs.every(pack => Math.hypot(spot.x - pack.x, spot.y - pack.y) >= PACK_SPACING));
  const packsOf = kind => packs.filter(pack => pack.kind === kind).length;
  while (spots.length) {
    const next = spots[0].turn < 1 ? spots.filter(spot => spot.turn < 1) : spots;
    const fewest = Math.min(...next.map(spot => packsOf(spot.kind)));
    const { kind, x, y, count } = next.find(spot => packsOf(spot.kind) === fewest);
    packs.push({ kind, x, y, count });
    spots = spots.filter(spot => Math.hypot(spot.x - x, spot.y - y) >= PACK_SPACING);
  }
  return packs;
}
const wildPacks = placeWildPacks();
// Finds lie in new places each game: carts left behind with supplies, free for a King who walks up to one, and lost villagers
// held by rats or raccoons. Those `beside` the way from camp to camp come into view in passing, even on a phone. The others lie
// away from it. All show on the maps once seen, and beaten camps mark some that weren't: see markFinds().
// The numbers are guesses, to tune in play.
const FINDS = [
  { kind: "lost", level: 2, beside: true, guards: ["rat", "rat slinger", "rat", "rat slinger", "rat"] },
  { kind: "lost", level: 3, guards: ["raccoon", "raccoon archer", "raccoon", "raccoon", "raccoon archer", "raccoon"] },
  ...[2, 2, 3, 3, 4, 4].map((level, index) => ({ kind: "cart", level, beside: index % 2 === 0 })),
];
// Hidden places lie farther off the way, each with its guards and a prize that lasts. Finding them is up to the player, though each
// beaten camp marks one. Only a normal game has them: New game plus has perks. Guards, prizes and numbers are guesses, to tune in play.
const PLACES = {
  hoard: { title: "The hoard is yours!", found: "A guarded hoard!", text: "Smash the crates." },
  den: { title: "The bear's den is yours!", found: "A bear's den! Its trophy makes warriors tougher.", text: "All your warriors gain 8% health.", art: "den", health: .08 },
  forge: { title: "The old forge is yours!", found: "An old forge! Win it for sharper weapons.", text: "All your warriors gain +1 attack.", art: "forge", attack: 1 },
  captured: { title: "The warriors are free!", found: "Captured warriors! Beat their guards.", text: "Three warriors join your squad.", art: "cage" },
};
if (!OLD_PLUS) FINDS.push(
  { kind: "hoard", level: 2, guards: ["weasel", "porcupine", "weasel", "weasel"] },
  { kind: "den", level: 2, guards: ["bear"] },
  { kind: "captured", level: 2, guards: ["rat", "rat slinger", "rat", "rat", "rat slinger", "rat"] },
  { kind: "hoard", level: 3, guards: ["weasel", "porcupine", "weasel", "weasel", "porcupine", "weasel"] },
  { kind: "forge", level: 3, guards: ["raccoon", "raccoon archer", "raccoon", "raccoon slinger", "raccoon", "raccoon", "raccoon archer", "raccoon"] },
  { kind: "den", level: 3, guards: ["bear", "bear"] },
  { kind: "captured", level: 4, guards: ["badger", "badger archer", "badger shieldbearer", "badger", "badger archer", "badger", "badger", "badger shieldbearer", "badger archer", "badger"] },
  { kind: "forge", level: 4, guards: ["badger", "badger archer", "badger shieldbearer", "badger", "badger archer", "badger", "badger", "badger shieldbearer", "badger archer", "badger"] },
);
// Beside a clearing the first finds are close to home and unguarded, one villager each, and the first hoard is a short walk farther.
if (ROOMY) {
  FINDS.unshift({ kind: "lost", level: 1, guards: [], ring: [950, 1400] }, { kind: "lost", level: 1, guards: [], ring: [950, 1400] }, { kind: "cart", level: 1, ring: [1000, 1450] });
  FINDS.find(({ kind }) => kind === "hoard").ring = [2050, 2450];
}
const isPlace = find => find.kind in PLACES, places = () => finds.filter(isPlace), wonPlaces = () => places().filter(place => place.claimed).length;
const PLACE_REACH = 1800; // how far off the way from camp to camp they lie at most, where there is room
const PLACES_WANTED = 2; // before the stronghold, if the player likes
// Leads to the nearest place that is known, or else to one that a scout then puts on the map.
function placeWaypoint() {
  const open = places().filter(place => !place.claimed), known = open.filter(place => place.found || place.marked);
  const next = known.length ? nearestOf(known, king) : open.length ? nearestOf(open, king) : null;
  if (next && !known.length) next.marked = true;
  return next;
}
const CART_LOADS = { 1: { wood: 50, stone: 30 }, 2: { wood: 80, stone: 40 }, 3: { wood: 120, stone: 60 }, 4: { wood: 160, stone: 80 } };
Object.values(CART_LOADS).forEach(withoutStone);
const LOST_VILLAGERS = 2, CART_REACH = 105, FIND_SPACING = 900;
// The way from home to each camp in turn, as points. The camps come in the order the goals name them, small ones before theirs.
function wayFromCampToCamp() {
  const camps = mainCamps.flatMap((camp, index) => [...settlements.filter(({ stop }) => stop?.before === index), camp]);
  return camps.flatMap((camp, index) => wayOverBridges(camps[index - 1] ?? clearing, camp));
}
const BESIDE_NEAR = 120, BESIDE_FAR = 220;
// Room beside the way is short, between the packs, camps and bridges there. So `close` finds make do with less.
const roomBeside = (x, y) => canStand(x, y, 60) && !nearDen(x, y, 700) && Math.min(x - WORLD.left, WORLD.right - x, y - WORLD.top, WORLD.bottom - y) >= EDGE_WOODS + 100 &&
  !settlements.some(camp => Math.hypot(camp.x - x, camp.y - y) < camp.radius + 400) && !settledSpots.some(spot => Math.hypot(spot.x - x, spot.y - y) < 450) &&
  !oreVeins.some(vein => Math.hypot(vein.x - x, vein.y - y) < 450) && !allBridges.some(bridge => awayFromBounds(x, y, bridge) < 160);
function findFits(kind, x, y, { beside, close, apart, fromPacks }, finds) {
  const near = (spot, distance) => Math.hypot(spot.x - x, spot.y - y) < distance;
  return (beside || !nearTrail(x, y)) && (close ? roomBeside(x, y) : packFits(x, y)) && !finds.some(find => near(find, apart)) &&
    !wildPacks.some(pack => near(pack, fromPacks)) && (kind === "cart" || canStand(x, y, 110)) &&
    Boolean(findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 14 }, [x, y]));
}
function placeFinds() {
  if (loadedVillage?.finds) return loadedVillage.finds.map(find => ({ ...find, radius: 150 }));
  const finds = [], passed = wayFromCampToCamp();
  FINDS.forEach(({ kind, level, beside: wanted, ring }, number) => {
    // Lost villagers keep their distance from the packs, or settle closer where no spot is left.
    for (let attempt = 0; attempt < 5000; attempt++) {
      const beside = wanted && attempt < 3000; // with no room there, it goes away from the way
      let x = Math.round(WORLD.left + 300 + chance(attempt, number, 110) * (WORLD.width - 600));
      let y = Math.round(WORLD.top + 300 + chance(attempt, number, 111) * (WORLD.height - 600));
      if (beside) {
        const point = passed[Math.floor(chance(attempt, number, 110) * passed.length)], angle = chance(attempt, number, 111) * Math.PI * 2;
        const away = BESIDE_NEAR + chance(attempt, number, 112) * (BESIDE_FAR - BESIDE_NEAR);
        x = Math.round(point.x + Math.cos(angle) * away); y = Math.round(point.y + Math.sin(angle) * away);
      }
      if (ring && attempt < 4000) {
        const angle = chance(attempt, number, 110) * Math.PI * 2, away = ring[0] + chance(attempt, number, 111) * (ring[1] - ring[0]);
        x = Math.round(townHall.x + Math.cos(angle) * away); y = Math.round(townHall.y + Math.sin(angle) * away);
      }
      if (threatAt(x, y) !== level) continue;
      if (level === 1 && !findFits(kind, x, y, { beside: true, close: true, fromPacks: 450, apart: FIND_SPACING }, finds)) continue;
      if (level === 1) { finds.push({ kind, x, y, level, claimed: false, found: false, radius: 150 }); break; }
      if (kind in PLACES && attempt < 3000 && !passed.some(point => Math.hypot(point.x - x, point.y - y) < PLACE_REACH)) continue;
      const close = beside && attempt >= 1000, fromPacks = close ? 300 : kind === "lost" && attempt < 1500 ? 650 : 450;
      if (!findFits(kind, x, y, { beside, close, fromPacks, apart: close ? 500 : kind in PLACES && attempt > 1500 ? 700 : FIND_SPACING }, finds)) continue;
      finds.push({ kind, x, y, level, claimed: false, found: false, radius: 150 });
      break;
    }
  });
  return finds;
}
const finds = placeFinds();
// Crates and barrels lie in small heaps beside the way from camp to camp. Warriors smash them as the King walks past, and what
// was inside is for him to sweep up. Amounts are guesses, to tune in play: a little food and wood, and iron in some of the heaps.
const CRATE_HEAPS = [3, 2, 4, 3, 2, 3, 4, 2, 3, 3, 2, 4, 3, 2], IRON_HEAPS = 10, CRATE_LOOT = [{ food: 8 }, { wood: 10 }, { iron: 4 }];
const CRATE_FROM_HOME = ROOMY ? 600 : 750, HEAP_SPACING = 420;
// The camps of New game plus lie all around home, so the player often sets out from there. More heaps line those ways, all with iron.
const HOME_HEAPS = OLD_PLUS ? [3, 2, 3, 3, 2, 3, 2, 3] : [], WAR_HEAPS = [3, 4, 3];
function heapFits(x, y, heaps) {
  const near = (spot, distance) => Math.hypot(spot.x - x, spot.y - y) < distance;
  return !near(townHall, CRATE_FROM_HOME) && !heaps.some(heap => near(heap, HEAP_SPACING)) && !finds.some(find => near(find, 220)) && !oreVeins.some(vein => near(vein, 300)) &&
    !settledSpots.some(spot => near(spot, 220)) && !settlements.some(camp => near(camp, camp.radius + 190)) && !wildPacks.some(pack => near(pack, 260)) &&
    !allBridges.some(bridge => awayFromBounds(x, y, bridge) < 110) && canStand(x, y, 46);
}
function placeCrates() {
  if (loadedVillage?.crates) return loadedVillage.crates.map(crate => ({ ...crate }));
  const heaps = [];
  const lay = (way, count, number, index, total) => {
    // Spread evenly over the way, and looked for farther along it where there is no room.
    for (let attempt = 0; attempt < 600; attempt++) {
      const share = (index + chance(attempt, number, 120) * (1 + attempt / 60)) / total % 1;
      const point = way[Math.floor(share * way.length)], angle = chance(attempt, number, 121) * Math.PI * 2, away = 60 + chance(attempt, number, 122) * 80;
      const x = Math.round(point.x + Math.cos(angle) * away), y = Math.round(point.y + Math.sin(angle) * away);
      if (!heapFits(x, y, heaps)) continue;
      heaps.push({ x, y, count, number });
      break;
    }
  };
  const chain = wayFromCampToCamp(), fromHome = campWays.slice(0, mainCamps.length - 1).flatMap(({ way }) => way);
  CRATE_HEAPS.forEach((count, number) => lay(chain, count, number, number, CRATE_HEAPS.length));
  warCamps.forEach((camp, side) => {
    const way = wayOverBridges(nearestOf(mainCamps.slice(2, 4), camp), camp);
    WAR_HEAPS.forEach((count, index) => lay(way, count, CRATE_HEAPS.length + side * WAR_HEAPS.length + index, index, WAR_HEAPS.length));
  });
  HOME_HEAPS.forEach((count, index) => lay(fromHome, count, CRATE_HEAPS.length + index, index, HOME_HEAPS.length));
  // Around a clearing a few small heaps wait close by, without iron.
  const lastHeap = 1000, ring = Array.from({ length: 48 }, (_, i) => ({ x: townHall.x + Math.cos(i * Math.PI / 24) * 950, y: townHall.y + Math.sin(i * Math.PI / 24) * 950 }));
  if (ROOMY) for (let i = 0; i < 4; i++) lay(ring, 2 + i % 2, lastHeap + i, i, 4);
  const places = [[-30, 6], [24, 14], [2, -20], [52, -14]];
  return heaps.flatMap(({ x, y, count, number }) => places.slice(0, count).map(([dx, dy], i) =>
    ({ kind: (i + number) % 3 === 1 ? "barrel" : "crate", x: x + dx, y: y + dy, loot: i === 0 && (number < IRON_HEAPS || number >= CRATE_HEAPS.length && number < lastHeap) ? 2 : (i + number) % 2 })));
}
// A hoard is a half circle of crates and barrels behind its guards.
const HOARD = [[-104, -38], [-70, -66], [-26, -82], [22, -84], [66, -70], [102, -42], [-58, -28], [-14, -44], [32, -46], [66, -30]];
const crates = placeCrates();
if (!loadedVillage?.crates) for (const { x, y } of finds.filter(({ kind }) => kind === "hoard")) {
  crates.push(...HOARD.map(([dx, dy], i) => ({ kind: i % 3 === 1 ? "barrel" : "crate", x: x + dx, y: y + dy, loot: i % 3 === 0 ? 2 : i % 2 })));
}
// Nothing walks around them, so they never block a way.
for (const crate of crates) if (!crate.broken) landmarks.push(crate.art = { kind: crate.kind, x: crate.x, y: crate.y, size: 1 });
// A beaten camp marks the nearest places worth a visit that the player hasn't seen, as long as they aren't much more dangerous
// than the camp was. Returns what it marked, in words.
const MARKED_PER_CAMP = 2;
function markFinds(camp) {
  const away = place => Math.hypot(place.x - camp.x, place.y - camp.y);
  const near = [...finds, ...oreVeins].filter(place => !place.claimed && !place.found && !place.marked && place.level <= (camp.level ?? 1) + 1)
    .sort((a, b) => away(a) - away(b));
  const hidden = near.find(isPlace), marked = [...(hidden ? [hidden] : []), ...near.filter(place => !isPlace(place))].slice(0, MARKED_PER_CAMP);
  // The raccoon camp's prize is the way to more hidden places, wherever they lie.
  if (camp.prize === "map") {
    const more = places().filter(place => !place.claimed && !place.found && !place.marked && !marked.includes(place)).sort((a, b) => a.level - b.level || away(a) - away(b)).slice(0, 2 - (hidden ? 1 : 0));
    for (const place of [...marked, ...more]) place.marked = true;
    const count = more.length + (hidden ? 1 : 0);
    if (count) return `${count === 1 ? "a hidden place" : count + " hidden places"} with rewards`;
  }
  for (const place of marked) place.marked = true;
  const names = marked.map(({ kind }) => kind in PLACES ? "a hidden place with rewards" : ({ cart: "an abandoned cart", lost: "lost villagers" })[kind] ?? "an Ore Deposit");
  return names[0] && names[0] === names[1] ? names[0].replace(/^an (.*)$/, "two $1s") : names.join(" and ");
}
const WON_SKINS = { forge: "lit forge", cage: "open cage" };
for (const find of finds) {
  if (find.kind === "lost") {
    find.guards = FINDS.find(({ kind, level }) => kind === "lost" && level === find.level).guards;
    find.folk = (find.level === 1 ? [0] : [-24, 22].slice(0, LOST_VILLAGERS)).map((dx, i) =>
      ({ kind: "fox", assignment: "stranded", x: find.x + dx, y: find.y - 4, radius: 11, facing: i ? -1 : 1, step: 0 }));
    continue;
  }
  if (isPlace(find)) {
    const { art, health = 0, attack = 0 } = PLACES[find.kind];
    find.guards = FINDS.find(({ kind, level }) => kind === find.kind && level === find.level).guards;
    if (find.claimed) { trophies.health += health; trophies.attack += attack; }
    if (find.kind === "captured") find.folk = ["swordsman", SECOND_JOB, "swordsman"].map((assignment, i) =>
      ({ kind: "fox", assignment, x: find.x - 30 + i * 30, y: find.y - 12, radius: 11, facing: i ? -1 : 1, step: 0 }));
    if (!art) continue;
    find.art = { kind: art, x: find.x, y: find.y - 38, size: 1, footprint: [[-58, -30], [58, -30], [58, 4], [-58, 4]], skin: find.claimed ? WON_SKINS[art] : undefined };
    landmarks.push(find.art); solidLandmarks.push(find.art); solidIndex.add(find.art);
    continue;
  }
  find.cart = { kind: "cart", x: find.x, y: find.y, size: 1, footprint: [[-40, -20], [40, -20], [40, 6], [-40, 6]], skin: find.claimed ? "empty cart" : undefined };
  landmarks.push(find.cart); solidLandmarks.push(find.cart); solidIndex.add(find.cart);
}
const packSites = pack => Array.from({ length: pack.count }, (_, i) => {
  const angle = i * Math.PI * 2 / pack.count, away = pack.count > 1 ? 30 + pack.count * 5 : 0;
  return { kind: pack.kinds?.[i] ?? pack.kind, pack, number: i, x: Math.round(pack.x + Math.cos(angle) * away), y: Math.round(pack.y + Math.sin(angle) * away), reach: 200, step: 20, respawnAt: 0 };
});

// What lives around a clearing. The farther from home, the more dangerous: boars, then a wildcat and a few weasels, and then the first
// rat camp and the bear. The wildcat and weasels stay off the calm side.
const WILD_RINGS = { boar: [850, 1150], wildcat: [1200, 1500], weasel: [1250, 1600] };
const ringSpots = [];
function ringSpot(kind, number) {
  const [near, far] = WILD_RINGS[kind], close = (spot, distance) => Math.hypot(spot.x - spotX, spot.y - spotY) < distance;
  let spotX = 0, spotY = 0;
  for (let attempt = 0; attempt < 1500; attempt++) {
    const angle = chance(attempt, number, 156) * Math.PI * 2, away = near + chance(attempt, number, 157) * (far - near);
    spotX = Math.round(townHall.x + Math.cos(angle) * away); spotY = Math.round(townHall.y + Math.sin(angle) * away);
    if (kind !== "boar" && !awayFromCorner(spotX, spotY) || !canStand(spotX, spotY, 45) || ringSpots.some(spot => close(spot, 700)) || finds.some(find => close(find, 420))) continue;
    if (Math.min(spotX - WORLD.left, WORLD.right - spotX, spotY - WORLD.top, WORLD.bottom - spotY) < EDGE_WOODS + 150 || allBridges.some(bridge => awayFromBounds(spotX, spotY, bridge) < 220)) continue;
    if (settlements.some(camp => close(camp, camp.radius + 450)) || wildPacks.some(pack => close(pack, 700)) || !findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 25 }, [spotX, spotY])) continue;
    ringSpots.push({ x: spotX, y: spotY });
    return { x: spotX, y: spotY };
  }
  return null;
}
const wildSite = (kind, number) => { const spot = ringSpot(kind, number); return spot ? [{ kind, ...spot, reach: 200, step: 20, respawnAt: 0 }] : []; };
const ringSites = !ROOMY ? [] : loadedVillage?.wild ? loadedVillage.wild.map(spot => ({ ...spot, reach: 200, step: 20, respawnAt: 0 })) : [...wildSite("boar", 1), ...wildSite("boar", 2), ...wildSite("wildcat", 3)];
if (ROOMY && !loadedVillage?.packs) {
  const spot = ringSpot("weasel", 4);
  if (spot) wildPacks.push({ kind: "weasel", ...spot, count: 2, nearHome: true });
}

// One enemy lives at each site, and a settlement has a site for each defender. The first clear, reachable spot around the site becomes its home.
const enemySites = [
  ...(ROOMY ? ringSites : [
    { kind: "boar", x: 1780, y: 1120, reach: 450, step: 28, respawnAt: 0 },
    // The wildcat's home is entirely west of the river.
    { kind: "wildcat", x: 230, y: 850, reach: 330, step: 24, respawnAt: 0,
      allows: (x, y) => x + 34 < riverX(y) - RIVER_HALF_WIDTH },
  ]),
  // Far off, the bear may live across a river, where it is too large to come over the bridges.
  ...(bearDen.x === Infinity ? [] : [{ kind: "bear", x: bearDen.x, y: bearDen.y + 75, reach: 200, step: 20, respawnAt: 0, ...(ROOMY && { level: 1, apart: true }) }]),
  ...settlements.flatMap(camp => camp.defenders.map(([x, y, role, inside, perch]) =>
    ({ kind: camp.kind, role, inside, perch, level: (role === "chieftain" && camp.chieftainLevel) || camp.level || 1, x: camp.x + x, y: camp.y + y, reach: 120, step: 20, respawnAt: 0, settlement: camp }))),
  ...oreVeins.flatMap((vein, number) => guardSites(vein, VEINS[number].guards, vein.claimed ? Infinity : 0)),
  ...finds.filter(find => find.guards).flatMap(find => guardSites(find, find.guards, find.claimed ? Infinity : 0)),
  ...wildPacks.flatMap(packSites),
];
// Enemies that stand together around something worth having. What they guard takes the place of a settlement, so they
// join each other's fights and return to it.
function guardSites(guarded, kinds, respawnAt = 0) {
  return kinds.map((guard, i) => {
    const [kind, role] = guard.split(" ");
    const angle = Math.PI * (.5 + (i - (kinds.length - 1) / 2) * Math.min(.42, 2 / kinds.length));
    return { kind, role, number: i / kinds.length, level: guarded.level, x: guarded.x + Math.cos(angle) * 96, y: guarded.y + Math.sin(angle) * 82, reach: 120, step: 20, respawnAt, settlement: guarded };
  });
}
// A settlement keeps its ground clear and its gates open, and packs settle on open ground, so only the other enemies need their way checked.
function findEnemyHome({ kind, x, y, reach, step, allows, settlement, pack, perch, apart }) {
  if (perch) return { x, y };
  const radius = ENEMY_KINDS[kind].radius;
  const from = { x: clearing.x, y: clearing.y + 30, radius };
  for (let r = 0; r < reach; r += step) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const spot = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
      if (allows && !allows(spot.x, spot.y)) continue;
      if (canStand(spot.x, spot.y, radius) && (settlement || pack || apart || findFoxPath(from, [spot.x, spot.y]))) return spot;
    }
  }
  return null;
}
function spawnEnemy(site) {
  site.home ||= findEnemyHome(site);
  if (!site.home) return;
  site.enemy = addEnemy(site.kind, site.home, site);
}

function huntWaypoint(kind) {
  const site = enemySites.find(site => site.kind === kind && !site.settlement && !site.pack);
  return site?.enemy ?? site?.home ?? site;
}

const RESPAWN_RETRY = 10;
function respawnDelay(site) {
  const interval = ENEMY_KINDS[site.kind].respawn;
  if (site.settlement || !Array.isArray(interval)) return Infinity;
  return interval[0] + (interval[1] - interval[0]) * Math.random();
}

function awayFromVillageAndView(spot) {
  const margin = 180;
  const hidden = spot.x < camera.x - margin || spot.x > camera.x + camera.width + margin ||
    spot.y < camera.y - margin || spot.y > camera.y + camera.height + margin;
  return hidden && !finishedBases().some(base => Math.hypot(spot.x - base.x, spot.y - base.y) < 550) &&
    !constructionSites.some(site => Math.hypot(spot.x - site.x, spot.y - site.y) < 285);
}

// Beaten animals come back as a new group: somewhere else at the same threat level, beside the ways to the camps where it can,
// as any kind that lives on that land and in a new number. Farther from home some groups are mixed.
const RETURN_AWAY = 900, RETURN_FROM_KING = 700, MIXED_SHARE = .35, RETURN_TRIES = 400, PACKS_APART = 700;
const MIXED_PACKS = {
  3: [["weasel", "porcupine", "weasel", "weasel"], ["porcupine", "hawk", "hawk"]],
  4: [["weasel", "porcupine", "weasel", "weasel", "porcupine", "weasel", "weasel"], ["porcupine", "hawk", "porcupine", "hawk"]],
};
const pickOne = list => list[Math.floor(Math.random() * list.length)];
function returningPack(old) {
  const level = threatAt(old.x, old.y), ahead = campWays.filter(({ to }) => !to.cleared);
  const ways = (ahead.length ? ahead : campWays).flatMap(({ way }) => way).filter(point => threatAt(point.x, point.y) === level);
  // First beside the ways to the camps still standing, then closer to the other packs there, then anywhere.
  for (let attempt = 0; attempt < RETURN_TRIES * 3; attempt++) {
    const point = attempt < RETURN_TRIES * 2 && ways.length ? pickOne(ways) : null;
    const angle = Math.random() * Math.PI * 2, away = 100 + Math.random() * 200;
    const x = Math.round(point ? point.x + Math.cos(angle) * away : WORLD.left + Math.random() * WORLD.width);
    const y = Math.round(point ? point.y + Math.sin(angle) * away : WORLD.top + Math.random() * WORLD.height);
    const near = (spot, distance) => Math.hypot(spot.x - x, spot.y - y) < distance;
    if (threatAt(x, y) !== level || near(old, RETURN_AWAY) || near(king, RETURN_FROM_KING) || attempt < RETURN_TRIES * 2 && !nearTrail(x, y) ||
        wildPacks.some(pack => pack !== old && near(pack, attempt < RETURN_TRIES ? PACK_SPACING : PACKS_APART)) || finds.some(find => !find.claimed && near(find, 450)) ||
        events.active && near(events.active, 600) || !awayFromVillageAndView({ x, y }) || !packFits(x, y, constructionSites)) continue;
    const hunters = WILD_PACKS.filter(({ sizes }) => sizes[level]), land = landAt(x, y);
    const wild = OLD_PLUS && level === 4 ? hunters[0] : hunters.find(hunter => hunter.land === land);
    if (!wild) continue;
    if (MIXED_PACKS[level] && !(OLD_PLUS && level === 4) && Math.random() < MIXED_SHARE) {
      const kinds = pickOne(MIXED_PACKS[level]);
      return { kind: kinds[0], kinds, x, y, count: kinds.length };
    }
    const [least, most] = wild.sizes[level];
    return { kind: wild.kind, x, y, count: least + Math.floor(Math.random() * (most - least + 1)) };
  }
  return null;
}
// Near home it is a boar, a wildcat or a few weasels, never far from the village. The first boar and wildcat wait where the goals lead.
function returningNearHome(old) {
  for (let attempt = 0; attempt < RETURN_TRIES; attempt++) {
    const kind = pickOne(["boar", "wildcat", "weasel"]), [least, most] = ROOMY ? WILD_RINGS[kind] : [600, SAFE_DISTANCE - 50];
    const angle = Math.random() * Math.PI * 2, away = least + Math.random() * (most - least);
    const x = Math.round(townHall.x + Math.cos(angle) * away), y = Math.round(townHall.y + Math.sin(angle) * away);
    const near = (spot, distance) => Math.hypot(spot.x - x, spot.y - y) < distance;
    if (near(old, 400) || near(king, 450) || !canStand(x, y, 50) || !awayFromVillageAndView({ x, y }) ||
        settlements.some(camp => !camp.cleared && near(camp, camp.radius + 300)) || allBridges.some(bridge => awayFromBounds(x, y, bridge) < 150) ||
        enemySites.some(site => site.enemy && !site.settlement && near(site.enemy, 450)) ||
        !findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 25 }, [x, y])) continue;
    if (ROOMY && kind !== "boar" && !awayFromCorner(x, y)) continue;
    return { kind, x, y, count: kind === "weasel" ? campsCleared() ? 3 : 2 : 1, nearHome: true };
  }
  return null;
}

function updateEnemySpawns() {
  const beaten = new Set();
  for (const site of enemySites) {
    if (site.enemy || villageTime < site.respawnAt) continue;
    if (site.settlement || site.respawnAt === 0 || !site.home) spawnEnemy(site);
    else beaten.add(site.pack ?? site);
  }
  for (const old of beaten) {
    const group = enemySites.filter(site => site === old || site.pack === old);
    if (group.some(site => site.enemy || villageTime < site.respawnAt)) continue;
    const pack = old.nearHome || !old.count ? returningNearHome(old.count ? old : old.home) : returningPack(old);
    if (!pack) {
      for (const site of group) site.respawnAt = villageTime + RESPAWN_RETRY;
      continue;
    }
    for (const site of group) {
      combat.discovered.delete(site); // the old map dot is no longer a sighting
      if (site.pack) enemySites.splice(enemySites.indexOf(site), 1);
      else site.respawnAt = Infinity; // the first boar and wildcat hand over to groups like the others
    }
    if (old.count) wildPacks.splice(wildPacks.indexOf(old), 1);
    wildPacks.push(pack);
    const sites = packSites(pack);
    enemySites.push(...sites);
    sites.forEach(spawnEnemy);
  }
}
function addEnemy(kind, home, site) {
  const stats = ENEMY_KINDS[kind], level = site.level ?? threatAt(home.x, home.y), extra = (level - 1) * LEVEL_POINTS;
  const role = site.role === "chieftain" ? CHIEFTAINS[kind] : SETTLER_ROLES[site.role], health = site.health ?? stats.health * (role?.health ?? 1);
  const enemy = { kind, site, home, ...home, level, role: site.role, inside: Boolean(site.inside), perched: Boolean(site.perch), radius: stats.radius, facing: stats.facing, step: 0,
    hp: health, maxHp: health, attack: stats.attack + extra + (role?.attack ?? 0), defense: stats.defense + extra + (role?.defense ?? 0), attackAt: 0,
    combatPath: null, roamAt: 0, target: null, hurtUntil: 0, biteUntil: 0, pounceUntil: 0 };
  if (NEW_FIGHTS) readyFoe(enemy, site);
  if (kind === "hawk") Object.assign(enemy, { lift: HAWK_LIFT, turn: (site.number ?? 0) * Math.PI * 2 / (site.pack?.count ?? 1) });
  combat.enemies.push(enemy);
  needsDraw = true;
  return enemy;
}
// Settlers patrol, so what they guard and how far they chase are measured from the middle of their settlement.
const guardedSpot = enemy => enemy.site.raid ? enemy : enemy.site.settlement ?? enemy.home; // raiders are far from theirs
const RECOVER_AFTER = 5; // seconds without a target before an alarmed camp settles down
const alarmed = camp => villageTime - (camp?.alarmedAt ?? -Infinity) < RECOVER_AFTER;
// Once a camp is alarmed, all of it goes after the squad, however far apart they are, and gives up only well outside.
const ALARM_CHASE = 450, WARBAND_CHASE = 520;
const chaseRange = ({ site: { settlement: camp, pack } }) => pack?.warband ? WARBAND_CHASE : !camp ? ENEMY_HOME_RANGE : camp.radius + (alarmed(camp) ? ALARM_CHASE : ENEMY_HOME_RANGE - camp.radius / 2);
// Where a resting settler walks next: sword-bearers follow the loop, archers stay near their posts and the
// chieftain paces in front of the hall.
function patrolGoal(enemy) {
  const camp = enemy.site.settlement;
  if (enemy.role === "chieftain") { // a slow walk around the campfire
    enemy.pace = (enemy.pace ?? Math.PI / 2) + .9;
    return { x: camp.x + Math.cos(enemy.pace) * 66, y: camp.y + 30 + Math.sin(enemy.pace) * 30 };
  }
  if (shootsFrom(enemy)) {
    const angle = Math.random() * Math.PI * 2, away = 15 + Math.random() * 30;
    return { x: enemy.home.x + Math.cos(angle) * away, y: enemy.home.y + Math.sin(angle) * away };
  }
  if (enemy.along === undefined) {
    // Join the loop at the nearest point.
    const away = along => { const [x, y] = patrolSpot(camp, along); return Math.hypot(camp.x + x - enemy.x, camp.y + y - enemy.y); };
    enemy.along = Array.from({ length: 24 }, (_, i) => i / 24).sort((a, b) => away(a) - away(b))[0];
  }
  enemy.along = (enemy.along + (camp.wall ? .05 : .07)) % 1;
  const [x, y] = patrolSpot(camp, enemy.along);
  return { x: camp.x + x, y: camp.y + y };
}
// Settlers from one settlement, and wild animals from one pack, join each other's fights.
const bandOf = enemy => enemy.site.settlement ?? enemy.site.pack;
const groupOf = enemy => bandOf(enemy) ? activeEnemies().filter(other => bandOf(other) === bandOf(enemy)) : [enemy];

const groupLabel = enemy => { const group = groupOf(enemy); return group.find(other => other.role === "chieftain") ?? group[0]; };
// Whether the King's squad would probably lose to an enemy and everyone who fights beside it. It weighs how fast each side
// wears the other down against how much each can take, so it is a rough guess: the ground and the dodging decide the rest.
// The estimate runs low against a camp, so its sign waits for a lower one. These come from scripted fights.
const DANGER_BELOW = { wild: .8, war: .6, small: .75, rat: .7, raccoon: .5, badger: .45 }, DANGER_LINGERS = .05, SQUAD_RANGE = 600;
// In the new fights the guess is closer, as it knows which troops suit which enemies.
const NEW_DANGER = { rat: .45, raccoon: .72, badger: .4, raccoonStop: .68, badgerStop: .55 };
const dangerBelow = enemy => NEW_FIGHTS && enemy.site.settlement && !enemy.site.settlement.stop?.war ? NEW_DANGER[enemy.kind + (enemy.site.settlement.stop ? "Stop" : "")] ?? DANGER_BELOW.wild : NEW_FIGHTS && enemy.site.settlement ? .5 : enemy.site.settlement?.stop?.war || enemy.site.pack?.warband ? DANGER_BELOW.war : enemy.site.settlement?.stop ? DANGER_BELOW.small : enemy.site.settlement ? DANGER_BELOW[enemy.kind] ?? DANGER_BELOW.wild : DANGER_BELOW.wild;
// Fighters fall one by one, and each who falls stops hitting. So many small fighters get less out of the same strength
// than one big animal, which hits as hard as ever until it drops. One fighter gives 1, and a large group nears a half.
const lastingPower = units => {
  const total = units.reduce((sum, unit) => sum + unit.hp, 0);
  return (1 + units.reduce((sum, unit) => sum + (unit.hp / total) ** 2, 0)) / 2;
};
// The King hunts: he strikes by himself at prey and boars beside him, and leaves every other enemy to his warriors. Prey never fights
// back. It darts away as he comes near, then has to catch its breath. Food from it comes back slowly, so farms take over as the village grows.
// All numbers are guesses, to tune in play.
const HUNTING = ROOMY, HUNT_REACH = 26, HUNT_READY = 260, HUNTER_SHARE = .5, HUNTER_ARMOR = 4;
const PREY = {
  rabbit: { count: 6, blows: 1, health: 40, radius: 9, alert: 125, dash: 310, dashSeconds: .42, tired: 1.7, hop: 55, scale: 1.15 },
  turkey: { count: 3, blows: 2, health: 80, radius: 12, alert: 110, dash: 250, dashSeconds: .45, tired: 1.9, hop: 35, scale: 1.2 },
};
const PREY_NEAR = 340, PREY_FAR = 850, PREY_BACK = [150, 250];
const prey = [];
const kingHunts = () => HUNTING && ruler && !flight.airborne && !boat.aboard;
const huntable = enemy => HUNTING && enemy.kind === "boar" && enemy.hp > 0 && !enemy.site.settlement;
// Prey lives on open ground near home. As buildings fill that, it comes back farther out.
function preySpot(radius) {
  for (let attempt = 0; attempt < 240; attempt++) {
    const angle = Math.random() * Math.PI * 2, away = PREY_NEAR + Math.random() * (PREY_FAR - PREY_NEAR + Math.max(0, attempt - 40) * 4);
    const spot = { x: Math.round(townHall.x + Math.cos(angle) * away), y: Math.round(townHall.y + Math.sin(angle) * away) };
    const close = (item, distance) => Math.hypot(item.x - spot.x, item.y - spot.y) < distance;
    if (!canStand(spot.x, spot.y, radius + 12) || prey.some(animal => !animal.backAt && close(animal, 170)) || constructionSites.some(site => close(site, 210))) continue;
    if (villageTime > 1 && isVisible(spot) || enemySites.some(site => site.home && close(site.home, 330)) || finds.some(find => close(find, 120))) continue;
    if (findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 25 }, [spot.x, spot.y])) return spot;
  }
  return null;
}
function addPrey(kind, saved) {
  prey.push({ kind, x: 0, y: 0, facing: 1, step: 0, radius: PREY[kind].radius, blows: PREY[kind].blows, backAt: 0, restUntil: 0, moves: null, placed: Boolean(saved), ...saved });
}
function updatePrey(dt) {
  if (!HUNTING) return;
  if (!prey.length) for (const kind in PREY) for (let i = 0; i < PREY[kind].count; i++) addPrey(kind);
  const hunting = kingHunts();
  for (const animal of prey) {
    const stats = PREY[animal.kind];
    if (!animal.placed || animal.backAt) {
      if (villageTime < animal.backAt) continue;
      const spot = preySpot(animal.radius);
      if (!spot) { animal.backAt = villageTime + 10; animal.placed = true; continue; }
      Object.assign(animal, spot, { placed: true, backAt: 0, blows: stats.blows, moves: null, facing: Math.random() < .5 ? 1 : -1, restUntil: villageTime + 2 + Math.random() * 8 });
    }
    const away = Math.hypot(animal.x - king.x, animal.y - king.y);
    if (away > 1400) continue; // nobody sees it
    if (hunting && away < stats.alert && villageTime >= (animal.tiredUntil ?? 0) && !animal.moves?.dart) startPreyMove(animal, stats.dash, stats.dashSeconds, Math.atan2(animal.y - king.y, animal.x - king.x), true);
    else if (!animal.moves && villageTime >= animal.restUntil) startPreyMove(animal, 90, stats.hop / 90, Math.random() * Math.PI * 2);
    if (!animal.moves) continue;
    const { x, y, until, dart } = animal.moves;
    moveAnimal(animal, x * dt, y * dt);
    animal.step += dt * (dart ? 22 : 11);
    if (villageTime >= until) {
      animal.moves = null; animal.step = 0;
      animal.restUntil = villageTime + 5 + Math.random() * 7;
      if (dart) animal.tiredUntil = villageTime + stats.tired;
    }
    if (isVisible(animal)) needsDraw = true;
  }
}
// The way nearest to `angle` that has room for the whole move.
function startPreyMove(animal, speed, seconds, angle, dart = false) {
  const reach = speed * seconds;
  for (const turn of [0, .5, -.5, 1, -1, 1.5, -1.5, 2.1, -2.1]) {
    const x = Math.cos(angle + turn), y = Math.sin(angle + turn);
    if (![.35, .7, 1].every(share => canStand(animal.x + x * reach * share, animal.y + y * reach * share, animal.radius))) continue;
    if (!dart && Math.hypot(animal.x + x * reach - clearing.x, animal.y + y * reach - clearing.y) < 240) continue;
    animal.moves = { x: x * speed, y: y * speed, until: villageTime + seconds, dart };
    if (Math.abs(x) > .1) animal.facing = x > 0 ? 1 : -1;
    return;
  }
  animal.restUntil = villageTime + 2;
  // A building went up right over it, so it steps out beside the wall.
  if (!canStand(animal.x, animal.y, animal.radius)) for (let step = 0; step < 60; step++) {
    const x = animal.x + Math.cos(step * .8) * (20 + step * 4), y = animal.y + Math.sin(step * .8) * (20 + step * 4);
    if (canStand(x, y, animal.radius)) { animal.x = x; animal.y = y; break; }
  }
  if (dart) animal.tiredUntil = villageTime + PREY[animal.kind].tired; // cornered
}
// He fights with the same steps, lunges and swings as his warriors.
function updateHunt(dt) {
  updateHop(king, king.armedUntil > villageTime && kingHunts(), dt);
  if (!kingHunts()) return;
  const away = target => Math.hypot(target.x - king.x, target.y - king.y);
  const targets = [...prey.filter(animal => animal.placed && !animal.backAt), ...combat.enemies.filter(huntable)].filter(target => away(target) < HUNT_READY).sort((a, b) => away(a) - away(b));
  if (!targets.length) return;
  king.armedUntil = villageTime + 1.2; // his sword stays out for a moment
  const target = targets[0];
  if (away(target) > target.radius + king.radius + HUNT_REACH || villageTime < (king.attackAt ?? 0)) return;
  king.attackAt = villageTime + ATTACK_SECONDS;
  king.attackUntil = villageTime + SWING_SECONDS;
  const distance = away(target) || 1;
  king.aim = { x: (target.x - king.x) / distance, y: (target.y - king.y) / distance };
  if (Math.abs(target.x - king.x) > 2) king.facing = target.x > king.x ? 1 : -1;
  needsDraw = true;
  if (!(target.kind in PREY)) {
    const helped = workers.some(fox => isWarrior(fox) && away(fox) < KING_GUARD_RANGE);
    hitEnemy(target, attackOf("swordsman"), king, helped ? HUNTER_SHARE : 1);
    return;
  }
  target.blows--;
  target.hurtUntil = villageTime + .18;
  knockBack(target, king, 3);
  if (target.blows > 0) { target.tiredUntil = 0; return; }
  const food = meatOf(PREY[target.kind].health), apart = away(target) || 1;
  resources.food += food;
  dropMeat(target, food);
  floatLoot(target.x, target.y - 60, "food", food);
  fadeAway(target, { enemy: { ...target }, away: { x: (target.x - king.x) / apart * 14, y: (target.y - king.y) / apart * 14 } });
  Object.assign(target, { backAt: villageTime + PREY_BACK[0] + Math.random() * (PREY_BACK[1] - PREY_BACK[0]), moves: null, tiredUntil: 0 });
  explained.add("hunt");
  updateResourceHud();
}
// Whether the King would beat a boar alone, with some health to spare.
function kingBeats(enemy) {
  const blows = Math.ceil(enemy.hp / hitDamage(attackOf("swordsman"), enemy.defense));
  return king.hp > blows * ATTACK_SECONDS / ENEMY_KINDS[enemy.kind].interval * hitDamage(enemy.attack, HUNTER_ARMOR) * 1.1;
}
// Until the first catch, the nearest animal says how hunting works.
function drawHuntTip() {
  if (!HUNTING || !tutorial || explained.has("hunt") || harvestTip.target || !tipsFit()) return;
  const near = prey.filter(animal => animal.placed && !animal.backAt && isVisible(animal));
  if (near.length) { const { x, y } = nearestOf(near, king); drawPill(x, y + 20, "Walk up to hunt", 16); }
}

const SLAM_CATCHES = 2; // how many warriors a slam is taken to hit, as a player dodges some of them
// `everyone` counts all warriors who go along with the King, wherever they are now.
function fightOdds(enemy, everyone = false) {
  const foes = bandOf(enemy) ? combat.enemies.filter(other => other.hp > 0 && bandOf(other) === bandOf(enemy)) : [enemy];
  const squad = workers.filter(fox => isWarrior(fox) && (everyone ? !fox.guard : flight.airborne || Math.hypot(fox.x - king.x, fox.y - king.y) < SQUAD_RANGE));
  if (!squad.length) return 0;
  const sum = (units, value) => units.reduce((total, unit) => total + value(unit), 0);
  if (NEW_FIGHTS) return oddsByTroop(squad, foes, sum);
  const foeHealth = sum(foes, foe => foe.hp / (isGuarded(foe) ? GUARDED_SHARE : 1)), squadHealth = sum(squad, fox => foes.every(foe => outOfReach(foe, fox)) ? 0 : fox.hp);
  // Each side spreads its blows over the other, in proportion to health.
  if (!squadHealth) return 0;
  const squadPower = sum(foes, foe => foe.hp / (isGuarded(foe) ? GUARDED_SHARE : 1) / foeHealth *
    sum(squad, fox => outOfReach(foe, fox) ? 0 : hitDamage(attackAgainst(fox.assignment, foe), foe.defense) / ATTACK_SECONDS *
      (foe.role === "shieldbearer" && fox.assignment === "archer" ? SHIELD_LETS_THROUGH : 1)));
  const allHealth = sum(squad, fox => fox.hp), foePower = sum(squad, fox => fox.hp / allHealth *
    sum(foes, foe => {
      const slam = slamBase(foe), defense = defenseOf(fox.assignment);
      return hitDamage(foe.attack, defense) / ENEMY_KINDS[foe.kind].interval +
        (slam ? SLAM_CATCHES * hitDamage(foe.attack + slam.slam, defense) / slam.every : 0);
    }));
  return squadPower * squadHealth * lastingPower(squad) / (foePower * foeHealth * lastingPower(foes));
}
// The same by the rules of battle.js: what each side takes from the other in a second, against how much it can take.
function oddsByTroop(squad, foes, sum) {
  for (const fox of squad) readyFighter(fox);
  const share = (units, unit) => unit.hp / sum(units, other => other.hp);
  const hits = ({ stats }) => 1 + (stats.clips ? stats.clips.others * stats.clips.share * .7 : 0);
  // A charge hits hard, unless there are spears to stop it.
  const spears = squad.filter(({ type }) => type === "spearman").length / squad.length, charges = ({ stats: { charge } }) => charge ? (charge.damage + charge.brush * 1.5) / charge.every * Math.max(0, 1 - spears * 2) * 1.5 : 0;
  const power = (side, rivals) => sum(side, unit => sum(rivals, rival => outOfReach(rival, unit) ? 0 : share(rivals, rival) * (unit.stats.reach ? Battle.damageOf(unit, rival) * hits(unit) / unit.stats.every + charges(unit) :
    (hitDamage(unit.attack, armorOf(rival)) / toughnessOf(rival.assignment) + (slamBase(unit) ? SLAM_CATCHES * unit.attack / slamBase(unit).every : 0)) / (slamBase(unit) ? 1 : ENEMY_KINDS[unit.kind].interval))));
  const health = units => sum(units, unit => unit.hp);
  return power(squad, foes) * health(squad) * lastingPower(squad) / (power(foes, squad) * health(foes) * lastingPower(foes));
}
// Whether a group gets a sign once the King is near it, worked out a few times a second.
const dangerous = new WeakMap();
function isDangerous(enemy) {
  const group = bandOf(enemy) ?? enemy, last = dangerous.get(group);
  if (last && villageTime >= last.at && villageTime < last.at + DANGER_CHECK_SECONDS) return last.is;
  const is = !(huntable(enemy) && kingBeats(enemy)) && fightOdds(enemy) < dangerBelow(enemy) + (last?.is ? DANGER_LINGERS : 0);
  dangerous.set(group, { is, at: villageTime });
  return is;
}
// Whether the whole squad, as it is now, would probably lose at a camp.
function tooStrong(camp) {
  const enemy = combat.enemies.find(({ hp, site }) => hp > 0 && site.settlement === camp);
  return Boolean(enemy) && fightOdds(enemy, true) < dangerBelow(enemy) + (goalDanger.hidden ? 0 : DANGER_LINGERS);
}
// A red sign warns about enemies in view that would probably win. One enemy carries it for its whole group. It stays
// during the fight for as long as the squad is losing, and it never stops anyone from fighting.
const DANGER_CHECK_SECONDS = .2;
// `signs` holds the enemy each sign is for, and `tents` the tent it stands over when none of the camp's fighters is clearly
// in view. `boxes` are the bars and buttons over the ground, `top` and `bottom` are how far down the screen the ground
// starts and stops being seen, `from` is where the King was at the last check, and `leaving` holds the camps and animals
// he last walked away from.
const danger = { signs: [], tents: new Map(), checkAt: 0, boxes: [], top: 0, bottom: 1, from: null, leaving: new Set() };
const menuBar = document.querySelector(".main-nav"), actionStack = document.querySelector(".action-stack");
// A bar of menus across the whole screen, as on a phone, hides the ground behind it, and so do the counts at the top.
function measureGround() {
  const view = canvas.getBoundingClientRect(), bar = menuBar.getBoundingClientRect(), counts = statusPanel.getBoundingClientRect();
  danger.bottom = bar.height && bar.width > view.width * .8 ? clamp((bar.top - view.top) / view.height, 0, 1) : 1;
  danger.top = counts.width > view.width * .6 ? clamp((counts.bottom - view.top) / view.height, 0, 1) : 0;
  danger.boxes = [...coveringPanels, menuBar, ...actionStack.querySelectorAll("button")].map(panel => panel.getBoundingClientRect())
    .filter(box => box.height).map(box => ({ left: box.left - view.left, right: box.right - view.left, top: box.top - view.top, bottom: box.bottom - view.top }));
}
// How far inside the visible ground an enemy stands, measured from the nearest edge.
const depthInView = ({ x, y }) => Math.min(x - camera.x, camera.x + camera.width - x, y - camera.y - camera.height * danger.top, camera.y + camera.height * danger.bottom - y);
function kingToCamp(camp) {
  const { half, top, bottom } = campEdges(camp);
  return Math.hypot(Math.max(0, Math.abs(king.x - camp.x) - half), Math.max(0, camp.y + top - king.y, king.y - camp.y - bottom));
}
// A sign waits until the King is this close to the nearest enemy in view, or to the edge of the camp, however much a wide
// window shows. Walled camps are larger and shoot from their towers, so theirs starts farther out.
const SIGN_RANGE = 360, WALLED_SIGN_RANGE = 480, SIGN_KEPT = 60, NEAR_SIGN_RANGE = 290;
// The rat camps are small and don't show from afar on a phone, so theirs may come up before any rat is on the screen (`earlySign`).
const EARLY_SIGN_RANGE = 420;
// Once the King walks away, a sign goes when the last enemy in view is this close to the edge, and comes back only for one well inside it.
const LEAVING_GONE = 130, LEAVING_BACK = 190;
// An enemy this close that has noticed the squad keeps its sign even as the King walks away.
const CHASED_RANGE = 230;
function noticeHeading(groups) {
  const { x, y } = danger.from ?? king, dx = king.x - x, dy = king.y - y, moved = Math.hypot(dx, dy);
  danger.from = { x: king.x, y: king.y };
  if (moved < 15) return;
  const toward = spot => (dx * (spot.x - x) + dy * (spot.y - y)) / (moved * (Math.hypot(spot.x - x, spot.y - y) || 1));
  for (const [group, enemy] of groups) {
    const way = toward(settlements.includes(group) ? group : enemy);
    if (way < -.2) danger.leaving.add(group);
    else if (way > .2) danger.leaving.delete(group);
  }
  for (const group of danger.leaving) if (!groups.has(group)) danger.leaving.delete(group);
}
// Where a sign stands for an enemy or a tent, in screen pixels: over its head or, with no room there, under its feet or beside it. There
// is none until most of it shows in the open, `room` clear of the screen's edges and of every bar and button, so a sign
// never waits at the edge or sits against the buttons.
const SIGN_HALF = 48, TENT_HEAD = 78, SIGN_ROOM = 14, SIGN_ROOM_KEPT = 6;
function signPlace(enemy, room, tent = danger.tents.get(enemy)) {
  const unit = camera.width / canvas.clientWidth, spot = tent ?? enemy;
  const head = tent ? TENT_HEAD : liftOf(enemy) - (barHeights[enemy.kind] ?? (enemy.role === "chieftain" ? -101 : -72));
  const x = (spot.x - camera.x) / unit, y = (spot.y - camera.y) / unit, half = (tent ? 30 : enemy.radius + 6) / unit;
  // A new sign keeps farther from the buttons, and from the bottom of the screen, than one that is already up.
  const clear = room === SIGN_ROOM ? Math.min(40, canvas.clientHeight * .055) : room;
  const open = (left, top, right, bottom, edge, gap) => left >= edge && top >= edge && right <= canvas.clientWidth - edge && bottom <= canvas.clientHeight - gap &&
    !danger.boxes.some(box => left < box.right + gap && right > box.left - gap && top < box.bottom + gap && bottom > box.top - gap);
  // An enemy that has noticed the squad gets its sign at once, and so does one this near that shows on the screen, even
  // behind an open goal. If it stands too near the edge or behind a button, the sign
  // moves from it toward the King, to the first open spot, or else to whichever side of him is open and closest to it.
  const pulledIn = () => {
    const away = Math.hypot(enemy.x - king.x, enemy.y - king.y);
    const near = enemy.site.settlement?.earlySign ? away < EARLY_SIGN_RANGE : depthInView(enemy) > 12 && away < NEAR_SIGN_RANGE;
    if (tent || !enemy.target && !near) return null;
    const kingX = (king.x - camera.x) / unit, kingY = (king.y - camera.y) / unit, headY = y - (head + 12) / unit, spots = [];
    for (let share = 0; share < .85; share += .05) spots.push([x + (kingX - x) * share, headY + (kingY - 90 / unit - headY) * share]);
    const far = ([signX, signY]) => Math.hypot(signX - x, signY - y);
    spots.push(...[[kingX - 85, kingY - 15], [kingX + 85, kingY - 15], [kingX, kingY + 40]].sort((a, b) => far(a) - far(b)));
    return spots.find(([signX, signY]) => open(signX - SIGN_HALF, signY - 24, signX + SIGN_HALF, signY + 2, 10, room === SIGN_ROOM ? 14 : 6)) ?? null;
  };
  if (!open(x - half, y - head * .6 / unit, x + half, y, room, clear)) return pulledIn();
  const over = clamp(x, SIGN_HALF + 6, canvas.clientWidth - SIGN_HALF - 6), beside = half + SIGN_HALF + 6, middle = y - head * .5 / unit + 11;
  const inward = x > canvas.clientWidth / 2 ? -1 : 1;
  for (const [signX, signY] of [[over, y - (head + (!tent && enemy.level > 1 ? 26 : 12)) / unit], [over, y + 36], [x + beside * inward, middle], [x - beside * inward, middle]]) {
    if (open(signX - SIGN_HALF, signY - 24, signX + SIGN_HALF, signY + 2, Math.min(room, 6), Math.min(clear, 16))) return [signX, signY];
  }
  return pulledIn();
}
function signDue(group, members, shown) {
  const camp = settlements.includes(group) ? group : null, kept = shown ? SIGN_KEPT : 0;
  const chased = members.some(enemy => enemy.target && Math.hypot(enemy.x - king.x, enemy.y - king.y) < CHASED_RANGE + (shown ? 30 : 0));
  if (!chased && danger.leaving.has(group) && Math.max(...members.map(depthInView)) < (shown ? LEAVING_GONE : LEAVING_BACK)) return false;
  // The King may stand back from a fight, but a new sign is only for one he is near.
  if (members.some(enemy => enemy.target && (shown || Math.hypot(enemy.x - king.x, enemy.y - king.y) < SQUAD_RANGE))) return true;
  if (camp && kingToCamp(camp) < (camp.wall ? WALLED_SIGN_RANGE : SIGN_RANGE) + kept) return true;
  return members.some(enemy => Math.hypot(enemy.x - king.x, enemy.y - king.y) < SIGN_RANGE + kept);
}
function updateDanger() {
  // A sign that has lost its spot looks for another at once.
  if (villageTime < danger.checkAt && danger.signs.every(enemy => signPlace(enemy, 4))) return;
  danger.checkAt = villageTime + DANGER_CHECK_SECONDS;
  measureGround();
  const away = enemy => Math.hypot(enemy.x - king.x, enemy.y - king.y);
  const groupIn = enemy => bandOf(enemy) ?? enemy, warned = new Map(danger.signs.map(enemy => [groupIn(enemy), enemy]));
  const members = new Map(), signs = [], tents = new Map();
  for (const enemy of activeEnemies()) if (enemy.hp > 0) members.set(groupIn(enemy), [...members.get(groupIn(enemy)) ?? [], enemy]);
  noticeHeading(new Map([...members].map(([group, [enemy]]) => [group, enemy])));
  for (const [group, all] of members) {
    const last = warned.get(group), room = last ? SIGN_ROOM_KEPT : SIGN_ROOM;
    if (!signDue(group, all, Boolean(last)) || !isDangerous(all[0])) continue;
    // Whoever carries the sign keeps it while clearly in view, so that it doesn't jump about.
    const rank = other => (other === last ? 2 : 0) + (other.role === "chieftain" ? 1 : 0);
    const carrier = all.filter(enemy => signPlace(enemy, room, null)).sort((a, b) => rank(b) - rank(a) || away(a) - away(b))[0];
    if (carrier) { signs.push(carrier); continue; }
    const tent = settlements.includes(group) && group.tents.map(([x, y]) => ({ x: group.x + x, y: group.y + y }))
      .sort((a, b) => away(a) - away(b)).find(spot => signPlace(all[0], room, spot));
    if (tent) { signs.push(all[0]); tents.set(all[0], tent); }
  }
  if (signs.length || danger.signs.length) needsDraw = true;
  danger.signs = signs;
  danger.tents = tents;
}
function drawDangerSigns() {
  const unit = camera.width / canvas.clientWidth;
  for (const enemy of danger.signs) {
    const place = enemy.hp > 0 && combat.enemies.includes(enemy) && signPlace(enemy, 4);
    if (!place) continue;
    ctx.font = "800 15px Nunito, system-ui";
    const half = ctx.measureText("Danger").width / 2 + 20, x = camera.x + place[0] * unit, y = camera.y + place[1] * unit;
    ctx.save(); ctx.translate(x, y); ctx.scale(unit, unit);
    block(ctx, -half, -24, half * 2, 26, 9, "#c62f24", ink);
    ctx.fillStyle = "#fff6e0"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText("Danger", -half + 29, -10);
    // A small skull.
    ellipse(ctx, -half + 17, -13, 7, 6.4, "#fff6e0"); ctx.fillRect(-half + 13.2, -9.5, 7.6, 5.2);
    for (const side of [-1, 1]) ellipse(ctx, -half + 17 + side * 2.7, -12.4, 1.8, 2, "#c62f24");
    ctx.fillStyle = "#c62f24"; for (const x of [-1.6, .8]) ctx.fillRect(-half + 17 + x, -7, .9, 2.7);
    ctx.restore();
  }
}
// In the badgers' town, whoever walks in through the outer wall raises the alarm, wherever the patrols are. Those behind the inner wall
// leave the town to the others. They join once someone comes near that wall or strikes one of them, or few of the others are left, and
// nobody can be drawn out of the keep before that.
const holdsKeep = ({ site: { settlement: camp, x, y } }) => Boolean(camp?.innerWall) && Math.abs(x - camp.x) < camp.innerWall.half && y > camp.y + camp.innerWall.top && y < camp.y + camp.innerWall.bottom;
const waitsAtKeep = enemy => holdsKeep(enemy) && !enemy.site.settlement.breached;
const BREACH_REACH = 60, INNER_REACH = 20; // from outside the inner wall, and well inside it
const TOWN_GUARDS_FEW = 3;
function updateBreach(camp, group) {
  if (!camp.innerWall) return;
  camp.breached = alarmed(camp) && (camp.breached || group.some(enemy => holdsKeep(enemy) && enemy.hp < enemy.maxHp) ||
    someoneWithin(camp, BREACH_REACH) || inTown(camp) && group.filter(enemy => !holdsKeep(enemy) && !enemy.site.perch).length <= TOWN_GUARDS_FEW);
}
const someoneWithin = (camp, reach, wall = camp.innerWall, people = [king, ...workers.filter(isWarrior)]) => people.some(({ x, y }) =>
  Math.abs(x - camp.x) < wall.half + reach && y > camp.y + wall.top - reach && y < camp.y + wall.bottom + reach);
// A King in the air can still look the town over.
const inTown = camp => Boolean(camp.innerWall) && someoneWithin(camp, 0, camp.wall, [...flight.airborne ? [] : [king], ...workers.filter(isWarrior)]);
function leaveShelter(enemy) {
  Object.assign(enemy, { ...enemy.home, inside: false, emergeAt: null, combatPath: null, along: undefined });
  enemy.target = groupOf(enemy).find(ally => ally.target)?.target ?? null;
  needsDraw = true;
}
// The rest of an alarmed settlement comes out of its tents, one after another. When its chieftain is half beaten, those
// waiting in the keep come too. Once things are quiet, they all go back inside.
function updateShelters(camp) {
  const group = combat.enemies.filter(enemy => enemy.site.settlement === camp), outside = group.filter(enemy => !enemy.inside);
  const callOut = shelter => group.filter(enemy => enemy.inside && enemy.site.inside === shelter && !enemy.emergeAt && !waitsAtKeep(enemy))
    .forEach((enemy, index) => {
      enemy.emergeAt = villageTime + (shelter === "reserve" ? .8 + index * (BADGER_TOWN ? .3 : .65) : .3 + index * .25);
    });
  // With nobody left outdoors to raise the alarm, except on towers out of range, whoever walks in does, or the last ones would never come out.
  const found = outside.every(enemy => enemy.perched) && group.length && [king, ...workers.filter(isWarrior)].some(({ x, y }) => Math.hypot(x - camp.x, y - camp.y) < camp.radius);
  if (!march && (found || group.length && inTown(camp)) || outside.some(enemy => enemy.target)) camp.alarmedAt = villageTime;
  updateBreach(camp, group);
  if (alarmed(camp)) {
    callOut("tent");
    if (camp.breached && group.some(enemy => enemy.inside && enemy.site.inside === "keep" && !enemy.emergeAt) && someoneWithin(camp, -INNER_REACH)) {
      callOut("keep");
      showNotice("More badgers are coming out of the keep!");
    }
    const chieftain = outside.find(enemy => enemy.role === "chieftain");
    if (group.some(enemy => enemy.inside && enemy.site.inside === "reserve" && !enemy.emergeAt && !waitsAtKeep(enemy)) &&
        (!chieftain || chieftain.hp <= chieftain.maxHp / 2)) {
      callOut("reserve");
      showNotice("The chieftain's guard is coming!");
    }
    for (const enemy of group) if (enemy.inside && enemy.emergeAt <= villageTime && enemy.emergeAt) leaveShelter(enemy);
    return;
  }
  for (const enemy of group) {
    if (!enemy.site.inside) continue;
    enemy.emergeAt = null;
    if (enemy.inside) enemy.hp = enemy.maxHp;
    else if (Math.hypot(enemy.x - enemy.home.x, enemy.y - enemy.home.y) < 14) { enemy.inside = true; enemy.roamGoal = null; needsDraw = true; }
  }
}
function updatePerches(camp) {
  const group = combat.enemies.filter(enemy => enemy.site.settlement === camp), alone = group.every(enemy => enemy.site.perch);
  // In the new fights an archer whose tower nobody is near climbs down and joins, once the squad has reached the inner wall.
  const idle = enemy => NEW_FIGHTS && camp.breached && (!enemy.perched || ![king, ...workers.filter(isWarrior)].some(({ x, y }) => Math.hypot(x - enemy.x, y - enemy.y) < TOWER_RANGE + 80));
  for (const enemy of group) {
    if (!enemy.site.perch) continue;
    const down = alone || idle(enemy);
    if (enemy.perched !== down) continue;
    enemy.perched = !down;
    if (down) Object.assign(enemy, findEnemyHome({ ...enemy.site, perch: false, x: enemy.home.x * .9 + camp.x * .1, y: enemy.home.y - 45 }));
    else Object.assign(enemy, enemy.home);
    enemy.combatPath = enemy.target = null;
    needsDraw = true;
  }
}
// Snares outside three of a village's four gates. The way in without any differs from game to game.
function laySnares(camp) {
  const { half, top, bottom } = camp.wall, side = (sideGateOf(camp.wall)[0] + sideGateOf(camp.wall)[1]) / 2;
  const gates = [[0, bottom, 0, 1], [half, side, 1, 0], [0, top, 0, -1], [-half, side, -1, 0]];
  gates.splice(Math.floor(chance(camp.x, camp.y, 71) * gates.length), 1);
  for (const [x, y, outX, outY] of gates) for (const [out, along] of [[72, -46], [72, 46], [128, 0]]) {
    const spot = { x: camp.x + x + outX * out + outY * along, y: camp.y + y + outY * out + outX * along };
    if (canStand(spot.x, spot.y, 14)) snares.push({ ...spot, camp, armedAt: 0 });
  }
  camp.snaresLaid = true;
}
function clearSnares(camp) {
  for (let i = snares.length - 1; i >= 0; i--) if (snares[i].camp === camp) snares.splice(i, 1);
  camp.snaresLaid = false;
}
function updateSnares(fighters) {
  for (let i = snares.length - 1; i >= 0; i--) {
    const snare = snares[i];
    if (villageTime < snare.armedAt || march) { needsDraw = true; continue; }
    if (snare.goneAt) { if (villageTime >= snare.goneAt) { snares.splice(i, 1); needsDraw = true; } continue; }
    const near = fighters.filter(fox => Math.hypot(fox.x - snare.x, fox.y - snare.y) < SNARE_REACH);
    if (!near.some(fox => Math.hypot(fox.x - snare.x, fox.y - snare.y) < SNARE_REACH * .6)) continue;
    snare.goneAt = villageTime + SNARE_SECONDS;
    for (const fox of near) {
      fox.heldUntil = snare.goneAt;
      fox.combatPath = fox.dodging = null;
      fox.glide = fox.fightPace = 0;
      const damage = Math.min(fox.hp - 1, hitDamage(SNARE_ATTACK + (snare.camp.level - 1) * LEVEL_POINTS, defenseOf(fox.assignment)));
      if (damage > 0) { fox.hp -= damage; fox.hurtUntil = villageTime + .18; }
    }
    if (!combat.snareNoticed) {
      combat.snareNoticed = true;
      showNotice("Snare! Go around the ropes.");
    }
    needsDraw = true;
  }
}
// In New game plus a camp can't be worn down by shooting and running. Each time the King draws his squad out of a fight, so that nobody
// there has anyone left to chase, a few of those beaten since the last time are back. A squad that has lost half its warriors, and falls
// back, keeps what it won.
const REGROUPS = 3, REGROUP_AFTER = 1;
function regroup(camp) {
  if (!OLD_PLUS) return;
  const chasing = combat.enemies.some(enemy => enemy.site.settlement === camp && enemy.target);
  if (chasing) { camp.stirredAt ??= villageTime; camp.quietAt = null; return; }
  if (camp.stirredAt == null || camp.halved || fallingBack) return;
  const left = combat.order === "retreat" || Math.hypot(king.x - camp.x, king.y - camp.y) > camp.radius + 200;
  if (!left) { camp.quietAt = null; return; }
  camp.quietAt ??= villageTime;
  if (villageTime - camp.quietAt < REGROUP_AFTER) return;
  const back = enemySites.filter(site => site.settlement === camp && !site.enemy && !site.beaten && site.fellAt >= camp.stirredAt)
    .sort((a, b) => Boolean(b.inside) - Boolean(a.inside)).slice(0, REGROUPS);
  camp.stirredAt = camp.quietAt = null;
  if (!back.length) return;
  for (const site of back) site.respawnAt = Math.min(site.respawnAt, villageTime);
  if (villageTime < (camp.regroupNoticeAt ?? 0)) return;
  camp.regroupNoticeAt = villageTime + 60;
  showNotice("You left the fight, so the camp got fighters back.");
}
const campFighters = camp => workers.filter(fox => isWarrior(fox) && !fox.guard && Math.hypot(fox.x - camp.x, fox.y - camp.y) < camp.radius + ALARM_CHASE);
function reinforceWalled(camp) {
  if (alarmed(camp)) {
    // `mustered` is the most warriors seen in this fight, with the `fallen`, so a squad that arrives in parts counts whole.
    camp.mustered = Math.max(camp.mustered ?? 0, campFighters(camp).length + (camp.fallen ?? 0));
    if (!NEW_FIGHTS && !camp.halved && camp.mustered >= 4 && camp.fallen >= camp.mustered * FALL_BACK_AT) camp.halved = camp.everHalved = true;
    if (camp.halved) for (const site of enemySites) if (site.settlement === camp && !site.enemy) site.beaten = true;
    return;
  }
  camp.mustered = camp.fallen = 0;
  camp.halved = false;
  if (Math.hypot(king.x - camp.x, king.y - camp.y) < camp.radius + ALARM_CHASE) return; // nobody appears in front of him
  for (const site of enemySites) {
    if (site.settlement !== camp || site.enemy || site.beaten || villageTime - (site.fellAt ?? camp.foughtAt) <= WALLED_RETURN) continue;
    site.respawnAt = Math.min(site.respawnAt, villageTime);
    camp.snaresLaid = false;
  }
}
function updateSettlements() {
  for (const camp of settlements) {
    if (!camp.cleared) { updateShelters(camp); updatePerches(camp); regroup(camp); }
    if (camp.snared && !camp.cleared && !camp.snaresLaid && !alarmed(camp)) { clearSnares(camp); laySnares(camp); }
    if (camp.cleared) continue;
    if (camp.wall) { reinforceWalled(camp); continue; }
    if (villageTime - camp.foughtAt <= REINFORCE_AFTER) continue;
    for (const site of enemySites) if (site.settlement === camp && !site.enemy) {
      site.respawnAt = Math.min(site.respawnAt, villageTime);
      camp.snaresLaid = false;
    }
  }
}
// In a village that starts in a clearing, every camp beaten after the first makes those still standing call in more fighters, so
// whichever the player picks next is a tougher one. How many follows from the camps beaten alone, so there is nothing to save. Most
// wait in the tents, and every third walks outside, where the player sees that the camp has grown. Numbers are guesses, to tune in play.
const CALLED_IN = [0, 1, 2, 4, 6, 8, 9, 10]; // by the number of camps beaten, few at first and more once the army is large
const GROWTH_ROLES = NEW_FIGHTS ? { rat: [undefined, undefined, "slinger"], raccoon: [undefined, "slinger", undefined], badger: ["shieldbearer", undefined, "archer"] } : { rat: [undefined, "slinger", undefined], raccoon: [undefined, "archer", undefined], badger: [undefined, "archer", "shieldbearer"] };
const growsWithWins = camp => ROOMY && !camp.cleared && camp !== settlements[0];
function calledIn(camp, number) {
  const outside = number % 3 === 0, [x, y] = outside ? patrolSpot(camp, number * .19 % 1) : camp.tents[number % camp.tents.length];
  const site = { kind: camp.kind, role: GROWTH_ROLES[camp.kind][Math.floor(number / 3 + number) % 3], inside: outside ? undefined : "tent", level: camp.level || 1,
    x: camp.x + x, y: camp.y + y + (outside ? 0 : 30), reach: 120, step: 20, respawnAt: 0, settlement: camp, calledIn: true };
  // Saved villages know every fighter by where they stand.
  while (enemySites.some(other => other.settlement === camp && siteName(other) === siteName(site))) site.x += 7;
  return site;
}
function growCamps() {
  const fighters = CALLED_IN[Math.min(beatenChoices(), CALLED_IN.length - 1)];
  let grew = false;
  for (const camp of settlements.filter(growsWithWins)) {
    for (let number = camp.calledIn ?? 0; number < fighters; number++) {
      enemySites.push(calledIn(camp, number));
      camp.calledIn = number + 1;
      grew = true;
    }
  }
  return grew;
}
const fightersAt = camp => enemySites.filter(site => site.settlement === camp).length;
// Freed villagers join the village even if it's full, and walk home on their own.
let newcomers = 0; // rescued villagers so far
function welcomeVillagers(spots, camp = null) {
  for (const { x, y } of spots) {
    const fox = createWorker(x, y);
    if (camp?.base) fox.waitsAt = settlements.indexOf(camp);
    fox.parking = campfireSpot(fox);
    fox.returnHome = true;
  }
  resources.population += spots.length;
  resources.capacity += spots.length; // they bring their own room, so a rescue never keeps anyone else out
  newcomers += spots.length;
  updateResourceHud();
}
// Those freed at a camp where the King can build wait there. Once he has, they work around it. If he goes away without
// building, they walk home. `waitsAt` is the number of their camp.
const FREED_WAIT_RANGE = 1500, NEARBY_WORK = 700;
const isWaiting = fox => fox.waitsAt !== undefined;
let nextFreedCheck = 0;
function updateFreed() {
  if (villageTime < nextFreedCheck) return;
  nextFreedCheck = villageTime + 1;
  for (const fox of workers.filter(isWaiting)) {
    const camp = settlements[fox.waitsAt], base = baseAt(camp);
    if (fox.assignment === "idle" && (base ? base.progress < 1 : awayFrom(camp) < FREED_WAIT_RANGE)) continue;
    delete fox.waitsAt;
    if (fox.assignment !== "idle") continue;
    fox.parking = campfireSpot(fox);
    fox.returnHome = true;
    const job = base && ["wood", "stone"].find(job => wildInReach(job).some(item => isUntouched(item) && Math.hypot(item.x - base.x, item.y - base.y) < NEARBY_WORK));
    if (job) takeJob(fox, job);
  }
}
// The armory's prize: every weapon and armor of the warriors gains a small level, or the next tool after the last one, free of charge.
function improveGear() {
  let improved = false;
  for (const [job, part] of [["swordsman", "weapon"], ["swordsman", "armor"], ["spearman", "weapon"], ["archer", "weapon"], ["archer", "armor"], ...(learned.cavalry ? [["cavalry", "weapon"]] : [])]) {
    const ladder = upgrades[job][part], next = nextUpgrade(job, part);
    if (!next || next.locked) continue;
    if (ladder.level < (ladder.levels ?? UPGRADE_LEVELS)) ladder.level++;
    else { ladder.tool++; ladder.level = 0; }
    improved = true;
  }
  if (improved && !villageDialog.open) refreshBarracks();
  return improved ? "All your warriors' gear is one level better." : "";
}
// Troops who were held at a camp join the squad, even if the village is full.
const joinersOf = camp => camp.joins ?? (camp.archers ? ["archer", camp.archers] : null);
function freeTroops(camp) {
  const [job, count] = joinersOf(camp);
  for (let i = 0; i < count; i++) {
    const fox = createWorker(camp.x + (i - (count - 1) / 2) * 26, camp.y + 45, job);
    fox.maxHp = fox.hp = healthOf(job); fox.attackAt = 0; fox.combatPath = null;
  }
  resources.population += count;
  resources.capacity += count;
  newcomers += count; // they bring their own room, also after a reload
  updateResourceHud();
  return `${count} ${JOB_NAMES[job][1]} join you.`;
}
// The ground around a camp that was won slowly takes the player's color. Its trees follow one by one, the nearest first.
const LAND_FADE = 4.5, LAND_FADE_WAIT = .5, TREE_FADE = 1.5;
function repaintLand(camps, gradual = true) {
  if (!NEW_FIGHTS || !camps.length) return;
  const reach = COUNTRY_EDGE + 350;
  for (const item of scenery) {
    if (!COUNTRY_ART.has(item.kind)) continue;
    const away = Math.min(...camps.map(camp => Math.hypot(item.x - camp.x, item.y - camp.y)));
    if (away >= reach) continue;
    const before = item.sprite;
    Object.assign(item, getScenerySprite(item));
    if (gradual && item.sprite !== before) item.turning = { before, from: villageTime + LAND_FADE_WAIT + (LAND_FADE - TREE_FADE) * away / reach };
  }
  terrainVersion++;
  if (gradual) turnGround(camps); else repaintGround();
}
function settlerDefeated(enemy) {
  const camp = enemy.site.settlement;
  if (enemy.site.pack?.warband) return warbandDefeated(enemy);
  if (enemy.site.raid) return raiders().length ? enemyName(enemy) + " defeated." : "All raiders beaten.";
  if (enemySites.some(site => site.settlement === camp && site.enemy)) return enemyName(enemy) + " defeated.";
  camp.cleared = true;
  clearSnares(camp);
  // Camps are too far from home for villagers to fetch the loot, so the King takes it.
  // It bursts out of the tents as they are torn down.
  camp.spoils = { until: villageTime + SPOILS_WAIT, parts: shareOut(camp.loot, camp.tents.length) };
  const { captives = 0 } = camp;
  welcomeVillagers(Array.from({ length: captives }, (_, i) => ({ x: camp.x + (i - (captives - 1) / 2) * 26, y: camp.y + 45 })), camp);
  const grew = growCamps();
  const won = camp.gear ? improveGear() : joinersOf(camp) ? freeTroops(camp) : "";
  lightRestFire(camp);
  if (camp === settlements[0]) markOpeningProgress("ratCamp");
  if (camp === stronghold) flyOwnColors();
  refreshOpeningGuide();
  if (camp !== stronghold) markFinds(camp);
  const plan = Object.values(plans).find(plan => plan.camp() === camp);
  // A rank won with the camp is told here too, instead of in an announcement of its own.
  const ranked = renown.announced < renownRank(), first = !NEW_FIGHTS && !renown.explained && renown.points > 0;
  const rank = ranked ? `${nextRankGain()}.` : first && "You earned Renown. See it in Upgrades.";
  if (ranked) renown.announced++;
  if (NEW_FIGHTS) {
    repaintLand([camp]);
    const freed = captives && `${captives} freed villagers ${camp.base === "hall" ? "wait for a town hall" : "settle here"}.`;
    showBanner(`The ${camp.name} is yours!`, [won, freed].filter(Boolean).join(" "), camp.loot);
    if (rank || grew) showPopup("Your land grows", [rank, grew && "Other camps call in more fighters."].filter(Boolean).join(" "), "star");
  }
  if (first) { renown.explained = true; renown.pointUntil = villageTime + RENOWN_POINTS_FOR; }
  if (!NEW_FIGHTS) showBanner(`${camp.name[0].toUpperCase()}${camp.name.slice(1)} cleared!`,
    [won, rank, grew && "The other camps call in more fighters."].filter(Boolean).join(" "), camp.loot); // the freed villagers and the finds on the map speak for themselves
  if (events.nextAt !== null) events.nextAt = Math.max(events.nextAt, villageTime + EVENT_AFTER_CAMP);
  if (plan?.learns) { learned[plan.learns] = true; if (plan.learns === "cavalry") equipRiders(); introduce(plan.learns, true); refreshBarracks(); }
  else if (plan) showUnlock(plan);
  return `The ${camp.name} is cleared! You win ${lootLabel(camp.loot)}.` + (captives ? ` The ${captives} villagers held there ${NEW_FIGHTS && camp.base === "outpost" ? "settle here" : camp.base ? `will work here if you build ${BASES[camp.base].article} ${BASES[camp.base].label}` : "are on their way to your village"}.` : "");
}

// What the King can build at a cleared camp, named by the camp's `base`. His squad builds it, so no villager has to walk
// there. Prices and time are guesses, to tune in play.
const BASES = {
  outpost: { name: "Outpost", label: "outpost", article: "an", cost: { wood: 100, stone: 30 }, size: 1.1, footprint: [[-30, -16], [30, -16], [30, 8], [-30, 8]], fire: { down: 84, rx: 104, ry: 50 }, plot: [66, 32], sign: 112, sight: 1700 },
  hall: { name: "Town Hall", label: "town hall", article: "a", cost: NEW_FIGHTS ? { wood: 200 } : { wood: 300, stone: 100 }, size: HALL_SCALE, footprint: cottageFootprint, fire: { down: clearing.y - townHall.y, rx: clearing.rx, ry: clearing.ry }, plot: [118, 46], sign: 168, sight: 1300 },
};
withoutStone(BASES.outpost.cost);
const BASE_SECONDS = 8;
const baseAt = camp => bases.find(base => base.camp === camp);
function lightRestFire(camp) {
  if (!camp.restful || camp.rest) return;
  // Where a base can be built, the fire lies in front of the sign for it, to show that it warms the squad without one.
  const x = camp.x, y = camp.y + (camp.base ? 45 : 0);
  camp.rest = { x, y, fire: { x, y, rx: 150, ry: 73 } };
  repaintGround();
}
function planBase(camp) {
  const { fire: { down, rx, ry } } = BASES[camp.base], x = camp.x, y = camp.y - 60;
  return { camp, kind: camp.base, x, y, fire: { x, y: y + down, rx, ry }, door: [x, y + 35], progress: 0 };
}
// Whether the player had built something in the way, before the spot was kept free.
const baseBlocked = ({ x, y, fire }) => constructionSites.some(site =>
  Math.abs(site.x - x) < fire.rx + 100 && site.y > y - 150 && site.y < fire.y + fire.ry + 110);
const CAMP_FADE = 2.5; // seconds in which the beaten camp fades away around the new building
let fadingCamp = { items: [], until: 0 };
function addBase(camp, progress = 0) {
  collectSpoils(camp);
  const base = { ...planBase(camp), progress }, { size, footprint } = BASES[base.kind];
  const near = item => Math.hypot(item.x - camp.x, item.y - camp.y) < camp.radius + 120 && /^(tent|lodge|forge|(fence|rampart) .*)$/.test(item.kind);
  for (const item of solidLandmarks.filter(near)) { solidLandmarks.splice(solidLandmarks.indexOf(item), 1); solidIndex.remove(item); }
  fadingCamp = { items: progress < 1 ? scenery.filter(near) : [], until: villageTime + CAMP_FADE };
  for (const item of scenery.filter(near)) { scenery.splice(scenery.indexOf(item), 1); sceneryIndex.remove(item); }
  const landmark = { kind: base.kind, x: base.x, y: base.y, footprint, size };
  base.site = { ...landmark, source: landmark, ...getScenerySprite(landmark), progress };
  solidLandmarks.push(landmark); solidIndex.add(landmark);
  scenery.push(base.site); sceneryIndex.add(base.site);
  bases.push(base);
  repaintGround();
  terrainVersion++;
  needsDraw = true;
  return base;
}
// The beaten camps where an outpost or a town hall can still be built.
// In the new fights an outpost rises by itself, and only a town hall is for the player to build.
const openCamps = () => settlements.filter(camp => camp.base && !(NEW_FIGHTS && camp.base === "outpost") && camp.cleared && !baseAt(camp) && !baseBlocked(planBase(camp)));
function claimableCamp() {
  if (flight.airborne || boat.aboard) return null;
  return openCamps().find(camp => Math.hypot(king.x - camp.x, king.y - camp.y) < camp.radius + 60) ?? null;
}
// Tapping the marked spot does the same as the button.
function tapCampSpot(camp) {
  if (inFight()) refuse("Finish the fight first");
  else if (claimableCamp() === camp) claimCamp();
  else refuse("Bring the King closer");
}
// A dashed plot on the ground, and over the roof or tents that still stand there a pin and a gold label, clear of the squad
// around the campfire. `sign` in BASES is how high the label hangs. It comes lower where the boxes at the top would cover it.
function campSignY({ y, kind }) {
  const unit = camera.width / canvas.clientWidth, view = canvas.getBoundingClientRect().top;
  const covered = Math.max(...[statusPanel, openingGuide, siegeCard, eventCard].map(panel => panel.getBoundingClientRect().bottom - view));
  return clamp(camera.y + covered * unit + 74, y - BASES[kind].sign, y - 30);
}
const spotBox = plan => ({ left: plan.x - 90, right: plan.x + 90, top: campSignY(plan) - 66, bottom: plan.y + 30 });
function drawCampPlots() {
  for (const camp of openCamps()) {
    const { x, y, kind } = planBase(camp), [rx, ry] = BASES[kind].plot;
    if (!isVisible({ x, y })) continue;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe28d66"; ctx.fill();
    ctx.setLineDash([11, 8]); ctx.lineWidth = 6; ctx.strokeStyle = ink; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = "#fffbf0"; ctx.stroke();
    ctx.restore();
  }
}
function drawCampSigns() {
  for (const camp of openCamps()) {
    const plan = planBase(camp), { x, y, kind } = plan;
    if (!isVisible({ x, y })) continue;
    ctx.save();
    ctx.translate(x, campSignY(plan) + Math.sin(villageTime * 3) * 3);
    ctx.font = "800 21px Nunito, system-ui";
    ctx.textAlign = "center";
    const label = `Build ${BASES[kind].label}`, width = ctx.measureText(label).width + 28;
    smoothOutlined(ctx, "#f7c962", "M-9 14 L9 14 L0 27 Z", 3);
    block(ctx, -width / 2, -18, width, 36, 11, "#f7c962", ink, 3);
    ctx.fillStyle = ink;
    ctx.fillText(label, 0, 7);
    ctx.translate(0, -44);
    ctx.scale(.8, .8);
    ctx.rotate(Math.PI / 2);
    smoothOutlined(ctx, BUILD_SIGN.back, SIGN_SHAPE, 3);
    ctx.rotate(-Math.PI / 2);
    ctx.translate(0, -2);
    BUILD_SIGN.paint(ctx);
    ctx.restore();
    needsDraw = true;
  }
  // A beaten camp's campfire says that it heals, to whoever needs it.
  if (healingDisplay.active || ![king, ...workers.filter(isWarrior)].some(isHurt)) return;
  for (const { x, y } of restFires()) if (isVisible({ x, y }) && awayFrom({ x, y }) < 600) drawPill(x, y + 14, "Heal here", 15);
}
function claimCamp() {
  const camp = claimableCamp();
  if (!camp) return;
  const { cost } = BASES[camp.base], missing = missingSupplies(cost);
  if (missing.length) { refuse(`Need ${missing.join(" and ")}`); return; }
  for (const [name, amount] of Object.entries(cost)) resources[name] -= amount;
  notice.hidden = true; // it may still be saying that this can be built
  const base = addBase(camp);
  if (guardedFire === camp.rest?.fire) guardedFire = base.fire;
  stepAside();
  updateResourceHud();
  saveVillage();
}
// A camp that was won is the player's at once: an outpost rises there by itself, once the loot is out of the tents or a moment has
// passed. A raccoon village takes a town hall, which costs some wood. Villagers freed there then add a farm. A camp crowded by an earlier building keeps its campfire alone.
const CLAIM_AFTER = 2.5, CLAIM_BY = 7;
const HALL_WAIT = 15; // seconds that the fallen wait for the player to build a town hall, before they wake up elsewhere
const willSettle = camp => NEW_FIGHTS && Boolean(camp?.base) && camp.cleared && baseAt(camp)?.progress !== 1 && (Boolean(baseAt(camp)) || !baseBlocked(planBase(camp)) && (camp.base === "outpost" || villageTime - camp.foughtAt < HALL_WAIT));
function settleCamps() {
  if (!NEW_FIGHTS || inFight()) return;
  const camp = settlements.find(camp => camp.base === "outpost" && willSettle(camp) && !baseAt(camp) &&
    villageTime - camp.foughtAt > (camp.spoils?.parts.some(part => Object.keys(part).length) ? CLAIM_BY : CLAIM_AFTER));
  if (!camp) return;
  const base = addBase(camp);
  if (guardedFire === camp.rest?.fire) guardedFire = base.fire;
  stepAside();
}
function foundFarm({ camp, x, y }) {
  const farm = buildings.find(({ kind }) => kind === "garden");
  for (let away = 190; away < 560; away += 30) {
    for (let turn = 0; turn < 12; turn++) {
      const angle = (turn % 2 ? -1 : 1) * Math.ceil(turn / 2) * Math.PI / 6;
      const spot = { ...farm, cost: {}, x: Math.round(x + Math.cos(angle) * away), y: Math.round(y + 40 + Math.sin(angle) * away) };
      if (placementProblem(spot) || !findFoxPath({ x: camp.x, y: baseAt(camp).fire.y, radius: 11 }, [spot.x, spot.y + 45])) continue;
      addConstructionSite({ kind: farm.kind, x: spot.x, y: spot.y, footprint: farm.footprint, size: farm.size }, farm.name, farm.production);
      terrainVersion++;
      stepAside();
      return;
    }
  }
}
function updateBases() {
  settleCamps();
  tellOfGrowth();
  for (const base of bases) {
    if (base.progress === 1) continue;
    base.progress = base.site.progress = Math.min(1, base.progress + (villageTime - (base.workedAt ?? villageTime)) / BASE_SECONDS);
    base.workedAt = villageTime;
    needsDraw = true;
    if (base.progress < 1) continue;
    if (base.kind === "hall") resources.capacity += HALL_ROOM;
    explored.reveal(base.x, base.y, BASES[base.kind].sight);
    updateResourceHud();
    if (NEW_FIGHTS) {
      if (base.camp.captives) foundFarm(base);
      explainOnce("travel", "Travel between your places", "Stand by a campfire of yours and tap Travel.", "home");
    }
    if (base.kind === "hall") showNews(base.x, base.y - 90, `Town hall built: ${HALL_ROOM} more villagers`);
    else showNews(base.x, base.y - 90, "Outpost built: warriors heal here");
  }
}
const claimButton = document.querySelector("#claim-camp");
claimButton.addEventListener("click", claimCamp);
function refreshClaimAction() {
  const camp = !ruler || inFight() || placement || !help.hidden || !buildMenu.hidden || villageDialog.open ? null : claimableCamp();
  claimButton.hidden = !camp;
  if (!camp) return;
  const { label, cost } = BASES[camp.base];
  if (claimButton.dataset.label !== label) {
    claimButton.dataset.label = label;
    claimButton.innerHTML = `Build ${label} <kbd>N</kbd><span class="cost"></span>`;
  }
  showCost(claimButton.querySelector(".cost"), cost);
}
function hitEnemy(boar, attack, from, share = 1) { // `share` is how much of the damage gets through
  if (!activeEnemies().includes(boar)) return;
  const shielded = from?.assignment === "archer" && stopsArrows(boar, from);
  const guarded = isGuarded(boar);
  const damage = hitDamage(attack, boar.defense) * (shielded ? SHIELD_LETS_THROUGH : 1) * (guarded ? GUARDED_SHARE : 1) * share;
  if (guarded && !combat.guardNoticed && combat.fightTarget === boar) {
    combat.guardNoticed = true;
    showNotice("Beat the chieftain's guards first.");
  }
  if (shielded && !combat.shieldNoticed) {
    combat.shieldNoticed = true;
    showNotice("Shields stop arrows from the front.");
  }
  if (boar.kind === "bear" && from && upgrades[from.assignment]?.weapon.tool === 0 && !boar.hideNoticed) {
    boar.hideNoticed = true;
    showNotice("Thick hide! Get better weapons.");
  }
  wound(boar, damage, from, shielded);
}
// What follows from a blow, however its damage was worked out.
function wound(boar, damage, from, shielded = false) {
  boar.hp -= damage; boar.hurtUntil = villageTime + .18;
  const tower = from?.kind === "tower"; // nobody can hit back at a tower, and its shots don't put the squad in a fight
  if (!tower) combat.lastBlowAt = villageTime;
  knockBack(boar, from || king, 1.5);
  if (!NEW_FIGHTS) floatEvent(boar.x, boar.y - liftOf(boar) - 55, shielded ? "Blocked" : "−" + Math.round(damage), shielded ? "#d5dde0" : "#fff2ce");
  const rank = unit => ({ swordsman: 3, cavalry: 2, spearman: 2, archer: 1 })[unit?.assignment] ?? 0;
  if (from && !tower && boar.kind !== "weasel" && !shootsFrom(boar) && !(isFlanker(boar) && boar.target) && rank(from) > rank(boar.target)) boar.target = from;
  if (boar.site.settlement) boar.site.settlement.foughtAt = boar.site.settlement.alarmedAt = villageTime;
  if (!tower) for (const ally of groupOf(boar)) ally.target ||= from || king;
  needsDraw = true;
}
const BEAST_SCALE = 1.95, BOAR_SCALE = 1.4, WILDCAT_SCALE = 1.65, BEAR_SCALE = 1.95;
function drawBearBody(paint, bear) {
  paint.save(); paint.scale((bear.facing || 1) * BEAR_SCALE, BEAR_SCALE);
  const stride = Math.sin(bear.step || 0) * 4;
  const swipe = bear.biteUntil > villageTime ? Math.sin(Math.PI * (bear.biteUntil - villageTime) / .272) : 0;
  const rear = windupProgress(bear);
  const hurt = bear.hurtUntil > villageTime;
  const coat = hurt ? "#c9a184" : "#74503a", dark = hurt ? "#a98469" : "#573a29";
  beastLeg(paint, -13 - stride, 0, 19, 11.5, dark);
  beastLeg(paint, 18 + stride, 0, 19, 11.5, dark);
  // A deep, round body under the grizzly's high shoulder hump.
  smoothOutlined(paint, coat, "M-40 -25 C-41 -39 -30 -45 -17 -44.5 C-9 -44 -5 -46 3 -50 C12 -54 23 -50 28 -41 C32 -31 29 -18 19 -12 C9 -7 -4 -7 -15 -7.5 C-29 -7 -39 -13 -40 -25 Z");
  beastLeg(paint, -23 + stride, 0, 21, 15, coat, true);
  beastLeg(paint, 15 - stride + swipe * 14, -swipe * 11 - rear * 9, 23, 14.5, coat, true);
  paint.translate(1 + swipe * 4 - rear * 3, 1 + swipe * 2 - rear * 4); paint.scale(1.08, 1.08);
  smoothOutlined(paint, coat, "M17 -44 C13 -51 22 -55 26 -48 Z", 1.7);
  smoothOutlined(paint, coat, "M28 -47 C28 -54.5 36 -53 34 -45.5 Z", 1.7);
  smoothFill(paint, "#b58563", "M19 -46 C17.4 -49.4 21.6 -51 23.6 -47.6 Z");
  smoothOutlined(paint, coat, "M9 -34 C9 -44 18 -49 28 -48 C35 -47 38.6 -42 40.4 -38 C44.4 -37 48.6 -35 48.6 -30.6 C48.6 -25.6 43 -24 38 -23.6 C31 -20.6 22 -19 16 -22 C11 -24.4 9 -29 9 -34 Z", 1.8);
  smoothFill(paint, "#d0a578", "M34.6 -36 C39 -37.6 48 -35.5 48 -30.6 C48 -26 42 -24.8 37 -25 C32.4 -26.4 32 -34 34.6 -36 Z");
  smoothFill(paint, "#2d211a", "M43 -36.6 C46 -37.4 50.4 -34.8 49.6 -32 C47 -30.6 43.2 -32.4 43 -36.6 Z");
  smoothLine(paint, "#4a3022", 1.5, "M46.6 -28.4 C43 -26.6 40 -27 37 -29");
  smoothFill(paint, "#fff6e0", "M41 -27.4 l1 2.6 l1.3 -2.7 Z");
  drawEye(paint, 32.8, -38.4);
  smoothLine(paint, "#3e291d", 2.2, "M28.6 -43 L35.8 -40.4");
  paint.restore();
}
function drawWildcatBody(paint, cat) {
  paint.save(); paint.scale((cat.facing || 1) * WILDCAT_SCALE, WILDCAT_SCALE);
  const step = cat.step || 0;
  const stride = Math.sin(step) * Math.min(4, (cat.moveSpeed || 0) / 14);
  const pounceTime = clamp(1 - (cat.pounceUntil - villageTime) / WILDCAT_POUNCE_SECONDS, 0, 1);
  const swipeTime = clamp(1 - (cat.biteUntil - villageTime) / WILDCAT_SWIPE_SECONDS, 0, 1);
  const leap = Math.sin(pounceTime * Math.PI);
  const swing = swipeTime < .25 ? -swipeTime / .25
    : swipeTime < .57 ? -1 + 2 * (swipeTime - .25) / .32
    : (1 - swipeTime) / .43;
  const lift = Math.sin(swipeTime * Math.PI);
  const crouch = windupProgress(cat);
  const hurt = cat.hurtUntil > villageTime;
  const fur = hurt ? "#eac39a" : "#bb8957", dark = hurt ? "#c39572" : "#936544", cream = "#e6c795";
  paint.translate(leap * 7 + swing * 3 - 3 * crouch, -leap * 9 + lift * 1.5 + 3 * crouch);
  paint.scale(1, 1 - .22 * crouch);

  // Half-pixel steps are smooth enough for the tail and let its shapes be reused.
  const sway = Math.round(Math.sin(step * .5 + villageTime * 2) * 8) / 2;
  const tail = `M-24 -19 C-36 -14 -45 ${-20 + sway / 2} -48 ${-30 + sway}`;
  smoothLine(paint, ink, 9.4, tail); smoothLine(paint, fur, 5.4, tail);
  smoothLine(paint, "#70482f", 5.4, `M-47.5 ${-27.6 + sway} L-48 ${-30 + sway}`);
  beastLeg(paint, -17 - stride - leap * 7, 0, 16, 6.4, dark);
  beastLeg(paint, 15 + stride + leap * 7, 0, 16, 6.4, dark);
  smoothOutlined(paint, fur, "M-28 -17 C-31 -27 -24 -31.5 -14 -30.5 C-2 -27.5 10 -32 19 -30 C29 -27 26 -14 16 -11 C6 -9 0 -13 -9 -10.5 C-18 -7 -26 -8 -28 -17 Z", 1.9);
  smoothFill(paint, cream, "M-20 -10.5 C-12 -13 -6 -14.5 2 -13.6 C8 -13 13 -13.4 17 -14 C13 -10.6 6 -10.6 1 -11.8 C-6 -12.6 -13 -9.4 -20 -10.5 Z");
  for (const x of [-20, -12, -4, 4, 11]) smoothLine(paint, "#7a4f33", 2, `M${x} -28 q3.6 3 2.4 7`);
  beastLeg(paint, -21 + stride - leap * 6, 0, 17, 7.6, fur);
  const pawX = 13 - stride * (1 - lift) + swing * 11 + leap * 9, pawY = -lift * 9 - leap * 4;
  beastLeg(paint, pawX, pawY, 18, 7.4, fur, swipeTime > .3 && swipeTime < .75);

  paint.translate(leap * 4 + swing * 2, 0);
  smoothOutlined(paint, fur, "M12 -31 C10 -38 15 -40 19 -34 Z", 1.5);
  smoothOutlined(paint, fur, "M22 -34 C23 -41 29 -40 28.6 -32 Z", 1.5);
  smoothFill(paint, "#ca967d", "M13.6 -32.6 C13 -36 15 -37 17 -34 Z");
  smoothOutlined(paint, fur, "M10 -25 C10 -33 17 -36 24 -35 C30 -34 33 -30 35 -27 C39 -26 39.6 -23 38 -20.5 C36 -17 30 -16.4 24 -16.4 C15 -16 10 -18 10 -25 Z", 1.8);
  smoothFill(paint, cream, "M27 -24 C30 -27 37 -26.6 38 -23.4 C38.4 -19 32 -17.4 27 -17.8 C23 -18.4 24 -22 27 -24 Z");
  smoothFill(paint, "#33251d", "M34.6 -26.6 C37 -27.4 39.4 -25.6 38.8 -23.8 C37 -23 34.8 -24 34.6 -26.6 Z");
  smoothLine(paint, "#4a3022", 1.3, "M36.4 -20.8 C34 -19.6 32 -20 30.4 -21");
  drawEye(paint, 26.6, -27, 1.8);
  smoothLine(paint, "#4a3022", 1.7, "M23.6 -31 L29.6 -29");
  paint.restore();
}
const enemyArtSize = { width: 280, height: 186, x: 140, y: 136, density: 2 };
const enemyArtCanvas = document.createElement("canvas");
const enemyOutlineCanvas = document.createElement("canvas");
const brightCanvas = document.createElement("canvas");
for (const surface of [enemyArtCanvas, enemyOutlineCanvas, brightCanvas]) {
  surface.width = enemyArtSize.width * enemyArtSize.density;
  surface.height = enemyArtSize.height * enemyArtSize.density;
}
const enemyArtContext = enemyArtCanvas.getContext("2d");
const enemyOutlineContext = enemyOutlineCanvas.getContext("2d");
const brightContext = brightCanvas.getContext("2d");
const GLOW_COLOR = "255, 250, 235";
// Draw a character brighter than usual. Its layers are tinted one by one. A canvas of its own is slow when a whole army heals
// at once, so only a character with a part that is drawn anew on each frame needs one.
function drawGlowing(paint, brightness, animal, drawBody) {
  const redrawn = paint !== ctx || animal.role === "slinger" || animal === king && flight.height > 0 ||
    (animal.assignment === "archer" || shootsFrom(animal)) && animal.attackUntil > villageTime;
  if (redrawn) { drawBrightened(paint, brightness, drawBody); return; }
  glow = (brightness - 1) * .5;
  drawBody(paint);
  glow = 0;
}
function drawBrightened(paint, brightness, drawBody) {
  const { width, height, x, y, density } = enemyArtSize;
  brightContext.setTransform(1, 0, 0, 1, 0, 0);
  brightContext.clearRect(0, 0, brightCanvas.width, brightCanvas.height);
  brightContext.setTransform(density, 0, 0, density, x * density, y * density);
  drawBody(brightContext);
  // A pale tint. A canvas filter does the same but is slow with many fighters, and Safari has none.
  brightContext.globalCompositeOperation = "source-atop";
  brightContext.fillStyle = `rgba(${GLOW_COLOR}, ${(brightness - 1) * .5})`;
  brightContext.fillRect(-x, -y, width, height);
  brightContext.globalCompositeOperation = "source-over";
  paint.drawImage(brightCanvas, -x, -y, width, height);
}
// Twice the size of a boar, darker, with a mossy back and an old scar.
function drawBeast(paint, beast) {
  const facing = beast.facing || 1, windup = windupProgress(beast);
  paint.save(); paint.scale(BEAST_SCALE, BEAST_SCALE);
  drawBoar(paint, { ...beast, coat: "#7d6456", mane: "#43342f" });
  paint.scale(facing * BOAR_SCALE, BOAR_SCALE);
  for (const [x, y, size] of [[-20, -37, 4.6], [-11, -40, 5.4], [-1, -40.5, 4.8]]) {
    ellipse(paint, x, y, size + 1.1, size * .62 + 1.1, ink);
    ellipse(paint, x, y, size, size * .62, MOSS);
  }
  smoothLine(paint, "#c9a48d", 1.6, "M-20 -25 L-11 -17 M-15 -27 L-8 -20");
  paint.translate(-4 * windup, 5 * windup);
  smoothLine(paint, "#d8b59d", 1.3, "M17 -21 L23 -28");
  paint.restore();
}
const WEASEL_SCALE = 1.2, PORCUPINE_SCALE = 1.45, HAWK_SCALE = 1.35;
const biteOf = enemy => enemy.biteUntil > villageTime ? Math.sin(Math.PI * (enemy.biteUntil - villageTime) / .272) : 0;
function drawWeasel(paint, weasel) {
  paint.save(); paint.scale((weasel.facing || 1) * WEASEL_SCALE, WEASEL_SCALE);
  // It bounds along with an arched back.
  const bound = weasel.step ? Math.round(Math.sin(weasel.step * .8) * 4) / 2 : 0, bite = biteOf(weasel), windup = windupProgress(weasel);
  const hurt = weasel.hurtUntil > villageTime, coat = hurt ? "#eeb48c" : "#a9582f", dark = hurt ? "#c88b66" : "#7f3f22", cream = "#f6e3bd";
  paint.translate(bite * 7 - windup * 4, windup * 1.5);
  const tail = `M-22 -13 C-31 -15 -35 ${-19 + bound} -43 ${-20 - bound}`;
  smoothLine(paint, ink, 9, tail); smoothLine(paint, coat, 5, tail);
  smoothLine(paint, "#3b2a22", 5, `M-38.5 ${-20 - bound * .4} L-43 ${-20 - bound}`);
  beastLeg(paint, -15 - bound * 2, 0, 9, 5, dark); beastLeg(paint, 12 + bound * 2, 0, 9, 5, dark);
  smoothOutlined(paint, coat, `M-24 -11 C-26 -19 -18 ${-22 - bound} -8 ${-21 - bound * 1.5} C2 ${-20 - bound} 8 -24 15 -28 C22 -30 25 -22 21 -14 C17 -5 6 -6 -4 -5.5 C-14 -4 -23 -4 -24 -11 Z`, 1.9);
  smoothFill(paint, cream, "M-12 -6.4 C-4 -8.4 5 -8 11 -12 C15 -16 17 -19 21 -19 C23 -13 18 -7.4 10 -6.6 C2 -6 -6 -6 -12 -6.4 Z");
  beastLeg(paint, -19 + bound * 2, 0, 10, 5.6, coat); beastLeg(paint, 8 - bound * 2, 0, 10, 5.6, coat);
  smoothOutlined(paint, coat, "M12 -33 C9 -38 14 -41 18 -36 Z", 1.5);
  smoothOutlined(paint, coat, "M10 -28 C10 -35 17 -37 23 -35.6 C29 -34 34 -31 36 -28 C37 -24.6 33 -22 27 -21.4 C19 -20 11 -21.6 10 -28 Z", 1.8);
  smoothFill(paint, cream, "M17 -23.4 C21 -27.4 30 -28 35 -27 C35 -23.6 31 -22.4 26 -22 C22 -21.4 18 -21.4 17 -23.4 Z");
  smoothFill(paint, "#33251d", "M32.6 -30 C35 -30.6 37.6 -28.8 36.8 -27 C35 -26.4 32.8 -27.6 32.6 -30 Z");
  drawEye(paint, 25, -29.6, 1.7);
  smoothLine(paint, "#4a2a1b", 1.6, "M21.6 -33 L27.6 -31.6");
  smoothFill(paint, "#fffdf1", "M29.6 -24 l1 2.8 l1.4 -3 Z");
  paint.restore();
}
function drawPorcupine(paint, porcupine) {
  paint.save(); paint.scale((porcupine.facing || 1) * PORCUPINE_SCALE, PORCUPINE_SCALE);
  const stride = Math.sin(porcupine.step || 0) * 2.5, bite = biteOf(porcupine), hurt = porcupine.hurtUntil > villageTime;
  const bristle = porcupine.windup?.kind === "slam" ? windupProgress(porcupine) : 0, thrown = villageTime - (porcupine.slammedAt ?? -9) < .7;
  const coat = hurt ? "#c7a58c" : "#6d5344", dark = hurt ? "#a58570" : "#4d392f", face = hurt ? "#e8c9ab" : "#a78465";
  // The quills stand up as a warning, and are short for a moment after they fly.
  const shake = bristle ? Math.sin(villageTime * 45) * 1.2 * bristle : 0;
  for (const [count, length, back] of [[11, 25, "#d9c7a2"], [10, 19, "#efe2c2"]]) {
    for (let i = 0; i < count; i++) {
      const out = i / (count - 1), lean = -2.95 + out * 2.05 + bristle * (.12 + out * .12), reach = (length + bristle * 8) * (thrown ? .55 : 1) * (.82 + .18 * Math.sin(out * Math.PI));
      const x = -21 + out * 28, y = -17 - Math.sin(out * Math.PI) * 10;
      drawAt(paint, x + shake * (i % 2 ? 1 : -1) * .5, y, Math.round(lean * 40) / 40, 1, () => {
        const long = Math.round(reach + 6);
        smoothOutlined(paint, back, `M-4 -3.4 L${long} 0 L-4 3.4 Z`, 1);
      });
    }
  }
  beastLeg(paint, -13 - stride, 0, 9, 6.4, dark); beastLeg(paint, 13 + stride, 0, 9, 6.4, dark);
  smoothOutlined(paint, coat, "M-27 -13 C-28 -24 -18 -30 -6 -30 C6 -31 17 -27 21 -18 C23 -9 14 -4.6 2 -4.6 C-12 -4 -25 -4 -27 -13 Z", 2);
  for (const [x, y] of [[-19, -18], [-11, -23], [-3, -18], [-13, -13], [3, -24], [-22, -11]]) smoothLine(paint, "#e6d6b2", 2, `M${x} ${y} l-5 -3.4`);
  beastLeg(paint, -19 + stride, 0, 10, 7, coat); beastLeg(paint, 8 - stride, 0, 10, 7, coat);
  paint.translate(bite * 5, bristle * 3);
  smoothOutlined(paint, coat, "M12 -24 C10 -30 16 -32 19 -26 Z", 1.5);
  smoothOutlined(paint, face, "M9 -15 C9 -23 15 -27 22 -25 C28 -23.6 31 -19 35 -16.6 C38 -14 36 -9 31 -8 C25 -6 17 -6 13 -8.4 C10 -10 9 -12 9 -15 Z", 1.8);
  smoothFill(paint, "#33251d", "M31.6 -17.6 C34.6 -18.8 38 -16 37 -13.4 C34.6 -12.4 31.6 -14 31.6 -17.6 Z");
  smoothLine(paint, "#4a3022", 1.4, "M33 -10.6 C30 -9.4 28 -9.8 26 -11");
  drawEye(paint, 24, -18.4, 1.8);
  smoothLine(paint, "#3e291d", 1.8, "M20 -23 L26.6 -21");
  paint.restore();
}
function drawHawk(paint, hawk) {
  paint.save(); paint.scale((hawk.facing || 1) * HAWK_SCALE, HAWK_SCALE);
  const hurt = hawk.hurtUntil > villageTime, back = hurt ? "#d9a98a" : "#7b4f35", wing = hurt ? "#c99a7c" : "#8d5c3c", tip = "#4e3426", cream = "#f3ddb3";
  const diving = Boolean(hawk.dive), hanging = hawk.windup?.kind === "dive";
  // Wings beat slowly while circling and fast while hanging, and fold back for the dive. `beat` runs from 1, up, to -.7, down.
  const beat = diving ? .3 : .2 + .85 * Math.sin(villageTime * (hanging ? 17 : 6.5) + (hawk.site?.x ?? 0));
  if (diving) paint.rotate(.55);
  const spread = (x, y, far) => {
    paint.save(); paint.translate(x, y); if (far) paint.rotate(.42 * Math.sign(beat)); paint.scale(1.3, 1.3 * (Math.abs(beat) < .22 ? .22 * (Math.sign(beat) || 1) : beat));
    for (let i = 0; i < 6; i++) {
      const out = i / 5;
      drawFeather(paint, -5 - out * 11, -6 - out * 15, 3.55 + out * .75, 17 + out * 11, 4.2, far || i > 3 ? tip : wing);
    }
    smoothOutlined(paint, far ? tip : back, "M8 1 C6 -10 -4 -22 -14 -27 C-20 -27 -18 -18 -13 -10 C-10 -4 -8 1 -4 3 C2 5 8 5 8 1 Z", 1.8);
    paint.restore();
  };
  spread(10, -20, true);
  for (const turn of [2.75, 2.95, 3.15]) drawFeather(paint, -14, -15, turn, 20, 4, "#a5623c");
  smoothLine(paint, ink, 2.6, "M-25 -10.4 L-27.6 -18");
  for (const x of [-2, 5]) smoothLine(paint, "#e0a13e", 2.6, `M${x} -9 L${x + (diving ? 9 : 1)} ${diving ? 0 : -4} l3 1.6`);
  smoothOutlined(paint, back, "M-18 -16 C-13 -24 0 -29 10 -27 C18 -25 18 -15 11 -11 C2 -7 -11 -9 -18 -16 Z", 2);
  smoothFill(paint, cream, "M-8 -11 C0 -13 8 -16 14 -22 C17 -17 14 -12.4 9 -11 C3 -9 -3 -9.4 -8 -11 Z");
  for (const [x, y] of [[0, -11.6], [5, -13.4], [10, -15.4]]) smoothLine(paint, "#a5623c", 1.5, `M${x} ${y} l1.4 1.8`);
  spread(3, -21, false);
  smoothOutlined(paint, back, "M7 -28 C7 -35 13 -38 19 -37 C25 -36 27 -31 25 -27 C22 -22 14 -21 10 -23.4 C8 -24.6 7 -26 7 -28 Z", 1.8);
  smoothFill(paint, cream, "M12 -24 C15 -28 21 -28 24.6 -27.4 C22 -23 16 -22.4 12 -24 Z");
  smoothOutlined(paint, "#e8ad45", "M23.4 -32.6 C28 -33 32 -30 30.6 -25 C28.6 -27.4 26 -27.4 23.6 -27 Z", 1.5);
  drawEye(paint, 18.6, -31.4, 1.8);
  smoothLine(paint, "#33211a", 2, "M14.4 -35 L22 -32.6");
  paint.restore();
}
// Prey has round shapes and no outline of teeth or claws, so that it never looks like a threat.
function drawRabbit(paint, rabbit) {
  paint.save(); paint.scale((rabbit.facing || 1) * PREY.rabbit.scale, PREY.rabbit.scale);
  const hop = rabbit.step ? Math.abs(Math.sin(rabbit.step * .5)) : 0, hurt = rabbit.hurtUntil > villageTime;
  const coat = hurt ? "#e9cdb0" : "#b99a78", dark = hurt ? "#cfae90" : "#987a5b", cream = "#fbf1dc";
  paint.translate(0, -hop * 8);
  smoothOutlined(paint, cream, "M-17 -9 C-22 -10 -22 -3 -16 -4 Z", 1.6);
  smoothOutlined(paint, dark, `M6 -19 C${1 - hop * 5} -31 ${4 - hop * 6} -37 ${7 - hop * 5} -36 C11 -34 11 -25 10 -19 Z`, 1.6);
  smoothOutlined(paint, coat, "M-16 -5 C-18 -15 -9 -19 -1 -17 C5 -16 9 -11 9 -5 C8 0 -13 1 -16 -5 Z", 1.8);
  smoothOutlined(paint, coat, `M-14 -1 C-15 -9 -5 -11 -3 -4 L-1 ${hop * 2} L-13 ${hop * 2} Z`, 1.6);
  smoothOutlined(paint, coat, `M10 -20 C${7 - hop * 5} -32 ${11 - hop * 6} -39 ${14 - hop * 5} -37 C18 -35 16 -25 14 -19 Z`, 1.6);
  smoothFill(paint, "#eab9a6", `M12 -22 C${10 - hop * 4} -30 ${12.5 - hop * 5} -35 ${13.5 - hop * 4} -34 C15.5 -32 14.5 -26 13.5 -22 Z`);
  smoothOutlined(paint, coat, "M4 -14 C4 -21 12 -23 17 -20 C22 -17 21 -10 15 -9 C9 -8 4 -9 4 -14 Z", 1.8);
  smoothFill(paint, cream, "M13 -12.5 C15 -15 20 -15 19.6 -12.5 C18 -10 14 -10 13 -12.5 Z");
  smoothFill(paint, "#c9776a", "M19 -16 l2.2 .4 l-1.3 1.7 Z");
  drawEye(paint, 13.5, -16.2, 1.5);
  smoothLine(paint, ink, 4.6, "M6 -3 L8 0"); smoothLine(paint, coat, 2.4, "M6 -3 L8 0");
  paint.restore();
}
function drawTurkey(paint, turkey) {
  paint.save(); paint.scale((turkey.facing || 1) * PREY.turkey.scale, PREY.turkey.scale);
  const stride = Math.sin(turkey.step || 0) * 3, hurt = turkey.hurtUntil > villageTime;
  const coat = hurt ? "#b98d6a" : "#6f4a33", wing = hurt ? "#cfa884" : "#8d6243";
  // A fan of tail feathers behind a round body.
  for (let i = 0; i < 7; i++) drawAt(paint, -9, -17, -2.35 + i * .3, 1, () => {
    smoothOutlined(paint, i % 2 ? "#a86b3f" : "#8a5533", "M0 -4 C10 -6 19 -6.5 21 0 C19 6.5 10 6 0 4 Z", 1.5);
    smoothFill(paint, "#f0d9a8", "M17.5 -3.6 C20 -3 20 3 17.5 3.6 Z");
  });
  for (const x of [-3 + stride, 4 - stride]) { smoothLine(paint, ink, 4, `M${x} -7 L${x} 0 L${x + 4} 0`); smoothLine(paint, "#e0944a", 1.9, `M${x} -7 L${x} 0 L${x + 4} 0`); }
  smoothOutlined(paint, coat, "M-15 -16 C-15 -26 -4 -27 4 -24 C12 -21 13 -11 6 -7 C-2 -4 -14 -6 -15 -16 Z", 1.9);
  smoothOutlined(paint, wing, "M-11 -17 C-6 -21 3 -20 4 -14 C1 -9 -8 -9 -11 -17 Z", 1.5);
  smoothOutlined(paint, "#c98f84", "M6 -20 C8 -25 8 -30 10 -33 C13 -37 19 -35 18.5 -30 C18 -27 15 -26 14 -23 C13 -19 9 -16 6 -20 Z", 1.6);
  smoothOutlined(paint, "#ecb14f", "M18 -32.5 L24.5 -30 L18 -28.5 Z", 1.3);
  smoothOutlined(paint, "#cf4b3c", "M17 -28.5 C20.5 -28 20 -21 17.5 -21 C15.5 -21.5 15.5 -26 17 -28.5 Z", 1.2);
  drawEye(paint, 14.5, -31.5, 1.4);
  paint.restore();
}
const enemyArt = { rabbit: drawRabbit, turkey: drawTurkey, beast: drawBeast, weasel: drawWeasel, porcupine: drawPorcupine, hawk: drawHawk, boar: drawBoar, wildcat: drawWildcatBody, bear: drawBearBody, rat: drawSettler, raccoon: drawSettler, badger: drawSettler };
// Settlers share the villagers' build. Their gear follows their own level, not the player's upgrades.
function drawSettler(paint, enemy) {
  if (enemy.hurtUntil > villageTime) {
    drawGlowing(paint, 1.45, enemy, surface => drawSettler(surface, { ...enemy, hurtUntil: 0 }));
    return;
  }
  paint.save();
  if (enemy.role === "chieftain") paint.scale(CHIEFTAIN_SCALE, CHIEFTAIN_SCALE);
  // Rats scurry with quick little bobs, and badgers sway from foot to foot.
  if (enemy.kind === "rat") paint.translate(0, -Math.abs(Math.sin(enemy.step * 1.5)) * 1.6);
  if (enemy.kind === "badger") paint.rotate(Math.sin(enemy.step * .7) * .05);
  paint.scale(...SETTLER_BUILD[enemy.kind]);
  const gear = { tool: enemy.level - 1 };
  drawAnimal(paint, { ...enemy, assignment: shootsFrom(enemy) ? "archer" : "swordsman", gear: { weapon: gear, armor: gear } });
  paint.restore();
}
function drawEnemy(paint, enemy) {
  const facing = enemy.facing || 1;
  if (enemy.kind === "wildcat") {
    const leap = Math.sin(clamp((enemy.pounceUntil - villageTime) / WILDCAT_POUNCE_SECONDS, 0, 1) * Math.PI);
    ellipse(paint, 0, 3, (28 - leap * 4) * WILDCAT_SCALE, 10, "#34432855");
  } else if (enemy.kind === "bear") ellipse(paint, -2 * facing, 3, 74, 15.5, "#34432866");
  else if (enemy.kind === "beast") ellipse(paint, -4 * facing, 4, 80, 20, "#34432866");
  else if (isSettler(enemy)) {
    const { x, y } = warriorMotion(enemy);
    ellipse(paint, x, y, 18 * SETTLER_BUILD[enemy.kind][0], 6, "#4f773d80");
  }
  else if (enemy.kind === "hawk") {
    ellipse(paint, 0, enemy.lift + 2, 22 - enemy.lift * .08, 7.5, "#34432855");
  } else if (enemy.kind === "weasel") ellipse(paint, -2 * facing, 1, 30, 7, "#34432866");
  else if (enemy.kind === "porcupine") ellipse(paint, 0, 3, 40, 10, "#34432866");
  else if (enemy.kind in PREY) ellipse(paint, 0, 1, enemy.radius * 2.1, 6, "#34432855");
  else ellipse(paint, -3 * facing, 3, 41, 11, "#34432866");
  const drawBody = enemyArt[enemy.kind];
  if (combat.order !== "fight" || combat.fightTarget !== enemy) { drawBody(paint, enemy); return; }

  const { width, height, x, y, density } = enemyArtSize;
  enemyArtContext.setTransform(1, 0, 0, 1, 0, 0);
  enemyArtContext.clearRect(0, 0, enemyArtCanvas.width, enemyArtCanvas.height);
  enemyArtContext.setTransform(density, 0, 0, density, x * density, y * density);
  drawBody(enemyArtContext, enemy);

  enemyOutlineContext.setTransform(1, 0, 0, 1, 0, 0);
  enemyOutlineContext.clearRect(0, 0, enemyOutlineCanvas.width, enemyOutlineCanvas.height);
  enemyOutlineContext.globalCompositeOperation = "source-over";
  enemyOutlineContext.drawImage(enemyArtCanvas, 0, 0);
  enemyOutlineContext.globalCompositeOperation = "source-in";
  enemyOutlineContext.fillStyle = "#fffdf5";
  enemyOutlineContext.fillRect(0, 0, enemyOutlineCanvas.width, enemyOutlineCanvas.height);
  enemyOutlineContext.globalCompositeOperation = "source-over";
  const radius = 3.5;
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4;
    paint.drawImage(enemyOutlineCanvas, -x + Math.cos(angle) * radius, -y + Math.sin(angle) * radius, width, height);
  }
  paint.drawImage(enemyArtCanvas, -x, -y, width, height);
}
// Knocks, lunges and hops only change where a character is drawn. Reach and paths use its real position.
function knockBack(unit, from, distance) {
  const dx = unit.x - from.x, dy = unit.y - from.y, d = Math.hypot(dx, dy) || 1;
  unit.knock = { x: dx / d * distance, y: dy / d * distance, at: villageTime };
}
function knockOffset({ knock }) {
  const progress = knock ? (villageTime - knock.at) / KNOCK_SECONDS : 1;
  const push = progress < 1 ? Math.sin(Math.PI * progress ** .7) : 0;
  return { x: push ? knock.x * push : 0, y: push ? knock.y * push : 0 };
}
// A slight bounce when running into a fight and none in place, so that a battle of sixty stays calm and readable on a phone.
function updateHop(fox, engaged, dt, hops = true) {
  const height = hops && engaged && fox.step ? 1.2 : 0;
  fox.hopHeight = (fox.hopHeight || 0) + (height - (fox.hopHeight || 0)) * Math.min(1, dt * 16);
  if (!height && fox.hopHeight < .1) { fox.hopHeight = fox.hopPhase = 0; return; }
  fox.hopPhase = (fox.hopPhase || 0) + dt * 14;
  needsDraw = true;
}
// The practice fights give each fighter a `pose` instead of one short lunge for all: `pull` draws the arm back and `hit` drives it
// forward, both from 0 to 1. `ready` and `turn` swing a blade from behind the shoulder (-1) through the target (0) and past it.
// `tilt` points the weapon up or down the screen, at whoever is struck.
function warriorMotion(fox) {
  if (fox.pose) {
    const motion = knockOffset(fox), { pull, hit, lunge = 6 } = fox.pose, along = hit * lunge - pull * 3;
    return { x: motion.x + fox.aim.x * along, y: motion.y + fox.aim.y * along, lift: 0, squash: 0 };
  }
  const motion = knockOffset(fox), hop = Math.abs(Math.sin(fox.hopPhase || 0)), height = fox.hopHeight || 0;
  motion.lift = height * hop;
  motion.squash = .012 * height * (1 - 2 * hop); // wide on landing, tall in the air
  const swing = 1 - (fox.attackUntil - villageTime) / SWING_SECONDS;
  if (fox.aim && swing >= 0 && swing < 1) {
    const reach = Math.sin(Math.PI * swing ** .7), archer = fox.assignment === "archer";
    const lunge = archer ? -3 : isSettler(fox) ? 4 : 6; // settlers stay steadier than the player's warriors
    motion.x += fox.aim.x * reach * lunge;
    motion.y += fox.aim.y * reach * lunge;
    if (!archer && !isSettler(fox)) motion.lift += reach;
  }
  return motion;
}

// Rows of up to eight in the order swordsmen, spearmen, archers. Riders keep to both ends of them, where there is room for their boars.
const ROW_SIDE = 36, ROW_BACK = 36, ROW_MOST = 8;
function rowSpot(fox, fighters, leader) {
  const kinds = Map.groupBy(fighters, ({ assignment }) => assignment), group = kinds.get(fox.assignment), i = group.indexOf(fox);
  const width = Math.max(4, Math.min(ROW_MOST, Math.ceil(Math.sqrt(fighters.length * 1.5)))), rows = job => Math.ceil((kinds.get(job)?.length ?? 0) / width);
  let back, side;
  if (fox.assignment === "cavalry") {
    const longest = Math.min(width, Math.max(1, ...["swordsman", "spearman", "archer"].map(job => kinds.get(job)?.length ?? 0)));
    back = 60 + Math.floor(i / 2) * 46; side = (i % 2 ? 1 : -1) * ((longest - 1) / 2 * ROW_SIDE + 52);
  } else {
    const row = Math.floor(i / width), inRow = Math.min(width, group.length - row * width);
    const ahead = fox.assignment === "swordsman" ? 0 : rows("swordsman") + (fox.assignment === "archer" ? rows("spearman") : 0);
    back = 52 + (row + ahead) * ROW_BACK; side = (i % width - (inRow - 1) / 2) * ROW_SIDE;
  }
  return { x: leader.x - kingHeading.x * back - kingHeading.y * side, y: leader.y - kingHeading.y * back + kingHeading.x * side };
}
function formationSpot(fox, fighters) {
  const leader = squadLeader();
  const group=fighters.filter(f=>f.assignment===fox.assignment);
  const width=Math.max(3,Math.min(8,Math.ceil(Math.sqrt(fighters.length*1.5))));
  const i=group.indexOf(fox), row=Math.floor(i/width);
  const inRow=Math.min(width,group.length-row*width), col=i%width-(inRow-1)/2;
  // Swordsmen walk in front, then spearmen, then archers a little farther back.
  const ahead=WARRIOR_JOBS.slice(0,WARRIOR_JOBS.indexOf(fox.assignment))
    .reduce((rows,job)=>rows+Math.ceil(fighters.filter(f=>f.assignment===job).length/width),0);
  const back=50+(row+ahead)*32+(ahead && fox.assignment==="archer" ? ARCHER_FORMATION_GAP : 0), side=col*32;
  const spot = NEW_FIGHTS ? rowSpot(fox, fighters, leader) : {x:leader.x-kingHeading.x*back-kingHeading.y*side,
                y:leader.y-kingHeading.y*back+kingHeading.x*side};
  // With his back to a river, places in the water or on the far bank are pulled in to his side. Near a bridge the squad
  // may be spread over both banks.
  const crossing = allBridges.some(({ left, right, top, bottom }) => leader.x > left - 150 && leader.x < right + 150 &&
    leader.y > top - 150 && leader.y < bottom + 150);
  const land = landNumber(leader.x, leader.y);
  for (let share = 1; share > .1; share -= .2) {
    const x = leader.x + (spot.x - leader.x) * share, y = leader.y + (spot.y - leader.y) * share;
    if (!inWater(x, y) && (crossing || landNumber(x, y) === land)) return { x, y };
  }
  return { x: leader.x, y: leader.y };
}

// Swordsmen stand along the clearing's edge, and spearmen and archers inside it. All of it heals and stays free of buildings.
function guardSpot(fox, fighters, fire) {
  const group = fighters.filter(unit => unit.assignment === fox.assignment), archer = fox.assignment === "archer";
  const angle = Math.PI * 2 * (group.indexOf(fox) + (fox.assignment === "swordsman" ? 0 : .5)) / group.length + Math.PI / 2;
  const reach = archer ? .55 : fox.assignment === "spearman" ? .72 : .9;
  return { x: fire.x + Math.cos(angle) * fire.rx * reach, y: fire.y + Math.sin(angle) * fire.ry * reach };
}

// Following the King, the whole squad fights as soon as one of its warriors does, and stops once he is FIGHT_DISENGAGE_RANGE
// away, or WARY_DISENGAGE_RANGE when the enemy would probably win. `combat.skirmish` is one of the enemies in that fight, and the rest of its band belongs to it.
// Once a camp's fight is on, whoever comes for the squad belongs to it up to CAMP_LEASH from the King, or warriors would keep breaking off
// and running back to him in a camp wider than FIGHT_DISENGAGE_RANGE. When he walks away for LEAVE_AFTER seconds, they come along as before.
const CAMP_LEASH = 900, LEAVE_AFTER = 1.5;
const inCampFight = enemy => NEW_FIGHTS && Boolean(combat.skirmish && enemy.target && !enemy.perched && enemy.site.settlement) &&
  enemy.site.settlement === combat.skirmish.site.settlement && !(villageTime - combat.leavingAt > LEAVE_AFTER);
const huntRange = enemy => inCampFight(enemy) ? CAMP_LEASH : isDangerous(enemy) ? WARY_DISENGAGE_RANGE : FIGHT_DISENGAGE_RANGE;
const isHunted = (enemy, leader) => enemy.hp > 0 &&
  Math.hypot(enemy.x - leader.x, enemy.y - leader.y) < huntRange(enemy) &&
  Math.hypot(enemy.x - guardedSpot(enemy).x, enemy.y - guardedSpot(enemy).y) < chaseRange(enemy);
// Walls hide a camp's fighters until the King has a clear line to them, as through a gate.
const inSight = (enemy, leader) => depthInView(enemy) > 0 && (!enemy.site.settlement?.wall || clearSegment([leader.x, leader.y], [enemy.x, enemy.y], 4));
function drawsIn(fox, enemy, leader) {
  const toLeader = Math.hypot(enemy.x - leader.x, enemy.y - leader.y), toFox = Math.hypot(enemy.x - fox.x, enemy.y - fox.y);
  if (scout.held && enemy.site.settlement === scout.held) return false;
  if (toFox >= AUTO_FIGHT_WARRIOR_RANGE || !isHunted(enemy, leader) || toFox > CAUGHT_RANGE && turnsBack(enemy)) return false;
  if (toFox < (isSettler(enemy) && !enemy.target ? WARY_SETTLER_RANGE : WARY_WARRIOR_RANGE) && (toLeader < WARY_KING_RANGE || enemy.target === fox)) return true;
  return TOUCH && toLeader < AUTO_FIGHT_KING_RANGE && inSight(enemy, leader) && !isDangerous(enemy);
}
// When the King turns away from enemies with a Danger sign, his squad leaves with him, even if the first blows have fallen.
const CAUGHT_RANGE = 60, TURN_BACK_SECONDS = 3;
const turnsBack = enemy => danger.leaving.has(bandOf(enemy) ?? enemy) && isDangerous(enemy);
// Since when the King has been walking away from his fighting squad. Infinity while he isn't.
function noteLeaving(squad, leader) {
  const walks = villageTime - (king.steppedAt ?? -Infinity) < .1, sum = pick => squad.reduce((total, fox) => total + pick(fox), 0);
  const leaves = walks && combat.skirmish && sum(fox => (fox.x - leader.x) * kingHeading.x + (fox.y - leader.y) * kingHeading.y) < 0;
  combat.leavingAt = leaves ? Math.min(combat.leavingAt, villageTime) : Infinity;
}
function updateSkirmish(squad, enemies, leader) {
  noteLeaving(squad, leader);
  if (combat.skirmish && combat.skirmish.site.settlement === scout.held) combat.skirmish = null;
  if (combat.order !== "follow" || inClearing(leader) || march) { combat.skirmish = null; return; }
  if (!combat.skirmish) combat.skirmishAt = villageTime;
  else if (villageTime - combat.skirmishAt < TURN_BACK_SECONDS && turnsBack(combat.skirmish)) combat.skirmish = null;
  if (combat.skirmish) combat.skirmish = groupOf(combat.skirmish).find(enemy => enemies.includes(enemy) && isHunted(enemy, leader)) ?? null;
  combat.skirmish ??= enemies.find(enemy => squad.some(fox => !outOfReach(enemy, fox) && drawsIn(fox, enemy, leader))) ?? null;
}

// In a raid, each warrior stays with one opponent until it falls, and then takes the nearest that isn't crowded. The enemy
// the player chose comes first. A whole squad running from one enemy to the next would be a scramble.
function opponentFor(fox, enemy, fighters, ordered = enemy, allows = () => true) {
  if (!bandOf(enemy)) return enemy;
  const archer = fox.assignment === "archer", away = enemy => Math.hypot(enemy.x - fox.x, enemy.y - fox.y);
  const current = fox.opponent;
  if (current?.hp > 0 && !current.inside && bandOf(current) === bandOf(enemy) && allows(current) &&
      combat.enemies.includes(current) && away(current) < (archer ? ARCHER_RANGE : 90)) return current;
  const cost = enemy => {
    const crowd = fighters.filter(unit => unit !== fox && unit.opponent === enemy && unit.assignment === fox.assignment).length;
    return away(enemy) + crowd * (archer ? 15 : 45) - (enemy === ordered ? 150 : 0) + (archer && stopsArrows(enemy, fox) ? 250 : 0) - (fox.assignment === "spearman" && isBig(enemy) ? 60 : 0) + (enemy !== ordered && isGuarded(enemy) ? 250 : 0);
  };
  let best = !ordered || outOfReach(ordered, fox) ? null : ordered, least = Infinity;
  for (const other of groupOf(enemy)) {
    const price = other.hp > 0 && !outOfReach(other, fox) && allows(other) ? cost(other) : Infinity;
    if (price < least) { best = other; least = price; }
  }
  return fox.opponent = best;
}

// A tap on Dodge sends every warrior in the red circle straight out of it. They return to the fight once the slam has landed.
const slammingChieftain = () => activeEnemies().find(enemy => enemy.hp > 0 && enemy.windup?.kind === "slam" &&
  Math.hypot(enemy.x - king.x, enemy.y - king.y) < FIGHT_COMMAND_RANGE + 280);
function dodgeSlam() {
  const chieftain = slammingChieftain();
  const windup = chieftain?.windup;
  if (!windup || windup.dodged || villageTime >= windup.ends) return;
  const reach = windup.slam.radius, until = windup.ends + .1;
  windup.dodged = true;
  for (const fox of workers.filter(isWarrior)) {
    const distance = Math.hypot(fox.x - chieftain.x, fox.y - chieftain.y);
    if (distance > reach + 12) continue;
    fox.heldUntil = 0; // a leap out of the circle breaks the ropes
    const bearing = distance ? Math.atan2(fox.y - chieftain.y, fox.x - chieftain.x) : Math.random() * Math.PI * 2;
    // Turn aside if a wall or tent is in the way.
    for (let i = 0; i < 16; i++) {
      const angle = bearing + (i + 1 >> 1) * (i % 2 ? 1 : -1) * .2;
      const spot = { x: chieftain.x + Math.cos(angle) * (reach + 24), y: chieftain.y + Math.sin(angle) * (reach + 24) };
      if (!clearSegment([fox.x, fox.y], [spot.x, spot.y], fox.radius)) continue;
      fox.dodging = { ...spot, until };
      fox.combatPath = null;
      break;
    }
  }
  refreshFightAction();
  needsDraw = true;
}
function dodge(fox, dt) {
  if (!fox.dodging) return false;
  if (villageTime >= fox.dodging.until) { fox.dodging = fox.combatPath = null; return false; }
  const dx = fox.dodging.x - fox.x, dy = fox.dodging.y - fox.y, distance = Math.hypot(dx, dy);
  const step = Math.min(distance, WARRIOR_SPEED * dt);
  if (step > .5) walk(fox, dx * step / distance, dy * step / distance);
  else fox.step = 0;
  updateHop(fox, false, dt);
  needsDraw = true;
  return true;
}

function meleePosition(fox, enemy, fighters, radius) {
  if (fox.positionTarget !== enemy) {
    const bearing = Math.atan2(fox.y - enemy.y, fox.x - enemy.x);
    const slots = Array.from({length: 10}, (_, index) => index * Math.PI / 5);
    const taken = fighters.filter(unit => unit !== fox && unit.positionTarget === enemy && unit.assignment === fox.assignment); // spearmen have a ring of their own, farther out
    const angle = slots
      .filter(slot => !taken.some(unit => Math.cos(unit.meleeAngle - slot) > Math.cos(.3)))
      .sort((a, b) => Math.cos(b - bearing) - Math.cos(a - bearing))[0];
    fox.meleeAngle = angle ?? bearing;
    fox.steppedAside = 0;
    fox.positionTarget = enemy;
  }
  return {x: enemy.x + Math.cos(fox.meleeAngle) * radius, y: enemy.y + Math.sin(fox.meleeAngle) * radius};
}

// After a swing, a swordsman or spearman takes a short step to one side, and steps back after the next.
function shiftFeet(fox, enemy, fighters, radius) {
  const turn = fox.steppedAside ? -fox.steppedAside : Math.random() < .5 ? -SIDE_STEP : SIDE_STEP;
  const angle = fox.meleeAngle + turn;
  if (fighters.some(unit => unit !== fox && unit.assignment === fox.assignment && unit.positionTarget === enemy &&
        Math.cos(unit.meleeAngle - angle) > Math.cos(.45)) ||
      !canStand(enemy.x + Math.cos(angle) * radius, enemy.y + Math.sin(angle) * radius, fox.radius)) return;
  fox.meleeAngle = angle;
  fox.steppedAside = fox.steppedAside ? 0 : turn;
}
// Archers arrive in a fan behind the swordsmen fighting the same enemy, or behind the King if there are none. After
// that each keeps its place, and moves by the shortest way only when hit, or when the enemy is out of range or hidden.
function archerPosition(fox, enemy, fighters) {
  // Looking for a clear shot is slow, so an archer who isn't being driven back looks a few times a second.
  if (fox.positionTarget === enemy && fox.archerSpot && villageTime < fox.lookAt && !(fox.backUntil > villageTime)) return fox.archerSpot;
  fox.lookAt = villageTime + .2 + Math.random() * .1;
  const away = spot => Math.hypot(spot.x - enemy.x, spot.y - enemy.y);
  const nearest = fox.backUntil > villageTime ? ARCHER_NEAREST : 0; // only a hit makes an archer step back
  const canShootFrom = spot => away(spot) > nearest && away(spot) < ARCHER_RANGE - 8 &&
    clearShot(spot, enemy);
  if (fox.positionTarget !== enemy) fox.archerSpot = canShootFrom(fox) ? { x: fox.x, y: fox.y } : null;
  if (fox.archerSpot && (canShootFrom(fox.archerSpot) || villageTime < fox.archerSpot.until)) return fox.archerSpot;
  const around = (angle, distance) => ({ x: enemy.x + Math.cos(angle) * distance, y: enemy.y + Math.sin(angle) * distance });
  const archers = fighters.filter(unit => unit.assignment === "archer"), index = archers.indexOf(fox);
  const row = Math.floor(index / 5), inRow = Math.min(5, archers.length - row * 5);
  const distance = ARCHER_DISTANCE + Math.min(row, 1) * 28;
  let angle = Math.atan2(fox.y - enemy.y, fox.x - enemy.x);
  if (away(fox) > ARCHER_RANGE) {
    const swords = fighters.filter(unit => unit.assignment !== "archer" && unit.positionTarget === enemy);
    const front = swords.length ? { x: swords.reduce((sum, unit) => sum + unit.x, 0) / swords.length,
      y: swords.reduce((sum, unit) => sum + unit.y, 0) / swords.length } : combat.order === "defend" ? guardedFire : squadLeader();
    if (away(front) > 12) angle = Math.atan2(front.y - enemy.y, front.x - enemy.x);
    angle += (index % 5 - (inRow - 1) / 2) * .28;
  }
  let best = around(angle, distance);
  if (!canShootFrom(best) || !canStand(best.x, best.y, fox.radius)) {
    // Trees and tents stop arrows, so take the nearest spot with a clear shot.
    const spots = [];
    for (const reach of [distance, 150, 110]) for (let turn = -8; turn <= 8; turn++) spots.push(around(angle + turn * .15, reach));
    const walk = spot => Math.hypot(spot.x - fox.x, spot.y - fox.y);
    best = spots.sort((a, b) => walk(a) - walk(b)).find(spot => canStand(spot.x, spot.y, fox.radius) && canShootFrom(spot)) || best;
  }
  // Settle for a moment before choosing again, so archers don't answer every move the enemy makes.
  return fox.archerSpot = { ...best, until: villageTime + ARCHER_SETTLE_SECONDS };
}

// The rest of a pack waits at least this long, so its attacks can be dodged one at a time.
function takeTurns(enemy, name, gap) {
  if (!enemy.site.pack) return;
  for (const other of groupOf(enemy)) if (other !== enemy) other[name] = Math.max(other[name] ?? 0, villageTime + gap);
}
// Whoever shoots at the squad picks a target for each shot: a little less often the nearest archer than the
// nearest swordsman or spearman. Swordsmen still draw most fighters with a blade, so they fall more often, but not almost alone.
const SHOTS_AT_ARCHERS = .45;
function shooterPrey(enemy, targets) {
  const away = unit => Math.hypot(unit.x - enemy.x, unit.y - enemy.y), reach = shootsFrom(enemy);
  const inRange = targets.filter(unit => unit !== king && away(unit) < reach).sort((a, b) => away(a) - away(b));
  const atArcher = Math.random() < SHOTS_AT_ARCHERS;
  return inRange.find(unit => (unit.assignment === "archer") === atArcher && clearShot(enemy, unit)) ?? inRange.find(unit => clearShot(enemy, unit)) ?? null;
}
// In a camp's fight, some of those with blades dash past the swordsmen to get at the archers.
const FLANKERS = .3, FLANKER_SPEED = 200;
const isFlanker = enemy => isSettler(enemy) && !enemy.role && (enemy.flanks ??= Math.random() < FLANKERS);
const isDashing = enemy => enemy.target?.assignment === "archer" && isFlanker(enemy);
// Weasels split up over the archers, then the swordsmen. The King comes last, as for every enemy.
function weaselPrey(weasel, targets) {
  const order = unit => unit === king ? 2 : unit.assignment === "archer" ? 0 : 1;
  const cost = unit => Math.hypot(unit.x - weasel.x, unit.y - weasel.y) +
    110 * groupOf(weasel).filter(other => other !== weasel && other.prey === unit).length;
  return targets.map(unit => ({ unit, order: order(unit), cost: cost(unit) })).sort((a, b) => a.order - b.order || a.cost - b.cost)[0]?.unit ?? null;
}
// A hawk circles high up. It hangs still for a moment, then dives at where its target stood.
function updateHawk(hawk, target, targets, fighters, dt) {
  const stats = ENEMY_KINDS.hawk;
  const glide = (x, y, speed) => {
    const dx = x - hawk.x, dy = y - hawk.y, distance = Math.hypot(dx, dy), step = Math.min(distance, speed * dt);
    if (distance > .5) { hawk.x += dx / distance * step; hawk.y += dy / distance * step; }
    if (Math.abs(dx) > 4) hawk.facing = Math.sign(dx);
    return distance - step;
  };
  if (Math.hypot(hawk.x - king.x, hawk.y - king.y) < 1500) needsDraw = true;
  if (hawk.dive) {
    const { x, y, from } = hawk.dive, whole = Math.hypot(x - from.x, y - from.y) || 1;
    const left = glide(x, y, HAWK_DIVE_SPEED);
    hawk.lift = 10 + (HAWK_LIFT - 10) * (left / whole) ** .8;
    if (left > 3) return;
    hawk.dive = null;
    hawk.biteUntil = villageTime + .272;
    hawk.attackAt = villageTime + stats.interval;
    const struck = targets.filter(unit => Math.hypot(unit.x - x, unit.y - y) < HAWK_STRIKE)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (struck) applyEnemyStrike(hawk, struck, fighters);
    return;
  }
  if (hawk.windup) {
    if (villageTime < hawk.windup.ends) return;
    hawk.dive = { ...hawk.windup.mark, from: { x: hawk.x, y: hawk.y } };
    hawk.windup = null;
    return;
  }
  hawk.lift += (HAWK_LIFT - hawk.lift) * Math.min(1, dt * 2.5);
  const center = target ?? hawk.home, wide = target ? 125 : 95;
  hawk.turn += dt * (target ? 1.1 : .8);
  glide(center.x + Math.cos(hawk.turn) * wide, center.y + Math.sin(hawk.turn) * wide * .6, target ? stats.chaseSpeed : stats.roamSpeed);
  if (!target) {
    if (hawk.hp < hawk.maxHp) hawk.hp = Math.min(hawk.maxHp, hawk.hp + stats.restPerSecond * dt);
  } else if (villageTime >= hawk.attackAt && hawk.lift > HAWK_LIFT * .8 && Math.hypot(target.x - hawk.x, target.y - hawk.y) < 170) {
    beginEnemyWindup(hawk, target, "dive", stats.windup);
    hawk.windup.mark = { x: target.x, y: target.y };
    takeTurns(hawk, "attackAt", .5);
  }
}

function updateCombat(dt) {
  if (!notice.hidden && inFight()) notice.classList.add("in-fight");
  combat.searches = 1;
  updateSettlements();
  updateEnemySpawns();
  updateStrays();
  updateWarbands(dt);
  refillCrates();
  updateRaids();
  refreshSiegeCard();
  updateTowers();
  updateMilitia(dt);
  const enemies = [...activeEnemies()], leader = squadLeader();
  const fighters = workers.filter(fox => isWarrior(fox) && !isAboard(fox));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  for (const fox of fighters) if (fox.rests && !isHurt(fox)) fox.rests = false;
  const squad = fighters.filter(fox => !fox.guard && !fox.rests), guards = fighters.filter(fox => fox.guard), resters = fighters.filter(fox => fox.rests);
  // A settlement is wide, so an attack on one lasts while the King stays near any part of it.
  const besieged = combat.fightTarget?.site.settlement;
  const nearFight = besieged && dist(leader, besieged) < besieged.radius + FIGHT_DISENGAGE_RANGE;
  if (combat.order === "fight" && (!squad.length || !enemies.includes(combat.fightTarget) ||
      combat.fightTarget.hp <= 0 || (!nearFight && dist(leader, combat.fightTarget) > FIGHT_DISENGAGE_RANGE))) {
    setSquadOrder("follow");
  }
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i]; a.life -= dt;
    const boar = a.target;
    const flies = isSettler(a.from) ? fighters.includes(boar) || (boar === king && !flight.airborne && !boat.aboard) : enemies.includes(boar);
    if (!flies || boar.hp <= 0 || a.life <= 0) { arrows.splice(i,1); continue; }
    const dx = boar.x-a.x, dy = boar.y-liftOf(boar)-a.y, d = Math.hypot(dx,dy), step = (a.stone ? STONE_SPEED : ARROW_SPEED)*dt;
    if (d <= step + 8) {
      arrows.splice(i,1);
      if (isSettler(a.from)) applyEnemyStrike(a.from, boar, fighters);
      else {
        if (perks.has("piercing") && a.from.assignment === "archer") pierce(a, boar);
        hitEnemy(boar,a.attack,a.from,a.share);
      }
    }
    else { a.x += dx/d*step; a.y += dy/d*step; }
    needsDraw = true;
  }
  updateSnares(fighters);
  const defending = combat.order === "defend";
  const intrudersAt = fire => enemies.filter(e => e.hp > 0 && (dist(e, fire) < GUARD_RANGE || fire === clearing && e.site.raid && atBuildings(e)));
  const intruders = defending ? intrudersAt(guardedFire) : [], homeIntruders = guards.length ? intrudersAt(clearing) : [];
  // A squad resting around a campfire fights off raiders and whoever has followed it there.
  const resting = inClearing(leader) && combat.order !== "fight" && !defending;
  const restIntruders = resting ? intrudersAt(nearestFire(leader)).filter(e => e.target || e.site.raid) : [];
  const nearestFoe = (foes, fox) => foes.filter(e => !outOfReach(e, fox)).sort((a, b) => dist(a, fox) - dist(b, fox))[0];
  // A slam throws its targets back, stopping at walls and trees.
  for (const unit of [king, ...fighters]) {
    if (!unit.push) continue;
    if (villageTime >= unit.push.until || flight.airborne && unit === king) { unit.push = null; continue; }
    moveAnimal(unit, unit.push.x * dt, unit.push.y * dt);
    unit.combatPath = null;
    needsDraw = true;
  }
  updateSkirmish(squad, enemies, leader);
  if (scout.camp || march) for (const fox of squad) fox.smash = null; // they wait
  else chooseSmashes(squad);
  // Someone attacked by another group deals with that first. The others join the fight that is on.
  const joinsAgainst = fox => {
    const { skirmish } = combat, allows = enemy => isHunted(enemy, leader);
    if (!skirmish) return null;
    const own = enemies.filter(e => !outOfReach(e, fox) && drawsIn(fox, e, leader)).sort((a, b) => dist(a, fox) - dist(b, fox))[0];
    if (own && !groupOf(skirmish).includes(own)) return own;
    return outOfReach(skirmish, fox) && !bandOf(skirmish) ? null : opponentFor(fox, skirmish, fighters, null, allows);
  };
  const play = NEW_FIGHTS ? foesInPlay(enemies, leader, squad, restIntruders) : null, clashing = [], bands = new Map();
  if (NEW_FIGHTS) for (const fox of fighters) readyFighter(fox);
  for (const fox of fighters) {
    if (fox.push) continue;
    const onGuard = defending || fox.guard || fox.rests;
    const restFoe = onGuard ? null : nearestFoe(restIntruders, fox);
    if (restFoe) fox.smash = null; // raiders come first
    if (fox.smash && !dodge(fox, dt)) { smashOn(fox, dt); continue; }
    if (resting && !onGuard && !restFoe) {
      const i = squad.indexOf(fox), count = Math.max(1, squad.length);
      const angle = Math.PI * 2 * i / count + Math.PI / 2;
      const fire = nearestFire(leader), spot = {x: fire.x + Math.cos(angle)*72, y: fire.y + Math.sin(angle)*43};
      combatMove(fox, spot, dt, WALK_SPEED * 1.4, 6);
      updateHop(fox, false, dt, false);
      continue;
    }
    if (dodge(fox, dt)) continue;
    if (NEW_FIGHTS && play.some(enemy => !outOfReach(enemy, fox))) { clashing.push(fox); updateHop(fox, false, dt, false); continue; }
    const ordered = combat.order === "fight" && !fox.guard && enemies.includes(combat.fightTarget) ? combat.fightTarget : null;
    const boar = NEW_FIGHTS ? null : ordered ? opponentFor(fox, ordered, fighters) : onGuard ? nearestFoe(fox.guard ? homeIntruders : intruders, fox) : restFoe ?? joinsAgainst(fox);
    const engage = !NEW_FIGHTS && boar && boar.hp > 0;
    if (engage) {
      const archer = fox.assignment === "archer", range = archer ? ARCHER_RANGE : boar.radius+fox.radius+8+(fox.assignment === "spearman" ? SPEAR_REACH : 0);
      const blocked = () => archer && !clearShot(fox, boar);
      const swinging = fox.attackUntil > villageTime;
      if (archer) {
        if (fox.backUntil && fox.backUntil <= villageTime) {
          fox.backUntil = 0;
          fox.archerSpot = { x: fox.x, y: fox.y };
        }
        const spot = archerPosition(fox, boar, fighters);
        fox.positionTarget = boar;
        // Archers stand still to shoot, and don't outrun an enemy that has reached them, so they need
        // swordsmen in front. A hit drives them back for a moment.
        const cornered = boar.target === fox && fox.backUntil <= villageTime && dist(fox, boar) <= range;
        if (!swinging && !cornered) combatMove(fox, spot, dt, Math.min(FIGHT_SPEED, Math.max(60, dist(fox, spot) * 5)), 8);
        else fox.step = 0;
      } else {
        const spot = meleePosition(fox, boar, fighters, range - 5);
        combatMove(fox, spot, dt, Math.min(FIGHT_SPEED, Math.max(60, dist(fox, spot) * 5)), 4);
      }
      if (dist(fox, boar) <= range && villageTime >= fox.attackAt && !(archer && fox.backUntil > villageTime) && !blocked()) {
        const distance = dist(fox, boar) || 1;
        fox.aim = { x: (boar.x - fox.x) / distance, y: (boar.y - fox.y) / distance };
        fox.attackUntil = villageTime + SWING_SECONDS;
        // Varied, so that a squad doesn't swing in step. An archer with an enemy at close quarters shoots more slowly.
        fox.attackAt = villageTime + ATTACK_SECONDS + (Math.random() - .5) * .12 + (archer && distance < ARCHER_CROWDED ? .45 : 0);
        if (archer) {
          arrows.push({x:fox.x,y:fox.y,target:boar,from:fox,attack:attackOf("archer"),life:2,share:strikesFirst(fox)});
        } else {
          hitEnemy(boar,attackAgainst(fox.assignment,boar),fox,strikesFirst(fox));
          if (!isSettler(boar)) shiftFeet(fox, boar, fighters, range - 5); // in a crowd everyone holds their place
        }
        needsDraw = true;
      }
      if (dist(fox, boar) <= range + 40) fox.facing = boar.x >= fox.x ? 1 : -1;
    } else if (onGuard) {
      const fire = fox.rests ? (bases[fox.bed] ?? bases[0]).fire : fox.guard ? clearing : guardedFire;
      const spot = guardSpot(fox, defending && guardedFire === clearing ? fighters : fox.guard ? guards : fox.rests ? resters : squad, fire);
      followMove(fox, spot, dt, Math.min(WARRIOR_SPEED, dist(fox, spot) * FOLLOW_SETTLE));
      if (dist(fox, spot) <= 6) fox.facing = Math.sign(spot.x - fire.x) || 1; // look outward
    } else {
      if (NEW_FIGHTS) leaveClash(fox);
      const spot = formationSpot(fox,squad), lag=Math.min(1,dist(fox,spot)/100);
      // Catching up is a brisk run, faster than the King but slow enough to follow by eye. Only those left far behind hurry more.
      const far=dist(fox,leader)>800 ? 1.4 : 1;
      followMove(fox, spot, dt, Math.min(WARRIOR_SPEED*far*(1+CATCH_UP*lag), dist(fox,spot)*FOLLOW_SETTLE));
      if (dist(fox,spot)<=7 && kingHeading.x) fox.facing=Math.sign(kingHeading.x);
    }
    updateHop(fox, Boolean(engage), dt, Boolean(engage));
  }
  for (const boar of enemies) {
  if (boar.hp <= 0) {
    // An order to fight carries on to the rest of the group.
    let next = groupOf(boar).filter(ally => ally !== boar && ally.hp > 0).sort((a, b) => dist(a, boar) - dist(b, boar))[0];
    if (!next && boar.site.settlement) {
      // Nobody is left outside, so whoever was about to come out does so now.
      next = combat.enemies.find(ally => ally.inside && ally.site.settlement === boar.site.settlement);
      if (next) leaveShelter(next);
    }
    combat.enemies.splice(combat.enemies.indexOf(boar), 1);
    boar.site.enemy = null;
    boar.site.respawnAt = villageTime + respawnDelay(boar.site);
    boar.site.fellAt = villageTime;
    const from = nearestOf([king, ...workers.filter(isWarrior)], boar), apart = Math.hypot(boar.x - from.x, boar.y - from.y) || 1;
    boar.windup = null;
    fadeAway(boar, { enemy: boar, away: { x: (boar.x - from.x) / apart * 14, y: (boar.y - from.y) / apart * 14 } });
    if (boar.role === "chieftain") {
      raiseDust(boar.x, boar.y, 46);
      if (boar.site.settlement) boar.site.settlement.chiefFell = true;
      if (NEW_FIGHTS) floatEvent(boar.x, boar.y - 95, "I'm knocked out!", "#ffdf6b", NEWS_SECONDS);
    }
    if (combat.order === "fight" && combat.fightTarget === boar) {
      combat.fightTarget = next || null;
      if (!next) setSquadOrder("follow");
    }
    const band = bandOf(boar);
    // Hidden places give prizes of their own instead of Renown.
    if (isSettler(boar) && !boar.site.raid && !isPlace(band ?? {}) && (!band?.warband || band.kind === "badger") && !(band && enemySites.some(site => (site.settlement ?? site.pack) === band && site.enemy)))
      gainRenown(finds.includes(band) || band?.warband ? BAND_RENOWN : CAMP_RENOWN, boar);
    let message, loot;
    if (isSettler(boar) && !finds.includes(band)) message = settlerDefeated(boar);
    else if (boar.site.settlement) ({ message, loot } = guardDefeated(boar));
    else {
      const food = ENEMY_KINDS[boar.kind].meat ? meatOf(boar.maxHp) : 0;
      message = enemyName(boar) + " defeated.";
      loot = { food };
      // The squad brings the food back itself, as from a camp, so that no villager has to walk out for it.
      resources.food += food;
      if (food) dropMeat(boar, food);
      floatLoot(boar.x, boar.y - 80, "food", food); // clear of the meat
      updateResourceHud();
      if (boar.kind in openingProgress) markOpeningProgress(boar.kind);
    }
    for (const fox of workers) fox.retryAt = 0;
    villageStatus.textContent = message + (loot ? ` You win ${lootLabel(loot)}.` : "");
    // One enemy less needs no message. What it leaves floats up from it.
    if (message !== enemyName(boar) + " defeated." && !boar.site.settlement?.cleared && !boar.site.raid) showNotice(message, loot); // the siege card counts its own
    needsDraw = true; continue;
  }
  const home = boar.home, guarded = guardedSpot(boar), stats = ENEMY_KINDS[boar.kind];
  const targets = flight.airborne || boat.aboard ? [...fighters] : [king,...fighters];
  if (boar.site.raid) targets.push(...militia().filter(fox => fox.hp > 0));
  // Only the camp it fled chases a squad that is falling back, or the hurt ones would never reach the campfire.
  const inReach = unit => dist(unit, guarded) <= chaseRange(boar) && !(fallingBack && !alarmed(boar.site.settlement));
  // While a warrior is anywhere near, enemies leave the King alone. Most enemies are far away and busy with nothing, which needs no answer.
  const aware = boar.target || boar.windup || boar.site.raid || alarmed(boar.site.settlement) || dist(boar, king) < 1500;
  const defender = aware && targets.includes(king) ? fighters.filter(unit => dist(unit, boar) < KING_GUARD_RANGE && inReach(unit))
    .sort((a, b) => dist(a, boar) - dist(b, boar))[0] : null;
  if (boar.target === king && defender) boar.target = defender;
  if (boar.target && (!targets.includes(boar.target) || !inReach(boar.target))) boar.target = null;
  if (march || waitsAtKeep(boar)) boar.target = null;
  else if (!boar.target && !boar.site.raid?.leaving) {
    // The King doesn't fight, so enemies go for him only when no warrior is close.
    const notices = alarmed(boar.site.settlement) ? Infinity : scout.camp && scout.camp === boar.site.settlement ? 0 : dist(boar, king) < 1500 ? noticeRange(boar) : 0;
    boar.target = !notices ? null : targets.filter(t => dist(t,boar)<notices && inReach(t)).sort((a,b)=>(a===king)-(b===king)||dist(a,boar)-dist(b,boar))[0] || null;
    if (boar.target === king && defender) boar.target = defender;
    if (boar.target) {
      danger.checkAt = 0; // so that a warning comes the moment it notices
      for (const ally of groupOf(boar)) ally.target ||= boar.target;
    }
  }
  if (boar.target && !boar.flanked && isFlanker(boar)) {
    boar.flanked = true;
    boar.target = targets.filter(unit => unit.assignment === "archer" && inReach(unit)).sort((a, b) => dist(a, boar) - dist(b, boar))[0] ?? boar.target;
  } else if (!boar.target) boar.flanked = false;
  if (boar.type && !boar.perched) {
    if (boar.target && inReach(boar)) { bandFor(bands, boar).foes.push(boar); continue; }
    leaveClash(boar);
  }
  if (boar.kind === "weasel") {
    if (!boar.target) boar.prey = null;
    else if (!targets.includes(boar.prey) || !inReach(boar.prey)) boar.prey = weaselPrey(boar, targets.filter(inReach));
    boar.target = boar.prey;
  }
  if (boar.kind === "hawk") {
    updateHawk(boar, boar.target, targets, fighters, dt);
    continue;
  }
  const slam = boar.windup?.slam ?? slamOf(boar);
  const cat = boar.kind === "wildcat";
  const archer = shootsFrom(boar) > 0;
  // Settlers come a little closer than they need to, so that small steps by their target don't keep them moving.
  const strikeRange = unit => archer ? shootsFrom(boar) : boar.radius + unit.radius + (isSettler(boar) ? SETTLER_SLACK : 6);
  const blocked = unit => {
    if (!archer) return false;
    if (villageTime >= (boar.lookAt || 0)) {
      boar.lookAt = villageTime + .2 + Math.random() * .1;
      boar.shotBlocked = !clearShot(boar, unit);
    }
    return boar.shotBlocked;
  };
  // A settler takes on a warrior close by instead of running past to reach another.
  if (isSettler(boar) && !archer && !isDashing(boar) && boar.target && !boar.windup && dist(boar, boar.target) > strikeRange(boar.target) + 20) {
    const near = fighters.filter(unit => dist(unit, boar) < strikeRange(unit) + 45 && inReach(unit)).sort((a, b) => dist(a, boar) - dist(b, boar))[0];
    if (near) boar.target = near;
  }
  if (boar.perched && !boar.windup) {
    // Nobody up here moves: they shoot at whoever is in range.
    const canHit = unit => targets.includes(unit) && dist(unit, boar) < TOWER_RANGE && !(unit === king && defender);
    if (!alarmed(guarded)) boar.target = null;
    else if (villageTime >= boar.attackAt || !canHit(boar.target)) boar.target = shooterPrey(boar, targets) ?? (canHit(king) ? king : null);
    const near = boar.target;
    if (near) boar.facing = near.x >= boar.x ? 1 : -1;
    if (near && villageTime >= boar.attackAt) beginEnemyWindup(boar, near, "strike", stats.windup);
    if (boar.hurtUntil > villageTime) needsDraw = true;
    continue;
  }
  if (archer && boar.target && !boar.windup && villageTime >= boar.attackAt && boar.choseFor !== boar.attackAt) {
    boar.choseFor = boar.attackAt;
    boar.target = shooterPrey(boar, targets.filter(inReach)) ?? boar.target;
  }
  let target = boar.target;
  if (cat) boar.moveSpeed = 0;
  if (boar.role === "shieldbearer" && target && Math.abs(target.x - boar.x) > 8) boar.facing = target.x > boar.x ? 1 : -1;
  if (boar.windup) {
    const windup = boar.windup;
    needsDraw = true;
    if (villageTime < windup.ends) continue;
    boar.windup = null;
    target = windup.target;
    const validTarget = targets.includes(target) && inReach(target) && inReach(boar);
    if (windup.kind === "slam") {
      boar.slammedAt = villageTime;
      boar.lastSlam = slam;
      boar.attackUntil = villageTime + SWING_SECONDS;
      boar.attackAt = villageTime + (slam.recovery ?? .6);
      boar.slamAt = villageTime + slam.every;
      const opening = !boar.slams;
      boar.slams = (boar.slams || 0) + 1;
      for (const unit of [...targets]) {
        const distance = dist(unit, boar);
        if (distance >= slam.radius) continue;
        const share = slam.push / PUSH_SECONDS / (distance || 1);
        unit.push = { x: (unit.x - boar.x) * share, y: (unit.y - boar.y) * share, until: villageTime + PUSH_SECONDS };
        if (unit === king && defender) continue; // thrown back, but unhurt while his warriors are there
        // The opening slam leaves everyone standing.
        if (opening && unit.hp <= MIN_DAMAGE) continue;
        const attack = boar.attack + slam.slam, defense = armorOf(unit);
        applyEnemyStrike(boar, unit, fighters, opening ? Math.min(attack, unit.hp - 1 + defense) : attack);
      }
      continue;
    }
    if (windup.kind === "snare") {
      boar.snareAt = villageTime + SNARE_EVERY;
      boar.attackUntil = villageTime + SWING_SECONDS;
      if (validTarget) {
        // It lands in front of whoever it is thrown at, so they are caught only if they keep coming.
        const share = Math.max(.5, 1 - 45 / (dist(boar, target) || 1));
        const x = boar.x + (target.x - boar.x) * share, y = boar.y + (target.y - boar.y) * share;
        snares.push({ x, y, camp: guarded, by: boar, from: { x: boar.x, y: boar.y }, thrownAt: villageTime,
          armedAt: villageTime + SNARE_FLIGHT + SNARE_ARMING });
      }
      continue;
    }
    if (windup.kind === "pounce") {
      boar.nextPounceAt = villageTime + 2;
      if (validTarget && dist(boar, target) < 95) {
        boar.pounceUntil = villageTime + WILDCAT_POUNCE_SECONDS;
      }
      continue;
    }
    boar.biteUntil = villageTime + (cat ? WILDCAT_SWIPE_SECONDS : .272);
    boar.attackAt = villageTime + stats.interval - (windup.ends - windup.started);
    if (isSettler(boar)) {
      const distance = dist(boar, target) || 1;
      boar.aim = { x: (target.x - boar.x) / distance, y: (target.y - boar.y) / distance };
      boar.attackUntil = villageTime + SWING_SECONDS;
    }
    if (!validTarget || dist(boar, target) > strikeRange(target) + (archer ? 30 : 0)) continue;
    if (archer) { arrows.push({ x: boar.x, y: boar.y - liftOf(boar), target, from: boar, life: 2, stone: boar.role === "slinger", reach: dist(boar, target) }); continue; }
    applyEnemyStrike(boar, target, fighters);
    continue;
  }
  if (slam && target && inReach(boar)) {
    const near = targets.some(unit => dist(unit, boar) < slam.radius * .7);
    if (near) boar.slamAt ??= villageTime + slam.first;
    if (near && villageTime >= boar.slamAt) {
      beginEnemyWindup(boar, target, "slam", slam.warning, slam);
      takeTurns(boar, "slamAt", slam.warning + .9);
      showNotice(slam.notice ?? "Ground slam! Tap Dodge.");
      continue;
    }
  }
  if (boar.role === "trapper" && target && target !== king && inReach(boar) && villageTime >= (boar.snareAt ?? 0) &&
      dist(boar, target) > 70 && dist(boar, target) < 190 && clearShot(boar, target)) {
    beginEnemyWindup(boar, target, "snare", .38);
    continue;
  }
  if (boar.site.raid && !target) {
    updateRaider(boar, dt);
    continue;
  }
  if (!target || !inReach(boar)) {
    boar.target = null; boar.slamAt = undefined; if (boar.hp >= boar.maxHp) boar.slams = 0;
    // An enemy that rests heals when left alone, so it can't be worn down over several visits.
    if (stats.restPerSecond && boar.hp < boar.maxHp) { boar.hp = Math.min(boar.maxHp, boar.hp + stats.restPerSecond*dt); needsDraw = true; }
    if (boar.site.pack?.warband) { marchOn(boar, dt); continue; }
    const settler = isSettler(boar);
    // Settlers walk on as soon as they arrive, after a short stop. Other animals wander about their home.
    if (settler && boar.roamGoal && !boar.resting && dist(boar, boar.roamGoal) <= 9) {
      boar.resting = true;
      boar.roamAt = villageTime + (boar.role ? 1 + Math.random() * 2 : Math.random() * .8);
    }
    if (villageTime >= boar.roamAt && dist(boar, king) < 1500) { // nobody sees the ones farther away
      boar.roamAt = villageTime + (settler ? 12 : 2 + Math.random()*2);
      for (let attempt = 0; attempt < 8; attempt++) {
        const a = Math.random()*Math.PI*2, r = 40 + Math.random()*75;
        const goal = boar.site.inside ? home : settler ? patrolGoal(boar) : {x:home.x+Math.cos(a)*r,y:home.y+Math.sin(a)*r};
        if (boar.kind === "wildcat" && !boar.site.settlement && boar.site.allows && goal.x + boar.radius >= riverX(goal.y)-RIVER_HALF_WIDTH) continue;
        if (canStand(goal.x, goal.y, boar.radius) && findFoxPath(boar, [goal.x, goal.y])) {
          boar.roamGoal = goal; boar.combatPath = null; boar.resting = false; break;
        }
      }
    }
    combatMove(boar, !settler && dist(boar,home)>145 ? home : boar.roamGoal || home, dt, stats.roamSpeed, 8);
  } else if (dist(boar,target) > strikeRange(target) || blocked(target)) {
    if (cat && dist(boar,target) < 95 && villageTime >= boar.biteUntil &&
        villageTime >= (boar.nextPounceAt || 0)) {
      beginEnemyWindup(boar, target, "pounce", stats.windup);
    } else {
      const speed = boar.pounceUntil > villageTime ? 195 : isDashing(boar) ? FLANKER_SPEED : stats.chaseSpeed;
      // Settlers spread out around their target instead of piling onto one spot.
      if (archer) combatMove(boar, target, dt, speed, blocked(target) ? 40 : shootsFrom(boar) - 15);
      else if (isSettler(boar)) combatMove(boar, meleePosition(boar, target, enemies, strikeRange(target) - SETTLER_SLACK), dt, speed, 3);
      else if (boar.site.pack) combatMove(boar, meleePosition(boar, target, enemies, strikeRange(target) - 5), dt, speed, 3);
      else combatMove(boar, target, dt, speed, strikeRange(target) - 2);
    }
  } else if (villageTime >= boar.attackAt && villageTime >= (boar.pounceUntil || 0)) {
    beginEnemyWindup(boar, target, "strike", stats.windup);
  }
  if (boar.hurtUntil > villageTime || boar.biteUntil > villageTime || boar.pounceUntil > villageTime || fighters.some(f => f.attackUntil > villageTime)) needsDraw = true;
  }
  if (NEW_FIGHTS) runClash(clashing, play, bands, fighters, dt);
}

// The fights by the rules of battle.js. The village decides who fights and who chases whom, as before, and battle.js how. Animals, chieftains
// and archers on towers still move and strike by the older rules above.
const clash = NEW_FIGHTS && Battle.createWorld(king, {
  // Seconds between two looks at whether the way is clear, as a crowd would ask that hundreds of times in each picture.
  way(unit, goal) {
    if (villageTime >= (unit.wayAt ?? 0) || unit.wayOpen === undefined) {
      unit.wayAt = villageTime + .15 + Math.random() * .1;
      unit.wayOpen = clearSegment([unit.x, unit.y], [goal.x, goal.y], unit.radius);
    }
    if (unit.wayOpen) { unit.combatPath = null; return goal; }
    refreshCombatPath(unit, goal);
    const path = unit.combatPath;
    if (!path?.length) return { x: unit.x, y: unit.y };
    straightenPath(unit, path);
    if (path.length > 1 && Math.hypot(path[0][0] - unit.x, path[0][1] - unit.y) < 5) path.shift();
    return { x: path[0][0], y: path[0][1] };
  },
  travel: moveAnimal,
  open: ({ x, y }) => canStand(x, y, 14),
  clearShot(unit, target) {
    if (unit.stats.shoots === "stone") return true; // lobbed over whatever stands between
    if (villageTime >= (unit.lookAt ?? 0) || unit.shotAt !== target) {
      unit.lookAt = villageTime + .2 + Math.random() * .1; unit.shotAt = target;
      unit.shotClear = clearShot(unit, target);
    }
    return unit.shotClear;
  },
  // Whoever moves by other rules takes the blow by them too, and so does the King.
  takes(unit, damage, from) {
    if (unit === king) { takeBlow(from, king, workers.filter(isWarrior), damage); return true; }
    if (unit.type && !unit.perched) return false;
    const guarded = isGuarded(unit);
    if (guarded && !combat.guardNoticed && combat.fightTarget === unit) { combat.guardNoticed = true; showNotice("Beat the chieftain's guards first."); }
    wound(unit, damage * (guarded ? GUARDED_SHARE : 1), from);
    return true;
  },
  struck(unit, damage, from) {
    needsDraw = true;
    combat.lastBlowAt = villageTime;
    if (isWarrior(unit)) {
      unit.hp += damage; // `takeBlow` counts it
      const { knock } = unit;
      takeBlow(from, unit, workers.filter(isWarrior), damage);
      unit.knock = knock;
      return;
    }
    const camp = unit.site.settlement;
    if (camp) camp.foughtAt = camp.alarmedAt = villageTime;
    for (const ally of groupOf(unit)) ally.target ||= from;
  },
});
const CHIEF_HEALTH = { raccoon: 4, badger: 7 }; // as a share of their kind's
const HIGH = new Set(["hawk"]);
if (NEW_FIGHTS) king.stats = { class: "king", armor: [0, 0], reach: 0 };
// What the rules need to know about an enemy, beside what the village does.
function readyFoe(enemy, site) {
  const { kind, level } = enemy, might = (1 + (level - 1) * SHARE_PER_LEVEL) * (site.settlement?.might ?? 1), type = foeType(kind, site.role);
  enemy.team = isSettler(enemy) ? Fights.COLORS.camp : undefined;
  if (type) {
    const stats = Battle.FOES[type], health = site.health ?? stats.health * might;
    Object.assign(enemy, { side: "camp", type, stats, might, hp: health, maxHp: health, attack: stats.attack * might, defense: stats.armor[0], look: Math.PI / 2, index: 0, across: 0 });
    return;
  }
  const role = site.role === "chieftain" ? { ...CHIEFTAINS[kind], health: CHIEF_HEALTH[kind] } : null, base = ENEMY_KINDS[kind];
  enemy.hp = enemy.maxHp = site.health ?? base.health * (role?.health ?? 1) * might;
  enemy.attack = (base.attack + (role?.attack ?? 0)) * might; enemy.defense = base.defense;
  enemy.type = null; enemy.high = HIGH.has(kind);
  enemy.stats = { class: role ? "beast" : BLOW_CLASSES[kind] ?? "air", armor: [base.defense, Math.round(base.defense / 2)], reach: 0 };
}
function readyFighter(fox) {
  const job = fox.assignment;
  if (fox.type !== job) Object.assign(fox, { side: "squad", type: job, stats: Battle.TROOPS[job], team: Fights.COLORS[job], act: null, ride: null, galloping: false, index: workers.indexOf(fox), look: fox.facing < 0 ? Math.PI : 0 });
  fox.might = mightOf(job); fox.tough = toughnessOf(job);
}
// Whoever is out of the fight stops whatever blow or charge was on its way.
function leaveClash(unit) {
  if (!unit.act && !unit.dash && !unit.windup && !unit.ride && !unit.vx && !unit.vy) return;
  Object.assign(unit, { act: null, dash: null, ride: null, windup: null, galloping: false, gallop: 0, vx: 0, vy: 0, combatPath: null, wayOpen: undefined, joinedBand: null });
  if (unit.side === "squad") unit.target = null;
}
// Whom the squad may strike now: the group the player pointed at, whoever has followed it to a campfire, or everyone in the fight that is on.
function foesInPlay(enemies, leader, squad, restIntruders) {
  const out = enemy => enemy.hp > 0 && !enemy.inside;
  if (!squad.length) return [];
  if (combat.order === "fight" && enemies.includes(combat.fightTarget)) return groupOf(combat.fightTarget).filter(out);
  if (restIntruders.length) return restIntruders.filter(out);
  const { skirmish } = combat;
  if (!skirmish) return [];
  const group = bandOf(skirmish) ?? skirmish;
  return enemies.filter(enemy => out(enemy) && isHunted(enemy, leader) && ((bandOf(enemy) ?? enemy) === group || squad.includes(enemy.target)));
}
// Fighters of one camp or pack fight as a band. In the open its badgers walk up as a wall of shields, which holds until it has met the squad for a while.
const BAND_REST = 6, WALL_HOLDS = 16, WALL_WIDTH = 7;
const fightingBands = new Map();
function bandFor(bands, foe) {
  const group = bandOf(foe) ?? foe;
  let band = fightingBands.get(group);
  if (!band || villageTime - band.lastAt > BAND_REST) {
    const open = foe.kind === "badger" && !group.wall;
    band = { startedAt: villageTime, metAt: 0, holdsFor: WALL_HOLDS, joined: {}, camp: { trickle: 0, advance: open ? 40 : 0 }, wall: null };
    fightingBands.set(group, band);
  }
  if (!bands.has(group)) { bands.set(group, band); band.foes = []; }
  band.lastAt = villageTime;
  band.wall ??= wallBefore(foe, group);
  if (foe.joinedBand !== band) {
    const { stats } = foe, number = band.joined[foe.type] = (band.joined[foe.type] ?? -1) + 1, inRow = number % WALL_WIDTH;
    // Places in the wall fill from the middle outward.
    Object.assign(foe, { joinedBand: band, index: number, across: Math.ceil(inRow / 2) * (inRow % 2 ? 1 : -1), dash: null, windup: null, act: null, combatPath: null, wayOpen: undefined,
      chargeAt: villageTime - band.startedAt + .4 + number % 9 * .38, attackAt: Math.max(foe.attackAt, villageTime + Math.random() * .4), look: stats.charge || !foe.target ? foe.look : Math.atan2(foe.target.y - foe.y, foe.target.x - foe.x) });
  }
  return band;
}
function wallBefore(foe, group) {
  const from = group.radius ? group : foe, target = foe.target, angle = Math.atan2(target.y - from.y, target.x - from.x);
  const out = Math.min(70, Math.hypot(target.x - from.x, target.y - from.y) / 2);
  return { x: from.x + Math.cos(angle) * out, y: from.y + Math.sin(angle) * out, angle };
}
function runClash(squad, near, bands, fighters, dt) {
  const list = [...bands.values()], foes = list.flatMap(band => band.foes);
  if (!squad.length && !foes.length && !clash.shots.length) { clash.time = villageTime; return; }
  // Enemies leave the King alone while a warrior is anywhere near.
  const close = fighters.filter(fox => !fox.push && foes.some(foe => Math.hypot(foe.x - fox.x, foe.y - fox.y) < KING_GUARD_RANGE));
  const prey = close.length || flight.airborne || boat.aboard ? close : [king], steps = Math.max(1, Math.round(dt / Battle.STEP));
  for (const enemy of near) enemy.high = enemy.kind === "hawk" || Boolean(enemy.perched);
  clash.time = villageTime - dt;
  for (let i = 0; i < steps; i++) {
    const here = fighter => fighter.hp > 0 && (fighter === king || workers.includes(fighter));
    Battle.clash(clash, { squad: squad.filter(here), near, bands: list, prey: prey.filter(here) }, dt / steps);
  }
  clash.time = villageTime;
  for (const unit of [...squad, ...foes]) if (unit.type === "cavalry") {
    unit.gallop = clamp((unit.gallop || 0) + (unit.galloping ? 6 : -5) * dt, 0, 1);
    if (unit.target) unit.aimTilt = clamp(Math.atan2(unit.target.y - unit.y, Math.abs(unit.target.x - unit.x)), -1.1, 1.1);
  }
  for (const unit of [...squad, ...foes]) if ((unit.galloping || unit.dash) && villageTime > (unit.dustAt ?? 0)) { unit.dustAt = villageTime + .12; raisePuff(unit.x - Math.cos(unit.look) * 16, unit.y - Math.sin(unit.look) * 8 + 2); }
  for (const event of clash.events.splice(0)) {
    if (event.kind === "say") floatEvent(event.x, event.y - 70, event.text, event.tone === "best" ? "#ffdf6b" : "#d5dde0", .9);
    if (event.kind === "hit") for (let i = 0; i < 3; i++) raisePuff(event.x + Math.cos(i * 2.1) * 14, event.y + Math.sin(i * 2.1) * 7);
  }
  needsDraw = true;
}
const puffs = [], PUFF_SECONDS = .45;
const raisePuff = (x, y) => puffs.push({ x, y, at: villageTime });
function drawPuffs() {
  while (puffs.length && villageTime >= puffs[0].at + PUFF_SECONDS) puffs.shift();
  if (puffs.length) needsDraw = true;
  for (const { x, y, at } of puffs) { const age = (villageTime - at) / PUFF_SECONDS; ctx.globalAlpha = (1 - age) * .8; ellipse(ctx, x, y - age * 6, 9 * (.6 + age), 5 * (.6 + age), "#e9dcb4"); ctx.globalAlpha = 1; }
}
// Nobody dies in the new fights. Whoever has no health left is knocked out, and wakes up at home once the fight is over, won or lost.
// They are hurt, and rest by the campfire until they are well. That takes food for each the player picks, and a lot longer for the others. When the whole squad is knocked out, the King comes home with them.
const HOME_AFTER = 1.4, WAKE_AFTER = 5, WAKE_HEALTH = .4, SIEGE_RANGE = 700;
const SLOW_HEAL_PER_SECOND = 1.5; // a guess, to tune in play
const losses = { knocked: [], at: 0, foe: null, homeAt: 0 };
function noteLoss(fox, enemy) {
  losses.knocked.push(fox.assignment); losses.at = villageTime; losses.foe = enemy;
  emptyPlaces[emptyPlaces.length - 1] = villageTime + 3600; // it is theirs again when they wake up
  if (workers.some(other => isWarrior(other) && !other.guard && !other.rests)) return false;
  losses.homeAt = villageTime + HOME_AFTER;
  return true;
}
// Where the beaten wake up: at the town hall or outpost nearest to the fight, which is home at first.
const wakeBase = () => nearestOf(finishedBases(), losses.foe ?? bases[0]);
const placeLabel = base => base === bases[0] ? "at home" : `at your ${BASES[base.kind].label}`;
function wakeFallen(base) {
  const { fire } = base, jobs = losses.knocked.splice(0);
  for (const [i, job] of jobs.entries()) {
    const angle = Math.PI * 2 * i / jobs.length, fox = createWorker(fire.x + Math.cos(angle) * 72, fire.y + Math.sin(angle) * 43, job);
    fox.maxHp = healthOf(job); fox.hp = Math.round(fox.maxHp * WAKE_HEALTH); fox.rests = fox.owes = true; fox.bed = bases.indexOf(base); fox.attackAt = 0; fox.combatPath = null;
    emptyPlaces.pop();
  }
  resources.population += jobs.length;
  healing.open = true; healing.title = healing.news = "";
  updateResourceHud();
  return jobs.length;
}
// The player chooses who gets food and is soon well. The others recover on their own, a lot more slowly.
const owing = () => workers.filter(fox => fox.owes);
const healCard = document.querySelector("#heal-card"), healTiles = healCard.querySelector(".heal-tiles"), healAll = healCard.querySelector(".go"), openHeal = document.querySelector("#open-heal");
const healing = { open: false, title: "", news: "", shown: "" };
function healWithFood(foxes) {
  for (const fox of foxes) {
    if (!fox.owes || resources.food < RECOVER_FOOD) continue;
    resources.food -= RECOVER_FOOD; fox.owes = false;
    floatEvent(fox.x, fox.y - 50, `−${RECOVER_FOOD} food`, "#ffd9a0");
  }
  updateResourceHud();
  updateHealCard();
}
function closeHealCard() { explained.add("wounded"); healing.open = false; updateHealCard(); }
for (const job of WARRIOR_JOBS) {
  const tile = document.createElement("button"), face = document.createElement("canvas"), count = document.createElement("b");
  tile.type = "button"; tile.className = "button"; tile.dataset.heal = job; face.width = face.height = 112;
  tile.append(face, count);
  // Whoever is hurt worst goes first.
  tile.addEventListener("click", () => healWithFood(owing().filter(fox => fox.assignment === job).sort((a, b) => a.hp - b.hp).slice(0, 1)));
  healTiles.append(tile);
}
healAll.addEventListener("click", () => { healWithFood(owing().sort((a, b) => a.hp - b.hp)); closeHealCard(); });
healCard.querySelector(".close-button").addEventListener("click", closeHealCard);
openHeal.addEventListener("click", () => { healing.open = true; healing.title = healing.news = ""; closeVillageDialog(); updateHealCard(); });
function updateHealCard() {
  const waiting = owing();
  if (!waiting.length) healing.open = false;
  openHeal.hidden = !waiting.length;
  healCard.hidden = !healing.open || inFight() || Boolean(placement) || villageDialog.open || !buildMenu.hidden || !upgradeTray.hidden || !help.hidden;
  const counts = WARRIOR_JOBS.map(job => waiting.filter(fox => fox.assignment === job).length), can = Math.min(waiting.length, Math.floor(resources.food / RECOVER_FOOD));
  const shown = [healing.title, healing.news, can, ...counts, ...WARRIOR_JOBS.map(job => upgrades[job].weapon.tool)].join();
  if (healing.shown === shown) return;
  healing.shown = shown;
  openHeal.textContent = `Heal the wounded (${waiting.length})`;
  healCard.querySelector("strong").textContent = `${healing.title}${waiting.length} wounded`;
  const news = healCard.querySelector(".heal-news");
  news.hidden = !healing.news; news.textContent = healing.news;
  healCard.querySelector(".heal-how").textContent = `${explained.has("wounded") ? "" : "Knocked out warriors wake up at your nearest base. "}Tap a warrior to heal one for ${RECOVER_FOOD} food. The others recover slowly for free.`;
  for (const [i, job] of WARRIOR_JOBS.entries()) {
    const tile = healTiles.children[i], name = JOB_NAMES[job][counts[i] === 1 ? 0 : 1];
    tile.hidden = !counts[i]; tile.disabled = !can;
    if (tile.hidden) continue;
    tile.setAttribute("aria-label", `Heal one of ${counts[i]} wounded ${name} for ${RECOVER_FOOD} food`);
    tile.querySelector("b").textContent = counts[i];
    drawHealFace(tile.querySelector("canvas"), job);
  }
  healAll.disabled = !can;
  healAll.textContent = !can ? "Not enough food" : `Heal ${can === waiting.length ? "all" : can} for ${can * RECOVER_FOOD} food`;
}
function drawHealFace(canvas, job) {
  const paint = canvas.getContext("2d"), rider = job === "cavalry";
  paint.clearRect(0, 0, canvas.width, canvas.height);
  paint.save(); paint.translate(56, 98); paint.scale(rider ? 1 : 1.35, rider ? 1 : 1.35);
  const fox = { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0, team: Fights.COLORS[job] };
  if (rider) Fights.drawRider(paint, fox); else drawAnimal(paint, fox);
  paint.restore();
}
function updateRecovery() {
  for (const fox of owing()) if (!isHurt(fox)) fox.owes = false;
}
// A camp has to be beaten in one go. Once the King has left or lost the fight, everyone there is back and well.
function refillCamp(camp) {
  let back = 0;
  for (const site of enemySites) {
    if (site.settlement !== camp) continue;
    if (site.enemy) { site.enemy.hp = site.enemy.maxHp; continue; }
    site.beaten = false; site.respawnAt = Math.min(site.respawnAt, villageTime); back++;
  }
  camp.mustered = camp.fallen = 0;
  return back;
}
// Why everyone is back at a camp that wasn't taken, above all a chieftain the player has seen fall.
function recoveredNews(camp) {
  const fell = camp.chiefFell;
  camp.chiefFell = false;
  return `${fell ? "The chieftain was only knocked out, and is back with every fighter." : "Its fighters have all recovered."} Win the camp in one go.`;
}
function refillCamps() {
  for (const camp of settlements) {
    if (camp.cleared || !(camp.foughtAt > (camp.refilledAt ?? -Infinity)) || villageTime - camp.foughtAt < WAKE_AFTER || kingToCamp(camp) < SIEGE_RANGE) continue;
    camp.refilledAt = villageTime;
    if (refillCamp(camp) && !losses.knocked.length) showNotice(camp.chiefFell ? `The ${camp.name}: ${recoveredNews(camp)}` : `The ${camp.name} got its fighters back.`);
  }
}
function updateLosses() {
  updateRecovery();
  refillCamps();
  if (!losses.knocked.length) return;
  const camp = losses.foe?.site.raid ? null : losses.foe?.site.settlement;
  if (!losses.homeAt) {
    // A lull in the fight for a camp isn't its end while the King is still there.
    if (inFight() || villageTime - losses.at < WAKE_AFTER || camp && !camp.cleared && kingToCamp(camp) < SIEGE_RANGE) return;
    if (camp && !camp.cleared) { camp.tried = true; offerWalkBack(camp); }
    if (willSettle(camp) && villageTime - losses.at < 40) return; // they wake up in the place they helped to win
    const base = wakeBase(), count = wakeFallen(base);
    if (camp && !camp.cleared) { healing.title = `The ${camp.name} held: `; healing.news = recoveredNews(camp); }
    showNotice(`${count === 1 ? "1 warrior" : `${count} warriors`} woke up ${placeLabel(base)}.`);
    return;
  }
  if (villageTime < losses.homeAt) return;
  losses.homeAt = 0;
  if (camp) { camp.tried = true; offerWalkBack(camp); refillCamp(camp); camp.refilledAt = villageTime; updateEnemySpawns(); }
  const base = wakeBase();
  Object.assign(king, { x: base.fire.x, y: base.fire.y + 26, hp: king.maxHp }); boat.walk = fallingBack = march = null;
  wakeFallen(base);
  setSquadOrder("follow");
  combat.skirmish = null; combat.lastBlowAt = -Infinity;
  dropCampView();
  updateCamera();
  const foes = foesOf(losses.foe);
  healing.title = `${camp?.name ? `The ${camp.name} held` : "Your squad was beaten"}: `;
  if (camp) healing.news = recoveredNews(camp);
  showUnlock({ title: "Try another squad", text: tipAgainst(foes, camp), draw: canvas => tipOf(camp) ? drawEvenMix(canvas) : drawTroopCard(canvas, bestAgainst(foes)[0]), open: () => openBarracks(), label: "Change your squad", now: true });
  notice.hidden = true;
  if (announced) { announced.panel.classList.remove("shown"); announced.panel.hidden = true; announced = null; }
}
// Who waits at a camp or in a pack, most of them first: [["rat", 12], ["ratSlinger", 2]].
function foesOf(enemy) {
  const band = bandOf(enemy) ?? enemy, counts = new Map();
  for (const other of combat.enemies) if (other.hp > 0 && (bandOf(other) ?? other) === band) { const name = other.type ?? (other.role === "chieftain" ? "chieftain" : other.kind); counts.set(name, (counts.get(name) ?? 0) + 1); }
  return [...counts].sort((a, b) => b[1] - a[1]);
}
const BEST_AGAINST = { rat: "swordsman", ratSlinger: "swordsman", charger: "spearman", slinger: "cavalry", shield: "swordsman", axe: "archer", bowman: "cavalry", weasel: "swordsman", hawk: "archer", chieftain: "spearman" };
function bestAgainst(foes) {
  const votes = new Map();
  for (const [type, count] of foes) { const job = BEST_AGAINST[type] ?? "spearman"; if (knows(job)) votes.set(job, (votes.get(job) ?? 0) + count * (type === "axe" ? 2 : type === "chieftain" ? 3 : 1)); }
  const best = [...votes].sort((a, b) => b[1] - a[1]).map(([job]) => job);
  return best.length ? best : ["swordsman"];
}
// A camp whose fighters no single kind of warrior suits has a tip of its own.
const tipOf = camp => CAMP_CHOICES.find(choice => choice.tip && choice.camp === camp)?.tip;
function tipAgainst(foes, camp) {
  if (tipOf(camp)) return tipOf(camp);
  const [one, two] = bestAgainst(foes), name = job => JOB_NAMES[job][1];
  return `Try mostly ${name(one)} there${two ? `, with some ${name(two)}` : ""}.`;
}

// Roaming bands, so that there is always someone to fight between camps. Rats set out once the first rat camp has fallen, raccoons after
// the next camp, and large warbands of badgers from the first raccoon village's fall. They march about their part of the map, one stretch
// after another, until the stronghold falls. They show on the maps, keep well away from the village and from camps, and never attack it.
// The last to fall drops the band's `supplies`, food or wood, whichever the village has less of (`bandLoot`). Only badgers give Renown, and each of their bands is larger than the last, up to a limit.
// Numbers are guesses, to tune in play.
// Beside a clearing, small groups of rats already wander at the edge of the near woods once there are warriors to meet them.
const FIRST_BANDS_AT = 3, FIRST_BANDS = 2, FIRST_BANDS_WITHIN = 2100;
const firstBands = () => ROOMY && !strayAhead("strayRaccoons") && !settlements[0].cleared && workers.filter(isWarrior).length >= FIRST_BANDS_AT;
const bandMayGo = (x, y) => !firstBands() || beyondHall(x, y) < FIRST_BANDS_WITHIN;
const BANDS = {
  rat: { open: () => settlements[0].cleared || firstBands(), get size() { return firstBands() ? [2, 4] : [3, 5]; }, get threat() { return firstBands() ? 1 : 2; }, level: () => firstBands() ? 1 : 2,
    roles: [undefined, "slinger"], fromHome: ROOMY ? 1250 : 1400, crosses: true, supplies: 40 },
  raccoon: { open: () => settlements[0].cleared && beatenChoices() > 0, size: [5, 8], threat: 3, level: () => 3, roles: [undefined, undefined, "archer"], fromHome: 1700, crosses: true, supplies: 60 },
  badger: { open: () => villageBeaten(), size: [12, 22], threat: 3, level: () => warbands.beaten ? 4 : 3, roles: [undefined, "shieldbearer", undefined, "archer"], fromHome: 1900, supplies: 100, loot: { iron: 5 } },
};
const BANDS_AT_ONCE = 5, BADGERS_AT_ONCE = 2, BAND_EVERY = 25, BAND_SPACING = 1000, BAND_CROSSES = 2600, WARBAND_SPEED = 58, WARBAND_STRETCH = [700, 2400], WARBAND_REST = 6;
const warbands = { out: [], beaten: 0, dueAt: null };
// Open ground between two distances from a spot, or null after a few tries.
function someSpot(from, near, far, fits) {
  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = Math.random() * Math.PI * 2, away = near + Math.random() * (far - near);
    const x = Math.round(from.x + Math.cos(angle) * away), y = Math.round(from.y + Math.sin(angle) * away);
    if (Math.min(x - WORLD.left, WORLD.right - x, y - WORLD.top, WORLD.bottom - y) >= EDGE_WOODS + 120 && canStand(x, y, 40) && fits(x, y)) return { x, y };
  }
  return null;
}
// Somewhere a band can walk to from a spot: far from home, clear of the player's halls and of camps. It looks for one way at a time, as that takes a while.
function warbandWay(from, { fromHome, threat, crosses }) {
  const clear = (px, py) => Math.hypot(px - townHall.x, py - townHall.y) > fromHome && !finishedBases().some(base => Math.hypot(px - base.x, py - base.y) < 600) &&
    !settlements.some(camp => !camp.cleared && Math.hypot(px - camp.x, py - camp.y) < camp.radius + 330);
  // The small bands often wander toward where the King is, so that he keeps meeting them. They don't hunt him.
  const crossing = crosses && Math.hypot(king.x - from.x, king.y - from.y) < BAND_CROSSES && Math.random() < .6;
  const goal = someSpot(crossing ? king : from, ...(crossing ? [100, 700] : WARBAND_STRETCH), (x, y) => threatAt(x, y) >= threat && threatAt(x, y) <= threat + 1 && bandMayGo(x, y) && clear(x, y));
  const way = goal && findFoxPath({ x: from.x, y: from.y, radius: 14 }, [goal.x, goal.y]);
  if (!way?.length) return null;
  // Every part of it counts, not only the end.
  for (let i = 0, last = [from.x, from.y]; i < way.length; last = way[i++]) {
    const parts = Math.ceil(Math.hypot(way[i][0] - last[0], way[i][1] - last[1]) / 120);
    for (let part = 1; part <= parts; part++) if (!clear(last[0] + (way[i][0] - last[0]) * part / parts, last[1] + (way[i][1] - last[1]) * part / parts)) return null;
  }
  return way;
}
function raiseWarband() {
  // The kind with the fewest bands out goes next, so that the player meets them all.
  const outOf = kind => warbands.out.filter(band => band.kind === kind).length;
  const kind = Object.keys(BANDS).filter(kind => BANDS[kind].open() && (kind !== "badger" || outOf(kind) < BADGERS_AT_ONCE)).sort((a, b) => outOf(a) - outOf(b) || Math.random() - .5)[0], plan = BANDS[kind];
  if (!plan) return;
  const points = kind === "badger" ? [] : campWays.flatMap(({ way }) => way).filter(({ x, y }) => threatAt(x, y) === plan.threat), near = points.filter(({ x, y }) => Math.hypot(x - king.x, y - king.y) < BAND_CROSSES);
  const from = kind === "badger" ? pickOne([...warCampsLeft(), stronghold]) : pickOne(near.length ? near : points);
  const spot = from && someSpot(from, (from.radius ?? 0) + 350, (from.radius ?? 0) + 700, (x, y) => threatAt(x, y) >= plan.threat && bandMayGo(x, y) && awayFromVillageAndView({ x, y }) && Math.hypot(x - king.x, y - king.y) >= 1000 &&
    Math.hypot(x - townHall.x, y - townHall.y) > plan.fromHome && !warbands.out.some(band => Math.hypot(band.x - x, band.y - y) < BAND_SPACING));
  const way = spot && warbandWay(spot, plan);
  if (!way) return;
  const [least, most] = plan.size;
  const count = kind === "badger" ? Math.min(least + warbands.beaten * 2, most) : least + Math.floor(Math.random() * (most - least + 1));
  const band = { warband: true, kind, ...spot, count, way, restUntil: 0 };
  warbands.out.push(band);
  fillBand(band, i => plan.roles[i % plan.roles.length], plan.level());
}
function fillBand(band, roleOf, level) {
  const { kind, x, y, count } = band;
  for (let i = 0; i < count; i++) {
    const site = { kind, role: roleOf(i), level, pack: band, number: i, x, y, respawnAt: Infinity };
    site.home = marchSpot(band, i);
    enemySites.push(site);
    spawnEnemy(site);
    combat.discovered.add(site);
  }
}
// They walk in a loose oval around the band's middle, which always keeps to open ground.
function marchSpot(band, number) {
  const angle = number * 2.4, away = 18 + 13 * Math.sqrt(number);
  const x = band.x + Math.cos(angle) * away * 1.25, y = band.y + Math.sin(angle) * away * .8;
  return canStand(x, y, 13) ? { x, y } : { x: band.x, y: band.y };
}
function updateWarbands(dt) {
  if (!WAR_LAND || stronghold.cleared || !settlements[0].cleared && !warbands.out.length && !firstBands()) return;
  warbands.dueAt ??= villageTime + BAND_EVERY / 2;
  if (villageTime >= warbands.dueAt && warbands.out.length < (settlements[0].cleared ? BANDS_AT_ONCE : firstBands() ? FIRST_BANDS : 0)) {
    const before = warbands.out.length;
    raiseWarband();
    warbands.dueAt = villageTime + (warbands.out.length > before ? BAND_EVERY : 1);
  }
  for (const band of warbands.out) {
    if (band.lesson) continue; // they wait where the goal leads
    const members = enemySites.filter(site => site.pack === band && site.enemy);
    if (members.some(({ enemy }) => enemy.target)) { band.restUntil = villageTime + WARBAND_REST; continue; }
    if (villageTime < band.restUntil) continue;
    if (!band.way.length) {
      band.way = warbandWay(band, BANDS[band.kind]) ?? [];
      band.restUntil = villageTime + (band.way.length ? WARBAND_REST : 1);
      continue;
    }
    const [x, y] = band.way[0], away = Math.hypot(x - band.x, y - band.y), step = Math.min(away, WARBAND_SPEED * dt);
    if (away > .5) { band.x += (x - band.x) / away * step; band.y += (y - band.y) / away * step; }
    if (step >= away - .5) band.way.shift();
    for (const site of members) site.enemy.home = site.home = marchSpot(band, site.number);
  }
}
// One of a band keeps its place in it. Nobody sees those far from the King, so they are simply put there.
function marchOn(enemy, dt) {
  const { home } = enemy, seen = Math.hypot(enemy.x - king.x, enemy.y - king.y) < 1500;
  if (!seen) { enemy.x = home.x; enemy.y = home.y; enemy.combatPath = null; return; }
  const away = Math.hypot(home.x - enemy.x, home.y - enemy.y);
  combatMove(enemy, home, dt, away > 60 ? ENEMY_KINDS[enemy.kind].chaseSpeed : WARBAND_SPEED * 1.1, 5);
}
// The tutorial's two small fights, each against the kind of enemy that one troop is best at. They wait a short walk from home, one
// after the other, and are gone for good once beaten. Numbers are guesses, to tune in play.
const STRAYS = {
  strayRats: { kind: "rat", count: 5, teaches: "swordsman" },
  strayRaccoons: { kind: "raccoon", count: 2, teaches: "spearman" },
};
const STRAY_NEAR = 650, STRAY_FAR = 1050;
let straysAt = 0;
const strayAhead = lesson => NEW_FIGHTS && tutorial && !openingProgress[lesson] && !settlements[0].cleared;
const strayBand = lesson => warbands.out.find(band => band.lesson === lesson);
function updateStrays() {
  if (!NEW_FIGHTS || !tutorial || villageTime < straysAt) return;
  straysAt = villageTime + 1;
  if (openingGuide.hidden && !openingDismissed) refreshOpeningGuide();
  const lesson = Object.keys(STRAYS).find(strayAhead);
  if (!lesson || !openingProgress.barracks || strayBand(lesson)) return;
  const { kind, count } = STRAYS[lesson];
  const spot = someSpot(townHall, STRAY_NEAR, STRAY_FAR, (x, y) => awayFromVillageAndView({ x, y }) && !combat.enemies.some(enemy => Math.hypot(enemy.x - x, enemy.y - y) < 350) &&
    !settlements.some(camp => !camp.cleared && Math.hypot(camp.x - x, camp.y - y) < camp.radius + 600) && findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 25 }, [x, y])?.length);
  if (!spot) return;
  const band = { warband: true, lesson, kind, ...spot, count, way: [], restUntil: 0 };
  warbands.out.push(band);
  fillBand(band, () => undefined, 1);
  refreshOpeningGuide();
}
// What a beaten band drops. Supplies still on the ground count as the village's, so two bands beaten together don't both bring the same.
function bandLoot({ supplies, loot }) {
  const { food, wood } = withLooseLoot();
  return { [food < wood ? "food" : "wood"]: supplies, ...loot };
}
function warbandDefeated(enemy) {
  const band = enemy.site.pack, name = band.kind[0].toUpperCase() + band.kind.slice(1);
  if (enemySites.some(site => site.pack === band && site.enemy)) return `${name} defeated.`;
  for (let i = enemySites.length - 1; i >= 0; i--) if (enemySites[i].pack === band) enemySites.splice(i, 1);
  warbands.out.splice(warbands.out.indexOf(band), 1);
  if (band.lesson) { markOpeningProgress(band.lesson); introduce(STRAYS[band.lesson].teaches, false, true); }
  if (band.kind === "badger") warbands.beaten++;
  warbands.dueAt = Math.max(warbands.dueAt, villageTime + BAND_EVERY / 2);
  spill(bandLoot(BANDS[band.kind]), enemy, true);
  return `${name}s beaten!`;
}

// New game plus: two sieges of the village. Each is announced minutes ahead, once enough main camps have fallen, so that the King can
// come home and lead the defense. The besiegers come from the weakest camp still standing and go for buildings, in bands that each pick
// their own. A building that is beaten down stops working until a villager repairs it, and nothing is lost for good. Beating all of them
// wins the reward. All numbers are guesses, to tune in play.
const SIEGES = [
  { after: 2, roles: { undefined: 9, archer: 3 }, sides: 1, loot: { food: 100, wood: 100, iron: 15 } },
  { after: 4, roles: { chieftain: 1, undefined: 13, shieldbearer: 4, archer: 6 }, sides: 2, loot: { food: 150, stone: 100, iron: 25 } },
].map(siege => ({ ...siege, count: Object.values(siege.roles).reduce((sum, count) => sum + count, 0) }));
const SIEGE_PAUSE = 40, SIEGE_WARNING = 180, SIEGE_BAND = 4; // seconds from the camp's fall to the news, and from the news to the attack
const RAID_KING_HOME = 700; // how far from the campfire the King still counts as home
const RAID_WALK = 6, RAID_LASTS = 120, RAID_GIVES_UP = 200, RAID_BREAKS = 6;
const BUILDING_HEALTH = 300, RAID_BLOW = 5, REPAIR_SECONDS = 20, VILLAGE_REACH = 600;
const TOWER_MOST = 4, TOWER_SECONDS = .75, TOWER_TOP = 92;
// `fought` counts the sieges so far. `coming` is one that has been announced: the camp, where its raiders appear, and when. `party` is
// one under way. `dueAt` is when the next one is announced, and `resumed` the seconds that were left when a saved village was closed.
const raid = { fought: 0, dueAt: null, resumed: null, coming: null, party: null };
const ways = new Map(); // the roads from the village to the camps
const raiders = () => combat.enemies.filter(enemy => enemy.site.raid && enemy.hp > 0);
const raidersNear = (reach = VILLAGE_REACH) => raid.party !== null && raiders().some(enemy => Math.hypot(enemy.x - clearing.x, enemy.y - clearing.y) < reach);
// The home guard meets raiders at any building, but doesn't follow them back toward their camp.
const atBuildings = enemy => constructionSites.some(site => site.kind !== "dock" && Math.hypot(enemy.x - site.x, enemy.y - site.y) < 170) &&
  !settlements.some(camp => !camp.cleared && Math.hypot(enemy.x - camp.x, enemy.y - camp.y) < camp.radius + 200);
const repairCost = site => Math.round((site.kind === "cottage" ? COTTAGE_COST : buildings.find(({ kind }) => kind === site.kind).cost).wood / (perks.has("walls") ? 4 : 2));

// Perks: after each main camp but the stronghold, the player picks one that lasts for this village. Rat camps give one for the
// village, and raccoon villages one for all warriors of a kind, never for a single warrior.
const PERKS = {
  militia: { camp: "rat", name: "Militia", text: "In a siege, up to 6 villagers fight. None die." },
  walls: { camp: "rat", name: "Sturdy walls", text: "Half the damage to buildings, half the repair cost." },
  towers: { camp: "rat", name: "Watchful towers", text: "Towers shoot 30% farther. Sieges are seen a minute sooner." },
  thorns: { camp: "raccoon", name: "Thorned armor", text: "Enemies lose 4 health when they hit a warrior." },
  piercing: { camp: "raccoon", name: "Piercing arrows", text: "Arrows also hit the enemy behind, for half." },
  strike: { camp: "raccoon", name: "First strike", text: "First hits do double. Ready again after 20 calm seconds." },
};
const perks = new Set();
const MILITIA_MOST = 6, MILITIA_REACH = 450, MILITIA_HEALTH = 60, MILITIA_ATTACK = 10;
const THORNS = 4, PIERCE_REACH = 90, PIERCE_WIDTH = 28, CALM_SECONDS = 20;
const siegeWarning = () => SIEGE_WARNING + (perks.has("towers") ? 60 : 0);
const towerRange = () => TOWER_RANGE * (perks.has("towers") ? 1.3 : 1);
// The kind of camp a perk is still owed for, if any.
const owedPerk = () => OLD_PLUS ? ["rat", "raccoon"].find(kind => mainCamps.filter(camp => camp.kind === kind && camp.cleared).length >
  [...perks].filter(perk => PERKS[perk].camp === kind).length) : undefined;
// Whether this hit is a warrior's first after a calm spell. Hitting or being hit starts the wait again.
function strikesFirst(fox) {
  const first = perks.has("strike") && villageTime - (fox.foughtAt ?? -Infinity) >= CALM_SECONDS;
  fox.foughtAt = villageTime;
  return first ? 2 : 1;
}
function pierce(arrow, struck) {
  const dx = struck.x - arrow.from.x, dy = struck.y - arrow.from.y, d = Math.hypot(dx, dy) || 1;
  const along = enemy => ((enemy.x - struck.x) * dx + (enemy.y - struck.y) * dy) / d;
  const beside = enemy => Math.abs((enemy.x - struck.x) * dy - (enemy.y - struck.y) * dx) / d;
  const behind = activeEnemies().filter(enemy => enemy !== struck && enemy.hp > 0 && !outOfReach(enemy, arrow.from) &&
    along(enemy) > 0 && along(enemy) < PIERCE_REACH && beside(enemy) < PIERCE_WIDTH).sort((a, b) => along(a) - along(b))[0];
  if (behind) hitEnemy(behind, arrow.attack, arrow.from, .5);
}
// The militia: villagers near the hall drop their work while raiders are in the village. Whoever is beaten walks to the
// campfire and is well again once the attack is over.
const militia = () => workers.filter(fox => fox.militia);
function updateMilitia(dt) {
  const group = militia(), foes = raidersNear() ? raiders().filter(enemy => !enemy.site.raid.leaving) : [];
  if (!foes.length || !perks.has("militia")) {
    for (const fox of group) standDown(fox);
    return;
  }
  const toHall = fox => Math.hypot(fox.x - clearing.x, fox.y - clearing.y);
  const free = workers.filter(fox => !fox.militia && !isWarrior(fox) && fox.assignment !== "training" && toHall(fox) < MILITIA_REACH);
  for (const fox of free.sort((a, b) => toHall(a) - toHall(b)).slice(0, MILITIA_MOST - group.length)) {
    if (fox.pendingOrder) { fox.pendingOrder.target.claimed = null; fox.pendingOrder = null; }
    releaseTask(fox);
    Object.assign(fox, { militia: true, hp: MILITIA_HEALTH, maxHp: MILITIA_HEALTH, attackAt: 0, combatPath: null });
    group.push(fox);
  }
  const fighting = group.filter(fox => fox.hp > 0);
  for (const fox of group) {
    if (fox.assignment === "training") { standDown(fox); continue; }
    const away = enemy => Math.hypot(enemy.x - fox.x, enemy.y - fox.y);
    const foe = fox.hp > 0 && foes.filter(enemy => enemy.hp > 0 && toHall(enemy) < MILITIA_REACH + 150).sort((a, b) => away(a) - away(b))[0];
    if (!foe) {
      const [x, y] = fox.parking;
      combatMove(fox, { x, y }, dt, WALK_SPEED, 6);
      continue;
    }
    const range = foe.radius + fox.radius + 8;
    combatMove(fox, meleePosition(fox, foe, fighting, range - 5), dt, WALK_SPEED * 1.3, 4);
    if (away(foe) > range || villageTime < fox.attackAt) continue;
    fox.facing = foe.x >= fox.x ? 1 : -1;
    fox.attackUntil = villageTime + SWING_SECONDS;
    fox.attackAt = villageTime + ATTACK_SECONDS + (Math.random() - .5) * .12;
    hitEnemy(foe, MILITIA_ATTACK + upgradePoints("swordsman", "weapon"), fox);
  }
  needsDraw = true;
}
function standDown(fox) {
  for (const field of ["militia", "hp", "maxHp", "combatPath", "attackUntil"]) delete fox[field];
  fox.step = fox.retryAt = 0;
  if (fox.load) startDelivery(fox, fox.load.resource, fox.load.amount);
  needsDraw = true;
}
// The camps attack in order of strength, and the nearer of two alike goes first.
const raidingCamp = () => mainCamps.filter(camp => !camp.cleared)
  .sort((a, b) => (a.level ?? 1) - (b.level ?? 1) || Math.hypot(a.x - townHall.x, a.y - townHall.y) - Math.hypot(b.x - townHall.x, b.y - townHall.y))[0];

// Finding the way to a far camp takes a moment, so it is done once.
function wayToCamp(camp) {
  if (!ways.has(camp)) {
    const front = [camp.x, camp.y + (camp.wall ? camp.wall.bottom + 70 : camp.radius * .6)];
    ways.set(camp, findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 14 }, front));
  }
  return ways.get(camp);
}
// Raiders appear on the way from their camp, RAID_WALK seconds from the village or farther, where the player can't see them appear.
function raidStart(camp) {
  const path = wayToCamp(camp);
  if (!path) return null;
  const speed = ENEMY_KINDS[camp.kind].chaseSpeed, wanted = VILLAGE_REACH * .6 + speed * RAID_WALK;
  let from = [clearing.x, clearing.y + 30], walked = 0, start = null;
  for (const to of path) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (let along = 0; along < length; along += 20) {
      const x = from[0] + (to[0] - from[0]) * along / length, y = from[1] + (to[1] - from[1]) * along / length;
      if (walked + along < wanted || !canStand(x, y, 14)) continue;
      start = { x, y, away: walked + along };
      if (!isVisible(start)) return start;
    }
    walked += length;
    from = to;
  }
  return start ?? { x: from[0], y: from[1], away: walked };
}
const SIEGE_HINT_SECONDS = 20;
const siegeLevel = camp => Math.max(1, (camp.level ?? 1) - 1);
const campName = camp => camp.kind[0].toUpperCase() + camp.kind.slice(1);
const siegeSides = ({ starts }) => [...new Set(starts.map(compassFromHall))].join(" and the ");
// The raiders come along the road from their camp. Those of a second side take the road from the camp most nearly across from it.
function announceSiege(seconds) {
  const siege = SIEGES[raid.fought], camp = raidingCamp(), start = raidStart(camp);
  if (!start) { raid.fought++; return; }
  const starts = [start], toward = spot => Math.atan2(spot.y - clearing.y, spot.x - clearing.x);
  if (siege.sides > 1) {
    const across = spot => Math.cos(toward(spot) - toward(start));
    const other = mainCamps.filter(other => other !== camp).map(raidStart).filter(Boolean).sort((a, b) => across(a) - across(b))[0];
    if (other && across(other) < .5) starts.push(other);
  }
  raid.coming = { camp, starts, since: villageTime, at: villageTime + seconds, reminded: seconds <= 60 };
  raid.dueAt = raid.resumed = null;
  const minutes = Math.round(seconds / 60);
  showBanner(`${siege.count} ${camp.kind}s are coming!`, `From the ${siegeSides(raid.coming)}, in ${minutes} minute${minutes === 1 ? "" : "s"}. Get your village ready.`);
  villageStatus.textContent = `${siege.count} ${camp.kind}s will attack your village from the ${siegeSides(raid.coming)}.`;
}
function startSiege() {
  const { camp } = raid.coming, { count, loot, roles } = SIEGES[raid.fought];
  const starts = raid.coming.starts.map(start => isVisible(start) ? raidStart(camp) ?? start : start); // the camera may have come closer since
  const party = { startedAt: villageTime, arrivedAt: null, leaving: false, broken: 0, count, loot, camp, kind: camp.kind };
  const bands = Array.from({ length: Math.ceil(count / SIEGE_BAND) }, (_, i) => ({ start: starts[i % starts.length], building: null, avoid: new Set() }));
  party.bands = bands;
  // Each role is spread over the bands, and the chieftain walks with the first.
  const line = Object.entries(roles).flatMap(([role, number]) => Array(number).fill(role === "undefined" ? undefined : role));
  for (let number = 0; number < count; number++) {
    const band = bands[number % bands.length], { start } = band;
    let spot = { x: start.x, y: start.y };
    for (let turn = 0; turn < 24; turn++) {
      const angle = turn * 2.4 + number, away = 14 + turn * 3 + number * 6;
      const x = start.x + Math.cos(angle) * away, y = start.y + Math.sin(angle) * away;
      if (canStand(x, y, 13) && landNumber(x, y) === landNumber(start.x, start.y)) { spot = { x, y }; break; }
    }
    const site = { kind: camp.kind, role: line[number], level: siegeLevel(camp), pack: party, raid: party, band, number, x: spot.x, y: spot.y, respawnAt: Infinity };
    site.enemy = addEnemy(camp.kind, spot, site);
    combat.discovered.add(site); // the warning puts them on the map
  }
  raid.party = party;
  raid.coming = null;
  raid.fought++;
}
function updateRaids() {
  if (!OLD_PLUS) return;
  const siege = SIEGES[raid.fought], camp = raidingCamp(), { party, coming } = raid;
  if (coming) {
    if (coming.camp.cleared) { raid.coming = null; raid.fought++; return; } // nobody is left there to come
    if (!coming.reminded && villageTime >= coming.at - 60) {
      coming.reminded = true;
      showNotice("One minute until the siege! Tap Defend at your campfire.");
    }
    if (villageTime >= coming.at) startSiege();
    return;
  }
  if (!party) {
    if (!siege || !camp) return;
    if (raid.resumed !== null) { announceSiege(raid.resumed); return; }
    if (mainCamps.filter(({ cleared }) => cleared).length < siege.after) return;
    raid.dueAt ??= villageTime + SIEGE_PAUSE;
    if (villageTime >= raid.dueAt && !inFight() && (!events.active || villageTime > raid.dueAt + 60) && !owedPerk() && !unlocked && !announcing() && !villageDialog.open) announceSiege(siegeWarning());
    return;
  }
  needsDraw = true;
  if (!raiders().length) { endSiege(); return; }
  if (!party.arrivedAt && raidersNear()) party.arrivedAt = villageTime;
  if (party.leaving) return;
  const over = party.broken >= RAID_BREAKS || party.arrivedAt && villageTime - party.arrivedAt >= RAID_LASTS || villageTime - party.startedAt >= RAID_GIVES_UP;
  if (!over) return;
  // They stay for a fight that is still on, unless they have broken all they came for or it drags on.
  if (party.broken < RAID_BREAKS && villageTime - party.startedAt < RAID_GIVES_UP * 1.5 && raiders().some(enemy => enemy.target)) return;
  for (const enemy of raiders()) enemy.target = null;
  party.leaving = true;
  party.leftAt = villageTime;
  showNotice("The raiders are leaving.");
}
function endSiege() {
  const { broken, leaving, loot, kind } = raid.party, repairs = broken ? `${broken} ${broken === 1 ? "building needs" : "buildings need"} repairs.` : "";
  raid.party = null;
  if (leaving) showBanner(`The ${kind}s are gone`, repairs || "Nothing was broken.");
  else {
    for (const [resource, amount] of Object.entries(loot)) resources[resource] += amount;
    updateResourceHud();
    showBanner("Your village held!", repairs || "Nothing was broken.", loot);
  }
  // Scratches mend by themselves. Only a building that was beaten down needs repairs.
  for (const site of constructionSites) if (!site.broken) site.hurt = 0;
  needsDraw = true;
}
// The card that counts down to a siege, and then counts the raiders left. It takes the goal's place meanwhile.
const siegeCard = document.querySelector("#siege-card");
let siegeShown = "";
// Who is coming, and later who is left: a picture of each kind with its number.
const siegeStrip = siegeCard.querySelector("#siege-foes");
const roleNames = { chieftain: "chieftain", undefined: "fighters", shieldbearer: "shield bearers", archer: "archers" };
function refreshSiegeStrip(kind, level, counts) {
  const key = kind + level;
  if (siegeStrip.dataset.key !== key) {
    siegeStrip.dataset.key = key;
    siegeStrip.replaceChildren(...Object.keys(roleNames).map(role => {
      const cell = document.createElement("span"), picture = document.createElement("canvas"), number = document.createElement("i");
      cell.dataset.role = role;
      const density = Math.min(window.devicePixelRatio || 1, 3), paint = (picture.width = picture.height = Math.round(80 * density), picture.getContext("2d"));
      const size = density * (role === "chieftain" ? .74 : 1.05);
      paint.translate(picture.width * .46, picture.height * .9);
      paint.scale(size, size);
      drawSettler(paint, { kind, level, role: role === "undefined" ? undefined : role, facing: 1, step: 0, hurtUntil: 0, attackUntil: 0 });
      cell.append(picture, number);
      return cell;
    }));
  }
  for (const cell of siegeStrip.children) {
    const count = counts[cell.dataset.role] ?? 0;
    cell.hidden = !count;
    if (cell.lastChild.textContent !== String(count)) {
      cell.lastChild.textContent = count;
      cell.title = `${count} ${roleNames[cell.dataset.role]}`;
    }
  }
  siegeStrip.setAttribute("aria-label", Object.keys(roleNames).filter(role => counts[role]).map(role => `${counts[role]} ${roleNames[role]}`).join(", "));
}
function refreshSiegeCard() {
  const { coming, party } = raid;
  siegeCard.hidden = !ruler || !coming && !party;
  if (siegeCard.hidden) return;
  const kind = coming ? coming.camp.kind : party.kind, counts = {};
  if (coming) Object.assign(counts, SIEGES[raid.fought].roles);
  else for (const { role } of raiders()) counts[role] = (counts[role] ?? 0) + 1;
  refreshSiegeStrip(kind, siegeLevel(coming?.camp ?? party.camp), counts);
  const left = coming ? Math.max(0, Math.ceil(coming.at - villageTime)) : raiders().length;
  const title = coming ? `${campName(coming.camp)} siege` : party.leaving ? "They are leaving" : "Defend the village!";
  const time = coming ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : `${left} left`;
  const home = Math.hypot(king.x - clearing.x, king.y - clearing.y) < RAID_KING_HOME;
  // The advice shows with the news and again in the last minute, so that the card stays small in between.
  const hint = !coming || left > 60 && villageTime - coming.since > SIEGE_HINT_SECONDS ? "" : `From the ${siegeSides(coming)}. ` + (!home ? "Bring your squad home." : combat.order === "defend" ? "Your squad is on guard." : !towers().length ? "Build a Tower, then tap Defend." : "Tap Defend at your campfire.");
  const shown = [title, time, hint].join("|");
  if (shown === siegeShown) return;
  siegeShown = shown;
  siegeCard.querySelector("strong").textContent = title;
  siegeCard.querySelector("b").textContent = time;
  siegeCard.querySelector("p").textContent = hint;
  siegeCard.querySelector("p").hidden = !hint;
}
const canBeRaided = site => site.progress === 1 && site.kind !== "dock"; // the Dock stands in the river
// Places around a building where a raider can stand and hit it.
function raidSpots(site) {
  const { left, right, top, bottom } = footprintBounds(site, site.footprint), spots = [], out = 15;
  for (let i = 0; i < 4; i++) {
    const x = left + (right - left) * (i + .5) / 4, y = top + (bottom - top) * (i + .5) / 4;
    spots.push([x, bottom + out], [x, top - out], [left - out, y], [right + out, y]);
  }
  return spots.filter(([x, y]) => canStand(x, y, 13)).map(([x, y]) => ({ x, y }));
}
// What a raider does while no warrior keeps it busy: walk to the building its band picked and beat on it, or go home.
function updateRaider(enemy, dt) {
  const { raid: party, band } = enemy.site, stats = ENEMY_KINDS[enemy.kind];
  const away = spot => Math.hypot(spot.x - enemy.x, spot.y - enemy.y);
  if (party.leaving) {
    combatMove(enemy, band.start, dt, stats.chaseSpeed, 20);
    if (away(band.start) < 60 || !isVisible(enemy) && villageTime - party.leftAt > 12 || villageTime - party.leftAt > 60) {
      combat.enemies.splice(combat.enemies.indexOf(enemy), 1);
      enemy.site.enemy = null;
    }
    return;
  }
  if (!band.building || !canBeRaided(band.building)) {
    const taken = site => party.bands.some(other => other !== band && other.building === site);
    band.building = constructionSites.filter(site => canBeRaided(site) && !band.avoid.has(site)).sort((a, b) => taken(a) - taken(b) || away(a) - away(b))[0] ?? null;
  }
  const site = band.building;
  if (!site) { // nothing to break, so they make a nuisance of themselves at the campfire
    const angle = enemy.site.number * 1.7;
    combatMove(enemy, { x: clearing.x + Math.cos(angle) * 90, y: clearing.y + Math.sin(angle) * 45 }, dt, stats.chaseSpeed, 8);
    return;
  }
  if (enemy.raidSite !== site) {
    const taken = raiders().filter(other => other !== enemy && other.raidSite === site).map(other => other.raidSpot);
    const spots = raidSpots(site).filter(spot => !taken.some(other => Math.hypot(other.x - spot.x, other.y - spot.y) < 20));
    if (!spots.length) { band.avoid.add(site); band.building = null; return; }
    enemy.raidSite = site;
    enemy.raidSpot = spots.sort((a, b) => away(a) - away(b))[0];
    enemy.combatPath = null;
    enemy.setOffAt = villageTime;
  }
  if (away(enemy.raidSpot) > 6) {
    combatMove(enemy, enemy.raidSpot, dt, stats.chaseSpeed, 5);
    if (villageTime < enemy.noWayUntil && villageTime - enemy.setOffAt > 4) { band.avoid.add(site); band.building = null; }
    if (away(enemy.raidSpot) > 6) return;
  }
  enemy.step = 0;
  enemy.facing = site.x >= enemy.x ? 1 : -1;
  if (villageTime < enemy.attackAt) return;
  const distance = away(site) || 1;
  enemy.aim = { x: (site.x - enemy.x) / distance, y: (site.y - enemy.y) / distance };
  enemy.attackUntil = villageTime + SWING_SECONDS;
  enemy.attackAt = villageTime + stats.interval;
  party.arrivedAt ??= villageTime;
  site.hurt = (site.hurt ?? 0) + RAID_BLOW * (perks.has("walls") ? .5 : 1);
  site.hurtUntil = villageTime + .12;
  if (site.hurt >= BUILDING_HEALTH) breakBuilding(site, party);
}
// A broken building counts as unfinished, so nothing can use it until it is repaired.
function breakBuilding(site, party) {
  Object.assign(site, { broken: true, repairPaid: false, progress: 0, claimed: null, blockedVersion: null });
  party.broken++;
  if (site.kind === "cottage") resources.capacity -= COTTAGE_ROOM;
  for (const fox of workers) if (fox.task?.target === site) { releaseTask(fox); fox.retryAt = 0; }
  site.progress = 0;
  if (villageDialog.open && !barracksPanel.hidden && selectedBarracks === site) showVillageTab(barracksTab);
  updateResourceHud();
  showNotice(`${site.name} broken! Repair: ${repairCost(site)} wood.`);
  needsDraw = true;
}
function finishRepair(site) {
  Object.assign(site, { broken: false, repairPaid: false, hurt: 0, progress: 1 });
  if (site.kind === "cottage") resources.capacity += COTTAGE_ROOM;
  for (const fox of workers) if (site.kind === "garden" && fox.workplace === site) fox.retryAt = 0;
  updateResourceHud();
  showNews(site.x, site.y - 60, site.name + " repaired");
}
// Villagers wait until the raiders are gone and there is wood for the repairs, which is paid when one sets off.
const canBeRepaired = site => !raid.party && (site.repairPaid || resources.wood >= repairCost(site));
function payForRepairs() {
  for (const site of constructionSites) {
    if (!site.broken || !site.claimed || site.repairPaid) continue;
    site.repairPaid = true;
    resources.wood -= repairCost(site);
    updateResourceHud();
  }
}
// Towers shoot at raiders with the archers' bows, so better bows help them too.
const towers = () => constructionSites.filter(site => site.kind === "tower");
function updateTowers() {
  if (!raid.party) return;
  const targets = raiders();
  for (const site of towers()) {
    if (site.progress !== 1 || villageTime < (site.shootAt ?? 0)) continue;
    const far = enemy => Math.hypot(enemy.x - site.x, enemy.y - site.y);
    const target = targets.filter(enemy => far(enemy) < towerRange()).sort((a, b) => far(a) - far(b))[0];
    if (!target) continue;
    site.shootAt = villageTime + TOWER_SECONDS;
    arrows.push({ x: site.x, y: site.y - TOWER_TOP, target, from: site, attack: attackOf("archer"), life: 2 });
  }
}
// The home guard: warriors who stay by the home campfire, whatever the squad is told, and take on raiders in the village.
const homeGuard = () => workers.filter(fox => isWarrior(fox) && fox.guard);
function changeHomeGuard(job, change) {
  // The nearest to home first.
  const home = fox => Math.hypot(fox.x - clearing.x, fox.y - clearing.y);
  const fox = workers.filter(fox => fox.assignment === job && Boolean(fox.guard) === change < 0 && !isAboard(fox)).sort((a, b) => home(a) - home(b))[0];
  if (!fox) return;
  fox.guard = change > 0;
  fox.combatPath = fox.opponent = null;
  refreshBarracks();
  needsDraw = true;
}
// Who marches with the King and who stays, under the bar that counts each kind: swordsmen on the left, archers on the right.
function refreshHomeGuard() {
  const panel = document.querySelector("#home-guard");
  panel.hidden = !OLD_PLUS || !workers.some(isWarrior);
  if (panel.hidden) return;
  for (const cell of panel.querySelectorAll("[data-guard]")) {
    const job = cell.dataset.guard, all = workers.filter(fox => fox.assignment === job).length;
    const guards = homeGuard().filter(fox => fox.assignment === job).length, [fewer, more] = cell.querySelectorAll("button");
    cell.querySelector("output").textContent = guards;
    fewer.disabled = !guards;
    more.disabled = guards === all;
    panel.querySelector(`[data-marching="${job}"]`).textContent = all - guards;
  }
}
for (const button of document.querySelectorAll("#home-guard button")) {
  button.addEventListener("click", () => changeHomeGuard(button.parentElement.dataset.guard, Number(button.dataset.change)));
}

function enemyName(enemy) {
  const name = kindName(enemy)[0].toUpperCase() + kindName(enemy).slice(1);
  return enemy.role ? name + " " + enemy.role : name;
}
function beginEnemyWindup(enemy, target, kind, duration, slam) {
  enemy.windup = { kind, target, started: villageTime, ends: villageTime + duration, slam };
  enemy.facing = target.x >= enemy.x ? 1 : -1;
  enemy.moveSpeed = 0;
  needsDraw = true;
}

const armorOf = unit => unit === king && HUNTING ? HUNTER_ARMOR : unit === king || unit.militia ? 0 : NEW_FIGHTS ? FIGHTERS[unit.assignment].defense : defenseOf(unit.assignment);
function applyEnemyStrike(enemy, target, fighters, attack = enemy.attack) {
  if (target !== king && !workers.includes(target)) return; // another blow felled them this same frame
  if (target.assignment === "archer") target.backUntil = villageTime + ARCHER_BACK_SECONDS;
  takeBlow(enemy, target, fighters, NEW_FIGHTS && isWarrior(target) ? hitDamage(attack, armorOf(target)) / toughnessOf(target.assignment) : hitDamage(attack, armorOf(target)));
}
function takeBlow(enemy, target, fighters, damage) {
  target.hp -= damage;
  target.hurtUntil = villageTime + .18;
  combat.lastBlowAt = villageTime;
  knockBack(target, enemy, 3);
  if (target === king) king.struckAt = villageTime;
  if (!NEW_FIGHTS || target === king) floatEvent(target.x, target.y - 70, "−" + Math.round(damage), "#ffe3da");
  if (isWarrior(target)) {
    target.foughtAt = villageTime;
    // With the new fights the goal says so, or the card for the wounded.
    if (!NEW_FIGHTS) explainOnce("hurt", "Your warriors are hurt", "Bring them to a campfire to heal.", "fire", { basic: true, still: () => !losses.homeAt && workers.some(fox => isWarrior(fox) && isHurt(fox) && !fox.rests) });
    if (perks.has("thorns") && enemy.hp > 0 && !shootsFrom(enemy)) {
      enemy.hp -= THORNS; enemy.hurtUntil = villageTime + .18;
      floatEvent(enemy.x, enemy.y - liftOf(enemy) - 55, "−" + THORNS, "#cfe6a4");
    }
  }
  if (target.hp > 0) return;
  enemy.target = null;
  if (target.militia) { target.hp = 0; target.combatPath = null; return; }
  if (target === king) {
    const { fire } = NEW_FIGHTS ? nearestOf(finishedBases(), king) : bases[0];
    king.x = NEW_FIGHTS ? fire.x : 1210; king.y = NEW_FIGHTS ? fire.y + 26 : 750; king.hp = king.maxHp; boat.walk = fallingBack = march = null; dropCampView();
    if (combat.order !== "defend") {
      for (const fox of fighters) if (!fox.guard) { fox.x = king.x - 20; fox.y = king.y; fox.combatPath = null; }
      setSquadOrder("retreat");
    }
    villageStatus.textContent = NEW_FIGHTS ? "Your King was knocked out and woke by a campfire" : "Your King fell and woke at home";
  } else {
    workers.splice(workers.indexOf(target), 1);
    animals.splice(animals.indexOf(target), 1);
    resources.population--;
    emptyPlaces.push(villageTime + MOURNING_SECONDS);
    if (NEW_FIGHTS && noteLoss(target, enemy)) return;
    // In the new fights the card for the wounded says what happens to them.
    if (!NEW_FIGHTS && !fallenExplained) {
      fallenExplained = true;
      showPopup("You lost a warrior", selfTraining.on ? "A new villager will move in soon and train by themselves." : "An untrained villager will move in soon. Train another warrior when you are ready.", "fox");
    }
    const camp = enemy.site.settlement;
    if (camp?.wall) camp.fallen = (camp.fallen ?? 0) + 1;
    updateResourceHud();
    villageStatus.textContent = NEW_FIGHTS ? "Warrior knocked out" : "Warrior died";
  }
  showNotice(villageStatus.textContent);
}

function setSquadOrder(order) {
  if (order !== "fight") combat.fightTarget = null;
  needsDraw = true;
  if (order === "defend" && combat.order !== "defend") guardedFire = nearestFire(king);
  combat.order = order;
  for (const button of document.querySelectorAll("[data-squad]")) {
    button.setAttribute("aria-pressed", button.dataset.squad === order);
  }
  fightButton.setAttribute("aria-pressed", order === "fight");
  if (order === "fight") villageStatus.textContent = "Squad attacking " + (combat.fightTarget?.kind || "enemy");
  else villageStatus.textContent = order === "retreat" ? "Squad retreating" : order === "defend" ? "Squad defending the campfire" : "Squad following";
}
function refreshFightAction() {
  const b = activeEnemies().filter(enemy => enemy.hp > 0)
    .sort((a,b) => Math.hypot(a.x-king.x,a.y-king.y)-Math.hypot(b.x-king.x,b.y-king.y))[0];
  const warning = slammingChieftain(), windup = warning?.windup;
  const label = windup ? windup.dodged ? "Dodging" : "Dodge! <kbd>F</kbd>" : `Fight ${b ? kindName(b) : "boar"} <kbd>F</kbd>`;
  if (fightButton.innerHTML !== label) fightButton.innerHTML = label;
  fightButton.classList.toggle("dodge", Boolean(windup));
  if (warning) fightButton.style.setProperty("--dodge-time-left", `${100 * (1 - windupProgress(warning))}%`);
  fightButton.hidden = !ruler || flight.airborne || boat.aboard || !b || b.hp <= 0 || !!placement || !help.hidden ||
    !buildMenu.hidden || villageDialog.open || (villageDialog.open && !barracksPanel.hidden) ||
    !windup && Math.hypot(king.x-b.x, king.y-b.y) > FIGHT_COMMAND_RANGE;
}
function fightBoar(target = null) {
  if (flight.airborne) { refuse("Land to give orders"); return; }
  if (boat.aboard) { refuse("Step off the boat first"); return; }
  refreshFightAction();
  const enemy = target && activeEnemies().includes(target) && target.hp > 0
    ? target : activeEnemies().filter(item => item.hp > 0)
      .sort((a,b) => Math.hypot(a.x-king.x,a.y-king.y)-Math.hypot(b.x-king.x,b.y-king.y))[0];
  if (!enemy) return;
  const away = Math.hypot(enemy.x - king.x, enemy.y - king.y);
  if (!target && (away > FIGHT_COMMAND_RANGE || fightButton.hidden)) return;
  if (!workers.some(isWarrior)) {
    refuse("Train a warrior first");
    return;
  }
  if (enemy.kind === "hawk" && !workers.some(fox => fox.assignment === "archer")) {
    showNotice("Only archers can hit hawks.");
    return;
  }
  // From farther away the order would end at once.
  const camp = enemy.site.settlement;
  if (away > FIGHT_DISENGAGE_RANGE && !(camp && Math.hypot(camp.x - king.x, camp.y - king.y) < camp.radius + FIGHT_DISENGAGE_RANGE)) {
    refuse("Walk closer to attack");
    return;
  }
  combat.fightTarget = enemy;
  fallingBack = null;
  setSquadOrder("fight");
  // A fresh route lets warriors react immediately to a new command.
  for (const fox of workers.filter(isWarrior)) { fox.combatPath = fox.opponent = null; fox.backUntil = fox.noWayUntil = 0; }
  needsDraw = true;
}
const healRate = unit => unit.owes ? SLOW_HEAL_PER_SECOND : TOWN_HEAL_PER_SECOND;
function healWarriorsAtTownHall(dt) {
  const disturbed = raidersNear(); // nobody rests at the home campfire while raiders are in the village
  const eligible = [king, ...workers.filter(isWarrior)].filter(unit => inClearing(unit) && !(disturbed && nearestFire(unit) === clearing) && !(unit === king && flight.airborne));
  const wounded = eligible.filter(unit => unit.hp < unit.maxHp);
  const wasActive = healingDisplay.active;
  for (const unit of [king, ...workers.filter(isWarrior)]) unit.healing = false;
  if (wounded.length) {
    healingDisplay.fires = [...new Set(wounded.map(nearestFire))];
    const remaining = Math.max(...wounded.map(unit => (unit.maxHp-unit.hp)/healRate(unit)));
    if (!wasActive) healingDisplay.initialRemaining = remaining;
    healingDisplay.initialRemaining = Math.max(healingDisplay.initialRemaining, remaining);
    for (const unit of wounded) {
      unit.hp = Math.min(unit.maxHp, unit.hp + healRate(unit)*dt);
      unit.healing = unit.hp < unit.maxHp;
    }
    const stillHurt = eligible.filter(unit => unit.hp < unit.maxHp);
    if (stillHurt.length) {
      const left = Math.max(...stillHurt.map(unit => (unit.maxHp-unit.hp)/healRate(unit)));
      healingDisplay.progress = clamp(1-left/healingDisplay.initialRemaining,0,1);
      healingDisplay.active = true;
    } else {
      healingDisplay.active = false; healingDisplay.progress = 1; healingDisplay.completedAt = villageTime;
    }
    needsDraw = true;
  } else if (wasActive) {
    // Leaving the clearing doesn't count as finishing a heal.
    healingDisplay.active = false;
    healingDisplay.completedAt = -Infinity;
    needsDraw = true;
  }
  // All warriors inside the clearing share the visual pulse while anyone heals.
  if (healingDisplay.active) {
    for (const fox of eligible) if (isWarrior(fox)) fox.healing = true;
  }
  if (villageTime - healingDisplay.completedAt < 3) needsDraw = true;
  if ((openingProgress.boar || openingProgress.strayRats) && !inFight() && ![king, ...workers.filter(isWarrior)].some(isHurt)) markOpeningProgress("healed");
}

function landingSpot() {
  for (let r = 0; r <= 48; r += 12) {
    for (let i = 0; i < (r ? 12 : 1); i++) {
      const x = king.x + Math.cos(i * Math.PI / 6) * r, y = king.y + Math.sin(i * Math.PI / 6) * r;
      if (canStand(x, y, king.radius) && findFoxPath({ ...king, x, y }, [clearing.x, clearing.y + 30])) return { x, y };
    }
  }
  return null;
}
function toggleFlight() {
  if (king.kind !== "owl" || placement || boat.aboard) return;
  if (flight.airborne) {
    if (flight.landing) return;
    flight.landing = landingSpot();
    if (!flight.landing) refuse("No clear ground here");
    return;
  }
  const wait = flyWait();
  if (wait > 0) {
    refuse(villageTime < flight.readyAt ? `Fly again in ${Math.ceil(wait)}s` : "Too shaken to fly yet");
    return;
  }
  if (combat.order === "fight") setSquadOrder("follow");
  boat.walk = null;
  Object.assign(flight, { airborne: true, landing: null, vx: 0, vy: 0, perch: { x: king.x, y: king.y }, range: flyRange(), edgeNoticed: false });
  king.step = 0;
  needsDraw = true;
}
function updateFlight(dt, inputX, inputY) {
  needsDraw = true;
  if (flight.landing) {
    const ease = Math.min(1, dt * 9);
    king.x += (flight.landing.x - king.x) * ease;
    king.y += (flight.landing.y - king.y) * ease;
    flight.height = Math.max(0, flight.height - dt / .4);
    if (!flight.height) {
      Object.assign(king, flight.landing);
      Object.assign(flight, { airborne: false, landing: null, perch: null, range: 0, readyAt: villageTime + flyCooldown() });
    }
    return;
  }
  flight.height = Math.min(1, flight.height + dt / .45);
  // Ease toward the chosen direction, so he glides into and out of each move.
  const ease = 1 - Math.exp(-FLY_EASE * dt), reach = Math.max(1, Math.hypot(inputX, inputY));
  flight.vx += (inputX / reach * FLY_SPEED - flight.vx) * ease;
  flight.vy += (inputY / reach * FLY_SPEED - flight.vy) * ease;
  const { perch, range } = flight;
  if (range !== null) {
    // Near the edge of his range, outward speed fades to nothing and then turns into a drift back.
    const dx = king.x - perch.x, dy = king.y - perch.y, distance = Math.hypot(dx, dy) || 1;
    const outward = (flight.vx * dx + flight.vy * dy) / distance;
    const allowed = FLY_SPEED * clamp((range - distance) / FLY_EDGE, -.35, 1);
    if (outward > allowed) {
      flight.vx -= (outward - allowed) * dx / distance;
      flight.vy -= (outward - allowed) * dy / distance;
      if (distance > range - 25 && !flight.edgeNoticed) {
        flight.edgeNoticed = true;
        showNotice("As far as he can fly.");
      }
    }
  }
  king.x = clamp(king.x + flight.vx * dt, WORLD.left + king.radius, WORLD.right - king.radius);
  king.y = clamp(king.y + flight.vy * dt, WORLD.top + king.radius, WORLD.bottom - king.radius);
  if (Math.abs(flight.vx) > 8) king.facing = Math.sign(flight.vx);
}
function refreshFlyAction() {
  flyButton.hidden = king.kind !== "owl" || !ruler || boat.aboard || !!placement || !help.hidden || !buildMenu.hidden ||
    villageDialog.open;
  if (flyButton.hidden) return;
  const seconds = flight.airborne ? 0 : Math.ceil(flyWait());
  const label = flight.airborne ? "Land" : seconds ? `Fly in ${seconds}s` : "Fly";
  flyButton.disabled = seconds > 0;
  if (flyButton.dataset.label !== label) {
    flyButton.dataset.label = label;
    flyButton.innerHTML = label + (seconds ? "" : " <kbd>Q</kbd>");
    flyButton.setAttribute("aria-pressed", String(flight.airborne));
  }
}
flyButton.addEventListener("click", toggleFlight);

// Where the boat waits at its Dock: just past the end of the deck.
function mooring() {
  const { dock } = boat, stream = dockStream(dock);
  return stream ? { x: dock.x + streamDeck(dock.facing) * BUILDING_SCALE, y: stream.y(dock.x) + (dock.facing === "down" ? 14 : -14) } : { x: riverX(dock.y) + dock.side * 12, y: dock.y };
}
const atMooring = () => Math.hypot(boat.x - mooring().x, boat.y - mooring().y) < 5;
// How far to the side of the hut the deck lies.
const streamDeck = facing => facing === "up" ? 24 : 0;
const streamAt = ({ x, y }) => streams.filter(stream => stream.has(x)).sort((a, b) => Math.abs(a.y(x) - y) - Math.abs(b.y(x) - y))[0];
const dockStream = dock => dock.facing ? streamAt(dock) : null;
// The closest place to a spot where a boat floats, clear of the banks.
function nearestWater(x, y) {
  x = clamp(x, WORLD.left + 60, WORLD.right - 60);
  y = clamp(y, WORLD.top + 60, WORLD.bottom - 60);
  const room = RIVER_HALF_WIDTH - BOAT_MARGIN;
  let best = { x: clamp(x, riverX(y) - room, riverX(y) + room), y }, shortest = Math.abs(best.x - x);
  for (const stream of streams) {
    const inside = stream.side > 0 ? Math.max(x, stream.start) : Math.min(x, stream.start);
    const reach = stream.reach(inside, -BOAT_MARGIN), middle = stream.y(inside);
    const spot = { x: inside, y: clamp(y, middle - reach, middle + reach) };
    const distance = Math.hypot(spot.x - x, spot.y - y);
    if (distance < shortest) { best = spot; shortest = distance; }
  }
  return best;
}
const onRiver = ({ x, y }) => Math.abs(x - riverX(y)) <= RIVER_HALF_WIDTH - BOAT_MARGIN + 1;

// The King's way back to the boat: to the bank that is the shortest way for him, where he boards at once. Warriors still on their way leap in as they come near.
function walkToBoat() {
  const spots = [];
  for (let distance = 0; distance <= LANDING_REACH; distance += 14) {
    for (let turn = 0; turn < 16; turn++) {
      const x = boat.x + Math.cos(turn * Math.PI / 8) * distance, y = boat.y + Math.sin(turn * Math.PI / 8) * distance;
      if (!canStand(x, y, king.radius) || spots.some(([otherX, otherY]) => Math.hypot(otherX - x, otherY - y) < 60)) continue;
      spots.push([x, y]);
    }
  }
  // Beside the boat, the nearest spot can lie across the water, a long way around by a bridge.
  const detour = ([x, y]) => Math.hypot(x - king.x, y - king.y) + Math.hypot(x - boat.x, y - boat.y) + (clearSegment([king.x, king.y], [x, y], king.radius) ? 0 : 400);
  if (nearBoat()) spots.sort((a, b) => detour(a) - detour(b));
  for (const spot of spots) {
    if (Math.hypot(spot[0] - king.x, spot[1] - king.y) > 400 && walledIn(spot, king.radius)) continue;
    const path = findFoxPath(king, spot);
    if (!path) continue;
    boat.walk = { path, spot, version: terrainVersion };
    if (combat.order === "fight") setSquadOrder("follow");
    return;
  }
  showNotice("No way to the boat from here.");
}
// Falling back: the King leads the squad to the nearest campfire on his own, until the player steers him.
const fallBackButton = document.querySelector("#fall-back");
let fallingBack = null;
// Back to a camp that has beaten the player, the King and his squad can walk by themselves. Nobody bothers them on the way, and they bother
// nobody, so that only the player stops the walk. They step out a little, and stop short of the camp, where it can be scouted.
let march = null;
const MARCH_PACE = 1.25, MARCH_STOPS = 500, MARCH_STUCK = .6, MARCH_TRIES = 5;
const campsToRetry = () => settlements.filter(camp => camp.tried && !camp.cleared);
const canMarch = () => NEW_FIGHTS && Boolean(ruler) && !inFight() && !flight.airborne && !boat.aboard && !placement;
function marchPath(camp) {
  // To the side of the camp that faces him, or else to whichever can be reached.
  const { half, top, bottom } = campEdges(camp), out = MARCH_STOPS - 60, away = ([x, y]) => Math.hypot(x - king.x, y - king.y);
  const sides = [[0, bottom + out], [half + out, (top + bottom) / 2], [-half - out, (top + bottom) / 2], [0, top - out]].map(([dx, dy]) => [camp.x + dx, camp.y + dy]);
  const path = sides.filter(spot => canStand(...spot, king.radius)).sort((a, b) => away(a) - away(b)).reduce((found, spot) => found ?? findFoxPath(king, spot), null);
  return path ?? findFoxPath(king, [camp.x, camp.y + bottom + 60]);
}
function startMarch(camp) {
  if (!canMarch()) return;
  const path = marchPath(camp);
  if (!path) { showNotice("There is no way there on foot."); return; }
  clearInput();
  boat.walk = fallingBack = null;
  if (scout.camp) stopScouting();
  if (combat.order !== "follow") setSquadOrder("follow");
  combat.skirmish = null;
  march = { camp, path, pace: MARCH_PACE, movedAt: villageTime, tries: 0, x: king.x, y: king.y };
  showNotice(`Walking to the ${camp.name}. ${TOUCH ? "Drag" : "Move"} to stop.`);
}
function followMarch(dt) {
  const { camp, path } = march;
  if (camp.cleared || !path.length || kingToCamp(camp) < MARCH_STOPS) { king.step = 0; march = null; return; }
  walkAlong(march, dt);
  if (Math.hypot(king.x - march.x, king.y - march.y) > 10) Object.assign(march, { x: king.x, y: king.y, movedAt: villageTime, tries: 0 });
  else if (villageTime - march.movedAt > MARCH_STUCK) {
    // Something new stands in the way.
    march.path = marchPath(camp) ?? march.path;
    march.movedAt = villageTime;
    if (++march.tries > MARCH_TRIES) march = null;
  }
}
// After a lost fight a button by the campfire offers the same walk, once the cards about the wounded and the squad are closed. It is gone
// when the King leaves for anywhere; the full map keeps its own.
const walkBackButton = document.querySelector("#walk-back"), WALK_BACK_RANGE = 600;
const walkBack = { camp: null, seen: false };
function offerWalkBack(camp) { walkBack.camp = camp; walkBack.seen = false; }
function refreshWalkBack() {
  const { camp } = walkBack;
  if (camp?.cleared) walkBack.camp = null;
  const near = camp && finishedBases().some(({ fire }) => Math.hypot(king.x - fire.x, king.y - fire.y) < WALK_BACK_RANGE);
  if (walkBack.seen && !near) walkBack.camp = null;
  walkBackButton.hidden = !walkBack.camp || !near || !canMarch() || Boolean(march) || Boolean(scout.camp) || !healCard.hidden || Boolean(unlocked) || !help.hidden || !buildMenu.hidden || villageDialog.open || !upgradeTray.hidden;
  if (walkBackButton.hidden) return;
  walkBack.seen = true;
  // Whoever still rests stays behind.
  const resting = workers.filter(fox => isWarrior(fox) && fox.rests && isHurt(fox)).length, note = resting ? `${resting} still healing` : `to the ${camp.name}`;
  const small = walkBackButton.querySelector("small");
  if (small.textContent !== note) small.textContent = note;
  walkBackButton.disabled = !workers.some(fox => isWarrior(fox) && !fox.guard && !(fox.rests && isHurt(fox))); // the King doesn't go alone
}
walkBackButton.addEventListener("click", () => { if (walkBack.camp) startMarch(walkBack.camp); });
const lostFight = () => settlements.find(camp => camp.halved && !camp.cleared && alarmed(camp));
function fallBack() {
  const { x, y } = nearestFire(king), path = findFoxPath(king, [x, y + 40]);
  setSquadOrder("retreat");
  showNotice("Falling back. Beaten enemies stay beaten.");
  if (!path) return; // the player leads the way
  boat.walk = null;
  fallingBack = { path, version: terrainVersion };
}
function followFallBack(dt) {
  if (fallingBack.version !== terrainVersion) {
    const { x, y } = nearestFire(king), path = findFoxPath(king, [x, y + 40]);
    if (!path) { fallingBack = null; return; }
    fallingBack = { path, version: terrainVersion };
  }
  walkAlong(fallingBack, dt);
  if (fallingBack.path.length) return;
  king.step = 0;
  fallingBack = null;
  setSquadOrder("follow");
}
fallBackButton.addEventListener("click", fallBack);
function refreshFallBack() {
  fallBackButton.hidden = !ruler || flight.airborne || boat.aboard || Boolean(fallingBack) || combat.order === "retreat" || !workers.some(isWarrior) ||
    !lostFight() || !help.hidden || !buildMenu.hidden || villageDialog.open;
}
function followWalkToBoat(dt) {
  const { walk: trip } = boat;
  if (trip.version !== terrainVersion) { walkToBoat(); if (boat.walk === trip) boat.walk = null; return; }
  walkAlong(trip, dt);
  if (trip.path.length) return;
  king.step = 0;
  boardBoat();
}
function walkAlong(trip, dt) {
  straightenPath(king, trip.path);
  let left = WALK_SPEED * (trip.pace ?? 1) * dt;
  while (left > 0 && trip.path.length) {
    const [x, y] = trip.path[0], distance = Math.hypot(x - king.x, y - king.y), step = Math.min(left, distance);
    if (distance) {
      kingHeading = { x: (x - king.x) / distance, y: (y - king.y) / distance };
      const { x: fromX, y: fromY } = king;
      walk(king, kingHeading.x * step, kingHeading.y * step);
      // A corner of a bank or a rock can stop him on a way that is otherwise open, so he steps past it.
      if (step > .5 && king.x === fromX && king.y === fromY) {
        const past = [6, 10, 14, 18].map(far => [fromX + kingHeading.x * far, fromY + kingHeading.y * far]).find(spot => canStand(...spot, king.radius));
        if (past) [king.x, king.y] = past;
      }
    }
    if (step === distance) trip.path.shift();
    left -= step || .01;
  }
}

// Warriors near enough to climb aboard. Those told to defend stay to guard the town hall.
const readyToBoard = () => combat.order === "defend" ? [] : workers.filter(fox => isWarrior(fox) && !fox.guard && !fox.raft &&
  Math.min(Math.hypot(fox.x - boat.perch.x, fox.y - boat.perch.y), Math.hypot(fox.x - boat.x, fox.y - boat.y)) <= BOARDING_REACH);
function takeAboard(crew) {
  for (const fox of crew) {
    let raft = boat.rafts.find(item => workers.filter(other => other.raft === item).length < RAFT_ROOM);
    if (!raft) {
      const last = boat.rafts.at(-1) ?? boat;
      raft = { kind: "raft", ...nearestWater(last.x - Math.cos(boat.angle) * RAFT_GAP, last.y - Math.sin(boat.angle) * RAFT_GAP), angle: boat.angle };
      boat.rafts.push(raft);
    }
    fox.combatPath = null; fox.step = fox.hopHeight = fox.hopPhase = fox.backUntil = 0;
    leapFrom(fox, fox.x, fox.y);
    fox.raft = raft;
  }
}
const leapFrom = (unit, x, y) => { unit.leap = { x, y, at: villageTime }; };
function boardBoat() {
  boat.walk = null;
  if (combat.order === "fight") setSquadOrder("follow");
  boat.perch = { x: king.x, y: king.y };
  boat.aboard = true;
  boat.vx = boat.vy = 0;
  for (const fox of workers) fox.raft = null;
  const crew = readyToBoard();
  boat.rafts.length = Math.min(boat.rafts.length, Math.ceil(crew.length / RAFT_ROOM));
  takeAboard(crew);
  const ashore = workers.filter(fox => isWarrior(fox) && !fox.guard && !fox.raft).length;
  if (ashore && combat.order === "defend") showNotice("Warriors stay here. Tap Follow to bring them.");
  else if (ashore) showNotice(`${ashore} ${ashore === 1 ? "warrior is" : "warriors are"} too far away to board.`);
  leapFrom(king, king.x, king.y);
  king.step = 0;
  carryPassengers();
  villageStatus.textContent = "Aboard the boat";
}
function carryPassengers() {
  king.x = boat.x; king.y = boat.y;
  for (const fox of workers) if (fox.raft) { fox.x = fox.raft.x; fox.y = fox.raft.y; }
}

// Dry ground beside the boat, preferably in the direction the King is heading.
function landingBeside(direction) {
  const spots = [];
  for (let distance = 20; distance <= LANDING_REACH; distance += 10) {
    for (let turn = 0; turn < 24; turn++) {
      const across = Math.cos(turn * Math.PI / 12), down = Math.sin(turn * Math.PI / 12);
      const x = boat.x + across * distance, y = boat.y + down * distance;
      if (!canStand(x, y, king.radius + 4) || inStream(x, y, 6) || inRiver(x, y)) continue;
      spots.push({ x, y, score: distance - 60 * (across * direction.x + down * direction.y) });
    }
  }
  return spots.sort((a, b) => a.score - b.score).slice(0, 12).find(({ x, y }) => !walledIn([x, y], king.radius));
}
function stepOffBoat(direction = kingHeading) {
  const spot = landingBeside(direction);
  boat.sailingHome = false;
  if (!spot) { refuse("Steer closer to a bank"); return; }
  boat.aboard = false;
  boat.vx = boat.vy = 0;
  const taken = [spot];
  const land = (unit, x, y) => { leapFrom(unit, unit.x, unit.y); unit.x = x; unit.y = y; };
  land(king, spot.x, spot.y);
  for (const fox of workers) {
    if (!fox.raft) continue;
    fox.raft = null;
    let place = spot;
    search: for (let distance = 26; distance <= 130; distance += 13) {
      for (let turn = 0; turn < 12; turn++) {
        const x = spot.x + Math.cos(turn * Math.PI / 6) * distance, y = spot.y + Math.sin(turn * Math.PI / 6) * distance;
        if (taken.some(other => Math.hypot(other.x - x, other.y - y) < 24) || inStream(x, y) ||
            !canStand(x, y, fox.radius) || !clearSegment([spot.x, spot.y], [x, y], fox.radius)) continue;
        place = { x, y };
        break search;
      }
    }
    taken.push(place);
    land(fox, place.x, place.y);
    fox.combatPath = null;
  }
  villageStatus.textContent = "Ashore";
  needsDraw = true;
}

// Along a stream to the river, along the river, and up another stream if the Dock is on one.
function headingHome() {
  const berth = mooring(), home = dockStream(boat.dock), stream = onRiver(boat) ? null : streamAt(boat);
  const straight = () => ({ x: berth.x - boat.x, y: berth.y - boat.y, left: Math.hypot(berth.x - boat.x, berth.y - boat.y) });
  const alongStream = (stream, way) => ({ x: way * 70, y: stream.y(boat.x + way * 70) - boat.y, left: Infinity });
  if (stream && stream !== home) return alongStream(stream, -stream.side);
  if (home && (stream || Math.abs(boat.y - home.y(home.start)) < 40)) {
    return Math.abs(berth.x - boat.x) < 90 ? straight() : alongStream(home, Math.sign(berth.x - boat.x));
  }
  const away = (home ? home.y(home.start) : berth.y) - boat.y;
  if (!home && Math.abs(away) <= 90) return straight();
  const y = boat.y + Math.sign(away) * Math.min(70, Math.abs(away));
  return { x: riverX(y) - boat.x, y: y - boat.y, left: Infinity };
}
function sailBoat(dt, x, y) {
  needsDraw = true;
  let pace = Math.min(1, Math.hypot(x, y));
  if (pace) boat.sailingHome = false;
  if (boat.sailingHome) {
    const home = headingHome();
    if (home.left < 16) {
      Object.assign(boat, mooring());
      carryPassengers();
      const { side, facing } = boat.dock;
      stepOffBoat(facing ? { x: 0, y: facing === "up" ? 2 : -2 } : { x: side * 2, y: 0 });
      return;
    }
    ({ x, y } = home);
    pace = clamp(home.left / 120, .2, 1);
  }
  const length = Math.hypot(x, y) || 1, ease = 1 - Math.exp(-(pace ? 4 : 2.2) * dt);
  boat.vx += (x / length * BOAT_SPEED * pace - boat.vx) * ease;
  boat.vy += (y / length * BOAT_SPEED * pace - boat.vy) * ease;
  const from = { x: boat.x, y: boat.y };
  Object.assign(boat, nearestWater(boat.x + boat.vx * dt, boat.y + boat.vy * dt));
  const dx = boat.x - from.x, dy = boat.y - from.y;
  if (Math.hypot(dx, dy) > .4) {
    const turn = Math.atan2(dy, dx) - boat.angle;
    boat.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-7 * dt));
    if (Math.abs(dx) > .4) king.facing = Math.sign(dx);
  }
  // Each raft is pulled along by the one in front.
  let front = boat;
  for (const raft of boat.rafts) {
    const distance = Math.hypot(front.x - raft.x, front.y - raft.y);
    if (distance > RAFT_GAP) {
      const pull = (distance - RAFT_GAP) / distance;
      raft.angle = Math.atan2(front.y - raft.y, front.x - raft.x);
      Object.assign(raft, nearestWater(raft.x + (front.x - raft.x) * pull, raft.y + (front.y - raft.y) * pull));
    }
    front = raft;
  }
  // Whoever was late climbs aboard while the boat is still near the bank, and so do warriors it comes back for.
  takeAboard(workers.some(fox => isWarrior(fox) && !fox.raft) ? readyToBoard().filter(fox => Math.hypot(fox.x - boat.x, fox.y - boat.y) <= BOARDING_REACH) : []);
  carryPassengers();
  for (const fox of workers) if (fox.raft) fox.facing = king.facing;
  collectFloats();
}

// Supplies floating on the rivers, for whoever sails past. There is one in every stretch of FLOAT_GAP, and once collected
// another drifts in somewhere else along the same stretch. Those farther from home hold more. The numbers are guesses, to tune in play.
const FLOAT_GAP = 1200, FLOAT_REACH = 80, FLOAT_RETURN = 300, FLOAT_NOTICE_RANGE = 260;
const FLOAT_LOADS = [["wood", 40], ["wood", 40], ["wood", 40], ["stone", 25], ["food", 20]], FLOAT_EXTRA = 10; // more for each threat level
const floatStretches = [];
if (!NEW_FIGHTS) for (let from = WORLD.top + 100; from + FLOAT_GAP <= WORLD.bottom - 100; from += FLOAT_GAP) floatStretches.push({ from });
for (const stream of streams) {
  const length = Math.abs((stream.side > 0 ? WORLD.right : WORLD.left) - stream.start) - 100;
  for (let from = 250; from + FLOAT_GAP <= length; from += FLOAT_GAP) floatStretches.push({ stream, from });
}
// `turn` counts how often the supplies in a stretch have been collected. It picks the next place and load.
const floats = floatStretches.map((stretch, number) => placeFloat({ ...stretch, number, turn: 0, backAt: 0 }));
let floatsNoticed = false;
function placeFloat(item) {
  const { stream, from, number, turn } = item;
  for (let attempt = 0; attempt < 12; attempt++) {
    const along = from + chance(number, turn * 12 + attempt, 100) * FLOAT_GAP, across = (chance(number, turn, 101) - .5) * .9;
    const x = stream ? stream.start + stream.side * along : riverX(along) + across * RIVER_HALF_WIDTH;
    const y = stream ? stream.y(x) + across * STREAM_HALF_WIDTH : along;
    Object.assign(item, { x: Math.round(x), y: Math.round(y) });
    if (!allBridges.some(({ left, right, top, bottom }) => x > left - 60 && x < right + 60 && y > top - 60 && y < bottom + 60)) break;
  }
  const [resource, amount] = FLOAT_LOADS[Math.floor(chance(number, turn, 102) * FLOAT_LOADS.length)];
  return Object.assign(item, { resource, amount: amount + FLOAT_EXTRA * (threatAt(item.x, item.y) - 1) });
}
const floatsShown = () => floats.filter(item => villageTime >= item.backAt);
function collectFloats() {
  for (const item of floatsShown()) {
    if (Math.hypot(item.x - boat.x, item.y - boat.y) > FLOAT_REACH) continue;
    resources[item.resource] += item.amount;
    floatLoot(item.x, item.y - 40, item.resource, item.amount);
    villageStatus.textContent = `Collected ${item.amount} ${item.resource}`;
    item.turn++;
    item.backAt = villageTime + FLOAT_RETURN;
    placeFloat(item);
    updateResourceHud();
  }
}
// Said once, when a King without a boat first comes near some. Not before the first camp, as the opening has enough to say.
function noticeFloats() {
  if (floatsNoticed || boat.dock || !openingProgress.ratCamp || inFight() ||
    !floatsShown().some(item => Math.hypot(item.x - king.x, item.y - king.y) < FLOAT_NOTICE_RANGE)) return;
  floatsNoticed = true;
  showNotice("Supplies afloat! Build a Dock.");
}

const nearBoat = () => Math.hypot(boat.x - king.x, boat.y - king.y) < LANDING_REACH + 60;
const setLabel = (button, label, key) => {
  if (button.dataset.label === label) return;
  button.dataset.label = label;
  button.innerHTML = `${label} <kbd>${key}</kbd>`;
};
function refreshBoatActions() {
  const busy = !ruler || !boat.dock || flight.airborne || placement || !help.hidden || !buildMenu.hidden || villageDialog.open;
  // A boat resting at its Dock needs no button until the King walks up to it. One left on a bank somewhere does.
  const resting = Boolean(boat.dock) && atMooring();
  boatButton.hidden = Boolean(busy) || (!boat.aboard && !boat.walk && resting && !nearBoat());
  if (inFight() && !boat.aboard && !boat.walk && !nearBoat()) boatButton.hidden = true; // a stray tap would walk the King out of the fight
  setLabel(boatButton, boat.aboard ? "Step off" : boat.walk ? "Stop walking" : nearBoat() ? "Board boat" : "Back to boat", "C");
  sailHomeButton.hidden = Boolean(busy) || !boat.aboard;
  setLabel(sailHomeButton, boat.sailingHome ? "Stop sailing" : "Dock at village", "X");
}
function useBoat() {
  if (boat.aboard) stepOffBoat();
  else if (boat.walk) boat.walk = null;
  else walkToBoat();
}
boatButton.addEventListener("click", useBoat);
sailHomeButton.addEventListener("click", () => { boat.sailingHome = !boat.sailingHome; });

// The row under the supplies counts foxes by role. Each count opens the menu that manages it.
const squadOf = job => workers.filter(fox => fox.assignment === job && !fox.guard).length;
function refreshRoles(counts) {
  for (const [role, count] of Object.entries(counts)) {
    const element = document.querySelector(`[data-count="${role}"]`);
    const coming = role === "training", text = coming ? "+" + count : String(count);
    if (coming) element.hidden = !count;
    if (element.textContent !== text) element.textContent = text;
  }
  const describe = (role, label, progress) => {
    const button = document.querySelector(role);
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
    // The bar along the bottom of the button fills until the next one is ready.
    button.classList.toggle("filling", progress !== null);
    if (progress !== null) button.style.setProperty("--filled", progress);
  };
  const ends = Math.min(...constructionSites.map(site => site.trainingQueue?.[0]?.readyAt ?? Infinity));
  const room = document.querySelector("#population").closest("div");
  room.classList.toggle("filling", recruitment.length > 0);
  if (recruitment.length) room.style.setProperty("--filled", arrivalProgress());
  const kinds = refreshSquadCount(Object.fromEntries(WARRIOR_JOBS.map(job => [job, squadOf(job)])));
  describe("#warriors-role", `Warriors ${counts.warriors}` + (kinds && `: ${kinds}`) + (counts.training ? `, ${counts.training} in training` : ""),
    counts.training ? clamp(1 - (ends - villageTime) / TRAIN_SECONDS, 0, 1) : null);
}
// The warriors in that row are split by kind, each with its count and the weapon it carries now. Returns the same in words.
// These are only the ones who follow the King. The home guard has its own part at the end, with a house.
const squadCount = document.querySelector("#squad-count");
function refreshSquadCount(counts) {
  const home = homeGuard().length, homePart = squadCount.querySelector('[data-part="home"]');
  squadCount.hidden = !home && !Object.values(counts).some(Boolean);
  document.querySelector("#no-squad").hidden = !squadCount.hidden;
  if (squadCount.hidden) return "";
  homePart.hidden = !home;
  if (homePart.textContent !== String(home)) homePart.querySelector("b").textContent = home;
  for (const [job, count] of Object.entries(counts)) {
    const part = squadCount.querySelector(`[data-part="${job}"]`), number = part.querySelector("b"), icon = part.querySelector("canvas");
    const tool = String(upgrades[job].weapon.tool), text = String(count);
    part.hidden = !count;
    if (number.textContent !== text) number.textContent = text;
    if (icon.dataset.tool !== tool) { icon.dataset.tool = tool; drawTool(icon, job, "weapon", Number(tool)); }
  }
  return WARRIOR_JOBS.filter(job => counts[job]).map(job => warriorCount(job, counts[job])).concat(home ? home + " at home" : []).join(", ");
}
let guideCheckAt = 0;
function update(dt) {
  const { x: kingX, y: kingY } = king;
  let { x, y } = stick;
  for (const code of keys) {
    x += directions[code][0];
    y += directions[code][1];
  }
  if (x || y) { const d = Math.hypot(x,y); kingHeading = {x:x/d,y:y/d}; }
  const speed = WALK_SPEED * dt / Math.max(1, Math.hypot(x, y));
  if (x || y) { boat.walk = fallingBack = march = null; if (scout.camp) stopScouting(); }
  if (flight.airborne) updateFlight(dt, x, y);
  else if (boat.aboard) sailBoat(dt, x, y);
  else if (boat.walk) followWalkToBoat(dt);
  else if (fallingBack) followFallBack(dt);
  else if (march) followMarch(dt);
  else walk(king, x * speed, y * speed);
  if (Math.hypot(king.x - kingX, king.y - kingY) > .1) king.steppedAt = villageTime;
  refreshResourceAction();
  refreshBarracksAction();
  const counts = { workers: 0, warriors: 0, training: 0 };
  for (const fox of workers) {
    if (isWarrior(fox)) counts.warriors++;
    else if (fox.assignment === "training") counts.training++;
    else counts.workers++;
  }
  counts.training += trainingOrders.length;
  refreshRoles(counts);
  if (villageTime >= guideCheckAt) {
    guideCheckAt = villageTime + .25;
    refreshOpeningGuide();
    noticeFloats();
  }
  document.querySelector(".squad-actions").hidden = !counts.warriors;
  // Defend can be given near the town hall, and stays in view while it is the current order.
  // Nobody attacks the village in a normal game, and a squad at rest guards its campfire anyway, so it is for New game plus alone.
  defendButton.hidden = !OLD_PLUS || combat.order !== "defend" && Math.hypot(king.x - nearestFire(king).x, king.y - nearestFire(king).y) > GUARD_RANGE;

  updateWorkers(dt);
  updateArmy();
  updateTrainingQueues();
  healWarriorsAtTownHall(dt);
  updateCombat(dt);
  updateLosses();
  updatePrey(dt);
  if (!scout.camp && !march) updateHunt(dt);
  updateEvents(dt);
  updateFinds();
  updatePickups();
  announceRenown();
  updateDanger();
  updateWayHome();
  updateHarvestTip();
  updateSearch(dt);
  updateMeatDrops();
  refreshFightAction();
  refreshFallBack();
  refreshWalkBack();
  refreshFlyAction();
  refreshBoatActions();
  refreshClaimAction();
  refreshTravelAction();
  refreshUpgradeTray();
  refreshActionPresentation();
  easeView(dt);
  updateRaidView(dt);
  updateScouting(dt);
  updateCamera();
  noticeEnemies();
  updateFindAhead();
  updateAnnouncements();
  updateHealCard();
  updateUnlock();
  updateCampCard();
  if (placement?.follow === "cursor") placeUnderCursor();
  else if (placement?.follow === "ground") keepPlacementOnGround();
  else if (placement) movePlacement(placement.spot.x + king.x - kingX, placement.spot.y + king.y - kingY);
  refreshHover();
}

// An enemy goes on the minimap once it has been seen on screen, and stays there when it returns.
function noticeEnemies() {
  for (const enemy of activeEnemies()) {
    if (enemy.x > camera.x && enemy.x < camera.x + camera.width &&
        enemy.y - enemy.radius > camera.y && enemy.y - enemy.radius < camera.y + camera.height) combat.discovered.add(enemy.site);
  }
  // A find goes on the map once it is well in view, but not during a fight.
  const unit = camera.width / canvas.clientWidth, inset = FIND_INSET * unit, belowBand = canvas.clientHeight > canvas.clientWidth ? 170 * unit : inset; // clear of the resource bar
  const inSight = ({ x, y }) => x > camera.x + inset && x < camera.x + camera.width - inset && y > camera.y + belowBand && y < camera.y + camera.height - inset;
  // The guards of an ore deposit often attack before it can be marked, so it is marked once the fight is over, won or not.
  if (inFight()) for (const vein of oreVeins) if (!vein.found && !vein.claimed && inSight(vein)) vein.seen = true;
  if (inFight()) return;
  const find = [...finds, ...oreVeins].find(find => !find.found && !find.claimed && inSight(find)) ??
    oreVeins.find(vein => vein.seen && !vein.found && awayFrom(vein) < FIND_NEAR);
  if (!find) return;
  find.found = true; // its sign and its place on the map tell the rest
  if (oreVeins.includes(find)) explainOre(find);
}
// The guards often attack at first sight, so the card may only get its turn once the deposit is won. It then says so.
function explainOre(vein) {
  explainOnce("ore", () => vein.claimed ? "You won an ore deposit!" : "Ore deposit found!",
    () => vein.claimed ? `Each one holds ${VEIN_IRON} iron for better gear. Look for more.` : `Beat the animals around it to win ${VEIN_IRON} iron for better gear.`, "iron");
}
const FIND_INSET = 45; // screen pixels
// What the orange pointer leads to: a hidden place that he knows of and is close to, and lost villagers from as far as their calls
// carry. Carts and ore deposits are left for him to come across.
const FIND_NEAR = 1000, PLACE_NEAR = 600, CALL_CARRIES = 1000;
const FIRST_FIND_AT = 10; // seconds into a new village, so that the game opens calmly
let findAhead = null, findCheckAt = FIRST_FIND_AT;
function updateFindAhead() {
  if (villageTime < findCheckAt) return;
  findCheckAt = villageTime + .5;
  const near = [...finds, ...oreVeins].filter(find => !find.claimed && awayFrom(find) < (find.kind === "lost" ? CALL_CARRIES : isPlace(find) && (find.found || find.marked) ? PLACE_NEAR : 0));
  const ahead = near.sort((a, b) => awayFrom(a) - awayFrom(b))[0] ?? null;
  if (ahead !== findAhead) needsDraw = true;
  findAhead = ahead;
}
function claimCart(find) {
  find.claimed = find.found = true;
  find.cart.skin = "empty cart";
  spill(CART_LOADS[find.level], find);
  needsDraw = true;
}
const squadBeside = spot => workers.some(fox => isWarrior(fox) && !fox.guard && Math.hypot(fox.x - spot.x, fox.y - spot.y) < SQUAD_NEAR);
// The King breaks any crate he walks into. Carts he only opens alone.
function updateFinds() {
  if (flight.airborne || boat.aboard) return;
  for (const find of finds) if (find.kind === "cart" && !find.claimed && awayFrom(find) < CART_REACH && !squadBeside(find)) claimCart(find);
  for (const find of finds) if (find.kind === "lost" && !find.guards.length && !find.claimed && awayFrom(find) < CART_REACH) {
    find.claimed = find.found = true;
    welcomeVillagers(find.folk);
    refreshOpeningGuide();
    showNotice("A lost villager joins you!");
  }
  for (const crate of crates) if (!crate.broken && awayFrom(crate) < 40) breakCrate(crate);
  for (const camp of settlements) if (camp.spoils && villageTime > camp.spoils.until) collectSpoils(camp);
}

// Smashing. Crates, carts and the tents of beaten camps near the King each draw one warrior, who runs over and breaks it.
const SMASH_REACH = 215, SMASH_GIVE_UP = 300, SMASH_SECONDS = 2.5, SQUAD_NEAR = 330, SPLINTERS_LIE = 5, KING_PATH = 45;
const splinters = []; // broken crates, until they are gone from the ground
// A crate right ahead of a walking King is left for him.
function kingWalksInto({ x, y }) {
  if (villageTime - (king.steppedAt ?? -1) > .2) return false;
  const right = x - king.x, down = y - king.y;
  return right * kingHeading.x + down * kingHeading.y > 0 && Math.abs(right * kingHeading.y - down * kingHeading.x) < KING_PATH;
}
function smashables() {
  const near = spot => awayFrom(spot) < SMASH_REACH;
  return [...crates.filter(crate => !crate.broken && near(crate) && !kingWalksInto(crate)).map(crate => ({ thing: crate, x: crate.x, y: crate.y, room: 25, smash: () => breakCrate(crate) })),
    ...finds.filter(find => find.kind === "cart" && !find.claimed && near(find)).map(find => ({ thing: find, x: find.x, y: find.y, room: 52, smash: () => claimCart(find) })),
    ...settlements.filter(camp => camp.cleared && !baseAt(camp) && Math.hypot(camp.x - king.x, camp.y - king.y) < camp.radius + SMASH_REACH).flatMap(camp => camp.tents
      .map(([dx, dy], number) => ({ thing: camp.name + number, x: camp.x + dx, y: camp.y + dy, room: 48, smash: () => tearDown(camp, number, true) }))
      .filter((tent, number) => !camp.torn?.includes(number) && near(tent)))];
}
function chooseSmashes(squad) {
  const free = !inFight() && !flight.airborne && !boat.aboard && ["follow", "retreat"].includes(combat.order);
  for (const fox of workers) if (fox.smash && (fox.smash.thing.broken || !free || !isWarrior(fox) || fox.guard || awayFrom(fox.smash) > SMASH_GIVE_UP)) fox.smash = null;
  if (!free || !squad.length) return;
  for (const target of smashables()) {
    if (squad.some(fox => fox.smash?.thing === target.thing)) continue;
    // Archers leave it to the others when they can.
    const cost = fox => Math.hypot(fox.x - target.x, fox.y - target.y) + (fox.assignment === "archer" ? 90 : 0);
    const fox = squad.filter(fox => !fox.smash && !fox.push && cost(fox) < SQUAD_NEAR).sort((a, b) => cost(a) - cost(b))[0];
    if (fox) fox.smash = { ...target, side: fox.x < target.x ? -1 : 1, since: villageTime };
  }
}
function smashOn(fox, dt) {
  const { smash } = fox, spot = { x: smash.x + smash.side * smash.room, y: smash.y + 5 };
  needsDraw = true;
  if (smash.hitAt) {
    fox.step = 0;
    if (villageTime >= smash.hitAt) { smash.smash(); fox.smash = fox.combatPath = null; }
  } else if (Math.hypot(fox.x - spot.x, fox.y - spot.y) < 14 || villageTime - smash.since > SMASH_SECONDS) {
    fox.facing = -smash.side;
    fox.aim = { x: -smash.side, y: 0 };
    fox.attackUntil = villageTime + SWING_SECONDS;
    smash.hitAt = villageTime + SWING_SECONDS * .5;
  } else followMove(fox, spot, dt, WARRIOR_SPEED * 1.3);
  updateHop(fox, false, dt);
}
function breakCrate(crate) {
  if (crate.broken) return;
  crate.broken = true;
  crate.art.skin = "splinters";
  splinters.push({ art: crate.art, until: villageTime + SPLINTERS_LIE });
  spill(CRATE_LOOT[crate.loot], crate);
}
// Smashed heaps come back over time, beside the ways and out of view, with food and wood inside. The iron is only there once.
const HEAP_EVERY = 75, HEAPS_MOST = 14;
let nextHeapAt = null;
function refillCrates() {
  if (OLD_PLUS || stronghold.cleared) return;
  nextHeapAt ??= villageTime + HEAP_EVERY;
  if (villageTime < nextHeapAt) return;
  nextHeapAt = villageTime + HEAP_EVERY;
  const whole = crates.filter(crate => !crate.broken), ways = campWays.flatMap(({ way }) => way);
  if (whole.length >= HEAPS_MOST * 3) return;
  for (let attempt = 0; attempt < 40; attempt++) {
    const point = pickOne(ways), angle = Math.random() * Math.PI * 2, away = 60 + Math.random() * 160;
    const x = Math.round(point.x + Math.cos(angle) * away), y = Math.round(point.y + Math.sin(angle) * away);
    if (!heapFits(x, y, whole) || !awayFromVillageAndView({ x, y }) || Math.hypot(x - king.x, y - king.y) < 700) continue;
    // Those long gone make room, so the list never grows.
    for (let i = crates.length - 1; i >= 0; i--) if (crates[i].broken && !splinters.some(({ art }) => art === crates[i].art)) crates.splice(i, 1);
    [[-30, 6], [24, 14], [2, -20]].forEach(([dx, dy], i) => {
      const crate = { kind: i === 1 ? "barrel" : "crate", x: x + dx, y: y + dy, loot: i % 2 };
      crate.art = { kind: crate.kind, x: crate.x, y: crate.y, size: 1 };
      const drawn = { ...crate.art, ...getScenerySprite(crate.art), source: crate.art };
      crates.push(crate); landmarks.push(crate.art); scenery.push(drawn); sceneryIndex.add(drawn);
    });
    return;
  }
}
// Tears down one tent of a beaten camp. Its share of the camp's loot bursts out.
function tearDown(camp, number, burst = false) {
  if (camp.torn?.includes(number)) return;
  (camp.torn ??= []).push(number);
  const x = camp.x + camp.tents[number][0], y = camp.y + camp.tents[number][1];
  const tent = solidLandmarks.find(item => item.kind === "tent" && item.x === x && item.y === y);
  if (tent) {
    tent.skin = "torn tent";
    solidLandmarks.splice(solidLandmarks.indexOf(tent), 1); solidIndex.remove(tent);
    terrainVersion++;
  }
  if (burst && camp.spoils) {
    spill(camp.spoils.parts[number], { x, y });
    camp.spoils.parts[number] = {};
  }
  needsDraw = true;
}
// Loot in equal parts, with the odd pieces in the first ones.
const shareOut = (loot, count) => Array.from({ length: count }, (_, i) => Object.fromEntries(Object.entries(loot)
  .map(([resource, amount]) => [resource, Math.floor(amount / count) + (i < amount % count ? 1 : 0)])));
const addLoot = (total, loot) => { for (const [resource, amount] of Object.entries(loot)) total[resource] += amount; };
// The loot of tents still standing goes home by itself after a while, so none is ever lost.
const SPOILS_WAIT = 30;
function collectSpoils(camp) {
  if (!camp.spoils) return;
  for (const part of camp.spoils.parts) addLoot(resources, part);
  camp.spoils = null;
  updateResourceHud();
}

// Drops. They burst out, lie on the ground and fly to the King when he is near. What he leaves goes home by itself, in full.
// A band's drops are `won`: they come to him from anywhere, as the squad often beats it far from him and out of view.
const PICKUP_FALL = .45, PICKUP_REST = .3, PICKUP_REACH = 150, PICKUP_FLIES = .42, WON_FLIES = .8, PICKUP_WAIT = 20;
const pickups = [], swept = { loot: {}, at: 0 };
const flightTime = drop => drop.won ? WON_FLIES : PICKUP_FLIES;
function spill(loot, from, won = false) {
  const pieces = Object.entries(loot).filter(([, amount]) => amount).flatMap(([resource, amount]) =>
    shareOut({ [resource]: amount }, amount >= 30 ? 3 : amount >= 8 ? 2 : 1).map(part => ({ resource, amount: part[resource] })));
  const first = Math.random() * Math.PI * 2;
  pieces.forEach((piece, i) => {
    const angle = first + i * Math.PI * 2 / pieces.length, away = 30 + Math.random() * 26;
    pickups.push({ ...piece, won, x: from.x + Math.cos(angle) * away, y: from.y + 6 + Math.sin(angle) * away * .7, from: { x: from.x, y: from.y - 12 }, at: villageTime, flyAt: null });
  });
}
function updatePickups() {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const drop = pickups[i], age = villageTime - drop.at;
    if (drop.flyAt === null && age > PICKUP_FALL + PICKUP_REST && (drop.won || awayFrom(drop) < PICKUP_REACH) && !flight.airborne && !boat.aboard) drop.flyAt = villageTime;
    const arrived = drop.flyAt !== null && villageTime - drop.flyAt >= flightTime(drop);
    if (!arrived && (drop.flyAt !== null || age < PICKUP_WAIT)) continue;
    pickups.splice(i, 1);
    resources[drop.resource] += drop.amount;
    if (arrived) { swept.loot[drop.resource] = (swept.loot[drop.resource] ?? 0) + drop.amount; swept.at = villageTime; }
    else if (isVisible(drop)) floatLoot(drop.x, drop.y - 20, drop.resource, drop.amount);
    updateResourceHud();
  }
  // One number for each supply, once the last piece of a sweep is in.
  const loot = Object.entries(swept.loot);
  if (loot.length && villageTime - swept.at > .25) {
    loot.forEach(([resource, amount], index) => floatLoot(king.x, king.y - 78 - index * 28, resource, amount));
    swept.loot = {};
  }
  for (let i = splinters.length - 1; i >= 0; i--) {
    if (villageTime < splinters[i].until) continue;
    const drawn = scenery.find(item => item.source === splinters[i].art);
    if (drawn) { scenery.splice(scenery.indexOf(drawn), 1); sceneryIndex.remove(drawn); }
    splinters.splice(i, 1);
  }
  if (pickups.length || splinters.length) needsDraw = true;
}
// The supplies with everything still on the ground or in a beaten camp's tents, so that a saved village loses nothing.
function withLooseLoot() {
  const total = { ...resources };
  for (const { resource, amount } of pickups) total[resource] += amount;
  for (const { spoils } of settlements) for (const part of spoils?.parts ?? []) addLoot(total, part);
  return total;
}
function drawPickup(drop) {
  const { resource, x, y, from, at, flyAt } = drop;
  const fall = clamp((villageTime - at) / PICKUP_FALL, 0, 1), fly = flyAt === null ? 0 : clamp((villageTime - flyAt) / flightTime(drop), 0, 1), pull = fly * fly;
  const spotX = from.x + (x - from.x) * fall, spotY = from.y + (y - from.y) * fall;
  ctx.save();
  ctx.translate(spotX + (king.x - spotX) * pull, spotY + (king.y - 34 - spotY) * pull);
  if (!fly) ellipse(ctx, 0, 6, 12, 4.4, "#3c382b66");
  const size = 30 * (1 - fly * .35);
  ctx.drawImage(resourcePictures[resource], -size / 2, -size * .7 - Math.sin(Math.PI * fall) * 44 - Math.sin(Math.PI * fly) * 26, size, size);
  ctx.restore();
}

function nearTownHall() {
  return circleOverlaps(footprintBounds(hallNearKing(), cottageFootprint), king, 62);
}
const hallNearKing = () => ({ ...nearestOf(halls(), king), size: HALL_SCALE, footprint: cottageFootprint });

function refreshActionPresentation() {
  barracksButton.classList.toggle("primary-action", !barracksButton.hidden);
  const fieldPrimary = !fightButton.hidden ? fightButton : !orderButton.hidden ? orderButton : null;
  fightButton.classList.toggle("primary-action", fightButton === fieldPrimary);
  orderButton.classList.toggle("primary-action", orderButton === fieldPrimary);
  const hint = orderButton.querySelector("kbd");
  if (hint) hint.hidden = orderButton !== fieldPrimary;
  if (orderButton === fieldPrimary) orderButton.setAttribute("aria-keyshortcuts", "F");
  else orderButton.removeAttribute("aria-keyshortcuts");
}

// Every town hall brings one villager at a time while homes have room. They arrive at the hall nearest the King, so he can bring
// people to a new one.
function fillHomes() {
  while (emptyPlaces.length && villageTime >= emptyPlaces[0]) emptyPlaces.shift();
  const free = resources.capacity - resources.population - emptyPlaces.length;
  while (recruitment.length < Math.min(free, halls().length)) recruitment.push({ readyAt: villageTime + ARRIVAL_SECONDS });
}
const nextRecruitAt = () => Math.min(...recruitment.map(({ readyAt }) => readyAt));
const villagersComing = () => Math.max(0, resources.capacity - resources.population);
function recruitmentSpot() {
  const hall = nearestOf(halls(), king);
  for (const y of [93, 116, 139].map(down => hall.y + down)) {
    for (const x of [37, 62, -21, 7].map(across => hall.x + across)) {
      if (!canStand(x, y, 11)) continue;
      if (workers.some(fox => Math.hypot(x - fox.x, y - fox.y) < 24)) continue;
      if (Math.hypot(x - king.x, y - king.y) >= 24) return [x, y];
    }
  }
  return null;
}

// The tile beside the jobs builds the next cottage, which is how a village grows.
function refreshHomes() {
  const { cost } = cottage;
  cottageButton.classList.toggle("short", missingSupplies(cost).length > 0);
  showCost(cottageButton.querySelector(".cost"), cost);
  const homes = document.querySelector("#village-homes"), coming = villagersComing();
  const text = `${resources.population} villagers · ` + (coming ? `${coming} on the way` : "homes full");
  if (homes.textContent !== text) homes.textContent = text;
  refreshArrivals();
  refreshGrowth();
}
// The town hall grows from a camp into a village and then a town, each once enough people live here. A village can build what is in
// STAGE_BUILDINGS, and a town can make bronze gear and everything after it. Only villages
// that start in a clearing have this. The numbers are guesses, to tune in play.
function refreshGrowth() {
  const stage = nextStage();
  growButton.hidden = !stage;
  if (!stage) return;
  if (NEW_FIGHTS) {
    growButton.disabled = !canGrow();
    growButton.querySelector("b").textContent = canGrow() ? `Grow into a ${stage.name}` : `Next: a ${stage.name}`;
    growButton.querySelector("small").textContent = canGrow() ? "Your land is large enough." : growthNeeds();
    return;
  }
  const { people, cost, name, opens } = stage, few = resources.population < people;
  const title = `Grow into a ${name}`, text = few ? `${resources.population} of ${people} villagers` : opens;
  for (const [selector, words] of [["b", title], ["small", text]]) { const part = growButton.querySelector(selector); if (part.textContent !== words) part.textContent = words; }
  showCost(growButton.querySelector(".cost"), cost);
  growButton.disabled = few || missingSupplies(cost).length > 0;
}
function growBlocker() {
  const { people, cost } = nextStage(), need = people - resources.population;
  if (need > 0) {
    const text = `${need} more ${need === 1 ? "villager" : "villagers"} to go.`;
    if (villagersComing() >= need || constructionSites.some(site => site.kind === "cottage" && site.progress < 1)) return { text };
    return { ...buildingBlocker("Cottage", "cottage", Infinity), text };
  }
  const short = supplyBlocker(cost);
  if (short) {
    const name = Object.keys(cost).find(name => resources[name] < cost[name]);
    return { ...short, text: short.urgent ? short.text : `${capitalized(name)}: ${Math.floor(resources[name])} of ${cost[name]}. ${town.stage ? "Scout for camps" : "Explore or hunt"} while they gather.` };
  }
  return { text: "Your people are ready.", label: "Open Village", act: () => openVillageDialog(), path: guideTo("villagers", () => growButton) };
}
function growHall() {
  if (!nextStage()) return;
  const { people, cost, name, news } = nextStage(), before = ["camp", "Village"][town.stage];
  if (NEW_FIGHTS) {
    if (!canGrow()) return;
    resources.capacity += nextStage().room;
  } else {
    if (resources.population < people || missingSupplies(cost).length) return;
    for (const [resource, amount] of Object.entries(cost)) resources[resource] -= amount;
  }
  town.stage++;
  dressHall();
  if (!NEW_FIGHTS) closeVillageDialog();
  raiseDust(townHall.x, townHall.y + 20, 100);
  showBanner(`Your ${before} is now a ${name}!`, news);
  updateResourceHud(); refreshBarracks();
  if (NEW_FIGHTS) { closeVillageDialog(); refreshOpeningGuide(); }
}
growButton.addEventListener("click", growHall);
// Whoever has hidden the goals hears once that the land is large enough.
function tellOfGrowth() {
  if (openingDismissed && canGrow()) explainOnce("grow " + town.stage, `You can grow into a ${nextStage().name}`, "Tap Village, then Grow.", "home", { still: canGrow });
}
// The town hall at home wears the look of its stage. It keeps its footprint, so nothing around it has to move.
function dressHall() {
  Object.assign(scenery.find(item => item.kind === "hall" && item.x === townHall.x && item.y === townHall.y), { grown: town.stage }, getScenerySprite({ kind: "hall", grown: town.stage }));
  drawBuildingLocks();
  needsDraw = true;
}
// How far along the next villager is, from 0 to 1. One who has nowhere to stand yet waits at 1.
const arrivalProgress = () => clamp(1 - (nextRecruitAt() - villageTime) / ARRIVAL_SECONDS, 0, 1);
function refreshArrivals() {
  const line = cottageButton.parentElement.querySelector(".tile-line"), [time, waiting] = line.querySelectorAll("b, small");
  line.hidden = !recruitment.length;
  if (line.hidden) return;
  const left = `${Math.ceil(Math.max(0, nextRecruitAt() - villageTime))}s`, next = "next villager";
  if (time.textContent !== left) time.textContent = left;
  if (waiting.textContent !== next) waiting.textContent = next;
  line.style.setProperty("--done", arrivalProgress() * 100 + "%");
}

const assignmentNames = { wood: "Wood", stone: "Stone", food: "Food", idle: "Idle", training: "Training", swordsman: "Swordsman", spearman: "Spearman", archer: "Archer", cavalry: "Rider" };

function noWorkReason(fox) {
  if (villageTime - (fox.stuckSince ?? villageTime) < 1.5) return "Looking for work";
  if (fox.assignment === "wood" && woodFull) return "Resting, the wood store is full";
  if (fox.assignment === "stone") return "No rocks in reach";
  if (fox.assignment === "food" && !fox.workplace) return "No free farm or berries";
  return "No work in reach";
}

function workerActivity(fox) {
  const { task } = fox;
  if (!task && fox.assignment === "training") return "Queued for training";
  if (!task) return isWarrior(fox) ? "Squad · " + combat.order : fox.assignment === "idle" ? "Waiting" : noWorkReason(fox);
  if (!task.path) return "Route blocked";
  switch (task.type) {
    case "train": return task.readyAt === null ? "Heading to barracks" : "Training · " + Math.ceil(task.readyAt - villageTime) + "s";
    case "build": return (task.readyAt === null ? task.target.broken ? "Heading to repair " : "Heading to build " : task.target.broken ? "Repairing " : "Building ") + task.target.name;
    case "extract": {
      const tree = task.target.kind === "tree";
      return task.readyAt === null ? (tree ? "Heading to a tree" : "Heading to a rock") :
        (tree ? "Chopping a tree" : "Mining a rock");
    }
    case "pickup": return "Heading to pick up " + task.target.resource;
    case "deliver": {
      const next = fox.pendingOrder ? " · then " + (fox.pendingOrder.type === "build" ? "build" : "clear") : "";
      return "Delivering " + fox.load.amount + " " + fox.load.resource + next;
    }
    case "leave": return "Returning to the town hall";
    default: return task.target.kind === "berries" ? "Picking berries" : "Gathering " + fox.assignment;
  }
}

function refreshStaffing() {
  const counts = { wood: 0, stone: 0, food: 0, idle: 0, training: 0, swordsman: 0, spearman: 0, archer: 0, cavalry: 0 };
  for (const fox of workers) counts[fox.assignment]++;
  const farms = completedFarms();
  const farmed = farms.filter(staffOf).length;
  const snapshot = JSON.stringify([workers.map(fox => [fox.name, fox.assignment, fox.auto, fox.task?.type]), farmed, farms.length]);
  if (NEW_FIGHTS) document.querySelector('[data-staff="wood"] small').textContent = `${woodFull ? "Full:" : "Holds"} ${woodRoom().toLocaleString("en-US")}`;
  if (snapshot === staffSnapshot) return;
  staffSnapshot = snapshot;
  for (const row of villageDialog.querySelectorAll("[data-staff]")) {
    const count = counts[row.dataset.staff];
    row.querySelector("output").textContent = count;
    row.querySelector('[data-change="-1"]').disabled = count === 0;
    row.querySelector('[data-change="1"]').disabled = !canTakeJob(row.dataset.staff);
  }
  document.querySelector("#farm-staffing").textContent = `${farmed}/${farms.length} ${farms.length === 1 ? "farm" : "farms"}`;
}

// Explain a job that has no work instead of sending a fox to stand around.
function canAssign(job) {
  if (job === "idle" || wantsMore(job)) return true;
  if (job === "wood" && woodFull) { showNotice("Your wood store is full."); return false; }
  showNotice(job === "food" ? "Every farm and berry bush is taken. Build another farm."
    : job === "wood" ? "No trees in reach. Build a lumber camp."
    : "No rocks in reach. Build a quarry.");
  return false;
}

// Adding someone takes a villager without a job, or one who picked another job. Removing one frees them to pick again.
function changeStaffing(job, change) {
  if (change > 0 && !canAssign(job)) return;
  const staff = workers.filter(fox => fox.assignment === job).sort((a, b) => a.auto - b.auto || Boolean(a.task) - Boolean(b.task));
  const fox = change > 0 ? freeVillagers().find(fox => fox.assignment !== job) : staff[0];
  if (!fox) return;
  openingProgress.sawJobs = openingProgress.gaveJob = true;
  assignWorker(fox, change > 0 ? job : "idle");
  if (change < 0) fox.avoid = { job, until: villageTime + 120 };
  refreshStaffing();
}
// Tapping a farm or quarry sends someone to work there, or shows who already does.
function useWorkplace(site) {
  if (site.kind === "mill") { openVillageDialog(); return; }
  const worker = staffOf(site), job = site.production.resource;
  if (worker) { openVillageDialog(worker); return; }
  const fox = NEW_FIGHTS ? nearestFree(site) : freeVillagers(site).find(fox => !fox.workplace);
  if (!fox) { refuse("No villager is free"); return; }
  if (fox.assignment === job) fox.auto = false; else assignWorker(fox, job);
  if (fox.task && !fox.load && fox.task.type !== "build") releaseTask(fox);
  delete fox.post;
  fox.workplace = site;
  fox.retryAt = 0;
  openingProgress.gaveJob = true;
  showNews(site.x, site.y - 60, "Villager on the way", `A villager is on the way to the ${site.name.toLowerCase()}`);
}

function openVillageDialog(fox = null) {
  clearInput(); setHelp(false); closeBuild();
  showVillageTab("villagers");
  if (fox) {
    selectedFox = fox;
    if (!isWarrior(fox)) openingProgress.sawJobs = true;
    document.querySelector("#village-title").textContent = fox.name;
    document.querySelector("#village-homes").hidden = true;
    document.querySelector("#recruit-panel").hidden = true;
    growButton.hidden = true;
    document.querySelector("#village-details").hidden = false;
    document.querySelector("#fox-jobs").hidden = isWarrior(fox) || fox.assignment === "training";
    refreshFoxJobs();
  }
  showVillageDialog();
}

function refreshFoxJobs() {
  if (!workers.includes(selectedFox)) { closeVillageDialog(); return; }
  const job = assignmentNames[selectedFox.assignment];
  const worker = ["wood", "stone", "food"].includes(selectedFox.assignment);
  const idleHere = selectedFox.assignment === "idle" && (!selectedFox.task || selectedFox.task.type === "leave");
  const activity = idleHere ? selectedFox.idleReason || "Picks a job soon" : workerActivity(selectedFox);
  const text = (worker ? job + " worker" : job) + " · " + activity + (selectedFox.auto || !worker ? "" : " · Placed by you");
  const details = document.querySelector("#village-details");
  if (details.textContent !== text) details.textContent = text;
  for (const button of villageDialog.querySelectorAll("[data-job]")) {
    button.setAttribute("aria-pressed", button.dataset.job === (selectedFox.auto ? "idle" : selectedFox.assignment));
  }
}

// The ground, cached scenery and moving characters share these drawing helpers.
function ellipse(paint, x, y, rx, ry, color) {
  paint.fillStyle = color;
  paint.beginPath();
  paint.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  paint.fill();
}

// Every shape has rounded corners, so that scenery matches the smooth curves of the characters.
function roundedPath(paint, points, radius) {
  const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  paint.beginPath();
  paint.moveTo(...midpoint(points.at(-1), points[0]));
  points.forEach((corner, index) => {
    const before = points.at(index - 1), after = points[(index + 1) % points.length];
    const room = Math.min(distance(corner, before), distance(corner, after)) / 2;
    // A small part with few corners would lose its shape if they were rounded fully.
    paint.arcTo(...corner, ...after, Math.min(radius, points.length < 6 && room < 8 ? room * .35 : room));
  });
  paint.closePath();
}

function polygon(paint, color, points, radius = 3) {
  roundedPath(paint, points, radius);
  paint.fillStyle = color;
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

// Buildings are drawn larger than characters, so a thinner line here comes out about as thick as theirs.
const SCENERY_LINE = 2.7;
function outlined(paint, color, points, weight = SCENERY_LINE, radius = weight <= 2 ? 1.5 : points.length === 3 ? 2.5 : 6) {
  polygon(paint, color, points, radius);
  paint.strokeStyle = ink;
  paint.lineWidth = weight;
  paint.lineJoin = "round";
  paint.stroke();
}

// A wall, door, sign or other flat part of a building.
function panel(paint, x, y, width, height, radius, color, weight = SCENERY_LINE) {
  block(paint, x, y, width, height, Math.min(width, height) > 12 ? radius + 3 : radius, color, ink, weight);
}

// The stretch of river between two heights, which must be multiples of 4 so that neighboring stretches share their bends.
function riverPath(extra, top, bottom) {
  const path = new Path2D();
  path.moveTo(riverX(top) - RIVER_HALF_WIDTH - extra, top);
  for (let y = top + 4; y <= bottom; y += 4) {
    path.lineTo(riverX(y) - RIVER_HALF_WIDTH - extra, y);
  }
  for (let y = bottom; y >= top; y -= 4) {
    path.lineTo(riverX(y) + RIVER_HALF_WIDTH + extra, y);
  }
  path.closePath();
  return path;
}

function streamPath(stream, extra, left, right) {
  const path = new Path2D(), from = Math.max(left, stream.side > 0 ? stream.start : left);
  const to = Math.min(right, stream.side > 0 ? right : stream.start);
  for (let x = from; x < to + 4; x += 4) path.lineTo(x, stream.y(x) - stream.reach(x, extra));
  for (let x = to; x > from - 4; x -= 4) path.lineTo(x, stream.y(x) + stream.reach(x, extra));
  path.closePath();
  return path;
}

// Tint the ground by its kind of land: one color per square of `step` pixels, blended smoothly when enlarged.
function paintLand(paint, left, top, right, bottom, step) {
  const column = Math.floor(left / step) - 1, row = Math.floor(top / step) - 1;
  const across = Math.ceil(right / step) + 1 - column, down = Math.ceil(bottom / step) + 1 - row;
  const colors = new ImageData(across, down);
  for (let y = 0, at = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      for (const part of landColor((column + x + .5) * step, (row + y + .5) * step)) colors.data[at++] = part;
      colors.data[at++] = 255;
    }
  }
  const small = document.createElement("canvas");
  small.width = across; small.height = down;
  small.getContext("2d").putImageData(colors, 0, 0);
  paint.drawImage(small, column * step, row * step, across * step, down * step);
}

// The village path and the clearing, with room for the path's width.
const DIRT = { left: 180 + RIVER_SHIFT, right: 1500, top: 580, bottom: 900 };

// The ground is painted in square pieces as they come near the screen, and only recent pieces are kept. One picture of
// the whole map would outgrow a phone's memory. Each piece has a rim that its neighbors repeat, to hide the joins.
const PIECE = 512, PIECE_RIM = 4;
function paintGroundPiece(column, row) {
  const left = column * PIECE - PIECE_RIM, top = row * PIECE - PIECE_RIM;
  const side = PIECE + PIECE_RIM * 2, right = left + side, bottom = top + side;
  // Marks are laid out on fixed world grids, so a mark that crosses a join is painted the same way on both sides.
  const from = (edge, step) => (Math.floor(edge / step) - 1) * step;
  const ground = document.createElement("canvas");
  ground.width = ground.height = side;
  const paint = ground.getContext("2d", { alpha: false });
  paint.translate(-left, -top);
  paint.fillStyle = GRASS;
  paint.fillRect(left, top, side, side);
  paintLand(paint, left, top, right, bottom, 32);

  // Fixed-coordinate texture: does not consume the scenery seed or change between frames.
  const noise = (x, y, n) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // Stable variation in tuft density keeps the grass evenly colored.
  const smooth = t => t * t * (3 - 2 * t);
  const valueNoise = (x, y, spacing, channel) => {
    const gx = x / spacing, gy = y / spacing;
    const ix = Math.floor(gx), iy = Math.floor(gy);
    const fx = smooth(gx - ix), fy = smooth(gy - iy);
    const top = noise(ix, iy, channel) * (1 - fx) + noise(ix + 1, iy, channel) * fx;
    const bottom = noise(ix, iy + 1, channel) * (1 - fx) + noise(ix + 1, iy + 1, channel) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  // Short, stepped tufts appear more often in the darker layers, with open gaps.
  for (let y = from(top, 28); y < bottom + 28; y += 28) {
    for (let x = from(left, 28); x < right + 28; x += 28) {
      const px = Math.floor(x + noise(x, y, 1) * 28);
      const py = Math.floor(y + noise(x, y, 2) * 28);
      const growth = valueNoise(px, py, 76, 13);
      if (noise(x, y, 4) > .12 + growth * .44) continue;

      const tall = noise(x, y, 14) > .58;
      if (PLUS && noise(x, y, 15) < .3) { // a fallen leaf instead of a tuft
        paint.fillStyle = AUTUMN_LEAVES[Math.floor(noise(x, y, 16) * 3)][0] + "99";
        paint.fillRect(px, py, 5, 3); paint.fillRect(px + 1, py - 1, 3, 5);
        continue;
      }
      paint.fillStyle = PLUS ? "rgba(70,86,40,.3)" : "rgba(61,105,38,.28)";
      paint.fillRect(px - 4, py - 4, 2, 3);
      paint.fillRect(px - 2, py - 2, 2, 3);
      paint.fillRect(px + 1, py - (tall ? 7 : 5), 2, tall ? 8 : 6);
      if (tall) {
        paint.fillRect(px + 4, py - 3, 2, 4);
        paint.fillRect(px + 6, py - 5, 2, 3);
      }
      paint.fillStyle = "rgba(211,219,111,.24)";
      paint.fillRect(px + 1, py - (tall ? 7 : 5), 1, 3);
    }
  }

  const fires = [...bases, ...restFires()].map(({ fire }) => fire).filter(({ x, y, rx, ry }) => x + rx > left && x - rx < right && y + ry > top && y - ry < bottom);
  const roads = settlements.filter(camp => camp.roads && Math.abs(camp.x - (left + right) / 2) < camp.radius + side && Math.abs(camp.y - (top + bottom) / 2) < camp.radius + side);
  if (fires.length || roads.length || right > DIRT.left && left < DIRT.right && bottom > DIRT.top && top < DIRT.bottom) {
    // Draw both dirt shapes into one layer so the soil treatment is identical across them.
    const dirt = document.createElement("canvas");
    dirt.width = dirt.height = side;
    const soil = dirt.getContext("2d");
    soil.translate(-left, -top);
    line(soil, "#e2bd7a", 42, [[230 + RIVER_SHIFT, 850], [bridges[0].left - 30, BRIDGE.y], [bridges[0].right + 30, BRIDGE.y],
      [905, BRIDGE.y], [1035, BRIDGE.y], [1115, 765]]);
    for (const camp of roads) {
      for (const road of camp.roads) line(soil, "#e2bd7a", 58, road.map(([x, y]) => [camp.x + x, camp.y + y]));
      ellipse(soil, camp.x, camp.y + 45, 190, 66, "#e2bd7a");
    }
    for (const { x, y, rx, ry } of fires) ellipse(soil, x, y, rx, ry, "#e2bd7a");
    // Source-atop clips all soil marks to the path and the clearing, including their joined edge.
    soil.globalCompositeOperation = "source-atop";
    for (let y = from(top, 18); y < bottom + 18; y += 18) {
      for (let x = from(left, 18); x < right + 18; x += 18) {
        const px = x + noise(x,y,21)*18, py = y + noise(x,y,22)*18;
        const shade = noise(x,y,23);
        if (shade < .42) {
          soil.fillStyle = shade < .18 ? "rgba(139,91,48,.20)" : "rgba(255,239,190,.25)";
          soil.fillRect(px,py,2 + noise(x,y,24)*3,2);
        }
        if (noise(x,y,25) > .97) {
          soil.fillStyle = "rgba(113,96,75,.30)";
          soil.fillRect(px+4,py+3,3,2);
          soil.fillStyle = "rgba(255,239,200,.38)";
          soil.fillRect(px+4,py+2,2,1);
        }
      }
    }
    soil.globalCompositeOperation = "source-over";
    paint.drawImage(dirt, left, top);
  }

  const bends = [from(top, 4), Math.ceil(bottom / 4) * 4 + 4];
  const across = [from(left, 4) - 4, Math.ceil(right / 4) * 4 + 4];
  const nearStreams = streams.filter(stream => stream.top < bottom && stream.bottom > top &&
    (stream.side > 0 ? stream.start < right : stream.start > left));
  paint.fillStyle = "#e5c48d";
  for (const stream of nearStreams) paint.fill(streamPath(stream, RIVER_BANK_WIDTH, ...across));
  paint.fill(riverPath(RIVER_BANK_WIDTH, ...bends));
  // Each layer covers the river and its streams together, so that they run into each other without a seam.
  for (const [color, inset] of [["#69b6bd", 0], ["#51a4ba", -5], ["#4a9db4", -16]]) {
    paint.fillStyle = color;
    for (const stream of nearStreams) paint.fill(streamPath(stream, inset, ...across));
    paint.fill(riverPath(inset, ...bends));
  }

  // Small, irregular pebble clusters leave most of the sand clear.
  const pebble = (x, y, size) => {
    ellipse(paint, x, y, size + 1, size * .7 + 1, "#ae956c");
    ellipse(paint, x - .6, y - .9, size, size * .64, "#d9c5a0");
  };
  for (const side of [-1, 1]) {
    for (let row = 24 + from(top, 48); row < bottom + 48; row += 48) {
      const y = row + noise(row, side, 31) * 25;
      if (nearBridge(y, 19) || noise(row, side, 32) < .32) continue;
      const x = riverX(y) + side * (RIVER_HALF_WIDTH + 12 + noise(row, side, 33) * 14);
      if (inStream(x, y, 8)) continue;
      const size = 2 + noise(row, side, 34) * 2.5;
      pebble(x, y, size);
      if (noise(row, side, 35) > .55) ellipse(paint, x + side * 3, y + 6, 2.2, 1.5, "#b69e75");
    }
    for (const stream of nearStreams) {
      for (let column = 24 + from(left, 48); column < right + 48; column += 48) {
        const seed = side * (2 + stream.start % 7), x = column + noise(column, seed, 31) * 25;
        if (!stream.has(x) || noise(column, seed, 32) < .32) continue;
        const y = stream.y(x) + side * stream.reach(x, 12 + noise(column, seed, 33) * 14);
        if (Math.abs(x - riverX(y)) < RIVER_HALF_WIDTH + 8 || onStreamBridge(x, y, 8)) continue;
        const size = 2 + noise(column, seed, 34) * 2.5;
        pebble(x, y, size);
        if (noise(column, seed, 35) > .55) ellipse(paint, x + 6, y + side * 3, 2.2, 1.5, "#b69e75");
      }
    }
  }

  for (const bridge of allBridges) {
    if (bridge.top < bottom + 20 && bridge.bottom > top - 20 && bridge.left < right + 20 && bridge.right > left - 20) drawTimberBridge(paint, bridge);
  }
  return ground;
}

// The deck runs along whichever side is longer, with planks across it and a rail on both long sides.
function drawTimberBridge(paint, { left, right, top, bottom }) {
  const width = right - left, height = bottom - top, wide = width > height;
  block(paint, left + 2, top + 4, width, height + 1, 5, "#284b4840");
  block(paint, left, top, width, height, 4, "#c4915a", "#69482f", 2.5);

  const plankCount = Math.round(Math.max(width, height) / 23);
  for (let i = 1; i < plankCount; i++) {
    const x = left + width * i / plankCount, y = top + height * i / plankCount;
    line(paint, "#a37348", 1.4, wide ? [[x, top + 5], [x, bottom - 5]] : [[left + 5, y], [right - 5, y]]);
  }
  const posts = wide ? [[left + 3, top + 2], [right - 3, top + 2], [left + 3, bottom - 2], [right - 3, bottom - 2]]
    : [[left + 2, top + 3], [left + 2, bottom - 3], [right - 2, top + 3], [right - 2, bottom - 3]];
  line(paint, "#805535", 4, posts.slice(0, 2));
  line(paint, "#805535", 4, posts.slice(2));
  for (const [x, y] of posts) block(paint, x - 4, y - 4, 8, 9, 2, "#ac794b", "#69482f", 1.5);
}

const groundPieces = new Map(); // in order of use, oldest first
function groundPiece(column, row) {
  const key = row * 65536 + column;
  const piece = groundPieces.get(key) ?? paintGroundPiece(column, row);
  groundPieces.delete(key);
  groundPieces.set(key, piece);
  return piece;
}

// Paints the ground anew after a change to it. The old picture fades over the new one, so that a clearing doesn't pop up.
const GROUND_FADE = 1.5;
let oldGround = null;
function repaintGround() {
  oldGround = { pieces: new Map(groundPieces), before: new Map(landTurn?.pieces), until: villageTime + GROUND_FADE };
  groundPieces.clear();
  landTurn?.pieces.clear();
  needsDraw = true;
}
// While land that was won changes color, `pieces` show the ground as it was, and fade over the ground as it will be.
let landTurn = null, paintingBefore = false;
function turnGround(camps) {
  landTurn = { camps, pieces: new Map(groundPieces), from: villageTime + LAND_FADE_WAIT };
  if (oldGround) Object.assign(oldGround, { before: oldGround.pieces, pieces: new Map() }); // a fire was just lit there
  groundPieces.clear();
  needsDraw = true;
}
function groundPieceBefore(column, row) {
  const { pieces } = landTurn, key = row * 65536 + column;
  if (!pieces.has(key)) {
    paintingBefore = true;
    pieces.set(key, paintGroundPiece(column, row));
    paintingBefore = false;
  }
  return pieces.get(key);
}

const pieceRange = (low, high) => [Math.floor(low / PIECE), Math.floor(high / PIECE)];
function drawGround() {
  const [left, right] = pieceRange(camera.x, camera.x + camera.width);
  const [top, bottom] = pieceRange(camera.y, camera.y + camera.height);
  const turned = landTurn ? smoothStep(clamp((villageTime - landTurn.from) / LAND_FADE, 0, 1)) : 1, before = 1 - turned;
  if (!before) landTurn = null;
  const fade = oldGround ? clamp((oldGround.until - villageTime) / GROUND_FADE, 0, 1) : 0;
  if (!fade) oldGround = null;
  if (before || fade) needsDraw = true;
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      const show = (piece, alpha) => {
        if (!piece || !alpha) return;
        ctx.globalAlpha = alpha;
        ctx.drawImage(piece, column * PIECE - PIECE_RIM, row * PIECE - PIECE_RIM);
      };
      if (turned) show(groundPiece(column, row), 1);
      if (before) show(groundPieceBefore(column, row), before);
      if (!fade) continue;
      const key = row * 65536 + column, old = oldGround.pieces.get(key), oldBefore = oldGround.before.get(key);
      const over = !oldBefore ? 0 : old ? fade * before : fade; // the share of the last layer, which covers a part of the one below
      show(old, over < 1 ? (fade - over) / (1 - over) : 0);
      show(oldBefore, over);
    }
  }
  ctx.globalAlpha = 1;
  const aheadOf = scout.near ?? (scout.amount ? scout.shown : null);
  const spare = 12 + (aheadOf ? campPieces(aheadOf).length : 0);
  const keep = (right - left + 1) * (bottom - top + 1) + spare;
  for (const pieces of [groundPieces, landTurn?.pieces]) while (pieces?.size > keep) pieces.delete(pieces.keys().next().value);
}

// Paint one piece just outside the view, so that walking never has to wait for several at once.
function prepareGround() {
  const margin = 160;
  const [left, right] = pieceRange(camera.x - margin, camera.x + camera.width + margin);
  const [top, bottom] = pieceRange(camera.y - margin, camera.y + camera.height + margin);
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      if (landTurn && !landTurn.pieces.has(row * 65536 + column)) { groundPieceBefore(column, row); return; }
      if (!groundPieces.has(row * 65536 + column)) { groundPiece(column, row); return; }
    }
  }
  // The ground of a camp that can be scouted is painted ahead, piece by piece, so that the view draws back without a hitch.
  const next = scout.near && !landTurn && campPieces(scout.near).find(([column, row]) => !groundPieces.has(row * 65536 + column));
  if (next) groundPiece(...next);
}
function campPieces(camp) {
  const { half, top, bottom } = campEdges(camp), pieces = [];
  const [left, right] = pieceRange(camp.x - half - SCOUT_MARGIN, camp.x + half + SCOUT_MARGIN), [first, last] = pieceRange(camp.y + top - 200, camp.y + bottom + 200);
  for (let row = first; row <= last; row++) for (let column = left; column <= right; column++) pieces.push([column, row]);
  return pieces;
}

function drawRiverRipples(now) {
  const spacing = 47.5, fadeLength = 1520;
  const drift = now * .026;
  const first = Math.ceil((camera.y - drift) / spacing), last = Math.floor((camera.y + camera.height - drift) / spacing);
  for (let number = first; number <= last; number++) {
    const y = number * spacing + drift, index = ((number % 12) + 12) % 12;
    if (nearBridge(y, 11)) continue;
    const x = riverX(y) + [-.35, .08, .36, -.12][index % 4] * RIVER_HALF_WIDTH;
    const length = 12 + (index % 3) * 6;
    const alpha = .24 + .23 * Math.abs(Math.sin(Math.PI * y / fadeLength));
    drawRipple(x, y, length, alpha, index);
  }
}
function drawRipple(x, y, length, alpha, index) {
  line(ctx, `rgba(188,235,231,${alpha})`, 2, [[x, y], [x + length * .36, y + 2],
    [x + length * .7, y + 2.5], [x + length, y + 1]]);
  if (index % 3 === 0) ellipse(ctx, x - 5, y - 2, 2, 1.1, "#c1eae8ad");
}

function drawStreamRipples(now) {
  for (const stream of streams) {
    if (stream.top > camera.y + camera.height || stream.bottom < camera.y) continue;
    const spacing = 47.5, drift = -stream.side * now * .026; // toward the river
    for (let number = Math.ceil((camera.x - 30 - drift) / spacing); number * spacing + drift < camera.x + camera.width; number++) {
      const x = number * spacing + drift, index = ((number % 12) + 12) % 12;
      if (!stream.has(x) || Math.abs(x - riverX(stream.y(x))) < RIVER_HALF_WIDTH + 20) continue;
      const y = stream.y(x) + [-.35, .08, .36, -.12][index % 4] * STREAM_HALF_WIDTH;
      if (onStreamBridge(x, y, 11) || onStreamBridge(x + 24, y, 11)) continue;
      drawRipple(x, y, 12 + index % 3 * 6, .24 + .23 * Math.abs(Math.sin(Math.PI * x / 1520)), index);
    }
  }
}

// Autumn leaves: orange, red, rust and the last of the green. Yellow is left to the golden grove, so that it still stands out.
const AUTUMN_LEAVES = [["#d9742f", "#e98f3f", "#f5b265"], ["#b9432f", "#d25a3c", "#e68059"], ["#a8592c", "#c27338", "#d99555"], ["#6f9a4a", "#86ae56", "#a3c26c"]];
// A tree's palettes to choose from, and which of them it wears.
const leavesIn = country => PLUS && (!country || country === "own") ? AUTUMN_LEAVES : country ? COUNTRIES[country].leaves : [undefined];
const leafOf = (item, palettes) => Math.floor(chance(Math.round(item.x), Math.round(item.y), 95) * palettes.length);
const TREE_LEAVES = "M-29 -38 C-34 -52 -27 -65 -15 -69 C-6 -77 12 -76 18 -67 C29 -62 34 -48 29 -37 C29 -22 14 -13 2 -16 C-12 -11 -29 -21 -29 -38 Z";
const TREE_TRUNK = "M-6 -24 L-6.5 -4 C-7 0 -10 2 -8 3.6 C-4 5 4 5 8 3.6 C10 2 7 0 6.5 -4 L6 -24 Z";
function drawTree(paint, [leaf, light, lightest] = ["#56a34d", "#6cb851", "#82bf61"]) {
  ellipse(paint, 0, 2, 27, 9, groundShade);
  smoothOutlined(paint, "#a2683b", TREE_TRUNK);
  smoothOutlined(paint, leaf, TREE_LEAVES, 2.8);
  smoothFill(paint, light, "M-23 -43 C-27 -54 -20 -63 -11 -64 C-4 -70 9 -69 13 -62 C8 -60 6 -53 -2 -52 C-10 -53 -13 -44 -23 -43 Z");
  smoothFill(paint, lightest, "M10 -57 C11 -61 14 -63 17 -61 C20 -59 19 -55 16 -54 C13 -53 9 -54 10 -57 Z " +
    "M-18 -34 C-17 -38 -11 -39 -9 -36 C-8 -33 -12 -31 -15 -31 C-17 -31 -19 -32 -18 -34 Z M15 -38 C16 -41 20 -41 21 -39 C21 -36 18 -35 16 -36 C15 -36 14 -37 15 -38 Z");
}

// A low, round bush with ripe berries, much smaller than a tree and without a trunk.
function drawBerryBush(paint, ripe) {
  ellipse(paint, 0, 3, 31, 8, groundShade);
  smoothOutlined(paint, "#3f8a50", "M-28 -7 C-34 -18 -27 -29 -17 -29 C-13 -39 9 -41 14 -31 C26 -32 33 -19 28 -8 C27 4 13 5 6 3 C-2 7 -12 6 -15 3 C-22 4 -28 0 -28 -7 Z", 2.8);
  smoothFill(paint, "#5aa55f", "M-24 -16 C-24 -24 -17 -26 -13 -25 C-10 -34 5 -35 10 -28 C6 -27 3 -22 -2 -23 C-8 -24 -12 -15 -24 -16 Z");
  if (ripe) for (const [x, y] of [[-18, -10], [-9, -18], [-6, -4], [3, -12], [9, -23], [13, -5], [21, -15]]) {
    ellipse(paint, x, y, 4.6, 4.6, ink);
    ellipse(paint, x, y, 3.3, 3.3, "#d8415f");
    ellipse(paint, x - 1, y - 1.2, 1, 1, "#ffc2cb");
  }
}

// Broken stone keeps its angles and facets, with only the sharpest corners taken off. The outline keeps its thickness
// whatever the size of the rock.
function drawRock(paint, size = 1) {
  paint.save();
  paint.scale(size, size);
  outlined(paint, "#8d9996", [[-23, 5], [-19, -14], [-5, -22], [14, -19], [24, -7], [19, 7], [-10, 10]], SCENERY_LINE / size, 2);
  polygon(paint, "#b8c1ad", [[-17, -12], [-5, -20], [13, -17], [19, -10], [-1, -7]], .8);
  polygon(paint, "#a1aca3", [[-16, -10], [-6, -13], [1, -9], [-3, -6], [-13, -7]], .8);
  polygon(paint, "#7f8c88", [[7, 3], [14, 1], [18, 3], [12, 5]], .8);
  paint.restore();
}

// A bank of rock with rust-colored iron ore showing through. Once mined, only the rock is left.
function drawOreVein(paint, mined) {
  ellipse(paint, 0, 4, 58, 15, groundShade);
  smoothOutlined(paint, "#7f8c8a", "M-52 4 C-56 -12 -46 -30 -32 -34 C-26 -50 -6 -58 8 -48 C22 -50 34 -40 38 -28 C50 -24 56 -8 50 4 C30 13 -32 13 -52 4 Z", 3);
  smoothFill(paint, "#a9b3ac", "M-44 -14 C-40 -26 -32 -31 -26 -31 C-22 -44 -6 -51 5 -45 C-4 -38 -8 -30 -10 -22 C-22 -24 -34 -20 -44 -14 Z M14 -40 C24 -42 32 -34 33 -27 C26 -28 18 -26 13 -22 C15 -28 15 -34 14 -40 Z");
  smoothFill(paint, "#6b7775", "M-30 6 C-20 -4 6 -6 20 6 C6 10 -16 10 -30 6 Z");
  if (mined) {
    for (const [x, y] of [[-28, -12], [2, -24], [28, -10]]) ellipse(paint, x, y, 8, 6, "#56605f");
    return;
  }
  for (const [x, y, size, turn] of [[-31, -10, 1, -.3], [-9, -33, .8, .2], [3, -13, 1.25, .1], [28, -12, 1, .4], [23, -32, .65, -.2]]) {
    paint.save(); paint.translate(x, y); paint.rotate(turn); paint.scale(size, size);
    smoothOutlined(paint, "#d9743a", "M-9 5 L-10 -4 L-3 -11 L6 -9 L10 0 L5 7 Z", 1.9);
    smoothFill(paint, "#f4ad5e", "M-8 -3 L-3 -9 L4 -7.6 L0 -2 Z");
    smoothFill(paint, "#fff0cf", "M-5 -4.6 L-2.6 -7.4 L.6 -6.6 L-2 -4 Z");
    paint.restore();
  }
}

// A handcart left in the grass, with logs and stones in it until the King takes them.
function drawCrate(paint) {
  ellipse(paint, 1, 5, 25, 7, groundShade);
  smoothOutlined(paint, "#d39a58", "M-20 -27 L20 -27 L20 5 L-20 5 Z", 3);
  smoothOutlined(paint, "#ecc07f", "M-20 -27 L-14 -36 L25 -36 L20 -27 Z", 2.6);
  smoothOutlined(paint, "#9d6838", "M20 -27 L25 -36 L25 -4 L20 5 Z", 2.4);
  smoothLine(paint, "#8f5b34", 4, "M-17 2 L17 -24"); smoothLine(paint, "#8f5b34", 2.2, "M-20 -21 L20 -21 M-20 -1 L20 -1");
}
function drawBarrel(paint) {
  ellipse(paint, 1, 5, 20, 7, groundShade);
  smoothOutlined(paint, "#b97843", "M-13 -34 C-19 -22 -19 -8 -13 4 C-5 8 5 8 13 4 C19 -8 19 -22 13 -34 Z", 3);
  ellipse(paint, 0, -34, 14.4, 5.8, ink); ellipse(paint, 0, -34, 11.6, 3.6, "#e0a868");
  smoothLine(paint, ink, 5.4, "M-16.6 -22 C-6 -18 6 -18 16.6 -22 M-16.6 -6 C-6 -2 6 -2 16.6 -6"); smoothLine(paint, "#a9b7c0", 2.6, "M-16.6 -22 C-6 -18 6 -18 16.6 -22 M-16.6 -6 C-6 -2 6 -2 16.6 -6");
}
// What is left of a crate or barrel for a moment.
function drawSplinters(paint) {
  for (const [x, y, turn] of [[-20, 0, .3], [-4, 5, -.5], [14, 1, .9], [24, -7, -.2], [-12, -9, 1.2]]) {
    paint.save();
    paint.translate(x, y); paint.rotate(turn);
    smoothOutlined(paint, "#c68d50", "M-9 -3 L7 -3.4 L10 0 L7 3.2 L-9 3 L-6 0 Z", 2.2);
    paint.restore();
  }
}
// The poles and cloth of a tent the squad has torn down.
function drawTornTent(paint) {
  ellipse(paint, 0, 3, 40, 8, "#34432833");
  smoothOutlined(paint, "#a98d62", "M-36 3 C-30 -6 -18 -9 -8 -7 C2 -12 18 -9 34 2 C22 9 -20 9 -36 3 Z", 2);
  smoothFill(paint, "#8d7350", "M-4 -6 C6 -9 20 -6 30 1.6 C20 6 10 6 2 5 Z");
  for (const pole of ["M-27 -7 L6 6", "M24 -9 L-8 5"]) { smoothLine(paint, ink, 6.4, pole); smoothLine(paint, "#8a5f3c", 2.8, pole); }
}
// An old stone forge with an anvil in front. Its fire burns again once the King has won it.
function drawForge(paint, lit) {
  ellipse(paint, 0, 3, 78, 14, groundShade);
  smoothOutlined(paint, "#7f8a86", "M14 -70 L16 -122 L44 -122 L46 -70 Z", 3);
  smoothOutlined(paint, "#a9b3ac", "M10 -122 L50 -122 L50 -132 L10 -132 Z", 2.6);
  smoothOutlined(paint, "#97a39c", "M-50 2 L-50 -46 C-48 -76 -18 -84 6 -84 C34 -84 56 -74 58 -46 L58 2 Z", 3.4);
  smoothFill(paint, "#7f8a86", "M36 0 L36 -66 C48 -62 55 -56 56 -46 L56 0 Z");
  smoothLine(paint, "#6f7a76", 2.4, "M-46 -50 L-28 -50 M-28 -50 L-28 -66 M-46 -26 L-32 -26 M30 -72 L30 -62 M44 -44 L56 -44 M40 -20 L56 -20 M40 -20 L40 -32 M-14 -80 L-14 -70");
  smoothOutlined(paint, "#3b2f2c", "M-24 2 L-24 -30 C-22 -50 30 -50 32 -30 L32 2 Z", 3);
  if (lit) {
    smoothFill(paint, "#e2702d", "M-16 0 C-20 -16 -8 -20 -8 -34 C0 -28 2 -24 4 -18 C8 -24 10 -28 10 -36 C22 -24 28 -12 24 0 Z");
    smoothFill(paint, "#ffce54", "M-6 0 C-8 -10 0 -12 2 -20 C8 -14 14 -8 12 0 Z");
  } else smoothFill(paint, "#5d4b45", "M-20 0 C-14 -10 -6 -8 0 -11 C10 -13 20 -8 28 0 Z");
  smoothOutlined(paint, "#8f5b34", "M-82 8 L-82 -8 L-58 -8 L-58 8 Z", 2.8);
  smoothOutlined(paint, "#5d6b72", "M-94 -26 L-54 -26 L-54 -18 C-62 -17 -63 -13 -62 -8 L-78 -8 C-78 -14 -84 -17 -94 -24 Z", 2.8);
  smoothLine(paint, "#93a2a8", 2.4, "M-88 -23.5 L-57 -23.5");
}
// A pen of stakes. The front row falls once its captives are free.
function drawCage(paint, open) {
  ellipse(paint, 0, 3, 76, 14, groundShade);
  const stake = (x, y, high) => smoothOutlined(paint, "#a8703f", `M${x - 6} ${y} L${x - 6} ${y - high} L${x} ${y - high - 10} L${x + 6} ${y - high} L${x + 6} ${y} Z`, 2.8);
  for (let x = -56; x <= 56; x += 16) stake(x, -28, 50);
  smoothLine(paint, ink, 9, "M-62 -62 L62 -62"); smoothLine(paint, "#d3a261", 4.6, "M-62 -62 L62 -62");
  for (const x of [-64, 64]) { stake(x, -12, 52); stake(x, 4, 52); }
  if (open) for (const path of ["M-44 8 L-8 -2", "M4 2 L44 8"]) { smoothLine(paint, ink, 13, path); smoothLine(paint, "#a8703f", 7.6, path); }
}
function drawCart(paint, empty) {
  ellipse(paint, 2, 5, 60, 12, groundShade);
  smoothLine(paint, ink, 8, "M38 -20 L66 -2");
  smoothLine(paint, "#a8703f", 4, "M38 -20 L66 -2");
  if (!empty) {
    for (const [x, y] of [[-26, -36], [-10, -37], [-18, -47]]) {
      ellipse(paint, x, y, 10, 9, ink); ellipse(paint, x, y, 7.6, 6.6, "#d9a566"); ellipse(paint, x, y, 3.4, 2.8, "#a8703f");
    }
    smoothOutlined(paint, "#a9b3ac", "M3 -30 C2 -42 10 -49 18 -46 C27 -47 34 -40 33 -30 Z", 2.6);
    smoothFill(paint, "#cdd4cd", "M8 -38 C10 -44 16 -45 20 -42 C16 -41 12 -39 8 -38 Z");
  }
  smoothOutlined(paint, "#8f5b34", "M-46 -34 L44 -34 L36 -8 L-38 -8 Z", 3.4);
  smoothFill(paint, "#c0834b", "M-42 -31 L40 -31 L38 -24 L-40 -24 Z");
  smoothLine(paint, "#5b3a26", 2, "M-40 -17 L38 -17");
  ellipse(paint, -14, -5, 17, 17, ink); ellipse(paint, -14, -5, 13, 13, "#c0834b"); ellipse(paint, -14, -5, 9.5, 9.5, "#6d4730");
  smoothLine(paint, "#c0834b", 3, "M-24 -5 L-4 -5 M-14 -15 L-14 5");
  ellipse(paint, -14, -5, 3.6, 3.6, ink);
}

// Two broad planes with rounded corners, a little wider at the eaves.
function drawRoof(paint, half, top, eave, light, shaded) {
  const ridge = top + (eave - top) * .32, middle = (ridge + eave) / 2;
  const outline = `M${20 - half} ${top} L${half - 20} ${top} C${half - 11} ${top} ${half - 9} ${top + 6} ${half - 6} ${ridge} ` +
    `C${half - 4} ${middle} ${half + 1} ${eave - 8} ${half + 3} ${eave - 5} C${half + 5} ${eave} ${half + 1} ${eave + 2} ${half - 3} ${eave + 2} ` +
    `L${3 - half} ${eave + 2} C${-half - 1} ${eave + 2} ${-half - 5} ${eave} ${-half - 3} ${eave - 5} ` +
    `C${-half - 1} ${eave - 8} ${4 - half} ${middle} ${6 - half} ${ridge} C${9 - half} ${top + 6} ${11 - half} ${top} ${20 - half} ${top} Z`;
  smoothOutlined(paint, shaded, outline, 2.5);
  paint.save();
  paint.clip(smoothPath(outline));
  paint.fillStyle = light;
  paint.fillRect(-half, top, half * 2, ridge - top);
  for (const x of [-half * .5, 0, half * .5]) line(paint, ink + "40", 2, [[x, ridge + 7], [x * 1.03, eave - 6]]);
  paint.restore();
}

const FOOT_SHADE = "#34432844"; // the soft shadow a building stands in
function drawBuilding(paint, kind, flag = true) {
  const hall = kind === "hall";
  const barracks = kind === "barracks";
  const width = hall || barracks ? 144 : 112;
  const left = -width / 2;
  const roof = barracks ? ["#e5ae50", "#bc7c36"] : ["#ec8053", "#c8523e"];

  ellipse(paint, 0, 14, width / 2 + 12, 9, FOOT_SHADE);
  // The ridge runs horizontally across the screen. Two broad roof planes
  // project above the short south wall without rotating the map grid.
  panel(paint, left, -29, width, 48, 6, "#edb96d");
  panel(paint, left, 8, width, 11, 3, barracks ? "#a5aba3" : "#a86a3f");
  drawRoof(paint, -left + 7, hall || barracks ? -89 : -76, -26, ...roof);
  panel(paint, -12, -20, 24, 39, 5, "#885034");
  ellipse(paint, 6, 1, 2, 2, "#edbd71");
  panel(paint, -16, 16, 32, 6, 3, barracks ? "#9ea59d" : "#c67e49");
  for (const x of [-width / 3, width / 3]) {
    panel(paint, x - 9, -16, 18, 18, 4, "#a5d9df");
    line(paint, "#628b99", 2, [[x, -14], [x, 0]]);
  }
  if (hall || barracks) {
    // A compact raised central gable makes the civic buildings distinct from cottages.
    outlined(paint, "#eec98a", [[-30, -22], [-30, -49], [0, -71], [30, -49], [30, -22]]);
    line(paint, "#a13f32", 9, [[-34, -46], [0, -72], [34, -46]]);
    line(paint, "#f39465", 3, [[-33, -49], [0, -74], [33, -49]]);
    panel(paint, -11, -19, 22, 38, 9, "#885034");
    if (hall) {
      panel(paint, -18, -94, 36, 32, 4, "#f0d29a");
      ellipse(paint, 0, -78, 9, 9, ink);
      ellipse(paint, 0, -78, 7, 7, "#fff2cf");
      line(paint, "#795039", 2, [[0, -84], [0, -78], [4, -75]]);
      if (flag) {
        line(paint, ink, 3, [[0, -94], [0, -125]]);
        outlined(paint, "#d95840", [[0, -124], [26, -120], [20, -109], [0, -112]], 2);
      }
    } else {
      outlined(paint, "#f6d287", [[-10, -51], [10, -51], [9, -39], [0, -34], [-9, -39]]);
      line(paint, "#aa603d", 3, [[-5, -47], [5, -38]]);
      line(paint, "#aa603d", 3, [[5, -47], [-5, -38]]);
      // Training target and banner make the barracks readable in the village.
      line(paint, "#795039", 3, [[57,-4],[62,-21]]);
      ellipse(paint, 62, -23, 11, 11, "#ead3a7");
      ellipse(paint, 62, -23, 7, 7, "#ae5036");
      ellipse(paint, 62, -23, 3, 3, "#f5dfb3");
      for (const x of [-55, 55]) {
        line(paint, ink, 3, [[x, -85], [x, -112]]);
        polygon(paint, "#d95840", [[x, -111], [x + 15, -108], [x, -101]], 1);
      }
    }
    for (const x of [-42, 42]) {
      outlined(paint, "#b95038", [[x - 6, -23], [x + 6, -23], [x + 6, -7], [x, -3], [x - 6, -7]], 2);
    }
  } else {
    panel(paint, -42, -79, 14, 31, 3, "#b87e59");
    panel(paint, -45, -82, 20, 8, 3, "#e6a474");
  }
}

// The town hall of a village, and of a town (`grand`), which has gold along its roof and a banner at each end: on a stone base, with windows in the roof, flowers, and a taller clock tower with a roof of its own.
function drawVillageHall(paint, grand) {
  drawBuilding(paint, "hall", false);
  if (grand) {
    // Gold along the ridge and the eaves, and a flag at each end of the roof.
    for (const [y, half, width] of [[-88, 58, 6], [-27, 76, 6]]) { line(paint, ink, width + 3.6, [[-half, y], [half, y]]); line(paint, "#f2c542", width, [[-half, y], [half, y]]); }
    for (const x of [-58, 58]) {
      line(paint, ink, 3, [[x, -88], [x, -122]]);
      outlined(paint, "#4c79a8", [[x, -122], [x + 22, -118], [x + 16, -112], [x + 22, -106], [x, -109]], 2);
    }
  }
  // Stone along the foot of the walls and up their corners.
  for (const side of [-1, 1]) {
    panel(paint, side < 0 ? -73 : 17, 6, 56, 14, 3, "#a9b0ab");
    for (const x of [31, 45, 59]) line(paint, "#7d8681", 1.6, [[side * x, 8], [side * x, 18]]);
    for (const [y, width] of [[-27, 11], [-16, 8], [-5, 11]]) panel(paint, side < 0 ? -73 : 73 - width, y, width, 11, 2, "#bcc3bc", ink, 1.8);
    // A window in the roof, and flowers under the one in the wall.
    outlined(paint, "#eec98a", [[side * 51 - 10, -48], [side * 51 - 10, -60], [side * 51, -70], [side * 51 + 10, -60], [side * 51 + 10, -48]], 2.2);
    line(paint, "#a13f32", 5, [[side * 51 - 13, -58], [side * 51, -71], [side * 51 + 13, -58]]);
    panel(paint, side * 51 - 5.5, -61, 11, 12, 2, "#ffe39a", ink, 1.1);
    panel(paint, side * 48 - 12, 0, 24, 6, 2, "#8d5a38", ink, 1.8);
    for (const [x, color] of [[-7, "#f2c542"], [0, "#e8705c"], [7, "#f7efe0"]]) ellipse(paint, side * 48 + x, -1.5, 3.2, 3, color);
  }
  // The taller tower covers the small one.
  panel(paint, -21, -113, 42, 51, 4, "#f0d29a");
  panel(paint, -24, -68, 48, 7, 2, "#c67e49", ink, 2);
  ellipse(paint, 0, -90, 13, 13, ink); ellipse(paint, 0, -90, 10.5, 10.5, grand ? "#f8d978" : "#fff2cf");
  line(paint, "#795039", 2.4, [[0, -98], [0, -90], [6, -86]]);
  line(paint, ink, 3, [[0, -130], [0, -149]]);
  outlined(paint, "#f2c542", [[0, -149], [24, -145], [18, -139], [24, -133], [0, -136]], 2);
  outlined(paint, grand ? "#4c79a8" : "#c8523e", [[-28, -110], [0, -136], [28, -110]], 2.6);
  line(paint, grand ? "#7fa6cc" : "#f39465", 3, [[-18, -114.5], [-1, -130]]);
  if (grand) for (const side of [-1, 1]) outlined(paint, "#4c79a8", [[side * 15 - 6, -47], [side * 15 + 6, -47], [side * 15 + 6, -29], [side * 15, -24], [side * 15 - 6, -29]], 2);
}
function drawDen(paint) {
  ellipse(paint, 0, 4, 76, 13, "#34432855");
  outlined(paint, "#8d9590", [[-66,4],[-70,-20],[-58,-44],[-36,-58],[-14,-72],[14,-70],[40,-60],[60,-42],[70,-18],[66,4]]);
  polygon(paint, "#a9b0a6", [[-58,-44],[-36,-58],[-14,-72],[14,-70],[2,-58],[-24,-46],[-46,-32]]);
  polygon(paint, "#747d79", [[40,-60],[60,-42],[70,-18],[66,4],[44,4],[50,-22]]);
  outlined(paint, "#2f2a25", [[-33,4],[-32,-20],[-20,-38],[0,-45],[20,-38],[32,-20],[33,4]]);
  polygon(paint, "#4a4038", [[-26,4],[-24,-6],[0,-11],[24,-6],[26,4]]);
  // Moss and ferns tie the rock to the woods.
  for (const [x, y, w] of [[-40,-55,17],[6,-71,20],[48,-50,13]]) { ellipse(paint, x, y, w, 6, "#5f8f48"); ellipse(paint, x - 3, y - 2, w * .6, 3, "#82b45c"); }
  for (const x of [-56, 54]) for (const lean of [-9, 0, 9]) line(paint, "#4f8240", 3, [[x, 5], [x + lean, -13 + Math.abs(lean) * .4]]);
}

function drawTent(paint) {
  ellipse(paint, 0, 3, 46, 9, "#34432855");
  smoothLine(paint, ink, 7, "M-7 -66 L0 -54 M8 -65 L0 -54");
  smoothLine(paint, "#8a5f3c", 3, "M-7 -66 L0 -54 M8 -65 L0 -54");
  smoothOutlined(paint, "#a98d62", "M-39 4 C-29 -12 -12 -37 -2 -57 C-1 -59 1 -59 2 -57 C12 -37 29 -12 39 4 C20 8 -20 8 -39 4 Z", 2);
  smoothFill(paint, "#8d7350", "M2 -57 C12 -37 29 -12 39 4 C32 6 25 6.6 18 7 C15 -13 9 -37 2 -57 Z");
  smoothOutlined(paint, "#3d2f27", "M-14 6 C-10 -8 -5 -22 0 -31 C5 -22 10 -8 13 6 C5 7 -6 7 -14 6 Z", 1.5);
  smoothOutlined(paint, "#6f5a7a", "M-30 -8 C-25 -12 -20 -12 -17 -8 C-18 -2 -22 1 -26 1 C-30 0 -31 -4 -30 -8 Z", 1.3);
}

function drawFountain(paint) {
  panel(paint, -21, -22, 42, 35, 15, "#dfcfaa");
  panel(paint, -15, -17, 30, 23, 11, "#6bb7cf", "#667971", 2);
}

function drawGarden(paint) {
  ellipse(paint, 4, 14, 72, 9, FOOT_SHADE);
  // Gold gambrel roof and a compact, fenced strip of carrots beside the barn.
  panel(paint, 5, -36, 62, 47, 6, "#9b633b");
  for (const x of [17, 35, 53]) {
    panel(paint, x - 5, -18, 10, 12, 5, "#ee9943", 2);
    line(paint, "#609643", 4, [[x, -17], [x - 4, -24]]);
    line(paint, "#609643", 4, [[x, -17], [x + 4, -24]]);
  }
  for (const y of [-32, 9]) {
    line(paint, ink, 7, [[7, y], [65, y]]);
    line(paint, "#c58c51", 3, [[7, y], [65, y]]);
    for (const x of [7, 36, 65]) panel(paint, x - 2, y - 6, 5, 12, 2, "#e2ae67", 2);
  }
  paint.save();
  paint.translate(-26, 0);
  panel(paint, -28, -37, 56, 47, 5, "#e9ad65");
  outlined(paint, "#ffcf58", [[-32, -31], [-27, -52], [-16, -67], [0, -73],
    [16, -67], [27, -52], [32, -31], [24, -27], [18, -44], [0, -53], [-18, -44], [-24, -27]], 4);
  line(paint, "#ffe38d", 3, [[-23, -53], [-14, -64], [0, -69], [14, -64], [23, -53]]);
  panel(paint, -6, -38, 12, 9, 3, "#9dc8d3", 2);
  panel(paint, -20, -23, 40, 33, 3, "#9c643b");
  line(paint, ink, 2, [[0, -22], [0, 9]]);
  for (const center of [-10, 10]) {
    line(paint, "#e4b279", 2.5, [[center - 6, -18], [center + 6, 5]]);
    line(paint, "#e4b279", 2.5, [[center + 6, -18], [center - 6, 5]]);
  }
  paint.restore();
  // Farm C's windmill rises from the roof; the blades are kept simple and static.
  line(paint, ink, 4, [[-25, -66], [-25, -99]]);
  for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    line(paint, ink, 3, [[-25, -99], [-25 + dx * 14, -99 + dy * 12]]);
    outlined(paint, "#f8e7b6", [[-25, -99], [-25 + dx * 17, -99 + dy * 20],
      [-25 + dx * 23, -99 + dy * 14]], 2);
  }
  ellipse(paint, -25, -99, 4, 4, "#a66a3b");
}

function drawLumberCamp(paint) {
  ellipse(paint, 0, 14, 65, 9, FOOT_SHADE);
  panel(paint, -55, -36, 104, 49, 6, "#775038");
  drawRoof(paint, 57, -67, -25, "#ec8053", "#c95036");
  panel(paint, -54, -26, 9, 38, 3, "#dfaa68");
  panel(paint, 39, -26, 9, 38, 3, "#dfaa68");
  for (const [x, y] of [[-36, 1], [-1, 1], [-17, -11]]) {
    panel(paint, x, y - 7, 35, 15, 7, "#bb7d46");
    ellipse(paint, x + 28, y, 5, 5, "#f4ca86");
  }
  panel(paint, -13, -46, 26, 19, 4, "#fff1c7");
  panel(paint, -7, -41, 14, 7, 3, "#b47a45", 2);
  ellipse(paint, 4, -38, 2.5, 2, "#edc88b");
}

function drawQuarry(paint) {
  ellipse(paint, 0, 14, 62, 9, FOOT_SHADE);
  outlined(paint, "#8f9897", [[-48, 11], [-43, -24], [-30, -47], [0, -56],
    [29, -47], [47, -24], [51, 11]], 3 / BUILDING_SCALE);
  panel(paint, -27, -27, 53, 40, 7, "#5d4537");
  drawRoof(paint, 33, -45, -25, "#dcab65", "#b57b45");
  panel(paint, -11, -37, 22, 13, 3, "#f5d8a3", 2);
  polygon(paint, "#8e9993", [[-6, -28], [-4, -33], [3, -34], [7, -30], [4, -27]]);
  for (const [x, y, scale] of [[-40, 4, .48], [29, 2, .65], [43, 8, .36]]) {
    paint.save();
    paint.translate(x, y);
    drawRock(paint, scale);
    paint.restore();
  }
}

function drawDock(paint) {
  // The deck, on posts that stand in the water.
  for (const x of [-76, -50, -28]) panel(paint, x - 3, 0, 7, 17, 3, "#7d5534", 2);
  panel(paint, -84, -15, 82, 22, 4, "#c4915a");
  for (let x = -74; x < -8; x += 11) line(paint, "#a37348", 1.4, [[x, -12], [x, 4]]);
  for (const x of [-81, -52]) panel(paint, x - 3.5, -25, 8, 15, 3, "#8a5f3c", 2);
  smoothLine(paint, "#e8d6a8", 2.4, "M-77 -20 C-70 -13 -62 -13 -56 -20");
  // The hut on the bank.
  panel(paint, -20, -26, 50, 40, 5, "#edb96d");
  drawRoof(paint, 32, -66, -24, "#6fb0b8", "#4a8b9c");
  panel(paint, -3, -15, 18, 29, 5, "#885034");
  ellipse(paint, 11, 1, 1.7, 1.7, "#edbd71");
  // A lantern to find it by, and an oar against the wall.
  line(paint, ink, 3.5, [[-16, 12], [-16, -34]]);
  panel(paint, -21, -44, 10, 12, 3, "#ffd879", 2);
  line(paint, "#a4703f", 3, [[24, 12], [27, -16]]);
  ellipse(paint, 27.4, -18, 3.4, 6, "#a4703f");
}

// On a stream the deck runs up or down the screen: out in front of the hut, or away behind it at its side.
function drawStreamDock(paint, facing) {
  const deck = (left, top, height, posts) => {
    for (const y of posts) for (const x of [left - 1, left + 18]) panel(paint, x, y, 7, 15, 3, "#7d5534", 2);
    panel(paint, left, top, 24, height, 4, "#c4915a");
    for (let y = top + 10; y < top + height - 4; y += 10) line(paint, "#a37348", 1.4, [[left + 4, y], [left + 20, y]]);
  };
  const up = facing === "up", hut = up ? -38 : -25;
  if (up) deck(12, -68, 80, [-66]);
  else deck(-12, 8, 50, [49]);
  for (const x of up ? [10, 31] : [-15, 7]) panel(paint, x, up ? -76 : 44, 8, 15, 3, "#8a5f3c", 2);
  // The hut on the bank.
  paint.save();
  paint.translate(hut + 20, 0);
  panel(paint, -20, -26, 50, 40, 5, "#edb96d");
  drawRoof(paint, 32, -66, -24, "#6fb0b8", "#4a8b9c");
  panel(paint, -3, -15, 18, 29, 5, "#885034");
  ellipse(paint, 11, 1, 1.7, 1.7, "#edbd71");
  line(paint, ink, 3.5, [[-16, 12], [-16, -34]]);
  panel(paint, -21, -44, 10, 12, 3, "#ffd879", 2);
  line(paint, "#a4703f", 3, [[24, 12], [27, -16]]);
  ellipse(paint, 27.4, -18, 3.4, 6, "#a4703f");
  paint.restore();
}

// Boats lie flat on the water, so they are drawn from above, turned to their heading and then squashed to the camera's tilt.
const WATER_TILT = .74;
// Logs tied together, or an open crate with stones or apples in it, low in the water.
function drawFloat(paint, { x, y, resource, number }) {
  paint.save();
  paint.translate(x, y);
  ellipse(paint, 0, 7, 32, 11, "#d8f2f066");
  ellipse(paint, 0, 7, 26, 8, "#28596666");
  paint.translate(0, Math.sin(villageTime * 1.8 + number * 1.7) * 1.8);
  paint.rotate(Math.sin(villageTime * 1.1 + number) * .05);
  if (resource === "wood") {
    for (const [left, top] of [[-25, -3], [-19, -12]]) {
      block(paint, left, top, 44, 11, 5.5, "#b07a47");
      ellipse(paint, left + 38.5, top + 5.5, 3.4, 3.4, "#f0c68c");
    }
    for (const left of [-13, 5]) line(paint, "#ead9ae", 3, [[left, -11], [left - 2, 7]]);
  } else {
    if (resource === "stone") for (const [left, top] of [[-9, -8], [9, -8], [0, -13]]) { paint.save(); paint.translate(left, top); drawRock(paint, .42); paint.restore(); }
    else for (const [left, top] of [[-10, -10], [10, -10], [0, -14]]) {
      ellipse(paint, left, top, 8, 7.6, ink); ellipse(paint, left, top, 5.8, 5.4, "#d8483a"); ellipse(paint, left - 2, top - 2, 1.7, 1.4, "#f59a86");
    }
    block(paint, -22, -9, 44, 17, 3, "#c98f50");
    line(paint, "#8f5a35", 2, [[-19, 0], [19, 0]]);
    for (const left of [-19, 13]) block(paint, left, -9, 6, 17, 1.5, "#a86a3f", ink, 2);
  }
  paint.restore();
}
function drawVessel(paint, vessel) {
  const hull = "M31 0 C24 -13 6 -16 -20 -13 C-26 -12 -27 -7 -27 0 C-27 7 -26 12 -20 13 C6 16 24 13 31 0 Z";
  const lie = (lift, shapes) => {
    paint.save();
    paint.translate(0, -lift);
    paint.scale(1, WATER_TILT);
    paint.rotate(vessel.angle);
    shapes();
    paint.restore();
  };
  const bob = Math.sin(villageTime * 2.2 + vessel.x * .01) * 1.2, moving = boat.aboard && Math.hypot(boat.vx, boat.vy) > 60;
  if (moving) lie(0, () => {
    for (const side of [-1, 1]) smoothLine(paint, "#d8f2f0aa", 2.5, `M20 ${side * 15} C0 ${side * 22} -22 ${side * 25} -44 ${side * 32}`);
  });
  paint.translate(0, bob);
  if (vessel.kind === "boat") {
    lie(-3, () => smoothFill(paint, "#28596655", hull));
    lie(0, () => smoothOutlined(paint, "#7a4a2f", hull, 3));
    lie(7, () => {
      smoothOutlined(paint, "#b87842", hull, 3);
      smoothFill(paint, "#8a5636", "M23 0 C17 -8 4 -10 -17 -8.5 C-21 -8 -21 8 -17 8.5 C4 10 17 8 23 0 Z");
      for (const x of [-13, 9]) block(paint, x - 3, -9.5, 6, 19, 2, "#d9a163", "#69482f", 1.5);
    });
  } else {
    lie(-2, () => block(paint, -27, -21, 54, 42, 6, "#28596655", null));
    lie(3, () => { for (let y = -18; y <= 18; y += 9) block(paint, -27, y - 4.5, 54, 9, 4.5, "#b07a47", "#5d3f2a", 1.8); });
    lie(3, () => { for (const x of [-17, 17]) line(paint, "#ead9ae", 2.6, [[x, -21], [x, 21]]); });
  }
  if (!boat.aboard) return;
  const riders = vessel === boat ? [king] : workers.filter(fox => fox.raft === vessel);
  const seats = riders.map((unit, index) => {
    if (vessel === boat) return { unit, x: 0, y: -5 };
    const along = index < 2 ? 12 : -13, across = index % 2 ? 10 : -10, cos = Math.cos(vessel.angle), sin = Math.sin(vessel.angle);
    return { unit, x: cos * along - sin * across, y: (sin * along + cos * across) * WATER_TILT - 2 };
  });
  for (const { unit, x, y } of seats.sort((a, b) => a.y - b.y)) {
    const leap = leapOffset(unit);
    paint.save();
    paint.translate(x + leap.x, y + leap.y);
    drawAnimal(paint, unit);
    if (unit.hp < unit.maxHp) drawCombatHealth(paint, unit);
    paint.restore();
  }
}
// How far a character jumping aboard or ashore still is from where they are going.
function leapOffset({ leap, x, y }) {
  const progress = leap ? (villageTime - leap.at) / LEAP_SECONDS : 1;
  if (progress >= 1) return { x: 0, y: 0 };
  needsDraw = true;
  return { x: (leap.x - x) * (1 - progress), y: (leap.y - y) * (1 - progress) - Math.sin(Math.PI * progress) * 26 };
}

// Heads and tails never change shape, so each is drawn once and reused by every fox.
const cachedArt = new Map();
function drawCachedArt(paint, key, drawPart, kind) {
  if (paintingLayer) { drawPart(paint, kind); return; } // the layer itself is kept
  const left = 42, top = 68, size = 76, density = 3;
  let art = cachedArt.get(key);
  if (!art) {
    art = document.createElement("canvas");
    art.width = art.height = size * density;
    const part = art.getContext("2d");
    part.scale(density, density);
    part.translate(left, top);
    drawPart(part, kind);
    cachedArt.set(key, art);
  }
  paint.drawImage(art, -left, -top, size, size);
}
// On the map, everything about a character that keeps its shape is painted once and then copied, because a big army has far too
// many curves to draw again on every frame. What moves, such as a leg or a sword, is a layer of its own that is moved around.
// The key names all that the picture depends on. Menus and other canvases are drawn directly, as they may be much larger.
const LAYER_DENSITY = 3, LAYERS_KEPT = 120;
const BODY_BOX = { left: 58, top: 92, width: 104, height: 112 }, LEG_BOX = { left: 3, top: 3, width: 13, height: 15 };
const artLayers = new Map();
let paintingLayer = false;
let glow = 0; // how much of a pale tint the character being drawn gets, from 0 to 1
function drawLayer(paint, key, { left, top, width, height }, drawPart) {
  if (paint !== ctx) { drawPart(paint); return; }
  let layer = artLayers.get(key);
  if (!layer) {
    if (artLayers.size >= LAYERS_KEPT) artLayers.clear(); // old gear, mostly
    artLayers.set(key, layer = paintLayer(left, top, width, height, drawPart));
  }
  paint.drawImage(layer.art, layer.x, layer.y, layer.width, layer.height);
  if (!glow) return;
  if (!layer.pale) {
    layer.pale = layerCanvas(layer.width, layer.height);
    const part = layer.pale.getContext("2d");
    part.drawImage(layer.art, 0, 0);
    part.globalCompositeOperation = "source-in";
    part.fillStyle = `rgb(${GLOW_COLOR})`;
    part.fillRect(0, 0, layer.pale.width, layer.pale.height);
  }
  const alpha = paint.globalAlpha;
  paint.globalAlpha = alpha * glow;
  paint.drawImage(layer.pale, layer.x, layer.y, layer.width, layer.height);
  paint.globalAlpha = alpha;
}
// Most of a box is empty, and copying empty space takes time too, so only the painted part is kept.
function paintLayer(left, top, width, height, drawPart) {
  const box = layerCanvas(width, height), part = box.getContext("2d", { willReadFrequently: true });
  part.scale(LAYER_DENSITY, LAYER_DENSITY);
  part.translate(left, top);
  paintingLayer = true;
  drawPart(part);
  paintingLayer = false;
  const pixels = new Uint32Array(part.getImageData(0, 0, box.width, box.height).data.buffer), step = LAYER_DENSITY;
  let fromX = width, fromY = height, toX = 0, toY = 0;
  pixels.forEach((pixel, i) => {
    if (!pixel) return;
    const x = Math.floor(i % box.width / step), y = Math.floor(i / box.width / step);
    fromX = Math.min(fromX, x); toX = Math.max(toX, x + 1);
    fromY = Math.min(fromY, y); toY = Math.max(toY, y + 1);
  });
  // An empty edge all around keeps the outline smooth.
  fromX = Math.max(0, fromX - 1); fromY = Math.max(0, fromY - 1); toX = Math.min(width, toX + 1); toY = Math.min(height, toY + 1);
  if (toX <= fromX || toY <= fromY) fromX = fromY = 0, toX = toY = 1; // nothing painted
  const layer = { x: fromX - left, y: fromY - top, width: toX - fromX, height: toY - fromY, pale: null };
  layer.art = layerCanvas(layer.width, layer.height);
  layer.art.getContext("2d").drawImage(box, -fromX * step, -fromY * step);
  return layer;
}
function layerCanvas(width, height) {
  const art = document.createElement("canvas");
  art.width = width * LAYER_DENSITY;
  art.height = height * LAYER_DENSITY;
  return art;
}
// Enemy settlers: rats near home, raccoons farther out, badgers farthest.
const settlerLooks = {
  rat: { tunic: "#4d3e58", tail: drawRatTail, head: drawRatHead },
  raccoon: { tunic: "#3f4b52", tail: drawRaccoonTail, head: drawRaccoonHead },
  badger: { tunic: "#59402f", tail: drawBadgerTail, head: drawBadgerHead },
};
function drawRatTail(paint) {
  const tail = "M-10 -8 C-20 -2 -25 -6 -26 -12 C-27 -19 -33 -21 -38 -16";
  smoothLine(paint, ink, 7.4, tail);
  smoothLine(paint, "#d99a8c", 3.2, tail);
}
function drawRaccoonTail(paint) {
  const tail = "M-9 -15 C-14 -9 -20 -9 -25 -13 C-29 -17 -31 -22 -35 -24 C-41 -20 -41 -7 -31 -1.4 C-22 3.4 -11 0 -7 -6 Z";
  smoothOutlined(paint, "#8d8f8c", tail, 2.2);
  paint.save();
  paint.clip(smoothPath(tail));
  for (const ring of ["M-15 -16 C-18 -10 -18 -4 -15 4", "M-25 -17 C-28 -11 -27 -4 -23 4"]) smoothLine(paint, "#454746", 5, ring);
  smoothFill(paint, "#454746", "M-35 -26 C-44 -20 -42 -15 -40 -13 C-37 -17 -33 -19 -30 -20 Z");
  paint.restore();
}
function drawBadgerTail(paint) {
  smoothOutlined(paint, "#d9d4c4", "M-11 -15 C-17 -17 -24 -15 -27 -10 C-26 -5 -18 -3 -10 -6 Z", 2.2);
}
// A dark face needs a light rim around the eye.
function drawMaskedEye(paint, x, y, size) {
  ellipse(paint, x, y, size * 1.6, size * 1.7, "#f7f1df");
  drawEye(paint, x + .5, y + .2, size);
}
function drawRatHead(paint) {
  const fur = "#8a7769";
  for (const x of [-10, 5.5]) {
    ellipse(paint, x, -46.5, 9.6, 9.8, ink);
    ellipse(paint, x, -46.5, 7.3, 7.5, fur);
    ellipse(paint, x + .4, -46, 4.9, 5.2, "#dba395");
  }
  smoothOutlined(paint, fur, "M-15 -36 C-14.4 -42 -8 -44.4 -2 -44 C5 -43.6 10 -41.4 14 -37.6 C18 -34.8 24 -32.4 28 -30.8 C29.6 -29 28.4 -26.8 26 -26.2 C20 -24 13 -22.6 6 -22.4 C-2 -22 -9 -22.8 -12.4 -26 C-15 -28.6 -15.6 -32 -15 -36 Z", 2.2);
  smoothFill(paint, "#d8c7ae", "M-10 -26.6 C-3 -30 8 -30.4 27 -28.6 C22 -25.4 12 -24 6 -23.9 C0 -23.6 -7 -24 -10 -26.6 Z");
  smoothFill(paint, "#fffaf0", "M17.4 -26.6 L18.4 -21.6 L20.6 -22 L20.8 -27 Z");
  drawEye(paint, 9, -35.4);
  smoothLine(paint, "#3e2f26", 2, "M4.4 -40 L12.4 -37.6");
  ellipse(paint, 27, -29.6, 2.4, 2.1, "#b9655c");
  smoothLine(paint, ink, 1, "M20 -28.6 L25 -33.4 M20 -28.6 L25 -23.4");
}
function drawRaccoonHead(paint) {
  const fur = "#969995";
  smoothOutlined(paint, fur, "M-15.1 -41 C-16.9 -48 -14.5 -54 -9.5 -54 C-4.5 -54 -2.5 -48 -4.1 -41 Z M1.4 -41 C-.4 -48 2 -54 7 -54 C12 -54 14 -48 12.4 -41 Z", 2.2);
  smoothFill(paint, "#4b4d4c", "M-12.1 -43 C-13.1 -47 -11.9 -50.4 -9.5 -50.4 C-6.9 -50.4 -6.1 -47 -6.9 -43 Z M4.4 -43 C3.4 -47 4.6 -50.4 7 -50.4 C9.6 -50.4 10.4 -47 9.6 -43 Z");
  const head = "M-16.4 -36 C-16 -43 -9 -46.4 -2 -46.2 C6 -46 11 -43.6 13.6 -39.4 C16 -36.6 19 -35.2 22 -33.4 C24.6 -31.4 23.6 -28.4 21 -27 C16.6 -23.8 12 -22.6 6 -22.4 C-2 -22 -9 -22.8 -13 -26 C-16 -28.6 -16.8 -32 -16.4 -36 Z";
  smoothOutlined(paint, fur, head, 2.2);
  paint.save();
  paint.clip(smoothPath(head));
  smoothFill(paint, "#f0ead8", "M-3 -41 C2 -45 10 -43 15 -38.4 L25 -33 L25 -22 L2 -22 C-4 -26 -5 -36 -3 -41 Z");
  smoothFill(paint, "#38393b", "M-9 -28 C-8 -35 -3 -40 4 -40.4 C10 -40.6 14 -37.4 16 -34.2 C14 -31.4 10 -30.6 6 -30.4 C1 -29.8 -3 -25.6 -7 -24.6 C-9 -25 -9.4 -26.4 -9 -28 Z");
  paint.restore();
  drawMaskedEye(paint, 7.4, -35.8, 1.7);
  smoothLine(paint, "#38393b", 2, "M2.4 -41.6 L11 -39.2");
  smoothFill(paint, "#33251d", "M19.6 -33 C21.6 -34.4 25 -33.4 24.6 -31 C23 -29.4 20 -30 19.6 -33 Z");
}
function drawBadgerHead(paint) {
  smoothOutlined(paint, "#4a4644", "M-14.6 -41 C-16 -47 -13.6 -50.6 -10 -50.6 C-6.4 -50.6 -4.6 -47 -5.6 -41 Z M.4 -41 C-1 -47 1.4 -50.6 5 -50.6 C8.6 -50.6 10.4 -47 9.4 -41 Z", 2.2);
  smoothFill(paint, "#efe8d6", "M-12.6 -47.4 C-11.6 -49.6 -8.4 -49.6 -7.4 -47.4 C-9 -46.4 -11 -46.4 -12.6 -47.4 Z M2.4 -47.4 C3.4 -49.6 6.6 -49.6 7.6 -47.4 C6 -46.4 4 -46.4 2.4 -47.4 Z");
  const head = "M-17.4 -35 C-17 -42 -10 -46 -2 -45.6 C6 -45.2 12 -42 16 -38.4 C20 -36.4 24 -35 26 -33 C27.4 -30.6 26 -27.6 23 -26.4 C18 -23.4 12 -21.8 5 -21.6 C-3 -21.2 -11 -22 -14.6 -25.8 C-17.2 -28.6 -17.8 -31.6 -17.4 -35 Z";
  smoothOutlined(paint, "#f2ecdc", head, 2.2);
  paint.save();
  paint.clip(smoothPath(head));
  smoothFill(paint, "#3b3837", "M-20 -41 C-10 -43 4 -42 12 -38.6 C16 -36.8 19 -34.8 20.6 -33 C16 -31.6 11 -31.6 6 -31.4 C-2 -30.8 -10 -28.6 -20 -28 Z");
  smoothFill(paint, "#8b8782", "M-20 -29 C-14 -29 -10 -27 -9 -20 L-20 -20 Z");
  paint.restore();
  drawMaskedEye(paint, 9, -35.8, 1.6);
  smoothLine(paint, "#f2ecdc", 1.6, "M4.6 -39.6 L12.6 -37.8");
  smoothFill(paint, "#33251d", "M22 -33.4 C24 -34.8 27.4 -33.8 27 -31.4 C25.4 -29.8 22.4 -30.4 22 -33.4 Z");
}
// Raccoon chieftains wear feathers in a red band, badger chieftains a horned iron helm.
function drawChieftainHelm(paint, kind) {
  if (kind === "raccoon") {
    for (const [x, y, color] of [[-10, -62, "#e9b949"], [4, -63, "#e9b949"], [-3, -68, "#f2ecdc"]]) {
      smoothOutlined(paint, color, `M${x - 1} -45 C${x - 7} -52 ${x - 5} ${y - 2} ${x} ${y - 5} C${x + 5} ${y - 2} ${x + 6} -52 ${x + 2} -45 Z`, 1.9);
      line(paint, "#38393b", 1.3, [[x + .4, -47], [x, y + 1]]);
    }
    smoothOutlined(paint, "#b8443a", "M-15.6 -41 C-10 -48 6 -49 13 -40.4 L11.4 -37.4 C4 -43.4 -8 -43 -15.8 -36.6 Z", 1.9);
    return;
  }
  for (const side of [-1, 1]) {
    const x = side * 13 - 1;
    smoothOutlined(paint, "#f2ecdc", `M${x} -48 C${x + side * 9} -49 ${x + side * 12} -56 ${x + side * 9} -65 C${x + side * 5} -59 ${x + side * 1} -57 ${x - side * 4} -55 Z`, 2);
  }
  smoothOutlined(paint, "#8b949a", "M-15.6 -41 C-15 -56 12 -57 13.6 -40.4 C5 -45 -7 -45 -15.6 -41 Z", 2.2);
  smoothLine(paint, "#d6a94a", 3, "M-14.4 -42.6 C-7 -46.6 5 -46.6 12.4 -42");
  smoothLine(paint, "#5f686e", 2, "M-1 -52 L-1 -46.6");
}
// The traveling trader, an otter who carries their goods on their back.
const traderLook = { tunic: "#3f7f86", tail: drawOtterTail, head: drawOtterHead };
function drawOtterTail(paint) {
  smoothOutlined(paint, "#8a5d42", "M-9 -13 C-16 -8 -24 -4 -36 -5 C-34 2 -20 3 -7 -4 Z", 2.2);
}
function drawOtterHead(paint) {
  const fur = "#8a5d42";
  for (const x of [-11, 7]) { ellipse(paint, x, -43, 5.6, 5.4, ink); ellipse(paint, x, -43, 3.4, 3.2, "#b98a68"); }
  smoothOutlined(paint, fur, "M-15.6 -36 C-15 -43 -8 -46 -1 -46 C8 -46 15 -42.6 18 -36.6 C22 -35 24 -32 23 -28.6 C20 -23.6 12 -22.2 5 -22 C-3 -21.8 -10 -22.6 -13 -26 C-15.6 -28.6 -16 -32 -15.6 -36 Z", 2.2);
  smoothFill(paint, "#f1dcb8", "M4 -31 C7 -35 13 -35.6 17 -34 C21 -33 23 -31 22 -28.6 C18 -24.6 11 -23.6 4 -23.6 C0 -23.6 -6 -24 -9 -26 C-4 -27 1 -28 4 -31 Z");
  drawEye(paint, 7.4, -37);
  smoothFill(paint, "#33251d", "M16 -35 C18.6 -36.6 22.4 -35.4 22 -33 C20.4 -31.4 16.8 -32 16 -35 Z");
  smoothLine(paint, ink, 1, "M12 -29.4 L4.6 -31 M12 -28 L4.4 -27.4");
}
function drawTrader(paint, trader) {
  paint.save(); paint.scale(trader.facing || 1, 1);
  // A bundle taller than the otter's shoulders, with a rolled blanket on top.
  smoothOutlined(paint, "#b9834f", "M-30 -8 C-34 -20 -32 -36 -24 -39 C-16 -41 -8 -38 -7 -30 L-7 -8 C-14 -4 -24 -4 -30 -8 Z", 2.4);
  smoothLine(paint, "#7d5233", 2.4, "M-32 -22 C-24 -19 -14 -19 -7 -22");
  smoothOutlined(paint, "#c84f3b", "M-34 -41 C-34 -47 -30 -48 -26 -48 L-10 -48 C-6 -48 -5 -46 -5 -42.6 C-5 -39 -8 -38 -11 -38 L-28 -38 C-32 -38 -34 -38.6 -34 -41 Z", 2.2);
  ellipse(paint, -29.6, -43, 3, 3.4, "#f3e2b8");
  paint.restore();
  drawAnimal(paint, trader);
}
function drawTail(paint, kind) {
  if (kind === "otter") { traderLook.tail(paint); return; }
  if (settlerLooks[kind]) { settlerLooks[kind].tail(paint); return; }
  smoothOutlined(paint, kind === "wolf" ? "#7d8995" : "#db793c", "M-9 -15 C-14 -8 -21 -7 -26 -10 C-30 -12 -33 -15 -35 -19.4 C-37 -10 -33.6 -2.6 -26 .2 C-18 2.8 -10 -1 -7 -6 Z", 2.2);
  smoothFill(paint, "#ffedc9", "M-35 -19.4 C-37 -10 -33.6 -2.6 -26.6 0 C-25 -3 -27.4 -5 -26 -10 C-30 -12 -33 -15 -35 -19.4 Z");
}
function drawHead(paint, kind) {
  if (kind === "otter") { traderLook.head(paint); return; }
  if (settlerLooks[kind]) { settlerLooks[kind].head(paint); return; }
  const stag = kind === "stag", owl = kind === "owl", wolf = kind === "wolf";
  const fur = stag ? "#bd854c" : wolf ? "#8b97a1" : "#ee863e";
  if (owl) {
    block(paint, -16, -48, 34, 27, 12, "#a66d4f");
    ellipse(paint, -2, -35, 7, 8, "#f7dfb4");
    ellipse(paint, 10, -35, 7, 8, "#f7dfb4");
    drawEye(paint, 0, -36);
    drawEye(paint, 12, -36);
    smoothFill(paint, "#e5a249", "M3.4 -33.6 C5 -34.8 9 -34.8 10.6 -33.6 C10.4 -31 8.4 -28 7 -27.2 C5.6 -28 3.6 -31 3.4 -33.6 Z");
  } else {
    if (stag) {
      smoothOutlined(paint, fur, "M-8 -43.5 C-12 -49 -18 -51 -21 -49 C-22.4 -45 -18 -38 -9 -36 Z", 2.2);
    } else {
      smoothOutlined(paint, fur, "M-14 -36 C-15.6 -43 -15.6 -49 -14.4 -52.6 C-13.6 -54.4 -12 -54.2 -10.6 -52.6 C-7 -49 -4 -46 -2 -42.6 L3 -42.6 C4.4 -47 6 -50.6 8 -53.4 C9.2 -55 10.8 -54.6 11.4 -52.6 C12.8 -47 14 -41 14 -36 Z", 2.2);
      smoothFill(paint, wolf ? "#77808b" : "#c37341", "M-12.6 -43 C-13 -46 -13 -48.6 -12.4 -50.4 C-10 -48.4 -8 -46 -6.6 -43 Z M7 -44 C7.6 -47 8.6 -49.4 9.4 -50.8 C10.4 -48 11 -45 11.2 -42 Z");
    }
    smoothOutlined(paint, fur, "M-15.4 -39 C-14 -43.4 -8 -45.4 -2 -45 C4 -44.6 9 -43.2 12 -39.8 C14.6 -37 19 -35.4 24 -33.8 C26 -32.8 25.4 -30.4 23 -28.8 C18 -25.2 13 -23.2 7 -22.7 C0 -22.1 -8 -22.8 -12 -25.8 C-15.4 -28.8 -16.4 -34 -15.4 -39 Z", 2.2);
    smoothFill(paint, "#fff0ce", "M-14 -31 C-9 -34 -3 -34.8 2 -34 C8 -33 13 -31.2 23.6 -31.6 C21 -28 14 -24.6 7 -24.1 C0 -23.5 -8 -24.2 -11.4 -26.8 C-13 -28.2 -13.8 -29.6 -14 -31 Z");
    drawEye(paint, 8.6, -36.4);
    smoothFill(paint, "#33251d", "M21 -33.8 C23 -34.6 26 -33.4 25.4 -31.4 C24 -30.2 21.2 -31 21 -33.8 Z");
  }
}
// Gear colors by tool, shared by the warriors on the map and the pictures in the Upgrades menu.
const SWORD_COLORS = ["#c9b594", "#a9b1ae", "#e0a050", "#7d93a5", "#5d6b7c"];
const SWORD_SHADES = ["#a58d69", "#7f8886", "#b0742f", "#5c7182", "#8fa1b3"];
const HILT_COLORS = ["#8a6240", "#6e7674", "#8a5a2c", "#4f5f6c", "#e9b949"];
const SHIELD_COLORS = ["#795038", "#5f7a45", "#cf8f40", "#7d93a5", "#3a4452"];
const BOW_COLORS = ["#8a5a3a", "#b8702f", "#5a3a28", "#7d93a5", "#3a4452"];
const ARROW_COLORS = ["#dcebf2", "#dcebf2", "#dcebf2", "#7d93a5", "#f7fbfd"];
const ARMOR_COLORS = ["#58853b", "#c2a06a", "#7a4f36", "#7d93a5", "#5d6b7c"];
const GOLD = "#f7cf57", LEAF = "#5f9a43", MOSS = "#7fae4a";
function drawAt(paint, x, y, turn, scale, draw) {
  paint.save();
  paint.translate(x, y); paint.rotate(turn); paint.scale(scale, scale);
  draw();
  paint.restore();
}
const drawLeaf = (paint, x, y, turn, scale, color = LEAF) => drawAt(paint, x, y, turn, scale, () =>
  smoothOutlined(paint, color, "M0 0 C-3.6 -2.6 -3.4 -7 0 -9.6 C3.4 -7 3.6 -2.6 0 0 Z", 1.4));
// The Stag King's antlers. This is the right one, growing from the head; the left one mirrors it.
const ANTLER_BRANCHES = [
  ["M0 0 C2 -8 9 -10 9 -20", "M5.6 -9 C10 -9 13 -11 14.6 -15"],
  ["M0 0 C2 -9 12 -12 11 -28", "M5.6 -9 C11 -9 16 -11 18 -17", "M10.6 -17 C15 -18 18 -21 19 -26"],
  ["M0 0 C2 -9 13 -12 12 -33", "M5.6 -9 C12 -8 18 -11 20.6 -17", "M11 -17 C17 -17 21 -21 22.4 -27", "M12 -24 C8 -27 6.6 -30 6.4 -34"],
];
function drawAntler(paint, tier) {
  for (const branch of ANTLER_BRANCHES[tier]) smoothLine(paint, ink, 6.8, branch);
  for (const branch of ANTLER_BRANCHES[tier]) smoothLine(paint, ["#94683f", "#a87848", GOLD][tier], 3.4, branch);
  if (tier === 0) {
    ellipse(paint, 3, -7, 2.8, 2, MOSS);
    ellipse(paint, 9, -14, 2, 2.8, MOSS);
    drawLeaf(paint, 9, -19, .2, .8);
  } else if (tier === 1) {
    drawLeaf(paint, 11, -27, -.35, 1.05, MOSS);
    drawLeaf(paint, 11, -27, .5, 1.05);
    drawLeaf(paint, 18.6, -25, 1, 1, MOSS);
    drawLeaf(paint, 17.6, -16, 1.5, 1.05);
    drawLeaf(paint, 9.5, -18, -1, .85, MOSS);
    drawLeaf(paint, 10, -9, 1.9, .9, MOSS);
  } else {
    smoothLine(paint, "#fff0b8", 1.1, "M3 -7 C7 -10 10.6 -14 10.8 -25");
    drawLeaf(paint, 5, -9, -1, .85);
    drawLeaf(paint, 13, -10, 1.6, .85);
    drawLeaf(paint, 13, -21, .9, .8);
  }
}
// The Wolf King's war banner, on a pole behind him.
function drawBanner(paint, tier, foot = 1) {
  smoothLine(paint, ink, 5.8, `M-17 ${foot} L-17 -76`);
  smoothLine(paint, tier ? "#7a4f36" : "#8a6240", 2.8, `M-17 ${foot} L-17 -76`);
  smoothOutlined(paint, ["#a89a80", "#3f6f9c", "#b93f35"][tier], [
    "M-17 -74 C-26 -78 -34 -69 -44 -73 L-39 -67 L-45 -63 L-38 -59 L-42 -52 L-34 -54 L-30 -50 L-26 -54 L-17 -51 Z",
    "M-17 -75 C-27 -80 -36 -70 -49 -75 L-43 -62 L-49 -49 C-36 -45 -27 -55 -17 -49 Z",
    "M-17 -75 C-27 -80 -36 -70 -53 -75 L-46 -62 L-53 -49 C-36 -45 -27 -55 -17 -49 Z",
  ][tier], 2.1);
  if (tier === 0) {
    smoothOutlined(paint, "#c7b48f", "M-33 -68 L-25 -69 L-24.4 -61 L-32 -60 Z", 1.2);
    ellipse(paint, -17, -78, 3, 3, ink);
    return;
  }
  if (tier === 1) {
    ellipse(paint, -31, -59.3, 4.9, 4, "#fff0ce");
    for (const [x, y] of [[-36.7, -64.2], [-33, -67.4], [-28.7, -67.4], [-25.2, -64.2]]) ellipse(paint, x, y, 1.9, 2.4, "#fff0ce");
  } else {
    smoothLine(paint, GOLD, 2, "M-20 -71.4 C-28 -75.4 -36 -66.6 -47 -70.6 M-20 -52.4 C-28 -57.4 -36 -49 -47 -52.6");
    smoothFill(paint, GOLD, "M-38.6 -57 L-39.7 -66 L-35.3 -62 L-32 -68 L-28.7 -62 L-24.3 -66 L-25.4 -57 Z");
  }
  smoothOutlined(paint, tier === 2 ? GOLD : "#b9c6c8", "M-17 -87 L-13 -79 L-17 -75 L-21 -79 Z", 1.7);
}
// The Owl King's flight feathers: spread when he flies, folded on his back when he stands.
const FEATHER_COLORS = ["#e9d6b4", "#5fa8b8", GOLD], INNER_FEATHERS = ["#c79a72", "#a66d4f", "#a66d4f"];
const drawFeather = (paint, x, y, turn, length, width, color) => drawAt(paint, x, y, turn, 1, () =>
  smoothOutlined(paint, color, `M-2 ${-width} C${length * .5} ${-width * 1.2} ${length} ${-width * 1.4} ${length} 0 C${length} ${width * 1.4} ${length * .5} ${width * 1.2} -2 ${width} Z`, 1.7));
function drawWing(paint, tier) {
  const count = tier ? 6 : 5, reach = [22, 25, 28][tier];
  // From beside the body out to the wing tip.
  for (let i = 0; i < count; i++) {
    const out = i / (count - 1);
    drawFeather(paint, 1 + out * 17, -1 - out * 7, 1.35 - out * 1.5, 13 + out * (reach - 13), 3.6, FEATHER_COLORS[tier]);
  }
  for (let i = 0; i < 4; i++) {
    const out = i / 3;
    drawFeather(paint, 1 + out * 14, -2 - out * 6, 1.3 - out * 1.35, 9 + out * 5, 3, INNER_FEATHERS[tier]);
  }
  smoothOutlined(paint, "#a66d4f", "M-5 -4 C2 -12 12 -15 21 -12 C24 -10 23 -6 19 -5.6 C12 -5 6 -1 1 4 C-3 5 -6 0 -5 -4 Z", 1.9);
}
function drawFoldedWing(paint, tier) {
  for (let i = 0; i < 3; i++) {
    drawFeather(paint, -15 + i * 3, -19, 1.95 - i * .18, 15 + tier * 3 - i * 2, 2.8, i === 1 ? INNER_FEATHERS[tier] : FEATHER_COLORS[tier]);
  }
  smoothOutlined(paint, "#a66d4f", "M-17 -24 C-17 -29 -10 -30 -7 -26 C-5 -21 -7 -15 -11 -13 C-15 -13 -17.6 -19 -17 -24 Z", 1.8);
}
// A King's own gear by itself, for the Upgrades menu. Drawn around the middle of a 40 by 40 picture.
function drawEmblem(paint, kind, tier) {
  if (kind === "stag") {
    paint.translate(-11, 16);
    paint.scale(.92, .92);
    drawAntler(paint, tier);
  } else if (kind === "wolf") {
    paint.scale(.72, .72);
    paint.translate(33, 60);
    drawBanner(paint, tier, -36);
  } else {
    for (const [turn, color] of [[-2.2, FEATHER_COLORS[tier]], [-1, FEATHER_COLORS[tier]], [-1.6, tier ? FEATHER_COLORS[tier] : INNER_FEATHERS[0]]]) {
      drawFeather(paint, 0, 13, turn, 27, 4, color);
    }
    ellipse(paint, 0, 13, 4.4, 4.4, ink);
    ellipse(paint, 0, 13, 2.4, 2.4, "#a66d4f");
  }
}
// One piece of gear on its own, for the Upgrades menu.
function drawTool(icon, job, part, tool) {
  outlineScale = GEAR_OUTLINE;
  drawGear(icon, job, part, tool);
  outlineScale = 1;
}
function drawGear(icon, job, part, tool) {
  icon.width = icon.height = Math.round(40 * Math.min(window.devicePixelRatio || 1, 3));
  const paint = icon.getContext("2d");
  paint.scale(icon.width / 40, icon.height / 40);
  paint.translate(20, 20);
  if (job === "king") {
    drawEmblem(paint, king.kind, tool);
  } else if (job === "swordsman" && part === "weapon") {
    paint.rotate(.75);
    const width = 3 + tool * .35, length = 16 + tool * .5;
    smoothOutlined(paint, SWORD_COLORS[tool], `M${-width} 7 L${-width} ${5 - length} L0 ${-length} L${width} ${5 - length} L${width} 7 Z`, 1.8);
    smoothLine(paint, SWORD_SHADES[tool], 1.3, `M0 5 L0 ${6 - length}`);
    smoothLine(paint, ink, 6, "M0 8 L0 15");
    smoothLine(paint, "#72513b", 2.6, "M0 8 L0 15");
    smoothLine(paint, ink, 6.4, "M-7 7.5 L7 7.5");
    smoothLine(paint, HILT_COLORS[tool], 3, "M-7 7.5 L7 7.5");
  } else if (job === "cavalry" && part === "weapon") {
    paint.rotate(-.78); paint.translate(-9, 0); paint.scale(.72, .72);
    drawLance(paint, tool);
  } else if (job === "cavalry") {
    paint.translate(-2, 14); paint.scale(.56, .56);
    drawBoar(paint, { facing: 1, step: 0, coat: "#8d6a4e", mane: "#54402f", biteUntil: 0, hurtUntil: 0, barding: tool });
  } else if (job === "spearman" && part === "weapon") {
    paint.rotate(.7);
    paint.translate(0, 6); paint.scale(.9, .72);
    drawSpear(paint, tool);
  } else if (part === "armor" && job !== "archer") {
    if (tool) { // the helmet stands behind the shield
      drawAt(paint, -5, 27, 0, .78, () => drawHelmet(paint, tool));
      paint.translate(5, 5); paint.scale(.74, .74);
    }
    smoothOutlined(paint, SHIELD_COLORS[tool], "M-12 -13 C-7 -15 -4 -15.5 0 -16 C4 -15.5 7 -15 12 -13 C13 -1 10 9 0 15 C-10 9 -13 -1 -12 -13 Z", 1.9);
    smoothLine(paint, tool === 4 ? GOLD : "#f1d9a8", 2.6, tool ? "M0 -11 L0 9 M-7.5 -4 L7.5 -4" : "M0 -11 L0 9");
  } else if (part === "weapon") {
    paint.rotate(-.5);
    smoothLine(paint, "#b89a68", 1.6, "M-3 -16 L-3 16");
    smoothLine(paint, ink, 6, "M-3 -16 C11 -12 11 12 -3 16");
    smoothLine(paint, BOW_COLORS[tool], 2.8, "M-3 -16 C11 -12 11 12 -3 16");
    smoothLine(paint, ink, 3.4, "M-12 0 L11 0");
    smoothLine(paint, "#efe0ba", 1.4, "M-12 0 L11 0");
    smoothOutlined(paint, ARROW_COLORS[tool], "M10 -4 L17 0 L10 4 Z", 1.4);
  } else {
    if (tool) {
      drawAt(paint, -1, 25, 0, .74, () => drawHood(paint, "fox", tool));
      paint.translate(4, 6); paint.scale(.72, .72);
    }
    smoothOutlined(paint, ARMOR_COLORS[tool], "M-6 -14 L-14 -9 L-11 -1 L-9 -2 L-10 14 L10 14 L9 -2 L11 -1 L14 -9 L6 -14 C3 -10 -3 -10 -6 -14 Z", 1.9);
    smoothLine(paint, "#43302a66", 1.6, tool > 1 ? "M-5 -2 L-5 9 M0 -4 L0 9 M5 -2 L5 9" : "M0 -8 L0 11");
    smoothLine(paint, "#43302a99", 2.2, "M-9 6 L9 6");
  }
}
// Head coverings come with the armor: none at first, then a hood for archers and a helmet for swordsmen, grander with each tool.
const HOOD_COLORS = [null, "#4f7d3a", "#3f6a45", "#34605a", "#24564a"];
function drawHood(paint, kind, tool, team) {
  const fox = kind === "fox", color = team ? team.dark : fox ? HOOD_COLORS[tool] : kind === "badger" ? "#6b4a36" : "#33505c";
  smoothOutlined(paint, color, "M12 -40 C6 -47 -4 -51 -12 -48 C-20 -44 -23 -34 -19 -23 C-16 -20 -11 -20 -8 -22 C-12 -29 -10 -37 -2 -39.6 C3 -41 8 -41 12 -40 Z", 2.1);
  if (!fox) return;
  if (tool === 4) smoothLine(paint, GOLD, 2, "M9 -41.8 C2 -43.2 -5 -42.6 -9.4 -38 C-13 -33 -12.4 -27 -10 -23"); // a gold hem
  else if (tool >= 2) { // a band around the hood
    smoothLine(paint, ink, 5.4, "M9.6 -41.4 C1 -44 -8 -42.6 -13 -33");
    smoothLine(paint, ["#b98a54", "#a9b7c0"][tool - 2], 2.6, "M9.6 -41.4 C1 -44 -8 -42.6 -13 -33");
  }
  const feather = "M-9 -46 C-14 -52 -20 -56 -27 -56 C-25 -50 -19 -45 -11 -43 Z";
  if (tool >= 3) drawAt(paint, -2, 5, .32, 1, () => smoothOutlined(paint, tool === 4 ? GOLD : "#d9a94a", feather, 1.6));
  smoothOutlined(paint, tool === 4 ? "#2f7a63" : "#f6ead0", feather, 1.6);
}
function drawHelmet(paint, tool) {
  const color = [null, "#8a7a5a", "#e0a050", "#7d93a5", "#4c5868"][tool];
  if (tool === 2 || tool === 3) { // a red crest, taller on iron
    const high = tool === 3 ? 3 : 0;
    smoothOutlined(paint, "#c8453a", `M4 -51 C2 ${-61 - high} -16 ${-63 - high} -23 ${-54 + high * .6} C-18 -54 -13 -52 -10 -47 Z`, 1.9);
  }
  smoothOutlined(paint, color, "M-16 -37 C-16 -49 -7 -54 0 -53 C8 -52 13 -46 13 -38.6 C4 -42 -7 -41.6 -16 -37 Z", 2.1);
  if (tool === 1) for (const [x, y] of [[-8, -47.4], [0, -48.6], [7.4, -46.6]]) ellipse(paint, x, y, 1.5, 1.5, "#e3d2a4");
  if (tool >= 3) smoothOutlined(paint, color, "M-15.6 -38 C-9 -41 -5 -41 -3 -40 C-3 -33 -5 -28 -10 -25.6 C-14.6 -29 -16.4 -33 -15.6 -38 Z", 1.9);
  if (tool < 4) { smoothLine(paint, ink, 1.6, "M-15 -39.8 C-7 -44.4 4 -45 12.4 -41.4"); return; }
  // Steel is dark, with a gold ridge and gold edges.
  smoothOutlined(paint, GOLD, "M9 -48.6 C6 -58 -8 -61 -17 -51 C-18 -48 -18 -44 -17.4 -41 C-14 -50 -4 -54 9 -48.6 Z", 1.9);
  smoothLine(paint, GOLD, 2.6, "M-15 -39.6 C-7 -44.2 4 -44.8 12.4 -41.2");
  smoothLine(paint, GOLD, 1.8, "M-5 -38 C-5.4 -33 -7 -29.6 -10 -27.4");
}
// What each new shield carries: nothing, a stripe, a boss, an iron cross and at last a golden crown.
function drawShieldMark(paint, tool) {
  if (tool === 1) line(paint, "#e3d2a4", 2.2, [[-7, -24], [-7, -13]]);
  if (tool === 2) { ellipse(paint, -7, -19, 4, 4.2, ink); ellipse(paint, -7, -19, 2.6, 2.8, "#f7dfa0"); }
  if (tool === 3) smoothLine(paint, "#dfe6e8", 2.4, "M-7 -24.6 L-7 -12 M-12 -20 L-2 -20");
  if (tool === 4) smoothFill(paint, GOLD, "M-11.6 -15.4 L-12 -22 L-9.2 -19.6 L-7 -23.6 L-4.8 -19.6 L-2 -22 L-2.4 -15.4 Z");
}
// How far a blade is turned in a pose, when it points at the target `level` radians from where it rests.
const bladeTurn = ({ ready, turn, tilt }, level) => ready * (level + tilt + turn * (turn < 0 ? 2.1 : 1.3));
// Rats jab with a fork, raccoons swing a club from the side, and badgers bring a great axe down from overhead.
function drawCampWeapon(paint, animal) {
  const tool = animal.gear.weapon.tool, metal = SWORD_COLORS[tool], shade = SWORD_SHADES[tool];
  const swing = animal.attackUntil > villageTime ? 1 - (animal.attackUntil - villageTime) / SWING_SECONDS : 0;
  const { pose } = animal;
  const strike = pose ? pose.hit : Math.sin(Math.PI * swing ** .6), pull = pose ? pose.pull : animal.windup ? windupProgress(animal) : 0;
  paint.save();
  if (animal.kind === "rat") {
    if (pose) { paint.translate(9, -15); paint.rotate(pose.tilt * pose.ready); paint.translate(strike * 15 - pull * 9, 0); }
    else paint.translate(9 + strike * 12 - pull * 9, -15);
    paint.rotate(1.32);
    drawLayer(paint, `rat fork ${tool}`, BODY_BOX, paint => {
      smoothLine(paint, ink, 5.4, "M0 17 L0 -19"); smoothLine(paint, "#a5713f", 2.4, "M0 17 L0 -19");
      const tines = "M-5.4 -31 L-5.4 -21 C-5 -17.6 5 -17.6 5.4 -21 L5.4 -31 M0 -19 L0 -32";
      smoothLine(paint, ink, 5.4, tines); smoothLine(paint, metal, 2.4, tines);
    });
  } else if (animal.kind === "raccoon") {
    paint.translate(11, -14);
    paint.rotate(pose ? .85 + bladeTurn(pose, .7) : .85 - pull * 1.8 + strike * 1.05);
    drawLayer(paint, `raccoon club ${tool}`, BODY_BOX, paint => {
      smoothOutlined(paint, "#a5713f", "M-2.4 6 L-2.6 -8 C-6 -16 -7 -26 -3 -30 C0 -32 5 -31 6.4 -27 C8 -20 5 -13 2.6 -8 L2.4 6 Z", 2);
      for (const [x, y] of [[-6, -23], [7.4, -20], [6, -28.6], [-4.4, -30]]) { ellipse(paint, x, y, 3, 3, ink); ellipse(paint, x, y, 1.7, 1.7, metal); }
    });
  } else {
    paint.translate(13, -13);
    paint.rotate(pose ? .62 + bladeTurn(pose, .8) : .62 - pull * 1.45 + strike * 1);
    drawLayer(paint, `badger axe ${tool}`, BODY_BOX, paint => {
      smoothLine(paint, ink, 6.4, "M0 14 L0 -34"); smoothLine(paint, "#7d5230", 3, "M0 14 L0 -34");
      smoothOutlined(paint, metal, "M-2 -35 C6 -37 13 -41 17 -44 C21 -36 21 -25 16 -17 C12 -21 6 -23.4 -2 -24 Z", 2.1);
      smoothLine(paint, shade, 1.6, "M13.6 -38.6 C16 -33 16 -27 13.4 -22");
      smoothOutlined(paint, metal, "M-2 -33 L-9 -36 L-9 -23 L-2 -26 Z", 1.9);
    });
  }
  paint.restore();
}
// A slinger's stone goes round and round before it flies, with more stones in a pouch at the belt.
function drawSling(paint, animal) {
  const { pose } = animal;
  const swing = pose ? pose.hit : animal.attackUntil > villageTime ? Math.sin(Math.PI * (animal.attackUntil - villageTime) / SWING_SECONDS) : 0;
  smoothOutlined(paint, "#b98a54", "M-13 -15 C-13 -18 -4 -18 -4 -15 C-3 -9 -5 -6 -8.5 -6 C-12 -6 -14 -9 -13 -15 Z", 1.8);
  for (const [x, y] of [[-10.6, -17], [-6.4, -17.4]]) { ellipse(paint, x, y, 3.2, 2.9, ink); ellipse(paint, x, y, 1.9, 1.7, "#b9bfbd"); }
  const hand = [15 + swing * 5, -23 + swing * 3];
  smoothLine(paint, ink, 7, `M9 -18 L${hand[0]} ${hand[1]}`);
  smoothLine(paint, "#8a7769", 3.4, `M9 -18 L${hand[0]} ${hand[1]}`);
  const turn = swing ? .3 + (pose?.tilt ?? 0) : pose ? 1.35 + pose.pull * Math.PI * 4 : animal.windup ? -2.2 + windupProgress(animal) * Math.PI * 2 : 1.35;
  const x = hand[0] + Math.cos(turn) * 15, y = hand[1] + Math.sin(turn) * 15;
  smoothLine(paint, ink, 3.6, `M${hand[0]} ${hand[1]} L${x} ${y}`);
  smoothLine(paint, "#e3bc7a", 1.5, `M${hand[0]} ${hand[1]} L${x} ${y}`);
  if (!swing) drawSlingStone(paint, x, y);
}
function drawSlingStone(paint, x, y) {
  smoothOutlined(paint, "#b9bfbd", `M${x - 5.6} ${y + 1} C${x - 5.6} ${y - 4} ${x - 1} ${y - 6} ${x + 2.6} ${y - 4.6} C${x + 6.6} ${y - 3} ${x + 6} ${y + 3} ${x + 2.6} ${y + 4.6} C${x - 1} ${y + 6} ${x - 5} ${y + 4.6} ${x - 5.6} ${y + 1} Z`, 1.8);
}
// A trapper carries a big coil of rope on the back, with pegs through it.
function drawRopeCoil(paint) {
  for (const x of [-21, -13]) {
    smoothLine(paint, ink, 6, `M${x} -39 L${x + 3} -12`);
    smoothLine(paint, "#b07a4a", 2.8, `M${x} -39 L${x + 3} -12`);
  }
  ellipse(paint, -17, -21, 12.4, 12.8, ink);
  ellipse(paint, -17, -21, 10.4, 10.8, "#e0c08a");
  ellipse(paint, -17, -21, 7, 7.4, "#a9814e");
  ellipse(paint, -17, -21, 5.2, 5.6, "#e0c08a");
}
// A broad plank shield with an iron rim, held out in front.
function drawTallShield(paint, animal) {
  const { team } = animal;
  const push = animal.pose ? animal.pose.hit * 9 - animal.pose.pull * 5 : animal.attackUntil > villageTime ? Math.sin(Math.PI * (animal.attackUntil - villageTime) / SWING_SECONDS) * 3 : 0;
  paint.save();
  paint.translate(push, 0);
  drawLayer(paint, "tall shield" + (team?.name ?? ""), BODY_BOX, paint => {
    smoothOutlined(paint, "#aebac0", "M6 -28 C13 -30.6 27 -30.6 34 -28 C35.4 -14 31 -3 20 3 C9 -3 4.6 -14 6 -28 Z", 2.4);
    smoothFill(paint, team?.cloth ?? "#a5713f", "M10 -24.6 C16 -26.4 24 -26.4 30 -24.6 C30.6 -14 27.6 -6 20 -1.6 C12.4 -6 9.4 -14 10 -24.6 Z");
    smoothLine(paint, team?.dark ?? "#7d5230", 1.8, "M16 -25 L16 -5 M24 -25 L24 -5");
    ellipse(paint, 20, -15, 6, 6.2, ink);
    ellipse(paint, 20, -15, 4.1, 4.3, "#dfe6e8");
  });
  paint.restore();
}
// A loop of rope pegged to the ground. It draws tight around whoever steps in.
function drawSnare(paint, snare) {
  const flying = snare.from && villageTime < snare.thrownAt + SNARE_FLIGHT;
  const share = flying ? (villageTime - snare.thrownAt) / SNARE_FLIGHT : 1;
  const x = flying ? snare.from.x + (snare.x - snare.from.x) * share : snare.x;
  const y = flying ? snare.from.y + (snare.y - snare.from.y) * share - 20 * (1 - share) - Math.sin(Math.PI * share) * 40 : snare.y;
  const wide = snare.goneAt ? 22 : flying ? 12 + 14 * share : 26, high = wide * .5;
  paint.save();
  paint.translate(x, y);
  const k = high * .55, c = wide * .55;
  const loop = `M${-wide} 0 C${-wide} ${-k} ${-c} ${-high} 0 ${-high} C${c} ${-high} ${wide} ${-k} ${wide} 0 C${wide} ${k} ${c} ${high} 0 ${high} C${-c} ${high} ${-wide} ${k} ${-wide} 0 Z`;
  if (!flying) smoothFill(paint, "#5b442f55", loop);
  smoothLine(paint, ink, 6, loop);
  smoothLine(paint, "#e6c78f", 3, loop);
  if (!flying) for (const side of [-1, 1]) {
    smoothLine(paint, ink, 6.4, `M${side * wide} -7 L${side * (wide - 2)} 5`);
    smoothLine(paint, "#b07a4a", 3, `M${side * wide} -7 L${side * (wide - 2)} 5`);
  }
  paint.restore();
}
function drawSpear(paint, tool) {
  const shaft = "M0 24 L0 -30", wide = 4.6 + tool * .35, long = 15 + tool;
  smoothLine(paint, ink, 5.6, shaft); smoothLine(paint, "#a5713f", 2.6, shaft);
  smoothOutlined(paint, SWORD_COLORS[tool], `M0 ${-30 - long} C${wide * .9} ${-30 - long * .55} ${wide} -34 0 -28 C${-wide} -34 ${-wide * .9} ${-30 - long * .55} 0 ${-30 - long} Z`, 1.9);
  smoothLine(paint, SWORD_SHADES[tool], 1.2, `M0 -32 L0 ${-26 - long}`);
  smoothLine(paint, ink, 5.6, "M-2.6 -27 L2.6 -27"); smoothLine(paint, tool === STEEL ? GOLD : "#d9553f", 3, "M-2.6 -27 L2.6 -27");
}
// Spearmen wear a band around the ears until the first armor upgrade, and then a hat with a wide brim.
function drawBrimmedHat(paint, tool) {
  if (!tool) {
    const band = "M-15.6 -37 C-8 -43 4 -44 12 -41";
    smoothLine(paint, ink, 7, band); smoothLine(paint, "#4d86a8", 3.6, band);
    return;
  }
  const color = [null, "#8a7a5a", "#e0a050", "#7d93a5", "#4c5868"][tool];
  smoothOutlined(paint, color, "M-13 -41 C-13 -52 -6 -56 0 -55 C7 -54.6 10 -49 10.4 -43 Z", 2.1);
  smoothOutlined(paint, color, "M-24 -36 C-18 -44 -8 -46 0 -46 C8 -46 15 -44.6 19 -39 C8 -42.6 -10 -41.6 -24 -36 Z", 2.1);
  if (tool === STEEL) smoothLine(paint, GOLD, 2, "M-13 -44.6 C-5 -48 4 -48 10 -46");
}
// Spearmen wear a scarf and a chest plate.
function drawScarf(paint, armor, team) {
  smoothOutlined(paint, team?.trim ?? "#3b6a88", "M-13 -26 C-5 -23 4 -23 12 -26 L12 -20 C4 -16.6 -5 -16.6 -13 -20 Z", 1.8);
  if (armor) block(paint, -9, -19, 18, 10, 3, team ? "#c2a06a" : SHIELD_COLORS[armor], ink, 1.9);
}
// Their long spear levels toward the enemy as it thrusts.
function drawHeldSpear(paint, animal) {
  const { tool } = (animal.gear ?? upgrades.spearman).weapon, { pose } = animal;
  if (pose) { // drawn far back, then the whole length of it straight at the target
    const along = pose.hit * 24 - pose.pull * 13;
    paint.save();
    paint.translate(9, -16);
    paint.rotate(pose.tilt * pose.ready);
    paint.save();
    paint.translate(along, 0);
    paint.rotate(.32 + 1.25 * pose.ready);
    drawLayer(paint, "spear " + tool, SPEAR_BOX, paint => drawSpear(paint, tool));
    paint.restore();
    paint.translate(along * .6, 0);
    drawLayer(paint, "paw", PAW_BOX, paint => { ellipse(paint, 0, 0, 4.6, 4.4, ink); ellipse(paint, 0, 0, 2.8, 2.6, "#e9843f"); });
    paint.restore();
    return;
  }
  const swing = animal.attackUntil > villageTime ? 1 - (animal.attackUntil - villageTime) / SWING_SECONDS : 0, thrust = Math.sin(Math.PI * swing ** .6);
  paint.save();
  paint.translate(9 + thrust * 14, -16);
  paint.rotate(swing ? 1.42 : .32);
  drawLayer(paint, "spear " + tool, SPEAR_BOX, paint => drawSpear(paint, tool));
  paint.restore();
  paint.save();
  paint.translate(9.6 + thrust * 14, -15.6);
  drawLayer(paint, "paw", PAW_BOX, paint => { ellipse(paint, 0, 0, 4.6, 4.4, ink); ellipse(paint, 0, 0, 2.8, 2.6, "#e9843f"); });
  paint.restore();
}
// Riders, so far only in the practice fights: a cap with a long feather.
function drawRidingCap(paint, team) {
  smoothOutlined(paint, "#f6ead0", "M-10 -48 C-16 -56 -25 -59 -33 -56 C-29 -50 -21 -45 -12 -43 Z", 1.7);
  smoothOutlined(paint, team?.dark ?? "#7f3a5c", "M-17 -39 C-17 -50 -8 -54 0 -53 C8 -52 13 -47 13 -40 C4 -43 -7 -42.6 -17 -39 Z", 2.1);
}
const SPEAR_BOX = { left: 12, top: 56, width: 24, height: 86 }, PAW_BOX = { left: 6, top: 6, width: 12, height: 12 };
// The see-through shadow under a glowing character is tinted along with it.
const mixed = (color, alpha) => `rgba(${color.map((part, i) => part + (GLOW_COLOR.split(", ")[i] - part) * glow).join(", ")}, ${alpha})`;
// A sword held out to the right.
function drawSword(paint, sword) {
  paint.save();
  paint.translate(12, -15);
  paint.rotate(1);
  const length = [25, 27, 30, 31.5, 33][sword.tool], width = [2.7, 3, 3.3, 3.5, 3.7][sword.tool];
  smoothOutlined(paint, SWORD_COLORS[sword.tool], `M${-width} -3 L${-width} ${7 - length} L0 ${-length} L${width} ${7 - length} L${width} -3 Z`, 1.9);
  line(paint, SWORD_SHADES[sword.tool], 1.2, [[0, -5], [0, 7 - length]]);
  smoothLine(paint, ink, 5.4, "M0 -2 L0 5");
  smoothLine(paint, "#72513b", 2.4, "M0 -2 L0 5");
  smoothLine(paint, ink, 5.6, "M-5.4 -3 L5.4 -3");
  smoothLine(paint, HILT_COLORS[sword.tool], 2.6, "M-5.4 -3 L5.4 -3");
  paint.restore();
}
function drawAnimal(paint, animal) {
  const flying = animal === king && flight.height > 0;
  const motion = isWarrior(animal) || animal === king && !flying ? warriorMotion(animal) : null;
  const { tool: tier } = upgrades.king.emblem;
  const settler = settlerLooks[animal.kind]; // drawEnemy paints a settler's shadow
  paint.save();
  if (motion) paint.translate(motion.x, motion.y);
  if (!flying && !settler && !isAboard(animal)) ellipse(paint, 0, 0, 18, 6, glow ? mixed([79, 119, 61], .5) : "#4f773d80");
  if (motion) paint.translate(0, -motion.lift);
  paint.scale(animal.facing, 1);
  if (motion) paint.scale(1 + motion.squash, 1 - motion.squash);
  if (flying) {
    // Each wing keeps its shape and swings from the shoulder, lifting high and dipping only a little.
    const beat = .2 + Math.sin(villageTime * 9) * .42 * flight.height, spread = .4 + .6 * flight.height;
    for (const side of [-1, 1]) {
      paint.save();
      paint.translate(side * 8, -21);
      paint.scale(side * spread, 1);
      paint.rotate(-beat);
      drawWing(paint, tier);
      paint.restore();
    }
  }
  const sway = Math.sin(animal.step) * 3;
  const stag = animal.kind === "stag";
  const owl = animal.kind === "owl";
  const wolf = animal.kind === "wolf";
  const royal = stag || owl || wolf;
  // In the practice fights each troop has a color, and all enemies share one.
  const { team } = animal;
  const tunic = team ? team.cloth : settler ? settler.tunic : animal.kind === "otter" ? traderLook.tunic : stag ? "#c84f3b" : owl ? "#795895" : wolf ? "#48759c" : animal.assignment === "archer" ? "#638f46" : animal.assignment === "spearman" ? "#4d86a8" : animal.assignment === "cavalry" ? "#a9527c" : "#e3b83e";

  const armor = isWarrior(animal) ? (animal.gear ?? upgrades[animal.assignment]).armor.tool : 0;
  const look = [animal.kind, isWarrior(animal) || animal.assignment === "cavalry" ? animal.assignment : "", animal.role, armor, royal ? tier : 0, flying, team?.name].join(" ");
  drawLayer(paint, "back " + look, BODY_BOX, paint => {
    if (wolf) drawBanner(paint, tier);
    if (animal.role === "chieftain") smoothOutlined(paint, "#9c3a33", "M-8 -30 C-18 -26 -24 -12 -27 -2 C-20 1 -8 1 0 -3 L6 -28 Z", 2.2);
    // The best armor comes with a cape.
    if (!settler && armor === 4)
      smoothOutlined(paint, animal.assignment === "archer" ? HOOD_COLORS[4] : "#7a2f38", "M-6 -30 C-16 -27 -22 -14 -25 -2 C-18 0 -10 0 -4 -3 L5 -28 Z", 2.1);
    if (!stag && !owl) drawCachedArt(paint, animal.kind + " tail", drawTail, animal.kind);
    if (animal.role === "trapper") drawRopeCoil(paint);
    if (animal.assignment === "archer" && animal.role !== "slinger") {
      // A quiver on the back, with feathered arrow ends showing over the shoulder.
      paint.save();
      paint.translate(-14, -17);
      paint.rotate(-.5);
      for (const [x, y] of [[-3, -17], [3, -18.5]]) {
        line(paint, ink, 1.8, [[x, -8], [x, y]]);
        smoothOutlined(paint, "#f6ead0", `M${x} ${y + 7} L${x - 2.6} ${y + 4} L${x - 2.6} ${y - 2} L${x} ${y + .6} L${x + 2.6} ${y - 2} L${x + 2.6} ${y + 4} Z`, 1.5);
      }
      block(paint, -6, -10, 12, 20, 4, "#8a5636", ink, 2);
      line(paint, "#e3bc7a", 2, [[-4.6, -6], [4.6, -6]]);
      paint.restore();
    }
  });
  for (const x of [-9 + sway, 4 - sway]) {
    paint.translate(x, -8);
    drawLayer(paint, "leg", LEG_BOX, paint => block(paint, 0, 0, 7, 9, 3, "#684736"));
    paint.translate(-x, 8);
  }
  drawLayer(paint, "body " + look, BODY_BOX, paint => {
    if (animal.kind === "raccoon" && animal.role !== "chieftain") smoothOutlined(paint, team?.dark ?? "#7b3f46", "M-4 -29 C-14 -27 -20 -16 -24 -3 C-17 -4 -12 -1 -7 -4 L4 -27 Z", 2);
    block(paint, -14, -29, 27, 25, 9, tunic);
    if (animal.kind === "rat") {
      smoothFill(paint, "#8d7a5c", "M-12.6 -12 L11.6 -12 L11.6 -8.4 L-12.6 -8.4 Z");
      smoothOutlined(paint, team?.trim ?? "#b5533f", "M-12 -25 C-4 -21 6 -21 12 -25 L12 -20.6 C6 -17 -4 -17 -12 -20.6 Z M-9 -20 L-14 -11 L-8.6 -12.4 L-5 -18.6 Z", 1.7);
    } else if (animal.kind === "badger") {
      smoothFill(paint, "#2f2622", "M-12.6 -13 L11.6 -13 L11.6 -9 L-12.6 -9 Z");
      block(paint, -4, -14, 7, 6, 2, "#d9a94a", ink, 1.6);
      for (const x of [-15, 8]) smoothOutlined(paint, "#7d8b93", `M${x - 2} -19 C${x - 3} -28 ${x + 10} -28 ${x + 9} -19 Z`, 1.9);
    }

    if (owl && !flying) drawFoldedWing(paint, tier);
    if (stag) for (const side of [-1, 1]) {
      paint.save();
      paint.translate(side < 0 ? -9 : 10, -43);
      paint.scale(side, 1);
      drawAntler(paint, tier);
      paint.restore();
    }
    drawCachedArt(paint, animal.kind + " head", drawHead, animal.kind);
    if (animal.assignment === "archer" && animal.kind !== "rat" && (settler || armor)) drawHood(paint, animal.kind, armor, team);
    if (animal.assignment === "swordsman" && !settler && armor) drawHelmet(paint, armor);
    if (animal.assignment === "spearman") { drawBrimmedHat(paint, armor); drawScarf(paint, armor, team); }
    if (animal.assignment === "cavalry") drawRidingCap(paint, team);
  });
  if (animal.assignment === "spearman") drawHeldSpear(paint, animal);
  if (animal.role === "slinger") drawSling(paint, animal);
  else if (settler && animal.assignment === "swordsman" && animal.role !== "shieldbearer") drawCampWeapon(paint, animal);
  else if (animal.assignment === "swordsman") {
    paint.save();
    const { pose } = animal;
    if (!pose && animal.attackUntil > villageTime) {
      const lunge=Math.sin(Math.PI*(animal.attackUntil-villageTime)/SWING_SECONDS);
      paint.translate(7*lunge,-2*lunge); paint.rotate(-.4*lunge);
    } else if (animal.windup) {
      const pull = windupProgress(animal);
      paint.translate(-5*pull, 0); paint.rotate(-.22*pull);
    }
    const { weapon: sword, armor: shield } = animal.gear ?? upgrades.swordsman;
    drawLayer(paint, `arms ${settler ? animal.kind : ""} ${animal.role} ${sword.tool} ${shield.tool} ${Boolean(pose)} ${team?.name}`, BODY_BOX, paint => {
      block(paint, -13, -26, 25, 20, 5, team?.cloth ?? settler?.tunic ?? "#a64d37");
      if (!pose) drawSword(paint, sword);
      if (!["shieldbearer", "trapper"].includes(animal.role)) {
        paint.save();
        if (!settler) {
          const size = 1.05 + shield.tool * .07; // a better shield is a bigger one
          paint.translate(-7, -17); paint.scale(size, size); paint.translate(7, 17);
        }
        smoothOutlined(paint, team?.dark ?? SHIELD_COLORS[shield.tool], "M-14 -26 C-10 -28 -4 -28 0 -26 C1.6 -19 0 -12 -7 -8 C-14 -12 -15.6 -19 -14 -26 Z", 1.9);
        drawShieldMark(paint, shield.tool);
        paint.restore();
      }
    });
    if (pose) {
      paint.translate(12, -15); paint.rotate(bladeTurn(pose, .57)); paint.translate(-12, 15);
      drawLayer(paint, "sword " + sword.tool, BODY_BOX, paint => drawSword(paint, sword));
    }
    paint.restore();
    if (animal.role === "shieldbearer") drawTallShield(paint, animal);
  } else if (animal.assignment === "archer") {
    paint.save();
    const { pose } = animal;
    const draw = pose ? pose.pull * 1.7 : animal.attackUntil > villageTime ? Math.sin(Math.PI*(animal.attackUntil-villageTime)/SWING_SECONDS) : 0;
    if (pose) { paint.translate(6, -19); paint.rotate(pose.tilt * pose.ready); paint.translate(-6 + pose.hit * 2, 19); }
    else paint.translate(-3*draw, 0);
    const { weapon: bow, armor: jerkin } = animal.gear ?? upgrades.archer;
    const tip = settler ? 0 : bow.tool * 1.6; // a better bow is a longer one, and the last two curl at the tips
    const string = paint => line(paint, "#f3dfaa", 1.5, [[13,-28-tip],[11-5*draw,-19],[13,-9+tip]]);
    drawLayer(paint, `bow ${tip} ${bow.tool} ${jerkin.tool} ${Boolean(draw)}`, BODY_BOX, paint => {
      if (jerkin.tool) block(paint, -11, -23, 21, 12, 4, ARMOR_COLORS[jerkin.tool], ink, 2);
      const thick = 3.4 + Math.min(bow.tool, 2) * .8, limb = `M13 ${-28 - tip} C${22 + tip * .4} ${-25 - tip * .5} ${23 + tip * .4} ${-13 + tip * .5} 13 ${-9 + tip}`;
      smoothLine(paint, ink, thick + 3, limb);
      smoothLine(paint, BOW_COLORS[bow.tool], thick, limb);
      if (tip > 4) {
        const tips = `M13 ${-28 - tip} L17 ${-31.6 - tip} M13 ${-9 + tip} L17 ${-5.4 + tip}`;
        smoothLine(paint, ink, 5.6, tips);
        smoothLine(paint, bow.tool === 4 ? GOLD : BOW_COLORS[3], 2.6, tips);
      }
      if (!draw) string(paint);
    });
    if (draw) string(paint);
    if (draw) {
      line(paint, "#efe0ba", 1.8, [[11 - 5 * draw, -19], [24 - 5 * draw, -19]]);
      smoothOutlined(paint, ARROW_COLORS[bow.tool], `M${(23 - 5 * draw).toFixed(1)} -21.6 L${(29 - 5 * draw).toFixed(1)} -19 L${(23 - 5 * draw).toFixed(1)} -16.4 Z`, 1.3);
    }
    paint.restore();
  }
  if (animal.militia && animal.hp > 0) {
    const jab = animal.attackUntil > villageTime ? Math.sin(Math.PI * (animal.attackUntil - villageTime) / SWING_SECONDS) : 0;
    paint.save();
    paint.translate(12 + 9 * jab, -14); paint.rotate(1.05);
    drawLayer(paint, "pitchfork", BODY_BOX, paint => {
      for (const [color, width] of [[ink, 5.6], ["#b98352", 2.6]]) smoothLine(paint, color, width, "M0 14 L0 -17");
      for (const [color, width] of [[ink, 5], ["#c3cecb", 2.2]]) smoothLine(paint, color, width, "M-6 -27 L-6 -19 C-6 -16 6 -16 6 -19 L6 -27 M0 -17 L0 -28");
    });
    paint.restore();
  }
  // The King's sword is out only near animals he hunts, as his warriors do the rest of the fighting.
  if (animal === king && !flying && king.armedUntil > villageTime) {
    const lunge = animal.attackUntil > villageTime ? Math.sin(Math.PI * (animal.attackUntil - villageTime) / SWING_SECONDS) : 0, { weapon } = upgrades.swordsman;
    paint.save();
    paint.translate(7 * lunge, -2 * lunge); paint.rotate(-.4 * lunge);
    drawLayer(paint, `royal arms ${animal.kind} ${weapon.tool}`, BODY_BOX, paint => {
      block(paint, -13, -26, 25, 20, 5, tunic);
      drawSword(paint, weapon);
    });
    paint.restore();
  }
  if (animal.role === "chieftain") drawLayer(paint, "chieftain helm " + animal.kind, BODY_BOX, paint => drawChieftainHelm(paint, animal.kind));
  const carries = royal || animal.militia ? null : animal.load?.resource ?? (animal.assignment === "food" ? "basket" : null); // a pitchfork takes both paws
  if (royal) drawLayer(paint, "crown", BODY_BOX, paint =>
    smoothOutlined(paint, "#f8cf56", "M-8.6 -48 L-11 -57 C-11 -58.6 -9.6 -58.6 -8.8 -57.6 L-4.4 -54.4 L-1 -61 C-.4 -62.4 1 -62.4 1.6 -61 L5.2 -55.4 L10.6 -58.8 C11.8 -59.4 12.6 -58.6 12.2 -57.4 L10 -48 Z", 1.9));
  else if (carries) drawLayer(paint, "carries " + carries, BODY_BOX, paint => {
    if (carries === "food" || carries === "basket") {
      block(paint, 7, -17, 17, 12, 5, "#ba7e42");
      if (carries === "food") ellipse(paint, 16, -18, 4, 3, "#e5814f");
    } else if (carries === "wood") {
      block(paint, 3, -15, 22, 9, 4, "#ba7e42");
      ellipse(paint, 21, -10, 3, 3, "#e2b174");
    } else if (carries === "stone") {
      paint.translate(15, -11);
      drawRock(paint, .45);
    }
  });
  if (isTimedWork(animal.task)) {
    paint.save();
    paint.translate(15, -19);
    paint.rotate(Math.sin(villageTime * 15) * .85);
    const builds = animal.task.type === "build";
    drawLayer(paint, builds ? "hammer" : "pick", BODY_BOX, paint => {
      line(paint, "#794a31", 4, [[0, 8], [0, -22]]);
      block(paint, -5, -24, 13, 8, 2, builds ? "#d0a075" : "#aab6ba", ink, 2);
    });
    paint.restore();
  }
  paint.restore();
}

function isVisible(item) {
  const margin = item.kind === "keep" ? KEEP_REACH : 145;
  return item.x > camera.x - margin && item.x < camera.x + camera.width + margin &&
    item.y > camera.y - margin && item.y < camera.y + camera.height + margin;
}

const KEEP_REACH = 330; // the badgers' keep is much the largest drawing
const inView = index => index.within(camera.x - KEEP_REACH, camera.y - KEEP_REACH,
  camera.x + camera.width + KEEP_REACH, camera.y + camera.height + KEEP_REACH);

// Share drawings between props of the same kind and palette.
const scenerySprites = new Map();
const COUNTRY_ART = new Set(["tree", "crate", "barrel", "cart", "empty cart", "ore vein", "mined vein", "forge", "lit forge", "cage", "open cage"]); // drawn anew in each country
function artKey(item) {
  if (!COUNTRY_ART.has(item.kind)) return item.kind + (item.grown ? " grown " + item.grown : "") + (item.facing ? " " + item.facing : item.side < 0 ? " mirrored" : ""); // a Dock faces the water
  const country = countryOf(item);
  return `${item.kind} ${country} ${item.kind === "tree" ? leafOf(item, leavesIn(country)) : ""}`;
}
// The raccoons' hall: the shape of the player's town hall in dark timber, with a masked face over the door.
function drawLodge(paint) {
  ellipse(paint, 0, 12, 92, 11, "#34432844");
  line(paint, ink, 5, [[0, -112], [0, -140]]);
  polygon(paint, "#5d7f86", [[1, -141], [28, -134], [1, -124]]);
  smoothLine(paint, ink, 2.5, "M1 -141 L28 -134 L1 -124");
  panel(paint, -70, -42, 140, 56, 6, "#8b7a68");
  for (const y of [-28, -14, 0]) line(paint, "#6d5e50", 2, [[-66, y], [66, y]]);
  drawRoof(paint, 80, -86, -36, "#6d8f95", "#4d6b72");
  outlined(paint, "#a08d78", [[-34, -40], [-34, -78], [0, -112], [34, -78], [34, -40]]);
  smoothLine(paint, ink, 9, "M-40 -72 L0 -112 L40 -72");
  smoothLine(paint, "#4d6b72", 4.5, "M-40 -72 L0 -112 L40 -72");
  // The mask.
  ellipse(paint, 0, -72, 19, 16, ink);
  ellipse(paint, 0, -72, 16.5, 13.5, "#e8e2d2");
  smoothFill(paint, "#38393b", "M-16 -76 C-9 -82 -3 -78 0 -74 C3 -78 9 -82 16 -76 C16 -68 7 -66 0 -71 C-7 -66 -16 -68 -16 -76 Z");
  for (const x of [-7.5, 7.5]) ellipse(paint, x, -74, 2.2, 2.4, "#ffd879");
  ellipse(paint, 0, -64, 2.6, 2, "#33251d");
  smoothOutlined(paint, "#3d2f27", "M-15 14 L-15 -18 C-13 -32 13 -32 15 -18 L15 14 Z", 3);
  line(paint, "#5b4638", 2, [[0, -26], [0, 13]]);
  for (const x of [-50, 34]) {
    panel(paint, x, -26, 17, 18, 3, "#ffd879");
    line(paint, ink, 2.2, [[x + 8.5, -25], [x + 8.5, -9]]);
  }
}
// The raccoons' fence of sharpened logs, and the badgers' stone rampart. Pieces overlap, so a run of them has no gaps.
function drawFence(paint, part) {
  const log = (x, y, height, color = "#a57a50") => {
    outlined(paint, color, [[x - 6, y], [x - 6, y - height + 9], [x, y - height], [x + 6, y - height + 9], [x + 6, y]]);
    line(paint, "#7b5637", 1.8, [[x + 2.5, y - 3], [x + 2.5, y - height + 14]]);
  };
  if (part === "across") {
    ellipse(paint, 0, 5, 27, 5, "#34432844");
    for (const [x, height] of [[-18, 41], [-6, 45], [6, 42], [18, 46]]) log(x, 5, height);
    line(paint, ink, 6.5, [[-25, -18], [25, -18]]); line(paint, "#d9bd8c", 3, [[-25, -18], [25, -18]]);
  } else if (part === "down") {
    for (const [y, height] of [[-37, 42], [-23, 45], [-9, 41], [5, 45]]) log(0, y, height);
  } else {
    ellipse(paint, 0, 7, 17, 6, "#34432855");
    panel(paint, -10, -62, 20, 70, 4, "#8a6240");
    panel(paint, -14, -69, 28, 11, 4, "#5d7f86");
    panel(paint, -5, -50, 10, 14, 3, "#ffd879", 2.5);
  }
}
// The front edge of a tower's platform. It is drawn again over an archer standing there.
function drawBattlement(paint) {
  panel(paint, -29, -TOWER_LIFT + 3, 58, 15, 2, "#4d4a52");
  for (const x of [-29, -8, 13]) panel(paint, x, -TOWER_LIFT - 7, 16, 13, 2, "#8b878e");
  for (const side of [-1, 1]) smoothOutlined(paint, "#efe6d2", `M${side * 27} ${-TOWER_LIFT + 15} C${side * 38} ${-TOWER_LIFT + 14} ${side * 42} ${-TOWER_LIFT + 5} ${side * 38} ${-TOWER_LIFT - 6} C${side * 34} ${-TOWER_LIFT + 3} ${side * 30} ${-TOWER_LIFT + 5} ${side * 25} ${-TOWER_LIFT + 6} Z`, 2.2);
}
function drawRampart(paint, part) {
  const face = "#6b676d", top = "#8b878e", shade = "#4d4a52";
  if (part === "across") {
    ellipse(paint, 0, 5, 27, 5, "#28222c55");
    panel(paint, -25, -40, 50, 46, 1, face);
    for (const x of [-25, 5]) panel(paint, x, -53, 20, 16, 2, top);
    for (const [x, y] of [[-17, -24], [6, -16], [-10, -5]]) line(paint, shade, 2.5, [[x, y], [x + 11, y]]);
  } else if (part === "down") {
    panel(paint, -13, -92, 26, 98, 1, face);
    paint.fillStyle = top; paint.fillRect(-11.5, -92, 23, 54);
    for (const x of [-13, 13]) line(paint, ink, 3.5, [[x, -92], [x, -38]]);
    line(paint, ink, 3, [[-13, -38], [13, -38]]);
    for (const y of [-80, -54]) line(paint, shade, 2.5, [[-5, y], [6, y]]);
  } else if (part === "tower") {
    ellipse(paint, 0, 8, 29, 7, "#28222c66");
    outlined(paint, face, [[-24, 9], [-21, -TOWER_LIFT], [21, -TOWER_LIFT], [24, 9]]);
    polygon(paint, shade, [[11, 7], [10, -TOWER_LIFT + 2], [19, -TOWER_LIFT + 2], [22, 7]]);
    for (const [x, y] of [[-14, -44], [-4, -28], [-16, -12]]) line(paint, shade, 2.5, [[x, y], [x + 11, y]]);
    drawBattlement(paint);
  } else {
    ellipse(paint, 0, 7, 22, 6, "#28222c66");
    outlined(paint, face, [[-18, 8], [-16, -74], [16, -74], [18, 8]]);
    polygon(paint, shade, [[7, 6], [6, -72], [14, -72], [16, 6]]);
    panel(paint, -21, -86, 42, 15, 2, shade);
    outlined(paint, "#7a2f2c", [[-20, -86], [0, -118], [20, -86]]);
    for (const side of [-1, 1]) smoothOutlined(paint, "#efe6d2", `M${side * 15} -87 C${side * 26} -88 ${side * 30} -96 ${side * 26} -106 C${side * 22} -98 ${side * 17} -96 ${side * 10} -95 Z`, 2.2);
    smoothOutlined(paint, "#ffb13d", "M-5 -44 L-5 -56 L0 -64 L5 -56 L5 -44 Z", 2.5);
  }
}
// A house in the badgers' town, or their barracks, in the keep's stone, dark red roofs, horns and lit windows.
function drawBadgerBuilding(paint, barracks) {
  const width = barracks ? 144 : 112, left = -width / 2, top = barracks ? -89 : -76, bone = "#efe6d2", stone = "#6b676d", shade = "#4d4a52";
  ellipse(paint, 0, 14, width / 2 + 12, 9, "#28222c55");
  if (!barracks) { panel(paint, 26, -96, 16, 34, 2, stone); panel(paint, 23, -99, 22, 8, 2, "#8b878e"); }
  panel(paint, left, -29, width, 48, 3, "#8d7b69");
  // Timbers over the plaster, on a foot of stone.
  for (const x of [left + 5, -23, 23, width / 2 - 5]) line(paint, "#4b3a31", 5, [[x, -26], [x, 8]]);
  panel(paint, left - 2, 6, width + 4, 13, 2, stone);
  for (let x = left + 12; x < width / 2 - 8; x += 22) line(paint, shade, 2.2, [[x, 12], [x + 9, 12]]);
  drawRoof(paint, -left + 7, top, -26, "#7a2f2c", "#561f20");
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 12);
    smoothOutlined(paint, bone, `M${x - side * 7} ${top + 5} C${x + side * 9} ${top + 5} ${x + side * 17} ${top - 6} ${x + side * 12} ${top - 20} C${x + side * 7} ${top - 9} ${x} ${top - 7} ${x - side * 9} ${top - 6} Z`, 2.4);
    panel(paint, side * width / 3 - 7, -17, 14, 17, 2, "#ffb13d");
    line(paint, ink, 2.2, [[side * width / 3, -16], [side * width / 3, -1]]);
  }
  if (barracks) {
    outlined(paint, "#8d7b69", [[-30, -22], [-30, -49], [0, -73], [30, -49], [30, -22]]);
    line(paint, ink, 11, [[-34, -46], [0, -74], [34, -46]]); line(paint, "#7a2f2c", 6, [[-34, -46], [0, -74], [34, -46]]);
    // Crossed axes over the door, and a banner on each side.
    for (const side of [-1, 1]) {
      line(paint, ink, 5, [[side * -11, -31], [side * 9, -51]]); line(paint, "#8a5f3c", 2.4, [[side * -11, -31], [side * 9, -51]]);
      smoothOutlined(paint, "#93a4b3", `M${side * 4} -52 C${side * 9} -60 ${side * 18} -56 ${side * 17} -45 C${side * 14} -47 ${side * 11} -46 ${side * 9} -44 Z`, 2);
      panel(paint, side * 37 - 6, -30, 12, 25, 1, "#a3302c");
      line(paint, bone, 2.4, [[side * 37, -27], [side * 37, -11]]);
    }
  }
  panel(paint, -12, -21, 24, 40, 5, "#3a2c28");
  line(paint, shade, 2, [[0, -17], [0, 16]]);
  ellipse(paint, 6, 1, 2, 2, "#ffb13d");
}
// The badgers' keep, the hardest place on the map: black towers with spiked roofs around a great hall, whose gate is
// the open mouth of a badger's skull.
function drawKeep(paint, taken = false) {
  const stone = "#6b676d", shade = "#4d4a52", deep = "#38353d", roof = "#7a2f2c", roofShade = "#561f20", glow = "#ffb13d", bone = "#efe6d2";
  const wall = (left, top, width, bottom, color, teeth) => {
    const step = width / (teeth * 2 - 1), points = [[left, bottom], [left, top]];
    for (let i = 0; i < teeth * 2 - 1; i++) {
      const y = i % 2 ? top + 12 : top;
      points.push([left + i * step, y], [left + (i + 1) * step, y]);
    }
    outlined(paint, color, [...points, [left + width, bottom]], SCENERY_LINE, 2);
  };
  const bricks = (left, top, width, height) => {
    for (let y = top, row = 0; y < top + height; y += 19, row++) {
      for (let x = left + (row % 2) * 17; x < left + width - 10; x += 36) line(paint, shade, 2.5, [[x, y], [x + 11, y]]);
    }
  };
  const window = (x, y, size = 1) => {
    smoothOutlined(paint, glow, `M${x - 5 * size} ${y + 11 * size} L${x - 5 * size} ${y - 3 * size} L${x} ${y - 13 * size} L${x + 5 * size} ${y - 3 * size} L${x + 5 * size} ${y + 11 * size} Z`, 3);
    line(paint, ink, 2, [[x, y - 10 * size], [x, y + 10 * size]]);
  };
  const spire = (x, base, half, height) => {
    line(paint, ink, 5, [[x, base - height + 6], [x, base - height - 22]]);
    outlined(paint, roof, [[x - half, base], [x, base - height], [x + half, base]]);
    polygon(paint, roofShade, [[x + 2, base - 2], [x + 1, base - height + 8], [x + half - 5, base - 2]]);
    for (const side of [-1, 1]) smoothOutlined(paint, bone, `M${x + side * (half - 6)} ${base - 2} C${x + side * (half + 9)} ${base - 5} ${x + side * (half + 13)} ${base - 16} ${x + side * (half + 9)} ${base - 27} C${x + side * (half + 4)} ${base - 17} ${x + side * (half - 2)} ${base - 14} ${x + side * (half - 10)} ${base - 12} Z`, 2.5);
  };
  const tower = (x, half, top, spireHeight) => {
    outlined(paint, stone, [[x - half, 12], [x - half + 4, top], [x + half - 4, top], [x + half, 12]]);
    polygon(paint, shade, [[x + half * .45, 10], [x + half * .4, top + 2], [x + half - 6, top + 2], [x + half - 2, 10]]);
    bricks(x - half + 9, top + 34, half * 1.3, -top - 40);
    wall(x - half - 5, top - 14, half * 2 + 10, top + 12, shade, 4);
    spire(x, top - 12, half + 3, spireHeight);
  };
  const banner = (x, y, height) => {
    line(paint, ink, 5, [[x - 14, y], [x + 14, y]]);
    outlined(paint, taken ? "#527a3a" : "#9c2f2b", [[x - 11, y + 1], [x + 11, y + 1], [x + 11, y + height], [x + 5, y + height - 9], [x, y + height + 3], [x - 5, y + height - 9], [x - 11, y + height]], SCENERY_LINE, 2);
    if (taken) smoothFill(paint, GOLD, `M${x - 7} ${y + 27} L${x - 8} ${y + 14} L${x - 3.5} ${y + 19} L${x} ${y + 11} L${x + 3.5} ${y + 19} L${x + 8} ${y + 14} L${x + 7} ${y + 27} Z`);
    else line(paint, bone, 5, [[x, y + 5], [x, y + height - 12]]);
  };
  ellipse(paint, 0, 12, 192, 17, "#28222c66");
  // The great hall behind, and the four towers.
  tower(-78, 27, -170, 66);
  tower(78, 27, -170, 66);
  wall(-62, -206, 124, -60, shade, 5);
  bricks(-50, -176, 100, 30);
  spire(0, -200, 40, 84);
  for (const x of [-34, 0, 34]) window(x, -164, 1.15);
  window(-80, -128); window(76, -128);
  wall(-128, -104, 256, 12, stone, 9);
  bricks(-116, -78, 60, 70); bricks(66, -78, 60, 70);
  tower(-148, 32, -132, 74);
  tower(148, 32, -132, 74);
  window(-150, -98, 1.2); window(146, -98, 1.2);
  banner(-150, -72, 50); banner(146, -72, 50);
  // The gate: a badger's skull, whose eyes burn until the stronghold falls.
  smoothOutlined(paint, bone, "M-58 -76 C-62 -116 -34 -138 0 -138 C34 -138 62 -116 58 -76 C57 -62 50 -54 48 -44 L46 12 L-46 12 L-48 -44 C-50 -54 -57 -62 -58 -76 Z", 4.5);
  smoothFill(paint, deep, "M-46 -112 C-38 -128 -24 -132 -17 -131 C-14 -112 -15 -92 -20 -78 L-52 -70 C-57 -84 -54 -100 -46 -112 Z M46 -112 C38 -128 24 -132 17 -131 C14 -112 15 -92 20 -78 L52 -70 C57 -84 54 -100 46 -112 Z");
  for (const side of [-1, 1]) {
    smoothOutlined(paint, "#1f1a20", `M${side * 13} -78 C${side * 18} -92 ${side * 36} -100 ${side * 46} -96 C${side * 48} -82 ${side * 34} -70 ${side * 13} -78 Z`, 3);
    if (taken) continue;
    ellipse(paint, side * 30, -85, 7.5, 6.5, "#e8542a");
    ellipse(paint, side * 30, -85, 4, 3.6, "#ffd257");
  }
  smoothFill(paint, "#1f1a20", "M-9 -62 C-9 -70 -3 -73 0 -73 C3 -73 9 -70 9 -62 C5 -57 2 -60 0 -62 C-2 -60 -5 -57 -9 -62 Z");
  smoothOutlined(paint, "#1f1a20", "M-36 12 L-37 -34 C-34 -52 34 -52 37 -34 L36 12 Z", 4);
  ellipse(paint, 0, 6, 30, 6, "#b5442a88");
  for (const x of [-24, -12, 0, 12, 24]) line(paint, "#7d7a80", 3.5, [[x, -42], [x, 10]]);
  for (const y of [-24, -7]) line(paint, "#7d7a80", 3, [[-35, y], [35, y]]);
  for (const [x, length] of [[-28, 26], [-10, 13], [10, 13], [28, 26]]) smoothOutlined(paint, bone, `M${x - 7} -46 L${x + 7} -46 L${x} ${length - 46} Z`, 2.5);
  // Braziers and sharpened stakes along the foot of the wall.
  for (const side of [-1, 1]) {
    for (const x of [92, 106, 120]) outlined(paint, "#8a6240", [[side * x - 5, 16], [side * x - 4, -12], [side * (x + 5), -27], [side * x + 5, -12], [side * x + 5, 16]]);
    line(paint, ink, 7, [[side * 66, 14], [side * 66, -14]]);
    smoothOutlined(paint, "#e8542a", `M${side * 66 - 10} -20 C${side * 66 - 14} -34 ${side * 66 - 3} -38 ${side * 66 - 2} -50 C${side * 66 + 8} -42 ${side * 66 + 14} -32 ${side * 66 + 10} -20 Z`, 2.5);
    smoothFill(paint, "#ffd257", `M${side * 66 - 5} -20 C${side * 66 - 7} -29 ${side * 66} -31 ${side * 66 + 1} -38 C${side * 66 + 6} -31 ${side * 66 + 7} -26 ${side * 66 + 5} -20 Z`);
    outlined(paint, deep, [[side * 66 - 14, -21], [side * 66 + 14, -21], [side * 66 + 8, -9], [side * 66 - 8, -9]]);
  }
}
// Scenery is painted at this many pixels to a unit of the map, so that it stays sharp when a phone or a big screen enlarges it.
const SCENERY_DENSITY = 2.5;
function sceneryCanvas(width, height) {
  const surface = document.createElement("canvas");
  surface.width = width * SCENERY_DENSITY; surface.height = height * SCENERY_DENSITY;
  const paint = surface.getContext("2d");
  paint.scale(SCENERY_DENSITY, SCENERY_DENSITY);
  return { surface, paint };
}
// The artwork, with its size on the map: `sprite` itself has more pixels than that.
function getScenerySprite(item) {
  const key = artKey(item);
  if (scenerySprites.has(key)) return scenerySprites.get(key);
  const originX = item.kind.endsWith("keep") ? 200 : 104;
  const originY = item.kind.endsWith("keep") ? 318 : 152;
  const artWidth = originX * 2, artHeight = originY + (item.facing === "down" ? 80 : 32); // room for a deck in front
  const { surface: sprite, paint } = sceneryCanvas(artWidth, artHeight);
  paint.translate(originX, originY);
  paintScenery(paint, item);
  // Sample the painted silhouette, including transparent gaps between fence posts. One sample per unit of the map is enough.
  const small = document.createElement("canvas");
  small.width = artWidth; small.height = artHeight;
  const sampler = small.getContext("2d", { willReadFrequently: true });
  sampler.translate(originX, originY);
  paintScenery(sampler, item);
  const pixels = sampler.getImageData(0, 0, artWidth, artHeight).data;
  const opacity = Uint8Array.from({ length: artWidth * artHeight }, (_, index) => pixels[index * 4 + 3]);
  const artwork = { sprite, artWidth, artHeight, originX, originY, opacity };
  scenerySprites.set(key, artwork);
  return artwork;
}
function paintScenery(paint, item) {
  if (item.side < 0) paint.scale(-1, 1);
  const country = COUNTRY_ART.has(item.kind) ? countryOf(item) : "", leaves = leavesIn(country);
  groundShade = country ? COUNTRIES[country].shade : GRASS_SHADE;
  switch (item.kind) {
    case "dock": if (item.facing) drawStreamDock(paint, item.facing); else drawDock(paint); break;
    case "tree": drawTree(paint, leaves[leafOf(item, leaves)]); break;
    case "golden tree": drawTree(paint, ["#e8b02f", "#f7cf57", "#ffeaa0"]); break;
    case "crate": drawCrate(paint); break;
    case "barrel": drawBarrel(paint); break;
    case "splinters": drawSplinters(paint); break;
    case "torn tent": drawTornTent(paint); break;
    case "forge": case "lit forge": drawForge(paint, item.kind === "lit forge"); break;
    case "cage": case "open cage": drawCage(paint, item.kind === "open cage"); break;
    case "cart": case "empty cart": drawCart(paint, item.kind === "empty cart"); break;
    case "ore vein": case "mined vein": drawOreVein(paint, item.kind === "mined vein"); break;
    case "hall": if (item.grown) drawVillageHall(paint, item.grown > 1); else drawBuilding(paint, "hall"); break;
    case "outpost": drawOutpost(paint); break;
    case "cottage": drawBuilding(paint, "cottage"); break;
    case "berries": case "bare berries": drawBerryBush(paint, item.kind === "berries"); break;
    case "garden": drawGarden(paint); break;
    case "tower": drawTower(paint); break;
    case "mill": drawLumberCamp(paint); break;
    case "quarry": drawQuarry(paint); break;
    case "barracks": drawBuilding(paint, "barracks"); break;
    case "fountain": drawFountain(paint); break;
    case "den": drawDen(paint); break;
    case "tent": drawTent(paint); break;
    case "lodge": drawLodge(paint); break;
    case "badger house": case "badger barracks": drawBadgerBuilding(paint, item.kind === "badger barracks"); break;
    case "keep": case "taken keep": drawKeep(paint, item.kind === "taken keep"); break;
    case "fence across": case "fence down": case "fence post": drawFence(paint, item.kind.slice(6)); break;
    case "rampart across": case "rampart down": case "rampart post": case "rampart tower": drawRampart(paint, item.kind.slice(8)); break;
  }
  groundShade = GRASS_SHADE;
}
// The village's own tower: a stone foot, a boarded platform and a green roof, with an archer looking out.
function drawTower(paint) {
  ellipse(paint, 0, 8, 38, 9, "#34432844");
  outlined(paint, "#a5aba3", [[-27, 8], [-22, -34], [22, -34], [27, 8]]);
  polygon(paint, "#8d9996", [[-24, 5], [-22, -9], [22, -9], [24, 5]]);
  for (const [x, y] of [[-12, -22], [10, -26], [-15, -2], [15, -4], [13, -15]]) panel(paint, x - 5, y - 3, 10, 6, 2.5, "#c3c9bd");
  panel(paint, -8, -17, 16, 25, 6, "#885034");
  outlined(paint, "#edb96d", [[-18, -32], [-20, -66], [20, -66], [18, -32]]);
  for (const x of [-7, 7]) line(paint, "#c4915a", 2, [[x, -63], [x, -36]]);
  for (const side of [-1, 1]) { line(paint, ink, 8, [[side * 25, -66], [side * 25, -112]]); line(paint, "#a86a3f", 3.5, [[side * 25, -66], [side * 25, -112]]); }
  paint.save(); paint.translate(0, -58); paint.scale(.7, .7);
  drawAnimal(paint, { kind: "fox", assignment: "archer", facing: 1, step: 0 });
  paint.restore();
  panel(paint, -32, -77, 64, 19, 4, "#c98f50");
  for (const x of [-16, 0, 16]) line(paint, "#8f5a35", 2, [[x, -74], [x, -61]]);
  outlined(paint, "#5d8a4a", [[-40, -112], [0, -140], [40, -112]]);
  polygon(paint, "#446c39", [[2, -135], [35, -114], [2, -114]]);
}
// A building beaten down by raiders: darkened, with cracks across it.
const brokenSprites = new Map();
function getBrokenSprite(item) {
  const key = artKey(item);
  if (brokenSprites.has(key)) return brokenSprites.get(key);
  const { sprite, originX, originY } = getScenerySprite(item), broken = document.createElement("canvas");
  broken.width = sprite.width; broken.height = sprite.height;
  const paint = broken.getContext("2d");
  paint.drawImage(sprite, 0, 0);
  paint.globalCompositeOperation = "source-atop";
  paint.fillStyle = "rgba(58,40,44,.5)";
  paint.fillRect(0, 0, broken.width, broken.height);
  paint.scale(SCENERY_DENSITY, SCENERY_DENSITY);
  paint.translate(originX, originY);
  for (const crack of [[[-34, -66], [-22, -48], [-30, -34], [-14, -14], [-20, 4]], [[30, -74], [20, -56], [32, -42], [22, -22], [30, -4]], [[-4, -92], [6, -74], [-4, -60]]]) {
    line(paint, "#2a1c1c", 4, crack);
  }
  brokenSprites.set(key, broken);
  return broken;
}
function drawTowerRange({ x, y }, range = towerRange()) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, range, 0, Math.PI * 2);
  ctx.fillStyle = "#fffdf522"; ctx.fill();
  ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = "#fffdf5cc"; ctx.stroke();
  ctx.restore();
}
function drawSmoke(site) {
  for (let puff = 0; puff < 3; puff++) {
    const age = (villageTime * .45 + puff / 3) % 1;
    ctx.globalAlpha = .55 * Math.sin(Math.PI * age);
    ellipse(ctx, site.x - 6 + puff * 9 + Math.sin(age * 5 + puff) * 7, site.y - 62 - age * 62, 8 + age * 12, 7 + age * 10, "#6b6468");
  }
  ctx.globalAlpha = 1;
}
// A timber lookout tower with a red roof and the village's flag.
function drawOutpost(paint) {
  ellipse(paint, 0, 8, 38, 8, "#28222c44");
  for (const side of [-1, 1]) {
    line(paint, ink, 11, [[side * 27, 6], [side * 19, -66]]);
    line(paint, "#a86a3f", 5.5, [[side * 27, 6], [side * 19, -66]]);
  }
  for (const [from, to] of [[[-24, -14], [21, -44]], [[24, -14], [-21, -44]]]) {
    line(paint, ink, 8, [from, to]);
    line(paint, "#c67e49", 3.5, [from, to]);
  }
  panel(paint, -9, -26, 18, 34, 3, "#885034");
  panel(paint, -31, -86, 62, 26, 4, "#edb96d");
  for (const x of [-14, 0, 14]) line(paint, "#a86a3f", 2, [[x, -83], [x, -63]]);
  for (const side of [-1, 1]) { line(paint, ink, 8, [[side * 24, -86], [side * 24, -104]]); line(paint, "#a86a3f", 3.5, [[side * 24, -86], [side * 24, -104]]); }
  outlined(paint, "#ec8053", [[-38, -102], [0, -130], [38, -102]]);
  polygon(paint, "#c8523e", [[3, -126], [34, -104], [3, -104]]);
  line(paint, ink, 3, [[0, -130], [0, -148]]);
  outlined(paint, "#f7cf57", [[1, -148], [18, -142], [1, -136]], 2);
}
// Cached white silhouettes follow the actual artwork, without a ground circle.
const resourceHighlights = new Map();
function getResourceHighlight(kind) {
  if (resourceHighlights.has(kind)) return resourceHighlights.get(kind);
  const { surface: sprite, paint } = sceneryCanvas(208, 184);
  paint.translate(104, 152);
  if (kind === "tree") {
    // Trace the canopy and trunk, leaving out the painted ground shadow.
    smoothOutlined(paint, "#fff", TREE_TRUNK);
    smoothOutlined(paint, "#fff", TREE_LEAVES, 2.8);
  } else drawRock(paint, 1);
  paint.setTransform(1, 0, 0, 1, 0, 0);
  paint.globalCompositeOperation = "source-in";
  paint.fillStyle = "#fffdf5"; paint.fillRect(0, 0, sprite.width, sprite.height);
  // Bake the outline once per resource type to keep the live render inexpensive.
  const { surface: outline, paint: output } = sceneryCanvas(208, 184);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    output.drawImage(sprite, Math.cos(angle) * 2.5, Math.sin(angle) * 2.5, 208, 184);
  }
  resourceHighlights.set(kind, outline);
  return outline;
}
const buildingHighlights = new Map();
function getBuildingHighlight(item) {
  if (buildingHighlights.has(artKey(item))) return buildingHighlights.get(artKey(item));
  const { sprite, artWidth, artHeight } = getScenerySprite(item);
  // The outline follows the building itself, without the faint shadow at its foot.
  const { surface: solid, paint: shape } = sceneryCanvas(artWidth, artHeight);
  shape.drawImage(sprite, 0, 0, artWidth, artHeight);
  const pixels = shape.getImageData(0, 0, solid.width, solid.height);
  for (let index = 3; index < pixels.data.length; index += 4) if (pixels.data[index] <= 80) pixels.data[index] = 0;
  shape.putImageData(pixels, 0, 0);
  const { surface: outline, paint } = sceneryCanvas(artWidth, artHeight);
  for (let i = 0; i < 8; i++) paint.drawImage(solid, Math.cos(i * Math.PI / 4) * 3, Math.sin(i * Math.PI / 4) * 3, artWidth, artHeight);
  paint.globalCompositeOperation = "source-in";
  paint.fillStyle = "#fffdf5"; paint.fillRect(0, 0, outline.width, outline.height);
  buildingHighlights.set(artKey(item), outline);
  return outline;
}
function drawResourceHighlight(paint, kind, x, y, size = 1) {
  const outline = getResourceHighlight(kind);
  paint.save(); paint.globalAlpha *= .9;
  paint.drawImage(outline, x - 104 * size, y - 152 * size, 208 * size, 184 * size);
  paint.restore();
}
const scenery = [...landmarks, ...berryBushes].map(item => item.kind === "rock" ? item : ({ ...item, source: item, ...getScenerySprite(item) }));
const sceneryIndex = makeIndex(scenery);
const previewSprites = new Map();

function getPreviewSprite(item, valid) {
  const key = artKey(item) + (valid ? ":valid" : ":invalid");
  if (previewSprites.has(key)) return previewSprites.get(key);
  const art = getScenerySprite(item);
  const sprite = document.createElement("canvas");
  sprite.width = art.sprite.width;
  sprite.height = art.sprite.height;
  const paint = sprite.getContext("2d");
  paint.drawImage(art.sprite, 0, 0);
  paint.globalCompositeOperation = "source-atop";
  paint.globalAlpha = .6;
  paint.fillStyle = valid ? "#57c668" : "#e54e46";
  paint.fillRect(0, 0, sprite.width, sprite.height);
  previewSprites.set(key, sprite);
  return sprite;
}

function isTimedWork(task) {
  return (task?.type === "build" || task?.type === "extract") && task.readyAt !== null;
}

function drawWorkTimer(target, y) {
  const progress = target.progress || 0;
  const left = target.x - 27;
  block(ctx, left, y, 54, 6, 3, "#6c4b34", null);
  if (progress > 0) block(ctx, left, y, 54 * progress, 6, 3, "#f7c962", null);
}

function drawOrderStatus(target, y) {
  const active = isTimedWork(target.claimed?.task);
  if (active) {
    drawWorkTimer(target, y);
    return;
  }
  const previousActive = wildResource(target) && workers.some(fox => fox.task?.type === "extract" &&
    fox.task.target !== target && fox.task.readyAt !== null && wildResource(fox.task.target) === wildResource(target));
  drawPill(target.x, y, previousActive && target.claimed ? "Queued" : target.claimed ? "On the way" :
    target.blockedVersion === terrainVersion ? "Can't reach" : "Queued");
}

// Marks a villager who has nothing to do. The others show what they do by what they carry and hold.
function drawIdleMark(paint) {
  for (const [x, y, size] of [[4, -62, 5], [13, -73, 7]]) {
    for (const [color, width] of [[ink, 6], ["#fffbf0", 2.6]]) smoothLine(paint, color, width, `M${x - size / 2} ${y - size / 2} h${size} l${-size} ${size} h${size}`);
  }
}

// Labels in the world look like the goal's box, and are never smaller on the screen than LABEL_SIZE, however far the view is.
const LABEL_SIZE = 13;
function drawPill(x, y, label, size = LABEL_SIZE) {
  size = Math.max(size, LABEL_SIZE * camera.width / canvas.clientWidth);
  ctx.font = `600 ${size}px "Woodland Slab", Georgia, serif`;
  ctx.textAlign = "center";
  const width = ctx.measureText(label).width + size * 1.3;
  block(ctx, x - width / 2, y, width, size * 1.65, size * .55, "#f3e2b8", ink, size * .11);
  ctx.fillStyle = ink;
  ctx.fillText(label, x, y + size * 1.17);
}

// The first cart says what to do with it, until one has been opened.
function drawCartTip() {
  const carts = finds.filter(find => find.kind === "cart"), cart = !carts.length || carts.some(find => find.claimed) ? null : nearestOf(carts, king);
  if (!cart || inFight() || !isVisible(cart)) return;
  const [title, text] = ["Abandoned cart found!", "Walk up to it for supplies."], y = cart.y + 24;
  const small = LABEL_SIZE * camera.width / canvas.clientWidth, large = small * 1.2;
  ctx.textAlign = "center";
  ctx.font = `600 ${small}px Nunito, system-ui`;
  const width = ctx.measureText(text).width + small * 1.6;
  block(ctx, cart.x - width / 2, y, width, small * 3.4, small * .65, "#f3e2b8", ink, small * .11);
  ctx.fillStyle = ink;
  ctx.fillText(text, cart.x, y + small * 2.7);
  ctx.font = `600 ${large}px "Woodland Slab", Georgia, serif`;
  ctx.fillText(title, cart.x, y + small * 1.4);
}

// Farms without a fox say so, unless there is plenty of food and they are empty on purpose. Staffed farms show their count when the King is close.
function drawFarmStaffing() {
  for (const farm of completedFarms()) {
    if (!isVisible(farm)) continue;
    const staffed = Boolean(staffOf(farm));
    if (staffed ? Math.hypot(king.x - farm.x, king.y - farm.y) > 170 : resources.food >= (hasBarracks() ? 300 : 150)) continue;
    drawPill(farm.x, footprintBounds(farm, farm.footprint).bottom + 8, staffed ? "1/1 villager" : "Needs a villager");
  }
}

function drawStuckFoxes() {
  for (const fox of workers) {
    if (!["wood", "stone", "food"].includes(fox.assignment) || !isVisible(fox) || fox.assignment === "wood" && woodFull) continue;
    if (fox.load ? fox.task && !fox.task.path : !fox.task && villageTime - (fox.stuckSince ?? villageTime) >= 1.5) {
      drawPill(fox.x, fox.y - 90, fox.load ? "Can't reach home" : "No work");
    }
  }
}

function drawRecruitmentIndicator(hall) {
  const x = hall.x;
  const y = hall.y - 157 * HALL_SCALE;
  const progress = arrivalProgress();
  block(ctx, x - 48, y, 96, 17, 8, "#493524", null);
  block(ctx, x - 45, y + 3, 90, 11, 5, "#8c6a46", null);
  if (progress > 0) block(ctx, x - 45, y + 3, 90 * progress, 11, 5, "#f7c962", null);
  ellipse(ctx, x, y - 14, 15, 15, "#f9e2a8");
  outlined(ctx, "#e78843", [[x - 11, y - 14], [x - 10, y - 25], [x - 4, y - 20],
    [x + 4, y - 20], [x + 10, y - 25], [x + 11, y - 14], [x + 7, y - 8], [x, y - 5], [x - 7, y - 8]], 2);
  polygon(ctx, "#fff1d1", [[x - 8, y - 13], [x, y - 11], [x + 8, y - 13],
    [x + 5, y - 8], [x, y - 6], [x - 5, y - 8]]);
  ellipse(ctx, x - 4, y - 15, 1.4, 1.6, ink);
  ellipse(ctx, x + 4, y - 15, 1.4, 1.6, ink);
  ellipse(ctx, x, y - 10, 1.6, 1.3, ink);
  block(ctx, x + 15, y - 27, 24, 20, 7, "#493524", null);
  ctx.font = "bold 13px Nunito, system-ui";
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff1c7";
  ctx.fillText(String(villagersComing()), x + 27, y - 13);
}

function trainingQueueGroups(queue) {
  const groups = [];
  for (const entry of queue.slice(1)) {
    const last = groups[groups.length - 1];
    if (last && last.job === entry.job) last.count++;
    else groups.push({job: entry.job, count: 1});
  }
  return groups;
}
function drawJobIcon(job, x, y, size) {
  if (job === "cavalry") { ctx.save(); ctx.translate(x, y + size * .45); ctx.scale(size / 70, size / 70); Fights.drawRider(ctx, { kind: "fox", assignment: job, facing: 1, step: 0, attackUntil: 0, team: Fights.COLORS.cavalry }); ctx.restore(); return; }
  if (job !== "spearman") { ctx.font = `${size}px Nunito, system-ui, sans-serif`; ctx.fillStyle = "#fff"; ctx.fillText(job === "swordsman" ? "🗡️" : "🏹", x, y); return; }
  ctx.save();
  ctx.translate(x, y); ctx.rotate(.7); ctx.scale(size / 58, size / 66); ctx.translate(0, 10);
  drawSpear(ctx, upgrades.spearman.weapon.tool);
  ctx.restore();
}
function drawTrainingIndicator(site) {
  const queue = site.trainingQueue;
  const x = site.x, y = site.y - 145 * (site.size || 1);
  const end = queue[0].readyAt;
  const progress = end != null ? clamp(1 - (end-villageTime)/TRAIN_SECONDS,0,1) : 0;
  const groups = trainingQueueGroups(queue);
  ctx.save();
  // The active trainee has its own larger badge and timer.
  block(ctx,x-20,y-34,40,36,7,"#795333",null);
  block(ctx,x-17,y-31,34,30,6,"#f5d79c",null);
  ctx.textAlign="center"; ctx.textBaseline="middle";
  drawJobIcon(queue[0].job,x,y-16,22);
  block(ctx,x-32,y+5,64,31,8,"#493524",null);
  block(ctx,x-27,y+9,54,6,3,"#8c6a46",null);
  if (progress) block(ctx,x-27,y+9,54*progress,6,3,"#f7c962",null);
  ctx.font="800 16px Nunito, system-ui"; ctx.fillStyle="#fff1c7";
  ctx.fillText(end != null ? `${Math.max(0,Math.ceil(end-villageTime))}s` : "Next",x,y+26);
  // Consecutive waiting orders retain their order; the active unit is excluded.
  groups.forEach((group,i) => {
    const bx=x+36+i*40;
    block(ctx,bx-13,y-30,26,24,5,"#795333",null);
    block(ctx,bx-11,y-28,22,20,4,"#f5d79c",null);
    drawJobIcon(group.job,bx,y-18,15);
    block(ctx,bx+7,y-18,22,16,5,"#493524",null);
    ctx.font="800 13px Nunito, system-ui"; ctx.fillStyle="#fff1c7";
    ctx.fillText(`×${group.count}`,bx+18,y-9);
  });
  ctx.restore();
}

function drawStonePile(paint, amount) {
  const count = amount >= WILD_YIELD * .75 ? 4 : amount >= WILD_YIELD * .5 ? 3 : amount >= WILD_YIELD * .25 ? 2 : 1;
  const fragments = [[-14, 3, .34], [12, 4, .36], [-3, -5, .43], [2, 7, .30]];
  for (const [x, y, scale] of fragments.slice(0, count)) {
    paint.save();
    paint.translate(x, y);
    drawRock(paint, scale);
    paint.restore();
  }
}

function drawWorkChips(target, color) {
  for (let index = 0; index < 4; index++) {
    const phase = (villageTime * 2.8 + index * .22) % 1;
    const direction = index % 2 ? 1 : -1;
    ellipse(ctx, target.x + direction * phase * (16 + index * 4),
      target.y - 8 - Math.sin(phase * Math.PI) * 19, 2.7 * (1 - phase), 1.9, color);
  }
}

function obscuresAnimal(item, animal) {
  if (animal.y >= item.y) return false;
  const size = item.size || 1;
  const x = (animal.x - item.x) / size + item.originX;
  const y = (animal.y - item.y) / size + item.originY;
  if (x < -16 || x > item.artWidth + 16 || y < 0) return false;
  for (const height of [9, 23, 36, 48]) {
    const row = Math.floor(y - height / size);
    if (row < 0 || row >= item.artHeight) continue;
    for (const offset of [-9, 0, 10]) {
      const column = Math.floor(x + offset / size);
      if (column < 0 || column >= item.artWidth) continue;
      if (item.opacity[row * item.artWidth + column] > 160) return true;
    }
  }
  return false;
}

function drawClearingHealing() {
  const active = healingDisplay.active;
  const completeAge = villageTime - healingDisplay.completedAt;
  if (!active && completeAge >= 3) return;
  for (const clearing of healingDisplay.fires) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(clearing.x,clearing.y,clearing.rx,clearing.ry,0,0,Math.PI*2); ctx.clip();
    if (active) {
      ctx.fillStyle = `rgba(218,65,55,${.38 + .08*Math.sin(villageTime*4)})`;
      const height = clearing.ry*2*healingDisplay.progress;
      ctx.fillRect(clearing.x-clearing.rx, clearing.y+clearing.ry-height, clearing.rx*2,height);
      ctx.fillStyle = "rgba(160,45,35,.12)";
      ctx.fillRect(clearing.x-clearing.rx,clearing.y-clearing.ry,clearing.rx*2,clearing.ry*2);
    } else {
      ctx.fillStyle = `rgba(76,180,83,${.45*(1-completeAge/3)})`;
      ctx.fillRect(clearing.x-clearing.rx,clearing.y-clearing.ry,clearing.rx*2,clearing.ry*2);
    }
    ctx.restore();
  }
}
function drawClearingLabel() {
  const active = healingDisplay.active, age = villageTime-healingDisplay.completedAt;
  if (!active && age >= 3) return;
  ctx.save(); ctx.textAlign="center"; ctx.font="bold 15px Nunito, system-ui";
  ctx.lineWidth=4; ctx.strokeStyle="#493524"; ctx.fillStyle=active ? "#fff0de" : "#d8ffc9";
  const label=active ? "♥ Healing…" : "✓ Full health!";
  for (const { x, y, ry } of healingDisplay.fires) { ctx.strokeText(label,x,y-ry+20); ctx.fillText(label,x,y-ry+20); }
  ctx.restore();
}
function drawCampfire(paint, scale = 1.875) {
  paint.save(); paint.scale(scale, scale);
  ellipse(paint,0,3,25,9,"#60472f66");
  for (let i=0;i<8;i++) { const a=i*Math.PI/4; ellipse(paint,Math.cos(a)*16,Math.sin(a)*6,5,3,"#8f8f7d"); }
  line(paint,"#67442d",6,[[-11,-1],[11,-8]]); line(paint,"#91603a",6,[[-11,-8],[11,-1]]);
  const flicker=Math.sin(villageTime*7)*2;
  outlined(paint,"#df642d",[[-9,-4],[-8,-14],[-2,-23],[0,-15],[5,-25],[10,-14],[9,-5],[3,0],[-4,0]],2);
  polygon(paint,"#ffce54",[[-5,-4],[-3,-11],[1,-17+flicker],[5,-10],[5,-4],[1,-1]]);
  paint.restore();
}
// The ground a slam is about to hit fills up red, then a ring of dust spreads from it.
function drawFlyingQuills({ x, y }, radius, progress) {
  for (let i = 0; i < 18; i++) {
    ctx.save(); ctx.translate(x, y - 14 * (1 - progress)); ctx.rotate(i * Math.PI / 9 + .1);
    ctx.translate(20 + (radius - 24) * progress, 0);
    line(ctx, ink, 5, [[-9, 0], [9, 0]]); line(ctx, "#f3e6c8", 2.4, [[-9, 0], [9, 0]]);
    ctx.restore();
  }
}
function drawSlam(enemy) {
  const slam = enemy.windup?.slam ?? enemy.lastSlam ?? slamBase(enemy);
  if (!slam) return;
  const since = villageTime - (enemy.slammedAt ?? -Infinity), circle = radius => { ctx.beginPath(); ctx.arc(enemy.x, enemy.y, radius, 0, Math.PI * 2); };
  if (enemy.windup?.kind === "slam") {
    circle(slam.radius); ctx.fillStyle = "#c93b2c40"; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = "#c93b2c"; ctx.stroke();
    circle(slam.radius * windupProgress(enemy)); ctx.fillStyle = "#c93b2c60"; ctx.fill();
  } else if (since < .4) {
    if (enemy.kind === "porcupine") drawFlyingQuills(enemy, slam.radius, since / .4);
    else { circle(slam.radius * (.6 + since)); ctx.lineWidth = 16 * (1 - since / .4); ctx.strokeStyle = "#f2e2bd"; ctx.stroke(); }
    needsDraw = true;
  }
}
// More of the woods that end the map, where the view goes past its south edge.
function drawWoodsBeyond() {
  const bottom = camera.y + camera.height;
  if (bottom <= WORLD.bottom) return;
  for (let row = Math.floor(WORLD.bottom / 46); row * 46 < bottom + 80; row++) {
    for (let column = Math.floor(camera.x / 46) - 1; column * 46 < camera.x + camera.width + 46; column++) {
      const x = (column + .4 + chance(column, row, 20) * .2) * 46, y = (row + .4 + chance(column, row, 21) * .2) * 46;
      if (y <= WORLD.bottom - 5) continue;
      const { sprite, originX, originY, artWidth, artHeight } = getScenerySprite({ kind: "tree", x, y });
      ctx.drawImage(sprite, x - originX, y - originY, artWidth, artHeight);
    }
  }
}
const campFires = () => settlements.filter(camp => !camp.cleared).map(camp => ({ kind: "campfire", small: true, x: camp.x, y: camp.y }));
function draw(now = 0) {
  ctx.setTransform(canvas.width / camera.width, 0, 0, canvas.height / camera.height, 0, 0);
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, camera.width, camera.height);
  ctx.translate(-camera.x, -camera.y);
  drawGround();
  drawRiverRipples(now);
  drawStreamRipples(now);
  drawClearingHealing();
  drawGoalRing();
  drawCampPlots();

  if (NEW_FIGHTS) { drawPuffs(); drawWarnings(); }
  for (const enemy of activeEnemies()) drawSlam(enemy);
  for (const drop of meatDrops) if (isVisible(drop)) drawMeatDrop(drop);
  for (const pile of supplyPiles) {
    if (!isVisible(pile)) continue;
    ctx.save();
    ctx.translate(pile.x, pile.y);
    if (pile.resource === "food") {
      ellipse(ctx, 0, 7, 17, 6, "#3c382b77");
      drawMeat();
    } else if (pile.resource === "stone") {
      drawStonePile(ctx, pile.amount);
    } else {
      block(ctx, -17, -2, 34, 11, 5, "#ac6f3e");
      ellipse(ctx, 12, 3, 3.5, 3, "#ebba80");
      if (pile.amount >= WILD_YIELD / 2) {
        block(ctx, -11, -10, 28, 11, 5, "#c99052");
        ellipse(ctx, 12, -5, 3.5, 3, "#f6cd8e");
      }
    }
    ctx.restore();
  }
  for (const drop of pickups) if (!drop.flyAt && isVisible(drop)) drawPickup(drop);
  for (const snare of snares) if (isVisible(snare)) drawSnare(ctx, snare);
  for (const item of floatsShown()) if (isVisible(item)) drawFloat(ctx, item);
  const vessels = boat.dock ? [boat, ...boat.rafts].filter(isVisible) : [];
  const under = (vessel, bridge) => vessel.x > bridge.left - 50 && vessel.x < bridge.right + 50 &&
    vessel.y > bridge.top - 50 && vessel.y < bridge.bottom + 50;
  const passing = vessels.filter(vessel => allBridges.some(bridge => under(vessel, bridge))); // the bridge is painted again on top
  for (const vessel of passing) {
    ctx.save(); ctx.translate(vessel.x, vessel.y); drawVessel(ctx, vessel); ctx.restore();
  }
  for (const bridge of allBridges) if (passing.some(vessel => under(vessel, bridge))) drawTimberBridge(ctx, bridge);
  if (flight.height > 0) ellipse(ctx, king.x, king.y + 2, 23 - 7 * flight.height, 9 - 3 * flight.height, "#34432877");
  else if (!boat.aboard) ellipse(ctx, king.x, king.y + 2, 23, 9, "#ffe28d");

  const shownEnemies = activeEnemies();
  // Objects lower on the screen appear in front of objects behind them, and whoever flies is above everything.
  const inTheAir = item => item === king ? 2 * flight.airborne : Number(item.kind === "hawk");
  const campFade = clamp((fadingCamp.until - villageTime) / CAMP_FADE, 0, 1);
  if (campFade) needsDraw = true; else fadingCamp.items = [];
  for (let i = leaving.length - 1; i >= 0; i--) if (villageTime >= leaving[i].started + leaving[i].seconds) leaving.splice(i, 1);
  if (leaving.length) needsDraw = true;
  openBerries(); // hides the bushes with something built over them
  const visible = [...inView(sceneryIndex).filter(item => !item.source?.hidden), ...fadingCamp.items, ...leaving, ...animals.filter(unit => !isAboard(unit)), ...prey.filter(animal => animal.placed && !animal.backAt && isVisible(animal)),
    ...vessels.filter(vessel => !passing.includes(vessel)), ...litBases().map(({ kind, fire }) => ({ kind: "campfire", small: kind === "outpost", x: fire.x, y: fire.y })), ...restFires().map(({ x, y }) => ({ kind: "campfire", small: true, x, y })), ...campFires(), ...activeEnemies(), ...eventFolk()].filter(isVisible)
    .sort((a, b) => inTheAir(a) - inTheAir(b) || a.y - b.y);
  for (const item of visible) {
    if (item.kind === "leaving") { drawLeaving(ctx, item); continue; }
    const source = item.source ?? item;
    const active = isTimedWork(source.claimed?.task);
    const resource = wildResource(item);
    const tipped = source === harvestTip.target;
    const highlighted = resource && (tipped || source === hovered?.target || source === nearbyResource && !strolling() || source.queued);
    const jitter = active && resource ? Math.sin(villageTime * 22) * 2 : item.hurtUntil > villageTime && item.footprint ? 2 : 0;
    if (item.kind === "rock") {
      ctx.save();
      if (tipped) ctx.globalAlpha = tipGlow();
      if (highlighted) drawResourceHighlight(ctx, "rock", item.x + jitter, item.y, item.size || 1);
      ctx.globalAlpha = 1;
      ctx.translate(item.x + jitter, item.y);
      drawRock(ctx, item.size);
      ctx.restore();
    } else if (item.sprite) {
      const size = item.size || 1;
      if (!resource && (source === (hovered?.target.source ?? hovered?.target) || picking && isMovable(item))) {
        ctx.drawImage(getBuildingHighlight(item), item.x - item.originX * size, item.y - item.originY * size,
          item.artWidth * size, item.artHeight * size);
      }
      // Keep depth order and let the character show through foreground scenery.
      const underConstruction = item.progress < 1 && !item.broken;
      ctx.globalAlpha = placement?.moving === source ? .3 : underConstruction ? .4 + item.progress * .55 : fadingCamp.items.includes(item) ? campFade : 1;
      if ((!flight.airborne && obscuresAnimal(item, king)) || (item.kind === "tree" &&
          ((shownEnemies.some(enemy => obscuresAnimal(item, enemy))) ||
           meatDrops.some(drop => obscuresAnimal(item, drop)) || prey.some(animal => !animal.backAt && isVisible(animal) && obscuresAnimal(item, animal)) ||
           supplyPiles.some(pile => pile.resource === "food" && obscuresAnimal(item, pile))))) ctx.globalAlpha *= .30;
      const solidity = ctx.globalAlpha;
      if (tipped) ctx.globalAlpha *= tipGlow();
      if (highlighted) drawResourceHighlight(ctx, item.kind, item.x + jitter, item.y, size);
      ctx.globalAlpha = solidity;
      const turned = item.turning && !item.broken && !source.skin ? clamp((villageTime - item.turning.from) / TREE_FADE, 0, 1) : 1;
      if (turned < 1) {
        ctx.drawImage(item.turning.before, item.x + jitter - item.originX * size, item.y - item.originY * size, item.artWidth * size, item.artHeight * size);
        ctx.globalAlpha *= turned;
        needsDraw = true;
      } else delete item.turning;
      ctx.drawImage(item.broken ? getBrokenSprite(item) : source.skin ? getScenerySprite({ kind: source.skin, x: item.x, y: item.y }).sprite : item.sprite, item.x + jitter - item.originX * size, item.y - item.originY * size,
        item.artWidth * size, item.artHeight * size);
      ctx.globalAlpha = 1;
    } else {
      ctx.save();
      ctx.translate(item.x, item.y);
      if (item === hovered?.target) {
        const reach = (item.radius || 11) + 14;
        ctx.beginPath(); ctx.ellipse(0, 1, reach, reach * .42, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#fffdf555"; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = hovered.type === "enemy" ? "#c93b2c" : "#fffdf5"; ctx.stroke();
      }
      if (item.kind in enemyArt) ctx.translate(0, -liftOf(item));
      const fighter = NEW_FIGHTS && item.type && !item.perched && !isAboard(item);
      if (fighter) drawFighter(ctx, item);
      else if (item.kind in enemyArt) {
        const knock = isSettler(item) ? { x: 0, y: 0 } : knockOffset(item); // a settler's own art moves it
        ctx.translate(knock.x, knock.y);
        drawEnemy(ctx, item);
        if (item.perched) { ctx.translate(0, TOWER_LIFT - 9); drawBattlement(ctx); ctx.translate(0, 9 - TOWER_LIFT); }
      }
      else if (item.kind === "campfire") drawCampfire(ctx, item.small ? 1.1 : undefined);
      else if (item === king && flight.height > 0) {
        ctx.translate(0, -FLY_LIFT * flight.height + Math.sin(villageTime * 3) * 3 * flight.height);
        drawAnimal(ctx, item);
      }
      else if (item === boat || item.kind === "raft") drawVessel(ctx, item);
      else if (item.kind === "otter") drawTrader(ctx, item);
      else {
        const leap = leapOffset(item);
        ctx.translate(leap.x, leap.y);
        if (item.healing) drawGlowing(ctx, 1.25 + .55 * (1 + Math.sin(villageTime * 3)) / 2, item, paint => drawAnimal(paint, item));
        else drawAnimal(ctx, item);
      }
      if (showsHealth(item)) drawCombatHealth(ctx, item);
      if (fighter && (item.stunnedUntil > villageTime || item.tiredUntil > villageTime)) drawDaze(ctx, item);
      // A crowded settlement shares one level, so only one of its defenders shows it: the chieftain while one stands.
      if (item.level > 1 && item === groupLabel(item)) drawEnemyLevel(ctx, item);
      if (item.kind === "fox" && item.assignment === "idle" && !item.load && (!item.task || item.task.type === "leave")) drawIdleMark(ctx);
      ctx.restore();
    }
  }

  for (const drop of pickups) if (drop.flyAt) drawPickup(drop);
  drawWoodsBeyond();
  drawClearingLabel();
  if (NEW_FIGHTS) for (const unit of visible) if (unit.act) Fights.drawSweep(unit);
  for (const arrow of NEW_FIGHTS && clash.shots.length ? [...arrows, ...clash.shots] : arrows) {
    if (arrow.stone) {
      const left = Math.min(1, Math.hypot(arrow.target.x - arrow.x, arrow.target.y - arrow.y) / (arrow.reach || 1));
      drawSlingStone(ctx, arrow.x, arrow.y - 24 - Math.sin(Math.PI * left) * STONE_ARC);
      continue;
    }
    const angle = Math.atan2(arrow.target.y-liftOf(arrow.target)-arrow.y, arrow.target.x-arrow.x);
    ctx.save(); ctx.translate(arrow.x, arrow.y-20); ctx.rotate(angle);
    line(ctx, ink, 4, [[-13, 0], [8, 0]]);
    line(ctx, arrow.from.side === "camp" ? "#d98a6a" : "#efe0ba", 1.8, [[-13, 0], [8, 0]]);
    smoothOutlined(ctx, "#f6ead0", "M-7 0 L-10 -3.4 L-16 -3.4 L-13.6 0 L-16 3.4 L-10 3.4 Z", 1.5);
    smoothOutlined(ctx, "#dcebf2", "M7 -3.4 L14 0 L7 3.4 Z", 1.5);
    ctx.restore();
  }
  for (const site of constructionSites) {
    if (site.trainingQueue?.length && isVisible(site)) drawTrainingIndicator(site);
    if (!isVisible(site)) continue;
    const bounds = footprintBounds(site, site.footprint);
    if (site.broken) { drawSmoke(site); needsDraw = true; }
    else if (site.hurt > 0 && site.progress === 1) {
      block(ctx, site.x - 30, bounds.bottom + 8, 60, 8, 4, "#6c4b34", null);
      block(ctx, site.x - 29, bounds.bottom + 9, 58 * (1 - site.hurt / BUILDING_HEALTH), 6, 3, "#e65050", null);
    }
    if (site.progress === 1) continue;
    if (site.broken && !site.claimed) drawPill(site.x, bounds.bottom + 8, !raid.party && resources.wood < repairCost(site) ? `Needs ${repairCost(site)} wood` : "Needs repair");
    else drawOrderStatus(site, bounds.bottom + 8);
    if (isTimedWork(site.claimed?.task)) drawWorkChips(site, "#e6bd82");
  }
  for (const { site } of bases.slice(1)) {
    if (site.progress === 1 || !isVisible(site)) continue;
    // On the building's front and larger than usual, because the squad crowds around its foot.
    block(ctx, site.x - 42, site.y - 78, 84, 14, 6, "#6c4b34", ink, 3);
    if (site.progress > .06) block(ctx, site.x - 39, site.y - 75, 78 * site.progress, 8, 4, "#f7c962", null);
    drawWorkChips(site, "#e6bd82");
  }
  for (const target of inView(solidIndex)) {
    if (!wildResource(target) || !isVisible(target) ||
        (!target.queued && !isTimedWork(target.claimed?.task))) continue;
    drawOrderStatus(target, target.y + 17);
    if (isTimedWork(target.claimed?.task)) drawWorkChips(target, target.kind === "tree" ? "#deb17b" : "#b9c2b9");
  }
  if (placement?.kind === "tower") for (const tower of [placement, ...towers()]) drawTowerRange(tower);
  if (placement?.kind === "mill") drawTowerRange(placement, LUMBER_REACH);
  drawCampSigns();
  drawFarmStaffing();
  drawStuckFoxes();
  drawHarvestTip();
  drawHuntTip();
  drawEventSigns();
  if (recruitment.length) {
    for (const hall of halls()) if (isVisible(hall)) drawRecruitmentIndicator(hall);
  }

  for (const effect of floatingEvents) {
    const progress = clamp((villageTime - effect.started) / (effect.seconds || .001), 0, 1);
    ctx.save();
    // News stays solid long enough to read. Damage numbers fade from the start.
    ctx.globalAlpha = effect.seconds > 1 ? Math.min(1, (1 - progress) * 3) : 1 - progress;
    ctx.font = effect.seconds > 1 ? "800 21px Nunito, system-ui, sans-serif" : "bold 18px Nunito, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = effect.seconds > 1 ? 6 : 3;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#493524";
    let x = effect.x + (effect.picture ? 14 : 0);
    const y = effect.y - 20 * progress;
    // News about a place at the edge of the screen moves inward, so that all of it can be read.
    if (effect.seconds > 1 && isVisible(effect)) {
      const half = ctx.measureText(effect.label).width / 2 + 10;
      x = clamp(x, camera.x + half + (effect.picture ? 28 : 0), camera.x + camera.width - half);
    }
    if (effect.picture) ctx.drawImage(effect.picture, x - ctx.measureText(effect.label).width / 2 - 30, y - 20, 26, 26);
    ctx.strokeText(effect.label, x, y);
    ctx.fillStyle = effect.color;
    ctx.fillText(effect.label, x, y);
    ctx.restore();
  }

  if (placement) {
    ctx.save();
    ctx.translate(placement.x, placement.y);
    ctx.scale(placement.size, placement.size);
    const valid = !placeButton.disabled;
    const art = getScenerySprite(placement);
    ctx.globalAlpha = .72;
    ctx.drawImage(getPreviewSprite(placement, valid), -art.originX, -art.originY, art.artWidth, art.artHeight);
    ctx.restore();
  }
  // The raider closest to home. In the last minute before a siege it leads the King home, and then to where they are about to appear.
  const raidSpot = (raid.coming ? raid.coming.at - villageTime > 60 ? null : Math.hypot(king.x - clearing.x, king.y - clearing.y) > RAID_KING_HOME ? clearing : raid.coming.starts[0] : raid.party && raiders().reduce((best, enemy) =>
    !best || Math.hypot(enemy.x - clearing.x, enemy.y - clearing.y) < Math.hypot(best.x - clearing.x, best.y - clearing.y) ? enemy : best, null));
  const raidPointer = OLD_PLUS ? showPointer(RAID_SIGN, raidSpot, true) : undefined;
  // One of these at a time, so that it is always clear where to go: a campfire for a hurt squad, then a special event, then the goal.
  // The way to the nearest town hall shows beside the others whenever that hall is out of view.
  // A goal to heal leads to the same campfire as the way home, so it takes that sign's place.
  const fire = goalHeals && goalPointer ? null : wayHome;
  const calm = !raidSpot && !fire && !inFight(), goalPlace = goalPointer ? openingWaypoint?.() : null,
    goalSpot = goalPlace?.search && Math.hypot(king.x - goalPlace.x, king.y - goalPlace.y) < goalPlace.radius ? null : goalPlace, toEvent = !(goalHeals && goalSpot) && (eventLeads() || !goalSpot);
  const open = calm && !placement && buildMenu.hidden && help.hidden && !villageDialog.open;
  const taken = [raidPointer]; // where pointers stand already, so that the next ones keep clear of them
  const point = (sign, target, wanted) => { const spot = showPointer(sign, target, wanted, taken); taken.push(spot); return spot; };
  // A hurt squad's campfire is often at a town hall too, so one of the two signs is enough.
  const hall = goalHeals && goalSpot ? null : nearestOf(halls(), king).fire;
  point(HOME_SIGN, fire ?? hall, !raidSpot && (Boolean(fire) || boat.aboard || open));
  point(EVENT_SIGN, events.active, calm && toEvent);
  point(GOAL_SIGN, goalSpot, open && !toEvent);
  // A find shows beside the goal, so that nobody walks past it.
  const findPointed = point(FIND_SIGN, findAhead, open && !goalHeals && !(toEvent && events.active));
  if (findPointed && FIND_SIGN.target.kind === "lost") drawCall(findPointed);
  updateMapPin();
  point(PIN_SIGN, mapPin, open);
  drawDangerSigns();

}

// "Help!" beside the pointer to lost villagers, on the side with room for it.
function drawCall([x, y]) {
  const unit = camera.width / canvas.clientWidth, side = x > camera.x + camera.width / 2 ? -1 : 1;
  ctx.save();
  ctx.globalAlpha = FIND_SIGN.strength;
  ctx.translate(x + side * 48 * unit, y - 12 * unit);
  ctx.scale(unit, unit);
  drawPill(0, 0, "Help!", 15);
  ctx.restore();
}
// The goal's blue ring on the ground, around the animal to beat or the campfire to rest at.
function drawGoalRing() {
  const place = openingWaypoint?.();
  if (!place || inFight() || place.search || !(goalHeals || place.hp > 0) || !isVisible(place)) return;
  const rx = goalHeals ? place.rx : place.radius + 20, ry = goalHeals ? place.ry : rx * .5;
  for (const [width, color] of [[7, "#fffbf0"], [4, GOAL_SIGN.back]]) {
    ctx.beginPath(); ctx.ellipse(place.x, place.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
  }
}

updateResourceHud();
for (const card of kingPicker.querySelectorAll("[data-king]")) {
  const kind = card.dataset.king;
  drawPortrait(card.querySelector("canvas"), kind);
  card.addEventListener("click", () => chooseKing(kind));
}
kingPicker.addEventListener("cancel", event => event.preventDefault());
document.querySelector("#plus-help").hidden = !PLUS;
for (const item of document.querySelectorAll("#plus-help li")) item.hidden = item.classList.contains("sieges") !== OLD_PLUS;
document.querySelector("#hunt-help").hidden = document.querySelector("#grow-help").hidden = !ROOMY;
const buildingInfo = {
  garden: { description: "+Food", detail: "One villager works it and grows food for good." },
  mill: { description: "Wood Drop-off", detail: "Villagers drop wood here. Build it by trees, far from the town hall, to save them the walk." },
  quarry: { description: "+Stone", detail: "One villager works it, and it never runs out." },
  cottage: { description: "4 more villagers", detail: "Four more villagers move in, one at a time. Each cottage costs more wood than the last." },
  tower: { description: "Shoots raiders", detail: "Shoots raiders inside its circle. Better bows help it too. You can have four." },
  dock: { description: "Boat travel", detail: "Gives you a boat, and rafts for your warriors. Build it on a riverbank." },
  barracks: { description: "Train Warriors", detail: `Turns villagers into warriors for good, for ${costLabel(TRAIN_COST)} each. Tap as many as you want, and the village trains them.` },
};
// A building's artwork in a menu, without the empty strips above and below it.
function drawBuildingPicture(picture, building) {
  const { sprite, artWidth } = getScenerySprite(building), density = SCENERY_DENSITY;
  picture.getContext("2d").drawImage(sprite, 0, 20 * density, artWidth * density, 150 * density, 0, 0, picture.width, picture.height);
}
function showBuildings() {
  for (const building of buildings) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "build-card";
    const detail = buildingInfo[building.kind].detail || buildingInfo[building.kind].description;
    button.title = detail;
    button.setAttribute("aria-label", `${building.name}. ${detail} Cost: ${costLabel(building.cost)}`);
    const illustration = document.createElement("canvas");
    illustration.width = 312; illustration.height = 225; illustration.setAttribute("aria-hidden", "true");
    drawBuildingPicture(illustration, building);
    const info = document.createElement("span"); info.className = "build-card-info";
    const name = document.createElement("strong"); name.textContent = building.name;
    const description = document.createElement("span"); description.className = "build-description"; description.textContent = buildingInfo[building.kind].description;
    const price = document.createElement("span"); price.className = "cost";
    showCost(price, building.cost);
    info.append(name, description, price); button.append(illustration, info);
    button.addEventListener("click", () => isLocked(building) ? showNotice(`Grow into a ${GROWTH[0].name} first. Tap your town hall.`) : startPlacement(building));
    const card = document.createElement("div"); card.className = "build-card-wrap"; card.dataset.building = building.name;
    const more = document.createElement("button");
    more.type = "button"; more.className = "build-info-button";
    const glyph = document.createElement("span"); glyph.className = "build-info-glyph";
    glyph.textContent = "i"; glyph.setAttribute("aria-hidden", "true"); more.append(glyph);
    more.setAttribute("aria-label", `About ${building.name}`);
    more.addEventListener("click", () => {
      document.querySelector("#building-info-title").textContent = building.name;
      document.querySelector("#building-info-detail").textContent = detail;
      document.querySelector("#building-info-cost").textContent = "Cost: " + costLabel(building.cost);
      document.querySelector("#building-info-dialog").showModal();
    });
    card.append(button, more);
    buildingOptions.append(card);
  }
  refreshBuildCosts();
  drawBuildingLocks();
}
function drawBuildingLocks() {
  for (const building of buildings.filter(({ kind }) => STAGE_BUILDINGS.includes(kind))) {
    const card = buildingOptions.querySelector(`[data-building="${building.name}"]`), locked = isLocked(building);
    card.classList.toggle("locked", locked);
    card.querySelector(".build-description").textContent = locked ? `Needs a ${GROWTH[0].name}` : buildingInfo[building.kind].description;
  }
}
document.querySelector("#build-close").addEventListener("click", () => closeBuild(true));
showBuildings();
drawBuildingPicture(document.querySelector("#barracks-picture"), buildings.find(item => item.kind === "barracks"));
buildToggle.addEventListener("click", toggleBuild);
for (const id of ["#village-shortcut", "#workers-role"]) document.querySelector(id).addEventListener("click", () => {
  if (!ruler) return;
  if (villageDialog.open && !villagersPanel.hidden && !selectedFox) closeVillageDialog(); else openVillageDialog();
});
for (const [id, menu] of [["#warriors-shortcut", "train"], ["#warriors-role", "train"]])
  document.querySelector(id).addEventListener("click", () => {
    if (!ruler) return;
    if (shownMenu() === menu) closeVillageDialog(); else openBarracks(menu);
  });
document.querySelector("#upgrades-shortcut").addEventListener("click", () => {
  if (ruler) toggleUpgrades();
});
document.querySelector("#barracks-build").addEventListener("click", () => barracksLocked() ? openVillageDialog() : toggleBuild());
orderButton.addEventListener("click", () => orderHarvest());
cottageButton.addEventListener("click", () => { closeVillageDialog(); startPlacement(cottage); });
drawBuildingPicture(cottageButton.querySelector("canvas"), cottage);
barracksButton.addEventListener("click", () => openBarracks());

for (const button of document.querySelectorAll("[data-upgrade]")) {
  button.addEventListener("click", () => buyUpgrade(shownWarrior, button.dataset.upgrade));
}
for (const button of document.querySelectorAll("[data-order]")) button.addEventListener("click", () => orderWarrior(button.closest("[data-train]").dataset.train));
for (const button of document.querySelectorAll("[data-cancel]")) button.addEventListener("click", () => cancelOrder(button.dataset.cancel));
document.querySelector("#self-train").addEventListener("click", () => setSelfTraining(!selfTraining.on));
document.querySelector("#train-full").addEventListener("click", () => { showFullTrain(!villageDialog.classList.contains("full")); refreshBarracks(); });
for (const button of document.querySelectorAll("[data-switch]")) button.addEventListener("click", () => switchWarrior(button.dataset.switch));
for (const button of document.querySelectorAll("[data-free]")) button.addEventListener("click", () => freeWarrior(button.dataset.free));
for (const tab of document.querySelectorAll("[data-warrior-tab]")) {
  tab.addEventListener("click", () => {
    shownWarrior = tab.dataset.warriorTab;
    document.querySelector("#training-status").textContent = "";
    refreshBarracks();
  });
}
for (const button of document.querySelectorAll("[data-squad]")) {
  button.addEventListener("click", () => {
    fallingBack = null;
    setSquadOrder(button.dataset.squad);
    if (button === defendButton) showNotice("Warriors guard here until you tap Follow.");
  });
}
const useFightButton = () => slammingChieftain() ? dodgeSlam() : fightBoar();
fightButton.addEventListener("click", useFightButton);
for (const row of villageDialog.querySelectorAll("[data-staff]")) {
  for (const button of row.querySelectorAll("[data-change]")) {
    button.addEventListener("click", () => changeStaffing(row.dataset.staff, Number(button.dataset.change)));
  }
}
const newcomerButtons = document.querySelectorAll("#newcomers [data-newcomers]");
function refreshNewcomers() {
  for (const button of newcomerButtons) button.setAttribute("aria-pressed", String((newcomerJob ?? "") === button.dataset.newcomers));
}
for (const button of newcomerButtons) button.addEventListener("click", () => { newcomerJob = button.dataset.newcomers || null; refreshNewcomers(); });
villageDialog.addEventListener("close", () => {
  if (villageDialog.open) return;
  selectedFox = null; selectedBarracks = null;
  refreshMenuButtons();
});
for (const button of villageDialog.querySelectorAll("[data-job]")) {
  button.addEventListener("click", () => {
    if (!selectedFox || selectedFox.assignment === "training" || isWarrior(selectedFox)) return;
    if (button.dataset.job === "idle" && selectedFox.auto) return;
    if (button.dataset.job !== selectedFox.assignment && !canAssign(button.dataset.job)) return;
    assignWorker(selectedFox, button.dataset.job);
    refreshFoxJobs();
  });
}
placeButton.addEventListener("click", confirmPlacement);
document.querySelector("#cancel-building").addEventListener("click", () => closeBuild(true));
const bushAt = (x, y) => !NEW_FIGHTS ? undefined : openBerries().filter(bush => Math.abs(bush.x - x) <= 38 && y >= bush.y - 44 && y <= bush.y + 24).sort((a, b) => b.y - a.y)[0];
function resourceAt(x, y) {
  return solidIndex.around(x, y, 110).filter(item => {
    if (!wildResource(item)) return false;
    if (item.kind === "tree") return Math.abs(item.x - x) <= 44 && y >= item.y - 90 && y <= item.y + 18;
    const size = item.size || 1;
    return Math.abs(item.x - x) <= Math.max(36, 30 * size) && y >= item.y - Math.max(36, 30 * size) && y <= item.y + Math.max(20, 16 * size);
  }).sort((a, b) => b.y - a.y)[0];
}

function worldPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return [camera.x + (event.clientX - bounds.left) * camera.width / bounds.width,
    camera.y + (event.clientY - bounds.top) * camera.height / bounds.height];
}
// Whatever a click at this point would act on, nearest to the viewer first.
function thingAt(x, y) {
  const enemy = activeEnemies().filter(item => item.hp > 0 &&
    Math.abs(item.x - x) <= (["bear", "beast"].includes(item.kind) ? 88 : isSettler(item) ? 30 : Math.max(55, item.radius + 30)) &&
    y >= item.y - liftOf(item) - (["bear", "beast"].includes(item.kind) ? 118 : 90) && y <= item.y - liftOf(item) + 25)
    .sort((a, b) => b.y - a.y)[0];
  if (enemy) return { type: "enemy", target: enemy };
  // The label over a building spot is drawn on top of everyone, so it also comes first here.
  const signed = openCamps().find(camp => { const plan = planBase(camp), sign = campSignY(plan); return Math.abs(x - plan.x) < 90 && y > sign - 66 && y < sign + 22; });
  if (signed) return { type: "camp", target: signed };
  const villager = workers.filter(worker => Math.abs(worker.x - x) < 28 && y >= worker.y - 57 && y <= worker.y + 10)
    .sort((a, b) => b.y - a.y)[0];
  if (villager) return { type: "villager", target: villager };
  const trader = events.active?.trader;
  if (trader && Math.abs(trader.x - x) < 36 && y >= trader.y - 66 && y <= trader.y + 12) return { type: "trader", target: trader };
  const camp = openCamps().find(camp => {
    const { left, right, top, bottom } = spotBox(planBase(camp));
    return x > left && x < right && y > top && y < bottom;
  });
  if (camp) return { type: "camp", target: camp };
  const source = resourceAt(x, y);
  if (source) return { type: "resource", target: source };
  const bush = bushAt(x, y);
  if (bush) return { type: "bush", target: bush };
  const hall = halls().find(hall => Math.abs(x - hall.x) <= 82 * HALL_SCALE && y >= hall.y - 90 * HALL_SCALE && y <= hall.y + 23 * HALL_SCALE);
  if (hall) return { type: "hall", target: scenery.find(item => item.kind === "hall" && item.x === hall.x && item.y === hall.y) };
  const barracks = constructionSites.find(site => {
    if (site.kind !== "barracks" || site.progress !== 1) return false;
    const bounds = footprintBounds(site, site.footprint);
    return x >= bounds.left && x <= bounds.right && y >= bounds.top - 60 && y <= bounds.bottom;
  });
  if (barracks) return { type: "barracks", target: barracks };
  const workplace = scenery.find(site => {
    if (!["garden", "quarry", "mill"].includes(site.kind) || (site.progress ?? 1) !== 1) return false;
    const bounds = footprintBounds(site, site.footprint);
    return x >= bounds.left && x <= bounds.right && y >= bounds.top - (site.kind === "garden" ? 0 : 50) && y <= bounds.bottom;
  });
  return workplace ? { type: "workplace", target: completedFarms().find(farm => farm.x === workplace.x && farm.y === workplace.y) ?? workplace } : null;
}

// Mouse hover: outline the thing under the cursor and say what a click would do.
const cursor = { clientX: 0, clientY: 0, inside: false };
const hoverLabel = document.querySelector("#hover-label");
let hovered = null;
function hoverText({ type, target }) {
  if (type === "enemy") return [`Fight ${kindName(target)}`, workers.some(isWarrior) ? "" : "Needs a warrior"];
  if (type === "villager") return [target.name, workerActivity(target)];
  if (type === "trader") return ["Traveling trader", "See the offers"];
  if (type === "camp") {
    const { label, cost } = BASES[target.base];
    return [`Build ${label}`, Object.entries(cost).map(([name, amount]) => `${amount} ${name}`).join(", ")];
  }
  if (type === "resource") {
    const tree = target.kind === "tree";
    return [target.queued ? (tree ? "Cancel chopping" : "Cancel mining") : tree ? "Chop tree" : "Mine rock", "R to gather around here"];
  }
  if (type === "bush") return ["Berry bush", target.trips > 0 ? "Send a villager" : "Bare for now"];
  if (type === "workplace") {
    return [target.name, target.kind === "mill" ? "Manage villagers" : staffOf(target) ? "See who works here" : "Send a villager"];
  }
  return type === "hall" ? ["Town hall", "Manage villagers"] : ["Barracks", "Train warriors"];
}
// Labels and tree or rock buttons wait until the King stops, so that they don't flash past on a walk. Their keys always work.
const QUIET_SECONDS = .4, LABEL_SECONDS = .3;
const strolling = () => villageTime - (king.steppedAt ?? -Infinity) < QUIET_SECONDS;
let hoveredAt = 0;
const nearbyActions = document.querySelector(".context-actions");
function refreshHover() {
  nearbyActions.classList.toggle("strolling", strolling());
  const busy = !ruler || !cursor.inside || placement || picking || flight.airborne || villageDialog.open ||
    !help.hidden || !buildMenu.hidden || king.steppedAt > cursor.movedAt; // the land moved under a resting mouse
  const next = busy ? null : thingAt(...worldPoint(cursor));
  if (next?.target !== hovered?.target) { needsDraw = true; hoveredAt = villageTime; }
  hovered = next;
  hoverLabel.hidden = !hovered || strolling() || villageTime - hoveredAt < LABEL_SECONDS;
  canvas.style.cursor = hovered ? "pointer" : "";
  if (!hovered) return;
  const [title, detail] = hoverText(hovered);
  const [strong, small] = hoverLabel.children;
  if (strong.textContent !== title) strong.textContent = title;
  if (small.textContent !== detail) small.textContent = detail;
  const x = clamp(cursor.clientX, hoverLabel.offsetWidth / 2 + 8, innerWidth - hoverLabel.offsetWidth / 2 - 8);
  const y = cursor.clientY > hoverLabel.offsetHeight + 28 ? cursor.clientY - hoverLabel.offsetHeight - 16 : cursor.clientY + 26;
  hoverLabel.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(-50%)`;
}
canvas.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse") { cursor.inside = false; return; }
  const moved = !cursor.inside || Math.hypot(event.clientX - cursor.clientX, event.clientY - cursor.clientY) > 0;
  cursor.clientX = event.clientX; cursor.clientY = event.clientY; cursor.inside = true;
  if (moved) cursor.movedAt = villageTime;
  // The mouse takes over a preview as soon as it moves, unless a walking key is held.
  if (moved && !keys.size && placement) placement.follow = "cursor";
});
canvas.addEventListener("pointerleave", () => { cursor.inside = false; });
canvas.addEventListener("pointerdown", event => {
  if (event.pointerType === "mouse") return;
  cursor.inside = false;
});
canvas.addEventListener("contextmenu", event => {
  if (!placement) return;
  event.preventDefault();
  closeBuild();
});

let suppressTouchClick = false;
canvas.addEventListener("click", event => {
  if (suppressTouchClick) { suppressTouchClick = false; return; }
  if (!ruler) return;
  // Tapping the world beside an open menu puts the menu away.
  if (villageDialog.open) { closeVillageDialog(); return; }
  if (!buildMenu.hidden) { closeBuild(); return; }
  if (!help.hidden) { setHelp(false); return; }
  const [x, y] = worldPoint(event);
  if (picking) { pickToMove(x, y); return; }
  // A mouse click confirms a preview that follows the cursor. A tap only moves it.
  if (placement) {
    if (event.pointerType === "touch") return; // the touch itself already moved the preview
    if (placement.follow !== "cursor" || !cursor.inside) { movePlacement(x, y); return; }
    placeUnderCursor();
    const problem = placementProblem(placement);
    if (problem) showNotice(problem); else confirmPlacement();
    return;
  }
  const thing = thingAt(x, y);
  if (!thing) return;
  if (thing.type === "enemy") fightBoar(thing.target);
  else if (thing.type === "villager") openVillageDialog(thing.target);
  else if (thing.type === "trader") openTrade();
  else if (thing.type === "camp") tapCampSpot(thing.target);
  else if (thing.type === "resource") orderHarvest(thing.target);
  else if (thing.type === "bush") tapBush(thing.target);
  else if (thing.type === "hall") openVillageDialog();
  else if (thing.type === "workplace") useWorkplace(thing.target);
  else { openBarracks(); selectedBarracks = thing.target; refreshBarracks(); }
});
helpToggle.addEventListener("click", () => setHelp(help.hidden));
document.querySelector("#help-close").addEventListener("click", () => setHelp(false));

window.addEventListener("keydown", event => {
  if (!ruler || kingPicker.open || event.metaKey || event.ctrlKey || event.altKey) return;
  if (document.querySelector("#building-info-dialog").open || document.querySelector("#perks-dialog").open || tradeDialog.open || perkDialog.open || victory.dialog.open) return;
  const key = event.key.toLowerCase();
  if (mapDialog.open) { if (key === "m" && !event.repeat) mapDialog.close(); return; }
  // Beside a menu, WASD still walks. The arrow keys move between its buttons.
  if ((villageDialog.open || !buildMenu.hidden) && !menuStopsWalk() && Object.hasOwn(directions, event.code) && event.code.startsWith("Key")) {
    event.preventDefault(); keys.add(event.code); return;
  }
  if (villageDialog.open) {
    if (key === "escape") {
      event.preventDefault(); 
      const opener = MENU_BUTTONS[shownMenu()];
      closeVillageDialog(); document.querySelector(opener).focus(); return;
    }
    if (["arrowup", "arrowdown"].includes(key)) {
      const panel = selectedFox ? document.querySelector("#fox-jobs")
        : barracksPanel.hidden ? villagersPanel : barracksPanel;
      if (panel.hidden) return;
      const selector = selectedFox ? "[data-job]"
        : barracksPanel.hidden ? "[data-staff] [data-change]" : "#train-view button, [data-warrior-tab], #learn-spearman, [data-upgrade]";
      const buttons = [...panel.querySelectorAll(selector)].filter(button => !button.disabled && button.offsetParent);
      if (buttons.length) {
        event.preventDefault();
        const index = buttons.indexOf(document.activeElement);
        const next = index < 0 ? (key === "arrowdown" ? 0 : buttons.length - 1)
          : (index + (key === "arrowdown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next].focus();
      }
      return;
    }
    const menu = { v: "villagers", g: "train", u: "upgrades" }[key];
    if (!event.repeat && menu) {
      event.preventDefault();
      if (menu === shownMenu() && !selectedFox) closeVillageDialog();
      else showVillageTab(menu);
    }
    return;
  }
  if (!buildMenu.hidden && ["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
    event.preventDefault();
    const options = [...buildingOptions.querySelectorAll(".build-card")];
    const index = options.indexOf(document.activeElement);
    const direction = key === "arrowdown" || key === "arrowright" ? 1 : -1;
    options[(index + direction + options.length) % options.length].focus();
    return;
  }
  if (!buildMenu.hidden && key !== "escape" && key !== "b") return;
  if (placement && key === "enter" && document.activeElement?.id !== "cancel-building") {
    event.preventDefault();
    if (!event.repeat) confirmPlacement();
    return;
  }
  if ((placement || picking) && !["escape", "b", "h", "tab"].includes(key) && !Object.hasOwn(directions, event.code)) return;
  if (Object.hasOwn(directions, event.code) && help.hidden) {
    event.preventDefault();
    // Walking brings the preview back beside the King, who then carries it.
    if (placement?.follow === "cursor") { placement.follow = "king"; placeBesideKing(); refreshPlacement(); }
    keys.add(event.code);
    document.querySelector(".movement-hint").hidden = true;
    return;
  }
  if (event.repeat) return;
  if (key === "e") {
    if (!barracksButton.hidden) openBarracks();
  }
  if (key === "f") {
    if (!fightButton.hidden) useFightButton();
    else if (!orderButton.hidden) orderHarvest();
  }
  if (key === "t" && nearTownHall()) openVillageDialog();
  if (key === "p" && !tradeButton.hidden) openTrade();
  if (key === "q" && !flyButton.hidden) toggleFlight();
  if (key === "c" && !boatButton.hidden) useBoat();
  if (key === "x" && !sailHomeButton.hidden) sailHomeButton.click();
  if (key === "n" && !claimButton.hidden) claimCamp();
  if (key === "l" && !scoutButton.hidden) scoutButton.click();
  if (key === "k" && !walkBackButton.hidden) walkBackButton.click();
  if (key === "r" && !travelButton.hidden) openTravel();
  if (key === "g") openBarracks();
  if (key === "u") toggleUpgrades();
  if (key === "v") openVillageDialog();
  if (key === "b") toggleBuild();
  if (key === "m") openMap();
  if (key === "h") setHelp(help.hidden);
  if (key === "escape") {
    if (!upgradeTray.hidden) { closeUpgradeTray(); document.querySelector("#upgrades-shortcut").focus(); return; }
    else if (placement || picking || !buildMenu.hidden) closeBuild(true);
    else setHelp(false);
  }
});
window.addEventListener("keyup", event => keys.delete(event.code));

function updateStick(event) {
  if (event.pointerId !== stick.pointer) return;
  let x = event.clientX - stick.left, y = event.clientY - stick.top;
  const distance = Math.hypot(x, y), past = Math.max(0, 1 - STICK_REACH / (distance || 1));
  if (past) placeStick(stick.left + x * past, stick.top + y * past);
  x *= 1 - past; y *= 1 - past;
  const strength = distance > STICK_START ? 1 / distance / (1 - past) : 0;
  stick.x = x * strength;
  stick.y = y * strength;
  stickKnob.style.transform = `translate(${x * .6}px, ${y * .6}px)`;
}
function placeStick(left, top) {
  stick.left = left;
  stick.top = top;
  moveStick.style.left = `${left}px`;
  moveStick.style.top = `${top}px`;
}

function releaseStick() {
  const pointer = stick.pointer;
  stick.pointer = null;
  stick.x = 0;
  stick.y = 0;
  stickKnob.style.transform = "";
  moveStick.classList.remove("active");
  if (pointer !== null && moveStick.hasPointerCapture(pointer)) moveStick.releasePointerCapture(pointer);
}

let touchOrigin = null;
let placementTouch = null;
const resourceTouches = new Map();
// Every finger on the map: where it is, where and when it came down, and whether it has moved since.
const fingers = new Map();
let pinch = null;
const TOUCH_SLOP = 8, PINCH_SLOP = 12; // pixels a finger may slip before it counts as a drag, or two as a pinch
const PINCH_TOGETHER = .25; // seconds between two fingers that come down as one
const fingersApart = ([a, b]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

// A second finger taps trees while the first one walks. So it is a pinch only once that second finger slides, or when both
// came down together and either one slides.
function startsPinch() {
  if (pinch || fingers.size !== 2 || scout.camp || scout.amount && !campFight.camp) return false;
  const [first, second] = fingers.values(), slid = finger => Math.hypot(finger.x - finger.fromX, finger.y - finger.fromY) > PINCH_SLOP;
  return slid(second) || (slid(first) && second.at - first.at < PINCH_TOGETHER * 1000);
}
function startPinch() {
  releaseStick();
  touchOrigin = placementTouch = null;
  resourceTouches.clear();
  if (raidView.amount) raidView.released = true;
  if (campFight.camp) campFight.released = true;
  playerZoom = clamp(camera.zoom, ...ZOOM_LIMITS);
  pinch = { apart: fingersApart([...fingers.values()]), zoom: playerZoom };
}
function movePinch() {
  playerZoom = clamp(pinch.zoom * fingersApart([...fingers.values()]) / pinch.apart, ...ZOOM_LIMITS);
  updateCamera();
  needsDraw = true;
}
function endPinch() {
  pinch = null;
  suppressNextClick();
  try { localStorage.setItem(ZOOM_KEY, String(playerZoom)); } catch { /* it holds until the page closes */ }
}
function suppressNextClick() {
  suppressTouchClick = true;
  setTimeout(() => { suppressTouchClick = false; }, 500);
}

// The King can walk beside any small menu. Help and the full Train menu cover too much of the screen.
const menuStopsWalk = () => !help.hidden || villageDialog.open && villageDialog.classList.contains("full");
canvas.addEventListener("pointerdown", event => {
  if (event.pointerType !== "touch" || !ruler || menuStopsWalk() || fingers.size === 2) return;
  const x = event.clientX, y = event.clientY;
  fingers.set(event.pointerId, { x, y, fromX: x, fromY: y, at: event.timeStamp });
  canvas.setPointerCapture(event.pointerId);
  if (stick.pointer !== null || placementTouch) {
    resourceTouches.set(event.pointerId, { x, y, moved: false });
    return;
  }
  if (placement) {
    // A finger on the building drags it. Anywhere else it walks the King, or taps a new spot for the building.
    const [worldX, worldY] = worldPoint(event);
    if (touchesPreview(worldX, worldY)) {
      placementTouch = { pointer: event.pointerId, preview: placement, dx: placement.spot.x - worldX, dy: placement.spot.y - worldY };
      placement.follow = "ground";
      return;
    }
  }
  stick.pointer = event.pointerId;
  touchOrigin = { x, y, moved: false };
  placeStick(x, y);
  moveStick.classList.add("active");
});
canvas.addEventListener("pointermove", event => {
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  finger.x = event.clientX;
  finger.y = event.clientY;
  if (startsPinch()) startPinch();
  if (pinch) { movePinch(); return; }
  if (placementTouch && event.pointerId === placementTouch.pointer) {
    if (placement !== placementTouch.preview) return;
    const [x, y] = worldPoint(event);
    movePlacement(x + placementTouch.dx, y + placementTouch.dy);
    return;
  }
  const resourceTouch = resourceTouches.get(event.pointerId);
  if (resourceTouch) {
    if (Math.hypot(event.clientX - resourceTouch.x, event.clientY - resourceTouch.y) > TOUCH_SLOP) resourceTouch.moved = true;
    return;
  }
  if (event.pointerId !== stick.pointer || !touchOrigin) return;
  if (Math.hypot(event.clientX - touchOrigin.x, event.clientY - touchOrigin.y) > TOUCH_SLOP) touchOrigin.moved = true;
  if (touchOrigin.moved) updateStick(event);
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, event => {
    if (!fingers.delete(event.pointerId)) return;
    if (pinch) { endPinch(); return; } // a finger that stays down does nothing until it is lifted, or joined by another
    if (placementTouch && event.pointerId === placementTouch.pointer) {
      placementTouch = null;
      return;
    }
    const resourceTouch = resourceTouches.get(event.pointerId);
    if (resourceTouch) {
      resourceTouches.delete(event.pointerId);
      if (type === "pointerup" && !resourceTouch.moved && !placement && !picking && !villageDialog.open &&
          help.hidden && buildMenu.hidden) {
        const at = worldPoint(event), source = resourceAt(...at), bush = source ? null : bushAt(...at);
        if (source) orderHarvest(source);
        else if (bush) tapBush(bush);
      }
      return;
    }
    if (event.pointerId === stick.pointer) {
      if (touchOrigin?.moved) suppressNextClick();
      else if (type === "pointerup" && placement) {
        placement.follow = "ground";
        centerPlacement(...worldPoint(event));
      }
      touchOrigin = null;
      releaseStick();
    }
  });
}

function clearInput() {
  keys.clear();
  resourceTouches.clear();
  fingers.clear();
  placementTouch = pinch = null;
  releaseStick();
}
window.addEventListener("blur", clearInput);
document.addEventListener("visibilitychange", clearInput);
// The pages of the practice fights (practice.js) and the first land (land.js) set data-practice or data-land, and show those in
// place of the village, which is then never drawn.
const showsVillage = !document.documentElement.matches("[data-practice], [data-land]");
window.addEventListener("resize", () => {
  if (showsVillage) resize();
});
// Phone browsers can change the page's size without a resize event, or send it before the page has its new size. The
// picture would then stay stretched, so watch the canvas itself. This runs after the frame's drawing, so draw again at once.
new ResizeObserver(() => {
  if (!showsVillage || (canvas.clientWidth === measured.width && canvas.clientHeight === measured.height)) return;
  resize();
  draw(performance.now());
}).observe(canvas);

// Special events. Once the wildcat or the stray raccoons are beaten, one is announced about every seven minutes and stays for three. Only one
// runs at a time, none starts during a fight or beside a camp, and letting one pass costs nothing. `events.active` holds
// the running one: what it is, where it is and when it ends. Ore veins aren't announced; see placeVeins().
// The numbers are guesses, to tune in play.
const EVENT_EVERY = 420, EVENT_SECONDS = 180, FIRST_EVENT = 120, EVENT_PAUSE = 120, EVENT_AFTER_CAMP = 75;
const EVENT_NEAR = 900, EVENT_FAR = 2500; // how far to walk to one from the King, at most 12 seconds
const GROVE_FROM_HOME = 1500; // a grove, which villagers chop, only starts with the King this near home: about 7 seconds away
const GROVE_TREES = 6, GROVE_WOOD = 100, RESCUED = 3;
// How tough the animals are and how much is won both follow the number of settlements cleared.
const campsCleared = () => settlements.filter(camp => camp.cleared).length;
const eventLevel = () => [1, 1, 2, 3, 3, 4][mainCamps.filter(camp => camp.cleared).length] ?? 4;
// No hawks here, since a squad without archers couldn't beat them before the time runs out.
const STRANDED_GUARDS = {
  1: ["boar", "wildcat", "boar"],
  2: ["weasel", "wildcat", "weasel", "wildcat", "weasel"],
  3: ["weasel", "bear", "weasel", "porcupine", "weasel", "bear", "weasel"],
  4: ["weasel", "bear", "porcupine", "bear", "weasel", "bear", "porcupine", "weasel"],
};
const BEAST_HEALTH = { 1: 900, 2: 1800, 3: 4000, 4: 7500 };
const BEAST_LOOT = { 1: { wood: 100, stone: 100 }, 2: { wood: 150, stone: 150 }, 3: { wood: 200, stone: 220 }, 4: { wood: 300, stone: 300 } };
Object.values(BEAST_LOOT).forEach(withoutStone);
const TRADES = { 1: [30, 100, 60], 2: [40, 160, 100], 3: [60, 240, 150], 4: [80, 320, 200] }; // food, wood and stone worth the same to the trader
const eventKinds = {
  grove: { title: "Golden grove", news: "Trees near your village turned gold", hint: `Tap a tree: ${GROVE_WOOD} wood each.`, needs: 0 },
  trader: { title: "Traveling trader", news: "On the way to your campfire", hint: "Tap the otter at your campfire to trade.", needs: 0 },
  stranded: { title: "Stranded villagers", news: "Rescue them, and they join you", hint: "Beat the animals to free three villagers.", needs: 2 },
  beast: { title: "Giant boar", news: NEW_FIGHTS ? "Beat it to win plenty of wood" : "Beat it to win wood and stone", hint: "Tap Dodge when the red circle appears.", needs: 5 },
};
// A trader away from home names the base they visit.
const eventText = (event, part) => event.visits ? eventKinds[event.kind][part].replace("your campfire", `your ${event.visits}`) : eventKinds[event.kind][part];
// `followed` is whether the pointer leads to the event: null until the player taps its box or the goal's.
const events = { active: null, nextAt: null, last: null, counts: {}, leaving: null, followed: null };
const eventCard = document.querySelector("#event-card"), statusPanel = document.querySelector(".status-panel"), eventGoal = document.querySelector("#event-goal");
const tradeDialog = document.querySelector("#trade-dialog"), tradeButton = document.querySelector("#trade-action");
const awayFrom = ({ x, y }) => Math.hypot(king.x - x, king.y - y);

// Open ground a short walk from the King, clear of camps, ore veins and the homes of other animals.
function findEventSpot(room) {
  let searches = 0;
  for (let attempt = 0; attempt < 500 && searches < 6; attempt++) {
    const angle = Math.random() * Math.PI * 2, away = EVENT_NEAR + Math.random() * (EVENT_FAR - EVENT_NEAR) * .85;
    const x = Math.round(king.x + Math.cos(angle) * away), y = Math.round(king.y + Math.sin(angle) * away);
    const near = (spot, distance) => Math.hypot(spot.x - x, spot.y - y) < distance;
    if (x < WORLD.left + 300 || x > WORLD.right - 300 || y < WORLD.top + 300 || y > WORLD.bottom - 300) continue;
    if (near(townHall, 1000) || !canStand(x, y, room) || constructionSites.some(site => near(site, 500)) ||
        settlements.some(camp => !camp.cleared && near(camp, camp.radius + ALARM_CHASE + 150)) ||
        oreVeins.some(vein => !vein.claimed && near(vein, 800)) || finds.some(find => !find.claimed && near(find, 600)) || enemySites.some(site => !site.settlement && near(site, 600))) continue;
    searches++;
    const path = findFoxPath({ x: king.x, y: king.y, radius: 14 }, [x, y]);
    let length = 0, from = [king.x, king.y];
    for (const point of path ?? []) { length += Math.hypot(point[0] - from[0], point[1] - from[1]); from = point; }
    if (path && length <= EVENT_FAR) return { x, y };
  }
  return null;
}
// Six trees that stand together a short walk from the town hall.
function findGrove() {
  const reachable = tree => workTargets(tree).some(spot => canStand(...spot, 11) && findFoxPath({ x: clearing.x, y: clearing.y + 30, radius: 11 }, spot));
  const trees = solidIndex.around(townHall.x, townHall.y, 1000).filter(item => item.kind === "tree" && !item.queued && !item.claimed &&
    Math.hypot(item.x - townHall.x, item.y - townHall.y) > 330 && Math.hypot(item.x - townHall.x, item.y - townHall.y) < 1000);
  for (let attempt = 0; attempt < 12 && trees.length; attempt++) {
    const middle = trees[Math.floor(Math.random() * trees.length)], away = tree => Math.hypot(tree.x - middle.x, tree.y - middle.y);
    const group = trees.filter(tree => away(tree) < 300).sort((a, b) => away(a) - away(b)).slice(0, GROVE_TREES);
    if (group.length === GROVE_TREES && group.every(reachable)) return group;
  }
  return null;
}
// Beside the campfire of an outpost or town hall. The spots are for the fire at home, and closer in for a smaller one.
function traderSpot({ fire }) {
  const spots = [[-196, 34], [196, 34], [-176, 74], [176, 74], [-60, 124], [60, 124]]
    .map(([x, y]) => [fire.x + x * fire.rx / clearing.rx, fire.y + y * fire.ry / clearing.ry]);
  return spots.find(spot => canStand(...spot, 11)) ?? null;
}
const newTrader = (x, y) => ({ kind: "otter", x, y, radius: 11, facing: 1, step: 0, path: [] });

const eventMakers = {
  grove() {
    const trees = findGrove();
    if (!trees) return null;
    for (const tree of trees) tree.skin = "golden tree";
    return { trees, ...middleOf(trees) };
  },
  trader() {
    // The trader visits the base nearest to the King.
    const base = nearestOf(finishedBases(), king), stand = traderSpot(base);
    if (!stand) return null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2, from = [stand[0] + Math.cos(angle) * 620, stand[1] + Math.sin(angle) * 620];
      if (!canStand(...from, 11)) continue;
      const trader = newTrader(...from);
      trader.path = findFoxPath(trader, stand);
      if (trader.path) return { trader, from, x: stand[0], y: stand[1], food: TRADES[eventLevel()], visits: base === bases[0] ? null : BASES[base.kind].label };
    }
    return null;
  },
  stranded: () => guardedEvent(110, level => STRANDED_GUARDS[level]),
  beast: () => guardedEvent(150, () => ["beast"]) ?? guardedEvent(100, () => ["beast"]),
};
function middleOf(items) {
  return { x: items.reduce((sum, item) => sum + item.x, 0) / items.length, y: items.reduce((sum, item) => sum + item.y, 0) / items.length };
}
function guardedEvent(room, kinds) {
  const spot = findEventSpot(room), level = eventLevel();
  return spot && { ...spot, level, radius: 150, guards: kinds(level) };
}
// Put an event's animals and stranded villagers on the map. Those already beaten are left out when a village is opened again.
function placeEventFolk(event) {
  if (!event.guards) return;
  const sites = event.kind === "beast" ? [{ kind: "beast", level: event.level, health: BEAST_HEALTH[event.level], x: event.x, y: event.y, reach: 120, step: 20, respawnAt: 0, settlement: event }]
    : guardSites(event, event.guards);
  enemySites.push(...sites);
  if (event.kind === "stranded") event.folk = Array.from({ length: RESCUED }, (_, i) =>
    ({ kind: "fox", assignment: "stranded", x: event.x + [-26, 24, 0][i], y: event.y + [-6, -10, 12][i], radius: 11, facing: [1, -1, 1][i], step: 0 }));
}
function startEvent(kind) {
  const found = eventMakers[kind]();
  if (!found) return false;
  const event = events.active = { kind, ...found, startedAt: villageTime, endsAt: villageTime + EVENT_SECONDS };
  placeEventFolk(event);
  Object.assign(events, { last: kind, nextAt: villageTime + EVENT_EVERY });
  events.counts[kind] = (events.counts[kind] ?? 0) + 1;
  eventCard.dataset.kind = "";
  refreshEventCard();
  needsDraw = true;
  return true;
}
// The kinds seen least come first, so a game shows as many different events as it can.
function startNextEvent() {
  const warriors = workers.filter(isWarrior).length;
  const kinds = Object.keys(eventKinds).filter(kind => kind !== events.last && warriors >= eventKinds[kind].needs && (kind !== "beast" || campsCleared()) &&
    (kind !== "grove" || awayFrom(townHall) < GROVE_FROM_HOME));
  const order = new Map(kinds.map(kind => [kind, (events.counts[kind] ?? 0) + Math.random() * .9]));
  if (!kinds.sort((a, b) => order.get(a) - order.get(b)).some(startEvent)) events.nextAt = villageTime + 20;
}
function endEvent(message, loot) {
  const event = events.active;
  if (!event) return;
  events.active = null;
  events.nextAt = Math.max(events.nextAt, villageTime + EVENT_PAUSE);
  if (event.trees) for (const tree of event.trees) {
    tree.skin = undefined;
    if (tree.queued && !tree.claimed) {
      tree.queued = false;
      harvestOrders.splice(harvestOrders.indexOf(tree), 1);
    }
  }
  if (event.trader) {
    const { trader, from } = event;
    trader.path = findFoxPath(trader, from) ?? [];
    events.leaving = trader;
    if (tradeDialog.open) tradeDialog.close();
  }
  if (event.guards) {
    if (combat.fightTarget?.site.settlement === event) setSquadOrder("follow");
    combat.enemies = combat.enemies.filter(enemy => enemy.site.settlement !== event);
    for (const site of enemySites.filter(site => site.settlement === event)) {
      enemySites.splice(enemySites.indexOf(site), 1);
      combat.discovered.delete(site);
    }
  }
  refreshEventCard();
  if (message) showNotice(message, loot);
  needsDraw = true;
}
function win(loot, { x, y }) {
  Object.entries(loot).forEach(([resource, amount], index) => {
    resources[resource] += amount;
    floatLoot(x, y - 40 - index * 28, resource, amount);
  });
  updateResourceHud();
}
function goldenTreeChopped(tree) {
  win({ wood: GROVE_WOOD }, { x: tree.x, y: tree.y - 40 });
  markOpeningProgress("deliveredWood");
  const { trees } = events.active;
  trees.splice(trees.indexOf(tree), 1);
  if (!trees.length) endEvent("Golden grove all chopped!");
}
// The last animal around an ore vein or at an event wins what they were guarding.
function guardDefeated(enemy) {
  const guarded = enemy.site.settlement;
  if (enemySites.some(site => site.settlement === guarded && (site.enemy || site.respawnAt < Infinity))) return { message: enemyName(enemy) + " defeated." };
  if (oreVeins.includes(guarded)) {
    guarded.claimed = true;
    guarded.rocks.skin = "mined vein";
    explainOre(guarded);
    const loot = { iron: VEIN_IRON };
    win(loot, guarded);
    return { message: "The Ore Deposit is yours!", loot };
  }
  if (isPlace(guarded)) return winPlace(guarded);
  if (finds.includes(guarded)) {
    guarded.claimed = true;
    welcomeVillagers(guarded.folk);
    refreshOpeningGuide();
    return { message: "The lost villagers are free!" };
  }
  let message, loot;
  if (guarded.kind === "beast") {
    loot = BEAST_LOOT[guarded.level];
    win(loot, guarded);
    message = "The giant boar is beaten!";
  } else {
    welcomeVillagers(guarded.folk);
    refreshOpeningGuide();
    message = "The villagers are free!";
  }
  endEvent();
  return { message, loot };
}

function winPlace(place) {
  const { title, text, art, health = 0, attack = 0 } = PLACES[place.kind];
  place.claimed = place.found = place.cleared = true; // the banner tells it, so no notice does
  if (WON_SKINS[art]) place.art.skin = WON_SKINS[art];
  if (health) {
    const before = Object.fromEntries(WARRIOR_JOBS.map(job => [job, healthOf(job)]));
    trophies.health += health;
    for (const fox of workers.filter(isWarrior)) { const more = healthOf(fox.assignment) - before[fox.assignment]; fox.maxHp += more; fox.hp += more; }
  }
  trophies.attack += attack;
  if (place.folk) {
    // They join even a full village, as freed villagers do.
    for (const { x, y, assignment } of place.folk) {
      const fox = createWorker(x, y + 30, assignment);
      fox.maxHp = fox.hp = healthOf(assignment); fox.attackAt = 0; fox.combatPath = null;
    }
    resources.population += place.folk.length;
    updateResourceHud();
  }
  refreshOpeningGuide();
  showBanner(title, text);
  return { message: title };
}

function updateEvents(dt) {
  const event = events.active;
  for (const trader of [event?.trader, events.leaving]) {
    if (!trader?.path.length) continue;
    if (walkTo(trader, trader.path[0], dt)) trader.path.shift();
    if (!trader.path.length) trader.step = 0;
    needsDraw = true;
  }
  if (events.leaving && !events.leaving.path.length) { events.leaving = null; needsDraw = true; }
  tradeButton.hidden = !event?.trader || event.trader.path.length > 0 || awayFrom(event.trader) > 130 || flight.airborne || Boolean(placement) ||
    villageDialog.open || !help.hidden || !buildMenu.hidden;
  if (event) {
    refreshEventCard();
    if (event.trees?.some(isVisible)) needsDraw = true; // the leaves twinkle
    // An event with a fight waits for a King who has come for it.
    const busy = event.guards && (awayFrom(event) < 700 || combat.enemies.some(enemy => enemy.site.settlement === event && enemy.target));
    if (villageTime >= event.endsAt && !busy) endEvent(); // it leaves without a word
    return;
  }
  if (!openingProgress.wildcat && !openingProgress.strayRaccoons) return;
  events.nextAt ??= villageTime + FIRST_EVENT;
  const besideCamp = settlements.some(camp => !camp.cleared && awayFrom(camp) < camp.radius + 250);
  if (villageTime < events.nextAt || raid.dueAt !== null || raid.coming || raid.party || inFight() || announcing() || besideCamp || boat.aboard || flight.airborne || placement ||
      villageDialog.open || !buildMenu.hidden || !help.hidden) return; // behind a menu, its news would be missed
  startNextEvent();
}

// An event is one line under the goal, with a pulsing icon for a moment. Tapping it opens what it is and turns on its arrow.
function setEventDetails(open) {
  eventGoal.setAttribute("aria-expanded", String(open));
  document.querySelector("#event-details").hidden = !open;
  needsDraw = true;
}
function touchEventCard() {
  events.cardTouched = events.followed = true;
  eventCard.classList.remove("unseen");
}
eventGoal.addEventListener("click", () => {
  touchEventCard();
  const open = eventGoal.getAttribute("aria-expanded") !== "true";
  setEventDetails(open);
});
function refreshEventCard() {
  const event = events.active;
  eventCard.hidden = !event;
  if (!event) return;
  if (eventCard.dataset.kind !== event.kind) {
    eventCard.dataset.kind = event.kind;
    document.querySelector("#event-title").textContent = eventKinds[event.kind].title;
    document.querySelector("#event-details").textContent = `${eventText(event, "news")}. ${eventText(event, "hint")}`;
    events.cardTouched = false;
    events.followed = null;
    eventCard.classList.add("unseen");
    setEventDetails(false);
  }
  const left = Math.max(0, Math.ceil(event.endsAt - villageTime));
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, shown = document.querySelector("#event-time");
  if (shown.textContent !== time) shown.textContent = time;
}

function openTrade() {
  const trader = events.active?.trader;
  if (!trader) return;
  if (trader.path.length) { showNotice("The trader is still on the way."); return; }
  clearInput();
  const face = document.querySelector("#trader-face").getContext("2d");
  face.setTransform(1, 0, 0, 1, 0, 0);
  face.clearRect(0, 0, 192, 168);
  face.setTransform(2.4, 0, 0, 2.4, 106, 142);
  drawTrader(face, { ...trader, facing: 1, step: 0 });
  showOffers();
  tradeDialog.showModal();
}
// The trader takes whichever supply there is most of, and offers the other two, one at a time or both at once. Never iron, which
// has to be won. After the first swap the trader waits for the second one, for as long as the visit lasts.
function showOffers() {
  const event = events.active, [food, wood, stone] = event.food, worth = withoutStone({ food, wood, stone }), holder = document.querySelector("#trade-offers");
  const taken = event.takes ?? Object.keys(worth).reduce((most, resource) => resources[resource] > resources[most] ? resource : most), price = worth[taken];
  const offered = Object.keys(worth).filter(resource => resource !== taken), left = offered.filter(resource => !event.sold?.[resource]);
  const icon = name => `<span class="icon ${name}" aria-hidden="true"></span>`;
  const swap = bought => {
    const cost = price * bought.length, loot = Object.fromEntries(bought.map(resource => [resource, worth[resource]]));
    if (resources[taken] < cost || events.active !== event) return;
    resources[taken] -= cost;
    event.takes = taken;
    event.sold = { ...event.sold, ...loot };
    win(loot, event.trader);
    if (offered.every(resource => event.sold[resource])) endEvent(`You swapped ${price * offered.length} ${taken} for`, event.sold);
    else showOffers();
  };
  const offer = (bought, sold = false) => {
    const button = document.createElement("button"), cost = price * bought.length;
    button.type = "button"; button.className = "button go";
    button.setAttribute("aria-label", sold ? `${worth[bought[0]]} ${bought[0]}, swapped` : `Give ${cost} ${taken} for ${bought.map(resource => `${worth[resource]} ${resource}`).join(" and ")}`);
    button.innerHTML = (sold ? "Swapped " : `Give ${icon(taken)}${cost} for `) + bought.map(resource => icon(resource) + worth[resource]).join(" ");
    button.disabled = sold || resources[taken] < cost;
    button.addEventListener("click", () => swap(bought));
    return button;
  };
  holder.replaceChildren(...offered.map(resource => offer([resource], !left.includes(resource))), ...(left.length > 1 ? [offer(left)] : []));
  if (resources[taken] < price) {
    const note = document.createElement("small");
    note.textContent = `You need ${price} ${taken} and have ${Math.floor(resources[taken])}.`;
    holder.append(note);
  }
}
tradeButton.addEventListener("click", openTrade);

const lostFolk = () => finds.filter(find => find.folk && !find.claimed).flatMap(find => find.folk);
const eventFolk = () => [...(events.active?.folk ?? []), ...lostFolk(), events.active?.trader, events.leaving].filter(Boolean);
function drawEventSigns() {
  drawCartTip();
  for (const find of finds) if (find.folk && !find.claimed && isVisible(find)) drawPill(find.x, find.y - (find.art ? 122 : 104), "Help!", 17);
  for (const find of [...finds, ...oreVeins]) if (!find.folk && !find.claimed && isVisible(find)) drawFindSign(find);
  const event = events.active;
  if (!event) return;
  if (event.folk && isVisible(event)) drawPill(event.x, event.y - 104, "Help!", 17);
  if (event.trader && !event.trader.path.length && isVisible(event.trader)) drawPill(event.trader.x, event.trader.y - 86, "Trade");
  for (const tree of event.trees ?? []) {
    if (!isVisible(tree)) continue;
    for (let i = 0; i < 3; i++) {
      const phase = villageTime * .7 + i / 3 + tree.x * .013, size = 6 * Math.sin(Math.PI * (phase % 1)), turn = Math.floor(phase) * 2.4 + i * 2;
      const x = tree.x + Math.cos(turn) * 24, y = tree.y - 44 + Math.sin(turn) * 24;
      ctx.beginPath();
      for (let point = 0; point < 8; point++) {
        const reach = point % 2 ? size * .3 : size, angle = point * Math.PI / 4;
        ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
      }
      ctx.closePath(); ctx.fillStyle = "#fffbe2"; ctx.fill();
    }
  }
}
// Moves a sign out from under whatever covers the top of the screen, below or beside it, whichever is closer. The sign
// reaches `half` to each side of its spot, `up` above it and `down` below it, in screen pixels.
const coveringPanels = [statusPanel, openingGuide, campCard, siegeCard, eventCard, popup, notice, ...document.querySelectorAll("#open-map, #help-toggle")];
function clearOfPanels(x, y, half, up, down) {
  const unit = camera.width / canvas.clientWidth, view = canvas.getBoundingClientRect(), gap = 6;
  let left = (x - camera.x) / unit, top = (y - camera.y) / unit;
  for (const panel of coveringPanels) {
    const box = panel.getBoundingClientRect(), from = box.left - view.left, to = box.right - view.left, bottom = box.bottom - view.top;
    if (!box.height || left + half + gap <= from || left - half - gap >= to || top - up - gap >= bottom || top + down + gap <= box.top - view.top) continue;
    const lower = bottom + gap + up, aside = from < view.width / 2 ? to + gap + half : from - gap - half;
    if (Math.abs(aside - left) < lower - top) left = aside;
    else top = lower;
  }
  return [camera.x + left * unit, camera.y + top * unit];
}
// Lifts a pointer off the menu and the action buttons. Where an open goal leaves no room above them, it goes beside them.
const lowerBars = [".main-nav", ".squad-actions", ".fight-slot", ".context-actions"].map(name => document.querySelector(name)); // from the bottom up
function clearOfLowerBars(x, y, half) {
  const unit = camera.width / canvas.clientWidth, view = canvas.getBoundingClientRect(), gap = 4;
  let left = (x - camera.x) / unit, top = (y - camera.y) / unit;
  const touches = ({ box, x: at, y: down }) => box.height && at + half + gap > box.left - view.left && at - half - gap < box.right - view.left &&
    down + half + gap > box.top - view.top && down - half - gap < box.bottom - view.top;
  // An open goal on a sideways phone fills the whole side of the screen, which leaves only the space beside it.
  if (top > view.height - half - gap) {
    const beside = coveringPanels.map(panel => panel.getBoundingClientRect().right - view.left).filter(right => right < view.width * .7);
    left = Math.max(...beside) + half + gap + 1;
    top = view.height / 2;
  }
  for (const bar of lowerBars) {
    const box = bar.getBoundingClientRect();
    if (!touches({ box, x: left, y: top })) continue;
    const above = box.top - view.top - half - gap - 1;
    if (coveringPanels.some(panel => touches({ box: panel.getBoundingClientRect(), x: left, y: above }))) left = box.right - view.left + half + gap + 1;
    else top = above;
  }
  return [camera.x + left * unit, camera.y + top * unit];
}
// What marks the current goal and a special event, on the ground, on the maps and (as pictures in style.css) in their boxes: a back color, a front color and an icon
// around the origin, about 24 wide. Every goal has the same flag, so that nothing gives away what waits there.
const GOAL_SIGN = { strength: 0, drawnAt: 0, back: "#3b76ad", front: "#fffbf0", paint(target) {
  smoothLine(target, this.front, 3, "M-7 -11 L-7 12");
  smoothFill(target, this.front, "M-7 -11.5 C-2 -14 2 -8.5 9 -11 L9 1 C2 3.5 -2 -2 -7 .5 Z");
} };
// An attack on the village: crossed swords on plum. Red is kept for Danger, and blue for goals.
const RAID_SIGN = { strength: 0, drawnAt: 0, back: "#7d5296", front: "#fffbf0", paint(target) {
  smoothLine(target, this.front, 3.2, "M-7.5 -8.5 L7 6.5 M7.5 -8.5 L-7 6.5");
  smoothLine(target, this.front, 2.6, "M2.6 8.4 L8.6 2.6 M-2.6 8.4 L-8.6 2.6");
} };
const EVENT_SIGN = { strength: 0, drawnAt: 0, back: "#e27a2c", front: "#fffbf0", paint(target) {
  smoothLine(target, this.front, 4.6, "M0 -9 L0 1.5 M0 8.4 L0 8.5");
} };
// The way to the nearest town hall, or to the nearest campfire for a squad that has had enough: a house on brown.
const HOME_SIGN = { strength: 0, drawnAt: 0, back: "#6b4a35", front: "#fffbf0", paint(target) {
  smoothFill(target, this.front, "M0 -11 L11 -1.5 L7.5 -1.5 L7.5 9 L2.4 9 L2.4 2.5 L-2.4 2.5 L-2.4 9 L-7.5 9 L-7.5 -1.5 L-11 -1.5 Z");
} };
// Something found by the way: the same sign as an event, as both are worth a detour.
const FIND_SIGN = { ...EVENT_SIGN };
function drawFindSign({ x, y, art }) {
  const unit = camera.width / canvas.clientWidth;
  ctx.save();
  ctx.translate(x, y - (art ? 112 : 88));
  ctx.scale(unit * POINTER_SIZE, unit * POINTER_SIZE);
  ctx.rotate(Math.PI / 2);
  smoothOutlined(ctx, FIND_SIGN.back, SIGN_SHAPE, 2.8);
  ctx.rotate(-Math.PI / 2);
  ctx.translate(0, -2);
  FIND_SIGN.paint(ctx);
  ctx.restore();
}
// The place the player pinned on the full map: a star on teal. It is gone once the King gets there.
const PIN_SIGN = { strength: 0, drawnAt: 0, back: "#22767d", front: "#fffbf0", paint(target) {
  smoothFill(target, this.front, "M0 -11 L3.2 -4 L10.6 -3.3 L5 1.7 L6.7 9 L0 5.1 L-6.7 9 L-5 1.7 L-10.6 -3.3 L-3.2 -4 Z");
} };
const PIN_REACHED = 170;
let mapPin = null;
function updateMapPin() {
  if (!mapPin || Math.hypot(mapPin.x - king.x, mapPin.y - king.y) >= PIN_REACHED) return;
  mapPin = null;
  needsDraw = true;
}
// A beaten camp where something can be built: a hammer on green.
const BUILD_SIGN = { back: "#527a3a", front: "#fffbf0", paint(target) {
  smoothLine(target, this.front, 3.6, "M-1 -2 L7 9");
  smoothFill(target, this.front, "M-10 -2.5 L1 -11.5 L6.5 -7 L-4.5 3 Z");
} };
// The drop behind the icon, its tip to the right.
const SIGN_SHAPE = "M30 0 L14 -14.5 C5 -22 -9 -21 -16 -12.5 C-22 -5 -22 5 -16 12.5 C-9 21 5 22 14 14.5 Z";
const POINTER_SIZE = .75; // small, to leave a phone's screen clear: about 40 pixels long
// A pointer fades with the distance that is left between it and its place, so that it is gone before it gets there.
const POINTER_GONE = 44, POINTER_FULL = 204; // pixels on the screen
const POINTER_FADE = .3; // seconds it takes at least, also when a fight or a menu hides it
// The nearest campfire while the squad or the King is badly hurt, retreating, or all the warriors have fallen. Otherwise null.
let wayHome = null;
const HURT_BELOW = .6, HURT_UNTIL = .8;
function updateWayHome() {
  const warriors = workers.filter(isWarrior), squad = warriors.filter(fox => !fox.guard);
  const health = units => units.reduce((sum, unit) => sum + unit.hp, 0) / units.reduce((sum, unit) => sum + unit.maxHp, 0);
  const hurt = Math.min(health([king]), squad.length ? health(squad) : 1) < (wayHome ? HURT_UNTIL : HURT_BELOW);
  const wanted = ruler && !inClearing(king) && (hurt || (combat.order === "retreat" && squad.length) || (openingProgress.twoWarriors && !warriors.length));
  const fire = wanted ? nearestFire(king) : null;
  if (fire !== wayHome) needsDraw = true;
  wayHome = fire;
}
// A special event leads the way while its box is open, and for as long as it lasts once the player has tapped it. Tapping the
// goal's box gives the pointer back to the goal.
const eventLeads = () => Boolean(events.active) && Boolean(events.followed);
function pointerStrength(target) {
  if (Math.hypot(target.x - king.x, target.y - king.y) < 120) return 0; // the King is there
  const { x, y } = pointerSpot(target), away = Math.hypot(target.x - x, target.y - y) * canvas.clientWidth / camera.width;
  return clamp((away - POINTER_GONE) / (POINTER_FULL - POINTER_GONE), 0, 1);
}
function showPointer(sign, target, wanted, avoid = []) {
  const now = performance.now(), step = Math.min((now - sign.drawnAt) / 1000, .1) / POINTER_FADE;
  sign.drawnAt = now;
  if (target) sign.target = target;
  const goal = wanted && target ? pointerStrength(target) : 0;
  sign.strength += clamp(goal - sign.strength, -step, step);
  sign.fading = sign.strength !== goal;
  return sign.strength > 0 ? drawPointer(sign.target, sign, avoid) : undefined;
}
// Where a pointer stands: at the edge of the open part of the screen, on the line from the King to its place.
function pointerSpot(target) {
  const unit = camera.width / canvas.clientWidth, upright = canvas.clientHeight > canvas.clientWidth;
  // Close to the edges on an upright phone: clearOfPanels() and clearOfLowerBars() keep it off whatever is there right now.
  const topInset = Math.min(upright ? 40 : 80, canvas.clientHeight * .32) * unit;
  const bottomInset = Math.min(upright ? 40 : 100, canvas.clientHeight * .33) * unit;
  const left = camera.x + 29 * unit, right = camera.x + camera.width - 29 * unit;
  const top = camera.y + topInset, bottom = camera.y + camera.height - bottomInset;
  const middleX = clamp(king.x, left + 1, right - 1), middleY = clamp(king.y - 25, top + 1, bottom - 1);
  const dx = target.x - middleX, dy = target.y - middleY;
  const share = Math.min(1, dx > 0 ? (right - middleX) / dx : dx < 0 ? (left - middleX) / dx : Infinity, dy > 0 ? (bottom - middleY) / dy : dy < 0 ? (top - middleY) / dy : Infinity);
  const [x, y] = clearOfPanels(middleX + dx * share, middleY + dy * share, 24, 24, 24);
  return { x, y, right, bottom, sideways: Math.abs(dx * share) / (right - left) > Math.abs(dy * share) / (bottom - top) };
}
function drawPointer(target, sign, avoid) {
  const unit = camera.width / canvas.clientWidth, { right, bottom, sideways, ...spot } = pointerSpot(target);
  let { x, y } = spot;
  // Steps along the edge of the screen until it is clear of the pointers there, away from the end it started closer to.
  const step = 48 * unit, back = sideways ? y + step * 2 > bottom : x + step * 2 > right;
  for (let tries = 0; tries < avoid.length && avoid.some(spot => spot && Math.hypot(spot[0] - x, spot[1] - y) < step * .98); tries++) {
    if (sideways) y += back ? -step : step;
    else x += back ? -step : step;
  }
  [x, y] = clearOfLowerBars(x, y, 20);
  const heading = Math.atan2(target.y - y, target.x - x);
  ctx.save();
  ctx.globalAlpha = sign.strength;
  ctx.translate(x, y);
  ctx.scale(unit * POINTER_SIZE, unit * POINTER_SIZE);
  ctx.rotate(heading);
  smoothOutlined(ctx, sign.back, SIGN_SHAPE, 2.8);
  ctx.translate(-2, 0);
  ctx.rotate(-heading);
  sign.paint(ctx);
  ctx.restore();
  return [x, y];
}

function describeEvents() {
  const { active, nextAt, last, counts } = events;
  return { nextAt, last, counts, active: active && { ...pick(active, ["kind", "x", "y", "level", "radius", "guards", "startedAt", "endsAt", "food", "from", "visits"]),
    trees: active.trees?.map(spotName) } };
}
// `wild` finds a tree by its spot.
function restoreEvents(saved, wild) {
  if (!saved) return;
  Object.assign(events, pick(saved, ["nextAt", "last", "counts"]));
  const event = saved.active && { ...saved.active };
  if (!event) return;
  if (event.trees) {
    event.trees = event.trees.map(spot => wild.get(spot)).filter(Boolean);
    if (!event.trees.length) return;
    for (const tree of event.trees) tree.skin = "golden tree";
  }
  if (event.kind === "trader") event.trader = newTrader(event.x, event.y);
  events.active = event;
  placeEventFolk(event);
  refreshEventCard();
}

// Land shows on the maps once the King has been near it.
const EXPLORE_SQUARE = 100, SIGHT = 700;
const explored = (() => {
  const columns = Math.ceil(WORLD.width / EXPLORE_SQUARE), rows = Math.ceil(WORLD.height / EXPLORE_SQUARE);
  const cover = document.createElement("canvas"); // one pixel per square, clear where the King has been
  cover.width = columns; cover.height = rows;
  const paint = cover.getContext("2d");
  paint.fillStyle = "#e6d3a3";
  paint.fillRect(0, 0, columns, rows);
  const seen = new Uint8Array(columns * rows);
  let last = "";
  return {
    cover,
    // One bit per square, as text.
    save() {
      const bytes = new Uint8Array(Math.ceil(seen.length / 8));
      seen.forEach((value, i) => { bytes[i >> 3] |= value << (i & 7); });
      return btoa(String.fromCharCode(...bytes));
    },
    restore(text) {
      const bytes = atob(text);
      for (let i = 0; i < seen.length; i++) {
        if (!(bytes.charCodeAt(i >> 3) >> (i & 7) & 1)) continue;
        seen[i] = 1;
        paint.clearRect(i % columns, Math.floor(i / columns), 1, 1);
      }
    },
    reveal(x, y, sight = SIGHT) {
      const middleX = Math.floor((x - WORLD.left) / EXPLORE_SQUARE), middleY = Math.floor((y - WORLD.top) / EXPLORE_SQUARE);
      if (last === middleX + "," + middleY) return;
      last = middleX + "," + middleY;
      const reach = Math.round(sight / EXPLORE_SQUARE);
      for (let row = -reach; row <= reach; row++) {
        const half = Math.floor(Math.sqrt(reach * reach - row * row));
        paint.clearRect(middleX - half, middleY + row, half * 2 + 1, 1);
        if (middleY + row < 0 || middleY + row >= rows) continue;
        const start = (middleY + row) * columns;
        seen.fill(1, start + clamp(middleX - half, 0, columns), start + clamp(middleX + half + 1, 0, columns));
      }
    },
  };
})();
explored.reveal(townHall.x, townHall.y, 1300);
// The stronghold's ground is known from the start, so the player always has somewhere to head for.
const stronghold = settlements.find(camp => camp.kind === "badger");
explored.reveal(stronghold.x, stronghold.y, 900);

// A picture of the whole map at a tenth of its size, shared by the minimap and the full map.
const MAP_SCALE = .1;
const mapPicture = document.createElement("canvas");
mapPicture.width = WORLD.width * MAP_SCALE; mapPicture.height = WORLD.height * MAP_SCALE;
let mapPictureVersion = -1;
function paintMapPicture() {
  if (mapPictureVersion === terrainVersion) return;
  mapPictureVersion = terrainVersion;
  const paint = mapPicture.getContext("2d", { alpha: false });
  paint.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, -WORLD.left * MAP_SCALE, -WORLD.top * MAP_SCALE);
  paintLand(paint, WORLD.left, WORLD.top, WORLD.right, WORLD.bottom, 100);
  for (const item of solidLandmarks) {
    if (!wildResource(item)) continue;
    const country = item.kind === "tree" ? countryOf(item) : "", leaves = leavesIn(country);
    paint.fillStyle = item.kind === "rock" ? "#8f9a92" : leaves[leafOf(item, leaves)]?.[country ? 1 : 0] ?? "#6fae50";
    paint.fillRect(item.x - 25, item.y - 30, 50, 50);
  }
  const course = [Math.ceil(WORLD.top / 4) * 4 - 4, Math.floor(WORLD.bottom / 4) * 4 + 4];
  const across = [WORLD.left, WORLD.right];
  paint.fillStyle = "#e5c48d"; paint.fill(riverPath(RIVER_BANK_WIDTH, ...course));
  for (const stream of streams) paint.fill(streamPath(stream, RIVER_BANK_WIDTH, ...across));
  paint.fillStyle = "#69b6bd"; paint.fill(riverPath(0, ...course));
  for (const stream of streams) paint.fill(streamPath(stream, 0, ...across));
  paint.fillStyle = "#95734d";
  for (const { left, right, top, bottom, stream } of allBridges) {
    const [across, down] = stream ? [10, 0] : [0, 10]; // a little wider than life, to stand out
    paint.fillRect(left - across, top - down, right - left + across * 2, bottom - top + down * 2);
  }
}

// The stronghold's mark on the maps: a dark tower with a red flag.
function drawTowerMark(paint, x, y, size) {
  paint.save();
  paint.translate(x, y);
  paint.scale(size, size);
  paint.lineJoin = "round";
  const shapes = [["#d8352a", [[0, -13], [7, -10.5], [0, -8]]],
    ["#4a4a5c", [[-6, 6], [-6, -7], [-3, -7], [-3, -4.5], [-1.5, -4.5], [-1.5, -7], [1.5, -7], [1.5, -4.5], [3, -4.5], [3, -7], [6, -7], [6, 6]]]];
  const trace = points => { paint.beginPath(); points.forEach(([px, py]) => paint.lineTo(px, py)); paint.closePath(); };
  for (const [color, width] of [["#fff4d8", 5], ["#2f2a1c", 2]]) {
    paint.strokeStyle = color; paint.lineWidth = width;
    for (const [, points] of shapes) { trace(points); paint.stroke(); }
  }
  for (const [color, points] of shapes) { trace(points); paint.fillStyle = color; paint.fill(); }
  paint.restore();
}

// What the maps show for a town hall, an outpost, an enemy camp, a free campfire and the boat, about 14 across. Dark lines go around all shapes.
const MAP_ICONS = {
  hall: [["#f5e3a4", "M-5 -1 L5 -1 L5 6 L-5 6 Z"], ["#d8452f", "M-7.5 0 L0 -7.5 L7.5 0 Z"], ["#493524", "M-1.5 6 L-1.5 2 L1.5 2 L1.5 6 Z"]],
  outpost: [["#c08a52", "M-3.6 -1 L3.6 -1 L5 7 L2.4 7 L0 2.5 L-2.4 7 L-5 7 Z"], ["#f5e3a4", "M-5.5 -5 L5.5 -5 L5.5 0 L-5.5 0 Z"], ["#5a9a4a", "M-7 -4.5 L0 -9 L7 -4.5 Z"]],
  camp: [["#d8352a", "M0 -7 L8 6.5 L-8 6.5 Z"], ["#493524", "M0 -.5 L3.2 6.5 L-3.2 6.5 Z"]],
  campfire: [["#e2702d", "M0 -7.5 C2 -4 5.5 -2.5 5.5 1.5 C5.5 5 3 6.5 0 6.5 C-3 6.5 -5.5 5 -5.5 1.5 C-5.5 -1 -4 -2 -3.2 -4 C-2 -3 -1 -4 0 -7.5 Z"], ["#ffce54", "M0 -1 C2 1 2.6 2 2.6 3.4 C2.6 5 1.4 5.6 0 5.6 C-1.4 5.6 -2.6 5 -2.6 3.4 C-2.6 2 -1 1.4 0 -1 Z"]],
  boat: [["#fffbf0", "M-.8 -8 L-.8 1 L-6 1 Z"], ["#fffbf0", "M.8 -6.5 L6 1 L.8 1 Z"], ["#a9683a", "M-7.5 2.2 L7.5 2.2 L4.8 7 L-4.8 7 Z"]],
};
for (const shapes of Object.values(MAP_ICONS)) for (const shape of shapes) shape[1] = new Path2D(shape[1]);
function drawMapIcon(paint, kind, x, y, size) {
  paint.save();
  paint.translate(x, y);
  paint.scale(size, size);
  paint.lineJoin = "round";
  paint.strokeStyle = "#3a2a1c"; paint.lineWidth = 3.4;
  for (const [, path] of MAP_ICONS[kind]) paint.stroke(path);
  for (const [color, path] of MAP_ICONS[kind]) { paint.fillStyle = color; paint.fill(path); }
  paint.restore();
}

// A hidden place: a gold coin with a question mark.
function drawPlaceMark(paint, x, y, size) {
  paint.beginPath(); paint.arc(x, y, 6.4 * size, 0, Math.PI * 2);
  paint.fillStyle = "#f7cf57"; paint.fill();
  paint.strokeStyle = "#493524"; paint.lineWidth = 1.6 * size; paint.stroke();
  paint.fillStyle = "#493524"; paint.font = `800 ${9.5 * size}px Nunito, system-ui`; paint.textAlign = "center"; paint.textBaseline = "middle";
  paint.fillText("?", x, y + .6 * size);
}

const seenCamps = () => settlements.filter(camp => camp.spotted && !camp.cleared && camp !== stronghold);
// With the goals hidden, the maps alone tell where to look for the camps that are open and not seen yet.
const campsToFind = () => !openingDismissed || OLD_PLUS || !ruler ? [] : (settlements[0].cleared ? campChoices().map(({ camp }) => camp) : [settlements[0]]).filter(camp => !camp.spotted && camp !== stronghold);
// Draw the part of the world that starts at (left, top) into a map. `scale` is pixels of screen per pixel of world. `mark` sizes
// the dots and pins, and `icon` is how many of the map's own pixels make one on the page, so that icons look as large on any map.
function drawMap(target, left, top, scale, mark, icon) {
  const paint = target.getContext("2d");
  const wide = target.width / scale, high = target.height / scale;
  const sx = x => (x - left) * scale, sy = y => (y - top) * scale;
  paint.setTransform(1, 0, 0, 1, 0, 0);
  paint.drawImage(mapPicture, (left - WORLD.left) * MAP_SCALE, (top - WORLD.top) * MAP_SCALE, wide * MAP_SCALE, high * MAP_SCALE,
    0, 0, target.width, target.height);
  paint.drawImage(explored.cover, sx(WORLD.left), sy(WORLD.top),
    explored.cover.width * EXPLORE_SQUARE * scale, explored.cover.height * EXPLORE_SQUARE * scale);
  const dot = (x, y, color, radius) => {
    paint.beginPath(); paint.arc(x, y, radius * mark, 0, Math.PI * 2); paint.fillStyle = color; paint.fill();
  };
  if (ruler && flight.airborne && flight.range !== null) {
    paint.strokeStyle = "#fff9ddaa"; paint.lineWidth = mark; paint.setLineDash([3 * mark, 3 * mark]);
    paint.beginPath(); paint.arc(sx(flight.perch.x), sy(flight.perch.y), flight.range * scale, 0, Math.PI * 2); paint.stroke();
    paint.setLineDash([]);
  }
  for (const site of constructionSites) dot(sx(site.x), sy(site.y), "#806043", 2.5);
  // The home town hall, the stronghold until it falls, and a special event wait at the rim when they are out of view, on the
  // straight line from the King to them.
  const onLineTo = (place, edge) => {
    const fromX = sx(king.x), fromY = sy(king.y), dx = sx(place.x) - fromX, dy = sy(place.y) - fromY;
    const room = (from, step, size) => step > 0 ? Math.max(0, size - edge - from) / step : step < 0 ? Math.max(0, from - edge) / -step : 1;
    const along = Math.min(1, room(fromX, dx, target.width), room(fromY, dy, target.height));
    return [fromX + dx * along, fromY + dy * along];
  };
  if (boat.dock && !boat.aboard) drawMapIcon(paint, "boat", sx(boat.x), sy(boat.y), icon * .85);
  for (const { x, y } of restFires()) drawMapIcon(paint, "campfire", sx(x), sy(y), icon * .8);
  for (const { kind, x, y } of finishedBases().slice(1)) drawMapIcon(paint, kind, sx(x), sy(y), icon * .9);
  drawMapIcon(paint, "hall", ...onLineTo(townHall, 10 * icon), icon);
  // A camp the King has seen stays on the maps until it is beaten, also at the rim, so that he finds his way back to it.
  for (const camp of seenCamps()) drawMapIcon(paint, "camp", ...onLineTo(camp, 9 * icon), icon * .85);
  if (!stronghold.cleared) drawTowerMark(paint, ...onLineTo(stronghold, 14 * mark), mark);
  for (const place of [...oreVeins, ...finds]) {
    if (!(place.found || place.marked) || place.claimed) continue;
    if (isPlace(place)) {
      drawPlaceMark(paint, ...(place.found ? [sx(place.x), sy(place.y)] : onLineTo(place, 8 * mark)), mark);
      continue;
    }
    // Places a camp marked wait at the rim until they have been seen, to point the way there.
    paint.save(); paint.translate(...(place.found ? [sx(place.x), sy(place.y)] : onLineTo(place, 7 * mark))); paint.rotate(Math.PI / 4);
    paint.fillStyle = "#493524"; paint.fillRect(-4 * mark, -4 * mark, 8 * mark, 8 * mark);
    paint.fillStyle = { cart: "#f7cf57", lost: "#8fd3f0" }[place.kind] ?? "#f08a3c"; paint.fillRect(-2.7 * mark, -2.7 * mark, 5.4 * mark, 5.4 * mark);
    paint.restore();
  }
  for (const enemy of activeEnemies()) {
    if (enemy.hp > 0 && combat.discovered.has(enemy.site)) dot(sx(enemy.x), sy(enemy.y), "#e0241b", ["bear", "beast"].includes(enemy.kind) ? 2.8 : 2.1);
  }
  paint.strokeStyle = "#fff9dd"; paint.lineWidth = mark;
  paint.strokeRect(sx(camera.x), sy(camera.y), camera.width * scale, camera.height * scale);
  const pin = (place, sign) => {
    const [x, y] = onLineTo(place, 9 * mark);
    paint.save();
    paint.translate(x, Math.max(y - 9.6 * mark, 8 * mark)); // the tip touches the place
    paint.scale(mark * .32, mark * .32);
    paint.rotate(Math.PI / 2);
    smoothOutlined(paint, sign.back, SIGN_SHAPE, 4);
    paint.rotate(-Math.PI / 2);
    paint.translate(0, -2);
    sign.paint(paint);
    paint.restore();
  };
  const goal = openingWaypoint?.();
  const searched = goal?.search ? [goal] : openingDismissed ? campsToFind().map(searchArea) : goal || openingGuide.hidden || campList.hidden ? [] : campChoices().map(({ camp }) => campGoal(camp, "").waypoint());
  for (const area of searched) if (area.search) {
    const goal = area;
    const x = sx(goal.x), y = sy(goal.y), radius = goal.radius * scale;
    paint.beginPath(); paint.arc(x, y, radius, 0, Math.PI * 2);
    paint.fillStyle = GOAL_SIGN.back + "44"; paint.fill();
    paint.setLineDash([5 * mark, 4 * mark]); paint.lineWidth = 2 * mark; paint.strokeStyle = GOAL_SIGN.back; paint.stroke(); paint.setLineDash([]);
    paint.font = `800 ${15 * mark}px Nunito, system-ui`; paint.textAlign = "center"; paint.textBaseline = "middle";
    paint.lineWidth = 3 * mark; paint.strokeText("?", x, y); paint.fillStyle = GOAL_SIGN.front; paint.fillText("?", x, y);
    if (searched.length === 1 && (x < 0 || x > target.width || y < 0 || y > target.height)) pin(goal, GOAL_SIGN);
  } else pin(area, GOAL_SIGN);
  if (goal && !goal.search) pin(goal, GOAL_SIGN);
  if (events.active) pin(events.active, EVENT_SIGN);
  if (mapPin) pin(mapPin, PIN_SIGN);
  for (const camp of openCamps()) {
    const x = sx(camp.x), y = sy(camp.y);
    if (x > 0 && x < target.width && y > 0 && y < target.height) pin(camp, BUILD_SIGN);
  }
  dot(sx(king.x), sy(king.y), "#fff8d9", 3.5); dot(sx(king.x), sy(king.y), "#344d35", 1.5);
  if (ruler && flight.airborne) {
    const [x, y] = onLineTo(flight.perch, 7 * mark);
    const size = 5 * mark;
    paint.beginPath();
    paint.moveTo(x, y - size); paint.lineTo(x + size, y);
    paint.lineTo(x, y + size); paint.lineTo(x - size, y);
    paint.closePath();
    paint.fillStyle = "#b9e4d3"; paint.fill();
    paint.strokeStyle = "#344d35"; paint.lineWidth = 1.5 * mark; paint.stroke();
  }
}

const minimap = document.querySelector("#minimap");
const MINIMAP_SPAN = 3000; // how much of the world the minimap shows from side to side
function drawMinimap() {
  explored.reveal(king.x, king.y);
  if (mapPictureVersion < 0) paintMapPicture();
  const scale = minimap.width / MINIMAP_SPAN, high = minimap.height / scale;
  drawMap(minimap, clamp(king.x - MINIMAP_SPAN / 2, WORLD.left, WORLD.right - MINIMAP_SPAN),
    clamp(king.y - high / 2, WORLD.top, WORLD.bottom - high), scale, 2, .85 * minimap.width / (minimap.clientWidth || 150));
}

// Travel. From the campfire of a town hall or outpost the King and his squad can go to any other, picked on the map.
const travelButton = document.querySelector("#travel-action"), travelList = document.querySelector("#travel-list"), travelVeil = document.querySelector("#travel-veil");
let travelling = false; // whether the open map asks where to go
const baseHere = () => finishedBases().find(({ fire }) => ((king.x - fire.x) / fire.rx) ** 2 + ((king.y - fire.y) / fire.ry) ** 2 <= 1.3);
const travelSpots = () => { const here = baseHere(); return finishedBases().filter(base => base !== here); };
const canTravel = () => NEW_FIGHTS && Boolean(ruler) && !inFight() && !flight.airborne && !boat.aboard && !placement && bases.length > 1 && Boolean(baseHere()) && travelSpots().length > 0;
const baseName = base => base === bases[0] ? "Home" : capitalized((CAMP_CHOICES.find(({ camp }) => camp === base.camp) ?? base.camp).name);
function refreshTravelAction() {
  travelButton.hidden = !canTravel() || !help.hidden || !buildMenu.hidden || villageDialog.open;
}
function travelTo(base) {
  if (!canTravel()) return;
  const { fire } = base, squad = workers.filter(fox => isWarrior(fox) && !fox.guard && !fox.rests);
  clearInput();
  Object.assign(king, { x: fire.x, y: fire.y + 26 });
  viewOffset.x = viewOffset.y = 0;
  boat.walk = fallingBack = march = null;
  for (const [i, fox] of squad.entries()) {
    const angle = Math.PI * 2 * i / squad.length, reach = .6 + i % 3 * .35;
    Object.assign(fox, { x: fire.x + Math.cos(angle) * fire.rx * reach, y: fire.y + Math.sin(angle) * fire.ry * reach, combatPath: null, opponent: null });
  }
  setSquadOrder("follow");
  stepAside();
  dropCampView();
  updateCamera();
  // The new place fades in, so that the view doesn't jump.
  travelVeil.classList.remove("lifting"); void travelVeil.offsetWidth; travelVeil.classList.add("lifting");
  villageStatus.textContent = base === bases[0] ? "You are home" : `You are at the ${baseName(base).toLowerCase()}`;
  saveVillage();
  needsDraw = true;
}
function openTravel() {
  if (!canTravel()) return;
  travelling = true;
  openMap();
  travelList.replaceChildren(...travelSpots().map((base, index) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "button"; button.textContent = baseName(base);
    button.prepend(Object.assign(document.createElement("b"), { textContent: index + 1 }));
    button.addEventListener("click", () => { mapDialog.close(); travelTo(base); });
    return button;
  }));
}
travelButton.addEventListener("click", openTravel);
// A numbered gold coin on each place to go to. Its button below the map has the same number.
function drawTravelSpots(density) {
  const paint = fullMap.getContext("2d"), scale = fullMap.width / WORLD.width;
  paint.save();
  paint.font = `800 ${14 * density}px Nunito, system-ui`; paint.textAlign = "center"; paint.textBaseline = "middle";
  for (const [index, base] of travelSpots().entries()) {
    const x = (base.x - WORLD.left) * scale, y = (base.y - WORLD.top) * scale;
    for (const [color, radius] of [["#3a2a1c", 13], ["#ffd34f", 10.8]]) { paint.beginPath(); paint.arc(x, y, radius * density, 0, Math.PI * 2); paint.fillStyle = color; paint.fill(); }
    paint.fillStyle = "#3a2a1c"; paint.fillText(index + 1, x, y + density);
  }
  paint.restore();
}

// What the marks on the full map mean. Only those that are on it now are explained.
const mapKey = document.querySelector("#map-key");
function showMapKey(density) {
  const dot = (color, radius) => paint => {
    paint.beginPath(); paint.arc(0, 0, radius, 0, Math.PI * 2); paint.fillStyle = color; paint.fill();
  };
  const icon = kind => paint => drawMapIcon(paint, kind, 0, 0, 1.15);
  const pin = sign => paint => {
    paint.translate(0, -2); paint.scale(.36, .36); paint.rotate(Math.PI / 2);
    smoothOutlined(paint, sign.back, SIGN_SHAPE, 4);
    paint.rotate(-Math.PI / 2); paint.translate(0, -2);
    sign.paint(paint);
  };
  const diamond = color => paint => {
    paint.rotate(Math.PI / 4);
    paint.fillStyle = "#493524"; paint.fillRect(-6, -6, 12, 12);
    paint.fillStyle = color; paint.fillRect(-4, -4, 8, 8);
  };
  const searchMark = paint => {
    paint.beginPath(); paint.arc(0, 0, 9, 0, Math.PI * 2); paint.fillStyle = GOAL_SIGN.back + "44"; paint.fill();
    paint.setLineDash([4, 3]); paint.lineWidth = 2; paint.strokeStyle = GOAL_SIGN.back; paint.stroke();
  };
  const found = kind => finds.some(find => find.kind === kind && (find.found || find.marked) && !find.claimed);
  const entries = [
    [true, "Your King", paint => { dot("#493524", 7)(paint); dot("#fff8d9", 5.6)(paint); dot("#344d35", 2.4)(paint); }],
    [true, "Town hall", icon("hall")],
    [finishedBases().some(base => base.kind === "outpost"), "Outpost", icon("outpost")],
    [constructionSites.length, "Your buildings", dot("#806043", 3.4)],
    [restFires().length, "Healing fire", icon("campfire")],
    [boat.dock && !boat.aboard, "Your boat", icon("boat")],
    [openCamps().length, "Place to build", pin(BUILD_SIGN)],
    openingWaypoint?.()?.search ? [true, "Look for your goal here", searchMark] : [openingWaypoint?.(), "Your goal", pin(GOAL_SIGN)],
    [events.active, "Special event", pin(EVENT_SIGN)],
    [mapPin, "Your pin", pin(PIN_SIGN)],
    [NEW_FIGHTS && landHeld(), "Your land", paint => { dot("#493524", 7.5)(paint); dot("#a0d85e", 6)(paint); }],
    [!openingWaypoint && campsToFind().length, "Look for a camp here", searchMark],
    [seenCamps().length, "Enemy camp", icon("camp")],
    [!stronghold.cleared, "Badger stronghold", paint => drawTowerMark(paint, 0, 2, 1)],
    [activeEnemies().some(enemy => enemy.hp > 0 && combat.discovered.has(enemy.site)), "Enemy", dot("#e0241b", 3.4)],
    [oreVeins.some(vein => (vein.found || vein.marked) && !vein.claimed), "Ore Deposit", diamond("#f08a3c")],
    [found("cart"), "Abandoned cart", diamond("#f7cf57")],
    [found("lost"), "Lost villagers", diamond("#8fd3f0")],
    [places().some(place => (place.found || place.marked) && !place.claimed), "Hidden place", paint => drawPlaceMark(paint, 0, 0, 1.2)],
    [flight.airborne, "Takeoff spot", paint => { paint.rotate(Math.PI / 4); paint.fillStyle = "#344d35"; paint.fillRect(-5, -5, 10, 10); paint.fillStyle = "#b9e4d3"; paint.fillRect(-3.4, -3.4, 6.8, 6.8); }],
  ];
  mapKey.replaceChildren(...entries.filter(([shown]) => shown).map(([, label, draw]) => {
    const item = document.createElement("li"), picture = document.createElement("canvas"), paint = picture.getContext("2d");
    picture.width = picture.height = 24 * density;
    paint.scale(density, density); paint.translate(12, 12);
    draw(paint);
    item.append(picture, label);
    return item;
  }));
}

// The full map. The game waits while it is open.
const mapDialog = document.querySelector("#map-dialog");
const fullMap = document.querySelector("#full-map");
function openMap() {
  if (!ruler || mapDialog.open) return;
  clearInput();
  explored.reveal(king.x, king.y);
  paintMapPicture();
  mapDialog.classList.toggle("travelling", travelling);
  travelList.hidden = !travelling;
  document.querySelector("#map-title").textContent = travelling ? "Travel" : "Map";
  mapDialog.showModal();
  const density = Math.min(window.devicePixelRatio || 1, 2);
  fullMap.width = Math.round(fullMap.clientWidth * density);
  fullMap.height = Math.round(fullMap.width * WORLD.height / WORLD.width);
  let mapLabel = "The land your King has explored, with north at the top";
  if (flight.airborne) {
    mapLabel += ". A green diamond marks takeoff.";
    mapLabel += flight.range === null ? " Golden feathers have no flight range limit." : " The dashed circle shows flight range.";
  }
  fullMap.setAttribute("aria-label", mapLabel);
  const mapGoal = document.querySelector("#map-goal");
  mapGoal.hidden = !openingWaypoint || travelling;
  mapGoal.querySelector("strong").textContent = document.querySelector("#opening-title").textContent;
  drawFullMap();
}
function drawFullMap() {
  const density = Math.min(window.devicePixelRatio || 1, 2);
  drawMap(fullMap, WORLD.left, WORLD.top, fullMap.width / WORLD.width, density * 1.3, density * 1.15);
  document.querySelector("#map-pin").textContent = travelling ? "Tap a place to go there with your squad." : mapPin ? "Tap your pin to remove it." : "Tap the map to pin a place.";
  mapWalk.hidden = travelling || !canMarch() || !campsToRetry().length;
  if (mapWalk.hidden) return drawMapNotes(density);
  mapWalk.replaceChildren(...campsToRetry().map(camp => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "button go"; button.textContent = `Walk to the ${CAMP_CHOICES.find(choice => choice.camp === camp)?.name ?? camp.name}`;
    button.addEventListener("click", () => { mapDialog.close(); startMarch(camp); });
    return button;
  }));
  drawMapNotes(density);
}
function drawMapNotes(density) {
  mapKey.hidden = travelling;
  if (travelling) drawTravelSpots(density);
  else showMapKey(density);
}
// A tap on the full map pins that place, and a tap on the pin takes it away. Its picture stands above its place, so both count.
fullMap.addEventListener("click", event => {
  const box = fullMap.getBoundingClientRect(), scale = box.width / WORLD.width;
  const x = WORLD.left + (event.clientX - box.left) / scale, y = WORLD.top + (event.clientY - box.top) / scale;
  if (travelling) {
    const base = nearestOf(travelSpots(), { x, y });
    if (Math.hypot(base.x - x, base.y - y) * scale < 32) { mapDialog.close(); travelTo(base); }
    return;
  }
  const onPin = mapPin && Math.abs(x - mapPin.x) * scale < 16 && (y - mapPin.y) * scale < 10 && (y - mapPin.y) * scale > -30;
  mapPin = onPin ? null : { x: clamp(Math.round(x), WORLD.left, WORLD.right), y: clamp(Math.round(y), WORLD.top, WORLD.bottom) };
  needsDraw = true;
  drawFullMap();
});
const mapWalk = document.querySelector("#map-walk");
mapDialog.addEventListener("close", () => { travelling = false; needsDraw = true; });
document.querySelector("#open-map").addEventListener("click", () => openMap());
let lastMapDraw = -Infinity;
let lastFrame = performance.now();
let lastDraw = -Infinity;
function frame(now) {
  // Limit a long frame so returning to the tab cannot jump through an obstacle.
  const seconds = clamp((now - lastFrame) / 1000, 0, .05);
  lastFrame = now;
  if (ruler && !mapDialog.open && !tradeDialog.open && !perkDialog.open && !victory.dialog.open) {
    update(seconds);
    if (villageTime - savedAt >= SAVE_SECONDS) saveVillage();
    if (victoryDue()) openVictory();
    else if (perkDue()) openPerks();
  }
  if (floatingEvents.length) {
    for (let i = floatingEvents.length - 1; i >= 0; i--) {
      if (villageTime - floatingEvents[i].started >= floatingEvents[i].seconds) floatingEvents.splice(i, 1);
    }
    needsDraw = true;
  }
  if (now - lastMapDraw >= 250) {
    drawMinimap();
    lastMapDraw = now;
    if (ruler) needsDraw = true; // a pointer may have to come or go while all stands still
  }
  if ([...bases, ...restFires()].some(({ fire }) => isVisible(fire))) needsDraw = true;
  const riverVisible = [0, .25, .5, .75, 1].some(part =>
    Math.abs(riverX(camera.y + camera.height * part) - camera.x - camera.width / 2) < camera.width / 2 + 220);
  const streamVisible = streams.some(stream => [0, .5, 1].some(part =>
    Math.abs(stream.y(camera.x + camera.width * part) - camera.y - camera.height / 2) < camera.height / 2 + 100));
  if (needsDraw || ((riverVisible || streamVisible) && now - lastDraw >= 30)) {
    draw(now);
    lastDraw = now;
    needsDraw = Boolean(HOME_SIGN.fading || GOAL_SIGN.fading || EVENT_SIGN.fading || FIND_SIGN.fading || RAID_SIGN.fading || PIN_SIGN.fading);
  }
  prepareGround();
  requestAnimationFrame(frame);
}

// Victory. The game is won when the badger stronghold falls. Once the fight has settled, a full screen shows the King and
// his squad before the taken keep, and the village waits until the player goes on. It is shown once in each village.
const victory = { dialog: document.querySelector("#victory"), scene: document.querySelector("#victory-scene"), seen: false };
const VICTORY_DELAY = ANNOUNCE_AFTER + 5.5; // seconds after the last blow, while the banner names the loot
// Where the squad stands around the King, nearest first.
const VICTORY_RANKS = [[-46, 26], [46, 26], [-22, 62], [24, 62], [-88, 48], [88, 48], [-66, 76], [68, 76], [-128, 60], [130, 60], [-108, 84], [112, 84]];
const WINS_KEY = "root-and-crown-wins"; // wins and best time for each King, kept apart from the village so they outlast it
const VICTORY_VIEW = { half: 212, top: -330 - KEEP_BACK, bottom: 140 - KEEP_BACK }; // the land around the camp's middle that must fit

// The keep changes its banners for the King's, here and on the map from then on.
function flyOwnColors() {
  solidLandmarks.find(item => item.kind === "keep").skin = "taken keep";
  needsDraw = true;
}
const victoryDue = () => stronghold.cleared && !victory.seen && villageTime - stronghold.foughtAt >= VICTORY_DELAY &&
  !inFight() && !villageDialog.open && buildMenu.hidden && help.hidden && !placement;

function paintVictoryScene() {
  const { dialog, scene } = victory, density = Math.min(window.devicePixelRatio || 1, 2);
  const view = dialog.querySelector(".victory-view").getBoundingClientRect();
  scene.width = Math.round(scene.clientWidth * density);
  scene.height = Math.round(scene.clientHeight * density);
  const paint = scene.getContext("2d"), { half, top, bottom } = VICTORY_VIEW;
  const scale = Math.min(1.4, view.width / (half * 2), view.height / (bottom - top));
  const left = stronghold.x - (view.left + view.width / 2) / scale;
  const above = stronghold.y + (top + bottom) / 2 - (view.top + view.height / 2) / scale;
  const right = left + scene.clientWidth / scale, below = above + scene.clientHeight / scale;
  paint.fillStyle = GRASS;
  paint.fillRect(0, 0, scene.width, scene.height);
  paint.setTransform(density * scale, 0, 0, density * scale, -left * density * scale, -above * density * scale);
  const [firstColumn, lastColumn] = pieceRange(left, right), [firstRow, lastRow] = pieceRange(above, below);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      paint.drawImage(groundPiece(column, row), column * PIECE - PIECE_RIM, row * PIECE - PIECE_RIM);
    }
  }
  const x = stronghold.x, y = stronghold.y + 32 - KEEP_BACK;
  // The kinds of warriors take turns, so that all are seen.
  const kinds = WARRIOR_JOBS.map(job => workers.filter(fox => fox.assignment === job));
  const inTurn = Array.from({ length: Math.max(...kinds.map(kind => kind.length)) }, (_, index) => kinds.map(kind => kind[index])).flat().filter(Boolean);
  const squad = inTurn.slice(0, VICTORY_RANKS.length).map(({ kind, assignment }, index) => {
    const [across, down] = VICTORY_RANKS[index];
    return { kind, assignment, x: x + across, y: y + down, facing: across < 0 ? 1 : -1, step: 0 };
  });
  const cast = [{ kind: king.kind, x, y, facing: 1, step: 0 }, ...squad];
  const props = sceneryIndex.within(left - KEEP_REACH, above - KEEP_REACH, right + KEEP_REACH, below + KEEP_REACH).filter(item => !item.source?.hidden);
  for (const item of [...props, ...cast].sort((a, b) => a.y - b.y)) {
    const source = item.source ?? item, size = item.size || 1;
    paint.save();
    paint.translate(item.x, item.y);
    if (cast.includes(item)) drawAnimal(paint, item);
    else if (item.kind === "rock") drawRock(paint, item.size);
    else if (item.sprite) {
      const { sprite, originX, originY, artWidth, artHeight } = source.skin ? getScenerySprite({ kind: source.skin }) : item;
      paint.drawImage(sprite, -originX * size, -originY * size, artWidth * size, artHeight * size);
    }
    paint.restore();
  }
}

function readWins() {
  try { return JSON.parse(localStorage.getItem(WINS_KEY)) ?? {}; } catch { return {}; }
}
// Wins in New game plus have a record of their own.
const winsName = kind => PLUS ? kind + " plus" : kind;
// Add this village's win to its King's record. Returns whether it beat an earlier best time.
function recordWin(seconds) {
  if (TEST_MAP) return false;
  const wins = readWins(), { count = 0, best = Infinity } = wins[winsName(king.kind)] ?? {};
  wins[winsName(king.kind)] = { count: count + 1, best: Math.min(best, seconds) };
  try { localStorage.setItem(WINS_KEY, JSON.stringify(wins)); } catch { /* storage is full or blocked: only the record is lost */ }
  return count > 0 && seconds < best;
}
const wholeMinutes = seconds => Math.max(1, Math.round(seconds / 60));
// The land is grown while the page loads, so the switch for New game plus loads it again.
// The choice of a perk waits until the fight is over, the camp's banner has been read and no menu is open.
const perkDialog = document.querySelector("#perk-dialog"), PERK_DELAY = 5;
const perkDue = () => OLD_PLUS && owedPerk() && !inFight() && !raid.party && !(raid.coming?.at - villageTime < 20) && !placement && buildMenu.hidden && help.hidden &&
  !villageDialog.open && !announcing() && villageTime - Math.max(...settlements.filter(camp => camp.cleared).map(camp => camp.foughtAt ?? -Infinity)) > PERK_DELAY;
document.querySelector("#perks-owned").addEventListener("click", () => { renown.pointUntil = 0; document.querySelector("#perks-dialog").showModal(); });
function perkCard(perk, tag) {
  const card = document.createElement(tag), icon = document.createElement("span"), words = document.createElement("span");
  const name = document.createElement("strong"), text = document.createElement("small");
  card.className = "perk";
  icon.className = "icon perk-" + perk;
  icon.setAttribute("aria-hidden", "true");
  name.textContent = PERKS[perk].name;
  text.textContent = PERKS[perk].text;
  words.append(name, text);
  card.append(icon, words);
  return card;
}
// `chosen` is the perk just picked, when another is owed at once, so that the second choice doesn't look like the first.
function openPerks(chosen = null) {
  const kind = owedPerk(), owed = settlements.filter(camp => camp.cleared && camp !== stronghold).length - perks.size;
  document.querySelector("#perk-title").textContent = chosen ? "Choose another perk" : "Choose a perk";
  document.querySelector("#perk-intro").textContent = chosen ? `${PERKS[chosen].name} is yours. You cleared more than one camp, so pick ${owed > 1 ? owed + " more" : "one more"}.`
    : owed > 1 ? `Pick the first of ${owed}.` : "Pick one, for this village.";
  document.querySelector("#perk-choices").replaceChildren(...Object.keys(PERKS).filter(perk => PERKS[perk].camp === kind && !perks.has(perk)).map(perk => {
    const card = perkCard(perk, "button");
    card.type = "button";
    card.addEventListener("click", () => {
      perks.add(perk);
      saveVillage();
      if (owedPerk()) { openPerks(perk); return; }
      perkDialog.close();
      showNotice(`${PERKS[perk].name} is yours for this village.`);
    });
    return card;
  }));
  clearInput();
  if (!perkDialog.open) perkDialog.showModal();
}
perkDialog.addEventListener("cancel", event => event.preventDefault());
perkDialog.addEventListener("close", () => { needsDraw = true; });
function refreshPerks() {
  // A small button in the title row opens Renown and the perks, so that they take no room from the upgrades.
  const owned = document.querySelector("#perks-owned"), list = document.querySelector("#perk-list");
  owned.hidden = !perks.size && !renownPoints() || shownTab() !== "upgrades" || !selectedBarracks;
  const title = perks.size ? "Perks" : NEW_FIGHTS ? "Land" : "Renown";
  owned.querySelector("span").textContent = title;
  document.querySelector("#perks-title").textContent = perks.size && renown.points ? "Renown and perks" : title;
  if (list.childElementCount === perks.size) return;
  owned.querySelector("b").textContent = perks.size || "";
  list.replaceChildren(...[...perks].map(perk => perkCard(perk, "li")));
}

let tutorialChoice = null;
try { tutorialChoice = localStorage.getItem(TUTORIAL_KEY); } catch { /* storage is blocked: as for a new player */ }
setTutorial(tutorialChoice ? tutorialChoice === "on" : !Object.keys(readWins()).length);
for (const button of document.querySelectorAll(".tutorial-switch")) button.addEventListener("click", toggleTutorial);
const plusSwitch = document.querySelector("#plus-switch");
plusSwitch.addEventListener("click", () => reloadFor(PLUS ? "new" : "new plus"));
// Once any King has won, the cards that offer the Kings show each one's record, and New game plus can be chosen.
function showWins() {
  const wins = readWins();
  if (!Object.keys(wins).length && !PLUS) return;
  plusSwitch.hidden = false;
  plusSwitch.setAttribute("aria-checked", String(PLUS));
  for (const card of document.querySelectorAll(".king-card")) {
    const record = wins[winsName(card.dataset.king)], label = card.querySelector(".king-wins");
    label.hidden = false;
    label.classList.toggle("won", Boolean(record));
    label.querySelector("b").textContent = record ? `${record.count} ${record.count === 1 ? "win" : "wins"}` : "No wins";
    label.querySelector("span").textContent = record ? `Best ${wholeMinutes(record.best)} min` : "";
  }
}

function openVictory() {
  const { dialog } = victory, won = Number.isFinite(stronghold.foughtAt) ? stronghold.foughtAt : villageTime;
  const totals = { minutes: wholeMinutes(won), villagers: resources.population,
    warriors: workers.filter(isWarrior).length, camps: `${campsCleared()} / ${settlements.length}` };
  for (const [name, total] of Object.entries(totals)) dialog.querySelector(`[data-total="${name}"]`).textContent = total;
  const firstWin = !Object.keys(readWins()).length && !PLUS, { name } = rulers[king.kind];
  dialog.querySelector("#victory-line").textContent = recordWin(won) ? `Your fastest win as ${name}!`
    : firstWin ? "New game plus is open. Choose it with your next village." : `The woods are yours, ${name}.`;
  victory.seen = true;
  saveVillage(); // at once, so that a win is never counted twice
  const leaves = dialog.querySelector(".victory-leaves");
  leaves.replaceChildren(...Array.from({ length: 26 }, (_, index) => {
    const leaf = document.createElement("i"), pick = channel => chance(index, channel, 90);
    leaf.style.cssText = `left: ${pick(0) * 100}%; top: ${pick(1) * 100}%; background: ${["#f7cf57", "#d9553f", "#7bab4a", "#fff3d6"][index % 4]}; ` +
      `rotate: ${pick(2) * 360}deg; animation-duration: ${7 + pick(3) * 6}s; animation-delay: ${-pick(4) * 13}s`;
    return leaf;
  }));
  clearInput();
  banner.hidden = true;
  dialog.showModal();
  paintVictoryScene();
}
victory.dialog.addEventListener("close", () => { needsDraw = true; });
document.querySelector("#victory-continue").addEventListener("click", () => victory.dialog.close());
document.querySelector("#victory-new").addEventListener("click", () => {
  saveVillage(); // the next page offers the way back to this village
  reloadFor("new");
});
// Watched for the same reason as the world's canvas.
new ResizeObserver(() => { if (victory.dialog.open) paintVictoryScene(); }).observe(victory.scene);

// Saving. The village is written to this browser every few seconds of play and whenever the game goes out of view, and
// time stands still while the player is away. Everything is stored by what it is and where it stands, never by its place
// in a list, so villages survive changes to the game. Villagers put down the task in hand and pick it up again on return.
// Times are village times, which carry on from where they stopped.
// When you add something to the game that should last, add it to describeVillage() and restoreVillage(). A village saved
// before that won't have it, so give it a fallback.
const SAVE_SECONDS = 5;
let savedAt = 0, saving = !TEST_MAP;
const pick = (item, names) => Object.fromEntries(names.filter(name => item[name] !== undefined).map(name => [name, item[name]]));
const WORKER_FIELDS = ["name", "x", "y", "facing", "assignment", "parking", "returnHome", "idleReason", "auto", "post", "hp", "maxHp", "guard", "waitsAt", "rests", "owes", "bed"];
const BOAT_FIELDS = ["x", "y", "angle", "aboard", "sailingHome", "perch"];

// A fight that has knocked warriors out goes on after a visit where it was: who beat them, and whether the squad is on its way home.
function describeLosses() {
  const { knocked, at, foe, homeAt } = losses;
  if (!knocked.length) return undefined;
  return { at, homeAt, foe: foe ? { ...pick(foe, ["x", "y"]), site: foe.site && !foe.site.pack?.warband ? siteName(foe.site) : undefined } : null };
}
// Runs once the enemies are back. Villages saved before this wake the fallen at home at once.
function restoreLosses(saved) {
  if (!saved) return;
  const { at, homeAt, foe } = saved, site = foe && enemySites.find(item => siteName(item) === foe.site);
  Object.assign(losses, { at, homeAt, foe: foe && (site?.enemy ?? { x: foe.x, y: foe.y, site: site ?? {} }) });
}
function describeVillage() {
  const farms = completedFarms();
  const cargo = load => pick(load, ["resource", "amount"]);
  return {
    version: SAVE_VERSION, map: GAME_NUMBER, layout: PLUS ? "middle" : OLD_LAYOUT ? undefined : ROOMY ? "clearing" : "corner", villageTime, resources: withLooseLoot(), clearedLand, openingProgress, openingDismissed,
    king: pick(king, ["kind", "x", "y", "facing", "hp", "maxHp", "struckAt"]), kingHeading,
    workers: workers.map(fox => ({ ...pick(fox, WORKER_FIELDS), load: fox.load && cargo(fox.load),
      farm: farms.includes(fox.workplace) ? spotName(fox.workplace) : null, raft: fox.raft ? boat.rafts.indexOf(fox.raft) : null })),
    berries: berryBushes.filter(bush => bush.trips < BUSH_TRIPS).map(bush => ({ spot: spotName(bush), ...pick(bush, ["trips", "ripeAt", "skin"]) })),
    newcomerJob, recruitment, emptyPlaces, knocked: losses.knocked, lost: describeLosses(), fallenExplained, explained: [...explained], stoneGone,
    piles: supplyPiles.map(pile => ({ x: pile.x, y: pile.y, ...cargo(pile) })),
    orders: harvestOrders.map(spotName),
    calledOff: solidLandmarks.filter(item => item.cancelled).map(spotName),
    sites: constructionSites.map(site => ({ ...pick(site, ["kind", "x", "y", "side", "facing", "nextHarvestAt", "broken", "repairPaid", "moved"]), built: site.progress === 1,
      training: (site.trainingQueue || []).map(({ fox, job, readyAt }) => ({ fox: workers.indexOf(fox), job, readyAt })) })),
    upgrades: Object.fromEntries(Object.entries(upgrades).map(([job, parts]) => [job,
      Object.fromEntries(Object.entries(parts).map(([part, ladder]) => [part, pick(ladder, ["tool", "level"])]))])),
    order: combat.order === "fight" ? "follow" : combat.order,
    longerRespawns: true,
    selfStaffing: true, // saved since villagers find work by themselves
    bronzeIron: true, // saved since bronze gear costs iron and camps give more of it
    enemies: Object.fromEntries(enemySites.filter(site => !site.pack?.warband).map(site => [siteName(site), { respawnAt: site.respawnAt, home: site.home,
      discovered: combat.discovered.has(site), beaten: site.beaten, fellAt: site.enemy ? undefined : site.fellAt, alive: site.enemy && site.enemy.hp > 0 ? pick(site.enemy, ["x", "y", "hp"]) : null }])),
    camps: mainCamps.map(camp => pick(camp, ["x", "y"])),
    ...(BADGER_TOWN && { badgerTown: true }), ...(WIDE_COURTYARD && { wideCourtyard: true }), ...(NEW_FIGHTS && { newFights: true }),
    ...(ROOMY && { wild: ringSites.map(site => pick(site, ["kind", "x", "y"])), bear: bearDen.x === Infinity ? undefined : pick(bearDen, ["x", "y"]) }),
    stops: Object.fromEntries(settlements.filter(camp => camp.stop).map(camp => [camp.name, pick(camp, ["x", "y"])])),
    bases: bases.slice(1).map(({ camp, progress }) => ({ camp: settlements.indexOf(camp), progress })),
    guard: bases.findIndex(base => base.fire === guardedFire),
    guardedRest: settlements.findIndex(camp => camp.rest?.fire === guardedFire),
    victorySeen: victory.seen,
    // A siege under way starts over a minute ahead.
    raid: OLD_PLUS ? { fought: raid.fought - (raid.party ? 1 : 0), resumed: raid.party ? 60 : raid.coming ? Math.max(30, raid.coming.at - villageTime) : raid.resumed } : undefined,
    perks: OLD_PLUS ? [...perks] : undefined,
    packs: wildPacks,
    stage: town.stage,
    prey: prey.map(animal => pick(animal, ["kind", "x", "y", "facing", "backAt"])),
    warbands: WAR_LAND ? pick(warbands, ["beaten"]) : undefined, // those that are out form up again on return
    settlements: Object.fromEntries(settlements.map(camp => [siteName(camp), { cleared: camp.cleared, spotted: camp.spotted, searched: camp.searched, foughtAt: camp.foughtAt, everHalved: camp.everHalved, torn: camp.torn, tried: camp.tried }])),
    veins: oreVeins.map(vein => pick(vein, ["x", "y", "level", "claimed", "found", "marked"])),
    finds: finds.map(find => pick(find, ["kind", "x", "y", "level", "claimed", "found", "marked"])),
    renown: renown.points,
    learned, trainingOrders, ordersPaid: true, selfTraining, newcomers, firstFarmMoved,
    chosenCamp: chosenCamp ? siteName(chosenCamp) : undefined,
    crates: crates.map(crate => pick(crate, ["kind", "x", "y", "loot", "broken"])),
    events: describeEvents(),
    floats: floats.map(item => pick(item, ["turn", "backAt"])), floatsNoticed,
    boat: { ...pick(boat, BOAT_FIELDS), dock: boat.dock && spotName(boat.dock),
      rafts: boat.rafts.map(raft => pick(raft, ["x", "y", "angle"])) },
    flight: flight.airborne ? pick(flight, ["perch", "range", "height", "landing"]) : null,
    flyReadyAt: king.kind === "owl" ? flight.readyAt : undefined,
    explored: explored.save(),
    mapPin: mapPin ?? undefined,
  };
}

function saveVillage() {
  if (!ruler || !saving) return;
  savedAt = villageTime;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(describeVillage()));
  } catch {
    saving = false;
    showNotice("This browser can't save your village.");
  }
}

function restoreVillage(save) {
  const known = (target, values) => {
    for (const name of Object.keys(target)) if (values?.[name] !== undefined) target[name] = values[name];
  };
  villageTime = savedAt = save.villageTime;
  known(resources, save.resources);
  resources.capacity = HALL_ROOM + save.sites.filter(site => (site.built || site.moved) && site.kind === "cottage").length * COTTAGE_ROOM;
  // Villages saved before the rescued brought their own room get as much as they need.
  newcomers = save.newcomers ?? Math.max(0, save.resources.population - resources.capacity - (save.bases ?? []).filter(({ camp, progress }) => progress === 1 && settlements[camp].base === "hall").length * HALL_ROOM);
  resources.capacity += newcomers;
  if (NEW_FIGHTS) for (const { room } of GROWTH.slice(0, save.stage ?? 0)) resources.capacity += room;
  for (const { camp, progress } of save.bases ?? []) {
    addBase(settlements[camp], progress);
    if (progress === 1 && settlements[camp].base === "hall") resources.capacity += HALL_ROOM;
  }
  // Older villages also saved the circles around the town hall and lumber camps, which villagers no longer need.
  known(openingProgress, save.openingProgress);
  // Villages saved before the two small fights had animals to beat there instead.
  if (save.openingProgress && !("strayRats" in save.openingProgress) && (openingProgress.boar && openingProgress.twoWarriors || openingProgress.ratCamp)) openingProgress.strayRats = openingProgress.strayRaccoons = true;
  known(learned, save.learned);
  chosenCamp = settlements.find(camp => siteName(camp) === save.chosenCamp) ?? null;
  openingDismissed = save.openingDismissed;
  Object.assign(king, save.king);
  kingHeading = save.kingHeading;

  const wild = new Map(solidLandmarks.filter(wildResource).map(item => [spotName(item), item]));
  for (const spot of save.clearedLand) {
    const item = wild.get(spot);
    if (!item) continue;
    removeWildSource(item);
    wild.delete(spot);
  }
  for (const spot of save.orders) {
    const item = wild.get(spot);
    if (!item) continue;
    Object.assign(item, { queued: true, waitNoticed: true, progress: 0 });
    harvestOrders.push(item);
  }
  for (const spot of save.calledOff) if (wild.has(spot)) wild.get(spot).cancelled = true;

  if (save.firstFarmMoved) {
    const isFarm = item => item.kind === "garden", landmark = landmarks.find(isFarm), drawn = scenery.find(isFarm);
    solidIndex.remove(landmark); sceneryIndex.remove(drawn);
    dropFirstFarm(landmark, drawn);
  }
  for (const saved of save.sites) {
    const { name, kind, footprint, size, production } = buildings.find(building => building.kind === saved.kind);
    const { x, y, side, facing } = saved;
    const site = addConstructionSite({ kind, x, y, footprint: kind === "dock" ? dockFootprintFor(side, facing) : footprint, size, side, facing }, name, production);
    if (saved.moved) site.moved = true;
    if (saved.built) site.progress = 1;
    if (saved.broken) Object.assign(site, { broken: true, repairPaid: saved.repairPaid });
    if (saved.nextHarvestAt) site.nextHarvestAt = saved.nextHarvestAt;
  }

  const cargo = load => pick(load, ["resource", "amount"]);
  known(boat, pick(save.boat, BOAT_FIELDS));
  boat.dock = constructionSites.find(site => site.kind === "dock" && spotName(site) === save.boat.dock) ?? null;
  save.floats?.forEach((saved, number) => { if (floats[number]) placeFloat(Object.assign(floats[number], saved)); });
  floatsNoticed = save.floatsNoticed ?? false;
  for (const { spot, ...picked } of save.berries ?? []) Object.assign(berryBushes.find(bush => spotName(bush) === spot) ?? {}, picked);
  boat.rafts = save.boat.rafts.map(raft => ({ kind: "raft", ...raft }));
  workers.length = 0;
  animals.length = 1; // the King
  for (const saved of save.workers) {
    const fox = createWorker(saved.x, saved.y);
    Object.assign(fox, pick(saved, WORKER_FIELDS));
    fox.load = saved.load && cargo(saved.load);
    fox.workplace = completedFarms().find(farm => spotName(farm) === saved.farm) ?? null;
    // Before villagers found their own work the player had to give out every job, so those don't count as wishes.
    if (!save.selfStaffing) fox.auto = ["wood", "stone", "food"].includes(fox.assignment);
    fox.raft = boat.rafts[saved.raft] ?? null;
    if (isWarrior(fox)) Object.assign(fox, { attackAt: 0, combatPath: null });
    else delete fox.hp, delete fox.maxHp; // saved while in the militia
  }
  save.sites.forEach(({ training }, index) => {
    if (training.length) constructionSites[index].trainingQueue = training.map(({ fox, job, readyAt }) => ({ fox: workers[fox] ?? null, job, readyAt }));
  });
  // Villages saved while the army had a planned size order the warriors it was still short of.
  trainingOrders.push(...(save.trainingOrders ?? WARRIOR_JOBS.flatMap(job => Array(Math.max(0, (save.armyPlan?.[job] ?? 0) - countOf(job) - inLine(job))).fill(job))));
  // Warriors in line used to be paid for only as they began to train. Whoever the village can't pay for now leaves the line.
  if (!save.ordersPaid) {
    trainingOrders.length = Math.min(trainingOrders.length, ...Object.entries(TRAIN_COST).map(([name, amount]) => Math.floor(resources[name] / amount)));
    payForWarriors(trainingOrders.length);
  }
  // Older villages may have more villagers on the way at once, some without a time.
  recruitment.push(...save.recruitment.map(({ readyAt }) => ({ readyAt: readyAt ?? villageTime + ARRIVAL_SECONDS })));
  emptyPlaces.push(...(save.emptyPlaces ?? []));
  losses.knocked.push(...(save.knocked ?? []));
  healing.open = owing().length > 0;
  newcomerJob = save.newcomerJob ?? null;
  fallenExplained = save.fallenExplained ?? false;
  if (save.selfTraining) { selfTraining.on = save.selfTraining.on; Object.assign(selfTraining.mix, save.selfTraining.mix); }
  // Villages saved before there were first-time cards have been through these.
  for (const name of save.explained ?? ["arrival", "hurt", ...(save.veins?.some(vein => vein.found || vein.claimed) ? ["ore"] : [])]) explained.add(name);
  stoneGone = save.stoneGone ?? false;
  supplyPiles.push(...save.piles.map(pile => ({ x: pile.x, y: pile.y, reserved: 0, ...cargo(pile) })));
  for (const [job, parts] of Object.entries(save.upgrades)) {
    for (const [part, ladder] of Object.entries(parts)) if (upgrades[job]?.[part]) Object.assign(upgrades[job][part], ladder);
  }

  for (const camp of settlements) {
    const saved = save.settlements[siteName(camp)];
    if (saved) Object.assign(camp, { cleared: saved.cleared, foughtAt: saved.foughtAt ?? -Infinity, everHalved: saved.everHalved, tried: saved.tried, spotted: saved.spotted, searched: saved.searched });
    if (camp.cleared) lightRestFire(camp);
    for (const number of saved?.torn ?? []) tearDown(camp, number);
    // Villages saved before camps had to be found: one whose defenders have been seen counts as found.
    if (saved && saved.spotted === undefined) camp.spotted = enemySites.some(site => site.settlement === camp && save.enemies[siteName(site)]?.discovered);
  }
  repaintLand(settlements.filter(camp => camp.cleared), false);
  growCamps();
  // A village that won before there was a victory screen sees it now.
  victory.seen = save.victorySeen ?? false;
  if (stronghold.cleared) flyOwnColors();
  // Camps gave less iron before bronze gear needed it. A village that had cleared some by then gets the difference.
  if (!save.bronzeIron) [5, 5, 10, 50].forEach((iron, index) => { if (settlements[index].cleared) resources.iron += iron; });
  // A village saved before there was Renown gets it for what it had beaten by then.
  renown.points = save.renown ?? CAMP_RENOWN * campsCleared();
  renown.announced = save.renown === undefined ? 0 : renownRank();
  renown.explained = Boolean(save.renown);
  restoreEvents(save.events, wild);
  for (const site of enemySites) {
    if (site.kind === "bear" && !site.settlement && openingProgress.bear) {
      site.respawnAt = Infinity;
      continue;
    }
    const saved = save.enemies[siteName(site)];
    if (!saved) {
      if (site.settlement?.cleared || site.settlement?.claimed) site.respawnAt = Infinity; // a defender added since the camp was cleared
      continue;
    }
    site.respawnAt = saved.respawnAt ?? Infinity;
    const interval = ENEMY_KINDS[site.kind].respawn;
    if (!save.longerRespawns && !site.settlement && !saved.alive && saved.home && Array.isArray(interval)) {
      site.respawnAt = Math.max(site.respawnAt, villageTime + interval[0]);
    }
    if (saved.home) site.home = saved.home;
    if (saved.beaten) site.beaten = true;
    if (saved.fellAt !== undefined) site.fellAt = saved.fellAt;
    if (saved.discovered) combat.discovered.add(site);
    if (saved.alive && site.home) {
      site.enemy = addEnemy(site.kind, site.home, site);
      Object.assign(site.enemy, saved.alive);
      site.enemy.hp = Math.min(site.enemy.hp, site.enemy.maxHp); // its role may have changed since the save
    }
  }
  restoreLosses(save.lost);
  flight.readyAt = save.flyReadyAt ?? 0;
  if (save.flight) {
    // Older flights saved the perch as well as a town-hall center. Use the perch for the new range rule.
    const { perch, range = flyRange(), height = 1, landing = null } = save.flight;
    // The earlier Golden-feather draft capped range at 1,400 pixels.
    Object.assign(flight, { airborne: true, perch, range: range === 1400 ? null : range, height, landing });
  }
  setSquadOrder(OLD_PLUS || save.order !== "defend" ? save.order : "follow"); // a normal game no longer has Defend
  guardedFire = bases[save.guard]?.fire ?? settlements[save.guardedRest]?.rest?.fire ?? clearing;
  // Villages saved before the sieges skip the one whose camps fell long ago.
  Object.assign(raid, OLD_PLUS && save.raid?.fought === undefined ? { fought: mainCamps.filter(camp => camp.cleared).length > SIEGES[0].after ? 1 : 0 } : save.raid);
  Object.assign(warbands, save.warbands);
  town.stage = Math.min(save.stage ?? 1, GROWTH.length);
  if (learned.cavalry && !save.upgrades.cavalry) equipRiders(); // saved while riders shared the others' gear
  dressHall();
  for (const animal of save.prey ?? []) if (animal.kind in PREY) addPrey(animal.kind, animal);
  for (const perk of save.perks ?? []) if (perk in PERKS) perks.add(perk);
  explored.restore(save.explored);
  mapPin = save.mapPin ?? null;
  terrainVersion++;
  freeEnemies(); // some villages were saved with a building right beside a camp
  for (const fox of workers) if (fox.load) startDelivery(fox, fox.load.resource, fox.load.amount);
  updateResourceHud();
}

window.addEventListener("pagehide", saveVillage);
document.addEventListener("visibilitychange", () => { if (document.hidden) saveVillage(); });
let outOfDate = false; // another tab has saved since this page loaded
// Two tabs would keep undoing each other's villages, so the one played last does the saving.
window.addEventListener("storage", event => {
  if (event.key !== SAVE_KEY || !saving) return;
  if (!ruler) { outOfDate = true; return; }
  saving = false;
  showVillageAlert("Open in another tab", "Your village is being played in another tab, so this tab no longer saves it. Reload to pick it up here.");
});

// A returning player continues where they stopped, or starts over. Starting over needs different land, so the page loads again.
const welcomeBack = document.querySelector("#welcome-back");
function reloadFor(reason) {
  saving = false;
  try { sessionStorage.setItem(RELOAD_KEY, reason); } catch { return; }
  location.reload();
}
function continueVillage() {
  if (outOfDate) { reloadFor("continue"); return; }
  ruler = rulers[king.kind];
  kingPicker.close();
  refreshOpeningGuide();
  villageStatus.textContent = "Welcome back";
  needsDraw = true;
}
function welcomePlayer() {
  const returning = savedVillage && !freshStart;
  if (returning) {
    try { restoreVillage(savedVillage); } catch (error) {
      console.error(error);
      reloadFor("unreadable");
      return;
    }
    const warriors = workers.filter(isWarrior).length, { population } = resources;
    drawPortrait(welcomeBack.querySelector("canvas"), king.kind);
    document.querySelector("#welcome-summary").textContent = `The ${rulers[king.kind].name} is waiting with ${population} ` +
      `${population === 1 ? "villager" : "villagers"}${warriors ? `, including ${warriors} ${warriors === 1 ? "warrior" : "warriors"}` : ""}.`;
    kingPicker.setAttribute("aria-labelledby", "welcome-title");
  }
  welcomeBack.hidden = !returning;
  document.querySelector("#king-choice").hidden = Boolean(returning);
  if (freshStart && savedVillage) {
    const note = document.querySelector("#replace-note");
    note.hidden = false;
    note.firstElementChild.textContent = reloadReason === "unreadable"
      ? "Your saved village couldn't be opened. Choosing a King starts a new one in its place."
      : "Choosing a King replaces your saved village.";
    document.querySelector("#keep-village").hidden = reloadReason === "unreadable";
  }
  showWins();
  kingPicker.showModal();
  if (reloadReason === "continue" && returning) continueVillage();
}
document.querySelector("#continue-village").addEventListener("click", continueVillage);
document.querySelector("#new-village").addEventListener("click", () => reloadFor("new"));
document.querySelector("#keep-village").addEventListener("click", () => location.reload());

if (showsVillage) {
  resize();
  welcomePlayer();
  updateCamera();
  requestAnimationFrame(frame);
}
