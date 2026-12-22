// Призовая игра: анимация уничтожения блока.
// Блок подскакивает вверх-в-сторону под 45°, затем падает под действием
// «притяжения», вращаясь. Блоки правее середины улетают вправо, левее — влево.
import { Graphics } from '../libs/pixi.min.mjs';
import { effectsLayer } from './render.js';
import { getLayout, cellToPixel, BOARD_SIZE } from './layout.js';
import { animNow } from './anim_clock.js';
import { drawGemBlock, drawStarBlock, getStarTint } from './prize_visual.js';
import { isStar } from './prize_field.js';

const flying = [];

const LAUNCH_SPEED = 520;     // px/с — начальная скорость под 45°
const GRAVITY = 2600;         // px/с² — «притяжение»
const MAX_LIFE = 2.2;         // с — страховка, чтобы спрайты не копились
const FADE_FROM = 1.5;        // с — с этого момента гаснет

const DIAG = Math.SQRT1_2;    // cos/sin 45°

// val — значение клетки: звёзды рисуем звездой (со своим оттенком), остальное — самоцветом.
export function prizeBlockDie(col, row, color, val = 0) {
    const l = getLayout();
    const { x, y } = cellToPixel(col, row);
    const size = l.cellSize;

    const g = new Graphics();
    if (isStar(val)) drawStarBlock(g, 0, 0, size, getStarTint(val));
    else drawGemBlock(g, 0, 0, size, color);

    g.pivot.set(size / 2, size / 2);
    g.x = x + size / 2;
    g.y = y + size / 2;
    effectsLayer.addChild(g);

    // Правее середины поля — вправо, левее (и ровно по середине) — влево.
    const dir = col < BOARD_SIZE / 2 ? -1 : 1;

    flying.push({
        gfx: g,
        startTime: animNow(),
        x0: g.x,
        y0: g.y,
        vx: dir * LAUNCH_SPEED * DIAG,
        vy: -LAUNCH_SPEED * DIAG,
        spin: dir * (4 + Math.random() * 5),
    });
}

export function updatePrizeFx() {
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
        g.y = f.y0 + f.vy * t + 0.5 * GRAVITY * t * t;
        g.rotation = f.spin * t;
        g.alpha = t < FADE_FROM ? 1 : Math.max(0, 1 - (t - FADE_FROM) / (MAX_LIFE - FADE_FROM));
    }
}

// Снимает все летящие блоки (рестарт, выход из призового режима).
export function clearPrizeFx() {
    for (const f of flying) {
        if (f.gfx.parent) f.gfx.parent.removeChild(f.gfx);
        f.gfx.destroy({ children: true });
    }
    flying.length = 0;
}
