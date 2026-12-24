// ДЕМОНСТРАЦИЯ ОЧКОВ ЗА УСТАНОВКУ ФИГУРЫ — отдельный самодостаточный процесс.
// Не изменяет и не переиспользует внутренности других модулей: свои тексты,
// свой слой, свой тикер, свои тайминги (часть кода намеренно продублирована,
// чтобы правки тут не задевали механику установки и существующие эффекты).
//
// Сценарий хода (обычная игра):
//   1. 0–250 мс — над каждым учтённым блоком всплывает «+<ценник>» (белое).
//   2. СРАЗУ после установки в ЦЕНТРЕ поставленной фигуры рождается СУММА и
//      СРАЗУ начинает расти (без паузы): она стартует с нуля и тут же «бежит»
//      единичками — первое число наливается в неё к моменту, когда оно пропадёт,
//      остальные прибавляются, когда числа на блоках пропадают (пропадать они
//      начинают с середины процесса их появления — ≈170–210 мс, до ~950 мс).
//   3. Значение «бежит» единичками, размер растёт (×3); рост заканчивается как
//      и раньше — после последнего пропавшего числа.
//   4. С середины роста сумма начинает плавно смещаться к числу счёта на панели,
//      продолжая докручивать значение и уменьшаясь до размера числа счёта.
//   5. Прилёт — сумма тает; после этого счёт игрока «добегает» до новой суммы
//      (ui.js: beginScoreHold/endScoreHold — вызываются из js/drag.js).
//
// Все числа — БЕЛЫЕ (цвет по тиру ценника отменён). Значок 👍 (ценник ≥ 10)
// берётся готовым цветным эмодзи из js/effects.js (makeIconSprite, только чтение).

import { Container, Text } from '../libs/pixi.min.mjs';
import { app, floatLayer } from './render.js';
import { uiLayer } from './ui.js';
import { getLayout, cellToPixel } from './layout.js';
import { animNow } from './anim_clock.js';
import { makeIconSprite } from './effects.js';

// ---- Размеры (доли клетки поля) ----
const BLOCK_FONT = 0.4;       // шрифт «+ценник» над блоком (как было)
const SUM_FONT = 0.85;        // шрифт суммы в начале (как было)
const SUM_GROW_MULT = 3;      // к концу роста сумма втрое крупнее
const BLOCK_RISE = 0.2;       // доля всплытия числа над блоком (как было)

// ---- Тайминги (мс от установки) ----
const APPEAR_WINDOW = 250;    // разброс появления чисел над блоками
const POP_MS = 130;           // «выскок» числа при появлении
const FADE_MS = 130;          // растворение пропадающего числа
const ADD_MS = 150;           // докрут суммы после одного пропавшего числа
// Исчезновения начинаются с СЕРЕДИНЫ появления чисел и длятся до VANISH_TO —
// поэтому сумма рождается и начинает расти, пока числа ещё появляются,
// а заканчивает рост там же, где и раньше (последнее исчезновение + ADD_MS).
const VANISH_FROM = APPEAR_WINDOW * 0.5;   // 125 мс — середина появления
const VANISH_TO = 950;                     // последнее исчезновение (как было)
const MIN_LIFE_MS = 170;                   // число должно успеть «прочитаться»
const SPREAD_FROM_GROW = 0.5; // смещение к панели начинается с этой доли роста
const FLY_MS = 760;           // длительность смещения к числу счёта (плавно)
const FLY_FADE_FROM = 0.84;   // с какой доли смещения сумма начинает таять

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

// Раскладка по времени для count чисел (порядок исчезновения случайный).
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

    // Первое исчезающее число появляется почти сразу — сумма рождается и
    // начинает расти уже с середины процесса появления чисел.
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

    let firstIndex = 0;
    let firstVanish = Infinity;
    let lastVanish = 0;
    for (let i = 0; i < n; i++) {
        if (blocks[i].vanishAt < firstVanish) {
            firstVanish = blocks[i].vanishAt;
            firstIndex = i;
        }
        if (blocks[i].vanishAt > lastVanish) lastVanish = blocks[i].vanishAt;
    }

    const growEndAt = lastVanish + ADD_MS;
    const flyStartAt = firstVanish + (growEndAt - firstVanish) * SPREAD_FROM_GROW;
    const flyEndAt = flyStartAt + FLY_MS;

    // «Вливания» в сумму: первое число наливается сразу с момента появления
    // (от 0) до исчезновения следующего числа, каждое следующее — от своего
    // исчезновения до исчезновения следующего, последнее — до growEndAt.
    // Так сумма растёт НЕПРЕРЫВНО от 0 до growEndAt (без пауз).
    const sorted = blocks
        .map((b, i) => ({ index: i, vanishAt: b.vanishAt }))
        .sort((a, b) => a.vanishAt - b.vanishAt);
    const adds = sorted.map((item, k) => ({
        from: k === 0 ? 0 : item.vanishAt,
        to: k === sorted.length - 1 ? growEndAt : sorted[k + 1].vanishAt,
    }));

    return { blocks, firstIndex, firstVanish, lastVanish, growEndAt, flyStartAt, flyEndAt, adds };
}

