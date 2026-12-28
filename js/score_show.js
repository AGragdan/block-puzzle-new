// ДЕМОНСТРАЦИЯ ОЧКОВ ЗА УСТАНОВКУ ФИГУРЫ — отдельный самодостаточный процесс.
// Не изменяет и не переиспользует внутренности других модулей: свои тексты,
// свой слой, свой тикер, свои тайминги (часть кода намеренно продублирована,
// чтобы правки тут не задевали механику установки и существующие эффекты).
//
// Сценарий хода (обычная игра):
//   1. 0–250 мс — над каждым учтённым блоком всплывает «+<ценник>» (белое);
//      числа по одному пропадают, начиная с середины их появления
//      (≈170–210 мс) и до ~950 мс, порядок случайный.
//   2. СРАЗУ после установки в ЦЕНТРЕ поставленной фигуры появляется СУММА —
//      уже с ПОЛНЫМ значением и в полном размере (×3 от 0.85 клетки), без роста
//      и докрута.
//   3. Сразу как появилась — сумма летит к числу счёта на панели (полёт 760 мс,
//      кубическое сглаживание), уменьшаясь до размера числа счёта и тая на прилёте.
//   4. Прилёт — сумма тает; после этого счёт игрока «добегает» до новой суммы
//      (ui.js: beginScoreHold/endScoreHold — вызываются из js/drag.js).
//   5. Если ход убрал линию(и) — над каждой убранной линией чуть позже суммы
//      (LINE_BONUS_DELAY) появляется слегка золотистое «+50» (по одному на
//      линию, в стороне от точки рождения суммы) и летит к числу счёта той же
//      анимацией; счёт ждёт и его прилёта.
//
// Все числа очков за установку — БЕЛЫЕ (цвет по тиру ценника отменён); «+50»
// за линию — золотистое. Значок 👍 (ценник ≥ 10) берётся готовым цветным
// эмодзи из js/effects.js (makeIconSprite, только чтение).

import { Container, Text } from '../libs/pixi.min.mjs';
import { app, floatLayer } from './render.js';
import { uiLayer } from './ui.js';
import { getLayout, cellToPixel } from './layout.js';
import { animNow } from './anim_clock.js';
import { makeIconSprite } from './effects.js';
import { getLineBonusSpot } from './line_bonus_layout.js';

// ---- Размеры (доли клетки поля) ----
const BLOCK_FONT = 0.4;       // шрифт «+ценник» над блоком (как было)
const SUM_FONT = 0.85;        // базовый шрифт суммы (как было)
const SUM_SIZE_MULT = 3;      // сумма сразу показывается втрое крупнее базового шрифта
const BLOCK_RISE = 0.2;       // доля всплытия числа над блоком (как было)

// ---- Тайминги (мс от установки) ----
const APPEAR_WINDOW = 250;    // разброс появления чисел над блоками
const POP_MS = 130;           // «выскок» числа при появлении
const FADE_MS = 130;          // растворение пропадающего числа
// Исчезновения чисел над блоками начинаются с СЕРЕДИНЫ их появления и длятся
// до VANISH_TO. Сама сумма от этих моментов не зависит: она появляется сразу
// с полным значением и сразу же летит к числу счёта.
const VANISH_FROM = APPEAR_WINDOW * 0.5;   // 125 мс — середина появления
const VANISH_TO = 950;                     // последнее исчезновение (как было)
const MIN_LIFE_MS = 170;                   // число должно успеть «прочитаться»
const FLY_MS = 760;           // полёт суммы к числу счёта — с момента появления (плавно)
const FLY_FADE_FROM = 0.84;   // с какой доли полёта сумма начинает таять

// ---- Очки за убранные линии: «+50» над каждой линией ----
// (позиция надписи — js/line_bonus_layout.js: над линией, внутри поля, не в
// точке рождения суммы за установку)
const LINE_BONUS_FONT = SUM_FONT * 2;     // шрифт «+50» (меньше суммы ×3)
const LINE_BONUS_COLOR = 0xFFD86B;        // слегка золотистый
const LINE_BONUS_DELAY = 260;             // появляется позже суммы за установку
const LINE_BONUS_STAGGER = 220;           // разнос по времени, если линий за ход несколько

