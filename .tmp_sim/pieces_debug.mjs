import { getGrid, canPlaceAnywhere, getComboLines, shapeCanClearLine } from './core.js';
import { BOARD_SIZE } from './layout.js';

function rotate90(cells) {
    let minX = Infinity, minY = Infinity;
    const rotated = cells.map(([x, y]) => {
        const nx = y;
        const ny = -x;
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        return [nx, ny];
    });
    return rotated.map(([x, y]) => [x - minX, y - minY]);
}

function getRotations(cells) {
    const variants = [];
    let current = cells;
    const seen = new Set();
    for (let i = 0; i < 4; i++) {
        const key = current.map(c => c.join(',')).sort().join('|');
        if (!seen.has(key)) {
            seen.add(key);
            variants.push(current);
        }
        current = rotate90(current);
    }
    return variants;
}

const BASE_SHAPES = {
    dot: [[0,0]],
    line2: [[0,0],[1,0]],
    line3: [[0,0],[1,0],[2,0]],
    line4: [[0,0],[1,0],[2,0],[3,0]],
    line5: [[0,0],[1,0],[2,0],[3,0],[4,0]],
    diag2: [[0,0],[1,1]],
    diag3: [[0,0],[1,1],[2,2]],
    diag4: [[0,0],[1,1],[2,2],[3,3]],
    square2: [[0,0],[1,0],[0,1],[1,1]],
    square3: [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],
    rect23: [[0,0],[1,0],[0,1],[1,1],[0,2],[1,2]],
    cross: [[1,0],[0,1],[1,1],[2,1],[1,2]],
    L4: [[0,0],[0,1],[0,2],[1,2]],
    L5: [[0,0],[0,1],[0,2],[1,0],[2,0]],
    T5: [[0,0],[1,0],[2,0],[1,1],[1,2]],
    P5: [[0,0],[1,0],[2,0],[0,1],[2,1]],
    corner3: [[0,0],[0,1],[1,1]],
    complex6: [[0,0],[0,1],[0,2],[1,0],[1,1],[2,0]],
    complex8: [[1,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2],[1,3]],
    T4: [[1,0],[0,1],[1,1],[2,1]],
    rect24: [[0,0],[1,0],[2,0],[3,0],[0,1],[1,1],[2,1],[3,1]],
    complex12: [[0,0],[1,0],[0,1],[1,1],[0,2],[1,2],[2,2],[3,2],[0,3],[1,3],[2,3],[3,3]],
    S4: [[0,0],[0,1],[1,1],[1,2]],
    bracket6: [[0,0],[1,0],[0,1],[0,2],[0,3],[1,3]],
    H8: [[0,0],[3,0],[0,1],[1,1],[2,1],[3,1],[0,2],[3,2]],
    step8: [[0,0],[1,0],[0,1],[1,1],[1,2],[2,2],[1,3],[2,3]],
    snake6: [[1,0],[0,1],[1,1],[2,2],[3,2],[2,3]],
    complex10: [[0,0],[1,0],[2,0],[3,0],[1,1],[2,1],[1,2],[2,2],[1,3],[2,3]],
    hook8: [[0,0],[0,1],[2,1],[0,2],[1,2],[2,2],[0,3],[1,3]],
    rim8: [[0,0],[1,0],[2,0],[3,0],[0,1],[3,1],[3,2],[3,3]],
    corner5: [[0,0],[0,1],[1,1],[0,2],[1,2]],
};

const SHAPES = [];
function addShape(cells, wEmpty, wMid, wFull) { SHAPES.push({ cells, wEmpty, wMid, wFull }); }
function addRotations(cells, wEmpty, wMid, wFull) {
    for (const rot of getRotations(cells)) addShape(rot, wEmpty, wMid, wFull);
}

