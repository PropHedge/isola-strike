// Ping pong: the phone is the racket. The player moves automatically to the ball;
// you only swing: the timing decides the direction, swing speed the power,
// and wrist rotation the spin. Alone? You play against the computer.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeMii, resetPose, SKINS, HAIRS } from './mii.js?v=1796509815';
import { leaderOf, sendRoles, goTo } from './lead.js?v=1796509815';

/* ================= costanti (metri, tavolo regolamentare) ================= */
const TL = 1.37, TW = .7625, TH = .76, NET_H = .1525, NET_W = .915;
const R = .02;                        // raggio pallina (fisica)
const HIT_D = .42;                    // distanza del piano di colpo oltre il bordo del tavolo
const MII_S = .98;
const WIN_PTS = 11;
const COLORS = ['#e53935', '#2f7bff', '#facc15', '#22c55e'];
const CPU_COLOR = '#64748b';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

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
const camera = new THREE.PerspectiveCamera(40, 1, .05, 200);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .2, .5, .92));
composer.addPass(new OutputPass());
function resize() {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const box = (w, h, d, m, x, y, z, shadow = false) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z);
  o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o;
};

/* ================= arena all'aperto sul mare (prato rotondo + tribune) ================= */
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0xbfe6ff, 30, 80);
scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x5c8a3a, 1.25));
const key = new THREE.DirectionalLight(0xfff1d6, 2.1);
key.position.set(3, 9, 2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -6, near: 1, far: 22 });
key.shadow.bias = -.0004; key.shadow.normalBias = .02;
scene.add(key);
// prato a strisce
const grassTex = canvasTex(1024, 1024, (g, w, h) => {
  for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#6cc24a' : '#5db43f'; g.fillRect(0, i * h / 16, w, h / 16 + 1); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,60,0'},.06)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 5); }
});
const grass = new THREE.Mesh(new THREE.CircleGeometry(7.2, 64), new THREE.MeshStandardMaterial({ map: grassTex, roughness: .95 }));
grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; scene.add(grass);
// pista azzurra attorno al prato, con muretto
const track = new THREE.Mesh(new THREE.RingGeometry(7.2, 8.2, 64), new THREE.MeshStandardMaterial({ color: 0x3fb6e6, roughness: .7 }));
track.rotation.x = -Math.PI / 2; track.position.y = .003; track.receiveShadow = true; scene.add(track);
const rimTex = canvasTex(2048, 64, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.font = 'italic 900 44px Trebuchet MS, sans-serif'; g.textBaseline = 'middle';
  for (let x = 20; x < w; x += 420) { g.fillStyle = '#ff6b3d'; g.fillText('ISOLA STRIKE', x, h / 2 + 2); }
});
rimTex.wrapS = THREE.RepeatWrapping; rimTex.repeat.set(3, 1);
const rim = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, .5, 96, 1, true), new THREE.MeshStandardMaterial({ map: rimTex, side: THREE.BackSide }));
rim.position.y = .25; scene.add(rim);
// tribune a gradoni (anelli concentrici)
const stepMats = [0xf1e3c6, 0xd9c39a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .9, side: THREE.DoubleSide }));
for (let i = 0; i < 5; i++) {
  const r0 = 8.2 + i * .8, h = .5 + i * .5;
  const top = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + .8, 96), stepMats[i % 2]); top.rotation.x = -Math.PI / 2; top.position.y = h; scene.add(top);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(r0, r0, .5, 96, 1, true), stepMats[(i + 1) % 2]); face.material.side = THREE.BackSide; face.position.y = h - .25; scene.add(face);
}
// mare e orizzonte
const sea = new THREE.Mesh(new THREE.CircleGeometry(120, 64), new THREE.MeshStandardMaterial({ color: 0x1aa6c9, roughness: .25, metalness: .1 }));
sea.rotation.x = -Math.PI / 2; sea.position.y = -.3; scene.add(sea);
const skyTex = canvasTex(2048, 512, (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#4fa9f0'); s.addColorStop(.75, '#bfe6ff'); s.addColorStop(1, '#e8f7ff');
  g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 16; i++) { const x = Math.random() * w, y = 60 + Math.random() * 220; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + k * 34, y + Math.sin(k) * 12, 30, 0, 7); g.fill(); } }
  g.fillStyle = '#5c9c55';
  for (const [x, r] of [[300, 120], [1200, 180], [1700, 90]]) { g.beginPath(); g.ellipse(x, h, r * 2, r * .7, 0, Math.PI, 0); g.fill(); }
});
const sky = new THREE.Mesh(new THREE.CylinderGeometry(90, 90, 40, 64, 1, true), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
sky.position.y = 18; scene.add(sky);
// palme sulle tribune
const trunkM = new THREE.MeshStandardMaterial({ color: 0x8a6239, roughness: .9 }), leafM = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: .7, side: THREE.DoubleSide });
for (let i = 0; i < 10; i++) {
  const a = i / 10 * Math.PI * 2 + .3, r = 13.2, p = new THREE.Group(); p.position.set(Math.cos(a) * r, 2.5, Math.sin(a) * r);
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(.12, .2, 3.6, 8), trunkM); tr.position.y = 1.8; tr.rotation.z = .12; p.add(tr);
  for (let k = 0; k < 7; k++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(1.8, .45), leafM); l.position.set(Math.cos(k) * .8, 3.5, Math.sin(k) * .8); l.rotation.set(-Math.PI / 2 + .4, -k, 0); p.add(l); }
  scene.add(p);
}

/* --- tavolo --- */
const topTex = canvasTex(512, 1024, (g, w, h) => {
  g.fillStyle = '#d9483b'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#fff'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
  g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
});
const topMat = new THREE.MeshPhysicalMaterial({ map: topTex, roughness: .55, clearcoat: .12 });
const edge = new THREE.MeshStandardMaterial({ color: 0x8f2a22, roughness: .5 });
const tableTop = new THREE.Mesh(new THREE.BoxGeometry(TW * 2, .03, TL * 2), [edge, edge, topMat, edge, edge, edge]);
tableTop.position.y = TH - .015; tableTop.castShadow = tableTop.receiveShadow = true; scene.add(tableTop);
const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: .6, roughness: .4 });
for (const x of [-.65, .65]) for (const z of [-1.1, 1.1]) box(.05, TH - .03, .05, legMat, x, (TH - .03) / 2, z, true);
box(1.2, .04, .04, legMat, 0, .2, 1.1); box(1.2, .04, .04, legMat, 0, .2, -1.1);
// rete
const netTex = canvasTex(256, 64, (g, w, h) => {
  g.strokeStyle = 'rgba(30,30,30,.85)'; g.lineWidth = 1.5;
  for (let x = 0; x < w; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, 8);
});
netTex.wrapS = THREE.RepeatWrapping; netTex.repeat.x = 6;
const net = new THREE.Mesh(new THREE.PlaneGeometry(NET_W * 2, NET_H), new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, alphaTest: .1 }));
net.position.set(0, TH + NET_H / 2, 0); scene.add(net);
for (const s of [-1, 1]) box(.03, NET_H + .04, .03, legMat, s * NET_W, TH + NET_H / 2, 0, true);

/* --- pallina con ombra --- */
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(.028, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffb36b, emissiveIntensity: .25, roughness: .4 }));
ballMesh.castShadow = true; scene.add(ballMesh);
const ballMat0 = ballMesh.material;
const blob = new THREE.Mesh(new THREE.CircleGeometry(.035, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .35, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; scene.add(blob);
// scia
const TRAIL = 14, trailPos = new Float32Array(TRAIL * 3);
const trail = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(trailPos, 3)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .45 }));
trail.frustumCulled = false; scene.add(trail);
// anello del tempo: si stringe sul cerchio fisso; quando coincidono è il momento di colpire
const ringMat = new THREE.MeshBasicMaterial({ color: 0x35e06b, transparent: true, opacity: .9, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
const ringTarget = new THREE.Mesh(new THREE.RingGeometry(.075, .095, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
const ringMove = new THREE.Mesh(new THREE.RingGeometry(.085, .1, 40), ringMat);
ringTarget.renderOrder = ringMove.renderOrder = 10; scene.add(ringTarget, ringMove);
// fiamme della palla infuocata
const FIRE_N = 40, firePts = [];
const fireMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .8, depthWrite: false, toneMapped: false });
for (let i = 0; i < FIRE_N; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 6), fireMat.clone()); s.visible = false; scene.add(s); firePts.push({ s, life: 0 }); }
let fireIdx = 0;
const fireBall = new THREE.MeshStandardMaterial({ color: 0xffd36e, emissive: 0xff5a00, emissiveIntensity: 1.6 });

