// Призовая игра: чистая логика «массива» (без Pixi и DOM).
//
// Массив — заранее сгенерированная лента рядов: первые BOARD_SIZE рядов сразу
// ложатся на поле, остальные ждут сверху. Когда игрок убирает горизонтальную
// линию, массив опускается ровно на столько же рядов, а сверху приезжают новые
// ряды из ленты. Относительные позиции блоков в массиве не меняются.
import { BOARD_SIZE } from './layout.js';
import { getShapes } from './pieces.js';

// Значение клетки-сундучка. Обычные блоки хранят 1..7 (индекс цвета+1).
export const CHEST_VALUE = 100;
export const CHEST_POINTS = 100;          // ценность одного спецблока-звезды
export const PRIZE_MOVE_POINTS = 200;     // столько даёт каждый ход в призовой игре

export const PRIZE_FILL_RATIO = 0.5;      // в ряду свободно не меньше половины клеток
export const PRIZE_CHEST_LINE_LIMIT = 8;  // столько линий даётся, чтобы убрать сундуки

// Суперприз за прохождение призовой игры — свой для каждой.
export const PRIZE_SUPER_CLASSIC = 1000;   // первая (призовая)
export const PRIZE_SUPER_FLORA = 3000;     // цветочная
export const PRIZE_SUPER_VOLCANIC = 5000;  // вулканическая

// Над стартовыми 8 рядами сразу идут сундуки: как только массив поедет вниз,
// на следующих линиях обнаруживаются сундучки.
export const PRIZE_CHEST_ROWS = 3;
export const PRIZE_CONTENT_ROWS = BOARD_SIZE + PRIZE_CHEST_ROWS;

export const PRIZE_QUEUE_MAX_CELLS = 5;   // крупнее этого в ленту призовой игры не подаём

const N = BOARD_SIZE;

export function countBlocks(grid) {
    let n = 0;
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) if (grid[r][c] !== 0) n++;
    }
    return n;
}

export function countChests(grid) {
    let n = 0;
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) if (grid[r][c] === CHEST_VALUE) n++;
    }
    return n;
}

// Сундучки снова становятся обычными блоками (выход из режима).
export function normalizeChests(grid, rand = Math.random) {
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
            if (grid[r][c] === CHEST_VALUE) grid[r][c] = 1 + ((rand() * 7) | 0);
        }
    }
}

function rowIsEmpty(row) {
    for (let c = 0; c < N; c++) if (row[c] !== 0) return false;
    return true;
}

// Сколько непустых рядов на поле (высота структуры) — нужна для «въезда».
export function filledRows(grid) {
    let n = 0;
    for (let r = 0; r < N; r++) if (!rowIsEmpty(grid[r])) n++;
    return n;
}

// ---------------- ГЕНЕРАЦИЯ ЛЕНТЫ ----------------

// Один ряд ленты: горизонтальная фигура из 2..4 клеток (свободно ≥ 50 %).
function makeRow(chest, rand) {
    const row = new Array(N).fill(0);
    const len = 2 + ((rand() * 3) | 0);
    const start = (rand() * (N - len + 1)) | 0;
    const value = chest ? CHEST_VALUE : 1 + ((rand() * 7) | 0);
    for (let i = 0; i < len; i++) row[start + i] = value;
    return row;
}

// Полная колонка в любом окне из N рядов: иначе готовая линия появится сама
// (и сгорит на постороннем ходе — это выглядит как баг).
function hasFullColumn(content) {
    for (let top = 0; top + N <= content.length; top++) {
        for (let c = 0; c < N; c++) {
            let all = true;
            for (let k = 0; k < N; k++) {
                if (content[top + k][c] === 0) { all = false; break; }
            }
            if (all) return true;
        }
    }
    return false;
}

// -------- «Самоцветный» массив из фигур нашего набора (js/pieces.js) --------
// Раньше каждый ряд был одной горизонтальной полосой одного цвета, из-за чего
// массив выглядел как набор горизонтальных фигур 3/4/5 блоков. Теперь стартовое
// поле собирается как коллаж из реальных фигур набора: каждая фигура красится
// одним цветом, а её соседи — другим. В итоге в массиве читаются I, O, L, T, S,
// крест, уголок и другие формы, а не полосы.
const PRIZE_SHAPE_MIN_CELLS = 2;
const PRIZE_SHAPE_MAX_CELLS = 6;
const PRIZE_COLOR_COUNT = 7;

