// Несгораемая сумма = половина текущего рекорда; начисляется в начале новой игры.
// Проверяем фактический js/core.js.
import {
    initBoard,
    loadBestScore,
    getBestScore,
    getProtectedScore,
    addStartingScore,
    getTotalScore,
    resetGame,
    awardPoints,
} from '../js/core.js';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
};

function setBest(value) {
    store.set('blockPuzzleBest', String(value));
    loadBestScore();
}

let fails = 0;
const check = (label, actual, expected) => {
    const ok = actual === expected;
    if (!ok) fails++;
    console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${label}: ${actual} (ожидалось ${expected})`);
};

initBoard();

store.clear();
setBest(0);
check('рекорд 0 → несгораемая 0', getProtectedScore(), 0);

setBest(1000);
check('рекорд 1000 → несгораемая 500', getProtectedScore(), 500);
check('лучший счёт = 1000', getBestScore(), 1000);

setBest(999);
check('нечётный рекорд 999 → 499', getProtectedScore(), 499);

resetGame();
check('новая игра: счёт 0', getTotalScore(), 0);
addStartingScore(getProtectedScore());
check('после старта счёт = несгораемая', getTotalScore(), 499);

addStartingScore(0);
addStartingScore(-10);
addStartingScore(NaN);
check('мусорные значения не меняют счёт', getTotalScore(), 499);
check('стартовое начисление не меняет рекорд', getBestScore(), 999);

resetGame();
check('рестарт: счёт снова 0', getTotalScore(), 0);
addStartingScore(499);
check('повторный старт снова 499', getTotalScore(), 499);

// Обновление рекорда: половина нового рекорда становится несгораемой
store.clear();
setBest(0);
resetGame();
const allCells = [];
for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) allCells.push([c, r]);
}
awardPoints(allCells, 0, 0, 1);
check('рекорд обновлён до 64', getBestScore(), 64);
check('несгораемая = половина нового рекорда', getProtectedScore(), 32);
resetGame();
addStartingScore(getProtectedScore());
check('новая игра стартует с 32', getTotalScore(), 32);

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
process.exit(fails === 0 ? 0 : 1);