/* ================= audio ================= */
let AC = null, noise = null;
function initAudio() {
  if (!AC) {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    noise = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (AC.state === 'suspended') AC.resume();
}
function tone(f, dur, vol, type = 'sine') {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + .02);
}
function burst(freq, q, vol, dur, attack = .004) {
  if (!AC) return;
  const t = AC.currentTime, src = AC.createBufferSource(); src.buffer = noise; src.loop = true;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(); g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  src.connect(f).connect(g).connect(AC.destination); src.start(t, Math.random()); src.stop(t + dur + .05);
}
const sHit = p => { tone(900 + p * 500, .07, .35, 'triangle'); burst(2500, 2, .25 * (.5 + p), .05); };
const sTable = () => { tone(1500, .05, .22, 'triangle'); burst(3500, 3, .1, .04); };
const sNet = () => burst(400, 1, .2, .12);
const sFire = () => { burst(300, .4, .5, .6, .01); tone(220, .5, .25, 'sawtooth'); };
const sCheer = big => { burst(900, .5, big ? .3 : .18, big ? 2.4 : 1.4, .25); burst(2400, .8, .12, 1.3, .3); };
function jingle(notes) {
  if (!AC) return;
  notes.forEach((f, i) => {
    const t = AC.currentTime + i * .11, o = AC.createOscillator(), g = AC.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .45);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + .5);
  });
}

/* ================= pubblico ================= */
const crowd = [];
{
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shirts = ['#f97316', '#a855f7', '#ec4899', '#14b8a6', '#64748b', '#f8fafc', '#0ea5e9', '#84cc16'];
  const hairCols = ['#1f1a17', '#4a2f1c', '#8a5a2b', '#e8c36a', '#b5452a', '#b9b9b9'];
  // spettatori seduti sui gradoni attorno al prato (non dietro alla telecamera)
  for (let k = 0; k < 40; k++) {
    const row = k % 3, a = -Math.PI / 2 + (Math.floor(k / 3) / 13.3 - .5) * Math.PI * 1.55 + (Math.random() - .5) * .08;
    const r = 8.6 + row * .8, y = .5 + row * .5;
    const m = makeMii({ corpo: pick(['M', 'F']), hair: pick(HAIRS), hairColor: pick(hairCols), skin: pick(Object.keys(SKINS)), baffi: Math.random() < .25 },
      pick(shirts), { shadows: false, faceRes: .5, sport: true });
    m.root.scale.setScalar(.95); m.baseY = y;
    m.root.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    m.root.rotation.y = Math.atan2(-m.root.position.x, -m.root.position.z); m.phase = Math.random() * 6;
    scene.add(m.root); crowd.push(m);
  }
}
function updateCrowd(now) {
  for (const m of crowd) {
    resetPose(m);
    const t = now / 1000 + m.phase;
    // seguono la pallina con lo sguardo
    m.head.rotation.y = clamp(ball.p.x * -.08 * Math.sign(m.root.position.z || 1), -.5, .5);
    if (S.cheerT > 0) {
      m.root.position.y = m.baseY + Math.abs(Math.sin(t * 9)) * .1;
      m.arms[0].piv.rotation.z = -2.6 - Math.sin(t * 12) * .3; m.arms[1].piv.rotation.z = 2.6 + Math.sin(t * 12) * .3; m.setExpr('happy');
    } else { m.root.position.y = m.baseY; m.arms[0].piv.rotation.z = -.12; m.arms[1].piv.rotation.z = .12; m.setExpr('normal'); }
  }
}

/* ================= racchetta e giocatori ================= */
function makePaddle(color) {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.018, .02, .1, 10), new THREE.MeshStandardMaterial({ color: 0xc8955c, roughness: .6 }));
  handle.position.y = -.05; g.add(handle);
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(.085, .085, .012, 28), [
    new THREE.MeshStandardMaterial({ color: 0xc8955c }), new THREE.MeshStandardMaterial({ color }), new THREE.MeshStandardMaterial({ color: 0x1a1a1a })]);
  blade.rotation.x = Math.PI / 2; blade.position.y = -.17; blade.scale.set(1, 1, 1.1); g.add(blade);
  // bordo bianco: la racchetta si distingue sempre dal tavolo e dal corpo
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.087, .009, 8, 36), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4, emissive: 0x333333 }));
  rim.position.y = -.17; rim.scale.set(1, 1.1, 1); g.add(rim);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.paddle = true; } });
  return g;
}
// side: +1 = lato vicino alla telecamera (z positivo), -1 = lato lontano
const _rq = new THREE.Quaternion(), _hv = new THREE.Vector3(), _ev = new THREE.Vector3(), _tw = new THREE.Vector3(), _dv = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
const _re = new THREE.Euler(), _pq = new THREE.Quaternion(), _hq = new THREE.Quaternion(), _fq = new THREE.Quaternion(), _tip = new THREE.Vector3(), _nrm = new THREE.Vector3(), _fv = new THREE.Vector3();
const _pq0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI - .25, 0, 0));   // racchetta a riposo: punta in alto, faccia verso la rete
// indicatore: la TV riceve i movimenti del telefono?
const linkEl = Object.assign(document.createElement('div'), { id: 'rklink' });
linkEl.style.cssText = 'position:fixed;right:14px;bottom:12px;padding:6px 12px;border-radius:12px;font:bold 15px Trebuchet MS,sans-serif;color:#fff;background:rgba(10,30,55,.6);z-index:20;display:none';
document.body.appendChild(linkEl);
let linkT = 0;
function showLink(on) { linkT = performance.now(); linkEl.style.display = 'block'; linkEl.textContent = '📱 racchetta collegata'; linkEl.style.background = 'rgba(20,140,60,.75)'; }
setInterval(() => { if (linkEl.style.display === 'block' && performance.now() - linkT > 1500) { linkEl.textContent = '📱 nessun movimento dal telefono'; linkEl.style.background = 'rgba(180,40,40,.75)'; } }, 500);
// "punta il telefono verso lo schermo": finché un giocatore col telefono non ha centrato la racchetta
const centerEl = Object.assign(document.createElement('div'), { id: 'centerPrompt' });
centerEl.style.cssText = 'position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);padding:22px 34px;border-radius:24px;background:rgba(10,30,55,.82);color:#fff;font:bold 30px Trebuchet MS,sans-serif;text-align:center;z-index:30;display:none;box-shadow:0 0 0 5px #ffd36e';
centerEl.innerHTML = '📱👉🖥️<br>Punta il telefono verso lo schermo<br><span style="font-size:22px;font-weight:normal">e tocca il display del telefono per centrare la racchetta</span>';
document.body.appendChild(centerEl);
function updateCenterPrompt() {
  const need = (S.mode === 'serve' || S.mode === 'rally') && S.comp.some(k => !k.isAI && k.p && k.p.conn && !(k.rk && performance.now() - k.rk.at < 800));
  centerEl.style.display = need ? 'block' : 'none';
}
setInterval(updateCenterPrompt, 250);
const DEPTH_MAT = new THREE.MeshBasicMaterial({ colorWrite: false });
function makeCompetitor(p, side, isAI) {
  const c = { p, side, isAI, name: p ? p.name : 'CPU', color: p ? p.color : CPU_COLOR, x: 0, swingT: -1, swingKind: 'fore', pts: 0, cool: 0, react: '' };
  c.mii = makeMii(p ? p.avatar : { corpo: 'M', hair: 'spettinati', hairColor: '#b9b9b9', skin: 'ambrata', baffi: true }, c.color, { sport: true });
  c.mii.root.scale.setScalar(MII_S);
  const paddle = makePaddle(c.color === CPU_COLOR ? '#d61f2c' : c.color);
  paddle.position.set(0, .01, 0); paddle.rotation.x = -.25; paddle.scale.setScalar(1.45);   // racchetta grande e sempre ben visibile
  c.mii.arms[0].hand.add(paddle); c.paddle = paddle;
  scene.add(c.mii.root);
  return c;
}
// il braccio destro: per chi guarda verso -z (lato vicino) è sul lato +x
const rightDir = c => c.side;

