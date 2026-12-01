import { getGrid, canPlaceAnywhere, getComboLines, shapeCanClearLine } from './core.js';
import { BOARD_SIZE } from './layout.js';

function rotate90(cells) {
    let minX = Infinity, minY = Infinity;
    const rotated = cells.map(([x, y]) => {
        const nx = y;
        const ny = -x;
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        return [nx, ny];
    });
    return rotated.map(([x, y]) => [x - minX, y - minY]);
}

function getRotations(cells) {
    const variants = [];
    let current = cells;
    const seen = new Set();
    for (let i = 0; i < 4; i++) {
        const key = current.map(c => c.join(',')).sort().join('|');
        if (!seen.has(key)) {
            seen.add(key);
            variants.push(current);
        }
        current = rotate90(current);
    }
    return variants;
}

const BASE_SHAPES = {
    dot: [[0,0]],
    line2: [[0,0],[1,0]],
    line3: [[0,0],[1,0],[2,0]],
    line4: [[0,0],[1,0],[2,0],[3,0]],
    line5: [[0,0],[1,0],[2,0],[3,0],[4,0]],
    diag2: [[0,0],[1,1]],
    diag3: [[0,0],[1,1],[2,2]],
    diag4: [[0,0],[1,1],[2,2],[3,3]],
    square2: [[0,0],[1,0],[0,1],[1,1]],
    square3: [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],
    rect23: [[0,0],[1,0],[0,1],[1,1],[0,2],[1,2]],
    cross: [[1,0],[0,1],[1,1],[2,1],[1,2]],
    L4: [[0,0],[0,1],[0,2],[1,2]],
    L5: [[0,0],[0,1],[0,2],[1,0],[2,0]],
    T5: [[0,0],[1,0],[2,0],[1,1],[1,2]],
    P5: [[0,0],[1,0],[2,0],[0,1],[2,1]],
    corner3: [[0,0],[0,1],[1,1]],
    complex6: [[0,0],[0,1],[0,2],[1,0],[1,1],[2,0]],
    complex8: [[1,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2],[1,3]],
    T4: [[1,0],[0,1],[1,1],[2,1]],
    rect24: [[0,0],[1,0],[2,0],[3,0],[0,1],[1,1],[2,1],[3,1]],
    complex12: [[0,0],[1,0],[0,1],[1,1],[0,2],[1,2],[2,2],[3,2],[0,3],[1,3],[2,3],[3,3]],
    S4: [[0,0],[0,1],[1,1],[1,2]],
    bracket6: [[0,0],[1,0],[0,1],[0,2],[0,3],[1,3]],
    H8: [[0,0],[3,0],[0,1],[1,1],[2,1],[3,1],[0,2],[3,2]],
    step8: [[0,0],[1,0],[0,1],[1,1],[1,2],[2,2],[1,3],[2,3]],
    snake6: [[1,0],[0,1],[1,1],[2,2],[3,2],[2,3]],
    complex10: [[0,0],[1,0],[2,0],[3,0],[1,1],[2,1],[1,2],[2,2],[1,3],[2,3]],
    hook8: [[0,0],[0,1],[2,1],[0,2],[1,2],[2,2],[0,3],[1,3]],
    rim8: [[0,0],[1,0],[2,0],[3,0],[0,1],[3,1],[3,2],[3,3]],
    corner5: [[0,0],[0,1],[1,1],[0,2],[1,2]],
};

const SHAPES = [];
function addShape(cells, wEmpty, wMid, wFull) { SHAPES.push({ cells, wEmpty, wMid, wFull }); }
function addRotations(cells, wEmpty, wMid, wFull) {
    for (const rot of getRotations(cells)) addShape(rot, wEmpty, wMid, wFull);
}

