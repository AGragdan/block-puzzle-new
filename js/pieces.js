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

// ============================================================================
// ⚠️  НАБОР ФИГУР СОГЛАСОВАН С ВЛАДЕЛЬЦЕМ ПРОЕКТА.
// Удалять, заменять или «оптимизировать» фигуры из BASE_SHAPES и вызовы
// addShape/addRotations НИЖЕ БЕЗ ЯВНОГО ПИСЬМЕННОГО СОГЛАСОВАНИЯ НЕЛЬЗЯ.
// Набор уже один раз теряли, когда js/pieces.js переписали под эталон BP.zip
// (см. CHANGELOG за 2026-12-01 и 2026-12-02) — потом восстанавливали вручную.
// Меняешь состав фигур — сначала согласуй, затем обнови PROJECT_STATE.md (§4)
// и CHANGELOG.md и прогони .tmp_sim/shapes_inventory_test.mjs.
// ============================================================================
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

    // --- «Сложные» фигуры (согласованы с владельцем проекта, НЕ УДАЛЯТЬ) ---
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
addRotations(BASE_SHAPES.complex8, 15, 2, 1);
addRotations(BASE_SHAPES.T4, 10, 8, 4);
addRotations(BASE_SHAPES.rect24, 12, 4, 1);
addRotations(BASE_SHAPES.complex12, 15, 2, 1);
addRotations(BASE_SHAPES.S4, 10, 8, 5);

// «Сложные» фигуры — согласованный набор владельца проекта (НЕ УДАЛЯТЬ).
// Веса сохранены из исходной версии js/pieces.js.
addRotations(BASE_SHAPES.bracket6, 12, 4, 1);
addRotations(BASE_SHAPES.H8, 8, 4, 2);
addRotations(BASE_SHAPES.step8, 8, 4, 2);
addRotations(BASE_SHAPES.snake6, 10, 5, 3);
addRotations(BASE_SHAPES.complex10, 15, 2, 1);
addRotations(BASE_SHAPES.hook8, 15, 2, 1);
addRotations(BASE_SHAPES.rim8, 15, 2, 1);
addRotations(BASE_SHAPES.corner5, 10, 5, 3);

// Стартовый пул: верхние размерные группы. С полным набором это 12/10/9/8/6
// клеток (5 групп), поэтому первые три фигуры игры не бывают мелкими.
const OPENING_LARGE_BAND = 5;
const OPENING_SIZES = new Set(
    [...new Set(SHAPES.map(s => s.cells.length))]
        .sort((a, b) => b - a)
        .slice(0, OPENING_LARGE_BAND)
);
const OPENING_SHAPES = SHAPES.filter(s => OPENING_SIZES.has(s.cells.length));

let queue = [];
let nextId = 1;
const QUEUE_MAX = 3;
export const PRICE_TAG_MAX = 99;
// Комбо-ассист включается, когда серия уже стала комбо (2 линии подряд).
const COMBO_ASSIST_MIN = 2;
// Ограничение размера фигур в ленте (0 — без ограничения). Включается призовой
// игрой: туда подаются только фигуры не крупнее PRIZE_QUEUE_MAX_CELLS.
let maxShapeCells = 0;

export function setQueueSizeLimit(maxCells) {
    maxShapeCells = maxCells > 0 ? maxCells : 0;
}

// Пул фигур для подачи в ленту (с учётом ограничения размера).
function getDrawPool() {
    return maxShapeCells > 0 ? SHAPES.filter(s => s.cells.length <= maxShapeCells) : SHAPES;
}

