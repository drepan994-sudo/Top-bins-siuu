import * as THREE from 'three';

export function createPitchTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const width = 2048;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base sunlit vibrant emerald turf
  ctx.fillStyle = '#1f7037';
  ctx.fillRect(0, 0, width, height);

  // Mowed alternating daytime grass stripes (horizontal across pitch width)
  const stripeCount = 20;
  const stripeH = height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#298944' : '#1b6632';
    ctx.fillRect(0, i * stripeH, width, stripeH);
  }

  // Subtle cross-cut box mowing sheen for crisp stadium broadcast realism
  const vertBands = 14;
  const bandW = width / vertBands;
  for (let i = 0; i < vertBands; i++) {
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.fillRect(i * bandW, 0, bandW, height);
    }
  }

  // High-frequency grass blade micro-shading
  for (let i = 0; i < 42000; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const w = 1 + Math.random() * 1.8;
    const h = 2 + Math.random() * 7;
    ctx.fillStyle =
      Math.random() > 0.48
        ? 'rgba(134, 239, 172, 0.055)'
        : 'rgba(6, 30, 14, 0.075)';
    ctx.fillRect(x, y, w, h);
  }

  // Pitch dimensions mapped onto plane (width 76m, length 72m centered at x=0, z=24m)
  // UVs: u in [0,1] -> x in [-38, +38]; v in [0,1] -> z in [-12, +60]
  // Note: Canvas y=0 is top (v=1 -> z=-12? Let's keep direct mapping: y = ((z + 12) / 72) * height)
  const worldToPxX = (wx: number) => ((wx + 38) / 76) * width;
  const worldToPxY = (wz: number) => ((wz + 12) / 72) * height;

  // Subtle penalty box wear near goalmouth
  const wearGrad = ctx.createRadialGradient(
    worldToPxX(0),
    worldToPxY(3.0),
    10,
    worldToPxX(0),
    worldToPxY(3.0),
    130
  );
  wearGrad.addColorStop(0, 'rgba(92, 74, 42, 0.22)');
  wearGrad.addColorStop(1, 'rgba(92, 74, 42, 0)');
  ctx.fillStyle = wearGrad;
  ctx.fillRect(worldToPxX(-6), worldToPxY(-1), 350, 250);

  // Crisp chalk white pitch markings
  ctx.strokeStyle = 'rgba(244, 248, 246, 0.92)';
  ctx.lineWidth = 4.5;

  // Touchlines & Goal line (pitch width 68m -> x = +-34m)
  const leftLine = worldToPxX(-34);
  const rightLine = worldToPxX(34);
  const goalLine = worldToPxY(0);
  const halfwayLine = worldToPxY(52.5);

  ctx.beginPath();
  ctx.moveTo(leftLine, goalLine);
  ctx.lineTo(rightLine, goalLine);
  ctx.moveTo(leftLine, goalLine);
  ctx.lineTo(leftLine, halfwayLine);
  ctx.moveTo(rightLine, goalLine);
  ctx.lineTo(rightLine, halfwayLine);
  // Halfway line
  ctx.moveTo(leftLine, halfwayLine);
  ctx.lineTo(rightLine, halfwayLine);
  ctx.stroke();

  // Penalty area (40.32m wide -> +-20.16m, 16.5m deep)
  const penLeft = worldToPxX(-20.16);
  const penRight = worldToPxX(20.16);
  const penTop = worldToPxY(16.5);
  ctx.strokeRect(penLeft, goalLine, penRight - penLeft, penTop - goalLine);

  // 6-yard goal area (18.32m wide -> +-9.16m, 5.5m deep)
  const sixLeft = worldToPxX(-9.16);
  const sixRight = worldToPxX(9.16);
  const sixTop = worldToPxY(5.5);
  ctx.strokeRect(sixLeft, goalLine, sixRight - sixLeft, sixTop - goalLine);

  // Penalty spot (z = 11m)
  ctx.fillStyle = 'rgba(244, 248, 246, 0.95)';
  ctx.beginPath();
  ctx.arc(worldToPxX(0), worldToPxY(11.0), 5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty arc (radius 9.15m centered at penalty spot z=11, drawn outside 16.5m box)
  const arcRadiusPx = (9.15 / 72) * height;
  const dy = (16.5 - 11.0) / 9.15;
  const halfAngle = Math.acos(dy);
  ctx.beginPath();
  ctx.arc(
    worldToPxX(0),
    worldToPxY(11.0),
    arcRadiusPx,
    Math.PI / 2 - halfAngle,
    Math.PI / 2 + halfAngle
  );
  ctx.stroke();

  // Center circle arc at halfway line
  ctx.beginPath();
  ctx.arc(worldToPxX(0), halfwayLine, arcRadiusPx, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Corner arcs
  const cornerPx = (1.0 / 72) * height;
  ctx.beginPath();
  ctx.arc(leftLine, goalLine, cornerPx, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(rightLine, goalLine, cornerPx, Math.PI / 2, Math.PI);
  ctx.stroke();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Roughness map: grass is matte (0.82), chalk lines slightly smoother (0.68)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = 'rgb(210, 210, 210)';
  rCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = 186 + Math.floor(Math.random() * 54);
    rCtx.fillStyle = `rgb(${v},${v},${v})`;
    rCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 4);
  }
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  // Procedural grass blade normal map (tangent space) so afternoon sunlight catches turf texture
  const nCanvas = document.createElement('canvas');
  nCanvas.width = 512;
  nCanvas.height = 512;
  const nCtx = nCanvas.getContext('2d')!;
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const nx = 104 + Math.floor(Math.random() * 48);
    const ny = 104 + Math.floor(Math.random() * 48);
    nCtx.fillStyle = `rgb(${nx}, ${ny}, 246)`;
    nCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 5);
  }
  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(22, 22);
  normalMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

