import { initRender, onResize, app, drawBoard, drawQueue, drawBackground, getCellColor, resetPlaceFx } from './render.js';
import { updateLayout } from './layout.js';
import { initBoard, getHasHammer, isGameStuck, loadBestScore, isGameOver, resetGame, getTotalScore, findRescueCells, getProtectedScore, addStartingScore } from './core.js';
import { initQueue, getQueue, replaceWithHammer, resetQueue } from './pieces.js';
import { initDrag } from './drag.js';
import { initSound, playGameOver } from './sound.js';
import { initPrizeMode, stopPrizeGame, isPrizeBusy, startPrizeGame } from './prize_mode.js';
import { initFloraMode, stopFloraGame, isFloraBusy, startFloraGame } from './prize_flora_mode.js';
import { resetPrizeProgress } from './prize_state.js';
import { 
    initEffects, 
    blockFlickerActive, 
    blockFlickerJustEnded, 
    resetBlockFlickerEnded, 
    bgOverrideColor,
    updateBackgroundEffect,
    startGrayWave,
    updateGrayWave,
    isGrayWaveActive,
    blockDie
} from './effects.js';
import { initUI, drawUI, uiLayer, showGameOver, hideGameOver, showStartBonus, resetScoreDisplay, isStartBonusVisible, isGameOverVisible, isPrizeIntroVisible, showPrizeIntro } from './ui.js';
import { getCurrentTheme } from './theme.js';
import { initYSDK, gameReady, showRewardAd, showInterstitial } from './ysdk.js';
import { initScene, checkIntroComplete } from './intro.js';

// --- Блокировка альбомной ориентации ---
const orientationBlocker = document.getElementById('orientation-blocker');

function checkOrientation() {
    if (!orientationBlocker) return;
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const isLandscape = window.matchMedia("(orientation: landscape)").matches;
    
    if (isMobile && isLandscape) {
        orientationBlocker.classList.add('active');
    } else {
        orientationBlocker.classList.remove('active');
    }
}

// Проверяем сразу и подписываемся на изменения
checkOrientation();
window.addEventListener('resize', checkOrientation);
window.addEventListener('orientationchange', checkOrientation);

async function loadFont() {
    const FONTS = [
        { family: 'Pacifico', url: 'url(fonts/rubik-black.ttf)' },
        // Noto Emoji — монохромные эмодзи (значок «палец вверх» и т.п.)
        { family: 'NotoEmoji', url: 'url(fonts/NotoEmoji.ttf)' },
    ];

    await Promise.all(FONTS.map(async ({ family, url }) => {
        const font = new FontFace(family, url);
        document.fonts.add(font);
        try {
            await font.load();
            console.log(`Шрифт ${family} загружен`);
        } catch (e) {
            console.error(`Ошибка загрузки шрифта ${family}:`, e);
        }
    }));

    // Самопроверка: доступен ли значок для всплывающих чисел
    console.log('NotoEmoji, 👍 доступен:', document.fonts.check('24px NotoEmoji', '👍'));
}