/* ================= stato ================= */
const S = { clock: 0, serveReq: null, mode: 'lobby', players: [], waiting: [], comp: [], server: 0, serveCount: 0, cheerT: 0, pointT: 0, after: null, winner: null, aiLevel: .07 };
const ball = { p: new THREE.Vector3(0, 1.2, 1.7), v: new THREE.Vector3(), spin: 0, live: false, held: true, hitter: 0, serve: false, ownBounce: false, bounces: 0, lastBounceSide: 0, pred: null, pending: null };
const $ = id => document.getElementById(id);

/* ================= fisica della pallina ================= */
const G = 9.81;
const gEff = spin => G + spin * 4.5;                    // topspin = scende prima, backspin = galleggia
function stepBall(b, dt, events) {
  b.v.y -= gEff(b.spin) * dt;
  b.v.multiplyScalar(1 - .05 * dt);
  const pz = b.p.z;
  b.p.addScaledVector(b.v, dt);
  // rete
  if (Math.sign(pz) !== Math.sign(b.p.z) && Math.abs(b.p.x) < NET_W && b.p.y < TH + NET_H + R && b.p.y > TH - .02) {
    b.p.z = Math.sign(pz) * .012; b.v.z *= -.15; b.v.x *= .4; b.v.y *= .3; b.spin = 0;
    events && events.push({ type: 'net' });
  }
  // tavolo
  if (b.p.y < TH + R && b.v.y < 0 && Math.abs(b.p.x) <= TW + R * .5 && Math.abs(b.p.z) <= TL + R * .5 && b.p.y > TH - .05) {
    b.p.y = TH + R; b.v.y = -b.v.y * .88;
    b.v.z *= b.spin > 0 ? 1.06 : b.spin < 0 ? .82 : .96; b.v.x *= .96; b.spin *= .6;
    events && events.push({ type: 'table', side: Math.sign(b.p.z) || 1 });
  }
  // pavimento
  if (b.p.y < R && b.v.y < 0) { b.p.y = R; b.v.y = -b.v.y * .6; b.v.x *= .8; b.v.z *= .8; events && events.push({ type: 'floor' }); }
}
// prevede dove e quando la pallina arriva al giocatore che deve rispondere
function predict(receiverSide, strict = false) {
  const b = { p: ball.p.clone(), v: ball.v.clone(), spin: ball.spin };
  const ev = []; let t = 0, bounces = 0, bad = false, ownBounce = !ball.serve || ball.ownBounce;
  const hz = receiverSide * (TL + HIT_D);
  let crossT = null, cross = null, peak = null;
  for (let i = 0; i < 1200; i++) {
    const dt = 1 / 240; ev.length = 0;
    stepBall(b, dt, ev); t += dt;
    for (const e of ev) {
      if (e.type === 'table') {
        if (!ownBounce) { if (e.side === -receiverSide) ownBounce = true; else bad = true; }
        else if (e.side === receiverSide) bounces++; else bad = true;
      }
      if (e.type === 'floor' || (strict && e.type === 'net')) bad = true;
    }
    if (bad) break;
    // dopo il rimbalzo: punto migliore = quando la pallina è all'apice o raggiunge il piano di colpo
    if (bounces === 1 && b.v.y < 0 && !peak && Math.abs(b.p.z) > TL - .3) peak = { t, p: b.p.clone() };
    if (bounces >= 1 && Math.sign(b.p.z) === receiverSide && Math.abs(b.p.z) >= Math.abs(hz)) { crossT = t; cross = b.p.clone(); break; }
    if (bounces >= 2) break;
  }
  if (bad || bounces !== 1 || !cross) return { valid: false };
  // si colpisce al picco se la palla è alta, altrimenti al piano di colpo
  const use = peak && peak.p.y > TH + .25 && Math.abs(peak.p.z) > TL - .1 ? peak : { t: crossT, p: cross };
  return { valid: true, tAbs: S.clock + use.t, p: use.p };
}

// risolve la traiettoria per atterrare in (xT, zT) in tempo t
function solve(from, xT, zT, t, spin) {
  const g = gEff(spin);
  return new THREE.Vector3((xT - from.x) / t, (TH + R - from.y + .5 * g * t * t) / t, (zT - from.z) / t);
}
function netClear(from, v, spin) {
  if (Math.sign(from.z) === Math.sign(from.z + v.z * 5)) return true;
  const tn = -from.z / v.z, y = from.y + v.y * tn - .5 * gEff(spin) * tn * tn;
  return y > TH + NET_H + R + .02;
}

/* ================= colpi ================= */
// o = anticipo/ritardo rispetto al momento ideale (secondi), power 0..1, spin -1..1
// direzione orizzontale verso cui è rivolta la faccia della racchetta (tangente dell'angolo; 0 = dritto verso l'avversario)
const _wq = new THREE.Quaternion(), _wn = new THREE.Vector3();
function paddleFaceUp(c) {                                  // componente verticale della faccia rivolta all'avversario
  c.paddle.updateWorldMatrix(true, false); c.paddle.getWorldQuaternion(_wq);
  _wn.set(0, 0, 1).applyQuaternion(_wq); if (_wn.z * -c.side < 0) _wn.negate();
  return _wn.y;
}
function paddleAim(c) {
  if (!c.trk) return null;
  c.paddle.updateWorldMatrix(true, false); c.paddle.getWorldQuaternion(_wq);
  _wn.set(0, 0, 1).applyQuaternion(_wq); if (_wn.z * -c.side < 0) _wn.negate();
  return clamp(_wn.x / Math.max(.3, Math.abs(_wn.z)), -1.8, 1.8);
}
function strike(c, o, power, spin, kind = 'fore') {
  const side = c.side, from = ball.p.clone();
  const u = clamp(o / .2, -1.4, 1.4);                     // timing normalizzato: 0 = perfetto
  let openArc = 0;
  if (kind === 'free') {
    // faccia aperta (rivolta in su) = palla alta e tagliata; faccia chiusa = palla tesa con effetto in avanti
    const ny = paddleFaceUp(c), vy = clamp((c.vy || 0) / 4, -1, 1);
    spin = clamp(vy * .75 - ny * 1.3, -1, 1);
    openArc = clamp(ny, -.5, 1);
    if (ny > .55) kind = 'lob';
  }
  const high = from.y > TH + .38;
  const fire = Math.abs(o) < .035 && kind !== 'lob';        // tempo perfetto = colpo infuocato
  const smash = high && power > .7 && kind !== 'lob';
  if (kind === 'chop') { spin = -.9; power *= .55; }
  if (kind === 'lob') { spin = openArc ? clamp(spin, -.6, .3) : .15; power = Math.max(power, .8); }
  if (fire) power = Math.max(power, .85);
  let depth = lerp(.45, 1.22, power) + (Math.abs(u) > 1 ? rnd(-.1, .25) : 0);
  if (power > .95 && Math.random() < .35) depth += rnd(.1, .3);   // troppo forte: può uscire lunga
  const zT = -side * depth;
  // anticipo = incrociato, ritardo = lungolinea (dal punto di vista di chi colpisce)
  let xT = clamp(side * u * .78 + rnd(-.06, .06), -1.1, 1.1);
  // col telefono la direzione la decidi tu: la pallina va dove è rivolta la faccia della racchetta al momento del colpo
  const aim = paddleAim(c);
  if (aim !== null) xT = clamp(from.x * .35 + aim * Math.abs(zT - from.z) * .42 + side * u * .1, -1.1, 1.1);
  if (u > .6) { power *= lerp(1, .55, clamp((u - .6) / .9, 0, 1)); }   // in ritardo: colpo spinto, debole e largo
  let t = kind === 'lob' ? 1.35 : smash ? .32 : lerp(1.0, .5, power) * (spin > .2 ? .92 : spin < -.2 ? 1.12 : 1) * (1 + Math.max(0, openArc) * .5);
  if (fire) { t *= .72; xT = clamp(xT, -.68, .68); }
  ball.spin = smash ? .6 : spin;
  ball.fire = fire;
  let v = solve(from, xT, zT, t, ball.spin);
  // un buon colpo passa sempre la rete; un colpo fuori tempo può finirci dentro
  if (Math.abs(u) < .85) for (let k = 0; k < 12 && !netClear(from, v, ball.spin); k++) { t *= 1.07; v = solve(from, xT, zT, t, ball.spin); }
  ball.v.copy(v); ball.live = true; ball.held = false; ball.serve = false;
  ball.hitter = side; ball.bounces = 0; ball.pending = null;
  sHit(power); if (fire) { sFire(); S.flash = .2; }
  S.rallyHits++;
  afterHit(c, smash);
}
function serve(c, power, spin) {
  if (S.mode !== 'serve' || S.comp[S.server] !== c) return;
  const side = c.side, from = new THREE.Vector3(c.x + rightDir(c) * .4, 1.08, side * (TL + .2));
  ball.p.copy(from);
  ball.spin = clamp(spin, -.6, .6) * .6;
  let xT = clamp(rnd(-.25, .25) + side * spin * .2, -.6, .6);
  const aim = paddleAim(c); if (aim !== null) xT = clamp(from.x * .3 + aim * 1.2, -.7, .7);
  // primo rimbalzo nel proprio campo, poi nell'altro: cerco la traiettoria che funziona
  let best = null;
  const tries = [];
  for (let t = .14; t < .62; t += .03) for (let d = .35; d <= 1.3; d += .08) tries.push([t, d]);
  tries.sort(() => Math.random() - .5);
  for (const [t, d] of tries) {
    ball.v.copy(solve(from, xT * .4, side * d, t, ball.spin));
    ball.serve = true; ball.ownBounce = false; ball.hitter = side;
    if (predict(-side, true).valid) { best = ball.v.clone(); break; }
  }  if (!best) best = solve(from, 0, side * .9, .3, ball.spin);
  ball.v.copy(best); ball.live = true; ball.held = false;
  ball.serve = true; ball.ownBounce = false; ball.hitter = side; ball.bounces = 0;
  S.mode = 'rally'; S.rallyHits = 0;
  sHit(.4);
  afterHit(c, false);
  $('hint').style.display = 'none';
}
function afterHit(c, smash) {
  const rc = S.comp.find(k => k !== c);
  ball.pred = predict(rc.side);
  rc.hitDone = false;
  if (rc.isAI) planAI(rc);
  if (smash) S.flash = .25;
}

