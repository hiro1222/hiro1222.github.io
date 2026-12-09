// =========================================================
// 試作: 雨の窓を WebGL で描く（2026-12-08 本人「仕組み借りて試作」）
// =========================================================
// 考え方は BigWings さんの Heartfelt（Shadertoy）から借りた。コードは写していない。
//   ・曇りのぼけ具合 = 絵を何段も縮めた写し（mipmap）のどの段を読むか
//   ・雨粒 = 小さなレンズ。粒の向こうの景色を、逆さに広く映す
//   ・流れた跡 = 曇りが薄くなった所なので、ぼけが小さくなる（RAIN_OUTSIDE が false の時だけ）
// RAIN_OUTSIDE（engine.js）が true の時は、雨はガラスの外側・曇りは内側:
//   雨粒だけを別の絵（雨粒の絵）に描いてから、景色と雨粒の絵を一緒に曇りでぼかして白くする。
//   曇った所では雨粒はぼんやりした影になり、拭いた所でだけ雨粒と景色がくっきり見える。
//   雨粒は景色よりぼかしを弱くして、曇りの向こうにも雨があると分かるようにする
// 雨粒の動き・拭く・音は engine.js のまま。ここは「描く」所だけを差し替える。
// engine.js の後に読む（engine.js の変数と関数をそのまま使う）。

const GLASS_MAX_BLUR_LEVEL = 4.6;   // 曇りきった所のぼけ（mipmap の段。1 段で半分の細かさ）
const GLASS_DROP_BLUR_LEVEL = 0.6;  // 粒の中のぼけ（粒はレンズなので景色がはっきり映る）
const GLASS_LENS_SPAN = 5.0;        // 粒の中に映る景色の広さ（粒の半径の何倍の範囲が映るか）
const GLASS_DROP_SIZE = 1.6;        // 雨粒を描く大きさ（動きの計算の半径の何倍で描くか）
const GLASS_BEAD_AREA = 1800;       // 画面の何 px² ごとに 1 粒置くか（engine.js は 13000）
const GLASS_BEAD_MIN = 40;
const GLASS_BEAD_MAX = 700;
const GLASS_MIST_CELL = 11;         // 霧の粒を置くます目の 1 辺（px）。ます目 1 つに粒 1 つまで
const GLASS_MIST_LENS = 3.0;        // 霧の粒の中に映る景色の広さ（粒の半径の何倍）
const GLASS_MIST_BLEND = 0.45;      // 霧の粒に、まわりの曇りをどれだけ映すか（0 で景色だけ。景色だけだと曇りの中で暗い穴に見える）
const GLASS_DROP_FOG_BLUR = 1.0;    // 曇りきった所での雨粒のぼけ（景色の 4.6 よりずっと弱くして、粒の形をぼんやり残す）
const GLASS_DROP_FOG_SHOW = 1.0;    // 曇りきった所で雨粒をどれだけ残すか（0 で消える、1 で拭いた所と同じ濃さ）
const GLASS_DROP_FOG_HAZE = 0.4;    // 雨粒にかける曇りの白の割合（景色を 1 として。白で粒が消えないように薄くする）
const GLASS_MERGE_STRETCH = 0.3;    // くっついた直後の伸び（半径の何割か）。揺れながら丸に戻る
const GLASS_MERGE_SETTLE = 0.12;    // 揺れが落ち着く速さ（秒。これだけで伸びが 3 分の 1 ほどに）
const GLASS_MERGE_SWING = 25;       // 揺れの速さ（1 秒に何ラジアン。25 で 1 秒に 4 往復ほど）
const GLASS_WET_BEND = 4.0;         // 濡れた筋の縁で景色がずれる量（px。傾き 1 の時）
const GLASS_WET_EDGE = 2.0;         // 筋の縁の光と影の強さ（傾きに掛ける。まん中の平らな所は 0 で、景色がそのまま見える）
const GLASS_WET_SHINE = 0.2;        // 左上を向いた縁の光（流れた道は、細かい粒が無いことで見せる。光は控えめ）
const GLASS_WET_DARK = 0.15;        // 反対の縁の暗さ
// 粒を明るい水に（2026-12-09 Codrops の雨から考え方を借りた。コードは写していない）
const GLASS_DROP_BRIGHT = 1.08;     // 粒の中の明るさ（水のレンズは光を集めるので、まわりより少し明るい）
const GLASS_RIM_WIDTH_PX = 1.6;     // 縁の暗い帯の幅（px）。粒の大きさによらず細く（小さい粒が黒い玉にならないように）
const GLASS_RIM_DARK_DAY = 0.75;    // 縁の暗さ（1 で暗くしない）
const GLASS_RIM_DARK_NIGHT = 0.82;  // 夜は地が暗いので、縁を暗くしすぎると粒が消える
const GLASS_SHADOW_DAY = 0.2;       // 粒の下の薄い影の濃さ（暗いのはここだけ）
const GLASS_SHADOW_NIGHT = 0.3;
const GLASS_SHADOW_SHIFT = 0.22;    // 影を下へずらす量（粒の半径の何倍か）
const GLASS_TALL_BEAD = 0.12;       // 止まっている粒の縦長（大きい粒ほど重さで縦に伸びる。1 に足す）
// 外側の細かい粒（ガラスに貼りついた小さな水滴。流れた粒が通った所だけ無くなる）
const GLASS_FINE_CELL = 5;          // 細かい粒を置くます目の 1 辺（px）。ます目 1 つに粒 1 つまで
const GLASS_FINE_FILL = 0.75;       // 粒を置くます目の割合（流れた道が見えるくらい詰める）
const GLASS_FINE_MIN = 0.6;         // 細かい粒の半径の小さい方（px）
const GLASS_FINE_MAX = 2.0;         // 大きい方（縁のぼかしの 0.5px を足して、ます目の半分 2.5px まで）
const GLASS_FINE_LENS = 3.0;        // 細かい粒の中に映る景色の広さ（粒の半径の何倍）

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

