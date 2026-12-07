// Цветочная (вторая) призовая игра: оркестратор режима.
//
// Сценарий повторяет первую игру, но массив «едет» СПРАВА НАЛЕВО:
//  1. Поле заполняется коллажем из фигур; справа в ленте ждут столбцы-звёзды.
//  2. Массив сдвигается влево ТОЛЬКО когда игрок убрал ВЕРТИКАЛЬНУЮ линию —
//     ровно на столько же столбцов; справа приезжают новые столбцы.
//  3. Звёзды работают как в первой игре (+1000, лимит 8 линий на уборку).
//  4. Бонусные цепочки не работают. Победа — суперприз, как в первой игре.
import {
    app, drawBoard, drawQueue, drawBackground,
    setBoardContentOffset, setBoardRowOffsets, setBoardContentOffsetCols, setBoardColOffsets,
} from './render.js';
import { getGrid, resetCombo, addBonusPoints } from './core.js';
import { fillQueueFitting, refillQueue, setQueueSizeLimit, resetPrizeArmed } from './pieces.js';
import { getLayout, cellToPixel } from './layout.js';
import { setFloraVisual, isFloraVisualActive, FLORA_GOLD } from './prize_flora_visual.js';
import {
    generateFloraContent, fillBoardFromFloraContent, descendColumns, descentColumnOffsets,
    filledCols, floraFeedHasChests,
} from './prize_flora_field.js';
import {
    countChests, normalizeChests,
    CHEST_POINTS, PRIZE_MOVE_POINTS, PRIZE_QUEUE_MAX_CELLS,
    PRIZE_CHEST_LINE_LIMIT, PRIZE_SUPER_FLORA,
} from './prize_field.js';
import { updateFloraFx, clearFloraFx } from './prize_flora_fx.js';
import { animNow, isAnimPaused } from './anim_clock.js';
import { screenFlash, screenShake, burstParticles, floatText, addTextToQueue } from './effects.js';
import { fxConfetti, fxRays, fxVignette } from './fx.js';
import { playFloraStart, playPrizeChest, playPrizeWin, playPrizeFail } from './sound.js';
import { showSuperPrize, rebuildUI, hideSuperPrize } from './ui.js';
import { markPrizeGameWon } from './prize_state.js';

const ENTRY_COL_MS = 90;             // въезд массива справа: столбец за 90 мс
const DESCENT_COL_MS = 420;          // сдвиг после линии: столбец за 420 мс
const DESCENT_START_DELAY = 320;     // сначала листочки разлетаются, потом сдвиг
const DESCENT_NO_DESTRUCTION = 80;   // ничего не разрушалось — короткая пауза
const ENTRY_START_DELAY = 120;       // пауза перед въездом массива

const FLORA_COLORS = [0xFF5D8F, 0xFFC93C, 0x6FB7FF, 0xA879FF, 0x63D471];

let active = false;
let phase = 'idle';
let linesTotal = 0;
let linesWithChests = 0;
let chestsActive = false;
let feed = [];                       // столбцы ленты, ещё не приехавшие справа

let busyMode = null;                 // 'entry' | 'descent'
let moveCols = 1;
let moveOffsets = null;
let moveDelay = 0;
let moveDuration = 1;
let moveElapsed = 0;
let moveLastFrame = 0;
let pendingAfterDescent = null;

let tickerAdded = false;
let onSettled = null;

export function isFloraModeActive() {
    return active;
}

export function isFloraBusy() {
    return busyMode !== null;
}

export function initFloraMode(options = {}) {
    onSettled = options.onFieldSettled || null;
    if (tickerAdded) return;
    app.ticker.add(updateFlora);
    tickerAdded = true;
}

function center() {
    const l = getLayout();
    return { x: l.boardX + l.boardPixelSize / 2, y: l.boardY + l.boardPixelSize / 2 };
}

// ---------------- ДВИЖЕНИЕ МАССИВА (справа налево) ----------------

function startMove(mode, cols, delay, colMs, after, offsets = null) {
    busyMode = mode;
    moveCols = Math.max(1, cols);
    moveOffsets = offsets;
    moveDelay = delay;
    moveDuration = Math.max(1, moveCols * colMs);
    moveElapsed = 0;
    moveLastFrame = 0;
    pendingAfterDescent = after || null;
    applyMoveProgress(0);
    drawBoard();
}

