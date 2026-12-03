// Внешний вид призовой («праздничной») игры. Модуль без Pixi: рисуем в
// переданный Graphics, поэтому его можно использовать и в тестах логики.
import { CHEST_VALUE } from './prize_field.js';

// Яркая праздничная палитра блоков-самоцветов.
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
export const PRIZE_CHEST_TINT = 0xC98A3C;
export const PRIZE_GOLD = 0xFFD24A;

let prizeVisualActive = false;

export function isPrizeVisualActive() {
    return prizeVisualActive;
}

export function setPrizeVisual(value) {
    prizeVisualActive = !!value;
}

// Цвет блока по значению клетки: в призовом режиме — своя яркая палитра.
export function getPrizeCellColor(val) {
    if (val === CHEST_VALUE) return PRIZE_CHEST_TINT;
    return PRIZE_PALETTE[(val - 1) % PRIZE_PALETTE.length] || PRIZE_PALETTE[0];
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

// Блок-сундучок: каждый блок массива на поздней стадии — маленький сундук.
export function drawChestBlock(gfx, x, y, size) {
    const s = size;
    const pad = s * 0.10;
    const bw = s - pad * 2;
    const bh = s - pad * 2;
    const r = Math.max(1, s * 0.10);

    // Тень
    gfx.roundRect(x + pad + s * 0.02, y + pad + s * 0.06, bw, bh, r);
    gfx.fill({ color: 0x160A22, alpha: 0.45 });

    // Корпус
    gfx.roundRect(x + pad, y + pad, bw, bh, r);
    gfx.fill(0x8B5A2B);

    // Крышка
    gfx.roundRect(x + pad, y + pad, bw, bh * 0.52, r);
    gfx.fill(0xB5793B);

    // Золотой стык крышки
    gfx.rect(x + pad, y + pad + bh * 0.46, bw, Math.max(1, bh * 0.09));
    gfx.fill(PRIZE_GOLD);

    // Замок и вертикальная полоса
    gfx.rect(x + pad + bw * 0.44, y + pad + bh * 0.16, Math.max(1, bw * 0.12), bh * 0.66);
    gfx.fill(PRIZE_GOLD);
    gfx.circle(x + s / 2, y + pad + bh * 0.58, Math.max(1, bw * 0.10));
    gfx.fill(0x6B3F12);

    // Блик на крышке
    gfx.roundRect(x + pad + bw * 0.12, y + pad + bh * 0.10, bw * 0.46, bh * 0.14, s * 0.05);
    gfx.fill({ color: 0xFFFFFF, alpha: 0.22 });
}
