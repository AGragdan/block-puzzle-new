// Проверка комбо-ассиста: при активной серии и отсутствии в очереди фигуры,
// способной убрать линию, новая фигура должна давать возможность продолжить.
import {
    initBoard,
    setCell,
    awardPoints,
    getComboLines,
    shapeCanClearLine,
} from '../js/core.js';
import { initQueue, getQueue, removeAt } from '../js/pieces.js';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
};

// Поле: строка 0 заполнена в колонках 0..6, колонка 7 пуста.
initBoard();
for (let c = 0; c < 7; c++) setCell(c, 0, 1);
initQueue();

// Делаем активную серию: comboLines = 2.
awardPoints([], 2, 0, 1);

let fails = 0;
const check = (label, ok, details = '') => {
    if (!ok) fails++;
    console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${label}${details ? ': ' + details : ''}`);
};

// Блокер 5×5: ставится на поле, но не может убрать линию.
const blocker = {
    id: 9000,
    cells: Array.from({ length: 25 }, (_, i) => [i % 5, Math.floor(i / 5)]),
    colorIndex: 0,
    priceTag: 1,
};

const q = getQueue();
q.length = 0;
q.push({ ...blocker, id: 9001 }, { ...blocker, id: 9002 });

check('серия активна', getComboLines() === 2, `comboLines=${getComboLines()}`);
check('блокер не убирает линию', !shapeCanClearLine(q[0]));
check('до хода в очереди нет фигуры, убирающей линию',
    !q.some(s => !s.isHammer && shapeCanClearLine(s)));

removeAt(0);

const after = getQueue();
check('длина очереди восстановлена', after.length === 3, `length=${after.length}`);
check('после хода в очереди есть фигура, убирающая линию',
    after.some(s => !s.isHammer && shapeCanClearLine(s)));
check('ассист добавлен первым (queue[1])',
    !!after[1] && shapeCanClearLine(after[1]));

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
process.exit(fails === 0 ? 0 : 1);
