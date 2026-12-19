// 上のページの動き（はじめの「拭かれた後の曇り」の囲みは r09 の上のページからそのまま）

// ---- 拭かれた後の曇り（上のページの絵だけ） ----
// 背景をマウスで拭く時と同じ大きさの丸い筆で、斜めの Z 字（左下→右上→左下→…）に
// 少しかぶせながら往復して拭いた跡を型にし、型の外側（絵の端）にだけ曇りを残す。
// はじめから拭かれた後の形。向きや位置は絵ごとに少し変える。
// 残った曇りはマウスでも拭ける（背景の曇りと同じ速さで曇り直す）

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

// ---- 絵の上の曇りもマウスで拭けるように ----
// 拭いた所だけ、曇りの上にはっきりした絵（canvas）を重ねる。曇りの層の型は作り直さない。
// どこまで拭いたかは絵ごとの小さな地図に持つ（白いほど曇っている。背景の曇りの地図と同じ決まり）
const PICTURE_FOG_SCALE = 0.5;    // 地図は絵の半分の細かさ（筆の縁がやわらかいので十分）
const PICTURE_REGROW_STEPS = 70;  // 背景と同じ戻し方で 60 回ほどで戻りきる。少し余裕を見て 70 回
const wipeablePictures = [];

function makeWipeablePicture(picture, clearLayer) {
  const fogMap = document.createElement('canvas');
  const wipeable = {
    picture: picture,
    image: picture.querySelector('img'),
    clearLayer: clearLayer,
    fogMap: fogMap,
    fogContext: fogMap.getContext('2d'),
    ready: false,       // 絵の大きさが決まって地図ができた
    wiped: false,       // 人が拭いた所がまだ残っている
    regrowCount: 0,     // 最後に拭いてから曇りを戻した回数
    drawWaiting: false
  };
  wipeablePictures.push(wipeable);
  return wipeable;
}

// 地図を曇りで埋め直す（絵の大きさが大きく変わった時。拭いた所は消える）
function resetPictureFog(wipeable, width, height) {
  wipeable.fogMap.width = Math.max(1, Math.ceil(width * PICTURE_FOG_SCALE));
  wipeable.fogMap.height = Math.max(1, Math.ceil(height * PICTURE_FOG_SCALE));
  wipeable.fogContext.fillStyle = '#FFFFFF';
  wipeable.fogContext.fillRect(0, 0, wipeable.fogMap.width, wipeable.fogMap.height);
  wipeable.ready = true;
  wipeable.wiped = false;
  hideClearLayer(wipeable);
}

// 絵の中の座標 (fromX, fromY) → (toX, toY) を拭く。scale は絵の px から地図の px への倍率。
// stampMap・brushSprite は背景を拭く時と同じ筆（雨の窓の部品にある）
function wipePicture(wipeable, fromX, fromY, toX, toY, radius, strength, scale) {
  const distance = Math.hypot(toX - fromX, toY - fromY);
  const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.35)));
  const mapRadius = Math.max(0.6, radius * scale);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const x = (fromX + (toX - fromX) * t) * scale;
    const y = (fromY + (toY - fromY) * t) * scale;
    stampMap(wipeable.fogContext, x, y, mapRadius, strength, brushSprite);
  }
  wipeable.wiped = true;
  wipeable.regrowCount = 0;
  requestClearDraw(wipeable);
}

// 描くのは次のコマで 1 回だけ（マウスが速く動いても描きすぎない）
function requestClearDraw(wipeable) {
  if (wipeable.drawWaiting) {
    return;
  }
  wipeable.drawWaiting = true;
  requestAnimationFrame(function () {
    wipeable.drawWaiting = false;
    drawClearLayer(wipeable);
  });
}

// はっきりした絵を描いてから、まだ曇っている所（地図の白い所）を抜く
function drawClearLayer(wipeable) {
  const image = wipeable.image;
  if (!wipeable.wiped || !image || !image.complete || image.naturalWidth === 0) {
    return;
  }
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const layer = wipeable.clearLayer;
  const layerWidth = Math.max(1, Math.round(wipeable.picture.clientWidth * ratio));
  const layerHeight = Math.max(1, Math.round(wipeable.picture.clientHeight * ratio));
  if (layer.width !== layerWidth || layer.height !== layerHeight) {
    layer.width = layerWidth;
    layer.height = layerHeight;
  }
  const g = layer.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, layerWidth, layerHeight);
  g.imageSmoothingQuality = 'high';
  // 絵（img）は枠の中の位置のまま描く
  g.drawImage(image, image.offsetLeft * ratio, image.offsetTop * ratio, image.offsetWidth * ratio, image.offsetHeight * ratio);
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(wipeable.fogMap, 0, 0, layerWidth, layerHeight);
  g.globalCompositeOperation = 'source-over';
  layer.hidden = false;
}

// 曇りが戻りきったら隠して、描いた絵の写しも捨てる（重さを残さない）
function hideClearLayer(wipeable) {
  wipeable.clearLayer.hidden = true;
  wipeable.clearLayer.width = 1;
  wipeable.clearLayer.height = 1;
}

