import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  tileFloorMap: THREE.CanvasTexture;
  wornMetalMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  glowDisc: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const textures: THREE.CanvasTexture[] = [];

  const register = (canvas: HTMLCanvasElement, isColor: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    textures.push(tex);
    return tex;
  };

  // Asphalt road texture with fine aggregate & subtle weathering cracks
  const [asphaltCanvas, aCtx] = makeCanvas(512);
  aCtx.fillStyle = '#2c2f34';
  aCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 34 + Math.floor(Math.random() * 34);
    aCtx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    aCtx.fillRect(x, y, 2, 2);
  }
  aCtx.strokeStyle = 'rgba(20, 22, 25, 0.55)';
  aCtx.lineWidth = 2;
  for (let c = 0; c < 6; c++) {
    let cx = Math.random() * 512;
    let cy = Math.random() * 512;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (Math.random() - 0.5) * 45;
      cy += (Math.random() - 0.5) * 45;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }
  const asphaltMap = register(asphaltCanvas, true, 16, 16);

  // Asphalt bump
  const [aBumpCanvas, abCtx] = makeCanvas(256);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 90 + Math.floor(Math.random() * 76);
    abCtx.fillStyle = `rgb(${v},${v},${v})`;
    abCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphaltBump = register(aBumpCanvas, false, 16, 16);

  // Sidewalk concrete paving slabs
  const [swCanvas, swCtx] = makeCanvas(256);
  swCtx.fillStyle = '#7e796e';
  swCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const v = 105 + Math.floor(Math.random() * 38);
    swCtx.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
    swCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  swCtx.strokeStyle = '#534f47';
  swCtx.lineWidth = 3;
  for (let k = 0; k <= 256; k += 64) {
    swCtx.beginPath();
    swCtx.moveTo(k, 0);
    swCtx.lineTo(k, 256);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.moveTo(0, k);
    swCtx.lineTo(256, k);
    swCtx.stroke();
  }
  const sidewalkMap = register(swCanvas, true, 14, 14);

  // Plaster masonry bump map
  const [plasterCanvas, pCtx] = makeCanvas(256);
  pCtx.fillStyle = '#888888';
  pCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const v = 100 + Math.floor(Math.random() * 55);
    pCtx.fillStyle = `rgb(${v},${v},${v})`;
    pCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const plasterBump = register(plasterCanvas, false, 3, 2);

  // Wood plank texture for barricades & furniture
  const [woodCanvas, wCtx] = makeCanvas(256);
  wCtx.fillStyle = '#8a603b';
  wCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 64;
    const tone = 115 + (row % 2) * 18;
    wCtx.fillStyle = `rgb(${tone + 20},${tone - 12},${tone - 45})`;
    wCtx.fillRect(0, y0 + 2, 256, 60);
    wCtx.strokeStyle = 'rgba(42, 26, 12, 0.35)';
    wCtx.lineWidth = 1.5;
    for (let g = 0; g < 16; g++) {
      wCtx.beginPath();
      const gy = y0 + 4 + Math.random() * 54;
      wCtx.moveTo(0, gy);
      wCtx.bezierCurveTo(85, gy + (Math.random() - 0.5) * 6, 170, gy + (Math.random() - 0.5) * 6, 256, gy);
      wCtx.stroke();
    }
    wCtx.fillStyle = '#332012';
    wCtx.fillRect(0, y0, 256, 3);
  }
  const woodMap = register(woodCanvas, true, 1, 1);

  // Interior floor ceramic tiles (warm muted stone checkerboard)
  const [tileCanvas, tCtx] = makeCanvas(256);
  tCtx.fillStyle = '#7e7363';
  tCtx.fillRect(0, 0, 256, 256);
  const step = 64;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const alt = (r + c) % 2 === 0;
      tCtx.fillStyle = alt ? '#8d8272' : '#73685a';
      tCtx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
      for (let s = 0; s < 35; s++) {
        const px = c * step + 3 + Math.random() * (step - 6);
        const py = r * step + 3 + Math.random() * (step - 6);
        const v = alt ? 125 : 100;
        const delta = Math.floor((Math.random() - 0.5) * 20);
        tCtx.fillStyle = `rgb(${v + delta},${v - 8 + delta},${v - 18 + delta})`;
        tCtx.fillRect(px, py, 2, 2);
      }
    }
  }
  tCtx.strokeStyle = '#4f473d';
  tCtx.lineWidth = 3;
  for (let k = 0; k <= 256; k += step) {
    tCtx.beginPath();
    tCtx.moveTo(k, 0);
    tCtx.lineTo(k, 256);
    tCtx.stroke();
    tCtx.beginPath();
    tCtx.moveTo(0, k);
    tCtx.lineTo(256, k);
    tCtx.stroke();
  }
  const tileFloorMap = register(tileCanvas, true, 4, 4);

  // Worn oxidized & scratched gunmetal texture (for worn modern weapons)
  const [wmCanvas, wmCtx] = makeCanvas(256);
  wmCtx.fillStyle = '#3b3c3a';
  wmCtx.fillRect(0, 0, 256, 256);
  // Subtle rust/patina blotches
  for (let i = 0; i < 160; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rad = 4 + Math.random() * 14;
    wmCtx.fillStyle = Math.random() > 0.45 ? 'rgba(98, 62, 38, 0.24)' : 'rgba(130, 134, 136, 0.14)';
    wmCtx.beginPath();
    wmCtx.arc(rx, ry, rad, 0, Math.PI * 2);
    wmCtx.fill();
  }
  // Fine metallic edge wear & scratches
  wmCtx.strokeStyle = 'rgba(195, 198, 202, 0.35)';
  wmCtx.lineWidth = 1;
  for (let i = 0; i < 95; i++) {
    const x1 = Math.random() * 256;
    const y1 = Math.random() * 256;
    const len = 8 + Math.random() * 28;
    const ang = (Math.random() - 0.5) * 0.5;
    wmCtx.beginPath();
    wmCtx.moveTo(x1, y1);
    wmCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    wmCtx.stroke();
  }
  const wornMetalMap = register(wmCanvas, true, 1, 1);

  // Soft radial contact shadow
  const [csCanvas, csCtx] = makeCanvas(128);
  const csGrad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  textures.push(contactShadow);

  // Warm radial glow disc for streetlamp ground pools / fire glow
  const [glCanvas, glCtx] = makeCanvas(128);
  const glGrad = glCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  glGrad.addColorStop(0, 'rgba(255,198,112,0.52)');
  glGrad.addColorStop(0.45, 'rgba(255,165,78,0.18)');
  glGrad.addColorStop(1, 'rgba(255,150,60,0)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, 128, 128);
  const glowDisc = new THREE.CanvasTexture(glCanvas);
  glowDisc.colorSpace = THREE.SRGBColorSpace;
  textures.push(glowDisc);

  return {
    asphaltMap,
    asphaltBump,
    sidewalkMap,
    plasterBump,
    woodMap,
    tileFloorMap,
    wornMetalMap,
    contactShadow,
    glowDisc,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
