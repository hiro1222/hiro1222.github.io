// =========================================================
// 雨の窓（森の絵・曇り・雨粒）
// =========================================================

// 森と曇りと雨粒の色。淡い雨の森（rain）と、夜の雨の森（night）
const SCENE_COLORS = {
  rain: {
    skyTop: '#EEF4F0', skyMiddle: '#E2ECE6', skyBottom: '#D2E0D6',
    glow: '255, 255, 250', glowStrength: 0.7,   // 霧の向こうの明るさ
    mist: '238, 243, 240',                      // 霧の色（r, g, b）
    farTree: '#C8D8D1', farTrunk: '#BDCFC6',
    midTree: '#A6BFB2', midShade: 'rgba(120, 150, 135, 0.35)',
    midLeaf: 'rgba(158, 185, 169, 0.95)', midLeafLight: 'rgba(190, 210, 196, 0.85)',
    nearTree: '#6F8E80', nearShade: 'rgba(70, 98, 86, 0.45)',
    thinTree: '#86A395', thinShade: 'rgba(90, 120, 105, 0.3)', vine: '#7A988A',
    canopy: 'rgba(108, 138, 122, 0.92)', canopyLight: 'rgba(140, 168, 150, 0.85)',
    fern: '#8EAA9A', fernDark: '#7C998A',
    bigLeafLeft: 'rgba(104, 134, 119, 0.92)', bigLeafRight: 'rgba(112, 142, 127, 0.92)',
    leafVein: 'rgba(255, 255, 255, 0.16)',
    haze: 'rgba(236, 241, 238, 0.5)',           // 曇りの白
    dropTop: 'rgba(40, 64, 54, 0.5)', dropMiddle: 'rgba(150, 172, 160, 0.14)', dropBottom: 'rgba(255, 255, 255, 0.72)',
    dropRim: 'rgba(30, 48, 42, 0.42)', dropShine: 'rgba(255, 255, 255, 0.92)',
    ring: 'rgba(30, 48, 43, 0.6)'               // 長押しで拭き始めた時の輪
  },
  night: {
    skyTop: '#0F1A24', skyMiddle: '#172734', skyBottom: '#0A131A',
    glow: '125, 184, 209', glowStrength: 0.16,  // 雲の向こうの月明かり
    mist: '52, 76, 92',
    farTree: '#12202A', farTrunk: '#15242E',
    midTree: '#0C171F', midShade: 'rgba(0, 0, 0, 0.3)',
    midLeaf: 'rgba(12, 24, 32, 0.95)', midLeafLight: 'rgba(30, 50, 62, 0.8)',
    nearTree: '#070E13', nearShade: 'rgba(125, 184, 209, 0.07)',
    thinTree: '#0A141B', thinShade: 'rgba(125, 184, 209, 0.05)', vine: '#0A151C',
    canopy: 'rgba(6, 13, 18, 0.95)', canopyLight: 'rgba(22, 38, 48, 0.85)',
    fern: '#0C171E', fernDark: '#08121A',
    bigLeafLeft: 'rgba(6, 13, 18, 0.96)', bigLeafRight: 'rgba(9, 18, 24, 0.96)',
    leafVein: 'rgba(125, 184, 209, 0.14)',
    haze: 'rgba(60, 84, 104, 0.45)',
    dropTop: 'rgba(5, 10, 16, 0.4)', dropMiddle: 'rgba(60, 84, 100, 0.1)', dropBottom: 'rgba(160, 198, 220, 0.4)',
    dropRim: 'rgba(0, 0, 0, 0.3)', dropShine: 'rgba(225, 238, 246, 0.8)',
    ring: 'rgba(227, 233, 238, 0.7)'
  }
};
let scene = SCENE_COLORS.rain;
if (document.documentElement.dataset.pal === 'night') {
  scene = SCENE_COLORS.night;
}

const heroElement = document.getElementById('hero'); // 作品のページには無い
const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reduceMotion = reduceMotionQuery.matches;

const forestCanvas = document.getElementById('forestCanvas');
const fogCanvas = document.getElementById('fogCanvas');
const dropCanvas = document.getElementById('dropCanvas');
const forestContext = forestCanvas.getContext('2d');
const fogContext = fogCanvas.getContext('2d');
const dropContext = dropCanvas.getContext('2d');

const FOG_VIEW_SCALE = 0.5;     // 曇りの絵は半分の細かさで十分（ぼけているので）
let sceneryMapScale = 0.5;      // 景色の曇りの地図はページの半分の細かさ（長いページでは下げる）
const SCENERY_MAP_MAX_PIXELS = 6000000;
const REGROW_DELAY_MS = 5000;   // 開いてからしばらくは曇りを戻さない
const REGROW_EVERY_MS = 133;    // この間隔で曇りを少し戻す
const REGROW_ALPHA = 0.03;      // 1 回に戻す濃さ（残りの 3%）
const REGROW_FINISH = 0.006;    // 8 ビットで止まらず戻りきるよう、毎回少しだけ足す
// 人が拭いた所は曇りを戻さない（2026-12-08 本人「窓固定だからさ 曇りの解消を戻らないようにして1度拭ったらもう消えたままにしよう」）
// 曇りが戻るのは雨粒が流れた跡だけ。false にすると前と同じ（人が拭いた所も 5 秒後から曇り直す）
const KEEP_USER_WIPES = true;
// 雨はガラスの外側、曇りは内側（2026-12-09 本人「前にガラスがあるとしてその裏側に雨 表は曇り」）
// 外を流れる雨粒は、内側の曇りを晴らさない。曇った所では雨粒もぼけて見える（描く所は glass.js）
// false にすると前と同じ（雨粒と曇りが同じ面。雨粒は曇りの上にくっきり、流れた跡は曇りが晴れる）
const RAIN_OUTSIDE = true;
// 外側の濡れた筋（RAIN_OUTSIDE の時）: 流れた雨粒の通り道に残る薄い水の膜。少しずつ乾いて消える（描くのは glass.js）
const WET_STRENGTH = 0.3;       // 筋を 1 回なぞる濃さ
const WET_DRY_EVERY_MS = 133;   // この間隔で少し乾かす
const WET_DRY_STEP = 4;         // 1 回に乾かす量（0〜255 のうち。しっかり濡れた筋が 8 秒ほどで消える）
const WET_DRY_TIME_MS = 9000;   // 最後に筋を付けてから、これだけたてば全部乾いている
const SLIDE_RADIUS = 4.6;       // これより大きい粒は流れ落ちる
const MAX_SLIDING = 10;
const MERGE_TOUCH = 1.4;        // 止まっている粒どうしが、半径の和のこの倍まで近づいたら 1 つにする（見た目の半径は動きの半径より大きいので）
const TRAIL_STRENGTH = 0.1;     // 粒の跡は 1 回でうっすら（1 本で 4 分の 1 ほど晴れる）
const FRAME_MIN_MS = 15;        // 雨の動きは 1 秒 60 コマまで（120Hz の画面でも重さは同じ）

// 窓とスクロールの関係。ページの html に data-glass があればそれを使う（確認用サイトは 'fixed'）
//   'page' : 曇り・雨粒・拭いた跡はページに貼りつく。景色は画面に止まる
//   'tall' : 曇り・雨粒・拭いた跡はページに貼りつく。景色も奥でゆっくり動く（縦に長い窓を見ている形）
//   'fixed': 曇り・雨粒・拭いた跡は画面に止まる。景色だけ奥でゆっくり動く（画面が 1 枚の窓）
let glassMode = 'page';
if (document.documentElement.dataset.glass) {
  glassMode = document.documentElement.dataset.glass;
}
const FOREST_SPEED = 0.2;        // 森が動く速さ（スクロールの 2 割）
const FOREST_TRAVEL_MAX = 1.0;   // 森が動く道のりは画面の高さまで（森の絵が大きくなりすぎないように）

// 景色の種類。ページの html に data-scenery があればそれを使う（確認用サイトは 'house'）
//   'forest': 雨の森
//   'house' : 家の窓から見る景色。明るい方は梅雨の和風の庭、暗い方は雨の夜の都会
let sceneryKind = 'forest';
if (document.documentElement.dataset.scenery) {
  sceneryKind = document.documentElement.dataset.scenery;
}
// 見比べ用: URL に ?scenery=house を付けると、前の描いた景色に戻せる
const sceneryFromUrl = new URLSearchParams(location.search).get('scenery');
if (sceneryFromUrl) {
  sceneryKind = sceneryFromUrl;
}

// 写真の景色（sceneryKind が 'photo' の時）。明るい方は梅雨の庭、暗い方は夜の街
//   src   : 写真の場所（engine.js から見た場所）
//   focusX: 横が余って切る時、どこを残すか（0 = 左端、0.5 = まん中、1 = 右端）
//   color : 写真が届くまで塗っておく色（写真全体の平均の色）
//   wash  : 写真の上に薄く重ねる色（淡くする）。washAlpha がその濃さ（0 で写真のまま）
const PHOTO_SCENES = {
  day: { src: '../img/bg/bg-day.webp', focusX: 0.75, color: '#314C4B', wash: '236, 241, 238', washAlpha: 0.25, image: null, ready: false },
  night: { src: '../img/bg/bg-night.webp', focusX: 0.2, color: '#1E1819', wash: '20, 28, 36', washAlpha: 0, image: null, ready: false }
};
// 試作の見比べ用: ?wash=0.3 で淡くする濃さを替える（今の明るさの写真だけ）
const washFromUrl = new URLSearchParams(location.search).get('wash');
const engineScriptUrl = document.currentScript ? document.currentScript.src : location.href;

let viewWidth = 0;
let viewHeight = 0;
let pixelRatio = 1;
let forestPaintedHeight = 0;
let forestHeight = 0;           // 森の絵の高さ（画面の px）。森が動く時は画面より高い
const sceneryMap = document.createElement('canvas');
const sceneryMapContext = sceneryMap.getContext('2d');
// 人が拭いた所の地図（曇りの地図と同じ座標。濃いほど、しっかり拭いた所）。KEEP_USER_WIPES の時だけ使う
// 曇りの地図とは分けて持ち、描く時に曇りから抜く（曇りの地図の方は雨粒の跡だけが戻っていく）
const userWipeMap = document.createElement('canvas');
const userWipeMapContext = userWipeMap.getContext('2d');
// 外側の濡れた筋の地図（曇りの地図と同じ座標）。白が乾いた所、黒いほど濡れている。
// 乾かす時は白を足していく（掛け算で薄めると、薄い筋が 0 にならずに残るため）
const wetMap = document.createElement('canvas');
const wetMapContext = wetMap.getContext('2d');
let lastDry = 0;
let wetChanged = true;   // 筋の地図が変わったら true（glass.js が見て GPU へ送り直す）
let wetDryUntil = 0;     // この時刻までは乾かし続ける
let blurredForest = null;
let drops = [];
let running = false;
let pageVisible = !document.hidden;
let onScreen = true;
let lastTime = 0;
let lastRegrow = 0;
let lastDrawnScroll = -1;
const startTime = performance.now();
let drawRequested = false;
let lastPointer = null;
let touchStroke = null;

// よく使われる小さな乱数の式（mulberry32）。同じ種なら毎回同じ森になる
function makeRandom(seed) {
  let state = seed >>> 0;
  return function () {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
const dropRandom = Math.random;

function measureView() {
  viewWidth = document.documentElement.clientWidth;
  viewHeight = window.innerHeight;
  // 細かすぎると重いので 1.5 倍まで
  pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
}

function sizeCanvas(canvas, scale) {
  canvas.width = Math.max(1, Math.ceil(viewWidth * scale));
  canvas.height = Math.max(1, Math.ceil(viewHeight * scale));
  canvas.style.width = viewWidth + 'px';
  canvas.style.height = viewHeight + 'px';
}

// ---- 窓とスクロール ----

// 窓（曇りの地図・雨粒）の座標は、ページに貼りつく時はページの座標、画面に止まる時は画面の座標。
// 窓の座標の上端が、ページのどこにあるか
function glassScroll() {
  if (glassMode === 'fixed') {
    return 0;
  }
  return window.scrollY;
}

// 窓の高さ（曇りの地図の高さ）
function glassHeight() {
  if (glassMode === 'fixed') {
    return viewHeight;
  }
  return document.documentElement.scrollHeight;
}

// ページの座標の y を、窓の座標に直す（マウス・指で拭く時）
function pageToGlassY(pageY) {
  return pageY - window.scrollY + glassScroll();
}

// 森が動く道のり（画面の px）。ページのいちばん下に着いた時に、森のいちばん下が見える
function forestTravel() {
  if (glassMode === 'page' || reduceMotion) {
    return 0;
  }
  const scrollRange = Math.max(0, document.documentElement.scrollHeight - viewHeight);
  return Math.round(Math.min(scrollRange * FOREST_SPEED, viewHeight * FOREST_TRAVEL_MAX));
}

// 今、森の絵の上から何 px の所が画面の上端に来ているか
function forestOffset() {
  const travel = forestHeight - viewHeight;
  if (glassMode === 'page' || travel <= 0) {
    return 0;
  }
  const scrollRange = Math.max(1, document.documentElement.scrollHeight - viewHeight);
  return Math.min(travel, travel * window.scrollY / scrollRange);
}

// 森の絵をスクロールに合わせてずらす（森が止まっている形では何もしない）
function moveForest() {
  if (glassMode === 'page') {
    return;
  }
  forestCanvas.style.transform = 'translateY(' + (-forestOffset()).toFixed(1) + 'px)';
}

// 試作の切り替え: 窓とスクロールの関係を替えて、雨の窓を作り直す
function setGlassMode(mode) {
  glassMode = mode;
  setupAll();
  requestDraw();
}

// 試作の切り替え: 景色の種類を替えて、雨の窓を作り直す
function setSceneryKind(kind) {
  sceneryKind = kind;
  setupAll();
  requestDraw();
}

// 元の絵の (sx, sy, sw, sh) を、行き先の (dx, dy, dw, dh) に描く。元の絵の外にはみ出た分は描かない
function drawSlice(g, source, sx, sy, sw, sh, dx, dy, dw, dh) {
  const scaleX = dw / sw;
  const scaleY = dh / sh;
  const left = Math.max(0, sx);
  const top = Math.max(0, sy);
  const right = Math.min(source.width, sx + sw);
  const bottom = Math.min(source.height, sy + sh);
  if (right <= left || bottom <= top) {
    return;
  }
  g.drawImage(
    source,
    left, top, right - left, bottom - top,
    dx + (left - sx) * scaleX, dy + (top - sy) * scaleY, (right - left) * scaleX, (bottom - top) * scaleY
  );
}

// ---- 森の絵（一度だけ描く） ----

function mistColor(strength) {
  return 'rgba(' + scene.mist + ', ' + strength + ')';
}

// 葉のかたまり: 小さな丸をたくさん重ねる
function paintLeafCluster(g, centerX, centerY, spreadX, spreadY, minSize, maxSize, count, color, random) {
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random());
    const x = centerX + Math.cos(angle) * spreadX * distance;
    const y = centerY + Math.sin(angle) * spreadY * distance;
    const size = minSize + random() * (maxSize - minSize);
    g.beginPath();
    g.arc(x, y, size, 0, Math.PI * 2);
    g.fill();
  }
}

