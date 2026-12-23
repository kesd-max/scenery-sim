import * as THREE from 'three';

/**
 * 海边场景的程序化贴图（全部用 canvas 现画，无外部素材）。
 *
 * 为什么不用纯色材质：海边的所有材质都跑在 0.5 像素比的像素风下，
 * 微小的噪点/明暗关系在降采样后正好凝成像素画里的「明暗色块」，
 * 比纯色面多一层体积感（灰泥的斑驳、瓦楞的条绒、石墙的砌缝）。
 *
 * 约定：灰泥 / 石墙 / 沥青 / 泥土这几张贴图故意画成**接近灰白的中性色**，
 * 实际色相由材质的 `color` 相乘决定 —— 同一张贴图可以复用给
 * 米黄 / 赭石 / 粉灰多面墙，不用为每种颜色单独画一张。
 */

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

function makeTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** 灰泥墙面：偏白暖灰底 + 细颗粒 + 底部泛潮变暗 + 竖向雨痕。 */
function stuccoTex(): THREE.CanvasTexture {
  return makeTex(256, (ctx, s) => {
    const rnd = mulberry32(0x51c0);
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2800; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const d = rnd() > 0.5;
      ctx.fillStyle = d ? `rgba(96,76,54,${0.03 + rnd() * 0.07})` : `rgba(255,252,244,${0.05 + rnd() * 0.09})`;
      const r = 0.8 + rnd() * 2.4;
      ctx.fillRect(x, y, r, r);
    }
    // 底部泛潮：下 28% 逐渐压暗
    const g = ctx.createLinearGradient(0, s * 0.72, 0, s);
    g.addColorStop(0, 'rgba(74,56,38,0)');
    g.addColorStop(1, 'rgba(74,56,38,0.26)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // 雨痕：几条从顶部垂下的淡暗竖纹
    for (let i = 0; i < 14; i++) {
      const x = rnd() * s;
      const w = 1.5 + rnd() * 4;
      const len = s * (0.2 + rnd() * 0.5);
      const sg = ctx.createLinearGradient(0, 0, 0, len);
      sg.addColorStop(0, 'rgba(88,68,48,0.16)');
      sg.addColorStop(1, 'rgba(88,68,48,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, 0, w, len);
    }
  });
}

/** 筒瓦屋面：横向一排排半圆瓦垄，瓦头压深色弧影（中性暖灰，乘材质色出陶红）。 */
function roofTileTex(): THREE.CanvasTexture {
  return makeTex(256, (ctx, s) => {
    const cols = 6;
    const rows = 4;
    const cw = s / cols;
    const ch = s / rows;
    ctx.fillStyle = '#3d2f27';
    ctx.fillRect(0, 0, s, s);
    for (let r = 0; r < rows; r++) {
      const y0 = r * ch;
      const off = r % 2 === 0 ? 0 : cw * 0.5;
      for (let k = -1; k <= cols; k++) {
        const x0 = k * cw + off;
        const g = ctx.createLinearGradient(x0, 0, x0 + cw, 0);
        g.addColorStop(0, '#5a463b');
        g.addColorStop(0.28, '#e9d9c6');
        g.addColorStop(0.52, '#d2bca8');
        g.addColorStop(0.82, '#9b8371');
        g.addColorStop(1, '#4a3930');
        ctx.fillStyle = g;
        ctx.fillRect(x0 + 1.2, y0 + 1, cw - 2.4, ch - 1.5);
        // 瓦头下沿的弧形投影（下一排瓦压上来）
        ctx.fillStyle = 'rgba(24,14,9,0.42)';
        ctx.beginPath();
        ctx.ellipse(x0 + cw / 2, y0 + ch - 1, cw * 0.48, ch * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        // 瓦面高光条
        ctx.fillStyle = 'rgba(255,246,232,0.22)';
        ctx.fillRect(x0 + cw * 0.3, y0 + ch * 0.12, cw * 0.1, ch * 0.6);
      }
    }
  });
}

/** 毛石砌墙：错缝石块 + 深色灰缝（近看是一块块石头，远看是暖灰斑驳面）。 */
function stoneWallTex(): THREE.CanvasTexture {
  return makeTex(256, (ctx, s) => {
    const rnd = mulberry32(0x570e);
    ctx.fillStyle = '#4a3f35';
    ctx.fillRect(0, 0, s, s);
    const rows = 5;
    const rh = s / rows;
    const paintStone = (x: number, y: number, w: number, h: number) => {
      const v = 158 + Math.floor(rnd() * 74);
      const r = v;
      const g = Math.floor(v * 0.93);
      const b = Math.floor(v * 0.84);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const rr = 4;
      const px = x + 2;
      const py = y + 2;
      const pw = w - 4;
      const ph = h - 4;
      ctx.beginPath();
      ctx.moveTo(px + rr, py);
      ctx.lineTo(px + pw - rr, py);
      ctx.quadraticCurveTo(px + pw, py, px + pw, py + rr);
      ctx.lineTo(px + pw, py + ph - rr);
      ctx.quadraticCurveTo(px + pw, py + ph, px + pw - rr, py + ph);
      ctx.lineTo(px + rr, py + ph);
      ctx.quadraticCurveTo(px, py + ph, px, py + ph - rr);
      ctx.lineTo(px, py + rr);
      ctx.quadraticCurveTo(px, py, px + rr, py);
      ctx.closePath();
      ctx.fill();
      // 顶面受光 / 底面背光
      ctx.fillStyle = 'rgba(255,246,230,0.16)';
      ctx.fillRect(px + 3, py + 2, pw - 6, 2.5);
      ctx.fillStyle = 'rgba(10,6,4,0.28)';
      ctx.fillRect(px + 2, py + ph - 3.5, pw - 4, 3.5);
      // 麻点
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = rnd() > 0.5 ? 'rgba(40,30,22,0.16)' : 'rgba(255,250,236,0.12)';
        ctx.fillRect(px + rnd() * (pw - 4), py + rnd() * (ph - 4), 1.5 + rnd() * 2, 1.5 + rnd() * 2);
      }
    };
    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      let x = -rnd() * 30;
      while (x < s) {
        const w = 36 + rnd() * 48;
        paintStone(x, y, w, rh);
        if (x + w > s) paintStone(x - s, y, w, rh);
        x += w;
      }
    }
  });
}

