// ОБУЧАЮЩАЯ ПОДСКАЗКА ПЕРВОГО ХОДА.
// Пока игрок не поставил свою первую фигуру, показывается рука с пальцем:
// он появляется, указывая на центральную фигуру ленты (слот 1 из трёх; смотрит
// справа налево и слегка вниз), затем вместе с фигурой — в том же виде, как при
// перетаскивании игроком (полноразмерный «призрак», alpha 0.9) — поднимается
// вверх, как будто тянет её на поле. Как только палец с фигурой дошли до
// середины игрового поля, оба исчезают (фигура остаётся на своём месте в
// ленте), короткая пауза — и всё повторяется, пока игрок не установит свою
// первую фигуру.
//
// Модуль самодостаточный: свой слой в uiLayer сразу после floatLayer (над полем
// и лентой, под попапами), свой тикер, время — animNow() (на паузе «Нового
// рекорда» замирает). Ввод не перехватывает: eventMode = 'none'.
// Во время перетаскивания игроком (js/drag.js: isDraggingPiece) и при открытых
// попапах подсказка прячется и возвращается, если ход так и не был сделан.

import { Container, Graphics } from '../libs/pixi.min.mjs';
import { app, floatLayer, getShapeColor } from './render.js';
import { getLayout, getQueueSlotCenter } from './layout.js';
import { getQueue } from './pieces.js';
import { animNow } from './anim_clock.js';
import { makeGlyphSprite } from './effects.js';
import { isDraggingPiece } from './drag.js';
import {
    uiLayer,
    isGameOverVisible,
    isRecordVisible,
    isPrizeIntroVisible,
    isSuperPrizeVisible,
    isNoMovesPopupVisible,
} from './ui.js';
import { isPrizeModeActive } from './prize_mode.js';

export const TUTORIAL_KEY = 'blockPuzzleTutorialDone';

// Какую фигуру ленты «тащит» подсказка: центральную (слот 1 из трёх).
// Если в этом слоте пусто/молоток — берётся слот 0.
const HINT_SLOT = 1;

// ---- Тайминги цикла (мс от начала цикла) ----
const START_DELAY_MS = 450;    // пауза после старта игры, прежде чем появится палец
const APPEAR_MS = 220;         // палец проявляется, указывая на фигуру
const MOVE_MS = 1150;          // палец с фигурой поднимаются до середины поля
const RISE_MS = 160;           // фигура «выезжает» из лотка (0.6 → полная клетка)
const VANISH_MS = 220;         // исчезновение в конце
const PAUSE_MS = 650;          // пауза перед повтором
const RESUME_DELAY_MS = 500;   // пауза, если игрок тащил фигуру, но не поставил её

// Лёгкая пульсация фигуры «в руке» — как при перетаскивании игроком (js/drag.js)
const PULSE_AMPLITUDE = 0.015;
const PULSE_PERIOD = 1200;

// ---- Палец (глиф NotoEmoji, сплошной силуэт) ----
const FINGER_GLYPH = '👈';      // рука, указывающая влево
const FINGER_SIZE = 2.6;        // размер спрайта в клетках поля
const FINGER_ROTATION = -0.2;   // наклон: смотрит влево и слегка вниз (рад)
const FINGER_COLOR = 0xffffff;  // белый силуэт...
const FINGER_SHADOW_COLOR = 0x000000; // ...и мягкая тень под ним (читается на светлых темах)
const FINGER_SHADOW_ALPHA = 0.22;
const FINGER_SHADOW_OFFSET = 0.05; // смещение тени вниз, доли размера
const FINGER_TIP_FRAC = 0.44;   // кончик пальца — на 44 % размера левее центра спрайта
const FINGER_TIP_GAP = 0.08;    // зазор между кончиком и правым краем фигуры (клетки)
const FINGER_TIP_DROP = 0.06;   // кончик чуть ниже середины фигуры (клетки)

// ---- Фигура «в руке» (та же отрисовка, что у призрака в js/drag.js createGhost) ----
const GHOST_ALPHA = 0.9;
const GHOST_INSET = 2;          // отступ внутри клетки, px
const GHOST_RADIUS = 6;         // скругление блока, px

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (u) => 1 - Math.pow(1 - u, 3);
const easeInOutCubic = (u) => (u < 0.5
    ? 4 * u * u * u
    : 1 - Math.pow(-2 * u + 2, 3) / 2);

// ---------- СОСТОЯНИЕ ----------
let layer = null;            // контейнер подсказки (в uiLayer сразу после floatLayer)
let tickerAdded = false;
let active = false;          // подсказка должна работать (первый ход ещё не сделан)
let done = false;            // «первый ход сделан» (в памяти; дублируется в localStorage)
let cycleNodes = null;       // узлы текущего цикла + его геометрия
let cycleStart = 0;          // время (animNow) начала цикла
let notBefore = 0;           // не начинать цикл раньше этого времени (animNow)

