// =========================================================
// 雨粒（Codrops「Rain & Water Effect Experiments」の作りをそのまま真似た物）
// =========================================================
// 2026-12-09 本人「今のに仕組みを追加するんじゃなくて、これをそのまま真似て」。
// 元: Lucas Bebber さん（Codrops、2015）https://tympanus.net/codrops/2015/11/04/rain-water-effect-experiments/
// 動きの決まりと数（デモの天気「rain」の値）は元のまま。コードはこのサイトの書き方で書き直した。
// 粒の絵（元は drop-alpha.png と drop-color.png）は、元の絵の濃さと色を測って、同じ形を式で作っている。
//
// しくみ:
//   ・粒ごとに「粒の絵」を、水の地図（waterMap、画面と同じ広さの canvas）に重ねて描く
//   ・粒の絵の濃さはぼけた丸。glass.js が「濃さ × 6 − 3」で切るので、近い粒はぼけが重なってつながって見える
//   ・粒の絵の色: 緑 = 横の向き、赤 = 縦の向き（粒のその場所から、向こうのどこが見えるか）、青 = 粒の厚み
//   ・細かい粒は別の canvas（dropletMap）に描きためる。動く粒が通った所だけ消す
//   ・座標は画面の px（CSS の px）。地図に描く時だけ waterScale を掛ける
// 雨粒を動かすのは glass.js（WebGL が使える時だけ）。使えない時は engine.js の前の雨のまま。

// デモの天気「rain」の値（元の決まりの値に、デモで上書きした値を重ねた物）。
// 雨の量だけ元より少なくした（12-09 本人「少しだけ雨の量減らして」。元は rainChance 0.35・dropletsRate 50）。
// 細かい粒は動く粒が通るまで溜まり続けるので、雨を減らすと拭く分も減って量が変わらない → 細かい粒の方を多めに減らした
const RAIN_OPTIONS = {
  minR: 20,                // 大きい粒の半径の小さい方（粒の絵の半分の大きさ。見えるのはその 3 割ほど）
  maxR: 50,                // 大きい方
  maxDrops: 900,           // 粒の数の上限（画面の広さで増減）
  rainChance: 0.3,         // 1 コマに雨が当たる確率
  rainLimit: 6,            // 1 コマに当たる粒の数の上限
  dropletsRate: 30,        // 1 コマに増える細かい粒の数
  dropletsSize: [3, 5.5],  // 細かい粒の半径
  dropletsCleaningRadiusMultiplier: 0.28,   // 動く粒が細かい粒を消す幅（半径の何倍）
  raining: true,
  globalTimeScale: 1,
  trailRate: 1,            // 跡の粒を残す速さ
  autoShrink: true,        // 小さい粒は少しずつ縮んで消える
  spawnArea: [-0.1, 0.95], // 雨が当たる高さ（画面の高さの何倍から何倍まで）
  trailScaleRange: [0.25, 0.35],            // 跡の粒の半径（残した粒の何倍）
  collisionRadius: 0.45,   // 2 粒の半径の和のこの倍まで近づいたら 1 つになる
  collisionRadiusIncrease: 0.0002,          // 速い粒ほど、少し遠くの粒まで飲みこむ
  dropFallMultiplier: 1,
  collisionBoostMultiplier: 0.05,           // 飲みこんだ時に付く勢い
  collisionBoost: 1
};
const RAIN_DELTA_R = RAIN_OPTIONS.maxR - RAIN_OPTIONS.minR;
const WATER_SPRITE_SIZE = 64;    // 粒の絵の 1 辺（px。元と同じ）
const WATER_DEPTH_STEPS = 255;   // 粒の厚みの段の数（青の 0〜254。元と同じ）
const WATER_MAX_SCALE = 2;       // 水の地図の細かさの上限（画面 1px を何 px で描くか）。元は画面の細かさのまま（スマホで重いので 2 まで）
const WATER_WARM_UP_STEPS = 180; // はじめに進めておくコマ数（3 秒ぶん）

