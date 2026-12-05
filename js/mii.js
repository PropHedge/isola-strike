// Cartoon characters in the style of console avatars: big round head, simple body,
// round hands, face drawn on a texture with expressions (normal / happy / sad).
// The character faces +z; all parts are separate groups to animate them in code.
import * as THREE from 'three';

export const SKINS = { chiara: '#f8d6bb', ambrata: '#e7b289', olivastra: '#c08a5c', scura: '#80522f' };
export const HAIRS = ['corti', 'spettinati', 'lunghi', 'coda', 'chignon', 'calvo'];

export function cleanAvatar(a) {
  a = a && typeof a === 'object' ? a : {};
  const col = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? c : null;
  return {
    corpo: a.corpo === 'F' ? 'F' : 'M',
    hair: HAIRS.includes(a.hair) ? a.hair : 'corti',
    hairColor: col(a.hairColor) || '#4a2f1c',
    skin: a.skin in SKINS ? a.skin : 'chiara',
    baffi: !!a.baffi
  };
}

const mat = (c, r = .55) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });

// face drawn on the head sphere: the centre of the face is at u=0.25 (direction +z)
function faceTexture(skin, brow, female, res = 1) {
  const c = document.createElement('canvas'); c.width = 1024 * res; c.height = 512 * res;
  const g = c.getContext('2d'); g.scale(res, res);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const draw = expr => {
    const cx = 256, cy = 262;
    g.fillStyle = skin; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = 'rgba(255,110,110,.16)';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 86, cy + 40, 28, 16, 0, 0, 7); g.fill(); }
    // eyebrows
    g.strokeStyle = brow; g.lineWidth = 10; g.lineCap = 'round';
    for (const s of [-1, 1]) {
      const inner = expr === 'sad' ? -12 : expr === 'happy' ? -6 : 0, outer = expr === 'sad' ? 4 : -4;
      g.beginPath(); g.moveTo(cx + s * 28, cy - 58 + inner); g.quadraticCurveTo(cx + s * 54, cy - 70, cx + s * 80, cy - 56 + outer); g.stroke();
    }
    // eyes
    for (const s of [-1, 1]) {
      const ex = cx + s * 55, ey = cy - 16;
      if (expr === 'happy') {
        g.strokeStyle = '#2a1a10'; g.lineWidth = 9; g.beginPath(); g.arc(ex, ey + 10, 17, Math.PI * 1.12, Math.PI * 1.88); g.stroke();
      } else {
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, 18, 25, 0, 0, 7); g.fill();
        g.fillStyle = '#2a1a10'; g.beginPath(); g.ellipse(ex + s * 2, ey + (expr === 'sad' ? 6 : 3), 12, 17, 0, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + s * 2 - 4, ey - 3, 4.5, 0, 7); g.fill();
        if (female) { g.strokeStyle = '#2a1a10'; g.lineWidth = 5; g.beginPath(); g.moveTo(ex + s * 15, ey - 17); g.lineTo(ex + s * 26, ey - 25); g.stroke(); }
      }
    }
    g.fillStyle = 'rgba(120,50,30,.16)'; g.beginPath(); g.ellipse(cx, cy + 22, 11, 7, 0, 0, 7); g.fill();
    // mouth
    if (expr === 'happy') {
      g.fillStyle = '#7a2424'; g.beginPath(); g.moveTo(cx - 36, cy + 54); g.quadraticCurveTo(cx, cy + 112, cx + 36, cy + 54); g.closePath(); g.fill();
      g.fillStyle = '#e66a6a'; g.beginPath(); g.ellipse(cx, cy + 80, 15, 9, 0, 0, 7); g.fill();
    } else if (expr === 'sad') {
      g.strokeStyle = '#7a2a2a'; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - 24, cy + 74); g.quadraticCurveTo(cx, cy + 54, cx + 24, cy + 74); g.stroke();
    } else {
      g.strokeStyle = '#7a2a2a'; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - 26, cy + 58); g.quadraticCurveTo(cx, cy + 76, cx + 26, cy + 58); g.stroke();
    }
    tex.needsUpdate = true;
  };
  draw('normal');
  return { tex, draw };
}

