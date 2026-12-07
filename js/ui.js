import { Container, Text, Graphics, FillGradient } from '../libs/pixi.min.mjs';
import { app, floatLayer } from './render.js';
import { getLayout } from './layout.js';
import { getCurrentTheme } from './theme.js';
import { getTotalScore, getBestScore, getHasHammer, getComboLines, SPECIAL_REWARDS } from './core.js';
import { makeIconSprite, setSpecialFlyTargetGetter, setSpecialFlyLayer } from './effects.js';
import {
    SCORE_GAIN_FONT,
    SCORE_GAIN_ICON,
    SCORE_GAIN_GAP,
    SCORE_GAIN_SLIDE,
    SCORE_GAIN_LIFE,
    SCORE_GAIN_MAX,
    getScoreGainSpot,
    getScoreGainFrame,
} from './score_gain.js';
import { animNow, isAnimPaused, pauseAnimations, resumeAnimations } from './anim_clock.js';
import { isPrizeVisualActive } from './prize_visual.js';
import { isFloraVisualActive } from './prize_flora_visual.js';
import { isVolcanoVisualActive } from './prize_volcano_visual.js';

export const uiLayer = new Container();

let scoreText = null;
let bestText = null;
let hammerIcon = null;
let panelBg = null;
let comboText = null;
let comboLabel = '';
let comboTween = null;
let gameOverLayer = null;
let gameOverCallback = null;
let rescueCallback = null;

// --- Новый рекорд ---
let recordStar = null;
let recordHighlightEnd = 0;
let recordTween = null;
let recordLayer = null;        // попап «Новый рекорд» с кнопкой ОК
let recordPopupTween = 0;      // время старта анимации появления попапа

let displayScore = 0;
let targetDisplayScore = 0;
let uiTickerAdded = false;

// --- Стартовый попап «Несгораемая сумма» ---
let startBonusLayer = null;
let startBonusBox = null;
let startBonusValue = null;
let startBonusButton = null;
let startBonusState = null;      // { amount, onApply, applied }
let startBonusCount = null;      // рост числа в попапе
let startBonusEnterStart = 0;    // анимация появления
let startBonusHideStart = 0;     // анимация скрытия
let startBonusHideFromAlpha = 1; // альфа в момент нажатия «СТАРТ»
let startBonusHideFromScale = 1; // масштаб в момент нажатия «СТАРТ»
let startBonusFlight = null;     // «перелёт» числа в счёт

// --- Метка «+N 👍» рядом со счётом (поясняет всплывающее число над фигурой) ---
let scoreGainLabels = [];        // живые метки: { node, startX, startY, toX, toY, slide, startTime }
let hudPanelRect = null;         // геометрия верхней HUD-панели для привязки метки

// --- Попап входа в призовую игру ---
let prizeIntroLayer = null;
let prizeIntroState = null;       // { onOk, visible }
let prizeIntroStart = 0;          // время старта анимации появления

// --- Попап суперприза призовой игры ---
let superPrizeLayer = null;
let superPrizeState = null;      // { amount, onOk, visible }
let superPrizePopupStart = 0;    // время старта анимации появления

// --- Палитра HUD: тёмный оттенок цвета игрового поля + золотая отделка ---
// Цвета карточки выводятся из theme.boardBg (у каждой темы свой тон),
// буквы — белые с падающей тенью.
function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: h * 60, s, l };
}

function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return (
        (Math.round((r + m) * 255) << 16) |
        (Math.round((g + m) * 255) << 8) |
        Math.round((b + m) * 255)
    );
}

function luminance(color) {
    const ch = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff].map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function buildHudPalette() {
    // Вулканическая призовая игра: тёмно-багровая панель с огненной отделкой.
    if (isVolcanoVisualActive()) {
        return {
            top: 0x5A1206,
            bottom: 0x2A0603,
            rim: 0xFF7A00,
            inner: 0xFFB000,
            gold: 0xFFB000,
            text: 0xFFFFFF,
            textSoft: 0xFFD9A0,
            glow: 0xFF6A00,
            shadow: 0x1A0402,
            shadowAlpha: 0.6,
            lightPanel: false,
            glossAlpha: 0.14,
            topEdgeAlpha: 0.4,
            innerAlpha: 0.34,
            goldEdgeAlpha: 0.65,
            glowAlpha: 0.22,
        };
    }

    // Цветочная призовая игра: зелёно-золотая «луговая» панель.
    if (isFloraVisualActive()) {
        return {
            top: 0x3E8E41,
            bottom: 0x25562A,
            rim: 0xFFE45C,
            inner: 0xFFF3B0,
            gold: 0xFFD24A,
            text: 0xFFFFFF,
            textSoft: 0xEAF8D0,
            glow: 0xCDEE8A,
            shadow: 0x15301A,
            shadowAlpha: 0.6,
            lightPanel: false,
            glossAlpha: 0.14,
            topEdgeAlpha: 0.4,
            innerAlpha: 0.34,
            goldEdgeAlpha: 0.65,
            glowAlpha: 0.22,
        };
    }

    // Призовая игра: праздничная фиолетово-золотая панель вместо обычной.
    if (isPrizeVisualActive()) {
        return {
            top: 0x5B1E86,
            bottom: 0x2A0F4A,
            rim: 0xFFC93C,
            inner: 0xFFE28A,
            gold: 0xFFD24A,
            text: 0xFFFFFF,
            textSoft: 0xFFE9A8,
            glow: 0xFFD766,
            shadow: 0x1A0730,
            shadowAlpha: 0.6,
            lightPanel: false,
            glossAlpha: 0.14,
            topEdgeAlpha: 0.4,
            innerAlpha: 0.34,
            goldEdgeAlpha: 0.65,
            glowAlpha: 0.22,
        };
    }

    const theme = getCurrentTheme();

    let pal;
    if (theme.ui) {
        // Тема задаёт свою палитру панели (сейчас — светлая «песочная»)
        pal = { ...theme.ui };
    } else {
        // Тема без своей палитры: тёмная карточка в тон цвета поля
        const boardBg = theme.boardBg || 0xE8DCC0;
        const hsl = rgbToHsl((boardBg >> 16) & 0xff, (boardBg >> 8) & 0xff, boardBg & 0xff);
        const base = Math.min(0.34, Math.max(0.26, hsl.l * 0.40));
        const sat = Math.min(0.45, Math.max(0.14, hsl.s * 0.45 + 0.03));
        pal = {
            panelTop: hslToRgb(hsl.h, sat, base + 0.04),
            panelBottom: hslToRgb(hsl.h, sat, base - 0.06),
            rim: 0xE0B457,
            inner: 0xF0C56A,
            gold: 0xFFC64B,
            text: 0xFFFFFF,
            glow: 0xFFD766,
            shadow: 0x000000,
            shadowAlpha: 0.55,
        };
    }

    // На светлой карточке блики, кромки и свечение должны быть заметнее
    const light = luminance(pal.panelTop) > 0.45;

    return {
        top: pal.panelTop,
        bottom: pal.panelBottom,
        rim: pal.rim,
        inner: pal.inner,
        gold: pal.gold,
        text: pal.text,
        textSoft: pal.text,
        glow: pal.glow,
        shadow: pal.shadow,
        shadowAlpha: pal.shadowAlpha || 0.55,
        lightPanel: light,
        glossAlpha: light ? 0.24 : 0.07,
        topEdgeAlpha: light ? 0.55 : 0.22,
        innerAlpha: light ? 0.3 : 0.22,
        goldEdgeAlpha: light ? 0.5 : 0.4,
        glowAlpha: light ? 0.2 : 0.1,
    };
}

let HUD = buildHudPalette();

// Единая падающая тень для белых букв HUD
function hudTextShadow(blur = 2.5, distance = 1.5) {
    return {
        color: HUD.shadow,
        alpha: HUD.shadowAlpha,
        blur,
        distance,
        angle: Math.PI / 2,
    };
}

// Осветлить/затемнить цвет (factor > 1 — светлее, < 1 — темнее)
function scaleColor(color, factor) {
    const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
    const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
    const b = Math.min(255, Math.round((color & 0xff) * factor));
    return (r << 16) | (g << 8) | b;
}

// Цвет текста, контрастный к заливке кнопки
function contrastTextColor(color) {
    return luminance(color) > 0.36 ? HUD.shadow : 0xFFFFFF;
}

// Тень для текста на кнопке: светлая на тёмной заливке, тёмная на светлой
function buttonTextShadow(color) {
    const darkText = contrastTextColor(color) === HUD.shadow;
    return {
        color: darkText ? 0xFFFFFF : 0x000000,
        alpha: 0.28,
        blur: 2,
        distance: 1,
        angle: Math.PI / 4,
    };
}

