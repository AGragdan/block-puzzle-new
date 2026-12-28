import { Application, Graphics, Container, Text, FillGradient } from '../libs/pixi.min.mjs';
import { BOARD_SIZE, QUEUE_COLS, getLayout, cellToPixel, getQueueSlotCenter, getQueueSlotCount } from './layout.js';
import { getGrid, getHasHammer, isShapeLocked } from './core.js';
import { getQueue, getShapes, PRICE_TAG_MAX } from './pieces.js';
import { buildOrnament, isLightBackground } from './background_ornament.js';
import { getCurrentTheme } from './theme.js';
import {
    isPrizeVisualActive, getPrizeCellColor, getStarTint, drawGemBlock, drawStarBlock,
    PRIZE_BOARD_BG, PRIZE_GRID_COLOR, PRIZE_BG_GRADIENT, PRIZE_PALETTE,
} from './prize_visual.js';
import { isStar } from './prize_field.js';
import { animNow, isAnimPaused } from './anim_clock.js';
import { blockFlickerActive, bgOverrideColor, bgOverrideAlpha, getGrayFactor } from './effects.js';

export const app = new Application();
export const bgLayer = new Container();
export const boardLayer = new Container();
export const highlightLayer = new Container();
export const waveLayer = new Container();
export const effectsLayer = new Container();
export const floatLayer = new Container();
export const queueLayer = new Container();
const hammerLayer = new Container();   // «бегущий» пунктир вокруг 3×3 при перетаскивании молотка

const shapeContainers = new Map();

export async function initRender() {
    const theme = getCurrentTheme();
    await app.init({
        resizeTo: window,
        background: theme.background,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
    });
    document.body.appendChild(app.canvas);
    app.stage.addChild(bgLayer);
    app.stage.addChild(boardLayer);
    app.stage.addChild(highlightLayer);
    app.stage.addChild(waveLayer);
    app.stage.addChild(hammerLayer);
    app.stage.addChild(effectsLayer);
    app.stage.addChild(floatLayer);
    app.stage.addChild(queueLayer);
    app.ticker.add(animateQueue);
    app.ticker.add(animatePlaceFx);
    app.ticker.add(updateLineWave);
    app.ticker.add(updateHammerAnts);
    app.ticker.add(animatePush);
    app.ticker.add(animateIdleShimmer);

    // Таймер покоя для «гирлянды»: любое действие указателя сбрасывает его.
    lastActivityTime = animNow();
    for (const evName of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
        window.addEventListener(evName, noteActivity, { passive: true });
    }
    // Возврат фокуса/вкладки — тоже «действие»: отсчёт 5 минут начинается
    // заново, иначе «гирлянда» вспыхнула бы сразу при возврате на страницу.
    window.addEventListener('focus', noteActivity);
    document.addEventListener('visibilitychange', noteActivity);
}

export function onResize(callback) {
    window.addEventListener('resize', () => callback(app.screen.width, app.screen.height));
}

export function drawBackground() {
    bgLayer.removeChildren();
    const theme = getCurrentTheme();

    if (bgOverrideColor !== null) {
        const g = new Graphics();
        g.rect(0, 0, app.screen.width, app.screen.height);
        g.fill({ color: bgOverrideColor, alpha: bgOverrideAlpha });
        bgLayer.addChild(g);
        return;
    }

    if (!theme.backgroundGradient) return;

    const gradientColors = isPrizeVisualActive() ? PRIZE_BG_GRADIENT : theme.backgroundGradient;
    const { top, bottom } = gradientColors;

    const gradient = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
            { offset: 0, color: top },
            { offset: 1, color: bottom },
        ],
        textureSpace: 'local',
    });

    const g = new Graphics();
    g.rect(0, 0, app.screen.width, app.screen.height);
    g.fill(gradient);
    bgLayer.addChild(g);

    // По бокам от колонки игры — фоновый орнамент из фигур набора (на широком
    // экране; в призовой игре он не нужен — там своя праздничная палитра).
    if (!isPrizeVisualActive()) drawBackgroundOrnament(gradientColors);
}

// Фоновый орнамент: крупные полупрозрачные белые фигуры из нашего набора
// («обои») — только слева и справа от колонки игры (поле + HUD-панель).
// Раскладку считает js/background_ornament.js (без Pixi): она же гарантирует,
// что на телефоне, где места по бокам нет, орнамент не рисуется; а по высоте
// экрана помещается не больше ~5 фигур. Узор детерминирован по размеру экрана,
// поэтому не «прыгает» при перерисовке фона.
// gradientColors — { top, bottom } текущего фона: на светлой теме (paper) белое
// на почти белом почти не видно, поэтому там альфа выше и добавляется тонкий
// контур в тон поля (theme.boardBg), чтобы фигуры читались.
// Перспектива: каждая фигура рисуется в локальных координатах и ставится со
// своим масштабом (scaleX, scaleY) — к горизонту меньше и сильнее сжата по Y,
// как будто фигуры лежат на наклонной плоскости, уходящей вдаль.
function drawBackgroundOrnament(gradientColors) {
    const l = getLayout();
    const theme = getCurrentTheme();
    const light = !!gradientColors && isLightBackground(gradientColors.top, gradientColors.bottom);

    const items = buildOrnament({
        width: app.screen.width,
        height: app.screen.height,
        cellSize: l.cellSize,
        boardX: l.boardX,
        boardPixelSize: l.boardPixelSize,
        shapes: getShapes(),
        light,
    });
    if (!items.length) return;

    for (const item of items) {
        const g = new Graphics();
        const cw = item.cell;
        const radius = cw * 0.16;
        const inset = cw * 0.03;
        for (const [c, r] of item.cells) {
            g.roundRect(
                c * cw + inset,
                r * cw + inset,
                cw - inset * 2,
                cw - inset * 2,
                radius
            );
            g.fill({ color: 0xffffff, alpha: item.alpha });
            if (light) {
                // Тонкий контур в тон поля: белое на светлом фоне без него
                // сливается (особенно у светлого верха градиента).
                g.stroke({ color: theme.boardBg, alpha: 0.55, width: Math.max(1, cw * 0.03) });
            }
        }
        g.scale.set(item.scaleX, item.scaleY);
        g.position.set(item.x, item.y);
        bgLayer.addChild(g);
    }
}

export function getShapeColor(shape) {
    if (shape.isHammer) return 0xffaa00;
    const palette = isPrizeVisualActive() ? getPrizePalette() : getCurrentTheme().palette;
    return palette[shape.colorIndex % palette.length] || palette[0];
}

export function getCellColor(val) {
    const palette = isPrizeVisualActive() ? getPrizePalette() : getCurrentTheme().palette;
    return palette[(val - 1) % palette.length] || palette[0];
}

// В призовом режиме — своя яркая палитра самоцветов.
function getPrizePalette() {
    return PRIZE_PALETTE;
}

