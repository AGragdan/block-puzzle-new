import { Graphics } from '../libs/pixi.min.mjs';
import { app, queueLayer, drawHighlight, clearHighlight, getShapeColor, getCellColor, drawQueue, flashQueueInvalid, shrinkGrowPlacedShape, setPushTarget, clearPush, drawHammer } from './render.js';
import { getLayout, pixelToCell, cellToPixel, BOARD_SIZE, QUEUE_SLOTS } from './layout.js';
import { getAt, removeAt, getQueue, replaceWithHammer } from './pieces.js';
import { getCell, setCell, findFullLines, clearLines, awardPoints, calcPlacementScore, wouldClearLines, getHasHammer, setHasHammer, isGameStuck, clearArea3x3, getComboLines, isShapeLocked } from './core.js';
import { blockDie, floatText, addTextToQueue, flashCells, screenShake, screenFlash, burstParticles, shockwave, getTagIconTier } from './effects.js';
import { fxRays, fxConfetti, fxVignette } from './fx.js';
import { getCurrentTheme } from './theme.js';
import { EFFECTS } from './settings_effects/index.js';
import { isGameOverVisible, animateHammerToPanel, showNewRecord, isRecordVisible, isStartBonusVisible, showScoreGain, isSuperPrizeVisible, showPrizeIntro, isPrizeIntroVisible } from './ui.js';
import { playPlace, playLine, playCombo, playHammer } from './sound.js';
import { animNow } from './anim_clock.js';
import { isPrizeVisualActive } from './prize_visual.js';
import { isFloraVisualActive } from './prize_flora_visual.js';
import { isVolcanoVisualActive } from './prize_volcano_visual.js';
import { prizeBlockDie } from './prize_fx.js';
import { floraBlockDie } from './prize_flora_fx.js';
import { volcanoBlockDie } from './prize_volcano_fx.js';
import { CHEST_VALUE, PRIZE_MOVE_POINTS } from './prize_field.js';
import {
    isPrizeModeActive, isPrizeBusy, isPrizeTrigger, startPrizeGame,
    onPrizePlacement, onPrizeHammer,
} from './prize_mode.js';
import {
    isFloraModeActive, isFloraBusy, startFloraGame, onFloraPlacement, onFloraHammer,
} from './prize_flora_mode.js';
import { getNextPrizeKind } from './prize_state.js';

let ghost = null;
let dragging = false;
let returning = false;
let dragIndex = -1;
let dragShape = null;
let dragGen = 0;   // «поколение» перетаскивания — защита отложенного abort от нового драга

let ghostScale = 1;
let ghostTargetScale = 1;

let rising = false;
let riseStartX = 0;
let riseStartY = 0;
let riseStartScale = 0;
let riseTargetX = 0;
let riseTargetY = 0;
let riseStartTime = 0;

let pointerX = 0;
let pointerY = 0;

// --- Порог движения (вариант A) ---
let downX = 0;
let downY = 0;
let moved = false;
const DRAG_THRESHOLD = 10; // пикселей

const LIFT = 60;
const RETURN_DURATION = 200;
const RISE_DURATION = 120;

// Еле заметная медленная пульсация фигуры, которую держат над полем
const PULSE_AMPLITUDE = 0.015;   // ±1.5% размера
const PULSE_PERIOD = 1200;       // мс на полный цикл
let pulseStart = 0;              // 0 — пульсация ещё не начата

function canPlace(shape, col, row) {
    if (shape.isHammer) return true;
    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) return false;
        if (getCell(c, r) !== 0) return false;
    }
    return true;
}

// Уничтожение блока: в призовой игре — «подскок под 45° и падение с вращением»,
// в обычной — прежний эффект.
function killBlock(col, row, val) {
    const color = getCellColor(val);
    if (isVolcanoVisualActive()) volcanoBlockDie(col, row, color, val === CHEST_VALUE);
    else if (isFloraVisualActive()) floraBlockDie(col, row, color, val === CHEST_VALUE);
    else if (isPrizeVisualActive()) prizeBlockDie(col, row, color, val === CHEST_VALUE);
    else blockDie(col, row, color);
}

