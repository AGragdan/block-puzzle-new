// Вулканическая призовая игра: анимация уничтожения блока.
// Блок рассыпается на брызги раскалённой магмы, которые разлетаются в разные
// стороны под действием «притяжения» и гаснут.
import { Graphics } from '../libs/pixi.min.mjs';
import { effectsLayer } from './render.js';
import { getLayout, cellToPixel } from './layout.js';
import { animNow } from './anim_clock.js';

const flying = [];

const HOT = [0xFFF3B0, 0xFFB000, 0xFF6A00, 0xFF4500, 0xFF2D00];
const GRAVITY = 900;         // px/с²

export function volcanoBlockDie(col, row, color, star = false) {
    const l = getLayout();
    const { x, y } = cellToPixel(col, row);
    const size = l.cellSize;
    const cx = x + size / 2;
    const cy = y + size / 2;

    const count = 10 + ((Math.random() * 5) | 0);
    for (let i = 0; i < count; i++) {
        const g = new Graphics();
        const r = size * (0.05 + Math.random() * 0.08);
        const c = (i % 3 === 0) ? 0xFFF3B0 : HOT[(Math.random() * HOT.length) | 0];
        g.circle(0, 0, r);
        g.fill(star ? 0xFFD24A : c);
        g.circle(0, 0, r * 0.5);
        g.fill({ color: 0xFFFFFF, alpha: 0.6 });
        g.x = cx;
        g.y = cy;
        effectsLayer.addChild(g);

        // Разлёт в разные стороны, с подбросом вверх.
        const ang = Math.random() * Math.PI * 2;
        const speed = size * (2.5 + Math.random() * 4.5);
        flying.push({
            gfx: g,
            startTime: animNow(),
            x0: cx,
            y0: cy,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed - size * 2,
            life: 0.5 + Math.random() * 0.5,
        });
    }
}

export function updateVolcanoFx() {
    if (flying.length === 0) return;
    const now = animNow();

    for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i];
        const t = (now - f.startTime) / 1000;
        const g = f.gfx;

        if (t > f.life) {
            if (g.parent) g.parent.removeChild(g);
            g.destroy();
            flying.splice(i, 1);
            continue;
        }

        g.x = f.x0 + f.vx * t;
        g.y = f.y0 + f.vy * t + 0.5 * GRAVITY * t * t;
        const k = t / f.life;
        g.alpha = 1 - k;
        const sc = 1 - 0.5 * k;
        g.scale.set(sc, sc);
    }
}

// Снимает все летящие брызги (рестарт, выход из режима).
export function clearVolcanoFx() {
    for (const f of flying) {
        if (f.gfx.parent) f.gfx.parent.removeChild(f.gfx);
        f.gfx.destroy();
    }
    flying.length = 0;
}
