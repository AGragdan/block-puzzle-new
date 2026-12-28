let audioCtx = null;
let isUnlocked = false;
let isMuted = false;

export function initSound() {
    const unlock = () => {
        if (isUnlocked) return;
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            audioCtx = new AudioContext();
            isUnlocked = true;
            console.log('Звук разблокирован');
            
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
            window.removeEventListener('touchstart', unlock);
        } catch (e) {
            console.error('Не удалось создать AudioContext:', e);
        }
    };

    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock);

    // При потере фокуса или скрытии вкладки звук останавливается (mute не
    // меняется); вернулись — продолжаем, если звук не выключен кнопкой mute.
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) pauseAudio();
        else resumeAudio();
    });
    window.addEventListener('blur', pauseAudio);
    window.addEventListener('focus', resumeAudio);
}

// Пауза/продолжение звука при потере фокуса (mute не меняется).
function pauseAudio() {
    if (audioCtx && audioCtx.state === 'running') {
        audioCtx.suspend();
    }
}

function resumeAudio() {
    if (!isMuted && audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

export function toggleMute() {
    isMuted = !isMuted;
    if (audioCtx) {
        if (isMuted) {
            audioCtx.suspend();
        } else {
            audioCtx.resume();
        }
    }
    return isMuted;
}

export function getMuted() {
    return isMuted;
}

// --- Вспомогательные функции для звука ---

// Частота ноты по MIDI-номеру (69 = ля первой октавы = 440 Гц).
function noteFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

// Гармонические обертоны нейлоновой струны: [номер гармоники, амплитуда,
// доля длительности]. Высокие гармоники тихие и гаснут быстрее — звук мягкий,
// «глуховатый», как у нейлона (а не звонкий металл).
const STRING_PARTIALS = [
    [1, 1.0, 1.0],
    [2, 0.5, 0.78],
    [3, 0.26, 0.56],
    [4, 0.13, 0.4],
    [5, 0.07, 0.28],
    [6, 0.04, 0.2],
];

// Щипок нейлоновой струны: гармонические обертоны с мягкой атакой (6 мс) и
// экспоненциальным затуханием, все через низкочастотный фильтр — он и делает
// тембр глуховатым. Плюс короткий тихий «щелчок» пальца по струне.
// midi — номер ноты, delay — задержка старта (с), brightness < 1 — ещё глуше,
// pick — громкость щелчка пальца (0 — без щелчка).
function playString(midi, { duration = 0.55, volume = 0.14, delay = 0, brightness = 0.8, pick = 1 } = {}) {
    if (!audioCtx || isMuted || audioCtx.state !== 'running') return;

    const t0 = audioCtx.currentTime + delay;
    const base = noteFreq(midi);

    // Тембр: срез верха тем ниже, чем ниже нота; brightness двигает его.
    const tone = audioCtx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(
        Math.min(5200, (700 + base * 2.1) * (0.75 + 0.5 * brightness)), t0);
    tone.Q.value = 0.7;
    tone.connect(audioCtx.destination);

    for (const [n, amp, decay] of STRING_PARTIALS) {
        const freq = base * n;
        if (freq > 12000) continue;              // выше слышимого — не тратим голоса
        const partDur = Math.max(0.08, duration * decay);
        const peak = volume * amp * (n > 2 ? brightness : 1);

        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.006);      // мягкий щипок
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + partDur);

        osc.connect(gain);
        gain.connect(tone);
        osc.start(t0);
        osc.stop(t0 + partDur + 0.02);
    }

    playPickNoise(volume * 0.3 * pick, delay);
}

// Короткий глухой «щелчок» пальца по струне (25 мс, узкая полоса ~1.5 кГц).
function playPickNoise(volume = 0.04, delay = 0) {
    if (!audioCtx || isMuted || audioCtx.state !== 'running' || volume <= 0) return;

    const t0 = audioCtx.currentTime + delay;
    const dur = 0.025;
    const frames = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
    const buffer = audioCtx.createBuffer(1, frames, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, t0);
    filter.Q.value = 0.8;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    source.start(t0);
    source.stop(t0 + dur);
}

// Глухой низкий удар (для молотка): короткий «проваливающийся» тон.
function playThump(duration = 0.14, volume = 0.16, delay = 0) {
    if (!audioCtx || isMuted || audioCtx.state !== 'running') return;

    const t0 = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t0);
    osc.frequency.exponentialRampToValueAtTime(60, t0 + duration);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
}

// --- Звуковые события (глуховатые щипки нейлоновой струны) ---

// Пентатоника «до мажор»: из неё выбирается нота установки, поэтому любые
// два хода подряд звучат согласованно и складываются в мелодию.
const PLACE_NOTES = [72, 74, 76, 79, 81];   // до, ре, ми, соль, ля
let lastPlaceNote = -1;

