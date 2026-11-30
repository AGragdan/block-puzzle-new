// Разбор контуров глифа 👍: вложенные контуры с противоположным знаком площади
// означают «контур с пустотой внутри» — именно такие пустоты заливает getSolidIcon.
import fs from 'node:fs';

const buf = fs.readFileSync(process.argv[2]);
const numTables = buf.readUInt16BE(4);

function tableOffset(tag) {
    for (let i = 0; i < numTables; i++) {
        const rec = 12 + i * 16;
        if (buf.toString('ascii', rec, rec + 4) === tag) {
            return buf.readUInt32BE(rec + 8);
        }
    }
    return -1;
}

const cmapOffset = tableOffset('cmap');
const glyfOffset = tableOffset('glyf');
const locaOffset = tableOffset('loca');
const headOffset = tableOffset('head');

function glyphIdFor(cp) {
    const numSub = buf.readUInt16BE(cmapOffset + 2);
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

const longLoca = buf.readInt16BE(headOffset + 50) === 1;
const readLoca = (i) => longLoca
    ? buf.readUInt32BE(locaOffset + i * 4)
    : buf.readUInt16BE(locaOffset + i * 2) * 2;

const gid = glyphIdFor(0x1F44D);
const gStart = readLoca(gid);
const gEnd = readLoca(gid + 1);
const at = glyfOffset + gStart;

const nContours = buf.readInt16BE(at);
console.log(`Глиф 👍: id=${gid}, контуров=${nContours}`);

if (nContours < 0) {
    console.log('Составной глиф — разбор не поддерживается');
    process.exit(0);
}

const endPts = [];
for (let i = 0; i < nContours; i++) endPts.push(buf.readUInt16BE(at + 10 + i * 2));
const numPoints = endPts[nContours - 1] + 1;

let p = at + 10 + nContours * 2;
const instrLen = buf.readUInt16BE(p);
p += 2 + instrLen;

const flags = [];
while (flags.length < numPoints) {
    const f = buf[p++];
    flags.push(f);
    if (f & 8) {
        const repeat = buf[p++];
        for (let i = 0; i < repeat; i++) flags.push(f);
    }
}

const xs = [];
let x = 0;
for (let i = 0; i < numPoints; i++) {
    const f = flags[i];
    if (f & 2) {
        const d = buf[p++];
        x += (f & 16) ? d : -d;
    } else if (!(f & 16)) {
        x += buf.readInt16BE(p);
        p += 2;
    }
    xs.push(x);
}

const ys = [];
let y = 0;
for (let i = 0; i < numPoints; i++) {
    const f = flags[i];
    if (f & 4) {
        const d = buf[p++];
        y += (f & 32) ? d : -d;
    } else if (!(f & 32)) {
        y += buf.readInt16BE(p);
        p += 2;
    }
    ys.push(y);
}

const contours = [];
let startPt = 0;
for (const endPt of endPts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, a2 = 0;
    const count = endPt - startPt + 1;
    for (let i = 0; i < count; i++) {
        const x1 = xs[startPt + i], y1 = ys[startPt + i];
        const x2 = xs[startPt + ((i + 1) % count)], y2 = ys[startPt + ((i + 1) % count)];
        if (x1 < minX) minX = x1;
        if (x1 > maxX) maxX = x1;
        if (y1 < minY) minY = y1;
        if (y1 > maxY) maxY = y1;
        a2 += x1 * y2 - x2 * y1;
    }
    contours.push({ count, minX, minY, maxX, maxY, area: Math.round(a2 / 2) });
    startPt = endPt + 1;
}

contours.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
console.log('\nКонтуры (по убыванию площади):');
contours.forEach((c, i) => {
    console.log(`  #${i + 1}: точек=${c.count}, площадь=${c.area}, `
        + `bbox=[${c.minX}..${c.maxX}]x[${c.minY}..${c.maxY}]`);
});

const outer = contours[0];
const nested = contours.slice(1).filter(c =>
    c.minX >= outer.minX && c.maxX <= outer.maxX && c.minY >= outer.minY && c.maxY <= outer.maxY);

console.log(`\nВложенных контуров внутри внешнего: ${nested.length} из ${contours.length - 1}`);
console.log(nested.length > 0
    ? '→ глиф нарисован контуром с пустотами внутри: заливка замкнутых пустот даст сплошную фигуру'
    : '→ вложенных контуров нет: глиф уже сплошной силуэт');
