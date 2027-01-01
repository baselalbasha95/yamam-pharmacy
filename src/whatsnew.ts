// "What's new" tour: after an update, the app opens a short tour of ONLY the changes since this device last looked.
// RULE (CLAUDE.md): every change the testers can see adds an entry at the TOP of WHATS_NEW (newest first, id = date + letter),
// with steps that point at the changed element (data-tour / CSS selector) or a centred card when there is nothing to point at.
// Steps can use an existing HELP topic, or their own title/body.
export type T = [string, string];
/** text: pick the element (matching sel) whose text or aria-label contains this. click: first open the tab whose label contains this. */
export interface NewsStep { sel?: string; text?: string; click?: string; route?: string; topic?: string; t?: T; b?: T }
export interface News { id: string; steps: NewsStep[] }

/** How test notes work. Shown in the 2026-12-11d news AND right after the first-run tour, so every tester sees it once. */
export const NOTES_TOUR: NewsStep[] = [
    { sel: '.fab:not(.ai-fab)', route: 'home', topic: 'feedback' },
    { route: 'feedback', t: ['شو بيصير بملاحظتك', 'What happens to your note'], b: ['هون بتشوفي حالة كل ملاحظة: "وصلت للمطوّر"، بعدين "عم ينشغل عليها"، بعدين "انعمل ✓" مع رد قصير. إذا كانت بدها مراجعة بتشوفي "عند باسل للمراجعة".', 'Here you see each note\'s status: delivered, being worked on, then done with a short reply. If it needs review you see "with Basel".'] },
    { t: ['إشعار لما تخلص', 'A notification when done'], b: ['أول مرة بتحفظي ملاحظة، التطبيق بيطلب إذن الإشعارات، اكبسي "سماح". لما تنعمل ملاحظتك بيجيكي إشعار، وبيطلعلك شريط "انعمل، حدّثي الصفحة"، وبعد التحديث بتطلع هالجولة بالتغيير الجديد.', 'The first time you save a note, allow notifications. When your note is applied you get a notification and a "done, refresh" bar, and after refreshing this tour shows what changed.'] },
    { route: 'feedback', t: ['كبّري الصورة', 'Enlarge the picture'], b: ['أي صورة بالملاحظة (صورة الشاشة أو اللي رفعتيها) اكبسي عليها بتكبر عالشاشة كلها لتتأكدي منها. اكبسي مرة تانية لتسكّريها.', 'Tap any note picture (screenshot or uploaded) to see it full screen; tap again to close.'] },
];

