import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ================= costanti (metri) ================= */
const LANE_W = 1.066, LH = LANE_W / 2, GW = 0.24;
const LANE_NEAR = 0.5, LANE_FAR = -19.4, LANE_LEN = LANE_NEAR - LANE_FAR;
const HEAD_Z = -18.29, PIN_SP = 0.3048, ROW_D = 0.2638;
const BALL_R = 0.109;
// giocatore 1 rosso, 2 blu, 3 giallo, 4 verde (maglietta + palla)
const COLORS = ['#e53935', '#2f7bff', '#facc15', '#22c55e'];
const HAIRS = ['corti', 'lunghi', 'ricci', 'cresta', 'coda', 'calvo'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ================= renderer ================= */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
scene.fog = new THREE.Fog(0xf3c9a0, 40, 260);

/* --- post-processing: bloom morbido + vignetta calda --- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.6, 0.88);
composer.addPass(bloom);
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(.5));
      c.rgb *= mix(1., .72, smoothstep(.35, .85, d));
      c.rgb = mix(c.rgb, c.rgb * vec3(1.04, 1.0, .95), .6);
      gl_FragColor = c; }`
}));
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

/* ================= ambiente: isola al tramonto ================= */
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `varying vec3 vP; void main(){
    float h = vP.y;
    vec3 top = vec3(.16,.42,.86), hor = vec3(1.,.80,.58), low = vec3(.05,.32,.48);
    vec3 c = h > 0. ? mix(hor, top, pow(h, .55)) : mix(hor, low, pow(-h, .35));
    float sun = pow(max(dot(vP, normalize(vec3(.35,.18,-1.))), 0.), 300.);
    gl_FragColor = vec4(c + vec3(1.,.85,.6)*sun*1.5, 1.); }`
}));
scene.add(sky);

// normal map procedurale per le onde (scorre nel tempo)
const waveTex = (() => {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * Math.PI * 2, v = y / N * Math.PI * 2;
    hgt[y * N + x] = Math.sin(u * 3 + v * 2) + .6 * Math.sin(u * 7 - v * 5) + .3 * Math.sin(u * 13 + v * 11) + .2 * Math.sin(v * 17 - u * 4);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N];
    const dy = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x];
    const i = (y * N + x) * 4, n = new THREE.Vector3(-dx, -dy, 2).normalize();
    img.data[i] = (n.x * .5 + .5) * 255; img.data[i + 1] = (n.y * .5 + .5) * 255; img.data[i + 2] = (n.z * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); return t;
})();
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(800, 800),
  new THREE.MeshPhysicalMaterial({ color: 0x0f8fb8, roughness: .08, metalness: .05, normalMap: waveTex, normalScale: new THREE.Vector2(.35, .35), clearcoat: 1 }));
ocean.rotation.x = -Math.PI / 2; ocean.position.y = -1.0; scene.add(ocean);
// battigia: anello di schiuma attorno all'isola
const foam = new THREE.Mesh(new THREE.RingGeometry(33.5, 36, 64),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55 }));
foam.rotation.x = -Math.PI / 2; foam.position.set(0, -0.98, -9); scene.add(foam);
const shallow = new THREE.Mesh(new THREE.RingGeometry(34, 48, 64),
  new THREE.MeshBasicMaterial({ color: 0x5fe0d6, transparent: true, opacity: .35, depthWrite: false }));
shallow.rotation.x = -Math.PI / 2; shallow.position.set(0, -0.99, -9); scene.add(shallow);

// nuvole morbide
const cloudTex = canvasTex(256, 128, (g, w, h) => {
  for (let i = 0; i < 14; i++) {
    const x = 40 + Math.random() * 176, y = 50 + Math.random() * 40, r = 22 + Math.random() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,248,240,.9)'); gr.addColorStop(1, 'rgba(255,240,230,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
});
const clouds = [];
for (let i = 0; i < 14; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: .85 }));
  const a = -Math.PI / 2 + (Math.random() - .5) * 2.6, d = 120 + Math.random() * 100;
  s.position.set(Math.cos(a) * d, 25 + Math.random() * 35, Math.sin(a) * d - 9);
  const sc = 40 + Math.random() * 40; s.scale.set(sc, sc / 2, 1);
  scene.add(s); clouds.push(s);
}

