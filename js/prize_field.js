// Призовая игра: чистая логика «массива» (без Pixi и DOM).
//
// Массив — заранее сгенерированная лента рядов: первые BOARD_SIZE рядов сразу
// ложатся на поле, остальные ждут сверху. Когда игрок убирает горизонтальную
// линию, массив опускается ровно на столько же рядов, а сверху приезжают новые
// ряды из ленты. Относительные позиции блоков в массиве не меняются.
import { BOARD_SIZE } from './layout.js';

// Значение клетки-сундучка. Обычные блоки хранят 1..7 (индекс цвета+1).
export const CHEST_VALUE = 100;
export const CHEST_POINTS = 1000;         // ценность одного сундучка
export const PRIZE_MOVE_POINTS = 200;     // столько даёт каждый ход в призовой игре

export const PRIZE_FILL_RATIO = 0.5;      // в ряду свободно не меньше половины клеток
export const PRIZE_CHEST_LINE_LIMIT = 8;  // столько линий даётся, чтобы убрать сундуки
export const PRIZE_SUPER_REWARD = 100000;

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

// Вся лента: первые BOARD_SIZE рядов — стартовое поле с самоцветами, дальше
// сразу идут PRIZE_CHEST_ROWS рядов сундуков.
export function generateContent(rand = Math.random) {
    for (let attempt = 0; attempt < 60; attempt++) {
        const content = [];
        for (let i = 0; i < PRIZE_CONTENT_ROWS; i++) {
            content.push(makeRow(i >= BOARD_SIZE, rand));
        }
        if (!hasFullColumn(content)) return content;
    }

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

// Есть ли ещё сундучки в ленте (ещё не приехали на поле).
export function feedHasChests(feed) {
    for (const row of feed) {
        for (let c = 0; c < N; c++) if (row[c] === CHEST_VALUE) return true;
    }
    return false;
}
