// =========================================================
// 試作: 雨の窓を WebGL で描く（2026-12-08 本人「仕組み借りて試作」）
// =========================================================
// 考え方は BigWings さんの Heartfelt（Shadertoy）から借りた。コードは写していない。
//   ・曇りのぼけ具合 = 絵を何段も縮めた写し（mipmap）のどの段を読むか
//   ・雨粒 = 小さなレンズ。粒の向こうの景色を、逆さに広く映す
//   ・流れた跡 = 曇りが薄くなった所なので、ぼけが小さくなる（RAIN_OUTSIDE が false の時だけ）
// RAIN_OUTSIDE（engine.js）が true の時は、雨はガラスの外側・曇りは内側:
//   景色と雨粒を「窓の外の絵」として別の絵に描いてから、その絵を曇りでぼかして白くする。
//   なので曇った所では雨粒もぼけ、拭いた所でだけ雨粒と景色がくっきり見える
// 雨粒の動き・拭く・音は engine.js のまま。ここは「描く」所だけを差し替える。
// engine.js の後に読む（engine.js の変数と関数をそのまま使う）。

const GLASS_MAX_BLUR_LEVEL = 4.6;   // 曇りきった所のぼけ（mipmap の段。1 段で半分の細かさ）
const GLASS_DROP_BLUR_LEVEL = 0.6;  // 粒の中のぼけ（粒はレンズなので景色がはっきり映る）
const GLASS_LENS_SPAN = 5.0;        // 粒の中に映る景色の広さ（粒の半径の何倍の範囲が映るか）
const GLASS_DROP_RADIUS = 0.8;      // 今の雨粒の絵と同じ大きさ（絵の 1 辺の 0.4 倍の半径）
const GLASS_DROP_SIZE = 1.6;        // 雨粒を描く大きさ（動きの計算の半径の何倍で描くか）
const GLASS_BEAD_AREA = 1800;       // 画面の何 px² ごとに 1 粒置くか（engine.js は 13000）
const GLASS_BEAD_MIN = 40;
const GLASS_BEAD_MAX = 700;
const GLASS_MIST_CELL = 11;         // 霧の粒を置くます目の 1 辺（px）。ます目 1 つに粒 1 つまで
const GLASS_MIST_LENS = 3.0;        // 霧の粒の中に映る景色の広さ（粒の半径の何倍）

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

