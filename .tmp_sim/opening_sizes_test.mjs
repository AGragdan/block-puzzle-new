// Распределение размеров первых трёх фигур на старте игры.
import { initBoard } from '../js/core.js';
import { initQueue, getQueue } from '../js/pieces.js';

const counts = new Map();
const triples = [];

for (let i = 0; i < 1000; i++) {
    initBoard();
    initQueue();
    const sizes = getQueue().map(s => s.cells.length);
    for (const s of sizes) counts.set(s, (counts.get(s) || 0) + 1);
    if (i < 12) triples.push(sizes.join(','));
}

const sorted = [...counts.entries()].sort((a, b) => a[0] - b[0]);
console.log('Размеры клеток первых трёх фигур (1000 игр):');
for (const [size, count] of sorted) {
    console.log(`  ${size} клеток: ${count}`);
}
console.log('Примеры троек:', triples.join(' | '));