// 人が拭いた時（雨の窓の部品が知らせる。座標はページの座標）: 筆がかかった絵の曇りも拭く
function wipePicturesUnderBrush(fromX, fromY, toX, toY, radius, strength) {
  const scrollTop = window.scrollY;
  wipeablePictures.forEach(function (wipeable) {
    if (!wipeable.ready) {
      return;
    }
    const box = wipeable.picture.getBoundingClientRect();
    const left = box.left;
    const top = box.top + scrollTop;
    const missesSideways = Math.max(fromX, toX) + radius < left || Math.min(fromX, toX) - radius > left + box.width;
    const missesUpDown = Math.max(fromY, toY) + radius < top || Math.min(fromY, toY) - radius > top + box.height;
    if (missesSideways || missesUpDown) {
      return;
    }
    // 地図は作った時の大きさのまま。今の絵の大きさとの比で地図の px に直す
    const scale = wipeable.fogMap.width / box.width;
    wipePicture(wipeable, fromX - left, fromY - top, toX - left, toY - top, radius, strength, scale);
  });
}

// 背景の曇りを戻す時（雨の窓の部品が知らせる）: 絵の上の拭いた所も同じだけ戻す
function regrowPictureFog() {
  wipeablePictures.forEach(function (wipeable) {
    if (!wipeable.wiped) {
      return;
    }
    // regrowArea は背景の曇りを戻すのと同じ関数（雨の窓の部品にある）
    regrowArea(wipeable.fogContext, 0, 0, wipeable.fogMap.width, wipeable.fogMap.height);
    wipeable.regrowCount += 1;
    if (wipeable.regrowCount > PICTURE_REGROW_STEPS) {
      wipeable.wiped = false;
      hideClearLayer(wipeable);
      return;
    }
    requestClearDraw(wipeable);
  });
}

// 知らせを受け取る登録は、雨の窓の部品が読み込まれてから（1 枚のページでは部品がこの後ろにあるため）
document.addEventListener('DOMContentLoaded', function () {
  listenUserWipe(wipePicturesUnderBrush);
  listenRegrow(regrowPictureFog);
});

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
  const clearLayer = document.createElement('canvas');
  clearLayer.className = 'wipe-clear';
  clearLayer.setAttribute('aria-hidden', 'true');
  clearLayer.hidden = true;
  picture.append(fog, clearLayer);
  const wipeable = makeWipeablePicture(picture, clearLayer);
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
    // マウスで拭く所の地図も作り直す
    resetPictureFog(wipeable, box.width, box.height);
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

// 絵（作品のジャケット・プロフィールの写真）の上に、拭かれた後の曇りを残すか
// 12-10 本人「写真の上の曇り要らないかも」→ false（絵ははっきり見える）。true に戻すと前の形（曇りの縁・水の粒・マウスで拭ける）
const PICTURE_FOG = false;

// ---- 作品の行: ジャケットの後ろのレコードと、拭かれた後の曇り。行のどこを押しても作品のページへ ----
for (const row of document.querySelectorAll('.work-row')) {
  const picture = row.querySelector('.row-jacket');
  picture.prepend(makeRowDisc());
  // 絵がまだ無い作品（「画像 準備中」）は曇らせない
  if (PICTURE_FOG && picture.querySelector('img')) {
    addWipedLook(picture);
  }
  const url = row.querySelector('.row-link').href;
  row.addEventListener('click', function (event) {
    goWhenPictureClicked(event, url);
  });
}

