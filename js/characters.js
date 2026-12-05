// 3D characters (Quaternius, CC0) dressed in code: T-shirt in the player's colour, shorts, shoes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const cache = {};
const load = u => cache[u] ??= loader.loadAsync('assets/' + u);
const tex = u => cache[u] ??= texLoader.loadAsync('assets/' + u).then(t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t; });

export const HAIRS = {           // id -> glTF file (null = bald)
  corti: 'Hair_SimpleParted', rasati: 'Hair_Buzzed', lunghi: 'Hair_Long', chignon: 'Hair_Buns', calvo: null
};
export const SKINS = {           // id -> [base texture, tint]
  chiara: ['Ligh', '#ffffff'], ambrata: ['Ligh', '#e8c39e'], olivastra: ['Dark', '#ffffff'], scura: ['Dark', '#9a7058']
};
const SKIN_TEX = { M: { Ligh: 'T_Superhero_Male_Ligh.png', Dark: 'T_Superhero_Male_Dark.png' }, F: { Ligh: 'T_Superhero_Female_Light_BaseColor.png', Dark: 'T_Superhero_Female_Dark_BaseColor.png' } };

let ANIMS = null;
export async function preload() {
  const [a] = await Promise.all([load('anims.glb'), load('chars/Superhero_Male_FullBody.gltf'), load('chars/Superhero_Female_FullBody.gltf')]);
  ANIMS = {};
  for (const c of a.animations) {
    // remove root motion: the game decides where the character is
    c.tracks = c.tracks.filter(t => !/^root\.position/.test(t.name));
    ANIMS[c.name] = c;
  }
}

export function cleanAvatar(a) {
  a = a && typeof a === 'object' ? a : {};
  const col = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? c : null;
  return {
    corpo: a.corpo === 'F' ? 'F' : 'M',
    hair: a.hair in HAIRS ? a.hair : 'corti',
    hairColor: col(a.hairColor) || '#4a2f1c',
    skin: a.skin in SKINS ? a.skin : 'chiara',
    baffi: !!a.baffi
  };
}

// shader: colour by body region in the T-pose (character 1.81 m tall, facing +z)
function dress(mat, shirt) {
  mat.userData.shirt = new THREE.Color(shirt);
  mat.onBeforeCompile = sh => {
    sh.uniforms.uShirt = { value: mat.userData.shirt };
    sh.vertexShader = 'varying vec3 vBind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    sh.fragmentShader = 'varying vec3 vBind;\nuniform vec3 uShirt;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        float y = vBind.y, ax = abs(vBind.x);
        bool shirt = (y > 0.90 && y < 1.47 && ax < 0.36) || (ax > 0.15 && ax < 0.36 && y < 1.56 && y > 1.30);
        bool shorts = y > 0.56 && y <= 0.96 && ax < 0.3;
        bool shoes = y < 0.13;
        float stripe = step(0.92, fract(y * 9.0)) * 0.15;
        if (shirt) diffuseColor.rgb = uShirt * (0.85 + 0.15 * smoothstep(0.9, 1.4, y)) * (1.0 - stripe * step(1.0, 0.0));
        else if (shorts) diffuseColor.rgb = vec3(0.93, 0.93, 0.95) * mix(0.8, 1.0, smoothstep(0.56, 0.9, y));
        else if (shoes) diffuseColor.rgb = vec3(0.95);
        if (shoes && y < 0.03) diffuseColor.rgb = uShirt;
      }`);
  };
  mat.customProgramCacheKey = () => 'dress';
}

export async function makeCharacter(avatar, shirt) {
  const a = cleanAvatar(avatar);
  const src = await load(a.corpo === 'F' ? 'chars/Superhero_Female_FullBody.gltf' : 'chars/Superhero_Male_FullBody.gltf');
  const root = SkeletonUtils.clone(src.scene);
  const [texKey, tint] = SKINS[a.skin];
  const skinTex = await tex('chars/' + SKIN_TEX[a.corpo][texKey]);
  let head = null, handR = null, handL = null;
  root.traverse(o => {
    if (o.isBone) { if (o.name === 'Head') head = o; if (o.name === 'hand_r') handR = o; if (o.name === 'hand_l') handL = o; }
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
    const m = o.material.clone();
    if (/Superhero/.test(m.name)) { m.map = skinTex; m.color.set(tint); dress(m, shirt); }
    if (/Hair/.test(m.name)) { m.map = null; m.color.set(a.hairColor); }   // built-in eyebrows
    m.roughness = .7; m.metalness = 0;
    o.material = m;
  });
  // hair and beard: static meshes in the T-pose, attached to the head bone
  root.updateMatrixWorld(true);
  const parts = [];
  if (HAIRS[a.hair]) parts.push(HAIRS[a.hair] === 'Hair_Buzzed' && a.corpo === 'F' ? 'Hair_BuzzedFemale' : HAIRS[a.hair]);
  if (a.baffi) parts.push('Hair_Beard');
  for (const p of parts) {
    const g = await load('chars/' + p + '.gltf');
    const h = g.scene.clone(true);
    h.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshStandardMaterial({ color: a.hairColor, roughness: .85 }); o.castShadow = true; } });
    root.add(h); root.updateMatrixWorld(true);
    head.attach(h);
  }
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  const play = (name, { fade = .25, loop = true, speed = 1 } = {}) => {
    const clip = ANIMS[name]; if (!clip) return null;
    const act = actions[name] ??= mixer.clipAction(clip);
    act.reset(); act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); act.clampWhenFinished = !loop; act.timeScale = speed;
    for (const k in actions) if (k !== name && actions[k].isRunning()) actions[k].fadeOut(fade);
    act.fadeIn(fade).play();
    return act;
  };
  play('Idle_Loop', { fade: 0 });
  const bones = {};
  root.traverse(o => { if (o.isBone) bones[o.name] = o; });
  return { root, mixer, play, bones, head, handR, handL, avatar: a };
}