// ます目ごとに決まった乱数 3 つ（0〜1）。同じます目なら毎回同じ値になる（霧の粒と外側の細かい粒で使う）
const CELL_RANDOM_GLSL = `
vec3 cellRandom(uvec2 cell, uint salt) {
  uint h = cell.x * 1597334677u ^ cell.y * 3812015801u ^ salt * 2654435761u;
  h ^= h >> 16;
  h *= 2246822519u;
  h ^= h >> 13;
  h *= 3266489917u;
  h ^= h >> 16;
  return vec3(float(h & 1023u), float((h >> 10) & 1023u), float((h >> 20) & 1023u)) / 1023.0;
}`;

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
uniform float uMistBlend;   // 霧の粒に、まわりの曇りをどれだけ映すか
uniform float uRimDark;     // 縁の暗さ（1 で暗くしない）
uniform sampler2D uDrops;   // 雨粒だけの絵（RAIN_OUTSIDE の時）。色は濃さを掛けた形で入っている
uniform float uUseDrops;    // 1 で雨粒の絵を使う（雨が外側）、0 で使わない（前の形）
uniform vec2 uDropTexel;    // 雨粒の絵の 1px（0〜1）
uniform float uDropFogBlur; // 曇りきった所での雨粒のぼけ
uniform float uDropFogShow; // 曇りきった所で雨粒をどれだけ残すか
uniform float uDropHaze;    // 雨粒にかける曇りの白の割合（景色を 1 として）
uniform sampler2D uWet;     // 外側の濡れた筋の地図（白が乾いた所、黒いほど濡れている）
uniform float uUseWet;      // 1 で濡れた筋を描く
uniform vec2 uWetTexel;     // 筋の地図の 1 マス（0〜1）
uniform float uWetBend;
uniform float uWetEdge;
uniform float uWetShine;
uniform float uWetDark;
uniform float uFineCell;    // 外側の細かい粒を置くます目の 1 辺（px）
uniform float uFineFill;    // 粒を置くます目の割合
uniform vec2 uFineSize;     // 粒の半径の小さい方・大きい方（px）
uniform float uFineLens;    // 粒の中に映る景色の広さ（粒の半径の何倍）
in vec2 vUv;
out vec4 outColor;

${CELL_RANDOM_GLSL}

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

// ぼけた雨粒を読む（景色と同じく、四角く見えないようにまわりの 4 点も混ぜる）
vec4 blurredDrops(vec2 uv, float level) {
  float reach = exp2(level) * 0.6;
  vec2 offset = uDropTexel * reach;
  vec4 sum = textureLod(uDrops, uv, level) * 2.0;
  sum += textureLod(uDrops, uv + vec2( offset.x,  offset.y * 0.5), level);
  sum += textureLod(uDrops, uv + vec2(-offset.x, -offset.y * 0.5), level);
  sum += textureLod(uDrops, uv + vec2( offset.x * 0.5, -offset.y), level);
  sum += textureLod(uDrops, uv + vec2(-offset.x * 0.5,  offset.y), level);
  return sum / 6.0;
}

float wetAt(vec2 uv) {
  return 1.0 - texture(uWet, uv).r;
}

// 細かい粒の色: 粒はレンズで、向こうの景色が逆さに映る。縁は細く暗く、左上に小さな光
vec4 fineColor(vec2 fromCenterPx, float radius, float edge) {
  float fromCenter = length(fromCenterPx) / radius;
  vec2 lookUv = vUv - fromCenterPx * uFineLens / uView;
  vec3 color = textureLod(uScene, vec2(lookUv.x, uSceneTop + lookUv.y * uSceneSpan), 1.0).rgb;
  float fromEdgePx = (1.0 - fromCenter) * radius;
  color *= mix(1.0, uRimDark, smoothstep(min(1.0, radius * 0.35), 0.0, fromEdgePx));
  color = mix(color, uRim.rgb, uRim.a * 0.5 * smoothstep(0.8, 0.1, fromEdgePx));
  // 光は大きい粒ほどはっきり（全部の粒に同じ光を付けると、ほこりのように見える）
  vec2 fromShine = fromCenterPx / radius - vec2(-0.3, -0.35);
  float shine = 0.8 * smoothstep(0.6, 2.0, radius);
  color += uShine * shine * smoothstep(0.55, 0.0, length(fromShine));
  return vec4(color, edge);
}

