# -*- coding: utf-8 -*-
# 作品の中身（tools/works.json）から、確認用の
#   1) トップの作品一覧（dev/index.html の <!-- WORKS:BEGIN --> 〜 <!-- WORKS:END --> の間）
#   2) 作品ごとのページ（dev/works/<slug>.html）
# を作る。作品の文を直す時は works.json を直してから
#   python tools/make_works.py
# 中身が「準備中」の所は null にしておく（ページには「準備中」と出る）。devOnly の作品は確認用だけ（公開用へ写す時に消える）
import html
import io
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEV = os.path.join(ROOT, 'dev')
WORKS = json.load(io.open(os.path.join(ROOT, 'tools', 'works.json'), encoding='utf-8'))
TODO = '<span class="todo">準備中</span>'
# 作品のページの「こだわり」の見出しのすぐ下に、こだわりの一文も出すか（出さない時は ■01・02 だけ。トップの一覧には出る）
SHOW_LEAD = False
IMG_V = '4'
# トップの一覧の分け方（works.json の group と、その見出し）。上から順に出る。
# works.json の作品も、この順に並べておく（番号・前後の作品・ほかの作品の帯は works.json の並びのまま）
GROUPS = [
    ('solo', '個人制作'),
    ('team', 'チーム制作'),
    ('coop', '作品協力'),
]
SPEAKER = ('<svg class="sfx-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>'
           '<path class="sfx-w" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
           '<path class="sfx-x" d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>')
SFX_BTN = '<button type="button" class="sfx" aria-pressed="false" aria-label="操作の音">' + SPEAKER + '<span class="sfx-l">SOUND OFF</span></button>'


def t(v):
    return v if v else TODO


def a(v):
    return html.escape(v or '', quote=True)


def genre_tag(g):
    # 表の「—（音響エンジン）」は一覧の札では「音響エンジン」
    if not g:
        return None
    m = re.match(r'^—（(.*)）$', g)
    return m.group(1) if m else g


def dev_wrap(w, s, what):
    return ('<!-- DEV-ONLY: %s（確認用だけ） -->\n' % what) + s + '\n<!-- /DEV-ONLY -->' if w.get('devOnly') else s


def img_tag(w, prefix, cls, lazy=True, alt=None):
    im = w.get('image')
    if not im:
        return '<span class="%s-noimg">IMAGE<br>準備中</span>' % cls
    return ('<img src="%s%s?v=%s" width="%d" height="%d" alt="%s"%s decoding="async" style="view-transition-name:jk-%s">'
            % (prefix, im['src'], IMG_V, im['w'], im['h'], a(im['alt'] if alt is None else alt), ' loading="lazy"' if lazy else '', w['slug']))


# 作品の番号（01・02…）。確認用はすべての作品の通し番号、公開用は確認用だけの作品を飛ばした通し番号。
# 2 つが違う作品は、確認用の番号を DEV-ONLY で、公開用の番号を <!-- PUB: … --> で書く（tools/site.py が公開用へ写す時に入れ替える）
def number(w):
    dev_no = WORKS.index(w) + 1
    if w.get('devOnly'):
        return '%02d' % dev_no
    public = [x for x in WORKS if not x.get('devOnly')]
    pub_no = public.index(w) + 1
    if pub_no == dev_no:
        return '%02d' % dev_no
    return '<!-- DEV-ONLY: 確認用の番号 -->%02d<!-- /DEV-ONLY --><!-- PUB: %02d -->' % (dev_no, pub_no)


# ---------- 1) トップの作品一覧 ----------
# 一覧の一文。こだわりの一文がまだ無い作品は、概要を出す。概要も無い作品は「準備中」（公開用では「準備中」も出さない）
def list_line(w):
    line = w.get('kodawari') or w.get('summary')
    s = '<span class="wl-k">%s</span>' % t(line)
    if line or w.get('devOnly'):
        return s
    return '<!-- DEV-ONLY: まだ無い一文 -->' + s + '<!-- /DEV-ONLY -->'


# 一覧の札の「3年次 個人制作」のうち、見出しと同じ「個人制作」の所は出さない
def year_tag(w, heading):
    words = [x for x in (w.get('year') or '').split(' ') if x and x != heading]
    return ' '.join(words)


