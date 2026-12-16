
// ── 加载守护：若 8 秒后应用仍未挂载（老内核解析失败/异常），给出可见提示而非无声空白页 ──
(function () {
  function showFail() {
    var el = document.getElementById('app');
    if (!el || el.getAttribute('v-cloak') === null) return; // 已正常挂载
    if (document.getElementById('__boot_fail')) return;
    var d = document.createElement('div');
    d.id = '__boot_fail';
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#F2F2F7;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;padding:30px;text-align:center;font-size:15px;color:#1C1C1E;line-height:2;';
    d.innerHTML = '<div style="font-size:42px;margin-bottom:10px;">\u26A0\uFE0F</div>'
      + '<div style="font-weight:700;font-size:17px;">\u9875\u9762\u52A0\u8F7D\u5931\u8D25</div>'
      + '<div style="color:#666;font-size:13px;margin-top:8px;">\u5F53\u524D\u6D4F\u89C8\u5668\u5185\u6838\u8FC7\u65E7\u6216\u7F51\u7EDC\u5F02\u5E38<br>\u8BF7\u6362\u7528\u6700\u65B0\u7248 Chrome / Safari / \u5FAE\u4FE1\u5185\u7F6E\u6D4F\u89C8\u5668\u6253\u5F00<br>\u6216\u70B9\u51FB\u4E0B\u65B9\u6309\u94AE\u91CD\u8BD5</div>'
      + '<button onclick="location.reload()" style="margin-top:20px;padding:10px 36px;border:none;border-radius:20px;background:#07C160;color:#fff;font-size:15px;">\u91CD\u65B0\u52A0\u8F7D</button>';
    document.body.appendChild(d);
  }
  window.addEventListener('load', function () { setTimeout(showFail, 8000); });
  window.addEventListener('error', function (e) { try { console.warn('页面脚本错误：', e.message); } catch (x) {} });
})();
