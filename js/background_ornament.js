// ФОНОВЫЙ ОРНАМЕНТ ПО БОКАМ ОТ ИГРЫ (раскладка, без Pixi — можно тестировать).
// На широком экране (компьютер/ноутбук) слева и справа от колонки игры
// остаётся свободное место — украшаем его крупными полупрозрачными белыми
// фигурами из нашего набора. Фигуры лежат на НАКЛОННОЙ ПЛОСКОСТИ (пол, уходящий
// вдаль): настоящая перспектива — клетки фигур становятся трапециями, все линии
// глубины сходятся к точке схода над экраном («/ \»), дальние фигуры меньше
// ближних. На телефоне места по бокам нет — орнамента нет вовсе.
// Раскладка детерминированная (сид от размера экрана).

// Прозрачность белого орнамента зависит от темы: на тёмной (neon) белое и так
// заметно — альфа маленькая; на светлой (paper) белое на почти белом почти не
// видно, поэтому там альфа заметно выше (плюс тонкий контур в drawBackgroundOrnament).
export const ORNAMENT_ALPHA_DARK_MIN = 0.08;
export const ORNAMENT_ALPHA_DARK_MAX = 0.14;
export const ORNAMENT_ALPHA_LIGHT_MIN = 0.55;
export const ORNAMENT_ALPHA_LIGHT_MAX = 0.8;
export const ORNAMENT_SHAPE_H = 1 / 5;    // высота фигуры у ближнего края (масштаб 1) ≈ H/5
export const ORNAMENT_H_MIN = 1.0;        // разброс высоты 1.0–1.12 от базы →
export const ORNAMENT_H_MAX = 1.12;       //   у ближнего края по высоте помещается ≤ 5 фигур
export const ORNAMENT_GAP = 0.4;          // зазор от колонки игры (клетки поля)
export const ORNAMENT_PAD = 0.18;         // отступ от краёв (доли клетки фигуры)
// Перспектива («наклонная плоскость, уходящая вдаль»):
export const ORNAMENT_HORIZON = -0.6;     // точка схода (горизонт) выше экрана, доли H
export const ORNAMENT_SQUASH = 0.7;       // сжатие глубины у нижнего края (наклон плоскости)
const MIN_SHAPE_H = 3;                    // в орнамент идут только крупные фигуры:
const MAX_SHAPE_H = 4;                    //   высота 3–4 клетки
const MIN_ZONE_SCREENS = 0.12;            // боковая зона уже ~12% высоты — не рисуем
const PANEL_MARGIN_CELLS = 0.4;           // как panelMargin в js/ui.js (HUD шире поля)
const CORNER_CUT = 0.22;                  // скругление углов блоков (доля ребра)