function createGhost(shape, cellSize, color) {
    const g = new Graphics();
    if (shape.isHammer) {
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                g.roundRect(c * cellSize + 2, r * cellSize + 2, cellSize - 4, cellSize - 4, 6);
                g.fill(0x555555);
            }
        }
        const size = cellSize * 3;
        drawHammer(g, 0, 0, size);
    } else {
        for (const [c, r] of shape.cells) {
            g.roundRect(c * cellSize + 2, r * cellSize + 2, cellSize - 4, cellSize - 4, 6);
            g.fill(color);
        }
    }
    g.alpha = 0.9;
    return g;
}

function getShapePixelSize(shape, cellSize) {
    if (shape.isHammer) return { w: 3 * cellSize, h: 3 * cellSize };
    let maxC = 0, maxR = 0;
    for (const [c, r] of shape.cells) {
        if (c > maxC) maxC = c;
        if (r > maxR) maxR = r;
    }
    return { w: (maxC + 1) * cellSize, h: (maxR + 1) * cellSize };
}

function getQueueSlotTransform(index, shape) {
    const l = getLayout();
    const slotW = l.boardPixelSize / QUEUE_SLOTS;
    const cell = l.queueCellSize;
    const slot = getQueue().length === 1 ? 1 : index;
    const centerX = l.boardX + slotW * slot + slotW / 2;
    const centerY = l.queueY + cell * 2;
    const scale = cell / l.cellSize;
    return { x: centerX, y: centerY, scale };
}

function getSlotIndex(x, y) {
    const l = getLayout();
    if (y < l.queueY - l.cellSize * 0.5) return -1;
    if (y > l.queueY + l.cellSize * 4) return -1;
    const slotW = l.boardPixelSize / QUEUE_SLOTS;
    const relX = x - l.boardX;
    if (relX < 0 || relX > l.boardPixelSize) return -1;
    const index = Math.floor(relX / slotW);
    if (index < 0 || index >= QUEUE_SLOTS) return -1;

    // В призовой игре в ленте одна фигура, нарисованная по центру,
    // поэтому клик по любому слоту берёт её (в данных она лежит в слоте 0).
    if (getQueue().length === 1) return 0;

    return index;
}

function getGhostPos(px, py) {
    const l = getLayout();
    const { w, h } = getShapePixelSize(dragShape, l.cellSize);
    return { x: px - w / 2, y: py - h - LIFT };
}

function getGhostCell() {
    if (!ghost) return { col: 0, row: 0 };
    const l = getLayout();
    const { w } = getShapePixelSize(dragShape, l.cellSize);

    if (dragShape.isHammer) {
        const cellX = Math.floor((ghost.x + w / 2 - l.boardX) / l.cellSize);
        const cellY = Math.floor((ghost.y + w / 2 - l.boardY) / l.cellSize);
        return { col: cellX - 1, row: cellY - 1 };
    }

    let baseCol = Math.floor((ghost.x - l.boardX) / l.cellSize);
    let baseRow = Math.floor((ghost.y - l.boardY) / l.cellSize);

    if (canPlace(dragShape, baseCol, baseRow)) {
        return { col: baseCol, row: baseRow };
    }

    let bestCol = baseCol;
    let bestRow = baseRow;
    let minDist = Infinity;

    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            const testCol = baseCol + dc;
            const testRow = baseRow + dr;
            if (canPlace(dragShape, testCol, testRow)) {
                const targetX = l.boardX + testCol * l.cellSize + w / 2;
                const targetY = l.boardY + testRow * l.cellSize + w / 2;
                const dx = (ghost.x + w / 2) - targetX;
                const dy = (ghost.y + w / 2) - targetY;
                const dist = dx * dx + dy * dy;
                if (dist < minDist) {
                    minDist = dist;
                    bestCol = testCol;
                    bestRow = testRow;
                }
            }
        }
    }

    return { col: bestCol, row: bestRow };
}

function updateHighlight() {
    if (!dragShape || !ghost || rising) {
        clearHighlight();
        return;
    }
    const { col, row } = getGhostCell();

    if (dragShape.isHammer) {
        drawHighlight(dragShape, col + 1, row + 1, 'valid');
        return;
    }

    const overBoard = col > -BOARD_SIZE && col < BOARD_SIZE * 2
        && row > -BOARD_SIZE && row < BOARD_SIZE * 2;
    if (!overBoard) {
        clearHighlight();
        return;
    }
    const valid = canPlace(dragShape, col, row);
    if (!valid) {
        drawHighlight(dragShape, col, row, 'invalid');
        return;
    }
    const { rows, cols } = wouldClearLines(dragShape, col, row);
    const willClear = rows.length > 0 || cols.length > 0;
    if (willClear) drawHighlight(dragShape, col, row, 'line', { rows, cols });
    else drawHighlight(dragShape, col, row, 'valid');
}