// Значение суммы в момент t. Сумма рождается сразу после установки (в центре
// фигуры) и СРАЗУ растёт — без паузы: вливания идут одно за другим непрерывно
// (tl.adds: первое — от 0 до исчезновения следующего числа, дальше — от
// исчезновения к исчезновению, последнее — до конца роста). Внутри вливания
// значение «бежит» единичками (докрут с замедлением).
function sumValueAt(tl, perValue, t) {
    if (t < 0) return 0;
    let value = 0;
    for (let i = 0; i < tl.adds.length; i++) {
        const add = tl.adds[i];
        if (t <= add.from) continue;
        value += perValue * easeOutCubic(clamp01((t - add.from) / Math.max(1, add.to - add.from)));
    }
    return value;
}

// Белый текст с тёмной тенью (шрифт и тень — как у прежних всплывающих чисел).
function makeText(text, fontSize) {
    const node = new Text({
        text,
        style: {
            fontFamily: 'Pacifico',
            fontSize,
            fill: 0xffffff,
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
// когда ширина числа меняется («бегущие единички»).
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
const active = [];      // идущие показы очков
let layer = null;       // собственный слой: в uiLayer сразу после floatLayer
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

    // Центр поставленной фигуры: сумма рождается здесь и сразу растёт.
    // Если клетки фигуры не передали — берём габарит учтённых клеток.
    const figure = Array.isArray(shapeCells) && shapeCells.length
        ? shapeCells
        : list.map((cell) => [cell.col, cell.row]);
    let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
    for (const [c, r] of figure) {
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
    }
    const spawnX = l.boardX + ((minC + maxC + 1) / 2) * l.cellSize;
    const spawnY = l.boardY + ((minR + maxR + 1) / 2) * l.cellSize;

    active.push({
        timeline,
        perValue: total / list.length,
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

// Полный сброс показа (новая игра в js/main.js). Незавершённые анимации убираем,
// но их onArrive всё равно вызываем — иначе счёт мог бы остаться «в ожидании».
export function resetScoreShow() {
    if (!active.length) return;
    const list = active.splice(0);
    for (const anim of list) {
        finish(anim);
        if (anim.onArrive) anim.onArrive();
    }
}

// Один кадр анимации. Время — animNow() (на паузе «Нового рекорда» замирает).
function update() {
    if (!active.length) return;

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

        // 2. Сумма рождается СРАЗУ после установки — в центре поставленной фигуры
        if (!a.spawned) {
            // Текст строим сразу в финальном размере (× SUM_GROW_MULT), а масштабом
            // узла управляем в пределах 1/SUM_GROW_MULT…1 — так надпись чёткая.
            const fontSize = l.cellSize * SUM_FONT * SUM_GROW_MULT;
            // Стартует с нуля и тут же растёт (значение считается ниже, в кадре)
            const sum = makeNumberNode('+0', fontSize, a.icon);
            sum.node.alpha = 0;
            layer.addChild(sum.node);
            a.sum = { node: sum.node, baseHalfH: sum.textNode.height / 2, setText: sum.setText };
            a.spawned = true;
        }

        // 3. Сумма: рост «бегущими единичками» и смещение к числу счёта
        if (a.sum) {
            const { node, baseHalfH, setText } = a.sum;
            const value = sumValueAt(tl, a.perValue, t);
            setText(`+${Math.round(value)}`);

            const frac = a.total > 0 ? clamp01(value / a.total) : 0;
            // Появление — с первого же кадра после установки (выскок за POP_MS)
            const appear = easeOutCubic(clamp01(t / POP_MS));

            let scale = (1 + (SUM_GROW_MULT - 1) * frac) * (0.75 + 0.25 * appear);
            let alpha = appear;

            // Крупнеющую сумму держим внутри поля (не залезаем на панель и в ленту)
            const halfH = baseHalfH * (scale / SUM_GROW_MULT);
            const topLimit = l.boardY + halfH + l.cellSize * 0.05;
            const bottomLimit = l.boardY + l.boardPixelSize - halfH - l.cellSize * 0.05;
            let ny = topLimit <= bottomLimit
                ? Math.min(Math.max(a.spawnY, topLimit), bottomLimit)
                : l.boardY + l.boardPixelSize / 2;
            let nx = a.spawnX;

            // С середины роста — плавно к числу счёта (значение ещё докручивается)
            if (t >= tl.flyStartAt) {
                const u = clamp01((t - tl.flyStartAt) / Math.max(1, tl.flyEndAt - tl.flyStartAt));
                // Мягкий разгон и мягкое торможение (кубическое сглаживание)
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
            }

            node.x = nx;
            node.y = ny;
            node.scale.set(scale / SUM_GROW_MULT);
            node.alpha = alpha;
        }

        // 4. Прилёт: сумма исчезает, счёт игрока «добегает» до новой суммы
        if (t >= tl.flyEndAt) {
            finish(a);
            active.splice(m, 1);
            if (a.onArrive) a.onArrive();
        }
    }
}
