// Премиальные эффекты: лучи, свечение, кольца, искры, конфетти, виньетка.
// Всё рисуется кодом (Graphics), без внешних ассетов.
import { Graphics, Container } from '../libs/pixi.min.mjs';
import { effectsLayer } from './render.js';
import { getLayout } from './layout.js';
import { animNow } from './anim_clock.js';

const active = [];

function track(gfx, life, tick) {
    effectsLayer.addChild(gfx);
    active.push({ gfx, life, startTime: animNow(), tick });
}


export function updateFx() {
    if (active.length === 0) return;
    const now = animNow();

    for (let i = active.length - 1; i >= 0; i--) {
        const a = active[i];
        const elapsed = now - a.startTime;
        const t = elapsed / a.life;

        if (t >= 1) {
            effectsLayer.removeChild(a.gfx);
            a.gfx.destroy({ children: true });
            active.splice(i, 1);
            continue;
        }

        a.tick(a.gfx, t, elapsed);
    }
}

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// --- ЛУЧИ: медленно вращающийся веер света ---
export function fxRays(x, y, {
    color = 0xffffff, count = 12, radius = 240, duration = 700, alpha = 0.42, spin = 0.35,
} = {}) {
    const wrap = new Container();
    wrap.x = x;
    wrap.y = y;

    const inner = radius * 0.14;

    for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const spread = (Math.PI / count) * 0.42;
        const g = new Graphics();
        g.moveTo(Math.cos(a - spread) * inner, Math.sin(a - spread) * inner);
        g.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
        g.lineTo(Math.cos(a + spread) * inner, Math.sin(a + spread) * inner);
        g.closePath();
        g.fill({ color, alpha });
        g.blendMode = 'add';
        wrap.addChild(g);
    }

    track(wrap, duration, (g, t) => {
        const e = easeOutCubic(t);
        g.scale.set(0.5 + 0.7 * e);
        g.rotation = spin * e;
        g.alpha = (t < 0.12 ? t / 0.12 : 1) * (1 - e * e);
    });
}


// --- СВЕЧЕНИЕ: мягкое радиальное пятно (наложением кругов) ---
export function fxBloom(x, y, {
    color = 0xffffff, radius = 200, duration = 520, alpha = 0.06, steps = 10,
} = {}) {
    const wrap = new Container();
    wrap.x = x;
    wrap.y = y;

    for (let i = steps; i >= 1; i--) {
        const g = new Graphics();
        g.circle(0, 0, (radius * i) / steps);
        g.fill({ color, alpha });
        g.blendMode = 'add';
        wrap.addChild(g);
    }

    track(wrap, duration, (g, t) => {
        const e = easeOutCubic(t);
        g.scale.set(0.6 + 0.6 * e);
        g.alpha = 1 - e;
    });
}


// --- КОЛЬЦА: несколько ударных волн с разбегом по времени ---
export function fxRings(x, y, {
    color = 0xffffff, rings = 3, maxRadius = 320, duration = 560, width = 6, gap = 110,
} = {}) {
    for (let i = 0; i < rings; i++) {
        const g = new Graphics();
        g.x = x;
        g.y = y;
        g.blendMode = 'add';

        const delay = i * gap;

        track(g, duration + delay, (obj, t, elapsed) => {
            const local = (elapsed - delay) / duration;
            if (local <= 0) {
                obj.alpha = 0;
                return;
            }

            const e = easeOutCubic(Math.min(local, 1));
            obj.clear();
            obj.circle(0, 0, 18 + maxRadius * e);
            obj.stroke({
                color: i % 2 === 0 ? 0xffffff : color,
                width: Math.max(0.5, width * (1 - local)),
                alpha: Math.max(0, (1 - local) * 0.9),
            });
            obj.alpha = 1;
        });
    }
}


// --- ИСКРЫ: четырёхлучевые звёздочки с разлётом и гравитацией ---
function drawStar(g, radius, color) {
    const inner = radius * 0.34;
    const pts = [];
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? radius : inner;
        pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.poly(pts);
    g.fill(color);
}

export function fxSparkles(x, y, {
    colors = [0xffffff], count = 24, speed = 200, life = 900, gravity = 70, size = 10,
} = {}) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = speed * rand(0.35, 1.15);
        const g = new Graphics();
        drawStar(g, size * rand(0.45, 1), pick(colors));
        g.blendMode = 'add';
        g.x = x;
        g.y = y;
        g.rotation = Math.random() * Math.PI;

        const vx = Math.cos(angle) * dist;
        const vy = Math.sin(angle) * dist;
        const spin = rand(-3, 3);
        const baseRotation = g.rotation;
        const itemLife = life * rand(0.75, 1.25);

        track(g, itemLife, (obj, t) => {
            const e = easeOutCubic(t);
            obj.x = x + vx * e;
            obj.y = y + vy * e + gravity * t * t;
            obj.rotation = baseRotation + spin * t;

            const s = t < 0.18
                ? 0.4 + (t / 0.18) * 0.6
                : Math.max(0.1, 1 - ((t - 0.18) / 0.82) * 0.55);
            obj.scale.set(s);

            obj.alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
        });
    }
}


// --- КОНФЕТТИ: взлетают вверх и падают с покачиванием ---
export function fxConfetti(x, y, {
    colors = [0xffffff], count = 36, life = 1500, power = 280, spread = Math.PI,
} = {}) {
    for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
        const w = rand(4, 8);
        const h = rand(8, 15);

        const g = new Graphics();
        g.roundRect(-w / 2, -h / 2, w, h, 2);
        g.fill(pick(colors));
        g.x = x;
        g.y = y;
        g.rotation = Math.random() * Math.PI;

        const vx = Math.cos(angle) * power * rand(0.5, 1.2);
        const vy = Math.sin(angle) * power * rand(0.5, 1.2);
        const spin = rand(-0.09, 0.09);
        const sway = rand(14, 40);
        const swayFreq = rand(2.5, 5);
        const baseRotation = g.rotation;
        const itemLife = life * rand(0.8, 1.2);

        track(g, itemLife, (obj, t, elapsed) => {
            const e = 1 - Math.pow(1 - t, 2);
            obj.x = x + vx * e * 0.6 + Math.sin((elapsed / 1000) * swayFreq) * sway;
            obj.y = y + vy * e * 0.6 + 260 * t * t;
            obj.rotation = baseRotation + spin * elapsed * 0.06;
            obj.alpha = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);
        });
    }
}

// --- ВИНЬЕТКА: пульс затемнения по краям экрана ---
export function fxVignette({ color = 0x1a1a2e, duration = 800, alpha = 0.16, steps = 6 } = {}) {
    const l = getLayout();
    const wrap = new Container();
    const band = l.cellSize * 1.15;

    for (let i = 0; i < steps; i++) {
        const pad = i * band * 0.5;
        const g = new Graphics();
        g.rect(pad, pad, l.screenW - pad * 2, l.screenH - pad * 2);
        g.stroke({ color, width: band, alpha: (alpha / steps) * 1.6 });
        wrap.addChild(g);
    }

    track(wrap, duration, (g, t) => {
        const peak = 0.18;
        g.alpha = t < peak ? t / peak : Math.max(0, 1 - (t - peak) / (1 - peak));
    });
}