const sand = new THREE.Mesh(new THREE.CircleGeometry(34, 48),
  new THREE.MeshStandardMaterial({ color: 0xf0dcaa, roughness: 1 }));
sand.rotation.x = -Math.PI / 2; sand.position.set(0, -0.55, -9); sand.receiveShadow = true; scene.add(sand);

const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.45, 24),
  new THREE.MeshStandardMaterial({ color: 0x9b6a43, roughness: .8 }));
deck.position.set(0, -0.33, -9); deck.receiveShadow = true; scene.add(deck);

const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a6e8a, 0.55); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2b8, 2.2);
sun.position.set(4, 10, 3); sun.target.position.set(0, 0, -9);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const pinLight = new THREE.PointLight(0xfff4e0, 6, 6, 1.5); pinLight.position.set(0, 1.6, -17.6); scene.add(pinLight);

/* --- pista --- */
const zToV = z => (LANE_NEAR - z) / LANE_LEN;
const laneTex = canvasTex(512, 2048, (g, w, h) => {
  const n = 39, bw = w / n, Y = z => h * (1 - zToV(z));
  for (let i = 0; i < n; i++) {
    g.fillStyle = `hsl(${29 + Math.random() * 6},${50 + Math.random() * 10}%,${60 + Math.random() * 8}%)`;
    g.fillRect(i * bw, 0, bw + 1, h);
    for (let k = 0; k < 70; k++) {
      g.fillStyle = `rgba(110,60,20,${Math.random() * 0.07})`;
      g.fillRect(i * bw + Math.random() * bw, Math.random() * h, 1 + Math.random() * 1.5, 20 + Math.random() * 200);
    }
    g.fillStyle = 'rgba(70,35,10,.35)'; g.fillRect(i * bw, 0, 1, h);
  }
  g.fillStyle = 'rgba(255,240,220,.18)'; g.fillRect(0, 0, w, Y(-17.4)); // pin deck più chiaro
  g.fillStyle = '#7a2d12';
  [5, 10, 15, 20, 25, 30, 35].forEach(b => {
    const x = (b - .5) * bw, y = Y(-4.6 - (1 - Math.abs(b - 20) / 15) * 0.45);
    g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x - bw * .6, y + 10); g.lineTo(x + bw * .6, y + 10); g.closePath(); g.fill();
  });
  [3, 5, 8, 11, 14, 26, 29, 32, 35, 37].forEach(b => { g.beginPath(); g.arc((b - .5) * bw, Y(-2.1), 3, 0, 7); g.fill(); });
  g.fillStyle = '#1b1b1b'; g.fillRect(0, Y(0) - 4, w, 8);
  for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
    const x = w / 2 + ((i - r / 2) * PIN_SP / LANE_W) * w;
    g.beginPath(); g.arc(x, Y(HEAD_Z - r * ROW_D), 5, 0, 7); g.fillStyle = 'rgba(80,30,10,.5)'; g.fill();
  }
});
const lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, LANE_LEN),
  new THREE.MeshPhysicalMaterial({ map: laneTex, roughness: .3, clearcoat: 1, clearcoatRoughness: .06 }));
lane.rotation.x = -Math.PI / 2; lane.position.set(0, 0, (LANE_NEAR + LANE_FAR) / 2); lane.receiveShadow = true; scene.add(lane);

const approach = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.5),
  new THREE.MeshPhysicalMaterial({ color: 0xe2bd8f, roughness: .45, clearcoat: .6 }));
approach.rotation.x = -Math.PI / 2; approach.position.set(0, 0, LANE_NEAR + 2.25); approach.receiveShadow = true; scene.add(approach);