addShape(BASE_SHAPES.dot, 1, 10, 30);
addRotations(BASE_SHAPES.line2, 5, 15, 25);
addRotations(BASE_SHAPES.line3, 10, 15, 20);
addRotations(BASE_SHAPES.line4, 15, 10, 10);
addRotations(BASE_SHAPES.line5, 20, 5, 3);
addRotations(BASE_SHAPES.diag2, 5, 12, 15);
addRotations(BASE_SHAPES.diag3, 10, 10, 10);
addRotations(BASE_SHAPES.diag4, 12, 5, 3);
addShape(BASE_SHAPES.square2, 15, 15, 10);
addShape(BASE_SHAPES.square3, 10, 2, 1);
addRotations(BASE_SHAPES.rect23, 10, 5, 2);
addShape(BASE_SHAPES.cross, 10, 8, 5);
addRotations(BASE_SHAPES.L4, 10, 8, 5);
addRotations(BASE_SHAPES.L5, 12, 6, 2);
addRotations(BASE_SHAPES.T5, 10, 5, 2);
addRotations(BASE_SHAPES.P5, 10, 4, 2);
addRotations(BASE_SHAPES.corner3, 5, 10, 15);
addRotations(BASE_SHAPES.complex6, 12, 4, 1);
addRotations(BASE_SHAPES.bracket6, 12, 4, 1);
addRotations(BASE_SHAPES.complex8, 15, 2, 1);
addRotations(BASE_SHAPES.T4, 10, 8, 4);
addRotations(BASE_SHAPES.rect24, 12, 4, 1);
addRotations(BASE_SHAPES.complex12, 15, 2, 1);
addRotations(BASE_SHAPES.S4, 10, 8, 5);
addRotations(BASE_SHAPES.H8, 8, 4, 2);
addRotations(BASE_SHAPES.step8, 8, 4, 2);
addRotations(BASE_SHAPES.snake6, 10, 5, 3);
addRotations(BASE_SHAPES.complex10, 15, 2, 1);
addRotations(BASE_SHAPES.hook8, 15, 2, 1);
addRotations(BASE_SHAPES.rim8, 15, 2, 1);
addRotations(BASE_SHAPES.corner5, 10, 5, 3);

let queue = [];
let nextId = 1;
const QUEUE_MAX = 3;
let allowComboAssist = false;

// РџСЂР°РІРёР»Р° РІС‹РґР°С‡Рё:
//   вЂў РѕСЃРЅРѕРІРЅР°СЏ РІС‹РґР°С‡Р° вЂ” РѕРґРЅР° РёР· LARGE_BAND СЃР°РјС‹С… РєСЂСѓРїРЅС‹С… С„РёРіСѓСЂ, РєРѕС‚РѕСЂС‹Рµ
//     РіР°СЂР°РЅС‚РёСЂРѕРІР°РЅРЅРѕ РІСЃС‚Р°СЋС‚ РЅР° С‚РµРєСѓС‰РµРµ РїРѕР»Рµ;
//   вЂў РєРѕРіРґР° РЅР° РїРѕР»Рµ РІР»РµР·Р°СЋС‚ С‚РѕР»СЊРєРѕ С„РёРіСѓСЂС‹ в‰¤ SMALL_LIMIT РєР»РµС‚РѕРє вЂ” РІС‹РґР°С‘Рј РёС…
//     РїРѕ РѕРґРЅРѕР№ РёР· РїРµСЂРµРјРµС€Р°РЅРЅРѕРіРѕ РјРµС€РєР°, Р±РµР· РїРѕРІС‚РѕСЂРѕРІ;
//   вЂў В«С€С‚СЂР°С„В»: РµСЃР»Рё РІС‹РґР°РЅРЅРѕР№ РјРµР»РєРѕР№ С„РёРіСѓСЂРѕР№ РјРѕР¶РЅРѕ Р±С‹Р»Рѕ СѓР±СЂР°С‚СЊ Р»РёРЅРёСЋ, Р° РёРіСЂРѕРє
//     РїРѕСЃС‚Р°РІРёР» РµС‘ С‚Р°Рє, С‡С‚Рѕ Р»РёРЅРёСЏ РЅРµ СѓР±СЂР°Р»Р°СЃСЊ вЂ” СЃР»РµРґСѓСЋС‰Р°СЏ С„РёРіСѓСЂР° СЂР°РІРЅРѕРІРµСЂРѕСЏС‚РЅРѕ
//     Р»СЋР±Р°СЏ РёР· РІСЃРµРіРѕ СЃРїРёСЃРєР°.
const SMALL_LIMIT = 4;   // В«РјРµР»РєР°СЏВ» С„РёРіСѓСЂР° вЂ” 4 РєР»РµС‚РєРё Рё РјРµРЅСЊС€Рµ
const LARGE_BAND = 5;    // СЃРєРѕР»СЊРєРѕ СЃР°РјС‹С… РєСЂСѓРїРЅС‹С… СЂР°Р·РјРµСЂРѕРІ СѓС‡Р°СЃС‚РІСѓРµС‚ РІ СЂРѕР·С‹РіСЂС‹С€Рµ
export const PRICE_TAG_MAX = 99;   // Р±РѕР»СЊС€Рµ РґРІСѓС… С†РёС„СЂ С†РµРЅРЅРёРє РЅРµ РїРѕРєР°Р·С‹РІР°РµС‚