function lerpColor(a, b, t) {
    const ar = (a >> 16) & 0xff, ag = (a >> 8) & 0xff, ab = a & 0xff;
    const br = (b >> 16) & 0xff, bg = (b >> 8) & 0xff, bb = b & 0xff;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return (r << 16) | (g << 8) | bl;
}

function drawBlock(gfx, x, y, size, color, theme) {
    const b = theme.block || {};
    // Если cornerRadius — дробное (0..0.5), умножаем на размер.
    // Если целое (например, 6), используем как есть (для обратной совместимости).
    let r = b.cornerRadius !== undefined ? b.cornerRadius : 6;
    if (r <= 0.5) {
        r = size * r;
    }
    
    const alpha = b.alpha !== undefined ? b.alpha : 1;

    if (b.shadow) {
        const s = b.shadow;
        gfx.roundRect(x + (s.offsetX || 0), y + (s.offsetY || 0), size, size, r);
        gfx.fill({ color: s.color || 0x000000, alpha: s.alpha || 0.2 });
    }

    gfx.roundRect(x, y, size, size, r);
    gfx.fill({ color, alpha });

    if (b.strokeColor !== null && b.strokeColor !== undefined) {
        gfx.stroke({ color: b.strokeColor, width: b.strokeWidth || 1 });
    }

    if (b.bevel) {
        const bevelH = size * 0.15;
        const light = b.bevelLight || { color: 0xffffff, alpha: 0.15 };
        const dark = b.bevelDark || { color: 0x000000, alpha: 0.1 };
        
        gfx.roundRect(x + 3, y + 2, size - 6, bevelH, Math.max(2, r - 3));
        gfx.fill({ color: light.color, alpha: light.alpha });
        
        gfx.roundRect(x + 3, y + size - bevelH - 2, size - 6, bevelH, Math.max(2, r - 3));
        gfx.fill({ color: dark.color, alpha: dark.alpha });
    }

    if (b.edgeHighlight) {
        gfx.roundRect(x + 2, y + 2, size - 4, size - 4, Math.max(2, r - 2));
        gfx.stroke({ color: 0xffffff, width: 1, alpha: 0.4 });
    }

    if (b.innerStroke) {
        const s = b.innerStroke;
        const inset = 3;
        gfx.roundRect(x + inset, y + inset, size - inset * 2, size - inset * 2, Math.max(0, r - inset));
        gfx.stroke({ color: s.color || 0xffffff, width: s.width || 1, alpha: s.alpha || 0.4 });
    }
}

// Молоток в стиле эмодзи 🔨: деревянная ручка + металлическая голова с бликом,
// муфтой и звёздочкой-блеском. color — акцентное кольцо-обмотка на ручке.
export function drawHammer(gfx, x, y, size, color = 0xffaa00) {
    const s = size;

    // ---- Ручка (дерево) ----
    const hw = s * 0.16;
    const hx = x + s * 0.42;
    const hy = y + s * 0.30;
    const hh = s * 0.62;
    const hr = Math.max(2, s * 0.07);

    gfx.roundRect(hx - s * 0.02, hy - s * 0.02, hw + s * 0.04, hh + s * 0.04, hr + s * 0.01);
    gfx.fill(0x5A3A21);                                       // тёмный контур
    gfx.roundRect(hx, hy, hw, hh, hr);
    gfx.fill(0xC0874A);                                       // дерево
    gfx.roundRect(hx + hw * 0.16, hy + hr, hw * 0.26, hh - hr * 2, hw * 0.12);
    gfx.fill({ color: 0xE8BE8C, alpha: 0.9 });                // блик
    gfx.roundRect(hx + hw * 0.66, hy + hr, hw * 0.22, hh - hr * 2, hw * 0.10);
    gfx.fill({ color: 0x8A5A2C, alpha: 0.6 });                // тень
    // цветное кольцо-обмотка (акцент)
    gfx.roundRect(hx - s * 0.015, hy + hh * 0.62, hw + s * 0.03, s * 0.075, s * 0.03);
    gfx.fill(color);
    gfx.roundRect(hx - s * 0.015, hy + hh * 0.62, hw + s * 0.03, s * 0.028, s * 0.02);
    gfx.fill({ color: 0xffffff, alpha: 0.28 });

    // ---- Голова и муфта (металл) ----
    const mw = s * 0.78;
    const mh = s * 0.33;
    const mx = x + s * 0.11;
    const my = y + s * 0.09;
    const mr = Math.max(3, s * 0.09);

    // муфта на стыке
    gfx.roundRect(hx - s * 0.02, my + mh - s * 0.02, hw + s * 0.04, s * 0.10, s * 0.035);
    gfx.fill(0x9AA6B2);
    gfx.roundRect(hx - s * 0.02, my + mh - s * 0.02, hw + s * 0.04, s * 0.035, s * 0.02);
    gfx.fill({ color: 0xffffff, alpha: 0.4 });

    gfx.roundRect(mx - s * 0.02, my - s * 0.02, mw + s * 0.04, mh + s * 0.04, mr + s * 0.012);
    gfx.fill(0x47535F);                                       // контур головы
    gfx.roundRect(mx, my, mw, mh, mr);
    gfx.fill(0xC2CBD5);                                       // металл
    gfx.roundRect(mx + s * 0.03, my + s * 0.03, mw - s * 0.06, mh * 0.30, mr * 0.8);
    gfx.fill({ color: 0xEDF3F8, alpha: 0.95 });               // верхний блик
    gfx.roundRect(mx + s * 0.03, my + mh * 0.66, mw - s * 0.06, mh * 0.24, mr * 0.7);
    gfx.fill({ color: 0x8B97A3, alpha: 0.75 });               // нижняя тень
    gfx.roundRect(mx + mw * 0.62, my + mh * 0.12, mw * 0.09, mh * 0.70, mr * 0.5);
    gfx.fill({ color: 0x6E7B88, alpha: 0.30 });               // грань

    // ---- Звёздочка-блеск ----
    const sx = mx + mw * 0.80;
    const sy = my + mh * 0.20;
    const sr = s * 0.05;
    gfx.poly([
        sx, sy - sr,
        sx + sr * 0.45, sy - sr * 0.45,
        sx + sr, sy,
        sx + sr * 0.45, sy + sr * 0.45,
        sx, sy + sr,
        sx - sr * 0.45, sy + sr * 0.45,
        sx - sr, sy,
        sx - sr * 0.45, sy - sr * 0.45,
    ]);
    gfx.fill({ color: 0xffffff, alpha: 0.95 });
}

function getSlotTarget(index) {
    const l = getLayout();
    const slot = getQueueSlotCenter(index);
    return {
        x: slot.x,
        y: slot.y,
        scale: 1,
        cell: slot.cell,
        alpha: index === 0 ? 1 : 0.9,
    };
}

function getSpawnTarget() {
    const l = getLayout();
    const slotW = l.boardPixelSize / QUEUE_COLS;
    return {
        x: l.boardX + l.boardPixelSize + slotW,
        y: l.queueY + l.queueCellSize * 2,
    };
}

