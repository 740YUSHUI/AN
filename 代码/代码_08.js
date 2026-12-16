
/* 混淆成一行乱码的业务代码 */
const {
  createApp,
  ref,
  reactive,
  computed,
  watch,
  nextTick,
  onMounted,
  onUpdated,
  toRaw
} = Vue;
// ════════════════════════════════════════
// MomentsMediaDB：朋友圈媒体存储系统（独立 IndexedDB 存储）
// ════════════════════════════════════════
class MomentsMediaDB {
  constructor() {
    this.DB_NAME = 'AnMoments_media';
    this.DB_VERSION = 1;
    this.STORE = 'media_blobs';
    this.db = null;
    this._ready = this._open();
  }
  _open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.STORE)) {
          db.createObjectStore(this.STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = e => { this.db = e.target.result; resolve(); };
      req.onerror = () => reject(req.error);
    });
  }
  async ready() { await this._ready; }
  async put(id, file) {
    await this.ready();
    const arrayBuffer = await file.arrayBuffer();
    const type = file.type || 'video/mp4';
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(this.STORE, 'readwrite');
      tx.objectStore(this.STORE).put({ id, buffer: arrayBuffer, type });
      tx.oncomplete = () => resolve(id);
      tx.onerror = () => reject(tx.error);
    });
  }
  async getObjectURL(id) {
    await this.ready();
    return new Promise(resolve => {
      const tx = this.db.transaction(this.STORE, 'readonly');
      const req = tx.objectStore(this.STORE).get(id);
      req.onsuccess = () => {
        const rec = req.result;
        if (rec && rec.buffer) {
          const blob = new Blob([rec.buffer], { type: rec.type || 'video/mp4' });
          resolve(URL.createObjectURL(blob));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  }
  async delete(id) {
    await this.ready();
    return new Promise(resolve => {
      const tx = this.db.transaction(this.STORE, 'readwrite');
      tx.objectStore(this.STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }
  async clear() {
    await this.ready();
    return new Promise(resolve => {
      const tx = this.db.transaction(this.STORE, 'readwrite');
      tx.objectStore(this.STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }
  async getAllRecords() {
    await this.ready();
    return new Promise(resolve => {
      const tx = this.db.transaction(this.STORE, 'readonly');
      const req = tx.objectStore(this.STORE).getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        const out = [];
        rows.forEach(r => {
          try {
            out.push({
              id: r.id,
              type: r.type || 'video/mp4',
              base64: MomentsMediaDB.abToBase64(r.buffer)
            });
          } catch (e) {
            console.warn('媒体编码失败', r.id, e);
          }
        });
        resolve(out);
      };
      req.onerror = () => resolve([]);
    });
  }
  async putRecord(rec) {
    await this.ready();
    if (!rec || !rec.id || !rec.base64) return;
    try {
      const buffer = MomentsMediaDB.base64ToAb(rec.base64);
      return this.put(rec.id, new Blob([buffer], { type: rec.type || 'video/mp4' }));
    } catch (e) {
      console.warn('媒体还原失败', rec.id, e);
    }
  }
  static abToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  static base64ToAb(b64) {
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
}
window._momentsMediaDB = new MomentsMediaDB();

class AppIDB {
  constructor() {
    this.DB_NAME = "AnApp_db";
    this.DB_VERSION = 1;
    this.STORE = "kv";
    this._db = null;
    this._cache = new Map();
    this._initPromise = null;
    this._loadFailed = false;
  }
  isLoadFailed() {
    return this._loadFailed;
  }
  init() {
    if (this._initPromise) {
      return this._initPromise;
    }
    this._initPromise = new Promise(_0x31a040 => {
      var _0x475a3c;
      try {
        _0x475a3c = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      } catch (_0x2cb9c7) {
        console.warn("AppIDB 不可用：", _0x2cb9c7);
        this._loadFailed = true;
        _0x31a040();
        return;
      }
      _0x475a3c.onupgradeneeded = _0x559545 => {
        const _0x2f93d7 = _0x559545.target.result;
        if (!_0x2f93d7.objectStoreNames.contains(this.STORE)) {
          _0x2f93d7.createObjectStore(this.STORE);
        }
      };
      _0x475a3c.onerror = () => {
        console.warn("AppIDB 打开失败");
        this._loadFailed = true;
        _0x31a040();
      };
      _0x475a3c.onsuccess = _0x40e1c4 => {
        this._db = _0x40e1c4.target.result;
        this._db.onversionchange = () => {
          try {
            this._db.close();
          } catch (_0x1d687f) {}
          this._db = null;
        };
        // 修复：不再全量 getAll() 预读，避免大数据量把 iOS WKWebView 主线程压死。
        // 数据改为按 key 懒加载（见 get / getAsync）。
        this._migrateOldData().then(_0x31a040).catch(_0x31a040);
      };
    });
    return this._initPromise;
  }
  async _migrateOldData() {
    try {
      const _0x4e3527 = "an_bak::";
      const _0x3240bd = [];
      let _0x8e2d71 = 0;
      const _0x3c9f0a = 50;
      for (let _0x5362b0 = 0; _0x5362b0 < localStorage.length; _0x5362b0++) {
        if (_0x8e2d71 >= _0x3c9f0a) {
          break;
        }
        const _0x4d5454 = localStorage.key(_0x5362b0);
        if (_0x4d5454 && _0x4d5454.startsWith(_0x4e3527)) {
          const _0x2ab1bf = _0x4d5454.slice(_0x4e3527.length);
          if (!this._cache.has(_0x2ab1bf)) {
            try {
              const _0x5f178f = localStorage.getItem(_0x4d5454);
              const _0x143c3e = JSON.parse(_0x5f178f);
              this._cache.set(_0x2ab1bf, _0x143c3e);
              await this._idbSet(_0x2ab1bf, _0x143c3e);
            } catch (_0x16d5f7) {}
          }
          _0x3240bd.push(_0x4d5454);
          _0x8e2d71++;
        }
      }
      _0x3240bd.forEach(_0x3c0090 => {
        try {
          localStorage.removeItem(_0x3c0090);
        } catch (_0x21eaf0) {}
      });
    } catch (_0x666e87) {}
    if (this._cache.has("an_data") && !this._cache.has("an_contacts")) {
      const _0x5c238e = this._cache.get("an_data");
      if (_0x5c238e) {
        if (_0x5c238e.contacts) {
          this.set("an_contacts", _0x5c238e.contacts);
        }
        if (_0x5c238e.groups) {
          this.set("an_groups", _0x5c238e.groups);
        }
        if (_0x5c238e.myProfile) {
          this.set("an_myProfile", _0x5c238e.myProfile);
        }
        if (_0x5c238e.globalConfig) {
          this.set("an_globalConfig", _0x5c238e.globalConfig);
        }
      }
    }
  }
  get(_0x2f030e) {
    if (this._cache.has(_0x2f030e)) {
      return this._cache.get(_0x2f030e);
    }
    // 缓存没有：触发一次异步读取回填缓存，不阻塞当前调用，本次先返回 null。
    if (this._db) {
      try {
        const _0x4b23a0 = this._db.transaction(this.STORE, "readonly");
        const _0x1d3b44 = _0x4b23a0.objectStore(this.STORE).get(_0x2f030e);
        _0x1d3b44.onsuccess = () => {
          if (_0x1d3b44.result !== undefined) {
            this._cache.set(_0x2f030e, _0x1d3b44.result);
          }
        };
      } catch (_0x5c1848) {}
    }
    return null;
  }
  // 新增：真正的异步读取（给启动加载用）。有缓存直接返回缓存；没有则等 IndexedDB 读取完成。
  async getAsync(_0x2f030e) {
    if (this._cache.has(_0x2f030e)) {
      return this._cache.get(_0x2f030e);
    }
    if (!this._db) {
      return null;
    }
    return new Promise(_0x5a1bb3 => {
      try {
        const _0x2f6c67 = this._db.transaction(this.STORE, "readonly");
        const _0x35d0a1 = _0x2f6c67.objectStore(this.STORE).get(_0x2f030e);
        _0x35d0a1.onsuccess = () => {
          const _0x5b7f2f = _0x35d0a1.result;
          if (_0x5b7f2f !== undefined) {
            this._cache.set(_0x2f030e, _0x5b7f2f);
          }
          _0x5a1bb3(_0x5b7f2f === undefined ? null : _0x5b7f2f);
        };
        _0x35d0a1.onerror = () => _0x5a1bb3(null);
      } catch (_0x1e6f11) {
        _0x5a1bb3(null);
      }
    });
  }
  has(_0x4fccca) {
    return this._cache.has(_0x4fccca);
  }
  keys() {
    return Array.from(this._cache.keys());
  }
  set(_0x38a767, _0x9fd456) {
    this._cache.set(_0x38a767, _0x9fd456);
    this._idbSet(_0x38a767, _0x9fd456).catch(_0x21ed40 => console.warn("AppIDB set 失败:", _0x38a767, _0x21ed40));
  }
  setAsync(_0x41564, _0x455c51) {
    this._cache.set(_0x41564, _0x455c51);
    return this._idbSet(_0x41564, _0x455c51).catch(_0x551a1e => console.warn("AppIDB setAsync 失败:", _0x41564, _0x551a1e));
  }
  remove(_0x9e3f0) {
    this._cache.delete(_0x9e3f0);
    this._idbDelete(_0x9e3f0).catch(_0x3542a2 => console.warn("AppIDB remove 失败:", _0x9e3f0, _0x3542a2));
  }
  _idbSet(_0x2fb3a0, _0x1056d1) {
    return new Promise((_0x9dc282, _0x57feaa) => {
      if (!this._db) {
        _0x9dc282();
        return;
      }
      const _0x483a56 = this._db.transaction(this.STORE, "readwrite");
      _0x483a56.objectStore(this.STORE).put(_0x1056d1, _0x2fb3a0);
      _0x483a56.oncomplete = _0x9dc282;
      _0x483a56.onerror = () => _0x57feaa(_0x483a56.error);
    });
  }
  _idbDelete(_0x13b95f) {
    return new Promise((_0x5c778a, _0x13459c) => {
      if (!this._db) {
        _0x5c778a();
        return;
      }
      const _0x2098a5 = this._db.transaction(this.STORE, "readwrite");
      _0x2098a5.objectStore(this.STORE).delete(_0x13b95f);
      _0x2098a5.oncomplete = _0x5c778a;
      _0x2098a5.onerror = () => _0x13459c(_0x2098a5.error);
    });
  }
}
window._appIDB = new AppIDB();
const _appDbReady = window._appIDB.init();
window._splashDone = true;

// ── 大容量存储加强①：尽早申请持久化存储 ──
//    申请成功后，浏览器/WebView 会把本应用的数据标记为「持久」，
//    划到后台或系统清理时不再随意回收数据库，数据防丢能力向 555 看齐。
//    申请结果由系统策略决定，失败不影响任何现有功能（静默降级）。
try {
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().then(function (_ok) {
      try { console.log('[存储加强] 持久化存储申请:', _ok ? '已授予' : '未授予（系统策略决定，不影响使用）'); } catch (e) {}
    }).catch(function () {});
  }
} catch (e) {}
const idbSet = (_0x28d35b, _0x4e613a) => {
  window._appIDB.set(_0x28d35b, _0x4e613a);
  return Promise.resolve();
};
const idbGet = async _0x2ac172 => {
  await _appDbReady;
  return window._appIDB.get(_0x2ac172);
};
class AnDataManager {
  constructor() {
    this.K = {
      contacts: "an_contacts",
      groups: "an_groups",
      myProfile: "an_myProfile",
      globalConfig: "an_globalConfig",
      myMemes: "an_my_memes",
      pyqPosts: "an_pyq_posts",
      pyqFavs: "an_pyq_favs",
      pyqProfile: "an_pyq_profile",
      pyqSettings: "an_pyq_settings",
      pyqLog: "an_pyq_log",
      pinned: "an_pinned"
    };
  }
  get(_0x234984) {
    const k = this.K[_0x234984] || _0x234984;
    const val = window._appIDB ? window._appIDB.get(k) : null;
    if (val !== null && val !== undefined) {
      if (k === "an_my_memes" && Array.isArray(val) && val.length === 0) {
        try {
          const _lsMeme = localStorage.getItem(k);
          if (_lsMeme) {
            const _parsed = JSON.parse(_lsMeme);
            if (Array.isArray(_parsed) && _parsed.length > 0) { return _parsed; }
          }
        } catch (e) {}
      }
      return val;
    }
    try {
      const ls = localStorage.getItem(k);
      if (ls) return JSON.parse(ls);
    } catch (e) {}
    return null;
  }
  async getAsync(_0x234984) {
    const k = this.K[_0x234984] || _0x234984;
    let val = null;
    if (window._appIDB && window._appIDB.getAsync) {
      try {
        val = await window._appIDB.getAsync(k);
      } catch (e) {}
    }
    // 表情包自愈：库里被写成空数组、而 localStorage 里还留着上一份非空的时候，以非空那份为准，
    // 并把好的那份写回库 —— 历史上被「启动早期一次过早保存」清空过的设备，升级后也能自动找回
    if (k === "an_my_memes" && Array.isArray(val) && val.length === 0) {
      try {
        const _lsMeme = localStorage.getItem(k);
        if (_lsMeme) {
          const _parsed = JSON.parse(_lsMeme);
          if (Array.isArray(_parsed) && _parsed.length > 0) {
            val = _parsed;
            if (window._appIDB && window._appIDB.set) {
              try { window._appIDB.set(k, JSON.parse(JSON.stringify(_parsed))); } catch (e) {}
            }
          }
        }
      } catch (e) {}
    }
    if (val !== null && val !== undefined) return val;
    try {
      const ls = localStorage.getItem(k);
      if (ls) {
        const parsed = JSON.parse(ls);
        if (window._appIDB && window._appIDB.set) {
          window._appIDB.set(k, parsed);
        }
        return parsed;
      }
    } catch (e) {}
    return null;
  }
  save(_0x10c8aa, _0x44d9cb) {
    const k = this.K[_0x10c8aa] || _0x10c8aa;
    if (!k) {
      console.warn('AnDataManager.save 未知键:', _0x10c8aa);
      return;
    }
    // ── 大容量存储加强②：写保护闸门（移植自 555 的主数据写保护思路）──
    //    当 IndexedDB 打开失败或尚未就绪时，禁止把「空的联系人/群聊列表」写下去。
    //    防的场景：页面刚启动、数据库还没读完就触发了一次保存，
    //    空列表覆盖掉真实数据 —— 这是聊天应用最常见的「数据莫名其妙全没了」的根因。
    //    数据库正常就绪时该闸门完全不介入，用户手动删光联系人仍然照常保存。
    try {
      if ((_0x10c8aa === 'contacts' || _0x10c8aa === 'groups') && Array.isArray(_0x44d9cb)) {
        const _idb = window._appIDB;
        const _loadFailed = !!(_idb && typeof _idb.isLoadFailed === 'function' && _idb.isLoadFailed());
        const _notReady = !_idb || !_idb._db;
        if ((_loadFailed || _notReady) && _0x44d9cb.length === 0) {
          console.warn('[写保护] 数据库未就绪/加载失败，跳过空的联系人/群聊写入，防止误覆盖真实数据');
          return;
        }
      }
      // 头像丢失修复④：「我的资料」同样纳入保护。
      // 数据库没就绪/加载失败时，禁止用「没头像的默认资料」覆盖已存在的头像：
      // 遇到这种保存，自动把本地已存的头像合并回去再写，其它字段照常保存。
      if (_0x10c8aa === 'myProfile' && _0x44d9cb && typeof _0x44d9cb === 'object') {
        const _idb2 = window._appIDB;
        const _loadFailed2 = !!(_idb2 && typeof _idb2.isLoadFailed === 'function' && _idb2.isLoadFailed());
        const _notReady2 = !_idb2 || !_idb2._db;
        if ((_loadFailed2 || _notReady2) && (!_0x44d9cb.face || String(_0x44d9cb.face).length < 100)) {
          try {
            const _oldProfile = JSON.parse(localStorage.getItem(k) || 'null');
            if (_oldProfile && _oldProfile.face && String(_oldProfile.face).length > 100) {
              _0x44d9cb = Object.assign({}, _0x44d9cb, { face: _oldProfile.face });
            }
          } catch (e) {}
        }
      }
    } catch (e) {}
    let cleanVal = _0x44d9cb;
    let _json = null;
    try {
      _json = JSON.stringify(_0x44d9cb);
      cleanVal = JSON.parse(_json);
    } catch (e) {
      _json = null;
    }
    if (window._appIDB && window._appIDB.set) {
      window._appIDB.set(k, cleanVal);
    }
    try {
      // 数据体积很大时（例如几百个表情包）不要再往 localStorage 里塞一份：
      // 一是会被浏览器 5MB 配额挡回来白跑一趟，二是要多字符串化一次让页面明显卡顿。
      if (_json && _json.length < 1500000) {
        localStorage.setItem(k, _json);
      } else {
        localStorage.removeItem(k);
      }
    } catch (e) {}
  }
}
window._anDM = new AnDataManager();

// ══════════════════════════════════════════════════════════════
// 聊天图片独立库（根治「发照片闪退」）
//   病根：每次存盘都把「全部聊天记录（含所有图片 base64）」整体序列化两三份，
//         聊天图片一多，瞬间吃掉几十 MB 内存，安卓中低端机直接闪退。
//   方案：存盘时把图片从聊天记录里「搬」到独立库（按消息编号一件一件存），
//         聊天记录里只留一个编号；启动后再按编号把图片取回内存。
//         内存里的数据结构完全不变，所以渲染、搜索、导出全都不受影响；
//         变的只是「落到磁盘上的那份」——从几十 MB 变成几百 KB 的文字。
// ══════════════════════════════════════════════════════════════
const _chatImgPrefix = "an_img_";
const _chatImgSaved = new Set();      // 本次会话已写进库的图片编号（避免重复写）
const _chatImgIsData = s => typeof s === 'string' && s.length > 20000 && s.slice(0, 5) === 'data:';
const _chatImgRefOf = (c, m) => 'i_' + String(c && c.id || '').slice(0, 24) + '_' + String(m && m.id || '').slice(0, 24);
// 图片直接用底层写库，绕过内存缓存（否则几千张图会原样再复制一份进内存）
const _chatImgPut = (key, val) => new Promise(res => {
  try {
    const db = window._appIDB && window._appIDB._db;
    if (!db) { res(false); return; }
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(val, key);
    tx.oncomplete = () => res(true);
    tx.onerror = () => res(false);
    tx.onabort = () => res(false);
  } catch (e) { res(false); }
});
const _chatImgGet = key => new Promise(res => {
  try {
    const db = window._appIDB && window._appIDB._db;
    if (!db) { res(null); return; }
    const tx = db.transaction('kv', 'readonly');
    const rq = tx.objectStore('kv').get(key);
    rq.onsuccess = () => res(rq.result === undefined ? null : rq.result);
    rq.onerror = () => res(null);
  } catch (e) { res(null); }
});
// 收集待搬迁的图片（不复制整段聊天，只挑带图片的消息）
const _chatImgCollect = arr => {
  const out = [];
  if (!Array.isArray(arr)) { return out; }
  arr.forEach(c => {
    if (!c || !Array.isArray(c.messages) || c.sessionDeleted === true) { return; }
    c.messages.forEach(m => {
      if (!m) { return; }
      // 快速跳过：连长度都不够的消息不可能含图片，直接略过（几十万条记录时不至于拖慢存盘）
      const _bl = m.body ? m.body.length : 0;
      const _tl = m.thumb ? m.thumb.length : 0;
      const _sl = m.src ? m.src.length : 0;
      if (_bl < 20001 && _tl < 20001 && _sl < 20001) { return; }
      const body = _chatImgIsData(m.body) ? m.body : '';
      const thumb = _chatImgIsData(m.thumb) ? m.thumb : '';
      const src = _chatImgIsData(m.src) ? m.src : '';
      if (body || thumb || src) {
        out.push({ ref: _chatImgRefOf(c, m), body, thumb, src });
      }
    });
  });
  return out;
};
// 分批写库（每次最多 40 张，避免一次性长时间占用导致界面卡死）；
// 返回「已安全落库」的编号集合 —— 没落库的图片绝不在聊天记录里删掉，宁可大也不丢图
const _chatImgFlush = async (items, limit) => {
  const ok = new Set();
  let left = limit || 40;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (_chatImgSaved.has(it.ref)) { ok.add(it.ref); continue; }
    if (left <= 0) { continue; }
    left--;
    const good = await _chatImgPut(_chatImgPrefix + it.ref, { body: it.body, thumb: it.thumb, src: it.src });
    if (good) {
      _chatImgSaved.add(it.ref);
      ok.add(it.ref);
    }
  }
  return ok;
};
// 生成「图片已搬走」的存档副本：只复制带图片的那几条消息，纯文字消息原样复用，不产生整包复制
const _chatImgStrip = (arr, okSet) => {
  if (!Array.isArray(arr)) { return arr; }
  return arr.map(c => {
    if (!c || !Array.isArray(c.messages)) { return c; }
    let changed = false;
    const ms = c.messages.map(m => {
      if (!m) { return m; }
      const body = _chatImgIsData(m.body) ? m.body : '';
      const thumb = _chatImgIsData(m.thumb) ? m.thumb : '';
      const src = _chatImgIsData(m.src) ? m.src : '';
      if (!body && !thumb && !src) { return m; }
      const ref = _chatImgRefOf(c, m);
      if (!okSet.has(ref)) { return m; }
      changed = true;
      const cp = Object.assign({}, m);
      if (body) { delete cp.body; }
      if (thumb) { delete cp.thumb; }
      if (src) { delete cp.src; }
      cp.imgRef = ref;
      return cp;
    });
    if (!changed) { return c; }
    const cc = Object.assign({}, c);
    cc.messages = ms;
    return cc;
  });
};
// ══════════════════════════════════════════════════════════════
// 导出 / 导入辅助工具（应用内进度条、图片与音乐库搬运）
// ══════════════════════════════════════════════════════════════
// 进度条：应用内自绘（不弹浏览器原生框，不会露出网址）
const _anProg = { box: null, title: null, bar: null, pct: null, note: null };
const _anProgShow = title => {
  try {
    if (!_anProg.box) {
      const wrap = document.createElement('div');
      wrap.id = 'an-progress-wrap';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.38);display:flex;align-items:center;justify-content:center;padding:24px;';
      const card = document.createElement('div');
      card.style.cssText = 'width:100%;max-width:300px;background:#fff;border-radius:14px;padding:18px 16px;box-shadow:0 8px 30px rgba(0,0,0,.18);';
      const t = document.createElement('div');
      t.style.cssText = 'font-size:15px;font-weight:600;color:#1A1A1A;margin-bottom:12px;';
      const track = document.createElement('div');
      track.style.cssText = 'height:6px;border-radius:4px;background:#F0F0F0;overflow:hidden;';
      const fill = document.createElement('div');
      fill.style.cssText = 'height:100%;width:0%;border-radius:4px;background:#333333;transition:width .25s ease;';
      track.appendChild(fill);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:12px;color:#8E8E93;';
      const p = document.createElement('div');
      const n = document.createElement('div');
      n.style.cssText = 'text-align:right;flex:1;margin-left:10px;word-break:break-all;';
      row.appendChild(p);
      row.appendChild(n);
      card.appendChild(t); card.appendChild(track); card.appendChild(row);
      wrap.appendChild(card);
      document.body.appendChild(wrap);
      _anProg.box = wrap; _anProg.title = t; _anProg.bar = fill; _anProg.pct = p; _anProg.note = n;
    }
    _anProg.box.style.display = 'flex';
    _anProg.title.textContent = title || '处理中…';
    _anProg.bar.style.width = '0%';
    _anProg.pct.textContent = '0%';
    _anProg.note.textContent = '';
  } catch (e) {}
};
const _anProgSet = (pct, note) => {
  try {
    const v = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if (_anProg.bar) { _anProg.bar.style.width = v + '%'; }
    if (_anProg.pct) { _anProg.pct.textContent = v + '%'; }
    if (note && _anProg.note) { _anProg.note.textContent = note; }
  } catch (e) {}
};
let _anProgTimer = null;
let _anProgGuard = null;
const _anProgHide = () => {
  try { if (_anProgTimer) { clearInterval(_anProgTimer); _anProgTimer = null; } } catch (e) {}
  try { if (_anProgGuard) { clearTimeout(_anProgGuard); _anProgGuard = null; } } catch (e) {}
  try { if (_anProg.box) { _anProg.box.style.display = 'none'; } } catch (e) {}
};
// 不知道总量、也没法分段的导入：先亮条，再慢慢爬，不让用户以为卡死
const _anProgAuto = (title, hint) => {
  try {
    _anProgShow(title);
    _anProgSet(6, hint || '正在处理…');
    if (_anProgTimer) { clearInterval(_anProgTimer); }
    let _p = 6;
    _anProgTimer = setInterval(() => {
      _p = Math.min(88, _p + Math.max(1, Math.round((88 - _p) / 8)));
      _anProgSet(_p, hint || '正在处理…');
    }, 260);
    /* 保险丝：万一哪条分支忘了关，最多 90 秒也自动收掉，绝不让这层遮罩把整页“锁死到只能刷新” */
    try { if (_anProgGuard) { clearTimeout(_anProgGuard); } } catch (e) {}
    _anProgGuard = setTimeout(() => { try { _anProgHide(); } catch (e) {} }, 90000);
  } catch (e) {}
};
/* v1.0.195 兜底：任何一步外部读取（数据库、文件、媒体）迟迟不给回应时，
   到点就按「这一步没有内容」继续往下走，绝不让备份/导入永远停在进度条上。 */
const _anDeadline = (_p, _ms, _fallback) => new Promise(resolve => {
  let _done = false;
  const _timer = setTimeout(() => { if (!_done) { _done = true; resolve(_fallback); } }, _ms);
  Promise.resolve(_p).then(
    v => { if (!_done) { _done = true; clearTimeout(_timer); resolve(v); } },
    e => { if (!_done) { _done = true; clearTimeout(_timer); resolve(_fallback); } }
  );
});

// 二进制 ⇄ base64（分块，避免大文件一次展开爆内存）
const _anAbToB64 = buf => {
  try {
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  } catch (e) { return ''; }
};
const _anB64ToAb = b64 => {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) { bytes[i] = bin.charCodeAt(i); }
  return bytes.buffer;
};

// 把「绕过缓存」写进库的聊天图片全部读出来，塞进导出数据里
// （不读的话导出的备份里只有图片编号、没有图片本体，导入后聊天图片全部显示不出来）
const _chatImgDumpInto = async (target, budgetBytes) => {
  let n = 0, skipped = 0, used = 0;
  const cap = budgetBytes || 160 * 1024 * 1024;
  try {
    const db = window._appIDB && window._appIDB._db;
    if (!db) { return { n: 0, skipped: 0 }; }
    const keys = await new Promise(res => {
      const out = [];
      try {
        const tx = db.transaction('kv', 'readonly');
        const rq = tx.objectStore('kv').openKeyCursor();
        rq.onsuccess = e => {
          const cur = e.target.result;
          if (cur) { out.push(cur.key); cur.continue(); } else { res(out); }
        };
        rq.onerror = () => res(out);
      } catch (e) { res(out); }
    });
    const _rows = [];
    for (const k of keys) {
      if (typeof k !== 'string' || k.indexOf(_chatImgPrefix) !== 0) { continue; }
      if (target[k] !== undefined) { continue; }
      const rec = await _chatImgGet(k);
      if (rec) { _rows.push({ k, rec, size: ((rec.body && rec.body.length) || 0) + ((rec.thumb && rec.thumb.length) || 0) }); }
    }
    // 小图先装、大图靠后：预算装不下时跳过剩下的大图并计数，不让整份备份爆掉
    _rows.sort((a, b) => a.size - b.size);
    for (const _r of _rows) {
      if (used + _r.size > cap) { skipped += _rows.length - _rows.indexOf(_r); break; }
      target[_r.k] = _r.rec;
      used += _r.size;
      n++;
    }
  } catch (e) {}
  return { n, skipped };
};

// ── 流式导出（v1.0.131）：一张一张读、读完立刻吐进备份，不在内存里整包攒 ──
//    以前是「全部读进内存 → 整体 JSON.stringify → 再来一份 Blob」，
//    聊天记录/图片一多内存瞬间翻好几倍，vivo 这类低内存手机导出到一半直接闪退。
//    emit：往备份里写一小段 JSON 文本（内部自带缓冲，大字符串会自动分段）；
//    st：{first:true} 标记是不是第一个条目（用来管逗号）。
const _chatImgStreamEmit = async (emit, st, onProgress) => {
  let n = 0, skipped = 0;
  try {
    const db = window._appIDB && window._appIDB._db;
    if (!db) { return { n, skipped }; }
    const keys = await new Promise(res => {
      const out = [];
      try {
        const tx = db.transaction('kv', 'readonly');
        const rq = tx.objectStore('kv').openKeyCursor();
        rq.onsuccess = e => {
          const cur = e.target.result;
          if (cur) { out.push(cur.key); cur.continue(); } else { res(out); }
        };
        rq.onerror = () => res(out);
      } catch (e) { res(out); }
    });
    const imgKeys = keys.filter(k => typeof k === 'string' && k.indexOf(_chatImgPrefix) === 0);
    for (let i = 0; i < imgKeys.length; i++) {
      const rec = await _chatImgGet(imgKeys[i]);
      if (!rec) { skipped++; continue; }
      if (!st.first) { emit(","); }
      st.first = false;
      emit(JSON.stringify(imgKeys[i]) + ":");
      emit(JSON.stringify(rec));
      n++;
      if (onProgress && i % 5 === 4) {
        onProgress(i + 1, imgKeys.length);
        await new Promise(r => setTimeout(r, 0));
      }
    }
  } catch (e) {}
  return { n, skipped };
};
const _mmStreamEmit = async (emit, st, onProgress) => {
  let n = 0, skipped = 0;
  try {
    if (!window._momentsMediaDB) { return { n, skipped }; }
    await _anDeadline(Promise.resolve(window._momentsMediaDB.ready()).then(() => true, () => true), 5000, true);
    const STORE = window._momentsMediaDB.STORE;
    const keys = await new Promise(res => {
      try {
        const tx = window._momentsMediaDB.db.transaction(STORE, 'readonly');
        const rq = tx.objectStore(STORE).getAllKeys();
        rq.onsuccess = () => res(rq.result || []);
        rq.onerror = () => res([]);
      } catch (e) { res([]); }
    });
    for (let i = 0; i < keys.length; i++) {
      const row = await new Promise(res => {
        try {
          const tx = window._momentsMediaDB.db.transaction(STORE, 'readonly');
          const rq = tx.objectStore(STORE).get(keys[i]);
          rq.onsuccess = () => res(rq.result || null);
          rq.onerror = () => res(null);
        } catch (e) { res(null); }
      });
      const sz = row && row.buffer ? (row.buffer.byteLength || 0) : 0;
      if (!sz) { skipped++; continue; }
      let b64 = '';
      try { b64 = _anAbToB64(row.buffer); } catch (e) { skipped++; continue; }
      if (!st.first) { emit(","); }
      st.first = false;
      emit(JSON.stringify({ id: row.id, type: row.type || 'video/mp4', base64: b64 }));
      n++;
      if (onProgress && i % 4 === 3) {
        onProgress(i + 1, keys.length);
        await new Promise(r => setTimeout(r, 0));
      }
    }
  } catch (e) {}
  return { n, skipped };
};
const _v67MediaStreamEmit = async (emit, st, onProgress) => {
  let n = 0, skipped = 0;
  let db = null;
  try {
    db = await new Promise(res => {
      try {
        const rq = indexedDB.open("AnV67_media", 1);
        rq.onupgradeneeded = e => { try { if (!e.target.result.objectStoreNames.contains("blobs")) { e.target.result.createObjectStore("blobs"); } } catch (err) {} };
        rq.onsuccess = e => res(e.target.result);
        rq.onerror = () => res(null);
        rq.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    if (!db || !db.objectStoreNames.contains("blobs")) { try { if (db) db.close(); } catch (e) {} return { n, skipped }; }
    const keys = await new Promise(res => {
      try {
        const tx = db.transaction("blobs", "readonly");
        const rq = tx.objectStore("blobs").getAllKeys();
        rq.onsuccess = () => res(rq.result || []);
        rq.onerror = () => res([]);
      } catch (e) { res([]); }
    });
    for (let i = 0; i < keys.length; i++) {
      const rec = await new Promise(res => {
        try {
          const tx = db.transaction("blobs", "readonly");
          const rq = tx.objectStore("blobs").get(keys[i]);
          rq.onsuccess = () => res(rq.result || null);
          rq.onerror = () => res(null);
        } catch (e) { res(null); }
      });
      const size = rec && rec.buf ? (rec.buf.byteLength || 0) : 0;
      if (!size) { skipped++; continue; }
      let b64 = '';
      try { b64 = _anAbToB64(rec.buf); } catch (e) { skipped++; continue; }
      if (!st.first) { emit(","); }
      st.first = false;
      emit(JSON.stringify({ id: keys[i], type: rec.type || 'application/octet-stream', base64: b64 }));
      n++;
      if (onProgress && i % 4 === 3) {
        onProgress(i + 1, keys.length);
        await new Promise(r => setTimeout(r, 0));
      }
    }
  } catch (e) {}
  try { if (db) db.close(); } catch (e) {}
  return { n, skipped };
};

// 导入后「立即」把所有图片搬进图片库（不等后续慢慢搬），带进度回调
const _chatImgMigrateAll = async (arrs, onProgress) => {
  const items = [];
  (arrs || []).forEach(a => {
    _chatImgCollect(a).forEach(it => { if (!_chatImgSaved.has(it.ref)) { items.push(it); } });
  });
  const total = items.length;
  let done = 0;
  for (const it of items) {
    const good = await _chatImgPut(_chatImgPrefix + it.ref, { body: it.body, thumb: it.thumb, src: it.src });
    if (good) { _chatImgSaved.add(it.ref); }
    done++;
    if (done % 5 === 0) {
      if (onProgress) { onProgress(done, total); }
      await new Promise(r => setTimeout(r, 0));
    }
  }
  if (onProgress && total) { onProgress(total, total); }
  return { total, done };
};

// 听歌房音频 / 封面库（AnV67_media）导出：这部分以前完全没进备份，导入后歌单在、声音没了
const _anMediaDumpAll = limitBytes => new Promise(res => {
  const cap = limitBytes || 60 * 1024 * 1024;
  try {
    const rq = indexedDB.open("AnV67_media", 1);
    rq.onupgradeneeded = e => { try { if (!e.target.result.objectStoreNames.contains("blobs")) { e.target.result.createObjectStore("blobs"); } } catch (err) {} };
    rq.onerror = () => res({ list: [], skipped: 0 });
    rq.onsuccess = e => {
      const db = e.target.result;
      try {
        if (!db.objectStoreNames.contains("blobs")) { try { db.close(); } catch (err) {} return res({ list: [], skipped: 0 }); }
        const list = [];
        let total = 0, skipped = 0;
        const tx = db.transaction("blobs", "readonly");
        const cur = tx.objectStore("blobs").openCursor();
        cur.onsuccess = ev => {
          const c = ev.target.result;
          if (!c) { try { db.close(); } catch (err) {} return res({ list, skipped }); }
          try {
            const rec = c.value || {};
            const size = rec.buf ? (rec.buf.byteLength || 0) : 0;
            if (size > 0 && total + size <= cap) {
              list.push({ id: c.key, type: rec.type || 'application/octet-stream', base64: _anAbToB64(rec.buf) });
              total += size;
            } else if (size > 0) { skipped++; }
          } catch (err) { skipped++; }
          c.continue();
        };
        cur.onerror = () => res({ list, skipped });
      } catch (err) { res({ list: [], skipped: 0 }); }
    };
  } catch (e) { res({ list: [], skipped: 0 }); }
});
const _anMediaRestoreAll = async list => {
  if (!Array.isArray(list) || !list.length) { return 0; }
  const db = await new Promise(res => {
    try {
      const rq = indexedDB.open("AnV67_media", 1);
      rq.onupgradeneeded = e => { try { if (!e.target.result.objectStoreNames.contains("blobs")) { e.target.result.createObjectStore("blobs"); } } catch (err) {} };
      rq.onsuccess = e => res(e.target.result);
      rq.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  if (!db) { return 0; }
  let n = 0;
  for (const rec of list) {
    try {
      const buf = _anB64ToAb(rec.base64 || '');
      const ok = await new Promise(res => {
        const tx = db.transaction("blobs", "readwrite");
        tx.objectStore("blobs").put({ buf, type: rec.type || 'application/octet-stream' }, rec.id);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      });
      if (ok) { n++; }
    } catch (e) {}
  }
  return n;
};

// 清空所有数据时，把图片库里的图片一并清掉（否则会留下一堆没人用的孤儿图片白占空间）
const _chatImgClearAll = () => new Promise(res => {
  try {
    const db = window._appIDB && window._appIDB._db;
    if (!db) { res(); return; }
    const tx = db.transaction('kv', 'readwrite');
    const store = tx.objectStore('kv');
    const rq = store.openCursor();
    rq.onsuccess = e => {
      const cur = e.target.result;
      if (cur) {
        if (typeof cur.key === 'string' && cur.key.indexOf(_chatImgPrefix) === 0) {
          try { cur.delete(); } catch (err) {}
        }
        cur.continue();
      }
    };
    tx.oncomplete = () => res();
    tx.onerror = () => res();
    tx.onabort = () => res();
  } catch (e) { res(); }
});

// 启动后把图片按编号取回内存（逐张、分批，不阻塞界面）
const _chatImgRefill = async arrs => {
  let count = 0;
  for (const arr of (arrs || [])) {
    if (!Array.isArray(arr)) { continue; }
    for (const c of arr) {
      if (!c || !Array.isArray(c.messages)) { continue; }
      for (const m of c.messages) {
        if (!m || !m.imgRef || m.body) { continue; }
        const rec = await _chatImgGet(_chatImgPrefix + m.imgRef);
        if (rec) {
          if (rec.body) { m.body = rec.body; }
          if (rec.thumb) { m.thumb = rec.thumb; }
          if (rec.src) { m.src = rec.src; }
        }
        count++;
        if (count % 10 === 0) { await new Promise(r => setTimeout(r, 0)); }
      }
    }
  }
  return count;
};
const DEFAULT_CFG = () => ({
  lagMin: 1,
  lagMax: 3,
  lagMinUnit: "s",
  lagMaxUnit: "s",
  proactive: false,
  proactiveGap: 30,
  proactiveGapUnit: "s",
  proactiveRandom: false,
  proactiveRate: 50,
  readIgnore: false,
  readIgnoreRate: 30,
  recallEnabled: false,
  recallRate: 20,
  quoteRate: 0,
  hbProactive: false,
  hbProactiveRate: 20,
  hbReturnEnabled: false,
  hbReturnRate: 30,
  groupQuoteEnabled: false,
  groupQuoteRate: 30,
  groupAtEnabled: false,
  groupAtRate: 30,
  groupCardPublicRate: 50,
  hbGroupEnabled: false,
  hbGroupRate: 20,
  hbSingleEnabled: false,
  hbSingleRate: 15,
  // ── 红包备注来源（是否关联字卡库，手动开关；开启后严格按设定比例抽取）──
  hbRemarkLinkCards: false,   // 是否关联字卡库
  hbRemarkCardRate: 50,       // 私聊：字卡库占比（剩余 = 红包备注库占比）
  hbRemarkPubRate: 50,        // 群聊：群公共字卡库占比
  hbRemarkMemRate: 30,        // 群聊：成员私用字卡库占比（占「扣除公共库后的剩余」的比例）
  combineCards: false,
  combineCardsRate: 50,
  combineCardsMin: 2,
  combineCardsMax: 4,
  pyqEnabled: false,
  pyqPostGap: 60,
  pyqPostGapUnit: "m",
  pyqPostTime: "",
  pyqDayMin: 1,
  pyqDayMax: 3,
  pyqLikeEnabled: false,
  pyqLikeDelay: 30,
  pyqLikeDelayUnit: "s",
  pyqCmtEnabled: false,
  pyqCmtDelay: 60,
  pyqCmtDelayUnit: "s",
  pyqReplyEnabled: false,
  pyqReplyDelay: 30,
  pyqReplyDelayUnit: "s",
  pyqCardCount: 1,
  pyqCardMin: 1,
  pyqCardMax: 3,
  pyqCmtCardMin: 1,
  pyqCmtCardMax: 2,
  pyqReplyCardMin: 1,
  pyqReplyCardMax: 2,
  pyqSpliceEnabled: false,
  pokeEnabled: false,
  pokeRate: 30,
  pokeCards: [],
  userPokeCards: [],
  groupPokeEnabled: false,
  groupPokeRate: 30,
  groupPokeToUserCards: [],
  groupPokeMemberCards: [],
  groupPokeMemberRate: 20,
  groupRecallEnabled: false,
  groupRecallRate: 20,
  memeRatio: 30,
  cardRatio: 70,
  contactMemes: [],
  memeBuiltinRatio: 50,
  deletedBuiltin: [],
  // ── 通话（语音 / 视频）──
  callEnabled: true,
  callAllowIncoming: false,
  callProactive: false,
  callProactiveGap: 30,
  callProactiveGapUnit: "s",
  callProactiveRate: 12,
  callRingSec: 30,
  callRejectRate: 30,
  callRejectEnabled: true,
  callOutgoingTimeout: 30,
  callNoAnswerRate: 20,
  callTimeoutEnabled: true,
  callIncomingKind: "random",
  callDefaultFacing: "user",
  callPeerHang: false,
  callPeerHangRate: 20,
  userBlocked: false,
  userBlockWindows: [],
  // ── 系统账号（仅私聊）：开启后系统像另一个联系人一样按自己的设置独立参与回复 ──
  sysAccOn: false,
  sysAccName: "系统",
  sysAccFace: "",
  sysAccRate: 50,
  sysAccLagMin: 1,
  sysAccLagMax: 3,
  sysAccLagMinUnit: "s",
  sysAccLagMaxUnit: "s",
  sysAccCountMin: 1,
  sysAccCountMax: 1,
  sysAccMemeRatio: 30
});
const DEFAULT_GROUPS = () => [];
const AVATAR_COLORS = ["#E8E8E8"];
createApp({
  setup() {
    const _0x523508 = (_0x54cb47, _0x5952d7) => _0x54cb47 === null || _0x54cb47 === undefined ? _0x5952d7 : _0x54cb47;
    /* 夜间模式是整页反色，会让消息里的 emoji 颜色失真。这里在渲染文本时把 emoji 单独包一层 span，
       夜间再对这层 span 反向一次把颜色还原；非 emoji 文本照常做转义，避免 v-html 注入问题 */
    const _emojiRe = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|\p{Regional_Indicator}{2})/gu;
    const _escHtml = (_s) => String(_s == null ? "" : _s).replace(/[&<>"']/g, (_c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[_c]));
    const _wrapEmoji = (_s) => {
      const _t = _s == null ? "" : String(_s);
      let _out = "", _last = 0, _m;
      _emojiRe.lastIndex = 0;
      while ((_m = _emojiRe.exec(_t))) {
        _out += _escHtml(_t.slice(_last, _m.index));
        _out += '<span class="em-keep">' + _m[0] + "</span>";
        _last = _m.index + _m[0].length;
      }
      _out += _escHtml(_t.slice(_last));
      return _out;
    };
    /* v1.0.110 拼字卡渲染：同一条消息里的多张字卡用黑灰色「，」隔开，
       前面可能还挂着「@谁，」这种前缀，原样保留在最前面 */
    const _czSeg = _t => {
      let _at = null;
      try { _at = _0x191a6e(_t); } catch (e) { _at = null; }
      return _at != null ? _at : _wrapEmoji(_t);
    };
    const _czHtml = (_body, _parts) => {
      const _ps = (Array.isArray(_parts) ? _parts : []).filter(_x => typeof _x === "string" && _x !== "");
      const _b = _body == null ? "" : String(_body);
      if (_ps.length < 2) { return _czSeg(_b); }
      const _join = _ps.join("，");
      // 正文结尾不是「这几张拼起来的」就原样显示（防止引用改写、撤回重编之类的脏数据）
      if (_b.slice(-_join.length) !== _join) { return _czSeg(_b); }
      const _pre = _b.slice(0, _b.length - _join.length);
      let _out = _czSeg(_pre);
      _ps.forEach((_p, _i) => {
        if (_i) { _out += '<i class="wx-cz-j">，</i>'; }
        _out += '<span class="wx-cz-p">' + _czSeg(_p) + "</span>";
      });
      return _out;
    };
    const _0x3d1a05 = ref("tabs");
    const _0x57b939 = ref("chats");
    const _0x30990b = ref(null);
    const _0x490961 = ref([]);
    const _0x2c9b17 = reactive({
      name: "我",
      face: "",
      balance: 9999.9
    });
    const _0x2414f4 = reactive({
      showLabel: false,
      wallpaper: "",
      enterNewline: false,
      callBgVoice: "",
      callBgVideo: "",
      deletedBuiltinMine: []
    });
    const _0x3e1c3b = ref("app");
    const _0x366deb = ref(false);
    const _0x2130e7 = ref(0);
    let _0x4911b2 = null;
    const _0x1300c2 = () => {
      if (_0x366deb.value) {
        return;
      }
      _0x366deb.value = true;
      _0x2130e7.value = 0;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          _0x2130e7.value = 100;
        });
      });
      if (_0x4911b2) {
        clearTimeout(_0x4911b2);
      }
      _0x4911b2 = setTimeout(() => {
        _0x366deb.value = false;
      }, 15000);
    };
    const _0x19a604 = ref(false);
    const _0x51f52e = ref(null);
    const _0x2ecf89 = ref(false);
    /* v1.0.194 安全视口高度：套壳 App 刚起来 / 刚从后台回来时 innerHeight 可能是 0，
       一旦拿 0 去算面板高度，面板就是 0 高 —— 屏幕上只剩一层半黑遮罩，字卡库永远不出来。
       这里依次退回 documentElement.clientHeight、--app-h，最后兜一个 640。 */
    const _anSafeH = () => {
      let _h = 0;
      try { _h = window.innerHeight || 0; } catch (e) {}
      if (!(_h >= 240)) { try { _h = document.documentElement.clientHeight || 0; } catch (e) {} }
      if (!(_h >= 240)) { try { _h = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--app-h')) || 0; } catch (e) {} }
      if (!(_h >= 240)) { _h = 640; }
      return Math.round(_h);
    };
    const _0x32a1c5 = () => Math.round(_anSafeH() * 0.62) + "px";
    const _0x4b8388 = ref(_0x32a1c5());
    const _0x4b5a39 = ref(false);
    // ── 夜间模式 ──
    const NIGHT_MODE_KEY = "an_night_mode";
    const nightMode = ref(false);
    const _applyNightMode = () => {
      const _on = nightMode.value === true;
      try {
        document.documentElement.classList.toggle("night", _on);
        document.body.classList.toggle("night", _on);
      } catch (e) {}
    };
    const toggleNightMode = () => {
      nightMode.value = !nightMode.value;
      _applyNightMode();
      // 双写：全局配置（随数据一起备份/导出）+ localStorage 镜像（下次打开尽早生效）
      try { _0x2414f4.nightMode = nightMode.value; } catch (e) {}
      try { localStorage.setItem(NIGHT_MODE_KEY, nightMode.value ? "1" : "0"); } catch (e) {}
      if (typeof _0x3104df === "function") {
        _0x3104df();
      }
    };
    // ── 字体样式（v1.0.172）：字体1=系统默认；字体2~6=手写体，仅作用于聊天文字与朋友圈正文 / 评论 ──
    const MSG_FONT_KEY = "an_msg_font";
    const FONT_OPTIONS = [
      { n: 1, label: "字体1", css: "" },
      { n: 2, label: "字体2", css: "Font2QNMZJ" },
      { n: 3, label: "字体3", css: "ANFont3" },
      { n: 4, label: "字体4", css: "ANFont4" },
      { n: 5, label: "字体5", css: "ANFont5" },
      { n: 6, label: "字体6", css: "ANFont6" }
    ];
    // 字体预览图（静态内嵌，按字体编号对应）
    const FONT_PREVIEWS = {
      1: "data:image/webp;base64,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",
      2: "data:image/webp;base64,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",
      3: "data:image/webp;base64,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",
      4: "data:image/webp;base64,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",
      5: "data:image/webp;base64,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",
      6: "data:image/webp;base64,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",
    };
    const fontPreview = (n) => FONT_PREVIEWS[n] || "";

    const fpCharset = "的一是不了人我在有他这为之大来以个中上们到说国和地也子时道出而要于就下得可你年生自会那后能对着事其里所去行过家十用发天如然作方成者多日都三小军二无同么经法当起与好看学进种将还分此心前面又定见只主没公从";
    const msgFont = ref(1);
    try {
      const _fs = parseInt(localStorage.getItem(MSG_FONT_KEY) || "1", 10);
      if (_fs >= 1 && _fs <= 6) { msgFont.value = _fs; }
    } catch (e) {}
    const msgFontFamily = computed(() => {
      const _o = FONT_OPTIONS.find(_x => _x.n === msgFont.value);
      return _o && _o.css ? _o.css : "";
    });
    const _applyMsgFontClass = () => {
      try {
        const _de = document.documentElement;
        for (let _i = 1; _i <= 6; _i++) _de.classList.remove("font-sel-" + _i);
        if (msgFont.value > 1) _de.classList.add("font-sel-" + msgFont.value);
        // 强制字体加载并等待就绪，避免 iOS WebView 懒加载丢失
        if (msgFont.value > 1 && window.document && document.fonts) {
          const _families = ["Font2QNMZJ","ANFont3","ANFont4","ANFont5","ANFont6"];
          const _fam = _families[msgFont.value - 2];
          try { document.fonts.load("20px " + _fam).catch(()=>{}); } catch(e) {}
        }
      } catch (e) {}
    };
    _applyMsgFontClass();
    const setMsgFont = (n) => {
      const _n = (n >= 1 && n <= 6) ? n : 1;
      msgFont.value = _n;
      try { _0x2414f4.msgFont = msgFont.value; } catch (e) {}
      try { localStorage.setItem(MSG_FONT_KEY, String(msgFont.value)); } catch (e) {}
      _applyMsgFontClass();
      try { _applyFontTune(); } catch (e) {}
      try { _0x3104df(); } catch (e) {}
      try { _showToast("已切换成字体" + msgFont.value + (msgFont.value === 1 ? "（系统默认）" : "")); } catch (e) {}
    };
    // ── 每种字体独立的大小倍率 / 字重（v1.0.178）──
    const FONT_TUNE_KEY = "an_font_tune_v1";
    const fontTune = ref({});
    (function(){
      const def = {};
      for (let i = 1; i <= 6; i++) def[i] = { scale: 1, weight: 400 };
      try {
        const saved = JSON.parse(localStorage.getItem(FONT_TUNE_KEY) || "{}");
        for (let i = 1; i <= 6; i++) {
          if (saved[i] && typeof saved[i] === "object") {
            let sc = Number(saved[i].scale), wt = Number(saved[i].weight);
            def[i] = {
              scale: (sc >= 0.7 && sc <= 1.6) ? sc : 1,
              weight: (wt >= 100 && wt <= 900) ? wt : 400
            };
          }
        }
      } catch (e) {}
      fontTune.value = def;
    })();
    const _applyFontTune = () => {
      try {
        const t = fontTune.value[msgFont.value] || { scale: 1, weight: 400 };
        const de = document.documentElement;
        de.style.setProperty("--an-msg-scale", String(t.scale));
        de.style.setProperty("--an-msg-weight", String(t.weight));
      } catch (e) {}
    };
    const _saveFontTune = () => {
      try { localStorage.setItem(FONT_TUNE_KEY, JSON.stringify(fontTune.value)); } catch (e) {}
      try { if (_0x2414f4) _0x2414f4.fontTune = JSON.parse(JSON.stringify(fontTune.value)); } catch (e) {}
      try { _0x3104df(); } catch (e) {}
    };
    const setFontTune = (n, field, val) => {
      const _n = (n >= 1 && n <= 6) ? n : 1;
      if (!fontTune.value[_n]) fontTune.value[_n] = { scale: 1, weight: 400 };
      if (field === "scale") {
        let v = Number(val); if (!(v >= 0.7 && v <= 1.6)) v = 1;
        fontTune.value[_n].scale = Math.round(v * 100) / 100;
      } else {
        let v = Number(val); if (!(v >= 100 && v <= 900)) v = 400;
        fontTune.value[_n].weight = Math.round(v / 100) * 100;
      }
      // 强制触发响应式更新
      fontTune.value = Object.assign({}, fontTune.value);
      if (msgFont.value === _n) _applyFontTune();
      _saveFontTune();
    };
    // 切换字体时同步套用该字体的大小/字重
    _applyFontTune();
    // ── 随机抽取增强（v1.0.130）──
    const RAND_BOOST_KEY = "an_rand_boost";
    const randBoostOn = ref(true);
    const _randBoostOn = () => randBoostOn.value !== false;
    const randPanel = ref(false);
    // v1.0.135 回车换行设置弹窗
    const enterNlPanel = ref(false);
    const randCheckedAt = ref(0);
    const _randTwo = n => ("0" + n).slice(-2);
    const randSelfCheckText = computed(() => {
      const d = new Date(randCheckedAt.value || Date.now());
      const t = _randTwo(d.getHours()) + ":" + _randTwo(d.getMinutes());
      return "上次自动检查 " + t + " · " + (randBoostOn.value ? "抽卡正在走增强规则" : "检测到没开启，点下面按钮就能重新打开");
    });
    const _randSync = () => {
      try { _0x2414f4.randBoost = randBoostOn.value === true; } catch (e) {}
      try { localStorage.setItem(RAND_BOOST_KEY, randBoostOn.value ? "1" : "0"); } catch (e) {}
      try { _0x3104df(); } catch (e) {}
    };
    const randOpenPanel = () => { randCheckedAt.value = Date.now(); randPanel.value = true; };
    const randToggleBoost = () => { randBoostOn.value = !randBoostOn.value; randCheckedAt.value = Date.now(); _randSync(); };
    const randEnableNow = () => {
      if (!randBoostOn.value) { randBoostOn.value = true; randCheckedAt.value = Date.now(); _randSync(); return; }
      randPanel.value = false;
    };
    // 启动时尽早恢复夜间模式（先读 localStorage 镜像，避免首帧闪白）
    try {
      if (localStorage.getItem(NIGHT_MODE_KEY) === "1") {
        nightMode.value = true;
        document.documentElement.classList.add("night");
        if (document.body) {
          document.body.classList.add("night");
        }
      }
    } catch (e) {}
    // ── 更新日志 / 新手教程 弹窗 ──
    const APP_VERSION = "1.0.203";
    const changelogModal = ref(false);
    const tutorialModal = ref(false);
    const changelogList = [{
      ver: "v1.0.203",
      date: "2026-12-16",
      summary: [
        "内置表情包现在能在管理里勾选删除了",
        "删过的会记住，重开App也不会再冒出来",
        "我的表情包里删的全局同步，会话里删的各管各",
        "内置栏加了恢复入口，删错能放回来"
      ]
    }, {
      ver: "v1.0.199",
      date: "2026-12-14",
      summary: [
        "修好选一选数据多了以后回复不对的问题",
        "选一选每次都重新公平抽，不再总固定一个选项",
        "苹果手机悬浮播放器暂停和切歌恢复灵敏",
        "设好时间后，对方能按会话设置主动邀请听歌"
      ]
    }, {
      ver: "v1.0.198",
      date: "2026-12-14",
      summary: [
        "上传图片自动压到合适清晰度，更省空间",
        "朋友圈封面、头像和聊天背景不再按原图存",
        "聊天图片滑到那条才读取，开聊天更轻快",
        "老消息往下滑一段再加载，聊天多了也顺"
      ]
    }, {
      ver: "v1.0.197",
      date: "2026-12-14",
      summary: [
        "字卡库改成只显示眼前看到的字卡，几万条也不卡",
        "打开字卡库不再整页上下自己抖动、卡住不动",
        "华为P70 Pro等所有手机打开和滑动字卡库都流畅",
        "字卡库里全局搜索、编辑、切分组照常能用"
      ]
    }, {
      ver: "v1.0.196",
      date: "2026-12-09",
      summary: [
        "修复iQOO手机开屏动画放完后白屏、进不去主页",
        "开屏读取卡住会自动跳过，杀后台重进也能正常进",
        "修复苹果手机听歌点暂停和切下一首没反应",
        "修复问卷记录里点「去这个会话」没反应"
      ]
    }, {
      ver: "v1.0.195",
      date: "2026-12-09",
      summary: [
        "修复iPhone 17 Pro点数据备份一直转圈、备不出来",
        "备份时图片视频读不出来会自动跳过，不再卡住",
        "修复vivo X200s通话中小窗里拒绝来电没反应",
        "通话中第二通来电的拒绝按钮，小窗里也能点到"
      ]
    }, {
      ver: "v1.0.194",
      date: "2026-12-09",
      summary: [
        "修复荣耀Magic7 Pro字卡库打不开，不再整屏黑",
        "导入的字卡数据不完整时，打开字卡库不再整页卡死",
        "老数据里字卡结构有异常会自动整理好，不用重新导入",
        "联系人详情和聊天三个点两个入口都能正常进字卡库"
      ]
    }, {
      ver: "v1.0.193",
      date: "2026-12-09",
      summary: [
        "修复删掉联系人后对方还在发消息：私聊、群聊彻底停",
        "把成员移出群、或删掉整个群，都不会再有人在该群说话",
        "删联系人时自动退出他所在的所有群，私聊会话一并清掉",
        "修复导入大量字卡后页面滑不动：分组能左右滑、字卡能上下滑"
      ]
    }, {
      ver: "v1.0.192",
      date: "2026-12-08",
      summary: [
        "打包成 App 启动不再长时间黑屏，验证账号状态页面几秒内出现",
        "启动第一屏底色改成浅灰，不会先露出一块黑底",
        "更新日志逐版记：没看过的每一版都会亮红点",
        "日志展开在眼前就自动已读，不用再点一次收起"
      ]
    }, {
      ver: "v1.0.191",
      date: "2026-12-08",
      summary: [
        "强制拉取最新修好了：打包成 App 或本地打开时点「确定」会真的刷新，刷新后还会弹一句「已拉取最新版本」",
        "朋友圈主动发帖改成按日历天算：一天内发几条由你定（最少～最多），最少条数保底、最多条数封顶",
        "过了当天 24 点就算新的一天、重新开始排，单条间隔最长不会超过 1 天",
        "设置页写明了这条规则：按日历上的天数算，不是按满 24 小时"
      ]
    }, {
      ver: "v1.0.190",
      date: "2026-12-08",
      summary: [
        "修复朋友圈互动日志时不时丢失：以前攒多了保存时截掉的是最新那几条、只留旧的，现在改成保留最新的、只截最旧的",
        "页面刚打开的头几秒新产生的互动记录，不会再被读回来的旧数据整段盖掉",
        "底部「我」图标上也会亮小红点，更新日志全部读完后自动消失，夜间也保持红色",
        "更新日志整页右上角新增「全部已读」，点一下所有小红点一次清空",
        "发现页把朋友圈、夜间模式提到最上面两行，其它功能顺序不变"
      ]
    }, {
      ver: "v1.0.189",
      date: "2026-12-08",
      summary: [
        "更新日志加上小红点提醒：这次新上传的那一版还没点开看过时，入口和这一版标题上会有一个纯红色小圆点，不带任何数字",
        "以前看过的旧版本一律不亮红点，只有本次新版本这一版会亮，不会每一版都挂",
        "自己点开那一版看过，红点就自动消失，刷新或重开也不会再出现；手机上和电脑上各自记录、互不干扰"
      ]
    }, {
      ver: "v1.0.188",
      date: "2026-12-08",
      summary: [
        "修复 OPPO A2x 在情侣空间上传照片闪退的问题，改用更省内存的方式处理大图",
        "照片一选好就先存进本机，中途被系统回收、重新进去照片也还在，不会再显示没上传成功",
        "这个修复只在 OPPO A2x 上生效，其它机型和情侣空间的背景图、头像上传完全不受影响"
      ]
    }, {
      ver: "v1.0.187",
      date: "2026-12-08",
      summary: [
        "随机抽取改成每次全库重新打乱：所有启用分组的字卡混在一起抽，每一条被抽中的机会完全一样",
        "允许短时间连续抽到同一组，甚至同一张字卡；下一次会重新洗牌，同一次拼多张仍不重复",
        "私聊、群聊、朋友圈、拼字卡、拍一拍、通话、红包备注和表情包全部统一成这套规则",
        "随机抽取增强的弹窗说明同步更新，关闭增强时仍保持最简随机"
      ]
    }, {
      ver: "v1.0.186",
      date: "2026-12-08",
      summary: [
        "删除联系人一次清干净：钱包、联系人列表、群聊成员、后台消息提醒、定时通知、来电全部停掉",
        "删掉的人不能再发消息、不能再打电话，刷新和数据导出导入也不会把这个人带回来",
        "主动来电概率默认值调低，往下拖滑条立刻按新值生效，越调越低、拖到 0 就完全不打",
        "录屏、选文件、选视频不再闪回聊天主界面，万一被系统回收也能回到刚才那一页",
        "朋友圈选视频改走轻量处理，视频照样能选、能发、能播，不再一点就闪退",
        "字体样式页「当前使用」标识由绿色改成灰白色"
      ]
    }, {
      ver: "v1.0.185",
      date: "2026-12-08",
      summary: [
        "新手教程页面和弹窗里的「隐藏功能提示」补齐成 6 条，和隐藏功能页的说法完全一致",
        "字体样式页调大小 / 粗细的滑动条改成白灰半透明磨砂质感，夜间模式也保持这个质感",
        "随机抽取增强再调整：表情包整库轮流抽，一轮里不重复，不再总抽最近那几个或刚加的",
        "表情包排版改成新加的排最前面，以前加的顺次排在下面，转移 / 复制进来的也一样"
      ]
    }, {
      ver: "v1.0.184",
      date: "2026-12-07",
      summary: [
        "隐藏功能页用文字说明「联系人详情」入口：点联系人可设置单独的朋友圈功能、快捷进入字卡库等模块",
        "新手教程页面和弹窗最上面都新增「隐藏功能提示」"
      ]
    }, {
      ver: "v1.0.183",
      date: "2026-12-07",
      summary: [
        "「我的」页面调整：隐藏功能单独提成一个入口，放在作者的话下面；强制拉取最新移到更新日志上面"
      ]
    }, {
      ver: "v1.0.182",
      date: "2026-12-07",
      summary: [
        "关于页新增「使用人群限制」说明：只允许18岁以上、心智健全的正常梦女女性使用，禁止非梦女、反梦女、乙女腐、男性、未成年、心智不成熟、非正常梦女的人群使用",
        "二传、分享截图等规则里，凡涉及抖音的地方都同步加上了快手"
      ]
    }, {
      ver: "v1.0.180",
      date: "2026-12-07",
      summary: [
        "修复了 vivo Y200i 打开字卡库时屏幕黑一下、进不去的问题，现在联系人详情页和聊天右上角三个点都能正常进字卡库",
        "修复了开着后台保活时，切到抖音、小红书看短视频会被占用、放不出来的问题，现在会自动让路（这个改动只对苹果 iOS 手机生效，安卓不变）"
      ]
    }, {
      ver: "v1.0.178",
      date: "2026-12-07",
      summary: [
        "新增字体样式：发现页点「字体样式」进入全屏设置页，可选字体1（系统默认）和字体2~字体6（手写体），每种字体都带真实字形预览卡片",
        "每种字体可单独调整大小倍率（0.7× ~ 1.6×）和字重（100 ~ 900），切换后立即生效并记住你的设置",
        "字体作用范围：私聊和群聊的文字消息、通话全屏里的聊天文字、朋友圈动态正文和评论。其他地方（按钮、标题、时间等）保持系统默认"
      ]
    }, {
      ver: "v1.0.172",
      date: "2026-12-05",
      summary: [
        "修复了以前一进入应用就弹出麦克风 / 摄像头权限的问题，现在只在拨打语音或视频通话时才按需检测",
        "语音通话只检测麦克风；视频通话检测麦克风和摄像头；语音转视频时会再补检测摄像头，已经授权过的不会再重复弹窗"
      ]
    }, {
      ver: "v1.0.170",
      date: "2026-12-05",
      summary: [
        "修复了打电话全屏聊天时，对方（或群成员）撤回消息后看不到撤回内容的问题，现在撤回提示旁边有「查看」，表情包点开看大图、文字直接看原文",
        "通电话时自己撤回的消息也有「查看」，不管是表情包还是文字，都能看到撤回前发的是什么",
        "开启「同步保存到聊天记录」后，通话里撤回的这些消息同步到聊天页面也能点「查看」；通话切后台恢复后照样能看"
      ]
    }, {
      ver: "v1.0.169",
      date: "2026-12-05",
      summary: [
        "修复了开启后台保活加强后，苹果手机切到别的软件再切回来会卡死在退出时的界面、什么都点不动的问题，现在恢复流程加了防抖和异常兜底，万一再卡住也会自动重载自救，不用手动大退",
        "修复了情侣空间上传图片老是失败、选完图就白屏的问题，尤其是 vivo 手机，现在改用更省内存的方式解码图片，兼容 HEIC 格式，内存不够时也不会再白屏",
        "后台切回来时的定时刷新和红包过期清理改到下一帧执行，不再阻塞恢复那一帧，切回更顺滑"
      ]
    }, {
      ver: "v1.0.168",
      date: "2026-12-05",
      summary: [
        "修复了开启私聊系统账号后，系统账号发的拼字卡消息不显示下划线的问题，现在和联系人本人发消息口径一致",
        "修复了打电话全屏模式的背景图在夜间模式下被反色的问题，背景图昼夜保持一致",
        "撤回的拼字卡消息，点「查看」看原文时也会保留字卡之间的下划线，群聊私聊都一样"
      ]
    }, {
      ver: "v1.0.167",
      date: "2026-12-04",
      summary: [
        "修复了聊天「+」面板里点「拍一拍」后菜单收起、拍一拍选择面板不出现的问题",
        "现在点「拍一拍」会正常展开选择面板，私聊和群聊都能正常使用"
      ]
    }, {
      ver: "v1.0.166",
      date: "2026-12-04",
      summary: [
        "夜间模式下，聊天和朋友圈里的图片与表情都保持和日间一致，不再反色变色",
        "联系人备注名、群聊名称等处文字里的表情，夜间模式下也能正常显示"
      ]
    }, {
      ver: "v1.0.165",
      date: "2026-12-03",
      summary: [
        "后台保活按系统区分：静音音频循环、媒体会话、每秒看门狗与自动自愈只在 iOS 上启用，安卓不再触发",
        "安卓保持原有较省电的后台心跳，iOS 继续使用 2 秒高频心跳与后台自愈"
      ]
    }, {
      ver: "v1.0.164",
      date: "2026-12-03",
      summary: [
        "新增后台看门狗：切到后台后每秒自检一次，音频/视频被暂停、音频被挂起、唤醒锁丢失都会立刻重新拉起",
        "检测到页面曾被系统冻结（心跳间隔异常）会自动完整自愈，并立刻补发已经到点的消息",
        "新增失焦兜底：部分 App 内置浏览器切后台不触发常规事件，也会保存现场并加固保活",
        "后台心跳频率从 5 秒提高到 2 秒，缩短消息到点后的执行间隔"
      ]
    }, {
      ver: "v1.0.163",
      date: "2026-12-03",
      summary: [
        "打包 App 兼容加强：静音保活音频改用 Blob 地址加载，减少部分 App 内置浏览器拦截音频导致保活失效的情况",
        "切到后台的瞬间会再次拉起静音音频、静音视频和媒体会话，检测到媒体被系统暂停会自动续播",
        "保活说明页补充：打包成 App 时需要在打包工具里开启后台音频能力"
      ]
    }, {
      ver: "v1.0.162",
      date: "2026-12-03",
      summary: [
        "后台保活增强：新增真实静音音频循环与媒体会话声明，切到其他应用后更容易保持存活，消息更接近按设定时间回复",
        "保活心跳与音频播放事件都会补跑到点任务，同时续播静音音频、静音视频并重新申请唤醒锁，回到前台自动恢复"
      ]
    }, {
      ver: "v1.0.161",
      date: "2026-12-03",
      summary: [
        "适配 iOS 后台：离开应用前自动保存当前会话、滚动位置和输入框里没发出去的文字",
        "被系统回收后重新打开，会回到原来的聊天位置并恢复输入内容（30 分钟内有效）",
        "从后台返回或内存恢复时，会自动恢复后台保活并补跑一次消息调度，减少消息延迟"
      ]
    }, {
      ver: "v1.0.160",
      date: "2026-12-03",
      summary: [
        "优化切换私聊 / 群聊会话的流畅度，切换时不再明显卡顿",
        "通话收起成小窗后，切换会话、聊天时更跟手，不再被小窗定时刷新拖慢",
        "通话小窗拖动更顺滑，跟手不卡顿"
      ]
    }, {
      ver: "v1.0.159",
      date: "2026-12-03",
      summary: [
        "进入应用时会自动请求麦克风和摄像头权限，像手机应用一样弹出系统授权框",
        "每次发语音、语音通话、视频通话前都会检测权限，没有授权会自动弹出对应的权限请求",
        "私聊和群聊的通话都会按需要请求麦克风、摄像头权限"
      ]
    }, {
      ver: "v1.0.158",
      date: "2026-12-03",
      summary: [
        "修复夜间模式下通话小窗里的头像颜色异常，头像恢复正常显示",
        "优化聊天输入框性能：打字、删除更流畅，点击键盘和输入框响应更快"
      ]
    }, {
      ver: "v1.0.157",
      date: "2026-12-03",
      summary: [
        "注册时会校验邮箱是否在允许名单内，不在名单内的邮箱无法注册",
        "注册被拒绝时直接提示「该邮箱不在白名单内，禁止注册」，不再出现英文报错"
      ]
    }, {
      ver: "v1.0.156",
      date: "2026-12-03",
      summary: [
        "私聊和群聊的通话设置里新增「无人接听概率」拉条",
        "打过去后按概率决定对方/群成员这次接不接，不接会响到超时并留下「未接来电」",
        "默认 20%，0 表示一定会接，100 表示每次都不接，私聊群聊各存各的"
      ]
    }, {
      ver: "v1.0.155",
      date: "2026-12-03",
      summary: [
        "未接来电统一成「未接来电」这一条消息，谁打的就由谁发出",
        "不再出现「XX 没有接听（可能在忙）」这类文案",
        "自己打给对方、对方未接时，也会在自己这边生成一条「未接来电」",
        "私聊、群聊一致；历史聊天里的旧未接记录也会自动转成新样式"
      ]
    }, {
      ver: "v1.0.154",
      date: "2026-12-03",
      summary: [
        "账号状态检测更稳定：超时时间从 5 秒放宽到 9 秒",
        "网络抖动时会自动重试两次，不再一次失败就提示网络错误",
        "已有本地登录态时，网络不好也先进入应用并后台静默复核，联网后封禁/删号仍会立刻生效"
      ]
    }, {
      ver: "v1.0.153",
      date: "2026-12-03",
      summary: [
        "账号检测失败的解决方法提示改为四条",
        "点重试或换流量 / Wi-Fi、开关飞行模式、清理后台再进入、挂梯子或用链接版"
      ]
    }, {
      ver: "v1.0.152",
      date: "2026-12-03",
      summary: [
        "账号状态检测失败时，提示里增加了解决方法",
        "可打开飞行模式再关掉，或开关一次飞行模式后清理后台重新进入"
      ]
    }, {
      ver: "v1.0.151",
      date: "2026-12-03",
      summary: [
        "私聊字卡库、群聊公用字卡库、朋友圈评论字卡库都新增「删除全部字卡」按钮",
        "点击后连续两次确认，防止误删；只清空字卡，分组名称保留",
        "联系人改昵称、换头像后立即保存到本地，刷新不会丢失",
        "旧存档缺少的系统账号独立回复设置会自动补上默认值"
      ]
    }, {
      ver: "v1.0.150",
      date: "2026-12-03",
      summary: [
        "修改联系人头像或昵称后，私聊和群聊里的头像、昵称同步更新",
        "群聊消息头像旁的昵称改为实时读取联系人当前昵称，不再显示改名前的旧名字",
        "引用气泡里的联系人名字也跟随改名更新，历史系统消息仍保留当时的系统昵称"
      ]
    }, {
      ver: "v1.0.149",
      date: "2026-12-03",
      summary: [
        "修复联系人详情页滑动返回仍会跳到主页的问题",
        "详情页和私聊页在返回逻辑里层数相同，旧判断会误以为没退成功，又强制退了一层",
        "现在返回会正确停在原来的私聊或群聊页面"
      ]
    }, {
      ver: "v1.0.148",
      date: "2026-12-03",
      summary: [
        "修复联系人详情页边缘滑动返回直接跳到主页的问题",
        "现在边缘滑动只退回上一层的私聊或群聊，不再多退一层",
        "同一次滑动里系统补发的返回事件会被自动忽略"
      ]
    }, {
      ver: "v1.0.147",
      date: "2026-12-03",
      summary: [
        "通话记录消息旁的头像现在可以点击查看联系人详情",
        "联系人详情页支持左右边缘向内滑动返回私聊或群聊",
        "详情页滑动返回与系统返回行为保持一致"
      ]
    }, {
      ver: "v1.0.146",
      date: "2026-12-03",
      summary: [
        "修复点联系人头像白屏，恢复正常的联系人详情页跳转",
        "详情页跳转增加了有效性校验，找不到联系人时不再切空白页",
        "保留防误触：详情页刚打开瞬间不会误开红包、字卡库"
      ]
    }, {
      ver: "v1.0.145",
      date: "2026-12-03",
      summary: [
        "修复点联系人/群成员头像偶尔误开红包、字卡库等设置页",
        "头像点击后详情页前 0.35 秒不响应点击，挡住连带的幽灵点击",
        "详情页快捷入口加了防误触保护，正常点按不受影响"
      ]
    }, {
      ver: "v1.0.144",
      date: "2026-12-03",
      summary: [
        "主动拉黑开关从联系人详情页移到私聊「拉黑」设置页第一行",
        "拉黑功能与原来一致：对方照常发消息，消息带红色感叹号",
        "主动拉黑只在私聊生效，群聊不再参与拉黑同步"
      ]
    }, {
      ver: "v1.0.143",
      date: "2026-12-03",
      summary: [
        "修复：关闭系统账号开关后，历史系统消息不再丢失系统身份",
        "系统消息按发送时标记永久保留系统头像和昵称",
        "联系人消息的头像下方名称仍跟随开关显示"
      ]
    }, {
      ver: "v1.0.142",
      date: "2026-12-03",
      summary: [
        "修复：引用系统消息会错误显示成联系人名字",
        "引用系统消息现在正确显示系统昵称",
        "输入框上方的引用预览同样区分系统与联系人"
      ]
    }, {
      ver: "v1.0.141",
      date: "2026-12-03",
      summary: [
        "系统昵称加了修改提醒：开启后首次进聊天弹一次提示",
        "聊天里点消息头像下方的系统昵称，直接跳到设置修改",
        "设置页昵称输入框加了铅笔图标和虚线，一眼看出可改"
      ]
    }, {
      ver: "v1.0.140",
      date: "2026-12-03",
      summary: [
        "设置网格调整：「系统账号」移到第三行右下角"
      ]
    }, {
      ver: "v1.0.139",
      date: "2026-12-03",
      summary: [
        "系统账号能像联系人一样独立回复，有自己的延迟和条数",
        "系统设置新增回复延迟、每次回复条数、表情包占比",
        "系统发言占比改为系统回复概率，0% 从不回、100% 必回",
        "系统内容仍取自该联系人的字卡库和表情包库",
        "系统消息照常在头像下方显示自定义昵称"
      ]
    }, {
      ver: "v1.0.138",
      date: "2026-12-03",
      summary: [
        "私聊设置新增「系统账号」板块，群聊不显示",
        "开启后回复按比例随机由「系统」或联系人分开发送",
        "系统头像和昵称都能自定义，昵称默认「系统」",
        "开启后仅对方消息在头像下方显示对应名称",
        "系统发言占比可调 0～100%，默认 50%",
        "只影响文字、拼字卡和表情包，其余照旧由联系人发送"
      ]
    }, {
      ver: "v1.0.137",
      date: "2026-12-03",
      summary: [
        "账号检测提速：进页只核验一次，删号封禁当场识别",
        "删号回登录页提示重新注册，封禁直接进禁止访问页",
        "注册成功会提示，账号已存在自动跳登录页可直登",
        "登录报错分清原因，不再动不动就报网络超时",
        "登录、检测、封禁页改成灰白玻璃质感",
        "字卡库编辑不再被键盘顶飞，第一条始终看得见"
      ]
    }, {
      ver: "v1.0.136",
      date: "2026-12-03",
      summary: [
        "通话小窗拖动加固，异常后不会再卡住拖不动",
        "小窗听筒图标和实时计时都改成白色",
        "小窗底色改成纯黑，更贴近参考图",
        "点小窗仍是直接回全屏，私聊群聊都行"
      ]
    }, {
      ver: "v1.0.135",
      date: "2026-12-03",
      summary: [
        "发现页加回车换行开关，开后回车只换行",
        "发消息发表情后键盘面板不收，点聊天区才收",
        "发帖/评论/回复字卡数改成最少～最多随机",
        "拼字卡开关删掉，两条以上自动逗号横线连"
      ]
    }, {
      ver: "v1.0.134",
      date: "2026-12-03",
      summary: [
        "群聊成员加了管理按钮，可移除成员",
        "删联系人会自动移出所有群，不留空白占位",
        "通话小窗缩小成绿色听筒加实时计时小方块",
        "小窗里图标和头像每隔几秒轮换着显示"
      ]
    }, {
      ver: "v1.0.133",
      date: "2026-12-02",
      summary: [
        "拉黑后历史红标保留，不再跟着当前状态乱变",
        "情侣空间头像对调、退回贴底，日子可自选倒数正数",
        "夜间闪白天、字卡导入闪退、列表卡顿等机型问题修复",
        "情侣天数跨天自动更新，不用再手动强制拉取"
      ]
    }, {
      ver: "v1.0.132",
      date: "2026-11-30",
      summary: [
        "状态库能分组了：点组名展开收起",
        "每个分组能单独设最短最长间隔",
        "分组间隔加了概率拉条，偏短偏长自己调",
        "情侣空间日期算不准的都校准了"
      ]
    }, {
      ver: "v1.0.131",
      date: "2026-11-27",
      summary: [
        "私聊状态不再消失：关掉开关只是固定不动",
        "状态间隔改了立即生效，不按保存也不会秒换",
        "大备份改成边读边打包，聊天再多导出不闪退",
        "情侣空间小箭头加亮加大，深色壁纸也看得见"
      ]
    }, {
      ver: "v1.0.130",
      date: "2026-11-26",
      summary: [
        "情侣空间的小字能调深浅，浅色背景也看得清",
        "新增随机抽取增强：换着分组抽，不连着抽同一条",
        "发现页顶上多了个状态条，开着是绿色",
        "没开启时点状态条就能手动重新打开"
      ]
    }, {
      ver: "v1.0.129",
      date: "2026-11-25",
      summary: [
        "状态库改成一条一条的，能单独改也能多选",
        "每条状态可以单独配颜色，也能批量改色",
        "内置了 10 条常用状态，颜色按类别分好",
        "状态库能搜、能去重、能导入导出"
      ]
    }, {
      ver: "v1.0.128",
      date: "2026-11-25",
      summary: [
        "聊天页顶上的状态挪到返回箭头右边了",
        "状态跟箭头之间留了一点空隙，不贴着",
        "情侣空间主题里不再有页面底色和自定义色号",
        "质感、背景图、透明度这些还都在"
      ]
    }, {
      ver: "v1.0.127",
      date: "2026-11-25",
      summary: [
        "私聊顶上昵称左边多了一个在线状态",
        "状态会自己随机换，几秒到几小时都可能",
        "点状态能设间隔、改状态库、导入导出",
        "每个联系人各有一套状态库，互不影响"
      ]
    }, {
      ver: "v1.0.126",
      date: "2026-11-25",
      summary: [
        "心电波两头都接上了两个头像，中间不再有缝",
        "波形两头各往头像底下多伸了一点",
        "中间那段横线和爱心的位置一点没动",
        "头像压在线上面，线不会画到脸上"
      ]
    }, {
      ver: "v1.0.125",
      date: "2026-11-25",
      summary: [
        "改完朋友圈，原来的点赞和评论都还在",
        "隔很久再改以前发的动态，赞和评论也不丢",
        "改的时候带上去的视频、音乐、位置都留着",
        "还没到的点赞评论，照原间隔继续来"
      ]
    }, {
      ver: "v1.0.124",
      date: "2026-11-25",
      summary: [
        "两边的波纹各往外挪了一点",
        "中间空出的横线挪到正中间",
        "爱心放在那段横线的正中间",
        "爱心和波纹之间留出了空隙"
      ]
    }, {
      ver: "v1.0.123",
      date: "2026-11-25",
      summary: [
        "波纹线两头都接到了两个头像上",
        "波纹和爱心整体往右挪了一点",
        "波形样式跟私人订制版完全一样",
        "平直段还是平行、竖波还是垂直"
      ]
    }, {
      ver: "v1.0.122",
      date: "2026-11-25",
      summary: [
        "波纹复刻私人订制版的形状",
        "波纹平直的地方互相平行",
        "竖起的波纹保持垂直",
        "爱心悬在波纹线的上方"
      ]
    }, {
      ver: "v1.0.121",
      date: "2026-11-25",
      summary: [
        "波纹照着参考图重画，平的地方都平行",
        "竖起的波纹都是垂直的，不再歪",
        "爱心回到线上，跟参考图一样",
        "背景图可以调透明度了"
      ]
    }, {
      ver: "v1.0.120",
      date: "2026-11-25",
      summary: [
        "波纹换成不规则的心电图形状",
        "整条波纹一根线连到底，中间不断",
        "爱心悬在波纹线的上方",
        "背景图不会再把上面的内容盖住"
      ]
    }, {
      ver: "v1.0.119",
      date: "2026-11-25",
      summary: [
        "头像中间的波纹连成一条不断开的线",
        "爱心正好落在线的正中间",
        "背景图整页铺满，往下滚也都在",
        "内容多的页面短屏幕也能一路滚到底"
      ]
    }, {
      ver: "v1.0.118",
      date: "2026-11-25",
      summary: [
        "情侣空间照片只留叠放这一种摆法",
        "左右滑动换照片，滑的时候不会再误开换图菜单",
        "情侣空间一改就立刻存进手机，刷新不丢",
        "导出的文件名固定「AN_说明_日期」，不会再乱码"
      ]
    }, {
      ver: "v1.0.117",
      date: "2026-11-25",
      summary: [
        "挂照片固定摆满三张",
        "叠放三张叠在一起，左右滑动换一张",
        "滑到哪张哪张就在最上面",
        "错落摆法照示意图重新排"
      ]
    }, {
      ver: "v1.0.116",
      date: "2026-11-25",
      summary: [
        "挂照片三种摆法照着示意图重排",
        "叠放两张相叠，点前面那张翻页",
        "晾一排换成弯绳子加小夹子",
        "错落三张大小错开叠得更自然"
      ]
    }, {
      ver: "v1.0.115",
      date: "2026-11-24",
      summary: [
        "情侣空间换成银灰粉雾的朦胧色调",
        "照片位默认摆好三个空拍立得",
        "点空拍立得放照片，点照片能换能移",
        "头像中间的波纹两边都有更错落"
      ]
    }, {
      ver: "v1.0.114",
      date: "2026-11-24",
      summary: [
        "私聊右边缘有个小箭头，点一下进情侣空间",
        "从右边缘往左滑也能进，退出来还是这一页",
        "能改标题、头像、昵称、在一起多少天",
        "三张照片三种摆法，纪念日生日自己倒数"
      ]
    }, {
      ver: "v1.0.113",
      date: "2026-11-23",
      summary: [
        "更新日志按日期分组，同一天的几版收在一起",
        "点日期展开那天发了哪几版，再点一次收起",
        "最新那天默认展开，其他日期收着，一屏看得更远",
        "版本里每条改动照旧编号，点开那一版才展开"
      ]
    }, {
      ver: "v1.0.112",
      date: "2026-11-23",
      summary: [
        "撤回也包含表情包：对方和我都可能撤到表情包",
        "撤回的表情包点「查看」能直接看那张图",
        "聊天统计新增拍一拍：次数、Top10 和词云",
        "对方拍一拍的次数单独一项，一眼能看到"
      ]
    }, {
      ver: "v1.0.111",
      date: "2026-11-22",
      summary: [
        "拼字卡的字卡之间用黑灰色「，」连起来",
        "「，」加粗加深，明显比正文浅一档，一眼分出是哪几张拼的",
        "私聊、群聊、朋友圈正文和评论都用这套显示",
        "长句拼卡、@ 高亮这些原有显示都照常"
      ]
    }, {
      ver: "v1.0.110",
      date: "2026-11-22",
      summary: [
        "私聊通话设置新增「对方主动挂断」开关和概率拉条",
        "真实挂断概率压得很低，拉条只在这个基础上再降",
        "聊天和群聊每条消息都显示头像，连续发也每条显示",
        "拼字卡的字卡之间用「，」隔开，一眼看出哪几张拼的"
      ]
    }, {
      ver: "v1.0.109",
      date: "2026-11-18",
      summary: [
        "特别警示改成居中公告弹窗，不再占满整屏",
        "拉黑拆成「隔多久判一次」和「被拉黑持续多久」两组区间",
        "两组各自最短～最晚、可混用分钟和小时",
        "老存档没第二组时沿用原来那组的值，行为不变"
      ]
    }, {
      ver: "v1.0.108",
      date: "2026-11-18",
      summary: [
        "对方拉黑改成和来电一样：间隔+概率判定",
        "点聊天里对方头像直接进 TA 的详情页",
        "详情页新增拉黑开关，TA 消息带红感叹号",
        "免责声明加红字三禁，每个版本首开弹窗"
      ]
    }, {
      ver: "v1.0.107",
      date: "2026-11-18",
      summary: [
        "作者页四个图标改成线条样式，看着更干净",
        "置顶 / 删除会话页的说明精简成一两行",
        "版权声明新增：禁止在抖音、快手传播与扩圈",
        "联系作者的小红书改成小红书号"
      ]
    }, {
      ver: "v1.0.106",
      date: "2026-11-18",
      summary: [
        "信再长也不会把「在这封信下面回信」顶出屏幕",
        "信件内容改成在信纸里上下滑，回信按钮固定在底部",
        "来信 50～100 条的长信一样能回，按钮一直都在",
        "读信页和信箱里点开的整封都改了"
      ]
    }, {
      ver: "v1.0.105",
      date: "2026-11-18",
      summary: [
        "通话设置新增「主动打来概率」拉条，私聊群聊各存各的",
        "到间隔按这个概率随机打，没掷中就等下一个间隔、不补打",
        "设 0% 就一直不打，拖到 100% 每个间隔都打",
        "老存档没有这个值按 100% 算，升级后行为不变"
      ]
    }, {
      ver: "v1.0.104",
      date: "2026-11-17",
      summary: [
        "苹果手机边缘左滑、系统返回，都能真的退回上一层",
        "一次手势只退一层，不会连退好几层也不会卡住",
        "返回被别的状态吞掉时，自动兜底也退一层",
        "切后台再回到 App，返回记录自动校准"
      ]
    }, {
      ver: "v1.0.103",
      date: "2026-11-17",
      summary: [
        "表情包发出去也会标已读，双勾不再只出现在文字上",
        "对方来信「在这封信下面回信」按钮，旧存档手机上照样出现",
        "来信/回信条数严格按设置：设 50～100 就一定在这个区间",
        "换手机、导入旧备份后这些也都正常"
      ]
    }, {
      ver: "v1.0.102",
      date: "2026-11-17",
      summary: [
        "拉黑概率整体大幅调低：按设置值的平方再打三折",
        "设 30% 实际每次机会约 2.7%，设 50% 约 7.5%",
        "设置页会显示实际概率，拉黑不再动不动就来",
        "依然按你设的数值来，设得越高越容易触发"
      ]
    }, {
      ver: "v1.0.101",
      date: "2026-11-14",
      summary: [
        "群聊一封信多人回信时可以正常往下滑，看全所有人",
        "修的是读信页信封卡片被压扁、后面几段被裁掉的问题",
        "私聊、群聊的来信都适用，回信再多也能滑到底",
        "覆盖安装新版即可，旧信件不用重新导入"
      ]
    }, {
      ver: "v1.0.100",
      date: "2026-11-14",
      summary: [
        "信箱信封封面写收信人：TA 寄来的显示你的昵称",
        "对方来信的火漆圆圈同步用你昵称的第一个字",
        "我寄出的信照旧显示所选联系人/群的昵称",
        "与聊天里的信卡封面逻辑对齐，两边显示一致"
      ]
    }, {
      ver: "v1.0.99",
      date: "2026-11-14",
      summary: [
        "问卷作答完全随机：不管几个选项，不再总选同一个",
        "群聊私聊、单选多选全部生效，选项分布均匀",
        "修的是生成作答的随机算法，旧问卷记录不受影响",
        "发新版本后覆盖安装即可，无需重新导入数据"
      ]
    }, {
      ver: "v1.0.98",
      date: "2026-11-14",
      summary: [
        "修复导入成功但刷新后表情包归零的问题，这次真的落盘了",
        "启动与导入途中禁止抢先存盘，朋友圈表情包不被空数据顶掉",
        "表情包库被清空过的设备，启动时会从本地留存里自愈找回",
        "把新版发到手机上重新导入一次，表情包朋友圈都能找回"
      ]
    }, {
      ver: "v1.0.97",
      date: "2026-11-14",
      summary: [
        "导出加固：内容太大不再直接失败，自动跳过放不下的大文件继续导",
        "导出失败会告诉你具体原因，超大图/视频/音频会标注跳过了几个",
        "导入表情包更稳：老格式认得出、认不出也不清空，刷新后不再丢",
        "导入完成的提示会写清楚我的表情包恢复了多少个"
      ]
    }, {
      ver: "v1.0.96",
      date: "2026-11-14",
      summary: [
        "撤回消息后的「重新编辑」修好了：点一下原文完整回到输入框，改完再发",
        "撤回提示新增「查看」：不管谁撤回的消息，点一下都能看到原文",
        "寄出回信整封进信箱、也作为消息进聊天记录，点信卡同一张信纸",
        "修复看完信返回后跳到旧聊天记录的问题，返回后停最新位置"
      ]
    }, {
      ver: "v1.0.95",
      date: "2026-11-13",
      summary: [
        "拉黑新增「对方主动解除」：有开关和概率，可提前把你拉出来",
        "主动拉黑、主动解除都按机会掷点，概率低就真很少触发",
        "导入旧版备份会自动找回我的表情包，老格式也能认"
      ]
    }, {
      ver: "v1.0.94",
      date: "2026-11-13",
      summary: [
        "拉黑概率改成到一次机会才掷一次，概率低真的很少拉黑",
        "两次拉黑的间隔严格按你设的最短最长时间随机",
        "被拉黑期间发的消息，红色感叹号会一直留着不再消失",
        "拉黑设置改完要点「保存设置」才生效；图标声明补全"
      ]
    }, {
      ver: "v1.0.93",
      date: "2026-11-13",
      summary: [
        "私聊设置新增「拉黑」：能设概率让对方主动拉黑你",
        "被拉黑时聊天里会提示，你发的消息带红色感叹号",
        "拉黑时长可设最短最长，到点自动解除并提示",
        "拉黑期间双方照样能发消息，只是你的消息带感叹号"
      ]
    }, {
      ver: "v1.0.92",
      date: "2026-11-13",
      summary: [
        "夜间模式下皮肤气泡里的图片、表情包恢复原色",
        "消息里的 emoji 在夜间皮肤气泡里不再变色失真"
      ]
    }, {
      ver: "v1.0.91",
      date: "2026-11-13",
      summary: [
        "语音条、表情包消息也跟着气泡皮肤一起换",
        "皮肤气泡里的引用文字颜色调清楚，更好认",
        "打语音、视频通话时也同步当前会话的气泡皮肤",
        "通话里只有文字/表情包/语音套皮肤，红包转账照旧"
      ]
    }, {
      ver: "v1.0.90",
      date: "2026-11-13",
      summary: [
        "每个私聊、群聊设置里新增「聊天气泡」，进去就能换",
        "内置微信日间、微信夜间两套气泡，带预览，点了就换",
        "气泡只对文字和图片消息生效，其他消息照旧",
        "每个会话各自选各自的，互不影响；夜间模式也适配"
      ]
    }, {
      ver: "v1.0.89",
      date: "2026-11-13",
      summary: [
        "打开私聊或群聊，记录直接落在最底下最新一条，不用手滑也不用等",
        "没有滚动动画，进去就是最终位置；图片晚一步撑开也继续贴住底部",
        "进去之后自己往上翻，不会被自动拽回底部"
      ]
    }, {
      ver: "v1.0.88",
      date: "2026-11-12",
      summary: [
        "聊天里的信卡改成一整只信封：封口、火漆、给谁、几封都齐，点开就读",
        "点信封进全屏读信页，整封一页看完，回信也在这页里写",
        "信箱加了「管理」：能一次选好几封一起删，聊天里对应信卡一并删掉"
      ]
    }, {
      ver: "v1.0.87",
      date: "2026-11-12",
      summary: [
        "聊天里和信箱里的信封，都换成很浅的灰白色",
        "信封改扁长的横长方形；聊天信卡收成小信封，点开才展开",
        "写给群聊：群里每个成员都在同一封下面用各自名字回一封"
      ]
    }, {
      ver: "v1.0.86",
      date: "2026-11-12",
      summary: [
        "写信页的寄出按钮、选中的收信人名字块，从黑色改成很淡的灰白"
      ]
    }, {
      ver: "v1.0.85",
      date: "2026-11-11",
      summary: [
        "写信纸换成简单的白灰竖版，收信人改成点名字块，点了就换",
        "寄信、回信都会在私聊里留一张信卡：我写了信 / 我回了信",
        "对方的回信、主动来信也会在私聊里发一张对应的信卡",
        "信卡发出去对方当收到消息，按聊天设置回字卡表情包红包"
      ]
    }, {
      ver: "v1.0.84",
      date: "2026-11-11",
      summary: [
        "信纸右上角改成清爽的「手写一封」入口",
        "每次进信箱，所有信一律回到没拆的信封状态",
        "不管上次有没有点「合上」，退出再进都要重新拆"
      ]
    }, {
      ver: "v1.0.83",
      date: "2026-11-11",
      summary: [
        "信的版式改成参考文件那样：上面 TO 收信人，下面 —— 自己署名",
        "称呼和署名都跟着个人资料、寄给谁实时变，改资料信上也变",
        "对方主动来信另算一条，不占次数；拆开就在信下面回，回完结束",
        "一封信只能寄一次、只能回一次，回完就封口，不能一直往下接"
      ]
    }, {
      ver: "v1.0.82",
      date: "2026-11-11",
      summary: [
        "数据管理页只留真正能用的项目，看着更清爽",
        "同一行的「大容量库已启用」、容量对比和图片占用都照旧保留"
      ]
    }, {
      ver: "v1.0.81",
      date: "2026-11-11",
      summary: [
        "系统返回键、屏幕左右边缘向内滑，都改成返回上一层，不再一点就退出",
        "退出顺序：弹窗 → 预览 → 通话 → 设置 → 页面 → 首页",
        "已经在聊天列表首页时，第一次返回只提示，再按一次才退出",
        "更新日志改回卡片式：一版一张卡，点开就看这一版改了哪几条"
      ]
    }, {
      ver: "v1.0.80",
      date: "2026-11-11",
      summary: [
        "更新日志全部精简：一版只留几句话概括改动",
        "每版最多四条，标题就写改了什么，点进去一页看完，不用翻半天",
        "版本号、日期、历史记录一条没少，只是不再逐条展开细讲"
      ]
    }, {
      ver: "v1.0.79",
      date: "2026-11-11",
      summary: [
        "更新日志目录改成按日期分组：日期做成大标题，一天一段",
        "那天的版本号缩成一排灰透色小胶囊，点哪个进哪个版本",
        "同一天改过好几版的时候，几个胶囊并排放在这一天下，不再散着",
        "胶囊上还写着这一版有几项改动，扫一眼就知道哪版改动多"
      ],
    }, {
      ver: "v1.0.78",
      date: "2026-11-11",
      summary: [
        "更新日志打开先是一个目录页，列着所有版本，点哪一版就进哪一版",
        "进到版本里之后可以左右滑动翻页，像看小说一样一页一页翻",
        "不想滑就点「上一版 / 下一版」，右上角写第几 / 共几版",
        "左上角「‹ 目录」随时回到版本目录，不用退出去再进来"
      ],
    }, {
      ver: "v1.0.77",
      date: "2026-11-11",
      summary: [
        "数据管理里能看到总容量、已用、还剩多少，还有一个占用比例的进度条",
        "聊天图片单独列了一个图库，点开就能一张张看，图上标着是谁发的",
        "图库占了多少空间也写进数据管理，多少张、多大一眼看到",
        "更新日志改成目录式：点目录里的版本直接跳过去，正文连着往下读"
      ],
    }, {
      ver: "v1.0.76",
      date: "2026-11-11",
      summary: [
        "持久化保护按实际环境显示，不再一律写「未开启」",
        "点那一行能看详细说明，也会当场再申请一次",
        "装成 App 后显示「随应用保存，清数据才丢」",
        "说清楚一件事：这个申请在网页里本来就不会弹系统授权框，不是坏了"
      ],
    }, {
      ver: "v1.0.75",
      date: "2026-11-11",
      summary: [
        "装成 App 之后导出文件，文件名不再变成一串看不懂的字母数字",
        "导出都按「AN_中文说明_日期」命名，中文看得懂",
        "导出的文件直接落在手机的「下载」文件夹里，按名字就能找到",
        "没装成 App、用浏览器打开时还是原来的下载方式，用法没有变化"
      ],
    }, {
      ver: "v1.0.74",
      date: "2026-11-11",
      summary: [
        "导入、导出全程都有进度条了，走到哪一步、还剩多少一眼能看到",
        "导出全部数据时会把聊天图片、朋友圈图片视频、歌曲和封面一起打包",
        "导入备份时会顺手把里面的图片全部搬进图片库，导入完马上就能看",
        "备份里以前只有歌曲名单没有音频本体，导入后点开没声音，这个修好了"
      ],
    }, {
      ver: "v1.0.73",
      date: "2026-11-09",
      summary: [
        "问卷的回答时间改成每个会话各存一套，私聊、群聊互不影响",
        "问卷设置里多了一个「保存到某个会话」的按钮，改完能按会话存住",
        "信纸换成硫酸纸质感，灰白和淡粉两种，随信记下用的是哪张",
        "信纸可以换成自己的底图，也能一键去掉"
      ],
    }, {
      ver: "v1.0.72",
      date: "2026-11-06",
      summary: [
        "修好了寄信「点完没送到」：用老存档打开时，信件和问卷当场报错中断",
        "发问卷后问卷页会自动收起，不再停在屏幕上等你关",
        "每发一份问卷都会立刻出现在「问卷记录」里",
        "对方的回信直接接在你写的那封信下面，还是同一封"
      ],
    }, {
      ver: "v1.0.71",
      date: "2026-11-06",
      summary: [
        "单选还是多选不再藏在齿轮里，发问卷时直接两个大按钮点一下",
        "齿轮里只留回答时间、单位和「显示谁选了什么」",
        "修好了写信页「点了寄出没反应」：按钮从信纸角落挪到下面整行",
        "寄给谁的下拉单独留在信纸底部，不再和寄出按钮挤一行"
      ],
    }, {
      ver: "v1.0.70",
      date: "2026-11-06",
      summary: [
        "一起听的回应时间改成「最短～最长」，单位只有分钟和小时，数字能自己输",
        "每个会话的主动邀请间隔也改成「最短～最长」，同样按分钟 / 小时填",
        "群聊问卷能点名让谁来答，还能一键全选、全不选",
        "不点名就每个成员各答一次，各回一张自己选的卡片"
      ],
    }, {
      ver: "v1.0.69",
      date: "2026-11-06",
      summary: [
        "「一起听」搬进聊天加号菜单，选好歌直接邀请当前这个会话",
        "邀请能设接受 / 拒绝概率、必须接受和回应时限",
        "对方主动邀请改成每个会话单独开关、单独概率和间隔，也在小齿轮里",
        "发现页的「一起听歌」只剩歌曲库和封面，邀请设置全部搬走"
      ],
    }, {
      ver: "v1.0.68",
      date: "2026-11-06",
      summary: [
        "问卷的回答时间单位改成秒和分钟，不再用小时",
        "发问卷时，时间和其他设置都收进右上角小齿轮",
        "发出去的题目和选项卡片重新做得柔和，不再是硬邦邦的方框",
        "发现页多了「问卷记录」，对方每一次选好或超时都一条条记着"
      ],
    }, {
      ver: "v1.0.67",
      date: "2026-11-06",
      summary: [
        "聊天输入框的加号菜单里多了「问卷」，私聊群聊都能发",
        "问卷可以自己写题目、加不限数量的选项，还能定对方多久之内选好",
        "群聊问卷每个成员各自选，能看谁选了什么、每项几票",
        "对方选好之后，会回一张「选好了选项」的卡片"
      ],
    }, {
      ver: "v1.0.66",
      date: "2026-11-06",
      summary: [
        "主动发消息加了「到点随机发送」开关和概率滑条",
        "开关关掉时，还是严格按你设的间隔时间发送",
        "通话中挂断前会先问一句，手滑点到了也挂不掉",
        "聊天页刷新之后，正在进行的通话会自动接回来"
      ],
    }, {
      ver: "v1.0.65",
      date: "2026-11-05",
      summary: [
        "聊天统计看单个会话时，左上角返回先回总览，不用再找那行小字",
        "看单个会话时，顶栏直接显示这个私聊 / 群聊的名字",
        "更新日志改成一个版本一张卡片，收起只显示这次更新了什么",
        "点开卡片才展开详细说明：改了什么、有什么用、修了什么"
      ],
    }, {
      ver: "v1.0.64",
      date: "2026-11-05",
      summary: [
        "未接来电、撤回、@、红包退回等通知不再进统计",
        "@ 过的消息只按正文里的字卡统计，不会再冒出「@某某，…」这种怪字卡",
        "群聊长按成员头像只 @ 一次，不会一次出现两个 @",
        "长按 0.5 秒松手、以及中途划走，都照旧取消，不会误 @"
      ],
    }, {
      ver: "v1.0.63",
      date: "2026-11-05",
      summary: [
        "聊天统计整页换成和主题一致的黑白灰银",
        "撤回提示、系统通知这类消息不再算进聊天条数，也不会进字卡排行",
        "词云改成直接放前 10 条完整字卡，一条字卡就是一个词",
        "词云挪到页面最上方，往下才是总条数，最后才是字卡 Top10"
      ],
    }, {
      ver: "v1.0.62",
      date: "2026-11-05",
      summary: [
        "发现页新增「聊天统计」：全部 / 私聊 / 群聊各有多少条聊天记录",
        "每个私聊、每个群聊还能单独点进去看它自己有多少条",
        "每个界面都分开显示「我发的」「对方发的」，还能看到多少个会话",
        "另外给出出现最多的字卡 Top10，每条出现过几次一目了然"
      ],
    }, {
      ver: "v1.0.61",
      date: "2026-11-01",
      summary: [
        "通话里点对方的消息，现在也能直接删掉，和普通聊天一样",
        "每个版本第一次打开会问一句要不要关掉开屏动画，关掉后直接进聊天列表",
        "通话里对方回话完全按你设的拼字卡来：开关、概率、最少～最多张",
        "群聊通话里成员说的话，同样按群公共字库 / 成员私用库的比例抽"
      ],
    }, {
      ver: "v1.0.60",
      date: "2026-11-01",
      summary: [
        "通话里发红包用的就是聊天页那个面板",
        "红包转账样式和聊天一致，群聊也有手气最佳",
        "点通话里的红包能直接领，弹出的领取详情也是聊天里那个",
        "你发的红包对方照常来领，钱包照常扣钱进钱"
      ],
    }, {
      ver: "v1.0.59",
      date: "2026-11-01",
      summary: [
        "打电话时发红包，填金额的框当场就弹出来，不用等挂断",
        "你发的红包对方会来领，领了还是退回了都会告诉你，聊天记录里也一起变",
        "通话里的表情包气泡边框和真实聊天一样粗，点边上就能引用 / 撤回",
        "点通话里的表情包当场全屏看大图，不用挂断再看"
      ],
    }, {
      ver: "v1.0.58",
      date: "2026-11-01",
      summary: [
        "通话（语音/视频）里的聊天会自动接进对应的私聊 / 群聊记录",
        "「三个点」里加了开关，可以随时关掉不同步（默认是开的）",
        "通话里能引用任意一条消息、撤回自己的、发红包、发表情包",
        "对方也会按你设的概率引用、撤回、发红包、@你"
      ],
    }, {
      ver: "v1.0.57",
      date: "2026-11-01",
      summary: [
        "聊天输入框左边多了一个麦克风按钮（私聊、群聊都有）",
        "点一下开始录音，再点一下结束并把这段语音发出去",
        "发出的语音会显示是几秒，点一下能播放 / 引用 / 撤回 / 删除",
        "最长能录 60 秒，到点会自动结束并发送"
      ],
    }, {
      ver: "v1.0.56",
      date: "2026-10-31",
      summary: [
        "修好了部分手机（尤其华为）发图片、朋友圈发图时闪退、白屏的问题",
        "修好了滚动长截图聊天记录时闪退的问题",
        "修好了导入表情包时白屏、整个页面重新加载的问题",
        "发出去的图片会先自动压缩，几十张图一起发也不会把手机内存撑爆"
      ],
    }, {
      ver: "v1.0.55",
      date: "2026-10-25",
      summary: [
        "「开屏动画」设置页新增「显示默认开屏动画」开关，默认打开",
        "关掉之后打开应用就不再播「次元突破」那段默认动画",
        "关掉时：设置过视频的仍然先播视频，没设置的直接进主页",
        "开关状态会记住，下次打开还是你选的那样"
      ],
    }, {
      ver: "v1.0.54",
      date: "2026-10-25",
      summary: [
        "新加了一个默认开屏动画：黑白故障风，加载完点「进入」才进主页",
        "设过开屏视频的先播自己的，播完再接默认动画",
        "没设置过开屏视频的，打开就是这段默认开屏动画",
        "动画里没走完加载条也不会卡住：「进入」最多 6 秒一定出现"
      ],
    }, {
      ver: "v1.0.53",
      date: "2026-10-24",
      summary: [
        "修好了通话录音「录了很久、回听只有几秒」的问题",
        "现在是一边录一边存，已经录到的部分不会再丢",
        "结束录音时万一手机没回报，也能把已经录到的正常发出去，不会卡住",
        "显示多少秒就是真录了多少秒，发出的语音条能完整听回来"
      ],
    }, {
      ver: "v1.0.52",
      date: "2026-10-24",
      summary: [
        "所有提示、确认、输入弹窗都换成应用自己的了，不会再带出网页地址",
        "提示弹窗不再带「网址为 xxx 的网页显示」",
        "删除联系人、清空记录、清空全部数据这些确认也一样，不再露出链接",
        "改昵称、改群名、改余额、加分组这类输入框也换成了应用内的"
      ],
    }, {
      ver: "v1.0.51",
      date: "2026-10-24",
      summary: [
        "导出文件名改成看得懂的中文，没有字母串",
        "全部数据备份：AN_全部数据备份_日期.json",
        "字卡：AN_字卡_库名.txt／.json，单个分组再带分组名",
        "聊天记录、拍一拍文案、朋友圈公共评论字卡的导出名也统一成同一套"
      ],
    }, {
      ver: "v1.0.50",
      date: "2026-10-23",
      summary: [
        "没接到的电话那条消息前面加了图标，不再只是一句光秃秃的字",
        "语音来电是话筒图标，视频来电是摄像机图标，一眼能分清",
        "图标颜色跟着气泡走，自己发的、对方发的、夜间模式都看得清",
        "群聊里照样带成员头像和名字，图标跟文字在同一行左侧"
      ],
    }, {
      ver: "v1.0.49",
      date: "2026-10-23",
      summary: [
        "没接到的电话改成聊天里的一条「未接来电」消息，谁打的就由谁发",
        "私聊：对方打来没接就是对方发；我打出去没人接就是我这侧发",
        "群聊：哪个成员打的就由哪个成员发，带头像和名字",
        "电话一接通就自动检查麦克风和摄像头权限，没开就弹系统授权"
      ],
    }, {
      ver: "v1.0.48",
      date: "2026-10-23",
      summary: [
        "「对方打给我」里两个开关合成一个，不再重复",
        "打开就按间隔自己打过来，关掉就完全打不进来",
        "通话间隔、打过来用语音还是视频都挂在这一个开关下面",
        "以前设过的按「主动打给我」那一个算，不用重设"
      ],
    }, {
      ver: "v1.0.47",
      date: "2026-10-23",
      summary: [
        "「对方打过来用什么」换成一条拉条，语音和视频的比例自己拖",
        "私聊、群聊各存一份比例，改一个不影响另一个",
        "群成员打过来也按这条走，不再一律当成视频",
        "来电通知和通话记录跟着实际比例走，语音视频不再对不上"
      ],
    }, {
      ver: "v1.0.46",
      date: "2026-10-23",
      summary: [
        "输入字卡的地方多了「粘贴」按钮",
        "输入框明确放开系统的长按选择，能动的地方都让它能动",
        "表情包面板上方的说明文字收成一行，点一下展开、再点收起",
        "表情包面板加高，表情包区域能正常往下滑到底"
      ],
    }, {
      ver: "v1.0.45",
      date: "2026-10-23",
      summary: [
        "来电通知写清楚是谁的语音还是视频，不再是一句笼统的「来信息了」",
        "响到超时还没接，会再补一条「未接来电」通知，私聊群聊都有",
        "悬浮小窗和自己的画面改成指针 + 触摸两条通道，任何机型都拖得动",
        "同一个红包不会再被刷成一长串，金额备注完全一样只留一条"
      ],
    }, {
      ver: "v1.0.44",
      date: "2026-10-21",
      summary: [
        "群聊的语音通话和视频通话合并成一个「语音通话」，跟微信一样",
        "点「+」里的「语音通话」会先打开「选择成员」页，选谁进来谁才参与",
        "第一行是你自己、默认带上不能取消；选了人右上角「确定」才会亮",
        "顶部有搜索可以找人；最上面的大头像是群头像，头像都是实时同步的"
      ],
    }, {
      ver: "v1.0.43",
      date: "2026-10-21",
      summary: [
        "「···」里新增背景模糊 / 清晰开关，四种通话都能用",
        "没设壁纸写「默认背景」，设了写「设置的背景」",
        "视频通话开着摄像头时这一行自动隐藏（画面已经铺满，切了也看不出来）",
        "群聊视频底部按钮收进「更多」，和另外三套一致"
      ],
    }, {
      ver: "v1.0.42",
      date: "2026-10-21",
      summary: [
        "默认背景调清楚了，不再糊成一团、暗得看不清",
        "四种通话的默认背景都能看出是放大的头像",
        "拨出等接通、对方打来等接听、接通之后，三种状态一下都是这个样子",
        "背景上那层压暗的渐变也减淡了，字和按钮照样看得清"
      ],
    }, {
      ver: "v1.0.41",
      date: "2026-10-21",
      summary: [
        "语音通话和群聊视频的整页背景统一成一套",
        "没设壁纸时：对方头像放大后模糊铺满整屏，不再是单调的深灰底",
        "拨出等接通、对方打来等接听、接通之后，三种状态下背景都是这个样子",
        "设了壁纸也是模糊 + 提亮，跟私聊视频一致"
      ],
    }, {
      ver: "v1.0.40",
      date: "2026-10-21",
      summary: [
        "「我打给对方」两项各加独立开关，私聊群聊都有",
        "关掉「可能拒接」就一定接通，不会被拒",
        "关掉「无人接听自动结束」就一直等，不自己挂断",
        "开关关掉时下面那个数字框一起收起来"
      ],
    }, {
      ver: "v1.0.39",
      date: "2026-10-21",
      summary: [
        "私聊语音全屏页两个键换成视频通话的配色",
        "平时是深灰底 + 白色图标，不再是一块白圆片",
        "录音键按下去：底色翻成浅白、图标变红，再按一下结束并发送",
        "「更多」面板和按键一起翻色，收起来再翻回去"
      ],
    }, {
      ver: "v1.0.38",
      date: "2026-10-21",
      summary: [
        "「通话设置」图标换成绿色电话，私聊群聊共用",
        "接通后背景是模糊头像铺满，头像方正摆中间",
        "自己的画面缩到右上角那个竖着的小长方形里，关着摄像头就显示自己的头像",
        "呼叫页和来电页重做：方头像 + 名字 + 提示，不再全黑"
      ],
    }, {
      ver: "v1.0.37",
      date: "2026-10-21",
      summary: [
        "私聊的视频通话整页重新做了，排版照着微信的视频通话来",
        "左上角加回了「两个方块叠在一起」的缩小成小窗图标，右上角是换前后镜头",
        "底部三个大圆键：麦克风 / 更多 / 摄像头",
        "摄像头关着是暗底 + 一道斜杠，打开后斜杠消失、黑白整个反过来"
      ],
    }, {
      ver: "v1.0.36",
      date: "2026-10-21",
      summary: [
        "手机系统开着深色模式时，角色头像不会再变色 / 发灰 / 被压暗了",
        "界面只认应用里的日间 / 夜间开关，手机系统是不是深色完全不影响",
        "应用没开夜间时，系统深色也不再强行反色",
        "应用自己的夜间模式照旧：开了还是黑底、图片自动还原成原色"
      ],
    }, {
      ver: "v1.0.35",
      date: "2026-10-19",
      summary: [
        "「···」面板更短，只留通话里真会用的那几项",
        "面板上每一项按下去都真的有用、都有反应",
        "录音、打字回复、通话背景、转成视频、取消这些都还在原来的位置",
        "群聊那张面板是同一块，所以那边一起收起来了"
      ],
    }, {
      ver: "v1.0.34",
      date: "2026-10-19",
      summary: [
        "没录音时录音键和「更多」长得一样：白圆片深图标",
        "「更多」点开那一刻会反过来：变成深色圆片、浅色图标，收起来又变回白色",
        "中间那个挂断还是原来的大红圆片，位置和颜色都没动",
        "群聊的语音通话用的是同一套底部按键，所以那边也跟着一致了"
      ],
    }, {
      ver: "v1.0.33",
      date: "2026-10-18",
      summary: [
        "消息区只渲染最近一段，往上翻自动接着加载",
        "打字的响应速度跟记录条数彻底脱钩了，几万条和几十条一样跟手",
        "键盘升起降下不再卡顿，点输入框弹起来更快，整个页面不会跟着抖一下",
        "发消息立刻出现在最下面，不会再先顿一下才出来"
      ],
    }, {
      ver: "v1.0.32",
      date: "2026-10-17",
      summary: [
        "通话页左下角改成录音键，按一下录、再按一下发出",
        "录音时键变红闪，屏上一直写「录音中 N 秒」",
        "右下角扬声器换成「···」，右上角那个撤掉",
        "通话里的语音是带波形和时长的语音条，点一下就回放"
      ],
    }, {
      ver: "v1.0.31",
      date: "2026-10-16",
      summary: [
        "私聊语音整页重排：大头像 + 三键，左上角可收小窗",
        "顶上那行随状态变：计时 / 正在呼叫 / 还剩几秒",
        "荧光绿换成浅灰，只有挂断键还是白黑红",
        "录音、打字、换背景收进右上角「···」"
      ],
    }, {
      ver: "v1.0.30",
      date: "2026-10-16",
      summary: [
        "通话设置分四块：开关 / 打给我 / 我打给对方 / 规则",
        "摄像头默认关着，能切换前后镜头，默认镜头可设",
        "底部两排：上排功能键、下排正中挂断，左边收起",
        "「成员」里看谁在通话：可单独静音、可再请进群"
      ],
    }, {
      ver: "v1.0.29",
      date: "2026-10-15",
      summary: [
        "通话能收起成小窗，浮在所有页面上，拖着放、点回全屏",
        "自己发的语音条点一下就能回放",
        "通话背景可以换，语音和视频各记一份",
        "群聊通话有人会拒接，只跟加入的人聊，上方排头像"
      ],
    }, {
      ver: "v1.0.28",
      date: "2026-10-15",
      summary: [
        "新增语音 / 视频通话，聊天「+」和联系人页都能打",
        "全屏通话按字幕式排，你说的靠右、对方靠左",
        "录音是点一下开始、再点一下结束，通话里也能打字",
        "通话回复照旧走字卡库和表情包，停用的分组不抽"
      ],
    }, {
      ver: "v1.0.27",
      date: "2026-10-15",
      summary: [
        "表情包加到几百个再批量加不再白屏，显示进度",
        "表情包数量不再有上限，六七百个也能正常放、正常翻",
        "列表用缩略图，几百个也不卡，发出去还是原图",
        "新增转移 / 复制表情包，可整库或勾选搬走"
      ],
    }, {
      ver: "v1.0.26",
      date: "2026-10-15",
      summary: [
        "群聊拍一拍设置页新增「全部查重去重」——原来这一页一个去重按钮都没有",
        "私人拍一拍也补了「全部查重去重」",
        "拍一拍去重沿用同一套判定：只差看不见的字符、空格的重复也算同一条",
        "停用的分组在回复、主动发消息、红包里都不会被抽到"
      ],
    }, {
      ver: "v1.0.25",
      date: "2026-10-15",
      summary: [
        "只差空格、换行、零宽字符的重复字卡也会被清掉",
        "朋友圈停用的分组不再被评论，也不会被旧数据顶回",
        "朋友圈公共评论字卡库把分组全删掉后，旧字卡不会自己回来",
        "导入和批量转移字卡时也查重，不再造重复"
      ],
    }, {
      ver: "v1.0.24",
      date: "2026-10-13",
      summary: [
        "查重去重现在跨分组，不同分组里一样的也清掉",
        "停用的分组不会再被抽到，界面标记和行为一致",
        "停用 / 启用分组改为立即保存，不再因为马上退出而丢失",
        "所有字卡库顶部新增全局搜字卡，自动跳转并高亮"
      ],
    }, {
      ver: "v1.0.23",
      date: "2026-10-13",
      summary: [
        "主动发消息的间隔改小时 / 分钟立刻生效",
        "回复延迟的数字和时间单位改完会立刻保存，不怕直接退出丢失",
        "联系人之间互相点赞、评论、回复朋友圈，同样会推手机系统通知",
        "朋友圈的发帖与互动通知改由保活心跳统一驱动，后台运行期间到点就推"
      ],
    }, {
      ver: "v1.0.22",
      date: "2026-10-13",
      summary: [
        "更新日志改版：先用黑体逐条概括本次更了哪几项，再逐条写详情",
        "免责声明最前面新增「关于本版本（请先阅读）」",
        "苹果手机键盘弹起时输入框不再飞到屏幕顶部、不再留大片空白",
        "苹果手机切到别的应用再切回来不再先黑一下"
      ],
    }, {
      ver: "v1.0.21",
      date: "2026-10-12",
      summary: [
        "红包备注可以关联字卡库，并按你设定的比例抽取",
        "「我」页新增免责声明入口，随时可查",
        "苹果手机导出全量备份后可以直接返回应用"
      ],
    }, {
      ver: "v1.0.20",
      date: "2026-10-12",
      summary: [
        "后台消息提醒更可靠（退到后台也能推到通知栏、点击通知直接进对应聊天）",
        "消息提醒统一以手机系统通知为准",
        "后台保持更省电、从后台切回前台恢复更快",
        "补充说明锁屏提醒到底能做到什么程度"
      ],
    }, {
      ver: "v1.0.19",
      date: "2026-10-12",
      summary: [
        "测试推送按钮一定会有反馈",
        "消息提醒增加兜底，不再「点了完全没反应」",
        "后台保持改为多种方式叠加",
        "后台保持自愈：从后台切回前台自动恢复并补发消息"
      ],
    }, {
      ver: "v1.0.18",
      date: "2026-10-12",
      summary: [
        "完整说明数据保存与备份恢复的能力",
        "详细解释聊天记录保留上限「10 万条/会话」指什么",
        "修复荣耀、部分 OPPO 等机型页面被压缩到屏幕上方的问题"
      ],
    }, {
      ver: "v1.0.17",
      date: "2026-10-12",
      summary: [
        "聊天记录留存上限大幅提高到 10 万条 / 会话",
        "已删除的会话不再被成员消息顶回来",
        "红包金额与钱包余额实时联动",
        "支持余额透支显示负数"
      ],
    }, {
      ver: "v1.0.16",
      date: "2026-10-10",
      summary: [
        "群成员撤回概率严格按设定执行（每轮最多一条）",
        "私聊撤回同样改为每轮最多一条",
        "群聊「@你」的概率可以自由调节",
        "缺失的设置项自动补成默认值"
      ],
    }, {
      ver: "v1.0.15",
      date: "2026-10-10",
      summary: [
        "私聊字卡抽取改为跨分组轮流抽取",
        "群聊字卡抽取改为全分组均匀抽取",
        "表情包抽取改为整库洗牌后按顺序轮转",
        "私聊「梦角拍一拍」字卡改为均匀轮转"
      ],
    }, {
      ver: "v1.0.14",
      date: "2026-10-10",
      summary: [
        "朋友圈互动时间严格按你设置执行",
        "朋友圈互动概率严格按你设置执行",
        "互动时间单位新增「小时」",
        "公共评论字卡库整套对齐私聊字卡库"
      ],
    }, {
      ver: "v1.0.13",
      date: "2026-10-10",
      summary: [
        "修复主动发消息到点不发，页面在后台也会照常发",
        "修复群聊成员主动发消息不生效",
        "切换会话不再打断正在生成的回复",
        "所有概率严格按设定生效"
      ],
    }, {
      ver: "v1.0.12",
      date: "2026-10-10",
      summary: [
        "新增「夜间模式」，全站适配",
        "夜间模式下开关与文字配色自动调整",
        "字卡库「启用 / 停用分组」迁移进分组名称按钮",
        "字卡库底部更清爽，不再占一大块输入框"
      ],
    }, {
      ver: "v1.0.11",
      date: "2026-10-10",
      summary: [
        "回复时间严格按「秒 / 分 / 时」生效，切后台再回来也不漏",
        "所有概率拉条严格生效",
        "群聊不再要求先设置红包才会回复",
        "修复安卓套壳版群聊只发红包、不发字卡表情包"
      ],
    }, {
      ver: "v1.0.10",
      date: "2026-10-10",
      summary: [
        "更新后首次打开自动弹出更新日志",
        "新增「新手教程 · 使用提醒」，首次使用引导设置字卡库",
        "「我」页新增新手教程入口，可随时再次查看",
        "修复「更新日志」「字卡库设置教程」页面返回按钮无响应"
      ],
    }, {
      ver: "v1.0.9",
      date: "2026-10-09",
      summary: [
        "底部导航图标 1:1 复刻微信原版",
        "新增「强制拉取最新」防缓存刷新",
        "字卡库支持多选批量转移 / 全局搜索 / 查重去重",
        "表情包解除 100 上限并支持 GIF 原图"
      ],
    }, {
      ver: "更早版本",
      date: "持续迭代",
      sumTitle: "基础版本",
      summary: [
        "搭建聊天、字卡、表情包、朋友圈等核心能力"
      ],
    }];
    const changelogCards = changelogList.map(_c => {
      const _sum = Array.isArray(_c.summary) ? _c.summary : [];
      const _its = Array.isArray(_c.items) ? _c.items : [];
      const _n = Math.max(_sum.length, _its.length);
      const _rows = [];
      for (let _i = 0; _i < _n; _i++) {
        const _full = String(_its[_i] || "");
        let _brief = _sum[_i] !== undefined ? String(_sum[_i]) : "";
        if (!_brief) { _brief = _full.length > 34 ? _full.slice(0, 34) + "…" : _full; }
        _rows.push({ brief: _brief, detail: _full });
      }
      return { ver: _c.ver, date: _c.date, n: _sum.length || _its.length, rows: _rows };
    });
    // v1.0.113 同一天的几版收进一个日期板块：大板块点开才看到下面各版
    const changelogDays = (() => {
      const _out = [];
      const _map = new Map();
      changelogCards.forEach(_c => {
        const _k = String(_c.date || "");
        if (!_map.has(_k)) { const _d = { date: _k, items: [] }; _map.set(_k, _d); _out.push(_d); }
        _map.get(_k).items.push(_c);
      });
      return _out;
    })();
    const openLogDay = ref(changelogDays[0] ? changelogDays[0].date : "");
    const toggleLogDay = (_0x6c1d) => {
      openLogDay.value = openLogDay.value === _0x6c1d ? "" : _0x6c1d;
    };
    const openLogVer = ref(changelogList[0] ? changelogList[0].ver : "");
    /* ══════ 更新日志小红点（改成逐版记录）══════
       存一份「已经看过哪几版」的清单，凡是清单里没有的版本一律亮红点。
       所以以后再更新，新增几版就亮几版，不会再只亮最新那一版。
       第一次升级上来时用「上一次打开文件时记下的版本号」当分界：
       比它旧的算看过，比它新的（也就是这段时间新加的）全部点亮。
       点开或自动展开某一版、内容真的摊在眼前了，就把这一版收进清单并立刻落盘，
       刷新、重开、杀后台都不会再冒出来。存在本机，手机和电脑各记各的。 */
    const _LOG_READ_KEY = "an_log_read";
    const _LOG_BASE_KEY = "an_log_base_ver";
    const _LOG_UNREAD_KEY = "an_log_unread";
    const _logVersAll = changelogList.map(_x => String((_x && _x.ver) || "")).filter(Boolean);
    const _logLatestVer = _logVersAll.length ? _logVersAll[0] : "";
    const _logLoadRead = () => {
      try {
        const _r = localStorage.getItem(_LOG_READ_KEY);
        if (_r === null) { return null; }
        const _a = JSON.parse(_r);
        return Array.isArray(_a) ? _a.filter(_x => typeof _x === "string") : null;
      } catch (e) { return null; }
    };
    let _logReadInit = _logLoadRead();
    if (_logReadInit === null) {
      let _ref = "";
      try { _ref = localStorage.getItem(_LOG_BASE_KEY) || ""; } catch (e) {}
      if (!_ref) { try { _ref = localStorage.getItem("changelogSeenVersion") || ""; } catch (e) {} }
      const _ri = _ref ? _logVersAll.indexOf(_ref) : -1;
      _logReadInit = _ri >= 0 ? _logVersAll.slice(_ri) : _logVersAll.slice(1);
      try {
        localStorage.setItem(_LOG_READ_KEY, JSON.stringify(_logReadInit));
        localStorage.removeItem(_LOG_UNREAD_KEY);
      } catch (e) {}
    }
    const logRead = ref(_logReadInit);
    const logUnread = computed(() => _logVersAll.filter(_v => logRead.value.indexOf(_v) < 0));
    const hasUnreadLog = computed(() => logUnread.value.length > 0);
    const isLogUnread = _v => logUnread.value.indexOf(_v) >= 0;
    const markLogRead = _v => {
      if (!_v || logRead.value.indexOf(_v) >= 0) { return; }
      logRead.value = logRead.value.concat([_v]);
      try { localStorage.setItem(_LOG_READ_KEY, JSON.stringify(logRead.value)); } catch (e) {}
    };
    /* 一键全部已读：把所有版本收进清单并落盘，入口 / 每版标题 / 底部「我」上的红点一起消失 */
    const markAllLogRead = () => {
      if (!hasUnreadLog.value) { return; }
      logRead.value = _logVersAll.slice();
      try { localStorage.setItem(_LOG_READ_KEY, JSON.stringify(logRead.value)); } catch (e) {}
    };
    const toggleLogVer = (_0x5f6a) => {
      openLogVer.value = openLogVer.value === _0x5f6a ? "" : _0x5f6a;
      openLogItem.value = "";
      // 点开某一版时，它所在的日期板块自动展开，不会点了没反应
      if (openLogVer.value) {
        const _ld = changelogCards.find(_x => _x.ver === _0x5f6a);
        if (_ld) { openLogDay.value = _ld.date; }
        /* 展开就算看过：红点立刻消失，不用再点一次「收起」 */
        markLogRead(_0x5f6a);
      }
    };
    const openLogItem = ref("");
    /* 展开即看过：默认自动展开的最新一版、以及自己点开的任意一版，
       只要正文真的摊在眼前（它所在的日期板块也展开着），就立刻记为已读。
       不用等收起、也不用再点一次。 */
    watch(
      () => {
        const _on = _0x3d1a05.value === "changelog";
        if (!_on) { return ""; }
        return String(openLogDay.value || "") + "|" + String(openLogVer.value || "");
      },
      (_k) => {
        if (!_k) { return; }
        const _i = _k.indexOf("|");
        const _d = _k.slice(0, _i);
        const _v = _k.slice(_i + 1);
        if (!_v) { return; }
        const _c = changelogCards.find(_x => _x.ver === _v);
        if (!_c || String(_c.date) !== _d) { return; }
        markLogRead(_v);
      },
      { immediate: true }
    );
    /* 自动弹出的更新日志弹窗：不预先展开任何一版，红点会好好亮着，
       人点开哪一版才算看过哪一版；关掉弹窗后整页仍默认展开最新版。 */
    watch(changelogModal, (_on) => {
      openLogVer.value = _on ? "" : _logLatestVer;
    });
    const toggleLogItem = (_ver, _idx) => {
      const _k = _ver + "#" + _idx;
      openLogItem.value = openLogItem.value === _k ? "" : _k;
    };
    const closeChangelog = () => {
      try {
        localStorage.setItem('changelogSeenVersion', APP_VERSION);
      } catch (e) {}
      changelogModal.value = false;
      // 看完更新日志后，若从未看过新手教程且当前没有任何数据，则接着引导
      setTimeout(() => {
        try {
          const _noData = _0x490961.value.length === 0 && _0x12a8cd.value.length === 0;
          if (!localStorage.getItem('cardTutSeen') && _noData) {
            tutorialModal.value = true;
          }
        } catch (e) {}
      }, 280);
    };
    const closeTutorial = () => {
      try {
        localStorage.setItem('cardTutSeen', '1');
      } catch (e) {}
      tutorialModal.value = false;
    };
    // ══════════ 使用前确认（准入条件 + 免责声明）══════════
    //    规则：必须①勾选同意 ②手动逐字输入指定确认文字，才能进入应用；
    //    点「不同意」则停留在本页，无法使用。
    //    确认结果按「条款版本」记录，条款有更新时改 TERMS_VERSION 即可重新要求确认。
    const TERMS_KEY = 'an_terms_accepted';
    const TERMS_VERSION = 'v2';
    const TERMS_CONFIRM_TEXT = '我已阅读并同意全部条款，自愿承担使用后果';
    const _termsNorm = (_s) => String(_s || '').replace(/[\s，,。.、！!？?；;：:""''（）()【】\[\]《》<>·—\-_~]/g, '');
    const termsAccepted = ref(false);
    const termsAgreed = ref(false);
    const termsInput = ref('');
    const termsInputTouched = ref(false);
    const termsRejected = ref(false);
    // 开屏动画期间先让动画播完（避免把用户自己的开屏覆盖掉）；
    // 若动画因异常卡住，7 秒后强制显示确认页，确保不会被绕过。
    const termsSplashTimeout = ref(false);
    setTimeout(() => { termsSplashTimeout.value = true; }, 7000);
    try {
      termsAccepted.value = (localStorage.getItem(TERMS_KEY) === TERMS_VERSION);
    } catch (e) {}
    const termsInputOk = computed(() => {
      const _v = _termsNorm(termsInput.value);
      return _v.length > 0 && _v === _termsNorm(TERMS_CONFIRM_TEXT);
    });
    const termsCanSubmit = computed(() => termsAgreed.value === true && termsInputOk.value === true);
    const acceptTerms = () => {
      if (!termsCanSubmit.value) { return; }
      try { localStorage.setItem(TERMS_KEY, TERMS_VERSION); } catch (e) {}
      termsAccepted.value = true;
      termsRejected.value = false;
      // 权限不在这里请求：等真正拨打语音 / 视频通话时再按需检测
      // 通过确认后再走「首次使用」引导（更新日志 / 新手教程）
      try { _checkFirstRun(); } catch (e) {}
    };
    const rejectTerms = () => {
      termsRejected.value = true;
      try { _showToast('未通过确认，无法使用本工具'); } catch (e) {}
    };
    // ══════════ 免责声明条款内容（唯一数据源）══════════
    //    说明：首次使用前的确认页，与「我 → 免责声明 · 使用须知」查看页共用这一份数据。
    //    以后修改条款只改这里，两处会同时更新，不会再出现「弹窗一次、别处看不到」或两处不一致。
    const TERMS_SECTIONS = [
      {
        title: '特别警示（请先看这里）',
        warn: true,
        items: [
          '<span style="color:#D44040;font-weight:700;">🚫禁止二传网站，🚫禁止在抖音、快手上发布关于 AN 字卡网站的使用截图，🚫禁止在抖音、快手扩圈宣传此字卡网站。</span>',
          '<span style="color:#D44040;font-weight:700;">为了维护网站稳定和能量干净，大家自行配合，如果情况严重可能会关站❗</span>'
        ]
      },
      {
        title: '一、关于本版本（请先阅读）',
        warn: true,
        items: [
          '本公开版本的 AN 字卡网站是<b>公开免费使用</b>的，没有向任何人收费。',
          '如果是<b>花钱得到</b>的公开版本，那<b>并非本人授权</b>，请立即找人追偿。',
          '本公开版本<b>禁止二传、二改与商用</b>。'
        ]
      },
      {
        title: '二、准入条件（须全部满足）',
        warn: false,
        items: [
          '已<b>年满 18 周岁</b>，为完全民事行为能力人。',
          '心理状态健康、<b>心智成熟</b>，情绪稳定，能够理性区分虚构内容与现实，不影响正常生活与情绪。',
          '具备<b>独立承担民事责任</b>的能力，能够为自己的行为及后果负责。',
          '出于本人<b>真实、自愿</b>的意愿使用，而非受他人强迫、诱导或欺骗。'
        ]
      },
      {
        title: '三、禁止使用人群（若符合任一条，请立即退出）',
        warn: true,
        items: [
          '<b>未成年人</b>（未满 18 周岁），不论是否获得监护人同意。',
          '<b>心智尚未成熟</b>、情绪不稳定，或无法清楚分辨虚构与现实者。',
          '当前正处于<b>情绪困扰、心理危机或状态明显不稳定</b>者。<br>若你曾有过相关经历、但现阶段状态平稳，可自行判断是否使用。',
          '因年龄、智力、精神状态等原因<b>不能辨认或不能完全辨认自己行为</b>，以及不能独立承担民事责任者。',
          '非自愿使用者，以及将本工具用于任何<b>违法违规或违背公序良俗</b>用途者。'
        ]
      },
      {
        title: '四、立场与免责声明',
        warn: false,
        items: [
          '本工具的立场：<b>相信科学、理性看待、不迷信</b>。字卡与角色设定均为虚构，请勿当作真实对象。',
          '请勿将本工具用于占卜、迷信或替代现实决策。<b>若你的立场与此不符，请停止使用本工具。</b>',
          '本工具<b>仅提供「字卡抽取 / 对话框架」等基础功能</b>，不预设、不内置、不提供任何剧情、角色设定或文字内容。',
          '所有字卡内容、角色设定、回复文案与剧情走向，<b>均由使用者自行创建、导入或配置</b>，与本工具作者无关。',
          '使用者自行创建或导入的内容，<b>全部保存在使用者本人的手机 / 浏览器本地</b>，作者没有任何途径查看、读取或调取；也正因为本工具是静态代码、没有后台与运营方，作者<b>既无法干预、无法审核，也无法诱导或引导</b>使用者去使用任何特定内容 —— 这些内容都只供使用者本人自行使用。',
          '使用者因使用本工具所产生的一切<b>心理、生理、情感、经济</b>等方面的影响与损失，均由<b>使用者本人自行承担</b>。',
          '本工具作者<b>不对使用者的任何使用行为及使用后果承担任何责任</b>。'
        ]
      },
      {
        title: '五、隐私与数据说明',
        warn: false,
        items: [
          '本工具是一段<b>纯静态的单机代码</b>，<b>不联网</b>，没有服务器、没有账号系统，也不会上传任何数据。',
          '你的字卡、聊天记录、设置等全部数据，<b>只保存在你自己手机 / 浏览器的本地存储里</b>。',
          '作者<b>没有权限、也没有能力</b>去窥探任何人的聊天记录，不会保存他人的聊天记录，也无法盗取任何人的信息。',
          '数据只属于你自己：卸载应用、清除浏览器数据或更换设备后，本地数据会随之丢失且无法找回，<b>请定期备份</b>。'
        ]
      },
      {
        title: '六、合理使用提醒',
        warn: false,
        items: [
          '请把它当作休闲娱乐，合理安排使用时间，不要影响正常的学习、工作与生活。',
          '注意休息，避免长时间连续使用或熬夜；若感到疲惫、情绪不适，请立即停止使用。',
          '若你发现自己难以控制使用时长，建议给自己设一个使用上限，或暂时停用一段时间。',
          '本工具仅用于休闲娱乐，请勿沉迷，也请不要用它替代现实中正常的人际交往与生活。'
        ]
      }
    ];
    // 「我 → 免责声明 · 使用须知」查看弹窗：随时可以再看，只阅读、不拦截
    const termsModal = ref(false);
    // 特别警示弹窗（v1.0.108）：每个版本第一次打开弹一次，确认后记版本号，下次更新再弹
    const dscWarnShow = ref(false);

    // 首次打开检查：优先弹更新日志；已看过日志且无任何数据时弹新手教程（只执行一次）
    let _firstRunChecked = false;
    const _checkFirstRun = () => {
      if (_firstRunChecked) return;
      // 未通过「使用前确认」前不弹任何弹窗，避免与准入声明叠在一起
      if (!termsAccepted.value) return;
      _firstRunChecked = true;
      try {
        if (localStorage.getItem('an_dsc_warn_ver') !== APP_VERSION) {
          dscWarnShow.value = true;
          return;
        }
        if (localStorage.getItem('changelogSeenVersion') !== APP_VERSION) {
          changelogModal.value = true;
        } else {
          const _noData = _0x490961.value.length === 0 && _0x12a8cd.value.length === 0;
          if (!localStorage.getItem('cardTutSeen') && _noData) {
            tutorialModal.value = true;
          }
        }
      } catch (e) {}
    };
    const dscWarnOk = () => {
      dscWarnShow.value = false;
      try { localStorage.setItem('an_dsc_warn_ver', String(APP_VERSION)); } catch (e) {}
      try { _firstRunChecked = false; _checkFirstRun(); } catch (e) {}
    };
    const _0x57d19c = ref(false);
    // 「删除会话」功能状态
    const _sessionDelId = ref(null);
    const askDeleteSession = (id) => {
      _0x4175bb.show = false;
      _sessionDelId.value = id;
    };
    const deleteSession = (id) => {
      try {
        // 私聊联系人与群聊都要处理
        const c = [..._0x490961.value, ..._0x12a8cd.value].find(x => x.id === id);
        if (c) {
          // 只清该会话的聊天记录（含未读红点）；聊天壁纸、字卡库、表情包、拍一拍、
          // 红包祝福语、聊天设置、朋友圈设置等数据一律保留（与新手指引里的说明保持一致）
          c.messages = [];
          c.unread = 0;
          // 标记为「会话已删除」→ 从聊天列表移除，但联系人/群聊本体保留
          c.sessionDeleted = true;
          // 关键修复：删除后立刻注销「主动发消息」调度，并清掉「正在输入」状态，
          // 否则已删除的群聊还会被调度器继续点名发言（成员消息会把会话顶回聊天列表）。
          try {
            delete _proactiveReg[id];
            delete _proactiveNext[id];
            delete _proactiveSig[id];
            delete _callProReg[id];
            if (_0x1bf6ad[id]) delete _0x1bf6ad[id];
            /* 删会话后立刻把时间表落盘，避免 vivo 切后台/被杀时旧排期被写回去、重启后复活 */
            if (typeof _proactiveSchedSaveNow === 'function') { _proactiveSchedSaveNow(); }
            if (typeof _cancelScheduledNotifs === 'function') { _cancelScheduledNotifs(); }
          } catch (e) {}
          const _idx = _0x42d9dd.value.indexOf(id);
          if (_idx >= 0) _0x42d9dd.value.splice(_idx, 1);
          if (_0x30990b.value === id) _0x30990b.value = '';
          // 删除会话后立刻落盘，避免这一瞬间被系统回收重载导致记录被快照「复活」
          if (typeof _0x3104df === 'function') { _0x3104df(); }
          try { _0x4e5d68(); } catch (e) {}
          try {
            localStorage.setItem("an_pinned", JSON.stringify(_0x42d9dd.value));
            window._anDM && window._anDM.save("pinned", _0x42d9dd.value);
          } catch (e) {}
        }
      } catch (e) {}
      _sessionDelId.value = null;
    };
    // 「拍一拍」TXT 导出 / 导入
    const exportPokeTxt = () => {
      try {
        const _ac = _0x4093ab.value;
        const cards = (_ac && _ac.config && _ac.config.pokeCards) || [];
        const text = cards.join("\n");
        _saveTextFile(text, _anFn("拍一拍文案_" + (_ac ? _ac.name : "导出"), "txt"), "拍一拍文案导出");
        _showToast("已导出拍一拍文案（" + cards.length + " 条）");
      } catch (e) {}
    };
    const importPokeTxt = (e) => {
      try {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const text = (reader.result || "").toString();
          const lines = text.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 0);
          const cfg = _0x4093ab.value.config;
          if (!cfg.pokeCards) cfg.pokeCards = [];
          const set = new Set(cfg.pokeCards);
          let added = 0;
          lines.forEach(l => { if (!set.has(l)) { cfg.pokeCards.push(l); set.add(l); added++; } });
          _0x3104df();
          _showToast("已导入 " + added + " 条拍一拍文案");
        };
        reader.readAsText(file, "utf-8");
      } catch (err) {}
      e.target.value = "";
    };
    // 「强制拉取最新」功能状态
    const _forceStep = ref(0); // 0 无 / 1 请先备份 / 2 再次确认
    const _toastMsg = ref('');
    const _showToast = (m) => {
      _toastMsg.value = m;
      if (window.__flt) clearTimeout(window.__flt);
      window.__flt = setTimeout(() => { _toastMsg.value = ''; }, 2200);
    };
    // ── 应用内自绘弹窗 ──
    //    用于替代浏览器原生 alert / confirm：原生弹窗会把网页地址、来源等系统信息一起显示出来，
    //    这里只展示应用自己的提示内容与「确定 / 取消」按钮。
    const anDlg = reactive({
      show: false,
      title: '',
      body: '',
      bodyHtml: false,
      okText: '知道了',
      cancelText: '取消',
      showCancel: false,
      input: false,
      value: ''
    });
    let _anDlgOk = null;
    let _anDlgCancel = null;
    const _anDlgClear = () => {
      anDlg.show = false;
      anDlg.input = false;
      anDlg.bodyHtml = false;
      _anDlgOk = null;
      _anDlgCancel = null;
    };
    const anDlgOkClick = () => {
      const _f = _anDlgOk;
      _anDlgClear();
      if (_f) {
        try { _f(); } catch (_e) { console.error(_e); }
      }
    };
    const anDlgClose = () => {
      const _c = _anDlgCancel;
      _anDlgClear();
      if (_c) {
        try { _c(); } catch (_e) { console.error(_e); }
      }
    };
    // 仅提示（单个确定按钮），可选点击确定后的回调
    const anAlert = (title, body, okText, onOk, asHtml) => {
      // 弹窗出现就说明这一步已经结束：顺手收掉进度条，免得它盖在弹窗上面
      try { _anProgHide(); } catch (e) {}
      anDlg.title = title || '提示';
      anDlg.body = body || '';
      anDlg.bodyHtml = asHtml === true;
      anDlg.okText = okText || '知道了';
      anDlg.showCancel = false;
      _anDlgOk = typeof onOk === 'function' ? onOk : null;
      _anDlgCancel = null;
      anDlg.show = true;
    };
    // 确认（确定 / 取消），返回 Promise<boolean>，可直接 await
    const anConfirmAsync = (title, body, okText, cancelText) => new Promise(resolve => {
      try { _anProgHide(); } catch (e) {}
      anDlg.title = title || '确认';
      anDlg.body = body || '';
      anDlg.okText = okText || '确定';
      anDlg.cancelText = cancelText || '取消';
      anDlg.showCancel = true;
      _anDlgOk = () => resolve(true);
      _anDlgCancel = () => resolve(false);
      anDlg.show = true;
    });
    // 输入框（替代浏览器原生 prompt：原生弹窗标题会带出网页地址）
    const anPromptAsync = (title, body, defVal, okText, cancelText) => new Promise(resolve => {
      anDlg.title = title || '提示';
      anDlg.body = body || '';
      anDlg.okText = okText || '确定';
      anDlg.cancelText = cancelText || '取消';
      anDlg.showCancel = true;
      anDlg.input = true;
      anDlg.value = defVal == null ? '' : String(defVal);
      _anDlgOk = () => resolve(String(anDlg.value == null ? '' : anDlg.value));
      _anDlgCancel = () => resolve(null);
      anDlg.show = true;
    });
    const _doForcePull = () => {
      try { sessionStorage.clear(); } catch (e) {}
      // 留一个标记：本地文件 / 打包环境里 URL 参数不一定保得住，刷新回来后靠它提示
      try { sessionStorage.setItem('an_force_refresh', '1'); } catch (e) {}
      const _reload = () => { try { location.reload(); } catch (e) {} };
      try {
        const u = new URL(location.href);
        if (u.protocol === 'file:') {
          // 打包成 App 或直接打开本地文件时，URL 后面加参数会让部分 WebView 找不到文件，
          // 表现就是「点了确定没反应」——这里改成原地重载。
          _reload();
          return;
        }
        u.searchParams.set('_t', String(Date.now()));
        u.searchParams.set('force_refresh', '1');
        try {
          location.replace(u.toString());
        } catch (e) { _reload(); return; }
        // 有些壳会拦截页面跳转：800ms 后还停在这里，就直接重载兜底
        setTimeout(() => { try { _reload(); } catch (e) {} }, 800);
      } catch (e) {
        _reload();
      }
    };
    let _0x196aab = 0;
    let _0xc5b368 = 0;
    let _0x1080a8 = false;
    const _0x4d1b3a = _0x23952f => {
      const _0x3416c2 = window.innerHeight;
      _0x57d19c.value = true;
      if (_0x23952f > _0x3416c2 * 0.78) {
        _0x4b8388.value = _0x3416c2 + "px";
        _0x4b5a39.value = true;
      } else if (_0x23952f < _0x3416c2 * 0.45) {
        _0x4a02eb();
      } else {
        _0x4b8388.value = Math.round(_0x3416c2 * 0.62) + "px";
        _0x4b5a39.value = false;
      }
      setTimeout(() => {
        _0x57d19c.value = false;
      }, 320);
    };
    const _0x224ad2 = _0x351ac5 => {
      _0x1080a8 = true;
      _0x196aab = _0x351ac5.touches[0].clientY;
      _0xc5b368 = parseInt(_0x4b8388.value);
      _0x57d19c.value = false;
    };
    const _0x4a447d = _0x2b0c42 => {
      if (!_0x1080a8) {
        return;
      }
      const _0x8405ab = _0x196aab - _0x2b0c42.touches[0].clientY;
      const _0xf1f321 = Math.min(Math.max(_0xc5b368 + _0x8405ab, 0), window.innerHeight);
      _0x4b8388.value = _0xf1f321 + "px";
      _0x4b5a39.value = _0xf1f321 >= window.innerHeight - 2;
    };
    const _0xeeadb8 = () => {
      _0x1080a8 = false;
      _0x4d1b3a(parseInt(_0x4b8388.value));
    };
    const _0x2731c9 = _0x52793d => {
      _0x1080a8 = true;
      _0x196aab = _0x52793d.clientY;
      _0xc5b368 = parseInt(_0x4b8388.value);
      _0x57d19c.value = false;
      const _0x3c4041 = _0x462948 => {
        if (!_0x1080a8) {
          return;
        }
        const _0x31b510 = _0x196aab - _0x462948.clientY;
        const _0xa39d19 = Math.min(Math.max(_0xc5b368 + _0x31b510, 0), window.innerHeight);
        _0x4b8388.value = _0xa39d19 + "px";
        _0x4b5a39.value = _0xa39d19 >= window.innerHeight - 2;
      };
      const _0x566eb0 = () => {
        _0x1080a8 = false;
        _0x4d1b3a(parseInt(_0x4b8388.value));
        window.removeEventListener("mousemove", _0x3c4041);
        window.removeEventListener("mouseup", _0x566eb0);
      };
      window.addEventListener("mousemove", _0x3c4041);
      window.addEventListener("mouseup", _0x566eb0);
    };
    const _0x4b8a60 = ref("");
    const _0x221127 = ref("");
    const _0xa12f40 = ref("");
    const _0x452d69 = ref(null);
    const _0x5c0a1e = ref("current"); // cardSearchScope: current / all
    // ── 分组是否「停用」的集中判定 ──
    //   兼容历史数据里 false / 0 / "false" / "0" 等写法，避免「界面显示已停用、实际还在被抽」；
    //   完全没有这一项的老数据按「启用」处理。
    const _isGrpOff = _g => !!_g && (_g.enabled === false || _g.enabled === 0 || _g.enabled === "false" || _g.enabled === "0");
    // ── 查重用的「是不是同一条字卡」判定 ──
    //   先去掉肉眼看不见的字符（零宽空格 \u200B、零宽非连接符 \u200C、零宽连接符 \u200D、
    //   词连接符 \u2060、软连字符 \u00AD、字节序标记 \uFEFF），再把连续空白（含换行、制表、
    //   全角空格）压成一个普通空格并去掉首尾空白。
    //   这样「看着一模一样、其实差一个隐藏字符或几个空格」的重复字卡也能被判为同一条。
    const _dupKey = _v => String(_v == null ? "" : _v)
      .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "")
      .replace(/[\s\u3000]+/g, " ")
      .trim();
    const _0x9c2d11 = ref(false); // cardMulti 多选模式
    const _0x7b3e05 = ref([]); // cardSel 已选字卡
    const _0x8f1a44 = ref(""); // cardTarget 转移目标分组
    let _0x4d2a17 = 0; // 铅笔图标防误触节流计时
    const _0x450c3a = reactive({
      show: false,
      id: "",
      name: "",
      // 分组是否启用（关闭后仅隐藏、数据保留、不计入回复候选）
      enabled: true
    });
    const _0x549f0f = ref("");
    const _0x18ff03 = ref(false);
    const _0x39ad07 = computed(() => {
      const _0x5808b9 = _0x549f0f.value.trim().toLowerCase();
      if (!_0x5808b9) {
        return [];
      }
      return _0x490961.value.filter(_0x48c149 => _0x48c149.name.toLowerCase().includes(_0x5808b9));
    });
    const _0x4d49a5 = computed(() => {
      const _0x5706c2 = _0x549f0f.value.trim().toLowerCase();
      if (!_0x5706c2) {
        return [];
      }
      const _0x222147 = [];
      const _0x12be0c = new Set();
      const _0x2cb3a7 = (_0x559ce3, _0x31ca98, _0x2d8f98, _0x5d5195, _0x300271) => {
        const _0x442e0a = _0x31ca98 + "_" + _0x559ce3;
        if (!_0x12be0c.has(_0x442e0a)) {
          _0x12be0c.add(_0x442e0a);
          _0x222147.push({
            id: _0x559ce3,
            contactId: _0x31ca98,
            contactName: _0x2d8f98,
            body: _0x5d5195,
            senderName: _0x300271
          });
        }
      };
      _0x490961.value.forEach(_0x12972e => {
        const _0x5d8106 = _0x12972e.name.toLowerCase().includes(_0x5706c2);
        _0x12972e.messages.forEach(_0x3dd829 => {
          if (_0x3dd829.kind === "text") {
            const _0x297422 = _0x3dd829.from === "me" ? _0x2c9b17.name : _0x12972e.name;
            if (_0x3dd829.body.toLowerCase().includes(_0x5706c2)) {
              _0x2cb3a7(_0x3dd829.id, _0x12972e.id, _0x12972e.name, _0x3dd829.body, _0x297422);
            } else if (_0x5d8106) {
              _0x2cb3a7(_0x3dd829.id, _0x12972e.id, _0x12972e.name, _0x3dd829.body, _0x297422);
            }
          }
        });
      });
      _0x12a8cd.value.forEach(_0xa698e7 => {
        const _0x223b9b = _0xa698e7.name.toLowerCase().includes(_0x5706c2);
        _0xa698e7.messages.forEach(_0x349e38 => {
          if (_0x349e38.kind === "text") {
            const _0x32f004 = _0x349e38.from === "me" ? _0x2c9b17.name : _0x349e38.senderName || _0x419914(_0x349e38.senderId) || "";
            const _0x3a884c = _0x32f004.toLowerCase().includes(_0x5706c2);
            if (_0x349e38.body.toLowerCase().includes(_0x5706c2) || _0x3a884c || _0x223b9b) {
              _0x2cb3a7(_0x349e38.id, _0xa698e7.id, _0xa698e7.name, _0x349e38.body, _0x32f004 || null);
            }
          }
        });
      });
      return _0x222147.slice(0, 30);
    });
    const _0x52974e = (_0x28945e, _0x588450) => {
      if (!_0x588450) {
        return _0x28945e;
      }
      const _0x35c8fa = new RegExp("(" + _0x588450.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
      return _0x28945e.replace(_0x35c8fa, "<span class=\"search-result-highlight\">$1</span>");
    };
    const _0x12a8cd = ref([]);
    const _0x16d5df = ref(false);
    const _0x637092 = reactive({
      show: false,
      selected: []
    });
    const _0x14eab0 = () => {
      _0x637092.selected = [];
      _0x637092.show = true;
    };
    const _0x5d5972 = _0x120ba7 => {
      const _0xadfc18 = _0x637092.selected.indexOf(_0x120ba7);
      if (_0xadfc18 === -1) {
        _0x637092.selected.push(_0x120ba7);
      } else {
        _0x637092.selected.splice(_0xadfc18, 1);
      }
    };
    const _0x36b2fd = () => {
      if (!_0x637092.selected.length) {
        return;
      }
      const _0x22883f = [..._0x637092.selected];
      const _0x56c62a = _0x490961.value.filter(_0x34374d => _0x22883f.includes(_0x34374d.id));
      const _0x485dd0 = _0x56c62a.map(_0x44a2a8 => _0x44a2a8.name).join("、").substring(0, 20) + " 的群聊";
      const _0x5320ac = "g_" + Date.now();
      _0x12a8cd.value.push({
        id: _0x5320ac,
        name: _0x485dd0,
        face: "",
        isGroup: true,
        memberIds: _0x22883f,
        unread: 0,
        messages: [],
        config: DEFAULT_CFG(),
        groups: DEFAULT_GROUPS(),
        wallpaper: ""
      });
      _0x637092.show = false;
      _0x30990b.value = _0x5320ac;
      _0x4b8a60.value = "";
      _0x3d1a05.value = "chat";
      nextTick(_0x2a7cbe);
    };
    const _0x668074 = computed(() => {
      const _0x5b14a9 = [..._0x490961.value, ..._0x12a8cd.value]
        // 「删除会话」只把会话移出聊天列表：联系人/群聊本体及其字卡库、表情包、拍一拍、
        // 红包祝福语、聊天设置等数据全部保留；一旦有了新的聊天记录（对方来消息或自己再发）
        // 该会话会自动重新回到列表。
        .filter(_0x2b6aec => !(_0x2b6aec.sessionDeleted === true && (!_0x2b6aec.messages || _0x2b6aec.messages.length === 0)));
      return _0x5b14a9.sort((_0x2b6aec, _0x221835) => {
        const _0x331caa = _0x42d9dd.value.includes(_0x2b6aec.id) ? 1 : 0;
        const _0x660121 = _0x42d9dd.value.includes(_0x221835.id) ? 1 : 0;
        if (_0x660121 !== _0x331caa) {
          return _0x660121 - _0x331caa;
        }
        const _0x63d9b4 = _0x2b6aec.messages.length ? _0x2b6aec.messages[_0x2b6aec.messages.length - 1].ts : 0;
        const _0x3b58f7 = _0x221835.messages.length ? _0x221835.messages[_0x221835.messages.length - 1].ts : 0;
        return _0x3b58f7 - _0x63d9b4;
      });
    });
    const _0x42d9dd = ref(JSON.parse(localStorage.getItem("an_pinned") || "[]"));
    const _0x1f1650 = _0x471c89 => _0x42d9dd.value.includes(_0x471c89);
    const _0x368ae3 = _0x42f83e => {
      const _0x2de4d4 = _0x42d9dd.value.indexOf(_0x42f83e);
      if (_0x2de4d4 >= 0) {
        _0x42d9dd.value.splice(_0x2de4d4, 1);
      } else {
        _0x42d9dd.value.push(_0x42f83e);
      }
      localStorage.setItem("an_pinned", JSON.stringify(_0x42d9dd.value));
      window._anDM.save("pinned", _0x42d9dd.value);
      _0x4175bb.show = false;
    };
    const _0x4175bb = reactive({
      show: false,
      id: null,
      x: 0,
      y: 0
    });
    let _0x1619b0 = null;
    const _0x1fb12c = (_0x586923, _0x497fc3) => {
      _0x4175bb.x = Math.min(_0x586923.clientX, window.innerWidth - 140);
      _0x4175bb.y = Math.min(_0x586923.clientY, window.innerHeight - 80);
      _0x4175bb.id = _0x497fc3;
      _0x4175bb.show = true;
    };
    const _0x32cf7a = (_0x5ee855, _0x213054) => {
      _0x1619b0 = setTimeout(() => {
        const _0x22d075 = _0x5ee855.touches[0];
        _0x1fb12c({
          clientX: _0x22d075.clientX,
          clientY: _0x22d075.clientY
        }, _0x213054);
      }, 500);
    };
    const _0x41ea17 = () => {
      clearTimeout(_0x1619b0);
    };
    let _0x2f5b5e = null;
    let _0x4d7e2b = { id: "", ts: 0 };
    const _0x577f1d = (_0x3a80eb, _0x558d25) => {
      const _0x417ea0 = _0x419914(_0x3a80eb) || _0x558d25 || "";
      if (!_0x417ea0 || !_0x4093ab.value || !_0x4093ab.value.isGroup) {
        return;
      }
      const _0x1a2f3c = Date.now();
      if (_0x4d7e2b.id === _0x3a80eb && _0x1a2f3c - _0x4d7e2b.ts < 900) {
        return;
      }
      _0x4d7e2b = { id: _0x3a80eb, ts: _0x1a2f3c };
      const _0x2f9ff1 = "@" + _0x417ea0 + "，";
      _setDraftText(_0x2bcd8d.value + _0x2f9ff1);
      nextTick(() => {
        if (_0x586cd2.value) {
          _0x586cd2.value.focus();
          const _0x21401a = _0x2bcd8d.value.length;
          _0x586cd2.value.setSelectionRange(_0x21401a, _0x21401a);
        }
      });
    };
    let _avLongFired = false;
    let _avStart = { x: 0, y: 0 };
    const _0x591b4c = (_0x4e8373, _0x13e038, _0x3cc14b) => {
      _avLongFired = false;
      const _t = (_0x4e8373 && _0x4e8373.touches && _0x4e8373.touches[0]) || {};
      _avStart = { x: _t.clientX || 0, y: _t.clientY || 0 };
      _0x2f5b5e = setTimeout(() => {
        _avLongFired = true;
        _0x577f1d(_0x13e038, _0x3cc14b);
      }, 500);
    };
    const _0xa4eea6 = () => {
      clearTimeout(_0x2f5b5e);
    };
    // ── v1.0.108 聊天里点对方头像 → 打开 TA 的联系人详情页 ──
    //    群聊里 touchstart 被 preventDefault，手机上点按不会再触发 click，
    //    所以短按统一在 touchend 里判定：没长按出 @、也没怎么滑动，才算一次点按
    const avatarTouchStart = _e => {
      _avLongFired = false;
      const _t = (_e && _e.touches && _e.touches[0]) || {};
      _avStart = { x: _t.clientX || 0, y: _t.clientY || 0 };
    };
    const _avTapEnd = (_id, _e) => {
      clearTimeout(_0x2f5b5e);
      if (_avLongFired) { _avLongFired = false; return; }
      const _t = (_e && _e.changedTouches && _e.changedTouches[0]) || {};
      const _dx = (_t.clientX || 0) - _avStart.x;
      const _dy = (_t.clientY || 0) - _avStart.y;
      if (_dx * _dx + _dy * _dy > 144) { return; }
      if (_id) { openAvatarDetail(_id); }
    };
    const _avDetailFrom = ref(null);
    // v1.0.147 联系人详情页：左右边缘向内滑，返回上一层的私聊 / 群聊
    let _cdEdge = null;
    const cdEdgeStart = _e => {
      if (!_e.touches || _e.touches.length !== 1) { _cdEdge = null; return; }
      const _t = _e.touches[0];
      const _w = window.innerWidth || document.documentElement.clientWidth || 0;
      const _left = _t.clientX <= 26;
      const _right = _w > 0 && _t.clientX >= _w - 26;
      if (!_left && !_right) { _cdEdge = null; return; }
      _cdEdge = { x: _t.clientX, y: _t.clientY, dir: _left ? 1 : -1, done: false };
    };
    const cdEdgeMove = _e => {
      if (!_cdEdge || _cdEdge.done || !_e.touches || _e.touches.length !== 1) { return; }
      const _t = _e.touches[0];
      const _dx = _t.clientX - _cdEdge.x;
      const _dy = _t.clientY - _cdEdge.y;
      if (Math.abs(_dy) > Math.abs(_dx) * 1.2) { return; }
      if (_dx * _cdEdge.dir < 64) { return; }
      _cdEdge.done = true;
      _cdEdge = null;
      if (_0x3d1a05.value !== "contact-detail") { return; }
      _anBackRunAt = Date.now();
      _anLastNavAt = Date.now();
      _anSkipPopAt = Date.now();
      try { _0x3de341(); } catch (e) {}
    };
    const cdEdgeEnd = () => { _cdEdge = null; };
    // v1.0.146 防误触：刚打开联系人详情页的 600ms 内，忽略幽灵点击落在快捷入口上
    let _avOpenAt = 0;
    const openAvatarDetail = _id => {
      const _m = (_0x490961.value || []).find(_x => _x && _x.id === _id);
      if (!_m) { return; }
      _avDetailFrom.value = { chatId: _0x30990b.value };
      _0xb048ea(_id);
    };
    const _0x174cbf = ref(false);
    const _0x1ce910 = ref("");
    const _0x22bc2e = ref("");
    const _0x57a26a = ref(null);
    const _0x586cd2 = ref(null);
    const _0x2bcd8d = ref("");
    // 输入框改成非受控：输入时只更新这个轻量标记（仅在「有字/无字」切换时才变），
    // 不再让每次按键都触发整个聊天页面重新渲染，解决打字、删除时的卡顿。
    const _0x_draftHas = ref(false);
    const _setDraftText = _v => {
      const _s = _v == null ? "" : String(_v);
      _0x2bcd8d.value = _s;
      const _el = _0x586cd2.value;
      if (_el && _el.value !== _s) { try { _el.value = _s; } catch (e) {} }
      const _has = !!_s.trim();
      if (_0x_draftHas.value !== _has) { _0x_draftHas.value = _has; }
    };
    const _0x17a1f4 = ref(false);
    // ── 每个会话独立的「正在输入/正在生成」标记 ──
    //    以前用全局单一标记，导致：正在生成的会话切走后，其它会话的回复会被这个标记卡住不回复。
    //    改成按会话 id 记录，`_0x17a1f4` 只作为「当前打开会话是否在输入」的 UI 镜像。
    const _0x1bf6ad = {};
    const _isComposing = _cid => !!_0x1bf6ad[_cid];
    const _setComposing = (_cid, _on) => {
      _0x1bf6ad[_cid] = !!_on;
      if (_0x30990b.value === _cid) {
        _0x17a1f4.value = !!_on;
      }
    };
    // ── 严格比例（累计债务法）──
    //    按设定百分比逐次累加，累满 1 才真实触发一次，保证长期触发比例严格等于设定值；
    //    0% 永远不触发，100% 每次都触发。用于字卡:表情包发送比例、红包概率等。
    const _ratioDebt = new WeakMap();
    const _ratioHit = (_owner, _key, _pctRaw, _fallback) => {
      const _p = _pct(_pctRaw, _fallback);
      if (_p <= 0) {
        return false;
      }
      if (_p >= 100) {
        return true;
      }
      let _m = _ratioDebt.get(_owner);
      if (!_m) {
        _m = {};
        _ratioDebt.set(_owner, _m);
      }
      _m[_key] = (_m[_key] || 0) + _p / 100;
      if (_m[_key] >= 1) {
        _m[_key] -= 1;
        return true;
      }
      return false;
    };
    // ── 严格比例选择器（多元 / 加权轮转）──
    //    用于需要在「多个来源」之间按比例抽取的场景（如红包备注：字卡库 / 红包备注库 等）。
    //    做法：给每个选项各自累加自己的权重，取累计值最大的那个，并给它扣掉「总权重」。
    //    效果：长期结果严格等于设定比例 —— 例如 50/30/20，每 10 次正好 5/3/2 次，
    //    不会出现随机掷骰子那种「设了 50% 实际只有 30%」的漂移。
    //    0% 的选项永不选中；只有一个选项时直接返回该选项。
    const _ratioPick = (_owner, _key, _weights) => {
      const _ws = (_weights || [])
        .map(_w => ({ k: _w && _w.k, p: _pct(_w && _w.p, 0) }))
        .filter(_w => _w.k && _w.p > 0);
      if (!_ws.length) return null;
      if (_ws.length === 1) return _ws[0].k;
      let _m = _ratioDebt.get(_owner);
      if (!_m) { _m = {}; _ratioDebt.set(_owner, _m); }
      let _st = _m[_key];
      if (!_st || typeof _st !== "object") { _st = {}; _m[_key] = _st; }
      const _total = _ws.reduce((_s, _w) => _s + _w.p, 0);
      let _bestK = _ws[0].k;
      let _bestV = -Infinity;
      _ws.forEach(_w => {
        const _v = (_st[_w.k] || 0) + _w.p;
        _st[_w.k] = _v;
        if (_v > _bestV) { _bestV = _v; _bestK = _w.k; }
      });
      _st[_bestK] -= _total;
      return _bestK;
    };
    const _0x5d6ebf = ref("");
    // 切换会话时，把「正在输入 / 正在生成」的 UI 状态切回该会话自己的状态，
    // 避免在 A 会话生成的回复把 B 会话的标题也显示成「正在输入...」。
    watch(_0x30990b, () => {
      _0x17a1f4.value = !!_0x1bf6ad[_0x30990b.value];
    });
    let _0x1dbf5f = {};
    const _0x171f15 = [{
      id: "chats",
      label: "微信"
    }, {
      id: "contacts",
      label: "通讯录"
    }, {
      id: "discover",
      label: "发现"
    }, {
      id: "me",
      label: "我"
    }];
    const _0xf45fca = {
      chats: "微信",
      contacts: "通讯录",
      discover: "发现",
      me: "我"
    };
    const _0x101cc2 = {
      "chat-stats": "聊天统计",
      "keepalive": "后台保活",
      "notifications": "消息后台推送",
      "font-settings": "字体样式",
      "edit-profile": "个人资料",
      wallet: "钱包",
      "splash-setting": "开屏动画",
      "data-manage": "数据管理",
      "gallery": "图库",
      about: "作者的话",
      "hidden-features": "隐藏功能",
      moments: "朋友圈",
      "moments-publish": "发朋友圈",
      "moments-settings": "朋友圈设置",
      "moments-favs": "我的收藏",
      "card-tutorial": "字卡库设置教程 · 使用提醒",
      "changelog": "更新日志",
      "poll-history": "问卷记录",
      "letter-box": "信箱",
      "letter-read": "读信",
      "couple": "情侣空间",
      "letter": "写信回信",
      "music": "一起听歌"
    };
    const _0x4093ab = computed(() => [..._0x490961.value, ..._0x12a8cd.value].find(_0x3a0bff => _0x3a0bff.id === _0x30990b.value) || null);
    const _0x14ced7 = _0x1cd8a3 => ({
      background: AVATAR_COLORS[(_0x1cd8a3.charCodeAt(0) || 0) % AVATAR_COLORS.length]
    });
    const _0xc4029e = computed(() => [..._0x490961.value].sort((_0x431a03, _0xcf532d) => {
      const _0x2fd7bd = _0x431a03.messages.length ? _0x431a03.messages[_0x431a03.messages.length - 1].ts : 0;
      const _0x48493b = _0xcf532d.messages.length ? _0xcf532d.messages[_0xcf532d.messages.length - 1].ts : 0;
      return _0x48493b - _0x2fd7bd;
    }));
    const _0x4a3b05 = _0x2eed99 => {
      if (!_0x2eed99.messages.length) {
        return "";
      }
      const _0x2bdba4 = _0x2eed99.messages[_0x2eed99.messages.length - 1];
      if (_0x2bdba4.kind === "image") {
        return "[图片]";
      } else {
        return _0x2bdba4.body;
      }
    };
    const _0x11c3b5 = _0x404108 => {
      if (!_0x404108.messages.length) {
        return "";
      }
      return _0x149438(_0x404108.messages[_0x404108.messages.length - 1].ts);
    };
    const _0x5ebd50 = _0xd5d8f3 => _0xd5d8f3.unread || 0;
    const _0x149438 = _0x3aa0f0 => {
      const _0x2700d3 = new Date(_0x3aa0f0);
      const _0x2457a9 = new Date();
      if (_0x2700d3.toDateString() === _0x2457a9.toDateString()) {
        return _0x2700d3.getHours().toString().padStart(2, "0") + ":" + _0x2700d3.getMinutes().toString().padStart(2, "0");
      }
      const _0xe089e8 = new Date(_0x2457a9);
      _0xe089e8.setDate(_0xe089e8.getDate() - 1);
      if (_0x2700d3.toDateString() === _0xe089e8.toDateString()) {
        return "昨天";
      }
      return _0x2700d3.getMonth() + 1 + "/" + _0x2700d3.getDate();
    };
    const _0x4795e7 = computed(() => !_0x22bc2e.value ? _0x490961.value : _0x490961.value.filter(_0x86e6b8 => _0x86e6b8.name.includes(_0x22bc2e.value)));
    const _0x15b9ee = _0x46e605 => {
      _0x30990b.value = _0x46e605;
      const _0x54175a = [..._0x490961.value, ..._0x12a8cd.value].find(_0x5e88ae => _0x5e88ae.id === _0x46e605);
      if (_0x54175a) {
        _0x54175a.unread = 0;
        if (!_0x54175a.isGroup) {
          _0x4b8a60.value = _0x54175a.groups && _0x54175a.groups[0] && _0x54175a.groups[0].id || "";
          // v1.0.141 系统昵称提醒：开启系统账号后第一次进聊天，提示昵称可点击修改
          try {
            if (_0x54175a.config && _0x54175a.config.sysAccOn && !localStorage.getItem("sysAccNameTipSeen")) {
              localStorage.setItem("sysAccNameTipSeen", "1");
              setTimeout(() => { try { _showToast("点消息头像下方的系统昵称，可随时修改"); } catch (e) {} }, 600);
            }
          } catch (e) {}
        }
      }
      _0x3d1a05.value = "chat";
      nextTick(_0x2a7cbe);
    };
    const _0x1e3b00 = ref(null);
    const _0x140896 = (_0x33c381, _0x3f1833) => {
      _0x1e3b00.value = _0x3f1833;
      _0x30990b.value = _0x33c381;
      const _0x24b00b = [..._0x490961.value, ..._0x12a8cd.value].find(_0x46c81e => _0x46c81e.id === _0x33c381);
      if (_0x24b00b) {
        _0x24b00b.unread = 0;
        if (!_0x24b00b.isGroup) {
          _0x4b8a60.value = _0x24b00b.groups && _0x24b00b.groups[0] && _0x24b00b.groups[0].id || "";
        }
      }
      _0x3d1a05.value = "chat";
      _winJump = _0x3f1833 || "";
      _winEnsure(_0x3f1833);
      if (!_0x3f1833) { _0x2a7cbe(); }
      nextTick(() => {
        const _0x547cc8 = document.getElementById("wx-scroll");
        if (_0x547cc8) {
          _0x547cc8.scrollTop = _0x547cc8.scrollHeight;
        }
        let _0x3979d1 = 0;
        const _0x915a62 = () => {
          const _0x15d615 = document.querySelector("[data-mid=\"" + _0x3f1833 + "\"]");
          if (_0x15d615) {
            _0x15d615.scrollIntoView({
              behavior: "smooth",
              block: "center"
            });
            _0x15d615.style.transition = "background .15s";
            _0x15d615.style.background = "rgba(0,180,0,.15)";
            setTimeout(() => {
              _0x15d615.style.background = "";
            }, 1800);
            _0x1e3b00.value = null;
          } else if (_0x3979d1 < 8) {
            _0x3979d1++;
            setTimeout(_0x915a62, 60);
          } else {
            _0x1e3b00.value = null;
          }
        };
        setTimeout(_0x915a62, 60);
      });
    };
    const _0xb048ea = _0x1cdd52 => {
      // v1.0.146 安全兜底：id 找不到对应联系人/群时不再切到详情页，避免出现白屏
      const _valid = [..._0x490961.value, ..._0x12a8cd.value].some(_x => _x && _x.id === _0x1cdd52);
      if (!_valid) { return; }
      _avOpenAt = Date.now();
      _0x30990b.value = _0x1cdd52;
      _0x3d1a05.value = "contact-detail";
    };
    // ── 聊天统计：全部 / 私聊 / 群聊 / 单个会话，各自算条数 + 字卡 Top10 + 词云 ──
    const chatStats = reactive({
      tab: "all", targetId: "", targetName: "",
      total: 0, mine: 0, theirs: 0, sysN: 0, sessionN: 0,
      sessions: [], topCards: [], cloud: "",
      pokeTotal: 0, pokeMe: 0, pokeThem: 0, pokeTop: [], pokeCloud: ""
    });
    const _CS_PLACEHOLDER = /^\[(表情包|语音|红包|转账)\]/;
    const _csCardPool = () => {
      const set = new Set();
      const eat = _c => {
        ((_c && _c.groups) || []).forEach(_g => {
          if (!_g || _g.enabled === false) { return; }
          ((_g.items) || []).forEach(_it => {
            const _t = String((_it && _it.text) || "").trim();
            if (_t) { set.add(_t); }
          });
        });
      };
      ((_0x490961.value) || []).forEach(eat);
      ((_0x12a8cd.value) || []).forEach(eat);
      return set;
    };
    const _csSplit = (_txt, _pool) => {
      const _t = String(_txt || "").trim();
      if (!_t) { return []; }
      if (_pool.has(_t)) { return [_t]; }
      if (_t.indexOf("，") >= 0) {
        const _ps = _t.split("，").map(_x => _x.trim()).filter(Boolean);
        if (_ps.length >= 2 && _ps.every(_p => _pool.has(_p))) { return _ps; }
      }
      return [_t];
    };
    const _csRows = () => {
      const _pool = _csCardPool();
      const _map = new Map();
      const _put = _c => {
        if (!_c || !_c.id) { return; }
        if (_map.has(_c.id)) { return; }
        const _msgs = Array.isArray(_c.messages) ? _c.messages : [];
        let _me = 0, _them = 0, _sys = 0;
        let _pMeN = 0, _pThemN = 0;
        const _cards = new Map();
        const _pokes = new Map();
        _msgs.forEach(_m => {
          if (!_m) { return; }
          if (_m.kind === "call") { _sys++; return; }
          if (_m.kind === "poke") {
            _sys++;
            // v1.0.112 拍一拍：谁拍的、用的哪句（旧消息没有标记就按正文猜）
            const _pc = _m.card ? String(_m.card) : String(_m.body || "");
            const _pMe = _m.byMe !== undefined ? !!_m.byMe : String(_m.body || "").indexOf(_0x2c9b17.name) === 0;
            if (_pMe) { _pMeN++; } else { _pThemN++; }
            if (_pc) { _pokes.set(_pc, (_pokes.get(_pc) || 0) + 1); }
            return;
          }
          if (_m.from !== "me" && _m.from !== "them") { _sys++; return; }
          if (_m.missed) { _sys++; return; }
          if ((_m.kind === "hongbao" || _m.kind === "transfer") && _m.returned) { _sys++; return; }
          let _b = String(_m.body || "").trim();
          if (_b.charAt(0) === "@") {
            const _at = _b.match(/^@[^，,\s]+[，,]?\s*/);
            if (_at) { _b = _b.slice(_at[0].length).trim(); }
            if (!_b) { _sys++; return; }
          }
          if (_m.from === "me") { _me++; } else { _them++; }
          if (!_m.kind || _m.kind === "text") {
            if (!_b || _CS_PLACEHOLDER.test(_b)) { return; }
            _csSplit(_b, _pool).forEach(_one => { _cards.set(_one, (_cards.get(_one) || 0) + 1); });
          }
        });
        _map.set(_c.id, {
          id: _c.id, name: _c.name || "未命名", face: _c.face || "", isGroup: !!_c.isGroup,
          total: _me + _them, mine: _me, theirs: _them, sysN: _sys, cards: _cards,
          pMe: _pMeN, pThem: _pThemN, pokes: _pokes
        });
      };
      ((_0x490961.value) || []).forEach(_put);
      ((_0x12a8cd.value) || []).forEach(_put);
      return [..._map.values()];
    };
    const _csTopCards = _rows => {
      const _m = new Map();
      _rows.forEach(_r => _r.cards.forEach((_v, _k) => { _m.set(_k, (_m.get(_k) || 0) + _v); }));
      return [..._m.entries()]
        .sort((_a, _b) => (_b[1] - _a[1]) || (_a[0] < _b[0] ? -1 : 1))
        .slice(0, 10)
        .map((_e, _i) => ({ rank: _i + 1, text: _e[0], n: _e[1] }));
    };
    const _csWords = _cards => _cards
      .map(_c => [String(_c.text || "").replace(/\s+/g, ""), Math.max(1, Number(_c.n) || 1)])
      .filter(_e => _e[0])
      .slice(0, 10);
    const _csCloudImg = _cards => {
      const _words = _csWords(_cards);
      if (!_words.length) { return ""; }
      const _dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const _W = 320, _H = 188, _S = 2;
      const _cv = document.createElement("canvas");
      _cv.width = Math.round(_W * _dpr * _S);
      _cv.height = Math.round(_H * _dpr * _S);
      const _ctx = _cv.getContext("2d");
      if (!_ctx) { return ""; }
      _ctx.scale(_dpr * _S, _dpr * _S);
      _ctx.fillStyle = "#FFFFFF";
      _ctx.fillRect(0, 0, _W, _H);
      _ctx.textAlign = "center";
      _ctx.textBaseline = "middle";
      const _maxN = _words[0][1] || 1;
      const _minN = _words[_words.length - 1][1] || 1;
      const _boxes = [];
      const _cx = _W / 2, _cy = _H / 2;
      _words.forEach((_w, _idx) => {
        const _t = _maxN === _minN ? 0.62 : Math.sqrt((_w[1] - _minN) / (_maxN - _minN));
        const _fs = Math.min(12 + _t * 16, 296 / Math.max(2, _w[0].length));
        _ctx.font = (_t > 0.55 ? "700 " : "500 ") + _fs.toFixed(1) + 'px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
        const _tw = _ctx.measureText(_w[0]).width;
        const _th = _fs * 1.15;
        let _hit = null;
        for (let _k = 0; _k < 4200; _k++) {
          const _rad = 3.1 * Math.sqrt(_k);
          const _ang = _k * 0.55;
          const _x = _cx + Math.cos(_ang) * _rad;
          const _y = _cy + Math.sin(_ang) * _rad * 0.74;
          const _bx = _x - _tw / 2 - 2, _by = _y - _th / 2 - 2;
          if (_bx < 3 || _by < 3 || _bx + _tw + 4 > _W - 3 || _by + _th + 4 > _H - 3) { continue; }
          const _clash = _boxes.some(_b => !(_bx + _tw + 4 < _b.x || _b.x + _b.w < _bx || _by + _th + 4 < _b.y || _b.y + _b.h < _by));
          if (!_clash) { _hit = { x: _x, y: _y, box: { x: _bx, y: _by, w: _tw + 4, h: _th + 4 } }; break; }
        }
        if (!_hit) { return; }
        _boxes.push(_hit.box);
        const _g = Math.round(38 + (1 - _t) * 118);
        _ctx.fillStyle = (_idx % 4 === 3)
          ? "rgba(152,152,152,1)"
          : "rgba(" + _g + "," + _g + "," + _g + ",1)";
        _ctx.fillText(_w[0], _hit.x, _hit.y);
      });
      if (!_boxes.length) { return ""; }
      let _x0 = _W, _y0 = _H, _x1 = 0, _y1 = 0;
      _boxes.forEach(_b => {
        _x0 = Math.min(_x0, _b.x);
        _y0 = Math.min(_y0, _b.y);
        _x1 = Math.max(_x1, _b.x + _b.w);
        _y1 = Math.max(_y1, _b.y + _b.h);
      });
      const _pad = 8;
      _x0 = Math.max(0, _x0 - _pad);
      _y0 = Math.max(0, _y0 - _pad);
      _x1 = Math.min(_W, _x1 + _pad);
      _y1 = Math.min(_H, _y1 + _pad);
      try {
        const _cw = Math.max(120, Math.round((_x1 - _x0) * _dpr * _S));
        const _ch = Math.max(80, Math.round((_y1 - _y0) * _dpr * _S));
        const _cv2 = document.createElement("canvas");
        _cv2.width = _cw;
        _cv2.height = _ch;
        const _ctx2 = _cv2.getContext("2d");
        if (!_ctx2) { return _cv.toDataURL("image/png"); }
        _ctx2.fillStyle = "#FFFFFF";
        _ctx2.fillRect(0, 0, _cw, _ch);
        _ctx2.drawImage(_cv, Math.round(_x0 * _dpr * _S), Math.round(_y0 * _dpr * _S), _cw, _ch, 0, 0, _cw, _ch);
        return _cv2.toDataURL("image/png");
      } catch (e) { return ""; }
    };
    const _csBuild = () => {
      const _all = _csRows();
      let _use = _all;
      if (chatStats.tab === "private") { _use = _all.filter(_r => !_r.isGroup); }
      else if (chatStats.tab === "group") { _use = _all.filter(_r => _r.isGroup); }
      if (chatStats.targetId) {
        const _one = _all.find(_r => _r.id === chatStats.targetId);
        if (_one) { _use = [_one]; chatStats.targetName = _one.name; }
        else { chatStats.targetId = ""; }
      }
      chatStats.total = _use.reduce((_a, _r) => _a + _r.total, 0);
      chatStats.mine = _use.reduce((_a, _r) => _a + _r.mine, 0);
      chatStats.theirs = _use.reduce((_a, _r) => _a + _r.theirs, 0);
      chatStats.sysN = _use.reduce((_a, _r) => _a + _r.sysN, 0);
      chatStats.sessionN = _use.filter(_r => _r.total > 0).length;
      chatStats.sessions = _use.slice().sort((_a, _b) => _b.total - _a.total);
      chatStats.topCards = _csTopCards(_use);
      chatStats.cloud = _csCloudImg(chatStats.topCards);
      // v1.0.112 拍一拍：总次数 / 对方拍我 / 我拍对方 + Top10 + 词云
      const _pk = new Map();
      let _pkMe = 0, _pkThem = 0;
      _use.forEach(_r => {
        _pkMe += _r.pMe; _pkThem += _r.pThem;
        _r.pokes.forEach((_v, _k) => { _pk.set(_k, (_pk.get(_k) || 0) + _v); });
      });
      chatStats.pokeMe = _pkMe;
      chatStats.pokeThem = _pkThem;
      chatStats.pokeTotal = _pkMe + _pkThem;
      chatStats.pokeTop = [..._pk.entries()]
        .sort((_a, _b) => (_b[1] - _a[1]) || (_a[0] < _b[0] ? -1 : 1))
        .slice(0, 10)
        .map((_e, _i) => ({ rank: _i + 1, text: _e[0], n: _e[1] }));
      chatStats.pokeCloud = _csCloudImg(chatStats.pokeTop);
    };
    const openChatStats = () => {
      chatStats.tab = "all";
      chatStats.targetId = "";
      chatStats.targetName = "";
      _0x3d1a05.value = "chat-stats";
      _csBuild();
    };
    const chatStatsTab = _t => {
      chatStats.tab = _t;
      chatStats.targetId = "";
      _csBuild();
    };
    const chatStatsPick = _id => {
      chatStats.targetId = _id;
      _csBuild();
    };
    const chatStatsReset = () => {
      chatStats.targetId = "";
      _csBuild();
    };
    const _0x3de341 = () => {
      if (dscWarnShow.value) { try { dscWarnOk(); } catch (e) {} return; }
      // v1.0.109 设置面板也算一层：先退子页、再关面板，别让底下页面先退
      if (_0x19a604.value) {
        if (_0x51f52e.value) { _0x51f52e.value = null; }
        else { try { _0x4a02eb(); } catch (e) {} }
        return;
      }
      if (_0x3d1a05.value === "chat") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "chats";
      } else if (_0x3d1a05.value === "contact-detail") {
        if (_avDetailFrom.value && _avDetailFrom.value.chatId) {
          const _backChat = _avDetailFrom.value.chatId;
          _avDetailFrom.value = null;
          _0x15b9ee(_backChat);
        } else {
          _0x3d1a05.value = "tabs";
          _0x57b939.value = "contacts";
        }
      } else if (_0x3d1a05.value === "wallet") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
      } else if (_0x3d1a05.value === "splash-setting") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
      } else if (_0x3d1a05.value === "gallery") {
        _0x3d1a05.value = "data-manage";
      } else if (_0x3d1a05.value === "data-manage") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
        _0x3f7976.value = false;
      } else if (_0x3d1a05.value === "about") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
      } else if (_0x3d1a05.value === "hidden-features") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
      } else if (_0x3d1a05.value === "chat-stats") {
        if (chatStats.targetId) {
          chatStatsReset();
        } else {
          _0x3d1a05.value = "tabs";
          _0x57b939.value = "discover";
        }
      } else if (_0x3d1a05.value === "keepalive" || _0x3d1a05.value === "notifications" || _0x3d1a05.value === "font-settings") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "discover";
      } else if (_0x3d1a05.value === "letter-read") {
        letterReadClose();
      } else if (_0x3d1a05.value === "letter" || _0x3d1a05.value === "music" || _0x3d1a05.value === "poll-history" || _0x3d1a05.value === "letter-box") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "discover";
      } else if (_0x3d1a05.value === "edit-profile") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
      } else if (_0x3d1a05.value === "moments") {
        _0x502407();
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "discover";
      } else if (_0x3d1a05.value === "moments-publish") {
        _0x3d1a05.value = "moments";
      } else if (_0x3d1a05.value === "moments-settings") {
        _0x502407();
        _0x3d1a05.value = "moments";
      } else if (_0x3d1a05.value === "moments-favs") {
        _0x3d1a05.value = "moments-settings";
      } else if (_0x3d1a05.value === "couple") {
        if (cplDlg.show) { cplDlg.show = false; return; }
        if (cplPhotoMenu.show) { cplPhotoMenu.show = false; return; }
        if (cplPanel.value) { cplPanel.value = false; return; }
        _0x3d1a05.value = "chat";
        // 回到这段私聊直接贴到最新消息，不用自己往上翻找刚才那段
        try { nextTick(_0x2a7cbe); } catch (e) {}
      } else if (_0x3d1a05.value === "card-tutorial" || _0x3d1a05.value === "changelog") {
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "me";
      }
    };
    const _0x4b43db = () => {
      _0x19a604.value = true;
      _0x51f52e.value = null;
      _0x4b8388.value = _0x32a1c5();
      _0x4b5a39.value = false;
    };
    const _0x4a02eb = () => {
      _0x19a604.value = false;
      _0x51f52e.value = null;
    };
    // 联系人详情页快捷入口：不跳转聊天页，直接把对应设置页以大屏（拉条拉满）方式打开，
    // 所有改动走各设置项原本的 persist()，随时编辑、即时保存，不会丢数据。
    const openContactSetting = _0x5c9f21 => {
      // v1.0.146 刚打开详情页时忽略幽灵点击，避免误开红包 / 字卡库等设置页
      if (Date.now() - _avOpenAt < 600) { return; }
      const _0x5d9a3c = _0x4093ab.value;
      if (!_0x5d9a3c) {
        return;
      }
      if (_0x5c9f21 === "memes") {
        // 表情包：打开管理浮层，并默认进入管理模式，避免误触把表情包发出去
        _0x4e52a3.value = "contact";
        _0x1cd61f.value = false;
        _0x235699.value = [];
        _0xd27f0.value = true;
        _0x13e24c.value = [];
        _0x5c9621.value = true;
        return;
      }
      try { _anFixCardGroups(_0x5d9a3c); } catch (e) {}
      _0x51f52e.value = _0x5c9f21;
      _0x4b8388.value = _anSafeH() + "px";
      _0x4b5a39.value = true;
      _0x19a604.value = true;
      _anSheetGuard();
    };
    /* v1.0.194 设置面板里点「字卡库」走这里：数据和自检都过一遍再切页面 */
    const openCardsLib = () => {
      try { if (_0x4093ab.value) { _anFixCardGroups(_0x4093ab.value); } } catch (e) {}
      _0x51f52e.value = "cards";
      _anSheetGuard();
    };
    /* v1.0.194 最后一道保险：不管从哪个入口、哪怕是别处顺手把页面切到字卡库，
       都先同步修一遍数据（同步执行，赶在渲染之前），彻底避免「整页崩掉只剩黑」 */
    try {
      watch(() => _0x51f52e.value, _v => {
        if (_v === "cards") {
          try { if (_0x4093ab.value) { _anFixCardGroups(_0x4093ab.value); } } catch (e) {}
        }
      }, { flush: 'sync' });
    } catch (e) {}
    const _0x2aa8c2 = () => {
      _0x19a604.value = true;
      _0x51f52e.value = null;
      _0x4b8388.value = _0x32a1c5();
      _0x4b5a39.value = false;
    };
    const _0x115926 = async () => {
      const _0x39375c = _0x4093ab.value;
      if (!_0x39375c || !_0x39375c.isGroup) {
        return;
      }
      const _0x12c569 = (await anPromptAsync('提示', "修改群聊名称：", _0x39375c.name));
      if (_0x12c569 && _0x12c569.trim()) {
        _0x39375c.name = _0x12c569.trim().substring(0, 20);
      }
    };
    const _0x51933a = _0x586a7e => {
      const _0x3303b5 = _0x4093ab.value;
      if (!_0x3303b5 || !_0x3303b5.isGroup) {
        return;
      }
      const _0x4b8a3c = _0x586a7e.target.files[0];
      if (!_0x4b8a3c) {
        return;
      }
      const _0x120251 = new FileReader();
      _0x120251.onload = _0x17a5bf => {
        const _0x5a5fbc = new Image();
        _0x5a5fbc.onload = () => {
          const _0x1e330a = document.createElement("canvas");
          let _0x15f800 = _0x5a5fbc.width;
          let _0x314340 = _0x5a5fbc.height;
          let _0x38308d = 200;
          if (_0x15f800 > _0x38308d) {
            _0x314340 *= _0x38308d / _0x15f800;
            _0x15f800 = _0x38308d;
          }
          _0x1e330a.width = _0x15f800;
          _0x1e330a.height = _0x314340;
          _0x1e330a.getContext("2d").drawImage(_0x5a5fbc, 0, 0, _0x15f800, _0x314340);
          _0x3303b5.face = _0x1e330a.toDataURL("image/jpeg", 0.8);
        };
        _0x5a5fbc.src = _0x17a5bf.target.result;
      };
      _0x120251.readAsDataURL(_0x4b8a3c);
      _0x586a7e.target.value = "";
    };
    const _0x439d96 = reactive({
      show: false,
      selected: []
    });
    const _0x40506e = computed(() => {
      const _0x28068d = _0x4093ab.value;
      if (!_0x28068d || !_0x28068d.isGroup) {
        return [];
      }
      return _0x490961.value.filter(_0x15bc93 => !_0x28068d.memberIds.includes(_0x15bc93.id));
    });
    const _0xae00bb = () => {
      _0x439d96.selected = [];
      _0x439d96.show = true;
    };
    /* 群成员管理：开关 + 移除成员（v1.0.133） */
    const groupMemberManage = ref(false);
    const removeGroupMember = async _mid => {
      const _g = _0x4093ab.value;
      if (!_g || !_g.isGroup || !Array.isArray(_g.memberIds)) { return; }
      const _nm = _0x419914(_mid) || "该成员";
      if (!(await anConfirmAsync('移除群成员', "确定把「" + _nm + "」移出这个群聊？", '确定', '取消'))) { return; }
      const _i = _g.memberIds.indexOf(_mid);
      if (_i >= 0) { _g.memberIds.splice(_i, 1); }
      /* 移出群成员后立刻落盘，避免被杀重启时旧 memberIds 复活、该成员又发言 */
      _g.messages.push({
        id: _mkMid("leave"), from: "system", kind: "text",
        body: _nm + " 已被移出群聊", ts: Date.now(), state: "sent"
      });
      try { _0x2d4a92(); } catch (e) { try { _0x3104df(); } catch (e2) {} }
    };
    const _0x36bc90 = _0x37edca => {
      const _0xb90047 = _0x439d96.selected.indexOf(_0x37edca);
      if (_0xb90047 === -1) {
        _0x439d96.selected.push(_0x37edca);
      } else {
        _0x439d96.selected.splice(_0xb90047, 1);
      }
    };
    const _0x44c1aa = () => {
      const _0x95ce21 = _0x4093ab.value;
      if (!_0x95ce21 || !_0x95ce21.isGroup) {
        return;
      }
      _0x439d96.selected.forEach(_0x1a2202 => {
        if (!_0x95ce21.memberIds.includes(_0x1a2202)) {
          _0x95ce21.memberIds.push(_0x1a2202);
        }
      });
      const _0x24eeac = _0x439d96.selected.map(_0x139e12 => (_0x490961.value.find(_0x24982c => _0x24982c.id === _0x139e12) || {}).name).filter(Boolean).join("、");
      if (_0x24eeac) {
        _0x95ce21.messages.push({
          id: _mkMid("join"),
          from: "system",
          kind: "text",
          body: _0x24eeac + " 加入了群聊",
          ts: Date.now(),
          state: "sent"
        });
      }
      _0x439d96.show = false;
      nextTick(_0x2a7cbe);
    };
    // v1.0.150 联系人改名后，所有会话里该成员历史消息存的发送者昵称一起更新
    const _0x537f0d = (_id, _name) => {
      if (!_id || !_name) { return; }
      [...(_0x490961.value || []), ...(_0x12a8cd.value || [])].forEach(_c => {
        const _ms = _c && _c.messages;
        if (!Array.isArray(_ms)) { return; }
        _ms.forEach(_m => {
          if (_m && _m.senderId === _id && !_m.sysAcc && _m.senderName) { _m.senderName = _name; }
        });
      });
    };
    // v1.0.150 引用气泡里的发送者名字也实时取联系人当前昵称（系统消息保留当时快照）
    const _0x5c2e71 = _m => {
      if (!_m) { return ""; }
      if (_m.sysAcc) { return _m.quoteSender || _m.senderName || ""; }
      const _arr = (_0x4093ab.value && _0x4093ab.value.messages) || [];
      const _orig = _m.quoteId ? _arr.find(_x => _x && _x.id === _m.quoteId) : null;
      if (_orig) {
        if (_orig.from === "me") { return _0x2c9b17.name || _m.quoteSender || ""; }
        if (_orig.sysAcc) { return _orig.senderName || _m.quoteSender || "系统"; }
        if (_0x4093ab.value && _0x4093ab.value.isGroup) {
          return _0x419914(_orig.senderId) || _orig.senderName || _m.quoteSender || _0x4093ab.value.name;
        }
        return (_0x4093ab.value && _0x4093ab.value.name) || _m.quoteSender || "";
      }
      return _m.quoteSender || "";
    };
    const _0x419914 = _0x55bcd3 => {
      if (!_0x55bcd3) {
        return "";
      }
      const _0xd7c3b9 = _0x490961.value.find(_0x2b9588 => _0x2b9588.id === _0x55bcd3);
      if (_0xd7c3b9) {
        return _0xd7c3b9.name;
      } else {
        return "";
      }
    };
    const _0x4f23a3 = _0x5d0cbd => {
      if (!_0x5d0cbd) {
        return "";
      }
      const _0xc0702b = _0x490961.value.find(_0x2ce988 => _0x2ce988.id === _0x5d0cbd);
      if (_0xc0702b) {
        return _0xc0702b.face;
      } else {
        return "";
      }
    };
    const _0x351a02 = () => {
      const _0x2e22ad = _0x1ce910.value.trim();
      if (!_0x2e22ad) {
        return;
      }
      const _0x545249 = "c_" + Date.now();
      _0x490961.value.push({
        id: _0x545249,
        name: _0x2e22ad,
        face: "",
        unread: 0,
        messages: [],
        groups: DEFAULT_GROUPS(),
        config: DEFAULT_CFG(),
        balance: 9999.9,
        wallpaper: ""
      });
      _0x1ce910.value = "";
      _0x174cbf.value = false;
    };
    const _0x3cd055 = async _0xd3388c => {
      const _0x57a312 = _0x490961.value.find(_0x1f72c9 => _0x1f72c9.id === _0xd3388c);
      if (!_0x57a312) {
        return;
      }
      const _0x3f9f9b = (await anPromptAsync('提示', "修改昵称：", _0x57a312.name));
      if (_0x3f9f9b && _0x3f9f9b.trim()) {
        _0x57a312.name = _0x3f9f9b.trim().substring(0, 12);
        _0x537f0d(_0x57a312.id, _0x57a312.name);
        // v1.0.151 改名立即落盘，顺手把历史消息里的发送者昵称一起存下去
        try { _0x3104df(); } catch (e) {}
      }
    };
    const _0x359eea = (_0x833097, _0x2c32ae) => {
      const _0x1a4003 = _0x2c32ae.target.files[0];
      if (!_0x1a4003) {
        return;
      }
      const _0xed28f = new FileReader();
      _0xed28f.onload = _0x1c8db3 => {
        const _0x342666 = new Image();
        _0x342666.onload = () => {
          const _0x149746 = document.createElement("canvas");
          let _0x1373be = _0x342666.width;
          let _0x3868df = _0x342666.height;
          let _0x599be6 = 200;
          if (_0x1373be > _0x599be6) {
            _0x3868df *= _0x599be6 / _0x1373be;
            _0x1373be = _0x599be6;
          }
          _0x149746.width = _0x1373be;
          _0x149746.height = _0x3868df;
          _0x149746.getContext("2d").drawImage(_0x342666, 0, 0, _0x1373be, _0x3868df);
          const _0x1821aa = _0x490961.value.find(_0x29f22e => _0x29f22e.id === _0x833097);
          if (_0x1821aa) {
            _0x1821aa.face = _0x149746.toDataURL("image/jpeg", 0.8);
            // v1.0.151 换头像立即落盘，刷新后不丢
            try { _0x3104df(); } catch (e) {}
          }
        };
        _0x342666.src = _0x1c8db3.target.result;
      };
      _0xed28f.readAsDataURL(_0x1a4003);
      _0x2c32ae.target.value = "";
    };
    // v1.0.186 删除联系人彻底清理：一条总闸，判断某个会话是不是还真实存在。
    //    后台排期里存的是「联系人对象引用」，从数组里过滤掉之后对象仍在内存里，
    //    调度器照旧会到点发消息/弹通知/打电话。所有出口统一过这道闸。
    const _anAliveId = _id => {
      if (_id === null || _id === undefined || _id === "") return false;
      const _k = String(_id);
      try {
        const _a = _0x490961.value || [];
        const _b = _0x12a8cd.value || [];
        return _a.some(_x => _x && String(_x.id) === _k) || _b.some(_x => _x && String(_x.id) === _k);
      } catch (e) { return false; }
    };
    // v1.0.193 群发言专用闸：这个发言人现在是否还「既在通讯录里、又在这个群里」。
    //    群消息是先排好发言人、再延时一条条发的，中间隔几秒；这段时间里人被移出群或删掉，
    //    已经排好队的消息不能再以他的名义发出去。
    const _anGrpSpeakerAlive = (_g, _sp) => {
      if (!_g || !_sp || _sp.id === null || _sp.id === undefined || _sp.id === "") return false;
      if (!_anAliveId(_sp.id)) return false;
      const _k = String(_sp.id);
      const _ms = Array.isArray(_g.memberIds) ? _g.memberIds : [];
      for (let _i = 0; _i < _ms.length; _i++) {
        if (String(_ms[_i]) === _k) return true;
      }
      return false;
    };
    /* v1.0.194 字卡数据整形：把「分组一定是一组、每组的字卡一定是一组、每条字卡一定有文字」
       这三件事强制成立。之前从别处导入的字卡 JSON 只要缺一个 items 字段，
       打开字卡库时整页渲染就会直接崩掉：面板整块消失，屏幕上只剩一层黑遮罩，
       库一直不出来（荣耀 Magic7 Pro 实测可复现）。 */
    const _anFixCardGroups = _c => {
      try {
        if (!_c || typeof _c !== 'object') { return _c; }
        if (!Array.isArray(_c.groups)) { _c.groups = []; }
        const _gs = _c.groups;
        for (let _i = 0; _i < _gs.length; _i++) {
          let _g = _gs[_i];
          if (!_g || typeof _g !== 'object' || Array.isArray(_g)) {
            _gs[_i] = { id: 'g_fix_' + _i + '_' + Date.now(), name: '导入分组', items: [] };
            _g = _gs[_i];
          }
          if (!Array.isArray(_g.items)) { _g.items = []; }
          if (!_g.id) { _g.id = 'g_fix_' + _i + '_' + Date.now(); }
          if (typeof _g.name !== 'string') { _g.name = _g.name === null || _g.name === undefined ? '导入分组' : String(_g.name); }
          const _its = _g.items;
          for (let _j = _its.length - 1; _j >= 0; _j--) {
            const _it = _its[_j];
            if (typeof _it === 'string') { _its[_j] = { text: _it }; continue; }
            if (!_it || typeof _it !== 'object' || Array.isArray(_it)) { _its.splice(_j, 1); continue; }
            if (typeof _it.text !== 'string') {
              if (typeof _it.text === 'number' || typeof _it.text === 'boolean') { _it.text = String(_it.text); }
              else { _its.splice(_j, 1); }
            }
          }
        }
      } catch (e) {}
      return _c;
    };
    /* v1.0.194 打开自检：万一还有别的意外让面板整块没渲染出来，就地再修一次数据并给一个
       有效高度；两次都不行就自动退回上一层并给一句提示，绝不让用户停在一整屏黑上。 */
    const _anSheetGuard = () => {
      setTimeout(() => {
        try {
          if (!document.querySelector('.sheet-backdrop')) { return; }
          const _sb = document.querySelector('.sheet-body');
          if (_sb && _sb.getBoundingClientRect().height >= 100) { return; }
          try { if (_0x4093ab.value) { _anFixCardGroups(_0x4093ab.value); } } catch (e) {}
          _0x4b8388.value = _anSafeH() + 'px';
          _0x4b5a39.value = true;
          setTimeout(() => {
            try {
              if (!document.querySelector('.sheet-backdrop')) { return; }
              const _sb2 = document.querySelector('.sheet-body');
              if (_sb2 && _sb2.getBoundingClientRect().height >= 100) { return; }
              _0x19a604.value = false;
              _0x51f52e.value = null;
              _0x4b5a39.value = false;
              try { _0x4b8388.value = _0x32a1c5(); } catch (e) {}
              try { anAlert('提示', '字卡库没能打开，已经帮你退回上一层，请再点一次'); } catch (e) {}
            } catch (e) {}
          }, 430);
        } catch (e) {}
      }, 470);
    };
    // v1.0.186 全机型：录屏 / 系统文件页 / 系统授权弹窗 / 视频解码都会让页面
    //    短暂失焦后回到前台，这段时间里不做「卡死自动重载」，也不把页面拨回主界面。
    let _anMediaGuardUntil = 0;
    let _anNavGuardUntil = 0;
    const _anMediaGuard = (_ms = 15000) => {
      _anMediaGuardUntil = Math.max(_anMediaGuardUntil, Date.now() + _ms);
    };
    const _anMediaGuardOn = () => Date.now() < _anMediaGuardUntil;
    /* 返回手势的误派拦截只用很短的窗口，避免把正常返回一起吞掉 */
    const _anNavGuard = (_ms = 2500) => {
      _anNavGuardUntil = Math.max(_anNavGuardUntil, Date.now() + _ms);
    };
    const _anNavGuardOn = () => Date.now() < _anNavGuardUntil;
    try {
      const _anFileHit = _e => {
        const _t = _e && _e.target;
        if (_t && _t.tagName === "INPUT" && String(_t.type || "").toLowerCase() === "file") { _anMediaGuard(25000); _anNavGuard(3000); }
      };
      document.addEventListener("focusin", _anFileHit, true);
      document.addEventListener("change", _anFileHit, true);
      document.addEventListener("click", _anFileHit, true);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) { _anMediaGuard(15000); _anNavGuard(2500); } });
      window.addEventListener("focus", () => { _anMediaGuard(15000); _anNavGuard(2500); });
      window.addEventListener("pageshow", () => { _anMediaGuard(15000); _anNavGuard(2500); });
    } catch (e) {}

    const _0x2bcacb = async _0x283036 => {
      if (!(await anConfirmAsync('提示', "删除该联系人及所有聊天记录？", '确定', '取消'))) {
        return;
      }
      /* 删人之前先拿到名字，并自动从所有群聊移除，避免留下空白成员（v1.0.133） */
      const _delName = _0x419914(_0x283036) || "该成员";
      _0x12a8cd.value.forEach(_g => {
        if (_g && _g.isGroup && Array.isArray(_g.memberIds)) {
          const _ix = _g.memberIds.indexOf(_0x283036);
          if (_ix >= 0) {
            _g.memberIds.splice(_ix, 1);
            _g.messages.push({
              id: _mkMid("leave"), from: "system", kind: "text",
              body: _delName + " 已退出群聊", ts: Date.now(), state: "sent"
            });
          }
        }
      });
      _0x490961.value = _0x490961.value.filter(_0x1e802a => _0x1e802a.id !== _0x283036);
      /* v1.0.186 删人连带清干净：所有后台排期 / 定时通知 / 通话 / 钱包编辑态 / 页面残留，
         并立刻强制落盘，保证刷新、导出、导入都不会把这个人带回来 */
      const _delId = String(_0x283036);
      try {
        delete _proactiveReg[_delId]; delete _proactiveNext[_delId]; delete _proactiveSig[_delId];
        delete _callProReg[_delId];
        _proactiveSchedDirty = true;
      } catch (e) {}
      try { _cancelScheduledNotifs(); } catch (e) {}
      try { _proactiveSchedSaveNow(); } catch (e) {}
      try {
        if (String(_0x30990b.value || "") === _delId) { _0x30990b.value = null; }
        if (String(_0x3f200a.value || "") === _delId) { _0x3f200a.value = ""; }
        if (_callUi.open && String(_callUi.peerId || "") === _delId) { endCall(); }
        if (_callUi.pending && String(_callUi.pending.peerId || "") === _delId) { _callUi.pending = null; }
      } catch (e) {}
      try {
        const _us = JSON.parse(localStorage.getItem("an_ui_state") || "null");
        if (_us && String(_us.chatId || "") === _delId) localStorage.removeItem("an_ui_state");
      } catch (e) {}
      try { _0x2d4a92(); } catch (e) {}
      _0x3d1a05.value = "tabs";
      _0x57b939.value = "contacts";
    };
    const _0x493477 = async _0x306b93 => {
      if (!(await anConfirmAsync('提示', "确认删除该群聊及所有聊天记录？此操作不可撤销。", '确定', '取消'))) {
        return;
      }
      _0x12a8cd.value = _0x12a8cd.value.filter(_0x30c089 => _0x30c089.id !== _0x306b93);
      /* 删群连带清排期并立刻落盘：群和群成员都不能再发言，重启也不会被旧时间表复活 */
      const _delGid = String(_0x306b93);
      try {
        delete _proactiveReg[_delGid]; delete _proactiveNext[_delGid]; delete _proactiveSig[_delGid];
        delete _callProReg[_delGid];
        if (_0x1bf6ad[_delGid]) delete _0x1bf6ad[_delGid];
        if (typeof _proactiveSchedSaveNow === 'function') { _proactiveSchedSaveNow(); }
        if (typeof _cancelScheduledNotifs === 'function') { _cancelScheduledNotifs(); }
      } catch (e) {}
      _0x30990b.value = "";
      _0x51f52e.value = null;
      _0x3d1a05.value = "tabs";
      _0x57b939.value = "chats";
      try { _0x2d4a92(); } catch (e) { _0x3104df(); }
    };
    const _0x1a5a33 = async () => {
      if (!_0x4093ab.value) {
        return;
      }
      const _0x4ea94d = _0x4093ab.value.name;
      if (!(await anConfirmAsync('提示', "确认清除与「" + _0x4ea94d + "」的全部聊天记录？此操作不可撤销。", '确定', '取消'))) {
        return;
      }
      _0x4093ab.value.messages = [];
      _0x4093ab.value.unread = 0;
      // 清空后立刻落盘（不等 800ms 的防抖），避免这一瞬间被系统回收重载导致旧记录被快照「复活」
      try { _0x4e5d68(); } catch (e) { _0x3104df(); }
    };
    const _0x51d33d = () => {
      _0x3d1a05.value = "edit-profile";
    };
    const _0x4d301a = "an_splash_video";
    const _0x56ab14 = ref("");
    const _0x33afaa = ref(false);
    const _0x51654b = ref(null);
    // 首帧是否已就绪（用于隐藏 video 默认画面，避免闪灰播放键）
    const splashVideoReady = ref(false);
    // 自动播放被拦截时，等待首次用户交互以"有声"方式播放（不静音降级）
    let _splashUnlock = null;
    // 开屏动画安全网定时器：保证任何情况下都不会卡在全黑的开屏页
    let _splashWatchdog = null;
    const _clearSplashWatchdog = () => {
      if (_splashWatchdog) {
        clearTimeout(_splashWatchdog);
        _splashWatchdog = null;
      }
    };
    const _0x2204dd = () => new Promise(_0x4401c5 => {
      const _0x73af77 = indexedDB.open("an_splash_db", 1);
      _0x73af77.onupgradeneeded = _0x3e07e2 => _0x3e07e2.target.result.createObjectStore("videos");
      _0x73af77.onsuccess = _0x1b6bd6 => {
        const _0x14a04b = _0x1b6bd6.target.result;
        const _0x110914 = _0x14a04b.transaction("videos", "readonly");
        const _0x5cb881 = _0x110914.objectStore("videos").get(_0x4d301a);
        _0x5cb881.onsuccess = () => {
          if (_0x5cb881.result) {
            _0x4401c5(URL.createObjectURL(_0x5cb881.result));
          } else {
            _0x4401c5("");
          }
        };
        _0x5cb881.onerror = () => _0x4401c5("");
      };
      _0x73af77.onerror = () => _0x4401c5("");
      _0x73af77.onblocked = () => _0x4401c5("");
      /* iQOO 等安卓机：开库请求被系统压住时 success/error 都不会来，3 秒后按「没有自定义动画」处理 */
      setTimeout(() => { try { _0x4401c5(""); } catch (e) {} }, 3000);
    });
    const _0x4fb719 = _0x3a077d => new Promise(_0x4ef488 => {
      const _0x1ca717 = indexedDB.open("an_splash_db", 1);
      _0x1ca717.onupgradeneeded = _0x4a557f => _0x4a557f.target.result.createObjectStore("videos");
      _0x1ca717.onsuccess = _0x46551b => {
        const _0x2ac596 = _0x46551b.target.result;
        const _0x10db96 = _0x2ac596.transaction("videos", "readwrite");
        _0x10db96.objectStore("videos").put(_0x3a077d, _0x4d301a);
        _0x10db96.oncomplete = () => _0x4ef488(true);
        _0x10db96.onerror = () => _0x4ef488(false);
      };
      _0x1ca717.onerror = () => _0x4ef488(false);
      _0x1ca717.onblocked = () => _0x4ef488(false);
    });
    const _0x14618b = () => new Promise(_0x405493 => {
      const _0x257614 = indexedDB.open("an_splash_db", 1);
      _0x257614.onupgradeneeded = _0x1cec6f => _0x1cec6f.target.result.createObjectStore("videos");
      _0x257614.onsuccess = _0x67a2b3 => {
        const _0x5474c2 = _0x67a2b3.target.result;
        const _0x33aa23 = _0x5474c2.transaction("videos", "readwrite");
        _0x33aa23.objectStore("videos").delete(_0x4d301a);
        _0x33aa23.oncomplete = () => _0x405493(true);
        _0x33aa23.onerror = () => _0x405493(false);
      };
      _0x257614.onerror = () => _0x405493(false);
      _0x257614.onblocked = () => _0x405493(false);
    });
    const _0x125c65 = async _0x781b20 => {
      const _0x5c9fbc = _0x781b20.target.files && _0x781b20.target.files[0];
      if (!_0x5c9fbc) {
        return;
      }
      if (!_0x5c9fbc.type.startsWith("video/")) {
        anAlert('提示', "请选择视频文件");
        return;
      }
      if (_0x56ab14.value) {
        URL.revokeObjectURL(_0x56ab14.value);
      }
      await _0x4fb719(_0x5c9fbc);
      _0x56ab14.value = URL.createObjectURL(_0x5c9fbc);
      _0x781b20.target.value = "";
    };
    const _0x5c3a15 = async () => {
      if (!(await anConfirmAsync('提示', "确定删除开屏视频？", '确定', '取消'))) {
        return;
      }
      await _0x14618b();
      if (_0x56ab14.value) {
        URL.revokeObjectURL(_0x56ab14.value);
      }
      _0x56ab14.value = "";
    };
    let _splashDoneOnce = false;
    const _0x652831 = () => {
      if (_splashDoneOnce) { return; }
      _splashDoneOnce = true;
      try {
        _0x33afaa.value = false;
        _clearSplashWatchdog();
        if (_splashUnlock) {
          document.removeEventListener("touchstart", _splashUnlock);
          document.removeEventListener("click", _splashUnlock);
          document.removeEventListener("keydown", _splashUnlock);
          _splashUnlock = null;
        }
        const _0x138c45 = _0x51654b.value;
        if (_0x138c45) {
          try { _0x138c45.pause(); } catch (e) {}
          try { _0x138c45.removeAttribute("src"); _0x138c45.load(); } catch (e) {}
        }
        splashVideoReady.value = false;
      } catch (e) {}
      // iQOO 上清理视频的那一步偶尔会抛错；无论前面发生什么都必须往下走，绝不留在白屏
      try { _dimStart(); } catch (e) { try { _dimGoApp(); } catch (e2) {} }
    };
    // ════ 默认开屏动画（次元突破）════
    // 顺序：用户自己的开屏视频（有就播）→ 这个动画 → 点「进入」→ 主页
    const dimStageRef = ref(null);
    // 「显示默认开屏动画」：默认开，关掉只播用户自己的视频（没视频就直接进主页）
    const dimSplashOn = ref(true);
    try {
      const _savedDim = localStorage.getItem("an_dim_splash_on");
      if (_savedDim !== null) { dimSplashOn.value = _savedDim === "true"; }
    } catch (e) {}
    // 首次进入（每个版本一次）：提示可以关掉默认开屏动画
    const splashTip = reactive({ show: false });
    const _splashTipKey = "an_splash_tip_ver";
    const _splashTipDone = () => {
      splashTip.show = false;
      try { localStorage.setItem(_splashTipKey, String(APP_VERSION)); } catch (e) {}
    };
    const splashTipKeep = () => { _splashTipDone(); };
    const splashTipOff = () => {
      _splashTipDone();
      dimSplashOn.value = false;
      try { localStorage.setItem("an_dim_splash_on", "false"); } catch (e) {}
      try { dimFinish(); } catch (e) {}
    };
    const toggleDimSplash = () => {
      dimSplashOn.value = !dimSplashOn.value;
      try { localStorage.setItem("an_dim_splash_on", dimSplashOn.value ? "true" : "false"); } catch (e) {}
    };
    let _dimTimers = [];
    let _dimEntered = false;
    const _dimClear = () => {
      for (const _id of _dimTimers) {
        try { clearTimeout(_id); clearInterval(_id); } catch (_e) {}
      }
      _dimTimers = [];
    };
    const _dimLater = (_fn, _ms) => { _dimTimers.push(setTimeout(_fn, _ms)); };
    const _dimEvery = (_fn, _ms) => { const _iv = setInterval(_fn, _ms); _dimTimers.push(_iv); return _iv; };
    const _dimRnd = _n => Math.floor(Math.random() * _n);
    // 按屏幕大小整体缩放（设计稿是 390x844，缩到刚好铺满，不拉伸不走形）
    const _dimFit = () => {
      const _el = dimStageRef.value;
      if (!_el) { return; }
      const _pa = _el.parentElement;
      const _w = (_pa && _pa.clientWidth) || window.innerWidth || 390;
      const _h = (_pa && _pa.clientHeight) || window.innerHeight || 844;
      let _k = Math.min(_w / 390, _h / 844);
      if (!isFinite(_k) || _k <= 0) { _k = 1; }
      _el.style.transform = "scale(" + _k + ")";
    };
    const _dimRun = () => {
      const _el = dimStageRef.value;
      if (!_el) { return false; }
      _dimClear();
      // 乱码碎条：每次重新随机分布
      const _gl = _el.querySelector(".ds-gllayer");
      if (_gl) {
        let _s = "";
        for (let _i = 0; _i < 34; _i++) {
          const _w = 7 + _dimRnd(76);
          const _h = Math.random() < .55 ? 2 : (Math.random() < .7 ? 1 : 3);
          const _top = 8 + _dimRnd(826);
          const _left = 6 + _dimRnd(Math.max(1, 392 - _w - 12));
          const _dur = (3.2 + Math.random() * 5.6).toFixed(2);
          const _dl = (-Math.random() * 9).toFixed(2);
          const _op = (0.26 + Math.random() * 0.36).toFixed(2);
          let _c = "ds-gl";
          if (Math.random() < .22) { _c += " ds-f"; }
          if (Math.random() < .35) { _c += " ds-lt"; }
          _s += '<i class="' + _c + '" style="top:' + _top + 'px;left:' + _left + 'px;width:' + _w + 'px;height:' + _h
            + 'px;--ds-o:' + _op + ';animation-duration:' + _dur + 's;animation-delay:' + _dl + 's"></i>';
        }
        _gl.innerHTML = _s;
      }
      // 打字
      const _type = (_n, _txt) => {
        _n.classList.add("ds-typing");
        let _i = 0;
        const _iv = setInterval(() => {
          _i += 1;
          _n.textContent = _txt.slice(0, _i);
          if (_i >= _txt.length) { clearInterval(_iv); _n.classList.remove("ds-typing"); }
        }, 30);
        _dimTimers.push(_iv);
      };
      const _playPara = (_sel, _start) => {
        const _p = _el.querySelector(_sel);
        if (!_p) { return; }
        let _t = _start;
        _p.querySelectorAll(".ds-en").forEach(_ln => {
          const _txt = _ln.getAttribute("data-t") || "";
          const _at = _t;
          _dimLater(() => { _type(_ln, _txt); }, _at);
          _t += _txt.length * 30 + 140;
        });
        _dimLater(() => { _p.classList.add("ds-done"); }, _t + 120);
      };
      _el.querySelectorAll(".ds-en").forEach(_n => { _n.textContent = ""; });
      _playPara(".ds-p1", 320);
      _playPara(".ds-p2", 760);
      // 中间裂开 + AN 挤出
      const _crack = _el.querySelector(".ds-crack");
      const _chs = _el.querySelectorAll(".ds-an .ds-ch");
      _dimLater(() => { if (_crack) { _crack.classList.add("ds-on"); } }, 900);
      _dimLater(() => { if (_chs[0]) { _chs[0].classList.add("ds-on"); } }, 1060);
      _dimLater(() => { if (_chs[1]) { _chs[1].classList.add("ds-on"); } }, 1300);
      _dimLater(() => { if (_crack) { _crack.classList.remove("ds-on"); _crack.classList.add("ds-off"); } }, 1520);
      // 加载条
      const _fill = _el.querySelector(".ds-lf");
      const _pct = _el.querySelector(".ds-lp");
      const _lbl = _el.querySelector(".ds-ll");
      const _box = _el.querySelector(".ds-load");
      const _enter = _el.querySelector(".ds-enter");
      let _shown = false;
      const _openEnter = () => {
        if (_shown || !_enter) { return; }
        _shown = true;
        _enter.classList.add("ds-on");
      };
      _dimLater(() => {
        let _prog = 0;
        _dimEvery(() => {
          if (_prog >= 100) { return; }
          let _step = 2 + _dimRnd(5);
          if (_prog > 46 && _prog < 68 && Math.random() < .45) { _step = 0; }
          _prog = Math.min(100, _prog + _step);
          if (_fill) { _fill.style.width = _prog + "%"; }
          if (_pct) { _pct.textContent = _prog + "%"; }
          if (_prog >= 100) {
            if (_lbl) { _lbl.textContent = "LINKED"; }
            if (_box) { _box.classList.add("ds-done"); }
            _openEnter();
          }
        }, 95);
      }, 1700);
      // 兜底：不管加载条有没有走完，6 秒后「进入」一定出现，绝不把人卡在这一页
      _dimLater(_openEnter, 6000);
      // 右下角乱跳的读数
      const _ro = _el.querySelector(".ds-readout");
      if (_ro) {
        const _hx = "0123456789ABCDEF";
        _dimEvery(() => {
          _ro.textContent = "SYS 0x" + _hx.charAt(_dimRnd(16)) + _hx.charAt(_dimRnd(16)) + " · DIM 0.00" + (100 + _dimRnd(900));
        }, 340);
      }
      // 噪点
      const _tb = _el.querySelector("#ds-nf feTurbulence");
      if (_tb) { _dimEvery(() => { _tb.setAttribute("seed", String(_dimRnd(100))); }, 500); }
      return true;
    };
    const _dimGoApp = () => {
      _dimClear();
      // 离开开屏动画就算这回问过了（点「进入」、点跳过、动画自己走完都算）
      if (splashTip.show) { _splashTipDone(); }
      else {
        try {
          if ((localStorage.getItem(_splashTipKey) || "") !== String(APP_VERSION)) {
            localStorage.setItem(_splashTipKey, String(APP_VERSION));
          }
        } catch (e) {}
      }
      _0x3e1c3b.value = "app";
      _0x1300c2();
    };
    const _dimEnterNow = () => {
      if (_0x3e1c3b.value !== "dim") { return; }
      _dimGoApp();
    };
    const _dimStart = () => {
      _dimEntered = false;
      // 开关关掉了：不播默认动画，直接进主页（自己的视频照常先播）
      if (!dimSplashOn.value) { _dimGoApp(); return; }
      try {
        _0x3e1c3b.value = "dim";
        try {
          const _seenTip = localStorage.getItem(_splashTipKey) || "";
          if (_seenTip !== String(APP_VERSION)) { splashTip.show = true; }
        } catch (e) {}
        nextTick(() => {
          try {
            _dimFit();
            if (!_dimRun()) { _dimEnterNow(); }
          } catch (_e) { try { _dimEnterNow(); } catch (_e2) {} }
        });
      } catch (_e) { try { _dimEnterNow(); } catch (_e2) {} }
    };
    // 用户点「进入」：淡出后回主页
    const dimFinish = () => {
      if (_dimEntered || _0x3e1c3b.value !== "dim") { return; }
      _dimEntered = true;
      _dimClear();
      try {
        const _el = document.querySelector(".dim-splash");
        if (_el) { _el.style.opacity = "0"; }
      } catch (_e) {}
      setTimeout(_dimEnterNow, 220);
    };
    window.addEventListener("resize", () => { if (_0x3e1c3b.value === "dim") { try { _dimFit(); } catch (_e) {} } });
    const _0x25f32e = () => {
      if (!_0x56ab14.value) {
        return;
      }
      _0x33afaa.value = true;
      splashVideoReady.value = false;
      _0x3e1c3b.value = "splash";
      // 安全网：不管是机型不支持这个视频格式、还是在「转链接再转 App」的容器里自动播放被系统拦住、
      // 还是刷新后视频一时读不出来，只要 4.5 秒内开屏动画还没真正开始播，就直接进入应用 ——
      // 绝不允许把人卡在全黑的开屏页上。
      _clearSplashWatchdog();
      const _wdCheck = (_delay, _retry) => {
        _splashWatchdog = setTimeout(() => {
          _splashWatchdog = null;
          if (_0x3e1c3b.value !== "splash") { return; }
          const _v = _0x51654b.value;
          const _t = _v ? (Number(_v.currentTime) || 0) : 0;
          // 「还没出画面」或「有画面但根本没在往前走」都算卡住
          const _stuck = !splashVideoReady.value || !(_v && _v.paused === false && _t > 0.05);
          if (!_stuck) { return; }
          if (_retry) { _wdCheck(3500, false); return; }
          try { _0x652831(); } catch (e) {}
        }, _delay);
      };
      _wdCheck(4500, true);
      nextTick(() => {
        const _0x50d71b = _0x51654b.value;
        if (!_0x50d71b) {
          _0x652831();
          return;
        }
        // 优先「带声音」播放：清掉 muted 属性、音量拉满
        const _forceSound = () => {
          try {
            _0x50d71b.removeAttribute("muted");
            _0x50d71b.removeAttribute("defaultMuted");
          } catch (e) {}
          _0x50d71b.muted = false;
          _0x50d71b.defaultMuted = false;
          _0x50d71b.volume = 1;
        };
        // 用户第一次触摸 / 点击 / 按键时恢复声音（系统只允许在用户操作后发声）
        const _armUnlock = () => {
          if (_splashUnlock) {
            return;
          }
          _splashUnlock = () => {
            document.removeEventListener("touchstart", _splashUnlock);
            document.removeEventListener("click", _splashUnlock);
            document.removeEventListener("keydown", _splashUnlock);
            _splashUnlock = null;
            if (_0x3e1c3b.value !== "splash") {
              return;
            }
            _forceSound();
            try { _0x50d71b.play().catch(() => {}); } catch (e) {}
          };
          document.addEventListener("touchstart", _splashUnlock, { passive: true });
          document.addEventListener("click", _splashUnlock);
          document.addEventListener("keydown", _splashUnlock);
        };
        // 带声播放被系统拦截时的降级：先静音播起来，至少让开屏动画正常显示（不再是一片黑），
        // 等用户第一次触摸再把声音打开。
        const _playMuted = () => {
          try {
            _0x50d71b.muted = true;
            _0x50d71b.volume = 0;
          } catch (e) {}
          let _p = null;
          try { _p = _0x50d71b.play(); } catch (e) {}
          if (_p && _p.catch) { _p.catch(() => {}); }
          _armUnlock();
        };
        _forceSound();
        try {
          _0x50d71b.currentTime = 0;
        } catch (e) {}
        let _p0 = null;
        try { _p0 = _0x50d71b.play(); } catch (e) {}
        if (_p0 && _p0.catch) {
          _p0.catch(() => { _playMuted(); });
        } else if (!_p0) {
          _playMuted();
        }
      });
    };
    const _0x3294c9 = _0x3d8149 => {
      if (!_0x3d8149) {
        return;
      }
      const _0x4bf72c = new FileReader();
      _0x4bf72c.onload = _0x1410f8 => {
        const _0x20a2ff = new Image();
        _0x20a2ff.onload = () => {
          const _0x315eeb = document.createElement("canvas");
          let _0xb4e3cc = _0x20a2ff.width;
          let _0x28b77b = _0x20a2ff.height;
          let _0x3a9116 = 300;
          if (_0xb4e3cc > _0x28b77b) {
            if (_0xb4e3cc > _0x3a9116) {
              _0x28b77b *= _0x3a9116 / _0xb4e3cc;
              _0xb4e3cc = _0x3a9116;
            }
          } else if (_0x28b77b > _0x3a9116) {
            _0xb4e3cc *= _0x3a9116 / _0x28b77b;
            _0x28b77b = _0x3a9116;
          }
          _0x315eeb.width = _0xb4e3cc;
          _0x315eeb.height = _0x28b77b;
          _0x315eeb.getContext("2d").drawImage(_0x20a2ff, 0, 0, _0xb4e3cc, _0x28b77b);
          _0x2c9b17.face = _0x315eeb.toDataURL("image/jpeg", 0.85);
          _0x5dc15f.avatar = _0x2c9b17.face;
          // 朋友圈头像完全锁定个人资料头像：所有「我」发的帖子头像一并同步
          try {
            _0x45c508.value.forEach(_0x4c1e2b => {
              if (_0x4c1e2b.authorId === "me") {
                _0x4c1e2b.authorAvatar = _0x2c9b17.face;
              }
            });
            if (typeof _0x502407 === "function") {
              _0x502407();
            }
          } catch (_e) {}
        };
        _0x20a2ff.src = _0x1410f8.target.result;
      };
      _0x4bf72c.readAsDataURL(_0x3d8149);
    };
    const _0x50c901 = ref("");
    const _0x52bbee = ref("");
    const _0x5a426b = () => {
      _0x50c901.value = _0x2c9b17.name;
      _0x52bbee.value = "name";
    };
    const _0xcc2539 = () => {
      const _0xfd50ec = _0x50c901.value.trim();
      if (_0xfd50ec) {
        _0x2c9b17.name = _0xfd50ec.substring(0, 20);
        _0x4e5d68();
      }
      _0x52bbee.value = "";
    };
    const _0x758ce9 = async () => {
      const _0x33f131 = (await anPromptAsync('提示', "修改我的余额（元，可填负数）：", _0x2c9b17.balance.toFixed(2)));
      if (_0x33f131 !== null && !isNaN(parseFloat(_0x33f131))) {
        _0x2c9b17.balance = Math.round(parseFloat(_0x33f131) * 100) / 100;
      }
    };
    const _0x5a705b = async _0x11b561 => {
      const _0x57d375 = (await anPromptAsync('提示', "修改 " + _0x11b561.name + " 的余额（元，可填负数）：", _balOf(_0x11b561).toFixed(2)));
      if (_0x57d375 !== null && !isNaN(parseFloat(_0x57d375))) {
        _0x11b561.balance = Math.round(parseFloat(_0x57d375) * 100) / 100;
      }
    };
    const _0x27a814 = ref(false);
    watch(_0x30990b, () => {
      _0x27a814.value = false;
      _0x5c9621.value = false;
      _0x1cd61f.value = false;
      _0x235699.value = [];
    });
    const _0x54c472 = ref([]);
    // v1.0.203 内置表情包：改用图库直链，数据直接内嵌成常量，打开即可用，无需等待/补读。
    // 每张是 postimg 图片直链，GIF 保留 isGif 标记（发图时按 gif 原样处理）。
    const _BUILTIN_URLS = [{"id":"bi_0","src":"https://i.postimg.cc/nCfM3CHn/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRa2Ro-Wn-JWa01RQ2ch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_1","src":"https://i.postimg.cc/7frbKfxx/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRb-GRo-Wn-JYd-Wd-NQ2ch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_2","src":"https://i.postimg.cc/v12chhBY/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRb-Hh0a-HFx-NGh4R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_3","src":"https://i.postimg.cc/B87Xpp64/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRb-Xh0a-HFv-SDl4R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_4","src":"https://i.postimg.cc/VSZdgg66/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRb3h0a-HEy-Ym-Rv-R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_5","src":"https://i.postimg.cc/vg1DNngs/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRc3h0a-HFQb-Gx-XR1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_6","src":"https://i.postimg.cc/crG6Frs4/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRcm-Ro-Wn-J6V1R2Q1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_7","src":"https://i.postimg.cc/YhBjdhpC/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRd-GRo-Wn-JOSURk-Q1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_8","src":"https://i.postimg.cc/YG4jsFGp/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRd-Hh0a-HE4Wn-BYR1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_9","src":"https://i.postimg.cc/ZCz0wCTn/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRd-WRo-Wn-I1WWph-Q1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_10","src":"https://i.postimg.cc/vcwD0cQB/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRd2Ro-Wn-Jn-Nmp-TQ1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_11","src":"https://i.postimg.cc/hfRh2fSf/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRdm-Ro-Wn-Jybm-ZTQ1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_12","src":"https://i.postimg.cc/7frbKfx5/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRe-GRo-Wn-JOSVh-OQ1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_13","src":"https://i.postimg.cc/KkK4HTkc/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRenh0a-HFp-OXM2R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_14","src":"https://i.postimg.cc/JDyt2XD8/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRM3h0a-HF6Um-Nh-R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_15","src":"https://i.postimg.cc/ft3krdty/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRNXh0a-HF1b-E1m-R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_16","src":"https://i.postimg.cc/9wZ0WjB4/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRQ2h1b-HFi-VGNSQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_17","src":"https://i.postimg.cc/SX1Jdds0/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRQ3h0a-HFGSjd4R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_18","src":"https://i.postimg.cc/jWSDymRm/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRQ3Vk-Tn-FRT3h2Rnch-IQUAc-XVu-Z3o.png"},{"id":"bi_19","src":"https://i.postimg.cc/4HVyJT1H/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRQmh1b-HEy-Tm9QQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_20","src":"https://i.postimg.cc/XXCpKw6f/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRQWh1b-HEwbl-FTQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_21","src":"https://i.postimg.cc/3yfd11wB/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRR3Vk-Tn-Fm-Sz-Fl-Rnch-IQUAc-XVu-Z3o.png"},{"id":"bi_22","src":"https://i.postimg.cc/4n9mvzRb/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRRGh1b-HEq-VTRFQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_23","src":"https://i.postimg.cc/G9yHPknz/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRRmh1b-HExcjcz-Ql-Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_24","src":"https://i.postimg.cc/7b2f1gr9/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRRWh1b-HF4d-W9DQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_25","src":"https://i.postimg.cc/CZrz77K3/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRTXh0a-HFp-MVRMR1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_26","src":"https://i.postimg.cc/p9cpCCTx/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRUnh0a-HFYck82R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_27","src":"https://i.postimg.cc/67byccQz/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRV3Vk-Tn-FDak-FMRnch-IQUAc-XVu-Z3o.png"},{"id":"bi_28","src":"https://i.postimg.cc/t1vYkkTC/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRVnh0a-HFFVkty-R1Eh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_29","src":"https://i.postimg.cc/t1vYkkgf/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRVW10Un-Fo-M04w-T3ch-IQUAc-XVu-Z3o.png"},{"id":"bi_30","src":"https://i.postimg.cc/kVYBss4g/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRVXh0a-HE4a2V6R1Eh-IQUAc-XVu-Z3o.png"},{"id":"bi_31","src":"https://i.postimg.cc/t1vYkkgL/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRWG10Un-FQY29ET3ch-IQUAc-XVu-Z3o.png"},{"id":"bi_32","src":"https://i.postimg.cc/67bycc3K/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRWm10Un-FLWl-R2T2ch-IQUAc-XVu-Z3o.png"},{"id":"bi_33","src":"https://i.postimg.cc/DWp866zH/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRWW10Un-Fu-ZDd3T2ch-IQUAc-XVu-Z3o.png"},{"id":"bi_34","src":"https://i.postimg.cc/v12chhmh/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRYn-Vk-Tn-Fr-Nkh3Rmch-IQUAc-XVu-Z3o.png"},{"id":"bi_35","src":"https://i.postimg.cc/sBHvmm26/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RRZHVk-Tn-Fx-QXZs-Rmch-IQUAc-XVu-Z3o.png"},{"id":"bi_36","src":"https://i.postimg.cc/HV1j6Vpm/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSckp-Bb-HJJRj-JLRHch-IQUAc-XVu-Z3o.png"},{"id":"bi_37","src":"https://i.postimg.cc/hhdf89R2/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSMXAqb-HFWNVRu-RFEh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_38","src":"https://i.postimg.cc/mhHt3QWX/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSOXp-QSn-FMQk-Zx-T2ch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_39","src":"https://i.postimg.cc/vDVc7WdY/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSREp-Bb-HIy-Ym4q-RHch-IQUAc-XVu-Z3o.png"},{"id":"bi_40","src":"https://i.postimg.cc/pyFpQDtV/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSRkp-Bb-HJES0w1RHch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_41","src":"https://i.postimg.cc/6yxTMy9W/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSS0p-Bb-HJPR0hx-RHch-IQUAc-XVu-Z3o.png"},{"id":"bi_42","src":"https://i.postimg.cc/fJQk8Jwn/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSSEp-Bb-HJBU2J5RHch-IQUAc-XVu-Z3o.png"},{"id":"bi_43","src":"https://i.postimg.cc/CdqzCjpv/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSSHkq-Sn-FRV1d-VTFEh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_44","src":"https://i.postimg.cc/LnFhxnHd/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RSSkp-Bb-HJq-Lnpw-RHch-IQUAc-XVu-Z3o.png"},{"id":"bi_45","src":"https://i.postimg.cc/KkK4HTkv/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTc-Whlb-HEx-UGFHQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_46","src":"https://i.postimg.cc/N9yLzX90/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTc2hlb-HFl-UEZ6Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_47","src":"https://i.postimg.cc/9R4zn9Rz/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTcmhlb-HFYUHFFQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_48","src":"https://i.postimg.cc/0M6rBSM6/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTd-Ghlb-HFOUngw-Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_49","src":"https://i.postimg.cc/ygJWbRgD/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTd-Whlb-HFQelpq-Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_50","src":"https://i.postimg.cc/G8B95D88/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTd2hlb-HFk-Vk-Jn-Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_51","src":"https://i.postimg.cc/8JFs0vJf/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTe-Ghlb-HFs-VXBWQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_52","src":"https://i.postimg.cc/k6VDpS6t/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTe-Whlb-HFp-ZHh-UQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_53","src":"https://i.postimg.cc/8JFs0vJ6/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTemhlb-HFu-Nmx-TQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_54","src":"https://i.postimg.cc/bsfdmszj/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTKn-Bn-Vn-JJa-WFw-SEEh-IQUAc-XVu-Z3o.png"},{"id":"bi_55","src":"https://i.postimg.cc/rK2zfK8k/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTLn-Bn-Vn-Iq-Vz-Zv-SEEh-IQUAc-XVu-Z3o.png"},{"id":"bi_56","src":"https://i.postimg.cc/ph9y6jhz/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTM2hlb-HFHWFZDQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_57","src":"https://i.postimg.cc/qhtg5Khc/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTMGhlb-HFTe-Ep-PQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_58","src":"https://i.postimg.cc/0M6rBSMC/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTMWhlb-HE3c-E5OQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_59","src":"https://i.postimg.cc/sQt1d277/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTN2hlb-HFNb-DAz-Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_60","src":"https://i.postimg.cc/SjMJLWpm/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTN3Bn-Vn-Jt-Z3V3SEEh-IQUAc-XVu-Z3o.png"},{"id":"bi_61","src":"https://i.postimg.cc/Vr35QNn0/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTNGhlb-HFHOUZCQnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_62","src":"https://i.postimg.cc/hzHhWGTm/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTNmhlb-HEx-Umc2Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_63","src":"https://i.postimg.cc/9z7rPGjC/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTNn-Bn-Vn-JWMnk2SEEh-IQUAc-XVu-Z3o.png"},{"id":"bi_64","src":"https://i.postimg.cc/bDKdcvk2/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTNWhlb-HFk-RGM2Qnch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_65","src":"https://i.postimg.cc/SjMJLWp0/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTNXBn-Vn-JRWlc1SEEh-IQUAc-XVu-Z3o.png"},{"id":"bi_66","src":"https://i.postimg.cc/Z0dCPrhT/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTOXBn-Vn-JCZUtw-SEEh-IQUAc-XVu-Z3o.png"},{"id":"bi_67","src":"https://i.postimg.cc/4n9mvzRF/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTTHFQb-HF1R2ZWSGch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_68","src":"https://i.postimg.cc/14qf0pZ1/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTU3FQb-HFRKkx-JSGch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_69","src":"https://i.postimg.cc/s1hvPpCk/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTUHFQb-HFr-NGp-DSGch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_70","src":"https://i.postimg.cc/kDbBNxPH/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTUHp-QSn-Fp-YVp-HT2ch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_71","src":"https://i.postimg.cc/t7xYdhGw/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTUn-FQb-HFDTCp-KSGch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_72","src":"https://i.postimg.cc/9z7rPGHv/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RTUXFQb-HFCQTNDSGch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_73","src":"https://i.postimg.cc/V5Cd9jcc/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUb-Fl2c-HFYcz-M1REEh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_74","src":"https://i.postimg.cc/jC7L6zrK/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUb-Vl2c-HF6al-Q2REEh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_75","src":"https://i.postimg.cc/V5Cd9jcw/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUbll2c-HE5a3I3REEh-IQUAc-XVu-Z3o.jpg"},{"id":"bi_76","src":"https://i.postimg.cc/PvYJtkMk/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUd2hlb-HFBRj-Fh-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_77","src":"https://i.postimg.cc/fSmywhvZ/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUe-Ghlb-HF4amh-NQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_78","src":"https://i.postimg.cc/hhdf89R1/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUKmhlb-HFZS29j-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_79","src":"https://i.postimg.cc/JHZ01WQ0/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RULmhlb-HFEd-Hdj-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_80","src":"https://i.postimg.cc/gL8jYPKk/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUMmhlb-HF1c-DQ0Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_81","src":"https://i.postimg.cc/9wZ0WjBf/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUMWhlb-HFic-TVBQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_82","src":"https://i.postimg.cc/tnWJXHzT/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUNGhlb-HFl-V0Uy-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_83","src":"https://i.postimg.cc/JHZ01WQG/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUNmhlb-HFQLk-F3Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_84","src":"https://i.postimg.cc/4HVyJT1Y/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUOWhlb-HFm-ZG9q-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_85","src":"https://i.postimg.cc/2bP3R5hd/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUT2hlb-HFQWl-Rw-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_86","src":"https://i.postimg.cc/5YZjdtLm/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUU2hlb-HFMYn-Zk-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_87","src":"https://i.postimg.cc/CBWdTKkb/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUUGhlb-HFt-Lj-Nv-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_88","src":"https://i.postimg.cc/TLZhMPg0/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUUmhlb-HFwc-GZj-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_89","src":"https://i.postimg.cc/LYrhKsLB/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUUWhlb-HFl-YVBn-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_90","src":"https://i.postimg.cc/gXfrF087/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUV2hlb-HE3b-GZIQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_91","src":"https://i.postimg.cc/JD9tVhZP/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUVGhlb-HFsc3ZYQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_92","src":"https://i.postimg.cc/D4L02KPR/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUVmhlb-HFMOFh-JQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_93","src":"https://i.postimg.cc/HcfjDLXh/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUVWhlb-HFh-T0RUQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_94","src":"https://i.postimg.cc/PpBNsq1s/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUWGhlb-HFXdm-JHQmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_95","src":"https://i.postimg.cc/30mNKHFP/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUWmhlb-HFNQl-M5Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_96","src":"https://i.postimg.cc/zHKvJ1Fc/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUWWhlb-HF0S1M4Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_97","src":"https://i.postimg.cc/QK1CXrqL/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUY2hlb-HFt-SHlz-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_98","src":"https://i.postimg.cc/n9BrHt1b/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUYmhlb-HFu-WENz-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_99","src":"https://i.postimg.cc/ZvpnThL4/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUYWhlb-HFl-Wm-F2Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_100","src":"https://i.postimg.cc/LgL5HMV8/NR8AVj-Vi-Q1FBM05UWXd-NVGs0T0RUZGhlb-HFp-OTJr-Qmch-IQUAc-XVu-Z3o.jpg"},{"id":"bi_101","src":"https://i.postimg.cc/Cz0LjXN7/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS54SCpha-UNHa-UFz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_102","src":"https://i.postimg.cc/dLFt8pBG/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5CSCpha0Qqb-EFz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_103","src":"https://i.postimg.cc/ZCLYjH7D/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5HY0lh-Nzd-HZ3d-FIQUAc-XVu-Z3o.jpg"},{"id":"bi_104","src":"https://i.postimg.cc/Tys3gP7K/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5IYlphdk-FBe-Xlj-IQUAc-XVu-Z3o.png"},{"id":"bi_105","src":"https://i.postimg.cc/zVNXn6jF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5SSCphd-Ul-Pb-FFz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_106","src":"https://i.postimg.cc/2bB8wfMk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5u-Ylphajl6e-Wlj-IQUAc-XVu-Z3o.png"},{"id":"bi_107","src":"https://i.postimg.cc/LnV4vDCG/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5XY0lhem9Pa-Hd-FIQUAc-XVu-Z3o.jpg"},{"id":"bi_108","src":"https://i.postimg.cc/HJNkXLZV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMS5YYlphc3Zse-VNj-IQUAc-XVu-Z3o.png"},{"id":"bi_109","src":"https://i.postimg.cc/3dhJgVBB/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMSp-CSCphc3BBa-UFz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_110","src":"https://i.postimg.cc/v4HYKnCM/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMSp-SSCphbn-Vz-Zl-Fz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_111","src":"https://i.postimg.cc/QHqNSmYZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMSp-XY0lhe-FFCYVFFIQUAc-XVu-Z3o.jpg"},{"id":"bi_112","src":"https://i.postimg.cc/9rBX1b8T/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMSp4SCphd-UJq-ZFFz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_113","src":"https://i.postimg.cc/rK9ygjn1/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMSpo-SCphc-GFn-ZWdz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_114","src":"https://i.postimg.cc/vcv8Xh2d/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMSpt-Y0lh-N3Zu-ZFFFIQUAc-XVu-Z3o.jpg"},{"id":"bi_115","src":"https://i.postimg.cc/p5JvGVZp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTAx-RVJh-NWh-TSmcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_116","src":"https://i.postimg.cc/McHGnBY1/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTAz-Ylphc-XVh-WGln-IQUAc-XVu-Z3o.jpg"},{"id":"bi_117","src":"https://i.postimg.cc/D4PhjfgZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTBGRVJhd3Fz-Tmcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_118","src":"https://i.postimg.cc/McHGnBYV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTBIYlphai4q-YWln-IQUAc-XVu-Z3o.png"},{"id":"bi_119","src":"https://i.postimg.cc/64fKj607/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTBs-RVJh-MHly-Smcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_120","src":"https://i.postimg.cc/8fmGKkH7/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTBWRVJhe-Ed-PTFEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_121","src":"https://i.postimg.cc/c6Rd4TSJ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTcx-RVJh-OTRMamd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_122","src":"https://i.postimg.cc/rz1qFgkV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTd-GRVJh-Lmd-Zb-Hd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_123","src":"https://i.postimg.cc/xqv9Tg2X/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTd-WRVJh-OERnb-FF3IQUAc-XVu-Z3o.jpg"},{"id":"bi_124","src":"https://i.postimg.cc/Yj6tq8Hj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTds-RVJh-N25Qa1F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_125","src":"https://i.postimg.cc/kRvC1Mct/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTEx-RVJhe-Gxy-REEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_126","src":"https://i.postimg.cc/HJnLrMtz/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTEz-Ylphbm-Iq-U3ln-IQUAc-XVu-Z3o.png"},{"id":"bi_127","src":"https://i.postimg.cc/YLz7n23L/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTFGRVJhek1OSEEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_128","src":"https://i.postimg.cc/zLvfyhkk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTFIYlphbkx-DVk-Nn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_129","src":"https://i.postimg.cc/hQ1ny4rd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTFs-RVJhe-EU0Rmcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_130","src":"https://i.postimg.cc/PL75Yq3h/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTFu-Ylph-Z2x-HWk-Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_131","src":"https://i.postimg.cc/Cns0PMN8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTFWRVJh-Mi5k-SEEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_132","src":"https://i.postimg.cc/XZqvr5gk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTFYYlphb-GJFVWln-IQUAc-XVu-Z3o.png"},{"id":"bi_133","src":"https://i.postimg.cc/HjwTs3gc/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTh-WRVJh-Mld-GZ2d3IQUAc-XVu-Z3o.jpg"},{"id":"bi_134","src":"https://i.postimg.cc/HJNkXLZj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTh-YYlphc-XFUNWlj-IQUAc-XVu-Z3o.png"},{"id":"bi_135","src":"https://i.postimg.cc/NL6Qfbcy/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMThs-RVJh-NG5i-Zk-F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_136","src":"https://i.postimg.cc/p9SLzdG9/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMThu-Ylph-Z25v-Nk-Nj-IQUAc-XVu-Z3o.png"},{"id":"bi_137","src":"https://i.postimg.cc/2L7YcjwQ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTIx-RVJhe-FRj-OUF3IQUAc-XVu-Z3o.jpg"},{"id":"bi_138","src":"https://i.postimg.cc/Zvxm7Yc6/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTJGRVJh-NVZk-REEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_139","src":"https://i.postimg.cc/8FcC7vH8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTJIYlphdm-Fi-U3ln-IQUAc-XVu-Z3o.png"},{"id":"bi_140","src":"https://i.postimg.cc/MfmwPZDR/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTJs-RVJhen-Zq-OUF3IQUAc-XVu-Z3o.jpg"},{"id":"bi_141","src":"https://i.postimg.cc/WDy1g4WV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTJu-Ylphcjh-MUWln-IQUAc-XVu-Z3o.png"},{"id":"bi_142","src":"https://i.postimg.cc/hQ1ny4r9/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTJWRVJh-Nl-FGQVEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_143","src":"https://i.postimg.cc/XZqvr58S/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTJYYlphcz-Yx-Uk-Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_144","src":"https://i.postimg.cc/WDy1g4WF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTkz-Ylpha-FQ1MFNj-IQUAc-XVu-Z3o.png"},{"id":"bi_145","src":"https://i.postimg.cc/ykKYFtPX/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTl-CSCphdjl-Jc-Xdz-IQUAc-XVu-Z3o.png"},{"id":"bi_146","src":"https://i.postimg.cc/ykKYFtPh/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTl-SSCphby5kc-VFz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_147","src":"https://i.postimg.cc/KRbvnwNQ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTl4SCpha-TFJb2dz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_148","src":"https://i.postimg.cc/ZCmKr2c3/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTlo-SCphd-TVLb1Fz-IQUAc-XVu-Z3o.jpg"},{"id":"bi_149","src":"https://i.postimg.cc/xqv9TgS4/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTMx-RVJhem-F1M1F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_150","src":"https://i.postimg.cc/y3yKQ6PX/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTNGRVJh-MFRNOGd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_151","src":"https://i.postimg.cc/jW1SPjgb/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTNIYlphb-WFUUVNn-IQUAc-XVu-Z3o.png"},{"id":"bi_152","src":"https://i.postimg.cc/zHFNtDjj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTNs-RVJh-M0I4NWd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_153","src":"https://i.postimg.cc/7Jn4sPVN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTNWRVJh-N05TNl-F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_154","src":"https://i.postimg.cc/7b3qYXyF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTQx-RVJh-MG1He-Hd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_155","src":"https://i.postimg.cc/HJNkXLZd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTQz-Ylphc3FSR3ln-IQUAc-XVu-Z3o.png"},{"id":"bi_156","src":"https://i.postimg.cc/rDnV2mLt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTR5TUph-Kktv-SWdr-IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_157","src":"https://i.postimg.cc/JtNR4KWg/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTRGRVJhd3JMM0F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_158","src":"https://i.postimg.cc/yJG8cNQ7/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTRIYlphcmw3TUNn-IQUAc-XVu-Z3o.png"},{"id":"bi_159","src":"https://i.postimg.cc/xqv9TgSB/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTRs-RVJh-Kip-Ze-VF3IQUAc-XVu-Z3o.jpg"},{"id":"bi_160","src":"https://i.postimg.cc/dD2JtnKp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTRWRVJh-Ml-RYM0F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_161","src":"https://i.postimg.cc/kVHgK51n/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTRYYlpham-RCSnln-IQUAc-XVu-Z3o.png"},{"id":"bi_162","src":"https://i.postimg.cc/CdGwLJgw/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTUx-RVJh-OWtqd-Hd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_163","src":"https://i.postimg.cc/jW1SPjg5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTUz-Ylphbn-VYRVNn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_164","src":"https://i.postimg.cc/4n6XNwgR/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTVGRVJh-Kkx-De-Gd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_165","src":"https://i.postimg.cc/ThVTYQ6M/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTVs-RVJh-OW9Idl-F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_166","src":"https://i.postimg.cc/DWNwLzjy/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTVu-Ylphc-FF5RUNn-IQUAc-XVu-Z3o.png"},{"id":"bi_167","src":"https://i.postimg.cc/CdGwLJgg/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTVWRVJh-M05Pdl-F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_168","src":"https://i.postimg.cc/xqv9Tg2C/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTYx-RVJh-Nj-Znb2d3IQUAc-XVu-Z3o.jpg"},{"id":"bi_169","src":"https://i.postimg.cc/rdHwxpns/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTYz-Ylphc-Uhu-QWln-IQUAc-XVu-Z3o.png"},{"id":"bi_170","src":"https://i.postimg.cc/f3VwzNwv/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTZ5TUph-Mn-VFR2dn-IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_171","src":"https://i.postimg.cc/d7hqsYqp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTZDTUph-M1d-PUFFn-IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_172","src":"https://i.postimg.cc/pyfPXkH2/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTZs-RVJhe-FBQc-Gd3IQUAc-XVu-Z3o.jpg"},{"id":"bi_173","src":"https://i.postimg.cc/0rY92Zsy/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTZWRVJhe-EVJc0F3IQUAc-XVu-Z3o.jpg"},{"id":"bi_174","src":"https://i.postimg.cc/GBfmGp7m/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMTZYYlphb-HNa-Qnln-IQUAc-XVu-Z3o.jpg"},{"id":"bi_175","src":"https://i.postimg.cc/7J8PtWrQ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU0q-RGFhc0x-Lal-E0IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_176","src":"https://i.postimg.cc/K4B83xny/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU0x-WDlha-W9JSmh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_177","src":"https://i.postimg.cc/Wtg1qTMR/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU1GWDlhakpu-S1JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_178","src":"https://i.postimg.cc/PNY5vTmH/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU1s-WDlhc-Fdu-Smh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_179","src":"https://i.postimg.cc/SjCxYkWq/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU1WWDlhc-XFYS0JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_180","src":"https://i.postimg.cc/kR3MYpPH/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU4q-RGFhcml-Oa-UE0IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_181","src":"https://i.postimg.cc/QV1dKhpN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU4x-WDlhb-Xo1Q2h-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_182","src":"https://i.postimg.cc/xqM1NnK9/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU5GWDlhc-Glr-Rl-JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_183","src":"https://i.postimg.cc/GTw3g5nN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU5QRGFhb-Gt-La-VE0IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_184","src":"https://i.postimg.cc/XXdYB4w7/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU5s-WDlhc1l-DQ3h-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_185","src":"https://i.postimg.cc/DmLw4nqn/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU5WWDlhc-VNHRWh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_186","src":"https://i.postimg.cc/RqKZJ4c0/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU8x-WDlhclp-ILl-JRIQUAc-XVu-Z3o.jpg"},{"id":"bi_187","src":"https://i.postimg.cc/LJXSDpZY/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU8z-Y1dh-NHBy-SVJ3IQUAc-XVu-Z3o.png"},{"id":"bi_188","src":"https://i.postimg.cc/pyzL5RDT/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU9GWDlha-TBi-Q3h-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_189","src":"https://i.postimg.cc/qgspMQTC/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU9Kc1Nhej-Fk-Ql-NNIQUAc-XVu-Z3o.jpg"},{"id":"bi_190","src":"https://i.postimg.cc/GTw3g5nW/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU9QRGFhc-Xpn-Z3c0IQUAc-XVu-Z3o.gif","isGif":true},{"id":"bi_191","src":"https://i.postimg.cc/pyzL5RDr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU9s-WDlhc-UNw-Kk-JRIQUAc-XVu-Z3o.jpg"},{"id":"bi_192","src":"https://i.postimg.cc/0zQvnsJS/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU9u-Y1dhe-EZv-VWh3IQUAc-XVu-Z3o.png"},{"id":"bi_193","src":"https://i.postimg.cc/3Wmx0Ygd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMU9WWDlhanpt-Knh-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_194","src":"https://i.postimg.cc/fSczGfwM/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUd-GWDlhd-VIua-Xh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_195","src":"https://i.postimg.cc/PvWXgQtx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUd-WWDlhald-Ua-Wh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_196","src":"https://i.postimg.cc/FkyrMV9K/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUds-WDlha2gu-Z1JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_197","src":"https://i.postimg.cc/zbRXj16x/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUdu-Zlpha-Et-ELnlr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_198","src":"https://i.postimg.cc/56m9pg7s/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUFCTCphdk-N5YWdz-IQUAc-XVu-Z3o.png"},{"id":"bi_199","src":"https://i.postimg.cc/RWsSxFz3/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUgx-RVJhe-Vlwbmd-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_200","src":"https://i.postimg.cc/ctRxpBs6/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUgx-WDlha-DNw-Y1JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_201","src":"https://i.postimg.cc/hQLDk1St/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUh-GWDlhc-TJKZl-JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_202","src":"https://i.postimg.cc/gLVzCHYj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUh-WWDlhcjl-GZHh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_203","src":"https://i.postimg.cc/vxF82Nwt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUh-YZlphbj-Fv-OUNr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_204","src":"https://i.postimg.cc/PvWXgQtP/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUhs-WDlhb-TVv-ZGh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_205","src":"https://i.postimg.cc/Hc7s2CRZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUhu-Zlphb2t-UOGlr-IQUAc-XVu-Z3o.png"},{"id":"bi_206","src":"https://i.postimg.cc/QKQ82JXB/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUkx-WDlhdk-NDWVJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_207","src":"https://i.postimg.cc/Js6rCnWd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUl-GRVJh-Mj-A5b-Wd-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_208","src":"https://i.postimg.cc/jnHxp4sD/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUl-GWDlhbk5p-Ymh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_209","src":"https://i.postimg.cc/06z8ks8X/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUl-WRVJhej-Jwand-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_210","src":"https://i.postimg.cc/gLVzCHY6/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUl-WWDlhclo3Yk-JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_211","src":"https://i.postimg.cc/qtNkJTkx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUls-RVJhe-Wxpand-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_212","src":"https://i.postimg.cc/tn3qKNXx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUls-WDlha-VAq-WXh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_213","src":"https://i.postimg.cc/XGy780mx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUMz-Zlphd-VBIUGlv-IQUAc-XVu-Z3o.png"},{"id":"bi_214","src":"https://i.postimg.cc/fSnWqrhN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUNsbm-Jhc25pb-Gd-RIQUAc-XVu-Z3o.png"},{"id":"bi_215","src":"https://i.postimg.cc/D4kfpMK3/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUNWbm-Jhd-HFib-Gd-RIQUAc-XVu-Z3o.png"},{"id":"bi_216","src":"https://i.postimg.cc/3Wmx0Y2n/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUox-WDlham-Fl-VVJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_217","src":"https://i.postimg.cc/wRXqCQ6N/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUp-GWDlha3h-YWFJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_218","src":"https://i.postimg.cc/H8wYq9pQ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUp-WWDlhcm02VXh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_219","src":"https://i.postimg.cc/kRQJ0vnK/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUps-WDlhc-FNo-Vk-JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_220","src":"https://i.postimg.cc/pmXWSj3v/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMURwcn-Nha-WRr-Y2p-FIQUAc-XVu-Z3o.jpg"},{"id":"bi_221","src":"https://i.postimg.cc/NLmj2BRN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUsx-WDlhc-Xl-CUUJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_222","src":"https://i.postimg.cc/V5nk0mXK/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUt-GWDlhckx5U3h-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_223","src":"https://i.postimg.cc/MXVpfq14/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUt-WWDlhdktw-U1JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_224","src":"https://i.postimg.cc/G9GmTdv5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUts-WDlhc-FBPUVJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_225","src":"https://i.postimg.cc/dZPQNxKw/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUUx-WDlha-Udqbmh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_226","src":"https://i.postimg.cc/BjQSzFRJ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUUz-Zlphcz-Jr-R1Nv-IQUAc-XVu-Z3o.png"},{"id":"bi_227","src":"https://i.postimg.cc/XBSN1z0S/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUVGWDlhb1ZZc-VJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_228","src":"https://i.postimg.cc/KkgvNywv/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUVIZlph-Z1Zi-SVNv-IQUAc-XVu-Z3o.png"},{"id":"bi_229","src":"https://i.postimg.cc/5Qd9KRMx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUVs-WDlhb-WJ0bnh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_230","src":"https://i.postimg.cc/34DJBHV2/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUVu-Zlphb01w-SGlv-IQUAc-XVu-Z3o.png"},{"id":"bi_231","src":"https://i.postimg.cc/2LRj9Kfm/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUVWWDlhd-XN3c-VJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_232","src":"https://i.postimg.cc/62G50NgQ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUVYZlphcm-Y4SVNv-IQUAc-XVu-Z3o.png"},{"id":"bi_233","src":"https://i.postimg.cc/QV1dKhpG/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUwx-WDlhb-Gh-FTGh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_234","src":"https://i.postimg.cc/6Tnp4tCF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUx-GWDlha1Zv-UUJVIQUAc-XVu-Z3o.jpg"},{"id":"bi_235","src":"https://i.postimg.cc/G9GmTdvZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUx-WWDlhak5v-Tmh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_236","src":"https://i.postimg.cc/gr82Lmvb/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUxs-WDlhc-Wxw-Tk-JVIQUAc-XVu-Z3o.jpg"},{"id":"bi_237","src":"https://i.postimg.cc/FkyrMV9s/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUYx-WDlha3k0a-Wh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_238","src":"https://i.postimg.cc/TLWY9XFk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUYz-Zlphc-EFQQmlv-IQUAc-XVu-Z3o.png"},{"id":"bi_239","src":"https://i.postimg.cc/vxrYJtGp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUZGWDlhb-Cowbmh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_240","src":"https://i.postimg.cc/30X8sFK7/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUZs-WDlhd-WN1b-Hh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_241","src":"https://i.postimg.cc/sQZDcRqJ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUZu-Zlpha-XZz-RXlv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_242","src":"https://i.postimg.cc/Mf76CmWq/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUZWWDlhcnhjb-Gh-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_243","src":"https://i.postimg.cc/Pp8r4k9Q/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMUZYZlphc-Hd1RWlv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_244","src":"https://i.postimg.cc/XXfn7xbC/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVA1c1Nh-NVNl-OHl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_245","src":"https://i.postimg.cc/kBCXxzcC/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVAx-WDlh-Z003Nl-JRIQUAc-XVu-Z3o.jpg"},{"id":"bi_246","src":"https://i.postimg.cc/grVGk4Wh/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVBac1Nhe-XNi-Lk-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_247","src":"https://i.postimg.cc/fkmRSDxk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVBGWDlhd-Elz-OWh-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_248","src":"https://i.postimg.cc/w1vz2psJ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVBIY1dh-NDg4S1J3IQUAc-XVu-Z3o.png"},{"id":"bi_249","src":"https://i.postimg.cc/svzDpqcf/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVBs-WDlha3Bj-OFJRIQUAc-XVu-Z3o.jpg"},{"id":"bi_250","src":"https://i.postimg.cc/0bv2pFfP/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVBWWDlh-Zzdk-OVJRIQUAc-XVu-Z3o.jpg"},{"id":"bi_251","src":"https://i.postimg.cc/8jTNFWp4/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVc1c1Nh-M050c-ENJIQUAc-XVu-Z3o.jpg"},{"id":"bi_252","src":"https://i.postimg.cc/8F71pSpp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVcx-RVJh-N2RUNndr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_253","src":"https://i.postimg.cc/fVTzPdpG/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVd-GRVJh-NUt-ZLndr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_254","src":"https://i.postimg.cc/PPdTLZX6/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVd-Kc1Nhe-U96c-Xl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_255","src":"https://i.postimg.cc/QFx8z7vG/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVd-WRVJh-N2l-CLmdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_256","src":"https://i.postimg.cc/D87nWsvx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVdac1Nh-Lj-R4c-FNJIQUAc-XVu-Z3o.jpg"},{"id":"bi_257","src":"https://i.postimg.cc/185mdFbQ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVds-RVJh-OC5DNndr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_258","src":"https://i.postimg.cc/D87nWsvj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVdwc1Nhd0Zvc-FNJIQUAc-XVu-Z3o.jpg"},{"id":"bi_259","src":"https://i.postimg.cc/zVq8LWzX/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVE1c1Nh-Ljhv-NHl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_260","src":"https://i.postimg.cc/gnpkvQDk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVEx-WDlha-FZPM2h-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_261","src":"https://i.postimg.cc/MvwKyNDW/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVFGWDlhaj-FKNXh-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_262","src":"https://i.postimg.cc/QHDxpwbM/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVFs-WDlham-FKM3h-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_263","src":"https://i.postimg.cc/2VCrqvkS/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVFwc1Nh-N3Bu-Nl-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_264","src":"https://i.postimg.cc/LnS6zwT5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVFWWDlhc-Wpm-NUJRIQUAc-XVu-Z3o.jpg"},{"id":"bi_265","src":"https://i.postimg.cc/PPKh1xJb/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVg1c1Nhe-VUxb-UNJIQUAc-XVu-Z3o.jpg"},{"id":"bi_266","src":"https://i.postimg.cc/Y4Ttjs0H/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVh-GRVJh-Mmk3Nmdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_267","src":"https://i.postimg.cc/BXJ48DSw/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVh-Kc1Nhd21Jb0NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_268","src":"https://i.postimg.cc/3yz3WcNY/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVh-WRVJh-N1lw-NEFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_269","src":"https://i.postimg.cc/Yh8kQ90f/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVhac1Nh-NE5lb0NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_270","src":"https://i.postimg.cc/HVTdJ5Yj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVI1c1Nhe-GU1M0NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_271","src":"https://i.postimg.cc/nXzx2JQv/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVIz-Y1dh-Mz-Y2bk-Jv-IQUAc-XVu-Z3o.png"},{"id":"bi_272","src":"https://i.postimg.cc/3dhJgVBk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVJGWDlhdi5j-MVJRIQUAc-XVu-Z3o.jpg"},{"id":"bi_273","src":"https://i.postimg.cc/GHbdBYL2/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVJKc1Nh-Nipk-NGl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_274","src":"https://i.postimg.cc/mtTBcMLt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVJwc1Nh-MDVBMnl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_275","src":"https://i.postimg.cc/VdwLjpRS/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVJWWDlhbjd-BMVJRIQUAc-XVu-Z3o.jpg"},{"id":"bi_276","src":"https://i.postimg.cc/Vd41X65m/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVl-Kc1Nh-MVBQUnl-ZIQUAc-XVu-Z3o.jpg"},{"id":"bi_277","src":"https://i.postimg.cc/crTZfHCF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVl-Kc1Nh-OGthb-Xl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_278","src":"https://i.postimg.cc/JySRt20m/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVl-WRVJh-Kl-A0MFFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_279","src":"https://i.postimg.cc/nCTZqzrk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVlac1Nh-Kkx1a2l-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_280","src":"https://i.postimg.cc/rd7qzPsq/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVls-RVJhe-Xkye-UFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_281","src":"https://i.postimg.cc/RNG9wFhP/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVlwc1Nhe-Fcua3l-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_282","src":"https://i.postimg.cc/VdzmSMf0/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVM1c1Nhe-TZ0eml-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_283","src":"https://i.postimg.cc/xkX0f20F/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVMx-RVJh-M3JYd3d-NIQUAc-XVu-Z3o.jpg"},{"id":"bi_284","src":"https://i.postimg.cc/gnGmwRzx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVNac1Nh-Lnl-BMWl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_285","src":"https://i.postimg.cc/tYbChw5x/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVNGWDlhb-GJve-Wh-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_286","src":"https://i.postimg.cc/MvzqcR6M/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVNKc1Nh-Mmdr-MWl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_287","src":"https://i.postimg.cc/DWS2vT2M/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVNs-RVJhe-Dkzd2d-NIQUAc-XVu-Z3o.jpg"},{"id":"bi_288","src":"https://i.postimg.cc/dLJw7dsT/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVNwc1Nh-N08yel-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_289","src":"https://i.postimg.cc/GHRhkVQT/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVNWWDlha-Ux-Ze-Gh-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_290","src":"https://i.postimg.cc/94sczn0M/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVox-RVJh-OUdacndr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_291","src":"https://i.postimg.cc/xkB9q48f/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVp-GRVJh-MHFqd0Fr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_292","src":"https://i.postimg.cc/Y4Ttjs0C/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVp-WRVJh-NHltdk-Fr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_293","src":"https://i.postimg.cc/crTZfHCk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVpac1Nh-OHhkak-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_294","src":"https://i.postimg.cc/CZ9wdQ5d/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVps-RVJh-NHAud-Xdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_295","src":"https://i.postimg.cc/nCTZqzrw/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVpwc1Nh-Lkxsa-ENJIQUAc-XVu-Z3o.jpg"},{"id":"bi_296","src":"https://i.postimg.cc/3d3Yyp8p/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVQ1c1Nh-MENwd1NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_297","src":"https://i.postimg.cc/xkX0f2fr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVQx-RVJh-N2FEb3d-NIQUAc-XVu-Z3o.jpg"},{"id":"bi_298","src":"https://i.postimg.cc/7C5xHkxc/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVRGRVJh-M0x-Dd-VFNIQUAc-XVu-Z3o.jpg"},{"id":"bi_299","src":"https://i.postimg.cc/nCnps7FD/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVRKc1Nhekxnel-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_300","src":"https://i.postimg.cc/vcGb19Yf/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVRwc1Nh-Lkxpe-Hl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_301","src":"https://i.postimg.cc/t1sXqjXL/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVRWRVJh-NUh-Fd-UFNIQUAc-XVu-Z3o.jpg"},{"id":"bi_302","src":"https://i.postimg.cc/jLRtWNx6/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVU1c1Nh-Kmpxd-Xl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_303","src":"https://i.postimg.cc/k2XJHSzh/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVUx-RVJh-Kldv-RVFv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_304","src":"https://i.postimg.cc/06z8ksk9/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVUx-RVJh-OHZv-Z2d-NIQUAc-XVu-Z3o.jpg"},{"id":"bi_305","src":"https://i.postimg.cc/GHbdBYLk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVVac1Nh-MENtdnl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_306","src":"https://i.postimg.cc/3ykK8T8H/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVVGRVJh-M25Dbk-FNIQUAc-XVu-Z3o.jpg"},{"id":"bi_307","src":"https://i.postimg.cc/kVL7DpGr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVVGRVJh-Nk9GSGdv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_308","src":"https://i.postimg.cc/KK1ZG2GF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVVs-RVJhen-ZUa-Hd-NIQUAc-XVu-Z3o.jpg"},{"id":"bi_309","src":"https://i.postimg.cc/vcGb19Y5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVVwc1Nh-NHBQdl-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_310","src":"https://i.postimg.cc/1fysg6mj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVY1c1Nh-Nk-VSck-NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_311","src":"https://i.postimg.cc/hXPDYmNR/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVYx-RVJhd3Yz-QUFv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_312","src":"https://i.postimg.cc/xc9nkHfy/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZac1Nhe-Fluc3l-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_313","src":"https://i.postimg.cc/6789WXWt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZGRVJh-Km1GZ0FNIQUAc-XVu-Z3o.jpg"},{"id":"bi_314","src":"https://i.postimg.cc/SnNSP933/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZGRVJh-OE0z-RUFv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_315","src":"https://i.postimg.cc/KRmxKLG5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZKc1Nhd3VUc2l-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_316","src":"https://i.postimg.cc/zL4q3cvZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZs-RVJh-Lml-MY0FNIQUAc-XVu-Z3o.jpg"},{"id":"bi_317","src":"https://i.postimg.cc/sMDjLWqt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZs-RVJh-NWd-WQmdv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_318","src":"https://i.postimg.cc/Lnm2qf9T/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZwc1Nhdz-ZPc3l-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_319","src":"https://i.postimg.cc/Jys1rLr1/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZWRVJh-Kk-FGZFFNIQUAc-XVu-Z3o.jpg"},{"id":"bi_320","src":"https://i.postimg.cc/sMDjLWbF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMVZWRVJh-NXd-SQ0Fv-IQUAc-XVu-Z3o.jpg"},{"id":"bi_321","src":"https://i.postimg.cc/GTCrxTvX/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMW8x-RVJhe-C5ibk-Fn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_322","src":"https://i.postimg.cc/7frbKfxz/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMW9IYlphd-EVPUVNr-IQUAc-XVu-Z3o.png"},{"id":"bi_323","src":"https://i.postimg.cc/9whVYwyJ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMW9s-RVJh-Ln-Brbndn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_324","src":"https://i.postimg.cc/w7Y3w76y/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMW9u-Ylpham-Q2Tnlr-IQUAc-XVu-Z3o.png"},{"id":"bi_325","src":"https://i.postimg.cc/TLmfbJ5B/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMW9WRVJhe-U95c-EFn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_326","src":"https://i.postimg.cc/CR107gfy/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWc1c1Nhe-Gx-YMENVIQUAc-XVu-Z3o.jpg"},{"id":"bi_327","src":"https://i.postimg.cc/PpZTDQvM/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWcx-RVJhen-Rh-Tmdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_328","src":"https://i.postimg.cc/XrJWLbyS/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWd-Kc1Nh-OWFk-M2l-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_329","src":"https://i.postimg.cc/KRQFtz4c/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWE1c1Nh-OFZt-S3l-ZIQUAc-XVu-Z3o.jpg"},{"id":"bi_330","src":"https://i.postimg.cc/94sczn0w/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWEx-RVJh-MHFDb1Fr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_331","src":"https://i.postimg.cc/2VTmn6yt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWFac1Nh-ME1NZml-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_332","src":"https://i.postimg.cc/Xpx39JXn/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWFac1Nh-Nipl-THl-ZIQUAc-XVu-Z3o.jpg"},{"id":"bi_333","src":"https://i.postimg.cc/svKy5X1j/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWFwc1Nh-M1Nx-TENZIQUAc-XVu-Z3o.jpg"},{"id":"bi_334","src":"https://i.postimg.cc/1gby4jX8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWFWRVJhe-Up-Vc-FFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_335","src":"https://i.postimg.cc/tZPp6NnB/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWgx-RVJh-Li5LSWdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_336","src":"https://i.postimg.cc/wyJgNQRX/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWh-GRVJh-Kn-U3TFFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_337","src":"https://i.postimg.cc/8JWNvmfm/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWh-WRVJh-NW5k-S3dr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_338","src":"https://i.postimg.cc/2bvrW7LH/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWhs-RVJhe-U1k-SXdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_339","src":"https://i.postimg.cc/Y4Ttjs0W/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWIx-RVJh-MDVXa-Wdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_340","src":"https://i.postimg.cc/dLnvG13X/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWJac1Nhd1h3Y1NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_341","src":"https://i.postimg.cc/3yz3WcN2/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWJs-RVJhem9Ka2dr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_342","src":"https://i.postimg.cc/wtn93GMs/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWJWRVJh-OWJPb-Gdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_343","src":"https://i.postimg.cc/2bvrW7Lt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWkx-RVJh-OEdn-RUFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_344","src":"https://i.postimg.cc/cgY03Bt5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWl-GRVJh-NE5t-SGdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_345","src":"https://i.postimg.cc/9RTC9YwK/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWl-WRVJh-OVl-YRk-Fr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_346","src":"https://i.postimg.cc/gXRmhHL5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWls-RVJhen-FNRXdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_347","src":"https://i.postimg.cc/bsL81JrW/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWM1c1Nh-MVcz-WXl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_348","src":"https://i.postimg.cc/wyJgNQRy/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWMx-RVJh-Kmtu-ZXdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_349","src":"https://i.postimg.cc/WFrTZwqd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWNGRVJhem-N0a-UFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_350","src":"https://i.postimg.cc/Jsn8xLBW/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWNwc1Nh-MHVx-RXl-ZIQUAc-XVu-Z3o.jpg"},{"id":"bi_351","src":"https://i.postimg.cc/jD5TcbJK/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWo1c1Nh-Lj-VCcl-NVIQUAc-XVu-Z3o.jpg"},{"id":"bi_352","src":"https://i.postimg.cc/vg9bntxp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWp-GRVJh-OW9NREFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_353","src":"https://i.postimg.cc/XrJWLbyb/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWp-Kc1Nh-Mn-Vsd-VNVIQUAc-XVu-Z3o.jpg"},{"id":"bi_354","src":"https://i.postimg.cc/ZvtYsMzc/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWp-Yalpha2Zv-OUFRIQUAc-XVu-Z3o.jpg"},{"id":"bi_355","src":"https://i.postimg.cc/XBb3kB9L/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWps-RVJh-OUNj-QUFr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_356","src":"https://i.postimg.cc/9w5XgnHB/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWpualphc-DR1OGd-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_357","src":"https://i.postimg.cc/Hrxmzg7m/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWpwc1Nh-Km-ZWc2l-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_358","src":"https://i.postimg.cc/w7FHDv3K/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWQ1c1Nh-ODA5V0NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_359","src":"https://i.postimg.cc/mPD4jsF3/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWQ5a2Nh-Mll5b0M4IQUAc-XVu-Z3o.jpg"},{"id":"bi_360","src":"https://i.postimg.cc/k68qSvRt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWQx-RVJh-Nzd-SYWdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_361","src":"https://i.postimg.cc/4YLfRdT5/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWRa-RU5h-ODJo-Ql-JNIQUAc-XVu-Z3o.jpg"},{"id":"bi_362","src":"https://i.postimg.cc/Wh7pS8W9/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWRCY0lh-N1JEUl-Jn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_363","src":"https://i.postimg.cc/wyJgNQRN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWRGRVJhelpz-ZHdr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_364","src":"https://i.postimg.cc/SJVqcsRw/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWRKc1Nh-OWIw-WXl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_365","src":"https://i.postimg.cc/7fNPX9sR/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWRSY0lhe-Ep-RUmhn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_366","src":"https://i.postimg.cc/crTZfH6G/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWRwc1Nhd2dl-WHl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_367","src":"https://i.postimg.cc/mPD4jsFZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWs1c1Nh-OTB4c-Gl-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_368","src":"https://i.postimg.cc/Yv97RHmr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWt-Kc1Nh-NDFhck-NVIQUAc-XVu-Z3o.jpg"},{"id":"bi_369","src":"https://i.postimg.cc/wR8x4GYW/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWt-Yalph-Z1ZUNmd-RIQUAc-XVu-Z3o.png"},{"id":"bi_370","src":"https://i.postimg.cc/Jsn8xLBR/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWtac1Nh-OTREck-NVIQUAc-XVu-Z3o.jpg"},{"id":"bi_371","src":"https://i.postimg.cc/bScYVBfB/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWtualphbk-RXMl-FRIQUAc-XVu-Z3o.png"},{"id":"bi_372","src":"https://i.postimg.cc/TKwx06W3/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWtwc1Nh-OWhxc-Gl-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_373","src":"https://i.postimg.cc/gxTWBTvx/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWV0a2Nh-MC5ub-EM4IQUAc-XVu-Z3o.jpg"},{"id":"bi_374","src":"https://i.postimg.cc/R6f4tLJ1/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWVGRVJh-Lm8u-Wl-Fr-IQUAc-XVu-Z3o.jpg"},{"id":"bi_375","src":"https://i.postimg.cc/gn4d3JrF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWVKc1Nh-Kk0u-V0NJIQUAc-XVu-Z3o.jpg"},{"id":"bi_376","src":"https://i.postimg.cc/9w5XgnH8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWx-Yalphd-ENs-MFFRIQUAc-XVu-Z3o.jpg"},{"id":"bi_377","src":"https://i.postimg.cc/5Qd9KRWK/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWxualphc-URl-MGd-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_378","src":"https://i.postimg.cc/nCTZqzMJ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWY1c1Nh-MXpm-UHl-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_379","src":"https://i.postimg.cc/9r1VyMzV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMWZKc1Nhell-NU2l-JIQUAc-XVu-Z3o.jpg"},{"id":"bi_380","src":"https://i.postimg.cc/Js4rFXv2/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXB5b1Fhd1BVVUNRIQUAc-XVu-Z3o.jpg"},{"id":"bi_381","src":"https://i.postimg.cc/K32FD3tp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXBGRVJh-N05Ob-FFn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_382","src":"https://i.postimg.cc/w1TqrNZr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXBpb1Fh-Kl-VPVXl-RIQUAc-XVu-Z3o.jpg"},{"id":"bi_383","src":"https://i.postimg.cc/JHLm5Hjd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXBs-RVJh-OG4ya-Xdn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_384","src":"https://i.postimg.cc/Cz4MJ7r0/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXBTb1Fhe-Uxl-Vl-NRIQUAc-XVu-Z3o.jpg"},{"id":"bi_385","src":"https://i.postimg.cc/mPD4jsFr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXBwc1Nh-Knl1Ynl-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_386","src":"https://i.postimg.cc/rK2zfK8S/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXBYYlph-Zz-Jk-SUNr-IQUAc-XVu-Z3o.png"},{"id":"bi_387","src":"https://i.postimg.cc/bSh89SQr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXcx-RVJh-MTRyb-Hcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_388","src":"https://i.postimg.cc/689qNg4Q/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXcz-Ylpha-G9qb1Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_389","src":"https://i.postimg.cc/1VQPrVp9/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXd-GRVJh-Nml-Mc-UEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_390","src":"https://i.postimg.cc/p5HxJ5DV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXd-WRVJh-Nl-ZZc-Gcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_391","src":"https://i.postimg.cc/fSNZfSxk/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXds-RVJh-Lkh2b3cw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_392","src":"https://i.postimg.cc/k2f4MsWg/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXdu-Ylph-Z1F5c-UNn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_393","src":"https://i.postimg.cc/tsTbkjVT/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFac1Nh-NHo4WXl-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_394","src":"https://i.postimg.cc/N2cYk2RV/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFGRVJh-N2d6a-Hdn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_395","src":"https://i.postimg.cc/HV0nRdx4/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFIYlphb2NJSk-Nr-IQUAc-XVu-Z3o.png"},{"id":"bi_396","src":"https://i.postimg.cc/sMXzmrZ1/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFKc1Nh-ODFs-YVNVIQUAc-XVu-Z3o.jpg"},{"id":"bi_397","src":"https://i.postimg.cc/xN2Y3NLZ/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFs-RVJh-Ni56ZEFn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_398","src":"https://i.postimg.cc/jD5TcbJL/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFwc1Nhd0dz-WXl-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_399","src":"https://i.postimg.cc/64Xwf4CF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFWRVJh-M0JQZl-Fn-IQUAc-XVu-Z3o.jpg"},{"id":"bi_400","src":"https://i.postimg.cc/KRh40RZt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXFYYlphb-Eo4RUNr-IQUAc-XVu-Z3o.png"},{"id":"bi_401","src":"https://i.postimg.cc/zHFNtDjq/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXgx-RVJh-M0p-Wa-Gcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_402","src":"https://i.postimg.cc/qNjRBw2q/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXgz-Ylphckh-Kanln-IQUAc-XVu-Z3o.png"},{"id":"bi_403","src":"https://i.postimg.cc/0K0vW5fs/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXh-GRVJh-Kmh-Cb-Gcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_404","src":"https://i.postimg.cc/XrQJNL9j/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXh-IYlphdn-BMbk-Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_405","src":"https://i.postimg.cc/DSyvNGR2/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXhr-VDlhbn-RLZ2d-ZIQUAc-XVu-Z3o.jpg"},{"id":"bi_406","src":"https://i.postimg.cc/8fmGKkHN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXhs-RVJh-MHdza-Wcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_407","src":"https://i.postimg.cc/LJNX4Djs/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXhu-Ylphajk2a3ln-IQUAc-XVu-Z3o.jpg"},{"id":"bi_408","src":"https://i.postimg.cc/3kKNHV4c/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXIz-Ylphdn-ZYKnln-IQUAc-XVu-Z3o.png"},{"id":"bi_409","src":"https://i.postimg.cc/nXHrtgjd/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXJYYlphcz-Vt-Ql-Nr-IQUAc-XVu-Z3o.png"},{"id":"bi_410","src":"https://i.postimg.cc/GTxR73Qc/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXl-GRVJh-NGd-YZmcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_411","src":"https://i.postimg.cc/pmqTVCKm/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXl-IYlpha1d5a0Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_412","src":"https://i.postimg.cc/GTxR73Qp/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXl-WRVJhend4Zl-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_413","src":"https://i.postimg.cc/vxtyq8z8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXls-RVJh-Ll-Jk-WVEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_414","src":"https://i.postimg.cc/tnjyNnFw/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXMx-RVJhe-W52Kk-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_415","src":"https://i.postimg.cc/Mv0HNqT4/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXNYYlphc-WZl-OFNn-IQUAc-XVu-Z3o.png"},{"id":"bi_416","src":"https://i.postimg.cc/bS9PCYTr/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXox-RVJh-NGFUT3cw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_417","src":"https://i.postimg.cc/3yNwkGZD/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXoz-Ylph-Z3BBZHln-IQUAc-XVu-Z3o.jpg"},{"id":"bi_418","src":"https://i.postimg.cc/sMwXfm5h/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXp-IYlpha05m-Znln-IQUAc-XVu-Z3o.png"},{"id":"bi_419","src":"https://i.postimg.cc/4HQGL45x/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXp-WRVJh-Mkdx-VHcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_420","src":"https://i.postimg.cc/qtq7NKGK/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXp-YYlphanp-BZmln-IQUAc-XVu-Z3o.jpg"},{"id":"bi_421","src":"https://i.postimg.cc/BPB3YZgt/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXps-RVJheklm-Ul-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_422","src":"https://i.postimg.cc/q6T0x68V/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXQx-RVJh-Nk5v-Nl-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_423","src":"https://i.postimg.cc/mPbkGJz8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXQz-Ylphamp-Xek-Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_424","src":"https://i.postimg.cc/Yv97RHm4/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXRac1Nh-N3Zh-UXl-VIQUAc-XVu-Z3o.jpg"},{"id":"bi_425","src":"https://i.postimg.cc/Fk4mVkjX/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXRGRVJhe-XJILk-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_426","src":"https://i.postimg.cc/tnjyNnh0/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXRs-RVJh-MTFWNncw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_427","src":"https://i.postimg.cc/MfSxmfy8/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXRWRVJh-NDkq-OWcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_428","src":"https://i.postimg.cc/9whVYwGh/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXUx-RVJh-Kktkek-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_429","src":"https://i.postimg.cc/D4TFP4qF/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXVGRVJhek-Rk-NWcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_430","src":"https://i.postimg.cc/9DW0jKwz/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXVIYlph-Z2wq-Ml-Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_431","src":"https://i.postimg.cc/RJB9LJcm/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXVs-RVJh-Ml-JJNEEw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_432","src":"https://i.postimg.cc/V081W0jz/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXVWRVJh-Lkl-QMmcw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_433","src":"https://i.postimg.cc/ctSZBtQL/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXYx-RVJh-OWd-Nc1Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_434","src":"https://i.postimg.cc/bSh89SQN/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXZGRVJh-Mnl-Md2cw-IQUAc-XVu-Z3o.jpg"},{"id":"bi_435","src":"https://i.postimg.cc/QFXCrwKC/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXZIYlpha254dl-Nn-IQUAc-XVu-Z3o.png"},{"id":"bi_436","src":"https://i.postimg.cc/WdX3p80s/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXZu-Ylphb-WRPc2ln-IQUAc-XVu-Z3o.png"},{"id":"bi_437","src":"https://i.postimg.cc/K3DbqcNb/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXZWRVJh-OE5kdl-Ew-IQUAc-XVu-Z3o.jpg"},{"id":"bi_438","src":"https://i.postimg.cc/w16MdZRj/NR8AVj-Vi-Q2d-Be-E1USTJPVGd3TURJMXZYYlphan-Nkdk-Nn-IQUAc-XVu-Z3o.png"}];
    const builtinMemes = ref(_BUILTIN_URLS);
    const _builtinMemesLazy = () => builtinMemes.value;
    const _builtinTryFill = () => {};   // 兼容旧调用点：直链方案无需补读
    const _memeBuiltinRatioOf = _cfg => {
      const _r = (_cfg && _cfg.memeBuiltinRatio != null) ? Number(_cfg.memeBuiltinRatio) : 50;
      return isFinite(_r) ? Math.max(0, Math.min(100, _r)) : 50;
    };
    // 按本会话的内置占比，决定这次表情包从「内置」还是「自定义」池里抽
    const _memePoolFor = (_cfg, _custom) => {
      let _b = _builtinMemesLazy();
      const _sdel = (_cfg && Array.isArray(_cfg.deletedBuiltin)) ? _cfg.deletedBuiltin : [];
      const _mdel = (Array.isArray(_0x2414f4.deletedBuiltinMine)) ? _0x2414f4.deletedBuiltinMine : [];
      if (_sdel.length || _mdel.length) {
        const _gone = new Set(_sdel.concat(_mdel));
        _b = _b.filter(_m => !_gone.has(_m.id));
      }
      const _c = Array.isArray(_custom) ? _custom : [];
      if (!_b.length) return _c;
      if (!_c.length) return _b;
      return (Math.random() * 100 < _memeBuiltinRatioOf(_cfg)) ? _b : _c;
    };
    const _0x5c9621 = ref(false);
    const memeHintOpen = ref(false);
    const _0x4e52a3 = ref("mine");
    const _0x1cd61f = ref(false);
    const _0x235699 = ref([]);
    const _0xd27f0 = ref(false);
    const _0x13e24c = ref([]);
    const _0x132f4c = computed(() => {
      const _0x371900 = _0x4093ab.value;
      if (!_0x371900) {
        return [];
      }
      if (!_0x371900.config.contactMemes) {
        _0x371900.config.contactMemes = [];
      }
      return _0x371900.config.contactMemes;
    });
    // v1.0.203 表情包来源分组（自定义/内置）与占比齿轮
    const memeSrcTab = ref("custom");
    const memeRatioPanel = ref(false);
    const memeBuiltinRatioCur = ref(50);
    const memeSrcList = computed(() => {
      if (memeSrcTab.value === "builtin") {
        const _del = _builtinDelList();
        if (!_del.length) return builtinMemes.value;
        const _gone = new Set(_del);
        return builtinMemes.value.filter(_m => !_gone.has(_m.id));
      }
      if (_0x4e52a3.value === "mine") return _0x54c472.value;
      return _0x132f4c.value;
    });
    const openMemeRatioPanel = () => {
      const _c = _0x4093ab.value;
      memeBuiltinRatioCur.value = _memeBuiltinRatioOf(_c && _c.config);
      memeRatioPanel.value = true;
    };
    const onMemeRatioInput = () => {
      const _c = _0x4093ab.value;
      if (!_c) return;
      if (!_c.config) _c.config = {};
      _c.config.memeBuiltinRatio = Math.max(0, Math.min(100, Number(memeBuiltinRatioCur.value) || 0));
      try { _0x3104df(); } catch (_e) {}
    };
    // ── 内置表情包删除（v1.0.203）──
    // 作用域：我的表情包→内置=全 App 同步（存 globalConfig）；对方/群聊→内置=每会话独立（存 config）
    const builtinManage = ref(false);
    const builtinSelected = ref([]);
    const builtinRestoreOpen = ref(false);
    const _builtinDelList = () => {
      if (_0x4e52a3.value === "mine") {
        if (!Array.isArray(_0x2414f4.deletedBuiltinMine)) _0x2414f4.deletedBuiltinMine = [];
        return _0x2414f4.deletedBuiltinMine;
      }
      const _c = _0x4093ab.value;
      if (!_c) return [];
      if (!_c.config) _c.config = {};
      if (!Array.isArray(_c.config.deletedBuiltin)) _c.config.deletedBuiltin = [];
      return _c.config.deletedBuiltin;
    };
    const builtinRestoreList = computed(() => {
      const _del = _builtinDelList();
      if (!_del.length) return [];
      const _gone = new Set(_del);
      return builtinMemes.value.filter(_m => _gone.has(_m.id));
    });
    const _builtinSaveNow = () => {
      try { _0x2d4a92(); } catch (_e) { try { _0x3104df(); } catch (_e2) {} }
    };
    const toggleBuiltinSelect = _id => {
      const _i = builtinSelected.value.indexOf(_id);
      if (_i >= 0) builtinSelected.value.splice(_i, 1);
      else builtinSelected.value.push(_id);
    };
    const toggleSelectAllBuiltin = () => {
      const _ids = memeSrcList.value.map(_m => _m.id);
      builtinSelected.value = (builtinSelected.value.length === _ids.length) ? [] : _ids.slice();
    };
    const deleteSelectedBuiltin = () => {
      const _ids = builtinSelected.value.slice();
      if (!_ids.length) return;
      const _del = _builtinDelList();
      const _gone = new Set(_del);
      _ids.forEach(_id => _gone.add(_id));
      const _arr = Array.from(_gone);
      if (_0x4e52a3.value === "mine") _0x2414f4.deletedBuiltinMine = _arr;
      else { const _c = _0x4093ab.value; if (_c && _c.config) _c.config.deletedBuiltin = _arr; }
      builtinSelected.value = [];
      builtinManage.value = false;
      _builtinSaveNow();
    };
    const openBuiltinRestore = () => { builtinRestoreOpen.value = true; };
    const restoreBuiltinOne = _id => {
      const _del = _builtinDelList();
      const _i = _del.indexOf(_id);
      if (_i >= 0) _del.splice(_i, 1);
      _builtinSaveNow();
    };
    const restoreBuiltinAll = () => {
      if (_0x4e52a3.value === "mine") _0x2414f4.deletedBuiltinMine = [];
      else { const _c = _0x4093ab.value; if (_c && _c.config) _c.config.deletedBuiltin = []; }
      _builtinSaveNow();
    };
    const _0x528b35 = () => {
      _builtinTryFill();
      _0x4e52a3.value = "mine";
      _0x1cd61f.value = false;
      _0x235699.value = [];
      _0xd27f0.value = false;
      _0x13e24c.value = [];
      _0x5c9621.value = true;
      _memeThumbBackfill();
    };
    // 点击聊天区域/外部收起聊天页的所有面板（加号、表情包、拍一拍）
    const closeAllChatPanels = () => {
      _0x27a814.value = false;
      _0x5c9621.value = false;
      _0xb19897.value = false;
    };
    // ══════════════════ 通话功能（语音 / 视频） ══════════════════
    //  设计说明：
    //    · 通话内容采用「字幕式」：对方说的每一句都以一条一条的文字 / 表情排出来，
    //      自己发的靠右，对方（群聊里是各个成员，带头像和昵称）靠左；
    //    · 录音按钮是「点一下开始、再点一下结束」，不做语音识别，
    //      但会把真实声音录下来，自己发的语音条点一下就能听；
    //    · 对方的回复完全复用聊天里已有的资源和设置：
    //      私人字卡库 / 群聊公共字卡库 / 表情包，条数、回复延迟、公私库比例、
    //      表情包比例都严格按该联系人或群聊的设置执行；已停用的字卡分组一律不参与抽取；
    //    · 挂断后会在聊天里留一条「气泡式」通话记录（按对方方向发出）；
    //    · 支持收起成小窗（悬浮在所有页面之上、可拖动、点一下回全屏）。
    /* 通话小窗轮换（v1.0.133）：电话图标 ↔ 头像，每 3 秒切一次；
       私聊只有对方头像，群聊是正在通话的成员头像（joined 天然不含我自己）。 */
    const callMiniAvatarOn = ref(false);
    const callMiniAvatarIdx = ref(0);
    let _callMiniTick = 0;
    // 小窗收起时的「低开销」渲染：时间与头像轮换直接写 DOM，不再每秒触发整页重渲染
    const callMiniRef = ref(null);
    const callMiniPhoneRef = ref(null);
    const callMiniAvRef = ref(null);
    const callMiniAvImgRef = ref(null);
    const callMiniAvSpanRef = ref(null);
    const callMiniTimeRef = ref(null);
    let _miniDomShowFace = false;
    let _miniDomFaceIdx = 0;
    const _callUi = reactive({
      open: false,
      min: false,
      minX: null,
      minY: null,
      kind: "voice",
      state: "idle",
      peerId: "",
      peerName: "",
      peerFace: "",
      isGroup: false,
      statusText: "",
      elapsed: 0,
      startedAt: 0,
      stream: [],
      muted: false,
      speaker: true,
      camOn: false,
      camFacing: "user",
      recOn: false,
      recSec: 0,
      draft: "",
      ringLeft: 0,
      joined: [],
      outByMe: true,
      selfBig: false,
      selfX: 0,
      selfY: 0,
      bgBlur: true,
      pending: null,
      membersOpen: false,
      rejected: [],
      inviteIds: [],
      mutedIds: [],
      speakingId: "",
      filterId: "",
      hangConfirm: false,
      hint: "",
      sheet: false,
      typing: false
    });
    const _CALL_ALIVE = "an_call_alive";
    const _callClearAlive = () => {
      try { localStorage.removeItem(_CALL_ALIVE); } catch (_e) {}
    };
    const _callAlive = () => _callUi.open && !!_callUi.peerId &&
      (_callUi.state === "active" || _callUi.state === "outgoing" || _callUi.state === "incoming");
    const _callSaveAlive = () => {
      try {
        if (!_callAlive()) { return; }
        const _sm = (_callUi.stream || []).slice(-40)
          .filter(_m => _m && (_m.kind === "text" || _m.from === "sys"))
          .map(_m => {
            const _o = { from: _m.from, kind: _m.kind, body: String(_m.body || "").slice(0, 300), ts: _m.ts || Date.now() };
            // 撤回提示把原文一并带上，后台恢复后点「查看」还能看到撤回前的内容
            if (_m.originalBody) { _o.originalBody = String(_m.originalBody).slice(0, 300); }
            if (_m.originalKind) { _o.originalKind = _m.originalKind; }
            if (_m.originalImg) { _o.originalImg = String(_m.originalImg).slice(0, 120000); }
            if (Array.isArray(_m.originalParts)) { _o.originalParts = _m.originalParts; }
            return _o;
          });
        localStorage.setItem(_CALL_ALIVE, JSON.stringify({
          peerId: _callUi.peerId, kind: _callUi.kind, state: _callUi.state,
          isGroup: !!_callUi.isGroup, outByMe: !!_callUi.outByMe,
          startedAt: _callUi.startedAt || 0, joined: _callUi.joined || [],
          rejected: _callUi.rejected || [], inviteIds: _callUi.inviteIds || [],
          mutedIds: _callUi.mutedIds || [], stream: _sm, ts: Date.now()
        }));
      } catch (_e) {}
    };
    watch([() => _callUi.open, () => _callUi.state, () => _callUi.peerId, () => _callUi.startedAt], () => {
      if (_callAlive()) { _callSaveAlive(); } else { _callClearAlive(); }
    });
    setInterval(() => { if (_callAlive()) { _callSaveAlive(); } }, 2000);
    try {
      window.addEventListener("pagehide", _callSaveAlive);
      window.addEventListener("beforeunload", _callSaveAlive);
      document.addEventListener("visibilitychange", () => { if (document.hidden) { _callSaveAlive(); } });
    } catch (_e) {}
    const _callStreamEl = ref(null);
    const _callSelfVideo = ref(null);
    const _callBgInput = ref(null);
    let _callClockTimer = null;
    let _callRecTimer = null;
    let _callRingTimer = null;
    let _callPendTimer = null;
    let _callSpeakTimer = null;
    let _callHintTimer = null;
    let _callAtIds = [];
    let _callCamStream = null;
    let _callCamFacing = null;
    let _callRecorder = null;
    let _callRecChunks = [];
    let _callRecStream = null;
    let _callRecStarting = null;
    let _callRecSeq = 0;
    let _callRecUrls = [];
    let _callAudio = null;
    let _miniDrag = null;
    let _selfDrag = null;
    const _callMinW = 128;
    // 语音通话走新皮肤（左上角收起 / 中间一个大头像 / 底部三个大圆键），私聊和群聊一样
    const _callSkin = computed(() => _callUi.kind !== "video");
    // 私聊视频通话：单独一套「微信式」界面（群聊视频通话仍用旧界面）
    const _callV2 = computed(() => _callUi.kind === "video" && !_callUi.isGroup);
    const _callElapsedText = computed(() => {
      const _s = Math.max(0, _callUi.elapsed | 0);
      const _hh = Math.floor(_s / 3600);
      const _mm = Math.floor((_s % 3600) / 60);
      const _ss = _s % 60;
      if (_hh > 0) {
        return _hh + ":" + String(_mm).padStart(2, "0") + ":" + String(_ss).padStart(2, "0");
      }
      return String(_mm).padStart(2, "0") + ":" + String(_ss).padStart(2, "0");
    });
    /* 小窗里可轮换显示的头像：私聊=对方；群聊=已加入通话的成员（不含我）*/
    const callMiniFaces = computed(() => {
      if (!_callUi.isGroup) {
        return _callUi.peerFace || _callUi.peerName
          ? [{ id: _callUi.peerId, name: _callUi.peerName || "", face: _callUi.peerFace || "" }]
          : [];
      }
      return (_callUi.joined || [])
        .map(_id => _0x490961.value.find(_c => _c && _c.id === _id))
        .filter(Boolean)
        .map(_c => ({ id: _c.id, name: _c.name || "", face: _c.face || "" }));
    });
    const callMiniCurFace = computed(() => {
      const _fs = callMiniFaces.value;
      if (!_fs.length) { return null; }
      return _fs[callMiniAvatarIdx.value % _fs.length];
    });
    // ── 小窗直接改 DOM（不经过响应式），避免通话中每秒整页重渲染 ──
    const _callMiniFmtElapsed = _sec => {
      const _s = Math.max(0, _sec | 0);
      const _hh = Math.floor(_s / 3600);
      const _mm = Math.floor((_s % 3600) / 60);
      const _ss = _s % 60;
      if (_hh > 0) { return _hh + ":" + String(_mm).padStart(2, "0") + ":" + String(_ss).padStart(2, "0"); }
      return String(_mm).padStart(2, "0") + ":" + String(_ss).padStart(2, "0");
    };
    const _callMiniDomPaint = () => {
      if (!_callUi.open || !_callUi.min) { return; }
      const _timeEl = callMiniTimeRef.value;
      if (_timeEl && _callUi.state === "active") {
        const _sec = Math.floor((Date.now() - (_callUi.startedAt || Date.now())) / 1000);
        const _txt = _callMiniFmtElapsed(_sec);
        if (_timeEl.textContent !== _txt) { _timeEl.textContent = _txt; }
      }
      const _phone = callMiniPhoneRef.value;
      const _av = callMiniAvRef.value;
      if (!_phone || !_av) { return; }
      const _fs = callMiniFaces.value || [];
      if (!_miniDomShowFace || !_fs.length) {
        _phone.style.display = "";
        _av.style.display = "none";
        return;
      }
      const _f = _fs[_miniDomFaceIdx % _fs.length];
      if (!_f) {
        _phone.style.display = "";
        _av.style.display = "none";
        return;
      }
      try { _av.style.background = (_0x14ced7(_f.name || "") || {}).background || ""; } catch (e) {}
      const _img = callMiniAvImgRef.value;
      const _span = callMiniAvSpanRef.value;
      if (_f.face) {
        if (_img) { try { _img.src = _f.face; } catch (e) {} _img.style.display = ""; }
        if (_span) { _span.style.display = "none"; }
      } else {
        if (_img) { _img.style.display = "none"; }
        if (_span) { _span.style.display = ""; _span.textContent = (_f.name || "?").charAt(0); }
      }
      _phone.style.display = "none";
      _av.style.display = "";
    };
    const _callMiniDomRotate = () => {
      const _fs = callMiniFaces.value || [];
      if (!_fs.length) {
        _miniDomShowFace = false;
        _callMiniDomPaint();
        return;
      }
      _miniDomShowFace = !_miniDomShowFace;
      if (_miniDomShowFace) { _miniDomFaceIdx = (_miniDomFaceIdx + 1) % _fs.length; }
      _callMiniDomPaint();
    };
    // 任何一次整页渲染后，把「小窗时间 / 头像」重新盖回去（渲染前是直接写 DOM 的）
    onUpdated(() => { try { _callMiniDomPaint(); } catch (e) {} });
    const _findPeer = _id => _0x490961.value.find(_c => _c.id === _id) || _0x12a8cd.value.find(_g => _g.id === _id) || null;
    const _callPeerOf = () => {
      const _id = _callUi.peerId;
      if (!_id) {
        return null;
      }
      return _findPeer(_id);
    };
    // 通话页跟随当前会话的气泡皮肤（私聊、群聊都同步）
    const _callBubbleSkin = computed(() => {
      const _p = _callPeerOf();
      return (_p && _p.config && _p.config.bubbleSkin) || "default";
    });
    // 已加入这通通话的人：私聊就是对方本人；群聊只有「加入了的」这几个人会说话
    const _callJoinedMembers = computed(() => {
      if (!_callUi.isGroup) {
        const _p = _callPeerOf();
        return _p && !_p.isGroup ? [_p] : [];
      }
      return (_callUi.joined || []).map(_id => _0x490961.value.find(_c => _c.id === _id)).filter(Boolean);
    });
    const _callMembersOf = () => {
      const _p = _callPeerOf();
      if (!_p) {
        return [];
      }
      const _joined = _callJoinedMembers.value;
      if (_joined.length) {
        return _joined;
      }
      if (_p.isGroup) {
        return (_p.memberIds || []).map(_id => _0x490961.value.find(_c => _c.id === _id)).filter(Boolean);
      }
      return [_p];
    };
    // 群里「全部」成员（含拒接的和还没进来的），用于成员面板
    const _callMembersAllOf = () => {
      const _p = _callPeerOf();
      if (!_p) {
        return [];
      }
      if (!_p.isGroup) {
        return [_p];
      }
      return (_p.memberIds || []).map(_id => _0x490961.value.find(_c => _c.id === _id)).filter(Boolean);
    };
    // ── 成员面板：谁已加入 / 谁拒接了 / 谁被静音 / 谁正在说话 / 正在看谁 ──
    const _callPanelMembers = computed(() => {
      const _joined = _callUi.joined || [];
      const _rej = _callUi.rejected || [];
      const _muted = _callUi.mutedIds || [];
      return _callMembersAllOf().map(_m => ({
        id: _m.id,
        name: _m.name,
        face: _m.face || "",
        joined: _joined.indexOf(_m.id) >= 0,
        rejected: _rej.indexOf(_m.id) >= 0,
        muted: _muted.indexOf(_m.id) >= 0,
        speaking: _callUi.speakingId === _m.id,
        filtering: _callUi.filterId === _m.id
      }));
    });
    // ── 通话流筛选：只看某个人的发言（自己发的一直留着，方便对上下文）──
    const _callStreamView = computed(() => {
      const _f = _callUi.filterId;
      if (!_f) {
        return _callUi.stream;
      }
      return _callUi.stream.filter(_e => _e.from === "me" || _e.uid === _f);
    });
    const _callFilterName = computed(() => {
      const _f = _callUi.filterId;
      if (!_f) {
        return "";
      }
      const _m = _0x490961.value.find(_c => _c.id === _f);
      return _m ? _m.name : "";
    });
    // 谁在说话：某个人刚发完一条，头像 / 气泡 / 面板里都亮一下，2.6 秒后自动灭
    const _callSpeak = _id => {
      _callUi.speakingId = _id || "";
      if (_callSpeakTimer) {
        clearTimeout(_callSpeakTimer);
        _callSpeakTimer = null;
      }
      if (_id) {
        _callSpeakTimer = setTimeout(() => {
          if (_callUi.speakingId === _id) {
            _callUi.speakingId = "";
          }
        }, 2600);
      }
    };
    const _callClearAt = () => {
      _callAtIds.forEach(_id => {
        try { _clearAt(_id); } catch (_e) {}
      });
      _callAtIds = [];
    };
    // 放掉麦克风：录完、重录、挂断都必须真的把话筒还回去，不能一直占着
    const _callRecRelease = () => {
      if (_callRecStream) {
        try { _callRecStream.getTracks().forEach(_t => { try { _t.stop(); } catch (_e) {} }); } catch (_e) {}
        _callRecStream = null;
      }
    };
    const _callStopRec = () => {
      _callRecSeq += 1;
      if (_callRecTimer) { clearInterval(_callRecTimer); _callRecTimer = null; }
      if (_callRecorder) {
        try { _callRecorder.stop(); } catch (_e) {}
        _callRecorder = null;
      }
      _callRecRelease();
      _callRecChunks = [];
    };
    const _callStopTimers = () => {
      _callClearAt();
      if (_callClockTimer) { clearInterval(_callClockTimer); _callClockTimer = null; }
      if (_callRingTimer) { clearInterval(_callRingTimer); _callRingTimer = null; }
      _callStopRec();
      if (_callSpeakTimer) { clearTimeout(_callSpeakTimer); _callSpeakTimer = null; }
      if (_callHintTimer) { clearTimeout(_callHintTimer); _callHintTimer = null; }
      _callUi.speakingId = "";
      _callUi.hint = "";
      _callUi.recOn = false;
      _callUi.recSec = 0;
    };
    const _callReleaseAudios = () => {
      _callRecUrls.forEach(_u => {
        try { URL.revokeObjectURL(_u); } catch (_e) {}
      });
      _callRecUrls = [];
      if (_callAudio) {
        try { _callAudio.pause(); } catch (_e) {}
        _callAudio = null;
      }
    };
    const _callStopCam = () => {
      if (_callCamStream) {
        try { _callCamStream.getTracks().forEach(_t => { try { _t.stop(); } catch (_e) {} }); } catch (_e) {}
        _callCamStream = null;
      }
      _callCamFacing = null;
      if (_callSelfVideo.value) {
        try { _callSelfVideo.value.srcObject = null; } catch (_e) {}
      }
    };
    // ── 取摄像头：先按「精确前置 / 后置」要；设备不认就退成普通前置 / 后置；再不行就退成「随便给一个」──
    const _callGetCam = async _facing => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("no-camera-api");
      }
      const _want = _facing === "environment" ? "environment" : "user";
      const _trials = [{
        video: { facingMode: { exact: _want } },
        audio: false
      }, {
        video: { facingMode: _want },
        audio: false
      }, {
        video: true,
        audio: false
      }];
      let _last = null;
      for (let _i = 0; _i < _trials.length; _i++) {
        try {
          return await navigator.mediaDevices.getUserMedia(_trials[_i]);
        } catch (_e) {
          _last = _e;
        }
      }
      throw _last || new Error("camera-failed");
    };
    const _callSyncCam = async () => {
      if (!_callUi.open || _callUi.kind !== "video" || !_callUi.camOn) {
        _callStopCam();
        return;
      }
      const _facing = _callUi.camFacing === "environment" ? "environment" : "user";
      try {
        if (!_callCamStream || _callCamFacing !== _facing) {
          // 换镜头必须先彻底停掉上一路视频轨再重新取流，否则有些手机上拿到的还是原来那个镜头
          _callStopCam();
          _callCamStream = await _callGetCam(_facing);
          _callCamFacing = _facing;
        }
        await nextTick();
        if (_callSelfVideo.value) {
          try {
            _callSelfVideo.value.srcObject = _callCamStream;
            await _callSelfVideo.value.play();
          } catch (_e) {}
        }
      } catch (_e) {
        _callUi.camOn = false;
        _callStopCam();
        _callHint("📷 没拿到摄像头，画面先关掉了，通话不受影响");
      }
    };
    // ── 通话页里的一条轻提示：在画面顶部浮一小条，1.8 秒自己消失 ──
    //    通话是全屏的，设置页那种「操作记录」在这里看不见，所以通话中的提示都走这里
    const _callHint = _t => {
      _callUi.hint = _t || "";
      if (_callHintTimer) {
        clearTimeout(_callHintTimer);
        _callHintTimer = null;
      }
      if (_t) {
        _callHintTimer = setTimeout(() => {
          if (_callUi.hint === _t) {
            _callUi.hint = "";
          }
        }, 1800);
      }
    };
    const _callPush = _e => {
      const _item = Object.assign({
        id: "cs_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        ts: Date.now()
      }, _e);
      _callUi.stream.push(_item);
      if (_callUi.stream.length > 400) {
        _callUi.stream.splice(0, _callUi.stream.length - 400);
      }
      // 通话里的发言实时续接进这个私聊 / 群聊的聊天记录（开关关掉就不同步）
      if (_item.from !== "sys" && _callUi.state === "active") {
        try { _callSyncOne(_item); } catch (e) {}
      }
      return _item;
    };
    // 通话里撤回消息时，把原文一并存进撤回提示：点「查看」还能看到撤回前的内容
    // 表情包存图（点开看大图），文字存原文，语音 / 红包 / 转账给个占位说明
    const _callRecallOrig = _e => {
      const _o = {};
      if (!_e) { return _o; }
      const _k = _e.kind;
      if (_k === "meme" || _k === "image") {
        _o.originalBody = "[表情包]";
        _o.originalKind = "image";
        _o.originalImg = String(_e.src || _e.body || "");
      } else if (_k === "voice") {
        _o.originalBody = "[语音] " + (_e.dur || 1) + "″";
      } else if (_k === "hongbao") {
        _o.originalBody = "[红包]";
      } else if (_k === "transfer") {
        _o.originalBody = "[转账]";
      } else {
        _o.originalBody = String(_e.body || "");
        if (Array.isArray(_e.parts) && _e.parts.length) { _o.originalParts = _e.parts; }
      }
      return _o;
    };
    // ── 对方（群聊里是各成员）的一轮回复 ──
    //    _roundCount 传 1 表示「刚接通的第一句」；不传则按该会话设置的条数区间随机
    const _callReplyRound = _roundCount => {
      const _p = _callPeerOf();
      if (!_p) {
        return;
      }
      if (!_callUi.open || _callUi.state !== "active") {
        return;
      }
      const _cfg = _p.config || {};
      const _members = _callMembersOf();
      if (!_members.length) {
        return;
      }
      const _min = Math.max(1, _0x523508(_cfg.replyCountMin, 1));
      const _max = Math.max(_min, _0x523508(_cfg.replyCountMax, 1));
      const _n = _roundCount ? Math.max(1, _roundCount | 0) : (Math.floor(Math.random() * (_max - _min + 1)) + _min);
      const _pubLists = _cardListsOf(_p);
      const _pubKey = "call:" + _p.id + ":pub";
      const _memeKey = "callmeme:" + _p.id;
      const _pubMemes = (_p.config && _p.config.contactMemes) || [];
      const _muteList = _callUi.mutedIds || [];
      const _order = _secureShuffle(_members.slice()).filter(_m => _muteList.indexOf(_m.id) < 0);
      if (!_order.length) {
        return;
      }
      const _picked = [];
      for (let _i = 0; _i < _n; _i++) {
        const _spk = _order[_i % _order.length];
        const _name = _spk.name;
        const _face = _spk.face || "";
        const _memMemes = (_spk.config && _spk.config.contactMemes) || [];
        const _allMemes = _memePoolFor(_p && _p.config, _pubMemes.concat(_memMemes));
        if (_allMemes.length && _ratioHit(_p, "meme", _cfg.memeRatio, 30)) {
          const _mo = _drawOne(_memeKey, [_allMemes]);
          if (_mo && _mo.src) {
            _picked.push({ from: "them", kind: "meme", src: _mo.src, name: _name, face: _face, uid: _spk.id });
            continue;
          }
        }
        const _memLists = _cardListsOf(_spk);
        let _lists = [];
        let _key = "";
        if (_pubLists.length && _memLists.length) {
          if (_ratioHit(_p, "cardpool", _cfg.groupCardPublicRate, 50)) {
            _lists = _pubLists;
            _key = _pubKey;
          } else {
            _lists = _memLists;
            _key = "call:" + _p.id + ":mem:" + _spk.id;
          }
        } else if (_pubLists.length) {
          _lists = _pubLists;
          _key = _pubKey;
        } else if (_memLists.length) {
          _lists = _memLists;
          _key = "call:" + _p.id + ":mem:" + _spk.id;
        }
        if (!_lists.length) {
          _picked.push({ from: "them", kind: "text", body: "……", name: _name, face: _face, uid: _spk.id });
          continue;
        }
        if (_cfg.combineCards && _hit(_cfg.combineCardsRate, 50)) {
          const _lo = Math.max(2, _0x523508(_cfg.combineCardsMin, 2));
          const _hi = Math.max(_lo, _0x523508(_cfg.combineCardsMax, 4));
          const _cnt = Math.floor(Math.random() * (_hi - _lo + 1)) + _lo;
          const _czp = _drawPick(_key, _lists, _cnt);
          const _join = _czp.join("，");
          _picked.push({ from: "them", kind: "text", body: _join || "……", name: _name, face: _face, uid: _spk.id, parts: _czp });
        } else {
          const _one = _drawOne(_key, _lists);
          _picked.push({ from: "them", kind: "text", body: _one == null ? "……" : _one, name: _name, face: _face, uid: _spk.id });
        }
      }
      // 严格按该会话设置的「回复延迟」逐个到达（第一条走延迟区间，后续小间隔跟进）
      let _acc = _lagRange(_cfg);
      _picked.forEach((_e, _i) => {
        if (_i > 0) {
          _acc += 400 + Math.floor(Math.random() * 1400);
        }
        const _atId = _atTime(async () => {
          if (!_callUi.open || _callUi.state !== "active") {
            return;
          }
          // 排队期间这个人被静音了 → 这一句也直接作废（静音 = 从他静音那一刻起不再说话）
          if (_e.uid && (_callUi.mutedIds || []).indexOf(_e.uid) >= 0) {
            return;
          }
          const _cf = _p.config || {};
          // 引用：概率跟着这个私聊 / 群聊的聊天设置走
          let _qt = null;
          const _qOn = _p.isGroup ? (_cf.groupQuoteEnabled && _hit(_cf.groupQuoteRate, 30)) : _hit(_cf.quoteRate, 0);
          if (_qOn) {
            const _cand = _callUi.stream.filter(_x => _x && _x.from === "me" && _x.kind !== "hongbao");
            if (_cand.length) { _qt = _cand[Math.floor(Math.random() * _cand.length)]; }
          }
          // @ 我（只有群聊有这项设置）
          let _body = _e.body;
          if (_p.isGroup && _cf.groupAtEnabled && _hit(_cf.groupAtRate, 30)) {
            _body = "@" + _0x2c9b17.name + " " + _body;
          }
          const _base = { name: _e.name, face: _e.face, uid: _e.uid };
          if (_qt) {
            _base.quoteId = _qt.id;
            _base.quoteBody = _qt.kind === "meme" ? "[表情包]" : (_qt.kind === "voice" ? ("[语音] " + (_qt.dur || 1) + "″") : String(_qt.body || "").slice(0, 60));
            _base.quoteSender = _0x2c9b17.name;
          }
          let _pushed = null;
          if (_e.kind === "meme") {
            let _thumb = _e.src;
            try { _thumb = (await _0x357ae1(_e.src, 160)) || _e.src; } catch (_err) {}
            _pushed = _callPush(Object.assign({ from: "them", kind: "meme", src: _thumb }, _base));
          } else {
            _pushed = _callPush(Object.assign({ from: "them", kind: "text", body: _body }, _base));
          }
          // 撤回：概率同样跟着设置走，过几秒把这条换成提示
          const _rcOn = _p.isGroup ? (_cf.groupRecallEnabled && _hit(_cf.groupRecallRate, 20)) : (_cf.recallEnabled && _hit(_cf.recallRate, 0));
          if (_rcOn && _pushed) {
            const _who = _e.name || _callUi.peerName;
            setTimeout(() => {
              const _i2 = _callUi.stream.findIndex(_x => _x.id === _pushed.id);
              if (_i2 < 0) { return; }
              _callUi.stream.splice(_i2, 1, Object.assign({ id: _pushed.id + "_recall", from: "sys", body: _who + " 撤回了一条消息", ts: Date.now() }, _callRecallOrig(_pushed)));
              const _cc = _callChatOf();
              if (_cc) {
                const _k2 = (_cc.messages || []).findIndex(_x => _x && _x.id === "cc_" + _pushed.id);
                if (_k2 >= 0) {
                  _cc.messages.splice(_k2, 1, Object.assign({ id: "cc_" + _pushed.id, from: "system", kind: "text", body: _who + " 撤回了一条消息", ts: Date.now() }, _callRecallOrig(_pushed)));
                }
              }
              try { _0x3104df(); } catch (e2) {}
            }, 2600 + Math.floor(Math.random() * 2400));
          }
          _callSpeak(_e.uid);
        }, _acc);
        _callAtIds.push(_atId);
      });
      // 对方偶尔主动发个红包，概率同样跟着私聊 / 群聊的红包设置走
      const _hbCfg = _p.config || {};
      let _hbRate = 0;
      if (_p.isGroup) {
        if (_hbCfg.hbGroupEnabled) { _hbRate = Number(_hbCfg.hbGroupRate || 0); }
      } else if (_hbCfg.hbProactive) {
        _hbRate = Number(_hbCfg.hbProactiveRate || 0);
      }
      if (_hbRate > 0 && _ratioHit(_p, "hb_call", _hbRate, 0)) {
        const _hbWho = _order[Math.floor(Math.random() * _order.length)];
        const _hbAmt = Math.round((5 + Math.random() * 95) * 100) / 100;
        const _hbAt = _atTime(() => {
          if (!_callUi.open || _callUi.state !== "active") { return; }
          if ((_callUi.mutedIds || []).indexOf(_hbWho.id) >= 0) { return; }
          let _hm = null;
          if (_p.isGroup) {
            const _cnt = Math.max(1, Math.min(3, (_callMembersOf() || []).length || 1));
            _hm = { id: _mkMid("hbm"), from: "them", kind: "hongbao", isGroup: true, totalAmount: _hbAmt, totalCount: _cnt, packets: _0x2a6a8c(_hbAmt, _cnt), grabs: [], targetIds: null, remark: null, ts: Date.now(), state: "sent", returned: false, expireAt: Date.now() + 86400000, senderId: _hbWho.id, senderName: _hbWho.name, name: _hbWho.name, uid: _hbWho.id, face: _hbWho.face || "" };
          } else {
            _hm = { id: _mkMid("hbm"), from: "them", kind: "hongbao", isGroup: false, amount: _hbAmt, remark: null, ts: Date.now(), state: "sent", received: false, returned: false, expireAt: Date.now() + 86400000, senderId: _hbWho.id, senderName: _hbWho.name, name: _hbWho.name, uid: _hbWho.id, face: _hbWho.face || "" };
          }
          (_p.messages || []).push(_hm);
          _callUi.stream.push(_hm);
          _callSpeak(_hbWho.id);
        }, _lagRange(_cfg) + 900);
        _callAtIds.push(_hbAt);
      }
    };
    // ── v1.0.110 对方主动挂断（只作用于私聊，群聊一概不碰）──
    //    接通后前 40 秒不会挂；之后每 45 秒一次机会，每次按压得很低的真实概率掷一次
    const _callPeerHangTick = () => {
      if (!_callUi.open || _callUi.state !== "active" || _callUi.isGroup) { return; }
      const _hp = _callPeerOf();
      if (!_hp || _hp.isGroup) { return; }
      const _hcfg = _hp.config || {};
      if (!_hcfg.callPeerHang) { return; }
      const _hel = Math.floor((Date.now() - (_callUi.startedAt || Date.now())) / 1000);
      if (_hel < 40) { return; }
      const _hnow = Date.now();
      if (_hnow < (Number(_callUi.peerHangNext) || 0)) { return; }
      _callUi.peerHangNext = _hnow + 45000;
      const _hpct = _callHangPct(_hcfg);
      if (_hpct <= 0) { return; }
      if (Math.random() * 100 >= _hpct) { return; }
      _callPeerHangUp();
    };
    const _callPeerHangUp = () => {
      if (!_callUi.open || _callUi.state !== "active") { return; }
      try { _callWriteLog("ended", { byMe: false, note: "对方已挂断" }); } catch (e) {}
      _callClearPend();
      _callStopTimers();
      _callStopCam();
      _callUi.membersOpen = false;
      _callUi.hangConfirm = false;
      _callUi.filterId = "";
      _callUi.min = false;
      _callClearAlive();
      _callUi.state = "ended";
      _callUi.statusText = "对方已挂断";
      try { _callPush({ from: "sys", body: "对方已挂断" }); } catch (e) {}
      const _hatId = _atTime(() => { if (_callUi.state === "ended") { _callUi.open = false; } }, 1400);
      _callAtIds.push(_hatId);
    };
    const _callStartClock = () => {
      if (_callClockTimer) {
        clearInterval(_callClockTimer);
      }
      _callClockTimer = setInterval(() => {
        if (!_callUi.open || _callUi.state !== "active") {
          return;
        }
        const _elapsedSec = Math.floor((Date.now() - (_callUi.startedAt || Date.now())) / 1000);
        /* 每 3 秒在小窗里切一次：图标 ↔ 头像；头像之间也轮流 */
        _callMiniTick++;
        if (_callUi.min) {
          // 收起成小窗时：时间 / 头像都直接改 DOM，避免每秒触发整页重新渲染（聊天切换会明显卡）
          if (_callMiniTick >= 3) {
            _callMiniTick = 0;
            _callMiniDomRotate();
          } else {
            _callMiniDomPaint();
          }
        } else {
          _callUi.elapsed = _elapsedSec;
          if (_callMiniTick >= 3) {
            _callMiniTick = 0;
            if (callMiniAvatarOn.value) {
              callMiniAvatarIdx.value++;
              if (callMiniFaces.value.length <= 1) { callMiniAvatarOn.value = false; }
            } else {
              if (callMiniFaces.value.length) { callMiniAvatarOn.value = true; }
            }
          }
        }
        try { _callPeerHangTick(); } catch (e) {}
      }, 1000);
    };
    const _callGreet = () => {
      const _atId = _atTime(() => {
        _callReplyRound(1);
      }, 700 + Math.floor(Math.random() * 1300));
      _callAtIds.push(_atId);
    };
    // ── 未接来电：谁打的，就由谁在聊天里发一条「未接来电」──
    //    对方主动打来我没接 → 对方发；我打出去没人接 → 我发；
    //    群聊里是哪个成员打的，就由那个成员发（群来电时随机定一个发起人）
    const _callPickCaller = _p => {
      if (!_p || !_p.isGroup) {
        return null;
      }
      const _ms = (_p.memberIds || []).map(_id => _0x490961.value.find(_c => _c.id === _id)).filter(Boolean);
      if (!_ms.length) {
        return null;
      }
      const _m = _ms[Math.floor(Math.random() * _ms.length)];
      return { id: _m.id, name: _m.name, face: _m.face || "" };
    };
    const _callMissedMsg = (_p, _byMe, _caller, _kind2) => {
      if (!_p) {
        return;
      }
      const _c = _caller || _callUi.caller || null;
      const _isGrp = !!_p.isGroup;
      const _sName = _byMe ? "" : (_isGrp ? ((_c && _c.name) || _p.name) : _p.name);
      const _sId = _byMe ? "" : (_isGrp ? ((_c && _c.id) || "") : _p.id);
      const _ck = _kind2 || _callUi.kind || "voice";
      try {
        _p.messages.push({
          id: _mkMid("miss"),
          from: _byMe ? "me" : "them",
          senderName: _sName,
          senderId: _sId,
          kind: "text",
          body: "未接来电",
          missed: true,
          callKind: _ck === "video" ? "video" : "voice",
          ts: Date.now(),
          state: "sent"
        });
        _p.sessionDeleted = false;
        try { _0x3104df(); } catch (_e2) {}
      } catch (_e) {}
    };
    // ── 通话前确认权限：系统会弹「是否允许使用麦克风 / 摄像头」，点允许就好 ──
    //    已经授权过的不再打扰；语音只问麦克风，视频 / 群聊再问摄像头
    const _callAskPerms = async _kindArg => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return;
      }
      const _k = _kindArg || _callUi.kind;
      // 按「实际通话类型」确认权限：语音只问麦克风；视频才问麦克风 + 摄像头。
      // 群聊语音 / 视频合一（摄像头开着才是视频），所以群聊按 camOn 判断。
      const _needCam = _callUi.isGroup ? !!_callUi.camOn : (_k === "video");
      try {
        const _micOk = window.__anEnsureMicPerm ? await window.__anEnsureMicPerm() : true;
        if (_micOk === false) {
          try { _callHint("麦克风权限没打开：请在手机设置里允许本应用使用麦克风"); } catch (_e) {}
        }
      } catch (_e) {}
      if (_needCam) {
        try {
          const _camOk = window.__anEnsureCamPerm ? await window.__anEnsureCamPerm() : true;
          if (_camOk === false) {
            try { _callHint("摄像头权限没打开：请在手机设置里允许本应用使用摄像头"); } catch (_e) {}
          }
        } catch (_e) {}
      }
    };
    // ── 挂断后在聊天里写一条「气泡式」通话记录 ──
    //    方向按对方来：对方拒接 / 对方没接 → 从对方那侧发出；我拒接 / 我取消 → 从我这一侧发出
    const _pushCallLog = (_p, _info) => {
      if (!_p) {
        return null;
      }
      const _infoSafe = _info || {};
      let _kind = _infoSafe.kind ? _infoSafe.kind : _callUi.kind;
      // 群聊：只有我发起的这通才按「我有没有开摄像头」归一成语音；
      // 对方打过来的，语音还是视频在来电那一刻就按比例定好了
      if (_callUi.isGroup && _kind === "video" && !_callUi.camOn && _infoSafe.byMe !== false) {
        _kind = "voice";
      }
      const _k = _kind === "video" ? "视频通话" : "语音通话";
      const _status = _infoSafe.status || "ended";
      const _dur = Math.max(0, Math.round(_infoSafe.dur || 0));
      const _who = _infoSafe.who || _p.name;
      let _text = "";
      let _side = "them";
      if (_status === "ended") {
        _side = _infoSafe.byMe === false ? "them" : "me";
        const _m = Math.floor(_dur / 60);
        const _s = _dur % 60;
        _text = _k + " 通话时长 " + (_m > 0 ? _m + "分" : "") + _s + "秒";
        if (_infoSafe.note) { _text = _infoSafe.note + " · " + _text; }
      } else if (_status === "cancelled") {
        _side = "me";
        _text = _k + " 已取消";
      } else if (_status === "rejected") {
        if (_infoSafe.byMe) {
          _side = "me";
          _text = "已拒绝通话";
        } else {
          _side = "them";
          _text = _who + " 拒绝了一通" + _k;
        }
      } else {
        // v1.0.155 未接统一成「谁打的谁发一条『未接来电』」：不再出现「XX 没有接听（可能在忙）」
        _callMissedMsg(_p, !!_infoSafe.byMe, (_p.isGroup && _infoSafe.memberId) ? { id: _infoSafe.memberId, name: _infoSafe.who || "" } : null, _kind);
        return _p.messages[_p.messages.length - 1];
      }
      const _msg = {
        id: "call_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        from: "system",
        kind: "call",
        side: _side,
        callKind: _kind,
        callStatus: _status,
        callDuration: _dur,
        body: _text,
        ts: Date.now()
      };
      if (_side === "them" && _p.isGroup && _infoSafe.memberId) {
        _msg.senderId = _infoSafe.memberId;
        _msg.senderName = _infoSafe.who || "";
      }
      _p.messages.push(_msg);
      _p.sessionDeleted = false;
      try { _0x3104df(); } catch (_e) {}
      return _msg;
    };
    const _callWriteLog = (_status, _opt) => {
      const _p = _callPeerOf();
      if (!_p) {
        return;
      }
      const _dur = _callUi.state === "active" || _status === "ended"
        ? Math.max(1, Math.round((Date.now() - (_callUi.startedAt || Date.now())) / 1000))
        : 0;
      _pushCallLog(_p, Object.assign({
        kind: _callUi.kind,
        status: _status,
        dur: _dur,
        byMe: _callUi.outByMe
      }, _opt || {}));
    };
    const _callRestoreAlive = () => {
      let _snap = null;
      try { _snap = JSON.parse(localStorage.getItem(_CALL_ALIVE) || "null"); } catch (_e) {}
      if (!_snap || !_snap.peerId) { _callClearAlive(); return; }
      const _p = _findPeer(_snap.peerId);
      if (!_p) { _callClearAlive(); return; }
      const _now = Date.now();
      const _endTs = Number(_snap.ts) || _now;
      const _dur = Math.max(1, Math.round((_endTs - (Number(_snap.startedAt) || _endTs)) / 1000));
      const _fresh = (_now - _endTs) < 10 * 60 * 1000;
      _callUi.isGroup = !!_p.isGroup;
      _callUi.kind = _snap.kind === "video" ? "video" : "voice";
      _callClearAlive();
      if (_snap.state === "active" && _fresh) {
        _callStopTimers();
        _callUi.peerId = _p.id;
        _callUi.peerName = _p.name;
        _callUi.peerFace = _p.face || "";
        _callUi.state = "active";
        _callUi.startedAt = Number(_snap.startedAt) || (_now - 1000);
        _callUi.elapsed = Math.max(0, Math.round((_now - _callUi.startedAt) / 1000));
        _callUi.statusText = "";
        _callUi.outByMe = _snap.outByMe !== false;
        _callUi.joined = Array.isArray(_snap.joined) ? _snap.joined : (_p.isGroup ? [] : [_p.id]);
        _callUi.rejected = Array.isArray(_snap.rejected) ? _snap.rejected : [];
        _callUi.inviteIds = Array.isArray(_snap.inviteIds) ? _snap.inviteIds : [];
        _callUi.mutedIds = Array.isArray(_snap.mutedIds) ? _snap.mutedIds : [];
        _callUi.stream = Array.isArray(_snap.stream) ? _snap.stream : [];
        _callUi.hangConfirm = false;
        _callUi.membersOpen = false;
        _callUi.min = false;
        _callUi.open = true;
        _callStartClock();
        try { _callPush({ from: "sys", body: "通话已恢复" }); } catch (_e) {}
        return;
      }
      if (_snap.state === "active") {
        _pushCallLog(_p, { kind: _snap.kind, status: "ended", dur: _dur, byMe: _snap.outByMe !== false, note: "已挂断" });
      } else if (_snap.state === "outgoing") {
        _pushCallLog(_p, { kind: _snap.kind, status: "cancelled", dur: 0, byMe: true });
      } else {
        _pushCallLog(_p, { kind: _snap.kind, status: "missed", dur: 0, byMe: false });
      }
    };
    // ── 重置到某一通通话的初始状态 ──
    const _callResetUi = (_p, _kind, _byMe, _state) => {
      _callStopTimers();
      _callStopCam();
      _callReleaseAudios();
      _callUi.peerId = _p.id;
      _callUi.peerName = _p.name;
      _callUi.peerFace = _p.face || "";
      _callUi.isGroup = !!_p.isGroup;
      _callUi.kind = _kind === "video" ? "video" : "voice";
      _callUi.state = _state || "outgoing";
      _callUi.statusText = _callUi.state === "outgoing" ? (_p.isGroup ? "正在呼叫群里的人，等有人接听…" : "正在呼叫对方，等对方接听…") : "";
      _callUi.stream = [];
      _callUi.elapsed = 0;
      _callUi.startedAt = 0;
      _callUi.ringLeft = 0;
      _callUi.recOn = false;
      _callUi.recSec = 0;
      _callUi.draft = "";
      _callUi.camOn = false;
      _callUi.camFacing = (_p.config || {}).callDefaultFacing === "environment" ? "environment" : "user";
      _callUi.muted = false;
      _callUi.speaker = true;
      _callUi.outByMe = !!_byMe;
      _callUi.joined = [];
      _callUi.rejected = [];
      _callUi.inviteIds = [];
      _callUi.mutedIds = [];
      _callUi.speakingId = "";
      _callUi.filterId = "";
      _callUi.membersOpen = false;
      _callUi.hangConfirm = false;
      _callUi.hint = "";
      _callUi.sheet = false;
      _callUi.typing = false;
      _callUi.quote = null;
      _callUi.memeOpen = false;
      _callUi.selfBig = false;
      _callUi.selfX = 0;
      _callUi.selfY = 0;
      _callUi.bgBlur = true;
      _callUi.min = false;
      _callUi.minX = null;
      _callUi.minY = null;
      _callUi.pending = null;
      _callUi.caller = null;
      _callUi.open = true;
      _callUi.peerHangNext = 0;
      _0x27a814.value = false;
    };
    // ── 接通：群聊里按「拒接概率」决定谁加入，只有加入的人才会说话 ──
    const _callConnect = () => {
      const _p = _callPeerOf();
      if (!_p || !_callUi.open) {
        return;
      }
      if (_p.isGroup) {
        const _inv = _callUi.inviteIds || [];
        const _mem = (_p.memberIds || []).map(_id => _0x490961.value.find(_c => _c.id === _id)).filter(Boolean)
          .filter(_m => !_inv.length || _inv.indexOf(_m.id) >= 0);
        const _rate = ((_p.config || {}).callRejectEnabled === false) ? 0 : _0x523508((_p.config || {}).callRejectRate, 30);
        const _joined = [];
        const _rej = [];
        _mem.forEach(_m => {
          if (_hit(_rate, 30)) { _rej.push(_m); } else { _joined.push(_m); }
        });
        _callUi.joined = _joined.map(_m => _m.id);
        _callUi.rejected = _rej.map(_m => _m.id);
        _rej.forEach(_m => _callPush({ from: "sys", body: _m.name + " 拒绝加入通话" }));
        if (!_joined.length) {
          _callPush({ from: "sys", body: "群里无人接听，通话已结束" });
          _callMissedMsg(_p, true);
          _callStopTimers();
          _callUi.state = "ended";
          _callUi.statusText = "群里无人接听";
          const _t = _atTime(() => { if (_callUi.state === "ended") { _callUi.open = false; } }, 1500);
          _callAtIds.push(_t);
          return;
        }
        _joined.forEach(_m => _callPush({ from: "sys", body: _m.name + " 已加入通话" }));
      } else {
        _callUi.joined = [_p.id];
      }
      _callUi.state = "active";
      _callUi.statusText = "";
      _callUi.startedAt = Date.now();
      _callUi.elapsed = 0;
      /* 小窗轮换从头开始：先显示图标 */
      callMiniAvatarOn.value = false;
      callMiniAvatarIdx.value = 0;
      _callMiniTick = 0;
      _callUi.peerHangNext = 0;
      _callStartClock();
      _callSyncCam();
      _callGreet();
      // 接通就把麦克风 / 摄像头权限确认一遍：没授权会弹系统弹窗，用户点允许即可
      _callAskPerms();
    };
    // ── 等够了「无人接听时长」：按无人接听收尾 ──
    const _callOutTimeoutEnd = () => {
      _callMissedMsg(_callPeerOf(), true);
      _callPush({ from: "sys", body: "无人接听，已自动挂断" });
      _callStopTimers();
      _callUi.state = "ended";
      _callUi.statusText = "无人接听";
      const _t = _atTime(() => {
        if (_callUi.state === "ended") { _callUi.open = false; }
      }, 1300);
      _callAtIds.push(_t);
    };
    // ── 群聊通话选人（照微信「选择成员」）：第一行是自己、默认带上不能取消，选中的成员才会被邀请 ──
    const _callPick = ref({ open: false, sel: [], kw: "" });
    const openCallPick = () => {
      const _p = _0x4093ab.value;
      if (!_p || !_p.isGroup || _callUi.open) {
        return;
      }
      const _cfg = _p.config || {};
      if (_cfg.callEnabled === false) {
        try { _0x2d5f6c("📵", "本群聊的通话功能已关闭，已带你到「通话设置」"); } catch (_e) {}
        try {
          _0x30990b.value = _p.id;
          openContactSetting("callSetting");
        } catch (_e) {}
        return;
      }
      _callPick.value = { open: true, sel: [], kw: "" };
    };
    const callPickClose = () => {
      _callPick.value.open = false;
    };
    const _callPickList = computed(() => {
      const _st = _callPick.value;
      const _p = _0x4093ab.value;
      if (!_st.open || !_p || !_p.isGroup) {
        return [];
      }
      const _kw = (_st.kw || "").trim();
      const _meOk = !_kw || (_0x2c9b17.name || "").indexOf(_kw) >= 0;
      const _me = { self: true, id: "__me__", name: _0x2c9b17.name || "我", face: _0x2c9b17.face || "", sel: true };
      const _ms = (_p.memberIds || []).map(_id => _0x490961.value.find(_c => _c.id === _id)).filter(Boolean)
        .filter(_m => !_kw || (_m.name || "").indexOf(_kw) >= 0)
        .map(_m => ({ self: false, id: _m.id, name: _m.name, face: _m.face || "", sel: _st.sel.indexOf(_m.id) >= 0 }));
      return _meOk ? [_me].concat(_ms) : _ms;
    });
    const callPickToggle = _m => {
      if (!_m || _m.self) {
        return;
      }
      const _st = _callPick.value;
      const _i = _st.sel.indexOf(_m.id);
      if (_i >= 0) {
        _st.sel.splice(_i, 1);
      } else {
        _st.sel.push(_m.id);
      }
    };
    const _callPickCanOk = computed(() => _callPick.value.sel.length >= 1);
    const callPickConfirm = () => {
      if (!_callPickCanOk.value) {
        return;
      }
      const _sel = _callPick.value.sel.slice();
      _callPick.value.open = false;
      startGroupCall(_sel);
    };
    const startGroupCall = _sel => {
      const _p = _0x4093ab.value;
      if (!_p || _callUi.open) {
        return;
      }
      startCall("video");
      if (_callUi.open) {
        _callUi.inviteIds = (_sel || []).slice();
      }
    };
    // ── 拨出 ──
    const startCall = _kind0 => {
      const _p = _0x4093ab.value;
      if (!_p || _callUi.open) {
        return;
      }
      // 群聊的语音 / 视频已合一：都是同一套通话，摄像头关着就是语音、打开就是视频
      const _kind = _p.isGroup ? "video" : (_kind0 === "video" ? "video" : "voice");
      const _cfg = _p.config || {};
      if (_cfg.callEnabled === false) {
        // 入口不隐藏：点一下直接把这个会话的「通话设置」推到眼前，打开开关就能打
        try { _0x2d5f6c("📵", (_p.isGroup ? "本群聊" : "这个联系人") + "的通话功能已关闭，已带你到「通话设置」"); } catch (_e) {}
        try {
          _0x30990b.value = _p.id;
          openContactSetting("callSetting");
        } catch (_e) {}
        return;
      }
      _callResetUi(_p, _kind, true, "outgoing");
      // 拨出就先检测麦克风 / 摄像头权限：没开启会立刻弹出系统权限询问
      _callAskPerms(_kind);
      // 「无人接听时长」是这通电话的等待上限：等够这么多秒还没人接，就按无人接听结束
      const _limit = _cfg.callTimeoutEnabled === false ? Infinity : Math.max(1, _0x523508(_cfg.callOutgoingTimeout, 30)) * 1000;
      // v1.0.156 「无人接听概率」：命中就让这通电话一直没人接，响到超时自动结束并留下未接来电
      if (_cfg.callTimeoutEnabled !== false && _hit(_0x523508(_cfg.callNoAnswerRate, 20), 20)) {
        const _noAnsTo = _atTime(() => {
          if (!_callUi.open || _callUi.state !== "outgoing") {
            return;
          }
          _callOutTimeoutEnd();
        }, _limit);
        _callAtIds.push(_noAnsTo);
        return;
      }
      const _wait = 2000 + Math.floor(Math.random() * 3000);
      if (_wait >= _limit) {
        const _to = _atTime(() => {
          if (!_callUi.open || _callUi.state !== "outgoing") {
            return;
          }
          _callOutTimeoutEnd();
        }, _limit);
        _callAtIds.push(_to);
        return;
      }
      const _atId = _atTime(() => {
        if (!_callUi.open || _callUi.state !== "outgoing") {
          return;
        }
        if (!_p.isGroup && _cfg.callRejectEnabled !== false && _hit(_0x523508(_cfg.callRejectRate, 30), 30)) {
          _callWriteLog("rejected", { byMe: false });
          _callStopTimers();
          _callUi.state = "ended";
          _callUi.statusText = "对方已拒绝";
          const _t = _atTime(() => { if (_callUi.state === "ended") { _callUi.open = false; } }, 1300);
          _callAtIds.push(_t);
          return;
        }
        _callConnect();
      }, _wait);
      _callAtIds.push(_atId);
    };
    const _callClearPend = () => {
      if (_callPendTimer) {
        clearInterval(_callPendTimer);
        _callPendTimer = null;
      }
      _callUi.pending = null;
    };
    const _callStartPendRing = () => {
      if (_callPendTimer) {
        clearInterval(_callPendTimer);
      }
      _callPendTimer = setInterval(() => {
        if (!_callUi.open || !_callUi.pending) {
          if (_callPendTimer) { clearInterval(_callPendTimer); _callPendTimer = null; }
          return;
        }
        _callUi.pending.ringLeft -= 1;
        if (_callUi.pending.ringLeft <= 0) {
          const _pn = _callUi.pending;
          _callClearPend();
          _callMissedMsg(_findPeer(_pn.peerId), false, _pn.caller || null, _pn.kind);
          _callNotify(_findPeer(_pn.peerId), _pn.kind, "missed", true);
        }
      }, 1000);
    };
    // ── 「打过来时用」：视频占比（0 = 全语音，100 = 全视频）──
    //    老数据存的是三选一（random / voice / video），这里换算过来，不动用户原来的设置；
    //    新数据直接读百分比，拉条拖到多少就按多少走。
    const callIncomingRate = _cfg => {
      const _c = _cfg || {};
      let _v = _c.callIncomingVideoRate;
      if (_v === undefined || _v === null || _v === "" || isNaN(_v)) {
        _v = _c.callIncomingKind === "video" ? 100 : (_c.callIncomingKind === "voice" ? 0 : 35);
      }
      const _n = Number(_v);
      if (!isFinite(_n)) { return 35; }
      return Math.max(0, Math.min(100, Math.round(_n)));
    };
    // ── 「主动打来的概率」：每到一个通话间隔就按这个百分比掷一次 ──
    //    0 = 永远不打，100 = 每个间隔都打；老数据没有这个字段就按 100（保持原来的行为）
    const callProRate = _cfg => {
      const _c = _cfg || {};
      const _v = _c.callProactiveRate;
      /* v1.0.186 老数据没有这个字段时也不再按「每次都打」处理 */
      if (_v === undefined || _v === null || _v === "" || isNaN(_v)) { return 12; }
      const _n = Number(_v);
      if (!isFinite(_n)) { return 12; }
      return Math.max(0, Math.min(100, Math.round(_n)));
    };
    // ── v1.0.110 「对方主动挂断」：拉条只是意愿，真实概率压得很低（(v/100)² × 3%）──
    //    v=20 → 0.12%，v=50 → 0.75%，v=100 → 3%（每 45 秒才有一次机会）
    const _callHangPct = _cfg => {
      const _c = _cfg || {};
      const _rawv = _c.callPeerHangRate === undefined || _c.callPeerHangRate === null ? 20 : Number(_c.callPeerHangRate);
      const _v = isFinite(_rawv) ? Math.max(0, Math.min(100, _rawv)) : 20;
      return Math.pow(_v / 100, 2) * 3;
    };
    const callHangRate = _cfg => {
      const _p = _callHangPct(_cfg);
      return _p >= 1 ? (Math.round(_p * 10) / 10) : (Math.round(_p * 100) / 100);
    };
    // ── 通话通知：来电 / 未接来电都发系统通知，文案明确区分语音与视频 ──
    //    mode = "incoming" 来电中；mode = "missed" 响到超时还没接 → 未接来电
    //    第四项 _raw = true 表示「kind 已经是最终结论，别再按摄像头归一」
    const _callKindTxt = _k => (_k === "video" ? "视频通话" : "语音通话");
    const _callNotify = (_p, _kind, _mode, _raw) => {
      try {
        if (!_p) { return; }
        // 群聊合一后，只有我发起的这通才按「我有没有开摄像头」归一成语音；
        // 对方打过来的，在来电那一刻已经按比例定好玩什么，不再改
        let _k = _kind || _callUi.kind;
        if (!_raw && _p.isGroup && _k === "video" && !_callUi.camOn) { _k = "voice"; }
        const _kt = _callKindTxt(_k);
        const _name = _p.name || (_p.isGroup ? "群聊" : "好友");
        const _body = _mode === "missed" ? ("未接来电 · " + _name + "的" + _kt) : (_name + " 来" + _kt);
        sendSimpleNotification(_name, _body, { contactId: _p.id });
      } catch (_e) {}
    };
    // ── 对方打进来（通话中再打进来 → 变成一条来电提醒，只能拒绝；接听会挂掉当前这通）──
    const incomingCall = _peer => {
      const _p = _peer || _0x4093ab.value;
      if (!_p) {
        return;
      }
      /* v1.0.186 已删除的联系人禁止再打进来 */
      if (!_anAliveId(_p.id)) { return; }
      const _cfg = _p.config || {};
      // 开关合并后只看「主动打给我」；老数据里只开过「允许打给我」的也照旧放行
      if (_cfg.callEnabled === false || (!_cfg.callAllowIncoming && !_cfg.callProactive)) {
        return;
      }
      // 按「打过来时用」那条拉条抽：视频占比多少就多少，私聊群聊一个口径
      const _kind = (Math.random() * 100 < callIncomingRate(_cfg)) ? "video" : "voice";
      // 正在通话中（全屏或小窗）：不再直接跳转，弹一条来电提醒
      if (_callUi.open) {
        if (_callUi.pending) {
          return;
        }
        if (_callUi.peerId === _p.id) {
          return;
        }
        _callUi.pending = {
          peerId: _p.id,
          peerName: _p.name,
          peerFace: _p.face || "",
          isGroup: !!_p.isGroup,
          kind: _kind,
          caller: _callPickCaller(_p),
          ringLeft: Math.max(1, _0x523508(_cfg.callRingSec, 30))
        };
        _callStartPendRing();
        try {
          _callNotify(_p, _kind, "incoming", true);
        } catch (_e) {}
        return;
      }
      _callResetUi(_p, _kind, false, "incoming");
      _callUi.caller = _callPickCaller(_p);
      _callUi.ringLeft = Math.max(1, _0x523508(_cfg.callRingSec, 30));
      try {
        _callNotify(_p, _kind, "incoming", true);
      } catch (_e) {}
      if (_callRingTimer) {
        clearInterval(_callRingTimer);
      }
      _callRingTimer = setInterval(() => {
        if (!_callUi.open || _callUi.state !== "incoming") {
          if (_callRingTimer) { clearInterval(_callRingTimer); _callRingTimer = null; }
          return;
        }
        _callUi.ringLeft -= 1;
        if (_callUi.ringLeft <= 0) {
          if (_callRingTimer) { clearInterval(_callRingTimer); _callRingTimer = null; }
          _callMissedMsg(_callPeerOf(), false, _callUi.caller || null);
          _callNotify(_callPeerOf(), _callUi.kind, "missed", true);
          _callStopTimers();
          _callUi.state = "ended";
          _callUi.statusText = "未接听";
          const _atId = _atTime(() => {
            if (_callUi.state === "ended") { _callUi.open = false; }
          }, 1200);
          _callAtIds.push(_atId);
        }
      }, 1000);
    };
    const answerCall = () => {
      if (_callUi.state !== "incoming") {
        return;
      }
      if (_callRingTimer) {
        clearInterval(_callRingTimer);
        _callRingTimer = null;
      }
      _callConnect();
    };
    const endCall = () => {
      if (!_callUi.open) {
        return;
      }
      const _st = _callUi.state;
      if (_st === "incoming") {
        _callWriteLog("rejected", { byMe: true });
      } else if (_st === "active") {
        _callWriteLog("ended");
      } else if (_st === "outgoing") {
        _callWriteLog("cancelled");
      }
      _callClearPend();
      _callStopTimers();
      _callStopCam();
      _callUi.membersOpen = false;
      _callUi.hangConfirm = false;
      _callUi.filterId = "";
      _callUi.min = false;
      _callClearAlive();
      _callUi.state = "ended";
      _callUi.statusText = _st === "incoming" ? "已拒绝" : (_st === "outgoing" ? "已取消" : "通话已结束");
      const _atId = _atTime(() => {
        if (_callUi.state === "ended") { _callUi.open = false; }
      }, 1100);
      _callAtIds.push(_atId);
    };
    const rejectCall = () => {
      if (_callUi.state === "incoming") {
        endCall();
      }
    };
    // ── 通话中来电：拒绝 / 接听（接听会挂掉当前这通并跳过去）──
    const rejectPendingCall = () => {
      const _pn = _callUi.pending;
      if (!_pn) {
        return;
      }
      _callClearPend();
      _pushCallLog(_findPeer(_pn.peerId), { kind: _pn.kind, status: "rejected", dur: 0, byMe: true });
    };
    const acceptPendingCall = () => {
      const _pn = _callUi.pending;
      if (!_pn) {
        return;
      }
      _callClearPend();
      const _peer = _findPeer(_pn.peerId);
      if (_callUi.open) {
        endCall();
      }
      if (!_peer) {
        return;
      }
      _callResetUi(_peer, _pn.kind, false, "outgoing");
      _callUi.statusText = "正在接通…";
      const _atId = _atTime(() => {
        if (_callUi.open && _callUi.state === "outgoing") {
          _callConnect();
        }
      }, 500);
      _callAtIds.push(_atId);
    };
    // ── 录音：点一下开始、再点一下结束并发送（真实录音，自己发的语音条能听）──
    const callToggleRecord = async () => {
      if (_callUi.state !== "active") {
        return;
      }
      if (_callUi.recOn) {
        // 可能刚点完「开始」还在等麦克风授权：先等它真的拿到话筒再收尾，
        // 否则这一次录音会被吞掉，而且话筒会一直被占着
        if (_callRecStarting) {
          // 最多等 2.5 秒 —— 权限弹窗一直没人理的时候不能把「结束」卡死
          try {
            await Promise.race([_callRecStarting, new Promise(_r => setTimeout(_r, 2500))]);
          } catch (_e) {}
        }
        _callRecSeq += 1;
        const _dur = _callUi.recSec;
        if (_callRecTimer) { clearInterval(_callRecTimer); _callRecTimer = null; }
        _callUi.recOn = false;
        _callUi.recSec = 0;
        let _src = "";
        if (_callRecorder) {
          const _rec = _callRecorder;
          _callRecorder = null;
          try {
            const _blob = await new Promise(_res => {
              let _done = false;
              // 把已经攒到的分段合成一条语音；停止通知没来（个别机型会）时同样走这里
              const _pick = () => {
                if (_done) { return; }
                _done = true;
                let _b = null;
                try {
                  const _n = _callRecChunks.filter(_c => _c && _c.size);
                  _b = _n.length ? new Blob(_n, { type: _rec.mimeType || "audio/webm" }) : null;
                } catch (_e) {}
                _res(_b);
              };
              _rec.onstop = _pick;
              _rec.onerror = _pick;
              try { _rec.stop(); } catch (_e) { _pick(); }
              // 兜底：最多等 0.8 秒，到点就用已录到的部分收尾，不让「结束录音」卡住
              setTimeout(_pick, 800);
            });
            if (_blob && _blob.size > 0) {
              const _u = URL.createObjectURL(_blob);
              _callRecUrls.push(_u);
              _src = _u;
            }
          } catch (_e) {}
        }
        _callRecRelease();
        _callRecChunks = [];
        if (_dur < 1 && !_src) {
          // 什么都不发会让人以为「点了没反应」，这里明确说一句
          _callHint("🎙 这次没录到声音：按得太快，或者没给麦克风权限");
          return;
        }
        _callPush({ from: "me", kind: "voice", dur: Math.max(1, _dur), src: _src });
        _callHint("📤 语音已发出，点一下那条语音就能回听");
        _callReplyRound();
      } else {
        _callUi.recOn = true;
        _callUi.recSec = 0;
        _callHint("🎙 开始录音，再按一下这个键就结束并发送");
        _callRecChunks = [];
        _callRecorder = null;
        const _seq = _callRecSeq + 1;
        _callRecSeq = _seq;
        _callRecStarting = (async () => {
          try {
            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== "undefined") {
              const _st = await navigator.mediaDevices.getUserMedia({ audio: true });
              // 等授权的这段时间里通话结束了、用户又点了一次、或者已经收尾过 → 直接把话筒放掉，不偷偷录
              if (_seq !== _callRecSeq || !_callUi.open || _callUi.state !== "active") {
                try { _st.getTracks().forEach(_t => { try { _t.stop(); } catch (_e) {} }); } catch (_e) {}
                return;
              }
              _callRecStream = _st;
              _callRecorder = new MediaRecorder(_st);
              _callRecorder.ondataavailable = _ev => {
                if (_ev.data && _ev.data.size) {
                  _callRecChunks.push(_ev.data);
                }
              };
              // 每 1 秒落一段：停止那一下个别机型来不及把最后一段吐出来，
              // 分段累积能把已经录到的全部保住，不会只剩开头几秒、中间全丢
              _callRecorder.start(1000);
            }
          } catch (_e) {
            _callRecorder = null;
          }
        })();
        try { await _callRecStarting; } catch (_e) {}
        if (_callRecStarting) { _callRecStarting = null; }
        if (_seq !== _callRecSeq || !_callUi.recOn) {
          // 用户在等授权的期间就点了结束 / 已经收尾过，收尾交给那一次调用处理
          return;
        }
        if (_callRecTimer) {
          clearInterval(_callRecTimer);
        }
        _callRecTimer = setInterval(() => {
          if (_callUi.recOn) {
            _callUi.recSec += 1;
          }
        }, 1000);
      }
    };
    // 播放自己发的那条语音
    const playCallVoice = _e => {
      if (!_e || !_e.src) {
        _callHint("🎙 这条语音没录到声音（可能没给麦克风权限）");
        return;
      }
      try {
        if (_callAudio) {
          try { _callAudio.pause(); } catch (_e2) {}
        }
        _callAudio = new Audio(_e.src);
        _callAudio.play().then(() => {
          _callHint("▶ 正在播放这条 " + (_e.dur || 0) + " 秒语音");
        }).catch(() => {
          _callHint("🎙 这条语音播不出来（浏览器拦住了播放，再点一次试试）");
        });
      } catch (_e2) {}
    };
    const callSendText = () => {
      const _t = (_callUi.draft || "").trim();
      if (!_t || _callUi.state !== "active") {
        return;
      }
      _callUi.draft = "";
      const _msg = { from: "me", kind: "text", body: _t };
      if (_callUi.quote) {
        _msg.quoteId = _callUi.quote.id;
        _msg.quoteBody = _callUi.quote.body;
        _msg.quoteSender = _callUi.quote.sender;
        _callUi.quote = null;
      }
      _callPush(_msg);
      _callReplyRound();
    };
    // ══════════════════════════════════════════════════════════════
    //  通话里的聊天：同步进聊天记录 / 引用 / 撤回 / 红包 / 表情包
    //    三个点里的「同步保存到聊天记录」默认打开：通话中双方说的话会实时续接到
    //    对应私聊 / 群聊后面；关掉就只在这次通话里能看到。
    // ══════════════════════════════════════════════════════════════
    const callChatSync = ref(true);
    try { if (localStorage.getItem("an_call_chat_sync") === "0") { callChatSync.value = false; } } catch (e) {}
    const toggleCallChatSync = () => {
      callChatSync.value = !callChatSync.value;
      try { localStorage.setItem("an_call_chat_sync", callChatSync.value ? "1" : "0"); } catch (e) {}
    };
    const callMsgMenu = reactive({ show: false, e: null, x: 0, y: 0 });
    const _callChatOf = () => _callPeerOf();
    // 一条通话消息 → 一条聊天记录
    const _callSyncOne = async _e => {
      if (!callChatSync.value) { return; }
      const _c = _callChatOf();
      if (!_c) { return; }
      const _id = "cc_" + _e.id;
      if ((_c.messages || []).some(_m => _m && _m.id === _id)) { return; }
      const _m = {
        id: _id,
        from: _e.from === "me" ? "me" : "them",
        ts: _e.ts || Date.now(),
        state: "read"
      };
      if (_e.uid) { _m.senderId = _e.uid; }
      if (_e.name) { _m.senderName = _e.name; }
      if (_e.quoteBody) {
        _m.quoteId = _e.quoteId;
        _m.quoteBody = _e.quoteBody;
        _m.quoteSender = _e.quoteSender;
      }
      if (_e.kind === "meme") {
        _m.kind = "image";
        _m.isSticker = true;
        _m.body = String(_e.src || "");
        if (!_m.body) { return; }
      } else if (_e.kind === "voice") {
        _m.kind = "voice";
        _m.dur = Math.max(1, _e.dur || 1);
        _m.body = "";
        const _src = String(_e.src || "");
        if (/^data:/.test(_src)) {
          _m.body = _src;
        } else if (/^blob:/.test(_src)) {
          // 通话里的语音是临时地址，转成能长期保存的形式再存进聊天记录
          try {
            const _bl = await (await fetch(_src)).blob();
            _m.body = await new Promise(_r => {
              const _fr = new FileReader();
              _fr.onload = _ev => _r(String((_ev.target && _ev.target.result) || ""));
              _fr.onerror = () => _r("");
              try { _fr.readAsDataURL(_bl); } catch (e) { _r(""); }
            });
          } catch (e) { _m.body = ""; }
        }
        if (!_m.body) { return; }
      } else if (_e.kind === "hongbao") {
        _m.kind = "hongbao";
        _m.amount = Number(_e.amount || 0);
        _m.remark = _e.remark || "";
        _m.received = !!_e.grabbed;
        if (_e.returned) { _m.returned = true; }
      } else {
        _m.kind = "text";
        _m.body = String(_e.body || "");
        if (_e.atBodies) { _m.atBodies = _e.atBodies; }
        if (_e.atMe) { _m.atMe = true; }
        if (!_m.body) { return; }
      }
      _c.messages.push(_m);
      _c.sessionDeleted = false;
      try { _0x3104df(); } catch (e) {}
    };
    // 点通话里的消息
    const onCallMsgTap = (_e, _ev) => {
      if (!_e || _e.from === "sys") { return; }
      if (_e.kind === "hongbao") { _0x4cd893(_e); return; }
      if (_e.kind === "transfer") { _0x494d67(_e); return; }
      const _x = (_ev && _ev.clientX) ? _ev.clientX : (window.innerWidth / 2);
      const _y = (_ev && _ev.clientY) ? _ev.clientY : (window.innerHeight / 2);
      callMsgMenu.e = _e;
      callMsgMenu.x = Math.min(Math.max(8, _x), Math.max(8, window.innerWidth - 190));
      callMsgMenu.y = Math.min(Math.max(8, _y + 6), Math.max(8, window.innerHeight - 130));
      callMsgMenu.show = true;
    };
    const _callQuoteTextOf = _e => {
      if (_e.kind === "meme") { return "[表情包]"; }
      if (_e.kind === "voice") { return "[语音] " + (_e.dur || 1) + "″"; }
      if (_e.kind === "hongbao") { return "[红包]"; }
      return String(_e.body || "").slice(0, 60);
    };
    const doCallQuoteMsg = () => {
      const _e = callMsgMenu.e;
      callMsgMenu.show = false;
      if (!_e) { return; }
      _callUi.quote = {
        id: _e.id,
        body: _callQuoteTextOf(_e),
        sender: _e.from === "me" ? _0x2c9b17.name : (_e.name || _callUi.peerName)
      };
      _callUi.typing = true;
    };
    const doCallRecallMsg = () => {
      const _e = callMsgMenu.e;
      callMsgMenu.show = false;
      if (!_e || _e.from !== "me") { return; }
      const _i = _callUi.stream.findIndex(_x => _x.id === _e.id);
      if (_i >= 0) {
        _callUi.stream.splice(_i, 1, Object.assign({ id: _e.id + "_recall", from: "sys", body: "你 撤回了一条消息", ts: Date.now() }, _callRecallOrig(_e)));
      }
      const _c = _callChatOf();
      if (_c) {
        const _k = (_c.messages || []).findIndex(_x => _x && _x.id === "cc_" + _e.id);
        if (_k >= 0) {
          _c.messages.splice(_k, 1, Object.assign({ id: "cc_" + _e.id, from: "system", kind: "text", body: "你 撤回了一条消息", ts: Date.now() }, _callRecallOrig(_e)));
        }
      }
      try { _0x3104df(); } catch (e) {}
    };
    const doCallDeleteMsg = () => {
      const _e = callMsgMenu.e;
      callMsgMenu.show = false;
      if (!_e) { return; }
      _callUi.stream = _callUi.stream.filter(_x => _x.id !== _e.id);
      const _c = _callChatOf();
      if (_c) {
        _c.messages = (_c.messages || []).filter(_x => {
          if (!_x) { return false; }
          if (_x === _e) { return false; }
          if (_x.id === "cc_" + _e.id) { return false; }
          return true;
        });
      }
      try { _0x3104df(); } catch (e) {}
    };
    const callMemeList = computed(() => {
      const _p = _callPeerOf();
      const _mine = (_0x54c472.value || []).slice();
      const _theirs = (_p && _p.config && _p.config.contactMemes) || [];
      const _mdel = Array.isArray(_0x2414f4.deletedBuiltinMine) ? _0x2414f4.deletedBuiltinMine : [];
      const _gone = new Set(_mdel);
      return _builtinMemesLazy().filter(_m => !_gone.has(_m.id)).slice(0, 30).concat(_mine, _theirs).filter(_m => _m && _m.src).slice(0, 60);
    });
    const openCallMeme = () => { _callUi.memeOpen = true; };
    const sendCallMeme = _src => {
      _callUi.memeOpen = false;
      if (!_src) { return; }
      const _e = { from: "me", kind: "meme", src: _src };
      if (_callUi.quote) {
        _e.quoteId = _callUi.quote.id;
        _e.quoteBody = _callUi.quote.body;
        _e.quoteSender = _callUi.quote.sender;
        _callUi.quote = null;
      }
      _callPush(_e);
      _callReplyRound();
    };
    // 通话里发红包：不另做面板，直接用聊天页那个（金额 / 份数 / 指定成员 / 备注都一致）
    const callSendHb = () => {
      const _p = _callPeerOf();
      if (!_p) { return; }
      if (_0x30990b.value !== _p.id) { _0x30990b.value = _p.id; }
      _0x3470d4();
      _0x3aef3b.fromCall = true;
      _0x3aef3b.show = true;
    };
    // 面板点「塞入红包 / 确认转账」→ 走聊天那套（扣余额、建红包 / 转账、排领取），
    // 建好的那条同时放进通话里，所以两边看到的是同一条，状态永远一致
    const _callSendHbSubmit = () => {
      const _p = _callPeerOf();
      if (!_p) { return; }
      _0x3aef3b.fromCall = false;
      const _n0 = (_p.messages || []).length;
      _0x3b54a4();
      const _add = (_p.messages || []).slice(_n0).filter(_m => _m && (_m.kind === "hongbao" || _m.kind === "transfer"));
      _add.forEach(_m => { _callUi.stream.push(_m); });
      if (_add.length) {
        _callHint("🧧 已经发出去啦，挂断后在聊天里也能看到");
      }
    };
    const callToggle = _what => {
      if (_what === "mute") {
        _callUi.muted = !_callUi.muted;
      } else if (_what === "speaker") {
        _callUi.speaker = !_callUi.speaker;
      } else if (_what === "cam") {
        _callUi.camOn = !_callUi.camOn;
        _callSyncCam();
      } else if (_what === "flip") {
        _callUi.camFacing = _callUi.camFacing === "environment" ? "user" : "environment";
        _callSyncCam();
      }
    };
    // ── 通话中在「语音」和「视频」之间互相转（不用挂断重打）──
    const callSwitchKind = () => {
      if (_callUi.state !== "active") {
        return;
      }
      _callUi.kind = _callUi.kind === "video" ? "voice" : "video";
      _callUi.selfBig = false;
      _callUi.sheet = false;
      _callUi.typing = false;
      if (_callUi.kind !== "video") {
        _callUi.camOn = false;
      }
      _callSyncCam();
      // 语音转视频：主动确认麦克风 + 摄像头权限（已授权的不会再弹）
      if (_callUi.kind === "video") { try { _callAskPerms("video"); } catch (_e) {} }
      _callPush({ from: "sys", body: _callUi.kind === "video" ? "已切换成视频通话" : "已切换成语音通话" });
      _callHint(_callUi.kind === "video" ? "🔄 已切成视频通话，想露脸再点「画面开」" : "🔄 已切成语音通话，画面已关掉");
    };
    // ── 群聊：挂断前先确认一下（只有「正在通话中」才拦一下，等待接通时点取消直接走）──
    const callHangup = () => {
      if (_callUi.state === "active") {
        _callUi.min = false;
        _callUi.hangConfirm = true;
        return;
      }
      endCall();
    };
    const callHangupOk = () => {
      _callUi.hangConfirm = false;
      endCall();
    };
    const callHangupCancel = () => {
      _callUi.hangConfirm = false;
    };
    // ── 群聊：逐成员静音（静音的人不会再说话，但他还在通话里）──
    const callToggleMemberMute = _id => {
      const _list = _callUi.mutedIds || [];
      const _i = _list.indexOf(_id);
      if (_i >= 0) {
        _list.splice(_i, 1);
      } else {
        _list.push(_id);
      }
      _callUi.mutedIds = _list.slice();
      const _m = _0x490961.value.find(_c => _c.id === _id);
      _callHint((_i >= 0 ? "🔊 " : "🔇 ") + (_m ? _m.name : "这个人") + (_i >= 0 ? " 可以说话了" : " 被静音了，后面不会再说话"));
    };
    // ── 群聊：中途邀请一个人进来（照样按「群成员拒接概率」判）──
    const callInviteMember = _id => {
      const _p = _callPeerOf();
      if (!_p || !_p.isGroup || _callUi.state !== "active") {
        return;
      }
      if ((_callUi.joined || []).indexOf(_id) >= 0) {
        return;
      }
      const _m = _0x490961.value.find(_c => _c.id === _id);
      if (!_m) {
        return;
      }
      const _rate = ((_p.config || {}).callRejectEnabled === false) ? 0 : _0x523508((_p.config || {}).callRejectRate, 30);
      _callHint("📞 正在邀请 " + _m.name + "…");
      const _atId = _atTime(() => {
        if (!_callUi.open || _callUi.state !== "active") {
          return;
        }
        if (_hit(_rate, 30)) {
          if ((_callUi.rejected || []).indexOf(_id) < 0) {
            _callUi.rejected = (_callUi.rejected || []).concat([_id]);
          }
          _callPush({ from: "sys", body: _m.name + " 拒绝了邀请" });
          return;
        }
        _callUi.rejected = (_callUi.rejected || []).filter(_x => _x !== _id);
        _callUi.joined = (_callUi.joined || []).concat([_id]);
        _callPush({ from: "sys", body: _m.name + " 已加入通话" });
        // 刚进来的这位随后说一句（内容是聊天里同一套资源，被静音就不说）
        const _lists = _cardListsOf(_m).length ? _cardListsOf(_m) : _cardListsOf(_p);
        if (!_lists.length) {
          return;
        }
        const _one = _drawOne("call:" + _p.id + ":mem:" + _id, _lists);
        if (_one == null) {
          return;
        }
        const _t2 = _atTime(() => {
          if (!_callUi.open || _callUi.state !== "active") { return; }
          if ((_callUi.mutedIds || []).indexOf(_id) >= 0) { return; }
          _callPush({ from: "them", kind: "text", body: _one, name: _m.name, face: _m.face || "", uid: _id });
          _callSpeak(_id);
        }, 500 + Math.floor(Math.random() * 900));
        _callAtIds.push(_t2);
      }, 700 + Math.floor(Math.random() * 1200));
      _callAtIds.push(_atId);
    };
    // ── 群聊：只看某个人的发言 / 看全部 ──
    const callToggleFilter = _id => {
      _callUi.filterId = _callUi.filterId === _id ? "" : _id;
    };
    // ── 全屏通话背景（语音 / 视频各自独立保存，存进代码文件自身的存储逻辑里）──
    const _callBgUrl = computed(() => {
      return _callUi.kind === "video" ? (_0x2414f4.callBgVideo || "") : (_0x2414f4.callBgVoice || "");
    });
    const _callHasBg = computed(() => !!_callBgUrl.value);
    // ── 背景模糊 ↔ 清晰 ──
    // 视频通话开着摄像头时画面会铺满、盖住背景，切了也看不出来，所以这一行直接不显示
    const _callBlurToggleable = computed(() => {
      return !(_callUi.kind === "video" && _callUi.camOn) && !!_callUi.peerFace;
    });
    const _callBlurText = computed(() => {
      return (_callHasBg.value ? "设置的背景" : "默认背景") + (_callUi.bgBlur ? "清晰" : "模糊");
    });
    const callPickBg = () => {
      const _el = _callBgInput.value;
      if (!_el) {
        return;
      }
      try { _el.value = ""; } catch (_e) {}
      _el.click();
    };
    const onCallBgPick = _ev => {
      const _f = _ev && _ev.target && _ev.target.files && _ev.target.files[0];
      if (!_f) {
        return;
      }
      const _r = new FileReader();
      _r.onload = () => {
        const _u = String(_r.result || "");
        if (!_u) {
          return;
        }
        if (_callUi.kind === "video") {
          _0x2414f4.callBgVideo = _u;
        } else {
          _0x2414f4.callBgVoice = _u;
        }
        try { _0x3104df(); } catch (_e) {}
        _callHint("🖼 通话背景已保存，以后打" + (_callUi.kind === "video" ? "视频" : "语音") + "电话都用它");
      };
      try { _r.readAsDataURL(_f); } catch (_e) {}
    };
    const callClearBg = () => {
      if (_callUi.kind === "video") {
        _0x2414f4.callBgVideo = "";
      } else {
        _0x2414f4.callBgVoice = "";
      }
      try { _0x3104df(); } catch (_e) {}
      try { _0x2d5f6c("🧹", "已清除这个通话背景"); } catch (_e) {}
    };
    // ── 收起小窗 / 回到全屏 ──
    const callMinimize = () => {
      if (!_callUi.open) {
        return;
      }
      // 从小窗重新进入时从电话图标开始轮换
      _miniDomShowFace = false;
      _miniDomFaceIdx = 0;
      _callMiniTick = 0;
      _callUi.min = true;
      nextTick(() => { try { _callMiniDomPaint(); } catch (e) {} });
    };
    const callRestore = () => {
      // 回到全屏前把计时同步到当前，避免全屏显示的是收起前的旧时间
      if (_callUi.state === "active") {
        _callUi.elapsed = Math.max(0, Math.floor((Date.now() - (_callUi.startedAt || Date.now())) / 1000));
      }
      _callUi.min = false;
      nextTick(() => {
        _callSyncCam();
      });
    };
    const _callMiniStyle = computed(() => {
      if (_callUi.minX === null || _callUi.minY === null) {
        return {};
      }
      return { left: _callUi.minX + "px", top: _callUi.minY + "px", right: "auto", bottom: "auto" };
    });
    // ── 通话内拖动统一入口：指针事件 + 触摸事件双通道，先到的那条为准 ──
    //    部分安卓机型（如 OPPO / ColorOS 内核）只派发触摸事件、不派发指针事件，
    //    所以两条通道同时挂上并互相锁死，任何机型都能拖得动、也点得动
    const _dragPt = _ev =>
      (_ev && _ev.touches && _ev.touches[0]) ||
      (_ev && _ev.changedTouches && _ev.changedTouches[0]) ||
      _ev || {};
    const _callDragBind = (_move, _end, _onAbort) => {
      let _byPointer = false;
      let _done = false;
      const _detach = () => {
        window.removeEventListener("pointermove", _onPM);
        window.removeEventListener("pointerup", _onPU);
        window.removeEventListener("pointercancel", _onPC);
        window.removeEventListener("touchmove", _onTM);
        window.removeEventListener("touchend", _onTU);
        window.removeEventListener("touchcancel", _onTU);
      };
      const _pd = _ev => {
        if (_ev && _ev.cancelable) {
          try { _ev.preventDefault(); } catch (_e) {}
        }
      };
      // v1.0.136：异常收尾（看门狗 / pointercancel 后系统不派抬手）必须把拖动标志也清掉，
      // 否则 _miniDrag/_selfDrag 永久卡在对象上，之后每次 callMiniDragStart 都被 if(_miniDrag)return 拦下
      // → 小窗再也拖不动、也点不回全屏。用外部传入的清理回调，不触发点击。
      const _abort = () => {
        if (_done) { return; }
        _done = true;
        _detach();
        try { if (_onAbort) { _onAbort(); } } catch (_e) {}
      };
      const _finish = () => {
        if (_done) { return; }
        _done = true;
        clearTimeout(_wd);
        _detach();
        _end();
      };
      const _onPM = _ev => {
        _byPointer = true;
        _pd(_ev);
        _move(_ev.clientX, _ev.clientY);
      };
      const _onPU = _ev => {
        _pd(_ev);
        _finish();
      };
      const _onPC = () => {
        // v1.0.136：指针被系统接管时直接按异常收尾处理并清标志，
        // 不再「摘掉 pointer 通道等 touch 接手」——很多机型根本不会补派 touch，旧写法会卡死。
        _abort();
      };
      const _onTM = _ev => {
        if (_byPointer) { return; }
        _pd(_ev);
        const _t = _dragPt(_ev);
        _move(_t.clientX, _t.clientY);
      };
      const _onTU = () => {
        if (_byPointer) { return; }
        _finish();
      };
      window.addEventListener("pointermove", _onPM);
      window.addEventListener("pointerup", _onPU);
      window.addEventListener("pointercancel", _onPC);
      window.addEventListener("touchmove", _onTM, { passive: false });
      window.addEventListener("touchend", _onTU);
      window.addEventListener("touchcancel", _onTU);
      const _wd = setTimeout(_abort, 8000);
    };
    const _callMiniMove = (_x, _y) => {
      const _d = _miniDrag;
      if (!_d) {
        return;
      }
      const _dx = _x - _d.sx;
      const _dy = _y - _d.sy;
      if (Math.abs(_dx) + Math.abs(_dy) > 6) {
        _d.moved = true;
      }
      _d.nx = Math.min(Math.max(4, _d.ox + _dx), Math.max(4, _d.lw - _d.w - 4));
      _d.ny = Math.min(Math.max(4, _d.oy + _dy), Math.max(4, _d.lh - _d.h - 4));
      if (!_d.el) {
        // 没有拿到小窗元素时退回响应式定位（保底）
        _callUi.minX = _d.nx;
        _callUi.minY = _d.ny;
        return;
      }
      // 直接写 transform，不走响应式，拖动期间不触发整页重渲染
      if (_d.raf) { return; }
      _d.raf = requestAnimationFrame(() => {
        _d.raf = 0;
        if (!_d.el) { return; }
        _d.el.style.transform = "translate3d(" + (_d.nx - _d.ox) + "px," + (_d.ny - _d.oy) + "px,0)";
      });
    };
    const _callMiniEnd = () => {
      const _d = _miniDrag;
      _miniDrag = null;
      if (!_d) { return; }
      if (_d.raf) { try { cancelAnimationFrame(_d.raf); } catch (e) {} _d.raf = 0; }
      if (_d.el) { try { _d.el.style.willChange = ""; } catch (e) {} }
      if (!_d.moved) {
        if (_d.el) { try { _d.el.style.transform = ""; } catch (e) {} }
        callRestore();
        return;
      }
      // 拖动结束才把最终位置写回状态（只触发一次渲染）
      if (_d.nx !== undefined && _d.nx !== null) { _callUi.minX = _d.nx; }
      if (_d.ny !== undefined && _d.ny !== null) { _callUi.minY = _d.ny; }
      // 等 left/top 更新到新位置后再清掉 transform，避免闪一下
      nextTick(() => { try { if (_d.el) { _d.el.style.transform = ""; } } catch (e) {} });
    };
    const callMiniDragStart = _ev => {
      if (_miniDrag) {
        return;
      }
      const _el = _ev.currentTarget;
      const _box = (_el.closest && _el.closest(".call-mini")) || _el;
      const _layer = _box.parentElement;
      if (!_layer) {
        return;
      }
      try {
        const _lr = _layer.getBoundingClientRect();
        const _cr = _box.getBoundingClientRect();
        _callUi.minX = _cr.left - _lr.left;
        _callUi.minY = _cr.top - _lr.top;
        const _p0 = _dragPt(_ev);
        _miniDrag = {
          sx: _p0.clientX,
          sy: _p0.clientY,
          ox: _callUi.minX,
          oy: _callUi.minY,
          nx: _callUi.minX,
          ny: _callUi.minY,
          w: _cr.width,
          h: _cr.height,
          lw: _lr.width,
          lh: _lr.height,
          el: _box,
          raf: 0,
          moved: false
        };
        try { _box.style.willChange = "transform"; } catch (e) {}
        _callDragBind(_callMiniMove, _callMiniEnd, () => {
          const _d = _miniDrag;
          _miniDrag = null;
          if (_d) {
            if (_d.raf) { try { cancelAnimationFrame(_d.raf); } catch (e) {} }
            try { if (_d.el) { _d.el.style.transform = ""; _d.el.style.willChange = ""; } } catch (e) {}
          }
        });
      } catch (_e) {}
    };
    // ── 视频：自己小框点一下放大互切 / 可随意拖动 ──
    const _callSelfStyle = computed(() => ({
      transform: "translate(" + (_callUi.selfX || 0) + "px," + (_callUi.selfY || 0) + "px)"
    }));
    const _callSelfMove = (_x, _y) => {
      if (!_selfDrag) {
        return;
      }
      const _dx = _x - _selfDrag.sx;
      const _dy = _y - _selfDrag.sy;
      if (Math.abs(_dx) + Math.abs(_dy) > 6) {
        _selfDrag.moved = true;
      }
      _callUi.selfX = Math.min(0, Math.max(-(window.innerWidth - 120), _selfDrag.ox + _dx));
      _callUi.selfY = Math.max(-20, Math.min(Math.round(window.innerHeight * 0.42), _selfDrag.oy + _dy));
    };
    const _callSelfEnd = () => {
      const _d = _selfDrag;
      _selfDrag = null;
      if (_d && !_d.moved) {
        _callUi.selfBig = !_callUi.selfBig;
        nextTick(() => {
          _callSyncCam();
        });
      }
    };
    const callSelfDragStart = _ev => {
      if (_selfDrag) {
        return;
      }
      try {
        const _p0 = _dragPt(_ev);
        _selfDrag = {
          sx: _p0.clientX,
          sy: _p0.clientY,
          ox: _callUi.selfX || 0,
          oy: _callUi.selfY || 0,
          moved: false
        };
        _callDragBind(_callSelfMove, _callSelfEnd, () => { _selfDrag = null; });
      } catch (_e) {}
    };
    watch(() => _callUi.stream.length, () => {
      nextTick(() => {
        const _el = _callStreamEl.value;
        if (_el) {
          _el.scrollTop = _el.scrollHeight;
        }
      });
    });
    // ── 「对方主动打给我」调度：独立开关 + 独立间隔，1 秒心跳比对一次 ──
    //    改数值 / 改单位后会在 1 秒内被识别，并从那一刻起按新间隔重新计时
    const _callProReg = {};
    let _callProTimer = null;
    const _callProGapOf = _c => Math.max(5000, _0x47b851(_c.config.callProactiveGap || 30, _c.config.callProactiveGapUnit || "s"));
    const _callProRun = () => {
      const _now = Date.now();
      // 只遍历通讯录和群聊这两个列表，且第一件事就是甩掉「没开通主动来电」的会话，
      // 绝大多数联系人在这一秒里只是被跳过一次，不会产生任何计时或随机计算
      const _lists = [_0x490961.value, _0x12a8cd.value];
      for (let _li = 0; _li < _lists.length; _li++) {
        const _arr = _lists[_li];
        for (let _i = 0; _i < _arr.length; _i++) {
          const _c = _arr[_i];
          if (!_c || !_c.id) {
            continue;
          }
          const _cf = _c.config || {};
          const _id = _c.id;
          if (_c.sessionDeleted === true || !_anAliveId(_id) || _cf.callEnabled === false || !_cf.callProactive) {
            if (_callProReg[_id]) { delete _callProReg[_id]; }
            continue;
          }
          const _sig = String(_cf.callProactiveGap || 30) + "|" + String(_cf.callProactiveGapUnit || "s") + "|" + String(callProRate(_cf));
          const _st = _callProReg[_id];
          if (!_st || _st.sig !== _sig) {
            _callProReg[_id] = { sig: _sig, next: _now + _callProGapOf(_c) };
            continue;
          }
          if (_now < _st.next) {
            continue;
          }
          /* 到一个「通话间隔」就是一次机会：按用户设的概率掷一次，
             没掷中就等下一个间隔，不补打；0% 永远不打，100% 每个间隔都打 */
          _st.next = _now + _callProGapOf(_c);
          const _pRate = callProRate(_cf);
          if (_pRate <= 0) { continue; }
          if (_pRate < 100 && Math.random() * 100 >= _pRate) { continue; }
          try { incomingCall(_c); } catch (_e) {}
        }
      }
    };
    try {
      if (!_callProTimer) {
        _callProTimer = setInterval(_callProRun, 1000);
      }
    } catch (_e) {}
    const _0x135cb5 = _0x23a782 => {
      const _0x3f2fc3 = Array.from(_0x23a782.target.files || []);
      _0x23a782.target.value = "";
      if (!_0x3f2fc3.length) {
        return;
      }
      _memeBatchAdd(_0x3f2fc3, "mine");
      return;
      const _0x28f9f5 = _0x3f2fc3.length;
      const _0x269b0e = _0x3f2fc3.slice(0, _0x28f9f5);
      _0x269b0e.forEach(_0x4349f7 => {
        const _0x564d3b = new FileReader();
        _0x564d3b.onload = _0x4156c1 => {
          const _0x534884 = _0x4156c1.target.result;
          if (_0x4349f7.type === "image/gif") {
            // GIF 动图：跳过有损压缩，完整保留动图帧与透明通道
            _0x54c472.value.push({ id: Date.now().toString() + Math.random(), src: _0x534884, isGif: true });
            _0x3104df();
            return;
          }
          const _0x2efcdc = new Image();
          _0x2efcdc.onload = () => {
            const _0x48e2ac = document.createElement("canvas");
            let _0x7b26d9 = _0x2efcdc.width;
            let _0x1b62cc = _0x2efcdc.height;
            let _0x533002 = 400;
            if (_0x7b26d9 > _0x533002) {
              _0x1b62cc *= _0x533002 / _0x7b26d9;
              _0x7b26d9 = _0x533002;
            }
            _0x48e2ac.width = _0x7b26d9;
            _0x48e2ac.height = _0x1b62cc;
            _0x48e2ac.getContext("2d").drawImage(_0x2efcdc, 0, 0, _0x7b26d9, _0x1b62cc);
            _0x54c472.value.push({
              id: Date.now().toString() + Math.random(),
              src: _0x48e2ac.toDataURL("image/jpeg", 0.8)
            });
            _0x3104df();
          };
          _0x2efcdc.src = _0x534884;
        };
        _0x564d3b.readAsDataURL(_0x4349f7);
      });
      _0x23a782.target.value = "";
    };
    const _0x36ba61 = _0x244121 => {
      const _0x55d9a7 = _0x4093ab.value;
      if (!_0x55d9a7) {
        return;
      }
      const _0x39a059 = Array.from(_0x244121.target.files || []);
      _0x244121.target.value = "";
      if (!_0x39a059.length) {
        return;
      }
      _memeBatchAdd(_0x39a059, _0x55d9a7.id);
      return;
      if (!_0x55d9a7.config.contactMemes) {
        _0x55d9a7.config.contactMemes = [];
      }
      const _0x33e629 = _0x39a059.length;
      const _0x3d9d20 = _0x39a059.slice(0, _0x33e629);
      _0x3d9d20.forEach(_0x15d416 => {
        const _0x2f2480 = new FileReader();
        _0x2f2480.onload = _0xb1b3eb => {
          const _0x534885 = _0xb1b3eb.target.result;
          if (_0x15d416.type === "image/gif") {
            _0x55d9a7.config.contactMemes.push({ id: Date.now().toString() + Math.random(), src: _0x534885, isGif: true });
            _0x3104df();
            return;
          }
          const _0x4d04f5 = new Image();
          _0x4d04f5.onload = () => {
            const _0x176e2f = document.createElement("canvas");
            let _0x354019 = _0x4d04f5.width;
            let _0x323468 = _0x4d04f5.height;
            let _0x17620e = 400;
            if (_0x354019 > _0x17620e) {
              _0x323468 *= _0x17620e / _0x354019;
              _0x354019 = _0x17620e;
            }
            _0x176e2f.width = _0x354019;
            _0x176e2f.height = _0x323468;
            _0x176e2f.getContext("2d").drawImage(_0x4d04f5, 0, 0, _0x354019, _0x323468);
            _0x55d9a7.config.contactMemes.push({
              id: Date.now().toString() + Math.random(),
              src: _0x176e2f.toDataURL("image/jpeg", 0.8)
            });
            _0x3104df();
          };
          _0x4d04f5.src = _0x534885;
        };
        _0x2f2480.readAsDataURL(_0x15d416);
      });
      _0x244121.target.value = "";
    };
    const _0x4dbf89 = _0x2621e9 => {
      const _0x4d8a9a = _0x13e24c.value.indexOf(_0x2621e9);
      if (_0x4d8a9a >= 0) {
        _0x13e24c.value.splice(_0x4d8a9a, 1);
      } else {
        _0x13e24c.value.push(_0x2621e9);
      }
    };
    const _0x538f9b = () => {
      const _0x216ad4 = _0x4093ab.value;
      if (!_0x216ad4) {
        return;
      }
      const _0x160d92 = _0x216ad4.config.contactMemes || [];
      if (_0x13e24c.value.length === _0x160d92.length) {
        _0x13e24c.value = [];
      } else {
        _0x13e24c.value = _0x160d92.map(_0x4f04ea => _0x4f04ea.id);
      }
    };
    const _0x471fd3 = () => {
      const _0x5bba6b = _0x4093ab.value;
      if (!_0x5bba6b) {
        return;
      }
      _0x5bba6b.config.contactMemes = (_0x5bba6b.config.contactMemes || []).filter(_0x519e1b => !_0x13e24c.value.includes(_0x519e1b.id));
      _0x13e24c.value = [];
      _0x3104df();
    };
    const _0x357ae1 = (_0xbe700e, _0x134d70 = 200) => {
      return new Promise(_0x285943 => {
        // GIF 动图必须原图发送，不能被 canvas 重编码（否则会变成静态 JPEG）
        if (typeof _0xbe700e === "string" && (/^data:image\/gif/i.test(_0xbe700e) || /\.gif(\?|$)/i.test(_0xbe700e))) {
          _0x285943(_0xbe700e);
          return;
        }
        const _0x24275a = new Image();
        _0x24275a.onload = () => {
          if (_0x24275a.width <= _0x134d70) {
            _0x285943(_0xbe700e);
            return;
          }
          const _0x44c826 = document.createElement("canvas");
          const _0x11f57d = _0x134d70 / _0x24275a.width;
          _0x44c826.width = _0x134d70;
          _0x44c826.height = Math.round(_0x24275a.height * _0x11f57d);
          const _0x533c01 = _0x44c826.getContext("2d");
          _0x533c01.drawImage(_0x24275a, 0, 0, _0x44c826.width, _0x44c826.height);
          _0x285943(_0x44c826.toDataURL("image/jpeg", 0.8));
        };
        _0x24275a.onerror = () => _0x285943(_0xbe700e);
        _0x24275a.src = _0xbe700e;
      });
    };
    const _0x44300c = async _0x462885 => {
      const _0x454979 = _0x4093ab.value;
      if (!_0x454979) {
        return;
      }
      // v1.0.135：面板保持打开，可连着点发送；只有点面板外 / 切页面才收起
      const _0x59b93b = await _0x357ae1(_0x462885);
      const _0x396608 = Date.now().toString() + "_me_meme";
      _0x454979.messages.push({
        id: _0x396608,
        from: "me",
        kind: "image",
        isSticker: true,
        body: _0x59b93b,
        ts: Date.now(),
        state: "sent"
      });
      _0x454979.sessionDeleted = false;
      _0x2a7cbe();
      setTimeout(() => {
        const _0x6b8d23 = _0x454979.messages.find(_0x8226ef => _0x8226ef.id === _0x396608);
        if (_0x6b8d23) {
          _0x6b8d23.state = "read";
        }
      }, Math.random() * 1500 + 800);
      _0x452ab4.value = [];
      _0x3104df();
      // 用户自己点表情包发送 → 对方/群成员必定回一条
      setTimeout(() => { _forceThemReply(_0x454979); }, 300);
    };
    const _0x34ed7f = async _0x7e3add => {
      const _0xfd029 = _0x4093ab.value;
      if (!_0xfd029) {
        return;
      }
      // v1.0.135：面板保持打开，可连着点发送；只有点面板外 / 切页面才收起
      const _0x42db89 = await _0x357ae1(_0x7e3add);
      const _0x1116bd = Date.now().toString() + "_cm_me";
      const _0xmsg_cm = {
        id: _0x1116bd,
        from: "me",
        kind: "image",
        isSticker: true,
        body: _0x42db89,
        ts: Date.now(),
        state: "sent"
      };
      _0xfd029.messages.push(_0xmsg_cm);
      _0xfd029.sessionDeleted = false;
      _0x2a7cbe();
      // v1.0.103：表情包也是我发出去的消息，到点同样标已读，不然永远只显示一个勾
      setTimeout(() => {
        const _0xcm_rd = _0xfd029.messages.find(_0xcm_x => _0xcm_x.id === _0x1116bd);
        if (_0xcm_rd) { _0xcm_rd.state = "read"; }
      }, Math.random() * 1500 + 800);
      _0x3104df();
      // 用户点对方表情包发送 → 消息算「用户发送」，并且对方/群成员必定回一条
      setTimeout(() => { _forceThemReply(_0xfd029); }, 300);
    };
    const _0x4f7984 = _0x39fd63 => {
      const _0x459dc2 = _0x235699.value.indexOf(_0x39fd63);
      if (_0x459dc2 === -1) {
        _0x235699.value.push(_0x39fd63);
      } else {
        _0x235699.value.splice(_0x459dc2, 1);
      }
    };
    const _0x513199 = () => {
      if (_0x235699.value.length === _0x54c472.value.length) {
        _0x235699.value = [];
      } else {
        _0x235699.value = _0x54c472.value.map(_0x2501d5 => _0x2501d5.id);
      }
    };
    const _0x2b228c = () => {
      if (!_0x235699.value.length) {
        return;
      }
      _0x54c472.value = _0x54c472.value.filter(_0x37bb18 => !_0x235699.value.includes(_0x37bb18.id));
      _0x235699.value = [];
      if (!_0x54c472.value.length) {
        _0x1cd61f.value = false;
      }
      _0x3104df();
    };
    // ══════════════════════════════════════════════════════════════
    //  表情包「串行批量添加」
    //    以前一次性把选中的几十上百张图同时读进来解码：手机端会瞬间吃掉大量内存直接白屏。
    //    现在一张处理完再处理下一张，中途还会把进度显示出来，页面不会被卡死。
    //    每张先缩到长边 320 再入库，面板格子显示的就是这张压缩后的图（够清楚，不解原图）；
    //    另留一张 96 的小图给需要小图的地方（老数据打开面板时会自动补上）。
    // ══════════════════════════════════════════════════════════════
    const _memeAddBusy = ref(false);
    const _memeAddDone = ref(0);
    const _memeAddTotal = ref(0);
    // ══════════════════════════════════════════════════════════════
    //  图片入库前的统一压缩（私聊发图 / 朋友圈发图 / 表情包导入都走这里）
    //    手机相册的照片常是 4000×3000，解码一次就是几十 MB 的位图。
    //    以前「选几张就同时解码几张」，华为等内存管得紧的机型会直接把页面杀掉
    //    —— 表现就是发图时闪退、白屏、或者突然跳回联系人界面。
    //    现在一次只解码一张，先缩到指定长边，再从同一张画布顺手做一张缩略图给列表用。
    // ══════════════════════════════════════════════════════════════
    const _imgPrep = (_file, _side, _q, _tSide) => new Promise(_res => {
      let _url = "";
      let _done = false;
      let _to = null;
      const _fin = _out => {
        if (_done) { return; }
        _done = true;
        try { if (_to) { clearTimeout(_to); } } catch (e) {}
        _to = null;
        // App 内嵌浏览器个别内核在图片还没吃完临时地址时就释放，会显示成白图：推迟一会儿再放
        try { const _u = _url; if (_u) { setTimeout(() => { try { URL.revokeObjectURL(_u); } catch (e) {} }, 1500); } } catch (e) {}
        _url = "";
        _res(_out);
      };
      // 极个别内核拿不到临时地址（被应用拦了），退一步直接读文件——只对小图这么做，大图不冒这个险
      const _byReader = () => {
        if (_done) { return; }
        const _ft = String(_file.type || "").toLowerCase();
        const _badType = _ft && !/^image\/(jpe?g|png|webp|gif|bmp)$/.test(_ft);
        if (_badType || (_file.size || 0) > 800 * 1024) { _fin(null); return; }
        _to = setTimeout(() => { _fin(null); }, 20000);
        const _rd = new FileReader();
        _rd.onload = _e => _fin({ src: String((_e.target && _e.target.result) || ""), thumb: "" });
        _rd.onerror = () => _fin(null);
        try { _rd.readAsDataURL(_file); } catch (e) { _fin(null); }
      };
      if (!_file) { _fin(null); return; }
      // GIF 动图必须原样保留（过一遍画布会变成静态图）
      if (_file.type === "image/gif" || /\.gif$/i.test(_file.name || "")) {
        const _rd = new FileReader();
        _rd.onload = _e => _fin({ src: String((_e.target && _e.target.result) || ""), thumb: "" });
        _rd.onerror = () => _fin(null);
        try { _rd.readAsDataURL(_file); } catch (e) { _fin(null); }
        return;
      }
      // 把一张已解码的图源（Image 或 ImageBitmap）按长边缩到 _side，导出 jpeg，顺手出缩略图
      const _export = (_img, _w0, _h0, _cb) => {
        let _cv = null;
        let _cv2 = null;
        try {
          const _s = Math.min(1, _side / Math.max(_w0, _h0));
          const _w = Math.max(1, Math.round(_w0 * _s));
          const _h = Math.max(1, Math.round(_h0 * _s));
          _cv = document.createElement("canvas");
          _cv.width = _w;
          _cv.height = _h;
          const _ctx = _cv.getContext("2d");
          // 个别安卓（尤其 vivo）内存紧张时 getContext 会返回 null，别硬画导致白屏
          if (!_ctx) { _cb(null); return; }
          _ctx.drawImage(_img, 0, 0, _w, _h);
          const _src = _cv.toDataURL("image/jpeg", _q);
          if (!_src || _src.length < 64) { _cb(null); return; }
          let _thumb = "";
          if (_tSide) {
            const _s2 = Math.min(1, _tSide / Math.max(_w, _h));
            _cv2 = document.createElement("canvas");
            _cv2.width = Math.max(1, Math.round(_w * _s2));
            _cv2.height = Math.max(1, Math.round(_h * _s2));
            const _ctx2 = _cv2.getContext("2d");
            if (_ctx2) {
              _ctx2.drawImage(_cv, 0, 0, _cv2.width, _cv2.height);
              _thumb = _cv2.toDataURL("image/jpeg", 0.62);
            }
          }
          _cb({ src: _src, thumb: _thumb });
        } catch (e) {
          _cb(null);
        } finally {
          // 立刻把画布尺寸归零，别把位图一直攥在内存里（vivo 等机型内存吃紧，否则容易白屏）
          try { if (_cv) { _cv.width = 1; _cv.height = 1; } } catch (e) {}
          try { if (_cv2) { _cv2.width = 1; _cv2.height = 1; } } catch (e) {}
        }
      };
      // 兜底老路径：Image + createObjectURL（部分旧内核 / 不支持 createImageBitmap 时走这里）
      const _fallback = () => {
        if (_done) { return; }
        try { if (_to) { clearTimeout(_to); } _to = null; } catch (e) {}
        try { _url = URL.createObjectURL(_file); } catch (e) { _url = ""; }
        if (!_url) { _byReader(); return; }
        const _im = new Image();
        _im.onload = () => {
          _export(_im, _im.naturalWidth || _im.width || _side, _im.naturalHeight || _im.height || _side, _out => {
            try { _im.onload = null; _im.onerror = null; _im.src = ""; } catch (e) {}
            if (_out) { _fin(_out); } else { _byReader(); }
          });
        };
        _to = setTimeout(() => { _fin(null); }, 20000);
        _im.onerror = () => { _byReader(); };
        _im.src = _url;
      };
      // 优先 createImageBitmap：直接解码成位图、用完即 close，内存峰值远低于 new Image()，
      // 且支持 HEIC / HEIF（vivo 等安卓机相册经常返回 HEIC，老 Image 路径解码不了就会上传失败 / 白屏）。
      if (typeof createImageBitmap === 'function') {
        _to = setTimeout(() => { _fin(null); }, 20000);
        try {
          createImageBitmap(_file).then(_bmp => {
            if (!_bmp) { _fallback(); return; }
            _export(_bmp, _bmp.width || _side, _bmp.height || _side, _out => {
              try { _bmp.close && _bmp.close(); } catch (e) {}
              if (_out) { _fin(_out); } else { _fallback(); }
            });
          }).catch(() => { _fallback(); });
          return;
        } catch (e) { /* 落到兜底 */ }
      }
      _fallback();
    });
    const _memeThumbOf = (_src, _cb) => {
      const _im = new Image();
      let _done = false;
      const _fin = _t => {
        if (_done) { return; }
        _done = true;
        _cb(_t || null);
      };
      _im.onload = () => {
        try {
          const _w0 = _im.width || 120;
          const _h0 = _im.height || 120;
          const _s = Math.min(1, 120 / Math.max(_w0, _h0));
          const _w = Math.max(1, Math.round(_w0 * _s));
          const _h = Math.max(1, Math.round(_h0 * _s));
          const _cv = document.createElement("canvas");
          _cv.width = _w;
          _cv.height = _h;
          _cv.getContext("2d").drawImage(_im, 0, 0, _w, _h);
          const _t = _cv.toDataURL("image/jpeg", 0.7);
          _im.onload = null;
          _im.onerror = null;
          _im.src = "";
          _fin(_t);
        } catch (e) {
          _fin(null);
        }
      };
      _im.onerror = () => _fin(null);
      try { _im.src = _src; } catch (e) { _fin(null); }
    };
    // 私聊联系人在 contacts 数组里，群聊在另一个 groups 数组里，这里要一起找：
    // 群聊的 contactMemes 就是「群聊公共表情包库」（群成员发表情包时用的那份）。
    const _memeLibFind = _id => [..._0x490961.value, ..._0x12a8cd.value].find(_x => _x && _x.id === _id) || null;
    const _memeLibGet = _id => {
      if (_id === "mine") {
        return _0x54c472.value;
      }
      const _c = _memeLibFind(_id);
      if (!_c) {
        return [];
      }
      if (!_c.config) { _c.config = {}; }
      if (!Array.isArray(_c.config.contactMemes)) { _c.config.contactMemes = []; }
      return _c.config.contactMemes;
    };
    const _memeLibSet = (_id, _v) => {
      if (_id === "mine") {
        _0x54c472.value = _v;
        return;
      }
      const _c = _memeLibFind(_id);
      if (_c) {
        if (!_c.config) { _c.config = {}; }
        _c.config.contactMemes = _v;
      }
    };
    const _memeLibName = _id => {
      if (_id === "mine") { return "「我的表情包」"; }
      const _c = _memeLibFind(_id);
      if (!_c) { return "（该库已不存在）"; }
      return _c.isGroup ? ("群聊「" + _c.name + "」的公共表情包库") : ("「" + _c.name + "」的表情包库");
    };
    const _memeNewId = () => Date.now().toString() + Math.random();
    const _memeBatchAdd = (_files, _targetId) => {
      const _list = Array.from(_files || []);
      if (!_list.length) { return; }
      _memeAddBusy.value = true;
      _memeAddDone.value = 0;
      _memeAddTotal.value = _list.length;
      let _acc = [];
      let _fail = 0;
      let _newHead = 0;
      const _flush = () => {
        if (!_acc.length) { return; }
        const _lib = _memeLibGet(_targetId);
        _lib.splice(_newHead, 0, ..._acc);
        _newHead += _acc.length;
        _acc = [];
      };
      const _next = async _i => {
        if (_i >= _list.length) {
          _flush();
          _memeAddBusy.value = false;
          _memeAddDone.value = 0;
          _memeAddTotal.value = 0;
          _0x3104df();
          if (_fail > 0) {
            anAlert('提示', '有 ' + _fail + ' 张图片打不开（格式不支持或文件已损坏），这几张已经跳过，其余的都已加好。');
          }
          return;
        }
        const _f = _list[_i];
        // 长边 320 足够当表情用（面板格子显示的就是这张）；另做一张 96 的小图备用
        const _o = await _imgPrep(_f, 320, 0.78, 96);
        if (_o && _o.src) {
          const _it = { id: _memeNewId(), src: _o.src };
          if (_f.type === "image/gif" || /\.gif$/i.test(_f.name || "")) { _it.isGif = true; }
          if (_o.thumb) { _it.thumb = _o.thumb; }
          _acc.push(_it);
        } else {
          _fail++;
        }
        _memeAddDone.value = _i + 1;
        // 攒够 6 张再塞进列表：避免每加一张就让整页表情包重新渲染一遍
        if (_acc.length >= 6 || _i + 1 >= _list.length) { _flush(); }
        // 先让画面喘一口气再处理下一张：App 切到后台时定时器会被冻结、画面回调也可能不触发，
        // 所以两条路谁先来就用谁，保证 250ms 内一定继续往下走
        try {
          let _moved = false;
          const _step = () => { if (_moved) { return; } _moved = true; setTimeout(() => _next(_i + 1), 16); };
          requestAnimationFrame(_step);
          setTimeout(_step, 250);
        } catch (e) { setTimeout(() => _next(_i + 1), 16); }
      };
      _next(0);
    };    // ══════════════════════════════════════════════════════════════
    //  表情包转移 / 复制
    //    库的写法：'mine' = 我的表情包（全局）；联系人 / 群聊 / 群成员一律用它自己的 id
    //    （群聊的 contactMemes 就是「群聊公共表情包库」，群成员的是他私聊时的「对方表情包库」）
    // ══════════════════════════════════════════════════════════════
    const memeXfer = reactive({ show: false, src: "__cur__", dst: "", mode: "all", move: false, msg: "" });
    const _memeCurLibId = () => (_0x4e52a3.value === "mine" ? "mine" : (_0x4093ab.value ? _0x4093ab.value.id : "mine"));
    const _memeSelIds = _id => (_id === "mine" ? _0x235699.value : _0x13e24c.value);
    const memeXferCurLabel = computed(() => "当前打开的库：" + _memeLibName(_memeCurLibId()));
    const memeXferLibOptions = computed(() => {
      const _out = [{
        group: "全局",
        items: [{ id: "mine", label: "我的表情包（所有会话都能用）" }]
      }];
      const _priv = _0x490961.value.filter(_c => _c && _c.id);
      if (_priv.length) {
        _out.push({ group: "私聊联系人（他们的表情包库）", items: _priv.map(_c => ({ id: _c.id, label: _c.name })) });
      }
      const _grp = _0x12a8cd.value.filter(_c => _c && _c.id);
      if (_grp.length) {
        _out.push({ group: "群聊公共表情包库", items: _grp.map(_c => ({ id: _c.id, label: _c.name })) });
      }
      return _out;
    });
    const memeXferSrcCount = computed(() => {
      const _id = memeXfer.src === "__cur__" ? _memeCurLibId() : memeXfer.src;
      return _memeLibGet(_id).length;
    });
    const memeXferSelCount = computed(() => {
      const _id = memeXfer.src === "__cur__" ? _memeCurLibId() : memeXfer.src;
      const _sel = _memeSelIds(_id);
      if (!_sel.length) { return 0; }
      return _memeLibGet(_id).filter(_m => _sel.includes(_m.id)).length;
    });
    const memeXferSelDisabled = computed(() => memeXferSelCount.value === 0);
    const memeXferBtnLabel = computed(() => {
      const _n = _memeSelIds(_memeCurLibId()).length;
      return _n > 0 ? ("转移 / 复制(" + _n + ")") : "转移 / 复制";
    });
    const memeXferOpen = () => {
      memeXfer.src = "__cur__";
      memeXfer.dst = "";
      memeXfer.move = false;
      memeXfer.msg = "";
      memeXfer.mode = memeXferSelCount.value > 0 ? "sel" : "all";
      memeXfer.show = true;
    };
    watch(() => memeXfer.src, () => {
      memeXfer.msg = "";
      if (memeXferSelDisabled.value) { memeXfer.mode = "all"; }
    });
    const memeXferRun = () => {
      const _srcId = memeXfer.src === "__cur__" ? _memeCurLibId() : memeXfer.src;
      const _dstId = memeXfer.dst;
      if (!_dstId) {
        memeXfer.msg = "请先选择要转移到哪个表情包库（中间那个下拉框）。";
        return;
      }
      if (_dstId === _srcId) {
        memeXfer.msg = "来源和目标选的是同一个表情包库，不用转移。";
        return;
      }
      const _srcArr = _memeLibGet(_srcId);
      let _items = _srcArr.slice();
      if (memeXfer.mode === "sel") {
        const _sel = _memeSelIds(_srcId);
        _items = _srcArr.filter(_m => _sel.includes(_m.id));
      }
      if (!_items.length) {
        memeXfer.msg = "这个库里没有可转移的表情包。";
        return;
      }
      const _dstArr = _memeLibGet(_dstId);
      const _have = new Set();
      _dstArr.forEach(_m => { if (_m && _m.src) { _have.add(String(_m.src)); } });
      const _newItems = [];
      let _add = 0;
      let _skip = 0;
      _items.forEach(_m => {
        if (!_m || !_m.src) { return; }
        const _k = String(_m.src);
        if (_have.has(_k)) { _skip++; return; }
        const _cpy = { id: _memeNewId(), src: _m.src };
        if (_m.isGif) { _cpy.isGif = true; }
        if (_m.thumb) { _cpy.thumb = _m.thumb; }
        _newItems.push(_cpy);
        _have.add(_k);
        _add++;
      });
      if (_newItems.length) { _dstArr.unshift(..._newItems); }
      if (memeXfer.move) {
        const _ids = new Set(_items.filter(_m => _m && _m.id).map(_m => _m.id));
        _memeLibSet(_srcId, _srcArr.filter(_m => !_ids.has(_m.id)));
      }
      if (_srcId === _memeCurLibId()) {
        if (_srcId === "mine") { _0x235699.value = []; } else { _0x13e24c.value = []; }
      }
      if (_srcId === "mine" && !_0x54c472.value.length) { _0x1cd61f.value = false; }
      _0x3104df();
      memeXfer.msg = "✅ 已" + (memeXfer.move ? "转移" : "复制") + " " + _add + " 个表情包到"
        + _memeLibName(_dstId)
        + (_skip ? "（自动跳过 " + _skip + " 个两边重复的）" : "")
        + "，目标库现在共 " + _dstArr.length + " 个。";
    };
    // 老数据没有缩略图：面板打开时在后台一次补一点，不阻塞操作
    let _memeThumbTimer = null;
    const _memeThumbBackfill = () => {
      if (_memeThumbTimer) { return; }
      let _left = 120;
      const _tick = () => {
        _memeThumbTimer = setTimeout(() => {
          _memeThumbTimer = null;
          if (!_0x5c9621.value || _left <= 0) {
            if (_left <= 0) { _0x3104df(); }
            return;
          }
          const _arr = _memeLibGet(_memeCurLibId());
          const _m = _arr.find(_x => _x && _x.src && !("thumb" in _x));
          if (!_m) { return; }
          _left--;
          _memeThumbOf(_m.src, _t => {
            _m.thumb = _t || null;
            _tick();
          });
        }, 20);
      };
      _tick();
    };
    const _0xb19897 = ref(false);
    const _0x4c10ae = ref("");
    const _0x305064 = ref("");
    const _0x1c0f83 = ref("");
    const _0x3008cc = ref("");
    const _0x3359da = ref("card");
    const _0x3e19ae = ref(null);
    let _pokePickOpenedAt = 0;
    const _0x2c8213 = () => {
      const _0x2e3bea = _0x4093ab.value;
      if (!_0x2e3bea) {
        return;
      }
      if (_0x2e3bea.isGroup) {
        _0x3359da.value = "member";
        _0x3e19ae.value = null;
      } else {
        _0x3359da.value = "card";
      }
      _pokePickOpenedAt = Date.now();
      _0xb19897.value = true;
    };
    const _0x592935 = () => {
      const _0x433496 = _0x4093ab.value;
      if (!_0x433496) {
        return;
      }
      if (!_0x433496.config.pokeCards) {
        _0x433496.config.pokeCards = [];
      }
      const _0x180386 = _0x4c10ae.value.split("\n").map(_0x132e43 => _0x132e43.trim()).filter(Boolean);
      _0x180386.forEach(_0x58afbd => {
        if (_0x58afbd) {
          _0x433496.config.pokeCards.push(_0x58afbd);
        }
      });
      _0x4c10ae.value = "";
      _0x3104df();
    };
    const _0x418dd0 = () => {
      const _0x4d8ba7 = _0x4093ab.value;
      if (!_0x4d8ba7) {
        return;
      }
      if (!_0x4d8ba7.config.userPokeCards) {
        _0x4d8ba7.config.userPokeCards = [];
      }
      const _0x191622 = _0x305064.value.split("\n").map(_0x467ad6 => _0x467ad6.trim()).filter(Boolean);
      _0x191622.forEach(_0x3e5eef => {
        if (_0x3e5eef) {
          _0x4d8ba7.config.userPokeCards.push(_0x3e5eef);
        }
      });
      _0x305064.value = "";
      _0x3104df();
    };
    const _0x35407c = () => {
      const _0x5d8e2d = _0x4093ab.value;
      if (!_0x5d8e2d) {
        return;
      }
      if (!_0x5d8e2d.config.groupPokeToUserCards) {
        _0x5d8e2d.config.groupPokeToUserCards = [];
      }
      const _0xc4d617 = _0x1c0f83.value.split("\n").map(_0x21a07d => _0x21a07d.trim()).filter(Boolean);
      _0xc4d617.forEach(_0x4ed244 => {
        if (_0x4ed244) {
          _0x5d8e2d.config.groupPokeToUserCards.push(_0x4ed244);
        }
      });
      _0x1c0f83.value = "";
      _0x3104df();
    };
    const _0x49dd38 = () => {
      const _0x392d31 = _0x4093ab.value;
      if (!_0x392d31) {
        return;
      }
      if (!_0x392d31.config.groupPokeMemberCards) {
        _0x392d31.config.groupPokeMemberCards = [];
      }
      const _0x5ad159 = _0x3008cc.value.split("\n").map(_0x5355ee => _0x5355ee.trim()).filter(Boolean);
      _0x5ad159.forEach(_0xa4a6b0 => {
        if (_0xa4a6b0) {
          _0x392d31.config.groupPokeMemberCards.push(_0xa4a6b0);
        }
      });
      _0x3008cc.value = "";
      _0x3104df();
    };
    const _0x37f425 = _0x19ba24 => {
      // 刚展开面板的 320ms 内忽略点击，挡住移动端展开瞬间补发的幽灵点击
      if (Date.now() - _pokePickOpenedAt < 320) {
        return;
      }
      const _0x137014 = _0x4093ab.value;
      if (!_0x137014) {
        return;
      }
      _0xb19897.value = false;
      let _0x1aa545;
      if (_0x137014.isGroup && _0x3e19ae.value) {
        const _0x958137 = _0x419914(_0x3e19ae.value);
        _0x1aa545 = _0x19ba24 ? "" + _0x2c9b17.name + _0x19ba24 : _0x2c9b17.name + "拍了拍" + _0x958137;
      } else if (!_0x137014.isGroup) {
        _0x1aa545 = _0x19ba24 ? "" + _0x2c9b17.name + _0x19ba24 : _0x2c9b17.name + "拍了拍" + _0x137014.name;
      } else {
        _0x1aa545 = _0x19ba24 ? "" + _0x2c9b17.name + _0x19ba24 : _0x2c9b17.name + "发起了拍一拍";
      }
      _0x3e19ae.value = null;
      _0x3359da.value = "card";
      _0x137014.messages.push({
        id: _mkMid("poke"),
        from: "system",
        kind: "poke",
        body: _0x1aa545,
        card: _0x19ba24 || "",
        byMe: true,
        ts: Date.now()
      });
      _0x2a7cbe();
      _0x3104df();
    };
    // ── 消息 id：一律带随机尾号 ──
    //    以前多处只用「当前毫秒数」当 id，同一毫秒里生成的红包、退回提示会撞成同一个 id，
    //    列表按 id 渲染时就会把同一条翻来覆去显示成一串。现在统一加随机尾号，从根上不撞。
    const _mkMid = _tag => Date.now().toString() + "_" + (_tag || "m") + Math.random().toString(36).slice(2, 8);
    // ── 红包 / 转账去重：同一会话 10 秒内出现「同类型 + 同发送人 + 同金额 + 同备注」只留第一条 ──
    const _hbDupOf = (_c, _o) => {
      try {
        if (!_c || !Array.isArray(_c.messages)) { return false; }
        const _amtOf = _m => _m.kind === "hongbao" ? (_m.isGroup ? Number(_m.totalAmount) || 0 : Number(_m.amount) || 0) : Number(_m.amount) || 0;
        const _a = _amtOf(_o);
        const _t0 = _o.ts || Date.now();
        for (let _i = _c.messages.length - 1; _i >= 0; _i--) {
          const _m = _c.messages[_i];
          if (!_m || _m.kind !== _o.kind) { continue; }
          if (Math.abs(_t0 - (_m.ts || 0)) > 10000) { break; }
          if (!!_m.isGroup !== !!_o.isGroup) { continue; }
          if ((_m.senderId || "") !== (_o.senderId || "")) { continue; }
          if (_amtOf(_m) !== _a) { continue; }
          if ((_m.remark || null) !== (_o.remark || null)) { continue; }
          return true;
        }
      } catch (_e) {}
      return false;
    };
    // ── 系统提示去重：同一会话里刚出现过一模一样的提示，就不再重复推（默认 1 分钟内）──
    const _tipDupOf = (_c, _text, _win) => {
      try {
        if (!_c || !Array.isArray(_c.messages)) { return false; }
        const _now = Date.now();
        for (let _i = _c.messages.length - 1; _i >= 0; _i--) {
          const _m = _c.messages[_i];
          if (!_m) { continue; }
          if (_now - (_m.ts || 0) > (_win || 60000)) { break; }
          if (_m.from === "system" && _m.body === _text) { return true; }
        }
      } catch (_e) {}
      return false;
    };
    // ── 字卡输入框的「粘贴」兜底 ──
    //    部分安卓机型 / 打包外壳会把输入框的系统长按菜单屏蔽掉，长按弹不出「粘贴」。
    //    这里提供一个按钮，直接把剪贴板文字写进对应的输入框。
    const _readClipText = async () => {
      let _t = "";
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          _t = await navigator.clipboard.readText();
        }
      } catch (_e) { _t = ""; }
      if (!_t) {
        try {
          if (navigator.clipboard && navigator.clipboard.read) {
            const _its = await navigator.clipboard.read();
            for (let _i = 0; _i < _its.length; _i++) {
              const _ty = (_its[_i].types || []).filter(_x => _x.indexOf("text") === 0)[0];
              if (_ty) {
                const _blob = await _its[_i].getType(_ty);
                _t = await _blob.text();
                if (_t) { break; }
              }
            }
          }
        } catch (_e) {}
      }
      return String(_t || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    };
    // 把新内容接到已有内容后面，中间只留一个换行
    const pasteJoin = (_cur, _add) => {
      const _c = String(_cur == null ? "" : _cur).replace(/\s+$/, "");
      const _a = String(_add == null ? "" : _add).replace(/^\s+/, "");
      if (!_c) { return _a; }
      if (!_a) { return _c; }
      return _c + "\n" + _a;
    };
    const pasteIntoText = async (_apply) => {
      let _t = "";
      try { _t = await _readClipText(); } catch (_e) { _t = ""; }
      if (!_t) {
        try {
          anAlert("没读到剪贴板",
            "系统没有把剪贴板内容交给本应用。\n可以长按输入框，用系统自带的「粘贴」；\n如果长按还是没有菜单，就先换个方式把字打进去。");
        } catch (_e) {}
        return "";
      }
      try { if (typeof _apply === "function") { _apply(_t); } } catch (_e) {}
      return _t;
    };
    const _0x2f6b5d = _0x175221 => {
      if (!_0x175221) {
        return;
      }
      if (_0x175221.isGroup) {
        if (!_0x175221.config.groupPokeEnabled) {
          return;
        }
        const _0x2ecc6b = (_0x175221.memberIds || []).map(_0x5e83e4 => _0x490961.value.find(_0x2c2d28 => _0x2c2d28.id === _0x5e83e4)).filter(Boolean);
        if (!_0x2ecc6b.length) {
          return;
        }
        const _0x1bdbfa = _0x2ecc6b[Math.floor(Math.random() * _0x2ecc6b.length)];
        const _0x16d5b4 = _0x419914(_0x1bdbfa.id);
        const _0x2cdcee = _0x523508(_0x175221.config.groupPokeRate, 30);
        if (_ratioHit(_0x175221, "poke_group_user", _0x175221.config.groupPokeRate, 30)) {
          const _0x387549 = _0x175221.config.groupPokeToUserCards || [];
          // 随机抽取增强：群成员拍我字卡按轮转队列均匀抽取
          const _0x2ff3f6 = _0x387549.length ? _drawOne("poke:grp:" + _0x175221.id + ":touser", [_0x387549]) : null;
          const _0x58ba4c = _0x2ff3f6 ? "" + _0x16d5b4 + _0x2ff3f6 : _0x16d5b4 + "拍了拍你";
          setTimeout(() => {
            _0x175221.messages.push({
              id: _mkMid("poke"),
              from: "system",
              kind: "poke",
              body: _0x58ba4c,
              card: _0x2ff3f6 || "",
              byMe: false,
              ts: Date.now()
            });
            try {
              sendSimpleNotification(_0x175221.name || '群聊', _0x58ba4c, { contactId: _0x175221.id });
            } catch(e) {}
            if (_0x4093ab.value && _0x4093ab.value.id === _0x175221.id) {
              _0x2a7cbe();
            }
            _0x3104df();
          }, Math.random() * 600 + 200);
        }
        const _0x34fc9d = _0x523508(_0x175221.config.groupPokeMemberRate, 20);
        if (_0x2ecc6b.length >= 2 && _ratioHit(_0x175221, "poke_group_member", _0x175221.config.groupPokeMemberRate, 20)) {
          const _0x12f74c = _0x2ecc6b.filter(_0x3b60b1 => _0x3b60b1.id !== _0x1bdbfa.id);
          const _0x2ba434 = _0x12f74c[Math.floor(Math.random() * _0x12f74c.length)];
          const _0x1dcbaf = _0x419914(_0x2ba434.id);
          const _0x415501 = _0x175221.config.groupPokeMemberCards || [];
          // 随机抽取增强：群成员互拍字卡按轮转队列均匀抽取
          const _0x3a33c0 = _0x415501.length ? _drawOne("poke:grp:" + _0x175221.id + ":member", [_0x415501]) : null;
          const _0x4a552d = _0x3a33c0 ? "" + _0x16d5b4 + _0x3a33c0 : _0x16d5b4 + "拍了拍" + _0x1dcbaf;
          setTimeout(() => {
            _0x175221.messages.push({
              id: _mkMid("poke"),
              from: "system",
              kind: "poke",
              body: _0x4a552d,
              card: _0x3a33c0 || "",
              byMe: false,
              ts: Date.now()
            });
            try {
              sendSimpleNotification(_0x175221.name || '群聊', _0x4a552d, { contactId: _0x175221.id });
            } catch(e) {}
            if (_0x4093ab.value && _0x4093ab.value.id === _0x175221.id) {
              _0x2a7cbe();
            }
            _0x3104df();
          }, Math.random() * 800 + 400);
        }
      } else {
        if (!_0x175221.config.pokeEnabled) {
          return;
        }
        const _0x4aa39a = _0x523508(_0x175221.config.pokeRate, 30);
        if (!_ratioHit(_0x175221, "poke_private", _0x175221.config.pokeRate, 30)) {
          return;
        }
        const _0x4f7525 = _0x175221.config.pokeCards || [];
        // 随机抽取增强：私聊拍一拍字卡按轮转队列均匀抽取
        const _0x4798c5 = _0x4f7525.length ? _drawOne("poke:priv:" + _0x175221.id, [_0x4f7525]) : null;
        const _0x5793f6 = _0x4798c5 ? "" + _0x175221.name + _0x4798c5 : _0x175221.name + "拍了拍你";
        setTimeout(() => {
          _0x175221.messages.push({
            id: _mkMid("poke"),
            from: "system",
            kind: "poke",
            body: _0x5793f6,
            card: _0x4798c5 || "",
            byMe: false,
            ts: Date.now()
          });
          try {
            sendSimpleNotification(_0x175221.name, _0x5793f6, { contactId: _0x175221.id });
          } catch(e) {}
          if (_0x4093ab.value && _0x4093ab.value.id === _0x175221.id) {
            _0x2a7cbe();
          }
          _0x3104df();
        }, Math.random() * 800 + 200);
      }
    };
    const _0x3aef3b = reactive({
      show: false,
      amount: "",
      remark: "",
      count: 1,
      targetIds: []
    });
    const _0x54406f = reactive({
      show: false,
      msg: null,
      isGroup: false,
      senderName: ""
    });
    const _0x3470d4 = () => {
      _0x3aef3b.amount = "";
      _0x3aef3b.remark = "";
      _0x3aef3b.count = 1;
      _0x3aef3b.targetIds = [];
      _0x3aef3b.show = true;
    };
    const _0x3dff0a = _0x149bdb => {
      const _0x5d033f = _0x3aef3b.targetIds.indexOf(_0x149bdb);
      if (_0x5d033f === -1) {
        _0x3aef3b.targetIds.push(_0x149bdb);
      } else {
        _0x3aef3b.targetIds.splice(_0x5d033f, 1);
      }
      if (_0x3aef3b.targetIds.length > 0) {
        _0x3aef3b.count = _0x3aef3b.targetIds.length;
      }
    };
    // 拆分群红包金额（拼手气）：保证 ① 每个红包至少 1 分 ② 所有红包加起来「精确等于」总金额
    //  原实现用 Math.max(1, ...) 强行保底，当份数多于总金额的分数时剩余值会变成负数，
    //  成员抢到那个「负红包」反而被倒扣钱；现在先给后面的红包留足 1 分，总额不足时退化平均分配。
    const _0x2a6a8c = (_0x3208de, _0x5eaa65) => {
      const _amountCents = Math.max(1, Math.round(Number(_0x3208de) * 100));
      const _n = Math.max(1, Math.floor(Number(_0x5eaa65) || 1));
      if (_n === 1) {
        return [_amountCents / 100];
      }
      if (_amountCents < _n) {
        const _flat = [];
        for (let _i = 0; _i < _n; _i++) {
          _flat.push(_i < _amountCents ? 0.01 : 0);
        }
        return _flat;
      }
      const _0x2ba927 = [];
      let _0xdd68ea = _amountCents;
      for (let _0x1919a0 = _n; _0x1919a0 > 1; _0x1919a0--) {
        const _maxTake = _0xdd68ea - (_0x1919a0 - 1);
        const _0x1063b4 = Math.floor(_0xdd68ea / _0x1919a0 * 2);
        let _0x517b24 = Math.floor(Math.random() * Math.max(1, _0x1063b4)) + 1;
        if (_0x517b24 > _maxTake) _0x517b24 = _maxTake;
        if (_0x517b24 < 1) _0x517b24 = 1;
        _0x2ba927.push(_0x517b24);
        _0xdd68ea -= _0x517b24;
      }
      _0x2ba927.push(_0xdd68ea);
      return _0x2ba927.map(_0x12a1ab => _0x12a1ab / 100);
    };
    const _0x3b54a4 = () => {
      if (_0x3aef3b.fromCall) { _callSendHbSubmit(); return; }
      const _0x134ba2 = _0x4093ab.value;
      if (!_0x134ba2) {
        return;
      }
      const _0x8d9e4f = Math.round(parseFloat(_0x3aef3b.amount) * 100) / 100;
      // 允许透支：余额不足时也照常发送，发送后余额直接变成负数（钱包页会显示负多少）
      if (!_0x8d9e4f || _0x8d9e4f <= 0) {
        return;
      }
      _balAdd(_0x2c9b17, -_0x8d9e4f);
      const _0x42283e = _0x3aef3b.remark.trim();
      const _0x54b444 = [..._0x3aef3b.targetIds];
      _0x3aef3b.show = false;
      if (_0x134ba2.isGroup) {
        const _0x579aca = _0x54b444.length > 0 ? _0x54b444.length : Math.max(1, Math.min(_0x3aef3b.count || 1, (_0x134ba2.memberIds || []).length || 10));
        const _0x5934fa = (_0x134ba2.memberIds || []).map(_0x1d7255 => _0x490961.value.find(_0x17ce8c => _0x17ce8c.id === _0x1d7255)).filter(Boolean);
        if (_0x54b444.length > 0) {
          // 按人数平分总额：最后一位承担凑整余数，保证每个人收到的钱加起来「精确等于」总额
          const _tfBase = Math.round(_0x8d9e4f / _0x54b444.length * 100) / 100;
          const _tfLast = Math.round((_0x8d9e4f - _tfBase * (_0x54b444.length - 1)) * 100) / 100;
          _0x54b444.forEach((_0x1e9d31, _0x1d77c9) => {
            const _0x39290d = _0x5934fa.find(_0x493b4f => _0x493b4f.id === _0x1e9d31);
            if (!_0x39290d) {
              return;
            }
            const _0x39c458 = _0x1d77c9 === _0x54b444.length - 1 ? _tfLast : _tfBase;
            const _0x358a55 = Date.now().toString() + "_tf_" + _0x1d77c9;
            _0x134ba2.messages.push({
              id: _0x358a55,
              from: "me",
              kind: "transfer",
              isGroup: false,
              amount: _0x39c458,
              remark: _0x42283e || null,
              ts: Date.now() + _0x1d77c9,
              state: "sent",
              received: false,
              returned: false,
              receiverName: _0x39290d.name,
              receiverId: _0x1e9d31,
              expireAt: Date.now() + 86400000
            });
            setTimeout(() => {
              const _0x447804 = _0x134ba2.messages.find(_0xe7024f => _0xe7024f.id === _0x358a55);
              if (_0x447804) {
                _0x447804.received = true;
                _balAdd(_0x39290d, _0x39c458);
              }
              _0x2a7cbe();
            }, Math.random() * 2000 + 800);
          });
          _0x2a7cbe();
        } else {
          const _0x578928 = _0x2a6a8c(_0x8d9e4f, _0x579aca);
          const _0x477403 = _mkMid("hbm");
          _0x134ba2.messages.push({
            id: _0x477403,
            from: "me",
            kind: "hongbao",
            isGroup: true,
            totalAmount: _0x8d9e4f,
            totalCount: _0x579aca,
            packets: [..._0x578928],
            grabs: [],
            targetIds: null,
            remark: _0x42283e || null,
            ts: Date.now(),
            state: "sent",
            returned: false,
            expireAt: Date.now() + 86400000
          });
          _0x2a7cbe();
          const _0xc092df = [..._0x5934fa].sort(() => Math.random() - 0.5).slice(0, _0x579aca);
          _0xc092df.forEach((_0x118b83, _0x4277a4) => {
            setTimeout(() => {
              const _0x42fd80 = _0x134ba2.messages.find(_0x1334c1 => _0x1334c1.id === _0x477403);
              if (!_0x42fd80 || _0x42fd80.grabs.length >= _0x42fd80.totalCount) {
                return;
              }
              const _0x1e08d6 = _0x42fd80.grabs.length;
              const _0x3df5a8 = _0x523508(_0x42fd80.packets[_0x1e08d6], _0x42fd80.packets[_0x42fd80.packets.length - 1]);
              _0x42fd80.grabs.push({
                who: _0x118b83.id,
                name: _0x118b83.name,
                face: _0x118b83.face || "",
                amt: _0x3df5a8,
                ts: Date.now(),
                best: false
              });
              const _0x58b49a = _0x42fd80.grabs.reduce((_0x2ec7c8, _0x582c50) => _0x582c50.amt > _0x2ec7c8.amt ? _0x582c50 : _0x2ec7c8, _0x42fd80.grabs[0]);
              _0x42fd80.grabs.forEach(_0x476ef6 => _0x476ef6.best = _0x476ef6 === _0x58b49a && _0x42fd80.grabs.length === _0x42fd80.totalCount);
              _0x118b83.balance = Math.round((_balOf(_0x118b83) + _0x3df5a8) * 100) / 100;
              if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x134ba2.id) {
                _0x134ba2.unread = (_0x134ba2.unread || 0) + 1;
              }
              _0x2a7cbe();
            }, (_0x4277a4 + 1) * (Math.random() * 2000 + 800));
          });
        }
      } else {
        const _0x5b41b4 = _mkMid("hbm");
        _0x134ba2.messages.push({
          id: _0x5b41b4,
          from: "me",
          kind: "hongbao",
          isGroup: false,
          amount: _0x8d9e4f,
          remark: _0x42283e || null,
          ts: Date.now(),
          state: "sent",
          received: false,
          returned: false,
          expireAt: Date.now() + 86400000
        });
        _0x2a7cbe();
        setTimeout(() => {
          const _0x345093 = _0x134ba2.messages.find(_0x12510f => _0x12510f.id === _0x5b41b4);
          if (_0x345093) {
            if (_0x134ba2.config.hbReturnEnabled && _hit(_0x134ba2.config.hbReturnRate, 0)) {
              _0x345093.returned = true;
              // 红包被退回 → 发送时扣掉的钱原路退回自己钱包
              _balAdd(_0x2c9b17, _0x8d9e4f);
              _0x134ba2.messages.push({
                id: _mkMid("hbrt"),
                from: "system",
                kind: "text",
                body: _0x134ba2.name + " 退回了红包",
                ts: Date.now(),
                state: "sent"
              });
            } else {
              _0x345093.received = true;
              _balAdd(_0x134ba2, _0x8d9e4f);
              const _0x4c3e38 = _0x134ba2.groups ? _0x134ba2.groups.flatMap(_0x740385 => !_isGrpOff(_0x740385) ? _0x740385.items : []) : [];
              if (_0x4c3e38.length > 0) {
                // 随机抽取增强：红包领取后的回字也跨分组均匀抽取
                const _0x251edc = _drawOne("hbpriv:" + _0x134ba2.id, _cardListsOf(_0x134ba2)) || (_0x4c3e38[Math.floor(Math.random() * _0x4c3e38.length)] || {}).text || "";
                _0x134ba2.messages.push({
                  id: _mkMid("hbthx"),
                  from: "them",
                  kind: "text",
                  body: _0x251edc,
                  ts: Date.now(),
                  state: "sent"
                });
                if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x134ba2.id) {
                  _0x134ba2.unread = (_0x134ba2.unread || 0) + 1;
                }
                _0x2a7cbe();
              }
            }
            _0x2a7cbe();
          }
        }, Math.random() * 2000 + 1000);
      }
    };
    const _0x4cd893 = _0x536f49 => {
      const _0x4f2506 = _0x4093ab.value;
      if (!_0x4f2506) {
        return;
      }
      if (_0x536f49.isGroup) {
        const _0x3d5b78 = _0x536f49.grabs && _0x536f49.grabs.find(_0x34742c => _0x34742c.who === "me");
        const _0x126c2d = _0x536f49.grabs && _0x536f49.grabs.length >= _0x536f49.totalCount;
        if (_0x536f49.from !== "me" && !_0x3d5b78 && !_0x126c2d) {
          const _0xfc9491 = new Set((_0x536f49.grabs || []).map((_0x3f4c18, _0x128eac) => _0x128eac));
          const _0xaaca4a = _0x536f49.packets.map((_0x1de8f2, _0x2d51e0) => ({
            p: _0x1de8f2,
            i: _0x2d51e0
          })).filter(_0x377418 => !_0xfc9491.has(_0x377418.i));
          const _0x1310fe = _0xaaca4a[Math.floor(Math.random() * _0xaaca4a.length)];
          const _0x56dffd = _0x1310fe ? _0x1310fe.p : _0x536f49.packets[_0x536f49.packets.length - 1];
          _0x536f49.grabs.push({
            who: "me",
            name: _0x2c9b17.name,
            face: _0x2c9b17.face || "",
            amt: _0x56dffd,
            ts: Date.now(),
            best: false
          });
          if (_0x536f49.grabs.length === _0x536f49.totalCount) {
            const _0x1bc193 = _0x536f49.grabs.reduce((_0x1efa32, _0xd387f0) => _0xd387f0.amt > _0x1efa32.amt ? _0xd387f0 : _0x1efa32, _0x536f49.grabs[0]);
            _0x536f49.grabs.forEach(_0x280396 => _0x280396.best = _0x280396 === _0x1bc193);
          }
          _balAdd(_0x2c9b17, _0x56dffd);
        }
        const _0x341700 = _0x536f49.from === "me" ? _0x2c9b17.name : _0x536f49.senderName || _0x4f2506.name;
        _0x54406f.show = true;
        _0x54406f.msg = _0x536f49;
        _0x54406f.isGroup = true;
        _0x54406f.senderName = _0x341700 + " 发出的红包";
      } else {
        if (_0x536f49.from === "them" && !_0x536f49.received && !_0x536f49.returned) {
          _0x9fabb4(_0x536f49);
        }
        _0x54406f.show = true;
        _0x54406f.msg = _0x536f49;
        _0x54406f.isGroup = false;
        _0x54406f.senderName = _0x536f49.from === "me" ? _0x2c9b17.name + " 发出的红包" : _0x4f2506.name + " 发出的红包";
      }
    };
    const _0x1fe710 = ["发个小红包", "辛苦了", "奖励你", "请你喝奶茶", "谢谢你", "加油！"];
    const _0x37e93a = _0x361469 => {
      if (!_0x361469.hbRemarks || !_0x361469.hbRemarks.length) {
        _0x361469.hbRemarks = [..._0x1fe710];
      }
    };
    const _0x5d810f = async () => {
      const _0x3bf615 = _0x4093ab.value;
      if (!_0x3bf615) {
        return;
      }
      _0x37e93a(_0x3bf615);
      const _0x2789c7 = (await anPromptAsync('提示', "新增红包备注：", ""));
      if (_0x2789c7 !== null && _0x2789c7.trim()) {
        _0x3bf615.hbRemarks.push(_0x2789c7.trim());
        _0x3104df();
      }
    };
    const _0x5aeed2 = async _0x44845c => {
      const _0x58c9db = _0x4093ab.value;
      if (!_0x58c9db) {
        return;
      }
      const _0x16960e = (await anPromptAsync('提示', "编辑红包备注：", _0x58c9db.hbRemarks[_0x44845c]));
      if (_0x16960e !== null && _0x16960e.trim()) {
        _0x58c9db.hbRemarks.splice(_0x44845c, 1, _0x16960e.trim());
        _0x3104df();
      }
    };
    const _0x16f307 = async _0xacd325 => {
      const _0x18bdba = _0x4093ab.value;
      if (!_0x18bdba) {
        return;
      }
      if ((await anConfirmAsync('提示', "确认删除此备注？", '确定', '取消'))) {
        _0x18bdba.hbRemarks.splice(_0xacd325, 1);
        _0x3104df();
      }
    };
    const _0x124851 = [520, 1314, 521, 999, 888, 666, 1000, 5200, 1314, 1880, 2880, 3880, 5200, 13140, 8880, 9990, 99999];
    const _0x38faea = () => {
      if (Math.random() < 0.5) {
        return _0x124851[Math.floor(Math.random() * _0x124851.length)];
      }
      return Math.round((Math.random() * 98 + 1) * 100) / 100;
    };
    // 从某个对象（联系人 / 群聊 / 群成员）的字卡库里抽一条文本，抽不到返回 null。
    // 用独立的抽取进度 key，不干扰聊天正文的抽卡顺序。
    const _hbCardDraw = (_owner, _scope) => {
      try {
        const _lists = _cardListsOf(_owner);
        if (!_lists.length) return null;
        const _t = _drawOne("hbrem:" + _scope + ":" + ((_owner && _owner.id) || "x"), _lists);
        return _t == null ? null : _t;
      } catch (e) {
        return null;
      }
    };
    // 生成一条红包备注。
    //   · 未开启「关联字卡库」→ 只从本会话的红包备注库抽取（保持原行为，随机 1~2 条拼接）
    //   · 已开启 → 先按用户设定的比例严格决定本次来源（字卡库 / 红包备注库；
    //              群聊为 群公共字卡库 / 成员私用字卡库 / 群红包备注库 三选一），
    //              再从对应库里抽一条；字卡库为空时自动落回红包备注库，不会出现空备注。
    // _sender 用于群聊：成员私用字卡库取「发红包的那个成员」的私用库。
    const _0x578797 = (_0x2d6eed, _sender) => {
      _0x37e93a(_0x2d6eed);
      const _0x472ec8 = _0x2d6eed.hbRemarks.length ? _0x2d6eed.hbRemarks : _0x1fe710;
      const _cfg = (_0x2d6eed && _0x2d6eed.config) || {};
      if (_cfg.hbRemarkLinkCards) {
        const _isGrp = !!_0x2d6eed.isGroup;
        let _src = null;
        if (_isGrp) {
          const _pub = _pct(_cfg.hbRemarkPubRate, 50);
          const _rest = Math.max(0, 100 - _pub);
          const _mem = Math.min(_pct(_cfg.hbRemarkMemRate, 30), _rest);
          _src = _ratioPick(_0x2d6eed, "hbremSrc", [
            { k: "pub", p: _pub },
            { k: "mem", p: _mem },
            { k: "remark", p: Math.max(0, _rest - _mem) }
          ]);
        } else {
          const _card = _pct(_cfg.hbRemarkCardRate, 50);
          _src = _ratioPick(_0x2d6eed, "hbremSrc", [
            { k: "card", p: _card },
            { k: "remark", p: Math.max(0, 100 - _card) }
          ]);
        }
        if (_src === "pub") {
          const _t = _hbCardDraw(_0x2d6eed, "grp-pub");
          if (_t) return _t;
        } else if (_src === "mem") {
          const _m = _sender || (_0x2d6eed.memberIds || [])
            .map(_id => _0x490961.value.find(_c => _c.id === _id))
            .filter(Boolean)[0];
          const _t = _hbCardDraw(_m, "grp-mem-" + _0x2d6eed.id);
          if (_t) return _t;
        } else if (_src === "card") {
          const _t = _hbCardDraw(_0x2d6eed, "pri");
          if (_t) return _t;
        }
      }
      const _0x38379a = _0x472ec8.length > 1 && Math.random() < 0.5 ? 2 : 1;
      const _0x36e0bd = [..._0x472ec8].sort(() => Math.random() - 0.5);
      return _0x36e0bd.slice(0, _0x38379a).join(" ");
    };
    // ── 「红包备注来源」占比的显示值（三种来源合计 100%）──
    //    私聊：字卡库 / 红包备注库 两项互补
    //    群聊：群公共字卡库 / 成员私用字卡库 / 群红包备注库 三项互补
    const hbRemarkSplit = computed(() => {
      const _c = _0x4093ab.value;
      const _cfg = (_c && _c.config) || {};
      if (!_c || !_c.isGroup) {
        const _card = Math.max(0, Math.min(100, Math.round(_pct(_cfg.hbRemarkCardRate, 50))));
        return { card: _card, remark: 100 - _card, pub: 0, mem: 0, grpRemark: 0 };
      }
      const _pub = Math.max(0, Math.min(100, Math.round(_pct(_cfg.hbRemarkPubRate, 50))));
      const _rest = 100 - _pub;
      let _mem = Math.max(0, Math.min(100, Math.round(_pct(_cfg.hbRemarkMemRate, 30))));
      if (_mem > _rest) _mem = _rest;
      return { card: 0, remark: 0, pub: _pub, mem: _mem, grpRemark: _rest - _mem };
    });
    // 拖动占比后校正数值（保证合计不超过 100%）并立即保存
    const syncHbRemarkRates = () => {
      const _c = _0x4093ab.value;
      if (!_c || !_c.config) return;
      const _cfg = _c.config;
      _cfg.hbRemarkCardRate = Math.max(0, Math.min(100, Math.round(_pct(_cfg.hbRemarkCardRate, 50))));
      const _pub = Math.max(0, Math.min(100, Math.round(_pct(_cfg.hbRemarkPubRate, 50))));
      _cfg.hbRemarkPubRate = _pub;
      let _mem = Math.max(0, Math.min(100, Math.round(_pct(_cfg.hbRemarkMemRate, 30))));
      if (_mem > 100 - _pub) _mem = 100 - _pub;
      _cfg.hbRemarkMemRate = _mem;
      try { _0x3104df(); } catch (e) {}
    };
    // 手动开关：红包备注是否关联字卡库
    const toggleHbRemarkLink = () => {
      const _c = _0x4093ab.value;
      if (!_c || !_c.config) return;
      const _cfg = _c.config;
      _cfg.hbRemarkLinkCards = !_cfg.hbRemarkLinkCards;
      if (_cfg.hbRemarkLinkCards) {
        if (_cfg.hbRemarkCardRate === undefined) _cfg.hbRemarkCardRate = 50;
        if (_cfg.hbRemarkPubRate === undefined) _cfg.hbRemarkPubRate = 50;
        if (_cfg.hbRemarkMemRate === undefined) _cfg.hbRemarkMemRate = 30;
      }
      syncHbRemarkRates();
      try { _showToast(_cfg.hbRemarkLinkCards ? '已开启：红包备注按设定比例从字卡库抽取' : '已关闭：红包备注只从红包备注库抽取'); } catch (e) {}
    };
    // ── 钱包金额工具 ──
    //    规则：发送红包/转账时「实时」从发送方余额里扣掉对应金额，对方领取时实时加到领取方；
    //    余额不够时不再拦截，允许透支，余额可以直接变成负数（钱包页会显示负多少）。
    //    注意：不能用 `balance || 9999.9`，因为 0 会被当成假值错误地显示成 9999.9。
    const _balOf = _c => {
      const _b = _c && _c.balance;
      return typeof _b === "number" && isFinite(_b) ? _b : 9999.9;
    };
    const _balAdd = (_c, _delta) => {
      if (!_c) return;
      const _d = Number(_delta);
      if (!isFinite(_d) || _d === 0) return;
      _c.balance = Math.round((_balOf(_c) + _d) * 100) / 100;
    };
    // 统一的钱包金额显示：负数显示成 -¥12.34
    const _money = _v => {
      const _n = Number(_v);
      if (!isFinite(_n)) return "¥0.00";
      return (_n < 0 ? "-¥" : "¥") + Math.abs(_n).toFixed(2);
    };
    const _0x9fabb4 = _0xdec532 => {
      if (_0xdec532.received) {
        return;
      }
      _0xdec532.received = true;
      _balAdd(_0x2c9b17, _0xdec532.amount);
    };
    const _0x494d67 = _0x17f59a => {
      if (!_0x17f59a) {
        return;
      }
      if (_0x17f59a.from === "them" && !_0x17f59a.received && !_0x17f59a.returned) {
        _0x17f59a.received = true;
        _balAdd(_0x2c9b17, _0x17f59a.amount);
        _0x2a7cbe();
      }
    };
    const _0x479685 = _0x277cbc => {
      if (_0x277cbc.received || _0x277cbc.returned) {
        return;
      }
      _0x277cbc.returned = true;
      const _0x3d64db = _0x4093ab.value;
      if (_0x3d64db) {
        // 用户把「对方发的红包」退回 → 发送时从对方扣掉的钱原路退回给对方
        if (_0x277cbc.from === "them") {
          const _hbBack = _0x277cbc.isGroup
            ? _0x490961.value.find(_m => _m.id === _0x277cbc.senderId)
            : _0x3d64db;
          const _hbTotal2 = typeof _0x277cbc.totalAmount === "number" ? _0x277cbc.totalAmount : Number(_0x277cbc.amount) || 0;
          const _hbGrab2 = Array.isArray(_0x277cbc.grabs) ? _0x277cbc.grabs.reduce((_s, _g) => _s + (Number(_g.amt) || 0), 0) : 0;
          const _hbLeft2 = Math.round((_hbTotal2 - _hbGrab2) * 100) / 100;
          if (_hbBack && _hbLeft2 > 0) _balAdd(_hbBack, _hbLeft2);
        }
        if (!_tipDupOf(_0x3d64db, "你退回了红包")) {
          _0x3d64db.messages.push({
            id: _mkMid("hbret"),
            from: "system",
            kind: "text",
            body: "你退回了红包",
            ts: Date.now(),
            state: "sent"
          });
        }
        _0x2a7cbe();
      }
    };
    const _0x540b4e = () => {
      const _0x67f81c = Date.now();
      [..._0x490961.value, ..._0x12a8cd.value].forEach(_0x581d59 => {
        // 已删除的会话：不再产生任何自动消息（含红包过期提示），避免删掉的会话又冒出来
        if (_0x581d59.sessionDeleted === true) {
          return;
        }
        _0x581d59.messages.forEach(_0x3fcd47 => {
          // 红包 与 转账 都要处理：24 小时内没被领走的一律原路退回发送方
          if ((_0x3fcd47.kind === "hongbao" || _0x3fcd47.kind === "transfer") && !_0x3fcd47.received && !_0x3fcd47.returned && _0x3fcd47.expireAt && _0x67f81c > _0x3fcd47.expireAt) {
            _0x3fcd47.returned = true;
            // 过期退回：把红包里「还没被领走」的钱原路退回给发送方
            //   单聊红包金额在 amount；群红包总额在 totalAmount，已领走的记录在 grabs
            const _hbTotal = typeof _0x3fcd47.totalAmount === "number" ? _0x3fcd47.totalAmount : Number(_0x3fcd47.amount) || 0;
            const _hbGrabbed = Array.isArray(_0x3fcd47.grabs) ? _0x3fcd47.grabs.reduce((_s, _g) => _s + (Number(_g.amt) || 0), 0) : 0;
            const _hbLeft = Math.round((_hbTotal - (_0x3fcd47.isGroup ? _hbGrabbed : _0x3fcd47.received ? _hbTotal : 0)) * 100) / 100;
            const _expTip = _0x3fcd47.from === "me"
              ? "\"" + _0x581d59.name + "\" 未在24小时内领取，" + (_0x3fcd47.kind === "transfer" ? "转账已退回" : "红包已退回")
              : (_0x3fcd47.kind === "transfer" ? "转账已过期自动退回" : "红包已过期自动退回");
            if (_0x3fcd47.from === "me") {
              if (_hbLeft > 0) _balAdd(_0x2c9b17, _hbLeft);
            } else {
              // 对方发的红包 / 转账过期 → 未领走的金额退回给发送方（单聊是联系人本人，群聊按 senderId 找成员）
              const _hbSender = _0x3fcd47.isGroup ? _0x490961.value.find(_m => _m.id === _0x3fcd47.senderId) : _0x581d59;
              if (_hbSender && _hbLeft > 0) _balAdd(_hbSender, _hbLeft);
            }
            // 同一笔只提示一次：会话里刚出现过同样的退回提示就不再重复推
            if (!_tipDupOf(_0x581d59, _expTip, 120000)) {
              _0x581d59.messages.push({
                id: _mkMid("hbexp"),
                from: "system",
                kind: "text",
                body: _expTip,
                ts: Date.now(),
                state: "sent"
              });
            }
          }
        });
      });
    };
    const _0x5bfc9d = [{
      id: "text",
      label: "文字"
    }, {
      id: "imgtext",
      label: "图文"
    }, {
      id: "image",
      label: "纯图片"
    }, {
      id: "video",
      label: "视频"
    }, {
      id: "videotext",
      label: "视频+文字"
    }, {
      id: "music",
      label: "音乐"
    }];
    const _0x5b21a9 = ref("text");
    const _0x1383da = ref(null);
    const _0x480a43 = ref(null);
    const _0x360bb4 = ref("");
    const _0x4c18f5 = computed(() => {
      if (_0xbeb11c.value.length) {
        return "配上文字描述...";
      }
      if (_0x1383da.value) {
        return "给视频加个描述...";
      }
      if (_0x480a43.value) {
        return "分享你喜欢的音乐...";
      }
      return "这一刻的想法...";
    });
    const _0x4a4255 = computed(() => {
      if (_0x328c95.value.trim()) {
        return true;
      }
      if (_0xbeb11c.value.length) {
        return true;
      }
      if (_0x1383da.value) {
        return true;
      }
      if (_0x480a43.value) {
        return true;
      }
      return false;
    });
    const _0x29e55b = () => {
      _0x328c95.value = "";
      _0xbeb11c.value = [];
      _0x1383da.value = null;
      _0x480a43.value = null;
      _0x360bb4.value = "";
      _0x356127.value = null;
    };
    const playPyqVideo = async videoObj => {
      if (!videoObj) return;
      let playUrl = videoObj.url;
      if (!playUrl && videoObj.idbKey) {
        try {
          playUrl = await window._momentsMediaDB.getObjectURL(videoObj.idbKey);
          if (playUrl) videoObj.url = playUrl;
        } catch (e) {}
      }
      if (!playUrl) {
        anAlert('提示', '视频暂未就绪，请稍后重试');
        return;
      }
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.92);display:flex;align-items:center;justify-content:center;flex-direction:column;';
      const vid = document.createElement('video');
      vid.src = playUrl;
      vid.controls = true;
      vid.autoplay = true;
      vid.playsInline = true;
      vid.style.cssText = 'max-width:92%;max-height:80vh;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,0.5);';
      overlay.appendChild(vid);

      const closeBtn = document.createElement('div');
      closeBtn.innerHTML = '✕';
      closeBtn.style.cssText = 'position:absolute;top:20px;right:20px;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,0.25);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:18px;font-weight:bold;';
      closeBtn.onclick = () => { vid.pause(); overlay.remove(); };
      overlay.appendChild(closeBtn);

      overlay.onclick = e => {
        if (e.target === overlay) { vid.pause(); overlay.remove(); }
      };
      document.body.appendChild(overlay);
      vid.play().catch(() => {});
    };

    const restorePyqMediaURLs = async () => {
      if (!_0x45c508.value || !_0x45c508.value.length) return;
      for (const post of _0x45c508.value) {
        if (post.video && post.video.idbKey) {
          try {
            const u = await window._momentsMediaDB.getObjectURL(post.video.idbKey);
            if (u) post.video.url = u;
          } catch (e) {
            console.warn('恢复视频URL失败', post.video.idbKey, e);
          }
        }
      }
    };

    const _0x293baf = async _0x1a6c0f => {
      _anMediaGuard(30000);
      const file = _0x1a6c0f.target.files[0];
      if (!file) return;
      _0x1a6c0f.target.value = '';

      let toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;top:60px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.85);color:#fff;padding:10px 20px;border-radius:20px;font-size:13px;z-index:9999;display:flex;align-items:center;gap:8px;box-shadow:0 4px 16px rgba(0,0,0,0.2);';
      toastEl.innerHTML = '<span style="display:inline-block;width:14px;height:14px;border:2px solid rgba(255,255,255,0.3);border-top-color:#fff;border-radius:50%;animation:spin 0.8s linear infinite;"></span><span>⏳ 正在处理视频...</span>';
      document.body.appendChild(toastEl);

      try {
        const playURL = URL.createObjectURL(file);
        const idbKey = 'pyq_v_' + Date.now();
        /* v1.0.186 轻量路径：先落库，把重解码挪开，避免部分 WebView 在选完视频后被系统回收 */
        try { await window._momentsMediaDB.put(idbKey, file); } catch (e) { console.warn('视频入库异常', e); }

        let durationStr = '0:00';
        const vid = document.createElement('video');
        vid.preload = 'metadata';
        vid.muted = true;
        vid.playsInline = true;
        vid.playsinline = true;
        vid.src = playURL;
        await new Promise(r => {
          let _done = false;
          const _fin = () => { if (_done) return; _done = true; r(); };
          vid.onloadedmetadata = () => {
            const d = vid.duration || 0;
            durationStr = Math.floor(d / 60) + ':' + Math.round(d % 60).toString().padStart(2, '0');
            _fin();
          };
          vid.onerror = _fin;
          setTimeout(_fin, 2000);
        });
        /* 不再自动播放、不再用 canvas 截帧：这两步在低内存 WebView 上最容易把页面拖崩。
           封面留空，页面已有视频占位兜底，选中的视频照样能预览、能发、能播 */
        try { vid.removeAttribute('src'); vid.load(); } catch (e) {}
        _0x1383da.value = {
          idbKey: idbKey,
          url: playURL,
          cover: null,
          duration: durationStr,
          name: file.name
        };

        toastEl.innerHTML = '<span>✅ 视频已准备好</span>';
        setTimeout(() => { if (toastEl.parentNode) toastEl.remove(); }, 1500);
      } catch (err) {
        console.error('视频处理失败:', err);
        toastEl.innerHTML = '<span>❌ 视频处理失败</span>';
        setTimeout(() => { if (toastEl.parentNode) toastEl.remove(); }, 2000);
      } finally {
        _anMediaGuard(15000);
      }
    };
    const _0x33e1ca = _0x5ce490 => {
      const _0x2afe42 = _0x5ce490.target.files[0];
      if (!_0x2afe42) {
        return;
      }
      _0x5ce490.target.value = "";
      _0x480a43.value = {
        url: URL.createObjectURL(_0x2afe42),
        name: _0x2afe42.name
      };
    };
    const _0xe1334e = async () => {
      const _0x8048db = (await anPromptAsync('提示', "请输入位置：", _0x360bb4.value || ""));
      if (_0x8048db !== null) {
        _0x360bb4.value = _0x8048db.trim();
      }
    };
    const _0x396a8d = async () => {
      const _0x5724e9 = (await anPromptAsync('提示', "设置个性签名：", _0x5dc15f.bio || ""));
      if (_0x5724e9 !== null) {
        _0x5dc15f.bio = _0x5724e9.trim();
        _0x502407();
      }
    };
    const _0x256134 = ref(16);
    const _0x51a3f5 = ref(80);
    let _0x532a9f = false;
    let _0x24fe99 = 0;
    let _0x3c40cb = 0;
    let _0x2f134a = false;
    const _0x4063b0 = () => {
      _0x3d1a05.value = "moments-publish";
      _0x29e55b();
    };
    const _0x515713 = _0x5f42d9 => {
      const _0x187e32 = _0x45c508.value.find(_0x3e0064 => _0x3e0064.id === _0x5f42d9);
      if (!_0x187e32) {
        return;
      }
      _0x356127.value = _0x5f42d9;
      _0x328c95.value = _0x187e32.text || "";
      _0xbeb11c.value = [...(_0x187e32.images || [])];
      _0x5b21a9.value = _0x187e32.mode || "text";
      _0x360bb4.value = _0x187e32.location || "";
      _0x1383da.value = _0x187e32.video ? { ..._0x187e32.video } : null;
      _0x480a43.value = _0x187e32.music ? { ..._0x187e32.music } : null;
      _0x3d1a05.value = "moments-publish";
    };
    const _0x422fc9 = _0xc35f44 => {
      _0x532a9f = true;
      _0x2f134a = false;
      const _0x7f7935 = _0xc35f44.touches ? _0xc35f44.touches[0] : _0xc35f44;
      _0x24fe99 = _0x7f7935.clientX + _0x256134.value;
      _0x3c40cb = _0x7f7935.clientY + _0x51a3f5.value;
      const _0x5053ff = _0x33b52f => {
        if (!_0x532a9f) {
          return;
        }
        const _0x40901a = _0x33b52f.touches ? _0x33b52f.touches[0] : _0x33b52f;
        const _0x2cef2e = _0x24fe99 - _0x40901a.clientX;
        const _0x446290 = _0x3c40cb - _0x40901a.clientY;
        if (Math.abs(_0x2cef2e - _0x256134.value) > 5 || Math.abs(_0x446290 - _0x51a3f5.value) > 5) {
          _0x2f134a = true;
        }
        _0x256134.value = Math.max(8, Math.min(_0x2cef2e, window.innerWidth - 58));
        _0x51a3f5.value = Math.max(60, Math.min(_0x446290, window.innerHeight - 120));
      };
      const _0x48a2aa = _0x37ce4c => {
        _0x532a9f = false;
        if (!_0x2f134a && _0x37ce4c.type === "touchend") {
          _0x4063b0();
        }
        _0x2f134a = false;
        document.removeEventListener("mousemove", _0x5053ff);
        document.removeEventListener("mouseup", _0x48a2aa);
        document.removeEventListener("touchmove", _0x5053ff);
        document.removeEventListener("touchend", _0x48a2aa);
      };
      document.addEventListener("mousemove", _0x5053ff);
      document.addEventListener("mouseup", _0x48a2aa);
      document.addEventListener("touchmove", _0x5053ff, {
        passive: false
      });
      document.addEventListener("touchend", _0x48a2aa);
    };
    const _0x1ef7b9 = () => {
      _0x4063b0();
    };
    const _0xda4888 = ref("");
    const _0x3a981e = () => {
      _0xda4888.value = _0x2c9b17.balance.toFixed(2);
      _0x52bbee.value = "balance";
    };
    const _0x39de06 = () => {
      _0xda4888.value = _0x2c9b17.balance.toFixed(2);
      _0x52bbee.value = "walletBalance";
    };
    const _0x1006e6 = () => {
      const _0xad2b09 = parseFloat(_0xda4888.value);
      if (!isNaN(_0xad2b09)) {
        _0x2c9b17.balance = Math.round(_0xad2b09 * 100) / 100;
        _0x4e5d68();
      }
      _0x52bbee.value = "";
    };
    const _0x3f200a = ref("");
    const _0x34b690 = ref("");
    const _0x485474 = _0xc9e99c => {
      _0x3f200a.value = _0xc9e99c.id;
      _0x34b690.value = _balOf(_0xc9e99c).toFixed(2);
    };
    const _0x5cae76 = _0x53f90a => {
      const _0x165162 = parseFloat(_0x34b690.value);
      if (!isNaN(_0x165162)) {
        _0x53f90a.balance = Math.round(_0x165162 * 100) / 100;
        _0x4e5d68();
      }
      _0x3f200a.value = "";
    };
    const _0x48ace0 = ref(false);
    const _0x17631e = ref(false);
    const _0x467cf8 = ref(false);
    const _0x5e0b1d = ref(false);
    let isPyqLoaded = false;
    const _0x45c508 = ref([]);
    const _0x5470e8 = ref([]);
    const _0x5dc15f = reactive({
      cover: "",
      avatar: "",
      bio: ""
    });
    const _0x4a1026 = reactive({
      peerEnabled: false,
      peerLikeEnabled: true,
      peerLikeDelay: 30,
      peerLikeDelayUnit: "s",
      peerLikeRate: 60,
      peerCmtEnabled: true,
      peerCmtDelay: 60,
      peerCmtDelayUnit: "s",
      peerCmtRate: 40,
      peerCards: ["好漂亮！", "哈哈哈", "真不错", "羡慕了", "太好看了", "赞！", "好厉害", "笑死我了"],
      peerGroups: []
    });
    const _0x328c95 = ref("");
    const _0xbeb11c = ref([]);
    const _0x356127 = ref(null);
    const _0x21d5a1 = ref(null);
    const _0x1a42c1 = ref("");
    const _0x282054 = ref(null);
    const _0x4afdf2 = ref(null);
    let _0x52f513 = null;
    const _0x2d586b = ref("");
    const _0x417001 = ref([]);
    const _0x5455e0 = ref(false);
    const _0x3f8965 = ref(0);
    const _0x4667c0 = computed(() => {
      const _0x35950a = _0x2d586b.value.trim();
      if (!_0x35950a) {
        return _0x45c508.value;
      }
      return _0x45c508.value.filter(_0x27715b => (_0x27715b.text || "").includes(_0x35950a) || (_0x27715b.authorName || "").includes(_0x35950a));
    });
    const _0x56a502 = computed(() => _0x282054.value ? "回复 " + _0x282054.value : "评论...");
    const _0x2175f9 = computed(() => _0x45c508.value.filter(_0x33977b => _0x5470e8.value.includes(_0x33977b.id)));
    const _0x1eed7a = () => {
      const _0x223b2d = new Date();
      return _0x223b2d.getHours().toString().padStart(2, "0") + ":" + _0x223b2d.getMinutes().toString().padStart(2, "0");
    };
    let _anImporting = false;     // 导入过程中禁止自动存盘：内存还是半成品，抢先写会把刚导入的数据顶成空
    const _0x502407 = () => {
      if (_anImporting) {
        return;
      }
      if (!isPyqLoaded) {
        return;
      }
      try {
        window._anDM.save("pyqPosts", _0x45c508.value);
        window._anDM.save("pyqFavs", _0x5470e8.value);
        window._anDM.save("pyqProfile", { ..._0x5dc15f });
        window._anDM.save("pyqSettings", { ..._0x4a1026 });
        window._anDM.save("pyqLog", _0x417001.value.slice(0, 200));
      } catch (err) {
        console.warn('保存朋友圈数据异常:', err);
      }
    };
    const _0x5dbe66 = async () => {
      try {
        await _appDbReady;
      } catch (e) {}
      const _0x4428c0 = window._anDM;
      let _pyqLogMerged = false;
      try {
        const _0x4d53d2 = await _0x4428c0.getAsync("pyqPosts");
        if (_0x4d53d2 && Array.isArray(_0x4d53d2)) {
          _0x45c508.value = _0x4d53d2;
        }
        const _0x229801 = await _0x4428c0.getAsync("pyqFavs");
        if (_0x229801 && Array.isArray(_0x229801)) {
          _0x5470e8.value = _0x229801;
        }
        const _0x2e4e9e = await _0x4428c0.getAsync("pyqProfile");
        if (_0x2e4e9e && typeof _0x2e4e9e === "object") {
          Object.assign(_0x5dc15f, _0x2e4e9e);
        }
        const _0x541a94 = await _0x4428c0.getAsync("pyqSettings");
        if (_0x541a94 && typeof _0x541a94 === "object") {
          Object.assign(_0x4a1026, _0x541a94);
        }
        const _0x520ed2 = await _0x4428c0.getAsync("pyqLog");
        if (_0x520ed2 && Array.isArray(_0x520ed2)) {
          // v1.0.190 互动日志防丢：页面刚打开的头几秒，联系人自动点赞 / 评论可能已经记了几条，
          // 直接拿读回来的旧数据整段覆盖会把这几条当场抹掉 → 合并去重，内存里新的放前面。
          const _pend = Array.isArray(_0x417001.value) ? _0x417001.value.slice() : [];
          if (_pend.length) {
            const _lk = _x => _x ? [String(_x.type || ""), String(_x.who || ""), String(_x.target || ""), String(_x.time || ""), String(_x.text || "")].join("|") : "";
            const _seen = new Set(_pend.map(_lk));
            _0x417001.value = _pend.concat(_0x520ed2.filter(_x => !_seen.has(_lk(_x))));
            _pyqLogMerged = true;
          } else {
            _0x417001.value = _0x520ed2;
          }
        }
      } catch (err) {
        console.warn('加载朋友圈数据异常:', err);
      } finally {
        isPyqLoaded = true;
      }
      // 合并进来的那几条要立刻落盘，否则下一次启动又被旧数据盖掉
      if (_pyqLogMerged) { try { _0x502407(); } catch (e) {} }
      try {
        await restorePyqMediaURLs();
      } catch (e) {}
    };

    
    watch(_0x3d1a05, newV => {
      if (newV === 'data-manage') {
        calculateStorageStats();
      }
    });

    watch(_0x45c508, () => _0x502407(), { deep: true });
    watch(_0x5470e8, () => _0x502407(), { deep: true });
    watch(() => ({ ..._0x5dc15f }), () => _0x502407(), { deep: true });
    watch(() => ({ ..._0x4a1026 }), () => _0x502407(), { deep: true });
    const _0x417c86 = _0x5f157c => {
      const _0x5dd4ec = new Date(_0x5f157c);
      const _0x216bea = new Date();
      const _0x418ba2 = (_0x216bea - _0x5dd4ec) / 1000;
      if (_0x418ba2 < 60) {
        return "刚刚";
      }
      if (_0x418ba2 < 3600) {
        return Math.floor(_0x418ba2 / 60) + "分钟前";
      }
      if (_0x418ba2 < 86400) {
        return Math.floor(_0x418ba2 / 3600) + "小时前";
      }
      return _0x5dd4ec.getMonth() + 1 + "月" + _0x5dd4ec.getDate() + "日";
    };
    const _0x1e5c58 = async () => {
      if (!(await anConfirmAsync('提示', "确定清空所有朋友圈动态？此操作不可撤销", '确定', '取消'))) {
        return;
      }
      _0x45c508.value = [];
      _0x5470e8.value = [];
      _0x502407();
    };
    const _0x35af9c = (_0x4dc619 = null) => {
      _0x356127.value = _0x4dc619;
      if (_0x4dc619) {
        const _0x68cae8 = _0x45c508.value.find(_0x1f2a05 => _0x1f2a05.id === _0x4dc619);
        if (_0x68cae8) {
          _0x328c95.value = _0x68cae8.text;
          _0xbeb11c.value = [...(_0x68cae8.images || [])];
        }
      } else {
        _0x328c95.value = "";
        _0xbeb11c.value = [];
      }
      _0x467cf8.value = false;
    };
    const _0x3b7e02 = new Map();
    const _0x50154d = () => {
      if (!_0x4a4255.value) {
        return;
      }
      const _0x76e60c = {
        id: "p_" + Date.now(),
        authorId: "me",
        authorName: _0x2c9b17.name,
        authorAvatar: _0x5dc15f.avatar || _0x2c9b17.face || "",
        text: _0x328c95.value,
        images: [..._0xbeb11c.value],
        video: _0x1383da.value ? {
          idbKey: _0x1383da.value.idbKey,
          url: _0x1383da.value.url,
          cover: _0x1383da.value.cover || null,
          duration: _0x1383da.value.duration || '',
          name: _0x1383da.value.name
        } : null,
        music: _0x480a43.value ? {
          url: _0x480a43.value.url,
          name: _0x480a43.value.name
        } : null,
        location: _0x360bb4.value,
        mode: _0x5b21a9.value,
        ts: Date.now(),
        likes: [],
        comments: []
      };
      const _0x3b7e01 = _0x1b52cf => {
        if (!_0x1b52cf) {
          return;
        }
        _0x490961.value.forEach(_0x220334 => {
          const _0x389492 = _0x220334.config || {};
          const _0x5c9b1e = _0x1b52cf.id + "|like|" + _0x220334.id;
          const _0x2e7d4a = _0x1b52cf.id + "|cmt|" + _0x220334.id;
          if (_0x389492.pyqLikeEnabled && !_0x3b7e02.has(_0x5c9b1e) && !(_0x1b52cf.likes || []).includes(_0x220334.name)) {
            const _0xa2f43e = _0x505346(_0x389492.pyqLikeDelay || 30, _0x389492.pyqLikeDelayUnit || "s");
            _0x3b7e02.set(_0x5c9b1e, 1);
            _atTime(() => {
              _0x3b7e02.delete(_0x5c9b1e);
              const _0x1f3b4b = _0x45c508.value.find(_0x56c20e => _0x56c20e.id === _0x1b52cf.id);
              if (!_0x1f3b4b) {
                return;
              }
              if (!_0x1f3b4b.likes) {
                _0x1f3b4b.likes = [];
              }
              if (!_0x1f3b4b.likes.includes(_0x220334.name)) {
                _0x1f3b4b.likes.push(_0x220334.name);
                sendMomentsLikeNotification(_0x220334.name);
                _0x417001.value.unshift({
                  type: "like",
                  who: _0x220334.name,
                  target: _0x2c9b17.name + "的动态",
                  time: _0x1eed7a(),
                  text: ""
                });
                _0x3f8965.value++;
              }
              _0x502407();
            }, Math.max(_0xa2f43e, 1000));
          }
          if (_0x389492.pyqCmtEnabled && !_0x3b7e02.has(_0x2e7d4a) && !(_0x1b52cf.comments || []).some(_0x2a33b8 => _0x2a33b8 && _0x2a33b8._autoByContact && _0x2a33b8.authorId === _0x220334.id)) {
            const _0x112648 = _0x505346(_0x389492.pyqCmtDelay || 60, _0x389492.pyqCmtDelayUnit || "s");
            _0x3b7e02.set(_0x2e7d4a, 1);
            _atTime(() => {
              _0x3b7e02.delete(_0x2e7d4a);
              const _0x40482e = _0x45c508.value.find(_0x230fbf => _0x230fbf.id === _0x1b52cf.id);
              if (!_0x40482e) {
                return;
              }
              const _0x5e169b = _0x483e35(_0x220334, "cmt");
              if (!_0x5e169b) {
                return;
              }
              if (!_0x40482e.comments) {
                _0x40482e.comments = [];
              }
              if (_0x40482e.comments.some(_0x2a33b8 => _0x2a33b8 && _0x2a33b8._autoByContact && _0x2a33b8.authorId === _0x220334.id)) {
                return;
              }
              _0x40482e.comments.push({
                id: "c_auto_" + _0x220334.id + "_" + Date.now(),
                author: _0x220334.name,
                authorId: _0x220334.id,
                replyTo: null,
                text: _0x5e169b.text,
                parts: _0x5e169b.parts,
                _autoByContact: true
              });
              sendMomentsCommentNotification(_0x220334.name, _0x5e169b.text);
              _0x417001.value.unshift({
                type: "comment",
                who: _0x220334.name,
                target: _0x2c9b17.name + "的动态",
                time: _0x1eed7a(),
                text: _0x5e169b.text
              });
              _0x3f8965.value++;
              _0x502407();
            }, Math.max(_0x112648, 1000));
          }
        });
      };
      if (_0x356127.value) {
        const _0x2d040b = _0x45c508.value.findIndex(_0x18b11b => _0x18b11b.id === _0x356127.value);
        if (_0x2d040b >= 0) {
          const _0x2b9c61 = _0x45c508.value[_0x2d040b];
          _0x45c508.value.splice(_0x2d040b, 1, {
            ..._0x2b9c61,
            ..._0x76e60c,
            id: _0x356127.value,
            ts: _0x2b9c61.ts || _0x76e60c.ts,
            likes: Array.isArray(_0x2b9c61.likes) ? _0x2b9c61.likes : [],
            comments: Array.isArray(_0x2b9c61.comments) ? _0x2b9c61.comments : [],
            editedAt: Date.now()
          });
          _0x502407();
          _0x3b7e01(_0x45c508.value[_0x2d040b]);
        }
      } else {
        _0x45c508.value.unshift(_0x76e60c);
        _0x502407();
        _0x3b7e01(_0x76e60c);
      }
      _0x328c95.value = "";
      _0xbeb11c.value = [];
      _0x1383da.value = null;
      _0x480a43.value = null;
      _0x360bb4.value = "";
      _0x502407();
      _0x3d1a05.value = "moments";
    };
    const _0x501f9c = _0x3eccb4 => {
      const _0x5c0ad0 = _0x2c9b17.name;
      if (!_0x3eccb4.likes) {
        _0x3eccb4.likes = [];
      }
      const _0x2bf7eb = _0x3eccb4.likes.indexOf(_0x5c0ad0);
      if (_0x2bf7eb >= 0) {
        _0x3eccb4.likes.splice(_0x2bf7eb, 1);
      } else {
        _0x3eccb4.likes.push(_0x5c0ad0);
      }
      _0x502407();
    };
    const _0x2215a0 = _0x3e8940 => {
      const _0x40bd97 = _0x5470e8.value.indexOf(_0x3e8940.id);
      if (_0x40bd97 >= 0) {
        _0x5470e8.value.splice(_0x40bd97, 1);
      } else {
        _0x5470e8.value.push(_0x3e8940.id);
      }
      _0x502407();
    };
    const _0x45ae47 = _0x1cff5c => {
      _0x45c508.value = _0x45c508.value.filter(_0x26883e => _0x26883e.id !== _0x1cff5c);
      _0x5470e8.value = _0x5470e8.value.filter(_0x254d29 => _0x254d29 !== _0x1cff5c);
      _0x502407();
    };
    // ── 朋友圈评论操作菜单：不管评论是对方自动发的还是用户自己发的，点击都能编辑/删除 ──
    const pyqCmtMenu = reactive({
      show: false,
      x: 0,
      y: 0,
      post: null,
      cmt: null
    });
    // 当前被点击选中的评论 id（点别处自动恢复原色）
    const pyqCmtActiveId = ref(null);
    const openPyqCmtMenu = (_e, _post, _cmt) => {
      if (!_post || !_cmt) {
        return;
      }
      pyqCmtActiveId.value = _cmt.id != null ? _cmt.id : _cmt;
      const _rect = _e && _e.currentTarget ? _e.currentTarget.getBoundingClientRect() : {
        left: 40,
        bottom: 200
      };
      pyqCmtMenu.post = _post;
      pyqCmtMenu.cmt = _cmt;
      pyqCmtMenu.x = Math.min(Math.max(_rect.left, 8), Math.max(8, (window.innerWidth || 420) - 130));
      pyqCmtMenu.y = Math.min(Math.max(_rect.bottom + 4, 8), Math.max(8, (window.innerHeight || 800) - 170));
      pyqCmtMenu.show = true;
    };
    const closePyqCmtMenu = () => {
      pyqCmtMenu.show = false;
      pyqCmtMenu.post = null;
      pyqCmtMenu.cmt = null;
      pyqCmtActiveId.value = null;
    };
    const pyqCmtMenuEdit = () => {
      const _c = pyqCmtMenu.cmt;
      closePyqCmtMenu();
      openEditCommentModal(_c);
    };
    const pyqCmtMenuDelete = () => {
      const _post = pyqCmtMenu.post;
      const _c = pyqCmtMenu.cmt;
      closePyqCmtMenu();
      if (!_post || !_c || !_post.comments) {
        return;
      }
      const _i = _post.comments.indexOf(_c);
      if (_i >= 0) {
        _post.comments.splice(_i, 1);
      }
      _0x502407();
    };
    const pyqCmtMenuReply = () => {
      const _post = pyqCmtMenu.post;
      const _c = pyqCmtMenu.cmt;
      closePyqCmtMenu();
      if (_post && _c) {
        _0x256d07(_post, _c.author);
      }
    };
    const _0x256d07 = (_0x2ce400, _0x1cc5b6 = null) => {
      _0x21d5a1.value = _0x2ce400;
      _0x282054.value = _0x1cc5b6;
      _0x1a42c1.value = "";
      nextTick(() => {
        if (_0x4afdf2.value) {
          _0x4afdf2.value.focus();
        }
      });
    };
    const _0x5d202b = () => {
      const _0x56a725 = _0x1a42c1.value.trim();
      if (!_0x56a725) {
        return;
      }
      const _0x13a9da = _0x21d5a1.value;
      if (!_0x13a9da) {
        return;
      }
      const _0x365a9e = _0x282054.value || null;
      if (!_0x13a9da.comments) {
        _0x13a9da.comments = [];
      }
      const _0x422ec8 = {
        id: "c_" + Date.now(),
        author: _0x2c9b17.name,
        authorId: "me",
        replyTo: _0x365a9e,
        text: _0x56a725
      };
      _0x13a9da.comments.push(_0x422ec8);
      _0x1a42c1.value = "";
      _0x21d5a1.value = null;
      _0x282054.value = null;
      _0x502407();
      const _0x5af87f = _0x1941a0 => {
        const _0x26bd11 = _0x490961.value.find(_0x5ef68d => _0x5ef68d.id === _0x1941a0);
        if (!_0x26bd11) {
          return;
        }
        if (!_0x26bd11.config.pyqReplyEnabled) {
          return;
        }
        const _0x304357 = _0x505346(_0x26bd11.config.pyqReplyDelay || 30, _0x26bd11.config.pyqReplyDelayUnit || "s");
        _atTime(() => {
          const _0x4030d5 = _0x45c508.value.find(_0x9086ab => _0x9086ab.id === _0x13a9da.id);
          if (!_0x4030d5) {
            return;
          }
          const _0x39c28e = _0x483e35(_0x26bd11, "reply");
          if (!_0x39c28e) {
            return;
          }
          if (!_0x4030d5.comments) {
            _0x4030d5.comments = [];
          }
          _0x4030d5.comments.push({
            id: "c_reply_" + _0x26bd11.id + "_" + Date.now(),
            author: _0x26bd11.name,
            authorId: _0x26bd11.id,
            replyTo: _0x2c9b17.name,
            text: _0x39c28e.text,
            parts: _0x39c28e.parts
          });
          sendMomentsReplyNotification(_0x26bd11.name, _0x39c28e.text);
          _0x417001.value.unshift({
            type: "comment",
            who: _0x26bd11.name,
            target: "回复" + _0x2c9b17.name,
            time: _0x1eed7a(),
            text: _0x39c28e.text
          });
          _0x3f8965.value++;
          _0x502407();
        }, Math.max(_0x304357, 1000));
      };
      if (_0x13a9da.authorId && _0x13a9da.authorId !== "me") {
        _0x5af87f(_0x13a9da.authorId);
      }
      if (_0x13a9da.authorId === "me" && _0x365a9e) {
        const _0x293dcd = _0x13a9da.comments.find(_0x28595d => _0x28595d.author === _0x365a9e && _0x28595d.authorId !== "me");
        if (_0x293dcd && _0x293dcd.authorId) {
          _0x5af87f(_0x293dcd.authorId);
        }
      }
    };
    const _0x39a12b = async _0x2851e0 => {
      const _files = Array.from((_0x2851e0 && _0x2851e0.target && _0x2851e0.target.files) || []);
      try { if (_0x2851e0 && _0x2851e0.target) { _0x2851e0.target.value = ""; } } catch (e) {}
      if (!_files.length) { return; }
      const _room = 9 - _0xbeb11c.value.length;
      if (_room <= 0) {
        anAlert('提示', '最多只能选 9 张图片。');
        return;
      }
      // 以前是把选中的图一次性读成原文塞进去：9 张 4000×3000 同时解码，几百 MB，
      // 华为这类机型会直接杀掉页面（闪退 / 白屏 / 回到联系人界面）。现在一张一张来。
      let _fail = 0;
      for (const _f of _files.slice(0, _room)) {
        if (_0xbeb11c.value.length >= 9) { break; }
        const _o = await _imgPrep(_f, 1080, 0.78, 0);
        if (_o && _o.src) { _0xbeb11c.value.push(_o.src); } else { _fail++; }
        await new Promise(_r => setTimeout(_r, 16));
      }
      if (_fail > 0) {
        anAlert('提示', '有 ' + _fail + ' 张图片打不开（格式不支持或文件已损坏），已经跳过，其余的都在草稿里。');
      }
    };    const _0xf99278 = async _0xf8355 => {
      const _0x38f494 = _0xf8355 && _0xf8355.target && _0xf8355.target.files ? _0xf8355.target.files[0] : null;
      try { if (_0xf8355 && _0xf8355.target) { _0xf8355.target.value = ""; } } catch (e) {}
      if (!_0x38f494) { return; }
      const _o = await _imgPrep(_0x38f494, 1080, 0.78, 0);
      if (_o && _o.src) {
        _0x5dc15f.cover = _o.src;
        _0x502407();
      } else {
        anAlert('提示', '这张图片打不开，换一张试试。');
      }
    };
    const _0x428218 = async _0xedfd1b => {
      const _0x5a973f = _0xedfd1b && _0xedfd1b.target && _0xedfd1b.target.files ? _0xedfd1b.target.files[0] : null;
      try { if (_0xedfd1b && _0xedfd1b.target) { _0xedfd1b.target.value = ""; } } catch (e) {}
      if (!_0x5a973f) { return; }
      const _o = await _imgPrep(_0x5a973f, 360, 0.82, 0);
      if (!_o || !_o.src) {
        anAlert('提示', '这张图片打不开，换一张试试。');
        return;
      }
      _0x5dc15f.avatar = _o.src;
      _0x45c508.value.forEach(_0x505509 => {
        if (_0x505509.authorId === "me") {
          _0x505509.authorAvatar = _o.src;
        }
      });
      _0x502407();
    };
    // ── 头像丢失修复①：头像单独留一份「救命备份」（本地 + 大容量库各一份）──
    //    背景：有安卓用户设完头像当时成功，退出再进就变回默认。
    //    原因是大容量库和本地小仓库两套存储偶发不同步，重启时旧的「无头像」资料盖掉新的。
    //    现在头像单独存一份：启动发现资料里没头像但备份里有 → 自动补回，不怕任何一条链路掉链子。
    const _myFaceBakKey = "an_my_face_bak";
    let _anBootDone = false;   // 启动加载期间不执行「清空备份」，避免被旧数据覆盖时误删备份
    const _myFaceBackupSave = _v => {
      try {
        if (_v && _v.length > 100) {
          localStorage.setItem(_myFaceBakKey, _v);
          if (window._anDM) { window._anDM.save(_myFaceBakKey, _v); }
        }
      } catch (e) {}
    };
    const _myFaceBackupRestore = () => {
      try {
        if (_0x2c9b17.face && _0x2c9b17.face.length > 100) { return; }
        const _bak = localStorage.getItem(_myFaceBakKey);
        if (_bak && _bak.length > 100) {
          _0x2c9b17.face = _bak;
          _0x5dc15f.avatar = _bak;
        }
      } catch (e) {}
    };
    // ── 朋友圈头像锁定：个人资料头像变化时，朋友圈头像 / 我发的所有帖子头像同步更新 ──
    watch(() => _0x2c9b17.face, _v => {
      try {
        _0x5dc15f.avatar = _v || "";
        _0x45c508.value.forEach(_p => {
          if (_p.authorId === "me") {
            _p.authorAvatar = _v || "";
          }
        });
        if (isPyqLoaded) {
          _0x502407();
        }
      } catch (_e) {}
      // 头像丢失修复②：设了新头像 → 立刻备份 + 立刻存盘，不等防抖，防止「设完马上退出」丢图
      try {
        if (_v && _v.length > 100) {
          _myFaceBackupSave(_v);
          if (typeof _0x2d4a92 === "function") { _0x2d4a92(); }
        } else if (_v === "" && _anBootDone) {
          // 用户主动清除头像 → 同步清掉备份（只在启动完成后生效，防止启动时被旧数据覆盖把备份删了）
          localStorage.removeItem(_myFaceBakKey);
          if (window._appIDB && window._appIDB.remove) { window._appIDB.remove(_myFaceBakKey); }
        }
      } catch (_e) {}
    });
    // ── 时间单位 → 毫秒（与 _0x47b851 语义一致：严格识别 s/秒、m/分/分钟、h/时/小时）──
    const _0x505346 = (_0x2366fc, _0x2167b1) => {
      const _n = parseFloat(_0x2366fc);
      const _v = isFinite(_n) && !isNaN(_n) && _n > 0 ? _n : 0;
      const _unit = String(_0x2167b1 == null ? "s" : _0x2167b1).trim().toLowerCase();
      const _mult = _unit === "m" || _unit === "min" || _unit === "mins" || _unit === "minute" || _unit === "minutes" || _unit === "分" || _unit === "分钟"
        ? 60000
        : _unit === "h" || _unit === "hr" || _unit === "hrs" || _unit === "hour" || _unit === "hours" || _unit === "时" || _unit === "小时"
          ? 3600000
          : 1000;
      const _ms = _v * _mult;
      return Math.min(isFinite(_ms) && _ms > 0 ? _ms : 0, 2147483647);
    };
    // ══════════════════════════════════════════════════════════════════════
    //  随机抽取增强引擎（v1.0.187：全库等概率抽签）
    //  · crypto 级随机源 + Fisher-Yates 强洗牌
    //  · 每次抽取前把全部启用分组的字卡合并，完整打乱一次
    //    ⇒ 每一条单次被抽中的机会完全一样，像线下重新洗签后抽签
    //    ⇒ 允许跨次抽到同一组 / 同一张；同一次多条内部不重复
    // ══════════════════════════════════════════════════════════════════════
    const _secureRand = () => {
      try {
        if (window.crypto && window.crypto.getRandomValues) {
          if (!_secureRand._b) _secureRand._b = new Uint32Array(1);
          window.crypto.getRandomValues(_secureRand._b);
          return _secureRand._b[0] / 4294967296;
        }
      } catch (_e) {}
      return Math.random();
    };
    const _secureShuffle = _arr => {
      const _a = _arr.slice();
      for (let _i = _a.length - 1; _i > 0; _i--) {
        const _j = Math.floor(_secureRand() * (_i + 1));
        const _t = _a[_i];
        _a[_i] = _a[_j];
        _a[_j] = _t;
      }
      return _a;
    };
    // v1.0.187：每次抽取都把所有启用分组的全部字卡合并后重新完整洗牌，
    // 再随机取前 count 条。每条单次机会完全相等；跨次允许同一组 / 同一张，
    // 同一次多条从同一份洗牌队列取，保证内部不重复。
    const _drawPick = (_key, _lists, _count) => {
      const _flat = [];
      (_lists || []).forEach(_l => {
        (_l || []).forEach(_v => {
          if (_v != null && (typeof _v === "string" ? _v.trim() !== "" : true)) _flat.push(_v);
        });
      });
      if (!_flat.length) return [];
      const _n = Math.max(1, Math.min(Math.max(1, parseInt(_count, 10) || 1), _flat.length));
      // 增强关掉：仍是最简单的独立均匀随机，同一次内部按原规则去重
      if (!_randBoostOn()) {
        const _out = [];
        const _seen = new Set();
        let _guard = 0;
        while (_out.length < _n && _guard++ < _flat.length * 4) {
          const _v = _flat[Math.floor(_secureRand() * _flat.length)];
          const _vk = _v == null ? "" : typeof _v === "string" ? _v : _v.text || _v.src || _v.id || "";
          if (_seen.has(_vk)) continue;
          _seen.add(_vk);
          _out.push(_v);
        }
        return _out;
      }
      // 增强开启：每次重新全库强洗牌，再取前 n 条；不记跨次状态、不避组、不避同一张
      return _secureShuffle(_flat).slice(0, _n);
    };
    // 把一个对象的「分组字卡库」展开成 [[组1文本...],[组2文本...],...]（只取启用分组）
    const _cardListsOf = _c => (((_c && _c.groups) || [])
      .filter(_g => _g && !_isGrpOff(_g))
      .map(_g => (_g.items || []).filter(_it => _it && _it.text && String(_it.text).trim() !== "").map(_it => String(_it.text)))
      .filter(_l => _l.length));
    // 抽一条文本（抽不到返回 null）
    const _drawOne = (_key, _lists) => {
      const _r = _drawPick(_key, _lists, 1);
      return _r.length ? _r[0] : null;
    };
    // v1.0.135：字卡数按「最少～最多」随机；评论 / 回复各有自己的范围
    const _pyqCardNumRange = (_cfg, _p) => {
      const _c = _cfg || {};
      const _fb = Math.max(1, parseInt(_c.pyqCardCount, 10) || 1);
      const _lo = Math.max(1, parseInt(_c[_p + "Min"], 10) || _fb);
      const _hi = Math.max(_lo, parseInt(_c[_p + "Max"], 10) || _lo);
      return _lo + Math.floor(Math.random() * (_hi - _lo + 1));
    };
    const _0x483e35 = (_0x3324bb, _kind) => {
      const _lists = _cardListsOf(_0x3324bb);
      if (!_lists.length) {
        return null;
      }
      const _ck = "pyqc:" + (_0x3324bb.id || "x");
      const _ccf = _0x3324bb.config || {};
      const _cn = _pyqCardNumRange(_ccf, _kind === "reply" ? "pyqReplyCard" : "pyqCmtCard");
      // v1.0.135：2 条及以上自动拼字卡（逗号 + 横线），不再看开关和概率
      if (_cn > 1) {
        const _cps = _drawPick(_ck, _lists, _cn);
        if (_cps.length > 1) { return { text: _cps.join("，"), parts: _cps }; }
      }
      const _t = _drawOne(_ck, _lists);
      return _t == null ? null : {
        text: _t
      };
    };
    const _0x2f0971 = {};
    const _0x83f8d3 = _0x1a8dd8 => {
      // 随机抽取增强：每次把所有启用分组的全部字卡合并后重新洗牌，再等概率随机抽取
      const _pyqLists = _cardListsOf(_0x1a8dd8);
      if (!_pyqLists.length) {
        return;
      }
      const _pyqKey = "pyqpost:" + _0x1a8dd8.id;
      const _0x4bcbb4 = _0x1a8dd8.config;
      const _0xe0352 = _pyqCardNumRange(_0x4bcbb4, "pyqCard");
      let _e7638;
      let _czPostParts = null;
      if (_0xe0352 > 1) {
        // 拼字卡：从本次全库洗牌后的队列里依次取，保证一次内部不重复
        const _0x57e115 = _drawPick(_pyqKey, _pyqLists, _0xe0352);
        _0xe7638 = _0x57e115.join("，") || (_drawOne(_pyqKey, _pyqLists) || "……");
        if (_0x57e115.length > 1) { _czPostParts = _0x57e115; }
      } else {
        _0xe7638 = _drawOne(_pyqKey, _pyqLists) || "……";
      }
      const _0xf9f7df = "p_c_" + _0x1a8dd8.id + "_" + Date.now();
      const _0x283f9d = {
        id: _0xf9f7df,
        authorId: _0x1a8dd8.id,
        authorName: _0x1a8dd8.name,
        authorAvatar: _0x1a8dd8.face || "",
        text: _0xe7638,
        parts: _czPostParts,
        images: [],
        ts: Date.now(),
        likes: [],
        comments: []
      };
      _0x45c508.value.unshift(_0x283f9d);
      sendMomentsPostNotification(_0x1a8dd8.name);
      _0x502407();
      // 发帖后自评：严格遵循联系人「评论」开关 + 评论间隔时间设置
      if (_0x4bcbb4.pyqCmtEnabled) {
        const _0x4bcbb4c = Math.max(_0x505346(_0x4bcbb4.pyqCmtDelay || 60, _0x4bcbb4.pyqCmtDelayUnit || "s"), 1000);
        const _0x1381ac = Math.floor(Math.random() * 2) + 1;
        for (let _0x42a00d = 0; _0x42a00d < _0x1381ac; _0x42a00d++) {
          _atTime(() => {
            const _0x2bfd02 = _0x45c508.value.find(_0x53ff7a => _0x53ff7a.id === _0xf9f7df);
            if (!_0x2bfd02) {
              return;
            }
            const _0x536b05 = _0x483e35(_0x1a8dd8, "cmt");
            if (!_0x536b05) {
              return;
            }
            if (!_0x2bfd02.comments) {
              _0x2bfd02.comments = [];
            }
            _0x2bfd02.comments.push({
              id: "c_self_" + Date.now() + "_" + _0x42a00d,
              author: _0x1a8dd8.name,
              authorId: _0x1a8dd8.id,
              replyTo: null,
              text: _0x536b05.text,
              parts: _0x536b05.parts
            });
            _0x502407();
          }, (_0x42a00d + 1) * _0x4bcbb4c);
        }
      }
    };
    const _0x2a7d64 = _0x447ef8 => {
      if (_0x2f0971[_0x447ef8.id]) {
        _clearAt(_0x2f0971[_0x447ef8.id]);
        clearTimeout(_0x2f0971[_0x447ef8.id]);
        clearInterval(_0x2f0971[_0x447ef8.id]);
        delete _0x2f0971[_0x447ef8.id];
      }
      if (!_0x447ef8.config.pyqEnabled) {
        return;
      }
      const _0x4ee11c = _0x447ef8.config;
      const _0x553f1c = () => {
        const _0x46cbfc = _0x4ee11c.pyqPostTime;
        if (_0x46cbfc) {
          const _0x535686 = () => {
            const _0x42653d = new Date();
            const [_0xe8e31, _0x1af440] = _0x46cbfc.split(":").map(Number);
            const _0x2acc62 = new Date(_0x42653d);
            _0x2acc62.setHours(_0xe8e31, _0x1af440, 0, 0);
            if (_0x2acc62 <= _0x42653d) {
              _0x2acc62.setDate(_0x2acc62.getDate() + 1);
            }
            return _0x2acc62 - _0x42653d;
          };
          const _0x4ae455 = () => {
            _0x2f0971[_0x447ef8.id] = _atTime(() => {
              _0x83f8d3(_0x447ef8);
              _0x4ae455();
            }, _0x535686());
          };
          _0x4ae455();
        } else {
          /* v1.0.191 按日历天发帖：过了当天 24 点就算新的一天，一天内发「最少～最多」条。
             旧版是「每隔 X 分钟发 1 条」，既说不清一天几条、间隔也可能拉到很长；
             现在改成一天内定一个总数（在用户设的最少～最多之间随机），摊在当天剩余时间里发完，
             单条间隔最长不会超过 1 天，跨天自动重新排。 */
          const _pyqDayKey = () => {
            const _d = new Date();
            return _d.getFullYear() + "-" + (_d.getMonth() + 1) + "-" + _d.getDate();
          };
          const _pyqNextMidnight = () => {
            const _d = new Date();
            return new Date(_d.getFullYear(), _d.getMonth(), _d.getDate() + 1, 0, 0, 0, 0).getTime();
          };
          const _pyqPlanToday = () => {
            const _k = _pyqDayKey();
            if (_0x4ee11c.pyqDayKey !== _k) {
              const _mn = Math.max(0, Math.min(50, parseInt(_0x4ee11c.pyqDayMin == null ? 1 : _0x4ee11c.pyqDayMin, 10) || 0));
              const _mx = Math.max(_mn, Math.min(50, parseInt(_0x4ee11c.pyqDayMax == null ? _mn : _0x4ee11c.pyqDayMax, 10) || _mn));
              _0x4ee11c.pyqDayKey = _k;
              _0x4ee11c.pyqDaySent = 0;
              _0x4ee11c.pyqDayTotal = _mx > 0 ? (_mn + Math.floor(_secureRand() * (_mx - _mn + 1))) : 0;
              try { _0x2d4a92(); } catch (e) {}
            }
            return {
              sent: Math.max(0, parseInt(_0x4ee11c.pyqDaySent, 10) || 0),
              total: Math.max(0, parseInt(_0x4ee11c.pyqDayTotal, 10) || 0)
            };
          };
          const _pyqTickDay = () => {
            const _p = _pyqPlanToday();
            const _left = Math.max(_pyqNextMidnight() - Date.now(), 1000);
            const _remain = _p.total - _p.sent;
            if (_remain <= 0) {
              // 今天已经发够，等过了 24 点重新开始
              _0x2f0971[_0x447ef8.id] = _atTime(() => { _pyqTickDay(); }, _left);
              return;
            }
            const _slice = _left / _remain;
            const _delay = Math.max(1000, Math.min(_left - 800, _slice * (0.55 + _secureRand() * 0.9)));
            _0x2f0971[_0x447ef8.id] = _atTime(() => {
              _0x83f8d3(_0x447ef8);
              _0x4ee11c.pyqDaySent = (Math.max(0, parseInt(_0x4ee11c.pyqDaySent, 10) || 0)) + 1;
              try { _0x2d4a92(); } catch (e) {}
              _pyqTickDay();
            }, _delay);
          };
          _pyqTickDay();
        }
      };
      _0x553f1c();
    };
    const _0x3107ff = ref("");
    const _0x15540d = () => {
      const _0x282aa3 = _0x3107ff.value.trim();
      if (!_0x282aa3) {
        return;
      }
      const _0x3cee23 = _0x282aa3.split("\n").map(_0x540984 => _0x540984.trim()).filter(Boolean);
      _0x3cee23.forEach(_0x200baa => {
        if (!_0x4a1026.peerCards.includes(_0x200baa)) {
          _0x4a1026.peerCards.push(_0x200baa);
        }
      });
      _0x3107ff.value = "";
      _0x502407();
    };
    // ═══════════════════════════════════════════════════════════════
    //  公共评论字卡库（朋友圈设置页）—— 与私聊「字卡库」同布局、同功能
    //  数据存放：pyqSettings.peerGroups = [{id,name,enabled,items:[{text}]}]
    // ═══════════════════════════════════════════════════════════════
    const _0x9d31c0 = ref("");                 // 当前公共分组 id
    const _0x6c2b9e = ref("");                 // 搜索词
    const _0x4f7a2d = ref("all");              // 搜索范围：all | current
    const _0x1e5c88 = ref(false);              // 多选模式
    const _0x2a9c4b = ref([]);                 // 已选字卡
    const _0x77b1e4 = ref("");                 // 批量转移目标分组
    const _0x8c3d2a = ref("");                 // 新增字卡输入
    const _0x5b0e91 = ref(null);               // 查重结果提示
    const _0x3ab7f2 = reactive({               // 分组管理弹窗
      show: false,
      id: "",
      name: "",
      enabled: true
    });
    // 确保 peerGroups 结构可用；首次自动从旧的 peerCards 迁移
    const _0x6f2c15 = () => {
      if (!Array.isArray(_0x4a1026.peerGroups)) {
        _0x4a1026.peerGroups = [];
      }
      if (_0x4a1026.peerGroups.length === 0) {
        // 只在「第一次升级迁移」时把旧版遗留的 flat 字卡灌进默认分组；
        // 之后若分组被全部删掉，这里只补一个空分组，不会把删掉/停用的字卡又灌回来。
        const _0x520f = _0x4a1026.peerGroupsMigrated ? [] : (_0x4a1026.peerCards || []).filter(Boolean).map(_t => ({ text: _t }));
        _0x4a1026.peerGroups.push({
          id: "pg_" + Date.now(),
          name: "公共评论",
          items: _0x520f,
          enabled: true
        });
      }
      _0x4a1026.peerGroupsMigrated = true;
      _0x4a1026.peerGroups.forEach(_g => {
        if (!Array.isArray(_g.items)) _g.items = [];
        if (_g.enabled === undefined) _g.enabled = true;
      });
      if (!_0x9d31c0.value || !_0x4a1026.peerGroups.some(_g => _g.id === _0x9d31c0.value)) {
        _0x9d31c0.value = _0x4a1026.peerGroups[0].id;
      }
      if (!_0x77b1e4.value || !_0x4a1026.peerGroups.some(_g => _g.id === _0x77b1e4.value)) {
        _0x77b1e4.value = _0x4a1026.peerGroups[0].id;
      }
      return _0x4a1026.peerGroups;
    };
    const _0x8f0ac1 = computed(() => {
      const _groups = _0x4a1026.peerGroups || [];
      const _q = (_0x6c2b9e.value || "").trim();
      if (_0x4f7a2d.value === "all") {
        const _all = _groups.filter(_g => _g && !_isGrpOff(_g)).flatMap(_g => _g.items || []);
        return _q ? _all.filter(_it => (_it.text || "").includes(_q)) : _all;
      }
      const _g = _groups.find(_x => _x.id === _0x9d31c0.value);
      const _list = _g ? (_g.items || []) : [];
      return _q ? _list.filter(_it => (_it.text || "").includes(_q)) : _list;
    });
    const _0x2c7e45 = computed(() => {
      const _groups = _0x4a1026.peerGroups || [];
      return _groups.find(_g => _g.id === _0x9d31c0.value) || {
        name: "",
        items: []
      };
    });
    const _0x3b8d17 = async () => {
      _0x6f2c15();
      const _n = (await anPromptAsync('提示', "输入分组名称："));
      if (!_n || !_n.trim()) {
        return;
      }
      const _id = "pg_" + Date.now();
      _0x4a1026.peerGroups.push({
        id: _id,
        name: _n.trim(),
        items: [],
        enabled: true
      });
      _0x9d31c0.value = _id;
      _0x502407();
    };
    const _0x5a7e30 = _id => {
      const _g = (_0x4a1026.peerGroups || []).find(_x => _x.id === _id);
      if (!_g) {
        return;
      }
      _0x3ab7f2.id = _id;
      _0x3ab7f2.name = _g.name;
      _0x3ab7f2.enabled = !_isGrpOff(_g);
      _0x3ab7f2.show = true;
    };
    const _0x71c9b4 = () => {
      const _g = (_0x4a1026.peerGroups || []).find(_x => _x.id === _0x3ab7f2.id);
      if (_g) {
        if (_0x3ab7f2.name.trim()) _g.name = _0x3ab7f2.name.trim();
        _g.enabled = _0x3ab7f2.enabled !== false;
        // 启用 / 停用是关键开关：直接落盘
        _0x2d4a92();
      }
      _0x3ab7f2.show = false;
    };
    const _0x2d9ef8 = async () => {
      if (!(await anConfirmAsync('提示', "删除当前分组及其所有字卡？", '确定', '取消'))) {
        return;
      }
      const _i = (_0x4a1026.peerGroups || []).findIndex(_x => _x.id === _0x9d31c0.value);
      if (_i > -1) {
        _0x4a1026.peerGroups.splice(_i, 1);
        _0x9d31c0.value = (_0x4a1026.peerGroups[0] && _0x4a1026.peerGroups[0].id) || "";
      }
      _0x5b0e91.value = null;
      _0x502407();
    };
    // v1.0.151 一键清空朋友圈评论字卡库：两次确认，只清字卡不删分组
    const _0x3f9a1b = async () => {
      const _gs = (_0x4a1026.peerGroups || []);
      const _n = _gs.reduce((_s, _g) => _s + ((_g && Array.isArray(_g.items)) ? _g.items.length : 0), 0);
      if (!_n) {
        try { _showToast("评论字卡库已经是空的"); } catch (e) {}
        return;
      }
      if (!(await anConfirmAsync('提示', "确定要删除全部评论字卡吗？\n共 " + _n + " 条，所有分组里的字卡都会被清空。", '继续', '取消'))) {
        return;
      }
      if (!(await anConfirmAsync('再次确认', "删除后无法恢复。\n分组名称会保留，分组里的字卡全部清空，真的要继续吗？", '全部删除', '取消'))) {
        return;
      }
      _gs.forEach(_g => {
        if (_g && Array.isArray(_g.items)) { _g.items = []; }
      });
      _0x5b0e91.value = null;
      try { _0x502407(); } catch (e) {}
      try { _showToast("已删除全部评论字卡"); } catch (e) {}
    };
    const _0x64e0a2 = () => {
      const _v = _0x8c3d2a.value.trim();
      if (!_v) {
        return;
      }
      _0x6f2c15();
      if (!_0x4a1026.peerGroups.length) {
        _0x4a1026.peerGroups.push({
          id: "pg_" + Date.now(),
          name: "公共评论",
          items: [],
          enabled: true
        });
        _0x9d31c0.value = _0x4a1026.peerGroups[0].id;
      }
      const _g = _0x4a1026.peerGroups.find(_x => _x.id === _0x9d31c0.value) || _0x4a1026.peerGroups[0];
      _v.split("\n").map(_s => _s.trim()).filter(Boolean).forEach(_s => {
        _g.items.push({
          text: _s
        });
      });
      _0x8c3d2a.value = "";
      _0x502407();
    };
    const _0x74b3c9 = _it => {
      for (const _g of (_0x4a1026.peerGroups || [])) {
        const _i = (_g.items || []).indexOf(_it);
        if (_i > -1) {
          _g.items.splice(_i, 1);
          break;
        }
      }
      _0x502407();
    };
    const _0x1a6f83 = _it => {
      const _g = (_0x4a1026.peerGroups || []).find(_x => (_x.items || []).includes(_it));
      return _g ? _g.name : "";
    };
    const _0x3c5d70 = _it => {
      const _i = _0x2a9c4b.value.indexOf(_it);
      if (_i > -1) _0x2a9c4b.value.splice(_i, 1);
      else _0x2a9c4b.value.push(_it);
    };
    const _0x60d1f8 = () => {
      const _all = _0x8f0ac1.value;
      const _same = _0x2a9c4b.value.length === _all.length && _all.length > 0;
      _0x2a9c4b.value = _same ? [] : [..._all];
    };
    const _0x7f2c03 = () => {
      if (!_0x2a9c4b.value.length || !_0x77b1e4.value) {
        return;
      }
      const _dst = (_0x4a1026.peerGroups || []).find(_x => _x.id === _0x77b1e4.value);
      if (!_dst) {
        return;
      }
      _0x2a9c4b.value.forEach(_it => {
        for (const _g of (_0x4a1026.peerGroups || [])) {
          if (_g === _dst) continue;
          const _i = (_g.items || []).indexOf(_it);
          if (_i > -1) {
            _g.items.splice(_i, 1);
            _dst.items.push(_it);
            break;
          }
        }
      });
      _0x2a9c4b.value = [];
      _0x1e5c88.value = false;
      _0x502407();
    };
    // 下载工具（苹果手机 / 独立窗口会自动改为「带返回键的导出查看页」）
    const _0x4bd0e6 = (_name, _text, _title) => {
      const _mime = /\.json$/i.test(_name) ? "application/json;charset=utf-8" : "text/plain;charset=utf-8";
      _saveTextFile(_text, _name, _title || "导出文件", _mime);
    };
    const _0x2f8e0b = _list => JSON.stringify({
      groups: _list
    }, null, 2);
    const _0x9ae4d7 = () => {
      const _g = _0x2c7e45.value;
      if (!_g || !_g.name) {
        return;
      }
      _0x4bd0e6(_anFn("朋友圈公共评论字卡_" + _g.name, "json"), _0x2f8e0b([{
        name: _g.name,
        enabled: _g.enabled !== false,
        items: _g.items || []
      }]), "公共评论字卡导出");
    };
    const _0x7b25c0 = () => {
      _0x4bd0e6(_anFn("朋友圈公共评论字卡_全部", "json"), _0x2f8e0b((_0x4a1026.peerGroups || []).map(_g => ({
        name: _g.name,
        enabled: _g.enabled !== false,
        items: _g.items || []
      }))), "公共评论字卡导出");
    };
    // 解析导入内容（兼容 JSON / 「分组名:字卡」/ #分组名 / 纯文本）
    const _0x35f1d9 = _raw => {
      const _out = [];
      const _txt = String(_raw || "").trim();
      if (!_txt) return _out;
      if (_txt[0] === "{" || _txt[0] === "[") {
        try {
          const _j = JSON.parse(_txt);
          const _arr = Array.isArray(_j) ? _j : (_j.groups || []);
          _arr.forEach(_g => {
            _out.push({
              name: _g.name || "导入分组",
              enabled: _g.enabled !== false,
              items: (_g.items || []).map(_it => ({
                text: typeof _it === "string" ? _it : (_it.text || "")
              })).filter(_it => _it.text)
            });
          });
          return _out;
        } catch (_e) {}
      }
      let _cur = {
        name: "",
        enabled: true,
        items: []
      };
      _txt.split("\n").forEach(_line => {
        const _l = _line.trim();
        if (!_l) return;
        if (_l.startsWith("#")) {
          if (_cur.items.length || _cur.name) _out.push(_cur);
          _cur = {
            name: _l.replace(/^#+/, "").trim() || "导入分组",
            enabled: true,
            items: []
          };
          return;
        }
        const _c = _l.indexOf(":");
        if (_c > 0 && _c < 24 && !_cur.name) {
          _cur.name = _l.slice(0, _c).trim();
          _cur.items.push({
            text: _l.slice(_c + 1).trim()
          });
          return;
        }
        _cur.items.push({
          text: _l
        });
      });
      if (_cur.items.length || _cur.name) _out.push(_cur);
      return _out;
    };
    const _0x5c93ea = (_groups, _forceTargetId) => {
      _0x6f2c15();
      let _added = 0;
      _groups.forEach(_g => {
        let _target = null;
        if (_forceTargetId) {
          _target = (_0x4a1026.peerGroups || []).find(_x => _x.id === _forceTargetId) || null;
        } else if (_g.name) {
          _target = (_0x4a1026.peerGroups || []).find(_x => _x.name === _g.name) || null;
        }
        if (!_target) {
          _target = {
            id: "pg_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
            name: _g.name || (_0x2c7e45.value.name || "公共评论"),
            enabled: _g.enabled !== false,
            items: []
          };
          _0x4a1026.peerGroups.push(_target);
        }
        const _set = new Set((_target.items || []).map(_it => _dupKey(_it.text)));
        (_g.items || []).forEach(_it => {
          const _t = _dupKey(_it.text);
          if (_t && !_set.has(_t)) {
            _target.items.push({
              text: _t
            });
            _set.add(_t);
            _added++;
          }
        });
      });
      _0x502407();
      return _added;
    };
    const _0x86f1c2 = _e => {
      const _f = _e.target.files[0];
      if (!_f) return;
      const _r = new FileReader();
      _r.onload = _ev => {
        const _parsed = _0x35f1d9(_ev.target.result);
        if (!_parsed.length) {
          anAlert('提示', "未识别到可导入的内容");
          return;
        }
        const _n = _0x5c93ea(_parsed, _0x9d31c0.value);
        anAlert('提示', "已导入 " + _n + " 条字卡到当前分组");
      };
      _r.readAsText(_f);
      _e.target.value = "";
    };
    const _0x7e4a38 = _e => {
      const _f = _e.target.files[0];
      if (!_f) return;
      const _r = new FileReader();
      _r.onload = _ev => {
        const _parsed = _0x35f1d9(_ev.target.result);
        if (!_parsed.length) {
          anAlert('提示', "未识别到可导入的内容");
          return;
        }
        const _n = _0x5c93ea(_parsed, null);
        anAlert('提示', "已导入 " + _n + " 条字卡（按分组归并）");
      };
      _r.readAsText(_f);
      _e.target.value = "";
    };
    const _0x1d0a5c = () => {
      const _groups = _0x4a1026.peerGroups || [];
      let _dup = 0;
      // 跨分组查重：整库共用一个「已出现集合」
      const _seen = new Set();
      _groups.forEach(_g => {
        _g.items = (_g.items || []).filter(_it => {
          const _t = _dupKey(_it.text);
          if (!_t) return false;
          if (_seen.has(_t)) {
            _dup++;
            return false;
          }
          _seen.add(_t);
          return true;
        });
      });
      _0x5b0e91.value = _dup === 0 ? "✅ 全部字卡无重复" : "✅ 已删除 " + _dup + " 条重复字卡";
      if (_dup > 0) _0x502407();
    };
    const _0x4a7f16 = () => {
      const _g = _0x2c7e45.value;
      if (!_g || !_g.items) return;
      const _before = _g.items.length;
      const _seen = new Set();
      _g.items = _g.items.filter(_it => {
        const _t = _dupKey(_it.text);
        if (!_t) return false;
        if (_seen.has(_t)) return false;
        _seen.add(_t);
        return true;
      });
      const _dup = _before - _g.items.length;
      _0x5b0e91.value = _dup === 0 ? "✅ 当前分组无重复字卡（共 " + _before + " 条）" : "✅ 已删除 " + _dup + " 条重复字卡，剩余 " + _g.items.length + " 条";
      if (_dup > 0) _0x502407();
    };
    const _0x4caf6f = () => {
      _0x6f2c15();
      const _fromGroups = (_0x4a1026.peerGroups || []).flatMap(_g => _isGrpOff(_g) ? [] : (_g.items || [])).map(_it => _it.text).filter(Boolean);
      // 只从「启用中」的分组取卡。
      // 以前这里在「没有任何启用中的分组」时会回退到旧版遗留的 flat 字卡名单，
      // 而那份名单连已停用分组的字卡也在里面 —— 于是停用的分组照样会被评论出来。
      const _pool = _fromGroups;
      if (!_pool.length) {
        return null;
      }
      // 随机抽取增强：朋友圈公共评论字卡库按「分组内部洗牌 + 分组交错」均匀抽取
      const _lists = (_0x4a1026.peerGroups || [])
        .filter(_g => _g && !_isGrpOff(_g))
        .map(_g => (_g.items || []).map(_it => _it && _it.text).filter(_t => _t && String(_t).trim() !== ""))
        .filter(_l => _l.length);
      if (_lists.length) {
        const _got = _drawOne("pyq:peerpub", _lists);
        if (_got != null) {
          return _got;
        }
      }
      return _pool[Math.floor(Math.random() * _pool.length)];
    };
    let _0x47269b = null;
    const _0x4311fe = () => {
      if (_0x47269b) {
        _0x47269b();
        _0x47269b = null;
      }
      if (!_0x4a1026.peerEnabled) {
        return;
      }
      let _0x21e2ee = new Set(_0x45c508.value.map(_0x18c2e6 => _0x18c2e6.id));
      const _0x5c6775 = new Map();
      _0x47269b = watch(_0x45c508, _0x363aae => {
        if (!_0x4a1026.peerEnabled) {
          return;
        }
        _0x363aae.forEach(_0x48c1e6 => {
          if (!_0x21e2ee.has(_0x48c1e6.id)) {
            _0x21e2ee.add(_0x48c1e6.id);
            if (!_0x48c1e6.authorId || _0x48c1e6.authorId === "me") {
              return;
            }
            const _0x2f4b22 = _0x490961.value.find(_0x11da45 => _0x11da45.id === _0x48c1e6.authorId);
            if (!_0x2f4b22) {
              return;
            }
            const _0x565078 = _0x490961.value.filter(_0x4a31cf => _0x4a31cf.id !== _0x48c1e6.authorId);
            _0x565078.forEach(_0x4f8ad1 => {
              if (_0x4a1026.peerLikeEnabled && _ratioHit(_0x4a1026, "peerLike", _0x4a1026.peerLikeRate, 60)) {
                const _0x38d2ae = _0x505346(_0x4a1026.peerLikeDelay || 30, _0x4a1026.peerLikeDelayUnit || "s");
                _atTime(() => {
                  const _0xcf3c45 = _0x45c508.value.find(_0x319b47 => _0x319b47.id === _0x48c1e6.id);
                  if (!_0xcf3c45) {
                    return;
                  }
                  if (!_0xcf3c45.likes) {
                    _0xcf3c45.likes = [];
                  }
                  if (!_0xcf3c45.likes.includes(_0x4f8ad1.name)) {
                    _0xcf3c45.likes.push(_0x4f8ad1.name);
                    sendMomentsPeerNotification('like', _0x4f8ad1.name, _0x2f4b22.name, '');
                    _0x417001.value.unshift({
                      type: "like",
                      who: _0x4f8ad1.name,
                      target: _0x2f4b22.name + "的动态",
                      time: _0x1eed7a(),
                      text: ""
                    });
                    _0x502407();
                  }
                }, Math.max(_0x38d2ae, 1000));
              }
              if (_0x4a1026.peerCmtEnabled && _ratioHit(_0x4a1026, "peerCmt", _0x4a1026.peerCmtRate, 40)) {
                const _0x4911c8 = _0x505346(_0x4a1026.peerCmtDelay || 60, _0x4a1026.peerCmtDelayUnit || "s");
                _atTime(() => {
                  const _0x186c07 = _0x45c508.value.find(_0x5000d0 => _0x5000d0.id === _0x48c1e6.id);
                  if (!_0x186c07) {
                    return;
                  }
                  const _0x4d406f = _0x4caf6f();
                  if (!_0x4d406f) {
                    return;
                  }
                  if (!_0x186c07.comments) {
                    _0x186c07.comments = [];
                  }
                  const _0x246c5a = "c_peer_" + _0x4f8ad1.id + "_" + Date.now();
                  _0x186c07.comments.push({
                    id: _0x246c5a,
                    author: _0x4f8ad1.name,
                    authorId: _0x4f8ad1.id,
                    replyTo: null,
                    text: _0x4d406f
                  });
                  sendMomentsPeerNotification('comment', _0x4f8ad1.name, _0x2f4b22.name, _0x4d406f);
                  _0x417001.value.unshift({
                    type: "comment",
                    who: _0x4f8ad1.name,
                    target: _0x2f4b22.name + "的动态",
                    time: _0x1eed7a(),
                    text: _0x4d406f
                  });
                  _0x502407();
                }, Math.max(_0x4911c8, 1000));
              }
            });
            return;
          }
          if (!_0x5c6775.has(_0x48c1e6.id)) {
            _0x5c6775.set(_0x48c1e6.id, new Set());
          }
          const _0x1bfbd9 = _0x5c6775.get(_0x48c1e6.id);
          (_0x48c1e6.comments || []).forEach(_0x9a9230 => {
            if (_0x1bfbd9.has(_0x9a9230.id)) {
              return;
            }
            _0x1bfbd9.add(_0x9a9230.id);
            if (!_0x9a9230.authorId || _0x9a9230.authorId === "me") {
              return;
            }
            const _0x4fa9bf = _0x490961.value.find(_0x66a183 => _0x66a183.id === _0x9a9230.authorId);
            if (!_0x4fa9bf) {
              return;
            }
            const _0x22d421 = _0x490961.value.find(_0x5777ad => _0x5777ad.id === _0x48c1e6.authorId);
            if (!_0x22d421 || _0x22d421.id === _0x4fa9bf.id) {
              return;
            }
            if (!_0x22d421.config.pyqReplyEnabled) {
              return;
            }
            const _0x298cc5 = _0x505346(_0x22d421.config.pyqReplyDelay || 30, _0x22d421.config.pyqReplyDelayUnit || "s");
            _atTime(() => {
              const _0x4bb357 = _0x45c508.value.find(_0x5aa206 => _0x5aa206.id === _0x48c1e6.id);
              if (!_0x4bb357) {
                return;
              }
              const _0x4f531c = _0x483e35(_0x22d421, "reply") || {
                text: _0x4caf6f()
              };
              if (!_0x4f531c || !_0x4f531c.text) {
                return;
              }
              if (!_0x4bb357.comments) {
                _0x4bb357.comments = [];
              }
              const _0x3f97a6 = "c_chain_" + _0x22d421.id + "_" + Date.now();
              _0x4bb357.comments.push({
                id: _0x3f97a6,
                author: _0x22d421.name,
                authorId: _0x22d421.id,
                replyTo: _0x4fa9bf.name,
                text: _0x4f531c.text,
                parts: _0x4f531c.parts
              });
              _0x1bfbd9.add(_0x3f97a6);
              sendMomentsPeerNotification('reply', _0x22d421.name, _0x4fa9bf.name, _0x4f531c.text);
              _0x417001.value.unshift({
                type: "comment",
                who: _0x22d421.name,
                target: "回复" + _0x4fa9bf.name,
                time: _0x1eed7a(),
                text: _0x4f531c.text
              });
              _0x502407();
            }, Math.max(_0x298cc5, 1000));
          });
        });
      }, {
        deep: true
      });
    };
    /* v1.0.90 聊天气泡：每个会话独立的皮肤选择（default / wxday / wxnight） */
    // ══════════ v1.0.93 拉黑：对方有概率主动拉黑我，到点自动解除 ══════════
    const _blkUnitMs = _u => (_u === "sec" ? 1000 : _u === "hour" ? 3600000 : _u === "day" ? 86400000 : 60000);
    // 取这个会话的拉黑配置，缺字段就地补齐（旧存档也能直接开）
    const _blkCfg = _c => {
      if (!_c || !_c.config) { return null; }
      let _b = _c.config.block;
      if (!_b || typeof _b !== "object") { _b = _c.config.block = {}; }
      if (typeof _b.enabled !== "boolean") { _b.enabled = false; }
      if (typeof _b.rate !== "number") { _b.rate = 30; }
      if (typeof _b.minVal !== "number" || !(_b.minVal > 0)) { _b.minVal = 5; }
      if (!_b.minUnit) { _b.minUnit = "min"; }
      if (typeof _b.maxVal !== "number" || !(_b.maxVal > 0)) { _b.maxVal = 30; }
      if (!_b.maxUnit) { _b.maxUnit = "min"; }
      // v1.0.109 被拉黑后持续多久：单独一组区间。老存档没这组，就把上面那组的当前值抄过来当默认，升级后行为不变
      if (typeof _b.durMinVal !== "number" || !(_b.durMinVal > 0)) { _b.durMinVal = _b.minVal; }
      if (!_b.durMinUnit) { _b.durMinUnit = _b.minUnit; }
      if (typeof _b.durMaxVal !== "number" || !(_b.durMaxVal > 0)) { _b.durMaxVal = _b.maxVal; }
      if (!_b.durMaxUnit) { _b.durMaxUnit = _b.maxUnit; }
      if (typeof _b.blocked !== "boolean") { _b.blocked = false; }
      if (typeof _b.until !== "number") { _b.until = 0; }
      if (typeof _b.ts !== "number") { _b.ts = 0; }
      if (typeof _b.cool !== "number") { _b.cool = 0; }
      if (typeof _b.unblockEnabled !== "boolean") { _b.unblockEnabled = false; }
      if (typeof _b.unblockRate !== "number") { _b.unblockRate = 30; }
      if (typeof _b.unblockCool !== "number") { _b.unblockCool = 0; }
      if (!Array.isArray(_b.windows)) { _b.windows = []; }
      return _b;
    };
    /* v1.0.109 两组区间分开算：到点判定用「隔多久可能被拉黑一次」，
       真正被拉黑后持续多久用「被拉黑后持续多久」。最晚比最短小时一律按最短算 */
    const _blkSpanMs = (_v1, _u1, _v2, _u2) => {
      const _a = Math.max(1000, Math.max(1, Number(_v1) || 1) * _blkUnitMs(_u1));
      const _z = Math.max(_a, Math.max(1, Number(_v2) || 1) * _blkUnitMs(_u2));
      return _a + Math.floor(Math.random() * (_z - _a + 1));
    };
    const _blkGapMs = _b => _blkSpanMs(_b.minVal, _b.minUnit, _b.maxVal, _b.maxUnit);
    const _blkDurMs = _b => _blkSpanMs(_b.durMinVal, _b.durMinUnit, _b.durMaxVal, _b.durMaxUnit);
    /* 整体压低拉黑频率：真正掷点的概率按「设置值平方 × 0.3」折算。
       设 30% 实际约 2.7%、设 50% 约 7.5%、设 100% 约 30% ——
       依然跟着设置值单调变化（设得越高越容易），只是整体调得很低 */
    const _blkRateEff = _r => {
      const _v = Math.max(0, Math.min(100, Number(_r) || 0));
      return (_v * _v / 100) * 0.3;
    };
    const _blkSys = (_c, _t) => {
      _c.messages.push({ id: "blk_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), from: "system", body: _t, ts: Date.now() });
      _c.sessionDeleted = false;
      try { _0x2a7cbe(); } catch (e) {}
    };
    const _blkNow = ref(Date.now());
    /* v1.0.108 参照「主动来电」的调度：每个开了开关的私聊各自计时（注册表），
       每到一次间隔（在最短～最晚之间随机）就按设置的概率严格掷一次：
       没掷中就等下一个间隔、不补拉；0% 永远不拉黑，100% 每个间隔都拉黑。
       不管当前停在哪个页面都会照常判定，不再要求停留在这个联系人的聊天里 */
    const _blkReg = {};
    const _blkTick = () => {
      _blkNow.value = Date.now();
      const _now = _blkNow.value;
      let _ch = false;
      // 到点自动解除（所有私聊都查）
      (_0x490961.value || []).forEach(_c => {
        const _b = _c && _c.config ? _c.config.block : null;
        if (!_b || !_b.blocked) { return; }
        if (_b.until && _now >= _b.until) {
          // 解除这一刻把这次的时间窗收口：之后发的消息不会再被标感叹号
          const _w = _b.windows && _b.windows[_b.windows.length - 1];
          if (_w && _w.until > _now) { _w.until = _now; }
          _b.blocked = false; _b.ts = 0; _b.until = 0;
          // 解除那一刻把下一次判定时间往后推一个区间：不会「刚放出来马上又黑」
          const _st2 = _blkReg[_c.id];
          if (_st2) { _st2.next = _now + _blkGapMs(_blkCfg(_c)); }
          _blkSys(_c, "对方已将你拉出黑名单");
          _ch = true;
        }
      });
      // 概率触发 + 对方主动解除（所有开了开关的私聊）
      (_0x490961.value || []).forEach(_c => {
        if (!_c || _c.isGroup || _c.sessionDeleted === true) { return; }
        const _b = _blkCfg(_c);
        if (!_b || !_b.enabled) { return; }
        // 对方主动解除：拉黑期间每到一次解除机会（间隔同样在区间里随机）就按概率掷一次，中了提前解除
        if (_b.blocked && _b.unblockEnabled && _b.unblockRate > 0 && _now >= (_b.unblockCool || 0)) {
          _b.unblockCool = _now + _blkGapMs(_b);
          if (Math.random() * 100 < _b.unblockRate) {
            const _wu = _b.windows && _b.windows[_b.windows.length - 1];
            if (_wu && _wu.until > _now) { _wu.until = _now; }
            _b.blocked = false; _b.ts = 0; _b.until = 0;
            const _st2 = _blkReg[_c.id];
            if (_st2) { _st2.next = _now + _blkGapMs(_b); }
            _blkSys(_c, "对方已将你拉出黑名单");
            _ch = true;
          }
          return;
        }
        if (_b.blocked) { return; }
        const _sig = String(_b.minVal) + "|" + _b.minUnit + "|" + String(_b.maxVal) + "|" + _b.maxUnit + "|" + String(_b.durMinVal) + "|" + _b.durMinUnit + "|" + String(_b.durMaxVal) + "|" + _b.durMaxUnit;
        const _st = _blkReg[_c.id];
        if (!_st || _st.sig !== _sig) {
          _blkReg[_c.id] = { sig: _sig, next: _now + _blkGapMs(_b) };
          return;
        }
        if (_now < _st.next) { return; }
        _st.next = _now + _blkGapMs(_b);
        if (_b.rate <= 0) { return; }
        if (_b.rate < 100 && Math.random() * 100 >= _b.rate) { return; }
        _b.blocked = true; _b.ts = _now; _b.until = _now + _blkDurMs(_b);
        _b.windows.push({ ts: _b.ts, until: _b.until });
        if (_b.windows.length > 50) { _b.windows.splice(0, _b.windows.length - 50); }
        _b.unblockCool = _now + _blkGapMs(_b);
        _blkSys(_c, "你已被对方拉黑");
        _ch = true;
      });
      if (_ch) { try { _0x3104df(); } catch (e) {} }
    };
    setInterval(_blkTick, 1000);
    const blockUnits = [{ id: "sec", name: "秒" }, { id: "min", name: "分钟" }, { id: "hour", name: "小时" }, { id: "day", name: "天" }];
    /* v1.0.108 拉黑间隔的单位只留分钟 / 小时（旧档里的秒 / 天仍能照常算时间） */
    const blkUnitsMH = [{ id: "min", name: "分钟" }, { id: "hour", name: "小时" }];
    const blockCfg = computed(() => _blkCfg(_0x4093ab.value) || { enabled: false, rate: 30, minVal: 5, minUnit: "min", maxVal: 30, maxUnit: "min", durMinVal: 5, durMinUnit: "min", durMaxVal: 30, durMaxUnit: "min", blocked: false, until: 0, ts: 0 });
    const blockToggle = () => {
      const _b = _blkCfg(_0x4093ab.value);
      if (!_b) { return; }
      _b.enabled = !_b.enabled;
      try { _0x3104df(); } catch (e) {}
    };
    const unblockToggle = () => {
      const _b = _blkCfg(_0x4093ab.value);
      if (!_b) { return; }
      _b.unblockEnabled = !_b.unblockEnabled;
      try { _0x3104df(); } catch (e) {}
    };
    // 概率与时长先改草稿，点「保存设置」才真正写进去（开关仍是点了就生效）
    const blockDraft = ref({ rate: 30, minVal: 5, minUnit: "min", maxVal: 30, maxUnit: "min", durMinVal: 5, durMinUnit: "min", durMaxVal: 30, durMaxUnit: "min", unblockRate: 30 });
    /* 设置页实时显示折算后的实际概率，让人一眼知道真实有多低 */
    const blockEffRate = computed(() => {
      const _v = _blkRateEff(Number((blockDraft.value || {}).rate) || 0);
      return _v >= 10 ? Math.round(_v) : (Math.round(_v * 10) / 10);
    });
    const blockEnter = () => {
      const _b = _blkCfg(_0x4093ab.value);
      if (!_b) { return; }
      blockDraft.value = { rate: _b.rate, minVal: _b.minVal, minUnit: _b.minUnit, maxVal: _b.maxVal, maxUnit: _b.maxUnit, durMinVal: _b.durMinVal, durMinUnit: _b.durMinUnit, durMaxVal: _b.durMaxVal, durMaxUnit: _b.durMaxUnit, unblockRate: _b.unblockRate };
    };
    const blockSave = () => {
      const _b = _blkCfg(_0x4093ab.value);
      if (!_b) { return; }
      const _d = blockDraft.value || {};
      _b.rate = Math.max(0, Math.min(100, Math.round(Number(_d.rate) || 0)));
      _b.minVal = Math.max(1, Math.round(Number(_d.minVal) || 1));
      _b.minUnit = _d.minUnit || "min";
      _b.maxVal = Math.max(1, Math.round(Number(_d.maxVal) || 1));
      _b.maxUnit = _d.maxUnit || "min";
      _b.durMinVal = Math.max(1, Math.round(Number(_d.durMinVal) || 1));
      _b.durMinUnit = _d.durMinUnit || "min";
      _b.durMaxVal = Math.max(1, Math.round(Number(_d.durMaxVal) || 1));
      _b.durMaxUnit = _d.durMaxUnit || "min";
      _b.unblockRate = Math.max(0, Math.min(100, Math.round(Number(_d.unblockRate) || 0)));
      // 保存后立刻按新的两组区间重新计时，不用等旧的排期走完
      try { delete _blkReg[_0x30990b.value]; } catch (e) {}
      try { _0x3104df(); } catch (e) {}
      try { _showToast("已保存"); } catch (e) {}
    };
    const blockStatus = computed(() => {
      const _b = blockCfg.value;
      if (!_b.blocked) { return "正常"; }
      const _left = Math.max(0, (_b.until || 0) - _blkNow.value);
      const _sec = Math.ceil(_left / 1000);
      const _txt = _sec >= 3600 ? Math.ceil(_sec / 3600) + " 小时" : (_sec >= 60 ? Math.ceil(_sec / 60) + " 分钟" : _sec + " 秒");
      return "已被对方拉黑，约 " + _txt + " 后解除";
    });
    // ── v1.0.138 系统账号（仅私聊）：开关 / 系统头像 / 系统昵称 / v1.0.139 独立回复基础设置 ──
    const _sysAccEnsure = _c => {
      if (!_c || _c.isGroup) { return; }
      if (!_c.config || typeof _c.config !== "object") { _c.config = DEFAULT_CFG(); }
      const _g = _c.config;
      if (_g.sysAccOn === undefined) { _g.sysAccOn = false; }
      if (!_g.sysAccName) { _g.sysAccName = "系统"; }
      if (_g.sysAccRate === undefined || _g.sysAccRate === null) { _g.sysAccRate = 50; }
      if (_g.sysAccLagMin === undefined || _g.sysAccLagMin === null) { _g.sysAccLagMin = 1; }
      if (_g.sysAccLagMax === undefined || _g.sysAccLagMax === null) { _g.sysAccLagMax = 3; }
      if (!_g.sysAccLagMinUnit) { _g.sysAccLagMinUnit = "s"; }
      if (!_g.sysAccLagMaxUnit) { _g.sysAccLagMaxUnit = "s"; }
      if (_g.sysAccCountMin === undefined || _g.sysAccCountMin === null) { _g.sysAccCountMin = 1; }
      if (_g.sysAccCountMax === undefined || _g.sysAccCountMax === null) { _g.sysAccCountMax = 1; }
      if (_g.sysAccMemeRatio === undefined || _g.sysAccMemeRatio === null) { _g.sysAccMemeRatio = 30; }
    };
    const sysAccEnter = () => {
      _sysAccEnsure(_0x4093ab.value);
      _0x51f52e.value = "systemAccount";
    };
    const sysAccToggle = () => {
      const _c = _0x4093ab.value;
      if (!_c || _c.isGroup) { return; }
      _sysAccEnsure(_c);
      _c.config.sysAccOn = !_c.config.sysAccOn;
      try { _0x3104df(); } catch (e) {}
    };
    const sysAccNameSave = () => {
      const _c = _0x4093ab.value;
      if (!_c || !_c.config) { return; }
      const _n = String(_c.config.sysAccName || "").trim();
      _c.config.sysAccName = _n ? _n.substring(0, 12) : "系统";
      try { _0x3104df(); } catch (e) {}
    };
    const sysAccFacePick = _e => {
      const _c = _0x4093ab.value;
      const _f = _e && _e.target && _e.target.files ? _e.target.files[0] : null;
      if (!_c || !_c.config || !_f) { return; }
      const _rd = new FileReader();
      _rd.onload = _ev => {
        const _img = new Image();
        _img.onload = () => {
          const _cv = document.createElement("canvas");
          let _w = _img.width;
          let _h = _img.height;
          const _mv = 200;
          if (_w > _mv) { _h *= _mv / _w; _w = _mv; }
          _cv.width = _w;
          _cv.height = _h;
          _cv.getContext("2d").drawImage(_img, 0, 0, _w, _h);
          _c.config.sysAccFace = _cv.toDataURL("image/jpeg", 0.8);
          try { _0x3104df(); } catch (e) {}
        };
        _img.src = _ev.target.result;
      };
      _rd.readAsDataURL(_f);
      _e.target.value = "";
    };
    // 我发消息时的红色感叹号：每次拉黑记一个时间窗，被拉黑期间发的消息一直带着（像微信），第几次拉黑都照常标
    const blockFailMark = _m => {
      const _c = _0x4093ab.value;
      const _b = _c && _c.config ? _c.config.block : null;
      if (!_b || !_m || _m.from !== "me") { return false; }
      const _t = Number(_m.ts) || 0;
      return (_b.windows || []).some(_x => _t >= Number(_x.ts || 0) && _t <= Number(_x.until || 0));
    };
    // ── v1.0.108 用户主动拉黑：手动开关。拉黑不影响 TA 发消息，只给 TA 发的每条消息标红色感叹号；
    //    一切以当前开关为准：拉黑期间 TA 的所有消息都带感叹号，解除后都恢复，反复拉黑 / 解除也一样 ──
    const toggleUserBlock = _id => {
      const _c = [..._0x490961.value, ..._0x12a8cd.value].find(_x => _x && _x.id === _id);
      if (!_c) { return; }
      if (_c.isGroup) { return; }
      if (!_c.config || typeof _c.config !== "object") { _c.config = DEFAULT_CFG(); }
      const _cfg = _c.config;
      if (!Array.isArray(_cfg.userBlockWindows)) { _cfg.userBlockWindows = []; }
      const _now = Date.now();
      if (!_cfg.userBlocked) {
        // 拉黑：记一个未封口的窗口（until=0 表示拉黑还在继续）；之后收到的消息按这个时间点标红
        _cfg.userBlockWindows.push({ ts: _now, until: 0 });
        if (_cfg.userBlockWindows.length > 50) { _cfg.userBlockWindows.splice(0, _cfg.userBlockWindows.length - 50); }
      } else {
        // 解除：把最近一个没封口的窗口封到现在。历史窗口一律留着不删，老消息的红标不清除
        for (let _i = _cfg.userBlockWindows.length - 1; _i >= 0; _i--) {
          if (!(_cfg.userBlockWindows[_i].until > 0)) { _cfg.userBlockWindows[_i].until = _now; break; }
        }
      }
      _cfg.userBlocked = !_cfg.userBlocked;
      try { _0x3104df(); } catch (e) {}
    };
    // 跟 blockFailMark 对称：只认消息发出当时在不在「我拉黑对方」的窗口里。
    // 解除后历史窗口不删，老消息照样带红标；之后新发的落在窗口外，自然就没有。
    const _userBlkWins = _cfg => (Array.isArray(_cfg && _cfg.userBlockWindows) ? _cfg.userBlockWindows : []);
    const _userBlkHit = (_cfg, _t) => _userBlkWins(_cfg).some(_x =>
      _t >= Number(_x.ts || 0) && (!(_x.until > 0) || _t <= Number(_x.until)));
    const userBlkMark = _m => {
      if (!_m || _m.from !== "them") { return false; }
      const _c = _0x4093ab.value;
      if (!_c) { return false; }
      const _t = Number(_m.ts) || 0;
      // v1.0.144 主动拉黑只在私聊生效，群聊不参与拉黑同步
      if (_c.isGroup) { return false; }
      return _userBlkHit(_c.config, _t);
    };
    const bubbleOpts = [
      { id: "default", name: "默认气泡", them: "这是现在的样子", me: "点上面卡片就能换" },
      { id: "wxday", name: "微信日间", them: "对方是白色气泡", me: "我的是绿色气泡" },
      { id: "wxnight", name: "微信夜间", them: "对方是深色气泡", me: "我的是墨绿气泡" }
    ];
    /* v1.0.89 进会话直接贴最底：不带滚动动画，也不用用户再手滑一下
       首帧之后图片解码、长消息换行会把内容再撑高一点，所以贴几次并盯住高度变化 */
    let _anPinUntil = 0;
    let _anPinRO = null;
    const _anPinBottom = () => {
      const _0x50e2db = document.getElementById("wx-scroll");
      if (!_0x50e2db) { return false; }
      _0x50e2db.scrollTop = _0x50e2db.scrollHeight;
      return true;
    };
    /* 用户自己一动（点住 / 滚轮）就立刻停手，别把人从上面拽回来 */
    const _anPinBindCancel = () => {
      const _0x50e2db = document.getElementById("wx-scroll");
      if (!_0x50e2db || _0x50e2db.__anPinBound) { return; }
      _0x50e2db.__anPinBound = true;
      const stop = () => { _anPinUntil = 0; };
      _0x50e2db.addEventListener("touchstart", stop, { passive: true });
      _0x50e2db.addEventListener("wheel", stop, { passive: true });
      _0x50e2db.addEventListener("mousedown", stop);
    };
    const _0x2a7cbe = async _holdMs => {
      _anPinUntil = Date.now() + (typeof _holdMs === "number" ? _holdMs : 700);
      _anPinBottom();
      await nextTick();
      _anPinBottom();
      _anPinBindCancel();
      requestAnimationFrame(() => { _anPinBottom(); requestAnimationFrame(_anPinBottom); });
      [80, 220, 500].forEach(_t => {
        setTimeout(() => { if (Date.now() <= _anPinUntil) { _anPinBottom(); } }, _t);
      });
      try {
        if (_anPinRO) { _anPinRO.disconnect(); _anPinRO = null; }
        const _0x50e2db = document.getElementById("wx-scroll");
        if (_0x50e2db && window.ResizeObserver) {
          _anPinRO = new ResizeObserver(() => {
            if (Date.now() <= _anPinUntil) { _anPinBottom(); }
          });
          // 只盯住消息流这一个容器：内容变高（图片解码、长消息换行）同样能感知，
          // 切换会话时不再给几十条消息逐个挂监听，明显减轻卡顿。
          const _flowEl = (_0x57a26a && _0x57a26a.value) || _0x50e2db.firstElementChild;
          if (_flowEl) {
            try { _anPinRO.observe(_flowEl); } catch (e) {}
          } else {
            Array.prototype.forEach.call(_0x50e2db.children, _el => {
              try { _anPinRO.observe(_el); } catch (e) {}
            });
          }
        }
      } catch (e) {}
    };
    const _0x1d74c1 = async () => {
      const _0x243123 = _0x4093ab.value;
      if (!_0x243123 || !_0x2bcd8d.value.trim()) {
        return;
      }
      const _0x448237 = _0x2bcd8d.value.trim();
      _setDraftText("");
      _0x3bb324.value = false;
      if (_0x586cd2.value) {
        _0x586cd2.value.style.height = "auto";
      }
      const _0x3a3426 = Date.now().toString();
      const _0x2ec3d0 = _0x4cb4ef.value;
      const _0x46f98f = /@([\u4e00-\u9fa5\w·]+)/g;
      const _0x373ddc = _0x448237.replace(_0x46f98f, (_0x449ae1, _0x5d7629) => {
        const _0x424d70 = _0x5d7629 === _0x2c9b17.name;
        return "<span class=\"msg-at-highlight" + (_0x424d70 ? " msg-at-self" : "") + "\">" + _0x449ae1 + "</span>";
      });
      const _0x570b69 = _0x46f98f.test(_0x448237);
      const _0x1dfa94 = _0x448237.includes("@" + _0x2c9b17.name);
      const _0x2b1e20 = {
        id: _0x3a3426,
        from: "me",
        kind: "text",
        body: _0x448237,
        ts: Date.now(),
        state: "sent",
        atBodies: _0x373ddc !== _0x448237 ? _0x373ddc : null
      };
      if (_0x2ec3d0) {
        _0x2b1e20.quoteId = _0x2ec3d0.id;
        _0x2b1e20.quoteBody = _0x2ec3d0.body ? _0x2ec3d0.body.slice(0, 60) : undefined;
        _0x2b1e20.quoteSender = _0x2ec3d0.from === "me" ? _0x2c9b17.name : _0x2ec3d0.sysAcc ? (_0x2ec3d0.senderName || (_0x243123.config && _0x243123.config.sysAccName) || "系统") : _0x243123.isGroup ? _0x419914(_0x2ec3d0.senderId) || _0x2ec3d0.senderName || _0x243123.name : _0x243123.name;
        _0x4cb4ef.value = null;
      }
      _0x243123.messages.push(_0x2b1e20);
      // 自己再次开聊 → 该会话从「已删除」状态恢复，重新出现在聊天列表
      _0x243123.sessionDeleted = false;
      _0x2a7cbe();
      setTimeout(() => {
        const _0x37ef85 = _0x243123.messages.find(_0x2ac54f => _0x2ac54f.id === _0x3a3426);
        if (_0x37ef85) {
          _0x37ef85.state = "read";
        }
      }, Math.random() * 1500 + 800);
      if (_0x243123.isGroup && _0x448237.includes("@")) {
        const _0xb459d4 = [];
        const _0x15e76d = /@([\u4e00-\u9fa5\w·]+)/g;
        let _0x3f7df9;
        while ((_0x3f7df9 = _0x15e76d.exec(_0x448237)) !== null) {
          _0xb459d4.push(_0x3f7df9[1]);
        }
        _0x452ab4.value = (_0x243123.memberIds || []).filter(_0x5077ce => _0xb459d4.includes(_0x419914(_0x5077ce))).map(_0x176e3e => ({
          id: _0x176e3e,
          atByMsgId: _0x3a3426,
          atByBody: _0x448237.slice(0, 60),
          atBySenderName: _0x2c9b17.name
        }));
      } else {
        _0x452ab4.value = [];
      }
      _0xb6ae08();
      // v1.0.135：点发送后键盘保持不收起（只有点聊天区 / 切页面才收）
      nextTick(() => { try { if (_0x586cd2.value) { _0x586cd2.value.focus(); } } catch (e) {} });
    };
    // ══════════════════════════════════════════════════════════════
    //  聊天里发语音：点麦克风开始录 → 再点一下结束并发送
    //    录的时候每 1 秒落一段（和通话录音同一套做法），停止后把段落合成一条；
    //    存的是能直接回放的数据、不是临时地址，页面被系统回收后重新打开也还能听。
    //    最长 60 秒，到点自动结束发送。
    // ══════════════════════════════════════════════════════════════
    const chatRecOn = ref(false);
    const chatRecSec = ref(0);
    const voicePlayingId = ref("");
    const CHAT_VOICE_MAX = 60;
    let _chatRec = null;
    let _chatRecChunks = [];
    let _chatRecStream = null;
    let _chatRecTimer = null;
    let _chatRecSeq = 0;
    let _chatRecTarget = null;
    let _chatVoiceAudio = null;
    const _chatRecRelease = () => {
      // 录完就把话筒放掉，别让系统一直提示「正在使用麦克风」
      try { if (_chatRecStream) { _chatRecStream.getTracks().forEach(_t => { try { _t.stop(); } catch (e) {} }); } } catch (e) {}
      _chatRecStream = null;
    };
    const _chatRecStopTimer = () => {
      if (_chatRecTimer) { try { clearInterval(_chatRecTimer); } catch (e) {} _chatRecTimer = null; }
      chatRecOn.value = false;
    };
    const _chatVoiceSave = async (_blob, _dur) => {
      const _c = _chatRecTarget;
      _chatRecTarget = null;
      if (!_c) { return; }
      if (!_blob || !_blob.size) {
        anAlert('提示', '这次没录到声音：可能按得太快，或者没给麦克风权限。');
        return;
      }
      const _src = await new Promise(_r => {
        const _fr = new FileReader();
        _fr.onload = _e => _r(String((_e.target && _e.target.result) || ""));
        _fr.onerror = () => _r("");
        try { _fr.readAsDataURL(_blob); } catch (e) { _r(""); }
      });
      if (!_src) { anAlert('提示', '这段语音没能保存，再录一次试试。'); return; }
      const _sec = Math.max(1, Math.round(_dur));
      const _id = Date.now().toString();
      const _m = { id: _id, from: "me", kind: "voice", body: _src, dur: _sec, ts: Date.now(), state: "sent" };
      const _q = _0x4cb4ef.value;
      if (_q) {
        _m.quoteId = _q.id;
        _m.quoteBody = _q.kind === "voice" ? ("[语音] " + (_q.dur || 0) + "″") : (_q.body ? String(_q.body).slice(0, 60) : undefined);
        _m.quoteSender = _q.from === "me" ? _0x2c9b17.name : (_q.sysAcc ? (_q.senderName || (_c.config && _c.config.sysAccName) || "系统") : (_c.isGroup ? (_0x419914(_q.senderId) || _q.senderName || _c.name) : _c.name));
        _0x4cb4ef.value = null;
      }
      _c.messages.push(_m);
      _c.sessionDeleted = false;
      _0x2a7cbe();
      setTimeout(() => {
        const _x = _c.messages.find(_i => _i.id === _id);
        if (_x) { _x.state = "read"; }
      }, Math.random() * 1500 + 800);
      _0x452ab4.value = [];
      _0xb6ae08();
    };
    const _chatVoiceFinish = async _send => {
      const _dur = chatRecSec.value;
      const _rec = _chatRec;
      _chatRec = null;
      _chatRecStopTimer();
      let _blob = null;
      if (_rec) {
        try {
          _blob = await new Promise(_res => {
            let _done = false;
            // 停止通知没来（个别机型会）时也走这里，用已经落好的分段收尾
            const _pick = () => {
              if (_done) { return; }
              _done = true;
              let _b = null;
              try {
                const _n = _chatRecChunks.filter(_c => _c && _c.size);
                _b = _n.length ? new Blob(_n, { type: _rec.mimeType || "audio/webm" }) : null;
              } catch (e) {}
              _res(_b);
            };
            _rec.onstop = _pick;
            _rec.onerror = _pick;
            try { _rec.stop(); } catch (e) { _pick(); }
            setTimeout(_pick, 800);
          });
        } catch (e) {}
      }
      _chatRecChunks = [];
      _chatRecRelease();
      if (!_send) { _chatRecTarget = null; return; }
      await _chatVoiceSave(_blob, _dur);
    };
    const toggleChatRec = () => {
      if (chatRecOn.value) {
        _chatVoiceFinish(true);
        return;
      }
      const _c = _0x4093ab.value;
      if (!_c) { return; }
      // 每次录音前先检测麦克风权限：没开启会弹出系统麦克风权限请求
      if (window.__anEnsureMicPerm) {
        window.__anEnsureMicPerm().then(_ok => {
          if (_ok === false) {
            anAlert('需要麦克风权限', '没有拿到麦克风权限，暂时无法录音。请到手机「设置 → 应用管理 → 本应用 → 权限」里允许使用麦克风，或点浏览器地址栏的锁形图标允许后重试。');
            return;
          }
          _beginChatRec(_c);
        }).catch(() => { _beginChatRec(_c); });
        return;
      }
      _beginChatRec(_c);
    };
    const _beginChatRec = _c => {
      if (!_c || chatRecOn.value) { return; }
      chatRecOn.value = true;
      chatRecSec.value = 0;
      _chatRecChunks = [];
      _chatRec = null;
      _chatRecTarget = _c;
      const _seq = _chatRecSeq + 1;
      _chatRecSeq = _seq;
      (async () => {
        try {
          if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) || typeof MediaRecorder === "undefined") {
            throw new Error("no recorder");
          }
          const _st = await navigator.mediaDevices.getUserMedia({ audio: true });
          // 等授权的这段时间里用户可能又点了一下、或者已经取消 / 换了聊天 → 直接把话筒放掉
          if (_seq !== _chatRecSeq || !chatRecOn.value) {
            try { _st.getTracks().forEach(_t => { try { _t.stop(); } catch (e) {} }); } catch (e) {}
            return;
          }
          _chatRecStream = _st;
          let _rec = null;
          try {
            _rec = new MediaRecorder(_st, { audioBitsPerSecond: 32000 });
          } catch (e) {
            _rec = new MediaRecorder(_st);
          }
          _chatRec = _rec;
          _rec.ondataavailable = _ev => {
            if (_ev.data && _ev.data.size) { _chatRecChunks.push(_ev.data); }
          };
          // 每 1 秒落一段：停止那一下个别机型来不及吐最后一段，分段累积不会只剩开头
          _rec.start(1000);
          _chatRecTimer = setInterval(() => {
            chatRecSec.value = chatRecSec.value + 1;
            if (chatRecSec.value >= CHAT_VOICE_MAX) { _chatVoiceFinish(true); }
          }, 1000);
        } catch (e) {
          _chatRec = null;
          _chatRecTarget = null;
          _chatRecStopTimer();
          _chatRecRelease();
          anAlert('提示', '没能开始录音：可能是没给麦克风权限，或者这台设备不支持录音。');
        }
      })();
    };
    const cancelChatRec = () => {
      _chatRecSeq++;
      _chatVoiceFinish(false);
    };
    // 换聊天 / 离开聊天页时，正在录的那段直接作废，不会发到别人那里
    watch(() => (_0x3d1a05.value + "|" + (_0x4093ab.value ? _0x4093ab.value.id : "")), (_nv, _ov) => {
      if (_nv !== _ov && chatRecOn.value) { cancelChatRec(); }
    });
    const _chatVoicePlay = _m => {
      if (!_m || !_m.body) { return; }
      if (voicePlayingId.value === _m.id) {
        try { if (_chatVoiceAudio) { _chatVoiceAudio.pause(); } } catch (e) {}
        _chatVoiceAudio = null;
        voicePlayingId.value = "";
        return;
      }
      try { if (_chatVoiceAudio) { _chatVoiceAudio.pause(); } } catch (e) {}
      const _a = new Audio(_m.body);
      _chatVoiceAudio = _a;
      voicePlayingId.value = _m.id;
      const _end = () => {
        if (voicePlayingId.value === _m.id) { voicePlayingId.value = ""; }
        if (_chatVoiceAudio === _a) { _chatVoiceAudio = null; }
      };
      _a.onended = _end;
      _a.onerror = _end;
      try {
        const _p = _a.play();
        if (_p && typeof _p.catch === "function") { _p.catch(_end); }
      } catch (e) { _end(); }
    };
    const doPlayMsgVoice = () => {
      const _m = _0x54cfaf.msg;
      _0x54cfaf.show = false;
      _chatVoicePlay(_m);
    };
    const _0x5563f9 = ref([]);
    const _0x452ab4 = ref([]);
    const _0x3bb324 = ref(false);
    const _0x302885 = _0xe => {
      try {
        if (_0xe && _0xe.target && typeof _0xe.target.value === "string") {
          _0x2bcd8d.value = _0xe.target.value;
        }
      } catch (_err) {}
      const _0x2d28c2 = _0x2bcd8d.value;
      const _0x_has = !!_0x2d28c2.trim();
      if (_0x_draftHas.value !== _0x_has) {
        _0x_draftHas.value = _0x_has;
      }
      const _0x40788b = _0x4093ab.value;
      if (!_0x40788b || !_0x40788b.isGroup) {
        if (_0x3bb324.value) { _0x3bb324.value = false; }
        return;
      }
      const _0x_at = _0x2d28c2.endsWith("@");
      if (_0x3bb324.value !== _0x_at) {
        _0x3bb324.value = _0x_at;
      }
    };
    const _0x4e4bc8 = _0x477eaf => {
      if (_0x3bb324.value && _0x477eaf.key === "Escape") {
        _0x3bb324.value = false;
        return;
      }
      // v1.0.135 回车换行开关：关=回车发送（默认）；开=回车只换行、只有点发送按钮才发送
      if (_0x477eaf.key === "Enter" && !_0x477eaf.shiftKey && !_0x477eaf.ctrlKey && !_0x477eaf.altKey && !_0x477eaf.metaKey && !_0x477eaf.isComposing) {
        if (!_0x2414f4.enterNewline) {
          _0x477eaf.preventDefault();
          _0x1d74c1();
        }
      }
    };
    // v1.0.135：点聊天非输入区收起键盘
    const blurChatInput = () => {
      try { if (_0x586cd2.value) { _0x586cd2.value.blur(); } } catch (e) {}
    };
    const _0xe3ab94 = _0x8077d9 => {
      const _0xfd51ae = _0x419914(_0x8077d9);
      _setDraftText(_0x2bcd8d.value.replace(/@$/, "@" + _0xfd51ae + " "));
      _0x3bb324.value = false;
      nextTick(() => {
        if (_0x586cd2.value) {
          _0x586cd2.value.focus();
          const _0x28883a = _0x2bcd8d.value.length;
          _0x586cd2.value.setSelectionRange(_0x28883a, _0x28883a);
        }
      });
    };
    const _0x191a6e = _0x559de0 => {
      const _0x34b462 = /@([\u4e00-\u9fa5\w·]+)/g;
      const _0x1f1670 = _0x559de0.replace(_0x34b462, (_0x38b0f4, _0x264c41) => {
        const _0x1eb6fd = _0x264c41 === _0x2c9b17.name;
        return "<span class=\"msg-at-highlight" + (_0x1eb6fd ? " msg-at-self" : "") + "\">" + _0x38b0f4 + "</span>";
      });
      if (_0x1f1670 !== _0x559de0) {
        return _0x1f1670;
      } else {
        return null;
      }
    };
    const _0x35a694 = (_0x460145, _0x26d9cd, _0x45f061 = {}) => {
      if (!_0x26d9cd.length || _isComposing(_0x460145.id)) {
        return;
      }
      const _0x5eb081 = _lagRange(_0x460145.config);
      if (_0x30990b.value === _0x460145.id) {
        _0x5563f9.value = _0x26d9cd.map(_0x413a12 => ({
          id: _0x413a12.id,
          name: _0x413a12.name,
          face: _0x413a12.face || ""
        }));
      }
      // 临近发出前才亮起「正在输入」，而不是一开始就亮着等满整个延迟
      _scheduleTyping(_0x460145, _0x5eb081);
      _atTime(() => {
        _setComposing(_0x460145.id, false);
        if (_0x30990b.value === _0x460145.id) {
          _0x5563f9.value = [];
        }
        const _0x2433e3 = Math.max(1, _0x523508(_0x460145.config.replyCountMin, 1));
        const _0x2306e6 = Math.max(_0x2433e3, _0x523508(_0x460145.config.replyCountMax, _0x26d9cd.length));
        const _0x4e619a = Math.floor(Math.random() * (_0x2306e6 - _0x2433e3 + 1)) + _0x2433e3;
        const _0x516e39 = _0x460145.groups ? _0x460145.groups.flatMap(_0x48a3fd => !_isGrpOff(_0x48a3fd) ? _0x48a3fd.items : []) : [];
        // 随机抽取增强：公用字卡库 / 成员私用字卡库 / 表情包各自每次全库重新洗牌后等概率抽取
        const _pubLists = _cardListsOf(_0x460145);
        const _pubKey = "grp:" + _0x460145.id + ":pub";
        const _memeKey = "memegrp:" + _0x460145.id;
        const _0x48bcae = _0x460145.config.groupCardPublicRate ?? 50;
        const _0x744b95 = _0x523508(_0x460145.config.memeRatio, 30);
        const _0x186892 = _memePoolFor(_0x460145.config, _0x460145.config.contactMemes || []);
        const _0x308194 = [];
        const _0x52dbb1 = [..._0x26d9cd];
        for (let _0x2cd3eb = 0; _0x2cd3eb < _0x4e619a; _0x2cd3eb++) {
          const _0xbbb011 = _0x52dbb1[_0x2cd3eb % _0x52dbb1.length];
          const _0x3c6681 = _0x490961.value.find(_0x23ac78 => _0x23ac78.id === _0xbbb011.id);
          const _0x41b03b = _0x3c6681 && _0x3c6681.groups ? _0x3c6681.groups.flatMap(_0x182398 => !_isGrpOff(_0x182398) ? _0x182398.items : []) : [];
          const _memLists = _0x3c6681 ? _cardListsOf(_0x3c6681) : [];
          const _memKey = "grp:" + _0x460145.id + ":mem:" + _0xbbb011.id;
          const _0xbea0ed = _0x186892.length > 0 && _ratioHit(_0x460145, "meme", _0x460145.config.memeRatio, 30);
          if (_0xbea0ed) {
            const _0xdbd6e6 = _drawOne(_memeKey, [_0x186892]);
            if (_0xdbd6e6) {
              _0x308194.push({
                speaker: _0xbbb011,
                item: {
                  kind: "image",
                  src: _0xdbd6e6.src
                }
              });
            }
          } else {
            // 公私比例：按用户设置决定本次从「公用库」还是「该成员私用库」抽
            let _usePub = false;
            let _useMem = false;
            if (_memLists.length > 0 && _pubLists.length > 0) {
              _usePub = _ratioHit(_0x460145, "cardpool", _0x460145.config.groupCardPublicRate, 50);
              _useMem = !_usePub;
            } else if (_pubLists.length > 0) {
              _usePub = true;
            } else if (_memLists.length > 0) {
              _useMem = true;
            }
            const _poolLists = _usePub ? _pubLists : _memLists;
            const _poolKey = _usePub ? _pubKey : _memKey;
            const _poolLen = _usePub ? _0x516e39.length : _0x41b03b.length;
            const _0x4da698 = _0x460145.config.combineCards && _hit(_0x460145.config.combineCardsRate, 50);
            let _0x3dbfb1;
            if (_0x4da698 && _poolLists.length && _poolLen >= 2) {
              const _0x5b7cff = Math.max(2, _0x523508(_0x460145.config.combineCardsMin, 2));
              const _0xb3cf9 = Math.min(_poolLen, _0x523508(_0x460145.config.combineCardsMax, 4));
              const _0x1829d8 = Math.floor(Math.random() * (_0xb3cf9 - _0x5b7cff + 1)) + _0x5b7cff;
              // 拼字卡：同样走交叉分组交错的强随机抽取
              const _0x379cfa = _drawPick(_poolKey, _poolLists, _0x1829d8);
              _0x3dbfb1 = [{
                kind: "text",
                text: _0x379cfa.join("，") || "……",
                parts: _0x379cfa
              }];
            } else {
              const _one = _drawOne(_poolKey, _poolLists);
              _0x3dbfb1 = [{
                kind: "text",
                text: _one == null ? "……" : _one
              }];
            }
            _0x3dbfb1.forEach(_0x2d44c7 => {
              _0x308194.push({
                speaker: _0xbbb011,
                item: _0x2d44c7
              });
            });
          }
        }
        _0x308194.sort(() => Math.random() - 0.5);
        // ── 群成员消息撤回：按「每轮一次」判定 ──
        //    原实现在逐条消息的循环里掷骰子，一轮生成 N 条就掷 N 次，
        //    「至少撤回一条」被放大成 1-(1-p)^N（实测 5% 设置下每轮高达 10.33%）。
        //    现在每轮只判定一次；命中则从本轮文本消息里随机撤回一条，
        //    确保「用户调多少概率就是多少概率」。
        if (_0x460145.config && _0x460145.config.groupRecallEnabled && _hit(_0x460145.config.groupRecallRate, 20)) {
          const _0xgrpRecallCands = _0x308194.filter(_0x1fb0c1 => _0x1fb0c1.item && (_0x1fb0c1.item.kind === "image" || _0x1fb0c1.item.kind === "text"));
          if (_0xgrpRecallCands.length) {
            _0xgrpRecallCands[Math.floor(Math.random() * _0xgrpRecallCands.length)]._grpRecall = true;
          }
        }
        let _0x4cdfdb = 0;
        const _0x590df1 = new Set();
        _0x308194.forEach((_0x3c81af, _0x28bde7) => {
          _0x4cdfdb += _0x28bde7 === 0 ? 0 : Math.floor(Math.random() * 2000) + 1000;
          setTimeout(async () => {
            // 会话已被删除 → 丢弃这一轮延迟消息，避免「删掉的会话又被成员消息顶回列表」
            if (_0x460145.sessionDeleted === true) return;
            // 这个发言的人已经被移出群 / 已被删 → 这条延时消息也不发
            if (_0x460145.isGroup && !_anGrpSpeakerAlive(_0x460145, _0x3c81af.speaker)) return;
            if (_0x3c81af.item.kind === "image") {
              const _0x414cfa = await _0x357ae1(_0x3c81af.item.src);
              const _0xgrp_img = {
                id: Date.now().toString() + Math.random(),
                from: "them",
                senderName: _0x3c81af.speaker.name,
                senderId: _0x3c81af.speaker.id,
                kind: "image",
                isSticker: true,
                body: _0x414cfa,
                ts: Date.now(),
                state: "sent"
              };
              _0x460145.messages.push(_0xgrp_img);
              try { dispatchIncomingMessageNotification(_0x460145, _0xgrp_img); } catch(e){}
              if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x460145.id) {
                _0x460145.unread = (_0x460145.unread || 0) + 1;
              }
              _0x2a7cbe();
              // 表情包也会被撤回：撤回后可以点「查看」看到那张图
              if (_0x3c81af._grpRecall) {
                setTimeout(() => {
                  const _0ximg_idx = _0x460145.messages.findIndex(m => m.id === _0xgrp_img.id);
                  if (_0ximg_idx !== -1) {
                    const _0ximg_re = _0xgrp_img.senderName + " 撤回了一条消息";
                    _0x460145.messages.splice(_0ximg_idx, 1, {
                      id: _0xgrp_img.id + "_recall",
                      from: "system",
                      kind: "text",
                      body: _0ximg_re,
                      originalBody: "[表情包]",
                      originalKind: "image",
                      originalImg: String(_0xgrp_img.body || ""),
                      ts: Date.now()
                    });
                    try { sendSimpleNotification(_0x460145.name, _0ximg_re, { contactId: _0x460145.id }); } catch(e) {}
                    if (_0x3d1a05.value === "chat" && _0x30990b.value === _0x460145.id) { _0x2a7cbe(); }
                  }
                }, Math.random() * 12000 + 3000);
              }
              return;
            }
            let _0x159fce = _0x3c81af.item.text;
            let _0x5d3428 = null;
            let _0x1e9e0b = null;
            let _0x5f5aa1 = null;
            const _0x3247bb = _0x45f061[_0x3c81af.speaker.id];
            if (!_0x460145._handledAtMsgIds) {
              _0x460145._handledAtMsgIds = new Set();
            }
            if (_0x3247bb && _0x3247bb.atByMsgId && !_0x590df1.has(_0x3c81af.speaker.id) && !_0x460145._handledAtMsgIds.has(_0x3247bb.atByMsgId + "_" + _0x3c81af.speaker.id)) {
              _0x590df1.add(_0x3c81af.speaker.id);
              _0x460145._handledAtMsgIds.add(_0x3247bb.atByMsgId + "_" + _0x3c81af.speaker.id);
              _0x5d3428 = _0x3247bb.atByMsgId;
              _0x1e9e0b = _0x3247bb.atByBody || "";
              _0x5f5aa1 = _0x3247bb.atBySenderName;
              _0x159fce = "@" + _0x3247bb.atBySenderName + "，" + _0x159fce;
            } else {
              let _0x1f54dc = _0x159fce.includes("@" + _0x2c9b17.name);
              if (_0x460145.config.groupAtEnabled && _hit(_0x460145.config.groupAtRate, 30)) {
                _0x159fce = "@" + _0x2c9b17.name + "，" + _0x159fce;
                _0x1f54dc = true;
              }
              if (_0x460145.config.groupQuoteEnabled && _hit(_0x460145.config.groupQuoteRate, 0)) {
                const _0x55e826 = Date.now() - 14400000;
                const _0x21295a = _0x516e39.length > 0;
                const _0x5dcf1a = _0x460145.messages.filter(_0x17dbd1 => (_0x17dbd1.kind === "text" || _0x17dbd1.kind === "image") && _0x17dbd1.from === "me" && _0x17dbd1.ts >= _0x55e826);
                const _0x17b153 = _0x460145.messages.filter(_0x1f5c4a => (_0x1f5c4a.kind === "text" || _0x1f5c4a.kind === "image") && _0x1f5c4a.senderId === _0x3c81af.speaker.id && _0x1f5c4a.ts >= _0x55e826);
                const _0x2f796c = _0x460145.messages.filter(_0x3342bb => (_0x3342bb.kind === "text" || _0x3342bb.kind === "image") && _0x3342bb.from !== "me" && _0x3342bb.senderId !== _0x3c81af.speaker.id && _0x3342bb.ts >= _0x55e826);
                const _0x524901 = _0x21295a ? _0x2f796c : [];
                let _0x359bf4 = _0x5dcf1a;
                let _0x1afc0a = _0x17b153;
                let _0xb9ee14 = _0x524901;
                let _0x2ce0c1 = null;
                const _0x13b3df = Math.random() * 100;
                if (_0x13b3df < 60 && _0x359bf4.length) {
                  _0x2ce0c1 = _0x359bf4;
                } else if (_0x13b3df < 90 && _0x1afc0a.length) {
                  _0x2ce0c1 = _0x1afc0a;
                } else if (_0xb9ee14.length) {
                  _0x2ce0c1 = _0xb9ee14;
                } else if (_0x1afc0a.length) {
                  _0x2ce0c1 = _0x1afc0a;
                } else if (_0x359bf4.length) {
                  _0x2ce0c1 = _0x359bf4;
                }
                if (_0x2ce0c1 && _0x2ce0c1.length) {
                  const _0x537511 = _0x2ce0c1[Math.floor(Math.random() * _0x2ce0c1.length)];
                  _0x5d3428 = _0x537511.id;
                  _0x1e9e0b = _0x537511.kind === "image" ? "[图片]" : _0x537511.body || "";
                  _0x5f5aa1 = _0x537511.from === "me" ? _0x2c9b17.name : _0x537511.senderName || _0x460145.name;
                }
              }
            }
            const _0x12ab04 = _0x159fce.includes("@" + _0x2c9b17.name);
            if (_0x5d3428 && _0x5f5aa1 && _0x5f5aa1 !== _0x2c9b17.name && _0x5f5aa1 !== _0x3c81af.speaker.name) {
              if (_0x516e39.length > 0) {
                // 随机抽取增强：引用他人消息时改写用的公用字卡也跨分组均匀抽取
                const _0x2bec92 = _drawOne(_pubKey, _pubLists);
                if (_0x2bec92 != null) {
                  const _0x38df64 = _0x159fce.match(/^@[^，，]+[，，]/);
                  _0x159fce = (_0x38df64 ? _0x38df64[0] : "") + _0x2bec92;
                }
              }
            }
            const _0x2c18fc = _0x191a6e(_0x159fce);
            const _0x3a1955 = {
              id: Date.now().toString() + Math.random(),
              from: "them",
              senderName: _0x3c81af.speaker.name,
              senderId: _0x3c81af.speaker.id,
              kind: "text",
              body: _0x159fce,
              ts: Date.now(),
              state: "sent",
              atBodies: _0x2c18fc,
              atMe: _0x12ab04
            };
            // 拼字卡：只有正文结尾确实是「这几张拼起来的」才标记（被 @ / 引用改写过的就不标）
            if (Array.isArray(_0x3c81af.item.parts) && _0x3c81af.item.parts.length > 1) {
              const _czJoin = _0x3c81af.item.parts.join("，");
              if (String(_0x159fce).slice(-_czJoin.length) === _czJoin) { _0x3a1955.parts = _0x3c81af.item.parts; }
            }
            if (_0x5d3428) {
              _0x3a1955.quoteId = _0x5d3428;
              _0x3a1955.quoteBody = _0x1e9e0b;
              _0x3a1955.quoteSender = _0x5f5aa1;
            }
            _0x460145.messages.push(_0x3a1955);
            if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x460145.id) {
              _0x460145.unread = (_0x460145.unread || 0) + 1;
            }
            try { dispatchIncomingMessageNotification(_0x460145, _0x3a1955); } catch(e){}
            _0x2a7cbe();

            // 群成员撤回消息功能：本轮是否撤回已在循环外判定（每轮最多撤回一条）
            if (_0x3c81af._grpRecall) {
              const _0xgrp_recall_delay = Math.random() * 12000 + 3000;
              setTimeout(() => {
                const _0xmsg_idx = _0x460145.messages.findIndex(m => m.id === _0x3a1955.id);
                if (_0xmsg_idx !== -1) {
                  const _0xre_body = _0x3a1955.senderName + " 撤回了一条消息";
                  _0x460145.messages.splice(_0xmsg_idx, 1, {
                    id: _0x3a1955.id + "_recall",
                    from: "system",
                    kind: "text",
                    body: _0xre_body,
                    originalBody: String(_0x3a1955.body || ""),
                    originalParts: Array.isArray(_0x3a1955.parts) ? _0x3a1955.parts : null,
                    ts: Date.now()
                  });
                  try {
                    sendSimpleNotification(_0x460145.name, _0xre_body, { contactId: _0x460145.id });
                  } catch(e) {}
                  if (_0x3d1a05.value === "chat" && _0x30990b.value === _0x460145.id) {
                    _0x2a7cbe();
                  }
                }
              }, _0xgrp_recall_delay);
            }
          }, _0x4cdfdb);
        });
      }, _0x5eb081);
    };
    const _0xb6ae08 = (_0xarg, _0xforce) => {
      const _0x467117 = _0xarg || _0x4093ab.value;
      /* 删除总闸：会话已删、或联系人/群已不存在 → 一律不再发言。
         排期里存的是旧对象引用，人从数组移除后对象仍在内存，靠这道闸拦住所有迟到的补发。 */
      if (_0x467117 && (_0x467117.sessionDeleted === true || !_anAliveId(_0x467117.id))) {
        return;
      }
      if (!_0x467117 || _isComposing(_0x467117.id)) {
        return;
      }
      if (!_0x467117.isGroup) {
        _0x2f6b5d(_0x467117);
      }
      if (_0x467117.isGroup) {
        _0x2f6b5d(_0x467117);
      }
      if (!_0x467117.isGroup && _0x467117.config.hbProactive && _ratioHit(_0x467117, "hb_private", _0x467117.config.hbProactiveRate, 0)) {
        const _0x3e65ff = _0x38faea();
        const _0x5ce472 = _0x578797(_0x467117, _0x467117);
        const _0xhb_msg_obj = {
          id: _mkMid("hb"),
          from: "them",
          kind: "hongbao",
          isGroup: false,
          amount: _0x3e65ff,
          remark: _0x5ce472 || null,
          ts: Date.now(),
          state: "sent",
          received: false,
          returned: false,
          expireAt: Date.now() + 86400000
        };
        // 同一个红包被刷成一串（同金额 + 同备注 + 同一发送人）时只留第一条
        if (!_hbDupOf(_0x467117, _0xhb_msg_obj)) {
          _0x467117.messages.push(_0xhb_msg_obj);
          // 对方（单聊联系人）发红包 → 实时从对方钱包扣掉这笔红包金额，余额不足时可为负数
          _balAdd(_0x467117, -_0x3e65ff);
          if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x467117.id) {
            _0x467117.unread = (_0x467117.unread || 0) + 1;
          }
          try {
            const _0xrem = _0x5ce472 ? " (" + _0x5ce472 + ")" : "";
            sendSimpleNotification(_0x467117.name, _0x467117.name + "发来了红包" + _0xrem, { contactId: _0x467117.id });
          } catch(e) {}
          _0x2a7cbe();
        }
        // 发红包是附加行为，不再 return —— 继续走下面的正常回复
      }
      if (_0x467117.isGroup && _0x467117.memberIds && _0x467117.memberIds.length > 0) {
        const _0x2f3772 = _0x467117.memberIds.map(_0x25623e => _0x490961.value.find(_0x35d7c0 => _0x35d7c0.id === _0x25623e)).filter(Boolean);
        if (!_0x2f3772.length) {
          return;
        }
        if (!_0x467117.config.hbProactive) {
          // 未开启「对方主动发红包」：跳过发红包，但继续正常回复（不再阻断成员回复）
        } else {
        const _0x1e6d44 = _0x467117.config.hbGroupEnabled ? _0x467117.config.hbGroupRate || 0 : 0;
        const _0x2e8758 = _0x467117.config.hbSingleEnabled ? _0x467117.config.hbSingleRate || 0 : 0;
        if (_ratioHit(_0x467117, "hb_group", _0x1e6d44, 0)) {
          const _0x4801d7 = _0x2f3772[Math.floor(Math.random() * _0x2f3772.length)];
          const _0x279f36 = _0x38faea();
          const _0xf77023 = Math.min(_0x2f3772.length, 5);
          const _0x15ba6d = Math.max(1, Math.floor(Math.random() * _0xf77023) + 1);
          const _0x4668f8 = _0x2a6a8c(_0x279f36, _0x15ba6d);
          const _0xaa0595 = _0x578797(_0x467117, _0x4801d7);
          const _0x4b590c = Math.random() * 2000 + 500;
          const _0xcdf872 = _mkMid("hbgrp");
          const _0xgrpDup = _hbDupOf(_0x467117, { kind: "hongbao", isGroup: true, totalAmount: _0x279f36, remark: _0xaa0595 || null, senderId: _0x4801d7.id, ts: Date.now() });
          setTimeout(() => {
            if (_0xgrpDup) { return; }
            _0x467117.messages.push({
              id: _0xcdf872,
              from: "them",
              senderName: _0x4801d7.name,
              senderId: _0x4801d7.id,
              kind: "hongbao",
              isGroup: true,
              totalAmount: _0x279f36,
              totalCount: _0x15ba6d,
              packets: [..._0x4668f8],
              grabs: [],
              remark: _0xaa0595 || null,
              ts: Date.now(),
              state: "sent",
              returned: false,
              expireAt: Date.now() + 86400000
            });
            // 群成员发群红包 → 实时从该成员钱包扣掉红包总额，余额不足时可为负数
            _balAdd(_0x4801d7, -_0x279f36);
            if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x467117.id) {
              _0x467117.unread = (_0x467117.unread || 0) + 1;
            }
            try {
              const _0xrem = _0xaa0595 ? " (" + _0xaa0595 + ")" : "";
              sendSimpleNotification(_0x467117.name, _0x4801d7.name + "发了群红包" + _0xrem, { contactId: _0x467117.id });
            } catch(e) {}
            _0x2a7cbe();
            const _0x1dd272 = _0x2f3772.filter(_0x25b336 => _0x25b336.id !== _0x4801d7.id).sort(() => Math.random() - 0.5).slice(0, _0x15ba6d);
            _0x1dd272.forEach((_0x178e31, _0x374d70) => {
              setTimeout(() => {
                const _0xa02f40 = _0x467117.messages.find(_0x4497f0 => _0x4497f0.id === _0xcdf872);
                if (!_0xa02f40 || _0xa02f40.grabs.length >= _0xa02f40.totalCount) {
                  return;
                }
                const _0x55aa92 = _0xa02f40.grabs.length;
                const _0x2af6ec = _0x523508(_0xa02f40.packets[_0x55aa92], _0xa02f40.packets[_0xa02f40.packets.length - 1]);
                _0xa02f40.grabs.push({
                  who: _0x178e31.id,
                  name: _0x178e31.name,
                  face: _0x178e31.face || "",
                  amt: _0x2af6ec,
                  ts: Date.now(),
                  best: false
                });
                if (_0xa02f40.grabs.length === _0xa02f40.totalCount) {
                  const _0x4b84aa = _0xa02f40.grabs.reduce((_0x4e6668, _0x58458f) => _0x58458f.amt > _0x4e6668.amt ? _0x58458f : _0x4e6668, _0xa02f40.grabs[0]);
                  _0xa02f40.grabs.forEach(_0x2ba75 => _0x2ba75.best = _0x2ba75 === _0x4b84aa);
                }
                _0x178e31.balance = Math.round((_balOf(_0x178e31) + _0x2af6ec) * 100) / 100;
                _0x2a7cbe();
              }, (_0x374d70 + 1) * (Math.random() * 2500 + 800));
            });
          }, _0x4b590c);
        } else if (_ratioHit(_0x467117, "hb_single", _0x2e8758, 0)) {
          const _0x1e2925 = _0x2f3772[Math.floor(Math.random() * _0x2f3772.length)];
          const _0x1878b2 = _0x38faea();
          const _0x2e8918 = _0x578797(_0x467117, _0x1e2925);
          const _0x18bf2d = Math.random() * 2000 + 500;
          const _0xsglDup = _hbDupOf(_0x467117, { kind: "hongbao", isGroup: false, amount: _0x1878b2, remark: _0x2e8918 || null, senderId: _0x1e2925.id, ts: Date.now() });
          setTimeout(() => {
            if (_0xsglDup) { return; }
            _0x467117.messages.push({
              id: _mkMid("hbsgl"),
              from: "them",
              senderName: _0x1e2925.name,
              senderId: _0x1e2925.id,
              kind: "hongbao",
              isGroup: false,
              amount: _0x1878b2,
              remark: _0x2e8918 || null,
              ts: Date.now(),
              state: "sent",
              received: false,
              returned: false,
              expireAt: Date.now() + 86400000
            });
            // 群成员发专属红包 → 实时从该成员钱包扣掉红包金额，余额不足时可为负数
            _balAdd(_0x1e2925, -_0x1878b2);
            if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x467117.id) {
              _0x467117.unread = (_0x467117.unread || 0) + 1;
            }
            try {
              const _0xrem = _0x2e8918 ? " (" + _0x2e8918 + ")" : "";
              sendSimpleNotification(_0x467117.name, _0x1e2925.name + "发了专属红包" + _0xrem, { contactId: _0x467117.id });
            } catch(e) {}
            _0x2a7cbe();
          }, _0x18bf2d);
        }
        }
        const _0x572f74 = _0x452ab4.value;
        _0x452ab4.value = [];
        const _0x44b80a = _0x572f74.map(_0x2d058b => _0x2d058b.id);
        const _0x1bfbce = _0x44b80a.map(_0xd1a972 => _0x2f3772.find(_0xb1553 => _0xb1553.id === _0xd1a972)).filter(Boolean);
        const _0x5df12d = _0x2f3772.filter(_0x3ffd66 => !_0x44b80a.includes(_0x3ffd66.id));
        const _0x1528a7 = [..._0x5df12d].sort(() => Math.random() - 0.5);
        const _0x31040a = Math.max(0, Math.floor(Math.random() * 2) + (_0x1bfbce.length ? 0 : 2) - _0x1bfbce.length);
        const _0x16d40e = [..._0x1bfbce, ..._0x1528a7.slice(0, Math.max(_0x31040a, _0x1bfbce.length ? 0 : 2))];
        if (!_0x16d40e.length) {
          return;
        }
        const _0x21199f = _0x572f74.reduce((_0x481133, _0x534240) => {
          _0x481133[_0x534240.id] = _0x534240;
          return _0x481133;
        }, {});
        _0x35a694(_0x467117, _0x16d40e, _0x21199f);
      } else {
        if (!_0xforce && _0x467117.config.readIgnore && _hit(_0x467117.config.readIgnoreRate, 0)) {
          const _0x273eb6 = _lagRange(_0x467117.config);
          _atTime(() => {
            const _0x5f14fe = [..._0x467117.messages].reverse().find(_0x4e2e60 => _0x4e2e60.from === "me" && _0x4e2e60.kind !== "system");
            if (_0x5f14fe) {
              _0x5f14fe.state = "read_no_reply";
            }
          }, _0x273eb6);
          return;
        }
        if (_0x30990b.value === _0x467117.id) {
          _0x5563f9.value = [];
        }
        const _0x27ee01 = _lagRange(_0x467117.config);
        // 临近发出前才亮起「正在输入」，而不是一开始就亮着等满整个延迟
        _scheduleTyping(_0x467117, _0x27ee01);
        // v1.0.139 系统账号：系统按自己的设置独立掷一次回复
        try { _sysAccReply(_0x467117); } catch (e) {}
        _atTime(() => {
          _setComposing(_0x467117.id, false);
          // 会话已被删除 → 丢弃这条延迟回复，避免删掉的会话又被消息顶回列表
          if (_0x467117.sessionDeleted === true) return;
          const _0x360454 = _0x467117.groups ? _0x467117.groups.flatMap(_0x5654fa => !_isGrpOff(_0x5654fa) ? _0x5654fa.items : []) : [];
          const _0x56465f = _memePoolFor(_0x467117.config, _0x467117.config.contactMemes || []);
          // 随机抽取增强：字卡库和表情包各自每次全库重新洗牌后等概率抽取
          const _ownLists = _cardListsOf(_0x467117);
          const _ownKey = "priv:" + _0x467117.id;
          const _memeKey = "memepriv:" + _0x467117.id;
          const _drawMeme = () => (_0x56465f.length ? _drawOne(_memeKey, [_0x56465f]) : null);
          const _0x5ae6a7 = _0x523508(_0x467117.config.memeRatio, 30);
          const _0x29bbfd = _0x56465f.length > 0;
          const _0x2800a0 = _0x360454.length > 0;
          if (!_0x2800a0 && !_0x29bbfd) {
            _0x467117.messages.push({
              id: _mkMid("txt"),
              from: "them",
              kind: "text",
              body: "……",
              ts: Date.now(),
              state: "sent"
            });
            _0x2a7cbe();
            return;
          }
          const _0x3fb34d = Math.max(1, _0x523508(_0x467117.config.replyCountMin, 1));
          const _0x12b97d = Math.max(_0x3fb34d, _0x523508(_0x467117.config.replyCountMax, 1));
          const _0x146c6a = Math.floor(Math.random() * (_0x12b97d - _0x3fb34d + 1)) + _0x3fb34d;
          const _0xd46026 = [];
          for (let _0x15c4e9 = 0; _0x15c4e9 < _0x146c6a; _0x15c4e9++) {
            const _0x14fb40 = _0x29bbfd && _ratioHit(_0x467117, "meme", _0x467117.config.memeRatio, 30);
            if (_0x14fb40) {
              const _0x17b01b = _drawMeme();
              if (_0x17b01b) {
                _0xd46026.push({
                  kind: "image",
                  src: _0x17b01b.src
                });
              }
            } else if (_0x2800a0) {
              const _0x471928 = _0x467117.config.combineCards && _hit(_0x467117.config.combineCardsRate, 50);
              if (_0x471928 && _ownLists.length && _0x360454.length >= 2) {
                const _0x2e1552 = Math.max(2, _0x523508(_0x467117.config.combineCardsMin, 2));
                const _0x3544ce = Math.min(_0x360454.length, _0x523508(_0x467117.config.combineCardsMax, 4));
                const _0x469075 = Math.floor(Math.random() * (_0x3544ce - _0x2e1552 + 1)) + _0x2e1552;
                const _0x299a90 = _drawPick(_ownKey, _ownLists, _0x469075);
                _0xd46026.push({
                  kind: "text",
                  text: _0x299a90.join("，") || "……",
                  parts: _0x299a90
                });
              } else {
                _0xd46026.push({
                  kind: "text",
                  text: _drawOne(_ownKey, _ownLists) || "……"
                });
              }
            } else {
              const _0x23af07 = _drawMeme();
              if (_0x23af07) {
                _0xd46026.push({
                  kind: "image",
                  src: _0x23af07.src
                });
              }
            }
          }
          // ── 私聊消息撤回：按「每轮一次」判定（与群聊口径一致，避免一轮多条被放大）──
          if (_0x467117.config.recallEnabled && _hit(_0x467117.config.recallRate, 0)) {
            // v1.0.112 撤回也把表情包算进候选：概率一样判定，抽到谁就撤谁
            const _0xrecallCands = _0xd46026.slice();
            if (_0xrecallCands.length) {
              _0xrecallCands[Math.floor(Math.random() * _0xrecallCands.length)]._recall = true;
            }
          }
          const _0x463494 = Math.max(400, Math.min(2000, Math.round(_0x27ee01 * 0.5 / Math.max(_0xd46026.length, 1))));
          const _0x5888a0 = (_0x3d9784, _0x7b5090) => {
            if (_0x7b5090 >= _0x3d9784.length) {
              return;
            }
            _setComposing(_0x467117.id, true);
            if (_0x30990b.value === _0x467117.id) {
              nextTick(_0x2a7cbe);
            }
            const _0xa89a9d = Math.max(300, Math.min(1200, _0x463494 * 0.7));
            setTimeout(async () => {
              _setComposing(_0x467117.id, false);
              const _0x37e3a5 = _0x3d9784[_0x7b5090];
              const _0x545f18 = _0x7b5090;
              let _0x38b0a7;
              if (_0x37e3a5.kind === "image") {
                const _0xe0ac90 = await _0x357ae1(_0x37e3a5.src);
                _0x38b0a7 = {
                  id: Date.now().toString() + _0x545f18,
                  from: "them",
                  kind: "image",
                  isSticker: true,
                  body: _0xe0ac90,
                  ts: Date.now(),
                  state: "sent"
                };
              } else {
                _0x38b0a7 = {
                  id: Date.now().toString() + _0x545f18,
                  from: "them",
                  kind: "text",
                  body: _0x37e3a5.text,
                  parts: _0x37e3a5.parts,
                  ts: Date.now(),
                  state: "sent",
                  atBodies: _0x191a6e(_0x37e3a5.text),
                  atMe: _0x37e3a5.text.includes("@" + _0x2c9b17.name)
                };
                if (_0x545f18 === 0 && (_0x467117.config.quoteRate || 0) > 0 && _hit(_0x467117.config.quoteRate)) {
                  const _0x335e53 = Date.now() - 14400000;
                  const _0x2e8c78 = _0x467117.messages.filter(_0x26ee11 => _0x26ee11.kind === "text" && _0x26ee11.from !== "system" && _0x26ee11.ts >= _0x335e53);
                  if (_0x2e8c78.length > 0) {
                    const _0x571e1c = _0x2e8c78[Math.floor(Math.random() * _0x2e8c78.length)];
                    _0x38b0a7.quoteId = _0x571e1c.id;
                    _0x38b0a7.quoteBody = _0x571e1c.body.slice(0, 60);
                    _0x38b0a7.quoteSender = _0x571e1c.from === "me" ? _0x2c9b17.name : (_0x571e1c.sysAcc ? (_0x571e1c.senderName || (_0x467117.config && _0x467117.config.sysAccName) || "系统") : _0x467117.name);
                  }
                }
              }
              _0x467117.messages.push(_0x38b0a7);
              if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x467117.id) {
                _0x467117.unread = (_0x467117.unread || 0) + 1;
              }
              try { dispatchIncomingMessageNotification(_0x467117, _0x38b0a7); } catch(e){}
              _0x2a7cbe();
              if (_0x37e3a5._recall) {
                const _0x29b4c0 = Math.random() * 12000 + 3000;
                setTimeout(() => {
                  const _0x176f90 = _0x467117.messages.findIndex(_0x1625db => _0x1625db.id === _0x38b0a7.id);
                  if (_0x176f90 !== -1) {
                    const _0xrecall_text = _0x467117.name + " 撤回了一条消息";
                    _0x467117.messages.splice(_0x176f90, 1, {
                      id: _0x38b0a7.id + "_recall",
                      from: "system",
                      kind: "text",
                      body: _0xrecall_text,
                      originalBody: _0x38b0a7.kind === "image" ? "[表情包]" : String(_0x38b0a7.body || ""),
                      originalKind: _0x38b0a7.kind === "image" ? "image" : "",
                      originalImg: _0x38b0a7.kind === "image" ? String(_0x38b0a7.body || "") : "",
                      originalParts: _0x38b0a7.kind === "text" && Array.isArray(_0x38b0a7.parts) ? _0x38b0a7.parts : null,
                      ts: Date.now()
                    });
                    try {
                      sendSimpleNotification(_0x467117.name, _0xrecall_text, { contactId: _0x467117.id });
                    } catch(e) {}
                  }
                }, _0x29b4c0);
              }
              if (_0x7b5090 + 1 < _0x3d9784.length) {
                setTimeout(() => _0x5888a0(_0x3d9784, _0x7b5090 + 1), _0x463494 - _0xa89a9d);
              }
            }, _0xa89a9d);
          };
          _0x5888a0(_0xd46026, 0);
        }, _0x27ee01);
      }
    };
    // ── v1.0.139 系统账号独立回复：系统像另一个联系人一样，按自己的延迟 / 条数 / 表情包占比独立回复 ──
    //    内容仍取自该联系人的字卡库与表情包库；红包 / 转账 / 通话等仍只归联系人
    const _sysAccReply = _c => {
      // v1.0.151 旧数据兜底：v1.0.139 新增的独立回复字段可能还没写进老存档
      try { _sysAccEnsure(_c); } catch (e) {}
      const _cfg = _c && _c.config ? _c.config : null;
      if (!_c || _c.isGroup || !_cfg || !_cfg.sysAccOn) { return; }
      if (!_hit(_cfg.sysAccRate, 50)) { return; }
      const _lagA = _0x47b851(_cfg.sysAccLagMin, _cfg.sysAccLagMinUnit || "s");
      const _lagB = _0x47b851(_cfg.sysAccLagMax, _cfg.sysAccLagMaxUnit || "s");
      const _lo = Math.min(_lagA, _lagB);
      const _hi = Math.max(_lagA, _lagB);
      const _lag = Math.random() * (_hi - _lo) + _lo;
      _scheduleTyping(_c, _lag);
      _atTime(() => {
        _setComposing(_c.id, false);
        if (_c.sessionDeleted === true) return;
        const _cntMin = Math.max(1, _0x523508(_cfg.sysAccCountMin, 1));
        const _cntMax = Math.max(_cntMin, _0x523508(_cfg.sysAccCountMax, 1));
        const _cnt = Math.floor(Math.random() * (_cntMax - _cntMin + 1)) + _cntMin;
        const _lists = _cardListsOf(_c);
        const _libKey = "sysacc:" + _c.id;
        const _memes = _memePoolFor(_cfg, _cfg.contactMemes || []);
        const _memeKey = "sysaccmeme:" + _c.id;
        const _drawMeme = () => (_memes.length ? _drawOne(_memeKey, [_memes]) : null);
        const _gap = Math.max(400, Math.min(2000, Math.round(_lag * 0.5 / Math.max(_cnt, 1))));
        const _pushOne = _i => {
          _setComposing(_c.id, true);
          if (_0x30990b.value === _c.id) {
            nextTick(_0x2a7cbe);
          }
          const _wait = Math.max(300, Math.min(1200, _gap * 0.7));
          setTimeout(async () => {
            _setComposing(_c.id, false);
            if (_c.sessionDeleted === true) return;
            let _msg = null;
            if (_memes.length && _hit(_cfg.sysAccMemeRatio, 30)) {
              const _m = _drawMeme();
              if (_m) {
                const _src = await _0x357ae1(_m.src);
                _msg = {
                  id: Date.now().toString() + "sa" + _i,
                  from: "them",
                  kind: "image",
                  isSticker: true,
                  body: _src,
                  ts: Date.now(),
                  state: "sent"
                };
              }
            }
            if (!_msg) {
              let _saBody = "……";
              let _saParts = null;
              if (_lists && _lists.length) {
                const _saFlat = _lists.reduce((_s, _l) => _s + ((_l && _l.length) || 0), 0);
                // 拼字卡：跟随该联系人的拼字卡设置（开关 / 概率 / 最少～最多张），和联系人本人发消息口径一致
                if (_cfg.combineCards && _hit(_cfg.combineCardsRate, 50) && _saFlat >= 2) {
                  const _saLo = Math.max(2, _0x523508(_cfg.combineCardsMin, 2));
                  const _saHi = Math.min(_saFlat, _0x523508(_cfg.combineCardsMax, 4));
                  const _saN = Math.floor(Math.random() * (_saHi - _saLo + 1)) + _saLo;
                  _saParts = _drawPick(_libKey, _lists, _saN);
                  _saBody = (_saParts && _saParts.length ? _saParts.join("，") : null) || _drawOne(_libKey, _lists) || "……";
                  if (!_saParts || _saParts.length < 2) { _saParts = null; }
                } else {
                  _saBody = _drawOne(_libKey, _lists) || "……";
                }
              }
              _msg = {
                id: Date.now().toString() + "sa" + _i,
                from: "them",
                kind: "text",
                body: _saBody,
                ts: Date.now(),
                state: "sent"
              };
              if (_saParts && _saParts.length > 1) { _msg.parts = _saParts; }
            }
            _msg.sysAcc = true;
            _msg.senderName = _cfg.sysAccName || "系统";
            _c.messages.push(_msg);
            if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _c.id) {
              _c.unread = (_c.unread || 0) + 1;
            }
            try { dispatchIncomingMessageNotification(_c, _msg); } catch (e) {}
            _0x2a7cbe();
            if (_i + 1 < _cnt) {
              setTimeout(() => _pushOne(_i + 1), _gap - _wait);
            }
          }, _wait);
        };
        _pushOne(0);
      }, _lag);
    };
    const _0x4b3e3e = () => _0xb6ae08();
    // ── 用户点击表情包发送后，强制触发一次对方（或群成员）的回复 ──
    //    不受「已读不回」影响；内容可能是红包 / 字卡 / 表情包 / 拍一拍（走正常回复逻辑）。
    const _forceThemReply = _0x8f2b1a => {
      if (!_0x8f2b1a) {
        return;
      }
      _0x1bf6ad[_0x8f2b1a.id] = false;
      if (_0x8f2b1a.isGroup) {
        const _mems = (_0x8f2b1a.memberIds || []).map(_i => _0x490961.value.find(_x => _x.id === _i)).filter(Boolean);
        if (!_mems.length) {
          return;
        }
        const _n = Math.max(1, Math.min(_mems.length, Math.floor(Math.random() * Math.min(_mems.length, 3)) + 1));
        const _picked = [..._mems].sort(() => Math.random() - 0.5).slice(0, _n);
        _0x35a694(_0x8f2b1a, _picked, {});
      } else {
        _0xb6ae08(_0x8f2b1a, true);
      }
    };
    const _0x300545 = async _0x2f9110 => {
      const _0x59ba8f = _0x4093ab.value;
      if (!_0x59ba8f) { return; }
      const _0x5f4e49 = (_0x2f9110 && _0x2f9110.target && _0x2f9110.target.files) ? _0x2f9110.target.files[0] : null;
      try { if (_0x2f9110 && _0x2f9110.target) { _0x2f9110.target.value = ""; } } catch (e) {}
      if (!_0x5f4e49) { return; }
      // 气泡本来只显示 120px 宽，没必要让浏览器去解码一张 800px 的大图：
      // 存一份 800 的原图（点开放大用）+ 一份 360 的缩略图（气泡里用，3 倍屏也清楚）
      const _img = await _imgPrep(_0x5f4e49, 800, 0.75, 360);
      if (!_img || !_img.src) {
        anAlert('提示', '这张图片打不开，换一张试试。');
        return;
      }
      const _target = _0x4093ab.value;
      if (!_target) { return; }
      const _0x478dd5 = Date.now().toString();
      const _msg = { id: _0x478dd5, from: "me", kind: "image", body: _img.src, ts: Date.now(), state: "sent" };
      if (_img.thumb) { _msg.thumb = _img.thumb; }
      _target.messages.push(_msg);
      _0x2a7cbe();
      setTimeout(() => {
        const _0x4978ae = _target.messages.find(_0x3a1d65 => _0x3a1d65.id === _0x478dd5);
        if (_0x4978ae) { _0x4978ae.state = "read"; }
      }, Math.random() * 1500 + 800);
      _0x452ab4.value = [];
      _0xb6ae08();
    };    const _0x2c2213 = _0x225c05 => {
      const _0x5255b5 = _0x4093ab.value;
      if (_0x5255b5) {
        _0x5255b5.messages = _0x5255b5.messages.filter(_0xe1b83a => _0xe1b83a.id !== _0x225c05);
      }
    };
    const _0x54cfaf = reactive({
      show: false,
      msg: null,
      x: 0,
      y: 0
    });
    const _0x4cb4ef = ref(null);
    const _0x3ec743 = (_0x5da639, _0x38e396) => {
      if (_0x38e396.kind === "hongbao") {
        return;
      }
      if (_0x38e396.from === "system") {
        return;
      }
      const _0x5cb5e9 = window.innerWidth;
      const _0x345977 = window.innerHeight;
      const _0x49c390 = 165;
      const _0x5a4edb = 48;
      let _0x486db5 = _0x5da639.clientX;
      let _0x1688ca = _0x5da639.clientY + 8;
      if (_0x486db5 + _0x49c390 > _0x5cb5e9 - 8) {
        _0x486db5 = _0x5cb5e9 - _0x49c390 - 8;
      }
      if (_0x1688ca + _0x5a4edb > _0x345977 - 8) {
        _0x1688ca = _0x5da639.clientY - _0x5a4edb - 8;
      }
      _0x54cfaf.show = true;
      _0x54cfaf.msg = _0x38e396;
      _0x54cfaf.x = _0x486db5;
      _0x54cfaf.y = _0x1688ca;
      // 菜单里的项数会变（比如语音多一项「播放语音」），所以弹出后按实际大小再贴一次边，
      // 不然最右边那项会被屏幕边上截掉
      nextTick(() => {
        try {
          const _el = document.querySelector(".msg-menu");
          if (!_el) { return; }
          const _r = _el.getBoundingClientRect();
          const _vw = window.innerWidth;
          const _vh = window.innerHeight;
          let _x = _0x486db5;
          let _y = _0x1688ca;
          if (_x + _r.width > _vw - 8) { _x = _vw - _r.width - 8; }
          if (_x < 8) { _x = 8; }
          if (_y + _r.height > _vh - 8) { _y = _0x5da639.clientY - _r.height - 8; }
          if (_y < 8) { _y = 8; }
          _0x54cfaf.x = _x;
          _0x54cfaf.y = _y;
        } catch (e) {}
      });
    };
    const _0x16d17d = () => {
      const _0x2697b6 = _0x4093ab.value;
      if (!_0x2697b6 || !_0x54cfaf.msg) {
        return;
      }
      _0x2697b6.messages = _0x2697b6.messages.filter(_0x58dbb0 => _0x58dbb0.id !== _0x54cfaf.msg.id);
      _0x54cfaf.show = false;
    };
    // ── 自绘「编辑」弹窗（替代浏览器原生 prompt，原生框在 APP 里又丑又像网页链接）──
    //    同时服务「编辑自己的文字消息」与「编辑朋友圈评论」两处。
    const editMsgModal = reactive({
      show: false,
      value: "",
      target: null,
      title: "编辑消息",
      kind: "msg",
      placeholder: "输入新的消息内容..."
    });
    const openEditMsgModal = _m => {
      if (!_m || _m.from !== "me") {
        return;
      }
      editMsgModal.target = _m;
      editMsgModal.value = _m.body || "";
      editMsgModal.title = "编辑消息";
      editMsgModal.kind = "msg";
      editMsgModal.placeholder = "输入新的消息内容...";
      editMsgModal.show = true;
    };
    const openEditCommentModal = _c => {
      if (!_c) {
        return;
      }
      editMsgModal.target = _c;
      editMsgModal.value = _c.text || "";
      editMsgModal.title = "编辑评论";
      editMsgModal.kind = "pyqComment";
      editMsgModal.placeholder = "输入新的评论内容...";
      editMsgModal.show = true;
    };
    // 拍一拍字卡：点击小铅笔直接修改任意一条字卡
    const openEditPokeCard = (_arr, _idx, _label) => {
      if (!_arr || typeof _idx !== "number" || _idx < 0 || _idx >= _arr.length) {
        return;
      }
      editMsgModal.target = {
        __poke: true,
        arr: _arr,
        index: _idx
      };
      editMsgModal.value = _arr[_idx] != null ? String(_arr[_idx]) : "";
      editMsgModal.title = _label || "编辑拍一拍字卡";
      editMsgModal.kind = "pokeCard";
      editMsgModal.placeholder = "输入拍一拍附带语，如：轻轻戳了戳你";
      editMsgModal.show = true;
    };
    const submitEditMsg = () => {
      const _v = String(editMsgModal.value || "").trim();
      const _t = editMsgModal.target;
      if (_t && _v !== "") {
        if (editMsgModal.kind === "pyqComment") {
          _t.text = _v;
          _0x502407();
        } else if (editMsgModal.kind === "pokeCard") {
          if (_t.__poke && _t.arr) {
            _t.arr[_t.index] = _v;
            _0x3104df();
          }
        } else {
          _t.body = _v;
          _0x3104df();
        }
      }
      editMsgModal.show = false;
      editMsgModal.target = null;
    };
    const cancelEditMsg = () => {
      editMsgModal.show = false;
      editMsgModal.target = null;
    };
    const doEditMyMsg = () => {
      if (!_0x54cfaf.msg || _0x54cfaf.msg.from !== "me") return;
      const m = _0x54cfaf.msg;
      _0x54cfaf.show = false;
      openEditMsgModal(m);
    };

    const quickEditMsg = (m) => {
      if (!m || m.from !== "me" || m.kind !== "text") return;
      openEditMsgModal(m);
    };

    const showRecallOriginal = (sysMsg) => {
      // 表情包撤回：点「查看」直接把那张图放大看
      if (sysMsg && sysMsg.originalKind === "image" && sysMsg.originalImg) {
        _0x5d6ebf.value = String(sysMsg.originalImg);
        return;
      }
      const _rb = sysMsg && sysMsg.originalBody ? String(sysMsg.originalBody) : "";
      if (!_rb) { return; }
      // 拼字卡：原文是多张字卡拼起来的，就保留字卡之间的下划线样式渲染，而不是一整行纯文本
      const _op = sysMsg && Array.isArray(sysMsg.originalParts) ? sysMsg.originalParts : null;
      if (_op && _op.length > 1) {
        anAlert("撤回的消息", _czHtml(_rb, _op), "知道了", null, true);
        return;
      }
      anAlert("撤回的消息", _rb);
    };
    const doReEditRecallMsg = (sysMsg) => {
      if (sysMsg && sysMsg.originalBody) {
        _setDraftText(String(sysMsg.originalBody));
        nextTick(() => {
          if (_0x586cd2.value) {
            _0x586cd2.value.focus();
            try {
              const _rl = _0x2bcd8d.value.length;
              _0x586cd2.value.setSelectionRange(_rl, _rl);
              _0x586cd2.value.style.height = "auto";
              _0x586cd2.value.style.height = _0x586cd2.value.scrollHeight + "px";
            } catch (e) {}
          }
        });
      }
    };

    const _0x572012 = () => {
      const _0x5a432a = _0x4093ab.value;
      if (!_0x5a432a || !_0x54cfaf.msg) {
        return;
      }
      const _0x5e34f4 = _0x54cfaf.msg;
      // 只能撤回自己发的消息：对方（或对方群成员）的消息不允许代为撤回，只能引用 / 删除
      if (_0x5e34f4.from !== "me") {
        _0x54cfaf.show = false;
        try { _showToast("只能撤回自己发的消息，对方的消息可以引用或删除"); } catch (e) {}
        return;
      }
      _0x54cfaf.show = false;
      const _0x13da06 = _0x5a432a.messages.findIndex(_0x2b313a => _0x2b313a.id === _0x5e34f4.id);
      if (_0x13da06 === -1) {
        return;
      }
      const isMe = _0x5e34f4.from === "me";
      const _0x5cbcee = isMe ? "你" : (_0x5a432a.isGroup ? (_0x419914(_0x5e34f4.senderId) || _0x5e34f4.senderName || _0x5a432a.name) : _0x5a432a.name);
      _0x5a432a.messages.splice(_0x13da06, 1, {
        id: _0x5e34f4.id + "_recall",
        from: "system",
        kind: "text",
        body: _0x5cbcee + " 撤回了一条消息",
        canReEdit: isMe && _0x5e34f4.kind === "text",
        originalBody: _0x5e34f4.kind === "text" ? String(_0x5e34f4.body || "") : (_0x5e34f4.kind === "image" ? "[表情包]" : (_0x5e34f4.kind === "voice" ? "[语音]" : "[消息]")),
        originalKind: _0x5e34f4.kind === "image" ? "image" : "",
        originalImg: _0x5e34f4.kind === "image" ? String(_0x5e34f4.body || "") : "",
        originalParts: _0x5e34f4.kind === "text" && Array.isArray(_0x5e34f4.parts) ? _0x5e34f4.parts : null,
        ts: Date.now()
      });
      _0x3104df(); // persist
    };
    const _0x7947ec = () => {
      if (!_0x54cfaf.msg) {
        return;
      }
      const _0x592e3a = _0x54cfaf.msg;
      if (_0x592e3a.kind === "image") {
        _0x4cb4ef.value = {
          ..._0x592e3a,
          body: "[图片]"
        };
      } else if (_0x592e3a.kind === "voice") {
        // 语音不能把那一长串音频数据当引用内容显示出来
        _0x4cb4ef.value = {
          ..._0x592e3a,
          body: "[语音] " + (_0x592e3a.dur || 0) + "\u2033"
        };
      } else {
        _0x4cb4ef.value = _0x592e3a;
      }
      _0x54cfaf.show = false;
      nextTick(() => {
        if (_0x586cd2.value) {
          _0x586cd2.value.focus();
        }
      });
    };
    const _0x139f1e = async _0x5acca7 => {
      if (!_0x5acca7) {
        return;
      }
      if (_winEnsure(_0x5acca7)) {
        await nextTick();
      }
      await nextTick();
      const _0x31e6d1 = document.querySelector("[data-mid=\"" + _0x5acca7 + "\"]");
      if (_0x31e6d1) {
        _0x31e6d1.scrollIntoView({
          behavior: "smooth",
          block: "center"
        });
        _0x31e6d1.style.transition = "background .2s";
        _0x31e6d1.style.background = "rgba(0,0,0,.08)";
        setTimeout(() => {
          _0x31e6d1.style.background = "";
        }, 1000);
      }
    };
    // ── 时间单位 → 毫秒（精准识别 s/秒、m/分/分钟、h/时/小时，含英文写法）──
    const _0x47b851 = (_0x348818, _0xca7e12) => {
      let _0x8f2078 = parseFloat(_0x348818);
      if (!isFinite(_0x8f2078) || isNaN(_0x8f2078)) {
        _0x8f2078 = 0;
      }
      if (_0x8f2078 < 0) {
        _0x8f2078 = 0;
      }
      const _u = String(_0xca7e12 == null ? "s" : _0xca7e12).trim().toLowerCase();
      let _ms;
      if (_u === "m" || _u === "min" || _u === "mins" || _u === "minute" || _u === "minutes" || _u === "分" || _u === "分钟") {
        _ms = _0x8f2078 * 60000;
      } else if (_u === "h" || _u === "hr" || _u === "hrs" || _u === "hour" || _u === "hours" || _u === "时" || _u === "小时") {
        _ms = _0x8f2078 * 3600000;
      } else {
        _ms = _0x8f2078 * 1000;
      }
      if (!isFinite(_ms) || _ms < 0) {
        _ms = 0;
      }
      // setTimeout 上限保护（2^31-1 ms），避免超大值溢出后"立刻/永不"触发
      return Math.min(_ms, 2147483647);
    };
    // ── 概率值归一化：始终返回 0~100 的数值，杜绝越界/NaN 导致概率形同虚设 ──
    const _pct = (_0x1f4a2b, _0x5c9e11) => {
      let _v = parseFloat(_0x1f4a2b);
      if (!isFinite(_v) || isNaN(_v)) {
        _v = parseFloat(_0x5c9e11);
      }
      if (!isFinite(_v) || isNaN(_v)) {
        _v = 0;
      }
      if (_v < 0) {
        _v = 0;
      }
      if (_v > 100) {
        _v = 100;
      }
      return _v;
    };
    // ── 概率命中：严格按用户设置，0% 绝不触发、100% 必定触发 ──
    const _hit = (_0x1f4a2b, _0x5c9e11) => {
      const _p = _pct(_0x1f4a2b, _0x5c9e11);
      if (_p <= 0) {
        return false;
      }
      if (_p >= 100) {
        return true;
      }
      return Math.random() * 100 < _p;
    };
    // ── 回复延迟（毫秒）：自动纠正 min/max 顺序，保证"设置多久就是多久" ──
    const _lagRange = _0x2b7c4d => {
      const _a = _0x47b851(_0x2b7c4d.lagMin, _0x2b7c4d.lagMinUnit || "s");
      const _b = _0x47b851(_0x2b7c4d.lagMax, _0x2b7c4d.lagMaxUnit || "s");
      const _lo = Math.min(_a, _b);
      const _hi = Math.max(_a, _b);
      return Math.random() * (_hi - _lo) + _lo;
    };
    // ── 统一延时调度（朋友圈发帖 / 点赞 / 评论 / 回复、对方回复延迟 都走这里）──
    //    为什么不再「一个任务挂一个 setTimeout」：
    //      套壳 APP 切到后台后，页面里成百上千个各自独立的定时器会被系统整体节流或冻结，
    //      结果就是「到了时间什么也没发生」，只有等用户重新打开应用才补上。
    //    现在改成：任务只登记「到点时间 + 要做的事」，由下面这一个心跳统一驱动。
    //      只要页面还活着（保活信号在跑），心跳每走一步就会把已经到点的任务立刻执行，
    //      朋友圈通知因此能在后台按设定时间准点弹出，而不是拖到重新打开应用。
    let _atTimeSeq = 0;
    const _atTimeReg = {};
    let _atTimeBeat = null;

    // 把「下一次检查」精确安排到最近一个任务的到点时刻（封顶 1 秒）。
    //   这样秒级的间隔不会因为「整秒轮询差一点没赶上」而白等一轮，
    //   同时又保留 1 秒的上限，避免在后台过于频繁地唤醒页面。
    //   没有待办任务时不挂任何计时器，空闲时零开销。
    const _atTimePlan = () => {
      if (_atTimeBeat) {
        clearTimeout(_atTimeBeat);
        _atTimeBeat = null;
      }
      let _next = Infinity;
      const _ids = Object.keys(_atTimeReg);
      for (let _i = 0; _i < _ids.length; _i++) {
        const _r = _atTimeReg[_ids[_i]];
        if (_r && _r.alive && _r.deadline < _next) {
          _next = _r.deadline;
        }
      }
      if (_next === Infinity) {
        return;
      }
      const _wait = Math.max(0, Math.min(_next - Date.now(), 1000));
      _atTimeBeat = setTimeout(() => {
        _atTimeBeat = null;
        _atTimeFlush();
      }, _wait);
    };

    const _atTimeFlush = () => {
      const _now = Date.now();
      const _ids = Object.keys(_atTimeReg);
      for (let _i = 0; _i < _ids.length; _i++) {
        const _id = _ids[_i];
        const _r = _atTimeReg[_id];
        if (!_r) {
          continue;
        }
        if (!_r.alive) {
          delete _atTimeReg[_id];
          continue;
        }
        if (_now >= _r.deadline) {
          delete _atTimeReg[_id];
          try {
            _r.cb();
          } catch (_e) {
            console.error(_e);
          }
        }
      }
      _atTimePlan();
    };

    const _atTime = (_0x9c1e5a, _0x2aa0f7) => {
      const _id = ++_atTimeSeq;
      _atTimeReg[_id] = {
        alive: true,
        deadline: Date.now() + Math.max(0, _0x2aa0f7 || 0),
        cb: _0x9c1e5a
      };
      _atTimePlan();
      return _id;
    };
    // 取消一个延时任务
    const _clearAt = _id => {
      const _r = _atTimeReg[_id];
      if (_r) {
        _r.alive = false;
        delete _atTimeReg[_id];
        _atTimePlan();
      }
    };

    // ══════════ 「正在输入」显示时机 ══════════
    //    真人不会在别人刚发完消息的瞬间就开始打字。这里改成：
    //      · 等待时间很长（例如把间隔 / 延迟设成 1 小时）→ 大部分时间不显示「正在输入」，
    //        只在快到点前的十几秒才亮起来，紧接着消息就发出来；
    //      · 等待时间很短（例如 10 秒）→ 提前量已覆盖全程，于是从一开始就显示「正在输入」。
    //    对方主动发消息、回复用户消息走的都是这一套逻辑。
    const _typingTimers = {};
    const _scheduleTyping = (_c, _delay) => {
      const _id = _c && _c.id;
      if (!_id) {
        return;
      }
      // 先收掉上一轮还没走完的输入状态安排，避免旧状态残留
      if (_typingTimers[_id]) {
        try {
          _clearAt(_typingTimers[_id]);
        } catch (_e) {}
        delete _typingTimers[_id];
      }
      _setComposing(_id, false);
      const _lead = 15000 + Math.floor(Math.random() * 5001);   // 提前 15~20 秒亮起「正在输入」
      const _after = Math.max(0, (_delay || 0) - _lead);
      _typingTimers[_id] = _atTime(() => {
        delete _typingTimers[_id];
        _setComposing(_id, true);
        if (_0x30990b.value === _id) {
          nextTick(_0x2a7cbe);
        }
      }, _after);
    };
    // ── 群聊「主动发消息」的成员发言生成 ──
    //    以前这段被包在 setInterval 里，而且群聊压根没被注册（只遍历了联系人），
    //    所以「给群聊设了成员主动发消息间隔，却一直没有成员主动发消息」。
    const _proactiveFireGroup = _0x30f22e => {
      /* 删除总闸：群已删 / 会话已删 / 群已不存在 → 群里任何成员都不再发言 */
      if (!_0x30f22e || _0x30f22e.sessionDeleted === true || !_anAliveId(_0x30f22e.id)) {
        return;
      }
      {
        {
          if (_isComposing(_0x30f22e.id)) {
            return;
          }
          const _0xca8a91 = (_0x30f22e.memberIds || []).map(_0x35b124 => _0x490961.value.find(_0xd0c33d => _0xd0c33d.id === _0x35b124)).filter(Boolean);
          if (!_0xca8a91.length) {
            return;
          }
          const _0x24681b = Math.floor(Math.random() * _0xca8a91.length) + 1;
          const _0xc5702b = [..._0xca8a91].sort(() => Math.random() - 0.5).slice(0, _0x24681b);
          const _0x4c91bb = [];
          _0xc5702b.forEach(_0x29a765 => {
            const _0x30cd1d = _0x490961.value.find(_0x56bb85 => _0x56bb85.id === _0x29a765.id);
            const _0x109699 = _0x30cd1d && _0x30cd1d.groups ? _0x30cd1d.groups.flatMap(_0x542d12 => !_isGrpOff(_0x542d12) ? _0x542d12.items : []) : [];
            const _0xbbe0ee = _0x30f22e.groups ? _0x30f22e.groups.flatMap(_0x1e502f => !_isGrpOff(_0x1e502f) ? _0x1e502f.items : []) : [];
            const _0x531e99 = _0x30f22e.config.groupCardPublicRate ?? 50;
            let _0x1fa332 = [];
            if (_0x109699.length > 0 && _0xbbe0ee.length > 0) {
              const _0x26ce8d = _ratioHit(_0x30f22e, "cardpool", _0x30f22e.config.groupCardPublicRate, 50);
              _0x1fa332 = _0x26ce8d ? _0xbbe0ee : _0x109699;
            } else if (_0xbbe0ee.length > 0) {
              _0x1fa332 = _0xbbe0ee;
            } else if (_0x109699.length > 0) {
              _0x1fa332 = _0x109699;
            }
            const _0x147c03 = Math.min(_0x1fa332.length || 1, 5);
            const _0x30c05f = _0x523508(_0x30f22e.config.memeRatio, 30);
            const _0x39d063 = _memePoolFor(_0x30f22e.config, _0x30f22e.config.contactMemes || []);
            const _0x2cf4c9 = _0x39d063.length > 0 && _ratioHit(_0x30f22e, "meme", _0x30f22e.config.memeRatio, 30);
            // 随机抽取增强：群聊主动发言的字卡 / 表情包也跨分组均匀抽取
            const _isPub = _0x1fa332 === _0xbbe0ee && _0xbbe0ee.length > 0;
            const _proKey = _isPub ? "grp:" + _0x30f22e.id + ":pub" : "grp:" + _0x30f22e.id + ":mem:" + _0x29a765.id;
            const _proLists = _isPub ? _cardListsOf(_0x30f22e) : _cardListsOf(_0x30cd1d);
            let _0x11c76c;
            if (_0x2cf4c9) {
              const _0x2cdbfe = _drawOne("memegrp:" + _0x30f22e.id, [_0x39d063]);
              _0x11c76c = [{
                kind: "image",
                src: _0x2cdbfe ? _0x2cdbfe.src : _0x39d063[Math.floor(Math.random() * _0x39d063.length)].src
              }];
            } else {
              const _0x56a1d2 = _0x30f22e.config.combineCards && _hit(_0x30f22e.config.combineCardsRate, 50);
              if (_0x56a1d2 && _0x1fa332.length >= 2) {
                const _0x3603b1 = Math.max(2, _0x523508(_0x30f22e.config.combineCardsMin, 2));
                const _0x1702ad = Math.min(_0x1fa332.length, _0x523508(_0x30f22e.config.combineCardsMax, 4));
                const _0x5817d4 = Math.floor(Math.random() * (_0x1702ad - _0x3603b1 + 1)) + _0x3603b1;
                // 拼字卡：同样走交叉分组交错的强随机抽取
                const _0x1b1457 = _drawPick(_proKey, _proLists, _0x5817d4);
                _0x11c76c = [{
                  kind: "text",
                  text: _0x1b1457.join("，") || "……",
                  parts: _0x1b1457
                }];
              } else {
                const _oneCard = _proLists.length ? _drawOne(_proKey, _proLists) : null;
                _0x11c76c = [{
                  kind: "text",
                  text: _oneCard != null ? _oneCard : "……"
                }];
              }
            }
            _0x11c76c.forEach(_0x47bbd3 => _0x4c91bb.push({
              speaker: _0x29a765,
              item: _0x47bbd3
            }));
          });
          _0x4c91bb.sort(() => Math.random() - 0.5);
          // ── 群成员消息撤回：同样按「每轮一次」判定（详见 _0x35a694 内注释）──
          if (_0x30f22e.config && _0x30f22e.config.groupRecallEnabled && _hit(_0x30f22e.config.groupRecallRate, 20)) {
            const _0xgrpRecallCands2 = _0x4c91bb.filter(_0x30d5a1 => _0x30d5a1.item && (_0x30d5a1.item.kind === "image" || _0x30d5a1.item.kind === "text"));
            if (_0xgrpRecallCands2.length) {
              _0xgrpRecallCands2[Math.floor(Math.random() * _0xgrpRecallCands2.length)]._grpRecall = true;
            }
          }
          let _0x48e307 = 0;
          _0x4c91bb.forEach((_0xb5a06e, _0x152b10) => {
            _0x48e307 += _0x152b10 === 0 ? 0 : Math.floor(Math.random() * 2000) + 1000;
            setTimeout(async () => {
              // 会话已被删除 → 丢弃这一轮延迟消息（主动发言也一样）
              if (_0x30f22e.sessionDeleted === true) return;
              // 这个发言人已经被移出群 / 已被删 → 这条延时消息也不发
              if (_0x30f22e.isGroup && !_anGrpSpeakerAlive(_0x30f22e, _0xb5a06e.speaker)) return;
              if (_0xb5a06e.item.kind === "image") {
                const _0x3b1108 = await _0x357ae1(_0xb5a06e.item.src);
                const _0xgrp_img2 = {
                  id: Date.now().toString() + Math.random(),
                  from: "them",
                  senderName: _0xb5a06e.speaker.name,
                  senderId: _0xb5a06e.speaker.id,
                  kind: "image",
                  isSticker: true,
                  body: _0x3b1108,
                  ts: Date.now(),
                  state: "sent"
                };
                _0x30f22e.messages.push(_0xgrp_img2);
                // 表情包也会被撤回：撤回后可以点「查看」看到那张图
                if (_0xb5a06e._grpRecall) {
                  setTimeout(() => {
                    const _0ximg_idx2 = _0x30f22e.messages.findIndex(m => m.id === _0xgrp_img2.id);
                    if (_0ximg_idx2 !== -1) {
                      const _0ximg_re2 = _0xgrp_img2.senderName + " 撤回了一条消息";
                      _0x30f22e.messages.splice(_0ximg_idx2, 1, {
                        id: _0xgrp_img2.id + "_recall",
                        from: "system",
                        kind: "text",
                        body: _0ximg_re2,
                        originalBody: "[表情包]",
                        originalKind: "image",
                        originalImg: String(_0xgrp_img2.body || ""),
                        ts: Date.now()
                      });
                      try { sendSimpleNotification(_0x30f22e.name, _0ximg_re2, { contactId: _0x30f22e.id }); } catch(e) {}
                      if (_0x3d1a05.value === "chat" && _0x30990b.value === _0x30f22e.id) { _0x2a7cbe(); }
                    }
                  }, Math.random() * 12000 + 3000);
                }
              } else {
                const _0x30a4e9 = _0x191a6e(_0xb5a06e.item.text);
                const _0xgrp_msg2 = {
                  id: Date.now().toString() + Math.random(),
                  from: "them",
                  senderName: _0xb5a06e.speaker.name,
                  senderId: _0xb5a06e.speaker.id,
                  kind: "text",
                  body: _0xb5a06e.item.text,
                  ts: Date.now(),
                  state: "sent",
                  atBodies: _0x30a4e9,
                  atMe: _0xb5a06e.item.text.includes("@" + _0x2c9b17.name)
                };
                // 拼字卡：和群回复路径一致，只有正文结尾确实是这几张拼起来的才标记 parts（漏了会导致下划线不显示）
                if (Array.isArray(_0xb5a06e.item.parts) && _0xb5a06e.item.parts.length > 1) {
                  const _czJ2 = _0xb5a06e.item.parts.join("，");
                  if (String(_0xb5a06e.item.text).slice(-_czJ2.length) === _czJ2) { _0xgrp_msg2.parts = _0xb5a06e.item.parts; }
                }
                _0x30f22e.messages.push(_0xgrp_msg2);
                try { dispatchIncomingMessageNotification(_0x30f22e, _0xgrp_msg2); } catch(e){}

                // 群成员撤回消息功能：本轮是否撤回已在循环外判定（每轮最多撤回一条）
                if (_0xb5a06e._grpRecall) {
                  const _0xgrp_recall_delay = Math.random() * 12000 + 3000;
                  setTimeout(() => {
                    const _0xmsg_idx = _0x30f22e.messages.findIndex(m => m.id === _0xgrp_msg2.id);
                    if (_0xmsg_idx !== -1) {
                      const _0xre_body = _0xgrp_msg2.senderName + " 撤回了一条消息";
                      _0x30f22e.messages.splice(_0xmsg_idx, 1, {
                        id: _0xgrp_msg2.id + "_recall",
                        from: "system",
                        kind: "text",
                        body: _0xre_body,
                        originalBody: String(_0xgrp_msg2.body || ""),
                        originalParts: Array.isArray(_0xgrp_msg2.parts) ? _0xgrp_msg2.parts : null,
                        ts: Date.now()
                      });
                      try {
                        sendSimpleNotification(_0x30f22e.name, _0xre_body, { contactId: _0x30f22e.id });
                      } catch(e) {}
                      if (_0x3d1a05.value === "chat" && _0x30990b.value === _0x30f22e.id) {
                        _0x2a7cbe();
                      }
                    }
                  }, _0xgrp_recall_delay);
                }
              }
              if (_0x3d1a05.value !== "chat" || _0x30990b.value !== _0x30f22e.id) {
                _0x30f22e.unread = (_0x30f22e.unread || 0) + 1;
              }
              _0x2a7cbe();
            }, _0x48e307);
          });
        }
      }
    };
    // ── 主动发消息总调度（群聊成员 / 私聊对方 通用）──
    //    关键修复：
    //    1) 群聊以前根本没注册（只遍历了联系人 contacts，群聊在 groups 里）→ 所以群成员从不主动发消息；
    //    2) 私聊以前只有在该会话正开着时才发，切到别的会话/回到列表就不发了；
    //    3) 以前用 setInterval，APP 切后台会被浏览器挂起 → 改为「绝对时间戳 + 单心跳」，
    //       回到前台只要已到点就立刻补发，不再漏发。
    const _proactiveReg = {};
    const _proactiveNext = {};
    const _proactiveSig = {};
    let _proactiveBeat = null;

    // ── 杀后台补发加强③：主动消息时间表持久化（移植自 555 的「预排时间表 + 对账补发」思路）──
    //    原版 App 被杀重开后，每个会话的计时器从头重算，「被杀期间错过」的消息永远不来。
    //    现在把每个会话的「下次到点时间 + 设置指纹」存进本地：
    //    · 重开时发现到点时间早就过了 → 置为当下，1 秒内心跳立刻补发（不重置、不漏发）；
    //    · 到点时间还没到 → 沿用原计划继续等，不提前也不推迟。
    //    设置指纹保证「改过间隔/开关的会话」不会拿旧计划乱补。
    const _proactiveSchedKey = "an_proactive_sched";
    let _proactiveSchedDirty = false;

    // 预约系统定时通知：浏览器支持定时通知时启用（切后台后 App 被杀，到点也能弹系统提醒）
    // 不支持的环境（部分安卓 WebView / iOS）自动静默跳过，不影响任何现有功能。
    // 弹的是「到点提醒」，真实消息内容在用户打开应用后由上面的补发机制秒补。
    const _armScheduledNotifs = async () => {
      try {
        if (location.protocol === 'file:') return;
        if (!('serviceWorker' in navigator)) return;
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        if (!('showTrigger' in Notification.prototype) || typeof NotificationTrigger === 'undefined') return;
        const _reg = await navigator.serviceWorker.getRegistration();
        if (!_reg || !_reg.showNotification) return;
        let _best = null;
        Object.keys(_proactiveReg).forEach(_id => {
          const _c = _proactiveReg[_id];
          const _t = _proactiveNext[_id];
          if (_c && _c.config && _c.config.proactive && _t && _anAliveId(_id) && (!_best || _t < _best.t)) {
            _best = { t: _t, name: _c.name || '新消息' };
          }
        });
        if (!_best || _best.t <= Date.now() || _best.t > Date.now() + 12 * 3600 * 1000) return;
        await _reg.showNotification(_best.name, {
          body: '有一条到点的消息提醒，打开查看',
          tag: 'an-proactive-sched',
          showTrigger: new NotificationTrigger({ showAt: new Date(_best.t) })
        });
      } catch (e) {}
    };
    const _cancelScheduledNotifs = async () => {
      try {
        if (location.protocol === 'file:') return;
        if (!('serviceWorker' in navigator)) return;
        const _reg = await navigator.serviceWorker.getRegistration();
        if (!_reg) return;
        const _old = await _reg.getNotifications({ tag: 'an-proactive-sched' });
        (_old || []).forEach(_n => { try { _n.close(); } catch (e) {} });
      } catch (e) {}
    };

    const _proactiveSchedSaveNow = () => {
      try {
        const _out = {};
        Object.keys(_proactiveReg).forEach(_id => {
          const _c = _proactiveReg[_id];
          if (_c && _c.config && _c.config.proactive) {
            _out[_id] = { t: _proactiveNext[_id] || 0, s: _proactiveSig[_id] || "" };
          }
        });
        localStorage.setItem(_proactiveSchedKey, JSON.stringify(_out));
      } catch (_e) {}
      try { _armScheduledNotifs(); } catch (_e) {}
    };
    const _proactiveSchedData = (() => {
      try { return JSON.parse(localStorage.getItem(_proactiveSchedKey) || "{}") || {}; } catch (_e) { return {}; }
    })();
    try {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          // 切后台：立刻把时间表落盘 + 预约系统定时通知
          _proactiveSchedSaveNow();
        } else {
          // 回前台：撤掉预约通知（消息由心跳直接补发，不再需要提醒）
          _cancelScheduledNotifs();
        }
      });
      const _proactiveSchedFlush = () => { _proactiveSchedSaveNow(); };
      window.addEventListener("beforeunload", _proactiveSchedFlush);
      window.addEventListener("pagehide", _proactiveSchedFlush);
    } catch (_e) {}
    const _proactiveGapOf = _c => Math.max(1000, _0x47b851(_c.config.proactiveGap || 30, _c.config.proactiveGapUnit || "s"));
    // 设置指纹：间隔数值 + 时间单位 + 开关。任何一项被改动，都算「用户改了设置」，
    // 必须立刻按新设置重新计时，不能继续沿用改之前的旧间隔
    // （否则会出现「把单位改成小时，对方却不到一分钟又来消息」）。
    const _proactiveSigOf = _c => {
      const _cf = (_c && _c.config) || {};
      return String(_cf.proactiveGap) + '|' + String(_cf.proactiveGapUnit || 's') + '|' + (_cf.proactive ? '1' : '0') + '|' + (_cf.proactiveRandom ? '1' : '0');
    };
    const _proactiveFire = _c => {
      if (!_c || !_c.config || !_c.config.proactive || _c.sessionDeleted === true || !_anAliveId(_c.id)) {
        /* v1.0.186 残留的排期对象立即自我注销，不再发消息 */
        if (_c && _c.id !== undefined && _c.id !== null) {
          try {
            delete _proactiveReg[String(_c.id)];
            delete _proactiveNext[String(_c.id)];
            delete _proactiveSig[String(_c.id)];
            _proactiveSchedDirty = true;
          } catch (e) {}
        }
        return;
      }
      if (_c.isGroup) {
        _proactiveFireGroup(_c);
      } else {
        _0xb6ae08(_c);
      }
    };
    const _proactiveRun = () => {
      const _now = Date.now();
      Object.keys(_proactiveReg).forEach(_id => {
        const _c = _proactiveReg[_id];
        if (!_c || !_c.config || !_c.config.proactive || !_anAliveId(_id) || _c.sessionDeleted === true) {
          delete _proactiveReg[_id];
          delete _proactiveNext[_id];
          delete _proactiveSig[_id];
          _proactiveSchedDirty = true;
          return;
        }
        // 关键修复：心跳每秒比对一次「间隔数值 + 时间单位 + 开关」。
        // 用户一改设置，这里 1 秒内就能识别到，并立刻从此刻起按新设置重新计时；
        // 绝不沿用改之前的旧间隔，也就不会出现「设成小时却不到一分钟又发消息」。
        const _sig = _proactiveSigOf(_c);
        if (_proactiveSig[_id] !== _sig) {
          _proactiveSig[_id] = _sig;
          _proactiveNext[_id] = _now + _proactiveGapOf(_c);
          _proactiveSchedDirty = true;
          return;
        }
        if (_now < (_proactiveNext[_id] || 0)) {
          return;
        }
        _proactiveNext[_id] = _now + _proactiveGapOf(_c);
        _proactiveSchedDirty = true;
        try {
          const _cfRnd = _c.config || {};
          const _rndRate = _cfRnd.proactiveRandom
            ? Math.max(0, Math.min(100, Number(_0x523508(_cfRnd.proactiveRate, 50)) || 0))
            : 100;
          if (Math.random() * 100 < _rndRate) {
            _proactiveFire(_c);
          }
        } catch (_e) {
          console.error(_e);
        }
      });
      // 时间表有变化（到点重排 / 设置变更 / 会话失效）→ 立刻落盘 + 同步预约通知
      if (_proactiveSchedDirty) {
        _proactiveSchedDirty = false;
        _proactiveSchedSaveNow();
      }
    };

    const _proactiveKick = () => {
      if (!_proactiveBeat) {
        _proactiveBeat = setInterval(_proactiveRun, 1000);
      }
      _proactiveRun();
    };
    const _0xada4b8 = _0x30f22e => {
      if (!_0x30f22e || !_0x30f22e.id) {
        return;
      }
      if (_0x1dbf5f[_0x30f22e.id]) {
        clearInterval(_0x1dbf5f[_0x30f22e.id]);
        delete _0x1dbf5f[_0x30f22e.id];
      }
      // 已删除的会话不再登记到「主动发消息」调度器里（否则会被反复点名发言）
      if (_0x30f22e.sessionDeleted === true) {
        delete _proactiveReg[_0x30f22e.id];
        delete _proactiveNext[_0x30f22e.id];
        delete _proactiveSig[_0x30f22e.id];
        return;
      }
      if (!_0x30f22e.config || !_0x30f22e.config.proactive) {
        delete _proactiveReg[_0x30f22e.id];
        delete _proactiveNext[_0x30f22e.id];
        delete _proactiveSig[_0x30f22e.id];
        return;
      }
      _proactiveReg[_0x30f22e.id] = _0x30f22e;
      // 设置一变（数值 / 单位 / 开关），立刻按新设置重新计时，而不是等旧间隔到点
      const _sig = _proactiveSigOf(_0x30f22e);
      if (_proactiveSig[_0x30f22e.id] !== _sig) {
        _proactiveSig[_0x30f22e.id] = _sig;
        _proactiveNext[_0x30f22e.id] = Date.now() + _proactiveGapOf(_0x30f22e);
        _proactiveSchedDirty = true;
      } else if (!_proactiveNext[_0x30f22e.id]) {
        // ── 杀后台补发加强③：启动时对账 ──
        // 上次运行留下的时间表里，到点时间已过 = App 被杀期间错过 → 置为当下，1 秒内心跳立刻补发；
        // 还没到点 → 沿用原计划继续等（不会因为重启就重置计时）。
        const _sv = _proactiveSchedData[_0x30f22e.id];
        if (_sv && _sv.s === _sig && _sv.t) {
          _proactiveNext[_0x30f22e.id] = _sv.t <= Date.now() ? Date.now() : _sv.t;
        } else {
          _proactiveNext[_0x30f22e.id] = Date.now() + _proactiveGapOf(_0x30f22e);
        }
        _proactiveSchedDirty = true;
      }
      _proactiveKick();
    };
    // 回到前台 / 重新获得焦点时立刻补一次，防止 APP 后台挂起期间漏发
    try {
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
          _proactiveRun();
        }
      });
      window.addEventListener("focus", _proactiveRun);
      window.addEventListener("pageshow", _proactiveRun);
    } catch (_e) {}
    const _0x590b4f = _0x33a7bf => {
      const _0x587485 = _0x4093ab.value && _0x4093ab.value.messages;
      if (!_0x587485) {
        return false;
      }
      if (_0x33a7bf === 0) {
        return true;
      }
      return new Date(_0x587485[_0x33a7bf].ts).toDateString() !== new Date(_0x587485[_0x33a7bf - 1].ts).toDateString();
    };
    const _0x9de049 = _0x103ff3 => {
      const _0x25f2bb = new Date(_0x103ff3);
      const _0x3ced7c = new Date();
      const _0x2d8408 = _0x25f2bb.getFullYear();
      const _0x51cfea = _0x3ced7c.getFullYear();
      const _0x1ba957 = _0x25f2bb.getMonth() + 1;
      const _0x59d211 = _0x25f2bb.getDate();
      const _0x533fde = new Date(_0x3ced7c);
      _0x533fde.setDate(_0x533fde.getDate() - 1);
      if (_0x25f2bb.toDateString() === _0x3ced7c.toDateString()) {
        return "今天";
      }
      if (_0x25f2bb.toDateString() === _0x533fde.toDateString()) {
        return "昨天";
      }
      if (_0x2d8408 === _0x51cfea) {
        return _0x1ba957 + "月" + _0x59d211 + "日";
      }
      return _0x2d8408 + "年" + _0x1ba957 + "月" + _0x59d211 + "日";
    };
    const _0x1edd8f = _0x3f6c7a => {
      const _0x13fe48 = new Date(_0x3f6c7a);
      return _0x13fe48.getHours().toString().padStart(2, "0") + ":" + _0x13fe48.getMinutes().toString().padStart(2, "0");
    };
    const _0x3265b7 = _0x1dab6f => {
      const _0x257020 = _0x4093ab.value && _0x4093ab.value.messages;
      if (!_0x257020) {
        return false;
      }
      if (_0x1dab6f === 0) {
        return true;
      }
      const _0x1c3f06 = _0x257020[_0x1dab6f];
      const _0x17698f = _0x257020[_0x1dab6f - 1];
      if (_0x1c3f06.from === "them" && _0x17698f.from === "them" && _0x1c3f06.senderId && _0x17698f.senderId && _0x1c3f06.senderId !== _0x17698f.senderId) {
        return true;
      }
      return _0x1c3f06.from !== _0x17698f.from || _0x1c3f06.ts - _0x17698f.ts > 60000;
    };
    // ── 长对话只渲染最近一段 ──
    //    聊天记录再多，输入框、键盘升降、发消息也不会跟着变慢：
    //    DOM 里始终只保留最后 _winSize 条，往上翻（或点「查看更早」）再一段一段加回来。
    const _winSize = ref(30);
    let _winBusy = false;
    let _winJump = "";
    const _winMsgs = computed(() => {
      const _arr = (_0x4093ab.value && _0x4093ab.value.messages) || [];
      const _n = _arr.length;
      const _k = Math.min(_winSize.value, _n);
      return _arr.slice(_n - _k, _n);
    });
    const _winBase = computed(() => {
      const _arr = (_0x4093ab.value && _0x4093ab.value.messages) || [];
      const _n = _arr.length;
      return Math.max(0, _n - Math.min(_winSize.value, _n));
    });
    const _winHasMore = computed(() => _winBase.value > 0);
    const _winMore = () => {
      const _arr = (_0x4093ab.value && _0x4093ab.value.messages) || [];
      if (!_arr.length) { return; }
      const _sc = document.getElementById("wx-scroll");
      const _h0 = _sc ? _sc.scrollHeight : 0;
      const _t0 = _sc ? _sc.scrollTop : 0;
      const _next = Math.min(_arr.length, _winSize.value + 30);
      if (_next === _winSize.value) { return; }
      _winSize.value = _next;
      nextTick(() => {
        if (!_sc) { return; }
        const _dh = _sc.scrollHeight - _h0;
        if (_dh > 0) { _sc.scrollTop = _t0 + _dh; }   // 保持正在看的那条不动
        _chatImgTrimIdle();
      });
    };
    // 滚到顶附近就自动往前多铺一段（不用非得点按钮）
    const _winScroll = () => {
      if (_winBusy) { return; }
      const _sc = document.getElementById("wx-scroll");
      if (!_sc || _sc.scrollTop > 90 || !_winHasMore.value) { return; }
      _winBusy = true;
      _winMore();
      _chatImgTrimIdle();
      setTimeout(() => { _winBusy = false; }, 120);
    };
    // ── 聊天图片滑到才读 ──
    //    图片本体仍按编号存在独立图片库；屏幕上只把眼前这几条需要的图取回来。
    //    没滑到的老消息只留编号，不占内存；点开放大时会临时把原图取回。
    const _chatImgLoading = new Set();
    let _chatImgTrimTo = 0;
    const _chatImgIsBig = _v => typeof _v === 'string' && _v.length > 20000 && _v.slice(0, 5) === 'data:';
    const _chatImgEnsure = _m => {
      if (!_m || !_m.imgRef || _chatImgIsBig(_m.thumb) || _chatImgIsBig(_m.body)) { return; }
      const _k = String(_m.imgRef);
      if (_chatImgLoading.has(_k)) { return; }
      _chatImgLoading.add(_k);
      try {
        _chatImgGet(_chatImgPrefix + _k).then(_rec => {
          if (_rec) {
            if (_rec.thumb) { _m.thumb = _rec.thumb; }
            if (_rec.body) { _m.body = _rec.body; }
          }
        }).catch(() => {}).finally(() => {
          try { _chatImgLoading.delete(_k); } catch (e) {}
        });
      } catch (e) {
        try { _chatImgLoading.delete(_k); } catch (_e) {}
      }
    };
    const chatImgSrc = _m => {
      _chatImgEnsure(_m);
      return (_m && (_m.thumb || _m.body)) || "";
    };
    const chatImgZoom = async _m => {
      if (!_m) { return; }
      _chatImgEnsure(_m);
      if (!_chatImgIsBig(_m.body) && _m.imgRef) {
        try {
          const _rec = await _chatImgGet(_chatImgPrefix + String(_m.imgRef));
          if (_rec) {
            if (_rec.body) { _m.body = _rec.body; }
            if (_rec.thumb && !_m.thumb) { _m.thumb = _rec.thumb; }
          }
        } catch (e) {}
      }
      if (_m.body) { _0x5d6ebf.value = _m.body; }
    };
    const _chatImgTrimIdle = () => {
      if (_chatImgTrimTo) { clearTimeout(_chatImgTrimTo); }
      _chatImgTrimTo = setTimeout(() => {
        _chatImgTrimTo = 0;
        try {
          const _keep = new Set();
          ((_winMsgs && _winMsgs.value) || []).forEach(_m => {
            if (_m && _m.imgRef) { _keep.add(String(_m.imgRef)); }
          });
          [_0x490961.value, _0x12a8cd.value].forEach(_arr => {
            (_arr || []).forEach(_c => {
              if (!_c || !Array.isArray(_c.messages)) { return; }
              _c.messages.forEach(_m => {
                if (!_m || !_m.imgRef || _keep.has(String(_m.imgRef))) { return; }
                if (_chatImgIsBig(_m.body)) { try { delete _m.body; } catch (e) {} }
                if (_chatImgIsBig(_m.thumb)) { try { delete _m.thumb; } catch (e) {} }
              });
            });
          });
        } catch (e) {}
      }, 1200);
    };
    // 要跳到某条消息（引用 / 搜索结果）时，先把窗口撑到能看见它
    const _winEnsure = _id => {
      if (!_id) { return false; }
      const _arr = (_0x4093ab.value && _0x4093ab.value.messages) || [];
      const _i = _arr.findIndex(_m => _m.id === _id);
      if (_i < 0) { return false; }
      const _need = _arr.length - _i + 5;
      if (_need > _winSize.value) { _winSize.value = _need; }
      return true;
    };
    // 换会话时回到默认窗口；如果这次是「跳到某条」，按那条重新撑开
    watch(() => (_0x4093ab.value && _0x4093ab.value.id) || "", () => {
      _winSize.value = 30;
      if (_winJump) { _winEnsure(_winJump); _winJump = ""; }
      _chatImgTrimIdle();
    });
    // 用户正在往上翻的时候来了新消息：窗口跟着长，别把最上面那条挤掉
    watch(() => ((_0x4093ab.value && _0x4093ab.value.messages) || []).length, (_n, _o) => {
      if (_n <= _o) { return; }
      const _sc = document.getElementById("wx-scroll");
      if (_sc && (_sc.scrollHeight - _sc.scrollTop - _sc.clientHeight) > 260) {
        _winSize.value += (_n - _o);
      }
    });
    const _0xfcdbec = computed(() => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return {
          items: []
        };
      }
      return _0x4c0577.groups.find(_0x4c9f85 => _0x4c9f85.id === _0x4b8a60.value) || _0x4c0577.groups[0] || {
        id: "",
        name: "",
        items: []
      };
    });
    const _0x2e86ed = computed(() => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return [];
      }
      const _0x3b71c2 = _0x221127.value.trim();
      if (_0x5c0a1e.value === "all") {
        let _0x5a0d91 = [];
        _0x4c0577.groups.forEach(_0x6f3a22 => {
          if (!_isGrpOff(_0x6f3a22)) {
            _0x5a0d91 = _0x5a0d91.concat(_0x6f3a22.items || []);
          }
        });
        if (!_0x3b71c2) {
          return _0x5a0d91;
        }
        return _0x5a0d91.filter(_0x3aff94 => _0x3aff94.text.includes(_0x3b71c2));
      }
      const _0x3c9f17 = _0xfcdbec.value.items;
      if (!_0x3b71c2) {
        return _0x3c9f17;
      }
      return _0x3c9f17.filter(_0x3aff94 => _0x3aff94.text.includes(_0x3b71c2));
    });
    /* v1.0.197 字卡库边滑边显示：屏幕只保留眼前的几十条字卡，滑到哪换到哪。
       不管字卡特加到几万条，界面元素始终只有几十个，任何手机都不会卡。 */
    const _anVRowH = 42;
    const _anVScrollTop = ref(0);
    const _anVViewH = ref(220);
    const _anVTotal = computed(() => (_0x2e86ed.value || []).length);
    const _anVStart = computed(() => {
      const _n = _anVTotal.value;
      if (!_n) { return 0; }
      const _max = Math.max(0, _n * _anVRowH - (_anVViewH.value || 220));
      if ((_anVScrollTop.value || 0) > _max) { return 0; }
      return Math.max(0, Math.floor((_anVScrollTop.value || 0) / _anVRowH) - 4);
    });
    const _anVEnd = computed(() => {
      const _n = _anVTotal.value;
      if (!_n) { return 0; }
      const _cnt = Math.max(16, Math.ceil((_anVViewH.value || 220) / _anVRowH) + 10);
      return Math.min(_n, Math.max(_anVStart.value + _cnt, _cnt));
    });
    const _anVRows = computed(() => {
      const _a = _0x2e86ed.value || [];
      const _o = [];
      for (let _i = _anVStart.value; _i < _anVEnd.value && _i < _a.length; _i++) {
        if (_a[_i] != null) { _o.push({ i: _i, item: _a[_i] }); }
      }
      return _o;
    });
    const _anVPadTop = computed(() => (_anVStart.value * _anVRowH) + "px");
    const _anVPadBot = computed(() => Math.max(0, (_anVTotal.value - _anVEnd.value) * _anVRowH) + "px");
    const _anVOnScroll = _e => {
      try {
        const _t = _e && _e.target ? _e.target : null;
        if (!_t) { return; }
        _anVScrollTop.value = _t.scrollTop || 0;
        if (_t.clientHeight) { _anVViewH.value = _t.clientHeight; }
      } catch (e) {}
    };
    const _anVSyncFromDom = () => {
      try {
        const _list = document.querySelector('.card-lib-list');
        if (!_list) { return; }
        if (document.documentElement.classList.contains('card-edit-mode')) {
          const _host = _list.closest('.sub-page-scroll');
          if (_host) {
            const _lr = _list.getBoundingClientRect();
            const _hr = _host.getBoundingClientRect();
            _anVScrollTop.value = Math.max(0, _hr.top - _lr.top);
            _anVViewH.value = Math.max(240, _hr.height || 300);
          }
        } else {
          _anVScrollTop.value = _list.scrollTop || 0;
          if (_list.clientHeight) { _anVViewH.value = _list.clientHeight; }
        }
      } catch (e) {}
    };
    window.addEventListener('scroll', _e => {
      try {
        const _t = _e && _e.target;
        if (!_t || _t.nodeType !== 1) { return; }
        if (document.documentElement.classList.contains('card-edit-mode')) {
          const _list = document.querySelector('.card-lib-list');
          const _host = _list && _list.closest('.sub-page-scroll');
          if (_host && _t === _host) { _anVSyncFromDom(); }
        }
      } catch (e) {}
    }, true);
    watch([_0x4b8a60, _0x221127, _0x5c0a1e, _0x30990b], () => {
      _anVScrollTop.value = 0;
      try {
        const _l = document.querySelector('.card-lib-list');
        if (_l) { _l.scrollTop = 0; }
      } catch (e) {}
    }, { flush: 'post' });
    const _0x486fb6 = async () => {
      const _0x2c3f15 = _0x4093ab.value;
      if (!_0x2c3f15) {
        return;
      }
      const _0x120a06 = (await anPromptAsync('提示', "输入分组名称："));
      if (!_0x120a06 || !_0x120a06.trim()) {
        return;
      }
      const _0x267c83 = "g_" + Date.now();
      _0x2c3f15.groups.push({
        id: _0x267c83,
        name: _0x120a06.trim(),
        items: [],
        enabled: true
      });
      _0x4b8a60.value = _0x267c83;
    };
    const _0x5f3b30 = _0x46cb20 => {
      const _0x434288 = _0x4093ab.value;
      if (!_0x434288) {
        return;
      }
      const _0x3ec94b = _0x434288.groups.find(_0x1cfa18 => _0x1cfa18.id === _0x46cb20);
      if (!_0x3ec94b) {
        return;
      }
      _0x450c3a.id = _0x46cb20;
      _0x450c3a.name = _0x3ec94b.name;
      _0x450c3a.enabled = !_isGrpOff(_0x3ec94b);
      _0x450c3a.show = true;
    };
    const _0x39af13 = () => {
      const _0x26d680 = _0x4093ab.value;
      if (!_0x26d680) {
        return;
      }
      const _0x45a531 = _0x26d680.groups.find(_0x5bffc2 => _0x5bffc2.id === _0x450c3a.id);
      if (_0x45a531) {
        if (_0x450c3a.name.trim()) {
          _0x45a531.name = _0x450c3a.name.trim();
        }
        // 启用/停用：关闭后该分组仅隐藏，字卡数据保留，不计入回复候选
        _0x45a531.enabled = _0x450c3a.enabled !== false;
        // 启用 / 停用是关键开关：直接落盘，避免被后台回收或超时未保存而丢失
        _0x2d4a92();
      }
      _0x450c3a.show = false;
    };
    const _0x4fcc6b = async () => {
      const _0x53104e = _0x4093ab.value;
      if (!_0x53104e) {
        return;
      }
      if (!(await anConfirmAsync('提示', "删除当前分组及其所有字卡？", '确定', '取消'))) {
        return;
      }
      const _0x3de07f = _0x53104e.groups.findIndex(_0x2eb933 => _0x2eb933.id === _0x4b8a60.value);
      if (_0x3de07f > -1) {
        _0x53104e.groups.splice(_0x3de07f, 1);
        _0x4b8a60.value = _0x53104e.groups[0] && _0x53104e.groups[0].id || "";
      }
      _0x452d69.value = null;
    };
    // v1.0.151 一键清空字卡库（私聊私人库 / 群聊公用库通用）：两次确认，只清字卡不删分组
    const _0x56c7a1 = async () => {
      const _c = _0x4093ab.value;
      if (!_c || !Array.isArray(_c.groups)) {
        return;
      }
      const _n = _c.groups.reduce((_s, _g) => _s + ((_g && Array.isArray(_g.items)) ? _g.items.length : 0), 0);
      if (!_n) {
        try { _showToast("当前字卡库已经是空的"); } catch (e) {}
        return;
      }
      if (!(await anConfirmAsync('提示', "确定要删除全部字卡吗？\n共 " + _n + " 条，所有分组里的字卡都会被清空。", '继续', '取消'))) {
        return;
      }
      if (!(await anConfirmAsync('再次确认', "删除后无法恢复。\n分组名称会保留，分组里的字卡全部清空，真的要继续吗？", '全部删除', '取消'))) {
        return;
      }
      _c.groups.forEach(_g => {
        if (_g && Array.isArray(_g.items)) { _g.items = []; }
      });
      _0x452d69.value = null;
      try { _0x2d4a92(); } catch (e) {}
      try { _showToast("已删除全部字卡"); } catch (e) {}
    };
    const _0x5851fb = () => {
      const _0xad6c47 = _0xfcdbec.value;
      if (!_0xad6c47) {
        return;
      }
      const _0x363b95 = _0xad6c47.items.length;
      const _0x1f68e2 = new Set();
      _0xad6c47.items = _0xad6c47.items.filter(_0x10f9de => {
        const _0xa8018 = _dupKey(_0x10f9de.text);
        if (_0x1f68e2.has(_0xa8018)) {
          return false;
        }
        _0x1f68e2.add(_0xa8018);
        return true;
      });
      const _0x5d3a67 = _0x363b95 - _0xad6c47.items.length;
      if (_0x5d3a67 === 0) {
        _0x452d69.value = "✅ 当前分组无重复字卡（共 " + _0x363b95 + " 条）";
      } else {
        _0x452d69.value = "✅ 已删除 " + _0x5d3a67 + " 条重复字卡，剩余 " + _0xad6c47.items.length + " 条";
        _0x3104df();
      }
    };
    const _0x59ea19 = () => {
      const _0x3208dd = _0xa12f40.value.trim();
      if (!_0x3208dd) {
        return;
      }
      const _0x56b47b = _0x4093ab.value;
      if (!_0x56b47b) {
        return;
      }
      if (!_0x56b47b.groups || _0x56b47b.groups.length === 0) {
        const _0x319748 = {
          id: "g_" + Date.now(),
          name: "默认",
          items: []
        };
        _0x56b47b.groups.push(_0x319748);
        _0x4b8a60.value = _0x319748.id;
      }
      const _0x388def = _0x56b47b.groups.find(_0x3a8d58 => _0x3a8d58.id === _0x4b8a60.value) || _0x56b47b.groups[0];
      const _0x523da7 = _0x3208dd.split("\n").map(_0x22a36e => _0x22a36e.trim()).filter(Boolean);
      if (_0x523da7.length > 1) {
        _0x523da7.forEach(_0x53c16a => _0x388def.items.push({
          text: _0x53c16a
        }));
        _0xa12f40.value = "";
        _0x3104df();
        return;
      }
      _0x388def.items.push({
        text: _0x3208dd
      });
      _0xa12f40.value = "";
      _0x3104df();
    };
    const _0x57f16b = _0x476444 => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return;
      }
      for (let _0x5a8b3e = 0; _0x5a8b3e < _0x4c0577.groups.length; _0x5a8b3e++) {
        const _0x3c9f17 = _0x4c0577.groups[_0x5a8b3e].items || [];
        const _0xd24837 = _0x3c9f17.indexOf(_0x476444);
        if (_0xd24837 > -1) {
          _0x3c9f17.splice(_0xd24837, 1);
          break;
        }
      }
      _0x3104df();
    };
    const _0x3e1d72 = _0x476444 => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return "";
      }
      const _0x6f3a22 = _0x4c0577.groups.find(_0x8a41b2 => (_0x8a41b2.items || []).includes(_0x476444));
      return _0x6f3a22 ? _0x6f3a22.name : "";
    };
    const _0x70a4c1 = () => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return;
      }
      const _0x4c9f85 = _0x7b3e05.value.length === _0x2e86ed.value.length && _0x2e86ed.value.length > 0;
      _0x7b3e05.value = _0x4c9f85 ? [] : [..._0x2e86ed.value];
    };
    const _0x55b2e3 = _0x476444 => {
      const _0x4a8d72 = _0x7b3e05.value.indexOf(_0x476444);
      if (_0x4a8d72 > -1) {
        _0x7b3e05.value.splice(_0x4a8d72, 1);
      } else {
        _0x7b3e05.value.push(_0x476444);
      }
    };
    const _0x9c0f4d = () => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return;
      }
      const _0x23f26e = _0x4c0577.groups.find(_0x5cea1e => _0x5cea1e.id === _0x8f1a44.value);
      if (!_0x23f26e) {
        return;
      }
      const _0x1f0c3d = new Set((_0x23f26e.items || []).map(_0x9b4a2f => _dupKey(_0x9b4a2f.text)));
      let _0x2f7d10 = 0;
      _0x7b3e05.value.forEach(_0x476444 => {
        for (let _0x5a8b3e = 0; _0x5a8b3e < _0x4c0577.groups.length; _0x5a8b3e++) {
          const _0x3c9f17 = _0x4c0577.groups[_0x5a8b3e].items || [];
          const _0xd24837 = _0x3c9f17.indexOf(_0x476444);
          if (_0xd24837 > -1) {
            _0x3c9f17.splice(_0xd24837, 1);
            break;
          }
        }
        const _0x5a8d72 = _0x476444.text.trim();
        if (!_0x1f0c3d.has(_0x5a8d72)) {
          _0x23f26e.items.push({
            text: _0x5a8d72
          });
          _0x1f0c3d.add(_0x5a8d72);
          _0x2f7d10++;
        }
      });
      _0x7b3e05.value = [];
      _0x452d69.value = "已转移 " + _0x2f7d10 + " 条字卡到「" + _0x23f26e.name + "」";
      _0x3104df();
    };
    const _0x1d8a6e = () => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return;
      }
      let _0x363b95 = 0;
      let _0x5d3a67 = 0;
      // 跨分组查重：整库共用一个「已出现集合」，同一段文字全库只保留最先出现的那一条
      const _0x1f68e2 = new Set();
      _0x4c0577.groups.forEach(_0x6f3a22 => {
        const _0x2c5 = _0x6f3a22.items.length;
        _0x363b95 += _0x2c5;
        _0x6f3a22.items = _0x6f3a22.items.filter(_0x10f9de => {
          const _0xa8018 = _dupKey(_0x10f9de.text);
          if (_0x1f68e2.has(_0xa8018)) {
            return false;
          }
          _0x1f68e2.add(_0xa8018);
          return true;
        });
        _0x5d3a67 += _0x6f3a22.items.length;
      });
      const _0x4b3e = _0x363b95 - _0x5d3a67;
      if (_0x4b3e === 0) {
        _0x452d69.value = "✅ 所有分组均无重复字卡（共 " + _0x363b95 + " 条）";
      } else {
        _0x452d69.value = "✅ 已删除 " + _0x4b3e + " 条重复字卡（跨全部分组），剩余 " + _0x5d3a67 + " 条";
        _0x3104df();
      }
    };
    // ── 拍一拍字卡查重去重（梦角拍一拍 / 用户拍一拍，各自一键清理）──
    const pokeDedupeResult = ref(null);
    const userPokeDedupeResult = ref(null);
    const _dedupePokeList = (_key, _out) => {
      const _c = _0x4093ab.value;
      if (!_c || !_c.config) {
        return;
      }
      const _arr = Array.isArray(_c.config[_key]) ? _c.config[_key] : [];
      const _before = _arr.length;
      const _seen = new Set();
      const _kept = _arr.filter(_t => {
        const _k = _dupKey(_t);
        if (!_k || _seen.has(_k)) {
          return false;
        }
        _seen.add(_k);
        return true;
      });
      _c.config[_key] = _kept;
      const _removed = _before - _kept.length;
      _out.value = _removed === 0
        ? "✅ 无重复字卡（共 " + _before + " 条）"
        : "✅ 已删除 " + _removed + " 条重复字卡，剩余 " + _kept.length + " 条";
      _0x3104df();
    };
    const dedupePokeCards = () => _dedupePokeList("pokeCards", pokeDedupeResult);
    const dedupeUserPokeCards = () => _dedupePokeList("userPokeCards", userPokeDedupeResult);
    // ── 一键「全部查重去重」：把当前页面里所有拍一拍字卡库一次清干净 ──
    //   私人拍一拍页 = 梦角拍一拍 + 用户拍一拍；群聊拍一拍页 = 成员拍用户 + 成员互相拍 + 用户拍成员。
    //   每个库各自清自己的重复（不同用途的库之间语义不同，不互相删）。
    const pokeAllDedupeResult = ref(null);
    const groupPokeAllDedupeResult = ref(null);
    const _dedupePokeLists = (_keys, _out, _label) => {
      const _c = _0x4093ab.value;
      if (!_c || !_c.config) {
        return;
      }
      let _before = 0;
      let _after = 0;
      _keys.forEach(_k => {
        const _arr = Array.isArray(_c.config[_k]) ? _c.config[_k] : [];
        _before += _arr.length;
        const _seen = new Set();
        const _kept = _arr.filter(_t => {
          const _key = _dupKey(_t);
          if (!_key || _seen.has(_key)) {
            return false;
          }
          _seen.add(_key);
          return true;
        });
        _c.config[_k] = _kept;
        _after += _kept.length;
      });
      const _removed = _before - _after;
      _out.value = _removed === 0
        ? "✅ " + _label + " 全部无重复字卡（共 " + _before + " 条）"
        : "✅ " + _label + " 已删除 " + _removed + " 条重复字卡，剩余 " + _after + " 条";
      _0x3104df();
    };
    const dedupeAllPokeCards = () => _dedupePokeLists(["pokeCards", "userPokeCards"], pokeAllDedupeResult, "梦角 + 用户拍一拍");
    const dedupeAllGroupPokeCards = () => _dedupePokeLists(["groupPokeToUserCards", "groupPokeMemberCards", "userPokeCards"], groupPokeAllDedupeResult, "群聊三个拍一拍库");
    const _0x6a4c1f = _0x4c9f85 => {
      const _0x4c0577 = _0x4093ab.value;
      if (!_0x4c0577) {
        return;
      }
      let _0x5a0d91;
      if (_0x4c9f85) {
        _0x5a0d91 = _0x4c0577.groups.flatMap(_0x5cc8cb => _0x5cc8cb.items.map(_0x1e502f => _0x1e502f.text));
      } else {
        _0x5a0d91 = _0xfcdbec.value.items.map(_0x1e502f => _0x1e502f.text);
      }
      if (!_0x4c0577.config) {
        _0x4c0577.config = {};
      }
      _0x4c0577.config.summaryText = _0x5a0d91.join("\n");
      _0x3104df();
    };
    const _0x4e2b9d = _0x46cb20 => {
      const _0x4f0a1e = Date.now();
      if (_0x4f0a1e - _0x4d2a17 < 450) {
        return;
      }
      _0x4d2a17 = _0x4f0a1e;
      _0x5f3b30(_0x46cb20);
    };
    const _0x2f73e8 = async _0x458731 => {
      const _0x117fa0 = _0x4093ab.value;
      if (!_0x117fa0) {
        return;
      }
      const _groups = Array.isArray(_0x117fa0.groups) ? _0x117fa0.groups : [];
      const _total = _groups.reduce((_n, _g) => _n + ((_g && Array.isArray(_g.items)) ? _g.items.length : 0), 0);
      const _heavy = _total > 600;
      if (_heavy) {
        _anProgShow('正在导出字卡');
        _anProgSet(8, '共 ' + _total + ' 条字卡，正在整理…');
        await new Promise(_r => setTimeout(_r, 40));
      }
      let _0x2aabfe;
      let _0x53fe72;
      let _0x53f4a1 = "text/plain;charset=utf-8";
      if (_0x458731 === "json") {
        if (_heavy) {
          const _keep = [];
          for (let _i = 0; _i < _groups.length; _i++) {
            _keep.push(_groups[_i]);
            if (_i % 6 === 5) {
              _anProgSet(8 + Math.round(47 * (_i + 1) / Math.max(1, _groups.length)), '正在整理第 ' + (_i + 1) + ' / ' + _groups.length + ' 个分组');
              await new Promise(_r => setTimeout(_r, 0));
            }
          }
          _anProgSet(58, '正在生成文件…');
          await new Promise(_r => setTimeout(_r, 30));
          _0x2aabfe = JSON.stringify(_keep, null, 2);
        } else {
          _0x2aabfe = JSON.stringify(_groups, null, 2);
        }
        _0x53fe72 = _anFn("字卡_" + _0x117fa0.name, "json");
        _0x53f4a1 = "application/json;charset=utf-8";
      } else {
        const _0x560ddb = [];
        for (let _i = 0; _i < _groups.length; _i++) {
          const _g = _groups[_i];
          _0x560ddb.push("# " + ((_g && _g.name) || "未命名分组"));
          const _items = (_g && Array.isArray(_g.items)) ? _g.items : [];
          for (let _j = 0; _j < _items.length; _j++) {
            _0x560ddb.push(_items[_j].text);
          }
          _0x560ddb.push("");
          if (_heavy && _i % 6 === 5) {
            _anProgSet(8 + Math.round(47 * (_i + 1) / Math.max(1, _groups.length)), '正在整理第 ' + (_i + 1) + ' / ' + _groups.length + ' 个分组');
            await new Promise(_r => setTimeout(_r, 0));
          }
        }
        _0x2aabfe = _0x560ddb.join("\n");
        _0x53fe72 = _anFn("字卡_" + _0x117fa0.name, "txt");
      }
      _saveTextFile(_0x2aabfe, _0x53fe72, "字卡导出", _0x53f4a1);
      _0x2ecf89.value = false;
    };
    const _0x5d9482 = async () => {
      const _0x116107 = _0x4093ab.value;
      if (!_0x116107) {
        return;
      }
      const _0x59d9bd = _0xfcdbec.value;
      if (!_0x59d9bd || !_0x59d9bd.items.length) {
        anAlert('提示', "当前分组无字卡");
        return;
      }
      const _heavy = _0x59d9bd.items.length > 600;
      if (_heavy) {
        _anProgShow('正在导出字卡');
        _anProgSet(10, '共 ' + _0x59d9bd.items.length + ' 条字卡，正在整理…');
        await new Promise(_r => setTimeout(_r, 40));
      }
      const _0x14e7d9 = ["# " + _0x59d9bd.name];
      for (let _i = 0; _i < _0x59d9bd.items.length; _i++) {
        _0x14e7d9.push(_0x59d9bd.items[_i].text);
        if (_heavy && _i % 400 === 399) {
          _anProgSet(10 + Math.round(45 * (_i + 1) / Math.max(1, _0x59d9bd.items.length)), '正在整理 ' + (_i + 1) + ' / ' + _0x59d9bd.items.length + ' 条');
          await new Promise(_r => setTimeout(_r, 0));
        }
      }
      _saveTextFile(_0x14e7d9.join("\n"), _anFn("字卡_" + _0x116107.name + "_" + _0x59d9bd.name, "txt"), "字卡导出");
    };
    const _0x220905 = _0x229f78 => {
      const _0x375393 = _0x229f78.match(/^[\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f"']+(.+?)[\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f"']+$/);
      if (_0x375393) {
        return _0x375393[1].trim();
      } else {
        return _0x229f78.trim();
      }
    };
    const _0x573165 = _0x239d2d => {
      if (typeof _0x239d2d !== "object" || _0x239d2d === null || Array.isArray(_0x239d2d)) {
        return null;
      }
      const _0x43581a = Object.entries(_0x239d2d).filter(([, _0x8d7253]) => Array.isArray(_0x8d7253) && _0x8d7253.length > 0 && typeof _0x8d7253[0] === "string");
      if (!_0x43581a.length) {
        return null;
      }
      return _0x43581a.map(([_0x5379e0, _0x47d5e9]) => ({
        id: "g_" + Date.now() + "_" + Math.random().toString(36).slice(2),
        name: _0x5379e0,
        items: _0x47d5e9.map(_0x46e2a5 => ({
          text: _0x46e2a5
        }))
      }));
    };
    const _0xbc7255 = _0x56f490 => {
      const _0x1ea604 = _0x4093ab.value;
      if (!_0x1ea604) {
        return;
      }
      const _0x19bf0b = _0x56f490.target.files[0];
      if (!_0x19bf0b) {
        return;
      }
      // 文件偏大时先亮进度条：读取 + 逐行整理这一段是同步的，不给提示就像点空了
      if ((_0x19bf0b.size || 0) > 300000) { _anProgAuto('正在导入字卡', '正在读取文件…'); }
      let _0x23f26e = _0x1ea604.groups.find(_0x5cea1e => _0x5cea1e.id === _0x4b8a60.value) || _0x1ea604.groups[0];
      if (!_0x23f26e) {
        _0x23f26e = {
          id: "g_" + Date.now(),
          name: "导入",
          items: []
        };
        _0x1ea604.groups.push(_0x23f26e);
        _0x4b8a60.value = _0x23f26e.id;
      }
      const _0x2d377e = new FileReader();
      _0x2d377e.onload = _0x210101 => {
        /* 导入结束（成功 / 格式不对 / 出错）都要把全屏进度遮罩收掉。
           早先只在开头亮、结尾不关，遮罩会一直盖在整页上：内容看得见，但分组左右滑不动、
           字卡库页面上下也滑不动，只能整页刷新才恢复。 */
        try {
        const _0x506085 = _0x210101.target.result;
        if (_0x19bf0b.name.toLowerCase().endsWith(".json")) {
          try {
            const _0x510d92 = JSON.parse(_0x506085);
            if (Array.isArray(_0x510d92)) {
              let _0x4d81a0 = 0;
              _0x510d92.forEach(_0x9e0e3 => {
                if (Array.isArray(_0x9e0e3.items)) {
                  _0x9e0e3.items.forEach(_0x3725dc => {
                    const _0x4bfdf3 = _0x220905(typeof _0x3725dc === "string" ? _0x3725dc : _0x3725dc.text || "");
                    if (_0x4bfdf3) {
                      _0x23f26e.items.push({
                        text: _0x4bfdf3
                      });
                      _0x4d81a0++;
                    }
                  });
                }
              });
              _0x3104df();
              anAlert('提示', "已导入 " + _0x4d81a0 + " 条字卡到「" + _0x23f26e.name + "」");
              return;
            }
            const _0x275d31 = _0x573165(_0x510d92);
            if (_0x275d31) {
              let _0x1bdb15 = 0;
              _0x275d31.forEach(_0x19b40b => _0x19b40b.items.forEach(_0x5c9126 => {
                _0x23f26e.items.push({
                  text: _0x5c9126.text
                });
                _0x1bdb15++;
              }));
              _0x3104df();
              anAlert('提示', "已从系统预设备份导入 " + _0x1bdb15 + " 条字卡到「" + _0x23f26e.name + "」");
              return;
            }
            anAlert('提示', "未识别的 JSON 格式，请使用系统预设备份文件或 AN 导出的字卡 JSON");
          } catch (_0x84dff0) {
            anAlert('提示', "JSON 解析失败，请检查文件格式");
          }
          _0x56f490.target.value = "";
          return;
        }
        const _0x3077fb = _0x506085.split("\n").map(_0x345fbc => _0x345fbc.trim()).filter(Boolean);
        let _0x576e85 = 0;
        _0x3077fb.forEach(_0x3a49c0 => {
          if (_0x3a49c0.startsWith("#")) {
            return;
          }
          const _0x2a05fe = _0x3a49c0.match(/^[^:：]+[:：](.+)$/);
          const _0x2bdc15 = _0x2a05fe ? _0x2a05fe[1].trim() : _0x3a49c0;
          const _0x383afd = _0x220905(_0x2bdc15);
          if (_0x383afd) {
            _0x23f26e.items.push({
              text: _0x383afd
            });
            _0x576e85++;
          }
        });
        _0x3104df();
        anAlert('提示', "已导入 " + _0x576e85 + " 条字卡到「" + _0x23f26e.name + "」");
        } finally {
          try { _anFixCardGroups(_0x1ea604); } catch (e) {}
          try { _anProgHide(); } catch (e) {}
        }
      };
      _0x2d377e.onerror = () => { try { _anProgHide(); } catch (e) {} try { anAlert('提示', '文件读不出来，换一个试试'); } catch (e) {} };
      _0x2d377e.readAsText(_0x19bf0b);
      _0x56f490.target.value = "";
    };
    const _0x3ba47c = async _0x213062 => {
      const _0x44aec2 = _0x4093ab.value;
      const _0x276ad8 = _0x213062.target && _0x213062.target.files && _0x213062.target.files[0];
      /* 荣耀等套壳 WebView：第二次点开系统文件页再选文件，若 input 的 value 没清就整个闪退。
         和「全部数据导入」一致——一拿到 File 引用就立刻清空 value（File 引用仍在内存里，不影响读取）。 */
      try { if (_0x213062.target) { _0x213062.target.value = ""; } } catch (e) {}
      if (!_0x44aec2 || !_0x276ad8) {
        return;
      }
      if ((_0x276ad8.size || 0) > 300000) { _anProgAuto('正在导入字卡', '正在读取文件…'); }
      const _0x53c247 = new FileReader();
      _0x53c247.onload = async _0x2f08b7 => {
       try {
        const _0x208996 = _0x2f08b7.target.result;
        if (_0x276ad8.name.toLowerCase().endsWith(".json")) {
          try {
            const _0x32b08b = JSON.parse(_0x208996);
            if (Array.isArray(_0x32b08b)) {
              if ((await anConfirmAsync('提示', "覆盖现有字卡？取消则追加到末尾", '确定', '取消'))) {
                _0x44aec2.groups = _0x32b08b;
              } else {
                _0x44aec2.groups.push(..._0x32b08b);
              }
              _0x4b8a60.value = _0x44aec2.groups[0] && _0x44aec2.groups[0].id || "";
              _0x3104df();
              anAlert('提示', "导入成功！");
              return;
            }
            const _0x21cd0b = _0x573165(_0x32b08b);
            if (_0x21cd0b) {
              const _0x446eef = _0x21cd0b.reduce((_0x54891a, _0x1f2a7d) => _0x54891a + _0x1f2a7d.items.length, 0);
              const _0xa54a16 = _0x21cd0b.map(_0x542e30 => _0x542e30.name + "(" + _0x542e30.items.length + "条)").join("、");
              const _0x116ce0 = (await anConfirmAsync('提示', "检测到系统预设备份格式\n共 " + _0x21cd0b.length + " 个字段：" + _0xa54a16 + "\n合计 " + _0x446eef + " 条字卡\n\n覆盖现有字卡？取消则追加为新分组", '确定', '取消')) ? "replace" : "append";
              if (_0x116ce0 === "replace") {
                _0x44aec2.groups = _0x21cd0b;
              } else {
                _0x44aec2.groups.push(..._0x21cd0b);
              }
              _0x4b8a60.value = _0x44aec2.groups[0] && _0x44aec2.groups[0].id || "";
              _0x3104df();
              anAlert('提示', "导入成功！共导入 " + _0x446eef + " 条字卡，" + _0x21cd0b.length + " 个分组");
              return;
            }
            anAlert('提示', "未识别的 JSON 格式，请使用系统预设备份文件或 AN 导出的字卡 JSON");
          } catch (_0x1480db) {
            anAlert('提示', "JSON 解析失败，请检查文件格式");
          }
          _0x213062.target.value = "";
          return;
        }
        const _0x45921a = _0x208996.split("\n").map(_0x531433 => _0x531433.trim()).filter(Boolean);
        if (!_0x45921a.length) {
          return;
        }
        const _0x1dd312 = _0x45921a.filter(_0x16f155 => /^[^:：]+[:：].+/.test(_0x16f155));
        const _0x918880 = _0x1dd312.length >= Math.max(1, _0x45921a.length * 0.5);
        let _0x74dc65 = {};
        if (_0x918880) {
          _0x45921a.forEach(_0x22ab8e => {
            const _0x42914f = _0x22ab8e.match(/^([^:：]+)[:：](.+)$/);
            if (!_0x42914f) {
              return;
            }
            const _0x56ed91 = _0x42914f[1].trim();
            const _0x218c48 = _0x220905(_0x42914f[2].trim());
            if (!_0x56ed91 || !_0x218c48) {
              return;
            }
            if (!_0x74dc65[_0x56ed91]) {
              _0x74dc65[_0x56ed91] = [];
            }
            _0x74dc65[_0x56ed91].push(_0x218c48);
          });
          if (Object.keys(_0x74dc65).length > 0) {
            const _0xe34fff = (await anConfirmAsync('提示', "检测到分组格式，覆盖现有字卡？取消则追加新分组", '确定', '取消')) ? "replace" : "append";
            if (_0xe34fff === "replace") {
              _0x44aec2.groups = Object.entries(_0x74dc65).map(([_0x4c9380, _0xe4f28a]) => ({
                id: "g_" + Date.now() + "_" + Math.random().toString(36).slice(2),
                name: _0x4c9380,
                items: _0xe4f28a.map(_0x1bbec3 => ({
                  text: _0x1bbec3
                }))
              }));
            } else {
              Object.entries(_0x74dc65).forEach(([_0x1d3dfa, _0xad39d]) => {
                let _0x5ae8f4 = _0x44aec2.groups.find(_0x5b6bd6 => _0x5b6bd6.name === _0x1d3dfa);
                if (!_0x5ae8f4) {
                  _0x5ae8f4 = {
                    id: "g_" + Date.now() + "_" + Math.random().toString(36).slice(2),
                    name: _0x1d3dfa,
                    items: []
                  };
                  _0x44aec2.groups.push(_0x5ae8f4);
                }
                _0xad39d.forEach(_0x5561ff => _0x5ae8f4.items.push({
                  text: _0x5561ff
                }));
              });
            }
            _0x4b8a60.value = _0x44aec2.groups[0] && _0x44aec2.groups[0].id || "";
            _0x3104df();
            anAlert('提示', "导入成功！共导入 " + Object.values(_0x74dc65).flat().length + " 条字卡，" + Object.keys(_0x74dc65).length + " 个分组");
            return;
          }
        }
        let _0x51dde5 = null;
        let _0x449645 = 0;
        const _0x1e6daf = _0x45921a.some(_0x1e69a2 => _0x1e69a2.startsWith("#"));
        if (_0x1e6daf) {
          _0x45921a.forEach(_0x34d606 => {
            if (_0x34d606.startsWith("#")) {
              const _0x37d2f7 = _0x34d606.slice(1).trim() || "导入分组";
              _0x51dde5 = {
                id: "g_" + Date.now() + "_" + Math.random().toString(36).slice(2),
                name: _0x37d2f7,
                items: []
              };
              _0x44aec2.groups.push(_0x51dde5);
            } else {
              if (!_0x51dde5) {
                _0x51dde5 = {
                  id: "g_" + Date.now(),
                  name: "导入",
                  items: []
                };
                _0x44aec2.groups.push(_0x51dde5);
              }
              const _0x4cacc8 = _0x220905(_0x34d606);
              if (_0x4cacc8) {
                _0x51dde5.items.push({
                  text: _0x4cacc8
                });
                _0x449645++;
              }
            }
          });
        } else {
          const _0x352375 = new Date();
          const _0x3e9974 = (_0x352375.getMonth() + 1).toString().padStart(2, "0") + _0x352375.getDate().toString().padStart(2, "0");
          const _0x3cc7ef = {
            id: "g_" + Date.now(),
            name: "导入" + _0x3e9974,
            items: []
          };
          _0x44aec2.groups.push(_0x3cc7ef);
          _0x4b8a60.value = _0x3cc7ef.id;
          _0x45921a.forEach(_0x5128ec => {
            const _0x576827 = _0x220905(_0x5128ec);
            if (_0x576827) {
              _0x3cc7ef.items.push({
                text: _0x576827
              });
              _0x449645++;
            }
          });
        }
        _0x3104df();
        anAlert('提示', "导入成功！共导入 " + (_0x449645 || _0x45921a.length) + " 条字卡");
       } catch (_impErr) {
        try { anAlert('提示', '导入失败：文件读取出错，请重试，或换「全部数据导入」恢复'); } catch (e) {}
       } finally {
        try { _anFixCardGroups(_0x44aec2); } catch (e) {}
        /* 覆盖 / 追加 / 格式不对 / 读取失败，只要这次导入结束就必须把全屏进度遮罩收掉，
           否则它盖在整页上，分组滑不动、字卡页滑不动，只能刷新（vivo 上尤其明显） */
        try { _anProgHide(); } catch (e) {}
       }
      };
      _0x53c247.onerror = () => { try { _anProgHide(); } catch (e) {} try { anAlert('提示', '文件读不出来，换一个试试'); } catch (e) {} };
      _0x53c247.readAsText(_0x276ad8);
    };
    const _0x562bd1 = async _0x22f31e => {
      const _0x5cb354 = _0x22f31e && _0x22f31e.target && _0x22f31e.target.files ? _0x22f31e.target.files[0] : null;
      try { if (_0x22f31e && _0x22f31e.target) { _0x22f31e.target.value = ""; } } catch (e) {}
      if (!_0x5cb354) { return; }
      const _o = await _imgPrep(_0x5cb354, 1080, 0.76, 0);
      if (!_o || !_o.src) {
        anAlert('提示', '这张背景图打不开，换一张试试。');
        return;
      }
      const _0x575df7 = _0x4093ab.value;
      if (_0x575df7) {
        _0x575df7.wallpaper = _o.src;
      }
    };
    const _0x4cecf6 = () => {};
    // ══════════ 「导出聊天记录」══════════
    //    之前这个入口点了没有任何反应，这里补上完整实现：
    //    把当前会话（私聊或群聊）的聊天记录整理成可读文本导出，
    //    苹果手机 / 独立窗口会自动进入带「返回」的导出查看页，并可用复制 / 系统保存面板留存。
    const _0x6b49f3 = async () => {
      try {
        const _c = _0x4093ab.value;
        if (!_c) {
          return;
        }
        const _msgs = Array.isArray(_c.messages) ? _c.messages : [];
        const _heavy = _msgs.length > 300;
        if (_heavy) {
          _anProgShow('正在导出聊天记录');
          _anProgSet(6, '共 ' + _msgs.length + ' 条消息，正在整理…');
          await new Promise(_r => setTimeout(_r, 40));
        }
        const _pad = (_n) => (_n < 10 ? "0" + _n : String(_n));
        const _fmtTs = (_ts) => {
          try {
            const _d = new Date(_ts);
            if (isNaN(_d.getTime())) { return ""; }
            return _d.getFullYear() + "-" + _pad(_d.getMonth() + 1) + "-" + _pad(_d.getDate()) +
              " " + _pad(_d.getHours()) + ":" + _pad(_d.getMinutes()) + ":" + _pad(_d.getSeconds());
          } catch (e) { return ""; }
        };
        const _who = (_m) => {
          if (_m.from === "me") { return (_0x2c9b17 && _0x2c9b17.name) || "我"; }
          if (_m.from === "system") { return "系统"; }
          if (_c.isGroup) {
            let _n = _m.senderName || "";
            if (!_n && _m.senderId) {
              try {
                const _mm = (_c.members || []).find(_x => _x && _x.id === _m.senderId);
                if (_mm && _mm.name) { _n = _mm.name; }
              } catch (e) {}
            }
            return _n || "群成员";
          }
          return _c.name || "对方";
        };
        const _bodyOf = (_m) => {
          const _k = _m.kind || "text";
          if (_k === "image") { return "[图片]"; }
          if (_k === "sticker" || _m.isSticker || _m.isMeme) { return "[表情包]"; }
          if (_k === "hongbao") {
            const _amt = _m.isGroup
              ? ("¥" + (Number(_m.totalAmount) || 0).toFixed(2) + " / " + (Number(_m.totalCount) || 0) + "个")
              : ("¥" + (Number(_m.amount) || 0).toFixed(2));
            return "[红包 " + _amt + "]" + (_m.remark ? "（" + _m.remark + "）" : "");
          }
          if (_k === "transfer") {
            return "[转账 ¥" + (Number(_m.amount) || 0).toFixed(2) + "]" + (_m.remark ? "（" + _m.remark + "）" : "");
          }
          if (_k === "poke") { return "[拍一拍] " + String(_m.body || ""); }
          return String(_m.body == null ? "" : _m.body);
        };
        const _lines = [];
        _lines.push("# 聊天记录导出");
        _lines.push("会话：" + (_c.name || "未命名") + (_c.isGroup ? "（群聊）" : "（私聊）"));
        _lines.push("导出时间：" + _fmtTs(Date.now()));
        _lines.push("消息总数：" + _msgs.length + " 条");
        _lines.push("");
        _lines.push("────────────────────");
        _msgs.forEach(_m => {
          if (!_m) { return; }
          let _s = _bodyOf(_m);
          if (_m.quoteBody) {
            _s = "↩ 「" + String(_m.quoteBody).replace(/\s+/g, " ").slice(0, 60) + "」\n" + _s;
          }
          _lines.push("[" + _fmtTs(_m.ts) + "] " + _who(_m) + "：" + _s);
        });
        if (_heavy) {
          _anProgSet(60, '已整理 ' + _msgs.length + ' 条消息…');
          await new Promise(_r => setTimeout(_r, 30));
        }
        _lines.push("");
        _lines.push("────────────────────");
        _lines.push("（本文件由本机生成，仅包含该会话的聊天记录）");
        const _safeName = String(_c.name || "会话").replace(/[\\/:*?"<>|\r\n\t]/g, "_").slice(0, 40);
        const _nm = _anFn("聊天记录_" + _safeName, "txt");
        _saveTextFile(_lines.join("\n"), _nm, "聊天记录导出");
        _showToast("已导出聊天记录（" + _msgs.length + " 条）");
      } catch (e) {
        _anProgHide();
        try { anAlert("导出失败", "聊天记录导出未能完成，请重试一次。"); } catch (e2) {}
      }
    };
    const _0x3f7976 = ref(false);
    const _0xbb7800 = ref([]);
    const _0x2d5f6c = (_0x4774d1, _0x4b310b) => {
      _0xbb7800.value.push({
        icon: _0x4774d1,
        text: _0x4b310b,
        time: new Date().toLocaleString()
      });
    };
    
    // ════════════════════════════════════════
    // 数据管理：存储空间与视频媒体统计
    // ════════════════════════════════════════
    const storageStats = ref({
      totalUsageStr: '计算中...',
      quotaStr: '',
      freeStr: '',
      usedPct: 0,
      imgCount: 0,
      imgSizeStr: '0 B',
      momentsVideoCount: 0,
      momentsVideoSizeStr: '0 B',
      splashVideoStatus: '检测中...',
      splashVideoSizeStr: '',
      chatMsgCount: 0,
      contactsCount: 0,
      pyqPostCount: 0,
      isCalculating: false,
      lastUpdated: ''
    });

    const formatBytes = bytes => {
      if (!bytes || bytes <= 0) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return (bytes / Math.pow(k, i)).toFixed(i > 1 ? 2 : 1) + ' ' + sizes[i];
    };

    // ── 图库：把聊天里的图片单独列出来看 ──
    const galleryItems = ref([]);
    const galleryShow = ref(60);
    const galleryLoading = ref(false);
    const galleryViewer = ref(null);
    const galleryTotalStr = computed(() => formatBytes(galleryItems.value.reduce((n, g) => n + (g.bytes || 0), 0)));
    const galleryBuild = () => {
      galleryLoading.value = true;
      const out = [];
      const scan = (arr, tag) => {
        if (!Array.isArray(arr)) { return; }
        arr.forEach(c => {
          if (!c || !Array.isArray(c.messages) || c.sessionDeleted === true) { return; }
          c.messages.forEach((m, mi) => {
            if (!m) { return; }
            const body = _chatImgIsData(m.body) ? m.body : '';
            const src = _chatImgIsData(m.src) ? m.src : '';
            const thumb = _chatImgIsData(m.thumb) ? m.thumb : '';
            const full = body || src || thumb;
            if (!full) { return; }
            const bytes = Math.round((Math.max(body.length, src.length) || thumb.length) * 0.75);
            out.push({
              key: String(c.id || tag) + '_' + String(m.id || mi),
              who: String(c.name || (c.isGroup ? '群聊' : '会话')) + (c.isGroup ? '（群）' : ''),
              time: m.time || '',
              thumb: thumb || full,
              full: full,
              bytes: bytes,
              sizeStr: formatBytes(bytes)
            });
          });
        });
      };
      scan(_0x490961.value, 'c');
      scan(_0x12a8cd.value, 'g');
      out.reverse();
      galleryItems.value = out;
      galleryShow.value = 60;
      galleryLoading.value = false;
    };
    const openGallery = () => {
      _0x3d1a05.value = 'gallery';
      galleryViewer.value = null;
      setTimeout(() => galleryBuild(), 30);
    };
    const galleryLoadMore = () => { galleryShow.value += 60; };
    const galleryOpen = i => {
      const g = galleryItems.value[i];
      if (g) { galleryViewer.value = g; }
    };
    const galleryClose = () => { galleryViewer.value = null; };

    const calculateStorageStats = async () => {
      storageStats.value.isCalculating = true;
      try {
        let totalBytes = 0;
        let quotaBytes = 0;
        if (navigator.storage && navigator.storage.estimate) {
          try {
            const est = await navigator.storage.estimate();
            if (est && typeof est.usage === 'number') {
              totalBytes = est.usage;
            }
            if (est && typeof est.quota === 'number') {
              quotaBytes = est.quota;
            }
          } catch (e) {}
        }

        let mvCount = 0;
        let mvBytes = 0;
        if (window._momentsMediaDB) {
          try {
            await window._momentsMediaDB.ready();
            const rows = await new Promise(resolve => {
              const tx = window._momentsMediaDB.db.transaction(window._momentsMediaDB.STORE, 'readonly');
              const req = tx.objectStore(window._momentsMediaDB.STORE).getAll();
              req.onsuccess = () => resolve(req.result || []);
              req.onerror = () => resolve([]);
            });
            mvCount = rows.length;
            rows.forEach(r => {
              if (r && r.buffer) {
                mvBytes += (r.buffer.byteLength || 0);
              }
            });
          } catch (e) {
            console.warn('统计朋友圈视频异常', e);
          }
        }

        let splashStatus = '未设置';
        let splashBytes = 0;
        try {
          const blob = await new Promise(resolve => {
            const req = indexedDB.open('an_splash_db', 1);
            req.onerror = () => resolve(null);
            req.onsuccess = e => {
              const db = e.target.result;
              if (!db.objectStoreNames.contains('videos')) return resolve(null);
              const tx = db.transaction('videos', 'readonly');
              const getReq = tx.objectStore('videos').get('an_splash_video');
              getReq.onsuccess = () => resolve(getReq.result || null);
              getReq.onerror = () => resolve(null);
            };
          });
          if (blob) {
            splashBytes = blob.size || 0;
            splashStatus = '已设置';
          }
        } catch (e) {}

        let chatCount = 0;
        let contactsCount = 0;
        if (Array.isArray(_0x490961.value)) {
          contactsCount = _0x490961.value.length;
          _0x490961.value.forEach(c => {
            if (c && Array.isArray(c.messages)) {
              chatCount += c.messages.length;
            }
          });
        }

        let pyqCount = 0;
        if (Array.isArray(_0x45c508.value)) {
          pyqCount = _0x45c508.value.length;
        }

        // 聊天图片库：图片已经单独存在库里，这里按内存里同一份内容统计张数与占用
        let imgCount = 0;
        let imgBytes = 0;
        const _scanChatImgs = _arr => {
          if (!Array.isArray(_arr)) { return; }
          _arr.forEach(_c => {
            if (!_c || !Array.isArray(_c.messages)) { return; }
            _c.messages.forEach(_m => {
              if (!_m) { return; }
              const _b = _chatImgIsData(_m.body) ? _m.body.length : 0;
              const _s = _chatImgIsData(_m.src) ? _m.src.length : 0;
              const _t = _chatImgIsData(_m.thumb) ? _m.thumb.length : 0;
              if (_b || _s || _t) {
                imgCount++;
                imgBytes += Math.round((Math.max(_b, _s) || _t) * 0.75);
              }
            });
          });
        };
        _scanChatImgs(_0x490961.value);
        _scanChatImgs(_0x12a8cd.value);

        // 如果 navigator.storage 返回 0，采用已计算的数据项进行下限估算
        if (totalBytes <= 0) {
          totalBytes = mvBytes + splashBytes + (chatCount * 200) + 102400;
        }

        const now = new Date();
        const timeStr = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0') + ':' + now.getSeconds().toString().padStart(2, '0');

        storageStats.value = {
          totalUsageStr: formatBytes(totalBytes),
          quotaStr: quotaBytes > 0 ? formatBytes(quotaBytes) : '未知',
          freeStr: quotaBytes > 0 ? formatBytes(Math.max(0, quotaBytes - totalBytes)) : '未知',
          usedPct: quotaBytes > 0 ? Math.min(100, Math.round(totalBytes / quotaBytes * 1000) / 10) : 0,
          imgCount: imgCount,
          imgSizeStr: formatBytes(imgBytes),
          momentsVideoCount: mvCount,
          momentsVideoSizeStr: formatBytes(mvBytes),
          splashVideoStatus: splashStatus,
          splashVideoSizeStr: splashBytes > 0 ? formatBytes(splashBytes) : '',
          chatMsgCount: chatCount,
          contactsCount: contactsCount,
          pyqPostCount: pyqCount,
          isCalculating: false,
          lastUpdated: timeStr
        };
      } catch (err) {
        console.warn('存储统计失败:', err);
        storageStats.value.isCalculating = false;
      }
    };

    // ══════════ 导出结果面板（全部在当前页面内完成，绝不跳转新页面） ══════════
    //    历史教训（必须记住）：
    //      以前这里是「把整份备份内容拼成一个自包含 HTML 页面，再 location.href 跳过去」。
    //      数据一多（几百张表情包 / 大量聊天记录）就要连续拼出 3～4 份同体积的字符串
    //      （转义预览一份、JSON 字面量一份、整体拼装一份、Blob 一份），还要再开一个新文档。
    //      套壳 APP 的 WebView 内存本来就紧，结果就是：
    //        点导出 → 卡住没反应几秒 → 白屏（渲染进程被系统回收）→ 整个页面从头重新加载。
    //    现在改成：
    //      ① 不跳转、不再开新文档，导出流程全部留在当前页面；
    //      ② 不做任何「预拼副本」，只在用户真正点了按钮的那一刻才按需生成；
    //      ③ 三种保存方式任选：系统保存面板 / 下载文件 / 复制全部内容，
    //         任意一种成功数据就留得下来，不会因为某一种被系统拦下而丢数据。
    const _saveUi = reactive({
      open: false,
      name: "",
      title: "",
      size: 0,
      mime: "application/octet-stream",
      busy: false,
      note: "",
      tipKind: ""
    });
    let _saveText = "";
    let _saveBlob = null;
    const _saveFmtSize = _n => {
      const _v = Number(_n) || 0;
      if (_v >= 1048576) { return (_v / 1048576).toFixed(2) + " MB"; }
      if (_v >= 1024) { return (_v / 1024).toFixed(1) + " KB"; }
      return _v + " B";
    };
    const _saveFmtSizeText = computed(() => _saveFmtSize(_saveUi.size));
    const _mimeOfName = _n => /\.json$/i.test(_n) ? "application/json;charset=utf-8"
      : /\.csv$/i.test(_n) ? "text/csv;charset=utf-8"
        : /\.html?$/i.test(_n) ? "text/html;charset=utf-8"
          : "text/plain;charset=utf-8";
    // 该环境的系统分享面板是否吃得下「一个文件」
    const _canShareFiles = () => {
      try {
        if (!navigator.canShare || !navigator.share) { return false; }
        const _probe = new File([new Blob(["x"])], "t.txt", { type: "text/plain" });
        return !!navigator.canShare({ files: [_probe] });
      } catch (_e) { return false; }
    };
    // 打开导出结果面板：只记下必要信息，不生成任何大副本
    const _openBackupView = (_text, _fileName, _title, _mime) => {
      _saveText = typeof _text === "string" ? _text : "";
      _saveBlob = null;
      _saveUi.name = _anNameForce(_fileName);
      _saveUi.title = _title || "导出文件";
      _saveUi.mime = _mime || _mimeOfName(_saveUi.name);
      _saveUi.size = _saveText.length;
      _saveUi.busy = false;
      _saveUi.note = _anShellCanSave() ? "这个环境点「保存 / 分享」会直接存到手机，文件名保持不变" : "";
      _saveUi.tipKind = "";
      _saveUi.open = true;
      return true;
    };
    const _saveEnsureBlob = () => {
      if (!_saveBlob) {
        _saveBlob = new Blob([_saveText], { type: _saveUi.mime || "application/octet-stream" });
      }
      return _saveBlob;
    };
    const closeSavePanel = () => {
      _saveUi.open = false;
      _saveUi.note = "";
      _saveText = "";
      _saveBlob = null;
    };
    const saveCopyAll = async () => {
      if (_saveUi.busy) { return; }
      _saveUi.busy = true;
      _saveUi.note = "正在复制…";
      _saveUi.tipKind = "";
      let _ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(_saveText);
          _ok = true;
        }
      } catch (_e) { _ok = false; }
      if (!_ok) {
        try {
          const _ta = document.createElement("textarea");
          _ta.value = _saveText;
          _ta.setAttribute("readonly", "readonly");
          _ta.style.position = "fixed";
          _ta.style.left = "-9999px";
          _ta.style.top = "0";
          document.body.appendChild(_ta);
          _ta.focus();
          try { _ta.select(); } catch (_e) {}
          try { _ta.setSelectionRange(0, _ta.value.length); } catch (_e) {}
          try { _ok = document.execCommand("copy"); } catch (_e) { _ok = false; }
          try { document.body.removeChild(_ta); } catch (_e) {}
        } catch (_e) { _ok = false; }
      }
      _saveUi.busy = false;
      _saveUi.tipKind = _ok ? "ok" : "warn";
      _saveUi.note = _ok
        ? "已复制全部内容，粘贴到备忘录或微信收藏里就能长期留存"
        : "这个环境不允许自动复制，请改用「保存 / 分享」或「下载文件」";
    };
    // 一键复制文件名：App 环境把名字改掉时，用户拿着它去「文件」里把名字改回来
    const saveCopyName = async () => {
      if (_saveUi.busy) { return; }
      let _ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(_saveUi.name);
          _ok = true;
        }
      } catch (_e) { _ok = false; }
      if (!_ok) {
        try {
          const _ta = document.createElement("textarea");
          _ta.value = _saveUi.name;
          _ta.setAttribute("readonly", "readonly");
          _ta.style.position = "fixed";
          _ta.style.left = "-9999px";
          _ta.style.top = "0";
          document.body.appendChild(_ta);
          _ta.focus();
          try { _ta.select(); } catch (_e2) {}
          try { _ta.setSelectionRange(0, _ta.value.length); } catch (_e3) {}
          try { _ok = document.execCommand("copy"); } catch (_e4) { _ok = false; }
          try { document.body.removeChild(_ta); } catch (_e5) {}
        } catch (_e6) { _ok = false; }
      }
      _saveUi.tipKind = _ok ? "ok" : "warn";
      _saveUi.note = _ok
        ? "文件名已复制。可以粘到备忘录里留着，或在「文件」里直接给那个文件改成这个名字"
        : "复制没成功，文件名就是面板上写着的那一行，手动记一下也行";
    };
    const saveDownloadFile = () => {
      if (_saveUi.busy) { return; }
      if (_anShellSave(_saveUi.name, _saveText, _saveUi.mime)) {
        _saveUi.tipKind = "ok";
        _saveUi.note = "已保存到手机，文件名：" + _saveUi.name;
        return;
      }
      _saveUi.busy = true;
      try {
        const _u = URL.createObjectURL(_saveEnsureBlob());
        const _a = document.createElement("a");
        _a.href = _u;
        _a.download = _saveUi.name;
        _a.rel = "noopener";
        document.body.appendChild(_a);
        _a.click();
        setTimeout(() => {
          try { document.body.removeChild(_a); } catch (_e) {}
          try { URL.revokeObjectURL(_u); } catch (_e) {}
        }, 3000);
        _saveUi.tipKind = "ok";
        _saveUi.note = _anLikeAppShell()
          ? "已开始下载。这种环境可能把文件名改成一串字母数字：内容不受影响，导入时照样能认。介意名字的话先点「复制文件名」，再到「文件」里把那个文件改成一样的名字。"
          : "已开始下载，文件名：" + _saveUi.name;
      } catch (_e) {
        _saveUi.tipKind = "warn";
        _saveUi.note = "当前环境不允许直接下载，请改用「保存 / 分享」或「复制全部内容」";
      }
      _saveUi.busy = false;
    };
    const saveShareOrDownload = async () => {
      if (_saveUi.busy) { return; }
      if (_anShellSave(_saveUi.name, _saveText, _saveUi.mime)) {
        _saveUi.tipKind = "ok";
        _saveUi.note = "已保存到手机，文件名：" + _saveUi.name;
        return;
      }
      _saveUi.busy = true;
      _saveUi.note = "正在调起系统保存面板…";
      _saveUi.tipKind = "";
      let _shared = false;
      if (_canShareFiles()) {
        try {
          const _f = new File([_saveEnsureBlob()], _saveUi.name, { type: _saveUi.mime });
          await navigator.share({ files: [_f], title: _saveUi.name });
          _shared = true;
        } catch (_e) { _shared = false; }
      }
      _saveUi.busy = false;
      if (_shared) {
        _saveUi.tipKind = "ok";
        _saveUi.note = "已打开系统面板：选「存储到文件」或「拷贝到备忘录」即可留存";
        return;
      }
      saveDownloadFile();
    };
    // ── 导出时的「正在打包」提示 ──
    //    打包全部数据是同步的、很吃内存的重活，先让界面画出一句「正在打包」再开工，
    //    用户就不会以为「点了没反应」。数据多时这个提示也可能停住，属正常。
    const _exportBusy = ref(false);
    // iOS / iPadOS 判定（含 iPad 伪装成 Mac 的情况）
    const _isIOSDevice = () => {
      try {
        return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      } catch (e) {
        return false;
      }
    };
    // 是否运行在「独立窗口 / 已装应用」环境（没有浏览器的下载与返回能力）
    const _inAppShell = () => {
      try {
        if (window.navigator.standalone === true) { return true; }
        if (window.matchMedia) {
          if (window.matchMedia("(display-mode: standalone)").matches) { return true; }
          if (window.matchMedia("(display-mode: fullscreen)").matches) { return true; }
          if (window.matchMedia("(display-mode: minimal-ui)").matches) { return true; }
        }
      } catch (e) {}
      return false;
    };
    // 更宽的「装成 App」判定：独立窗口之外，安卓套壳内核（UA 里带 wv）、HBuilder 壳也算。
    // 套壳的系统下载会把我们给的文件名改掉，所以在这种环境里导出一律先进应用内保存面板：
    // 先把文件名亮出来、可以一键复制，而不是默默在手机里冒出一个乱码名字的文件。
    const _anLikeAppShell = () => {
      try {
        if (_inAppShell()) { return true; }
        const _ua = navigator.userAgent || "";
        if (/;\s*wv\)/.test(_ua)) { return true; }
        if (/Html5Plus/i.test(_ua)) { return true; }
        if (typeof window.plus !== "undefined") { return true; }
      } catch (e) {}
      return false;
    };
    // ══════════ 统一的「保存为文件」出口 ══════════
    //    普通电脑 / 手机浏览器：直接下载文件；
    //    苹果手机 / 独立窗口 / 已装应用：进入带「返回」的导出查看页，
    //    并提供复制、系统保存面板、下载三种方式兜底（避免被困在没有返回键的页面）。
    // 导出日期后缀：2026-11-11
    const _anStamp = () => {
      try {
        const _d = new Date();
        const _p = _n => (_n < 10 ? "0" + _n : "" + _n);
        return _d.getFullYear() + "-" + _p(_d.getMonth() + 1) + "-" + _p(_d.getDate());
      } catch (e) { return ""; }
    };
    // 所有导出文件统一走这一条命名规则：AN_中文说明_日期.扩展名
    // 这样在「文件」/「下载」里一眼就能看出是哪个应用导出的、导的是什么
    const _anFn = (_desc, _ext) => _cleanExportName(
      "AN_" + String(_desc || "导出文件") + "_" + _anStamp() + (_ext ? "." + String(_ext).replace(/^\./, "") : "")
    );
    // 进度条当前是否已经在显示（避免上层已经在跑进度时又被重置成 0%）
    const _anProgVisible = () => {
      try { return !!(_anProg.box && _anProg.box.style.display !== 'none'); } catch (e) { return false; }
    };
    // 文件名清洗：斜杠等不能用于文件名的符号统一换成下划线，避免个别联系人名字导致保存失败
    const _cleanExportName = (_n) => {
      let _s = String(_n == null ? "" : _n)
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
        .replace(/\s+/g, " ")
        .trim();
      if (!_s) { _s = "AN_导出文件_" + _anStamp(); }
      return _s;
    };
    // ══════════ 导出文件名强制规则 ══════════
    //    唯一规则：AN_中文说明_日期.扩展名
    //    所有导出一律先过这一道；就算以后新加的代码直接手写文件名，
    //    也会被补齐成这个格式，不会再出现一串数字字母的乱码。
    const _anNameForce = (_name, _ext) => {
      const _raw = String(_name == null ? "" : _name);
      const _m = /\.([A-Za-z0-9]{1,6})$/.exec(_raw);
      const _e = String(_ext || (_m ? _m[1] : "")).replace(/^\./, "");
      let _b = _m ? _raw.slice(0, _m.index) : _raw;
      _b = _b.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim();
      if (!/^AN_/.test(_b)) { _b = "AN_" + (_b || "导出文件"); }
      if (!/_\d{4}-\d{2}-\d{2}$/.test(_b)) { _b = _b + "_" + _anStamp(); }
      return _cleanExportName(_b + (_e ? "." + _e : ""));
    };
    // 兜底加固：以后任何地方直接给 <a download> 赋名字，也会走同一条规则
    try {
      if (!HTMLAnchorElement.prototype.__anNameLock) {
        const _dlDesc = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, "download");
        if (_dlDesc && _dlDesc.set) {
          HTMLAnchorElement.prototype.__anNameLock = true;
          Object.defineProperty(HTMLAnchorElement.prototype, "download", {
            configurable: true,
            enumerable: _dlDesc.enumerable,
            get: _dlDesc.get,
            set: function (_v) { _dlDesc.set.call(this, _anNameForce(_v)); }
          });
        }
      }
    } catch (e) {}
    // ══════════ 交给套壳保存（有就用，没有不影响） ══════════
    //    安卓套壳的下载通道会丢掉页面给的中文文件名、自己另起一个；
    //    只有由壳按我们给的名字写文件，名字才能保住。
    //    ①「网页转 App」这类壳（WebView 里带 AndroidDownload 的）：
    //      用它的 saveJsonFile / saveTextFile / saveBase64File，文件名会原样写进手机「下载」文件夹，
    //      中文和日期都不会被改掉 —— 这是目前最稳的一条路；
    //    ② 其它壳常见的写法：anSaveFile / anSaveFileBase64 / anSave.saveFile / Android.saveFile；
    //    都没有就照旧走浏览器下载，功能一点不受影响。
    const _anShellSaveApi = () => {
      try {
        const _ad = (typeof window.AndroidDownload !== "undefined" && window.AndroidDownload) ? window.AndroidDownload : null;
        if (_ad) {
          if (typeof _ad.saveJsonFile === "function" || typeof _ad.saveTextFile === "function") { return { kind: "wta", api: _ad }; }
          if (typeof _ad.saveBase64File === "function") { return { kind: "wta64", api: _ad }; }
        }
        if (typeof window.nativeDownloadText === "function" || typeof window.nativeDownload === "function") {
          return { kind: "wtafn", api: window };
        }
        if (typeof window.anSaveFile === "function") { return { kind: "fn", fn: window.anSaveFile, b64: false }; }
        if (typeof window.anSaveFileBase64 === "function") { return { kind: "fn", fn: window.anSaveFileBase64, b64: true }; }
        if (window.anSave && typeof window.anSave.saveFile === "function") { return { kind: "fn", fn: window.anSave.saveFile.bind(window.anSave), b64: false }; }
        if (window.Android && typeof window.Android.saveFile === "function") { return { kind: "fn", fn: window.Android.saveFile.bind(window.Android), b64: false }; }
      } catch (e) {}
      return null;
    };
    const _anShellSave = (_name, _text, _mime) => {
      try {
        const _api = _anShellSaveApi();
        if (!_api) { return false; }
        const _type = String(_mime || "text/plain;charset=utf-8");
        const _nm = String(_name || "");
        const _body = String(_text == null ? "" : _text);
        // 内容过大时不过桥：几十 MB 的字符串在桥上要来回复制，容易把内存顶爆
        if (_body.length > 67108864) { return false; }
        const _isJson = /json/i.test(_type) || /\.json$/i.test(_nm);
        let _b64 = null;
        const _toB64 = () => {
          if (_b64 !== null) { return _b64; }
          try { _b64 = _anAbToB64(new TextEncoder().encode(_body).buffer); } catch (e) { _b64 = ""; }
          return _b64;
        };
        // ①「网页转 App」壳：JSON 走 saveJsonFile（自动按 json 存），其余走 saveTextFile
        if (_api.kind === "wta") {
          try {
            if (_isJson && typeof _api.api.saveJsonFile === "function") { _api.api.saveJsonFile(_body, _nm); return true; }
            if (typeof _api.api.saveTextFile === "function") { _api.api.saveTextFile(_body, _nm); return true; }
            if (typeof _api.api.saveBase64File === "function") {
              const _b = _toB64();
              if (_b) { _api.api.saveBase64File(_b, _nm, _type); return true; }
            }
          } catch (e) {}
          return false;
        }
        if (_api.kind === "wta64") {
          const _b = _toB64();
          if (!_b) { return false; }
          _api.api.saveBase64File(_b, _nm, _type);
          return true;
        }
        // ② 壳自己注入的便捷函数：nativeDownloadText(内容, 文件名)
        if (_api.kind === "wtafn") {
          try {
            if (typeof window.nativeDownloadText === "function") { window.nativeDownloadText(_body, _nm); return true; }
            if (typeof window.nativeDownload === "function") { window.nativeDownload(_body, _nm, _type); return true; }
          } catch (e) {}
          return false;
        }
        if (!_api.b64) { return _api.fn(_nm, _body, _type) !== false; }
        const _b2 = _toB64();
        if (!_b2) { return false; }
        return _api.fn(_nm, _b2, _type) !== false;
      } catch (e) { return false; }
    };
    // 壳是否声明了自己能存文件（导出面板据此先说清楚会走哪条路）
    const _anShellCanSave = () => {
      try { return !!_anShellSaveApi(); } catch (e) { return false; }
    };
    const _saveTextFile = (_text, _name, _title, _mime) => {
      _name = _anNameForce(_name);
      // 任何一次导出都先亮出进度条：大文件分三段走，小文件也至少让用户看到「在处理」
      const _bigExport = typeof _text === "string" && _text.length > 150000;
      if (!_anProgVisible()) {
        _anProgShow('正在导出' + (_title || '文件'));
      }
      _anProgSet(_bigExport ? 35 : 50, '正在生成文件…');
      if (_anShellSave(_name, _text, _mime || "text/plain;charset=utf-8")) {
        _anProgSet(100, '已保存：' + _name);
        setTimeout(() => { _anProgHide(); }, 600);
        return true;
      }
      // 只有「独立窗口 / 已装应用」这种真的没有返回键的环境才进导出查看页；
      // 普通浏览器与手机 App 内一律直接下载 —— 导出后系统会给出下载提示，
      // 文件以 AN_全部数据备份_日期.json / AN_字卡_库名.txt 这样一看就懂的名字保存，
      // 在「文件」App 的下载里能直接找到，不会再出现一串看不懂的编号。
      try {
        if (_anLikeAppShell()) {
          _anProgSet(100, '完成：' + _name);
          setTimeout(() => { _anProgHide(); }, 500);
          _openBackupView(_text, _name, _title, _mime);
          return true;
        }
      } catch (e) {}
      try {
        if (_bigExport) { _anProgSet(70, '正在保存文件…'); }
        const _b = new Blob([_text], { type: _mime || "text/plain;charset=utf-8" });
        const _u = URL.createObjectURL(_b);
        const _a = document.createElement("a");
        _a.href = _u;
        _a.download = _name;
        _a.rel = "noopener";
        document.body.appendChild(_a);
        _a.click();
        setTimeout(() => {
          try { document.body.removeChild(_a); } catch (e) {}
          try { URL.revokeObjectURL(_u); } catch (e) {}
        }, 2500);
        _anProgSet(100, '完成：' + _name);
        setTimeout(() => { _anProgHide(); }, 600);
        return true;
      } catch (e) {
        _anProgHide();
        // 直接下载失败（很多套壳 APP 不允许 a[download]）→ 退回应用内导出面板
        try { _openBackupView(_text, _name, _title, _mime); } catch (e2) {}
        return false;
      }
    };

    const _0x352eb3 = async () => {
      if (_exportBusy.value) {
        return;
      }
      _exportBusy.value = true;
      _anProgShow('正在导出全部数据');
      /* 总保险丝：45 秒还没走完就强行收掉进度条并放行，避免 iPhone 上一停就是一整天 */
      let _anExportTimer = null;
      try {
        _anExportTimer = setTimeout(() => {
          if (!_exportBusy.value) { return; }
          try { _anProgHide(); } catch (e) {}
          _exportBusy.value = false;
          try { anAlert('提示', '这次备份没能完成，请再点一次「一键导出全部数据」'); } catch (e) {}
        }, 45000);
      } catch (e) {}
      try {
        // 打包全部数据是同步的、很吃内存的重活。先让界面把「正在打包」画出来，
        // 再进入重活，用户就不会以为「点了没反应」。
        await nextTick();
        await new Promise(_r => setTimeout(_r, 90));
        await _anDeadline(Promise.resolve(_appDbReady).then(() => true, () => true), 5000, true);
        _anProgSet(6, '正在整理联系人…');
        const _0x38a186 = {};
        const _0x598a48 = _0x5cc651 => {
          try {
            return _0x5cc651();
          } catch (_0x41842c) {
            return null;
          }
        };
        _0x38a186.an_contacts = _0x598a48(() => JSON.parse(JSON.stringify(_0x490961.value)));
        _0x38a186.an_groups = _0x598a48(() => JSON.parse(JSON.stringify(_0x12a8cd.value)));
        _0x38a186.an_myProfile = _0x598a48(() => JSON.parse(JSON.stringify(_0x2c9b17)));
        _0x38a186.an_globalConfig = _0x598a48(() => JSON.parse(JSON.stringify(_0x2414f4)));
        _0x38a186.an_my_memes = _0x598a48(() => JSON.parse(JSON.stringify(_0x54c472.value)));
        _0x38a186.an_pyq_posts = (_0x45c508.value && _0x45c508.value.length) ? _0x598a48(() => JSON.parse(JSON.stringify(_0x45c508.value))) : (window._anDM.get("pyqPosts") || []);
        _0x38a186.an_pyq_favs = (_0x5470e8.value && _0x5470e8.value.length) ? _0x598a48(() => JSON.parse(JSON.stringify(_0x5470e8.value))) : (window._anDM.get("pyqFavs") || []);
        _0x38a186.an_pyq_profile = _0x598a48(() => JSON.parse(JSON.stringify(_0x5dc15f))) || window._anDM.get("pyqProfile") || {};
        _0x38a186.an_pyq_settings = _0x598a48(() => JSON.parse(JSON.stringify(_0x4a1026))) || window._anDM.get("pyqSettings") || {};
        _0x38a186.an_pyq_log = (_0x417001.value && _0x417001.value.length) ? _0x598a48(() => JSON.parse(JSON.stringify(_0x417001.value))) : (window._anDM.get("pyqLog") || []);
        _0x38a186.an_pinned = (_0x42d9dd.value && _0x42d9dd.value.length) ? _0x598a48(() => JSON.parse(JSON.stringify(_0x42d9dd.value))) : JSON.parse(localStorage.getItem("an_pinned") || "[]");
        _anProgSet(26, '正在整理设置与字卡…');
        const _0x3ec10e = window._appIDB;
        _0x3ec10e.keys().forEach(_0x50c132 => {
          if (_0x50c132 !== undefined && _0x38a186[_0x50c132] === undefined) {
            _0x38a186[_0x50c132] = _0x3ec10e.get(_0x50c132);
          }
        });
        // 聊天图片本体：现在图片是「绕过缓存」单独存库的，缓存里没有，
        // 必须从库里单独读出来一起打包，否则备份里只有编号、导入后聊天图片全丢
        // 聊天图片不再整包读进内存：等下面打包阶段一张一张读、读完立刻写进备份
        _anProgSet(42, '聊天图片会在打包时一张一张写入…');
        let _0x1fad1f = null;
        try {
          _0x1fad1f = await _anDeadline(new Promise(_0x50111c => {
            const _0x1305a1 = indexedDB.open("an_splash_db", 1);
            _0x1305a1.onerror = () => _0x50111c(null);
            _0x1305a1.onblocked = () => _0x50111c(null);
            _0x1305a1.onsuccess = _0x516b49 => {
              const _0x5514f7 = _0x516b49.target.result;
              if (!_0x5514f7.objectStoreNames.contains("videos")) {
                _0x50111c(null);
                return;
              }
              const _0x307431 = _0x5514f7.transaction("videos", "readonly");
              const _0x3bd54f = _0x307431.objectStore("videos").get("an_splash_video");
              _0x3bd54f.onsuccess = () => {
                const _0xfb7ce8 = _0x3bd54f.result;
                if (!_0xfb7ce8) {
                  _0x50111c(null);
                  return;
                }
                if (_0xfb7ce8.size > 8388608) {
                  console.warn("开屏视频超过 8MB，导出时跳过以防内存溢出");
                  _0x50111c(null);
                  return;
                }
                const _0x31e87a = new FileReader();
                _0x31e87a.onload = _0x3d2814 => _0x50111c(_0x3d2814.target.result);
                _0x31e87a.onerror = () => _0x50111c(null);
                _0x31e87a.readAsDataURL(_0xfb7ce8);
              };
              _0x3bd54f.onerror = () => _0x50111c(null);
            };
          }), 4500, null);
        } catch (_0x3430aa) {
          _0x1fad1f = null;
        }
        // ── 流式打包：边读边写，不再把整份备份当成一根大字符串 ──
        // 以前是「全部装进内存 → 一次性 JSON.stringify → 再来一份 Blob」，
        // 聊天记录一多内存瞬间翻好几倍，vivo 这类低内存手机导出到 70% 左右直接闪退。
        // 现在一小段一小段吐进 Blob，内存里永远只有当前这一小块，聊天再多也导得动。
        const _parts = [];
        let _emitBuf = "";
        const _emitFlush = () => { if (_emitBuf) { _parts.push(_emitBuf); _emitBuf = ""; } };
        const _emit = _s => {
          if (_s == null) { return; }
          const _str = String(_s);
          for (let _p = 0; _p < _str.length; _p += 262144) {
            _emitBuf += _str.slice(_p, _p + 262144);
            if (_emitBuf.length >= 524288) { _parts.push(_emitBuf); _emitBuf = ""; }
          }
        };
        const _emitVal = _v => {
          if (Array.isArray(_v)) {
            _emit("[");
            for (let _i = 0; _i < _v.length; _i++) { if (_i) { _emit(","); } _emitVal(_v[_i]); }
            _emit("]");
          } else if (_v && typeof _v === "object") {
            _emit("{");
            const _ks = Object.keys(_v);
            for (let _i = 0; _i < _ks.length; _i++) { if (_i) { _emit(","); } _emit(JSON.stringify(_ks[_i]) + ":"); _emitVal(_v[_ks[_i]]); }
            _emit("}");
          } else {
            _emit(JSON.stringify(_v === undefined ? null : _v));
          }
        };
        _anProgSet(80, '正在生成备份文件…');
        _emit('{"_an_version":4,"_exported_at":' + JSON.stringify(new Date().toISOString()));
        // ① 缓存里的小数据（联系人 / 群聊 / 设置 / 字卡……）
        _emit(',"idb":{');
        const _idbSt = { first: true };
        Object.keys(_0x38a186).forEach(_k => {
          if (_0x38a186[_k] === null || _0x38a186[_k] === undefined) { return; }
          if (!_idbSt.first) { _emit(","); }
          _idbSt.first = false;
          _emit(JSON.stringify(_k) + ":");
          _emitVal(_0x38a186[_k]);
        });
        // ② 聊天图片：一张一张读、读完立刻写进备份
        _anProgSet(84, '正在写入聊天图片…');
        const _imgStat = await _anDeadline(_chatImgStreamEmit(_emit, _idbSt, (_done, _total) => {
          _anProgSet(84, '正在写入聊天图片 ' + _done + ' / ' + _total + ' 张…');
        }), 9000, { n: 0, skipped: 0 });
        _emit('}');
        // ③ 朋友圈图片与视频：同样一张一张过
        _emit(',"moments_media":[');
        const _mmStat = await _anDeadline(_mmStreamEmit(_emit, { first: true }, (_done, _total) => {
          _anProgSet(86, '正在写入朋友圈图片与视频 ' + _done + ' / ' + _total + ' 个…');
        }), 9000, { n: 0, skipped: 0 });
        _emit(']');
        // ④ 听歌房的歌曲与封面
        _emit(',"v67_media":[');
        const _v67Stat = await _anDeadline(_v67MediaStreamEmit(_emit, { first: true }, (_done, _total) => {
          _anProgSet(87, '正在写入歌曲与封面 ' + _done + ' / ' + _total + ' 个…');
        }), 9000, { n: 0, skipped: 0 });
        _emit(']');
        _emit(',"v67_media_skipped":' + (_v67Stat.skipped || 0));
        if (_0x1fad1f) { _emit(',"splashVideo":' + JSON.stringify(_0x1fad1f)); }
        _emit('}');
        _emitFlush();
        _anProgSet(96, '正在保存文件…');
        const _0x4e0d1a = _anFn("全部数据备份", "json");
        let _totalLen = 0;
        for (let _i = 0; _i < _parts.length; _i++) { _totalLen += _parts[_i].length; }
        let _saved = false;
        if (_totalLen <= 67108864) {
          // 内容不大才走套壳桥（桥上来回复制大字符串本身就吃内存）：中文文件名原样写进「下载」
          _saved = _anShellSave(_0x4e0d1a, _parts.join(""), "application/json;charset=utf-8");
        }
        if (_saved) {
          // 套壳已按我们给的文件名写好，不用再弹面板、也不用再触发下载
        } else {
          const _0x176f6a = new Blob(_parts, { type: "application/json;charset=utf-8" });
          if (_anLikeAppShell() && _totalLen <= 67108864) {
            // 独立窗口 / 已装应用：内容不大时在当前页弹导出面板；太大就直接走下载
            _openBackupView(_parts.join(""), _0x4e0d1a, "全部数据备份", "application/json;charset=utf-8");
          } else {
            const _0x3b1c6c = document.createElement("a");
            _0x3b1c6c.href = URL.createObjectURL(_0x176f6a);
            _0x3b1c6c.download = _0x4e0d1a;
            _0x3b1c6c.rel = "noopener";
            document.body.appendChild(_0x3b1c6c);
            _0x3b1c6c.click();
            setTimeout(() => {
              try { document.body.removeChild(_0x3b1c6c); } catch (e) {}
              try { URL.revokeObjectURL(_0x3b1c6c.href); } catch (e) {}
            }, 2500);
          }
        }
        _anProgSet(100, '导出完成：' + _0x4e0d1a);
        _0x2d5f6c("📤", "导出成功（" + (_totalLen / 1024).toFixed(1) + " KB，含 " + Object.keys(_0x38a186).length + " 条数据，联系人 " + (_0x38a186.an_contacts || []).length + " 个，群聊 " + (_0x38a186.an_groups || []).length + " 个" + (_imgStat.n ? "，聊天图片 " + _imgStat.n + " 张" : "") + (_imgStat.skipped ? "，聊天图片另有 " + _imgStat.skipped + " 张读取失败" : "") + (_mmStat.n ? "，朋友圈图片与视频 " + _mmStat.n + " 个" : "") + (_mmStat.skipped ? "，朋友圈另有 " + _mmStat.skipped + " 个读取失败" : "") + (_v67Stat.n ? "，歌曲与封面 " + _v67Stat.n + " 个" : "") + (_v67Stat.skipped ? "，另有 " + _v67Stat.skipped + " 个未打包" : "") + "）");
      } catch (_0x23228a) {
        _anProgHide();
        anAlert('导出失败', '未能完成导出（' + ((_0x23228a && _0x23228a.message) || '未知原因') + '）。请重试一次。');
        _0x2d5f6c("❌", "导出失败：" + _0x23228a.message);
      } finally {
        try { if (_anExportTimer) { clearTimeout(_anExportTimer); _anExportTimer = null; } } catch (e) {}
        _exportBusy.value = false;
        setTimeout(() => { _anProgHide(); }, 900);
      }
    };
    // ── 旧版备份表情包打捞：老版本的「我的表情包」可能换了键名、字段名，甚至直接存一串图片字符串 ──
    //    _memeNormList 把各种写法统一成 {id, src, isGif?, thumb?}；_memeSalvage 按候选键→全盘扫描的顺序找回
    const _memeNormList = _raw => {
      if (!Array.isArray(_raw)) { return []; }
      const _out = [];
      _raw.forEach(_it => {
        let _src = null, _gif = false, _thumb = null, _id = null;
        if (typeof _it === "string") { _src = _it; }
        else if (_it && typeof _it === "object") {
          _src = _it.src || _it.url || _it.data || _it.img || _it.base64 || null;
          _gif = !!_it.isGif;
          _thumb = _it.thumb || null;
          _id = _it.id || null;
        }
        if (typeof _src === "string" && _src.length > 32 && (_src.indexOf("data:image") === 0 || _src.indexOf("http://") === 0 || _src.indexOf("https://") === 0)) {
          const _o = { id: _id || _memeNewId(), src: _src };
          if (_gif || /^data:image\/gif/i.test(_src)) { _o.isGif = true; }
          if (typeof _thumb === "string" && _thumb.indexOf("data:image") === 0) { _o.thumb = _thumb; }
          _out.push(_o);
        }
      });
      return _out;
    };
    const _memeSalvage = _bak => {
      const _cand = [];
      const _push = (_label, _raw) => { const _n = _memeNormList(_raw); if (_n.length) { _cand.push({ label: _label, list: _n }); } };
      const _idb = (_bak && _bak.idb) || {};
      _push("idb.an_my_memes", _idb.an_my_memes);
      _push("an_my_memes", _bak && _bak.an_my_memes);
      _push("idb.myMemes", _idb.myMemes);
      _push("myMemes", _bak && _bak.myMemes);
      _push("idb.an_globalConfig.myMemes", _idb.an_globalConfig && _idb.an_globalConfig.myMemes);
      _push("an_globalConfig.myMemes", _bak && _bak.an_globalConfig && _bak.an_globalConfig.myMemes);
      if (!_cand.length) {
        // 候选键全落空：全盘扫一遍，找「整串都是表情包模样」的数组，取条数最多的那份
        const _skip = { an_contacts: 1, an_groups: 1, an_myProfile: 1, an_globalConfig: 1, an_pyq_posts: 1, an_pyq_favs: 1, an_pyq_log: 1, an_pyq_profile: 1, an_pyq_settings: 1, an_pinned: 1 };
        const _scan = (_obj, _prefix) => {
          if (!_obj || typeof _obj !== "object") { return; }
          Object.keys(_obj).forEach(_k => {
            if (_skip[_k]) { return; }
            const _v = _obj[_k];
            if (!Array.isArray(_v) || !_v.length) { return; }
            const _n = _memeNormList(_v);
            if (_n.length >= Math.max(1, Math.ceil(_v.length * 0.6))) { _cand.push({ label: _prefix + _k, list: _n }); }
          });
        };
        _scan(_idb, "idb.");
        _scan(_bak, "");
      }
      if (!_cand.length) { return { list: [], from: "" }; }
      _cand.sort((a, b) => b.list.length - a.list.length);
      return { list: _cand[0].list, from: _cand[0].label };
    };
    let _anMemeImportCount = 0;
    const _0x3b8985 = async _0x37ea59 => {
      const _0x4f5d59 = _0x37ea59.target.files && _0x37ea59.target.files[0];
      _0x37ea59.target.value = "";
      if (!_0x4f5d59) {
        return;
      }
      // 应用内确认弹窗（不再使用浏览器原生 confirm，避免带出网页地址等系统信息）
      const _okImportAll = await anConfirmAsync(
        '导入恢复数据',
        '将从备份文件恢复全部数据：\n• 联系人与群聊\n• 全部聊天记录\n• 字卡库与表情包\n• 朋友圈与所有设置\n\n当前数据会被备份文件覆盖，确认继续？',
        '确认导入', '取消'
      );
      if (!_okImportAll) {
        return;
      }
      _anImporting = true;
      _anProgShow('正在导入全部数据');
      try {
        _anProgSet(4, '正在读取备份文件…');
        const _0x10bc17 = await _0x4f5d59.text();
        _anProgSet(10, '正在解析数据…');
        const _0x216684 = JSON.parse(_0x10bc17);
        if (!_0x216684.idb) {
          _anProgHide();
          anAlert('导入失败', '文件格式不正确，请选择由本应用「一键导出全部数据」生成的 JSON 备份文件。');
          return;
        }
        await _appDbReady;
        const _0xea1a5e = window._appIDB;
        // 图片键（an_img_*）直接写库、不进内存缓存 ——
        // 否则几百上千张图的 base64 会在导入那一刻全部塞进内存，先把应用撑死
        await Promise.all(Object.entries(_0x216684.idb).map(async ([_0x1c259d, _0x3abc79]) => {
          if (typeof _0x1c259d === 'string' && _0x1c259d.indexOf(_chatImgPrefix) === 0) {
            const good = await _chatImgPut(_0x1c259d, _0x3abc79);
            if (good) { _chatImgSaved.add(_0x1c259d.slice(_chatImgPrefix.length)); }
          } else {
            // 统一过一遍纯 JSON 拷贝：被 Vue 追踪过的对象直接写 IndexedDB 会报
            // DataCloneError「could not be cloned」，表面 await 成功、实际根本没写进去
            let _clean = _0x3abc79;
            try { _clean = JSON.parse(JSON.stringify(_0x3abc79)); } catch (e) {}
            await _0xea1a5e.setAsync(_0x1c259d, _clean);
          }
        }));
        _anProgSet(34, '正在恢复联系人与聊天记录…');
        const _0x651af2 = _0xea1a5e.get("an_contacts");
        if (Array.isArray(_0x651af2)) {
          _0x651af2.forEach(_0x29dcb9 => {
            if (_0x29dcb9.balance === undefined) {
              _0x29dcb9.balance = 9999.9;
            }
            if (!_0x29dcb9.messages) {
              _0x29dcb9.messages = [];
            }
            if (!_0x29dcb9.groups) {
              _0x29dcb9.groups = DEFAULT_GROUPS();
            }
            if (!_0x29dcb9.config) {
              _0x29dcb9.config = DEFAULT_CFG();
            }
            if (_0x29dcb9.wallpaper === undefined) {
              _0x29dcb9.wallpaper = "";
            }
            if (!_0x29dcb9.config.pokeCards) {
              _0x29dcb9.config.pokeCards = [];
            }
            if (!_0x29dcb9.config.userPokeCards) {
              _0x29dcb9.config.userPokeCards = [];
            }
            if (_0x29dcb9.config.pokeEnabled === undefined) {
              _0x29dcb9.config.pokeEnabled = false;
            }
            if (_0x29dcb9.config.pokeRate === undefined) {
              _0x29dcb9.config.pokeRate = 30;
            }
            if (!_0x29dcb9.config.groupPokeToUserCards) {
              _0x29dcb9.config.groupPokeToUserCards = [];
            }
            if (!_0x29dcb9.config.groupPokeMemberCards) {
              _0x29dcb9.config.groupPokeMemberCards = [];
            }
            if (_0x29dcb9.config.groupPokeEnabled === undefined) {
              _0x29dcb9.config.groupPokeEnabled = false;
            }
            if (_0x29dcb9.config.groupPokeRate === undefined) {
              _0x29dcb9.config.groupPokeRate = 30;
            }
            if (_0x29dcb9.config.groupPokeMemberRate === undefined) {
              _0x29dcb9.config.groupPokeMemberRate = 20;
            }
            if (_0x29dcb9.config.groupRecallEnabled === undefined) {
              _0x29dcb9.config.groupRecallEnabled = false;
            }
            if (_0x29dcb9.config.groupRecallRate === undefined) {
              _0x29dcb9.config.groupRecallRate = 20;
            }
            if (_0x29dcb9.config.memeRatio === undefined) {
              _0x29dcb9.config.memeRatio = 30;
            }
            if (_0x29dcb9.config.cardRatio === undefined) {
              _0x29dcb9.config.cardRatio = 70;
            }
            if (_0x29dcb9.config.hbRemarkLinkCards === undefined) {
              _0x29dcb9.config.hbRemarkLinkCards = false;
            }
            if (_0x29dcb9.config.hbRemarkCardRate === undefined) {
              _0x29dcb9.config.hbRemarkCardRate = 50;
            }
            if (_0x29dcb9.config.hbRemarkPubRate === undefined) {
              _0x29dcb9.config.hbRemarkPubRate = 50;
            }
            if (_0x29dcb9.config.hbRemarkMemRate === undefined) {
              _0x29dcb9.config.hbRemarkMemRate = 30;
            }
            if (!_0x29dcb9.config.contactMemes) {
              _0x29dcb9.config.contactMemes = [];
            }
            _0x29dcb9.config.contactMemes = _memeNormList(_0x29dcb9.config.contactMemes);
            if (_0x29dcb9.config.combineCards === undefined) {
              _0x29dcb9.config.combineCards = false;
            }
            if (_0x29dcb9.config.combineCardsRate === undefined) {
              _0x29dcb9.config.combineCardsRate = 50;
            }
            if (_0x29dcb9.config.combineCardsMin === undefined) {
              _0x29dcb9.config.combineCardsMin = 2;
            }
            if (_0x29dcb9.config.combineCardsMax === undefined) {
              _0x29dcb9.config.combineCardsMax = 4;
            }
            // 统一兜底：任何缺失的配置项都用 DEFAULT_CFG 补齐，
            // 避免 _pct 的 undefined 回退值静默改变实际概率（实测缺键时群撤回会按 20% 执行）。
            const _0xdefCfg = DEFAULT_CFG();
            Object.keys(_0xdefCfg).forEach(_0x7b1d4e => {
              if (_0x29dcb9.config[_0x7b1d4e] === undefined) {
                _0x29dcb9.config[_0x7b1d4e] = _0xdefCfg[_0x7b1d4e];
              }
              try { _anFixCardGroups(_0x29dcb9); } catch (e) {}
            });
          });
          _0x490961.value = _0x651af2;
        }
        const _0x197d06 = _0xea1a5e.get("an_groups");
        if (Array.isArray(_0x197d06)) {
          _0x197d06.forEach(_0x2ce2be => {
            if (_0x2ce2be.wallpaper === undefined) {
              _0x2ce2be.wallpaper = "";
            }
            if (!_0x2ce2be.memberIds) {
              _0x2ce2be.memberIds = [];
            }
            // 补齐群聊配置默认值：老群若缺少概率/时间项，_pct 会回退到内置值
            // （如群撤回回退 20%），导致「设了个位数却按 20% 执行」。
            if (!_0x2ce2be.config) {
              _0x2ce2be.config = DEFAULT_CFG();
            } else {
              const _0xgrpDef = DEFAULT_CFG();
              Object.keys(_0xgrpDef).forEach(_0x2f6e7c => {
                if (_0x2ce2be.config[_0x2f6e7c] === undefined) {
                  _0x2ce2be.config[_0x2f6e7c] = _0xgrpDef[_0x2f6e7c];
                }
              });
            }
            if (!Array.isArray(_0x2ce2be.config.contactMemes)) { _0x2ce2be.config.contactMemes = []; }
            _0x2ce2be.config.contactMemes = _memeNormList(_0x2ce2be.config.contactMemes);
          });
          _0x12a8cd.value = _0x197d06;
        }
        if (_0xea1a5e.has("an_myProfile")) {
          Object.assign(_0x2c9b17, _0xea1a5e.get("an_myProfile"));
        }
        if (_0xea1a5e.has("an_globalConfig")) {
          Object.assign(_0x2414f4, _0xea1a5e.get("an_globalConfig"));
          try { if (!Array.isArray(_0x2414f4.deletedBuiltinMine)) _0x2414f4.deletedBuiltinMine = []; } catch (_e) {}
        }
        // 情侣空间的数据就存在 globalConfig 里：正开着这个页面时当场刷新，导入完马上能看到
        try {
          if (_0x4093ab.value && !_0x4093ab.value.isGroup) {
            _cplPerChat();
            if (_0x3d1a05.value === "couple") { _cplLoad(); }
          }
        } catch (e) {}
        // 我的表情包：一律以备份文件为准（关键修复——以前读的是本地库，文件里没这个键时会被
        // 本地现存的空库/旧库顶掉，表现为「旧备份导进来我的表情包全没了」）；
        // 文件里换了键名或老写法就规范化/打捞，实在没有才保留现状
        {
          const _file = (_0x216684 && _0x216684.idb) || {};
          const _pm = Array.isArray(_file.an_my_memes) ? _file.an_my_memes
            : (Array.isArray(_0x216684.an_my_memes) ? _0x216684.an_my_memes : undefined);
          let _memeRestored = 0, _fromFile = false;
          if (Array.isArray(_pm)) {
            const _nl = _memeNormList(_pm);
            if (_nl.length) {
              _0x54c472.value = _nl;
              _memeRestored = _nl.length;
              _fromFile = true;
            } else if (_pm.length) {
              // 文件里有、但写法认不出：走打捞；还不行就保留现状，绝不就地清空
              const _sv = _memeSalvage(_0x216684);
              if (_sv.list.length) {
                _0x54c472.value = _sv.list;
                _memeRestored = _sv.list.length;
                try { _showToast("备份里的表情包写法认不全，已按旧格式找回 " + _sv.list.length + " 个"); } catch (e) {}
                _fromFile = true;
              }
            }
            // 备份里是空的或认不出：保留手机里现在的表情包，不清空
          } else {
            const _sv = _memeSalvage(_0x216684);
            if (_sv.list.length) {
              _0x54c472.value = _sv.list;
              _memeRestored = _sv.list.length;
              _fromFile = true;
              try { _showToast("已从旧版备份找回我的表情包 " + _sv.list.length + " 个"); } catch (e) {}
            }
          }
          // 关键：把规范化后的表情包写回本地库（覆盖备份里的原始写法）——
          // 否则导入后一刷新，启动加载会把没规范化的原始数据原样读回来，表情包又全没了
          if (_fromFile) {
            // 关键：必须用纯 JSON 拷贝写库 —— 带响应式的对象直接 put 会 DataCloneError，
            // 表面导入成功、实际没落盘，一刷新表情包就全没了（实测抓到的就是这个错）
            let _memeOk = false;
            try {
              await _0xea1a5e.setAsync("an_my_memes", JSON.parse(JSON.stringify(_0x54c472.value)));
              const _vchk = await new Promise(_res => {
                try {
                  const _rq2 = indexedDB.open("AnApp_db", 1);
                  _rq2.onsuccess = _e2 => {
                    const _db2 = _e2.target.result;
                    const _g2 = _db2.transaction("kv", "readonly").objectStore("kv").get("an_my_memes");
                    _g2.onsuccess = () => { _db2.close(); _res(_g2.result); };
                    _g2.onerror = () => { _db2.close(); _res(null); };
                  };
                  _rq2.onerror = () => _res(null);
                } catch (e) { _res(null); }
              });
              if (Array.isArray(_vchk) && _vchk.length === _memeRestored) { _memeOk = true; }
            } catch (e) {}
            if (!_memeOk) {
              try {
                await _0xea1a5e.setAsync("an_my_memes", JSON.parse(JSON.stringify(_0x54c472.value)));
                _memeOk = true;
              } catch (e) {
                try { _showToast("表情包写入本地数据库失败，请重新导入一次"); } catch (e2) {}
              }
            }
          }
          _anMemeImportCount = _memeRestored;
        }
        if (_0xea1a5e.has("an_pinned") || (_0x216684.idb && _0x216684.idb.an_pinned)) {
          const pinnedList = _0xea1a5e.get("an_pinned") || _0x216684.idb.an_pinned || [];
          if (Array.isArray(pinnedList)) {
            _0x42d9dd.value = pinnedList;
            try {
              localStorage.setItem("an_pinned", JSON.stringify(pinnedList));
            } catch (e) {}
          }
        }
        if (_0xea1a5e.has("an_pyq_posts") || (_0x216684.idb && _0x216684.idb.an_pyq_posts)) {
          // 以备份文件为准：本地缓存可能刚被抢先存盘写空，文件里有的就不看缓存
          const _pyqFile = _0x216684.idb && Array.isArray(_0x216684.idb.an_pyq_posts) ? _0x216684.idb.an_pyq_posts : null;
          _0x45c508.value = _pyqFile || _0xea1a5e.get("an_pyq_posts") || [];
        }
        if (_0xea1a5e.has("an_pyq_favs") || (_0x216684.idb && _0x216684.idb.an_pyq_favs)) {
          _0x5470e8.value = _0xea1a5e.get("an_pyq_favs") || _0x216684.idb.an_pyq_favs || [];
        }
        if (_0xea1a5e.has("an_pyq_profile") || (_0x216684.idb && _0x216684.idb.an_pyq_profile)) {
          const p = _0xea1a5e.get("an_pyq_profile") || _0x216684.idb.an_pyq_profile || {};
          Object.assign(_0x5dc15f, p);
        }
        if (_0xea1a5e.has("an_pyq_settings") || (_0x216684.idb && _0x216684.idb.an_pyq_settings)) {
          const s = _0xea1a5e.get("an_pyq_settings") || _0x216684.idb.an_pyq_settings || {};
          Object.assign(_0x4a1026, s);
        }
        if (_0xea1a5e.has("an_pyq_log") || (_0x216684.idb && _0x216684.idb.an_pyq_log)) {
          _0x417001.value = _0xea1a5e.get("an_pyq_log") || _0x216684.idb.an_pyq_log || [];
        }
        _anImporting = false;
        isPyqLoaded = true;
        _0x502407();
        if (_0x216684.splashVideo) {
          try {
            const _0x4b27eb = await fetch(_0x216684.splashVideo);
            const _0x266557 = await _0x4b27eb.blob();
            await new Promise(_0x40fe66 => {
              const _0x14236f = indexedDB.open("an_splash_db", 1);
              _0x14236f.onupgradeneeded = _0x36c801 => {
                if (!_0x36c801.target.result.objectStoreNames.contains("videos")) {
                  _0x36c801.target.result.createObjectStore("videos");
                }
              };
              _0x14236f.onsuccess = _0x511978 => {
                const _0x47c7f8 = _0x511978.target.result.transaction("videos", "readwrite");
                _0x47c7f8.objectStore("videos").put(_0x266557, "an_splash_video");
                _0x47c7f8.oncomplete = _0x40fe66;
                _0x47c7f8.onerror = _0x40fe66;
              };
              _0x14236f.onerror = _0x40fe66;
            });
          } catch (_0x559155) {
            console.warn("开屏视频恢复失败", _0x559155);
          }
        }
        _anProgSet(52, '正在恢复朋友圈图片与视频…');
        let _mmRestored = 0;
        if (Array.isArray(_0x216684.moments_media) && window._momentsMediaDB) {
          try {
            const _mmAll = _0x216684.moments_media;
            for (let _i = 0; _i < _mmAll.length; _i++) {
              try {
                await window._momentsMediaDB.putRecord(_mmAll[_i]);
                _mmRestored++;
              } catch (_e1) {}
              if (_i % 4 === 3) {
                _anProgSet(52 + Math.round(8 * (_i + 1) / Math.max(1, _mmAll.length)), '正在恢复朋友圈图片与视频 ' + (_i + 1) + ' / ' + _mmAll.length + ' 个');
              }
            }
          } catch (mediaErr) {
            console.warn('还原朋友圈视频异常:', mediaErr);
          }
        }
        // 恢复听歌房的歌曲与封面（导出的备份里带了音频本体）
        _anProgSet(62, '正在恢复歌曲与封面…');
        let _musicRestored = 0;
        try { _musicRestored = await _anMediaRestoreAll(_0x216684.v67_media || []); } catch (e) {}
        // 导入完成即刻把所有聊天图片搬进独立图片库（不用等以后再慢慢搬）。
        // 图片留在库里，滑到那条聊天再取回来，不再一次性全部塞进内存。
        _anProgSet(70, '正在整理聊天图片…');
        try {
          await _chatImgMigrateAll([_0x490961.value, _0x12a8cd.value], (d, t) => {
            _anProgSet(70 + Math.round(24 * d / Math.max(1, t)), '正在整理聊天图片 ' + d + ' / ' + t + ' 张');
          });
        } catch (e) {}
        _anProgSet(97, '正在保存…');
        try { _0x4e5d68(); } catch (e) {}
        _0x33afaa.value = false;
        _0x490961.value.forEach(_0x7d1b99 => _0xada4b8(_0x7d1b99));
        _0x12a8cd.value.forEach(_0x7d1b99 => _0xada4b8(_0x7d1b99));
        _0x490961.value.forEach(_0x3bc215 => _0x2a7d64(_0x3bc215));
        if (_0x4a1026.peerEnabled) {
          _0x4311fe();
        }
        _0x3104df();
        if (typeof _0x5dbe66 === "function") {
          await _0x5dbe66();
        }
        _0x3d1a05.value = "tabs";
        _0x57b939.value = "chats";
        _0x2ecf89.value = false;
        const _0x2b2080 = Array.isArray(_0x651af2) ? _0x651af2.length : 0;
        const _0x5e9b45 = Array.isArray(_0x197d06) ? _0x197d06.length : 0;
        const _0x2943f9 = Object.keys(_0x216684.idb).length;
        _anProgSet(100, '导入完成');
        setTimeout(() => { _anProgHide(); }, 700);
        _0x2d5f6c("📥", "导入成功（" + _0x4f5d59.name + "，" + (_0x4f5d59.size / 1024).toFixed(1) + " KB，恢复联系人 " + _0x2b2080 + " 个，群聊 " + _0x5e9b45 + " 个）");
        const _0xpyqCnt = (_0xea1a5e.get("an_pyq_posts") || []).length;
        const _0xmemeCnt = typeof _anMemeImportCount === "number" ? _anMemeImportCount : (_0xea1a5e.get("an_my_memes") || []).length;
        anAlert(
          '导入成功',
          '备份文件：' + _0x4f5d59.name + '（' + (_0x4f5d59.size / 1024).toFixed(1) + ' KB）\n\n恢复内容共 ' + _0x2943f9 + ' 个数据模块：\n• 联系人 ' + _0x2b2080 + ' 个\n• 群聊 ' + _0x5e9b45 + ' 个\n• 朋友圈 ' + _0xpyqCnt + ' 条\n• 我的表情包 ' + _0xmemeCnt + ' 个' + (!_0xmemeCnt ? '（这份备份里没找到我的表情包，手机里现有的已保留）' : '') + (_mmRestored ? '\n• 朋友圈图片与视频 ' + _mmRestored + ' 个' : '') + (_musicRestored ? '\n• 歌曲与封面 ' + _musicRestored + ' 个' : '') + '\n\n聊天图片已自动归入图片库，可以直接查看。\n点击「完成」后页面会自动刷新，以确保完整生效。',
          '完成',
          () => {
            sessionStorage.setItem("an_import_reload", "1");
            window.location.reload();
          }
        );
      } catch (_0x5efcca) {
        _anImporting = false;
        _anProgHide();
        anAlert('导入失败', '备份文件无法读取或已损坏，请重新选择文件。');
        _0x2d5f6c("❌", "导入失败：" + _0x5efcca.message);
      }
    };
    const _0x2ef44b = async _0x3a7802 => {
      if (!(await anConfirmAsync('提示', "确认清除与「" + _0x3a7802.name + "」的全部聊天记录？此操作不可撤销。", '确定', '取消'))) {
        return;
      }
      _0x3a7802.messages = [];
      _0x3a7802.unread = 0;
      _0x3104df();
      _0x2d5f6c("🧹", "已清除「" + _0x3a7802.name + "」的聊天记录");
    };
    const _0x5d793c = async () => {
      if (!(await anConfirmAsync('提示', "⚠️ 警告：此操作将清除所有数据，包括联系人、聊天记录、字卡库、设置、表情包等，且不可恢复！\n\n确认要清除全部数据吗？", '确定', '取消'))) {
        return;
      }
      if (!(await anConfirmAsync('提示', "⚠️ 最后确认：真的要清除全部数据吗？此操作无法撤销！", '确定', '取消'))) {
        return;
      }
      try {
        clearTimeout(_0x571fa7);
        _0x490961.value = [];
        _0x12a8cd.value = [];
        _0x54c472.value = [];
        _0x45c508.value = [];
        _0x5470e8.value = [];
        _0x417001.value = [];
        _0x42d9dd.value = [];
        Object.assign(_0x5dc15f, { cover: "", avatar: "", bio: "" });
        if (window._momentsMediaDB && window._momentsMediaDB.clear) {
          try { window._momentsMediaDB.clear(); } catch (e) {}
        }
        Object.assign(_0x2c9b17, {
          name: "我",
          face: "",
          balance: 9999.9
        });
        Object.assign(_0x2414f4, {
          showLabel: false,
          wallpaper: ""
        });
        const _0x5e20e9 = window._appIDB;
        _0x5e20e9.keys().forEach(_0x506088 => _0x5e20e9.remove(_0x506088));
        // 清空数据时把独立的聊天图片库一并清掉，不留孤儿图片
        try { await _chatImgClearAll(); } catch (e) {}
        _chatImgSaved.clear();
        try {
          const _0x40da0b = [];
          for (let _0x29088c = 0; _0x29088c < localStorage.length; _0x29088c++) {
            const _0x34880d = localStorage.key(_0x29088c);
            if (_0x34880d && (_0x34880d.startsWith("an_") || _0x34880d.startsWith("an_bak::"))) {
              _0x40da0b.push(_0x34880d);
            }
          }
          _0x40da0b.forEach(_0xc99ad9 => localStorage.removeItem(_0xc99ad9));
        } catch (_0x155d56) {}
        indexedDB.deleteDatabase("an_splash_db");
        setTimeout(() => {
          window.location.reload();
        }, 300);
      } catch (_0xecd922) {
        anAlert('提示', "清除失败：" + _0xecd922.message);
      }
    };
    // 聊天记录保留上限（每个会话单独计算）
    // 原值 500 条：群聊里几个人来回一晚上就能把昨天的记录挤掉，用户反馈「昨天聊完今天记录就没了」。
    // 提高到 10 万条/会话 —— 正常使用基本不可能触顶，等同于「聊天记录一直保留在存储逻辑里」。
    // 这个数字只作为极端情况下的存储安全阀，不再主动丢弃历史聊天记录。
    const _0x4f32f2 = 100000;
    let _0x571fa7 = null;
    let _0x3dc97a = false;
    let _savePending = false;     // 存盘过程中又来了新改动 → 结束后补存一次，绝不漏存
    let _chatMemesDirty = true;   // 表情包库是否有变动（没动就不重写，省内存省时间）
    const _0x4e5d68 = async () => {
      // 启动加载没完成前绝不写库：内存里还是空/半成品，抢先写一遍会把库里的真数据顶成空 ——
      // 正是「导入成功、一刷新表情包就没了」的元凶之一。加载结束后各处改动会再触发保存，不会漏存。
      if (!_anBootDone || _anImporting) {
        _savePending = true;
        return;
      }
      if (_0x3dc97a) {
        _savePending = true;
        return;
      }
      _0x3dc97a = true;
      try {
        if (window._appIDB && window._appIDB.isLoadFailed && window._appIDB.isLoadFailed()) {
          console.warn("[persist] 本次数据加载失败，已跳过自动保存以保护磁盘上的真实数据");
          return;
        }
        if (Array.isArray(_0x490961.value)) {
          _0x490961.value.forEach(_0x19ee29 => {
            if (_0x19ee29 && _0x19ee29.messages && _0x19ee29.messages.length > _0x4f32f2) {
              _0x19ee29.messages.splice(0, _0x19ee29.messages.length - _0x4f32f2);
            }
          });
        }
        if (Array.isArray(_0x12a8cd.value)) {
          _0x12a8cd.value.forEach(_0x471313 => {
            if (_0x471313 && _0x471313.messages && _0x471313.messages.length > _0x4f32f2) {
              _0x471313.messages.splice(0, _0x471313.messages.length - _0x4f32f2);
            }
          });
        }
        const _0x48efd5 = _0x5c60e5 => typeof toRaw === "function" ? toRaw(_0x5c60e5) : _0x5c60e5;
        // ── 根治「发照片闪退」：先把图片搬进独立库，再存只含编号的聊天记录 ──
        //    图片没成功落库的，原样保留在记录里（宁可记录大一点，也绝不丢图）。
        const _imgItems = _chatImgCollect(_0x490961.value).concat(_chatImgCollect(_0x12a8cd.value));
        const _imgOk = _imgItems.length ? await _chatImgFlush(_imgItems, 40) : new Set();
        window._anDM.save("contacts", _chatImgStrip(_0x48efd5(_0x490961.value), _imgOk));
        window._anDM.save("groups", _chatImgStrip(_0x48efd5(_0x12a8cd.value), _imgOk));
        window._anDM.save("myProfile", _0x48efd5(_0x2c9b17));
        window._anDM.save("globalConfig", _0x48efd5(_0x2414f4));
        // 表情包库不再跟着每一次保存重写（表情多时这一项最吃内存/时间），只在它自己变动时才写
        if (_chatMemesDirty) {
          window._anDM.save("myMemes", _0x48efd5(_0x54c472.value));
          _chatMemesDirty = false;
        }
        // 还有没搬完的老图片 → 过几秒继续搬（分批完成迁移，期间不卡界面）
        if (_imgItems.length > _imgOk.size) {
          try { setTimeout(_0x4e5d68, 2500); } catch (e) {}
        }
        // ── 轻量快照（防止「聊着聊着页面被系统回收重载，最后几条记录没了」）──
        //    每个会话只存最后 20 条消息 + 还没发出去的草稿，同步写进本地存储。
        //    启动时若发现某个会话的聊天记录整体读成空的，就用它补回来。
        try {
          const _snapChats = {};
          const _snapOne = _arr => {
            if (!Array.isArray(_arr)) { return; }
            _arr.forEach(_c => {
              if (!_c || !_c.id || _c.sessionDeleted === true) { return; }
              const _ms = Array.isArray(_c.messages) ? _c.messages : [];
              if (!_ms.length && !_c.draft) { return; }
              const _tail = _ms.slice(-20).filter(_m => {
                if (!_m) { return false; }
                // 先判断、再复制：图片消息不往快照里塞（图片已单独存在图片库里，不重复一份）；
                // 以前是「先整段复制两遍再筛掉」，白耗内存，数据多时正是卡顿来源之一。
                const _b2 = String(_m.body || "");
                const _s2 = String(_m.src || "");
                if (_b2.length > 20000 && _b2.slice(0, 5) === "data:") { return false; }
                if (_s2.length > 20000 && _s2.slice(0, 5) === "data:") { return false; }
                return (_b2.length + _s2.length) < 200000;
              }).map(_m => {
                try {
                  const _cp = JSON.parse(JSON.stringify(_m));
                  if (_cp.thumb) { delete _cp.thumb; }
                  return _cp;
                } catch (e) { return null; }
              }).filter(Boolean);
              _snapChats[_c.id] = { m: _tail, d: String(_c.draft || "") };
            });
          };
          _snapOne(_0x490961.value);
          _snapOne(_0x12a8cd.value);
          const _snapKeys = Object.keys(_snapChats);
          if (_snapKeys.length > 120) {
            _snapKeys.slice(120).forEach(_k => { delete _snapChats[_k]; });
          }
          localStorage.setItem("an_msnap", JSON.stringify({ v: 1, at: Date.now(), chats: _snapChats }));
        } catch (_0x9a71c1) {}
        _0x502407();
      } catch (_0x1be1d5) {
        console.warn("[persist] 保存失败:", _0x1be1d5);
      } finally {
        _0x3dc97a = false;
        if (_savePending) {
          _savePending = false;
          try { setTimeout(_0x4e5d68, 80); } catch (e) {}
        }
      }
    };
    const _0x3104df = () => {
      clearTimeout(_0x571fa7);
      _0x571fa7 = setTimeout(_0x4e5d68, 800);
    };
    const _0x2d4a92 = () => {
      clearTimeout(_0x571fa7);
      _0x4e5d68();
      _0x502407();
    };
    // ══════════ 在线状态（私聊顶栏 · 随机切换）══════════
    const PS_COLORS = [
      { v: "green", c: "#1D9E75", t: "绿色" },
      { v: "red", c: "#C9463F", t: "红色" },
      { v: "blue", c: "#4C93CE", t: "浅蓝色" },
      { v: "gray", c: "#8A8A8E", t: "灰色" },
      { v: "orange", c: "#C08030", t: "浅橙色" }
    ];
    const PS_CLS = { green: "g", red: "r", blue: "b", gray: "k", orange: "o" };
    const PS_ITEM_MAX = 12;
    const PS_DEF = [
      ["工作中", "red"], ["在忙", "red"], ["在路上", "blue"], ["吃饭中", "blue"], ["上厕所", "blue"],
      ["睡觉", "gray"], ["离线", "gray"], ["在线", "green"], ["空闲", "green"], ["顶号中", "green"]
    ];
    let _psSeq = 0;
    const _psNewId = () => ("psi_" + (++_psSeq) + "_" + Date.now().toString(36));
    const _psColorOf = (_t) => {
      const t = String(_t || "");
      if (/在线|空闲|顶号/.test(t)) return "green";
      if (/睡觉|离线/.test(t)) return "gray";
      if (/工作|忙/.test(t)) return "red";
      if (/路上|吃饭|上厕所/.test(t)) return "blue";
      return "gray";
    };
    const _psOkColor = (_c) => ["green", "red", "blue", "gray", "orange"].indexOf(_c) >= 0;
    const _psNorm = (_arr) => {
      const out = [];
      const seen = {};
      (Array.isArray(_arr) ? _arr : []).forEach(_x => {
        let t = "";
        let c = "";
        if (_x && typeof _x === "object") {
          t = String(_x.text == null ? "" : _x.text).trim();
          c = _x.color;
        } else {
          t = String(_x == null ? "" : _x).trim();
        }
        if (!t) return;
        t = t.slice(0, 24);
        if (seen[t]) return;
        seen[t] = 1;
        out.push({ id: _psNewId(), text: t, color: _psOkColor(c) ? c : _psColorOf(t), group: (_x && typeof _x === "object" && typeof _x.group === "string") ? _x.group.slice(0, 40) : "" });
      });
      return out;
    };
    const _psDefItems = () => PS_DEF.map(_x => ({ id: _psNewId(), text: _x[0], color: _x[1], group: "" }));
    const _psPool = (_cfg) => {
      const arr = _psNorm(_cfg && _cfg.psItems);
      return arr.length ? arr : _psDefItems();
    };
    const _psCfgOf = (_c) => (_c && !_c.isGroup && _c.config && typeof _c.config === "object") ? _c.config : null;
    const _psMine = () => {
      const c = _0x4093ab.value;
      if (!c || c.isGroup) return null;
      if (!c.config || typeof c.config !== "object") {
        try { c.config = {}; } catch (e) { return null; }
      }
      return c.config;
    };
    // 没按过保存（老档 / 新联系人）时的默认间隔：5 分钟 ~ 3 小时，不会再出现几秒一变
    const _psGapDef = { min: 5, minUnit: "m", max: 3, maxUnit: "h" };
    const _psMsOf = (_cfg, _k) => {
      const _n = Number(_k === "min" ? _cfg.psMin : _cfg.psMax);
      const _u = (_k === "min" ? _cfg.psMinUnit : _cfg.psMaxUnit) || _psGapDef[_k + "Unit"] || "s";
      if (!isFinite(_n) || _n <= 0) { return _0x505346(_psGapDef[_k], _psGapDef[_k + "Unit"]); }
      return _0x505346(_n, _u);
    };
    const _psRandGap = (_a, _b, _bias) => {
      let lo = Math.max(1000, Math.round(_a || 0));
      let hi = Math.max(1000, Math.round(_b || 0));
      if (hi < lo) { const t = lo; lo = hi; hi = t; }
      if (hi <= lo) return lo;
      /* 概率拉条：50=不偏不倚；拉向偏短更容易抽中接近最短的间隔，拉向偏长更容易抽中接近最长的间隔 */
      const b = isFinite(Number(_bias)) ? Math.max(0, Math.min(100, Number(_bias))) : 50;
      const p = Math.pow(2, (50 - b) / 25);
      const t = Math.pow(Math.random(), p);
      return Math.round(Math.exp(Math.log(lo) + t * (Math.log(hi) - Math.log(lo))));
    };
    /* 该按哪套间隔换：当前状态属于哪个分组，就用哪个分组自己设的最短/最长和拉条；
       分组没单独设（或状态在「默认」组）就退回面板顶上的默认间隔 */
    const _psGapFor = (_cfg, _text) => {
      const defLo = _psMsOf(_cfg, "min");
      const defHi = _psMsOf(_cfg, "max");
      /* 「默认」分组也有自己的概率拉条（cfg.psBias），没设过就 50 不偏不倚 */
      let lo = defLo, hi = defHi, gid = "";
      let bias = (_cfg && isFinite(Number(_cfg.psBias))) ? Math.max(0, Math.min(100, Number(_cfg.psBias))) : 50;
      const _its = Array.isArray(_cfg && _cfg.psItems) ? _cfg.psItems : [];
      const _it = _its.filter(_x => _x && String(_x.text || "") === String(_text == null ? "" : _text))[0];
      if (_it) { gid = String(_it.group || ""); }
      if (gid) {
        const _gs = Array.isArray(_cfg.psGroups) ? _cfg.psGroups : [];
        const _g = _gs.filter(_x => _x && _x.id === gid)[0];
        if (_g) {
          if (Number(_g.min) > 0) { lo = _0x505346(Number(_g.min), _g.minUnit || "m") || defLo; }
          if (Number(_g.max) > 0) { hi = _0x505346(Number(_g.max), _g.maxUnit || "h") || defHi; }
          if (isFinite(Number(_g.bias))) { bias = Math.max(0, Math.min(100, Number(_g.bias))); }
        }
      }
      return { lo: lo, hi: hi, bias: bias, gid: gid };
    };
    const _psNextText = (_cfg) => {
      const pool = _psPool(_cfg);
      const cur = String((_cfg && _cfg.psCur) || "");
      if (!pool.length) return cur;
      if (pool.length <= 1) return pool[0].text;
      const rest = pool.filter(_x => _x.text !== cur);
      return (rest.length ? rest[Math.floor(Math.random() * rest.length)] : pool[0]).text;
    };
    const _psCurItem = computed(() => {
      const cfg = _psCfgOf(_0x4093ab.value);
      // 关掉自动切换只是「固定不动」，状态条本身不再消失（以前关掉整个条都不见了，像凭空消失）
      if (!cfg) return null;
      const cur = String(cfg.psCur || "");
      if (!cur) return null;
      const hit = _psPool(cfg).filter(_x => _x.text === cur)[0];
      return hit || { text: cur, color: _psColorOf(cur) };
    });
    const _psLabel = computed(() => {
      const it = _psCurItem.value;
      if (!it) return "";
      const t = String(it.text || "");
      return t.length > PS_ITEM_MAX ? t.slice(0, PS_ITEM_MAX) : t;
    });
    const _psCls = computed(() => {
      const it = _psCurItem.value;
      return PS_CLS[(it && it.color) || "gray"] || "k";
    });
    const _psFileEl = ref(null);
    const _psOpen = ref(false);
    const _psDraft = ref({ on: true, min: 5, minUnit: "s", max: 3, maxUnit: "h", bias: 50 });
    const _psItems = ref([]);
    const _psSel = ref([]);
    const _psSearch = ref("");
    const _psEditId = ref("");
    const _psEditText = ref("");
    const _psNew = ref("");
    const _psGroups = ref([]);
    const _psGroupOpen = ref([""]);
    const _psGrEditId = ref("");
    const _psGrDraft = ref({ name: "", min: 0, minUnit: "m", max: 0, maxUnit: "h", bias: 50 });
    const _psNewTo = ref("");
    const psUnits = [{ v: "s", t: "秒" }, { v: "m", t: "分钟" }, { v: "h", t: "小时" }];
    const psColors = PS_COLORS;
    const _psColorHex = (_c) => {
      const f = PS_COLORS.filter(_x => _x.v === _c)[0];
      return f ? f.c : "#8A8A8E";
    };
    const psShown = computed(() => {
      const kw = String(_psSearch.value || "").trim();
      if (!kw) return _psItems.value;
      return _psItems.value.filter(_x => String(_x.text || "").indexOf(kw) >= 0);
    });
    const psItemCount = computed(() => _psItems.value.length);
    const psAllSel = computed(() => _psItems.value.length > 0 && _psSel.value.length === _psItems.value.length);
    /* 组间隔摘要文字：没单独设就写「按默认间隔」 */
    const _psGrIvText = (_g) => {
      if (!(Number(_g.min) > 0) && !(Number(_g.max) > 0)) { return "按默认间隔"; }
      let a = Number(_g.min) > 0 ? _0x505346(Number(_g.min), _g.minUnit || "m") : 1000;
      let b = Number(_g.max) > 0 ? _0x505346(Number(_g.max), _g.maxUnit || "h") : 1000;
      if (b < a) { const t = a; a = b; b = t; }
      const bias = isFinite(Number(_g.bias)) ? Number(_g.bias) : 50;
      const tail = bias > 60 ? " · 偏长" : (bias < 40 ? " · 偏短" : "");
      if (a === b) { return "每 " + _psHuman(a) + tail; }
      return "每 " + _psHuman(a) + " ~ " + _psHuman(b) + tail;
    };
    /* 「默认」分组的间隔摘要：读默认间隔草稿（含概率拉条），和普通分组一个格式 */
    const _psDefIvText = computed(() => {
      const d = _psDraft.value;
      let a = _0x505346(Number(d.min) > 0 ? Number(d.min) : _psGapDef.min, d.minUnit || _psGapDef.minUnit);
      let b = _0x505346(Number(d.max) > 0 ? Number(d.max) : _psGapDef.max, d.maxUnit || _psGapDef.maxUnit);
      if (!a) a = _0x505346(_psGapDef.min, _psGapDef.minUnit);
      if (!b) b = _0x505346(_psGapDef.max, _psGapDef.maxUnit);
      if (b < a) { const t = a; a = b; b = t; }
      const bias = isFinite(Number(d.bias)) ? Number(d.bias) : 50;
      const tail = bias > 60 ? " · 偏长" : (bias < 40 ? " · 偏短" : "");
      if (a === b) { return "每 " + _psHuman(a) + tail; }
      return "每 " + _psHuman(a) + " ~ " + _psHuman(b) + tail;
    });
    /* 分组视图：「默认」组永远在最上面；搜索时只留有命中的组 */
    const psGroupView = computed(() => {
      const kw = String(_psSearch.value || "").trim();
      const mk = (id, name, g) => {
        let items = _psItems.value.filter(_x => String(_x.group || "") === id);
        if (kw) { items = items.filter(_x => String(_x.text || "").indexOf(kw) >= 0); }
        return { id: id, name: name, items: items, n: items.length, iv: g ? _psGrIvText(g) : _psDefIvText.value, has: !!g };
      };
      const mine = _psMine();
      const _gs = Array.isArray(mine && mine.psGroups) ? mine.psGroups : [];
      return [mk("", "默认", null)].concat(_gs.map(_x => mk(String(_x.id || ""), String(_x.name || "新分组"), _x))).filter(_x => kw ? _x.n > 0 : true);
    });
    const psGrBiasText = computed(() => {
      const b = Math.max(0, Math.min(100, Number(_psGrDraft.value.bias) || 0));
      if (b >= 67) { return "现在偏长：更容易抽到接近最长间隔的值，状态会挂得久一些"; }
      if (b <= 33) { return "现在偏短：更容易抽到接近最短间隔的值，状态会换得勤一些"; }
      return "现在不偏不倚：快慢机会差不多";
    });
    let _psTimerId = null;
    const _psStop = () => {
      if (_psTimerId != null) { try { _clearAt(_psTimerId); } catch (e) {} _psTimerId = null; }
    };
    const _psFlush = () => { try { _0x3104df(); } catch (e) { try { _0x2d4a92(); } catch (e2) {} } };
    const _psArm = () => {
      _psStop();
      const cfg = _psCfgOf(_0x4093ab.value);
      if (!cfg || cfg.presenceOn === false) return;
      if (!Array.isArray(cfg.psItems) || !cfg.psItems.length) cfg.psItems = _psDefItems().map(_x => ({ text: _x.text, color: _x.color }));
      if (!cfg.psCur) cfg.psCur = _psNextText(cfg);
      const now = Date.now();
      let wait;
      if (!cfg.psNextAt) {
        const _g0 = _psGapFor(cfg, cfg.psCur);
        cfg.psNextAt = now + _psRandGap(_g0.lo, _g0.hi, _g0.bias);
        wait = cfg.psNextAt - now;
      } else if (cfg.psNextAt <= now) {
        wait = 0;
      } else {
        wait = cfg.psNextAt - now;
      }
      const cid = _0x4093ab.value.id;
      _psTimerId = _atTime(() => {
        _psTimerId = null;
        const cc = (_0x490961.value || []).find(_x => _x && _x.id === cid);
        const cf = cc && cc.config && typeof cc.config === "object" ? cc.config : null;
        if (!cf || cf.presenceOn === false) return;
        cf.psCur = _psNextText(cf);
        const _g1 = _psGapFor(cf, cf.psCur);
        cf.psNextAt = Date.now() + _psRandGap(_g1.lo, _g1.hi, _g1.bias);
        _psFlush();
        if (_0x3d1a05.value === "chat" && _0x30990b.value === cid) _psArm();
      }, Math.max(200, wait));
    };
    const _psHuman = (_ms) => {
      const sec = Math.round((_ms || 0) / 1000);
      if (sec < 60) return sec + " 秒";
      if (sec < 3600) return Math.round(sec / 60) + " 分钟";
      return (Math.round(sec / 360) / 10) + " 小时";
    };
    const _psRangeHint = computed(() => {
      const d = _psDraft.value;
      let a = _0x505346(d.min, d.minUnit || "s");
      let b = _0x505346(d.max, d.maxUnit || "s");
      if (!a) a = 1000;
      if (!b) b = 1000;
      if (b < a) { const t = a; a = b; b = t; }
      if (a === b) return _psHuman(a);
      return _psHuman(a) + " ~ " + _psHuman(b);
    });
    const _psOpenPanel = () => {
      const cfg = _psMine();
      if (!cfg) { anAlert("提示", "群聊里没有「对方」的在线状态"); return; }
      _psDraft.value = {
        on: cfg.presenceOn !== false,
        min: Number(cfg.psMin) > 0 ? Number(cfg.psMin) : _psGapDef.min,
        minUnit: Number(cfg.psMin) > 0 ? (cfg.psMinUnit || "s") : _psGapDef.minUnit,
        max: Number(cfg.psMax) > 0 ? Number(cfg.psMax) : _psGapDef.max,
        maxUnit: Number(cfg.psMax) > 0 ? (cfg.psMaxUnit || "h") : _psGapDef.maxUnit,
        bias: isFinite(Number(cfg.psBias)) ? Math.max(0, Math.min(100, Number(cfg.psBias))) : 50
      };
      _psItems.value = _psPool(cfg).map(_x => ({ id: _x.id, text: _x.text, color: _x.color, group: String(_x.group || "") }));
      _psGroups.value = (Array.isArray(cfg.psGroups) ? cfg.psGroups : []).map(_x => ({
        id: String(_x.id || ""), name: String(_x.name || "新分组"),
        min: Number(_x.min) > 0 ? Number(_x.min) : 0, minUnit: _x.minUnit || "m",
        max: Number(_x.max) > 0 ? Number(_x.max) : 0, maxUnit: _x.maxUnit || "h",
        bias: isFinite(Number(_x.bias)) ? Number(_x.bias) : 50
      }));
      _psGroupOpen.value = [""];
      _psGrEditId.value = "";
      _psNewTo.value = "";
      _psSel.value = [];
      _psSearch.value = "";
      _psEditId.value = "";
      _psEditText.value = "";
      _psNew.value = "";
      _psOpen.value = true;
    };
    const _psClose = () => { _psOpen.value = false; };
    const psToggleSel = (_id) => {
      const i = _psSel.value.indexOf(_id);
      if (i >= 0) _psSel.value.splice(i, 1);
      else _psSel.value.push(_id);
    };
    const psSelAll = () => {
      if (psAllSel.value) _psSel.value = [];
      else _psSel.value = _psItems.value.map(_x => _x.id);
    };
    const psDelOne = (_id) => {
      _psItems.value = _psItems.value.filter(_x => _x.id !== _id);
      _psSel.value = _psSel.value.filter(_x => _x !== _id);
      if (_psEditId.value === _id) { _psEditId.value = ""; _psEditText.value = ""; }
    };
    const psDelSel = () => {
      if (!_psSel.value.length) return;
      const kill = _psSel.value.slice();
      _psItems.value = _psItems.value.filter(_x => kill.indexOf(_x.id) < 0);
      _psSel.value = [];
      _psEditId.value = "";
    };
    const psPaint = (_color) => {
      if (!_psSel.value.length) return;
      const kill = _psSel.value.slice();
      _psItems.value.forEach(_x => { if (kill.indexOf(_x.id) >= 0) _x.color = _color; });
    };
    const psCycleColor = (_it) => {
      const order = ["green", "red", "blue", "gray", "orange"];
      const i = order.indexOf(_it.color);
      _it.color = order[(i + 1) % order.length];
    };
    const psEditStart = (_it) => {
      _psEditId.value = _it.id;
      _psEditText.value = _it.text;
    };
    const psEditCancel = () => {
      _psEditId.value = "";
      _psEditText.value = "";
    };
    const psEditSave = () => {
      const id = _psEditId.value;
      if (!id) return;
      const t = String(_psEditText.value || "").trim().slice(0, 24);
      if (!t) { anAlert("提示", "状态不能是空的"); return; }
      if (_psItems.value.some(_x => _x.text === t && _x.id !== id)) { anAlert("提示", "已经有「" + t + "」这条了"); return; }
      const it = _psItems.value.filter(_x => _x.id === id)[0];
      if (it) it.text = t;
      _psEditId.value = "";
      _psEditText.value = "";
    };
    const psAdd = () => {
      const raw = String(_psNew.value || "");
      if (!raw.trim()) return;
      raw.split(/\r?\n/).map(_x => _x.trim()).filter(Boolean).forEach(_t => {
        const t = _t.slice(0, 24);
        if (_psItems.value.some(_x => _x.text === t)) return;
        _psItems.value.push({ id: _psNewId(), text: t, color: _psColorOf(t), group: String(_psNewTo.value || "") });
      });
      _psNew.value = "";
      _psSearch.value = "";
    };
    const psPasteNew = () => {
      pasteIntoText(_t => { _psNew.value = pasteJoin(_psNew.value, _t); });
    };
    const psDedupe = () => {
      const seen = {};
      const out = [];
      _psItems.value.forEach(_x => {
        if (seen[_x.text]) return;
        seen[_x.text] = 1;
        out.push(_x);
      });
      const dup = _psItems.value.length - out.length;
      _psItems.value = out;
      _psSel.value = [];
      _psEditId.value = "";
      _psDedupeMsg.value = dup > 0 ? ("全局去掉了 " + dup + " 条重复") : "全局没有重复的状态";
      anAlert("提示", dup > 0 ? ("去掉了 " + dup + " 条重复的") : "没有重复的状态");
    };
    const psToggleGroup = (_id) => {
      const i = _psGroupOpen.value.indexOf(_id);
      if (i >= 0) {
        _psGroupOpen.value.splice(i, 1);
        /* 收起分组时，把该组的编辑设置面板一起收掉（「默认」组用 __def__ 哨兵） */
        if (_id ? _psGrEditId.value === _id : _psGrEditId.value === "__def__") _psGrEditId.value = "";
      } else {
        _psGroupOpen.value.push(_id);
      }
    };
    const psGrEdit = (_id) => {
      if (!_id) {
        /* 「默认」分组也能编辑：拿默认间隔和默认拉条填进表单 */
        const d = _psDraft.value;
        _psGrDraft.value = {
          name: "默认",
          min: Number(d.min) > 0 ? Number(d.min) : null, minUnit: d.minUnit || "s",
          max: Number(d.max) > 0 ? Number(d.max) : null, maxUnit: d.maxUnit || "h",
          bias: isFinite(Number(d.bias)) ? Number(d.bias) : 50
        };
        if (_psGroupOpen.value.indexOf("") < 0) _psGroupOpen.value.push("");
        _psGrEditId.value = "__def__";
        return;
      }
      const g = _psGroups.value.filter(_x => _x.id === _id)[0];
      if (!g) { return; }
      if (_psGroupOpen.value.indexOf(_id) < 0) _psGroupOpen.value.push(_id);
      _psGrEditId.value = _id;
      _psGrDraft.value = {
        name: String(g.name || ""),
        min: Number(g.min) > 0 ? Number(g.min) : null, minUnit: g.minUnit || "m",
        max: Number(g.max) > 0 ? Number(g.max) : null, maxUnit: g.maxUnit || "h",
        bias: isFinite(Number(g.bias)) ? Number(g.bias) : 50
      };
    };
    const psGrCancel = () => { _psGrEditId.value = ""; };
    const psGrSave = () => {
      const id = _psGrEditId.value;
      if (!id || id === "__def__") {
        /* 「默认」分组：把编辑结果写回默认间隔和默认拉条，立刻生效 */
        const d = _psDraft.value;
        const gd = _psGrDraft.value;
        let lo = parseFloat(gd.min); if (!isFinite(lo) || lo <= 0) lo = Number(d.min) > 0 ? Number(d.min) : _psGapDef.min;
        let hi = parseFloat(gd.max); if (!isFinite(hi) || hi <= 0) hi = Number(d.max) > 0 ? Number(d.max) : _psGapDef.max;
        let lu = gd.minUnit || d.minUnit || "s";
        let hu = gd.maxUnit || d.maxUnit || "h";
        const a = _0x505346(lo, lu), b = _0x505346(hi, hu);
        if (a && b && b < a) { const tv = lo; lo = hi; hi = tv; const tu = lu; lu = hu; hu = tu; }
        d.min = lo; d.minUnit = lu; d.max = hi; d.maxUnit = hu;
        d.bias = isFinite(Number(gd.bias)) ? Math.max(0, Math.min(100, Number(gd.bias))) : 50;
        _psGrEditId.value = "";
        const cfg = _psMine();
        if (cfg) {
          cfg.psMin = lo; cfg.psMinUnit = lu; cfg.psMax = hi; cfg.psMaxUnit = hu;
          cfg.psBias = d.bias;
          const _g = _psGapFor(cfg, String(cfg.psCur || ""));
          cfg.psNextAt = Date.now() + _psRandGap(_g.lo, _g.hi, _g.bias);
          _psFlush();
          _psArm();
        }
        return;
      }
      const g = _psGroups.value.filter(_x => _x.id === id)[0];
      if (!g) { _psGrEditId.value = ""; return; }
      const d = _psGrDraft.value;
      const nm = String(d.name || "").trim().slice(0, 12) || "新分组";
      let lo = parseFloat(d.min); if (!isFinite(lo) || lo <= 0) lo = 0;
      let hi = parseFloat(d.max); if (!isFinite(hi) || hi <= 0) hi = 0;
      let lu = d.minUnit || "m", hu = d.maxUnit || "h";
      if (lo > 0 && hi > 0 && _0x505346(hi, hu) < _0x505346(lo, lu)) {
        const tv = lo; lo = hi; hi = tv;
        const tu = lu; lu = hu; hu = tu;
      }
      g.name = nm; g.min = lo; g.minUnit = lu; g.max = hi; g.maxUnit = hu;
      g.bias = Math.max(0, Math.min(100, Number(d.bias) || 0));
      _psGrEditId.value = "";
      /* 当前状态就在这个组里的话，立刻按新间隔重排下一次 */
      const cfg = _psMine();
      if (cfg) {
        const _g5 = _psGapFor(cfg, String(cfg.psCur || ""));
        if (_g5.gid === id) { cfg.psNextAt = Date.now() + _psRandGap(_g5.lo, _g5.hi, _g5.bias); _psFlush(); }
      }
    };
    const psGrDel = () => {
      const id = _psGrEditId.value;
      if (!id) { return; }
      _psGroups.value = _psGroups.value.filter(_x => _x.id !== id);
      _psItems.value.forEach(_x => { if (String(_x.group || "") === id) { _x.group = ""; } });
      _psGroupOpen.value = _psGroupOpen.value.filter(_x => _x !== id);
      _psGrEditId.value = "";
    };
    const psGrNew = () => {
      const g = { id: "g" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
        name: "新分组", min: 0, minUnit: "m", max: 0, maxUnit: "h", bias: 50 };
      _psGroups.value.push(g);
      if (_psGroupOpen.value.indexOf(g.id) < 0) _psGroupOpen.value.push(g.id);
      _psNewTo.value = g.id;
      psGrEdit(g.id);
    };
    const psMoveTo = (_gid) => {
      if (!_psSel.value.length) { return; }
      const kill = _psSel.value.slice();
      _psItems.value.forEach(_x => { if (kill.indexOf(_x.id) >= 0) { _x.group = String(_gid || ""); } });
      _psSel.value = [];
    };
    const _psSavePanel = () => {
      const c = _0x4093ab.value;
      const cfg = _psMine();
      if (!c || !cfg) return;
      const d = _psDraft.value;
      const clean = _psNorm(_psItems.value.map(_x => ({ text: _x.text, color: _x.color, group: _x.group })));
      if (!clean.length) { anAlert("提示", "状态库至少要留一条"); return; }
      let lo = parseFloat(d.min);
      let hi = parseFloat(d.max);
      if (!isFinite(lo) || lo <= 0) lo = 1;
      if (!isFinite(hi) || hi <= 0) hi = 1;
      let lu = d.minUnit || "s";
      let hu = d.maxUnit || "s";
      let a = _0x505346(lo, lu);
      let b = _0x505346(hi, hu);
      if (!a) a = 1000;
      if (!b) b = 1000;
      if (b < a) {
        const tv = lo; lo = hi; hi = tv;
        const tu = lu; lu = hu; hu = tu;
        const tm = a; a = b; b = tm;
        d.min = lo; d.max = hi; d.minUnit = lu; d.maxUnit = hu;
      }
      cfg.presenceOn = !!d.on;
      cfg.psBias = isFinite(Number(d.bias)) ? Math.max(0, Math.min(100, Number(d.bias))) : 50;
      cfg.psMin = lo;
      cfg.psMinUnit = lu;
      cfg.psMax = hi;
      cfg.psMaxUnit = hu;
      cfg.psGroups = _psGroups.value.map(_x => ({
        id: String(_x.id || ""), name: String(_x.name || "新分组").slice(0, 12),
        min: Number(_x.min) > 0 ? Number(_x.min) : 0, minUnit: _x.minUnit || "m",
        max: Number(_x.max) > 0 ? Number(_x.max) : 0, maxUnit: _x.maxUnit || "h",
        bias: isFinite(Number(_x.bias)) ? Math.max(0, Math.min(100, Number(_x.bias))) : 50
      }));
      cfg.psItems = clean.map(_x => ({ text: _x.text, color: _x.color, group: String(_x.group || "") }));
      if (!clean.some(_x => _x.text === String(cfg.psCur || ""))) {
        cfg.psCur = _psNextText({ psItems: clean, psCur: "" });
      }
      const _g3 = _psGapFor(cfg, String(cfg.psCur || ""));
      cfg.psNextAt = Date.now() + _psRandGap(_g3.lo, _g3.hi, _g3.bias);
      _psFlush();
      _psArm();
      _psOpen.value = false;
      anAlert("提示", "已保存，接下来它会自己随机换");
    };
    // 不按保存也生效：设置一改就写进配置并重新计时，保存键只是帮你确认并关窗
    watch(_psDraft, () => {
      if (!_psOpen.value) { return; }
      const cfg = _psMine();
      if (!cfg) { return; }
      const _dd = _psDraft.value;
      cfg.presenceOn = !!_dd.on;
      cfg.psBias = isFinite(Number(_dd.bias)) ? Math.max(0, Math.min(100, Number(_dd.bias))) : 50;
      let _lo = parseFloat(_dd.min); if (!isFinite(_lo) || _lo <= 0) _lo = 1;
      let _hi = parseFloat(_dd.max); if (!isFinite(_hi) || _hi <= 0) _hi = 1;
      // 两边填反了不落盘，等按保存时才对调，避免打字打到一半存进怪值
      if (_0x505346(_lo, _dd.minUnit || "s") > _0x505346(_hi, _dd.maxUnit || "s")) { return; }
      cfg.psMin = _lo; cfg.psMinUnit = _dd.minUnit || "s";
      cfg.psMax = _hi; cfg.psMaxUnit = _dd.maxUnit || "s";
      if (!String(cfg.psCur || "")) { cfg.psCur = _psNextText(cfg); }
      const _g2 = _psGapFor(cfg, String(cfg.psCur || ""));
      cfg.psNextAt = Date.now() + _psRandGap(_g2.lo, _g2.hi, _g2.bias);
      _psFlush();
      _psArm();
    }, { deep: true });
    /* 分组和状态条目改了也立刻写进配置：挪组、加减状态、改组间隔马上生效 */
    watch([_psItems, _psGroups], () => {
      if (!_psOpen.value) { return; }
      const cfg = _psMine();
      if (!cfg) { return; }
      const _gB = _psGapFor(cfg, String(cfg.psCur || ""));
      const clean = _psNorm(_psItems.value.map(_x => ({ text: _x.text, color: _x.color, group: _x.group })));
      if (!clean.length) { return; }
      cfg.psItems = clean.map(_x => ({ text: _x.text, color: _x.color, group: String(_x.group || "") }));
      cfg.psGroups = _psGroups.value.map(_x => ({
        id: String(_x.id || ""), name: String(_x.name || "新分组").slice(0, 12),
        min: Number(_x.min) > 0 ? Number(_x.min) : 0, minUnit: _x.minUnit || "m",
        max: Number(_x.max) > 0 ? Number(_x.max) : 0, maxUnit: _x.maxUnit || "h",
        bias: isFinite(Number(_x.bias)) ? Math.max(0, Math.min(100, Number(_x.bias))) : 50
      }));
      if (!clean.some(_x => _x.text === String(cfg.psCur || ""))) {
        cfg.psCur = _psNextText(cfg);
      }
      const _gA = _psGapFor(cfg, String(cfg.psCur || ""));
      if (_gA.lo !== _gB.lo || _gA.hi !== _gB.hi || _gA.bias !== _gB.bias) {
        cfg.psNextAt = Date.now() + _psRandGap(_gA.lo, _gA.hi, _gA.bias);
      }
      _psFlush();
    }, { deep: true });
    const _psPickFile = () => { try { if (_psFileEl.value) _psFileEl.value.click(); } catch (e) {} };
    /* 纯文本导入格式：「分组名:状态」每行 /「#分组名」分段 / 纯文本追加 */
    const _psParseLines = (_txt) => {
      const out = [];
      let cur = "";
      String(_txt || "").split(/\r?\n/).forEach(_ln => {
        const s = String(_ln || "").trim();
        if (!s) return;
        const hm = s.match(/^#\s*(.+?)\s*$/);
        if (hm) { cur = hm[1].slice(0, 12); return; }
        const cm = s.match(/^(.{1,12}?)[:：]\s*(.+)$/);
        if (cm) { out.push({ text: cm[2].trim(), gname: cm[1].trim() }); return; }
        out.push({ text: s, gname: cur });
      });
      return out;
    };
    const _psImportFile = (_e) => {
      const f = _e && _e.target && _e.target.files && _e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        let arr = [];
        const txt = String(rd.result || "");
        let jparsed = false;
        try {
          const j = JSON.parse(txt);
          jparsed = true;
          if (j && Array.isArray(j.items)) {
            arr = j.items;
            /* 带分组信息的备份：把没有的分组补进来（已有的不动） */
            if (Array.isArray(j.groups)) {
              const _have = {};
              _psGroups.value.forEach(_x => { _have[_x.id] = 1; });
              j.groups.forEach(_x => {
                if (!_x || !_x.id || _have[_x.id]) { return; }
                _psGroups.value.push({
                  id: String(_x.id).slice(0, 40), name: String(_x.name || "新分组").slice(0, 12),
                  min: Number(_x.min) > 0 ? Number(_x.min) : 0, minUnit: _x.minUnit || "m",
                  max: Number(_x.max) > 0 ? Number(_x.max) : 0, maxUnit: _x.maxUnit || "h",
                  bias: isFinite(Number(_x.bias)) ? Math.max(0, Math.min(100, Number(_x.bias))) : 50
                });
              });
            }
          }
          else if (Array.isArray(j)) arr = j;
        } catch (err) {}
        const got = jparsed ? _psNorm(arr) : [];
        const rows = jparsed ? [] : _psParseLines(txt);
        if (!got.length && !rows.length) { anAlert("提示", "这个文件里没读到状态"); try { _e.target.value = ""; } catch (err) {} return; }
        let add = 0;
        got.forEach(_x => {
          if (_psItems.value.some(_y => _y.text === _x.text)) return;
          const _gid = String(_x.group || "");
          const _okg = _gid && _psGroups.value.some(_y => _y.id === _gid) ? _gid : "";
          _psItems.value.push({ id: _psNewId(), text: _x.text, color: _x.color, group: _okg });
          add++;
        });
        rows.forEach(_r => {
          const t = String(_r.text || "").trim().slice(0, 24);
          if (!t || _psItems.value.some(_y => _y.text === t)) return;
          let gid = "";
          if (_r.gname) {
            const _eg = _psGroups.value.filter(_y => _y.name === _r.gname)[0];
            if (_eg) { gid = _eg.id; }
            else {
              gid = "g" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) + String(_psGroups.value.length);
              _psGroups.value.push({ id: gid, name: _r.gname.slice(0, 12), min: 0, minUnit: "m", max: 0, maxUnit: "h", bias: 50 });
            }
          }
          _psItems.value.push({ id: _psNewId(), text: t, color: _psColorOf(t), group: gid });
          add++;
        });
        anAlert("提示", "导入 " + add + " 条，点保存后生效");
        try { _e.target.value = ""; } catch (err) {}
      };
      rd.readAsText(f, "utf-8");
    };
    const _psExport = (_kind) => {
      const c = _0x4093ab.value;
      const cfg = _psCfgOf(c);
      if (!c || !cfg) return;
      const list = _psItems.value.length ? _psItems.value : _psPool(cfg);
      const nm = "在线状态库_" + String(c.name || "").replace(/[\\/:*?"<>|]/g, "");
      if (_kind === "json") {
        const items = list.map(_x => ({ text: _x.text, color: _x.color, group: String(_x.group || "") }));
        const groups = (Array.isArray(cfg.psGroups) ? cfg.psGroups : []).map(_x => ({
          id: _x.id, name: _x.name,
          min: Number(_x.min) > 0 ? Number(_x.min) : 0, minUnit: _x.minUnit || "m",
          max: Number(_x.max) > 0 ? Number(_x.max) : 0, maxUnit: _x.maxUnit || "h",
          bias: isFinite(Number(_x.bias)) ? Number(_x.bias) : 50
        }));
        _saveTextFile(JSON.stringify({ kind: "an_presence", ver: 3, name: c.name || "", groups, items }, null, 2), _anFn(nm, "json"), "在线状态库导出", "application/json");
      } else {
        _saveTextFile(list.map(_x => _x.text).join("\n"), _anFn(nm, "txt"), "在线状态库导出", "text/plain");
      }
    };
    /* ── 当前分组操作（与字卡库同款） ── */
    const _psDedupeMsg = ref("");
    const _psGrpFileEl = ref(null);
    const _psCurGrpName = computed(() => {
      const gid = String(_psNewTo.value || "");
      if (!gid) return "默认";
      const g = _psGroups.value.filter(_x => String(_x.id) === gid)[0];
      return g ? String(g.name || "分组") : "分组";
    });
    const _psCurGrpN = computed(() => {
      const gid = String(_psNewTo.value || "");
      return _psItems.value.filter(_x => String(_x.group || "") === gid).length;
    });
    const _psExportCurGrp = () => {
      const c = _0x4093ab.value;
      const cfg = _psCfgOf(c);
      if (!c || !cfg) return;
      const gid = String(_psNewTo.value || "");
      const g = _psGroups.value.filter(_x => String(_x.id) === gid)[0] || null;
      const items = _psItems.value.filter(_x => String(_x.group || "") === gid)
        .map(_x => ({ text: _x.text, color: _x.color, group: String(_x.group || "") }));
      if (!items.length) { anAlert("提示", "这个分组还没有状态"); return; }
      const gn = gid ? String((g && g.name) || "分组") : "默认分组";
      const nm = "在线状态_" + gn + "_" + String(c.name || "").replace(/[\\/:*?"<>|]/g, "");
      const groups = g ? [{
        id: g.id, name: g.name,
        min: Number(g.min) > 0 ? Number(g.min) : 0, minUnit: g.minUnit || "m",
        max: Number(g.max) > 0 ? Number(g.max) : 0, maxUnit: g.maxUnit || "h",
        bias: isFinite(Number(g.bias)) ? Number(g.bias) : 50
      }] : [];
      _saveTextFile(JSON.stringify({ kind: "an_presence", ver: 3, name: c.name || "", groups, items }, null, 2), _anFn(nm, "json"), "在线状态导出", "application/json");
    };
    const _psImportGrpFile = (_e) => {
      const f = _e && _e.target && _e.target.files && _e.target.files[0];
      if (!f) return;
      const gid = String(_psNewTo.value || "");
      const rd = new FileReader();
      rd.onload = () => {
        const txt = String(rd.result || "");
        let texts = [];
        try {
          const j = JSON.parse(txt);
          if (j && Array.isArray(j.items)) texts = j.items.map(_x => String(_x && _x.text || ""));
          else if (Array.isArray(j)) texts = j.map(_x => (typeof _x === "string" ? _x : String(_x && _x.text || "")));
        } catch (err) {}
        if (!texts.length) texts = txt.split(/\r?\n/);
        let add = 0;
        texts.forEach(_s => {
          const t = String(_s || "").trim().slice(0, 24);
          if (!t || _psItems.value.some(_y => _y.text === t)) return;
          _psItems.value.push({ id: _psNewId(), text: t, color: _psColorOf(t), group: gid });
          add++;
        });
        const gn = gid ? (String((_psGroups.value.filter(_y => String(_y.id) === gid)[0] || {}).name || "分组")) : "默认";
        anAlert("提示", add ? ("导入 " + add + " 条到「" + gn + "」") : "没有读到能导入的新状态");
        try { _e.target.value = ""; } catch (err) {}
      };
      rd.readAsText(f, "utf-8");
    };
    const _psDedupeCur = () => {
      const gid = String(_psNewTo.value || "");
      const seen = {};
      let dup = 0;
      _psItems.value = _psItems.value.filter(_x => {
        if (String(_x.group || "") !== gid) return true;
        if (seen[_x.text]) { dup++; return false; }
        seen[_x.text] = 1;
        return true;
      });
      _psSel.value = [];
      _psEditId.value = "";
      const gn = gid ? (String((_psGroups.value.filter(_y => String(_y.id) === gid)[0] || {}).name || "分组")) : "默认";
      _psDedupeMsg.value = dup > 0 ? ("「" + gn + "」去掉了 " + dup + " 条重复") : ("「" + gn + "」没有重复的状态");
    };
    const _psDelCurGrp = () => {
      const gid = String(_psNewTo.value || "");
      if (!gid) { anAlert("提示", "默认分组不能删除"); return; }
      const g = _psGroups.value.filter(_x => String(_x.id) === gid)[0];
      if (!g) return;
      let moved = 0;
      _psItems.value.forEach(_x => { if (String(_x.group || "") === gid) { _x.group = ""; moved++; } });
      _psGroups.value = _psGroups.value.filter(_x => String(_x.id) !== gid);
      _psGroupOpen.value = _psGroupOpen.value.filter(_x => _x !== gid);
      if (_psGrEditId.value === gid) _psGrEditId.value = "";
      _psNewTo.value = "";
      anAlert("提示", "分组已删除" + (moved ? ("，里面 " + moved + " 条状态挪到了默认") : ""));
    };
    const psApi = {
      psLabel: _psLabel,
      psCls: _psCls,
      psFileEl: _psFileEl,
      psOpen: _psOpen,
      psDraft: _psDraft,
      psDefIvText: _psDefIvText,
      psUnits: psUnits,
      psRangeHint: _psRangeHint,
      psColors: psColors,
      psColorHex: _psColorHex,
      psShown: psShown,
      psItems: _psItems,
      psItemCount: psItemCount,
      psSel: _psSel,
      psAllSel: psAllSel,
      psSearch: _psSearch,
      psEditId: _psEditId,
      psEditText: _psEditText,
      psNew: _psNew,
      psGroups: _psGroups,
      psGroupView: psGroupView,
      psGroupOpen: _psGroupOpen,
      psToggleGroup: psToggleGroup,
      psGrEditId: _psGrEditId,
      psGrDraft: _psGrDraft,
      psGrEdit: psGrEdit,
      psGrSave: psGrSave,
      psGrCancel: psGrCancel,
      psGrDel: psGrDel,
      psGrNew: psGrNew,
      psGrBiasText: psGrBiasText,
      psNewTo: _psNewTo,
      psMoveTo: psMoveTo,
      psGapFor: _psGapFor,
      psRandGap: _psRandGap,
      psOpenPanel: _psOpenPanel,
      psClose: _psClose,
      psSelAll: psSelAll,
      psToggleSel: psToggleSel,
      psDelOne: psDelOne,
      psDelSel: psDelSel,
      psPaint: psPaint,
      psCycleColor: psCycleColor,
      psEditStart: psEditStart,
      psEditSave: psEditSave,
      psEditCancel: psEditCancel,
      psAdd: psAdd,
      psPasteNew: psPasteNew,
      psDedupe: psDedupe,
      psSavePanel: _psSavePanel,
      psPickFile: _psPickFile,
      psImportFile: _psImportFile,
      psExportJson: () => _psExport("json"),
      psExportTxt: () => _psExport("txt"),
      psGrpFileEl: _psGrpFileEl,
      psDedupeMsg: _psDedupeMsg,
      psCurGrpName: _psCurGrpName,
      psCurGrpN: _psCurGrpN,
      psExportCurGrp: _psExportCurGrp,
      psImportGrpFile: _psImportGrpFile,
      psDedupeCur: _psDedupeCur,
      psDelCurGrp: _psDelCurGrp
    };
    watch(() => [_0x3d1a05.value, _0x30990b.value], () => {
      if (_0x3d1a05.value === "chat") {
        _psArm();
      } else {
        _psStop();
      }
    }, { flush: "post" });
    // ── iOS 后台适配：离开前同步记录「当前会话 / 滚动位置 / 输入框内容」──
    //    iOS 经常在后台直接回收页面，靠这段状态，重新打开能回到原来的聊天位置。
    const _anSaveUiState = () => {
      try {
        /* v1.0.186 只有「录屏 / 选文件 / 选视频」这类操作期间才记一份会话级页面位置。
           放在 sessionStorage：冷启动的新会话不带它，平时打开应用落在哪一页完全不变。 */
        try {
          if (_anMediaGuardOn()) {
            const _mv = String(_0x3d1a05.value || "");
            const _mt = String(_0x57b939.value || "");
            if (_mv && _mv !== "tabs" && _mv !== "chat") {
              sessionStorage.setItem("an_soft_view", JSON.stringify({ view: _mv, tab: _mt, at: Date.now() }));
            }
          }
        } catch (e) {}
        if (_0x3d1a05.value !== "chat" || !_0x30990b.value) {
          localStorage.removeItem("an_ui_state");
          return;
        }
        const _sc = document.getElementById("wx-scroll");
        const _fromBottom = _sc ? Math.max(0, Math.round(_sc.scrollHeight - _sc.scrollTop - _sc.clientHeight)) : 0;
        localStorage.setItem("an_ui_state", JSON.stringify({
          v: 1,
          at: Date.now(),
          chatId: String(_0x30990b.value),
          scroll: _fromBottom,
          draft: String(_0x2bcd8d.value || "").slice(0, 4000)
        }));
      } catch (e) {}
    };
    const _anSaveAll = () => { try { _anSaveUiState(); } catch (e) {} try { _0x2d4a92(); } catch (e) {} };
    window.addEventListener("beforeunload", _anSaveAll);
    window.addEventListener("pagehide", _anSaveAll);
    document.addEventListener("freeze", _anSaveAll);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        _anSaveAll();
      } else {
        // 从后台回来：定时器可能被系统清掉了，重新武装一次，状态条就不会「停」也不会丢
        try { _psArm(); } catch (e) {}
      }
    });
    // 存盘判定用的「轻量投影」：会话 / 群聊除聊天记录以外的字段照旧深度监听，
    // 聊天记录只保留「总条数 + 最后 30 条」（已读、撤回、删除基本都发生在尾部）。
    // 这样存盘时机与以前完全一致，但几万条历史不会再在每次改动时被整体遍历一遍。
    const _0x2c8d17 = _0x9a1b3c => {
      const _src = _0x9a1b3c.value;
      if (!Array.isArray(_src)) {
        return [];
      }
      return _src.map(_0x1a7b5e => {
        const _0x3f8c42 = {};
        for (const _0x4d2a91 in _0x1a7b5e) {
          if (_0x4d2a91 !== "messages") {
            _0x3f8c42[_0x4d2a91] = _0x1a7b5e[_0x4d2a91];
          }
        }
        const _0x5e91c5 = Array.isArray(_0x1a7b5e.messages) ? _0x1a7b5e.messages : [];
        _0x3f8c42.messages = {
          n: _0x5e91c5.length,
          tail: _0x5e91c5.slice(-30)
        };
        return _0x3f8c42;
      });
    };
    watch([() => _0x2c8d17(_0x490961), () => _0x2c8d17(_0x12a8cd), _0x2414f4], _0x3104df, {
      deep: true
    });
    watch(_0x2c9b17, _0x3104df);
    watch(_0x54c472, () => {
      _chatMemesDirty = true;   // 表情包真的变了，下一次保存才写它
      _0x3104df();
    }, { deep: true });
    onMounted(() => {
      // 强制拉取最新：刷新后回到「我」页面，并明确弹一句「已拉取最新版本」
      // 原来这里用的是页面内浮层提示，但那个浮层早就整体移除了、页面上没有任何地方显示，
      // 用户刷新完看不到任何反馈，会以为「点了没反应」——改成应用内弹窗，明确告诉他成功了
      try {
        const _flp = new URLSearchParams(location.search);
        let _forceJust = false;
        try { _forceJust = sessionStorage.getItem('an_force_refresh') === '1'; } catch (_e0) {}
        if (_flp.get('force_refresh') === '1' || _forceJust) {
          try { sessionStorage.removeItem('an_force_refresh'); } catch (_e0) {}
          _0x57b939.value = 'me';
          _0x3d1a05.value = 'tabs';
          setTimeout(() => {
            try { anAlert('已拉取最新版本', '页面已经重新加载到最新代码，数据都在。'); } catch (_e1) {}
          }, 600);
          if (_flp.get('force_refresh') === '1') {
            const _u = new URL(location.href);
            _u.searchParams.delete('force_refresh');
            _u.searchParams.delete('_t');
            history.replaceState({}, '', _u.toString());
          }
        }
      } catch (e) {}

      // 更新后首次打开：自动弹出更新日志（可上下滑动），数据加载完成后触发；
      // 这里是兜底，防止数据加载异常导致弹窗始终不出现
      setTimeout(_checkFirstRun, 2500);

      _0x2ecf89.value = false;

      // 开屏视频逻辑：独立异步，不阻塞数据加载与 UI
      const _0x91a2c0 = async () => {
        try {
          const _0x56c2fd = await _anDeadline(_0x2204dd(), 4000, "");
          if (_0x56c2fd) {
            _0x56ab14.value = _0x56c2fd;
            _0x25f32e();
          } else {
            // 没设置自己的开屏视频 → 直接播默认开屏动画
            _dimStart();
          }
        } catch (_0x2b8b17) {
          _dimStart();
        }
      };

      // 业务数据加载：逐个 key 异步读取，读完再刷新界面
      const _0x7c33b6 = async () => {
        try {
          await _anDeadline(Promise.resolve(_appDbReady).then(() => true, () => true), 6000, true);
        } catch (_0x138ec0) {
          console.warn("[init] 数据库初始化异常：", _0x138ec0);
        }
        if (window._appIDB && window._appIDB.isLoadFailed && window._appIDB.isLoadFailed()) {
          console.warn("[init] 本次数据加载失败，已进入保护模式（不自动保存，防止覆盖真实数据）");
        }
        try {
          const _0x16c5cf = window._anDM;
          const _0x1e6bc1 = await _0x16c5cf.getAsync("contacts");
          if (_0x1e6bc1) {
            _0x490961.value = _0x1e6bc1;
            _0x490961.value.forEach(_0x469f1c => {
              if (_0x469f1c.balance === undefined) {
                _0x469f1c.balance = 9999.9;
              }
              if (_0x469f1c.config.callNoAnswerRate === undefined) {
                _0x469f1c.config.callNoAnswerRate = 20;
              }
              if (!_0x469f1c.messages) {
                _0x469f1c.messages = [];
              }
              // v1.0.155 历史未接来电记录统一成「未接来电」文本气泡（原来显示「XX 没有接听（可能在忙）」）
              (_0x469f1c.messages || []).forEach(_0x2c1a77 => {
                if (_0x2c1a77 && _0x2c1a77.kind === "call" && _0x2c1a77.callStatus === "missed") {
                  _0x2c1a77.kind = "text";
                  _0x2c1a77.body = "未接来电";
                  _0x2c1a77.missed = true;
                  _0x2c1a77.callKind = _0x2c1a77.callKind === "video" ? "video" : "voice";
                }
              });
              if (!_0x469f1c.groups) {
                _0x469f1c.groups = DEFAULT_GROUPS();
              }
              if (!_0x469f1c.config) {
                _0x469f1c.config = DEFAULT_CFG();
              }
              if (_0x469f1c.wallpaper === undefined) {
                _0x469f1c.wallpaper = "";
              }
              if (!_0x469f1c.config.pokeCards) {
                _0x469f1c.config.pokeCards = [];
              }
              if (!_0x469f1c.config.userPokeCards) {
                _0x469f1c.config.userPokeCards = [];
              }
              if (_0x469f1c.config.pokeEnabled === undefined) {
                _0x469f1c.config.pokeEnabled = false;
              }
              if (_0x469f1c.config.pokeRate === undefined) {
                _0x469f1c.config.pokeRate = 30;
              }
              if (!_0x469f1c.config.groupPokeToUserCards) {
                _0x469f1c.config.groupPokeToUserCards = [];
              }
              if (!_0x469f1c.config.groupPokeMemberCards) {
                _0x469f1c.config.groupPokeMemberCards = [];
              }
              if (_0x469f1c.config.groupPokeEnabled === undefined) {
                _0x469f1c.config.groupPokeEnabled = false;
              }
              if (_0x469f1c.config.groupPokeRate === undefined) {
                _0x469f1c.config.groupPokeRate = 30;
              }
              if (_0x469f1c.config.groupPokeMemberRate === undefined) {
                _0x469f1c.config.groupPokeMemberRate = 20;
              }
              if (_0x469f1c.config.memeRatio === undefined) {
                _0x469f1c.config.memeRatio = 30;
              }
              if (_0x469f1c.config.cardRatio === undefined) {
                _0x469f1c.config.cardRatio = 70;
              }
              if (_0x469f1c.config.hbRemarkLinkCards === undefined) {
                _0x469f1c.config.hbRemarkLinkCards = false;
              }
              if (_0x469f1c.config.hbRemarkCardRate === undefined) {
                _0x469f1c.config.hbRemarkCardRate = 50;
              }
              if (_0x469f1c.config.hbRemarkPubRate === undefined) {
                _0x469f1c.config.hbRemarkPubRate = 50;
              }
              if (_0x469f1c.config.hbRemarkMemRate === undefined) {
                _0x469f1c.config.hbRemarkMemRate = 30;
              }
              if (!_0x469f1c.config.contactMemes) {
                _0x469f1c.config.contactMemes = [];
              }
              if (_0x469f1c.config.memeBuiltinRatio == null) {
                _0x469f1c.config.memeBuiltinRatio = 50;
              }
              if (_0x469f1c.config.combineCards === undefined) {
                _0x469f1c.config.combineCards = false;
              }
              if (_0x469f1c.config.combineCardsRate === undefined) {
                _0x469f1c.config.combineCardsRate = 50;
              }
              if (_0x469f1c.config.combineCardsMin === undefined) {
                _0x469f1c.config.combineCardsMin = 2;
              }
              if (_0x469f1c.config.combineCardsMax === undefined) {
                _0x469f1c.config.combineCardsMax = 4;
              }
              // 统一兜底：缺失项一律用 DEFAULT_CFG 补齐。
              // 否则 _pct / _0x523508 的 undefined 回退值会静默改变实际概率
              // （实测群撤回缺键时会按 20% 执行，用户设的个位数形同虚设）。
              const _0xdefCfg0 = DEFAULT_CFG();
              Object.keys(_0xdefCfg0).forEach(_0x1a7f3d => {
                if (_0x469f1c.config[_0x1a7f3d] === undefined) {
                  _0x469f1c.config[_0x1a7f3d] = _0xdefCfg0[_0x1a7f3d];
                }
              });
              try { _anFixCardGroups(_0x469f1c); } catch (e) {}
            });
          }
          const _0x135304 = await _0x16c5cf.getAsync("groups");
          if (_0x135304) {
            _0x12a8cd.value = _0x135304;
            _0x12a8cd.value.forEach(_0x550372 => {
              if (_0x550372.wallpaper === undefined) {
                _0x550372.wallpaper = "";
              }
              if (!_0x550372.memberIds) {
                _0x550372.memberIds = [];
              }
              // 群聊同样补齐 config 默认值（老群缺 groupRecallRate 时会回退成 20%）
              if (!_0x550372.config) {
                _0x550372.config = DEFAULT_CFG();
              } else {
                const _0xdefCfg1 = DEFAULT_CFG();
                Object.keys(_0xdefCfg1).forEach(_0x3e0b6a => {
                  if (_0x550372.config[_0x3e0b6a] === undefined) {
                    _0x550372.config[_0x3e0b6a] = _0xdefCfg1[_0x3e0b6a];
                  }
                });
              }
            });
          }
          const _0x410447 = await _0x16c5cf.getAsync("myProfile");
          if (_0x410447) {
            Object.assign(_0x2c9b17, _0x410447);
          }
          // 头像丢失修复③：加载完资料后，如果头像还是空的，从救命备份里补回来
          _myFaceBackupRestore();
          const _0x264dc4 = await _0x16c5cf.getAsync("globalConfig");
          if (_0x264dc4) {
            Object.assign(_0x2414f4, _0x264dc4);
            try { if (!Array.isArray(_0x2414f4.deletedBuiltinMine)) _0x2414f4.deletedBuiltinMine = []; } catch (_e) {}
          }
          const _0x4f5201 = await _0x16c5cf.getAsync("myMemes");
          if (_0x4f5201) {
            // 兼容老写法：库里万一还存着旧格式（字符串数组/别的字段名），读出来时统一规范化
            _0x54c472.value = Array.isArray(_0x4f5201) ? _memeNormList(_0x4f5201) : _0x4f5201;
          }
        } catch (_0x30d43b) {
          console.warn("[load] 数据加载失败:", _0x30d43b);
        }
        // 启动加载结束：解除备份保护，并做一次「迟到补修」——
        // 某些机型数据加载比预期慢，2.5 秒后再查一次头像，兜住慢加载导致的空头像
        _anBootDone = true;
        _myFaceBackupRestore();
        setTimeout(_myFaceBackupRestore, 2500);
        // ── iOS 后台被系统回收后重新打开：回到离开前的会话 / 滚动位置 / 输入内容 ──
        //    只在 30 分钟内有效，且必须是已同意条款的正常使用状态；导入后的刷新不恢复。
        try {
          const _skipUiRestore = (() => { try { return !!sessionStorage.getItem("an_import_reload"); } catch (e) { return false; } })();
          if (!_skipUiRestore) {
            setTimeout(() => {
              try {
                if (!termsAccepted.value) { return; }
                /* v1.0.186 只有录屏 / 选文件 / 选视频被中断后的重载才回到刚才那一页；
                   平时冷启动没有这个会话标记，落点与以前完全一致。 */
                try {
                  const _soft = JSON.parse(sessionStorage.getItem("an_soft_view") || "null");
                  if (_soft) {
                    sessionStorage.removeItem("an_soft_view");
                    if (_soft.view && _soft.at && Date.now() - Number(_soft.at) < 3 * 60 * 1000) {
                      if (String(_soft.view) === "couple" && _cplIsA2x()) { try { _cplLoad(); } catch (e2) {} }
                      _0x3d1a05.value = _soft.view;
                      if (_soft.tab) _0x57b939.value = _soft.tab;
                      return;
                    }
                  }
                } catch (e) {}
                const _raw = localStorage.getItem("an_ui_state");
                if (!_raw) { return; }
                const _s = JSON.parse(_raw);
                if (!_s || _s.v !== 1 || !_s.chatId) { localStorage.removeItem("an_ui_state"); return; }
                if (!_s.at || Date.now() - Number(_s.at) > 30 * 60 * 1000) { localStorage.removeItem("an_ui_state"); return; }
                const _target = [..._0x490961.value, ..._0x12a8cd.value].find(_x => _x && String(_x.id) === String(_s.chatId) && !_x.deleted && !_x.sessionDeleted);
                if (!_target) { localStorage.removeItem("an_ui_state"); return; }
                _0x15b9ee(String(_s.chatId));
                if (_s.draft) {
                  nextTick(() => { try { _setDraftText(String(_s.draft).slice(0, 4000)); } catch (e) {} });
                }
                // 等「贴底」逻辑跑完（约 700ms）再恢复滚动位置，避免被自动拉回最底部
                setTimeout(() => {
                  try {
                    const _sc = document.getElementById("wx-scroll");
                    if (_sc) {
                      const _ofs = Math.max(0, Number(_s.scroll) || 0);
                      _sc.scrollTop = Math.max(0, _sc.scrollHeight - _sc.clientHeight - _ofs);
                    }
                  } catch (e) {}
                }, 950);
              } catch (e) {}
            }, 500);
          }
        } catch (e) {}
        // 根治「发照片闪退」：聊天记录里只存图片编号，滑到那条消息时再按编号取图。
        try { _chatImgTrimIdle(); } catch (e) {}
        _0x490961.value.forEach(_0x5b4e53 => _0xada4b8(_0x5b4e53));
        _0x12a8cd.value.forEach(_0x5b4e53 => _0xada4b8(_0x5b4e53));
        _0x490961.value.forEach(_0x387828 => _0x2a7d64(_0x387828));
        if (_0x4a1026.peerEnabled) {
          _0x4311fe();
        }
        _0x540b4e();
        setInterval(_0x540b4e, 60000);
        await _0x5dbe66();
        // 「主动发消息」调度只需要知道每个会话的设置，跟聊天记录本身无关。
        // 这里只盯 id / 删除标记 / 配置，改动照样能立刻感知，但不会因为记录多就被整体遍历一遍。
        const _0x3ba0c7 = _0x7c41d9 => _0x7c41d9.value.map(_0x2f0b6a => _0x2f0b6a && {
          id: _0x2f0b6a.id,
          sessionDeleted: _0x2f0b6a.sessionDeleted === true,
          config: _0x2f0b6a.config
        });
        watch(() => _0x3ba0c7(_0x490961), () => _0x490961.value.forEach(_0x939158 => _0xada4b8(_0x939158)), {
          deep: true
        });
        watch(() => _0x3ba0c7(_0x12a8cd), () => _0x12a8cd.value.forEach(_0x939158 => _0xada4b8(_0x939158)), {
          deep: true
        });
        try {
          sessionStorage.removeItem("an_import_reload");
        } catch (_0x1666ef) {}
        const _0x461364 = () => {
          if (_0x586cd2.value) {
            _setDraftText(_0x2bcd8d.value);
            _0x586cd2.value.addEventListener("input", function () {
              this.style.height = "auto";
              this.style.height = Math.min(this.scrollHeight, 120) + "px";
            });
          }
        };
        watch(() => _0x3d1a05.value, _0xd9d1fc => {
          if (_0xd9d1fc === "chat") {
            nextTick(_0x461364);
          }
        }, {
          immediate: true
        });
        // ── 崩溃 / 被系统回收后的记录找回 ──
        //    场景：苹果手机上聊着聊着，页面被系统回收后重载了一下（表现为「灰屏一下」）。
        //    如果那一下正好卡在保存的间隙里，重载后读到的会话就是空的。
        //    这里用轻量快照把「完全读成空」的会话补回来 —— 只在读成空时才补，
        //    绝不覆盖或新增任何已有内容（清空聊天记录 / 删除会话都会同时清掉快照，不会被复活）。
        try {
          const _rawSnap = localStorage.getItem("an_msnap");
          if (_rawSnap) {
            const _snap = JSON.parse(_rawSnap);
            const _snapChats = (_snap && _snap.chats) || {};
            let _restored = 0;
            const _heal = _arr => {
              if (!Array.isArray(_arr)) { return; }
              _arr.forEach(_c => {
                if (!_c || !_c.id || _c.sessionDeleted === true) { return; }
                const _s = _snapChats[_c.id];
                if (!_s) { return; }
                const _cur = Array.isArray(_c.messages) ? _c.messages : [];
                if (_cur.length === 0 && Array.isArray(_s.m) && _s.m.length) {
                  _c.messages = _s.m;
                  _restored += _s.m.length;
                }
                if (!_c.draft && _s.d) { _c.draft = String(_s.d); }
              });
            };
            _heal(_0x490961.value);
            _heal(_0x12a8cd.value);
            if (_restored > 0) {
              console.warn("[recover] 已从本地快照找回 " + _restored + " 条聊天记录");
              try { _0x502407(); } catch (e) {}
            }
          }
        } catch (_0x5af001) {}
        // 数据加载完成后再判断首次打开弹窗（此时才能准确判断是否无数据）
        setTimeout(_checkFirstRun, 300);
        // 夜间模式以全局配置为准（localStorage 镜像只用于首帧），加载完成后同步并落一次样式
        try {
          const _fromCfg = _0x2414f4.nightMode === true;
          const _fromLs = localStorage.getItem(NIGHT_MODE_KEY) === "1";
          nightMode.value = _fromCfg || _fromLs;
          _applyNightMode();
        } catch (e) {}
        // 字体样式：以全局配置为准；老存档没有就沿用镜像值并写回
        try {
          if (_0x2414f4.msgFont >= 1 && _0x2414f4.msgFont <= 6) {
            msgFont.value = _0x2414f4.msgFont;
          } else {
            _0x2414f4.msgFont = msgFont.value;
          }
          localStorage.setItem(MSG_FONT_KEY, String(msgFont.value));
        } catch (e) {}
        // 随机抽取增强自检：老存档没有这一项 → 自动打开；明确关过（镜像里是 0）就尊重
        try {
          const _g = _0x2414f4;
          if (typeof _g.randBoost !== "boolean") {
            _g.randBoost = localStorage.getItem(RAND_BOOST_KEY) === "0" ? false : true;
          }
          randBoostOn.value = _g.randBoost !== false;
          randCheckedAt.value = Date.now();
        } catch (e) {}
        // 私聊状态自检：老档缺字段自动补齐，保证状态条不管什么时候打开都在
        try {
          (_0x490961.value || []).forEach(_pc0 => {
            if (!_pc0 || _pc0.isGroup) { return; }
            if (!_pc0.config || typeof _pc0.config !== "object") { _pc0.config = {}; }
            const _pc = _pc0.config;
            if (!Array.isArray(_pc.psItems) || !_pc.psItems.length) { _pc.psItems = _psDefItems().map(_x => ({ text: _x.text, color: _x.color })); }
            // 老档正在拉黑对方但没有时间窗：从现在起补一个窗口，之后 TA 的消息照常标红（老消息不误标）
            if (!Array.isArray(_pc.userBlockWindows)) { _pc.userBlockWindows = []; }
            if (_pc.userBlocked === true && !_pc.userBlockWindows.length) { _pc.userBlockWindows.push({ ts: Date.now(), until: 0 }); }
            if (!String(_pc.psCur || "")) { _pc.psCur = _psNextText(_pc); }
            if (!(Number(_pc.psMin) > 0)) { _pc.psMin = _psGapDef.min; _pc.psMinUnit = _psGapDef.minUnit; }
            if (!(Number(_pc.psMax) > 0)) { _pc.psMax = _psGapDef.max; _pc.psMaxUnit = _psGapDef.maxUnit; }
            if (!(_pc.psNextAt > 0)) { const _g4 = _psGapFor(_pc, _pc.psCur); _pc.psNextAt = Date.now() + _psRandGap(_g4.lo, _g4.hi, _g4.bias); }
          });
          _psFlush();
        } catch (e) {}
        try { _callRestoreAlive(); } catch (e) {}
      };

      // 两者并行启动，互不阻塞
      _0x91a2c0();
      _0x7c33b6();
      /* v1.0.196 开机总看门狗：iQOO 等机型上开屏动画结束后白屏进不去时，
         12 秒强推一次、18 秒还没进就直接回主页。只在还停在开屏页时生效。 */
      try {
        setTimeout(() => {
          try {
            const _ph = _0x3e1c3b.value;
            if (_ph === "splash") { _0x652831(); }
            else if (_ph === "dim") { dimFinish(); }
          } catch (e) {}
        }, 12000);
        setTimeout(() => {
          try {
            const _ph = _0x3e1c3b.value;
            if (_ph === "splash" || _ph === "dim") { _dimGoApp(); }
          } catch (e) {}
        }, 18000);
      } catch (e) {}
    });
    
    
    // ════════════════════════════════════════════════════════
    // ===== 10.html 完整移植：顶部横幅弹窗与系统推送系统 =====
    // ════════════════════════════════════════════════════════
    const pushSettings = reactive({
      enabled: true,
      bannerPopup: true,
      peerChat: true,
      groupChat: true,
      moments: true
    });

    try {
      const savedPush = localStorage.getItem('an_push_settings');
      if (savedPush) {
        Object.assign(pushSettings, JSON.parse(savedPush));
      }
    } catch (e) {}
    // 应用角标功能已取消：清掉老存档里可能残留的开关状态，并清除图标上已有的数字
    if ('badge' in pushSettings) { try { delete pushSettings.badge; } catch (e) {} }
    try {
      if (navigator.clearAppBadge) navigator.clearAppBadge();
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'SET_BADGE', count: 0 });
      }
    } catch (e) {}

    const savePushSettings = () => {
      try {
        localStorage.setItem('an_push_settings', JSON.stringify(pushSettings));
      } catch (e) {}
    };

    const notifPermission = ref('default');
    const updateNotifPermission = () => {
      if ('Notification' in window) {
        notifPermission.value = Notification.permission;
      } else {
        notifPermission.value = 'unsupported';
      }
    };
    updateNotifPermission();

    // 「推送插件」探测已移除：它问的那个名字与本项目的打包方式对不上，永远显示「未加载」，
    // 只会让人误以为「没接上」，实际完全不影响通知。真正在跑的通知通道见下面的分发器。

    // ══ 应用内提示 ══
    //    已按要求取消「页面内 / 顶部微信风格消息横幅」：消息推送一律只走手机系统弹窗，
    //    这里只承担操作类提示（权限、保活等），统一改用底部轻提示，不再出现任何页面内消息通知观感。
    const showNotification = (titleText, bodyText = '') => {
      try { _showToast(bodyText ? (titleText + '：' + bodyText) : String(titleText || '')); } catch (e) {}
    };

    // ══════ 通知链路诊断（用于「发送测试推送」按钮给出可见反馈）══════
    //    作用：在 iOS / 打包成 App 的 WebView 里，通知常常「点了没反应」却看不出卡在哪一步。
    //    这里记录最近一次通知的每一步结果，测试按钮会把链路状态直接显示在屏幕上，
    //    手机上看不到控制台的用户也能判断问题出在权限、环境还是通道。
    const notifDiag = ref('');
    const pushChannelState = reactive({ native: false, sw: false, ready: false });

    document.addEventListener('DOMContentLoaded', () => { pushChannelState.ready = true; });
    window.addEventListener('load', () => { pushChannelState.ready = true; });
    setTimeout(() => { pushChannelState.ready = true; }, 1500);

    const describeNotifyEnv = () => {
      const hasNotif = ('Notification' in window);
      const perm = hasNotif ? Notification.permission : 'unsupported';
      const swOk = ('serviceWorker' in navigator) && !!navigator.serviceWorker.controller;
      const localFile = (location.protocol === 'file:');
      return {
        hasNotif, perm, swOk, localFile,
        text:
          '环境：' + (location.protocol || '未知') +
          '｜Notification：' + (hasNotif ? '有' : '无') +
          '｜权限：' + perm +
          '｜SW：' + (swOk ? '就绪' : '未就绪') +
          '｜推送开关：' + (pushSettings.enabled ? '开' : '关')
      };
    };

    const refreshPushChannelState = () => {
      pushChannelState.native = ('Notification' in window) && Notification.permission === 'granted';
      pushChannelState.sw = ('serviceWorker' in navigator) && !!navigator.serviceWorker.controller;
    };

    // ══════════ Service Worker 注册（iOS 上比原生 Notification 更靠得住的通知通道）══════════
    //    为什么单开这一路：iOS Safari 里 `new Notification()` 在页面不活跃时基本发不出去，
    //    但通过 Service Worker 的 registration.showNotification() 走的是系统级通知通道，
    //    只要 SW 还活着（保活音频能帮它续命），就能在后台把通知弹出来，并且带角标。
    //
    //    ⚠ 注意：浏览器规定 Service Worker 脚本必须是**真实可访问的同源 URL**，
    //    Blob URL / data URL 都会被拒绝（「URL protocol of the script is not supported」）。
    //    所以这里采用「先探测同名 sw.js，存在才注册」的策略：
    //      · 打包成 App / 部署到服务器时，把同目录的 an-sw.js 一起带上即可启用这一路；
    //      · 只有单个 HTML 文件时，自动跳过，不报错、不影响其它功能。
    //    想启用时，把下面 SW_SOURCE 的内容另存为同目录的 an-sw.js 即可。
    const SW_FILE_NAME = 'an-sw.js';
    const SW_SOURCE = [
      "self.addEventListener('install', e => self.skipWaiting());",
      "self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));",
      "self.addEventListener('message', event => {",
      "  const d = event.data || {};",
      "  if (d.type === 'SHOW_NOTIFICATION') {",
      "    self.registration.showNotification(d.title || '微信', {",
      "      body: (d.options && d.options.body) || '',",
      "      icon: (d.options && d.options.icon) || '',",
      "      badge: (d.options && d.options.icon) || '',",
      "      tag: (d.options && d.options.tag) || ('wx-' + Date.now()),",
      "      renotify: true,",
      "      silent: false,",
      "      data: { contactId: (d.options && d.options.contactId) || '' }",
      "    });",
      "  }",
      "  if (d.type === 'SET_BADGE') {",
      "    try {",
      "      if (d.count > 0) { self.navigator.setAppBadge && self.navigator.setAppBadge(d.count); }",
      "      else { self.navigator.clearAppBadge && self.navigator.clearAppBadge(); }",
      "    } catch (err) {}",
      "  }",
      "});",
      "self.addEventListener('notificationclick', event => {",
      "  event.notification.close();",
      "  const cid = (event.notification.data && event.notification.data.contactId) || '';",
      "  event.waitUntil(",
      "    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {",
      "      for (const c of list) {",
      "        if ('focus' in c) { c.postMessage({ type: 'NOTIF_CLICK', contactId: cid }); return c.focus(); }",
      "      }",
      "      if (self.clients.openWindow) return self.clients.openWindow('./?contact=' + encodeURIComponent(cid));",
      "    })",
      "  );",
      "});",
      "self.addEventListener('push', event => {",
      "  let payload = {};",
      "  try { payload = event.data ? event.data.json() : {}; } catch (err) { payload = {}; }",
      "  event.waitUntil(self.registration.showNotification(payload.title || '微信', {",
      "    body: payload.body || '', icon: payload.icon || '', tag: payload.tag || ('wx-' + Date.now()), renotify: true",
      "  }));",
      "});"
    ].join('\n');

    const registerNotifyServiceWorker = () => {
      if (!('serviceWorker' in navigator)) return;
      // file:// 协议下 Service Worker 无法注册，直接跳过（打包成 App / 部署到 http 时才生效）
      if (location.protocol === 'file:') return;
      try {
        // 先探测同目录下的 an-sw.js 是否存在，存在才注册（避免 404 报错）
        fetch('./' + SW_FILE_NAME, { method: 'GET', cache: 'no-store' }).then(resp => {
          const type = (resp.headers.get('content-type') || '').toLowerCase();
          if (!resp.ok || type.indexOf('html') >= 0) return;   // 服务器把 404 也返回 HTML 时不算存在
          return navigator.serviceWorker.register('./' + SW_FILE_NAME, { scope: './' }).then(() => {
            setTimeout(refreshPushChannelState, 800);
          });
        }).catch(() => {});
      } catch (e) {}
    };
    registerNotifyServiceWorker();

    // 兜底：即使 an-sw.js 不存在，也把自己的作用域信息暴露出去，方便诊断面板判断
    try {
      pushChannelState.swUrl = './' + SW_FILE_NAME;
    } catch (e) {}
    try {
      navigator.serviceWorker && navigator.serviceWorker.addEventListener('message', ev => {
        const d = ev.data || {};
        if (d.type === 'NOTIF_CLICK' && d.contactId) {
          const t = _0x490961.value.find(c => c.id === d.contactId);
          if (t) {
            _0x4093ab.value = t;
            _0x30990b.value = t.id;
            _0x3d1a05.value = 'chat';
            _0x2a7cbe();
          }
        }
      });
    } catch (e) {}

    // ══ 应用角标功能已取消：这里保留一个「清除」动作，避免老用户的图标上残留历史数字 ══
    const updateAppBadge = () => {
      try {
        if (navigator.clearAppBadge) navigator.clearAppBadge();
      } catch (e) {}
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'SET_BADGE', count: 0 });
        }
      } catch (e) {}
    };

    // ══ 核心：原生系统通知分发器 (Notification -> Service Worker) ══
    //    返回 true 表示至少有一条通道被成功调用（不代表系统一定弹出）。
    const sendSimpleNotification = (title, body, options = {}) => {
      if (!pushSettings.enabled) return false;
      /* v1.0.186 已删除联系人的后台消息提醒一律不再弹出 */
      if (options && options.contactId && !_anAliveId(options.contactId)) return false;

      // ══ 内外同步（对齐 10.html 的做法）══
      // 系统通知立即发出，不再伴随任何页面内横幅（已按要求取消）
      // 系统通知优先走原生 Notification（瞬间弹出）；Service Worker 那条通道较慢，
      // 只在原生不可用（如打包进 App）时才降级兜底。
      const icon = 'https://i.postimg.cc/LsW77BKD/';
      const tag = 'wx-msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);

      const _goChatById = (cid) => {
        const targetContact = _0x490961.value.find(c => c.id === cid);
        if (targetContact) {
          _0x4093ab.value = targetContact;
          _0x30990b.value = targetContact.id;
          _0x3d1a05.value = 'chat';
          _0x2a7cbe();
        }
      };

      // 0. 不再使用应用角标：每次发通知顺手把图标上可能残留的旧数字清掉
      try { updateAppBadge(); } catch (e) {}

      // 1. 系统通知（原生优先，立即发出）
      let fired = false;
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          const notif = new Notification(title, { body: body, icon: icon, tag: tag, renotify: true });
          notif.onclick = () => {
            window.focus();
            if (options && options.contactId) _goChatById(options.contactId);
            try { notif.close(); } catch (e) {}
          };
          fired = true;
        } catch (e) {
          fired = false;
        }

      }

      // 2. 消息推送不再在页面内弹站内横幅（按要求移除），只走系统通知
      if (fired) return true;

      // 3. 降级：原生不可用时才轮到 Service Worker
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        try {
          navigator.serviceWorker.controller.postMessage({
            type: 'SHOW_NOTIFICATION',
            title: title,
            options: { body: body, icon: icon, tag: tag, renotify: true, contactId: (options && options.contactId) || '' }
          });
          return true;
        } catch (e) {}
      }

      // 4. 所有系统通道都不通（常见于 iOS 未授权 / 打包 WebView 无通知支持）：
      //    退到页面内底部轻提示，保证「点了有反应」，不会出现毫无反馈的情况。
      try { _showToast(title + '：' + body); } catch (e) {}
      return false;
    };

    const requestNotificationPermission = () => {
      if (!('Notification' in window)) {
        showNotification('提示', '当前环境不支持系统通知，已在页面内提示消息内容');
        return;
      }
      try {
        const _p = Notification.requestPermission(_res => {
          // 旧版回调式 API（部分老 WebView 只支持这种写法）也要接住
          if (typeof _res === 'string') {
            notifPermission.value = _res;
            if (_res === 'granted') {
              sendSimpleNotification('微信', '已成功开启通知权限');
            } else {
              showNotification('提示', '未获取到系统通知权限，请在系统设置里允许本应用发送通知');
            }
          }
        });
        if (_p && typeof _p.then === 'function') {
          _p.then(permission => {
            notifPermission.value = permission;
            if (permission === 'granted') {
              sendSimpleNotification('微信', '已成功开启通知权限');
            } else {
              showNotification('提示', '未获取到系统通知权限，请在浏览器或手机的设置里允许本应用发送通知');
            }
          }).catch(() => {
            // 本地文件(file://)或非安全上下文下浏览器会直接拒绝，这里兜底提示，避免出现未捕获错误
            showNotification('提示', '当前环境暂不支持系统通知，已在页面内提示消息内容');
          });
        }
      } catch (e) {
        showNotification('提示', '当前环境暂不支持系统通知，已在页面内提示消息内容');
      }
    };

    // ══ 测试推送失败后的自动排查 ══
    //    作用：点「发送测试推送」没成功时，自动逐项检查最可能卡住的地方，
    //          把「最可能的原因 + 该怎么做」直接显示出来，不用自己猜。
    const diagnosePushFailure = () => {
      const bad = [];    // 真正的问题项（按重要性排序）
      const info = [];   // 仅供参考的环境信息

      const hasNotif = ('Notification' in window);
      const perm = hasNotif ? Notification.permission : 'unsupported';
      const swSupported = ('serviceWorker' in navigator);
      const swReady = swSupported && !!navigator.serviceWorker.controller;
      const fileProto = (location.protocol === 'file:');
      const secure = (window.isSecureContext !== false);

      // ① 推送总开关
      if (!pushSettings.enabled) {
        bad.push('「启用消息后台推送」的开关是关着的 → 打开它，再点一次测试。');
      }
      // ② 系统通知能力与权限
      if (!hasNotif) {
        bad.push('当前环境没有开放系统通知能力 → 这类网页壳一般只能靠 App 自带的推送，网页自己发不出通知，属于正常限制。');
      } else if (perm === 'denied') {
        bad.push('系统通知权限曾被拒绝，权限弹窗不会再出现 → 去「手机设置 → 应用 → 通知」里手动打开本应用的通知。');
      } else if (perm !== 'granted') {
        bad.push('系统通知权限还没拿到（当前状态：' + perm + '）→ 点上面的「开启通知权限」，并在系统弹窗里选「允许」。');
      }
      const inShell = _inAppShell();
      // ③ 打开方式（只在普通浏览器里才算「受限制」；App 壳内用本地协议是正常现象，不该当成问题）
      if (!inShell) {
        if (fileProto) {
          bad.push('当前是用本地文件方式打开的（file://）→ 浏览器在这种方式下会限制通知，请改用网络地址打开，或把它装成 App 再试。');
        } else if (!secure) {
          bad.push('当前不是安全访问方式 → 通知需要 https 地址（或本机地址）才被允许，换个地址再试。');
        }
      }
      // ④ 兜底通道（只影响后台弹出，不一定致命）
      if (!swSupported) {
        info.push('当前环境不支持后台通知通道，少一条兜底通道。');
      } else if (!swReady) {
        info.push('后台通知通道未就绪（一般要用网络地址打开、并把同目录的配套文件一起带上才会启用）。');
      } else {
        info.push('后台通知通道已就绪。');
      }
      // ⑤ 环境参考
      info.push('打开方式：' + (location.protocol || '未知') + (fileProto ? '（本地文件）' : '') + (secure ? '，安全访问' : '，非安全访问') + '。');
      info.push('运行位置：' + (inShell ? 'App 壳内' : '普通浏览器') + (_isIOSDevice() ? '，iOS 设备' : '') + '。');
      if (inShell) {
        info.push('在 App 壳内运行时，通知由 App 本身提供，上面的本地文件限制不适用。');
      }

      const out = [];
      if (bad.length === 0) {
        out.push('自动排查：没有发现权限或开关上的明显问题。通知其实已经发出，如果手机仍没响，多半是被系统「免打扰 / 专注模式 / 通知静音」或应用的通知折叠拦下了，请检查系统的通知与免打扰设置。');
      } else {
        out.push('自动排查：最可能的原因在下面第 1 条，先按它处理，再点一次测试。');
      }
      if (bad.length) {
        out.push('');
        bad.forEach((t, i) => { out.push('问题 ' + (i + 1) + '：' + t); });
      }
      if (info.length) {
        out.push('');
        out.push('环境参考：');
        info.forEach(t => { out.push('· ' + t); });
      }
      return out.join('\n');
    };

    // ══ 测试按钮响应 ══
    //    修复：以前权限没拿到时点击按钮「完全没反应」（只去请求权限，若系统不给任何响应就毫无反馈）。
    //    现在无论权限如何，点击都一定会有可见反馈：
    //      ① 底部轻提示立即出现（证明按钮本身被点到了）
    //      ② 页面里同步刷新一行链路诊断，告诉你卡在哪一步
    //      ③ 能发就真发一条系统通知，发不出也会说明原因
    const triggerTestPush = () => {
      let ok = false;
      let detail = '';

      if (!pushSettings.enabled) {
        // 最容易踩的坑：推送总开关关着，点了以后什么都不发生，看起来就像「按钮坏了」
        detail = '推送总开关是关闭状态，所以没有通知可发。请打开上面的「启用消息后台推送」再试。';
      } else if (notifPermission.value === 'granted') {
        ok = sendSimpleNotification('微信', '这是一条测试消息推送通知');
        detail = ok
          ? '已通过系统通道发出测试通知，请查看手机通知栏。若没看到，请检查系统的「通知管理 / 免打扰 / 允许通知」设置。'
          : '系统通知通道不可用（当前环境不支持或被拦截），已在页面内用底部提示替代显示。';
      } else if (notifPermission.value === 'denied') {
        detail = '通知权限被系统拒绝过，只能去手机的「设置 → 应用 → 通知」里手动打开，弹窗不会再出现。';
        requestNotificationPermission();
      } else {
        // 未授权：发起授权，同时立即用页面内提示兜底，保证这一次点击有反应
        requestNotificationPermission();
        ok = sendSimpleNotification('微信', '这是一条测试消息推送通知');
        detail = ok
          ? '已发起通知授权请求，并同时发出了一条测试通知。'
          : '已发起通知授权请求。若系统没有弹窗，请到手机设置里手动允许通知。';
      }

      refreshPushChannelState();
      const _envText = describeNotifyEnv().text;
      notifDiag.value = '【测试推送结果】' + (ok ? '已发送' : '未发出系统通知') + '\n' + detail
        + (ok ? '' : '\n\n' + diagnosePushFailure())
        + '\n\n' + _envText;
      showNotification('测试推送', detail);
    };

    // 格式化并分发后台通知（严格遵循用户规范，单聊/群聊/表情包/拍一拍/红包/转账/@艾特）
    const dispatchIncomingMessageNotification = (contact, msg) => {
      if (!contact || !msg) return;
      if (!pushSettings.enabled) return;
      if (msg.from === 'me') return;
      if (!_anAliveId(contact.id)) return;

      const isGroup = !!contact.isGroup;
      const opt = { contactId: contact.id };

      if (!isGroup) {
        if (!pushSettings.peerChat) return;
        const peerName = contact.name || '好友';

        // 1. 拍一拍（私聊直接显示，不带昵称前缀）
        if (msg.kind === 'poke') {
          const pokeText = msg.body || '拍了拍你';
          sendSimpleNotification(peerName, pokeText, opt);
          return;
        }

        // 2. 表情包（私聊直接显示，不带昵称前缀）
        const isSticker = msg.kind === 'sticker' || msg.isSticker || msg.isMeme || (msg.kind === 'image' && (msg.isSticker || (msg.id && msg.id.includes('_cm')) || (msg.body && msg.body.includes('_meme_'))));
        if (isSticker) {
          sendSimpleNotification(peerName, '发送了一个表情包', opt);
          return;
        }

        // 3. 红包（私聊直接显示，不带昵称前缀）
        if (msg.kind === 'hongbao') {
          const remark = msg.remark ? ` (${msg.remark})` : '';
          sendSimpleNotification(peerName, `发送了红包${remark}`, opt);
          return;
        }

        // 4. 转账（私聊直接显示，不带昵称前缀）
        if (msg.kind === 'transfer') {
          sendSimpleNotification(peerName, '转账给用户', opt);
          return;
        }

        // 5. 文字消息（私聊直接显示文字消息本身，不带发送人昵称）
        let content = msg.body || '';
        if (msg.kind === 'image') content = '[图片]';
        if (msg.kind === 'voice') content = '[语音]';
        sendSimpleNotification(peerName, content, opt);
      } else {
        if (!pushSettings.groupChat) return;
        const groupName = contact.name || '群聊';
        const memberName = msg.senderName || '群成员';

        // 1. 群聊拍一拍（不带群聊名称，显示群成员昵称）
        if (msg.kind === 'poke') {
          const pokeText = msg.body || '拍了拍';
          sendSimpleNotification(groupName, `${memberName}: ${pokeText}`, opt);
          return;
        }

        // 2. 群聊表情包（不带群聊名称，显示群成员昵称）
        const isSticker = msg.kind === 'sticker' || msg.isSticker || msg.isMeme || (msg.kind === 'image' && (msg.isSticker || (msg.id && msg.id.includes('_cm')) || (msg.body && msg.body.includes('_meme_'))));
        if (isSticker) {
          sendSimpleNotification(groupName, `${memberName}: 发送了一个表情包`, opt);
          return;
        }

        // 3. 抢红包 / 红包（不带群聊名称，显示群成员昵称）
        if (msg.kind === 'hongbao') {
          sendSimpleNotification(groupName, `${memberName}发送了红包`, opt);
          return;
        }

        // 4. 群聊转账（不带群聊名称，显示群成员昵称）
        if (msg.kind === 'transfer') {
          sendSimpleNotification(groupName, `${memberName}转账给用户`, opt);
          return;
        }

        // 5. 群聊文字消息（不带群聊名称，显示是谁发送的群成员昵称）
        //    @ 艾特消息也一样：直接显示「成员昵称 + 发送内容」，不再加「@了你」这种模板文案
        let content = msg.body || '';
        if (msg.kind === 'image') content = '[图片]';
        if (msg.kind === 'voice') content = '[语音]';
        sendSimpleNotification(groupName, `${memberName}: ${content}`, opt);
      }
    };

    // 朋友圈相关推送方法
    const sendMomentsPostNotification = (authorName) => {
      if (!pushSettings.enabled || !pushSettings.moments) return;
      sendSimpleNotification('朋友圈', `朋友圈 ${authorName} 刚刚发表了一条朋友圈`, { type: 'moments' });
    };

    const sendMomentsLikeNotification = (whoName) => {
      if (!pushSettings.enabled || !pushSettings.moments) return;
      sendSimpleNotification('朋友圈', `朋友圈 ${whoName} 赞了你的朋友圈`, { type: 'moments' });
    };

    const sendMomentsCommentNotification = (whoName, commentText) => {
      if (!pushSettings.enabled || !pushSettings.moments) return;
      sendSimpleNotification('朋友圈', `朋友圈 ${whoName}: 评论了你的朋友圈: ${commentText}`, { type: 'moments' });
    };

    const sendMomentsReplyNotification = (whoName, replyText) => {
      if (!pushSettings.enabled || !pushSettings.moments) return;
      sendSimpleNotification('朋友圈', `朋友圈 ${whoName}: 回复了你的评论: ${replyText}`, { type: 'moments' });
    };

    // 联系人之间的互动（不涉及用户本人）：谁 对 谁 做了什么，一样要有系统通知
    //   action: like=点赞 / comment=评论 / reply=回复评论
    const sendMomentsPeerNotification = (action, whoName, targetName, text) => {
      if (!pushSettings.enabled || !pushSettings.moments) return;
      let body;
      if (action === 'like') {
        body = `${whoName} 赞了 ${targetName} 的朋友圈`;
      } else if (action === 'comment') {
        body = `${whoName} 评论了 ${targetName} 的朋友圈：${text || ''}`;
      } else {
        body = `${whoName} 在朋友圈回复了 ${targetName}：${text || ''}`;
      }
      sendSimpleNotification('朋友圈', body, { type: 'moments' });
    };

    // ══════════ 后台保活机制（多重保活：音频 + WakeLock + 静音循环视频 + 定时心跳）══════════
    //    背景：iOS / 打包后的 WebView 在切到后台约 30 秒后会把 JS 定时器全部冻结，
    //    单靠 18Hz 音频在部分机型上撑不住，于是出现「昨晚还正常、今早点了没反应」的时好时坏。
    //    这里改成多种保活信号叠加，并按各自平台的限制做取舍：
    //      ① 18Hz 超低频无声音频 —— 安卓系（Chrome 内核）有效，最稳的一路
    //      ② 静音循环 <video>   —— iOS Safari 对「正在播放的媒体」有额外宽限，比单纯音频更抗冻结
    //      ③ WakeLock 屏幕唤醒锁 —— 只要不锁屏就基本不会被冻结
    //      ④ 定时心跳           —— 恢复被系统回收的音频节点 / 唤醒锁（WakeLock 会在切后台时自动释放）
    //    另外：离开页面时记录时间戳，回到前台立刻补算并重启，避免「间隔被后台吞掉」后出现长空档。
    const keepAliveActive = ref(false);
    const keepAliveAutoStart = ref(true);
    const hasWakeLock = ref('wakeLock' in navigator);
    const keepAliveDiag = ref('');
    let keepAliveAudioCtx = null;
    let keepAliveOscillator = null;
    let keepAliveGain = null;
    let keepAliveTimer = null;
    let keepAliveVideo = null;
    let keepAliveVideoUrl = null;
    // 真实静音音频元素：iOS 对「正在播放的媒体」最容易放行后台，比单纯的 WebAudio 更抗冻结
    let keepAliveAudioEl = null;
    // 后台看门狗：高频检测是否被切到后台、保活是否被系统暂停/中断，并立即自愈
    let _kaWatchdog = null;
    let _kaLastWatchdogAt = 0;
    let _kaSuspendDetected = 0;
    // 音频焦点降级：静音音频被系统打断（多半是别的 App 抢了音频焦点）后，降级为 muted 视频保活，不再抢焦点
    let _kaDegraded = false;
    let _kaNextProbeAt = 0;
    let wakeLockSentinel = null;

    try {
      const savedKa = localStorage.getItem('an_keep_alive_auto');
      if (savedKa !== null) {
        keepAliveAutoStart.value = savedKa === 'true';
      }
    } catch (e) {}

    const toggleKeepAliveAutoStart = () => {
      keepAliveAutoStart.value = !keepAliveAutoStart.value;
      try {
        localStorage.setItem('an_keep_alive_auto', keepAliveAutoStart.value ? 'true' : 'false');
      } catch (e) {}
    };

    const _createKeepAliveTone = (ctx) => {
      // iOS 后台挂起后 AudioContext 可能已 closed / 失效，createOscillator 会同步抛错；
      // 这里一律吞掉并清理，绝不让异常冒泡到「回前台」的事件回调里把界面楔死。
      if (!ctx) return;
      try { if (ctx.state === 'closed') { keepAliveAudioCtx = null; return; } } catch (e) {}
      try {
        if (keepAliveOscillator) {
          try { keepAliveOscillator.stop(); keepAliveOscillator.disconnect(); } catch (e) {}
          keepAliveOscillator = null;
        }
        if (keepAliveGain) {
          try { keepAliveGain.disconnect(); } catch (e) {}
          keepAliveGain = null;
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 18;
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.0005, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0003, now + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 5);
        // 音频播完属于「媒体事件」，比普通定时器更不容易被系统节流，
        // 用它顺带冲刷一次到点任务，相当于给后台调度再加一道保险。
        try {
          osc.onended = () => {
            try { _atTimeFlush(); } catch (_e) {}
            try { _proactiveRun(); } catch (_e) {}
          };
        } catch (_e) {}
        keepAliveOscillator = osc;
        keepAliveGain = gain;
      } catch (e) {
        try { if (keepAliveOscillator) { keepAliveOscillator.disconnect(); } } catch (_e) {}
        try { if (keepAliveGain) { keepAliveGain.disconnect(); } } catch (_e) {}
        keepAliveOscillator = null;
        keepAliveGain = null;
      }
    };

    // ② 静音循环视频：iOS 上「正在播放的媒体」比 Web Audio 更不容易被冻结
    const _createKeepAliveVideo = () => {
      if (keepAliveVideo) return;
      try {
        // 一段极短的黑帧视频（约 40ms），循环播放时几乎不耗电，也不会有声音
        const b64 = 'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAABttZGF0AAAAGm1vb3YAAABsbXZoZAAAAAAAAAAAAAAAAAAAA+gAAAAAAAEAAAEAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAI8dHJhawAAAFx0a2hkAAAAAwAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAABAAAAAQAAAAAAJGVkdHMAAAAcZWxzdAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAGm1kaWEAAAAgbWRoZAAAAAAAAAAAAAAAAAAAMgAAADIAAAAAFVRvdW5kZXJhAAAAEG1pbmYAAAAQc21oZAAAAAAAAAAAAAAAIWhkbHIAAAAAAAAAAHZpZGVvAAAAAAAAAAAAAAAAVm1kaW5mbwAAAA8AAAACAAABkQAAAB9kaW5mAAAAFHZtcmwgAAAAZAAAABAAAAJRoZHJlAAAAVHBlc3QAAAABAAAAAgAAAZEAAAAAHnN0c3MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAEAAAABAAAAFHN0Y28AAAAAAAAAAQAAADAAAABUc3RzcxAAAAABAAAAAQAAAAEAAAAAAAAAAQAAABRzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAAASAAAAAQAAABRzdGNvAAAAAAAAAAEAAAAwAAAADnN0c3MAAAAAAAAAAQAAAAEAAAAVdW5kZXIAAAAAZGF0YQAAAAEAAAAA';
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: 'video/mp4' });
        keepAliveVideoUrl = URL.createObjectURL(blob);
        const v = document.createElement('video');
        v.setAttribute('playsinline', '');
        v.setAttribute('webkit-playsinline', '');
        v.muted = true;
        v.defaultMuted = true;
        v.loop = true;
        v.volume = 0;
        v.setAttribute('muted', '');
        v.setAttribute('aria-hidden', 'true');
        v.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
        v.src = keepAliveVideoUrl;
        document.body.appendChild(v);
        keepAliveVideo = v;
      } catch (e) {
        keepAliveVideo = null;
      }
    };

    // ③ 真实静音音频元素：内容本身就是无声的 WAV，循环播放。
    //    iOS 会把「有声媒体会话」视为前台活动，切到别的 App 后比 WebAudio 更不容易被挂起；
    //    配合 MediaSession 声明正在播放，保活心跳才有机会继续跑，定时回复才能到点触发。
    const _silentWavBytes = (() => {
      try {
        const _sr = 8000;
        const _n = _sr;
        const _buf = new ArrayBuffer(44 + _n);
        const _v = new DataView(_buf);
        const _w = (_o, _s) => { for (let _i = 0; _i < _s.length; _i++) _v.setUint8(_o + _i, _s.charCodeAt(_i)); };
        _w(0, 'RIFF'); _v.setUint32(4, 36 + _n, true); _w(8, 'WAVE'); _w(12, 'fmt ');
        _v.setUint32(16, 16, true); _v.setUint16(20, 1, true); _v.setUint16(22, 1, true);
        _v.setUint32(24, _sr, true); _v.setUint32(28, _sr, true); _v.setUint16(32, 1, true); _v.setUint16(34, 8, true);
        _w(36, 'data'); _v.setUint32(40, _n, true);
        const _bytes = new Uint8Array(_buf);
        for (let _i = 44; _i < _bytes.length; _i++) _bytes[_i] = 128;
        return _bytes;
      } catch (e) {
        return null;
      }
    })();
    // 优先用 Blob URL：打包成 App 的 WebView 里，data: 音频有时会被安全策略拦截，
    // Blob URL 兼容性更好；不支持时再退回 data URI。
    const _silentWavUrl = (() => {
      try {
        if (!_silentWavBytes) return '';
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined') {
          return URL.createObjectURL(new Blob([_silentWavBytes], { type: 'audio/wav' }));
        }
        let _bin = '';
        for (let _i = 0; _i < _silentWavBytes.length; _i++) _bin += String.fromCharCode(_silentWavBytes[_i]);
        return 'data:audio/wav;base64,' + btoa(_bin);
      } catch (e) {
        return '';
      }
    })();

    const _createKeepAliveAudioEl = () => {
      // 静音音频保活只针对 iOS；安卓本身后台调度更宽松，不需要这一路
      if (!_isIOSDevice()) return;
      if (keepAliveAudioEl || !_silentWavUrl) return;
      try {
        const a = document.createElement('audio');
        a.setAttribute('playsinline', '');
        a.setAttribute('webkit-playsinline', '');
        a.loop = true;
        a.preload = 'auto';
        a.setAttribute('aria-hidden', 'true');
        a.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
        a.src = _silentWavUrl;
        // 媒体事件比普通定时器更不容易被系统节流：借助音频的 timeupdate 驱动到点任务，
        // 这样即使 setInterval 被挂起，只要音频还在放，到点的回复也能尽快触发。
        let _audioLastFlush = 0;
        a.addEventListener('timeupdate', () => {
          const _now = Date.now();
          if (_now - _audioLastFlush < 1200) return;
          _audioLastFlush = _now;
          if (!keepAliveActive.value) return;
          try { _atTimeFlush(); } catch (e) {}
          try { _proactiveRun(); } catch (e) {}
        });
        a.addEventListener('ended', () => { _playKeepAliveAudioEl(); });
        // 静音音频被系统打断（多半是抖音/小红书等别的 App 抢了音频焦点）时，
        // 不再续播抢回来，而是降级到 muted 视频保活，把焦点让出去，短视频才能正常播放。
        a.addEventListener('pause', () => {
          if (!keepAliveActive.value) return;
          if (_kaDegraded) return;
          _kaDegraded = true;
          _kaNextProbeAt = Date.now() + 45000;
          try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none'; } catch (e) {}
        });
        document.body.appendChild(a);
        keepAliveAudioEl = a;
      } catch (e) {
        keepAliveAudioEl = null;
      }
    };

    const _playKeepAliveAudioEl = () => {
      if (!_isIOSDevice() || !keepAliveAudioEl) return;
      if (_kaDegraded) return;
      try {
        const _p = keepAliveAudioEl.play();
        if (_p && _p.catch) _p.catch(() => {});
      } catch (e) {}
    };

    const _keepAliveMediaSession = () => {
      if (!_isIOSDevice()) return;
      try {
        if (!('mediaSession' in navigator)) return;
        if (_kaDegraded) {
          try { navigator.mediaSession.playbackState = 'none'; } catch (e) {}
          return;
        }
        try {
          if (typeof MediaMetadata !== 'undefined' && !navigator.mediaSession.metadata) {
            navigator.mediaSession.metadata = new MediaMetadata({ title: '后台消息保活', artist: '消息助手', album: '后台保活' });
          }
        } catch (e) {}
        try { navigator.mediaSession.playbackState = 'playing'; } catch (e) {}
        try {
          navigator.mediaSession.setActionHandler('play', () => {
            _playKeepAliveAudioEl();
            if (keepAliveAudioCtx) _createKeepAliveTone(keepAliveAudioCtx);
          });
        } catch (e) {}
        try {
          // 系统/用户按暂停时立刻续上，避免媒体会话被判定为「已结束」
          navigator.mediaSession.setActionHandler('pause', () => { _playKeepAliveAudioEl(); });
        } catch (e) {}
      } catch (e) {}
    };

    const _requestWakeLock = () => {
      if (!('wakeLock' in navigator) || wakeLockSentinel) return;
      try {
        navigator.wakeLock.request('screen').then(lock => {
          wakeLockSentinel = lock;
          lock.addEventListener('release', () => {
            wakeLockSentinel = null;
            // 系统在页面切到后台时会自动释放，回到前台需要重新申请
          });
        }).catch(() => {});
      } catch (e) {}
    };

    // 降级后定时试探恢复：焦点可能已经让出来（用户切回 App 或短视频 App 关了），
    // 每隔 45 秒试着把静音音频重新拉起来，成功就解除降级、恢复强保活，失败就继续等下一轮。
    const _kaTryRecover = () => {
      if (!_kaDegraded || !keepAliveActive.value) return;
      if (Date.now() < _kaNextProbeAt) return;
      _kaNextProbeAt = Date.now() + 45000;
      if (!_isIOSDevice()) { _kaDegraded = false; return; }
      if (!keepAliveAudioEl) _createKeepAliveAudioEl();
      if (!keepAliveAudioEl) return;
      try {
        const _p = keepAliveAudioEl.play();
        let _settled = false;
        const _ok = () => { if (_settled) return; _settled = true; _kaDegraded = false; _keepAliveMediaSession(); };
        const _fail = () => { if (_settled) return; _settled = true; };
        if (_p && _p.then) {
          _p.then(_ok).catch(_fail);
          setTimeout(_fail, 2000);
        } else {
          _ok();
        }
      } catch (e) {}
    };
    // 保活自愈：被系统暂停/回收后，把每一路保活信号重新拉起来
    const _healKeepAlive = (force) => {
      if (!_isIOSDevice() || !keepAliveActive.value) return;
      if (!_kaDegraded) {
        if (!keepAliveAudioEl) {
          _createKeepAliveAudioEl();
          _playKeepAliveAudioEl();
        } else if (keepAliveAudioEl.paused) {
          _playKeepAliveAudioEl();
        }
      }
      if (keepAliveAudioCtx && keepAliveAudioCtx.state === 'suspended') {
        try {
          const _r = keepAliveAudioCtx.resume();
          if (_r && _r.catch) _r.catch(() => {});
        } catch (e) {}
      }
      if (!keepAliveVideo) _createKeepAliveVideo();
      if (keepAliveVideo && keepAliveVideo.paused) {
        try {
          const _pv = keepAliveVideo.play();
          if (_pv && _pv.catch) _pv.catch(() => {});
        } catch (e) {}
      }
      if (force) _keepAliveMediaSession();
      // 后台申请唤醒锁一定失败，等回到前台再申请，避免每秒无效请求
      if (document.visibilityState !== 'hidden') _requestWakeLock();
    };

    const startBackgroundKeepAlive = (silent, continueRestart) => {
      if (keepAliveActive.value) return;
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          const ctx = new AudioContextClass();
          keepAliveAudioCtx = ctx;
          if (ctx.state === 'suspended') {
            // 必须在用户手势内调用 resume()，否则 iOS 会忽略
            const _r = ctx.resume();
            if (_r && _r.catch) _r.catch(() => {});
          }
          _createKeepAliveTone(ctx);
        }

        // iOS 上音频常因手势时机问题被挂起，静音循环视频做第二重保险
        _createKeepAliveVideo();
        if (keepAliveVideo) {
          try {
            const _pv = keepAliveVideo.play();
            if (_pv && _pv.catch) _pv.catch(() => {});
          } catch (e) {}
        }

        // 真实静音音频 + 媒体会话：仅 iOS 需要，且必须在用户手势内启动
        if (_isIOSDevice()) {
          _createKeepAliveAudioEl();
          _playKeepAliveAudioEl();
          _keepAliveMediaSession();
        }

        // ══ 心跳节奏：后台用 5 秒（在省电与「后台准点」之间取平衡），前台用 3 秒 ══
        //    iOS 上回到前台后音频常处于 suspended，靠这个高频心跳能尽快恢复；
        //    在后台时降频，避免自己耗电把系统惹毛（那样反而更容易被杀）。
        const _kaTick = () => {
          if (!keepAliveActive.value) {
            clearInterval(keepAliveTimer);
            keepAliveTimer = null;
            return;
          }
          // 心跳：把可能已经被系统回收的保活信号重新拉起来
          if (keepAliveAudioCtx) {
            if (keepAliveAudioCtx.state === 'suspended') {
              const _r = keepAliveAudioCtx.resume();
              if (_r && _r.catch) _r.catch(() => {});
            }
            _createKeepAliveTone(keepAliveAudioCtx);
          }
          if (keepAliveVideo && keepAliveVideo.paused) {
            try {
              const _pv = keepAliveVideo.play();
              if (_pv && _pv.catch) _pv.catch(() => {});
            } catch (e) {}
          }
          if (_isIOSDevice()) {
            if (!_kaDegraded) {
              if (keepAliveAudioEl && keepAliveAudioEl.paused) {
                _playKeepAliveAudioEl();
              }
              _keepAliveMediaSession();
            } else {
              _kaTryRecover();
            }
          }
          _requestWakeLock();
          // ══ 保活心跳同时兼任「后台业务调度器」══
          //    切到后台后页面自身的定时器会被系统节流 / 冻结，而保活信号让页面保持存活，
          //    所以由这里统一把「已经到点、该发生的事」立刻执行：
          //      · 延时任务（朋友圈发帖 / 点赞 / 评论 / 回复、对方回复延迟）
          //      · 对方主动发消息
          //      · 红包 / 转账过期退回
          //    这样朋友圈的通知才能在后台按设定时间准点弹出，不必等重新打开应用。
          try { _atTimeFlush(); } catch (_e) {}
          try { _proactiveRun(); } catch (_e) {}
          try { _0x540b4e(); } catch (_e) {}
          // 顺带刷新一次保活诊断，页面上的状态行始终反映真实情况
          if (keepAliveActive.value) {
            let _diag = '保活运行中｜音频：' + (keepAliveAudioCtx ? keepAliveAudioCtx.state : '不可用');
            if (_isIOSDevice()) {
              _diag += '｜静音音频：' + (keepAliveAudioEl ? (keepAliveAudioEl.paused ? '已暂停' : '播放中') : '不可用');
            }
            _diag += '｜静音视频：' + (keepAliveVideo ? (keepAliveVideo.paused ? '已暂停' : '播放中') : '不可用')
              + '｜唤醒锁：' + (wakeLockSentinel ? '已获取' : (hasWakeLock.value ? '申请中' : '不支持'));
            if (_isIOSDevice()) _diag += '｜自愈：' + _kaSuspendDetected + '次';
            keepAliveDiag.value = _diag;
          }
        };
        const _kaSchedule = () => {
          if (keepAliveTimer) clearInterval(keepAliveTimer);
          // 只有 iOS 需要把后台心跳提高到 2 秒；安卓维持原来的 5 秒
          const interval = (document.visibilityState === 'hidden')
            ? (_isIOSDevice() ? 2000 : 5000)
            : 3000;
          keepAliveTimer = setInterval(_kaTick, interval);
        };
        _kaSchedule();
        // ── 后台看门狗：每秒检测一次是否在后台、保活是否被暂停 ──
        //    1) 用 visibilityState 兜住「切换 App 但事件没触发」的情况；
        //    2) 发现音频/视频被暂停、音频上下文被挂起、唤醒锁丢失，立即重新拉起；
        //    3) 两次检测间隔突然变大，说明页面刚被系统挂起过，立刻做一次完整自愈并补发到点任务。
        // 看门狗只对 iOS 开启；安卓不需要这套高频自愈
        if (_isIOSDevice()) {
          _kaLastWatchdogAt = Date.now();
          if (_kaWatchdog) { clearTimeout(_kaWatchdog); _kaWatchdog = null; }
          const _kaWatchLoop = () => {
            if (!keepAliveActive.value) {
              _kaWatchdog = null;
              return;
            }
            const _now = Date.now();
            const _gap = _kaLastWatchdogAt ? _now - _kaLastWatchdogAt : 0;
            _kaLastWatchdogAt = _now;
            const _hidden = document.visibilityState === 'hidden';
            if (_gap > 6000) {
              // 间隔异常变大：后台期间被系统冻结过，马上重建所有保活信号
              _kaSuspendDetected++;
              _healKeepAlive(true);
              try { keepAliveDiag.value = '检测到后台曾被系统挂起，已自动恢复（第 ' + _kaSuspendDetected + ' 次）'; } catch (e) {}
              try { _atTimeFlush(); } catch (e) {}
              try { _proactiveRun(); } catch (e) {}
            } else {
              _healKeepAlive(false);
              if (_hidden) {
                try { _atTimeFlush(); } catch (e) {}
              }
            }
            _kaWatchdog = setTimeout(_kaWatchLoop, _hidden ? 1000 : 3000);
          };
          _kaWatchdog = setTimeout(_kaWatchLoop, 1000);
        }

        // 前后台切换时自动调整心跳频率；切到后台做一次自愈，回到前台统一走 _kaOnResume（防抖）
        document.addEventListener('visibilitychange', () => {
          if (!keepAliveActive.value) return;
          _kaSchedule();
          // 下面的高频自愈只给 iOS；安卓保持原有逻辑
          if (!_isIOSDevice()) return;
          const _hidden = document.visibilityState === 'hidden';
          _kaLastWatchdogAt = Date.now();
          if (_hidden) {
            try { _healKeepAlive(true); } catch (e) {}
            try { _atTimeFlush(); } catch (e) {}
            try { _proactiveRun(); } catch (e) {}
          } else {
            _kaOnResume();
          }
        });

        _requestWakeLock();

        keepAliveActive.value = true;
        try { localStorage.setItem('an_keep_alive_enabled', 'true'); } catch (e) {}
        keepAliveDiag.value = '保活运行中｜音频：' + (keepAliveAudioCtx ? keepAliveAudioCtx.state : '不可用')
          + (_isIOSDevice() ? ('｜静音音频：' + (keepAliveAudioEl ? '已加载' : '不可用')) : '')
          + '｜静音视频：' + (keepAliveVideo ? '已加载' : '不可用')
          + '｜唤醒锁：' + (wakeLockSentinel ? '已获取' : (hasWakeLock.value ? '申请中' : '不支持'));
        if (!silent) showNotification('后台保活', _isIOSDevice()
          ? '已启动多重后台保活（静音音频 + 音频 + 静音视频 + 唤醒锁）'
          : '已启动后台保活（音频 + 静音视频 + 唤醒锁）');
      } catch (e) {
        console.warn('后台保活启动异常:', e);
        if (!continueRestart) showNotification('后台保活', '当前环境不支持保活音频，已尽力保持后台活跃');
      }
    };

    const stopBackgroundKeepAlive = () => {
      keepAliveActive.value = false;
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
      if (_kaWatchdog) {
        clearTimeout(_kaWatchdog);
        _kaWatchdog = null;
      }
      if (keepAliveOscillator) {
        try { keepAliveOscillator.stop(); keepAliveOscillator.disconnect(); } catch (e) {}
        keepAliveOscillator = null;
      }
      if (keepAliveGain) {
        try { keepAliveGain.disconnect(); } catch (e) {}
        keepAliveGain = null;
      }
      if (keepAliveAudioCtx) {
        try { keepAliveAudioCtx.close(); } catch (e) {}
        keepAliveAudioCtx = null;
      }
      if (keepAliveVideo) {
        try { keepAliveVideo.pause(); keepAliveVideo.removeAttribute('src'); keepAliveVideo.load(); } catch (e) {}
        try { keepAliveVideo.parentNode && keepAliveVideo.parentNode.removeChild(keepAliveVideo); } catch (e) {}
        keepAliveVideo = null;
      }
      if (keepAliveVideoUrl) {
        try { URL.revokeObjectURL(keepAliveVideoUrl); } catch (e) {}
        keepAliveVideoUrl = null;
      }
      if (keepAliveAudioEl) {
        try { keepAliveAudioEl.pause(); keepAliveAudioEl.removeAttribute('src'); keepAliveAudioEl.load(); } catch (e) {}
        try { keepAliveAudioEl.parentNode && keepAliveAudioEl.parentNode.removeChild(keepAliveAudioEl); } catch (e) {}
        keepAliveAudioEl = null;
      }
      try {
        if (_isIOSDevice() && 'mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
          navigator.mediaSession.metadata = null;
        }
      } catch (e) {}
      if (wakeLockSentinel) {
        try { wakeLockSentinel.release(); } catch (e) {}
        wakeLockSentinel = null;
      }
      try { localStorage.setItem('an_keep_alive_enabled', 'false'); } catch (e) {}
      keepAliveDiag.value = '保活已停止';
      showNotification('后台保活', '已停止后台保活');
    };

    // ══ 保活自愈：从后台回到前台立刻把保活拉起来，不用等用户再点一次 ══
    // 每一步都单独 try/catch：iOS 恢复瞬间音频/视频/媒体会话任意一步抛错都不能冒泡，
    // 否则会把「回到前台」这个事件回调搞挂，表现为界面卡死、点不动。
    const _resumeKeepAliveIfNeeded = () => {
      try {
        if (!keepAliveActive.value) return;
        if (keepAliveAudioCtx) {
          try {
            if (keepAliveAudioCtx.state === 'closed') {
              keepAliveAudioCtx = null;
            } else {
              if (keepAliveAudioCtx.state === 'suspended') {
                try {
                  const _r = keepAliveAudioCtx.resume();
                  if (_r && _r.catch) _r.catch(() => {});
                } catch (e) {}
              }
              _createKeepAliveTone(keepAliveAudioCtx);
            }
          } catch (e) {}
        }
        if (keepAliveVideo && keepAliveVideo.paused) {
          try {
            const _pv = keepAliveVideo.play();
            if (_pv && _pv.catch) _pv.catch(() => {});
          } catch (e) {}
        }
        if (keepAliveAudioEl && keepAliveAudioEl.paused) {
          try { _playKeepAliveAudioEl(); } catch (e) {}
        }
        try { _keepAliveMediaSession(); } catch (e) {}
        try { _requestWakeLock(); } catch (e) {}
      } catch (e) {
        console.warn('恢复保活(子)异常:', e);
      }
    };

    // ══ 回到前台时把定时器拉起来，并让调度器立刻跑一次（只发「已经到点、还没发」的，不凭空补假消息）══
    // 一次「回到前台」通常会接连触发 visibilitychange + focus + pageshow，
    // 统一走 _kaOnResume：防抖（1.5s 内只完整自愈一次）+ 全 try/catch + 重活延迟到下一帧，
    // 避免 iOS 恢复瞬间反复 createOscillator / resume 把音频图搞崩、把界面楔死。
    let _kaLastResumeAt = 0;
    let _kaWedgeArmed = false;
    const _kaOnResume = () => {
      try {
        if (!keepAliveActive.value) return;
        _kaDegraded = false;
        _kaNextProbeAt = 0;
        const _now = Date.now();
        const _gap = _kaLastWatchdogAt ? _now - _kaLastWatchdogAt : 0;
        _kaLastWatchdogAt = _now;
        const _justResumed = (_now - _kaLastResumeAt) < 1500;
        _kaLastResumeAt = _now;
        if (!_justResumed) {
          try { _healKeepAlive(true); } catch (e) {}
          if (_gap > 6000) {
            _kaSuspendDetected++;
            try { keepAliveDiag.value = '检测到后台曾被系统挂起，已自动恢复（第 ' + _kaSuspendDetected + ' 次）'; } catch (e) {}
          }
        }
        _resumeKeepAliveIfNeeded();
        // 调度 / 扫红包这类重活挪到下一个事件循环，不占着恢复这一帧，降低 iOS 恢复卡死概率
        setTimeout(() => {
          try { _atTimeFlush(); } catch (e) {}
          try { _proactiveRun(); } catch (e) {}
          try { _0x540b4e(); } catch (e) {}
        }, 0);
        _kaArmWedgeRecovery();
      } catch (e) {
        console.warn('恢复保活异常:', e);
      }
    };
    // 卡死兜底：恢复后若心跳长时间没刷新（主线程被楔死 / 触摸事件不投递），
    // 自动重载一次自救，免得用户只能手动把后台全删掉重进。同一会话只救一次，避免循环。
    const _kaArmWedgeRecovery = () => {
      try {
        if (_kaWedgeArmed) return;
        _kaWedgeArmed = true;
        setTimeout(() => {
          _kaWedgeArmed = false;
          try {
            if (!keepAliveActive.value) return;
            const _since = _kaLastWatchdogAt ? (Date.now() - _kaLastWatchdogAt) : 0;
            if (_since > 10000) {
              /* v1.0.186 录屏 / 选文件 / 选视频期间绝不整页重载，否则会被甩回聊天主界面 */
              if (_anMediaGuardOn()) { _kaLastWatchdogAt = Date.now(); return; }
              if (!sessionStorage.getItem('an_ka_wedge_reloaded')) {
                sessionStorage.setItem('an_ka_wedge_reloaded', '1');
                location.reload();
              }
            }
          } catch (e) {}
        }, 6000);
      } catch (e) {}
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') {
        _kaOnResume();
      }
    });
    window.addEventListener('blur', () => {
      // 切到其他 App / 失去焦点：有些 WebView 不触发 visibilitychange，这里兜底
      try { _anSaveUiState(); } catch (e) {}
      if (!_isIOSDevice() || !keepAliveActive.value) return;
      _kaLastWatchdogAt = Date.now();
      try { _healKeepAlive(true); } catch (e) {}
      try { _atTimeFlush(); } catch (e) {}
      try { _proactiveRun(); } catch (e) {}
    });
    window.addEventListener('focus', () => {
      _kaOnResume();
    });
    // iOS / Safari 从后台内存恢复（bfcache）时不一定触发 visibilitychange，这里再补一次
    window.addEventListener('pageshow', _e => {
      if (_e && _e.persisted) {
        _kaOnResume();
      }
    });

    // ══ 自动开启：只要「页面启动时自动恢复保活」开着，第一次点击/触摸就自动启动保活 ══
    //    iOS 要求音频必须由用户手势启动，所以不能直接在加载时启动，只能等第一次点击/触摸。
    //    以前还额外要求「上次退出时保活是开着的」，等于从没开过的用户永远要手动点一次；
    //    现在只要开关开着就会自动开，确保后台通知（消息 + 朋友圈）始终有活可保。
    if (keepAliveAutoStart.value) {
      // 顺带加一个轮询：有些 WebView 里 click 事件不冒泡到 window，用轮询兜底更保险
      let _kaArmed = true;
      const _resumeKaOnce = () => {
        if (!_kaArmed) return;
        _kaArmed = false;
        startBackgroundKeepAlive(true);
        window.removeEventListener('click', _resumeKaOnce, true);
        window.removeEventListener('touchstart', _resumeKaOnce, true);
        window.removeEventListener('pointerdown', _resumeKaOnce, true);
        window.removeEventListener('keydown', _resumeKaOnce, true);
      };
      window.addEventListener('click', _resumeKaOnce, true);
      window.addEventListener('touchstart', _resumeKaOnce, true);
      window.addEventListener('pointerdown', _resumeKaOnce, true);
      window.addEventListener('keydown', _resumeKaOnce, true);
    }

    // ═══════════════════════════════════════════════════════════════
    //  全局搜字卡：输入关键词 → 自动定位分组 / 字卡，并可左右逐条跳转
    //  scope: 'lib'(私人/群聊字卡库) 'pyq'(公共评论字卡库) 'poke'(私人拍一拍) 'gpoke'(群聊拍一拍)
    // ═══════════════════════════════════════════════════════════════
    const _gcQ = ref("");
    const _gcHits = ref([]);
    const _gcIdx = ref(-1);
    const _gcScope = ref("");
    let _gcMarked = null;
    const _gcTotal = computed(() => _gcHits.value.length);
    const _gcKeyOf = _h => _h.gid ? ("gc:" + _h.gid + ":" + _h.ii) : ("gc:" + (_h.sk || "") + ":" + (_h.si || 0) + ":" + _h.ii);
    const _gcGroupHitKeys = computed(() => {
      const _o = {};
      if (_gcScope.value !== "lib" && _gcScope.value !== "pyq") return _o;
      _gcHits.value.forEach(_h => { if (_h.gid) _o[_gcKeyOf(_h)] = 1; });
      return _o;
    });
    const _gcFlatHitKeys = computed(() => {
      const _o = {};
      if (_gcScope.value !== "poke" && _gcScope.value !== "gpoke") return _o;
      _gcHits.value.forEach(_h => { if (!_h.gid) _o[_gcKeyOf(_h)] = 1; });
      return _o;
    });
    const _gcDropMark = () => {
      if (_gcMarked) {
        try { _gcMarked.classList.remove("gc-flash"); } catch (e) {}
        _gcMarked = null;
      }
    };
    const _gcScrollToKey = _key => {
      const _tryFind = () => {
        const _el = document.querySelector('[data-gci="' + _key + '"]');
        if (!_el) return false;
        if (_gcMarked && _gcMarked !== _el) {
          try { _gcMarked.classList.remove('gc-flash'); } catch (e) {}
        }
        try { _el.classList.add('gc-flash'); } catch (e) {}
        _gcMarked = _el;
        try { _el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {
          try { _el.scrollIntoView(); } catch (e2) {}
        }
        const _hh = _gcHits.value[_gcIdx.value];
        const _gg = _hh && _hh.gid;
        if (_gg) {
          const _tab = document.querySelector('[data-gctab="' + _gg + '"]');
          if (_tab) {
            try { _tab.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); } catch (e) {}
          }
        }
        return true;
      };
      if (_tryFind()) { return; }
      // 虚拟滚动下目标字卡可能还没画出来：先把它滚进可视窗口，渲染后再定位高亮
      try {
        const _hit = _gcHits.value[_gcIdx.value];
        if (_hit && typeof _hit.ii === 'number') {
          const _target = Math.max(0, _hit.ii * 42 - 60);
          const _list = document.querySelector('.card-lib-list');
          if (_list) {
            if (getComputedStyle(_list).overflowY === 'auto') {
              _list.scrollTop = _target;
            } else {
              const _host = _list.closest('.sub-page-scroll');
              if (_host) {
                const _lr = _list.getBoundingClientRect();
                const _hr = _host.getBoundingClientRect();
                _host.scrollTop += (_target - Math.max(0, _hr.top - _lr.top));
              }
            }
          }
          _anVScrollTop.value = _target;
          nextTick(() => setTimeout(_tryFind, 80));
        }
      } catch (e) {}
      return;
      const _el = document.querySelector('[data-gci="' + _key + '"]');
      if (!_el) return;
      if (_gcMarked && _gcMarked !== _el) {
        try { _gcMarked.classList.remove("gc-flash"); } catch (e) {}
      }
      try { _el.classList.add("gc-flash"); } catch (e) {}
      _gcMarked = _el;
      try { _el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {
        try { _el.scrollIntoView(); } catch (e2) {}
      }
      const _h = _gcHits.value[_gcIdx.value];
      const _gid = _h && _h.gid;
      if (_gid) {
        const _tab = document.querySelector('[data-gctab="' + _gid + '"]');
        if (_tab) {
          try { _tab.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); } catch (e) {}
        }
      }
    };
    const _gcBuild = _scope => {
      const _q = (_gcQ.value || "").trim().toLowerCase();
      const _out = [];
      if (!_q) return _out;
      if (_scope === "lib" || _scope === "pyq") {
        const _c = _0x4093ab.value;
        const _groups = _scope === "lib" ? (((_c && _c.groups) || [])) : ((_0x4a1026.peerGroups) || []);
        _groups.forEach(_g => {
          if (!_g) return;
          (_g.items || []).forEach((_it, _ii) => {
            const _t = String((_it && _it.text != null) ? _it.text : "").toLowerCase();
            if (_t.indexOf(_q) >= 0) _out.push({ gid: _g.id, ii: _ii });
          });
        });
      } else {
        const _cf = ((_0x4093ab.value || {}).config) || {};
        let _secs = [];
        if (_scope === "poke") {
          _secs = [
            { sk: "poke", si: 0, list: _cf.pokeCards || [] },
            { sk: "poke", si: 1, list: _cf.userPokeCards || [] }
          ];
        } else if (_scope === "gpoke") {
          _secs = [
            { sk: "gpoke", si: 0, list: _cf.groupPokeToUserCards || [] },
            { sk: "gpoke", si: 1, list: _cf.groupPokeMemberCards || [] },
            { sk: "gpoke", si: 2, list: _cf.userPokeCards || [] }
          ];
        }
        _secs.forEach(_sec => {
          (_sec.list || []).forEach((_t, _ii) => {
            if (String(_t == null ? "" : _t).toLowerCase().indexOf(_q) >= 0) {
              _out.push({ sk: _sec.sk, si: _sec.si, ii: _ii });
            }
          });
        });
      }
      return _out;
    };
    const _gcGo = _i => {
      const _hits = _gcHits.value;
      if (!_hits.length) return;
      const _n = _hits.length;
      _i = ((_i % _n) + _n) % _n;
      _gcIdx.value = _i;
      const _h = _hits[_i];
      const _scope = _gcScope.value;
      if (_h.gid) {
        if (_scope === "lib") {
          if (_0x4b8a60.value !== _h.gid) _0x4b8a60.value = _h.gid;
        } else if (_scope === "pyq") {
          if (_0x9d31c0.value !== _h.gid) _0x9d31c0.value = _h.gid;
        }
      }
      const _key = _gcKeyOf(_h);
      nextTick(() => { setTimeout(() => _gcScrollToKey(_key), 40); });
    };
    const gcInput = (_scope, _ev) => {
      const _v = (_ev && _ev.target) ? _ev.target.value : "";
      _gcQ.value = _v;
      _gcScope.value = _scope;
      _gcDropMark();
      if (!String(_v).trim()) {
        _gcHits.value = [];
        _gcIdx.value = -1;
        return;
      }
      // 与原有「搜索字卡」筛选框互斥：避免两套过滤同时生效，导致目标字卡被筛掉看不到
      if (_scope === "lib") {
        if (_0x221127.value) _0x221127.value = "";
        if (_0x5c0a1e.value !== "current") _0x5c0a1e.value = "current";
      } else if (_scope === "pyq") {
        if (_0x6c2b9e.value) _0x6c2b9e.value = "";
        if (_0x4f7a2d.value !== "current") _0x4f7a2d.value = "current";
      }
      const _hits = _gcBuild(_scope);
      _gcHits.value = _hits;
      _gcIdx.value = _hits.length ? 0 : -1;
      if (_hits.length) _gcGo(0);
    };
    const gcNext = () => { if (_gcHits.value.length) _gcGo(_gcIdx.value + 1); };
    const gcPrev = () => { if (_gcHits.value.length) _gcGo(_gcIdx.value - 1); };
    const gcClear = _scope => {
      _gcQ.value = "";
      _gcHits.value = [];
      _gcIdx.value = -1;
      if (_scope) _gcScope.value = _scope;
      _gcDropMark();
    };


    /* ══════════════════════════════════════════════════════════════════════
       v1.0.67：问卷 / 写信回信 / 一起听歌
       配置统一挂在 globalConfig.v67，随原有 persist() 一起落盘与导出。
       音频与封面等二进制走独立 IndexedDB，不经过 JSON 序列化。
       ══════════════════════════════════════════════════════════════════════ */
    const V67_DEF = () => ({
      poll: { minVal: 30, minUnit: "s", maxVal: 3, maxUnit: "m", multi: false, showVoters: true, perChat: {} },
      letter: {
        targetId: "", replyEnabled: true,
        replyMin: 1, replyMinUnit: "m", replyMax: 5, replyMaxUnit: "m",
        replyCardMin: 1, replyCardMax: 3, replyCombine: false, replyCombineRate: 50,
        autoEnabled: false,
        autoMin: 30, autoMinUnit: "m", autoMax: 90, autoMaxUnit: "m",
        autoCardMin: 1, autoCardMax: 3, autoCombine: false, autoCombineRate: 50,
        paperStyle: "gray", paperImg: ""
      },
      music: {
        songs: [], defaultCover: "",
        inviteEnabled: false, inviteRate: 50, inviteGap: 30, inviteGapUnit: "m",
        acceptRate: 70, forceAccept: false,
        replyMin: 1, replyMinUnit: "m", replyMax: 5, replyMaxUnit: "m",
        perChat: {}
      },
      nextAutoLetter: 0, nextInvite: 0, letterReplies: [], inviteReplies: [],
      pollHistory: [], letterThreads: []
    });
    const _v67Fill = (o, d) => {
      if (!o || typeof o !== "object") { return JSON.parse(JSON.stringify(d)); }
      Object.keys(d).forEach(k => {
        if (d[k] && typeof d[k] === "object" && !Array.isArray(d[k])) { o[k] = _v67Fill(o[k], d[k]); }
        else if (o[k] === undefined) { o[k] = d[k]; }
      });
      return o;
    };
    _0x2414f4.v67 = _v67Fill(_0x2414f4.v67, V67_DEF());
    /* 存档 / 导入会把 v67 整个换成一个旧对象：一换就补齐，
       否则邮件往来、问卷记录这些后来的字段会变成 undefined，寄信发问卷会当场报错 */
    watch(() => _0x2414f4.v67, v => { if (v && typeof v === "object") { _v67Fill(v, V67_DEF()); } }, { flush: "sync" });
    /* v1.0.70：一起听的两处时间改成「最短～最长」，单位只留分钟 / 小时；
       老档里存的是秒或单个间隔，这里一并换过来，免得下拉显示空白。 */
    (() => {
      const M = _0x2414f4.v67 && _0x2414f4.v67.music;
      if (!M) { return; }
      if (M.replyMinUnit === "s") {
        M.replyMin = Math.max(1, Math.round((Number(M.replyMin) || 3) / 60));
        M.replyMinUnit = "m";
      }
      if (M.replyMaxUnit === "s") {
        M.replyMax = Math.max(1, Math.round((Number(M.replyMax) || 15) / 60));
        M.replyMaxUnit = "m";
      }
      Object.keys(M.perChat || {}).forEach(k => {
        const p = M.perChat[k];
        if (!p) { return; }
        if (p.gap !== undefined && p.gap !== null && (p.gapMin === undefined || p.gapMin === null)) {
          p.gapMin = p.gap;
          p.gapMax = p.gap;
          p.gapMinUnit = p.gapUnit || "m";
          p.gapMaxUnit = p.gapUnit || "m";
        }
        delete p.gap;
        delete p.gapUnit;
      });
    })();
    /* 只读取用：不写配置，渲染时安全 */
    const _v67Raw = () => (_0x2414f4.v67 && typeof _0x2414f4.v67 === "object") ? _0x2414f4.v67 : V67_DEF();
    /* 动手前取用：旧档 / 导入恢复里缺的字段（信件往来、问卷记录这些）一并补齐 */
    const _v67C = () => {
      if (!_0x2414f4.v67 || typeof _0x2414f4.v67 !== "object") { _0x2414f4.v67 = V67_DEF(); return _0x2414f4.v67; }
      return _v67Fill(_0x2414f4.v67, V67_DEF());
    };
    const v67 = computed(() => _0x2414f4.v67 || V67_DEF());
    const v67Save = () => { _0x3104df(); };
    const v67Now = ref(Date.now());
    const _v67Id = p => p + "_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 1e6).toString(36);
    const _v67Chats = () => [...(_0x490961.value || []), ...(_0x12a8cd.value || [])];
    const v67Chats = computed(() => _v67Chats());
    const _v67Find = id => _v67Chats().find(c => c.id === id) || null;
    const _v67Ms = (v, u) => Math.max(1000, (Math.max(0, Number(v) || 0)) * (u === "h" ? 3600000 : u === "m" ? 60000 : 1000));
    const _v67RangeMs = (a, au, b, bu) => {
      const x = _v67Ms(a, au), y = _v67Ms(b, bu);
      return Math.min(x, y) + Math.random() * Math.abs(y - x);
    };
    const _v67Scroll = () => { try { _0x2a7cbe(); } catch (e) {} };
    const _v67Push = (chat, o) => {
      if (!chat) { return null; }
      if (!Array.isArray(chat.messages)) { chat.messages = []; }
      const m = Object.assign({ id: _v67Id("v67"), ts: Date.now(), state: "sent" }, o);
      chat.messages.push(m);
      chat.sessionDeleted = false;
      _v67Scroll();
      /* v1.0.103：卡片也是我发出去的消息，同样到点标已读，避免只有单勾 */
      if (m.from === "me") {
        setTimeout(() => {
          const _v67rd = (chat.messages || []).find(_v67x => _v67x.id === m.id);
          if (_v67rd && _v67rd.state === "sent") { _v67rd.state = "read"; }
        }, Math.random() * 1500 + 800);
      }
      _0x3104df();
      return m;
    };
    const _v67MemberName = mid => {
      const c = (_0x490961.value || []).find(x => x.id === mid);
      return c ? c.name : "群成员";
    };

    /* ── 独立的音频 / 封面媒体库（IndexedDB 存 Blob） ── */
    class AnV67Media {
      constructor() { this.db = null; this.ready = this._open(); }
      _open() {
        return new Promise(res => {
          let rq;
          try { rq = indexedDB.open("AnV67_media", 1); } catch (e) { res(null); return; }
          rq.onupgradeneeded = e => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains("blobs")) { db.createObjectStore("blobs"); }
          };
          rq.onsuccess = e => { this.db = e.target.result; res(this.db); };
          rq.onerror = () => res(null);
        });
      }
      async put(id, file) {
        const db = await this.ready;
        if (!db) { return null; }
        let buf;
        try { buf = await file.arrayBuffer(); } catch (e) { return null; }
        return new Promise(res => {
          const tx = db.transaction("blobs", "readwrite");
          tx.objectStore("blobs").put({ buf: buf, type: file.type || "application/octet-stream" }, id);
          tx.oncomplete = () => res(id);
          tx.onerror = () => res(null);
        });
      }
      async url(id) {
        if (!id) { return ""; }
        const db = await this.ready;
        if (!db) { return ""; }
        return new Promise(res => {
          const tx = db.transaction("blobs", "readonly");
          const rq = tx.objectStore("blobs").get(id);
          rq.onsuccess = () => {
            const r = rq.result;
            res(r && r.buf ? URL.createObjectURL(new Blob([r.buf], { type: r.type || "application/octet-stream" })) : "");
          };
          rq.onerror = () => res("");
        });
      }
      async del(id) {
        const db = await this.ready;
        if (!db || !id) { return; }
        return new Promise(res => {
          const tx = db.transaction("blobs", "readwrite");
          tx.objectStore("blobs").delete(id);
          tx.oncomplete = () => res();
          tx.onerror = () => res();
        });
      }
    }
    const _v67Media = new AnV67Media();
    const _v67ImgData = file => new Promise(res => {
      const fr = new FileReader();
      fr.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, 320 / Math.max(1, im.width, im.height));
          const cv = document.createElement("canvas");
          cv.width = Math.max(1, Math.round(im.width * k));
          cv.height = Math.max(1, Math.round(im.height * k));
          try {
            cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
            res(cv.toDataURL("image/jpeg", 0.82));
          } catch (e) { res(""); }
        };
        im.onerror = () => res("");
        im.src = fr.result;
      };
      fr.onerror = () => res("");
      fr.readAsDataURL(file);
    });

    /* ── 问卷 / 选项问答 ── */
    const pollDlg = ref(false);
    const pollSettingsOpen = ref(false);
    const letterSettingsOpen = ref(false);
    const pollForm = reactive({ q: "", opts: ["", ""], minVal: 30, minUnit: "s", maxVal: 3, maxUnit: "m", multi: false, showVoters: true, memberIds: [] });
    /* 群聊里可以只点名让谁答；不点名（或全清空）就是每个成员各答一次 */
    const pollTargetIsGroup = computed(() => !!(((_0x4093ab.value || {}).isGroup)));
    const pollMembers = computed(() => {
      const c = _0x4093ab.value;
      if (!c || !c.isGroup) { return []; }
      return (c.memberIds || []).map(id => ({ id: id, name: _v67MemberName(id) }));
    });
    const pollToggleMember = id => {
      const i = pollForm.memberIds.indexOf(id);
      if (i >= 0) { pollForm.memberIds.splice(i, 1); } else { pollForm.memberIds.push(id); }
    };
    const pollAllMembers = () => { pollForm.memberIds = pollMembers.value.map(m => m.id); };
    const pollNoMember = () => { pollForm.memberIds = []; };
    const openPollDlg = () => {
      const p = pollCfgOf((_0x4093ab.value || {}).id || "");
      pollForm.q = "";
      pollForm.opts = ["", ""];
      pollForm.minVal = p.minVal; pollForm.minUnit = p.minUnit;
      pollForm.maxVal = p.maxVal; pollForm.maxUnit = p.maxUnit;
      pollForm.multi = !!p.multi; pollForm.showVoters = !!p.showVoters;
      const c0 = _0x4093ab.value;
      pollForm.memberIds = (c0 && c0.isGroup) ? ((c0.memberIds || []).slice()) : [];
      pollSettingsOpen.value = false;
      pollDlg.value = true;
    };
    /* v1.0.73：问卷的时间设置按会话各存一套，私聊与群聊之间也不互通 */
    const pollChatId = computed(() => (_0x4093ab.value || {}).id || "");
    const pollChatName = computed(() => (_0x4093ab.value || {}).name || "这个会话");
    const _pollCfgDef = () => ({ minVal: 30, minUnit: "s", maxVal: 3, maxUnit: "m", multi: false, showVoters: true });
    const pollCfgOf = id => {
      const P0 = _v67Raw().poll || {};
      const m = (P0.perChat && typeof P0.perChat === "object") ? P0.perChat : {};
      return Object.assign(_pollCfgDef(), m[id] || {});
    };
    const pollSaveCfg = () => {
      const C = _v67C();
      const id = pollChatId.value;
      if (!id) { anAlert("提示", "先进入一个会话再保存"); return; }
      if (!C.poll.perChat || typeof C.poll.perChat !== "object") { C.poll.perChat = {}; }
      C.poll.perChat[id] = { minVal: pollForm.minVal, minUnit: pollForm.minUnit,
        maxVal: pollForm.maxVal, maxUnit: pollForm.maxUnit,
        multi: !!pollForm.multi, showVoters: !!pollForm.showVoters };
      v67Save();
      anAlert("已保存", "这份设置只在「" + pollChatName.value + "」生效，别的私聊、群聊各是各的。");
    };
    const pollAddOpt = () => { pollForm.opts.push(""); };
    const pollDelOpt = i => { if (pollForm.opts.length > 2) { pollForm.opts.splice(i, 1); } };
    const pollSend = () => {
      const q = String(pollForm.q || "").trim();
      const opts = pollForm.opts.map(x => String(x || "").trim()).filter(Boolean).map((t, i) => ({ id: "o" + i, text: t }));
      if (!q) { anAlert("提示", "先写一下问卷题目吧"); return; }
      if (opts.length < 2) { anAlert("提示", "至少要有两个选项"); return; }
      const chat = _0x4093ab.value;
      if (!chat) { anAlert("提示", "先进入一个聊天，再发问卷"); return; }
      const C = _v67C();
      if (!Array.isArray(C.pollHistory)) { C.pollHistory = []; }
      /* 先把问卷页收起来：后面写卡、写记录再出岔子，也不会把弹窗挂在屏幕上 */
      pollDlg.value = false;
      pollSettingsOpen.value = false;
      const now = Date.now();
      const lo = Math.min(_v67Ms(pollForm.minVal, pollForm.minUnit), _v67Ms(pollForm.maxVal, pollForm.maxUnit));
      const hi = Math.max(_v67Ms(pollForm.minVal, pollForm.minUnit), _v67Ms(pollForm.maxVal, pollForm.maxUnit));
      let members;
      if (chat.isGroup) {
        const all = (chat.memberIds || []).slice();
        const want = (pollForm.memberIds || []).filter(id => all.indexOf(id) >= 0);
        /* 一个都没点名 = 全员作答；全清空也按全员算，不会出现没人答 */
        members = want.length ? want : all;
        if (!members.length) { members = ["peer"]; }
      } else {
        members = ["peer"];
      }
      const voters = {};
      members.forEach(mid => {
        voters[mid] = {
          at: now + lo + Math.random() * Math.max(0, hi - lo),
          done: false, picked: [], late: false,
          name: chat.isGroup ? _v67MemberName(mid) : (chat.name || "对方")
        };
      });
      const pollMsg = _v67Push(chat, {
        from: "me", kind: "v67card", cardType: "poll", body: "[问卷] " + q,
        q: q, opts: opts, multi: !!pollForm.multi, showVoters: !!pollForm.showVoters,
        isGroup: !!chat.isGroup, voters: voters, myPick: [],
        deadlineAt: now + hi, closed: false
      });
      _v67PollOpen.add({ chat: chat, m: pollMsg });
      C.pollHistory.push({
        id: pollMsg.id, chatId: chat.id, chatName: chat.name || "未命名",
        q: q, opts: opts.map(o => o.text), ts: now,
        minMs: lo, maxMs: hi, multi: !!pollForm.multi, isGroup: !!chat.isGroup,
        memberIds: chat.isGroup ? members.slice() : [],
        memberNames: chat.isGroup ? members.map(mid => _v67MemberName(mid)) : [],
        closed: false, replies: []
      });
      /* 发出去的这一套就记在当前会话上，下次打开这个会话还是这一套；
         别的会话（私聊 / 群聊）互不干扰 */
      if (!C.poll.perChat || typeof C.poll.perChat !== "object") { C.poll.perChat = {}; }
      C.poll.perChat[chat.id] = { minVal: pollForm.minVal, minUnit: pollForm.minUnit,
        maxVal: pollForm.maxVal, maxUnit: pollForm.maxUnit,
        multi: !!pollForm.multi, showVoters: !!pollForm.showVoters };
      v67Save();
    };
    const pollVote = (msg, oid) => {
      if (msg.closed) { return; }
      if (!Array.isArray(msg.myPick)) { msg.myPick = []; }
      if (msg.multi) {
        const i = msg.myPick.indexOf(oid);
        if (i >= 0) { msg.myPick.splice(i, 1); } else { msg.myPick.push(oid); }
      } else {
        msg.myPick = msg.myPick.length === 1 && msg.myPick[0] === oid ? [] : [oid];
      }
      v67Save();
    };
    const pollCount = (msg, oid) => {
      let n = (msg.myPick || []).indexOf(oid) >= 0 ? 1 : 0;
      Object.keys(msg.voters || {}).forEach(k => { if ((msg.voters[k].picked || []).indexOf(oid) >= 0) { n++; } });
      return n;
    };
    const pollTotal = msg => Object.keys(msg.voters || {}).length + 1;
    const pollAnswered = msg => Object.keys(msg.voters || {}).filter(k => msg.voters[k].done).length;
    const v67FmtLeft = msg => {
      if (msg.closed) { return "已截止"; }
      const d = Math.max(0, (msg.deadlineAt || 0) - v67Now.value);
      if (d <= 0) { return "正在收卷"; }
      if (d < 60000) { return "还剩约 " + Math.ceil(d / 1000) + " 秒"; }
      const m = Math.ceil(d / 60000);
      return m > 60 ? "还剩约 " + Math.ceil(m / 60) + " 小时" : "还剩约 " + m + " 分钟";
    };
    const _v67PollOpen = new Set();
    const _v67PollReindex = () => {
      _v67PollOpen.clear();
      _v67Chats().forEach(chat => {
        (chat.messages || []).forEach(m => {
          if (m && m.kind === "v67card" && m.cardType === "poll" && !m.closed) {
            _v67PollOpen.add({ chat: chat, m: m });
          }
        });
      });
    };
    const _v67FairInt = _n => {
      const _max = Math.max(1, Number(_n) || 1);
      try {
        const _cr = window.crypto || window.msCrypto;
        if (_cr && typeof _cr.getRandomValues === "function") {
          const _a = new Uint32Array(1);
          const _lim = 4294967296 - (4294967296 % _max);
          let _v = 0;
          do { _cr.getRandomValues(_a); _v = _a[0]; } while (_v >= _lim);
          return _v % _max;
        }
      } catch (e) {}
      return Math.floor(Math.random() * _max);
    };
    let _v67PollIdxAt = 0;
    const _v67PollTick = () => {
      const now = Date.now();
      if (!_v67PollIdxAt || now - _v67PollIdxAt > 30000) { _v67PollReindex(); _v67PollIdxAt = now; }
      Array.from(_v67PollOpen).forEach(_e => {
        const chat = _e.chat, m = _e.m;
        if (!chat || !Array.isArray(chat.messages) || chat.messages.indexOf(m) < 0 ||
            m.kind !== "v67card" || m.cardType !== "poll" || m.closed) {
          _v67PollOpen.delete(_e);
          return;
        }
        let changed = false;
        const ids = (m.opts || []).map(o => o.id);
        Object.keys(m.voters || {}).forEach(mid => {
          const v = m.voters[mid];
          if (v.done || now < v.at || !ids.length) { return; }
          // 每次作答都重新公平洗牌：每个选项机会一样，数据再多也不漏。
          const shuffled = ids.slice();
          for (let _si = shuffled.length - 1; _si > 0; _si--) {
            const _sj = _v67FairInt(_si + 1);
            const _st = shuffled[_si]; shuffled[_si] = shuffled[_sj]; shuffled[_sj] = _st;
          }
          const n = m.multi ? 1 + _v67FairInt(Math.min(2, shuffled.length)) : 1;
          v.picked = shuffled.slice(0, n);
          v.done = true;
          changed = true;
          const texts = v.picked.map(id => ((m.opts || []).find(o => o.id === id) || {}).text || "");
          const _ph = (_v67C().pollHistory || []).find(x => x.id === m.id);
          if (_ph) { _ph.replies.push({ name: v.name, text: texts.join("、"), ts: Date.now(), late: false }); }
          _v67Push(chat, {
            from: "them", kind: "v67card", cardType: "poll-reply",
            body: "[已选] " + texts.join("、"), pollId: m.id, q: m.q,
            pickedText: texts.join("、"), senderId: m.isGroup ? mid : "", senderName: v.name
          });
        });
        if (now >= (m.deadlineAt || 0)) {
          Object.keys(m.voters || {}).forEach(mid => {
            const v = m.voters[mid];
            if (!v.done) {
              v.done = true; v.late = true; v.picked = [];
              const _ph2 = (_v67C().pollHistory || []).find(x => x.id === m.id);
              if (_ph2) { _ph2.replies.push({ name: v.name, text: "超时未选", ts: Date.now(), late: true }); }
            }
          });
          m.closed = true;
          const _ph3 = (_v67C().pollHistory || []).find(x => x.id === m.id);
          if (_ph3) { _ph3.closed = true; }
          changed = true;
        }
        if (changed) { v67Save(); }
        if (m.closed) { _v67PollOpen.delete(_e); }
      });
    };

    /* ── 写信回信 / 电子信 ── */
    const letterDraft = ref("");
    const letterTargetId = ref("");
    watch(v67Chats, list => {
      if (!letterTargetId.value && list && list.length) { letterTargetId.value = list[0].id; }
    }, { immediate: true });
    /* 寄给谁，信的抬头上就写谁的名字 */
    const letterTargetName = computed(() => {
      const c = (_v67Chats() || []).find(x => x.id === letterTargetId.value);
      return (c && c.name) || "对方";
    });
    const letterToggle = msg => { msg._open = !msg._open; v67Save(); };
    const _v67PickText = (chat, which) => {
      const L = _v67C().letter;
      const pre = which === "reply" ? "reply" : "auto";
      const mn = Math.max(1, Number(L[pre + "CardMin"]) || 1);
      const mx = Math.max(mn, Number(L[pre + "CardMax"]) || mn);
      const n = mn + Math.floor(Math.random() * (mx - mn + 1));
      let pool = [];
      try {
        (_cardListsOf(chat) || []).forEach(list => { pool = pool.concat(list); });
      } catch (e) {}
      let picks = [];
      if (pool.length) {
        /* v1.0.103：设置几条就正好几条——卡池不够就一轮一轮重新洗过再接着取，
           不再把同一串照原样循环粘贴，也不会比设置的少 */
        while (picks.length < n) {
          const sh = pool.slice();
          for (let _pk = sh.length - 1; _pk > 0; _pk--) {
            const _pj = Math.floor(Math.random() * (_pk + 1));
            const _pt = sh[_pk]; sh[_pk] = sh[_pj]; sh[_pj] = _pt;
          }
          for (let _pk = 0; _pk < sh.length && picks.length < n; _pk++) { picks.push(sh[_pk]); }
        }
        if (picks.length > n) { picks.length = n; }
      } else {
        picks = ["（这个会话的私人字卡库还是空的，先去加几条字卡吧）"];
      }
      const rate = Math.max(0, Math.min(100, Number(L[pre + "CombineRate"]) || 0));
      const combined = !!L[pre + "Combine"] && Math.random() * 100 < rate;
      return { text: combined ? picks.join("，") : picks.join("\n"), lines: picks, combined: combined };
    };
    const letterPaperSet = v => {
      const C = _v67C();
      C.letter.paperStyle = (v === "pink") ? "pink" : "gray";
      v67Save();
    };
    const letterPaperUpload = e => {
      const f = e.target.files && e.target.files[0];
      if (!f) { return; }
      e.target.value = "";
      const fr = new FileReader();
      fr.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, 1000 / Math.max(1, im.width, im.height));
          const cv = document.createElement("canvas");
          cv.width = Math.max(1, Math.round(im.width * k));
          cv.height = Math.max(1, Math.round(im.height * k));
          try {
            cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
            const C = _v67C();
            C.letter.paperImg = cv.toDataURL("image/jpeg", 0.8);
            v67Save();
          } catch (err) { anAlert("提示", "这张图读不出来，换一张试试"); }
        };
        im.onerror = () => anAlert("提示", "这张图打不开，换一张试试");
        im.src = fr.result;
      };
      fr.onerror = () => anAlert("提示", "文件读不出来，换一张试试");
      fr.readAsDataURL(f);
    };
    const letterPaperClear = () => {
      const C = _v67C();
      C.letter.paperImg = "";
      v67Save();
    };
    const letterPaperOf = t => (t && t.paper) || ((_v67Raw().letter || {}).paperStyle === "pink" ? "pink" : "gray");
    const letterSend = () => {
      const t = String(letterDraft.value || "").trim();
      if (!t) { anAlert("提示", "信还没写呢"); return; }
      const id = letterTargetId.value || (_v67Chats()[0] || {}).id || "";
      const chat = _v67Find(id);
      if (!chat) { anAlert("提示", "先添加一个联系人或群聊，再寄信"); return; }
      const C = _v67C();
      /* 老档里可能没有这两个数组，先兜住，别让寄信半路报错 */
      if (!Array.isArray(C.letterThreads)) { C.letterThreads = []; }
      if (!Array.isArray(C.letterReplies)) { C.letterReplies = []; }
      const nowL = Date.now();
      const th = {
        id: _v67Id("th"), chatId: id, chatName: chat.name || "未命名",
        startedBy: "me", mine: { text: t, ts: nowL }, theirs: null,
        rounds: [{ from: "me", text: t, ts: nowL }],
        paper: (_v67C().letter.paperStyle === "pink") ? "pink" : "gray",
        ts: nowL, done: false
      };
      C.letterThreads.push(th);
      /* 卡片上带全文，万一信箱被清过、聊天卡片还在，回信也能认回来并接在原信上 */
      _v67Push(chat, {
        from: "me", kind: "v67card", cardType: "letter-thread",
        body: "[信] " + t.slice(0, 40), text: t, threadId: th.id, _open: false
      });
      /* 信卡也算一条发出去的消息：对方按聊天设置回（字卡 / 表情包 / 红包 / 引用 / 已读不回 / 撤回） */
      try { _0xb6ae08(chat); } catch (e) {}
      C.letter.targetId = id;
      letterTargetId.value = id;
      letterDraft.value = "";
      let wait = "，等 TA 回信";
      if (C.letter.replyEnabled) {
        C.letterReplies.push({ threadId: th.id, chatId: id,
          at: nowL + _v67RangeMs(C.letter.replyMin, C.letter.replyMinUnit, C.letter.replyMax, C.letter.replyMaxUnit) });
      } else {
        wait = "（现在没开对方回信，要回信得去齿轮里打开）";
      }
      v67Save();
      anAlert("已寄出", "信已经送到「" + (chat.name || "对方") + "」那里了" + wait + "，去「信箱」能看到这一封。");
    };
    const _v67LetterTick = () => {
      const now = Date.now();
      const C = _v67C();
      const due = (C.letterReplies || []).filter(x => x.at <= now);
      if (due.length) {
        C.letterReplies = (C.letterReplies || []).filter(x => x.at > now);
        if (!Array.isArray(C.letterThreads)) { C.letterThreads = []; }
        due.forEach(d => {
          const chat = _v67Find(d.chatId);
          if (!chat) { return; }
          /* 写给群聊：群里每个成员都用各自的名字、各自的字卡库，在同一封下面回一封 */
          let memReplies = null;
          if (chat.isGroup && Array.isArray(chat.memberIds) && chat.memberIds.length) {
            memReplies = chat.memberIds.map(mid => {
              const mem = _0x490961.value.find(x => x.id === mid);
              return mem ? { name: mem.name, r: _v67PickText(mem, "reply") } : null;
            }).filter(Boolean);
            if (!memReplies.length) { memReplies = null; }
          }
          const r = memReplies ? memReplies[0].r : _v67PickText(chat, "reply");
          let th = C.letterThreads.find(t => t.id === d.threadId);
          if (!th && d.threadId) {
            /* 信箱被清过 / 老档丢了这一条：从聊天里那张卡把整封找回来，回信照样接在原信下面 */
            const src = (chat.messages || []).slice().reverse()
              .find(m => m.cardType === "letter-thread" && m.threadId === d.threadId);
            if (src) {
              const txt = String(src.text || src.body || "").replace(/^\[信\]\s*/, "");
              th = { id: d.threadId, chatId: chat.id, chatName: chat.name || "未命名",
                startedBy: "me", mine: { text: txt, ts: src.ts || now }, theirs: null,
                rounds: [{ from: "me", text: txt, ts: src.ts || now }],
                ts: src.ts || now, done: false };
              C.letterThreads.push(th);
            }
          }
          if (th) {
            /* 这一封已经往返过（或者已经封口）就不再接第二封回信，一封只来回一次 */
            if (th.done || th.theirs) { return; }
            if (!Array.isArray(th.rounds)) { th.rounds = []; }
            if (!th.rounds.length && th.mine) { th.rounds.push({ from: "me", text: th.mine.text, ts: th.mine.ts }); }
            if (memReplies) {
              memReplies.forEach(m => {
                th.rounds.push({ from: "them", name: m.name, text: m.r.text, ts: now, lines: m.r.lines, combined: m.r.combined });
              });
              th.theirs = { text: memReplies.map(m => m.name + "：" + m.r.text).join("\n"), ts: now, combined: false };
            } else {
              th.theirs = { text: r.text, ts: now, lines: r.lines, combined: r.combined };
              th.rounds.push({ from: "them", text: r.text, ts: now, lines: r.lines, combined: r.combined });
            }
            th.done = true;
          }
          /* 对方的回信在聊天里也发一张对应的卡，点开就能读 */
          _v67Push(chat, {
            from: "them", kind: "v67card", cardType: "letter-reply",
            body: "[回信] " + (memReplies ? memReplies[0].name + "：" + memReplies[0].r.text : r.text).slice(0, 40),
            text: memReplies ? memReplies.map(m => m.name + "：" + m.r.text).join("\n") : r.text,
            lines: r.lines, combined: r.combined, title: "对方回复了我的信", threadId: th ? th.id : (d.threadId || ""), _open: false
          });
        });
        v67Save();
      }
      const L = C.letter;
      /* v1.0.103：老存档里来信线程可能没有 startedBy，补一次，
         否则这封信在信封与读信页上会被当成「我寄出的信」，也就没有回信按钮 */
      (C.letterThreads || []).forEach(_th => {
        if (_th && !_th.startedBy) { _th.startedBy = letterStartedBy(_th); }
      });
      if (!L.autoEnabled) { C.nextAutoLetter = 0; return; }
      if (!C.nextAutoLetter) {
        C.nextAutoLetter = now + _v67RangeMs(L.autoMin, L.autoMinUnit, L.autoMax, L.autoMaxUnit);
        v67Save();
        return;
      }
      if (now < C.nextAutoLetter) { return; }
      C.nextAutoLetter = now + _v67RangeMs(L.autoMin, L.autoMinUnit, L.autoMax, L.autoMaxUnit);
      const chat = _v67Find(L.targetId || letterTargetId.value || (_v67Chats()[0] || {}).id || "");
      if (chat) {
        const r = _v67PickText(chat, "auto");
        const th = {
          id: _v67Id("th"), chatId: chat.id, chatName: chat.name || "未命名",
          startedBy: "them", mine: null,
          theirs: { text: r.text, ts: now, lines: r.lines, combined: r.combined },
          rounds: [{ from: "them", text: r.text, ts: now, lines: r.lines, combined: r.combined }],
          ts: now, done: false
        };
        C.letterThreads.push(th);
        _v67Push(chat, {
          from: "them", kind: "v67card", cardType: "letter-thread",
          body: "[来信] " + r.text.slice(0, 40), threadId: th.id, _open: false
        });
      }
      v67Save();
    };

    /* ── 一起听歌 ── */
    const musicForm = reactive({ name: "", url: "" });
    const musicInviteChatId = ref("");
    const player = reactive({ visible: false, expanded: false, songId: "", playing: false, cur: 0, dur: 0, x: 296, y: 380, src: "", name: "" });
    const _v67FitPlayer = () => {
      if (!player.expanded) { return; }
      const app = document.getElementById("app");
      const W = app ? Math.min(app.clientWidth || 390, 390) : 390;
      player.x = Math.min(Math.max(2, player.x), Math.max(2, W - 346));
    };
    let _v67Audio = null;
    let _v67WantPlay = false;
    const _v67SrcCache = {};
    const _v67EnsureAudio = () => {
      if (_v67Audio) { return _v67Audio; }
      _v67Audio = document.createElement("audio");
      /* iOS 上用 new Audio() 造出来的游离节点会被系统挂起：暂停、切歌按钮看着点了其实没反应。
         放进页面里并声明 playsinline，控制才一直有效。 */
      try {
        _v67Audio.setAttribute("playsinline", "");
        _v67Audio.setAttribute("webkit-playsinline", "");
        _v67Audio.preload = "auto";
        _v67Audio.style.display = "none";
        (document.body || document.documentElement).appendChild(_v67Audio);
      } catch (e) {}
      _v67Audio.addEventListener("timeupdate", () => { player.cur = _v67Audio.currentTime || 0; });
      _v67Audio.addEventListener("loadedmetadata", () => { player.dur = _v67Audio.duration || 0; });
      _v67Audio.addEventListener("ended", () => { _v67WantPlay = false; player.playing = false; musicNext(); });
      _v67Audio.addEventListener("play", () => { player.playing = true; });
      _v67Audio.addEventListener("pause", () => { player.playing = false; });
      return _v67Audio;
    };
    const musicFindSong = id => (_v67C().music.songs || []).find(s => s.id === id) || null;
    const musicCover = song => (song && song.cover) || _v67C().music.defaultCover || "";
    const _v67Resolve = async song => {
      if (!song) { return ""; }
      if (song.url) { return song.url; }
      if (song.mediaId) {
        if (_v67SrcCache[song.mediaId]) { return _v67SrcCache[song.mediaId]; }
        const _src = await _v67Media.url(song.mediaId);
        if (_src) { _v67SrcCache[song.mediaId] = _src; }
        return _src || "";
      }
      return "";
    };
    const _v67WarmAudio = async () => {
      const ss = (_v67C().music && _v67C().music.songs) || [];
      for (const s of ss) {
        if (!s || !s.mediaId || s.url || _v67SrcCache[s.mediaId]) { continue; }
        try { await _v67Resolve(s); } catch (e) {}
        await new Promise(r => setTimeout(r, 0));
      }
    };
    const _v67PlayCached = song => {
      if (!song) { return false; }
      const a = _v67EnsureAudio();
      const src = song.url || (song.mediaId ? _v67SrcCache[song.mediaId] : "") || "";
      if (!src) { return false; }
      if (a.src !== src) { a.src = src; }
      player.songId = song.id; player.name = song.name; player.src = src;
      player.visible = true; player.expanded = true;
      _v67FitPlayer();
      _v67WantPlay = true; player.playing = true;
      try {
        const _pr = a.play();
        if (_pr && typeof _pr.catch === "function") { _pr.catch(() => { _v67WantPlay = false; player.playing = false; }); }
      } catch (e) { _v67WantPlay = false; player.playing = false; }
      return true;
    };
    const musicPlay = async song => {
      const s = song || musicFindSong(player.songId);
      if (!s) { anAlert("提示", "歌曲库还是空的，先加一首歌吧"); return; }
      const a = _v67EnsureAudio();
      _v67WantPlay = true; player.playing = true;
      player.songId = s.id; player.name = s.name;
      player.visible = true; player.expanded = true;
      _v67FitPlayer();
      /* 直链歌曲：在点击这一帧里同步设地址并播放。iOS 只允许「用户点出来的那一下」播声音，
         先 await 再去 play 就已经被系统拦掉了，所以切歌按钮以前在苹果上完全没反应。 */
      if (s.url) {
        try {
          if (a.src !== s.url) { a.src = s.url; }
          player.src = s.url;
          const _pr = a.play();
          if (_pr && typeof _pr.catch === "function") { _pr.catch(() => { _v67WantPlay = false; player.playing = false; }); }
        } catch (e) { _v67WantPlay = false; player.playing = false; }
        return;
      }
      const src = await _v67Resolve(s);
      if (!src) { anAlert("提示", "这首歌的音频读不出来了，可能要重新导入一次"); return; }
      player.src = src;
      if (a.src !== src) { a.src = src; }
      try { const _pr = a.play(); if (_pr && _pr.catch) { _pr.catch(() => { _v67WantPlay = false; player.playing = false; }); } } catch (e) {}
    };
    const musicToggle = () => {
      const a = _v67EnsureAudio();
      /* iOS 的播放/暂停事件会迟报，按「用户这一下想不想播」为准，按钮不再点不动 */
      _v67WantPlay = !_v67WantPlay;
      player.playing = _v67WantPlay;
      if (_v67WantPlay) {
        if (!a.src && player.songId) { _v67WantPlay = true; musicPlay(null); return; }
        try {
          const _pr = a.play();
          if (_pr && typeof _pr.catch === "function") { _pr.catch(() => { _v67WantPlay = false; player.playing = false; }); }
        } catch (e) { _v67WantPlay = false; player.playing = false; }
      } else {
        try { a.pause(); } catch (e) {}
        player.playing = false;
      }
    };
    const musicSeek = () => { const a = _v67EnsureAudio(); if (a.duration) { a.currentTime = Number(player.cur) || 0; } };
    const musicNext = () => {
      const ss = _v67C().music.songs || [];
      if (!ss.length) { return; }
      const i = ss.findIndex(s => s.id === player.songId);
      const _nx = ss[(i + 1 + ss.length) % ss.length];
      if (!_v67PlayCached(_nx)) { musicPlay(_nx); }
    };
    const musicPrev = () => {
      const ss = _v67C().music.songs || [];
      if (!ss.length) { return; }
      const i = ss.findIndex(s => s.id === player.songId);
      const _pv = ss[(i - 1 + ss.length) % ss.length];
      if (!_v67PlayCached(_pv)) { musicPlay(_pv); }
    };
    const musicFmt = t => { const n = Math.max(0, Math.floor(Number(t) || 0)); return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0"); };
    const musicOpenPlayer = () => { player.visible = true; player.expanded = true; _v67FitPlayer(); };
    const musicHidePlayer = () => { player.visible = false; };
    /* 导入前先让浏览器自己解一遍：解不了的文件（ape / wma / amr / dts 等）直接拦下，
       免得存进歌曲库之后点播放才发现是哑的。 */
    const _v67AudioProbe = f => new Promise(resolve => {
      let done = false;
      let url = "";
      const a = document.createElement("audio");
      const fin = ok => {
        if (done) { return; }
        done = true;
        try { a.removeAttribute("src"); a.load(); } catch (err) {}
        try { if (url) { URL.revokeObjectURL(url); } } catch (err) {}
        resolve(ok);
      };
      try { url = URL.createObjectURL(f); } catch (err) { resolve(false); return; }
      a.addEventListener("loadedmetadata", () => fin(true));
      a.addEventListener("canplay", () => fin(true));
      a.addEventListener("error", () => fin(false));
      a.preload = "metadata";
      a.src = url;
      setTimeout(() => fin(false), 9000);
    });
    const _v67AudioTip = "能放的格式：mp3、m4a / aac、wav、ogg / opus、flac（浏览器自己解得了的）。\n\nape、wma、amr、dts、dsf 这类编码浏览器放不了，所以没有存进歌曲库。想听这首，先用别的工具转成 mp3 再传。";
    const musicUpload = async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) { return; }
      const nm = String(musicForm.name || "").trim() || String(f.name || "未命名歌曲").replace(/\.[^.]+$/, "");
      const okAudio = await _v67AudioProbe(f);
      if (!okAudio) {
        e.target.value = "";
        anAlert("这首放不了", "「" + nm + "」这个文件浏览器解不开，存进去也只会没声音。\n\n" + _v67AudioTip);
        return;
      }
      const id = _v67Id("song");
      const mid = "aud_" + id;
      const ok = await _v67Media.put(mid, f);
      const _song = { id: id, name: nm, mediaId: ok ? mid : "", url: "", cover: "" };
      _v67C().music.songs.push(_song);
      if (ok) { _v67Resolve(_song).catch(() => {}); }
      musicForm.name = "";
      e.target.value = "";
      v67Save();
      anAlert("提示", ok ? "已经存进歌曲库了" : "这首歌的音频没能存下来，检查一下浏览器空间");
    };
    const musicAddUrl = () => {
      const u = String(musicForm.url || "").trim();
      if (!u) { anAlert("提示", "先填音频直链"); return; }
      const nm = String(musicForm.name || "").trim() || "未命名歌曲";
      _v67C().music.songs.push({ id: _v67Id("song"), name: nm, mediaId: "", url: u, cover: "" });
      musicForm.name = ""; musicForm.url = "";
      v67Save();
    };
    const musicSetCover = async (song, e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) { return; }
      const d = await _v67ImgData(f);
      if (d) { song.cover = d; v67Save(); }
      e.target.value = "";
    };
    const musicSetDefaultCover = async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) { return; }
      const d = await _v67ImgData(f);
      if (d) { _v67C().music.defaultCover = d; v67Save(); }
      e.target.value = "";
    };
    const musicRename = async song => {
      const n = await anPromptAsync("提示", "给这首歌起个名字", song.name, "保存", "取消");
      if (n && String(n).trim()) { song.name = String(n).trim(); v67Save(); }
    };
    const musicDelSong = async song => {
      if (!(await anConfirmAsync("提示", "把这首歌从歌曲库里删掉？", "删除", "取消"))) { return; }
      const M = _v67C().music;
      M.songs = (M.songs || []).filter(s => s.id !== song.id);
      if (song.mediaId) { _v67Media.del(song.mediaId); }
      if (player.songId === song.id) {
        player.songId = ""; player.name = ""; player.playing = false;
        try { _v67EnsureAudio().pause(); } catch (e) {}
      }
      v67Save();
    };
    /* ── 邀请：选歌 → 发给当前会话，对方延后回应 ── */
    const musicInviteDlg = ref(false);
    const musicInviteSongId = ref("");
    const musicInviteSettingsOpen = ref(false);
    const musicInviteTargetName = computed(() => {
      const c = _v67Find(musicInviteChatId.value);
      return c ? (c.name || "TA") : "TA";
    });
    const openMusicInviteDlg = () => {
      const chat = _0x4093ab.value;
      if (!chat || !chat.id) { anAlert("提示", "先点开一个会话，再邀请一起听"); return; }
      musicInviteChatId.value = chat.id;
      musicPerChat(chat.id);
      const ss = _v67C().music.songs || [];
      if (!musicFindSong(musicInviteSongId.value)) { musicInviteSongId.value = ss.length ? ss[0].id : ""; }
      musicInviteSettingsOpen.value = false;
      musicInviteDlg.value = true;
    };
    const musicInviteSend = () => {
      const chat = _v67Find(musicInviteChatId.value) || _0x4093ab.value;
      if (!chat) { anAlert("提示", "先打开一个会话再邀请"); return; }
      const M = _v67C().music;
      const song = musicFindSong(musicInviteSongId.value) || (M.songs || [])[0];
      if (!song) { anAlert("提示", "歌曲库还是空的，先去「发现 · 一起听歌」存一首歌"); return; }
      const msg = _v67Push(chat, {
        from: "me", kind: "v67card", cardType: "music-invite",
        body: "[一起听] " + song.name, songId: song.id, songName: song.name,
        cover: musicCover(song), byMe: true, inviteState: "pending"
      });
      const C = _v67C();
      if (!Array.isArray(C.inviteReplies)) { C.inviteReplies = []; }
      C.inviteReplies.push({
        msgId: msg ? msg.id : "", chatId: chat.id,
        at: Date.now() + _v67RangeMs(M.replyMin, M.replyMinUnit, M.replyMax, M.replyMaxUnit)
      });
      musicInviteDlg.value = false;
      v67Save();
    };
    /* 兼容旧入口：直接带一首歌发出去 */
    const musicSendInvite = song => {
      const chat = _v67Find(musicInviteChatId.value) || _0x4093ab.value;
      if (!chat) { anAlert("提示", "先打开一个会话，再邀请一起听"); return; }
      if (!musicInviteChatId.value) { musicInviteChatId.value = chat.id; }
      if (song && song.id) { musicInviteSongId.value = song.id; }
      musicInviteSend();
    };
    const musicInviteStateText = m => {
      if (m.inviteState === "accepted") { return "已接受"; }
      if (m.inviteState === "declined") { return "婉拒了"; }
      return m.byMe ? "等回应" : "邀请中";
    };
    const musicInviteHint = m => {
      if (m.inviteState === "accepted") { return m.byMe ? "TA 答应了，点右边一起听" : "已经接受了，点右边一起听"; }
      if (m.inviteState === "declined") { return m.byMe ? "TA 这次没答应，下次再问问" : "这次没听成"; }
      return m.byMe ? "等 TA 回应…" : "点右边就可以一起听";
    };
    const musicAccept = msg => {
      const s = musicFindSong(msg.songId);
      if (s) { musicPlay(s); } else { anAlert("提示", "这首歌已经不在歌曲库里了"); }
    };
    /* ── 每个会话自己的主动邀请节奏 ── */
    const _musicPcDef = () => ({ enabled: true, rate: null, gapMin: null, gapMax: null, gapMinUnit: "m", gapMaxUnit: "m", nextAt: 0 });
    const musicPerChat = id => {
      const M = _v67C().music;
      if (!M.perChat || typeof M.perChat !== "object") { M.perChat = {}; }
      if (!M.perChat[id]) { M.perChat[id] = _musicPcDef(); }
      return M.perChat[id];
    };
    const musicChatCfg = id => Object.assign(_musicPcDef(), (_v67C().music.perChat || {})[id] || {});
    const musicChatRate = id => {
      const p = musicPerChat(id);
      return (p.rate === undefined || p.rate === null) ? _v67C().music.inviteRate : p.rate;
    };
    const musicChatGap = id => {
      const p = musicPerChat(id);
      return (p.gapMin === undefined || p.gapMin === null) ? _v67C().music.inviteGap : p.gapMin;
    };
    const musicChatGapMax = id => {
      const p = musicPerChat(id);
      return (p.gapMax === undefined || p.gapMax === null) ? _v67C().music.inviteGap : p.gapMax;
    };
    const musicChatGapUnit = id => {
      const p = musicPerChat(id);
      return (p.gapMinUnit === undefined || p.gapMinUnit === null) ? _v67C().music.inviteGapUnit : p.gapMinUnit;
    };
    const musicChatGapMaxUnit = id => {
      const p = musicPerChat(id);
      return (p.gapMaxUnit === undefined || p.gapMaxUnit === null) ? _v67C().music.inviteGapUnit : p.gapMaxUnit;
    };
    const musicToggleChat = id => {
      const p = musicPerChat(id);
      p.enabled = !p.enabled;
      p.nextAt = 0;
      if (p.enabled && !_v67C().music.inviteEnabled) { _v67C().music.inviteEnabled = true; }
      v67Save();
    };
    const _v67MusicMasterOn = () => {
      const M = _v67C().music;
      if (M && !M.inviteEnabled) { M.inviteEnabled = true; v67Save(); }
    };
    const musicSetRate = (id, v) => { musicPerChat(id).rate = Math.max(0, Math.min(100, Number(v) || 0)); _v67MusicMasterOn(); v67Save(); };
    const musicSetGap = (id, v) => { const p = musicPerChat(id); p.gapMin = Math.max(0, Number(v) || 0); p.nextAt = 0; _v67MusicMasterOn(); v67Save(); };
    const musicSetGapMax = (id, v) => { const p = musicPerChat(id); p.gapMax = Math.max(0, Number(v) || 0); p.nextAt = 0; _v67MusicMasterOn(); v67Save(); };
    const musicSetGapUnit = (id, v) => { const p = musicPerChat(id); p.gapMinUnit = v === "h" ? "h" : "m"; p.nextAt = 0; _v67MusicMasterOn(); v67Save(); };
    const musicSetGapMaxUnit = (id, v) => { const p = musicPerChat(id); p.gapMaxUnit = v === "h" ? "h" : "m"; p.nextAt = 0; _v67MusicMasterOn(); v67Save(); };
    /* 我发出的邀请：到点让 TA 回应，接受还是婉拒按概率来 */
    const _v67MusicReplyTick = () => {
      const C = _v67C(), M = C.music, now = Date.now();
      const q = C.inviteReplies || [];
      if (!q.length) { return; }
      let kept = [], dirty = false;
      q.forEach(j => {
        if (now < j.at) { kept.push(j); return; }
        dirty = true;
        const chat = _v67Find(j.chatId);
        const msg = (chat && Array.isArray(chat.messages)) ? chat.messages.find(m => m.id === j.msgId) : null;
        if (!msg) { return; }
        if (msg.inviteState === "accepted" || msg.inviteState === "declined") { return; }
        const rate = Math.max(0, Math.min(100, Number(M.acceptRate) || 0));
        const ok = !!M.forceAccept || (Math.random() * 100 < rate);
        msg.inviteState = ok ? "accepted" : "declined";
        msg.inviteAt = now;
      });
      if (dirty) { C.inviteReplies = kept; v67Save(); }
    };
    /* 对方主动发邀请：每个会话各自计时，到点各掷各的概率 */
    let _v67MusBeatAt = 0;
    const _v67MusicTick = () => {
      const now = Date.now(), C = _v67C(), M = C.music;
      if (!(M.songs || []).length) { return; }
      if (now - _v67MusBeatAt < 2000) { return; }
      _v67MusBeatAt = now;
      const chats = _v67Chats();
      if (!chats.length) { return; }
      if (!M.perChat || typeof M.perChat !== "object") { M.perChat = {}; }
      let dirty = false;
      chats.forEach(c => {
        const p = M.perChat[c.id] || (M.perChat[c.id] = _musicPcDef());
        if (!p.enabled) { return; }
        if (p.gapMin === undefined) { p.gapMin = null; }
        if (p.gapMax === undefined) { p.gapMax = null; }
        if (p.rate === undefined) { p.rate = null; }
        const gMin = (p.gapMin === null || p.gapMin === undefined) ? M.inviteGap : p.gapMin;
        const gMax = (p.gapMax === null || p.gapMax === undefined) ? M.inviteGap : p.gapMax;
        const gMinU = p.gapMinUnit || M.inviteGapUnit || "m";
        const gMaxU = p.gapMaxUnit || M.inviteGapUnit || "m";
        const gapMs = _v67RangeMs(gMin, gMinU, gMax, gMaxU);
        if (!p.nextAt) { p.nextAt = now + gapMs; dirty = true; return; }
        if (now < p.nextAt) { return; }
        p.nextAt = now + gapMs;
        dirty = true;
        const rate = (p.rate === null || p.rate === undefined) ? M.inviteRate : p.rate;
        if (Math.random() * 100 >= Math.max(0, Math.min(100, Number(rate) || 0))) { return; }
        const song = M.songs[Math.floor(Math.random() * M.songs.length)];
        _v67Push(c, {
          from: "them", kind: "v67card", cardType: "music-invite",
          body: "[一起听] " + song.name, songId: song.id, songName: song.name,
          cover: musicCover(song), byMe: false, inviteState: "pending"
        });
      });
      if (dirty) { v67Save(); }
    };
    const playerDragStart = e => {
      _v67Drag.moved = false;
      const p0 = e.touches ? e.touches[0] : e;
      const sx = p0.clientX, sy = p0.clientY, ox = player.x, oy = player.y;
      const app = document.getElementById("app");
      const W = app ? app.clientWidth : 390, H = app ? app.clientHeight : 844;
      const move = ev => {
        _v67Drag.moved = true;
        const q = ev.touches ? ev.touches[0] : ev;
        const limX = player.expanded ? Math.max(2, W - 346) : Math.max(2, W - 64);
        player.x = Math.min(Math.max(2, ox + q.clientX - sx), limX);
        player.y = Math.min(Math.max(2, oy + q.clientY - sy), Math.max(2, H - 64));
        if (ev.cancelable) { ev.preventDefault(); }
      };
      const end = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", end);
        document.removeEventListener("touchmove", move);
        document.removeEventListener("touchend", end);
      };
      document.addEventListener("pointermove", move, { passive: false });
      document.addEventListener("pointerup", end);
      document.addEventListener("touchmove", move, { passive: false });
      document.addEventListener("touchend", end);
    };
    const v67VoterText = (msg, v) => {
      if (!v || !v.done) { return "还没选"; }
      if (v.late) { return "超时未选"; }
      return (v.picked || []).map(id => ((msg.opts || []).find(o => o.id === id) || {}).text || "").filter(Boolean).join("、") || "未选";
    };
    const musicDiscCover = () => musicCover(musicFindSong(player.songId));
    const _v67Drag = { moved: false };
    const musicDiscClick = () => {
      if (_v67Drag.moved) { _v67Drag.moved = false; return; }
      player.expanded = !player.expanded;
      _v67FitPlayer();
    };
    const letterToday = computed(() => {
      const d = new Date(v67Now.value || Date.now());
      return d.getFullYear() + " 年 " + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日";
    });
    const v67Time = ts => {
      const d = new Date(Number(ts) || 0);
      const p = n => String(n).padStart(2, "0");
      return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
    };
    const pollHistory = computed(() => (_v67C().pollHistory || []).slice().reverse());
    const openPollHistory = () => { pollDlg.value = false; _0x3d1a05.value = "poll-history"; };
    const pollClearHistory = async () => {
      if (!(await anConfirmAsync("提示", "把问卷记录全部清空？", "清空", "取消"))) { return; }
      _v67C().pollHistory = []; v67Save();
    };
    const letterRepliesOf = () => (_v67Raw().letterReplies || []);
    const letterThreads = computed(() => (Array.isArray(_v67Raw().letterThreads) ? _v67Raw().letterThreads : []).slice().reverse());
    const letterThread = id => (Array.isArray(_v67Raw().letterThreads) ? _v67Raw().letterThreads : []).find(t => t && t.id === id) || null;
    /* 一整封里的每一段：新的按 rounds 排，旧档只有 mine / theirs 就现场拼出来 */
    const letterRounds = t => {
      if (!t) { return []; }
      if (Array.isArray(t.rounds) && t.rounds.length) { return t.rounds; }
      const out = [];
      if (t.mine) { out.push({ from: "me", text: t.mine.text, ts: t.mine.ts }); }
      if (t.theirs) { out.push({ from: "them", text: t.theirs.text, ts: t.theirs.ts, combined: t.theirs.combined }); }
      return out;
    };
    /* 这封信是谁先寄的：老存档 / 导入恢复里可能没有 startedBy，
       就从第一段、或 mine / theirs 反推，别让一个缺字段把回信按钮吃掉 */
    const letterStartedBy = t => {
      if (!t) { return ""; }
      if (t.startedBy === "me" || t.startedBy === "them") { return t.startedBy; }
      const rs = letterRounds(t);
      const first = rs.length ? rs[0] : null;
      if (first && (first.from === "me" || first.from === "them")) { return first.from; }
      if (t.mine) { return "me"; }
      if (t.theirs) { return "them"; }
      return "me";
    };
    /* 一封里的正文：一条字卡一行，左对齐，不留空行 */
    const letterLines = r => {
      if (!r) { return []; }
      if (Array.isArray(r.lines) && r.lines.length) {
        return r.lines.map(x => String(x == null ? "" : x).replace(/\s+$/, "")).filter(x => x.trim());
      }
      return String(r.text || "").split("\n").map(x => x.trim()).filter(x => x);
    };
    /* 收信人 / 署名都现取：寄给谁就是谁的名字，自己就是个人资料里那个昵称 */
    const letterPeerName = t => {
      const c = t ? _v67Find(t.chatId) : null;
      return (c && c.name) || (t && t.chatName) || "对方";
    };
    const letterWaiting = id => {
      const t = letterThread(id);
      if (!t) { return false; }
      const rs = letterRounds(t);
      const last = rs.length ? rs[rs.length - 1] : null;
      if (!last || last.from === "them") { return false; }
      return (letterRepliesOf().some(x => x.threadId === id));
    };
    /* 只有 TA 主动寄来、我还没回过的这一封，才能在这封信下面回一次。
       v1.0.103：老存档 / 导入恢复里可能没有 startedBy、done，或者只有 mine / theirs，
       所以一律按「有几段、每段谁寄的」来判断，换什么手机都认得出这封能回 */
    const letterCanReply = id => {
      const t = letterThread(id);
      if (!t) { return false; }
      const rs = letterRounds(t);
      if (rs.some(r => r && r.from === "me")) { return false; }
      const last = rs.length ? rs[rs.length - 1] : null;
      if (last) { return last.from === "them"; }
      return letterStartedBy(t) === "them" && !t.mine;
    };
    const letterRoundCount = t => letterRounds(t).length;
    /* v1.0.88 读信页：点信封 → 整封全屏，不在聊天/信箱里就地展开 */
    const letterReadId = ref("");
    const letterReadFrom = ref("letter-box");
    const letterReadThread = computed(() => letterThread(letterReadId.value));
    const letterReadTitle = computed(() => {
      const t = letterReadThread.value;
      if (!t) { return "读信"; }
      return (letterStartedBy(t) === "them" ? "TA 的来信" : "我寄出的信") + " · " + letterPeerName(t);
    });
    const letterReadOpen = (id, from) => {
      if (!letterThread(id)) { anAlert("提示", "这封信已经不在了"); return; }
      letterReplyCancel();
      letterReadFrom.value = from === "chat" ? "chat" : "letter-box";
      letterReadId.value = id;
      _0x3d1a05.value = "letter-read";
    };
    const letterReadClose = () => {
      letterReadId.value = "";
      letterReplyCancel();
      _0x3d1a05.value = letterReadFrom.value === "chat" ? "chat" : "letter-box";
      if (letterReadFrom.value === "chat") {
        nextTick(_0x2a7cbe);
      }
    };
    /* 聊天里那整只信封：认回线程就读整封 */
    const letterReadCard = msg => { letterReadOpen(msg && msg.threadId, "chat"); };
    const letterLegacyOpen = msg => {
      if (msg && msg.threadId && letterThread(msg.threadId)) { letterReadOpen(msg.threadId, "chat"); return; }
      if (msg) { msg._open = !msg._open; }
    };
    /* 信封封面写的是「收信人」：TA 寄来的信收信人是我（用个人资料昵称），
       我寄出的信收信人是对方/群——信箱信封与聊天信卡共用这一份 */
    const letterEnvName = t => {
      if (!t) { return "对方"; }
      return letterStartedBy(t) === "them" ? (_0x2c9b17.name || "我") : letterPeerName(t);
    };
    const letterCardTo = msg => {
      const t = msg && letterThread(msg.threadId);
      return letterEnvName(t);
    };
    const letterCardSeal = msg => String(letterCardTo(msg)).charAt(0) || "信";
    const letterCardCount = msg => { const t = msg && letterThread(msg.threadId); return t ? letterRoundCount(t) : 0; };
    const letterCardTitle = msg => {
      const t = msg && letterThread(msg.threadId);
      return t && letterStartedBy(t) === "them" ? "TA 写来一封信" : "我写了一封信";
    };
    /* 信箱：管理模式批量选、批量删 */
    const letterManage = ref(false);
    const letterSel = ref([]);
    const letterManageOn = () => { letterManage.value = true; letterSel.value = []; };
    const letterManageOff = () => { letterManage.value = false; letterSel.value = []; };
    const letterSelected = id => letterSel.value.indexOf(id) >= 0;
    const letterAllSel = computed(() => letterThreads.value.length > 0 && letterSel.value.length === letterThreads.value.length);
    const letterSelAll = () => { letterSel.value = letterAllSel.value ? [] : letterThreads.value.map(t => t.id); };
    const letterTapEnv = id => {
      if (!letterManage.value) { letterReadOpen(id, "letter-box"); return; }
      const i = letterSel.value.indexOf(id);
      if (i >= 0) { letterSel.value.splice(i, 1); } else { letterSel.value.push(id); }
    };
    const letterDelSel = async () => {
      const ids = letterSel.value.slice();
      if (!ids.length) { anAlert("提示", "先点信封把要删的信选上"); return; }
      if (!(await anConfirmAsync("提示", "删掉选中的 " + ids.length + " 封信？聊天里对应的信卡也会一起删掉。", "删除", "取消"))) { return; }
      const C = _v67C();
      C.letterThreads = (C.letterThreads || []).filter(t => ids.indexOf(t.id) < 0);
      if (Array.isArray(C.letterReplies)) { C.letterReplies = C.letterReplies.filter(x => ids.indexOf(x.threadId) < 0); }
      /* 聊天里的信卡一起删，免得留下一只点不开的空信封 */
      const sweep = c => {
        if (!c || !Array.isArray(c.messages)) { return; }
        c.messages = c.messages.filter(m => !(m && m.threadId && ids.indexOf(m.threadId) >= 0));
      };
      (_0x490961.value || []).forEach(sweep);
      (_0x12a8cd.value || []).forEach(sweep);
      v67Save();
      letterSel.value = [];
      if (!(C.letterThreads || []).length) { letterManage.value = false; }
    };
    /* 兼容旧调用：点信封统一走读信页 */
    const letterOpenThread = id => { letterReadOpen(id, "letter-box"); };
    const letterCloseThread = id => {
      const t = letterThread(id);
      if (t) { t._open = false; v67Save(); }
    };
    const letterThreadState = id => {
      const t = letterThread(id);
      if (!t) { return "信件已不在"; }
      const rs = letterRounds(t);
      const myN = rs.filter(r => r.from === "me").length;
      const taN = rs.filter(r => r.from === "them").length;
      /* TA 主动来信另算一条，不算进「我一封 TA 一封」的往来次数里 */
      if (letterStartedBy(t) === "them") { return myN ? "已回信 · 这封到这儿" : "TA 主动来信 · 等你回"; }
      if (taN) { return "已往返 · 这封到这儿"; }
      return "等对方回信";
    };
    const openLetterBox = () => { _0x3d1a05.value = "letter-box"; };
    /* 每次进信箱都从头来：所有信一律回到没拆的状态，不管上次有没有点合上 */
    watch(_0x3d1a05, (nv, ov) => {
      if (nv !== "letter-box" || ov === "letter-box") { return; }
      let ch = false;
      (_v67Raw().letterThreads || []).forEach(t => { if (t._open) { t._open = false; ch = true; } });
      if (ch) { v67Save(); }
    });
    const letterBoxClear = async () => {
      if (!(await anConfirmAsync("提示", "把信箱里的往来信件全部清空？聊天里的卡片还在。", "清空", "取消"))) { return; }
      _v67C().letterThreads = []; letterSel.value = []; letterManage.value = false; v67Save();
    };
    const letterOpenChat = id => {
      /* 问卷记录里传的就是会话 id，信件里传的是信件 id —— 两种都要认。
         以前只按信件 id 查，问卷记录点「去这个会话」查不到就悄悄 return，看着就是没反应。 */
      let _cid = id;
      const t = letterThread(id);
      if (t && t.chatId) { _cid = t.chatId; }
      if (!_cid) { anAlert("提示", "这条记录还没有对应的会话"); return; }
      if (!_v67Find(_cid)) {
        const _byThread = (Array.isArray(_v67Raw().letterThreads) ? _v67Raw().letterThreads : [])
          .find(x => x && x.chatId === _cid);
        if (_byThread) { _cid = _byThread.chatId || _cid; }
      }
      if (!_v67Find(_cid)) { anAlert("提示", "这个会话已经不在了，可能已被删除"); return; }
      _0x30990b.value = _cid;
      _0x3d1a05.value = "chat";
      nextTick(_0x2a7cbe);
    };
    const letterReplyId = ref("");
    const letterReplyDraft = ref("");
    /* 对方主动来信：点开就在这封信下面回，只回一次；回完这封就结束，对方不会再回过来 */
    const letterReplyOpen = id => {
      if (!letterCanReply(id)) { return; }
      letterReplyId.value = id;
      letterReplyDraft.value = "";
      nextTick(() => {
        try {
          const _el = document.querySelector(".v69-lc-reply");
          if (_el && _el.scrollIntoView) { _el.scrollIntoView({ behavior: "smooth", block: "center" }); }
        } catch (e) {}
      });
    };
    const letterReplyCancel = () => { letterReplyId.value = ""; letterReplyDraft.value = ""; };
    const letterReplySend = () => {
      const txt = String(letterReplyDraft.value || "").trim();
      if (!txt) { anAlert("提示", "回信还没写呢"); return; }
      const t = letterThread(letterReplyId.value);
      if (!t) { letterReplyCancel(); return; }
      if (!letterCanReply(t.id)) { anAlert("提示", "这封信已经回过了，一封只能回一次"); letterReplyCancel(); return; }
      const nowL = Date.now();
      const C = _v67C();
      if (!Array.isArray(t.rounds)) { t.rounds = []; }
      if (!t.rounds.length && t.theirs) {
        t.rounds.push({ from: "them", text: t.theirs.text, ts: t.theirs.ts || nowL, lines: t.theirs.lines, combined: t.theirs.combined });
      }
      t.rounds.push({ from: "me", text: txt, ts: nowL });
      t.mine = { text: txt, ts: nowL };
      t.done = true;
      /* 回完就结束：这一封还挂着的排队回信全部撤掉，免得对方再回一次 */
      if (Array.isArray(C.letterReplies)) { C.letterReplies = C.letterReplies.filter(x => x.threadId !== t.id); }
      /* 我回的这封也进聊天记录：一张「我回复了 TA 的信」卡，对方当收到消息一样回 */
      const _rc = _v67Find(t.chatId);
      if (_rc) {
        _v67Push(_rc, { from: "me", kind: "v67card", cardType: "letter-reply",
          body: "[回信] " + txt.slice(0, 40), text: txt, title: "我回复了 TA 的信", threadId: t.id, _open: false });
        try { _0xb6ae08(_rc); } catch (e) {}
      }
      letterReplyId.value = "";
      letterReplyDraft.value = "";
      v67Save();
    };
    const _v67Tick = () => {
      v67Now.value = Date.now();
      try { _v67PollTick(); } catch (e) {}
      try { _v67LetterTick(); } catch (e) {}
      try { _v67MusicReplyTick(); } catch (e) {}
      try { _v67MusicTick(); } catch (e) {}
    };
    setInterval(_v67Tick, 1000);
    try { _v67MusicMasterOn(); } catch (e) {}
    setTimeout(() => { _v67WarmAudio().catch(() => {}); }, 600);

    /* ═══════════════════════════════════════════
       系统返回键 / 左右边缘向内滑动：统一返回上一层
       顺序：最上层弹窗 → 面板 → 播放器 → 页面 → 底部 tab → 首页
       ═══════════════════════════════════════════ */
    let _anBackAt = 0;
    let _anLastNavAt = 0;
    let _anHistCount = 0;
    /* 一次手势只退一层：iOS 的原生边缘返回和我们自己的边缘滑动会同时触发，
       谁先到谁退，后到的那一次只补历史、不再多退一层 */
    let _anBackRunAt = 0;
    /* v1.0.148 手势内已经用 JS 退过一层时，标记一下，随后系统补发的 popstate 直接吞掉，
       避免同一次边缘滑动退两层（详情页 → 私聊 → 主页） */
    let _anSkipPopAt = 0;
    const _anNavReady = () => {
      const t = Date.now();
      if (t - _anLastNavAt < 280) { return false; }
      _anLastNavAt = t;
      return true;
    };
    const _anRootBack = () => {
      const t = Date.now();
      /* 首页连按两次才退出，第一次只提示，不会直接退出 */
      if (t - _anBackAt < 2000) { _anBackAt = 0; return false; }
      _anBackAt = t;
      _showToast("再按一次返回键退出");
      return true;
    };
    const _anGoBack = fromGesture => {
      /* 0. 图库大图（最上层） */
      if (galleryViewer.value) { galleryViewer.value = null; return true; }
      /* 1. 应用内确认 / 输入弹窗（最高层） */
      if (anDlg.show) { anDlgClose(); return true; }
      /* 2. 条款、更新日志、新手教程 */
      if (termsModal.value) { termsModal.value = false; return true; }
      if (changelogModal.value) {
        if (openLogItem.value) { openLogItem.value = ""; return true; }
        closeChangelog();
        return true;
      }
      if (tutorialModal.value) { tutorialModal.value = false; return true; }
      /* 3. 图片 / 视频预览 */
      if (_0x5d6ebf.value) { _0x5d6ebf.value = ""; return true; }
      /* 4. 通话相关：先退通话里的面板，再收起通话 */
      if (_callPick.value.open) { _callPick.value.open = false; return true; }
      if (callMsgMenu.show) { callMsgMenu.show = false; return true; }
      if (_callUi.open) {
        if (_callUi.hangConfirm) { _callUi.hangConfirm = false; return true; }
        if (_callUi.membersOpen) { _callUi.membersOpen = false; return true; }
        if (_callUi.memeOpen) { _callUi.memeOpen = false; return true; }
        if (_callUi.sheet) { _callUi.sheet = false; return true; }
        if (_callUi.quote) { _callUi.quote = null; return true; }
        if (_callUi.typing) { _callUi.typing = false; return true; }
        if (!_callUi.min) { callMinimize(); return true; }
      }
      /* 5. 文件保存 / 导出面板 */
      if (_saveUi.open) { if (!_saveUi.busy) { closeSavePanel(); } return true; }
      if (_0x2ecf89.value) { _0x2ecf89.value = false; return true; }
      if (_forceStep.value) { _forceStep.value = 0; return true; }
      /* 6. 设置面板：先退子页，再关整个面板 */
      if (_0x19a604.value) {
        if (_0x51f52e.value) { _0x51f52e.value = null; }
        else { _0x4a02eb(); }
        return true;
      }
      /* 7. 问卷 / 听歌 / 写信弹窗 */
      if (pollSettingsOpen.value) { pollSettingsOpen.value = false; return true; }
      if (pollDlg.value) { pollDlg.value = false; return true; }
      if (musicInviteSettingsOpen.value) { musicInviteSettingsOpen.value = false; return true; }
      if (musicInviteDlg.value) { musicInviteDlg.value = false; return true; }
      if (letterReplyId.value) {
        letterReplyId.value = "";
        letterReplyDraft.value = "";
        return true;
      }
      /* 8. 各类模态框 */
      if (_0x450c3a.show) { _0x450c3a.show = false; return true; }
      if (_0x439d96.show) { _0x439d96.show = false; return true; }
      if (_0x637092.show) { _0x637092.show = false; return true; }
      if (_0x174cbf.value) { _0x174cbf.value = false; return true; }
      if (_0x3aef3b.show) { _0x3aef3b.show = false; return true; }
      if (_0x54406f.show) { _0x54406f.show = false; return true; }
      if (editMsgModal.show) { editMsgModal.show = false; return true; }
      if (memeXfer.show) { memeXfer.show = false; return true; }
      if (memeHintOpen.value) { memeHintOpen.value = false; return true; }
      if (_sessionDelId.value) { _sessionDelId.value = null; return true; }
      if (_0x3f7976.value) { _0x3f7976.value = false; return true; }
      if (_0x5455e0.value) { _0x5455e0.value = false; return true; }
      if (_0x21d5a1.value) { _0x21d5a1.value = null; return true; }
      if (pyqCmtMenu.show) { pyqCmtMenu.show = false; return true; }
      if (_0x3ab7f2.show) { _0x3ab7f2.show = false; return true; }
      /* 9. 聊天输入区菜单 / 面板 */
      if (_0x4175bb.show) { _0x4175bb.show = false; return true; }
      if (_0x54cfaf.show) { _0x54cfaf.show = false; return true; }
      if (_0x27a814.value) { _0x27a814.value = false; return true; }
      if (_0x5c9621.value) { _0x5c9621.value = false; return true; }
      if (_0xb19897.value) { _0xb19897.value = false; return true; }
      if (_0x3bb324.value) { _0x3bb324.value = false; return true; }
      if (_0x4cb4ef.value) { _0x4cb4ef.value = null; return true; }
      if (_0x18ff03.value) { _0x18ff03.value = false; return true; }
      /* 10. 闪屏提示：只有停在开屏页时才算一层，否则它会把第一次返回吃掉，
             表现就是「滑一下没反应、还卡在本来的页面」 */
      if (splashTip.show && _0x3e1c3b.value === "dim") { splashTip.show = false; return true; }
      /* 11. 页面层级 */
      if (_0x3d1a05.value !== "tabs") {
        const _before = _0x3d1a05.value;
        _0x3de341();
        if (_0x3d1a05.value === _before) {
          _0x3d1a05.value = "tabs";
          _0x57b939.value = "chats";
        }
        return true;
      }
      /* 12. 底部 tab：先回聊天列表 */
      if (_0x57b939.value !== "chats") { _0x57b939.value = "chats"; return true; }
      /* 13. 已经在聊天列表首页 */
      if (fromGesture === true) { _showToast("已经在聊天列表首页"); return true; }
      return _anRootBack();
    };

    /* ═══════════════════════════════════════════
       系统返回：每打开一层就压一条历史记录，返回时逐层消费
       ═══════════════════════════════════════════ */
    const _anPushGuard = () => {
      const mark = Date.now();
      try {
        history.pushState({ __anBackGuard: mark }, "");
        if (history.state && history.state.__anBackGuard === mark) { _anHistCount++; return true; }
      } catch (e) {}
      let tries = 0;
      const retry = () => {
        const m = Date.now();
        try {
          history.pushState({ __anBackGuard: m }, "");
          if (history.state && history.state.__anBackGuard === m) { _anHistCount++; return; }
        } catch (_) {}
        if (++tries < 6) { setTimeout(retry, 60); }
      };
      setTimeout(retry, 40);
      return false;
    };
    /* 兜底：不管别的标志位怎么说，至少把页面层级退一层 */
    const _anForcePageBack = () => {
      const v = _0x3d1a05.value;
      if (v !== "tabs") {
        _0x3de341();
        if (_0x3d1a05.value === v) { _0x3d1a05.value = "tabs"; _0x57b939.value = "chats"; }
        return true;
      }
      if (_0x57b939.value !== "chats") { _0x57b939.value = "chats"; return true; }
      return false;
    };
    /* 当前可返回的层数：只用来决定压几条历史，宁多勿少 */
    /* ══════════════════════════════════════════════════════════════════════
       v1.0.114：情侣空间
       入口：私聊页面右边缘的小箭头，或者从右边缘往左滑。
       数据挂在 globalConfig.couple.perChat[联系人id] 上，跟原有存档 / 导出一起走；
       照片是压过的 base64，跟表情包一样随存档走，不会丢。
       ══════════════════════════════════════════════════════════════════════ */
    const CPL_DEF = () => ({
      title: "情侣空间",
      myName: "", taName: "", myFace: "", taFace: "",
      startDate: "", photos: [], idx: 0, per: 3, style: "stack",
      anns: [],
      theme: { bg: "", frost: false, alpha: 100, bgImg: "", bgAlpha: 100, fs: 1, ink: 0 }
    });
    const _cplFill2 = o => {
      const d = CPL_DEF();
      if (!o || typeof o !== "object") { return d; }
      Object.keys(d).forEach(k => {
        if (k === "theme") {
          o.theme = Object.assign({}, d.theme, (o.theme && typeof o.theme === "object") ? o.theme : {});
        } else if (o[k] === undefined) {
          o[k] = d[k];
        }
      });
      if (!Array.isArray(o.photos)) { o.photos = []; }
      /* 照片固定三个槽位，空槽存空串：没设置也照样把三个拍立得摆出来 */
      o.photos = [0, 1, 2].map(i => (typeof o.photos[i] === "string" ? o.photos[i] : ""));
      if (!Array.isArray(o.anns)) { o.anns = []; }
      /* 日期统一归一化：老档 / 打包壳带回来的 2026-3-5、2026/3/5 都整理成补零写法，不然天数会算不出来 */
      o.startDate = _cplNormDate(o.startDate) || "";
      (o.anns || []).forEach(x => { if (x && typeof x === "object") { x.date = _cplNormDate(x.date) || String(x.date || ""); } });
      if (!o.theme) { o.theme = Object.assign({}, d.theme); }
      if (typeof o.theme.fs !== "number" || !o.theme.fs) { o.theme.fs = 1; }
      if (typeof o.theme.alpha !== "number") { o.theme.alpha = 100; }
      if (typeof o.theme.bgAlpha !== "number") { o.theme.bgAlpha = 100; }
      if (typeof o.theme.ink !== "number") { o.theme.ink = 0; }
      return o;
    };
    /* 旧存档 / 导入恢复里没有 couple 这一段时现场补上，不能让它变 undefined */
    const _cplPerChat = () => {
      const g = _0x2414f4;
      if (!g.couple || typeof g.couple !== "object") { g.couple = {}; }
      if (!g.couple.perChat || typeof g.couple.perChat !== "object") { g.couple.perChat = {}; }
      return g.couple.perChat;
    };
    _cplPerChat();
    /* ══════ v1.0.188 · OPPO A2x 专属：情侣空间拍立得照片不闪退、不丢图 ══════
       A2x 是 720p 低内存机 + ColorOS 13.1 老 WebView，相册原图 1300 万像素，
       整张解码成位图会直接把页面撑爆；半路崩掉时照片还没写进存档，就变成
       「闪退 + 进去照片没上传成功」。这里只认 A2x 型号，只作用于拍立得照片。 */
    const _cplIsA2x = () => {
      try {
        const _ua = String(navigator.userAgent || "");
        if (/A2x|PJS110|PJU110/i.test(_ua)) {
          try { localStorage.setItem("an_cpl_a2x_dev", "1"); } catch (e) {}
          return true;
        }
      } catch (e) {}
      try { if (localStorage.getItem("an_cpl_a2x_dev") === "1") { return true; } } catch (e) {}
      return false;
    };
    const _CPL_A2X_KEY = "an_cpl_a2x_photo";
    const _cplA2xSnap = _o => { try { localStorage.setItem(_CPL_A2X_KEY, JSON.stringify(_o)); } catch (e) {} };
    const _cplA2xSnapClear = () => { try { localStorage.removeItem(_CPL_A2X_KEY); } catch (e) {} };
    const _cplA2xSnapGet = () => {
      try { const _o = JSON.parse(localStorage.getItem(_CPL_A2X_KEY) || "null"); return _o && typeof _o === "object" ? _o : null; } catch (e) { return null; }
    };
    /* 解码时直接让系统按小尺寸出图，不再生成整张原图位图；三级兜底，绝不向外抛异常 */
    const _cplA2xPrep = _file => new Promise(_res => {
      let _done = false;
      let _to = null;
      const _fin = _v => {
        if (_done) { return; }
        _done = true;
        try { if (_to) { clearTimeout(_to); } } catch (e) {}
        _res(_v || null);
      };
      if (!_file) { _fin(null); return; }
      _to = setTimeout(() => _fin(null), 15000);
      const _SIDE = 720;
      const _Q = 0.7;
      const _out = (_im, _w0, _h0) => {
        let _cv = null;
        try {
          const _s = Math.min(1, _SIDE / Math.max(_w0, _h0));
          const _w = Math.max(1, Math.round(_w0 * _s));
          const _h = Math.max(1, Math.round(_h0 * _s));
          _cv = document.createElement("canvas");
          _cv.width = _w; _cv.height = _h;
          const _cx = _cv.getContext("2d");
          if (!_cx) { _fin(null); return; }
          _cx.drawImage(_im, 0, 0, _w, _h);
          const _src = _cv.toDataURL("image/jpeg", _Q);
          _fin(_src && _src.length > 64 ? _src : null);
        } catch (e) { _fin(null); }
        finally {
          try { if (_cv) { _cv.width = 1; _cv.height = 1; } } catch (e) {}
          try { if (_im && _im.close) { _im.close(); } } catch (e) {}
        }
      };
      const _byReader = () => {
        if ((_file.size || 0) > 800 * 1024) { _fin(null); return; }
        try {
          const _rd = new FileReader();
          _rd.onload = _e => _fin(String((_e.target && _e.target.result) || "") || null);
          _rd.onerror = () => _fin(null);
          _rd.readAsDataURL(_file);
        } catch (e) { _fin(null); }
      };
      const _byImg = () => {
        let _url = "";
        try { _url = URL.createObjectURL(_file); } catch (e) {}
        if (!_url) { _byReader(); return; }
        const _im = new Image();
        try { _im.decoding = "async"; } catch (e) {}
        _im.onload = () => {
          _out(_im, _im.naturalWidth || _im.width || _SIDE, _im.naturalHeight || _im.height || _SIDE);
          try { _im.onload = null; _im.onerror = null; _im.src = ""; } catch (e) {}
          setTimeout(() => { try { URL.revokeObjectURL(_url); } catch (e) {} }, 1500);
        };
        _im.onerror = () => {
          try { URL.revokeObjectURL(_url); } catch (e) {}
          _byReader();
        };
        try { _im.src = _url; } catch (e) { _byReader(); }
      };
      if (typeof createImageBitmap === "function") {
        try {
          createImageBitmap(_file, { resizeWidth: _SIDE, resizeQuality: "low" })
            .then(_bmp => { if (!_bmp) { _byImg(); return; } _out(_bmp, _bmp.width || _SIDE, _bmp.height || _SIDE); })
            .catch(() => _byImg());
          return;
        } catch (e) {}
      }
      _byImg();
    });
    /* 上次传到一半被系统回收：进情侣空间时把快照里的照片补回存档 */
    const _cplA2xRecover = () => {
      if (!_cplIsA2x()) { return; }
      const _snap = _cplA2xSnapGet();
      if (!_snap || !_snap.src) { _cplA2xSnapClear(); return; }
      if (!_snap.at || Date.now() - Number(_snap.at) > 30 * 60 * 1000) { _cplA2xSnapClear(); return; }
      const _cid = String(_snap.cid || _0x30990b.value || "");
      const _idx = Number(_snap.idx);
      if (!_cid || !(_idx >= 0 && _idx <= 2)) { _cplA2xSnapClear(); return; }
      try {
        const _st = _cplPerChat();
        if (!_st[_cid]) { _st[_cid] = CPL_DEF(); }
        const _o = _cplFill2(_st[_cid]);
        if (!_o.photos[_idx]) {
          _o.photos[_idx] = _snap.src;
          if (!_0x30990b.value) { _0x30990b.value = _cid; }
          try { cplSave(); } catch (e) {}
        }
      } catch (e) {}
      _cplA2xSnapClear();
    };
    const cplCfg = ref(CPL_DEF());
    const cplPanel = ref(false);
    const cplDlg = reactive({ show: false, kind: "", title: "", name: "", date: "", type: "ann", mode: "auto", hex: "#F2F1EE", id: "" });
    const cplPhotoMenu = reactive({ show: false, idx: 0 });
    const cplPickWhat = ref("");
    const _cplLoad = () => {
      try { _cplA2xRecover(); } catch (e) {}
      try { cplTodayRef.value = Date.now(); } catch (e) {}
      const st = _cplPerChat();
      const cid = _0x30990b.value || "";
      if (!st[cid]) { st[cid] = CPL_DEF(); }
      const o = _cplFill2(st[cid]);
      if (o.idx >= o.photos.length) { o.idx = 0; }
      cplCfg.value = o;
      cplPanel.value = false;
      cplDlg.show = false;
      cplPhotoMenu.show = false;
      return o;
    };
    /* 情侣空间改了任何东西都立刻写进本地存储（不再等 800ms 防抖）：
       改完马上刷新、马上杀后台，回来也还是改过的样子 */
    const cplSave = () => { try { _0x2d4a92(); } catch (e) {} };
    const openCouple = () => {
      const c = _0x4093ab.value;
      if (!c || c.isGroup) { return; }
      _cplLoad();
      _0x3d1a05.value = "couple";
    };
    /* 今日是一个响应式 ref：跨天、杀后台回来、进情侣空间时刷新它，
       天数 / 纪念日倒数才会重算。vivo 等机型只靠 computed 依赖 startDate，
       不刷新页面就一直是旧值，必须点「强制拉取最新」才更新——这里补上自动刷新。 */
    const cplTodayRef = ref(Date.now());
    const _cplToday = () => { const d = new Date(cplTodayRef.value); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    const _cplTodayStr = () => {
      const d = new Date();
      const p = n => ("0" + n).slice(-2);
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
    };
    const _cplDate = v => {
      /* 宽容解析：2026-03-05 / 2026-3-5 / 2026/3/5 都认，并且拦掉 2 月 30 这种不存在的日子 */
      const m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(String(v || "").trim());
      if (!m) { return null; }
      const y = +m[1], mo = +m[2], da = +m[3];
      if (!y || mo < 1 || mo > 12 || da < 1 || da > 31) { return null; }
      const d = new Date(y, mo - 1, da);
      if (!d || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) { return null; }
      return d;
    };
    /* 日期字符串统一归一化成 2026-03-05 这种补零写法（存档和显示都整齐） */
    const _cplNormDate = v => {
      const d = _cplDate(v);
      if (!d) { return ""; }
      const p = n => ("0" + n).slice(-2);
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
    };
    const cplMeName = computed(() => {
      const v = String(cplCfg.value.myName || "").trim();
      return v || (_0x2c9b17.value && _0x2c9b17.value.name) || "我";
    });
    const cplTaName = computed(() => {
      const v = String(cplCfg.value.taName || "").trim();
      return v || (_0x4093ab.value && _0x4093ab.value.name) || "TA";
    });
    const cplMeFace = computed(() => cplCfg.value.myFace || (_0x2c9b17.value && _0x2c9b17.value.face) || "");
    const cplTaFace = computed(() => cplCfg.value.taFace || (_0x4093ab.value && _0x4093ab.value.face) || "");
    const cplDays = computed(() => {
      /* 统一按市面倒数日的口径：两个日期直接相减，今天不算。
         开始日=昨天 → 1 天；=今天 → 0（显示「就是今天」）；=未来 → 还差几天 */
      const d0 = _cplDate(cplCfg.value.startDate);
      if (!d0) { return 0; }
      const diff = Math.round((_cplToday() - d0) / 86400000);
      return diff >= 0 ? diff : -diff;
    });
    const cplDaysAhead = computed(() => {
      const d0 = _cplDate(cplCfg.value.startDate);
      if (!d0) { return false; }
      return Math.round((_cplToday() - d0) / 86400000) < 0;
    });
    const cplStartText = computed(() => {
      const d0 = _cplDate(cplCfg.value.startDate);
      if (!d0) { return "点这里挑一个开始的日子"; }
      if (cplDaysAhead.value) { return "到 " + String(cplCfg.value.startDate).replace(/-/g, " · ") + " · 倒着数"; }
      return "从 " + String(cplCfg.value.startDate).replace(/-/g, " · ") + " 起 · 正着数";
    });
    const cplPhotos = computed(() => (cplCfg.value.photos || []));
    /* 叠放：三张叠成一摞，左右滑动把后面那张滑上来放在最上面 */
    const cplStack = computed(() => {
      const ps = cplPhotos.value;
      const cur = (((Number(cplCfg.value.idx) || 0) % 3) + 3) % 3;
      const relOf = k => ((k - cur) % 3 + 3) % 3;
      const stOf = rel => rel === 0
        ? { left: "calc(50% - 77px)", top: "14px", width: "154px", height: "194px", transform: "rotate(-2deg)", zIndex: 6 }
        : (rel === 1
          ? { left: "9%", top: "32px", width: "132px", height: "168px", transform: "rotate(-7deg)", zIndex: 5 }
          : { left: "55%", top: "36px", width: "132px", height: "168px", transform: "rotate(7deg)", zIndex: 4 });
      return [0, 1, 2].map(k => ({ k: k, src: ps[k] || "", front: relOf(k) === 0, st: stOf(relOf(k)) }));
    });
    /* 手势分家：手指一挪动就记下来，后面浏览器补发的 click 全部挡掉，
       这样「滑动」永远不会被当成「点照片换图」。滑动要够远（40px）才翻页 */
    const _cplSwipe = { x: 0, y: 0, t: 0, moved: false };
    const _cplTapUntil = { t: 0 };
    const cplSwipeStart = e => {
      const t = (e && e.changedTouches && e.changedTouches[0]) || null;
      if (!t) { return; }
      _cplSwipe.x = t.clientX;
      _cplSwipe.y = t.clientY;
      _cplSwipe.t = Date.now();
      _cplSwipe.moved = false;
    };
    const cplSwipeMove = e => {
      const t = (e && e.changedTouches && e.changedTouches[0]) || null;
      if (!t) { return; }
      if (Math.abs(t.clientX - _cplSwipe.x) > 10 || Math.abs(t.clientY - _cplSwipe.y) > 10) {
        _cplSwipe.moved = true;
      }
    };
    const cplSwipeEnd = e => {
      const t = (e && e.changedTouches && e.changedTouches[0]) || null;
      if (!t) { return; }
      const dx = t.clientX - _cplSwipe.x;
      const dy = t.clientY - _cplSwipe.y;
      if (_cplSwipe.moved || Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        _cplTapUntil.t = Date.now() + 500;
        if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          const cur = (((Number(cplCfg.value.idx) || 0) % 3) + 3) % 3;
          cplCfg.value.idx = dx < 0 ? (cur + 1) % 3 : (cur + 2) % 3;
          cplSave();
        }
        return;
      }
      /* 按太久（超过 0.6 秒）也不算点击，避免长按后松手误开菜单 */
      if (Date.now() - _cplSwipe.t > 600) { _cplTapUntil.t = Date.now() + 400; }
    };
    const _cplNextDay = a => {
      const d0 = _cplDate(a && a.date);
      if (!d0) { return null; }
      const t = _cplToday();
      for (let y = 0; y < 4; y++) {
        const n = new Date(t.getFullYear() + y, d0.getMonth(), d0.getDate());
        if (n.getMonth() !== d0.getMonth()) { continue; }
        if (n >= t) { return n; }
      }
      return null;
    };
    const cplAnnRows = computed(() => {
      const arr = (cplCfg.value.anns || []).slice();
      const out = arr.map(a => {
        const mode = a.mode || "auto";
        const d0 = _cplDate(a && a.date);
        const t = _cplToday();
        const n = _cplNextDay(a);
        const left = n ? Math.round((n - t) / 86400000) : null;
        let shown = left;
        let text;
        if (!d0) {
          text = "日期没填好";
        } else if (mode === "countdown") {
          // 倒计时：永远数到下一次那天，当天算 0（就是今天）
          shown = left === null ? 9999 : left;
          text = shown === 0 ? "就是今天" : ("还有 " + shown + " 天");
        } else if (mode === "countup") {
          // 正数：从那天起到今天过了多少天，当天算 0
          shown = Math.max(0, Math.round((t - d0) / 86400000));
          text = shown === 0 ? "就是今天" : ("已经过了 " + shown + " 天");
        } else {
          shown = left === null ? 9999 : left;
          text = shown === 0 ? "就是今天" : ("还有 " + shown + " 天");
        }
        return {
          id: a.id, name: a.name || "未命名", kind: a.kind || "ann", mode: mode, date: a.date,
          dateText: String(a.date || "").replace(/-/g, " / "),
          left: shown === null ? 9999 : shown,
          leftText: text
        };
      });
      out.sort((x, y) => x.left - y.left);
      return out;
    });
    const cplPageStyle = computed(() => {
      const th = cplCfg.value.theme || {};
      const st = { "--cpl-fs": String(th.fs || 1) };
      return st;
    });
    const cplSecStyle = computed(() => {
      const th = cplCfg.value.theme || {};
      const a = Math.max(0, Math.min(100, Number(th.alpha) || 100)) / 100;
      const base = th.frost ? (0.42 + a * 0.42) : a;
      return {
        background: "rgba(252,251,252," + base.toFixed(3) + ")",
        backdropFilter: th.frost ? "blur(16px) saturate(1.15)" : "none",
        WebkitBackdropFilter: th.frost ? "blur(16px) saturate(1.15)" : "none"
      };
    });
    /* ── 改字 ── */
    const cplEditTitle = async () => {
      const v = await anPromptAsync("改个名字", "这个页面顶上的标题，随便改。", cplCfg.value.title || "情侣空间", "保存");
      if (v === null) { return; }
      cplCfg.value.title = String(v).trim().slice(0, 12) || "情侣空间";
      cplSave();
    };
    const cplEditName = async who => {
      const isMe = who === "me";
      const v = await anPromptAsync(isMe ? "我的昵称" : "TA 的昵称", "只在这个页面显示，跟联系人资料、个人资料都不牵扯。", isMe ? cplCfg.value.myName : cplCfg.value.taName, "保存");
      if (v === null) { return; }
      const t = String(v).trim().slice(0, 12);
      if (isMe) { cplCfg.value.myName = t; } else { cplCfg.value.taName = t; }
      cplSave();
    };
    /* ── 图片 ── */
    const _cplClickFile = () => {
      const el = document.getElementById("cplFile");
      if (!el) { return; }
      try { el.value = ""; } catch (e) {}
      try { el.click(); } catch (e) {}
    };
    const cplPickFace = who => {
      cplPickWhat.value = who === "me" ? "face-me" : "face-ta";
      _cplClickFile();
    };
    /* 点拍立得：叠放里点前面那张是翻页；空槽直接选图放进去，已经有图的弹出换 / 移小窗 */
    const cplSlotTap = (i, frontCard) => {
      /* 刚滑完 / 刚长按完：浏览器补发的 click 一律不认 */
      if (Date.now() < _cplTapUntil.t) { return; }
      if (frontCard && cplCfg.value.photos[i]) {
        cplCfg.value.idx = (i + 1) % 3;
        cplSave();
        return;
      }
      if (cplCfg.value.photos[i]) {
        cplPhotoMenu.idx = i;
        cplPhotoMenu.show = true;
      } else {
        cplPickWhat.value = "photo-" + i;
        _cplClickFile();
      }
    };
    const cplFileChosen = async e => {
      const f = (e && e.target && e.target.files && e.target.files[0]) || null;
      try { if (e && e.target) { e.target.value = ""; } } catch (err) {}
      if (!f) { return; }
      if (!/^image\//i.test(String(f.type || ""))) { _showToast("要选一张图片"); return; }
      const what = String(cplPickWhat.value || "");
      const isFace = what.indexOf("face") === 0;
      const _a2xPhoto = !isFace && what.indexOf("photo-") === 0 && _cplIsA2x();
      if (_a2xPhoto) {
        const _idx0 = parseInt(what.slice(6), 10);
        const _cid0 = String(_0x30990b.value || "");
        try { _anMediaGuard(60000); _anNavGuard(4000); } catch (e2) {}
        _cplA2xSnap({ cid: _cid0, idx: _idx0, src: "", at: Date.now() });
        let _src = null;
        try { _src = await _cplA2xPrep(f); } catch (e2) { _src = null; }
        if (!_src) {
          _cplA2xSnapClear();
          _showToast("这张图太大或格式读不出来，换一张小一点的试试");
          return;
        }
        /* 先同步存一份带图快照：就算紧接着被系统回收，照片也不会丢 */
        _cplA2xSnap({ cid: _cid0, idx: _idx0, src: _src, at: Date.now() });
        if (_idx0 >= 0 && _idx0 <= 2) { cplCfg.value.photos[_idx0] = _src; }
        try { cplSave(); } catch (e2) {}
        return;
      }
      const out = await _imgPrep(f, isFace ? 480 : 900, isFace ? 0.82 : 0.78, 0);
      if (!out || !out.src) { _showToast("这张图读不出来，换一张试试"); return; }
      if (what === "face-me") { cplCfg.value.myFace = out.src; }
      else if (what === "face-ta") { cplCfg.value.taFace = out.src; }
      else if (what.indexOf("photo-") === 0) {
        const i = parseInt(what.slice(6), 10);
        if (i >= 0 && i <= 2) { cplCfg.value.photos[i] = out.src; }
      }
      cplSave();
    };
    /* ── 照片菜单 ── */
    const cplPhotoReplace = () => {
      cplPickWhat.value = "photo-" + cplPhotoMenu.idx;
      cplPhotoMenu.show = false;
      _cplClickFile();
    };
    const cplPhotoRemove = async () => {
      const i = cplPhotoMenu.idx;
      const ok = await anConfirmAsync("移掉这张照片", "只从情侣空间里拿掉，聊天里发过的图不受影响。", "移掉");
      if (!ok) { return; }
      cplCfg.value.photos[i] = "";
      cplPhotoMenu.show = false;
      try { if (_cplIsA2x()) { _cplA2xSnapClear(); } } catch (e2) {}
      cplSave();
    };
    /* ── 日子 ── */
    const cplEditStart = () => {
      cplDlg.kind = "start";
      cplDlg.title = "在一起的日子";
      cplDlg.date = cplCfg.value.startDate || _cplTodayStr();
      cplDlg.show = true;
    };
    const cplAnnAdd = () => {
      cplDlg.kind = "ann";
      cplDlg.title = "添加纪念日 · 生日";
      cplDlg.id = "";
      cplDlg.name = "";
      cplDlg.date = _cplTodayStr();
      cplDlg.type = "ann";
      cplDlg.mode = "auto";
      cplDlg.show = true;
    };
    const cplAnnEdit = a => {
      cplDlg.kind = "ann";
      cplDlg.title = "改这个日子";
      cplDlg.id = a.id;
      cplDlg.name = a.name;
      cplDlg.date = a.date;
      cplDlg.type = a.kind || "ann";
      cplDlg.mode = a.mode || "auto";
      cplDlg.show = true;
    };
    const cplAnnDel = async a => {
      const ok = await anConfirmAsync("删掉「" + (a.name || "这个日子") + "」", "删了就不在这个列表里了。", "删除");
      if (!ok) { return; }
      cplCfg.value.anns = cplCfg.value.anns.filter(x => x.id !== a.id);
      cplSave();
    };
    /* ── 主题 ── */
    const cplFrostToggle = () => { cplCfg.value.theme.frost = !cplCfg.value.theme.frost; cplSave(); };
    const cplSetFs = v => { cplCfg.value.theme.fs = v; cplSave(); };
    const cplSetInk = v => { cplCfg.value.theme.ink = v; cplSave(); };
    const cplInkClass = computed(() => "cpl-ink" + (Number(cplCfg.value.theme.ink) || 0));
    const cplBgChosen = async e => {
      const f = (e && e.target && e.target.files && e.target.files[0]) || null;
      try { if (e && e.target) { e.target.value = ""; } } catch (err) {}
      if (!f) { return; }
      if (!/^image\//i.test(String(f.type || ""))) { _showToast("要选一张图片"); return; }
      const out = await _imgPrep(f, 1280, 0.72, 0);
      if (!out || !out.src) { _showToast("这张图读不出来，换一张试试"); return; }
      cplCfg.value.theme.bgImg = out.src;
      cplSave();
    };
    const cplBgClear = () => { cplCfg.value.theme.bgImg = ""; cplSave(); };
    const cplResetTheme = async () => {
      const ok = await anConfirmAsync("恢复默认样子", "底色、磨砂、浓淡、背景图和字号都回到初始。", "恢复");
      if (!ok) { return; }
      cplCfg.value.theme = { bg: "", frost: false, alpha: 100, bgImg: "", bgAlpha: 100, fs: 1, ink: 0 };
      cplSave();
    };
    /* ── 弹窗保存 ── */
    const cplDlgOk = () => {
      const k = cplDlg.kind;
      if (k === "start") {
        const d = String(cplDlg.date || "").trim();
        if (!_cplDate(d)) { _showToast("先挑一天"); return; }
        cplCfg.value.startDate = _cplNormDate(d);
        cplDlg.show = false;
        cplSave();
        return;
      }
      if (k === "ann") {
        const d = String(cplDlg.date || "").trim();
        if (!_cplDate(d)) { _showToast("先挑一天"); return; }
        const nm = String(cplDlg.name || "").trim().slice(0, 16) || (cplDlg.type === "bday" ? "生日" : "纪念日");
        if (cplDlg.id) {
          const t = (cplCfg.value.anns || []).find(x => x.id === cplDlg.id);
          if (t) { t.name = nm; t.date = _cplNormDate(d); t.kind = cplDlg.type; t.mode = cplDlg.mode || "auto"; }
        } else {
          cplCfg.value.anns.push({
            id: "a" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
            name: nm, date: _cplNormDate(d), kind: cplDlg.type, mode: cplDlg.mode || "auto"
          });
        }
        cplDlg.show = false;
        cplSave();
        return;
      }
      cplDlg.show = false;
    };
    const cplApi = {
      cplCfg, cplPanel, cplDlg, cplPhotoMenu, cplTodayRef,
      cplMeName, cplTaName, cplMeFace, cplTaFace, cplDays, cplDaysAhead, cplStartText,
      cplPhotos, cplStack, cplAnnRows,
      cplSwipeStart, cplSwipeMove, cplSwipeEnd,
      cplPageStyle, cplSecStyle, cplInkClass, cplSetInk,
      cplPickWhat,
      openCouple, cplSave, cplEditTitle, cplEditName, cplEditStart,
      cplPickFace, cplSlotTap, cplFileChosen,
      cplPhotoReplace, cplPhotoRemove,
      cplAnnAdd, cplAnnEdit, cplAnnDel, cplDlgOk,
      cplFrostToggle, cplSetFs, cplBgChosen, cplBgClear, cplResetTheme
    };

    const _anDepth = () => {
      let d = 0;
      const add = v => { if (v) { d++; } };
      add(anDlg.show);
      add(termsModal.value);
      add(dscWarnShow.value);
      add(tutorialModal.value);
      add(changelogModal.value);
      add(galleryViewer.value);
      add(_0x5d6ebf.value);
      add(_callPick.value && _callPick.value.open);
      add(_callUi.open);
      add(_saveUi.open);
      add(_0x2ecf89.value);
      add(_0x19a604.value);
      add(pollDlg.value);
      add(pollSettingsOpen.value);
      add(musicInviteDlg.value);
      add(musicInviteSettingsOpen.value);
      add(letterSettingsOpen.value);
      add(!!letterReplyId.value);
      add(_0x450c3a.show);
      add(_0x439d96.show);
      add(_0x637092.show);
      add(_0x174cbf.value);
      add(_0x3aef3b.show);
      add(_0x54406f.show);
      add(editMsgModal.show);
      add(memeXfer.show);
      add(memeHintOpen.value);
      add(_sessionDelId.value);
      add(_0x3f7976.value);
      add(_0x5455e0.value);
      add(_0x21d5a1.value);
      add(pyqCmtMenu.show);
      add(_0x3ab7f2.show);
      add(_0x4175bb.show);
      add(_0x54cfaf.show);
      add(_0x27a814.value);
      add(_0x5c9621.value);
      add(_0xb19897.value);
      add(_0x3bb324.value);
      add(_0x4cb4ef.value);
      add(_0x18ff03.value);
      add(cplPanel.value);
      add(cplDlg.show);
      add(cplPhotoMenu.show);
      add(splashTip.show && _0x3e1c3b.value === "dim");
      add(_0x3d1a05.value !== "tabs");
      add(_0x57b939.value !== "chats");
      return d;
    };
    /* 首页基线：留一条，保证首页第一次返回只提示、第二次才退出。
       v1.0.104：哨兵不再按层数堆一长串（旧做法一旦压多了，一次滑动只吃掉一条空记录，
       看着就是「滑一下没反应」），改成固定「在页面里留 2 条、首页留 1 条」，
       每次返回之后立刻补回来——一层一层退，永远退得动，也永远不会一下退太多 */
    _anPushGuard();
    const _anGuardNeed = () => (_anDepth() > 0 ? 2 : 1);
    const _anEnsureGuard = () => {
      const need = _anGuardNeed();
      let n = 0;
      while (_anHistCount < need && n < 6) {
        if (!_anPushGuard()) { break; }
        n++;
      }
    };
    watch(_anDepth, (n, o) => { if (n > o) { _anEnsureGuard(); } }, { flush: "sync" });
    window.addEventListener("popstate", () => {
      _anHistCount = Math.max(0, _anHistCount - 1);
      const _now = Date.now();
      /* v1.0.186 录屏 / 系统文件页返回时部分 WebView 会误派一次返回，短时间内只补历史不退页 */
      if (_anNavGuardOn()) { try { _anEnsureGuard(); } catch (e) {} return; }
      if (_anSkipPopAt && _now - _anSkipPopAt < 1500) { _anSkipPopAt = 0; _anEnsureGuard(); return; }
      /* 同一下手势后到的重复事件：只把历史补回来，不再多退一层 */
      if (_now - _anBackRunAt < 900) { _anEnsureGuard(); return; }
      _anBackRunAt = _now;
      _anLastNavAt = _now;
      const _d0 = _anDepth();
      const _v0 = _0x3d1a05.value;
      try { _anGoBack(false); } catch (e) {}
      /* 这条历史已经被吃掉了，页面却一层都没退（被某个标志位吞了 / 被节流丢掉），
         就强制退一层：绝不允许「返回了一下还停在原页面」
         v1.0.149：判断要连页面一起看——详情页回私聊时层数都是 1，
         只比层数会被误判成「没退」，又强制退一层跳回主页 */
      if (_d0 > 0 && _anDepth() >= _d0 && _0x3d1a05.value === _v0) {
        try { _anForcePageBack(); } catch (e) {}
      }
      _anEnsureGuard();
    });
    /* iOS 从后台切回来 / bfcache 恢复后历史条数可能已经对不上了，顺手补一下 */
    window.addEventListener("pageshow", () => { setTimeout(() => { try { _anEnsureGuard(); } catch (e) {} }, 60); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        setTimeout(() => {
          try { cplTodayRef.value = Date.now(); } catch (e) {}
          try { _anEnsureGuard(); } catch (e) {}
        }, 120);
      }
    });

    /* 左右边缘向内滑：从屏幕边缘 26px 内起手，水平向内超过 64px 触发 */
    let _anEdge = null;
    const _AN_EDGE = 26;
    const _AN_SWIPE = 64;
    let _anCplEdge = null;
    const _anEdgeStart = e => {
      if (e.touches.length !== 1) { _anEdge = null; _anCplEdge = null; return; }
      const t = e.touches[0];
      const w = window.innerWidth || document.documentElement.clientWidth || 0;
      const left = t.clientX <= _AN_EDGE;
      const right = w > 0 && t.clientX >= w - _AN_EDGE;
      if (!left && !right) { _anEdge = null; return; }
      /* 私聊页右边缘不再当「返回」用：往左一滑是进情侣空间（v1.0.114） */
      if (right && _0x3d1a05.value === "chat" && _0x4093ab.value && !_0x4093ab.value.isGroup) {
        _anCplEdge = { x: t.clientX, y: t.clientY, done: false };
        _anEdge = null;
        return;
      }
      _anCplEdge = null;
      _anEdge = { x: t.clientX, y: t.clientY, dir: left ? 1 : -1, done: false };
    };
    const _anEdgeMove = e => {
      if (_anCplEdge && !_anCplEdge.done) {
        if (e.touches.length !== 1) { _anCplEdge = null; return; }
        const tc = e.touches[0];
        const dxc = tc.clientX - _anCplEdge.x;
        const dyc = tc.clientY - _anCplEdge.y;
        if (Math.abs(dyc) > Math.abs(dxc) * 1.2) { return; }
        if (dxc <= -56) {
          _anCplEdge.done = true;
          _anCplEdge = null;
          openCouple();
        }
        return;
      }
      if (!_anEdge || _anEdge.done || e.touches.length !== 1) { return; }
      const t = e.touches[0];
      const dx = t.clientX - _anEdge.x;
      const dy = t.clientY - _anEdge.y;
      if (Math.abs(dy) > Math.abs(dx) * 1.2) { return; }
      const inward = dx * _anEdge.dir;
      if (inward < _AN_SWIPE) { return; }
      _anEdge.done = true;
      _anEdge = null;
      /* 原生边缘返回刚处理过（苹果上两者会同时来），这一下就不再退一层 */
      if (Date.now() - _anBackRunAt < 900) { return; }
      if (!_anNavReady()) { return; }
      _anBackRunAt = Date.now();
      if (_anDepth() > 0) { _anSkipPopAt = Date.now(); }
      _anGoBack(true);
    };
    const _anEdgeEnd = () => { _anEdge = null; _anCplEdge = null; };
    document.addEventListener("touchstart", _anEdgeStart, { passive: true, capture: true });
    document.addEventListener("touchmove", _anEdgeMove, { passive: true, capture: true });
    document.addEventListener("touchend", _anEdgeEnd, { passive: true, capture: true });
    document.addEventListener("touchcancel", _anEdgeEnd, { passive: true, capture: true });

    return {
      view: _0x3d1a05,
      updateAppBadge,
      activeTab: _0x57b939,
      activeContactId: _0x30990b,
      activeContact: _0x4093ab,
      contacts: _0x490961,
      myProfile: _0x2c9b17,
      globalConfig: _0x2414f4,
      settingsOpen: _0x19a604,
      settingSub: _0x51f52e,
      openCardsLib,
      showExportModal: _0x2ecf89,
      sheetHeight: _0x4b8388,
      sheetFull: _0x4b5a39,
      sheetSnapping: _0x57d19c,
      dragStart: _0x224ad2,
      dragMove: _0x4a447d,
      dragEnd: _0xeeadb8,
      dragStartMouse: _0x2731c9,
      chatSearch: _0x549f0f,
      searchActive: _0x18ff03,
      searchContactResults: _0x39ad07,
      searchMsgResults: _0x4d49a5,
      highlight: _0x52974e,
      groups: _0x12a8cd,
      plusMenuOpen: _0x16d5df,
      groupCreate: _0x637092,
      openGroupCreate: _0x14eab0,
      toggleGroupSelect: _0x5d5972,
      confirmGroupCreate: _0x36b2fd,
      allChats: _0x668074,
      pinnedIds: _0x42d9dd,
      isPinned: _0x1f1650,
      togglePin: _0x368ae3,
      chatCtxMenu: _0x4175bb,
      openChatCtx: _0x1fb12c,
      startLongPress: _0x32cf7a,
      cancelLongPress: _0x41ea17,
      startAvatarLongPress: _0x591b4c,
      cancelAvatarLongPress: _0xa4eea6,
      atMemberByAvatar: _0x577f1d,
      showAddContact: _0x174cbf,
      newContactName: _0x1ce910,
      contactSearch: _0x22bc2e,
      flowRef: _0x57a26a,
      textareaRef: _0x586cd2,
      blurChatInput,
      draft: _0x2bcd8d,
      draftHasText: _0x_draftHas,
      composing: _0x17a1f4,
      composingSenders: _0x5563f9,
      zoomSrc: _0x5d6ebf,
      changelogModal,
      openLogVer,
      hasUnreadLog,
      isLogUnread,
      markLogRead,
      markAllLogRead,
      logUnread,
      logRead,
      anLogLatest: _logLatestVer,
      toggleLogVer,
      openLogDay,
      toggleLogDay,
      changelogDays,
      changelogCards,
      openLogItem,
      toggleLogItem,
      tutorialModal,
      termsAccepted,
      termsAgreed,
      termsInput,
      termsInputTouched,
      termsRejected,
      termsInputOk,
      termsCanSubmit,
      termsSplashTimeout,
      termsConfirmText: TERMS_CONFIRM_TEXT,
      termsSections: TERMS_SECTIONS,
      dscWarnShow,
      dscWarnOk,
      termsModal,
      acceptTerms,
      rejectTerms,
      nightMode,
      toggleNightMode,
      msgFont,
      msgFontFamily,
      fontOptions: FONT_OPTIONS,
      fontPreview,
      fontTune,
      setFontTune,
      fpCharset,
      setMsgFont,
      randBoostOn,
      randPanel,
      enterNlPanel,
      randOpenPanel,
      randToggleBoost,
      randEnableNow,
      randSelfCheckText,
      anDrawPick: _drawPick,
      anCplIsA2x: _cplIsA2x,
      anCplA2xRecover: _cplA2xRecover,
      anCplCfg: cplCfg,
      anCplFileChosen: cplFileChosen,
      anCplPickWhat: cplPickWhat,
      anCplSave: cplSave,
      anCplSetCid: _v => { _0x30990b.value = _v; },
      anCplPerChat: () => _cplPerChat(),
      anCplLoad: () => _cplLoad(),
      changelogList,
      isGroupOff: _isGrpOff,
      gcSearch: _gcQ,
      gcTotal: _gcTotal,
      gcIndex: _gcIdx,
      gcGroupHitKeys: _gcGroupHitKeys,
      gcFlatHitKeys: _gcFlatHitKeys,
      gcInput,
      gcNext,
      gcPrev,
      gcClear,
      closeChangelog,
      closeTutorial,
      activeGroup: _0x4b8a60,
      corpusSearch: _0x221127,
      newItem: _0xa12f40,
      groupMgr: _0x450c3a,
      tabs: _0x171f15,
      tabTitles: _0xf45fca,
      sortedContacts: _0xc4029e,
      filteredContacts: _0x4795e7,
      filteredItems: _0x2e86ed,
      libRows: _anVRows,
      libPadTop: _anVPadTop,
      libPadBot: _anVPadBot,
      libOnScroll: _anVOnScroll,
      currentGrp: _0xfcdbec,
      avatarBg: _0x14ced7,
      lastMsg: _0x4a3b05,
      lastTime: _0x11c3b5,
      unread: _0x5ebd50,
      openChat: _0x15b9ee,
      openChatToMsg: _0x140896,
      openContactDetail: _0xb048ea,
      goBack: _0x3de341,
      openSettings: _0x4b43db,
      openContactSetting,
      closeSettings: _0x4a02eb,
      openGroupSettings: _0x2aa8c2,
      renameGroup: _0x115926,
      changeGroupFace: _0x51933a,
      addMemberModal: _0x439d96,
      addMemberCandidates: _0x40506e,
      openAddGroupMember: _0xae00bb,
      toggleAddMemberSelect: _0x36bc90,
      confirmAddGroupMember: _0x44c1aa,
      groupMemberManage, removeGroupMember,
      getMemberName: _0x419914,
      getMemberFace: _0x4f23a3,
      quoteSenderName: _0x5c2e71,
      wrapEmoji: _wrapEmoji,
      czHtml: _czHtml,
      confirmAddContact: _0x351a02,
      renameContact: _0x3cd055,
      changeContactFace: _0x359eea,
      deleteContact: _0x2bcacb,
      deleteGroup: _0x493477,
      clearCurrentChat: _0x1a5a33,
      editMyProfile: _0x51d33d,
      editMyBalance: _0x758ce9,
      editContactBalance: _0x5a705b,
      doChangeAvatar: _0x3294c9,
      profileEditName: _0x50c901,
      profileEditBalance: _0xda4888,
      profileEditMode: _0x52bbee,
      startEditName: _0x5a426b,
      confirmEditName: _0xcc2539,
      startEditBalance: _0x3a981e,
      startEditWalletBalance: _0x39de06,
      confirmEditBalance: _0x1006e6,
      walletEditId: _0x3f200a,
      walletEditVal: _0x34b690,
      startContactBalance: _0x485474,
      confirmContactBalance: _0x5cae76,
      splashVideoUrl: _0x56ab14,
      splashPlaying: _0x33afaa,
      splashVideoRef: _0x51654b,
      splashVideoReady,
      uploadSplashVideo: _0x125c65,
      deleteSplashVideo: _0x5c3a15,
      playSplashNow: _0x25f32e,
      splashDone: _0x652831,
    dimFinish,
    dimStageRef,
    dimSplashOn,
    splashTip,
    splashTipKeep,
    splashTipOff,
    toggleDimSplash,
      appPhase: _0x3e1c3b,
      nv: _0x523508,
      backupTipVisible: _0x366deb,
      backupTipProgress: _0x2130e7,
      showBackupTip: _0x1300c2,
      chatPlusOpen: _0x27a814,
      closeAllChatPanels,
      saveUi: _saveUi,
      saveSizeText: _saveFmtSizeText,
      closeSavePanel,
      saveCopyAll,
      saveCopyName,
      saveShareOrDownload,
      saveDownloadFile,
      exportBusy: _exportBusy,
      callUi: _callUi,
      callMiniAvatarOn, callMiniAvatarIdx, callMiniFaces, callMiniCurFace,
      callMiniRef, callMiniPhoneRef, callMiniAvRef, callMiniAvImgRef, callMiniAvSpanRef, callMiniTimeRef,
      callSkin: _callSkin,
      callBubbleSkin: _callBubbleSkin,
      callV2: _callV2,
      callElapsedText: _callElapsedText,
      callStreamRef: _callStreamEl,
      callSelfVideoRef: _callSelfVideo,
      startCall,
      incomingCall,
      answerCall,
      rejectCall,
      endCall,
      callToggleRecord,
      callSendText,
      callChatSync: callChatSync,
      toggleCallChatSync: toggleCallChatSync,
      callMsgMenu: callMsgMenu,
      onCallMsgTap: onCallMsgTap,
      doCallQuoteMsg: doCallQuoteMsg,
      doCallRecallMsg: doCallRecallMsg,
      doCallDeleteMsg: doCallDeleteMsg,
      callMemeList: callMemeList,
      openCallMeme: openCallMeme,
      sendCallMeme: sendCallMeme,
      callSendHb: callSendHb,
      callToggle,
      callIncomingRate,
      callProRate,
      callHangRate,
      callPeerHangTick: _callPeerHangTick,
      joinedMembers: _callJoinedMembers,
      callBgUrl: _callBgUrl,
      callHasBg: _callHasBg,
      callBlurToggleable: _callBlurToggleable,
      callBlurText: _callBlurText,
      callPick: _callPick,
      callPickList: _callPickList,
      callPickCanOk: _callPickCanOk,
      callPickToggle,
      callPickConfirm,
      callPickClose,
      openCallPick,
      startGroupCall,
      callBgInputRef: _callBgInput,
      callPickBg,
      onCallBgPick,
      callClearBg,
      playCallVoice,
      callMinimize,
      callRestore,
      callMiniStyle: _callMiniStyle,
      callMiniDragStart,
      callSelfStyle: _callSelfStyle,
      callSelfDragStart,
      rejectPendingCall,
      acceptPendingCall,
      callHangup,
      callHangupOk,
      callHangupCancel,
      callInviteMember,
      callToggleMemberMute,
      callToggleFilter,
      callSwitchKind,
      panelMembers: _callPanelMembers,
      streamView: _callStreamView,
      filterName: _callFilterName,
      hongbao: _0x3aef3b,
      hbDetail: _0x54406f,
      openHongbao: _0x3470d4,
      sendHongbao: _0x3b54a4,
      receiveHongbao: _0x9fabb4,
      returnHongbao: _0x479685,
      money: _money,
      balOf: _balOf,
      onHongbaoClick: _0x4cd893,
      onTransferClick: _0x494d67,
      toggleHbTarget: _0x3dff0a,
      addHbRemark: _0x5d810f,
      editHbRemark: _0x5aeed2,
      deleteHbRemark: _0x16f307,
      hbRemarkSplit,
      syncHbRemarkRates,
      toggleHbRemarkLink,
      sendMsg: _0x1d74c1,
      chatRecOn: chatRecOn,
      chatRecSec: chatRecSec,
      toggleChatRec: toggleChatRec,
      cancelChatRec: cancelChatRec,
      doPlayMsgVoice: doPlayMsgVoice,
      voicePlayingId: voicePlayingId,
      kickReply: _0x4b3e3e,
      hbDupOf: _hbDupOf,
      tipDupOf: _tipDupOf,
      setupProactive: _0xada4b8,
      handleImageUpload: _0x300545,
      dropMsg: _0x2c2213,
      atMenuOpen: _0x3bb324,
      onDraftInput: _0x302885,
      onDraftKeydown: _0x4e4bc8,
      insertAt: _0xe3ab94,
      msgMenu: _0x54cfaf,
      quoteRef: _0x4cb4ef,
      openMsgMenu: _0x3ec743,
      doDeleteMsg: _0x16d17d,
      doRecallMsg: _0x572012,
      doEditMyMsg,
      quickEditMsg,
      editMsgModal,
      submitEditMsg,
      cancelEditMsg,
      openEditMsgModal,
      openEditCommentModal,
      openEditPokeCard,
      pyqCmtMenu,
      pyqCmtActiveId,
      openPyqCmtMenu,
      closePyqCmtMenu,
      pyqCmtMenuEdit,
      pyqCmtMenuDelete,
      pyqCmtMenuReply,
      doReEditRecallMsg,
      showRecallOriginal,
      doQuoteMsg: _0x7947ec,
      scrollToMsg: _0x139f1e,
      needDate: _0x590b4f,
      winMsgs: _winMsgs,
      winBase: _winBase,
      winHasMore: _winHasMore,
      winMore: _winMore,
      winScroll: _winScroll,
      chatImgSrc,
      chatImgZoom,
      stampDate: _0x9de049,
      stampTime: _0x1edd8f,
      needAvatar: _0x3265b7,
      createGroup: _0x486fb6,
      manageGroup: _0x5f3b30,
      manageGroupDeb: _0x4e2b9d,
      confirmGroupRename: _0x39af13,
      deleteCurrentGroup: _0x4fcc6b,
      clearAllCards: _0x56c7a1,
      dedupeCurrentGroup: _0x5851fb,
      dedupeAllGroups: _0x1d8a6e,
      dedupeResult: _0x452d69,
      dedupePokeCards,
      dedupeUserPokeCards,
      dedupeAllPokeCards,
      dedupeAllGroupPokeCards,
      pokeDedupeResult,
      userPokeDedupeResult,
      pokeAllDedupeResult,
      groupPokeAllDedupeResult,
      cardSearchScope: _0x5c0a1e,
      itemGrpName: _0x3e1d72,
      cardMulti: _0x9c2d11,
      cardSel: _0x7b3e05,
      cardTarget: _0x8f1a44,
      toggleSelectAll: _0x70a4c1,
      toggleCardSel: _0x55b2e3,
      transferSelected: _0x9c0f4d,
      fillSummary: _0x6a4c1f,
      addItem: _0x59ea19,
      removeItem: _0x57f16b,
      doExport: _0x2f73e8,
      exportCurrentGroup: _0x5d9482,
      importToCurrentGroup: _0xbc7255,
      importCards: _0x3ba47c,
      uploadWall: _0x562bd1,
      wipeAll: _0x4cecf6,
      exportLog: _0x6b49f3,
      persist: _0x3104df,
      showClearChatPicker: _0x3f7976,
      dataOpLog: _0xbb7800,
      storageStats: storageStats,
      calculateStorageStats: calculateStorageStats,
      openGallery: openGallery,
      galleryItems: galleryItems,
      galleryShow: galleryShow,
      galleryLoading: galleryLoading,
      galleryViewer: galleryViewer,
      galleryTotalStr: galleryTotalStr,
      galleryLoadMore: galleryLoadMore,
      galleryOpen: galleryOpen,
      galleryClose: galleryClose,
      exportAllData: _0x352eb3,
      importAllData: _0x3b8985,
      clearChatOf: _0x2ef44b,
      wipeAllData: _0x5d793c,
      pokePanelOpen: _0xb19897,
      pokeCardInput: _0x4c10ae,
      userPokeCardInput: _0x305064,
      myMemes: _0x54c472,
      memePanelOpen: _0x5c9621,
      memeHintOpen: memeHintOpen,
      pasteIntoText,
      pasteJoin,
      memeTab: _0x4e52a3,
      memeSrcTab,
      memeRatioPanel,
      memeBuiltinRatioCur,
      memeSrcList,
      builtinMemes,
      builtinManage,
      builtinSelected,
      builtinRestoreOpen,
      builtinRestoreList,
      toggleBuiltinSelect,
      toggleSelectAllBuiltin,
      deleteSelectedBuiltin,
      openBuiltinRestore,
      restoreBuiltinOne,
      restoreBuiltinAll,
      openMemeRatioPanel,
      onMemeRatioInput,
      memeAddBusy: _memeAddBusy,
      memeAddDone: _memeAddDone,
      memeAddTotal: _memeAddTotal,
      memeXfer,
      memeXferOpen,
      memeXferRun,
      memeXferCurLabel,
      memeXferLibOptions,
      memeXferSrcCount,
      memeXferSelCount,
      memeXferSelDisabled,
      memeXferBtnLabel,
      memeManage: _0x1cd61f,
      memeSelected: _0x235699,
      contactMemes: _0x132f4c,
      contactMemeManage: _0xd27f0,
      contactMemeSelected: _0x13e24c,
      openMemePanel: _0x528b35,
      addMemes: _0x135cb5,
      addContactMemes: _0x36ba61,
      sendMeme: _0x44300c,
      sendContactMeme: _0x34ed7f,
      toggleMemeSelect: _0x4f7984,
      toggleSelectAllMemes: _0x513199,
      deleteSelectedMemes: _0x2b228c,
      toggleContactMemeSelect: _0x4dbf89,
      toggleSelectAllContactMemes: _0x538f9b,
      deleteSelectedContactMemes: _0x471fd3,
      groupPokeToUserInput: _0x1c0f83,
      groupPokeMemberInput: _0x3008cc,
      pokePickStep: _0x3359da,
      pokePickMember: _0x3e19ae,
      openPokePanel: _0x2c8213,
      addPokeCard: _0x592935,
      addUserPokeCard: _0x418dd0,
      addGroupPokeToUserCard: _0x35407c,
      addGroupPokeMemberCard: _0x49dd38,
      sendPoke: _0x37f425,
      maybePoke: _0x2f6b5d,
      pyqOpen: _0x48ace0,
      pyqSettingsOpen: _0x17631e,
      pyqPublishOpen: _0x467cf8,
      pyqShowFavs: _0x5e0b1d,
      pyqPosts: _0x45c508,
      pyqFavs: _0x5470e8,
      pyqFavPosts: _0x2175f9,
      pyqProfile: _0x5dc15f,
      pyqSettings: _0x4a1026,
      pyqSave: _0x502407,
      // ── 公共评论字卡库（朋友圈设置页）──
      pyqPeerInit: _0x6f2c15,
      pyqPeerActive: _0x9d31c0,
      pyqPeerSearch: _0x6c2b9e,
      pyqPeerScope: _0x4f7a2d,
      pyqPeerMulti: _0x1e5c88,
      pyqPeerSel: _0x2a9c4b,
      pyqPeerTarget: _0x77b1e4,
      pyqPeerNewItem: _0x8c3d2a,
      pyqPeerDedupeResult: _0x5b0e91,
      pyqPeerGroupModal: _0x3ab7f2,
      pyqPeerFiltered: _0x8f0ac1,
      pyqPeerCurrentGrp: _0x2c7e45,
      pyqPeerCreateGroup: _0x3b8d17,
      pyqPeerManageGroup: _0x5a7e30,
      pyqPeerSaveGroup: _0x71c9b4,
      pyqPeerDeleteCurrentGroup: _0x2d9ef8,
      pyqPeerClearAll: _0x3f9a1b,
      pyqPeerAddItem: _0x64e0a2,
      pyqPeerRemoveItem: _0x74b3c9,
      pyqPeerItemGrpName: _0x1a6f83,
      pyqPeerToggleSel: _0x3c5d70,
      pyqPeerToggleSelectAll: _0x60d1f8,
      pyqPeerTransfer: _0x7f2c03,
      pyqPeerExportCurrent: _0x9ae4d7,
      pyqPeerExportAll: _0x7b25c0,
      pyqPeerImportCurrent: _0x86f1c2,
      pyqPeerImportAll: _0x7e4a38,
      pyqPeerDedupeAll: _0x1d0a5c,
      pyqPeerDedupeCurrent: _0x4a7f16,
      pyqPeerPick: _0x4caf6f,
      pyqDraft: _0x328c95,
      pyqDraftImgs: _0xbeb11c,
      pyqEditingId: _0x356127,
      pyqCmtTarget: _0x21d5a1,
      pyqCmtText: _0x1a42c1,
      pyqCmtPlaceholder: _0x56a502,
      pyqCmtRef: _0x4afdf2,
      pyqFmtTime: _0x417c86,
      pyqOpenPublish: _0x35af9c,
      pyqPublish: _0x50154d,
      pyqLike: _0x501f9c,
      pyqToggleFav: _0x2215a0,
      pyqDeletePost: _0x45ae47,
      pyqStartComment: _0x256d07,
      pyqSendComment: _0x5d202b,
      pyqStartEdit: _0x515713,
      pyqAddDraftImg: _0x39a12b,
      pyqChangeCover: _0xf99278,
      pyqChangeAvatar: _0x428218,
      setupContactPyq: _0x2a7d64,
      pyqContactTimers: _0x2f0971,
      pyqPickCard: _0x483e35,
      pyqPeerCardInput: _0x3107ff,
      pyqAddPeerCard: _0x15540d,
      pyqPickPeerCard: _0x4caf6f,
      pyqSetupPeerInteract: _0x4311fe,
      pyqSearchKw: _0x2d586b,
      pyqFilteredPosts: _0x4667c0,
      pyqLog: _0x417001,
      pyqLogOpen: _0x5455e0,
      pyqLogUnread: _0x3f8965,
      pyqClearAllPosts: _0x1e5c58,
      pyqModes: _0x5bfc9d,
      pyqMode: _0x5b21a9,
      pyqDraftVideo: _0x1383da,
      pyqDraftMusic: _0x480a43,
      pyqDraftLocation: _0x360bb4,
      pyqModePlaceholder: _0x4c18f5,
      pyqCanPublish: _0x4a4255,
      pyqInitDraft: _0x29e55b,
      pyqAddVideo: _0x293baf,
      playPyqVideo: playPyqVideo,
      restorePyqMediaURLs: restorePyqMediaURLs,
      pyqAddMusic: _0x33e1ca,
      pyqEditLocation: _0xe1334e,
      pyqEditBio: _0x396a8d,
      fabX: _0x256134,
      fabY: _0x51a3f5,
      fabDragStart: _0x422fc9,
      fabClick: _0x1ef7b9,
      viewTitles: _0x101cc2,
      chatStats: chatStats,
      openChatStats: openChatStats,
      chatStatsTab: chatStatsTab,
      chatStatsPick: chatStatsPick,
      chatStatsReset: chatStatsReset,
      keepAliveActive,
      keepAliveAutoStart,
      hasWakeLock,
      keepAliveDiag,
      notifDiag,
      pushChannelState,
      describeNotifyEnv,
      refreshPushChannelState,
      startBackgroundKeepAlive,
      stopBackgroundKeepAlive,
      toggleKeepAliveAutoStart,
      notifPermission,
      pushSettings,
      requestNotificationPermission,
      triggerTestPush,
      savePushSettings,
      showNotification,
      forceStep: _forceStep,
      toastMsg: _toastMsg,
      anDlg,
      anDlgClose,
      anDlgOkClick,
      showToast: _showToast,
      doForcePull: _doForcePull,
      sessionDelId: _sessionDelId,
      askDeleteSession: askDeleteSession,
      deleteSession: deleteSession,
      exportPokeTxt: exportPokeTxt,
      importPokeTxt: importPokeTxt,
      sendSimpleNotification,
      dispatchIncomingMessageNotification,
      sendMomentsPostNotification,
      sendMomentsLikeNotification,
      sendMomentsCommentNotification,
      sendMomentsReplyNotification,
      sendMomentsPeerNotification,
      v67, v67Save, v67Chats, v67Now, v67FmtLeft, v67VoterText,
      pollDlg, pollForm, openPollDlg, pollAddOpt, pollDelOpt, pollSend, pollVote, pollCount, pollTotal, pollAnswered,
      pollTargetIsGroup, pollMembers, pollToggleMember, pollAllMembers, pollNoMember,
      musicChatGapMax, musicChatGapMaxUnit, musicSetGapMax, musicSetGapMaxUnit,
      letterDraft, letterTargetId, letterTargetName, letterSend, letterToggle,
      musicForm, musicInviteChatId, musicUpload, musicAddUrl, musicCover, musicDiscCover, musicSetCover,
      musicSetDefaultCover, musicRename, musicDelSong, musicPlay, musicToggle, musicSeek, musicNext, musicPrev,
      musicFmt, musicOpenPlayer, musicHidePlayer, musicSendInvite, musicAccept, musicFindSong,
      musicPerChat, musicChatRate, musicToggleChat, musicSetRate, musicDiscClick,
      musicInviteDlg, musicInviteSongId, musicInviteSettingsOpen, musicInviteTargetName,
      openMusicInviteDlg, musicInviteSend, musicInviteStateText, musicInviteHint,
      musicChatCfg, musicChatGap, musicChatGapUnit, musicSetGap, musicSetGapUnit, letterToday,
      v67Time, pollSettingsOpen, letterSettingsOpen, pollHistory, openPollHistory, pollClearHistory,
      pollChatName, pollSaveCfg,
      letterThreads, letterThread, letterThreadState, letterRounds, letterWaiting, letterCanReply, letterStartedBy,
      letterLines, letterPeerName, letterPaperOf, letterPaperSet, letterPaperUpload, letterPaperClear,
      letterOpenThread, letterCloseThread, letterRoundCount, openLetterBox, letterBoxClear, letterOpenChat,
      letterReadId, letterReadThread, letterReadTitle, letterReadOpen, letterReadClose, letterReadCard,
      letterLegacyOpen, letterEnvName, letterCardTo, letterCardSeal, letterCardCount, letterCardTitle,
      letterManage, letterSel, letterManageOn, letterManageOff, letterSelected, letterAllSel, letterSelAll,
      letterTapEnv, letterDelSel,
      bubbleOpts,
      blockCfg,
      blockToggle,
      blockDraft, blockEffRate, blockEnter, blockSave, unblockToggle,
      sysAccEnter, sysAccToggle, sysAccNameSave, sysAccFacePick,
      blockUnits,
      blkUnitsMH,
      blockStatus,
      blockFailMark,
      blockTick: _blkTick,
      blockReg: _blkReg,
      toggleUserBlock,
      userBlkMark,
      openAvatarDetail,
      cdEdgeStart, cdEdgeMove, cdEdgeEnd,
      avatarTouchStart,
      avatarTouchEnd: _avTapEnd,
      letterReplyId, letterReplyDraft, letterReplyOpen, letterReplyCancel, letterReplySend,
      player, playerDragStart,
      ...cplApi,
      ...psApi
    };
  }
}).mount("#app");
/* 应用已挂载完成：安全门收到这个标记后才真正切到使用页，避免中间空白 */
try { window.__anAppReady = true; document.dispatchEvent(new Event("an-app-ready")); } catch (e) {}