function applyMoveProgress(progress) {
    const rest = 1 - progress;
    if (moveOffsets) {
        setBoardContentOffsetCols(0);
        setBoardColOffsets(moveOffsets.map(v => v * rest));
    } else {
        setBoardColOffsets(null);
        // Содержимое спрятано справа и «выезжает» влево.
        setBoardContentOffsetCols(moveCols * rest);
    }
}

function updateFlora() {
    updateFloraFx();
    if (!busyMode) return;

    const now = animNow();
    if (moveLastFrame === 0) moveLastFrame = now;
    const dt = now - moveLastFrame;
    moveLastFrame = now;

    if (isAnimPaused()) return;

    moveElapsed += dt;
    if (moveElapsed < moveDelay) return;

    const t = Math.min((moveElapsed - moveDelay) / moveDuration, 1);
    const e = 1 - Math.pow(1 - t, 2);
    applyMoveProgress(e);
    drawBoard();

    if (t < 1) return;

    setBoardColOffsets(null);
    setBoardContentOffsetCols(0);
    drawBoard();
    busyMode = null;

    const cb = pendingAfterDescent;
    pendingAfterDescent = null;
    if (cb) cb();
    if (onSettled) onSettled();
}

// ---------------- ПУБЛИЧНЫЙ API ----------------

export function startFloraGame() {
    if (active) return;

    active = true;
    resetPrizeArmed();
    phase = 'play';
    linesTotal = 0;
    linesWithChests = 0;
    chestsActive = false;
    busyMode = null;
    pendingAfterDescent = null;

    // Сбрасываем возможные вертикальные сдвиги от первой игры.
    setBoardContentOffset(0);
    setBoardRowOffsets(null);
    setBoardContentOffsetCols(0);
    setBoardColOffsets(null);

    resetCombo();

    const content = generateFloraContent();
    feed = fillBoardFromFloraContent(getGrid(), content);

    setQueueSizeLimit(PRIZE_QUEUE_MAX_CELLS);
    fillQueueFitting();

    setFloraVisual(true);

    rebuildUI();
    drawBackground();
    drawQueue();

    playFloraStart();

    // Заполненное поле «въезжает» справа.
    startMove('entry', Math.max(1, filledCols(getGrid())), ENTRY_START_DELAY, ENTRY_COL_MS, celebrateStart);
}

function celebrateStart() {
    const c = center();
    const l = getLayout();
    screenFlash(FLORA_GOLD, 0.5, 520);
    screenShake(8, 360);
    fxRays(c.x, c.y, { color: FLORA_GOLD, count: 14, radius: l.boardPixelSize * 0.9, duration: 900, alpha: 0.4 });
    fxConfetti(c.x, c.y, { colors: FLORA_COLORS, count: 40, life: 1600, power: 320 });
    fxVignette({ color: 0x2E5A2A, duration: 900, alpha: 0.18 });
}

// Ход в цветочной игре: clearedCols — убранные вертикальные линии (для сдвига),
// chestCells — уничтоженные звёзды.
export function onFloraPlacement({ lineCount = 0, clearedCols = [], chestCells = [] } = {}) {
    if (!active) return;

    if (chestCells.length > 0) awardChests(chestCells);

    const colsCleared = clearedCols.length;
    if (colsCleared > 0) {
        linesTotal += colsCleared;
        if (chestsActive) linesWithChests += colsCleared;
    }

    // Сдвиг массива ТОЛЬКО по вертикальным линиям: ровно на столько столбцов.
    const cols = descendColumns(getGrid(), feed, clearedCols);

    const afterMove = () => {
        refillQueue({ guaranteeFitting: lineCount > 0 });
        drawQueue();
        if (!chestsActive && countChests(getGrid()) > 0) startChests();
        checkFloraEnd();
    };

    if (cols > 0) {
        startMove('descent', cols, chestCells.length > 0 ? DESCENT_START_DELAY : DESCENT_NO_DESTRUCTION,
            DESCENT_COL_MS, afterMove, descentColumnOffsets(clearedCols));
    } else {
        afterMove();
    }
}