// ---- Очки спецприза (СУПЕР+100, МЕГА+200 …): число отсоединяется от надписи ----
const SPECIAL_POINTS_FLY_MS = 760;        // полёт числа к счёту (как у остальных очков)
const SPECIAL_POINTS_ARC = 0.22;          // изгиб дуги (доля длины пути «число → счёт»)

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (u) => 1 - Math.pow(1 - u, 3);

// Геометрия числа счёта на панели — ПРОДУБЛИРОВАНА из js/ui.js (buildUI):
// panelMargin = клетка*0.4, panelH = клетка*2, scoreText.y = panelY + panelH*0.58,
// шрифт счёта = клетка*0.95. Если панель там изменится — поправить здесь.
function getScoreSpot(l) {
    const panelMargin = l.cellSize * 0.4;
    const panelH = l.cellSize * 2;
    return {
        x: l.boardX + l.boardPixelSize / 2,
        y: panelMargin + panelH * 0.58,
        font: l.cellSize * 0.95,
    };
}

// Центр фигуры по габариту её клеток ([col, row]) — в пикселях поля.
// Нужен для суммы за установку (здесь она рождается) и для того, чтобы «+50»
// за линию не появилось в той же точке.
function getFigureCenter(cells) {
    if (!Array.isArray(cells) || !cells.length) return null;
    const l = getLayout();
    let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
    for (const [c, r] of cells) {
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
    }
    return {
        x: l.boardX + ((minC + maxC + 1) / 2) * l.cellSize,
        y: l.boardY + ((minR + maxR + 1) / 2) * l.cellSize,
    };
}

// Раскладка по времени для count чисел над блоками (порядок исчезновения случайный).
// Сумма от этой раскладки не зависит — она сразу с полным значением и сразу летит.
function buildTimeline(count) {
    const n = Math.max(1, Math.floor(count) || 1);

    const order = [];
    for (let i = 0; i < n; i++) order.push(i);
    for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
    }

    const blocks = [];
    for (let i = 0; i < n; i++) {
        blocks.push({ appearAt: Math.random() * APPEAR_WINDOW, vanishAt: 0 });
    }

    // Первое исчезающее число появляется почти сразу.
    blocks[order[0]].appearAt = Math.random() * 40;

    // Моменты исчезновения рассыпаны от середины появления (VANISH_FROM) до
    // VANISH_TO и перемешаны; раньше, чем число успеют прочитать, оно не тает.
    const span = Math.max(1, VANISH_TO - VANISH_FROM);
    for (let k = 0; k < n; k++) {
        const idx = order[k];
        // Первое исчезновение — всегда у середины появления (не зависит от n)
        const frac = k === 0
            ? Math.random() * 0.04
            : (n > 1 ? (k + Math.random() * 0.9) / n : 0);
        const slot = VANISH_FROM + frac * span;
        blocks[idx].vanishAt = Math.max(slot, blocks[idx].appearAt + MIN_LIFE_MS);
    }

    return { blocks };
}

// Текст с тёмной тенью (шрифт и тень — как у прежних всплывающих чисел).
// fill — цвет заливки (по умолчанию белый; «+50» за линию — золотистый).
function makeText(text, fontSize, fill = 0xffffff) {
    const node = new Text({
        text,
        style: {
            fontFamily: 'Pacifico',
            fontSize,
            fill,
            dropShadow: {
                color: 0x000000,
                alpha: 0.6,
                blur: 4,
                distance: 2,
                angle: Math.PI / 4,
            },
        },
    });
    node.anchor.set(0.5);
    return node;
}

// Число с необязательным значком 👍 справа. setText переставляет значок,
// если текст числа меняется (сейчас текст постоянный).
function makeNumberNode(text, fontSize, icon) {
    const textNode = makeText(text, fontSize);

    if (!icon) {
        return {
            node: textNode,
            textNode,
            setText: (next) => { if (textNode.text !== next) textNode.text = next; },
        };
    }

    const iconSize = fontSize * 0.9;
    const gap = fontSize * 0.14;
    const iconSprite = makeIconSprite(icon, iconSize, 0);

    const node = new Container();
    node.addChild(textNode);
    node.addChild(iconSprite);

    const setText = (next) => {
        if (textNode.text !== next) textNode.text = next;
        const totalWidth = textNode.width + gap + iconSize;
        textNode.x = -totalWidth / 2 + textNode.width / 2;
        iconSprite.x = totalWidth / 2 - iconSize / 2;
    };
    setText(text);

    return { node, textNode, setText };
}

