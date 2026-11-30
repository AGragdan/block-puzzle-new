import { triggerBgFade } from '../effects.js';

export const epicEffect = {
    flash: { color: 0xFF00FF, alpha: 0.64, duration: 580 },
    shake: { intensity: 20, duration: 600 },
    shockwave: { color: 0xFF7BFF, rings: 4 },
    rays: { color: 0xFF7BFF, count: 22, radius: 270, duration: 740, alpha: 0.42 },
    particles: { count: 56, speed: 20, colors: [0xFF00FF, 0xFFFFFF, 0x00E5FF] },
    confetti: { colors: [0xFF00FF, 0xFFFFFF, 0x00E5FF], count: 50 },
    vignette: { color: 0x2A003A, alpha: 0.2 },
    extra: () => {
        triggerBgFade(0x6600CC, 3000);
    },
};