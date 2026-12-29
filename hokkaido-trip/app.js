/* ==========================================================================
   北海道雪國旅帳 (Hokkaido 8-Person Snowy Trip Splitter, Itinerary & Sync)
   Travelers: Aaron, Gerri, Michael, Rachel, Brose, Pearl, KD, Karen
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'hokkaido_trip_8p_v1';
  var GEMINI_KEY_STORAGE = 'hokkaido_trip_local_gemini_key';
  var DEFAULT_EMPIRICAL_RATE_100 = 4.84; // XE / Wise mid-market verified 2026-12-15 (100 JPY = 4.84 HKD)
  var ITINERARY_SEED_VERSION = 202702081;
  var DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbzv1jV3s-g0dRSeayqR8igN5GttGz7kNOPrV62VanTOYzRVoFgBTiuHKn91lvAnMC7aBw/exec';

  var MEMBERS = [
    { id: 'Aaron',   name: 'Aaron',   icon: '🎿', defaultIcon: '🎿', color: '#0284C7', soft: '#E0F2FE' },
    { id: 'Gerri',   name: 'Gerri',   icon: '🐦', defaultIcon: '🐦', color: '#EC4899', soft: '#FDF2F8' },
    { id: 'Michael', name: 'Michael', icon: '🦀', defaultIcon: '🦀', color: '#059669', soft: '#ECFDF5' },
    { id: 'Rachel',  name: 'Rachel',  icon: '❄️', defaultIcon: '❄️', color: '#7C3AED', soft: '#F5F3FF' },
    { id: 'Brose',   name: 'Brose',   icon: '♨️', defaultIcon: '♨️', color: '#D97706', soft: '#FFFBEB' },
    { id: 'Pearl',   name: 'Pearl',   icon: '🍦', defaultIcon: '🍦', color: '#DB2777', soft: '#FCE7F3' },
    { id: 'KD',      name: 'KD',      icon: '🚗', defaultIcon: '🚗', color: '#2563EB', soft: '#EFF6FF' },
    { id: 'Karen',   name: 'Karen',   icon: '🛍️', defaultIcon: '🛍️', color: '#0D9488', soft: '#F0FDFA' }
  ];

  var MEMBER_EMOJI_PALETTE = [
    '🎿', '🏂', '❄️', '⛄', '🐧', '🐦', '🦊', '🐻‍❄️',
    '🦌', '🦭', '🐱', '🐶', '🐼', '🐨', '🦦', '🦄',
    '🦀', '🍣', '🍜', '🥩', '🍦', '🍰', '🍓', '🍈',
    '🍺', '🍶', '☕', '🧋', '♨️', '🛍️', '📸', '✈️',
    '🚗', '🚃', '👑', '💎', '🌸', '🍀', '🌟', '🔥',
    '⚡', '🎮', '🎸', '🎧', '😎', '🥳', '💖', '💮'
  ];

  var STOP_EMOJI_PALETTE = [
    '📍', '❄️', '✈️', '🚗', '🚃', '🏨', '♨️', '🎿',
    '🏂', '🦀', '🍣', '🍜', '🥩', '🍦', '🍺', '☕',
    '🛍️', '📸', '⛄', '⛩️', '🎡', '🐧', '🦊', '🎁'
  ];

  var CATEGORIES = [
    { id: 'food',      name: '🦀 海鮮・烤肉・拉麵', short: '美食海鮮', color: '#0284C7', soft: '#E0F2FE' },
    { id: 'stay',      name: '♨️ 溫泉旅館・酒店',   short: '溫泉住宿', color: '#EC4899', soft: '#FDF2F8' },
    { id: 'transport', name: '🚗 租車・JR・交通',   short: '租車交通', color: '#2563EB', soft: '#EFF6FF' },
    { id: 'ski',       name: '🎿 滑雪・門票體驗',   short: '滑雪體驗', color: '#7C3AED', soft: '#F5F3FF' },
    { id: 'shopping',  name: '🛍️ 手信・藥妝免稅',   short: '手信免稅', color: '#059669', soft: '#ECFDF5' },
    { id: 'izakaya',   name: '🍺 便利店・甜品宵夜', short: '甜品宵夜', color: '#D97706', soft: '#FFFBEB' }
  ];

  var COSTUMES = [
    { id: 'ski',       label: '🎿 粉雪滑雪', img: 'assets/mascots/ski.png',       tag: '🎿 二世古粉雪企鵝 & 雪之妖精', cheer: 'えらい！二世古粉雪超鬆軟，8 人滑得開心又安全 ❄️' },
    { id: 'onsen',     label: '♨️ 登別溫泉', img: 'assets/mascots/onsen.png',     tag: '♨️ 登別地獄谷露天風呂企鵝',   cheer: 'はぁ〜極樂！落住雪浸露天溫泉，疲勞一掃而空 ♨️' },
    { id: 'ramen',     label: '🍜 札幌拉麵', img: 'assets/mascots/ramen.png',     tag: '🍜 札幌牛油粟米味噌拉麵企鵝', cheer: '熱辣辣牛油粟米拉麵＋帝王蟹，北海道胃口全開 🍜' },
    { id: 'snowman',   label: '⛄ 雪人花丸', img: 'assets/mascots/snowman.png',   tag: '⛄ 北海道雪人斗篷大花丸企鵝', cheer: '💮 大花丸！每筆円數都記清楚，返香港零煩惱清數！' },
    { id: 'pilot',     label: '✈️ 雪國機長', img: 'assets/mascots/pilot.png',     tag: '✈️ 新千歲 CTS 雪國航班機長',   cheer: '歡迎乘搭北海道雪國專機，祝 8 位旅途順風平安 ✈️' },
    { id: 'conductor', label: '🚃 JR車長',   img: 'assets/mascots/conductor.png', tag: '🚃 札幌—小樽海景 JR 車長',     cheer: '出發！沿住石狩灣雪景海岸線去小樽食壽司同甜品 🚃' },
    { id: 'shopper',   label: '🛍️ 免稅爆買', img: 'assets/mascots/shopper.png',   tag: '🛍️ 狸小路 10% 免稅爆買企鵝',   cheer: '記得帶實體護照退 10% 免稅呀！手信買齊人人開心 🛍️' }
  ];

  var POKE_CHEERS = [
    'えらい！Aaron、Gerri、Michael、Rachel、Brose、Pearl、KD、Karen 北海道出發 ❄️',
    '記低日圓即刻自動計埋港幣同最少轉帳筆數，超省心 💮',
    '小樽運河雪燈＋二世古粉雪＋登別溫泉，今次行程滿分 ⛄',
    '去藥妝同百貨買滿 ¥5,500（未稅）記得勾埋「10% 免稅」呀 🛍️',
    '零下雪地行路要小心結冰路面，雪之妖精守護大家平安 🐦',
    '食完燒肉同海鮮一秒快記，邊個俾先都唔怕亂 🦀'
  ];

  function buildDefaultItinerary() {
    var ts = 1700000005000;
    return [
      {
        id: 'shg_d1',
        icon: '❄️',
        day: 'Day 1 · Mon 8 Feb',
        shortDate: '8 Feb',
        cityKey: 'sapporo',
        title: 'Arrive CTS & Sapporo（先頭部隊 6 人 · 札幌行程／午餐待加）',
        area: 'HKG → 新千歲 CTS → 札幌 (~55–70m)',
        stay: 'Sapporo hotel (TBD — 待訂 · 6人 / 3房，KD & Karen 2/10 會合)',
        statusKind: 'pending',
        statusLabel: '🟡 Sapporo 待排行程',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s101', icon: '✈️', time: '15:00', place: 'Arrive New Chitose Airport (CTS) on HX692（先頭 6 人：不含 KD & Karen）', note: 'HKG T2 09:15 → CTS 15:00 (Hong Kong Airlines A330-300 · KD & Karen 2/10 會合)', url: '', done: false },
          { id: 'shg_s102', icon: '🚗', time: '15:30', place: 'Pick up Nissan Serena 4WD & Kicks e-POWER 4WD at CTS', note: 'Nissan Rent a Car 新千歲 · Tel: 0123-27-4123 (雪胎 + ETC)', url: '', done: false },
          { id: 'shg_s103', icon: '⛄', time: 'Evening', place: 'Check in Sapporo hotel & Odori Park Snow Festival stroll', note: '第77屆札幌雪祭大通會場夜燈漫步', url: '', done: false }
        ],
        meals: [
          { id: 'shg_m101', type: '晚餐', time: '18:30', status: 'booked', text: 'Hyousetsu No Mon 氷雪の門 (16:30–22:30 · Tel: +81 11-521-3046)', url: 'https://maps.app.goo.gl/11eumsQCpcJcncEP7?g_st=ic' }
        ]
      },
      {
        id: 'shg_d2',
        icon: '🕯️',
        day: 'Day 2 · Tue 9 Feb',
        shortDate: '9 Feb',
        cityKey: 'otaru',
        title: 'Sapporo → Otaru（小樽格蘭貝爾酒店 6人/3房 · 晚餐待加）',
        area: '札幌 → 小樽 (~50–60m)',
        stay: '小樽格蘭貝爾酒店 Otaru Granbell Hotel（6人/3房：不含 KD & Karen · 已付 HK$5,437.41 · 住宿稅到店付）',
        statusKind: 'confirmed',
        statusLabel: '🟢 小樽酒店已訂 (6人)',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s201', icon: '🚗', time: '09:30', place: 'Drive Sapporo → Otaru (~50–60 min)', note: '札樽自動車道往小樽（6 人同行：Aaron, Gerri, Michael, Rachel, Brose, Pearl）', url: '', done: false },
          { id: 'shg_s203', icon: '🏨', time: '15:00', place: 'Check in 小樽格蘭貝爾酒店 (Otaru Granbell Hotel / 小樽グランベルホテル)', note: '2/9–2/10 (1晚 · 6人/3房，不含 KD & Karen) · 已付 HK$5,437.41（每對 HK$1,812.47 · 確認號 *6202 · 住宿稅到店付）', url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('小樽グランベルホテル Otaru Granbell Hotel'), done: false },
          { id: 'shg_s202', icon: '🕯️', time: 'Afternoon', place: 'Sakaimachi-dori & Otaru Canal (Snow Light Path)', note: '堺町通甜點／硝子館 ＋ 17:00 小樽雪燈之路運河點燈（酒店步行即達運河）', url: '', done: false }
        ],
        meals: [
          { id: 'shg_m201', type: '午餐', time: '11:00', status: 'booked', text: 'Otaru Masazushi Main 小樽政壽司本店 (1-1-1 Hanazono, Otaru)', url: 'https://maps.app.goo.gl/N91nqXBR45DpiyA97?g_st=iw' }
        ]
      },
      {
        id: 'shg_d3',
        icon: '🏡',
        day: 'Day 3 · Wed 10 Feb',
        shortDate: '10 Feb',
        cityKey: 'rusutsu',
        title: 'Otaru → Rusutsu（KD & Karen 今日會合齊 8 人 · Mineta Check-in）',
        area: '小樽 → 留壽都 (~1h 40m) · KD & Karen 會合',
        stay: 'Mineta, Rusutsu Resort (4BR chalet · 齊 8 位成人入住)',
        statusKind: 'confirmed',
        statusLabel: '🟢 齊8人 · 住宿已確認',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s301', icon: '🚗', time: 'Morning', place: 'Check out 小樽格蘭貝爾酒店 & drive Otaru → Rusutsu (~1h 40m)', note: 'KD & Karen 今日 (10 Feb) 會合入團，齊 8 人入住留壽都 4 房獨立木屋別墅 Mineta', url: '', done: false },
          { id: 'shg_s302', icon: '🚗', time: '16:30', place: 'Return Nissan Kicks e-POWER 4WD at CTS', note: 'Res #26110802379 (CheTooAaron Cheung · ¥26,730)', url: '', done: false },
          { id: 'shg_s303', icon: '🎿', time: 'Evening', place: 'Groceries & ski gear pickup（齊 8 人）', note: '超市補給 ＋ 領取滑雪裝備準備開滑', url: '', done: false }
        ],
        meals: []
      },
      {
        id: 'shg_d4',
        icon: '🎿',
        day: 'Day 4 · Thu 11 Feb',
        shortDate: '11 Feb',
        cityKey: 'rusutsu',
        title: 'Ski Day 1 · East Mt. & Mt. Isola',
        area: 'Rusutsu Resort',
        stay: 'Mineta, Rusutsu Resort',
        statusKind: 'ski',
        skiResort: 'Rusutsu',
        statusLabel: '🎿 Ski · Rusutsu',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s401', icon: '🚡', time: 'Morning', place: 'East Gondola → East Tignes (wide red warm-up)', note: '闊紅線熱身開滑', url: '', done: false },
          { id: 'shg_s402', icon: '🎿', time: 'Mid-day', place: 'Mt. Isola — Isola Grand (3.5 km green/red cruiser)', note: '3.5 公里超長綠／紅巡航雪道', url: '', done: false },
          { id: 'shg_s403', icon: '🏔️', time: 'Afternoon', place: 'Heavenly View (green) or Steamboat A (smooth red)', note: '俯瞰洞爺湖與羊蹄山絕景雪道', url: '', done: false }
        ],
        meals: []
      },
      {
        id: 'shg_d5',
        icon: '🏂',
        day: 'Day 5 · Fri 12 Feb',
        shortDate: '12 Feb',
        cityKey: 'niseko',
        title: 'Ski Day 2 · Grand Hirafu & Hanazono',
        area: 'Rusutsu ↔ Niseko (~45m)',
        stay: 'Mineta, Rusutsu Resort',
        statusKind: 'ski',
        skiResort: 'Niseko',
        statusLabel: '🎿 Ski · Niseko',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s501', icon: '🚗', time: 'Morning', place: 'Drive to Niseko (~45 min) · Grand Hirafu Family, Sennoki & Kogen', note: 'Greens / easy reds 粉雪熱身', url: '', done: false },
          { id: 'shg_s502', icon: '🎿', time: 'Mid-day', place: 'Hanazono — Silver Dream (wide green) & Juicy Fruit', note: '花園雪場超闊綠線', url: '', done: false },
          { id: 'shg_s503', icon: '🏂', time: 'Afternoon', place: 'Colly\'s Folly (forgiving red)', note: '舒適紅線練習', url: '', done: false }
        ],
        meals: []
      },
      {
        id: 'shg_d6',
        icon: '🎿',
        day: 'Day 6 · Sat 13 Feb',
        shortDate: '13 Feb',
        cityKey: 'niseko',
        title: 'Ski Day 3 · Annupuri & Niseko Village',
        area: 'Rusutsu ↔ Niseko (~45m)',
        stay: 'Mineta, Rusutsu Resort',
        statusKind: 'ski',
        skiResort: 'Niseko',
        statusLabel: '🎿 Ski · Niseko',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s601', icon: '🎿', time: 'Morning', place: 'Annupuri — Family, Junior & Utopia', note: 'Wide uncrowded greens / reds 闊落少人雪道', url: '', done: false },
          { id: 'shg_s602', icon: '🌲', time: 'Afternoon', place: 'Niseko Village — Banzai & Enchanted Forest', note: 'Mellow greens 森林綠線漫遊', url: '', done: false }
        ],
        meals: []
      },
      {
        id: 'shg_d7',
        icon: '💝',
        day: 'Day 7 · Sun 14 Feb',
        shortDate: '14 Feb',
        cityKey: 'rusutsu',
        title: 'Ski Day 4 · Mt. Isola & West Mt.（情人節）',
        area: 'Rusutsu Resort',
        stay: 'Mineta, Rusutsu Resort',
        statusKind: 'ski',
        skiResort: 'Rusutsu',
        statusLabel: '🎿 Ski · Rusutsu',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s701', icon: '🎿', time: 'Morning', place: 'Mt. Isola — Isola Grand & Heavenly View laps', note: 'Isola 主峰精華巡航', url: '', done: false },
          { id: 'shg_s702', icon: '❄️', time: 'Afternoon', place: 'West Mt. — Family (green), White Lover (green) & Dynamic (red)', note: '西山綠／紅雪道收官', url: '', done: false }
        ],
        meals: []
      },
      {
        id: 'shg_d8',
        icon: '♨️',
        day: 'Day 8 · Mon 15 Feb',
        shortDate: '15 Feb',
        cityKey: 'toya',
        title: 'Rusutsu → Lake Toya（洞爺湖行程／午餐待加）',
        area: '留壽都 → 洞爺湖 (~40m)',
        stay: 'Lake Toya Tsuruga Resort HIKARI NO UTA 洸之謌 (Check-in 15:00 · Tel: 0142-82-7160)',
        statusKind: 'pending',
        statusLabel: '🟡 洞爺湖 待排行程',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s801', icon: '🚗', time: '10:00', place: 'Check out of Mineta & drive to Lake Toya (~40 min)', note: '可按下方「➕ 加行程 & 時間」加入洞爺湖展望台／牧場／午餐', url: '', done: false },
          { id: 'shg_s802', icon: '♨️', time: '15:00', place: 'Check in Lake Toya Tsuruga Resort HIKARI NO UTA (洞爺湖鶴雅 洸之謌)', note: '3× Twin Open-Air Onsen + 1× JP/West Open-Air Onsen 客房私人露天風呂', url: '', done: false }
        ],
        meals: [
          { id: 'shg_m801', type: '晚餐', time: '18:30', status: 'booked', text: 'Included at Hikari no Uta 洸之謌一泊二食 (French Course ×3 / Kaiseki ×1)', url: '' }
        ]
      },
      {
        id: 'shg_d9',
        icon: '✈️',
        day: 'Day 9 · Tue 16 Feb',
        shortDate: '16 Feb',
        cityKey: 'toya',
        title: 'Lake Toya → CTS (Fly Home · 洞爺湖／機場午餐待加)',
        area: '洞爺湖 → 新千歲 CTS (~1h 45m–2h)',
        stay: 'Check-out 11:00 · HX693 at 16:00',
        statusKind: 'pending',
        statusLabel: '🟡 洞爺湖／返程待排',
        deleted: false,
        updatedAt: ts,
        stops: [
          { id: 'shg_s901', icon: '🍳', time: 'Morning', place: 'Buffet breakfast & check out by 11:00', note: '建議 11:30 前開車出發往新千歲機場（車程約 1h45m–2h）', url: '', done: false },
          { id: 'shg_s902', icon: '🚗', time: '14:00', place: 'Return Nissan Serena 4WD at New Chitose Airport (CTS)', note: 'Res #26121600029 (Ka Yue Suen · ¥130,284)', url: '', done: false },
          { id: 'shg_s903', icon: '✈️', time: '16:00', place: 'Depart CTS on HX693 → HKG T1 (21:20)', note: 'PNR: MY6PN8 · 平安返港', url: '', done: false }
        ],
        meals: []
      }
    ];
  }

  function buildDefaultTasks() {
    var ts = 1700000005000;
    return [
      { id: 'tk-shg-01', category: 'booking', title: '[Hotel] Book Sapporo hotel for Mon, 8 Feb (預訂 2/8 札幌酒店 1 晚 · 6人/3房，不含 KD & Karen 2/10 會合)', assignee: '先頭 6 人', done: false, updatedAt: ts },
      { id: 'tk-shg-02', category: 'booking', title: '[Hotel] ✅ 已訂 2/9 小樽格蘭貝爾酒店 Otaru Granbell Hotel (6人/3房：不含 KD & Karen · 已付 HK$5,437.41 / 每對 HK$1,812.47 · 住宿稅到店付)', assignee: '先頭 6 人', done: true, updatedAt: ts },
      { id: 'tk-shg-03', category: 'booking', title: '[Dining] Book dinners for 9 Feb (Otaru · 6人) & 10–14 Feb (Rusutsu / Niseko · 8人)', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-04', category: 'booking', title: '[Ski] Book ski lift passes & gear rentals for all 8 guests (11–14 Feb: 2d Rusutsu + 2d Niseko)', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-05', category: 'booking', title: '[Admin] Complete Visit Japan Web + bring International Driving Permit (IDP) & physical HK license', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-06', category: 'booking', title: '[Driving] Complete Nissan Rent a Car online pre-check-in before arrival at CTS', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-07', category: 'booking', title: '[Tax] Bring JPY cash for Otaru Granbell accommodation tax (2/9 · 6人) & Lake Toya Hikari no Uta bath tax (2/15 · 8人) payable on-site', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-08', category: 'packing', title: '防滑防水雪靴 + 可拆式冰爪鞋套（札幌／小樽雪地防滑必備）', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-09', category: 'packing', title: '滑雪保暖洋蔥式穿搭（發熱底層 + 保暖中層 + 防水雪褸雪褲）', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-10', category: 'packing', title: '防水觸控手套、冷帽、頸巾、雪鏡 & 貼身暖包', assignee: '全員', done: false, updatedAt: ts },
      { id: 'tk-shg-11', category: 'packing', title: '實體護照隨身袋（日本 10% Tax-Free 退稅必須出示正本護照）', assignee: '全員', done: false, updatedAt: ts }
    ];
  }

  function buildDefaultMemberIcons() {
    var map = {};
    MEMBERS.forEach(function (m) { map[m.id] = m.defaultIcon; });
    return map;
  }

  function buildDefaultCouplePairs() {
    return [
      { id: 'cp1', members: ['Aaron', 'Gerri'],   rep: 'Aaron',   enabled: true },
      { id: 'cp2', members: ['Michael', 'Rachel'], rep: 'Michael', enabled: true },
      { id: 'cp3', members: ['Brose', 'Pearl'],    rep: 'Brose',   enabled: true },
      { id: 'cp4', members: ['KD', 'Karen'],       rep: 'KD',      enabled: true }
    ];
  }

  function createInitialState() {
    var urlParams = new URLSearchParams(window.location.search);
    var roomFromUrl = (urlParams.get('room') || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 28);
    return {
      settings: {
        tripName: 'SHG Hokkaido 2027',
        ratePer100Jpy: DEFAULT_EMPIRICAL_RATE_100,
        rateSource: 'XE / Wise 2026-12-15 實證中間價 (100 JPY = HK$4.84)',
        budgetHkd: 150000,
        costume: 'ski',
        snowOn: true,
        soundOn: true,
        coupleMode: false,
        couplePairs: buildDefaultCouplePairs(),
        memberIcons: buildDefaultMemberIcons(),
        itinerarySeedVersion: ITINERARY_SEED_VERSION,
        roomCode: roomFromUrl || 'SHG2027',
        gasUrl: '',
        updatedAt: 1700000005000
      },
      expenses: [],
      settlements: [],
      itinerary: buildDefaultItinerary(),
      tasks: buildDefaultTasks()
    };
  }

  var state = loadState();
  var ui = {
    activeView: 'ledger',
    itinSubtab: 'days',
    itinDayFilter: 'ALL',
    selectedMember: 'ALL',
    selectedCategory: 'ALL',
    chartMode: 'member',
    formPayer: 'Aaron',
    formSplitMode: 'all', // 'all' | 'subset' | 'shares'
    formSubset: {},
    formShares: {},
    receiptImageBase64: '',
    receiptImageMime: '',
    apngTimer: null
  };

  // Initialize form participants
  MEMBERS.forEach(function (m) {
    ui.formSubset[m.id] = true;
    ui.formShares[m.id] = 1;
  });

  function loadState() {
    var base = createInitialState();
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          base.settings = Object.assign({}, base.settings, parsed.settings || {});
          if (Array.isArray(parsed.expenses)) base.expenses = parsed.expenses;
          if (Array.isArray(parsed.settlements)) base.settlements = parsed.settlements;
          if (Array.isArray(parsed.itinerary)) {
            base.itinerary = parsed.itinerary.filter(function (d) {
              return d && !/^day-[1-6]$/.test(String(d.id || ''));
            });
          }
          if (Array.isArray(parsed.tasks) && parsed.tasks.length) {
            base.tasks = parsed.tasks;
          }
          // Auto-upgrade to SHG Hokkaido 2027 9-day seed if older seed version
          if (Number((parsed.settings || {}).itinerarySeedVersion || 0) < ITINERARY_SEED_VERSION) {
            if (!base.settings.tripName || base.settings.tripName === '北海道雪國旅帳') {
              base.settings.tripName = 'SHG Hokkaido 2027';
            }
            if (!roomFromUrl && (!base.settings.roomCode || base.settings.roomCode === 'HOKKAIDO8')) {
              base.settings.roomCode = 'SHG2027';
            }
            var customUserDays = (base.itinerary || []).filter(function (d) {
              return d && !/^shg_d\d+$/.test(String(d.id || ''));
            });
            base.itinerary = buildDefaultItinerary().concat(customUserDays);
            var customUserTasks = (base.tasks || []).filter(function (t) {
              return t && !/^tk-(0\d|1\d|shg-\d+)$/.test(String(t.id || ''));
            });
            base.tasks = buildDefaultTasks().concat(customUserTasks);
            base.settings.itinerarySeedVersion = ITINERARY_SEED_VERSION;
          }
        }
      }
    } catch (e) {
      console.warn('Load state fallback:', e);
    }
    var urlParams = new URLSearchParams(window.location.search);
    var roomFromUrl = (urlParams.get('room') || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 28);
    if (roomFromUrl) {
      base.settings.roomCode = roomFromUrl;
    }
    var gasFromUrl = (urlParams.get('gas') || '').trim();
    if (gasFromUrl && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/.test(gasFromUrl)) {
      base.settings.gasUrl = gasFromUrl;
    } else if (!base.settings.gasUrl && DEFAULT_GAS_URL) {
      base.settings.gasUrl = DEFAULT_GAS_URL;
    }
    if (!Array.isArray(base.settings.couplePairs) || !base.settings.couplePairs.length) {
      base.settings.couplePairs = buildDefaultCouplePairs();
    }
    if (!base.settings.memberIcons || typeof base.settings.memberIcons !== 'object') {
      base.settings.memberIcons = buildDefaultMemberIcons();
    }
    return base;
  }

  function syncMemberIconsFromSettings() {
    var map = (state && state.settings && state.settings.memberIcons) || {};
    MEMBERS.forEach(function (m) {
      var custom = String(map[m.id] || '').trim();
      m.icon = custom || m.defaultIcon;
    });
  }

  function persistState(skipBroadcast) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('localStorage write warning:', e);
    }
    if (!skipBroadcast) {
      broadcastLiveSync();
      scheduleGasPush();
    }
  }

  /* ==================== CURRENCY & EXACT ZERO-SUM SPLIT ENGINE ==================== */

  function getRate() {
    var r = Number(state.settings.ratePer100Jpy);
    return (r > 0 && isFinite(r)) ? r : DEFAULT_EMPIRICAL_RATE_100;
  }

  function getExpenseHkdCents(exp) {
    if (exp.currency === 'HKD') {
      return Math.round(Number(exp.amount || 0) * 100);
    }
    var rate = getRate();
    return Math.round(Number(exp.amount || 0) * (rate / 100) * 100);
  }

  function getExpenseJpy(exp) {
    if (exp.currency === 'JPY') {
      return Math.round(Number(exp.amount || 0));
    }
    var rate = getRate();
    return Math.round((Number(exp.amount || 0) / (rate / 100)));
  }

  // Largest-remainder Hamilton method so member shares ALWAYS sum to exact totalCents
  function computeExpenseSharesCents(exp) {
    var totalCents = getExpenseHkdCents(exp);
    var weights = {};
    var sumW = 0;

    if (exp.splitMode === 'subset' && Array.isArray(exp.participants) && exp.participants.length > 0) {
      MEMBERS.forEach(function (m) {
        var w = exp.participants.indexOf(m.id) !== -1 ? 1 : 0;
        weights[m.id] = w;
        sumW += w;
      });
    } else if (exp.splitMode === 'shares' && exp.shares && typeof exp.shares === 'object') {
      MEMBERS.forEach(function (m) {
        var w = Math.max(0, Number(exp.shares[m.id] || 0));
        weights[m.id] = w;
        sumW += w;
      });
    }

    if (sumW <= 0) {
      MEMBERS.forEach(function (m) {
        weights[m.id] = 1;
        sumW += 1;
      });
    }

    var result = {};
    var remainders = [];
    var allocated = 0;

    MEMBERS.forEach(function (m, idx) {
      var w = weights[m.id] || 0;
      if (w <= 0) {
        result[m.id] = 0;
        return;
      }
      var exact = (totalCents * w) / sumW;
      var floorVal = Math.floor(exact);
      result[m.id] = floorVal;
      allocated += floorVal;
      remainders.push({
        id: m.id,
        rem: exact - floorVal,
        isPayer: m.id === exp.payer ? 1 : 0,
        idx: idx
      });
    });

    var leftover = totalCents - allocated;
    remainders.sort(function (a, b) {
      if (Math.abs(b.rem - a.rem) > 1e-9) return b.rem - a.rem;
      var aSlot = a.idx % 2;
      var bSlot = b.idx % 2;
      if (aSlot !== bSlot) return bSlot - aSlot;
      if (a.isPayer !== b.isPayer) return a.isPayer - b.isPayer;
      return a.idx - b.idx;
    });

    for (var i = 0; i < leftover && i < remainders.length; i++) {
      result[remainders[i].id] += 1;
    }

    return result;
  }

  function getActiveExpenses() {
    return state.expenses.filter(function (e) { return !e.deleted; }).sort(function (a, b) {
      var d = String(b.date || '').localeCompare(String(a.date || ''));
      if (d !== 0) return d;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function getActiveSettlements() {
    return state.settlements.filter(function (s) { return !s.deleted; }).sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function computeLedgerSummary() {
    var activeExpenses = getActiveExpenses();
    var activeSettlements = getActiveSettlements();

    var paidCents = {};
    var owedCents = {};
    var settledOutCents = {};
    var settledInCents = {};
    var netCents = {};

    MEMBERS.forEach(function (m) {
      paidCents[m.id] = 0;
      owedCents[m.id] = 0;
      settledOutCents[m.id] = 0;
      settledInCents[m.id] = 0;
      netCents[m.id] = 0;
    });

    var totalHkdCents = 0;
    var totalJpy = 0;
    var taxFreeCount = 0;
    var taxFreeJpy = 0;
    var byCategoryCents = {};
    var byDayCents = {};

    CATEGORIES.forEach(function (c) { byCategoryCents[c.id] = 0; });

    activeExpenses.forEach(function (exp) {
      var c = getExpenseHkdCents(exp);
      var j = getExpenseJpy(exp);
      totalHkdCents += c;
      totalJpy += j;
      if (exp.taxFree) {
        taxFreeCount += 1;
        taxFreeJpy += j;
      }
      var payer = paidCents.hasOwnProperty(exp.payer) ? exp.payer : MEMBERS[0].id;
      paidCents[payer] += c;

      var shares = computeExpenseSharesCents(exp);
      MEMBERS.forEach(function (m) {
        owedCents[m.id] += (shares[m.id] || 0);
      });

      var catId = byCategoryCents.hasOwnProperty(exp.category) ? exp.category : 'food';
      byCategoryCents[catId] += c;

      var dayKey = exp.day || 'Day 1';
      byDayCents[dayKey] = (byDayCents[dayKey] || 0) + c;
    });

    activeSettlements.forEach(function (s) {
      var c = Math.round(Number(s.hkdCents || 0));
      if (c > 0 && settledOutCents.hasOwnProperty(s.from) && settledInCents.hasOwnProperty(s.to)) {
        settledOutCents[s.from] += c;
        settledInCents[s.to] += c;
      }
    });

    MEMBERS.forEach(function (m) {
      netCents[m.id] = (paidCents[m.id] - owedCents[m.id]) + (settledOutCents[m.id] - settledInCents[m.id]);
    });

    var rate = getRate();

    function solveEntityTransfers(entities) {
      var debtors = [];
      var creditors = [];
      entities.forEach(function (ent) {
        var bal = ent.netCents;
        if (bal < -1) debtors.push({ ent: ent, amount: -bal });
        else if (bal > 1) creditors.push({ ent: ent, amount: bal });
      });

      debtors.sort(function (a, b) { return b.amount - a.amount; });
      creditors.sort(function (a, b) { return b.amount - a.amount; });

      var list = [];
      var di = 0;
      var ci = 0;
      while (di < debtors.length && ci < creditors.length) {
        var pay = Math.min(debtors[di].amount, creditors[ci].amount);
        if (pay > 1) {
          var hkdVal = pay / 100;
          var jpyVal = Math.round(hkdVal / (rate / 100));
          var dEnt = debtors[di].ent;
          var cEnt = creditors[ci].ent;
          list.push({
            from: dEnt.rep,
            to: cEnt.rep,
            fromLabel: dEnt.label,
            toLabel: cEnt.label,
            fromIconLabel: dEnt.iconLabel,
            toIconLabel: cEnt.iconLabel,
            fromIsCouple: !!dEnt.isCouple,
            toIsCouple: !!cEnt.isCouple,
            hkdCents: pay,
            hkdFormatted: formatHkdCents(pay),
            jpyFormatted: '¥' + formatInt(jpyVal),
            jpyAmount: jpyVal
          });
        }
        debtors[di].amount -= pay;
        creditors[ci].amount -= pay;
        if (debtors[di].amount <= 1) di++;
        if (creditors[ci].amount <= 1) ci++;
      }
      return list;
    }

    var individualEntities = MEMBERS.map(function (m) {
      return {
        id: 'solo_' + m.id,
        isCouple: false,
        members: [m.id],
        rep: m.id,
        label: m.name,
        iconLabel: m.icon + ' ' + m.name,
        paidCents: paidCents[m.id],
        owedCents: owedCents[m.id],
        netCents: netCents[m.id],
        internalOffsetCents: 0
      };
    });
    var individualTransfers = solveEntityTransfers(individualEntities);

    // Build Couple Combined Wallets (exact partition of all 8 members)
    var rawPairs = Array.isArray(state.settings.couplePairs) && state.settings.couplePairs.length
      ? state.settings.couplePairs
      : buildDefaultCouplePairs();
    var validMemberIds = {};
    MEMBERS.forEach(function (m) { validMemberIds[m.id] = true; });
    var pairedUsed = {};
    var coupleWallets = [];
    var totalInternalOffsetCents = 0;

    rawPairs.forEach(function (p, idx) {
      if (!p || !p.enabled || !Array.isArray(p.members) || p.members.length < 2) return;
      var m1 = p.members[0];
      var m2 = p.members[1];
      if (!m1 || !m2 || m1 === m2 || !validMemberIds[m1] || !validMemberIds[m2]) return;
      if (pairedUsed[m1] || pairedUsed[m2]) return;
      pairedUsed[m1] = true;
      pairedUsed[m2] = true;

      var rep = p.rep === m2 ? m2 : m1;
      var n1 = netCents[m1] || 0;
      var n2 = netCents[m2] || 0;
      var offset = ((n1 > 1 && n2 < -1) || (n1 < -1 && n2 > 1))
        ? Math.min(Math.abs(n1), Math.abs(n2))
        : 0;
      totalInternalOffsetCents += offset;

      var mem1 = getMember(m1);
      var mem2 = getMember(m2);
      coupleWallets.push({
        id: p.id || ('cp' + (idx + 1)),
        isCouple: true,
        members: [m1, m2],
        rep: rep,
        label: m1 + ' & ' + m2,
        iconLabel: mem1.icon + ' ' + m1 + ' & ' + mem2.icon + ' ' + m2,
        paidCents: (paidCents[m1] || 0) + (paidCents[m2] || 0),
        owedCents: (owedCents[m1] || 0) + (owedCents[m2] || 0),
        netCents: n1 + n2,
        internalOffsetCents: offset
      });
    });

    MEMBERS.forEach(function (m) {
      if (!pairedUsed[m.id]) {
        coupleWallets.push({
          id: 'solo_' + m.id,
          isCouple: false,
          members: [m.id],
          rep: m.id,
          label: m.name,
          iconLabel: m.icon + ' ' + m.name,
          paidCents: paidCents[m.id],
          owedCents: owedCents[m.id],
          netCents: netCents[m.id],
          internalOffsetCents: 0
        });
      }
    });

    var coupleTransfers = solveEntityTransfers(coupleWallets);
    var activeTransfers = state.settings.coupleMode ? coupleTransfers : individualTransfers;

    return {
      activeExpenses: activeExpenses,
      activeSettlements: activeSettlements,
      totalHkdCents: totalHkdCents,
      totalJpy: totalJpy,
      taxFreeCount: taxFreeCount,
      taxFreeJpy: taxFreeJpy,
      paidCents: paidCents,
      owedCents: owedCents,
      settledOutCents: settledOutCents,
      settledInCents: settledInCents,
      netCents: netCents,
      byCategoryCents: byCategoryCents,
      byDayCents: byDayCents,
      individualTransfers: individualTransfers,
      coupleWallets: coupleWallets,
      coupleTransfers: coupleTransfers,
      totalInternalOffsetCents: totalInternalOffsetCents,
      transfers: activeTransfers
    };
  }

  /* ==================== FORMATTING HELPERS ==================== */

  function formatInt(n) {
    return Math.round(Number(n || 0)).toLocaleString('en-US');
  }

  function formatHkdCents(cents, showSign) {
    var val = Number(cents || 0) / 100;
    var absStr = 'HK$' + Math.abs(val).toLocaleString('en-US', {
      minimumFractionDigits: Math.abs(cents) % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
    if (!showSign) return (val < 0 ? '-' : '') + absStr;
    if (cents > 1) return '+' + absStr;
    if (cents < -1) return '-' + absStr;
    return 'HK$0';
  }

  function getMember(id) {
    for (var i = 0; i < MEMBERS.length; i++) {
      if (MEMBERS[i].id === id) return MEMBERS[i];
    }
    return { id: id, name: id, icon: '❄️', color: '#0284C7', soft: '#E0F2FE' };
  }

  function getCategory(id) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i];
    }
    return CATEGORIES[0];
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    var box = document.getElementById('toastBox');
    if (!box) return;
    box.textContent = msg;
    box.style.display = 'inline-flex';
    clearTimeout(box._timer);
    box._timer = setTimeout(function () {
      box.style.display = 'none';
    }, 2800);
  }

  /* ==================== WEB AUDIO JAPANESE WINTER CHIMES ==================== */

  var audioCtx = null;
  function playChime(kind) {
    if (!state.settings.soundOn) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      var now = audioCtx.currentTime;
      var notes = [783.99, 1046.5, 1318.5]; // G5 C6 E6
      if (kind === 'hanamaru') notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      else if (kind === 'suzu') notes = [1046.5, 1174.66, 1567.98];
      else if (kind === 'onsen') notes = [440, 587.33, 659.25, 880];
      else if (kind === 'clap') notes = [659.25, 880, 1046.5];

      notes.forEach(function (freq, i) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.075);
        gain.gain.setValueAtTime(0.001, now + i * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.075 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.42);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.075);
        osc.stop(now + i * 0.075 + 0.45);
      });
    } catch (e) {
      // Ignore autoplay restrictions
    }
  }

  /* ==================== POWDER SNOW CANVAS ==================== */

  var snowAnimId = null;
  var snowflakes = [];

  function initSnowCanvas() {
    var canvas = document.getElementById('snowCanvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    snowflakes = [];
    for (var i = 0; i < 46; i++) {
      snowflakes.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: 1.8 + Math.random() * 3.4,
        vy: 0.35 + Math.random() * 0.75,
        vx: -0.25 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.45
      });
    }

    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (state.settings.snowOn) {
        for (var j = 0; j < snowflakes.length; j++) {
          var f = snowflakes[j];
          f.phase += 0.015;
          f.y += f.vy;
          f.x += f.vx + Math.sin(f.phase) * 0.25;
          if (f.y > canvas.height + 8) {
            f.y = -8;
            f.x = Math.random() * canvas.width;
          }
          if (f.x > canvas.width + 8) f.x = -8;
          if (f.x < -8) f.x = canvas.width + 8;

          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(186, 226, 253, ' + f.alpha.toFixed(2) + ')';
          ctx.fill();
        }
      }
      snowAnimId = requestAnimationFrame(step);
    }
    if (snowAnimId) cancelAnimationFrame(snowAnimId);
    step();
  }

  /* ==================== HERO MASCOT & WARDROBE ==================== */

  function getCurrentCostume() {
    for (var i = 0; i < COSTUMES.length; i++) {
      if (COSTUMES[i].id === state.settings.costume) return COSTUMES[i];
    }
    return COSTUMES[0];
  }

  function renderWardrobe() {
    var bar = document.getElementById('wardrobeBar');
    if (!bar) return;
    var cur = getCurrentCostume();
    var html = '<span class="wardrobe-label">🧣 雪國造型衣櫃：</span>';
    COSTUMES.forEach(function (c) {
      var activeCls = c.id === cur.id ? ' active' : '';
      html += '<button type="button" class="costume-pill' + activeCls + '" onclick="selectCostume(\'' + c.id + '\')">' +
              escapeHtml(c.label) + '</button>';
    });
    bar.innerHTML = html;

    var img = document.getElementById('heroMascotImg');
    if (img && !ui.apngTimer) {
      img.src = cur.img;
    }
    var tag = document.getElementById('heroCostumeTag');
    if (tag) tag.textContent = cur.tag;
  }

  window.selectCostume = function (costumeId) {
    state.settings.costume = costumeId;
    state.settings.updatedAt = Date.now();
    clearTimeout(ui.apngTimer);
    ui.apngTimer = null;
    persistState();
    renderWardrobe();
    var cur = getCurrentCostume();
    document.getElementById('heroSpeechTitle').textContent = cur.cheer;
    playChime('suzu');
  };

  window.pokeMascot = function (ev) {
    var stage = document.getElementById('penguinStage');
    if (stage) {
      var emojis = ['❄️', '⛄', '💮', '✨', '🦀', '🍦'];
      for (var i = 0; i < 6; i++) {
        var sp = document.createElement('span');
        sp.className = 'burst-particle';
        sp.textContent = emojis[i % emojis.length];
        var angle = (Math.PI * 2 * i) / 6;
        var dist = 42 + Math.random() * 24;
        sp.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
        sp.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 14) + 'px');
        sp.style.left = '50%';
        sp.style.top = '48%';
        stage.appendChild(sp);
        setTimeout(function (el) { if (el && el.parentNode) el.parentNode.removeChild(el); }, 880, sp);
      }
    }
    var msg = POKE_CHEERS[Math.floor(Math.random() * POKE_CHEERS.length)];
    document.getElementById('heroSpeechTitle').textContent = msg;
    playChime('suzu');
  };

  window.playApngCheer = function (apngFile, soundKind, speechLine, btnEl) {
    var img = document.getElementById('heroMascotImg');
    if (img) {
      img.src = 'assets/apng/' + apngFile + '?t=' + Date.now();
    }
    document.getElementById('heroSpeechTitle').textContent = speechLine;
    playChime(soundKind);

    document.querySelectorAll('.apng-chip').forEach(function (b) { b.classList.remove('playing'); });
    if (btnEl) btnEl.classList.add('playing');

    clearTimeout(ui.apngTimer);
    ui.apngTimer = setTimeout(function () {
      ui.apngTimer = null;
      if (btnEl) btnEl.classList.remove('playing');
      var cur = getCurrentCostume();
      if (img) img.src = cur.img;
    }, 3400);
  };

  /* ==================== MAIN RENDER PIPELINE ==================== */

  window.renderAll = function () {
    syncMemberIconsFromSettings();
    var assigneeSel = document.getElementById('newTaskAssigneeSelect');
    if (assigneeSel) {
      var prevVal = assigneeSel.value || '全員';
      var aHtml = '<option value="全員">❄️ 全員 (8人)</option>';
      MEMBERS.forEach(function (m) {
        aHtml += '<option value="' + m.id + '">' + m.icon + ' ' + escapeHtml(m.name) + '</option>';
      });
      assigneeSel.innerHTML = aHtml;
      assigneeSel.value = prevVal;
    }
    var summary = computeLedgerSummary();
    document.getElementById('tripTitleText').textContent = state.settings.tripName || 'SHG Hokkaido 2027';
    document.getElementById('txCountBadge').textContent = summary.activeExpenses.length + ' 筆';
    document.getElementById('inlineRateHint').textContent = getRate().toFixed(2);
    document.getElementById('snowToggleLabel').textContent = '粉雪飄落特效：' + (state.settings.snowOn ? '開' : '關');
    document.getElementById('soundToggleLabel').textContent = '日系冬日鈴音：' + (state.settings.soundOn ? '開' : '關');

    // Demo buttons visibility
    var hasDemo = summary.activeExpenses.some(function (e) { return e.isDemo; });
    var demoLoadBtn = document.getElementById('demoLoadBtn');
    var demoClearBtn = document.getElementById('demoClearBtn');
    if (demoLoadBtn) demoLoadBtn.hidden = summary.activeExpenses.length > 0;
    if (demoClearBtn) demoClearBtn.hidden = !hasDemo;

    renderWardrobe();
    renderSquadBar(summary);
    renderKpis(summary);
    renderCharts(summary);
    renderLedgerTable(summary);
    renderItinerary();
    renderChecklist();
    renderSettleView(summary);
  };

  function renderSquadBar(summary) {
    var bar = document.getElementById('squadBar');
    if (!bar) return;

    var allCls = ui.selectedMember === 'ALL' ? ' active' : '';
    var html = '<button type="button" class="member-chip' + allCls + '" onclick="selectMemberFilter(\'ALL\')">' +
               '<span class="member-avatar">❄️</span>' +
               '<span>全員 (8人)</span>' +
               '</button>';

    MEMBERS.forEach(function (m) {
      var active = ui.selectedMember === m.id ? ' active' : '';
      var bal = summary.netCents[m.id] || 0;
      var dotStyle = 'background:#E8F1FA;color:#475569;';
      var balText = '平手';
      if (bal > 1) {
        dotStyle = active ? 'background:rgba(255,255,255,0.22);color:#FFF;' : 'background:#DCFCE7;color:#047857;';
        balText = formatHkdCents(bal, true);
      } else if (bal < -1) {
        dotStyle = active ? 'background:rgba(255,255,255,0.22);color:#FFF;' : 'background:#FFE4E6;color:#BE123C;';
        balText = formatHkdCents(bal, true);
      } else if (active) {
        dotStyle = 'background:rgba(255,255,255,0.22);color:#FFF;';
      }

      html += '<button type="button" class="member-chip' + active + '" onclick="selectMemberFilter(\'' + m.id + '\')">' +
              '<span class="member-avatar">' + escapeHtml(m.icon) + '</span>' +
              '<span>' + escapeHtml(m.name) + '</span>' +
              '<span class="member-bal-dot" style="' + dotStyle + '">' + balText + '</span>' +
              '</button>';
    });

    html += '<button type="button" class="member-chip" style="border-style:dashed;border-color:#7DD3FC;background:#F0F9FF;color:#0369A1;" onclick="openEmojiPickerModal()" title="8位團友自由揀選或輸入專屬 Emoji">' +
            '<span class="member-avatar">😀</span>' +
            '<span>自選 Emoji</span>' +
            '</button>';

    bar.innerHTML = html;
  }

  window.selectMemberFilter = function (memberId) {
    if (ui.selectedMember === memberId && memberId !== 'ALL') {
      ui.selectedMember = 'ALL';
    } else {
      ui.selectedMember = memberId;
    }
    renderAll();
  };

  function renderKpis(summary) {
    var budgetCents = Math.max(100000, Math.round(Number(state.settings.budgetHkd || 48000) * 100));
    var rate = getRate();

    if (ui.selectedMember === 'ALL') {
      document.getElementById('kpi1Label').textContent = '❄️ 全團總開支';
      document.getElementById('kpi1Val').textContent = formatHkdCents(summary.totalHkdCents);
      var perPersonCents = Math.round(summary.totalHkdCents / MEMBERS.length);
      document.getElementById('kpi1Sub').textContent =
        '¥' + formatInt(summary.totalJpy) + ' · 人均 ' + formatHkdCents(perPersonCents);
      var pct = Math.min(100, Math.round((summary.totalHkdCents / budgetCents) * 100));
      document.getElementById('kpi1Bar').style.width = pct + '%';

      var isCoupleOn = !!state.settings.coupleMode;
      var kpiCoupleBtn = document.getElementById('kpiCoupleQuickBtn');
      if (kpiCoupleBtn) {
        kpiCoupleBtn.style.background = isCoupleOn ? 'linear-gradient(135deg,#EC4899,#DB2777)' : '#FFFFFF';
        kpiCoupleBtn.style.color = isCoupleOn ? '#FFFFFF' : 'var(--ink)';
        kpiCoupleBtn.style.borderColor = isCoupleOn ? 'transparent' : 'var(--line)';
        kpiCoupleBtn.textContent = isCoupleOn ? '💑 情侶合併中' : '💑 情侶合併';
      }

      document.getElementById('kpi2Label').textContent = isCoupleOn ? '💑 情侶合併清數' : '⚖️ 8人清數狀態';
      if (summary.transfers.length === 0) {
        document.getElementById('kpi2Val').textContent = '全部平手';
        document.getElementById('kpi2Sub').textContent = summary.activeExpenses.length ? '所有帳項已清數完畢 💮' : '未有待清轉帳';
        document.getElementById('kpi2Bar').style.width = '100%';
      } else {
        document.getElementById('kpi2Val').textContent = '只需 ' + summary.transfers.length + ' 筆轉帳';
        var topT = summary.transfers[0];
        document.getElementById('kpi2Sub').textContent =
          (topT.fromLabel || topT.from) + ' → ' + (topT.toLabel || topT.to) + ' (' + topT.hkdFormatted + ') 等';
        document.getElementById('kpi2Bar').style.width = Math.max(20, 100 - summary.transfers.length * 10) + '%';
      }
    } else {
      var m = getMember(ui.selectedMember);
      var myOwed = summary.owedCents[m.id] || 0;
      var myPaid = summary.paidCents[m.id] || 0;
      var myNet = summary.netCents[m.id] || 0;
      var perPersonBudget = Math.round(budgetCents / MEMBERS.length);

      document.getElementById('kpi1Label').textContent = m.icon + ' ' + m.name + ' 個人應攤分';
      document.getElementById('kpi1Val').textContent = formatHkdCents(myOwed);
      document.getElementById('kpi1Sub').textContent = '已先墊支 ' + formatHkdCents(myPaid);
      document.getElementById('kpi1Bar').style.width = Math.min(100, Math.round((myOwed / perPersonBudget) * 100)) + '%';

      document.getElementById('kpi2Label').textContent = '⚖️ ' + m.name + ' 淨結餘';
      document.getElementById('kpi2Val').textContent = formatHkdCents(myNet, true);
      document.getElementById('kpi2Sub').textContent =
        myNet > 1 ? '團友應退回俾 ' + m.name : (myNet < -1 ? m.name + ' 應補回俾團友' : '已完全平手');
      document.getElementById('kpi2Bar').style.width = '100%';
    }

    // KPI 3: Rate & Tax-Free
    document.getElementById('kpi3Val').textContent = 'HK$' + rate.toFixed(2);
    var savedJpyEst = Math.round(summary.taxFreeJpy * 0.1);
    document.getElementById('kpi3Sub').textContent =
      '每 100 円 · 免稅 ' + summary.taxFreeCount + ' 筆' + (savedJpyEst > 0 ? ' (約慳 ¥' + formatInt(savedJpyEst) + ')' : '');

    // KPI 4: Itinerary & Tasks Progress
    var activeDays = getActiveItineraryDays();
    var totalStops = 0;
    var doneStops = 0;
    activeDays.forEach(function (d) {
      (d.stops || []).forEach(function (s) {
        totalStops += 1;
        if (s.done) doneStops += 1;
      });
    });
    var activeTasks = state.tasks.filter(function (t) { return !t.deleted; });
    var doneTasks = activeTasks.filter(function (t) { return t.done; }).length;
    var totalItems = totalStops + activeTasks.length;
    var doneItems = doneStops + doneTasks;
    document.getElementById('kpi4Val').textContent = doneItems + ' / ' + totalItems;
    document.getElementById('kpi4Sub').textContent =
      (activeDays.length === 0 ? '行程待你哋隨時新增' : ('行程 ' + doneStops + '/' + totalStops)) +
      ' · 清單 ' + doneTasks + '/' + activeTasks.length;
    document.getElementById('kpi4Bar').style.width = (totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0) + '%';

    // Dynamic Hero Subtitle
    var subEl = document.getElementById('heroSpeechSub');
    if (subEl) {
      if (summary.activeExpenses.length === 0) {
        subEl.textContent = 'Aaron、Gerri、Michael、Rachel、Brose、Pearl、KD、Karen 同行 — 可按「載入北海道 8 人示範帳單」體驗，或直接按下方「快記分帳」開始！';
      } else {
        subEl.textContent = '全團累計 ' + summary.activeExpenses.length + ' 筆消費（共 ¥' + formatInt(summary.totalJpy) + ' / ' +
          formatHkdCents(summary.totalHkdCents) + '），只需 ' + summary.transfers.length + ' 筆轉帳即可清晒 8 人數！';
      }
    }
  }

  /* ==================== CHARTS & CATEGORY BREAKDOWN ==================== */

  window.setChartMode = function (mode) {
    ui.chartMode = mode;
    var mBtn = document.getElementById('chartModeMemberBtn');
    var dBtn = document.getElementById('chartModeDayBtn');
    if (mode === 'member') {
      mBtn.style.background = '#E0F2FE';
      mBtn.style.borderColor = '#38BDF8';
      mBtn.style.color = '#0369A1';
      dBtn.style.background = '#FFFFFF';
      dBtn.style.borderColor = 'var(--line)';
      dBtn.style.color = 'var(--ink)';
    } else {
      dBtn.style.background = '#E0F2FE';
      dBtn.style.borderColor = '#38BDF8';
      dBtn.style.color = '#0369A1';
      mBtn.style.background = '#FFFFFF';
      mBtn.style.borderColor = 'var(--line)';
      mBtn.style.color = 'var(--ink)';
    }
    renderAll();
  };

  function renderCharts(summary) {
    var chartEl = document.getElementById('mainBarChart');
    var titleEl = document.getElementById('barChartTitle');
    if (!chartEl) return;

    if (ui.chartMode === 'member') {
      titleEl.textContent = '8人墊支金額對比 (HK$)';
      var maxPaid = 100;
      MEMBERS.forEach(function (m) {
        if (summary.paidCents[m.id] > maxPaid) maxPaid = summary.paidCents[m.id];
      });
      var html = '';
      MEMBERS.forEach(function (m) {
        var val = summary.paidCents[m.id] || 0;
        var hPct = Math.max(5, Math.round((val / maxPaid) * 74));
        var activeCls = ui.selectedMember === m.id ? ' active' : '';
        html += '<div class="bar-col' + activeCls + '" onclick="selectMemberFilter(\'' + m.id + '\')" title="' +
                escapeHtml(m.name) + ' 已墊支 ' + formatHkdCents(val) + '">' +
                '<div class="bar-amt">' + (val > 0 ? '$' + formatInt(val / 100) : '$0') + '</div>' +
                '<div class="bar-fill" style="height:' + hPct + '%;"></div>' +
                '<div class="bar-lbl">' + m.icon + m.name + '</div>' +
                '</div>';
      });
      chartEl.innerHTML = html;
    } else {
      titleEl.textContent = 'SHG Hokkaido 2027 每日消費趨勢 (HK$)';
      var days = ['行前準備', 'Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7', 'Day 8', 'Day 9'];
      var maxDay = 100;
      days.forEach(function (d) {
        if ((summary.byDayCents[d] || 0) > maxDay) maxDay = summary.byDayCents[d];
      });
      var curDayFilter = document.getElementById('dayFilterSelect').value;
      var dHtml = '';
      days.forEach(function (d) {
        var val = summary.byDayCents[d] || 0;
        var hPct = Math.max(5, Math.round((val / maxDay) * 74));
        var activeCls = curDayFilter === d ? ' active' : '';
        var shortLbl = d === '行前準備' ? '行前' : d;
        dHtml += '<div class="bar-col' + activeCls + '" onclick="toggleDayBarFilter(\'' + d + '\')">' +
                 '<div class="bar-amt">' + (val > 0 ? '$' + formatInt(val / 100) : '$0') + '</div>' +
                 '<div class="bar-fill" style="height:' + hPct + '%;"></div>' +
                 '<div class="bar-lbl">' + shortLbl + '</div>' +
                 '</div>';
      });
      chartEl.innerHTML = dHtml;
    }

    // Category Breakdown
    var catListEl = document.getElementById('categoryBreakdownList');
    var clearCatBtn = document.getElementById('clearCatFilterBtn');
    if (clearCatBtn) clearCatBtn.hidden = ui.selectedCategory === 'ALL';

    var totalCents = Math.max(1, summary.totalHkdCents);
    var cHtml = '';
    CATEGORIES.forEach(function (c) {
      var val = summary.byCategoryCents[c.id] || 0;
      var pct = summary.totalHkdCents > 0 ? Math.round((val / totalCents) * 100) : 0;
      var activeCls = ui.selectedCategory === c.id ? ' active' : '';
      cHtml += '<div class="cat-item' + activeCls + '" onclick="setCategoryFilter(\'' + c.id + '\')">' +
               '<span class="cat-dot" style="background:' + c.color + ';"></span>' +
               '<div class="cat-info">' +
                 '<div class="cat-top">' +
                   '<span>' + escapeHtml(c.name) + '</span>' +
                   '<span>' + formatHkdCents(val) + ' <small style="color:var(--muted);font-weight:700;">(' + pct + '%)</small></span>' +
                 '</div>' +
                 '<div class="cat-track"><div class="cat-bar" style="width:' + pct + '%;background:' + c.color + ';"></div></div>' +
               '</div>' +
               '</div>';
    });
    catListEl.innerHTML = cHtml;
  }

  window.toggleDayBarFilter = function (day) {
    var sel = document.getElementById('dayFilterSelect');
    sel.value = sel.value === day ? 'ALL' : day;
    renderAll();
  };

  window.setCategoryFilter = function (catId) {
    if (ui.selectedCategory === catId && catId !== 'ALL') {
      ui.selectedCategory = 'ALL';
    } else {
      ui.selectedCategory = catId;
    }
    var sel = document.getElementById('catFilterSelect');
    if (sel) sel.value = ui.selectedCategory;
    renderAll();
  };

  window.resetFilters = function () {
    ui.selectedMember = 'ALL';
    ui.selectedCategory = 'ALL';
    document.getElementById('searchInput').value = '';
    document.getElementById('dayFilterSelect').value = 'ALL';
    document.getElementById('catFilterSelect').value = 'ALL';
    renderAll();
  };

  /* ==================== TRANSACTION LEDGER TABLE ==================== */

  function describeSplit(exp, sharesCents) {
    if (exp.splitMode === 'all') {
      return '❄️ 全員 8 人平分';
    }
    if (exp.splitMode === 'subset' && Array.isArray(exp.participants)) {
      if (exp.participants.length === MEMBERS.length) return '❄️ 全員 8 人平分';
      return '👥 ' + exp.participants.join(', ') + ' (' + exp.participants.length + '人)';
    }
    var activeParts = [];
    MEMBERS.forEach(function (m) {
      if ((sharesCents[m.id] || 0) > 0) {
        var w = exp.shares && exp.shares[m.id] ? exp.shares[m.id] : 0;
        activeParts.push(m.name + '(' + w + ')');
      }
    });
    return '⚖️ 自訂：' + activeParts.join(', ');
  }

  function renderLedgerTable(summary) {
    var tbody = document.getElementById('txTableBody');
    if (!tbody) return;

    var q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    var dayF = document.getElementById('dayFilterSelect').value;
    var catF = ui.selectedCategory;
    var memF = ui.selectedMember;

    var filterTags = [];
    if (memF !== 'ALL') filterTags.push('團友：' + memF);
    if (dayF !== 'ALL') filterTags.push(dayF);
    if (catF !== 'ALL') filterTags.push(getCategory(catF).short);
    var pill = document.getElementById('activeFilterPill');
    if (pill) {
      pill.hidden = filterTags.length === 0;
      pill.textContent = filterTags.join(' · ');
    }

    var rows = summary.activeExpenses.filter(function (exp) {
      if (dayF !== 'ALL' && exp.day !== dayF) return false;
      if (catF !== 'ALL' && exp.category !== catF) return false;
      var shares = computeExpenseSharesCents(exp);
      if (memF !== 'ALL') {
        if (exp.payer !== memF && !(shares[memF] > 0)) return false;
      }
      if (q) {
        var hay = ((exp.title || '') + ' ' + (exp.note || '') + ' ' + (exp.payer || '') + ' ' + (exp.day || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (rows.length === 0) {
      tbody.innerHTML =
        '<tr class="tx-empty-row"><td colspan="6" style="text-align:center;padding:30px 14px;color:var(--muted);">' +
          '<div style="font-size:28px;margin-bottom:6px;">❄️</div>' +
          '<div style="font-weight:900;color:#1E3A5F;margin-bottom:4px;">目前未有符合條件嘅北海道旅費紀錄</div>' +
          '<div style="font-size:12px;">可點下方「快記分帳」輸入日圓／港幣，或按上方「✨ 載入北海道 8 人示範帳單」一鍵體驗。</div>' +
        '</td></tr>';
      return;
    }

    var html = '';
    rows.forEach(function (exp) {
      var cat = getCategory(exp.category);
      var payerM = getMember(exp.payer);
      var hkdCents = getExpenseHkdCents(exp);
      var jpyVal = getExpenseJpy(exp);
      var shares = computeExpenseSharesCents(exp);
      var splitText = describeSplit(exp, shares);

      var personalLine = '';
      if (memF !== 'ALL') {
        var myShare = shares[memF] || 0;
        personalLine = '<div style="font-size:11px;color:#EC4899;font-weight:800;margin-top:2px;">' +
                       escapeHtml(memF) + ' 應攤：' + formatHkdCents(myShare) + '</div>';
      }

      var taxBadge = exp.taxFree
        ? ' <span class="pill" style="background:#ECFDF5;color:#059669;border:1px solid #A7F3D0;font-size:10.5px;">免稅 10%</span>'
        : '';
      var demoBadge = exp.isDemo
        ? ' <span class="pill" style="background:#FFFBEB;color:#B45309;font-size:10px;">示範</span>'
        : '';

      var primaryAmt = exp.currency === 'JPY'
        ? '¥' + formatInt(exp.amount)
        : formatHkdCents(hkdCents);
      var secondaryAmt = exp.currency === 'JPY'
        ? '≈ ' + formatHkdCents(hkdCents)
        : '≈ ¥' + formatInt(jpyVal);

      html += '<tr class="tx-item-row">' +
        '<td class="tx-cell-date" style="white-space:nowrap;">' +
          '<div style="font-weight:900;color:#0369A1;">' + escapeHtml(exp.day || 'Day 1') + '</div>' +
          '<div style="font-size:11px;color:var(--muted);">' + escapeHtml(exp.date || '') + '</div>' +
        '</td>' +
        '<td class="tx-cell-main">' +
          '<div style="font-weight:900;color:#1E3A5F;word-break:break-word;">' + escapeHtml(exp.title) + taxBadge + demoBadge + '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;margin-top:3px;flex-wrap:wrap;">' +
            '<span class="pill" style="background:' + cat.soft + ';color:' + cat.color + ';">' + escapeHtml(cat.name) + '</span>' +
            (exp.note ? '<span style="font-size:11.5px;color:var(--muted);word-break:break-word;">' + escapeHtml(exp.note) + '</span>' : '') +
          '</div>' +
        '</td>' +
        '<td class="tx-cell-payer" style="white-space:nowrap;">' +
          '<span class="pill" style="background:' + payerM.soft + ';color:' + payerM.color + ';font-size:12px;">' +
            payerM.icon + ' ' + escapeHtml(payerM.name) + ' 先付' +
          '</span>' +
        '</td>' +
        '<td class="tx-cell-split" style="font-size:12px;color:var(--ink);max-width:220px;">' + escapeHtml(splitText) + '</td>' +
        '<td class="tx-cell-amt" style="text-align:right;white-space:nowrap;">' +
          '<div style="font-weight:900;font-size:14.5px;color:#1E3A5F;">' + primaryAmt + '</div>' +
          '<div style="font-size:11.5px;color:var(--muted);">' + secondaryAmt + '</div>' +
          personalLine +
        '</td>' +
        '<td class="tx-cell-actions" style="text-align:right;white-space:nowrap;">' +
          '<button type="button" class="btn" style="padding:4px 8px;font-size:11.5px;" onclick="openExpenseModal(\'' + exp.id + '\')">✏️</button> ' +
          '<button type="button" class="btn" style="padding:4px 8px;font-size:11.5px;color:#BE123C;" onclick="deleteExpense(\'' + exp.id + '\')">🗑️</button>' +
        '</td>' +
      '</tr>';
    });

    tbody.innerHTML = html;
  }

  /* ==================== ADD / EDIT EXPENSE MODAL ==================== */

  function populateStaticSelects() {
    var catFilter = document.getElementById('catFilterSelect');
    var expCat = document.getElementById('expCatInput');
    if (catFilter && expCat) {
      var filterHtml = '<option value="ALL">🏷️ 全部類別</option>';
      var formHtml = '';
      CATEGORIES.forEach(function (c) {
        filterHtml += '<option value="' + c.id + '">' + escapeHtml(c.name) + '</option>';
        formHtml += '<option value="' + c.id + '">' + escapeHtml(c.name) + '</option>';
      });
      catFilter.innerHTML = filterHtml;
      expCat.innerHTML = formHtml;
    }

    var assigneeSel = document.getElementById('newTaskAssigneeSelect');
    if (assigneeSel) {
      var aHtml = '<option value="全員">❄️ 全員 (8人)</option>';
      MEMBERS.forEach(function (m) {
        aHtml += '<option value="' + m.id + '">' + m.icon + ' ' + escapeHtml(m.name) + '</option>';
      });
      assigneeSel.innerHTML = aHtml;
    }
  }

  function renderPayerChips() {
    var box = document.getElementById('expPayerChips');
    if (!box) return;
    var html = '';
    MEMBERS.forEach(function (m) {
      var selCls = ui.formPayer === m.id ? ' selected' : '';
      html += '<button type="button" class="split-member-btn' + selCls + '" onclick="selectFormPayer(\'' + m.id + '\')">' +
              '<span>' + m.icon + ' ' + escapeHtml(m.name) + '</span>' +
              '<span>' + (ui.formPayer === m.id ? '✓' : '') + '</span>' +
              '</button>';
    });
    box.innerHTML = html;
  }

  window.selectFormPayer = function (memberId) {
    ui.formPayer = memberId;
    renderPayerChips();
  };

  window.setSplitMode = function (mode) {
    ui.formSplitMode = mode;
    ['all', 'subset', 'shares'].forEach(function (k) {
      var btn = document.getElementById(
        k === 'all' ? 'splitModeAllBtn' : (k === 'subset' ? 'splitModeSubsetBtn' : 'splitModeSharesBtn')
      );
      if (btn) {
        if (k === mode) {
          btn.style.background = '#E0F2FE';
          btn.style.borderColor = '#0284C7';
          btn.style.color = '#0369A1';
        } else {
          btn.style.background = '#FFFFFF';
          btn.style.borderColor = 'var(--line)';
          btn.style.color = 'var(--ink)';
        }
      }
    });
    document.getElementById('splitSubsetToolbar').hidden = mode !== 'subset';
    renderSplitParticipantsUI();
    updateExpenseLiveCalc();
  };

  function renderSplitParticipantsUI() {
    var box = document.getElementById('splitParticipantsBox');
    if (!box) return;

    if (ui.formSplitMode === 'all') {
      box.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">' +
        MEMBERS.map(function (m) {
          return '<span class="pill" style="background:' + m.soft + ';color:' + m.color + ';">' + m.icon + ' ' + m.name + '</span>';
        }).join('') +
        '</div>';
      return;
    }

    if (ui.formSplitMode === 'subset') {
      var html = '<div class="split-chips">';
      MEMBERS.forEach(function (m) {
        var on = !!ui.formSubset[m.id];
        html += '<button type="button" class="split-member-btn' + (on ? ' selected' : '') + '" onclick="toggleSubsetMember(\'' + m.id + '\')">' +
                '<span>' + m.icon + ' ' + escapeHtml(m.name) + '</span>' +
                '<span>' + (on ? '✓' : '') + '</span>' +
                '</button>';
      });
      html += '</div>';
      box.innerHTML = html;
      return;
    }

    // Custom shares / exact weight mode
    var sHtml = '<div style="font-size:11.5px;color:var(--muted);margin-bottom:6px;">可填份數（例如 1、2、0）或各人實際消費円數，系統會自動按比例精準分攤總額：</div>';
    sHtml += '<div class="split-chips">';
    MEMBERS.forEach(function (m) {
      var val = ui.formShares[m.id] != null ? ui.formShares[m.id] : 1;
      sHtml += '<div style="border:1.8px solid var(--line);border-radius:12px;padding:6px 8px;background:#FAFDFE;display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
               '<span style="font-size:12px;font-weight:800;">' + m.icon + ' ' + escapeHtml(m.name) + '</span>' +
               '<input type="number" class="inp" min="0" step="0.5" value="' + val + '" ' +
               'style="width:66px;padding:4px 6px;font-size:12.5px;text-align:right;font-weight:800;" ' +
               'oninput="updateMemberShareWeight(\'' + m.id + '\', this.value)" />' +
               '</div>';
    });
    sHtml += '</div>';
    box.innerHTML = sHtml;
  }

  window.toggleSubsetMember = function (memberId) {
    ui.formSubset[memberId] = !ui.formSubset[memberId];
    renderSplitParticipantsUI();
    updateExpenseLiveCalc();
  };

  window.selectAllParticipants = function (flag) {
    MEMBERS.forEach(function (m) { ui.formSubset[m.id] = flag; });
    renderSplitParticipantsUI();
    updateExpenseLiveCalc();
  };

  window.updateMemberShareWeight = function (memberId, val) {
    ui.formShares[memberId] = Math.max(0, Number(val || 0));
    updateExpenseLiveCalc();
  };

  window.bumpExpAmount = function (delta) {
    var inp = document.getElementById('expAmountInput');
    var cur = Number(inp.value || 0);
    inp.value = Math.max(0, cur + delta);
    updateExpenseLiveCalc();
  };

  window.updateExpenseLiveCalc = function () {
    var cur = document.getElementById('expCurrencyInput').value;
    var amt = Number(document.getElementById('expAmountInput').value || 0);
    var rate = getRate();
    var hkdCents = cur === 'HKD' ? Math.round(amt * 100) : Math.round(amt * (rate / 100) * 100);
    var jpyVal = cur === 'JPY' ? Math.round(amt) : Math.round(amt / (rate / 100));

    var previewEl = document.getElementById('expConvertedPreview');
    if (previewEl) {
      previewEl.textContent = cur === 'JPY'
        ? '≈ ' + formatHkdCents(hkdCents)
        : '≈ ¥' + formatInt(jpyVal);
    }

    var summaryBox = document.getElementById('splitPerPersonSummary');
    if (!summaryBox) return;

    if (ui.formSplitMode === 'all') {
      var perCents = Math.round(hkdCents / MEMBERS.length);
      var perJpy = Math.round(jpyVal / MEMBERS.length);
      summaryBox.textContent = '❄️ 全員 8 人平分 · 每人 ' + formatHkdCents(perCents) + ' (≈ ¥' + formatInt(perJpy) + ')';
    } else if (ui.formSplitMode === 'subset') {
      var chosen = MEMBERS.filter(function (m) { return ui.formSubset[m.id]; });
      if (chosen.length === 0) {
        summaryBox.textContent = '⚠️ 請至少揀選 1 位參與分攤嘅團友';
      } else {
        var subCents = Math.round(hkdCents / chosen.length);
        var subJpy = Math.round(jpyVal / chosen.length);
        summaryBox.textContent = '👥 已揀 ' + chosen.length + ' 人平分 · 每人 ' + formatHkdCents(subCents) + ' (≈ ¥' + formatInt(subJpy) + ')';
      }
    } else {
      var totalW = 0;
      MEMBERS.forEach(function (m) { totalW += Math.max(0, Number(ui.formShares[m.id] || 0)); });
      if (totalW <= 0) {
        summaryBox.textContent = '⚠️ 總份數不能為 0';
      } else {
        var unitCents = Math.round(hkdCents / totalW);
        summaryBox.textContent = '⚖️ 總份數 ' + totalW + ' · 每 1 份 ≈ ' + formatHkdCents(unitCents);
      }
    }
  };

  window.openExpenseModal = function (editId, prefill) {
    var today = new Date().toISOString().slice(0, 10);
    document.getElementById('expIdInput').value = '';
    document.getElementById('expCurrencyInput').value = 'JPY';
    document.getElementById('expAmountInput').value = '';
    document.getElementById('expTitleInput').value = '';
    document.getElementById('expTaxFreeInput').checked = false;
    document.getElementById('expDayInput').value = 'Day 1';
    document.getElementById('expDateInput').value = today;
    document.getElementById('expCatInput').value = 'food';
    document.getElementById('expNoteInput').value = '';

    ui.formPayer = ui.selectedMember !== 'ALL' ? ui.selectedMember : 'Aaron';
    MEMBERS.forEach(function (m) {
      ui.formSubset[m.id] = true;
      ui.formShares[m.id] = 1;
    });

    if (editId) {
      var found = state.expenses.find(function (e) { return e.id === editId; });
      if (found) {
        document.getElementById('expenseModalTitle').textContent = '✏️ 修改旅費分帳';
        document.getElementById('expIdInput').value = found.id;
        document.getElementById('expCurrencyInput').value = found.currency || 'JPY';
        document.getElementById('expAmountInput').value = found.amount;
        document.getElementById('expTitleInput').value = found.title || '';
        document.getElementById('expTaxFreeInput').checked = !!found.taxFree;
        document.getElementById('expDayInput').value = found.day || 'Day 1';
        document.getElementById('expDateInput').value = found.date || today;
        document.getElementById('expCatInput').value = found.category || 'food';
        document.getElementById('expNoteInput').value = found.note || '';
        ui.formPayer = found.payer || 'Aaron';
        if (found.splitMode === 'subset' && Array.isArray(found.participants)) {
          MEMBERS.forEach(function (m) {
            ui.formSubset[m.id] = found.participants.indexOf(m.id) !== -1;
          });
          setSplitMode('subset');
        } else if (found.splitMode === 'shares' && found.shares) {
          MEMBERS.forEach(function (m) {
            ui.formShares[m.id] = Number(found.shares[m.id] || 0);
          });
          setSplitMode('shares');
        } else {
          setSplitMode('all');
        }
      }
    } else {
      document.getElementById('expenseModalTitle').textContent = '💴 新增北海道旅費分帳';
      if (prefill) {
        if (prefill.currency) document.getElementById('expCurrencyInput').value = prefill.currency;
        if (prefill.amount) document.getElementById('expAmountInput').value = prefill.amount;
        if (prefill.title) document.getElementById('expTitleInput').value = prefill.title;
        if (prefill.category) document.getElementById('expCatInput').value = prefill.category;
        if (prefill.taxFree != null) document.getElementById('expTaxFreeInput').checked = !!prefill.taxFree;
        if (prefill.note) document.getElementById('expNoteInput').value = prefill.note;
      }
      setSplitMode('all');
    }

    renderPayerChips();
    updateExpenseLiveCalc();
    openModal('expenseModal');
  };

  window.saveExpenseForm = function (ev) {
    ev.preventDefault();
    var amt = Number(document.getElementById('expAmountInput').value || 0);
    var title = (document.getElementById('expTitleInput').value || '').trim();
    if (!(amt > 0) || !title) {
      showToast('請輸入有效金額及項目名稱');
      return;
    }

    var participants = MEMBERS.map(function (m) { return m.id; });
    var sharesObj = null;

    if (ui.formSplitMode === 'subset') {
      participants = MEMBERS.filter(function (m) { return ui.formSubset[m.id]; }).map(function (m) { return m.id; });
      if (participants.length === 0) {
        showToast('請至少揀選 1 位參與分攤嘅團友');
        return;
      }
    } else if (ui.formSplitMode === 'shares') {
      var sumW = 0;
      sharesObj = {};
      MEMBERS.forEach(function (m) {
        var w = Math.max(0, Number(ui.formShares[m.id] || 0));
        sharesObj[m.id] = w;
        sumW += w;
      });
      if (sumW <= 0) {
        showToast('自訂分攤總份數不能為 0');
        return;
      }
    }

    var existingId = document.getElementById('expIdInput').value;
    var now = Date.now();
    var record = {
      id: existingId || ('exp_' + now + '_' + Math.random().toString(36).slice(2, 7)),
      title: title,
      currency: document.getElementById('expCurrencyInput').value,
      amount: amt,
      category: document.getElementById('expCatInput').value,
      day: document.getElementById('expDayInput').value,
      date: document.getElementById('expDateInput').value,
      payer: ui.formPayer,
      splitMode: ui.formSplitMode,
      participants: participants,
      shares: sharesObj,
      taxFree: document.getElementById('expTaxFreeInput').checked,
      note: (document.getElementById('expNoteInput').value || '').trim(),
      deleted: false,
      createdAt: now,
      updatedAt: now
    };

    if (existingId) {
      var idx = state.expenses.findIndex(function (e) { return e.id === existingId; });
      if (idx !== -1) {
        record.createdAt = state.expenses[idx].createdAt || now;
        state.expenses[idx] = record;
      } else {
        state.expenses.push(record);
      }
    } else {
      state.expenses.push(record);
    }

    closeModal('expenseModal');
    persistState();
    renderAll();
    playChime('hanamaru');
    showToast('💮 已儲存分帳：' + record.title);
  };

  window.deleteExpense = function (id) {
    var item = state.expenses.find(function (e) { return e.id === id; });
    if (!item) return;
    item.deleted = true;
    item.updatedAt = Date.now();
    persistState();
    renderAll();
    showToast('🗑️ 已刪除：' + item.title);
  };

  /* ==================== 8-PERSON REALISTIC HOKKAIDO DEMO PACK ==================== */

  window.loadHokkaidoDemo = function () {
    var now = Date.now();
    var demos = [
      {
        id: 'demo_hokkaido_1',
        isDemo: true,
        title: '新千歲機場 4WD 雪胎七人車 × 2 架 (6日租車連全保)',
        currency: 'JPY',
        amount: 148000,
        category: 'transport',
        day: 'Day 1',
        date: '2026-12-20',
        payer: 'KD',
        splitMode: 'all',
        participants: MEMBERS.map(function (m) { return m.id; }),
        taxFree: false,
        note: 'Toyota Alphard / Noah 4WD 雪胎 + HEP 高速公路 Pass',
        createdAt: now - 70000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_2',
        isDemo: true,
        title: '札幌薄野 成吉思汗だるま 炭火烤羊肉 & Sapporo 生啤',
        currency: 'JPY',
        amount: 38400,
        category: 'food',
        day: 'Day 1',
        date: '2026-12-20',
        payer: 'Aaron',
        splitMode: 'all',
        participants: MEMBERS.map(function (m) { return m.id; }),
        taxFree: false,
        note: '8人首晚慶祝大餐',
        createdAt: now - 60000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_3',
        isDemo: true,
        title: '小樽三角市場 活帝王蟹 2 隻 + 海膽三文魚籽丼',
        currency: 'JPY',
        amount: 64000,
        category: 'food',
        day: 'Day 2',
        date: '2026-12-21',
        payer: 'Michael',
        splitMode: 'all',
        participants: MEMBERS.map(function (m) { return m.id; }),
        taxFree: false,
        note: '即揀即蒸活鱈場蟹',
        createdAt: now - 50000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_4',
        isDemo: true,
        title: '小樽 LeTAO 本店下午茶 & 北菓樓夢不思議泡芙',
        currency: 'JPY',
        amount: 11200,
        category: 'izakaya',
        day: 'Day 2',
        date: '2026-12-21',
        payer: 'Pearl',
        splitMode: 'subset',
        participants: ['Gerri', 'Rachel', 'Pearl', 'Karen'],
        taxFree: false,
        note: '女仔甜品組 4 人平分',
        createdAt: now - 40000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_5',
        isDemo: true,
        title: '二世古比羅夫 (Grand Hirafu) 全日纜車券 & 雪板套裝',
        currency: 'JPY',
        amount: 78000,
        category: 'ski',
        day: 'Day 3',
        date: '2026-12-22',
        payer: 'Brose',
        splitMode: 'subset',
        participants: ['Aaron', 'Gerri', 'Michael', 'Brose', 'KD', 'Karen'],
        taxFree: false,
        note: '滑雪組 6 人平分',
        createdAt: now - 30000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_6',
        isDemo: true,
        title: '登別地獄谷溫泉旅館 一泊二食 (和洋室 4 間)',
        currency: 'JPY',
        amount: 224000,
        category: 'stay',
        day: 'Day 4',
        date: '2026-12-23',
        payer: 'Gerri',
        splitMode: 'all',
        participants: MEMBERS.map(function (m) { return m.id; }),
        taxFree: false,
        note: '包露天雪見風呂 + 懷石晚宴 + 入湯稅',
        createdAt: now - 20000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_7',
        isDemo: true,
        title: '狸小路 MEGA 驚安之殿堂 & 札幌大丸百貨合單退稅',
        currency: 'JPY',
        amount: 36000,
        category: 'shopping',
        day: 'Day 5',
        date: '2026-12-24',
        payer: 'Rachel',
        splitMode: 'subset',
        participants: ['Aaron', 'Gerri', 'Rachel', 'Karen'],
        taxFree: true,
        note: '白色戀人 + 六花亭 + 藥妝合單免稅 10%',
        createdAt: now - 10000,
        updatedAt: now
      },
      {
        id: 'demo_hokkaido_8',
        isDemo: true,
        title: '新千歲還車前入滿油 + 一幻鮮蝦拉麵午餐',
        currency: 'JPY',
        amount: 21600,
        category: 'food',
        day: 'Day 6',
        date: '2026-12-25',
        payer: 'Karen',
        splitMode: 'all',
        participants: MEMBERS.map(function (m) { return m.id; }),
        taxFree: false,
        note: '2 架車入油 + 機場拉麵道場',
        createdAt: now - 5000,
        updatedAt: now
      }
    ];

    demos.forEach(function (d) {
      var idx = state.expenses.findIndex(function (e) { return e.id === d.id; });
      if (idx !== -1) state.expenses[idx] = d;
      else state.expenses.push(d);
    });

    persistState();
    renderAll();
    playChime('hanamaru');
    showToast('✨ 已載入 8 筆北海道示範帳單（隨時可按「清空示範數據」歸零）');
  };

  window.clearDemoExpenses = function () {
    var now = Date.now();
    state.expenses.forEach(function (e) {
      if (e.isDemo) {
        e.deleted = true;
        e.updatedAt = now;
      }
    });
    persistState();
    renderAll();
    showToast('🗑️ 已清空示範帳單，帳本已回復 HK$0 乾淨狀態');
  };

  /* ==================== SETTLE-UP & WHATSAPP PAYME/FPS COPY ==================== */

  function renderSettleView(summary) {
    var listEl = document.getElementById('settleTransfersList');
    var gridEl = document.getElementById('memberBalancesGrid');
    var histWrap = document.getElementById('settledHistoryWrap');
    var histList = document.getElementById('settledHistoryList');
    var bannerEl = document.getElementById('coupleSettleBanner');
    var statePill = document.getElementById('coupleModeStatePill');
    var hintEl = document.getElementById('coupleSavingHint');
    var toggleBtn = document.getElementById('coupleToggleMainBtn');
    var toggleLbl = document.getElementById('coupleToggleMainLbl');
    var couplePanel = document.getElementById('coupleWalletsPanel');
    var coupleGrid = document.getElementById('coupleWalletsGrid');
    var titleEl = document.getElementById('settleMainTitle');
    if (!listEl || !gridEl) return;

    var isCouple = !!state.settings.coupleMode;
    var indCnt = summary.individualTransfers.length;
    var cpCnt = summary.coupleTransfers.length;
    var offsetStr = formatHkdCents(summary.totalInternalOffsetCents);

    if (titleEl) {
      titleEl.textContent = isCouple
        ? '💑 情侶合併最少次數清數方案（PayMe / FPS 一鍵複製）'
        : '⚖️ 8人最少次數清數方案（PayMe / FPS 一鍵複製）';
    }
    if (bannerEl) bannerEl.classList.toggle('active', isCouple);
    if (toggleBtn) toggleBtn.classList.toggle('on', isCouple);
    if (toggleLbl) toggleLbl.textContent = isCouple ? '已開啟合併（切換個人）' : '一鍵開啟情侶合併';
    if (statePill) {
      statePill.textContent = isCouple ? '✅ 已開啟（按情侶銀包合併）' : '未開啟（按個人獨立計）';
      statePill.style.background = isCouple ? '#DCFCE7' : '#FCE7F3';
      statePill.style.color = isCouple ? '#047857' : '#BE185D';
    }
    if (hintEl) {
      if (summary.activeExpenses.length === 0) {
        hintEl.textContent = '預設配對：Aaron & Gerri · Michael & Rachel · Brose & Pearl · KD & Karen（可按「配對設定」自由調整）。';
      } else if (isCouple) {
        hintEl.textContent = '✨ 已將 ' + indCnt + ' 筆個人轉帳壓縮至 ' + cpCnt + ' 筆情侶轉帳！情侶內部已自動對沖免過數共 ' + offsetStr + '。';
      } else {
        hintEl.textContent = '💡 開啟後可將目前 ' + indCnt + ' 筆個人轉帳減至 ' + cpCnt + ' 筆（自動對沖情侶內部互欠共 ' + offsetStr + '）！';
      }
    }

    if (summary.transfers.length === 0) {
      listEl.innerHTML =
        '<div class="transfer-card done" style="grid-column:1 / -1;justify-content:center;padding:22px;">' +
          '<div style="text-align:center;">' +
            '<div style="font-size:28px;margin-bottom:4px;">💮</div>' +
            '<div style="font-weight:900;font-size:15px;color:#065F46;">' +
              (isCouple ? '各組情侶銀包目前帳目完全平手，無需任何轉帳！' : '8 位團友目前帳目完全平手，無需任何轉帳！') +
            '</div>' +
          '</div>' +
        '</div>';
    } else {
      var tHtml = '';
      summary.transfers.forEach(function (tr) {
        var fromM = getMember(tr.from);
        var toM = getMember(tr.to);
        var fromDisplay = isCouple ? escapeHtml(tr.fromIconLabel) : (fromM.icon + ' ' + escapeHtml(fromM.name));
        var toDisplay = isCouple ? escapeHtml(tr.toIconLabel) : (toM.icon + ' ' + escapeHtml(toM.name));
        var repSubLine = '';
        if (isCouple && (tr.fromIsCouple || tr.toIsCouple)) {
          repSubLine = '<div style="font-size:11.5px;color:#0369A1;font-weight:800;margin-top:3px;">' +
            '💳 實際過數：由 <strong>' + escapeHtml(tr.from) + '</strong> PayMe / FPS 俾 <strong>' + escapeHtml(tr.to) + '</strong>' +
          '</div>';
        }
        var noteArg = isCouple ? (tr.fromLabel + ' ➔ ' + tr.toLabel) : '';

        tHtml += '<div class="transfer-card" style="' + (isCouple ? 'border-color:#F9A8D4;background:linear-gradient(135deg,#FFF8FB,#FFFFFF);' : '') + '">' +
          '<div>' +
            '<div style="font-size:13.5px;font-weight:900;color:#1E3A5F;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<span>' + fromDisplay + '</span>' +
              '<span style="color:' + (isCouple ? '#DB2777' : '#0284C7') + ';">➔ 過數俾 ➔</span>' +
              '<span>' + toDisplay + '</span>' +
            '</div>' +
            repSubLine +
            '<div style="margin-top:4px;">' +
              '<span style="font-size:18px;font-weight:900;color:#EC4899;">' + tr.hkdFormatted + '</span>' +
              '<span style="font-size:12px;color:var(--muted);margin-left:6px;">(約 ' + tr.jpyFormatted + ')</span>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-primary" style="white-space:nowrap;" ' +
            'onclick="markTransferSettled(\'' + tr.from + '\', \'' + tr.to + '\', ' + tr.hkdCents + ', ' + tr.jpyAmount + ', \'' + escapeHtml(noteArg) + '\')">' +
            '✅ 標記已過數' +
          '</button>' +
        '</div>';
      });
      listEl.innerHTML = tHtml;
    }

    // Couple Wallets Breakdown Panel
    if (couplePanel && coupleGrid) {
      couplePanel.hidden = !isCouple;
      if (isCouple) {
        coupleGrid.innerHTML = summary.coupleWallets.map(function (w) {
          var net = w.netCents || 0;
          var badgeBg = net > 1 ? '#DCFCE7' : (net < -1 ? '#FFE4E6' : '#F1F5F9');
          var badgeCol = net > 1 ? '#047857' : (net < -1 ? '#BE123C' : '#475569');
          var statusLbl = net > 1 ? '合併應收 ' + formatHkdCents(net, true) : (net < -1 ? '合併應付 ' + formatHkdCents(net, true) : '已平手 HK$0');

          var indivParts = w.members.map(function (mid) {
            var mObj = getMember(mid);
            return mObj.icon + ' ' + mObj.name + ' ' + formatHkdCents(summary.netCents[mid] || 0, true);
          }).join(' ｜ ');

          var offsetLine = w.internalOffsetCents > 1
            ? '<div style="margin-top:6px;font-size:11.5px;font-weight:800;color:#059669;">✨ 情侶內部已自動對沖免互轉：' + formatHkdCents(w.internalOffsetCents) + '</div>'
            : '';

          var repSwitcher = w.isCouple
            ? '<button type="button" class="rep-chip-btn" onclick="cycleCoupleRep(\'' + w.id + '\')" title="點擊切換代表收付人">💳 代表收付：' + escapeHtml(w.rep) + ' ⇄</button>'
            : '<span class="pill" style="background:#F1F5F9;color:#475569;font-size:11px;">個人獨立</span>';

          return '<div class="couple-wallet-card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
              '<span style="font-weight:900;font-size:14.5px;color:#1E3A5F;">' + w.iconLabel + '</span>' +
              '<span class="pill" style="background:' + badgeBg + ';color:' + badgeCol + ';">' + statusLbl + '</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:7px;">' +
              repSwitcher +
              '<span style="font-size:11.5px;color:var(--muted);">合共墊支 ' + formatHkdCents(w.paidCents) + ' · 合共攤分 ' + formatHkdCents(w.owedCents) + '</span>' +
            '</div>' +
            '<div style="font-size:11.5px;color:var(--ink);background:#FDF2F8;border-radius:10px;padding:5px 9px;font-weight:700;">' +
              '各自原結餘：' + indivParts +
            '</div>' +
            offsetLine +
          '</div>';
        }).join('');
      }
    }

    // Recorded settlements history
    if (summary.activeSettlements.length > 0) {
      histWrap.hidden = false;
      histList.innerHTML = summary.activeSettlements.map(function (s) {
        var coupleTag = s.coupleNote ? ' <span style="color:#BE185D;font-size:11.5px;">(💑 ' + escapeHtml(s.coupleNote) + ')</span>' : '';
        return '<div style="display:flex;align-items:center;justify-content:space-between;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:7px 12px;font-size:12.5px;">' +
          '<span>✅ <strong>' + escapeHtml(s.from) + '</strong> 已過數 <strong>' + formatHkdCents(s.hkdCents) + '</strong> 俾 <strong>' + escapeHtml(s.to) + '</strong>' + coupleTag + '</span>' +
          '<button type="button" class="btn" style="padding:2px 8px;font-size:11px;" onclick="undoSettlement(\'' + s.id + '\')">撤銷</button>' +
        '</div>';
      }).join('');
    } else {
      histWrap.hidden = true;
    }

    // 8 Member Balance Cards
    var mHtml = '';
    MEMBERS.forEach(function (m) {
      var paid = summary.paidCents[m.id] || 0;
      var owed = summary.owedCents[m.id] || 0;
      var net = summary.netCents[m.id] || 0;
      var badgeBg = net > 1 ? '#DCFCE7' : (net < -1 ? '#FFE4E6' : '#F1F5F9');
      var badgeCol = net > 1 ? '#047857' : (net < -1 ? '#BE123C' : '#475569');
      var statusLbl = net > 1 ? '應收回 ' + formatHkdCents(net, true) : (net < -1 ? '應補回 ' + formatHkdCents(net, true) : '已平手 HK$0');

      mHtml += '<div style="background:#FAFDFE;border:2px solid var(--line);border-radius:16px;padding:13px 15px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
          '<span style="font-weight:900;font-size:14.5px;color:#1E3A5F;">' + m.icon + ' ' + escapeHtml(m.name) + '</span>' +
          '<span class="pill" style="background:' + badgeBg + ';color:' + badgeCol + ';">' + statusLbl + '</span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);">' +
          '<span>先付墊支：<strong>' + formatHkdCents(paid) + '</strong></span>' +
          '<span>個人攤分：<strong>' + formatHkdCents(owed) + '</strong></span>' +
        '</div>' +
      '</div>';
    });
    gridEl.innerHTML = mHtml;
  }

  window.toggleCoupleSettlementMode = function () {
    state.settings.coupleMode = !state.settings.coupleMode;
    if (!Array.isArray(state.settings.couplePairs) || !state.settings.couplePairs.length) {
      state.settings.couplePairs = buildDefaultCouplePairs();
    }
    state.settings.updatedAt = Date.now();
    persistState();
    renderAll();
    playChime(state.settings.coupleMode ? 'hanamaru' : 'suzu');
    var summary = computeLedgerSummary();
    if (state.settings.coupleMode) {
      showToast('💑 已開啟情侶合併結算（只需 ' + summary.transfers.length + ' 筆轉帳）');
    } else {
      showToast('⚖️ 已切換回 8 人個人獨立結算');
    }
  };

  window.cycleCoupleRep = function (pairId) {
    var pairs = Array.isArray(state.settings.couplePairs) ? state.settings.couplePairs : buildDefaultCouplePairs();
    var target = pairs.find(function (p) { return p.id === pairId; });
    if (!target || !Array.isArray(target.members) || target.members.length < 2) return;
    target.rep = target.rep === target.members[0] ? target.members[1] : target.members[0];
    state.settings.couplePairs = pairs;
    state.settings.updatedAt = Date.now();
    persistState();
    renderAll();
    playChime('suzu');
    showToast('💳 已切換由 ' + target.rep + ' 代表收發 PayMe / FPS');
  };

  window.openCoupleConfigModal = function () {
    var pairs = Array.isArray(state.settings.couplePairs) && state.settings.couplePairs.length
      ? JSON.parse(JSON.stringify(state.settings.couplePairs))
      : buildDefaultCouplePairs();
    while (pairs.length < 4) {
      pairs.push({ id: 'cp' + (pairs.length + 1), members: ['Aaron', 'Gerri'], rep: 'Aaron', enabled: false });
    }
    renderCoupleEditorRows(pairs);
    openModal('coupleConfigModal');
  };

  function renderCoupleEditorRows(pairs) {
    var box = document.getElementById('couplePairsEditorBox');
    if (!box) return;
    var memberOpts = function (selectedId) {
      return MEMBERS.map(function (m) {
        return '<option value="' + m.id + '"' + (m.id === selectedId ? ' selected' : '') + '>' + m.icon + ' ' + escapeHtml(m.name) + '</option>';
      }).join('');
    };

    box.innerHTML = pairs.map(function (p, idx) {
      var m1 = (p.members && p.members[0]) || MEMBERS[idx * 2 % MEMBERS.length].id;
      var m2 = (p.members && p.members[1]) || MEMBERS[(idx * 2 + 1) % MEMBERS.length].id;
      var rep = p.rep === m2 ? m2 : m1;
      return '<div class="couple-edit-row" data-idx="' + idx + '" style="border:1.8px solid #FBCFE8;background:#FFF9FC;border-radius:15px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
        '<label style="display:inline-flex;align-items:center;gap:6px;font-weight:900;font-size:13px;color:#9D174D;min-width:92px;cursor:pointer;">' +
          '<input type="checkbox" class="cp-en" ' + (p.enabled ? 'checked' : '') + ' />' +
          '<span>💑 第 ' + (idx + 1) + ' 對</span>' +
        '</label>' +
        '<select class="sel cp-m1" style="padding:5px 8px;font-size:12.5px;" onchange="syncCoupleRepSelect(' + idx + ')">' + memberOpts(m1) + '</select>' +
        '<span style="font-weight:900;color:#EC4899;">&amp;</span>' +
        '<select class="sel cp-m2" style="padding:5px 8px;font-size:12.5px;" onchange="syncCoupleRepSelect(' + idx + ')">' + memberOpts(m2) + '</select>' +
        '<div style="display:flex;align-items:center;gap:5px;margin-left:auto;">' +
          '<span style="font-size:11.5px;color:var(--muted);font-weight:800;">代表收付：</span>' +
          '<select class="sel cp-rep" style="padding:5px 8px;font-size:12px;font-weight:800;">' +
            '<option value="' + m1 + '"' + (rep === m1 ? ' selected' : '') + '>' + escapeHtml(m1) + '</option>' +
            '<option value="' + m2 + '"' + (rep === m2 ? ' selected' : '') + '>' + escapeHtml(m2) + '</option>' +
          '</select>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  window.syncCoupleRepSelect = function (idx) {
    var row = document.querySelector('.couple-edit-row[data-idx="' + idx + '"]');
    if (!row) return;
    var m1 = row.querySelector('.cp-m1').value;
    var m2 = row.querySelector('.cp-m2').value;
    var repSel = row.querySelector('.cp-rep');
    var cur = repSel.value;
    repSel.innerHTML =
      '<option value="' + m1 + '">' + escapeHtml(m1) + '</option>' +
      (m2 !== m1 ? '<option value="' + m2 + '">' + escapeHtml(m2) + '</option>' : '');
    repSel.value = (cur === m2) ? m2 : m1;
  };

  window.resetDefaultCouplePairs = function () {
    renderCoupleEditorRows(buildDefaultCouplePairs());
    showToast('🔄 已填入預設 4 對配對，按「儲存配對」生效');
  };

  window.saveCoupleConfigModal = function () {
    var rows = document.querySelectorAll('.couple-edit-row');
    var used = {};
    var nextPairs = [];

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var en = r.querySelector('.cp-en').checked;
      var m1 = r.querySelector('.cp-m1').value;
      var m2 = r.querySelector('.cp-m2').value;
      var rep = r.querySelector('.cp-rep').value;

      if (en) {
        if (m1 === m2) {
          showToast('⚠️ 第 ' + (i + 1) + ' 對不能揀同一個人兩次');
          return;
        }
        if (used[m1] || used[m2]) {
          showToast('⚠️ 每位團友只能歸入一組情侶銀包（重複：' + (used[m1] ? m1 : m2) + '）');
          return;
        }
        used[m1] = true;
        used[m2] = true;
      }

      nextPairs.push({
        id: 'cp' + (i + 1),
        enabled: en,
        members: [m1, m2],
        rep: rep === m2 ? m2 : m1
      });
    }

    state.settings.couplePairs = nextPairs;
    state.settings.coupleMode = true;
    state.settings.updatedAt = Date.now();
    closeModal('coupleConfigModal');
    persistState();
    renderAll();
    playChime('hanamaru');
    showToast('💑 已儲存情侶配對並開啟合併結算！');
  };

  window.markTransferSettled = function (fromId, toId, hkdCents, jpyAmount, coupleNote) {
    var now = Date.now();
    state.settlements.push({
      id: 'settle_' + now + '_' + Math.random().toString(36).slice(2, 6),
      from: fromId,
      to: toId,
      hkdCents: hkdCents,
      jpyAmount: jpyAmount,
      coupleNote: coupleNote || '',
      deleted: false,
      createdAt: now,
      updatedAt: now
    });
    persistState();
    renderAll();
    playChime('hanamaru');
    showToast('✅ 已記錄 ' + fromId + ' 過數 ' + formatHkdCents(hkdCents) + ' 俾 ' + toId);
  };

  window.undoSettlement = function (id) {
    var s = state.settlements.find(function (x) { return x.id === id; });
    if (!s) return;
    s.deleted = true;
    s.updatedAt = Date.now();
    persistState();
    renderAll();
    showToast('已撤銷該筆清數紀錄');
  };

  window.copyWhatsAppSettlement = function () {
    var summary = computeLedgerSummary();
    var isCouple = !!state.settings.coupleMode;
    var lines = [
      '❄️ *' + (state.settings.tripName || 'SHG Hokkaido 2027') + (isCouple ? ' — 💑 情侶合併清數總結*' : ' — 8人清數總結*'),
      '💴 總開支：¥' + formatInt(summary.totalJpy) + '（折合 ' + formatHkdCents(summary.totalHkdCents) + '）',
      '📈 結算匯率：每 100 円 = HK$' + getRate().toFixed(2),
      '──────────────────'
    ];
    if (summary.transfers.length === 0) {
      lines.push('💮 全團帳目已全部平手！');
    } else if (isCouple) {
      lines.push('💑 *情侶合併 PayMe / FPS 過數清單（只需 ' + summary.transfers.length + ' 筆，內部互欠已自動對沖）：*');
      summary.transfers.forEach(function (t, i) {
        var fromStr = t.fromIsCouple ? ('*' + t.fromLabel + '*（由 ' + t.from + ' 過數）') : ('*' + t.from + '*');
        var toStr = t.toIsCouple ? ('*' + t.toLabel + '*（過俾 ' + t.to + '）') : ('*' + t.to + '*');
        lines.push((i + 1) + '. ' + fromStr + ' ➔ ' + toStr + '：*' + t.hkdFormatted + '* (約 ' + t.jpyFormatted + ')');
      });
      lines.push('──────────────────');
      lines.push('💑 *各組合併銀包小計：*');
      summary.coupleWallets.forEach(function (w) {
        lines.push(w.iconLabel + '：合共攤分 ' + formatHkdCents(w.owedCents) + '｜合共墊支 ' + formatHkdCents(w.paidCents) + '｜淨結餘 ' + formatHkdCents(w.netCents, true));
      });
    } else {
      lines.push('⚖️ *最少次數 PayMe / FPS 過數清單（共 ' + summary.transfers.length + ' 筆）：*');
      summary.transfers.forEach(function (t, i) {
        lines.push((i + 1) + '. *' + t.from + '* ➔ *' + t.to + '*：*' + t.hkdFormatted + '* (約 ' + t.jpyFormatted + ')');
      });
    }
    lines.push('──────────────────');
    lines.push('👥 *8人各自應攤分明細：*');
    MEMBERS.forEach(function (m) {
      lines.push(m.icon + ' ' + m.name + '：攤分 ' + formatHkdCents(summary.owedCents[m.id]) + '｜墊支 ' + formatHkdCents(summary.paidCents[m.id]));
    });

    var text = lines.join('\n');
    copyTextToClipboard(text, '📋 已複製 WhatsApp ' + (isCouple ? '情侶合併' : '8人') + '清數清單！');
  };

  /* ==================== 8-MEMBER CUSTOM EMOJI PICKER ==================== */

  var emojiModalDraft = {};
  var emojiModalSelectedMember = 'Aaron';

  window.openEmojiPickerModal = function (preselectId) {
    syncMemberIconsFromSettings();
    emojiModalDraft = {};
    MEMBERS.forEach(function (m) {
      emojiModalDraft[m.id] = m.icon;
    });
    emojiModalSelectedMember = preselectId || (ui.selectedMember !== 'ALL' ? ui.selectedMember : 'Aaron');
    renderEmojiModalUI();
    openModal('emojiModal');
  };

  function renderEmojiModalUI() {
    var cardsBox = document.getElementById('emojiMemberCardsGrid');
    var paletteBox = document.getElementById('memberEmojiPaletteGrid');
    var targetLbl = document.getElementById('emojiPaletteTargetLabel');
    if (!cardsBox || !paletteBox) return;

    if (targetLbl) {
      targetLbl.textContent = '👇 點選下方 Emoji 套用至：' + emojiModalSelectedMember + '（亦可在右方格仔直接用鍵盤打任何 Emoji）';
    }

    cardsBox.innerHTML = MEMBERS.map(function (m) {
      var isAct = emojiModalSelectedMember === m.id;
      var curEmoji = emojiModalDraft[m.id] || m.defaultIcon;
      return '<div class="emoji-member-card' + (isAct ? ' active' : '') + '" data-member-id="' + m.id + '" onclick="selectEmojiTargetMember(\'' + m.id + '\')">' +
        '<span style="font-weight:900;font-size:13px;color:#1E3A5F;">' + escapeHtml(m.name) + '</span>' +
        '<input type="text" class="inp" data-emoji-inp="' + m.id + '" value="' + escapeHtml(curEmoji) + '" maxlength="8" ' +
          'aria-label="' + escapeHtml(m.name) + ' Emoji" ' +
          'style="width:52px;padding:3px 4px;text-align:center;font-size:19px;background:#FFF;" ' +
          'onclick="event.stopPropagation()" ' +
          'onfocus="focusEmojiMemberInput(\'' + m.id + '\', this)" ' +
          'oninput="typeCustomMemberEmoji(\'' + m.id + '\', this.value)" />' +
      '</div>';
    }).join('');

    renderEmojiPaletteOnly();
  }

  function renderEmojiPaletteOnly() {
    var paletteBox = document.getElementById('memberEmojiPaletteGrid');
    var targetLbl = document.getElementById('emojiPaletteTargetLabel');
    if (targetLbl) {
      targetLbl.textContent = '👇 點選下方 Emoji 套用至：' + emojiModalSelectedMember + '（亦可在右方格仔直接用鍵盤打任何 Emoji）';
    }
    if (!paletteBox) return;
    var activeEmoji = emojiModalDraft[emojiModalSelectedMember] || '';
    paletteBox.innerHTML = MEMBER_EMOJI_PALETTE.map(function (em) {
      var sel = activeEmoji === em ? ' selected' : '';
      return '<button type="button" class="emoji-choice-btn' + sel + '" onclick="pickPaletteEmojiForMember(\'' + em + '\')">' + em + '</button>';
    }).join('');
  }

  window.focusEmojiMemberInput = function (memberId, inpEl) {
    emojiModalSelectedMember = memberId;
    document.querySelectorAll('#emojiMemberCardsGrid .emoji-member-card').forEach(function (card) {
      card.classList.toggle('active', card.getAttribute('data-member-id') === memberId);
    });
    renderEmojiPaletteOnly();
    if (inpEl && inpEl.select) {
      setTimeout(function () { try { inpEl.select(); } catch (e) {} }, 0);
    }
  };

  window.selectEmojiTargetMember = function (memberId) {
    emojiModalSelectedMember = memberId;
    document.querySelectorAll('#emojiMemberCardsGrid .emoji-member-card').forEach(function (card) {
      card.classList.toggle('active', card.getAttribute('data-member-id') === memberId);
    });
    renderEmojiPaletteOnly();
  };

  window.typeCustomMemberEmoji = function (memberId, val) {
    var trimmed = String(val || '').trim();
    if (trimmed) {
      emojiModalDraft[memberId] = trimmed;
      if (emojiModalSelectedMember === memberId) renderEmojiPaletteOnly();
    }
  };

  window.pickPaletteEmojiForMember = function (emojiStr) {
    emojiModalDraft[emojiModalSelectedMember] = emojiStr;
    var inp = document.querySelector('#emojiMemberCardsGrid input[data-emoji-inp="' + emojiModalSelectedMember + '"]');
    if (inp) inp.value = emojiStr;
    playChime('suzu');
    renderEmojiPaletteOnly();
  };

  window.saveMemberEmojisModal = function () {
    if (!state.settings.memberIcons || typeof state.settings.memberIcons !== 'object') {
      state.settings.memberIcons = buildDefaultMemberIcons();
    }
    MEMBERS.forEach(function (m) {
      var v = String(emojiModalDraft[m.id] || '').trim();
      state.settings.memberIcons[m.id] = v || m.defaultIcon;
    });
    state.settings.updatedAt = Date.now();
    syncMemberIconsFromSettings();
    closeModal('emojiModal');
    persistState();
    renderAll();
    playChime('hanamaru');
    showToast('😀 已更新全團專屬 Emoji 頭像並同步！');
  };

  /* ==================== SHG HOKKAIDO 2027 ITINERARY, DINING, CARS & SKI HUB ==================== */

  var QUICK_STOP_SUGGESTIONS = {
    sapporo: [
      { icon: '❄️', time: '17:00', place: '大通公園 札幌雪祭巨型雪雕', note: '第77屆さっぽろ雪まつり (2/4–2/11)' },
      { icon: '🧊', time: '20:30', place: '薄野冰雕會場 (すすきの会場)', note: '氷雪の門晚餐後順路散步打卡' },
      { icon: '🛍️', time: '21:00', place: '狸小路商店街 & MEGA 驚安之殿堂', note: '帶實體護照辦理 10% 免稅' },
      { icon: '🗼', time: '16:30', place: '札幌電視塔展望台', note: '俯瞰大通公園雪祭全景' }
    ],
    otaru: [
      { icon: '🐧', time: '13:30', place: '小樽水族館「企鵝雪中散步」', note: '冬期每日 11:30 / 12:40 / 13:30 / 14:40 · 免費泊車' },
      { icon: '🎵', time: '15:00', place: '小樽音樂盒堂 本館 & 北一硝子三號館', note: '蒸汽時鐘每 15 分鐘報時' },
      { icon: '🕯️', time: '17:30', place: '小樽運河 & 手宮線「雪燈之路」', note: '小樽雪あかりの路 17:00–21:00 點燈' },
      { icon: '🚡', time: '19:30', place: '小樽天狗山纜車夜景', note: '北海道三大夜景之一' }
    ],
    toya: [
      { icon: '🏔️', time: '11:30', place: '洞爺湖 筒倉展望台 (Silo Observatory)', note: '俯瞰洞爺湖＋中島雪景最佳打卡位' },
      { icon: '🍨', time: '13:30', place: 'Lake Hill Farm 牧場 Gelato', note: '羊蹄山雪景牧場雪糕 & 芝士批' },
      { icon: '🚡', time: '14:00', place: '有珠山纜車 (Mt. Usu Ropeway) 展望台', note: '飽覽昭和新山、洞爺湖與太平洋雪景' },
      { icon: '✨', time: '20:00', place: '洞爺湖溫泉街 イルミネーショントンネル燈飾隧道', note: '冬日湖畔漫步打卡' },
      { icon: '🛍️', time: '12:30', place: '千歲 Rera / 三井 Outlet Park 北廣島（返程順路）', note: '去機場還車前最後購物衝刺' }
    ],
    defaultList: [
      { icon: '🍦', time: '14:30', place: '高橋牧場 ミルク工房 (Milk Kobo)', note: '羊蹄山雪景牛奶雪糕 & 泡芙' },
      { icon: '♨️', time: '17:00', place: '二世古／留壽都 日歸露天溫泉', note: '滑雪後舒緩肌肉' },
      { icon: '🥃', time: '11:30', place: '余市 Nikka 威士忌蒸餾所', note: '小樽往留壽都順路景點' }
    ]
  };

  var QUICK_MEAL_SUGGESTIONS = {
    sapporo: [
      { type: '午餐', time: '15:45', text: '新千歲機場 北海道ラーメン道場（一幻鮮蝦拉麵 / 白樺山莊）' },
      { type: '晚餐', time: '20:30', text: '成吉思汗だるま (達摩炭火烤羊肉 · 薄野)' },
      { type: '午餐', time: '12:30', text: 'Soup Curry GARAKU / Suage+ 札幌湯咖哩' },
      { type: '宵夜', time: '21:45', text: '札幌夜パフェ專門店（薄野宵夜芭菲）' }
    ],
    otaru: [
      { type: '下午茶', time: '15:00', text: 'LeTAO 本店 雙層芝士蛋糕 & 北菓樓夢不思議泡芙' },
      { type: '晚餐', time: '18:30', text: '小樽ビール醸造所 小樽倉庫 No.1（運河旁德國豬手＋生啤）' },
      { type: '晚餐', time: '19:00', text: '小樽 若鶏時代 なると 本店（炸半雞定食＋壽司）' },
      { type: '早餐', time: '09:30', text: '小樽三角市場 滝波食堂（活帝王蟹＋海膽三文魚籽丼）' }
    ],
    toya: [
      { type: '午餐', time: '12:30', text: 'レストラン望羊蹄 (Restaurant Boyotei · 洞爺湖經典漢堡扒 & 蛋包飯)' },
      { type: '午餐', time: '12:30', text: '洞爺湖 一本亭拉麵 / 仙堂庵蕎麥麵' },
      { type: '下午茶', time: '14:15', text: '岡田屋 (洞爺湖白色紅豆湯圓 & 湖景甜品)' },
      { type: '午餐', time: '14:15', text: '新千歲機場 函太郎迴轉壽司 / 豚丼名人（還車後機場午餐）' }
    ],
    defaultList: [
      { type: '晚餐', time: '19:00', text: '阿武茶2 (Abucha 2 · 二世古人氣海鮮鍋 & 居酒屋)' },
      { type: '晚餐', time: '19:00', text: 'ジンギスカン羊蹄 / Ezo Seafoods (二世古 8人聚餐)' },
      { type: '晚餐', time: '18:30', text: '留壽都 居酒屋 羊蹄 / 爐端燒 (Rusutsu Village)' },
      { type: '午餐', time: '12:30', text: '雪場山頂餐廳 (Horn / Isola 2000 / King Bell Hut)' }
    ]
  };

  window.setQuickInputVal = function (inputId, val) {
    var el = document.getElementById(inputId);
    if (el) el.value = val;
  };

  function getActiveItineraryDays() {
    return (state.itinerary || []).filter(function (d) { return d && !d.deleted; });
  }

  function detectCityKeyForDay(dayObj) {
    if (!dayObj) return 'defaultList';
    if (dayObj.cityKey && QUICK_STOP_SUGGESTIONS[dayObj.cityKey]) return dayObj.cityKey;
    var hay = ((dayObj.day || '') + ' ' + (dayObj.title || '') + ' ' + (dayObj.area || '') + ' ' + (dayObj.stay || '')).toLowerCase();
    if (hay.indexOf('sapporo') !== -1 || hay.indexOf('札幌') !== -1) return 'sapporo';
    if (hay.indexOf('otaru') !== -1 || hay.indexOf('小樽') !== -1) return 'otaru';
    if (hay.indexOf('toya') !== -1 || hay.indexOf('洞爺') !== -1) return 'toya';
    return 'defaultList';
  }

  window.switchItinSubtab = function (subName) {
    ui.itinSubtab = subName;
    ['days', 'overview', 'eat', 'ski'].forEach(function (k) {
      var box = document.getElementById('itin-sub-' + k);
      if (box) box.hidden = k !== subName;
    });
    document.querySelectorAll('.itin-subtab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-itin-sub') === subName);
    });
  };

  window.setItinDayFilter = function (dayId) {
    ui.itinDayFilter = dayId;
    renderItinerary();
  };

  function renderStopEmojiMiniGrid(containerId, inputId) {
    var grid = document.getElementById(containerId);
    var inp = document.getElementById(inputId);
    if (!grid || !inp) return;
    var cur = (inp.value || '').trim();
    grid.innerHTML = STOP_EMOJI_PALETTE.map(function (em) {
      var sel = cur === em ? ' selected' : '';
      return '<button type="button" class="emoji-choice-btn' + sel + '" onclick="pickInputEmoji(\'' + inputId + '\', \'' + containerId + '\', \'' + em + '\')">' + em + '</button>';
    }).join('');
  }

  window.pickInputEmoji = function (inputId, containerId, em) {
    var inp = document.getElementById(inputId);
    if (inp) inp.value = em;
    renderStopEmojiMiniGrid(containerId, inputId);
  };

  window.toggleDayStatusOrResort = function (dayId) {
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d) return;
    if (d.statusKind === 'ski') {
      d.skiResort = d.skiResort === 'Niseko' ? 'Rusutsu' : 'Niseko';
      d.statusLabel = '🎿 Ski · ' + d.skiResort;
      showToast('🎿 已切換此日雪場為：' + d.skiResort);
    } else if (d.statusKind === 'pending') {
      d.statusKind = 'confirmed';
      d.statusLabel = '🟢 行程已排妥';
      showToast('🟢 已標記 ' + d.day + ' 為已排妥');
    } else {
      d.statusKind = 'pending';
      d.statusLabel = '🟡 待排行程／餐廳';
      showToast('🟡 已標記 ' + d.day + ' 為待排行程');
    }
    d.updatedAt = Date.now();
    persistState();
    renderAll();
  };

  function renderItinerary() {
    var grid = document.getElementById('itineraryGrid');
    var filterBar = document.getElementById('itinDayFilterPills');
    if (!grid) return;

    var activeDays = getActiveItineraryDays();
    renderItinOverviewSubtab(activeDays);
    renderItinEatSubtab(activeDays);
    renderItinSkiHighlightsSubtab(activeDays);

    if (filterBar) {
      if (activeDays.length === 0) {
        filterBar.innerHTML = '';
      } else {
        var fHtml = '<button type="button" class="day-filter-pill' + (ui.itinDayFilter === 'ALL' ? ' active' : '') + '" onclick="setItinDayFilter(\'ALL\')">全部 ' + activeDays.length + ' 日</button>';
        activeDays.forEach(function (d, idx) {
          var shortLbl = d.shortDate || ('Day ' + (idx + 1));
          var dot = d.statusKind === 'pending' ? '🟡 ' : (d.statusKind === 'ski' ? '🎿 ' : '🟢 ');
          fHtml += '<button type="button" class="day-filter-pill' + (ui.itinDayFilter === d.id ? ' active' : '') + '" onclick="setItinDayFilter(\'' + d.id + '\')">' + dot + escapeHtml(shortLbl) + '</button>';
        });
        filterBar.innerHTML = fHtml;
      }
    }

    if (activeDays.length === 0) {
      grid.innerHTML =
        '<div style="grid-column:1 / -1;text-align:center;padding:34px 18px;background:linear-gradient(135deg,#F4FAFF,#FFFFFF);border:2px dashed #BAE6FD;border-radius:20px;">' +
          '<div style="font-size:34px;margin-bottom:8px;">🗓️❄️</div>' +
          '<div style="font-size:16px;font-weight:900;color:#1E3A5F;margin-bottom:6px;">暫無行程日，按下方建立 Day 1！</div>' +
          '<button type="button" class="btn btn-primary" style="padding:9px 18px;font-size:13.5px;" onclick="openDayModal()">📅 建立 Day 1 開始排行程</button>' +
        '</div>';
      return;
    }

    var visibleDays = ui.itinDayFilter === 'ALL'
      ? activeDays
      : activeDays.filter(function (d) { return d.id === ui.itinDayFilter; });
    if (visibleDays.length === 0) visibleDays = activeDays;

    var html = '';
    visibleDays.forEach(function (dayObj) {
      var dayEmoji = dayObj.icon || '❄️';
      var stops = dayObj.stops || [];
      var meals = Array.isArray(dayObj.meals) ? dayObj.meals : [];
      var stKind = dayObj.statusKind || 'confirmed';
      var stCls = stKind === 'pending' ? 'pending' : (stKind === 'ski' ? 'ski' : 'confirmed');
      var stLbl = dayObj.statusLabel || (stKind === 'pending' ? '🟡 待排行程' : '🟢 已確認');

      var stopsHtml = '';
      if (stops.length === 0) {
        stopsHtml = '<div style="font-size:12px;color:var(--muted);padding:8px 0;">暫未加入景點，按下方「📍 ➕ 加行程 & 時間」新增。</div>';
      } else {
        stops.forEach(function (st) {
          var mapUrl = st.url && st.url.trim()
            ? st.url.trim()
            : ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('北海道 ' + st.place));
          var textStyle = st.done ? 'text-decoration:line-through;color:var(--muted);' : 'color:#1E3A5F;font-weight:800;';
          var stIcon = st.icon ? (escapeHtml(st.icon) + ' ') : '';
          stopsHtml += '<div class="stop-row">' +
            '<label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;flex:1;min-width:0;">' +
              '<input type="checkbox" ' + (st.done ? 'checked' : '') + ' onchange="toggleItineraryStop(\'' + dayObj.id + '\', \'' + st.id + '\')" style="margin-top:4px;" />' +
              '<div style="min-width:0;">' +
                '<div><span style="display:inline-block;background:#E0F2FE;color:#0369A1;font-size:11px;font-weight:900;padding:1px 7px;border-radius:999px;margin-right:6px;">' + escapeHtml(st.time) + '</span>' +
                '<span style="' + textStyle + '">' + stIcon + escapeHtml(st.place) + '</span></div>' +
                (st.note ? '<div style="font-size:11.5px;color:var(--muted);margin-top:2px;">' + escapeHtml(st.note) + '</div>' : '') +
              '</div>' +
            '</label>' +
            '<div style="display:flex;gap:3px;flex-shrink:0;">' +
              '<a href="' + escapeHtml(mapUrl) + '" target="_blank" rel="noopener" class="btn" style="padding:3px 7px;font-size:11px;text-decoration:none;" title="打開 Google Maps">📍</a>' +
              '<button type="button" class="btn" style="padding:3px 7px;font-size:11px;" onclick="openAddStopModal(\'' + dayObj.id + '\', \'' + st.id + '\')" title="修改時間／景點">✏️</button>' +
              '<button type="button" class="btn" style="padding:3px 6px;font-size:11px;color:#BE123C;" onclick="deleteItineraryStop(\'' + dayObj.id + '\', \'' + st.id + '\')" title="刪除">✕</button>' +
            '</div>' +
          '</div>';
        });
      }

      var mealsHtml = '<div class="day-meals-box">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:900;color:#9D174D;">' +
          '<span>🍽️ 餐廳 &amp; 用餐時間 (' + meals.length + ')</span>' +
          (meals.length === 0 ? '<span style="color:#B45309;">🟡 待加入餐廳</span>' : '') +
        '</div>';

      if (meals.length > 0) {
        meals.forEach(function (ml) {
          var mUrl = ml.url && ml.url.trim()
            ? ml.url.trim()
            : ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('北海道 ' + ml.text));
          var isB = ml.status === 'booked';
          var statusDot = isB
            ? '<span class="status-tag confirmed" style="font-size:10px;padding:1px 6px;">🟢 已訂</span>'
            : '<span class="status-tag pending" style="font-size:10px;padding:1px 6px;">🟡 待定</span>';
          var timeTag = ml.time ? ('<strong style="color:#BE185D;margin-right:4px;">' + escapeHtml(ml.time) + '</strong>') : '';
          mealsHtml += '<div class="meal-row">' +
            '<div style="min-width:0;flex:1;">' +
              '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
                '<span style="font-weight:900;color:#1E3A5F;">' + escapeHtml(ml.type || '餐飲') + '</span>' +
                timeTag + statusDot +
              '</div>' +
              '<div style="font-weight:800;color:#334155;margin-top:2px;word-break:break-word;">' + escapeHtml(ml.text) + '</div>' +
            '</div>' +
            '<div style="display:flex;gap:3px;flex-shrink:0;">' +
              '<a href="' + escapeHtml(mUrl) + '" target="_blank" rel="noopener" class="btn" style="padding:3px 7px;font-size:11px;text-decoration:none;" title="打開餐廳 Google Maps">📍</a>' +
              '<button type="button" class="btn" style="padding:3px 7px;font-size:11px;" onclick="openMealModal(\'' + dayObj.id + '\', \'' + ml.id + '\')" title="修改餐廳／時間">✏️</button>' +
              '<button type="button" class="btn" style="padding:3px 6px;font-size:11px;color:#BE123C;" onclick="deleteMealItem(\'' + dayObj.id + '\', \'' + ml.id + '\')" title="刪除餐廳">✕</button>' +
            '</div>' +
          '</div>';
        });
      }
      mealsHtml += '</div>';

      var stayLine = '<div class="day-stay-box">' +
        '<span>🏨 <strong>住宿：</strong>' + escapeHtml(dayObj.stay || '待定 (點擊右方 ✏️ 填入)') + '</span>' +
        '<button type="button" class="btn" style="padding:2px 7px;font-size:10.5px;flex-shrink:0;" onclick="openDayModal(\'' + dayObj.id + '\')">✏️ 改住宿</button>' +
      '</div>';

      var cardBorderStyle = stKind === 'pending' ? 'border-color:#FCD34D;' : '';

      html += '<article class="day-card" style="' + cardBorderStyle + '">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:8px;">' +
          '<span class="day-badge">' + escapeHtml(dayEmoji) + ' ' + escapeHtml(dayObj.day) + '</span>' +
          '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
            '<button type="button" class="status-tag ' + stCls + '" onclick="toggleDayStatusOrResort(\'' + dayObj.id + '\')" title="點擊切換確認狀態或滑雪場">' + escapeHtml(stLbl) + '</button>' +
            '<button type="button" class="btn" style="padding:2px 7px;font-size:11px;" onclick="openDayModal(\'' + dayObj.id + '\')" title="修改此日標題／住宿／Emoji">✏️</button>' +
            '<button type="button" class="btn" style="padding:2px 7px;font-size:11px;color:#BE123C;" onclick="deleteItineraryDay(\'' + dayObj.id + '\')" title="刪除此日">🗑️</button>' +
          '</div>' +
        '</div>' +
        (dayObj.area ? '<div style="font-size:11.5px;font-weight:800;color:#0284C7;margin-bottom:3px;">🛣️ ' + escapeHtml(dayObj.area) + '</div>' : '') +
        (dayObj.title ? '<h3 style="margin:0 0 9px;font-size:15px;font-weight:900;color:#1E3A5F;">' + escapeHtml(dayObj.title) + '</h3>' : '') +
        stayLine +
        '<div>' + stopsHtml + '</div>' +
        mealsHtml +
        '<div style="margin-top:11px;padding-top:9px;border-top:1px solid #EBF3FA;display:flex;gap:7px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-primary" style="flex:1;justify-content:center;padding:6px 10px;font-size:12px;" onclick="openAddStopModal(\'' + dayObj.id + '\')">📍 ➕ 加行程 &amp; 時間</button>' +
          '<button type="button" class="btn btn-pink" style="flex:1;justify-content:center;padding:6px 10px;font-size:12px;" onclick="openMealModal(\'' + dayObj.id + '\')">🍽️ ➕ 加餐廳 &amp; 時間</button>' +
        '</div>' +
      '</article>';
    });
    grid.innerHTML = html;
  }

  function renderItinOverviewSubtab(activeDays) {
    var box = document.getElementById('itinOverviewGrid');
    if (!box) return;
    var d1 = (activeDays || []).find(function (d) { return d && d.id === 'shg_d1'; });
    var d2 = (activeDays || []).find(function (d) { return d && d.id === 'shg_d2'; });
    var sapStay = (d1 && d1.stay) ? d1.stay : 'Sapporo hotel (TBD — 待訂)';
    var otaStay = (d2 && d2.stay) ? d2.stay : '小樽格蘭貝爾酒店 Otaru Granbell Hotel (小樽グランベルホテル · 已付 HK$5,437.41 · 住宿稅到店付)';
    var sapBooked = !/TBD|待訂|待定/i.test(sapStay);
    var otaBooked = !/TBD|待訂|待定/i.test(otaStay);
    var bookedCount = 2 + (sapBooked ? 1 : 0) + (otaBooked ? 1 : 0);
    var pendingCount = 4 - bookedCount;
    var stayTagCls = pendingCount === 0 ? 'confirmed' : 'pending';
    var stayTagLbl = pendingCount === 0 ? ('🟢 ' + bookedCount + ' 已訂齊') : (pendingCount + ' 待訂 / ' + bookedCount + ' 已訂');
    box.innerHTML =
      '<div class="info-card">' +
        '<h3><span>✈️ 航班確認 (Hong Kong ⇄ New Chitose)</span><span class="status-tag confirmed">🟢 Confirmed</span></h3>' +
        '<div style="font-size:12.5px;line-height:1.65;">' +
          '<div><strong>去程 HX692 · Mon 8 Feb 2027（先頭 6 人）：</strong><br/>香港 T2 <code>09:15</code> → 札幌新千歲 CTS <code>15:00</code>（KD &amp; Karen 於 <code>10 Feb</code> 會合入團）</div>' +
          '<div style="margin-top:8px;"><strong>回程 HX693 · Tue 16 Feb 2027（齊 8 人）：</strong><br/>新千歲 CTS <code>16:00</code> → 香港 T1 <code>21:20</code> (PNR: <code>MY6PN8</code> · 10 Feb 起全團 8 人同行)</div>' +
        '</div>' +
      '</div>' +
      '<div class="info-card">' +
        '<h3><span>🚗 兩架 4WD 雪胎租車 (Nissan Rent a Car CTS)</span><span class="status-tag confirmed">🟢 Confirmed</span></h3>' +
        '<div style="font-size:12.5px;line-height:1.6;">' +
          '<div style="color:var(--muted);margin-bottom:6px;">新千歲空港店 · Tel: <code>0123-27-4123</code>（均配 4WD + Studless 雪胎 + ETC 卡）</div>' +
          '<div><strong>1️⃣ Nissan Serena 4WD (W4)：</strong><br/>取車 <code>8 Feb 15:30</code> → 還車 <code>16 Feb 14:00</code><br/>Res <code>#26121600029</code> (Ka Yue Suen) · <strong>¥130,284</strong></div>' +
          '<div style="margin-top:7px;"><strong>2️⃣ Nissan Kicks e-POWER 4WD (RH0)：</strong><br/>取車 <code>8 Feb 15:30</code> → 還車 <code>10 Feb 16:30</code><br/>Res <code>#26110802379</code> (CheTooAaron Cheung) · <strong>¥26,730</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="info-card">' +
        '<h3><span>🏨 全程住宿總覽 (Stays Feb 8–16)</span><span class="status-tag ' + stayTagCls + '">' + stayTagLbl + '</span></h3>' +
        '<div style="font-size:12.5px;line-height:1.65;">' +
          '<div>' + (sapBooked ? '🟢' : '🟡') + ' <strong>8 Feb (1晚 · 札幌 · 6人/3房)：</strong>' + (sapBooked ? ('<strong>' + escapeHtml(sapStay) + '</strong>') : 'Sapporo hotel — <em>待訂（不含 KD &amp; Karen）</em>') + '</div>' +
          '<div style="margin-top:5px;">' + (otaBooked ? '🟢' : '🟡') + ' <strong>9 Feb (1晚 · 小樽 · 6人/3房)：</strong>' + (otaBooked ? ('<strong>' + escapeHtml(otaStay) + '</strong><br/>Check-in <code>2/9</code> → Out <code>2/10</code>（不含 KD &amp; Karen · 每對 HK$1,812.47 · 住宿稅到店付）') : 'Otaru hotel — <em>待訂</em>') + '</div>' +
          '<div style="margin-top:5px;">🟢 <strong>10–14 Feb (5晚 · 留壽都 · KD &amp; Karen 會合齊 8 人)：</strong><strong>Mineta, Rusutsu Resort</strong>（4BR 獨立木屋別墅 · 8 位成人）</div>' +
          '<div style="margin-top:5px;">🟢 <strong>15–16 Feb (1晚 · 洞爺湖 · 齊 8 人)：</strong><strong>Lake Toya Tsuruga Resort HIKARI NO UTA (洸之謌)</strong><br/>Check-in <code>15:00</code> / Out <code>11:00</code> · Tel: <code>0142-82-7160</code><br/>3× Twin 露天風呂房（法式晚餐）+ 1× 和洋露天風呂房（懷石晚餐）</div>' +
        '</div>' +
      '</div>' +
      '<div class="info-card">' +
        '<h3><span>🛣️ 冬季雪地車程預算 (含風雪緩衝)</span><span class="pill" style="background:#E0F2FE;color:#0369A1;">Winter Buffers</span></h3>' +
        '<ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.75;color:#1E3A5F;">' +
          '<li><strong>新千歲 CTS → 札幌：</strong>約 55–70 分鐘</li>' +
          '<li><strong>札幌 → 小樽：</strong>約 50–60 分鐘</li>' +
          '<li><strong>小樽 → 留壽都 (Mineta)：</strong>約 1 小時 40 分鐘</li>' +
          '<li><strong>留壽都 ↔ 二世古：</strong>單程約 40–50 分鐘</li>' +
          '<li><strong>留壽都 → 洞爺湖 (洸之謌)：</strong>約 40 分鐘</li>' +
          '<li><strong>洞爺湖 → 新千歲 CTS：</strong>約 1 小時 45 分–2 小時（2/16 建議 <code>11:30</code> 出發趕 <code>14:00</code> 還車）</li>' +
        '</ul>' +
      '</div>';
  }

  function renderItinEatSubtab(activeDays) {
    var wrap = document.getElementById('itinEatTableWrap');
    if (!wrap) return;
    var rowsHtml = activeDays.map(function (d) {
      var meals = Array.isArray(d.meals) ? d.meals : [];
      var mealItemsHtml = meals.length === 0
        ? '<span class="status-tag pending">🟡 待加入午／晚餐</span>'
        : meals.map(function (ml) {
            var mUrl = ml.url && ml.url.trim()
              ? ml.url.trim()
              : ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('北海道 ' + ml.text));
            var badge = ml.status === 'booked'
              ? '<span class="status-tag confirmed" style="font-size:10.5px;">🟢 已訂</span>'
              : '<span class="status-tag pending" style="font-size:10.5px;">🟡 待定</span>';
            return '<div class="eat-meal-line" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;">' +
              '<div style="min-width:0;word-break:break-word;"><strong>[' + escapeHtml(ml.type || '餐飲') + (ml.time ? ' ' + escapeHtml(ml.time) : '') + ']</strong> ' +
              escapeHtml(ml.text) + ' ' + badge + '</div>' +
              '<div style="display:flex;gap:4px;flex-shrink:0;">' +
                '<a href="' + escapeHtml(mUrl) + '" target="_blank" rel="noopener" class="btn" style="padding:2px 8px;font-size:11px;text-decoration:none;">📍地圖</a>' +
                '<button type="button" class="btn" style="padding:2px 7px;font-size:11px;" onclick="openMealModal(\'' + d.id + '\', \'' + ml.id + '\')">✏️</button>' +
              '</div>' +
            '</div>';
          }).join('');

      return '<tr class="eat-item-row">' +
        '<td class="eat-cell-day" style="white-space:nowrap;font-weight:900;color:#0369A1;">' + escapeHtml(d.icon || '❄️') + ' ' + escapeHtml(d.day) + '<div style="font-size:11px;color:var(--muted);font-weight:700;">' + escapeHtml(d.title || '') + '</div></td>' +
        '<td class="eat-cell-meals">' + mealItemsHtml + '</td>' +
        '<td class="eat-cell-action" style="text-align:right;white-space:nowrap;">' +
          '<button type="button" class="btn btn-pink" style="padding:5px 11px;font-size:11.5px;" onclick="openMealModal(\'' + d.id + '\')">🍽️ ➕ 加餐廳 &amp; 時間</button>' +
        '</td>' +
      '</tr>';
    }).join('');

    wrap.innerHTML =
      '<table class="tx-table eat-table">' +
        '<thead><tr><th>日子</th><th>已排餐廳 &amp; 用餐時間</th><th style="text-align:right;">新增餐廳</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';
  }

  function renderItinSkiHighlightsSubtab(activeDays) {
    var box = document.getElementById('itinSkiHighlightsGrid');
    if (!box) return;
    box.innerHTML =
      '<div class="info-card">' +
        '<h3><span>🎿 留壽都 2 日雪道重點 (11 Feb &amp; 14 Feb)</span><span class="status-tag ski">Rusutsu</span></h3>' +
        '<ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.7;">' +
          '<li><strong>Day 1 (11 Feb)：</strong>East Gondola → <code>East Tignes</code> (闊紅線熱身) → Mt. Isola <code>Isola Grand</code> (3.5km 經典巡航) → <code>Heavenly View</code> (綠) / <code>Steamboat A</code> (順滑紅線)</li>' +
          '<li><strong>Day 4 (14 Feb)：</strong><code>Isola Grand</code> &amp; <code>Heavenly View</code> 刷圈 → West Mt. <code>Family</code> (綠)、<code>White Lover</code> (綠) &amp; <code>Dynamic</code> (紅)</li>' +
        '</ul>' +
      '</div>' +
      '<div class="info-card">' +
        '<h3><span>🏂 二世古 2 日雪道重點 (12 Feb &amp; 13 Feb)</span><span class="status-tag ski">Niseko</span></h3>' +
        '<ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.7;">' +
          '<li><strong>Day 2 (12 Feb · Hirafu &amp; Hanazono)：</strong>Grand Hirafu <code>Family / Sennoki / Kogen</code> → Hanazono <code>Silver Dream</code> (超闊綠線) &amp; <code>Juicy Fruit</code> → <code>Colly\'s Folly</code></li>' +
          '<li><strong>Day 3 (13 Feb · Annupuri &amp; Village)：</strong>Annupuri <code>Family / Junior / Utopia</code> (少人闊雪道) → Niseko Village <code>Banzai &amp; Enchanted Forest</code></li>' +
        '</ul>' +
      '</div>' +
      '<div class="info-card">' +
        '<h3><span>⛄ 三大冬日季節限定亮點 (Sapporo · Otaru · Toya)</span><span class="status-tag pending">可隨時加落行程</span></h3>' +
        '<div style="font-size:12.5px;line-height:1.68;">' +
          '<div>❄️ <strong>札幌雪祭 (8 Feb · 大通公園)：</strong>巨型雪雕與燈光投影，氷雪の門晚餐前後散步即達。</div>' +
          '<div style="margin-top:6px;">🐧🕯️ <strong>小樽企鵝雪中散步 &amp; 雪燈之路 (9 Feb)：</strong>政壽司午餐後可加插小樽水族館企鵝散步（12:40/13:30/14:40）＋堺町通甜品＋傍晚運河燭光雪燈。</div>' +
          '<div style="margin-top:6px;">♨️ <strong>洞爺湖鶴雅「洸之謌」私人露天風呂 (15 Feb)：</strong>日間可加插筒倉展望台／Lake Hill Farm／有珠山纜車，15:00 入住嘆湖景私人風呂＋法式／懷石料理。</div>' +
        '</div>' +
      '</div>';
  }

  window.openDayModal = function (editDayId) {
    var activeDays = getActiveItineraryDays();
    var nextNum = activeDays.length + 1;
    document.getElementById('dayEditIdInput').value = '';
    document.getElementById('dayModalTitle').textContent = '📅 新增北海道行程日';
    document.getElementById('dayIconInput').value = '❄️';
    document.getElementById('dayLabelInput').value = 'Day ' + nextNum;
    document.getElementById('dayAreaInput').value = '';
    document.getElementById('dayTitleInput').value = '';
    document.getElementById('dayStayInput').value = '';

    if (editDayId) {
      var found = activeDays.find(function (d) { return d.id === editDayId; });
      if (found) {
        document.getElementById('dayEditIdInput').value = found.id;
        document.getElementById('dayModalTitle').textContent = '✏️ 修改行程日・住宿 & Emoji';
        document.getElementById('dayIconInput').value = found.icon || '❄️';
        document.getElementById('dayLabelInput').value = found.day || '';
        document.getElementById('dayAreaInput').value = found.area || '';
        document.getElementById('dayTitleInput').value = found.title || '';
        document.getElementById('dayStayInput').value = found.stay || '';
      }
    }
    renderStopEmojiMiniGrid('dayEmojiPickerGrid', 'dayIconInput');
    openModal('dayModal');
  };

  window.saveItineraryDayModal = function (ev) {
    ev.preventDefault();
    var editId = document.getElementById('dayEditIdInput').value;
    var icon = (document.getElementById('dayIconInput').value || '').trim() || '❄️';
    var dayLbl = (document.getElementById('dayLabelInput').value || '').trim() || 'Day 1';
    var area = (document.getElementById('dayAreaInput').value || '').trim();
    var title = (document.getElementById('dayTitleInput').value || '').trim();
    var stay = (document.getElementById('dayStayInput').value || '').trim();
    var now = Date.now();

    if (editId) {
      var d = state.itinerary.find(function (x) { return x.id === editId; });
      if (d) {
        d.icon = icon;
        d.day = dayLbl;
        d.area = area;
        d.title = title;
        d.stay = stay;
        d.updatedAt = now;
      }
    } else {
      state.itinerary.push({
        id: 'day_' + now,
        icon: icon,
        day: dayLbl,
        shortDate: dayLbl,
        title: title,
        area: area,
        stay: stay,
        statusKind: 'pending',
        statusLabel: '🟡 待排行程',
        deleted: false,
        updatedAt: now,
        stops: [],
        meals: []
      });
    }
    closeModal('dayModal');
    persistState();
    renderAll();
    playChime('suzu');
    showToast('📅 已儲存 ' + dayLbl);
  };

  window.deleteItineraryDay = function (dayId) {
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d) return;
    d.deleted = true;
    d.updatedAt = Date.now();
    if (ui.itinDayFilter === dayId) ui.itinDayFilter = 'ALL';
    persistState();
    renderAll();
    showToast('🗑️ 已刪除 ' + d.day);
  };

  window.toggleItineraryStop = function (dayId, stopId) {
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d) return;
    var s = (d.stops || []).find(function (x) { return x.id === stopId; });
    if (!s) return;
    s.done = !s.done;
    d.updatedAt = Date.now();
    persistState();
    renderAll();
    if (s.done) playChime('suzu');
  };

  window.deleteItineraryStop = function (dayId, stopId) {
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d) return;
    d.stops = (d.stops || []).filter(function (x) { return x.id !== stopId; });
    d.updatedAt = Date.now();
    persistState();
    renderAll();
    showToast('🗑️ 已刪除行程點');
  };

  window.renderStopQuickSuggestions = function () {
    var box = document.getElementById('stopQuickSuggestionsBox');
    var sel = document.getElementById('stopDaySelect');
    if (!box || !sel) return;
    var d = state.itinerary.find(function (x) { return x.id === sel.value; });
    var key = detectCityKeyForDay(d);
    var list = QUICK_STOP_SUGGESTIONS[key] || QUICK_STOP_SUGGESTIONS.defaultList;
    box.innerHTML = list.map(function (item, idx) {
      return '<button type="button" class="btn" style="padding:3px 9px;font-size:11px;background:#FFF;" ' +
        'onclick="applyStopQuickSuggestion(\'' + key + '\',' + idx + ')">' +
        escapeHtml(item.icon + ' ' + item.time + ' ' + item.place) + '</button>';
    }).join('');
  };

  window.applyStopQuickSuggestion = function (key, idx) {
    var list = QUICK_STOP_SUGGESTIONS[key] || QUICK_STOP_SUGGESTIONS.defaultList;
    var item = list[idx];
    if (!item) return;
    document.getElementById('stopIconInput').value = item.icon || '📍';
    document.getElementById('stopTimeInput').value = item.time || '';
    document.getElementById('stopPlaceInput').value = item.place || '';
    document.getElementById('stopNoteInput').value = item.note || '';
    renderStopEmojiMiniGrid('stopEmojiPickerGrid', 'stopIconInput');
  };

  window.openAddStopModal = function (preselectDayId, editStopId) {
    var activeDays = getActiveItineraryDays();
    if (activeDays.length === 0) {
      openDayModal();
      return;
    }
    var sel = document.getElementById('stopDaySelect');
    sel.innerHTML = activeDays.map(function (d) {
      return '<option value="' + d.id + '">' + escapeHtml(d.day + (d.title ? ' — ' + d.title : '')) + '</option>';
    }).join('');
    var targetDayId = preselectDayId || (ui.itinDayFilter !== 'ALL' ? ui.itinDayFilter : activeDays[0].id);
    sel.value = targetDayId;

    document.getElementById('stopEditIdInput').value = '';
    document.getElementById('stopModalTitle').textContent = '📍 新增行程景點 & 時間';
    document.getElementById('stopIconInput').value = '📍';
    document.getElementById('stopTimeInput').value = '';
    document.getElementById('stopPlaceInput').value = '';
    document.getElementById('stopNoteInput').value = '';
    document.getElementById('stopUrlInput').value = '';

    if (editStopId) {
      var dayObj = state.itinerary.find(function (x) { return x.id === targetDayId; });
      var st = dayObj && (dayObj.stops || []).find(function (s) { return s.id === editStopId; });
      if (st) {
        document.getElementById('stopEditIdInput').value = st.id;
        document.getElementById('stopModalTitle').textContent = '✏️ 修改行程景點 & 時間';
        document.getElementById('stopIconInput').value = st.icon || '📍';
        document.getElementById('stopTimeInput').value = st.time || '';
        document.getElementById('stopPlaceInput').value = st.place || '';
        document.getElementById('stopNoteInput').value = st.note || '';
        document.getElementById('stopUrlInput').value = st.url || '';
      }
    }

    renderStopQuickSuggestions();
    renderStopEmojiMiniGrid('stopEmojiPickerGrid', 'stopIconInput');
    openModal('stopModal');
  };

  window.saveItineraryStop = function (ev) {
    ev.preventDefault();
    var dayId = document.getElementById('stopDaySelect').value;
    var editStopId = document.getElementById('stopEditIdInput').value;
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d) return;
    d.stops = d.stops || [];

    var payload = {
      id: editStopId || ('st_' + Date.now()),
      icon: (document.getElementById('stopIconInput').value || '').trim() || '📍',
      time: document.getElementById('stopTimeInput').value.trim(),
      place: document.getElementById('stopPlaceInput').value.trim(),
      note: document.getElementById('stopNoteInput').value.trim(),
      url: (document.getElementById('stopUrlInput').value || '').trim(),
      done: false
    };

    if (editStopId) {
      var idx = d.stops.findIndex(function (s) { return s.id === editStopId; });
      if (idx !== -1) {
        payload.done = !!d.stops[idx].done;
        d.stops[idx] = payload;
      } else {
        d.stops.push(payload);
      }
    } else {
      d.stops.push(payload);
    }

    d.updatedAt = Date.now();
    closeModal('stopModal');
    persistState();
    renderAll();
    playChime('suzu');
    showToast(editStopId ? '✏️ 已更新行程時間與內容' : '📍 已加入新行程點');
  };

  /* ==================== ADD / EDIT RESTAURANTS & MEAL TIMES ==================== */

  window.renderMealQuickSuggestions = function () {
    var box = document.getElementById('mealQuickSuggestionsBox');
    var sel = document.getElementById('mealDaySelect');
    if (!box || !sel) return;
    var d = state.itinerary.find(function (x) { return x.id === sel.value; });
    var key = detectCityKeyForDay(d);
    var list = QUICK_MEAL_SUGGESTIONS[key] || QUICK_MEAL_SUGGESTIONS.defaultList;
    box.innerHTML = list.map(function (item, idx) {
      return '<button type="button" class="btn" style="padding:3px 9px;font-size:11px;background:#FFF;" ' +
        'onclick="applyMealQuickSuggestion(\'' + key + '\',' + idx + ')">' +
        escapeHtml('🍽️ ' + item.time + ' ' + item.text) + '</button>';
    }).join('');
  };

  window.applyMealQuickSuggestion = function (key, idx) {
    var list = QUICK_MEAL_SUGGESTIONS[key] || QUICK_MEAL_SUGGESTIONS.defaultList;
    var item = list[idx];
    if (!item) return;
    document.getElementById('mealTypeInput').value = item.type || '晚餐';
    document.getElementById('mealTimeInput').value = item.time || '';
    document.getElementById('mealTextInput').value = item.text || '';
  };

  window.openMealModal = function (preselectDayId, editMealId) {
    var activeDays = getActiveItineraryDays();
    if (activeDays.length === 0) {
      openDayModal();
      return;
    }
    var sel = document.getElementById('mealDaySelect');
    sel.innerHTML = activeDays.map(function (d) {
      return '<option value="' + d.id + '">' + escapeHtml(d.day + (d.title ? ' — ' + d.title : '')) + '</option>';
    }).join('');
    var targetDayId = preselectDayId || (ui.itinDayFilter !== 'ALL' ? ui.itinDayFilter : activeDays[0].id);
    sel.value = targetDayId;

    document.getElementById('mealEditIdInput').value = '';
    document.getElementById('mealModalTitle').textContent = '🍽️ 新增餐廳 & 用餐時間';
    document.getElementById('mealTypeInput').value = '晚餐';
    document.getElementById('mealStatusInput').value = 'pending';
    document.getElementById('mealTimeInput').value = '';
    document.getElementById('mealTextInput').value = '';
    document.getElementById('mealUrlInput').value = '';

    if (editMealId) {
      var dayObj = state.itinerary.find(function (x) { return x.id === targetDayId; });
      var ml = dayObj && (dayObj.meals || []).find(function (m) { return m.id === editMealId; });
      if (ml) {
        document.getElementById('mealEditIdInput').value = ml.id;
        document.getElementById('mealModalTitle').textContent = '✏️ 修改餐廳・時間 & 地圖連結';
        document.getElementById('mealTypeInput').value = ml.type || '晚餐';
        document.getElementById('mealStatusInput').value = ml.status || 'pending';
        document.getElementById('mealTimeInput').value = ml.time || '';
        document.getElementById('mealTextInput').value = ml.text || '';
        document.getElementById('mealUrlInput').value = ml.url || '';
      }
    }

    renderMealQuickSuggestions();
    openModal('mealModal');
  };

  window.saveMealModal = function (ev) {
    ev.preventDefault();
    var dayId = document.getElementById('mealDaySelect').value;
    var editMealId = document.getElementById('mealEditIdInput').value;
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d) return;
    d.meals = Array.isArray(d.meals) ? d.meals : [];

    var mealRecord = {
      id: editMealId || ('ml_' + Date.now()),
      type: document.getElementById('mealTypeInput').value || '晚餐',
      status: document.getElementById('mealStatusInput').value || 'pending',
      time: (document.getElementById('mealTimeInput').value || '').trim(),
      text: (document.getElementById('mealTextInput').value || '').trim(),
      url: (document.getElementById('mealUrlInput').value || '').trim()
    };

    if (editMealId) {
      var idx = d.meals.findIndex(function (m) { return m.id === editMealId; });
      if (idx !== -1) d.meals[idx] = mealRecord;
      else d.meals.push(mealRecord);
    } else {
      d.meals.push(mealRecord);
    }

    d.updatedAt = Date.now();
    closeModal('mealModal');
    persistState();
    renderAll();
    playChime('hanamaru');
    showToast('🍽️ 已儲存餐廳安排：' + mealRecord.text);
  };

  window.deleteMealItem = function (dayId, mealId) {
    var d = state.itinerary.find(function (x) { return x.id === dayId; });
    if (!d || !Array.isArray(d.meals)) return;
    d.meals = d.meals.filter(function (m) { return m.id !== mealId; });
    d.updatedAt = Date.now();
    persistState();
    renderAll();
    showToast('🗑️ 已移除餐廳項目');
  };

  window.renderChecklist = function () {
    var grid = document.getElementById('checklistGrid');
    if (!grid) return;
    var grp = document.getElementById('taskGroupFilter').value;
    var memF = ui.selectedMember;

    var items = state.tasks.filter(function (t) {
      if (t.deleted) return false;
      if (grp !== 'ALL' && t.category !== grp) return false;
      if (memF !== 'ALL' && t.assignee !== '全員' && t.assignee !== memF) return false;
      return true;
    });

    if (items.length === 0) {
      grid.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:14px;">此篩選下暫無分工或裝備項目。</div>';
      return;
    }

    grid.innerHTML = items.map(function (t) {
      var m = t.assignee === '全員' ? { icon: '❄️', name: '全員', soft: '#E0F2FE', color: '#0369A1' } : getMember(t.assignee);
      var typeTag = t.category === 'booking' ? '📋 分工' : '🧤 裝備';
      return '<div class="check-item' + (t.done ? ' checked' : '') + '">' +
        '<label style="display:flex;align-items:center;gap:9px;cursor:pointer;flex:1;">' +
          '<input type="checkbox" ' + (t.done ? 'checked' : '') + ' onchange="toggleTaskDone(\'' + t.id + '\')" />' +
          '<span style="' + (t.done ? 'text-decoration:line-through;opacity:0.78;' : '') + '">' + escapeHtml(t.title) + '</span>' +
        '</label>' +
        '<div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">' +
          '<span class="pill" style="background:#F1F5F9;color:#475569;font-size:10.5px;">' + typeTag + '</span>' +
          '<span class="pill" style="background:' + m.soft + ';color:' + m.color + ';">' + m.icon + ' ' + escapeHtml(m.name) + '</span>' +
          '<button type="button" class="btn" style="padding:2px 6px;font-size:11px;color:#BE123C;" onclick="deleteTaskItem(\'' + t.id + '\')">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');
  };

  window.addChecklistItem = function () {
    var inp = document.getElementById('newTaskTitleInput');
    var title = (inp.value || '').trim();
    if (!title) {
      showToast('請輸入分工或必帶物品名稱');
      return;
    }
    var now = Date.now();
    state.tasks.unshift({
      id: 'tk_' + now,
      category: document.getElementById('newTaskCategorySelect').value,
      title: title,
      assignee: document.getElementById('newTaskAssigneeSelect').value,
      done: false,
      deleted: false,
      updatedAt: now
    });
    inp.value = '';
    persistState();
    renderAll();
    playChime('suzu');
    showToast('🎒 已加入清單');
  };

  window.toggleTaskDone = function (taskId) {
    var t = state.tasks.find(function (x) { return x.id === taskId; });
    if (!t) return;
    t.done = !t.done;
    t.updatedAt = Date.now();
    persistState();
    renderAll();
    if (t.done) playChime('clap');
  };

  window.deleteTaskItem = function (taskId) {
    var t = state.tasks.find(function (x) { return x.id === taskId; });
    if (!t) return;
    t.deleted = true;
    t.updatedAt = Date.now();
    persistState();
    renderAll();
  };

  /* ==================== JAPANESE RECEIPT SMART PARSER & OPTIONAL GEMINI VISION ==================== */

  window.handleReceiptImage = function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      var dataUrl = String(e.target.result || '');
      var previewWrap = document.getElementById('receiptPreviewWrap');
      var previewImg = document.getElementById('receiptPreviewImg');
      previewImg.src = dataUrl;
      previewWrap.hidden = false;

      var commaIdx = dataUrl.indexOf(',');
      ui.receiptImageMime = file.type || 'image/jpeg';
      ui.receiptImageBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
      showToast('📷 已載入收據相片！可按 AI 讀相片或貼上原況文字辨識');
    };
    reader.readAsDataURL(file);
  };

  window.fillSampleJapaneseReceipt = function () {
    document.getElementById('ocrRawTextInput').value =
      '札幌成吉思汗 だるま 本店\n2026年12月21日 20:15\n成吉思汗 8人前 ¥14,800\n上肉・サッポロ生ビール ¥17,600\n合計 (税込) ¥32,400';
  };

  window.parseReceiptTextToForm = function () {
    var text = (document.getElementById('ocrRawTextInput').value || '').trim();
    if (!text) {
      showToast('請先貼上收據文字或使用相片辨識');
      return;
    }

    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var titleGuess = lines[0] || '北海道消費收據';
    titleGuess = titleGuess.replace(/^[0-9/\-:\s]+$/, '').trim() || '北海道消費收據';

    var taxFree = /免税|免稅|tax[\s-]*free/i.test(text);
    var currency = /HK\$|HKD|港幣/i.test(text) && !/[¥￥円]/.test(text) ? 'HKD' : 'JPY';

    // Prioritize lines containing 合計 / 税込 / 領収 / Total
    var amount = 0;
    var totalLineRegex = /(?:合計|税込|お買上|請求|total)[^\d]*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})/i;
    var mTotal = text.match(totalLineRegex);
    if (mTotal && mTotal[1]) {
      amount = Number(mTotal[1].replace(/,/g, ''));
    } else {
      var allNums = text.match(/(?:[¥￥]|HK\$)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})\s*円?/g) || [];
      var best = 0;
      allNums.forEach(function (tok) {
        var n = Number(tok.replace(/[^0-9.]/g, ''));
        if (n >= 100 && n < 2000000 && n !== 2026 && n !== 2027) {
          if (n > best) best = n;
        }
      });
      amount = best;
    }

    var cat = 'food';
    if (/ホテル|旅館|温泉|溫泉|stay|hotel/i.test(text)) cat = 'stay';
    else if (/レンタカー|JR|タクシー|交通|ガソリン|ENEOS/i.test(text)) cat = 'transport';
    else if (/スキー|リフト|ニセコ|滑雪|纜車/i.test(text)) cat = 'ski';
    else if (/ドン・キホーテ|薬|ドラッグ|免税|百貨|大丸|白い恋人|六花亭/i.test(text)) cat = 'shopping';
    else if (/セブン|ローソン|ファミマ|パフェ|LeTAO|ビール/i.test(text)) cat = 'izakaya';

    closeModal('ocrModal');
    openExpenseModal(null, {
      currency: currency,
      amount: amount || '',
      title: titleGuess.slice(0, 48),
      category: cat,
      taxFree: taxFree,
      note: '由收據智能辨識匯入'
    });
    showToast('📸 已自動帶入收據金額與分類！');
  };

  window.saveLocalGeminiKey = function () {
    var k = (document.getElementById('geminiKeyInput').value || '').trim();
    if (!k) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
      showToast('已清除本機 Gemini Key');
      return;
    }
    localStorage.setItem(GEMINI_KEY_STORAGE, k);
    showToast('🔐 已儲存在你部手機瀏覽器（不會上傳或同步）');
  };

  window.analyzeReceiptWithGemini = function () {
    var key = (document.getElementById('geminiKeyInput').value || localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
    if (!key) {
      showToast('請先填入個人 Gemini API Key，或直接用上方收據文字辨識');
      return;
    }
    if (!ui.receiptImageBase64) {
      showToast('請先揀選或拍攝一張日本收據相片');
      return;
    }
    var btn = document.getElementById('aiVisionBtn');
    btn.disabled = true;
    btn.textContent = '辨識中...';

    fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: 'Extract from this receipt as JSON only: {"merchant":"string","total_jpy":number,"tax_free":boolean,"category":"food|stay|transport|ski|shopping|izakaya"}' },
            { inline_data: { mime_type: ui.receiptImageMime, data: ui.receiptImageBase64 } }
          ]
        }]
      })
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        btn.disabled = false;
        btn.textContent = '🤖 AI 讀相片';
        var rawTxt = (((data.candidates || [])[0] || {}).content || {}).parts;
        var joined = rawTxt ? rawTxt.map(function (p) { return p.text || ''; }).join('') : '';
        var m = joined.match(/\{[\s\S]*\}/);
        if (!m) throw new Error('未能解析收據 JSON');
        var parsed = JSON.parse(m[0]);
        closeModal('ocrModal');
        openExpenseModal(null, {
          currency: 'JPY',
          amount: Number(parsed.total_jpy || 0) || '',
          title: parsed.merchant || '日本收據消費',
          category: parsed.category || 'food',
          taxFree: !!parsed.tax_free,
          note: 'Gemini 相片收據辨識'
        });
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = '🤖 AI 讀相片';
        showToast('相片 AI 辨識失敗：' + err.message);
      });
  };

  /* ==================== LIVE EXCHANGE RATE & SETTINGS ==================== */

  window.fetchLiveJpyRate = function (fromModal) {
    var btn = document.getElementById('refreshRateBtn');
    if (btn) btn.textContent = '...';
    fetch('https://api.frankfurter.dev/v1/latest?base=JPY&symbols=HKD')
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        if (data && data.rates && data.rates.HKD) {
          var per100 = Number((Number(data.rates.HKD) * 100).toFixed(3));
          state.settings.ratePer100Jpy = per100;
          state.settings.rateSource = 'Frankfurter / ECB 實時匯率 (' + (data.date || '今日') + ')：100 JPY = HK$' + per100;
          state.settings.updatedAt = Date.now();
          if (fromModal) {
            document.getElementById('ratePer100Input').value = per100;
            document.getElementById('rateSourceText').textContent = state.settings.rateSource;
          }
          persistState();
          renderAll();
          showToast('💴 已更新實時匯率：100 円 = HK$' + per100);
        }
      })
      .catch(function () {
        showToast('暫未能連線匯率伺服器，維持實證匯率 HK$' + getRate().toFixed(2));
      })
      .finally(function () {
        if (btn) btn.textContent = '🔄 更新';
      });
  };

  window.saveRateAndBudget = function () {
    var r = Number(document.getElementById('ratePer100Input').value);
    var b = Number(document.getElementById('budgetHkdInput').value);
    var t = (document.getElementById('tripNameInput').value || '').trim();
    if (r > 0 && r < 20) {
      state.settings.ratePer100Jpy = Number(r.toFixed(3));
      state.settings.rateSource = '手動鎖定匯率：100 JPY = HK$' + state.settings.ratePer100Jpy;
    }
    if (b >= 1000) state.settings.budgetHkd = Math.round(b);
    if (t) state.settings.tripName = t;
    state.settings.updatedAt = Date.now();
    closeModal('rateBudgetModal');
    persistState();
    renderAll();
    showToast('💾 已儲存匯率及預算設定');
  };

  window.toggleSnowEffect = function () {
    state.settings.snowOn = !state.settings.snowOn;
    persistState(true);
    renderAll();
  };

  window.toggleSoundEffect = function () {
    state.settings.soundOn = !state.settings.soundOn;
    persistState(true);
    renderAll();
    if (state.settings.soundOn) playChime('suzu');
  };

  /* ==================== 8-PHONE SERVERLESS LIVE SYNC (MQTT + BROADCASTCHANNEL + GAS) ==================== */

  var mqttClient = null;
  var bcChannel = null;
  var clientInstanceId = 'hk8_' + Math.random().toString(36).slice(2, 9);

  function mergeIncomingState(remote) {
    if (!remote || typeof remote !== 'object') return false;
    var changed = false;

    function mergeById(localArr, remoteArr) {
      if (!Array.isArray(remoteArr)) return localArr;
      var map = {};
      localArr.forEach(function (item) { if (item && item.id) map[item.id] = item; });
      remoteArr.forEach(function (rItem) {
        if (!rItem || !rItem.id) return;
        var cur = map[rItem.id];
        if (!cur || Number(rItem.updatedAt || 0) > Number(cur.updatedAt || 0)) {
          map[rItem.id] = rItem;
          changed = true;
        }
      });
      return Object.keys(map).map(function (k) { return map[k]; });
    }

    state.expenses = mergeById(state.expenses, remote.expenses);
    state.settlements = mergeById(state.settlements, remote.settlements);
    var cleanedRemoteItinerary = Array.isArray(remote.itinerary)
      ? remote.itinerary.filter(function (d) { return d && !/^day-[1-6]$/.test(String(d.id || '')); })
      : remote.itinerary;
    state.itinerary = mergeById(state.itinerary, cleanedRemoteItinerary);
    state.tasks = mergeById(state.tasks, remote.tasks);

    if (remote.settings && Number(remote.settings.updatedAt || 0) > Number(state.settings.updatedAt || 0)) {
      var keepRoom = state.settings.roomCode;
      var keepGas = state.settings.gasUrl;
      state.settings = Object.assign({}, state.settings, remote.settings, {
        roomCode: keepRoom,
        gasUrl: keepGas || remote.settings.gasUrl || ''
      });
      changed = true;
    }

    if (changed) {
      persistState(true);
      renderAll();
    }
    return changed;
  }

  function updateSyncBadge(statusKind, detailText) {
    var dot = document.getElementById('syncDot');
    var lbl = document.getElementById('syncRoomLabel');
    var modalBox = document.getElementById('syncModalStatusText');
    if (lbl) lbl.textContent = state.settings.roomCode || 'SHG2027';
    if (dot) {
      dot.textContent = statusKind === 'online' ? '🟢' : (statusKind === 'connecting' ? '🟡' : '🔵');
    }
    if (modalBox) {
      modalBox.textContent = detailText;
    }
  }

  function connectLiveSyncRoom() {
    var room = (state.settings.roomCode || 'SHG2027').toUpperCase();
    state.settings.roomCode = room;

    if (bcChannel) {
      try { bcChannel.close(); } catch (e) {}
    }
    if ('BroadcastChannel' in window) {
      bcChannel = new BroadcastChannel('hokkaido_trip_' + room);
      bcChannel.onmessage = function (ev) {
        if (ev.data && ev.data.sender !== clientInstanceId && ev.data.payload) {
          mergeIncomingState(ev.data.payload);
        }
      };
    }

    if (mqttClient) {
      try { mqttClient.end(true); } catch (e) {}
      mqttClient = null;
    }

    if (typeof window.mqtt === 'undefined') {
      updateSyncBadge('local', '本機同步就緒（房號 ' + room + '）');
      return;
    }

    updateSyncBadge('connecting', '正在連線 8 人即時同步頻道 (' + room + ')...');
    var topic = 'chetoo/hokkaido-trip-2026/' + room + '/state';

    try {
      mqttClient = window.mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
        clientId: clientInstanceId + '_' + Date.now().toString(36),
        clean: true,
        connectTimeout: 6000,
        reconnectPeriod: 5000
      });

      mqttClient.on('connect', function () {
        updateSyncBadge('online', '🟢 已連線即時同步房間：' + room + '（8人打開同房號即自動同步）');
        mqttClient.subscribe(topic, { qos: 0 });
      });

      mqttClient.on('message', function (t, message) {
        try {
          var packet = JSON.parse(message.toString());
          if (packet && packet.sender !== clientInstanceId && packet.payload) {
            var didMerge = mergeIncomingState(packet.payload);
            if (didMerge) showToast('📡 已同步團友最新帳本更新');
          }
        } catch (err) {}
      });

      mqttClient.on('error', function () {
        updateSyncBadge('local', '🔵 本機儲存模式（離線記帳後重連會自動合併）');
      });
    } catch (e) {
      updateSyncBadge('local', '🔵 本機儲存模式');
    }
  }

  function broadcastLiveSync() {
    var room = (state.settings.roomCode || 'SHG2027').toUpperCase();
    var packet = {
      sender: clientInstanceId,
      ts: Date.now(),
      payload: {
        settings: {
          tripName: state.settings.tripName,
          ratePer100Jpy: state.settings.ratePer100Jpy,
          rateSource: state.settings.rateSource,
          budgetHkd: state.settings.budgetHkd,
          costume: state.settings.costume,
          coupleMode: !!state.settings.coupleMode,
          couplePairs: state.settings.couplePairs,
          memberIcons: state.settings.memberIcons,
          gasUrl: getEffectiveGasUrl(),
          updatedAt: state.settings.updatedAt
        },
        expenses: state.expenses,
        settlements: state.settlements,
        itinerary: state.itinerary,
        tasks: state.tasks
      }
    };

    if (bcChannel) {
      try { bcChannel.postMessage(packet); } catch (e) {}
    }
    if (mqttClient && mqttClient.connected) {
      var topic = 'chetoo/hokkaido-trip-2026/' + room + '/state';
      try {
        mqttClient.publish(topic, JSON.stringify(packet), { qos: 0, retain: true });
      } catch (e) {}
    }
  }

  window.broadcastFullSyncNow = function () {
    broadcastLiveSync();
    showToast('📡 已向房間 ' + state.settings.roomCode + ' 推送最新帳本');
  };

  window.applySyncRoom = function () {
    var raw = (document.getElementById('syncRoomInput').value || '').trim().replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
    if (!raw) {
      showToast('請輸入英文或數字房號');
      return;
    }
    state.settings.roomCode = raw;
    persistState(true);
    updateShareRoomUrlField();
    connectLiveSyncRoom();
    broadcastLiveSync();
    showToast('📡 已切換至同步房號：' + raw);
  };

  function updateShareRoomUrlField() {
    var base = window.location.href.split('?')[0].split('#')[0];
    var shareUrl = base + '?room=' + encodeURIComponent(state.settings.roomCode || 'SHG2027');
    var inp = document.getElementById('shareRoomUrlInput');
    if (inp) inp.value = shareUrl;
  }

  window.copyShareRoomLink = function () {
    updateShareRoomUrlField();
    var val = document.getElementById('shareRoomUrlInput').value;
    copyTextToClipboard(val, '📋 已複製 8 人專屬同步連結！發去 WhatsApp 群組即可共用');
  };

  /* ==================== GOOGLE SHEET APPS SCRIPT (Code.gs) SYNC ==================== */

  var gasTimer = null;
  var gasPullInFlight = false;

  function getEffectiveGasUrl() {
    return (state.settings.gasUrl || DEFAULT_GAS_URL || '').trim();
  }

  function updateGasStatusUI(customMsg) {
    var box = document.getElementById('gasSyncStatusBox');
    if (!box) return;
    var url = getEffectiveGasUrl();
    if (customMsg) {
      box.textContent = customMsg;
    } else if (url) {
      box.textContent = '🟢 已連接 Google Drive (Google Sheet) 永久雲端帳本，新帳單與行程會自動雙向同步。';
    } else {
      box.textContent = '🟡 尚未貼上 Google Sheet Web App 網址（目前僅使用即時同步頻道 + 本機瀏覽器暫存）。';
    }
  }

  function scheduleGasPush() {
    if (!getEffectiveGasUrl()) return;
    clearTimeout(gasTimer);
    gasTimer = setTimeout(function () {
      pushToGoogleSheet(true);
    }, 900);
  }

  function pushToGoogleSheet(silent) {
    var url = getEffectiveGasUrl();
    if (!url) return;
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'sync', state: state })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok && res.state) {
          mergeIncomingState(res.state);
          updateGasStatusUI('🟢 Google Drive Sheet 已自動同步（最後更新：' + new Date().toLocaleTimeString() + '）');
          if (!silent) showToast('☁️ Google Sheet 雙向同步成功！');
        } else if (res && res.error && !silent) {
          showToast('⚠️ Google Sheet 回應錯誤：' + res.error);
        }
      })
      .catch(function () {
        if (!silent) showToast('⚠️ Google Sheet 連線失敗，請確認 Apps Script Web App 權限設為「所有人 (Anyone)」');
      });
  }

  window.saveAndPushGoogleSheet = function () {
    state.settings.gasUrl = (document.getElementById('gasUrlInput').value || '').trim();
    state.settings.updatedAt = Date.now();
    persistState(false);
    updateGasStatusUI();
    if (!getEffectiveGasUrl()) {
      showToast('已清除 Google Sheet 網址');
      return;
    }
    pushToGoogleSheet(false);
  };

  window.pullFromGoogleSheet = function (silent) {
    var inpEl = document.getElementById('gasUrlInput');
    var typed = inpEl && inpEl.value ? inpEl.value.trim() : '';
    var url = typed || getEffectiveGasUrl();
    if (!url) {
      if (!silent) showToast('請先貼上 Apps Script Web App 網址');
      return;
    }
    if (gasPullInFlight) return;
    gasPullInFlight = true;
    state.settings.gasUrl = url;
    fetch(url + (url.indexOf('?') === -1 ? '?action=get' : '&action=get') + '&_t=' + Date.now())
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok && res.state) {
          var didChange = mergeIncomingState(res.state);
          updateGasStatusUI('🟢 Google Drive Sheet 已連線（最後同步：' + new Date().toLocaleTimeString() + '）');
          if (!silent) {
            showToast('⬇️ 已從 Google Sheet 拉取並合併最新帳本');
          } else if (didChange) {
            showToast('☁️ 已自動同步 Google Drive 最新旅費帳單');
          }
        }
      })
      .catch(function () {
        if (!silent) showToast('⚠️ 無法讀取 Google Sheet 網址');
      })
      .finally(function () {
        gasPullInFlight = false;
      });
  };

  /* ==================== CSV & JSON EXPORT / IMPORT ==================== */

  window.exportCSV = function () {
    var summary = computeLedgerSummary();
    var headers = ['日期', '日數', '項目', '類別', '幣別', '原幣金額', '日圓(JPY)', '港幣(HKD)', '墊支團友', '分攤模式', '免稅10%', '備註'];
    var rows = [headers.join(',')];

    summary.activeExpenses.forEach(function (e) {
      var cols = [
        e.date || '',
        e.day || '',
        '"' + String(e.title || '').replace(/"/g, '""') + '"',
        '"' + getCategory(e.category).name + '"',
        e.currency,
        e.amount,
        getExpenseJpy(e),
        (getExpenseHkdCents(e) / 100).toFixed(2),
        e.payer,
        e.splitMode,
        e.taxFree ? 'YES' : 'NO',
        '"' + String(e.note || '').replace(/"/g, '""') + '"'
      ];
      rows.push(cols.join(','));
    });

    var blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'hokkaido_8p_expenses_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    showToast('📥 已匯出 CSV 帳單報表');
  };

  window.downloadJsonBackup = function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'hokkaido_trip_backup_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    showToast('⬇️ 已下載完整 JSON 備份');
  };

  window.importJsonBackup = function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var parsed = JSON.parse(String(e.target.result || '{}'));
        mergeIncomingState(parsed);
        broadcastLiveSync();
        closeModal('backupModal');
        showToast('✅ 已成功合併匯入 JSON 備份');
      } catch (err) {
        showToast('JSON 格式錯誤，無法匯入');
      }
    };
    reader.readAsText(file);
  };

  window.resetAllTripData = function () {
    if (!window.confirm('確定要清空本機所有旅費帳單及清數紀錄重頭開始嗎？')) return;
    var room = state.settings.roomCode;
    state = createInitialState();
    state.settings.roomCode = room;
    persistState();
    closeModal('backupModal');
    renderAll();
    showToast('已重置帳本至 HK$0 初始狀態');
  };

  /* ==================== NAVIGATION, POPOVER & MODALS ==================== */

  window.switchView = function (viewName) {
    ui.activeView = viewName;
    ['ledger', 'itinerary', 'checklist', 'settle'].forEach(function (v) {
      var sec = document.getElementById('view-' + v);
      if (sec) sec.hidden = v !== viewName;
    });
    document.querySelectorAll('.v-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
    });
    var dockPlan = document.getElementById('dockBtnPlan');
    var dockSettle = document.getElementById('dockBtnSettle');
    if (dockPlan) dockPlan.classList.toggle('active', viewName === 'itinerary' || viewName === 'checklist');
    if (dockSettle) dockSettle.classList.toggle('active', viewName === 'settle');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.toggleSettingsMenu = function (ev) {
    ev.stopPropagation();
    var pop = document.getElementById('settingsPopover');
    var btn = document.getElementById('gearMenuBtn');
    var isOpen = pop.classList.toggle('open');
    btn.classList.toggle('open', isOpen);
  };

  window.closeSettingsMenu = function () {
    var pop = document.getElementById('settingsPopover');
    var btn = document.getElementById('gearMenuBtn');
    if (pop) pop.classList.remove('open');
    if (btn) btn.classList.remove('open');
  };

  document.addEventListener('click', function (ev) {
    var pop = document.getElementById('settingsPopover');
    var btn = document.getElementById('gearMenuBtn');
    if (pop && pop.classList.contains('open')) {
      if (!pop.contains(ev.target) && (!btn || !btn.contains(ev.target))) {
        closeSettingsMenu();
      }
    }
  });

  window.openModal = function (id) {
    if (id === 'rateBudgetModal') {
      document.getElementById('ratePer100Input').value = getRate();
      document.getElementById('budgetHkdInput').value = state.settings.budgetHkd || 48000;
      document.getElementById('tripNameInput').value = state.settings.tripName || 'SHG Hokkaido 2027';
      document.getElementById('rateSourceText').textContent = state.settings.rateSource || '';
    } else if (id === 'syncModal') {
      document.getElementById('syncRoomInput').value = state.settings.roomCode || 'SHG2027';
      updateShareRoomUrlField();
    } else if (id === 'cloudSheetModal') {
      document.getElementById('gasUrlInput').value = getEffectiveGasUrl();
      updateGasStatusUI();
    } else if (id === 'ocrModal') {
      document.getElementById('geminiKeyInput').value = localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    }
    var el = document.getElementById(id);
    if (el) el.classList.add('open');
  };

  window.closeModal = function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('open');
  };

  window.backdropClose = function (ev, id) {
    if (ev.target && ev.target.id === id) {
      closeModal(id);
    }
  };

  function copyTextToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg);
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(successMsg); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ==================== BOOTSTRAP ==================== */

  function init() {
    populateStaticSelects();
    initSnowCanvas();
    renderAll();
    connectLiveSyncRoom();
    updateGasStatusUI();
    if (getEffectiveGasUrl()) {
      pullFromGoogleSheet(true);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && getEffectiveGasUrl()) {
        pullFromGoogleSheet(true);
      }
    });
    setInterval(function () {
      if (document.visibilityState === 'visible' && getEffectiveGasUrl()) {
        pullFromGoogleSheet(true);
      }
    }, 30000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
