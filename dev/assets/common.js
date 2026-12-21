// =========================================================
// 2 枚のページで使う道具（r09 の common.js・上のページから写した物）と、色の切り替え
// =========================================================
function makeElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined && text !== null) {
    element.textContent = text;
  }
  return element;
}

// 絵を押した時に作品のページへ。ただし、字を選んでいる時は飛ばない
function goWhenPictureClicked(event, url) {
  if (event.target.closest('a, button')) {
    return;
  }
  if (String(window.getSelection()).length > 0) {
    return;
  }
  window.location.href = url;
}

// ジャケットの後ろのレコード（ラベルは作品の色）
function makeRowDisc() {
  const disc = makeElement('span', 'row-disc');
  disc.setAttribute('aria-hidden', 'true');
  disc.append(makeElement('span', 'row-disc-spin'));
  return disc;
}

// =========================================================
// 色の切り替え（夜 ⇄ 雨）。上の帯の、音のボタンの左に置く
// =========================================================
// 色は html の data-pal で決まる（night＝夜の紺、rain＝淡い雨の森）。
// 最初の色は <head> の小さな script が、絵が出る前に入れている（ここでは入れ直さない）。
// 選んだ色は localStorage に覚えて、ほかのページでも同じ色にする。

const PALETTE_KEY = 'pfPalette';   // <head> の script と同じ名前

function savePalette(name) {
  try {
    localStorage.setItem(PALETTE_KEY, name);
  } catch (error) {
    // 覚えられないブラウザでは、このページの中だけ切り替わる
  }
}

function readSavedPalette() {
  try {
    return localStorage.getItem(PALETTE_KEY);
  } catch (error) {
    return null;
  }
}

// 雨の窓の絵（森・雨粒）を今の色で描き直す。
// scene・dropSprite・makeDropSprite・drawForest・requestDraw は engine.js の物（拭いた跡はそのまま残る）
function changeSceneColors(name) {
  scene = SCENE_COLORS[name];
  dropSprite = makeDropSprite();
  drawForest();
  requestDraw();
}

// 太陽・バー・月を最初から横に並べる（12-10 本人「太陽と月を最初からおいて真ん中のバーで切り替えとかどうだろうか」）
// 全体で 1 つのスイッチ。押すとバーの丸が、太陽の側（明るい）⇄ 月の側（暗い）へ動く。丸の位置と濃さは CSS が data-pal で決める
const SUN_ICON =
  '<svg class="palette-icon icon-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<circle cx="12" cy="12" r="4" />' +
  '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />' +
  '</svg>';
const MOON_ICON =
  '<svg class="palette-icon icon-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z" />' +
  '</svg>';
const PALETTE_TRACK = '<span class="palette-track" aria-hidden="true"><span class="palette-knob"></span></span>';

const paletteToggle = makeElement('button', 'palette-toggle');
paletteToggle.type = 'button';
paletteToggle.setAttribute('role', 'switch');          // 読み上げでは「ダークモード スイッチ オン／オフ」
paletteToggle.setAttribute('aria-label', 'ダークモード');
paletteToggle.innerHTML = SUN_ICON + PALETTE_TRACK + MOON_ICON;

// ---- 拭く遊びの入・切（雲の印） ----
// 12-12 本人「デフォルトを曇りだけかかった状態に、オンにしたら曇りを消せるようになる」
// 12-21 本人「曇りと雨のほうをデフォにしよう」→ 最初から入。
// 入: 雨が降り、マウス・指で曇りを拭ける（マウスは丸になる）。
// 雲の印を押すと切: 雨が止み、拭いた所も 1 秒ほどで曇り直して、曇りだけになる（拭けない。マウスはいつもの矢印）。
// 選んだ方は localStorage に覚えて、ほかのページでも同じにする。最初の入・切は <head> の小さな script が入れている。
// engine.js（拭く・マウスの丸・指・前の雨）と glass.js（雨粒を描く）が wipeModeOn を見る。
// false で前の「曇りを戻す」印（いつも雨が降って拭ける。押すと拭いた所が曇り直すだけ）に戻る
const WIPE_TOGGLE = true;
const WIPE_KEY = 'pfWipe';   // <head> の script と同じ名前

// 今、雨を降らせて曇りを拭けるようにしているか
let wipeModeOn = document.documentElement.dataset.wipe === 'on';
if (!WIPE_TOGGLE) {
  wipeModeOn = true;
  document.documentElement.dataset.wipe = 'on';
}

function saveWipeMode(isOn) {
  let value = 'off';
  if (isOn) {
    value = 'on';
  }
  try {
    localStorage.setItem(WIPE_KEY, value);
  } catch (error) {
    // 覚えられないブラウザでは、このページの中だけ切り替わる
  }
}

function readSavedWipeMode() {
  try {
    return localStorage.getItem(WIPE_KEY);
  } catch (error) {
    return null;
  }
}