function animateQueue() {
    if (isAnimPaused()) return;   // анимации хода на паузе — лента тоже замирает
    const speed = 0.2;
    for (const c of shapeContainers.values()) {
        c.x += (c._targetX - c.x) * speed;
        c.y += (c._targetY - c.y) * speed;
        c.scale.x += (c._targetScale - c.scale.x) * speed;
        c.scale.y = c.scale.x;

        // Красный контур заблокированной фигуры едет вместе с ней
        const outline = c._invalidOutline;
        if (outline) {
            outline.x = c.x;
            outline.y = c.y;
            outline.scale.x = c.scale.x;
            outline.scale.y = c.scale.y;
        }
    }
}

function renderShapeInContainer(container, shape, cellSize, color, alpha) {
    container.removeChildren();
    const theme = getCurrentTheme();

    if (shape.isHammer) {
        const bgColor = theme.palette[0];
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                const g = new Graphics();
                drawBlock(g, c * cellSize - cellSize * 1.5 + 2, r * cellSize - cellSize * 1.5 + 2, cellSize - 4, bgColor, theme);
                g.alpha = 0.6;
                container.addChild(g);
            }
        }
        const h = new Graphics();
        drawHammer(h, -cellSize * 1.5, -cellSize * 1.5, cellSize * 3);
        container.addChild(h);
        return;
    }

    let maxC = 0, maxR = 0;
    for (const [c, r] of shape.cells) {
        if (c > maxC) maxC = c;
        if (r > maxR) maxR = r;
    }
    const offsetX = -((maxC + 1) * cellSize) / 2;
    const offsetY = -((maxR + 1) * cellSize) / 2;

    for (const [c, r] of shape.cells) {
        const bx = offsetX + c * cellSize + 2;
        const by = offsetY + r * cellSize + 2;
        const g = new Graphics();
        if (isPrizeVisualActive()) drawGemBlock(g, bx, by, cellSize - 4, color);
        else drawBlock(g, bx, by, cellSize - 4, color, theme);
        g.alpha = alpha;
        container.addChild(g);
    }

    // «Ценник»: кружок с множителем очков справа от фигуры.
    // Высота у всех ценников одна — уровень верхней кромки самого высокого
    // габарита (4 клетки), чтобы в ленте они стояли в линию.
    const tag = Math.min(PRICE_TAG_MAX, shape.priceTag || 1);
    if (tag >= 2) {
        const tagTop = -cellSize * 2;
        container.addChild(
            buildPriceTag(tag, cellSize, offsetX + (maxC + 1) * cellSize, tagTop)
        );
    }
}

// ---------------- ЦЕННИК ФИГУРЫ ----------------
// Цвета берём из темы (theme.priceTag), чтобы кружок гармонировал с фоном.
const DEFAULT_PRICE_TAG = {
    fill: 0xFFF6E5,
    text: 0x6B4F2A,
    ring: { color: 0xFFFFFF, width: 1.5, alpha: 0.95 },
    shadow: { color: 0x000000, alpha: 0.25 },
};

// right — правая кромка габарита фигуры, topLine — общая для всех ценников
// горизонталь (локальные координаты контейнера)
function buildPriceTag(value, cellSize, right, topLine) {
    const cfg = getCurrentTheme().priceTag || DEFAULT_PRICE_TAG;

    const radius = Math.max(8, cellSize * 0.42);
    const cx = right + radius * 0.2;      // чуть выступает за правую кромку фигуры
    const cy = topLine - radius * 0.3;    // один уровень по высоте у всех фигур

    const layer = new Container();

    const shadow = new Graphics();
    shadow.circle(cx, cy + radius * 0.14, radius);
    shadow.fill({ color: cfg.shadow.color, alpha: cfg.shadow.alpha });
    layer.addChild(shadow);

    const badge = new Graphics();
    badge.circle(cx, cy, radius);
    badge.fill(cfg.fill);
    if (cfg.ring) {
        badge.stroke({ color: cfg.ring.color, width: cfg.ring.width, alpha: cfg.ring.alpha });
    }
    layer.addChild(badge);

    const label = new Text({
        text: String(value),
        style: {
            fontFamily: 'Pacifico',
            fontSize: radius * 1.05,
            fill: cfg.text,
            align: 'center',
        },
    });
    label.anchor.set(0.5);
    label.x = cx;
    label.y = cy;
    layer.addChild(label);

    return layer;
}

// ---------------- ЗАБЛОКИРОВАННАЯ ФИГУРА: КРАСНЫЙ КОНТУР ----------------
const INVALID_OUTLINE_COLOR = 0xFF3B30;
const OUTLINE_HOLD_MS = 400;   // сколько контур держится
const OUTLINE_FADE_MS = 200;   // сколько гаснет

// Рисует внешний силуэт фигуры в локальных (центрированных) координатах контейнера:
// только те стороны клеток, у которых нет соседа внутри самой фигуры.
function traceSilhouette(gfx, shape, cellSize) {
    let maxC = 0, maxR = 0;
    const cells = new Set();
    for (const [c, r] of shape.cells) {
        if (c > maxC) maxC = c;
        if (r > maxR) maxR = r;
        cells.add(`${c},${r}`);
    }

    const offsetX = -((maxC + 1) * cellSize) / 2;
    const offsetY = -((maxR + 1) * cellSize) / 2;
    const pad = Math.max(2, cellSize * 0.08);

    for (const [c, r] of shape.cells) {
        const x = offsetX + c * cellSize;
        const y = offsetY + r * cellSize;
        const left = x + pad;
        const right = x + cellSize - pad;
        const top = y + pad;
        const bottom = y + cellSize - pad;

        if (!cells.has(`${c},${r - 1}`)) { gfx.moveTo(left, top); gfx.lineTo(right, top); }
        if (!cells.has(`${c},${r + 1}`)) { gfx.moveTo(left, bottom); gfx.lineTo(right, bottom); }
        if (!cells.has(`${c - 1},${r}`)) { gfx.moveTo(left, top); gfx.lineTo(left, bottom); }
        if (!cells.has(`${c + 1},${r}`)) { gfx.moveTo(right, top); gfx.lineTo(right, bottom); }
    }
}

// Контур + мягкое свечение вокруг него, толщина считается от размера клетки,
// чтобы он одинаково читался на любом разрешении.
function buildInvalidOutline(shape, cellSize) {
    const box = new Container();
    const width = Math.max(2, Math.round(cellSize * 0.12));

    const glow = new Graphics();
    traceSilhouette(glow, shape, cellSize);
    glow.stroke({ color: INVALID_OUTLINE_COLOR, width: width * 2.4, cap: 'round', join: 'round', alpha: 0.2 });

    const line = new Graphics();
    traceSilhouette(line, shape, cellSize);
    line.stroke({ color: INVALID_OUTLINE_COLOR, width, cap: 'round', join: 'round', alpha: 1 });

    box.addChild(glow);
    box.addChild(line);
    return box;
}

