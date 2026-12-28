import { BOARD_SIZE } from './layout.js';

let grid = [];

export function initBoard() {
    grid = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
        const row = [];
        for (let c = 0; c < BOARD_SIZE; c++) row.push(0);
        grid.push(row);
    }
}

export function getGrid() { return grid; }

export function getCell(col, row) {
    if (col < 0 || col >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) return -1;
    return grid[row][col];
}

export function setCell(col, row, value) {
    if (col < 0 || col >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) return false;
    grid[row][col] = value;
    return true;
}

export function isEmpty(col, row) { return getCell(col, row) === 0; }

const NEIGHBORS = [
    [-1, -1], [0, -1], [1, -1],
    [-1, 0], [1, 0],
    [-1, 1], [0, 1], [1, 1],
];

// Оценка установки: поставленные блоки + все занятые соседи (8 направлений).
// score = число учтённых клеток; очки за установку = score × ценник фигуры.
// Вызывается ДО уборки линий: базовая сумма не зависит от того, что линии убираются.
export function calcPlacementScore(cells) {
    const ownCells = new Set();
    for (const [c, r] of cells) ownCells.add(`${c},${r}`);

    const counted = new Set();

    // поставленные блоки
    for (const [c, r] of cells) counted.add(`${c},${r}`);

    // все занятые соседи поставленных блоков
    for (const [c, r] of cells) {
        for (const [dc, dr] of NEIGHBORS) {
            const nc = c + dc;
            const nr = r + dr;
            if (nc < 0 || nc >= BOARD_SIZE || nr < 0 || nr >= BOARD_SIZE) continue;
            const key = `${nc},${nr}`;
            if (ownCells.has(key)) continue;
            if (grid[nr][nc] !== 0) counted.add(key);
        }
    }

    const allCells = [];
    for (const key of counted) {
        const [c, r] = key.split(',').map(Number);
        allCells.push({ col: c, row: r });
    }

    return { score: counted.size, cells: allCells };
}

export function findFullLines() {
    const rows = [];
    const cols = [];

    for (let r = 0; r < BOARD_SIZE; r++) {
        let full = true;
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (grid[r][c] === 0) { full = false; break; }
        }
        if (full) rows.push(r);
    }

    for (let c = 0; c < BOARD_SIZE; c++) {
        let full = true;
        for (let r = 0; r < BOARD_SIZE; r++) {
            if (grid[r][c] === 0) { full = false; break; }
        }
        if (full) cols.push(c);
    }

    return { rows, cols };
}

export function wouldClearLines(shape, col, row) {
    const backup = [];
    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) continue;
        backup.push({ c, r, prev: grid[r][c] });
        grid[r][c] = 1;
    }
    const result = findFullLines();
    for (const b of backup) grid[b.r][b.c] = b.prev;
    return result;
}

export function shapeCanClearLine(shape) {
    if (!shape || shape.isHammer) return false;
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (!canPlaceShape(shape, c, r)) continue;
            const { rows, cols } = wouldClearLines(shape, c, r);
            if (rows.length + cols.length > 0) return true;
        }
    }
    return false;
}

export function clearLines(rows, cols) {
    const removed = new Set();
    for (const r of rows) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (grid[r][c] !== 0) {
                removed.add(`${c},${r}`);
                grid[r][c] = 0;
            }
        }
    }
    for (const c of cols) {
        for (let r = 0; r < BOARD_SIZE; r++) {
            if (grid[r][c] !== 0) {
                removed.add(`${c},${r}`);
                grid[r][c] = 0;
            }
        }
    }
    return Array.from(removed).map(key => {
        const [c, r] = key.split(',').map(Number);
        return { col: c, row: r };
    });
}

export function canPlaceShape(shape, col, row) {
    if (shape.isHammer) return true;
    for (const [dc, dr] of shape.cells) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) return false;
        if (grid[r][c] !== 0) return false;
    }
    return true;
}

export function canPlaceAnywhere(shape) {
    if (shape.isHammer) return true;
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (canPlaceShape(shape, c, r)) return true;
        }
    }
    return false;
}

// Фигура заблокирована: на текущем поле ей некуда встать.
// Молоток не блокируется никогда. Единая точка истины для «серой» фигуры
// в ленте (render.js) и для запрета перетаскивания (drag.js).
export function isShapeLocked(shape) {
    if (!shape) return true;
    return !shape.isHammer && !canPlaceAnywhere(shape);
}

// ---------------- СЧЁТ ----------------

let totalScore = 0;
let bestScore = 0;
let comboLines = 0;
let sessionStartBest = 0;
let recordNotified = false;