const waterMap = document.createElement('canvas');      // 水の地図（glass.js が WebGL へ送る）
const waterMapContext = waterMap.getContext('2d');
const dropletMap = document.createElement('canvas');    // 細かい粒を描きためる所
const dropletMapContext = dropletMap.getContext('2d');
const dropletCopy = document.createElement('canvas');   // スクロールで細かい粒をずらす時の写し
const dropletCopyContext = dropletCopy.getContext('2d');
let waterSprites = [];       // 厚みの段ごとの粒の絵
let waterEraser = null;      // 細かい粒を消す黒い丸
let waterWidth = 0;          // 画面の広さ（CSS の px）
let waterHeight = 0;
let waterScale = 1;          // 画面 1px を地図の何 px で描くか
let waterAreaMultiplier = 1; // 画面が広いほど、雨と細かい粒を増やす
let waterDrops = [];
let dropletCounter = 0;
let waterScroll = 0;         // 粒の位置を決めた時の窓のスクロール（CSS の px）
let waterStepped = false;    // 動かした後、まだ地図に描いていない時は true

// ---- 乱数（元の random・chance と同じ） ----

// from〜to の乱数。curve を渡すと、0〜1 の乱数をそれで曲げてから使う（小さい値を多くする時など）
function rainRandom(from, to, curve) {
  let t = Math.random();
  if (curve) {
    t = curve(t);
  }
  return from + t * (to - from);
}

function rainChance(probability) {
  return Math.random() <= probability;
}

// ---- 粒の絵（元の絵を測った形） ----

// 濃さ（元の drop-alpha.png、128px 四方）: 横はぼけた丸（幅 18.9px のガウス）。
// 縦は、下は横とほぼ同じぼけ方（18.6px）、上は少しゆるく（21px）、中心から 37px 上で切れる（しずくの頭）
function spriteAlphaAt(dx, dy) {
  const across = Math.exp(-(dx * dx) / (2 * 18.9 * 18.9));
  let upDown = 0;
  if (dy >= 0) {
    upDown = Math.exp(-(dy * dy) / (2 * 18.6 * 18.6));
  } else {
    const up = -dy;
    const cut = Math.min(1, Math.max(0, (37 - up) / 10));
    upDown = Math.exp(-(up * up) / (2 * 21 * 21)) * cut;
  }
  return across * upDown;
}

// 向きの強さ: 中心から離れるほど強い（0〜64px → 0〜1。外ほど増え方がゆるい）
function spriteBendAt(distance) {
  const t = Math.min(64, distance) / 64;
  return 1 - Math.pow(1 - t, 1.25);
}

// 緑（元の drop-color.png）: 横の向き。左端 255・まん中 128・右端 0。頭（上）の方ほど弱い
function spriteGreenAt(dx, dy) {
  let side = spriteBendAt(Math.abs(dx));
  if (dx > 0) {
    side = -side;
  }
  let narrow = 1;
  if (dy < 0) {
    narrow = Math.max(0, 1 - Math.pow(-dy / 34, 1.6));
  }
  return 128 + 127 * side * narrow;
}

// 赤: 縦の向き。下へ行くほど 0 へ（上の景色が逆さに映る）。上は少しだけ 128 より上
function spriteRedAt(dy) {
  if (dy >= 0) {
    return 128 - 128 * spriteBendAt(dy);
  }
  const up = Math.min(40, -dy);
  return 128 + 128 * 0.23 * Math.sin(Math.PI * up / 40);
}

// 厚みの段ごとに粒の絵を作る（色と濃さは同じで、青だけ違う）
function makeWaterSprites() {
  const size = WATER_SPRITE_SIZE;
  const base = new Uint8ClampedArray(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      // 元の絵（128px）での、中心からの位置
      const dx = (column + 0.5) * 128 / size - 64;
      const dy = (row + 0.5) * 128 / size - 64;
      const at = (row * size + column) * 4;
      base[at] = spriteRedAt(dy);
      base[at + 1] = spriteGreenAt(dx, dy);
      base[at + 2] = 0;
      base[at + 3] = 254 * spriteAlphaAt(dx, dy);
    }
  }
  waterSprites = [];
  for (let depth = 0; depth < WATER_DEPTH_STEPS; depth++) {
    const pixels = new Uint8ClampedArray(base);
    for (let at = 2; at < pixels.length; at += 4) {
      pixels[at] = depth;
    }
    const sprite = document.createElement('canvas');
    sprite.width = size;
    sprite.height = size;
    sprite.getContext('2d').putImageData(new ImageData(pixels, size, size), 0, 0);
    waterSprites.push(sprite);
  }
  // 細かい粒を消す丸
  waterEraser = document.createElement('canvas');
  waterEraser.width = 128;
  waterEraser.height = 128;
  const eraser = waterEraser.getContext('2d');
  eraser.fillStyle = '#000';
  eraser.beginPath();
  eraser.arc(64, 64, 64, 0, Math.PI * 2);
  eraser.fill();
}

