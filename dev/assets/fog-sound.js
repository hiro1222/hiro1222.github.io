/*
 * 曇りの窓の音（比較用に混ぜ方を 4 通り・雨の降り方を 3 通り）
 *
 * ページの雨の窓とは window.FogSound の関数だけでつなぐ。音の部品は画面を知らない。
 * 音のファイルは使わない。雨・しずく・ガラスの粒・部屋の響き・針・扉の音は全部ここで合成する。
 *
 *   FogSound.start()              音の入（押した時に呼ぶ）。初回はここで AudioContext を作る
 *   FogSound.stop()               音の切
 *   FogSound.setMix(name)         'A' 'B' 'C' 'D'
 *   FogSound.setRain(name)        'shito'（しとしと）'potsu'（ぽつぽつ）'sara'（さらさら）'roar'（前の雨）。押した時に呼ぶ
 *   FogSound.setOpenness(v)       0〜1。見えている窓のうち晴れている割合（曇り＝0、全部晴れ＝1）
 *   FogSound.dropHit(x, y, size)  ガラスに粒が当たった。x・y は画面の中の 0〜1、size は 0〜1
 *                                 4 つ目にその場所の晴れ具合（0〜1）を渡すと、そこの曇りでこもらせる。無ければ窓全体の値
 *   FogSound.setListener(x, y)    耳の位置（マウス・指）。画面の中の 0〜1
 *   FogSound.setSpace(name)       'outside' 'works' 'profile' 'contact' 'work'
 *   FogSound.needleDown()         針が下りた
 *   FogSound.needleUp()           針が上がった
 *   FogSound.setDoor(angleDeg)    扉の試し（0〜90 度）。呼ぶと扉の音が出る。'work' 以外の節へ移ると消える
 *
 * start の前・stop の後に呼んでも大丈夫（値は覚えておき、音は出さない）。
 * D で扉の試しが出ている間は、閉じた扉の音が雨に埋もれないよう、窓の外（雨・しずく）を DOOR_DUCK_DB だけ下げる。
 *
 * 試験用（本番では呼ばない）:
 *   FogSound._renderWith(offlineContext, { seed: 7, solo: 'door', rain: 'shito' })
 *     渡した OfflineAudioContext に同じ部品を組んで鳴らし始める。タイマーは使わず、しずくは最後まで先に予約する。
 *     seed で乱数を固定、solo で 1 つの層だけ鳴らす（'rain' 'drips' 'ticks' 'needle' 'door'）。
 *     途中の時刻で関数を呼ぶ時は offlineContext.suspend(秒).then(...) の中で呼んで resume する（check/scenes.js が見本）。
 *   FogSound._info()  今の値と数（鳴らした粒・間引いた粒など）
 */