// Панель в стиле верхнего HUD: мягкая тень, градиент, «стеклянный» блик,
// внутренняя рамка и световые кромки. Используется в попапах и геймовере.
function drawHudPanel(parent, x, y, w, h, radius) {
    // Мягкая тень: три слоя с убывающей альфой
    for (let i = 3; i >= 1; i--) {
        const sh = new Graphics();
        sh.roundRect(x, y + i * 1.8, w + i * 0.6, h, radius + i * 0.6);
        sh.fill({ color: 0x000000, alpha: 0.09 });
        parent.addChild(sh);
    }

    // Тело панели: вертикальный градиент + кант
    const body = new Graphics();
    const gradient = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
            { offset: 0, color: HUD.top },
            { offset: 1, color: HUD.bottom },
        ],
        textureSpace: 'local',
    });
    body.roundRect(x, y, w, h, radius);
    body.fill(gradient);
    body.stroke({ color: HUD.rim, width: 2.5, alpha: 0.8 });
    parent.addChild(body);

    // Диагональный блик «стекла» — как у верхней панели
    const gloss = new Graphics();
    gloss.poly([
        x + w * 0.13, y + h - radius * 0.75,
        x + w * 0.23, y + radius * 0.75,
        x + w * 0.41, y + radius * 0.75,
        x + w * 0.31, y + h - radius * 0.75,
    ]);
    gloss.fill({ color: 0xFFFFFF, alpha: HUD.glossAlpha });
    parent.addChild(gloss);

    // Внутренняя рамка
    const inner = new Graphics();
    inner.roundRect(x + 4, y + 4, w - 8, h - 8, Math.max(2, radius - 4));
    inner.stroke({ color: HUD.inner, width: 1, alpha: HUD.innerAlpha });
    parent.addChild(inner);

    // Светлая кромка сверху
    const topEdge = new Graphics();
    topEdge.moveTo(x + radius, y + 3);
    topEdge.lineTo(x + w - radius, y + 3);
    topEdge.stroke({ color: 0xFFFFFF, width: 1.5, alpha: HUD.topEdgeAlpha });
    parent.addChild(topEdge);

    // Цветная линия по нижней кромке
    const bottomEdge = new Graphics();
    bottomEdge.moveTo(x + radius * 0.9, y + h - 2.5);
    bottomEdge.lineTo(x + w - radius * 0.9, y + h - 2.5);
    bottomEdge.stroke({ color: HUD.rim, width: 1.5, alpha: HUD.goldEdgeAlpha });
    parent.addChild(bottomEdge);

    return body;
}

// Кнопка в стиле HUD: скруглённая «таблетка» с градиентом, кантом,
// верхним бликом и мягкой тенью. Возвращает контейнер для текста/иконки.
function makeHudButton(parent, x, y, w, h, baseColor) {
    const radius = h / 2;
    const btn = new Container();
    btn.x = x;
    btn.y = y;

    const shadow = new Graphics();
    shadow.roundRect(-w / 2 + 2, -h / 2 + 3.5, w, h, radius);
    shadow.fill({ color: 0x000000, alpha: 0.16 });
    btn.addChild(shadow);

    const body = new Graphics();
    const gradient = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
            { offset: 0, color: scaleColor(baseColor, 1.16) },
            { offset: 1, color: scaleColor(baseColor, 0.8) },
        ],
        textureSpace: 'local',
    });
    body.roundRect(-w / 2, -h / 2, w, h, radius);
    body.fill(gradient);
    body.stroke({ color: scaleColor(baseColor, 0.62), width: 2, alpha: 0.9 });
    btn.addChild(body);

    // Верхний блик
    const gloss = new Graphics();
    gloss.roundRect(-w / 2 + h * 0.18, -h / 2 + h * 0.16, w - h * 0.36, h * 0.3, h * 0.15);
    gloss.fill({ color: 0xFFFFFF, alpha: 0.16 });
    btn.addChild(gloss);

    parent.addChild(btn);
    return btn;
}

// --- Иконка «щит» для несгораемой суммы ---
function shieldPoints(x, y, size) {
    const w = size * 0.84;
    const h = size;
    return [
        x, y - h * 0.5,
        x + w * 0.5, y - h * 0.3,
        x + w * 0.5, y + h * 0.1,
        x + w * 0.28, y + h * 0.36,
        x, y + h * 0.5,
        x - w * 0.28, y + h * 0.36,
        x - w * 0.5, y + h * 0.1,
        x - w * 0.5, y - h * 0.3,
    ];
}

function drawShieldPath(g, x, y, size, color, alpha = 1) {
    g.poly(shieldPoints(x, y, size));
    g.closePath();
    g.fill({ color, alpha });
}

function drawShieldIcon(parent, x, y, size) {
    // мягкая тень
    const shadow = new Graphics();
    drawShieldPath(shadow, x, y + size * 0.09, size, 0x000000, 0.22);
    parent.addChild(shadow);

    // светлая окантовка
    const rim = new Graphics();
    drawShieldPath(rim, x, y, size * 1.08, scaleColor(HUD.gold, 1.35), 0.9);
    parent.addChild(rim);

    // золотой щит
    const shield = new Graphics();
    drawShieldPath(shield, x, y, size, HUD.gold);
    parent.addChild(shield);

    // галочка
    const check = new Graphics();
    check.moveTo(x - size * 0.16, y + size * 0.02);
    check.lineTo(x - size * 0.02, y + size * 0.17);
    check.lineTo(x + size * 0.2, y - size * 0.12);
    check.stroke({ color: contrastTextColor(HUD.gold), width: Math.max(2, size * 0.1), join: 'round' });
    parent.addChild(check);
}

let hudGlow = null;

// --- Всплеск счёта: чем больше очков за ход, тем дольше крутится счётчик
// и тем сильнее «раздувается» число. Градации от десятков до тысяч.
let scoreTween = null;
const SCORE_BURSTS = [
    { min: 1500, duration: 1000, peak: 1.32 },
    { min: 800, duration: 820, peak: 1.26 },
    { min: 400, duration: 660, peak: 1.21 },
    { min: 150, duration: 520, peak: 1.16 },
    { min: 60, duration: 400, peak: 1.11 },
    { min: 20, duration: 300, peak: 1.07 },
];
const SCORE_TWEEN_BASE = 200;   // обычный ход, без всплеска

function getScoreBurst(gained) {
    for (const tier of SCORE_BURSTS) {
        if (gained >= tier.min) return tier;
    }
    return null;
}

export function initUI(onRestart, onRescue) {
    const pendingStartBonus = startBonusState;

    // Палитра панели зависит от режима (обычная игра / призовая) — пересобираем
    HUD = buildHudPalette();

    gameOverCallback = onRestart;
    rescueCallback = onRescue;

    // Пересборка UI (например, при resize): убираем летящее число
    if (startBonusFlight) {
        if (startBonusFlight.gfx.parent) {
            startBonusFlight.gfx.parent.removeChild(startBonusFlight.gfx);
        }
        startBonusFlight.gfx.destroy({ children: true });
        startBonusFlight = null;
    }
    startBonusCount = null;
    startBonusEnterStart = 0;
    startBonusHideStart = 0;
    startBonusState = null;

    if (!uiLayer.parent) app.stage.addChild(uiLayer);

    // Пересборка UI (resize): сначала убираем живые метки «+N 👍» у счёта
    clearScoreGainLabels();

    // Страховка: после пересборки сцены анимации не должны остаться на паузе
    resumeAnimations();

    uiLayer.removeChildren();

    buildUI();
    // Всплывающие надписи/числа (в т.ч. «+N 👍») — ПОВЕРХ панели, но под
    // попапами: держим floatLayer внутри uiLayer, сразу над HUD и до попапов.
    uiLayer.addChild(floatLayer);
    buildGameOverScreen();
    buildRecordPopup();
    buildStartBonusPopup();
    buildPrizeIntroPopup();
    buildSuperPrizePopup();

    // Если попап суперприза был открыт (например, resize во время приза) —
    // показываем его заново с той же суммой
    if (superPrizeState && superPrizeState.visible) {
        showSuperPrize(superPrizeState.amount, superPrizeState.onOk);
    }
    if (prizeIntroState && prizeIntroState.visible) {
        showPrizeIntro(prizeIntroState.onOk, { title: prizeIntroState.title, hint: prizeIntroState.hint });
    }

    // Если попап был открыт и сумма ещё не начислена — показываем заново
    if (pendingStartBonus && !pendingStartBonus.applied) {
        showStartBonus(pendingStartBonus.amount, pendingStartBonus.onApply);
    }
    // Если сумма уже начислена — buildUI выставил актуальный счёт

    if (!uiTickerAdded) {
        app.ticker.add(animateUI);
        uiTickerAdded = true;
    }
}

