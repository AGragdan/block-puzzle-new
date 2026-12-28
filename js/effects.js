import { Graphics, Text, Container, Sprite, Texture, CanvasSource } from '../libs/pixi.min.mjs';
import { app, effectsLayer, floatLayer, boardLayer } from './render.js';
import { getLayout, cellToPixel } from './layout.js';
import { getCurrentTheme } from './theme.js';
import { fxBloom, fxRings, fxSparkles, updateFx } from './fx.js';
import { TEXT_HOLD, TEXT_FADE_DEFAULT, getSpecialTextFadeDuration } from './text_timing.js';
import { animNow, isAnimPaused } from './anim_clock.js';

const dying = [];
const floaters = []; // для +X (летят вверх)
const pendingFloats = []; // +X, отложенные на время паузы анимаций
const textQueue = []; // очередь для новых надписей
const flashes = [];

// ---- ТРЯСКА СЦЕНЫ ----
let shakeEndTime = 0;      // время анимаций, когда тряска заканчивается (пауза её тоже «держит»)
let shakeIntensity = 0;
const shakeBase = { x: 0, y: 0 };
let shakeInitialized = false;

export function screenShake(intensity, duration) {
    if (!shakeInitialized) {
        shakeBase.x = app.stage.x;
        shakeBase.y = app.stage.y;
        shakeInitialized = true;
    }
    shakeEndTime = animNow() + duration;
    shakeIntensity = Math.max(shakeIntensity, intensity);
}

// ---- ВСПЫШКА ЭКРАНА ----
export function screenFlash(color, alpha, duration) {
    const l = getLayout();

    // Мягкая заливка (меньше половины прежней силы) + радиальное свечение от центра поля
    const g = new Graphics();
    g.rect(0, 0, app.screen.width, app.screen.height);
    g.fill({ color, alpha: alpha * 0.45 });
    effectsLayer.addChild(g);

    flashes.push({
        gfx: g,
        startTime: animNow(),
        life: duration,
    });

    fxBloom(l.boardX + l.boardPixelSize / 2, l.boardY + l.boardPixelSize / 2, {
        color,
        radius: l.boardPixelSize * 0.8,
        duration: duration * 1.15,
        alpha: Math.min(0.1, 0.03 + alpha * 0.12),
        steps: 12,
    });
}

// ---- ЧАСТИЦЫ (взрыв): искры-звёздочки вместо квадратиков ----
export function burstParticles(x, y, color, count = 20, speed = 10, colors = null) {
    fxSparkles(x, y, {
        colors: colors || [color, 0xffffff, color],
        count: Math.max(8, Math.round(count * 0.85)),
        speed: speed * 22,
        life: 900,
        size: 11,
    });
}

// ---- УДАРНАЯ ВОЛНА: несколько колец с разбегом ----
export function shockwave(x, y, color, rings = 3) {
    fxRings(x, y, { color, rings, maxRadius: 300, duration: 560, width: 6 });
}

// ---- МЕРЦАНИЕ БЛОКОВ ----
export let blockFlickerActive = false;
export let blockFlickerJustEnded = false;
let blockFlickerEndTime = 0;

export function startBlockFlicker(duration) {
    blockFlickerActive = true;
    blockFlickerJustEnded = false;
    blockFlickerEndTime = animNow() + duration;
}

export function resetBlockFlickerEnded() {
    blockFlickerJustEnded = false;
}

export function updateExtras() {
    const now = animNow();
    if (blockFlickerActive && now > blockFlickerEndTime) {
        blockFlickerActive = false;
        blockFlickerJustEnded = true;
    }
}

// ---- УПРАВЛЕНИЕ ФОНОМ ----
export let bgOverrideColor = null;
export let bgOverrideAlpha = 1;

let bgEffect = null;

export function triggerBgFlicker(color, times, duration) {
    bgEffect = {
        type: 'flicker',
        color,
        times,
        duration,
        startTime: animNow(),
    };
}

export function triggerBgFade(color, duration) {
    bgEffect = {
        type: 'fade',
        color,
        duration,
        startTime: animNow(),
    };
}