addShape(BASE_SHAPES.dot, 1, 10, 30);
addRotations(BASE_SHAPES.line2, 5, 15, 25);
addRotations(BASE_SHAPES.line3, 10, 15, 20);
addRotations(BASE_SHAPES.line4, 15, 10, 10);
addRotations(BASE_SHAPES.line5, 20, 5, 3);
addRotations(BASE_SHAPES.diag2, 5, 12, 15);
addRotations(BASE_SHAPES.diag3, 10, 10, 10);
addRotations(BASE_SHAPES.diag4, 12, 5, 3);
addShape(BASE_SHAPES.square2, 15, 15, 10);
addShape(BASE_SHAPES.square3, 10, 2, 1);
addRotations(BASE_SHAPES.rect23, 10, 5, 2);
addShape(BASE_SHAPES.cross, 10, 8, 5);
addRotations(BASE_SHAPES.L4, 10, 8, 5);
addRotations(BASE_SHAPES.L5, 12, 6, 2);
addRotations(BASE_SHAPES.T5, 10, 5, 2);
addRotations(BASE_SHAPES.P5, 10, 4, 2);
addRotations(BASE_SHAPES.corner3, 5, 10, 15);
addRotations(BASE_SHAPES.complex6, 12, 4, 1);
addRotations(BASE_SHAPES.bracket6, 12, 4, 1);
addRotations(BASE_SHAPES.complex8, 15, 2, 1);
addRotations(BASE_SHAPES.T4, 10, 8, 4);
addRotations(BASE_SHAPES.rect24, 12, 4, 1);
addRotations(BASE_SHAPES.complex12, 15, 2, 1);
addRotations(BASE_SHAPES.S4, 10, 8, 5);
addRotations(BASE_SHAPES.H8, 8, 4, 2);
addRotations(BASE_SHAPES.step8, 8, 4, 2);
addRotations(BASE_SHAPES.snake6, 10, 5, 3);
addRotations(BASE_SHAPES.complex10, 15, 2, 1);
addRotations(BASE_SHAPES.hook8, 15, 2, 1);
addRotations(BASE_SHAPES.rim8, 15, 2, 1);
addRotations(BASE_SHAPES.corner5, 10, 5, 3);

let queue = [];
let nextId = 1;
const QUEUE_MAX = 3;
let allowComboAssist = false;

// Правила выдачи:
//   • основная выдача — одна из LARGE_BAND самых крупных фигур, которые
//     гарантированно встают на текущее поле;
//   • когда на поле влезают только фигуры ≤ SMALL_LIMIT клеток — выдаём их
//     по одной из перемешанного мешка, без повторов;
//   • «штраф»: если выданной мелкой фигурой можно было убрать линию, а игрок
//     поставил её так, что линия не убралась — следующая фигура равновероятно
//     любая из всего списка.
const SMALL_LIMIT = 4;   // «мелкая» фигура — 4 клетки и меньше
const LARGE_BAND = 5;    // сколько самых крупных размеров участвует в розыгрыше
export const PRICE_TAG_MAX = 99;   // больше двух цифр ценник не показывает

// Мешок мелких фигур: каждая выдаётся один раз за проход, порядок перемешан
let smallBag = [];

// Одноразовый штраф после упущенной возможности убрать линию
let forceUniformNext = false;

function makeShape(template) {
    return {
        id: nextId++,
        cells: template.cells,
        colorIndex: Math.floor(Math.random() * 7),
        // «Ценник» фигуры: 1 — значок ещё не показывается. Растёт на 1 за каждый
        // ход игрока, пока фигура стоит в ленте, и умножает очки за установку.
        priceTag: 1,
        // Флажок ставится в момент выдачи: этой мелкой фигурой прямо сейчас
        // можно убрать линию. Нужен, чтобы честно наказывать только за
        // упущенную возможность.
        couldClear: template.cells.length <= SMALL_LIMIT && shapeCanClearLine(template),
    };
}

export function createHammer() {
    return {
        id: nextId++,
        cells: [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],
        colorIndex: 0,
        isHammer: true,
    };
}

function getFillRatio() {
    const grid = getGrid();
    let filled = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (grid[r][c] !== 0) filled++;
        }
    }
    return filled / (BOARD_SIZE * BOARD_SIZE);
}

// Взвешенный рандом по заполненности поля. Используется в «паническом» режиме
// и как страховка, когда на поле не влезает ни одна фигура.
function pickWeightedShape() {
    const fill = getFillRatio();
    let zone = 1;
    let blend = 0;

    if (fill <= 0.3) { zone = 0; blend = fill / 0.3; }
    else if (fill >= 0.7) { zone = 2; blend = (fill - 0.7) / 0.3; }
    else { zone = 1; blend = 0; }

    const weights = SHAPES.map(s => {
        let w1, w2;
        if (zone === 0) { w1 = s.wEmpty; w2 = s.wMid; }
        else if (zone === 1) { return s.wMid; }
        else { w1 = s.wMid; w2 = s.wFull; }
        return w1 + (w2 - w1) * blend;
    });

    const total = weights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * total;
    let chosen = SHAPES[0];

    for (let i = 0; i < SHAPES.length; i++) {
        roll -= weights[i];
        if (roll <= 0) { chosen = SHAPES[i]; break; }
    }

    return chosen;
}