// Установка фигуры: мягкий короткий щипок струны.
export function playPlace() {
    let midi = PLACE_NOTES[Math.floor(Math.random() * PLACE_NOTES.length)];
    if (midi === lastPlaceNote) {
        midi = PLACE_NOTES[(PLACE_NOTES.indexOf(midi) + 1) % PLACE_NOTES.length];
    }
    lastPlaceNote = midi;
    playString(midi, { duration: 0.5, volume: 0.12, brightness: 0.7 });
}

// Убранная линия: РОВНО ОДИН щипок струны — не аккорд, не арпеджио, без
// второго звука поверх (щипок установки в этот момент не играет).
// Тембр отличается от установки: нота ниже и звучит дольше.
//
// Цепочка комбо: с каждой следующей линией подряд (comboLines) нота на
// ступень выше по гамме ДО МАЖОР. Старт взят достаточно низко (до первой
// октавы, C4), чтобы диапазона хватило на всю цепочку без сбросов:
//   1..7  — C4 D4 E4 F4 G4 A4 B4 (первая октава),
//   8..12 — C5 D5 E5 F5 G5 (к 12-й ступени — ТОП),
//   13..  — A5 B5 C6 — запас; дальше нота держится на C6.
const LINE_SCALE = [
    60, 62, 64, 65, 67, 69, 71,   // до–ре–ми–фа–соль–ля–си (C4…B4)
    72, 74, 76, 77, 79,           // до–ре–ми–фа–соль (C5…G5, 12-я ступень — ТОП)
    81, 83, 84,                   // ля–си–до (A5…C6) — запас на серию сверх ТОП
];

export function playLine(comboLines = 1) {
    const n = Math.min(Math.max(1, Math.floor(comboLines) || 1), LINE_SCALE.length);
    const midi = LINE_SCALE[n - 1];
    playString(midi, { duration: 0.9, volume: 0.2, brightness: 0.85, pick: 0.4 });
}

// Молоток: низкий приглушённый щипок + глухой удар.
export function playHammer() {
    playString(45, { duration: 0.5, volume: 0.17, brightness: 0.5 });    // ля малой октавы
    playThump(0.14, 0.15);
}

// Game Over: грустный нисходящий мотив (ля–фа–ре) приглушёнными струнами.
export function playGameOver() {
    playString(69, { duration: 1.0, volume: 0.15, brightness: 0.8 });
    playString(65, { duration: 1.1, volume: 0.14, delay: 0.16, brightness: 0.8 });
    playString(62, { duration: 1.4, volume: 0.15, delay: 0.32, brightness: 0.75 });
}

// --- Призовая игра ---

// Старт призовой игры: короткая праздничная фанфара щипками (до–ми–соль–до).
export function playPrizeStart() {
    playString(72, { duration: 0.6, volume: 0.13, brightness: 0.9 });
    playString(76, { duration: 0.6, volume: 0.13, delay: 0.09, brightness: 0.9 });
    playString(79, { duration: 0.7, volume: 0.14, delay: 0.18, brightness: 0.9 });
    playString(84, { duration: 1.0, volume: 0.16, delay: 0.27, brightness: 0.95 });
}

// Установка фигуры в призовой игре: 6 фигур — 6 звуков, каждый следующий
// выше по тону (гамма до мажор от до первой октавы: C5 D5 E5 F5 G5 A5).
// Номер устанавливаемой фигуры (1..6) передаёт drag.js.
const PRIZE_PLACE_NOTES = [72, 74, 76, 77, 79, 81];
export function playPrizePlace(step = 1) {
    const n = Math.min(Math.max(1, Math.floor(step) || 1), PRIZE_PLACE_NOTES.length);
    playString(PRIZE_PLACE_NOTES[n - 1], { duration: 0.6, volume: 0.13, brightness: 0.9 });
}

// Суперприз: восходящее арпеджио и финальный аккорд «боем» (струны входят
// чуть по очереди, как при ударе по струнам). Начинается с задержкой
// PRIZE_WIN_DELAY — чтобы не накладываться на звук последней (6-й) установки.
const PRIZE_WIN_DELAY = 0.35;
export function playPrizeWin() {
    const arp = [72, 76, 79, 84, 88, 91];
    arp.forEach((midi, i) => {
        playString(midi, { duration: 0.8, volume: 0.12, delay: PRIZE_WIN_DELAY + i * 0.07, brightness: 0.9 });
    });
    const chordAt = PRIZE_WIN_DELAY + arp.length * 0.07 + 0.05;
    playString(84, { duration: 1.6, volume: 0.12, delay: chordAt, brightness: 0.9 });
    playString(88, { duration: 1.6, volume: 0.10, delay: chordAt + 0.02, brightness: 0.9 });
    playString(91, { duration: 1.6, volume: 0.09, delay: chordAt + 0.04, brightness: 0.9 });
}

// Приз не получен: короткий нисходящий мотив (соль–ми–до).
export function playPrizeFail() {
    playString(67, { duration: 0.7, volume: 0.13, brightness: 0.75 });
    playString(64, { duration: 0.8, volume: 0.12, delay: 0.14, brightness: 0.75 });
    playString(60, { duration: 1.1, volume: 0.13, delay: 0.28, brightness: 0.7 });
}
