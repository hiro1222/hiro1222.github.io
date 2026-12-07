// 上のページの動き（はじめの「拭かれた後の曇り」の囲みは r09 の上のページからそのまま）

// ---- 拭かれた後の曇り（上のページの絵だけ） ----
// 背景をマウスで拭く時と同じ大きさの丸い筆で、斜めの Z 字（左下→右上→左下→…）に
// 少しかぶせながら往復して拭いた跡を型（SVG）にし、型の外側（絵の端）にだけ曇りを残す。
// 動きは無く、はじめから拭かれた後の形。向きや位置は絵ごとに少し変える

function randomBetween(low, high) {
  return low + Math.random() * (high - low);
}

// 点 (x, y) から向き (dx, dy) に伸ばした線のうち、絵の内側（端から margin より内）にある区間
function insideRange(x, y, dx, dy, width, height, margin) {
  const xA = (margin - x) / dx;
  const xB = (width - margin - x) / dx;
  const yA = (margin - y) / dy;
  const yB = (height - margin - y) / dy;
  const low = Math.max(Math.min(xA, xB), Math.min(yA, yB));
  const high = Math.min(Math.max(xA, xB), Math.max(yA, yB));
  if (low >= high) {
    return null;
  }
  return { low: low, high: high };
}

// 拭いた跡の絵（canvas、黒いほど晴れる）。絵の大きさは画面上の px。
// 絵より pad だけ大きく作って、筆の折り返しは絵の外（pad の中）でする。
// 同じ絵を、絵の上の曇りの型と、まわりの景色の曇り（雨の窓の部品）の両方に使う
function makeWipeStrokes(width, height, brush, pad) {
  // 拭く向き（左下→右上）と、往復ごとにずらす向き（拭く向きに直角で右下へ）
  const angle = randomBetween(30, 38) * Math.PI / 180;
  const alongX = Math.cos(angle);
  const alongY = -Math.sin(angle);
  const acrossX = Math.sin(angle);
  const acrossY = Math.cos(angle);

  const lineWidth = brush * 1.2;     // 筆で晴れる幅（マウスの筆より少し細い）
  const spacing = lineWidth * 0.8;   // 往復どうしを少しかぶせる（あいだに筋を残さない）

  // 絵をずらす向きに測った長さの 9 割を拭く。Z 字なので本数は奇数
  const reach = width * acrossX + height * acrossY;
  let passCount = Math.round(reach * 0.9 / spacing);
  if (passCount < 3) {
    passCount = 3;
  }
  if (passCount % 2 === 0) {
    passCount += 1;
  }

  const centerX = width / 2 + randomBetween(-0.04, 0.04) * width;
  const centerY = height / 2 + randomBetween(-0.04, 0.04) * height;

  // 往復の折り返し点を順に並べる（1 本目は 左下→右上、2 本目は 右上→左下 …）。canvas は pad の分ずらす。
  // 折り返す時の筆の中心は絵の中に残す。筆の縁が絵の端にかかって、端がぎりぎり曇るくらい。
  // 端からの距離は 1 回ごとに少しばらつかせる（手で拭いた時のように）
  const stampRadius = lineWidth * 0.7;  // 筆の丸の半径（下で道に沿って押す時も同じ）
  const points = [];
  for (let pass = 0; pass < passCount; pass += 1) {
    const shift = (pass - (passCount - 1) / 2) * spacing;
    const lineX = centerX + acrossX * shift;
    const lineY = centerY + acrossY * shift;
    const lowRange = insideRange(lineX, lineY, alongX, alongY, width, height, randomBetween(0.45, 0.75) * stampRadius);
    const highRange = insideRange(lineX, lineY, alongX, alongY, width, height, randomBetween(0.45, 0.75) * stampRadius);
    if (lowRange === null || highRange === null) {
      continue;
    }
    const lowerLeft = [pad + lineX + alongX * lowRange.low, pad + lineY + alongY * lowRange.low];
    const upperRight = [pad + lineX + alongX * highRange.high, pad + lineY + alongY * highRange.high];
    if (pass % 2 === 0) {
      points.push(lowerLeft, upperRight);
    } else {
      points.push(upperRight, lowerLeft);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width + pad * 2);
  canvas.height = Math.ceil(height + pad * 2);
  const g = canvas.getContext('2d');
  // 背景をなぞって拭く時と同じ筆（brushSprite、縁のやわらかい丸）を、道に沿って少しずつ押す
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1];
    const to = points[i];
    const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.max(1, Math.ceil(distance / (stampRadius * 0.3)));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const x = from[0] + (to[0] - from[0]) * t;
      const y = from[1] + (to[1] - from[1]) * t;
      g.drawImage(brushSprite, x - stampRadius, y - stampRadius, stampRadius * 2, stampRadius * 2);
    }
  }
  return canvas;
}

// 絵の上の曇りの型。絵の所を切り出して、拭いた所だけ透明にする
function makeFogMask(strokes, width, height, pad) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(strokes, -pad, -pad);
  return 'url("' + canvas.toDataURL('image/png') + '")';
}

