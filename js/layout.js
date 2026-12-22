export const BOARD_SIZE = 8;
export const QUEUE_SLOTS = 3;      // обычная лента: три фигуры в один ряд
export const QUEUE_COLS = 3;       // слотов в одном ряду ленты

const QUEUE_ROW_GAP = 4.4;         // расстояние между рядами ленты (в queueCellSize)

const layout = {
    screenW: 0,
    screenH: 0,
    cellSize: 0,
    boardX: 0,
    boardY: 0,
    boardPixelSize: 0,
    queueY: 0,
    queueCellSize: 0,
    queueSlots: QUEUE_SLOTS,       // сколько слотов сейчас в ленте (3 — обычная игра, 6 — призовая)
};

// Размер клетки в ленте: в призовой игре (6 фигур в два ряда, среди них широкая
// «H» 6×3 и вертикальная линия до 4 клеток) фигуры мельче, иначе они не влезают
// в свои слоты.
function applyQueueCellSize() {
    const small = layout.queueSlots > QUEUE_COLS;
    layout.queueCellSize = layout.cellSize * (small ? 0.38 : 0.6);
}

export function updateLayout(w, h) {
    layout.screenW = w;
    layout.screenH = h;

    const maxByW = w * 0.9;
    const maxByH = h * 0.5;   // было 0.55 — чуть меньше, чтобы освободить место сверху
    layout.boardPixelSize = Math.min(maxByW, maxByH);
    layout.cellSize = layout.boardPixelSize / BOARD_SIZE;

    layout.boardX = (w - layout.boardPixelSize) / 2;
    layout.boardY = h * 0.16//б   0.08 — сдвинули поле вниз

    layout.queueY = layout.boardY + layout.boardPixelSize + h * 0.05;
    applyQueueCellSize();

    return layout;
}

// ---------------- ЛЕНТА: СЛОТЫ ----------------
// Обычная игра — 3 слота в один ряд, призовая — 6 фигур в два ряда по 3.
// Геометрия вынесена сюда, чтобы render.js и drag.js считали её одинаково.

export function setQueueSlotCount(count) {
    const value = Math.floor(count) || QUEUE_SLOTS;
    layout.queueSlots = Math.max(1, value);
    applyQueueCellSize();
}

export function getQueueSlotCount() {
    return layout.queueSlots;
}

export function getQueueRowCount() {
    return Math.max(1, Math.ceil(layout.queueSlots / QUEUE_COLS));
}

// Центр слота index: { x, y, cell, slotW }.
export function getQueueSlotCenter(index) {
    const cell = layout.queueCellSize;
    const slotW = layout.boardPixelSize / QUEUE_COLS;
    const col = index % QUEUE_COLS;
    const row = Math.floor(index / QUEUE_COLS);
    return {
        x: layout.boardX + slotW * col + slotW / 2,
        y: layout.queueY + cell * 2 + row * cell * QUEUE_ROW_GAP,
        cell,
        slotW,
    };
}

// Слот под точкой (x, y) или -1, если точка вне ленты.
export function getQueueSlotAt(x, y) {
    const cell = layout.queueCellSize;
    if (cell <= 0) return -1;
    if (x < layout.boardX || x >= layout.boardX + layout.boardPixelSize) return -1;

    const relY = y - layout.queueY;
    if (relY < -cell * 1.5) return -1;

    const rowH = cell * QUEUE_ROW_GAP;
    const firstBoundary = cell * 2 + rowH / 2;
    const rows = getQueueRowCount();
    if (relY > firstBoundary + rows * rowH) return -1;

    let row = relY < firstBoundary ? 0 : 1 + Math.floor((relY - firstBoundary) / rowH);
    if (row < 0) row = 0;
    if (row >= rows) row = rows - 1;

    const slotW = layout.boardPixelSize / QUEUE_COLS;
    const col = Math.floor((x - layout.boardX) / slotW);
    if (col < 0 || col >= QUEUE_COLS) return -1;

    const index = row * QUEUE_COLS + col;
    if (index >= layout.queueSlots) return -1;
    return index;
}

export function getLayout() {
    return layout;
}

export function cellToPixel(col, row) {
    return {
        x: layout.boardX + col * layout.cellSize,
        y: layout.boardY + row * layout.cellSize,
    };
}

export function pixelToCell(x, y) {
    const col = Math.floor((x - layout.boardX) / layout.cellSize);
    const row = Math.floor((y - layout.boardY) / layout.cellSize);
    return { col, row };
}