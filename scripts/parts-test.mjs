// Selling by the strip, opening hours with duty nights, reading a dollar rate (no browser):  node scripts/parts-test.mjs   (Node 24)
import { boxesAnd, differ, lineQty, partLine, partPrice, plainQty, qtyText, ratioFor, shownQty, snap, wholeUp } from '../src/parts.ts';
import { quickPaid } from '../src/prices.ts';
import { comingNights, openNow } from '../src/duty.ts';
import { findRates, RATE_SITES } from '../worker/rate.ts';
let bad = 0, n = 0;
const eq = (name, a, b) => { n++; const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('✗', name, x, '≠', y); } };
const L = (ar, en) => en, I = (price, parts, o = {}) => ({ id: 'a', price, parts, ...o }), money = (l) => Math.round(l.qty * l.price * 100) / 100;

eq('plain share', partPrice(I(9000, 3)), 3000); eq('rounded', partPrice(I(10000, 3)), 3333); eq('small money', partPrice(I(1, 3)), 0.33); eq('not split', partPrice(I(9000)), 0); eq('split of 1 is no split', partPrice(I(9000, 1)), 0);
eq('typed price kept', partPrice(I(10000, 3, { partRatio: ratioFor(10000, 3, 3500) })), 3500);
eq('typed plain share = no ratio', ratioFor(9000, 3, 3000), undefined); eq('typed nothing', ratioFor(9000, 3, 0), undefined);
eq('box +10% → strip +10%', partPrice(I(11000, 3, { partRatio: ratioFor(10000, 3, 3500) })), 3850);
eq('two zeros removed', partPrice(I(100, 3, { partRatio: ratioFor(10000, 3, 3500) })), 35);

const it = I(10000, 3, { partRatio: 1.05 });
eq('1 strip', money(partLine(it, 1 / 3, true)), 3500); eq('2 strips', money(partLine(it, 2 / 3, true)), 7000); eq('3 strips = a box', money(partLine(it, 1, true)), 10000);
eq('7 strips = 2 boxes + 1', money(partLine(it, 7 / 3, true)), 23500); eq('2 boxes', money(partLine(it, 2)), 20000);
eq('never dearer than the box', money(partLine(I(10000, 3, { partRatio: 1.8 }), 2 / 3, true)), 10000);
eq('strips shown', shownQty(partLine(it, 7 / 3, true)), 7); eq('boxes shown', shownQty(partLine(it, 2)), 2);
eq('strip asked, not split any more', [partLine(I(10000), 1 / 3, 3).qty, partLine(I(10000), 1 / 3, 3).per], [1, undefined]);
eq('at least one', partLine(it, 0, true).qty, 1 / 3);

for (const p of [2, 3, 6, 7, 9, 10, 30, 100]) { let q = 1; for (let k = 0; k < p; k++) q = snap(q - 1 / p); eq(`box of ${p} sold strip by strip leaves nothing`, q, 0); eq(`…and as the plain sum of moves`, snap(1 - Array(p).fill(1 / p).reduce((a, b) => a + b, 0)), 0); }
eq('-0 is 0', Object.is(snap(-1e-9), 0), true);
eq('text', [qtyText(7 / 3, it, L), qtyText(1 / 3, it, L), qtyText(2, it, L), qtyText(0, it, L), qtyText(-1 / 3, it, L), qtyText(-4 / 3, it, L)], ['2 + 1 strip', '1 strip', '2', '0', '-1 strip', '-1 + 1 strip']);
eq('arabic', qtyText(7 / 3, { ...it, partName: 'ampoule' }, (a) => a), '2 و 1 أمبولة');
eq('split changed later', qtyText(7 / 3, I(1, 2), L), '2.33'); eq('split removed later', qtyText(7 / 3, I(1), L), '2.33'); eq('0.999999 is one box', boxesAnd(0.999999, 3), { neg: false, boxes: 1 });
eq('line', [lineQty({ qty: 2 }, L), lineQty({ qty: 7 / 3, part: { k: 7, n: 3 } }, L)], ['2', '7 strip']);
eq('order need', [wholeUp(3.00000001), wholeUp(3.34), wholeUp(-1)], [3, 4, -1]); eq('differ', [differ(1, 0.9999999), differ(1, 1 - 1 / 100)], [false, true]); eq('plain', plainQty(7 / 3), 2.33);

