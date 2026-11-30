// Отчёт по списку фигур (работает на копии pieces.js с добавленным экспортом SHAPES)
import { SHAPES } from './pieces_debug.mjs';

function normalize(cells) {
    let minX = Infinity, minY = Infinity;
    for (const [x, y] of cells) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
    }
    return cells.map(([x, y]) => [x - minX, y - minY])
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

const bySize = new Map();
for (const s of SHAPES) {
    if (!bySize.has(s.cells.length)) bySize.set(s.cells.length, []);
    bySize.get(s.cells.length).push(s);
}

console.log('Всего фигур (с поворотами):', SHAPES.length);
const sizes = [...bySize.keys()].sort((a, b) => b - a);
console.log('Размеры:', sizes.map(s => `${s}:${bySize.get(s).length}`).join('  '));
console.log('Топ-5 размеров сейчас:', sizes.slice(0, 5).join(', '));

const NEW_SHAPES = {
    complex10: [[0, 0], [1, 0], [2, 0], [3, 0], [1, 1], [2, 1], [1, 2], [2, 2], [1, 3], [2, 3]],
    hook8: [[0, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3]],
    rim8: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [3, 1], [3, 2], [3, 3]],
    corner5: [[0, 0], [0, 1], [1, 1], [0, 2], [1, 2]],
};

console.log('\nНовые фигуры:');
for (const [name, cells] of Object.entries(NEW_SHAPES)) {
    const key = canonical(cells);
    const count = SHAPES.filter(s => canonical(s.cells) === key).length;
    console.log(`  ${name}: клеток ${cells.length}, вариантов с поворотами: ${count}`);
}

console.log('\nПроверки:');
const dup = new Map();
let identical = 0;
for (const s of SHAPES) {
    const k = canonical(s.cells);
    dup.set(k, (dup.get(k) || 0) + 1);
}
for (const [, n] of dup) if (n > 4) identical++;   // больше 4 поворотов = реальный дубль
console.log('  групп с более чем 4 поворотами (дубли):', identical);

const bad = Object.entries(NEW_SHAPES).filter(([, cells]) => dup.get(canonical(cells)) !== 4);
console.log('  новые фигуры без полного набора из 4 поворотов:', bad.length);