/**
 * Creates the iconic 2010 Jabulani thermally-bonded football texture with sweeping tri-color curved ribbons
 * and Aero-Groove micro-channels so spin and knuckle wobble read unmistakably in daylight.
 */
export function createFootballTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const h = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Signature pearlescent Jabulani white polyurethane shell
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, h);

  bCtx.fillStyle = '#dfdfdf';
  bCtx.fillRect(0, 0, size, h);

  // Iconic Jabulani sweeping triangular/curved tri-ribbon lobes (11-color tournament palette)
  const drawJabulaniLobe = (
    cx: number,
    cy: number,
    scale: number,
    rot: number,
    outerColor: string,
    midColor: string,
    innerColor: string
  ) => {
    const drawTriArc = (
      targetCtx: CanvasRenderingContext2D,
      r: number,
      fill: string | null,
      stroke: string | null,
      lineWidth: number
    ) => {
      targetCtx.save();
      targetCtx.translate(cx, cy);
      targetCtx.rotate(rot);
      targetCtx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a0 = (i / 3) * Math.PI * 2;
        const a1 = ((i + 1) / 3) * Math.PI * 2;
        const am = (a0 + a1) * 0.5;
        const x0 = Math.cos(a0) * r;
        const y0 = Math.sin(a0) * r;
        const x1 = Math.cos(a1) * r;
        const y1 = Math.sin(a1) * r;
        // Concave sweeping waist characteristic of the Jabulani panels
        const ctrlX = Math.cos(am) * (r * 0.34);
        const ctrlY = Math.sin(am) * (r * 0.34);
        if (i === 0) targetCtx.moveTo(x0, y0);
        targetCtx.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
      }
      targetCtx.closePath();
      if (fill) {
        targetCtx.fillStyle = fill;
        targetCtx.fill();
      }
      if (stroke) {
        targetCtx.strokeStyle = stroke;
        targetCtx.lineWidth = lineWidth;
        targetCtx.lineJoin = 'round';
        targetCtx.stroke();
      }
      targetCtx.restore();
    };

    // Outer charcoal/black framing border
    drawTriArc(ctx, 84 * scale, null, '#0f172a', 12 * scale);
    // Sweeping vibrant tournament tri-ribbon layers
    drawTriArc(ctx, 78 * scale, null, outerColor, 15 * scale);
    drawTriArc(ctx, 64 * scale, null, midColor, 11 * scale);
    drawTriArc(ctx, 50 * scale, null, innerColor, 8 * scale);
    // Clean pearlescent white center medallion with thin metallic silver ring
    drawTriArc(ctx, 38 * scale, '#f8fafc', '#cbd5e1', 3 * scale);

    // Thermally-bonded Aero-Groove channels on bump map
    drawTriArc(bCtx, 84 * scale, null, '#525252', 7 * scale);
    drawTriArc(bCtx, 58 * scale, null, '#9e9e9e', 4 * scale);
  };

  // Equatorial + polar curved triangle motif wrapping seamlessly around the sphere
  const lobeSpecs: Array<[number, number, number, number, string, string, string]> = [
    [size * 0.125, h * 0.5, 1.0, 0.25, '#0f172a', '#dc2626', '#f59e0b'],
    [size * 0.375, h * 0.5, 1.0, 1.25, '#0f172a', '#2563eb', '#10b981'],
    [size * 0.625, h * 0.5, 1.0, 2.25, '#0f172a', '#10b981', '#f59e0b'],
    [size * 0.875, h * 0.5, 1.0, 3.25, '#0f172a', '#f59e0b', '#dc2626'],
    // Upper & lower hemisphere interlocking lobes
    [size * 0.25, h * 0.2, 0.85, -0.5, '#0f172a', '#f59e0b', '#2563eb'],
    [size * 0.75, h * 0.2, 0.85, 0.5, '#0f172a', '#dc2626', '#10b981'],
    [size * 0.25, h * 0.8, 0.85, 0.6, '#0f172a', '#10b981', '#dc2626'],
    [size * 0.75, h * 0.8, 0.85, -0.6, '#0f172a', '#2563eb', '#f59e0b'],
  ];
  lobeSpecs.forEach(([x, y, sc, rot, c1, c2, c3]) => {
    drawJabulaniLobe(x, y, sc, rot, c1, c2, c3);
  });

  // Subtle Jabulani emblem stamp & aerodynamic seam lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 4; i++) {
    const sx = (i + 0.5) * (size / 4);
    ctx.beginPath();
    ctx.arc(sx, h * 0.5, 108, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine Aero-Groove micro-texture on bump map
  for (let i = 0; i < 5500; i++) {
    bCtx.fillStyle = Math.random() > 0.5 ? '#cfcfcf' : '#ececec';
    bCtx.fillRect(Math.random() * size, Math.random() * h, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

export function createLedBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 1024, 128);

  // Sleek stadium LED accent stripes
  ctx.fillStyle = '#10b981';
  ctx.fillRect(0, 0, 1024, 8);
  ctx.fillRect(0, 120, 1024, 8);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 42px "Barlow Condensed", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    'REAL MADRID C.F.   ·   ¡HALA MADRID!   ·   TOP BINS ARENA   ·   JABULANI PRO',
    28,
    66
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRealMadridBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Royal crisp white center with deep Madrid navy ends and metallic gold border
  const bg = ctx.createLinearGradient(0, 0, width, 0);
  bg.addColorStop(0.0, '#0a193f');
  bg.addColorStop(0.22, '#102863');
  bg.addColorStop(0.24, '#f8fafc');
  bg.addColorStop(0.76, '#f8fafc');
  bg.addColorStop(0.78, '#102863');
  bg.addColorStop(1.0, '#0a193f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Gold horizontal trim bars
  ctx.fillStyle = '#d4af37';
  ctx.fillRect(0, 0, width, 16);
  ctx.fillRect(0, height - 16, width, 16);

  // Diagonal royal blue ribbon stripe behind center crest
  ctx.save();
  ctx.beginPath();
  ctx.rect(246, 16, 532, height - 32);
  ctx.clip();
  ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
  ctx.beginPath();
  ctx.moveTo(420, 16);
  ctx.lineTo(540, 16);
  ctx.lineTo(440, height - 16);
  ctx.lineTo(320, height - 16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Draw stylized Real Madrid royal crown + circular crest emblem on left & right navy panels
  const drawClubCrest = (cx: number, cy: number, r: number) => {
    ctx.save();
    ctx.translate(cx, cy);

    // Royal Crown above circle
    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, -r * 0.92);
    ctx.lineTo(-r * 0.65, -r * 1.32);
    ctx.lineTo(-r * 0.28, -r * 1.12);
    ctx.lineTo(0, -r * 1.44);
    ctx.lineTo(r * 0.28, -r * 1.12);
    ctx.lineTo(r * 0.65, -r * 1.32);
    ctx.lineTo(r * 0.55, -r * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-r * 0.5, -r * 0.96, r, r * 0.14);

    // Outer gold ring & white medallion
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#d4af37';
    ctx.stroke();

    // Iconic diagonal royal blue sash
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, -r * 0.45);
    ctx.lineTo(-r * 0.4, -r * 0.9);
    ctx.lineTo(r * 0.9, r * 0.45);
    ctx.lineTo(r * 0.4, r * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Monogram lettering
    ctx.fillStyle = '#d4af37';
    ctx.font = `800 ${Math.round(r * 0.72)}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RM', 0, 2);

    ctx.restore();
  };

  drawClubCrest(118, 144, 52);
  drawClubCrest(width - 118, 144, 52);

  // Main Banner Typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0a193f';
  ctx.font = '800 84px "Barlow Condensed", sans-serif';
  ctx.fillText('REAL MADRID', width / 2, 102);

  ctx.fillStyle = '#b48a1e';
  ctx.font = '700 34px "Barlow Condensed", sans-serif';
  ctx.fillText('¡HALA MADRID!   ·   Y NADA MÁS', width / 2, 184);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createJumbotronTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#091124');
  bg.addColorStop(1, '#122143');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle LED pixel matrix scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let y = 0; y < height; y += 6) {
    ctx.fillRect(0, y, width, 2);
  }

  ctx.fillStyle = '#d4af37';
  ctx.fillRect(0, 0, width, 10);
  ctx.fillRect(0, height - 10, width, 10);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 68px "Barlow Condensed", sans-serif';
  ctx.fillText('SANTIAGO STADIUM · FREE KICK ARENA', width / 2, 92);

  ctx.fillStyle = '#34d399';
  ctx.font = '700 34px "Barlow Condensed", sans-serif';
  ctx.fillText('LIVE MATCHDAY   ·   JABULANI PRO SERIES   ·   170 – 250 KM/H', width / 2, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
