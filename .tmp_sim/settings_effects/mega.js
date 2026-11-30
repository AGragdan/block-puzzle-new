import { startBlockFlicker } from '../effects.js';

export const megaEffect = {
    flash: { color: 0xFFE066, alpha: 0.34, duration: 320 },
    shake: { intensity: 8, duration: 340 },
    shockwave: { color: 0xFFE066, rings: 2 },
    rays: { color: 0xFFE066, count: 10, radius: 190, duration: 560, alpha: 0.28 },
    particles: { count: 18, speed: 11, colors: [0xFFE066, 0xFFFFFF, 0xFFB300] },
    // Мерцание блоков на поле
    extra: () => {
        startBlockFlicker(500);
    },
};