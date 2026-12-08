// =========================================================
// アドレス欄に「今どのあたりを読んでいるか」を出す（?progress=-----O-----）
// =========================================================
// スクロールに合わせて URL の後ろを書き換える。線は 40 文字で、O が今いる所。
// 履歴は増やさない（replaceState）。Safari は書き換えの回数に上限があるので、0.25 秒に 1 回まで。
// 11-26 に入れて、11-30 の雨の窓への作り替えで落ちていたのを 12-08 に戻した（本人「今どのあたりかってのの表示は消したの？」）

const PROGRESS_LENGTH = 40;    // 線の文字数（O も入れて）
const PROGRESS_GAP_MS = 250;   // 書き換えの間はこれだけ空ける

let lastProgressText = '';
let lastProgressWriteAt = 0;
let progressWritePending = false;

// 今の場所を「-----O-----」の形にする
function makeProgressText() {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  let ratio = 0;
  if (scrollable > 0) {
    ratio = Math.min(1, Math.max(0, window.scrollY / scrollable));
  }
  const position = Math.round(ratio * (PROGRESS_LENGTH - 1));   // 0 〜 39 文字目
  const before = '-'.repeat(position);
  const after = '-'.repeat(PROGRESS_LENGTH - 1 - position);
  return before + 'O' + after;
}

function writeProgress() {
  progressWritePending = false;
  lastProgressWriteAt = Date.now();
  const text = makeProgressText();
  if (text === lastProgressText) {
    return;   // 場所が変わっていなければ書き換えない
  }
  lastProgressText = text;
  // 飛び先（#works など）は残す
  const url = location.pathname + '?progress=' + text + location.hash;
  try {
    history.replaceState(history.state, '', url);
  } catch (error) {
    // 書き換えられないブラウザでは何もしない
  }
}

// スクロールのたびに呼ばれる。前に書いてから 0.25 秒たつまでは待ってまとめて書く
function onScrollForProgress() {
  if (progressWritePending) {
    return;
  }
  progressWritePending = true;
  const waitMs = Math.max(0, PROGRESS_GAP_MS - (Date.now() - lastProgressWriteAt));
  setTimeout(writeProgress, waitMs);
}

if (window.history && history.replaceState) {
  window.addEventListener('scroll', onScrollForProgress, { passive: true });
  window.addEventListener('load', writeProgress);
}
