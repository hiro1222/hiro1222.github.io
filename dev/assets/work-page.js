
// =========================================================
// 作品のページ: HTML に書いてある作品に、盤と針の腕・動画・資料の動きを付ける
// =========================================================

// ---- 盤と針の腕 ----
// 置き場所は 1400×563 の目盛り（ジャケットは 1000×563）。CSS の .deck も同じ比
const DECK = {
  width: 1400,
  height: 563,
  jacketWidth: 1000,
  recordCenterX: 1010,   // 出た時の盤の中心（ジャケットの右の縁のすぐ外）
  recordCenterY: 281.5,
  recordRadius: 270,
  tuckedCenterX: 720,    // 隠れている時の盤の中心（ジャケットの後ろ）
  grooveRadius: 250,     // 針を落とす溝（盤のいちばん外の溝）
  pivotX: 1355,          // 腕の支点
  pivotY: 70,
  armLength: 400         // 支点から針先まで
};
const RECORD_SLIDE_MS = 900;    // 盤が横へ出てくる時間（CSS の transition と同じ）
// 盤が画面に入っているかを見張る（外にある間は CSS で回すのを止める）
const deckWatcher = new IntersectionObserver(function (entries) {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      entry.target.classList.remove('is-out-of-view');
    } else {
      entry.target.classList.add('is-out-of-view');
    }
  }
});
const ARM_SWING_MS = 1000;      // 腕が振れる時間（CSS と同じ）

// 針先を、盤の中心から radius の所に置く時の腕の回し具合（度）。腕は真下向きに描いてある（r02 と同じ考え方）
function armAngleForRadius(radius) {
  const toCenterX = DECK.recordCenterX - DECK.pivotX;
  const toCenterY = DECK.recordCenterY - DECK.pivotY;
  const pivotToCenter = Math.hypot(toCenterX, toCenterY);
  // 支点・盤の中心・針先の三角形（余弦定理）で、支点の所の角を出す
  const cosine = (pivotToCenter * pivotToCenter + DECK.armLength * DECK.armLength - radius * radius)
    / (2 * pivotToCenter * DECK.armLength);
  const spread = Math.acos(Math.min(1, Math.max(-1, cosine)));
  const directionToCenter = Math.atan2(toCenterY, toCenterX);
  const armDirection = directionToCenter - spread;
  const restDirection = Math.PI / 2;
  return (armDirection - restDirection) * 180 / Math.PI;
}

// 目盛りの値を、.deck の幅・高さに対する % にする
function percentOfWidth(value) {
  return (value / DECK.width * 100) + '%';
}
function percentOfHeight(value) {
  return (value / DECK.height * 100) + '%';
}

function makeSvgElement(tagName, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tagName);
  for (const name in attributes) {
    element.setAttribute(name, attributes[name]);
  }
  return element;
}

// 腕の形（重り・棒・針の頭・指かけ）。真下を向いた形で描く
function makeArmShape() {
  const x = DECK.pivotX;
  const top = DECK.pivotY;
  const tipY = top + DECK.armLength;
  const shape = makeSvgElement('g', {});
  shape.append(makeSvgElement('rect', { x: x - 20, y: top - 76, width: 40, height: 54, rx: 8 }));
  shape.append(makeSvgElement('line', { x1: x, y1: top - 27, x2: x, y2: tipY - 46, 'stroke-width': 11, 'stroke-linecap': 'round' }));
  shape.append(makeSvgElement('rect', { x: x - 13, y: tipY - 51, width: 27, height: 59, rx: 5 }));
  shape.append(makeSvgElement('line', { x1: x + 13, y1: tipY - 30, x2: x + 32, y2: tipY - 38, 'stroke-width': 5, 'stroke-linecap': 'round' }));
  return shape;
}

