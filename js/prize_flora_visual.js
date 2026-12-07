// Внешний вид цветочной (второй) призовой игры. Модуль рисует в переданный
// Graphics (как prize_visual.js), поэтому его легко использовать в рендере.
import { FillGradient } from '../libs/pixi.min.mjs';
import { CHEST_VALUE } from './prize_field.js';

// Празднично-растительная палитра «лепестков».
export const FLORA_PALETTE = [
    0xFF5D8F, // розовый
    0xFFC93C, // золотистый
    0x6FB7FF, // васильковый
    0xA879FF, // лавандовый
    0x63D471, // травянистый
    0xFF8C42, // оранжевый
    0x4FD1C5, // бирюзовый
];

export const FLORA_BOARD_BG = 0x2E5A2A;                                   // тёмно-зелёное поле (трава/земля)
export const FLORA_GRID_COLOR = 0x4E8B44;
export const FLORA_BG_GRADIENT = { top: 0xCDEE8A, bottom: 0x3E8E41 };    // луг: светлая трава сверху, тёмная снизу
export const FLORA_GOLD = 0xFFD24A;

let floraVisualActive = false;

export function isFloraVisualActive() {
    return floraVisualActive;
}

export function setFloraVisual(value) {
    floraVisualActive = !!value;
}

export function getFloraPalette() {
    return FLORA_PALETTE;
}

// Цвет лепестка по значению клетки.
export function getFloraCellColor(val) {
    if (val === CHEST_VALUE) return FLORA_GOLD;
    return FLORA_PALETTE[(val - 1) % FLORA_PALETTE.length] || FLORA_PALETTE[0];
}

function scaleColor(color, factor) {
    const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
    const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
    const b = Math.min(255, Math.round((color & 0xff) * factor));
    return (r << 16) | (g << 8) | b;
}

// Блок цветочной игры — обычный КВАДРАТНЫЙ блок (тема растительная, но сами
// блоки в фигурах не цветы): скруглённый квадрат с лёгким объёмом.
export function drawFloraBlock(gfx, x, y, size, color) {
    const s = size;
    const r = Math.max(1, s * 0.16);

    // Мягкая тень
    gfx.roundRect(x + s * 0.04, y + s * 0.07, s, s, r);
    gfx.fill({ color: 0x1E3A1A, alpha: 0.28 });

    // Тело блока
    gfx.roundRect(x, y, s, s, r);
    gfx.fill(color);

    // Верхняя светлая грань
    gfx.roundRect(x + s * 0.10, y + s * 0.10, s * 0.80, s * 0.20, Math.max(1, r * 0.7));
    gfx.fill({ color: 0xFFFFFF, alpha: 0.24 });

    // Нижняя тень (объём)
    gfx.roundRect(x + s * 0.10, y + s * 0.70, s * 0.80, s * 0.20, Math.max(1, r * 0.7));
    gfx.fill({ color: 0x000000, alpha: 0.12 });

    // Тонкий контур
    gfx.roundRect(x, y, s, s, r);
    gfx.stroke({ color: 0x000000, width: Math.max(1, s * 0.03), alpha: 0.14 });

    // Маленький блик
    gfx.circle(x + s * 0.28, y + s * 0.28, Math.max(0.8, s * 0.05));
    gfx.fill({ color: 0xFFFFFF, alpha: 0.6 });
}

// Листочек, центрированный в (0,0) — используется анимацией уничтожения блока.
export function drawLeaf(gfx, size, color) {
    const h = size;
    const w = size * 0.62;
    const pts = [
        0, -h * 0.5,
        w * 0.5, -h * 0.12,
        w * 0.34, h * 0.30,
        0, h * 0.5,
        -w * 0.34, h * 0.30,
        -w * 0.5, -h * 0.12,
    ];
    gfx.poly(pts);
    gfx.fill(color);
    gfx.poly(pts);
    gfx.stroke({ color: 0x1E3A1A, width: Math.max(1, size * 0.03), alpha: 0.22 });

    // Центральная прожилка
    gfx.moveTo(0, -h * 0.42);
    gfx.lineTo(0, h * 0.42);
    gfx.stroke({ color: scaleColor(color, 1.6), width: Math.max(1, size * 0.03), alpha: 0.75 });
}

// Пейзаж-луг: градиент травы, солнце, облака, холмы и цветы.
export function drawFloraLandscape(gfx, w, h) {
    const gradient = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
            { offset: 0, color: FLORA_BG_GRADIENT.top },
            { offset: 1, color: FLORA_BG_GRADIENT.bottom },
        ],
        textureSpace: 'local',
    });
    gfx.rect(0, 0, w, h);
    gfx.fill(gradient);

    // Солнце (мягкий золотой диск)
    const sunX = w * 0.8;
    const sunY = h * 0.12;
    const sunR = Math.min(w, h) * 0.11;
    gfx.circle(sunX, sunY, sunR);
    gfx.fill({ color: 0xFFF6B0, alpha: 0.7 });
    gfx.circle(sunX, sunY, sunR * 0.62);
    gfx.fill({ color: 0xFFE45C, alpha: 0.85 });

    // Облака (полупрозрачные «плюхи»)
    const cloud = (cxr, cyr, cr) => {
        gfx.circle(cxr, cyr, cr);
        gfx.circle(cxr + cr * 0.9, cyr + cr * 0.15, cr * 0.8);
        gfx.circle(cxr - cr * 0.9, cyr + cr * 0.2, cr * 0.75);
        gfx.fill({ color: 0xFFFFFF, alpha: 0.55 });
    };
    cloud(w * 0.22, h * 0.12, Math.min(w, h) * 0.05);
    cloud(w * 0.5, h * 0.08, Math.min(w, h) * 0.04);

    // Дальние холмы (полупрозрачные силуэты)
    gfx.poly([0, h * 0.55, w * 0.28, h * 0.42, w * 0.55, h * 0.56, w * 0.8, h * 0.44, w, h * 0.56, w, h, 0, h]);
    gfx.fill({ color: 0x7BC24E, alpha: 0.5 });
    gfx.poly([0, h * 0.68, w * 0.35, h * 0.56, w * 0.68, h * 0.68, w, h * 0.58, w, h, 0, h]);
    gfx.fill({ color: 0x4E9E3E, alpha: 0.55 });

    // Ромашки-точки у нижнего края
    const flowerColors = [0xFF5D8F, 0xFFC93C, 0xFFFFFF, 0xA879FF];
    for (let i = 0; i < 14; i++) {
        const fx = ((i * 73.7) % 100) / 100 * w;
        const fy = h * (0.78 + ((i * 37.3) % 100) / 100 * 0.18);
        const fr = Math.min(w, h) * 0.006 + (i % 3) * 1.2;
        gfx.circle(fx, fy, fr);
        gfx.fill({ color: flowerColors[i % flowerColors.length], alpha: 0.8 });
    }
}