// ---- 1 枚目: 景色と曇り（画面いっぱい） ----
const SCENERY_VERTEX = `#version 300 es
// 画面いっぱいの三角形 1 枚。vUv は左上が (0, 0)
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
uniform vec2 uTexel;        // 画面の 1px（0〜1）
uniform vec2 uView;         // 画面の大きさ（px）
uniform float uGlassScroll; // 窓の座標の上端（px）。霧の粒をガラスに貼りつけておくため
uniform float uMistCell;
uniform float uMistLens;
uniform vec3 uShine;        // 粒の左上の光の色
uniform vec4 uRim;          // 粒の縁の色
in vec2 vUv;
out vec4 outColor;

// ます目ごとに決まった乱数 3 つ（0〜1）。同じます目なら毎回同じ値になる
vec3 cellRandom(uvec2 cell, uint salt) {
  uint h = cell.x * 1597334677u ^ cell.y * 3812015801u ^ salt * 2654435761u;
  h ^= h >> 16;
  h *= 2246822519u;
  h ^= h >> 13;
  h *= 3266489917u;
  h ^= h >> 16;
  return vec3(float(h & 1023u), float((h >> 10) & 1023u), float((h >> 20) & 1023u)) / 1023.0;
}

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

void main() {
  float fog = texture(uFog, vUv).a;
  vec2 sceneUv = vec2(vUv.x, uSceneTop + vUv.y * uSceneSpan);
  // 曇りが戻りかけの所でも、くっきりした明かりがうっすら透けるように、
  // 「少しぼけた景色」と「曇りきったぼけ」を曇りの濃さで混ぜる（今の雨の重ね方と同じ考え）
  vec3 near = textureLod(uScene, sceneUv, fog * 1.5).rgb;
  vec3 far = blurredScene(sceneUv, uMaxBlur);
  vec3 color = mix(near, far, fog);
  color = mix(color, uHaze.rgb, uHaze.a * fog);

  // 霧の粒: ガラスの座標をます目に分けて、ます目ごとに乱数で粒を 1 つ置く
  vec2 glassPx = vec2(vUv.x * uView.x, vUv.y * uView.y + uGlassScroll);
  vec2 inCells = glassPx / uMistCell;
  uvec2 cell = uvec2(floor(inCells));
  vec3 place = cellRandom(cell, 1u);
  vec3 shape = cellRandom(cell, 2u);
  float radius = mix(0.6, 2.4, shape.x * shape.x);          // px。小さい粒が多い
  float margin = (radius + 0.5) / uMistCell;                 // 粒がます目からはみ出さないように
  vec2 center = mix(vec2(margin), vec2(1.0 - margin), place.xy);
  vec2 fromCenterPx = (fract(inCells) - center) * uMistCell;
  float fromCenter = length(fromCenterPx) / radius;          // 粒の縁が 1
  bool hasDrop = place.z < 0.7;                              // 3 割のます目には粒を置かない
  // 曇りが残っている所だけに出す（拭いた所・流れた跡は、粒ごと取れている）
  float amount = smoothstep(0.5, 0.9, fog) * clamp((1.0 - fromCenter) * radius + 0.5, 0.0, 1.0);
  if (hasDrop && amount > 0.0) {
    // 粒はレンズ: 向こうの景色が逆さに映る
    vec2 lookUv = vUv - fromCenterPx * uMistLens / uView;
    vec3 inside = textureLod(uScene, vec2(lookUv.x, uSceneTop + lookUv.y * uSceneSpan), 1.0).rgb;
    inside = mix(inside, uRim.rgb, uRim.a * smoothstep(0.4, 1.0, fromCenter));
    vec2 fromShine = fromCenterPx / radius - vec2(-0.35, -0.4);
    inside += uShine * smoothstep(0.6, 0.0, length(fromShine));
    color = mix(color, inside, amount);
  }
  outColor = vec4(color, 1.0);
}`;

