// Проверка тиров цвета значка: вырезаем таблицу и функцию из js/effects.js.
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../js/effects.js', import.meta.url), 'utf8');
const start = src.indexOf('const TAG_ICON_TIERS');
const end = src.indexOf('// ---------- СПЛОШНОЙ ЗНАЧОК', start);
if (start < 0 || end < 0) throw new Error('не найдены тиры в effects.js');

const block = src.slice(start, end).replace('export function', 'function');
const getTagIconTier = new Function(block + '\nreturn getTagIconTier;')();

const hex = (n) => '0x' + n.toString(16).toUpperCase().padStart(6, '0');

const cases = [1, 9, 10, 11, 19, 20, 21, 29, 30, 31, 39, 40, 41, 50, 99];
console.log('ценник → заливка / контур');
for (const tag of cases) {
    const t = getTagIconTier(tag);
    console.log(`  ${String(tag).padStart(2)} → ${hex(t.fill)} / ${hex(t.rim)}`);
}

const expect = (tag, fill) => getTagIconTier(tag).fill === fill;
const checks = [
    ['до 10 — белый', [1, 10].every(v => expect(v, 0xFFFFFF))],
    ['11..20 — голубой', [11, 20].every(v => expect(v, 0x53C8F0))],
    ['21..30 — фиолетовый', [21, 30].every(v => expect(v, 0xB36BE8))],
    ['31..40 — красный', [31, 40].every(v => expect(v, 0xFF4D4D))],
    ['от 41 — золотой', [41, 50, 99].every(v => expect(v, 0xFFC93C))],
    ['у всех тиров контур отличается от заливки',
        cases.every(v => { const t = getTagIconTier(v); return t.rim !== t.fill; })],
];

console.log('\nПроверки:');
for (const [name, ok] of checks) console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${name}`);