function destroyInvalidOutline(container) {
    if (container._invalidOutlineTimer) {
        clearTimeout(container._invalidOutlineTimer);
        container._invalidOutlineTimer = null;
    }
    const outline = container._invalidOutline;
    container._invalidOutline = null;
    if (!outline) return;
    if (outline.parent) outline.parent.removeChild(outline);
    if (!outline.destroyed) outline.destroy({ children: true });
}

function fadeInvalidOutline(container) {
    const outline = container._invalidOutline;
    if (!outline || outline.destroyed) return;
    const start = animNow();
    const step = () => {
        if (container._invalidOutline !== outline || outline.destroyed) return;
        const t = Math.min((animNow() - start) / OUTLINE_FADE_MS, 1);
        outline.alpha = 1 - t;
        if (t < 1) requestAnimationFrame(step);
        else destroyInvalidOutline(container);
    };
    requestAnimationFrame(step);
}

// Подсветка попытки взять заблокированную (серую) фигуру.
// Вызывается только когда перетаскивание запрещено.
export function flashQueueInvalid(index) {
    const shape = getQueue()[index];
    if (!shape) return;

    const container = shapeContainers.get(shape.id);
    if (!container) return;

    destroyInvalidOutline(container);

    const outline = buildInvalidOutline(shape, getLayout().queueCellSize);
    outline.x = container.x;
    outline.y = container.y;
    outline.scale.x = container.scale.x;
    outline.scale.y = container.scale.y;
    outline.alpha = 1;
    queueLayer.addChild(outline);

    container._invalidOutline = outline;
    container._invalidOutlineTimer = setTimeout(() => {
        container._invalidOutlineTimer = null;
        fadeInvalidOutline(container);
    }, OUTLINE_HOLD_MS);
}

export function drawQueue() {
    const queue = getQueue();
    const slots = getQueueSlotCount();
    const visibleIds = new Set();
    for (let i = 0; i < slots; i++) if (queue[i]) visibleIds.add(queue[i].id);

    for (const [id, c] of shapeContainers.entries()) {
        if (!visibleIds.has(id)) {
            destroyInvalidOutline(c);
            queueLayer.removeChild(c);
            c.destroy();
            shapeContainers.delete(id);
        }
    }

    for (let i = 0; i < slots; i++) {
        const shape = queue[i];
        if (!shape) continue;

        const target = getSlotTarget(i);

        // Молоток всегда цветной, не проверяем размещаемость
        const locked = isShapeLocked(shape);
        let color = getShapeColor(shape);
        let alpha = target.alpha;

        if (locked) {
            color = 0x555555;
            alpha = 0.5;
        }

        let c = shapeContainers.get(shape.id);
        const isNew = !c;

        if (isNew) {
            c = new Container();
            shapeContainers.set(shape.id, c);
            queueLayer.addChild(c);
            const spawn = getSpawnTarget();
            c.x = spawn.x;
            c.y = spawn.y;
            c._targetX = spawn.x;
            c._targetY = spawn.y;
            c._targetScale = 1;
            c.scale.x = 1;
            c.scale.y = 1;
        }

        // Фигура снова влезает на поле — запрет снят вместе с контуром.
        // При смене размера клетки (ресайз) старый контур тоже убираем.
        if (!locked || c._lastCell !== target.cell) {
            destroyInvalidOutline(c);
        }

        // Ценник: его значение тоже влияет на перерисовку
        const tag = Math.min(PRICE_TAG_MAX, shape.priceTag || 1);

        if (isNew || c._lastCell !== target.cell || c._lastColor !== color || c._lastIsHammer !== shape.isHammer || c._lastAlpha !== alpha || c._lastTag !== tag) {
            renderShapeInContainer(c, shape, target.cell, color, alpha);
            c._lastCell = target.cell;
            c._lastColor = color;
            c._lastIsHammer = shape.isHammer;
            c._lastAlpha = alpha;
            c._lastTag = tag;
        }

        c._targetX = target.x;
        c._targetY = target.y;
        c._targetScale = target.scale;
    }
}

// ---------------- «ТОЛКАНИЕ» ЗАНЯТЫХ БЛОКОВ ПРИ ПЕРЕТАСКИВАНИИ ----------------
// Когда фигуру тащат над занятыми клетками, стоящие там блоки слегка сдвигаются
// в сторону движения, а когда фигура уходит/останавливается — плавно
// возвращаются на место. Только визуал: сетка и логика игры не меняются.
const PUSH_MAX_FRAC = 0.05;     // максимальное смещение — 5% клетки
const PUSH_DEADZONE_PX = 0.5;   // меньше — считаем, что движения нет
const PUSH_HOLD_MS = 120;       // сколько держим смещение после последнего движения
const PUSH_EASE = 0.25;         // плавность приближения к цели (за кадр)

const blockRefs = new Map();    // "c,r" -> { gfx, ox, oy, baseX, baseY }
let pushActive = new Set();     // клетки, которые сейчас «толкаем»
let pushVecX = 0, pushVecY = 0; // текущий вектор смещения (пиксели)
let pushLastUpdate = -1e9;

function registerBlockRef(key, gfx) {
    blockRefs.set(key, { gfx, ox: 0, oy: 0, baseX: gfx.x, baseY: gfx.y });
}

// Во время перетаскивания: набор занятых клеток под фигурой + шаг движения
// указателя. Смещение направлено по направлению этого движения.
export function setPushTarget(keys, dx, dy) {
    pushActive = new Set(keys);
    const speed = Math.hypot(dx, dy);
    if (speed < PUSH_DEADZONE_PX) {
        pushVecX = 0; pushVecY = 0;
    } else {
        const maxPx = getLayout().cellSize * PUSH_MAX_FRAC;
        pushVecX = (dx / speed) * maxPx;
        pushVecY = (dy / speed) * maxPx;
    }
    pushLastUpdate = animNow();
}

export function clearPush() {
    pushActive = new Set();
    pushVecX = 0; pushVecY = 0;
    pushLastUpdate = -1e9;
}

function animatePush() {
    if (blockRefs.size === 0) return;
    const fresh = (animNow() - pushLastUpdate) <= PUSH_HOLD_MS;
    for (const [key, ref] of blockRefs) {
        const on = fresh && pushActive.has(key);
        const tx = on ? pushVecX : 0;
        const ty = on ? pushVecY : 0;
        ref.ox += (tx - ref.ox) * PUSH_EASE;
        ref.oy += (ty - ref.oy) * PUSH_EASE;
        if (Math.abs(ref.ox) < 0.05) ref.ox = 0;
        if (Math.abs(ref.oy) < 0.05) ref.oy = 0;
        ref.gfx.x = ref.baseX + ref.ox;
        ref.gfx.y = ref.baseY + ref.oy;
    }
}

