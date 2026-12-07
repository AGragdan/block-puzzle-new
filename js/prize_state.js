// Прогресс и порядок призовых игр. Нейтральный модуль без зависимостей,
// чтобы им пользовались обе призовые игры и игровой цикл, без циклов импортов.
//
// Порядок игр: призовая (classic) → цветочная (flora) → вулканическая
// (volcanic) → снова призовая … Счётчик увеличивается, когда игрок ПРОШЁЛ
// призовую игру (получил приз). Если не прошёл — при следующем запуске та же.

const KIND_CYCLE = ['classic', 'flora', 'volcanic'];
let completedGames = 0;

// Какую игру запускать при следующем «взведении» приза.
export function getNextPrizeKind() {
    return KIND_CYCLE[completedGames % KIND_CYCLE.length];
}

// Игрок прошёл текущую призовую игру — переходим к следующей по порядку.
export function markPrizeGameWon() {
    completedGames += 1;
}

export function resetPrizeProgress() {
    completedGames = 0;
}
