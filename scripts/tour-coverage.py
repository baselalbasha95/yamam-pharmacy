# Every data-tour="…" in the app must be explained somewhere a user can find it: a page tour (pageTours.ts),
# the first-run tour (help.ts TOUR), or the customer page tour (Store.tsx STORE_TOUR). Prints what is missing.
#   python3 scripts/tour-coverage.py      (exit code 1 if something is missing)
import re, pathlib, sys
src = pathlib.Path(__file__).resolve().parent.parent / 'src'
# explained elsewhere: inside windows (each has a "?" help button) or before sign-in
MODAL = {'pos-ask-rx': 'question while an invoice is open (help: rx.dispense)', 'receive-method': 'receive window (help: suppliers.receive)', 'receive-printed': 'receive window (help: suppliers.receive)', 'shelf-choose': 'shelf photo window (help: items.shelfbox)',
         'ai-pick-customer': 'assistant card (help: assistant)', 'ai-pick-item': 'assistant card (help: assistant)', 'convert-go': 'conversion window (help: settings.lang)', 'rx-delete': 'prescription window (help: rx.dispense)',
         'rx-photo-pending': 'order window (help: rx.online)', 'rx-strength': 'prescription window (help: rx.dispense)', 'rx-unsent': 'order window (help: rx.answer)',
         'labels-filter': 'labels window (help: items)', 'cloud-login': 'sign-in screen (help: login)', 'pur-all': 'purchase window (help: suppliers.exchange)', 'pur-exchange': 'purchase window', 'pur-return': 'purchase window',
         'item-recall': 'item window (help: items.recall)', 'supplier-abroad': 'supplier window (help: suppliers.find)', 'shop3d-newlook': 'floating notice shown only when someone saved a new look (page tour: shop3d-save)', 'shop3d-saved': 'line under the save button (page tour: shop3d-save)', 'ask-bar': 'bar shown only while a question waits (help: shop)', 'shop3d-ask': 'bar shown only while a question waits (help: shop)', 'more-groups': 'phone More window (help: menu)', 'doc-link': 'file chips in windows and lists (help: docs)', 'update-bar': 'shows only when an update is waiting (help: update)', 'rx-addcust': 'online order window (help: rx.addcust)', 'display': 'the customer display screen itself (page tour: pos-display)', 'item-barcode': 'item windows (help: items, pos.info)', 'pos-info': 'item details window (page tour: pos-item-info)', 'item-controlled': 'item window (help: items.controlled)', 'pos-controlled': 'controlled-drug window at checkout (help: items.controlled)', 'rx-controlled': 'controlled tab body (page tour: rx-tab-controlled)', 'rx-injections': 'injections tab body (page tour: rx-tab-injections)', 'rx-delivery': 'online order window (help: rx.delivery)', 'cust-card': 'customer card window (page tour: cust-card-btn)', 'shelf-photo': 'shelf photo window (page tour: shop3d-shelfcam)', 'count-tally': 'count camera tally (page tour: count-boxscan)', 'subs-list': 'substitutes window (help: pos.subs)', 'meds-sheet': 'medicine sheet window (help: customers.meds)', 'meds-wa': 'medicine sheet window (help: customers.meds)', 'price-change': 'group prices window (help: items.pricechange)', 'price-apply': 'group prices window (help: items.pricechange)', 'price-undo': 'group prices window (help: items.pricechange)', 'shelf-box': 'shelf photo window (help: items.shelfbox)', 'shelf-spot': 'item windows (help: items.shelfbox)', 'item-notdrug': 'item window (help: items.generic)', 'pos-btprint': 'invoice window, Android app only (page tour: settings-btprinter)'}
ids = {}
for f in src.rglob('*.tsx'):
    for m in re.finditer(r'data-tour="([\w-]+)"', f.read_text()):
        ids.setdefault(m.group(1), f.name)
tours = (src / 'pageTours.ts').read_text() + (src / 'help.ts').read_text() + (src / 'pages' / 'Store.tsx').read_text().split('const STORE_TOUR')[1].split('];')[0]
missing = sorted(k for k in ids if k not in MODAL and not k.startswith('navg-') and f'data-tour="{k}"' not in tours and f"data-tour=\\\"{k}\\\"" not in tours)
for k in missing: print(f'missing tour step: {k}  ({ids[k]})')
print(f'{len(ids) - len(missing)}/{len(ids)} explained')
sys.exit(1 if missing else 0)
