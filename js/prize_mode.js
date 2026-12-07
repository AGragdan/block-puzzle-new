// Призовая игра: оркестратор режима.
//
// Сценарий:
//  1. Серия дошла до спецприза УЛЬТРА и продолжать её нечем → старт призовой игры.
//  2. Лента рядов генерируется заранее: первые 8 рядов — готовое поле, которое
//     «въезжает» сверху, остальные ждут в ленте.
//  3. Очередь сжимается до одной фигуры с самым большим ценником.
//  4. Массив опускается ТОЛЬКО когда игрок убрал горизонтальную линию — ровно на
//     столько же рядов; сверху приезжают новые ряды из ленты. Взаимное положение
//     блоков не меняется, ничего не уплотняется.
//  5. После 15 линий сверху начинают приезжать сундучки (+100 за уничтожение),
//     на них отводится ещё 8 линий: убрал все сундучки — СУПЕР ПРИЗ 100000,
//     не успел — приз не получен.
//  6. Бонусные цепочки (комбо, спецпризы) в призовой игре не работают.
import { app, drawBoard, drawQueue, drawBackground, setBoardContentOffset, setBoardRowOffsets } from './render.js';
import { getGrid, resetCombo, addBonusPoints } from './core.js';
import { fillQueueFitting, refillQueue, setQueueSizeLimit, shouldStartPrizeNow, resetPrizeArmed } from './pieces.js';
import { getLayout, cellToPixel } from './layout.js';
import { setPrizeVisual, isPrizeVisualActive, PRIZE_GOLD } from './prize_visual.js';
import { setVolcanoVisual, isVolcanoVisualActive, VOLCANO_GOLD, VOLCANO_COLORS } from './prize_volcano_visual.js';
import {
    generateContent, fillBoardFromContent, descendRows, descentOffsets, ascendRows, ascentOffsets,
    filledRows, countChests, normalizeChests, feedHasChests,
    CHEST_POINTS, PRIZE_QUEUE_MAX_CELLS,
    PRIZE_CHEST_LINE_LIMIT, PRIZE_SUPER_CLASSIC, PRIZE_SUPER_VOLCANIC,
} from './prize_field.js';
import { updatePrizeFx, clearPrizeFx } from './prize_fx.js';
import { updateVolcanoFx, clearVolcanoFx } from './prize_volcano_fx.js';
import { animNow, isAnimPaused } from './anim_clock.js';
import { screenFlash, screenShake, burstParticles, floatText, addTextToQueue } from './effects.js';
import { fxConfetti, fxRays, fxVignette } from './fx.js';
import { playPrizeStart, playVolcanoStart, playPrizeChest, playPrizeWin, playPrizeFail } from './sound.js';
import { showSuperPrize, rebuildUI, hideSuperPrize } from './ui.js';
import { markPrizeGameWon } from './prize_state.js';

// Тайминги (мс). Скорость опускания специально медленная и плавная: игрок
// должен видеть, что массив поехал вниз и сверху приехали новые фигуры.
const ENTRY_ROW_MS = 90;             // въезд массива сверху: ряд за 90 мс
const DESCENT_ROW_MS = 420;          // опускание после линии: ряд за 420 мс
const DESCENT_START_DELAY = 320;     // сначала блоки разлетаются, потом опускание
const DESCENT_NO_DESTRUCTION = 80;   // ничего не разрушалось — короткая пауза
const ENTRY_START_DELAY = 120;       // пауза перед въездом массива

const PRIZE_COLORS = [0xFFD24A, 0xFF3D8B, 0x36D1DC, 0x8E5BFF, 0x59E36A];

let active = false;
let phase = 'idle';               // 'idle' | 'play' | 'done'
let currentTheme = 'classic';     // 'classic' | 'volcanic' (обе — вертикальный массив)
let linesTotal = 0;               // линий убрано в призовой игре
let linesWithChests = 0;          // линий убрано после появления сундучков
let chestsActive = false;
let feed = [];                    // ряды ленты, которые ещё не приехали на поле

// Анимация «массива»: 'entry' — въезд сверху, 'descent' — опускание.
let busyMode = null;
let moveRows = 1;
let moveOffsets = null;           // по-рядный сдвиг для опускания после линии
let moveDelay = 0;
let moveDuration = 1;
let moveElapsed = 0;
let moveLastFrame = 0;
let pendingAfterDescent = null;

