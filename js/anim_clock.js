// Единые «часы анимаций».
// Позволяют одним вызовом поставить на паузу ВСЕ анимации хода (всплывающие
// числа, частицы, тряску, счётчик очков и т.п.) и потом продолжить их с того же
// места: пока пауза включена, animNow() «замирает», поэтому elapsed у анимаций
// не растёт. Собственные анимации попапа (появление, звезда) продолжают идти
// по реальному времени — иначе попап не смог бы анимироваться.
// Модуль без зависимостей от PixiJS — проверяется в .tmp_sim/anim_pause_test.mjs.

let pausedAt = 0;      // реальное время начала паузы; 0 — паузы нет
let pausedTotal = 0;   // сколько мс паузы уже вычтено из часов

// Текущее «время анимаций» в мс. Совпадает с performance.now(), пока пауз не было.
export function animNow() {
    if (pausedAt) return pausedAt - pausedTotal;
    return performance.now() - pausedTotal;
}

export function isAnimPaused() {
    return pausedAt !== 0;
}

export function pauseAnimations() {
    if (!pausedAt) pausedAt = performance.now();
}

export function resumeAnimations() {
    if (!pausedAt) return;
    pausedTotal += performance.now() - pausedAt;
    pausedAt = 0;
}

// Сброс (нужен тестам и полному рестарту сцены)
export function resetAnimClock() {
    pausedAt = 0;
    pausedTotal = 0;
}
