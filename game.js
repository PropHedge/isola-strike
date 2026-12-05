import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeMii, resetPose, SKINS, HAIRS } from './js/mii.js';
import { leaderOf, sendRoles, goTo } from './js/lead.js';

/* ================= costanti (metri) ================= */
const LANE_W = 1.066, LH = LANE_W / 2, GW = 0.24;
const LANE_NEAR = 0.5, LANE_FAR = -19.4, LANE_LEN = LANE_NEAR - LANE_FAR;
const HEAD_Z = -18.29, PIN_SP = 0.3048, ROW_D = 0.2638;
const BALL_R = 0.109;
const LANE_STEP = 1.9;                  // distanza tra le piste
const MII_S = 1.2;                      // scala dei personaggi
const START_Z = 2.3, SLIDE_Z = 0.62;    // inizio rincorsa / linea di scivolata
const DIR_MAX = 0.06;                   // angolo massimo di direzione (rad)
// giocatore 1 rosso, 2 blu, 3 giallo, 4 verde (maglietta + palla)
const COLORS = ['#e53935', '#2f7bff', '#facc15', '#22c55e'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

/* ================= renderer ================= */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe9f2);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.5, 0.92));
composer.addPass(new OutputPass());

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const box = (w, h, d, m, x, y, z, shadow = false) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z);
  o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o;
};

/* ================= ambiente: sala bowling luminosa sul mare ================= */
const HALL_W = 8.9;                    // metà larghezza della sala
const hemi = new THREE.HemisphereLight(0xffffff, 0xd8c4a8, 1.25); scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff3e0, 1.6);
key.position.set(3, 9, 6); key.target.position.set(0, 0, -6);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -10, right: 10, top: 16, bottom: -16, near: 1, far: 40 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key, key.target);
const pinLight = new THREE.PointLight(0xfff6e8, 5, 7, 1.4); pinLight.position.set(0, 1.5, -17.2); scene.add(pinLight);

// pavimento: piastrelle scure tra le piste, parquet chiaro nella zona giocatori
const floorDark = new THREE.MeshStandardMaterial({ color: 0x23395d, roughness: .5 });
box(HALL_W * 2, .1, 22, floorDark, 0, -.13, -9.5);
const approachTex = canvasTex(1024, 512, (g, w, h) => {
  for (let i = 0; i < 64; i++) {
    g.fillStyle = `hsl(${32 + Math.random() * 5},${55 + Math.random() * 8}%,${70 + Math.random() * 7}%)`;
    g.fillRect(i * w / 64, 0, w / 64 + 1, h);
    g.fillStyle = 'rgba(120,70,30,.25)'; g.fillRect(i * w / 64, 0, 1, h);
  }
});
approachTex.wrapS = approachTex.wrapT = THREE.RepeatWrapping; approachTex.repeat.set(2, 1);
box(HALL_W * 2, .1, 4.2, new THREE.MeshPhysicalMaterial({ map: approachTex, roughness: .35, clearcoat: .7 }), 0, -.05, 2.6);
// moquette colorata dietro (zona sedute)
const carpetTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#1d3a8a'; g.fillRect(0, 0, w, h);
  const cols = ['#ffd36e', '#ff7aa8', '#6ee7ff', '#8b5cf6', '#22c55e'];
  for (let i = 0; i < 90; i++) {
    g.fillStyle = cols[i % cols.length]; g.globalAlpha = .8;
    const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 14;
    if (i % 3) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    else { g.save(); g.translate(x, y); g.rotate(Math.random() * 6); g.fillRect(-r, -3, r * 2, 6); g.restore(); }
  }
});
carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping; carpetTex.repeat.set(6, 2);
box(HALL_W * 2, .1, 8, new THREE.MeshStandardMaterial({ map: carpetTex, roughness: .95 }), 0, -.04, 8.7);

/* --- pista principale --- */
const zToV = z => (LANE_NEAR - z) / LANE_LEN;
const laneTex = canvasTex(512, 2048, (g, w, h) => {
  const n = 39, bw = w / n, Y = z => h * (1 - zToV(z));
  for (let i = 0; i < n; i++) {
    g.fillStyle = `hsl(${33 + Math.random() * 5},${58 + Math.random() * 10}%,${72 + Math.random() * 6}%)`;
    g.fillRect(i * bw, 0, bw + 1, h);
    for (let k = 0; k < 50; k++) {
      g.fillStyle = `rgba(140,80,30,${Math.random() * 0.06})`;
      g.fillRect(i * bw + Math.random() * bw, Math.random() * h, 1 + Math.random() * 1.5, 20 + Math.random() * 200);
    }
    g.fillStyle = 'rgba(110,60,20,.25)'; g.fillRect(i * bw, 0, 1, h);
  }
  g.fillStyle = 'rgba(255,250,235,.25)'; g.fillRect(0, 0, w, Y(-17.4));
  g.fillStyle = '#1f6fd6';
  [5, 10, 15, 20, 25, 30, 35].forEach(b => {
    const x = (b - .5) * bw, y = Y(-4.6 - (1 - Math.abs(b - 20) / 15) * 0.45);
    g.beginPath(); g.moveTo(x, y - 26); g.lineTo(x - bw * .65, y + 12); g.lineTo(x + bw * .65, y + 12); g.closePath(); g.fill();
  });
  [3, 5, 8, 11, 14, 26, 29, 32, 35, 37].forEach(b => { g.beginPath(); g.arc((b - .5) * bw, Y(-2.1), 3.5, 0, 7); g.fill(); });
  g.fillStyle = '#d61f2c'; g.fillRect(0, Y(0) - 5, w, 10);
  for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
    const x = w / 2 + ((i - r / 2) * PIN_SP / LANE_W) * w;
    g.beginPath(); g.arc(x, Y(HEAD_Z - r * ROW_D), 5, 0, 7); g.fillStyle = 'rgba(120,60,20,.45)'; g.fill();
  }
});
const laneMat = new THREE.MeshPhysicalMaterial({ map: laneTex, roughness: .22, clearcoat: 1, clearcoatRoughness: .04 });
const gutterMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: .6, roughness: .25 });
const capMat = new THREE.MeshPhysicalMaterial({ color: 0x2f7bff, roughness: .3, clearcoat: .8 });
function buildLane(x) {
  const l = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, LANE_LEN), laneMat);
  l.rotation.x = -Math.PI / 2; l.position.set(x, 0, (LANE_NEAR + LANE_FAR) / 2); l.receiveShadow = true; scene.add(l);
  for (const s of [-1, 1]) {
    const gut = new THREE.Mesh(new THREE.CylinderGeometry(GW / 2, GW / 2, LANE_LEN, 16, 1, true, Math.PI / 2, Math.PI), gutterMat);
    gut.rotation.x = Math.PI / 2; gut.rotation.y = Math.PI; gut.position.set(x + s * (LH + GW / 2), 0, l.position.z);
    gut.receiveShadow = true; scene.add(gut);
  }
}
for (let i = -4; i <= 4; i++) buildLane(i * LANE_STEP);
// divisori tra le piste (con il ritorno palla ogni due piste)
for (let i = -4; i < 4; i++) {
  const x = (i + .5) * LANE_STEP, wide = Math.abs(i % 2) === 1 && Math.abs(x) > 2;
  box(LANE_STEP - LANE_W - GW * 2, .1, LANE_LEN, capMat, x, -.03, (LANE_NEAR + LANE_FAR) / 2);
  if (wide) {
    const ret = box(.36, .5, .9, new THREE.MeshPhysicalMaterial({ color: 0xff7aa8, roughness: .3, clearcoat: 1 }), x, .25, 1.4, true);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(.24, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .45, roughness: .05 }));
    hood.position.set(x, .5, 1.4); hood.scale.z = 1.6; scene.add(hood);
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(.1, 20, 14), new THREE.MeshPhysicalMaterial({ color: ['#8b5cf6', '#ff9f1c', '#14b8a6'][(k + i + 8) % 3], roughness: .15, clearcoat: 1 }));
      b.position.set(x, .6, 1.12 + k * .22); b.castShadow = true; scene.add(b);
    }
    ret.castShadow = true;
  }
}

