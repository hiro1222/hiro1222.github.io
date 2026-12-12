// =========================================================
// 雨の窓を WebGL で描く
// =========================================================
// 曇りと景色: 考え方は BigWings さんの Heartfelt（Shadertoy）から借りた。コードは写していない。
//   ・曇りのぼけ具合 = 絵を何段も縮めた写し（mipmap）のどの段を読むか
// 雨粒: Codrops「Rain & Water Effect Experiments」（Lucas Bebber さん、2015）の作りをそのまま真似た（2026-12-09 本人の指示）。
//   粒の動きと水の地図は raindrops.js。ここでは元の water.frag と同じ計算で、水の地図から粒を描く:
//   ・粒の濃さ = 水の地図の濃さ × 6 − 3（ぼけた丸を切るので、近い粒はつながる）
//   ・粒の中 = 水の地図の色（向きと厚み）の分だけずらした所の景色を、小さな絵（元は 96 × 64）の細かさで映す
//   ・元のマウスで景色が少し動く仕掛け（パララックス）は、曇りを拭く場所とずれるので入れていない
// 雨はガラスの外側・曇りは内側（RAIN_OUTSIDE）: 景色に雨粒を重ねてから、曇りの白を全体にかける。
//   曇った所では雨粒も景色と同じだけ白くうっすら、拭いた所でだけくっきり見える。
// 拭く・曇りが戻る・音は engine.js のまま。engine.js と raindrops.js の後に読む。

const GLASS_MAX_BLUR_LEVEL = 4.6;   // 曇りきった所のぼけ（mipmap の段。1 段で半分の細かさ）
// 元（Codrops）の描き方の数。デモの天気の画面で使っていた値
const WATER_ALPHA_MULTIPLY = 6;     // 粒の濃さ = 地図の濃さ × 6 − 3
const WATER_ALPHA_SUBTRACT = 3;
const WATER_MIN_REFRACTION = 256;   // 粒の中に映る景色のずれ（画面の canvas の px）。薄い粒
const WATER_MAX_REFRACTION = 512;   // 厚い粒
const WATER_BRIGHTNESS = 1.04;      // 粒の中の明るさ
const WATER_FG_SIZE = [96, 64];     // 粒の中に映す景色の絵の細かさ（元は 96 × 64 の小さな絵を画面いっぱいに広げていた）

// 動かす前に確かめる: WebGL2 が無い・?gl=0 の時は、今までの描き方のまま
const glassParams = new URLSearchParams(location.search);
const glassCanvas = document.createElement('canvas');
let gl = null;
if (glassParams.get('gl') !== '0') {
  gl = glassCanvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false });
}

// シェーダーを組み立てる（失敗したら理由を出して止める）
function buildProgram(vertexSource, fragmentSource) {
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  return program;
}

// 画面いっぱいの三角形 1 枚。vUv は左上が (0, 0)
const SCENERY_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = vec2(corner.x, 1.0 - corner.y);   // 三角形は画面の 2 倍まで伸びるので、uv も同じだけ伸ばす
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const SCENERY_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;   // くっきりした景色（森・庭・夜の街）
uniform sampler2D uFog;     // 曇りの濃さ（a が 1 で曇りきり、0 で拭いた所）
uniform float uSceneTop;    // 景色の絵の、今の画面の上端（0〜1）
uniform float uSceneSpan;   // 景色の絵のうち、画面に入っている高さ（0〜1）
uniform float uMaxBlur;
uniform vec4 uHaze;         // 曇りの白（rgb と濃さ）
uniform vec2 uTexel;        // 景色の絵の 1px（0〜1）
uniform sampler2D uWater;   // 水の地図（色 = 向きと厚み、a = ぼけた丸。色は濃さを掛けた形で入っている）
uniform float uWaterShiftY; // 水の地図を描いた後にスクロールした分（画面の高さを 1 として）
uniform vec2 uCanvasPx;     // 画面の canvas の大きさ（px）。粒の中のずれは、元と同じく canvas の px で決める
uniform float uFgLevel;     // 粒の中に映す景色の細かさ（mipmap の段）
uniform float uAlphaMultiply;
uniform float uAlphaSubtract;
uniform float uMinRefraction;
uniform float uRefractionDelta;
uniform float uBrightness;
uniform float uWeather;     // 1 で曇りと雨を描く、0 で背景の絵だけ（上の帯の雲の印）
in vec2 vUv;
out vec4 outColor;

