// Призовая игра «Звёздное поле»: оркестратор режима.
//
// Сценарий:
//  1. Серия дошла до ПЕРФЕКТО и продолжать её нечем; игрок делает обычный ход
//     без линий — показывается попап «ПРИЗОВОЙ РЕЖИМ», по ОК стартует игра.
//  2. Поле собирает генератор (js/prize_field.js): половина клеток — блоки со
//     звёздами, остальные — вырезы под 6 фигур. Лента — ровно 6 фигур, без долива.
//  3. Игрок ставит фигуры: полный ряд/столбец сгорает, каждая звезда даёт +50.
//  4. Убрал все звёзды — СУПЕРПРИЗ 1000 и досрочный выход в обычную игру.
//  5. Фигуры закончились (или ставить больше нечего) — попап «ХОДОВ БОЛЬШЕ НЕТ»,
//     по «ДАЛЕЕ» выход в обычную игру без приза: пустое поле и новая лента из трёх фигур.
//
// Молоток в призовой игре недоступен; комбо, ценники и спецпризы не работают.
import { app, drawBoard, drawQueue, drawBackground } from './render.js';
import { BOARD_SIZE, QUEUE_SLOTS, getLayout, cellToPixel, setQueueSlotCount } from './layout.js';
import { getGrid, resetCombo, addBonusPoints, getHasHammer, setHasHammer, canPlaceAnywhere } from './core.js';
import { getQueue, initQueue, setPrizeQueue, resetPrizeArmed, shouldStartPrizeNow } from './pieces.js';
import { setPrizeVisual, PRIZE_GOLD } from './prize_visual.js';
import {
    generatePrizeLevel, countStars, STAR_POINTS, PRIZE_SUPER_POINTS, PRIZE_QUEUE_SIZE,
} from './prize_field.js';
import { updatePrizeFx, clearPrizeFx } from './prize_fx.js';
import { screenFlash, screenShake, floatText } from './effects.js';
import { fxConfetti, fxRays, fxVignette } from './fx.js';
import { playPrizeStart, playPrizeStar, playPrizeWin, playPrizeFail } from './sound.js';
import { showSuperPrize, rebuildUI, hideSuperPrize, showNoMovesPopup, hideNoMovesPopup } from './ui.js';

const PRIZE_COLORS = [0xFFD24A, 0xFF3D8B, 0x36D1DC, 0x8E5BFF, 0x59E36A];

let active = false;
let phase = 'idle';        // 'idle' | 'play' | 'win'
let hammerBefore = true;   // был ли молоток до входа в приз — вернём его на выходе
let onSettled = null;      // обратный вызов после выхода в обычную игру
let tickerAdded = false;
let currentLevel = null;   // текущий уровень (для отладки и тестов)

export function isPrizeModeActive() {
    return active;
}

// Текущий сгенерированный уровень { grid, pieces } или null — только чтение.
export function getPrizeLevel() {
    return currentLevel;
}

// Призовой режим начинается, когда продолжать бонусную цепочку уже нечем
// (условие «взводится» в момент ПЕРФЕКТО) и игрок делает обычный ход без линий.
export function isPrizeTrigger(specialText, usedIndex, lineCount = 0) {
    return shouldStartPrizeNow(specialText, usedIndex, lineCount);
}

export function initPrizeMode(options = {}) {
    onSettled = options.onFieldSettled || null;
    if (tickerAdded) return;
    app.ticker.add(updatePrizeFx);
    tickerAdded = true;
}

function center() {
    const l = getLayout();
    return {
        x: l.boardX + l.boardPixelSize / 2,
        y: l.boardY + l.boardPixelSize / 2,
    };
}

// ---------------- СТАРТ ----------------

export function startPrizeGame() {
    if (active) return false;

    const level = generatePrizeLevel();
    if (!level) {
        console.warn('Призовая игра: не удалось собрать уровень');
        return false;
    }

    active = true;
    phase = 'play';
    currentLevel = level;
    resetPrizeArmed();                       // приз «разряжен»
    resetCombo();                            // бонусная серия завершена

    // Молоток в призовой игре не выдаётся: вернём его состояние на выходе.
    hammerBefore = getHasHammer();
    setHasHammer(false);

    // Поле: половина клеток — звёзды, остальное — вырезы под 6 фигур.
    const grid = getGrid();
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) grid[r][c] = level.grid[r][c];
    }

    // Лента: ровно 6 фигур, каждая — под свой вырез. Долива нет.
    setQueueSlotCount(PRIZE_QUEUE_SIZE);
    setPrizeQueue(level.pieces);

    setPrizeVisual(true);
    rebuildUI();
    drawBackground();
    drawBoard();
    drawQueue();

    playPrizeStart();
    celebrateStart();

    if (onSettled) onSettled();
    return true;
}