// Канонический ключ фигуры: одинаковый для всех её поворотов,
// чтобы одна и та же фигура не выпадала дважды за проход.
function normalizeCells(cells) {
    let minX = Infinity, minY = Infinity;
    for (const [x, y] of cells) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
    }
    return cells
        .map(([x, y]) => [x - minX, y - minY])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .map(c => c.join(','))
        .join('|');
}

function canonicalKey(cells) {
    const variants = [];
    let current = cells;
    for (let i = 0; i < 4; i++) {
        variants.push(normalizeCells(current));
        current = rotate90(current);
    }
    variants.sort();
    return variants[0];
}

// Мешок мелких фигур: все уникальные фигуры ≤ SMALL_LIMIT клеток,
// перемешанные случайно. Повороты одной фигуры считаются одной фигурой.
function buildSmallBag() {
    const groups = new Map();
    for (const s of SHAPES) {
        if (s.cells.length > SMALL_LIMIT) continue;
        const key = canonicalKey(s.cells);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(s);
    }

    const bags = Array.from(groups.values());
    for (let i = bags.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bags[i], bags[j]] = [bags[j], bags[i]];
    }
    return bags;
}

// Следующая мелкая фигура с гарантией установки.
// Группы, которые сейчас не влезают, пропускаем — они останутся на потом.
function pickSmallFitting() {
    if (smallBag.length === 0) smallBag = buildSmallBag();

    for (let i = 0; i < smallBag.length; i++) {
        const fitting = smallBag[i].filter(s => canPlaceAnywhere(s));
        if (fitting.length === 0) continue;
        smallBag.splice(i, 1);
        return fitting[Math.floor(Math.random() * fitting.length)];
    }

    return null;
}

// Одна из LARGE_BAND самых крупных влезающих фигур, выбранная случайным образом.
function pickFromTopSizes(fitting) {
    const sizes = [];
    for (const s of fitting) {
        if (!sizes.includes(s.cells.length)) sizes.push(s.cells.length);
    }
    sizes.sort((a, b) => b - a);

    const band = sizes.slice(0, LARGE_BAND);
    const candidates = fitting.filter(s => band.includes(s.cells.length));
    return candidates[Math.floor(Math.random() * candidates.length)];
}

function pickShape() {
    // Подыгрывание: серия комбо жива (comboLines >= 3), и в ленте нет фигуры,
    // которая может закрыть хотя бы одну линию. С шансом 50% выдаём такую фигуру.
    if (allowComboAssist && getComboLines() >= 3) {
        const queueHas = queue.some(s => !s.isHammer && shapeCanClearLine(s));
        if (!queueHas) {
            const candidates = SHAPES.filter(s => shapeCanClearLine(s));
            if (candidates.length > 0 && Math.random() < 1.0) {
                const chosen = candidates[Math.floor(Math.random() * candidates.length)];
                allowComboAssist = false; // одна подмена за ход
                return {
                    id: nextId++,
                    cells: chosen.cells,
                    colorIndex: Math.floor(Math.random() * 7),
                };
            }
        }
    }

    // Штраф за упущенную линию: ровно одна фигура, случайная из всего списка.
    if (forceUniformNext) {
        forceUniformNext = false;
        return makeShape(SHAPES[Math.floor(Math.random() * SHAPES.length)]);
    }

    // Что вообще влезает на текущее поле
    const fitting = [];
    let maxCells = 0;
    for (const s of SHAPES) {
        if (!canPlaceAnywhere(s)) continue;
        fitting.push(s);
        if (s.cells.length > maxCells) maxCells = s.cells.length;
    }

    // Ни одна фигура не влезает (игра фактически проиграна) — взвешенный рандом.
    if (fitting.length === 0) {
        return makeShape(pickWeightedShape());
    }

    // Основной режим: одна из 5 самых крупных влезающих фигур.
    if (maxCells > SMALL_LIMIT) {
        return makeShape(pickFromTopSizes(fitting));
    }

    // Зажатое поле: только мелкие фигуры, каждая — один раз за проход.
    const small = pickSmallFitting();
    if (small) return makeShape(small);

    // Мешок исчерпан, но влезает только мелочь — берём самую крупную из влезающих.
    const best = fitting.filter(s => s.cells.length === maxCells);
    return makeShape(best[Math.floor(Math.random() * best.length)]);
}