const gutterMat = new THREE.MeshStandardMaterial({ color: 0xc9d2da, metalness: .7, roughness: .3 });
const wallMat = new THREE.MeshPhysicalMaterial({ color: 0x14b8a6, roughness: .35, clearcoat: .8 });
for (const s of [-1, 1]) {
  const gut = new THREE.Mesh(new THREE.BoxGeometry(GW, 0.02, LANE_LEN), gutterMat);
  gut.position.set(s * (LH + GW / 2), -0.08, lane.position.z); gut.receiveShadow = true; scene.add(gut);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, LANE_LEN + 2.2), wallMat);
  wall.position.set(s * (LH + GW + 0.06), 0.06, lane.position.z - 1.1); wall.castShadow = wall.receiveShadow = true; scene.add(wall);
}
// fondo e insegna
const pit = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x10243a, roughness: .9 }));
pit.position.set(0, 0.1, -21.1); scene.add(pit);
const signTex = canvasTex(1024, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, '#0ea5b7'); gr.addColorStop(.5, '#1e6fd9'); gr.addColorStop(1, '#8b5cf6');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.font = 'italic 900 130px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#b4235a'; g.fillText('ISOLA STRIKE', w / 2 + 6, h / 2 + 8);
  g.fillStyle = '#fff7d6'; g.fillText('ISOLA STRIKE', w / 2, h / 2);
});
const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.08), [wallMat, wallMat, wallMat, wallMat,
  new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: .35 }), wallMat]);
sign.position.set(0, 1.05, -19.7); scene.add(sign);

/* --- palme --- */
function palm(x, z, h, lean) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: .8, side: THREE.DoubleSide });
  let p = new THREE.Vector3(0, 0, 0);
  const seg = 7;
  for (let i = 0; i < seg; i++) {
    const t = i / seg, r = 0.16 - t * 0.07;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * .9, r, h / seg + .05, 8), trunkMat);
    const off = Math.pow(t, 1.6) * lean;
    m.position.set(off, p.y + h / seg / 2, 0); m.rotation.z = -lean * 0.25 * t; m.castShadow = true; g.add(m);
    p.y += h / seg;
  }
  const top = new THREE.Vector3(lean, h, 0);
  for (let i = 0; i < 8; i++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.45, 6, 1), leafMat);
    const pos = leaf.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) { const lx = pos.getX(k) + 1.1; pos.setZ(k, -0.18 * lx * lx); pos.setY(k, pos.getY(k) * (1 - lx / 2.4)); }
    leaf.geometry.translate(1.1, 0, 0); leaf.geometry.computeVertexNormals();
    leaf.rotation.set(-Math.PI / 2 + 0.3, 0, 0);
    const holder = new THREE.Group(); holder.add(leaf); holder.rotation.y = i / 8 * Math.PI * 2 + Math.random() * .3;
    holder.position.copy(top); leaf.castShadow = true; g.add(holder);
  }
  g.position.set(x, -0.55, z); g.rotation.y = Math.random() * 6; scene.add(g);
}
[[-4, -4, 5, .8], [4.5, -8, 6, -.9], [-5, -14, 5.5, .6], [5, -17, 4.6, -.5], [-3.6, 2.5, 4.2, .7], [4, 1.5, 5, -.6], [-7, -22, 6, .4], [7.5, -24, 5, -.5]]
  .forEach(a => palm(...a));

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

/* --- birilli --- */
const profile = [[0, 0], [.026, 0], [.034, .012], [.047, .05], [.06, .115], [.059, .15], [.05, .2], [.032, .245], [.022, .275], [.024, .305], [.031, .335], [.03, .36], [.02, .376], [0, .381]]
  .map(([r, y]) => new THREE.Vector2(r, y));
const pinGeo = new THREE.LatheGeometry(profile, 28).translate(0, -0.15, 0);
const pinMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .22, clearcoat: 1, clearcoatRoughness: .05 });
const stripeMat = new THREE.MeshPhysicalMaterial({ color: 0xd61f2c, roughness: .3, clearcoat: 1 });
const stripeGeo = new THREE.TorusGeometry(0.0255, 0.0055, 8, 28);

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
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,30'},${.08 + Math.random() * .18})`;
      g.lineWidth = 4 + Math.random() * 18; g.beginPath();
      let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
      for (let k = 0; k < 4; k++) g.quadraticCurveTo(x += (Math.random() - .5) * 200, y += (Math.random() - .5) * 120, x += (Math.random() - .5) * 160, y += (Math.random() - .5) * 100);
      g.stroke();
    }
  });
  return new THREE.MeshPhysicalMaterial({ map: tex, roughness: .15, clearcoat: 1, clearcoatRoughness: .03, metalness: .05 });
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
  if (e.body.isPin && !crashed) { crashed = true; crash(clamp(ballBody.velocity.length() / 9, .4, 1)); }
});