export function animateHammerToPanel() {
    if (!hammerIcon) return;
    const l = getLayout();

    const big = new Container();
    const bigSize = l.cellSize * 3.5;
    const g = new Graphics();
    g.roundRect(bigSize * 0.4, bigSize * 0.3, bigSize * 0.2, bigSize * 0.6, bigSize * 0.1);
    g.fill(0x8B4513);
    g.roundRect(bigSize * 0.1, bigSize * 0.1, bigSize * 0.8, bigSize * 0.3, bigSize * 0.1);
    g.fill(0xffaa00);
    g.roundRect(bigSize * 0.15, bigSize * 0.12, bigSize * 0.7, bigSize * 0.08, bigSize * 0.04);
    g.fill({ color: 0xffffff, alpha: 0.5 });
    big.addChild(g);

    big.pivot.set(bigSize / 2, bigSize / 2);
    big.x = l.screenW / 2;
    big.y = l.screenH / 2;
    big.scale.set(0);
    big.alpha = 0;
    uiLayer.addChild(big);

    const startX = l.screenW / 2;
    const startY = l.screenH / 2;
    const endX = hammerIcon.x;
    const endY = hammerIcon.y;
    const endScale = (l.cellSize * 0.8) / bigSize;

    const t0 = animNow();
    const POP_IN = 120;
    const SETTLE = 100;
    const FLY = 450;
    const BUMP = 80;
    const total = POP_IN + SETTLE + FLY + BUMP;

    const tick = () => {
        const now = animNow();
        const elapsed = now - t0;
        const t = Math.min(elapsed / total, 1);

        if (elapsed < POP_IN) {
            const k = elapsed / POP_IN;
            big.scale.set(1.2 * k);
            big.alpha = k;
            return;
        }
        if (elapsed < POP_IN + SETTLE) {
            const k = (elapsed - POP_IN) / SETTLE;
            big.scale.set(1.2 - 0.2 * k);
            big.alpha = 1;
            return;
        }
        if (elapsed < POP_IN + SETTLE + FLY) {
            const k = (elapsed - POP_IN - SETTLE) / FLY;
            const e = k < 0.5
                ? 2 * k * k
                : 1 - Math.pow(-2 * k + 2, 2) / 2;
            big.x = startX + (endX - startX) * e;
            big.y = startY + (endY - startY) * e;
            big.scale.set(1 + (endScale - 1) * e);
            return;
        }
        const k = (elapsed - POP_IN - SETTLE - FLY) / BUMP;
        const s = endScale * (1 + 0.15 * Math.sin(k * Math.PI));
        big.scale.set(s);

        if (t >= 1) {
            uiLayer.removeChild(big);
            big.destroy({ children: true });
            app.ticker.remove(tick);
        }
    };

    app.ticker.add(tick);
}

function buildUI() {
    const l = getLayout();
    HUD = buildHudPalette();   // цвет поля мог смениться вместе с темой

    // --- Панель HUD: «тёмное стекло» с золотой отделкой ---
    const panelMargin = l.cellSize * 0.4;
    const panelH = l.cellSize * 2.0;
    const panelY = panelMargin;
    const panelX = l.boardX - panelMargin;
    const panelW = l.boardPixelSize + panelMargin * 2;
    const radius = panelH * 0.3;

    // Запоминаем геометрию панели: к ней привязывается метка «+N 👍» у счёта
    hudPanelRect = { x: panelX, y: panelY, w: panelW, h: panelH };

    // Мягкая тень: три слоя с убывающей альфой
    for (let i = 3; i >= 1; i--) {
        const sh = new Graphics();
        sh.roundRect(panelX, panelY + i * 1.8, panelW + i * 0.6, panelH, radius + i * 0.6);
        sh.fill({ color: 0x000000, alpha: 0.09 });
        uiLayer.addChild(sh);
    }

    // Тело панели: вертикальный градиент + тёмный кант
    panelBg = new Graphics();
    const bodyGradient = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
            { offset: 0, color: HUD.top },
            { offset: 1, color: HUD.bottom },
        ],
        textureSpace: 'local',
    });
    panelBg.roundRect(panelX, panelY, panelW, panelH, radius);
    panelBg.fill(bodyGradient);
    panelBg.stroke({ color: HUD.rim, width: 2.5, alpha: 0.8 });
    uiLayer.addChild(panelBg);

    // Диагональный блик «стекла» — держим внутри скруглений, маска не нужна
    const gloss = new Graphics();
    gloss.poly([
        panelX + panelW * 0.13, panelY + panelH - radius * 0.75,
        panelX + panelW * 0.23, panelY + radius * 0.75,
        panelX + panelW * 0.41, panelY + radius * 0.75,
        panelX + panelW * 0.31, panelY + panelH - radius * 0.75,
    ]);
    gloss.fill({ color: 0xFFFFFF, alpha: HUD.glossAlpha });
    uiLayer.addChild(gloss);

    // Внутренняя золотая рамка
    const innerFrame = new Graphics();
    innerFrame.roundRect(panelX + 4, panelY + 4, panelW - 8, panelH - 8, radius - 4);
    innerFrame.stroke({ color: HUD.inner, width: 1, alpha: HUD.innerAlpha });
    uiLayer.addChild(innerFrame);

    // Световая кромка сверху
    const topEdge = new Graphics();
    topEdge.moveTo(panelX + radius, panelY + 3);
    topEdge.lineTo(panelX + panelW - radius, panelY + 3);
    topEdge.stroke({ color: 0xFFFFFF, width: 1.5, alpha: HUD.topEdgeAlpha });
    uiLayer.addChild(topEdge);

    // Золотая линия по нижней кромке
    const goldEdge = new Graphics();
    goldEdge.moveTo(panelX + radius * 0.9, panelY + panelH - 2.5);
    goldEdge.lineTo(panelX + panelW - radius * 0.9, panelY + panelH - 2.5);
    // Синяя линия по нижней кромке (в тон рамке)
    goldEdge.stroke({ color: HUD.rim, width: 1.5, alpha: HUD.goldEdgeAlpha });
    uiLayer.addChild(goldEdge);

    // Мягкое свечение под счётом (медленно «дышит» в animateUI)
    hudGlow = new Graphics();
    hudGlow.circle(panelX + panelW / 2, panelY + panelH * 0.58, l.cellSize * 0.8);
    hudGlow.fill({ color: HUD.glow, alpha: HUD.glowAlpha });
    hudGlow.circle(panelX + panelW / 2, panelY + panelH * 0.58, l.cellSize * 0.5);
    hudGlow.fill({ color: HUD.glow, alpha: HUD.glowAlpha * 0.7 });
    uiLayer.addChild(hudGlow);

    // Левая колонка: подпись + рекорд
    const leftX = panelX + l.cellSize * 0.45;

    const bestLabel = new Text({
        text: 'РЕКОРД',
        style: {
            fontFamily: 'Pacifico',
            fontSize: l.cellSize * 0.22,
            fill: HUD.textSoft,
            align: 'left',
            letterSpacing: 2,
            dropShadow: hudTextShadow(2, 1.5),
        },
    });
    bestLabel.alpha = 1;
    bestLabel.anchor.set(0, 0.5);
    bestLabel.x = leftX;
    bestLabel.y = panelY + l.cellSize * 0.52;
    uiLayer.addChild(bestLabel);

    bestText = new Text({
        text: String(getBestScore()),
        style: {
            fontFamily: 'Pacifico',
            fontSize: l.cellSize * 0.36,
            fill: HUD.text,
            align: 'left',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 1.5),
        },
    });
    bestText.anchor.set(0, 0.5);
    bestText.x = leftX;
    bestText.y = panelY + l.cellSize * 0.95;
    uiLayer.addChild(bestText);

    // Центр: подпись «СЧЁТ» + крупное число с золотым ореолом
    const scoreLabel = new Text({
        text: 'СЧЁТ',
        style: {
            fontFamily: 'Pacifico',
            fontSize: l.cellSize * 0.2,
            fill: HUD.textSoft,
            align: 'center',
            letterSpacing: 3,
            dropShadow: hudTextShadow(2, 1.5),
        },
    });
    scoreLabel.alpha = 1;
    scoreLabel.anchor.set(0.5, 0.5);
    scoreLabel.x = panelX + panelW / 2;
    scoreLabel.y = panelY + l.cellSize * 0.42;
    uiLayer.addChild(scoreLabel);

    scoreText = new Text({
        text: '0',
        style: {
            fontFamily: 'Pacifico',
            fontSize: l.cellSize * 0.95,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 2),
        },
    });
    scoreText.anchor.set(0.5, 0.5);
    scoreText.x = panelX + panelW / 2;
    scoreText.y = panelY + panelH * 0.58;
    uiLayer.addChild(scoreText);

    // Звезда нового рекорда (скрыта по умолчанию)
    recordStar = new Text({
        text: '★',
        style: {
            fontFamily: 'Pacifico',
            fontSize: l.cellSize * 0.35,
            fill: HUD.gold,
            align: 'left',
            dropShadow: hudTextShadow(2, 1),
        },
    });
    recordStar.anchor.set(0, 0.5);
    recordStar.visible = false;
    uiLayer.addChild(recordStar);

    // Иконка молотка (слева под рекордом)
    hammerIcon = new Container();
    const iconSize = l.cellSize * 0.8;

    const hg = new Graphics();
    hg.roundRect(iconSize * 0.4, iconSize * 0.3, iconSize * 0.2, iconSize * 0.6, iconSize * 0.1);
    hg.fill(0x8B4513);
    hg.roundRect(iconSize * 0.1, iconSize * 0.1, iconSize * 0.8, iconSize * 0.3, iconSize * 0.1);
    hg.fill(0xffaa00);
    hg.roundRect(iconSize * 0.15, iconSize * 0.12, iconSize * 0.7, iconSize * 0.08, iconSize * 0.04);
    hg.fill({ color: 0xffffff, alpha: 0.5 });

    hammerIcon.addChild(hg);

    hammerIcon.x = leftX + iconSize * 0.5;
    hammerIcon.y = panelY + l.cellSize * 1.55;
    hammerIcon.pivot.set(iconSize * 0.5, iconSize * 0.5);
    hammerIcon.alpha = 0;
    uiLayer.addChild(hammerIcon);

    // Индикатор комбо (справа в панели) — уменьшенный шрифт + ограничение ширины
    comboText = new Text({
        text: '',
        style: {
            fontFamily: 'Pacifico',
            fontSize: l.cellSize * 0.4,
            fill: HUD.text,
            align: 'right',
            dropShadow: hudTextShadow(2.5, 1.5),
        },
    });
    comboText.anchor.set(1, 0.5);
    comboText.x = panelX + panelW - l.cellSize * 0.3;
    comboText.y = panelY + panelH / 2;
    comboText.visible = false;
    comboText._maxWidth = panelW * 0.32;
    comboText._fitScale = 1;
    uiLayer.addChild(comboText);
    setSpecialFlyTargetGetter(getComboFlyTarget);
    setSpecialFlyLayer(floatLayer);

    comboLabel = '';
    comboTween = null;

    displayScore = getTotalScore();
    targetDisplayScore = getTotalScore();
    scoreTween = null;
    scoreText.text = String(Math.round(displayScore));
    scoreText.scale.set(1);
    bestText.text = String(getBestScore());

    // Дети uiLayer уже отцеплены в initUI — ссылки на старые метки не нужны
    scoreGainLabels = [];
}

