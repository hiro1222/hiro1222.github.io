// =========================================================
// 窓の右端を雨粒が伝い落ちて、今どこまで読んだかを見せる
// =========================================================
// 雨粒の通った所には濡れた跡が残る（跡の長さ＝読んだ所）。
// 区切りの見出しの所に小さな丸、通り過ぎた丸は色付き。雨粒の横に今いる区切りの名前。
// 12-08 本人が案 A（雨粒）を選んだ。アドレス欄の ?progress= は progress.js でそのまま。

// 区切りとして丸を置く見出し（トップ: 作品・プロフィール・連絡先、作品のページ: 概要・こだわり・ほかの作品）
const RAIN_SECTION_TITLES = 'h2.section-title, h2.body-heading, h2.sub-title';
// 見出しが画面の上から 3 割の所まで来たら「その区切りに入った」とする
const RAIN_REACHED_LINE = 0.3;

const rainTrack = document.createElement('div');
rainTrack.className = 'rain-progress';
rainTrack.setAttribute('aria-hidden', 'true');   // 見た目だけの飾り。読み上げには出さない
const rainTrail = document.createElement('div');
rainTrail.className = 'rain-progress-trail';
const rainMarkLayer = document.createElement('div');
const rainDrop = document.createElement('div');
rainDrop.className = 'rain-progress-drop';
const rainLabel = document.createElement('div');
rainLabel.className = 'rain-progress-label';
rainTrack.append(rainTrail, rainMarkLayer, rainDrop, rainLabel);
document.body.append(rainTrack);

let rainMarks = [];          // { element, at（0〜1 のどこで通るか）, name }
let rainTrackHeight = 0;
let rainMaxScroll = 1;
let rainShownName = '';
let rainDrawPending = false;

function clampZeroToOne(value) {
  return Math.min(1, Math.max(0, value));
}

// 見出しの位置から丸を置き直す（絵の読み込みや幅の変化でページの高さが変わるたびに）
function placeRainMarks() {
  rainMaxScroll = document.documentElement.scrollHeight - window.innerHeight;
  rainTrack.hidden = rainMaxScroll <= 0;   // スクロールしないページでは出さない
  rainTrackHeight = rainTrack.clientHeight;
  rainMarkLayer.textContent = '';
  rainMarks = [];
  document.querySelectorAll(RAIN_SECTION_TITLES).forEach(function (title) {
    const reachedAt = title.getBoundingClientRect().top + window.scrollY - window.innerHeight * RAIN_REACHED_LINE;
    const mark = {
      element: document.createElement('div'),
      at: clampZeroToOne(reachedAt / rainMaxScroll),
      name: title.textContent.trim(),
    };
    mark.element.className = 'rain-progress-mark';
    mark.element.style.top = (mark.at * 100) + '%';
    rainMarkLayer.append(mark.element);
    rainMarks.push(mark);
  });
  rainMarks.sort(function (a, b) { return a.at - b.at; });
  drawRainProgress();
}

// 今のスクロールの位置に雨粒と跡を動かす
function drawRainProgress() {
  rainDrawPending = false;
  let at = clampZeroToOne(window.scrollY / rainMaxScroll);
  // 一番下まで来たら、高さの端数で 1 px 足りなくても最後まで読んだことにする
  if (window.scrollY >= rainMaxScroll - 1) {
    at = 1;
  }
  const y = at * rainTrackHeight;
  rainTrail.style.transform = 'scaleY(' + at + ')';
  rainDrop.style.transform = 'translateY(' + y + 'px)';
  rainLabel.style.transform = 'translateY(' + y + 'px)';

  let name = '';
  rainMarks.forEach(function (mark) {
    const passed = mark.at <= at;
    mark.element.classList.toggle('is-passed', passed);
    if (passed) {
      name = mark.name;   // 通り過ぎた中で一番下の見出しが、今いる区切り
    }
  });
  if (name !== rainShownName) {
    rainLabel.textContent = name;
    rainShownName = name;
  }
}

// スクロールのたびに呼ばれる。描くのは次の 1 コマで 1 回だけ
function onScrollForRain() {
  if (rainDrawPending) {
    return;
  }
  rainDrawPending = true;
  requestAnimationFrame(drawRainProgress);
}

window.addEventListener('scroll', onScrollForRain, { passive: true });
window.addEventListener('resize', placeRainMarks);
window.addEventListener('load', placeRainMarks);
// 絵や字の読み込みでページの高さが変わったら置き直す
if ('ResizeObserver' in window) {
  new ResizeObserver(placeRainMarks).observe(document.body);
}
placeRainMarks();
