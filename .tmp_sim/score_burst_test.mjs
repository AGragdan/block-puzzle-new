// Проверка градаций всплеска счёта: вырезаем таблицу и функцию из js/ui.js.
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');

const start = src.indexOf('const SCORE_BURSTS');
if (start < 0) throw new Error('SCORE_BURSTS не найдена в ui.js');

const rest = src.slice(start);
const closeMatch = rest.match(/^}\s*$/m);
if (!closeMatch) throw new Error('не найден конец getScoreBurst');

const block = rest.slice(0, closeMatch.index + 1).replace('const SCORE_TWEEN_BASE', 'const BASE_UNUSED');
const getScoreBurst = new Function(block + '\nreturn getScoreBurst;')();

const cases = [1, 19, 20, 59, 60, 149, 150, 399, 400, 799, 800, 1499, 1500, 5000];
console.log('очки за ход → длительность счётчика / раздувание');
for (const g of cases) {
    const t = getScoreBurst(g);
    console.log(t
        ? `  ${String(g).padStart(5)} → ${String(t.duration).padStart(4)} мс / x${t.peak.toFixed(2)}`
        : `  ${String(g).padStart(5)} → без всплеска`);
}

const t = (g) => getScoreBurst(g);
const checks = [
    ['до 20 — без всплеска', t(1) === null && t(19) === null],
    ['20..59 — 300 мс, x1.07', t(20).duration === 300 && t(59).peak === 1.07],
    ['60..149 — 400 мс, x1.11', t(60).duration === 400 && t(149).peak === 1.11],
    ['150..399 — 520 мс, x1.16', t(150).duration === 520 && t(399).peak === 1.16],
    ['400..799 — 660 мс, x1.21', t(400).duration === 660 && t(799).peak === 1.21],
    ['800..1499 — 820 мс, x1.26', t(800).duration === 820 && t(1499).peak === 1.26],
    ['от 1500 — 1000 мс, x1.32', t(1500).duration === 1000 && t(5000).peak === 1.32],
];

// монотонность: с ростом очков длительность и амплитуда только растут
const levels = [20, 60, 150, 400, 800, 1500].map(v => t(v));
let monotone = true;
for (let i = 1; i < levels.length; i++) {
    if (!(levels[i].duration > levels[i - 1].duration && levels[i].peak > levels[i - 1].peak)) {
        monotone = false;
    }
}
checks.push(['градации монотонно растут (6 ступеней)', monotone]);

console.log('\nПроверки:');
for (const [name, ok] of checks) console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${name}`);
console.log('\nИтог:', checks.every(([, ok]) => ok) ? 'OK' : 'ПРОВАЛ');