// ---- 窓の外の景色（RAIN_OUTSIDE の時）: 曇りも霧の粒も無い、くっきりした景色だけ ----
const OUTSIDE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform float uSceneTop;
uniform float uSceneSpan;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 sceneUv = vec2(vUv.x, uSceneTop + vUv.y * uSceneSpan);
  outColor = vec4(textureLod(uScene, sceneUv, 0.0).rgb, 1.0);
}`;

// ---- 2 枚目: 雨粒（粒ごとに四角を 1 つ描いて、中を丸いレンズにする） ----
const DROP_VERTEX = `#version 300 es
in vec2 aCorner;            // 四角の角（-1〜1）
in vec4 aDrop;              // 粒: 画面の x, y（px）・半径（px）・縦の伸び
uniform vec2 uView;         // 画面の大きさ（px）
out vec2 vLocal;            // 粒の中の場所（-1〜1、縁が GLASS_DROP_RADIUS）
out vec2 vCenter;
out float vRadius;
void main() {
  float halfSize = aDrop.z * 1.25;        // 今の雨粒の絵と同じ（1 辺が半径の 2.5 倍）
  vec2 point = aDrop.xy + aCorner * vec2(halfSize, halfSize * aDrop.w);
  vLocal = aCorner;
  vCenter = aDrop.xy;
  vRadius = aDrop.z;
  vec2 clip = point / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const DROP_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform vec2 uView;
uniform float uSceneTop;
uniform float uSceneSpan;
uniform float uLensSpan;
uniform float uDropBlur;
uniform float uDropRadius;
uniform vec3 uShine;        // 左上の光の色
uniform float uRimDark;     // 縁の暗さ（0 で真っ黒、1 で暗くしない）
uniform vec4 uBottom;       // 粒の下側に集まる明るさ（今の雨粒の絵の dropBottom と同じ色）
uniform vec4 uRim;          // 粒の縁の細い線（今の雨粒の絵の dropRim と同じ色）
in vec2 vLocal;
in vec2 vCenter;
in float vRadius;
out vec4 outColor;
void main() {
  vec2 inDrop = vLocal / uDropRadius;     // 粒の縁が 1
  float fromCenter = length(inDrop);
  if (fromCenter > 1.0) {
    discard;
  }
  // レンズ: 粒の中心から離れるほど、反対側の遠くの景色が映る（逆さに、広く）
  vec2 lookPx = vCenter - inDrop * vRadius * uLensSpan;
  vec2 lookUv = lookPx / uView;
  vec2 sceneUv = vec2(lookUv.x, uSceneTop + lookUv.y * uSceneSpan);
  vec3 color = textureLod(uScene, sceneUv, uDropBlur).rgb;
  // 縁は光が曲がりきって届かないので暗い
  float rim = smoothstep(0.55, 1.0, fromCenter);
  color *= mix(1.0, uRimDark, rim);
  // 縁の細い線（1px ほど）。小さい粒でも輪郭が残るように、太さは px で決める
  float fromEdgePx = (1.0 - fromCenter) * vRadius;
  float rimLine = smoothstep(1.2, 0.2, fromEdgePx);
  color = mix(color, uRim.rgb, uRim.a * rimLine);
  // 下側は、上から来た光が粒の中で曲がって集まるので明るい
  float bottom = smoothstep(0.15, 0.9, inDrop.y) * smoothstep(1.0, 0.75, fromCenter);
  color = mix(color, uBottom.rgb, uBottom.a * bottom);
  // 左上に小さな光。小さい粒でも 1px 弱は残す（消えると粒に見えないため）
  vec2 fromShinePx = (inDrop - vec2(-0.38, -0.42)) * vRadius * vec2(1.0, 1.7);
  float shineSize = max(vRadius * 0.3, 0.9);
  color += uShine * smoothstep(shineSize, 0.0, length(fromShinePx));
  // 縁をなめらかに（ぎざぎざを出さない）
  float edge = smoothstep(1.0, 1.0 - 2.0 / max(vRadius, 1.0), fromCenter);
  outColor = vec4(color, edge);
}`;

let glassReady = false;
let sceneryProgram = null;
let dropProgram = null;
let outsideProgram = null;      // 窓の外の景色を描く（RAIN_OUTSIDE の時だけ）
let outsideTexture = null;      // 窓の外の絵（景色＋雨粒）。曇りの所でこれをぼかして読む
let outsideFramebuffer = null;  // outsideTexture に描くための描き先
let outsideWidth = 0;
let outsideHeight = 0;
let sceneTexture = null;
let fogTexture = null;
let dropBuffer = null;
let cornerBuffer = null;
let dropVertexArray = null;
let sceneDirty = true;
let dropData = new Float32Array(4 * 256);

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
  dropProgram = buildProgram(DROP_VERTEX, DROP_FRAGMENT);
  sceneTexture = makeTexture();
  fogTexture = makeTexture();
  if (RAIN_OUTSIDE) {
    outsideProgram = buildProgram(SCENERY_VERTEX, OUTSIDE_FRAGMENT);
    outsideTexture = makeTexture();
    outsideFramebuffer = gl.createFramebuffer();
  }

  // 雨粒の四角: 角 6 つ（三角形 2 枚）は全部の粒で同じ。粒ごとの値は 1 粒 1 回ずつ読む
  dropVertexArray = gl.createVertexArray();
  gl.bindVertexArray(dropVertexArray);
  cornerBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  const cornerPlace = gl.getAttribLocation(dropProgram, 'aCorner');
  gl.enableVertexAttribArray(cornerPlace);
  gl.vertexAttribPointer(cornerPlace, 2, gl.FLOAT, false, 0, 0);
  dropBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
  const dropPlace = gl.getAttribLocation(dropProgram, 'aDrop');
  gl.enableVertexAttribArray(dropPlace);
  gl.vertexAttribPointer(dropPlace, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(dropPlace, 1);
  gl.bindVertexArray(null);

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
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, forestCanvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  sceneDirty = false;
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

// 粒の値を並べる: 画面の x, y・半径・縦の伸び
function collectDrops(scrollTop) {
  if (dropData.length < drops.length * 4) {
    dropData = new Float32Array(drops.length * 8);
  }
  let count = 0;
  for (const drop of drops) {
    const y = drop.y - scrollTop;
    if (y < -20 || y > viewHeight + 20) {
      continue;
    }
    // 止まっている粒も、粒ごとに少しだけ縦長にする（まん丸ばかりだと作り物に見える）
    let stretch = 1 + (drop.wobble % 1) * 0.2;
    if (drop.sliding && drop.pause <= 0) {
      stretch = 1.22;
    }
    dropData[count * 4] = drop.x;
    dropData[count * 4 + 1] = y;
    dropData[count * 4 + 2] = drop.radius * GLASS_DROP_SIZE;
    dropData[count * 4 + 3] = stretch;
    count += 1;
  }
  return count;
}

// 窓の外の絵の大きさを、画面の canvas に合わせる（大きさが変わった時だけ作り直す）
function sizeOutside() {
  if (outsideWidth === glassCanvas.width && outsideHeight === glassCanvas.height) {
    return;
  }
  outsideWidth = glassCanvas.width;
  outsideHeight = glassCanvas.height;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, outsideTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, outsideWidth, outsideHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  // ぼかす時に縮めた写し（mipmap）を読むので、段を混ぜて読む設定にする
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, outsideFramebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, outsideTexture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

// 窓の外のくっきりした景色を描く（曇り・霧の粒なし）
function drawOutsideScene(sceneTop, sceneSpan) {
  gl.disable(gl.BLEND);
  gl.useProgram(outsideProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.uniform1i(gl.getUniformLocation(outsideProgram, 'uScene'), 0);
  gl.uniform1f(gl.getUniformLocation(outsideProgram, 'uSceneTop'), sceneTop);
  gl.uniform1f(gl.getUniformLocation(outsideProgram, 'uSceneSpan'), sceneSpan);
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// 景色と曇り: source の絵を、曇りの濃さに合わせてぼかして白くする。霧の粒（内側の結露）もここで描く
//   source        : 曇りの向こうに見える絵（前の形は景色の絵、RAIN_OUTSIDE の時は窓の外の絵）
//   top, span     : 画面の上端・高さが、source のどこに当たるか（0〜1。下から上へ読む絵は span が負）
//   texelX, texelY: source の 1px（0〜1）
function drawFog(source, top, span, texelX, texelY, scrollTop) {
  gl.disable(gl.BLEND);
  gl.useProgram(sceneryProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, source);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, fogTexture);
  gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uScene'), 0);
  gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uFog'), 1);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uSceneTop'), top);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uSceneSpan'), span);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMaxBlur'), GLASS_MAX_BLUR_LEVEL);
  gl.uniform4fv(gl.getUniformLocation(sceneryProgram, 'uHaze'), parseRgba(scene.haze));
  gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uTexel'), texelX, texelY);
  gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uView'), viewWidth, viewHeight);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uGlassScroll'), scrollTop);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMistCell'), GLASS_MIST_CELL);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMistLens'), GLASS_MIST_LENS);
  const mistShine = parseRgba(scene.dropShine);
  gl.uniform3f(gl.getUniformLocation(sceneryProgram, 'uShine'), mistShine[0] * mistShine[3], mistShine[1] * mistShine[3], mistShine[2] * mistShine[3]);
  gl.uniform4fv(gl.getUniformLocation(sceneryProgram, 'uRim'), parseRgba(scene.dropRim));
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);
}

// 雨粒: 粒ごとに小さなレンズを描く（粒の中には、くっきりした景色が逆さに映る）
function drawDrops(scrollTop, sceneTop, sceneSpan) {
  const count = collectDrops(scrollTop);
  if (count <= 0) {
    return;
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(dropProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.uniform1i(gl.getUniformLocation(dropProgram, 'uScene'), 0);
  gl.uniform2f(gl.getUniformLocation(dropProgram, 'uView'), viewWidth, viewHeight);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uSceneTop'), sceneTop);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uSceneSpan'), sceneSpan);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uLensSpan'), GLASS_LENS_SPAN);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uDropBlur'), GLASS_DROP_BLUR_LEVEL);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uDropRadius'), GLASS_DROP_RADIUS);
  const shine = parseRgba(scene.dropShine);
  gl.uniform3f(gl.getUniformLocation(dropProgram, 'uShine'), shine[0] * shine[3], shine[1] * shine[3], shine[2] * shine[3]);
  let rimDark = 0.55;
  if (scene === SCENE_COLORS.night) {
    rimDark = 0.7;   // 夜は地が暗いので、縁を暗くしすぎると粒が消える
  }
  gl.uniform4fv(gl.getUniformLocation(dropProgram, 'uBottom'), parseRgba(scene.dropBottom));
  gl.uniform4fv(gl.getUniformLocation(dropProgram, 'uRim'), parseRgba(scene.dropRim));
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uRimDark'), rimDark);
  gl.bindVertexArray(dropVertexArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, dropData.subarray(0, count * 4), gl.DYNAMIC_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  gl.bindVertexArray(null);
}

function drawGlass(scrollTop) {
  sizeGlass();
  if (sceneDirty) {
    uploadScene();
  }
  // 曇りの濃さ: engine.js が描いた曇りの canvas の a（拭いた所・流れた跡・戻る曇りが全部入っている）
  drawSceneryFog(scrollTop);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, fogTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fogCanvas);

  const sceneTop = forestOffset() / forestHeight;
  const sceneSpan = viewHeight / forestHeight;

  if (RAIN_OUTSIDE) {
    // 1 枚目（外側）: 景色と雨粒を、窓の外の絵に描く
    sizeOutside();
    gl.bindFramebuffer(gl.FRAMEBUFFER, outsideFramebuffer);
    gl.viewport(0, 0, outsideWidth, outsideHeight);
    drawOutsideScene(sceneTop, sceneSpan);
    drawDrops(scrollTop, sceneTop, sceneSpan);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, outsideTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    // 2 枚目（内側）: 窓の外の絵を曇りでぼかして白くする。
    // 描き先に描いた絵は下から上へ並ぶので、画面の上端は絵の 1、下へ行くほど小さく読む
    gl.viewport(0, 0, glassCanvas.width, glassCanvas.height);
    drawFog(outsideTexture, 1.0, -1.0, 1 / outsideWidth, 1 / outsideHeight, scrollTop);
    return;
  }

  // 前の形: 1 枚目に景色と曇り、2 枚目にその上へ雨粒
  gl.viewport(0, 0, glassCanvas.width, glassCanvas.height);
  drawFog(sceneTexture, sceneTop, sceneSpan, 1 / forestCanvas.width, 1 / forestCanvas.height, scrollTop);
  drawDrops(scrollTop, sceneTop, sceneSpan);
}

// はじめから粒が付いた窓にする（1 粒ずつ増えるのを待たない）。ここで足す粒の音は鳴らさない
function fillBeads() {
  const scrollTop = glassScroll();
  let visible = 0;
  for (const drop of drops) {
    if (!drop.sliding && drop.y > scrollTop && drop.y < scrollTop + viewHeight) {
      visible += 1;
    }
  }
  const missing = beadTarget() - visible;
  if (missing > 0) {
    scatterBeads(missing, scrollTop, viewHeight);
  }
}

// ---- engine.js の「描く」所を差し替える ----
if (gl) {
  try {
    setupGlass();
  } catch (error) {
    console.error('WebGL の試作を止めた:', error);
    gl = null;
  }
}
if (gl && glassReady) {
  // 雨粒の数: 描くのが GPU になって軽くなったので、engine.js の 7〜8 倍まで置く
  beadTarget = function () {
    const count = Math.round(viewWidth * viewHeight / GLASS_BEAD_AREA);
    return Math.max(GLASS_BEAD_MIN, Math.min(GLASS_BEAD_MAX, count));
  };
  // 景色を描き直したら、GPU の絵も送り直す。窓の粒も足りない分を足す
  const originalDrawForest = drawForest;
  drawForest = function () {
    originalDrawForest();
    sceneDirty = true;
    fillBeads();
  };
  fillBeads();
  // 毎コマの描く所: 景色・曇り・雨粒は WebGL、長押しの輪だけ今の canvas
  window.glassTimes = [];   // 確かめ用: 1 コマを描くのにかかった時間（ms）
  drawAll = function () {
    const startedAt = performance.now();
    lastDrawnScroll = window.scrollY;
    const scrollTop = glassScroll();
    moveForest();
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