// birilli decorativi sulle altre piste (instanced)
const pinProfile = [[0, 0], [.026, 0], [.034, .012], [.047, .05], [.06, .115], [.059, .15], [.05, .2], [.032, .245], [.022, .275], [.024, .305], [.031, .335], [.03, .36], [.02, .376], [0, .381]]
  .map(([r, y]) => new THREE.Vector2(r, y));
const pinGeo = new THREE.LatheGeometry(pinProfile, 28).translate(0, -0.15, 0);
const pinMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .2, clearcoat: 1, clearcoatRoughness: .05 });
const stripeMat = new THREE.MeshPhysicalMaterial({ color: 0xd61f2c, roughness: .3, clearcoat: 1 });
const stripeGeo = new THREE.TorusGeometry(0.0255, 0.0055, 8, 28);
{
  const deco = new THREE.InstancedMesh(pinGeo, pinMat, 80); let n = 0;
  const m4 = new THREE.Matrix4();
  for (let l = -4; l <= 4; l++) if (l) for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++)
    deco.setMatrixAt(n++, m4.makeTranslation(l * LANE_STEP + (i - r / 2) * PIN_SP, .15, HEAD_Z - r * ROW_D));
  deco.castShadow = true; scene.add(deco);
}

// fondo pista: muro scuro + "maschera" colorata con nome e numero pista
box(HALL_W * 2, 4.5, .2, new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: .9 }), 0, 2, -21.4);
const maskTex = canvasTex(4096, 512, (g, w, h) => {
  const pw = w / 9;
  for (let i = 0; i < 9; i++) {
    const x0 = i * pw, gr = g.createLinearGradient(x0, 0, x0 + pw, h);
    gr.addColorStop(0, ['#0ea5e9', '#8b5cf6', '#f43f5e', '#f59e0b', '#10b981'][i % 5]);
    gr.addColorStop(1, ['#2563eb', '#ec4899', '#f97316', '#eab308', '#06b6d4'][i % 5]);
    g.fillStyle = gr; g.fillRect(x0, 0, pw, h);
    g.fillStyle = 'rgba(255,255,255,.18)';
    for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x0 + pw * (.15 + k * .25), h * .92, pw * .14, h * .2, 0, 0, Math.PI, true); g.fill(); }
    g.font = 'italic 900 92px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillText('ISOLA STRIKE', x0 + pw / 2 + 5, h * .4 + 6);
    g.fillStyle = '#fff'; g.fillText('ISOLA STRIKE', x0 + pw / 2, h * .4);
    g.beginPath(); g.arc(x0 + pw / 2, h * .76, 48, 0, 7); g.fillStyle = '#fff'; g.fill();
    g.fillStyle = '#14213d'; g.font = '900 64px Trebuchet MS, sans-serif'; g.fillText(String(i + 1), x0 + pw / 2, h * .77);
  }
});
const mask = box(HALL_W * 2, 1.0, .25, new THREE.MeshStandardMaterial({ color: 0x14213d }), 0, 1.45, -17.3);
const maskFace = new THREE.Mesh(new THREE.PlaneGeometry(LANE_STEP * 9, .95),
  new THREE.MeshStandardMaterial({ map: maskTex, emissive: 0xffffff, emissiveMap: maskTex, emissiveIntensity: .45, roughness: .5 }));
maskFace.position.set(0, 1.45, -17.17); scene.add(maskFace);
box(HALL_W * 2, 2.6, .2, new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: .9 }), 0, 3.2, -17.3);

// pareti laterali con grandi finestre sul mare
const wallMat = new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: .9 });
const viewTex = canvasTex(1024, 512, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h * .6); sky.addColorStop(0, '#5bb4f5'); sky.addColorStop(1, '#cdeeff');
  g.fillStyle = sky; g.fillRect(0, 0, w, h * .6);
  const sea = g.createLinearGradient(0, h * .6, 0, h * .85); sea.addColorStop(0, '#1aa6c9'); sea.addColorStop(1, '#5fe0d6');
  g.fillStyle = sea; g.fillRect(0, h * .6, w, h * .25);
  g.fillStyle = '#f3e3b5'; g.fillRect(0, h * .85, w, h * .15);
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 7; i++) { const x = Math.random() * w, y = 40 + Math.random() * 140; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + k * 28, y + Math.sin(k) * 10, 26, 0, 7); g.fill(); } }
  g.fillStyle = '#2f6e3a';
  for (const px of [120, 520, 860]) {
    g.fillStyle = '#7a5a3a'; g.fillRect(px - 6, h * .55, 12, h * .33);
    g.fillStyle = '#2f9e44';
    for (let k = 0; k < 7; k++) { g.save(); g.translate(px, h * .55); g.rotate(k / 7 * Math.PI * 2); g.beginPath(); g.ellipse(45, 0, 50, 12, 0, 0, 7); g.fill(); g.restore(); }
  }
});
const viewMat = new THREE.MeshBasicMaterial({ map: viewTex });
for (const s of [-1, 1]) {
  box(.2, 4.6, 32, wallMat, s * (HALL_W + .1), 2.2, -6);
  for (let z = 3; z > -16; z -= 4.6) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), viewMat);
    win.position.set(s * HALL_W, 2.45, z); win.rotation.y = -s * Math.PI / 2; scene.add(win);
    const frame = new THREE.MeshStandardMaterial({ color: 0x2f7bff, roughness: .4 });
    for (const [w, h, dy, dz] of [[3.8, .1, 1, 0], [3.8, .1, -1, 0], [.1, 2.1, 0, 1.85], [.1, 2.1, 0, -1.85], [.07, 2, 0, 0]])
      box(.08, h, w === .07 ? .07 : w, frame, s * (HALL_W - .02), 2.45 + dy, z + dz);
  }
}
// soffitto con file di luci
box(HALL_W * 2, .1, 32, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 0, 4.45, -6);
const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbea });
for (let z = 6; z > -17; z -= 2.6) for (let x = -6; x <= 6; x += 3) {
  const l = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .35), lampMat); l.rotation.x = Math.PI / 2; l.position.set(x, 4.38, z); scene.add(l);
}
// parete di fondo dietro al pubblico, con insegna
const backSign = canvasTex(1024, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#0ea5b7'); gr.addColorStop(.5, '#2f7bff'); gr.addColorStop(1, '#8b5cf6');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.font = 'italic 900 130px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#b4235a'; g.fillText('ISOLA STRIKE', w / 2 + 6, h / 2 + 8);
  g.fillStyle = '#fff7d6'; g.fillText('ISOLA STRIKE', w / 2, h / 2);
});
box(HALL_W * 2, 4.6, .2, wallMat, 0, 2.2, 12.6);
const bs = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshBasicMaterial({ map: backSign }));
bs.position.set(0, 3.1, 12.48); bs.rotation.y = Math.PI; scene.add(bs);