let prizeShapePool = null;
function getPrizeShapePool() {
    if (prizeShapePool) return prizeShapePool;
    const pool = [];
    for (const shape of getShapes()) {
        const n = shape.cells.length;
        if (n < PRIZE_SHAPE_MIN_CELLS || n > PRIZE_SHAPE_MAX_CELLS) continue;
        let maxX = 0, maxY = 0;
        for (const [x, y] of shape.cells) {
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
        }
        pool.push({ cells: shape.cells, w: maxX + 1, h: maxY + 1, n });
    }
    prizeShapePool = pool;
    return pool;
}

const NEIGHBORS4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

// Собирает стартовое поле N×N как коллаж фигур. В каждом ряду не больше `cap`
// блоков (свободно ≥ PRIZE_FILL_RATIO) и каждый ряд непустой. Возвращает сетку
// (0 — пусто, 1..7 — цвет фигуры) или null, если собрать не удалось.
// Экспортируется: цветочная призовая игра (горизонтальная) использует ту же сетку.
export function buildGemGrid(rand) {
    const pool = getPrizeShapePool();
    if (pool.length === 0) return null;

    const cap = Math.max(1, Math.floor(N * (1 - PRIZE_FILL_RATIO)));
    const grid = Array.from({ length: N }, () => new Array(N).fill(0));
    const rowCount = new Array(N).fill(0);

    // Цвет, не совпадающий с цветом уже стоящих 4-соседей, — чтобы фигуры
    // не «слипались» в один цветной ком и читались по отдельности.
    // Возвращает 0, если свободных цветов нет (тогда фигуру не ставим).
    const pickColor = (cells) => {
        const used = new Set();
        for (const [c, r] of cells) {
            for (const [dc, dr] of NEIGHBORS4) {
                const nc = c + dc, nr = r + dr;
                if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue;
                if (grid[nr][nc] !== 0) used.add(grid[nr][nc]);
            }
        }
        const available = [];
        for (let v = 1; v <= PRIZE_COLOR_COUNT; v++) if (!used.has(v)) available.push(v);
        if (available.length === 0) return 0;
        return available[(rand() * available.length) | 0];
    };

    const tryPlace = (shape, col, row) => {
        if (col + shape.w > N || row + shape.h > N) return false;
        const cells = [];
        const addPerRow = new Array(N).fill(0);
        for (const [dx, dy] of shape.cells) {
            const c = col + dx, r = row + dy;
            if (grid[r][c] !== 0) return false;
            cells.push([c, r]);
            addPerRow[r]++;
        }
        for (let r = 0; r < N; r++) {
            if (rowCount[r] + addPerRow[r] > cap) return false;
        }
        const color = pickColor(cells);
        if (color === 0) return false;                  // все цвета заняты соседями
        for (const [c, r] of cells) grid[r][c] = color;
        for (let r = 0; r < N; r++) rowCount[r] += addPerRow[r];
        return true;
    };

    const targetCells = Math.round(N * N * 0.45);       // ≈ половина минус запас
    let placedCells = 0;

    for (let step = 0; step < 600 && placedCells < targetCells; step++) {
        const shape = pool[(rand() * pool.length) | 0];
        const maxCol = N - shape.w;
        const maxRow = N - shape.h;
        if (maxCol < 0 || maxRow < 0) continue;
        const col = (rand() * (maxCol + 1)) | 0;
        const row = (rand() * (maxRow + 1)) | 0;
        if (tryPlace(shape, col, row)) placedCells += shape.n;
    }

    // Пустые ряды дорисовываем горизонтальной «доминошкой» — массив не рвётся.
    for (let r = 0; r < N; r++) {
        if (rowCount[r] > 0) continue;
        const len = 2;
        const start = (rand() * (N - len + 1)) | 0;
        const cells = [];
        for (let i = 0; i < len; i++) cells.push([start + i, r]);
        let color = pickColor(cells);
        if (color === 0) color = 1 + ((rand() * PRIZE_COLOR_COUNT) | 0);
        for (const [c] of cells) { grid[r][c] = color; rowCount[r]++; }
    }

    return grid;
}