# 一覧のうち、1 つの見出しの分（見出しと、その作品の行）
def group_block(group, heading):
    rows = []
    for i, w in enumerate(WORKS):
        if w['group'] != group:
            continue
        year = year_tag(w, heading)
        tags = ['<span>%s</span>' % year] if year else []
        g = genre_tag(w.get('genre'))
        if g:
            tags.append('<span>%s</span>' % g)
        if w.get('wip'):
            tags.append('<span class="wl-wip">制作中</span>')
        row = ('    <li class="wl-i" style="--wa:%s">\n'
               '      <a class="wl-a" href="works/%s.html" data-i="%d">\n'
               '        <span class="wl-no" aria-hidden="true"><i class="wl-cur"></i>%s</span>\n'
               '        <span class="wl-jk"><span class="wl-disc" aria-hidden="true"><span class="wl-disc-in"></span></span>%s</span>\n'
               '        <span class="wl-body">\n'
               '          <span class="wl-tags">%s</span>\n'
               '          <span class="wl-t">%s</span>\n'
               '          %s\n'
               '        </span>\n'
               '        <span class="wl-side" aria-hidden="true"><span class="wl-eq"><i></i><i></i><i></i><i></i><i></i></span></span>\n'
               '      </a>\n'
               '    </li>') % (w['color'], w['slug'], i, number(w), img_tag(w, '', 'wl', alt=''), ''.join(tags), w['title'], list_line(w))
        rows.append((i, w, row))
    if not rows:
        return ''
    only_dev = all(w.get('devOnly') for i, w, row in rows)   # 確認用だけの作品しか無い時は、見出しごと確認用だけ
    lines = [row if only_dev else dev_wrap(w, row, w['title']) for i, w, row in rows]
    block = ('      <section class="wl-g" aria-labelledby="h-wl-%s">\n'
             '        <h3 class="wl-gh" id="h-wl-%s">%s</h3>\n'
             '      <ol class="wl">\n' % (group, group, heading)
             + '\n'.join(lines) + '\n      </ol>\n'
             '      </section>')
    if only_dev:
        block = '<!-- DEV-ONLY: ' + group + '（確認用だけ） -->\n' + block + '\n<!-- /DEV-ONLY -->'
    return block + '\n'


def list_block():
    order = [key for key, heading in GROUPS]
    places = [order.index(w['group']) for w in WORKS]
    assert places == sorted(places), 'works.json の作品が、個人制作 → チーム制作 → 作品協力の順に並んでいない'
    return ('<!-- WORKS:BEGIN（tools/make_works.py が tools/works.json から作る。ここは手で直さない） -->\n'
            '  <!-- 03 作品：トラックリストの形の一覧。押すと作品の詳細（works/〇〇.html の中身）をこのページに重ねて開く -->\n'
            '  <section class="panel dark p-works" id="works" aria-labelledby="h-works">\n'
            '    <div class="bg wl-bg" aria-hidden="true"><i></i><i></i></div>\n'
            '    <div class="wrap">\n'
            '      <div class="wl-head">\n'
            '        <div class="head">\n'
            '          <h2 id="h-works">作品</h2>\n'
            '        </div>\n'
            '      </div>\n'
            + ''.join(group_block(key, heading) for key, heading in GROUPS) +
            '    </div>\n'
            '  </section>\n'
            '  <!-- WORKS:END -->')


# ---------- 2) 作品ごとのページ ----------
def facts(w):
    items = [('ゲームジャンル', w.get('genre')), ('制作規模', w.get('scale')), ('担当範囲', w.get('role')),
             ('制作期間', w.get('period')), ('制作環境', w.get('env'))]
    return ''.join('<div><dt>%s</dt><dd>%s</dd></div>' % (k, t(v)) for k, v in items)


def lead(w):
    if not SHOW_LEAD:
        return ''
    return '          <p class="wp-txt wp-lead">%s</p>\n' % t(w.get('kodawari'))


def points(w):
    out = []
    for k, p in enumerate(w.get('points') or [], 1):
        body = p.get('p')
        if not isinstance(body, list):
            body = [body]          # 段落が 1 つの時は文のまま、2 つ以上の時は並びで書く
        paragraphs = ''.join('<p>%s</p>' % t(one) for one in body)
        out.append('<li class="wp-pt"><h3><span class="wp-pt-no">%02d</span><span class="wp-pt-h">%s</span></h3>%s</li>'
                   % (k, p.get('h') or '<span class="todo">こだわり（準備中）</span>', paragraphs))
    return '<ol class="wp-pts">' + ''.join(out) + '</ol>' if out else ''


def strip_items(cur):
    out = []
    for i, w in enumerate(WORKS):
        im = w.get('image')
        th = ('<img src="../%s?v=%s" width="%d" height="%d" alt="" loading="lazy" decoding="async">' % (im['src'], IMG_V, im['w'], im['h'])
              if im else '<span class="ws-noimg">IMAGE 準備中</span>')
        li = ('<li class="ws-i%s" style="--wa:%s"><a href="%s.html" data-i="%d" data-t="%s"%s><span class="ws-th">%s</span>'
              '<span class="ws-cap"><span class="ws-no">%s</span>%s</span>%s</a></li>'
              % (' is-cur' if w is cur else '', w['color'], w['slug'], i, a(w['title']), ' aria-current="page"' if w is cur else '',
                 th, number(w), w['title'], ''))
        out.append(dev_wrap(w, li, w['title']))
    return '\n'.join(out)