// РњРµС€РѕРє РјРµР»РєРёС… С„РёРіСѓСЂ: РєР°Р¶РґР°СЏ РІС‹РґР°С‘С‚СЃСЏ РѕРґРёРЅ СЂР°Р· Р·Р° РїСЂРѕС…РѕРґ, РїРѕСЂСЏРґРѕРє РїРµСЂРµРјРµС€Р°РЅ
let smallBag = [];

// РћРґРЅРѕСЂР°Р·РѕРІС‹Р№ С€С‚СЂР°С„ РїРѕСЃР»Рµ СѓРїСѓС‰РµРЅРЅРѕР№ РІРѕР·РјРѕР¶РЅРѕСЃС‚Рё СѓР±СЂР°С‚СЊ Р»РёРЅРёСЋ
let forceUniformNext = false;

function makeShape(template) {
    return {
        id: nextId++,
        cells: template.cells,
        colorIndex: Math.floor(Math.random() * 7),
        // В«Р¦РµРЅРЅРёРєВ» С„РёРіСѓСЂС‹: 1 вЂ” Р·РЅР°С‡РѕРє РµС‰С‘ РЅРµ РїРѕРєР°Р·С‹РІР°РµС‚СЃСЏ. Р Р°СЃС‚С‘С‚ РЅР° 1 Р·Р° РєР°Р¶РґС‹Р№
        // С…РѕРґ РёРіСЂРѕРєР°, РїРѕРєР° С„РёРіСѓСЂР° СЃС‚РѕРёС‚ РІ Р»РµРЅС‚Рµ, Рё СѓРјРЅРѕР¶Р°РµС‚ РѕС‡РєРё Р·Р° СѓСЃС‚Р°РЅРѕРІРєСѓ.
        priceTag: 1,
        // Р¤Р»Р°Р¶РѕРє СЃС‚Р°РІРёС‚СЃСЏ РІ РјРѕРјРµРЅС‚ РІС‹РґР°С‡Рё: СЌС‚РѕР№ РјРµР»РєРѕР№ С„РёРіСѓСЂРѕР№ РїСЂСЏРјРѕ СЃРµР№С‡Р°СЃ
        // РјРѕР¶РЅРѕ СѓР±СЂР°С‚СЊ Р»РёРЅРёСЋ. РќСѓР¶РµРЅ, С‡С‚РѕР±С‹ С‡РµСЃС‚РЅРѕ РЅР°РєР°Р·С‹РІР°С‚СЊ С‚РѕР»СЊРєРѕ Р·Р°
        // СѓРїСѓС‰РµРЅРЅСѓСЋ РІРѕР·РјРѕР¶РЅРѕСЃС‚СЊ.
        couldClear: template.cells.length <= SMALL_LIMIT && shapeCanClearLine(template),
    };
}