// Слой: над полем и лентой, под попапами — как у показа очков (score_show.js).
function attachLayer() {
    if (!layer) {
        layer = new Container();
        layer.eventMode = 'none';            // ввод не перехватываем
        layer.interactiveChildren = false;
    }
    if (layer.parent === uiLayer) return;

    const floatIdx = floatLayer && floatLayer.parent === uiLayer
        ? uiLayer.getChildIndex(floatLayer)
        : -1;
    if (floatIdx >= 0) uiLayer.addChildAt(layer, floatIdx + 1);
    else uiLayer.addChild(layer);
}

function ensureTicker() {
    if (tickerAdded) return;
    app.ticker.add(update);
    tickerAdded = true;
}

// Центр спрайта руки, при котором кончик пальца попадает в точку (tipX, tipY).
// Кончик — левая оконечность глифа (на FINGER_TIP_FRAC размера левее центра);
// с наклоном FINGER_ROTATION он оказывается левее и чуть ниже центра спрайта.
function fingerCenterForTip(tipX, tipY, size) {
    const lx = -FINGER_TIP_FRAC * size;
    const cos = Math.cos(FINGER_ROTATION);
    const sin = Math.sin(FINGER_ROTATION);
    return {
        x: tipX - lx * cos,
        y: tipY - lx * sin,
    };
}

// Рука с пальцем: белый сплошной силуэт глифа NotoEmoji + мягкая тень под ним.
function createFinger(cell) {
    const size = cell * FINGER_SIZE;
    const wrap = new Container();

    const shadow = makeGlyphSprite(FINGER_GLYPH, size, FINGER_SHADOW_COLOR);
    shadow.alpha = FINGER_SHADOW_ALPHA;
    shadow.y = size * FINGER_SHADOW_OFFSET;
    wrap.addChild(shadow);

    const hand = makeGlyphSprite(FINGER_GLYPH, size, FINGER_COLOR);
    wrap.addChild(hand);

    wrap.rotation = FINGER_ROTATION;
    return wrap;
}

// Фигура «в руке» — ровно как призрак при перетаскивании игроком (js/drag.js):
// скруглённые квадраты цвета фигуры, отступ 2 px, радиус 6, alpha 0.9.
function createGhost(shape, cell) {
    const g = new Graphics();
    const color = getShapeColor(shape);
    for (const [c, r] of shape.cells) {
        g.roundRect(
            c * cell + GHOST_INSET,
            r * cell + GHOST_INSET,
            cell - GHOST_INSET * 2,
            cell - GHOST_INSET * 2,
            GHOST_RADIUS
        );
        g.fill(color);
    }
    g.alpha = 0;
    return g;
}

// Убрать узлы цикла. Текстуры глифов лежат в кеше js/effects.js — их не трогаем.
function stopCycle() {
    if (!cycleNodes) return;
    const { ghost, finger } = cycleNodes;

    if (ghost.parent) ghost.parent.removeChild(ghost);
    ghost.destroy();

    if (finger.parent) finger.parent.removeChild(finger);
    const kids = finger.removeChildren();
    for (const child of kids) {
        if (child.__solidIcon) child.destroy();
        else child.destroy({ texture: true });
    }
    finger.destroy();

    cycleNodes = null;
}

// Начать цикл: палец указывает на центральную фигуру ленты (слот 1 из трёх),
// фигура «в руке» готова подниматься. Геометрия считается по текущей раскладке
// (js/layout.js).
function startCycle(now) {
    stopCycle();

    const queue = getQueue();
    const canMiddle = queue.length > HINT_SLOT && queue[HINT_SLOT] && !queue[HINT_SLOT].isHammer;
    const slotIndex = canMiddle ? HINT_SLOT : 0;
    const shape = queue[slotIndex];
    if (!shape || shape.isHammer) return false;

    const l = getLayout();
    const cell = l.cellSize;
    const slot = getQueueSlotCenter(slotIndex);

    let maxC = 0, maxR = 0;
    for (const [c, r] of shape.cells) {
        if (c > maxC) maxC = c;
        if (r > maxR) maxR = r;
    }
    const w = (maxC + 1) * cell;
    const h = (maxR + 1) * cell;

    attachLayer();

    const ghost = createGhost(shape, cell);
    // Пивот в центре фигуры: масштаб меняется вокруг центра, позиция — центр.
    ghost.pivot.set(w / 2, h / 2);
    layer.addChild(ghost);

    const finger = createFinger(cell);
    finger.alpha = 0;
    layer.addChild(finger);

    cycleNodes = {
        ghost,
        finger,
        w,
        h,
        startCx: slot.x,                         // центр слота фигуры (центральный слот)
        startCy: slot.y,
        endCy: l.boardY + l.boardPixelSize / 2,  // середина игрового поля
        startScale: slot.cell / cell,            // размер фигуры в ленте (0.6 клетки)
    };
    cycleStart = now;
    return true;
}

