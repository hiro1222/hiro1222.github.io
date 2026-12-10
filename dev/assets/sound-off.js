// =========================================================
// 「音なし」の形（ページ全体に音を流さない）
// =========================================================
// 12-10 本人「無くない？要所で聞く音用意するなら」で、ページ全体の雨の音は確認用でも止めた。
// ほかの script（engine.js・top.js・work-page.js）が音へ知らせる所だけ、何もしない関数で受ける。
// 雨の音（fog-sound.js・soundlink.js）に戻す時は make_dev.py の PAGE_RAIN_SOUND を True に

function soundDropHit() {}        // engine.js: 雨粒がガラスに当たった
function tellSoundSection() {}    // top.js・work-page.js: 今いる節が替わった
function setDoorAvailable() {}    // work-page.js: このページに扉の試しがあるか

const FogSound = {
  needleDown: function () {},     // work-page.js: レコードに針が下りた
  needleUp: function () {}        // work-page.js: レコードから針が上がった
};