// 絵の端の曇りに残った水の粒を少し（真ん中には置かない）
function makeWipeDrops(width, height) {
  let drops = '';
  const count = 6 + Math.floor(Math.random() * 4);
  for (let i = 0; i < count; i += 1) {
    // 中心からの向きを決めて、端の近くに置く
    const angle = randomBetween(0, Math.PI * 2);
    const distance = randomBetween(0.85, 1.0);
    let x = width / 2 + Math.cos(angle) * width * 0.5 * distance;
    let y = height / 2 + Math.sin(angle) * height * 0.5 * distance;
    x = Math.min(width - 5, Math.max(5, x));
    y = Math.min(height - 5, Math.max(5, y));
    const radius = randomBetween(1.2, 2.8);
    drops += '<circle class="drop-body" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + radius.toFixed(2) + '"/>';
    drops += '<circle class="drop-shine" cx="' + (x - radius * 0.35).toFixed(1) + '" cy="' + (y - radius * 0.35).toFixed(1) + '" r="' + (radius * 0.3).toFixed(2) + '"/>';
  }
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  layer.setAttribute('class', 'wipe-drops');
  layer.setAttribute('viewBox', '0 0 ' + width.toFixed(0) + ' ' + height.toFixed(0));
  layer.setAttribute('preserveAspectRatio', 'none');
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = drops;
  return layer;
}

// 絵（.window）に、拭かれた後の曇りと水の粒を重ねる。
// 筆の大きさは画面上の px なので、絵の大きさが決まってから作る（大きく変わった時だけ作り直す）
function addWipedLook(picture) {
  const fog = makeElement('div', 'wipe-fog');
  picture.append(fog);
  let drops = null;
  let madeWidth = 0;
  const sizeWatcher = new ResizeObserver(function () {
    const box = picture.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) {
      return;
    }
    if (madeWidth > 0 && Math.abs(box.width - madeWidth) < madeWidth * 0.2) {
      return;
    }
    madeWidth = box.width;
    // brushRadius() は背景をなぞって拭く筆の大きさ（雨の窓の部品にある）
    const brush = brushRadius();
    const pad = Math.round(brush * 1.0);  // 筆の縁が絵の外へ少し出る分（筆の丸の半径より大きく）
    const strokes = makeWipeStrokes(box.width, box.height, brush, pad);
    const mask = makeFogMask(strokes, box.width, box.height, pad);
    fog.style.webkitMaskImage = mask;
    fog.style.maskImage = mask;
    // 絵のまわりの景色の曇りにも同じ跡を押す（曇りが戻っても消えない。雨の窓の部品にある）
    keepWiped(picture, strokes, pad);
    if (drops) {
      drops.remove();
    }
    drops = makeWipeDrops(box.width, box.height);
    picture.append(drops);
  });
  sizeWatcher.observe(picture);
}


// =========================================================
// 上のページ: HTML に書いてある作品の行・写真・連絡先に、動きを付ける
// =========================================================

// ---- 作品の行: ジャケットの後ろのレコードと、拭かれた後の曇り。行のどこを押しても作品のページへ ----
for (const row of document.querySelectorAll('.work-row')) {
  const picture = row.querySelector('.row-jacket');
  picture.prepend(makeRowDisc());
  // 絵がまだ無い作品（「IMAGE 準備中」）は曇らせない
  if (picture.querySelector('img')) {
    addWipedLook(picture);
  }
  const url = row.querySelector('.row-link').href;
  row.addEventListener('click', function (event) {
    goWhenPictureClicked(event, url);
  });
}

// ---- プロフィールの写真にも、拭かれた後の曇り ----
for (const picture of document.querySelectorAll('.photo-row .window')) {
  addWipedLook(picture);
}

// ---- 連絡先のコピー ----
const copyStatus = document.getElementById('copyStatus');
let copyStatusTimer = 0;

// 古いやり方: 見えない入力欄に入れて選んでコピー（クリップボードの許可が無い時）
function copyTextOldWay(text) {
  const field = makeElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  const done = document.execCommand('copy');
  field.remove();
  if (done) {
    return Promise.resolve();
  }
  return Promise.reject(new Error('copy'));
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).catch(function () {
      return copyTextOldWay(text);
    });
  }
  return copyTextOldWay(text);
}

// コピーのボタン: data-copy の欄の字をコピーする（data-text がある時はそちら）
for (const button of document.querySelectorAll('.copy-button[data-copy]')) {
  const target = document.getElementById(button.dataset.copy);
  // 中身がまだの欄（「準備中」）はコピーしない
  if (!target || target.querySelector('.todo')) {
    continue;
  }
  button.disabled = false;
  button.addEventListener('click', function () {
    let text = target.textContent.trim();
    if (button.dataset.text) {
      text = button.dataset.text;
    }
    copyText(text).then(function () {
      copyStatus.textContent = 'コピーしました';
      clearTimeout(copyStatusTimer);
      copyStatusTimer = setTimeout(function () { copyStatus.textContent = ''; }, 2500);
    }).catch(function () {
      // コピーできない時は、字を選んだ形にしておく（長押しでコピーできる）
      const range = document.createRange();
      range.selectNodeContents(target);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
  });
}

// ---- 上の帯: 今見ている節に印を付ける ----
const barLinks = document.querySelectorAll('.bar-links a');
function markCurrentSection(sectionId) {
  for (const link of barLinks) {
    if (link.dataset.section === sectionId) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}
// 画面のまん中あたりの細い帯にかかった節を「今」とする
const sectionWatcher = new IntersectionObserver(function (entries) {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      markCurrentSection(entry.target.id);
      tellSoundSection(entry.target.id);   // 音: 節ごとの響き
    }
  }
}, { rootMargin: '-45% 0px -50% 0px' });
for (const id of ['hero', 'works', 'profile', 'contact']) {
  sectionWatcher.observe(document.getElementById(id));
}
