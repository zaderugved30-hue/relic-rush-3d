import * as THREE from 'three';

export interface ProceduralTextureSet {
  floorAlbedo: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  floorHighRiskAlbedo: THREE.CanvasTexture;
  floorHighRiskRoughness: THREE.CanvasTexture;
  pillarAlbedo: THREE.CanvasTexture;
  pillarBump: THREE.CanvasTexture;
  pillarRoughness: THREE.CanvasTexture;
  curbAlbedo: THREE.CanvasTexture;
  groundAlbedo: THREE.CanvasTexture;
  logAlbedo: THREE.CanvasTexture;
  logBump: THREE.CanvasTexture;
  goldAlbedo: THREE.CanvasTexture;
  goldRoughness: THREE.CanvasTexture;
  fabricAlbedo: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  leatherAlbedo: THREE.CanvasTexture;
  leatherBump: THREE.CanvasTexture;
  bronzeAlbedo: THREE.CanvasTexture;
  bronzeBump: THREE.CanvasTexture;
  bronzeRoughness: THREE.CanvasTexture;
  palmFrondAlbedo: THREE.CanvasTexture;
  fernAlbedo: THREE.CanvasTexture;
  godRayTexture: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  flameSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  dustSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Fast deterministic pseudo-random helper so procedural maps look organic & repeatable
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a misty sunlit rainforest sky/canopy environment map using PMREMGenerator
 * so wet flagstones, tarnished gold relics, leather, and bronze armor catch rich natural reflections.
 */
export function createJungleEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const [c, ctx] = makeCanvas(512, 256);