/* --- swing di un giocatore umano (dal telefono o tastiera) --- */
function swingFrom(c, power, spin, kind) {
  if (!c || c.cool > 0) return;
  initAudio();
  power = clamp(+power || 0, 0, 1); spin = clamp(+spin || 0, -1, 1);
  if (c.trk) { kind = 'free'; c.cool = .3; }                 // telefono: il braccio fa solo quello che fai tu
  else startSwingAnim(c, kind);
  if (S.mode === 'serve' && S.comp[S.server] === c) {
    if (c.trk) { if (c.tossT == null) return; const tt = S.clock - c.tossT; if (tt < .25) return; c.tossT = null; } S.serveReq = { c, power, spin, at: S.clock + .11 }; return; }
  if (S.mode !== 'rally' || ball.hitter === c.side || c.hitDone) return;
  const pr = ball.pred;
  if (!pr || !pr.valid) return;                       // pallina fuori: meglio lasciarla
  const now = S.clock, o = now + .11 - pr.tAbs;   // il contatto avviene ~0.11 s dopo l'inizio dello swing
  if (o < -.3) return;                                 // troppo presto: buco
  kind = kind || c.swingKind;
  if (o <= 0) { ball.pending = { c, o, power, spin, kind, at: pr.tAbs }; c.hitDone = true; }
  else if (o <= .32) { c.hitDone = true; ball.pending = { c, o, power, spin, kind, at: Math.max(now + .11, pr.tAbs) }; }
  S.lastTiming = { o, t: S.clock, c };
}
function startSwingAnim(c, kind) {
  const bx = ball.live ? ball.p.x : c.x;
  c.swingKind = kind === 'chop' ? 'chop' : kind === 'lob' ? 'lob' : (bx - c.x) * rightDir(c) > -.15 ? 'fore' : 'back';
  c.swingT = 0; c.cool = .38;
}

/* --- intelligenza artificiale --- */
function planAI(c) {
  const pr = ball.pred;
  if (!pr.valid) { if (Math.random() < .06) c.aiAt = S.clock + .5; else c.aiAt = null; return; }
  const lead = c.pts - S.comp.find(k => k !== c).pts;
  const sigma = S.aiLevel + Math.max(0, lead) * .012 + (Math.random() < .1 ? .16 : 0) + S.rallyHits * .002;
  c.aiAt = pr.tAbs - .11 + gauss() * sigma;
  c.aiPow = clamp(rnd(.45, .85) + (pr.p.y > TH + .4 ? .3 : 0), 0, 1);
  c.aiSpin = rnd(-.4, 1);
  const r = Math.random();
  c.aiKind = pr.p.y > TH + .4 ? 'fore' : r < .15 ? 'chop' : r < .19 ? 'lob' : 'fore';
}
function updateAI(c, now) {
  if (S.mode === 'serve' && S.comp[S.server] === c) {
    if (!c.serveAt) c.serveAt = now + 1.4;
    if (now >= c.serveAt) { c.serveAt = null; startSwingAnim(c); S.serveReq = { c, power: rnd(.35, .7), spin: rnd(-.5, .8), at: now + .11 }; }
  }
  if (S.mode === 'rally' && c.aiAt && now >= c.aiAt) {
    c.aiAt = null; startSwingAnim(c, c.aiKind);
    const pr = ball.pred; if (!pr || !pr.valid || ball.hitter === c.side) return;
    const o = now + .11 - pr.tAbs;
    if (o < -.3 || o > .32) return;
    c.hitDone = true;
    if (o <= 0) ball.pending = { c, o, power: c.aiPow, spin: c.aiSpin, kind: c.aiKind, at: pr.tAbs };
    else ball.pending = { c, o, power: c.aiPow, spin: c.aiSpin, kind: c.aiKind, at: now + .11 };
  }
}