// Молоток: линии не убирает, поэтому массив не сдвигается — только звёзды и итог.
export function onFloraHammer(chestCells = []) {
    if (!active) return;

    if (chestCells.length > 0) awardChests(chestCells);

    if (!chestsActive && countChests(getGrid()) > 0) startChests();
    checkFloraEnd();
}

function awardChests(cells) {
    const points = cells.length * CHEST_POINTS;
    if (points <= 0) return;

    addBonusPoints(points);

    const l = getLayout();
    for (const cell of cells) {
        const { x, y } = cellToPixel(cell.col, cell.row);
        floatText(x + l.cellSize / 2, y + l.cellSize * 0.35, `+${CHEST_POINTS}`, FLORA_GOLD, 0.5, 0.6);
    }

    playPrizeChest();
}

function startChests() {
    chestsActive = true;

    const c = center();
    const l = getLayout();
    screenFlash(FLORA_GOLD, 0.5, 450);
    screenShake(7, 320);
    fxRays(c.x, c.y, { color: FLORA_GOLD, count: 12, radius: l.boardPixelSize * 0.8, duration: 800, alpha: 0.35 });
    burstParticles(c.x, c.y, 0xffd24a, 26, 14, [0xFFD24A, 0xFFC93C, 0xFFFFFF]);
    playPrizeChest();
}

function checkFloraEnd() {
    if (!active || !chestsActive) return;

    const grid = getGrid();

    if (countChests(grid) === 0 && !floraFeedHasChests(feed)) {
        winFlora();
        return;
    }

    if (linesWithChests >= PRIZE_CHEST_LINE_LIMIT) {
        failFlora();
    }
}

function winFlora() {
    active = false;
    busyMode = null;
    pendingAfterDescent = null;
    phase = 'done';

    // Цветочная игра пройдена — следующая по порядку снова обычная призовая.
    markPrizeGameWon();

    addBonusPoints(PRIZE_SUPER_FLORA);

    const c = center();
    const l = getLayout();
    playPrizeWin();
    screenFlash(0xFFFFFF, 0.6, 600);
    screenShake(8, 400);
    fxRays(c.x, c.y, { color: FLORA_GOLD, count: 16, radius: l.boardPixelSize, duration: 1200, alpha: 0.45 });
    fxConfetti(c.x, c.y, { colors: FLORA_COLORS, count: 60, life: 2200, power: 380 });
    fxVignette({ color: FLORA_GOLD, duration: 1000, alpha: 0.12 });

    showSuperPrize(PRIZE_SUPER_FLORA, () => finishFloraGame());
}

function failFlora() {
    active = false;
    busyMode = null;
    pendingAfterDescent = null;

    playPrizeFail();
    screenFlash(0xFF5555, 0.35, 400);
    fxVignette({ color: 0x5A1020, duration: 700, alpha: 0.18 });
    addTextToQueue('ПРИЗ НЕ ПОЛУЧЕН', 0xFF8A8A, 'special', 0);

    finishFloraGame();
}

// Возврат в обычный режим. Поле и счёт сохраняются.
function finishFloraGame() {
    normalizeChests(getGrid());
    setFloraVisual(false);
    clearFloraFx();
    setBoardContentOffset(0);
    setBoardRowOffsets(null);
    setBoardContentOffsetCols(0);
    setBoardColOffsets(null);

    active = false;
    phase = 'idle';
    chestsActive = false;
    busyMode = null;
    pendingAfterDescent = null;
    linesTotal = 0;
    linesWithChests = 0;
    feed = [];

    setQueueSizeLimit(0);
    refillQueue();
    rebuildUI();
    drawBackground();
    drawBoard();
    drawQueue();

    if (onSettled) onSettled();
}

// Принудительный выход (рестарт, «Играть снова»).
export function stopFloraGame() {
    active = false;
    resetPrizeArmed();
    phase = 'idle';
    chestsActive = false;
    busyMode = null;
    pendingAfterDescent = null;
    linesTotal = 0;
    linesWithChests = 0;
    feed = [];

    hideSuperPrize();
    clearFloraFx();
    setBoardContentOffsetCols(0);
    setBoardColOffsets(null);
    setQueueSizeLimit(0);

    if (isFloraVisualActive()) {
        normalizeChests(getGrid());
        setFloraVisual(false);
        rebuildUI();
        drawBackground();
        drawBoard();
        drawQueue();
    }
}


