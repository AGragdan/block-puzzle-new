// Проверка градации времени исчезновения спецнадписей.
import {
    TEXT_HOLD,
    TEXT_FADE_DEFAULT,
    SPECIAL_TEXT_FADE_TIERS,
    getSpecialTextFadeDuration,
} from '../js/text_timing.js';

let fails = 0;
const check = (label, actual, expected) => {
    const ok = actual === expected;
    if (!ok) fails++;
    console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${label}: ${actual} (ожидалось ${expected})`);
};

console.log('Ступени растворения по числу показов конкретного слова:');
const cases = [
    [1, 480], [2, 480],                 // первое знакомство — как было
    [3, 380], [10, 380],                // чуть быстрее
    [11, 300], [50, 300], [9999, 300],  // ещё чуть быстрее
    [0, 480], [-5, 480], [NaN, 480],    // защита от мусорных значений
];
for (const [shows, expected] of cases) {
    check(`показ ${shows}`, getSpecialTextFadeDuration(shows), expected);
}

console.log('\nИнварианты:');
const t1 = getSpecialTextFadeDuration(1);
const t2 = getSpecialTextFadeDuration(3);
const t3 = getSpecialTextFadeDuration(11);

const invariants = [
    ['первая ступень = обычное растворение', t1 === TEXT_FADE_DEFAULT],
    ['каждая ступень короче предыдущей', t3 < t2 && t2 < t1],
    ['время полной видимости не меняется', TEXT_HOLD === 720],
    ['ступени монотонны', SPECIAL_TEXT_FADE_TIERS[0].fade > SPECIAL_TEXT_FADE_TIERS[1].fade
        && SPECIAL_TEXT_FADE_TIERS[1].fade > SPECIAL_TEXT_FADE_TIERS[2].fade],
    ['общее время (видимость + растворение) сокращается, но остаётся комфортным',
        (TEXT_HOLD + t3) >= 900],
];
for (const [label, ok] of invariants) {
    if (!ok) fails++;
    console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} ${label}`);
}

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
process.exit(fails === 0 ? 0 : 1);
