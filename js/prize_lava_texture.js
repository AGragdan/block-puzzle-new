// Чистая генерация пикселей лавового блока (без canvas/DOM) — удобно тестировать.
// Алгоритм:
//  • шум Перлина (на основе хеша) → карта высот для шероховатого серого камня;
//  • трещины Вороного (F2−F1 < порог) — границы «плит»;
//  • в трещинах — градиент оранжевый→тёмно-красный + белые/жёлтые всполохи;
//  • края плит у трещин подсвечены (свечение лавы).
// Возвращает Uint8ClampedArray RGBA длиной size*size*4.

// Палитры свечения трещин: 4 цвета. center — яркая середина, edge — тёмный край,
// flash — всполохи, rim — подсветка краёв плит (в цвет свечения).
export const LAVA_GLOW_ORDER = ['orange', 'red', 'blue', 'green'];
export const LAVA_GLOW = {
    orange: { center: [255, 150, 40], edge: [150, 55, 0], flash: [255, 244, 180], rim: [255, 120, 40] },
    red:    { center: [255, 70, 60], edge: [130, 0, 0], flash: [255, 208, 190], rim: [255, 80, 60] },
    blue:   { center: [130, 224, 255], edge: [10, 70, 110], flash: [224, 247, 255], rim: [90, 200, 255] },
    green:  { center: [130, 255, 160], edge: [10, 90, 40], flash: [224, 255, 224], rim: [90, 224, 120] },
};

function smoothstep(a, b, x) {
    let t = (x - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
}

function hash2i(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise2D(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash2i(xi, yi, seed);
    const b = hash2i(xi + 1, yi, seed);
    const c = hash2i(xi, yi + 1, seed);
    const d = hash2i(xi + 1, yi + 1, seed);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}
function lerp(a, b, t) { return a + (b - a) * t; }
function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }

export function generateLavaPixels(size = 96, rnd = Math.random, glowName = 'orange') {
    const glow = LAVA_GLOW[glowName] || LAVA_GLOW.orange;
    const data = new Uint8ClampedArray(size * size * 4);

    const seedA = (rnd() * 1e9) | 0;
    const seedB = (rnd() * 1e9) | 0;
    const seedC = (rnd() * 1e9) | 0;

    // Точки Вороного (12..15)
    const count = 12 + ((rnd() * 4) | 0);
    const pts = [];
    for (let i = 0; i < count; i++) pts.push([rnd() * size, rnd() * size]);

    const CRACK = 3.0 + rnd() * 1.5;   // ширина трещины (порог F2-F1)
    const AA = 1.4;                     // сглаживание края трещины (меньше «пикселей»)
    const GLOW = 8;                     // полоса подсветки краёв плит

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            // Две ближайшие точки (F1, F2)
            let f1 = Infinity, f2 = Infinity;
            for (let k = 0; k < count; k++) {
                const dx = x - pts[k][0], dy = y - pts[k][1];
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d < f1) { f2 = f1; f1 = d; }
                else if (d < f2) { f2 = d; }
            }
            const edge = f2 - f1;

            // Камень: гладкий шум низкой частоты — меньше пиксельного шума
            const n1 = noise2D(x * 0.045, y * 0.045, seedA);
            const n2 = noise2D(x * 0.10, y * 0.10, seedB);
            let r = 34 + 24 * n1 + 9 * n2;
            let g = r, b = r;

            // Трещина с антиалиасингом по краю
            let crackAmt = 0;
            if (edge < CRACK) crackAmt = 1;
            else if (edge < CRACK + AA) crackAmt = 1 - smoothstep(CRACK, CRACK + AA, edge);

            if (crackAmt > 0) {
                // Градиент: яркая середина → тёмный край (в цвете свечения)
                const grad = Math.min(1, edge / CRACK);
                let cr = lerp(glow.center[0], glow.edge[0], grad);
                let cg = lerp(glow.center[1], glow.edge[1], grad);
                let cb = lerp(glow.center[2], glow.edge[2], grad);
                // Всполохи по шуму (мягко, реже)
                const fl = noise2D(x * 0.22, y * 0.22, seedC);
                if (fl > 0.72) {
                    const fk = smoothstep(0.72, 0.9, fl);
                    cr = lerp(cr, glow.flash[0], fk);
                    cg = lerp(cg, glow.flash[1], fk);
                    cb = lerp(cb, glow.flash[2], fk);
                }
                r = lerp(r, cr, crackAmt);
                g = lerp(g, cg, crackAmt);
                b = lerp(b, cb, crackAmt);
            } else if (edge < CRACK + GLOW) {
                // Подсветка краёв плит (окрашена в цвет свечения)
                const k = smoothstep(0, 1, 1 - (edge - (CRACK + AA)) / (GLOW - AA));
                r = lerp(r, glow.rim[0], 0.30 * k);
                g = lerp(g, glow.rim[1], 0.22 * k);
                b = lerp(b, glow.rim[2], 0.18 * k);
            }

            const idx = (y * size + x) * 4;
            data[idx] = clamp255(r);
            data[idx + 1] = clamp255(g);
            data[idx + 2] = clamp255(b);
            data[idx + 3] = 255;
        }
    }

    return data;
}
