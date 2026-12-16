
/* ===== Supabase 登录 / 注册双模块：本地直开也能用 ===== */
(function () {
  'use strict';

  /* ① 填入你的 Supabase 信息 -------------------------------- */
  var SUPABASE_URL = 'https://hefqyeyzkozbrcwskplk.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_LTfa4pizRBgH906MOVQBlg_E5wIiIJs';
  /* ---------------------------------------------------------- */

  var SESSION_KEY = 'an_supabase_session';
  var sb = null;

  // 优先使用官方库（若已加载），开启会话持久化
  try {
    if (window.supabase && window.supabase.createClient) {
      sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
  } catch (e) { sb = null; }

  // ---- 安全门 / 登录界面（结构为 body 顶部静态标记：链接转 APP 的静态快照同样最先出现）----
  function E(id) { return document.getElementById(id); }
  var gate = E('an-gate'), paneCheck = E('an-gate-check'), paneBan = E('an-gate-ban'), paneGateLogin = E('an-gate-loginpane');
  var gateCheckText = E('an-gate-check-text'), gateRetry = E('an-gate-retry');
  var tabLogin = E('sb-tab-login'), tabReg = E('sb-tab-reg');
  var paneLogin = E('sb-pane-login'), paneReg = E('sb-pane-reg');
  var lEmail = E('sb-l-email'), lPass = E('sb-l-pass'), lMsg = E('sb-l-msg'), lBtn = E('sb-l-btn');
  var rEmail = E('sb-r-email'), rPass = E('sb-r-pass'), rMsg = E('sb-r-msg'), rBtn = E('sb-r-btn');
  var gateNotice = E('an-gate-notice');

  var _gateBanned = false;   // 已判定封禁：恒锁死，忽略一切登录态事件
  var _gateBusy = false;     // 检测进行中

  // 登录页顶部提示条：删号提醒等
  function showNotice(text) {
    if (!gateNotice) return;
    gateNotice.textContent = text || '';
    gateNotice.style.display = text ? 'block' : 'none';
  }
  function hideNotice() { showNotice(''); }

  function gateSetPane(p) {
    [paneCheck, paneBan, paneGateLogin].forEach(function (el) { if (el) el.classList.remove('is-on'); });
    if (p) p.classList.add('is-on');
  }
  function gateLockDom() { try { document.documentElement.classList.add('an-gate-lock'); } catch (e) {} }
  function gateUnlockDom() { try { document.documentElement.classList.remove('an-gate-lock'); } catch (e) {} }
  // 检测页（应用此时仍被 an-gate-lock 整体隐藏）
  function showCheckPane() {
    _gateBanned = false;
    gateLockDom(); gate.style.display = 'flex';
    if (gateRetry) gateRetry.style.display = 'none';
    if (gateCheckText) gateCheckText.textContent = '正在检测账号状态…';
    gateSetPane(paneCheck);
  }
  function showBanPane() {
    _gateBanned = true;
    hideNotice();
    gateLockDom(); gate.style.display = 'flex';
    gateSetPane(paneBan);
  }
  function showLoginPane() {
    _gateBanned = false;
    gateLockDom(); gate.style.display = 'flex';
    gateSetPane(paneGateLogin);
  }
  // ── 系统权限：麦克风 / 摄像头 ──
  //   网页里只能通过 getUserMedia 触发手机系统的权限询问；已授权的不会重复打扰。
  //   进入应用时先整体问一次，之后每次录音 / 语音通话 / 视频通话前再检测一次。
  (function () {
    function _supported() {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    }
    function _stateOf(name) {
      return new Promise(function (resolve) {
        try {
          if (!navigator.permissions || !navigator.permissions.query) { return resolve('unknown'); }
          navigator.permissions.query({ name: name }).then(function (r) {
            resolve((r && r.state) || 'unknown');
          }).catch(function () { resolve('unknown'); });
        } catch (e) { resolve('unknown'); }
      });
    }
    var _pending = {};
    function _askOne(kind) {
      // 同一种权限正在询问时复用同一个请求，避免连续点击叠出多个系统弹窗
      if (_pending[kind]) { return _pending[kind]; }
      var _p = new Promise(function (resolve) {
        if (!_supported()) { return resolve({ ok: true, unsupported: true }); }
        var _name = kind === 'cam' ? 'camera' : 'microphone';
        _stateOf(_name).then(function (st) {
          if (st === 'granted') { return resolve({ ok: true, granted: true }); }
          var _constraints = kind === 'cam'
            ? { video: true, audio: false }
            : { audio: true, video: false };
          navigator.mediaDevices.getUserMedia(_constraints).then(function (stream) {
            try { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
            resolve({ ok: true });
          }).catch(function (err) {
            resolve({ ok: false, name: (err && err.name) || 'Error' });
          });
        });
      });
      _pending[kind] = _p;
      _p.then(function () { _pending[kind] = null; }, function () { _pending[kind] = null; });
      return _p;
    }
    // kind: 'mic' | 'cam' | 'both'
    window.__anAskMediaPerm = function (kind) {
      var _kind = String(kind || 'mic');
      if (_kind === 'both') {
        return _askOne('mic').then(function (mic) {
          return _askOne('cam').then(function (cam) { return { mic: mic, cam: cam }; });
        });
      }
      return _askOne(_kind);
    };
    // 返回 Promise<boolean>：true = 已可用（含设备不支持，交给后续流程自己处理）
    window.__anEnsureMicPerm = function () {
      return window.__anAskMediaPerm('mic').then(function (r) { return !!(r && (r.ok || r.unsupported)); });
    };
    window.__anEnsureCamPerm = function () {
      return window.__anAskMediaPerm('cam').then(function (r) { return !!(r && (r.ok || r.unsupported)); });
    };
    // 进入应用时问一次：麦克风先问，再问摄像头；失败不弹应用内提示
    var _entryAsked = false;
    window.__anEntryMediaPerms = function () {
      if (_entryAsked) { return; }
      _entryAsked = true;
      try { window.__anAskMediaPerm('both'); } catch (e) {}
    };
  })();
    // 检测全部通过 → 解锁进入使用页（不会经过登录页，也不会闪现）
  var _waitAppBound = false;
  function _hideGateNow() {
    hideNotice();
    gateUnlockDom();
    gate.style.display = 'none';
    // 解锁后补几次 resize，确保布局/高度全部重新计算
    [0, 300, 1000].forEach(function (t) {
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }, t);
    });
    // 麦克风 / 摄像头权限不在进入时请求：只在真正拨打（或接通）语音 / 视频通话时检测
  }
  // 文件本身很大（内含数 MB 字体），检测往往比应用脚本先跑完。
  // 这时如果立刻摘掉安全门，中间会空一下或闪一下白，所以先留在检测页，
  // 等应用真正挂载（__anAppReady）再切；最多等 15 秒兜底，绝不把人困在门口。
  function hideGate() {
    if (window.__anAppReady) { _hideGateNow(); return; }
    if (gateCheckText) gateCheckText.textContent = '正在载入，马上就好…';
    gateLockDom(); gate.style.display = 'flex';
    gateSetPane(paneCheck);
    if (_waitAppBound) { return; }
    _waitAppBound = true;
    var _go = function () {
      if (!_waitAppBound) { return; }
      _waitAppBound = false;
      try { document.removeEventListener('an-app-ready', _go); } catch (e) {}
      _hideGateNow();
    };
    try { document.addEventListener('an-app-ready', _go); } catch (e) {}
    setTimeout(function () { if (_waitAppBound && !window.__anAppReady) { _go(); } }, 15000);
  }
  function switchTab(isLogin) {
    paneLogin.style.display = isLogin ? '' : 'none';
    paneReg.style.display = isLogin ? 'none' : '';
    tabLogin.style.background = isLogin ? 'rgba(255,255,255,.9)' : 'transparent';
    tabLogin.style.color = isLogin ? '#2E3238' : '#6E747D';
    tabLogin.style.boxShadow = isLogin ? '0 2px 8px rgba(60,70,90,.08)' : 'none';
    tabReg.style.background = isLogin ? 'transparent' : 'rgba(255,255,255,.9)';
    tabReg.style.color = isLogin ? '#6E747D' : '#2E3238';
    tabReg.style.boxShadow = isLogin ? 'none' : '0 2px 8px rgba(60,70,90,.08)';
    lMsg.textContent = ''; rMsg.textContent = '';
  }
  tabLogin.addEventListener('click', function () { switchTab(true); });
  tabReg.addEventListener('click', function () { switchTab(false); });

  // ---- 内置通道：不依赖外部库，本地直接打开也能用 ----
  function api(path, opts) {
    opts = opts || {};
    var headers = { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
    if (opts.token) headers['Authorization'] = 'Bearer ' + opts.token;
    return fetch(SUPABASE_URL.replace(/\/$/, '') + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.text().then(function (txt) {
        var d = null;
        try { d = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (!r.ok) {
          var err = new Error((d && (d.msg || d.message || d.error_description)) || ('请求失败(' + r.status + ')'));
          err.status = r.status;
          err.code = d && (d.error_code || d.code);
          throw err;
        }
        return d;
      });
    });
  }
  function saveSession(d) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: Date.now() + ((d.expires_in || 3600) * 1000) - 60000
      }));
    } catch (e) {}
  }
  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
  }
  function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  function doSignIn(email, pass) {
    if (sb) {
      return withTimeout(sb.auth.signInWithPassword({ email: email, password: pass }), 8000).then(function (r) {
        if (r.error) throw r.error;
        return r.data && r.data.session;
      });
    }
    return withTimeout(api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: pass } }), 8000)
      .then(function (d) { saveSession(d); return d; });
  }
  function doSignUp(email, pass) {
    if (sb) {
      return withTimeout(sb.auth.signUp({ email: email, password: pass }), 8000).then(function (r) {
        if (r.error) throw r.error;
        return r.data || null;
      });
    }
    return withTimeout(api('/auth/v1/signup', { method: 'POST', body: { email: email, password: pass } }), 8000)
      .then(function (d) { if (d && d.access_token) saveSession(d); return d || null; });
  }
  function verifySession() {
    var s = readSession();
    if (!s || !s.access_token) return Promise.resolve(false);
    if (s.expires_at && Date.now() < s.expires_at) {
      return api('/auth/v1/user', { token: s.access_token }).then(function () { return true; })
        .catch(function (e) {
          if (e.status === 401 || e.status === 403) { clearSession(); return false; }
          return true; // 网络异常不踢人
        });
    }
    if (!s.refresh_token) { clearSession(); return Promise.resolve(false); }
    return api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })
      .then(function (d) { saveSession(d); return true; })
      .catch(function () { clearSession(); return false; });
  }

  function errText(e) {
    var m = String((e && (e.message || e.msg)) || '');
    var code = String((e && e.code) || '');
    // 真正的网络超时/断网，只有这两种情况才提示网络问题
    if ((e && e.isTimeout) || /timeout|timed out|请求超时/i.test(m)) return '网络超时，请检查网络后重试';
    if (/failed to fetch|networkerror|load failed|network error|网络连接/i.test(m)) return '网络连接失败，请检查网络后重试';
    // 封禁（Supabase 返回 user_banned 或消息里带 banned）
    if (/banned|user_banned|封禁/i.test(m) || /^user_banned$/i.test(code)) return '此账号已被封禁';
    if (/email not confirmed/i.test(m) || code === 'email_not_confirmed') return '邮箱尚未验证，请先到邮箱完成验证';
    // 部分项目会明确返回“用户不存在”，能识别就直接提示去注册
    if (/user not found|user_not_found|no such user|user.*does not exist/i.test(m + ' ' + code)) return '账号不存在，请先注册';
    // Supabase 出于防枚举，邮箱不存在和密码错误都返回 invalid_credentials，无法再细分
    if (/invalid login credentials|invalid password|invalid_credentials/i.test(m + ' ' + code)) {
      return '账号不存在或密码错误；如果还没注册，请先点上方「注册」';
    }
    if (/user already registered|already exists|user_already_exists/i.test(m + ' ' + code)) return '账号已存在，可以直接登录';
    if (/password should be at least/i.test(m)) return '密码至少 6 位';
    if (/rate limit|over_email_send_rate_limit|too many/i.test(m + ' ' + code)) return '操作太频繁，请稍后再试';
    // v1.0.157 后台白名单（allowed_emails / before-user-created Hook）拦截时的提示
    if (/whitelist|white_list|allowed_email|not allowed|not_allowed|not in the list|白名单|不在名单|禁止注册|不允许注册/i.test(m + ' ' + code)) return '该邮箱不在白名单内，禁止注册';
    if (/database error saving new user/i.test(m)) return '注册失败：该邮箱可能不在白名单内，请联系管理员';
    return m || '操作失败，请稍后重试';
  }
  function busy(btn, on, text) { btn.disabled = !!on; btn.textContent = on ? '请稍候…' : text; }

  function onLogin() {
    var email = (lEmail.value || '').trim(), pass = lPass.value || '';
    if (!email || !pass) { lMsg.textContent = '请填写邮箱和密码'; return; }
    lMsg.textContent = ''; busy(lBtn, true, '登 录');
    doSignIn(email, pass).then(function (s) {
      if (!s) { lMsg.textContent = '登录失败，请重试'; busy(lBtn, false, '登 录'); return; }
      // 登录成功 → 回到检测页做完整检测（账号存在 + 是否封禁），通过前绝不进入应用
      busy(lBtn, false, '登 录');
      runGate(false);
    }).catch(function (e) {
      busy(lBtn, false, '登 录');
      if (isBannedErr(e)) { showBanPane(); return; }
      lMsg.textContent = errText(e);
    });
  }
  function onRegister() {
    var email = (rEmail.value || '').trim(), pass = rPass.value || '';
    if (!email || !pass) { rMsg.textContent = '请填写邮箱和密码'; return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { rMsg.textContent = '请输入正确的邮箱地址'; return; }
    if (pass.length < 6) { rMsg.textContent = '密码至少 6 位'; return; }
    rMsg.textContent = ''; hideNotice(); busy(rBtn, true, '注 册');
    doSignUp(email, pass).then(function (data) {
      busy(rBtn, false, '注 册');
      var session = data && (data.session || (data.access_token ? data : null));
      var user = data && (data.user || (data.id ? data : null));
      var identities = user && user.identities;
      // Supabase 开了「防邮箱枚举」时，已存在账号会返回 identities: [] 的假成功
      if (!session && identities && identities.length === 0) {
        lEmail.value = email;
        switchTab(true);
        lMsg.style.color = '#A85A5A';
        lMsg.textContent = '账号已存在，可以直接登录';
        return;
      }
      // 注册成功且已直接拿到会话 → 提示后进入使用页
      if (session) {
        rMsg.style.color = '#4F7A63';
        rMsg.textContent = '注册成功，正在进入…';
        setTimeout(function () { runGate(false); }, 1200);
        return;
      }
      // 注册成功，但 Supabase 要求先完成邮箱验证
      rMsg.style.color = '#4F7A63';
      rMsg.textContent = '注册成功，请先到邮箱完成验证，再回来登录';
      setTimeout(function () { switchTab(true); rMsg.style.color = '#A85A5A'; }, 2500);
    }).catch(function (e) {
      busy(rBtn, false, '注 册');
      if (isBannedErr(e)) { showBanPane(); return; }
      var m = String((e && (e.message || e.msg)) || '');
      if (/already registered|already exists|user_already_exists|registered/i.test(m)) {
        lEmail.value = email;
        switchTab(true);
        lMsg.style.color = '#A85A5A';
        lMsg.textContent = '账号已存在，可以直接登录';
        return;
      }
      rMsg.style.color = '#A85A5A';
      rMsg.textContent = errText(e);
    });
  }
  lBtn.addEventListener('click', onLogin);
  rBtn.addEventListener('click', onRegister);
  [lEmail, lPass].forEach(function (el) { el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); onLogin(); } }); });
  [rEmail, rPass].forEach(function (el) { el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); onRegister(); } }); });

  // ══════ 账号状态核验 ══════
  // 唯一依据是 Supabase Auth：后台删除账号 / 封禁账号，核验时都会立刻体现。
  // 不再并发探测不存在的业务表，避免一次进入发出十几个请求、长时间卡在“正在检测”。
  var AUTH_TIMEOUT = 9000;      // v1.0.154 单次网络核验上限放宽到 9 秒，慢网络不再一动就超时
  var RECHECK_MIN_GAP = 1500;   // 从后台切回时两次核验的最小间隔
  var _appUnlocked = false;

  function isNetworkErr(e) {
    var m = String((e && (e.message || e.msg)) || '');
    return !!(e && (e.isTimeout || e.name === 'AbortError')) ||
      /failed to fetch|networkerror|load failed|timeout|timed out|network|abort/i.test(m);
  }
  function isBannedErr(e) {
    var m = String((e && (e.message || e.msg)) || '');
    var code = String((e && e.code) || '');
    return /banned|user_banned|封禁/i.test(m) || /^user_banned$/i.test(code);
  }
  // 账号在 Supabase Auth 里已经不存在（后台删除）：GoTrue 返回 403/401，消息含 does not exist
  function isMissingUserErr(e) {
    var m = String((e && (e.message || e.msg)) || '');
    return /user from sub claim.*does not exist|user.*does not exist|user.*not found|user_not_found|no such user/i.test(m);
  }
  // 刷新令牌已失效（账号被删、会话被吊销）→ 一律按“登录态失效”处理
  function isRefreshGoneErr(e) {
    var m = String((e && (e.message || e.msg)) || '');
    return /invalid refresh token|refresh_token_not_found|refresh token not found|already used|session missing|invalid grant/i.test(m);
  }
  function tokenUid(token) {
    try {
      var p = String(token).split('.')[1];
      return JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))).sub || null;
    } catch (e) { return null; }
  }
  // 所有网络核验都套上硬超时：慢网络最多等 AUTH_TIMEOUT，绝不卡死在检测页
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        var err = new Error('请求超时，请检查网络');
        err.isTimeout = true; err.status = 0;
        reject(err);
      }, ms || AUTH_TIMEOUT);
      Promise.resolve(promise).then(function (v) {
        if (done) return; done = true; clearTimeout(timer); resolve(v);
      }, function (e) {
        if (done) return; done = true; clearTimeout(timer); reject(e);
      });
    });
  }
  // 封禁判定：Auth 的 banned_until 或 metadata 里的封禁标记
  function userBanned(user) {
    if (!user) return false;
    if (user.banned_until) {
      var t = Date.parse(user.banned_until);
      if (isNaN(t) || t > Date.now()) return true; // 有封禁截止时间且未到期（无法解析时按封禁处理）
    }
    var metas = [user.app_metadata, user.user_metadata, user.raw_app_meta_data, user.raw_user_meta_data];
    for (var i = 0; i < metas.length; i++) {
      var m = metas[i];
      if (!m || typeof m !== 'object') continue;
      if (m.banned === true || m.is_banned === true || m.blocked === true || m.disabled === true ||
          (typeof m.status === 'string' && /^(banned|blocked|disabled|封禁|已封禁)$/i.test(m.status))) return true;
    }
    return false;
  }
  // 同步读取 Supabase 官方库写入 localStorage 的会话（断网 / 本地直开 / 套壳 APP 也能秒读）
  function storedSupabaseSession() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('sb-') !== 0 || k.indexOf('auth-token') < 0) continue;
        var v = JSON.parse(localStorage.getItem(k) || 'null');
        if (v && v.access_token) return v;
        if (v && v.currentSession && v.currentSession.access_token) return v.currentSession;
      }
    } catch (e) {}
    return null;
  }
  // 读取本地会话：不发网络请求，读不到就是“未登录”
  function currentSession() {
    var local = readSession() || storedSupabaseSession();
    if (local && local.access_token) return Promise.resolve(local); // 有本地会话立即核验，不等库初始化
    if (!sb) return Promise.resolve(null);
    return withTimeout(sb.auth.getSession(), 800).then(function (res) {
      var s = res && res.data && res.data.session;
      return (s && s.access_token) ? s : null;
    }).catch(function () { return null; });
  }
  function fetchUser(token) {
    return withTimeout(api('/auth/v1/user', { token: token }), AUTH_TIMEOUT);
  }
  function refreshToken(rt) {
    return withTimeout(
      api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: rt } }),
      AUTH_TIMEOUT
    ).then(function (d) {
      if (!d || !d.access_token) throw new Error('session missing');
      saveSession(d);
      return d;
    });
  }
  // 核验结果：pass=正常 / login=未注册或已被删除 / ban=已封禁 / retry=网络异常
  function verifyAccount() {
    return currentSession().then(function (s) {
      if (!s || !s.access_token) return { state: 'login' };
      return fetchUser(s.access_token).then(function (user) {
        if (!user || !user.id) return { state: 'login' };
        return { state: userBanned(user) ? 'ban' : 'pass' };
      }).catch(function (e) {
        if (isNetworkErr(e)) return { state: 'retry' };
        if (isBannedErr(e)) return { state: 'ban' };
        if (isMissingUserErr(e)) return { state: 'login', reason: 'deleted' };
        // access_token 失效/过期：只尝试刷新一次
        if (!s.refresh_token) return { state: 'login', reason: 'expired' };
        return refreshToken(s.refresh_token).then(function (d) {
          if (d.user) return { state: userBanned(d.user) ? 'ban' : 'pass' };
          return fetchUser(d.access_token).then(function (u) {
            if (!u || !u.id) return { state: 'login', reason: 'deleted' };
            return { state: userBanned(u) ? 'ban' : 'pass' };
          }).catch(function (e3) {
            if (isNetworkErr(e3)) return { state: 'retry' };
            if (isBannedErr(e3)) return { state: 'ban' };
            if (isMissingUserErr(e3)) return { state: 'login', reason: 'deleted' };
            return { state: 'login', reason: 'expired' };
          });
        }).catch(function (e2) {
          if (isNetworkErr(e2)) return { state: 'retry' };
          if (isBannedErr(e2)) return { state: 'ban' };
          // 删除账号 / 吊销会话都会让 refresh token 直接失效
          if (isRefreshGoneErr(e2) || isMissingUserErr(e2)) return { state: 'login', reason: 'deleted' };
          return { state: 'login', reason: 'expired' };
        });
      });
    });
  }

  function gateCheckFail() {
    if (gateCheckText) gateCheckText.innerHTML = '可以这样解决：<br>① 点下面的「重新检测」重试，或换成流量 / Wi-Fi 再试<br>② 打开飞行模式，再关掉<br>③ 清理后台，开关一次飞行模式再进入<br>④ 实在不行挂梯子试试，或者用链接版<br><br>网络异常或检测超时，请检查网络后重试';
    if (gateRetry) gateRetry.style.display = '';
  }

  // ── 安全门主流程：每次进入 / 每次回到前台都快速核验一次 ──
  // ① 本地无会话 → 登录注册页（不发请求，秒开）；
  // ② /auth/v1/user 401（账号被后台删除 / 会话吊销）→ 清本地登录态 → 登录注册页；
  // ③ 已封禁（banned_until / metadata / 接口返回 banned）→ 禁止访问页；
  // ④ 网络异常或超时 → 停在检测页提示重试，绝不放行；
  // ⑤ 核验通过 → 直接进入使用页，不经过登录页。
  var _lastCheckAt = 0;

  function clearLoginState() {
    try { localStorage.removeItem(SESSION_KEY); } catch (x) {}
    if (sb) { try { sb.auth.signOut({ scope: 'local' }); } catch (x) {} }
  }
  function applyResult(res, silent) {
    _gateBusy = false;
    if (res.state === 'pass') {
      try { localStorage.setItem('an_gate_ok_at', String(Date.now())); } catch (e) {}
      if (!silent) { _appUnlocked = true; hideGate(); }
      return;
    }
    if (res.state === 'ban') { _appUnlocked = false; showBanPane(); return; }
    if (res.state === 'login') {
      _appUnlocked = false;
      clearLoginState();
      showLoginPane();
      // 后台删除账号：直接回登录/注册页，并明确提示重新注册
      showNotice(res.reason === 'deleted' ? '你的账号已被删除，请重新注册' : '');
      return;
    }
    if (!silent) gateCheckFail(); // 网络异常才提示重试；后台复核失败不打断当前使用
  }
  function runGate(silent) {
    if (_gateBusy || _gateBanned) return Promise.resolve();
    _gateBusy = true;
    _lastCheckAt = Date.now();
    if (!silent) showCheckPane();
    var _tries = 0;
    // v1.0.154 稳定性：网络抖动时先自动重试两次，仍失败且有本地登录态就先进应用，
    // 再在后台静默复核；断网时不再把用户拦在检测页，联网后一旦发现封禁/删号仍会立刻生效。
    var _attempt = function () {
      return verifyAccount().then(function (res) {
        if (res && res.state === 'retry' && _tries < 2) {
          _tries++;
          if (!silent && gateCheckText) gateCheckText.innerHTML = '网络有点慢，正在自动重试（第 ' + (_tries + 1) + ' 次）…';
          return new Promise(function (r) { setTimeout(r, 500 * _tries); }).then(_attempt);
        }
        if (res && res.state === 'retry' && !silent) {
          var _has = false;
          try { var _l = readSession() || storedSupabaseSession(); _has = !!(_l && _l.access_token); } catch (e) {}
          if (_has) {
            _gateBusy = false;
            _appUnlocked = true;
            hideGate();
            setTimeout(function () { try { runGate(true); } catch (e) {} }, 1200);
            return;
          }
        }
        applyResult(res, !!silent);
      });
    };
    return _attempt().catch(function () {
      _gateBusy = false;
      if (!silent) {
        var _has2 = false;
        try { var _l2 = readSession() || storedSupabaseSession(); _has2 = !!(_l2 && _l2.access_token); } catch (e) {}
        if (_has2) {
          _appUnlocked = true;
          hideGate();
          setTimeout(function () { try { runGate(true); } catch (e) {} }, 1200);
          return;
        }
        gateCheckFail();
      }
    });
  }

  if (gateRetry) {
    gateRetry.addEventListener('click', function () { runGate(false); });
  }

  // 从后台切回 / 内存恢复 / 重新聚焦时快速复核：被删号或封禁会立刻跳对应页面
  function recheckOnResume() {
    if (!_appUnlocked || document.hidden) return;
    if (Date.now() - _lastCheckAt < RECHECK_MIN_GAP) return;
    runGate(true);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) recheckOnResume(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) recheckOnResume(); });
  window.addEventListener('focus', recheckOnResume);

  // 进入页面立即核验一次：登录态、封禁、删号都按上面的规则分流
  runGate(false);
})();