// Цвет для первых трёх фигур: обязательно разный.
function pickUnusedColor(usedColors) {
    const available = [];
    for (let i = 0; i < 7; i++) {
        if (!usedColors.has(i)) available.push(i);
    }
    if (available.length === 0) return Math.floor(Math.random() * 7);
    return available[Math.floor(Math.random() * available.length)];
}

// Фигура для стартовой ленты: форма должна быть новой (повороты — та же форма).
// Сначала пробуем обычную выдачу, чтобы сохранить распределение, а если долго
// попадаются только повторы — берём любую влезающую фигуру с новой формой.
function pickOpeningShape(usedForms) {
    for (let attempt = 0; attempt < 30; attempt++) {
        const candidate = pickShape();
        if (!usedForms.has(canonicalKey(candidate.cells))) return candidate;
    }

    const fitting = SHAPES.filter(s =>
        canPlaceAnywhere(s) && !usedForms.has(canonicalKey(s.cells))
    );
    const pool = fitting.length > 0 ? fitting : SHAPES;
    return makeShape(pool[Math.floor(Math.random() * pool.length)]);
}

export function initQueue() {
    queue = [];
    nextId = 1;
    allowComboAssist = false;
    smallBag = [];
    forceUniformNext = false;

    // Правило только для старта игры: первые три фигуры — разные по форме
    // (не просто разворот) и разного цвета. Дальше выдача обычная.
    const usedForms = new Set();
    const usedColors = new Set();
    while (queue.length < QUEUE_MAX) {
        const shape = pickOpeningShape(usedForms);
        shape.colorIndex = pickUnusedColor(usedColors);
        usedForms.add(canonicalKey(shape.cells));
        usedColors.add(shape.colorIndex);
        queue.push(shape);
    }
}

export function getQueue() { return queue; }
export function getAt(index) { return queue[index]; }

// index — слот, который убираем; clearedLines — были ли убраны линии этим ходом.
// • Линия убрана → обычная выдача и свежий мешок мелких фигур.
// • Мелкой фигурой можно было убрать линию, а игрок этого не сделал →
//   следующая фигура будет равновероятно любой из всего списка.
export function removeAt(index, clearedLines = false) {
    const removed = queue[index];
    queue.splice(index, 1);

    // «Ценник»: у каждой оставшейся фигуры +1 за ход игрока
    for (const s of queue) {
        if (s.isHammer) continue;
        s.priceTag = Math.min(PRICE_TAG_MAX, (s.priceTag || 1) + 1);
    }

    if (clearedLines) {
        smallBag = [];   // линия убрана — мешок мелких фигур начинаем заново
    } else if (removed && removed.couldClear) {
        forceUniformNext = true;
    }

    allowComboAssist = true;
    while (queue.length < QUEUE_MAX) queue.push(pickShape());
    allowComboAssist = false;
}

export function replaceWithHammer(index) {
    if (index >= 0 && index < queue.length) {
        queue[index] = createHammer();
    }
}

export function resetQueue() {
    initQueue();
}

// Гарантированная фигура «второго шанса»: максимально большая по числу клеток
// среди тех, что можно поставить на текущее поле. Без эффектов и надписей.
// Встаёт в крайне правый слот (queue[QUEUE_MAX - 1]), въезжая справа как обычная фигура.
export function giveGuaranteedShape() {
    const candidates = SHAPES.filter(s => canPlaceAnywhere(s));
    if (candidates.length === 0) return false;

    let maxCells = 0;
    for (const s of candidates) {
        if (s.cells.length > maxCells) maxCells = s.cells.length;
    }
    const best = candidates.filter(s => s.cells.length === maxCells);
    const chosen = best[Math.floor(Math.random() * best.length)];

    const shape = makeShape(chosen);

    if (queue.length === 0) {
        queue.push(shape);
    } else {
        queue[QUEUE_MAX - 1] = shape;
    }
    return true;
}