
// ── 视口高度兜底（配套上面 :root / body / #app 的三层高度声明）──
// 荣耀 / 部分 OPPO / 部分华为等机型的自带 WebView 内核不支持 CSS 的 100dvh，会让整个页面被压缩到屏幕顶部；
// 还有一部分套壳容器在启动瞬间上报的高度是错的（页面整体凸出屏幕）。
// 这里在运行时取「真实可视高度」写入 CSS 变量 --app-h，CSS 里 #app 用 height:var(--app-h,100vh)。
// 关键点：多次重测（不是只测一次），并且对明显异常的高度做上限保护。
(function () {
  var _doc = document.documentElement;
  var _lastH = 0;

  // 当前是否正在编辑（输入框 / 多行输入框）——只有这种情况才需要跟随键盘收缩
  function _editing() {
    try {
      var _el = document.activeElement;
      if (!_el) { return false; }
      var _tag = (_el.tagName || '').toUpperCase();
      return _tag === 'INPUT' || _tag === 'TEXTAREA' || _el.isContentEditable === true;
    } catch (e) { return false; }
  }

  function _setAppH() {
    var _h = window.innerHeight || 0;
    var _vv = window.visualViewport;
    var _vvh = (_vv && _vv.height) ? _vv.height : 0;
    if (_vvh) {
      if (_editing() && _vvh + 80 < _h) {
        // 软键盘已经弹起：让整个应用跟随可视高度一起收缩，
        // 这样底部输入框正好贴在键盘上方，不会飞到屏幕顶部、也不会在中间留出大片空白。
        _h = _vvh;
      } else {
        // 非输入状态：与 visualViewport 取较大值，避免轻微缩放 / 抖动把整体布局压小
        _h = Math.max(_h, _vvh);
      }
    }
    if (!_h) { _h = (_doc && _doc.clientHeight) || 0; }
    if (_h < 120) { return; }                       // 明显还没初始化，等下一次重测
    // 上限保护：个别套壳容器会报出远超屏幕的高度，导致整个应用凸出屏幕、下半部分点不到、滑不动
    try {
      var _scr = window.screen ? Math.max(window.screen.height || 0, window.screen.width || 0) : 0;
      if (_scr > 0 && _h > _scr * 1.15) { _h = _scr; }
    } catch (e) {}
    _h = Math.round(_h);
    if (_h === _lastH) { return; }                   // 值没变就不重复写，减少无意义重排
    _lastH = _h;
    try {
      _doc.style.setProperty('--app-h', _h + 'px');
    } catch (e) {
      // 极老内核不支持 CSS 变量：退化成直接给 html 设高度，body/#app 的 100vh 仍可兜底
      _doc.style.height = '100%';
      if (document.body) { document.body.style.height = '100vh'; }
    }
  }

  // ── 文档回正 ──
  // iOS / 部分安卓在输入框获得焦点时，会把整个「文档」往上顶（表现为输入框飞到顶部、
  // 输入框与键盘之间留出巨大空白、上方聊天内容被推出屏幕并点不到）。
  // 真正的滚动都发生在应用内部的滚动区域里，文档本身不该滚动，所以这里持续把它拉回 0。
  function _pinTop() {
    try {
      if (window.pageYOffset || _doc.scrollTop || (document.body && document.body.scrollTop)) {
        window.scrollTo(0, 0);
        _doc.scrollTop = 0;
        if (document.body) { document.body.scrollTop = 0; }
      }
    } catch (e) {}
  }
  function _settle() {
    _pinTop(); _setAppH();
    setTimeout(function () { _pinTop(); _setAppH(); }, 30);
    setTimeout(function () { _pinTop(); _setAppH(); }, 160);
    setTimeout(function () { _pinTop(); _setAppH(); }, 420);
    setTimeout(function () { _pinTop(); _setAppH(); }, 900);
  }

  _setAppH();
  window.addEventListener('resize', _setAppH);
  window.addEventListener('scroll', _pinTop, { passive: true });
  window.addEventListener('orientationchange', function () {
    // 横竖屏切换时部分机型的高度要延迟几帧才稳定，多补几次
    setTimeout(_settle, 120);
    setTimeout(_settle, 500);
    setTimeout(_settle, 1000);
  });
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', _setAppH);
    window.visualViewport.addEventListener('scroll', _pinTop);
  }
  // 输入框聚焦 / 失焦（含软键盘弹起与收起）→ 回正 + 重算高度
  document.addEventListener('focusin', _settle, true);
  document.addEventListener('focusout', _settle, true);
  // 从后台切回前台（iOS 切应用回来会先黑一下，回来后高度也常常需要重算）
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { _settle(); }
  });
  document.addEventListener('DOMContentLoaded', _setAppH);
  window.addEventListener('load', function () { _settle(); });
  // 开屏动画 / 地址栏状态切换 / 套壳容器初始化后高度都可能再次变化，多补几次
  setTimeout(_setAppH, 200);
  setTimeout(_setAppH, 800);
  setTimeout(_setAppH, 1800);
  setTimeout(_setAppH, 3200);
})();
