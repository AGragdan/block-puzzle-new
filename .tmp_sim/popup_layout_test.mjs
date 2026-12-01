// Геометрия попапа «Новый рекорд» и экрана Game Over: проверяем, что панели
// помещаются на экран, а тексты и кнопки — внутрь панели и не налезают друг
// на друга. Формулы повторяют buildRecordPopup / buildGameOverScreen.
import { updateLayout } from '../js/layout.js';

const SIZES = [
    [320, 568], [360, 640], [390, 844], [400, 800], [430, 932],
    [768, 1024], [820, 1180], [1200, 800], [1920, 1080],
];

// Приблизительная полувысота строки текста (Pacifico рисует крупно)
const halfH = (font) => font * 0.62;

let fails = 0;

function check(label, ok, details = '') {
    if (!ok) fails++;
    if (!ok) console.log(`    ПРОВАЛ: ${label}${details ? ' — ' + details : ''}`);
    return ok;
}

for (const [w, h] of SIZES) {
    const l = updateLayout(w, h);
    const fw = l.boardPixelSize;
    const cx = l.boardX + fw / 2;
    const cy = l.boardY + fw / 2;

    // ---------- Game Over ----------
    const goW = fw * 0.86;
    const goH = fw * 0.98;
    const goLeft = cx - goW / 2;
    const goRight = cx + goW / 2;
    const goTop = cy - goH / 2;
    const goBottom = cy + goH / 2;

    const goTitleY = cy - goH * 0.34;
    const goSubY = cy - goH * 0.22;
    const goLabelY = cy - goH * 0.07;
    const goValueY = cy + goH * 0.07;
    const goBtnH = fw * 0.105;
    const goBtnW = goW * 0.78;
    const goRestartY = cy + goH * 0.24;
    const goRescueY = cy + goH * 0.375;
    const goHintY = cy + goH * 0.465;

    const goTitleBottom = goTitleY + halfH(fw * 0.13);
    const goSubTop = goSubY - halfH(fw * 0.045);
    const goSubBottom = goSubY + halfH(fw * 0.045);
    const goLabelTop = goLabelY - halfH(fw * 0.033);
    const goLabelBottom = goLabelY + halfH(fw * 0.033);
    const goValueTop = goValueY - halfH(fw * 0.12);
    const goValueBottom = goValueY + halfH(fw * 0.12);
    const goRestartTop = goRestartY - goBtnH / 2;
    const goRestartBottom = goRestartY + goBtnH / 2;
    const goRescueTop = goRescueY - goBtnH / 2;
    const goRescueBottom = goRescueY + goBtnH / 2;
    const goHintTop = goHintY - halfH(fw * 0.03);
    const goHintBottom = goHintY + halfH(fw * 0.03);

    check('GameOver: панель в экране', goLeft >= 0 && goRight <= w && goTop >= 0 && goBottom <= h,
        `панель [${goLeft.toFixed(0)}..${goRight.toFixed(0)}]x[${goTop.toFixed(0)}..${goBottom.toFixed(0)}], экран ${w}x${h}`);
    check('GameOver: кнопки по ширине панели', goBtnW <= goW);
    check('GameOver: заголовок внутри панели', goTitleY - halfH(fw * 0.13) >= goTop + 2 && goTitleBottom <= goBottom - 2);
    check('GameOver: подзаголовок внутри панели', goSubTop >= goTop && goSubBottom <= goBottom);
    check('GameOver: подпись счёта внутри панели', goLabelTop >= goTop && goLabelBottom <= goBottom);
    check('GameOver: значение счёта внутри панели', goValueTop >= goTop && goValueBottom <= goBottom);
    check('GameOver: кнопка «Играть» внутри панели', goRestartTop >= goTop && goRestartBottom <= goBottom);
    check('GameOver: кнопка «Молоток» внутри панели', goRescueTop >= goTop && goRescueBottom <= goBottom);
    check('GameOver: подсказка внутри панели', goHintTop >= goTop && goHintBottom <= goBottom);
    check('GameOver: заголовок не налезает на подзаголовок', goTitleBottom <= goSubTop + 0.5);
    check('GameOver: подзаголовок не налезает на подпись счёта', goSubBottom <= goLabelTop + 0.5);
    check('GameOver: подпись счёта не налезает на значение', goLabelBottom <= goValueTop + 0.5);
    check('GameOver: значение не налезает на кнопку', goValueBottom <= goRestartTop + 0.5);
    check('GameOver: кнопки не налезают друг на друга', goRestartBottom <= goRescueTop + 0.5);
    check('GameOver: кнопка не налезает на подсказку', goRescueBottom <= goHintTop + 0.5);

    // ---------- Новый рекорд ----------
    const rpW = fw * 0.82;
    const rpH = fw * 0.72;
    const rpTop = cy - rpH / 2;
    const rpBottom = cy + rpH / 2;

    const starY = -rpH * 0.3;
    const rpTitleY = -rpH * 0.13;
    const rpLabelY = rpH * 0.02;
    const rpValueY = rpH * 0.17;
    const rpBtnH = fw * 0.12;
    const rpBtnW = rpW * 0.5;
    const rpBtnY = rpH * 0.375;

    const starBottom = starY + halfH(fw * 0.11);
    const rpTitleTop = rpTitleY - halfH(fw * 0.075);
    const rpTitleBottom = rpTitleY + halfH(fw * 0.075);
    const rpLabelTop = rpLabelY - halfH(fw * 0.035);
    const rpLabelBottom = rpLabelY + halfH(fw * 0.035);
    const rpValueTop = rpValueY - halfH(fw * 0.13);
    const rpValueBottom = rpValueY + halfH(fw * 0.13);
    const rpBtnTop = rpBtnY - rpBtnH / 2;
    const rpBtnBottom = rpBtnY + rpBtnH / 2;

    check('Record: панель в экране', rpTop >= 0 && rpBottom <= h && cx - rpW / 2 >= 0 && cx + rpW / 2 <= w);
    check('Record: звезда внутри панели',
        starY - halfH(fw * 0.11) >= -rpH / 2 + 2 && starY + halfH(fw * 0.11) <= rpH / 2 - 2);
    check('Record: заголовок внутри панели', rpTitleTop >= -rpH / 2 && rpTitleBottom <= rpH / 2);
    check('Record: подпись внутри панели', rpLabelTop >= -rpH / 2 && rpLabelBottom <= rpH / 2);
    check('Record: значение внутри панели', rpValueTop >= -rpH / 2 && rpValueBottom <= rpH / 2);
    check('Record: кнопка внутри панели',
        rpBtnTop >= -rpH / 2 && rpBtnBottom <= rpH / 2 && rpBtnW <= rpW);
    check('Record: звезда не налезает на заголовок', starBottom <= rpTitleTop + 0.5);
    check('Record: заголовок не налезает на подпись', rpTitleBottom <= rpLabelTop + 0.5);
    check('Record: подпись не налезает на значение', rpLabelBottom <= rpValueTop + 0.5);
    check('Record: значение не налезает на кнопку', rpValueBottom <= rpBtnTop + 0.5);

    console.log(`${w}x${h}: cell=${l.cellSize.toFixed(1)}, поле=${fw.toFixed(0)} — проверено`);
}

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
process.exit(fails === 0 ? 0 : 1);