let tickerAdded = false;
let onSettled = null;             // обратный вызов после «оседания» поля

export function isPrizeModeActive() {
    return active;
}

export function isPrizeBusy() {
    return busyMode !== null;
}

// Призовой режим начинается, когда продолжать бонусную цепочку уже нечем
// (условие «взводится» в момент УЛЬТРА) и игрок делает обычный ход без линий.
export function isPrizeTrigger(specialText, usedIndex, lineCount = 0) {
    return shouldStartPrizeNow(specialText, usedIndex, lineCount);
}

export function initPrizeMode(options = {}) {
    onSettled = options.onFieldSettled || null;
    if (tickerAdded) return;
    app.ticker.add(updatePrize);
    tickerAdded = true;
}

function center() {
    const l = getLayout();
    return {
        x: l.boardX + l.boardPixelSize / 2,
        y: l.boardY + l.boardPixelSize / 2,
    };
}

// ---------------- ДВИЖЕНИЕ МАССИВА ----------------

// rows — на сколько рядов сдвигается содержимое поля (сверху вниз).
// offsets — по-рядный сдвиг (опускание после линии); иначе сдвиг равномерный.
function startMove(mode, rows, delay, rowMs, after, offsets = null) {
    busyMode = mode;
    moveRows = Math.max(1, rows);
    moveOffsets = offsets;
    moveDelay = delay;
    moveDuration = Math.max(1, moveRows * rowMs);
    moveElapsed = 0;
    moveLastFrame = 0;
    pendingAfterDescent = after || null;
    applyMoveProgress(0);
    drawBoard();
}

// progress 0 — стартовое положение (содержимое выше на moveRows), 1 — конечное.
function applyMoveProgress(progress) {
    const rest = 1 - progress;
    if (moveOffsets) {
        setBoardContentOffset(0);
        setBoardRowOffsets(moveOffsets.map(v => v * rest));
    } else {
        setBoardRowOffsets(null);
        // classic — въезд сверху (отрицательный сдвиг), volcanic — снизу (положительный).
        const dir = currentTheme === 'volcanic' ? 1 : -1;
        setBoardContentOffset(dir * moveRows * rest);
    }
}

// По-рядный сдвиг для анимации (опускание — classic, подъём — volcanic).
function buildDescentOffsets(clearedRows) {
    return currentTheme === 'volcanic' ? ascentOffsets(clearedRows) : descentOffsets(clearedRows);
}

function updatePrize() {
    updatePrizeFx();
    updateVolcanoFx();
    if (!busyMode) return;

    const now = animNow();
    if (moveLastFrame === 0) moveLastFrame = now;
    const dt = now - moveLastFrame;
    moveLastFrame = now;

    // На паузе анимаций время не идёт — движение замирает без «догона».
    if (isAnimPaused()) return;

    moveElapsed += dt;
    if (moveElapsed < moveDelay) return;

    const t = Math.min((moveElapsed - moveDelay) / moveDuration, 1);
    const e = 1 - Math.pow(1 - t, 2);          // мягкое торможение к концу
    applyMoveProgress(e);
    drawBoard();

    if (t < 1) return;

    setBoardRowOffsets(null);
    setBoardContentOffset(0);
    drawBoard();
    busyMode = null;

    const cb = pendingAfterDescent;
    pendingAfterDescent = null;
    if (cb) cb();
    if (onSettled) onSettled();
}

// ---------------- ПУБЛИЧНЫЙ API ДЛЯ ИГРЫ ----------------

