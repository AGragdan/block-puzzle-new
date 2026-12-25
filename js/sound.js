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

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            if (audioCtx && audioCtx.state === 'running') {
                audioCtx.suspend();
            }
        } else {
            if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
        }
    });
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

// Негармонические «обертоны» колокольчика: [отношение к основному тону,
// амплитуда, доля длительности — высокие призвуки гаснут быстрее].
// 2.76 и 5.4 — характерные «колокольные» соотношения: из-за них звон звучит
// как колокольчик, а не как чистый тон.
const BELL_PARTIALS = [
    [1.0, 1.0, 1.0],
    [2.0, 0.36, 0.72],
    [2.76, 0.30, 0.52],
    [5.4, 0.16, 0.34],
    [8.93, 0.09, 0.22],
];

// Звон колокольчика: сумма синусов-обертонов с быстрым «ударом» (4 мс) и
// экспоненциальным затуханием. midi — номер ноты, delay — задержка старта (с),
// brightness < 1 приглушает высокие призвуки (для низких/мягких звуков).
function playBell(midi, { duration = 0.8, volume = 0.14, delay = 0, brightness = 1 } = {}) {
    if (!audioCtx || isMuted || audioCtx.state !== 'running') return;

    const t0 = audioCtx.currentTime + delay;
    const base = noteFreq(midi);

    for (const [ratio, amp, decay] of BELL_PARTIALS) {
        const freq = base * ratio;
        if (freq > 15000) continue;              // выше слышимого — не тратим голоса
        const partDur = Math.max(0.08, duration * decay);
        const peak = volume * amp * (ratio > 2 ? brightness : 1);

        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + partDur);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + partDur + 0.02);
    }
}

// Искристый «звон»: тихий высокочастотный шум в узкой полосе (как блеск
// колокольчика). Заменяет прежний шум «взрыва».
function playSparkle(duration = 0.15, volume = 0.05, delay = 0) {
    if (!audioCtx || isMuted || audioCtx.state !== 'running') return;

    const t0 = audioCtx.currentTime + delay;
    const frames = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
    const buffer = audioCtx.createBuffer(1, frames, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(6500, t0);
    filter.Q.value = 1.2;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    source.start(t0);
    source.stop(t0 + duration);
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

// --- Звуковые события (мелодичные колокольчики) ---

// Пентатоника «до мажор»: из неё выбирается нота установки, поэтому любые
// два хода подряд звучат согласованно и складываются в мелодию.
const PLACE_NOTES = [72, 74, 76, 79, 81];   // до, ре, ми, соль, ля
let lastPlaceNote = -1;

// Установка фигуры: мягкий короткий колокольчик.
export function playPlace() {
    let midi = PLACE_NOTES[Math.floor(Math.random() * PLACE_NOTES.length)];
    if (midi === lastPlaceNote) {
        midi = PLACE_NOTES[(PLACE_NOTES.indexOf(midi) + 1) % PLACE_NOTES.length];
    }
    lastPlaceNote = midi;
    playBell(midi, { duration: 0.45, volume: 0.10, brightness: 0.8 });
}

// Убранная линия: звон двух колокольчиков квинтой + искры.
export function playLine() {
    playBell(84, { duration: 0.9, volume: 0.16 });                       // до 2-й октавы
    playBell(91, { duration: 0.7, volume: 0.10, delay: 0.06 });         // соль
    playSparkle(0.18, 0.05);
}

// Комбо: восходящее арпеджио колокольчиков, тем выше, чем длиннее серия.
export function playCombo(level) {
    const scale = [72, 74, 76, 79, 81, 84, 86, 88];   // пентатоника вверх
    const start = Math.min(Math.max(0, Math.floor(level) - 2), scale.length - 1);
    const count = Math.min(3 + Math.floor(level / 2), 5);
    for (let i = 0; i < count; i++) {
        const midi = scale[(start + i) % scale.length];
        playBell(midi, { duration: 0.55, volume: 0.11, delay: i * 0.055 });
    }
}

// Молоток: низкий «бонг» + короткий глухой удар.
export function playHammer() {
    playBell(45, { duration: 0.7, volume: 0.16, brightness: 0.7 });      // ля малой октавы
    playThump(0.14, 0.16);
    playSparkle(0.08, 0.04);
}

// Game Over: грустный нисходящий мотив колокольчиками (ля–фа–ре).
export function playGameOver() {
    playBell(69, { duration: 1.0, volume: 0.15 });
    playBell(65, { duration: 1.1, volume: 0.14, delay: 0.16 });
    playBell(62, { duration: 1.4, volume: 0.15, delay: 0.32 });
}

// --- Призовая игра ---

// Старт призовой игры: короткая праздничная фанфара колокольчиками.
export function playPrizeStart() {
    playBell(72, { duration: 0.6, volume: 0.13 });                       // до
    playBell(76, { duration: 0.6, volume: 0.13, delay: 0.09 });          // ми
    playBell(79, { duration: 0.7, volume: 0.14, delay: 0.18 });          // соль
    playBell(84, { duration: 1.0, volume: 0.16, delay: 0.27 });          // до 2-й октавы
    playSparkle(0.3, 0.05, 0.2);
}

// Убран блок со звездой: звонкий высокий колокольчик (одна из трёх нот).
export function playPrizeStar() {
    const notes = [88, 91, 96];   // ми, соль, до 3-й октавы
    const midi = notes[Math.floor(Math.random() * notes.length)];
    playBell(midi, { duration: 0.5, volume: 0.11 });
    playSparkle(0.12, 0.04);
}

// Суперприз: восходящее арпеджио и финальный аккорд.
export function playPrizeWin() {
    const arp = [72, 76, 79, 84, 88, 91];
    arp.forEach((midi, i) => {
        playBell(midi, { duration: 0.8, volume: 0.12, delay: i * 0.07 });
    });
    const chordAt = arp.length * 0.07 + 0.05;
    playBell(84, { duration: 1.6, volume: 0.12, delay: chordAt });
    playBell(88, { duration: 1.6, volume: 0.10, delay: chordAt });
    playBell(91, { duration: 1.6, volume: 0.09, delay: chordAt });
    playSparkle(0.5, 0.05, chordAt);
}

// Приз не получен: короткий нисходящий мотив (соль–ми–до).
export function playPrizeFail() {
    playBell(67, { duration: 0.7, volume: 0.13 });
    playBell(64, { duration: 0.8, volume: 0.12, delay: 0.14 });
    playBell(60, { duration: 1.1, volume: 0.13, delay: 0.28 });
}
