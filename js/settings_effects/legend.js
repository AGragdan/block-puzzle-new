import { triggerBgFade } from '../effects.js';

export const legendEffect = {
    flash: { color: 0xFFD700, alpha: 0.68, duration: 620 },
    shake: { intensity: 22, duration: 660 },
    shockwave: { color: 0xFFD700, rings: 5 },
    rays: { color: 0xFFE066, count: 26, radius: 290, duration: 780, alpha: 0.46 },
    particles: { count: 66, speed: 21, colors: [0xFFD700, 0xFFFFFF, 0xFFF3D0] },
    confetti: { colors: [0xFFD700, 0xFFFFFF], count: 58 },
    vignette: { color: 0x3A2A00, alpha: 0.22 },
    extra: () => {
        triggerBgFade(0xAA8800, 3000);
    },
};