// 幹: 上へ少し細くなり、根元は板根（熱帯の木の広がった根）
function paintTrunk(g, baseX, topY, width, lean, height, color, shadeColor) {
  const topX = baseX + lean;
  const flareStart = height * 0.86;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(topX - width * 0.4, topY);
  g.lineTo(topX + width * 0.4, topY);
  g.lineTo(baseX + width * 0.5, flareStart);
  g.quadraticCurveTo(baseX + width * 0.6, height * 0.97, baseX + width * 1.6, height + 20);
  g.lineTo(baseX - width * 1.6, height + 20);
  g.quadraticCurveTo(baseX - width * 0.6, height * 0.97, baseX - width * 0.5, flareStart);
  g.closePath();
  g.fill();
  // 右側の陰（夜は月明かりの縁）
  if (shadeColor) {
    g.fillStyle = shadeColor;
    g.beginPath();
    g.moveTo(topX + width * 0.08, topY);
    g.lineTo(topX + width * 0.4, topY);
    g.lineTo(baseX + width * 0.5, flareStart);
    g.lineTo(baseX + width * 0.12, flareStart);
    g.closePath();
    g.fill();
  }
}

// 垂れ下がる蔓
function paintVine(g, startX, startY, length, sway, color, lineWidth) {
  g.strokeStyle = color;
  g.lineWidth = lineWidth;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(startX, startY);
  g.bezierCurveTo(
    startX + sway, startY + length * 0.35,
    startX - sway * 0.6, startY + length * 0.7,
    startX + sway * 0.3, startY + length
  );
  g.stroke();
}

// 横に流れる霧の帯
function paintMistBand(g, width, centerY, thickness, strength) {
  const band = g.createLinearGradient(0, centerY - thickness, 0, centerY + thickness);
  band.addColorStop(0, mistColor(0));
  band.addColorStop(0.5, mistColor(strength));
  band.addColorStop(1, mistColor(0));
  g.fillStyle = band;
  g.fillRect(0, centerY - thickness, width, thickness * 2);
}

// 全体にかかる霧
function paintVeil(g, width, height, strength) {
  g.fillStyle = mistColor(strength);
  g.fillRect(0, 0, width, height);
}

// 羊歯: 曲がった軸に、細い葉を左右に並べる
function paintFern(g, baseX, baseY, length, direction, color, random) {
  const bend = direction * length * (0.5 + random() * 0.35);
  const tipX = baseX + bend;
  const tipY = baseY - length * (0.75 + random() * 0.2);
  const controlX = baseX + bend * 0.1;
  const controlY = baseY - length * 0.85;
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(baseX, baseY);
  g.quadraticCurveTo(controlX, controlY, tipX, tipY);
  g.stroke();
  const leafCount = 16;
  for (let i = 1; i < leafCount; i++) {
    const t = i / leafCount;
    const x = (1 - t) * (1 - t) * baseX + 2 * (1 - t) * t * controlX + t * t * tipX;
    const y = (1 - t) * (1 - t) * baseY + 2 * (1 - t) * t * controlY + t * t * tipY;
    // 軸の向き（曲線の接線）
    const tangentX = 2 * (1 - t) * (controlX - baseX) + 2 * t * (tipX - controlX);
    const tangentY = 2 * (1 - t) * (controlY - baseY) + 2 * t * (tipY - controlY);
    const axisAngle = Math.atan2(tangentY, tangentX);
    const leafLength = length * 0.13 * (1 - t * 0.75);
    for (const side of [-1, 1]) {
      const leafAngle = axisAngle + side * 1.05;
      const leafX = x + Math.cos(leafAngle) * leafLength * 0.5;
      const leafY = y + Math.sin(leafAngle) * leafLength * 0.5;
      g.beginPath();
      g.ellipse(leafX, leafY, leafLength * 0.5, leafLength * 0.13 + 0.6, leafAngle, 0, Math.PI * 2);
      g.fill();
    }
  }
}

// 大きな葉（里芋の葉のような形）
function paintBigLeaf(g, x, y, size, angle, color) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(size * 0.36, -size * 0.12, size * 0.4, -size * 0.7, 0, -size);
  g.bezierCurveTo(-size * 0.4, -size * 0.7, -size * 0.36, -size * 0.12, 0, 0);
  g.fill();
  g.strokeStyle = scene.leafVein;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -size * 0.92);
  g.stroke();
  g.restore();
}

// sizeHeight: 足もとの羊歯と大きな葉の大きさを決める高さ（森が動く時も画面の高さのまま）
function paintForest(g, width, height, sizeHeight) {
  const random = makeRandom(20261207);

  // 地: 上と下は暗め、まん中は霧で明るい
  const sky = g.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, scene.skyTop);
  sky.addColorStop(0.5, scene.skyMiddle);
  sky.addColorStop(1, scene.skyBottom);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  // 霧の向こうの明るさ
  const glowRadius = Math.max(width, height) * 0.6;
  const glow = g.createRadialGradient(width * 0.62, height * 0.18, 0, width * 0.62, height * 0.18, glowRadius);
  glow.addColorStop(0, 'rgba(' + scene.glow + ', ' + scene.glowStrength + ')');
  glow.addColorStop(1, 'rgba(' + scene.glow + ', 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, width, height);

  // 奥の木々: 低い森の線と細い幹
  const farLine = height * 0.4;
  for (let x = -40; x < width + 40; x += 30 + random() * 26) {
    paintLeafCluster(g, x, farLine + (random() - 0.35) * height * 0.1, 44, 30, 8, 20, 14, scene.farTree, random);
  }
  g.fillStyle = scene.farTree;
  g.fillRect(0, farLine + height * 0.04, width, height - farLine);
  for (let x = random() * 60; x < width; x += 60 + random() * 90) {
    const top = farLine - height * 0.25 * random();
    paintTrunk(g, x, top, 3 + random() * 4, (random() - 0.5) * 10, height, scene.farTrunk, null);
  }
  paintMistBand(g, width, height * 0.52, height * 0.3, 0.62);
  paintVeil(g, width, height, 0.18);

  // 中の木々: 幹と、上のほうの葉のかたまり、蔓
  for (let x = 40 + random() * 80; x < width; x += 150 + random() * 170) {
    const trunkWidth = 9 + random() * 8;
    paintTrunk(g, x, -20, trunkWidth, (random() - 0.5) * 30, height, scene.midTree, scene.midShade);
    const crownCount = 2 + Math.floor(random() * 3);
    for (let i = 0; i < crownCount; i++) {
      const crownX = x + (random() - 0.5) * 120;
      const crownY = height * (0.02 + random() * 0.26);
      paintLeafCluster(g, crownX, crownY, 80, 40, 6, 15, 52, scene.midLeaf, random);
      // 上側に明るい葉を重ねて丸みを出す
      paintLeafCluster(g, crownX - 10, crownY - 14, 62, 26, 4, 10, 26, scene.midLeafLight, random);
    }
    if (random() < 0.8) {
      paintVine(g, x + (random() - 0.5) * 60, height * 0.1, height * (0.25 + random() * 0.35), 20 + random() * 30, scene.midTree, 1.6);
    }
  }
  paintMistBand(g, width, height * 0.72, height * 0.26, 0.45);
  paintVeil(g, width, height, 0.06);

  // 手前: 両端の太い幹、垂れる蔓、上の葉
  const nearWidth = Math.max(30, width * 0.045);
  paintTrunk(g, width * 0.05, -20, nearWidth, 14, height, scene.nearTree, scene.nearShade);
  paintTrunk(g, width * 0.94, -20, nearWidth * 0.8, -18, height, scene.nearTree, scene.nearShade);
  if (width > 900) {
    paintTrunk(g, width * 0.36, -20, nearWidth * 0.45, 8, height, scene.thinTree, scene.thinShade);
  }
  for (let i = 0; i < 4; i++) {
    paintVine(g, width * 0.05 + random() * nearWidth * 3, -10, height * (0.3 + random() * 0.4), 30 + random() * 40, scene.vine, 2.2);
  }
  for (let i = 0; i < 3; i++) {
    paintVine(g, width * 0.94 - random() * nearWidth * 3, -10, height * (0.25 + random() * 0.4), 30 + random() * 40, scene.vine, 2.2);
  }
  paintLeafCluster(g, width * 0.12, -height * 0.02, width * 0.2, height * 0.1, 6, 16, 150, scene.canopy, random);
  paintLeafCluster(g, width * 0.12, height * 0.03, width * 0.17, height * 0.06, 4, 10, 60, scene.canopyLight, random);
  paintLeafCluster(g, width * 0.88, -height * 0.02, width * 0.18, height * 0.09, 6, 16, 130, scene.canopy, random);
  paintLeafCluster(g, width * 0.88, height * 0.03, width * 0.15, height * 0.05, 4, 10, 50, scene.canopyLight, random);

  // 足もとの羊歯
  for (let x = -20; x < width + 20; x += 22 + random() * 26) {
    const length = sizeHeight * (0.1 + random() * 0.15);
    let direction = 1;
    if (random() < 0.5) {
      direction = -1;
    }
    let color = scene.fern;
    if (random() < 0.4) {
      color = scene.fernDark;
    }
    paintFern(g, x, height + 6, length, direction, color, random);
  }
  // 手前の角の大きな葉
  const leafSize = Math.min(width, sizeHeight) * 0.34;
  const leftLeaves = [[0.05, 0.75], [0.2, 0.35], [0.32, 1.05], [0.42, 0.05]];
  for (const leaf of leftLeaves) {
    paintBigLeaf(g, leafSize * leaf[0], height + leafSize * 0.12, leafSize * (0.8 + random() * 0.3), leaf[1], scene.bigLeafLeft);
  }
  const rightLeaves = [[0.05, -0.8], [0.22, -0.3], [0.36, -1.0]];
  for (const leaf of rightLeaves) {
    paintBigLeaf(g, width - leafSize * leaf[0], height + leafSize * 0.12, leafSize * (0.75 + random() * 0.3), leaf[1], scene.bigLeafRight);
  }
}

// ---- 家の窓から見る景色（試作。明るい方は梅雨の和風の庭、暗い方は雨の夜の都会） ----
// 上の方（軒先・空・塀・遠くの景色）は画面の高さ（sizeHeight）で置く。絵が縦に長くても最初の画面に入るように。
// 画面より下に伸びた分（景色が動く形）は、下へ行くほど手前の物で埋める。物の大きさも画面の高さで決める

// 庭の色（淡い雨の森に合わせた、くすんだ色）
const GARDEN_COLORS = {
  skyTop: '#EDF2EF', skyBottom: '#DDE7E1',
  farTree: '#C9D8CF',                                   // 塀の向こうの森（霧でうすい）
  wall: '#E5E3DA', wallShade: 'rgba(110, 112, 98, 0.18)',
  roofTile: '#8E9A98', roofLine: 'rgba(55, 68, 66, 0.35)',
  hedge: '#93AD9E', hedgeLight: 'rgba(176, 199, 184, 0.85)', hedgeShade: 'rgba(80, 105, 92, 0.25)',
  mapleTrunk: '#8B8479', mapleLeaf: 'rgba(146, 180, 138, 0.92)', mapleLeafLight: 'rgba(184, 208, 168, 0.85)',
  stone: '#B8BBB4', stoneShade: 'rgba(90, 96, 90, 0.28)', stoneDark: '#868B84',
  moss: '#B2C4AE', mossNear: '#93AA90',
  steppingStone: '#C9CCC5', steppingShadow: 'rgba(85, 100, 88, 0.3)', steppingShine: 'rgba(255, 255, 255, 0.28)',
  puddle: 'rgba(228, 237, 233, 0.95)', puddleRim: 'rgba(110, 128, 116, 0.35)',
  ripple: 'rgba(255, 255, 255, 0.75)', rippleShade: 'rgba(100, 122, 112, 0.25)',
  hydrangeaLeaf: '#86A08F', hydrangeaLeafDark: '#738E7E',
  hydrangeaBlue: ['#A6ACCF', '#98A1C6', '#B8BDDA', '#AEB6D4'],
  hydrangeaPink: ['#D7B7C3', '#E3C9D2', '#CDAEBB', '#DCC0CA'],
  eaves: '#7B786F', eavesUnder: '#9A968C', rafter: 'rgba(70, 66, 58, 0.3)',
  drip: 'rgba(255, 255, 255, 0.85)', dripEdge: 'rgba(70, 82, 76, 0.45)'
};