export function createHammer() {
    return {
        id: nextId++,
        cells: [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],
        colorIndex: 0,
        isHammer: true,
    };
}

function getFillRatio() {
    const grid = getGrid();
    let filled = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
            if (grid[r][c] !== 0) filled++;
        }
    }
    return filled / (BOARD_SIZE * BOARD_SIZE);
}

// Р’Р·РІРµС€РµРЅРЅС‹Р№ СЂР°РЅРґРѕРј РїРѕ Р·Р°РїРѕР»РЅРµРЅРЅРѕСЃС‚Рё РїРѕР»СЏ. РСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ РІ В«РїР°РЅРёС‡РµСЃРєРѕРјВ» СЂРµР¶РёРјРµ
// Рё РєР°Рє СЃС‚СЂР°С…РѕРІРєР°, РєРѕРіРґР° РЅР° РїРѕР»Рµ РЅРµ РІР»РµР·Р°РµС‚ РЅРё РѕРґРЅР° С„РёРіСѓСЂР°.
function pickWeightedShape() {
    const fill = getFillRatio();
    let zone = 1;
    let blend = 0;

    if (fill <= 0.3) { zone = 0; blend = fill / 0.3; }
    else if (fill >= 0.7) { zone = 2; blend = (fill - 0.7) / 0.3; }
    else { zone = 1; blend = 0; }

    const weights = SHAPES.map(s => {
        let w1, w2;
        if (zone === 0) { w1 = s.wEmpty; w2 = s.wMid; }
        else if (zone === 1) { return s.wMid; }
        else { w1 = s.wMid; w2 = s.wFull; }
        return w1 + (w2 - w1) * blend;
    });

    const total = weights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * total;
    let chosen = SHAPES[0];

    for (let i = 0; i < SHAPES.length; i++) {
        roll -= weights[i];
        if (roll <= 0) { chosen = SHAPES[i]; break; }
    }

    return chosen;
}

// РљР°РЅРѕРЅРёС‡РµСЃРєРёР№ РєР»СЋС‡ С„РёРіСѓСЂС‹: РѕРґРёРЅР°РєРѕРІС‹Р№ РґР»СЏ РІСЃРµС… РµС‘ РїРѕРІРѕСЂРѕС‚РѕРІ,
// С‡С‚РѕР±С‹ РѕРґРЅР° Рё С‚Р° Р¶Рµ С„РёРіСѓСЂР° РЅРµ РІС‹РїР°РґР°Р»Р° РґРІР°Р¶РґС‹ Р·Р° РїСЂРѕС…РѕРґ.
function normalizeCells(cells) {
    let minX = Infinity, minY = Infinity;
    for (const [x, y] of cells) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
    }
    return cells
        .map(([x, y]) => [x - minX, y - minY])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .map(c => c.join(','))
        .join('|');
}

function canonicalKey(cells) {
    const variants = [];
    let current = cells;
    for (let i = 0; i < 4; i++) {
        variants.push(normalizeCells(current));
        current = rotate90(current);
    }
    variants.sort();
    return variants[0];
}

// РњРµС€РѕРє РјРµР»РєРёС… С„РёРіСѓСЂ: РІСЃРµ СѓРЅРёРєР°Р»СЊРЅС‹Рµ С„РёРіСѓСЂС‹ в‰¤ SMALL_LIMIT РєР»РµС‚РѕРє,
// РїРµСЂРµРјРµС€Р°РЅРЅС‹Рµ СЃР»СѓС‡Р°Р№РЅРѕ. РџРѕРІРѕСЂРѕС‚С‹ РѕРґРЅРѕР№ С„РёРіСѓСЂС‹ СЃС‡РёС‚Р°СЋС‚СЃСЏ РѕРґРЅРѕР№ С„РёРіСѓСЂРѕР№.
function buildSmallBag() {
    const groups = new Map();
    for (const s of SHAPES) {
        if (s.cells.length > SMALL_LIMIT) continue;
        const key = canonicalKey(s.cells);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(s);
    }

    const bags = Array.from(groups.values());
    for (let i = bags.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bags[i], bags[j]] = [bags[j], bags[i]];
    }
    return bags;
}

