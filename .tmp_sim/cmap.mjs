// Проверка, что в шрифте реально есть нужные кодовые точки (таблица cmap)
import fs from 'node:fs';

const buf = fs.readFileSync(process.argv[2]);
const numTables = buf.readUInt16BE(4);

let cmapOffset = -1;
for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = buf.toString('ascii', rec, rec + 4);
    if (tag === 'cmap') cmapOffset = buf.readUInt32BE(rec + 8);
}
if (cmapOffset < 0) throw new Error('нет таблицы cmap');

const numSub = buf.readUInt16BE(cmapOffset + 2);
const targets = [0x1F44D, 0x1F44C, 0x2B50];
const found = new Set();

for (let i = 0; i < numSub; i++) {
    const rec = cmapOffset + 4 + i * 8;
    const off = cmapOffset + buf.readUInt32BE(rec + 4);
    const format = buf.readUInt16BE(off);

    if (format === 12) {
        const nGroups = buf.readUInt32BE(off + 12);
        for (let g = 0; g < nGroups; g++) {
            const gr = off + 16 + g * 12;
            const start = buf.readUInt32BE(gr);
            const end = buf.readUInt32BE(gr + 4);
            for (const cp of targets) if (cp >= start && cp <= end) found.add(cp);
        }
    } else if (format === 4) {
        const segX2 = buf.readUInt16BE(off + 6);
        const endArr = off + 14;
        const startArr = endArr + segX2 + 2;
        for (let s = 0; s < segX2 / 2; s++) {
            const end = buf.readUInt16BE(endArr + s * 2);
            const start = buf.readUInt16BE(startArr + s * 2);
            for (const cp of targets) if (cp >= start && cp <= end) found.add(cp);
        }
    }
}

console.log('U+1F44D 👍 в шрифте:', found.has(0x1F44D));
console.log('U+1F44C 👌 в шрифте:', found.has(0x1F44C));
console.log('U+2B50 ⭐ в шрифте:', found.has(0x2B50));

// --- сколько контуров у глифа 👍 (1 = сплошной силуэт, больше = есть внутренние детали) ---
function tableOffset(tag) {
    for (let i = 0; i < numTables; i++) {
        const rec = 12 + i * 16;
        if (buf.toString('ascii', rec, rec + 4) === tag) {
            return { offset: buf.readUInt32BE(rec + 8), length: buf.readUInt32BE(rec + 12) };
        }
    }
    return null;
}

function glyphIdFor(cp) {
    for (let i = 0; i < numSub; i++) {
        const rec = cmapOffset + 4 + i * 8;
        const off = cmapOffset + buf.readUInt32BE(rec + 4);
        if (buf.readUInt16BE(off) !== 12) continue;
        const nGroups = buf.readUInt32BE(off + 12);
        for (let g = 0; g < nGroups; g++) {
            const gr = off + 16 + g * 12;
            const start = buf.readUInt32BE(gr);
            const end = buf.readUInt32BE(gr + 4);
            const startGlyph = buf.readUInt32BE(gr + 8);
            if (cp >= start && cp <= end) return startGlyph + (cp - start);
        }
    }
    return -1;
}

const head = tableOffset('head');
const loca = tableOffset('loca');
const glyf = tableOffset('glyf');
const gid = glyphIdFor(0x1F44D);

if (head && loca && glyf && gid >= 0) {
    const longLoca = buf.readInt16BE(head.offset + 50) === 1;
    const readLoca = (i) => longLoca
        ? buf.readUInt32BE(loca.offset + i * 4)
        : buf.readUInt16BE(loca.offset + i * 2) * 2;

    const gStart = readLoca(gid);
    const gEnd = readLoca(gid + 1);

    if (gEnd > gStart) {
        const at = glyf.offset + gStart;
        const numberOfContours = buf.readInt16BE(at);
        const xMin = buf.readInt16BE(at + 2);
        const yMin = buf.readInt16BE(at + 4);
        const xMax = buf.readInt16BE(at + 6);
        const yMax = buf.readInt16BE(at + 8);
        console.log(`\nГлиф 👍: id=${gid}, контуров=${numberOfContours}, `
            + `bbox=[${xMin}..${xMax}]x[${yMin}..${yMax}] (${xMax - xMin}x${yMax - yMin})`);
        console.log(numberOfContours === 1
            ? '→ один контур: глиф сплошной силуэт'
            : '→ контуров больше одного: у глифа есть внутренние детали');
    } else {
        console.log('Глиф 👍 пустой');
    }
} else {
    console.log('Не удалось разобрать glyf/loca');
}