// 外側の細かい粒（ガラスに貼りついた小さな水滴）: ます目ごとに乱数で 1 粒。色と濃さを返す（無い所は濃さ 0）
// 流れた粒が通った所（濡れた筋）には粒が無く、乾いてくると、ます目ごとにばらばらの時に戻る
vec4 fineDroplet(vec2 glassPx) {
  vec2 inCells = glassPx / uFineCell;
  vec2 baseCell = floor(inCells);
  // 粒はます目の中のどこにでも置く（並んで見えないように）。そのぶん隣のます目の粒がはみ出してくるので、
  // 自分のます目と、近い側の隣 3 つの、合わせて 4 つの粒を調べる（粒の半径はます目の半分まで）
  vec2 toNeighbor = sign(inCells - baseCell - 0.5);
  for (int i = 0; i < 4; i++) {
    vec2 cellCorner = baseCell + vec2(float(i % 2), float(i / 2)) * toNeighbor;
    uvec2 cell = uvec2(cellCorner + 4096.0);   // 画面の左端の隣は -1 になるので、正の数にずらしてから乱数にする
    vec3 place = cellRandom(cell, 7u);
    if (place.z > uFineFill) {
      continue;
    }
    vec3 shape = cellRandom(cell, 8u);
    float radius = mix(uFineSize.x, uFineSize.y, shape.x * shape.x);   // 小さい粒が多い
    vec2 centerPx = (cellCorner + place.xy) * uFineCell;
    vec2 fromCenterPx = glassPx - centerPx;
    float fromCenter = length(fromCenterPx) / radius;                  // 粒の縁が 1
    float edge = clamp((1.0 - fromCenter) * radius + 0.5, 0.0, 1.0);
    if (edge <= 0.0) {
      continue;
    }
    if (uUseWet > 0.5) {
      vec2 centerUv = vec2(centerPx.x / uView.x, (centerPx.y - uGlassScroll) / uView.y);
      float comeBack = mix(0.05, 0.45, shape.z);
      if (wetAt(centerUv) > comeBack) {
        continue;
      }
    }
    return fineColor(fromCenterPx, radius, edge);
  }
  return vec4(0.0);
}

