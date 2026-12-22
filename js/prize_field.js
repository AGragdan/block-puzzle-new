// Призовая игра: чистая логика уровня (без Pixi и DOM) — проверяется в Node.
//
// Правила уровня:
//   • на поле 8×8 ровно половина клеток (32) занята блоками-звёздами;
//   • звёзды лежат «как будто их ставили фигурами из набора» — ровные
//     горизонтальные полосы (line2…line5, точка), каждая полоса своего оттенка,
//     поэтому на поле читаются фигуры, а не сплошной ковёр;
//   • остальные 32 клетки — вырезы ровно под 6 фигур ленты. В ленте ВСЕГДА есть
//     «широкая H» из нашего набора (H8: 4×3, 8 клеток), одна вертикальная и одна
//     горизонтальная линия; ещё три фигуры — из набора (сумма клеток всех шести = 32);
//   • если поставить все 6 фигур в свои вырезы, доска в конце заполняется и все
//     линии сгорают — все звёзды убираются. Порядок установки проверяется
//     перебором: генератор возвращает заведомо выигрышный порядок (ленту).
//
// Почему проверяем порядок: строка сгорает, когда заполнены все её вырезы, а
// столбец — когда заполнены все его вырезы (звёзды в нём ещё не сгорели). Если
// столбец сгорит раньше строк, он обнулит их клетки и звёзды в этих строках уже
// не убрать. Поэтому решение симулируется: генератор ищет порядок установки, при
// котором в конце звёзд не остаётся.
import { BOARD_SIZE } from './layout.js';
import { getShapes } from './pieces.js';

// Значение клетки-звезды. Оттенки кодируются как STAR_VALUE + tintIndex.
export const STAR_VALUE = 100;
export const STAR_TINTS = [0xFFD24A, 0xFFB43C, 0xFFE07A, 0xFFC21F];

export const STAR_POINTS = 50;            // очки за каждую убранную звезду
export const PRIZE_SUPER_POINTS = 1000;   // суперприз за все звёзды
export const PRIZE_QUEUE_SIZE = 6;        // фигур в призовой ленте
export const PRIZE_STAR_CELLS = (BOARD_SIZE * BOARD_SIZE) / 2;   // половина поля

// Обязательная фигура приза — «широкая H» ИЗ НАШЕГО НАБОРА (js/pieces.js, H8):
// 4 клетки в ширину, 3 в высоту, 8 клеток. Отдельная константа нужна потому,
// что в ленту приза фигура подаётся шаблоном, а не через обычную выдачу.
//   x..x
//   xxxx
//   x..x
export const PRIZE_H_CELLS = [
    [0, 0], [3, 0],
    [0, 1], [1, 1], [2, 1], [3, 1],
    [0, 2], [3, 2],
];

const MAX_LEVEL_ATTEMPTS = 300;   // сколько раскладок пробуем, пока не найдём выигрышную
const ORDER_TRIES = 240;          // сколько порядков установки проверяем на раскладку
const PLACE_TRIES = 400;          // попыток поставить одну фигуру

const N = BOARD_SIZE;

export function isStar(value) {
    return value >= STAR_VALUE;
}

export function starTintIndex(value) {
    return isStar(value) ? (value - STAR_VALUE) % STAR_TINTS.length : 0;
}

export function countStars(grid) {
    let n = 0;
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) if (isStar(grid[r][c])) n++;
    }
    return n;
}

export function copyGrid(grid) {
    return grid.map(row => row.slice());
}

function shuffle(list, rand) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
        const j = (rand() * (i + 1)) | 0;
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
}

// ---------------- ПУЛЫ ФИГУР ----------------
function shapeInfo(cells) {
    let maxX = 0, maxY = 0;
    for (const [x, y] of cells) {
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    }
    return { cells, w: maxX + 1, h: maxY + 1, size: cells.length };
}

let pools = null;