// 都会の色（夜の紺に合わせる。灯りは月明かりと同じ水色と、暖かい色を少し）
const CITY_COLORS = {
  skyTop: '#0B141E', skyBottom: '#1F2D3A',
  cloud: 'rgba(66, 86, 104, 0.4)', cloudLit: 'rgba(150, 128, 112, 0.2)',
  glowWarm: '255, 190, 140', glowCool: '125, 184, 209',
  farBuilding: '#18242F', midBuilding: '#111B24', nearBuilding: '#0A1218',
  windowWarm: 'rgba(255, 206, 150, 0.85)', windowCool: 'rgba(170, 212, 232, 0.7)', windowOff: 'rgba(34, 48, 60, 0.75)',
  farLight: 'rgba(255, 214, 165, 0.7)', farLightCool: 'rgba(160, 205, 228, 0.6)', aviationLight: '#E5484D',
  road: '#0C141B', curb: 'rgba(150, 172, 184, 0.2)',
  lampPole: '#1E2932', lampGlow: '255, 200, 140',
  headLight: 'rgba(255, 245, 225, 0.95)', tailLight: 'rgba(235, 72, 72, 0.9)'
};

// 景色を描く。森か、家の窓から見る景色（明るい方は庭、暗い方は都会）
function paintScenery(g, width, height, sizeHeight) {
  if (sceneryKind === 'photo') {
    paintPhoto(g, width, height);
    return;
  }
  if (sceneryKind === 'forest') {
    paintForest(g, width, height, sizeHeight);
    return;
  }
  if (scene === SCENE_COLORS.night) {
    paintCity(g, width, height, sizeHeight);
  } else {
    paintGarden(g, width, height, sizeHeight);
  }
}

// ---- 写真の景色 ----

// 今の明るさで使う写真
function currentPhoto() {
  if (scene === SCENE_COLORS.night) {
    return PHOTO_SCENES.night;
  }
  return PHOTO_SCENES.day;
}

// 写真を読み込み始める。届いたのが今の明るさの写真なら、景色を描き直す
function loadPhoto(photo) {
  const image = new Image();
  image.decoding = 'async';
  image.addEventListener('load', function () {
    photo.ready = true;
    if (sceneryKind === 'photo' && currentPhoto() === photo) {
      drawForest();
      requestDraw();
    }
  });
  image.src = new URL(photo.src, engineScriptUrl).href;
  photo.image = image;
}

// 写真を、絵の大きさ（width × height）を隙間なく覆うように描く。はみ出た分は切る
function paintPhoto(g, width, height) {
  const photo = currentPhoto();
  g.fillStyle = photo.color;
  g.fillRect(0, 0, width, height);
  if (!photo.image) {
    loadPhoto(photo);
  }
  if (!photo.ready) {
    return;
  }
  const image = photo.image;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  const left = (width - drawWidth) * photo.focusX;
  const top = (height - drawHeight) * 0.5;
  g.drawImage(image, left, top, drawWidth, drawHeight);
  let washAlpha = photo.washAlpha;
  if (washFromUrl !== null) {
    washAlpha = Number(washFromUrl);
  }
  if (washAlpha > 0) {
    g.fillStyle = 'rgba(' + photo.wash + ', ' + washAlpha + ')';
    g.fillRect(0, 0, width, height);
  }
}

// ---- 和風の庭 ----

