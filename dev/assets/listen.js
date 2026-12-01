/* 動画を見ながら、音の前と後を聞き比べる枠。window.ListenView(枠) で動き出し、返ってきた物の destroy() で止まる
 * 枠の書き方（例は index.html のホーム）：
 *   <div class="lv" data-before="前の音.mp3" data-after="後の音.mp3">
 *     動画は音なしの <video class="lv-video">、文は <ol class="lv-notes"> の <li data-from="秒" data-to="秒">（その間だけ出る）
 * ・2 つの音は同じ時刻でいっしょに鳴らしておいて、聞く方の音量だけを上げる。だから替えても映像も音も途切れない
 * ・音の時刻は動画に合わせる。ずれたら音の方を鳴らし直す */
window.ListenView = function(root){
  var video = root.querySelector('.lv-video');
  var bigPlay = root.querySelector('.lv-big');      //動画の真ん中の ▶
  var playBtn = root.querySelector('.lv-play');
  var wave = root.querySelector('.lv-wave');
  var swBtns = [].slice.call(root.querySelectorAll('.lv-sw button'));
  var notes = [].slice.call(root.querySelectorAll('.lv-notes li'));
  var AC = window.AudioContext || window.webkitAudioContext;

  var FADE = .03;        //切り替え・鳴らし始めの、音量の移り変わり（秒）
  var DRIFT_MAX = .12;   //これ以上ずれたら音を鳴らし直す（秒）
  var BARS = 72;         //波形の棒の数

  var mode = 'after';                       //今聞いている方
  var buffers = {before: null, after: null};
  var peaks = {before: null, after: null};  //波形の棒の高さ（0〜1）
  var shown = [];                           //いま描いている棒の高さ（替えた時になめらかに移す）
  var loading = null, ac = null, playing = null;
  var want = false;     //再生したい状態か
  var raf = 0, dead = false;
  var listening = [];
  function listen(target, type, fn, o){
    target.addEventListener(type, fn, o);
    listening.push([target, type, fn, o]);
  }

  // ---------- 音を読む ----------
  function decode(url){
    return fetch(url).then(function(r){
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.arrayBuffer();
    }).then(function(data){
      //鳴らす前（押される前）でも波形を出せるように、音を出さない方で開く
      var off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 48000);
      return new Promise(function(ok, ng){ off.decodeAudioData(data, ok, ng); });
    });
  }
  function load(){
    if (loading) return loading;
    loading = Promise.all([decode(root.getAttribute('data-before')), decode(root.getAttribute('data-after'))]).then(function(b){
      buffers.before = b[0];
      buffers.after = b[1];
      makePeaks();
      draw();
    });
    loading.catch(function(){ loading = null; root.classList.add('is-error'); });
    return loading;
  }
  //波形の棒：区切りごとの一番大きい所。前と後は同じ物差しで描く（音量の違いも見えるように）
  function makePeaks(){
    var top = 0;
    ['before', 'after'].forEach(function(k){
      var b = buffers[k], out = [];
      for (var i = 0; i < BARS; i++){
        var from = Math.floor(b.length * i / BARS), to = Math.floor(b.length * (i + 1) / BARS), m = 0;
        for (var c = 0; c < b.numberOfChannels; c++){
          var d = b.getChannelData(c);
          for (var n = from; n < to; n++) m = Math.max(m, Math.abs(d[n]));
        }
        out.push(m);
        top = Math.max(top, m);
      }
      peaks[k] = out;
    });
    //小さい音も見えるように、1/2 乗で持ち上げる
    ['before', 'after'].forEach(function(k){
      peaks[k] = peaks[k].map(function(v){ return Math.sqrt(v / (top || 1)); });
    });
    shown = peaks[mode].slice();
  }

  // ---------- 鳴らす ----------
  function startSound(){
    stopSound();
    var late = Math.min(.3, ac.outputLatency || 0);   //イヤホンまでの遅れの分だけ、先の所から鳴らす
    var at = video.currentTime + late, now = ac.currentTime + .01;
    var out = ac.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(1, now + FADE);
    out.connect(ac.destination);
    playing = {out: out, late: late, at: at, t0: now, src: {}, gain: {}};
    ['before', 'after'].forEach(function(k){
      var s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = buffers[k];
      g.gain.value = k === mode ? 1 : 0;
      s.connect(g);
      g.connect(out);
      s.start(now, Math.min(at, buffers[k].duration));
      playing.src[k] = s;
      playing.gain[k] = g;
    });
  }
  function stopSound(){
    if (!playing) return;
    var p = playing, t = ac.currentTime;
    playing = null;
    p.out.gain.cancelScheduledValues(t);
    p.out.gain.setTargetAtTime(0, t, FADE / 3);
    p.src.before.stop(t + FADE * 3);
    p.src.after.stop(t + FADE * 3);
  }
  //音が動画からどれだけずれているか（秒）
  function drift(){
    return Math.abs(playing.at + (ac.currentTime - playing.t0) - playing.late - video.currentTime);
  }

  function setMode(m){
    if (m === mode) return;
    mode = m;
    swBtns.forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-mode') === m ? 'true' : 'false'); });
    if (playing){
      ['before', 'after'].forEach(function(k){
        playing.gain[k].gain.setTargetAtTime(k === mode ? 1 : 0, ac.currentTime, FADE / 3);
      });
    }
    kick();
  }

  // ---------- 再生・止める ----------
  function play(){
    if (want || !AC) return;
    want = true;
    if (!ac){
      //消音スイッチが入った iPhone でも鳴るように
      try{ if (navigator.audioSession) navigator.audioSession.type = 'playback'; }catch(e){}
      ac = new AC();
    }
    if (ac.state !== 'running') ac.resume();
    root.classList.add('is-started', 'is-playing');
    setLabel();
    var started = video.play();
    if (started && started.catch) started.catch(function(){ if (want && video.paused && !video.ended) pause(); });
    load().then(kick, pause);
    kick();
  }
  function pause(){
    want = false;
    video.pause();
    stopSound();
    root.classList.remove('is-playing');
    setLabel();
    if (ac && ac.state === 'running') setTimeout(function(){ if (!want && !dead) ac.suspend(); }, 300);
    draw();
  }
  function toggle(){
    if (want) pause(); else play();
  }
  function setLabel(){
    playBtn.setAttribute('aria-label', want ? '止める' : '再生');
    bigPlay.hidden = want;
  }
  //終わったら頭から。音も頭で鳴らし直す
  function again(){
    if (!want) return;
    stopSound();
    video.currentTime = 0;
    video.play();
  }

  // ---------- 1 コマごと ----------
  function hiddenBehind(){
    var c = document.documentElement.classList;
    return c.contains('wv-open') || c.contains('dlg-open') || document.hidden;
  }
  function tick(){
    raf = 0;
    if (dead) return;
    if (want && hiddenBehind()){ pause(); return; }
    if (want && buffers.after && ac.state === 'running'){
      //動画が進んでいる間だけ鳴らす。読み込み待ちや飛ばしている間は止める
      var moving = !video.paused && !video.seeking && !video.ended && video.readyState >= 3;
      if (!moving) stopSound();
      else if (!playing || drift() > DRIFT_MAX) startSound();
    }
    var still = ease();
    draw();
    if (want || !still) kick();
  }
  function kick(){
    if (!raf && !dead) raf = requestAnimationFrame(tick);
  }
  //波形を、今聞いている方の形へ少しずつ移す。移り終わったら true
  function ease(){
    var p = peaks[mode], done = true;
    if (!p) return true;
    for (var i = 0; i < BARS; i++){
      var d = p[i] - shown[i];
      if (Math.abs(d) > .004){ shown[i] += d * .25; done = false; }
      else shown[i] = p[i];
    }
    return done;
  }

  // ---------- 描く ----------
  function duration(){
    return video.duration || (buffers.after && buffers.after.duration) || 0;
  }
  function draw(){
    var t = video.currentTime || 0, D = duration();
    notes.forEach(function(li){
      var on = root.classList.contains('is-started') && t >= +li.getAttribute('data-from') && t < +li.getAttribute('data-to');
      li.classList.toggle('on', on);
    });
    var w = wave.clientWidth, h = wave.clientHeight;
    if (!w || !h) return;
    var zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1;
    var scale = (window.devicePixelRatio || 1) * zoom;
    if (wave.width !== Math.round(w * scale)){
      wave.width = Math.round(w * scale);
      wave.height = Math.round(h * scale);
    }
    var g = wave.getContext('2d'), css = getComputedStyle(root);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, w, h);
    var step = w / BARS, at = D ? t / D : 0;
    for (var i = 0; i < BARS; i++){
      var v = shown.length ? shown[i] : 0;
      var bar = Math.max(2, v * (h - 4));
      g.fillStyle = (i + .5) / BARS <= at ? css.getPropertyValue('--accent-hi') : css.getPropertyValue('--lv-rest');
      g.fillRect(i * step + step * .2, (h - bar) / 2, step * .6, bar);
    }
  }

  // ---------- 触った時 ----------
  swBtns.forEach(function(b){
    b.addEventListener('click', function(){ setMode(b.getAttribute('data-mode')); });
  });
  playBtn.addEventListener('click', toggle);
  bigPlay.addEventListener('click', toggle);
  video.addEventListener('click', toggle);
  video.addEventListener('ended', again);
  ['loadedmetadata', 'seeked'].forEach(function(e){ video.addEventListener(e, draw); });
  //波形をなぞると、その時刻へ
  var dragging = false;
  function seekTo(e){
    var r = wave.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    if (duration()) video.currentTime = Math.min(duration() - .05, k * duration());
    root.classList.add('is-started');
    kick();
  }
  wave.addEventListener('pointerdown', function(e){
    dragging = true;
    try{ wave.setPointerCapture(e.pointerId); }catch(err){}
    seekTo(e);
  });
  wave.addEventListener('pointermove', function(e){ if (dragging) seekTo(e); });
  ['pointerup', 'pointercancel'].forEach(function(n){ wave.addEventListener(n, function(){ dragging = false; }); });

  listen(window, 'resize', draw);
  listen(document, 'visibilitychange', function(){ if (document.hidden && want) pause(); });
  //別の節へ移って見えなくなったら止める
  var seen = null;
  if (window.IntersectionObserver){
    seen = new IntersectionObserver(function(es){
      if (es[es.length - 1].intersectionRatio < .35 && want) pause();
    }, {threshold: [0, .35]});
    seen.observe(video);
  }
  //音はページが出そろってから読む
  function later(){ setTimeout(function(){ if (!dead) load(); }, 600); }
  if (document.readyState === 'complete') later(); else listen(window, 'load', later);
  setLabel();
  draw();

  return {
    destroy: function(){
      if (want) pause();
      dead = true;
      cancelAnimationFrame(raf);
      if (seen) seen.disconnect();
      if (ac) ac.close();
      listening.forEach(function(l){ l[0].removeEventListener(l[1], l[2], l[3]); });
    }
  };
};

//ページに置いてある枠を動かす
[].slice.call(document.querySelectorAll('.lv')).forEach(function(el){ window.ListenView(el); });