function buildGameOverScreen() {
    const l = getLayout();

    gameOverLayer = new Container();
    gameOverLayer.visible = false;

    const fieldCenterX = l.boardX + l.boardPixelSize / 2;
    const fieldWidth = l.boardPixelSize;
    const fieldCenterY = l.boardY + l.boardPixelSize / 2;

    const overlay = new Graphics();
    overlay.rect(0, 0, l.screenW, l.screenH);
    overlay.fill({ color: 0x1a1a2e, alpha: 0.85 });
    gameOverLayer.addChild(overlay);

    // Панель в стиле верхнего HUD: градиент, отделка и «стеклянный» блик
    const panelW = fieldWidth * 0.86;
    const panelH = fieldWidth * 0.98;
    const panelRadius = panelH * 0.16;
    const panelX = fieldCenterX - panelW / 2;
    const panelY = fieldCenterY - panelH / 2;

    drawHudPanel(gameOverLayer, panelX, panelY, panelW, panelH, panelRadius);

    // Мягкое свечение под счётом — как у числа в верхней панели
    const scoreGlowY = fieldCenterY + panelH * 0.07;
    const scoreGlow = new Graphics();
    scoreGlow.circle(fieldCenterX, scoreGlowY, panelW * 0.15);
    scoreGlow.fill({ color: HUD.glow, alpha: HUD.glowAlpha });
    scoreGlow.circle(fieldCenterX, scoreGlowY, panelW * 0.095);
    scoreGlow.fill({ color: HUD.glow, alpha: HUD.glowAlpha * 0.7 });
    gameOverLayer.addChild(scoreGlow);

    const title = new Text({
        text: 'ОЙ!',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.13,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(4, 2),
        },
    });
    title.anchor.set(0.5);
    title.x = fieldCenterX;
    title.y = fieldCenterY - panelH * 0.34;
    gameOverLayer.addChild(title);

    const subtitle = new Text({
        text: 'Места больше нет',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.045,
            fill: HUD.textSoft,
            align: 'center',
            dropShadow: hudTextShadow(2, 1),
        },
    });
    subtitle.anchor.set(0.5);
    subtitle.x = fieldCenterX;
    subtitle.y = fieldCenterY - panelH * 0.22;
    gameOverLayer.addChild(subtitle);

    const scoreLabel = new Text({
        text: 'ВАШ СЧЁТ',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.033,
            fill: HUD.textSoft,
            align: 'center',
            letterSpacing: 2,
            dropShadow: hudTextShadow(2, 1),
        },
    });
    scoreLabel.anchor.set(0.5);
    scoreLabel.x = fieldCenterX;
    scoreLabel.y = fieldCenterY - panelH * 0.07;
    gameOverLayer.addChild(scoreLabel);

    const scoreValue = new Text({
        text: '0',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.12,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 2),
        },
    });
    scoreValue.anchor.set(0.5);
    scoreValue.x = fieldCenterX;
    scoreValue.y = scoreGlowY;
    gameOverLayer.addChild(scoreValue);
    gameOverLayer._scoreValue = scoreValue;

    const btnH = fieldWidth * 0.105;
    const btnW = panelW * 0.78;

    // Основная кнопка — в цвет канта панели
    const btn = makeHudButton(
        gameOverLayer,
        fieldCenterX,
        fieldCenterY + panelH * 0.24,
        btnW,
        btnH,
        HUD.rim
    );

    const btnText = new Text({
        text: 'ИГРАТЬ СНОВА',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.42,
            fill: contrastTextColor(HUD.rim),
            align: 'center',
            fontWeight: 'bold',
            dropShadow: buttonTextShadow(HUD.rim),
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        if (gameOverCallback) gameOverCallback();
    });

    // Кнопка спасения — золотой акцент, как звезда рекорда
    const rescueBtn = makeHudButton(
        gameOverLayer,
        fieldCenterX,
        fieldCenterY + panelH * 0.375,
        btnW,
        btnH,
        HUD.gold
    );

    const rescueTextColor = contrastTextColor(HUD.gold);
    const iconSize = btnH * 0.4;
    const iconX = -btnW / 2 + btnH * 0.6;
    const playIcon = new Graphics();
    playIcon.moveTo(iconX, -iconSize / 2);
    playIcon.lineTo(iconX + iconSize, 0);
    playIcon.lineTo(iconX, iconSize / 2);
    playIcon.fill(rescueTextColor);
    rescueBtn.addChild(playIcon);

    const rescueText = new Text({
        text: 'ПОЛУЧИТЬ МОЛОТОК',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.3,
            fill: rescueTextColor,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: buttonTextShadow(HUD.gold),
        },
    });
    rescueText.anchor.set(0.5);
    rescueText.x = iconSize * 0.8;
    rescueBtn.addChild(rescueText);

    rescueBtn.eventMode = 'static';
    rescueBtn.cursor = 'pointer';
    rescueBtn.on('pointerdown', (e) => e.stopPropagation());
    rescueBtn.on('pointerup', (e) => {
        e.stopPropagation();
        if (rescueCallback) rescueCallback();
    });

    const rescueHint = new Text({
        text: 'Доступно один раз',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.03,
            fill: HUD.textSoft,
            align: 'center',
            dropShadow: hudTextShadow(1.5, 1),
        },
    });
    rescueHint.anchor.set(0.5);
    rescueHint.x = fieldCenterX;
    rescueHint.y = fieldCenterY + panelH * 0.465;
    gameOverLayer.addChild(rescueHint);

    gameOverLayer._rescueBtn = rescueBtn;
    gameOverLayer._rescueHint = rescueHint;

    uiLayer.addChild(gameOverLayer);
}