// 塀の上の瓦屋根（y が屋根の下の端）
function paintTileRoof(g, width, y, thickness) {
  const color = GARDEN_COLORS;
  g.fillStyle = color.roofTile;
  g.fillRect(0, y - thickness * 0.7, width, thickness * 0.7);
  // 瓦の継ぎ目と、軒の丸い瓦
  g.strokeStyle = color.roofLine;
  g.lineWidth = 1;
  const step = Math.max(6, thickness * 0.9);
  for (let x = 0; x < width; x += step) {
    g.beginPath();
    g.moveTo(x, y - thickness * 0.7);
    g.lineTo(x, y);
    g.stroke();
    g.fillStyle = color.roofTile;
    g.beginPath();
    g.arc(x + step / 2, y, thickness * 0.22, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // 屋根の下の陰
  g.fillStyle = color.wallShade;
  g.fillRect(0, y, width, thickness * 0.5);
}

// 石灯籠（baseX, groundY が足もと、size が全体の高さ）
function paintStoneLantern(g, baseX, groundY, size) {
  const color = GARDEN_COLORS;
  // 下から: 台 → 竿（柱）→ 中台 → 火袋（灯りの入る所）→ 笠 → 宝珠
  const parts = [
    { name: 'base', width: 0.42, height: 0.08 },
    { name: 'pillar', width: 0.16, height: 0.34 },
    { name: 'platform', width: 0.36, height: 0.07 },
    { name: 'lightBox', width: 0.26, height: 0.17 },
    { name: 'roof', width: 0.62, height: 0.12 },
    { name: 'jewel', width: 0.12, height: 0.08 }
  ];
  let y = groundY;
  parts.forEach(function (part) {
    const partWidth = size * part.width;
    const partHeight = size * part.height;
    const left = baseX - partWidth / 2;
    const top = y - partHeight;
    g.fillStyle = color.stone;
    if (part.name === 'roof') {
      // 笠: 端が少し反った屋根
      g.beginPath();
      g.moveTo(left, y);
      g.quadraticCurveTo(baseX, top - partHeight * 0.2, left + partWidth, y);
      g.closePath();
      g.fill();
    } else if (part.name === 'jewel') {
      g.beginPath();
      g.arc(baseX, y - partHeight / 2, partWidth / 2, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillRect(left, top, partWidth, partHeight);
    }
    // 右側の陰
    g.fillStyle = color.stoneShade;
    g.fillRect(baseX + partWidth * 0.18, top, partWidth * 0.32, partHeight);
    if (part.name === 'lightBox') {
      // 火袋の窓（灯りは入っていない）
      g.fillStyle = color.stoneDark;
      g.fillRect(baseX - partWidth * 0.22, top + partHeight * 0.25, partWidth * 0.44, partHeight * 0.5);
    }
    y = top;
  });
}

// 紫陽花の茂み（centerX, groundY が根もと、size が茂みの幅のめやす）
function paintHydrangea(g, centerX, groundY, size, colors, random) {
  const color = GARDEN_COLORS;
  // 葉: 茂みの形に重ねる
  for (let i = 0; i < 14; i++) {
    const x = centerX + (random() - 0.5) * size * 1.1;
    const y = groundY - random() * size * 0.55;
    let leafColor = color.hydrangeaLeaf;
    if (random() < 0.4) {
      leafColor = color.hydrangeaLeafDark;
    }
    g.fillStyle = leafColor;
    g.beginPath();
    g.ellipse(x, y, size * 0.13, size * 0.07, (random() - 0.5) * 1.2, 0, Math.PI * 2);
    g.fill();
  }
  // 花: 小さな花びらが丸く集まった毬を、いくつか
  const headCount = 3 + Math.floor(random() * 3);
  for (let i = 0; i < headCount; i++) {
    const headX = centerX + (random() - 0.5) * size * 0.9;
    const headY = groundY - size * (0.3 + random() * 0.35);
    const headRadius = size * (0.13 + random() * 0.06);
    for (let j = 0; j < 26; j++) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * headRadius;
      const x = headX + Math.cos(angle) * distance;
      const y = headY + Math.sin(angle) * distance * 0.85;
      g.fillStyle = colors[Math.floor(random() * colors.length)];
      g.beginPath();
      g.arc(x, y, headRadius * (0.18 + random() * 0.12), 0, Math.PI * 2);
      g.fill();
    }
  }
}

// 水たまりと波紋（centerX, centerY が真ん中、size が横の半径）
function paintPuddle(g, centerX, centerY, size, random) {
  const color = GARDEN_COLORS;
  g.fillStyle = color.puddleRim;
  g.beginPath();
  g.ellipse(centerX, centerY + size * 0.03, size * 1.03, size * 0.36, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color.puddle;
  g.beginPath();
  g.ellipse(centerX, centerY, size, size * 0.33, 0, 0, Math.PI * 2);
  g.fill();
  // 雨粒が落ちた所の輪（2 重）
  g.lineWidth = Math.max(1, size * 0.012);
  for (let i = 0; i < 4; i++) {
    const x = centerX + (random() - 0.5) * size * 1.2;
    const y = centerY + (random() - 0.5) * size * 0.3;
    const ringRadius = size * (0.08 + random() * 0.14);
    for (let ring = 1; ring <= 2; ring++) {
      const radius = ringRadius * ring * 0.6;
      g.strokeStyle = color.ripple;
      g.beginPath();
      g.ellipse(x, y, radius, radius * 0.34, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = color.rippleShade;
      g.beginPath();
      g.ellipse(x, y + radius * 0.06, radius, radius * 0.34, 0, 0, Math.PI);
      g.stroke();
    }
  }
}

// 青もみじ: 細い幹と、横に広がる葉の層（baseX, baseY が根もと、crownY が葉の真ん中の高さ）
function paintMaple(g, baseX, baseY, crownY, unit, random) {
  const color = GARDEN_COLORS;
  g.strokeStyle = color.mapleTrunk;
  g.lineCap = 'round';
  g.lineWidth = Math.max(3, unit * 0.012);
  g.beginPath();
  g.moveTo(baseX, baseY);
  g.bezierCurveTo(
    baseX - unit * 0.04, baseY - (baseY - crownY) * 0.4,
    baseX + unit * 0.05, crownY + unit * 0.1,
    baseX - unit * 0.02, crownY
  );
  g.stroke();
  // 枝: 左右かわりばんこに
  g.lineWidth = Math.max(2, unit * 0.006);
  for (let i = 0; i < 4; i++) {
    const fromY = crownY + unit * (0.03 + i * 0.035);
    let side = 1;
    if (i % 2 === 1) {
      side = -1;
    }
    g.beginPath();
    g.moveTo(baseX, fromY);
    g.lineTo(baseX + side * unit * (0.12 + random() * 0.08), fromY - unit * 0.04);
    g.stroke();
  }
  // 葉の層
  for (let layer = 0; layer < 5; layer++) {
    const layerY = crownY - unit * 0.06 + layer * unit * 0.045;
    const layerX = baseX + (random() - 0.5) * unit * 0.12;
    paintLeafCluster(g, layerX, layerY, unit * 0.2, unit * 0.035, 3, 8, 70, color.mapleLeaf, random);
    paintLeafCluster(g, layerX - unit * 0.02, layerY - unit * 0.012, unit * 0.15, unit * 0.02, 2, 6, 34, color.mapleLeafLight, random);
  }
}

// 軒先（窓のすぐ外の屋根の端）と、落ちかけの雨だれ。上の帯の下からのぞく深さにする
function paintEaves(g, width, unit, random) {
  const color = GARDEN_COLORS;
  const eavesDepth = unit * 0.11;
  const edgeBoard = unit * 0.016;
  g.fillStyle = color.eavesUnder;
  g.fillRect(0, 0, width, eavesDepth);
  // 軒の裏の垂木
  g.strokeStyle = color.rafter;
  g.lineWidth = 2;
  for (let x = unit * 0.03; x < width; x += unit * 0.07) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, eavesDepth - edgeBoard);
    g.stroke();
  }
  g.fillStyle = color.eaves;
  g.fillRect(0, eavesDepth - edgeBoard, width, edgeBoard);
  // 板の端にたまった粒と、その下を落ちていく粒
  const dripSize = Math.max(2.5, unit * 0.005);
  for (let x = 20 + random() * 60; x < width; x += 50 + random() * 110) {
    g.fillStyle = color.drip;
    g.strokeStyle = color.dripEdge;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(x, eavesDepth + dripSize * 0.8, dripSize * 0.8, dripSize * 1.2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (random() < 0.6) {
      const fallY = eavesDepth + unit * (0.05 + random() * 0.25);
      g.beginPath();
      g.ellipse(x, fallY, dripSize * 0.5, dripSize * 1.6, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function paintGarden(g, width, height, sizeHeight) {
  const color = GARDEN_COLORS;
  const random = makeRandom(20261208);
  const unit = sizeHeight;   // 物の大きさのもと（画面の高さ）
  const narrow = width < 640;

  // 空: 上は明るく、下へ少しだけ緑がかる（色の変わり方は画面 1 枚ぶん）
  const sky = g.createLinearGradient(0, 0, 0, unit);
  sky.addColorStop(0, color.skyTop);
  sky.addColorStop(1, color.skyBottom);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);

  // 塀は画面の高さの 4 割の所（絵が縦に長くても、最初の画面に入る）
  const wallTop = unit * 0.4;

  // 塀の向こうの森（霧でうっすら）: 奥の高い木の列と、塀のすぐ上の低い木の列
  for (let x = -40; x < width + 40; x += 50 + random() * 50) {
    const y = wallTop - unit * (0.1 + random() * 0.07);
    paintLeafCluster(g, x, y, unit * 0.06, unit * 0.06, 6, 18, 22, color.farTree, random);
  }
  paintMistBand(g, width, wallTop - unit * 0.13, unit * 0.09, 0.35);
  for (let x = -40; x < width + 40; x += 34 + random() * 30) {
    const y = wallTop - unit * 0.05 + (random() - 0.5) * unit * 0.06;
    paintLeafCluster(g, x, y, 52, 40, 8, 22, 18, color.farTree, random);
  }
  paintMistBand(g, width, wallTop - unit * 0.06, unit * 0.14, 0.55);

  // 地面（苔）: 奥はうすく、手前ほど濃い
  const wallHeight = unit * 0.11;
  const wallBottom = wallTop + wallHeight;
  const ground = g.createLinearGradient(0, wallBottom, 0, height);
  ground.addColorStop(0, color.moss);
  ground.addColorStop(1, color.mossNear);
  g.fillStyle = ground;
  g.fillRect(0, wallBottom, width, height - wallBottom);

  // 塀: 白い壁と、上の瓦屋根
  g.fillStyle = color.wall;
  g.fillRect(0, wallTop, width, wallHeight);
  paintTileRoof(g, width, wallTop, unit * 0.03);

  // 刈り込んだ生け垣（塀の手前）
  const hedgeTop = wallBottom - unit * 0.04;
  const hedgeHeight = unit * 0.08;
  g.fillStyle = color.hedge;
  g.fillRect(0, hedgeTop + hedgeHeight * 0.4, width, hedgeHeight * 0.6);
  for (let x = 0; x < width + unit * 0.05; x += unit * 0.05) {
    g.beginPath();
    g.ellipse(x, hedgeTop + hedgeHeight * 0.45, unit * 0.045, hedgeHeight * 0.48, 0, 0, Math.PI * 2);
    g.fill();
  }
  for (let x = 0; x < width; x += 40 + random() * 40) {
    paintLeafCluster(g, x, hedgeTop + hedgeHeight * 0.2, 30, 6, 2, 5, 10, color.hedgeLight, random);
  }
  g.fillStyle = color.hedgeShade;
  g.fillRect(0, hedgeTop + hedgeHeight * 0.85, width, hedgeHeight * 0.15);
  paintVeil(g, width, height, 0.06);

  // 地面の中の位置（0 = 生け垣の前、1 = 絵のいちばん下＝いちばん手前）から y を出す。
  // 絵が縦に長い時は、画面より下の分にも手前の物が並ぶ
  const groundTop = hedgeTop + hedgeHeight;
  function groundY(depth) {
    return groundTop + (height - groundTop) * depth;
  }

  // 青もみじ: 塀の前に立って、葉は塀より上へ広がる。根もとは生け垣のすぐ前
  let mapleX = width * 0.72;
  if (narrow) {
    mapleX = width * 0.78;
  }
  paintMaple(g, mapleX, groundTop + unit * 0.055, wallTop - unit * 0.14, unit, random);

  // 石灯籠: 生け垣のすぐ前（最初の画面に入る）
  let lanternX = width * 0.24;
  if (narrow) {
    lanternX = width * 0.2;
  }
  paintStoneLantern(g, lanternX, groundTop + unit * 0.07, unit * 0.22);

  // 飛び石: 奥（上）から手前（下）へ。手前ほど大きい
  const stoneCount = 9;
  for (let i = 0; i < stoneCount; i++) {
    const depth = i / (stoneCount - 1);
    const y = groundY(0.08 + depth * 0.86);
    const x = width * (0.5 + 0.1 * Math.sin(depth * 4.2 + 0.6));
    const size = unit * (0.022 + 0.07 * depth * depth);
    g.fillStyle = color.steppingShadow;
    g.beginPath();
    g.ellipse(x, y + size * 0.12, size * 1.55, size * 0.62, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = color.steppingStone;
    g.beginPath();
    g.ellipse(x, y, size * 1.5, size * 0.58, (random() - 0.5) * 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = color.steppingShine;
    g.beginPath();
    g.ellipse(x - size * 0.3, y - size * 0.15, size * 0.7, size * 0.2, 0, 0, Math.PI * 2);
    g.fill();
  }

  // 水たまり（手前ほど大きい）
  paintPuddle(g, width * 0.3, groundY(0.42), unit * 0.07, random);
  paintPuddle(g, width * 0.7, groundY(0.66), unit * 0.1, random);
  paintPuddle(g, width * 0.36, groundY(0.9), unit * 0.14, random);

  // 紫陽花: 奥に小さく、いちばん下（手前）に大きく
  const bushes = [
    { x: 0.08, depth: 0.2, size: 0.12, colors: color.hydrangeaBlue },
    { x: 0.92, depth: 0.3, size: 0.13, colors: color.hydrangeaPink },
    { x: 0.14, depth: 0.62, size: 0.19, colors: color.hydrangeaBlue },
    { x: 0.88, depth: 0.8, size: 0.22, colors: color.hydrangeaBlue },
    { x: 0.04, depth: 1.02, size: 0.3, colors: color.hydrangeaPink },
    { x: 0.97, depth: 1.04, size: 0.28, colors: color.hydrangeaBlue }
  ];
  bushes.forEach(function (bush) {
    paintHydrangea(g, width * bush.x, groundY(bush.depth), unit * bush.size, bush.colors, random);
  });

  // いちばん手前（窓のすぐ外）の軒先
  paintEaves(g, width, unit, random);
}

// ---- 雨の夜の都会 ----

// ビルの窓の格子。lit は点いている窓の割合、cool はそのうち白っぽい灯りの割合
function paintBuildingWindows(g, left, top, buildingWidth, buildingHeight, cellWidth, cellHeight, lit, cool, random) {
  const color = CITY_COLORS;
  const windowWidth = cellWidth * 0.55;
  const windowHeight = cellHeight * 0.55;
  for (let y = top + cellHeight * 0.5; y < top + buildingHeight - cellHeight * 0.5; y += cellHeight) {
    for (let x = left + cellWidth * 0.3; x < left + buildingWidth - windowWidth; x += cellWidth) {
      const pick = random();
      if (pick < lit * cool) {
        g.fillStyle = color.windowCool;
      } else if (pick < lit) {
        g.fillStyle = color.windowWarm;
      } else {
        g.fillStyle = color.windowOff;
      }
      g.fillRect(x, y, windowWidth, windowHeight);
    }
  }
}

// 灯りのにじみ（丸く広がる光。rgb は 'r, g, b'）
function paintGlow(g, x, y, radius, rgb, strength) {
  const glow = g.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, 'rgba(' + rgb + ', ' + strength + ')');
  glow.addColorStop(1, 'rgba(' + rgb + ', 0)');
  g.fillStyle = glow;
  g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

// 濡れた路面に縦に伸びる灯りの映り込み
function paintReflection(g, x, top, bottom, reflectionWidth, rgb, strength) {
  const streak = g.createLinearGradient(0, top, 0, bottom);
  streak.addColorStop(0, 'rgba(' + rgb + ', ' + strength + ')');
  streak.addColorStop(1, 'rgba(' + rgb + ', 0)');
  g.fillStyle = streak;
  g.fillRect(x - reflectionWidth / 2, top, reflectionWidth, bottom - top);
}

// 遠くのビル群: 影と、小さな窓の灯り。下は手前のビルに隠れるので絵の下まで伸ばす
function paintFarSkyline(g, width, height, farBase, unit, random) {
  const color = CITY_COLORS;
  let x = -10;
  while (x < width) {
    const buildingWidth = unit * (0.035 + random() * 0.07);
    const top = farBase - unit * (0.08 + random() * 0.24);   // 画面の高さの 0.13〜0.37 に屋上が並ぶ
    g.fillStyle = color.farBuilding;
    g.fillRect(x, top, buildingWidth, height - top);
    const cell = Math.max(4, unit * 0.012);
    const lightSize = Math.max(1.6, unit * 0.0022);   // 小さな窓の灯り（スマホでも粒が見える大きさ）
    for (let y = top + cell; y < height; y += cell) {
      for (let column = x + cell * 0.5; column < x + buildingWidth - 2; column += cell) {
        const pick = random();
        if (pick < 0.04) {
          g.fillStyle = color.farLightCool;
          g.fillRect(column, y, lightSize, lightSize);
        } else if (pick < 0.16) {
          g.fillStyle = color.farLight;
          g.fillRect(column, y, lightSize, lightSize);
        }
      }
    }
    // 高いビルの上の赤い灯り
    if (farBase - top > unit * 0.2) {
      paintGlow(g, x + buildingWidth / 2, top - 3, 8, '229, 72, 77', 0.5);
      g.fillStyle = color.aviationLight;
      g.beginPath();
      g.arc(x + buildingWidth / 2, top - 3, 1.8, 0, Math.PI * 2);
      g.fill();
    }
    x += buildingWidth + unit * random() * 0.01;
  }
}

// 通り: 濡れた路面、街灯、車の灯り
function paintStreet(g, width, height, streetTop, unit, random) {
  const color = CITY_COLORS;
  g.fillStyle = color.road;
  g.fillRect(0, streetTop, width, height - streetTop);
  g.fillStyle = color.curb;
  g.fillRect(0, streetTop + unit * 0.02, width, Math.max(1, unit * 0.002));
  // 街灯
  const lampTop = streetTop - unit * 0.1;
  for (let lampX = width * 0.12; lampX < width; lampX += Math.max(120, width * 0.25)) {
    g.fillStyle = color.lampPole;
    g.fillRect(lampX - 1.5, lampTop, 3, streetTop + unit * 0.025 - lampTop);
    paintGlow(g, lampX, lampTop, unit * 0.06, color.lampGlow, 0.5);
    g.fillStyle = 'rgba(' + color.lampGlow + ', 0.95)';
    g.beginPath();
    g.arc(lampX, lampTop, Math.max(2, unit * 0.004), 0, Math.PI * 2);
    g.fill();
    paintReflection(g, lampX, streetTop + unit * 0.03, height, Math.max(6, unit * 0.012), color.lampGlow, 0.35);
  }
  // 車: 白い前の灯りと赤い後ろの灯り。路面に縦の映り込み
  const carY = streetTop + unit * 0.07;
  const lightSize = Math.max(1.5, unit * 0.0035);
  for (let carX = width * random() * 0.2; carX < width; carX += unit * (0.12 + random() * 0.2)) {
    let lightColor = color.headLight;
    let reflectionRgb = '255, 245, 225';
    if (random() < 0.5) {
      lightColor = color.tailLight;
      reflectionRgb = '235, 72, 72';
    }
    g.fillStyle = lightColor;
    g.beginPath();
    g.arc(carX, carY, lightSize, 0, Math.PI * 2);
    g.arc(carX + unit * 0.02, carY, lightSize, 0, Math.PI * 2);
    g.fill();
    paintReflection(g, carX + unit * 0.01, carY + lightSize, height, unit * 0.03, reflectionRgb, 0.22);
  }
}

function paintCity(g, width, height, sizeHeight) {
  const color = CITY_COLORS;
  const random = makeRandom(20261209);
  const unit = sizeHeight;   // 物の大きさのもと（画面の高さ）

  // 夜空: 上は暗く、下は街明かりでぼんやり明るい（色の変わり方は画面の高さで）
  const sky = g.createLinearGradient(0, 0, 0, unit * 0.6);
  sky.addColorStop(0, color.skyTop);
  sky.addColorStop(1, color.skyBottom);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);

  // 街明かりに下から照らされた低い雲
  for (let i = 0; i < 8; i++) {
    const x = width * random();
    const y = unit * (0.04 + random() * 0.24);
    const cloudWidth = width * (0.25 + random() * 0.3);
    const cloudHeight = unit * (0.03 + random() * 0.04);
    g.fillStyle = color.cloud;
    g.beginPath();
    g.ellipse(x, y, cloudWidth, cloudHeight, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = color.cloudLit;
    g.beginPath();
    g.ellipse(x, y + cloudHeight * 0.45, cloudWidth * 0.85, cloudHeight * 0.5, 0, 0, Math.PI * 2);
    g.fill();
  }

  // 地平のあたりの街明かり。遠くのビル群の足もとは画面の高さの 0.45（絵が縦に長くても最初の画面に入る）
  const farBase = unit * 0.45;
  const glowRadius = Math.max(width, unit) * 0.8;
  const cityGlow = g.createRadialGradient(width * 0.5, farBase, 0, width * 0.5, farBase, glowRadius);
  cityGlow.addColorStop(0, 'rgba(' + color.glowWarm + ', 0.16)');
  cityGlow.addColorStop(0.5, 'rgba(' + color.glowCool + ', 0.06)');
  cityGlow.addColorStop(1, 'rgba(' + color.glowCool + ', 0)');
  g.fillStyle = cityGlow;
  g.fillRect(0, 0, width, height);

  paintFarSkyline(g, width, height, farBase, unit, random);
  paintMistBand(g, width, farBase, unit * 0.16, 0.35);

  // 手前のビル: 遠くのビル群の足もとから、いちばん下の通りまでを埋める。窓の格子は点いている窓と消えている窓
  const streetTop = height - unit * 0.16;
  let x = -unit * 0.05;
  while (x < width) {
    const buildingWidth = unit * (0.09 + random() * 0.12);
    const top = streetTop - (streetTop - farBase) * (0.3 + random() * 0.6);
    g.fillStyle = color.midBuilding;
    g.fillRect(x, top, buildingWidth, streetTop - top);
    // 屋上の小屋
    g.fillRect(x + buildingWidth * 0.6, top - unit * 0.015, buildingWidth * 0.2, unit * 0.015);
    paintBuildingWindows(g, x, top, buildingWidth, streetTop - top, unit * 0.022, unit * 0.03, 0.28, 0.3, random);
    x += buildingWidth + unit * (0.01 + random() * 0.05);
  }
  paintVeil(g, width, height, 0.04);

  // いちばん手前の両端のビル（近いので窓が大きい）
  const nearWidth = Math.max(50, width * 0.14);
  const leftTop = streetTop - (streetTop - farBase) * 0.95;
  const rightTop = leftTop + unit * 0.05;
  const rightLeft = width - nearWidth * 0.8;
  g.fillStyle = color.nearBuilding;
  g.fillRect(0, leftTop, nearWidth, streetTop - leftTop);
  g.fillRect(rightLeft, rightTop, nearWidth * 0.8, streetTop - rightTop);
  paintBuildingWindows(g, 0, leftTop, nearWidth, streetTop - leftTop, unit * 0.045, unit * 0.06, 0.2, 0.25, random);
  paintBuildingWindows(g, rightLeft, rightTop, nearWidth * 0.8, streetTop - rightTop, unit * 0.045, unit * 0.06, 0.2, 0.25, random);

  paintStreet(g, width, height, streetTop, unit, random);
}

// ---- 窓枠（家の窓から見る景色で、窓が画面に止まる時だけ。庭は淡い木、都会は暗い金属） ----
const windowFrame = document.createElement('div');
windowFrame.setAttribute('aria-hidden', 'true');
windowFrame.style.cssText = 'position: fixed; inset: 0; z-index: 4; pointer-events: none; display: none;';
document.body.append(windowFrame);

function updateWindowFrame() {
  const showFrame = glassMode === 'fixed' && (sceneryKind === 'house' || sceneryKind === 'photo');
  if (!showFrame) {
    windowFrame.style.display = 'none';
    return;
  }
  let thickness = 12;
  if (viewWidth < 640) {
    thickness = 7;
  }
  let frameColor = '#CDBA9E';                    // 淡い木
  let edgeColor = 'rgba(96, 76, 54, 0.35)';
  if (scene === SCENE_COLORS.night) {
    frameColor = '#262F37';                      // 暗い金属
    edgeColor = 'rgba(150, 182, 202, 0.28)';
  }
  windowFrame.style.display = 'block';
  windowFrame.style.border = thickness + 'px solid ' + frameColor;
  // 内側の縁の線と、ガラスへ落ちる薄い影
  windowFrame.style.boxShadow = 'inset 0 0 0 1px ' + edgeColor + ', inset 0 3px 8px rgba(0, 0, 0, 0.18)';
}

function drawForest() {
  // 森が動く時は、動く道のりの分だけ画面より高く描く
  forestHeight = viewHeight + forestTravel();
  // 窓枠も今の色・形に合わせる（明るい・暗いを替えた時もここを通る）
  updateWindowFrame();
  // 大きすぎる時（全体の写真を撮る時など）は細かさを落とす
  let scale = pixelRatio;
  const maxPixels = 3500000;
  if (viewWidth * forestHeight * scale * scale > maxPixels) {
    scale = Math.sqrt(maxPixels / (viewWidth * forestHeight));
  }
  forestCanvas.width = Math.max(1, Math.ceil(viewWidth * scale));
  forestCanvas.height = Math.max(1, Math.ceil(forestHeight * scale));
  forestCanvas.style.width = viewWidth + 'px';
  forestCanvas.style.height = forestHeight + 'px';
  forestCanvas.style.transform = '';
  forestContext.setTransform(scale, 0, 0, scale, 0, 0);
  paintScenery(forestContext, viewWidth, forestHeight, viewHeight);
  forestPaintedHeight = viewHeight;

  // 曇りの向こうに見える、ぼけた森
  blurredForest = document.createElement('canvas');
  blurredForest.width = Math.max(1, Math.round(viewWidth / 10));
  blurredForest.height = Math.max(1, Math.round(forestHeight / 10));
  const blurContext = blurredForest.getContext('2d');
  if ('filter' in blurContext) {
    blurContext.filter = 'blur(1.5px)';
  }
  blurContext.drawImage(forestCanvas, 0, 0, blurredForest.width, blurredForest.height);
}

// ---- 拭く ----

// 指やマウスで拭く筆。まん中ははっきり晴れる
const brushSprite = (function () {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
  gradient.addColorStop(0.5, 'rgba(0, 0, 0, 0.92)');
  gradient.addColorStop(0.8, 'rgba(0, 0, 0, 0.4)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return sprite;
})();

// 雨粒の跡の筆。縁がゆるく、暗い絵の上でも黒い線にならない
const trailSprite = (function () {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
  gradient.addColorStop(0.3, 'rgba(0, 0, 0, 0.8)');
  gradient.addColorStop(0.65, 'rgba(0, 0, 0, 0.32)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return sprite;
})();

// 濡れた筋の筆（黒いほど濡らす。まん中が濃く、縁はやわらかく）
const wetSprite = (function () {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
  gradient.addColorStop(0.55, 'rgba(0, 0, 0, 0.85)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return sprite;
})();

function stampMap(context, x, y, radius, strength, sprite) {
  context.globalCompositeOperation = 'destination-out';
  context.globalAlpha = strength;
  context.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

// ページの座標 (pageX, pageY) の景色の曇りを丸く拭く
function wipeAt(pageX, pageY, radius, strength, sprite) {
  let brush = brushSprite;
  if (sprite) {
    brush = sprite;
  }
  const sceneryRadius = Math.max(0.6, radius * sceneryMapScale);
  stampMap(sceneryMapContext, pageX * sceneryMapScale, pageY * sceneryMapScale, sceneryRadius, strength, brush);
}

// 2 点のあいだを途切れずに拭く
function wipeLine(fromX, fromY, toX, toY, radius, strength, sprite) {
  const distance = Math.hypot(toX - fromX, toY - fromY);
  const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.35)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    wipeAt(fromX + (toX - fromX) * t, fromY + (toY - fromY) * t, radius, strength, sprite);
  }
}

// ---- 人が拭いた時に知らせる（上のページの絵の上の曇りも一緒に拭くため） ----
// 受け取る・知らせる座標はページの座標（窓の座標へは pageToGlassY で直す）。雨粒の跡や最初の跡は知らせない
const userWipeListeners = [];

function listenUserWipe(listener) {
  userWipeListeners.push(listener);
}

// 人が拭いた所を、人が拭いた所の地図に書き足す（座標は窓の座標。筆と歩幅は wipeLine と同じ）
function rememberUserWipe(fromX, fromY, toX, toY, radius, strength) {
  const mapRadius = Math.max(0.6, radius * sceneryMapScale);
  const distance = Math.hypot(toX - fromX, toY - fromY);
  const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.35)));
  userWipeMapContext.globalAlpha = strength;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = (fromX + (toX - fromX) * t) * sceneryMapScale;
    const y = (fromY + (toY - fromY) * t) * sceneryMapScale;
    userWipeMapContext.drawImage(brushSprite, x - mapRadius, y - mapRadius, mapRadius * 2, mapRadius * 2);
  }
  userWipeMapContext.globalAlpha = 1;
}

function userWipeLine(fromX, fromY, toX, toY, radius, strength) {
  if (KEEP_USER_WIPES) {
    rememberUserWipe(fromX, pageToGlassY(fromY), toX, pageToGlassY(toY), radius, strength);
  } else {
    wipeLine(fromX, pageToGlassY(fromY), toX, pageToGlassY(toY), radius, strength);
  }
  userWipeListeners.forEach(function (listener) {
    listener(fromX, fromY, toX, toY, radius, strength);
  });
}

function userWipeAt(x, y, radius, strength) {
  if (KEEP_USER_WIPES) {
    rememberUserWipe(x, pageToGlassY(y), x, pageToGlassY(y), radius, strength);
  } else {
    wipeAt(x, pageToGlassY(y), radius, strength);
  }
  userWipeListeners.forEach(function (listener) {
    listener(x, y, x, y, radius, strength);
  });
}

// 最初の画面: 指 4 本で一度ぬぐった跡
function wipeOpeningArc() {
  if (!heroElement) {
    return;
  }
  // 窓を画面に固定した形では、跡がどの節にもついて回るので最初から付けない
  if (glassMode === 'fixed') {
    return;
  }
  const heroTop = heroElement.getBoundingClientRect().top + glassScroll();
  const heroHeight = heroElement.offsetHeight;
  const narrow = viewWidth < 640;
  let centerX = viewWidth * 0.74;
  let centerY = heroTop + heroHeight * 0.64;
  let radius = Math.min(viewWidth * 0.3, heroHeight * 0.5);
  let fingerRadius = 20;
  let fingerGap = 42;
  if (narrow) {
    centerX = viewWidth * 0.62;
    // スマホは字がまん中にあるので、跡は字の上に
    centerY = heroTop + heroHeight * 0.3;
    radius = viewWidth * 0.4;
    fingerRadius = 11;
    fingerGap = 26;
  }
  const random = makeRandom(31);
  for (let finger = 0; finger < 4; finger++) {
    const arcRadius = radius - finger * fingerGap;
    const startAngle = 194 + random() * 12;
    const endAngle = 340 - random() * 16;
    let previous = null;
    for (let angle = startAngle; angle <= endAngle; angle += 2) {
      // 端は細く、まん中は太く（指の当たり方）
      const along = (angle - startAngle) / (endAngle - startAngle);
      const brush = fingerRadius * (0.5 + 0.5 * Math.sin(Math.PI * along));
      const wobble = Math.sin(angle * 0.09 + finger * 1.7) * 4;
      const radian = angle * Math.PI / 180;
      const point = {
        x: centerX + Math.cos(radian) * (arcRadius + wobble),
        y: centerY + Math.sin(radian) * (arcRadius + wobble)
      };
      if (previous) {
        wipeLine(previous.x, previous.y, point.x, point.y, brush, 0.97);
      }
      previous = point;
    }
  }
}

// ---- 窓の右上の猫（本人の線画を、指で曇りに描いたように拭く） ----
// 12-09 本人「この線画に沿って窓右上の曇りを除去して」
// 線画の線のまん中を通る折れ線。猫の横幅を 1 にした座標で、x, y, x, y … の順
const CAT_DOODLE_STROKES = [
  [0.1201, 0.4921, 0.0941, 0.4953, 0.0602, 0.4937, 0.05, 0.4913, 0.0366, 0.4858, 0.0263, 0.4764, 0.0248, 0.4732, 0.0224, 0.4614, 0.0248, 0.4472, 0.0295, 0.4385, 0.0484, 0.4212, 0.0523, 0.4125, 0.0484, 0.4023, 0.0326, 0.3865, 0.024, 0.3731, 0.0185, 0.3597, 0.0145, 0.3424, 0.0137, 0.3156, 0.0169, 0.2927, 0.0263, 0.258, 0.0342, 0.2423],
  [0.1469, 0.1304, 0.1414, 0.1122, 0.1343, 0.0965, 0.1209, 0.0807, 0.113, 0.0776, 0.1036, 0.0768, 0.0957, 0.0783, 0.0894, 0.0815, 0.0776, 0.0933, 0.0713, 0.1028, 0.0571, 0.1312, 0.0445, 0.1706, 0.0382, 0.206],
  [0.0523, 0.4109, 0.0689, 0.4094],
  [0.2305, 0.3179, 0.1643, 0.3195],
  [0.1887, 0.1233, 0.1966, 0.1193, 0.2234, 0.1107, 0.2722, 0.1004, 0.2943, 0.0917, 0.3132, 0.0791, 0.3266, 0.0657, 0.3416, 0.046, 0.3644, 0.024, 0.3794, 0.0153, 0.392, 0.0137, 0.4015, 0.0161, 0.407, 0.0216, 0.4109, 0.0287, 0.4141, 0.0389, 0.4172, 0.0744, 0.4172, 0.1304],
  [0.3006, 0.4243, 0.2738, 0.4275, 0.2478, 0.4354, 0.2344, 0.4425, 0.2242, 0.4519, 0.2226, 0.4551, 0.221, 0.4677, 0.2234, 0.4756, 0.2297, 0.4819, 0.2391, 0.4874, 0.2691, 0.4961, 0.2998, 0.4992, 0.3337, 0.4992, 0.355, 0.4968],
  [0.3463, 0.2919, 0.3857, 0.2659, 0.4015, 0.2573],
  [0.3826, 0.4023, 0.4109, 0.3889, 0.4385, 0.3692, 0.4559, 0.3518, 0.4645, 0.3408, 0.474, 0.3235, 0.4795, 0.3085, 0.4827, 0.2951, 0.4842, 0.2707, 0.4827, 0.2533, 0.4787, 0.236, 0.4645, 0.2021, 0.4417, 0.169],
  [0.5315, 0.4243, 0.5142, 0.4259, 0.5055, 0.4283, 0.4937, 0.4322, 0.4756, 0.4417, 0.459, 0.4567, 0.4567, 0.4614, 0.4551, 0.474, 0.4574, 0.4827, 0.4637, 0.489, 0.4819, 0.4961, 0.5032, 0.4984, 0.5221, 0.4976, 0.5378, 0.4953, 0.5473, 0.4921],
  [0.7057, 0.5386, 0.7278, 0.5457, 0.7561, 0.5497, 0.8137, 0.5497, 0.8523, 0.5433, 0.8822, 0.5355, 0.9169, 0.5221, 0.9335, 0.5134, 0.95, 0.5016, 0.9658, 0.4858, 0.9745, 0.474, 0.9823, 0.4574, 0.9863, 0.4393, 0.9863, 0.4243, 0.9839, 0.4109, 0.976, 0.3928, 0.9674, 0.381, 0.9524, 0.366, 0.9414, 0.3589, 0.9201, 0.3487, 0.9043, 0.3432, 0.8964, 0.3408, 0.8759, 0.3392, 0.8744, 0.3376, 0.8752, 0.3108, 0.8704, 0.2699, 0.8602, 0.2328, 0.8444, 0.1966, 0.8334, 0.1777, 0.8223, 0.1627, 0.7885, 0.1272, 0.7688, 0.1122, 0.7435, 0.0965, 0.7191, 0.0847, 0.6844, 0.0736, 0.6553, 0.0681, 0.6379, 0.0665, 0.6025, 0.0665, 0.5757, 0.0697, 0.5378, 0.0783, 0.4961, 0.0925, 0.4677, 0.1067],
  [0.5465, 0.3897, 0.5623, 0.3534, 0.5867, 0.3156, 0.6096, 0.2927, 0.6253, 0.2817, 0.66, 0.2628, 0.671, 0.2604, 0.6773, 0.2573],
  [0.8744, 0.3376, 0.872, 0.3432, 0.8712, 0.3534, 0.8649, 0.3778, 0.8578, 0.3952, 0.8491, 0.4109, 0.8373, 0.4267, 0.8239, 0.4409, 0.7924, 0.4645, 0.7711, 0.4756, 0.7498, 0.4842, 0.7033, 0.4961, 0.6758, 0.5, 0.6379, 0.5024, 0.6032, 0.5024, 0.582, 0.4984]
];
const CAT_DOODLE_LINE = 0.019; // 拭く筆の半径 ÷ 猫の横幅（線画の線より少し太め。曇りの縁はぼけて細く見えるので）

// 猫の置き場所と横幅（窓の座標）。窓の右上、上の帯のすぐ下
function catDoodleBox() {
  let width = Math.min(320, Math.max(150, viewWidth * 0.18));
  let rightGap = 56; // 窓枠の内側から少し離す（枠の太さ込み）
  let topGap = 40;
  if (viewWidth < 640) {
    width = viewWidth * 0.44;
    rightGap = 26;
    topGap = 24;
  }
  let barHeight = 0;
  const topBar = document.querySelector('.top-bar');
  if (topBar) {
    barHeight = topBar.offsetHeight;
  }
  return { left: viewWidth - rightGap - width, top: barHeight + topGap, width: width };
}

// 線画の折れ線を筆でなぞって拭く（猫と弓で同じ）。box は置き場所と横幅、座標は横幅を 1 にした値
function wipeDoodleStrokes(strokes, box, radius) {
  strokes.forEach(function (stroke) {
    // 書き始めの点（wipeLine は始まりの点を押さないので、ここで押す）
    wipeAt(box.left + stroke[0] * box.width, box.top + stroke[1] * box.width, radius, 1);
    for (let i = 2; i < stroke.length; i += 2) {
      const fromX = box.left + stroke[i - 2] * box.width;
      const fromY = box.top + stroke[i - 1] * box.width;
      const toX = box.left + stroke[i] * box.width;
      const toY = box.top + stroke[i + 1] * box.width;
      wipeLine(fromX, fromY, toX, toY, radius, 1);
    }
  });
}

function wipeCatDoodle() {
  const box = catDoodleBox();
  const radius = Math.max(2.5, box.width * CAT_DOODLE_LINE);
  wipeDoodleStrokes(CAT_DOODLE_STROKES, box, radius);
}

// ---- 窓の左下の弓（本人の線画を、猫と同じく指で曇りに描いたように拭く） ----
// 12-10 本人「左下にこれを」。猫の対角に置く
// 線画の線のまん中を通る折れ線。弓の横幅を 1 にした座標で、x, y, x, y … の順
const BOW_DOODLE_STROKES = [
  [0.0344, 0.9565, 0.0203, 0.9643],
  [0.1053, 0.9282, 0.1066, 0.9385, 0.0937, 0.99, 0.0872, 0.9939, 0.0576, 0.9874, 0.0499, 0.9836, 0.0344, 0.954, 0.028, 0.9475, 0.028, 0.9346, 0.0319, 0.9025, 0.0563, 0.8844],
  [0.0872, 0.9256, 0.0718, 0.9411, 0.0447, 0.9437, 0.0344, 0.9527],
  [0.6256, 0.793, 0.5869, 0.7968, 0.35, 0.86, 0.3229, 0.8625, 0.3075, 0.8703, 0.2997, 0.8715, 0.2907, 0.8806, 0.256, 0.8844, 0.1555, 0.914, 0.1259, 0.9179, 0.1053, 0.9282, 0.0885, 0.9269, 0.0731, 0.905, 0.0731, 0.8999, 0.0447, 0.8703, 0.0486, 0.8239, 0.0834, 0.6513, 0.1194, 0.4311, 0.1491, 0.2199, 0.1658, 0.0654, 0.1735, 0.0589, 0.2032, 0.0692, 0.2405, 0.1027],
  [0.2997, 0.8715, 0.2869, 0.8419, 0.2817, 0.8381, 0.2521, 0.8265, 0.2199, 0.8226, 0.1916, 0.8265, 0.086, 0.8638, 0.0757, 0.8651, 0.0576, 0.8818],
  [0.0924, 0.9913, 0.0911, 0.9965, 0.0975, 1.0081, 0.1349, 1.0158],
  [0.3036, 0.8715, 0.3049, 0.878, 0.2946, 0.9166, 0.2688, 0.945, 0.2521, 0.9578, 0.2328, 0.9681, 0.1941, 0.9836, 0.1452, 0.999, 0.1413, 1.0029, 0.1362, 1.0158, 0.1465, 1.0351, 0.4414, 1.2012],
  [0.1722, 0.0589, 0.1607, 0.0203],
  [0.4427, 1.2012, 0.5187, 1.2437, 0.5522, 1.2643, 0.5625, 1.2759, 0.5676, 1.2772, 0.5908, 1.2708, 0.6178, 1.2476, 0.6372, 1.227, 0.6655, 1.1871, 0.6835, 1.1433, 0.6887, 1.1214, 0.6912, 1.0943, 0.6874, 1.0364, 0.6758, 0.99, 0.6487, 0.9115, 0.6359, 0.8664, 0.6294, 0.8316, 0.6281, 0.7981, 0.6243, 0.7814, 0.6256, 0.7222, 0.6397, 0.5882, 0.6397, 0.5534, 0.6359, 0.5135, 0.6243, 0.4684, 0.6024, 0.4195, 0.5728, 0.3757, 0.5457, 0.3448, 0.5187, 0.3178, 0.4813, 0.2869, 0.3203, 0.1697, 0.2405, 0.104],
  [0.6256, 0.7827, 0.6629, 0.7788, 0.9025, 0.7196, 0.945, 0.7144, 0.9617, 0.7028, 0.9681, 0.7041, 0.9668, 0.7247],
  [0.9681, 0.7041, 0.9797, 0.7003]
];
const BOW_DOODLE_HEIGHT = 1.2975; // 弓の縦 ÷ 横（縦長）
const BOW_DOODLE_LINE = 0.026;    // 拭く筆の半径 ÷ 弓の横幅（猫と同じくらいの太さに見えるように）
// 矢じりの塗り。線だけだと先が細く割れるので、丸く押して埋める。x, y, 半径（どれも弓の横幅を 1 にした値）
const BOW_ARROWHEAD_DOTS = [
  [0.9684, 0.7055, 0.0553],
  [0.9659, 0.7506, 0.0141],
  [1.0122, 0.6939, 0.0141],
  [0.953, 0.7481, 0.0106]
];

// 弓の置き場所と横幅（窓の座標）。窓の左下、窓枠の内側から少し離す
function bowDoodleBox() {
  let width = Math.min(240, Math.max(120, viewWidth * 0.14));
  let leftGap = 56;   // 猫の右の空きと同じ
  let bottomGap = 52; // 窓枠の下の縁から 40px ほど上
  if (viewWidth < 640) {
    width = viewWidth * 0.3;
    leftGap = 26;
    bottomGap = 32;
  }
  const height = width * BOW_DOODLE_HEIGHT;
  return { left: leftGap, top: viewHeight - bottomGap - height, width: width };
}

function wipeBowDoodle() {
  const box = bowDoodleBox();
  const radius = Math.max(2.5, box.width * BOW_DOODLE_LINE);
  wipeDoodleStrokes(BOW_DOODLE_STROKES, box, radius);
  BOW_ARROWHEAD_DOTS.forEach(function (dot) {
    const dotRadius = Math.max(2.5, dot[2] * box.width);
    wipeAt(box.left + dot[0] * box.width, box.top + dot[1] * box.width, dotRadius, 1);
  });
}

// ---- 景色の曇りの地図（ページ全体。白いほど濃い） ----

function buildSceneryMap() {
  const pageHeight = glassHeight();
  sceneryMapScale = Math.min(0.5, Math.sqrt(SCENERY_MAP_MAX_PIXELS / (viewWidth * pageHeight)));
  sceneryMap.width = Math.max(1, Math.ceil(viewWidth * sceneryMapScale));
  sceneryMap.height = Math.max(1, Math.ceil(pageHeight * sceneryMapScale));
  sceneryMapContext.fillStyle = '#FFFFFF';
  sceneryMapContext.fillRect(0, 0, sceneryMap.width, sceneryMap.height);
  // 人が拭いた所の地図も同じ大きさで空にする（画面の幅が変わった時は、曇りも雨も最初からなので）
  userWipeMap.width = sceneryMap.width;
  userWipeMap.height = sceneryMap.height;
  // 濡れた筋の地図も同じ大きさで、全部乾いた状態から
  wetMap.width = sceneryMap.width;
  wetMap.height = sceneryMap.height;
  wetMapContext.fillStyle = '#FFFFFF';
  wetMapContext.fillRect(0, 0, wetMap.width, wetMap.height);
  wetChanged = true;
  wipeOpeningArc();
  wipeCatDoodle();
  wipeBowDoodle();
  stampKeptWipes();
}

// 人が拭いた所の地図を、曇りの地図の高さまで伸ばす（今までに拭いた所は残す）
// 縮めはしない（スマホのアドレスバーで画面の高さが行き来しても、下の方の拭いた所が消えないように）
function growUserWipeMap() {
  if (userWipeMap.height >= sceneryMap.height) {
    return;
  }
  const oldMap = document.createElement('canvas');
  oldMap.width = userWipeMap.width;
  oldMap.height = userWipeMap.height;
  oldMap.getContext('2d').drawImage(userWipeMap, 0, 0);
  userWipeMap.height = sceneryMap.height;
  userWipeMapContext.drawImage(oldMap, 0, 0);
}

// 濡れた筋の地図も、ページが長くなったら中身を残して伸ばす（伸ばした所は乾いた白）
function growWetMap() {
  if (wetMap.height >= sceneryMap.height) {
    return;
  }
  const oldMap = document.createElement('canvas');
  oldMap.width = wetMap.width;
  oldMap.height = wetMap.height;
  oldMap.getContext('2d').drawImage(wetMap, 0, 0);
  wetMap.height = sceneryMap.height;
  wetMapContext.fillStyle = '#FFFFFF';
  wetMapContext.fillRect(0, 0, wetMap.width, wetMap.height);
  wetMapContext.drawImage(oldMap, 0, 0);
  wetChanged = true;
}

// ページの高さが変わった時（字の読み込みなど）、拭いた跡を残したまま地図を伸ばす
function fitSceneryMapToPage() {
  const newHeight = Math.ceil(glassHeight() * sceneryMapScale);
  if (newHeight === sceneryMap.height) {
    return;
  }
  const oldMap = document.createElement('canvas');
  oldMap.width = sceneryMap.width;
  oldMap.height = sceneryMap.height;
  oldMap.getContext('2d').drawImage(sceneryMap, 0, 0);
  const oldHeight = sceneryMap.height;
  sceneryMap.height = newHeight;
  sceneryMapContext.globalCompositeOperation = 'copy';
  sceneryMapContext.drawImage(oldMap, 0, 0);
  sceneryMapContext.globalCompositeOperation = 'source-over';
  if (newHeight > oldHeight) {
    sceneryMapContext.fillStyle = '#FFFFFF';
    sceneryMapContext.fillRect(0, oldHeight, sceneryMap.width, newHeight - oldHeight);
  }
  growUserWipeMap();
  growWetMap();
  stampKeptWipes();
}

// 地図の (x, y, width, height) の曇りを少し戻す
function regrowArea(context, x, y, width, height) {
  context.fillStyle = '#FFFFFF';
  context.globalAlpha = REGROW_ALPHA;
  context.fillRect(x, y, width, height);
  context.globalCompositeOperation = 'lighter';
  context.globalAlpha = REGROW_FINISH;
  context.fillRect(x, y, width, height);
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;
}

// 曇りを戻した時に知らせる（上のページの絵の上の拭いた所も同じ速さで戻すため）
const regrowListeners = [];

function listenRegrow(listener) {
  regrowListeners.push(listener);
}

// 見えている所の景色の曇りを少しずつ戻す
function regrowFog() {
  // 雨が外側で、人が拭いた所も戻さない時は、曇りが減る所が無いので戻す物も無い
  if (RAIN_OUTSIDE && KEEP_USER_WIPES) {
    return;
  }
  const scrollTop = glassScroll();
  const top = Math.floor(scrollTop * sceneryMapScale) - 4;
  const height = Math.ceil(viewHeight * sceneryMapScale) + 8;
  regrowArea(sceneryMapContext, 0, top, sceneryMap.width, height);
  stampKeptWipes();
  // 絵の上の曇りは人が拭いた所だけなので、拭いたままにする時は戻さない
  if (KEEP_USER_WIPES) {
    return;
  }
  regrowListeners.forEach(function (listener) {
    listener();
  });
}

// ---- 拭いたままにしておく所（上のページの絵のまわり。曇りが戻っても消えない） ----
const keptWipes = [];

// element（絵）のまわりの拭いた跡を登録する。strokes は絵より pad だけ大きい canvas で、黒いほど晴れる
function keepWiped(element, strokes, pad) {
  let found = false;
  keptWipes.forEach(function (kept) {
    if (kept.element === element) {
      kept.strokes = strokes;
      kept.pad = pad;
      found = true;
    }
  });
  if (!found) {
    keptWipes.push({ element: element, strokes: strokes, pad: pad });
  }
  stampKeptWipes();
  requestDraw();
}

// 登録した跡を、景色の曇りの地図に押す（絵の今の位置に。画面から遠い絵は飛ばす）
function stampKeptWipes() {
  // 窓が画面に止まる時は地図に押さず、描くたびに絵の今の位置で抜く（cutKeptWipesOnScreen）
  if (keptWipes.length === 0 || glassMode === 'fixed') {
    return;
  }
  const scrollTop = window.scrollY;
  sceneryMapContext.globalCompositeOperation = 'destination-out';
  keptWipes.forEach(function (kept) {
    const box = kept.element.getBoundingClientRect();
    if (box.width === 0) {
      return;
    }
    if (box.bottom < -viewHeight || box.top > viewHeight * 2) {
      return;
    }
    const x = (box.left - kept.pad) * sceneryMapScale;
    const y = (box.top + scrollTop - kept.pad) * sceneryMapScale;
    const width = (box.width + kept.pad * 2) * sceneryMapScale;
    const height = (box.height + kept.pad * 2) * sceneryMapScale;
    sceneryMapContext.drawImage(kept.strokes, x, y, width, height);
  });
  sceneryMapContext.globalCompositeOperation = 'source-over';
}

// 窓が画面に止まる時: 絵のまわりの拭いた跡を、絵の今の位置（画面の座標）で曇りの絵から抜く
function cutKeptWipesOnScreen(g) {
  const scale = fogCanvas.width / viewWidth;
  g.globalCompositeOperation = 'destination-out';
  keptWipes.forEach(function (kept) {
    const box = kept.element.getBoundingClientRect();
    if (box.width === 0) {
      return;
    }
    if (box.bottom < -kept.pad || box.top > viewHeight + kept.pad) {
      return;
    }
    const x = (box.left - kept.pad) * scale;
    const y = (box.top - kept.pad) * scale;
    const width = (box.width + kept.pad * 2) * scale;
    const height = (box.height + kept.pad * 2) * scale;
    g.drawImage(kept.strokes, x, y, width, height);
  });
  g.globalCompositeOperation = 'source-over';
}

// ---- 雨粒 ----

// 雨粒の絵: 景色が逆さに映るので上が暗く下が明るい。縁に影、左上に光
function makeDropSprite() {
  const size = Math.round(64 * pixelRatio);
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext('2d');
  const center = size / 2;
  const radius = size * 0.4;
  const body = g.createLinearGradient(0, center - radius, 0, center + radius);
  body.addColorStop(0, scene.dropTop);
  body.addColorStop(0.5, scene.dropMiddle);
  body.addColorStop(1, scene.dropBottom);
  g.fillStyle = body;
  g.beginPath();
  g.arc(center, center, radius, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = size * 0.035;
  g.strokeStyle = scene.dropRim;
  g.stroke();
  g.fillStyle = scene.dropShine;
  g.beginPath();
  g.ellipse(center - radius * 0.34, center - radius * 0.42, radius * 0.24, radius * 0.14, -0.5, 0, Math.PI * 2);
  g.fill();
  return sprite;
}
let dropSprite = null;

function beadTarget() {
  return Math.max(18, Math.min(90, Math.round(viewWidth * viewHeight / 13000)));
}

function addBead(pageX, pageY, radius) {
  drops.push({
    x: pageX,
    y: pageY,
    radius: radius,
    sliding: false,
    speed: 0,
    pause: 0,
    wobble: dropRandom() * 10,
    travelled: 0
  });
}

let mergeCount = 0;   // 確かめ用: くっついた回数

// 止まっている粒が、触れている粒と 1 つになる。大きい方が小さい方を飲みこみ、2 つの重さの真ん中へ寄る
//   1 つになった粒が SLIDE_RADIUS より大きくなれば、次のコマから流れ始める
function mergeTouching(drop) {
  for (const other of drops) {
    if (drop.absorbed) {
      return;
    }
    if (other === drop || other.sliding || other.absorbed) {
      continue;
    }
    const reach = (drop.radius + other.radius) * MERGE_TOUCH;
    const dx = other.x - drop.x;
    const dy = other.y - drop.y;
    if (Math.abs(dx) > reach || Math.abs(dy) > reach) {
      continue;
    }
    if (dx * dx + dy * dy > reach * reach) {
      continue;
    }
    let big = drop;
    let small = other;
    if (other.radius > drop.radius) {
      big = other;
      small = drop;
    }
    const bigArea = big.radius * big.radius;
    const smallArea = small.radius * small.radius;
    big.mergeAngle = Math.atan2(small.y - big.y, small.x - big.x);   // つながった向き
    big.x = (big.x * bigArea + small.x * smallArea) / (bigArea + smallArea);
    big.y = (big.y * bigArea + small.y * smallArea) / (bigArea + smallArea);
    big.radius = Math.min(9, Math.sqrt(bigArea + smallArea));
    big.mergeAge = 0;
    small.absorbed = true;
    mergeCount += 1;
  }
}

function scatterBeads(count, top, height) {
  for (let i = 0; i < count; i++) {
    const size = dropRandom();
    addBead(dropRandom() * viewWidth, top + dropRandom() * height, 0.9 + Math.pow(size, 1.6) * 4.2);
  }
}

// 流れた跡は曇りがうっすら取れる（縁はやわらかく）。
// 筆は道のりに同じ間隔で置く（コマごとに重ねると濃くなって、暗い絵の上で黒い線になるため）
function leaveTrail(drop) {
  // 雨が外側の時は、曇りには触れず、外側に濡れた筋を残す（筋は粒より細い）
  let radius = drop.radius * 1.8;
  if (RAIN_OUTSIDE) {
    radius = drop.radius * 0.8;
  }
  const spacing = Math.max(1, radius * 0.35);
  if (drop.trailX === undefined) {
    drop.trailX = drop.x;
    drop.trailY = drop.y;
    stampTrail(drop.x, drop.y, radius);
    return;
  }
  let distance = Math.hypot(drop.x - drop.trailX, drop.y - drop.trailY);
  while (distance >= spacing) {
    const t = spacing / distance;
    drop.trailX += (drop.x - drop.trailX) * t;
    drop.trailY += (drop.y - drop.trailY) * t;
    stampTrail(drop.trailX, drop.trailY, radius);
    distance -= spacing;
  }
}

// 跡を 1 つ置く: 雨が外側なら濡れた筋の地図へ、同じ面なら曇りを薄く晴らす
function stampTrail(x, y, radius) {
  if (!RAIN_OUTSIDE) {
    wipeAt(x, y, radius, TRAIL_STRENGTH, trailSprite);
    return;
  }
  const mapRadius = Math.max(0.6, radius * sceneryMapScale);
  wetMapContext.globalAlpha = WET_STRENGTH;
  wetMapContext.drawImage(wetSprite, x * sceneryMapScale - mapRadius, y * sceneryMapScale - mapRadius, mapRadius * 2, mapRadius * 2);
  wetMapContext.globalAlpha = 1;
  wetChanged = true;
  wetDryUntil = performance.now() + WET_DRY_TIME_MS;
}

// 濡れた筋を少し乾かす（地図全体に白を少し足す。見えていない所の筋も同じ速さで乾く）
function dryWetMap() {
  const step = WET_DRY_STEP;
  wetMapContext.globalCompositeOperation = 'lighter';
  wetMapContext.fillStyle = 'rgb(' + step + ', ' + step + ', ' + step + ')';
  wetMapContext.fillRect(0, 0, wetMap.width, wetMap.height);
  wetMapContext.globalCompositeOperation = 'source-over';
  wetChanged = true;
}

function updateDrops(seconds) {
  const scrollTop = glassScroll();
  const visibleTop = scrollTop - 40;
  const visibleBottom = scrollTop + viewHeight + 40;
  const pageHeight = sceneryMap.height / sceneryMapScale;

  // 見えている粒を数えて、足りなければ雨が当たって増える
  let beadCount = 0;
  let slidingCount = 0;
  for (const drop of drops) {
    if (drop.sliding) {
      slidingCount += 1;
    } else if (drop.y > visibleTop && drop.y < visibleBottom) {
      beadCount += 1;
    }
  }
  if (beadCount < beadTarget() && dropRandom() < 0.6) {
    scatterBeads(1, scrollTop, viewHeight);
    const newBead = drops[drops.length - 1];
    soundDropHit(newBead);   // 音: 雨粒がガラスに当たって新しい粒ができた（soundlink.js）
    mergeTouching(newBead);
  }
  // 雨が当たった粒は少し育つ
  if (drops.length > 0 && dropRandom() < seconds * 7) {
    const drop = drops[Math.floor(dropRandom() * drops.length)];
    if (!drop.sliding && drop.y > visibleTop && drop.y < visibleBottom) {
      drop.radius += 0.5 + dropRandom() * 0.9;
      soundDropHit(drop);   // 音: 雨粒がガラスの粒に当たった（soundlink.js）
      mergeTouching(drop);
    }
  }

  for (const drop of drops) {
    // くっついてからの時間（glass.js が、伸びて揺れながら丸に戻る形に使う）
    if (drop.mergeAge !== undefined) {
      drop.mergeAge += seconds;
      if (drop.mergeAge > 1) {
        drop.mergeAge = undefined;
      }
    }
    if (!drop.sliding) {
      if (drop.radius > SLIDE_RADIUS && slidingCount < MAX_SLIDING) {
        drop.sliding = true;
        drop.speed = 0;
        drop.trailX = undefined;
        slidingCount += 1;
      }
      continue;
    }
    // 止まったり進んだりしながら落ちる
    if (drop.pause > 0) {
      drop.pause -= seconds;
      continue;
    }
    const topSpeed = 70 + drop.radius * 16;
    drop.speed = Math.min(topSpeed, drop.speed + 420 * seconds);
    let pauseChance = seconds * 0.7;
    if (drop.steady) {
      pauseChance = seconds * 0.15;
    }
    if (dropRandom() < pauseChance) {
      drop.pause = 0.08 + dropRandom() * 0.3;
      drop.speed = 0;
    }
    const fromY = drop.y;
    drop.y += drop.speed * seconds;
    drop.x += Math.sin(drop.y * 0.02 + drop.wobble) * 0.06;
    if (dropRandom() < seconds * 1.2) {
      drop.x += (dropRandom() - 0.5) * 2.4;
    }
    leaveTrail(drop);
    drop.travelled += drop.y - fromY;
    if (drop.travelled > 30 + dropRandom() * 50) {
      drop.travelled = 0;
      drop.radius -= 0.14;
      if (dropRandom() < 0.6) {
        addBead(drop.x + (dropRandom() - 0.5) * 3, drop.y - drop.radius * 2, 0.7 + dropRandom() * 0.8);
      }
    }
    // 途中の粒を飲みこんで大きくなる
    for (const other of drops) {
      if (other === drop || other.sliding || other.absorbed) {
        continue;
      }
      const reach = drop.radius + other.radius * 0.8;
      if (Math.abs(other.y - drop.y) < reach && Math.abs(other.x - drop.x) < reach) {
        other.absorbed = true;
        drop.radius = Math.min(9, Math.sqrt(drop.radius * drop.radius + other.radius * other.radius));
      }
    }
    if (drop.radius < 2.8) {
      drop.sliding = false;
    }
  }

  // 下へ抜けた粒・遠く離れた粒・飲まれた粒を消す
  const keepTop = scrollTop - viewHeight;
  const keepBottom = scrollTop + viewHeight * 2;
  drops = drops.filter(function (drop) {
    if (drop.absorbed) {
      return false;
    }
    if (drop.y > pageHeight + 20) {
      return false;
    }
    return drop.y > keepTop && drop.y < keepBottom;
  });
}

// ---- 描く ----

// 景色の曇り（画面に固定、絵より下）: ぼけた森 → 白い曇り → 濃さの地図で切り抜く
function drawSceneryFog(scrollTop) {
  const g = fogContext;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
  if (blurredForest && glassMode === 'page') {
    g.drawImage(blurredForest, 0, 0, fogCanvas.width, fogCanvas.height);
  }
  if (blurredForest && glassMode !== 'page') {
    // 森が動く時は、今見えている高さの所だけ
    const blurScale = blurredForest.height / forestHeight;
    drawSlice(
      g, blurredForest,
      0, forestOffset() * blurScale, blurredForest.width, viewHeight * blurScale,
      0, 0, fogCanvas.width, fogCanvas.height
    );
  }
  g.fillStyle = scene.haze;
  g.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
  g.globalCompositeOperation = 'destination-in';
  drawSlice(
    g, sceneryMap,
    0, scrollTop * sceneryMapScale, sceneryMap.width, viewHeight * sceneryMapScale,
    0, 0, fogCanvas.width, fogCanvas.height
  );
  // 人が拭いた所を抜く（こちらの地図は曇りが戻らないので、拭いた所は晴れたまま）
  if (KEEP_USER_WIPES) {
    g.globalCompositeOperation = 'destination-out';
    drawSlice(
      g, userWipeMap,
      0, scrollTop * sceneryMapScale, sceneryMap.width, viewHeight * sceneryMapScale,
      0, 0, fogCanvas.width, fogCanvas.height
    );
  }
  g.globalCompositeOperation = 'source-over';
  if (glassMode === 'fixed') {
    cutKeptWipesOnScreen(g);
  }
}

function drawDrops(scrollTop) {
  const g = dropContext;
  g.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  g.clearRect(0, 0, viewWidth, viewHeight);
  if (dropSprite) {
    for (const drop of drops) {
      const y = drop.y - scrollTop;
      if (y < -20 || y > viewHeight + 20) {
        continue;
      }
      const size = drop.radius * 2.5;
      let stretch = 1;
      if (drop.sliding && drop.pause <= 0) {
        stretch = 1.22;
      }
      g.drawImage(dropSprite, drop.x - size / 2, y - (size * stretch) / 2, size, size * stretch);
    }
  }
  drawHoldRing(g);
}

// 長押しで拭き始めた合図: 指のまわりに輪が広がる
function drawHoldRing(g) {
  if (!touchStroke || touchStroke.mode !== 'wipe') {
    return;
  }
  let grow = 1;
  if (!reduceMotion) {
    grow = Math.min(1, (performance.now() - touchStroke.wipeSince) / 220);
  }
  g.save();
  g.strokeStyle = scene.ring;
  g.lineWidth = 2;
  g.globalAlpha = 0.5 + 0.5 * (1 - grow);
  g.beginPath();
  g.arc(touchStroke.clientX, touchStroke.clientY, 22 + 14 * grow, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function drawAll() {
  lastDrawnScroll = window.scrollY;
  const scrollTop = glassScroll();   // 窓の座標の上端（窓が画面に止まる時は 0）
  moveForest();
  drawSceneryFog(scrollTop);
  drawDrops(scrollTop);
}

function warmUpRain() {
  const random = makeRandom(5);
  const scrollTop = glassScroll();
  for (let i = 0; i < 7; i++) {
    drops.push({
      x: viewWidth * (0.08 + random() * 0.84),
      y: scrollTop + viewHeight * random() * 0.5,
      radius: 5 + random() * 2.5,
      sliding: true,
      speed: 0,
      pause: random() * 0.8,
      wobble: random() * 10,
      travelled: 0
    });
  }
  for (let step = 0; step < 150; step++) {
    updateDrops(1 / 60);
  }
}

function frame(now) {
  if (!running) {
    return;
  }
  requestAnimationFrame(frame);
  const elapsed = now - lastTime;
  const stepDue = elapsed >= FRAME_MIN_MS;
  const scrolled = window.scrollY !== lastDrawnScroll;
  // 速い画面では 1 コマおきに休む。スクロール中は絵とずれないよう毎コマ描く
  if (!stepDue && !scrolled) {
    return;
  }
  if (stepDue) {
    const seconds = Math.min(0.05, elapsed / 1000);
    lastTime = now;
    updateDrops(seconds);
    if (now - startTime > REGROW_DELAY_MS && now - lastRegrow > REGROW_EVERY_MS) {
      lastRegrow = now;
      regrowFog();
    }
    if (RAIN_OUTSIDE && now < wetDryUntil && now - lastDry > WET_DRY_EVERY_MS) {
      lastDry = now;
      dryWetMap();
    }
  }
  drawAll();
}

function startLoop() {
  if (running || reduceMotion || !pageVisible || !onScreen) {
    return;
  }
  running = true;
  lastTime = performance.now();
  requestAnimationFrame(frame);
}

function stopLoop() {
  running = false;
}

// 雨が止まっている時（動きを減らす設定・画面の外）は、変わった時だけ 1 回描く
function requestDraw() {
  if (running || drawRequested) {
    return;
  }
  drawRequested = true;
  requestAnimationFrame(function () {
    drawRequested = false;
    drawAll();
  });
}

// ---- マウスで拭く ----

function brushRadius() {
  if (viewWidth < 640) {
    return 30;
  }
  return 44;
}

function handlePointer(event) {
  // 指は下の「指で拭く」で扱う（縦のスクロールを邪魔しないため）
  if (event.pointerType === 'touch') {
    return;
  }
  const pageX = event.clientX;
  const pageY = event.clientY + window.scrollY;
  const now = performance.now();
  const sameStroke = lastPointer && lastPointer.id === event.pointerId && now - lastPointer.time < 150;
  if (sameStroke) {
    userWipeLine(lastPointer.x, lastPointer.y, pageX, pageY, brushRadius(), 1);
  } else {
    userWipeAt(pageX, pageY, brushRadius(), 1);
  }
  lastPointer = { id: event.pointerId, x: pageX, y: pageY, time: now };
  requestDraw();
}
window.addEventListener('pointermove', handlePointer, { passive: true });
window.addEventListener('pointerdown', handlePointer, { passive: true });
window.addEventListener('pointerup', function () { lastPointer = null; });
window.addEventListener('pointercancel', function () { lastPointer = null; });

// ---- 指で拭く（スマホ） ----
// 触ると指の跡が少し残る → 指を止めて長押しすると拭く手に変わり、そのままなぞれる。
// すぐに縦へ動かした時はふつうにスクロール。横へ動かした時はすぐ拭く。

const HOLD_MS = 280;           // これだけ指を止めると拭く手に変わる
const HOLD_SLOP = 8;           // 押している間に動いてもよい幅
const FINGER_MARK_RADIUS = 13; // 触った所に残る指の跡

function findTouch(touchList, id) {
  for (const touch of touchList) {
    if (touch.identifier === id) {
      return touch;
    }
  }
  return null;
}

function endTouchStroke() {
  if (!touchStroke) {
    return;
  }
  clearTimeout(touchStroke.timer);
  touchStroke = null;
  requestDraw();
}

function beginTouchWipe() {
  if (!touchStroke || touchStroke.mode !== 'wait') {
    return;
  }
  touchStroke.mode = 'wipe';
  touchStroke.wipeSince = performance.now();
  clearTimeout(touchStroke.timer);
  userWipeAt(touchStroke.pageX, touchStroke.pageY, brushRadius() * 0.8, 1);
  requestDraw();
}

function onTouchStart(event) {
  if (event.touches.length > 1) {
    // 2 本指（拡大など）は触らない
    endTouchStroke();
    return;
  }
  // 字・リンク・ボタンの上は拭かない（字を選ぶ・押す邪魔をしない）
  if (event.target.closest('.note, a, button')) {
    return;
  }
  const touch = event.changedTouches[0];
  const pageY = touch.clientY + window.scrollY;
  touchStroke = {
    id: touch.identifier,
    startX: touch.clientX,
    startY: touch.clientY,
    clientX: touch.clientX,
    clientY: touch.clientY,
    pageX: touch.clientX,
    pageY: pageY,
    mode: 'wait',
    wipeSince: 0,
    timer: setTimeout(beginTouchWipe, HOLD_MS)
  };
  userWipeAt(touch.clientX, pageY, FINGER_MARK_RADIUS, 0.55);
  requestDraw();
}

function onTouchMove(event) {
  if (!touchStroke) {
    return;
  }
  if (event.touches.length > 1) {
    endTouchStroke();
    return;
  }
  const touch = findTouch(event.changedTouches, touchStroke.id);
  if (!touch) {
    return;
  }
  if (touchStroke.mode === 'wait') {
    const movedX = touch.clientX - touchStroke.startX;
    const movedY = touch.clientY - touchStroke.startY;
    if (Math.hypot(movedX, movedY) < HOLD_SLOP) {
      return;
    }
    clearTimeout(touchStroke.timer);
    if (Math.abs(movedX) > Math.abs(movedY) * 1.2) {
      // 横へ動かした: 最初の画面は横にスクロールしないので、そのまま拭く
      touchStroke.mode = 'wipe';
      touchStroke.wipeSince = performance.now();
    } else {
      // 縦へ動かした: スクロールに任せる
      touchStroke.mode = 'scroll';
    }
  }
  if (touchStroke.mode !== 'wipe') {
    return;
  }
  if (event.cancelable) {
    event.preventDefault();
  }
  const pageX = touch.clientX;
  const pageY = touch.clientY + window.scrollY;
  userWipeLine(touchStroke.pageX, touchStroke.pageY, pageX, pageY, brushRadius(), 1);
  touchStroke.pageX = pageX;
  touchStroke.pageY = pageY;
  touchStroke.clientX = touch.clientX;
  touchStroke.clientY = touch.clientY;
  requestDraw();
}

function onTouchEnd(event) {
  if (!touchStroke) {
    return;
  }
  if (!findTouch(event.changedTouches, touchStroke.id)) {
    return;
  }
  // 拭いていた指を離した時は「押した」にしない
  if (touchStroke.mode === 'wipe' && event.cancelable) {
    event.preventDefault();
  }
  endTouchStroke();
}

// 長押しで出るメニューを止める（拭いている時だけ）
function onContextMenu(event) {
  if (touchStroke) {
    event.preventDefault();
  }
}

function watchTouches(area) {
  area.addEventListener('touchstart', onTouchStart, { passive: true });
  area.addEventListener('touchmove', onTouchMove, { passive: false });
  area.addEventListener('touchend', onTouchEnd, { passive: false });
  area.addEventListener('touchcancel', onTouchEnd, { passive: true });
  area.addEventListener('contextmenu', onContextMenu);
}
if (heroElement) {
  watchTouches(heroElement);
}

// 画面の外（一覧の中で見えていない時・別のタブ）では止める
const screenWatcher = new IntersectionObserver(function (entries) {
  onScreen = entries[entries.length - 1].isIntersecting;
  if (onScreen) {
    startLoop();
  } else {
    stopLoop();
  }
});
screenWatcher.observe(document.getElementById('onScreenMarker'));
document.addEventListener('visibilitychange', function () {
  pageVisible = !document.hidden;
  if (pageVisible) {
    startLoop();
  } else {
    stopLoop();
  }
});

window.addEventListener('scroll', requestDraw, { passive: true });

// ---- 大きさが変わった時 ----

function setupAll() {
  measureView();
  sizeCanvas(fogCanvas, FOG_VIEW_SCALE);
  sizeCanvas(dropCanvas, pixelRatio);
  dropSprite = makeDropSprite();
  drawForest();
  drops = [];
  buildSceneryMap();
  scatterBeads(beadTarget(), glassScroll(), viewHeight);
  if (!reduceMotion) {
    warmUpRain();
  }
  if (reduceMotion) {
    // 止まった粒をページ全体に置く
    const pageHeight = sceneryMap.height / sceneryMapScale;
    scatterBeads(Math.round(beadTarget() * pageHeight / viewHeight), 0, pageHeight);
  }
  requestDraw();
}

let resizeTimer = 0;
let lastSetupWidth = 0;
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () {
    const newWidth = document.documentElement.clientWidth;
    if (newWidth !== lastSetupWidth) {
      lastSetupWidth = newWidth;
      setupAll();
      return;
    }
    // 高さだけ変わった時（スマホのアドレスバーなど）は窓の大きさだけ直す
    measureView();
    sizeCanvas(fogCanvas, FOG_VIEW_SCALE);
    sizeCanvas(dropCanvas, pixelRatio);
    fitSceneryMapToPage();
    if (Math.abs(viewHeight - forestPaintedHeight) > 120) {
      drawForest();
    }
    requestDraw();
  }, 150);
});

// 字や画像の読み込みでページの高さが変わったら、景色の曇りの地図の高さを合わせる
function onLayoutChange() {
  fitSceneryMapToPage();
  // 森が動く時: ページの高さが変わって森の道のりが大きく変わったら描き直す
  if (glassMode !== 'page' && Math.abs(viewHeight + forestTravel() - forestHeight) > 60) {
    drawForest();
  }
  requestDraw();
}
const layoutWatcher = new ResizeObserver(onLayoutChange);
layoutWatcher.observe(document.body);

// 作品のページで作品を替えた時: 曇りと雨を最初から
function restartRain() {
  setupAll();
}

reduceMotionQuery.addEventListener('change', function () {
  reduceMotion = reduceMotionQuery.matches;
  if (reduceMotion) {
    stopLoop();
  }
  setupAll();
  startLoop();
});

lastSetupWidth = document.documentElement.clientWidth;
setupAll();
startLoop();
if (document.fonts) {
  document.fonts.ready.then(onLayoutChange);
  document.fonts.addEventListener('loadingdone', onLayoutChange);
}
