// Внешний вид вулканической (третьей) призовой игры. Рисует в переданный
// Graphics (как prize_visual.js / prize_flora_visual.js).
import { FillGradient, Sprite, Texture, CanvasSource } from '../libs/pixi.min.mjs';
import { generateLavaPixels, LAVA_GLOW_ORDER } from './prize_lava_texture.js';
import { CHEST_VALUE } from './prize_field.js';

// Палитра «раскалённых» блоков.
export const VOLCANO_PALETTE = [
    0xFF4500, // оранжево-красный
    0xFFB300, // янтарный
    0xFF2D00, // алый
    0x9B1B30, // тёмно-бордовый
    0xFF6A00, // оранжевый
    0xE0115F, // рубиновый
    0xFFD000, // золото лавы
];

export const VOLCANO_BOARD_BG = 0x1E0B08;                                // тёмный базальт
export const VOLCANO_GRID_COLOR = 0x5A2016;
export const VOLCANO_BG_GRADIENT = { top: 0x2B0B08, bottom: 0x0E0402 };  // сумрачное небо в дыму
export const VOLCANO_GOLD = 0xFFB000;
export const VOLCANO_COLORS = [0xFF4500, 0xFFB000, 0xFF2D00, 0xFF6A00, 0xFFD000];

let volcanoVisualActive = false;

export function isVolcanoVisualActive() {
    return volcanoVisualActive;
}

export function setVolcanoVisual(value) {
    volcanoVisualActive = !!value;
}

export function getVolcanoPalette() {
    return VOLCANO_PALETTE;
}

export function getVolcanoCellColor(val) {
    if (val === CHEST_VALUE) return VOLCANO_GOLD;
    return VOLCANO_PALETTE[(val - 1) % VOLCANO_PALETTE.length] || VOLCANO_PALETTE[0];
}

function scaleColor(color, factor) {
    const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
    const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
    const b = Math.min(255, Math.round((color & 0xff) * factor));
    return (r << 16) | (g << 8) | b;
}

