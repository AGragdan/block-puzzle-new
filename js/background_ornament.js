// ФОНОВЫЙ ОРНАМЕНТ ПО БОКАМ ОТ ИГРЫ (раскладка, без Pixi — можно тестировать).
// На широком экране (компьютер/ноутбук) слева и справа от колонки игры
// остаётся свободное место — украшаем его крупными полупрозрачными белыми
// фигурами из нашего набора (как орнамент на обоях). На телефоне места по
// бокам нет — орнамента нет вовсе.
// Раскладка детерминированная (сид от размера экрана): при перерисовке фона
// (вспышки, повторный drawBackground) узор остаётся тем же.

export const ORNAMENT_ALPHA_MIN = 0.1;    // полупрозрачный белый (лёгкий разброс яркости)
export const ORNAMENT_ALPHA_MAX = 0.16;
export const ORNAMENT_SHAPE_H = 1 / 4.5;  // базовая высота фигуры ≈ H/4.5
export const ORNAMENT_H_MIN = 0.9;        // разброс высоты 0.9–1.05 от базы →
export const ORNAMENT_H_MAX = 1.05;       //   по высоте экрана помещается ≤ 5 фигур
export const ORNAMENT_GAP = 0.4;          // зазор от колонки игры (клетки поля)
export const ORNAMENT_PAD = 0.18;         // отступ от краёв (доли клетки фигуры)
const PANEL_MARGIN_CELLS = 0.4;           // как panelMargin в js/ui.js (HUD шире поля)
const MIN_SHAPE_H = 3;                    // в орнамент идут только крупные фигуры:
const MAX_SHAPE_H = 4;                    //   высота 3–4 клетки
const MIN_ZONE_SCREENS = 0.12;            // боковая зона уже ~12% высоты — не рисуем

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

// Возвращает список фигур орнамента:
//   [{ cells, cell, x, y, alpha, w, h }]
// cells — клетки фигуры [[c, r]] (0..w-1, 0..h-1, с возможным зеркалом),
// cell — размер клетки фигуры в пикселях, x/y — левый верхний угол фигуры,
// w/h — габарит фигуры в пикселях, alpha — прозрачность белого.
// width/height — размер экрана; cellSize/boardX/boardPixelSize — из js/layout.js;
// shapes — набор фигур (js/pieces.js getShapes()).
export function buildOrnament({ width, height, cellSize, boardX, boardPixelSize, shapes }) {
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

    const rand = makeRandom(
        (Math.round(W) * 73856093) ^ (Math.round(H) * 19349663) ^ 0x9E3779B9
    );
    const out = [];

    for (const zone of zones) {
        const zoneW = zone.x1 - zone.x0;
        // Сколько фигур в зоне: по площади, но немного — «чтобы не рябило»
        const target = Math.max(2, Math.min(5, Math.round((zoneW * H) / (0.22 * H * H))));
        const placed = [];

        for (let attempt = 0; attempt < target * 18 && placed.length < target; attempt++) {
            const sh = pool[Math.floor(rand() * pool.length)];
            const mirror = rand() < 0.5;
            const cells = mirror ? sh.cells.map(([c, r]) => [sh.w - 1 - c, r]) : sh.cells;

            // Высота фигуры ≈ H/4.5 (с разбросом 0.9–1.05) → по высоте экрана
            // помещается не больше ~5 фигур.
            const shapeH = H * ORNAMENT_SHAPE_H * (ORNAMENT_H_MIN + rand() * (ORNAMENT_H_MAX - ORNAMENT_H_MIN));
            const cw = shapeH / sh.h;        // клетка фигуры, px
            const w = sh.w * cw;
            const h = shapeH;
            const pad = cw * ORNAMENT_PAD;
            if (w > zoneW - pad * 2) continue;

            const x = zone.x0 + pad + rand() * Math.max(0, zoneW - w - pad * 2);
            const y = pad + rand() * Math.max(0, H - h - pad * 2);

            const rect = { x, y, w, h };
            if (placed.some((p) => rectsOverlap(p, rect, cw * 0.5))) continue;
            placed.push(rect);

            const alpha = ORNAMENT_ALPHA_MIN + rand() * (ORNAMENT_ALPHA_MAX - ORNAMENT_ALPHA_MIN);
            out.push({ cells, cell: cw, x, y, w, h, alpha });
        }
    }

    return out;
}