void main() {
  float fog = texture(uFog, vUv).a;
  // 外側の濡れた筋: 水の膜は平らな所では透明で、縁だけ弱いレンズになる（景色が少しずれて、左上を向いた縁が光る）
  vec2 bendUv = vec2(0.0);
  float wetLight = 0.0;
  if (uUseWet > 0.5) {
    // 濡れ具合の傾き（右へ・下へ）。筋の縁ほど大きく、まん中の平らな所は 0
    float left = wetAt(vUv - vec2(uWetTexel.x, 0.0));
    float right = wetAt(vUv + vec2(uWetTexel.x, 0.0));
    float up = wetAt(vUv - vec2(0.0, uWetTexel.y));
    float down = wetAt(vUv + vec2(0.0, uWetTexel.y));
    vec2 slope = vec2(right - left, down - up);
    bendUv = slope * uWetBend / uView;
    wetLight = dot(slope, vec2(0.7071, 0.7071)) * uWetEdge;
  }
  vec2 viewUv = vUv + bendUv;
  vec2 sceneUv = vec2(viewUv.x, uSceneTop + viewUv.y * uSceneSpan);
  // 曇りが戻りかけの所でも、くっきりした明かりがうっすら透けるように、
  // 「少しぼけた景色」と「曇りきったぼけ」を曇りの濃さで混ぜる（今の雨の重ね方と同じ考え）
  vec3 near = textureLod(uScene, sceneUv, fog * 1.5).rgb;
  vec3 far = blurredScene(sceneUv, uMaxBlur);
  vec3 color = mix(near, far, fog);
  // 筋の光と影は外側にあるので、曇りが濃いほど見えなくなる（ずれの方は、曇りのぼけで自然に消える）
  float wetSeen = 1.0 - fog;
  color += uShine * clamp(wetLight, 0.0, 1.0) * uWetShine * wetSeen;
  color *= 1.0 - clamp(-wetLight, 0.0, 1.0) * uWetDark * wetSeen;
  // 霧の粒・外側の細かい粒を置くための、ガラスの座標（px）
  vec2 glassPx = vec2(vUv.x * uView.x, vUv.y * uView.y + uGlassScroll);
  // 雨が外側の時: 景色の上に雨粒を重ねてから曇りの白をかける（雨粒も曇りの向こう側）
  if (uUseDrops > 0.5) {
    // 外側の細かい粒は小さいので、曇りの向こうでは見えない（曇りが濃いほど消す。消えきる所では調べもしない）
    if (fog < 0.7) {
      vec4 fine = fineDroplet(glassPx);
      color = mix(color, fine.rgb, fine.a * (1.0 - smoothstep(0.2, 0.7, fog)));
    }
    vec2 dropUv = vec2(vUv.x, 1.0 - vUv.y);   // 描き先に描いた絵は下から上へ並ぶので、上下を逆に読む
    vec4 dropNear = textureLod(uDrops, dropUv, fog * 1.5);
    vec4 dropFar = blurredDrops(dropUv, uDropFogBlur);
    vec4 drop = mix(dropNear, dropFar, fog) * mix(1.0, uDropFogShow, fog);
    // 景色には曇りの白をそのままかけ、雨粒には薄くかける（雨粒の色は濃さを掛けた形なので、白も濃さを掛けて混ぜる）
    vec3 hazedScene = mix(color, uHaze.rgb, uHaze.a * fog);
    vec3 hazedDrop = mix(drop.rgb, uHaze.rgb * drop.a, uHaze.a * fog * uDropHaze);
    color = hazedScene * (1.0 - drop.a) + hazedDrop;
  } else {
    color = mix(color, uHaze.rgb, uHaze.a * fog);
  }

  // 霧の粒: ガラスの座標をます目に分けて、ます目ごとに乱数で粒を 1 つ置く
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
    // まわりの曇りも少し映す（景色だけだと、曇りの中で暗い穴に見える）
    inside = mix(inside, color, uMistBlend);
    // 縁は細く暗く（暗い帯は 1px まで、小さい粒は半径の 3 分の 1 まで）
    float fromEdgePx = (1.0 - fromCenter) * radius;
    inside *= mix(1.0, uRimDark, smoothstep(min(1.0, radius * 0.35), 0.0, fromEdgePx));
    inside = mix(inside, uRim.rgb, uRim.a * 0.5 * smoothstep(0.8, 0.1, fromEdgePx));
    vec2 fromShine = fromCenterPx / radius - vec2(-0.35, -0.4);
    inside += uShine * smoothstep(0.6, 0.0, length(fromShine));
    color = mix(color, inside, amount);
  }
  outColor = vec4(color, 1.0);
}`;

// ---- 2 枚目: 雨粒（粒ごとに四角を 1 つ描いて、中をレンズにする） ----
// 止まっている粒は、重さで下が少しふくらみ、輪郭もわずかにいびつ。流れる粒は、頭が丸くて上に細い尾を引く
const DROP_VERTEX = `#version 300 es
in vec2 aCorner;            // 四角の角（-1〜1）
in vec4 aDrop;              // 粒: 画面の x, y（px）・半径（px）・尾の長さ（半径の何倍か。止まっている粒は 0）
in vec4 aShape;             // 形: いびつさの向き・いびつさの強さ・下ぶくれ・縦長（1 で丸、1.3 で縦が 1.3 倍）
in vec2 aMerge;             // くっついた直後: つながった向き（ラジアン）・伸び（負の時は縮む）
uniform vec2 uView;         // 画面の大きさ（px）
uniform float uShadowShift; // 粒の下の影をずらす量（半径を 1 とした値）
out vec2 vOffset;           // 粒の頭の中心からのずれ（半径を 1 とした値。画面と同じく下が +）
out vec2 vCenter;
out float vRadius;
out float vTail;
out vec4 vShape;
out vec2 vMerge;
void main() {
  float margin = 1.3 * (1.0 + abs(aMerge.y));   // 下ぶくれ・いびつさ・くっついた伸びでふくらむ分、四角は粒より少し大きく
  float tall = aShape.w;
  float top = -(margin + aDrop.w) * tall;        // 尾の分だけ上へ伸ばす（縦長の分も）
  float bottom = margin * tall + uShadowShift;   // 下は影の分も
  float x = aCorner.x * margin;
  float y = mix(top, bottom, aCorner.y * 0.5 + 0.5);
  vOffset = vec2(x, y);
  vCenter = aDrop.xy;
  vRadius = aDrop.z;
  vTail = aDrop.w;
  vShape = aShape;
  vMerge = aMerge;
  vec2 point = aDrop.xy + vOffset * aDrop.z;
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
uniform float uBright;      // 粒の中の明るさ
uniform vec3 uShine;        // 左上の光の色
uniform float uRimDark;     // 縁の暗さ（0 で真っ黒、1 で暗くしない）
uniform float uRimWidthPx;  // 縁の暗い帯の幅（px）
uniform vec4 uBottom;       // 粒の下側に集まる明るさ（今の雨粒の絵の dropBottom と同じ色）
uniform vec4 uRim;          // 粒の縁の細い線（今の雨粒の絵の dropRim と同じ色）
uniform float uShadow;      // 粒の下の薄い影の濃さ
uniform float uShadowShift; // 影を下へずらす量（半径を 1 とした値）
in vec2 vOffset;
in vec2 vCenter;
in float vRadius;
in float vTail;
in vec4 vShape;
in vec2 vMerge;
out vec4 outColor;

// 2 つの形をなめらかにつなぐ（k が大きいほど、つなぎ目がなだらかで太くなる）
float smoothJoin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// 四角の中の場所を、まん丸の粒の中の場所へ戻す（くっついた伸び・縦長・下ぶくれ・いびつさをほどく）
vec2 toRound(vec2 p) {
  // くっついた直後: つながった向きに伸び、横は少し細る（伸びが負の時は逆）
  if (abs(vMerge.y) > 0.001) {
    vec2 axis = vec2(cos(vMerge.x), sin(vMerge.x));
    float along = dot(p, axis);
    vec2 side = p - axis * along;
    p = axis * (along / (1.0 + vMerge.y)) + side * (1.0 + vMerge.y * 0.5);
  }
  // 縦長: 縦を縮めて読むと、粒は縦に伸びて見える
  p.y /= vShape.w;
  // 下ぶくれ: 上半分は縮め、下半分は伸ばす
  if (p.y < 0.0) {
    p.y *= 1.0 + vShape.z;
  } else {
    p.y *= 1.0 - vShape.z * 0.5;
  }
  // いびつさ: 向きによって輪郭の半径を少しだけ変える
  float angle = atan(p.y, p.x);
  float outline = 1.0 + vShape.y * (0.6 * sin(2.0 * angle + vShape.x) + 0.4 * sin(3.0 * angle + 2.0 * vShape.x));
  return p / outline;
}

// 粒の縁までの距離（半径を 1 とした値で、粒の中は負）。尾がある時は頭と尾をなめらかにつなぐ。
// レンズに要る値も一緒に返す: レンズの中心（頭なら頭の中心、尾なら尾の芯）・そこでの粒の半分の幅・レンズの中の場所（縁で長さ 1）
float dropShape(vec2 q, out vec2 lensCenter, out float lensWidth, out vec2 inDrop) {
  float headDistance = length(q) - 1.0;
  lensCenter = vec2(0.0);
  lensWidth = 1.0;
  inDrop = q;
  if (vTail <= 0.01) {
    return headDistance;
  }
  // 尾: 頭の中心から上へ vTail の長さ。上へ行くほど細くなる
  float along = clamp(-q.y / vTail, 0.0, 1.0);
  float tailWidth = mix(0.5, 0.12, sqrt(along));
  vec2 tailAxis = vec2(0.0, -along * vTail);
  float tailDistance = length(q - tailAxis) - tailWidth;
  // 尾の側にいるほど、レンズは尾の芯と幅で考える
  float inTail = smoothstep(-0.15, 0.15, headDistance - tailDistance);
  lensCenter = mix(vec2(0.0), tailAxis, inTail);
  lensWidth = mix(1.0, tailWidth, inTail);
  inDrop = mix(q, (q - tailAxis) / tailWidth, inTail);
  return smoothJoin(headDistance, tailDistance, 0.35);
}

void main() {
  vec2 q = toRound(vOffset);
  vec2 lensCenter;
  float lensWidth;
  vec2 inDrop;
  float fromEdgePx = -dropShape(q, lensCenter, lensWidth, inDrop) * vRadius;   // 縁から中へ何 px 入った所か

  // 粒の下の薄い影: 粒を少し下へずらした形の中（上から来た光を粒がさえぎった所）
  vec2 unusedCenter;
  float unusedWidth;
  vec2 unusedInDrop;
  vec2 shadowQ = toRound(vOffset - vec2(0.0, uShadowShift));
  float shadowPx = -dropShape(shadowQ, unusedCenter, unusedWidth, unusedInDrop) * vRadius;
  float shadow = uShadow * smoothstep(0.0, 1.5, shadowPx);
  if (fromEdgePx <= 0.0 && shadow <= 0.0) {
    discard;
  }

  float fromCenter = clamp(length(inDrop), 0.0, 1.0);
  // レンズ: 中心から離れるほど、反対側の遠くの景色が映る（逆さに、広く）
  vec2 lookPx = vCenter + lensCenter * vRadius - inDrop * lensWidth * vRadius * uLensSpan;
  vec2 lookUv = lookPx / uView;
  vec2 sceneUv = vec2(lookUv.x, uSceneTop + lookUv.y * uSceneSpan);
  vec3 color = textureLod(uScene, sceneUv, uDropBlur).rgb * uBright;
  // 縁は光が曲がりきって届かないので暗い。暗い帯は px で細く（小さい粒は半径の 3 分の 1 まで）
  float rimWidth = min(uRimWidthPx, vRadius * 0.35);
  float rim = smoothstep(rimWidth, 0.0, fromEdgePx);
  color *= mix(1.0, uRimDark, rim);
  // 縁の細い線（1px ほど）。小さい粒でも輪郭が残るように、太さは px で決める
  float rimLine = smoothstep(1.0, 0.2, fromEdgePx);
  color = mix(color, uRim.rgb, uRim.a * 0.6 * rimLine);
  // 下側は、上から来た光が粒の中で曲がって集まるので明るい
  float bottom = smoothstep(0.15, 0.9, inDrop.y) * smoothstep(1.0, 0.75, fromCenter);
  color = mix(color, uBottom.rgb, uBottom.a * bottom);
  // 左上に小さな光（頭だけ）。小さい粒でも 1px 弱は残す（消えると粒に見えないため）
  vec2 fromShinePx = (q - vec2(-0.38, -0.42)) * vRadius * vec2(1.0, 1.7);
  float shineSize = max(vRadius * 0.3, 0.9);
  color += uShine * smoothstep(shineSize, 0.0, length(fromShinePx));

  // 粒を影の上に重ねる。縁はなめらかに（ぎざぎざを出さない）
  float body = smoothstep(0.0, 2.0, fromEdgePx);
  float alpha = body + shadow * (1.0 - body);
  outColor = vec4(color * body / max(alpha, 0.001), alpha);
}`;

let glassReady = false;
let sceneryProgram = null;
let dropProgram = null;
let wetTexture = null;            // 外側の濡れた筋（RAIN_OUTSIDE の時だけ）
const wetCanvas = document.createElement('canvas');   // 濡れた筋の地図のうち、今見えている所の写し
const wetCanvasContext = wetCanvas.getContext('2d');
let wetUploadedScroll = -1;
let dropLayerTexture = null;      // 雨粒だけの絵（RAIN_OUTSIDE の時だけ）
let dropLayerFramebuffer = null;  // dropLayerTexture に描くための描き先
let dropLayerWidth = 0;
let dropLayerHeight = 0;
let sceneTexture = null;
let fogTexture = null;
let dropBuffer = null;
let cornerBuffer = null;
let dropVertexArray = null;
let sceneDirty = true;
let dropData = new Float32Array(8 * 256);
const DROP_FLOATS = 10;           // 1 粒の値の数（x, y, 半径, 尾の長さ, いびつさの向き, いびつさの強さ, 下ぶくれ, 空き, くっついた向き, 伸び）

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
    dropLayerTexture = makeTexture();
    dropLayerFramebuffer = gl.createFramebuffer();
    wetTexture = makeTexture();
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
  // 1 粒 10 個の値を並べた中から、前の 4 つを aDrop、次の 4 つを aShape、最後の 2 つを aMerge として読む
  const stride = DROP_FLOATS * 4;
  const dropPlace = gl.getAttribLocation(dropProgram, 'aDrop');
  gl.enableVertexAttribArray(dropPlace);
  gl.vertexAttribPointer(dropPlace, 4, gl.FLOAT, false, stride, 0);
  gl.vertexAttribDivisor(dropPlace, 1);
  const shapePlace = gl.getAttribLocation(dropProgram, 'aShape');
  gl.enableVertexAttribArray(shapePlace);
  gl.vertexAttribPointer(shapePlace, 4, gl.FLOAT, false, stride, 16);
  gl.vertexAttribDivisor(shapePlace, 1);
  const mergePlace = gl.getAttribLocation(dropProgram, 'aMerge');
  gl.enableVertexAttribArray(mergePlace);
  gl.vertexAttribPointer(mergePlace, 2, gl.FLOAT, false, stride, 32);
  gl.vertexAttribDivisor(mergePlace, 1);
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

// 粒の値を並べる: 画面の x, y・半径・尾の長さ・形（いびつさの向きと強さ・下ぶくれ）・くっついた直後の伸び
function collectDrops(scrollTop) {
  if (dropData.length < drops.length * DROP_FLOATS) {
    dropData = new Float32Array(drops.length * DROP_FLOATS * 2);
  }
  let count = 0;
  for (const drop of drops) {
    const y = drop.y - scrollTop;
    if (y < -40 || y > viewHeight + 20) {
      continue;
    }
    // 尾の長さ: 速く流れるほど長く、止まっている間は短い首だけ。急に変わらないように少しずつ寄せる
    let tailTarget = 0;
    if (drop.sliding) {
      const topSpeed = 70 + drop.radius * 16;
      tailTarget = 0.5;
      if (drop.pause <= 0) {
        tailTarget = 0.9 + 1.6 * Math.min(1, drop.speed / topSpeed);
      }
    }
    if (drop.tailShown === undefined) {
      drop.tailShown = tailTarget;
    }
    drop.tailShown += (tailTarget - drop.tailShown) * 0.2;
    // 大きさと縦長: 流れる粒は大きく縦長に見せる。止まっている粒は、大きいほど重さで少し縦に伸びる。
    // 流れ始め・止まった時に急に変わらないように、少しずつ寄せる
    let lookTarget = 1;
    let tallTarget = 1 + GLASS_TALL_BEAD * Math.min(1, drop.radius / SLIDE_RADIUS);
    if (drop.sliding) {
      lookTarget = SLIDE_LOOK;
      tallTarget = SLIDE_TALL;
    }
    if (drop.lookShown === undefined) {
      drop.lookShown = lookTarget;
      drop.tallShown = tallTarget;
    }
    drop.lookShown += (lookTarget - drop.lookShown) * 0.15;
    drop.tallShown += (tallTarget - drop.tallShown) * 0.15;
    // 形は粒ごとに決まった値（wobble は 0〜10 の乱数で、粒ができた時に決まっている）
    const seed = drop.wobble;
    let roughness = 0.03 + 0.05 * ((seed * 3.7) % 1);
    let sag = (0.06 + 0.06 * ((seed * 1.3) % 1)) * Math.min(1, Math.max(0.5, drop.radius / SLIDE_RADIUS));
    if (drop.sliding) {
      roughness = 0.015;
      sag = 0.1;
    }
    // くっついた直後の伸び: はじめはつながった向きに伸び、揺れながら小さくなる
    let mergeStretch = 0;
    if (drop.mergeAge !== undefined) {
      const age = drop.mergeAge;
      mergeStretch = GLASS_MERGE_STRETCH * Math.exp(-age / GLASS_MERGE_SETTLE) * Math.cos(age * GLASS_MERGE_SWING);
    }
    const at = count * DROP_FLOATS;
    dropData[at] = drop.x;
    dropData[at + 1] = y;
    dropData[at + 2] = drop.radius * GLASS_DROP_SIZE * drop.lookShown;   // 見える粒の半径（px）
    dropData[at + 3] = drop.tailShown;
    dropData[at + 4] = seed;
    dropData[at + 5] = roughness;
    dropData[at + 6] = sag;
    dropData[at + 7] = drop.tallShown;
    dropData[at + 8] = drop.mergeAngle || 0;
    dropData[at + 9] = mergeStretch;
    count += 1;
  }
  return count;
}

// 雨粒の絵の大きさを、画面の canvas に合わせる（大きさが変わった時だけ作り直す）
function sizeDropLayer() {
  if (dropLayerWidth === glassCanvas.width && dropLayerHeight === glassCanvas.height) {
    return;
  }
  dropLayerWidth = glassCanvas.width;
  dropLayerHeight = glassCanvas.height;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, dropLayerTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, dropLayerWidth, dropLayerHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  // ぼかす時に縮めた写し（mipmap）を読むので、段を混ぜて読む設定にする
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, dropLayerFramebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dropLayerTexture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

// 濡れた筋の地図のうち今見えている所を写して GPU へ送る（変わった時・動いた時だけ）
function uploadWet(scrollTop) {
  const width = Math.max(1, wetMap.width);
  const height = Math.max(1, Math.ceil(viewHeight * sceneryMapScale));
  if (wetCanvas.width !== width || wetCanvas.height !== height) {
    wetCanvas.width = width;
    wetCanvas.height = height;
    wetChanged = true;
  }
  if (!wetChanged && scrollTop === wetUploadedScroll) {
    return;
  }
  wetCanvasContext.fillStyle = '#FFFFFF';
  wetCanvasContext.fillRect(0, 0, width, height);
  drawSlice(
    wetCanvasContext, wetMap,
    0, scrollTop * sceneryMapScale, wetMap.width, viewHeight * sceneryMapScale,
    0, 0, width, height
  );
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, wetTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wetCanvas);
  gl.activeTexture(gl.TEXTURE0);
  wetChanged = false;
  wetUploadedScroll = scrollTop;
}

// 景色と曇り（画面いっぱい）。withDrops が true の時は、雨粒の絵も一緒に曇りでぼかす
function drawFog(sceneTop, sceneSpan, scrollTop, withDrops) {
  gl.disable(gl.BLEND);
  gl.useProgram(sceneryProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, fogTexture);
  gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uScene'), 0);
  gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uFog'), 1);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uSceneTop'), sceneTop);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uSceneSpan'), sceneSpan);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMaxBlur'), GLASS_MAX_BLUR_LEVEL);
  gl.uniform4fv(gl.getUniformLocation(sceneryProgram, 'uHaze'), parseRgba(scene.haze));
  gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uTexel'), 1 / forestCanvas.width, 1 / forestCanvas.height);
  gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uView'), viewWidth, viewHeight);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uGlassScroll'), scrollTop);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMistCell'), GLASS_MIST_CELL);
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMistLens'), GLASS_MIST_LENS);
  const mistShine = parseRgba(scene.dropShine);
  gl.uniform3f(gl.getUniformLocation(sceneryProgram, 'uShine'), mistShine[0] * mistShine[3], mistShine[1] * mistShine[3], mistShine[2] * mistShine[3]);
  gl.uniform4fv(gl.getUniformLocation(sceneryProgram, 'uRim'), parseRgba(scene.dropRim));
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uMistBlend'), GLASS_MIST_BLEND);
  let mistRimDark = GLASS_RIM_DARK_DAY;
  if (scene === SCENE_COLORS.night) {
    mistRimDark = GLASS_RIM_DARK_NIGHT;
  }
  gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uRimDark'), mistRimDark);
  if (withDrops) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, dropLayerTexture);
    gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uDrops'), 2);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uUseDrops'), 1);
    gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uDropTexel'), 1 / dropLayerWidth, 1 / dropLayerHeight);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uDropFogBlur'), GLASS_DROP_FOG_BLUR);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uDropFogShow'), GLASS_DROP_FOG_SHOW);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uDropHaze'), GLASS_DROP_FOG_HAZE);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uFineCell'), GLASS_FINE_CELL);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uFineFill'), GLASS_FINE_FILL);
    gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uFineSize'), GLASS_FINE_MIN, GLASS_FINE_MAX);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uFineLens'), GLASS_FINE_LENS);
  } else {
    gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uDrops'), 0);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uUseDrops'), 0);
  }
  // 濡れた筋（残っている間だけ）
  const useWet = RAIN_OUTSIDE && performance.now() < wetDryUntil;
  if (useWet) {
    uploadWet(scrollTop);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, wetTexture);
    gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uWet'), 3);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uUseWet'), 1);
    gl.uniform2f(gl.getUniformLocation(sceneryProgram, 'uWetTexel'), 1 / wetCanvas.width, 1 / wetCanvas.height);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uWetBend'), GLASS_WET_BEND);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uWetEdge'), GLASS_WET_EDGE);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uWetShine'), GLASS_WET_SHINE);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uWetDark'), GLASS_WET_DARK);
  } else {
    gl.uniform1i(gl.getUniformLocation(sceneryProgram, 'uWet'), 0);
    gl.uniform1f(gl.getUniformLocation(sceneryProgram, 'uUseWet'), 0);
  }
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  // 雨粒の絵は次のコマで描き先になるので、読む所から外しておく
  if (withDrops) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  gl.activeTexture(gl.TEXTURE0);
}

// 雨粒: 粒ごとに小さなレンズを描く（粒の中には、くっきりした景色が逆さに映る）
//   intoLayer が true の時は、透明な雨粒の絵に描く（色に濃さを掛けた形で残す）
function drawDrops(scrollTop, sceneTop, sceneSpan, intoLayer) {
  const count = collectDrops(scrollTop);
  if (count <= 0) {
    return;
  }
  gl.enable(gl.BLEND);
  if (intoLayer) {
    // 色は「粒の色 × 濃さ」で足し、濃さは重なるほど 1 に近づける（ぼかしても縁が黒くならない）
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  } else {
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  gl.useProgram(dropProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.uniform1i(gl.getUniformLocation(dropProgram, 'uScene'), 0);
  gl.uniform2f(gl.getUniformLocation(dropProgram, 'uView'), viewWidth, viewHeight);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uSceneTop'), sceneTop);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uSceneSpan'), sceneSpan);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uLensSpan'), GLASS_LENS_SPAN);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uDropBlur'), GLASS_DROP_BLUR_LEVEL);
  const shine = parseRgba(scene.dropShine);
  gl.uniform3f(gl.getUniformLocation(dropProgram, 'uShine'), shine[0] * shine[3], shine[1] * shine[3], shine[2] * shine[3]);
  let rimDark = GLASS_RIM_DARK_DAY;
  let shadow = GLASS_SHADOW_DAY;
  if (scene === SCENE_COLORS.night) {
    rimDark = GLASS_RIM_DARK_NIGHT;
    shadow = GLASS_SHADOW_NIGHT;
  }
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uBright'), GLASS_DROP_BRIGHT);
  gl.uniform4fv(gl.getUniformLocation(dropProgram, 'uBottom'), parseRgba(scene.dropBottom));
  gl.uniform4fv(gl.getUniformLocation(dropProgram, 'uRim'), parseRgba(scene.dropRim));
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uRimDark'), rimDark);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uRimWidthPx'), GLASS_RIM_WIDTH_PX);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uShadow'), shadow);
  gl.uniform1f(gl.getUniformLocation(dropProgram, 'uShadowShift'), GLASS_SHADOW_SHIFT);
  gl.bindVertexArray(dropVertexArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, dropData.subarray(0, count * DROP_FLOATS), gl.DYNAMIC_DRAW);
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
    // 1 枚目: 雨粒だけを、透明な雨粒の絵に描く（窓の外側の雨）
    sizeDropLayer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, dropLayerFramebuffer);
    gl.viewport(0, 0, dropLayerWidth, dropLayerHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawDrops(scrollTop, sceneTop, sceneSpan, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, dropLayerTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    // 2 枚目: 景色と雨粒の絵を、内側の曇りでぼかして白くする（霧の粒もここ）
    gl.viewport(0, 0, glassCanvas.width, glassCanvas.height);
    drawFog(sceneTop, sceneSpan, scrollTop, true);
    return;
  }

  // 前の形: 1 枚目に景色と曇り、2 枚目にその上へ雨粒
  gl.viewport(0, 0, glassCanvas.width, glassCanvas.height);
  drawFog(sceneTop, sceneSpan, scrollTop, false);
  drawDrops(scrollTop, sceneTop, sceneSpan, false);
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