export function updateBackgroundEffect() {
    if (!bgEffect) {
        if (bgOverrideColor !== null) {
            bgOverrideColor = null;
            bgOverrideAlpha = 1;
            return true;
        }
        return false;
    }

    const now = animNow();
    const elapsed = now - bgEffect.startTime;

    if (bgEffect.type === 'flicker') {
        const totalDuration = bgEffect.duration;
        if (elapsed >= totalDuration) {
            bgOverrideColor = null;
            bgOverrideAlpha = 1;
            bgEffect = null;
            return true;
        }

        const phaseDuration = totalDuration / (bgEffect.times * 2);
        const phase = Math.floor(elapsed / phaseDuration) % 2;

        if (phase === 0) {
            bgOverrideColor = bgEffect.color;
            bgOverrideAlpha = 0.6;
        } else {
            bgOverrideColor = null;
            bgOverrideAlpha = 1;
        }
        return true;
    }

    if (bgEffect.type === 'fade') {
        const totalDuration = bgEffect.duration;
        if (elapsed >= totalDuration) {
            bgOverrideColor = null;
            bgOverrideAlpha = 1;
            bgEffect = null;
            return true;
        }

        const fadeIn = totalDuration * 0.3;
        const hold = totalDuration * 0.1;

        if (elapsed < fadeIn) {
            bgOverrideColor = bgEffect.color;
            bgOverrideAlpha = elapsed / fadeIn;
        } else if (elapsed < fadeIn + hold) {
            bgOverrideColor = bgEffect.color;
            bgOverrideAlpha = 1;
        } else {
            const outElapsed = elapsed - fadeIn - hold;
            const outDuration = totalDuration - fadeIn - hold;
            bgOverrideColor = bgEffect.color;
            bgOverrideAlpha = Math.max(0, 1 - outElapsed / outDuration);
        }
        return true;
    }

    return false;
}

// ---- ВОЛНА СЕРОСТИ ----
export let grayWaveActive = false;
let grayWaveStartTime = 0;
let grayWaveDuration = 2000;

export function startGrayWave() {
    grayWaveActive = true;
    grayWaveStartTime = animNow();
}

export function isGrayWaveActive() {
    return grayWaveActive;
}

export function getGrayFactor(row) {
    if (!grayWaveActive) return 0;
    const elapsed = animNow() - grayWaveStartTime;
    const t = elapsed / grayWaveDuration;
    
    const rowThreshold = row / 8; 
    const fadeDuration = 0.3;
    const localT = (t - rowThreshold) / fadeDuration;
    
    if (localT <= 0) return 0;
    if (localT >= 1) return 1;
    return localT;
}

export function updateGrayWave() {
    if (!grayWaveActive) return;
    const elapsed = animNow() - grayWaveStartTime;
    if (elapsed >= grayWaveDuration) {
        grayWaveActive = false;
    }
}

// ---------- БЛОКИ ----------
export function blockDie(col, row, color) {
    const l = getLayout();
    const { x, y } = cellToPixel(col, row);
    const g = new Graphics();
    g.roundRect(2, 2, l.cellSize - 4, l.cellSize - 4, 6);
    g.fill(color);
    g.pivot.set(l.cellSize / 2, l.cellSize / 2);
    g.x = x + l.cellSize / 2;
    g.y = y + l.cellSize / 2;
    effectsLayer.addChild(g);
    const startTime = animNow();
    const life = 350;
    dying.push({ gfx: g, startTime, life, rotationDir: Math.random() < 0.5 ? -1 : 1 });
}

// ---------- ПОДСВЕТКА БЛОКОВ, С КОТОРЫХ ИДУТ ОЧКИ ----------
// Стиль — как у «играющей» линии (js/render.js, buildWaveGlint): белый блик
// внутри контура блока (отступ 4 px, скругление 5), обычное смешивание без
// аддитивности, пик яркости как у волны (WAVE_MAX_ALPHA = 0.62). Отличие —
// одна вспышка при установке: сначала вспыхивают блоки поставленной фигуры,
// затем (с небольшой задержкой по расстоянию) занятые соседи, потом блик гаснет.
const FLASH_INSET = 4;          // блик внутри обводки блока (как WAVE_INSET)
const FLASH_RADIUS = 5;         // скругление блика (как у волны)
const FLASH_PEAK_ALPHA = 0.62;  // пик яркости (как WAVE_MAX_ALPHA)
const FLASH_RISE_MS = 70;       // быстрый набор яркости
const FLASH_FADE_MS = 320;      // плавное угасание
const FLASH_STAGGER_MS = 45;    // задержка на шаг расстояния от поставленной фигуры
const FLASH_MAX_STEPS = 4;      // дальше 4 шагов задержку не наращиваем

// Задержка вспышки клетки — расстояние (по Чебышёву) до ближайшей клетки
// поставленной фигуры: свои блоки вспыхивают сразу, соседи чуть позже.
// Если клетки фигуры не передали — вспыхивают все одновременно.
function flashDelayFor(cell, shapeCells) {
    if (!shapeCells || !shapeCells.length) return 0;
    let best = Infinity;
    for (const [sc, sr] of shapeCells) {
        const d = Math.max(Math.abs(cell.col - sc), Math.abs(cell.row - sr));
        if (d < best) best = d;
    }
    return Math.min(best, FLASH_MAX_STEPS) * FLASH_STAGGER_MS;
}

