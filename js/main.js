import { initRender, onResize, app, drawBoard, drawQueue, drawBackground, getCellColor, resetPlaceFx } from './render.js';
import { updateLayout } from './layout.js';
import { initBoard, getHasHammer, isGameStuck, loadBestScore, isGameOver, resetGame, getTotalScore, findRescueCells } from './core.js';
import { initQueue, getQueue, replaceWithHammer, resetQueue } from './pieces.js';
import { initDrag } from './drag.js';
import { initSound, playGameOver } from './sound.js';
import { initPrizeMode, stopPrizeGame, isPrizeModeActive, startPrizeGame } from './prize_mode.js';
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
import { initUI, drawUI, uiLayer, showGameOver, hideGameOver, isGameOverVisible, isPrizeIntroVisible, showPrizeIntro, isSuperPrizeVisible, isRecordVisible, isNoMovesPopupVisible } from './ui.js';
import { resetScoreShow } from './score_show.js';
import { getCurrentTheme } from './theme.js';
import { initPlatform, gameReady, gameplayStart, gameplayStop, showRewardAd, showInterstitial } from './platform.js';
import { initScene, checkIntroComplete } from './intro.js';
import { initTutorial, startTutorial, stopTutorial, markTutorialDone } from './tutorial.js';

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

// Долгое нажатие по полю не должно открывать контекстное меню (выделение
// текста уже отключено в CSS).
document.addEventListener('contextmenu', (e) => e.preventDefault());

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
    await initPlatform();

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

    const onRestart = () => {
        showInterstitial(() => {
            hideGameOver();
            stopPrizeGame();        // выходим из призовой игры, если она шла
            resetGame();
            resetQueue();
            resetPlaceFx();         // сбрасываем незавершённую анимацию установки
            resetScoreShow();       // ...и незавершённый показ очков за установку
            justRescued = false;
            rescueAdUsed = false;
            initScene();
            drawBoard();
            drawQueue();
            drawUI();
            checkStuck();
            gameplayStart();
            startTutorial();        // если первый ход так и не сделан — подсказка снова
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
                gameplayStart();
            },
            () => {
                console.log('Не удалось показать рекламу');
            }
        );
    };

    initUI(onRestart, onRescue);
    drawUI();

    // Сообщаем платформе, что игра загружена и игрок может играть.
    gameReady();
    gameplayStart();

    const checkStuck = () => {
        // Пока открыт попап входа в приз или идёт призовая игра — поле живёт по
        // своим правилам, обычные проверки (молоток, game over) не применяем.
        if (isPrizeModeActive() || isPrizeIntroVisible()) return;

        const queue = getQueue();
        if (getHasHammer() && isGameStuck(queue) && queue[0] && !queue[0].isHammer) {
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
            gameplayStop();
            playGameOver();
            startGrayWave();
            setTimeout(() => {
                showGameOver(getTotalScore(), !rescueAdUsed);
            }, 1500);
        }
    };

    checkStuck();

    // Призовая игра: после выхода в обычный режим поле переоцениваем заново
    // (game over / автоподстановка молотка), поэтому передаём checkStuck.
    initPrizeMode({ onFieldSettled: checkStuck });

    // Обучающая подсказка первого хода (рука с пальцем тянет первую фигуру
    // на поле): показывается, пока игрок не поставит свою первую фигуру.
    initTutorial();
    startTutorial();

    // Потеря фокуса/скрытие вкладки — геймплей на паузе (звук глушится в
    // sound.js). При возврате продолжаем, если не открыт какой-либо попап.
    const gameplayBlockedByPopup = () => isGameOverVisible() || isPrizeIntroVisible()
        || isSuperPrizeVisible() || isRecordVisible() || isNoMovesPopupVisible();

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) gameplayStop();
        else if (!gameplayBlockedByPopup()) gameplayStart();
    });
    window.addEventListener('blur', gameplayStop);
    window.addEventListener('focus', () => {
        if (!gameplayBlockedByPopup()) gameplayStart();
    });

    // Быстрый просмотр призовой игры без долгого комбо: index.html?prize=1
    const prizeParam = new URLSearchParams(window.location.search).get('prize');
    if (prizeParam !== null) {
        const tryStartPrizeDemo = () => {
            if (isGameOverVisible()) {
                setTimeout(tryStartPrizeDemo, 400);
                return;
            }
            showPrizeIntro(() => startPrizeGame());
        };
        setTimeout(tryStartPrizeDemo, 600);
    }

    initDrag((result) => {
        markTutorialDone();     // первая установленная фигура — подсказка больше не нужна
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

        // Раскладка изменилась — подсказка пересоздаётся под новые координаты.
        stopTutorial();
        startTutorial();
    });
}

start();