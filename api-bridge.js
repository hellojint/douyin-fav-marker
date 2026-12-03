/**
 * api-bridge.js — 注入抖音页面 MAIN world 的请求桥（v2.6.1）
 *
 * v2.6.1：新增请求白名单——只放行 www.douyin.com 四个只读收藏接口的
 * GET（listcollection 允许 POST），越界一律拒绝并回 bridge-deny-url。
 *
 * v2.6.0 借鉴 GreasyFork 606577「抖音喜欢收藏管理器」：
 *   ① parseBigJson()：≥16 位数字先转字符串再 JSON.parse，防 19 位 aweme_id 精度丢失；
 *   ② 支持 viaFetch：走页面被抖音 hook 过的 window.fetch（606577 的 @grant none 路线），
 *      与旧 XHR 重放做 A/B 对照；
 *   ③ 响应识别 HTML 验证页 / 空响应，回传 verify/empty 标记供上层分级处理。
 *
 * 原理（借鉴 Hannah2227/douyin-favorite-MyLike 的 page-request 设计）：
 * content script（隔离世界）直接 fetch 受 CORS 限制；MAIN world 里的
 * window.fetch 被抖音前端 webmssdk 包装，同源请求出去前自动补
 * a_bogus / X-Bogus 签名 —— 所以让页面自己发请求，结果经 postMessage
 * 回传给隔离世界的 content script。
 *
 * 响应解析必须在本脚本（MAIN world）内完成：content script 拿到的
 * 任何对象都要经结构化克隆，超过一定大小的响应会被截断/丢弃
 * （大收藏夹整页 JSON 正是重灾区）。所以这里只回传"压缩后的行数据"。
 *
 * 只做请求透传 + 字段裁剪，不收 cookie、不外传任何数据。
 */