function makeShape(template) {
    return {
        id: nextId++,
        cells: template.cells,
        colorIndex: Math.floor(Math.random() * 7),
        priceTag: 1,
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

function pickWeightedShape(pool = SHAPES) {
    const fill = getFillRatio();
    let zone = 1;
    let blend = 0;

    if (fill <= 0.3) { zone = 0; blend = fill / 0.3; }
    else if (fill >= 0.7) { zone = 2; blend = (fill - 0.7) / 0.3; }
    else { zone = 1; blend = 0; }

    const weights = pool.map(s => {
        let w1, w2;
        if (zone === 0) { w1 = s.wEmpty; w2 = s.wMid; }
        else if (zone === 1) { return s.wMid; }
        else { w1 = s.wMid; w2 = s.wFull; }
        return w1 + (w2 - w1) * blend;
    });

    const total = weights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * total;
    let chosen = pool[0];

    for (let i = 0; i < pool.length; i++) {
        roll -= weights[i];
        if (roll <= 0) { chosen = pool[i]; break; }
    }

    return chosen;
}

// clearedLines — этим ходом игрок убрал линию (пришёл из removeAt).
function pickShape(clearedLines = false) {
    // 1) Бонусный режим. Комбо-ассист: если серия активна и в очереди нет
    // фигуры, способной убрать линию, выдаём одну из фигур, которой можно
    // продолжить серию. Это срабатывает только когда ход реально возможен,
    // и не гарантирует конкретную фигуру — только что продолжение будет
    // доступно. Приоритет у ассиста выше правила из п.2.
    if (getComboLines() >= COMBO_ASSIST_MIN) {
        const queueHasClear = queue.some(s => !s.isHammer && shapeCanClearLine(s));
        if (!queueHasClear) {
            const candidates = getDrawPool().filter(s => shapeCanClearLine(s));
            if (candidates.length > 0) {
                const chosen = candidates[Math.floor(Math.random() * candidates.length)];
                return makeShape(chosen);
            }
        }
    }

    // 2) Обычная игра. Если ход убрал линию, следующая фигура обязана
    // куда-нибудь встать на текущее (уже очищенное) поле. Убирать следующую
    // линию она НЕ обязана — это правило комбо-ассиста (п.1), а не обычной
    // игры. Веса и распределение по заполненности сохраняются: выбираем
    // взвешенно, но только среди реально влезающих фигур.
    if (clearedLines) {
        const fitting = getDrawPool().filter(s => canPlaceAnywhere(s));
        if (fitting.length > 0) return makeShape(pickWeightedShape(fitting));
        // Ни одна фигура не влезает (поле забито) — ведём себя как раньше.
    }

    return makeShape(pickWeightedShape(getDrawPool()));
}

// Канонический ключ фигуры: одинаковый для всех поворотов.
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

function pickUnusedColor(usedColors) {
    const available = [];
    for (let i = 0; i < 7; i++) {
        if (!usedColors.has(i)) available.push(i);
    }
    if (available.length === 0) return Math.floor(Math.random() * 7);
    return available[Math.floor(Math.random() * available.length)];
}

// Первые три фигуры игры: разные по форме (повороты — та же форма) и цвету,
// только из верхних размерных групп (OPENING_SHAPES), чтобы старт был крупным.
function pickOpeningShape(usedForms) {
    const pool = OPENING_SHAPES.length > 0 ? OPENING_SHAPES : SHAPES;

    for (let attempt = 0; attempt < 30; attempt++) {
        const candidate = pickWeightedShape(pool);
        if (!usedForms.has(canonicalKey(candidate.cells))) return makeShape(candidate);
    }

    const unique = pool.filter(s =>
        canPlaceAnywhere(s) && !usedForms.has(canonicalKey(s.cells))
    );
    const fallback = unique.length > 0 ? unique : pool;
    return makeShape(fallback[Math.floor(Math.random() * fallback.length)]);
}

export function initQueue() {
    queue = [];
    nextId = 1;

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

// Список всех вариантов фигур (базовые формы + повороты). Отдаётся наружу
// только на чтение — для тестов и инструментов; игровая логика набор не меняет.
export function getShapes() { return SHAPES; }

// Ищет на «песочнице» (temp: 0 — свободно, 1 — занято) место для фигуры.
function findTempSpot(shape, temp) {
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            let ok = true;
            for (const [dc, dr] of shape.cells) {
                const cc = c + dc, rr = r + dr;
                if (cc < 0 || cc >= BOARD_SIZE || rr < 0 || rr >= BOARD_SIZE || temp[rr][cc] !== 0) {
                    ok = false;
                    break;
                }
            }
            if (ok) return { col: c, row: r };
        }
    }
    return null;
}

function markTemp(shape, spot, temp) {
    for (const [dc, dr] of shape.cells) temp[spot.row + dr][spot.col + dc] = 1;
}

// Призовая игра: лента заполняется заново тремя фигурами, и все три можно
// поставить ОДНОВРЕМЕННО (без пересечения), а значит — поставить по очереди
// в любом порядке. Пул ограничен размером PRIZE_QUEUE_MAX_CELLS.
export function fillQueueFitting() {
    queue.length = 0;

    const pool = getDrawPool();
    const fitting = pool.filter(s => canPlaceAnywhere(s));
    const source = fitting.length > 0 ? fitting : pool;
    const bySize = source.slice().sort((a, b) => a.cells.length - b.cells.length);
    // Фигуры, которыми можно ЗАВЕРШИТЬ ЛИНИЮ на текущем поле (если такие есть).
    const linePool = fitting.filter(s => shapeCanClearLine(s));

    // «Песочница» = текущее поле.
    const grid = getGrid();
    const temp = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
        const row = new Array(BOARD_SIZE);
        for (let c = 0; c < BOARD_SIZE; c++) row[c] = grid[r][c] !== 0 ? 1 : 0;
        temp.push(row);
    }

    while (queue.length < QUEUE_MAX) {
        let template = null;

        // 0) Приоритет — фигура, которой можно завершить линию на текущем поле
        // (если такая возможность есть). Ставим её на «песочницу».
        if (linePool.length > 0) {
            for (let attempt = 0; attempt < 40 && !template; attempt++) {
                const cand = linePool[(Math.random() * linePool.length) | 0];
                const spot = findTempSpot(cand, temp);
                if (spot) { markTemp(cand, spot, temp); template = cand; }
            }
        }

        // 1) Разнообразие: случайная фигура, которая встаёт на «песочницу».
        for (let attempt = 0; attempt < 40 && !template; attempt++) {
            const cand = pickWeightedShape(source);
            const spot = findTempSpot(cand, temp);
            if (spot) {
                markTemp(cand, spot, temp);
                template = cand;
            }
        }

        // 2) Гарантия: самая мелкая фигура, которая ещё встаёт одновременно.
        if (!template) {
            for (const cand of bySize) {
                const spot = findTempSpot(cand, temp);
                if (spot) {
                    markTemp(cand, spot, temp);
                    template = cand;
                    break;
                }
            }
        }

        // 3) Крайний случай (поле почти забито) — обычная влезающая фигура.
        if (!template) template = pickWeightedShape(source);

        queue.push(makeShape(template));
    }
    return queue;
}

