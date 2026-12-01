/* 上のアドレス欄に、どこまで読んだかを出す（?progress=-----O-----）
 * 作品の詳細を重ねている間は PfProgress.set(シートのスクロールの箱)、閉じたら PfProgress.set(null) */
(function(){
  if (!window.history || !history.replaceState) return;
  var N = 40, last = '', at = 0, wait = false, box = null;
  function bar(){
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var y = window.scrollY;
    if (box){
      max = box.scrollHeight - box.clientHeight;
      y = box.scrollTop;
    }
    var r = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    var k = Math.round(r * (N - 1));
    return new Array(k + 1).join('-') + 'O' + new Array(N - k).join('-');
  }
  function write(){
    wait = false; at = Date.now();
    var b = bar();
    if (b === last) return;
    last = b;
    //Safari は書き換えの回数に上限があるので、0.25 秒に 1 回まで
    try{ history.replaceState(history.state, '', location.pathname + '?progress=' + b + location.hash); }catch(e){}
  }
  function soon(){
    if (wait) return;
    wait = true;
    setTimeout(write, Math.max(0, 250 - (Date.now() - at)));
  }
  window.addEventListener('scroll', soon, {passive: true});
  window.PfProgress = {
    set: function(el){
      if (box) box.removeEventListener('scroll', soon);
      box = el;
      if (box) box.addEventListener('scroll', soon, {passive: true});
      last = '';
      soon();
    }
  };
  window.addEventListener('load', write);
})();