// --- «Толкание» занятых блоков под перетаскиваемой фигурой (только визуал) ---
let prevPushX = 0;
let prevPushY = 0;

function updatePushFromDrag(px, py) {
    if (!dragShape || dragShape.isHammer || !ghost
        || isPrizeVisualActive() || isFloraVisualActive() || isVolcanoVisualActive()) {
        clearPush();
        return;
    }
    const dx = px - prevPushX;
    const dy = py - prevPushY;
    prevPushX = px;
    prevPushY = py;
    if (dx === 0 && dy === 0) return;   // нового движения нет — тикер держит/ослабляет

    const l = getLayout();
    const cell = l.cellSize;
    const keys = [];
    for (const [dc, dr] of dragShape.cells) {
        const cx = ghost.x + dc * cell + cell / 2;
        const cy = ghost.y + dr * cell + cell / 2;
        const col = Math.floor((cx - l.boardX) / cell);
        const row = Math.floor((cy - l.boardY) / cell);
        if (col < 0 || col >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) continue;
        if (getCell(col, row) !== 0) keys.push(`${col},${row}`);
    }
    setPushTarget(keys, dx, dy);
}

function animateReturn(onDone) {
    if (!ghost) return;
    returning = true;
    const l = getLayout();
    const startX = ghost.x;
    const startY = ghost.y;
    // Стартуем с текущего видимого масштаба (он может быть «пульсирующим»)
    const startScale = ghost.scale.x || ghostScale;
    const target = getQueueSlotTransform(dragIndex, dragShape);
    const startTime = animNow();
    const { w, h } = getShapePixelSize(dragShape, l.cellSize);
    const endX = target.x - (w * target.scale) / 2;
    const endY = target.y - (h * target.scale) / 2;
    const endScale = target.scale;

    const tick = () => {
        if (!returning) return;
        const t = Math.min((animNow() - startTime) / RETURN_DURATION, 1);
        const e = 1 - Math.pow(1 - t, 3);
        const s = startScale + (endScale - startScale) * e;
        ghostScale = s;
        ghost.scale.x = s;
        ghost.scale.y = s;
        ghost.x = startX + (endX - startX) * e;
        ghost.y = startY + (endY - startY) * e;
        if (t < 1) requestAnimationFrame(tick);
        else { returning = false; onDone(); }
    };
    requestAnimationFrame(tick);
}

// Страховка: если перетаскивание «потеряло» pointerup/pointercancel (палец ушёл
// за пределы канваса или жест отменён системой) — корректно возвращаем фигуру в слот.
function abortDragToSlot() {
    if (!dragging) return;
    dragging = false;
    rising = false;
    clearPush();
    clearHighlight();
    if (!ghost) { dragIndex = -1; dragShape = null; return; }
    animateReturn(() => {
        if (ghost) {
            if (ghost.parent) ghost.parent.removeChild(ghost);
            if (!ghost.destroyed) ghost.destroy();
        }
        ghost = null;
        dragIndex = -1;
        dragShape = null;
    });
}

function startRise() {
    if (!ghost || !dragShape) return;
    rising = true;
    riseStartTime = animNow();
    riseStartX = ghost.x;
    riseStartY = ghost.y;
    riseStartScale = ghostScale;
    const pos = getGhostPos(pointerX, pointerY);
    riseTargetX = pos.x;
    riseTargetY = pos.y;
}

function animateRise() {
    if (!rising || !ghost) return;
    const t = Math.min((animNow() - riseStartTime) / RISE_DURATION, 1);
    const e = 1 - Math.pow(1 - t, 3);
    ghost.x = riseStartX + (riseTargetX - riseStartX) * e;
    ghost.y = riseStartY + (riseTargetY - riseStartY) * e;
    const s = riseStartScale + (1 - riseStartScale) * e;
    ghostScale = s;
    ghost.scale.x = s;
    ghost.scale.y = s;
    if (t >= 1) {
        rising = false;
        pulseStart = animNow();   // выезд закончен — включаем пульсацию
        updateHighlight();
    }
}

