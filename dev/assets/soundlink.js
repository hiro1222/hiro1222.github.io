// ---- 音（雨の降り方 3 つ・混ぜ方 A〜D を比べる）: 音の部品 FogSound とページをつなぐ所 ----
// 音そのものは sound.js が作る。ここは「音」のボタンと、雨の窓の様子を音へ渡すだけ。
// 「音」を押すまでは何も鳴らさない（AudioContext も押した時に sound.js が作る）。

const SOUND_STATE_KEY = 'fogSoundOn';    // 入・切を、上のページ ⇄ 作品のページで持ち越す（sessionStorage）
const SOUND_MIX_KEY = 'fogSoundMix';     // 選んだ混ぜ方も持ち越す
const SOUND_MIXES = ['A', 'B', 'C', 'D'];
const SOUND_RAIN_KEY = 'fogSoundRain';   // 選んだ雨の降り方も持ち越す
// 雨の降り方: [sound.js での名前, ボタンの字]
const SOUND_RAINS = [['shito', 'しとしと'], ['potsu', 'ぽつぽつ'], ['sara', 'さらさら']];
const OPENNESS_EVERY_MS = 100;           // 曇り具合を音へ渡す間隔（1 秒に 10 回）
const DROP_SOUND_GAP_MS = 1000 / 12;     // ガラスに当たる粒の音は 1 秒に 12 回まで
const SAMPLE_WIDTH = 32;                 // 曇り具合を数える小さな写しの幅（高さは画面の縦横の比で決める）
// 雨粒の半径の幅（engine.js の scatterBeads と同じ。0.9〜5.1px を音の大きさ 0〜1 にする）
const DROP_RADIUS_MIN = 0.9;
const DROP_RADIUS_RANGE = 4.2;

let soundIsOn = false;       // ボタンが「入」か
let soundStarted = false;    // 本当に鳴らし始めたか（ページを移った後は、どこかを押すまで待つ）
let soundLoopRunning = false;
let currentMix = 'A';
let currentRain = 'shito';
let doorAvailable = false;   // このページに扉の試しがあるか（IdReal の作品のページだけ）
let lastOpennessAt = 0;
let lastDropSoundAt = 0;
let listenerX = 0.5;         // 耳の位置（マウス・指）。画面の中の 0〜1
let listenerY = 0.5;
let fogSample = null;        // 最後に数えた曇りの写し（粒の場所の晴れ具合もここから読む）

const sampleCanvas = document.createElement('canvas');
const sampleContext = sampleCanvas.getContext('2d', { willReadFrequently: true });

// sessionStorage が使えないブラウザ（設定で切っている等）でも止まらないように
function readSaved(key) {
  try {
    return sessionStorage.getItem(key);
  } catch (error) {
    return null;
  }
}
function save(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch (error) {
    // 覚えられないだけ。音はそのまま使える
  }
}

// ---- 上の帯の「音」のボタンと、比べる時だけの切り替え ----

// スピーカーの絵。入の時は音の波、切の時は × を出す（どちらを出すかは CSS）
const SPEAKER_ICON =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
  '<path class="speaker-body" d="M4 9h3.5L12 5v14l-4.5-4H4z" />' +
  '<path class="speaker-waves" d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.6a7.6 7.6 0 0 1 0 10.8" />' +
  '<path class="speaker-off" d="M16 9.5l5 5M21 9.5l-5 5" />' +
  '</svg>';

const soundControls = makeElement('div', 'sound-controls');
const soundToggle = makeElement('button', 'sound-toggle');
soundToggle.type = 'button';
soundToggle.setAttribute('aria-label', '音');
soundToggle.innerHTML = SPEAKER_ICON;

const soundPanel = makeElement('div', 'sound-panel');
// 雨の降り方（比べる時だけ）
const rainGroup = makeElement('div', 'mix-choice rain-choice');
rainGroup.setAttribute('role', 'group');
rainGroup.setAttribute('aria-label', '雨の降り方');
const rainButtons = [];
for (const [name, label] of SOUND_RAINS) {
  const button = makeElement('button', 'mix-button', label);
  button.type = 'button';
  button.dataset.rain = name;
  button.addEventListener('click', function () {
    chooseRain(name);
  });
  rainGroup.append(button);
  rainButtons.push(button);
}
const mixGroup = makeElement('div', 'mix-choice');
mixGroup.setAttribute('role', 'group');
mixGroup.setAttribute('aria-label', '比較用');
const mixButtons = [];
for (const name of SOUND_MIXES) {
  const button = makeElement('button', 'mix-button', name);
  button.type = 'button';
  button.dataset.mix = name;
  button.addEventListener('click', function () {
    chooseMix(name);
  });
  mixGroup.append(button);
  mixButtons.push(button);
}
// 扉の開き（0〜90 度）。D の時、IdReal の作品のページだけ出す
const doorControl = makeElement('label', 'door-control');
const doorSlider = makeElement('input');
doorSlider.type = 'range';
doorSlider.min = '0';
doorSlider.max = '90';
doorSlider.step = '1';
doorSlider.value = '0';
doorControl.append(document.createTextNode('扉'), doorSlider);
soundPanel.append(rainGroup, mixGroup, doorControl);
soundControls.append(soundToggle, soundPanel);
document.querySelector('.top-bar-inner').append(soundControls);

