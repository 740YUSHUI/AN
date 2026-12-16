
/* 夜间模式首帧兜底：华为/荣耀等套壳 WebView 首帧绘制早于 Vue 挂载，
   若等到 setup 里再设 night 就会先闪一下白天。这里在 body 一出现、任何内容绘制前同步设好。 */
(function () {
  try {
    if (localStorage.getItem('an_night_mode') === '1') {
      document.documentElement.classList.add('night');
      document.body.classList.add('night');
    }
  } catch (e) {}
})();