async function start() {
    await loadFont();
    initSound();
    await initYSDK();

    await initRender();
    loadBestScore();
    initScene();

    updateLayout(app.screen.width, app.screen.height);
    drawBackground();
    drawBoard();
    drawQueue();

    initEffects();

    let justRescued = false;
    let rescueAdUsed = false;

    // Несгораемая сумма: половина рекорда. Показываем её перед новой игрой,
    // а по кнопке «СТАРТ» зачисляем в счёт (число перелетает в верхнюю панель).
    const openStartBonus = () => {
        const amount = getProtectedScore();
        if (amount <= 0) return;
        resetScoreDisplay();
        showStartBonus(amount, () => addStartingScore(amount));
    };

    const onRestart = () => {
        showInterstitial(() => {
            hideGameOver();
            stopPrizeGame();        // выходим из призовой игры, если она шла
            stopFloraGame();        // и из цветочной призовой, если шла
            resetPrizeProgress();   // прогресс призов сбрасывается на новой игре
            resetGame();
            resetQueue();
            resetPlaceFx();         // сбрасываем незавершённую анимацию установки
            justRescued = false;
            rescueAdUsed = false;
            initScene();
            drawBoard();
            drawQueue();
            drawUI();
            checkStuck();
            openStartBonus();
        });
    };

    const onRescue = () => {
        if (rescueAdUsed) return;

        showRewardAd(
            () => {
                rescueAdUsed = true;
                hideGameOver();

                const queue = getQueue();
                let hasHammerInQueue = false;
                for (const shape of queue) {
                    if (shape.isHammer) {
                        hasHammerInQueue = true;
                        break;
                    }
                }

                if (!hasHammerInQueue && queue.length > 0) {
                    replaceWithHammer(0);
                }

                justRescued = true;
                drawBoard();
                drawQueue();
                drawUI();
            },
            () => {
                console.log('Не удалось показать рекламу');
            }
        );
    };

    initUI(onRestart, onRescue);
    drawUI();

    gameReady();

    openStartBonus();

    const checkStuck = () => {
        // Пока массив призовой игры «оседает» или открыт попап входа в приз,
        // поле ещё меняется — не оцениваем.
        if (isPrizeBusy() || isFloraBusy() || isPrizeIntroVisible()) return;

        const queue = getQueue();
        if (getHasHammer() && isGameStuck(queue) && !queue[0].isHammer) {
            replaceWithHammer(0);
            drawQueue();
        }

        if (justRescued) {
            let hasHammerInQueue = false;
            for (const shape of queue) {
                if (shape.isHammer) {
                    hasHammerInQueue = true;
                    break;
                }
            }
            if (hasHammerInQueue) {
                return;
            }
            justRescued = false;
        }

        if (isGameOver(queue)) {
            playGameOver();
            startGrayWave();
            setTimeout(() => {
                showGameOver(getTotalScore(), !rescueAdUsed);
            }, 1500);
        }
    };

    checkStuck();

    // Призовая игра: после «оседания» массива поле переоцениваем заново
    // (game over / автоподстановка молотка), поэтому передаём checkStuck.
    initPrizeMode({ onFieldSettled: checkStuck });
    initFloraMode({ onFieldSettled: checkStuck });

    // Быстрый просмотр призовых игр без долгого комбо:
    //   index.html?prize=1 — призовая (массив сверху вниз),
    //   index.html?prize=2 — цветочная (массив справа налево),
    //   index.html?prize=3 — вулканическая (массив сверху вниз, вулкан).
    const prizeParam = new URLSearchParams(window.location.search).get('prize');
    if (prizeParam !== null) {
        const isFloraDemo = prizeParam === '2';
        const isVolcanoDemo = prizeParam === '3';
        const tryStartPrizeDemo = () => {
            if (isStartBonusVisible() || isGameOverVisible()) {
                setTimeout(tryStartPrizeDemo, 400);
                return;
            }
            if (isFloraDemo) {
                showPrizeIntro(() => startFloraGame(), {
                    title: 'ЦВЕТОЧНЫЙ ПРИЗ',
                    hint: 'Массив едет справа налево.\nУбирайте ВЕРТИКАЛЬНЫЕ линии —\nсправа приезжают новые столбцы.',
                });
            } else if (isVolcanoDemo) {
                showPrizeIntro(() => startPrizeGame('volcanic'), {
                    title: 'ВУЛКАНИЧЕСКИЙ ПРИЗ',
                    hint: 'Поле заполнено «раскалённым камнем».\nУбирайте ГОРИЗОНТАЛЬНЫЕ линии —\nмассив опускается, сверху приезжают новые.',
                });
            } else {
                showPrizeIntro(() => startPrizeGame());
            }
        };
        setTimeout(tryStartPrizeDemo, 600);
    }

    initDrag((result) => {
        drawBoard();
        drawQueue();
        drawUI();
        checkIntroComplete();
        checkStuck();
    });

    app.ticker.add(() => {
        if (blockFlickerActive) {
            drawBoard();
        }
        if (blockFlickerJustEnded) {
            drawBoard();
            resetBlockFlickerEnded();
        }

        if (isGrayWaveActive()) {
            updateGrayWave();
            drawBoard();
        }

        const bgChanged = updateBackgroundEffect();
        if (bgChanged) {
            drawBackground();
        }
    });

    onResize((w, h) => {
        updateLayout(w, h);
        drawBackground();
        drawBoard();
        drawQueue();

        uiLayer.removeChildren();
        initUI(onRestart, onRescue);
        drawUI();
    });
}

start();