export function flashCells(cells, options = {}) {
    const shapeCells = Array.isArray(options.shapeCells) ? options.shapeCells : null;
    const l = getLayout();
    for (const cell of cells) {
        const { x, y } = cellToPixel(cell.col, cell.row);
        const g = new Graphics();
        g.roundRect(x + FLASH_INSET, y + FLASH_INSET,
            l.cellSize - FLASH_INSET * 2, l.cellSize - FLASH_INSET * 2, FLASH_RADIUS);
        g.fill({ color: 0xffffff, alpha: 1 });
        g.alpha = 0;
        effectsLayer.addChild(g);
        const delay = flashDelayFor(cell, shapeCells);
        const startTime = animNow();
        dying.push({
            gfx: g,
            startTime,
            life: delay + FLASH_RISE_MS + FLASH_FADE_MS,
            rotationDir: 0,
            isFlash: true,
            delay,
        });
    }
}

// ---------- НОВАЯ СИСТЕМА НАДПИСЕЙ ----------

// ---------- ЦВЕТА ЗНАЧКА ПО ЦЕННИКУ ----------
// до 10 включительно — белый, до 20 — голубой, до 30 — фиолетовый,
// до 40 — красный, от 50 — золотой. У каждого тира свой цвет заливки и контура.
const TAG_ICON_TIERS = [
    { max: 10, fill: 0xFFFFFF, rim: 0x8A96A3 },   // белый + серый контур
    { max: 20, fill: 0x53C8F0, rim: 0x1E88C7 },   // голубой + тёмно-голубой
    { max: 30, fill: 0xB36BE8, rim: 0x7B3FBF },   // фиолетовый + тёмно-фиолетовый
    { max: 40, fill: 0xFF4D4D, rim: 0x9E1B1B },   // красный + тёмно-красный
    { max: Infinity, fill: 0xFFC93C, rim: 0xB37A00 }, // золотой + тёмно-золотой
];

export function getTagIconTier(tag) {
    const value = tag || 1;
    for (const tier of TAG_ICON_TIERS) {
        if (value <= tier.max) return tier;
    }
    return TAG_ICON_TIERS[TAG_ICON_TIERS.length - 1];
}

// ---------- СПЛОШНОЙ ЗНАЧОК ИЗ ШРИФТА (эмодзи) ----------
// Глифы эмодзи в моно-шрифте нарисованы контуром с внутренними пустотами.
// Чтобы получить сплошную фигуру, растеризуем глиф в offscreen-canvas и
// заливаем всё, что недостижимо от краёв (то есть замкнутые пустоты внутри).
// Толщина линий при этом не меняется. Результат кешируется по (символ, размер, цвет).
const solidIconCache = new Map();

function getSolidIcon(char, size, color) {
    const res = Math.min(2, window.devicePixelRatio || 1);
    // Рисуем глиф крупнее запрошенного размера: у этого значка линии пальцев
    // (~4% высоты) на мелком растре тоньше пикселя и «просвечивают», из-за чего
    // пустоты не замыкаются. Крупный растр + масштабирование спрайта решают это.
    const raster = Math.max(size, 64);
    const key = `${char}|${Math.round(size)}|${color}|${res}`;

    const cached = solidIconCache.get(key);
    if (cached) return cached;

    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `${raster}px NotoEmoji`;
    const m = probe.measureText(char);
    const left = m.actualBoundingBoxLeft || 0;
    const gw = (left + (m.actualBoundingBoxRight || 0)) || raster;
    const gh = ((m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0)) || raster;
    const ascent = m.actualBoundingBoxAscent || raster * 0.85;

    const w = Math.max(1, Math.ceil(gw * res));
    const h = Math.max(1, Math.ceil(gh * res));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    ctx.scale(res, res);
    ctx.font = `${raster}px NotoEmoji`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(char, left, ascent);

    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    const total = w * h;

    // 1. Что вообще нарисовано
    const painted = new Uint8Array(total);
    for (let i = 0; i < total; i++) painted[i] = data[i * 4 + 3] > 16 ? 1 : 0;

    // 2. Заливка «снаружи» по прозрачным пикселям, начиная с рамки холста
    const outside = new Uint8Array(total);
    const stack = [];
    const push = (idx) => {
        if (!painted[idx] && !outside[idx]) { outside[idx] = 1; stack.push(idx); }
    };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }

    while (stack.length) {
        const idx = stack.pop();
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0) push(idx - 1);
        if (x < w - 1) push(idx + 1);
        if (y > 0) push(idx - w);
        if (y < h - 1) push(idx + w);
    }

    // 3. Красим: линии — в нужный цвет (альфа сохраняется для сглаживания),
    //    внутренние пустоты — тем же цветом, полностью непрозрачно
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;

    for (let i = 0; i < total; i++) {
        const p = i * 4;
        if (painted[i]) {
            data[p] = r;
            data[p + 1] = g;
            data[p + 2] = b;
        } else if (!outside[i]) {
            data[p] = r;
            data[p + 1] = g;
            data[p + 2] = b;
            data[p + 3] = 255;
        } else {
            data[p + 3] = 0;
        }
    }
    ctx.putImageData(img, 0, 0);

    const item = {
        // В Pixi v8 Texture.from(canvas) уходит в Assets, поэтому строим явно
        texture: new Texture({ source: new CanvasSource({ resource: canvas }) }),
        // размер холста в пикселях устройства → приводим к запрошенному размеру
        scale: size / gw / res,
    };

    solidIconCache.set(key, item);
    return item;
}