/* ================= fisica ================= */
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.allowSleep = true;
world.broadphase = new CANNON.SAPBroadphase(world);
world.solver.iterations = 14;
const mLane = new CANNON.Material('lane'), mBall = new CANNON.Material('ball'), mPin = new CANNON.Material('pin');
world.addContactMaterial(new CANNON.ContactMaterial(mBall, mLane, { friction: 0.02, restitution: 0.05 }));
world.addContactMaterial(new CANNON.ContactMaterial(mPin, mLane, { friction: 0.3, restitution: 0.25 }));
world.addContactMaterial(new CANNON.ContactMaterial(mPin, mPin, { friction: 0.2, restitution: 0.55 }));
world.addContactMaterial(new CANNON.ContactMaterial(mBall, mPin, { friction: 0.1, restitution: 0.65 }));

function staticBox(hx, hy, hz, x, y, z) {
  const b = new CANNON.Body({ mass: 0, material: mLane, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
  b.position.set(x, y, z); world.addBody(b); return b;
}
const laneMidZ = (LANE_NEAR + LANE_FAR) / 2, laneHZ = LANE_LEN / 2;
staticBox(LH, 0.1, laneHZ, 0, -0.1, laneMidZ);
staticBox(GW / 2, 0.1, laneHZ, -(LH + GW / 2), -0.17, laneMidZ);
staticBox(GW / 2, 0.1, laneHZ, (LH + GW / 2), -0.17, laneMidZ);
staticBox(0.06, 0.5, laneHZ + 2, -(LH + GW + 0.06), 0.3, laneMidZ - 1);
staticBox(0.06, 0.5, laneHZ + 2, (LH + GW + 0.06), 0.3, laneMidZ - 1);
staticBox(1.2, 0.1, 1.2, 0, -0.6, LANE_FAR - 1.2);
staticBox(1.2, 1, 0.1, 0, 0.3, -21.05);
staticBox(LH + GW, 0.1, 2.5, 0, -0.1, LANE_NEAR + 2.5);       // rincorsa (la palla può toccare terra prima della linea)

/* --- birilli --- */
const pins = [];
for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
  const mesh = new THREE.Group();
  const body3 = new THREE.Mesh(pinGeo, pinMat); body3.castShadow = body3.receiveShadow = true; mesh.add(body3);
  for (const y of [0.098, 0.128]) { const s = new THREE.Mesh(stripeGeo, stripeMat); s.rotation.x = Math.PI / 2; s.position.y = y; mesh.add(s); }
  scene.add(mesh);
  const body = new CANNON.Body({ mass: 1.55, material: mPin });
  body.addShape(new CANNON.Cylinder(0.06, 0.045, 0.14, 12), new CANNON.Vec3(0, -0.08, 0));
  body.addShape(new CANNON.Cylinder(0.028, 0.06, 0.24, 12), new CANNON.Vec3(0, 0.11, 0));
  Object.assign(body, { sleepSpeedLimit: 0.15, sleepTimeLimit: 0.4, linearDamping: 0.05, angularDamping: 0.12 });
  body.isPin = true;
  const pin = { mesh, body, home: { x: (i - r / 2) * PIN_SP, z: HEAD_Z - r * ROW_D }, inWorld: false, active: true };
  body.addEventListener('collide', e => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 0.8) clack(Math.min(1, v / 5));
  });
  pins.push(pin);
}
function placePin(p, on) {
  if (on) {
    if (!p.inWorld) { world.addBody(p.body); p.inWorld = true; }
    p.body.position.set(p.home.x, 0.15, p.home.z);
    p.body.quaternion.set(0, 0, 0, 1);
    p.body.velocity.setZero(); p.body.angularVelocity.setZero();
    p.body.sleep();
  } else if (p.inWorld) { world.removeBody(p.body); p.inWorld = false; }
  p.mesh.visible = on; p.active = on;
}
const UP = new CANNON.Vec3(0, 1, 0), tmpV = new CANNON.Vec3();
function isStanding(p) {
  if (!p.active) return false;
  p.body.quaternion.vmult(UP, tmpV);
  const q = p.body.position;
  return tmpV.y > 0.8 && q.y > 0.1 && q.z > LANE_FAR - 0.05 && Math.abs(q.x) < LH + 0.02;
}
function rackAll() { pins.forEach(p => placePin(p, true)); S.standingBefore = 10; }
function clearDeck() { pins.forEach(p => placePin(p, isStanding(p))); S.standingBefore = pins.filter(p => p.active).length; }

/* --- palla --- */
function ballMaterial(color) {
  const tex = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      g.strokeStyle = `rgba(255,255,255,${.1 + Math.random() * .15})`;
      g.lineWidth = 4 + Math.random() * 14; g.beginPath();
      let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
      for (let k = 0; k < 4; k++) g.quadraticCurveTo(x += (Math.random() - .5) * 200, y += (Math.random() - .5) * 120, x += (Math.random() - .5) * 160, y += (Math.random() - .5) * 100);
      g.stroke();
    }
  });
  return new THREE.MeshPhysicalMaterial({ map: tex, roughness: .12, clearcoat: 1, clearcoatRoughness: .03 });
}
const ballMats = COLORS.map(ballMaterial);
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 48, 32), ballMats[0]);
ballMesh.castShadow = true;
const holeMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
[[-.02, .1], [.02, .1], [0, .05]].forEach(([dx, dz]) => {
  const dir = new THREE.Vector3(dx * 4, 1, dz).normalize();
  const h = new THREE.Mesh(new THREE.CircleGeometry(0.011, 16), holeMat);
  h.position.copy(dir.clone().multiplyScalar(BALL_R + 0.0005)); h.lookAt(dir.clone().multiplyScalar(1)); ballMesh.add(h);
});
scene.add(ballMesh);

const ballBody = new CANNON.Body({ mass: 7, material: mBall, shape: new CANNON.Sphere(BALL_R) });
ballBody.allowSleep = false; ballBody.linearDamping = 0.015; ballBody.angularDamping = 0.02;
let ballInWorld = false, crashed = false;
ballBody.addEventListener('collide', e => {
  if (e.body.isPin && !crashed) {
    crashed = true;
    const v = ballBody.velocity.length();
    crash(clamp(v / 9, .4, 1));
    // rallentatore quando la palla entra bene nella tasca
    if (S.standingBefore === 10 && v > 5 && Math.abs(ballBody.position.x) < .2) S.slowT = 1.1;
  }
});

