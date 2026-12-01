// Первые три фигуры каждой игры: разные по форме (повороты — одна форма)
// и обязательно разного цвета. Проверяем фактический js/pieces.js.
import { initBoard } from '../js/core.js';
import { initQueue, getQueue } from '../js/pieces.js';

function normalize(cells) {
    let minX = Infinity, minY = Infinity;
    for (const [x, y] of cells) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
    }
    return cells
        .map(([x, y]) => [x - minX, y - minY])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .map(c => c.join(','))
        .join('|');
}

function rotate90(cells) {
    let minX = Infinity, minY = Infinity;
    const rotated = cells.map(([x, y]) => {
        const nx = y;
        const ny = -x;
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        return [nx, ny];
    });
    return rotated.map(([x, y]) => [x - minX, y - minY]);
}

// Канонический ключ формы: одинаков для всех поворотов
function canonical(cells) {
    const variants = [];
    let current = cells;
    for (let i = 0; i < 4; i++) {
        variants.push(normalize(current));
        current = rotate90(current);
    }
    variants.sort();
    return variants[0];
}

const RUNS = 500;
let fails = 0;
const formSets = new Set();
const colorSets = new Set();

for (let run = 0; run < RUNS; run++) {
    initBoard();
    initQueue();
    const q = getQueue();

    const problems = [];
    if (q.length !== 3) problems.push(`длина ленты ${q.length}`);
    if (q.some(s => s.isHammer)) problems.push('в стартовой ленте молоток');
    if (q.some(s => s.cells.length < 6)) problems.push('мелкая стартовая фигура');

    const forms = q.map(s => canonical(s.cells));
    const colors = q.map(s => s.colorIndex);

    if (new Set(forms).size !== forms.length) problems.push('повтор формы (с учётом поворотов)');
    if (new Set(colors).size !== colors.length) problems.push('повтор цвета');
    if (colors.some(c => !(c >= 0 && c <= 6))) problems.push('цвет вне палитры 0..6');

    if (problems.length) {
        fails++;
        console.log(`Прогон ${run + 1}: ПРОВАЛ — ${problems.join(', ')}`);
        console.log('  формы:', forms);
        console.log('  цвета:', colors);
    }

    formSets.add(forms.join(' || '));
    colorSets.add(colors.slice().sort().join(','));
}

console.log(`Прогонов: ${RUNS}`);
console.log(`Уникальных наборов форм: ${formSets.size}`);
console.log(`Уникальных наборов цветов: ${colorSets.size}`);
console.log('Итог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
process.exit(fails === 0 ? 0 : 1);
