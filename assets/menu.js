// =========================================================
// スマホの左上のメニュー（≡ を押すと、左から行き先の板が出る）
// 2026-12-08 本人「スマホ版は前と同じように左上にtabを用意」。前の版（12-07 より前の公開版）と同じ動き
// 板が出るのは 1060px 以下だけ（広い画面では上の帯に行き先が並んでいる。site.css）
// =========================================================
const MENU_WIDTH = 1060;   // この幅までは ≡ のメニュー（site.css の @media と同じ数）
const menuButton = document.querySelector('.menu-button');
const siteMenu = document.getElementById('siteMenu');
const menuScrim = document.querySelector('.menu-scrim');
const menuClose = document.querySelector('.menu-close');

// 板を出す。キーボードと読み上げの行き先も板の中へ
function openMenu() {
  siteMenu.removeAttribute('inert');
  siteMenu.classList.add('is-open');
  menuScrim.classList.add('is-open');
  menuButton.setAttribute('aria-expanded', 'true');
  menuClose.focus();
}

// 板をしまう。backToButton が true なら ≡ へ戻す（キーボードで操作した人が迷わないように）
function closeMenu(backToButton) {
  siteMenu.classList.remove('is-open');
  menuScrim.classList.remove('is-open');
  siteMenu.setAttribute('inert', '');
  menuButton.setAttribute('aria-expanded', 'false');
  if (backToButton) {
    menuButton.focus();
  }
}

function menuIsOpen() {
  return siteMenu.classList.contains('is-open');
}

if (menuButton && siteMenu) {
  menuButton.addEventListener('click', openMenu);
  menuClose.addEventListener('click', function () {
    closeMenu(true);
  });
  // 板の外（暗い幕）を押してもしまう
  menuScrim.addEventListener('click', function () {
    closeMenu(true);
  });
  // 行き先を押したら板をしまう。移る先へはブラウザがそのまま動かす
  for (const link of siteMenu.querySelectorAll('a')) {
    link.addEventListener('click', function () {
      closeMenu(false);
    });
  }
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && menuIsOpen()) {
      closeMenu(true);
    }
  });
  // 開いたまま画面が広くなった時（スマホを横にした時など）はしまう
  window.addEventListener('resize', function () {
    if (window.innerWidth > MENU_WIDTH && menuIsOpen()) {
      closeMenu(false);
    }
  });
}