export function getTotalScore() { return totalScore; }
export function getBestScore() { return bestScore; }
export function getComboLines() { return comboLines; }

export function loadBestScore() {
    const saved = localStorage.getItem('blockPuzzleBest');
    if (saved) {
        bestScore = parseInt(saved, 10) || 0;
    }
    sessionStartBest = bestScore;
    recordNotified = false;
}

function saveBestScore() {
    localStorage.setItem('blockPuzzleBest', String(bestScore));
}

// Начислить «плоские» очки вне логики комбо (сундучки призовой игры,
// суперприз). Рекорд обновляется так же, как при обычном ходе.
export function addBonusPoints(amount) {
    const add = Math.max(0, Math.floor(amount) || 0);
    if (add <= 0) return totalScore;
    totalScore += add;
    if (totalScore > bestScore) {
        bestScore = totalScore;
        saveBestScore();
    }
    return totalScore;
}

// Сброс бонусной серии (призовая игра завершает её).
export function resetCombo() {
    comboLines = 0;
}

export const SPECIAL_REWARDS = [
    { name: 'СУПЕР',    points: 100 },
    { name: 'МЕГА',     points: 200 },
    { name: 'УЛЬТРА',   points: 300 },
    { name: 'ХИТ',      points: 400 },
    { name: 'ПЕРФЕКТО', points: 500 },
    { name: 'УЛЬТИМА',  points: 800 },
    { name: 'РЕКОРД',   points: 1000 },
    { name: 'ЭПИК',     points: 1500 },
    { name: 'ЛЕГЕНД',   points: 2000 },
    { name: 'ТОП',      points: 5000 },
];

// Очки за убранную линию (обычная игра): +50 за каждую линию.
export const LINE_CLEAR_POINTS = 50;

export function awardPoints(cellsToPlace, linesCleared, removedCount, tagMultiplier = 1, options = {}) {
    const noCombo = !!options.noCombo;      // призовая игра: бонусные цепочки не действуют
    // Фиксированные очки за ход (призовая игра): заменяют обычную формулу.
    const fixed = typeof options.fixedPoints === 'number' ? options.fixedPoints : null;
    // Базовая сумма за установку: можно передать заранее посчитанную (до уборки линий).
    const placement = options.placement || calcPlacementScore(cellsToPlace);
    // Стоимость фигуры (ценник) умножает число учтённых клеток (поставленные + соседи).
    const mult = noCombo ? 1 : tagMultiplier;
    const base = fixed !== null ? fixed : placement.score * mult;
    const scoredCells = placement.cells;

    let multiplier = 1;
    let comboActive = false;
    let comboText = '';
    let bonusPoints = 0;

    let specialActive = false;
    let specialText = '';
    let specialPoints = 0;

    if (noCombo) {
        comboLines = 0;
    } else if (linesCleared > 0) {
        comboLines += linesCleared;
        multiplier = 1 + comboLines;
        comboActive = true;

        comboText = comboLines === linesCleared ? 'ЛИНИЯ' : 'КОМБО';
        // Бонус «за факт комбо» (+10×(n−1)) отменён — остаются только бонусы СУПЕР+.

        if (comboLines >= 3) {
            const index = Math.min(comboLines - 3, SPECIAL_REWARDS.length - 1);
            const reward = SPECIAL_REWARDS[index];
            specialActive = true;
            specialText = reward.name;
            specialPoints = reward.points;
        }
    } else {
        comboLines = 0;
    }

    // Очки за убранные линии: +LINE_CLEAR_POINTS за каждую линию (обычная игра).
    // В призовой игре (noCombo) линии очков не дают — там платят за звёзды.
    const linePoints = noCombo ? 0 : linesCleared * LINE_CLEAR_POINTS;

    // Сразу начисляется база за установку + очки за линии. Очки спецприза
    // (СУПЕР+100, МЕГА+200 …) в gained НЕ входят: они начисляются отдельно —
    // в момент, когда число долетает до счёта (addSpecialPoints, вызов по
    // прилёте из js/drag.js). Множитель комбо и бонус «за факт комбо» отменены.
    const gained = base + linePoints;

    totalScore += gained;
    let newRecord = false;
    if (totalScore > bestScore) {
        bestScore = totalScore;
        saveBestScore();
    }
    if (!recordNotified && sessionStartBest > 0 && totalScore > sessionStartBest) {
        recordNotified = true;
        newRecord = true;
    }

    return {
        base,
        multiplier,
        gained,
        tagMultiplier: mult,
        bonusPoints,
        linePoints,
        specialActive,
        specialText,
        specialPoints,
        comboLines,
        comboActive,
        comboText,
        scoredCells,
        totalScore,
        bestScore,
        newRecord,
    };
}

