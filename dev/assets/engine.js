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
const SLIDE_RADIUS = 4.6;       // これより大きい粒は流れ落ちる
const MAX_SLIDING = 10;
const TRAIL_STRENGTH = 0.1;     // 粒の跡は 1 回でうっすら（1 本で 4 分の 1 ほど晴れる）
const FRAME_MIN_MS = 15;        // 雨の動きは 1 秒 60 コマまで（120Hz の画面でも重さは同じ）

let viewWidth = 0;
let viewHeight = 0;
let pixelRatio = 1;
let forestPaintedHeight = 0;
const sceneryMap = document.createElement('canvas');
const sceneryMapContext = sceneryMap.getContext('2d');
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

function paintForest(g, width, height) {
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
    const length = height * (0.1 + random() * 0.15);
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
  const leafSize = Math.min(width, height) * 0.34;
  const leftLeaves = [[0.05, 0.75], [0.2, 0.35], [0.32, 1.05], [0.42, 0.05]];
  for (const leaf of leftLeaves) {
    paintBigLeaf(g, leafSize * leaf[0], height + leafSize * 0.12, leafSize * (0.8 + random() * 0.3), leaf[1], scene.bigLeafLeft);
  }
  const rightLeaves = [[0.05, -0.8], [0.22, -0.3], [0.36, -1.0]];
  for (const leaf of rightLeaves) {
    paintBigLeaf(g, width - leafSize * leaf[0], height + leafSize * 0.12, leafSize * (0.75 + random() * 0.3), leaf[1], scene.bigLeafRight);
  }
}