// ---- 地図の用意 ----

// 画面の広さが変わったか（変わったら setupWater で作り直す）
function waterNeedsSetup() {
  const scale = Math.min(pixelRatio, WATER_MAX_SCALE);
  return waterWidth !== viewWidth || waterHeight !== viewHeight || waterScale !== scale;
}

// 地図を画面の広さに合わせる。粒と細かい粒は、そのまま残す（スマホでアドレスバーが出入りしても雨が消えない）
function setupWater() {
  if (waterSprites.length === 0) {
    makeWaterSprites();
  }
  const oldWidth = dropletMap.width;
  const oldHeight = dropletMap.height;
  if (oldWidth > 0 && oldHeight > 0) {
    dropletCopy.width = oldWidth;
    dropletCopy.height = oldHeight;
    dropletCopyContext.drawImage(dropletMap, 0, 0);
  }
  const oldScale = waterScale;
  waterWidth = viewWidth;
  waterHeight = viewHeight;
  waterScale = Math.min(pixelRatio, WATER_MAX_SCALE);
  waterMap.width = Math.round(waterWidth * waterScale);
  waterMap.height = Math.round(waterHeight * waterScale);
  dropletMap.width = waterMap.width;
  dropletMap.height = waterMap.height;
  if (oldWidth > 0 && oldHeight > 0) {
    const ratio = waterScale / oldScale;
    dropletMapContext.drawImage(dropletCopy, 0, 0, oldWidth * ratio, oldHeight * ratio);
  }
  // 元は canvas の px 数 ÷ 画面の細かさ（= CSS の広さ × 画面の細かさ）で数を決めている。同じにする
  waterAreaMultiplier = Math.sqrt(waterWidth * waterHeight * pixelRatio / (1024 * 768));
  waterScroll = glassScroll();
  waterStepped = true;
}

// 粒と細かい粒を全部消す（作品を替えた時など、雨を最初からにする時）
function clearWater() {
  waterDrops = [];
  dropletCounter = 0;
  dropletMapContext.clearRect(0, 0, dropletMap.width, dropletMap.height);
  waterScroll = glassScroll();
  waterStepped = true;
}

// はじめから雨が付いた窓にする（元は何も無い所から降り始める）。ここで当たる粒の音は鳴らさない
function warmUpWater(steps) {
  for (let i = 0; i < steps; i++) {
    stepWater(1, false);
  }
}

// 窓がスクロールした分だけ、粒と細かい粒をずらす（雨はガラスに付いているので、ページと一緒に動く）
function shiftWater(scrollTop) {
  const moved = scrollTop - waterScroll;
  if (moved === 0) {
    return;
  }
  waterScroll = scrollTop;
  waterStepped = true;
  // 画面 1 枚より遠くへ飛んだ時は、雨を付け直す
  if (Math.abs(moved) >= waterHeight) {
    clearWater();
    warmUpWater(WATER_WARM_UP_STEPS);
    return;
  }
  for (const drop of waterDrops) {
    drop.y -= moved;
  }
  waterDrops = waterDrops.filter(function (drop) {
    return drop.y > -drop.r * 3 && drop.y < waterHeight + drop.r * 3;
  });
  dropletCopy.width = dropletMap.width;
  dropletCopy.height = dropletMap.height;
  dropletCopyContext.drawImage(dropletMap, 0, 0);
  dropletMapContext.clearRect(0, 0, dropletMap.width, dropletMap.height);
  dropletMapContext.drawImage(dropletCopy, 0, -moved * waterScale);
}

// ---- 粒 ----

function makeWaterDrop(values) {
  if (waterDrops.length >= RAIN_OPTIONS.maxDrops * waterAreaMultiplier) {
    return null;
  }
  const drop = {
    x: 0,
    y: 0,
    r: 0,
    spreadX: 0,      // 当たった直後の横の広がり（すぐ縮む）
    spreadY: 0,
    momentum: 0,     // 下へ落ちる勢い
    momentumX: 0,    // 横の勢い（飲みこんだ粒の方へ寄る）
    lastSpawn: 0,    // 跡の粒を残してから動いた量
    nextSpawn: 0,    // 次に跡の粒を残すまでの量
    parent: null,    // 跡の粒の時は、残した粒（親子はくっつかない）
    isNew: true,
    killed: false,
    shrink: 0        // 1 コマに縮む量
  };
  return Object.assign(drop, values);
}

