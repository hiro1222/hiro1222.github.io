/* 作品の詳細を、トップに重ねて開く
 * 一覧の行を押すと works/〇〇.html を読み、その中身だけをシートに入れて、トップの上に出す（動きは works/work.js の WorkPage）
 * URL は works/〇〇.html に変わる。その URL を直接開いた時は、単独の作品ページが出る
 * 閉じるのは「閉じる」・まわりの暗い所・Esc・ブラウザの戻る・上のバー。どれも一覧の同じ位置に戻る */
(function(){
  var html = document.documentElement;
  var main = document.querySelector('main');
  var rows = [].slice.call(document.querySelectorAll('.wl-a'));
  if (!main || !rows.length || !window.WorkPage || !window.fetch || !window.DOMParser || !history.pushState) return;

  var TOP = new URL('.', location.href).href;   //トップの場所（…/ で終わる）
  var topTitle = document.title;
  var S = window.SFX || {isOn: function(){ return false; }, back: function(){}, confirm: function(){}};
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var current = null;      //開いている作品の名前。閉じている時は null
  var openedAs = null;     //一覧から開いた時の作品の名前（前後へ移っても変わらない）
  var page = null;         //動いている WorkPage
  var moves = 0;           //何回目の動きか（終わった時、まだ次が動いていれば印を外さない）
  var ticket = 0;          //読んでいる間に別の作品が押されたら、古い方は捨てる
  var closing = false;     //history.back() を頼んで、まだ戻っていない間
  var afterClose = null;   //閉じ終わったら呼ぶ（上のバーから節へ飛ぶ時）
  var savedY = 0;          //開いた時の、トップのスクロール位置
  var focusing = false;    //閉じて行へフォーカスを戻している間（行の音を鳴らさない）
  var base = null;

  // ---------- シート ----------
  var view = document.createElement('div');
  view.className = 'wv';
  view.hidden = true;
  view.innerHTML =
    '<div class="wv-back"></div>' +
    '<div class="wv-sheet wpage" role="dialog">' +
      '<div class="wv-head">' +
        '<div class="wb-prog" aria-hidden="true"><canvas></canvas></div>' +
        '<button type="button" class="wv-close">閉じる<i aria-hidden="true"></i></button>' +
      '</div>' +
      '<div class="wv-scroll" tabindex="-1"></div>' +
    '</div>';
  document.body.appendChild(view);
  var sheet = view.querySelector('.wv-sheet');
  var scroll = view.querySelector('.wv-scroll');

  // ---------- 作品のページを読む ----------
  function slugOf(href){
    var m = /([\w-]+)\.html/.exec(href);
    if (!m) return null;
    return m[1];
  }
  function pageUrl(slug){ return TOP + 'works/' + slug + '.html'; }

  //一度読んだページは覚えておく
  var pages = {};
  function load(slug){
    if (!pages[slug]){
      pages[slug] = fetch(pageUrl(slug)).then(function(r){
        if (!r.ok) throw new Error(r.status);
        return r.text();
      }).then(function(text){
        return new DOMParser().parseFromString(text, 'text/html');
      });
      pages[slug].catch(function(){ delete pages[slug]; });
    }
    return pages[slug];
  }

  //ページを読んで、ジャケットの画像も出せるようにしてから渡す（画像は 0.3 秒まで待つ）
  function ready(slug){
    return load(slug).then(function(doc){
      var img = doc.querySelector('.wp-shot img');
      if (!img) return doc;
      var shot = new Image();
      shot.src = new URL(img.getAttribute('src'), pageUrl(slug)).href;
      var drawn = shot.decode ? shot.decode().catch(function(){}) : Promise.resolve();
      var limit = new Promise(function(done){ setTimeout(done, 300); });
      return Promise.race([drawn, limit]).then(function(){ return doc; });
    });
  }

  // ---------- シートに入れる・出す ----------
  //works/ から見た場所（../img/… など）で書いてあるので、どこから見ても同じ URL に直す
  function fixUrls(box, slug){
    ['src', 'href', 'data-pdf'].forEach(function(name){
      box.querySelectorAll('[' + name + ']').forEach(function(el){
        var v = el.getAttribute(name);
        if (v && v.charAt(0) !== '#') el.setAttribute(name, new URL(v, pageUrl(slug)).href);
      });
    });
  }
  function contentOf(slug, doc){
    var box = document.createElement('div');
    box.className = 'wp';
    var src = document.importNode(doc.querySelector('main'), true);
    while (src.firstChild) box.appendChild(src.firstChild);
    var dlg = doc.querySelector('.wp-dlg');
    if (dlg) box.appendChild(document.importNode(dlg, true));
    fixUrls(box, slug);
    var img = box.querySelector('.wp-shot img');
    if (img) img.decoding = 'sync';
    return box;
  }
  function unmount(){
    if (page) page.destroy();
    page = null;
    scroll.innerHTML = '';
  }
  function mount(slug, doc){
    unmount();
    sheet.style.setProperty('--wa', doc.body.style.getPropertyValue('--wa'));
    sheet.setAttribute('data-slug', slug);
    sheet.setAttribute('data-video', new URL(doc.body.getAttribute('data-video'), pageUrl(slug)).href);
    sheet.setAttribute('aria-label', doc.querySelector('h1').textContent);
    scroll.appendChild(contentOf(slug, doc));
    scroll.scrollTop = 0;
    page = window.WorkPage(sheet, {scroller: scroll, go: goTo, back: close});
    scroll.focus({preventScroll: true});
    document.title = doc.title;
    if (window.PfProgress) window.PfProgress.set(scroll);
    //前後の作品も先に読んでおく
    scroll.querySelectorAll('.wp-prev, .wp-next').forEach(function(a){ load(slugOf(a.href)).catch(function(){}); });
  }

  // ---------- 後ろのトップ ----------
  //URL が works/ の下に変わっても、トップの画像や音の場所（img/… など）が変わらないように
  function holdBase(on){
    if (on && !base){
      base = document.createElement('base');
      base.href = TOP;
      document.head.appendChild(base);
    }
    if (!on && base){
      base.remove();
      base = null;
    }
  }
  //トップのスクロールを止める。スクロールバーが消えた分は右に空けて、中身が横へずれないように
  function holdTop(on){
    if (on){
      savedY = window.scrollY;
      var before = main.getBoundingClientRect().width;
      html.classList.add('wv-open');
      var after = main.getBoundingClientRect().width;
      var zoom = parseFloat(getComputedStyle(html).getPropertyValue('--z')) || 1;
      html.style.setProperty('--wv-bar', Math.max(0, (after - before) / zoom) + 'px');
    } else {
      html.classList.remove('wv-open');
      html.style.removeProperty('--wv-bar');
      window.scrollTo(0, savedY);
    }
    main.inert = on;
  }

  // ---------- 移り方（ジャケットが形を変えながら移る。対応していないブラウザはシートだけ動く） ----------
  function rowOf(slug){
    return rows.filter(function(a){ return slugOf(a.href) === slug; })[0] || null;
  }
  //一覧のジャケットのうち、動く 1 枚だけに名前を残す（row が null なら全部外す）
  function nameOnly(row){
    rows.forEach(function(a){
      var img = a.querySelector('.wl-jk img');
      if (!img) return;
      img.style.viewTransitionName = 'none';
      if (a === row) img.style.viewTransitionName = 'jk-' + slugOf(a.href);
    });
  }
  function nameAll(){
    rows.forEach(function(a){
      var img = a.querySelector('.wl-jk img');
      if (img) img.style.viewTransitionName = 'jk-' + slugOf(a.href);
    });
  }
  function move(change, instant){
    if (instant || reduce){ change(); return Promise.resolve(); }
    if (!document.startViewTransition){
      change();
      view.classList.remove('wv-in');
      void view.offsetWidth;
      view.classList.add('wv-in');
      return Promise.resolve();
    }
    html.classList.add('wv-moving');
    var mine = ++moves;
    var t = document.startViewTransition(change);
    //途中で次の動きが始まると ready は失敗で返る（困らないので聞き流す）
    t.ready.catch(function(){});
    return t.finished.catch(function(){}).then(function(){
      if (mine === moves) html.classList.remove('wv-moving');
    });
  }
  //真ん中が枠の中に見えているか
  function inView(el, frame){
    var r = el.getBoundingClientRect();
    var middle = r.top + r.height / 2;
    return middle > frame.top && middle < frame.bottom;
  }

  function appear(slug, doc, instant){
    current = slug;
    openedAs = slug;
    var row = rowOf(slug);
    nameOnly(row);
    move(function(){
      nameOnly(null);
      holdTop(true);
      view.hidden = false;
      mount(slug, doc);
      rows.forEach(function(a){ a.classList.remove('is-go'); });
    }, instant);
  }
  function change(slug, doc){
    current = slug;
    move(function(){ mount(slug, doc); });
  }
  function disappear(instant){
    var row = rowOf(current);
    var moved = current !== openedAs;
    var next = afterClose;
    var shot = sheet.querySelector('.wp-shot img');
    //節へ飛ぶ時と、ジャケットがもう画面の外にある時は、シートだけ下げる
    var withJacket = !next && shot && inView(shot, scroll.getBoundingClientRect());
    if (shot && !withJacket) shot.style.viewTransitionName = 'none';
    current = null;
    ticket++;
    afterClose = null;
    S.back();
    move(function(){
      unmount();
      view.hidden = true;
      holdTop(false);
      document.title = topTitle;
      if (window.PfProgress) window.PfProgress.set(null);
      if (next){ next(); return; }
      if (!row) return;
      //別の作品へ移ってから閉じた時は、その行が見える所まで
      var frame = {top: 64, bottom: window.innerHeight};
      if (moved && !inView(row, frame)) row.scrollIntoView({block: 'center', behavior: 'instant'});
      if (withJacket) nameOnly(row);
      focusing = true;
      row.focus({preventScroll: true});
      focusing = false;
    }, instant).then(function(){ if (!current) nameAll(); });
  }

  // ---------- 開く・移る・閉じる ----------
  function open(slug){
    var mine = ++ticket;
    ready(slug).then(function(doc){
      if (mine !== ticket) return;
      history.scrollRestoration = 'manual';
      holdBase(true);
      history.pushState({work: slug}, '', pageUrl(slug));
      appear(slug, doc, false);
    }, function(){ location.href = pageUrl(slug); });
  }
  //前後の作品・ほかの作品の帯。履歴は増やさないので、戻るはいつも一覧へ
  function goTo(href){
    var slug = slugOf(href);
    var mine = ++ticket;
    ready(slug).then(function(doc){
      if (mine !== ticket) return;
      history.replaceState({work: slug}, '', pageUrl(slug));
      change(slug, doc);
    }, function(){ location.href = pageUrl(slug); });
  }
  //履歴を 1 つ戻す。実際に閉じるのは下の popstate
  function close(after){
    if (!current || closing) return;
    closing = true;
    if (typeof after === 'function') afterClose = after;
    history.back();
  }
  window.addEventListener('popstate', function(e){
    closing = false;
    var slug = e.state && e.state.work;
    var instant = !!e.hasUAVisualTransition;   //スマホの戻るの動きが付いている時は、重ねて動かさない
    if (slug){
      //「進む」で開き直した時
      var mine = ++ticket;
      holdBase(true);
      ready(slug).then(function(doc){
        if (mine !== ticket) return;
        if (current) change(slug, doc);
        else appear(slug, doc, instant);
      }, function(){ location.reload(); });
      return;
    }
    holdBase(false);
    history.scrollRestoration = 'auto';
    if (current) disappear(instant);
    else ticket++;
  });

  view.querySelector('.wv-close').addEventListener('click', function(){ close(); });
  view.querySelector('.wv-back').addEventListener('click', function(){ close(); });
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Escape' || !current) return;
    if (document.querySelector('dialog[open], .drawer.open')) return;
    e.preventDefault();
    close();
  });

  //行に触れたら先に読んでおく
  rows.forEach(function(a){
    function early(){ load(slugOf(a.href)).catch(function(){}); }
    a.addEventListener('pointerenter', early);
    a.addEventListener('focus', early);
    a.addEventListener('touchstart', early, {passive: true});
  });

  window.WorkView = {
    open: function(a){ open(slugOf(a.href)); },
    close: close,
    isOpen: function(){ return current !== null; },
    isFocusing: function(){ return focusing; }
  };
})();
