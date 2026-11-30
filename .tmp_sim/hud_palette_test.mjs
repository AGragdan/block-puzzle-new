// Проверка палитры HUD: цвета карточки считаются из theme.boardBg,
// белый текст должен читаться, а карточка — не быть чёрной.
import fs from 'node:fs';
import { paperTheme } from '../js/themes/paper.js';
import { neonTheme } from '../js/themes/neon.js';
import { iceTheme } from '../js/themes/ice.js';

const src = fs.readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');

function cut(marker) {
    const start = src.indexOf(marker);
    if (start < 0) throw new Error('не найдено: ' + marker);
    const rest = src.slice(start);
    const m = rest.match(/^}\s*$/m);
    if (!m) throw new Error('не найден конец: ' + marker);
    return rest.slice(0, m.index + 1);
}

const code = ['function rgbToHsl(', 'function hslToRgb(', 'function luminance(', 'function buildHudPalette(']
    .map(cut)
    .join('\n');

function makePalette(boardBg) {
    const factory = new Function('getCurrentTheme', code + '\nreturn buildHudPalette;');
    return factory(() => ({ boardBg }))();
}

function hueOf(color) {
    const r = ((color >> 16) & 0xff) / 255;
    const g = ((color >> 8) & 0xff) / 255;
    const b = (color & 0xff) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max === min) return 0;
    const d = max - min;
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return h * 60;
}

function lightnessOf(color) {
    const ch = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff].map(v => v / 255);
    return (Math.max(...ch) + Math.min(...ch)) / 2;
}

// относительная яркость и контраст с белым
function luminance(color) {
    const ch = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff].map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

const contrastWithWhite = (color) => 1.05 / (luminance(color) + 0.05);
const hex = (n) => '0x' + n.toString(16).toUpperCase().padStart(6, '0');

const themes = [['Бумага', paperTheme], ['Неон', neonTheme], ['Лёд', iceTheme]];
let fails = 0;

for (const [name, theme] of themes) {
    const hud = makePalette(theme.boardBg);
    const cTop = contrastWithWhite(hud.top);
    const cBottom = contrastWithWhite(hud.bottom);
    const lum = luminance(hud.bottom);

    const okContrast = cTop >= 4.0 && cBottom >= 4.5;
    const notBlack = lum > 0.015;
    const hueDiff = Math.abs(((hueOf(hud.top) - hueOf(theme.boardBg) + 540) % 360) - 180);
    const sameHue = hueDiff < 3;
    const boardL = lightnessOf(theme.boardBg);
    // Светлое поле → карточка темнее поля; тёмное поле → карточка светлее (выступает над ним)
    const separated = boardL > 0.5
        ? lightnessOf(hud.top) < boardL
        : lightnessOf(hud.top) > boardL;

    const ok = okContrast && notBlack && sameHue && separated;
    if (!ok) fails++;

    console.log(`${name}: поле ${hex(theme.boardBg)} (L ${lightnessOf(theme.boardBg).toFixed(2)}) → `
        + `верх ${hex(hud.top)} (L ${lightnessOf(hud.top).toFixed(2)}, контраст ${cTop.toFixed(1)}:1), `
        + `низ ${hex(hud.bottom)} (${cBottom.toFixed(1)}:1), тон отличается на ${hueDiff.toFixed(1)}° — `
        + (ok ? 'OK' : 'ПРОВАЛ: ' + [
            !okContrast && 'контраст',
            !notBlack && 'слишком тёмно',
            !sameHue && 'другой тон',
            !separated && 'не отделяется от поля',
        ].filter(Boolean).join(', ')));
}

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