// ---------------- БЕЗДЕЙСТВИЕ: «ГИРЛЯНДА» НА БЛОКАХ ----------------
// Если экран в фокусе и игрок ничего не делает 5 минут, ВСЕ занятые блоки
// «вспыхивают» — каждый в своё время, со своей длительностью и яркостью, как
// лампочки на праздничной гирлянде (ёлке). Вся «гирлянда» укладывается в ~2 с,
// после чего снова 5 минут покоя и так далее. Любое действие игрока гасит
// «гирлянду» и начинает отсчёт заново. Блик — как у «играющей» линии (белый
// внутри контура блока, отступ 4 px) и той же яркости: пик 0.62 = WAVE_MAX_ALPHA.
const IDLE_DELAY_MS = 5 * 60 * 1000;   // 5 минут покоя до «гирлянды»
const GARLAND_TOTAL_MS = 2000;         // вся «гирлянда» — около 2 секунд
const GARLAND_PULSE_MIN_MS = 280;      // длительность одной вспышки (нижняя граница)
const GARLAND_PULSE_MAX_MS = 520;      // ...и верхняя (комфортный темп, без частого мелькания)
const GARLAND_PEAK_ALPHA = 0.62;       // пик яркости — как у линии (WAVE_MAX_ALPHA)
const GARLAND_PEAK_JITTER = 0.35;      // разброс яркости: 0.65…1.0 от пика
const GARLAND_DOUBLE_CHANCE = 0.3;     // у части блоков — второй короткий «подмиг»
const GARLAND_INSET = 4;               // блик внутри контура блока (как WAVE_INSET)
const GARLAND_RADIUS = 5;              // скругление блика (как у волны)
const GARLAND_RISE_FRACTION = 0.3;     // доля вспышки на разгон (остальное — угасание)

let lastActivityTime = 0;
let garlandNextAt = 0;                 // раньше этого времени новую «гирлянду» не запускаем
const idleGlints = [];                 // активные «огоньки»: { gfx, key, startTime, delay, pulseMs, peak }

function destroyGlint(g) {
    if (g.gfx.parent) g.gfx.parent.removeChild(g.gfx);
    if (!g.gfx.destroyed) g.gfx.destroy();
}

// Отметить любое действие игрока: гасим «огоньки» и сбрасываем таймер покоя.
export function noteActivity() {
    lastActivityTime = animNow();
    for (const g of idleGlints) destroyGlint(g);
    idleGlints.length = 0;
    garlandNextAt = 0;
}

// Экран в фокусе? В фоне (другая вкладка/свёрнутое окно) «гирлянду» не запускаем.
function isScreenFocused() {
    if (typeof document === 'undefined') return true;
    if (document.hidden) return false;
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) return false;
    return true;
}

// Огибающая одного «огонька»: мягкий быстрый разгон (30 % времени) и плавное
// угасание (70 %) — лампочка вспыхнула и погасла. Возвращает 0…1.
function garlandEnvelope(el, pulseMs) {
    if (el <= 0 || el >= pulseMs) return 0;
    const riseMs = pulseMs * GARLAND_RISE_FRACTION;
    if (el < riseMs) {
        const u = el / riseMs;
        return 1 - (1 - u) * (1 - u);         // ease-out к пику
    }
    const u = (el - riseMs) / (pulseMs - riseMs);
    return (1 - u) * (1 - u);                 // плавное угасание
}

// Один «огонёк» на блоке: белый блик внутри контура (как у «играющей» линии).
function spawnGarlandGlint(key, now, delay, pulseMs, peak) {
    const comma = key.indexOf(',');
    const c = parseInt(key.slice(0, comma), 10);
    const r = parseInt(key.slice(comma + 1), 10);
    const l = getLayout();
    const { x, y } = cellToPixel(c, r);
    const size = l.cellSize - GARLAND_INSET * 2;

    const g = new Graphics();
    g.roundRect(x + GARLAND_INSET, y + GARLAND_INSET, size, size, GARLAND_RADIUS);
    g.fill({ color: 0xffffff, alpha: 1 });
    g.alpha = 0;
    effectsLayer.addChild(g);
    idleGlints.push({ gfx: g, key, startTime: now, delay, pulseMs, peak });
}

// Запуск «гирлянды»: каждому занятому блоку — своё время вспышки, своя
// длительность и своя яркость; часть блоков «подмигивает» второй раз.
function startGarland(now) {
    const keys = [];
    for (const k of blockRefs.keys()) keys.push(k);
    if (keys.length === 0) return;

    for (const key of keys) {
        const pulseMs = GARLAND_PULSE_MIN_MS
            + Math.random() * (GARLAND_PULSE_MAX_MS - GARLAND_PULSE_MIN_MS);
        const delay = Math.random() * Math.max(0, GARLAND_TOTAL_MS - pulseMs);
        const peak = GARLAND_PEAK_ALPHA * (1 - GARLAND_PEAK_JITTER * Math.random());
        spawnGarlandGlint(key, now, delay, pulseMs, peak);

        if (Math.random() < GARLAND_DOUBLE_CHANCE) {
            const secondMs = GARLAND_PULSE_MIN_MS * 0.8
                + Math.random() * (GARLAND_PULSE_MAX_MS - GARLAND_PULSE_MIN_MS) * 0.6;
            const minStart = delay + pulseMs + 80;       // с паузой после первой вспышки
            const maxStart = GARLAND_TOTAL_MS - secondMs;
            if (minStart < maxStart) {
                const secondDelay = minStart + Math.random() * (maxStart - minStart);
                const secondPeak = GARLAND_PEAK_ALPHA * (1 - GARLAND_PEAK_JITTER * Math.random());
                spawnGarlandGlint(key, now, secondDelay, secondMs, secondPeak);
            }
        }
    }
}

function animateIdleShimmer() {
    const now = animNow();

    // Обновляем активные «огоньки» (до задержки и после конца вспышки — 0).
    for (let i = idleGlints.length - 1; i >= 0; i--) {
        const g = idleGlints[i];
        const el = now - g.startTime;
        if (el >= g.delay + g.pulseMs) {
            destroyGlint(g);
            idleGlints.splice(i, 1);
            continue;
        }
        g.gfx.alpha = g.peak * garlandEnvelope(el - g.delay, g.pulseMs);
    }

    if (now < garlandNextAt) return;                        // пауза после прошлой «гирлянды»
    if (now - lastActivityTime < IDLE_DELAY_MS) return;     // игрок активен
    if (blockRefs.size === 0) return;                       // нечего подсвечивать
    if (isPrizeVisualActive()) return;                      // в призовой игре не запускаем
    if (!isScreenFocused()) return;                         // вкладка/окно не в фокусе

    startGarland(now);
    garlandNextAt = now + GARLAND_TOTAL_MS + IDLE_DELAY_MS; // снова пауза 5 минут
}

