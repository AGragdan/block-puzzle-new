// Геометрия HUD: проверяем, что при разных размерах экрана панель не наезжает
// на поле, а подписи/иконки не вылезают за её пределы. Формулы повторяют buildUI.
import { updateLayout } from '../js/layout.js';

const SIZES = [
    [320, 568], [360, 640], [390, 844], [400, 800], [430, 932],
    [768, 1024], [820, 1180], [1200, 800], [1920, 1080],
];

let fails = 0;

for (const [w, h] of SIZES) {
    const l = updateLayout(w, h);
    const cell = l.cellSize;

    const panelMargin = cell * 0.4;
    const panelH = cell * 2.0;
    const panelY = panelMargin;
    const panelBottom = panelY + panelH;
    const shadowBottom = panelBottom + 3 * 1.8;

    // элементы
    const scoreFont = cell * 0.95;
    const scoreCenterY = panelY + panelH * 0.58;
    const scoreTop = scoreCenterY - scoreFont / 2;
    const scoreBottom = scoreCenterY + scoreFont / 2;

    const scoreLabelY = panelY + cell * 0.42;
    const scoreLabelBottom = scoreLabelY + cell * 0.1;

    const bestLabelY = panelY + cell * 0.52;
    const bestValueY = panelY + cell * 0.95;
    const bestValueTop = bestValueY - cell * 0.18;
    const hammerBottom = panelY + cell * 1.55 + cell * 0.4;
    const glowBottom = panelY + panelH * 0.58 + cell * 0.8;

    const checks = [
        ['панель не наезжает на поле', shadowBottom <= l.boardY + 2],
        ['счёт внутри панели', scoreTop > panelY && scoreBottom < panelBottom],
        ['подпись «СЧЁТ» не налезает на число', scoreLabelBottom <= scoreTop + 0.5],
        ['подпись «РЕКОРД» не налезает на значение', bestLabelY + cell * 0.11 <= bestValueTop],
        ['молоток внутри панели', hammerBottom <= panelBottom],
        ['свечение не уходит ниже панели', glowBottom <= panelBottom + cell * 0.1],
    ];

    const bad = checks.filter(([, ok]) => !ok);
    fails += bad.length;

    console.log(`${w}x${h}: cell=${cell.toFixed(1)} панель [${panelY.toFixed(0)}..${panelBottom.toFixed(0)}] `
        + `тень до ${shadowBottom.toFixed(0)}, поле с ${l.boardY.toFixed(0)} — `
        + (bad.length === 0 ? 'OK' : 'ПРОБЛЕМЫ: ' + bad.map(([n]) => n).join('; ')));
}

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
