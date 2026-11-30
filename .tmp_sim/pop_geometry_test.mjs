// Проверка геометрии микроанимации установки: на пике роста блоки не должны
// наезжать друг на друга. Вырезаем popTransform прямо из js/render.js.
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../js/render.js', import.meta.url), 'utf8');

function cut(startMarker, endRegex) {
    const start = src.indexOf(startMarker);
    if (start < 0) throw new Error('не найдено: ' + startMarker);
    const rest = src.slice(start);
    const m = rest.match(endRegex);
    if (!m) throw new Error('не найден конец для: ' + startMarker);
    return rest.slice(0, m.index + m[0].length);
}

const insetSrc = cut('const BLOCK_INSET', /^.*$/m);
const fnSrc = cut('function popTransform(', /^}\s*$/m);

const { popTransform, BLOCK_INSET } = new Function(
    insetSrc + '\n' + fnSrc + '\nreturn { popTransform, BLOCK_INSET };'
)();

console.log('BLOCK_INSET =', BLOCK_INSET);
console.log('popTransform — готово\n');

const CELL = 45;
const SIZE = CELL - BLOCK_INSET * 2;
const PEAK = 1.05;

function transformFor(cells, c, r) {
    const own = new Set(cells.map(([x, y]) => `${x},${y}`));
    return popTransform(
        own.has(`${c - 1},${r}`),
        own.has(`${c + 1},${r}`),
        own.has(`${c},${r - 1}`),
        own.has(`${c},${r + 1}`),
        SIZE
    );
}

function rectFor(t, c, r, s) {
    const sx = t.growX ? s : 1;
    const sy = t.growY ? s : 1;
    const x = c * CELL;
    const y = r * CELL;
    return {
        left: x + t.pivotX + (BLOCK_INSET - t.pivotX) * sx,
        right: x + t.pivotX + (BLOCK_INSET + SIZE - t.pivotX) * sx,
        top: y + t.pivotY + (BLOCK_INSET - t.pivotY) * sy,
        bottom: y + t.pivotY + (BLOCK_INSET + SIZE - t.pivotY) * sy,
    };
}

function overlaps(a, b) {
    return a.left < b.right - 1e-9 && b.left < a.right - 1e-9
        && a.top < b.bottom - 1e-9 && b.top < a.bottom - 1e-9;
}

function checkShape(name, cells) {
    const rects = cells.map(([c, r]) => rectFor(transformFor(cells, c, r), c, r, PEAK));
    let bad = 0;
    for (let i = 0; i < cells.length; i++) {
        for (let j = i + 1; j < cells.length; j++) {
            const [c1, r1] = cells[i];
            const [c2, r2] = cells[j];
            const adjacent = Math.abs(c1 - c2) + Math.abs(r1 - r2) === 1;
            if (adjacent && overlaps(rects[i], rects[j])) bad++;
        }
    }
    console.log(`${name}: блоков ${cells.length}, перекрытий на пике: ${bad}`);
    return bad === 0;
}

const results = [];
results.push(checkShape('1 клетка', [[0, 0]]));
results.push(checkShape('линия 2', [[0, 0], [1, 0]]));
results.push(checkShape('линия 3', [[0, 0], [1, 0], [2, 0]]));
results.push(checkShape('квадрат 2x2', [[0, 0], [1, 0], [0, 1], [1, 1]]));
results.push(checkShape('Г-уголок 3', [[0, 0], [0, 1], [1, 1]]));

// зажатый со всех сторон блок не должен расти вообще
const inner = transformFor([[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]], 1, 1);
console.log('\nБлок в центре 3x3: growX =', inner.growX, ', growY =', inner.growY, '(ожидаем false / false)');

// числовая часть: пик роста
const A = 0.05;
function scaleAt(t, peakAt = 0.35) {
    if (t < peakAt) {
        const u = t / peakAt;
        return 1 + A * (1 - (1 - u) * (1 - u));
    }
    const u = (t - peakAt) / (1 - peakAt);
    return 1 + A * (1 - u) * (1 - u);
}
console.log('\nКривая роста: t=0 →', scaleAt(0).toFixed(3),
    '| пик →', scaleAt(0.35).toFixed(3),
    '| t=1 →', scaleAt(1).toFixed(3));
console.log('\nИтог:', results.every(Boolean) && !inner.growX && !inner.growY ? 'OK' : 'ПРОВАЛ');