export function drawBoard() {
    boardLayer.removeChildren();
    blockRefs.clear();
    const l = getLayout();
    const grid = getGrid();
    const theme = getCurrentTheme();

    const bg = new Graphics();
    bg.rect(l.boardX, l.boardY, l.boardPixelSize, l.boardPixelSize);
    bg.fill(isPrizeVisualActive() ? PRIZE_BOARD_BG : theme.boardBg);
    boardLayer.addChild(bg);

    const gridGfx = new Graphics();
    for (let i = 0; i <= BOARD_SIZE; i++) {
        const x = l.boardX + i * l.cellSize;
        const y = l.boardY + i * l.cellSize;
        gridGfx.moveTo(x, l.boardY);
        gridGfx.lineTo(x, l.boardY + l.boardPixelSize);
        gridGfx.moveTo(l.boardX, y);
        gridGfx.lineTo(l.boardX + l.boardPixelSize, y);
    }
    gridGfx.stroke({ width: 1, color: isPrizeVisualActive() ? PRIZE_GRID_COLOR : theme.gridColor });
    boardLayer.addChild(gridGfx);

    let flickerPhase = 0;
    if (blockFlickerActive) {
        flickerPhase = Math.floor(animNow() / 200) % 2;
    }

    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const val = grid[r][c];
            if (val === 0) continue;
            // Клетка скрыта на время анимации установки (сжатие→рост): её
            // рисует накладка из animatePlaceFx, а не обычное поле.
            if (suppressedCells.has(`${c},${r}`)) continue;
            const { x, y } = cellToPixel(c, r);
            const block = new Graphics();
            const blockSize = l.cellSize - 4;

            // Призовая игра: блоки-звёзды (со своим оттенком) и самоцветы.
            if (isPrizeVisualActive()) {
                if (isStar(val)) {
                    drawStarBlock(block, x + 2, y + 2, blockSize, getStarTint(val));
                } else {
                    let gemColor = getPrizeCellColor(val);
                    const gf = getGrayFactor(r);
                    if (gf > 0) gemColor = lerpColor(gemColor, 0x555555, gf);
                    drawGemBlock(block, x + 2, y + 2, blockSize, gemColor);
                }
                boardLayer.addChild(block);
                continue;
            }

            let color = getCellColor(val);

            if (blockFlickerActive && flickerPhase === 1) {
                const seed = (c * 7 + r * 13) % 10;
                if (seed < 4) color = 0xffffff;
            }

            const grayFactor = getGrayFactor(r);
            if (grayFactor > 0) {
                color = lerpColor(color, 0x555555, grayFactor);
            }

            drawBlock(block, x + 2, y + 2, blockSize, color, theme);
            boardLayer.addChild(block);
            registerBlockRef(`${c},${r}`, block);
        }
    }
}

// ---------------- АНИМАЦИЯ УСТАНОВКИ: СЖАТИЕ → РОСТ ----------------
// При отпускании фигуры её блоки «вжимаются» в поле: значительно уменьшаются,
// а затем возвращаются к обычному размеру. Весь процесс занимает полсекунды.
// Пока идёт анимация, клетки поставленной фигуры не рисуются обычным полем
// (suppressedCells) — иначе уменьшающийся блок «просвечивал» бы сквозь накладку.
const PLACE_FX_DURATION = 500;     // мс — сжатие + рост (полсекунды)
const PLACE_FX_MIN_SCALE = 0.78;   // до какого размера сжимаются блоки (78%)
const PLACE_FX_SHRINK_AT = 0.35;   // доля времени на сжатие (остальное — рост)
const PLACE_FX_INSET = 2;          // тот же отступ, что у блоков на поле

const PLACE_FX = [];               // активные анимации установки
const suppressedCells = new Set(); // клетки, скрытые обычной отрисовкой поля

function easeOutQuad(u) { return 1 - (1 - u) * (1 - u); }
function easeInOutQuad(u) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }

// Полный сброс анимаций установки (например, при рестарте игры).
export function resetPlaceFx() {
    for (const fx of PLACE_FX) {
        for (const cell of fx.cells) {
            if (cell.gfx.parent) cell.gfx.parent.removeChild(cell.gfx);
            if (!cell.gfx.destroyed) cell.gfx.destroy();
        }
    }
    PLACE_FX.length = 0;
    suppressedCells.clear();
}

export function shrinkGrowPlacedShape(shape, col, row) {
    if (!shape || shape.isHammer) return;
    // В призовой игре блоки ставим без анимации сжатия — там своя механика.
    if (isPrizeVisualActive()) return;

    const l = getLayout();
    const theme = getCurrentTheme();
    const grid = getGrid();
    const size = l.cellSize - PLACE_FX_INSET * 2;
    const now = animNow();

    const cells = [];
    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) continue;

        const val = grid[r][c];
        if (val === 0) continue;   // блок сгорел в линии — рисовать нечего

        const { x, y } = cellToPixel(c, r);
        const g = new Graphics();
        drawBlock(g, PLACE_FX_INSET, PLACE_FX_INSET, size, getCellColor(val), theme);
        // Пивот в центре клетки: блок сжимается и растёт «на месте».
        g.pivot.set(l.cellSize / 2, l.cellSize / 2);
        g.x = x + l.cellSize / 2;
        g.y = y + l.cellSize / 2;
        g.scale.set(1);
        effectsLayer.addChild(g);

        const key = `${c},${r}`;
        suppressedCells.add(key);
        cells.push({ gfx: g, key });
    }

    if (cells.length === 0) return;
    PLACE_FX.push({ cells, startTime: now });
}

function animatePlaceFx() {
    if (PLACE_FX.length === 0) return;
    const now = animNow();

    for (let i = PLACE_FX.length - 1; i >= 0; i--) {
        const fx = PLACE_FX[i];
        const t = (now - fx.startTime) / PLACE_FX_DURATION;

        if (t >= 1) {
            // Анимация закончена: убираем накладки и возвращаем клетки обычному
            // полю, затем перерисовываем доску (блоки снова видны в полный размер).
            for (const cell of fx.cells) {
                if (cell.gfx.parent) cell.gfx.parent.removeChild(cell.gfx);
                if (!cell.gfx.destroyed) cell.gfx.destroy();
                suppressedCells.delete(cell.key);
            }
            drawBoard();
            PLACE_FX.splice(i, 1);
            continue;
        }

        let s;
        if (t < PLACE_FX_SHRINK_AT) {
            const u = t / PLACE_FX_SHRINK_AT;
            s = 1 - (1 - PLACE_FX_MIN_SCALE) * easeInOutQuad(u);          // быстрое сжатие
        } else {
            const u = (t - PLACE_FX_SHRINK_AT) / (1 - PLACE_FX_SHRINK_AT);
            s = PLACE_FX_MIN_SCALE + (1 - PLACE_FX_MIN_SCALE) * easeOutQuad(u); // мягкий рост
        }
        for (const cell of fx.cells) cell.gfx.scale.set(s);
    }
}

