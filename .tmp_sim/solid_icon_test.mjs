// Проверка реальной функции getSolidIcon из js/effects.js на подставном canvas.
// Смысл: замкнутые пустоты внутри контура должны заливаться, а открытые наружу — нет.
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../js/effects.js', import.meta.url), 'utf8');
const start = src.indexOf('function getSolidIcon(');
if (start < 0) throw new Error('getSolidIcon не найдена в effects.js');

// Конец функции — первая строка, состоящая только из «}» (учёт CRLF)
const rest = src.slice(start);
const closeMatch = rest.match(/^}\s*$/m);
if (!closeMatch) throw new Error('не найден конец функции getSolidIcon');
const fnSrc = rest.slice(0, closeMatch.index + 1);
console.log('Извлечено строк функции:', fnSrc.split('\n').length);

function makeFakeCanvas(sink) {
    const state = { w: 1, h: 1, data: null };
    const canvas = {
        get width() { return state.w; },
        set width(v) { state.w = v; },
        get height() { return state.h; },
        set height(v) { state.h = v; },
    };
    const ctx = {
        font: '', textAlign: '', textBaseline: '', fillStyle: '',
        scale() {},
        measureText() {
            return { actualBoundingBoxLeft: 0, actualBoundingBoxRight: 40, actualBoundingBoxAscent: 40, actualBoundingBoxDescent: 10 };
        },
        fillText() {
            state.data = sink.draw(state.w, state.h);
        },
        getImageData() { return { data: state.data }; },
        putImageData(img) {
            sink.last = img.data;
            sink.lastW = state.w;
            sink.lastH = state.h;
        },
    };
    canvas.getContext = () => ctx;
    return canvas;
}

function buildGetter() {
    const sink = {};
    const fakeDoc = { createElement: () => makeFakeCanvas(sink) };
    const factory = new Function('window', 'Texture', 'CanvasSource', 'solidIconCache', 'document',
        fnSrc + '\nreturn getSolidIcon;');
    class FakeTexture {
        constructor(opts) { this.source = opts.source; this.canvas = opts.source && opts.source.resource; }
    }
    class FakeCanvasSource {
        constructor(opts) { this.resource = opts.resource; }
    }
    const getter = factory(
        { devicePixelRatio: 1 },
        FakeTexture,
        FakeCanvasSource,
        new Map(),
        fakeDoc
    );
    return { getter, sink };
}

function alphaAt(data, w, x, y) {
    return data[(y * w + x) * 4 + 3];
}

// ---------- тест 1: замкнутое кольцо (внутри пусто, но недостижимо снаружи) ----------
{
    const { getter, sink } = buildGetter();
    sink.draw = (w, h) => {
        const d = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const outer = x >= 2 && x < w - 2 && y >= 2 && y < h - 2;
                const inner = x >= 10 && x < w - 10 && y >= 10 && y < h - 10;
                if (outer && !inner) d[(y * w + x) * 4 + 3] = 255;
            }
        }
        return d;
    };

    getter('👍', 40, 0xffffff);
    const { last, lastW, lastH } = sink;
    const cx = Math.floor(lastW / 2);
    const cy = Math.floor(lastH / 2);

    console.log('\nТест 1 — замкнутое кольцо:');
    console.log('  альфа в центре (пустота):', alphaAt(last, lastW, cx, cy), '(ожидаем 255)');
    console.log('  альфа на линии кольца:', alphaAt(last, lastW, 3, cy), '(ожидаем 255)');
    console.log('  альфа в углу (снаружи):', alphaAt(last, lastW, 0, 0), '(ожидаем 0)');
    const filled = alphaAt(last, lastW, cx, cy) === 255 && alphaAt(last, lastW, 0, 0) === 0;
    console.log('  →', filled ? 'OK: пустота залита, фон прозрачен' : 'ПРОВАЛ');
}

// ---------- тест 2: открытая «U» (внутренность связана с фоном) ----------
{
    const { getter, sink } = buildGetter();
    sink.draw = (w, h) => {
        const d = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const left = x >= 2 && x < 6 && y >= 2 && y < h - 2;
                const right = x >= w - 6 && x < w - 2 && y >= 2 && y < h - 2;
                const bottom = y >= h - 6 && y < h - 2 && x >= 2 && x < w - 2;
                if (left || right || bottom) d[(y * w + x) * 4 + 3] = 255;
            }
        }
        return d;
    };

    getter('👍', 40, 0x00ff00);
    const { last, lastW, lastH } = sink;
    const cx = Math.floor(lastW / 2);
    const cy = Math.floor(lastH / 3);

    console.log('\nТест 2 — открытая «U»:');
    console.log('  альфа внутри чаши:', alphaAt(last, lastW, cx, cy), '(ожидаем 0 — связано с фоном)');
    console.log('  альфа на стенке:', alphaAt(last, lastW, 3, cy + 10), '(ожидаем 255)');
    const ok = alphaAt(last, lastW, cx, cy) === 0 && alphaAt(last, lastW, 3, cy + 10) === 255;
    console.log('  →', ok ? 'OK: открытая область не залита' : 'ПРОВАЛ');
    console.log('  цвет залитой стенки (RGB):',
        last[((cy + 10) * lastW + 3) * 4],
        last[((cy + 10) * lastW + 3) * 4 + 1],
        last[((cy + 10) * lastW + 3) * 4 + 2], '(ожидаем 0 255 0)');
}
