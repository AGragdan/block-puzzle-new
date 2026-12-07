// Цветочная призовая игра: анимация уничтожения блока.
// Блок превращается в листочек того же цвета, и его уносит ветром:
// поднимает вверх-вправо, покачивает и вращает, затем растворяет.
import { Graphics } from '../libs/pixi.min.mjs';
import { effectsLayer } from './render.js';
import { getLayout, cellToPixel } from './layout.js';
import { animNow } from './anim_clock.js';
import { drawLeaf } from './prize_flora_visual.js';

const flying = [];

const WIND_X = 240;          // px/с — ветер уносит вправо
const LIFT_Y = 170;          // px/с — начальный подъём
const GRAVITY = 240;         // px/с² — лёгкое «притяжение» вниз
const MAX_LIFE = 2.4;        // с — страховка
const FADE_FROM = 1.6;       // с — с этого момента гаснет

export function floraBlockDie(col, row, color, star = false) {
    const l = getLayout();
    const { x, y } = cellToPixel(col, row);
    const size = l.cellSize;

    const g = new Graphics();
    drawLeaf(g, size * 0.92, star ? 0xFFD24A : color);
    g.x = x + size / 2;
    g.y = y + size / 2;
    g.rotation = Math.random() * Math.PI * 2;
    effectsLayer.addChild(g);

    const dir = Math.random() < 0.5 ? -1 : 1;
    flying.push({
        gfx: g,
        startTime: animNow(),
        x0: g.x,
        y0: g.y,
        vx: dir * (WIND_X * 0.6 + Math.random() * WIND_X * 0.5),
        vy: -(LIFT_Y * 0.6 + Math.random() * LIFT_Y * 0.6),
        spin: dir * (2.5 + Math.random() * 3.5),
        swayAmp: 5 + Math.random() * 5,
        swaySpeed: 1.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
    });
}

export function updateFloraFx() {
    if (flying.length === 0) return;
    const now = animNow();

    for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i];
        const t = (now - f.startTime) / 1000;
        const g = f.gfx;

        if (t > MAX_LIFE) {
            if (g.parent) g.parent.removeChild(g);
            g.destroy({ children: true });
            flying.splice(i, 1);
            continue;
        }

        g.x = f.x0 + f.vx * t;
        g.y = f.y0 + f.vy * t + 0.5 * GRAVITY * t * t
            + Math.sin(t * f.swaySpeed * Math.PI * 2 + f.phase) * f.swayAmp;
        g.rotation = f.spin * t;
        g.alpha = t < FADE_FROM ? 1 : Math.max(0, 1 - (t - FADE_FROM) / (MAX_LIFE - FADE_FROM));

        // «Трепетание» — листочек поворачивается к ветру и обратно
        const fl = 0.8 + 0.2 * Math.abs(Math.sin(t * f.swaySpeed * Math.PI * 2 + f.phase));
        g.scale.set(fl, 1);
    }
}

// Снимает все летящие листочки (рестарт, выход из режима).
export function clearFloraFx() {
    for (const f of flying) {
        if (f.gfx.parent) f.gfx.parent.removeChild(f.gfx);
        f.gfx.destroy({ children: true });
    }
    flying.length = 0;
}