// Удаление узла: текстуры значков 👍 лежат в кеше js/effects.js — их не трогаем.
function disposeNode(node) {
    if (!node) return;
    if (node.parent) node.parent.removeChild(node);
    if (node.children && node.children.length) {
        const kids = node.removeChildren();
        for (const child of kids) {
            if (child.__solidIcon) child.destroy();
            else child.destroy({ texture: true });
        }
        node.destroy();
    } else {
        node.destroy({ texture: true });
    }
}

// ---------- СЛОЙ, ТИКЕР, СОСТОЯНИЕ ----------
const active = [];        // идущие показы очков за установку
const lineBonuses = [];   // «+50» за убранные линии (летят к числу счёта)
const specialFlights = []; // числа спецпризов («+100» от «СУПЕР+100») летят к счёту
let layer = null;         // собственный слой: в uiLayer сразу после floatLayer
let tickerAdded = false;

// Слой должен быть выше панели (HUD), но ниже попапов — поэтому ставим его
// в uiLayer сразу после floatLayer. После resize (initUI пересобирает uiLayer)
// слой отцепляется — возвращаем его на место при показе/на следующем кадре.
function attachLayer() {
    if (!layer) layer = new Container();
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

function finish(anim) {
    for (let i = 0; i < anim.blockNodes.length; i++) {
        disposeNode(anim.blockNodes[i]);
        anim.blockNodes[i] = null;
    }
    if (anim.sum) {
        disposeNode(anim.sum.node);
        anim.sum = null;
    }
}

// Убрать надписи «+50» одного показа очков за линии.
function finishLineBonus(anim) {
    for (const item of anim.nodes) disposeNode(item.node);
    anim.nodes.length = 0;
}

// Показ очков за установку фигуры.
// cells — учтённые клетки (поставленные блоки + занятые соседи),
// shapeCells — клетки самой поставленной фигуры ([col, row]) — по ним считается
// центр, в котором рождается сумма, value — ценник (очки за клетку),
// total — сумма за установку (result.base), onArrive — вызов в момент прилёта
// суммы к числу счёта.
export function showPlacementScore({ cells, shapeCells = null, value, total, onArrive = null }) {
    const list = Array.isArray(cells) ? cells : [];
    if (!list.length) {
        if (onArrive) onArrive();
        return;
    }

    attachLayer();
    ensureTicker();

    const l = getLayout();
    const timeline = buildTimeline(list.length);

    const spots = list.map((cell) => {
        const { x, y } = cellToPixel(cell.col, cell.row);
        const cx = x + l.cellSize / 2;
        const cy = y + l.cellSize / 2;
        const topLimit = l.boardY - l.cellSize * 0.5;
        return {
            x: cx,
            y: cy,
            rise: Math.min(l.cellSize * 2.2, Math.max(0, cy - topLimit)) * BLOCK_RISE,
        };
    });

    // Центр поставленной фигуры: сумма появляется здесь (сразу с полным значением).
    // Если клетки фигуры не передали — берём габарит учтённых клеток.
    const figure = Array.isArray(shapeCells) && shapeCells.length
        ? shapeCells
        : list.map((cell) => [cell.col, cell.row]);
    const center = getFigureCenter(figure) || {
        x: l.boardX + l.boardPixelSize / 2,
        y: l.boardY + l.boardPixelSize / 2,
    };
    const spawnX = center.x;
    const spawnY = center.y;

    active.push({
        timeline,
        total,
        blockValue: Math.round(value),
        icon: value >= 10 ? '👍' : null,   // ценник с пальцем — значок, как раньше
        startTime: animNow(),
        spots,
        spawnX,
        spawnY,
        blockNodes: new Array(list.length).fill(null),
        sum: null,
        spawned: false,
        onArrive,
    });
}

// Очки за убранные линии: над каждой убранной линией появляется «+50»
// (слегка золотистым) — чуть позже суммы за установку — и летит к числу счёта
// той же анимацией: кубическое сглаживание, уменьшение до размера числа счёта,
// растворение на прилёте. lines — [{ type: 'row' | 'col', index }] (индекс строки
// или столбца поля), points — очки за одну линию, shapeCells — клетки
// поставленной фигуры (там рождается сумма — «+50» не должно появиться в той же
// точке), onArrive — вызов по прилёту (один на весь показ).
export function showLineBonus({ lines, points, shapeCells = null, onArrive = null }) {
    const list = Array.isArray(lines) ? lines : [];
    const value = Math.round(points) || 0;
    if (!list.length || value <= 0) {
        if (onArrive) onArrive();
        return;
    }

    attachLayer();
    ensureTicker();

    const l = getLayout();
    const fontPx = l.cellSize * LINE_BONUS_FONT;
    const sumCenter = getFigureCenter(shapeCells);
    const nodes = [];

    for (let i = 0; i < list.length; i++) {
        const line = list[i];
        const node = makeText(`+${value}`, fontPx, LINE_BONUS_COLOR);

        // «Прямо над линией», внутри поля и не в точке рождения суммы за установку.
        const { x, y } = getLineBonusSpot({
            line,
            layout: l,
            halfW: node.width / 2,
            halfH: node.height / 2,
            sumCenter,
        });

        node.alpha = 0;
        node.x = x;
        node.y = y;
        layer.addChild(node);
        // При нескольких линиях за ход надписи появляются с разносом по времени.
        nodes.push({ node, fontPx, startX: x, startY: y, delay: LINE_BONUS_DELAY + i * LINE_BONUS_STAGGER });
    }

    // Показ завершён, когда долетит последняя надпись.
    const endTime = LINE_BONUS_DELAY + (list.length - 1) * LINE_BONUS_STAGGER + FLY_MS;
    lineBonuses.push({ nodes, startTime: animNow(), endTime, onArrive });
}

// Очки спецприза: число («+100» от «СУПЕР+100») отсоединяется от улетающей
// надписи (само слово летит к индикатору комбо, как раньше) и летит к числу
// счёта по плавной дуге (квадратичная кривая), уменьшаясь до размера счёта и
// тая на прилёте. onArrive — момент начисления очков (вызывает js/drag.js).
// text — «+100», color — цвет обводки надписи, fontSize — размер шрифта числа
// (как у надписи), x/y — точка отсоединения, scale — масштаб в этот момент.
export function showSpecialPoints({ text, color, fontSize, x, y, scale = 1, onArrive = null }) {
    const value = typeof text === 'string' ? text : '';
    if (!value) {
        if (onArrive) onArrive();
        return;
    }

    attachLayer();
    ensureTicker();

    const node = new Text({
        text: value,
        style: {
            fontFamily: 'Pacifico',
            fontSize,
            fill: 0xffffff,
            stroke: { color, width: Math.max(2, fontSize * 0.07), join: 'round' },
            dropShadow: {
                color: 0x000000,
                alpha: 0.55,
                blur: 6,
                distance: 2,
                angle: Math.PI / 2,
            },
        },
    });
    node.anchor.set(0.5);
    node.x = x;
    node.y = y;
    node.scale.set(scale);
    layer.addChild(node);

    specialFlights.push({
        node,
        startTime: animNow(),
        startX: x,
        startY: y,
        baseFont: fontSize,
        startScale: scale,
        onArrive,
    });
}

// Полный сброс показа (новая игра в js/main.js). Незавершённые анимации убираем,
// но их onArrive всё равно вызываем — иначе счёт мог бы остаться «в ожидании».
export function resetScoreShow() {
    if (active.length) {
        const list = active.splice(0);
        for (const anim of list) {
            finish(anim);
            if (anim.onArrive) anim.onArrive();
        }
    }
    if (lineBonuses.length) {
        const list = lineBonuses.splice(0);
        for (const anim of list) {
            finishLineBonus(anim);
            if (anim.onArrive) anim.onArrive();
        }
    }
    // Числа спецприза в полёте: при сбросе (новая игра) просто убираем —
    // начислять их уже некуда, счёт обнулён, onArrive не вызываем.
    if (specialFlights.length) {
        const list = specialFlights.splice(0);
        for (const f of list) disposeNode(f.node);
    }
}

// Один кадр анимации. Время — animNow() (на паузе «Нового рекорда» замирает).
function update() {
    if (!active.length && !lineBonuses.length && !specialFlights.length) return;

    if (layer && layer.parent !== uiLayer) attachLayer();

    const now = animNow();
    const l = getLayout();
    const sumFontBase = l.cellSize * SUM_FONT;
    const scoreSpot = getScoreSpot(l);

    for (let m = active.length - 1; m >= 0; m--) {
        const a = active[m];
        const tl = a.timeline;
        const t = now - a.startTime;

        // 1. Числа над блоками: всплывают и по одному пропадают
        for (let i = 0; i < tl.blocks.length; i++) {
            const b = tl.blocks[i];
            const spot = a.spots[i];

            if (!a.blockNodes[i] && t >= b.appearAt && t < b.vanishAt) {
                const { node } = makeNumberNode(`+${a.blockValue}`, l.cellSize * BLOCK_FONT, a.icon);
                node.alpha = 0;
                layer.addChild(node);
                a.blockNodes[i] = node;
            }

            const node = a.blockNodes[i];
            if (!node) continue;

            if (t >= b.vanishAt) {
                disposeNode(node);
                a.blockNodes[i] = null;
                continue;
            }

            const age = t - b.appearAt;
            const life = Math.max(1, b.vanishAt - b.appearAt);
            // У короткоживущих чисел «выскок» и растворение пропорционально короче
            const popMs = Math.min(POP_MS, life * 0.5);
            const fadeMs = Math.min(FADE_MS, life * 0.55);
            const pop = easeOutCubic(clamp01(age / popMs));
            const rise = easeOutCubic(clamp01(age / life));
            const fadeStart = b.vanishAt - fadeMs;
            const fade = t <= fadeStart ? 0 : clamp01((t - fadeStart) / fadeMs);

            node.x = spot.x;
            node.y = spot.y - spot.rise * rise;
            node.alpha = (1 - fade) * clamp01(age / (popMs * 0.6));
            node.scale.set((0.62 + 0.38 * pop) * (1 - 0.28 * fade));
        }

        // 2. Сумма появляется СРАЗУ после установки — в центре поставленной фигуры,
        // уже с полным значением и в полном размере (роста нет)
        if (!a.spawned) {
            // Текст строим сразу в полном размере (× SUM_SIZE_MULT); масштабом узла
            // только уменьшаем его при полёте к счёту — так надпись чёткая.
            const fontSize = l.cellSize * SUM_FONT * SUM_SIZE_MULT;
            const sum = makeNumberNode(`+${Math.round(a.total)}`, fontSize, a.icon);
            sum.node.alpha = 0;
            layer.addChild(sum.node);
            a.sum = { node: sum.node, baseHalfH: sum.textNode.height / 2 };
            a.spawned = true;
        }

        // 3. Сумма: сразу с полным значением летит к числу счёта
        if (a.sum) {
            const { node, baseHalfH } = a.sum;

            // Появление — с первого же кадра после установки (выскок за POP_MS),
            // размер сразу полный (× SUM_SIZE_MULT)
            const appear = easeOutCubic(clamp01(t / POP_MS));

            let scale = SUM_SIZE_MULT * (0.75 + 0.25 * appear);
            let alpha = appear;

            // Сумму держим внутри поля (не залезаем на панель и в ленту)
            const halfH = baseHalfH * (scale / SUM_SIZE_MULT);
            const topLimit = l.boardY + halfH + l.cellSize * 0.05;
            const bottomLimit = l.boardY + l.boardPixelSize - halfH - l.cellSize * 0.05;
            let ny = topLimit <= bottomLimit
                ? Math.min(Math.max(a.spawnY, topLimit), bottomLimit)
                : l.boardY + l.boardPixelSize / 2;
            let nx = a.spawnX;

            // Полёт к числу счёта — сразу с момента появления: мягкий разгон и
            // мягкое торможение (кубическое сглаживание)
            const u = clamp01(t / Math.max(1, FLY_MS));
            const e = u < 0.5
                ? 4 * u * u * u
                : 1 - Math.pow(-2 * u + 2, 3) / 2;
            const targetScale = scoreSpot.font / sumFontBase;
            scale += (targetScale - scale) * e;
            nx += (scoreSpot.x - nx) * e;
            ny += (scoreSpot.y - ny) * e;
            if (u > FLY_FADE_FROM) {
                alpha = Math.max(0, 1 - (u - FLY_FADE_FROM) / (1 - FLY_FADE_FROM));
            }

            node.x = nx;
            node.y = ny;
            node.scale.set(scale / SUM_SIZE_MULT);
            node.alpha = alpha;
        }

        // 4. Прилёт: сумма исчезает, счёт игрока «добегает» до новой суммы
        if (t >= FLY_MS) {
            finish(a);
            active.splice(m, 1);
            if (a.onArrive) a.onArrive();
        }
    }

    // ---- Очки за убранные линии: «+50» над линиями ----
    // Появляются позже суммы (LINE_BONUS_DELAY) и летят к числу счёта той же
    // анимацией: «выскок», кубическое сглаживание, уменьшение до размера числа
    // счёта, растворение с FLY_FADE_FROM полёта. У каждой линии своя задержка
    // (LINE_BONUS_DELAY + i × LINE_BONUS_STAGGER) — при нескольких линиях за ход
    // надписи появляются не одновременно.
    for (let m = lineBonuses.length - 1; m >= 0; m--) {
        const b = lineBonuses[m];
        const t = now - b.startTime;

        for (const item of b.nodes) {
            const { node } = item;
            if (!node) continue;
            const lt = t - item.delay;
            if (lt < 0) continue;                 // ещё не появилось (alpha 0)
            if (lt >= FLY_MS) {                   // эта надпись уже прилетела
                disposeNode(node);
                item.node = null;
                continue;
            }

            const appear = easeOutCubic(clamp01(lt / POP_MS));
            const u = clamp01(lt / Math.max(1, FLY_MS));
            const e = u < 0.5
                ? 4 * u * u * u
                : 1 - Math.pow(-2 * u + 2, 3) / 2;

            const targetScale = scoreSpot.font / item.fontPx;
            let scale = 0.75 + 0.25 * appear;
            scale += (targetScale - scale) * e;

            let alpha = appear;
            if (u > FLY_FADE_FROM) {
                alpha = Math.max(0, 1 - (u - FLY_FADE_FROM) / (1 - FLY_FADE_FROM));
            }

            node.x = item.startX + (scoreSpot.x - item.startX) * e;
            node.y = item.startY + (scoreSpot.y - item.startY) * e;
            node.scale.set(scale);
            node.alpha = alpha;
        }

        // Прилёт последней надписи: «+50» исчезают, счёт «добегает» (или ждёт
        // остальные показы — сумму за установку, числа спецпризов).
        if (t >= b.endTime) {
            finishLineBonus(b);
            lineBonuses.splice(m, 1);
            if (b.onArrive) b.onArrive();
        }
    }

    // ---- Очки спецприза: число летит к счёту по плавной дуге ----
    // Квадратичная кривая: начало (где число отсоединилось от надписи) →
    // контрольная точка вбок от прямой «начало → счёт» → число счёта. Мягкое
    // кубическое сглаживание, уменьшение до размера счёта, растворение в конце;
    // по прилёте — onArrive (там очки начисляются).
    for (let m = specialFlights.length - 1; m >= 0; m--) {
        const f = specialFlights[m];
        const t = now - f.startTime;
        const u = clamp01(t / Math.max(1, SPECIAL_POINTS_FLY_MS));
        const e = u < 0.5
            ? 4 * u * u * u
            : 1 - Math.pow(-2 * u + 2, 3) / 2;

        const ex = scoreSpot.x;
        const ey = scoreSpot.y;
        const dx = ex - f.startX;
        const dy = ey - f.startY;
        const dist = Math.hypot(dx, dy) || 1;
        const bend = dist * SPECIAL_POINTS_ARC;
        // Перпендикуляр к прямой «начало → счёт» (для пути вверх — вбок)
        const cx = (f.startX + ex) / 2 + (-dy / dist) * bend;
        const cy = (f.startY + ey) / 2 + (dx / dist) * bend;

        const v = 1 - e;
        f.node.x = v * v * f.startX + 2 * v * e * cx + e * e * ex;
        f.node.y = v * v * f.startY + 2 * v * e * cy + e * e * ey;

        const targetScale = scoreSpot.font / f.baseFont;
        f.node.scale.set(f.startScale + (targetScale - f.startScale) * e);

        let alpha = 1;
        if (u > FLY_FADE_FROM) {
            alpha = Math.max(0, 1 - (u - FLY_FADE_FROM) / (1 - FLY_FADE_FROM));
        }
        f.node.alpha = alpha;

        if (t >= SPECIAL_POINTS_FLY_MS) {
            disposeNode(f.node);
            specialFlights.splice(m, 1);
            if (f.onArrive) f.onArrive();
        }
    }
}