/* ================= regole e punti ================= */
function onEvent(e) {
  if (S.mode !== 'rally') return;
  const hitter = ball.hitter, recv = -hitter;
  if (e.type === 'net') { sNet(); return; }
  if (e.type === 'table') {
    sTable();
    if (ball.serve && !ball.ownBounce) { if (e.side === hitter) ball.ownBounce = true; else point(recv, 'Battuta sbagliata'); return; }
    if (e.side === hitter) return point(recv, 'Rete!');
    ball.bounces++;
    if (ball.bounces >= 2) return point(hitter, '');
    // ricalcola la previsione dopo il rimbalzo (più precisa)
    const rc = S.comp.find(k => k.side === recv);
    const pr = predictAfterBounce(recv);
    if (pr.valid) { ball.pred = pr; if (ball.pending) ball.pending.at = pr.tAbs; }
    if (rc.isAI && !rc.hitDone && pr.valid) planAI(rc);
  }
  if (e.type === 'floor') {
    if (ball.bounces >= 1) point(hitter, '');
    else point(recv, ball.serve && !ball.ownBounce ? 'Battuta sbagliata' : 'Fuori!');
  }
}
function predictAfterBounce(recv) {
  const keep = ball.serve; ball.serve = false;
  // dopo il rimbalzo nel campo del ricevitore, la previsione parte già con 1 rimbalzo contato
  const b = { p: ball.p.clone(), v: ball.v.clone(), spin: ball.spin };
  ball.serve = keep;
  const hz = recv * (TL + HIT_D); let t = 0, peak = null;
  for (let i = 0; i < 600; i++) {
    const ev = []; stepBall(b, 1 / 240, ev); t += 1 / 240;
    if (ev.some(x => x.type !== 'net')) return { valid: false };
    if (b.v.y < 0 && !peak && Math.abs(b.p.z) > TL - .3) peak = { t, p: b.p.clone() };
    if (Math.abs(b.p.z) >= Math.abs(hz)) {
      const use = peak && peak.p.y > TH + .25 && Math.abs(peak.p.z) > TL - .1 ? peak : { t, p: b.p.clone() };
      return { valid: true, tAbs: S.clock + use.t, p: use.p };
    }
  }
  return { valid: false };
}
function point(toSide, why) {
  if (S.mode !== 'rally') return;
  S.mode = 'point'; S.pointT = 0; ball.pending = null;
  const w = S.comp.find(c => c.side === toSide), l = S.comp.find(c => c.side !== toSide);
  w.pts++; w.react = 'happy'; l.react = 'sad';
  S.serveCount++;
  const deuce = w.pts >= WIN_PTS - 1 && l.pts >= WIN_PTS - 1;
  if (S.serveCount >= (deuce ? 1 : 2)) { S.serveCount = 0; S.server = 1 - S.server; }
  const won = w.pts >= WIN_PTS && w.pts - l.pts >= 2;
  const big = S.rallyHits >= 8;
  banner(won ? `${w.name} vince!` : (why || `Punto ${w.name}`), won ? `${w.pts} – ${l.pts}` : big ? `Scambio da ${S.rallyHits} colpi!` : '', w.color);
  if (!w.isAI || big) { S.cheerT = big ? 2.4 : 1.4; sCheer(big); }
  jingle(w.isAI ? [392, 330] : [523, 659, 784]);
  renderScore();
  sendAll({ t: 'result', text: `${w.name} ${w.pts} – ${l.pts} ${l.name}`, big: won });
  S.after = won ? () => gameOver(w) : nextServe;
}
function nextServe() {
  S.mode = 'serve';
  const c = S.comp[S.server];
  ball.live = false; ball.held = true; ball.v.set(0, 0, 0); ball.spin = 0; ball.pred = null; ball.pending = null;
  S.comp.forEach(k => { k.react = ''; k.hitDone = false; k.aiAt = null; });
  ball.fire = false;
  if (!c.isAI) {
    $('hint').innerHTML = `Battuta di <b style="color:${c.color}">${c.name}</b> — alza il telefono per lanciare la pallina, poi colpisci<br><small>Tastiera: Spazio dritto · Shift taglio · E pallonetto · colpisci quando l'anello verde si chiude</small>`;
    $('hint').style.display = 'block';
    if (c.p) send(c.p, { t: 'pp', state: 'serve' });
  } else $('hint').style.display = 'none';
  S.comp.forEach(k => k.p && k !== c && send(k.p, { t: 'pp', state: 'play' }));
  renderScore();
}
function gameOver(w) {
  S.mode = 'over'; S.winner = w;
  sCheer(true); S.cheerT = 4; jingle([523, 659, 784, 1047, 784, 1047]);
  $('hint').style.display = 'none';
  setTimeout(() => {
    S.comp.forEach(c => scene.remove(c.mii.root)); S.comp = [];
    S.mode = 'lobby'; S.players = S.players.concat(S.waiting); S.waiting = [];
    $('lobby').style.display = ''; $('pscore').style.display = 'none';
    renderLobby(); sendAll({ t: 'lobby' });
  }, 6000);
}