// Попапы и призовая игра: подсказка на это время прячется.
function blockedByPopup() {
    return isGameOverVisible() || isRecordVisible() || isPrizeIntroVisible()
        || isSuperPrizeVisible() || isNoMovesPopupVisible() || isPrizeModeActive();
}

// Один кадр подсказки. Время — animNow() (на паузе «Нового рекорда» замирает).
function update() {
    if (!active || isTutorialDone()) {
        stopCycle();
        return;
    }

    const now = animNow();

    // Игрок сам тащит фигуру (или она возвращается в слот) либо открыт попап
    // (Game Over, рекорд, призовой режим…): прячемся, после — начнём заново.
    if (isDraggingPiece() || blockedByPopup()) {
        stopCycle();
        notBefore = now + RESUME_DELAY_MS;
        return;
    }

    if (now < notBefore) return;

    if (!cycleNodes) {
        if (!startCycle(now)) return;
    }

    if (layer && layer.parent !== uiLayer) attachLayer();

    const c = cycleNodes;
    const t = now - cycleStart;
    const cell = getLayout().cellSize;

    // ---- Движение: палец с фигурой поднимаются вверх до середины поля ----
    const moveStart = APPEAR_MS;
    const moveEnd = moveStart + MOVE_MS;
    const uMove = clamp01((t - moveStart) / MOVE_MS);
    const eMove = easeInOutCubic(uMove);

    const cx = c.startCx;
    const cy = c.startCy + (c.endCy - c.startCy) * eMove;

    // Фигура «выезжает» из лотка: масштаб 0.6 → 1.0 (как выезд фигуры в руке),
    // затем — лёгкая пульсация, как при перетаскивании игроком.
    const uRise = clamp01((t - moveStart) / RISE_MS);
    let ghostScale = c.startScale + (1 - c.startScale) * easeOutCubic(uRise);
    if (t > moveStart + RISE_MS) {
        const phase = ((now - (cycleStart + moveStart + RISE_MS)) / PULSE_PERIOD) * Math.PI * 2;
        ghostScale *= 1 + PULSE_AMPLITUDE * Math.sin(phase);
    }

    c.ghost.x = cx;
    c.ghost.y = cy;
    c.ghost.scale.set(ghostScale);

    // Кончик пальца — у правого края фигуры, чуть ниже её середины: рука как бы
    // «держится» за фигуру справа и тянет её вверх.
    const tipX = cx + (c.w / 2) * ghostScale + cell * FINGER_TIP_GAP;
    const tipY = cy + cell * FINGER_TIP_DROP;
    const fc = fingerCenterForTip(tipX, tipY, cell * FINGER_SIZE);
    c.finger.x = fc.x;
    c.finger.y = fc.y;

    // ---- Прозрачность: появление пальца → движение → исчезновение обоих ----
    const fadeIn = easeOutCubic(clamp01(t / APPEAR_MS));
    const fadeOut = t <= moveEnd ? 1 : Math.max(0, 1 - (t - moveEnd) / VANISH_MS);
    const ghostIn = clamp01((t - moveStart) / RISE_MS);

    c.finger.alpha = fadeIn * fadeOut;
    c.ghost.alpha = GHOST_ALPHA * easeOutCubic(ghostIn) * fadeOut;

    // ---- Конец цикла: небольшая пауза и всё повторяется вновь ----
    if (t >= moveEnd + VANISH_MS + PAUSE_MS) {
        startCycle(now);
    }
}

// ---------- ПУБЛИЧНОЕ API ----------

export function initTutorial() {
    ensureTicker();
}

// Первый ход уже сделан? (флаг в localStorage — переживает перезапуск игры)
export function isTutorialDone() {
    if (done) return true;
    try {
        return localStorage.getItem(TUTORIAL_KEY) === '1';
    } catch (e) {
        return false;
    }
}

// Игрок установил свою первую фигуру — подсказка больше не нужна.
export function markTutorialDone() {
    if (done) return;
    done = true;
    try {
        localStorage.setItem(TUTORIAL_KEY, '1');
    } catch (e) {
        // localStorage может быть недоступен — тогда просто запомним в памяти
    }
    active = false;
    stopCycle();
}

// Показать подсказку (старт игры и «Играть снова»): работает, пока игрок не
// поставил свою первую фигуру.
export function startTutorial() {
    if (isTutorialDone()) {
        active = false;
        stopCycle();
        return;
    }
    ensureTicker();
    active = true;
    notBefore = animNow() + START_DELAY_MS;
    stopCycle();
}

// Полная остановка (например, перед пересборкой раскладки при resize).
export function stopTutorial() {
    active = false;
    stopCycle();
}

