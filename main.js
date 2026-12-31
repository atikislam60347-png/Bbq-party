import * as THREE from "three";
import { initVoice, connectToPlayers, onSignal, onPlayerLeft, toggleMute } from "./voice.js";
import { getTouchVector, initTouch } from "./touch.js";

// ---------- Renderer & camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d2a40);
scene.fog = new THREE.Fog(0x3a4a60, 22, 75);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 200);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- Procedural textures ----------
function makeCanvasTexture(size, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const grassTex = makeCanvasTexture(256, (g, s) => {
  g.fillStyle = "#2c4a24";
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(90,140,60,0.35)" : "rgba(15,30,12,0.35)";
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 2 + Math.random() * 4);
  }
}, 14, 14);

const plasterTex = makeCanvasTexture(256, (g, s) => {
  g.fillStyle = "#d9cbb0";
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(80,60,30,0.1)";
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}, 3, 2);

const woodTex = makeCanvasTexture(256, (g, s) => {
  g.fillStyle = "#7a5230";
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * s;
    g.strokeStyle = Math.random() < 0.5 ? "rgba(40,20,8,0.35)" : "rgba(170,120,70,0.25)";
    g.lineWidth = 0.5 + Math.random() * 2.5;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + Math.random() * 24 - 12, s * 0.33, x + Math.random() * 24 - 12, s * 0.66, x + Math.random() * 8 - 4, s);
    g.stroke();
  }
}, 1, 1);

const mat = (color, roughness = 0.8, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0x7d93c4, 0x1b2616, 0.8));

const moon = new THREE.DirectionalLight(0xc8dcff, 1.6);
moon.position.set(-20, 30, 15);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 100 });
moon.shadow.camera.updateProjectionMatrix();
scene.add(moon);

// ---------- World ----------
const ground = new THREE.Mesh(new THREE.CircleGeometry(45, 64), mat(0xffffff, 0.95, 0, { map: grassTex }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// House
const house = new THREE.Group();
const body = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 8), mat(0xffffff, 0.9, 0, { map: plasterTex }));
body.position.set(0, 3, -24);
body.castShadow = body.receiveShadow = true;
house.add(body);

const roof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 4, 4), mat(0x3a2a22, 0.9));
roof.rotation.y = Math.PI / 4;
roof.position.set(0, 8, -24);
roof.castShadow = true;
house.add(roof);

const glowMat = new THREE.MeshStandardMaterial({ color: 0xffb35c, emissive: 0xffa040, emissiveIntensity: 1.6 });
for (const x of [-4, 4]) {
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), glowMat);
  win.position.set(x, 3.2, -19.98);
  house.add(win);
}

const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3, 0.12), mat(0x4a2e1a, 0.7, 0, { map: woodTex }));
door.position.set(0, 1.5, -19.94);
house.add(door);

const houseLight = new THREE.PointLight(0xffb36b, 3, 12);
houseLight.position.set(0, 2.5, -18);
house.add(houseLight);
scene.add(house);

// Trees
function makeTree(x, z) {
  const t = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 5, 10), mat(0x6b4a2b, 0.95, 0, { map: woodTex }));
  trunk.position.y = 2.5;
  trunk.castShadow = true;
  t.add(trunk);
  const leafMat = mat(0x1d3d1f, 0.9);
  for (let i = 0; i < 14; i++) {
    const r = 1.1 + Math.random() * 0.9;
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMat);
    leaf.position.set((Math.random() - 0.5) * 3, 4.8 + Math.random() * 2.2, (Math.random() - 0.5) * 3);
    leaf.castShadow = true;
    t.add(leaf);
  }
  t.position.set(x, 0, z);
  scene.add(t);
}
makeTree(-10, -10);
makeTree(-16, -4);

// Pond
const pond = new THREE.Mesh(
  new THREE.CircleGeometry(4, 48),
  new THREE.MeshPhysicalMaterial({ color: 0x0f3142, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 })
);
pond.rotation.x = -Math.PI / 2;
pond.position.set(10, 0.03, -8);
scene.add(pond);