// ---------------- ПОДСВЕТКА КЛЕТОК И «ИГРАЮЩАЯ» ЛИНИЯ ----------------
// Тонкая СИНЯЯ обводка внутри подсвеченных пустых клеток (по мотивам обводки
// самих блоков, но не белой, а синей) — чтобы место установки читалось чётче.
const HIGHLIGHT_OUTLINE_COLOR = 0x3E5568;

function strokeCellOutline(gfx, x, y, cellSize, color, radius) {
    const inset = Math.max(2, cellSize * 0.06);
    const width = Math.max(1, cellSize * 0.035);
    gfx.roundRect(x + 2 + inset, y + 2 + inset,
        cellSize - 4 - inset * 2, cellSize - 4 - inset * 2,
        Math.max(2, radius - inset * 0.5));
    gfx.stroke({ color, width, alpha: 0.6 });
}

// «Играющая» линия: по очищаемым линиям бежит волна светлых бликов, высвечивая
// внутреннюю часть каждого блока (внутри обводки). Направление — от того края
// поля, к которому ближе поставленные блоки: для горизонтальной линии это
// левый/правый край, для вертикальной — верх/низ.
const WAVE_PERIOD = 1300;       // мс — полный пробег волны по линии
const WAVE_SIGMA = 0.16;        // ширина светового «фронта» (доля длины линии)
const WAVE_MAX_ALPHA = 0.62;    // яркость блика внутри блока
const WAVE_INSET = 4;           // блик рисуется внутри обводки блока

const lineWave = { active: false, signature: '', startTime: 0, glints: [] };

function clearLineWave() {
    for (const gl of lineWave.glints) {
        if (gl.gfx.parent) gl.gfx.parent.removeChild(gl.gfx);
        if (!gl.gfx.destroyed) gl.gfx.destroy();
    }
    lineWave.glints.length = 0;
    lineWave.active = false;
    lineWave.signature = '';
}

function buildWaveGlint(x, y, cellSize) {
    const g = new Graphics();
    g.roundRect(x + WAVE_INSET, y + WAVE_INSET,
        cellSize - WAVE_INSET * 2, cellSize - WAVE_INSET * 2, 5);
    g.fill({ color: 0xffffff, alpha: 1 });
    g.alpha = 0;
    waveLayer.addChild(g);
    return g;
}

// Направление волны зависит от положения поставленной фигуры (её центроида):
// ближе к левому краю — волна идёт слева направо (и наоборот); аналогично верх/низ.
function setLineWave(rows, cols, centroidCol, centroidRow) {
    const l = getLayout();
    const nearLeft = centroidCol <= (BOARD_SIZE - 1) / 2;
    const nearTop = centroidRow <= (BOARD_SIZE - 1) / 2;
    const sig = `${rows.join(',')}|${cols.join(',')}|${nearLeft ? 'L' : 'R'}|${nearTop ? 'T' : 'B'}`;

    if (lineWave.active && lineWave.signature === sig) return;   // тот же набор — волна продолжается

    clearLineWave();
    const cell = l.cellSize;
    const span = BOARD_SIZE - 1;

    for (const r of rows) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            const { x, y } = cellToPixel(c, r);
            const u = nearLeft ? c / span : (span - c) / span;
            lineWave.glints.push({ gfx: buildWaveGlint(x, y, cell), u });
        }
    }
    for (const c of cols) {
        for (let r = 0; r < BOARD_SIZE; r++) {
            const { x, y } = cellToPixel(c, r);
            const u = nearTop ? r / span : (span - r) / span;
            lineWave.glints.push({ gfx: buildWaveGlint(x, y, cell), u });
        }
    }

    lineWave.active = lineWave.glints.length > 0;
    lineWave.signature = sig;
    lineWave.startTime = animNow();
}

function updateLineWave() {
    if (!lineWave.active || lineWave.glints.length === 0) return;
    const phase = ((animNow() - lineWave.startTime) / WAVE_PERIOD) % 1;
    const denom = WAVE_SIGMA * WAVE_SIGMA;
    for (const gl of lineWave.glints) {
        const d = gl.u - phase;
        gl.gfx.alpha = Math.exp(-(d * d) / denom) * WAVE_MAX_ALPHA;
    }
}

// ---------------- МОЛОТОК: «бегущий» жирный пунктир вокруг выделения 3×3 ----------------
const HAMMER_ANTS = { gfx: null, rect: null, active: false };
const HAMMER_ANT_COLOR = 0x000000;   // чёрный пунктир
const HAMMER_ANT_SPEED = 0.035;      // px/мс — скорость «пробега» по кругу
const HAMMER_GREY = 0x9AA0A6;        // серый для блоков внутри зоны молотка
const HAMMER_GREY_ALPHA = 0.85;

// Точки периметра прямоугольника со скруглёнными углами (шаг sample) с
// накопленной длиной — для равномерной укладки пунктира по всему контуру.
function perimeterPoints(x, y, w, h, rr, step) {
    const r = Math.max(0, Math.min(rr, w / 2, h / 2));
    const pts = [];
    let acc = 0;
    const push = (px, py) => {
        if (pts.length) {
            const p = pts[pts.length - 1];
            acc += Math.hypot(px - p.x, py - p.y);
        }
        pts.push({ x: px, y: py, len: acc });
    };
    const seg = (x1, y1, x2, y2) => {
        const d = Math.hypot(x2 - x1, y2 - y1);
        const n = Math.max(1, Math.ceil(d / step));
        for (let i = 1; i <= n; i++) push(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n);
    };
    const arc = (cx, cy, rad, a0, a1) => {
        const d = Math.abs(a1 - a0) * rad;
        const n = Math.max(2, Math.ceil(d / step));
        for (let i = 1; i <= n; i++) {
            const a = a0 + (a1 - a0) * i / n;
            push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        }
    };

    push(x + r, y);                                  // старт: верх, после верх-левого угла
    seg(x + r, y, x + w - r, y);                     // верх
    arc(x + w - r, y + r, r, -Math.PI / 2, 0);       // верх-правый угол
    seg(x + w, y + r, x + w, y + h - r);             // право
    arc(x + w - r, y + h - r, r, 0, Math.PI / 2);    // низ-правый угол
    seg(x + w - r, y + h, x + r, y + h);             // низ
    arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);  // низ-левый угол
    seg(x, y + h - r, x, y + r);                     // лево
    arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);    // верх-левый угол

    return { pts, total: acc };
}