// РЎР»РµРґСѓСЋС‰Р°СЏ РјРµР»РєР°СЏ С„РёРіСѓСЂР° СЃ РіР°СЂР°РЅС‚РёРµР№ СѓСЃС‚Р°РЅРѕРІРєРё.
// Р“СЂСѓРїРїС‹, РєРѕС‚РѕСЂС‹Рµ СЃРµР№С‡Р°СЃ РЅРµ РІР»РµР·Р°СЋС‚, РїСЂРѕРїСѓСЃРєР°РµРј вЂ” РѕРЅРё РѕСЃС‚Р°РЅСѓС‚СЃСЏ РЅР° РїРѕС‚РѕРј.
function pickSmallFitting() {
    if (smallBag.length === 0) smallBag = buildSmallBag();

    for (let i = 0; i < smallBag.length; i++) {
        const fitting = smallBag[i].filter(s => canPlaceAnywhere(s));
        if (fitting.length === 0) continue;
        smallBag.splice(i, 1);
        return fitting[Math.floor(Math.random() * fitting.length)];
    }

    return null;
}

// РћРґРЅР° РёР· LARGE_BAND СЃР°РјС‹С… РєСЂСѓРїРЅС‹С… РІР»РµР·Р°СЋС‰РёС… С„РёРіСѓСЂ, РІС‹Р±СЂР°РЅРЅР°СЏ СЃР»СѓС‡Р°Р№РЅС‹Рј РѕР±СЂР°Р·РѕРј.
function pickFromTopSizes(fitting) {
    const sizes = [];
    for (const s of fitting) {
        if (!sizes.includes(s.cells.length)) sizes.push(s.cells.length);
    }
    sizes.sort((a, b) => b - a);

    const band = sizes.slice(0, LARGE_BAND);
    const candidates = fitting.filter(s => band.includes(s.cells.length));
    return candidates[Math.floor(Math.random() * candidates.length)];
}

