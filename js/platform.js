// Точки интеграции с внешней платформой: реклама и разметка активности.
// В обычной веб-версии — заглушки: реклама не показывается, награда и
// продолжение игры выдаются сразу. Платформенная сборка подменяет этот
// файл своей реализацией при сборке архива.

export async function initPlatform() {
    return null;
}

export function gameReady() {}

export function gameplayStart() {}

export function gameplayStop() {}

// Реклама за вознаграждение: без платформы награда выдаётся сразу.
export function showRewardAd(onSuccess, onFail) {
    if (onSuccess) onSuccess();
}

// Полноэкранная реклама: без платформы игра продолжается сразу.
export function showInterstitial(onClose) {
    if (onClose) onClose();
}
