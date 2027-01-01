// The ready-made groups on the 74 sample medicines, and the moves she approves (v0.45). Node 24:  node scripts/groups-test.mjs
// Only the rules are loaded (no database): the lines between "const FOR" and "/** Medicines in no group" of src/pins.ts.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { contentsOf } from '../src/ingredients.ts';
const pins = readFileSync(new URL('../src/pins.ts', import.meta.url), 'utf8'), seed = readFileSync(new URL('../src/seed.ts', import.meta.url), 'utf8');
const norm = (s) => (s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const cut = (a, b) => pins.slice(pins.indexOf(a), pins.indexOf(b));
const groupFor = new Function('norm', 'contentsOf', stripTypeScriptTypes(cut('const FOR:', '/** Medicines in no group').replace('export const', 'const')) + '; return groupFor;')(norm, contentsOf);
const S = JSON.parse(seed.match(/const SAMPLE: Row\[\] = (\[\[.*?\]\]);/s)[1]).map(([name, nameEn, generic, form, strength, category]) => ({ name, nameEn, generic, form, strength, category }));
const want = { bones: [0, 1, 2, 29, 35], mind: [3, 17, 34], vitamins: [4, 9, 10, 11, 24, 31, 38, 51, 52, 53, 55, 56], family: [5, 6, 7, 8, 64], eyes: [12], heart: [13, 20, 41], skin: [14, 15, 42, 43, 45, 62, 63, 65, 66, 67, 68, 69, 70, 71, 72, 73], stomach: [16, 27, 37, 40, 54, 59], energy: [18, 21, 28, 33, 36], urinary: [19, 50, 57, 60], cold: [22, 23, 25, 26, 58], kids: [30, 32, 34, 39], lice: [44, 48, 49, 61], pain: [46, 47] };
let bad = 0; const check = (n, ok, i = '') => { if (!ok) bad++; console.log(ok ? 'OK  ' : 'FAIL', n, ok ? '' : i); };
want.mind = [3, 17];
S.forEach((m, k) => { const g = groupFor(m); if (!want[g]?.includes(k)) check(`${k} ${m.name}`, false, `${g}, expected ${Object.keys(want).find((x) => want[x].includes(k))}`); });
check('all 74 sample medicines are in the right group', !bad && S.length === 74);
for (const [o, g] of [[{ name: 'نيستاتين', generic: 'nystatin' }, undefined], [{ name: 'ليبيتور', generic: 'atorvastatin' }, 'heart'], [{ name: 'أوغمنتين', generic: 'amoxicillin + clavulanic acid' }, 'antibiotic'], [{ name: 'غلوكوفاج', generic: 'metformin' }, 'heart'], [{ name: 'سيتامول', generic: 'paracetamol', form: 'مضغوطات' }, 'pain'], [{ name: 'تحميلة', generic: 'باراسيتامول' }, 'pain'], [{ name: 'كذا', form: 'مضغوطات' }, undefined], [{ name: 'كونكور', generic: 'bisoprolol' }, 'heart']]) check(`${o.name} → ${g || '—'}`, groupFor(o) === g, groupFor(o));
console.log(bad ? `${bad} FAILED` : 'ALL GOOD'); process.exit(bad ? 1 : 0);