// Попап «Новый рекорд» — модальное окно с кнопкой ОК
function buildRecordPopup() {
    const l = getLayout();

    recordLayer = new Container();
    recordLayer.visible = false;

    const cx = l.boardX + l.boardPixelSize / 2;
    const cy = l.boardY + l.boardPixelSize / 2;
    const fieldWidth = l.boardPixelSize;

    const overlay = new Graphics();
    overlay.rect(0, 0, l.screenW, l.screenH);
    overlay.fill({ color: 0x1a1a2e, alpha: 0.75 });
    recordLayer.addChild(overlay);

    // Всё содержимое — в отдельном контейнере, чтобы анимировать появление
    // масштабированием вокруг центра панели
    const box = new Container();
    box.x = cx;
    box.y = cy;
    recordLayer.addChild(box);

    const panelW = fieldWidth * 0.82;
    const panelH = fieldWidth * 0.72;
    const radius = panelH * 0.16;

    // Панель в стиле верхнего HUD
    drawHudPanel(box, -panelW / 2, -panelH / 2, panelW, panelH, radius);

    // Свечение за значением рекорда — как у счёта в верхней панели
    const valueY = panelH * 0.17;
    const glow = new Graphics();
    glow.circle(0, valueY, panelW * 0.16);
    glow.fill({ color: HUD.glow, alpha: HUD.glowAlpha });
    glow.circle(0, valueY, panelW * 0.1);
    glow.fill({ color: HUD.glow, alpha: HUD.glowAlpha * 0.7 });
    box.addChild(glow);

    const star = new Text({
        text: '★',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.11,
            fill: HUD.gold,
            align: 'center',
            dropShadow: hudTextShadow(2, 1),
        },
    });
    star.anchor.set(0.5);
    star.y = -panelH * 0.3;
    box.addChild(star);

    const title = new Text({
        text: 'НОВЫЙ РЕКОРД!',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.075,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 1.5),
        },
    });
    title.anchor.set(0.5);
    title.y = -panelH * 0.13;
    box.addChild(title);

    const label = new Text({
        text: 'ВАШ РЕКОРД',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.035,
            fill: HUD.textSoft,
            align: 'center',
            letterSpacing: 2,
            dropShadow: hudTextShadow(2, 1),
        },
    });
    label.anchor.set(0.5);
    label.y = panelH * 0.02;
    box.addChild(label);

    const value = new Text({
        text: '0',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.13,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 2),
        },
    });
    value.anchor.set(0.5);
    value.y = valueY;
    box.addChild(value);

    const btnW = panelW * 0.5;
    const btnH = fieldWidth * 0.12;
    const btn = makeHudButton(box, 0, panelH * 0.375, btnW, btnH, HUD.rim);

    const btnText = new Text({
        text: 'ОК',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.45,
            fill: contrastTextColor(HUD.rim),
            align: 'center',
            fontWeight: 'bold',
            dropShadow: buttonTextShadow(HUD.rim),
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        hideRecordPopup();
    });

    recordLayer._box = box;
    recordLayer._value = value;

    uiLayer.addChild(recordLayer);
}

// Попап входа в призовую игру — «ПРИЗОВОЙ РЕЖИМ» + ОК.
function buildPrizeIntroPopup() {
    const l = getLayout();
    const cx = l.boardX + l.boardPixelSize / 2;
    const cy = l.boardY + l.boardPixelSize / 2;
    const fieldWidth = l.boardPixelSize;

    prizeIntroLayer = new Container();
    prizeIntroLayer.visible = false;

    const overlay = new Graphics();
    overlay.rect(0, 0, l.screenW, l.screenH);
    overlay.fill({ color: 0x2A0F4A, alpha: 0.84 });
    overlay.eventMode = 'static';
    overlay.on('pointerdown', (e) => e.stopPropagation());
    prizeIntroLayer.addChild(overlay);

    const box = new Container();
    box.x = cx;
    box.y = cy;
    prizeIntroLayer.addChild(box);

    const panelW = fieldWidth * 0.86;
    const panelH = fieldWidth * 0.66;
    const radius = panelH * 0.16;

    drawHudPanel(box, -panelW / 2, -panelH / 2, panelW, panelH, radius);

    // Свечение за заголовком
    const glow = new Graphics();
    glow.circle(0, -panelH * 0.06, panelW * 0.2);
    glow.fill({ color: HUD.glow, alpha: HUD.glowAlpha * 1.2 });
    box.addChild(glow);

    const star = new Text({
        text: '★',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.12,
            fill: HUD.gold,
            align: 'center',
            dropShadow: hudTextShadow(3, 2),
        },
    });
    star.anchor.set(0.5);
    star.y = -panelH * 0.3;
    box.addChild(star);

    const title = new Text({
        text: 'ПРИЗОВОЙ РЕЖИМ',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.062,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 1.5),
        },
    });
    title.anchor.set(0.5);
    title.y = -panelH * 0.1;
    box.addChild(title);

    const hint = new Text({
        text: 'Поле заполнено фигурами.\nУбирайте линии — массив опускается,\nа сверху приезжают новые.',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.036,
            fill: HUD.textSoft,
            align: 'center',
            lineHeight: fieldWidth * 0.052,
            dropShadow: hudTextShadow(2, 1),
        },
    });
    hint.anchor.set(0.5);
    hint.y = panelH * 0.08;
    box.addChild(hint);

    const btnW = panelW * 0.5;
    const btnH = fieldWidth * 0.12;
    const btn = makeHudButton(box, 0, panelH * 0.36, btnW, btnH, HUD.gold);

    const btnText = new Text({
        text: 'ОК',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.45,
            fill: contrastTextColor(HUD.gold),
            align: 'center',
            fontWeight: 'bold',
            dropShadow: buttonTextShadow(HUD.gold),
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        confirmPrizeIntro();
    });

    prizeIntroLayer._box = box;
    prizeIntroLayer._title = title;
    prizeIntroLayer._hint = hint;
    uiLayer.addChild(prizeIntroLayer);
}

const PRIZE_INTRO_DEFAULT_TITLE = 'ПРИЗОВОЙ РЕЖИМ';
const PRIZE_INTRO_DEFAULT_HINT = 'Поле заполнено фигурами.\nУбирайте линии — массив опускается,\nа сверху приезжают новые.';

export function showPrizeIntro(onOk, options = {}) {
    prizeIntroState = {
        onOk: onOk || null,
        visible: true,
        title: options.title || PRIZE_INTRO_DEFAULT_TITLE,
        hint: options.hint || PRIZE_INTRO_DEFAULT_HINT,
    };
    if (!prizeIntroLayer) return;

    if (prizeIntroLayer._title) prizeIntroLayer._title.text = prizeIntroState.title;
    if (prizeIntroLayer._hint) prizeIntroLayer._hint.text = prizeIntroState.hint;

    prizeIntroLayer.visible = true;
    prizeIntroLayer.alpha = 0;
    prizeIntroLayer._box.scale.set(0.85);
    prizeIntroStart = performance.now();
}

export function hidePrizeIntro() {
    if (prizeIntroState) prizeIntroState.visible = false;
    if (!prizeIntroLayer) return;
    prizeIntroLayer.visible = false;
    prizeIntroLayer.alpha = 1;
    if (prizeIntroLayer._box) prizeIntroLayer._box.scale.set(1);
    prizeIntroStart = 0;
}

export function isPrizeIntroVisible() {
    return !!(prizeIntroLayer && prizeIntroLayer.visible);
}

function confirmPrizeIntro() {
    const cb = prizeIntroState ? prizeIntroState.onOk : null;
    hidePrizeIntro();
    if (cb) cb();
}

// Попап суперприза призовой игры — «Поздравляем! Ваш СУПЕР ПРИЗ: N» + ОК.
function buildSuperPrizePopup() {
    const l = getLayout();
    const cx = l.boardX + l.boardPixelSize / 2;
    const cy = l.boardY + l.boardPixelSize / 2;
    const fieldWidth = l.boardPixelSize;

    superPrizeLayer = new Container();
    superPrizeLayer.visible = false;

    const overlay = new Graphics();
    overlay.rect(0, 0, l.screenW, l.screenH);
    overlay.fill({ color: 0x2A0F4A, alpha: 0.82 });
    overlay.eventMode = 'static';
    overlay.on('pointerdown', (e) => e.stopPropagation());
    superPrizeLayer.addChild(overlay);

    const box = new Container();
    box.x = cx;
    box.y = cy;
    superPrizeLayer.addChild(box);

    const panelW = fieldWidth * 0.86;
    const panelH = fieldWidth * 0.74;
    const radius = panelH * 0.16;

    drawHudPanel(box, -panelW / 2, -panelH / 2, panelW, panelH, radius);

    // Свечение под суммой
    const valueY = panelH * 0.06;
    const glow = new Graphics();
    glow.circle(0, valueY, panelW * 0.19);
    glow.fill({ color: HUD.glow, alpha: HUD.glowAlpha * 1.4 });
    glow.circle(0, valueY, panelW * 0.11);
    glow.fill({ color: HUD.glow, alpha: HUD.glowAlpha });
    box.addChild(glow);

    // Корона-звезда
    const crown = new Text({
        text: '★',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.13,
            fill: HUD.gold,
            align: 'center',
            dropShadow: hudTextShadow(3, 2),
        },
    });
    crown.anchor.set(0.5);
    crown.y = -panelH * 0.34;
    box.addChild(crown);

    const title = new Text({
        text: 'Поздравляем!',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.062,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(3, 1.5),
        },
    });
    title.anchor.set(0.5);
    title.y = -panelH * 0.15;
    box.addChild(title);

    const label = new Text({
        text: 'ВАШ СУПЕР ПРИЗ',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.038,
            fill: HUD.textSoft,
            align: 'center',
            letterSpacing: 2,
            dropShadow: hudTextShadow(2, 1),
        },
    });
    label.anchor.set(0.5);
    label.y = -panelH * 0.02;
    box.addChild(label);

    const value = new Text({
        text: '0',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.145,
            fill: HUD.gold,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(4, 2),
        },
    });
    value.anchor.set(0.5);
    value.y = valueY;
    box.addChild(value);

    const btnW = panelW * 0.5;
    const btnH = fieldWidth * 0.12;
    const btn = makeHudButton(box, 0, panelH * 0.375, btnW, btnH, HUD.gold);

    const btnText = new Text({
        text: 'ОК',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.45,
            fill: contrastTextColor(HUD.gold),
            align: 'center',
            fontWeight: 'bold',
            dropShadow: buttonTextShadow(HUD.gold),
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        confirmSuperPrize();
    });

    superPrizeLayer._box = box;
    superPrizeLayer._value = value;

    uiLayer.addChild(superPrizeLayer);
}