// effetto hook: la rotazione curva la palla dopo la zona oliata
world.addEventListener('preStep', () => {
  if (!ballInWorld || S.mode !== 'rolling') return;
  const p = ballBody.position, v = ballBody.velocity;
  if (Math.abs(p.x) > LH) { v.x *= 0.92; return; }
  if (p.z < -6 && p.z > HEAD_Z + 0.3 && p.y < BALL_R + 0.03) {
    const k = clamp((-p.z - 6) / 8, 0, 1);
    v.x += S.spin * 1.7 * k * world.dt;
  }
});

/* ================= avatar ================= */
function cleanAvatar(a) {
  a = a && typeof a === 'object' ? a : {};
  const col = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? c : null;
  return { hair: HAIRS.includes(a.hair) ? a.hair : 'corti', hairColor: col(a.hairColor) || '#5a3a22', skin: col(a.skin) || '#f1c27d', baffi: !!a.baffi };
}
function makeAvatar(a, shirt) {
  const g = new THREE.Group();
  const M = (color, r = .7) => new THREE.MeshStandardMaterial({ color, roughness: r });
  const skinM = M(a.skin, .55), shirtM = M(shirt, .75), pantsM = M(0x2b3448, .85), hairM = M(a.hairColor, .9), shoeM = M(0xf4f4f4, .5), dark = M(0x161616, .3);
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  for (const s of [-1, 1]) {
    add(g, new THREE.CapsuleGeometry(.075, .4, 4, 12), pantsM, s * .1, .3, 0);
    add(g, new THREE.BoxGeometry(.13, .07, .24), shoeM, s * .1, .035, -.03);
  }
  add(g, new THREE.CapsuleGeometry(.19, .3, 8, 20), shirtM, 0, .78, 0).scale.set(1, 1, .75);
  add(g, new THREE.CylinderGeometry(.06, .07, .08, 12), skinM, 0, 1.1, 0);
  const arms = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * .25, .98, 0); g.add(piv);
    add(piv, new THREE.SphereGeometry(.075, 14, 10), shirtM);
    add(piv, new THREE.CapsuleGeometry(.058, .34, 4, 12), shirtM, 0, -.2, 0);
    const hand = add(piv, new THREE.SphereGeometry(.065, 16, 12), skinM, 0, -.43, 0);
    arms.push({ piv, hand });
  }
  const head = new THREE.Group(); head.position.y = 1.3; g.add(head);
  add(head, new THREE.SphereGeometry(.19, 32, 24), skinM).scale.set(1, 1.07, 1);
  for (const s of [-1, 1]) {
    add(head, new THREE.SphereGeometry(.042, 12, 10), skinM, s * .185, -.01, .01);
    add(head, new THREE.SphereGeometry(.024, 12, 10), dark, s * .068, .025, -.172).scale.set(1, 1.35, .6);
  }
  add(head, new THREE.SphereGeometry(.032, 12, 10), skinM, 0, -.03, -.19);
  const smile = add(head, new THREE.TorusGeometry(.045, .008, 6, 16, Math.PI), M(0x7a2a2a), 0, -.085, -.168);
  smile.rotation.z = Math.PI; smile.rotation.x = .25;
  if (a.baffi) for (const s of [-1, 1]) {
    const m = add(head, new THREE.CapsuleGeometry(.02, .055, 4, 8), hairM, s * .04, -.068, -.185);
    m.rotation.z = s * 1.25;
  }
  const cap = () => { const m = add(head, new THREE.SphereGeometry(.205, 32, 16, 0, Math.PI * 2, 0, Math.PI * .55), hairM, 0, .01, 0); m.rotation.x = .38; m.scale.set(1, 1.07, 1); return m; };
  switch (a.hair) {
    case 'corti': cap(); break;
    case 'lunghi': cap(); add(head, new THREE.BoxGeometry(.4, .38, .14), hairM, 0, -.12, .1).geometry.translate(0, 0, 0); break;
    case 'ricci':
      cap();
      for (let i = 0; i < 22; i++) {
        const th = Math.random() * Math.PI * 2, ph = Math.random() * 1.1;
        add(head, new THREE.SphereGeometry(.06, 10, 8), hairM, Math.sin(ph) * Math.cos(th) * .2, Math.cos(ph) * .2 + .02, Math.sin(ph) * Math.sin(th) * .2 + .03);
      }
      break;
    case 'cresta':
      for (let i = 0; i < 5; i++) {
        const z = -.12 + i * .065, c = add(head, new THREE.ConeGeometry(.045, .16, 10), hairM, 0, .2 + Math.cos(z * 6) * .02, z);
        c.rotation.x = z * 2.2;
      }
      break;
    case 'coda':
      cap();
      add(head, new THREE.SphereGeometry(.06, 12, 10), hairM, 0, .06, .21);
      add(head, new THREE.CapsuleGeometry(.05, .22, 4, 10), hairM, 0, -.1, .25).rotation.x = .3;
      break;
  }
  g.userData = { arms, head };
  g.visible = false;
  scene.add(g);
  return g;
}
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function swingAngle(t) {
  if (t < .35) return lerp(.9, -1.4, ease(t / .35));
  if (t < .6) return lerp(-1.4, .35, ease((t - .35) / .25));
  return lerp(.35, 1.7, ease(Math.min(1, (t - .6) / .4)));
}
const RELEASE_T = .6;
const _hp = new THREE.Vector3();