function showDoorControl() {
  return currentMix === 'D' && doorAvailable;
}

function updateSoundControls() {
  soundToggle.setAttribute('aria-pressed', String(soundIsOn));
  soundPanel.hidden = !soundIsOn;
  for (const button of mixButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.mix === currentMix));
  }
  for (const button of rainButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.rain === currentRain));
  }
  doorControl.hidden = !showDoorControl();
}

// ---- 入・切 ----

// 実際に鳴らし始める。ブラウザの決まりで、押した時（クリック・キー）の中で呼ぶ
function startSound() {
  FogSound.start();
  soundStarted = true;
  stopWaitingForGesture();
  measureOpenness();
  startSoundLoop();
}

function turnSoundOn() {
  soundIsOn = true;
  save(SOUND_STATE_KEY, 'on');
  startSound();
  updateSoundControls();
}

function turnSoundOff() {
  soundIsOn = false;
  save(SOUND_STATE_KEY, 'off');
  stopWaitingForGesture();
  if (soundStarted) {
    FogSound.stop();
    soundStarted = false;
  }
  updateSoundControls();
}

soundToggle.addEventListener('click', function () {
  if (soundIsOn) {
    turnSoundOff();
  } else {
    turnSoundOn();
  }
});

// 「入」のままページを移った時: ボタンは入で見せて、ページのどこかを押した時に鳴らし始める
const GESTURE_EVENTS = ['pointerdown', 'pointerup', 'keydown'];
function waitForGesture() {
  for (const type of GESTURE_EVENTS) {
    document.addEventListener(type, onFirstGesture, true);
  }
}
function stopWaitingForGesture() {
  for (const type of GESTURE_EVENTS) {
    document.removeEventListener(type, onFirstGesture, true);
  }
}
function onFirstGesture(event) {
  // 「音」のボタンを押した時はボタンの方で決める（切にしたいのかもしれない）
  if (soundToggle.contains(event.target)) {
    return;
  }
  // 指は触れた瞬間ではなく、離した時に「押した」になる。押した扱いになってから始める
  if (navigator.userActivation && !navigator.userActivation.isActive) {
    return;
  }
  startSound();
}

// ---- 雨の降り方・混ぜ方と扉 ----

// 鳴っている時は sound.js が雨を組み直す（押した時の中で呼ぶ）
function chooseRain(name) {
  currentRain = name;
  save(SOUND_RAIN_KEY, name);
  FogSound.setRain(name);
  updateSoundControls();
}


function chooseMix(name) {
  currentMix = name;
  save(SOUND_MIX_KEY, name);
  FogSound.setMix(name);
  refreshDoor();
}

// 扉の切り替えが出ている時は、今の開きを音へ渡す（渡すと扉の音が出る）
function refreshDoor() {
  if (showDoorControl()) {
    FogSound.setDoor(Number(doorSlider.value));
  }
  updateSoundControls();
}

doorSlider.addEventListener('input', function () {
  FogSound.setDoor(Number(doorSlider.value));
});

// 作品のページが、扉の試しのある作品か（IdReal）を知らせる
function setDoorAvailable(available) {
  const wasAvailable = doorAvailable;
  doorAvailable = available;
  if (wasAvailable && !available) {
    // 扉の音だけを消す関数は無い。sound.js は「作品のページ（'work'）の外へ出ると扉の音を消す」ので、一度外を通って戻る
    FogSound.setSpace('outside');
    FogSound.setSpace('work');
  }
  refreshDoor();
}

// ---- 雨の窓の様子を音へ ----

// 節ごとの響き。開幕（hero）は外
function tellSoundSection(sectionId) {
  if (sectionId === 'hero') {
    FogSound.setSpace('outside');
    return;
  }
  FogSound.setSpace(sectionId);
}