// Вся лента: первые BOARD_SIZE рядов — «самоцветное» стартовое поле из фигур,
// дальше сразу идут PRIZE_CHEST_ROWS рядов сундучков (теперь изображаются
// звёздами). Готовых колонок в любом окне из N рядов быть не должно.
export function generateContent(rand = Math.random) {
    for (let attempt = 0; attempt < 120; attempt++) {
        const gem = buildGemGrid(rand);
        if (!gem) continue;
        const content = gem.slice();
        for (let i = 0; i < PRIZE_CHEST_ROWS; i++) content.push(makeRow(true, rand));
        if (!hasFullColumn(content)) return content;
    }

    // Страховка (крайне редко): простые горизонтальные ряды, как раньше.
    const fallback = [];
    for (let i = 0; i < PRIZE_CONTENT_ROWS; i++) {
        fallback.push(makeRow(i >= BOARD_SIZE, rand));
    }
    return fallback;
}

// Первые N рядов ленты — на поле, остальное остаётся в ленте (feed).
export function fillBoardFromContent(grid, content) {
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
            grid[r][c] = content[r] ? content[r][c] : 0;
        }
    }
    return content.slice(N);
}

// ---------------- ДВИЖЕНИЕ МАССИВА ----------------

// Опускание после убранных горизонтальных линий: удалённые ряды исчезают, всё,
// что выше, съезжает вниз без изменения взаимного положения блоков, а сверху
// приезжают новые ряды из ленты. Возвращает число опущенных рядов.
export function descendRows(grid, feed, rowIndices) {
    const k = rowIndices.length;
    if (k <= 0) return 0;

    const drop = new Set(rowIndices);
    const kept = [];
    for (let r = 0; r < N; r++) {
        if (!drop.has(r)) kept.push(grid[r].slice());
    }

    const added = [];
    for (let i = 0; i < k; i++) {
        added.push(feed.length > 0 ? feed.shift() : new Array(N).fill(0));
    }

    const result = added.concat(kept);
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) grid[r][c] = result[r][c];
    }
    return k;
}

// По-рядный сдвиг для анимации опускания: ряд опускается на столько рядов,
// сколько убранных линий было НИЖЕ него. Ряды ниже убранной линии стоят на
// месте, новые ряды сверху въезжают из-за края поля. Значения — в рядах
// (отрицательные — содержимое рисуется выше).
export function descentOffsets(clearedRows) {
    const cleared = clearedRows.slice().sort((a, b) => a - b);
    const k = cleared.length;
    const offsets = new Array(N).fill(0);
    if (k === 0) return offsets;

    for (let r = 0; r < k && r < N; r++) offsets[r] = -k;

    let finalIndex = k;
    for (let o = 0; o < N; o++) {
        if (cleared.includes(o)) continue;
        if (finalIndex >= N) break;
        offsets[finalIndex] = -cleared.filter(c => c > o).length;
        finalIndex++;
    }
    return offsets;
}

// ---------------- ПОДЪЁМ МАССИВА (вулканическая игра) ----------------

// Обратный сдвиг: удалённые ряды исчезают, всё, что НИЖЕ них, съезжает вверх,
// а снизу приезжают новые ряды. Возвращает число сдвинутых рядов.
export function ascendRows(grid, feed, rowIndices) {
    const k = rowIndices.length;
    if (k <= 0) return 0;

    const drop = new Set(rowIndices);
    const kept = [];
    for (let r = 0; r < N; r++) {
        if (!drop.has(r)) kept.push(grid[r].slice());
    }

    const added = [];
    for (let i = 0; i < k; i++) {
        added.push(feed.length > 0 ? feed.shift() : new Array(N).fill(0));
    }

    const result = kept.concat(added);   // новые ряды — снизу
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) grid[r][c] = result[r][c];
    }
    return k;
}

// По-рядный сдвиг для анимации ПОДЪЁМА: ряд рисуется на столько рядов НИЖЕ,
// на сколько убранных линий было ВЫШЕ него. Новые ряды въезжают снизу.
export function ascentOffsets(clearedRows) {
    const cleared = clearedRows.slice().sort((a, b) => a - b);
    const k = cleared.length;
    const offsets = new Array(N).fill(0);
    if (k === 0) return offsets;

    let newIndex = 0;
    for (let o = 0; o < N; o++) {
        if (cleared.includes(o)) continue;
        offsets[newIndex] = cleared.filter(c => c < o).length;
        newIndex++;
    }
    for (let i = newIndex; i < N; i++) offsets[i] = k;
    return offsets;
}

// Есть ли ещё сундучки в ленте (ещё не приехали на поле).
export function feedHasChests(feed) {
    for (const row of feed) {
        for (let c = 0; c < N; c++) if (row[c] === CHEST_VALUE) return true;
    }
    return false;
}