(function () {
  'use strict';

  // ===== 耳で直す値はここにまとめる =====

  // 曇り＝こもり
  const FOG_CUTOFF_CLOSED_HZ = 700;    // 全部曇り（IdReal のこもり 18dB の時と同じ）
  const FOG_CUTOFF_OPEN_HZ = 12000;    // 全部晴れ
  const FOG_QUIETER_DB = -3;           // 曇っている時は少し小さく

  // 値を追いかける速さ（秒）。この 3 倍でほぼ着く
  const FOLLOW_SECONDS = 0.05;
  const SPACE_FOLLOW_SECONDS = 0.15;   // 響きの入れ替わりはゆっくりめ
  const GATE_FOLLOW_SECONDS = 0.15;    // 扉の音が出る・消える

  // 全体の大きさ（山がだいたい -12dBFS になるように測って決めた）
  const OUTPUT_DB = -3;
  // 4 つの混ぜ方の大きさをそろえる（check/verify.py で測って決めた）
  const MIX_TRIM_DB = { A: 0, B: -0.3, C: 0.2, D: -0.15 };   // 12-08 しとしとで測り直した
  // 響きの量の補正。響きは低い音ほど長く残るので、低い所の多い雨では足した分が大きく出る（測って合わせた）
  const REVERB_TRIM_DB = -6.2;

  // 層ごとの大きさ
  const LEVEL = {
    rainWash: 0.045,    // ざあっという雨の本体
    rainBody: 0.60,     // 遠くの土砂降りのかたまり（曇っても残る低い所）
    rainPatter: 0.06,   // 葉に当たる細かい粒
    rainGust: 0.20,     // 時々寄せてくる強い雨
    drip: 0.20,         // 遠くの葉からのしずく
    tick: 0.50,         // ガラスに当たる粒（耳のすぐそばの時）
    needlePop: 0.25,    // 針の「プツッ」
    crackle: 0.12,      // 回っている間のノイズ
    door: 0.33          // 扉の向こうの音（扉が全部開いた時）
  };

  // 雨の降り方。roar は前の雨（低い所の多いざあっ・時々寄せる強い雨）
  // しとしと系は「細かい粒」「近くのぽつっ」「軒からの雨垂れ」を重ね、低い所と寄せてくる波を入れない
  const RAIN = 'shito';
  const GENTLE_RAINS = {
    // しとしと: 細かい雨粒＋近くのぽつっ＋軒の雨垂れ 2 か所
    shito: {
      hush: 0.030,             // サーという薄い雨の地（2〜7kHz）
      soft: 0.190,             // 窓ごしのやわらかい雨（250〜1200Hz）。曇っても残る所
      patterPerSecond: 160,    // 葉や苔に当たる細かい粒の数（1 秒あたり）
      patterLowHz: 1500,       // 細かい粒の高さの幅
      patterHighHz: 6000,
      patter: 0.060,
      nearPerSecond: 4,        // 近くの葉や石の「ぽつっ」（1 秒あたり）
      near: 0.12,
      // 軒から落ちる雨垂れ: 間隔（秒）・間隔のゆらぎ（秒）・高さ（Hz）・左右・大きさ
      eaves: [
        { gap: 1.6, jitter: 0.25, frequency: 650, pan: -0.45, level: 0.18 },
        { gap: 2.7, jitter: 0.5, frequency: 1000, pan: 0.55, level: 0.11 }
      ]
    },
    // ぽつぽつ: 粒を少なく、雨垂れ 1 か所をゆっくり。いちばん静か
    potsu: {
      hush: 0.016,
      soft: 0.140,
      patterPerSecond: 50,
      patterLowHz: 1500,
      patterHighHz: 5000,
      patter: 0.050,
      nearPerSecond: 2,
      near: 0.13,
      eaves: [
        { gap: 2.3, jitter: 0.35, frequency: 560, pan: -0.3, level: 0.20 }
      ]
    },
    // さらさら: 細かい粒を多く軽く。雨垂れなし
    sara: {
      hush: 0.040,
      soft: 0.190,
      patterPerSecond: 420,
      patterLowHz: 2500,
      patterHighHz: 7000,
      patter: 0.060,
      nearPerSecond: 1,
      near: 0.08,
      eaves: []
    }
  };
  // 降り方ごとの大きさ合わせ（晴れた時の大きさをそろえる。測って決める）
  const RAIN_TRIM_DB = { roar: 0, shito: 1.1, potsu: 3.5, sara: 1.0 };   // しとしと系は晴れで -28 LUFS（前の雨より 3.6dB 小さく）

  // 混ぜ方ごとに入れる部品
  const MIX_PARTS = {
    A: { ticks: false, reverb: false, needle: false, door: false },
    B: { ticks: true, reverb: false, needle: false, door: false },
    C: { ticks: false, reverb: true, needle: true, door: false },
    D: { ticks: true, reverb: true, needle: true, door: true }
  };

  // 節ごとの響き（seconds＝響きの長さ RT60、send＝響きの量）。outside は外なので響き無し
  const SPACE_ROOMS = {
    outside: null,
    works: { seconds: 0.8, send: 0.40 },
    profile: { seconds: 0.65, send: 0.36 },
    contact: { seconds: 0.5, send: 0.32 },
    work: { seconds: 0.95, send: 0.42 }
  };

  // 扉の開き（度）→ 音量（dB）。点の間はまっすぐつなぐ（資料 p15 の曲線）
  const DOOR_VOLUME_POINTS = [[0, -20], [8, -10], [60, 0], [90, 0]];
  // 扉の開き（度）→ こもり（低域通過の Hz）。音量とは別に動く。影を抜ける 60 度で一気に晴れる（資料 p14）
  const DOOR_CUTOFF_POINTS = [[0, 700], [8, 1400], [55, 2500], [60, 16000], [90, 16000]];
  // 扉の試しの間は窓の外（雨・しずく）を下げる。閉じた扉の -20dB が雨に埋もれないように（0 で下げない）
  const DOOR_DUCK_DB = -10;

  // ガラスの粒の音
  const TICKS_PER_SECOND = 12;   // 1 秒あたりの上限
  const TICK_BURST = 4;          // ためておいて続けて鳴らせる数

  // しずくの間隔（秒）
  const DRIP_GAP_MIN = 0.25;
  const DRIP_GAP_RANGE = 1.4;

  // 扉の向こうのオルゴール: [鳴る時刻（秒）, 高さ（Hz）]。2.4 秒で 1 回り
  const DOOR_LOOP_SECONDS = 2.4;
  const DOOR_NOTES = [
    [0.0, 659.3], [0.3, 523.3], [0.6, 784.0], [0.9, 523.3],
    [1.2, 880.0], [1.5, 784.0], [1.8, 659.3], [2.1, 587.3]
  ];

  // 低域通過を 2 段重ねて 4 次のバターワースにする（切れる所で -3dB、そこから先は 1 オクターブで -24dB）
  // Web Audio の低域通過・高域通過の Q は dB で渡す決まり（Q 0.541 → -5.33dB、Q 1.307 → +2.32dB）
  const BUTTERWORTH_FIRST_Q_DB = -5.33;
  const BUTTERWORTH_SECOND_Q_DB = 2.32;
  const PLAIN_Q_DB = -3.01;   // 1 段だけの時（Q 0.707）

  // ===== 状態 =====

  // ページから受け取った値（音の入の前でも覚えておく）
  const wanted = {
    mix: 'A',
    rain: RAIN,
    openness: 0,
    listenerX: 0.5,
    listenerY: 0.5,
    space: 'outside',
    needleIsDown: false,
    doorAngle: 0,
    doorShown: false
  };

  let audio = null;          // AudioContext（start で作る）か、試験の OfflineAudioContext
  let parts = null;          // 組んだ部品
  let isOn = false;          // 音の入・切
  let isOffline = false;     // 試験の書き出し中
  let random = Math.random;  // 乱数（試験の時だけ固定の並びに替える）
  let dripTimer = null;
  let suspendTimer = null;
  let nextDripTime = 0;
  let nextNearTime = 0;      // 近くのぽつっ（しとしと系）
  let nextEaveTimes = [];    // 軒の雨垂れ（1 か所に 1 つ）
  let tickTokens = TICK_BURST;
  let lastTickTime = 0;
  let appliedOpenness = -1;
  let appliedDoorAngle = -1;
  const counts = { ticksPlayed: 0, ticksSkipped: 0, dripsPlayed: 0 };

  // ===== 小さな道具 =====

  function dbToGain(db) {
    return Math.pow(10, db / 20);
  }

  function isNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function randomSign() {
    if (random() < 0.5) {
      return -1;
    }
    return 1;
  }

  // 試験で毎回同じ音にするための乱数（線形合同法）
  function makeSeededRandom(seed) {
    let state = Math.abs(Math.floor(seed)) % 4294967296;
    return function () {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
  }

  // 値をなめらかに追いかける
  function follow(param, value, seconds) {
    param.setTargetAtTime(value, audio.currentTime, seconds || FOLLOW_SECONDS);
  }

  // 表の点の間をまっすぐつなぐ
  function readPoints(points, x) {
    if (x <= points[0][0]) {
      return points[0][1];
    }
    for (let i = 1; i < points.length; i++) {
      const left = points[i - 1];
      const right = points[i];
      if (x <= right[0]) {
        const t = (x - left[0]) / (right[0] - left[0]);
        return left[1] + (right[1] - left[1]) * t;
      }
    }
    return points[points.length - 1][1];
  }

  // Hz の表は比でつなぐ（耳には高さが比で聞こえるため）
  function readHzPoints(points, x) {
    const logPoints = points.map(function (point) {
      return [point[0], Math.log(point[1])];
    });
    return Math.exp(readPoints(logPoints, x));
  }

  // 晴れの割合 → こもりの Hz（比でつなぐので、半分晴れで約 2.9kHz）
  function fogCutoffFor(openness) {
    return FOG_CUTOFF_CLOSED_HZ * Math.pow(FOG_CUTOFF_OPEN_HZ / FOG_CUTOFF_CLOSED_HZ, openness);
  }

  // 耳（マウス・指）に近い粒ほど大きい。遠くても 0 にはしない
  function nearnessGain(x, y) {
    const distance = Math.hypot(x - wanted.listenerX, y - wanted.listenerY);
    const ratio = distance / 0.18;
    const nearness = 1 / (1 + ratio * ratio);
    return 0.1 + 0.9 * nearness;
  }

  // ===== 部品を作る道具 =====

  function makeGain(context, gain) {
    const node = context.createGain();
    node.gain.value = gain;
    return node;
  }

  function makeLowpass(context, frequency, qDb) {
    const node = context.createBiquadFilter();
    node.type = 'lowpass';
    node.frequency.value = frequency;
    node.Q.value = qDb;
    return node;
  }

  function makeHighpass(context, frequency) {
    const node = context.createBiquadFilter();
    node.type = 'highpass';
    node.frequency.value = frequency;
    node.Q.value = PLAIN_Q_DB;
    return node;
  }

  // 帯域通過の Q はふつうの Q（大きいほど細い帯）
  function makeBandpass(context, frequency, q) {
    const node = context.createBiquadFilter();
    node.type = 'bandpass';
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  }

  function makeHighShelf(context, frequency, gainDb) {
    const node = context.createBiquadFilter();
    node.type = 'highshelf';
    node.frequency.value = frequency;
    node.gain.value = gainDb;
    return node;
  }

  // 左右に振る（-1 左 〜 1 右）
  function makePanner(context, pan) {
    const node = context.createStereoPanner();
    node.pan.value = clamp(pan, -1, 1);
    return node;
  }

  // 並べた順につなぐ
  function connectInOrder(nodes) {
    for (let i = 0; i + 1 < nodes.length; i++) {
      nodes[i].connect(nodes[i + 1]);
    }
  }

  // ゆっくり揺らす（1 秒に rate 回、depth だけ上下）
  function addWobble(context, param, rate, depth) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = rate;
    const amount = makeGain(context, depth);
    oscillator.connect(amount);
    amount.connect(param);
    oscillator.start();
  }

  // ずっと繰り返す音を鳴らし始める
  function makeLoopSource(context, buffer) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start();
    return source;
  }

  // ===== 音の素を作る（音のファイルの代わり） =====

  // sin の表: 毎サンプル Math.sin を呼ぶと start が重くなるので、先に 1 周分を作って引く
  const SINE_TABLE_SIZE = 4096;
  const SINE_TABLE = new Float32Array(SINE_TABLE_SIZE);
  for (let i = 0; i < SINE_TABLE_SIZE; i++) {
    SINE_TABLE[i] = Math.sin(2 * Math.PI * i / SINE_TABLE_SIZE);
  }

  // cycles は「何周したか」（1 で 1 周）。その所の sin を表から引く
  function tableSine(cycles) {
    const position = cycles - Math.floor(cycles);
    return SINE_TABLE[Math.floor(position * SINE_TABLE_SIZE)];
  }

  // はみ出した分は頭に足す（ループのつなぎ目で音が切れない）
  function addWrapped(data, index, value) {
    data[index % data.length] += value;
  }

  // 音の入れ物を作る。fill(data, rate) で 1 チャンネルずつ中身を書く（ループにも 1 回だけの音にも使う）
  function makeSoundBuffer(context, seconds, channelCount, fill) {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(channelCount, Math.round(seconds * rate), rate);
    for (let channel = 0; channel < channelCount; channel++) {
      fill(buffer.getChannelData(channel), rate);
    }
    return buffer;
  }

  // 1 回だけ鳴らす音の入れ物を作る（山を 1 にそろえる）
  function makeOneShotBuffer(context, seconds, fill) {
    const buffer = makeSoundBuffer(context, seconds, 1, fill);
    scaleToPeak(buffer.getChannelData(0), 1);
    return buffer;
  }

  // 一番大きい所が peak になるように全体を伸び縮みさせる
  function scaleToPeak(data, peak) {
    let largest = 0;
    for (let i = 0; i < data.length; i++) {
      largest = Math.max(largest, Math.abs(data[i]));
    }
    if (largest === 0) {
      return;
    }
    const scale = peak / largest;
    for (let i = 0; i < data.length; i++) {
      data[i] *= scale;
    }
  }

  // 平均の大きさ（RMS）が rms になるように全体を伸び縮みさせる
  function scaleToRms(data, rms) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i] * data[i];
    }
    const now = Math.sqrt(sum / data.length);
    if (now === 0) {
      return;
    }
    const scale = rms / now;
    for (let i = 0; i < data.length; i++) {
      data[i] *= scale;
    }
  }

  // 白い雑音（左右は別の雑音にして広がりを出す）
  function makeNoiseBuffer(context, seconds) {
    return makeSoundBuffer(context, seconds, 2, function (data) {
      for (let i = 0; i < data.length; i++) {
        data[i] = random() * 2 - 1;
      }
    });
  }

  // 葉や地面に当たる細かい雨粒（短い「チッ」をたくさん散らす）
  function fillPatter(data, rate) {
    const grainCount = Math.round((data.length / rate) * 500);
    for (let g = 0; g < grainCount; g++) {
      const start = Math.floor(random() * data.length);
      const size = Math.pow(random(), 3);   // 小さい粒が多く、大きい粒は少し
      const frequency = 2000 + random() * 5000;
      const decaySeconds = 0.0008 + random() * 0.003;
      const startCycle = random();   // 始まりの位置（周）
      const length = Math.round(decaySeconds * 5 * rate);
      const cyclesPerSample = frequency / rate;
      const shrink = Math.exp(-1 / (decaySeconds * rate));   // 1 サンプルごとに小さくする割合
      let envelope = 0.08 + 0.92 * size;
      for (let n = 0; n < length; n++) {
        addWrapped(data, start + n, envelope * tableSine(startCycle + cyclesPerSample * n));
        envelope *= shrink;
      }
    }
    scaleToRms(data, 0.25);
  }

  // 短い「チッ」1 つ: 決まった高さの sin がすぐ消える
  function addClickGrain(data, rate, start, frequency, amplitude, decaySeconds) {
    const length = Math.round(decaySeconds * 5 * rate);
    const cyclesPerSample = frequency / rate;
    const shrink = Math.exp(-1 / (decaySeconds * rate));
    const startCycle = random();
    let envelope = amplitude;
    for (let n = 0; n < length; n++) {
      addWrapped(data, start + n, envelope * tableSine(startCycle + cyclesPerSample * n));
      envelope *= shrink;
    }
  }

  // 小さな水の泡「プチッ」1 つ: 高さが少し上がりながら消える（水たまりに落ちた粒の音）
  function addBubbleGrain(data, rate, start, frequency, amplitude, decaySeconds) {
    const length = Math.round(decaySeconds * 5 * rate);
    const shrink = Math.exp(-1 / (decaySeconds * rate));
    const riseSeconds = decaySeconds * 3;   // この間に高さが 1.5 倍まで上がる
    let envelope = amplitude;
    let cycles = 0;
    for (let n = 0; n < length; n++) {
      const t = n / rate;
      const rise = 1 + 0.5 * Math.min(1, t / riseSeconds);
      cycles += (frequency * rise) / rate;
      addWrapped(data, start + n, envelope * tableSine(cycles));
      envelope *= shrink;
    }
  }

  // しとしと系の細かい雨粒: 「チッ」と「プチッ」を散らす。ほとんどが小さい粒で、時々少し大きい粒
  function makeGentlePatterFill(style) {
    return function (data, rate) {
      const grainCount = Math.round((data.length / rate) * style.patterPerSecond);
      const heightRange = style.patterHighHz - style.patterLowHz;
      for (let g = 0; g < grainCount; g++) {
        const start = Math.floor(random() * data.length);
        const size = Math.pow(random(), 4);
        const amplitude = 0.05 + 0.95 * size;
        const frequency = style.patterLowHz + random() * heightRange;
        if (random() < 0.3) {
          addBubbleGrain(data, rate, start, frequency, amplitude * 0.6, 0.003 + random() * 0.004);
        } else {
          addClickGrain(data, rate, start, frequency, amplitude, 0.001 + random() * 0.003);
        }
      }
      scaleToRms(data, 0.25);
    };
  }

  // 近くの葉や石に落ちた「ぽつっ」: 一瞬のこすれ＋葉の短い鳴り＋やわらかい「とっ」。3 つに 1 つは小さな泡も付く
  // 「とっ」は低めなので、曇って高い所が消えても窓ごしに残る
  function makeNearDropBuffers(context) {
    const buffers = [];
    for (let variant = 0; variant < 8; variant++) {
      const ring = 1200 + random() * 1800;
      const ringDecay = 0.005 + random() * 0.008;
      const thud = 350 + random() * 250;
      const withBubble = variant % 3 === 0;
      buffers.push(makeOneShotBuffer(context, 0.12, function (data, rate) {
        for (let n = 0; n < data.length; n++) {
          const t = n / rate;
          const scrape = 0.5 * (random() * 2 - 1) * Math.exp(-t / 0.0012);
          const leaf = Math.sin(2 * Math.PI * ring * t) * Math.exp(-t / ringDecay);
          const tap = 0.45 * Math.sin(2 * Math.PI * thud * t) * Math.exp(-t / 0.008);
          data[n] = scrape + leaf + tap;
        }
        if (withBubble) {
          addBubbleGrain(data, rate, Math.round(0.004 * rate), ring * 1.3, 0.5, 0.012);
        }
      }));
    }
    return buffers;
  }

  // 軒から落ちた雨垂れ「ぽちゃん」: 水面を打つ一瞬＋泡の鳴り（高さが上がりながら消える）＋小さな 2 つ目の泡
  function makeEaveDripBuffers(context, frequency) {
    const buffers = [];
    for (let variant = 0; variant < 4; variant++) {
      const height = frequency * (0.96 + random() * 0.08);
      buffers.push(makeOneShotBuffer(context, 0.4, function (data, rate) {
        for (let n = 0; n < Math.round(0.003 * rate); n++) {
          const t = n / rate;
          data[n] += 0.35 * (random() * 2 - 1) * Math.exp(-t / 0.0008);
        }
        addBubbleGrain(data, rate, Math.round(0.002 * rate), height, 1.0, 0.03);
        addBubbleGrain(data, rate, Math.round(0.028 * rate), height * 1.9, 0.3, 0.012);
      }));
    }
    return buffers;
  }

  // ガラスに当たる粒「チッ」: 一瞬のこすれ＋ガラスの高い鳴り＋小さな「トッ」
  // 山はそろえない（そろえると、こすれの雑音しだいで鳴りの大きさが毎回変わるため）
  function makeTickBuffers(context) {
    const buffers = [];
    for (let variant = 0; variant < 6; variant++) {
      const ringHigh = 2600 + random() * 1800;
      const ringHigher = ringHigh * (1.5 + random() * 0.3);
      const thud = 350 + random() * 200;
      buffers.push(makeSoundBuffer(context, 0.08, 1, function (data, rate) {
        for (let n = 0; n < data.length; n++) {
          const t = n / rate;
          const scrape = (random() * 2 - 1) * Math.exp(-t / 0.0006);
          const ring = 0.6 * Math.sin(2 * Math.PI * ringHigh * t) * Math.exp(-t / 0.012) +
            0.35 * Math.sin(2 * Math.PI * ringHigher * t) * Math.exp(-t / 0.006);
          const tap = 0.4 * Math.sin(2 * Math.PI * thud * t) * Math.exp(-t / 0.012);
          data[n] = 0.8 * scrape + ring + tap;
        }
      }));
    }
    return buffers;
  }

  // 針が下りた「プツッ」: 一瞬の打撃＋低い「ボッ」＋ざらっ
  function fillNeedleDown(data, rate) {
    for (let n = 0; n < data.length; n++) {
      const t = n / rate;
      const hit = (random() * 2 - 1) * Math.exp(-t / 0.0004);
      const thump = 0.7 * Math.sin(2 * Math.PI * 65 * t) * Math.exp(-t / 0.03);
      const grit = 0.35 * (random() * 2 - 1) * Math.exp(-t / 0.008);
      data[n] = hit + thump + grit;
    }
  }

  // 針が上がった「プッ」: 下りた時より軽く短い
  function fillNeedleUp(data, rate) {
    for (let n = 0; n < data.length; n++) {
      const t = n / rate;
      const hit = (random() * 2 - 1) * Math.exp(-t / 0.0003);
      const thump = 0.3 * Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t / 0.012);
      const grit = 0.3 * (random() * 2 - 1) * Math.exp(-t / 0.004);
      data[n] = hit + thump + grit;
    }
  }

  // 盤の上の小さなノイズ: うすいサー＋時々プチッ。1.8 秒で 1 周（33 回転）して少しうねる
  function fillCrackle(data, rate) {
    for (let n = 0; n < data.length; n++) {
      const t = n / rate;
      const turn = 0.75 + 0.25 * Math.sin(2 * Math.PI * t / 1.8);
      data[n] = 0.07 * turn * (random() * 2 - 1);
    }
    const clickCount = Math.round((data.length / rate) * 14);
    for (let c = 0; c < clickCount; c++) {
      const start = Math.floor(random() * data.length);
      const amplitude = randomSign() * (0.1 + 0.9 * Math.pow(random(), 3));
      const decaySeconds = 0.0002 + random() * 0.0006;
      const length = Math.round(decaySeconds * 6 * rate);
      for (let n = 0; n < length; n++) {
        const t = n / rate;
        const roughness = 0.4 + 0.6 * random();
        addWrapped(data, start + n, amplitude * roughness * Math.exp(-t / decaySeconds));
      }
    }
    scaleToPeak(data, 1);
  }

  // オルゴールの 1 音: 倍音を重ね、高い倍音ほど早く消える
  function addBellNote(data, rate, startSeconds, frequency, amplitude) {
    const partials = [[1, 1.0], [2, 0.5], [3, 0.28], [4.2, 0.16], [5.4, 0.1], [6.8, 0.06]];
    for (const partial of partials) {
      const ratio = partial[0];
      const decaySeconds = 0.6 / (1 + ratio * 0.5);
      addDecayingTone(data, rate, startSeconds, frequency * ratio, amplitude * partial[1], decaySeconds, 0.004);
    }
  }

  // だんだん小さくなる 1 本の音（sin）。attackSeconds でやわらかく立ち上がり、ほぼ消えた所で終わる
  function addDecayingTone(data, rate, startSeconds, frequency, amplitude, decaySeconds, attackSeconds) {
    const start = Math.round(startSeconds * rate);
    const length = Math.round(Math.min(2.0, decaySeconds * 7) * rate);   // 7 倍で -60dB
    const attackLength = attackSeconds * rate;
    const fadeLength = 0.02 * rate;   // 最後の 20ms で 0 に下ろす（ぷつっと切れないように）
    const cyclesPerSample = frequency / rate;
    const shrink = Math.exp(-1 / (decaySeconds * rate));   // 1 サンプルごとに小さくする割合
    let envelope = amplitude;
    for (let n = 0; n < length; n++) {
      const attack = Math.min(1, n / attackLength);
      const fadeOut = Math.min(1, (length - n) / fadeLength);
      addWrapped(data, start + n, attack * fadeOut * envelope * tableSine(cyclesPerSample * n));
      envelope *= shrink;
    }
  }

  // 低い「ポン」: 扉で隠れても残る低い所（音量の変化はここで分かる）
  function addSoftBass(data, rate, startSeconds, frequency, amplitude) {
    addDecayingTone(data, rate, startSeconds, frequency, amplitude, 0.35, 0.012);
    addDecayingTone(data, rate, startSeconds, frequency * 2, amplitude * 0.35, 0.35, 0.012);
  }

  // 扉の向こうの音: やわらかいオルゴールの繰り返し＋低い「ポン」
  function fillDoorLoop(data, rate) {
    for (const note of DOOR_NOTES) {
      addBellNote(data, rate, note[0], note[1], 0.5);
    }
    addSoftBass(data, rate, 0.0, 130.8, 0.7);
    addSoftBass(data, rate, 1.2, 130.8, 0.5);
    scaleToPeak(data, 1);
  }

  // 部屋の響き: 雑音を減らしていく。高い音ほど早く消える。最初に壁の反射を何本か
  function makeRoomImpulse(context, seconds) {
    const rate = context.sampleRate;
    const length = Math.round(seconds * 1.1 * rate);
    const preDelay = Math.round(0.006 * rate);
    const buffer = context.createBuffer(2, length, rate);
    let energy = 0;
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let smoothNoise = 0;
      for (let n = preDelay; n < length; n++) {
        const t = (n - preDelay) / rate;
        const noise = random() * 2 - 1;
        smoothNoise += 0.2 * (noise - smoothNoise);   // ならした雑音＝こもった成分
        // seconds 秒で -60dB（6.9 は 1000 倍の対数）。明るい成分はその半分ほどで消える
        const bright = noise * Math.exp(-6.9 * t / (seconds * 0.45));
        const dark = 2.2 * smoothNoise * Math.exp(-6.9 * t / seconds);
        const fadeIn = Math.min(1, t / 0.004);
        data[n] = (bright + dark) * fadeIn;
      }
      // 最初の壁の反射（左右で少しずつ違う所に）
      for (let r = 0; r < 5; r++) {
        const index = preDelay + Math.round((0.004 + random() * 0.03) * rate);
        data[index] += randomSign() * (3 - r * 0.4);
      }
      for (let n = 0; n < length; n++) {
        energy += data[n] * data[n];
      }
    }
    // どの部屋も同じ強さにそろえる（響きの量は send で決める）
    const scale = 1 / Math.sqrt(energy / 2);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let n = 0; n < length; n++) {
        data[n] *= scale;
      }
    }
    return buffer;
  }

  // 念のための安全弁: ふだんの大きさ（-6dBFS より下）はそのまま通し、超えた所だけ丸める
  function makeSafetyCurve() {
    const pointCount = 2049;
    const curve = new Float32Array(pointCount);
    for (let i = 0; i < pointCount; i++) {
      const x = (i / (pointCount - 1)) * 2 - 1;
      const size = Math.abs(x);
      let shaped = size;
      if (size > 0.5) {
        shaped = 0.5 + 0.5 * Math.tanh((size - 0.5) / 0.5);
      }
      curve[i] = Math.sign(x) * shaped;
    }
    return curve;
  }

  // ===== 部品を組む =====

  function buildParts(context) {
    const p = {};

    // 出口: 全体の大きさ → 安全弁 → スピーカー
    p.output = makeGain(context, 0);
    p.safety = context.createWaveShaper();
    p.safety.curve = makeSafetyCurve();
    connectInOrder([p.output, p.safety, context.destination]);

    // 混ぜ方ごとの大きさ合わせ
    p.mixTrim = makeGain(context, dbToGain(MIX_TRIM_DB[wanted.mix]));
    p.mixTrim.connect(p.output);

    // 部屋に届いた音を全部集める所。ここから直接の音と響きに分かれる
    p.roomBus = makeGain(context, 1);
    p.dry = makeGain(context, 1);
    connectInOrder([p.roomBus, p.dry, p.mixTrim]);
    p.reverbTrim = makeGain(context, dbToGain(REVERB_TRIM_DB));
    p.reverbTrim.connect(p.mixTrim);
    p.reverbSends = {};
    for (const name of Object.keys(SPACE_ROOMS)) {
      const room = SPACE_ROOMS[name];
      if (!room) {
        continue;
      }
      const send = makeGain(context, 0);
      const convolver = context.createConvolver();
      convolver.normalize = false;
      convolver.buffer = makeRoomImpulse(context, room.seconds);
      connectInOrder([p.roomBus, send, convolver, p.reverbTrim]);
      p.reverbSends[name] = send;
    }

    // 窓の向こうの音（雨・しずく）は、曇りのこもりを通って部屋に入る
    p.outsideBus = makeGain(context, 1);
    p.fogFilterFirst = makeLowpass(context, FOG_CUTOFF_CLOSED_HZ, BUTTERWORTH_FIRST_Q_DB);
    p.fogFilterSecond = makeLowpass(context, FOG_CUTOFF_CLOSED_HZ, BUTTERWORTH_SECOND_Q_DB);
    p.fogVolume = makeGain(context, dbToGain(FOG_QUIETER_DB));
    p.outsideDuck = makeGain(context, 1);   // 扉の試しの間だけ下げる
    connectInOrder([p.outsideBus, p.fogFilterFirst, p.fogFilterSecond, p.fogVolume, p.outsideDuck, p.roomBus]);

    // 層ごとの入口（試験の solo で切れるように分けておく）
    p.layers = {
      rain: makeGain(context, 1),
      drips: makeGain(context, 1),
      ticks: makeGain(context, 1),
      needle: makeGain(context, 1),
      door: makeGain(context, 1)
    };
    // 雨としずくは、降り方ごとの大きさ合わせを通って窓の外へ
    p.rainTrim = makeGain(context, dbToGain(RAIN_TRIM_DB[wanted.rain]));
    p.rainTrim.connect(p.outsideBus);
    p.layers.rain.connect(p.rainTrim);
    p.layers.drips.connect(p.rainTrim);
    p.layers.ticks.connect(p.roomBus);    // 粒は 1 つずつ自分でこもらせる
    p.layers.needle.connect(p.roomBus);   // 針と扉は部屋の中の音
    p.layers.door.connect(p.roomBus);

    if (wanted.rain === 'roar') {
      buildRoarRain(context, p.layers.rain);
    } else {
      buildGentleRain(context, p, GENTLE_RAINS[wanted.rain]);
    }
    p.tickBuffers = makeTickBuffers(context);
    buildNeedle(context, p);
    buildDoor(context, p);
    return p;
  }

  // しとしと系の雨: 薄いサー＋窓ごしのやわらかい雨＋細かい粒（ループ）。ぽつっと雨垂れは 1 回ずつ予約して鳴らす
  function buildGentleRain(context, p, style) {
    const destination = p.layers.rain;

    // サーという薄い雨の地: 白い雑音の 2〜7kHz だけ。大きさはほとんど動かさない
    const hush = makeLoopSource(context, makeNoiseBuffer(context, 6.1));
    const hushMove = makeGain(context, style.hush);
    addWobble(context, hushMove.gain, 0.071, style.hush * 0.08);
    connectInOrder([hush, makeHighpass(context, 2000), makeLowpass(context, 7000, PLAIN_Q_DB), hushMove, destination]);

    // 窓ごしのやわらかい雨: 250〜1200Hz。曇っても残るのはここ（低い所は 250Hz で切って、ごうごうにしない）
    const soft = makeLoopSource(context, makeNoiseBuffer(context, 7.3));
    const softMove = makeGain(context, style.soft);
    addWobble(context, softMove.gain, 0.029, style.soft * 0.06);
    connectInOrder([soft, makeHighpass(context, 250), makeHighpass(context, 250), makeLowpass(context, 1200, PLAIN_Q_DB), softMove, destination]);

    // 葉や苔に当たる細かい粒
    const patter = makeLoopSource(context, makeSoundBuffer(context, 5.3, 2, makeGentlePatterFill(style)));
    const patterMove = makeGain(context, style.patter);
    addWobble(context, patterMove.gain, 0.083, style.patter * 0.1);
    connectInOrder([patter, makeHighpass(context, 1000), patterMove, destination]);

    // 1 回ずつ鳴らす音の素
    p.nearDropBuffers = makeNearDropBuffers(context);
    p.eaveDripBuffers = style.eaves.map(function (eave) {
      return makeEaveDripBuffers(context, eave.frequency);
    });
  }

  function buildRoarRain(context, destination) {
    // ざあっという雨の本体: 白い雑音から低い所と高すぎる所を削る。2 つの揺れで大きさがゆっくり動く
    const wash = makeLoopSource(context, makeNoiseBuffer(context, 6.1));
    const washMove = makeGain(context, LEVEL.rainWash);
    addWobble(context, washMove.gain, 0.071, LEVEL.rainWash * 0.18);
    addWobble(context, washMove.gain, 0.113, LEVEL.rainWash * 0.12);
    connectInOrder([wash, makeHighpass(context, 350), makeHighShelf(context, 6000, -6), washMove, destination]);

    // 遠くの土砂降りのかたまり: 曇ってもここは残る（こもった時に音がやせすぎないように）
    const body = makeLoopSource(context, makeNoiseBuffer(context, 7.3));
    const bodyMove = makeGain(context, LEVEL.rainBody);
    addWobble(context, bodyMove.gain, 0.029, LEVEL.rainBody * 0.15);
    connectInOrder([body, makeLowpass(context, 500, PLAIN_Q_DB), makeHighpass(context, 70), bodyMove, destination]);

    // 葉に当たる細かい粒: 晴れた時のはっきり感はここから
    const patter = makeLoopSource(context, makeSoundBuffer(context, 4.1, 2, fillPatter));
    const patterMove = makeGain(context, LEVEL.rainPatter);
    addWobble(context, patterMove.gain, 0.083, LEVEL.rainPatter * 0.3);
    connectInOrder([patter, makeHighpass(context, 1200), patterMove, destination]);

    // 時々寄せてくる強い雨: 帯の真ん中の高さと大きさがゆっくり動く
    const gust = makeLoopSource(context, makeNoiseBuffer(context, 5.3));
    const gustBand = makeBandpass(context, 1000, 0.8);
    addWobble(context, gustBand.frequency, 0.047, 500);
    const gustMove = makeGain(context, LEVEL.rainGust * 0.5);
    addWobble(context, gustMove.gain, 0.037, LEVEL.rainGust * 0.45);
    connectInOrder([gust, gustBand, gustMove, destination]);
  }

  function buildNeedle(context, p) {
    p.needleDownBuffer = makeOneShotBuffer(context, 0.15, fillNeedleDown);
    p.needleUpBuffer = makeOneShotBuffer(context, 0.08, fillNeedleUp);
    // 回っている間の小さなノイズ（ループ）。針の状態で門を開け閉めする
    const crackle = makeLoopSource(context, makeSoundBuffer(context, 5.4, 1, fillCrackle));
    p.crackleGate = makeGain(context, 0);
    connectInOrder([crackle, makeHighpass(context, 250), makeGain(context, LEVEL.crackle), p.crackleGate, p.layers.needle]);
  }

  function buildDoor(context, p) {
    // 扉の向こうの音 → こもり（2 段） → 音量 → 出る・消える
    const loop = makeLoopSource(context, makeSoundBuffer(context, DOOR_LOOP_SECONDS, 1, fillDoorLoop));
    p.doorMuffleFirst = makeLowpass(context, DOOR_CUTOFF_POINTS[0][1], BUTTERWORTH_FIRST_Q_DB);
    p.doorMuffleSecond = makeLowpass(context, DOOR_CUTOFF_POINTS[0][1], BUTTERWORTH_SECOND_Q_DB);
    p.doorVolume = makeGain(context, dbToGain(DOOR_VOLUME_POINTS[0][1]));
    p.doorGate = makeGain(context, 0);
    connectInOrder([loop, makeGain(context, LEVEL.door), p.doorMuffleFirst, p.doorMuffleSecond, p.doorVolume, p.doorGate, p.layers.door]);
  }

  // ===== 値を音に移す =====

  function applyOpenness() {
    const cutoff = fogCutoffFor(wanted.openness);
    follow(parts.fogFilterFirst.frequency, cutoff);
    follow(parts.fogFilterSecond.frequency, cutoff);
    follow(parts.fogVolume.gain, dbToGain(FOG_QUIETER_DB * (1 - wanted.openness)));
    appliedOpenness = wanted.openness;
  }

  function applySpace() {
    const mixParts = MIX_PARTS[wanted.mix];
    let activeSend = 0;
    for (const name of Object.keys(parts.reverbSends)) {
      let send = 0;
      if (mixParts.reverb && name === wanted.space) {
        send = SPACE_ROOMS[name].send;
        activeSend = send;
      }
      follow(parts.reverbSends[name].gain, send, SPACE_FOLLOW_SECONDS);
    }
    // 響きを足した分だけ直接の音を下げて、全体の大きさを変えない
    follow(parts.dry.gain, Math.sqrt(1 - activeSend * activeSend), SPACE_FOLLOW_SECONDS);
  }

  function applyNeedle() {
    let gate = 0;
    if (wanted.needleIsDown && MIX_PARTS[wanted.mix].needle) {
      gate = 1;
    }
    follow(parts.crackleGate.gain, gate);
  }

  function applyDoor() {
    const cutoff = readHzPoints(DOOR_CUTOFF_POINTS, wanted.doorAngle);
    follow(parts.doorMuffleFirst.frequency, cutoff);
    follow(parts.doorMuffleSecond.frequency, cutoff);
    follow(parts.doorVolume.gain, dbToGain(readPoints(DOOR_VOLUME_POINTS, wanted.doorAngle)));
    let gate = 0;
    if (wanted.doorShown && MIX_PARTS[wanted.mix].door) {
      gate = 1;
    }
    follow(parts.doorGate.gain, gate, GATE_FOLLOW_SECONDS);
    follow(parts.outsideDuck.gain, dbToGain(DOOR_DUCK_DB * gate), GATE_FOLLOW_SECONDS * 2);
    appliedDoorAngle = wanted.doorAngle;
  }

  function applyMix() {
    follow(parts.mixTrim.gain, dbToGain(MIX_TRIM_DB[wanted.mix]));
    applySpace();
    applyNeedle();
    applyDoor();
  }

  function applyEverything() {
    applyOpenness();
    applyMix();
  }

  // ===== 1 回ずつ鳴らす音 =====

  // しずくの予約: 次の時刻が先読みの範囲に入ったら鳴らす
  function scheduleDrips(untilTime) {
    if (wanted.rain === 'roar') {
      scheduleFarDrips(untilTime);
    } else {
      scheduleGentleDrops(untilTime, GENTLE_RAINS[wanted.rain]);
    }
  }

  // 前の雨（roar）の遠くのしずく
  function scheduleFarDrips(untilTime) {
    const now = audio.currentTime;
    if (nextDripTime < now) {
      nextDripTime = now + 0.05;   // 裏に回って遅れた分はまとめて鳴らさない
    }
    while (nextDripTime < untilTime) {
      playDrip(nextDripTime);
      nextDripTime += DRIP_GAP_MIN + random() * DRIP_GAP_RANGE;
    }
  }

  // しとしと系: 近くのぽつっ（ばらばらの間隔）と、軒の雨垂れ（だいたい決まった間隔）
  function scheduleGentleDrops(untilTime, style) {
    const now = audio.currentTime;
    if (nextNearTime < now) {
      nextNearTime = now + 0.05;   // 裏に回って遅れた分はまとめて鳴らさない
    }
    while (nextNearTime < untilTime) {
      playNearDrop(nextNearTime, style);
      // 間隔は平均 1/nearPerSecond 秒。短い間隔ほど多い（雨粒は好きな時に落ちる）
      nextNearTime += -Math.log(1 - random()) / style.nearPerSecond;
    }
    for (let i = 0; i < style.eaves.length; i++) {
      const eave = style.eaves[i];
      if (nextEaveTimes[i] === undefined || nextEaveTimes[i] < now) {
        nextEaveTimes[i] = now + 0.3 + random() * eave.gap;
      }
      while (nextEaveTimes[i] < untilTime) {
        playEaveDrip(nextEaveTimes[i], i, eave);
        nextEaveTimes[i] += eave.gap + (random() * 2 - 1) * eave.jitter;
      }
    }
  }

  function playNearDrop(time, style) {
    const buffers = parts.nearDropBuffers;
    const loudness = style.near * (0.2 + 0.8 * Math.pow(random(), 2));
    const pitch = 0.85 + random() * 0.3;
    playDropBuffer(time, buffers[Math.floor(random() * buffers.length)], loudness, pitch, random() * 1.8 - 0.9);
  }

  function playEaveDrip(time, index, eave) {
    const buffers = parts.eaveDripBuffers[index];
    const loudness = eave.level * (0.8 + 0.2 * random());
    const pitch = 0.98 + random() * 0.04;
    playDropBuffer(time, buffers[Math.floor(random() * buffers.length)], loudness, pitch, eave.pan);
  }

  // 作っておいた 1 回だけの音を、決めた時刻・大きさ・高さ・左右で鳴らす（窓の外の音なので曇りのこもりを通る）
  function playDropBuffer(time, buffer, loudness, pitch, pan) {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    const volume = makeGain(audio, loudness);
    const panner = makePanner(audio, pan);
    connectInOrder([source, volume, panner, parts.layers.drips]);
    source.start(time);
    source.onended = function () {
      panner.disconnect();
    };
    counts.dripsPlayed += 1;
  }

  function playDrip(time) {
    const frequency = 800 + random() * 1100;
    const loudness = LEVEL.drip * (0.35 + 0.65 * random() * random());
    const pan = random() * 1.6 - 0.8;
    playDripVoice(time, frequency, loudness, pan);
    // 時々、続けてもう 1 滴（小さめ）
    if (random() < 0.25) {
      playDripVoice(time + 0.07 + random() * 0.07, frequency * 1.12, loudness * 0.5, pan);
    }
  }

  // 遠くの葉から落ちるしずく「ポチャ」: 音の高さが少し上がりながら消える
  function playDripVoice(time, frequency, loudness, pan) {
    const oscillator = audio.createOscillator();
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.7, time + 0.035);
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(loudness, time + 0.002);
    envelope.gain.setTargetAtTime(0, time + 0.002, 0.018);
    const panner = makePanner(audio, pan);
    connectInOrder([oscillator, envelope, panner, parts.layers.drips]);
    oscillator.start(time);
    oscillator.stop(time + 0.2);
    oscillator.onended = function () {
      panner.disconnect();
    };
    counts.dripsPlayed += 1;
  }

  // 1 秒に TICKS_PER_SECOND 回まで（ためた分だけは続けて鳴らせる）
  function takeTickToken() {
    const now = audio.currentTime;
    tickTokens = Math.min(TICK_BURST, tickTokens + (now - lastTickTime) * TICKS_PER_SECOND);
    lastTickTime = now;
    if (tickTokens < 1) {
      return false;
    }
    tickTokens -= 1;
    return true;
  }

  function playTick(x, y, size, clearness) {
    const source = audio.createBufferSource();
    source.buffer = parts.tickBuffers[Math.floor(random() * parts.tickBuffers.length)];
    source.playbackRate.value = 1.25 - 0.5 * size;   // 大きい粒ほど低く
    // 曇っている所の粒はこもる
    const cutoff = fogCutoffFor(clearness);
    const muffleFirst = makeLowpass(audio, cutoff, BUTTERWORTH_FIRST_Q_DB);
    const muffleSecond = makeLowpass(audio, cutoff, BUTTERWORTH_SECOND_Q_DB);
    const sizeGain = 0.45 + 0.35 * size;   // 大きい粒ほど大きい（大きすぎて山が跳ねないよう幅は控えめ）
    const fogGain = dbToGain(FOG_QUIETER_DB * (1 - clearness));
    const volume = makeGain(audio, LEVEL.tick * sizeGain * nearnessGain(x, y) * fogGain);
    const panner = makePanner(audio, (x * 2 - 1) * 0.85);   // 粒の位置で左右に振る
    connectInOrder([source, muffleFirst, muffleSecond, volume, panner, parts.layers.ticks]);
    source.start(audio.currentTime);
    source.onended = function () {
      panner.disconnect();
    };
    counts.ticksPlayed += 1;
  }

  function playOneShot(buffer, gain) {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const volume = makeGain(audio, gain);
    connectInOrder([source, volume, parts.layers.needle]);
    source.start(audio.currentTime);
  }

  // ===== ページから呼ぶ関数 =====

  function start() {
    if (isOn) {
      return;
    }
    if (!audio || isOffline) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        return;   // Web Audio の無いブラウザは音なし
      }
      random = Math.random;
      isOffline = false;
      audio = new AudioContextClass();
      parts = buildParts(audio);
      nextDripTime = audio.currentTime + 0.5;
    }
    clearTimeout(suspendTimer);
    const resuming = audio.resume();
    if (resuming && resuming.catch) {
      resuming.catch(function () {});
    }
    isOn = true;
    applyEverything();
    follow(parts.output.gain, dbToGain(OUTPUT_DB), 0.3);   // じわっと始める
    scheduleDrips(audio.currentTime + 1.0);
    dripTimer = setInterval(function () {
      scheduleDrips(audio.currentTime + 1.0);
    }, 250);
  }

  function stop() {
    if (!isOn || isOffline) {
      return;
    }
    isOn = false;
    clearInterval(dripTimer);
    follow(parts.output.gain, 0, 0.08);
    // 小さくなりきってから止める（CPU を使わない）
    suspendTimer = setTimeout(function () {
      audio.suspend();
    }, 400);
  }

  function setMix(name) {
    if (!Object.prototype.hasOwnProperty.call(MIX_PARTS, name)) {
      return;
    }
    wanted.mix = name;
    if (parts) {
      applyMix();
    }
  }

  // 雨の降り方を替える（比べる時だけ）。雨の部品は組む時に作るので、鳴っている時は組み直す。
  // 押した時（クリック）の中で呼ぶ: 新しい AudioContext をそこで作るため
  function setRain(name) {
    if (name !== 'roar' && !GENTLE_RAINS[name]) {
      return;
    }
    if (name === wanted.rain) {
      return;
    }
    wanted.rain = name;
    if (!audio || isOffline) {
      return;   // 次に start した時に新しい降り方で組む
    }
    const wasOn = isOn;
    clearInterval(dripTimer);
    clearTimeout(suspendTimer);
    // 前の音はじわっと消してから閉じる（ぷつっと切らない）
    const oldAudio = audio;
    parts.output.gain.setTargetAtTime(0, oldAudio.currentTime, 0.08);
    setTimeout(function () {
      oldAudio.close();
    }, 500);
    audio = null;
    parts = null;
    isOn = false;
    appliedOpenness = -1;
    appliedDoorAngle = -1;
    nextNearTime = 0;
    nextEaveTimes = [];
    if (wasOn) {
      start();
    }
  }

  function setOpenness(value) {
    if (!isNumber(value)) {
      return;
    }
    wanted.openness = clamp(value, 0, 1);
    if (!parts) {
      return;
    }
    // 毎フレーム呼ばれても、ほとんど変わっていなければ何もしない
    const change = Math.abs(wanted.openness - appliedOpenness);
    if (change === 0) {
      return;
    }
    const isEnd = wanted.openness === 0 || wanted.openness === 1;
    if (change < 0.002 && !isEnd) {
      return;   // 端の 0 と 1 だけは小さな差でも必ず届ける
    }
    applyOpenness();
  }

  function setListener(x, y) {
    if (!isNumber(x) || !isNumber(y)) {
      return;
    }
    wanted.listenerX = clamp(x, 0, 1);
    wanted.listenerY = clamp(y, 0, 1);
  }

  function dropHit(x, y, size, clearHere) {
    if (!isOn || !parts) {
      return;
    }
    if (!MIX_PARTS[wanted.mix].ticks) {
      return;
    }
    if (!isNumber(x) || !isNumber(y)) {
      return;
    }
    if (!takeTickToken()) {
      counts.ticksSkipped += 1;
      return;
    }
    let dropSize = 0.5;
    if (isNumber(size)) {
      dropSize = clamp(size, 0, 1);
    }
    let clearness = wanted.openness;
    if (isNumber(clearHere)) {
      clearness = clamp(clearHere, 0, 1);
    }
    playTick(clamp(x, 0, 1), clamp(y, 0, 1), dropSize, clearness);
  }

  function setSpace(name) {
    if (!Object.prototype.hasOwnProperty.call(SPACE_ROOMS, name)) {
      return;
    }
    if (name !== 'work') {
      wanted.doorShown = false;   // 作品のページを離れたら扉の音は消す
    }
    wanted.space = name;
    if (parts) {
      applySpace();
      applyDoor();
    }
  }

  function needleDown() {
    const wasDown = wanted.needleIsDown;
    wanted.needleIsDown = true;
    if (!isOn || !parts || wasDown) {
      return;
    }
    if (!MIX_PARTS[wanted.mix].needle) {
      return;
    }
    playOneShot(parts.needleDownBuffer, LEVEL.needlePop);
    // プツッと一緒に回るノイズを出す
    follow(parts.crackleGate.gain, 1, 0.03);
  }

  function needleUp() {
    const wasDown = wanted.needleIsDown;
    wanted.needleIsDown = false;
    if (!isOn || !parts || !wasDown) {
      return;
    }
    if (!MIX_PARTS[wanted.mix].needle) {
      return;
    }
    follow(parts.crackleGate.gain, 0, 0.03);
    playOneShot(parts.needleUpBuffer, LEVEL.needlePop * 0.5);
  }

  function setDoor(angleDeg) {
    if (!isNumber(angleDeg)) {
      return;
    }
    wanted.doorAngle = clamp(angleDeg, 0, 90);
    const wasShown = wanted.doorShown;
    wanted.doorShown = true;
    if (!parts) {
      return;
    }
    if (wasShown && Math.abs(wanted.doorAngle - appliedDoorAngle) < 0.05) {
      return;
    }
    applyDoor();
  }

  // ===== 試験用 =====

  function renderWith(offlineContext, options) {
    const settings = options || {};
    clearInterval(dripTimer);
    clearTimeout(suspendTimer);
    random = Math.random;
    if (isNumber(settings.seed)) {
      random = makeSeededRandom(settings.seed);
    }
    if (settings.rain && (settings.rain === 'roar' || GENTLE_RAINS[settings.rain])) {
      wanted.rain = settings.rain;
    }
    audio = offlineContext;
    isOffline = true;
    nextNearTime = 0;
    nextEaveTimes = [];
    counts.ticksPlayed = 0;
    counts.ticksSkipped = 0;
    counts.dripsPlayed = 0;
    tickTokens = TICK_BURST;
    lastTickTime = 0;
    parts = buildParts(audio);
    if (settings.solo) {
      for (const name of Object.keys(parts.layers)) {
        if (name !== settings.solo) {
          parts.layers[name].gain.value = 0;
        }
      }
    }
    isOn = true;
    applyEverything();
    follow(parts.output.gain, dbToGain(OUTPUT_DB), 0.3);
    nextDripTime = 0.5;
    scheduleDrips(audio.length / audio.sampleRate);
  }

  function info() {
    const result = {
      isOn: isOn,
      contextState: null,
      mix: wanted.mix,
      rain: wanted.rain,
      openness: wanted.openness,
      fogCutoffHz: Math.round(fogCutoffFor(wanted.openness)),
      listener: [wanted.listenerX, wanted.listenerY],
      space: wanted.space,
      needleIsDown: wanted.needleIsDown,
      doorShown: wanted.doorShown,
      doorAngle: wanted.doorAngle,
      doorVolumeDb: Math.round(readPoints(DOOR_VOLUME_POINTS, wanted.doorAngle) * 10) / 10,
      doorCutoffHz: Math.round(readHzPoints(DOOR_CUTOFF_POINTS, wanted.doorAngle)),
      ticksPlayed: counts.ticksPlayed,
      ticksSkipped: counts.ticksSkipped,
      dripsPlayed: counts.dripsPlayed
    };
    if (audio) {
      result.contextState = audio.state;
    }
    return result;
  }

  window.FogSound = {
    start: start,
    stop: stop,
    setMix: setMix,
    setRain: setRain,
    setOpenness: setOpenness,
    dropHit: dropHit,
    setListener: setListener,
    setSpace: setSpace,
    needleDown: needleDown,
    needleUp: needleUp,
    setDoor: setDoor,
    _renderWith: renderWith,
    _info: info
  };
})();
