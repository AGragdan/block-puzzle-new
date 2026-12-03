import { Application, Graphics, Container, Text, FillGradient } from '../libs/pixi.min.mjs';
import { BOARD_SIZE, QUEUE_SLOTS, getLayout, cellToPixel } from './layout.js';
import { getGrid, getHasHammer, isShapeLocked } from './core.js';
import { getQueue, PRICE_TAG_MAX } from './pieces.js';
import { getCurrentTheme } from './theme.js';
import {
    isPrizeVisualActive, getPrizeCellColor, drawGemBlock, drawChestBlock,
    PRIZE_BOARD_BG, PRIZE_GRID_COLOR, PRIZE_BG_GRADIENT, PRIZE_PALETTE,
} from './prize_visual.js';
import { CHEST_VALUE } from './prize_field.js';
import { animNow, isAnimPaused } from './anim_clock.js';
import { blockFlickerActive, bgOverrideColor, bgOverrideAlpha, getGrayFactor } from './effects.js';

export const app = new Application();
export const bgLayer = new Container();
export const boardLayer = new Container();
export const highlightLayer = new Container();
export const effectsLayer = new Container();
export const floatLayer = new Container();
export const queueLayer = new Container();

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
    app.stage.addChild(effectsLayer);
    app.stage.addChild(floatLayer);
    app.stage.addChild(queueLayer);
    app.ticker.add(animateQueue);
    app.ticker.add(animatePops);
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

export function drawHammer(gfx, x, y, size, color = 0xffaa00) {
    gfx.roundRect(x + size * 0.4, y + size * 0.3, size * 0.2, size * 0.6, size * 0.1);
    gfx.fill(0x8B4513);
    gfx.roundRect(x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.3, size * 0.1);
    gfx.fill(color);
    gfx.roundRect(x + size * 0.15, y + size * 0.12, size * 0.7, size * 0.08, size * 0.04);
    gfx.fill({ color: 0xffffff, alpha: 0.5 });
}

function getSlotTarget(index) {
    const l = getLayout();
    const slotW = l.boardPixelSize / QUEUE_SLOTS;
    const cell = l.queueCellSize;
    // Призовая игра: в ленте одна фигура — показываем её по центру.
    const slot = getQueue().length === 1 ? 1 : index;
    return {
        x: l.boardX + slotW * slot + slotW / 2,
        y: l.queueY + cell * 2,
        scale: 1,
        cell,
        alpha: index === 0 ? 1 : 0.9,
    };
}