export function showSuperPrize(amount, onOk) {
    const value = Math.max(0, Math.floor(amount) || 0);
    superPrizeState = { amount: value, onOk: onOk || null, visible: true };

    if (!superPrizeLayer) return;

    superPrizeLayer._value.text = String(value);
    superPrizeLayer.visible = true;
    superPrizeLayer.alpha = 0;
    superPrizeLayer._box.scale.set(0.85);
    superPrizePopupStart = performance.now();
}

export function hideSuperPrize() {
    if (superPrizeState) superPrizeState.visible = false;
    if (!superPrizeLayer) return;
    superPrizeLayer.visible = false;
    superPrizeLayer.alpha = 1;
    if (superPrizeLayer._box) superPrizeLayer._box.scale.set(1);
    superPrizePopupStart = 0;
}

export function isSuperPrizeVisible() {
    return !!(superPrizeLayer && superPrizeLayer.visible);
}

function confirmSuperPrize() {
    const cb = superPrizeState ? superPrizeState.onOk : null;
    hideSuperPrize();
    if (cb) cb();
}

// Пересборка HUD и попапов: палитра панели зависит от темы и режима
// (обычная игра / призовая). Вызывается при входе в призовую игру и на выходе.
export function rebuildUI() {
    if (!gameOverCallback && !rescueCallback) return;
    initUI(gameOverCallback, rescueCallback);
}

// Попап «Несгораемая сумма» — показывается в начале новой игры
function buildStartBonusPopup() {
    const l = getLayout();
    const cx = l.boardX + l.boardPixelSize / 2;
    const cy = l.boardY + l.boardPixelSize / 2;
    const fieldWidth = l.boardPixelSize;

    startBonusLayer = new Container();
    startBonusLayer.visible = false;

    const overlay = new Graphics();
    overlay.rect(0, 0, l.screenW, l.screenH);
    overlay.fill({ color: 0x1a1a2e, alpha: 0.82 });
    overlay.eventMode = 'static';
    overlay.on('pointerdown', (e) => e.stopPropagation());
    startBonusLayer.addChild(overlay);

    // Всё содержимое — в отдельном контейнере для анимации появления/скрытия
    const box = new Container();
    box.x = cx;
    box.y = cy;
    startBonusLayer.addChild(box);

    const panelW = fieldWidth * 0.82;
    const panelH = fieldWidth * 0.70;
    const radius = panelH * 0.16;

    drawHudPanel(box, -panelW / 2, -panelH / 2, panelW, panelH, radius);

    // Мягкое свечение под суммой — как у счёта в верхней панели
    const valueY = panelH * 0.05;
    const valueGlow = new Graphics();
    valueGlow.circle(0, valueY, panelW * 0.16);
    valueGlow.fill({ color: HUD.glow, alpha: HUD.glowAlpha });
    valueGlow.circle(0, valueY, panelW * 0.10);
    valueGlow.fill({ color: HUD.glow, alpha: HUD.glowAlpha * 0.7 });
    box.addChild(valueGlow);

    // Щит — символ сохранённой суммы
    drawShieldIcon(box, 0, -panelH * 0.38, fieldWidth * 0.10);

    const label = new Text({
        text: 'Ваша несгораемая сумма:',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.042,
            fill: HUD.textSoft,
            align: 'center',
            dropShadow: hudTextShadow(2, 1),
        },
    });
    label.anchor.set(0.5);
    label.y = -panelH * 0.22;
    box.addChild(label);

    const value = new Text({
        text: '0',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.16,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(4, 2),
        },
    });
    value.anchor.set(0.5);
    value.y = valueY;
    box.addChild(value);

    const btnH = fieldWidth * 0.11;
    const btnW = panelW * 0.62;
    const btn = makeHudButton(box, 0, panelH * 0.37, btnW, btnH, HUD.gold);

    const btnText = new Text({
        text: 'СТАРТ',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.45,
            fill: contrastTextColor(HUD.gold),
            align: 'center',
            fontWeight: 'bold',
            dropShadow: buttonTextShadow(HUD.gold),
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        confirmStartBonus();
    });

    startBonusBox = box;
    startBonusValue = value;
    startBonusButton = btn;

    uiLayer.addChild(startBonusLayer);
}

export function showGameOver(score, canRescue) {
    if (!gameOverLayer) return;
    hideRecordPopup();
    gameOverLayer._scoreValue.text = String(score);

    if (gameOverLayer._rescueBtn) {
        gameOverLayer._rescueBtn.visible = canRescue;
    }
    if (gameOverLayer._rescueHint) {
        gameOverLayer._rescueHint.visible = canRescue;
    }

    gameOverLayer.visible = true;
}

export function hideGameOver() {
    if (gameOverLayer) gameOverLayer.visible = false;
}

export function isGameOverVisible() {
    return gameOverLayer && gameOverLayer.visible;
}

export function hideRecordPopup() {
    if (!recordLayer) return;
    recordLayer.visible = false;
    recordLayer.alpha = 1;
    recordLayer._box.scale.set(1);
    recordPopupTween = 0;

    // Попап закрыт (ОК / game over / рестарт) — анимации хода продолжаются
    // с того места, где остановились, и проигрываются полностью.
    resumeAnimations();
}

export function isRecordVisible() {
    return !!(recordLayer && recordLayer.visible);
}

// Мгновенно сбрасывает отображаемый счёт в 0 (перед стартовой анимацией)
export function resetScoreDisplay() {
    displayScore = 0;
    targetDisplayScore = 0;
    scoreTween = null;
    if (scoreText) {
        scoreText.text = '0';
        scoreText.scale.set(1);
    }
}

export function isStartBonusVisible() {
    return !!startBonusState;
}

// Показывает попап «Несгораемая сумма». onApply вызывается в момент,
// когда число полетело в счёт — там игра начисляет сумму.
export function showStartBonus(amount, onApply) {
    if (!startBonusLayer || !startBonusValue) return;

    const value = Math.max(0, Math.floor(amount) || 0);
    if (value <= 0) return;

    startBonusState = { amount: value, onApply: onApply || null, applied: false };
    startBonusCount = { to: value, startTime: animNow(), duration: 950 };
    startBonusEnterStart = animNow();
    startBonusHideStart = 0;
    startBonusHideFromAlpha = 1;
    startBonusHideFromScale = 1;
    startBonusFlight = null;

    startBonusValue.text = '0';
    startBonusValue.scale.set(1);
    startBonusBox.scale.set(0.9);
    startBonusButton.visible = true;
    startBonusButton.eventMode = 'static';

    startBonusLayer.alpha = 0;
    startBonusLayer.visible = true;
}

function confirmStartBonus() {
    if (!startBonusState || startBonusState.applied) return;

    startBonusState.applied = true;
    startBonusCount = null;
    startBonusHideStart = animNow();
    startBonusHideFromAlpha = startBonusLayer ? startBonusLayer.alpha : 1;
    startBonusHideFromScale = startBonusBox ? startBonusBox.scale.x : 1;

    startBonusButton.visible = false;
    startBonusButton.eventMode = 'none';

    // В момент нажатия показываем полную сумму
    startBonusValue.text = String(startBonusState.amount);
    startBonusValue.scale.set(1);

    const fromX = startBonusBox.x + startBonusValue.x * startBonusBox.scale.x;
    const fromY = startBonusBox.y + startBonusValue.y * startBonusBox.scale.y;

    if (startBonusState.onApply) startBonusState.onApply();

    // Счёт растёт синхронно с перелётом числа
    targetDisplayScore = getTotalScore();
    scoreTween = {
        from: displayScore,
        to: targetDisplayScore,
        startTime: animNow(),
        duration: 560,
        peak: 1.08,
    };

    spawnFlyingAmount(fromX, fromY, startBonusState.amount);
}