export const WHATS_NEW: News[] = [
  { id: '2027-01-01e', steps: [
    { route: 'home', sel: '[data-tour="talk-ask"]', t: ['التطبيق بيحكي معك صح', 'The app speaks to you properly'], b: ['«اكتب» أو «اكتبي»: كل واحد بيختار مرة وحدة، وكل كلام التطبيق والشرح والمساعد بيتغيّر حسب مين فايت. بتتغيّر بعدين من دائرة الاسم فوق.', 'Masculine or feminine Arabic: each person chooses once, and every text, explanation and the assistant follow whoever is signed in. Change it later from the circle on top.'] },
    { route: 'pos', sel: '[data-tour="grp-page"]', click: '[data-tab="groups"]', t: ['أدويتك تصنّفت لحالها', 'Your medicines are sorted'], b: ['كل دوا صار بمجموعة حسب شو بيفيد: مسكنات، معدة، أطفال، عظام، قلب وسكري… مجموعاتك اللي عملتيها ضلّت متل ما هي. ما عجبك؟ «رجّعي متل قبل».', 'Each medicine is now in a group by what it is for: painkillers, stomach, children, bones, heart… The groups you made stay as they were. Do not like it? "Put it back".'] },
    { route: 'pos', sel: '[data-tour="grp-sort"]', click: '[data-tour="grp-edit"]', t: ['والباقي بمساعدة الذكاء الاصطناعي', 'The rest with the AI\'s help'], b: ['دوا جديد بلا مجموعة بيطلع هون: اختاري مجموعتو، أو «اسألي الذكاء الاصطناعي» بيقترح وانتي بتوافقي.', 'A new medicine with no group shows here: choose its group, or "Ask the AI" suggests and you approve.'] },
    { route: 'pos', sel: '[data-tour="pos-usd"]', click: '[data-tab="sell"]', t: ['سعر الدولار بمكانو', 'The dollar rate, right here'], b: ['الكبسة عليه بتفتح نافذتو فوق صفحة البيع، بلا ما تاخدك لصفحة تانية.', 'Tapping it opens its window over the sell page, without taking you to another page.'] },
    { route: 'home', t: ['وفحصنا التطبيق كلو', 'And the whole app was checked'], b: ['صلّحنا أخطاء صغيرة بكذا مكان: الفاتورة المعلّقة، الطلبات من جهازين، مجموع الديون، والنوافذ ما عاد تتسكّر بالغلط وانتي عم تكتبي.', 'Small faults were fixed in several places: held invoices, orders on two devices, the total of debts, and windows no longer close by accident while you type.'] },
  ] },
  { id: '2027-01-01d', steps: [
    { route: 'pos', sel: '[data-tour="pos-tabs"]', t: ['البيع صار أربع صفحات', 'Sell now has four pages'], b: ['الأدوية، المجموعات، الطلبات، والفواتير. والفاتورة بتضل مفتوحة جنبهن كلهن، فما بتضيع وانتي عم تتنقلي.', 'Medicines, Groups, Orders and Invoices. The invoice stays open beside all of them.'] },
    { route: 'pos', sel: '[data-tour="grp-page"]', click: '[data-tab="groups"]', t: ['المجموعات صار إلها صفحة', 'Groups have their own page'], b: ['أول مرة؟ «اقترحلي مجموعات» بيجهّزهن بكبسة. و«رتّبي» بيخلّيكي تحذفي وتضيفي وتنقلي بكبسة، وإذا غلطتي: «رجّعيها».', 'First time? "Suggest groups for me" prepares them in one tap. "Arrange" lets you delete, add and move with a tap, and "Put it back" undoes a mistake.'] },
    { route: 'pos', sel: '[data-tour="pos-orders"]', click: '[data-tab="orders"]', t: ['الطلبات جوّا البيع', 'Orders inside Sell'], b: ['الطلبات الأونلاين والوصفات الناطرة، ومين قرّب دواه يخلص. «حطّيه بالفاتورة» وخلص.', 'Online orders and waiting prescriptions, and whose medicine is due. "Put on the invoice", and done.'] },
    { route: 'items', sel: '[data-tour="items-tabs"]', click: '[data-tab="items"]', t: ['كل الصفحات بنفس الترتيب', 'Every page in the same order'], b: ['سطر تبويبات واحد فوق، زر واحد كبير، واللي ما بينلزم كتير ورا «⋯». وكبسة على دوا أو زبون بتفتحو جنب القائمة.', 'One row of tabs on top, one main button, and what is rarely needed behind "⋯". A tap on a medicine or customer opens it beside the list.'] },
    { route: 'items', sel: '[data-tour="items-group-tools"]', click: '[data-tab="groups"]', t: ['شغلة على كل المجموعة', 'One job for a whole group'], b: ['غيّري أسعار مجموعة، اعمليلها عرض، اجرديها أو اطبعي ملصقاتها، كلها سوا.', 'Change the prices of a group, make it an offer, count it or print its labels, all together.'] },
    { route: 'settings', sel: '[data-tour="zoom-pick"]', click: '[data-tab="look"]', t: ['حجم الشاشة', 'Display size'], b: ['إذا بدك كل شي أكبر أو أصغر: من هون أو من دائرة اسمك. لهالجهاز بس.', 'Want everything larger or smaller? Here, or from the circle with your initial. For this device only.'] },
  ] },
  { id: '2027-01-01c', steps: [
    { route: 'pos', sel: '[data-tab="groups"]', t: ['أدويتك المثبّتة', 'Your pinned medicines'], b: ['صار فيكي تثبّتي الأدوية اللي بتبيعيها كتير بمجموعات مع صور. كبسة على المجموعة، وكبسة على الدوا، وصار بالفاتورة. التعبئة من تبويب «المجموعات»، أو بكبسة مطوّلة على أي دوا.', 'You can now pin the medicines you sell most in groups with pictures. Tap the group, tap the medicine, and it is on the invoice. Fill them in the Groups tab, or by holding any medicine.'] },
    { route: 'pos', sel: '[data-tour="pos-cart"]', t: ['سعر النت', 'The net price'], b: ['لما يكون في أدوية بالفاتورة بيطلع فوقها زر عين: بيفرجيكي كلفتهن عليكي بلا ربح، وبيختفي لحالو بعد 20 ثانية. الزبون ما بيشوفو.', 'With medicines on the invoice an eye button appears above it: it shows what they cost you without profit, and hides by itself after 20 seconds. The customer never sees it.'] },
    { route: 'dispose', sel: '[data-tour="dispose-new"]', t: ['ورقة إتلاف', 'Disposal paper'], b: ['صفحة جديدة بـ«المزيد»: المنتهي جاهز لحالو، وبتضيفي المكسور أو التالف، وبتنطبع ورقة برقم.', 'A new page under More: expired medicines are ready on it, you add the broken or damaged ones, and a numbered paper is printed.'] },
    { route: 'pos', sel: '[data-tour="pos-more"]', t: ['الترتيب بالسحب صار أوضح', 'Arranging by dragging is clearer'], b: ['لما تمسكي بطاقة لتغيّري مكانها، البطاقة بتمشي مع إصبعك والباقي بيفتحلها الطريق. وسعر الدولار صار يتحدّث لحالو طول النهار.', 'When you hold a card to move it, it follows your finger while the others make room. And the dollar rate now updates by itself through the day.'] },
  ] },
  { id: '2027-01-01a', steps: [
    { route: 'pos', sel: '[data-tour="pos-line-expiry"]', t: ['أقرب صلاحية بالفاتورة', 'Nearest expiry on the invoice'], b: ['تحت كل دوا بالفاتورة صار يبين أقرب تاريخ صلاحية صالح موجود منو (هيدا اللي بينباع أول) وقديش فيه.', 'Under each medicine on the invoice you now see its nearest valid expiry date (the batch sold first) and how much is in it.'] },
  ] },
  { id: '2026-12-30a', steps: [
    { route: 'pos', sel: '[data-tour="pos-usd"]', t: ['سعر الدولار بصفحة البيع', 'Dollar rate on the sell page'], b: ['فوق بصفحة البيع صار في سعر الدولار اللي بالتطبيق، دايماً قدّامك. كبسة عليه بتفتح «الأسعار والدولار» لتغيّريه.', 'The app\'s dollar rate now sits at the top of the sell page. Tap it to open "Prices & dollar" and change it.'] },
  ] },
  { id: '2026-12-25d', steps: [
    { route: 'ai', sel: '.chat-input', t: ['المساعد صار يشتغل عنك', 'The assistant now does the work'], b: ['اطلبي منو أي شي بتعمليه بالكبسة: «اعملي فاتورة علبتين بنادول نقدي»، «افتحي الصندوق بـ 10 آلاف»، «سجّلي مصروف كهربا 5000»، «غيّري سعر الأوغمنتين»، «خلّي الدوام لـ 10 ونص». وبالمكالمة الصوتية كمان.', 'Ask for anything you do with a tap: "make an invoice, two Panadol, cash", "open the drawer with 10,000", "record 5,000 for electricity", "change the price of…", "we close at 22:30". Also in a voice call.'] },
    { route: 'ai', t: ['إنتي بتأكدي', 'You confirm'], b: ['بتطلع بطاقة فيها كل التفاصيل والتنبيهات. ما بينحفظ شي قبل ما تكبسي «تأكيد» أو تقولي «أكد». وزر الملاحظات بهالصفحة صار بقائمة دائرة اسمك.', 'A card shows all details and warnings. Nothing is saved until you tap Confirm or say "yes". On this page the notes button is now in the menu of your name circle.'] },
  ] },
  { id: '2026-12-25c', steps: [
    { route: 'home', sel: '[data-tour="topbar-menu"]', t: ['٣ أشكال جديدة للتطبيق', 'Three new looks for the app'], b: ['اكبسي على دائرة اسمك واختاري: «ألوان جريئة»، «المحل الحي»، أو «العمق والضو». الشكل اللي بتعرفيه اسمو «الأساسي» وبيضل متل ما هو إذا ما غيّرتي. الأزرار بنفس مكانها بكل الأشكال.', 'Tap your name circle and choose: Bold colours, Living shop, or Depth and light. The one you know is called Classic and stays as it is unless you change it. Buttons keep their places in every look.'] },
    { route: 'settings', sel: '[data-tour="settings-looks"]', t: ['لهالجهاز بس', 'This device only'], b: ['ومن الإعدادات كمان. كل جهاز بشكلو: إذا غيّرتي هون ما بيتغيّر عند غيرك، ولا بصفحة الزبائن.', 'Also in Settings. Each device has its own look: changing it here changes nothing for others, or on the customer page.'] },
  ] },
  { id: '2026-12-25b', steps: [
    { route: 'home', sel: '[data-tour="home-nums"]', t: ['بطاقة الطلبات بالفاتح', 'Orders card in light mode'], b: ['بطاقة «طلبات أونلاين بانتظارك» كانت تطلع فاضية بالوضع الفاتح لما يكون في طلب. هلق بتبين خضرا مع العدد. بتلاقيها بـ «التفاصيل والمخطط».', 'The "Online orders waiting" card looked empty in light mode when an order was waiting. It now shows green with the count, under "Details and chart".'] },
  ] },
  { id: '2026-12-25a', steps: [
    { route: 'settings', sel: '[data-tour="settings-look"]', t: ['كل جهاز بلونو', 'Each device its own colour'], b: ['لون التطبيق صار لهالجهاز بس: غيّريه متل ما بدك وما بيتغيّر عند غيرك. وكمان من قائمة دائرة اسمك.', 'The app colour is now for this device only: change it as you like, nobody else is affected. It is also in the menu of your name circle.'] },
    { route: 'settings', sel: '[data-tour="settings-store-colour"]', t: ['لون صفحة الزبائن لحالو', 'The customer page has its own colour'], b: ['اختاري هون اللون اللي بيشوفو الزبون، واكبسي «حفظ». لون التطبيق ما عاد يأثّر عليه.', 'Pick the colour customers see here and press Save. The app colour no longer affects it.'] },
  ] },
  { id: '2026-12-24g', steps: [
    { route: 'home', sel: '[data-tour="home-todo"]', t: ['الرئيسية: شو لازم ينعمل هلق', 'Home: what needs doing now'], b: ['أول ما تفتحي التطبيق بتشوفي شو ناطرك، وجنب كل شغلة زرها. اللي بتخلص بتنشطب لحالها، والمستعجل بيطلع أول.', 'The app opens on what is waiting for you, each job with its button. Finished ones are crossed out by themselves; urgent ones come first.'] },
    { route: 'home', sel: '[data-tour="home-nums"]', t: ['الأرقام والمخطط', 'Numbers and chart'], b: ['أرقام اليوم هون. والمخطط والديون والاقتراحات وكل البطاقات القديمة موجودين: اكبسي «التفاصيل والمخطط».', 'Today\'s numbers are here. The chart, debts, suggestions and all the earlier cards are still there: tap "Details and chart".'] },
    { route: 'home', sel: '[data-tour="home-find"]', topic: 'home.find' },
    { route: 'home', sel: '[data-tour="nav-more"]', topic: 'menu' },
    { route: 'pos', sel: 'button.prod', t: ['البيع أهدى', 'Calmer selling'], b: ['كبسة عالبطاقة بتبيع، وكبسة مطوّلة بتفتح التفاصيل ومكان الدوا بالمحل 3D. الرقم الملوّن هو قديش متوفر.', 'Tap a card to sell; hold it for the details and its place in the 3D shop. The coloured number is the stock.'] },
    { route: 'pos', sel: '[data-tour="pos-more"]', t: ['وين راحت الفواتير والمرتجعات؟', 'Where are invoices and returns?'], b: ['ورا هالزر: الفواتير والمرتجعات، ترتيب الأدوية، وشاشة الزبون.', 'Behind this button: invoices and returns, the order of medicines, and the customer display.'] },
    { route: 'pos', sel: '[data-tour="pos-held"]', topic: 'pos.hold' },
    { route: 'pos', sel: '[data-tour="pos-customer"]', topic: 'pos.again' },
    { route: 'pos', sel: '[data-tour="pos-cart"]', topic: 'pos.payment' },
    { route: 'pos', sel: '[data-tour="topbar-menu"]', t: ['الملاحظات بصفحة البيع', 'Notes on the sell page'], b: ['زر الملاحظات العايم ما عاد يغطي شي بصفحة البيع: صار بقائمة دائرة اسمك «اكتبي ملاحظة عن هالصفحة». بباقي الصفحات ضل مكانو.', 'The floating notes button no longer covers anything on the sell page: it is in your circle\'s menu. On other pages it stays where it was.'] },
  ] },
  { id: '2026-12-24f', steps: [
    { route: 'settings', sel: '[data-tour="settings-backup"]', t: ['حفظ الملفات من تطبيق الأندرويد', 'Saving files from the Android app'], b: ['كان زر «نزّل نسخة احتياطية» ما يعمل شي بتطبيق الأندرويد. هلق التلفون بيسألك وين تحفظي الملف. إذا التطبيق عندك قديم بيطلعلك تنزيل النسخة الجديدة: ثبّتيها فوق القديمة، والبيانات بتضل.', 'The backup button did nothing in the Android app. Now the phone asks where to keep the file. If your installed app is old, it offers the new version: install it over the old one; your data stays.'] },
  ] },
  { id: '2026-12-24e', steps: [
    { route: 'ai', sel: '.chat-page .chat-input', t: ['المساعد صار أوضح', 'A clearer assistant'], b: ['صفحة المساعد بتعبّي الشاشة لتحت، والعنوان ما بيطلع لفوق وانتي عم تسألي. والجواب صار مرتّب: عناوين ونقاط، والقوائم الطويلة (متل الأدوية اللي رح تنتهي) بجدول.', 'The assistant page fills the screen down to the bottom bar and the title stays in place while you ask. Answers are tidy: headings, bullets, and long lists (like medicines about to expire) in a table.'] },
    { route: 'items', sel: '[data-tour="items-list"]', t: ['السعر بالدولار جنب كل دوا', 'Dollar price beside every medicine'], b: ['إذا حاطة سعر الدولار (الأدوية › الأسعار والدولار)، بيبين تحت سعر كل دوا قديش بيساوي بالدولار. «≈» يعني تقريباً على سعر الدولار اللي بالتطبيق، وبلاها يعني الدوا مربوط بالدولار. عرض بس، ما بيغيّر أي سعر.', 'Once a dollar rate is set (Medicines › Prices and the dollar), each medicine shows its price in dollars under the lira price. "≈" means about that much at the app\'s rate; without it the medicine follows the dollar. Display only; no price changes.'] },
  ] },
  { id: '2026-12-24d', steps: [
    { route: 'items', sel: '[data-tour="items-tools"]', topic: 'items.parts' },
    { route: 'suppliers', sel: '[data-tour="suppliers-receive"]', topic: 'suppliers.cheap' },
    { route: 'customers', sel: '[data-tour="nav-customers"]', topic: 'customers.limit' },
    { route: 'customers', sel: '[data-tour="nav-customers"]', topic: 'customers.care' },
    { route: 'items', sel: '[data-tour="items-dollar"]', topic: 'items.dollar' },
    { route: 'reports', sel: '[data-tour="rep-loss"]', topic: 'reports.loss' },
    { route: 'items', sel: '[data-tour="items-tabs"]', topic: 'items.daily' },
    { route: 'settings', sel: '[data-tour="settings-duty"]', topic: 'settings.duty' },
  ] },
  { id: '2026-12-24c', steps: [
    { route: 'pos', sel: '[data-tour="pos-search"]', t: ['المنتهي ما بينباع بالغلط', 'Expired boxes are not sold by mistake'], b: ['«متوفر» صار الصالح بس، والمنتهي بيبين بالأحمر، والتطبيق بيسألك قبل ما يبيع منو. واسم الدوا بيبين مع عبوتو أو تركيزو بالفاتورة والإيصال.', '"Available" counts only valid boxes; expired ones show in red and the app asks before selling them. The invoice and receipt show the pack or strength with the name.'] },
    { route: 'pos', sel: '[data-tour="pos-cart"]', t: ['الفاتورة أدق', 'A more careful invoice'], b: ['كبستين سريعات بيسجّلوا فاتورة وحدة. الدوا اللي رفضتيه بالطلب ما بينحط. المخدّر دايماً بدو طبيب ومريض وصورة وصفة. وإذا صرفتي وصفة وفي فاتورة مفتوحة، بيسألك شو تعملي.', 'Two quick taps save one invoice. Refused medicines stay off it. A controlled drug always needs a doctor, a patient and a photo. Dispensing while an invoice is open asks what to do.'] },
    { route: 'suppliers', sel: '[data-tour="suppliers-receive"]', t: ['استلام البضاعة', 'Receiving goods'], b: ['خانة جديدة «كيف دفعتي»: النقدي بينزل من الصندوق. وبصورة الفاتورة بيضل الاسم المكتوب ظاهر، وإذا التركيز مش واضح بتختاريه انتي.', 'A new "Paid with" box: cash comes off the drawer. With an invoice photo the printed name stays visible, and you choose when the strength is unclear.'] },
    { route: 'rx', sel: '[data-tour="rx-new"]', t: ['الوصفات والطلبات', 'Prescriptions and orders'], b: ['إذا الاسم أو التركيز مش أكيد بيطلعلك «اختاري أي دوا» بدل ما يخمّن: «بنادول اكسترا» ما بينحسب بنادول عادي. و«انبعت للزبون» بتطلع بس لما يوصل الرد فعلاً.', 'When the name or strength is not certain it asks you to choose instead of guessing: "Panadol Extra" is not taken as plain Panadol. "Sent to the customer" appears only when the answer really got there.'] },
    { route: 'reports', sel: '[data-tour="rep-time"]', t: ['التقارير', 'Reports'], b: ['المخطط وشريط الأيام صاروا بنفس الاتجاه، والأدوية بتبين مع عبوتها.', 'The chart and the day strip now run the same way, and medicines show their pack.'] },
    { route: 'settings', sel: '[data-tour="settings-convert"]', t: ['تحويل كل المبالغ', 'Convert all amounts'], b: ['إذا انحذفت أصفار من الليرة: كل المبالغ بتتحوّل مرة وحدة لكل الأجهزة (الأسعار والديون والفواتير)، بعد ما تشوفي شو رح يتغيّر، ومع نسخة قبلها.', 'If zeros are removed from the lira: every amount is converted once for all devices (prices, debts, invoices), after a preview and with a copy saved first.'] },
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['المحل 3D', 'The 3D shop'], b: ['المجسّم بيبين قدّامك أول ما تفتحي الصفحة، وخيارات الشكل صارت ورا هالزر.', 'The model shows as soon as the page opens, and the look options are behind this button.'] },
  ] },
  { id: '2026-12-24b', steps: [
    { route: 'settings', sel: '[data-tour="settings-backup"]', t: ['الاستعادة صارت آمنة', 'Restoring is safe now'], b: ['«استعادة من نسخة» بترجّع كل شي متل ما كان بالنسخة، على كل الأجهزة، وبتحفظلك قبلها نسخة من البيانات الحالية كملف.', '"Restore backup" puts everything back as it was in the backup, on every device, and first saves a copy of your current data as a file.'] },
    { route: 'pos', sel: '[data-tour="pos-cart"]', t: ['اكتبي المبلغ متل ما بدك', 'Type amounts your way'], b: ['المدفوع والأسعار والكميات صاروا يفهموا ٥٠٠ و 5,000 صح. وإذا عدّلتي بطاقة زبون عالكمبيوتر والتلفون بلا نت، التعديلين بيضلوا.', 'Paid amounts, prices and quantities now read ٥٠٠ and 5,000 correctly. And if a customer is edited on the PC while the phone is offline, both edits are kept.'] },
  ] },
  { id: '2026-12-24a', steps: [
    { route: 'pos', sel: '[data-tour="pos-cart"]', t: ['فحص فوري وانتي عم تبيعي', 'An instant check while you sell'], b: ['التطبيق صار ينبّهك لحالو وبلا نت إذا بالفاتورة دواين بنفس المادة الفعالة، أو إذا الزبون عندو تحسس مسجّل. وإذا الدوا خالص وعندك متلو، بيطلع «في بديل عندك» على بطاقتو وبتضيفيه بكبسة.', 'The app now warns by itself, offline, when two medicines on the invoice share an ingredient or the customer has a recorded allergy. When a medicine is out and you have an equivalent, its card shows "Substitute in stock".'] },
    { route: 'items', sel: '[data-tour="items-filter"]', t: ['كمّلي المواد الفعالة', 'Fill in the ingredients'], b: ['مشان الفحص والبدائل يشتغلوا على كل الأدوية: هالفلتر بيفرجيكي مين ناقصو مادة فعالة، والتطبيق بيقترح وانتي بتراجعي.', 'So the check and substitutes cover every medicine: this filter shows which lack an ingredient; the app suggests and you review.'] },
    { route: 'items', sel: '[data-tour="items-pricechange"]', topic: 'items.pricechange' },
    { route: 'items', sel: '[data-tour="items-tabs"]', topic: 'items.fridge' },
    { route: 'customers', topic: 'customers.meds' },
    { route: 'shop', sel: '[data-tour="shop3d-shelfcam"]', topic: 'items.shelfbox' },
  ] },
  { id: '2026-12-20d', steps: [
    { route: 'home', sel: '[data-tour="home-arrange"]', click: 'التفاصيل والمخطط', t: ['رتّبي الرئيسية على كيفك', 'Arrange Home your way'], b: ['«رتّبي البطاقات» وبعدها اسحبي أي بطاقة لمكانها. وطلبات الزبائن صارت توصل خلال ثواني بلا ما تسكّري الصفحة.', 'Arrange cards, then drag any card. Customer orders now arrive within seconds without reopening.'] },
    { route: 'pos', sel: '[data-tour="pos-sort"]', click: 'خيارات البيع', t: ['ترتيب الأدوية بالبيع', 'Order of medicines'], b: ['اختاري الترتيب، أو «رتّبي بالسحب» وامسكي بطاقة الدوا وحطّيها بمكانها. بيطلع على كل الأجهزة.', 'Choose the order, or drag the cards. Shared with every device.'] },
    { route: 'rx', t: ['ضيفي زبون الطلب بكبسة', 'Add the customer in one tap'], b: ['بالطلب الأونلاين زر «+ ضيفيه عالزبائن»: اسمو ورقمو بينحفظوا لحالهن. وبصفحة الزبائن «طلباتي» صارت فوق الأدوية وبتنفتح وبتتسكّر.', 'Online orders have "+ Add to customers". On the customer page "My orders" is above the medicines and folds.'] },
  ] },
  { id: '2026-12-20c', steps: [
    { route: 'items', t: ['النوافذ صارت أوضح', 'Clearer windows'], b: ['نافذة تفاصيل الدوا وكل النوافذ التانية صارت خلفيتها شبه سادة والصفحة وراها أغمق، فالكتابة بتنقرا منيح.', 'The medicine details window and all other windows now have a near-solid background and a darker page behind, so text is easy to read.'] },
  ] },
  { id: '2026-12-20b', steps: [
    { route: 'items', t: ['التطبيق صار يحكي ويسمع', 'The app now speaks and listens'], b: ['بتطبيق الأندرويد الجديد: أول ما ينفتح بيطلب إذن الكاميرا والمايك والإشعارات، والمكالمة الصوتية مع المساعد بتحكي بصوت التلفون نفسو. وكل أدوية القائمة التجريبية صار إلها أيقونات.', 'In the new Android app: it asks for camera, mic and notifications on first open, and the assistant speaks with the phone\'s own voice. All sample medicines now have icons.'] },
  ] },
  { id: '2026-12-20a', steps: [
    { route: 'items', t: ['أيقونات جديدة للأدوية', 'New medicine icons'], b: ['أدوية القائمة التجريبية صار إلها أيقونات مرسومة: شكل العلبة حسب نوع الدوا، ولونها وعلامتها حسب شو بيعالج. ما عادت بتحتاج الذكاء الاصطناعي. وزر «الفاتورة» العايم بالتلفون صار يوصل للفاتورة كل مرة.', 'The sample medicines now have drawn icons (package by form, colour and mark by use), no AI needed. The floating Invoice button on the phone now always reaches the invoice.'] },
  ] },
  { id: '2026-12-19e', steps: [
    { route: 'rx', sel: '[data-tour="rx-tab-delivery"]', t: ['أجرة التوصيل عالفاتورة', 'Delivery fee on the invoice'], b: ['لما تصرفي طلب توصيل للبيع، أجرتو بتنحط عالفاتورة لحالها وبتنزاد عالمجموع وعالإيصال. فيكي تغيّريها أو تشيليها قبل «إتمام البيع».', 'Dispensing a delivery order adds its fee to the invoice, total and receipt. You can change or remove it.'] },
  ] },
  { id: '2026-12-19d', steps: [
    { route: 'home', t: ['١٤ شغلة جديدة 🎉', '14 new things 🎉'], b: ['الشعار صار اليمامة وبقلبها إشارة الصيدلية. ورح نفرجيكي الجديد بالبيع والوصفات والتقارير والإعدادات.', 'The logo is now the dove with the pharmacy cross. Here is what is new.'] },
    { route: 'pos', sel: 'button.prod', t: ['تفاصيل الدوا والباركود', 'Medicine details & barcode'], b: ['الـ «i» على بطاقة الدوا بتفتح تفاصيلو مع الباركود مرسوم. وبنافذة الدوا بالأدوية كمان.', 'The "i" opens the details with the barcode drawn.'] },
    { route: 'pos', sel: '[data-tour="pos-display"]', click: 'خيارات البيع', t: ['شاشة الزبون', 'Customer display'], b: ['تابلت تاني وجهو للزبون بيفرجيه الأصناف والمجموع وانتي عم تبيعي. وبطاقة الزبون (من نافذة الزبون) بتنمسح هون فبينختار لحالو.', 'A second tablet shows the customer the items and total. Customer cards scan here too.'] },
    { route: 'rx', sel: '[data-tour="rx-tab-delivery"]', t: ['توصيل، مخدّرات، وحقن', 'Delivery, controlled drugs, injections'], b: ['تبويبات جديدة: طلبات التوصيل، سجل الأدوية المخدّرة (علّمي الدوا «مخدّر» من نافذتو، وما بينباع إلا بوصفة مسجّلة)، وسجل الحقن.', 'New tabs: delivery orders, the controlled drugs log, and the injections log.'] },
    { route: 'reports', sel: '[data-tour="rep-suppliers"]', t: ['الربح حسب المورد', 'Profit by supplier'], b: ['مين المستودع اللي بتربحي من بضاعتو أكتر. وبالإعدادات جنب كل موظف فواتيرو ومبيعو.', 'Which supplier earns you most. Staff sales are in Settings.'] },
    { route: 'settings', sel: '[data-tour="settings-delivery"]', t: ['التوصيل وعروض الأسبوع', 'Delivery and weekly offers'], b: ['شغّلي التوصيل وحطي الأجرة. وعروضك بتطلع لحالها بصفحة الزبائن، وتذكير الدوا المزمن فيه رابط «جهّزيلي ياه».', 'Turn on delivery and set the fee. Your offers appear on the customer page by themselves.'] },
    { route: 'settings', sel: '[data-tour="settings-apk"]', t: ['تطبيقين أندرويد', 'Two Android apps'], b: ['تطبيق الصيدلية وتطبيق الزبائن. بتطبيق الصيدلية: مسح باركود أسرع، عدّ بالكاميرا بالجرد، وطباعة فواتير بالبلوتوث.', 'The pharmacy app and the customers app. In the app: faster scanning, camera counting, Bluetooth printing.'] },
    { route: 'shop', sel: '[data-tour="shop3d-shelfcam"]', t: ['صوّري رف', 'Photograph a shelf'], b: ['صوّري الرف والذكاء الاصطناعي بيقرا العلب، بتأكّدي، وكل دوا بينحطّ بمكانو بالمحل 3D.', 'Photograph a shelf; AI reads the boxes and each medicine gets its place.'] },
  ] },
  { id: '2026-12-19c', steps: [
    { route: 'items', sel: '[data-tour="items-list"]', t: ['باركود للأدوية اللي بلا باركود', 'Barcodes for medicines without one'], b: ['بالأدوية والمخزون، جنب كل دوا مكتوب عليه «بلا باركود» صار في زر «اطبع باركود». وبفلتر «بلا باركود» في زر «اطبع باركود لكلهن». وبنافذة «ملصقات» صار في فلتر «بلا باركود بس».', 'In Medicines & stock, each medicine marked "No barcode" has a "Print barcode" button. The "No barcode" filter has "Print barcodes for all of them". And the "Labels" window has a "No barcode only" filter.'] },
  ] },
    { id: '2026-12-19b', steps: [
        { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['خزانة صغيرة جنب الباب، وغرفة الإبر', 'A small cabinet by the door, and the injection room'], b: ['بخيارات شكل المحل 3D صار في شريط صور جديد «خزانة صغيرة جنب باب الغرفة الخلفية»: 6 أشكال بخشبي وأبيض، والرفوف اللي عالحيط بتضل متل ما هي. وبالقوائم تحت قائمة «غرفة الإبر»: بلا غرفة، أو واحد من 3 أماكن (الزاوية اليمين ورا، الزاوية اليسار ورا الطاولة، أو جوّا الغرفة الخلفية قبل الحمّام).', 'The 3D shop look has a new picture strip, "Small cabinet by the back-room door": 6 designs in oak and white, the wall shelves stay as they are. And a new list, "Injection room": none, or one of 3 places (right back corner, left back corner behind the counter, or inside the back room before the WC).'] },
    ] },
  { id: '2026-12-19a', steps: [
    { route: 'shop', t: ['أدويتك عالرفوف بالـ 3D', 'Your medicines on the 3D shelves'], b: ['العلب بالمحل 3D صارت أدوية الصيدلية نفسها، كل دوا بمكان واحد. اكبسي على علبة بيطلع اسمها وسعرها ومخزونها ومكانها.', 'The boxes in the 3D shop are now your own items, each in one place. Tap a box for its name, price, stock and place.'] },
    { route: 'items', sel: '[data-tour="item-3d"]', t: ['وين مكانو؟', 'Where is it?'], b: ['زر «3D» جنب كل دوا (هون وبصفحة البيع) بيفتح المحل وبيقرّب على مكانو. والمكان بيتغيّر من نافذة الدوا › «مكانه بالرفوف».', 'The "3D" button beside each medicine (here and on the Sell page) opens the shop zoomed to its place. Change the place in the item window under "Shelf".'] },
  ] },
  { id: '2026-12-18a', steps: [
    { route: 'reports', sel: '[data-tour="rep-expiry"]', t: ['تقرير الصلاحية: كل دوا بسطر', 'Expiry report: one line per medicine'], b: ['عالتلفون متل صفحة الأدوية: الاسم، وعالطرف القيمة، وتحتها الكمية وتاريخ الانتهاء.', 'On phones, like the items page: the name, with the value, quantity and expiry date at the side.'] },
  ] },
  { id: '2026-12-17g', steps: [
    { route: 'pos', sel: '[data-tour="pos-search"]', t: ['بطاقات البيع أصغر', 'Smaller sale cards'], b: ['اسم الدوا صار جنب الأيقونة، والخط والبطاقة أصغر، فبيبين عدد أكبر من الأدوية بنفس الشاشة. ونفس الشي بقائمة الأدوية بصفحة الزبائن عالتلفون.', 'The medicine name now sits beside the icon, with smaller text and cards, so more medicines fit on the screen. Same for the medicine list on the customer page on phones.'] },
    { route: 'items', sel: '[data-tour="items-list"]', t: ['كل دوا بسطر', 'One line per medicine'], b: ['عالتلفون قائمة الأصناف صارت سطر لكل دوا: الاسم والباركود، وعالطرف السعر والمخزون وأقرب انتهاء. المادة الفعالة بتلاقيها لما تكبسي عالصنف.', 'On phones the items list is one line per medicine: name and barcode, with price, stock and next expiry at the side. Tap an item to see its active ingredient.'] },
  ] },
  { id: '2026-12-17f', steps: [
    { route: 'reports', sel: '[data-tour="rep-time"]', t: ['شريط الأيام بالتقارير', 'Days timeline in Reports'], b: ['متل الرئيسية: «لورا» و«لقدّام» بينقلوا الفترة كلها، وكبسة عالشريط بتختار يوم، والأرقام بتعدّ.', 'Like Home: Back and Forward move the whole period, a tap on the bar picks a day, and the numbers roll.'] },
  ] },
  { id: '2026-12-17e', steps: [
    { route: 'home', sel: '[data-tour="topbar-menu"]', t: ['الشريط العلوي صار أخف', 'A lighter top bar'], b: ['ضل فوق زر «بيع» والدائرة باسمك. اكبسي عالدائرة: جولة الصفحة، ملاحظة، فاتح / غامق، المزامنة، والقفل.', 'Only Sell and your circle stay on top. Tap the circle for: page tour, note, light / dark, sync and lock.'] },
    { route: 'home', sel: '[data-tour="nav-mini"]', t: ['صغّري القائمة', 'Collapse the menu'], b: ['على الشاشات الكبيرة: القائمة الجانبية بتصير أيقونات بس، وبترجع بكبسة.', 'On large screens the side menu can shrink to icons and come back with one tap.'] },
    { route: 'settings', t: ['حفظ عايم بالإعدادات', 'Floating Save in Settings'], b: ['أول ما تغيّري شي بيطلع زر «حفظ» تحت وين ما كنتي بالصفحة.', 'As soon as you change something, a Save button appears at the bottom wherever you are on the page.'] },
    { route: 'reports', sel: '[data-tour="rep-period"]', t: ['فترة التقارير بقائمة وحدة', 'One list for the report period'], b: ['بدل خانتين تاريخ: اختاري الفترة من قائمة، و«فترة محدّدة» إذا بدك تاريخين.', 'Instead of two date boxes: pick the period from a list, or "Custom range" for two dates.'] },
    { route: 'pos', t: ['إلغاء الفاتورة كلها', 'Cancel the whole invoice'], b: ['زر «إلغاء الفاتورة» فوق الفاتورة و«إلغاء» جنب «إتمام البيع» بيشيلوا كل الأصناف مرة وحدة. وزر «الفاتورة» العايم صار ينزل بحركة لتعرفي إنك بنفس الصفحة.', 'The "Cancel invoice" button above the invoice and "Cancel" beside "Complete sale" remove every item at once. The floating Invoice button now scrolls down smoothly.'] },
    { route: 'guide', t: ['المساعدة وسجل النشاط', 'Help and the activity log'], b: ['صفحة المساعدة بتفتح على «ملاحظاتي» أول شي. وسجل النشاط صار يكتب شو اللي ترجّع بالمرتجع وأي إعدادات تغيّرت.', 'Help now opens on "My notes" first. The activity log now says what was returned and which settings changed.'] },
  ] },
  { id: '2026-12-17d', steps: [
    { route: 'home', sel: '[data-tour="home-time"]', click: 'التفاصيل والمخطط', t: ['شريط الأيام', 'Days timeline'], b: ['جديد بالرئيسية: اسحبي على يوم قديم وكل أرقام المبيعات والمخطط بتصير لهداك اليوم. "رجوع لليوم" بيرجّعك.', 'New on Home: drag to an earlier day and the sales numbers and chart show that day. "Back to today" returns.'] },
    { route: 'home', sel: '[data-tour="home-online"]', click: 'التفاصيل والمخطط', t: ['مين أونلاين هلق', 'Who is online now'], b: ['للمالك: مين فاتح التطبيق هلق وبأي صفحة، ومين سكّر من شوي.', 'For the owner: who has the app open now and on which page, and who left recently.'] },
    { route: 'home', sel: '[data-tour="topbar-menu"]', t: ['فاتح / غامق بكبسة', 'Light / dark in one tap'], b: ['زر القمر فوق بيقلب اللون، والجديد بينفرش من مكان الزر. والأرقام صارت تعدّ، والمخطط بينرسم، ونافذة الزبون والصنف بتفتح عالجنب عالشاشات العريضة.', 'The moon button switches the look, spreading from the button. Numbers now roll, the chart draws itself, and the customer and item windows open at the side on wide screens.'] },
  ] },
  { id: '2026-12-17c', steps: [
    { t: ['خريطة صفحة الزبائن', 'Customer page map'], b: ['الخريطة بصفحة الزبائن صارت تطلع عند الموقع اللي حفظتيه بالإعدادات بالزبط (رابط خرائط Google)، مش بحث بالاسم؛ كانت تطلع صيدلية تانية باسم قريب.', 'The map on the customer page now shows the exact place saved in Settings (the Google Maps link) instead of a name search, which could land on another pharmacy.'] },
  ] },
  { id: '2026-12-17b', steps: [
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['الطاولة لعند الحيط، وبلا قزاز', 'The counter reaches the wall, no glass'], b: ['طاولة البيع صارت واصلة لعند الحيط اليسار (انسكّرت الفتحة هنيك، والطلعة من جهة الضلع)، وانشال القزاز اللي كان فوق طاولة 11.', 'The counter now runs to the left wall (the gap there is closed; the way out is round the return leg), and the glass on top of counter 11 is gone.'] },
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['خزانة الزاوية الجديدة', 'The new corner unit'], b: ['رفوف الزاوية ورا يمين (مزمنة وضغط، ومكمّلات) صارت خزانة زاوية متل الصورة: خزن بيضا تحت ورف خشب فوقها، رفوف بيضا مضوّاية، صندوق أبيض فوق بسبوتات، وعمود أبيض مضلّع عالطرف.', 'The back-right corner shelves (chronic care and supplements) are now one corner unit like the picture: white cupboards with an oak ledge, lit white shelves, a white head box with downlights and a fluted white pilaster at the end.'] },
  ] },
  { id: '2026-12-17a', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['طاولة 11: الحرف صار أعلى', 'Counter 11: a higher edge'], b: ['بطاولة رقم 11 حرف الطاولة من جهة الزباين صار أعلى، وفوقو رف بيدخل لجوّا فوق سطح الشغل، فالشاشة واللابتوب ما عادوا يبينوا للزبون.', 'On counter 11 the customer\'s edge is higher, with a ledge running inwards over the work surface, so the screen is hidden from customers.'] },
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['البراد انلفّ', 'The fridge is turned'], b: ['البراد صار وجهو القزاز لجوّا الصالة، وضهرو عالحيط اليمين.', 'The fridge\'s glass door now faces the hall, its back against the right wall.'] },
  ] },
  { id: '2026-12-16p', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-save"]', t: ['بتعرفي لما الشكل يتغيّر', 'You see when the look changes'], b: ['إذا حدا حفظ شكل جديد للكل والصفحة مفتوحة عندك، بيطلع شريط عايم «شكل المحل تحدّث، حفظتو فلان» مع زر «شوفي الشكل الجديد»، وين ما كنتي بالصفحة. وتحت زر الحفظ سطر بيقول مين آخر حدا حفظ وإيمتى. وشريط «في نسخة جديدة، حدّث هلق» صار عايم كمان.', 'If someone saves a new look for everyone while your page is open, a floating bar says so, with who saved it and a button to show it, wherever you are on the page. Under the save button a line says who saved last and when. The "new version, update now" bar floats too.'] },
  ] },
  { id: '2026-12-16o', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-save"]', t: ['احفظي الشكل للكل', 'Save the look for everyone'], b: ['بعد ما تختاري الطاولة والرفوف والألوان والآرمة، اكبسي «احفظي هالشكل للكل»: بيصير هو الشكل اللي بيشوفو كل مين بيفتح صفحة المحل (جوّا التطبيق والصفحة العامة) وكمان الصيدلية اللي بأول صفحة الزبائن. بالصفحة العامة لازم تكتبي اسمك (من الأسماء المسموحة).', 'After choosing the counter, shelves, colours and sign, tap Save this look for everyone: it becomes what everyone sees on the shop page (in the app and the public page) and on the pharmacy at the top of the customer page. On the public page you write your name (one of the allowed names).'] },
  ] },
  { id: '2026-12-16n', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['آرمات احترافية وشعار خاص', 'Professional signs and an own emblem'], b: ['اقتراحات الآرمة انعادت من أول: 6 أشكال بحروف بارزة وهالة ضو ورا الحروف (غامق، شرائح خشب، أبيض لمّيع، ملوّن ببلوك أبيض، قرص شعار طالع، فحمي بنحاسي)، مع «صيدلية» صغيرة فوق الاسم وسطر PHARMACY، وصليب مضوّي طالع عالعضاضة. و«شعار الآرمة»: يمامة (شعار خاص بالصيدلية)، الكاس والحيّة، أو إشارة +. وأول 6 أشكال «لوحة مضوّاية مطبوعة» كل وحدة بتصميم غير: موجات وأدوية، هاون وأعشاب، بلوك مايل وأيقونات، غامقة بكتابة بيضا، كبسولة وخلايا، وقوس ملوّن؛ وكلها فيها الاسم بالعربي والإنكليزي، «أدوية • أعشاب • مستحضرات تجميل» واسم الصيدلانية. جرّبيها مع إضاءة الليل.', 'The sign proposals were redone: 6 builds with raised letters and a halo behind them, a small "صيدلية" over the name, a PHARMACY line and a lit projecting cross on the pillar. "Sign emblem": a dove (the pharmacy\'s own), the bowl of Hygieia or a cross. Try them with the night lighting.'] },
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['انشال ستاند العروض', 'The offers stand is gone'], b: ['ستاند العروض بنص المحل انشال، ومقعد الانتظار انشال من قدّام الواجهة الصغيرة، والصالة صارت مفتوحة.', 'The offers stand in the middle and the waiting bench at the small front were removed; the hall is open.'] },
  ] },
  { id: '2026-12-16m', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-note"]', t: ['تذكير بالأسئلة اللي ناطرة جوابك', 'A reminder of questions waiting for you'], b: ['إذا سألناكي شي تحت ملاحظة بعتّيها، بيطلع شريط «في سؤال ناطر جوابك» أول ما تفتحي الصفحة (والتطبيق)، وبكبسة بتوصلي للرد. والصفحة صارت تتحدّث لحالها فوراً أول ما تنفتح.', 'If we asked something under a note you sent, a bar "a question is waiting for your answer" shows as soon as you open the page (and the app); one tap takes you to the reply. The page now also updates itself at once when it opens.'] },
    { route: 'shop', sel: '[data-tour="shop3d-note"]', t: ['المايك بيضل شغّال', 'The microphone stays on'], b: ['بكل مكان فيه مايك (الملاحظات، المساعد، البحث) وبملاحظة المحل 3D: المايك ما عاد يفصل ويرجع يشتغل بعد كل جملة. بيضل يسمع ويكتب لحد ما تكبسيه مرة تانية أو تبعتي الملاحظة. وبعد الإرسال الذكاء الاصطناعي بيرتّب الحكي لنقاط واضحة للمراجع، وكلامك الأصلي بيضل محفوظ معها.', 'In the 3D-shop note the microphone no longer stops and restarts after every sentence: it keeps listening until you tap it again or send. After sending, the AI tidies the words into clear points for the reviewer; your own words are kept with them.'] },
  ] },
  { id: '2026-12-16l', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['اقتراحات للآرمة', 'Street-sign proposals'], b: ['بـ «غيّري الشكل» صار في «شكل الآرمة»: 8 أشكال بالصور (شريط ملوّن، أبيض بحروف ملوّنة، غامق بحروف مضوّاية، خشب، صندوق ضو، كبسولة، مع دائرة الشعار، بقوس)، و«لون الآرمة» لحالو. جرّبيها مع إضاءة الليل لتشوفي كيف بتضوّي.', 'Under "Change the look" there is now "Sign design": 8 shapes with pictures, and a separate "Sign colour". Try them with the night lighting to see them lit.'] },
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['رفوف جديدة: أبيض من فوق وخشب من تحت', 'New shelves: white above, wood below'], b: ['شكل الرفوف رقم 10: رفوف بيضا مضوّاية من فوق، وخزن مسكّرة بلون الخشب الفاتح من تحت.', 'Shelf design 10: lit white shelves above, closed light-wood cupboards below.'] },
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['الدخول من الواجهة الكبيرة', 'The way in is the big front'], b: ['الباب رجع للواجهة الكبيرة، والواجهة الصغيرة للعرض بس. ومقعد الانتظار انتقل لتحت الواجهة الصغيرة حتى ما يضل شي جوّا الواجهة الكبيرة.', 'The door is back in the big front and the small front is display only. The waiting bench moved under the small window so nothing stands inside the big front.'] },
  ] },
  { id: '2026-12-16k', steps: [
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['الارتفاعات صارت بالقياس الحقيقي', 'The heights are the measured ones now'], b: ['من قياسات المهندسة: السقف 320 سم، وأرض السقيفة على ارتفاع مترين، والسقيفة نفسها 120 سم. باب الغرفة الخلفية ورفوف الزاوية تحتها تعدّلوا على هالارتفاع.', 'From the architect\'s measurements: the ceiling is 320 cm, the mezzanine floor is 2 m up and the mezzanine itself is 120 cm high. The back-room door and the corner shelves under it were fitted to that.'] },
  ] },
  { id: '2026-12-16j', steps: [
    { route: 'feedback', sel: '[data-tour="fb-thread"]', t: ['ردّي تحت ملاحظتك', 'Answer under your note'], b: ['تحت كل ملاحظة انبعتت صار في محادثة متل التعليقات تحت المنشور: إذا الملاحظة مش واضحة بيجيكي سؤال (الحالة «بدنا توضيح منك») وبتجاوبي بنفس المكان، وفيكي تردّي أو تزيدي شي عالملاحظة بأي وقت. نفس الشي بـ «ملاحظاتي» بصفحة المحل 3D.', 'Under each sent note there is now a conversation, like comments under a post: if a note is not clear you get a question (state "We need a clarification") and answer in the same place, and you can reply or add to the note at any time. The same in "My notes" on the 3D shop page.'] },
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['الزاوية اليمين ورا صارت رفوف', 'The right back corner is shelves now'], b: ['على رسم المهندسة: مكان الخزانة صار رفوف عالحيط الخلفي وعلى الحيط الجانبي، بأطراف مدوّرة، وباب الغرفة الخلفية صار خشب.', 'After the architect\'s model: shelves on the back wall and on the side wall where the cabinet stood, with rounded ends, and the back-room door is wood.'] },
  ] },
  { id: '2026-12-16i', steps: [
    { route: 'shop', sel: '[data-tour="shop3d"]', t: ['الصيدلانية ورا الطاولة مش عند القزاز', 'The pharmacist behind the counter, not at the glass'], b: ['بالترتيب الأساسي الطاولة ضلّت بمكانها بس انقلبت: وجهها للواجهة الكبيرة والزباين قدّامها، والصيدلانية من جوّا وكل الرفوف وراها. ضلع الـ L صار لجوّا المحل، الستاند بعّد عنها لليمين، ومقعد الانتظار صار عند الواجهة. (من ملاحظة انبعتت من صفحة المحل.)', 'In the default arrangement the counter kept its place but turned round: it faces the big window with the customers in front, the pharmacist on the inner side with all the shelves behind her. The L leg now runs into the shop, the stand moved away to the right and the waiting bench stands by the window. (From a note sent from the shop page.)'] },
  ] },
  { id: '2026-12-16h', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['الستايل الأبيض المضوّي', 'The lit white style'], b: ['زر جديد فوق أشكال الطاولة: بكبسة وحدة المحل بيصير أبيض بإضاءة دافية مخفية (طاولة 14 بالاسم وشعار مضوّي عالخشب وسطح قزاز، رفوف 9 كل رف مضوّي مع أعمدة خشب ونباتات، حيطان بيضا). وبعدها بتغيّري أي شي من القوائم. والإضاءة «أبيض دافي مضوّي» صارت خيار لحالها.', 'A new button above the counter designs: one tap turns the shop white with warm hidden lighting (counter 14 with the name, a lit symbol on oak and a glass top; shelves 9 with every shelf lit, oak pilasters and plants; white walls). Then change anything from the lists. "Warm white, hidden lights" is also a lighting option on its own.'] },
  ] },
  { id: '2026-12-16g', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-look"]', t: ['ترتيب «قدّام الباب» تعدّل', 'The "in front of the door" arrangement changed'], b: ['بخيار مكان الطاولة «قدّام الباب»: الطاولة صارت أطول، ورفوف الحيط اليسار رجعت لورا فصارت كلها ورا خط الطاولة. (من ملاحظة انبعتت من صفحة المحل.)', 'In the counter place "in front of the door": the counter is longer, and the left-wall shelves moved back so they all stand behind the counter line. (From a note sent from the shop page.)'] },
  ] },
  { id: '2026-12-16f', steps: [
    { route: 'shop', sel: '[data-tour="shop3d-note"]', t: ['ملاحظة أو تعديل عالتصميم', 'Note or change to the design'], b: ['زر جديد بصفحة المحل 3D، وبالصفحة العامة كمان (بلا حساب): اكتبي شو بدك نغيّر (أو احكيه بالمايك) وارفقي أكتر من صورة أو فيديو. صورة المنظر والشكل اللي مختارتيه بينبعتوا لحالهن، وحالة الملاحظة والرد بيطلعوا بنفس النافذة.', 'A new button on the 3D shop page, and on the public page too (no account): write what to change (or say it with the microphone) and attach several pictures or videos. The current view and the look you chose go along, and the state and reply show in the same window.'] },
    { route: 'shop', sel: '[data-tour="shop3d-note"]', t: ['الملاحظات بتنقرا أربع مرات باليوم', 'Notes are read four times a day'], b: ['صارت أربع مرات بدل مرتين: حوالي تسعة الصبح، وحدة الضهر، خمسة العصر، وعشرة بالليل (بتوقيت سوريا). هاد لكل ملاحظات التطبيق، مش بس المحل.', 'Now four times instead of two: about 9 am, 1 pm, 5 pm and 10 pm (Syria time). This is for all notes in the app, not only the shop.'] },
  ] },
  { id: '2026-12-16e', steps: [
    { sel: '[data-tour="shop3d-look"]', route: 'shop', t: ['صورة لكل اقتراح، وترتيب جديد للمحل', 'A picture for every design, and a new shop arrangement'], b: ['أشكال الطاولة والرفوف صاروا صور صغيرة بتكبسي عليها (وانضافوا طاولتين 12 و13 بفيترينات قزاز). والمحل صار بالترتيب المعتمد: الطاولة ورا الواجهة الكبيرة مع ضلع راجع، الدخول من الواجهة الصغيرة، والستاند والرفوف ومقعد الانتظار ترتّبوا معها.', 'Counter and shelf designs are now small pictures you tap (two new counters, 12 and 13, with glass showcases). The shop uses the agreed arrangement: the counter behind the big window with a return leg, the entrance in the small front, and the stand, shelves and bench placed to suit.'] },
  ] },
  { id: '2026-12-16d', steps: [
    { sel: '[data-tour="shop3d-look"]', route: 'shop', t: ['ألوان وإضاءات أكتر، ومكان الطاولة', 'More colours and lights, and the counter place'], b: ['صار فيكي تختاري مكان الطاولة (ورا، أو قريبة من الواجهة قدّام الباب)، لون الحيطان (خشب أو دهان بـ 8 ألوان)، اللون الأساسي (9 ألوان)، 8 ألوان خشب، و8 أجواء إضاءة.', 'You can now pick the counter place (back, or near the front facing the door), wall colour (wood or 8 paints), accent colour (9), 8 wood tones and 8 lighting moods.'] },
  ] },
  { id: '2026-12-16c', steps: [
    { sel: '[data-tour="shop3d-look"]', route: 'shop', t: ['جرّبي الأشكال عالمحل نفسو', 'Try the designs in the shop itself'], b: ['فوق المجسّم قوائم جديدة: شكل الطاولة (10)، شكل الرفوف (7)، لون الخشب، والإضاءة (نهار، مسا، ليل). اختاري وشوفي المحل كيف بيصير.', 'New lists above the model: counter design (10), shelf design (7), wood tone and lighting (day, evening, night). Pick and see how the shop looks.'] },
  ] },
  { id: '2026-12-16b', steps: [
    { sel: '[data-tour="shop3d"]', route: 'shop', t: ['الستاند صار جنب الكاشير', 'The stand is now beside the counter'], b: ['ستاند العروض انتقل من قدّام الواجهة الصغيرة لجنب طاولة البيع، وبيناتهن ممر 70 سم.', 'The offers stand moved from the small front to beside the counter, with a 70 cm passage between them.'] },
  ] },
  { id: '2026-12-16a', steps: [
    { sel: '[data-tour="shop3d"]', route: 'shop', t: ['المحل صار 3D حقيقي', 'The shop is real 3D now'], b: ['المجسّم صار 3D حقيقي: خشب السنديان عالحيطان، رخام عالأرض، واجهة قزاز مع اليافطة والدرابيتين، وأدوية مجسّمة عالرفوف (علب وقناني). اكبسي على أي دوا لتقرّب الكاميرا عليه، و"رجوع" بيرجّعك. عالأجهزة القديمة بيضل المجسّم البسيط.', 'The model is real 3D now: oak walls, marble floor, the glass front with the sign and shutters, and 3D medicines on the shelves. Tap a medicine to zoom to it; Back returns. Old devices keep the simple model.'] },
    { sel: '[data-tour="shop3d-play"]', route: 'shop', t: ['جولة بالمحل', 'Tour the shop'], b: ['اكبسي زر التشغيل: الكاميرا بتبلّش من الشارع، الباب بيفتح، بتفوت لعندك ورا طاولة البيع، بتلفّ عالرفوف، وبتطلع لتشوفي المحل كلو. فيكي توقّفيها أو تنهيها بأي وقت. ونفس الشي بالصفحة العامة اللي بتبعتيها واتساب.', 'Press play: the camera starts on the street, the door opens, it walks in to you behind the counter, goes along the shelves and rises over the whole shop. Pause or stop any time. The public page you send on WhatsApp has it too.'] },
  ] },
  { id: '2026-12-15c', steps: [
    { sel: '[data-tour="shop3d"]', route: 'shop', t: ['المحل 3D صار أقرب للحقيقة', 'The 3D shop looks closer to the real one'], b: ['الحيطان صارت مكسية خشب سنديان فاتح (متل العينة)، أرض رخام فاتح، واجهة قزاز، وسقيفة فوق الحمّام عليها خزان المي. وطاولة البيع انتقلت لمقابيل الواجهة الكبيرة (جهة الباب) والرفوف وراها.', 'Walls are now clad in light oak (like the sample), light marble floor, glass front, the mezzanine over the WC with the water tank. The counter moved to face the big front (door side) with shelves behind it.'] },
  ] },
  { id: '2026-12-15b', steps: [
    { sel: '[data-tour="nav-more"]', route: 'shop', t: ['جديد: المحل 3D', 'New: the shop in 3D'], b: ['صفحة جديدة بمجموعة الإدارة: مجسّم للصيدلية بالقياسات الحقيقية من المخطط، مفروش (رفوف معبّاية أدوية، طاولة البيع، اللابتوب، وإنتي وراها) أو فاضي. لفّيه، كبّريه، وابعتيه واتساب.', 'A new page under Management: the pharmacy in 3D with its real measurements, furnished or empty. Turn it, zoom it, send it on WhatsApp.'] },
    { sel: '[data-tour="settings-store"]', route: 'settings', t: ['صفحة الزبائن: واجهة أكبر', 'Customer page: a bigger front'], b: ['فوق بصفحة الزبائن صرتي أكبر، ووراكي مجسّم المحل الحقيقي بالـ 3D. افتحي الصفحة من هون وشوفيها.', 'On the customer page you are bigger, with the real shop in 3D behind you.'] },
    { sel: '[data-tour="nav-ai"]', route: 'ai', t: ['المساعد: شاشة شات', 'Assistant: a chat screen'], b: ['صفحة المساعد صارت شاشة محادثة: الرسائل بتتمرّر لحالها وخانة الكتابة ثابتة تحت (كانت تطلع لنص الشاشة عالتلفون).', 'The assistant page is a chat screen now: messages scroll on their own and the input stays at the bottom.'] },
  ] },
  { id: '2026-12-15a', steps: [
    { sel: '[data-tour="home-period"]', click: 'التفاصيل والمخطط', route: 'home', t: ['الرئيسية: اختاري الفترة', 'Home: pick the period'], b: ['أرقام المبيعات والربح والمقبوض صارت بتتغيّر حسب الفترة: اليوم، أمس، آخر ٧ أيام، أو آخر ٣٠ يوم. والمخطط انتقل للتقارير (فيه أي تاريخ بدك ياه)، وزر "كل التقارير والمخططات" بياخدك لهنيك.', 'Sales, profit and collected follow the period you pick. The chart lives in Reports now.'] },
    { sel: '[data-tour="nav-more"]', route: 'home', t: ['القائمة أقصر', 'A shorter menu'], b: ['صاروا أربع مجموعات: الشغل اليومي، الأدوية والموردين، الزبائن والوصفات، والإدارة (التقارير، المساعد، الإعدادات، المساعدة).', 'Four groups now: daily work, medicines & suppliers, customers & prescriptions, and management.'] },
    { sel: '[data-tour="help-tabs"]', route: 'guide', t: ['المساعدة بصفحة وحدة', 'Help in one page'], b: ['دليل الاستخدام، "كيف تبلّشي"، وملاحظاتك صاروا تبويبات بصفحة وحدة اسمها "المساعدة".', 'The user guide, getting started and your notes are tabs of one Help page.'] },
  ] },
  { id: '2026-12-14a', steps: [
    { route: 'pos', t: ['زر الفاتورة رجع عالتلفون', 'The invoice button is back on phones'], b: ['بالبيع عالتلفون: أول ما تحطي صنف، بيطلع تحت زر أخضر «الفاتورة» مع العدد والمجموع، اكبسيه بينزلك عالفاتورة.', 'Sell on a phone: once you add an item, a green "Invoice" bar with the count and total appears at the bottom; tap it to jump to the invoice.'] },
    { sel: 'h1', route: 'feedback', t: ['الملاحظات أبسط', 'Simpler notes page'], b: ['تبويب «جديدة» انشال لأنو دايماً فاضي (الملاحظة بتنبعت لحالها). بيرجع يطلع بس إذا في ملاحظة ما انبعتت لسا، مثلاً ما كان في نت.', 'The always-empty "New" tab is gone (notes send themselves). It only shows when a note has not been sent yet, e.g. no internet.'] },
  ] },
  { id: '2026-12-13b', steps: [
    { sel: '[data-tour="pos-cart"]', route: 'pos', click: 'فاتورة جديدة', t: ['الفاتورة ما بتضيع', 'The invoice is kept'], b: ['إذا عم تجهّزي فاتورة ورحتي على صفحة تانية، بترجعي بتلاقيها متل ما هي (الأصناف والزبون والدفع)، لحد ما تكبسي "إتمام البيع".', 'Leave the sale page mid-invoice and it is still there when you come back, until you complete the sale.'] },
    { sel: '[data-tour="pos-new-customer"]', route: 'pos', t: ['زبون جديد من الفاتورة', 'New customer from the invoice'], b: ['حطي صنف بالفاتورة، وجنب خانة "الزبون" اكبسي "جديد": اكتبي الاسم والرقم واحفظي، وبينختار لحالو.', 'Add an item, then tap "New" next to Customer: enter name and phone, save, and it is picked.'] },
    { sel: '[data-tour="fb-report"]', route: 'feedback', click: 'انبعتت', t: ['تقرير الملاحظات', 'Notes report'], b: ['بالملاحظات › "انبعتت" › "تقرير الملاحظات": شو انعمل ووين تلاقيه، وشو عند باسل. والملاحظات القديمة صارت تبين هون، والحذف بيسكّر الملاحظة عند المطوّر كمان.', 'Notes › Sent › Notes report: what was done and where. Old notes now show here, and deleting closes the note for the developer too.'] },
    { route: 'ai', t: ['المايك والمكالمة', 'Microphone and call'], b: ['لما تبعتي ملاحظة أو سؤال والمايك شغّال، بيوقف لحالو وبتفضى الخانة. وبالمكالمة الصوتية المساعد بيستنى لحتى تخلصي حكيك قبل ما يجاوب.', 'Sending a note or question stops the microphone and clears the box. In a voice call the assistant waits until you finish talking.'] },
  ] },
  { id: '2026-12-13a', steps: [
    { sel: '[data-tour="pos-day"]', route: 'pos', click: '[data-tab="invoices"]', t: ['مبيعات كل يوم بالتفصيل', 'Each day\'s sales in detail'], b: ['من البيع › "الفواتير والمرتجعات": اختاري اليوم، وبيطلعلك عدد الفواتير ومجموع مبيع اليوم، وبكل فاتورة كل صنف انباع مع الكمية والسعر. اكبسي على الفاتورة لتشوفيها كاملة.', 'Sell › Invoices & returns: pick a day to see the invoice count and day total; each invoice lists every item with quantity and price.'] },
  ] },
  { id: '2026-12-12m', steps: [
    { sel: '[data-tour="settings-store"]', route: 'settings', t: ['صفحة الزبائن أسهل عالتلفون', 'Customer page easier on phones'], b: ['الأدوية صارت بقائمة لحالها بتتمرّر جوّاتها، فالزبون بيوصل لـ"عنّا" والخدمات والتواصل بسرعة. وبطاقة "متوفّر" صارت أوضح بالوضع الغامق.', 'The catalogue scrolls inside its own box, so the rest of the page is quick to reach.'] },
    { sel: '[data-tour="settings-users"]', route: 'settings', t: ['إعدادات النظام للأدمن بس', 'System settings for the admin only'], b: ['إعدادات الذكاء الاصطناعي والمزامنة والسيرفر صارت تبين بس لحساب "أدمن" (باسل)، فالإعدادات عندك صارت أبسط.', 'AI, sync and server settings now show only to the admin account.'] },
  ] },
  { id: '2026-12-12l', steps: [
    { sel: '[data-tour="settings-store"]', route: 'settings', t: ['صفحة الزبائن بشكل جديد', 'A new customer page'], b: ['صورتك واقفة قدّام الصيدلية الـ 3D مع إشارة الصيدلية، ومعلومات الاتصال والدوام والعنوان تحتها، وقسم "عنّا" و"خدماتنا" والخريطة. افتحي الصفحة من هون وشوفيها.', 'You standing in front of the 3D pharmacy with the 3D cross, then contact info, about, services and a map.'] },
    { sel: '[data-tour="owner-photo"]', route: 'settings', t: ['صورتك بلا خلفية، لحالها', 'Your photo, background removed'], b: ['إذا غيّرتي صورتك، الخلفية بتنشال لحالها بثواني وبتطلعي بنفس الشكل. اكبسي حفظ بعدها.', 'Pick a new photo and the background is removed by itself. Then save.'] },
    { sel: '[data-tour="settings-users"]', route: 'settings', t: ['دور جديد: أدمن', 'New role: admin'], b: ['"أدمن" بيشوف كل شي متل المالك. هاد لباسل: من الموظفين، اكبسي على اسمو وغيّري الدور لـ "أدمن".', '"Admin" sees everything like the owner. For Basel: open his name in Staff and set the role to Admin.'] },
  ] },
  { id: '2026-12-12k', steps: [
    { sel: '[data-tour="settings-users"]', route: 'settings', t: ['نوافذ الإضافة صارت تطلع صح', 'Windows open in the right place'], b: ['"+ موظف" وكل نوافذ الإضافة صارت تطلع فوق كل شي بنص الشاشة، على التابلت كمان. وجولة صفحة الزبائن صارت تأشّر على الزر الصح، وصفحة الزبائن بتتحدّث لحالها متل التطبيق.', '"+ Staff" and every add window now open on top, on tablets too. The customer page tour points at the right buttons, and the customer page updates itself.'] },
  ] },
  { id: '2026-12-12j', steps: [
    { sel: '[data-tour="settings-store"]', route: 'settings', t: ['رابط واحد للزبائن', 'One link for customers'], b: ['صفحة الزبائن إلها رابط واحد بس: عنوان الموقع وبآخرو /store، ودايماً بتعرض صيدليتك. ما في شي تاخديه من حساب معيّن.', 'The customer page has one link (the site address + /store) and always shows your pharmacy.'] },
    { sel: '[data-tour="sync-cloud"]', route: 'settings', topic: 'settings.sync' },
  ] },
  { id: '2026-12-12i', steps: [
    { route: 'home', topic: 'update' },
    { sel: '[data-tour="settings-docs"]', route: 'settings', topic: 'docs' },
  ] },
  { id: '2026-12-12h', steps: [
    { sel: '[data-tour="nav-more"]', route: 'home', t: ['"كيف تبلّشي" صارت صفحة لحالها', '"Getting started" is its own page'], b: ['ما عادت تطلع بالرئيسية. لما تكونوا جاهزين للشغل الحقيقي، افتحيها من القائمة (الإعدادات والمساعدة).', 'No longer on Home; open it from the menu when you are ready.'] },
    { sel: '[data-tour="nav-more"]', route: 'home', topic: 'menu' },
  ] },
  { id: '2026-12-12g', steps: [
    { route: 'rx', topic: 'rx.answer' },
    { sel: '[data-tour="rx-doctors"]', route: 'rx', topic: 'rx.doctors' },
    { sel: '[data-tour="suppliers-more"]', route: 'suppliers', topic: 'suppliers.find' },
    { route: 'items', topic: 'items.recall' },
    { route: 'settings', t: ['صفحة الزبائن صارت تطبيق', 'The customer page is now an app'], b: ['الزبون أول ما يفتح صفحة الصيدلية بيطلعلو "ثبّت التطبيق"، وبكبسة بتصير أيقونة صيدليتك على تلفونو. وإذا حط بالسلة دوا بوصفة، بيطلعلو تنبيه يبعت صورة الوصفة.', 'Customers see "Install the app" on the customer page; one tap puts your pharmacy on their phone. A prescription-only item in the basket reminds them to send the prescription.'] },
  ] },
  { id: '2026-12-12f', steps: [
    { sel: '[data-tour="auto-today"]', click: 'التفاصيل والمخطط', route: 'home', topic: 'home.auto' },
    { route: 'home', t: ['نصيحة اليوم لحالها', 'The daily briefing writes itself'], b: ['كل صبح المساعد بيكتب نصيحة اليوم لحالو (ما عاد في داعي تكبسي)، وبيجيكي إشعار واحد بشو جاهز: الطلبية، النصيحة، وإذا في شي غريب.', 'Every morning the assistant writes the briefing by itself, with one notification about what is ready.'] },
    { route: 'cash', topic: 'cash.summary' },
    { route: 'rx', t: ['الطلبات الأونلاين بتجهز لحالها', 'Online orders prepare themselves'], b: ['لما يوصل طلب فيه صورة وصفة، الذكاء الاصطناعي بيقراها لحالو وبيطابق الأدوية مع أصنافك، فبتلاقيها جاهزة لـ "اصرف للبيع". راجعيها قبل الصرف.', 'A prescription photo in an online order is read by the AI as it arrives and matched to your items, ready to dispense. Check it first.'] },
    { route: 'settings', t: ['"اسأل الصيدلية" بصفحة الزبائن', '"Ask the pharmacy" on the customer page'], b: ['الزبون بيكتب "عندكن أوغمنتين؟" وبيجاوبو التطبيق إذا موجود وسعرو والبدائل، وبيضيفو للسلة. هيك أسئلة الواتساب بتخف.', 'Customers ask "Do you have…?" and get availability, price and alternatives, then add to the basket. Fewer WhatsApp questions.'] },
  ] },
  { id: '2026-12-12e', steps: [
    { sel: '[data-tour="nav-more"]', route: 'home', topic: 'start' },
    { sel: '[data-tour="smart-alerts"]', click: 'التفاصيل والمخطط', route: 'home', topic: 'home.smart' },
    { route: 'ai', t: ['المساعد صار يعمل أكتر', 'The assistant does more'], b: ['صار يدوّر بالبيانات لحالو ويجاوب بالأرقام الدقيقة (مبيع أي فترة، زبون معيّن، مورد، صلاحية…). وفيكي تقوليلو: "أبو أحمد دفع 50 ألف" فبيسجّل الدفعة بعد تأكيدك، أو "ابعت ملاحظة لباسل إنو…" فبيكتبها ويبعتها بعد ما تكبسي "ابعتها".', 'It now looks things up itself and answers with exact numbers (any period, one customer, a supplier, expiry…). Say "Abu Ahmad paid 50,000" to record a payment after you confirm, or "send Basel a note that…" to write and send a note.'] },
    { sel: '[data-tour="wallet-qr"]', route: 'settings', topic: 'settings.qr' },
    { route: 'rx', t: ['حالة الطلب للزبون', 'Order state for the customer'], b: ['بالطلب الأونلاين صار في "جاهز للاستلام" و"مش متوفر". الزبون بيشوف حالة طلبو بصفحة الزبائن بقسم "طلباتي"، وبيجيه إشعار لما يجهز. وصفحة الزبائن صار فيها شرح صغير أول مرة، وزر "؟".', 'Online orders now have "Ready" and "Not available". Customers see it under "My orders" and get a notification. The customer page also has a short first-visit guide and a "?" button.'] },
  ] },
  { id: '2026-12-12d', steps: [
    { t: ['كل الأجهزة صارت على نفس البيانات', 'All devices now share the same data'], b: ['بيانات الصيدلية صارت محفوظة بالسحابة لحالها، بدون ما تعملي شي. إذا فتحتي الموقع على تلفون أو تابلت أو كمبيوتر تاني، بيطلعلك اسمك: اكتبي رمزك وبتنزل كل البيانات عليه. البيع والمخزون والديون بيصيروا نفسهن على كل الأجهزة، وكل جهاز بيضل يشتغل إذا انقطع النت.', 'The pharmacy data is now kept in the cloud by itself. Open the site on another phone, tablet or computer, pick your name, type your PIN and everything comes down. Sales, stock and debts match on every device, and each keeps working offline.'] },
    { sel: '[data-tour="sync-cloud"]', route: 'settings', t: ['المزامنة', 'Sync'], b: ['هون بتشوفي إنها شغّالة. ما في روابط ولا رموز لازم تحفظيها.', 'See here that it is on. No links or codes to keep.'] },
  ] },
  { id: '2026-12-12a', steps: [
    { sel: '[data-tab="pur"]', route: 'suppliers', t: ['ترجيع وتبديل من الفاتورة', 'Return or exchange from an invoice'], b: ['متل ما طلبتي: بـ "فواتير الشراء" اكبسي على أي فاتورة، بتشوفي شو كان فيها بالزبط وقديش باقي من كل دوا. اختاري كل الفاتورة أو بعض الأدوية، وكبسي "ترجيع" أو "تبديل".', 'As you asked: open any purchase invoice to see exactly what was on it and what is left, then return or exchange all or some of it.'] },
    { sel: '[data-tab="ex"]', route: 'suppliers', topic: 'suppliers.exchange' },
  ] },
  { id: '2026-12-11i', steps: [
    { sel: '[data-tour="settings-look"]', route: 'settings', t: ['ألوان أكتر', 'More colours'], b: ['انضافوا ٦ ألوان، منهن غامقين: فيروزي، كحلي، زيتي، خمري، برقوقي، فحمي. اللون بيمشي على التطبيق وصفحة الزبائن.', 'Six more colours, some deep: teal, navy, olive, burgundy, plum, charcoal.'] },
    { sel: '.fab:not(.ai-fab)', route: 'home', t: ['الملاحظة صارت أبسط', 'Simpler notes'], b: ['ما عاد في "مشكلة / اقتراح / مش واضح": بس احكي شو بدك، والذكاء الاصطناعي بيفهم. والمايك صار يستنى وانتي عم تفكري: بيوقف بعد ٤ ثواني سكوت أو لما تكبسيه.', 'No more problem/idea/unclear: just say it. The mic now waits through pauses and stops after 4 seconds of silence or a tap.'] },
    { route: 'feedback', t: ['عدد الملاحظات وحالتها', 'Counts and states'], b: ['بتبويب "انبعتت" صار في عدد، وفلاتر بالحالة: وصلت، عم ينشغل عليها، عند باسل، انعملت.', 'The Sent tab now has counts and state filters.'] },
  ] },
  { id: '2026-12-11h', steps: [
    { sel: '[data-tour="settings-store-link"]', route: 'settings', t: ['صفحة الزبائن بتتحدّث لحالها', 'The customer page updates itself'], b: ['ما عاد في ملف تنزّليه أو ترفعيه. التطبيق بينشر صفحة الزبائن لحالو بكل الأدوية والأسعار والتوفّر، وبيحدّثها كل ما يتغيّر شي. هاد رابطها، اكبسي "شارك الرابط" لتبعتيه للزبائن، وطلباتهم بتوصل للوصفات.', 'No more files to download or upload: the app publishes the customer page with all medicines, prices and stock, and keeps it updated. Share this link with customers; their orders reach Prescriptions.'] },
  ] },
  { id: '2026-12-11g', steps: [
    { sel: '[data-tour="settings-store"]', route: 'settings', t: ['واجهة جديدة لصفحة الزبائن', 'New customer page front'], b: ['فوق بصفحة الزبائن صار في مشهد واحد بألوان الصيدلية: واجهة الصيدلية بالدرابيتين ورفوف الأدوية، وإنتي واقفة عالباب، وإشارة الصيدلية 3D جنبها. اكبسي "افتح الصفحة" لتشوفيه.', 'The top of the customer page is now one scene in the pharmacy colours: the shop front with its two shutters and shelves, you in the doorway, and the 3D pharmacy cross beside it. Tap "Open the page" to see it.'] },
  ] },
  { id: '2026-12-11f', steps: [
    { route: 'rx', t: ['طلبات الزبائن بتوصل لهون', 'Customer orders arrive here'], b: ['الزبون بيختار أدويته من صفحة الزبائن (أو بيصوّر وصفته)، وبيكتب اسمو ورقمو وبيكبس "ابعت للصيدلية". الطلب بيوصل لهون لحالو تحت "بانتظار الصرف" وعليه "طلب أونلاين"، وبيجيكي إشعار.', 'Customers send orders or prescription photos from the customer page; they land here under To dispense, marked Online order.'] },
    { sel: '[data-tour="rx-bell"]', route: 'rx', t: ['شغّلي الإشعار', 'Turn on notifications'], b: ['اكبسي "إيه، نبّهني" مشان يجيكي إشعار مع كل طلب.', 'Tap "Yes, notify me" to get a notification for each order.'] },
    { route: 'rx', t: ['جرّبيها', 'Try it'], b: ['من الإعدادات › صفحة الزبائن › "افتح الصفحة"، حطي دوا بالسلة واكتبي اسم ورقم وابعتي. خلال دقيقتين بيطلع الطلب هون. الرابط اللي بتشاركيه للزبائن ("شارك الرابط") بيبعت كمان.', 'From Settings › Customer page › Open the page, add a medicine and send. It shows up here within two minutes.'] },
  ] },
  { id: '2026-12-11e', steps: [
    { sel: '[data-tour="topbar-menu"]', route: 'home', topic: 'pagetour' },
  ] },
  { id: '2026-12-11d', steps: [
    { t: ['شو الجديد', "What's new"], b: ['صار في تحديث. أهم شي فيه: ملاحظاتك صارت توصل وتنعمل لحالها. رح فرجيكي كيف.', 'The app was updated. Most important: your notes now reach the developer and get applied by themselves. Here is how.'] },
    ...NOTES_TOUR,
  ] },
  { id: '2026-12-11c', steps: [
    { sel: '.ai-fab', route: 'home', topic: 'ai.fab' },
    { sel: '[data-tour="nav-ai"]', route: 'ai', topic: 'ai' },
    { t: ['الطباعة انصلحت', 'Printing fixed'], b: ['فاتورة البيع ما عادت تطلع فاضية بالطباعة: ورق أبيض وحبر أسود وبأول الصفحة.', 'Receipts no longer print blank: white paper, black text, at the top of the page.'] },
    { sel: '[data-tour="suppliers-receive"]', route: 'suppliers', t: ['المورد بينضاف لحالو', 'New suppliers are added for you'], b: ['لما تصوّري فاتورة من مستودع مش موجود عندك، بينختار "مورد جديد" باسمو ورقمو، وبينضاف لما تحفظي. وفي زرين: صوّر، أو من الصور.', 'When an invoice comes from a supplier you do not have yet, it is picked as a new supplier and added on save. You can also choose the invoice from the gallery.'] },
  ] },
];

const KEY = 'newsSeen';
/** Steps the user has not seen yet (all versions newer than the last one seen), newest first. */
export async function unseenNews(get: (k: string) => Promise<unknown>): Promise<{ steps: NewsStep[]; latest: string } | null> {
  const seen = String((await get(KEY)) || '');
  const fresh = WHATS_NEW.filter((n) => n.id > seen);
  if (!fresh.length) return null;
  return { steps: fresh.flatMap((n) => n.steps), latest: WHATS_NEW[0].id };
}
export const NEWS_KEY = KEY;
export const LATEST_NEWS = WHATS_NEW[0]?.id || '';
