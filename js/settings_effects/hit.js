import { triggerBgFlicker } from '../effects.js';

export const hitEffect = {
    flash: { color: 0xFF5A3C, alpha: 0.48, duration: 420 },
    shake: { intensity: 12, duration: 440 },
    shockwave: { color: 0xFF5A3C, rings: 3 },
    rays: { color: 0xFF8A5C, count: 14, radius: 230, duration: 620, alpha: 0.34 },
    particles: { count: 32, speed: 15, colors: [0xFF5A3C, 0xFFFFFF, 0xFFC400] },
    confetti: { colors: [0xFF5A3C, 0xFFFFFF], count: 24 },
    vignette: { color: 0x3A0A0A, alpha: 0.14 },
    extra: () => {
        triggerBgFlicker(0xff0000, 4, 800);
    },
};