// 粒の絵を描く。大きい粒ほど厚い（青が濃い）。当たった直後の広がっている間は薄い
function drawWaterDrop(context, drop) {
  const scaleX = 1;
  const scaleY = 1.5;   // 粒は縦に 1.5 倍
  let depth = Math.max(0, Math.min(1, ((drop.r - RAIN_OPTIONS.minR) / RAIN_DELTA_R) * 0.9));
  depth *= 1 / ((drop.spreadX + drop.spreadY) * 0.5 + 1);
  const sprite = waterSprites[Math.floor(depth * (waterSprites.length - 1))];
  const width = drop.r * 2 * scaleX * (drop.spreadX + 1);
  const height = drop.r * 2 * scaleY * (drop.spreadY + 1);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  context.drawImage(sprite, (drop.x - width / 2) * waterScale, (drop.y - height / 2) * waterScale, width * waterScale, height * waterScale);
}

// 動く粒が通った所の細かい粒を消す（元と同じく、丸を下へ 1.5 倍に伸ばして消す）
function clearDroplets(x, y, r) {
  dropletMapContext.globalCompositeOperation = 'destination-out';
  dropletMapContext.drawImage(waterEraser, (x - r) * waterScale, (y - r) * waterScale, r * 2 * waterScale, r * 2 * waterScale * 1.5);
  dropletMapContext.globalCompositeOperation = 'source-over';
}

// 雨が当たって新しい粒ができる
function spawnRain(timeScale, withSound) {
  const newDrops = [];
  if (!RAIN_OPTIONS.raining) {
    return newDrops;
  }
  const limit = RAIN_OPTIONS.rainLimit * timeScale * waterAreaMultiplier;
  let count = 0;
  while (rainChance(RAIN_OPTIONS.rainChance * timeScale * waterAreaMultiplier) && count < limit) {
    count += 1;
    const r = rainRandom(RAIN_OPTIONS.minR, RAIN_OPTIONS.maxR, function (n) {
      return Math.pow(n, 3);   // 小さい粒が多い
    });
    const drop = makeWaterDrop({
      x: rainRandom(0, waterWidth),
      y: rainRandom(waterHeight * RAIN_OPTIONS.spawnArea[0], waterHeight * RAIN_OPTIONS.spawnArea[1]),
      r: r,
      momentum: 1 + (r - RAIN_OPTIONS.minR) * 0.1 + rainRandom(0, 2),
      spreadX: 1.5,
      spreadY: 1.5
    });
    if (drop !== null) {
      newDrops.push(drop);
      if (withSound) {
        // 音: 雨粒がガラスに当たった（soundlink.js。半径は前の雨粒の大きさに合わせて渡す）
        soundDropHit({ x: drop.x, y: drop.y + waterScroll, radius: drop.r / 5.5 });
      }
    }
  }
  return newDrops;
}

// 細かい粒が増える（描きためるだけで、1 粒ずつは覚えていない）
function stepDroplets(timeScale) {
  if (!RAIN_OPTIONS.raining) {
    return;
  }
  dropletCounter += RAIN_OPTIONS.dropletsRate * timeScale * waterAreaMultiplier;
  while (dropletCounter > 0) {
    dropletCounter -= 1;
    const r = rainRandom(RAIN_OPTIONS.dropletsSize[0], RAIN_OPTIONS.dropletsSize[1], function (n) {
      return n * n;
    });
    drawWaterDrop(dropletMapContext, makeWaterDrop({ x: rainRandom(0, waterWidth), y: rainRandom(0, waterHeight), r: r }));
  }
}