// effetto: la rotazione curva la palla dopo la zona oliata
world.addEventListener('preStep', () => {
  if (!ballInWorld || S.mode !== 'rolling') return;
  const p = ballBody.position, v = ballBody.velocity;
  if (Math.abs(p.x) > LH) { v.x *= 0.92; return; }
  if (p.z < -6 && p.z > HEAD_Z + 0.3 && p.y < BALL_R + 0.03) {
    const k = clamp((-p.z - 6) / 8, 0, 1);
    v.x += S.spin * 1.7 * k * world.dt;
  }
});

// linea guida di mira sulla pista (come una freccia tratteggiata)
const guideTex = canvasTex(64, 512, (g, w, h) => {
  g.fillStyle = '#fff'; for (let y = 0; y < h; y += 128) g.fillRect(0, y, w, 80);
});
guideTex.wrapT = THREE.RepeatWrapping; guideTex.repeat.set(1, 6);
const guide = new THREE.Mesh(new THREE.PlaneGeometry(.08, 18.3), new THREE.MeshBasicMaterial({ map: guideTex, color: 0xffe14d, transparent: true, opacity: .7, depthWrite: false, toneMapped: false }));
guide.geometry.translate(0, 9.15, 0); guide.rotation.order = 'YXZ'; guide.rotation.x = -Math.PI / 2;
scene.add(guide);

/* ================= pubblico ================= */
const crowd = [];
{
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const shirts = ['#f97316', '#a855f7', '#ec4899', '#14b8a6', '#64748b', '#f8fafc', '#0ea5e9', '#84cc16'];
  const hairCols = ['#1f1a17', '#4a2f1c', '#8a5a2b', '#e8c36a', '#b5452a', '#b9b9b9'];
  const benchMat = new THREE.MeshStandardMaterial({ color: 0xff9f1c, roughness: .6 });
  for (const s of [-1, 1]) {
    box(4.6, .3, .7, benchMat, s * 4.6, .15, 5.2, true);
    box(4.6, .6, .7, benchMat, s * 4.6, .3, 6.1, true);
    for (let k = 0; k < 9; k++) {
      const row = k % 2, x = s * (2.6 + Math.floor(k / 2) * .95 + row * .45) , z = row ? 6.1 : 5.2, y = row ? .6 : .3;
      const m = makeMii({ corpo: rnd(['M', 'F']), hair: rnd(HAIRS), hairColor: rnd(hairCols), skin: rnd(Object.keys(SKINS)), baffi: Math.random() < .25 },
        rnd(shirts), { shadows: false, faceRes: .5 });
      m.root.scale.setScalar(MII_S); m.root.position.set(x, y, z);
      m.root.rotation.y = Math.atan2(-x * .7, -8 - z);
      m.phase = Math.random() * 6; scene.add(m.root); crowd.push(m);
    }
  }
}
function updateCrowd(now) {
  const cheer = S.crowdT > 0 ? S.crowdKind : '';
  for (const m of crowd) {
    resetPose(m);
    const t = now / 1000 + m.phase;
    m.hips.position.y += Math.sin(t * 2) * .006;
    m.head.rotation.y = Math.sin(t * .4) * .3;
    if (cheer === 'happy') {
      m.root.position.y = (m.root.position.z > 5.5 ? .6 : .3) + Math.abs(Math.sin(t * 9)) * .12;
      m.arms[0].piv.rotation.z = -2.6 - Math.sin(t * 12) * .3; m.arms[1].piv.rotation.z = 2.6 + Math.sin(t * 12) * .3;
      m.setExpr('happy');
    } else {
      m.root.position.y = m.root.position.z > 5.5 ? .6 : .3;
      if (cheer === 'sad') { m.head.rotation.x = .35; m.setExpr('sad'); }
      else { m.setExpr('normal'); m.arms[0].piv.rotation.z = -.12; m.arms[1].piv.rotation.z = .12; }
    }
  }
}

/* ================= coriandoli ================= */
const CONF_N = 400;
const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.035, 0.018),
  new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONF_N);
confetti.frustumCulled = false; confetti.visible = false; scene.add(confetti);
const confData = Array.from({ length: CONF_N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3() }));
const confPalette = ['#ffd36e', '#ff7aa8', '#6ee7ff', '#22c55e', '#ffffff', '#8b5cf6'].map(c => new THREE.Color(c));
let confT = -1;
function burstConfetti(strong, at) {
  confData.forEach((c, i) => {
    c.p.set(at.x + (Math.random() - .5) * .8, at.y + Math.random() * .3, at.z + (Math.random() - .5) * .6);
    const sp = (strong ? 3.5 : 2.4) * (.5 + Math.random());
    c.v.set((Math.random() - .5) * sp, 2 + Math.random() * sp, (Math.random() - .5) * sp);
    c.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    c.w.set((Math.random() - .5) * 20, (Math.random() - .5) * 20, (Math.random() - .5) * 20);
    confetti.setColorAt(i, confPalette[i % confPalette.length]);
  });
  confetti.instanceColor.needsUpdate = true;
  confetti.visible = true; confT = 0;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
function updateConfetti(dt) {
  if (confT < 0) return;
  confT += dt;
  confData.forEach((c, i) => {
    c.v.y -= 4 * dt; c.v.multiplyScalar(1 - 1.5 * dt);
    c.p.addScaledVector(c.v, dt);
    if (c.p.y < 0.005) { c.p.y = 0.005; c.v.set(0, 0, 0); c.w.set(0, 0, 0); }
    c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
    _q.setFromEuler(c.r); _s.setScalar(confT > 3 ? Math.max(0, 1 - (confT - 3)) : 1);
    confetti.setMatrixAt(i, _m.compose(c.p, _q, _s));
  });
  confetti.instanceMatrix.needsUpdate = true;
  if (confT > 4) { confT = -1; confetti.visible = false; }
}

/* ================= audio ================= */
let AC = null, noise = null, rumbleGain = null;
function initAudio() {
  if (!AC) {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    noise = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = AC.createBufferSource(); src.buffer = noise; src.loop = true;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    rumbleGain = AC.createGain(); rumbleGain.gain.value = 0;
    src.connect(lp).connect(rumbleGain).connect(AC.destination); src.start();
  }
  if (AC.state === 'suspended') AC.resume();
}
function burst(freq, q, vol, dur, attack = 0.005) {
  if (!AC) return;
  const t = AC.currentTime, src = AC.createBufferSource(); src.buffer = noise; src.loop = true;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(AC.destination); src.start(t, Math.random()); src.stop(t + dur + .05);
}
function crash(i) { burst(1500, .6, .7 * i, .9); burst(3200, 1.5, .4 * i, .5); }
let lastClack = 0;
function clack(i) { const n = performance.now(); if (n - lastClack < 25) return; lastClack = n; burst(2200 + Math.random() * 1500, 4, .25 * i, .12); }
function cheerSound(big) { burst(900, .5, big ? .35 : .22, big ? 2.6 : 1.6, .25); burst(2400, .8, big ? .15 : .1, big ? 2.2 : 1.3, .3); }
function awwSound() {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(190, t + 1.1);
  f.type = 'lowpass'; f.frequency.value = 900;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.08, t + .15); g.gain.exponentialRampToValueAtTime(.0001, t + 1.2);
  o.connect(f).connect(g).connect(AC.destination); o.start(t); o.stop(t + 1.3);
}
function thud() { burst(120, .8, .5, .25); }
function jingle(notes) {
  if (!AC) return;
  notes.forEach((f, i) => {
    const t = AC.currentTime + i * 0.11, o = AC.createOscillator(), g = AC.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .45);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + .5);
  });
}

