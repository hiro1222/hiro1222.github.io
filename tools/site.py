# -*- coding: utf-8 -*-
# 公開用（/）と調整確認用（/dev/）を行き来させる
#   python tools/site.py publish     … dev/ の中身を公開用へ写す（確認用だけの部分は消す）
#   python tools/site.py reset-dev   … 公開用の中身で dev/ を作り直す（確認用の帯を足す）
# dev/ は index.html・img/・audio/ を全部持つ写し。直すのはいつも dev/ の方
import io
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEV = os.path.join(ROOT, 'dev')
ASSETS = ['img', 'audio', 'video', 'docs', 'assets']
# HTML のページが入ったフォルダ（作品ごとのページ）。index.html と同じく確認用だけの部分を消して写す。
# <meta name="pf-dev-only"> のあるページ（確認用だけの作品）は写さない
PAGES = ['works']
# 確認用だけに置くファイル（公開用へは写さない。公開用にあれば消す）
# 2026-12-07: 音（混ぜ方 A〜D を比べる試し）は耳で決めるまで確認用だけ。公開用のページは assets/sound-off.js を読む
HOLD = ['assets/fog-sound.js', 'assets/soundlink.js']
TITLE_DEV = '【確認用】'
# 確認用だけに足す帯（2026-11-20 本人「確認用の下のタブ消して」で無しに。確認用だと分かるのはタイトルの【確認用】だけ）
DEV_BLOCK = ''


def read(p):
    return io.open(p, encoding='utf-8', newline='').read()


def write(p, s):
    io.open(p, 'w', encoding='utf-8', newline='').write(s)


def held(path):
    # 確認用だけに置くファイルか
    return os.path.relpath(path, DEV).replace(os.sep, '/') in HOLD


def mirror(src, dst):
    # src と同じ中身に（無い物は足す・違う物は上書き・src に無い物は消す）
    added = changed = removed = 0
    for base, dirs, files in os.walk(src):
        rel = os.path.relpath(base, src)
        files = [f for f in files if not held(os.path.join(base, f))]
        if files:
            os.makedirs(os.path.join(dst, rel), exist_ok=True)
        for f in files:
            a, b = os.path.join(base, f), os.path.join(dst, rel, f)
            if not os.path.exists(b):
                added += 1
            elif open(a, 'rb').read() != open(b, 'rb').read():
                changed += 1
            else:
                continue
            shutil.copy2(a, b)
    for base, dirs, files in os.walk(dst, topdown=False):
        rel = os.path.relpath(base, dst)
        for f in files:
            a = os.path.join(src, rel, f)
            if held(os.path.join(base, f)):
                continue               # 確認用だけの物は、公開用から作り直す時（reset-dev）も消さない
            if not os.path.exists(a) or held(a):
                os.remove(os.path.join(base, f))
                removed += 1
        if not os.listdir(base):
            os.rmdir(base)
    return added, changed, removed


# 確認用だけの部分の印。HTML は <!-- DEV-ONLY: … --> 〜 <!-- /DEV-ONLY -->、CSS・JS は /* DEV-ONLY: … */ 〜 /* /DEV-ONLY */
DEV_ONLY = re.compile(r'[ \t]*(?:<!--|/\*) DEV-ONLY.*?(?:<!--|/\*) /DEV-ONLY (?:-->|\*/)[ \t]*\r?\n?', re.S)
# 公開用だけの中身の印。<!-- PUB: 04 --> は、公開用では「04」になる（確認用では見えない）
PUB_ONLY = re.compile(r'<!-- PUB: (.*?) -->')


def strip_dev(s, name):
    # 印の入れ子は消し方がずれるので止める（始まりと終わりが交互になっているか）
    seq = ['E' if m.group(1) else 'S' for m in re.finditer(r'(?:<!--|/\*) (/)?DEV-ONLY', s)]
    bad = [i for i in range(len(seq) - 1) if seq[i] == seq[i + 1]]
    assert not bad and (not seq or (seq[0] == 'S' and seq[-1] == 'E')), '%s: 確認用だけの印が入れ子か、閉じていない所がある（%d 番目あたり）' % (name, bad[0] + 1 if bad else 0)
    n = len(DEV_ONLY.findall(s))
    s = DEV_ONLY.sub('', s)
    s = PUB_ONLY.sub(r'\1', s)
    assert 'DEV-ONLY' not in s and 'devbar' not in s and '<!-- PUB:' not in s
    return s.replace('<title>' + TITLE_DEV, '<title>'), n


