import { triggerBgFade } from '../effects.js';

export const recordEffect = {
    flash: { color: 0xFFFFFF, alpha: 0.6, duration: 540 },
    shake: { intensity: 18, duration: 560 },
    shockwave: { color: 0xFFD54F, rings: 4 },
    rays: { color: 0xFFF3D0, count: 20, radius: 260, duration: 720, alpha: 0.4 },
    particles: { count: 50, speed: 19, colors: [0xFFFFFF, 0xFFD54F, 0xFFE066] },
    confetti: { colors: [0xFFFFFF, 0xFFD54F], count: 42 },
    vignette: { color: 0x000000, alpha: 0.2 },
    extra: () => {
        triggerBgFade(0x000000, 2000);
    },
};