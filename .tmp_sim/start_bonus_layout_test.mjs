// Геометрия стартового попапа «Несгораемая сумма»: панель в экране,
// элементы внутри панели и не налезают друг на друга.
import { updateLayout } from '../js/layout.js';

const SIZES = [
    [320, 568], [360, 640], [390, 844], [400, 800], [430, 932],
    [768, 1024], [820, 1180], [1200, 800], [1920, 1080],
];

const halfH = (font) => font * 0.62;

let fails = 0;
function check(label, ok, details = '') {
    if (!ok) fails++;
    if (!ok) console.log(`    ПРОВАЛ: ${label}${details ? ' — ' + details : ''}`);
}

for (const [w, h] of SIZES) {
    const l = updateLayout(w, h);
    const fw = l.boardPixelSize;
    const cx = l.boardX + fw / 2;
    const cy = l.boardY + fw / 2;

    const pw = fw * 0.82;
    const ph = fw * 0.70;
    const panelTop = cy - ph / 2;
    const panelBottom = cy + ph / 2;

    const shieldSize = fw * 0.10;
    const shieldY = -ph * 0.38;
    const labelFont = fw * 0.042;
    const labelY = -ph * 0.22;
    const valueFont = fw * 0.16;
    const valueY = ph * 0.05;
    const btnH = fw * 0.11;
    const btnW = pw * 0.62;
    const btnY = ph * 0.37;

    const shieldTop = shieldY - shieldSize / 2;
    const shieldBottom = shieldY + shieldSize / 2;
    const labelTop = labelY - halfH(labelFont);
    const labelBottom = labelY + halfH(labelFont);
    const valueTop = valueY - halfH(valueFont);
    const valueBottom = valueY + halfH(valueFont);
    const btnTop = btnY - btnH / 2;
    const btnBottom = btnY + btnH / 2;

    check('StartBonus: панель в экране',
        cx - pw / 2 >= 0 && cx + pw / 2 <= w && panelTop >= 0 && panelBottom <= h,
        `панель ${pw.toFixed(0)}x${ph.toFixed(0)} при экране ${w}x${h}`);
    check('StartBonus: ширина кнопки в панели', btnW <= pw);
    check('StartBonus: щит внутри панели',
        shieldTop >= -ph / 2 + 2 && shieldBottom <= ph / 2 - 2);
    check('StartBonus: подпись внутри панели',
        labelTop >= -ph / 2 && labelBottom <= ph / 2);
    check('StartBonus: значение внутри панели',
        valueTop >= -ph / 2 && valueBottom <= ph / 2);
    check('StartBonus: кнопка внутри панели',
        btnTop >= -ph / 2 && btnBottom <= ph / 2);
    check('StartBonus: щит не налезает на подпись', shieldBottom <= labelTop + 0.5);
    check('StartBonus: подпись не налезает на значение', labelBottom <= valueTop + 0.5);
    check('StartBonus: значение не налезает на кнопку', valueBottom <= btnTop + 0.5);

    console.log(`${w}x${h}: cell=${l.cellSize.toFixed(1)}, поле=${fw.toFixed(0)} — проверено`);
}

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
process.exit(fails === 0 ? 0 : 1);
