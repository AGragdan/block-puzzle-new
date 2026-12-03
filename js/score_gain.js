// Маленькая метка «+N 👍» рядом со счётом.
// Поясняет, что всплывающее число над фигурой — это очки за ход:
// метка появляется правее значения счёта и «утекает» в него.
// Модуль без зависимостей от PixiJS — одни и те же формулы используют
// и интерфейс (js/ui.js), и тесты (.tmp_sim/score_gain_test.mjs).

// ---- Размеры (доли cellSize или шрифта метки) ----
export const SCORE_GAIN_FONT = 0.38;      // шрифт числа метки (доля cellSize)
export const SCORE_GAIN_ICON = 1.02;      // значок относительно шрифта метки
export const SCORE_GAIN_GAP = 0.22;       // зазор «число → значок» (доля шрифта)
export const SCORE_GAIN_SLIDE = 0.34;     // стартовый сдвиг вправо (доля cellSize)
export const SCORE_GAIN_OFFSET_X = 0.70;  // отступ вправо от числа счёта (доля cellSize)
export const SCORE_GAIN_OFFSET_Y = 0.34;  // отступ вниз от центра счёта (доля cellSize)
export const SCORE_GAIN_PANEL_PAD = 0.2;  // мин. отступ от края панели (доля cellSize)
export const SCORE_GAIN_STOP_GAP = 0.12;  // зазор до числа счёта в конце пути (доля cellSize)
export const SCORE_GAIN_MAX = 3;          // одновременно живых меток — не больше

// ---- Тайминги ----
// Фазы заданы в миллисекундах и пересчитаны в доли жизни: так проще держать
// «утекание» медленным, а растворение — коротким и линейным (равномерным).
export const SCORE_GAIN_LIFE = 1900;      // мс: вся жизнь метки
export const SCORE_GAIN_APPEAR_MS = 220;  // мс: появление
export const SCORE_GAIN_HOLD_MS = 700;    // мс: стоит на месте (затем начинается «утекание»)
export const SCORE_GAIN_FADE_MS = 95;     // мс: линейное растворение в самом конце

export const SCORE_GAIN_APPEAR = SCORE_GAIN_APPEAR_MS / SCORE_GAIN_LIFE;
export const SCORE_GAIN_HOLD = SCORE_GAIN_HOLD_MS / SCORE_GAIN_LIFE;
export const SCORE_GAIN_FADE = SCORE_GAIN_FADE_MS / (SCORE_GAIN_LIFE - SCORE_GAIN_HOLD_MS);

// Сколько миллисекунд длится каждая фаза — для тестов и наглядности
export function getScoreGainTimings() {
    const moveMs = SCORE_GAIN_LIFE - SCORE_GAIN_HOLD_MS;
    return {
        appearMs: SCORE_GAIN_APPEAR_MS,
        holdMs: SCORE_GAIN_HOLD_MS,
        moveMs,
        fadeMs: SCORE_GAIN_FADE_MS,
    };
}

// Оценка ширины числа метки (Pacifico рисует ≈0.56 высоты на цифру).
// Нужна тестам и как верхняя оценка, пока текст ещё не отрисован.
export function estimateScoreGainWidth(amount, fontSize) {
    const value = Math.max(0, Math.round(amount) || 0);
    const digits = String(value).length;
    return (digits + 1) * fontSize * 0.56;   // +1 — знак «+»
}

// Позиция метки: левый край (x) и вертикальный центр (y),
// плюс точка, к которой метка «утекает» (toX / toY — центр числа счёта).
// Старт — правее значения счёта, но всегда внутри панели HUD.
export function getScoreGainSpot(opts) {
    const {
        cellSize,
        panelX, panelW,
        scoreCenterX, scoreCenterY, scoreWidth,
        labelWidth,
    } = opts;

    const scoreRight = scoreCenterX + scoreWidth / 2;
    const maxX = panelX + panelW - cellSize * SCORE_GAIN_PANEL_PAD - labelWidth;
    const desiredX = scoreRight + cellSize * SCORE_GAIN_OFFSET_X;

    return {
        x: Math.min(desiredX, maxX),
        y: scoreCenterY + cellSize * SCORE_GAIN_OFFSET_Y,
        // К счёту, но не на него: путь заканчивается с зазором справа от числа,
        // поэтому метка гаснет, так и не наехав на сумму
        toX: scoreRight + cellSize * SCORE_GAIN_STOP_GAP,
        toY: scoreCenterY,
    };
}

// Кадр анимации метки. t — доля прожитой жизни (0..1).
// alpha  — прозрачность;
// scale  — масштаб (появилась чуть меньше, «утекая» — снова уменьшается);
// move   — 0..1, насколько метка уже утекла к счёту;
// slide  — 1..0, остаток стартового сдвига вправо;
// bob    — лёгкое покачивание на месте (в долях шрифта метки).
export function getScoreGainFrame(t) {
    const p = Math.min(1, Math.max(0, t || 0));

    // 1. Появление: smoothstep — ровный, без рывка на старте
    const appear = Math.min(p / SCORE_GAIN_APPEAR, 1);
    const easeAppear = appear * appear * (3 - 2 * appear);

    // 2. Утекание к счёту — плавный smoothstep, без рывка
    const move = p <= SCORE_GAIN_HOLD ? 0 : (p - SCORE_GAIN_HOLD) / (1 - SCORE_GAIN_HOLD);
    const easeMove = move * move * (3 - 2 * move);

    // 3. Исчезновение — короткое и ЛИНЕЙНОЕ: гаснет равномерно, без «ступеньки»
    const fadeStart = 1 - SCORE_GAIN_FADE;
    const fade = move <= fadeStart ? 0 : (move - fadeStart) / SCORE_GAIN_FADE;
    const easeFade = Math.min(1, fade);   // к концу жизни строго 0, без float-хвоста

    // Покачивание только пока метка стоит на месте и гаснет к началу «утекания»
    const bobBase = appear >= 1 ? Math.sin((p - SCORE_GAIN_APPEAR) * Math.PI * 9) : 0;
    const bob = bobBase * 0.035 * (1 - easeMove);

    return {
        alpha: p >= 1 ? 0 : easeAppear * (1 - easeFade),
        scale: (0.78 + 0.22 * easeAppear) * (1 - 0.22 * easeMove),
        move: easeMove,
        slide: 1 - easeAppear,
        bob,
        done: p >= 1,
    };
}
