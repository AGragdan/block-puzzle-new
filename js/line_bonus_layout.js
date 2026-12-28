// Раскладка надписи «+50» за убранную линию (без Pixi — можно тестировать).
// Надпись рождается «прямо над линией»: строка — по центру поля над её верхней
// кромкой, столбец — над верхом столбца. Держится внутри поля (не залезает на
// панель и в ленту) и не появляется в той же точке, где рождается сумма очков
// за установку (центр поставленной фигуры).

export const LINE_BONUS_GAP = 0.6;         // на сколько клеток выше линии рождается «+50»
export const LINE_BONUS_MIN_SEP = 1.5;     // минимум клеток от точки рождения суммы

// line — { type: 'row' | 'col', index } (строка/столбец поля),
// layout — геометрия из js/layout.js (boardX, boardY, boardPixelSize, cellSize),
// halfW/halfH — половина ширины/высоты надписи в пикселях,
// sumCenter — { x, y } точки рождения суммы за установку (или null).
// Возвращает { x, y } — центр надписи.
export function getLineBonusSpot({ line, layout, halfW, halfH, sumCenter = null }) {
    const inset = layout.cellSize * 0.05;

    // «Прямо над линией»: строка — по центру поля над её верхней кромкой,
    // столбец — над верхом столбца.
    let x, y;
    if (line.type === 'col') {
        x = layout.boardX + (line.index + 0.5) * layout.cellSize;
        y = layout.boardY - layout.cellSize * LINE_BONUS_GAP;
    } else {
        x = layout.boardX + layout.boardPixelSize / 2;
        y = layout.boardY + line.index * layout.cellSize - layout.cellSize * LINE_BONUS_GAP;
    }

    // Держим «+50» внутри поля (не залезаем на панель и в ленту).
    const minX = layout.boardX + halfW + inset;
    const maxX = layout.boardX + layout.boardPixelSize - halfW - inset;
    const minY = layout.boardY + halfH + inset;
    const maxY = layout.boardY + layout.boardPixelSize - halfH - inset;
    x = minX <= maxX
        ? Math.min(Math.max(x, minX), maxX)
        : layout.boardX + layout.boardPixelSize / 2;
    y = minY <= maxY
        ? Math.min(Math.max(y, minY), maxY)
        : layout.boardY + layout.boardPixelSize / 2;

    // Не в ту же точку, где рождается сумма за установку: если близко —
    // поднимаем выше, а если сверху места нет — сдвигаем в сторону.
    if (sumCenter) {
        const minSep = layout.cellSize * LINE_BONUS_MIN_SEP;
        let dx = x - sumCenter.x;
        let dy = y - sumCenter.y;
        if (Math.hypot(dx, dy) < minSep) {
            y = Math.min(Math.max(sumCenter.y - minSep, minY), maxY);
            dy = y - sumCenter.y;
            if (Math.hypot(dx, dy) < minSep && minX <= maxX) {
                const need = Math.sqrt(Math.max(0, minSep * minSep - dy * dy));
                let sideX = sumCenter.x + need;
                if (sideX > maxX) sideX = sumCenter.x - need;
                x = Math.min(Math.max(sideX, minX), maxX);
            }
        }
    }

    return { x, y };
}
