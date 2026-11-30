import { triggerBgFade } from '../effects.js';

export const perfectoEffect = {
    flash: { color: 0xFFAA00, alpha: 0.52, duration: 460 },
    shake: { intensity: 14, duration: 480 },
    shockwave: { color: 0xFFC64B, rings: 3 },
    rays: { color: 0xFFC64B, count: 16, radius: 240, duration: 660, alpha: 0.36 },
    particles: { count: 38, speed: 17, colors: [0xFFAA00, 0xFFFFFF, 0xFFE066] },
    confetti: { colors: [0xFFAA00, 0xFFFFFF, 0xFFE066], count: 30 },
    vignette: { color: 0x2A1A00, alpha: 0.16 },
    // Плавная смена фона
    extra: () => {
        triggerBgFade(0x4400aa, 3000);
    },
};