  // Equirectangular gradient: moody dark-jungle mist with warm amber sun break
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0.0, '#627866');
  skyGrad.addColorStop(0.22, '#9fa888');
  skyGrad.addColorStop(0.42, '#35483b');
  skyGrad.addColorStop(0.54, '#1d2b22');
  skyGrad.addColorStop(0.75, '#131d17');
  skyGrad.addColorStop(1.0, '#0b100d');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 512, 256);

  // Bright golden sun halo piercing the upper-left jungle canopy
  const sunGrad = ctx.createRadialGradient(145, 58, 6, 145, 58, 120);
  sunGrad.addColorStop(0.0, 'rgba(255, 246, 212, 0.95)');
  sunGrad.addColorStop(0.3, 'rgba(255, 214, 138, 0.62)');
  sunGrad.addColorStop(1.0, 'rgba(255, 212, 138, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft canopy silhouette dapple around horizon band
  const rand = mulberry32(4219);
  for (let i = 0; i < 65; i++) {
    const x = rand() * 512;
    const y = 60 + rand() * 80;
    const rx = 14 + rand() * 34;
    const ry = 8 + rand() * 20;
    ctx.fillStyle =
      rand() > 0.45 ? 'rgba(42, 62, 46, 0.42)' : 'rgba(90, 125, 92, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm torch-fire bounce pools low on the horizon for subtle amber speculars
  for (const fx of [95, 415]) {
    const fire = ctx.createRadialGradient(fx, 168, 4, fx, 168, 48);
    fire.addColorStop(0, 'rgba(255, 148, 48, 0.52)');
    fire.addColorStop(1, 'rgba(255, 140, 40, 0)');
    ctx.fillStyle = fire;
    ctx.fillRect(0, 0, 512, 256);
  }

  const equirect = new THREE.CanvasTexture(c);
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return rt;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const rand = mulberry32(1337);

  // 1. Weathered temple flagstones + moss cracks + damp specular puddles (512x512 Color + Bump + Roughness)
  const [floorC, fCtx] = makeCanvas(512, 512);
  const [floorBumpC, fbCtx] = makeCanvas(512, 512);
  const [floorRoughC, frCtx] = makeCanvas(512, 512);

  // Base deep dark earthy mortar
  fCtx.fillStyle = '#121814';
  fCtx.fillRect(0, 0, 512, 512);
  fbCtx.fillStyle = '#080808';
  fbCtx.fillRect(0, 0, 512, 512);
  frCtx.fillStyle = '#f5f5f5'; // mortar is very rough
  frCtx.fillRect(0, 0, 512, 512);

  const rows = 5;
  const cols = 3;
  const rowH = 512 / rows;
  const colW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const subBlocks = c === 1 ? 1 : 2;
      const bw = colW / subBlocks;
      for (let sb = 0; sb < subBlocks; sb++) {
        const x = c * colW + sb * bw + 4;
        const y = r * rowH + 4;
        const w = bw - 8;
        const h = rowH - 8;

        // Darker weathered stone-slate tones with subtle cool/warm mineral variation
        const base = 44 + Math.floor(rand() * 24);
        const warm = Math.floor(rand() * 7);
        const g = fCtx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, `rgb(${base + warm + 4}, ${base + warm + 6}, ${base + 2})`);
        g.addColorStop(1, `rgb(${base - 10}, ${base - 6}, ${base - 8})`);
        fCtx.fillStyle = g;
        fCtx.fillRect(x, y, w, h);

        // High-contrast raised stone face bump
        const bh = 185 + Math.floor(rand() * 55);
        fbCtx.fillStyle = `rgb(${bh},${bh},${bh})`;
        fbCtx.fillRect(x + 2, y + 2, w - 4, h - 4);

        // Mottled stone roughness (weathered slate 0.65-0.90)
        const rv = 165 + Math.floor(rand() * 58);
        frCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        frCtx.fillRect(x + 1, y + 1, w - 2, h - 2);

        // Chiseled inner bevel edge highlight
        fCtx.strokeStyle = 'rgba(182, 178, 152, 0.2)';
        fCtx.lineWidth = 2;
        fCtx.strokeRect(x + 3, y + 3, w - 6, h - 6);

        // Cracks & pitting grain
        for (let i = 0; i < 65; i++) {
          const px = x + rand() * w;
          const py = y + rand() * h;
          const s = 1 + rand() * 3;
          const dark = rand() > 0.45;
          fCtx.fillStyle = dark ? 'rgba(28, 32, 26, 0.22)' : 'rgba(165, 160, 138, 0.14)';
          fCtx.fillRect(px, py, s, s);
          const bv = dark ? 110 : 215;
          fbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
          fbCtx.fillRect(px, py, s, s);
        }

        // Deep carved cracks & weathering fissures (high-contrast bump)
        if (rand() < 0.82) {
          fCtx.strokeStyle = 'rgba(10, 14, 11, 0.88)';
          fCtx.lineWidth = 2.4;
          fbCtx.strokeStyle = '#0c0c0c';
          fbCtx.lineWidth = 4.2;
          const sx = x + rand() * w;
          const sy = y + rand() * (h * 0.35);
          const mx = sx + (rand() - 0.5) * 38;
          const my = sy + 18 + rand() * 24;
          const ex = mx + (rand() - 0.5) * 34;
          const ey = my + 16 + rand() * 24;
          fCtx.beginPath();
          fCtx.moveTo(sx, sy);
          fCtx.lineTo(mx, my);
          fCtx.lineTo(ex, ey);
          fCtx.stroke();
          fbCtx.beginPath();
          fbCtx.moveTo(sx, sy);
          fbCtx.lineTo(mx, my);
          fbCtx.lineTo(ex, ey);
          fbCtx.stroke();
        }
      }
    }
  }

  // Ancient relief-carved center runner strip & weathered bronze lane guides
  for (let c = 1; c < cols; c++) {
    const seamX = c * colW;
    // Deep moss seam
    fCtx.fillStyle = 'rgba(42, 74, 42, 0.78)';
    fCtx.fillRect(seamX - 6, 0, 12, 512);
    // Subtle carved bronze-gold relief line
    fCtx.fillStyle = 'rgba(182, 146, 76, 0.42)';
    fCtx.fillRect(seamX - 2, 0, 4, 512);
    frCtx.fillStyle = 'rgb(110,110,110)';
    frCtx.fillRect(seamX - 2, 0, 4, 512);
  }
  // Center lane carved stone medallion band
  fCtx.strokeStyle = 'rgba(148, 134, 96, 0.28)';
  fCtx.lineWidth = 3;
  const midX = colW * 1.5;
  for (let r = 0; r < rows; r++) {
    const cy = r * rowH + rowH * 0.5;
    fCtx.strokeRect(midX - 42, cy - 28, 84, 56);
    fCtx.strokeRect(midX - 28, cy - 16, 56, 32);
  }

  // Damp moss patches creeping from outer seams
  for (let i = 0; i < 42; i++) {
    const side = rand() > 0.5 ? rand() * 88 : 512 - rand() * 88;
    const my = rand() * 512;
    const rx = 12 + rand() * 34;
    const ry = 8 + rand() * 20;
    const mg = fCtx.createRadialGradient(side, my, 2, side, my, rx);
    mg.addColorStop(0, 'rgba(54, 86, 46, 0.72)');
    mg.addColorStop(1, 'rgba(54, 86, 46, 0)');
    fCtx.fillStyle = mg;
    fCtx.beginPath();
    fCtx.ellipse(side, my, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    fCtx.fill();
  }

  // Damp reflective stone puddles in roughness map (glint softly under sunlight & torches!)
  for (let i = 0; i < 8; i++) {
    const px = 80 + rand() * 352;
    const py = rand() * 512;
    const rx = 26 + rand() * 44;
    const ry = 18 + rand() * 28;
    const pr = frCtx.createRadialGradient(px, py, 4, px, py, rx);
    pr.addColorStop(0, 'rgba(28, 28, 28, 0.92)'); // wet mirror glint
    pr.addColorStop(0.65, 'rgba(72, 72, 72, 0.65)');
    pr.addColorStop(1, 'rgba(180, 180, 180, 0)');
    frCtx.fillStyle = pr;
    frCtx.beginPath();
    frCtx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    frCtx.fill();

    // Darken wet stone slightly in albedo
    const pa = fCtx.createRadialGradient(px, py, 4, px, py, rx);
    pa.addColorStop(0, 'rgba(24, 30, 26, 0.36)');
    pa.addColorStop(1, 'rgba(24, 30, 26, 0)');
    fCtx.fillStyle = pa;
    fCtx.beginPath();
    fCtx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    fCtx.fill();
  }

  // 2. High-Risk crumbling warm amber-and-gold carved bridge stone
  const [hrC, hrCtx] = makeCanvas(512, 512);
  const [hrRoughC, hrrCtx] = makeCanvas(512, 512);
  hrCtx.drawImage(floorC, 0, 0);
  hrrCtx.drawImage(floorRoughC, 0, 0);
  hrCtx.fillStyle = 'rgba(128, 86, 26, 0.24)';
  hrCtx.fillRect(0, 0, 512, 512);
  // Glowing tarnished gold trim edges & inlaid temple chevrons
  hrCtx.fillStyle = 'rgba(218, 162, 54, 0.78)';
  hrCtx.fillRect(0, 0, 16, 512);
  hrCtx.fillRect(496, 0, 16, 512);
  hrrCtx.fillStyle = 'rgb(75,75,75)';
  hrrCtx.fillRect(0, 0, 16, 512);
  hrrCtx.fillRect(496, 0, 16, 512);
  hrCtx.strokeStyle = 'rgba(245, 184, 46, 0.58)';
  hrCtx.lineWidth = 6;
  for (let r = 0; r < 4; r++) {
    const cy = r * 128 + 76;
    hrCtx.beginPath();
    hrCtx.moveTo(190, cy + 28);
    hrCtx.lineTo(256, cy - 16);
    hrCtx.lineTo(322, cy + 28);
    hrCtx.stroke();
  }

  // 3. Darker weathered slate carved ruin pillar & archway texture (Color + high-contrast Bump + Roughness)
  const [pillarC, pCtx] = makeCanvas(512, 512);
  const [pillarBumpC, pbCtx] = makeCanvas(512, 512);
  const [pillarRoughC, prCtx] = makeCanvas(512, 512);

  pCtx.fillStyle = '#181e1a';
  pCtx.fillRect(0, 0, 512, 512);
  pbCtx.fillStyle = '#0e0e0e';
  pbCtx.fillRect(0, 0, 512, 512);
  prCtx.fillStyle = '#ececec';
  prCtx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 64) {
    const tone = 48 + Math.floor(rand() * 24);
    const warm = Math.floor(rand() * 9);
    pCtx.fillStyle = `rgb(${tone + warm}, ${tone + warm + 2}, ${tone - 2})`;
    pCtx.fillRect(6, y + 4, 500, 56);
    pbCtx.fillStyle = '#dcdcdc';
    pbCtx.fillRect(8, y + 6, 496, 52);

    // Subtle carved temple frieze bands every other course
    if (y % 128 === 0) {
      pCtx.strokeStyle = 'rgba(14, 18, 15, 0.88)';
      pCtx.lineWidth = 5;
      pCtx.strokeRect(24, y + 14, 464, 36);
      pbCtx.strokeStyle = '#141414';
      pbCtx.lineWidth = 6;
      pbCtx.strokeRect(24, y + 14, 464, 36);

      for (let x = 40; x < 464; x += 48) {
        pCtx.fillStyle = 'rgba(142, 110, 52, 0.34)';
        pCtx.fillRect(x, y + 22, 26, 20);
        pbCtx.fillStyle = '#f8f8f8';
        pbCtx.fillRect(x + 2, y + 24, 22, 16);
        prCtx.fillStyle = '#7c7c7c';
        prCtx.fillRect(x, y + 22, 26, 20);
      }
    }

    // High-contrast cracks across pillar stone courses
    if (rand() < 0.72) {
      pCtx.strokeStyle = 'rgba(10, 14, 11, 0.82)';
      pCtx.lineWidth = 2;
      pbCtx.strokeStyle = '#0e0e0e';
      pbCtx.lineWidth = 3.5;
      const cx = rand() * 440 + 36;
      pCtx.beginPath();
      pCtx.moveTo(cx, y + 4);
      pCtx.lineTo(cx + (rand() - 0.5) * 44, y + 32);
      pCtx.lineTo(cx + (rand() - 0.5) * 32, y + 60);
      pCtx.stroke();
      pbCtx.beginPath();
      pbCtx.moveTo(cx, y + 4);
      pbCtx.lineTo(cx + (rand() - 0.5) * 44, y + 32);
      pbCtx.lineTo(cx + (rand() - 0.5) * 32, y + 60);
      pbCtx.stroke();
    }

    // Weathering speckles
    for (let i = 0; i < 75; i++) {
      const px = rand() * 512;
      const py = y + rand() * 64;
      pCtx.fillStyle = rand() > 0.45 ? 'rgba(14, 18, 15, 0.42)' : 'rgba(116, 120, 108, 0.16)';
      pCtx.fillRect(px, py, 2 + rand() * 4, 2 + rand() * 4);
    }
  }
  // Vertical creeping damp moss streaks (darker roughness where damp)
  for (let i = 0; i < 32; i++) {
    const mx = rand() * 512;
    const mh = 80 + rand() * 320;
    const mg = pCtx.createLinearGradient(mx, 0, mx, mh);
    mg.addColorStop(0, 'rgba(38, 66, 36, 0.82)');
    mg.addColorStop(1, 'rgba(38, 66, 36, 0)');
    pCtx.fillStyle = mg;
    pCtx.fillRect(mx, 0, 12 + rand() * 24, mh);

    const rg = prCtx.createLinearGradient(mx, 0, mx, mh);
    rg.addColorStop(0, 'rgba(65, 65, 65, 0.8)');
    rg.addColorStop(1, 'rgba(180, 180, 180, 0)');
    prCtx.fillStyle = rg;
    prCtx.fillRect(mx, 0, 12 + rand() * 24, mh);
  }

  // 4. Curb dark weathered stone-slate texture
  const [curbC, cuCtx] = makeCanvas(256, 256);
  cuCtx.fillStyle = '#2a322c';
  cuCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const v = 34 + Math.floor(rand() * 34);
    cuCtx.fillStyle = `rgba(${v + 2}, ${v + 5}, ${v + 2}, 0.6)`;
    cuCtx.fillRect(rand() * 256, rand() * 256, 4 + rand() * 14, 3 + rand() * 10);
  }
  for (let i = 0; i < 18; i++) {
    cuCtx.fillStyle = 'rgba(52, 82, 42, 0.48)';
    cuCtx.beginPath();
    cuCtx.ellipse(rand() * 256, rand() * 256, 16 + rand() * 28, 10 + rand() * 16, 0, 0, Math.PI * 2);
    cuCtx.fill();
  }

  // 5. Jungle floor leaf litter & damp mossy soil
  const [groundC, grCtx] = makeCanvas(512, 512);
  grCtx.fillStyle = '#2d3b29';
  grCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 180; i++) {
    const gx = rand() * 512;
    const gy = rand() * 512;
    const r = 12 + rand() * 34;
    const gg = grCtx.createRadialGradient(gx, gy, 2, gx, gy, r);
    gg.addColorStop(0, rand() > 0.45 ? 'rgba(66, 86, 48, 0.6)' : 'rgba(52, 44, 32, 0.55)');
    gg.addColorStop(1, 'rgba(45, 59, 41, 0)');
    grCtx.fillStyle = gg;
    grCtx.beginPath();
    grCtx.arc(gx, gy, r, 0, Math.PI * 2);
    grCtx.fill();
  }
  for (let i = 0; i < 240; i++) {
    grCtx.fillStyle = rand() > 0.5 ? 'rgba(92, 68, 42, 0.45)' : 'rgba(84, 104, 52, 0.4)';
    grCtx.beginPath();
    grCtx.ellipse(rand() * 512, rand() * 512, 4 + rand() * 6, 2 + rand() * 3, rand() * Math.PI, 0, Math.PI * 2);
    grCtx.fill();
  }

  // 6. Rough mossy bark texture (Color + Bump)
  const [logC, lCtx] = makeCanvas(512, 256);
  const [logBumpC, lbCtx] = makeCanvas(512, 256);
  lCtx.fillStyle = '#473628';
  lCtx.fillRect(0, 0, 512, 256);
  lbCtx.fillStyle = '#808080';
  lbCtx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 5) {
    const dark = rand() > 0.42;
    lCtx.fillStyle = dark ? 'rgba(30, 22, 16, 0.62)' : 'rgba(104, 78, 52, 0.42)';
    lCtx.fillRect(0, y, 512, 2 + rand() * 4);
    lbCtx.fillStyle = dark ? '#383838' : '#cfcfcf';
    lbCtx.fillRect(0, y, 512, 2 + rand() * 3);
  }
  for (let i = 0; i < 38; i++) {
    lCtx.fillStyle = 'rgba(60, 92, 44, 0.58)';
    lCtx.beginPath();
    lCtx.ellipse(rand() * 512, rand() * 256, 18 + rand() * 36, 8 + rand() * 14, 0, 0, Math.PI * 2);
    lCtx.fill();
  }

  // 7. Tarnished embossed ancient gold (relics/coins/armillary trims)
  const [goldC, goCtx] = makeCanvas(256, 256);
  const [goldRoughC, gorCtx] = makeCanvas(256, 256);
  goCtx.fillStyle = '#d4a342';
  goCtx.fillRect(0, 0, 256, 256);
  gorCtx.fillStyle = '#424242'; // shiny gold ~0.26
  gorCtx.fillRect(0, 0, 256, 256);
  // Concentric embossed ring & patina grooves
  goCtx.strokeStyle = '#75531a';
  goCtx.lineWidth = 8;
  goCtx.beginPath();
  goCtx.arc(128, 128, 96, 0, Math.PI * 2);
  goCtx.stroke();
  gorCtx.strokeStyle = '#9e9e9e';
  gorCtx.lineWidth = 8;
  gorCtx.beginPath();
  gorCtx.arc(128, 128, 96, 0, Math.PI * 2);
  gorCtx.stroke();
  goCtx.strokeStyle = '#f2cc6c';
  goCtx.lineWidth = 4;
  goCtx.beginPath();
  goCtx.arc(128, 128, 72, 0, Math.PI * 2);
  goCtx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    goCtx.fillStyle = '#6d4c17';
    goCtx.beginPath();
    goCtx.arc(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84, 5, 0, Math.PI * 2);
    goCtx.fill();
  }

  // 8. Woven adventurer fabric (Color + Bump)
  const [fabC, faCtx] = makeCanvas(256, 256);
  const [fabBumpC, fabCtx] = makeCanvas(256, 256);
  faCtx.fillStyle = '#d8d0c0';
  faCtx.fillRect(0, 0, 256, 256);
  fabCtx.fillStyle = '#808080';
  fabCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 6) {
    faCtx.fillStyle = y % 12 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)';
    faCtx.fillRect(0, y, 256, 3);
    fabCtx.fillStyle = y % 12 === 0 ? '#686868' : '#a8a8a8';
    fabCtx.fillRect(0, y, 256, 3);
  }
  for (let x = 0; x < 256; x += 6) {
    faCtx.fillStyle = x % 12 === 0 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)';
    faCtx.fillRect(x, 0, 3, 256);
    fabCtx.fillStyle = x % 12 === 0 ? '#707070' : '#9c9c9c';
    fabCtx.fillRect(x, 0, 3, 256);
  }

  // 9. Full-grain weathered leather (Color + Bump)
  const [leaC, leCtx] = makeCanvas(256, 256);
  const [leaBumpC, lebCtx] = makeCanvas(256, 256);
  leCtx.fillStyle = '#6c4223';
  leCtx.fillRect(0, 0, 256, 256);
  lebCtx.fillStyle = '#848484';
  lebCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const lx = rand() * 256;
    const ly = rand() * 256;
    const r = 1 + rand() * 3.5;
    const dark = rand() > 0.45;
    leCtx.fillStyle = dark ? 'rgba(42, 22, 10, 0.25)' : 'rgba(148, 96, 52, 0.18)';
    leCtx.beginPath();
    leCtx.arc(lx, ly, r, 0, Math.PI * 2);
    leCtx.fill();
    lebCtx.fillStyle = dark ? '#5a5a5a' : '#b2b2b2';
    lebCtx.beginPath();
    lebCtx.arc(lx, ly, r, 0, Math.PI * 2);
    lebCtx.fill();
  }

  // 10. Hammered ancient bronze armor (Color + Bump + Roughness)
  const [brC, brCtx] = makeCanvas(256, 256);
  const [brBumpC, brbCtx] = makeCanvas(256, 256);
  const [brRoughC, brrCtx] = makeCanvas(256, 256);
  brCtx.fillStyle = '#a87834';
  brCtx.fillRect(0, 0, 256, 256);
  brbCtx.fillStyle = '#8a8a8a';
  brbCtx.fillRect(0, 0, 256, 256);
  brrCtx.fillStyle = '#707070';
  brrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 12;
    const d = brbCtx.createRadialGradient(x, y, 1, x, y, r);
    d.addColorStop(0, '#585858');
    d.addColorStop(1, '#a8a8a8');
    brbCtx.fillStyle = d;
    brbCtx.beginPath();
    brbCtx.arc(x, y, r, 0, Math.PI * 2);
    brbCtx.fill();
    // Subtle verdigris oxidation
    if (rand() < 0.25) {
      brCtx.fillStyle = 'rgba(54, 108, 88, 0.24)';
      brCtx.beginPath();
      brCtx.arc(x, y, r * 0.65, 0, Math.PI * 2);
      brCtx.fill();
      brrCtx.fillStyle = 'rgba(185, 185, 185, 0.55)';
      brrCtx.beginPath();
      brrCtx.arc(x, y, r * 0.65, 0, Math.PI * 2);
      brrCtx.fill();
    }
  }

  // 11. Alpha-cutout curved tropical palm frond texture
  const [palmC, paCtx] = makeCanvas(256, 512);
  paCtx.clearRect(0, 0, 256, 512);
  // Central stem
  paCtx.strokeStyle = '#3c592d';
  paCtx.lineWidth = 8;
  paCtx.beginPath();
  paCtx.moveTo(128, 510);
  paCtx.quadraticCurveTo(128, 250, 128, 18);
  paCtx.stroke();
  // Feather leaflets
  for (let y = 44; y < 485; y += 17) {
    const t = 1 - Math.abs(y - 250) / 255;
    const span = 24 + t * 102;
    for (const side of [-1, 1]) {
      const lg = paCtx.createLinearGradient(128, y, 128 + side * span, y - 16);
      lg.addColorStop(0, '#36582a');
      lg.addColorStop(0.6, '#4b7335');
      lg.addColorStop(1, '#688c42');
      paCtx.fillStyle = lg;
      paCtx.beginPath();
      paCtx.moveTo(128, y + 4);
      paCtx.quadraticCurveTo(128 + side * span * 0.55, y - 22, 128 + side * span, y - 6);
      paCtx.quadraticCurveTo(128 + side * span * 0.55, y - 2, 128, y - 5);
      paCtx.closePath();
      paCtx.fill();
    }
  }

  // 12. Alpha-cutout lush jungle fern cluster frond texture
  const [fernC, feCtx] = makeCanvas(256, 256);
  feCtx.clearRect(0, 0, 256, 256);
  feCtx.strokeStyle = '#314f26';
  feCtx.lineWidth = 4;
  feCtx.beginPath();
  feCtx.moveTo(128, 254);
  feCtx.lineTo(128, 14);
  feCtx.stroke();
  for (let y = 26; y < 236; y += 14) {
    const t = (y - 14) / 240;
    const span = (1 - t * 0.4) * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) * 96 + 10;
    for (const side of [-1, 1]) {
      feCtx.fillStyle = side < 0 ? '#3f6b2f' : '#4a7a36';
      feCtx.beginPath();
      feCtx.moveTo(128, y);
      feCtx.quadraticCurveTo(128 + side * span * 0.55, y - 10, 128 + side * span, y - 2);
      feCtx.quadraticCurveTo(128 + side * span * 0.5, y + 5, 128, y + 5);
      feCtx.closePath();
      feCtx.fill();
    }
  }

  // 13. Soft golden volumetric god-ray shaft gradient
  const [rayC, raCtx] = makeCanvas(128, 256);
  const rv = raCtx.createLinearGradient(0, 0, 0, 256);
  rv.addColorStop(0.0, 'rgba(255, 224, 152, 0.34)');
  rv.addColorStop(0.35, 'rgba(255, 212, 138, 0.16)');
  rv.addColorStop(0.85, 'rgba(255, 212, 138, 0.03)');
  rv.addColorStop(1.0, 'rgba(255, 212, 138, 0)');
  raCtx.fillStyle = rv;
  raCtx.fillRect(0, 0, 128, 256);
  // Soft horizontal feathering mask using destination-in
  raCtx.globalCompositeOperation = 'destination-in';
  const rh = raCtx.createLinearGradient(0, 0, 128, 0);
  rh.addColorStop(0.0, 'rgba(0,0,0,0)');
  rh.addColorStop(0.5, 'rgba(0,0,0,1)');
  rh.addColorStop(1.0, 'rgba(0,0,0,0)');
  raCtx.fillStyle = rh;
  raCtx.fillRect(0, 0, 128, 256);
  raCtx.globalCompositeOperation = 'source-over';

  // 14. Soft contact shadow, flame sprite, spark sprite, dust mote sprite
  const [shadowC, sCtx] = makeCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  sGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);

  const [flameC, flCtx] = makeCanvas(128, 128);
  const flGrad = flCtx.createRadialGradient(64, 78, 4, 64, 66, 52);
  flGrad.addColorStop(0, 'rgba(255, 250, 210, 1)');
  flGrad.addColorStop(0.32, 'rgba(255, 178, 48, 0.94)');
  flGrad.addColorStop(0.68, 'rgba(235, 86, 18, 0.46)');
  flGrad.addColorStop(1, 'rgba(180, 40, 10, 0)');
  flCtx.fillStyle = flGrad;
  flCtx.fillRect(0, 0, 128, 128);

  const [sparkC, spCtx] = makeCanvas(64, 64);
  const spGrad = spCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  spGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  spGrad.addColorStop(0.4, 'rgba(255, 255, 255, 0.65)');
  spGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 64, 64);

  const [dustC, duCtx] = makeCanvas(64, 64);
  const duGrad = duCtx.createRadialGradient(32, 32, 1, 32, 32, 28);
  duGrad.addColorStop(0, 'rgba(255, 232, 178, 0.95)');
  duGrad.addColorStop(0.5, 'rgba(255, 210, 132, 0.35)');
  duGrad.addColorStop(1, 'rgba(255, 210, 132, 0)');
  duCtx.fillStyle = duGrad;
  duCtx.fillRect(0, 0, 64, 64);

  const floorAlbedo = configureTexture(floorC, true, maxAnisotropy, 1, 2);
  const floorBump = configureTexture(floorBumpC, false, maxAnisotropy, 1, 2);
  const floorRoughness = configureTexture(floorRoughC, false, maxAnisotropy, 1, 2);
  const floorHighRiskAlbedo = configureTexture(hrC, true, maxAnisotropy, 1, 2);
  const floorHighRiskRoughness = configureTexture(hrRoughC, false, maxAnisotropy, 1, 2);
  const pillarAlbedo = configureTexture(pillarC, true, maxAnisotropy, 1, 2);
  const pillarBump = configureTexture(pillarBumpC, false, maxAnisotropy, 1, 2);
  const pillarRoughness = configureTexture(pillarRoughC, false, maxAnisotropy, 1, 2);
  const curbAlbedo = configureTexture(curbC, true, maxAnisotropy, 1, 3);
  const groundAlbedo = configureTexture(groundC, true, maxAnisotropy, 2, 2);
  const logAlbedo = configureTexture(logC, true, maxAnisotropy, 1, 1);
  const logBump = configureTexture(logBumpC, false, maxAnisotropy, 1, 1);
  const goldAlbedo = configureTexture(goldC, true, maxAnisotropy, 1, 1);
  const goldRoughness = configureTexture(goldRoughC, false, maxAnisotropy, 1, 1);
  const fabricAlbedo = configureTexture(fabC, true, maxAnisotropy, 2, 2);
  const fabricBump = configureTexture(fabBumpC, false, maxAnisotropy, 2, 2);
  const leatherAlbedo = configureTexture(leaC, true, maxAnisotropy, 1, 1);
  const leatherBump = configureTexture(leaBumpC, false, maxAnisotropy, 1, 1);
  const bronzeAlbedo = configureTexture(brC, true, maxAnisotropy, 1, 1);
  const bronzeBump = configureTexture(brBumpC, false, maxAnisotropy, 1, 1);
  const bronzeRoughness = configureTexture(brRoughC, false, maxAnisotropy, 1, 1);
  const palmFrondAlbedo = configureTexture(palmC, true, maxAnisotropy, 1, 1, true);
  const fernAlbedo = configureTexture(fernC, true, maxAnisotropy, 1, 1, true);
  const godRayTexture = configureTexture(rayC, true, 1, 1, 1, true);
  const contactShadow = configureTexture(shadowC, true, 1, 1, 1, true);
  const flameSprite = configureTexture(flameC, true, 1, 1, 1, true);
  const sparkSprite = configureTexture(sparkC, true, 1, 1, 1, true);
  const dustSprite = configureTexture(dustC, true, 1, 1, 1, true);

  const all: THREE.CanvasTexture[] = [
    floorAlbedo,
    floorBump,
    floorRoughness,
    floorHighRiskAlbedo,
    floorHighRiskRoughness,
    pillarAlbedo,
    pillarBump,
    pillarRoughness,
    curbAlbedo,
    groundAlbedo,
    logAlbedo,
    logBump,
    goldAlbedo,
    goldRoughness,
    fabricAlbedo,
    fabricBump,
    leatherAlbedo,
    leatherBump,
    bronzeAlbedo,
    bronzeBump,
    bronzeRoughness,
    palmFrondAlbedo,
    fernAlbedo,
    godRayTexture,
    contactShadow,
    flameSprite,
    sparkSprite,
    dustSprite,
  ];

  return {
    floorAlbedo,
    floorBump,
    floorRoughness,
    floorHighRiskAlbedo,
    floorHighRiskRoughness,
    pillarAlbedo,
    pillarBump,
    pillarRoughness,
    curbAlbedo,
    groundAlbedo,
    logAlbedo,
    logBump,
    goldAlbedo,
    goldRoughness,
    fabricAlbedo,
    fabricBump,
    leatherAlbedo,
    leatherBump,
    bronzeAlbedo,
    bronzeBump,
    bronzeRoughness,
    palmFrondAlbedo,
    fernAlbedo,
    godRayTexture,
    contactShadow,
    flameSprite,
    sparkSprite,
    dustSprite,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