function drawForest() {
  // 大きすぎる時（全体の写真を撮る時など）は細かさを落とす
  let scale = pixelRatio;
  const maxPixels = 3500000;
  if (viewWidth * viewHeight * scale * scale > maxPixels) {
    scale = Math.sqrt(maxPixels / (viewWidth * viewHeight));
  }
  sizeCanvas(forestCanvas, scale);
  forestContext.setTransform(scale, 0, 0, scale, 0, 0);
  paintForest(forestContext, viewWidth, viewHeight);
  forestPaintedHeight = viewHeight;

  // 曇りの向こうに見える、ぼけた森
  blurredForest = document.createElement('canvas');
  blurredForest.width = Math.max(1, Math.round(viewWidth / 10));
  blurredForest.height = Math.max(1, Math.round(viewHeight / 10));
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
// 知らせる座標は wipeAt と同じページの座標。雨粒の跡や最初の跡は知らせない
const userWipeListeners = [];

function listenUserWipe(listener) {
  userWipeListeners.push(listener);
}

function userWipeLine(fromX, fromY, toX, toY, radius, strength) {
  wipeLine(fromX, fromY, toX, toY, radius, strength);
  userWipeListeners.forEach(function (listener) {
    listener(fromX, fromY, toX, toY, radius, strength);
  });
}

function userWipeAt(x, y, radius, strength) {
  wipeAt(x, y, radius, strength);
  userWipeListeners.forEach(function (listener) {
    listener(x, y, x, y, radius, strength);
  });
}

// 最初の画面: 指 4 本で一度ぬぐった跡
function wipeOpeningArc() {
  if (!heroElement) {
    return;
  }
  const heroTop = heroElement.getBoundingClientRect().top + window.scrollY;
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

// ---- 景色の曇りの地図（ページ全体。白いほど濃い） ----

function buildSceneryMap() {
  const pageHeight = document.documentElement.scrollHeight;
  sceneryMapScale = Math.min(0.5, Math.sqrt(SCENERY_MAP_MAX_PIXELS / (viewWidth * pageHeight)));
  sceneryMap.width = Math.max(1, Math.ceil(viewWidth * sceneryMapScale));
  sceneryMap.height = Math.max(1, Math.ceil(pageHeight * sceneryMapScale));
  sceneryMapContext.fillStyle = '#FFFFFF';
  sceneryMapContext.fillRect(0, 0, sceneryMap.width, sceneryMap.height);
  wipeOpeningArc();
  stampKeptWipes();
}

// ページの高さが変わった時（字の読み込みなど）、拭いた跡を残したまま地図を伸ばす
function fitSceneryMapToPage() {
  const newHeight = Math.ceil(document.documentElement.scrollHeight * sceneryMapScale);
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
  const scrollTop = window.scrollY;
  const top = Math.floor(scrollTop * sceneryMapScale) - 4;
  const height = Math.ceil(viewHeight * sceneryMapScale) + 8;
  regrowArea(sceneryMapContext, 0, top, sceneryMap.width, height);
  stampKeptWipes();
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
  if (keptWipes.length === 0) {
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

function scatterBeads(count, top, height) {
  for (let i = 0; i < count; i++) {
    const size = dropRandom();
    addBead(dropRandom() * viewWidth, top + dropRandom() * height, 0.9 + Math.pow(size, 1.6) * 4.2);
  }
}

// 流れた跡は曇りがうっすら取れる（縁はやわらかく）。
// 筆は道のりに同じ間隔で置く（コマごとに重ねると濃くなって、暗い絵の上で黒い線になるため）
function leaveTrail(drop) {
  const radius = drop.radius * 1.8;
  const spacing = Math.max(1, radius * 0.35);
  if (drop.trailX === undefined) {
    drop.trailX = drop.x;
    drop.trailY = drop.y;
    wipeAt(drop.x, drop.y, radius, TRAIL_STRENGTH, trailSprite);
    return;
  }
  let distance = Math.hypot(drop.x - drop.trailX, drop.y - drop.trailY);
  while (distance >= spacing) {
    const t = spacing / distance;
    drop.trailX += (drop.x - drop.trailX) * t;
    drop.trailY += (drop.y - drop.trailY) * t;
    wipeAt(drop.trailX, drop.trailY, radius, TRAIL_STRENGTH, trailSprite);
    distance -= spacing;
  }
}

function updateDrops(seconds) {
  const scrollTop = window.scrollY;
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
    soundDropHit(drops[drops.length - 1]);   // 音: 雨粒がガラスに当たって新しい粒ができた（soundlink.js）
  }
  // 雨が当たった粒は少し育つ
  if (drops.length > 0 && dropRandom() < seconds * 7) {
    const drop = drops[Math.floor(dropRandom() * drops.length)];
    if (!drop.sliding && drop.y > visibleTop && drop.y < visibleBottom) {
      drop.radius += 0.5 + dropRandom() * 0.9;
      soundDropHit(drop);   // 音: 雨粒がガラスの粒に当たった（soundlink.js）
    }
  }

  for (const drop of drops) {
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
  if (blurredForest) {
    g.drawImage(blurredForest, 0, 0, fogCanvas.width, fogCanvas.height);
  }
  g.fillStyle = scene.haze;
  g.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
  g.globalCompositeOperation = 'destination-in';
  drawSlice(
    g, sceneryMap,
    0, scrollTop * sceneryMapScale, sceneryMap.width, viewHeight * sceneryMapScale,
    0, 0, fogCanvas.width, fogCanvas.height
  );
  g.globalCompositeOperation = 'source-over';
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
  const scrollTop = window.scrollY;
  lastDrawnScroll = scrollTop;
  drawSceneryFog(scrollTop);
  drawDrops(scrollTop);
}

function warmUpRain() {
  const random = makeRandom(5);
  const scrollTop = window.scrollY;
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
  scatterBeads(beadTarget(), window.scrollY, viewHeight);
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
    if (Math.abs(viewHeight - forestPaintedHeight) > 120) {
      drawForest();
    }
    requestDraw();
  }, 150);
});

// 字や画像の読み込みでページの高さが変わったら、景色の曇りの地図の高さを合わせる
function onLayoutChange() {
  fitSceneryMapToPage();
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
