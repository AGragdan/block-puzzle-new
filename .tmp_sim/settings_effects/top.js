import { triggerBgFade, triggerBgFlicker } from '../effects.js';

export const topEffect = {
    flash: { color: 0xFFFFFF, alpha: 0.74, duration: 700 },
    shake: { intensity: 26, duration: 780 },
    shockwave: { color: 0xFFFFFF, rings: 5 },
    rays: { color: 0xFFFFFF, count: 30, radius: 320, duration: 860, alpha: 0.5 },
    particles: { count: 80, speed: 23, colors: [0xFFFFFF, 0xFFD700, 0x00E5FF] },
    confetti: { colors: [0xFFFFFF, 0xFFD700, 0xFF00FF, 0x00E5FF], count: 72 },
    vignette: { color: 0x000000, alpha: 0.26 },
    extra: () => {
        triggerBgFlicker(0xFFFFFF, 3, 600);
        triggerBgFade(0x000000, 2500);
    },
};