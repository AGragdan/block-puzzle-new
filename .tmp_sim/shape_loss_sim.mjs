// Проверка: можно ли проиграть при текущей логике выдачи фигур.
// Импортируем фактический js/pieces.js и js/core.js.
import { initQueue, getQueue, removeAt } from '../js/pieces.js';
import { initBoard, canPlaceShape, setCell, findFullLines, clearLines } from '../js/core.js';

const BOARD_SIZE = 8;
const MAX_MOVES = 2000;

function placementsFor(shape) {
    const list = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (canPlaceShape(shape, c, r)) list.push({ c, r });
        }
    }
    return list;
}

function wouldClear(shape, c, r) {
    const cells = [];
    for (const [dc, dr] of shape.cells) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc >= 0 && cc < BOARD_SIZE && rr >= 0 && rr < BOARD_SIZE) {
            setCell(cc, rr, 1);
            cells.push([cc, rr]);
        }
    }
    const { rows, cols } = findFullLines();
    for (const [cc, rr] of cells) setCell(cc, rr, 0);
    return rows.length + cols.length > 0;
}

function playOne(badPlayer) {
    initBoard();
    initQueue();

    for (let move = 0; move < MAX_MOVES; move++) {
        const q = getQueue();
        const options = [];
        for (let i = 0; i < q.length; i++) {
            if (q[i].isHammer) continue;
            for (const p of placementsFor(q[i])) {
                options.push({ i, shape: q[i], c: p.c, r: p.r });
            }
        }
        if (options.length === 0) {
            return { lost: true, moves: move };
        }

        let choice;
        if (badPlayer) {
            // «Плохой» игрок: не убирает линии, ставит в первый доступный угол.
            const safe = options.filter(o => !wouldClear(o.shape, o.c, o.r));
            choice = (safe.length ? safe : options)[0];
        } else {
            // Обычный случайный игрок.
            choice = options[Math.floor(Math.random() * options.length)];
        }

        for (const [dc, dr] of choice.shape.cells) {
            setCell(choice.c + dc, choice.r + dr, 1);
        }
        const { rows, cols } = findFullLines();
        const cleared = rows.length + cols.length > 0;
        if (cleared) clearLines(rows, cols);
        removeAt(choice.i, cleared);
    }

    return { lost: false, moves: MAX_MOVES };
}

function run(label, badPlayer, games) {
    let losses = 0;
    let totalMoves = 0;
    let minMoves = Infinity;
    let maxMoves = 0;

    for (let g = 0; g < games; g++) {
        const r = playOne(badPlayer);
        if (r.lost) {
            losses++;
            totalMoves += r.moves;
            minMoves = Math.min(minMoves, r.moves);
            maxMoves = Math.max(maxMoves, r.moves);
        }
    }

    const avg = losses ? (totalMoves / losses).toFixed(1) : '—';
    console.log(`${label}: проиграно ${losses}/${games}, ходов до проигрыша: avg=${avg}, min=${losses ? minMoves : '—'}, max=${losses ? maxMoves : '—'}`);
    return losses;
}

const badLosses = run('Плохой игрок (не убирает линии)', true, 100);
const randomLosses = run('Случайный игрок', false, 100);

console.log('\nИтог:', badLosses > 0 ? 'проиграть можно' : 'ПРОВАЛ: проиграть нельзя даже «плохому» игроку');