for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3 + Math.random() * 0.2, 0), mat(0x5a5a5a, 1));
  rock.position.set(10 + Math.cos(a) * 4.1, 0.15, -8 + Math.sin(a) * 4.1);
  rock.castShadow = true;
  scene.add(rock);
}
for (let i = 0; i < 4; i++) {
  const pad = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), mat(0x3d7a3a, 0.7));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(10 + (Math.random() - 0.5) * 4, 0.05, -8 + (Math.random() - 0.5) * 4);
  scene.add(pad);
}

// BBQ grill
const grill = new THREE.Group();
const bowl = new THREE.Mesh(
  new THREE.SphereGeometry(0.95, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  mat(0x1a1a1a, 0.45, 0.7, { side: THREE.DoubleSide })
);
bowl.position.y = 1.0;
bowl.castShadow = true;
grill.add(bowl);

const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.04, 32), mat(0x3a3a3a, 0.5, 0.8));
grate.position.y = 1.02;
grill.add(grate);

for (let i = 0; i < 3; i++) {
  const a = (i / 3) * Math.PI * 2;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 8), mat(0x222222, 0.5, 0.6));
  leg.position.set(Math.cos(a) * 0.6, 0.5, Math.sin(a) * 0.6);
  leg.castShadow = true;
  grill.add(leg);
}

for (let i = 0; i < 16; i++) {
  const coal = new THREE.Mesh(new THREE.SphereGeometry(0.07 + Math.random() * 0.04, 8, 6), mat(0x111111, 1));
  const r = Math.random() * 0.6;
  const a = Math.random() * Math.PI * 2;
  coal.position.set(Math.cos(a) * r, 0.3, Math.sin(a) * r);
  grill.add(coal);
}

for (const [x, z, rot] of [[-0.3, 0.1, 0.3], [0.25, -0.2, -0.5], [0.0, 0.3, 1.1]]) {
  const chicken = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), mat(0xb36a2c, 0.5));
  chicken.scale.set(1.4, 0.75, 1);
  chicken.position.set(x, 1.2, z);
  chicken.rotation.y = rot;
  chicken.castShadow = true;
  grill.add(chicken);
}

grill.position.set(0, 0, 0);
scene.add(grill);

// Table
const table = new THREE.Group();
const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 1.1), mat(0xffffff, 0.8, 0, { map: woodTex }));
top.position.y = 0.95;
top.castShadow = top.receiveShadow = true;
table.add(top);
for (const [lx, lz] of [[-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4]]) {
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.12), mat(0x4a2e1a, 0.8));
  leg.position.set(lx, 0.47, lz);
  leg.castShadow = true;
  table.add(leg);
}
const board = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.45), mat(0xb07a4a, 0.7, 0, { map: woodTex }));
board.position.set(0.6, 1.02, 0.1);
table.add(board);
const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.03, 24), mat(0xf2f2f2, 0.4));
plate.position.set(-0.4, 1.02, 0);
table.add(plate);
const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.015, 0.32), mat(0xc8ccd2, 0.25, 0.9));
blade.position.set(0.85, 1.07, 0.1);
table.add(blade);
const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.12), mat(0x222222, 0.6));
handle.position.set(0.85, 1.07, -0.12);
table.add(handle);
const rawChicken = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat(0xe8b9a0, 0.6));
rawChicken.scale.set(1.5, 0.6, 1.1);
rawChicken.position.set(0.5, 1.1, 0.25);
rawChicken.castShadow = true;
table.add(rawChicken);
table.position.set(4, 0, 3);
scene.add(table);