export function startPrizeGame(theme = 'classic') {
    if (active) return;

    currentTheme = (theme === 'volcanic') ? 'volcanic' : 'classic';
    active = true;
    resetPrizeArmed();
    phase = 'play';
    linesTotal = 0;
    linesWithChests = 0;
    chestsActive = false;
    busyMode = null;
    pendingAfterDescent = null;

    resetCombo();                       // бонусная серия завершена

    // Поле полностью очищается и заполняется случайными фигурами; над ним
    // сразу лежат сундуки — они приедут, как только массив поедет вниз.
    const content = generateContent();
    feed = fillBoardFromContent(getGrid(), content);

    // Три первые фигуры в слотах гарантированно встают на новое поле.
    setQueueSizeLimit(PRIZE_QUEUE_MAX_CELLS);
    fillQueueFitting();

    // Праздничный (или вулканический) вид поля, блоков и панелей.
    if (currentTheme === 'volcanic') setVolcanoVisual(true);
    else setPrizeVisual(true);

    rebuildUI();
    drawBackground();
    drawQueue();

    if (currentTheme === 'volcanic') playVolcanoStart();
    else playPrizeStart();

    // Заполненное поле «въезжает» сверху.
    startMove('entry', Math.max(1, filledRows(getGrid())), ENTRY_START_DELAY, ENTRY_ROW_MS, celebrateStart);
}

function celebrateStart() {
    const c = center();
    const l = getLayout();
    const gold = currentTheme === 'volcanic' ? VOLCANO_GOLD : PRIZE_GOLD;
    const colors = currentTheme === 'volcanic' ? VOLCANO_COLORS : PRIZE_COLORS;
    screenFlash(gold, 0.55, 520);
    screenShake(9, 380);
    fxRays(c.x, c.y, { color: gold, count: 14, radius: l.boardPixelSize * 0.9, duration: 900, alpha: 0.4 });
    fxConfetti(c.x, c.y, { colors, count: 40, life: 1600, power: 320 });
    fxVignette({ color: currentTheme === 'volcanic' ? 0x3A0A04 : 0x2A0F4A, duration: 900, alpha: 0.2 });
}

// Ход в призовом режиме: lineCount — убранные линии, clearedRows — индексы
// убранных горизонтальных рядов, chestCells — уничтоженные сундучки.
export function onPrizePlacement({ lineCount = 0, clearedRows = [], chestCells = [] } = {}) {
    if (!active) return;

    if (chestCells.length > 0) awardChests(chestCells);

    const rowsCleared = clearedRows.length;
    if (rowsCleared > 0) {
        linesTotal += rowsCleared;
        if (chestsActive) linesWithChests += rowsCleared;
    }

    // Опускание ТОЛЬКО после убранных горизонтальных линий: ровно на столько же
    // рядов, сверху приезжают новые ряды ленты. Ничего не уплотняется.
    // Сдвиг массива: classic — вниз (descend), volcanic — вверх (ascend).
    const rows = currentTheme === 'volcanic'
        ? ascendRows(getGrid(), feed, clearedRows)
        : descendRows(getGrid(), feed, clearedRows);

    const afterMove = () => {
        // Лента снова полная. Если ход убрал любую линию — первая добавленная
        // фигура гарантированно встаёт на поле (массив уже опустился).
        refillQueue({ guaranteeFitting: lineCount > 0 });
        drawQueue();

        // Сундуки приехали сверху — объявляем их появление один раз.
        if (!chestsActive && countChests(getGrid()) > 0) startChests();
        checkPrizeEnd();
    };

    if (rows > 0) {
        startMove('descent', rows, chestCells.length > 0 ? DESCENT_START_DELAY : DESCENT_NO_DESTRUCTION,
            DESCENT_ROW_MS, afterMove, buildDescentOffsets(clearedRows));
    } else {
        afterMove();
    }
}

// Молоток: линии он не убирает, поэтому массив не опускается — только
// уничтожает сундучки и проверяет итог.
export function onPrizeHammer(chestCells = []) {
    if (!active) return;

    if (chestCells.length > 0) awardChests(chestCells);

    if (!chestsActive && countChests(getGrid()) > 0) startChests();
    checkPrizeEnd();
}

function awardChests(cells) {
    const points = cells.length * CHEST_POINTS;
    if (points <= 0) return;

    addBonusPoints(points);

    const l = getLayout();
    for (const cell of cells) {
        const { x, y } = cellToPixel(cell.col, cell.row);
        floatText(x + l.cellSize / 2, y + l.cellSize * 0.35, `+${CHEST_POINTS}`, PRIZE_GOLD, 0.5, 0.6);
    }

    playPrizeChest();
}