function makeTonearm() {
  const origin = DECK.pivotX + 'px ' + DECK.pivotY + 'px';
  const svg = makeSvgElement('svg', { class: 'tonearm', viewBox: '0 0 ' + DECK.width + ' ' + DECK.height, 'aria-hidden': 'true' });
  svg.append(makeSvgElement('circle', { class: 'arm-base', cx: DECK.pivotX, cy: DECK.pivotY, r: 42 }));
  // 影: 少しずらした所で、本体と同じだけ回す
  const shadowLayer = makeSvgElement('g', { class: 'arm-shadow' });
  const shadowRotor = makeSvgElement('g', { class: 'arm-rotor' });
  shadowRotor.style.transformOrigin = origin;
  shadowRotor.append(makeArmShape());
  shadowLayer.append(shadowRotor);
  svg.append(shadowLayer);
  const bodyRotor = makeSvgElement('g', { class: 'arm-rotor arm-body' });
  bodyRotor.style.transformOrigin = origin;
  bodyRotor.append(makeArmShape());
  // 針先（ここが溝に乗る）
  bodyRotor.append(makeSvgElement('circle', { class: 'arm-tip', cx: DECK.pivotX, cy: DECK.pivotY + DECK.armLength, r: 4 }));
  svg.append(bodyRotor);
  svg.append(makeSvgElement('circle', { class: 'arm-pivot', cx: DECK.pivotX, cy: DECK.pivotY, r: 15 }));
  return svg;
}

// ジャケットの後ろに盤を置き、針の腕を足して、盤を出す。
// （r09 の buildDeck を、HTML に書いてあるジャケットに合わせて直した物。置き場所の計算は同じ）
function buildDeck(deck) {
  deckWatcher.observe(deck);

  // 盤（ジャケットより先に置くので、ジャケットの後ろになる）
  const record = makeElement('div', 'record');
  record.setAttribute('aria-hidden', 'true');
  record.style.left = percentOfWidth(DECK.recordCenterX - DECK.recordRadius);
  record.style.top = percentOfHeight(DECK.recordCenterY - DECK.recordRadius);
  record.style.width = percentOfWidth(DECK.recordRadius * 2);
  // 隠れている時は盤の幅の何 % ぶん左にいるか
  const tuck = (DECK.recordCenterX - DECK.tuckedCenterX) / (DECK.recordRadius * 2) * 100;
  record.style.setProperty('--record-tuck', '-' + tuck + '%');
  const spin = makeElement('div', 'record-spin');
  spin.append(makeElement('div', 'record-label'));
  record.append(spin, makeElement('div', 'record-sheen'));

  const jacket = deck.querySelector('.window');
  jacket.style.width = percentOfWidth(DECK.jacketWidth);

  deck.prepend(record);
  deck.append(makeTonearm());
  const armAngle = armAngleForRadius(DECK.grooveRadius);
  deck.style.setProperty('--arm-play-angle', armAngle.toFixed(2) + 'deg');

  // 盤はすぐに出す（回すのは動画を再生してから）。ただ、ページに置かれて隠れた形で一度描かれてから
  // （同じコマで出すと、動かずに出た形で現れる）
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      pullOutRecord(deck);
    });
  });
}

// ---- 盤を回す・止める（12-08 本人「動画再生するまではレコード回さないようにしよう」） ----
// 開いた時は盤が横へ出るだけ。動画を再生したら回り始めて針が下り、止めたら針が上がって盤もその場で止まる

const NEEDLE_LIFT_MS = 350;   // 針が上がってから腕が戻り始めるまで（影が離れる時間と同じ）
let needleTimer = null;

// 作品を開いた → 盤が横へ出る
function pullOutRecord(deck) {
  // （動きを減らす設定の時は、CSS がはじめから出た形にしている）
  deck.classList.add('is-record-out');
}

// 動画を再生した → 盤が回り始め、針の腕が盤の上へ振れて下りる
function startRecord(deck) {
  clearTimeout(needleTimer);
  deck.classList.remove('is-spin-paused');
  deck.classList.add('is-spinning', 'is-arm-over');
  needleTimer = setTimeout(function () {
    deck.classList.add('is-needle-down');
    FogSound.needleDown();   // 音: 針が下りた
  }, ARM_SWING_MS + 50);
}

// 動画を止めた・終わった → 針が上がり、盤はその場で止まり、腕が戻る
function stopRecord(deck) {
  clearTimeout(needleTimer);
  const needleWasDown = deck.classList.contains('is-needle-down');
  deck.classList.remove('is-needle-down');
  deck.classList.add('is-spin-paused');
  if (needleWasDown) {
    FogSound.needleUp();   // 音: 針が上がった
  }
  needleTimer = setTimeout(function () {
    deck.classList.remove('is-arm-over');
  }, NEEDLE_LIFT_MS);
}