// Wood pile
const pile = new THREE.Group();
for (let row = 0; row < 3; row++) {
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.6, 12), mat(0x6b4524, 0.95, 0, { map: woodTex }));
    log.rotation.z = Math.PI / 2;
    log.rotation.y = 0.2 * i;
    log.position.set(0, 0.14 + row * 0.26, i * 0.3 - 0.45 + (row % 2) * 0.15);
    log.castShadow = true;
    pile.add(log);
  }
}
pile.position.set(-9, 0, 4);
scene.add(pile);

// Bonfire
const FIRE_X = -5, FIRE_Z = 5;
const fireGroup = new THREE.Group();
fireGroup.position.set(FIRE_X, 0, FIRE_Z);
for (let i = 0; i < 10; i++) {
  const a = (i / 10) * Math.PI * 2;
  const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + Math.random() * 0.1, 0), mat(0x59524b, 1));
  stone.position.set(Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.95);
  stone.castShadow = true;
  fireGroup.add(stone);
}
for (let i = 0; i < 4; i++) {
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.4, 8), mat(0x4a2e18, 0.95, 0, { map: woodTex }));
  log.rotation.z = Math.PI / 2;
  log.rotation.y = (i * Math.PI) / 4;
  log.position.y = 0.18;
  log.castShadow = true;
  fireGroup.add(log);
}
const flameOuter = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 });
const flameInner = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });
const flames = [];
for (let i = 0; i < 6; i++) {
  const f = new THREE.Mesh(
    new THREE.ConeGeometry(0.2 + Math.random() * 0.1, 1.1 + Math.random() * 0.6, 8),
    i % 2 ? flameInner : flameOuter
  );
  f.position.set((Math.random() - 0.5) * 0.6, 0.75, (Math.random() - 0.5) * 0.6);
  fireGroup.add(f);
  flames.push(f);
}
scene.add(fireGroup);

const fireLight = new THREE.PointLight(0xff8a3d, 8, 20, 1.6);
fireLight.position.set(FIRE_X, 1.6, FIRE_Z);
scene.add(fireLight);

// Fog particles
const FOG_COUNT = 500;
const fogPos = new Float32Array(FOG_COUNT * 3);
for (let i = 0; i < FOG_COUNT * 3; i += 3) {
  fogPos[i] = (Math.random() - 0.5) * 70;
  fogPos[i + 1] = Math.random() * 5;
  fogPos[i + 2] = (Math.random() - 0.5) * 70;
}
const fogGeo = new THREE.BufferGeometry();
fogGeo.setAttribute("position", new THREE.BufferAttribute(fogPos, 3));
const fogPoints = new THREE.Points(
  fogGeo,
  new THREE.PointsMaterial({ color: 0xc8d4e6, size: 0.35, transparent: true, opacity: 0.25, depthWrite: false })
);
scene.add(fogPoints);

// ---------- Players ----------
const players = new Map();

function makeNameSprite(text) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = "#ffffff";
  g.font = "bold 30px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(1.6, 0.4, 1);
  s.position.y = 2.1;
  return s;
}

function createPlayerMesh(color, name) {
  const group = new THREE.Group();
  const skin = mat(0xe0ac69, 0.6);
  const cloth = mat(color, 0.7);
  const pants = mat(0x2a2a3a, 0.8);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), skin);
  head.position.y = 1.65;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.28), cloth);
  torso.position.y = 1.1;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.2), pants);
  legL.position.set(-0.13, 0.35, 0);
  const legR = legL.clone();
  legR.position.x = 0.13;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14), cloth);
  armL.position.set(-0.36, 1.1, 0);
  const armR = armL.clone();
  armR.position.x = 0.36;

  [head, torso, legL, legR, armL, armR].forEach((m) => {
    m.castShadow = true;
    group.add(m);
  });
  group.add(makeNameSprite(name));
  return group;
}

function addPlayer(p) {
  if (players.has(p.id)) return;
  const mesh = createPlayerMesh(p.color, p.name);
  mesh.position.set(p.x, 0, p.z);
  scene.add(mesh);
  players.set(p.id, { mesh, targetX: p.x, targetZ: p.z, targetRot: p.rot });
  updateCount();
}