/* ================= stato di gioco ================= */
const S = {
  mode: 'lobby', players: [], waiting: [], cur: 0, frame: 0, aimX: 0, dir: 0, spin: 0, kbSpin: 0,
  rollT: 0, settleT: 0, standingBefore: 10, meter: -1, introT: 0, apT: 0, relT: 0, charZ: START_Z,
  armLive: 0, armLiveT: -1e9, arm: 0, slowT: 0, crowdT: 0, crowdKind: '', reactKind: '', reactT: 0, pinCam: false
};
const $ = id => document.getElementById(id);
const emptyFrames = () => Array.from({ length: 10 }, () => []);
const curP = () => S.players[S.cur];

function send(p, o) { try { if (p.conn && p.conn.open) p.conn.send(o); } catch (e) { } }
function broadcast(o) { S.players.concat(S.waiting).forEach(p => send(p, o)); }

function setAvatar(p, a) {
  if (p.mii) scene.remove(p.mii.root);
  p.mii = makeMii(a, p.color);
  p.mii.root.scale.setScalar(MII_S);
  scene.add(p.mii.root);
}
function removeChar(p) { if (p.mii) scene.remove(p.mii.root); p.mii = null; }

function addPlayer(name, conn, avatar, pref) {
  const all = S.players.concat(S.waiting);
  if (all.length >= 4) { if (conn) conn.send({ t: 'full' }); return null; }
  const used = all.map(p => p.color);
  const color = COLORS.includes(pref) && !used.includes(pref) ? pref : COLORS.find(c => !used.includes(c));
  const p = { name: (name || 'Giocatore').slice(0, 12), color, conn, frames: emptyFrames() };
  setAvatar(p, avatar);
  (S.mode === 'lobby' ? S.players : S.waiting).push(p);
  send(p, { t: 'welcome', color, name: p.name, game: 'bowling' });
  send(p, S.mode === 'lobby' ? { t: 'lobby' } : { t: 'wait' });
  renderLobby();
  return p;
}

function startGame() {
  if (S.mode !== 'lobby') return;
  if (!S.players.length) addPlayer('Giocatore', null);
  initAudio();
  S.players.forEach(p => p.frames = emptyFrames());
  S.cur = 0; S.frame = 0;
  rackAll();
  $('lobby').style.display = 'none'; $('score').style.display = 'block';
  startTurn();
}

// inizio turno: breve inquadratura sul viso del giocatore, poi mira
function startTurn() {
  S.mode = 'intro'; S.introT = 0; S.aimX = 0; S.dir = 0; S.kbSpin = 0; S.meter = -1;
  S.charZ = START_Z; S.arm = -.5; S.pinCam = false; S.slowT = 0;
  const p = curP();
  ballMesh.material = ballMats[COLORS.indexOf(p.color)];
  ballMesh.quaternion.identity();
  if (ballInWorld) { world.removeBody(ballBody); ballInWorld = false; }
  S.players.forEach((q, i) => send(q, { t: 'turn', yours: i === S.cur, name: p.name, frame: S.frame + 1 }));
  banner(p.name, `Frame ${S.frame + 1}${S.standingBefore < 10 ? ' · 2° tiro' : ''}`, p.color);
  $('hint').style.display = 'none';
  renderScore();
  cutCamera();
}
function beginAim() {
  S.mode = 'aim';
  $('hint').innerHTML = `Tocca a <b style="color:${curP().color}">${curP().name}</b> — sposta e orienta, poi <b>tieni premuto</b>, fai lo swing e <b>rilascia</b>`
    + `<br><small>Tastiera: ← → posizione · Z / X direzione · A / D effetto · tieni Spazio e rilascia</small>`;
  $('hint').style.display = 'block';
}

// tieni premuto = il personaggio inizia la rincorsa e il braccio va indietro
function startApproach() {
  if (S.mode !== 'aim') return false;
  initAudio();
  S.mode = 'approach'; S.apT = 0; S.queued = null;
  $('hint').style.display = 'none';
  return true;
}
function cancelApproach() {
  if (S.mode !== 'approach') return;
  S.mode = 'aim'; S.charZ = START_Z; S.meter = -1; $('meter').style.display = 'none'; $('hint').style.display = 'block';
}
// rilascio: il braccio va avanti e la palla parte
function throwBall(power, spin, angle) {
  const pend = { power: clamp(+power || 0, 0, 1), spin: clamp(+spin || 0, -1, 1), angle: clamp(+angle || 0, -0.05, 0.05) };
  if (S.mode === 'aim') { startApproach(); S.queued = pend; return; }   // swipe senza pressione: rincorsa automatica
  if (S.mode !== 'approach') return;
  S.pending = pend; S.mode = 'release'; S.relT = 0; S.relFrom = S.arm;
  $('meter').style.display = 'none';
}
function launch() {
  const { power, spin, angle } = S.pending;
  S.mode = 'rolling'; S.spin = spin; S.rollT = 0; crashed = false;
  const v = 4.8 + power * 5.7, a = S.dir + angle;
  ballBody.position.set(clamp(ballMesh.position.x, -LH + BALL_R, LH - BALL_R), clamp(ballMesh.position.y, BALL_R + .003, .3), Math.min(ballMesh.position.z, SLIDE_Z));
  ballBody.quaternion.copy(ballMesh.quaternion);
  ballBody.velocity.set(Math.sin(a) * v, 0, -Math.cos(a) * v);
  ballBody.angularVelocity.set(-v / BALL_R, spin * 6, 0);
  world.addBody(ballBody); ballInWorld = true;
  setTimeout(thud, 120);
}

