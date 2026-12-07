// Цветочная (вторая) призовая игра: чистая логика «массива» (без Pixi и DOM).
//
// Отличие от первой игры — ориентация: массив «едет» справа налево. Лента —
// это столбцы: первые BOARD_SIZE столбцов сразу ложатся на поле, остальные
// ждут справа. Когда игрок убирает вертикальную линию (столбец), массив
// сдвигается влево, а сверху справа приезжают новые столбцы.
import { BOARD_SIZE } from './layout.js';
import { buildGemGrid, PRIZE_CHEST_ROWS, CHEST_VALUE } from './prize_field.js';

const N = BOARD_SIZE;

// Сколько столбцов-звёзд идёт в ленте после стартовых (по аналогии с рядами).
export const FLORA_CHEST_COLS = PRIZE_CHEST_ROWS;                 // 3
export const FLORA_CONTENT_COLS = BOARD_SIZE + FLORA_CHEST_COLS;  // 11

// Один столбец-звезда: 2..4 клетки подряд (свободно ≥ 50 %).
function makeChestColumn(rand) {
    const col = new Array(N).fill(0);
    const len = 2 + ((rand() * 3) | 0);
    const start = (rand() * (N - len + 1)) | 0;
    for (let i = 0; i < len; i++) col[start + i] = CHEST_VALUE;
    return col;
}

function columnIsFull(grid, c) {
    for (let r = 0; r < N; r++) if (grid[r][c] === 0) return false;
    return true;
}

function columnIsEmpty(grid, c) {
    for (let r = 0; r < N; r++) if (grid[r][c] !== 0) return false;
    return true;
}

// Стартовая сетка N×N из фигур (та же, что в первой игре) → столбцы 0..N-1.
function gemToColumns(gem) {
    const columns = [];
    for (let c = 0; c < N; c++) {
        const col = new Array(N);
        for (let r = 0; r < N; r++) col[r] = gem[r][c];
        columns.push(col);
    }
    return columns;
}

// Вся лента: первые BOARD_SIZE столбцов — «самоцветное» поле из фигур, дальше
// справа идут FLORA_CHEST_COLS столбцов-звёзд. Готовых вертикальных линий быть
// не должно (иначе столбец сгорит на постороннем ходе).
export function generateFloraContent(rand = Math.random) {
    let lastGem = null;

    for (let attempt = 0; attempt < 120; attempt++) {
        const gem = buildGemGrid(rand);
        if (!gem) continue;
        lastGem = gem;

        // Стартовое поле должно быть без «готовых» линий и без вертикальных щелей:
        // ни один столбец не должен быть полностью заполнен ИЛИ полностью пуст.
        let bad = false;
        for (let c = 0; c < N && !bad; c++) {
            if (columnIsFull(gem, c) || columnIsEmpty(gem, c)) bad = true;
        }
        if (bad) continue;

        const content = gemToColumns(gem);
        for (let i = 0; i < FLORA_CHEST_COLS; i++) content.push(makeChestColumn(rand));
        return content;
    }

    // Страховка (крайне редко).
    const gem = lastGem || Array.from({ length: N }, (_, r) =>
        Array.from({ length: N }, (_, c) => ((c + r) % 8 === 0 ? 0 : 1 + ((c * 3 + r) % 7))));
    const content = gemToColumns(gem);
    for (let i = 0; i < FLORA_CHEST_COLS; i++) content.push(makeChestColumn(rand));
    return content;
}

// Первые N столбцов ленты — на поле, остальное ждёт справа (feed).
export function fillBoardFromFloraContent(grid, content) {
    for (let c = 0; c < N; c++) {
        const col = content[c];
        for (let r = 0; r < N; r++) grid[r][c] = col ? col[r] : 0;
    }
    return content.slice(N);
}

// Есть ли ещё звёзды в ленте (ещё не приехали справа).
export function floraFeedHasChests(feed) {
    for (const col of feed) {
        for (let r = 0; r < N; r++) if (col[r] === CHEST_VALUE) return true;
    }
    return false;
}

// Сколько непустых столбцов на поле (ширина структуры) — для «въезда».
export function filledCols(grid) {
    let n = 0;
    for (let c = 0; c < N; c++) {
        let empty = true;
        for (let r = 0; r < N; r++) if (grid[r][c] !== 0) { empty = false; break; }
        if (!empty) n++;
    }
    return n;
}

function getColumn(grid, c) {
    const col = new Array(N);
    for (let r = 0; r < N; r++) col[r] = grid[r][c];
    return col;
}

// Сдвиг при уборке вертикальных линий: удалённые столбцы исчезают, всё, что
// ПРАВЕЕ них, съезжает влево (взаимное положение блоков сохраняется), а справа
// приезжают новые столбцы из ленты. Возвращает число сдвинутых столбцов.
export function descendColumns(grid, feed, colIndices) {
    const k = colIndices.length;
    if (k <= 0) return 0;

    const drop = new Set(colIndices);
    const kept = [];
    for (let c = 0; c < N; c++) {
        if (!drop.has(c)) kept.push(getColumn(grid, c));
    }

    const added = [];
    for (let i = 0; i < k; i++) {
        added.push(feed.length > 0 ? feed.shift() : new Array(N).fill(0));
    }

    const result = kept.concat(added);   // новые столбцы — справа
    for (let c = 0; c < N; c++) {
        for (let r = 0; r < N; r++) grid[r][c] = result[c][r];
    }
    return k;
}

// По-столбцовый сдвиг для анимации: столбец рисуется на столько столбцов правее,
// на сколько убранных линий было ЛЕВЕЕ него. Столбцы левее убранной стоят на
// месте, новые столбцы въезжают из-за правого края. Значения — в столбцах.
export function descentColumnOffsets(clearedCols) {
    const cleared = clearedCols.slice().sort((a, b) => a - b);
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
