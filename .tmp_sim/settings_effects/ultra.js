import { triggerBgFlicker } from '../effects.js';

export const ultraEffect = {
    flash: { color: 0xFFE066, alpha: 0.42, duration: 380 },
    shake: { intensity: 10, duration: 400 },
    shockwave: { color: 0xFFE066, rings: 3 },
    rays: { color: 0xFFD54F, count: 12, radius: 210, duration: 600, alpha: 0.32 },
    particles: { count: 26, speed: 13, colors: [0xFFE066, 0xFFFFFF, 0xFF4FF0] },
    confetti: { colors: [0xFFE066, 0xFFFFFF], count: 16 },
    // Мерцание фона 3 раза
    extra: () => {
        triggerBgFlicker(0xff00ff, 3, 600);
    },
};