// Детерминированный ГПСЧ от seed — рисунок трещин стабилен для клетки и
// разный на разных блоках.
function hashSeed(seed) {
    let h = Math.imul((seed >>> 0) || 1, 2654435761) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519) >>> 0;
    h ^= h >>> 13;
    return h || 1;
}
function makeRng(seed) {
    let t = seed >>> 0;
    return function () {
        t += 0x6D2B79F5;
        let x = Math.imul(t ^ (t >>> 15), 1 | t);
        x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

// Блок вулканического массива: тёмный камень в сети трещин, сквозь которые
// просвечивает раскалённая магма (референс — «магмовый» блок Minecraft).
// seed задаёт уникальный рисунок трещин; кверху трещины тоньше.
export function drawVolcanoBlock(gfx, x, y, size, color, seed = 1) {
    const s = size;
    const r = Math.max(1, s * 0.16);
    const rng = makeRng(hashSeed(seed));

    // Тень
    gfx.roundRect(x + s * 0.04, y + s * 0.07, s, s, r);
    gfx.fill({ color: 0x000000, alpha: 0.40 });

    // Тёмная каменная основа + лёгкий оттенок цвета клетки
    gfx.roundRect(x, y, s, s, r);
    gfx.fill(0x2A211C);
    gfx.roundRect(x, y, s, s, r);
    gfx.fill({ color, alpha: 0.15 });

    // Текстура камня — случайные грани и пятна (у каждого блока свои)
    for (let i = 0; i < 3; i++) {
        const fx = x + rng() * s * 0.72;
        const fy = y + rng() * s * 0.72;
        const fw = s * (0.14 + rng() * 0.30);
        const fh = s * (0.10 + rng() * 0.26);
        gfx.poly([fx, fy, fx + fw, fy + s * 0.03, fx + fw - s * 0.03, fy + fh, fx + s * 0.02, fy + fh - s * 0.03]);
        gfx.fill({ color: rng() < 0.5 ? 0x4A3B31 : 0x000000, alpha: 0.15 + rng() * 0.12 });
    }
    for (let i = 0; i < 4; i++) {
        gfx.circle(x + rng() * s, y + rng() * s, s * (0.014 + rng() * 0.030));
        gfx.fill({ color: rng() < 0.5 ? 0x000000 : 0x4A3B31, alpha: 0.13 + rng() * 0.12 });
    }

    // Сеть раскалённых трещин.
    const bright = scaleColor(color, 1.5);
    const glowW = Math.max(1.5, s * 0.075);
    const coreBase = s * 0.055;

    const crackCount = 6 + ((rng() * 3) | 0);   // 6..8 трещин
    for (let i = 0; i < crackCount; i++) {
        const fromTop = rng() < 0.22;
        let px = x + s * (0.06 + rng() * 0.88);
        let py = fromTop ? y + s * (0.06 + rng() * 0.25) : y + s * (0.50 + rng() * 0.44);
        const segs = 2 + ((rng() * 2) | 0);     // 2..3 сегмента
        const dirY = fromTop ? 1 : -1;
        const pts = [[px, py]];
        for (let k = 0; k < segs; k++) {
            px += s * (rng() - 0.5) * 0.34;
            py += dirY * s * (0.10 + rng() * 0.16);
            px = Math.max(x + s * 0.05, Math.min(x + s * 0.95, px));
            py = Math.max(y + s * 0.05, Math.min(y + s * 0.95, py));
            pts.push([px, py]);
        }

        // Мягкое свечение вдоль всей трещины
        gfx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) gfx.lineTo(pts[k][0], pts[k][1]);
        gfx.stroke({ color: 0xFF5A1E, width: glowW, alpha: 0.22, join: 'round', cap: 'round' });

        // Яркая жила по сегментам — кверху тоньше (толщина растёт книзу)
        for (let k = 1; k < pts.length; k++) {
            const midY = (pts[k - 1][1] + pts[k][1]) / 2;
            const yNorm = Math.max(0, Math.min(1, (midY - y) / s));   // 0 верх, 1 низ
            const w = Math.max(1, coreBase * (0.32 + 0.95 * yNorm));
            gfx.moveTo(pts[k - 1][0], pts[k - 1][1]);
            gfx.lineTo(pts[k][0], pts[k][1]);
            gfx.stroke({ color: bright, width: w, alpha: 0.9, join: 'round', cap: 'round' });
        }

        // Иногда — короткое ответвление для детализации сетки
        if (rng() < 0.45 && pts.length >= 2) {
            const b = pts[1 + ((rng() * (pts.length - 1)) | 0)];
            const bx2 = Math.max(x + s * 0.05, Math.min(x + s * 0.95, b[0] + s * (rng() - 0.5) * 0.4));
            const by2 = Math.max(y + s * 0.05, Math.min(y + s * 0.95, b[1] + s * (rng() < 0.5 ? -1 : 1) * (0.06 + rng() * 0.14)));
            const yN = Math.max(0, Math.min(1, ((b[1] + by2) / 2 - y) / s));
            gfx.moveTo(b[0], b[1]);
            gfx.lineTo(bx2, by2);
            gfx.stroke({ color: bright, width: Math.max(1, coreBase * (0.30 + 0.85 * yN)), alpha: 0.85, join: 'round', cap: 'round' });
        }
    }

    // Раскалённые узлы на пересечениях (пара случайных)
    for (let i = 0; i < 2; i++) {
        const nx = x + s * (0.2 + rng() * 0.6);
        const ny = y + s * (0.2 + rng() * 0.6);
        gfx.circle(nx, ny, s * 0.05);
        gfx.fill({ color: 0xFFE08A, alpha: 0.9 });
        gfx.circle(nx, ny, s * 0.025);
        gfx.fill({ color: 0xFFFFFF, alpha: 0.85 });
    }

    // Верхняя светлая кромка (объём)
    gfx.moveTo(x + r, y + 1.5);
    gfx.lineTo(x + s - r, y + 1.5);
    gfx.stroke({ color: 0xFFFFFF, width: 1, alpha: 0.10 });

    // Тёмный контур
    gfx.roundRect(x, y, s, s, r);
    gfx.stroke({ color: 0x0A0402, width: Math.max(1, s * 0.05), alpha: 0.9 });
}

// Пейзаж: сумрачное небо, дальние хребты, крупный вулкан с раскалённым
// кратером и лавовыми потоками, дым, передний план в трещинах и угольках.
export function drawVolcanoLandscape(gfx, w, h) {
    const sky = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
            { offset: 0, color: 0x1B0604 },
            { offset: 0.55, color: 0x3A0E08 },
            { offset: 1, color: 0x120302 },
        ],
        textureSpace: 'local',
    });
    gfx.rect(0, 0, w, h);
    gfx.fill(sky);

    const cx = w * 0.5;
    const horizon = h * 0.66;
    const U = Math.min(w, h);

    // Зарево у горизонта
    gfx.circle(cx, horizon, U * 0.70);
    gfx.fill({ color: 0xFF5A1E, alpha: 0.12 });
    gfx.circle(cx, horizon, U * 0.45);
    gfx.fill({ color: 0xFF7A2A, alpha: 0.10 });

    // Дальние горы (два слоя силуэтов)
    gfx.poly([0, horizon - h * 0.02, w * 0.12, horizon - h * 0.10, w * 0.24, horizon - h * 0.03,
        w * 0.38, horizon - h * 0.12, w * 0.52, horizon - h * 0.02, w * 0.66, horizon - h * 0.11,
        w * 0.82, horizon - h * 0.03, w, horizon - h * 0.09, w, h, 0, h]);
    gfx.fill({ color: 0x2A0C07, alpha: 0.85 });
    gfx.poly([0, horizon, w * 0.18, horizon - h * 0.06, w * 0.34, horizon, w * 0.6, horizon - h * 0.05,
        w * 0.78, horizon, w, h * 0.62, w, h, 0, h]);
    gfx.fill({ color: 0x1B0705, alpha: 0.9 });

    // Конус вулкана
    const peakY = h * 0.28;
    const baseY = h * 0.86;
    const halfW = U * 0.40;

    gfx.poly([cx - halfW, baseY, cx - halfW * 0.35, peakY + h * 0.03,
        cx + halfW * 0.35, peakY + h * 0.03, cx + halfW, baseY, cx + halfW, h, cx - halfW, h]);
    gfx.fill(0x24100B);

    // Светлая левая грань
    gfx.poly([cx - halfW, baseY, cx - halfW * 0.35, peakY + h * 0.03,
        cx, peakY + h * 0.03, cx, baseY]);
    gfx.fill({ color: 0x33160E, alpha: 0.9 });

    // Теневая правая грань
    gfx.poly([cx, peakY + h * 0.03, cx + halfW * 0.35, peakY + h * 0.03, cx + halfW, baseY, cx, baseY]);
    gfx.fill({ color: 0x140604, alpha: 0.85 });

    // Рёбра склона
    gfx.moveTo(cx - halfW * 0.10, peakY + h * 0.06);
    gfx.lineTo(cx - halfW * 0.50, baseY);
    gfx.stroke({ color: 0x3A1A10, width: Math.max(1, h * 0.003), alpha: 0.5 });
    gfx.moveTo(cx + halfW * 0.12, peakY + h * 0.06);
    gfx.lineTo(cx + halfW * 0.55, baseY);
    gfx.stroke({ color: 0x0E0403, width: Math.max(1, h * 0.003), alpha: 0.5 });

    // Кратер: тёмный край + лавовое озеро
    gfx.poly([cx - halfW * 0.16, peakY + h * 0.03, cx + halfW * 0.16, peakY + h * 0.03,
        cx + halfW * 0.10, peakY + h * 0.08, cx - halfW * 0.10, peakY + h * 0.08]);
    gfx.fill(0x120402);
    gfx.circle(cx, peakY + h * 0.05, halfW * 0.13);
    gfx.fill({ color: 0xFF4500, alpha: 0.95 });
    gfx.circle(cx, peakY + h * 0.05, halfW * 0.085);
    gfx.fill(0xFF8A00);
    gfx.circle(cx, peakY + h * 0.05, halfW * 0.05);
    gfx.fill(0xFFD24A);

    // Потоки лавы по склонам (свечение + яркая жила)
    const flow = (x0, y0, x1, y1, w0, col) => {
        gfx.moveTo(x0, y0); gfx.lineTo(x1, y1);
        gfx.stroke({ color: col, width: w0 * 2.4, alpha: 0.22 });
        gfx.moveTo(x0, y0); gfx.lineTo(x1, y1);
        gfx.stroke({ color: col, width: w0, alpha: 0.9 });
    };
    flow(cx - halfW * 0.06, peakY + h * 0.07, cx - halfW * 0.30, baseY * 0.98, Math.max(2, h * 0.006), 0xFF5A1E);
    flow(cx + halfW * 0.07, peakY + h * 0.07, cx + halfW * 0.24, baseY * 0.97, Math.max(2, h * 0.005), 0xFF6A00);
    flow(cx - halfW * 0.02, peakY + h * 0.08, cx + halfW * 0.05, baseY * 0.9, Math.max(1.5, h * 0.004), 0xFFB000);

    // Дым/пепел над кратером
    const smoke = (sx, sy, sr, al) => { gfx.circle(sx, sy, sr); gfx.fill({ color: 0x2E2A28, alpha: al }); };
    smoke(cx, peakY - h * 0.05, halfW * 0.14, 0.35);
    smoke(cx - halfW * 0.10, peakY - h * 0.11, halfW * 0.16, 0.30);
    smoke(cx + halfW * 0.08, peakY - h * 0.16, halfW * 0.13, 0.26);
    smoke(cx - halfW * 0.02, peakY - h * 0.22, halfW * 0.18, 0.20);
    gfx.circle(cx - halfW * 0.02, peakY - h * 0.03, halfW * 0.10);
    gfx.fill({ color: 0xFF5A1E, alpha: 0.18 });

    // Передний план — тёмная земля с раскалёнными трещинами
    gfx.poly([0, h * 0.86, w * 0.3, h * 0.82, w * 0.6, h * 0.88, w, h * 0.83, w, h, 0, h]);
    gfx.fill({ color: 0x120403, alpha: 0.95 });
    gfx.moveTo(w * 0.10, h * 0.92);
    gfx.lineTo(w * 0.30, h * 0.88);
    gfx.lineTo(w * 0.42, h * 0.95);
    gfx.stroke({ color: 0xFF5A1E, width: Math.max(1.5, h * 0.004), alpha: 0.6 });
    gfx.moveTo(w * 0.60, h * 0.90);
    gfx.lineTo(w * 0.80, h * 0.86);
    gfx.lineTo(w * 0.95, h * 0.93);
    gfx.stroke({ color: 0xFF6A00, width: Math.max(1.5, h * 0.0035), alpha: 0.5 });

    // Угольки/искры
    for (let i = 0; i < 26; i++) {
        const ex = ((i * 43.3) % 100) / 100 * w;
        const ey = h * (0.35 + ((i * 31.7) % 55) / 100 * 0.5);
        gfx.circle(ex, ey, Math.max(1, (i % 3) * 0.7 + 1));
        gfx.fill({ color: i % 2 ? 0xFFB000 : 0xFF4500, alpha: 0.7 });
    }
}

