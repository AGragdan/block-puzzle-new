// Проверка светлой схемы: фон / поле / панель — три светлых гармонирующих оттенка.
import { paperTheme } from '../js/themes/paper.js';

const hex = (n) => '0x' + n.toString(16).toUpperCase().padStart(6, '0');

function hsl(color) {
    const r = ((color >> 16) & 0xff) / 255;
    const g = ((color >> 8) & 0xff) / 255;
    const b = (color & 0xff) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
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

const hueDist = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

const bg = hsl(paperTheme.background);
const board = hsl(paperTheme.boardBg);
const panelTop = hsl(paperTheme.ui.panelTop);
const panelBottom = hsl(paperTheme.ui.panelBottom);

console.log(`Фон    ${hex(paperTheme.background)}: H ${bg.h.toFixed(0)}° S ${(bg.s * 100).toFixed(0)}% L ${bg.l.toFixed(2)}`);
console.log(`Поле   ${hex(paperTheme.boardBg)}: H ${board.h.toFixed(0)}° S ${(board.s * 100).toFixed(0)}% L ${board.l.toFixed(2)}`);
const rim = hsl(paperTheme.ui.rim);
console.log(`Панель ${hex(paperTheme.ui.panelTop)} → ${hex(paperTheme.ui.panelBottom)}: `
    + `H ${panelTop.h.toFixed(0)}° S ${(panelTop.s * 100).toFixed(0)}% L ${panelTop.l.toFixed(2)}`);
console.log(`Рамка  ${hex(paperTheme.ui.rim)}: H ${rim.h.toFixed(0)}° S ${(rim.s * 100).toFixed(0)}% L ${rim.l.toFixed(2)}`);

const checks = [
    ['фон — голубой (H 185..240)', bg.h >= 185 && bg.h <= 240],
    ['фон светлый (L ≥ 0.85)', bg.l >= 0.85],
    ['поле светлое (L ≥ 0.70)', board.l >= 0.70],
    ['поле в той же гамме, что фон (ΔH < 20°)', hueDist(board.h, bg.h) < 20],
    ['поле отличается от фона по светлоте (ΔL ≥ 0.03)', Math.abs(board.l - bg.l) >= 0.03],
    ['панель ровно того же цвета, что поле',
        paperTheme.ui.panelTop === paperTheme.boardBg && paperTheme.ui.panelBottom === paperTheme.boardBg],
    ['рамка синяя (H 185..245)', rim.h >= 185 && rim.h <= 245],
    ['рамка темнее панели (видна на ней)', rim.l < panelTop.l - 0.15],
    ['сетка поля темнее поля', hsl(paperTheme.gridColor).l < board.l],
    ['палитра блоков сохранена (7 цветов)',
        Array.isArray(paperTheme.palette) && paperTheme.palette.length === 7
        && paperTheme.palette[0] === 0x4CAF50 && paperTheme.palette[3] === 0xAB47BC],
];

console.log('');
for (const [name, ok] of checks) console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${name}`);
console.log('\nИтог:', checks.every(([, ok]) => ok) ? 'OK' : 'ПРОВАЛ');