// Цветной эмодзи 👍 (готовый, «как в соцсетях») — рендерим СИСТЕМНЫМ цветным
// эмодзи-шрифтом в canvas и используем как текстуру. Без перекраски.
const thumbsEmojiCache = new Map();

function getThumbsEmojiTexture(size) {
    const res = Math.min(2, window.devicePixelRatio || 1);
    const key = `${Math.round(size)}|${res}`;
    const cached = thumbsEmojiCache.get(key);
    if (cached) return cached;

    const px = Math.max(16, Math.ceil(size * res));
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Segoe UI Emoji (Windows), Apple Color Emoji (macOS), Noto Color Emoji (Android).
    ctx.font = `${Math.round(px * 0.92)}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif`;
    ctx.fillText('👍', px / 2, px / 2);

    const texture = new Texture({ source: new CanvasSource({ resource: canvas }) });
    const item = { texture, scale: size / px };
    thumbsEmojiCache.set(key, item);
    return item;
}

function makeThumbsSprite(size) {
    const item = getThumbsEmojiTexture(size);
    const sprite = new Sprite(item.texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(item.scale);
    sprite.__solidIcon = true;   // текстура в кеше — при удалении спрайта её не трогаем
    return sprite;
}

// Иконка-значок (👍 или глиф). Возвращает отображаемый объект с центром в (0,0);
// для 👍 — нарисованный силуэт, для прочих символов — спрайт глифа NotoEmoji.
// Экспортируется: такую же иконку рисует метка «+N 👍» у счёта (js/ui.js).
export function makeIconSprite(char, size, color) {
    if (char === '👍') return makeThumbsSprite(size);

    const item = getSolidIcon(char, size, color);
    const sprite = new Sprite(item.texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(-item.scale, item.scale);
    sprite.__solidIcon = true;   // текстура в кеше — при удалении спрайта её не трогаем
    return sprite;
}

// ---------- ГЛАДКИЙ ГЛИФ ДЛЯ КРУПНЫХ ЗНАЧКОВ (рука-указатель подсказки) ----------
// В отличие от getSolidIcon растеризуем с суперсэмплингом ×3 сверх размера
// показа и аккуратнее заливаем замкнутые пустоты: при уменьшении текстуры до
// размера показа края остаются гладкими, без пиксельных ступенек.
const smoothGlyphCache = new Map();

function getSmoothGlyph(char, size, color) {
    const SS = 3;                                   // суперсэмплинг
    const res = Math.min(2, window.devicePixelRatio || 1);
    const key = `${char}|${Math.round(size)}|${color}|${res}`;
    const cached = smoothGlyphCache.get(key);
    if (cached) return cached;

    const raster = Math.max(size, 64);
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `${raster}px NotoEmoji`;
    const m = probe.measureText(char);
    const left = m.actualBoundingBoxLeft || 0;
    const gw = (left + (m.actualBoundingBoxRight || 0)) || raster;
    const gh = ((m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0)) || raster;
    const ascent = m.actualBoundingBoxAscent || raster * 0.85;

    const k = SS * res;                             // пикселей канвы на единицу размера
    const w = Math.max(1, Math.ceil(gw * k));
    const h = Math.max(1, Math.ceil(gh * k));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.scale(k, k);
    ctx.font = `${raster}px NotoEmoji`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(char, left, ascent);

    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    const total = w * h;

    // 1. Заливка снаружи: проходим от рамки по пикселям со слабой альфой
    const outside = new Uint8Array(total);
    const stack = [];
    const push = (idx) => {
        if (data[idx * 4 + 3] <= 128 && !outside[idx]) {
            outside[idx] = 1;
            stack.push(idx);
        }
    };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
        const idx = stack.pop();
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0) push(idx - 1);
        if (x < w - 1) push(idx + 1);
        if (y > 0) push(idx - w);
        if (y < h - 1) push(idx + w);
    }

    // 2. Красим: штрихи и замкнутые пустоты — в цвет; внешний сглаженный край
    //    сохраняет свою альфу, поэтому контур остаётся мягким.
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;
    for (let i = 0; i < total; i++) {
        const p = i * 4;
        const a = data[p + 3];
        if (outside[i]) {
            if (a > 0) { data[p] = r; data[p + 1] = g; data[p + 2] = b; }
            continue;
        }
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        if (a <= 128) data[p + 3] = 255;           // замкнутую пустоту заливаем сплошь
    }
    ctx.putImageData(img, 0, 0);

    const item = {
        // В Pixi v8 Texture.from(canvas) уходит в Assets, поэтому строим явно
        texture: new Texture({ source: new CanvasSource({ resource: canvas }) }),
        // размер канвы в пикселях → приводим к запрошенному размеру показа
        scale: size / gw / k,
    };

    smoothGlyphCache.set(key, item);
    return item;
}