// Копия числа, которая летит из попапа в значение счёта
function spawnFlyingAmount(fromX, fromY, amount) {
    const l = getLayout();
    const fontSize = l.boardPixelSize * 0.16;

    const gfx = new Text({
        text: String(amount),
        style: {
            fontFamily: 'Pacifico',
            fontSize,
            fill: HUD.text,
            align: 'center',
            fontWeight: 'bold',
            dropShadow: hudTextShadow(4, 2),
        },
    });
    gfx.anchor.set(0.5);
    gfx.x = fromX;
    gfx.y = fromY;
    uiLayer.addChild(gfx);

    const toX = scoreText ? scoreText.x : fromX;
    const toY = scoreText ? scoreText.y : fromY;
    const toScale = scoreText ? Math.min(1, (l.cellSize * 0.95) / fontSize) : 0.75;

    startBonusFlight = {
        gfx,
        fromX,
        fromY,
        toX,
        toY,
        fromScale: 1,
        toScale,
        arc: l.cellSize * 1.2,
        startTime: animNow(),
        duration: 620,
    };
}

function finishStartBonus() {
    startBonusState = null;
    startBonusCount = null;
    startBonusEnterStart = 0;
    startBonusHideStart = 0;
    startBonusHideFromAlpha = 1;
    startBonusHideFromScale = 1;

    if (startBonusLayer) {
        startBonusLayer.visible = false;
        startBonusLayer.alpha = 1;
    }
    if (startBonusBox) startBonusBox.scale.set(1);
    if (startBonusValue) {
        startBonusValue.text = '0';
        startBonusValue.scale.set(1);
    }
    if (startBonusButton) {
        startBonusButton.visible = true;
        startBonusButton.eventMode = 'static';
    }
}

function animateStartBonus() {
    if (!startBonusLayer || !startBonusLayer.visible || !startBonusState) return;

    const now = animNow();

    if (!startBonusState.applied) {
        // Появление панели
        if (startBonusEnterStart) {
            const t = Math.min((now - startBonusEnterStart) / 200, 1);
            const e = 1 - Math.pow(1 - t, 3);
            startBonusLayer.alpha = e;
            startBonusBox.scale.set(0.9 + 0.1 * e);
            if (t >= 1) startBonusEnterStart = 0;
        }

        // Плавный рост числа от 0 до суммы
        if (startBonusCount) {
            const t = Math.min((now - startBonusCount.startTime) / startBonusCount.duration, 1);
            const e = 1 - Math.pow(1 - t, 3);
            startBonusValue.text = String(Math.round(startBonusCount.to * e));
            startBonusValue.scale.set(1 + Math.sin(Math.PI * t) * 0.03);
            if (t >= 1) {
                startBonusValue.text = String(startBonusCount.to);
                startBonusValue.scale.set(1);
                startBonusCount = null;
            }
        }
    } else if (startBonusHideStart) {
        // Скрытие панели после нажатия «СТАРТ»
        const t = Math.min((now - startBonusHideStart) / 220, 1);
        const e = 1 - Math.pow(1 - t, 3);
        startBonusLayer.alpha = Math.max(0, startBonusHideFromAlpha * (1 - e));
        startBonusBox.scale.set(startBonusHideFromScale + (0.9 - startBonusHideFromScale) * e);
    }

    // Перелёт числа в значение счёта
    if (startBonusFlight) {
        const f = startBonusFlight;
        const t = Math.min((now - f.startTime) / f.duration, 1);
        const e = 1 - Math.pow(1 - t, 3);

        f.gfx.x = f.fromX + (f.toX - f.fromX) * e;
        f.gfx.y = f.fromY + (f.toY - f.fromY) * e - Math.sin(Math.PI * e) * f.arc;
        f.gfx.scale.set(f.fromScale + (f.toScale - f.fromScale) * e);
        f.gfx.alpha = t < 0.82 ? 1 : Math.max(0, 1 - (t - 0.82) / 0.18);

        if (t >= 1) {
            if (f.gfx.parent) f.gfx.parent.removeChild(f.gfx);
            f.gfx.destroy({ children: true });
            startBonusFlight = null;
            finishStartBonus();
        }
    }
}

// ---- МЕТКА «+N 👍» РЯДОМ СО СЧЁТОМ ----
// Игрок плохо понимал, что означает всплывающее число над фигурой. Поэтому,
// когда за ход дают очки с ценником (👍), рядом со счётом появляется такая же
// маленькая надпись «+N 👍»: она стоит правее счёта, «утекает» к числу и тает.

// Освобождение метки: текстуры значков общие (кеш в effects.js), их не трогаем
function disposeScoreGainNode(node) {
    const kids = node.removeChildren();
    for (const child of kids) {
        if (child.__solidIcon) child.destroy();
        else child.destroy({ texture: true });
    }
    node.destroy();
}

function clearScoreGainLabels() {
    for (const item of scoreGainLabels) {
        if (item.node.parent) item.node.parent.removeChild(item.node);
        disposeScoreGainNode(item.node);
    }
    scoreGainLabels = [];
}

// amount — очки за ход; tier — тир ценника из getTagIconTier (цвет значка и числа)
export function showScoreGain(amount, tier) {
    if (!scoreText || !tier) return;

    const value = Math.round(amount);
    if (!(value > 0)) return;

    const l = getLayout();
    const fontSize = l.cellSize * SCORE_GAIN_FONT;
    const iconSize = fontSize * SCORE_GAIN_ICON;
    const gap = fontSize * SCORE_GAIN_GAP;

    const text = new Text({
        text: `+${value}`,
        style: {
            fontFamily: 'Pacifico',
            fontSize,
            fill: tier.fill,          // цвет числа = цвет пальца
            align: 'left',
            dropShadow: hudTextShadow(3, 1.5),
        },
    });
    text.anchor.set(0, 0.5);

    const node = new Container();
    node.addChild(text);

    // Ширина числа доступна после добавления в контейнер
    const iconX = text.width + gap + iconSize / 2;

    // Тень под значком
    const iconShadow = makeIconSprite('👍', iconSize, 0x000000);
    iconShadow.x = iconX + iconSize * 0.08;
    iconShadow.y = iconSize * 0.1;
    iconShadow.alpha = 0.35;

    // Контур тира и заливка — как у значков на поле
    const iconRim = makeIconSprite('👍', iconSize, tier.rim);
    iconRim.x = iconX;
    iconRim.scale.x *= 1.18;
    iconRim.scale.y *= 1.18;

    const iconFill = makeIconSprite('👍', iconSize, tier.fill);
    iconFill.x = iconX;

    node.addChild(iconShadow);
    node.addChild(iconRim);
    node.addChild(iconFill);

    const labelWidth = text.width + gap + iconSize;

    const panel = hudPanelRect || {
        x: 0,
        y: 0,
        w: l.screenW,
        h: l.cellSize * 2,
    };

    const spot = getScoreGainSpot({
        cellSize: l.cellSize,
        panelX: panel.x,
        panelW: panel.w,
        scoreCenterX: scoreText.x,
        scoreCenterY: scoreText.y,
        scoreWidth: scoreText.width,
        labelWidth,
    });

    const slide = l.cellSize * SCORE_GAIN_SLIDE;
    node.x = spot.x + slide;
    node.y = spot.y;
    node.alpha = 0;
    node.scale.set(0.78);   // стартовый масштаб совпадает с первым кадром анимации
    uiLayer.addChild(node);

    scoreGainLabels.push({
        node,
        startX: spot.x,
        startY: spot.y,
        toX: spot.toX,
        toY: spot.toY,
        slide,
        startTime: animNow(),
    });

    // Держим не больше SCORE_GAIN_MAX живых меток — старые убираем
    while (scoreGainLabels.length > SCORE_GAIN_MAX) {
        const old = scoreGainLabels.shift();
        if (old.node.parent) old.node.parent.removeChild(old.node);
        disposeScoreGainNode(old.node);
    }
}

function animateScoreGainLabels(now) {
    if (!scoreGainLabels.length) return;
    const l = getLayout();

    for (let i = scoreGainLabels.length - 1; i >= 0; i--) {
        const item = scoreGainLabels[i];
        const t = (now - item.startTime) / SCORE_GAIN_LIFE;
        const f = getScoreGainFrame(t);

        item.node.x = item.startX + item.slide * f.slide + (item.toX - item.startX) * f.move;
        item.node.y = item.startY + (item.toY - item.startY) * f.move + f.bob * l.cellSize * SCORE_GAIN_FONT;
        item.node.alpha = f.alpha;
        item.node.scale.set(f.scale);

        if (f.done) {
            if (item.node.parent) item.node.parent.removeChild(item.node);
            disposeScoreGainNode(item.node);
            scoreGainLabels.splice(i, 1);
        }
    }
}

