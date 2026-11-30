// Headless-проверка алгоритма выдачи и ценников (без браузера и PixiJS).
import { initBoard, canPlaceShape, findFullLines, clearLines, setCell, canPlaceAnywhere, awardPoints } from './core.js';
import { initQueue, getQueue, removeAt } from './pieces.js';
import { BOARD_SIZE } from './layout.js';

// Заглушка localStorage для Node (core.js сохраняет рекорд)
globalThis.localStorage = {
    _d: new Map(),
    getItem(k) { return this._d.has(k) ? this._d.get(k) : null; },
    setItem(k, v) { this._d.set(k, String(v)); },
    removeItem(k) { this._d.delete(k); },
};

const GAMES = 200;
const MAX_MOVES = 400;

let deals = 0;
let explainedViolations = 0;   // штрафная фигура не влезла — так и задумано
let fallbackViolations = 0;    // поле забито полностью, влезать нечему
let unexplained = 0;           // НАРУШЕНИЕ гарантии установки
let gameOvers = 0;
let movesTotal = 0;
let smallDeals = 0;
let punishedMoves = 0;

let freshTagErrors = 0;        // новая фигура должна приходить с ценником 1
let tagStepErrors = 0;         // оставшиеся фигуры должны получать +1 за ход

const sizeHist = {};
const firstDeal = [];

// --- проверка множителя очков в awardPoints ---
initBoard();
const one = [[0, 0]];
const noTag = awardPoints(one, 0, 0, 1);
const tagThree = awardPoints(one, 0, 0, 3);
console.log('awardPoints: база без ценника =', noTag.base, '| с ценником 3 =', tagThree.base);
console.log('awardPoints: множитель вернулся =', tagThree.tagMultiplier, '\n');

function recordDeal(allowedFirstViolation, stats) {
    const queue = getQueue();
    const fresh = [];
    for (const s of queue) {
        if (stats.seen.has(s.id)) continue;
        stats.seen.add(s.id);
        fresh.push(s);
        deals++;
        sizeHist[s.cells.length] = (sizeHist[s.cells.length] || 0) + 1;
        if (s.cells.length <= 4) smallDeals++;
        if (s.priceTag !== 1) freshTagErrors++;
    }

    const anyFitsNow = queue.some(s => canPlaceAnywhere(s));

    fresh.forEach((s, i) => {
        if (canPlaceAnywhere(s)) return;
        if (i === 0 && allowedFirstViolation) explainedViolations++;
        else if (!anyFitsNow) fallbackViolations++;
        else unexplained++;
    });
}

for (let g = 0; g < GAMES; g++) {
    initBoard();
    initQueue();

    const stats = { seen: new Set(getQueue().map(s => s.id)) };
    recordDeal(false, stats);
    if (g === 0) firstDeal.push(...getQueue().map(s => s.cells.length));

    for (let move = 0; move < MAX_MOVES; move++) {
        const queue = getQueue();

        let idx = -1;
        let pos = null;
        for (let i = 0; i < queue.length && !pos; i++) {
            const s = queue[i];
            if (s.isHammer) continue;
            for (let r = 0; r < BOARD_SIZE && !pos; r++) {
                for (let c = 0; c < BOARD_SIZE && !pos; c++) {
                    if (canPlaceShape(s, c, r)) { idx = i; pos = { col: c, row: r }; }
                }
            }
        }
        if (!pos) { gameOvers++; break; }

        const shape = queue[idx];
        const hadChance = !!shape.couldClear;
        const tagsBefore = new Map(queue.map(s => [s.id, s.priceTag || 1]));

        for (const [dc, dr] of shape.cells) setCell(pos.col + dc, pos.row + dr, 1);
        const { rows, cols } = findFullLines();
        const lineCount = rows.length + cols.length;
        if (lineCount > 0) clearLines(rows, cols);

        const punished = hadChance && lineCount === 0;
        if (punished) punishedMoves++;

        removeAt(idx, lineCount > 0);
        movesTotal++;

        for (const s of getQueue()) {
            if (s.id === shape.id) continue;
            if (!tagsBefore.has(s.id)) continue;
            const expected = Math.min(99, tagsBefore.get(s.id) + 1);
            if (s.priceTag !== expected) tagStepErrors++;
        }

        recordDeal(punished, stats);
    }
}

console.log('Партий:', GAMES, '| ходов:', movesTotal, '| game over:', gameOvers);
console.log('Выдано фигур:', deals, '| из них ≤4 клеток:', smallDeals);
console.log('Штрафов за упущенную линию:', punishedMoves);
console.log('Не влезло: штрафных', explainedViolations, '| поле забито', fallbackViolations);
console.log('НЕОБЪЯСНЁННЫХ нарушений гарантии:', unexplained);
console.log('Ценник: ошибок у новых фигур:', freshTagErrors, '| ошибок шага +1:', tagStepErrors);
console.log('Первая выдача (размеры):', firstDeal.join(', '));

const sizes = Object.keys(sizeHist).map(Number).sort((a, b) => b - a);
console.log('Размеры выданных фигур:', sizes.map(s => `${s}:${sizeHist[s]}`).join('  '));