// ---- プロフィールの写真にも、拭かれた後の曇り ----
if (PICTURE_FOG) {
  for (const picture of document.querySelectorAll('.profile-photo')) {
    addWipedLook(picture);
  }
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
// 12-12 本人「もくじを プロフィール 自己PR 個人作品 チーム作品 の4つに」
// 画面のまん中あたりの細い帯にかかっている所を「今」とする。
// プロフィールの中に自己PR があるので、帯にかかっている所のうち、並びの一番後ろ（中に入っている方）を選ぶ
// 自己PR の下のスキル・資格・受賞記録も「自己PR」のままにする（pr-range ＝ 自己PR から受賞記録までの箱）
const barLinks = document.querySelectorAll('.bar-links a, .menu-links a');
function markCurrentSection(sectionId) {
  for (const link of barLinks) {
    if (link.dataset.section === sectionId) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

// 見張る所。name は行き先の data-section、soundName は音で使う大きな節の名前（前と同じ hero・works・profile・contact）
// ページの上からの順に並べる
const watchedPlaces = [];
function watchPlace(element, name, soundName) {
  if (element) {
    watchedPlaces.push({ element: element, name: name, soundName: soundName, inBand: false });
  }
}
// 作品の段（個人制作・チーム制作・制作協力）は、見出しの id から段の箱を探す
function workGroupSection(groupName) {
  const heading = document.getElementById('group-' + groupName);
  if (heading) {
    return heading.closest('.work-group');
  }
  return null;
}
watchPlace(document.getElementById('hero'), 'hero', 'hero');
watchPlace(document.getElementById('profile'), 'profile', 'profile');
watchPlace(document.getElementById('pr-range'), 'pr-self', 'profile');
watchPlace(workGroupSection('solo'), 'group-solo', 'works');
watchPlace(workGroupSection('team'), 'group-team', 'works');
watchPlace(workGroupSection('coop'), 'group-coop', 'works');
watchPlace(document.getElementById('contact'), 'contact', 'contact');

let currentPlaceName = '';
let atPageEnd = false;   // ページの一番下（フッターが全部見えている所）まで来ているか

// 今いる所を 1 つ選んで、もくじの印を付け替える
function chooseCurrentPlace() {
  let current = null;
  for (const place of watchedPlaces) {
    if (place.inBand) {
      current = place;
    }
  }
  // 縦に長い大きな画面では、一番下まで来ても連絡先が画面のまん中まで上がってこない。一番下に着いたら連絡先にする
  const lastPlace = watchedPlaces[watchedPlaces.length - 1];
  if (atPageEnd && lastPlace) {
    current = lastPlace;
  }
  if (current === null || current.name === currentPlaceName) {
    return;
  }
  currentPlaceName = current.name;
  markCurrentSection(current.name);
  tellSoundSection(current.soundName);   // 音: 節ごとの響き
}

const sectionWatcher = new IntersectionObserver(function (entries) {
  for (const entry of entries) {
    for (const place of watchedPlaces) {
      if (place.element === entry.target) {
        place.inBand = entry.isIntersecting;
      }
    }
  }
  chooseCurrentPlace();
}, { rootMargin: '-45% 0px -50% 0px' });
for (const place of watchedPlaces) {
  sectionWatcher.observe(place.element);
}

// フッターが全部（0.95 以上）見えたら、ページの一番下
const pageFooter = document.querySelector('footer');
if (pageFooter) {
  const footerWatcher = new IntersectionObserver(function (entries) {
    const latest = entries[entries.length - 1];
    atPageEnd = latest.intersectionRatio >= 0.95;
    chooseCurrentPlace();
  }, { threshold: [0, 0.95] });
  footerWatcher.observe(pageFooter);
}

// ---- 下へ進む印: 見えている間だけ点を動かす ----
// 点はずっと降り続けるが、画面から外れたら止める（見えない所で描き直しを続けない）
const scrollCue = document.querySelector('.scroll-cue');
if (scrollCue && 'IntersectionObserver' in window) {
  const cueWatcher = new IntersectionObserver(function (entries) {
    for (const entry of entries) {
      scrollCue.classList.toggle('is-resting', !entry.isIntersecting);
      if (!entry.isIntersecting) {
        scrollCue.classList.remove('is-pushed');   // 見えない間に、つまみを上へ戻しておく
      }
    }
  });
  cueWatcher.observe(scrollCue);
}

// ---- 下へ進む印は DJ の縦フェーダー ----
// 押すとつまみが下がって、下へ進む。つまみを持って下げきっても進む（途中で離したら上へ戻る）
if (scrollCue) {
  const faderCap = scrollCue.querySelector('.fader-cap');
  const FADER_TRAVEL = 60;       // つまみが動ける長さ（px。CSS の --fader-travel と同じ）
  const DRAG_START = 4;          // これより動いたら「押した」でなく「下げている」
  const GO_POSITION = 0.6;       // ここより下で離したら進む（0 が上、1 が下）
  let dragStartY = null;
  let dragDistance = 0;
  let wasDragged = false;

  function putCapBack() {
    scrollCue.classList.remove('is-dragging');
    faderCap.style.transform = '';
    dragStartY = null;
  }

  scrollCue.addEventListener('pointerdown', function (event) {
    if (event.button !== 0) {
      return;
    }
    dragStartY = event.clientY;
    dragDistance = 0;
    wasDragged = false;
    scrollCue.setPointerCapture(event.pointerId);
  });
  scrollCue.addEventListener('pointermove', function (event) {
    if (dragStartY === null) {
      return;
    }
    const moved = event.clientY - dragStartY;
    if (Math.abs(moved) > DRAG_START) {
      wasDragged = true;
      scrollCue.classList.add('is-dragging');
    }
    if (wasDragged) {
      dragDistance = Math.min(FADER_TRAVEL, Math.max(0, moved));
      faderCap.style.transform = 'translateY(' + dragDistance + 'px)';
    }
  });
  scrollCue.addEventListener('pointerup', putCapBack);
  scrollCue.addEventListener('pointercancel', putCapBack);
  // 離した後に必ず click が来る。下げ足りなかった時だけ、進むのをやめる
  scrollCue.addEventListener('click', function (event) {
    if (wasDragged && dragDistance < FADER_TRAVEL * GO_POSITION) {
      event.preventDefault();
    } else {
      scrollCue.classList.add('is-pushed');
    }
    wasDragged = false;
  });
}