// ---- 動画（ファイルがある作品だけ、ボタンが押せる。無い作品は「動画 準備中」のまま） ----

// 秒を「1:47」の形に
function formatTime(seconds) {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return minutes + ':' + String(rest).padStart(2, '0');
}

function setUpVideo(button) {
  const deck = document.querySelector('.deck');
  const jacket = deck.querySelector('.window');
  const title = document.getElementById('workTitle').textContent;
  const timeText = button.querySelector('small');
  const stateText = button.querySelector('b');

  // 動画はジャケットの上に重ねる（再生を押すまでは見えない）
  const video = makeElement('video', 'jacket-video');
  video.preload = 'metadata';   // 先に読むのは長さだけ
  video.playsInline = true;
  video.src = button.dataset.video;
  jacket.append(video);

  function showTime() {
    if (video.duration) {
      timeText.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
    }
  }

  function showState() {
    const playing = !video.paused && !video.ended;
    button.classList.toggle('is-playing', playing);
    if (playing) {
      stateText.textContent = '停止';
      button.setAttribute('aria-label', title + ' の動画を止める');
    } else {
      stateText.textContent = '再生';
      button.setAttribute('aria-label', title + ' の動画を再生');
    }
  }

  function playOrPause() {
    if (video.paused || video.ended) {
      deck.classList.add('is-video-on');
      const started = video.play();
      if (started) {
        started.catch(function () {
          // 再生を断られた時（ブラウザの設定など）は何もしない
        });
      }
    } else {
      video.pause();
    }
  }

  video.addEventListener('loadedmetadata', showTime);
  video.addEventListener('timeupdate', showTime);
  video.addEventListener('play', showState);
  video.addEventListener('pause', showState);
  video.addEventListener('ended', showState);
  // 盤は動画と一緒に回る・止まる
  video.addEventListener('play', function () {
    startRecord(deck);
  });
  video.addEventListener('pause', function () {
    stopRecord(deck);
  });
  video.addEventListener('ended', function () {
    stopRecord(deck);
  });
  video.addEventListener('click', playOrPause);
  button.addEventListener('click', playOrPause);
}

const playButton = document.querySelector('.play-button[data-video]');
if (playButton) {
  setUpVideo(playButton);
}

// ---- 作品資料（PDF）: 大きい画面では、このページに重ねて開く ----
const documentLink = document.querySelector('.doc-link[data-dialog]');
const pdfDialog = document.getElementById('pdfDialog');
if (documentLink && pdfDialog) {
  const pdfFrame = document.getElementById('pdfFrame');
  const smallScreen = window.matchMedia('(max-width: 860px), (pointer: coarse)');
  documentLink.addEventListener('click', function (event) {
    // スマホ・PDF を中で見られないブラウザでは、そのまま新しいタブで開く
    if (smallScreen.matches || navigator.pdfViewerEnabled === false || !pdfDialog.showModal) {
      return;
    }
    event.preventDefault();
    pdfFrame.src = documentLink.href;
    pdfDialog.showModal();
  });
  pdfDialog.addEventListener('close', function () {
    pdfFrame.removeAttribute('src');
  });
  // 外側（暗い所）か「閉じる」を押したら閉じる
  pdfDialog.addEventListener('click', function (event) {
    if (event.target === pdfDialog || event.target.closest('[data-close]')) {
      pdfDialog.close();
    }
  });
}

// ---- ほかの作品: ジャケットの後ろのレコード。絵を押しても作品へ ----
for (const item of document.querySelectorAll('.other-item')) {
  item.querySelector('.other-jacket').prepend(makeRowDisc());
  const url = item.querySelector('.other-link').href;
  item.addEventListener('click', function (event) {
    goWhenPictureClicked(event, url);
  });
}

// ---- 音と盤 ----
tellSoundSection('work');   // 音: 作品のページの響き
// 音: 扉の試しは IdReal の作品のページだけ（D の時に扉の切り替えが出る）
setDoorAvailable(document.body.dataset.slug === 'idreal');
buildDeck(document.querySelector('.deck'));