function startGame() {
  if (S.mode !== 'lobby') return;
  if (!S.players.length) addPlayer('Giocatore', null);
  initAudio();
  const [a, b] = S.players;
  S.comp = [makeCompetitor(a, 1, DEMO), b ? makeCompetitor(b, -1, false) : makeCompetitor(null, -1, true)];
  S.players.slice(2).forEach(p => send(p, { t: 'wait' }));
  S.server = 0; S.serveCount = 0;
  $('lobby').style.display = 'none'; $('pscore').style.display = 'block';
  S.comp.forEach(c => { if (c.p) send(c.p, { t: 'turn', yours: true, name: c.name, frame: 1 }); });
  banner('Ping pong', `${S.comp[0].name} contro ${S.comp[1].name} · a ${WIN_PTS} punti`);
  S.mode = 'intro'; S.pointT = 0; S.after = nextServe;
}
function renderScore() {
  const [a, b] = S.comp; if (!a) return;
  const srv = i => S.server === i && S.mode !== 'over' ? '<span class="srv">🏓</span>' : '<span class="srv"></span>';
  $('pscore').innerHTML = `${srv(0)} <b style="color:${a.color}">${a.name}</b> <span>${a.pts}</span> – <span>${b.pts}</span> <b style="color:${b.color}">${b.name}</b> ${srv(1)}`;
}
function popText(t, color) {
  const d = document.createElement('div'); d.textContent = t;
  d.style.cssText = 'position:fixed;left:50%;top:58%;transform:translate(-50%,0);font:italic 900 46px Trebuchet MS,sans-serif;pointer-events:none;text-shadow:0 4px 0 rgba(0,0,0,.35);transition:all .7s ease-out;color:' + color;
  document.body.appendChild(d); requestAnimationFrame(() => { d.style.top = '50%'; d.style.opacity = '0'; });
  setTimeout(() => d.remove(), 800);
}
function banner(text, sub, color) {
  const b = $('banner');
  b.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`; b.style.color = color || '';
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

/* ================= animazione giocatori ================= */
const _hp = new THREE.Vector3();
function updateCompetitor(c, dt, now) {
  const m = c.mii, side = c.side, t = now / 1000;
  resetPose(m);
  // il giocatore davanti alla telecamera diventa trasparente durante lo scambio, così non copre il tavolo
  const ghost = (side === 1 || isSplit()) && (S.mode === 'rally' || S.mode === 'serve');
  if (c.ghost !== ghost) {
    c.ghost = ghost;
    c.mats = [];
    if (!c.depth) { const ms = []; m.root.traverse(o => { if (o.isMesh && !o.userData.paddle) ms.push(o); }); c.depth = ms.map(o => { const d = new THREE.Mesh(o.geometry, DEPTH_MAT); d.renderOrder = 999; d.userData.depth = true; o.add(d); return d; }); }
    c.depth.forEach(d => d.visible = ghost);
    // racchetta sempre visibile sopra il proprio giocatore trasparente (come sulla Wii)
    c.paddle.traverse(o => { if (o.isMesh) { o.renderOrder = ghost ? 1000 : 0; (Array.isArray(o.material) ? o.material : [o.material]).forEach(mt => { mt.depthTest = !ghost; mt.transparent = ghost; mt.needsUpdate = true; }); } });
    m.root.traverse(o => { if (o.isMesh && !o.userData.paddle && !o.userData.depth) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(mt => { mt.transparent = ghost; mt.opacity = ghost ? .55 : 1; mt.depthWrite = !ghost; mt.needsUpdate = true; c.mats.push(mt); }); } });
  }
  c.cool -= dt;
  // si sposta da solo verso la pallina (come nel gioco originale), più lento in battuta
  let tx = 0;
  const target = ball.pred && ball.pred.valid && ball.hitter !== side && S.mode === 'rally' ? ball.pred.p.x : (S.mode === 'rally' ? ball.p.x * .3 : 0);
  if (S.mode === 'serve' && S.comp[S.server] === c) tx = side * .1;
  else tx = target - rightDir(c) * .5;
  tx = clamp(tx, -1.7, 1.7);
  const dx = tx - c.x; c.x += clamp(dx, -3.2 * dt, 3.2 * dt);
  const moving = Math.abs(dx) > .03;
  m.root.position.set(c.x, 0, side * (TL + HIT_D + .25));
  m.root.rotation.y = side > 0 ? Math.PI : 0;
  // posizione di attesa: ginocchia piegate, busto in avanti, racchetta davanti al petto
  const [Ra, La] = m.arms, [Lr, Ll] = m.legs;
  const vx = dt > 0 ? (c.x - (c.px ?? c.x)) / dt : 0; c.px = c.x;
  c.stepPh = (c.stepPh || 0) + Math.min(Math.abs(vx), 3) * dt * 9;
  const step = Math.abs(vx) > .15 ? Math.sin(c.stepPh) : 0;
  c.bend = lerp(c.bend ?? .5, S.mode === 'rally' || S.mode === 'serve' ? 1 : .35, 1 - Math.exp(-dt * 5));
  const b = c.bend;
  m.hips.position.y -= .075 * b + Math.abs(step) * .025; m.hips.rotation.x = .24 * b;
  m.hips.position.x = Math.sin(t * 1.7) * .008;
  for (const [L, sgn, ph] of [[Lr, -1, Math.max(0, step)], [Ll, 1, Math.max(0, -step)]]) {
    L.rotation.x = -.38 * b; L.knee.rotation.x = .72 * b;
    L.rotation.z = sgn * (.13 + ph * .2);                       // passi laterali (scivolati)
    L.knee.rotation.x += ph * .25;
  }
  Ra.piv.rotation.set(-.35 * b, 0, -.28); Ra.elbow.rotation.x = -1.35 * b - .2;
  La.piv.rotation.set(-.3 * b, 0, .3); La.elbow.rotation.x = -1.2 * b - .2;
  Ra.piv.rotation.x += Math.sin(t * 2.2) * .03; La.piv.rotation.x += Math.sin(t * 2.2 + 1) * .03;
  m.head.rotation.x = -.22 * b;
  if (c.swingT >= 0) {
    c.swingT += dt;
    const k = clamp(c.swingT / .42, 0, 1);
    // carica -> colpo (contatto a ~0.11 s) -> accompagnamento -> ritorno
    const ph = k < .26 ? -Math.sin(k / .26 * Math.PI / 2) : k < .62 ? -1 + 2 * Math.sin((k - .26) / .36 * Math.PI / 2) : 1 - (k - .62) / .38 * .6;
    const u = (ph + 1) / 2, kind = c.swingKind;
    if (kind === 'fore') {
      m.hips.rotation.y = ph * .6;
      Ra.piv.rotation.set(lerp(.45, -1.25, u), 0, -lerp(1.0, .45, u)); Ra.elbow.rotation.x = lerp(-.35, -1.7, u);
      La.piv.rotation.set(-.5, 0, lerp(.25, .7, u));
    } else if (kind === 'back') {
      m.hips.rotation.y = -ph * .5;
      Ra.piv.rotation.set(-1.05, 0, lerp(.7, -.85, u)); Ra.elbow.rotation.x = lerp(-2.0, -.45, u);
      La.piv.rotation.set(-.3, 0, lerp(.6, .2, u));
    } else if (kind === 'chop') {
      m.hips.rotation.y = -.2 + ph * .2;
      Ra.piv.rotation.set(lerp(-2.4, -.25, u), 0, -.35); Ra.elbow.rotation.x = lerp(-1.3, -.35, u);
    } else {                                                     // pallonetto: dal basso verso l'alto
      m.hips.rotation.y = ph * .3;
      Ra.piv.rotation.set(lerp(.55, -2.5, u), 0, -.45); Ra.elbow.rotation.x = lerp(-.3, -.6, u);
      m.hips.position.y -= (1 - u) * .06;
    }
    // peso che passa da dietro a davanti
    Lr.rotation.x -= u * .15; Ll.rotation.x += (1 - u) * .1;
    m.head.rotation.y = -m.hips.rotation.y * .7;               // lo sguardo resta sulla pallina
    if (k >= 1) c.swingT = -1;
  }
  // racchetta 1:1 col telefono (come col telecomando con sensore di movimento).
  // Presa naturale: la racchetta prolunga l'avambraccio; il polso è appena piegato, il gomito resta vicino al fianco.
  // stessa racchetta per tutti (telefono, CPU, giocatore 2, tastiera): manico fermo davanti al petto, racchetta che ruota.
  // Col telefono l'orientamento arriva dal telefono; altrimenti lo genera il gioco (preparazione, colpo, accompagnamento).
  const tracking = c.rk && performance.now() - c.rk.at < 400 && (S.mode === 'rally' || S.mode === 'serve' || S.mode === 'point');
  const rig = S.mode === 'rally' || S.mode === 'serve' || S.mode === 'point' || S.mode === 'intro';
  if (tracking !== !!c.trk) c.trk = tracking;
  if (rig !== !!c.rig) { c.rig = rig; if (!rig) { c.paddle.position.set(0, .01, 0); c.paddle.rotation.set(-.25, 0, 0); } }
  if (rig) {
    if (tracking) {
      const q = c.rk.q;
      // telefono puntato verso lo schermo = riferimento. Assi: destra -> destra del personaggio, punta -> avanti, schermo -> su
      _rq.set(-q[0], q[2], q[1], q[3]).normalize();
    } else {
      // racchetta generata: dritto inclinata a destra, rovescio a sinistra; lo swing la ruota da dietro ad avanti
      let fore = true;
      const pr = ball.pred;
      if (c.swingT >= 0) fore = c.swingKind !== 'back';
      else if (S.mode === 'rally' && ball.hitter !== c.side && pr && pr.valid) fore = (pr.p.x - c.x) * rightDir(c) > -.15;
      c.foreS = lerp(c.foreS ?? 1, fore ? 1 : -1, 1 - Math.exp(-dt * 8));
      let yaw = 0, pitch = -.12 + Math.sin(t * 2.1 + c.side) * .04, roll = c.foreS * .75;
      if (c.swingT >= 0) {
        const k = clamp(c.swingT / .42, 0, 1);
        const ph = k < .26 ? -Math.sin(k / .26 * Math.PI / 2) : k < .62 ? -1 + 2 * Math.sin((k - .26) / .36 * Math.PI / 2) : 1 - (k - .62) / .38 * .6;
        const u = (ph + 1) / 2;
        if (c.swingKind === 'chop') { pitch = lerp(-.7, .9, u); yaw = c.foreS * lerp(-.3, .3, u); }
        else if (c.swingKind === 'lob') { pitch = lerp(.8, -1, u); yaw = c.foreS * lerp(-.4, .4, u); }
        else { yaw = c.foreS * lerp(-1, 1, u); pitch = -.12 - u * .35; roll = c.foreS * lerp(.85, .5, u); }
      }
      _re.set(pitch, yaw, roll, 'YXZ'); _rq.setFromEuler(_re);
    }
    c.rkQ = c.rkQ || _rq.clone(); c.rkQ.slerp(_rq, 1 - Math.exp(-dt * (tracking ? 40 : 22)));
    _pq.copy(c.rkQ).multiply(_pq0);                                   // orientamento racchetta (sistema del personaggio)
    _tip.set(0, -1, 0).applyQuaternion(_pq);                          // verso la punta
    _nrm.set(0, 0, 1).applyQuaternion(_pq); if (_nrm.z < 0) _nrm.negate();   // faccia rivolta verso la rete
    c.sideX = lerp(c.sideX ?? -.3, _tip.x + _nrm.x * .3, 1 - Math.exp(-dt * 6));   // < 0: racchetta a destra = dritto
    // come sul telecomando: il manico resta fermo davanti al petto, la racchetta ruota liberamente intorno al manico
    c.vy = lerp(c.vy || 0, dt > 0 ? (_tip.y - (c.ptY ?? _tip.y)) / dt : 0, .5); c.ptY = _tip.y;
    _hv.set(-.04, 1.13, .36);                                           // punto fisso del manico (davanti al petto)
    m.hips.rotation.y = clamp(Math.atan2(_nrm.x, Math.max(.2, _nrm.z)) * .25, -.3, .3);   // il busto accompagna appena
    m.head.rotation.y = -m.hips.rotation.y * .7;
    // passa al sistema delle anche
    _hq.copy(m.hips.quaternion).invert();
    _hv.sub(m.hips.position).applyQuaternion(_hq);
    _pq.premultiply(_hq);
    // IK a due ossa: spalla -> gomito -> mano (fissa), gomito verso il basso e all'esterno
    const A = .29, Bf = .27;
    _dv.copy(_hv).sub(Ra.piv.position);
    const d = clamp(_dv.length(), .08, A + Bf - .002); _dv.normalize();
    const along = (A * A - Bf * Bf + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, A * A - along * along));
    // gomito dietro al manico: l'avambraccio resta in linea con la racchetta (presa naturale), un po' verso il basso e all'esterno
    _ev.copy(_tip).applyQuaternion(_hq).multiplyScalar(-1.3).add(_tw.set(-.3, -.55, -.1));
    _ev.addScaledVector(_dv, -_ev.dot(_dv)); if (_ev.lengthSq() < 1e-4) _ev.set(-.5, -1, 0); _ev.normalize();
    _tw.copy(Ra.piv.position).addScaledVector(_dv, along).addScaledVector(_ev, hgt);   // posizione del gomito
    _fv.copy(_tw).sub(Ra.piv.position).normalize();
    Ra.piv.quaternion.setFromUnitVectors(_down, _fv);
    _fv.copy(_hv).sub(_tw).normalize();                                 // avambraccio: gomito -> mano
    _fq.setFromUnitVectors(_down, _fv);
    Ra.elbow.quaternion.copy(Ra.piv.quaternion).invert().multiply(_fq);
    c.paddle.position.set(0, .01, 0);
    c.paddle.quaternion.copy(_fq).invert().multiply(_pq);               // orientamento racchetta = telefono, 1:1
  }
  // in battuta tiene la pallina nella mano sinistra; col telefono la lanci alzandolo, poi colpisci
  if (S.mode === 'serve' && S.comp[S.server] === c && ball.held) {
    La.piv.rotation.set(-.7, 0, .15); La.elbow.rotation.x = -.9;
    m.root.updateMatrixWorld(true); La.hand.getWorldPosition(_hp);
    if (c.tossT != null) {
      const tt = S.clock - c.tossT;
      La.piv.rotation.set(-2.2, 0, .1); La.elbow.rotation.x = -.2;
      ball.p.set(_hp.x, 1.2 + 3.1 * tt - 4.9 * tt * tt, _hp.z);
      if (tt > .75) c.tossT = null;                          // non hai colpito: la pallina torna in mano
    } else ball.p.set(_hp.x, _hp.y + .05 + (tracking ? 0 : Math.abs(Math.sin(t * 3)) * .25), _hp.z);
  }
  // reazioni
  if ((S.mode === 'point' || S.mode === 'over') && c.react) {
    const win = S.mode === 'over' ? S.winner === c : c.react === 'happy';
    m.setExpr(win ? 'happy' : 'sad');
    if (win) { m.root.position.y = Math.abs(Math.sin(t * 6)) * .15; if (!c.rig) { Ra.piv.rotation.set(-2.7, 0, -.3); Ra.elbow.rotation.x = -.3; } La.piv.rotation.set(0, 0, 2.4); La.elbow.rotation.x = -.6; m.hips.rotation.x = 0; for (const L of m.legs) { L.rotation.x = 0; L.knee.rotation.x = 0; } }
    else { m.head.rotation.x = .45; La.piv.rotation.set(0, 0, .1); La.elbow.rotation.x = -.15; if (!c.rig) { m.hips.rotation.x = .35; Ra.piv.rotation.set(0, 0, -.1); Ra.elbow.rotation.x = -.15; } }
  } else m.setExpr(S.mode === 'rally' && ball.hitter !== side ? 'normal' : 'normal');
}

/* ================= lobby / rete ================= */
function send(p, o) { try { if (p && p.conn && p.conn.open) p.conn.send(o); } catch (e) { } }
function sendAll(o) { S.players.concat(S.waiting).forEach(p => send(p, o)); }
function renderLobby() {
  $('plist').innerHTML = S.players.concat(S.waiting).map((p, i) => `<div class="pl" style="background:${p.color}">${p.name}${i > 1 ? ' <small>(in attesa)</small>' : ''}</div>`).join('')
    || '<div style="opacity:.6">Nessun giocatore ancora</div>';
  sendRoles(S.players.concat(S.waiting), send);
}
function addPlayer(name, conn, avatar, pref) {
  const all = S.players.concat(S.waiting);
  if (all.length >= 4) { if (conn) conn.send({ t: 'full' }); return null; }
  const used = all.map(p => p.color);
  const color = COLORS.includes(pref) && !used.includes(pref) ? pref : COLORS.find(c => !used.includes(c));
  const p = { name: (name || 'Giocatore').slice(0, 12), color, conn, avatar };
  (S.mode === 'lobby' ? S.players : S.waiting).push(p);
  send(p, { t: 'welcome', color, name: p.name, game: 'pingpong' });
  send(p, S.mode === 'lobby' ? { t: 'lobby' } : { t: 'wait' });
  renderLobby();
  return p;
}
let peer = null, room = '', roomTries = 0;
const DEMO = location.search.includes('demo');
const wantRoom = (new URLSearchParams(location.search).get('room') || '').replace(/\D/g, '');
function openRoom() {
  if (!window.Peer) { $('net').textContent = 'Rete non disponibile: gioca con la tastiera.'; return; }
  room = /^\d{4}$/.test(wantRoom) && roomTries < 6 ? wantRoom : String(Math.floor(1000 + Math.random() * 9000));
  peer = new Peer('isolastrike-' + room);
  peer.on('open', () => {
    $('code').textContent = room;
    document.querySelectorAll('a.g[data-href]').forEach(a => a.href = a.dataset.href + '?room=' + room);
    const url = new URL('controller.html?room=' + room + '&v=' + Date.now().toString(36), location.href).href;
    if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').src = q.createDataURL(6, 2); }
    $('net').textContent = location.protocol === 'https:' ? 'Stanza pronta' : 'Attenzione: per gli iPhone la pagina deve essere su HTTPS';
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
      else if (m.t === 'avatar' && me) me.avatar = m.avatar;
      else if (m.t === 'start') startGame();
      else if (m.t === 'toss') { const c = S.comp.find(k => k.p === me); if (c && S.mode === 'serve' && S.comp[S.server] === c && c.tossT == null) { c.tossT = S.clock; } }
      else if (m.t === 'center') { const c = S.comp.find(k => k.p === me); if (c) { c.rkQ = null; popText('Racchetta centrata!'); } }
      else if (m.t === 'rk') { const c = S.comp.find(k => k.p === me); if (c && !c.isAI) if (Array.isArray(m.q) && m.q.length === 4 && m.q.every(Number.isFinite)) { c.rk = { q: m.q, at: performance.now() }; showLink(true); } }
      else if (m.t === 'swing' || m.t === 'throw') {
        const c = S.comp.find(k => k.p === me);
        if (c && !c.isAI) swingFrom(c, m.power, m.spin, ['fore', 'back', 'chop', 'lob'].includes(m.kind) ? m.kind : undefined);
      }
    });
    conn.on('close', () => {
      if (!me) return; me.conn = null;
      if (S.mode === 'lobby') { S.players = S.players.filter(p => p !== me); renderLobby(); }
      S.waiting = S.waiting.filter(p => p !== me);
    });
  });
}
openRoom(); renderLobby();

/* ================= tastiera ================= */
const keys = {};
addEventListener('keydown', e => {
  initAudio();
  if (keys[e.code]) return; keys[e.code] = true;
  if (S.mode === 'lobby' && (e.code === 'Enter' || e.code === 'NumpadEnter')) return startGame();
  const human = S.comp.find(c => !c.isAI);
  if (e.code === 'Space' && human) swingFrom(human, keys.ArrowUp ? .95 : .7, keys.ArrowDown ? -.6 : .25);
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && human) swingFrom(human, .6, -.9, 'chop');
  if (e.code === 'KeyE' && human) swingFrom(human, .8, .1, 'lob');
  // secondo giocatore umano da tastiera (solo per prove): Invio
  const h2 = S.comp.filter(c => !c.isAI)[1];
  if (e.code === 'Enter' && h2) swingFrom(h2, .7, .2);
});
addEventListener('keyup', e => { keys[e.code] = false; });

/* ================= telecamera ================= */
const camPos = new THREE.Vector3(0, 2.2, 6), camLook = new THREE.Vector3(0, .8, 0);
const tp = new THREE.Vector3(), tl = new THREE.Vector3();
// schermo diviso: ognuno vede la partita da dietro al proprio giocatore
const isSplit = () => S.comp.length === 2 && S.comp.every(k => !k.isAI) && S.mode !== 'lobby' && S.mode !== 'over';
const splitCams = [1, -1].map(() => ({ cam: new THREE.PerspectiveCamera(46, 1, .05, 200), pos: new THREE.Vector3(0, 3, 5), look: new THREE.Vector3() }));
const _sp = new THREE.Vector3(), _sl = new THREE.Vector3();
function updateSplitCams(dt) {
  const k = 1 - Math.exp(-dt * 3);
  S.comp.forEach((me, i) => {
    const sc = splitCams[i], s = me.side;
    // come la visuale singola, ma specchiata per chi gioca dall'altro lato
    _sp.set(me.x * .55, 2.45, s * (TL + 3.6));
    _sl.set(me.x * .2 + ball.p.x * .1, .55, -s * TL * .2);
    sc.pos.lerp(_sp, k); sc.look.lerp(_sl, k);
    sc.cam.position.copy(sc.pos); sc.cam.lookAt(sc.look);
  });
}
const divider = Object.assign(document.createElement('div'), { id: 'divider' });
divider.style.cssText = 'position:fixed;top:0;bottom:0;left:50%;width:6px;margin-left:-3px;background:#fff;box-shadow:0 0 12px rgba(0,0,0,.4);display:none;pointer-events:none';
document.body.appendChild(divider);
function renderSplit() {
  const w = innerWidth, h = innerHeight, half = Math.floor(w / 2);
  renderer.setScissorTest(true);
  S.comp.forEach((me, i) => {
    const sc = splitCams[i];
    sc.cam.aspect = half / h; sc.cam.updateProjectionMatrix();
    // il proprio giocatore è trasparente solo nella propria metà
    S.comp.forEach(k => (k.mats || []).forEach(mt => mt.opacity = k === me ? .45 : 1));
    ringTarget.quaternion.copy(sc.cam.quaternion); ringMove.quaternion.copy(sc.cam.quaternion);
    const showRing = ringTarget.visible; ringTarget.visible = ringMove.visible = showRing && ball.hitter !== me.side;
    const x = i === 0 ? 0 : w - half;
    renderer.setViewport(x, 0, half, h); renderer.setScissor(x, 0, half, h);
    renderer.render(scene, sc.cam);
    ringTarget.visible = ringMove.visible = showRing;
  });
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, w, h);
}
function updateCamera(dt, now) {
  const t = now / 1000;
  const humans = S.comp.filter(c => !c.isAI);
  if (S.mode === 'lobby') { tp.set(Math.sin(t * .15) * 3.5, 2.3, 4.8 + Math.cos(t * .15)); tl.set(0, .8, 0); }
  else if (humans.length >= 2) { tp.set(3.9, 2.9, 0); tl.set(0, .7, 0); }            // (con lo schermo diviso si usano le due telecamere)
  else {
    const me = S.comp[0];
    tp.set(me.x * .55, 2.35, TL + 3.6); tl.set(me.x * .2 + ball.p.x * .1, .55, -TL * .2);  // dietro al giocatore, come in TV
  }
  if (S.mode === 'over') { const w = S.winner; tp.set(w.x + .4, 1.6, w.side * (TL + HIT_D + .25) - w.side * 2.4); tl.set(w.x, 1.1, w.side * (TL + HIT_D + .25)); }
  const k = 1 - Math.exp(-dt * 3);
  camPos.lerp(tp, k); camLook.lerp(tl, k);
  camera.position.copy(camPos); camera.lookAt(camLook);
  if (S.flash > 0) { S.flash -= dt; camera.position.x += (Math.random() - .5) * .04; camera.position.y += (Math.random() - .5) * .04; }
}

/* ================= loop ================= */
let last = performance.now();
const evs = [];
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  S.clock += dt; const ts = S.clock;
  S.cheerT -= dt;
  if (S.serveReq && ts >= S.serveReq.at) { const r = S.serveReq; S.serveReq = null; serve(r.c, r.power, r.spin); }

  if (S.mode === 'intro' || S.mode === 'point') {
    S.pointT += dt;
    if (S.pointT > (S.mode === 'intro' ? 2 : 2.2) && S.after) { const f = S.after; S.after = null; f(); }
  }
  // colpo programmato (swing anticipato): parte quando la pallina arriva
  if (ball.pending && S.mode === 'rally' && ts >= ball.pending.at) { const h = ball.pending; ball.pending = null; strike(h.c, h.o, h.power, h.spin, h.kind === 'back' ? 'fore' : h.kind); }

  if (ball.live) {
    const steps = Math.ceil(dt * 240);
    for (let i = 0; i < steps; i++) {
      evs.length = 0; stepBall(ball, dt / steps, evs);
      for (const e of evs) onEvent(e);
      if (S.mode !== 'rally' && S.mode !== 'point') break;
    }
    // pallina persa dietro al giocatore che non ha colpito
    if (S.mode === 'rally' && Math.abs(ball.p.z) > TL + 2.6) point(ball.bounces >= 1 ? ball.hitter : -ball.hitter, ball.bounces >= 1 ? '' : 'Fuori!');
    if (S.mode === 'point' && (ball.p.y < R + .001 && ball.v.length() < .3)) ball.live = false;
  }
  for (const c of S.comp) { if (c.isAI) updateAI(c, ts); updateCompetitor(c, dt, now); }

  ballMesh.position.copy(ball.p); ballMesh.visible = S.mode !== 'lobby' && S.comp.length > 0;
  const onTable = Math.abs(ball.p.x) < TW && Math.abs(ball.p.z) < TL;
  blob.position.set(ball.p.x, onTable ? TH + .002 : .004, ball.p.z);
  blob.visible = ballMesh.visible && ball.p.y > (onTable ? TH : 0);
  const hgt = ball.p.y - (onTable ? TH : 0); blob.scale.setScalar(1 + hgt * .6); blob.material.opacity = clamp(.45 - hgt * .25, .1, .45);
  trailPos.copyWithin(3, 0, TRAIL * 3 - 3); trailPos[0] = ball.p.x; trailPos[1] = ball.p.y; trailPos[2] = ball.p.z;
  trail.geometry.attributes.position.needsUpdate = true; trail.visible = ball.live;

  // WASD: aggiusta la posizione (A/D a sinistra/destra)
  // anello del tempo per i giocatori umani
  const rc = S.mode === 'rally' && ball.pred && ball.pred.valid ? S.comp.find(k => k.side !== ball.hitter && !k.isAI) : null;
  ringTarget.visible = ringMove.visible = !!rc && !rc.hitDone;
  if (ringTarget.visible) {
    const dtHit = ball.pred.tAbs - .11 - ts;             // tempo che manca al momento giusto per iniziare lo swing
    ringTarget.position.copy(ball.pred.p); ringMove.position.copy(ball.pred.p);
    ringTarget.quaternion.copy(camera.quaternion); ringMove.quaternion.copy(camera.quaternion);
    const sc = 1 + Math.max(0, dtHit) * 3.2; ringMove.scale.setScalar(sc);
    ringMat.color.set(Math.abs(dtHit) < .04 ? 0xffe14d : dtHit < .3 ? 0x35e06b : 0x9be7b0);
    ringMat.opacity = clamp(1.2 - dtHit, .3, .95);
  }
  // feedback del tempo sul colpo appena fatto
  if (S.lastTiming && ts - S.lastTiming.t < .02) {
    const o = S.lastTiming.o, lbl = Math.abs(o) < .035 ? 'PERFETTO!' : o < -.12 ? 'In anticipo' : o > .2 ? 'In ritardo!' : o > .1 ? 'Un po tardi' : 'Bene';
    if (!S.lastTiming.c.isAI) popText(lbl, Math.abs(o) < .035 ? '#ffb020' : '#ffffff');
    S.lastTiming.t = -1;
  }
  // palla infuocata
  ballMesh.material = ball.fire && ball.live ? fireBall : ballMat0;
  if (ball.fire && ball.live) {
    for (let k = 0; k < 2; k++) { const fp = firePts[fireIdx++ % FIRE_N]; fp.life = .35; fp.s.position.copy(ball.p).add(new THREE.Vector3(rnd(-.02, .02), rnd(-.02, .02), rnd(-.02, .02))); fp.s.visible = true; }
  }
  for (const fp of firePts) if (fp.life > 0) { fp.life -= dt; fp.s.scale.setScalar(.4 + fp.life * 3); fp.s.material.opacity = fp.life * 2.2; fp.s.position.y += dt * .3; if (fp.life <= 0) fp.s.visible = false; }
  updateCrowd(now);
  updateCamera(dt, now);
  const split = isSplit();
  divider.style.display = split ? 'block' : 'none';
  if (split) { updateSplitCams(dt); renderSplit(); } else composer.render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