function getSpawnTarget() {
    const l = getLayout();
    const slotW = l.boardPixelSize / QUEUE_SLOTS;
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
        const g = new Graphics();
        const bx = offsetX + c * cellSize + 2;
        const by = offsetY + r * cellSize + 2;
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
    const visibleIds = new Set();
    for (let i = 0; i < QUEUE_SLOTS; i++) if (queue[i]) visibleIds.add(queue[i].id);

    for (const [id, c] of shapeContainers.entries()) {
        if (!visibleIds.has(id)) {
            destroyInvalidOutline(c);
            queueLayer.removeChild(c);
            c.destroy();
            shapeContainers.delete(id);
        }
    }

    for (let i = 0; i < QUEUE_SLOTS; i++) {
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

// Сдвиг содержимого поля по вертикали в рядах. Используется призовой игрой:
// заполненный массив «въезжает» сверху. В обычной игре всегда 0.
let boardContentOffsetRows = 0;
// По-рядный сдвиг (в рядах) — нужен, когда массив опускается после убранной
// линии: двигаться должны только ряды выше убранной линии.
let boardRowOffsets = null;

export function setBoardContentOffset(rows) {
    boardContentOffsetRows = rows || 0;
}

export function setBoardRowOffsets(offsets) {
    boardRowOffsets = offsets && offsets.length ? offsets : null;
}

export function drawBoard() {
    boardLayer.removeChildren();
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
            const { x, y: baseY } = cellToPixel(c, r);
            const rowShift = boardRowOffsets ? (boardRowOffsets[r] || 0) : boardContentOffsetRows;
            const y = baseY + rowShift * l.cellSize;
            const block = new Graphics();
            const blockSize = l.cellSize - 4;

            // Призовая игра: гранёные самоцветы и сундучки вместо обычных блоков.
            if (isPrizeVisualActive()) {
                if (val === CHEST_VALUE) {
                    drawChestBlock(block, x + 2, y + 2, blockSize);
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
        }
    }
}

// ---------------- МИКРОАНИМАЦИЯ УСТАНОВКИ ----------------
// Блоки только что поставленной фигуры на 150 мс «вспухают» на 5% и возвращаются.
// Тайминг и амплитуда — как в казуальных референсах: быстрая атака (~50 мс),
// мягкий возврат (~100 мс). Глазом почти не читается, но оживляет ход.
const POPS = [];
const POP_DURATION = 150;    // мс
const POP_PEAK_AT = 0.35;    // доля времени до максимального размера
const POP_SCALE = 0.05;      // +5% к размеру блока
const BLOCK_INSET = 2;       // тот же отступ, что в drawBlock

// Куда «расти» блоку: только в сторону внешних граней фигуры, чтобы соседние
// блоки не наезжали друг на друга. Возвращает точку-опору (локальные координаты)
// и разрешённые оси роста.
function popTransform(hasLeft, hasRight, hasTop, hasBottom, size) {
    const growX = !(hasLeft && hasRight);
    const growY = !(hasTop && hasBottom);
    return {
        growX,
        growY,
        pivotX: hasLeft ? BLOCK_INSET : (hasRight ? BLOCK_INSET + size : BLOCK_INSET + size / 2),
        pivotY: hasTop ? BLOCK_INSET : (hasBottom ? BLOCK_INSET + size : BLOCK_INSET + size / 2),
    };
}

export function popPlacedShape(shape, col, row) {
    if (!shape || shape.isHammer) return;

    const l = getLayout();
    const theme = getCurrentTheme();
    const grid = getGrid();
    const size = l.cellSize - BLOCK_INSET * 2;

    const own = new Set();
    for (const [dc, dr] of shape.cells) own.add(`${col + dc},${row + dr}`);

    const now = animNow();

    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) continue;

        const val = grid[r][c];
        if (val === 0) continue;   // блок уже убран (сгорел в линии)

        const t = popTransform(
            own.has(`${c - 1},${r}`),
            own.has(`${c + 1},${r}`),
            own.has(`${c},${r - 1}`),
            own.has(`${c},${r + 1}`),
            size
        );
        if (!t.growX && !t.growY) continue;   // блок зажат со всех сторон

        const g = new Graphics();
        if (isPrizeVisualActive()) drawGemBlock(g, BLOCK_INSET, BLOCK_INSET, size, getCellColor(val));
        else drawBlock(g, BLOCK_INSET, BLOCK_INSET, size, getCellColor(val), theme);
        g.pivot.set(t.pivotX, t.pivotY);

        const { x, y } = cellToPixel(c, r);
        g.x = x + t.pivotX;
        g.y = y + t.pivotY;

        effectsLayer.addChild(g);
        POPS.push({ gfx: g, startTime: now, growX: t.growX, growY: t.growY });
    }
}

function animatePops() {
    if (POPS.length === 0) return;
    const now = animNow();

    for (let i = POPS.length - 1; i >= 0; i--) {
        const p = POPS[i];
        const t = (now - p.startTime) / POP_DURATION;

        if (t >= 1) {
            effectsLayer.removeChild(p.gfx);
            p.gfx.destroy();
            POPS.splice(i, 1);
            continue;
        }

        let s;
        if (t < POP_PEAK_AT) {
            const u = t / POP_PEAK_AT;
            s = 1 + POP_SCALE * (1 - (1 - u) * (1 - u));   // быстрый рост с замедлением
        } else {
            const u = (t - POP_PEAK_AT) / (1 - POP_PEAK_AT);
            s = 1 + POP_SCALE * (1 - u) * (1 - u);          // мягкий возврат
        }

        p.gfx.scale.set(p.growX ? s : 1, p.growY ? s : 1);
    }
}

export function drawHighlight(shape, col, row, mode, lines) {
    highlightLayer.removeChildren();
    if (!shape) return;
    const l = getLayout();
    const theme = getCurrentTheme();

    if (shape.isHammer) {
        for (let r = -1; r <= 1; r++) {
            for (let c = -1; c <= 1; c++) {
                const cc = col + c;
                const rr = row + r;
                if (cc < 0 || cc >= BOARD_SIZE || rr < 0 || rr >= BOARD_SIZE) continue;
                const { x, y } = cellToPixel(cc, rr);
                const g = new Graphics();
                g.roundRect(x + 2, y + 2, l.cellSize - 4, l.cellSize - 4, 6);
                g.fill({ color: 0xffaa00, alpha: 0.5 });
                highlightLayer.addChild(g);
            }
        }
        return;
    }

    let hl;
    if (mode === 'line') hl = theme.highlight.line;
    else if (mode === 'valid') hl = theme.highlight.valid;
    else hl = theme.highlight.invalid;

    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) continue;
        const { x, y } = cellToPixel(c, r);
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
}

export function clearHighlight() {
    highlightLayer.removeChildren();
}