// 印は天気の「霧」＝雲の下に横線。入の時は印のまわりに色が付く（CSS が aria-pressed で決める）
const REFOG_ICON =
  '<svg class="refog-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M6.5 14a3 3 0 0 1-.3-6 5.5 5.5 0 0 1 10.6-1A3.5 3.5 0 0 1 17 14z" />' +
  '<path d="M4.5 17.5h15M7 21h10" />' +
  '</svg>';
const refogButton = makeElement('button', 'refog-button');
refogButton.type = 'button';
refogButton.innerHTML = REFOG_ICON;

// 印の読み上げとマウスを乗せた時の札を、今の入・切に合わせる
function updateWipeButton() {
  if (!WIPE_TOGGLE) {
    refogButton.setAttribute('aria-label', '曇りを戻す');
    refogButton.title = '曇りを戻す';
    return;
  }
  refogButton.setAttribute('aria-label', '曇りを拭く');
  refogButton.setAttribute('aria-pressed', String(wipeModeOn));   // 読み上げでは「曇りを拭く 切り替えボタン 押されている／いない」
  if (wipeModeOn) {
    refogButton.title = '雨を止めて、曇りを元に戻す';
  } else {
    refogButton.title = '雨を降らせて、曇りを拭けるようにする';
  }
}

function applyWipeMode(isOn) {
  wipeModeOn = isOn;
  if (isOn) {
    document.documentElement.dataset.wipe = 'on';
  } else {
    document.documentElement.dataset.wipe = 'off';
    // マウスの丸を消して、いつもの矢印に戻す（cursorRing は engine.js の物）
    document.documentElement.classList.remove('uses-cursor-ring');
    if (typeof cursorRing !== 'undefined') {
      cursorRing.classList.remove('is-on');
    }
    // 拭いた所を 1 秒ほどで曇り直して、最初の曇りだけに戻す（engine.js の refogUserWipes）
    if (typeof refogUserWipes === 'function') {
      refogUserWipes();
    }
  }
  updateWipeButton();
  if (typeof requestDraw === 'function') {
    requestDraw();
  }
}

// 色の切り替えと同じく、前の画面から新しい画面へじわっと移す（使えないブラウザ・動きを減らす設定の人はすぐ）
function changeWipeModeSlowly(isOn) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduceMotion) {
    applyWipeMode(isOn);
    return;
  }
  document.startViewTransition(function () {
    applyWipeMode(isOn);
  });
}

refogButton.addEventListener('click', function () {
  if (!WIPE_TOGGLE) {
    if (typeof refogUserWipes === 'function') {
      refogUserWipes();
    }
    return;
  }
  const next = !wipeModeOn;
  saveWipeMode(next);
  changeWipeModeSlowly(next);
});
updateWipeButton();

// 上の帯の右端に、雲の印（拭く遊びの入・切）・細い線・太陽と月のスイッチをまとめて置く
const barTools = makeElement('div', 'bar-tools');
const barToolsLine = makeElement('span', 'bar-tools-line');
barToolsLine.setAttribute('aria-hidden', 'true');
barTools.append(refogButton, barToolsLine, paletteToggle);
document.querySelector('.top-bar-inner').append(barTools);

function currentPalette() {
  if (document.documentElement.dataset.pal === 'rain') {
    return 'rain';
  }
  return 'night';
}

// スイッチの「オン」を今の色に合わせる（オン＝ダークモード）
function updatePaletteToggle() {
  paletteToggle.setAttribute('aria-checked', String(currentPalette() === 'night'));
}

function applyPalette(name) {
  document.documentElement.dataset.pal = name;
  updatePaletteToggle();
  changeSceneColors(name);
}

// 押した時は、前の色の画面から新しい色の画面へじわっと移す（時間は site.css の ::view-transition）。
// ブラウザの View Transition が、今の画面の写しを撮って、新しい色の画面の上で薄くしていく。
// 使えないブラウザと、動きを減らす設定の人は、すぐ替える
function changePaletteSlowly(name) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduceMotion) {
    applyPalette(name);
    return;
  }
  document.startViewTransition(function () {
    applyPalette(name);
  });
}

paletteToggle.addEventListener('click', function () {
  let next = 'night';
  if (currentPalette() === 'night') {
    next = 'rain';
  }
  savePalette(next);
  changePaletteSlowly(next);
});

// 戻るボタンで、前に開いていたページがそのまま出た時: ほかのページで色を替えていたら合わせる
window.addEventListener('pageshow', function (event) {
  if (!event.persisted) {
    return;
  }
  const saved = readSavedPalette();
  if ((saved === 'night' || saved === 'rain') && saved !== currentPalette()) {
    applyPalette(saved);
  }
  // 拭く遊びの入・切も、ほかのページで替えていたら合わせる
  const savedWipeMode = readSavedWipeMode();
  if (WIPE_TOGGLE && savedWipeMode !== null) {
    const savedIsOn = savedWipeMode === 'on';
    if (savedIsOn !== wipeModeOn) {
      applyWipeMode(savedIsOn);
    }
  }
});

updatePaletteToggle();