export function showNewRecord() {
    if (!bestText) return;
    const l = getLayout();

    // 1. Звезда + подсветка рекорда на 3 секунды.
    // Эти анимации — часть самого попапа, они идут по реальному времени,
    // даже когда анимации хода стоят на паузе.
    if (recordStar) {
        recordStar.visible = true;
        recordStar.alpha = 0;
        recordStar.scale.set(0.5);
        recordStar.x = bestText.x + bestText.width + l.cellSize * 0.12;
        recordStar.y = bestText.y;
    }
    recordHighlightEnd = performance.now() + 3000;
    recordTween = { startTime: performance.now(), duration: 400 };

    // 2. Попап с кнопкой ОК — игрок успевает прочитать, что это за рекорд
    if (recordLayer) {
        recordLayer._value.text = String(getBestScore());
        recordLayer.visible = true;
        recordLayer.alpha = 0;
        recordLayer._box.scale.set(0.86);
        recordPopupTween = performance.now();
    }

    // 3. Все анимации текущего хода замирают до нажатия «ОК»
    pauseAnimations();
}

function animateUI() {
    if (scoreTween) {
        const now = animNow();
        const t = Math.min((now - scoreTween.startTime) / scoreTween.duration, 1);
        const e = 1 - Math.pow(1 - t, 2);          // мягкое замедление к концу
        displayScore = scoreTween.from + (scoreTween.to - scoreTween.from) * e;

        if (t >= 1) {
            displayScore = scoreTween.to;
            scoreTween = null;
        }
    } else if (Math.abs(targetDisplayScore - displayScore) < 0.5) {
        displayScore = targetDisplayScore;
    } else if (isAnimPaused()) {
        // На паузе счётчик не «дотекает» — ждём продолжения
    } else {
        displayScore += (targetDisplayScore - displayScore) * 0.15;
    }

    if (scoreText) {
        scoreText.text = String(Math.round(displayScore));

        // «Раздувание» числа: быстро надулось (30% времени) и мягко сдулось
        if (scoreTween && scoreTween.peak > 1) {
            const t = Math.min((animNow() - scoreTween.startTime) / scoreTween.duration, 1);
            let k;
            if (t < 0.3) {
                const u = t / 0.3;
                k = 1 - (1 - u) * (1 - u);
            } else {
                const u = (t - 0.3) / 0.7;
                k = (1 - u) * (1 - u);
            }
            scoreText.scale.set(1 + (scoreTween.peak - 1) * k);
        } else if (scoreText.scale.x !== 1) {
            scoreText.scale.set(1);
        }
    }

    if (hammerIcon) {
        if (getHasHammer()) {
            hammerIcon.alpha = 1;
            const t = animNow() / 400;
            const scale = 1 + Math.sin(t) * 0.1;
            hammerIcon.scale.set(scale);
        } else {
            hammerIcon.alpha = 0;
        }
    }

    if (comboText && comboText.visible) {
        const base = comboText._fitScale || 1;
        if (comboTween) {
            const t = Math.min((animNow() - comboTween.startTime) / comboTween.duration, 1);
            let s;
            if (t < 0.5) s = 0.6 + (1.15 - 0.6) * (t / 0.5);
            else s = 1.15 - 0.15 * ((t - 0.5) / 0.5);
            comboText.scale.set(s * base);
            if (t >= 1) {
                comboText.scale.set(base);
                comboTween = null;
            }
        } else {
            const t = animNow() / 700;
            const s = base * (1 + Math.sin(t) * 0.05);
            comboText.scale.set(s);
        }
    }

    // Дыхание золотого свечения под счётом
    if (hudGlow) {
        hudGlow.alpha = 0.72 + 0.28 * Math.sin(animNow() / 900);
    }

    // Появление попапа «Новый рекорд»: лёгкий подскок + проявление
    if (recordLayer && recordLayer.visible && recordPopupTween) {
        const t = Math.min((performance.now() - recordPopupTween) / 170, 1);
        const e = 1 - Math.pow(1 - t, 3);
        recordLayer.alpha = e;
        recordLayer._box.scale.set(0.86 + 0.14 * e);
        if (t >= 1) {
            recordLayer.alpha = 1;
            recordLayer._box.scale.set(1);
            recordPopupTween = 0;
        }
    }

    // Появление попапа входа в призовую игру
    if (prizeIntroLayer && prizeIntroLayer.visible && prizeIntroStart) {
        const t = Math.min((performance.now() - prizeIntroStart) / 200, 1);
        const e = 1 - Math.pow(1 - t, 3);
        prizeIntroLayer.alpha = e;
        prizeIntroLayer._box.scale.set(0.85 + 0.15 * e);
        if (t >= 1) {
            prizeIntroLayer.alpha = 1;
            prizeIntroLayer._box.scale.set(1);
            prizeIntroStart = 0;
        }
    }

    // Появление попапа суперприза призовой игры
    if (superPrizeLayer && superPrizeLayer.visible && superPrizePopupStart) {
        const t = Math.min((performance.now() - superPrizePopupStart) / 200, 1);
        const e = 1 - Math.pow(1 - t, 3);
        superPrizeLayer.alpha = e;
        superPrizeLayer._box.scale.set(0.85 + 0.15 * e);
        if (t >= 1) {
            superPrizeLayer.alpha = 1;
            superPrizeLayer._box.scale.set(1);
            superPrizePopupStart = 0;
        }
    }

    // Звезда и подсветка нового рекорда
    if (recordStar && recordStar.visible) {
        if (recordTween) {
            const t = Math.min((performance.now() - recordTween.startTime) / recordTween.duration, 1);
            const s = 0.5 + (1.15 - 0.5) * t;
            recordStar.scale.set(s);
            recordStar.alpha = t;
            if (t >= 1) {
                recordStar.scale.set(1);
                recordStar.alpha = 1;
                recordTween = null;
            }
        }
        const pulse = 1 + Math.sin(performance.now() / 300) * 0.15;
        recordStar.scale.set(pulse);

        if (performance.now() < recordHighlightEnd) {
            bestText.style.fill = HUD.gold;
        } else {
            bestText.style.fill = HUD.text;
            recordStar.visible = false;
        }
    }

    // Метки «+N 👍» у счёта: появление, утекание в число, растворение
    animateScoreGainLabels(animNow());

    animateStartBonus();
}

// Куда «улетают» спец-надписи: центр индикатора комбо на панели + масштаб под
// его шрифт. Возвращает null, если панель ещё не готова.
function getComboFlyTarget() {
    if (!comboText) return null;
    const l = getLayout();
    const flyFont = l.cellSize * 1.3;      // совпадает с fontSize спец-надписи в effects.js
    const labelFont = Number(comboText.style.fontSize) || flyFont;
    const sc = Number(comboText.scale.x) || 1;
    const centerX = comboText.x - (comboText.width * sc) / 2;   // anchor (1, 0.5)
    return { x: centerX, y: comboText.y, scale: (labelFont / flyFont) * sc };
}

export function drawUI() {
    if (!scoreText) return;

    const newTarget = getTotalScore();
    const gained = newTarget - targetDisplayScore;
    targetDisplayScore = newTarget;

    if (gained > 0) {
        // Чем больше очков за ход, тем дольше счётчик и заметнее раздувание числа
        const burst = getScoreBurst(gained);
        scoreTween = {
            from: displayScore,
            to: newTarget,
            startTime: animNow(),
            duration: burst ? burst.duration : SCORE_TWEEN_BASE,
            peak: burst ? burst.peak : 1,
        };
    } else if (gained < 0) {
        scoreTween = null;   // рестарт — работает обычное сглаживание
        scoreText.scale.set(1);
    }

    bestText.text = String(getBestScore());

    if (recordStar && recordStar.visible) {
        const l = getLayout();
        recordStar.x = bestText.x + bestText.width + l.cellSize * 0.12;
        recordStar.y = bestText.y;
    }

    const combo = getComboLines();
    let label = '';
    if (combo === 2) label = 'КОМБО';
    else if (combo >= 3) {
        const idx = Math.min(combo - 3, SPECIAL_REWARDS.length - 1);
        const reward = SPECIAL_REWARDS[idx];
        if (reward) label = reward.name;
    }

    if (comboText) {
        if (label === '') {
            comboText.visible = false;
            comboLabel = '';
            comboText._fitScale = 1;
        } else if (label !== comboLabel) {
            comboLabel = label;
            comboText.text = label;
            comboText.visible = true;
            const maxW = comboText._maxWidth || 200;
            const fit = comboText.width > maxW ? maxW / comboText.width : 1;
            comboText._fitScale = fit;
            comboText.scale.set(fit);
            comboTween = { startTime: animNow(), duration: 250 };
        }
    }
}