/* ================= coriandoli ================= */
const CONF_N = 400;
const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.035, 0.018),
  new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONF_N);
confetti.frustumCulled = false; confetti.visible = false; scene.add(confetti);
const confData = Array.from({ length: CONF_N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3() }));
const confPalette = ['#ffd36e', '#ff7aa8', '#6ee7ff', '#22c55e', '#ffffff', '#8b5cf6'].map(c => new THREE.Color(c));
let confT = -1;
function burstConfetti(strong) {
  confData.forEach((c, i) => {
    c.p.set((Math.random() - .5) * .8, .2 + Math.random() * .3, HEAD_Z - .3 + (Math.random() - .5) * .6);
    const sp = (strong ? 3.5 : 2.4) * (.5 + Math.random());
    c.v.set((Math.random() - .5) * sp, 2 + Math.random() * sp, (Math.random() - .3) * sp);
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
function burst(freq, q, vol, dur) {
  if (!AC) return;
  const t = AC.currentTime, src = AC.createBufferSource(); src.buffer = noise;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(AC.destination); src.start(t, Math.random()); src.stop(t + dur + .05);
}
function crash(i) { burst(1500, .6, .7 * i, .9); burst(3200, 1.5, .4 * i, .5); }
let lastClack = 0;
function clack(i) { const n = performance.now(); if (n - lastClack < 25) return; lastClack = n; burst(2200 + Math.random() * 1500, 4, .25 * i, .12); }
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
const S = { mode: 'lobby', players: [], waiting: [], cur: 0, frame: 0, aimX: 0, spin: 0, kbSpin: 0, rollT: 0, settleT: 0, standingBefore: 10, meter: -1 };
const $ = id => document.getElementById(id);
const emptyFrames = () => Array.from({ length: 10 }, () => []);
const curP = () => S.players[S.cur];

function send(p, o) { try { if (p.conn && p.conn.open) p.conn.send(o); } catch (e) { } }
function broadcast(o) { S.players.concat(S.waiting).forEach(p => send(p, o)); }

function setAvatar(p, a) {
  if (p.model) { scene.remove(p.model); p.model.traverse(o => o.geometry && o.geometry.dispose()); }
  p.avatar = cleanAvatar(a);
  p.model = makeAvatar(p.avatar, p.color);
}
function addPlayer(name, conn, avatar) {
  const all = S.players.concat(S.waiting);
  if (all.length >= 4) { if (conn) conn.send({ t: 'full' }); return null; }
  const used = all.map(p => p.color);
  const color = COLORS.find(c => !used.includes(c));
  const p = { name: (name || 'Giocatore').slice(0, 12), color, conn, frames: emptyFrames() };
  setAvatar(p, avatar);
  (S.mode === 'lobby' ? S.players : S.waiting).push(p);
  send(p, { t: 'welcome', color, name: p.name });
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

function startTurn() {
  S.mode = 'aim'; S.aimX = 0; S.kbSpin = 0; S.meter = -1;
  const p = curP();
  ballMesh.material = ballMats[COLORS.indexOf(p.color)];
  ballMesh.quaternion.identity();
  if (ballInWorld) { world.removeBody(ballBody); ballInWorld = false; }
  S.players.forEach((q, i) => send(q, { t: 'turn', yours: i === S.cur, name: p.name, frame: S.frame + 1 }));
  $('hint').innerHTML = `Tocca a <b style="color:${p.color}">${p.name}</b> · Frame ${S.frame + 1} — tieni premuto, fai lo swing e rilascia`;
  $('hint').style.display = 'block';
  renderScore();
}

// il lancio parte con l'animazione del personaggio; la palla esce al rilascio
function throwBall(power, spin, angle) {
  if (S.mode !== 'aim') return;
  initAudio();
  S.pending = { power: clamp(+power || 0, 0, 1), spin: clamp(+spin || 0, -1, 1), angle: clamp(+angle || 0, -0.05, 0.05) };
  S.mode = 'windup'; S.windT = 0;
  $('meter').style.display = 'none';
  $('hint').style.display = 'none';
}
function launch() {
  const { power, spin, angle } = S.pending;
  S.mode = 'rolling'; S.spin = spin; S.rollT = 0; crashed = false;
  const v = 4.8 + power * 5.7;
  ballBody.position.set(S.aimX, Math.max(BALL_R + 0.003, Math.min(ballMesh.position.y, 0.45)), Math.min(ballMesh.position.z, 0));
  ballBody.quaternion.copy(ballMesh.quaternion);
  ballBody.velocity.set(Math.sin(angle) * v, 0, -Math.cos(angle) * v);
  ballBody.angularVelocity.set(-v / BALL_R, spin * 6, 0);
  world.addBody(ballBody); ballInWorld = true;
}

function updateAvatars(dt, now) {
  const inLobby = S.mode === 'lobby' || S.mode === 'over';
  S.waiting.forEach(p => p.model.visible = false);
  S.players.forEach((p, i) => {
    const m = p.model, u = m.userData, [L, R] = u.arms;
    L.piv.rotation.set(0, 0, 0); R.piv.rotation.set(0, 0, 0);
    if (inLobby) {
      m.visible = true;
      m.position.set((i - (S.players.length - 1) / 2) * .75, Math.abs(Math.sin(now / 300 + i)) * .03, 1.0);
      m.rotation.set(0, Math.PI, 0);
      R.piv.rotation.z = 2.5 + Math.sin(now / 220 + i * 2) * .35; // saluta
      L.piv.rotation.z = -.15;
      u.head.rotation.z = Math.sin(now / 500 + i) * .1;
      return;
    }
    m.visible = i === S.cur;
    if (!m.visible) return;
    u.head.rotation.z = 0;
    m.rotation.set(0, 0, 0);
    const baseX = S.aimX - .25, baseZ = .55;
    if (S.mode === 'aim') {
      m.position.set(baseX, Math.sin(now / 500) * .005, baseZ);
      R.piv.rotation.x = .9; L.piv.rotation.x = .5; L.piv.rotation.z = .3;
    } else {
      const t = Math.min(S.windT || 0, 1);
      const k = ease(clamp((t - .2) / .45, 0, 1));
      m.position.set(baseX, -.12 * k, baseZ - .45 * k);
      m.rotation.x = -.25 * k;
      R.piv.rotation.x = swingAngle(t);
      L.piv.rotation.x = .3; L.piv.rotation.z = -.4 - .6 * k; // braccio sinistro per equilibrio
    }
    // la palla segue la mano destra finché non viene rilasciata
    if (S.mode === 'aim' || S.mode === 'windup') {
      m.updateMatrixWorld(true);
      R.hand.getWorldPosition(_hp);
      ballMesh.position.set(_hp.x, Math.max(BALL_R, _hp.y - .06), _hp.z - .04);
      ballMesh.visible = true;
    }
  });
}

function evaluate() {
  S.mode = 'between';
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
  if (knocked === 10 && wasFull) { text = 'STRIKE!'; jingle([523, 659, 784, 1047]); burstConfetti(true); }
  else if (standing === 0) { text = 'SPARE!'; jingle([523, 784, 1047]); burstConfetti(false); }
  else if (knocked === 0) text = Math.abs(ballBody.position.x) > LH ? 'Canaletta…' : 'Nessun birillo';
  else { text = `${knocked}`; sub = knocked === 1 ? 'birillo' : 'birilli'; }
  banner(text, sub);
  send(p, { t: 'result', text: sub ? `${text} ${sub}` : text, big: text.endsWith('!') });
  renderScore();

  setTimeout(() => {
    if (frameDone) {
      S.cur++;
      if (S.cur >= S.players.length) { S.cur = 0; S.frame++; }
      if (S.frame > 9) return gameOver();
      rackAll();
    } else if (resetAll) rackAll();
    else clearDeck();
    startTurn();
  }, 1700);
}

function gameOver() {
  S.mode = 'over';
  const res = S.players.map(p => ({ p, t: total(p) })).sort((a, b) => b.t - a.t);
  banner(`${res[0].p.name} vince!`, `${res[0].t} punti`);
  broadcast({ t: 'result', text: `Fine! Vince ${res[0].p.name} con ${res[0].t}`, big: true });
  jingle([523, 659, 784, 1047, 784, 1047]);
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
function banner(text, sub) {
  const b = $('banner');
  b.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

/* ================= lobby / rete ================= */
function renderLobby() {
  $('plist').innerHTML = S.players.concat(S.waiting).map(p => `<div class="pl" style="background:${p.color}">${p.name}</div>`).join('')
    || '<div style="opacity:.6">Nessun giocatore ancora</div>';
}
let peer = null, room = '';
function openRoom() {
  if (!window.Peer) { $('net').textContent = 'Rete non disponibile: gioca con la tastiera.'; return; }
  room = String(Math.floor(1000 + Math.random() * 9000));
  peer = new Peer('isolastrike-' + room);
  peer.on('open', () => {
    $('code').textContent = room;
    const url = new URL('controller.html?room=' + room, location.href).href;
    if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').src = q.createDataURL(6, 2); }
    $('net').textContent = location.protocol === 'https:' ? 'Stanza pronta' :
      'Attenzione: per gli iPhone la pagina deve essere su HTTPS (vedi README)';
  });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); openRoom(); }
    else $('net').textContent = 'Errore rete: ' + e.type;
  });
  peer.on('connection', conn => {
    let me = null;
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello' && !me) me = addPlayer(String(m.name || ''), conn, m.avatar);
      else if (m.t === 'avatar' && me) setAvatar(me, m.avatar);
      else if (m.t === 'start') startGame();
      else if (me && me === curP() && S.mode === 'aim') {
        if (m.t === 'aim') S.aimX = clamp(+m.x || 0, -1, 1) * (LH - BALL_R - 0.02);
        else if (m.t === 'throw') throwBall(m.power, m.spin, m.angle);
      }
    });
    conn.on('close', () => {
      if (!me) return;
      me.conn = null;
      if (S.mode === 'lobby') { S.players = S.players.filter(p => p !== me); scene.remove(me.model); renderLobby(); }
      if (S.waiting.includes(me)) { S.waiting = S.waiting.filter(p => p !== me); scene.remove(me.model); }
    });
  });
}
openRoom(); renderLobby();

