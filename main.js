import * as THREE from "three";
import { initVoice, connectToPlayers, onSignal, onPlayerLeft, toggleMute } from "./voice.js";
import { getTouchVector, initTouch } from "./touch.js";

// ---------- Scene ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1420); // night sky
scene.fog = new THREE.Fog(0x0b1420, 15, 60);   // foggy

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 200);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Night lighting + fire glow
scene.add(new THREE.AmbientLight(0x334466, 0.6));
const moon = new THREE.DirectionalLight(0x8899cc, 0.4);
moon.position.set(-10, 20, 10);
moon.castShadow = true;
scene.add(moon);

// ---------- World ----------
// Backyard ground
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(30, 48),
  new THREE.MeshStandardMaterial({ color: 0x1e3a22, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// House (back wall + roof)
const house = new THREE.Group();
const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 0.5), new THREE.MeshStandardMaterial({ color: 0x6b4f3a }));
wall.position.set(0, 2.5, -20);
wall.castShadow = true;
house.add(wall);
const roof = new THREE.Mesh(new THREE.ConeGeometry(9, 3, 4), new THREE.MeshStandardMaterial({ color: 0x4a2f22 }));
roof.rotation.y = Math.PI / 4;
roof.position.set(0, 6.5, -20);
house.add(roof);
scene.add(house);

// Tree
const tree = new THREE.Group();
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 4, 8), new THREE.MeshStandardMaterial({ color: 0x5a3a22 }));
trunk.position.y = 2;
trunk.castShadow = true;
tree.add(trunk);
const leaves = new THREE.Mesh(new THREE.SphereGeometry(2.5, 12, 10), new THREE.MeshStandardMaterial({ color: 0x17401f }));
leaves.position.y = 5;
leaves.castShadow = true;
tree.add(leaves);
tree.position.set(-10, 0, -10);
scene.add(tree);

// Pond
const pond = new THREE.Mesh(
  new THREE.CircleGeometry(3.5, 32),
  new THREE.MeshStandardMaterial({ color: 0x1a3d5c, roughness: 0.1, metalness: 0.4 })
);
pond.rotation.x = -Math.PI / 2;
pond.position.set(10, 0.02, -8);
scene.add(pond);

// BBQ grill
const grill = new THREE.Group();
const grillTop = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.15, 1.5), new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.7, roughness: 0.4 }));
grillTop.position.y = 1;
grill.add(grillTop);
for (const [x, z] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), new THREE.MeshStandardMaterial({ color: 0x222222 }));
  leg.position.set(x, 0.5, z);
  grill.add(leg);
}
grill.position.set(0, 0, 0);
scene.add(grill);

// Bonfire
const fireMat = new THREE.MeshStandardMaterial({ color: 0xff6a00, emissive: 0xff4400, emissiveIntensity: 1.5 });
const fire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 6), fireMat);
fire.position.set(-5, 0.7, 5);
scene.add(fire);
const fireLight = new THREE.PointLight(0xff7733, 2.5, 14);
fireLight.position.set(-5, 1.5, 5);
scene.add(fireLight);

// Fire flicker
setInterval(() => {
  fireLight.intensity = 2 + Math.random() * 1.2;
}, 80);

// ---------- Players ----------
const players = new Map(); // id -> { mesh, targetX, targetZ, targetRot }

function createPlayerMesh(color, name) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.4, 1, 4, 8),
    new THREE.MeshStandardMaterial({ color })
  );
  body.position.y = 1;
  body.castShadow = true;
  group.add(body);
  group.userData.name = name;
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
  await initVoice(socket); // mic permission; join korbe even if mic denied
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
  // Newcomer offers voice connection to everyone already here
  connectToPlayers(list.map((p) => p.id).filter((pid) => pid !== selfId));
});

socket.on("playerJoined", addPlayer); // existing players wait for the newcomer's offer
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
initTouch(toggleMute); // phone-e joystick + mute button (desktop-e kichu dekhabe na)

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
    const speed = SPEED * Math.min(1, len); // joystick half-push = half speed
    myX += (dx / len) * speed;
    myZ += (dz / len) * speed;
    myRot = Math.atan2(dx, dz);
    myX = Math.max(-25, Math.min(25, myX));
    myZ = Math.max(-25, Math.min(25, myZ));
    socket.emit("move", { x: myX, z: myZ, rot: myRot });
  }
  // Local player renders right away (no wait for server round trip)
  const me = players.get(selfId);
  if (me) {
    me.mesh.position.set(myX, 0, myZ);
    me.mesh.rotation.y = myRot;
  }
}

// ---------- Loop ----------
function animate() {
  requestAnimationFrame(animate);

  updateLocal();

  // Smooth other players toward server positions
  for (const [id, p] of players) {
    if (id === selfId) continue;
    p.mesh.position.x += (p.targetX - p.mesh.position.x) * 0.2;
    p.mesh.position.z += (p.targetZ - p.mesh.position.z) * 0.2;
    p.mesh.rotation.y = p.targetRot;
  }

  // Camera follows local player from behind-above
  const me = players.get(selfId);
  if (me) {
    const cx = me.mesh.position.x;
    const cz = me.mesh.position.z + 8;
    camera.position.set(cx, 6, cz);
    camera.lookAt(me.mesh.position.x, 1, me.mesh.position.z);
  } else {
    camera.position.set(0, 8, 14);
    camera.lookAt(0, 0, 0);
  }

  renderer.render(scene, camera);
}
animate();