/* ================= animazione personaggi ================= */
const _hp = new THREE.Vector3();
function updateAvatars(dt, now) {
  const inLobby = S.mode === 'lobby' || S.mode === 'over';
  S.waiting.forEach(p => p.mii && (p.mii.root.visible = false));
  S.players.forEach((p, i) => {
    const m = p.mii; if (!m) return;
    resetPose(m);
    const t = now / 1000;
    m.hips.position.y += Math.sin(t * 2.2 + i) * .005;
    if (inLobby) {
      m.root.visible = true;
      m.root.position.set((i - (S.players.length - 1) / 2) * .9, 0, 2.1);
      m.root.rotation.set(0, 0, 0);
      if (S.mode === 'over' && i === S.winner) {
        m.root.position.y = Math.abs(Math.sin(t * 5)) * .25;
        m.arms[0].piv.rotation.z = -2.7; m.arms[1].piv.rotation.z = 2.7; m.setExpr('happy');
      } else {
        m.arms[1].piv.rotation.z = 2.5 + Math.sin(t * 6 + i * 2) * .35;
        m.arms[0].piv.rotation.z = -.15; m.head.rotation.z = Math.sin(t * 1.5 + i) * .08;
        m.setExpr('normal');
      }
      return;
    }
    m.root.visible = i === S.cur && S.mode !== 'aim';
    if (!m.root.visible) return;
    const R = m.arms[0], L = m.arms[1], legR = m.legs[0], legL = m.legs[1];

    if (S.mode === 'react') return poseReact(m, t);
    m.setExpr('normal');
    m.root.rotation.set(0, Math.PI - S.dir, 0);
    m.root.position.set(S.aimX - .23 * MII_S + Math.sin(S.dir) * (START_Z - S.charZ), 0, S.charZ);

    let arm = -.5, slide = 0;
    if (S.mode === 'intro' || S.mode === 'aim') {
      arm = -.5 + Math.sin(t * 2) * .03;
      L.piv.rotation.x = -.5; L.piv.rotation.z = .25;               // tiene la palla con due mani
    } else if (S.mode === 'approach') {
      const live = now - S.armLiveT < 250;
      const target = live ? S.armLive : Math.min(1.4, -.5 + S.apT * 2.2);
      S.arm += (target - S.arm) * (1 - Math.exp(-dt * 18));
      arm = S.arm;
      slide = clamp((START_Z - S.charZ - 1.1) / .55, 0, 1);
    } else {
      // release + follow-through (il braccio sale davanti)
      const rt = S.relT;
      arm = rt < .1 ? lerp(S.relFrom, -.25, rt / .1) : lerp(-.25, -2.1, ease(Math.min(1, (rt - .1) / .45)));
      slide = 1;
    }
    // passi della rincorsa
    const walking = S.mode === 'approach' && S.charZ > SLIDE_Z + .02;
    const ph = (START_Z - S.charZ) * 7.5;
    const step = walking ? Math.sin(ph) * .55 : 0;
    legR.rotation.x = lerp(step, .85, slide);
    legL.rotation.x = lerp(-step, -.95, slide);
    m.hips.position.y -= .07 * slide + (walking ? Math.abs(Math.cos(ph)) * .02 : 0);
    m.hips.rotation.x = .12 + .32 * slide;
    m.head.rotation.x = -.25 * slide;
    if (S.mode !== 'intro' && S.mode !== 'aim') { L.piv.rotation.z = .3 + 1.0 * slide; L.piv.rotation.x = -step * .6; }
    R.piv.rotation.x = arm;
    // la palla segue la mano destra finché non viene lanciata
    if (!ballInWorld) {
      m.root.updateMatrixWorld(true);
      R.hand.getWorldPosition(_hp);
      ballMesh.position.set(_hp.x, Math.max(BALL_R, _hp.y - .06), _hp.z);
      ballMesh.visible = true;
    }
  });
}
// reazione dopo il tiro: il personaggio si gira verso la telecamera
function poseReact(m, t) {
  const k = S.reactKind;
  m.root.rotation.set(0, 0, 0);
  m.root.position.set(S.aimX - .23 * MII_S, 0, S.charZ);
  const [R, L] = m.arms;
  if (k === 'strike' || k === 'spare') {
    m.setExpr('happy');
    m.root.position.y = Math.abs(Math.sin(t * (k === 'strike' ? 7 : 5))) * (k === 'strike' ? .3 : .15);
    R.piv.rotation.z = -2.7 - Math.sin(t * 14) * .2; L.piv.rotation.z = 2.7 + Math.sin(t * 14) * .2;
    m.legs[0].rotation.x = .25; m.legs[1].rotation.x = -.25;
  } else if (k === 'good') {
    m.setExpr('happy');
    R.piv.rotation.x = -1.4 - Math.abs(Math.sin(t * 8)) * .7;          // pugno alzato
    m.hips.rotation.z = Math.sin(t * 8) * .05;
  } else if (k === 'bad') {
    m.setExpr('sad');
    m.head.rotation.x = .45; m.hips.rotation.x = .2;
    R.piv.rotation.z = -.05; L.piv.rotation.z = .05; m.hips.position.y -= .03;
  } else {
    m.setExpr('normal');
    m.head.rotation.z = Math.sin(t * 3) * .12;
    R.piv.rotation.z = -.4; R.piv.rotation.x = -.3;                    // grattata di testa
  }
}

function evaluate() {
  S.mode = 'react'; S.reactT = 0;
  const standing = pins.filter(isStanding).length;
  const knocked = S.standingBefore - standing;
  const p = curP(), fr = p.frames[S.frame];
  const wasFull = S.standingBefore === 10;
  fr.push(knocked);

  let frameDone = false, resetAll = false;
  if (S.frame < 9) frameDone = fr[0] === 10 || fr.length === 2;
  else if (fr.length === 1) resetAll = fr[0] === 10;
  else if (fr.length === 2) {
    if (fr[0] === 10) resetAll = fr[1] === 10;
    else if (fr[0] + fr[1] === 10) resetAll = true;
    else frameDone = true;
  } else frameDone = true;

  let text, sub = '';
  if (knocked === 10 && wasFull) { text = 'STRIKE!'; S.reactKind = 'strike'; jingle([523, 659, 784, 1047]); cheerSound(true); }
  else if (standing === 0) { text = 'SPARE!'; S.reactKind = 'spare'; jingle([523, 784, 1047]); cheerSound(false); }
  else if (knocked === 0) { text = Math.abs(ballBody.position.x) > LH ? 'Canaletta…' : 'Nessun birillo'; S.reactKind = 'bad'; awwSound(); }
  else { text = `${knocked}`; sub = knocked === 1 ? 'birillo' : 'birilli'; S.reactKind = knocked >= 7 ? 'good' : 'meh'; }
  S.crowdKind = S.reactKind === 'strike' || S.reactKind === 'spare' ? 'happy' : S.reactKind === 'bad' ? 'sad' : '';
  S.crowdT = 2.6;
  const mPos = curP().mii.root.position;
  if (S.reactKind === 'strike' || S.reactKind === 'spare') burstConfetti(S.reactKind === 'strike', { x: mPos.x, y: 1.6, z: mPos.z });
  banner(text, sub);
  send(p, { t: 'result', text: sub ? `${text} ${sub}` : text, big: text.endsWith('!') });
  renderScore();
  cutCamera();

  S.after = () => {
    if (frameDone) {
      S.cur++;
      if (S.cur >= S.players.length) { S.cur = 0; S.frame++; }
      if (S.frame > 9) return gameOver();
      rackAll();
    } else if (resetAll) rackAll();
    else clearDeck();
    startTurn();
  };
}

