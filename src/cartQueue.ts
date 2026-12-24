// Lets other parts of the app (the AI assistant) put items on the till's invoice.
// The till takes them when it opens, or straight away if it is already open.
export type CartAdd = { itemId: string; qty: number; /** strips, not boxes (medicines that are also sold by the strip) */ strip?: boolean };
let queue: CartAdd[] = [];
export function queueCart(lines: CartAdd[]) { queue.push(...lines); window.dispatchEvent(new Event('cart-queue')); }
export function takeCart() { const q = queue; queue = []; return q; }