def neighbors(w):
    # 公開用でも切れないよう、静的な前後は公開する作品だけで決める（確認用は work.js が一覧の並びで差し替える）
    pub = [x for x in WORKS if not x.get('devOnly')] if not w.get('devOnly') else WORKS
    k = pub.index(w)
    return pub[(k - 1) % len(pub)], pub[(k + 1) % len(pub)]


# 詳細の題。長い題は works.json に
#   titleBreak … 折ってよい所に <wbr> を入れた題（無ければ title のまま）
#   titleEm    … 折らない一番長いひとまとまりの幅（文字の大きさの何倍か）。列に入らない時は、この分だけ文字を小さくする
def title_h1(w):
    style = ' style="--ttl:%s"' % w['titleEm'] if w.get('titleEm') else ''
    return '<h1%s>%s</h1>' % (style, w.get('titleBreak') or w['title'])


def page(w):
    i = WORKS.index(w)
    pv, nx = neighbors(w)
    g = genre_tag(w.get('genre'))
    im = w.get('image')
    pdf = ('<button type="button" class="wp-doc" data-pdf="../%s" disabled><span class="wp-doc-t">作品資料（PDF）</span><small>準備中</small></button>' % w['pdf']) if w.get('pdf') else ''
    cap = ('<figcaption>%s</figcaption>' % html.escape(im['alt'])) if im else ''
    eb = ['<span class="wp-track">TRACK <b>%s</b><span class="wp-total"></span></span>' % number(w)]
    if w.get('year'):
        eb.append('<span class="wp-year">%s</span>' % w['year'])
    if w.get('wip'):
        eb.append('<span class="wp-wip">制作中</span>')
    s = '''<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="竹内寛登のポートフォリオ：%(title_a)s">
<meta name="robots" content="noindex">
<meta name="format-detection" content="telephone=no, email=no, address=no, date=no">
<title>【確認用】%(title_a)s｜ポートフォリオ 竹内寛登</title>
%(devpage)s<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+JP:wght@400;500;600&family=Shippori+Mincho+B1:wght@600;800&display=swap">
<link rel="stylesheet" href="page.css?v=%(v)s">
<link rel="stylesheet" href="work.css?v=%(v)s">
</head>
<!-- tools/make_works.py が tools/works.json から作ったページ。ここは手で直さない -->
<body class="wpage" style="--wa:%(color)s" data-slug="%(slug)s" data-video="../%(video)s">
<header class="wb">
  <div class="wb-in">
    <a class="logo" href="../" aria-label="Hiroto Takeuchi Portfolio（トップへ）"><span class="logo-disc" aria-hidden="true"></span><span class="logo-t"><span class="who">HIROTO TAKEUCHI</span><span class="mark">Portfolio</span></span></a>
    <a class="wb-back" href="../#works" data-back><span class="wb-back-ic" aria-hidden="true"></span><span class="wb-back-t">作品一覧<span class="wb-pc">へ</span></span></a>
    %(sfx)s
  </div>
  <div class="wb-prog" aria-hidden="true"><canvas></canvas></div>
</header>
<main class="wp">
  <section class="wp-hero">
    <div class="wp-in wp-hero-in">
      <div class="wp-ttl">
        <p class="wp-eb">%(eb)s</p>
        %(h1)s
        %(genre)s
      </div>
      <figure class="wp-media">
        <div class="wp-jk"><span class="wp-disc" aria-hidden="true"><span class="wp-disc-in"></span><svg class="wp-arm" viewBox="0 0 100 100"><g><path d="M108 10 L115 2" stroke="#7F8890" stroke-width="2.6" stroke-linecap="round" fill="none"/><circle cx="116" cy="1" r="4" fill="#3A4249" stroke="#7F8890" stroke-width=".8"/><circle cx="108" cy="10" r="5.4" fill="#252B31" stroke="#9AA3AB" stroke-width="1"/><circle cx="108" cy="10" r="1.6" fill="#9AA3AB"/><path d="M108 10 L88 49" stroke="#C9D0D6" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M88 49 L83 56" stroke="#DDE3E8" stroke-width="3.4" stroke-linecap="round" fill="none"/></g></svg></span><div class="wp-shot">%(img)s</div></div>
        <div class="wp-player"><button type="button" class="wp-play" aria-label="%(title_a)s の動画（準備中）" disabled><i class="wp-play-ic" aria-hidden="true"></i><span class="wp-play-t"><small>動画</small><b>準備中</b></span></button><canvas class="wp-wave"></canvas></div>
      </figure>
    </div>
  </section>
  <div class="wp-sheet">
    <div class="wp-in wp-sheet-in">
      <article class="wp-main">
        <section class="wp-sec" data-mark="概要">
          <h2 class="wp-h">概要</h2>
          <p class="wp-txt">%(summary)s</p>
        </section>
        <section class="wp-sec" data-mark="こだわり">
          <h2 class="wp-h">こだわり</h2>
%(lead)s          %(points)s
        </section>
      </article>
      <aside class="wp-credits" data-mark="制作情報">
        <h2 class="wp-cr-h">制作情報</h2>
        <dl class="wp-facts">%(facts)s</dl>
        %(pdf)s
      </aside>
    </div>
  </div>
  <nav class="wp-nav wp-in" aria-label="前後の作品">
    <a class="wp-prev" href="%(pv)s.html" rel="prev"><small>前の作品</small><b>%(pv_t)s</b></a>
    <a class="wp-list" href="../#works" data-back>一覧へ</a>
    <a class="wp-next" href="%(nx)s.html" rel="next"><small>次の作品</small><b>%(nx_t)s</b></a>
  </nav>
  <section class="wp-other" aria-labelledby="h-other">
    <div class="wo-bg" aria-hidden="true"><i></i><i></i></div>
    <div class="wp-in">
      <h2 class="wp-other-h" id="h-other">ほかの作品</h2>
    </div>
    <div class="ws">
      <button type="button" class="ws-arr prev" aria-label="前へ流す"></button>
      <ol class="ws-list">
%(strip)s
      </ol>
      <button type="button" class="ws-arr next" aria-label="次へ流す"></button>
    </div>
  </section>
</main>
<footer class="wf"><div class="wp-in wf-in"><span>© Hiroto Takeuchi</span><a href="../">ポートフォリオのトップへ</a></div></footer>
<dialog class="wp-dlg" id="pdf-dlg" aria-label="作品資料"><div class="wp-dlg-bar"><a id="pdf-open" href="#" target="_blank" rel="noopener">新しいタブで開く</a><button type="button" data-close>閉じる ×</button></div><iframe id="pdf-frame" title="作品資料（PDF）"></iframe></dialog>
<script src="../assets/sfx.js?v=%(v)s"></script>
<script src="../assets/progress.js?v=%(v)s"></script>
<script src="../assets/shotbg.js?v=%(v)s"></script>
<script src="work.js?v=%(v)s"></script>
</body>
</html>
''' % {
        'h1': title_h1(w), 'title_a': a(w['title']), 'color': w['color'], 'slug': w['slug'], 'video': w.get('video', ''),
        'devpage': '<meta name="pf-dev-only" content="1">\n' if w.get('devOnly') else '',  # 公開用へは写さない（tools/site.py が見る）
        'sfx': SFX_BTN, 'eb': ''.join(eb), 'genre': ('<p class="wp-genre">%s</p>' % g) if g else '',
        'img': img_tag(w, '../', 'wp', lazy=False), 'cap': cap,
        'summary': t(w.get('summary')), 'lead': lead(w), 'points': points(w),
        'facts': facts(w), 'pdf': pdf,
        'pv': pv['slug'], 'pv_t': '%s %s' % (number(pv), pv['title']),
        'nx': nx['slug'], 'nx_t': '%s %s' % (number(nx), nx['title']),
        'strip': strip_items(w), 'v': '14',
    }
    return s


def main():
    os.makedirs(os.path.join(DEV, 'works'), exist_ok=True)
    for w in WORKS:
        io.open(os.path.join(DEV, 'works', w['slug'] + '.html'), 'w', encoding='utf-8', newline='\n').write(page(w))
    p = os.path.join(DEV, 'index.html')
    s = io.open(p, encoding='utf-8', newline='').read()
    nl = '\r\n' if '\r\n' in s else '\n'
    blk = list_block().replace('\n', nl)
    m = re.search(r'<!-- WORKS:BEGIN.*?<!-- WORKS:END -->', s, re.S)
    assert m, 'dev/index.html に <!-- WORKS:BEGIN --> 〜 <!-- WORKS:END --> が無い'
    s = s[:m.start()] + blk + s[m.end():]
    io.open(p, 'w', encoding='utf-8', newline='').write(s)
    print('作品ページ %d 枚と、トップの一覧を作った' % len(WORKS))


if __name__ == '__main__':
    main()