// Яркость цвета 0..1 (по восприятию).
function colorLuma(color) {
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

// Светлый ли фон темы (по цветам фонового градиента: top/bottom из
// theme.backgroundGradient). На светлом фоне белому орнаменту нужна альфа выше.
export function isLightBackground(top, bottom) {
    return (colorLuma(top) + colorLuma(bottom)) / 2 > 0.5;
}

// Перспективный масштаб на высоте y: у нижнего края экрана 1 (ближний план),
// к линии горизонта (выше верха экрана, ORNAMENT_HORIZON·H) уменьшается.
export function ornamentScaleAt(y, height) {
    const yh = height * ORNAMENT_HORIZON;
    return Math.max(0.05, (y - yh) / (height - yh));
}

// Точка на наклонной плоскости → экран. X — вбок от центра экрана, Z — глубина
// от нижнего края (в пикселях «ближнего плана», где масштаб = 1).
// Все линии глубины сходятся к точке схода (width/2, height·ORNAMENT_HORIZON):
//   s = K / (K + Z),  K = (height − yh) / ORNAMENT_SQUASH
//   x = width/2 + X·s,  y = yh + (height − yh)·s
// Поэтому клетки фигур — трапеции (верх уже низа: «/ \»), дальние меньше.
export function projectOrnamentPoint(X, Z, width, height) {
    const yh = height * ORNAMENT_HORIZON;
    const K = (height - yh) / ORNAMENT_SQUASH;
    const s = K / (K + Math.max(0, Z));
    return {
        x: width / 2 + X * s,
        y: yh + (height - yh) * s,
        s,
    };
}

// Детерминированный ГПСЧ (mulberry32) — одинаковый узор при одном размере экрана.
function makeRandom(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Крупные фигуры набора (высота 3–4 клетки) — кандидаты в орнамент.
export function getOrnamentShapePool(shapes) {
    const pool = [];
    for (const s of shapes || []) {
        let maxC = 0, maxR = 0;
        for (const [c, r] of s.cells) {
            if (c > maxC) maxC = c;
            if (r > maxR) maxR = r;
        }
        const w = maxC + 1;
        const h = maxR + 1;
        if (h < MIN_SHAPE_H || h > MAX_SHAPE_H) continue;
        pool.push({ cells: s.cells, w, h });
    }
    return pool;
}

function rectsOverlap(a, b, margin) {
    return a.x < b.x + b.w + margin && b.x < a.x + a.w + margin
        && a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;
}

// Скруглённые углы четырёхугольника (в экранных координатах): у каждого угла
// срезаем по CORNER_CUT смежных рёбер и добавляем среднюю точку — 12 точек
// контура (для g.poly в js/render.js).
function roundQuad(quad) {
    const pts = [];
    for (let i = 0; i < 4; i++) {
        const p = quad[i];
        const prev = quad[(i + 3) % 4];
        const next = quad[(i + 1) % 4];
        const a = [p[0] + (prev[0] - p[0]) * CORNER_CUT, p[1] + (prev[1] - p[1]) * CORNER_CUT];
        const b = [p[0] + (next[0] - p[0]) * CORNER_CUT, p[1] + (next[1] - p[1]) * CORNER_CUT];
        const m = [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25];
        pts.push(a, m, b);
    }
    return pts;
}

// Возвращает список фигур орнамента:
//   [{ cells: [{ quad, pts }], x, y, w, h, cx, cy, scale, nearH, strokeWidth, alpha }]
// cells — блоки фигуры: quad — 4 экранных угла [tl, tr, br, bl] (трапеция на
// плоскости; верх уже низа), pts — контур со скруглёнными углами (для g.poly);
// x/y/w/h — габарит фигуры на экране; cx/cy — её центр; scale — масштаб
// перспективы в центре (ornamentScaleAt); nearH — высота фигуры у ближнего края
// (как если бы она стояла внизу, масштаб 1); strokeWidth — толщина контура; alpha.
// width/height — размер экрана; cellSize/boardX/boardPixelSize — из js/layout.js;
// shapes — набор фигур (js/pieces.js getShapes()); light — светлая ли тема
// (isLightBackground): от этого зависит прозрачность белого орнамента.
export function buildOrnament({ width, height, cellSize, boardX, boardPixelSize, shapes, light = false }) {
    const W = width;
    const H = height;
    if (!W || !H || !cellSize) return [];

    const pool = getOrnamentShapePool(shapes);
    if (!pool.length) return [];

    // Колонка игры = HUD-панель (шире поля на 0.4 клетки с каждой стороны)
    // плюс небольшой зазор: орнамент — только левее и правее неё.
    const panelMargin = cellSize * PANEL_MARGIN_CELLS;
    const gameLeft = boardX - panelMargin;
    const gameRight = boardX + boardPixelSize + panelMargin;
    const gap = cellSize * ORNAMENT_GAP;

    const zones = [
        { x0: 0, x1: gameLeft - gap },
        { x0: gameRight + gap, x1: W },
    ].filter((z) => z.x1 - z.x0 > H * MIN_ZONE_SCREENS);

    if (!zones.length) return [];     // телефон / узкое окно — места по бокам нет

    const yh = H * ORNAMENT_HORIZON;
    const K = (H - yh) / ORNAMENT_SQUASH;

    const rand = makeRandom(
        (Math.round(W) * 73856093) ^ (Math.round(H) * 19349663) ^ 0x9E3779B9
    );
    const out = [];

    for (const zone of zones) {
        const zoneW = zone.x1 - zone.x0;
        // Сколько фигур в зоне: по площади, но немного — «чтобы не рябило»
        // (чуть больше, чем в первой версии: 4 на сторону на 1920×1080).
        const target = Math.max(2, Math.min(7, Math.round((zoneW * H) / (0.15 * H * H))));
        const placed = [];

        for (let attempt = 0; attempt < target * 24 && placed.length < target; attempt++) {
            const sh = pool[Math.floor(rand() * pool.length)];
            const mirror = rand() < 0.5;
            const cells = mirror ? sh.cells.map(([c, r]) => [sh.w - 1 - c, r]) : sh.cells;

            // Высота фигуры у ближнего края (масштаб 1) ≈ H/5 → внизу по высоте
            // помещается не больше 5 фигур.
            const nearH = H * ORNAMENT_SHAPE_H
                * (ORNAMENT_H_MIN + rand() * (ORNAMENT_H_MAX - ORNAMENT_H_MIN));
            const a0 = nearH / (sh.h * ORNAMENT_SQUASH);   // клетка на плоскости, px ближнего плана

            // Центр фигуры на экране: по высоте — от чуть ниже верха до низа.
            const cy = H * (0.12 + rand() * 0.80);
            const cx = zone.x0 + rand() * zoneW;

            // Глубина/боковое смещение центра фигуры на плоскости — из его экранной точки
            const sC = ornamentScaleAt(cy, H);
            const Zc = K * (1 / sC - 1);
            const Xc = (cx - W / 2) / sC;

            const planeW = sh.w * a0;
            const planeH = sh.h * a0;
            const inset = a0 * 0.03;

            // Каждая клетка — четырёхугольник на плоскости → трапеция на экране
            const quads = [];
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (const [c, r] of cells) {
                const lx0 = -planeW / 2 + c * a0 + inset;
                const lx1 = -planeW / 2 + (c + 1) * a0 - inset;
                // Верх фигуры — дальше (глубина Z больше), низ — ближе.
                const lzTop = planeH / 2 - r * a0 - inset;
                const lzBot = planeH / 2 - (r + 1) * a0 + inset;
                const tl = projectOrnamentPoint(Xc + lx0, Zc + lzTop, W, H);
                const tr = projectOrnamentPoint(Xc + lx1, Zc + lzTop, W, H);
                const br = projectOrnamentPoint(Xc + lx1, Zc + lzBot, W, H);
                const bl = projectOrnamentPoint(Xc + lx0, Zc + lzBot, W, H);
                const quad = [[tl.x, tl.y], [tr.x, tr.y], [br.x, br.y], [bl.x, bl.y]];
                for (const [px, py] of quad) {
                    if (px < minX) minX = px;
                    if (px > maxX) maxX = px;
                    if (py < minY) minY = py;
                    if (py > maxY) maxY = py;
                }
                quads.push({ quad, pts: roundQuad(quad) });
            }

            const bx = minX, by = minY, bw = maxX - minX, bh = maxY - minY;
            const cwScreen = a0 * sC;               // клетка на экране в центре фигуры
            const pad = cwScreen * ORNAMENT_PAD;
            if (bx < zone.x0 + pad || bx + bw > zone.x1 - pad) continue;
            if (by < pad || by + bh > H - pad) continue;

            const rect = { x: bx, y: by, w: bw, h: bh };
            if (placed.some((p) => rectsOverlap(p, rect, cwScreen * 0.5))) continue;
            placed.push(rect);

            const aMin = light ? ORNAMENT_ALPHA_LIGHT_MIN : ORNAMENT_ALPHA_DARK_MIN;
            const aMax = light ? ORNAMENT_ALPHA_LIGHT_MAX : ORNAMENT_ALPHA_DARK_MAX;
            const alpha = aMin + rand() * (aMax - aMin);

            out.push({
                cells: quads,
                x: bx, y: by, w: bw, h: bh,
                cx, cy,
                scale: sC,
                nearH,
                strokeWidth: Math.max(1, cwScreen * 0.03),
                alpha,
            });
        }
    }

    return out;
}