// Укладывает пунктир вдоль периметра: штрихи dash, промежутки gap, сдвиг phase.
function drawDashesAlong(gfx, pts, dash, gap, phase, total) {
    const P = dash + gap;
    const firstK = Math.floor((0 - phase) / P) - 1;
    const lastK = Math.ceil((total - phase) / P) + 1;
    for (let k = firstK; k <= lastK; k++) {
        const gs = k * P + phase;
        const a = Math.max(gs, 0);
        const b = Math.min(gs + dash, total);
        if (b <= a) continue;
        let started = false;
        for (let i = 1; i < pts.length; i++) {
            const p0 = pts[i - 1], p1 = pts[i];
            if (p1.len <= a) continue;
            if (p0.len >= b) break;
            const sa = Math.max(a, p0.len);
            const sb = Math.min(b, p1.len);
            if (sb <= sa) continue;
            const segLen = (p1.len - p0.len) || 1;
            const t0 = (sa - p0.len) / segLen;
            const t1 = (sb - p0.len) / segLen;
            const x0 = p0.x + (p1.x - p0.x) * t0, y0 = p0.y + (p1.y - p0.y) * t0;
            const x1 = p0.x + (p1.x - p0.x) * t1, y1 = p0.y + (p1.y - p0.y) * t1;
            if (!started) { gfx.moveTo(x0, y0); started = true; }
            gfx.lineTo(x1, y1);
        }
    }
}

// Задать/обновить прямоугольник выделения молотка (центр — клетка cx,cy).
function showHammerAnts(cx, cy) {
    const l = getLayout();
    const minC = Math.max(0, cx - 1), maxC = Math.min(BOARD_SIZE - 1, cx + 1);
    const minR = Math.max(0, cy - 1), maxR = Math.min(BOARD_SIZE - 1, cy + 1);
    if (minC > maxC || minR > maxR) return;
    const cell = l.cellSize;
    // Скругление углов «как у блока»: берём из темы (доля → в пиксели; 0 у neon).
    const theme = getCurrentTheme();
    let rr = (theme.block && theme.block.cornerRadius !== undefined) ? theme.block.cornerRadius : 6;
    if (rr <= 0.5) rr = (cell - 4) * rr;
    HAMMER_ANTS.rect = {
        x: l.boardX + minC * cell + 2,
        y: l.boardY + minR * cell + 2,
        w: (maxC - minC + 1) * cell - 4,
        h: (maxR - minR + 1) * cell - 4,
        rr,
    };
    if (!HAMMER_ANTS.gfx) {
        HAMMER_ANTS.gfx = new Graphics();
        hammerLayer.addChild(HAMMER_ANTS.gfx);
    }
    HAMMER_ANTS.active = true;
}

function clearHammerAnts() {
    const A = HAMMER_ANTS;
    if (!A.active && !A.gfx) return;
    A.active = false;
    if (A.gfx) A.gfx.clear();
}

function updateHammerAnts() {
    const A = HAMMER_ANTS;
    if (!A.active || !A.gfx || !A.rect) return;
    const cell = getLayout().cellSize;
    const r = A.rect;
    const dash = Math.max(14, cell * 0.36);            // длина штриха (×2)
    const gap = dash;                                  // промежуток = длине штриха
    const width = Math.max(2.5, cell * 0.13 * 0.7);    // толщина −30%
    const phase = (animNow() * HAMMER_ANT_SPEED) % (dash + gap);

    const { pts, total } = perimeterPoints(r.x, r.y, r.w, r.h, r.rr || 0, Math.max(2, cell * 0.06));

    A.gfx.clear();
    drawDashesAlong(A.gfx, pts, dash, gap, phase, total);
    // Прямые торцы: визуальная длина штриха = dash, промежуток = gap (= dash).
    A.gfx.stroke({ color: HAMMER_ANT_COLOR, width, alpha: 0.97, cap: 'butt', join: 'round' });
}

export function drawHighlight(shape, col, row, mode, lines) {
    highlightLayer.removeChildren();
    if (!shape) { clearLineWave(); clearHammerAnts(); return; }
    const l = getLayout();
    const theme = getCurrentTheme();

    if (shape.isHammer) {
        clearLineWave();
        const grid = getGrid();
        for (let r = -1; r <= 1; r++) {
            for (let c = -1; c <= 1; c++) {
                const cc = col + c;
                const rr = row + r;
                if (cc < 0 || cc >= BOARD_SIZE || rr < 0 || rr >= BOARD_SIZE) continue;
                if (grid[rr][cc] === 0) continue;   // пустые клетки не серым
                const { x, y } = cellToPixel(cc, rr);
                const g = new Graphics();
                g.roundRect(x + 2, y + 2, l.cellSize - 4, l.cellSize - 4, 6);
                g.fill({ color: HAMMER_GREY, alpha: HAMMER_GREY_ALPHA });
                highlightLayer.addChild(g);
            }
        }
        showHammerAnts(col, row);
        return;
    }

    clearHammerAnts();

    let hl;
    if (mode === 'line') hl = theme.highlight.line;
    else if (mode === 'valid') hl = theme.highlight.valid;
    else hl = theme.highlight.invalid;

    // Клетки самой фигуры — это и есть пустые клетки, доступные для установки.
    const shapeRects = [];
    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) continue;
        const { x, y } = cellToPixel(c, r);
        shapeRects.push({ x, y });
        const g = new Graphics();
        g.roundRect(x + 2, y + 2, l.cellSize - 4, l.cellSize - 4, 6);
        g.fill({ color: hl.blockColor || hl.color, alpha: hl.blockAlpha || hl.alpha });
        if (mode === 'line') g.stroke({ color: hl.color, width: 3 });
        highlightLayer.addChild(g);
    }

    if (mode === 'line' && lines) {
        for (const r of lines.rows) {
            for (let c = 0; c < BOARD_SIZE; c++) {
                const { x, y } = cellToPixel(c, r);
                const g = new Graphics();
                g.roundRect(x + 2, y + 2, l.cellSize - 4, l.cellSize - 4, 6);
                g.fill({ color: hl.color, alpha: hl.alpha });
                highlightLayer.addChild(g);
            }
        }
        for (const c of lines.cols) {
            for (let r = 0; r < BOARD_SIZE; r++) {
                const { x, y } = cellToPixel(c, r);
                const g = new Graphics();
                g.roundRect(x + 2, y + 2, l.cellSize - 4, l.cellSize - 4, 6);
                g.fill({ color: hl.color, alpha: hl.alpha });
                highlightLayer.addChild(g);
            }
        }
    }

    // Тонкая синяя обводка на пустых клетках установки (обычная подсветка и линия).
    if (mode === 'valid' || mode === 'line') {
        for (const rect of shapeRects) {
            const g = new Graphics();
            strokeCellOutline(g, rect.x, rect.y, l.cellSize, HIGHLIGHT_OUTLINE_COLOR, 6);
            highlightLayer.addChild(g);
        }
    }

    // «Играющая» линия — только когда установка уберёт линию(и).
    if (mode === 'line' && lines && (lines.rows.length || lines.cols.length)) {
        let sumC = 0, sumR = 0;
        for (const [dc, dr] of shape.cells) { sumC += col + dc; sumR += row + dr; }
        const n = shape.cells.length || 1;
        setLineWave(lines.rows, lines.cols, sumC / n, sumR / n);
    } else {
        clearLineWave();
    }
}

export function clearHighlight() {
    highlightLayer.removeChildren();
    clearLineWave();
    clearHammerAnts();
}