function gameOver() {
  S.mode = 'over';
  const res = S.players.map(p => ({ p, t: total(p) })).sort((a, b) => b.t - a.t);
  S.winner = S.players.indexOf(res[0].p);
  banner(`${res[0].p.name} vince!`, `${res[0].t} punti`, res[0].p.color);
  broadcast({ t: 'result', text: `Fine! Vince ${res[0].p.name} con ${res[0].t}`, big: true });
  jingle([523, 659, 784, 1047, 784, 1047]); cheerSound(true); S.crowdKind = 'happy'; S.crowdT = 5;
  $('hint').style.display = 'none';
  setTimeout(() => {
    S.mode = 'lobby'; S.players = S.players.concat(S.waiting); S.waiting = [];
    $('lobby').style.display = ''; $('hint').style.display = 'none';
    renderLobby(); broadcast({ t: 'lobby' });
  }, 7000);
}

/* ================= punteggio ================= */
function cumScores(frames) {
  const flat = [], start = [];
  frames.forEach((f, i) => { start[i] = flat.length; flat.push(...f); });
  const out = []; let tot = 0, ok = true;
  for (let i = 0; i < 10; i++) {
    const f = frames[i], s = start[i]; let v = null;
    if (ok && f.length) {
      if (i < 9) {
        if (f[0] === 10) { if (flat.length >= s + 3) v = 10 + flat[s + 1] + flat[s + 2]; }
        else if (f.length === 2) v = f[0] + f[1] === 10 ? (flat.length >= s + 3 ? 10 + flat[s + 2] : null) : f[0] + f[1];
      } else {
        const need = (f[0] === 10 || (f.length > 1 && f[0] + f[1] === 10)) ? 3 : 2;
        if (f.length === need) v = f.reduce((a, b) => a + b, 0);
      }
    }
    if (v === null) ok = false; else tot += v;
    out.push(v === null ? null : tot);
  }
  return out;
}
const total = p => { const c = cumScores(p.frames).filter(v => v !== null); return c.length ? c[c.length - 1] : 0; };
const sym = v => v === 0 ? '-' : String(v);
function marks(f, i) {
  if (i < 9) {
    if (f[0] === 10) return ['', 'X'];
    return [f.length ? sym(f[0]) : '', f.length > 1 ? (f[0] + f[1] === 10 ? '/' : sym(f[1])) : ''];
  }
  const out = ['', '', '']; let up = 10;
  f.forEach((v, j) => { out[j] = v === up ? (up === 10 ? 'X' : '/') : sym(v); up -= v; if (up === 0) up = 10; });
  return out;
}
function renderScore() {
  let h = '<table>';
  S.players.forEach((p, pi) => {
    const cum = cumScores(p.frames);
    h += `<tr class="${pi === S.cur && S.mode !== 'over' ? 'cur' : ''}"><td class="n" style="color:${p.color}">${p.name}</td>`;
    for (let i = 0; i < 10; i++) {
      const m = marks(p.frames[i], i);
      h += `<td class="f ${i === 9 ? 'f10' : ''} ${pi === S.cur && i === S.frame ? 'now' : ''}"><div class="r">${m.map(x => `<span>${x}</span>`).join('')}</div><div class="t">${cum[i] ?? ''}</div></td>`;
    }
    h += `<td class="tot">${total(p)}</td></tr>`;
  });
  $('score').innerHTML = h + '</table>';
}
function banner(text, sub, color) {
  const b = $('banner');
  b.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  b.style.color = color || '';
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

/* ================= lobby / rete ================= */
function renderLobby() {
  $('plist').innerHTML = S.players.concat(S.waiting).map(p => `<div class="pl" style="background:${p.color}">${p.name}</div>`).join('')
    || '<div style="opacity:.6">Nessun giocatore ancora</div>';
  sendRoles(S.players.concat(S.waiting), send);
}
let peer = null, room = '', wantRoom = (new URLSearchParams(location.search).get('room') || '').replace(/\D/g, ''), roomTries = 0;
function openRoom() {
  if (!window.Peer) { $('net').textContent = 'Rete non disponibile: gioca con la tastiera.'; return; }
  // stessa stanza quando si cambia gioco: i telefoni si ricollegano da soli
  room = /^\d{4}$/.test(wantRoom) && roomTries < 6 ? wantRoom : String(Math.floor(1000 + Math.random() * 9000));
  peer = new Peer('isolastrike-' + room);
  peer.on('open', () => {
    $('code').textContent = room;
    document.querySelectorAll('a.g[data-href]').forEach(a => a.href = a.dataset.href + '?room=' + room);
    const url = new URL('controller.html?room=' + room + '&v=' + Date.now().toString(36), location.href).href;
    if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').src = q.createDataURL(6, 2); }
    $('net').textContent = location.protocol === 'https:' ? 'Stanza pronta' :
      'Attenzione: per gli iPhone la pagina deve essere su HTTPS (vedi README)';
  });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); roomTries++; setTimeout(openRoom, room === wantRoom ? 1500 : 0); }
    else $('net').textContent = 'Errore rete: ' + e.type;
  });
  peer.on('connection', conn => {
    let me = null;
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello' && !me) me = addPlayer(String(m.name || ''), conn, m.avatar, m.color);
      else if (m.t === 'pick' && me && me === leaderOf(S.players.concat(S.waiting))) goTo(m.game, room, me);
      else if (m.t === 'avatar' && me) setAvatar(me, m.avatar);
      else if (m.t === 'start') startGame();
      else if (me && me === curP()) {
        if (m.t === 'aim' && S.mode === 'aim') {
          S.aimX = clamp(+m.x || 0, -1, 1) * (LH - BALL_R - 0.02);
          if ('a' in m) S.dir = clamp(+m.a || 0, -1, 1) * DIR_MAX;
        }
        else if (m.t === 'hold') startApproach();
        else if (m.t === 'arm') { S.armLive = clamp(+m.a || 0, -2.2, 1.8); S.armLiveT = performance.now(); }
        else if (m.t === 'cancel') cancelApproach();
        else if (m.t === 'throw') throwBall(m.power, m.spin, m.angle);
      }
    });
    conn.on('close', () => {
      if (!me) return;
      me.conn = null;
      if (S.mode === 'lobby') { S.players = S.players.filter(p => p !== me); removeChar(me); renderLobby(); }
      if (S.waiting.includes(me)) { S.waiting = S.waiting.filter(p => p !== me); removeChar(me); }
    });
  });
}
openRoom(); renderLobby();