def publish_pages(d):
    # dev/<d>/ の HTML は確認用の部分を消して、ほかのファイルはそのまま公開用へ。dev に無い・確認用だけのページは公開用から消す
    src, dst = os.path.join(DEV, d), os.path.join(ROOT, d)
    os.makedirs(dst, exist_ok=True)
    keep, made, skipped = set(), 0, 0
    for f in sorted(os.listdir(src)):
        a = os.path.join(src, f)
        if not os.path.isfile(a):
            continue
        if f.endswith('.html'):
            s = read(a)
            if 'name="pf-dev-only"' in s:
                skipped += 1
                continue
            s, _ = strip_dev(s, d + '/' + f)
            write(os.path.join(dst, f), s)
        else:
            shutil.copy2(a, os.path.join(dst, f))
        keep.add(f)
        made += 1
    removed = 0
    for f in os.listdir(dst):
        if f not in keep and os.path.isfile(os.path.join(dst, f)):
            os.remove(os.path.join(dst, f))
            removed += 1
    print('%s/: 写した %d・確認用だけで写さない %d・消した %d' % (d, made, skipped, removed))


def publish():
    s = read(os.path.join(DEV, 'index.html'))
    # 印の入れ子は消し方がずれるので止める（始まりと終わりが交互になっているか）
    seq = ['E' if m.group(1) else 'S' for m in re.finditer(r'(?:<!--|/\*) (/)?DEV-ONLY', s)]
    bad = [i for i in range(len(seq) - 1) if seq[i] == seq[i + 1]]
    assert not bad and (not seq or (seq[0] == 'S' and seq[-1] == 'E')), '確認用だけの印が入れ子か、閉じていない所がある（%d 番目あたり）' % (bad[0] + 1 if bad else 0)
    n = len(DEV_ONLY.findall(s))
    s = DEV_ONLY.sub('', s)
    s = PUB_ONLY.sub(r'\1', s)
    assert 'DEV-ONLY' not in s and 'devbar' not in s and '<!-- PUB:' not in s
    s = s.replace('<title>' + TITLE_DEV, '<title>')
    write(os.path.join(ROOT, 'index.html'), s)
    print('index.html: 確認用の部分 %d か所を消して写した' % n)
    for a in ASSETS:
        # dev に無くなったフォルダは、公開用からも消す
        if os.path.isdir(os.path.join(DEV, a)) or os.path.isdir(os.path.join(ROOT, a)):
            print('%s/: 足した %d・変えた %d・消した %d' % ((a,) + mirror(os.path.join(DEV, a), os.path.join(ROOT, a))))
    for d in PAGES:
        if os.path.isdir(os.path.join(DEV, d)):
            publish_pages(d)


def reset_dev():
    s = read(os.path.join(ROOT, 'index.html'))
    nl = '\r\n' if '\r\n' in s else '\n'
    assert s.count('</body>') == 1 and s.count('<title>') == 1
    s = s.replace('<title>', '<title>' + TITLE_DEV)
    if DEV_BLOCK:
        s = s.replace('</body>', DEV_BLOCK.replace('\n', nl) + '</body>')
    os.makedirs(DEV, exist_ok=True)
    write(os.path.join(DEV, 'index.html'), s)
    print('dev/index.html を公開用から作り直した')
    for a in ASSETS:
        if os.path.isdir(os.path.join(ROOT, a)):
            print('dev/%s/: 足した %d・変えた %d・消した %d' % ((a,) + mirror(os.path.join(ROOT, a), os.path.join(DEV, a))))


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'publish':
        publish()
    elif cmd == 'reset-dev':
        reset_dev()
    else:
        print(__doc__ or '使い方: python tools/site.py publish | reset-dev')
        print('使い方: python tools/site.py publish | reset-dev')
        sys.exit(1)
