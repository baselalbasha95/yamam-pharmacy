// The arithmetic of one invoice: offers, the customer's own discount, points, delivery fee, insurance. One place, so the till and the
// assistant always ask for the same amount.
import { offerDiscounts, type Customer, type Insurer, type Item, type Offer } from './db';
import type { PartLine } from './parts';
import { roundMoney } from './prices';
import { today } from './util';

export interface InvoiceIn { cart: PartLine<Item>[]; offers: Offer[]; cust?: Customer; discount: number; fee: number; usePoints: boolean; insurer?: Insurer; loyalty: { enabled: boolean; pointValue: number; minRedeem: number }; decimals: number }
export function invoiceTotals({ cart, offers, cust, discount, fee, usePoints, insurer, loyalty: lo, decimals }: InvoiceIn) {
  const r2 = (n: number) => roundMoney(n, decimals);
  const sub = r2(cart.reduce((a, l) => a + l.qty * l.price, 0));
  const offerHits = offerDiscounts(cart.map((l) => ({ itemId: l.item.id, qty: l.qty, price: l.price, box: l.item.price, category: l.item.category })), offers, today());
  const offerDisc = offerHits.reduce((a, d) => a + d.amount, 0);
  const custDisc = cust?.discountPct ? Math.round(((sub - offerDisc) * cust.discountPct) / 100 * 100) / 100 : 0;
  const beforePoints = r2(Math.max(0, sub - offerDisc - custDisc - discount));
  const canRedeem = !!(lo.enabled && cust && (cust.points || 0) >= lo.minRedeem && lo.pointValue > 0);
  const pointsDisc = usePoints && canRedeem ? Math.min(beforePoints, r2((cust!.points || 0) * lo.pointValue)) : 0;
  const pointsUsed = pointsDisc ? Math.min(cust!.points || 0, Math.ceil(pointsDisc / lo.pointValue - 1e-6)) : 0;
  const meds = r2(Math.max(0, beforePoints - pointsDisc));
  const total = r2(meds + (fee > 0 ? fee : 0));
  const insurerShare = insurer ? (meds >= 1000 && !decimals ? Math.round((meds * insurer.coverPct) / 100) : r2((meds * insurer.coverPct) / 100)) : 0; // insurance covers the medicines, not the delivery
  return { sub, offerHits, offerDisc, custDisc, canRedeem, pointsDisc, pointsUsed, total, insurerShare, due: r2(total - insurerShare) };
}
