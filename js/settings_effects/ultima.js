import { triggerBgFade } from '../effects.js';

export const ultimaEffect = {
    flash: { color: 0xFF3366, alpha: 0.56, duration: 500 },
    shake: { intensity: 16, duration: 520 },
    shockwave: { color: 0xFF3366, rings: 4 },
    rays: { color: 0xFF6E9A, count: 18, radius: 250, duration: 700, alpha: 0.38 },
    particles: { count: 44, speed: 18, colors: [0xFF3366, 0xFFFFFF, 0xFFC6D8] },
    confetti: { colors: [0xFF3366, 0xFFFFFF], count: 36 },
    vignette: { color: 0x3A0018, alpha: 0.18 },
    extra: () => {
        triggerBgFade(0xaa0044, 3000);
    },
};