
/* 字卡库编辑：键盘弹起后，整页临时贴顶、字卡全部铺开，
   既能手动上下滑看到第一条/前几条，也能一直留在键盘上打字。
   只在某个字卡输入框获得焦点时生效，失焦立即恢复原来的小列表布局。 */
(function () {
  'use strict';
  var _timer = 0;
  var _MODE = 'card-edit-mode';

  function _closestByClass(el, cls) {
    var n = el;
    while (n && n !== document.body) {
      if (n.classList && n.classList.contains(cls)) return n;
      n = n.parentNode;
    }
    return null;
  }
  function _cardListOf(el) { return _closestByClass(el, 'card-lib-list'); }
  function _scrollHostOf(el) {
    var n = el;
    while (n && n !== document.body) {
      if (n.classList && (n.classList.contains('sub-page-scroll') || n.classList.contains('pyq-scroll') ||
          n.classList.contains('chat-scroll') || n.classList.contains('modal-body') ||
          n.classList.contains('set-scroll'))) return n;
      n = n.parentNode;
    }
    return null;
  }
  function _visTop() {
    var vv = window.visualViewport;
    return vv ? vv.offsetTop : 0;
  }
  function _visBottom() {
    var vv = window.visualViewport;
    return vv ? (vv.offsetTop + vv.height) : window.innerHeight;
  }
  function _inEditMode() {
    try { return document.documentElement.classList.contains(_MODE); } catch (e) { return false; }
  }
  function _editOn() {
    try { document.documentElement.classList.add(_MODE); } catch (e) {}
  }
  function _editOff() {
    try { document.documentElement.classList.remove(_MODE); } catch (e) {}
  }

  /* 刚切到「贴顶＋全部铺开」时，把正在编辑的那条一次性送到键盘上方；
     之后不再自动抢滚动位置，用户想滑到顶看第一条、或滑到别处，都随他自己。 */
  function _focusCurrentInHost() {
    var el = document.activeElement;
    if (!el || !el.tagName) return;
    var item = _closestByClass(el, 'card-item');
    if (!item) return;
    var host = _scrollHostOf(item);
    if (!host) return;
    var hr = host.getBoundingClientRect();
    var ir = item.getBoundingClientRect();
    var cur = host.scrollTop || 0;
    var delta = (ir.top - hr.top) - Math.max(24, hr.height * 0.35);
    var max = Math.max(0, host.scrollHeight - host.clientHeight);
    var next = Math.max(0, Math.min(max, cur + delta));
    if (Math.abs(next - cur) > 1) { host.scrollTop = next; }
  }

  /* 非编辑态才用原来的「把这条拉回可视区」逻辑；
     临时贴顶布局下完全交给浏览器与手动滑动，避免反复把页面拽回去。 */
  function _keepCardVisible() {
    if (_inEditMode()) return;
    var el = document.activeElement;
    if (!el || !el.tagName) return;
    var tag = el.tagName.toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return;
    var list = _cardListOf(el);
    if (!list) return;

    // ① 先让这条字卡在列表内部可见
    var item = _closestByClass(el, 'card-item');
    if (item) {
      var lr = list.getBoundingClientRect();
      var ir = item.getBoundingClientRect();
      if (ir.top < lr.top + 2) {
        list.scrollTop -= (lr.top + 2 - ir.top);
      } else if (ir.bottom > lr.bottom - 2) {
        list.scrollTop += (ir.bottom - (lr.bottom - 2));
      }
    }

    // ② 再调整外层滚动区：列表整体保持在可视区上部，键盘不会把它顶飞
    var host = _scrollHostOf(list);
    if (!host) return;
    var topPad = 64;
    var vTop = _visTop() + topPad;
    var vBottom = _visBottom() - 12;
    var r = list.getBoundingClientRect();
    var delta = 0;
    if (r.bottom > vBottom) {
      delta = Math.min(r.bottom - vBottom, Math.max(0, r.top - vTop));
    } else if (r.top < vTop) {
      delta = r.top - vTop;
    }
    if (delta) host.scrollTop += delta;
  }

  function _schedule() {
    clearTimeout(_timer);
    _timer = setTimeout(_keepCardVisible, 60);
    setTimeout(_keepCardVisible, 260);
    setTimeout(_keepCardVisible, 520);
    setTimeout(_keepCardVisible, 900);
  }
  function _placeOnce() {
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    raf(function () { _focusCurrentInHost(); });
    setTimeout(_focusCurrentInHost, 240);
  }

  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (!el || !el.tagName) return;
    var tag = el.tagName.toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return;
    if (!_cardListOf(el)) return;
    _editOn();
    _placeOnce();
  }, true);

  document.addEventListener('focusout', function () {
    // 从一条字卡切到另一条时中间会先失焦，稍等一下再判断，避免布局闪一下
    setTimeout(function () {
      var el = document.activeElement;
      if (!el || !el.tagName || !document.contains(el) || !_cardListOf(el)) { _editOff(); }
    }, 180);
  }, true);

  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', function () {
      if (document.activeElement && _cardListOf(document.activeElement)) _schedule();
    });
  }

  // 兜底：焦点早已离开字卡、或那条输入框已被移除，就把临时布局清干净，绝不残留到别的页面
  setInterval(function () {
    try {
      if (!_inEditMode()) return;
      var el = document.activeElement;
      if (!el || !el.tagName || !document.contains(el) || !_cardListOf(el)) { _editOff(); }
    } catch (e) {}
  }, 1200);
})();
