// Проверка логики рекорда: в первой игре оповещения нет (рекорд ещё «пустой»),
// со второй — оповещение работает.
import { initBoard, loadBestScore, awardPoints, resetGame, getBestScore, getTotalScore } from './core.js';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
};

initBoard();
loadBestScore();

const g1 = [
    awardPoints([[0, 0]], 0, 0, 1),
    awardPoints([[1, 0]], 0, 0, 1),
];
const game1Notified = g1.some(r => r.newRecord);
const bestAfterGame1 = getBestScore();
const scoreAfterGame1 = getTotalScore();

resetGame();
const g2 = [
    awardPoints([[0, 0]], 0, 0, 1),
    awardPoints([[1, 0]], 0, 0, 1),
    awardPoints([[2, 0]], 0, 0, 1),
];

console.log('Игра 1: счёт', scoreAfterGame1, '| рекорд', bestAfterGame1,
    '| оповещение:', game1Notified, '(ожидаем false)');
console.log('Игра 2: ходы →',
    g2.map(r => (r.newRecord ? 'РЕКОРД' : '—')).join(', '),
    '| итоговый счёт', getTotalScore());

const checks = [
    ['в первой игре оповещения нет', game1Notified === false],
    ['после первой игры рекорд сохранён молча', bestAfterGame1 === scoreAfterGame1],
    ['во второй игре оповещение не на первых двух ходах', g2[0].newRecord === false && g2[1].newRecord === false],
    ['во второй игре оповещение появляется при превышении', g2[2].newRecord === true],
];

console.log('');
for (const [name, ok] of checks) console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${name}`);
console.log('\nИтог:', checks.every(([, ok]) => ok) ? 'OK' : 'ПРОВАЛ');