// 1 コマぶん動かす。timeScale は 1/60 秒を 1 とした時間（元と同じく 1.1 まで）
function stepWater(timeScale, withSound) {
  const options = RAIN_OPTIONS;
  stepDroplets(timeScale);
  let newDrops = spawnRain(timeScale, withSound);

  // 上から順に並べる（近い粒どうしを、並びの近さで探すため）
  waterDrops.sort(function (a, b) {
    return (a.y * waterWidth + a.x) - (b.y * waterWidth + b.x);
  });

  for (let i = 0; i < waterDrops.length; i++) {
    const drop = waterDrops[i];
    if (drop.killed) {
      continue;
    }
    // ずり落ち始める（大きい粒ほど起きやすい）
    if (rainChance((drop.r - options.minR * options.dropFallMultiplier) * (0.1 / RAIN_DELTA_R) * timeScale)) {
      drop.momentum += rainRandom(0, (drop.r / options.maxR) * 4);
    }
    // 小さい粒は少しずつ縮んで消える
    if (options.autoShrink && drop.r <= options.minR && rainChance(0.05 * timeScale)) {
      drop.shrink += 0.01;
    }
    drop.r -= drop.shrink * timeScale;
    if (drop.r <= 0) {
      drop.killed = true;
    }
    // 跡: 動いた分だけためて、たまったら後ろに小さな粒を残す（残すたびに少し小さくなる）
    if (options.raining) {
      drop.lastSpawn += drop.momentum * timeScale * options.trailRate;
      if (drop.lastSpawn > drop.nextSpawn) {
        const trailDrop = makeWaterDrop({
          x: drop.x + rainRandom(-drop.r, drop.r) * 0.1,
          y: drop.y - drop.r * 0.01,
          r: drop.r * rainRandom(options.trailScaleRange[0], options.trailScaleRange[1]),
          spreadY: drop.momentum * 0.1,
          parent: drop
        });
        if (trailDrop !== null) {
          newDrops.push(trailDrop);
          drop.r *= Math.pow(0.97, timeScale);
          drop.lastSpawn = 0;
          drop.nextSpawn = rainRandom(options.minR, options.maxR) - drop.momentum * 2 * options.trailRate + (options.maxR - drop.r);
        }
      }
    }
    // 当たった直後の広がりは、すぐ縮む
    drop.spreadX *= Math.pow(0.4, timeScale);
    drop.spreadY *= Math.pow(0.7, timeScale);
    // 動く
    const moved = drop.momentum > 0;
    if (moved && !drop.killed) {
      drop.y += drop.momentum * options.globalTimeScale;
      drop.x += drop.momentumX * options.globalTimeScale;
      if (drop.y > waterHeight + drop.r) {
        drop.killed = true;
      }
    }
    // くっつく: 動いた粒・できたばかりの粒は、並びで後ろの 69 粒のうち、自分より小さくて近い粒を飲みこむ
    const checkCollision = (moved || drop.isNew) && !drop.killed;
    drop.isNew = false;
    if (checkCollision) {
      const neighbors = waterDrops.slice(i + 1, i + 70);
      for (const other of neighbors) {
        if (drop === other || drop.r <= other.r || drop.parent === other || other.parent === drop || other.killed) {
          continue;
        }
        const dx = other.x - drop.x;
        const dy = other.y - drop.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const reach = (drop.r + other.r) * (options.collisionRadius + drop.momentum * options.collisionRadiusIncrease * timeScale);
        if (distance < reach) {
          const area = Math.PI * drop.r * drop.r;
          const otherArea = Math.PI * other.r * other.r;
          // 元はここで maxR を上限にするつもりだったが、書き間違いで効いていない。見た目を同じにするため、ここでも付けない
          const targetR = Math.sqrt((area + otherArea * 0.8) / Math.PI);
          drop.r = targetR;
          drop.momentumX += dx * 0.1;
          drop.spreadX = 0;
          drop.spreadY = 0;
          other.killed = true;
          drop.momentum = Math.max(other.momentum, Math.min(40, drop.momentum + targetR * options.collisionBoostMultiplier + options.collisionBoost));
        }
      }
    }
    // 勢いは少しずつ落ちる
    drop.momentum -= Math.max(1, options.minR * 0.5 - drop.momentum) * 0.1 * timeScale;
    if (drop.momentum < 0) {
      drop.momentum = 0;
    }
    drop.momentumX *= Math.pow(0.7, timeScale);
    if (!drop.killed) {
      newDrops.push(drop);
      if (moved && options.dropletsRate > 0) {
        clearDroplets(drop.x, drop.y, drop.r * options.dropletsCleaningRadiusMultiplier);
      }
    }
  }
  waterDrops = newDrops;
  waterStepped = true;
}

// 水の地図を描く: 細かい粒を敷いてから、粒を 1 つずつ重ねる（できたばかりの粒は、元と同じく次のコマから描く）
function renderWater() {
  waterMapContext.globalCompositeOperation = 'source-over';
  waterMapContext.clearRect(0, 0, waterMap.width, waterMap.height);
  waterMapContext.drawImage(dropletMap, 0, 0);
  for (const drop of waterDrops) {
    if (!drop.isNew) {
      drawWaterDrop(waterMapContext, drop);
    }
  }
  waterStepped = false;
}