function pickShape() {
    // РџРѕРґС‹РіСЂС‹РІР°РЅРёРµ: СЃРµСЂРёСЏ РєРѕРјР±Рѕ Р¶РёРІР° (comboLines >= 3), Рё РІ Р»РµРЅС‚Рµ РЅРµС‚ С„РёРіСѓСЂС‹,
    // РєРѕС‚РѕСЂР°СЏ РјРѕР¶РµС‚ Р·Р°РєСЂС‹С‚СЊ С…РѕС‚СЏ Р±С‹ РѕРґРЅСѓ Р»РёРЅРёСЋ. РЎ С€Р°РЅСЃРѕРј 50% РІС‹РґР°С‘Рј С‚Р°РєСѓСЋ С„РёРіСѓСЂСѓ.
    if (allowComboAssist && getComboLines() >= 3) {
        const queueHas = queue.some(s => !s.isHammer && shapeCanClearLine(s));
        if (!queueHas) {
            const candidates = SHAPES.filter(s => shapeCanClearLine(s));
            if (candidates.length > 0 && Math.random() < 1.0) {
                const chosen = candidates[Math.floor(Math.random() * candidates.length)];
                allowComboAssist = false; // РѕРґРЅР° РїРѕРґРјРµРЅР° Р·Р° С…РѕРґ
                return {
                    id: nextId++,
                    cells: chosen.cells,
                    colorIndex: Math.floor(Math.random() * 7),
                };
            }
        }
    }

    // РЁС‚СЂР°С„ Р·Р° СѓРїСѓС‰РµРЅРЅСѓСЋ Р»РёРЅРёСЋ: СЂРѕРІРЅРѕ РѕРґРЅР° С„РёРіСѓСЂР°, СЃР»СѓС‡Р°Р№РЅР°СЏ РёР· РІСЃРµРіРѕ СЃРїРёСЃРєР°.
    if (forceUniformNext) {
        forceUniformNext = false;
        return makeShape(SHAPES[Math.floor(Math.random() * SHAPES.length)]);
    }

    // Р§С‚Рѕ РІРѕРѕР±С‰Рµ РІР»РµР·Р°РµС‚ РЅР° С‚РµРєСѓС‰РµРµ РїРѕР»Рµ
    const fitting = [];
    let maxCells = 0;
    for (const s of SHAPES) {
        if (!canPlaceAnywhere(s)) continue;
        fitting.push(s);
        if (s.cells.length > maxCells) maxCells = s.cells.length;
    }

    // РќРё РѕРґРЅР° С„РёРіСѓСЂР° РЅРµ РІР»РµР·Р°РµС‚ (РёРіСЂР° С„Р°РєС‚РёС‡РµСЃРєРё РїСЂРѕРёРіСЂР°РЅР°) вЂ” РІР·РІРµС€РµРЅРЅС‹Р№ СЂР°РЅРґРѕРј.
    if (fitting.length === 0) {
        return makeShape(pickWeightedShape());
    }

    // РћСЃРЅРѕРІРЅРѕР№ СЂРµР¶РёРј: РѕРґРЅР° РёР· 5 СЃР°РјС‹С… РєСЂСѓРїРЅС‹С… РІР»РµР·Р°СЋС‰РёС… С„РёРіСѓСЂ.
    if (maxCells > SMALL_LIMIT) {
        return makeShape(pickFromTopSizes(fitting));
    }

    // Р—Р°Р¶Р°С‚РѕРµ РїРѕР»Рµ: С‚РѕР»СЊРєРѕ РјРµР»РєРёРµ С„РёРіСѓСЂС‹, РєР°Р¶РґР°СЏ вЂ” РѕРґРёРЅ СЂР°Р· Р·Р° РїСЂРѕС…РѕРґ.
    const small = pickSmallFitting();
    if (small) return makeShape(small);

    // РњРµС€РѕРє РёСЃС‡РµСЂРїР°РЅ, РЅРѕ РІР»РµР·Р°РµС‚ С‚РѕР»СЊРєРѕ РјРµР»РѕС‡СЊ вЂ” Р±РµСЂС‘Рј СЃР°РјСѓСЋ РєСЂСѓРїРЅСѓСЋ РёР· РІР»РµР·Р°СЋС‰РёС….
    const best = fitting.filter(s => s.cells.length === maxCells);
    return makeShape(best[Math.floor(Math.random() * best.length)]);
}

export function initQueue() {
    queue = [];
    nextId = 1;
    allowComboAssist = false;
    smallBag = [];
    forceUniformNext = false;
    while (queue.length < QUEUE_MAX) queue.push(pickShape());
}

export function getQueue() { return queue; }
export function getAt(index) { return queue[index]; }