// ============================================================================
// ТЕКСТУРА ЛАВОВОГО БЛОКА: шум Перлина (шероховатый камень) + трещины Вороного
// + светящаяся магма + подсветка краёв плит. Генерируется попиксельно в
// офскрин-canvas 96×96 и накладывается на блок как спрайт (дёшево в отрисовке).
// ============================================================================

// Один камень: тёмно-серый (с шумом) + сеть трещин Вороного с магмой.
// Пиксели генерирует чистый модуль prize_lava_texture.js (без DOM).
function makeLavaCanvas(size, glowName) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    img.data.set(generateLavaPixels(size, undefined, glowName));
    ctx.putImageData(img, 0, 0);
    return canvas;
}

const LAVA_TEX_SIZE = 96;
const LAVA_TEX_PATTERNS = 3;   // вариантов узора на каждый цвет
let lavaTextures = null;

function ensureLavaTextures() {
    if (lavaTextures) return;
    lavaTextures = {};
    for (const name of LAVA_GLOW_ORDER) {
        const arr = [];
        for (let i = 0; i < LAVA_TEX_PATTERNS; i++) {
            const canvas = makeLavaCanvas(LAVA_TEX_SIZE, name);
            const source = new CanvasSource({ resource: canvas });
            source.scaleMode = 'linear';   // сглаживание — меньше «пиксельного» вида
            arr.push(new Texture({ source }));
        }
        lavaTextures[name] = arr;
    }
}

export function getLavaTexture(glowName, seed = 0) {
    ensureLavaTextures();
    const arr = lavaTextures[glowName] || lavaTextures.orange;
    return arr[(seed >>> 0) % arr.length] || arr[0];
}

// Спрайт блока с текстурой лавы. Цвет свечения трещин выбирается по значению
// клетки (как цвет фигуры в основной игре) — 4 цвета. seed → узор и отражение.
export function makeVolcanoSprite(size, seed = 0, grayFactor = 0, val = 1) {
    const glowName = LAVA_GLOW_ORDER[(((val - 1) % 4) + 4) % 4];
    const tex = getLavaTexture(glowName, seed);
    const spr = new Sprite(tex);
    spr.anchor.set(0.5);
    const sc = size / tex.width;
    const fx = ((seed >>> 3) & 1) ? -1 : 1;
    const fy = ((seed >>> 4) & 1) ? -1 : 1;
    spr.scale.set(sc * fx, sc * fy);
    if (grayFactor > 0) {
        const k = Math.max(0, Math.min(1, grayFactor));
        const v = Math.round(255 * (1 - 0.5 * k));
        spr.tint = (v << 16) | (v << 8) | v;
    }
    return spr;
}