// Сплошной спрайт глифа NotoEmoji БЕЗ зеркалирования (для руки-указателя в
// обучающей подсказке: важно, чтобы палец смотрел в нужную сторону).
// Текстура в кеше — при удалении спрайта её не трогаем (__solidIcon).
export function makeGlyphSprite(char, size, color) {
    const item = getSmoothGlyph(char, size, color);
    const sprite = new Sprite(item.texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(item.scale);
    sprite.__solidIcon = true;
    return sprite;
}

// Освобождение надписи: у контейнера уничтожаем детей, но не общие текстуры значков
function disposeFloater(node) {
    if (!node.children) {
        node.destroy({ texture: true });
        return;
    }
    const kids = node.removeChildren();
    for (const child of kids) {
        if (child.__solidIcon) child.destroy();
        else child.destroy({ texture: true });
    }
    node.destroy();
}

// +X (летит вверх от фигуры)
// icon — необязательный значок справа от числа (например '👍'), обычной ориентацией.
// Если значок задан, число красится в цвет значка (заливка тира ценника),
// чтобы «+N 👍» читалось как одно целое.
export function floatText(x, y, text, color = 0xffffff, sizeScale = 0.85, riseScale = 1, icon = null) {
    // На паузе (например, открыт попап «Новый рекорд») не создаём «застывшие»
    // числа: отложим их, чтобы игрок увидел полную анимацию после продолжения.
    if (isAnimPaused()) {
        pendingFloats.push({ x, y, text, color, sizeScale, riseScale, icon });
        return;
    }

    const l = getLayout();
    const fontSize = l.cellSize * sizeScale;

    const iconTier = icon ? getTagIconTier(icon.tag) : null;

    const t = new Text({
        text,
        style: {
            fontFamily: 'Pacifico',
            fontSize,
            fill: iconTier ? iconTier.fill : color,
            dropShadow: {
                color: 0x000000,
                alpha: 0.6,
                blur: 4,
                distance: 2,
                angle: Math.PI / 4,
            },
        },
    });
    t.anchor.set(0.5);

    let node = t;

    if (icon) {
        const char = icon.char || icon;

        const iconSize = fontSize * 0.9;
        const gap = fontSize * 0.14;
        const totalWidth = t.width + gap + iconSize;

        // Центрируем всю группу «число + значок» на точке (x, y)
        t.x = -totalWidth / 2 + t.width / 2;

        const iconX = totalWidth / 2 - iconSize / 2;

        // Готовый цветной эмодзи (обычный жёлтый 👍) — без перекраски и слоёв.
        const iconSprite = makeIconSprite(char, iconSize, 0);
        iconSprite.x = iconX;

        node = new Container();
        node.addChild(t);
        node.addChild(iconSprite);
    }

    node.x = x;
    node.y = y;
    node.alpha = 1;
    node.scale.set(0.6);
    floatLayer.addChild(node);

    const startTime = animNow();
    const life = 1000;

    const topLimit = l.boardY - l.cellSize * 0.5;
    const maxRise = Math.max(0, y - topLimit);
    const riseDist = Math.min(l.cellSize * 2.2, maxRise) * riseScale;   // <-- умножаем

    floaters.push({
        gfx: node,
        startTime,
        life,
        startY: y,
        riseDist,
        topLimit,
    });
}

// Очередь появления текстов (последовательная)
let globalTextTimer = 0;

// Сколько раз уже показывали конкретное спецслово — от этого зависит
// скорость его исчезновения (1–2 / 3–10 / 11+ показов).
const specialTextShows = new Map();

function nextSpecialFadeDuration(text) {
    const shows = (specialTextShows.get(text) || 0) + 1;
    specialTextShows.set(text, shows);
    return getSpecialTextFadeDuration(shows);
}

// Цель полёта спец-надписей — индикатор комбо на панели (задаётся из ui.js).
let specialFlyTargetGetter = null;
export function setSpecialFlyTargetGetter(fn) { specialFlyTargetGetter = fn; }

// Слой для летящих спец-надписей — ПОВЕРХ панели (это uiLayer из ui.js),
// чтобы надписи не уходили под панель. Задаётся из ui.js.
let specialFlyLayer = null;
export function setSpecialFlyLayer(layer) { specialFlyLayer = layer; }

// Очки спец-надписи («+100» из «СУПЕР+100»): когда надпись начинает уменьшаться
// и улетать, число отсоединяется и летит к счёту своей дугой, а слово летит к
// индикатору комбо, как раньше. Обработчик задаётся из js/drag.js (там — показ
// полёта через js/score_show.js и начисление очков по прилёте).
let specialPointsHandler = null;
export function setSpecialPointsHandler(fn) { specialPointsHandler = fn; }

// Основная функция добавления текста в очередь
// type: 'line' | 'special' | 'bonus'
// posY: смещение по Y от центра (для special)
// zone: 0..4 (для bonus)
export function addTextToQueue(text, color, type, delay, extra = {}) {
    const l = getLayout();
    const centerX = l.boardX + l.boardPixelSize / 2;
    const centerY = l.boardY + l.boardPixelSize / 2;
    
    let x, y;
    let offsetX = 0, offsetY = 0;
    
    if (type === 'line') {
        x = centerX;
        y = centerY;
    } else if (type === 'special') {
        x = centerX;
        y = centerY - l.cellSize * 1.5; // выше комбо
    } else if (type === 'bonus') {
        // 5 зон
        const padding = l.cellSize * 1.5;
        const left = l.boardX + padding;
        const right = l.boardX + l.boardPixelSize - padding;
        const top = l.boardY + padding;
        const bottom = l.boardY + l.boardPixelSize - padding;
        
        const zones = [
            { x: centerX, y: centerY },
            { x: left, y: top },
            { x: right, y: top },
            { x: left, y: bottom },
            { x: right, y: bottom },
        ];
        
        const zone = extra.zone !== undefined ? extra.zone : Math.floor(Math.random() * 5);
        const spawnPos = zones[zone];
        x = spawnPos.x;
        y = spawnPos.y;
        
        // Вектор от центра картинки к середине надписи
        const dx = x - centerX;
        const dy = y - centerY;
        const dist = Math.sqrt(dx*dx + dy*dy) || 1;
        offsetX = (dx / dist) * l.cellSize * 1.5; // медленное смещение
        offsetY = (dy / dist) * l.cellSize * 1.5;
    }
    
    const startTime = animNow() + delay;
    
    textQueue.push({
        text,
        color,
        x, y,
        offsetX, offsetY,
        startTime,
        duration: 1200,              // общая анимация: появление и «поп»
        fadeStart: TEXT_HOLD,        // когда начинается исчезновение
        fadeDuration: TEXT_FADE_DEFAULT,
        type,
        specialWord: extra.specialWord || null,
        points: extra.points || 0,   // очки спецприза («+100» из «СУПЕР+100»)
    });
}


// Отсоединить очки от спец-надписи: слово остаётся лететь к индикатору комбо
// (без скачка — компенсируем сдвигом стартовой точки), а число «+100» уходит
// обработчику: он показывает полёт к счёту по дуге и начисляет очки по прилёте.
function detachSpecialPoints(item) {
    const t = item.specialTextNode;
    const g = item.gfx;
    const scale = g ? g.scale.x : 1;

    const fullWidth = t.width;
    const probe = new Text({ text: item.specialWord, style: item.specialStyle });
    const wordWidth = probe.width;
    probe.destroy({ texture: true });
    const numberWidth = Math.max(0, fullWidth - wordWidth);

    const startX = item.special ? item.special.startX : item.x;
    const startY = item.special ? item.special.startY : item.y;

    // Где было число — справа от слова (в координатах сцены, с учётом масштаба)
    const numberX = startX + (wordWidth / 2) * scale;
    const numberY = startY;

    // Слово остаётся на своём месте (раньше оно было левее числа)
    t.text = item.specialWord;
    if (item.special) item.special.startX = startX - (numberWidth / 2) * scale;

    item.specialDetached = true;

    if (specialPointsHandler) {
        specialPointsHandler({
            points: item.points,
            text: `+${item.points}`,
            color: item.color,
            x: numberX,
            y: numberY,
            fontSize: item.specialFontSize,
            scale,
        });
    }
}

// Спец-надпись: «поп» (0 → POP_MS), затем плавный полёт к цели на панели с
// уменьшением масштаба (POP_MS → total). В последние ~18% — лёгкое растворение.
function updateSpecialText(item, elapsed) {
    const POP_MS = 220;
    const FLY_MS = 680;
    const total = POP_MS + FLY_MS;
    if (elapsed >= total) return true;

    // Начало полёта: число отсоединяется от надписи и летит к счёту своей дугой
    // (js/score_show.js), слово продолжает путь к индикатору комбо как раньше.
    if (!item.specialDetached && elapsed >= POP_MS
        && item.points > 0 && item.specialWord && item.specialTextNode) {
        detachSpecialPoints(item);
    }

    // Без очков (запасной вариант) слово отделяем в конце полёта, как раньше.
    if (!item.specialTrimmed && item.points <= 0
        && elapsed >= POP_MS + FLY_MS * 0.9 && item.specialWord && item.specialTextNode) {
        item.specialTextNode.text = item.specialWord;
        item.specialTrimmed = true;
    }

    const g = item.gfx;
    const startX = item.special ? item.special.startX : item.x;
    const startY = item.special ? item.special.startY : item.y;
    const tgt = specialFlyTargetGetter ? specialFlyTargetGetter() : null;

    let scale, x, y, alpha = 1;
    if (elapsed < POP_MS) {
        const u = elapsed / POP_MS;
        const e = 1 - Math.pow(1 - u, 3);
        scale = 0.7 + (1.15 - 0.7) * e;
        x = startX;
        y = startY;
    } else {
        const u = Math.min((elapsed - POP_MS) / FLY_MS, 1);
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;  // ease-in-out
        const tx = tgt ? tgt.x : startX;
        const ty = tgt ? tgt.y : (startY - 300);
        const ts = tgt ? tgt.scale : 0.32;
        scale = 1.15 + (ts - 1.15) * e;
        x = startX + (tx - startX) * e;
        y = startY + (ty - startY) * e;
        if (u > 0.82) alpha = Math.max(0, 1 - (u - 0.82) / 0.18);
    }
    g.scale.set(scale);
    g.x = x;
    g.y = y;
    g.alpha = alpha;
    return false;
}

// Обновление очереди текстов
function updateTextQueue() {
    const now = animNow();
    
    for (let i = textQueue.length - 1; i >= 0; i--) {
        const item = textQueue[i];
        
        if (now < item.startTime) continue;
        
        if (!item.gfx) {
            const l = getLayout();
            const isSpecial = item.type === 'special';
            const fontSize = l.cellSize * (isSpecial ? 1.3 : 1.0);

            const style = {
                fontFamily: 'Pacifico',
                fontSize,
                fill: isSpecial ? 0xffffff : item.color,
                align: 'center',
                dropShadow: {
                    color: 0x000000,
                    alpha: 0.55,
                    blur: 6,
                    distance: 2,
                    angle: Math.PI / 2,
                },
            };
            // У спецприза — белые буквы с цветной обводкой
            if (isSpecial) {
                style.stroke = { color: item.color, width: Math.max(2, fontSize * 0.07), join: 'round' };
            }

            const t = new Text({ text: item.text, style });
            t.anchor.set(0.5);

            if (isSpecial) {
                // Без плашки: только надпись. Рисуем поверх всего (app.stage),
                // чтобы она «долетала» до индикатора комбо на панели.
                const wrap = new Container();
                wrap.addChild(t);
                wrap.x = item.x;
                wrap.y = item.y;
                wrap.alpha = 0;
                wrap.scale.set(0.7);
                (specialFlyLayer || app.stage).addChild(wrap);
                item.gfx = wrap;
                item.special = { startX: item.x, startY: item.y };
                item.specialTextNode = t;
                item.specialStyle = style;       // для замера ширины слова при отсоединении
                item.specialFontSize = fontSize;
            } else {
                t.x = item.x;
                t.y = item.y;
                t.alpha = 0;
                t.scale.set(0.8);
                floatLayer.addChild(t);
                item.gfx = t;
            }
        }
        
        const elapsed = now - item.startTime;

        // Спец-надписи (СУПЕР, МЕГА, …): без плашки — всплывают и улетают к
        // индикатору комбо на панели, уменьшаясь по ходу.
        if (item.type === 'special') {
            const done = updateSpecialText(item, elapsed);
            if (done) {
                if (item.gfx.parent) item.gfx.parent.removeChild(item.gfx);
                item.gfx.destroy({ children: true });
                textQueue.splice(i, 1);
            }
            continue;
        }

        const t = Math.min(elapsed / item.duration, 1);

        // Надпись убираем, когда она полностью растворилась.
        // У спецнадписей fadeDuration сокращается с числом показов, поэтому
        // они исчезают раньше, но «поп» и движение остаются прежними.
        if (elapsed >= item.fadeStart + item.fadeDuration) {
            if (item.gfx.parent) item.gfx.parent.removeChild(item.gfx);
            item.gfx.destroy({ children: true });
            textQueue.splice(i, 1);
            continue;
        }
        
        // Анимация: быстрый "поп" (первые 20% времени), потом плавное уменьшение
        let scale;
        if (t < 0.2) {
            scale = 0.8 + (1.3 - 0.8) * (t / 0.2);
        } else {
            const localT = (t - 0.2) / 0.8;
            scale = 1.3 - 0.3 * localT;
        }
        item.gfx.scale.set(scale);
        
        // Смещение для bonus
        if (item.type === 'bonus') {
            item.gfx.x = item.x + item.offsetX * t;
            item.gfx.y = item.y + item.offsetY * t;
        }
        
        // Прозрачность: держим полностью видимой, затем растворяем
        if (elapsed <= item.fadeStart) {
            item.gfx.alpha = 1;
        } else {
            item.gfx.alpha = Math.max(0, 1 - (elapsed - item.fadeStart) / item.fadeDuration);
        }
    }
}

// ---------- ОБНОВЛЕНИЕ ЭФФЕКТОВ ----------
function updateDying() {
    const now = animNow();
    for (let i = dying.length - 1; i >= 0; i--) {
        const d = dying[i];
        const t = (now - d.startTime) / d.life;
        if (t >= 1) {
            effectsLayer.removeChild(d.gfx);
            d.gfx.destroy();
            dying.splice(i, 1);
            continue;
        }
        if (d.isFlash) {
            // Вспышка-блик: короткая задержка → быстрый набор яркости → угасание
            const elapsed = now - d.startTime;
            const delay = d.delay || 0;
            if (elapsed <= delay) {
                d.gfx.alpha = 0;
            } else {
                const ft = elapsed - delay;
                if (ft <= FLASH_RISE_MS) {
                    const u = ft / FLASH_RISE_MS;
                    d.gfx.alpha = FLASH_PEAK_ALPHA * (1 - Math.pow(1 - u, 3));
                } else {
                    const fadeMs = Math.max(1, d.life - delay - FLASH_RISE_MS);
                    d.gfx.alpha = FLASH_PEAK_ALPHA * Math.max(0, 1 - (ft - FLASH_RISE_MS) / fadeMs);
                }
            }
            continue;
        }
        const e = 1 - Math.pow(1 - t, 3);
        d.gfx.rotation = d.rotationDir * e * Math.PI * 0.5;
        const s = 1 - e * 0.85;
        d.gfx.scale.x = s;
        d.gfx.scale.y = s;
        d.gfx.alpha = t < 0.5 ? 1 : 1 - (t - 0.5) * 2;
    }
}

function updateFloaters() {
    // Отложенные на время паузы числа запускаем сразу после продолжения
    if (pendingFloats.length && !isAnimPaused()) {
        const list = pendingFloats.splice(0);
        for (const p of list) {
            floatText(p.x, p.y, p.text, p.color, p.sizeScale, p.riseScale, p.icon);
        }
    }

    const now = animNow();
    for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i];
        const t = (now - f.startTime) / f.life;
        if (t >= 1) {
            floatLayer.removeChild(f.gfx);
            disposeFloater(f.gfx);
            floaters.splice(i, 1);
            continue;
        }

        const e = 1 - Math.pow(1 - t, 2);
        f.gfx.y = Math.max(f.topLimit, f.startY - f.riseDist * e);

        const elapsed = now - f.startTime;
        let s;
        if (elapsed < 150) s = 0.6 + (1.15 - 0.6) * (elapsed / 150);
        else s = 1.15 - 0.15 * Math.min((elapsed - 150) / 250, 1);
        f.gfx.scale.set(s);

        if (t < 0.55) f.gfx.alpha = 1;
        else f.gfx.alpha = 1 - (t - 0.55) / 0.45;
    }
}

function updateShake() {
    if (!shakeInitialized || shakeEndTime === 0) return;
    if (isAnimPaused()) return;               // на паузе сцена стоит ровно
    if (animNow() < shakeEndTime) {
        app.stage.x = shakeBase.x + (Math.random() - 0.5) * shakeIntensity;
        app.stage.y = shakeBase.y + (Math.random() - 0.5) * shakeIntensity;
    } else {
        app.stage.x = shakeBase.x;
        app.stage.y = shakeBase.y;
        shakeIntensity = 0;
        shakeEndTime = 0;
    }
}

function updateFlashes() {
    const now = animNow();
    for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        const t = (now - f.startTime) / f.life;
        if (t >= 1) {
            effectsLayer.removeChild(f.gfx);
            f.gfx.destroy();
            flashes.splice(i, 1);
            continue;
        }
        f.gfx.alpha = 1 - t;
    }
}

export function initEffects() {
    app.ticker.add(updateDying);
    app.ticker.add(updateFloaters);
    app.ticker.add(updateTextQueue);
    app.ticker.add(updateShake);
    app.ticker.add(updateFlashes);
    app.ticker.add(updateExtras);
    app.ticker.add(updateFx);     // лучи, свечение, кольца, искры, конфетти, виньетка
}