// ぼけた景色を読む。mipmap の段をそのまま読むと四角く見えるので、まわりの 4 点も混ぜる
vec3 blurredScene(vec2 uv, float level) {
  float reach = exp2(level) * 0.6;
  vec2 offset = uTexel * reach;
  vec3 sum = textureLod(uScene, uv, level).rgb * 2.0;
  sum += textureLod(uScene, uv + vec2( offset.x,  offset.y * 0.5), level).rgb;
  sum += textureLod(uScene, uv + vec2(-offset.x, -offset.y * 0.5), level).rgb;
  sum += textureLod(uScene, uv + vec2( offset.x * 0.5, -offset.y), level).rgb;
  sum += textureLod(uScene, uv + vec2(-offset.x * 0.5,  offset.y), level).rgb;
  return sum / 6.0;
}

// 画面の場所（0〜1）から、景色の絵の場所へ
vec2 toScene(vec2 viewUv) {
  return vec2(viewUv.x, uSceneTop + viewUv.y * uSceneSpan);
}

void main() {
  // 曇りと雨を消している時は、くっきりした背景の絵をそのまま出す
  if (uWeather < 0.5) {
    outColor = vec4(textureLod(uScene, toScene(vUv), 0.0).rgb, 1.0);
    return;
  }
  float fog = texture(uFog, vUv).a;
  // 曇りが戻りかけの所でも、くっきりした明かりがうっすら透けるように、
  // 「少しぼけた景色」と「曇りきったぼけ」を曇りの濃さで混ぜる
  vec3 near = textureLod(uScene, toScene(vUv), fog * 1.5).rgb;
  vec3 far = blurredScene(toScene(vUv), uMaxBlur);
  vec3 scene = mix(near, far, fog);

  // 雨粒（元の water.frag と同じ計算）。景色の上に重ねる
  vec2 waterUv = vec2(vUv.x, vUv.y + uWaterShiftY);
  if (waterUv.y >= 0.0 && waterUv.y <= 1.0) {
    vec4 water = textureLod(uWater, waterUv, 0.0);
    float alpha = clamp(water.a * uAlphaMultiply - uAlphaSubtract, 0.0, 1.0);
    if (alpha > 0.0) {
      vec3 inner = water.rgb / water.a;   // 濃さを掛けた形から戻す
      // 緑が横・赤が縦の向き（0.5 がまん中）。青は厚み（厚いほど遠くの景色が映る）
      vec2 refraction = (vec2(inner.g, inner.r) - 0.5) * 2.0;
      vec2 lookUv = vUv + refraction * (uMinRefraction + inner.b * uRefractionDelta) / uCanvasPx;
      vec3 inDrop = textureLod(uScene, toScene(lookUv), uFgLevel).rgb * uBrightness;
      scene = mix(scene, inDrop, alpha);
    }
  }
  // 曇りの白は、雨粒の手前（部屋の側）にあるので、最後に全体へかける
  vec3 color = mix(scene, uHaze.rgb, uHaze.a * fog);
  outColor = vec4(color, 1.0);
}`;

let glassReady = false;
let sceneryProgram = null;
let sceneTexture = null;
let fogTexture = null;
let waterTexture = null;
let sceneDirty = true;

// 色の文字（'rgba(236, 241, 238, 0.5)'）を 0〜1 の数 4 つに
function parseRgba(text) {
  const numbers = text.match(/[\d.]+/g).map(Number);
  let alpha = 1;
  if (numbers.length > 3) {
    alpha = numbers[3];
  }
  return [numbers[0] / 255, numbers[1] / 255, numbers[2] / 255, alpha];
}

function makeTexture() {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return texture;
}

function setupGlass() {
  sceneryProgram = buildProgram(SCENERY_VERTEX, SCENERY_FRAGMENT);
  sceneTexture = makeTexture();
  fogTexture = makeTexture();
  waterTexture = makeTexture();
  // 今の 3 枚の canvas は隠す。森と曇りの canvas は、絵の元として描き続ける。
  // 雨粒の canvas は、長押しの輪だけに使う
  glassCanvas.id = 'glassCanvas';
  glassCanvas.className = 'scene-layer';
  glassCanvas.setAttribute('aria-hidden', 'true');
  glassCanvas.style.zIndex = '0';
  forestCanvas.after(glassCanvas);
  forestCanvas.style.visibility = 'hidden';
  fogCanvas.style.visibility = 'hidden';
  glassReady = true;
}

// 景色の絵が描き直された時（大きさ・明るい暗いが変わった時）だけ、絵を GPU へ送り直す
function uploadScene() {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, forestCanvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  sceneDirty = false;
}

// 水の地図を GPU へ送る。色は濃さを掛けた形のまま送る（px の間をならす時に、薄い所の色が混ざらないように）
function uploadWater() {
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, waterTexture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, waterMap);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.activeTexture(gl.TEXTURE0);
}

function sizeGlass() {
  const width = Math.max(1, Math.round(viewWidth * pixelRatio));
  const height = Math.max(1, Math.round(viewHeight * pixelRatio));
  if (glassCanvas.width !== width || glassCanvas.height !== height) {
    glassCanvas.width = width;
    glassCanvas.height = height;
  }
  glassCanvas.style.width = viewWidth + 'px';
  glassCanvas.style.height = viewHeight + 'px';
}

// 粒の中に映す景色の細かさ: 元の 96 × 64 の絵を画面いっぱいに広げた時と同じになる mipmap の段
function waterFgLevel() {
  const fgPerCss = Math.max(WATER_FG_SIZE[0] / viewWidth, WATER_FG_SIZE[1] / viewHeight);   // 画面 1px あたりの、元の絵の px
  const scenePerCss = forestCanvas.width / viewWidth;                                       // 画面 1px あたりの、景色の絵の px
  return Math.max(0, Math.log2(scenePerCss / fgPerCss));
}

function drawGlass(scrollTop) {
  sizeGlass();
  if (sceneDirty) {
    uploadScene();
  }
  // 曇りの濃さ: engine.js が描いた曇りの canvas の a（拭いた所・戻る曇りが全部入っている）
  // 曇りと雨を消している時は、曇りと水の地図は使わないので送らない
  if (weatherOn) {
    drawSceneryFog(scrollTop);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fogTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fogCanvas);
    uploadWater();
  }

  const program = sceneryProgram;
  gl.viewport(0, 0, glassCanvas.width, glassCanvas.height);
  gl.disable(gl.BLEND);
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.uniform1i(gl.getUniformLocation(program, 'uScene'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uFog'), 1);
  gl.uniform1i(gl.getUniformLocation(program, 'uWater'), 2);
  gl.uniform1f(gl.getUniformLocation(program, 'uSceneTop'), forestOffset() / forestHeight);
  gl.uniform1f(gl.getUniformLocation(program, 'uSceneSpan'), viewHeight / forestHeight);
  gl.uniform1f(gl.getUniformLocation(program, 'uMaxBlur'), GLASS_MAX_BLUR_LEVEL);
  gl.uniform4fv(gl.getUniformLocation(program, 'uHaze'), parseRgba(scene.haze));
  gl.uniform2f(gl.getUniformLocation(program, 'uTexel'), 1 / forestCanvas.width, 1 / forestCanvas.height);
  gl.uniform1f(gl.getUniformLocation(program, 'uWaterShiftY'), (scrollTop - waterScroll) / viewHeight);
  gl.uniform2f(gl.getUniformLocation(program, 'uCanvasPx'), glassCanvas.width, glassCanvas.height);
  gl.uniform1f(gl.getUniformLocation(program, 'uFgLevel'), waterFgLevel());
  gl.uniform1f(gl.getUniformLocation(program, 'uAlphaMultiply'), WATER_ALPHA_MULTIPLY);
  gl.uniform1f(gl.getUniformLocation(program, 'uAlphaSubtract'), WATER_ALPHA_SUBTRACT);
  gl.uniform1f(gl.getUniformLocation(program, 'uMinRefraction'), WATER_MIN_REFRACTION);
  gl.uniform1f(gl.getUniformLocation(program, 'uRefractionDelta'), WATER_MAX_REFRACTION - WATER_MIN_REFRACTION);
  gl.uniform1f(gl.getUniformLocation(program, 'uBrightness'), WATER_BRIGHTNESS);
  let weatherValue = 0;
  if (weatherOn) {
    weatherValue = 1;
  }
  gl.uniform1f(gl.getUniformLocation(program, 'uWeather'), weatherValue);
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- engine.js の雨と「描く」所を差し替える ----
if (gl) {
  try {
    setupGlass();
  } catch (error) {
    console.error('WebGL の雨の窓を止めた:', error);
    gl = null;
  }
}
if (gl && glassReady) {
  // engine.js の前の雨粒は使わない（読み込みの時に置いた分も消す）
  drops = [];
  beadTarget = function () {
    return 0;
  };
  setupWater();
  warmUpWater(WATER_WARM_UP_STEPS);
  // 雨を最初からにする所（画面の幅が変わった・作品を替えた）: 前の雨の温めの代わりに、水の地図を消して温め直す
  warmUpRain = function () {
    if (waterNeedsSetup()) {
      setupWater();
    }
    clearWater();
    warmUpWater(WATER_WARM_UP_STEPS);
  };
  // 雨粒を動かす: engine.js の雨の代わりに raindrops.js（元と同じく、1/60 秒を 1 として 1.1 まで）
  updateDrops = function (seconds) {
    // 曇りと雨を消している間は、雨粒を動かさない（戻した時は、止めた所から続く）
    if (!weatherOn) {
      return;
    }
    if (waterNeedsSetup()) {
      setupWater();
    }
    shiftWater(glassScroll());
    stepWater(Math.min(1.1, seconds * 60), true);
  };
  // 景色を描き直したら、GPU の絵も送り直す
  const originalDrawForest = drawForest;
  drawForest = function () {
    originalDrawForest();
    sceneDirty = true;
  };
  // 毎コマの描く所: 景色・曇り・雨粒は WebGL、長押しの輪だけ今の canvas
  window.glassTimes = [];   // 確かめ用: 1 コマを描くのにかかった時間（ms）
  drawAll = function () {
    const startedAt = performance.now();
    lastDrawnScroll = window.scrollY;
    const scrollTop = glassScroll();
    moveForest();
    if (waterNeedsSetup()) {
      setupWater();
    }
    if (reduceMotion) {
      // 動きを減らす設定: 雨は止めて、粒は画面に付けたままにする（スクロールしても窓に粒が残るように）
      waterScroll = scrollTop;
    } else if (!running) {
      // 雨が止まっている時（ほかのタブを見ている間など）は、スクロールした分だけ粒をずらす
      shiftWater(scrollTop);
    }
    if (waterStepped && weatherOn) {
      renderWater();
    }
    drawGlass(scrollTop);
    dropContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    dropContext.clearRect(0, 0, viewWidth, viewHeight);
    drawHoldRing(dropContext);
    window.glassTimes.push(performance.now() - startedAt);
    if (window.glassTimes.length > 600) {
      window.glassTimes.shift();
    }
  };
  // 今の絵をすぐに描き直す（読み込みの途中で描いた分を置き換える）
  sceneDirty = true;
  requestDraw();
}