/* ================= tastiera (test / telecomando TV) ================= */
const keys = {};
addEventListener('keydown', e => {
  initAudio();
  if (keys[e.code]) return; keys[e.code] = true;
  if (S.mode === 'lobby' && (e.code === 'Enter' || e.code === 'NumpadEnter')) startGame();
  if (S.mode === 'aim') {
    if (e.code === 'KeyA' || e.code === 'KeyQ') S.kbSpin = clamp(S.kbSpin - .25, -1, 1);
    if (e.code === 'KeyD' || e.code === 'KeyE') S.kbSpin = clamp(S.kbSpin + .25, -1, 1);
    if ((e.code === 'Space' || e.code === 'Enter') && S.meter < 0) { S.meter = 0; $('meter').style.display = 'block'; }
  }
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if ((e.code === 'Space' || e.code === 'Enter') && S.mode === 'aim' && S.meter >= 0) {
    throwBall(meterValue(), S.kbSpin, 0);
  }
});
const meterValue = () => (1 - Math.cos(S.meter * 3.2)) / 2;

/* ================= loop ================= */
const camPos = new THREE.Vector3(0, 1.6, 3.5), camLook = new THREE.Vector3(0, .2, -18);
const tp = new THREE.Vector3(), tl = new THREE.Vector3();
function updateCamera(dt) {
  const t = performance.now() / 1000;
  if (S.mode === 'lobby' || S.mode === 'over') {
    tp.set(Math.sin(t * .2) * .8, 1.45 + Math.sin(t * .13) * .1, 4.6); tl.set(Math.sin(t * .2) * .2, .55, -10);
  } else if (S.mode === 'aim' || S.mode === 'windup') {
    tp.set(S.aimX + .15, 1.8, 3.0); tl.set(S.aimX * .25, .1, -13);
  } else {
    const bz = clamp(ballBody.position.z, -13.2, 0);
    tp.set(clamp(ballBody.position.x, -.5, .5) * .4, .8, bz + 2.3); tl.set(0, .12, -18.4);
  }
  const k = 1 - Math.exp(-dt * 3.5);
  camPos.lerp(tp, k); camLook.lerp(tl, k);
  camera.position.copy(camPos); camera.lookAt(camLook);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  if (S.mode === 'aim') {
    if (keys.ArrowLeft) S.aimX -= dt * .5;
    if (keys.ArrowRight) S.aimX += dt * .5;
    S.aimX = clamp(S.aimX, -(LH - BALL_R - .02), LH - BALL_R - .02);
    if (S.meter >= 0) { S.meter += dt; $('meter').firstElementChild.style.height = (meterValue() * 232) + 'px'; }
  }
  if (S.mode === 'lobby' || S.mode === 'over') ballMesh.visible = false;
  if (S.mode === 'windup') {
    S.windT += dt;
    updateAvatars(dt, now);
    if (S.windT >= RELEASE_T) launch();
  }
  if (S.mode === 'rolling' && S.windT < 1) S.windT += dt; // follow-through del braccio
  if (S.mode === 'rolling') {
    S.rollT += dt;
    if (ballBody.position.z < HEAD_Z + 0.6 || S.rollT > 10 || (S.rollT > 1.5 && ballBody.velocity.length() < .15)) { S.mode = 'settle'; S.settleT = 0; }
  } else if (S.mode === 'settle') {
    S.settleT += dt;
    if (S.settleT > 2.8) evaluate();
  }

  world.step(1 / 120, dt, 8);

  if (ballInWorld) { ballMesh.position.copy(ballBody.position); ballMesh.quaternion.copy(ballBody.quaternion); }
  for (const p of pins) if (p.active) { p.mesh.position.copy(p.body.position); p.mesh.quaternion.copy(p.body.quaternion); }
  if (rumbleGain) {
    const onLane = ballInWorld && ballBody.position.z > HEAD_Z && ballBody.position.y < BALL_R + .05;
    rumbleGain.gain.value += ((onLane ? Math.min(1, ballBody.velocity.length() / 9) * .35 : 0) - rumbleGain.gain.value) * .2;
  }

  if (S.mode !== 'windup') updateAvatars(dt, now);
  updateConfetti(dt);
  waveTex.offset.set(now * 0.00002, now * 0.000035);
  foam.material.opacity = .4 + Math.sin(now / 900) * .15;
  for (const c of clouds) { c.position.x += dt * .6; if (c.position.x > 230) c.position.x = -230; }

  updateCamera(dt);
  composer.render();
  requestAnimationFrame(loop);
}
rackAll();
requestAnimationFrame(loop);