// Сверху начинают приезжать сундучки — праздничная вспышка и звук.
function startChests() {
    chestsActive = true;

    const c = center();
    const l = getLayout();
    screenFlash(PRIZE_GOLD, 0.5, 450);
    screenShake(7, 320);
    fxRays(c.x, c.y, {
        color: PRIZE_GOLD,
        count: 12,
        radius: l.boardPixelSize * 0.8,
        duration: 800,
        alpha: 0.35,
    });
    burstParticles(c.x, c.y, 0xffd24a, 26, 14, [0xFFD24A, 0xC98A3C, 0xFFFFFF]);
    playPrizeChest();
}

function checkPrizeEnd() {
    if (!active || !chestsActive) return;

    const grid = getGrid();

    // Все сундучки убраны и новых в ленте нет — победа.
    if (countChests(grid) === 0 && !feedHasChests(feed)) {
        winPrize();
        return;
    }

    // Лимит «8 линий с сундучками» выбран, а сундучки остались — приз не получен.
    if (linesWithChests >= PRIZE_CHEST_LINE_LIMIT) {
        failPrize();
    }
}

function winPrize() {
    active = false;
    busyMode = null;
    pendingAfterDescent = null;
    phase = 'done';

    // Первый приз пройден — теперь при следующем «взведении» запустится
    // следующая по порядку призовая игра (цветочная ↔ обычная).
    markPrizeGameWon();

    // Суперприз зависит от игры: вулканическая — 5000, обычная призовая — 1000.
    const reward = currentTheme === 'volcanic' ? PRIZE_SUPER_VOLCANIC : PRIZE_SUPER_CLASSIC;
    addBonusPoints(reward);

    const c = center();
    const l = getLayout();
    const gold = currentTheme === 'volcanic' ? VOLCANO_GOLD : PRIZE_GOLD;
    const colors = currentTheme === 'volcanic' ? VOLCANO_COLORS : PRIZE_COLORS;
    playPrizeWin();
    screenFlash(0xFFFFFF, 0.6, 600);
    screenShake(8, 400);
    fxRays(c.x, c.y, { color: gold, count: 16, radius: l.boardPixelSize, duration: 1200, alpha: 0.45 });
    fxConfetti(c.x, c.y, { colors, count: 60, life: 2200, power: 380 });
    fxVignette({ color: gold, duration: 1000, alpha: 0.12 });

    showSuperPrize(reward, () => finishPrizeGame());
}

function failPrize() {
    active = false;
    busyMode = null;
    pendingAfterDescent = null;

    playPrizeFail();
    screenFlash(0xFF5555, 0.35, 400);
    fxVignette({ color: 0x5A1020, duration: 700, alpha: 0.18 });
    addTextToQueue('ПРИЗ НЕ ПОЛУЧЕН', 0xFF8A8A, 'special', 0);

    finishPrizeGame();
}

// Возврат в обычный режим. Поле и счёт сохраняются, игра продолжается.
function finishPrizeGame() {
    normalizeChests(getGrid());       // звёзды снова обычные блоки
    if (currentTheme === 'volcanic') { setVolcanoVisual(false); clearVolcanoFx(); }
    else { setPrizeVisual(false); clearPrizeFx(); }
    setBoardContentOffset(0);
    setBoardRowOffsets(null);

    active = false;
    phase = 'idle';
    chestsActive = false;
    busyMode = null;
    pendingAfterDescent = null;
    linesTotal = 0;
    linesWithChests = 0;
    feed = [];
    currentTheme = 'classic';

    setQueueSizeLimit(0);             // обычная лента снова без ограничений
    refillQueue();
    rebuildUI();
    drawBackground();
    drawBoard();
    drawQueue();

    if (onSettled) onSettled();
}

// Принудительный выход из режима (рестарт игры, «Играть снова»).
export function stopPrizeGame() {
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
    clearPrizeFx();
    clearVolcanoFx();
    setBoardContentOffset(0);
    setBoardRowOffsets(null);
    setQueueSizeLimit(0);             // обычная лента снова без ограничений

    if (isPrizeVisualActive() || isVolcanoVisualActive()) {
        normalizeChests(getGrid());
        setPrizeVisual(false);
        setVolcanoVisual(false);
        currentTheme = 'classic';
        rebuildUI();
        drawBackground();
        drawBoard();
        drawQueue();
    }
}