// --- duty nights (24 December 2026 is a Thursday)
const at = (d, t) => new Date(`${d}T${t}:00`), H = { opens: '09:00', closes: '23:00', closedDay: 5, duty: [{ d: '2026-12-24', until: '02:00' }] }, o = (h, d, t) => { const x = openNow(h, at(d, t)); return `${x.open}:${x.until}:${x.duty}`; };
eq('normal hours, closes late tonight', o(H, '2026-12-24', '12:00'), 'true:02:00:false'); eq('after closing, on duty', o(H, '2026-12-24', '23:30'), 'true:02:00:true'); eq('after midnight', o(H, '2026-12-25', '01:59'), 'true:02:00:true');
eq('over', o(H, '2026-12-25', '02:00'), 'false:23:00:false'); eq('day off', o(H, '2026-12-25', '12:00'), 'false:23:00:false'); eq('the night before is not', o(H, '2026-12-23', '23:30'), 'false:23:00:false');
eq('closes after midnight anyway', [o({ ...H, closes: '01:00' }, '2026-12-25', '00:30'), o({ ...H, closes: '01:00', duty: [] }, '2026-12-25', '00:30'), o({ ...H, closes: '01:00', duty: [] }, '2026-12-25', '01:30')], ['true:02:00:false', 'true:01:00:false', 'false:01:00:false']);
eq('24 hours', o({ ...H, opens: '09:00', closes: '09:00' }, '2026-12-24', '03:00'), 'true::false'); eq('until before midnight', o({ ...H, duty: [{ d: '2026-12-24', until: '23:45' }] }, '2026-12-24', '23:40'), 'true:23:45:true');
const two = { ...H, duty: [{ d: '2026-12-30', until: '01:00' }, { d: '2026-12-24', until: '02:00' }, { d: '2026-12-01', until: '02:00' }] };
eq('coming nights', comingNights(two, at('2026-12-25', '01:00')).map((x) => x.d + x.tonight), ['2026-12-24true', '2026-12-30false']); eq('gone in the morning', comingNights(two, at('2026-12-25', '10:00')).map((x) => x.d), ['2026-12-30']);
const F = { opens: '09:00', closes: '21:00', closedDay: 5, duty: [{ d: '2026-12-25', until: '21:00' }] }; // duty on the day off
eq('day off, open all day', [o(F, '2026-12-25', '08:00'), o(F, '2026-12-25', '15:00'), o(F, '2026-12-25', '21:30'), o(F, '2026-12-26', '03:00')], ['false:21:00:false', 'true:21:00:true', 'false:21:00:false', 'false:21:00:false']);
eq('day off, only the evening', [o({ ...F, duty: [{ d: '2026-12-25', from: '20:00', until: '02:00' }] }, '2026-12-25', '15:00'), o({ ...F, duty: [{ d: '2026-12-25', from: '20:00', until: '02:00' }] }, '2026-12-26', '01:00')], ['false:21:00:false', 'true:02:00:true']);
eq('not later than closing adds nothing', o({ ...F, duty: [{ d: '2026-12-24', until: '20:00' }] }, '2026-12-25', '03:00'), 'false:21:00:false'); eq('until the morning', o({ ...F, duty: [{ d: '2026-12-24', until: '09:00' }] }, '2026-12-25', '08:59'), 'true:09:00:true');
// --- the dollar: answers in the shapes such sites use
const R = (j) => findRates(j).map((x) => `${x.kind}:${x.rate}`);
eq('list', R({ data: [{ type: 'market', buy: '143.5', sell: '144.2' }, { type: 'official', buy: 134, sell: 135 }] }), ['market:144.2', 'official:135']);
eq('nested', R({ pair: 'USD_SYP', rates: { parallel: { bid: 143, ask: 144 }, central_bank: { bid: 134, ask: 135 } }, updated_at: '2026-12-24T10:00:00Z' }), ['market:144', 'official:135']); eq('flat', R({ pair: 'USD_SYP', buy: 143, sell: 144 }), ['market:144']);
const lira = (j) => RATE_SITES[0].read(j).map((x) => `${x.kind}:${x.rate}`), one = (buy, sell) => [{ currency: 'USD', buy, sell, mid: 1, timestamp: '2026-12-24T10:00:00Z', isManualOverride: false }];
eq('LiraScope: market and central bank, not its mixed list', [lira({ effectiveRates: one(1, 2), cbsRates: one(134, 135), marketRates: one(143, 144) }), lira({ data: { marketRates: one('143', '144') } }), lira({ error: 'limit' }), lira(null)], [['market:144', 'official:135'], ['market:144'], [], []]);
const real = {"disclaimer":"Disclaimer: LiraScope displays exchange rates \"as is\" from external sources (Central Bank of Syria and market sources).","timestampUtc":"2026-12-24T16:40:30.6364865Z","cbsRates":[{"currency":"USD","buy":134.000000,"sell":135.000000,"mid":134.500000,"timestampUtc":"2026-12-24T08:21:48.808523Z","isManualOverride":false,"isCalculated":false}],"marketRates":[{"currency":"USD","buy":142.000000,"sell":144.000000,"mid":143.000000,"timestampUtc":"2026-12-24T07:43:41.874684Z","isManualOverride":false,"isCalculated":false}],"effectiveRates":[{"currency":"USD","buy":142.000000,"sell":144.000000,"mid":143.000000,"timestampUtc":"2026-12-24T07:43:41.874684Z","isManualOverride":false,"isCalculated":false}]}; // a real answer of the site
eq('LiraScope: a real answer, with the date of each rate', RATE_SITES[0].read(real).map((x) => [x.kind, x.rate, x.date]), [['market', 144, '2026-12-24T07:43:41.874684Z'], ['official', 135, '2026-12-24T08:21:48.808523Z']]);
eq('its date', findRates({ updated_at: '2026-12-24', market: { sell: 144 } })[0].date, '2026-12-24'); eq('other currency', R({ rates: [{ currency: 'EUR', buy: 1, sell: 2 }] }), []); eq('nonsense', [R(null), R('x'), R({ sell: 'n/a' })], [[], [], []]);
eq('amounts a customer is likely to give', [2550, 3000, 450, 95000, 12, 1.1, 0].map(quickPaid), [[2600, 3000, 5000], [5000, 10000], [500, 1000], [100000], [15, 20, 50], [2, 5, 10], []]);
console.log(`${n - bad}/${n} ok`); process.exit(bad ? 1 : 0);