/** 沥青 / 砂土路面：中性灰底 + 粗细颗粒 + 几道裂纹与修补暗斑（乘深棕灰出暖色旧路）。 */
function asphaltTex(): THREE.CanvasTexture {
  return makeTex(256, (ctx, s) => {
    const rnd = mulberry32(0xa5fa);
    ctx.fillStyle = '#c8c2b8';
    ctx.fillRect(0, 0, s, s);
    // 大块色斑
    for (let i = 0; i < 26; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const r = 14 + rnd() * 40;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dk = rnd() > 0.45;
      g.addColorStop(0, dk ? 'rgba(70,62,54,0.16)' : 'rgba(255,250,240,0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 颗粒
    for (let i = 0; i < 4200; i++) {
      const dk = rnd() > 0.42;
      ctx.fillStyle = dk ? `rgba(52,46,40,${0.08 + rnd() * 0.16})` : `rgba(250,244,230,${0.08 + rnd() * 0.2})`;
      const r = 0.8 + rnd() * 2.2;
      ctx.fillRect(rnd() * s, rnd() * s, r, r);
    }
    // 裂纹：几条细折线
    ctx.strokeStyle = 'rgba(38,32,26,0.42)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 5; i++) {
      let x = rnd() * s;
      let y = rnd() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.5) * 46;
        y += 10 + rnd() * 26;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

/** 地被 / 台地泥土：灰绿底 + 深浅土斑 + 碎石点（乘深橄榄/土棕出地表色）。 */
function soilTex(): THREE.CanvasTexture {
  return makeTex(256, (ctx, s) => {
    const rnd = mulberry32(0x5011);
    ctx.fillStyle = '#cfcabd';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const r = 10 + rnd() * 34;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const pick = rnd();
      g.addColorStop(0, pick < 0.4 ? 'rgba(58,82,44,0.34)' : pick < 0.75 ? 'rgba(86,66,44,0.30)' : 'rgba(240,232,206,0.24)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(40,34,24,0.3)' : 'rgba(236,230,208,0.3)';
      ctx.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 2.5, 1 + rnd() * 2.5);
    }
  });
}

/** 草地：中性偏亮底 + 深浅草丛斑块 + 细碎草叶短线（乘顶点色/材质色定草色）。 */
function grassTex(): THREE.CanvasTexture {
  return makeTex(256, (ctx, s) => {
    const rnd = mulberry32(0x6a55);
    ctx.fillStyle = '#e2dfcd';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 72; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const r = 12 + rnd() * 38;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const pick = rnd();
      g.addColorStop(0, pick < 0.45 ? 'rgba(64,88,48,0.30)' : pick < 0.8 ? 'rgba(46,66,38,0.26)' : 'rgba(245,236,190,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const len = 2 + rnd() * 4;
      ctx.strokeStyle = rnd() > 0.45 ? `rgba(42,62,32,${0.16 + rnd() * 0.2})` : `rgba(214,214,160,${0.12 + rnd() * 0.16})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 2.4, y - len);
      ctx.stroke();
    }
  });
}

/** 木门 / 木百叶 / 长椅：竖向木板条 + 板缝阴影 + 木纹节疤（中性暖棕，乘材质色）。 */
function woodTex(): THREE.CanvasTexture {
  return makeTex(128, (ctx, s) => {
    const rnd = mulberry32(0x000d);
    ctx.fillStyle = '#d8c4a6';
    ctx.fillRect(0, 0, s, s);
    const planks = 5;
    const pw = s / planks;
    for (let k = 0; k < planks; k++) {
      const x0 = k * pw;
      const shade = 0.86 + rnd() * 0.24;
      ctx.fillStyle = `rgba(${Math.floor(120 * shade)},${Math.floor(92 * shade)},${Math.floor(64 * shade)},0.34)`;
      ctx.fillRect(x0, 0, pw, s);
      // 板缝
      ctx.fillStyle = 'rgba(28,18,10,0.65)';
      ctx.fillRect(x0, 0, 2, s);
      ctx.fillStyle = 'rgba(255,242,220,0.16)';
      ctx.fillRect(x0 + 2, 0, 1.5, s);
      // 木纹
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = `rgba(70,48,28,${0.1 + rnd() * 0.16})`;
        ctx.lineWidth = 1;
        const gx = x0 + 4 + rnd() * (pw - 8);
        ctx.beginPath();
        ctx.moveTo(gx, rnd() * s * 0.5);
        ctx.bezierCurveTo(gx + (rnd() - 0.5) * 6, s * 0.4, gx + (rnd() - 0.5) * 6, s * 0.7, gx, s * (0.6 + rnd() * 0.4));
        ctx.stroke();
      }
    }
    // 节疤
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = 'rgba(60,38,20,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, 3 + rnd() * 2, 5 + rnd() * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

/** 条纹遮阳篷：米白与砖红宽条相间 + 顶部受光、下沿压暗。 */
function awningTex(): THREE.CanvasTexture {
  return makeTex(128, (ctx, s) => {
    const stripe = 26;
    ctx.fillStyle = '#efe4cf';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#bf4636';
    for (let x = 0; x < s; x += stripe * 2) ctx.fillRect(x, 0, stripe, s);
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, 'rgba(255,248,232,0.20)');
    g.addColorStop(0.55, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(30,16,10,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

export interface SeasideTextures {
  stucco: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  soil: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  awning: THREE.CanvasTexture;
  all: THREE.CanvasTexture[];
}

/**
 * 一次性创建全部贴图。
 *
 * 注意材质里若要不同的 `repeat`，别去改这里的纹理 —— 那些是共享实例，
 * 改一处会连带改所有用它的材质。需要独立平铺节奏的，在几何 UV 上乘缩放即可。
 */
export function createSeasideTextures(): SeasideTextures {
  const stucco = stuccoTex();
  const roofTile = roofTileTex();
  const stone = stoneWallTex();
  const asphalt = asphaltTex();
  const soil = soilTex();
  const grass = grassTex();
  const wood = woodTex();
  const awning = awningTex();
  return { stucco, roofTile, stone, asphalt, soil, grass, wood, awning, all: [stucco, roofTile, stone, asphalt, soil, grass, wood, awning] };
}