// index вЂ” СЃР»РѕС‚, РєРѕС‚РѕСЂС‹Р№ СѓР±РёСЂР°РµРј; clearedLines вЂ” Р±С‹Р»Рё Р»Рё СѓР±СЂР°РЅС‹ Р»РёРЅРёРё СЌС‚РёРј С…РѕРґРѕРј.
// вЂў Р›РёРЅРёСЏ СѓР±СЂР°РЅР° в†’ РѕР±С‹С‡РЅР°СЏ РІС‹РґР°С‡Р° Рё СЃРІРµР¶РёР№ РјРµС€РѕРє РјРµР»РєРёС… С„РёРіСѓСЂ.
// вЂў РњРµР»РєРѕР№ С„РёРіСѓСЂРѕР№ РјРѕР¶РЅРѕ Р±С‹Р»Рѕ СѓР±СЂР°С‚СЊ Р»РёРЅРёСЋ, Р° РёРіСЂРѕРє СЌС‚РѕРіРѕ РЅРµ СЃРґРµР»Р°Р» в†’
//   СЃР»РµРґСѓСЋС‰Р°СЏ С„РёРіСѓСЂР° Р±СѓРґРµС‚ СЂР°РІРЅРѕРІРµСЂРѕСЏС‚РЅРѕ Р»СЋР±РѕР№ РёР· РІСЃРµРіРѕ СЃРїРёСЃРєР°.
export function removeAt(index, clearedLines = false) {
    const removed = queue[index];
    queue.splice(index, 1);

    // В«Р¦РµРЅРЅРёРєВ»: Сѓ РєР°Р¶РґРѕР№ РѕСЃС‚Р°РІС€РµР№СЃСЏ С„РёРіСѓСЂС‹ +1 Р·Р° С…РѕРґ РёРіСЂРѕРєР°
    for (const s of queue) {
        if (s.isHammer) continue;
        s.priceTag = Math.min(PRICE_TAG_MAX, (s.priceTag || 1) + 1);
    }

    if (clearedLines) {
        smallBag = [];   // Р»РёРЅРёСЏ СѓР±СЂР°РЅР° вЂ” РјРµС€РѕРє РјРµР»РєРёС… С„РёРіСѓСЂ РЅР°С‡РёРЅР°РµРј Р·Р°РЅРѕРІРѕ
    } else if (removed && removed.couldClear) {
        forceUniformNext = true;
    }

    allowComboAssist = true;
    while (queue.length < QUEUE_MAX) queue.push(pickShape());
    allowComboAssist = false;
}

export function replaceWithHammer(index) {
    if (index >= 0 && index < queue.length) {
        queue[index] = createHammer();
    }
}

export function resetQueue() {
    initQueue();
}

// Р“Р°СЂР°РЅС‚РёСЂРѕРІР°РЅРЅР°СЏ С„РёРіСѓСЂР° В«РІС‚РѕСЂРѕРіРѕ С€Р°РЅСЃР°В»: РјР°РєСЃРёРјР°Р»СЊРЅРѕ Р±РѕР»СЊС€Р°СЏ РїРѕ С‡РёСЃР»Сѓ РєР»РµС‚РѕРє
// СЃСЂРµРґРё С‚РµС…, С‡С‚Рѕ РјРѕР¶РЅРѕ РїРѕСЃС‚Р°РІРёС‚СЊ РЅР° С‚РµРєСѓС‰РµРµ РїРѕР»Рµ. Р‘РµР· СЌС„С„РµРєС‚РѕРІ Рё РЅР°РґРїРёСЃРµР№.
// Р’СЃС‚Р°С‘С‚ РІ РєСЂР°Р№РЅРµ РїСЂР°РІС‹Р№ СЃР»РѕС‚ (queue[QUEUE_MAX - 1]), РІСЉРµР·Р¶Р°СЏ СЃРїСЂР°РІР° РєР°Рє РѕР±С‹С‡РЅР°СЏ С„РёРіСѓСЂР°.
export function giveGuaranteedShape() {
    const candidates = SHAPES.filter(s => canPlaceAnywhere(s));
    if (candidates.length === 0) return false;

    let maxCells = 0;
    for (const s of candidates) {
        if (s.cells.length > maxCells) maxCells = s.cells.length;
    }
    const best = candidates.filter(s => s.cells.length === maxCells);
    const chosen = best[Math.floor(Math.random() * best.length)];

    const shape = makeShape(chosen);

    if (queue.length === 0) {
        queue.push(shape);
    } else {
        queue[QUEUE_MAX - 1] = shape;
    }
    return true;
}
export { SHAPES };