export function makeMii(avatar, shirt, { shadows = true, faceRes = 1, sport = false } = {}) {
  // sport: corpo adulto a grandezza reale (~1,7 m a scala 1), testa piccola, gambe e braccia lunghe
  const HY = sport ? .9 : .42, AL = sport ? .56 : .2;
  const a = cleanAvatar(avatar);
  const skin = SKINS[a.skin];
  const mSkin = mat(skin, .6), mShirt = mat(shirt, .6), mPants = mat(sport ? '#2c3550' : '#39404f', .8), mHair = mat(a.hairColor, .75), mShoe = mat('#f4f4f4', .45);
  const add = (p, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadows; p.add(o); return o; };
  const root = new THREE.Group();
  const F = a.corpo === 'F';

  const legs = [], arms = [];
  const hips = new THREE.Group(); hips.position.y = HY; root.add(hips);
  // cilindro rastremato con estremità arrotondate (arti morbidi, senza "palline" alle giunture)
  const limb = (p, r0, r1, len, m, y0 = 0) => {
    const g = new THREE.Group(); g.position.y = y0; p.add(g);
    add(g, new THREE.CylinderGeometry(r0, r1, len, 16, 1, true), m, 0, -len / 2, 0);
    add(g, new THREE.SphereGeometry(r0, 16, 10), m, 0, 0, 0);
    add(g, new THREE.SphereGeometry(r1, 16, 10), m, 0, -len, 0);
    return g;
  };
  if (sport) {
    const mSock = mat('#ffffff', .7);
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * .095, HY, 0); root.add(piv);
      limb(piv, .082, .062, .42, mPants);                                  // coscia
      const knee = new THREE.Group(); knee.position.y = -.42; piv.add(knee);
      limb(knee, .06, .042, .4, mPants);                                   // gamba
      add(knee, new THREE.CylinderGeometry(.044, .044, .06, 14), mSock, 0, -.4, 0);
      const shoe = add(knee, new THREE.SphereGeometry(.06, 18, 12), mShoe, 0, -.445, .045); shoe.scale.set(.85, .55, 1.75);
      piv.knee = knee; legs.push(piv);
    }
    // bacino e busto con spalle e petto
    add(hips, new THREE.SphereGeometry(.155, 24, 16), mPants, 0, .02, 0).scale.set(1, .7, .7);
    const prof = [[0, -.02], [.14, 0], [.15, .08], [.145, .2], [.165, .34], [.18, .44], [.165, .5], [.11, .55], [.05, .57], [0, .575]].map(([r, y]) => new THREE.Vector2(r, y));
    add(hips, new THREE.LatheGeometry(prof, 32), mShirt, 0, .02, 0).scale.set(F ? .9 : 1, 1, .66);
    add(hips, new THREE.CylinderGeometry(.04, .045, .12, 12), mSkin, 0, .62, 0);   // collo
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * .165, .49, 0); hips.add(piv);
      add(piv, new THREE.SphereGeometry(.058, 16, 12), mShirt, 0, -.02, 0);
      add(piv, new THREE.CylinderGeometry(.056, .05, .13, 16, 1, true), mShirt, 0, -.08, 0);      // manica
      limb(piv, .04, .034, .27, mSkin, -.02);                                                     // braccio
      const elbow = new THREE.Group(); elbow.position.y = -.29; piv.add(elbow);
      limb(elbow, .034, .028, .24, mSkin);                                                        // avambraccio
      const hand = new THREE.Group(); hand.position.y = -.27; elbow.add(hand);
      add(hand, new THREE.SphereGeometry(.04, 14, 10), mSkin, 0, -.01, 0).scale.set(.75, 1.15, .55);
      add(hand, new THREE.CapsuleGeometry(.013, .03, 4, 8), mSkin, s * -.025, .005, .012).rotation.z = s * .6;   // pollice
      arms.push({ piv, elbow, hand });
    }
  } else {
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * .085, HY, 0); root.add(piv);
      add(piv, new THREE.CapsuleGeometry(.068, .2, 6, 12), mPants, 0, -.16, 0);
      add(piv, new THREE.SphereGeometry(.085, 16, 10), mShoe, 0, -.36, .04).scale.set(.85, .55, 1.4);
      legs.push(piv);
    }
    const profile = [[0, 0], [.16, 0], [.205, .06], [.2, .16], [.17, .26], [.11, .33], [.05, .35], [0, .355]].map(([r, y]) => new THREE.Vector2(r, y));
    add(hips, new THREE.LatheGeometry(profile, 32), mShirt, 0, -.04, 0).scale.set(F ? .93 : 1, 1, .82);
    add(hips, new THREE.CylinderGeometry(.168, .162, .06, 32), mPants, 0, -.03, 0).scale.z = .82;   // belt / waist
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * .19, .25, 0); hips.add(piv);
      add(piv, new THREE.SphereGeometry(.058, 12, 10), mShirt);
      add(piv, new THREE.CapsuleGeometry(.048, .2, 6, 10), mShirt, 0, -.14, 0);
      const hand = add(piv, new THREE.SphereGeometry(.06, 16, 12), mSkin, 0, -.29, 0);
      arms.push({ piv, hand });
    }
  }
  const head = new THREE.Group(); head.position.y = sport ? .8 : .56; hips.add(head); if (sport) head.scale.set(.52, .56, .52);
  const face = faceTexture(skin, a.hairColor, a.corpo === 'F', faceRes);
  add(head, new THREE.SphereGeometry(.24, 48, 32), new THREE.MeshStandardMaterial({ map: face.tex, roughness: .6 })).scale.set(1, 1.04, .97);
  for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(.05, 12, 10), mSkin, s * .232, -.01, 0).scale.set(.6, 1, 1);
  if (a.baffi) for (const s of [-1, 1]) { const m = add(head, new THREE.CapsuleGeometry(.024, .06, 4, 8), mHair, s * .036, -.062, .226); m.rotation.z = s * 1.3; }

  const cap = () => { const m = add(head, new THREE.SphereGeometry(.252, 40, 20, 0, Math.PI * 2, 0, Math.PI * .52), mHair, 0, .008, -.012); m.rotation.x = -.45; m.scale.set(1.02, 1.05, 1.02); return m; };
  switch (a.hair) {
    case 'corti': cap(); break;
    case 'spettinati':
      cap();
      for (let i = 0; i < 10; i++) {
        const th = i / 10 * Math.PI * 2, c = add(head, new THREE.ConeGeometry(.055, .13, 10), mHair, Math.cos(th) * .13, .2, Math.sin(th) * .13 - .03);
        c.lookAt(head.position.clone().add(new THREE.Vector3(Math.cos(th) * 3, 4, Math.sin(th) * 3)));
        c.rotateX(Math.PI / 2);
      }
      break;
    case 'lunghi': {
      cap();
      const back = add(head, new THREE.SphereGeometry(.258, 32, 16, Math.PI, Math.PI, 0, Math.PI * .8), mHair, 0, -.05, -.005);
      back.scale.set(1.03, 1.25, 1.05);
      break;
    }
    case 'coda': {
      cap();
      add(head, new THREE.SphereGeometry(.06, 12, 10), mHair, 0, .06, -.25);
      const t = add(head, new THREE.CapsuleGeometry(.055, .2, 6, 10), mHair, 0, -.08, -.29); t.rotation.x = -.35;
      break;
    }
    case 'chignon': cap(); add(head, new THREE.SphereGeometry(.105, 20, 14), mHair, 0, .24, -.1); break;
  }
  let expr = 'normal';
  const setExpr = e => { if (e !== expr) { expr = e; face.draw(e); } };
  return { root, hips, head, arms, legs, setExpr, avatar: a, hipY: HY, handY: sport ? -AL - .06 : -.29 };
}

// neutral pose; called every frame before applying the animation
export function resetPose(m) {
  m.hips.position.set(0, m.hipY || .42, 0); m.hips.rotation.set(0, 0, 0);
  m.head.rotation.set(0, 0, 0);
  for (const a of m.arms) { a.piv.rotation.set(0, 0, 0); if (a.elbow) a.elbow.rotation.set(0, 0, 0); }
  for (const l of m.legs) { l.rotation.set(0, 0, 0); if (l.knee) l.knee.rotation.set(0, 0, 0); }
}