function celebrateStart() {
    const c = center();
    const l = getLayout();
    screenFlash(PRIZE_GOLD, 0.55, 520);
    screenShake(9, 380);
    fxRays(c.x, c.y, { color: PRIZE_GOLD, count: 14, radius: l.boardPixelSize * 0.9, duration: 900, alpha: 0.4 });
    fxConfetti(c.x, c.y, { colors: PRIZE_COLORS, count: 40, life: 1600, power: 320 });
    fxVignette({ color: 0x2A0F4A, duration: 900, alpha: 0.2 });
}

// ---------------- ХОД В ПРИЗОВОЙ ИГРЕ ----------------
// Вызывается из drag.js после установки фигуры (лента уже без этой фигуры).
// starCells — блоки со звёздами, сгоревшие в линиях на этом ходу.
export function onPrizePlacement({ starCells = [] } = {}) {
    if (!active || phase !== 'play') return;

    if (starCells.length > 0) awardStars(starCells);

    // Все звёзды убраны — суперприз и досрочный выход.
    if (countStars(getGrid()) === 0) {
        winPrize();
        return;
    }

    const queue = getQueue();
    // Лента пуста (поставлены все фигуры) или ставить больше нечего — ходов нет.
    // Показываем попап «ХОДОВ БОЛЬШЕ НЕТ»; по «ДАЛЕЕ» — обычный выход без приза.
    const noMoves = queue.length === 0
        || !queue.some(s => s.isHammer || canPlaceAnywhere(s));
    if (noMoves) {
        phase = 'nomoves';
        showNoMovesPopup(() => finishPrizeGame({ won: false }));
    }
}

function awardStars(cells) {
    const points = cells.length * STAR_POINTS;
    if (points <= 0) return;

    addBonusPoints(points);

    const l = getLayout();
    for (const cell of cells) {
        const { x, y } = cellToPixel(cell.col, cell.row);
        floatText(x + l.cellSize / 2, y + l.cellSize * 0.35, `+${STAR_POINTS}`, PRIZE_GOLD, 0.5, 0.6);
    }

    playPrizeStar();
}


// ---------------- ПОБЕДА И ВЫХОД ----------------

function winPrize() {
    phase = 'win';

    addBonusPoints(PRIZE_SUPER_POINTS);

    const c = center();
    const l = getLayout();
    playPrizeWin();
    screenFlash(0xFFFFFF, 0.6, 600);
    screenShake(8, 400);
    fxRays(c.x, c.y, { color: PRIZE_GOLD, count: 16, radius: l.boardPixelSize, duration: 1200, alpha: 0.45 });
    fxConfetti(c.x, c.y, { colors: PRIZE_COLORS, count: 60, life: 2200, power: 380 });
    fxVignette({ color: PRIZE_GOLD, duration: 1000, alpha: 0.12 });

    showSuperPrize(PRIZE_SUPER_POINTS, () => finishPrizeGame({ won: true }));
}

// Возврат в обычную игру: пустое поле и новая лента из трёх фигур.
// stuck — ставить было нечего; won — все звёзды убраны (сюда не попадает: там попап).
function finishPrizeGame({ won = false } = {}) {
    if (!active && phase === 'idle') return;

    active = false;
    phase = 'idle';
    currentLevel = null;

    if (!won) {
        playPrizeFail();
        fxVignette({ color: 0x5A1020, duration: 700, alpha: 0.15 });
    }

    clearPrizeFx();
    setPrizeVisual(false);
    setQueueSlotCount(QUEUE_SLOTS);
    setHasHammer(hammerBefore);

    const grid = getGrid();
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) grid[r][c] = 0;
    }
    initQueue();

    rebuildUI();
    drawBackground();
    drawBoard();
    drawQueue();

    if (onSettled) onSettled();
}

// Принудительный выход из режима (рестарт игры, «Играть снова»).
export function stopPrizeGame() {
    hideSuperPrize();
    hideNoMovesPopup();
    clearPrizeFx();

    active = false;
    phase = 'idle';
    currentLevel = null;
    setPrizeVisual(false);
    setQueueSlotCount(QUEUE_SLOTS);
}