// Начислить очки спецприза (СУПЕР+100, МЕГА+200 …). Вызывается, когда число
// отсоединилось от спец-надписи и долетело до счёта (js/drag.js → onArrive).
// Рекорд и оповещение «Новый рекорд» — по тем же правилам, что в awardPoints.
export function addSpecialPoints(amount) {
    const add = Math.max(0, Math.floor(amount) || 0);
    let newRecord = false;
    if (add > 0) {
        totalScore += add;
        if (totalScore > bestScore) {
            bestScore = totalScore;
            saveBestScore();
        }
        if (!recordNotified && sessionStartBest > 0 && totalScore > sessionStartBest) {
            recordNotified = true;
            newRecord = true;
        }
    }
    return {
        gained: add,
        totalScore,
        bestScore,
        newRecord,
    };
}

// ---------------- МОЛОТОК ----------------
let hasHammer = true;   // молоток доступен с самого начала игры

export function getHasHammer() { return hasHammer; }
export function setHasHammer(value) { hasHammer = value; }

export function isGameStuck(queue) {
    for (const shape of queue) {
        if (shape.isHammer) continue;
        if (canPlaceAnywhere(shape)) return false;
    }
    return true;
}

export function clearArea3x3(centerCol, centerRow) {
    const removed = [];
    for (let r = centerRow - 1; r <= centerRow + 1; r++) {
        for (let c = centerCol - 1; c <= centerCol + 1; c++) {
            if (c >= 0 && c < BOARD_SIZE && r >= 0 && r < BOARD_SIZE) {
                if (grid[r][c] !== 0) {
                    removed.push({ col: c, row: r, val: grid[r][c] });
                    grid[r][c] = 0;
                }
            }
        }
    }
    return removed;
}

// ---------------- КОНЕЦ ИГРЫ ----------------
export function isGameOver(queue) {
    if (hasHammer) return false;

    for (const shape of queue) {
        if (shape.isHammer) continue;
        if (canPlaceAnywhere(shape)) return false;
    }

    return true;
}

export function resetGame() {
    totalScore = 0;
    comboLines = 0;
    hasHammer = true;   // новая игра начинается с молотком
    initBoard();
    sessionStartBest = bestScore;
    recordNotified = false;
}

// ---------------- СПАСЕНИЕ ИГРЫ ----------------
export function findRescueCells(queue) {
    const shapes = queue.filter(s => !s.isHammer);
    if (shapes.length === 0) return [];

    const tempGrid = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
        tempGrid.push(new Array(BOARD_SIZE).fill(0));
    }

    const placements = [];

    for (const shape of shapes) {
        let placed = false;

        for (let attempt = 0; attempt < 100 && !placed; attempt++) {
            const maxC = BOARD_SIZE - Math.max(...shape.cells.map(c => c[0])) - 1;
            const maxR = BOARD_SIZE - Math.max(...shape.cells.map(c => c[1])) - 1;
            if (maxC < 0 || maxR < 0) continue;

            const col = Math.floor(Math.random() * (maxC + 1));
            const row = Math.floor(Math.random() * (maxR + 1));

            let canPlace = true;
            const cells = [];
            for (const [dc, dr] of shape.cells) {
                const c = col + dc;
                const r = row + dr;
                if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) {
                    canPlace = false;
                    break;
                }
                if (tempGrid[r][c] !== 0) {
                    canPlace = false;
                    break;
                }
                cells.push({ col: c, row: r });
            }

            if (canPlace) {
                for (const cell of cells) {
                    tempGrid[cell.row][cell.col] = 1;
                }
                placements.push({ shape, col, row, cells });
                placed = true;
            }
        }

        if (!placed) {
            return [];
        }
    }

    const cellsToClear = new Set();
    for (const p of placements) {
        for (const cell of p.cells) {
            cellsToClear.add(`${cell.col},${cell.row}`);
        }
    }

    const rescued = [];
    for (const key of cellsToClear) {
        const [c, r] = key.split(',').map(Number);
        if (grid[r][c] !== 0) {
            rescued.push({ col: c, row: r, val: grid[r][c] });
            grid[r][c] = 0;
        }
    }

    return rescued;
}

export function fillTest() {
    for (let c = 0; c < BOARD_SIZE; c++) setCell(c, 0, 1);
    setCell(3, 4, 2);
    setCell(4, 4, 2);
}