// h — обязательная широкая «H»; vertical/horizontal — линии набора;
// extra — остальные фигуры, из которых добираются 3 «свободные».
export function getPrizePools() {
    if (pools) return pools;

    const vSeen = new Set();
    const hSeen = new Set();
    const eSeen = new Set();
    const vertical = [];
    const horizontal = [];
    const extra = [];

    for (const shape of getShapes()) {
        const info = shapeInfo(shape.cells);
        const key = info.cells.map(([x, y]) => `${x},${y}`).sort().join('|');

        if (info.w === 1 && info.h >= 3 && info.h <= 4) {
            const k = `v${info.h}`;
            if (!vSeen.has(k)) { vSeen.add(k); vertical.push(info); }
        }
        if (info.h === 1 && info.w >= 3 && info.w <= 5) {
            const k = `h${info.w}`;
            if (!hSeen.has(k)) { hSeen.add(k); horizontal.push(info); }
        }
        if (info.size >= 2 && info.size <= 6 && info.w <= 4 && info.h <= 3 && !eSeen.has(key)) {
            eSeen.add(key);
            extra.push(info);
        }
    }

    pools = { h: shapeInfo(PRIZE_H_CELLS), vertical, horizontal, extra };
    return pools;
}

// ---------------- ВЫБОР 6 ФИГУР ----------------
// Нужно ровно PRIZE_STAR_CELLS клеток: H + вертикальная линия + горизонтальная
// линия + три фигуры из набора.
function pickPrizePieces(rand) {
    const { h, vertical, horizontal, extra } = getPrizePools();
    const v = vertical[(rand() * vertical.length) | 0];
    const line = horizontal[(rand() * horizontal.length) | 0];
    const need = PRIZE_STAR_CELLS - h.size - v.size - line.size;

    for (let attempt = 0; attempt < 400; attempt++) {
        const a = extra[(rand() * extra.length) | 0];
        const b = extra[(rand() * extra.length) | 0];
        const rest = need - a.size - b.size;
        if (rest < 2 || rest > 8) continue;
        const third = extra.filter(s => s.size === rest);
        if (third.length === 0) continue;
        const c = third[(rand() * third.length) | 0];
        return [h, v, line, a, b, c];
    }
    return null;
}

// ---------------- РАЗМЕЩЕНИЕ ВЫРЕЗОВ ----------------
function cellsFree(piece, col, row, occupied) {
    if (col < 0 || row < 0 || col + piece.w > N || row + piece.h > N) return false;
    for (const [dx, dy] of piece.cells) {
        if (occupied[row + dy][col + dx]) return false;
    }
    return true;
}

function markCells(piece, col, row, occupied, value) {
    for (const [dx, dy] of piece.cells) occupied[row + dy][col + dx] = value;
}

// Раскладывает фигуры по полю без пересечений. Возвращает массив с col/row
// или null, если разложить не удалось.
function placePieces(pieces, rand) {
    const occupied = Array.from({ length: N }, () => new Array(N).fill(false));
    const placed = [];
    // Крупные фигуры ставим первыми — так проще найти место остальным.
    const order = pieces.slice().sort((a, b) => b.size - a.size);

    for (const piece of order) {
        let spot = null;
        for (let attempt = 0; attempt < PLACE_TRIES && !spot; attempt++) {
            const col = (rand() * (N - piece.w + 1)) | 0;
            const row = (rand() * (N - piece.h + 1)) | 0;
            if (cellsFree(piece, col, row, occupied)) spot = { col, row };
        }
        if (!spot) return null;
        markCells(piece, spot.col, spot.row, occupied, true);
        placed.push({ ...piece, col: spot.col, row: spot.row });
    }
    return placed;
}

// ---------------- ПОЛЕ ----------------
// Режем звездную полосу на куски не длиннее 5 клеток — каждый кусок читается
// как фигура набора (line2…line5 или точка).
function splitRun(len, rand) {
    const chunks = [];
    let left = len;
    while (left > 0) {
        if (left <= 5) { chunks.push(left); break; }
        const take = Math.min(left - 1, 3 + ((rand() * 3) | 0));
        chunks.push(take);
        left -= take;
    }
    return chunks;
}