// Дозаполняет ленту до трёх фигур. guaranteeFitting — первая добавленная фигура
// гарантированно встаёт на текущее поле (правило «после убранной линии»).
export function refillQueue({ guaranteeFitting = false } = {}) {
    const pool = getDrawPool();
    // Фигуры, которыми можно завершить линию на текущем поле (если такие есть):
    // в призовых играх лента доливается ими в первую очередь.
    const linePool = pool.filter(s => shapeCanClearLine(s));

    while (queue.length < QUEUE_MAX) {
        if (linePool.length > 0) {
            queue.push(makeShape(pickWeightedShape(linePool)));
            continue;
        }
        if (guaranteeFitting) {
            guaranteeFitting = false;
            const fitting = pool.filter(s => canPlaceAnywhere(s));
            if (fitting.length > 0) {
                queue.push(makeShape(pickWeightedShape(fitting)));
                continue;
            }
        }
        queue.push(pickShape(false));
    }
}

// Обычный долив без гарантий (прежнее имя).
export function refillQueueNormal() {
    refillQueue();
}

// Призовая игра начинается, когда серия дошла до ПЕРФЕКТО (или дальше) и
// продолжать её уже нечем: ассист не может подобрать фигуру, убирающую линию.
// ПЕРФЕКТО — это 7 линий в серии (SPECIAL_REWARDS[4]: индекс 4 → comboLines 7).
export const PRIZE_TRIGGER_NAME = 'ПЕРФЕКТО';
export const PRIZE_TRIGGER_COMBO = 7;

