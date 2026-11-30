// Проверка конфигов спецэффектов: полнота, диапазоны и рост силы по ступеням.
import { EFFECTS } from './settings_effects/index.js';

const ORDER = ['СУПЕР', 'МЕГА', 'УЛЬТРА', 'ХИТ', 'ПЕРФЕКТО', 'УЛЬТИМА', 'РЕКОРД', 'ЭПИК', 'ЛЕГЕНД', 'ТОП'];

let fails = 0;
const rows = [];

for (const name of ORDER) {
    const fx = EFFECTS[name];
    if (!fx) {
        console.log(`ПРОВАЛ: нет эффекта «${name}»`);
        fails++;
        continue;
    }

    const problems = [];

    if (!fx.flash) problems.push('нет flash');
    else {
        if (typeof fx.flash.color !== 'number') problems.push('flash.color');
        if (!(fx.flash.alpha > 0 && fx.flash.alpha <= 0.8)) problems.push('flash.alpha');
        if (!(fx.flash.duration >= 200 && fx.flash.duration <= 900)) problems.push('flash.duration');
    }

    if (!fx.shake) problems.push('нет shake');
    else {
        if (!(fx.shake.intensity >= 4 && fx.shake.intensity <= 32)) problems.push('shake.intensity');
        if (!(fx.shake.duration >= 200 && fx.shake.duration <= 900)) problems.push('shake.duration');
    }

    if (!fx.shockwave) problems.push('нет shockwave');
    else if (!((fx.shockwave.rings || 3) >= 1 && (fx.shockwave.rings || 3) <= 6)) problems.push('shockwave.rings');

    if (!fx.rays) problems.push('нет rays');
    else {
        if (!(fx.rays.count >= 6 && fx.rays.count <= 34)) problems.push('rays.count');
        if (!(fx.rays.radius >= 140 && fx.rays.radius <= 360)) problems.push('rays.radius');
        if (!(fx.rays.alpha > 0 && fx.rays.alpha <= 0.6)) problems.push('rays.alpha');
    }

    if (!fx.particles) problems.push('нет particles');
    else {
        if (!(fx.particles.count >= 8 && fx.particles.count <= 100)) problems.push('particles.count');
        if (!(fx.particles.speed >= 5 && fx.particles.speed <= 30)) problems.push('particles.speed');
        const colors = fx.particles.colors;
        if (!Array.isArray(colors) || colors.length === 0) problems.push('particles.colors');
        else if (colors.some(c => typeof c !== 'number')) problems.push('particles.colors[]');
    }

    if (fx.confetti) {
        if (!(fx.confetti.count >= 8 && fx.confetti.count <= 90)) problems.push('confetti.count');
        if (!Array.isArray(fx.confetti.colors) || fx.confetti.colors.length === 0) problems.push('confetti.colors');
    }

    if (fx.vignette && !(fx.vignette.alpha > 0 && fx.vignette.alpha <= 0.35)) problems.push('vignette.alpha');

    if (problems.length) fails += problems.length;

    rows.push({ name, fx, problems });
}

console.log('ступень      flash  shake  кольца  лучи  искры  конфетти  виньетка  статус');
for (const { name, fx, problems } of rows) {
    console.log(
        name.padEnd(11)
        + String(fx.flash ? fx.flash.alpha : '-').padEnd(7)
        + String(fx.shake ? fx.shake.intensity : '-').padEnd(7)
        + String(fx.shockwave ? (fx.shockwave.rings || 3) : '-').padEnd(8)
        + String(fx.rays ? fx.rays.count : '-').padEnd(6)
        + String(fx.particles ? fx.particles.count : '-').padEnd(7)
        + String(fx.confetti ? fx.confetti.count : '-').padEnd(10)
        + String(fx.vignette ? 'да' : '-').padEnd(10)
        + (problems.length ? 'ПРОВАЛ: ' + problems.join(', ') : 'OK')
    );
}

// Монотонность: сила растёт от СУПЕР к ТОП
const seq = ORDER.map(n => EFFECTS[n]).filter(Boolean);
const monotone = (getter, label) => {
    let ok = true;
    for (let i = 1; i < seq.length; i++) {
        if (getter(seq[i]) < getter(seq[i - 1])) ok = false;
    }
    if (!ok) fails++;
    console.log(`  ${ok ? 'OK  ' : 'ПРОВАЛ'} рост «${label}» от СУПЕР к ТОП`);
};

console.log('\nМонотонность:');
monotone(f => f.shake.intensity, 'тряска');
monotone(f => f.flash.alpha, 'вспышка');
monotone(f => f.particles.count, 'искры');
monotone(f => f.rays.count, 'лучи');
monotone(f => f.shockwave.rings || 3, 'кольца');

console.log('\nИтог:', fails === 0 ? 'OK' : `ПРОВАЛ (${fails})`);