// 見えている窓のうち、どれだけ晴れているか（0＝全部曇り、1＝全部晴れ）を数えて音へ渡す。
// 景色の曇りの地図の見えている所を小さく写して、濃さの平均を取る
function measureOpenness() {
  if (viewWidth === 0 || viewHeight === 0) {
    return;
  }
  const width = SAMPLE_WIDTH;
  const height = Math.max(1, Math.round(SAMPLE_WIDTH * viewHeight / viewWidth));
  if (sampleCanvas.width !== width || sampleCanvas.height !== height) {
    sampleCanvas.width = width;
    sampleCanvas.height = height;
  }
  // 窓の座標の上端（窓が画面に止まる時は 0。glassScroll は雨の窓の部品にある）
  const scrollTop = glassScroll();
  sampleContext.clearRect(0, 0, width, height);
  sampleContext.drawImage(
    sceneryMap,
    0, scrollTop * sceneryMapScale, sceneryMap.width, viewHeight * sceneryMapScale,
    0, 0, width, height
  );
  fogSample = sampleContext.getImageData(0, 0, width, height);
  let fogTotal = 0;
  for (let i = 3; i < fogSample.data.length; i += 4) {
    fogTotal += fogSample.data[i];
  }
  const fogAverage = fogTotal / (width * height) / 255;
  FogSound.setOpenness(1 - fogAverage);
}

// 画面の中の 0〜1 の場所の晴れ具合（最後に数えた写しから読む）
function clearnessAt(x, y) {
  const column = Math.min(fogSample.width - 1, Math.floor(x * fogSample.width));
  const row = Math.min(fogSample.height - 1, Math.floor(y * fogSample.height));
  const alpha = fogSample.data[(row * fogSample.width + column) * 4 + 3];
  return 1 - alpha / 255;
}

// 雨粒がガラスに当たった時（新しい粒ができた時・今ある粒に当たって育った時）に engine.js から呼ばれる。
// 新しい粒だけだと、粒が画面にそろった後はほとんど鳴らないので、育った時も入れる
function soundDropHit(drop) {
  if (!soundIsOn || !soundStarted || !fogSample) {
    return;
  }
  const now = performance.now();
  if (now - lastDropSoundAt < DROP_SOUND_GAP_MS) {
    return;
  }
  const x = drop.x / viewWidth;
  const y = (drop.y - glassScroll()) / viewHeight;
  const onScreen = x >= 0 && x <= 1 && y >= 0 && y <= 1;
  if (!onScreen) {
    return;
  }
  lastDropSoundAt = now;
  const size = Math.min(1, Math.max(0, (drop.radius - DROP_RADIUS_MIN) / DROP_RADIUS_RANGE));
  FogSound.dropHit(x, y, size, clearnessAt(x, y));
}

// 耳の位置はマウス・指の場所
function followPointer(event) {
  listenerX = event.clientX / window.innerWidth;
  listenerY = event.clientY / window.innerHeight;
}
document.addEventListener('pointermove', followPointer, { passive: true });
document.addEventListener('pointerdown', followPointer, { passive: true });

// 鳴っている間だけ回す: 毎コマ耳の位置を渡し、曇り具合は OPENNESS_EVERY_MS ごとに数える
function startSoundLoop() {
  if (soundLoopRunning) {
    return;
  }
  soundLoopRunning = true;
  requestAnimationFrame(soundFrame);
}
function soundFrame(now) {
  if (!soundIsOn || !soundStarted) {
    soundLoopRunning = false;
    return;
  }
  requestAnimationFrame(soundFrame);
  FogSound.setListener(listenerX, listenerY);
  if (now - lastOpennessAt >= OPENNESS_EVERY_MS) {
    lastOpennessAt = now;
    measureOpenness();
  }
}

// ページを離れる時は針を上げる
window.addEventListener('pagehide', function () {
  FogSound.needleUp();
});

// ---- ページを開いた時: 前のページで選んだ物を戻す ----
const savedMix = readSaved(SOUND_MIX_KEY);
if (SOUND_MIXES.includes(savedMix)) {
  currentMix = savedMix;
}
FogSound.setMix(currentMix);
const savedRain = readSaved(SOUND_RAIN_KEY);
for (const [name] of SOUND_RAINS) {
  if (name === savedRain) {
    currentRain = savedRain;
  }
}
FogSound.setRain(currentRain);
if (readSaved(SOUND_STATE_KEY) === 'on') {
  soundIsOn = true;
  waitForGesture();
}
updateSoundControls();