// Тестовый флаг «взводить приз сразу, без условия продолжения» отключён —
// действует штатное правило баланса (ПЕРФЕКТО и продолжать нечем).
export const PRIZE_TEST_START_ON_COMBO = false;

// Может ли лента (без слота поставленной фигуры) продолжить серию своим ходом.
export function canContinueCombo(usedIndex = -1) {
    for (let i = 0; i < queue.length; i++) {
        if (i === usedIndex) continue;
        const s = queue[i];
        if (s && !s.isHammer && shapeCanClearLine(s)) return true;
    }
    return false;
}

// Существует ли в наборе фигура, которой можно убрать линию на текущем поле.
// Это ровно тот пул, из которого берёт фигуру комбо-ассист (см. pickShape).
export function hasComboContinuationShape() {
    return getDrawPool().some(s => shapeCanClearLine(s));
}

export function shouldStartPrizeGame(specialText, usedIndex = -1) {
    // Серия дошла до ПЕРФЕКТО (или дальше) — сейчас или на прошлых ходах.
    const reached = specialText === PRIZE_TRIGGER_NAME
        || getComboLines() >= PRIZE_TRIGGER_COMBO;
    if (!reached) return false;

    // Тестовый режим (если включён) — сразу, без проверки продолжения.
    if (PRIZE_TEST_START_ON_COMBO) return true;

    // Есть чем продолжить — ассист выдаст такую фигуру, приз не начинаем.
    if (hasComboContinuationShape()) return false;

    // Ассист не поможет; страховка — вдруг в ленте всё же лежит такая фигура.
    return !canContinueCombo(usedIndex);
}

// «Взведён ли» приз: серия дошла до ПЕРФЕКТО и продолжать её нечем.
let prizeArmed = false;

export function isPrizeArmed() {
    return prizeArmed;
}

export function resetPrizeArmed() {
    prizeArmed = false;
}

// Призовой режим начинается не в момент УЛЬТРА, а когда игрок после этого
// делает обычный ход (без убранных линий): серия уже окончательно прервана.
export function shouldStartPrizeNow(specialText, usedIndex = -1, lineCount = 0) {
    if (shouldStartPrizeGame(specialText, usedIndex)) prizeArmed = true;
    if (!prizeArmed) return false;
    if (lineCount > 0) return false;
    return true;
}

// index — слот, который убираем; clearedLines — этим ходом была убрана линия.
// После убранной линии долив очереди гарантированно встаёт на поле
// (см. pickShape, п.2); линию убирать фигура не обязана.
// options.deferRefill — не доливать ленту сейчас (призовая игра доливает после
// опускания массива, чтобы гарантия считалась по итоговому полю);
// options.incrementPrices — начислять ли +1 к ценнику за ход (в призовой игре нет).
export function removeAt(index, clearedLines = false, options = {}) {
    const deferRefill = !!options.deferRefill;
    const incrementPrices = options.incrementPrices !== false;

    queue.splice(index, 1);

    // «Ценник»: у каждой оставшейся фигуры +1 за ход игрока
    if (incrementPrices) {
        for (const s of queue) {
            if (s.isHammer) continue;
            s.priceTag = Math.min(PRICE_TAG_MAX, (s.priceTag || 1) + 1);
        }
    }

    if (!deferRefill) {
        while (queue.length < QUEUE_MAX) queue.push(pickShape(clearedLines));
    }
}

export function replaceWithHammer(index) {
    if (index >= 0 && index < queue.length) {
        queue[index] = createHammer();
    }
}

export function resetQueue() {
    initQueue();
}