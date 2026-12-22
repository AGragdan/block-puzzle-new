// Внешний вид призовой («звёздной») игры. Модуль без Pixi: рисуем в
// переданный Graphics, поэтому его можно использовать и в тестах логики.
import { starTintIndex, STAR_TINTS } from './prize_field.js';

// Яркая праздничная палитра блоков-самоцветов (ими игрок закрывает вырезы).
export const PRIZE_PALETTE = [
    0xFF3D8B, // рубин-роза
    0xFFC93C, // золотой топаз
    0x36D1DC, // аквамарин
    0x8E5BFF, // аметист
    0x59E36A, // изумруд
    0xFF6B3D, // янтарь
    0x3D7BFF, // сапфир
];

export const PRIZE_BOARD_BG = 0x2A1145;                                  // тёмно-фиолетовое поле
export const PRIZE_GRID_COLOR = 0x5B2E96;
export const PRIZE_BG_GRADIENT = { top: 0x3B1361, bottom: 0x120726 };    // праздничный фон
export const PRIZE_GOLD = 0xFFD24A;

let prizeVisualActive = false;

export function isPrizeVisualActive() {
    return prizeVisualActive;
}

export function setPrizeVisual(value) {
    prizeVisualActive = !!value;
}

// Цвет блока по значению клетки: в призовом режиме — своя яркая палитра.
// Звёзды рисуются отдельно (drawStarBlock), их оттенок — из STAR_TINTS.
export function getPrizeCellColor(val) {
    return PRIZE_PALETTE[(val - 1) % PRIZE_PALETTE.length] || PRIZE_PALETTE[0];
}

// Оттенок звезды (у каждой полосы-фигуры свой — на поле читаются фигуры).
export function getStarTint(val) {
    return STAR_TINTS[starTintIndex(val)] || PRIZE_GOLD;
}

// Гранёный «драгоценный камень»: вместо внутренней обводки — фасетки,
// блик и центральный «столик», дающие объём.
export function drawGemBlock(gfx, x, y, size, color) {
    const s = size;
    const r = Math.max(1, s * 0.16);
    const cx = x + s / 2;
    const cy = y + s / 2;

    // Мягкая тень под камнем
    gfx.roundRect(x + s * 0.04, y + s * 0.07, s, s, r);
    gfx.fill({ color: 0x0C0418, alpha: 0.45 });

    // Тело камня
    gfx.roundRect(x, y, s, s, r);
    gfx.fill(color);

    // Верхняя «корона» — светлая грань
    gfx.poly([
        x + s * 0.10, y + s * 0.30,
        x + s * 0.30, y + s * 0.08,
        x + s * 0.92, y + s * 0.08,
        x + s * 0.72, y + s * 0.30,
    ]);
    gfx.fill({ color: 0xFFFFFF, alpha: 0.30 });

    // Левая грань — мягкий свет
    gfx.poly([
        x + s * 0.10, y + s * 0.30,
        x + s * 0.72, y + s * 0.30,
        x + s * 0.50, y + s * 0.92,
    ]);
    gfx.fill({ color: 0xFFFFFF, alpha: 0.13 });

    // Правая грань — тень (объём)
    gfx.poly([
        x + s * 0.92, y + s * 0.08,
        x + s * 0.92, y + s * 0.90,
        x + s * 0.50, y + s * 0.92,
        x + s * 0.72, y + s * 0.30,
    ]);
    gfx.fill({ color: 0x000000, alpha: 0.22 });

    // Центральный «столик» камня
    gfx.poly([
        x + s * 0.34, y + s * 0.38,
        x + s * 0.66, y + s * 0.38,
        x + s * 0.56, y + s * 0.62,
        x + s * 0.44, y + s * 0.62,
    ]);
    gfx.fill({ color: 0xFFFFFF, alpha: 0.20 });

    // Искра-блик
    gfx.circle(x + s * 0.27, y + s * 0.22, Math.max(0.8, s * 0.05));
    gfx.fill({ color: 0xFFFFFF, alpha: 0.8 });

    // Нижняя кромка — тёмная грань для ощущения опоры
    gfx.poly([
        x + s * 0.16, y + s * 0.90,
        x + s * 0.84, y + s * 0.90,
        x + s * 0.72, y + s * 0.98,
        x + s * 0.28, y + s * 0.98,
    ]);
    gfx.fill({ color: 0x000000, alpha: 0.16 });

    // Мягкое внутреннее свечение центра (объём без обводки)
    gfx.circle(cx, cy, s * 0.16);
    gfx.fill({ color: 0xFFFFFF, alpha: 0.08 });
}

// Десять вершин пятиконечной звезды (плоский массив координат для gfx.poly).
function starPoints(cx, cy, outer, inner) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    return pts;
}

// Затемнить/осветлить цвет (factor < 1 — темнее).
function shadeColor(color, factor) {
    const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 0xff) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 0xff) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((color & 0xff) * factor)));
    return (r << 16) | (g << 8) | b;
}

// Спецблок-звезда: золотой квадратный блок с эмблемой-звездой. Цвет тела —
// оттенок полосы (STAR_TINTS), поэтому группы звёзд читаются как фигуры.
export function drawStarBlock(gfx, x, y, size, tint = PRIZE_GOLD) {
    const s = size;
    const cx = x + s / 2;
    const cy = y + s / 2;
    const r = Math.max(1, s * 0.16);

    // Мягкая тень
    gfx.roundRect(x + s * 0.04, y + s * 0.07, s, s, r);
    gfx.fill({ color: 0x3A2400, alpha: 0.45 });

    // Тело спецблока
    gfx.roundRect(x, y, s, s, r);
    gfx.fill(tint);

    // Внутренняя панель (чуть темнее) — фон под звезду
    const inset = s * 0.12;
    gfx.roundRect(x + inset, y + inset, s - inset * 2, s - inset * 2, Math.max(1, r * 0.7));
    gfx.fill(shadeColor(tint, 0.86));

    // Верхний блик панели
    gfx.roundRect(x + inset, y + inset, s - inset * 2, (s - inset * 2) * 0.24, Math.max(1, r * 0.6));
    gfx.fill({ color: 0xFFFFFF, alpha: 0.26 });

    // Контур блока
    gfx.roundRect(x, y, s, s, r);
    gfx.stroke({ color: shadeColor(tint, 0.55), width: Math.max(1, s * 0.05), alpha: 0.9 });

    // Звезда-эмблема (светлая) по центру
    const outer = s * 0.30;
    const inner = outer * 0.45;
    const pts = starPoints(cx, cy, outer, inner);
    gfx.poly(pts);
    gfx.fill(0xFFF8E1);
    gfx.poly(pts);
    gfx.stroke({ color: shadeColor(tint, 0.55), width: Math.max(1, s * 0.02), alpha: 0.55, join: 'round' });
}
