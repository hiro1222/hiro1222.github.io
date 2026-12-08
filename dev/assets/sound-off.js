// =========================================================
// 公開用で使う「音なし」の形
// =========================================================
// 音（混ぜ方 A〜D を比べる試し）は確認用だけに置いている。耳で決めるまで公開用には出さない。
// ほかの script（engine.js・top.js・work-page.js）が音へ知らせる所だけ、何もしない関数で受ける。
// 確認用では読み込まない（本物の fog-sound.js と soundlink.js を読む）

function soundDropHit() {}        // engine.js: 雨粒がガラスに当たった
function tellSoundSection() {}    // top.js・work-page.js: 今いる節が替わった
function setDoorAvailable() {}    // work-page.js: このページに扉の試しがあるか

const FogSound = {
  needleDown: function () {},     // work-page.js: レコードに針が下りた
  needleUp: function () {}        // work-page.js: レコードから針が上がった
};