function removePlayer(id) {
  const p = players.get(id);
  if (!p) return;
  scene.remove(p.mesh);
  players.delete(id);
  updateCount();
}

function updateCount() {
  document.getElementById("count").textContent = players.size;
}

// ---------- Networking ----------
const socket = io();
let selfId = null;
let joined = false;

document.getElementById("start").onclick = async () => {
  const name = document.getElementById("name").value.trim() || "Player";
  await initVoice(socket);
  socket.emit("join", name);
};

socket.on("full", () => {
  document.getElementById("err").textContent = "Room full (8/8). Porer bar try koro.";
});

socket.on("init", ({ selfId: id, players: list }) => {
  selfId = id;
  joined = true;
  document.getElementById("join").style.display = "none";
  list.forEach(addPlayer);
  connectToPlayers(list.map((p) => p.id).filter((pid) => pid !== selfId));
});

socket.on("playerJoined", addPlayer);
socket.on("playerLeft", (id) => {
  removePlayer(id);
  onPlayerLeft(id);
});
socket.on("signal", ({ from, data }) => onSignal(from, data));

socket.on("state", (list) => {
  for (const s of list) {
    const p = players.get(s.id);
    if (!p) continue;
    p.targetX = s.x;
    p.targetZ = s.z;
    p.targetRot = s.rot;
  }
});

// ---------- Input ----------
const keys = {};
addEventListener("keydown", (e) => (keys[e.code] = true));
addEventListener("keyup", (e) => (keys[e.code] = false));
addEventListener("keydown", (e) => {
  if (e.code === "KeyM" && !e.repeat) toggleMute();
});
initTouch(toggleMute);

let myX = 0, myZ = 4, myRot = 0;
const SPEED = 0.12;

function updateLocal() {
  if (!joined) return;
  let dx = 0, dz = 0;
  if (keys.KeyW) dz -= 1;
  if (keys.KeyS) dz += 1;
  if (keys.KeyA) dx -= 1;
  if (keys.KeyD) dx += 1;
  const t = getTouchVector();
  dx += t.x;
  dz += t.z;
  if (dx || dz) {
    const len = Math.hypot(dx, dz);
    const speed = SPEED * Math.min(1, len);
    myX += (dx / len) * speed;
    myZ += (dz / len) * speed;
    myRot = Math.atan2(dx, dz);
    myX = Math.max(-25, Math.min(25, myX));
    myZ = Math.max(-25, Math.min(25, myZ));
    socket.emit("move", { x: myX, z: myZ, rot: myRot });
  }
  const me = players.get(selfId);
  if (me) {
    me.mesh.position.set(myX, 0, myZ);
    me.mesh.rotation.y = myRot;
  }
}

// ---------- Loop ----------
function animate() {
  requestAnimationFrame(animate);
  const t = performance.now() / 1000;

  updateLocal();

  fireLight.intensity = 7 + Math.sin(t * 9) * 1.2 + Math.random() * 0.8;
  flames.forEach((f, i) => {
    f.scale.y = 0.9 + Math.sin(t * 12 + i) * 0.15 + Math.random() * 0.05;
  });

  fogPoints.rotation.y = t * 0.004;

  for (const [id, p] of players) {
    if (id === selfId) continue;
    p.mesh.position.x += (p.targetX - p.mesh.position.x) * 0.2;
    p.mesh.position.z += (p.targetZ - p.mesh.position.z) * 0.2;
    p.mesh.rotation.y = p.targetRot;
  }

  const me = players.get(selfId);
  if (me) {
    camera.position.set(me.mesh.position.x, 6, me.mesh.position.z + 8);
    camera.lookAt(me.mesh.position.x, 1, me.mesh.position.z);
  } else {
    camera.position.set(0, 8, 14);
    camera.lookAt(0, 0, 0);
  }

  renderer.render(scene, camera);
}
animate();
