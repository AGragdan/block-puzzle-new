import { Container, Text, Graphics, FillGradient } from '../libs/pixi.min.mjs';
import { app } from './render.js';
import { getLayout } from './layout.js';
import { getCurrentTheme } from './theme.js';
import { getTotalScore, getBestScore, getHasHammer, getComboLines, SPECIAL_REWARDS } from './core.js';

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
    gameOverCallback = onRestart;
    rescueCallback = onRescue;

    if (!uiLayer.parent) app.stage.addChild(uiLayer);
    uiLayer.removeChildren();

    buildUI();
    buildGameOverScreen();
    buildRecordPopup();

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

    const t0 = performance.now();
    const POP_IN = 120;
    const SETTLE = 100;
    const FLY = 450;
    const BUMP = 80;
    const total = POP_IN + SETTLE + FLY + BUMP;

    const tick = () => {
        const now = performance.now();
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

    comboLabel = '';
    comboTween = null;

    displayScore = getTotalScore();
    targetDisplayScore = getTotalScore();
    scoreTween = null;
    scoreText.text = String(Math.round(displayScore));
    scoreText.scale.set(1);
    bestText.text = String(getBestScore());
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

    const panelRadius = fieldWidth * 0.45;
    const panel = new Graphics();
    panel.circle(fieldCenterX + 4, fieldCenterY + 4, panelRadius);
    panel.fill({ color: 0x000000, alpha: 0.3 });
    panel.circle(fieldCenterX, fieldCenterY, panelRadius);
    panel.fill(0xffffff);
    panel.stroke({ color: 0xffaa00, width: 4 });
    gameOverLayer.addChild(panel);

    const title = new Text({
        text: 'ОЙ!',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.14,
            fill: 0xff3366,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.4,
                blur: 4,
                distance: 2,
                angle: Math.PI / 4,
            },
        },
    });
    title.anchor.set(0.5);
    title.x = fieldCenterX;
    title.y = fieldCenterY - panelRadius * 0.55;
    gameOverLayer.addChild(title);

    const subtitle = new Text({
        text: 'Места больше нет',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.045,
            fill: 0x666666,
            align: 'center',
        },
    });
    subtitle.anchor.set(0.5);
    subtitle.x = fieldCenterX;
    subtitle.y = fieldCenterY - panelRadius * 0.3;
    gameOverLayer.addChild(subtitle);

    const scoreLabel = new Text({
        text: 'ВАШ СЧЁТ',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.035,
            fill: 0x999999,
            align: 'center',
        },
    });
    scoreLabel.anchor.set(0.5);
    scoreLabel.x = fieldCenterX;
    scoreLabel.y = fieldCenterY - panelRadius * 0.05;
    gameOverLayer.addChild(scoreLabel);

    const scoreValue = new Text({
        text: '0',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.12,
            fill: 0xffaa00,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.3,
                blur: 4,
                distance: 1,
                angle: Math.PI / 4,
            },
        },
    });
    scoreValue.anchor.set(0.5);
    scoreValue.x = fieldCenterX;
    scoreValue.y = fieldCenterY + panelRadius * 0.15;
    gameOverLayer.addChild(scoreValue);
    gameOverLayer._scoreValue = scoreValue;

    const btn = new Container();
    const btnWidth = fieldWidth * 0.65;
    const btnHeight = fieldWidth * 0.13;
    const btnBg = new Graphics();
    btnBg.roundRect(-btnWidth / 2 + 3, -btnHeight / 2 + 3, btnWidth, btnHeight, btnHeight / 2);
    btnBg.fill({ color: 0x000000, alpha: 0.2 });
    btnBg.roundRect(-btnWidth / 2, -btnHeight / 2, btnWidth, btnHeight, btnHeight / 2);
    btnBg.fill(0x4caf50);
    btnBg.stroke({ color: 0xffffff, width: 3 });
    btn.addChild(btnBg);

    const btnText = new Text({
        text: 'ИГРАТЬ СНОВА',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnHeight * 0.4,
            fill: 0xffffff,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.5,
                blur: 2,
                distance: 1,
                angle: Math.PI / 4,
            },
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.x = fieldCenterX;
    btn.y = fieldCenterY + panelRadius * 0.55;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        if (gameOverCallback) gameOverCallback();
    });
    gameOverLayer.addChild(btn);

    const rescueBtn = new Container();
    const rescueWidth = fieldWidth * 0.65;
    const rescueHeight = fieldWidth * 0.13;
    const rescueBg = new Graphics();
    rescueBg.roundRect(-rescueWidth / 2 + 3, -rescueHeight / 2 + 3, rescueWidth, rescueHeight, rescueHeight / 2);
    rescueBg.fill({ color: 0x000000, alpha: 0.2 });
    rescueBg.roundRect(-rescueWidth / 2, -rescueHeight / 2, rescueWidth, rescueHeight, rescueHeight / 2);
    rescueBg.fill(0xffaa00);
    rescueBg.stroke({ color: 0xffffff, width: 3 });
    rescueBtn.addChild(rescueBg);

    const iconSize = rescueHeight * 0.4;
    const iconX = -rescueWidth / 2 + rescueHeight * 0.6;
    const playIcon = new Graphics();
    playIcon.moveTo(iconX, -iconSize / 2);
    playIcon.lineTo(iconX + iconSize, 0);
    playIcon.lineTo(iconX, iconSize / 2);
    playIcon.fill(0x000000);
    rescueBtn.addChild(playIcon);

    const rescueText = new Text({
        text: 'ПОЛУЧИТЬ МОЛОТОК',
        style: {
            fontFamily: 'Pacifico',
            fontSize: rescueHeight * 0.3,
            fill: 0x000000,
            align: 'center',
            dropShadow: {
                color: 0xffffff,
                alpha: 0.5,
                blur: 2,
                distance: 1,
                angle: Math.PI / 4,
            },
        },
    });
    rescueText.anchor.set(0.5);
    rescueText.x = iconSize * 0.8;
    rescueBtn.addChild(rescueText);

    rescueBtn.x = fieldCenterX;
    rescueBtn.y = fieldCenterY + panelRadius * 0.55 + btnHeight * 1.3;
    rescueBtn.eventMode = 'static';
    rescueBtn.cursor = 'pointer';

    rescueBtn.on('pointerdown', (e) => e.stopPropagation());
    rescueBtn.on('pointerup', (e) => {
        e.stopPropagation();
        if (rescueCallback) rescueCallback();
    });
    gameOverLayer.addChild(rescueBtn);

    const rescueHint = new Text({
        text: 'Доступно один раз',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.03,
            fill: 0x999999,
            align: 'center',
        },
    });
    rescueHint.anchor.set(0.5);
    rescueHint.x = fieldCenterX;
    rescueHint.y = rescueBtn.y + rescueHeight * 0.7;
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
    const radius = fieldWidth * 0.07;

    const panel = new Graphics();
    panel.roundRect(-panelW / 2 + 4, -panelH / 2 + 5, panelW, panelH, radius);
    panel.fill({ color: 0x000000, alpha: 0.3 });
    panel.roundRect(-panelW / 2, -panelH / 2, panelW, panelH, radius);
    panel.fill(0xffffff);
    panel.stroke({ color: 0xffaa00, width: 4 });
    box.addChild(panel);

    const star = new Text({
        text: '★',
        style: {
            fontFamily: 'Pacifico',
            fontSize: fieldWidth * 0.11,
            fill: 0xffc93c,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.25,
                blur: 3,
                distance: 1,
                angle: Math.PI / 4,
            },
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
            fill: 0xffaa00,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.25,
                blur: 3,
                distance: 1,
                angle: Math.PI / 4,
            },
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
            fill: 0x999999,
            align: 'center',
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
            fill: 0xffaa00,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.3,
                blur: 4,
                distance: 1,
                angle: Math.PI / 4,
            },
        },
    });
    value.anchor.set(0.5);
    value.y = panelH * 0.17;
    box.addChild(value);

    const btnW = panelW * 0.5;
    const btnH = fieldWidth * 0.12;
    const btn = new Container();
    const btnBg = new Graphics();
    btnBg.roundRect(-btnW / 2 + 3, -btnH / 2 + 3, btnW, btnH, btnH / 2);
    btnBg.fill({ color: 0x000000, alpha: 0.2 });
    btnBg.roundRect(-btnW / 2, -btnH / 2, btnW, btnH, btnH / 2);
    btnBg.fill(0x4caf50);
    btnBg.stroke({ color: 0xffffff, width: 3 });
    btn.addChild(btnBg);

    const btnText = new Text({
        text: 'ОК',
        style: {
            fontFamily: 'Pacifico',
            fontSize: btnH * 0.45,
            fill: 0xffffff,
            align: 'center',
            dropShadow: {
                color: 0x000000,
                alpha: 0.5,
                blur: 2,
                distance: 1,
                angle: Math.PI / 4,
            },
        },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.y = panelH * 0.36;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointerdown', (e) => e.stopPropagation());
    btn.on('pointerup', (e) => {
        e.stopPropagation();
        hideRecordPopup();
    });
    box.addChild(btn);

    recordLayer._box = box;
    recordLayer._value = value;

    uiLayer.addChild(recordLayer);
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
}

export function isRecordVisible() {
    return !!(recordLayer && recordLayer.visible);
}

export function showNewRecord() {
    if (!bestText) return;
    const l = getLayout();

    // 1. Звезда + подсветка рекорда на 3 секунды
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
}

function animateUI() {
    if (scoreTween) {
        const now = performance.now();
        const t = Math.min((now - scoreTween.startTime) / scoreTween.duration, 1);
        const e = 1 - Math.pow(1 - t, 2);          // мягкое замедление к концу
        displayScore = scoreTween.from + (scoreTween.to - scoreTween.from) * e;

        if (t >= 1) {
            displayScore = scoreTween.to;
            scoreTween = null;
        }
    } else if (Math.abs(targetDisplayScore - displayScore) < 0.5) {
        displayScore = targetDisplayScore;
    } else {
        displayScore += (targetDisplayScore - displayScore) * 0.15;
    }

    if (scoreText) {
        scoreText.text = String(Math.round(displayScore));

        // «Раздувание» числа: быстро надулось (30% времени) и мягко сдулось
        if (scoreTween && scoreTween.peak > 1) {
            const t = Math.min((performance.now() - scoreTween.startTime) / scoreTween.duration, 1);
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
            const t = performance.now() / 400;
            const scale = 1 + Math.sin(t) * 0.1;
            hammerIcon.scale.set(scale);
        } else {
            hammerIcon.alpha = 0;
        }
    }

    if (comboText && comboText.visible) {
        const base = comboText._fitScale || 1;
        if (comboTween) {
            const t = Math.min((performance.now() - comboTween.startTime) / comboTween.duration, 1);
            let s;
            if (t < 0.5) s = 0.6 + (1.15 - 0.6) * (t / 0.5);
            else s = 1.15 - 0.15 * ((t - 0.5) / 0.5);
            comboText.scale.set(s * base);
            if (t >= 1) {
                comboText.scale.set(base);
                comboTween = null;
            }
        } else {
            const t = performance.now() / 700;
            const s = base * (1 + Math.sin(t) * 0.05);
            comboText.scale.set(s);
        }
    }

    // Дыхание золотого свечения под счётом
    if (hudGlow) {
        hudGlow.alpha = 0.72 + 0.28 * Math.sin(performance.now() / 900);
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
            startTime: performance.now(),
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
            comboTween = { startTime: performance.now(), duration: 250 };
        }
    }
}