/* ================= tastiera (test / telecomando TV) ================= */
const keys = {};
addEventListener('keydown', e => {
  initAudio();
  if (keys[e.code]) return; keys[e.code] = true;
  if (S.mode === 'lobby' && (e.code === 'Enter' || e.code === 'NumpadEnter')) { startGame(); keys.Enter = keys.NumpadEnter = 'start'; return; }
  if (S.mode === 'intro' && (e.code === 'Space' || e.code === 'Enter')) { beginAim(); keys[e.code] = 'skip'; return; }
  if (S.mode === 'aim') {
    if (e.code === 'KeyA' || e.code === 'KeyQ') S.kbSpin = clamp(S.kbSpin - .25, -1, 1);
    if (e.code === 'KeyD' || e.code === 'KeyE') S.kbSpin = clamp(S.kbSpin + .25, -1, 1);
    if ((e.code === 'Space' || e.code === 'Enter') && keys[e.code] !== 'start' && startApproach()) { S.meter = 0; $('meter').style.display = 'block'; }
  }
});
addEventListener('keyup', e => {
  const was = keys[e.code]; keys[e.code] = false;
  if ((e.code === 'Space' || e.code === 'Enter') && S.mode === 'approach' && S.meter >= 0 && was === true) throwBall(meterValue(), S.kbSpin, 0);
});
const meterValue = () => (1 - Math.cos(S.meter * 3.2)) / 2;

/* ================= telecamera ================= */
const camPos = new THREE.Vector3(0, 1.3, 6), camLook = new THREE.Vector3(0, .9, -6);
const tp = new THREE.Vector3(), tl = new THREE.Vector3();
let fov = 40;
function cameraTarget(t) {
  const px = S.aimX - .23 * MII_S;
  switch (S.mode) {
    case 'lobby': case 'over':
      tp.set(Math.sin(t * .2) * .5, 1.25 + Math.sin(t * .13) * .06, 5.8); tl.set(Math.sin(t * .2) * .1, .95, -4); return 40;
    case 'intro':  // primo piano sul viso, con il pubblico dietro
      tp.set(px + .5, 1.3, START_Z - 2.6); tl.set(px, 1.0, START_Z); return 36;
    case 'react':
      tp.set(px + .3, 1.2, S.charZ + 2.7); tl.set(px, .9, S.charZ); return 38;
    case 'aim':   // prima persona: occhi del giocatore, sguardo lungo la linea di tiro
      tp.set(S.aimX, 1.32, S.charZ + .1); tl.set(S.aimX + Math.sin(S.dir) * 18.4, .05, -18.3); return 44;
    case 'approach': case 'release':
      tp.set(S.aimX + .75, 1.75, S.charZ + 2.5); tl.set(S.aimX + Math.sin(S.dir) * 18, .1, -16); return 42;
  }
  // palla in corsa: dietro alla palla, poi inquadratura fissa sui birilli
  if (S.pinCam) { tp.set(.85, .42, -14.9); tl.set(0, .22, -18.5); return 30; }
  if (ballBody.position.z > -2) { tp.set(S.aimX + .75, 1.75, S.charZ + 2.5); tl.set(S.aimX * .3, .1, -16); return 42; }
  tp.set(clamp(ballBody.position.x, -.5, .5) * .6, .62, ballBody.position.z + 2.3); tl.set(ballBody.position.x * .3, .12, ballBody.position.z - 8); return 40;
}
function cutCamera() { const t = performance.now() / 1000; fov = cameraTarget(t); camPos.copy(tp); camLook.copy(tl); }
function updateCamera(dt) {
  const t = performance.now() / 1000;
  const f = cameraTarget(t);
  const k = 1 - Math.exp(-dt * (S.mode === 'rolling' ? 6 : 3.2));
  camPos.lerp(tp, k); camLook.lerp(tl, k); fov += (f - fov) * k;
  camera.position.copy(camPos); camera.lookAt(camLook);
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

/* ================= loop ================= */
let last = performance.now();
function loop(now) {
  const rdt = Math.min(0.05, (now - last) / 1000); last = now;
  if (S.slowT > 0) S.slowT -= rdt;
  const dt = rdt * (S.slowT > 0 ? .28 : 1);          // tempo di gioco (rallentatore)

  if (S.mode === 'intro') { S.introT += rdt; if (S.introT > 1.5) beginAim(); }
  if (S.mode === 'aim') {
    if (keys.ArrowLeft) S.aimX -= rdt * .5;
    if (keys.ArrowRight) S.aimX += rdt * .5;
    if (keys.KeyZ) S.dir -= rdt * .05;
    if (keys.KeyX) S.dir += rdt * .05;
    S.aimX = clamp(S.aimX, -(LH - BALL_R - .02), LH - BALL_R - .02);
    S.dir = clamp(S.dir, -DIR_MAX, DIR_MAX);
  }
  if (S.mode === 'approach') {
    S.apT += rdt;
    S.charZ = Math.max(SLIDE_Z, S.charZ - rdt * 1.6);
    if (S.meter >= 0) { S.meter += rdt; $('meter').firstElementChild.style.height = (meterValue() * 232) + 'px'; }
    if (S.queued && S.apT > .75) { const q = S.queued; S.queued = null; throwBall(q.power, q.spin, q.angle); }
  }
  if (S.mode === 'release' || S.mode === 'rolling') S.relT += rdt;
  if (S.mode === 'release') { S.charZ = Math.max(SLIDE_Z, S.charZ - rdt * 1.2); if (S.relT >= .1) { updateAvatars(rdt, now); launch(); } }
  if (S.mode === 'rolling') {
    S.rollT += dt;
    if (!S.pinCam && ballBody.position.z < -12.5) { S.pinCam = true; cutCamera(); }
    if (ballBody.position.z < HEAD_Z + 0.6 || S.rollT > 10 || (S.rollT > 1.5 && ballBody.velocity.length() < .15)) { S.mode = 'settle'; S.settleT = 0; }
  } else if (S.mode === 'settle') {
    S.settleT += dt;
    if (S.settleT > 2.4) evaluate();
  } else if (S.mode === 'react') {
    S.reactT += rdt;
    if (S.reactT > 2.6 && S.after) { const f = S.after; S.after = null; f(); }
  }
  S.crowdT -= rdt;

  world.step(1 / 120, dt, 8);

  if (ballInWorld) { ballMesh.position.copy(ballBody.position); ballMesh.quaternion.copy(ballBody.quaternion); }
  for (const p of pins) if (p.active) { p.mesh.position.copy(p.body.position); p.mesh.quaternion.copy(p.body.quaternion); }
  if (rumbleGain) {
    const onLane = ballInWorld && ballBody.position.z > HEAD_Z && ballBody.position.y < BALL_R + .05;
    rumbleGain.gain.value += ((onLane ? Math.min(1, ballBody.velocity.length() / 9) * .35 : 0) - rumbleGain.gain.value) * .2;
  }
  if (S.mode === 'lobby' || S.mode === 'over') ballMesh.visible = false;
  else if (S.mode === 'react') ballMesh.visible = false;

  updateAvatars(rdt, now);
  updateCrowd(now);
  // linea guida
  guide.visible = S.mode === 'aim';
  if (guide.visible) { guide.position.set(S.aimX, .006, -.3); guide.rotation.y = -S.dir; guide.material.opacity = .8 + Math.sin(now / 200) * .2; }
  updateConfetti(dt);

  updateCamera(rdt);
  composer.render();
  requestAnimationFrame(loop);
}
rackAll();
requestAnimationFrame(loop);