function animateGhost() {
    if (!ghost) return;
    if (returning) return;            // возврат в лоток анимируется отдельно
    if (rising) { animateRise(); return; }
    ghostScale += (ghostTargetScale - ghostScale) * 0.25;

    // Медленное «дыхание»: стартуем с фазы 0, поэтому рост идёт плавно от 1.0
    let pulse = 1;
    if (pulseStart) {
        const phase = ((animNow() - pulseStart) / PULSE_PERIOD) * Math.PI * 2;
        pulse = 1 + PULSE_AMPLITUDE * Math.sin(phase);
    }

    ghost.scale.x = ghostScale * pulse;
    ghost.scale.y = ghostScale * pulse;
}

export function initDrag(onPlaced) {
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    app.ticker.add(animateGhost);

    app.stage.on('pointerdown', (e) => {
        if (isGameOverVisible() || isRecordVisible() || isStartBonusVisible() || isSuperPrizeVisible() || isPrizeIntroVisible()) return;
        if (isPrizeBusy() || isFloraBusy()) return;   // массив ещё движется — ход недоступен
        if (dragging || returning) return;

        const queue = getQueue();
        if (getHasHammer() && isGameStuck(queue) && !queue[0].isHammer) {
            replaceWithHammer(0);
            drawQueue();
        }

        const index = getSlotIndex(e.global.x, e.global.y);
        if (index < 0) return;
        const shape = getAt(index);
        if (!shape) return;

        // Фигура, которой некуда встать: не даём начать перетаскивание,
        // вместо этого обводим её красным контуром.
        if (isShapeLocked(shape)) {
            flashQueueInvalid(index);
            return;
        }

        dragging = true;
        dragGen++;
        dragIndex = index;
        dragShape = shape;
        pointerX = e.global.x;
        pointerY = e.global.y;

        downX = e.global.x;
        downY = e.global.y;
        moved = false;
        pulseStart = 0;   // пульсация включится после выезда
        prevPushX = e.global.x;
        prevPushY = e.global.y;
        clearPush();

        const l = getLayout();
        const color = shape.isHammer ? 0xffaa00 : getShapeColor(shape);
        ghost = createGhost(shape, l.cellSize, color);
        ghost.alpha = 0.9;
        ghost.x = e.global.x;
        ghost.y = e.global.y;
        ghostScale = 0.3;
        ghostTargetScale = 1;
        ghost.scale.x = ghostScale;
        ghost.scale.y = ghostScale;
        queueLayer.addChild(ghost);
        startRise();
    });

    app.stage.on('pointermove', (e) => {
        if (!dragging) return;
        pointerX = e.global.x;
        pointerY = e.global.y;

        if (!moved) {
            const dx = pointerX - downX;
            const dy = pointerY - downY;
            if (dx * dx + dy * dy > DRAG_THRESHOLD * DRAG_THRESHOLD) {
                moved = true;
            }
        }

        if (rising) {
            const pos = getGhostPos(pointerX, pointerY);
            riseTargetX = pos.x;
            riseTargetY = pos.y;
            return;
        }
        const pos = getGhostPos(pointerX, pointerY);
        ghost.x = pos.x;
        ghost.y = pos.y;
        updateHighlight();
        if (moved) updatePushFromDrag(e.global.x, e.global.y);
        else clearPush();
    });

    app.stage.on('pointerup', (e) => {
        if (!dragging) return;
        clearPush();

        if (!moved) {
            dragging = false;
            rising = false;
            clearHighlight();
            animateReturn(() => {
                queueLayer.removeChild(ghost);
                ghost.destroy();
                ghost = null;
                dragIndex = -1;
                dragShape = null;
            });
            return;
        }

        if (rising) {
            rising = false;
            const pos = getGhostPos(pointerX, pointerY);
            ghost.x = pos.x;
            ghost.y = pos.y;
            ghostScale = 1;
            ghost.scale.x = 1;
            ghost.scale.y = 1;
        }
        dragging = false;
        const { col, row } = getGhostCell();
        clearHighlight();

        if (dragShape.isHammer) {
            const centerCol = col + 1;
            const centerRow = row + 1;
            const removed = clearArea3x3(centerCol, centerRow);
            playHammer();

            const l = getLayout();
            const chestCells = removed.filter(cell => cell.val === CHEST_VALUE);
            for (const cell of removed) {
                killBlock(cell.col, cell.row, cell.val);
            }
            screenShake(12, 400);
            screenFlash(0xffffff, 0.5, 400);
            burstParticles(l.boardX + l.boardPixelSize / 2, l.boardY + l.boardPixelSize / 2, 0xffaa00, 40, 20);

            setHasHammer(false);
            // Молоток освободил область — возвращаемся к обычной выдаче.
            // Линию он не убирает, поэтому правило «новая фигура гарантированно
            // встаёт» (js/pieces.js, removeAt(…, clearedLines)) не включаем.
            removeAt(dragIndex, false, { incrementPrices: !(isPrizeModeActive() || isFloraModeActive()) });

            // Призовая/цветочная игра: звёзды от молотка и «оседание» массива
            if (isPrizeModeActive()) onPrizeHammer(chestCells);
            else if (isFloraModeActive()) onFloraHammer(chestCells);

            queueLayer.removeChild(ghost);
            ghost.destroy();
            ghost = null;
            dragIndex = -1;
            dragShape = null;
            onPlaced();
            return;
        }

        if (canPlace(dragShape, col, row)) {
            playPlace();
            const cellValue = dragShape.colorIndex + 1;
            const placedCells = [];
            for (const [dc, dr] of dragShape.cells) {
                const c = col + dc;
                const r = row + dr;
                setCell(c, r, cellValue);
                placedCells.push([c, r]);
            }

            const { rows, cols } = findFullLines();
            const lineCount = rows.length + cols.length;

            let willGetSpecial = false;
            if (lineCount > 0) {
                const tempComboLines = getComboLines() + lineCount;
                if (tempComboLines >= 5) {
                    willGetSpecial = true;
                }
            }

            if ((rows.length > 0 && cols.length > 0) || willGetSpecial) {
                const hadHammer = getHasHammer();
                setHasHammer(true);
                if (!hadHammer) {
                    playHammer();
                    animateHammerToPanel();
                }
            }

            const colorsBefore = [];
            for (const r of rows) {
                for (let c = 0; c < BOARD_SIZE; c++) {
                    const v = getCell(c, r);
                    if (v !== 0) colorsBefore.push({ col: c, row: r, val: v });
                }
            }
            for (const c of cols) {
                for (let r = 0; r < BOARD_SIZE; r++) {
                    const v = getCell(c, r);
                    if (v !== 0) colorsBefore.push({ col: c, row: r, val: v });
                }
            }

            const anyPrize = isPrizeModeActive() || isFloraModeActive();
            const chestCells = colorsBefore.filter(cell => cell.val === CHEST_VALUE);

            // Базовая сумма за установку считается ПО МОМЕНТУ установки — до уборки
            // линий — и не зависит от того, что линии потом убираются.
            const placementInfo = calcPlacementScore(placedCells);

            let removedCount = 0;
            if (lineCount > 0) {
                const removed = clearLines(rows, cols);
                removedCount = removed.length;
            }

            // Анимация установки: блоки сжимаются, затем возвращаются к обычному
            // размеру (полсекунды). Прежняя деформация-«вспухание» отменена.
            shrinkGrowPlacedShape(dragShape, col, row);

            // Ценник фигуры умножает очки за установку в обычной игре.
            // В призовой игре ценников нет: каждый ход даёт фиксированные 200 очков.
            const tagMultiplier = dragShape.priceTag || 1;

            const result = awardPoints(placedCells, lineCount, removedCount, tagMultiplier, {
                noCombo: anyPrize,
                fixedPoints: anyPrize ? PRIZE_MOVE_POINTS : undefined,
                placement: placementInfo,
            });

            if (lineCount > 0) {
                playLine();
                if (result.comboActive) {
                    playCombo(result.comboLines);
                }
            }

            flashCells(result.scoredCells, getCurrentTheme().flashCells.color);

            for (const cell of colorsBefore) {
                killBlock(cell.col, cell.row, cell.val);
            }

            const l = getLayout();
            let minC = Infinity, maxC = -Infinity, minR = Infinity;
            for (const [dc, dr] of dragShape.cells) {
                const c = col + dc;
                const r = row + dr;
                if (c < minC) minC = c;
                if (c > maxC) maxC = c;
                if (r < minR) minR = r;
            }
            const floatX = l.boardX + ((minC + maxC + 1) / 2) * l.cellSize;
            const floatY = l.boardY + minR * l.cellSize - l.cellSize * 0.4;

            // Значок «палец вверх» — только для ценника от 10 и выше.
            // Цвет значка (заливка + контур) зависит от тира ценника.
            const tagIcon = result.tagMultiplier >= 10
                ? { char: '👍', tag: result.tagMultiplier }
                : null;

            // Та же сумма маленькой меткой у счёта: игрок видит, что всплывшее
            // число на поле прибавляется именно к счёту (появляется и «утекает»).
            if (tagIcon) {
                showScoreGain(result.base, getTagIconTier(result.tagMultiplier));
            }

            // В призовой/цветочной игре ценников у фигур нет — по-клеточные «+N» не рисуем.
            if (!anyPrize) {
                for (const cell of result.scoredCells) {
                    const { x, y } = cellToPixel(cell.col, cell.row);
                    const cx = x + l.cellSize / 2;
                    const cy = y + l.cellSize / 2;
                    const delay = Math.random() * 250;
                    setTimeout(() => {
                        floatText(cx, cy, `+${result.tagMultiplier}`, 0xffffff, 0.4, 0.2, tagIcon);
                    }, delay);
                }
            }

            // Сумма за установку = только база (без бонуса цепочки — он показан
            // отдельной надписью СУПЕР/МЕГА+…). Если ценник с пальцем — рисуем его.
            floatText(floatX, floatY, `+${result.base}`, getCurrentTheme().floatColor, 0.85, 1, tagIcon);

            let textDelay = 400;
            if (result.comboActive) {
                // Базовую надпись ЛИНИЯ/КОМБО показываем только в начале цепочки,
                // до спецпризов (comboLines < 3); множитель не пишем.
                if (result.comboLines < 3) {
                    const isMultiLine = lineCount > 1;
                    const word = isMultiLine ? 'КОМБО' : result.comboText;

                    addTextToQueue(
                        `${word}!`,
                        getCurrentTheme().floatColor,
                        'line',
                        textDelay
                    );
                    textDelay += 400;
                }

                if (result.specialActive) {
                    let specialColor = 0x00BFFF;
                    switch (result.specialText) {
                        case 'СУПЕР':    specialColor = 0x00BFFF; break;
                        case 'МЕГА':     specialColor = 0x00FA9A; break;
                        case 'УЛЬТРА':   specialColor = 0xFF8C00; break;
                        case 'ХИТ':      specialColor = 0xFFD700; break;
                        case 'ПЕРФЕКТО': specialColor = 0xFF4500; break;
                        case 'УЛЬТИМА':  specialColor = 0xFF1493; break;
                        case 'РЕКОРД':   specialColor = 0xFFFFFF; break;
                        case 'ЭПИК':     specialColor = 0xFF00FF; break;
                        case 'ЛЕГЕНД':   specialColor = 0xFFD700; break;
                        case 'ТОП':      specialColor = 0x00FFFF; break;
                    }

                    // Очки серии прибавляем к самой надписи: «СУПЕР+100».
                    // При старте полёта на панель очки убираются (летит «СУПЕР»).
                    addTextToQueue(
                        `${result.specialText}+${result.specialPoints}`,
                        specialColor,
                        'special',
                        textDelay,
                        { specialWord: result.specialText }
                    );
                    textDelay += 400;
                }

                if (result.bonusPoints > 0) {
                    addTextToQueue(
                        `+${result.bonusPoints}`,
                        0xFFD54F,
                        'bonus',
                        textDelay,
                        { zone: Math.floor(Math.random() * 5) }
                    );
                }
            }

            if (result.specialActive) {
                const fx = EFFECTS[result.specialText];
                if (fx) {
                    const cx = l.boardX + l.boardPixelSize / 2;
                    const cy = l.boardY + l.boardPixelSize / 2;

                    if (fx.flash) screenFlash(fx.flash.color, fx.flash.alpha, fx.flash.duration);
                    if (fx.shake) screenShake(fx.shake.intensity, fx.shake.duration);

                    // Порядок важен для восприятия: лучи → кольца → искры → конфетти → виньетка
                    if (fx.rays) fxRays(cx, cy, fx.rays);
                    if (fx.shockwave) {
                        shockwave(cx, cy, fx.shockwave.color || 0xffffff, fx.shockwave.rings || 3);
                    }
                    if (fx.particles) {
                        burstParticles(
                            cx, cy,
                            fx.particles.color,
                            fx.particles.count,
                            fx.particles.speed,
                            fx.particles.colors
                        );
                    }
                    if (fx.confetti) fxConfetti(cx, cy, fx.confetti);
                    if (fx.vignette) fxVignette(fx.vignette);
                    if (fx.extra) fx.extra();
                }
            }

            // Призовой режим начинается, когда продолжать бонусную цепочку уже
            // нечем и игрок делает обычный ход (без убранных линий).
            const prizeTrigger = isPrizeTrigger(result.specialText, dragIndex, lineCount);

            // Передаём, убрали ли линии: от этого зависит режим выдачи.
            // В призовой игре лента доливается после опускания массива — тогда
            // гарантия «фигура встанет» считается по итоговому полю.
            removeAt(dragIndex, lineCount > 0, {
                deferRefill: anyPrize,
                incrementPrices: !anyPrize,
            });

            if (prizeTrigger) {
                // Призовой режим объявляется попапом; поле заполнится по кнопке ОК.
                // Игры идут по порядку: призовая → цветочная → вулканическая → …
                const kind = getNextPrizeKind();
                if (kind === 'flora') {
                    showPrizeIntro(() => startFloraGame(), {
                        title: 'ЦВЕТОЧНЫЙ ПРИЗ',
                        hint: 'Массив едет справа налево.\nУбирайте ВЕРТИКАЛЬНЫЕ линии —\nсправа приезжают новые столбцы.',
                    });
                } else if (kind === 'volcanic') {
                    showPrizeIntro(() => startPrizeGame('volcanic'), {
                        title: 'ВУЛКАНИЧЕСКИЙ ПРИЗ',
                        hint: 'Поле заполнено «раскалённым камнем».\nУбирайте ГОРИЗОНТАЛЬНЫЕ линии —\nмассив опускается, сверху приезжают новые.',
                    });
                } else {
                    showPrizeIntro(() => startPrizeGame());
                }
            } else if (isPrizeModeActive()) {
                // Призовая игра: сундучки, опускание массива на убранные линии
                onPrizePlacement({ lineCount, chestCells, clearedRows: rows });
            } else if (isFloraModeActive()) {
                // Цветочная игра: сдвиг справа налево по убранным вертикальным линиям
                onFloraPlacement({ lineCount, chestCells, clearedCols: cols });
            }

            queueLayer.removeChild(ghost);
            ghost.destroy();
            ghost = null;
            dragIndex = -1;
            dragShape = null;
            onPlaced(result);

            // Уведомление о новом рекорде — после того как ход применён целиком.
            // showNewRecord() ставит все анимации хода на паузу до нажатия «ОК».
            if (result.newRecord) {
                showNewRecord();
            }
        } else {
            animateReturn(() => {
                queueLayer.removeChild(ghost);
                ghost.destroy();
                ghost = null;
                dragIndex = -1;
                dragShape = null;
            });
        }
    });

    // Страховка от «потерянного» pointerup/pointercancel (палец ушёл за пределы
    // канваса / жест отменён системой). Ждём кадр, чтобы Pixi успел обработать
    // обычное отпускание (постановка/возврат); если перетаскивание всё ещё активно
    // И это то же перетаскивание — возвращаем фигуру в слот.
    const armLostUpAbort = (e, force) => {
        const gen = dragGen;
        let outside = !!force;
        if (!outside && e) {
            const r = app.canvas.getBoundingClientRect();
            outside = e.clientX < r.left || e.clientX > r.right
                || e.clientY < r.top || e.clientY > r.bottom;
        }
        if (!outside) return;   // внутри канваса отпускание обрабатывает Pixi
        setTimeout(() => {
            if (dragging && dragGen === gen) abortDragToSlot();
        }, 60);
    };
    window.addEventListener('pointerup', (e) => armLostUpAbort(e, false), { passive: true });
    window.addEventListener('pointercancel', (e) => armLostUpAbort(e, true), { passive: true });
}