(function () {
  // v2.5.5 版本水印：ready/resp 都带 bv，content 侧汇总所有见过的 bv——
  // 诊断里出现两个以上版本串 = 实锤多个扩展实例共存抢答。
  var BRIDGE_VERSION = '2.6.1';
  if (window.__dyfmBridge) {
    // 已有桥在场：不强占（旧实例的守卫会先 return），但把自己的版本广播出去，
    // 让 content.js 的桥版本汇总能数出页面上到底有几个桥。
    try { window.postMessage({ __dyfm: 1, type: 'ready', bv: BRIDGE_VERSION + '(shadow)' }, '*'); } catch (e) {}
    return;
  }
  window.__dyfmBridge = true;

  /** 与既有 DOM 收录完全一致的 img 归一化（content.js normalizeImg 的严格副本） */
  function normalizeImg(url) {
    if (!url || url.indexOf('data:') === 0 || url.indexOf('blob:') === 0) return '';
    var u = String(url).split('?')[0];
    u = u.replace(/^https?:\/\/[^/]+/i, '');
    if (u.indexOf('//') === 0) u = u.replace(/^\/\/[^/]+/i, '');
    u = u.replace(/~tplv-[^/]*$/i, '');
    u = u.replace(/\.(jpeg|jpg|png|webp|heic|avif)$/i, '');
    u = u.replace(/\/(?:small|medium|large|thumb|origin)\//gi, '/');
    if (u.length < 12) return '';
    return u;
  }

  /** video.duration 毫秒 → DOM 卡片同款的 mm:ss（超过 1 小时自动 h:mm:ss） */
  function fmtDur(ms) {
    var s = Math.round(Number(ms) / 1000);
    if (!s || s <= 0) return '';
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    var mm = (m < 10 ? '0' : '') + m, sp = (ss < 10 ? '0' : '') + ss;
    return h ? (h + ':' + mm + ':' + sp) : (mm + ':' + sp);
  }

  function pickCover(aweme) {
    var v = aweme.video || {};
    var lists = (v.cover && v.cover.url_list) || (v.origin_cover && v.origin_cover.url_list) ||
      (aweme.images && aweme.images[0] && aweme.images[0].url_list) || [];
    return lists[0] || '';
  }

  /** 收藏/夹内作品 → 精简行（id/title/duration/imgKey），克隆安全 */
  function mapAwemeList(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i] || {};
      var id = String(a.aweme_id || (a.aweme_info && a.aweme_info.aweme_id) || '');
      if (!/^\d{6,30}$/.test(id)) continue;
      var src = a.aweme_info || a;
      var title = String(src.desc == null ? '' : src.desc).slice(0, 80);
      var dur = Number((src.video && src.video.duration) || 0);
      out.push({
        id: id,
        title: title,
        duration: fmtDur((src.video && src.video.duration) || 0),
        imgKey: normalizeImg(pickCover(src)),
      });
    }
    return out;
  }

  /** 收藏夹列表 → 精简行（id/name/count），字段与 DOM 登记 + MyLike parse 双兼容 */
  function mapCollectsList(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var f = list[i] || {};
      var id = String(f.collects_id_str || f.collects_id || '');
      if (!/^\d{1,30}$/.test(id)) continue;
      out.push({
        id: id,
        name: String(f.collects_name || f.name || '未命名收藏夹').slice(0, 40),
        count: Number(f.aweme_count || f.total_number || f.total || 0) || 0,
      });
    }
    return out;
  }

  /** v2.6.0：抖音的 aweme_id 是 19 位，JS Number 装不下。直接 JSON.parse
   *  会把尾数四舍五入，导致 id 指纹与 DOM 收录对不上（表现为「原始有条目、
   *  解析 0 行」的假空壳）。借 606577 的 parseBigJson：≥15 位整数先加引号。 */
  function parseBigJson(text) {
    var safe = String(text).replace(
      /("(?:aweme_id|collects_id|collects_id_str|sec_user_id|user_id|id|anchor_id)"\s*:\s*)(\d{15,})(?=\s*[,}])/g,
      '$1"$2"'
    );
    return JSON.parse(safe);
  }

  /** 把任意响应体压成可安全克隆的小对象
   *  v2.5.1：兼容列表嵌在 data 下一层的响应变体；拿不到列表时把
   *  status_code / 顶层字段名 / 错误文案全部带回去，不再哑巴报错。
   *  v2.6.0：加 verify/empty 响应分级，供上层区分验证页与风控空壳。 */
  function shrink(text) {
    var s = String(text == null ? '' : text);
    var verify = /^\s*<(!doctype|html)/i.test(s);
    var emptyResp = !s.trim();
    if (verify || emptyResp) {
      return { bad: verify ? 'verify' : 'empty-resp', verify: verify, preview: s.slice(0, 220) };
    }
    var data;
    try { data = parseBigJson(s); } catch (e) { return { bad: 'json', preview: s.slice(0, 220) }; }
    if (!data || typeof data !== 'object') return { bad: 'shape', preview: String(text).slice(0, 220) };
    var hit = null; // [kind, 持有列表的对象, 顶层对象]
    if (Array.isArray(data.aweme_list)) hit = ['aweme', data, data];
    else if (Array.isArray(data.collects_list)) hit = ['collects', data, data];
    else if (data.data && typeof data.data === 'object') {
      var dd = data.data;
      if (Array.isArray(dd.aweme_list)) hit = ['aweme', dd, data];
      else if (Array.isArray(dd.collects_list)) hit = ['collects', dd, data];
    }
    if (hit) {
      var o = hit[1], top = hit[2];
      var cur = o.cursor != null ? o.cursor : (top.cursor != null ? top.cursor : (o.max_cursor != null ? o.max_cursor : top.max_cursor));
      var hm = o.has_more != null ? o.has_more : top.has_more;
      var sc = top.status_code != null ? top.status_code : o.status_code;
      var out = {
        rows: hit[0] === 'aweme' ? mapAwemeList(o.aweme_list) : mapCollectsList(o.collects_list),
        cursor: Number(cur) || 0,
        hasMore: hm === 1 || hm === true || hm === '1',
        sc: String(sc),
      };
      // v2.5.2 探针：认出了列表字段却一行没解析出来时，带原始响应头部回去。
      // 两种病因：rawLen>0 且 raw 里能看到条目＝字段格式变了（过滤太严）；
      // raw 是空数组/带非0状态码＝风控或掉登录返回空壳。
      if (!out.rows.length) {
        out.rawLen = (hit[0] === 'aweme' ? o.aweme_list : o.collects_list).length;
        out.preview = String(text).slice(0, 220);
      }
      return out;
    }
    return {
      empty: true,
      sc: String(data.status_code),
      keys: Object.keys(data).slice(0, 12).join(','),
      em: String((data.extra && data.extra.description) || data.err_msg || data.message || '').slice(0, 80),
      preview: String(text).slice(0, 220),
    };
  }

  /* ---- v2.5.3 请求模板嗅探：偷看页面自己发的 collects 请求参数 ---- *
   * 页面 DOM 能渲染出收藏夹 ⇒ 页面发的 collects/list 必然成功。我们手拼
   * 参数重放返回空壳，多半是缺了页面带的某个必要参数。这里 hook fetch/XHR，
   * 把页面真实请求的 query 原样录下来（模板），重放时以模板为底、只换
   * cursor/count/collects_id，并去掉一次性签名 a_bogus 让拦截器重新签。 */
  var tpl = { list: '', video: '' };
  function captureUrl(u) {
    try {
      if (typeof u !== 'string') return;
      var kind = null;
      if (u.indexOf('collects/video/list') >= 0) kind = 'video';
      else if (u.indexOf('collects/list') >= 0) kind = 'list';
      if (!kind || u.indexOf('?') < 0) return;
      var q = u.slice(u.indexOf('?') + 1);
      if (q === tpl[kind]) return;
      tpl[kind] = q;
      try { window.postMessage({ __dyfm: 1, type: 'tpl', kind: kind, query: q }, '*'); } catch (e) {}
    } catch (e) { /* 嗅探失败绝不影响页面 */ }
  }
  try {
    var nativeFetch = window.fetch;
    window.fetch = function (input, init) {
      var url;
      try { url = typeof input === 'string' ? input : (input && input.url); } catch (e) {}
      try { captureUrl(url); } catch (e) {}
      var pr = nativeFetch.apply(this, arguments);
      // v2.5.7 决定性实验：连「页面自己发的成功请求」的响应也截一份，
      // 用同一个 shrink() 解析后回传结果。页面响应能解出 N 个夹而我们的
      // 重放是空壳 ⇒ 解析器无罪、是重放没被签名；页面响应也解不出 ⇒ 改解析器。
      try {
        if (url && (url.indexOf('collects/list') >= 0 || url.indexOf('collects/video/list') >= 0)) {
          var kind = url.indexOf('collects/video/list') >= 0 ? 'video' : 'list';
          pr.then(function (r) {
            try {
              r.clone().text().then(function (t) {
                var sh = shrink(t);
                window.postMessage({ __dyfm: 1, type: 'selfResp', kind: kind,
                  rows: (sh.rows || []).length, rawLen: sh.rawLen,
                  empty: !!sh.empty, sc: sh.sc, keys: sh.keys,
                  preview: String(sh.preview || '').slice(0, 150) }, '*');
              }).catch(function () {});
            } catch (e) {}
            return r;
          }, function () {});
        }
      } catch (e) { /* 截响应失败绝不影响页面 */ }
      return pr;
    };
    var nativeOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      try {
        if (!this.__dyfmReplay) captureUrl(url);
        // v2.5.8：给页面自发的 collects XHR 记 kind，send 钩子截响应做对照实验
        if (!this.__dyfmReplay && url && url.indexOf('collects/video/list') >= 0) this.__dyfmKind = 'video';
        else if (!this.__dyfmReplay && url && url.indexOf('collects/list') >= 0) this.__dyfmKind = 'list';
      } catch (e) {}
      return nativeOpen.apply(this, arguments);
    };
    var nativeSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      try {
        var k = this.__dyfmKind;
        if (k && !this.__dyfmReplay) {
          var self = this;
          this.addEventListener('load', function () {
            try {
              var sh = shrink(self.responseText);
              window.postMessage({ __dyfm: 1, type: 'selfResp', kind: k,
                rows: (sh.rows || []).length, rawLen: sh.rawLen, empty: !!sh.empty,
                sc: sh.sc, keys: sh.keys, preview: String(sh.preview || '').slice(0, 150) }, '*');
            } catch (e) {}
          });
        }
      } catch (e) {}
      return nativeSend.apply(this, arguments);
    };
  } catch (e) { /* hook 不上就退回纯手拼参数模式 */ }

  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.__dyfm !== 1) return;
    // content script 加载后主动 ping，桥回 ready（document_start 时直接广播会丢失）
    if (d.type === 'ping') {
      try { window.postMessage({ __dyfm: 1, type: 'ready', bv: BRIDGE_VERSION }, '*'); } catch (e) {}
      return;
    }
    // v2.5.3：content script 索要已捕获的请求模板
    if (d.type === 'getTpl') {
      try {
        if (tpl.list) window.postMessage({ __dyfm: 1, type: 'tpl', kind: 'list', query: tpl.list }, '*');
        if (tpl.video) window.postMessage({ __dyfm: 1, type: 'tpl', kind: 'video', query: tpl.video }, '*');
      } catch (e) {}
      return;
    }
    // v2.5.9：SSR 全局变量挖收藏夹（页面第一页是服务端直出，数据就躺在
    // window.__INITIAL_STATE__ 里，压根不用发请求）
    if (d.type === 'ssrProbe') {
      var foundKeys = [];
      var payload = null;
      try {
        Object.keys(window).forEach(function (k) {
          try {
            var v = window[k];
            if (!v || typeof v !== 'object') return;
            var s = JSON.stringify(v);
            if (s && s.indexOf('collects_list') >= 0) foundKeys.push(k + '(' + s.length + 'B)');
          } catch (e) {}
        });
        function deepFind(obj, path, depth) {
          if (payload || depth > 7 || !obj || typeof obj !== 'object') return;
          if (Array.isArray(obj.collects_list)) { payload = { path: path, list: obj.collects_list }; return; }
          Object.keys(obj).forEach(function (kk) { if (!payload) deepFind(obj[kk], path + '.' + kk, depth + 1); });
        }
        deepFind(window.__INITIAL_STATE__ || {}, '__INITIAL_STATE__', 0);
        if (!payload) deepFind(window._SSR_HYDRATED_DATA || {}, '_SSR_HYDRATED_DATA', 0);
      } catch (e) {}
      var rows = payload ? mapCollectsList(payload.list) : [];
      try {
        window.postMessage({ __dyfm: 1, type: 'ssrResp',
          found: foundKeys.join(',') || 'none',
          path: payload ? payload.path : '-',
          arrLen: payload ? payload.list.length : 0,
          rows: rows.length,
          rowList: rows,
          sample: payload && payload.list[0] ? JSON.stringify(payload.list[0]).slice(0, 300) : '' }, '*');
      } catch (e) {}
      return;
    }
    if (d.type !== 'req') return;
    // P2 修复（2026-12-03 审查：桥原本允许任意 URL/方法，只读边界靠自觉）：
    // 白名单强制——只放行 www.douyin.com 的 collects/list、collects/video/list、
    // aweme/favorite、aweme/listcollection 四个只读收藏接口 + GET/POST 方法校验。
    try {
      var u = String(d.url || '');
      var okUrl = /^https:\/\/www\.douyin\.com\/aweme\/v1\/web\/(collects\/list|collects\/video\/list|aweme\/favorite|aweme\/listcollection)\/?\?/.test(u);
      var mth = String(d.method || 'GET').toUpperCase();
      var okMth = mth === 'GET' || (mth === 'POST' && /aweme\/listcollection/.test(u));
      if (!okUrl || !okMth) {
        try { window.postMessage({ __dyfm: 1, type: 'resp', id: d.id, res: { ok: false, err: 'bridge-deny-url', bv: BRIDGE_VERSION } }, '*'); } catch (e2) {}
        return;
      }
    } catch (e) { return; }
    // v2.5.8 关键改动：重放从 fetch 换成 XHR——抖音前端(axios)走的正是 XHR，
    // webmssdk 的签名拦截器挂在 XHR 通道上；此前用 fetch 重放拿不到完整签名，
    // 服务端软失败返回 status_code=0 + 空 collects_list，正是「0 个夹」的真因。
    var settled = false;
    var finish = function (res) {
      if (settled) return;
      settled = true;
      res.bv = BRIDGE_VERSION;   // v2.5.5：应答带桥版本，旧桥抢答时 content 侧可见
      res.via = d.viaFetch ? 'fetch' : 'xhr';   // v2.6.0：A/B 对照用，标出实际通道
      try { window.postMessage({ __dyfm: 1, type: 'resp', id: d.id, res: res }, '*'); } catch (e) {}
    };
    // v2.6.0 对照通道：直接调页面被抖音 hook 过的 window.fetch
    // （606577 的 @grant none 路线），不下 __dyfmReplay 标记。
    if (d.viaFetch) {
      var fTimer = setTimeout(function () { finish({ ok: false, err: 'fetch-timeout12s' }); }, 12000);
      try {
        var opts = {
          method: d.method || 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: Object.assign({ accept: 'application/json, text/plain, */*' }, d.headers || {})
        };
        if (d.body) opts.body = d.body;
        window.fetch(d.url, opts).then(function (r) {
          return r.text().then(function (t) {
            clearTimeout(fTimer);
            var sh = shrink(t);
            finish({ ok: r.status >= 200 && r.status < 300, status: r.status, data: sh });
          });
        }, function (e) {
          clearTimeout(fTimer);
          finish({ ok: false, err: 'fetch-error:' + String((e && e.message) || e).slice(0, 80) });
        });
      } catch (e) { clearTimeout(fTimer); finish({ ok: false, err: String((e && e.message) || e) }); }
      return;
    }
    // 12 秒硬超时：接口黑洞（风控）时快速失败，不拖死整轮扫描
    var timer = setTimeout(function () { try { xo.abort(); } catch (e) {} finish({ ok: false, err: 'timeout12s' }); }, 12000);
    try {
      var xo = new XMLHttpRequest();
      xo.__dyfmReplay = true;
      xo.open(d.method || 'GET', d.url, true);
      xo.withCredentials = true;
      try {
        var hs = Object.assign({ accept: 'application/json, text/plain, */*' }, d.headers || {});
        Object.keys(hs).forEach(function (hk) { xo.setRequestHeader(hk, hs[hk]); });
      } catch (e) {}
      xo.onload = function () {
        clearTimeout(timer);
        var sh = null;
        try { sh = shrink(xo.responseText); } catch (e) { sh = { bad: 'json', preview: String(xo.responseText).slice(0, 220) }; }
        finish({ ok: xo.status >= 200 && xo.status < 300, status: xo.status, data: sh });
      };
      xo.onerror = function () { clearTimeout(timer); finish({ ok: false, err: 'xhr-error' }); };
      xo.ontimeout = function () { clearTimeout(timer); finish({ ok: false, err: 'xhr-timeout' }); };
      xo.send(d.body || null);
    } catch (e) { clearTimeout(timer); finish({ ok: false, err: String((e && e.message) || e) }); }
  });

  try { window.postMessage({ __dyfm: 1, type: 'ready', bv: BRIDGE_VERSION }, '*'); } catch (e) {}
  // 再补发两次，覆盖 content script 稍后加载的时序（无害冗余）
  setTimeout(function () { try { window.postMessage({ __dyfm: 1, type: 'ready', bv: BRIDGE_VERSION }, '*'); } catch (e) {} }, 800);
  setTimeout(function () { try { window.postMessage({ __dyfm: 1, type: 'ready', bv: BRIDGE_VERSION }, '*'); } catch (e) {} }, 2500);
})();