// Собирает поле: 0 — вырез, STAR_VALUE + оттенок — звезда.
// Возвращает null, если на поле есть готовая линия или не удалось развести оттенки.
function buildGrid(placed, rand) {
    const holes = Array.from({ length: N }, () => new Array(N).fill(false));
    for (const piece of placed) {
        for (const [dx, dy] of piece.cells) holes[piece.row + dy][piece.col + dx] = true;
    }

    // Готовых линий на старте быть не должно (иначе они сгорят «сами»).
    for (let r = 0; r < N; r++) {
        let empty = true;
        for (let c = 0; c < N; c++) if (holes[r][c]) { empty = false; break; }
        if (empty) return null;
    }
    for (let c = 0; c < N; c++) {
        let empty = true;
        for (let r = 0; r < N; r++) if (holes[r][c]) { empty = false; break; }
        if (empty) return null;
    }

    const grid = Array.from({ length: N }, () => new Array(N).fill(0));
    let tintAbove = new Array(N).fill(-1);

    for (let r = 0; r < N; r++) {
        const nextAbove = new Array(N).fill(-1);
        let c = 0;
        while (c < N) {
            if (holes[r][c]) { c++; continue; }

            let end = c;
            while (end < N && !holes[r][end]) end++;
            const runLen = end - c;

            let offset = c;
            let prevTint = -1;
            for (const chunk of splitRun(runLen, rand)) {
                const used = new Set();
                if (prevTint >= 0) used.add(prevTint);      // сосед слева в этом же ряду
                for (let k = offset; k < offset + chunk; k++) {
                    if (tintAbove[k] >= 0) used.add(tintAbove[k]);
                }
                const free = [];
                for (let t = 0; t < STAR_TINTS.length; t++) if (!used.has(t)) free.push(t);
                if (free.length === 0) return null;   // не смогли развести оттенки
                const tint = free[(rand() * free.length) | 0];
                for (let k = offset; k < offset + chunk; k++) {
                    grid[r][k] = STAR_VALUE + tint;
                    nextAbove[k] = tint;
                }
                prevTint = tint;
                offset += chunk;
            }
            c = end;
        }
        tintAbove = nextAbove;
    }

    return grid;
}


// ---------------- ПРОВЕРКА РЕШЕНИЯ ----------------
// Ставит фигуры в их вырезы в заданном порядке и убирает линии. Возвращает
// число оставшихся звёзд (0 — этот порядок забирает все звёзды).
export function simulateSolution(grid, pieces) {
    const g = copyGrid(grid);

    for (const piece of pieces) {
        for (const [dc, dr] of piece.cells) {
            const c = piece.col + dc;
            const r = piece.row + dr;
            if (c < 0 || c >= N || r < 0 || r >= N || g[r][c] !== 0) {
                return { ok: false, starsLeft: countStars(g) };
            }
            g[r][c] = 1;
        }

        const rows = [];
        const cols = [];
        for (let r = 0; r < N; r++) {
            let full = true;
            for (let c = 0; c < N; c++) if (g[r][c] === 0) { full = false; break; }
            if (full) rows.push(r);
        }
        for (let c = 0; c < N; c++) {
            let full = true;
            for (let r = 0; r < N; r++) if (g[r][c] === 0) { full = false; break; }
            if (full) cols.push(c);
        }
        for (const r of rows) for (let c = 0; c < N; c++) g[r][c] = 0;
        for (const c of cols) for (let r = 0; r < N; r++) g[r][c] = 0;
    }

    return { ok: true, starsLeft: countStars(g) };
}

// Ищет порядок установки, при котором все звёзды сгорают. Возвращает массив
// фигур в этом порядке или null.
export function findWorkingOrder(grid, pieces, rand) {
    const indices = pieces.map((_, i) => i);
    const seen = new Set();

    for (let attempt = 0; attempt < ORDER_TRIES; attempt++) {
        const order = shuffle(indices, rand);
        const key = order.join(',');
        if (seen.has(key)) continue;
        seen.add(key);

        const seq = order.map(i => pieces[i]);
        const sim = simulateSolution(grid, seq);
        if (sim.ok && sim.starsLeft === 0) return seq;
    }
    return null;
}

// ---------------- ГЕНЕРАЦИЯ ----------------
// { grid, pieces } — pieces уже в выигрышном порядке установки, с координатами
// выреза (col/row) для проверки решения и тестов.
export function generatePrizeLevel(rand = Math.random) {
    for (let attempt = 0; attempt < MAX_LEVEL_ATTEMPTS; attempt++) {
        const picked = pickPrizePieces(rand);
        if (!picked) continue;

        const placed = placePieces(picked, rand);
        if (!placed) continue;

        const grid = buildGrid(placed, rand);
        if (!grid) continue;

        const order = findWorkingOrder(grid, placed, rand);
        if (!order) continue;

        const colors = shuffle([0, 1, 2, 3, 4, 5, 6], rand).slice(0, PRIZE_QUEUE_SIZE);
        const pieces = order.map((piece, i) => ({
            cells: piece.cells,
            colorIndex: colors[i],
            col: piece.col,
            row: piece.row,
            w: piece.w,
            h: piece.h,
            size: piece.size,
        }));

        return { grid, pieces };
    }
    return null;
}

