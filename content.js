/**
 * 抖音收藏整理助手 v2.6.2（实战修复版）
 *
 * v2.6.2 修复（2026-12-03 用户实测「不点全量一两轮就掉」）：
 *   ① 总览检索起点不在顶部时，自动先滚回列表顶再开扫——旧版从中下部
 *      起点往下 1-2 轮就撞上上一趟留下的「没有更多了」底部被误判完成；
 *      「全量模式」勾选并不影响滚动，之前只是碰巧勾全量前手动回了顶。
 *   ② v2.6.1 全部修复保留（apiBody P0、429 即停、80% 对账、导入强 ID、
 *      桥白名单、脱敏）。
 *
 * v2.6.1 修复（2026-12-03 用户第三方离线审查证实，逐条核实后落地）：
 *   ① P0：apiReq resolve 的就是 {ok,status,data}，调用方却读 r.res.data
 *      恒为 undefined ——v2.5 九版「API 判死」极可能是这个 bug 而非风控！
 *      统一 apiBody()，对照探针/翻页/夹内拉取全部改对；
 *   ② P1：http-429/401/403 不再当网络错误重试 3 次，直接判 RATE/AUTH 即停；
 *   ③ P1：API 扫描套用 80% 对账闸门（100 条只回 1 条不再标完成，
 *      队尾补扫最多 2 次，仍不足收尾点名不标完成）；
 *   ④ P1：导入备份沿用强 ID 口径，弱指纹不再跨视频桥接合并；
 *   ⑤ P2：桥加 URL/方法白名单（仅 4 个只读收藏接口）；诊断里模板参数
 *      msToken/webid/fp 等打码；
 *   ⑥ P2（未修，说明）：断点与记录非原子——IDB 逐条写 + misc 整包写，
 *      极端断电可能游标超前记录；重启后 dedupe/对账可自愈，代价仅为
 *      个别夹重扫一遍（幂等），不引入数据丢失，暂不动。
 *
 * v2.6.0 新增（2026-12-03）：
 *   ① API 策略可切换：「模板重放」=v2.5.9 老路；「手拼参数」=抄 606577 的
 *      baseParams + msToken(cookie 解码) + browser fingerprint 参数组，走页面
 *      hook 过的 window.fetch（viaFetch），与 XHR 重放做 A/B 对照；
 *   ② 「API 策略对照」只读探针：两策略各拉一页 collects/list，报告 rows /
 *      status_code / rawLen / 参数键，不写库、不滚动，用来判定谁真正有效；
 *   ③ 大整数 id 先转字符串再解析（api-bridge.parseBigJson），修 19 位精度丢失；
 *   ④ API 断点：每页 cursor 与「剩余收藏夹 pending」写进 misc，中断后续采；
 *   ⑤ 风控分级 AUTH/RATE/VERIFY/EMPTY + 指数退避 + 游标停滞 3 次判定；
 *   ⑥ 全部只读，不取消收藏、不移动夹；老数据与滚动路径完全不动。
 *
 * v2.5.9 修复（2026-11-26 15:52 对照实验定罪：页面自发请求同法解析=5 夹(sc=0)，
 *   我们的重放=0 夹 ⇒ 解析器无罪、重放参数有罪。头号嫌疑=v2.5.3 起把模板里
 *   msToken/webid/fp 当"一次性签名"删了，而拦截器只补 a_bogus ⇒ 缺 msToken 软失败）：
 *   ① 模板重放只剔 a_bogus/X-Bogus/_signature，msToken/webid/fp 等全部保留；
 *   ② 新增 SSR 兜底：重放仍 0 夹时挖 window.__INITIAL_STATE__ 里的 collects_list
 *      （页面第一屏数据服务端直出，无需任何请求），挖到就继续 API 拉作品；
 *   ③ 诊断新增「SSR挖掘」行；报错带 SSR found/path/数组/解析/样本全参数。
 *
 * v2.5.8 修复（重放通道 fetch→XHR）：
 *   ① 桥重放改用 XMLHttpRequest（withCredentials）——对照实验证明页面走 XHR；
 *   ② 对照实验补 XHR open/send+load 双通道截获（replay 用 __dyfmReplay 排除自截）；
 *   ③ 报错文案更新（fetch+XHR 都没截到 ⇒ SSR 直出/缓存）。
 *
 * v2.5.7（对照实验+count 对齐）：重放 count 20→10；页面自发请求响应同款
 *   shrink() 解析回传 rows；bad:json/shape 也带 preview。
 *
 * v2.5.6 修复（2026-11-26 11:20 桥版本行实锤 legacy×2 + 2.5.5×1 共存）：
 *   ① resp 处理重写：带 bv 的新桥应答 = 权威，立即采用；legacy 应答只挂起兜底，
 *      700ms 内新桥没正答才启用（防新桥缺席时挂死）；
 *   ② 由此页面上残留多少个旧桥都不再影响正确性——旧协议缺 rawLen/preview
 *      标记骗过空壳检查的路径被彻底封死。
 *
 * v2.5.5 诊断（2026-11-26 11:10 实测矛盾：报错文案只可能出自 v2.5.0 的旧桥
 *   shrink，而模板嗅探证明新桥在场 ⇒ 页面同时驻留新旧两代注入脚本，旧桥抢答）：
 *   ① 桥 ready/resp 带 bv 版本水印；旧版桥应答则记为 legacy，一目了然；
 *   ② 同页第二个桥注入时不再静默退出，广播 ready(bv=shadow) 让计数可见；
 *   ③ 诊断新增「桥版本」行：应答过的桥计数 + 上次请求实际由哪个桥处理。
 *
 * v2.5.4 诊断（2026-11-26：toast 一闪没，诊断文本里没有 API 线索）：
 *   ① apiTraverse 成败都写入 state.lastApiDiag（时间/夹数/入库数 或 报错原文+当时模板状态）；
 *   ② 「复制诊断」新增两行：API模板嗅探（list 模板参数原文前300字符）/ API上次结果。
 *
 * v2.5.3 修复（2026-11-26 确诊：DOM 能渲染 15 个夹 ⇒ 页面发的 collects/list
 *   成功，我们手拼参数重放返回空壳 ⇒ 缺页面带的必要参数）：
 *   ① 桥 hook 页面 fetch/XHR，嗅探页面真实 collects 请求的完整 query 存为模板；
 *   ② 重放时以模板为底，只覆盖 cursor/count/collects_id，并剔除一次性签名
 *      （a_bogus/msToken 等）让 webmssdk 拦截器对本请求重新签名；
 *   ③ 报错文案带「模板重放/手拼参数」标记，一眼看出模板有没有嗅到。
 *
 * v2.5.2 诊断（2026-11-26 实测「接口正常返回但收藏夹为 0 个」）：
 *   ① 桥对「认出了 collects_list/aweme_list 字段但解析 0 行」的情况带回数组长度
 *      与原始响应前 220 字符；content.js 将其拼进报错 toast。
 *   ② 由此一次点击即可分辨：原始里有夹＝id 字段格式变（过滤太严）；
 *      原始是空数组/sc 非 0＝风控或掉登录。
 *
 * v2.5.1 修复（2026-11-26 实测「接口没返回任何收藏夹」无法定位）：
 *   ① 桥 shrink() 兼容列表嵌在 data 下一层的响应变体（collects_list/aweme_list
 *      在 data.data 里也能识别，游标/has_more/status_code 两层都查）。
 *   ② 接口 200 但没认出列表时，报错带出 status_code、顶层字段名、extra 文案，
 *      并区分「风控/掉登录（sc≠0）」和「真·0 个夹」两种情况。
 *
 * v2.5.0 新增（借鉴 Hannah2227/douyin-favorite-MyLike page-request 架构）：
 *   ① 「⚡ API 极速扫描」：经 MAIN world 桥（api-bridge.js）调 collects/list +
 *      collects/video/list，抖音页面拦截器自动补签名；has_more=false 是唯一完成
 *      依据——不滚页面、无假到底、无验证码停滞，15 个夹预计 1 分钟级扫完。
 *   ② 接口记录与 DOM 收录共用同一套 keys 指纹（id/img/txt），互为备份可混用；
 *      滚动模式（原「自动遍历」）保留为备用按钮。
 *   ③ 连续 3 个夹返回空数据 = 疑似风控，安全停止且进度保留。
 *
 * v2.4.5 修复（2026-11-25 实测 15/15 假完成 + 仅 181/949 条）：
 *   ① init 增加 auditScanMarks()：逐个复查完成标记，收录 < 登记×80% 一律撤销，
 *      撤销名单进诊断「对账撤销」行。假完成不再骗过「只补未完成」的增量遍历。
 *
 * v2.4.4 新增（用户方案「见到暂时没有更多就去下一个夹」+ 防漏收加固）：
 *   ① 「到底但对账不足」「段数用尽」两种情况都不再原地死等/暂停：跳去下一个夹，
 *      本夹重排队尾稍后补扫（每夹最多重排 2 次，防无限循环）。
 *   ② 整趟跑完输出收尾汇总：仍未扫全的夹逐一点名，不再静默漏过。
 *   ③ 单夹原地段上限 6→3（重排接住了重试，原地不用扫那么多遍，减少被卡时长）。
 *
 * v2.4.3 新增（借鉴 Hannah2227/douyin-favorite-MyLike 采集策略，DOM 路线等效实现）：
 *   ① 夹完成判定加「容量对账」：到底且本夹收录 ≥ 登记数×80% 才标完成；到底但对账不足
 *      判为假到底，自动回目录续扫（最多 6 段）——杜绝"41 条的夹按 8 条标完成"的静默漏收。
 *   ② 扫描循环加「连续空返回」风控早停：6 轮零卡片即停并报疑似限流/掉登录（同 MyLike 的
 *      blocked 判据，DOM 等价物），不再空耗 20 轮。
 *   ③ clearAll 清空前强制静默导出自动备份（同 MyLike「关键操作自动备份」），防误删不可逆。
 *   ④ 诊断区版本串改为动态 SCRIPT_VERSION，不再写死 v2.3.0。
 *
 * v2.4.2 修复（放宽到底停滞判定，防止提前早停）：
 *   ① stagnant 无新内容阈值 8→15；页高不增长判定 3→6；「没有更多了」文案判定 2→5。
 *
 * v2.4.1 新增（目录夹进度可视化）：
 *   ① 每个收藏夹目录卡片右上角显示「已收 X / 共 N」：绿=收全、橙=标完成但不足、蓝=没收完。
 *   ② 随收录实时刷新；不用再靠数字猜扫到哪个夹。不改动扫描/判定逻辑。
 *
 * v2.4.0 新增（任意页面一键遍历）：
 *   ① 目录页识别到夹时持久化 dirUrl；在夹内页点「自动遍历收藏夹」也能用已登记夹清单
 *      自动跳回目录页开扫（由 init 的 traverse.active 钩子接管），不用先手动回目录。
 *
 * v2.3.9 新增（收录对账）：
 *   ① 诊断区新增「收录对账 已收录/各夹作品数合计」一行，缺口标红显示「还差 N 条」。
 *   ② 不再需要用户自己记 879 这类合计数字去人工比对。
 *
 * v2.3.8 修复（夹定位失败卡死）：
 *   ① 夹名匹配放宽为去空白/包含匹配，避免历史名与页面显示差一个空格就找不到。
 *   ② 逐屏搜索 6→12 屏、推全部滚动容器；仍找不到改为回目录自动重试（最多 3 次），不再直接卡死。
 *
 * v2.3.7 修复（夹漏收 266 条的根因）：
 *   ① 懒加载判定 grew 之前只对 overview 生效，收藏夹恒为 false ⇒ 页面还在长高就误判到底，
 *      5 个夹各只收 26~30 条就标完成（879 作品只入库 613）。现对夹同样生效。
 *
 * v2.3.6 修复（错误噪音）：
 *   ① 瞬时写入错误（Extension context invalidated 等）连 console.warn 都不写，
 *      避免重载扩展后旧页面在扩展错误页堆积假错误。
 *   ② 提示：重载扩展后必须刷新抖音页面，否则旧 content script 仍挂着、上下文已失效。
 *
 * v2.3.5 修复（一次走到底）：
 *   ① 关掉总览「连续 60 条旧视频提前收工」的增量早停；从顶部点 ② 默认滚到底（400 轮 / 12 分钟兜底）。
 *   ② 已分类库大时不再因为都是旧视频而只扫一小段（实测 180/879）。
 *
 * v2.3.4 修复（存储失败提示误导）：
 *   ① 区分真配额满与瞬时写入失败（重载扩展时的一次性错误）：后者静默跳过，不再误报。
 *   ② 真配额错误只建议「导出备份」，不再建议危险的「清空」；说明大记录在 IndexedDB。
 *
 * v2.3.3 修复（段数用尽后的续扫死锁）：
 *   ① 自动续扫 8 段用尽而暂停时，chunk 归零；否则手动续扫时 chunk+1 仍 >= 8，会立刻再次暂停。
 *   ② 暂停不再走 pauseCurrent 的「修正后再点」文案（那会误导为等页面修正），改为明确的重新续扫提示。
 *
 * v2.3.2 修复（实测「扫 120 条就停、要手动」）：
 *   ① 单夹滚动上限 80→400 轮；未确认到底不再暂停要用户手动，自动回目录续扫（最多 8 段）。
 *   ② 只有点不进夹 / 定位失败 / 验证弹层 / 用户主动停止 / 段数用尽才暂停。
 *
 * v2.3.1 修复（来源于真实页面反馈）：
 *   ① 旧版「进入夹即标记已扫」→ 改为只有确认滚到底才算完成；定位失败/点不进/未到底不再静默跳过。
 *   ② 升级时清空旧版不可信的已扫标记与遍历进度，要求重新确认。
 *   ③ 强 ID 记录不再通过 img/txt 弱别名桥接到别的 ID，避免封面撞模板造成假绿勾。
 *   ④ 单夹轮数 24→80，未到底可续扫；等待 850→650ms。
 *
 * v2.3.0 借鉴 douyin-classifier 的工程优点，同时保留四态分级以降低误判：
 *   ① 大记录迁 IndexedDB，旧 v2 / v1 状态自动迁移；JSON 备份格式兼容。
 *   ② 默认增量复核可提前停止，但不代表总览扫描完整。
 *   ③ 仅全量模式、从顶部确认滚到底后，对有强 ID 的记录做疑似取消收藏比较。
 *   ④ 判停结合页面到底提示和滚动高度稳定性；若信号不充分，不执行墓碑比较。
 *
 * —— 以下为 v2.2.1 说明 ——
 *
 * 两个能力（面板上两个按钮，用户手动选择当前页面用哪个）：
 *   ① 检索已分类   —— 在「收藏夹」页面把当前页所有视频收录进「已分类库」
 *   ② 检索收藏总览 —— 在「收藏 > 视频」总览页把视频收录进「总览库」，并逐条比对上色
 *
 * 身份判定（v2.2.0 关键改造）：抖音收藏页卡片不一定有 /video/ 链接，所以不写死选择器。
 * 对每张卡片提取三类别名，但【按可信度分级】，不再「任一命中就算同一条」：
 *   id:  —— 19 位 aweme_id，全局唯一 => 强证据，命中才算「确定已分类」(绿勾)
 *   img: —— 封面 URL 归一化 hash（撞模板常见） => 弱证据，命中只标「待确认」(黄问号)
 *   txt: —— 标题归一化 hash（撞文案常见） => 弱证据，同上
 * 去重也改为只按 id 合并；undefined 弱别名不再把两条不同视频并成一条。
 * 完整性闸门：夹/总览没扫全时，未命中项只标「蓝感叹号」，不下「未分类」结论。
 *
 * 安全边界：只读 DOM + 只写 chrome.storage.local；不向抖音发任何请求，
 * 不读取账号信息，不改动收藏关系、不取消收藏、不移动到收藏夹。
 */
(() => {
  'use strict';

  if (window.__dyfmLoaded) return;
  window.__dyfmLoaded = true;

  const STORE_KEY = 'dyfm_state_v2';   // 旧版全量 JSON  blob（仅用于迁移与 IDB 不可用兜底）
  const OLD_STORE_KEY = 'dyfm_state_v1';
  const MISC_KEY = 'dyfm_misc_v3';     // v3：小配置走 chrome.storage，大记录走 IndexedDB
  const DB_NAME = 'dyfm-db';
  const DB_VER = 1;
  const OS_ITEMS = 'items';
  const OS_OVERVIEW = 'overview';
  const EARLY_STOP_KNOWN_CARDS = 60;   // 增量早停：连续 N 张卡片都已收录即判定下方无新内容
  const SCAN_DEBOUNCE_MS = 400;
  const FALLBACK_MS = 3500;
  const COLLECT_MAX_ROUNDS = 400;   // 收藏夹单段滚动上限（v2.3.2：80→400，扫满自动续下一段，不用手动）
  const COLLECT_MAX_CHUNKS = 3;     // 单夹原地最多 3 段；没扫全改走「队尾重排」补扫（v2.4.4）
  const FOLDER_MATCH_RATIO = 0.8;   // v2.4.3 对账闸门：本夹累计收录 ≥ 登记数×0.8 才算真完成
                                     //（借鉴 MyLike「卡页不当采完」——假到底曾把 41 条的夹按 8 条标完成）
  const FOLDER_SCAN_VERSION = 1;     // 仅把确认到底的扫描登记为完成；旧版完成标记一律重扫
  const SCRIPT_VERSION = '2.6.2';    // 诊断区动态显示，不再写死旧版本串
  const OVERVIEW_MAX_ROUNDS = 400;  // 收藏总览可能上千条，80 轮实测仍不够
  const OVERVIEW_MAX_MS = 12 * 60 * 1000;  // 单次总时长上限，防止无限滚
  const COLLECT_WAIT_MS = 650;
  const MIN_IMG_SIDE = 46;
  // 拟人节奏：固定间隔的连续点击/滚动是最容易被行为风控识别的特征
  const HUMAN_MODE = true;
  const FOLDER_PAUSE_MS = 1400;

  /* ------------------------------------------------------------------ *
   * 状态
   * ------------------------------------------------------------------ */
  let state = {
    version: 2,
    alias: {},      // 任一键 -> 主记录 primary（已分类库）——常驻内存，查询 O(1)
    items: {},      // primary -> { keys, title, img, ts, folder, duration }（IDB 的内存镜像）
    overview: {},   // primary -> { keys, title, ts, duration, goneTs? }
    ovAlias: {},    // 任一键 -> 总览库里的 primary
    manual: {},     // 任一键 -> 1(强制已分类) / 0(强制未分类)
    folders: {},    // 收藏夹名 -> 作品数（目录页登记，用于覆盖度自检）
    dirUrl: '',     // v2.4.0：最近识别到夹目录卡片时的页面 URL，供任意页启动遍历时跳回
    scannedFolders: {}, // 夹名 -> 最近一次确认扫到底的时间（不能只代表曾尝试）
    folderScanVersion: 0, // 扫夹完成状态口径版本；升级后清理旧版未经到底确认的标记
    traverse: null,     // 自动遍历进度（跨整页刷新续扫）：{active,paused,names,index,dirUrl,rounds}
    lastCollectAdded: null, // 上次 ② 全量复核新收了几条；0 = 没发现新视频
    lastSweepComplete: false, // 最近一次全量模式是否从顶部完整滚到底（墓碑比对的前提）
    lastOverviewFull: false,  // 最近一次总览采集是否确实从顶部走到底（完整性提示）
    migrationV2Done: false,   // 是否已完成旧版整包迁移，防止头像清理后的记录复活
    lastTombstoned: null,     // 上次墓碑比对结果 {count, at}
    // v2.6.0：API 实验策略与断点（只存小对象，走 chrome.storage.local）
    apiStrategy: 'template',  // 'template'=v2.5.9 模板重放 | 'handmade'=606577 手拼参数
    apiResume: null,          // { folders:[...], pending:[id], cursors:{ 'folder:<id>':cursor } }
    apiAb: null,              // { ts, results:{ template:{...}, handmade:{...} } }
    hideMode: 'none',
    manualMode: false,  // 只扫当前屏，不自动滚动、不自动进夹（零自动化特征）
    deepSweep: false,   // v2.3.0 全量模式：关掉增量早停、启用取消收藏检测
    collapsed: false,
    updated: 0,
  };

  /* ------------------------------------------------------------------ *
   * IndexedDB 层（v2.3.0）
   * 记录逐条存 items / overview 两个对象仓库；alias / manual / folders 等
   * 小映射常驻 state 并随 misc 一起写 chrome.storage。
   * IDB 打不开（隐私模式 / 配额）时 storageMode 退回 'storage'，
   * 行为与 v2.2.1 完全一致，不影响使用。
   * ------------------------------------------------------------------ */
  let db = null;
  let storageMode = 'storage';   // 'idb' | 'storage'

  function idbOpen() {
    return new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(OS_ITEMS)) d.createObjectStore(OS_ITEMS, { keyPath: 'primary' });
          if (!d.objectStoreNames.contains(OS_OVERVIEW)) d.createObjectStore(OS_OVERVIEW, { keyPath: 'primary' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('indexedDB blocked'));
      } catch (e) { reject(e); }
    });
  }

  function idbGetAll(store) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      } catch (e) { reject(e); }
    });
  }

  function idbPut(store, rec) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      } catch (e) { reject(e); }
    });
  }

  function idbDelete(store, key) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (e) { reject(e); }
    });
  }

  function idbClear(store) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (e) { reject(e); }
    });
  }

  function idbBulkPut(store, recs) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        recs.forEach((r) => os.put(r));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (e) { reject(e); }
    });
  }

  let panel = null;
  let scanTimer = null;
  let saveTimer = null;
  let running = null;      // { kind, added, stop, round, total }
  let lastSig = '';
  let lastUrl = location.href;
  let toastTimer = null;
  let quotaWarned = false;
  let traverseFolder = '';   // 正在遍历的夹名，比从页面猜标题可靠

  const stats = {
    candidates: 0, matched: 0, links: 0, imgs: 0, folderCards: 0,
    src: { id: 0, img: 0, txt: 0 },          // 主身份类型分布
    aliasKinds: { id: 0, img: 0, txt: 0 },   // 所有别名类型的分布（一张卡可同时有三种）
    samples: [],
  };

  /* ------------------------------------------------------------------ *
   * 存储
   * ------------------------------------------------------------------ */
  /** 把 misc（小映射与配置）从完整 state 里摘出来 */
  function pickMisc() {
    return {
      version: storageMode === 'idb' ? 3 : state.version,
      alias: state.alias, ovAlias: state.ovAlias, manual: state.manual,
      folders: state.folders, scannedFolders: state.scannedFolders,
      dirUrl: state.dirUrl || '',
      folderScanVersion: state.folderScanVersion,
      traverse: state.traverse, lastCollectAdded: state.lastCollectAdded,
      lastSweepComplete: !!state.lastSweepComplete, lastOverviewFull: !!state.lastOverviewFull,
      migrationV2Done: !!state.migrationV2Done, lastPosPct: state.lastPosPct,
      lastStopReason: state.lastStopReason, lastTombstoned: state.lastTombstoned || null,
      selfResp: state.selfResp || null, ssrProbe: state.ssrProbe || null,
      hideMode: state.hideMode, manualMode: state.manualMode,
      deepSweep: !!state.deepSweep,
      lastApiDiag: state.lastApiDiag || null,
      apiStrategy: state.apiStrategy || 'template',
      apiResume: state.apiResume || null,
      apiAb: state.apiAb || null,
      collapsed: state.collapsed, updated: state.updated,
    };
  }

  async function loadState() {
    // ---- v2.3.0：优先 IndexedDB ----
    try {
      db = await idbOpen();
      storageMode = 'idb';
      const [recsA, recsB, gotMisc] = await Promise.all([
        idbGetAll(OS_ITEMS), idbGetAll(OS_OVERVIEW),
        chrome.storage.local.get([MISC_KEY]),
      ]);
      const misc = gotMisc && gotMisc[MISC_KEY];
      if (misc && typeof misc === 'object') state = Object.assign(state, misc);
      recsA.forEach((r) => { if (r && r.primary) state.items[r.primary] = r; });
      recsB.forEach((r) => { if (r && r.primary) state.overview[r.primary] = r; });
      // 迁移 v2 全量 blob。misc 缺失时即使 IDB 有部分记录，也补齐缺项；
      // 已在 IDB 的同主键记录优先，避免用旧 blob 覆盖较新的记录。
      const legacyBag = await chrome.storage.local.get([STORE_KEY, OLD_STORE_KEY]);
      const legacy = legacyBag && legacyBag[STORE_KEY];
      const legacyV1 = legacyBag && legacyBag[OLD_STORE_KEY];
      if (!state.migrationV2Done && ((legacy && typeof legacy === 'object') ||
          (!legacy && legacyV1 && legacyV1.done && typeof legacyV1.done === 'object'))) {
        const v = legacy && typeof legacy === 'object' ? legacy : { items: {}, overview: {} };
        if (!legacy && legacyV1 && legacyV1.done) {
          Object.keys(legacyV1.done).forEach((id) => {
            const k = 'id:' + id;
            state.manual[k] = 1;
            state.alias[k] = k;
            if (!state.items[k]) state.items[k] = { keys: [k], title: '', img: '', ts: legacyV1.done[id], folder: 'v1 迁移' };
          });
        }
        state.alias = Object.assign({}, v.alias || {}, state.alias || {});
        state.ovAlias = Object.assign({}, v.ovAlias || {}, state.ovAlias || {});
        state.manual = Object.assign({}, v.manual || {}, state.manual || {});
        state.folders = Object.assign({}, v.folders || {}, state.folders || {});
        state.scannedFolders = Object.assign({}, v.scannedFolders || {}, state.scannedFolders || {});
        state.traverse = state.traverse || v.traverse || null;
        if (state.lastCollectAdded == null) state.lastCollectAdded = v.lastCollectAdded;
        if (!state.lastOverviewFull) state.lastOverviewFull = !!v.lastOverviewFull;
        if (!state.lastSweepComplete) state.lastSweepComplete = !!v.lastSweepComplete;
        if (!state.lastTombstoned) state.lastTombstoned = v.lastTombstoned || null;
        if (v.hideMode && state.hideMode === 'none') state.hideMode = v.hideMode;
        state.manualMode = !!(state.manualMode || v.manualMode);
        state.deepSweep = !!(state.deepSweep || v.deepSweep);
        Object.keys(v.items || {}).forEach((p) => {
          if (!state.items[p]) state.items[p] = v.items[p];
        });
        Object.keys(v.overview || {}).forEach((p) => {
          if (!state.overview[p]) state.overview[p] = v.overview[p];
        });
        const existingA = new Set(recsA.filter((r) => r && r.primary).map((r) => r.primary));
        const existingB = new Set(recsB.filter((r) => r && r.primary).map((r) => r.primary));
        const toA = Object.keys(state.items).filter((p) => !existingA.has(p))
          .map((p) => Object.assign({ primary: p }, state.items[p]));
        const toB = Object.keys(state.overview).filter((p) => !existingB.has(p))
          .map((p) => Object.assign({ primary: p }, state.overview[p]));
        if (toA.length) await idbBulkPut(OS_ITEMS, toA);
        if (toB.length) await idbBulkPut(OS_OVERVIEW, toB);
        state.migrationV2Done = true;
        await new Promise((resolve, reject) => {
          try {
            chrome.storage.local.set({ [MISC_KEY]: pickMisc() }, () => {
              const err = chrome.runtime && chrome.runtime.lastError;
              if (err) reject(err); else resolve();
            });
          } catch (e) { reject(e); }
        });
      }
      // 旧版 scannedFolders 只代表“曾进入/尝试过”，不是确认扫到底；升级后全部要求重扫。
      if (state.folderScanVersion !== FOLDER_SCAN_VERSION) {
        state.scannedFolders = {};
        state.traverse = null;
        state.folderScanVersion = FOLDER_SCAN_VERSION;
        saveStateNow();
      }
    } catch (e) {
      console.warn('[dyfm] IndexedDB 不可用，退回 v2 全量存储模式', e);
      storageMode = 'storage';
      db = null;
    }
    if (storageMode !== 'idb') await loadStateLegacy();
    else {
      cleanAvatarRecords();
      dedupeState();
    }
  }

  /** v2.2.1 时代的整包 JSON 读取（兜底路径，逻辑保持原样） */
  async function loadStateLegacy() {
    try {
      const got = await chrome.storage.local.get([STORE_KEY, OLD_STORE_KEY]);
      const v = got && got[STORE_KEY];
      if (v && typeof v === 'object') {
        state = Object.assign(state, v);
        if (state.folderScanVersion !== FOLDER_SCAN_VERSION) {
          state.scannedFolders = {};
          state.folderScanVersion = FOLDER_SCAN_VERSION;
        }
        state.alias = state.alias || {};
        state.items = state.items || {};
        state.overview = state.overview || {};
        state.ovAlias = state.ovAlias || {};
        state.manual = state.manual || {};
        state.folders = state.folders || {};
        state.scannedFolders = state.scannedFolders || {};
        state.manualMode = !!state.manualMode;
        state.traverse = state.traverse || null;
      } else {
        // 迁移 v1：旧的「已整理」当作手动已分类，旧的「浏览过」无意义，丢弃
        const old = got && got[OLD_STORE_KEY];
        if (old && old.done && typeof old.done === 'object') {
          Object.keys(old.done).forEach((id) => {
            const k = 'id:' + id;
            state.manual[k] = 1;
            state.alias[k] = k;
            state.items[k] = { keys: [k], title: '', img: '', ts: old.done[id], folder: 'v1 迁移' };
          });
        }
      }
    } catch (e) {
      console.warn('[dyfm] 读取本地状态失败', e);
    }
    cleanAvatarRecords();
    dedupeState();
  }

  /** v2.0.0 早期把用户头像当成封面收录过，加载时静默剔除，不用用户手动清空 */
  function cleanAvatarRecords() {
    let removed = 0;
    Object.keys(state.items || {}).forEach((p) => {
      const r = state.items[p];
      const bad = /aweme-avatar|\/avatar\//i.test(r.img || '') || /头像$/.test((r.title || '').trim());
      if (!bad) return;
      (r.keys || []).forEach((k) => { if (state.alias[k] === p) delete state.alias[k]; });
      delete state.items[p];
      if (storageMode === 'idb') dropRecord('items', p);
      removed++;
    });
    // 早期把头像区的用户昵称误登记成收藏夹（实测 F1e2I3:17），
    // 纯字母数字短名 + 从未成功扫过 = 误登记；真实英文夹名若已扫过会保留
    Object.keys(state.folders || {}).forEach((n) => {
      if (/^[A-Za-z0-9_]{4,12}$/.test(n) && !(state.scannedFolders || {})[n]) {
        delete state.folders[n];
        removed++;
      }
    });
    if (removed) saveState();
  }

  /**
   * 自愈式去重（v2.2.0 防误判）：只有共享【强证据 id】才合并两条记录。
   * 旧版「共享任一别名就合并」会把封面撞模板、标题撞文案的两条不同视频
   * 并成一条 —— 这是误判的主要来源。现在弱别名(img/txt)只作为索引指向，
   * 遇到指向不同 id 时让位给 id，绝不跨视频合并。
   */
  function dedupeState() {
    function primaryId(rec) { return (rec.keys || []).find((k) => /^id:\d{16,20}$/.test(k)) || null; }
    function mergeBag(items, alias) {
      const keyToPrimary = {};
      const out = {};
      const idToPrimary = {};   // id 别名 -> 唯一 primary
      const dropped = [];       // 被合并掉、不再存在的 primary（用于删 IDB 记录）
      let removed = 0;

      // 第一遍：按 id 归并（只有 id 相同才是同一条视频）
      Object.keys(items || {}).forEach((p) => {
        const rec = items[p] || {};
        const pid = primaryId(rec);
        let target = pid && idToPrimary[pid] ? idToPrimary[pid] : p;
        if (pid) idToPrimary[pid] = target;
        if (!out[target]) {
        out[target] = {
          keys: [], title: rec.title || '', img: rec.img || '',
          ts: rec.ts || Date.now(), folder: rec.folder || '', duration: rec.duration || '',
          ...(rec.goneTs ? { goneTs: rec.goneTs } : {}),
        };
        }
        const dst = out[target];
        (rec.keys || []).forEach((k) => {
          // 弱别名若已指向另一条不同 id 的记录，不覆盖（避免把两张卡连成一条）
          if (/^(img|txt):/.test(k) && keyToPrimary[k] && keyToPrimary[k] !== target) return;
          if (!dst.keys.includes(k)) dst.keys.push(k);
          keyToPrimary[k] = target;
        });
        if (!dst.title && rec.title) dst.title = rec.title;
        if (!dst.img && rec.img) dst.img = rec.img;
        if (!dst.folder && rec.folder) dst.folder = rec.folder;
        if (!dst.duration && rec.duration) dst.duration = rec.duration;
        if (!dst.goneTs && rec.goneTs) dst.goneTs = rec.goneTs;
        if (target !== p) removed++;
      });
      // 第二遍：补上历史索引里尚未映射的键
      Object.keys(alias || {}).forEach((k) => {
        if (!keyToPrimary[k] && out[alias[k]]) keyToPrimary[k] = alias[k];
      });
      Object.keys(items || {}).forEach((p) => { if (!out[p]) dropped.push(p); });
      return { items: out, alias: keyToPrimary, removed, dropped };
    }

    const a = mergeBag(state.items, state.alias);
    const b = mergeBag(state.overview, state.ovAlias);
    const changed = a.removed || b.removed;
    state.items = a.items;
    state.alias = a.alias;
    state.overview = b.items;
    state.ovAlias = b.alias;
    if (storageMode === 'idb' && changed) {
      // 被合并的 primary 从 IDB 删除，并重写合并后的目标记录。
      a.dropped.forEach((p) => dropRecord('items', p));
      b.dropped.forEach((p) => dropRecord('ov', p));
      Object.keys(state.items).forEach((p) => persistRecord('items', p));
      Object.keys(state.overview).forEach((p) => persistRecord('ov', p));
    }
    if (changed) saveState();
  }

  /** v2.3.4：区分「真配额满」与「瞬时写入失败」。
   *  chrome.storage.local.set 的错误只在 lastError 回调里报，旧版把所有错误都说成
   *  「超出配额 → 清空重收」，既吓人又危险（会把已收录记录清掉）。
   *  实测重载扩展时会拿到一次性错误（如消息通道关闭），并非配额问题。
   *  - 配额类：明确提示配额，只建议导出备份，不再建议清空。
   *  - 瞬时类：静默跳过（只写 console），不弹提示、不设 quotaWarned，让后续真错误仍可报。 */
  function onSaveError(e) {
    const msg = String((e && e.message) || e || '');
    const transient = /message port closed|port closed|receiving end does not exist|context invalidated|disconnect|temporary|timed out/i.test(msg);
    // v2.3.6：瞬时错误连 console 都不写 —— 否则重载扩展时旧上下文会往
    // 扩展错误页留一堆「Extension context invalidated」，看着像真出错。
    if (transient) return;
    console.warn('[dyfm] 写入本地状态失败', e);
    const quota = /quota|exceed|insufficient|max.*size|storage full/i.test(msg);
    if (!quotaWarned) {
      quotaWarned = true;
      toast(quota
        ? '⚠ 本地配置写入失败：存储空间已满。请先点「导出备份」留档；大记录在 IndexedDB，不受此影响，请勿点「清空」'
        : '⚠ 本地配置写入失败：' + (msg.slice(0, 60) || '未知错误') + '。请先点「导出备份」留档，并记录此提示反馈');
    }
  }

  function checkSave(cb) {
    try {
      chrome.storage.local.set({ [STORE_KEY]: state }, () => {
        const err = chrome.runtime && chrome.runtime.lastError;
        if (err) onSaveError(err.message || err);
        if (cb) cb();
      });
    } catch (e) { onSaveError(e); }
  }

  function saveState() {
    state.updated = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (storageMode === 'idb') saveMiscNow();
      else checkSave();
    }, 250);
  }

  /** 整页导航前必须同步发起写入，250ms 防抖来不及 */
  function saveStateNow() {
    clearTimeout(saveTimer);
    state.updated = Date.now();
    if (storageMode === 'idb') saveMiscNow();
    else checkSave();
  }

  /** idb 模式：misc 是小对象（几千条时也 < 100KB），全量写它仍然便宜 */
  function saveMiscNow() {
    try {
      chrome.storage.local.set({ [MISC_KEY]: pickMisc() }, () => {
        const err = chrome.runtime && chrome.runtime.lastError;
        if (err) onSaveError(err.message || err);
      });
    } catch (e) { onSaveError(e); }
  }

  /** 记录级落盘：idb 模式逐条异步写；storage 模式交给 saveState 的全量防抖 */
  function persistRecord(kindBag, primary) {
    if (storageMode !== 'idb') { saveState(); return; }
    const store = kindBag === 'ov' ? OS_OVERVIEW : OS_ITEMS;
    const rec = (kindBag === 'ov' ? state.overview : state.items)[primary];
    if (!rec) return;
    idbPut(store, Object.assign({ primary }, rec)).catch((e) => {
      console.warn('[dyfm] IDB 写记录失败', primary, e);
      storageMode = 'storage';
      onSaveError('IndexedDB 写入失败，已切回兼容存储');
      saveStateNow();
    });
    saveState();
  }

  function dropRecord(kindBag, primary) {
    if (storageMode !== 'idb') { saveState(); return; }
    const store = kindBag === 'ov' ? OS_OVERVIEW : OS_ITEMS;
    idbDelete(store, primary).catch(() => {});
  }

  function setTraverse(t) {
    state.traverse = t;
    saveStateNow();
  }

  function clearTraverse() {
    state.traverse = null;
    saveStateNow();
  }

  /* ------------------------------------------------------------------ *
   * 工具：指纹
   * ------------------------------------------------------------------ */
  function hash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  function normalizeText(s) {
    try { return (s || '').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase().slice(0, 140); }
    catch (e) { return (s || '').replace(/\s+/g, '').toLowerCase().slice(0, 140); }
  }

  /** 封面图地址归一化：去域名(p3/p6 不同)、去 ? 签名、去 ~tplv-xxx 裁剪模板、去扩展名 */
  function normalizeImg(url) {
    if (!url || url.indexOf('data:') === 0 || url.indexOf('blob:') === 0) return '';
    let u = String(url).split('?')[0];
    u = u.replace(/^https?:\/\/[^/]+/i, '');
    if (u.indexOf('//') === 0) u = u.replace(/^\/\/[^/]+/i, '');
    u = u.replace(/~tplv-[^/]*$/i, '');
    u = u.replace(/\.(jpeg|jpg|png|webp|heic|avif)$/i, '');
    u = u.replace(/\/(?:small|medium|large|thumb|origin)\//gi, '/');
    if (u.length < 12) return '';
    return u;
  }

  function extractTitle(host, img) {
    let best = '';
    try {
      const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const t = (n.nodeValue || '').trim();
        if (t.length > best.length) best = t;
      }
    } catch (e) { /* 忽略 */ }
    if (best.length < 6) {
      best = (host.getAttribute && (host.getAttribute('title') || host.getAttribute('aria-label'))) ||
             (img && (img.getAttribute('alt') || img.getAttribute('title'))) || '';
    }
    return String(best).trim().slice(0, 160);
  }

  /** 卡片上的时长（如 03:24）；拿不到就留空，不影响任何判定 */
  function extractDuration(host) {
    try {
      const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const t = (n.nodeValue || '').trim();
        const m = t.match(/^(\d{1,2}:\d{2}(?::\d{2})?)$/);
        if (m) return m[1];
      }
    } catch (e) { /* 忽略 */ }
    return '';
  }

  /** 只认带上下文的长数字，避免把 URL 签名里的数字误当 aweme_id（误判代价太高） */
  function extractId(html) {
    const patterns = [
      /(?:aweme[_-]?id|video[_-]?id|modal[_-]?id|data-id|data-aweme-id)["'=:\s]+(\d{16,20})/i,
      /\/(?:video|note|slides)\/(\d{16,20})/,
      /[?&](?:modal_id|aweme_id|vid)=(\d{16,20})/,
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m) return m[1];
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * 卡片发现：以封面 <img> 为锚点反查卡片容器，不依赖抖音 class
   * ------------------------------------------------------------------ */
  function collectImages() {
    const out = [];
    document.querySelectorAll('img').forEach((img) => {
      if (img.closest('.dyfm-panel, .dyfm-badge')) return;
      if (img.closest('header, nav, aside, [role="navigation"]')) return;
      // 用户头像 / 直播间头像（诊断样本 #1 就是它）不是视频封面，必须排除
      if (img.closest('[class*="avatar"], [class*="Avatar"], [data-e2e="live-avatar"]')) return;
      if (/aweme-avatar|\/avatar\//i.test(img.getAttribute('src') || '')) return;
      const r = img.getBoundingClientRect();
      if (r.width < MIN_IMG_SIDE || r.height < MIN_IMG_SIDE) return;
      const ratio = r.width / Math.max(r.height, 1);
      if (ratio < 0.25 || ratio > 4) return;
      if (img.naturalWidth > 0 && img.naturalWidth < 80) return;
      out.push(img);
    });
    return out;
  }

  function findHost(img) {
    // 1) 优先往上找「卡片级」容器：a / li / data-e2e / 明确带 card|item 的 class
    let el = img.parentElement;
    let fallback = el || img;
    for (let i = 0; i < 5 && el; i++, el = el.parentElement) {
      if (el === document.body || el === document.documentElement) break;
      if (el.closest('.dyfm-panel')) break;
      const r = el.getBoundingClientRect();
      if (r.width < MIN_IMG_SIDE || r.height < MIN_IMG_SIDE) break;
      // 容器内出现多张封面 => 已经上升到「收藏夹目录」一层，停在前一级
      const imgs = el.querySelectorAll('img');
      if (imgs.length > 1) break;
      fallback = el;
      if (el.matches('a, li, [data-e2e], [class*="card"], [class*="Card"], [class*="item"], [class*="Item"]')) {
        return el;
      }
    }
    return fallback;
  }

  function findCards() {
    const cards = [];
    const seenHost = new Set();
    let linkCount = 0;
    let imgCount = 0;

    function addCard(host, knownId, img) {
      if (!host || host.nodeType !== 1 || host === document.body || host === document.documentElement) return;
      if (host.tagName === 'IMG' || seenHost.has(host)) return;
      seenHost.add(host);

      const html = (host.outerHTML || '').slice(0, 8000);
      const imgSrc = img ? (
        img.getAttribute('src') || img.currentSrc || img.getAttribute('data-src') ||
        img.getAttribute('data-lazy-src') || ''
      ) : '';
      const title = extractTitle(host, img);
      const duration = extractDuration(host);
      const keys = [];
      const ownHref = (host.getAttribute && host.getAttribute('href')) || '';
      const id = knownId || extractId(ownHref) || extractId(html);
      if (id) keys.push('id:' + id);
      const norm = normalizeImg(imgSrc);
      if (norm) keys.push('img:' + hash(norm));
      const nt = normalizeText(title);
      if (nt.length >= 6) keys.push('txt:' + hash(nt));
      if (!keys.length) return;   // 无身份信息，宁可不认，也不乱标

      cards.push({
        host,
        keys,
        primary: keys[0],
        title,
        duration,
        img: imgSrc.slice(0, 220),
        srcKind: id ? 'id' : (norm ? 'img' : 'txt'),
      });
    }

    // 通道 1（主）：诊断确认抖音卡片根就是 <a href="/video/7704...">。
    // 直接从链接认卡片：封面是 img / video / CSS 背景都能覆盖，也不会把头像认进来。
    // 这一条同时解决「有些卡片没有角标」和「头像被误收录」。
    document.querySelectorAll('a[href*="/video/"], a[href*="/note/"], a[href*="/slides/"]').forEach((a) => {
      if (a.closest('.dyfm-panel, header, nav, aside, [role="navigation"]')) return;
      linkCount++;
      const id = extractId(a.getAttribute('href') || '');
      if (!id) return;
      const r = a.getBoundingClientRect();
      if (r.width < 60 || r.height < 60) return;
      addCard(a, id, a.querySelector('img'));
    });

    // 通道 2（补）：没有 /video/ 链接的卡片，仍按封面图反查容器
    const imgs = collectImages();
    imgCount = imgs.length;
    imgs.forEach((img) => {
      const host = findHost(img);
      if (!host) return;
      const parentLink = host.closest('a[href*="/video/"], a[href*="/note/"]');
      if (parentLink && seenHost.has(parentLink)) return;   // 通道 1 已经收过这张卡
      addCard(host, null, img);
    });

    stats.links = linkCount;
    stats.imgs = imgCount;
    stats.candidates = linkCount + imgCount;
    stats.matched = cards.length;
    stats.src = { id: 0, img: 0, txt: 0 };
    stats.aliasKinds = { id: 0, img: 0, txt: 0 };
    cards.forEach((c) => {
      stats.src[c.srcKind]++;
      c.keys.forEach((k) => {
        const kind = k.split(':')[0];
        if (stats.aliasKinds[kind] !== undefined) stats.aliasKinds[kind]++;
      });
    });
    stats.samples = cards.slice(0, 3).map((c) => ({
      tag: c.host.tagName,
      cls: (c.host.className || '').toString().slice(0, 120),
      keys: c.keys,
      title: c.title.slice(0, 60),
      img: c.img.slice(0, 160),
      html: (c.host.outerHTML || '').slice(0, 400),
    }));
    return cards;
  }

  /* ------------------------------------------------------------------ *
   * 收录与判定
   * ------------------------------------------------------------------ */
  function addClassified(card, folder) {
    // 强 ID 记录只能按完全相同的强 ID 合并；图/标题相似只保留弱索引，不能把两个 ID 桥接成同一条。
    const cardId = idOf(card.keys);
    let primary = null;
    if (cardId) {
      const indexed = state.alias[cardId];
      const indexedRec = indexed && state.items[indexed];
      const indexedIds = indexedRec ? (indexedRec.keys || []).filter((k) => /^id:\d{16,20}$/.test(k)) : [];
      primary = indexedRec && indexedIds.length === 1 && indexedIds[0] === cardId ? indexed : cardId;
    } else {
      for (const k of card.keys) {
        if (/^(img|txt):/.test(k) && state.alias[k]) { primary = state.alias[k]; break; }
      }
    }
    if (!primary) primary = card.primary;

    const isNew = !state.items[primary];
    const rec = state.items[primary] || {
      keys: [], title: card.title, img: card.img, ts: Date.now(), folder: folder || '',
    };
    let mutated = isNew;
    card.keys.forEach((k) => {
      if (!rec.keys.includes(k)) { rec.keys.push(k); mutated = true; }
      if (/^id:\d{16,20}$/.test(k)) state.alias[k] = primary;
      else if (!state.alias[k] || state.alias[k] === primary) state.alias[k] = primary;
      // 已指向另一条视频的 img/txt 弱别名不覆盖，避免相似封面/标题桥接不同 ID。
    });
    if (card.title && !rec.title) { rec.title = card.title; mutated = true; }
    if (card.img && !rec.img) { rec.img = card.img; mutated = true; }
    if (folder && !rec.folder) { rec.folder = folder; mutated = true; }
    // P1 修复（审查：一条视频只记一个夹 → 跨夹统计失真）：folder 保留给
    // 显示用，folders 集合记「出现在哪些夹」，对账按它计数，不动去重逻辑。
    if (folder) {
      rec.folders = rec.folders || {};
      if (!rec.folders[folder]) { rec.folders[folder] = 1; mutated = true; }
    }
    state.items[primary] = rec;
    if (mutated) persistRecord('items', primary);
    return isNew ? 1 : 0;
  }

  function addOverview(card) {
    const cardId = idOf(card.keys);
    let primary = cardId ? (state.ovAlias[cardId] || cardId) : null;
    if (!primary && !cardId) {
      for (const k of card.keys) {
        if (/^(img|txt):/.test(k) && state.ovAlias[k]) { primary = state.ovAlias[k]; break; }
      }
    }
    if (!primary) primary = card.primary;

    const isNew = !state.overview[primary];
    const rec = state.overview[primary] || { keys: [], title: card.title, ts: Date.now() };
    let mutated = isNew;
    card.keys.forEach((k) => {
      if (!rec.keys.includes(k)) { rec.keys.push(k); mutated = true; }
      if (!state.ovAlias[k]) state.ovAlias[k] = primary;
    });
    if (card.title && !rec.title) { rec.title = card.title; mutated = true; }
    if (card.duration && !rec.duration) { rec.duration = card.duration; mutated = true; }
    if (rec.goneTs) { delete rec.goneTs; mutated = true; }   // 又出现了 = 撤销「疑似已取消收藏」墓碑
    state.overview[primary] = rec;
    if (mutated) persistRecord('ov', primary);
    return isNew ? 1 : 0;
  }

  /* ------------------------------------------------------------------ *
   * 分级身份判定（v2.2.0 防误判改造）
   *
   * 旧口径 some(任一别名命中) 会把「封面图撞模板 / 标题撞通用文案」的
   * 不同视频误判成同一条 —— 这是误判的根源。新口径分级：
   *   id:  19 位 aweme_id，全局唯一 => 强证据，命中即确定
   *   img/txt: 封面/标题指纹，抖音里大量重复 => 弱证据，只能标「可疑」
   *   manual: 用户手动纠正 => 最高优先，永远说了算
   * ------------------------------------------------------------------ */
  function idOf(keys) { return (keys || []).find((k) => /^id:\d{16,20}$/.test(k)) || null; }

  /** 返回 {level, by}：level = classified | suspect | unclassified；by = 命中依据 */
  function classify(keys) {
    keys = keys || [];
    // 手动纠正最高优先：任一别名被手动标过就用它（0 优先于 1，避免同卡多别名打架）
    if (keys.some((k) => state.manual[k] === 0)) return { level: 'unclassified', by: 'manual0' };
    if (keys.some((k) => state.manual[k] === 1)) return { level: 'classified', by: 'manual1' };

    // 1) 强证据：双方 id 精确相等
    const myId = idOf(keys);
    if (myId && state.alias[myId] && state.items[state.alias[myId]]) {
      const matched = state.items[state.alias[myId]];
      const matchedIds = (matched.keys || []).filter((k) => /^id:\d{16,20}$/.test(k));
      // 兼容修复历史弱别名误合并：含多个不同强 ID 的旧记录不能作为精确命中证据。
      if (matchedIds.length === 1 && matchedIds[0] === myId) {
        return { level: 'classified', by: 'id' };
      }
    }
    // 2) 弱证据：仅 img / txt 命中 —— 标可疑，不直接算已分类
    const weak = keys.filter((k) => /^(img|txt):/.test(k) && state.alias[k] && state.items[state.alias[k]]);
    if (weak.length) return { level: 'suspect', by: weak[0].slice(0, 3) };
    return { level: 'unclassified', by: 'none' };
  }

  function isClassified(card) { return classify(card.keys).level === 'classified'; }
  function isSuspect(card) { return classify(card.keys).level === 'suspect'; }

  /** 总览库里的一条是否算已分类（面板、角标、「导出未分类」三处口径必须一致） */
  function ovClassified(o) { return classify(o.keys || []).level === 'classified'; }
  function ovSuspect(o) { return classify(o.keys || []).level === 'suspect'; }

  /**
   * 完整性检查（v2.2.1 修正）：
   * - 硬条件 hardOk：库和总览都非空 —— 满足就允许下红/绿结论。
   *   旧的「夹必须扫全 + 上次补收 0 条」被移除出硬门槛：几千条列表下
   *   「补收 0 条」几乎不可能达到，导致闸门永远关、全部卡在蓝色，
   *   反而没法用。真正的防误判靠上面的黄问号分级，不靠这个闸门。
   * - 软提示 hints：夹扫描进度、上次补收、上次位置，只提示不阻塞。
   */
  function isComplete() {
    const lib = Object.keys(state.items || {}).length;
    const ov = Object.keys(state.overview || {}).length;
    const folders = Object.keys(state.folders || {}).length;
    const scanned = Object.keys(state.scannedFolders || {}).length;
    const addN = state.lastCollectAdded;
    const foldersOk = folders > 0 && scanned >= folders;
    const overviewOk = !!state.lastOverviewFull;
    const addOk = addN === 0 && overviewOk;
    const verdictOk = lib > 0 && ov > 0 && foldersOk && overviewOk;
    return {
      ok: lib > 0 && ov > 0,
      hardOk: lib > 0 && ov > 0,
      verdictOk, lib, ov, folders, scanned,
      foldersOk, overviewOk, addOk, addN,
      // 只有收藏夹全部确认扫完且总览从顶部向下确认到底，才允许未命中项变红。
      ideal: verdictOk && addOk,
    };
  }

  /** 这条视频被收进哪个收藏夹（已分类库里本来就存了 folder） */
  function folderOf(card) {
    for (const k of card.keys) {
      const p = state.alias[k];
      if (p && state.items[p]) return state.items[p].folder || '';
    }
    return '';
  }

  function decide(card) {
    const hasLib = Object.keys(state.items).length > 0;
    const hasOverview = Object.keys(state.overview).length > 0;
    if (!hasLib && !hasOverview) return 'unknown';
    const c = classify(card.keys);
    if (c.level === 'classified') return 'classified';
    if (c.level === 'suspect') return 'suspect';  // 弱命中：待人工确认，不算未分类
    if (c.by === 'manual0') return 'unclassified'; // 手动改判优先于墓碑
    // 墓碑只按强身份 id 查找；弱别名可能撞封面/标题，不能据此排除待办。
    const strongId = idOf(card.keys);
    const myPrimary = strongId ? (state.ovAlias[strongId] || (state.overview[strongId] ? strongId : null)) : null;
    if (myPrimary && state.overview[myPrimary] && state.overview[myPrimary].goneTs) return 'gone';
    // 硬条件只有「库+总览非空」；软提示（补收/夹进度）不再阻塞结论，
    // 只在面板提示，避免几千条列表下永远卡蓝色。
    if (!hasOverview) return 'unknown';
    return isComplete().hardOk ? 'unclassified' : 'incomplete';
  }

  /* ------------------------------------------------------------------ *
   * 角标
   * ------------------------------------------------------------------ */
  function ensureBadge(host) {
    let badge = host.querySelector(':scope > .dyfm-badge');
    if (!badge) {
      try {
        if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      } catch (e) { /* 忽略 */ }
      badge = document.createElement('span');
      badge.className = 'dyfm-badge';
      badge.addEventListener('mousedown', stopEv);
      badge.addEventListener('pointerdown', stopEv);
      badge.addEventListener('click', (ev) => {
        stopEv(ev);
        const card = window.__dyfmCardMap && window.__dyfmCardMap.get(host);
        if (card) manualToggle(card);
      });
      badge.addEventListener('contextmenu', stopEv);
      host.appendChild(badge);
    }
    return badge;
  }

  function stopEv(ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }

  function applyBadge(card, st) {
    const host = card.host;
    host.setAttribute('data-dyfm-key', card.primary);
    host.setAttribute('data-dyfm-state', st);
    const badge = ensureBadge(host);
    const folder = st === 'classified' ? folderOf(card) : '';
    const cls = classify(card.keys);
    badge.title = st === 'classified'
      ? '✓ 确定已分类' + (cls.by === 'manual1' ? '（你手动确认）' : '（视频 id 精确匹配）') +
        (folder ? ' · 属于「' + folder + '」' : '（未记到夹名）') + '\n点击可改判为「未分类」'
      : st === 'suspect'
        ? '? 待确认 · ' + (cls.by === 'img' ? '封面图相似' : cls.by === 'txt' ? '标题相似' : '弱特征相似') +
          '，未匹配到视频 id，可能误判\n请先点开核对视频内容\n点击=确认已分类；再点一次=改判未分类'
        : st === 'unclassified'
          ? '● 未分类 · 视频 id 在所有收藏夹里都没找到\n点击可改判为「已分类」'
          : st === 'gone'
            ? '× 疑似已取消收藏 · 上次全量扫描还在，这次整页滚到底没再见到\n大概率已移出收藏，不算未分类；若其实还在，点击可强制标「已分类」'
            : st === 'incomplete'
              ? '! 尚未开始比对 · 先点 ① 收已分类、② 收总览'
              : '尚未比对 · 点面板上的按钮开始检索';
  }

  function manualToggle(card) {
    const now = isClassified(card);
    const v = now ? 0 : 1;
    card.keys.forEach((k) => { state.manual[k] = v; });
    if (v === 1) addClassified(card, '手动纠正');
    saveState();
    repaintAll();
  }

  function repaintAll() {
    const cards = findCards();
    window.__dyfmCardMap = new Map();
    cards.forEach((c) => {
      window.__dyfmCardMap.set(c.host, c);
      applyBadge(c, decide(c));
    });
    updatePanel();
    return cards;
  }

  /* ------------------------------------------------------------------ *
   * 扫描（power 决定本轮是否收录，以及收录到哪个库）
   * ------------------------------------------------------------------ */
  function scan(power) {
    const cards = findCards();
    const sig = cards.map((c) => c.primary).join('|');
    const sigChanged = sig !== lastSig;
    // 非收录状态且结构没变 => 跳过重绘，避免 MutationObserver 自激
    if (!power && sig === lastSig && panel && document.documentElement.contains(panel)) {
      return { cards, added: 0, skipped: true, sigChanged: false };
    }
    lastSig = sig;

    let added = 0;
    const folder = traverseFolder || currentFolderName();
    window.__dyfmCardMap = new Map();

    cards.forEach((c) => {
      window.__dyfmCardMap.set(c.host, c);
      if (power === 'folder') added += addClassified(c, folder);
      else if (power === 'overview') added += addOverview(c);
      applyBadge(c, decide(c));
    });

    if (added) saveState();
    updatePanel();
    return { cards, added, skipped: false, sigChanged };
  }

  function currentFolderName() {
    // 进入某个收藏夹后，页面通常有标题；取不到就留空，不影响匹配
    const h = document.querySelector('h1, h2, [class*="folder-name"], [class*="collection-name"]');
    const t = h && h.textContent ? h.textContent.trim() : '';
    return t.length <= 30 ? t : '';
  }

  function detectFolders() {
    // 先收集所有候选，再只保留「内部不含其它候选」的最内层容器。
    // 旧版用「子元素文本也含 共N作品」排外层，会把真正的夹卡片一起排掉 → 永远返回 0 个夹，
    // 这正是「自动遍历」没生效、只能收到首屏几个封面的根因。
    const candidates = [];
    document.querySelectorAll('div, li, section').forEach((box) => {
      const m = (box.textContent || '').match(/共\s*(\d+)\s*作品/);
      if (!m) return;
      if (box.querySelectorAll('img').length < 1) return;
      // 头像区域不是收藏夹卡片：早期把用户昵称(如 F1e2I3)误登记成一个「夹」
      if (box.querySelector('img[src*="aweme-avatar"], [class*="avatar"] img')) return;
      candidates.push({ el: box, count: parseInt(m[1], 10) || 0 });
    });

    const out = [];
    candidates.forEach((c) => {
      if (candidates.some((o) => o !== c && c.el.contains(o.el))) return;
      let name = '';
      try {
        const w = document.createTreeWalker(c.el, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) {
          const t = (n.nodeValue || '').trim();
          if (t && !/共\s*\d+\s*作品/.test(t) && !/^\d+$/.test(t) &&
              !/头像|avatar/i.test(t) && t.length <= 20) {
            name = t;
            break;
          }
        }
      } catch (e) { /* 忽略 */ }
      if (!name) return;
      c.el.setAttribute('data-dyfm-folder', name);
      out.push({ name, count: c.count, el: c.el });
    });
    out.forEach((f) => { state.folders[f.name] = f.count; });
    stats.folderCards = out.length;
    // v2.4.1：每个夹卡片上直接显示「已收 X / 共 N」，扫到哪、哪个没全一眼可见。
    out.forEach((f) => paintFolderProgress(f));
    // v2.4.0：记住目录页 URL —— 以后在夹内页点「自动遍历」也能跳回这里开扫。
    if (out.length) {
      const u = location.href;
      if (u !== state.dirUrl) { state.dirUrl = u; saveState(); }
    }
    return out;
  }

  /** v2.4.1：在收藏夹目录卡片上显示「已收 X / 共 N」进度角标 */
  function paintFolderProgress(f) {
    if (!f || !f.el) return;
    let got = 0;
    Object.keys(state.items || {}).forEach((p) => {
      if (inFolder(state.items[p], f.name)) got++;
    });
    const done = !!((state.scannedFolders || {})[f.name]);
    let tag = f.el.querySelector(':scope > .dyfm-folder-progress');
    if (!tag) {
      tag = document.createElement('span');
      tag.className = 'dyfm-folder-progress';
      try { f.el.appendChild(tag); } catch (e) { return; }
    }
    const full = got >= f.count;
    tag.textContent = '\u5df2\u6536 ' + got + ' / ' + f.count + (done ? ' \u2713' : '');
    tag.setAttribute('style',
      'position:absolute;top:4px;right:4px;z-index:2147483647;' +
      'padding:2px 6px;border-radius:8px;font-size:11px;line-height:1.4;' +
      'font-weight:600;color:#fff;pointer-events:none;' +
      'background:' + (full ? '#16a34a' : (done ? '#f59e0b' : '#2563eb')) + ';' +
      'box-shadow:0 1px 4px rgba(0,0,0,.35);');
    if (getComputedStyle(f.el).position === 'static') {
      try { f.el.style.position = 'relative'; } catch (e) { /* 忽略 */ }
    }
  }

  function onDirectoryPage() {
    return Array.from(document.querySelectorAll('[data-dyfm-folder]')).some((el) =>
      !!(el.getClientRects && el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden');
  }

  /** 诊断用：把收藏夹目录卡片的结构和它内部的链接一起导出，用于校准「自动遍历」的点击目标 */
  function folderSamples() {
    return detectFolders().slice(0, 2).map((f) => ({
      name: f.name,
      count: f.count,
      tag: f.el.tagName,
      cls: (f.el.className || '').toString().slice(0, 160),
      links: Array.from(f.el.querySelectorAll('a[href]')).slice(0, 4)
        .map((a) => a.getAttribute('href')),
      html: (f.el.outerHTML || '').slice(0, 900),
    }));
  }

  /* ------------------------------------------------------------------ *
   * 采集会话：自动滚到底，把当前页收全；结束即停止收录，避免切页误收录
   * ------------------------------------------------------------------ */
  function scrollTarget() {
    let best = document.scrollingElement || document.documentElement;
    let bestH = best ? best.scrollHeight : 0;
    document.querySelectorAll('div, ul, main, section').forEach((el) => {
      const s = getComputedStyle(el);
      if (!/(auto|scroll)/.test(s.overflowY)) return;
      if (el.scrollHeight > bestH + 200 && el.clientHeight > 200) {
        best = el; bestH = el.scrollHeight;
      }
    });
    return best;
  }

  function wait(ms) {
    // 所有等待都带 ±25% 随机抖动，避免出现「每 850ms 一次」这种机器节奏
    const jitter = HUMAN_MODE && ms >= 400
      ? Math.round(ms * (0.75 + Math.random() * 0.5))
      : ms;
    return new Promise((r) => setTimeout(r, jitter));
  }

  /**
   * 只认「独立且可见的验证弹层」。
   * 旧版扫整个 body 文本，视频标题里出现「验证码」「账号异常」「请稍后再试」
   * 这类词就会误判，表现为「跑着跑着自己停了，页面其实完全正常」。
   */
  function hitChallenge() {
    try {
      const layers = document.querySelectorAll(
        '[class*="captcha"], [class*="Captcha"], [class*="verify"], [class*="Verify"], ' +
        '[id*="captcha"], [role="dialog"], [class*="modal"], [class*="Modal"]'
      );
      for (const el of layers) {
        if (!el.getClientRects().length) continue;
        const t = (el.innerText || '').trim();
        if (t && t.length < 400 &&
            /滑动验证|安全验证|验证码|请完成验证|操作过于频繁|账号异常|请稍后再试/.test(t)) return true;
      }
      return false;
    } catch (e) { return false; }
  }

  /** 抖音自己给的「到底」信号，比「连续几轮没新增」可靠得多 */
  function atListEnd() {
    try {
      const t = (document.body && document.body.innerText || '').slice(-4000);
      return /暂时没有更多了|没有更多了|已经到底了|没有更多内容|到底啦/.test(t);
    } catch (e) { return false; }
  }

  /** 只看「板块」有没有变，忽略滚动时抖音改的无关 query 参数 */
  function pageKey(u) {
    try {
      const x = new URL(u, location.href);
      return x.pathname + '|' + (x.searchParams.get('showTab') || '') +
             '|' + (x.searchParams.get('showSubTab') || '');
    } catch (e) { return String(u); }
  }

  /**
   * 渐进滚动 + 逐轮扫描。
   * 一次把 scrollTop 拉到 scrollHeight 会跳过懒加载 / 虚拟列表中间那批卡片，
   * 表现就是「只收到一开始的几个」。改成每轮走约一屏，让每张封面都进过视口。
   */
  async function collectPage(kind, opts) {
    const o = opts || {};
    const maxRounds = kind === 'overview' ? OVERVIEW_MAX_ROUNDS : COLLECT_MAX_ROUNDS;
    const startKey = o.startUrl ? pageKey(o.startUrl) : null;
    const deadline = Date.now() + OVERVIEW_MAX_MS;
    const startScrollTop = (scrollTarget() || {}).scrollTop || 0;
    const dir = o.dir === 'up' ? 'up' : 'down';   // 用户已经滑到底时改为从底部往上收
    let stagnant = 0;
    let emptyRounds = 0;    // v2.4.3：连续零卡片轮数（风控/掉登录早停信号）
    let t = scrollTarget();     // 固定滚动容器：每轮重选会在多个容器间跳变，滚了但内容没动
    let reason = '已跑完本轮上限';
    let rounds = 0;
    // v2.3.0 增量早停 + 墓碑：收藏按时间倒序，新内容只会出现在顶部；
    // 复核时连续见到一批「都已收录」的卡片，就可以判定下面不会再有新的。
    const seenSet = (kind === 'overview' && dir === 'down') ? new Set() : null;
    const knownOverviewIds = new Set(Object.values(state.overview || {}).map((r) => idOf(r && r.keys)).filter(Boolean));
    const knownStreak = new Set(); // 连续已知卡片的去重身份集合，避免同一屏反复计数
    let advanced = false;           // 增量模式必须先实际向下滚动，不能原地数同一批卡
    let reachedBottom = false;       // 本轮是否确认走到了列表底
    let earlyStopped = false;       // 是否因增量早停结束（未看全列表，禁用墓碑比对）

    for (let r = 0; r < maxRounds; r++) {
      rounds = r + 1;
      if (running && running.stop) { reason = '手动点停止'; break; }
      if (kind === 'overview' && Date.now() > deadline) { reason = '达到单次 12 分钟时长上限'; break; }
      if (r % 4 === 0 && hitChallenge()) {
        reason = '页面出现验证弹层';
        toast('检测到验证弹层，已自动停止；过几分钟再继续');
        if (running) running.stop = true;
        break;
      }
      if (o.onRound) o.onRound(rounds);

      const knownBefore = o.incremental && kind === 'overview'
        ? new Set(Object.keys(state.overview || {}))
        : null;
      const res = scan(kind);
      // v2.4.3 风控信号（借鉴 MyLike「连续空响应即 blocked」）：连续 6 轮一张卡片
      // 都渲染不出来 = 大概率限流喂空/掉登录，早停交给人工，不再空耗轮次。
      if (res.cards.length === 0) emptyRounds++; else emptyRounds = 0;
      if (emptyRounds >= 6 && rounds > 8) {
        reason = '疑似风控/登录失效：连续 6 轮页面无任何卡片';
        toast('连续多轮抓不到卡片，已停止；请在页面确认能正常看到收藏后重试');
        break;
      }
      if (running) running.added += res.added;
      if (seenSet) {
        // 墓碑只使用强身份 id，封面/标题别名可能撞车，不能作为「仍在收藏」的证据。
        res.cards.forEach((c) => {
          const id = idOf(c.keys);
          if (id) seenSet.add(id);
        });
      }
      if (o.incremental && seenSet && advanced) {
        const scrollRect = t && t !== (document.scrollingElement || document.documentElement)
          ? t.getBoundingClientRect()
          : { top: 0, bottom: window.innerHeight };
        const visible = res.cards.filter((c) => {
          const r = c.host.getBoundingClientRect();
          return r.bottom > Math.max(0, scrollRect.top) && r.top < Math.min(window.innerHeight, scrollRect.bottom);
        });
        const containsNewOrWeak = visible.some((c) => {
          const id = idOf(c.keys);
          return !id || !knownOverviewIds.has(id);
        });
        if (containsNewOrWeak) knownStreak.clear();
        else {
          visible.forEach((c) => {
            const id = idOf(c.keys);
            const stored = id && state.ovAlias[id];
            if (stored && knownBefore.has(stored)) knownStreak.add(stored);
          });
          if (knownStreak.size >= EARLY_STOP_KNOWN_CARDS) {
            reason = '增量复核：已越过顶部并连续遇到 ' + knownStreak.size + ' 条不同的旧视频，提前收工；这不代表已扫完整个列表';
            earlyStopped = true;
            break;
          }
        }
      }
      // 换了一屏（DOM 卡片集合变了）就说明在前进；哪怕这一屏全是已收过的旧视频，
      // 也不能算「停滞」—— 否则从顶部复核时会在旧内容上提前收工
      if (res.sigChanged || res.added > 0) stagnant = 0;
      else stagnant++;

      if (!t) { reason = '找不到可滚动容器'; break; }
      const before = t.scrollTop;
      // 自适应步长：诊断显示滚动后 DOM 仍保留几十屏卡片（377 张 ≈ 60 屏），
      // 说明抖音不回收已加载内容，可以一次跳多屏；若某页只保留视口附近，自动退回一屏。
      // 相邻两次扫描有大量重叠，不会漏掉中间。
      const domCards = res.cards ? res.cards.length : 0;
      const screens = domCards > 40 ? 3 : (domCards > 20 ? 1.6 : 0.9);
      const step = Math.max(
        (t.clientHeight || 700) * screens * (0.85 + Math.random() * 0.3),
        380
      );
      if (dir === 'up') t.scrollTop = Math.max(before - step, 0);
      else t.scrollTop = before + step;
      if (t !== (document.scrollingElement || document.documentElement)) {
        window.scrollBy(0, dir === 'up' ? -step : step);
      }
      if (running) {
        running.posPct = t.scrollHeight > t.clientHeight
          ? Math.round(t.scrollTop / (t.scrollHeight - t.clientHeight) * 100)
          : 0;
      }
      // v2.3.0：记录滚动前的页面高度，等待后对比 —— 高度不再增长且已在底部 = 到底
      const hBefore = t.scrollHeight;
      updatePanel();

      // 跳跃步长大时多给渲染时间；连续没新增时也加长，给懒加载留时间
      await wait(Math.max(
        screens >= 3 ? COLLECT_WAIT_MS * 1.6 : COLLECT_WAIT_MS,
        stagnant >= 2 ? COLLECT_WAIT_MS * 1.7 : 0
      ));

      if (startKey && pageKey(location.href) !== startKey) {
        reason = '页面切换到了其它板块';
        toast('检测到页面板块切换，本次检索已停止');
        break;
      }

      const moved = dir === 'up'
        ? (t.scrollTop < before - 1)
        : (t.scrollTop > before + 1);
      if (o.incremental && moved && dir === 'down') advanced = true;
      // v2.3.0 判停增强：滚不动了，但页面还在长高（懒加载追加）就继续等；
      // 停在底部且高度不再增长，与「没有更多了」等价，视为到底。
      const atBottom = dir === 'down' &&
        (t.scrollTop + t.clientHeight) >= (t.scrollHeight - 8);
      // v2.3.7：grew 不再只给 overview —— 收藏夹同样是懒加载，页面还在长高就
      // 说明下面还有内容没加载出来。旧版对夹恒为 false，导致扫到首屏就误判到底
      // （实测 5 个夹只收 26~30 条就标完成，879 作品只入库 613）。
      const grew = t.scrollHeight > hBefore + 50;
      if (!moved) {
        const alt = scrollTarget();
        if (alt && alt !== t) {
          t = alt;                              // 换到真正的滚动容器，下一轮继续
          stagnant = Math.max(stagnant - 1, 0);
        } else if (dir === 'up') {
          reason = '已收到收藏列表顶部';
          break;
        } else if (grew && stagnant < 10) {
          // 到底但还在加载下一页，等它长完
        } else if (atBottom && atListEnd() && stagnant >= 5) {
          reason = '页面显示「没有更多了」且当前滚动容器已到底';
          reachedBottom = true;
          break;
        } else if (atBottom && !grew && stagnant >= 6) {
          reason = '已到底部且页面高度不再增长';
          reachedBottom = true;
          break;
        } else if (stagnant >= 15) {
          reason = '滚不动且持续无新内容';
          reachedBottom = atBottom && !grew;
          break;
        }
      } else if (atBottom && atListEnd() && !grew && r % 5 === 0) {
        // 文案与当前实际滚动容器同时证实到底；往上收的终点是列表顶部
        reason = '页面显示「没有更多了」且当前滚动容器已到底';
        reachedBottom = true;
        break;
      }
      if (stagnant >= 20) { reason = '连续 20 轮没有新画面（疑似加载停滞）'; break; }
    }

    if (running) running.stopReason = reason;
    const pct = running && running.posPct != null ? running.posPct : null;
    if (pct != null) state.lastPosPct = pct;
    state.lastStopReason = reason + '（第 ' + rounds + '/' + maxRounds + ' 轮' +
      (pct != null ? ' · 位置 ' + pct + '%' : '') + '）';
    // v2.3.0 删除墓碑：一次「从顶部一路滚到底」的扫描之后，
    // 上次在、这次没见到的条目大概率已被取消收藏，打灰叉不再算未分类。
    // 增量早停不算看完（下面根本没走）⇒ 不做墓碑比对。
    if (kind === 'overview' && seenSet && dir === 'down') {
      const startedAtTop = o.startedAtTop != null ? !!o.startedAtTop : startScrollTop <= 400;
      const fullCompleted = !!o.deepSweep && !!o.sweepFromTop && startedAtTop && reachedBottom && !earlyStopped;
      state.lastSweepComplete = fullCompleted;
      state.lastOverviewFull = !!o.sweepFromTop && startedAtTop && reachedBottom && !earlyStopped;
      if (fullCompleted) {
        applyTombstones(seenSet);
        saveStateNow();
      }
    }
    if (running) { running.earlyStopped = earlyStopped; running.reachedBottom = reachedBottom; }
    saveState();
    return { reachedBottom, earlyStopped, reason, rounds };
  }

  /** 墓碑比对：seen = 本次全量扫描见过的 primary 集合 */
  function applyTombstones(seen) {
    const now = Date.now();
    let marked = 0;
    Object.keys(state.overview).forEach((p) => {
      const o = state.overview[p];
      if (!o) return;
      const id = idOf(o.keys);
      // 无强 ID 的旧记录无法安全做「仍在/已取消」比较，保留原状态不猜测。
      if (!id) return;
      if (!seen.has(id)) {
        if (!o.goneTs) { o.goneTs = now; marked++; persistRecord('ov', p); }
      } else if (o.goneTs) {
        delete o.goneTs; persistRecord('ov', p);
      }
    });
    if (marked) {
      toast('对比上次全量扫描：' + marked + ' 条疑似已取消收藏，已标灰叉（不算未分类）');
      state.lastTombstoned = { count: marked, at: now };
    }
  }

  async function runCollection(kind) {
    if (running) { toast('正在检索中，请先点「停止」'); return; }

    // 防误操作：在总览页误点「① 检索已分类」会把全部视频记成已分类，后果最严重
    if (kind === 'folder') {
      const cards = findCards();
      const overlap = cards.filter((c) => c.keys.some((k) => !!state.ovAlias[k])).length;
      if (overlap >= 3 && !confirm(
        '当前页有 ' + overlap + ' 条视频已经在「收藏总览」库里，看起来你点到了总览页。\n\n' +
        '在总览页执行「① 检索已分类」会把所有视频误记成已分类，比对结果就废了。\n\n确定仍要继续吗？'
      )) return;
    }

    if (kind === 'overview' && !Object.keys(state.items).length && !confirm(
      '「已分类库」还是空的，现在比对会把所有视频标成未分类。\n\n' +
      '建议先去收藏夹页点「① 检索已分类」。\n\n仍要继续吗？'
    )) return;

    running = {
      kind, added: 0, stop: false, round: 0,
      total: kind === 'overview' ? OVERVIEW_MAX_ROUNDS : COLLECT_MAX_ROUNDS,
      label: '',
    };
    const startUrl = location.href;
    if (kind === 'overview') {
      state.lastOverviewFull = false;
      state.lastSweepComplete = false;
      saveStateNow();
    }

    // 开新一轮时清掉上一条「结束原因」，避免旧提示和新进度条同屏造成误读
    const oldToast = panel && panel.querySelector('.dyfm-toast');
    if (oldToast) oldToast.classList.remove('dyfm-toast-on');

    try {
      // 总览从**当前位置**继续往下收，不强制回顶：
      // 列表可能上千条，每次从顶部重跑会把 400 轮全耗在前半段，永远到不了底部。
      // 想做一次全量复核，自己先手动滚回页面顶部再点 ② 即可。
      if (kind === 'folder') {
        const fs = detectFolders();
        if (fs.length) {
          toast('已登记 ' + fs.length + ' 个收藏夹；目录页只渲染每个夹前几张封面，要收全请点「自动遍历收藏夹」');
        }
      }
      if (state.manualMode) {
        // 手动模式：只认当前这一屏，不滚动、不进夹，节奏完全由用户控制
        const res = scan(kind);
        running.added += res.added;
        running.label = '手动模式 · 仅当前屏';
        running.stopReason = '手动模式 · 只扫当前屏';
        updatePanel();
      } else {
        // 用户已经手动滑到列表底部时，改成从底部往上收：
        // 内容都已被手动触发加载过，不用再等网络，也不会把轮数耗在「往下走不到底」
        let dir = 'down';
        let sweepFromTop = false;
        let startedAtTop = false;
        let incremental = false;
        if (kind === 'overview') {
          const t0 = scrollTarget();
          if (t0 && t0.scrollHeight > t0.clientHeight &&
              (t0.scrollTop + t0.clientHeight) >= (t0.scrollHeight - 300)) {
            dir = 'up';
            toast('检测到已经在列表底部，改为从下往上收');
          } else {
            const atTop = !t0 || t0.scrollTop <= 400;
            // v2.6.2 修复「一两轮就掉」：起点在中下部时，往下滚一两轮就撞上
            // 上一趟留下的底部（带「没有更多了」文案），被误判完成。
            // 现在自动回到列表顶再开扫——收藏列表不回收上方 DOM，归零即见旧卡。
            if (!atTop && t0) {
              try { t0.scrollTop = 0; } catch (e) {}
              try { window.scrollTo(0, 0); } catch (e) {}
              await wait(1200);
              toast('起点在列表中部，已自动回到顶部从头收');
            }
            startedAtTop = true;
            sweepFromTop = true;
            // v2.3.5：关掉增量早停 —— 用户要求点一次就走到底，不再因为
            // 「连续 60 条都是旧视频」提前收工（实测只走了 180/879 条）。
            // 现在从顶部点 ② 会一路滚到底，受 400 轮 / 12 分钟上限保护。
            incremental = false;
          }
        }
        const scanResult = await collectPage(kind, {
          startUrl,
          dir,
          incremental,
          deepSweep: !!state.deepSweep,
          sweepFromTop,
          startedAtTop,
          onRound: (r) => {
            running.round = r;
            running.label = (kind === 'folder' ? '检索已分类' : '检索收藏总览') +
              (dir === 'up' ? '（向上）' : '');
          },
        });
      }
    } catch (e) {
      console.warn('[dyfm] 检索异常', e);
      toast('检索中断：' + (e && e.message ? e.message : '未知错误'));
    } finally {
      const added = running.added;
      const k = running.kind;
      const why = running.stopReason || state.lastStopReason || '';
      const early = !!running.earlyStopped;
      const dirCount = k === 'folder' ? detectFolders().length : 0;
      if (k === 'overview') {
        state.lastCollectAdded = added;
        if (!state.lastOverviewFull || early) state.lastOverviewFull = false;
        saveState();
      }
      running = null;
      lastSig = '';
      repaintAll();
      // 站在目录页时，点 ① 就顺手把每个夹都走一遍，不用用户再记第二个按钮
      if (k === 'folder' && dirCount > 0 && !state.manualMode) {
        toast('目录页只收了首屏 ' + added + ' 条，现在自动逐个打开 ' + dirCount + ' 个收藏夹收全（可点「停止」中断）');
        setTimeout(() => { autoTraverse(); }, 350);
      } else {
        toast((k === 'folder' ? '已分类检索完成' : early ? '总览增量复核提前收工' : '总览检索完成') +
          '，本次补收 ' + added + ' 条' + (k === 'overview'
            ? (early ? '（只跳过下方旧视频，不代表完整扫描；疑似取消收藏请开全量模式从顶部扫到底）'
              : added === 0 && state.lastOverviewFull ? '（从顶部完整复核至底，无新增）'
                : added === 0 ? '（本轮无新增；尚未证明列表已扫描完整）' : '（有新视频，可继续复核）')
            : '') +
          '；结束原因：' + (why || '正常完成'));
      }
    }
  }

  /**
   * 自动遍历：不再依赖浏览器后退 / 目录 DOM 是否恢复。
   * 每扫完一个夹，就把进度写进 storage，然后整页导航回记录的目录 URL；
   * 页面刷新后 init() 会自动续扫下一个夹。抖音纯前端切换（URL 不变）也能继续。
   */
  async function autoTraverse(resume) {
    if (running) { toast('正在检索中，请先点「停止」'); return; }
    if (state.manualMode) {
      toast('「手动模式」已开：自动遍历不可用。关掉该开关，或手动点进每个夹各按一次 ①');
      return;
    }

    // 目录页是虚拟列表，滚走后上面的夹卡片会被回收；先回顶部再识别
    const top = scrollTarget();
    if (top) top.scrollTop = 0;
    try { window.scrollTo(0, 0); } catch (e) { /* 忽略 */ }
    await wait(700);

    let folders = detectFolders();
    for (let w = 0; w < 8 && !folders.length; w++) {
      await wait(600);
      folders = detectFolders();
    }
    if (!folders.length) {
      // v2.4.0：任意页面都能启动 —— 若已有登记过的夹和目录页 URL，先跳回目录页，
      // 由 init() 的 traverse.active 钩子自动开扫；不用用户手动先回目录。
      const knownNames = Object.keys(state.folders || {});
      const back = state.dirUrl || (state.traverse && state.traverse.dirUrl);
      if (!resume && knownNames.length && back && pageKey(back) !== pageKey(location.href)) {
        setTraverse({ active: true, paused: false, names: knownNames, index: 0, dirUrl: back, rounds: 0, chunk: 0 });
        toast('已记住 ' + knownNames.length + ' 个收藏夹，正在回到目录页开始自动遍历…');
        setTimeout(() => { location.href = back; }, 700);
        return;
      }
      toast('当前页没识别到收藏夹目录卡片，也没有已登记的夹；请先回目录页点①登记');
      if (resume) clearTraverse();
      return;
    }

    const saved = state.traverse && (resume || state.traverse.paused) ? state.traverse : null;
    // 总名单优先用历史登记过的全部夹；当前视口可能只渲染了几个，否则就会「只跑第一个夹」
    const known = Object.keys(state.folders || {});
    let names = saved && saved.names && saved.names.length
      ? saved.names
      : (known.length > folders.length ? known : folders.map((f) => f.name));
    if (!saved) {
      const done = state.scannedFolders || {};
      const pending = names.filter((n) => !done[n]);
      // 部分夹已扫过 → 只补没扫到底的夹；所有夹已完成时再次点击表示主动重扫。
      if (pending.length > 0 && pending.length < names.length) {
        names = pending;
        toast('只补扫 ' + pending.length + ' 个尚未确认扫到底的夹，已完成的跳过');
      }
    }
    const startAt = saved ? Math.min(saved.index || 0, names.length) : 0;
    const dirUrl = (saved && saved.dirUrl) || location.href;
    const chunk = saved ? Number(saved.chunk || 0) : 0;
    const passMap = (saved && saved.pass) || {};   // v2.4.4：每个夹的队尾重排次数
    const rounds = (saved && saved.rounds ? saved.rounds : 0) + 1;
    if (rounds > 200) { clearTraverse(); toast('遍历续扫次数异常，已安全停止'); return; }
    if (startAt >= names.length) {
      // v2.4.4 收尾汇总：整趟跑完，把重排 2 次仍未确认扫全的夹点名（不静默漏过）。
      const doneMap = state.scannedFolders || {};
      const shortFolders = [];
      const seen = {};
      names.forEach((n) => {
        if (!doneMap[n] && !seen[n]) { seen[n] = 1; shortFolders.push(n); }
      });
      clearTraverse();
      toast(shortFolders.length
        ? '遍历结束；' + shortFolders.length + ' 个夹未确认扫全：' + shortFolders.join('、') + '（可再点一次补扫）'
        : '本轮遍历结束，全部夹已确认扫到底');
      return;
    }

    const i = startAt;
    // v2.3.8：夹名模糊匹配（去空白 + 包含），避免历史登记名与页面显示差一个空格就定位失败
    const nameMatch = (a, b) => {
      const norm = (s) => String(s || '').replace(/\s+/g, '');
      const x = norm(a), y = norm(b);
      return x === y || (x.length >= 2 && y.length >= 2 && (x.includes(y) || y.includes(x)));
    };
    const findTarget = (list) => list.find((f) => nameMatch(f.name, names[i])) || null;
    let target = findTarget(folders) ||
                 (folders.length >= names.length ? folders[i] : null);
    if (!target) {
      // 目标夹没在当前视口：从顶部逐屏往下找，最多 12 屏；
      // 多个候选滚动容器都推一下，任一滚动容器失效也不至于找不到。
      const st = scrollTarget();
      const containers = [st, document.scrollingElement, document.documentElement].filter(Boolean);
      for (let r = 0; r < 12 && !target; r++) {
        let moved = false;
        containers.forEach((c) => {
          const before = c.scrollTop || 0;
          c.scrollTop = before + Math.max((c.clientHeight || 700) * 0.8, 400);
          if ((c.scrollTop || 0) > before + 1) moved = true;
        });
        try { window.scrollBy(0, 420); } catch (e) { /* 忽略 */ }
        await wait(450);
        target = findTarget(detectFolders());
        if (!moved && (window.scrollY || 0) <= 1) break;
      }
    }
    const next = () => {
      setTraverse({ active: true, paused: false, names, index: i + 1, dirUrl, rounds, chunk: 0, pass: passMap });
      toast('第 ' + (i + 1) + '/' + names.length + ' 个夹已确认扫到底，正在回到目录继续…');
      setTimeout(() => { location.href = dirUrl; }, FOLDER_PAUSE_MS * 0.6 + Math.random() * 900);
    };
    // v2.4.4（用户方案：到底就先去下一个夹）：没收全的夹不在原地死等——
    // 重新排到队尾，等这一趟其他夹都过了再补扫；每个夹最多重排 2 次，防无限循环。
    // 重排+对账组合才安全：只"见文案就跳"会把假到底的夹永久漏掉。
    const requeue = (message) => {
      const p = Number(passMap[target.name] || 0);
      if (p >= 2) {
        setTraverse({ active: true, paused: false, names, index: i + 1, dirUrl, rounds, chunk: 0, pass: passMap });
        toast(message + '；本夹已重试 2 次，先跳过，收尾汇总时提醒');
      } else {
        passMap[target.name] = p + 1;
        setTraverse({ active: true, paused: false, names: names.concat([target.name]),
          index: i + 1, dirUrl, rounds, chunk: 0, pass: passMap });
        toast(message + '；已重新排队（第 ' + (p + 1) + '/2 次补扫），先去下一个夹');
      }
      setTimeout(() => { location.href = dirUrl; }, FOLDER_PAUSE_MS * 0.6 + Math.random() * 900);
    };
    const pauseCurrent = (message, returnToDirectory) => {
      setTraverse({ active: false, paused: true, names, index: i, dirUrl, rounds, chunk, pass: passMap });
      toast(message + '；进度已保留，修正页面/滚动位置后再点「自动遍历收藏夹」续扫');
      if (returnToDirectory) setTimeout(() => { location.href = dirUrl; }, 900);
    };

    if (!target) {
      // v2.3.8：不再直接卡死要用户手动。回目录刷新重试，最多 3 次；
      // 虚拟列表偶尔没渲染全，刷新一次通常就好了。超限才真暂停。
      const retry = Math.min(Number((saved && saved.locateRetry) || 0) + 1, 3);
      setTraverse({ active: true, paused: false, names, index: i, dirUrl, rounds, chunk,
        locateRetry: retry, pass: passMap });
      if (retry < 3) {
        toast('第 ' + (i + 1) + '/' + names.length + ' 个夹暂未渲染，正在回目录重试（' + retry + '/3）');
        setTimeout(() => { location.href = dirUrl; }, 900);
      } else {
        pauseCurrent('第 ' + (i + 1) + '/' + names.length + ' 个夹重试 3 次仍未定位，未跳过', false);
      }
      return;
    }

    running = {
      kind: 'traverse', added: 0, stop: false,
      round: i + 1, total: names.length,
      label: (resume ? '续扫' : '遍历') + '第 ' + (i + 1) + '/' + names.length + ' 个夹',
    };
    setTraverse({ active: true, paused: false, names, index: i, dirUrl, rounds, chunk, pass: passMap });
    updatePanel();
    if (resume) toast('续扫：第 ' + (i + 1) + '/' + names.length + ' 个夹 · ' + target.name);

    const urlBefore = location.href;
    // 绝不能点封面 <a href="/video/..."> 或 <img>：那会打开视频播放页（常带 target=_blank）
    const tries = [
      target.el.querySelector('a[href]:not([href*="/video/"]):not([href*="/note/"]):not([target="_blank"])'),
      target.el.querySelector('[class*="title"], [class*="name"], h3, h2'),
      target.el,
    ].filter(Boolean);
    let entered = false;
    for (const node of tries) {
      node.click();
      for (let w = 0; w < 6; w++) {
        await wait(450);
        if (location.href !== urlBefore || !onDirectoryPage()) { entered = true; break; }
      }
      if (entered) break;
    }
    if (!entered) {
      // 不能点不进就跳过：旧版这样会静默略过夹，还因 next() 推进 index 误当成完成。
      pauseCurrent('点不进「' + target.name + '」，本夹未扫，未跳过', true);
      return;
    }

    traverseFolder = target.name;   // 让这一夹里收录的每条都记住自己属于哪个夹
    await wait(700);
    let scanResult = null;
    try {
      scanResult = await collectPage('folder', {
        dir: 'down',
        onRound: (r) => { running.label = '第 ' + (i + 1) + '/' + names.length + ' 个夹 · 滚动 ' + r; },
      });
    } catch (e) {
      console.warn('[dyfm] 采集异常', e);
      pauseCurrent('「' + target.name + '」采集异常：' + (e && e.message ? e.message : '未知错误'), true);
    }
    traverseFolder = '';
    updatePanel();

    if (running.stop) {
      setTraverse({ active: false, paused: true, names, index: i, dirUrl, rounds, chunk, pass: passMap });
      toast('已暂停；「' + target.name + '」没有确认扫到底，进度已保留');
      return;
    }
    if (!scanResult) return;
    if (hitChallenge()) {
      setTraverse({ active: false, paused: true, names, index: i, dirUrl, rounds, chunk, pass: passMap });
      toast('页面出现验证提示，遍历已暂停；当前夹未标完成，验证后可续扫');
      return;
    }
    // v2.4.3 对账闸门（借鉴 MyLike「卡页不能当采完」）：到底≠扫完。
    // 抖音假到底（限流喂短列表）时 DOM 层面一切正常，唯一识破手段是拿
    // 「本夹已收录条数」对「目录登记的共N作品」——缺口大就不标完成、回目录续扫。
    const folderGot = Object.values(state.items || {}).filter((r) => inFolder(r, target.name)).length;
    const expected = Number((state.folders || {})[target.name]) || 0;
    const enough = !expected || folderGot >= Math.ceil(expected * FOLDER_MATCH_RATIO);
    if (scanResult.reachedBottom && !scanResult.earlyStopped && enough) {
      state.scannedFolders = state.scannedFolders || {};
      state.scannedFolders[target.name] = Date.now();
      state.folderScanVersion = FOLDER_SCAN_VERSION;
      saveStateNow();
      next();
      return;
    }
    const chunks = chunk + 1;
    const bottomButShort = scanResult.reachedBottom && !scanResult.earlyStopped && !enough;
    if (bottomButShort) {
      // 用户方案 v2.4.4：页面都说「暂时没有更多了」还干等没意义——
      // 对账不足直接跳去下一个夹，本夹排队尾回头补扫（最多 2 次）。
      requeue('「' + target.name + '」到底但只收录 ' + folderGot + '/' + expected + ' 条（疑似假到底/漏加载）');
      return;
    }
    if (chunks < COLLECT_MAX_CHUNKS) {
      setTraverse({ active: true, paused: false, names, index: i, dirUrl, rounds, chunk: chunks, pass: passMap });
      toast('「' + target.name + '」第 ' + chunks + ' 段未确认扫完（' +
        scanResult.reason + '），正在回目录自动续扫，无需手动');
      setTimeout(() => { location.href = dirUrl; }, FOLDER_PAUSE_MS * 0.6 + Math.random() * 900);
      return;
    }
    // v2.3.3 段数用尽不再暂停死等（v2.4.4 改）：改走队尾重排，整趟继续推进。
    requeue('「' + target.name + '」连扫 ' + COLLECT_MAX_CHUNKS + ' 段未确认到底（' + scanResult.reason + '）');
  }

  /* ================================================================== *
   * v2.5.0 API 极速扫描（借鉴 MyLike page-request：MAIN world 桥发请求，
   * 抖音页面自己的拦截器补签名；只读接口，无任何写操作）
   * ================================================================== */
  let bridgeReady = false;
  let bridgeSeq = 0;
  const bridgePending = {};
  const apiTpl = { list: '', video: '' };   // v2.5.3：页面真实请求的 query 模板
  const bridgeBvs = {};                     // v2.5.5：桥版本计数（查多实例抢答）
  let lastRespBv = '';                      // v2.5.5：上次请求实际由哪个桥处理
  let ssrLast = null;                       // v2.5.9：最近一次 SSR 挖掘结果
  let ssrRows = [];                         // v2.5.9：SSR 挖到的夹行（兜底数据源）

  function apiReq(url, method, body, headers, viaFetch) {
    return new Promise((resolve, reject) => {
      if (!bridgeReady) { reject(new Error('bridge-not-ready')); return; }
      const id = 'q' + (++bridgeSeq);
      const timer = setTimeout(() => {
        delete bridgePending[id];
        reject(new Error('req-timeout'));
      }, 16000);
      bridgePending[id] = { resolve, reject, timer };
      try {
        window.postMessage({ __dyfm: 1, type: 'req', id, url, method: method || 'GET',
          body: body || '', headers: headers || {}, viaFetch: !!viaFetch }, '*');
      } catch (e) {
        clearTimeout(timer); delete bridgePending[id]; reject(e);
      }
    });
  }

  /** v2.6.0：把响应/异常分成 AUTH / RATE / VERIFY / EMPTY / NETWORK。
   *  抄 606577 的分级：AUTH/VERIFY/RATE 不值得重试，EMPTY/NETWORK 才退避重试。 */
  function apiClassify(res, err) {
    if (err) {
      const m = String(err.message || err);
      if (/timeout/.test(m)) return { code: 'NETWORK', retryable: true };
      return { code: 'NETWORK', retryable: true };
    }
    const status = res && res.status;
    if (status === 401 || status === 403) return { code: 'AUTH', retryable: false };
    if (status === 429) return { code: 'RATE', retryable: false };
    const d = (res && res.data) || {};
    if (d.bad === 'verify') return { code: 'VERIFY', retryable: false };
    if (d.bad === 'empty-resp') return { code: 'EMPTY', retryable: true };
    if (d.sc && String(d.sc) !== '0') return { code: 'API', retryable: false };
    return { code: 'OK', retryable: false };
  }

  /** P0 修复（2026-12-03 离线审查证实）：apiReq resolve 出来的就是
   *  `{ok,status,data}` 本身，不是 `.res` 包装。v2.5.0~2.5.9 所有调用方都读
   *  `r.res.data`，恒得 undefined ⇒ 数据到手也当空壳 ⇒「API 判死」很可能是
   *  这个 bug 而不是服务端风控。统一从这里取响应体。 */
  function apiBody(res) { return (res && res.data) || {}; }

  /** v2.6.0：指数退避重试（800ms / 1600ms + 随机抖动），严重错误立即抛 */
  async function apiReqRetry(url, method, body, headers, viaFetch) {
    let last = null;
    for (let i = 0; i < 3; i++) {
      try {
        const res = await apiReq(url, method, body, headers, viaFetch);
        const c = apiClassify(res, null);
        if (c.code === 'OK') return res;
        last = Object.assign(new Error('api-' + c.code.toLowerCase()), { code: c.code, res: res });
        if (!c.retryable) throw last;
      } catch (e) {
        last = e;
        if (e && ['AUTH', 'RATE', 'VERIFY', 'API'].includes(e.code)) throw e;
        // v2.6.1 P1 修复：HTTP 4xx 在桥层被转成了普通异常（http-429 等），
        // 此前一律按 NETWORK 重试——限流已触发还连打 3 次。现在解析状态码，
        // 401/403/429 直接判 AUTH/RATE 不再重试。
        const hm = e && String(e.message || '').match(/^http-(\d{3})$/);
        if (hm) {
          const st = Number(hm[1]);
          const fatal = st === 401 || st === 403 || st === 429 || (st >= 400 && st < 500);
          if (fatal) throw Object.assign(e, { code: st === 429 ? 'RATE' : (st === 401 || st === 403 ? 'AUTH' : 'HTTP') });
        }
        if (!e || !e.code) {
          const c = apiClassify(null, e);
          if (!c.retryable) throw e;
        }
      }
      if (i < 2) await wait(800 * Math.pow(2, i) + Math.random() * 300);
    }
    throw last || new Error('api-retry-failed');
  }

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.__dyfm !== 1) return;
    if (d.type === 'ready') {
      bridgeReady = true;
      // v2.5.5：汇总页面上所有应答过的桥版本（旧桥没有 bv ⇒ 记为 legacy）
      bridgeBvs[d.bv || 'legacy'] = (bridgeBvs[d.bv || 'legacy'] || 0) + 1;
      return;
    }
    // v2.5.3：桥嗅探到的页面真实请求模板（list=收藏夹列表 / video=夹内作品）
    if (d.type === 'tpl' && (d.kind === 'list' || d.kind === 'video')) { apiTpl[d.kind] = String(d.query || ''); return; }
    // v2.5.7 决定性实验：页面自己发的 collects 请求，桥用同款 shrink() 解析的
    // 结果（rows 数/状态码/原始片段）。用它对比我们的重放结果即可定罪。
    if (d.type === 'selfResp') {
      state.selfResp = state.selfResp || {};
      state.selfResp[d.kind] = { ts: Date.now(), rows: d.rows, rawLen: d.rawLen,
        empty: d.empty, sc: d.sc, keys: d.keys, preview: (d.preview || '').slice(0, 150) };
      return;
    }
    // v2.5.9：SSR 全局变量挖夹列表的应答（诊断+备用数据源）
    if (d.type === 'ssrResp') {
      state.ssrProbe = { ts: Date.now(), found: d.found, path: d.path,
        arrLen: d.arrLen, rows: d.rows, sample: (d.sample || '').slice(0, 300) };
      ssrLast = state.ssrProbe;
      ssrRows = Array.isArray(d.rowList) ? d.rowList : [];
      return;
    }
    if (d.type === 'resp' && d.id) {
      const p = bridgePending[d.id];
      if (!p) return;
      const bv = (d.res && d.res.bv) || 'legacy';
      if (bv === 'legacy') {
        // v2.5.6：页面可能残留旧版桥（legacy）抢答，且旧协议缺 rawLen/preview
        // 标记会骗过空壳检查。legacy 应答只作兜底：等 700ms 给新桥正答的机会，
        // 新桥没来才用 legacy（防新桥意外缺席时请求挂死）。
        lastRespBv = 'legacy(已挂起兜底)';
        if (!p.newGot && !p.legacy) {
          p.legacy = d.res;
          p.legacyTimer = setTimeout(() => {
            if (bridgePending[d.id] !== p || p.newGot) return;
            delete bridgePending[d.id];
            clearTimeout(p.timer);
            if (p.legacy && p.legacy.ok) p.resolve(p.legacy);
            else p.reject(new Error((p.legacy && (p.legacy.err || ('http-' + p.legacy.status))) || 'legacy-fail'));
          }, 700);
        }
        return;
      }
      lastRespBv = bv;
      p.newGot = true;
      delete bridgePending[d.id];
      clearTimeout(p.timer);
      if (p.legacyTimer) clearTimeout(p.legacyTimer);
      if (d.res && d.res.ok) p.resolve(d.res);
      else p.reject(new Error((d.res && (d.res.err || ('http-' + d.res.status))) || 'fail'));
    }
  });

  /** v2.6.0：抄 GreasyFork 606577 的手拼参数路线
   *  baseParams + msToken(cookie 解码) + fingerprint 参数组，缺一项都可能被
   *  服务端当成"非页面发出的请求"软失败返回空壳。 */
  function apiHandmadeBase(extra) {
    const ua = navigator.userAgent || '';
    const ver = (ua.match(/(?:Chrome|Edg|OPR)\/([\d.]+)/) || [])[1] || '120.0.0.0';
    const os = /Mac/i.test(navigator.platform) ? 'Mac OS' : (/Linux/i.test(navigator.platform) ? 'Linux' : 'Windows');
    const p = new URLSearchParams({
      device_platform: 'webapp', aid: '6383', channel: 'channel_pc_web',
      version_code: '290100', version_name: '29.1.0', update_version_code: '170400',
      cookie_enabled: 'true', platform: 'PC', publish_video_strategy_type: '2',
      pc_client_type: '1', browser_language: navigator.language || 'zh-CN',
      browser_platform: navigator.platform || 'Win32', browser_online: String(navigator.onLine !== false),
      cpu_core_num: String(navigator.hardwareConcurrency || 8),
      browser_name: 'Chrome', browser_version: ver,
      engine_name: 'Blink', engine_version: ver,
      os_name: os, pc_libra_divert: os,
      screen_width: String(window.screen && screen.width || 1920),
      screen_height: String(window.screen && screen.height || 1080),
    });
    try {
      const m = document.cookie.match(/(?:^|;\s*)msToken=([^;]+)/);
      if (m && m[1]) p.set('msToken', decodeURIComponent(m[1]));
    } catch (e) { /* 没有 cookie 就不带 */ }
    Object.keys(extra || {}).forEach((k) => p.set(k, String(extra[k])));
    return p;
  }

  function apiBase(extra) {
    // v2.6.0：两种策略可切换，供 A/B 对照。
    if (state.apiStrategy === 'handmade') return apiHandmadeBase(extra);
    // v2.5.3：若桥已嗅探到页面真实请求模板，以模板为底（参数最全），
    // 只覆盖分页字段并剔除一次性签名（a_bogus/msToken/X-Bogus 等），
    // 让页面拦截器对这次重放重新签名——这是手拼参数返回空壳的最可能解药。
    const tplKey = extra && extra.collects_id != null ? 'video' : 'list';
    const tpl = apiTpl[tplKey] || apiTpl.list;   // video 模板没嗅到时退回 list 模板作底
    let p;
    if (tpl) {
      p = new URLSearchParams(tpl);
      // v2.5.9 关键修正：只剔真正一次性的签名参数（拦截器会重补）。
      ['a_bogus', 'X-Bogus', '_signature'].forEach((k) => { try { p.delete(k); } catch (e) {} });
    } else {
      p = new URLSearchParams({
        device_platform: 'webapp', aid: '6383', channel: 'channel_pc_web',
        version_code: '290100', version_name: '29.1.0', update_version_code: '170400',
        cookie_enabled: 'true', platform: 'PC', pc_client_type: '1',
      });
      try {
        const m = document.cookie.match(/(?:^|;\s*)msToken=([^;]+)/);
        if (m && m[1]) p.set('msToken', decodeURIComponent(m[1]));
      } catch (e) { /* 没有就算了，页面拦截器会补 */ }
    }
    Object.keys(extra || {}).forEach((k) => p.set(k, String(extra[k])));
    return p;
  }

  /** v2.5.3：向桥索取已嗅探的模板；页面若尚未发过 collects 请求则短暂等一轮 */
  async function ensureTpl(kind, ms) {
    if (apiTpl[kind]) return apiTpl[kind];
    try { window.postMessage({ __dyfm: 1, type: 'getTpl' }, '*'); } catch (e) {}
    const t0 = Date.now();
    while (!apiTpl[kind] && Date.now() - t0 < (ms || 1500)) await wait(150);
    return apiTpl[kind];
  }

  /** 拉一页收藏夹列表：游标分页，返回 {rows, hasMore, cursor} */
  async function apiFoldersPage(cursor) {
    // v2.6.0：手拼参数路线不需要嗅探模板；模板路线才等
    if (state.apiStrategy !== 'handmade') await ensureTpl('list', 1500);
    // v2.5.7：count 对齐页面实测值 10（模板就是 count=10，服务端可能拒绝更大值返回空）
    const p = apiBase({ cursor: cursor, count: 10 });
    const r = await apiReqRetry('https://www.douyin.com/aweme/v1/web/collects/list/?' + p.toString(),
      'GET', '', {}, state.apiStrategy === 'handmade');
    const d = apiBody(r);
    if (d.bad === 'verify') throw Object.assign(new Error('触发验证页（需人工在页面过验证）'), { code: 'VERIFY' });
    if (d.bad === 'empty-resp') throw Object.assign(new Error('空响应（疑似风控/不在页面上下文）'), { code: 'EMPTY' });
    if (d.bad === 'json') throw new Error('接口返回非 JSON（可能掉登录/验证）');
    // v2.5.1：接口 200 但没认出收藏夹列表时，把 status_code/字段名/错误文案带出来
    if (d.empty) {
      let hint = 'status_code=' + d.sc;
      if (d.em) hint += ' 文案「' + d.em + '」';
      hint += ' 字段[' + d.keys + ']';
      if (d.preview) hint += ' 原始「' + d.preview.slice(0, 120) + '」';
      hint += apiTpl.list ? '（已用页面模板重放仍空）' : '（未嗅到页面请求模板，纯手拼参数）';
      if (d.sc !== '0') hint += '（非0=风控或掉登录，请在页面上重新登录/过验证后再试）';
      else hint += '（接口说没有收藏夹？请确认该账号确有收藏夹）';
      throw new Error('收藏夹列表未识别：' + hint);
    }
    // v2.5.2：认出了 collects_list 字段但一行没解析出来——原始数据直接摊开
    if (d.rows && !d.rows.length && (d.rawLen > 0 || d.preview)) {
      throw new Error('收藏夹列表为空壳：sc=' + d.sc + ' 数组长度=' + d.rawLen +
        ' 原始「' + String(d.preview || '').slice(0, 140) + '」' +
        (apiTpl.list ? '（模板重放）' : '（手拼参数）'));
    }
    return d;
  }

  /** 拉一个夹里的作品：游标分页 */
  async function apiFolderItems(collectsId, cursor) {
    if (state.apiStrategy !== 'handmade') await ensureTpl('video', 800);
    const p = apiBase({ collects_id: collectsId, cursor: cursor, count: 10 });
    const r = await apiReqRetry('https://www.douyin.com/aweme/v1/web/collects/video/list/?' + p.toString(),
      'GET', '', {}, state.apiStrategy === 'handmade');
    const d = apiBody(r);
    if (d.bad === 'verify') throw Object.assign(new Error('触发验证页（需人工在页面过验证）'), { code: 'VERIFY' });
    if (d.bad === 'empty-resp') throw Object.assign(new Error('空响应（疑似风控）'), { code: 'EMPTY' });
    if (d.bad === 'json') throw new Error('接口返回非 JSON（可能掉登录/验证）');
    return d;
  }

  /** v2.6.0  只读对照实验：两种策略各拉一页收藏夹列表，不写库、不滚动。
   *  判定口径：rows 数 > 0 且 sc=0 的策略即为当前账号可用的采集路线。 */
  async function apiStrategyProbe() {
    if (running) { toast('正在检索中，请先点「停止」'); return; }
    if (!bridgeReady) {
      try { window.postMessage({ __dyfm: 1, type: 'ping' }, '*'); } catch (e) {}
      await wait(1000);
    }
    if (!bridgeReady) { toast('接口桥未就绪：请刷新抖音页面后重试'); return; }
    const original = state.apiStrategy;
    const results = {};
    toast('对照实验中（2 次只读请求，约 5–25 秒）…');
    for (const strat of ['template', 'handmade']) {
      state.apiStrategy = strat;
      if (strat !== 'handmade') await ensureTpl('list', 1200);
      const p = apiBase({ cursor: 0, count: 10 });
      const url = 'https://www.douyin.com/aweme/v1/web/collects/list/?' + p.toString();
      try {
        const r = await apiReq(url, 'GET', '', {}, strat === 'handmade');
        const d = apiBody(r);   // P0 修复：原先读 r.res.data 恒为 undefined，成功也报 0 夹
        results[strat] = {
          ok: !!(r && r.ok), status: r && r.status,
          via: (r && r.via) || '?',
          rows: (d.rows || []).length, sc: d.sc, empty: !!d.empty,
          bad: d.bad || '', rawLen: d.rawLen,
          keys: Array.from(p.keys()).filter((k) => k !== 'msToken').slice(0, 30).join(','),
          preview: String(d.preview || '').slice(0, 120),
        };
      } catch (e) {
        results[strat] = { err: String((e && e.message) || e).slice(0, 180) };
      }
      await wait(600);
    }
    state.apiStrategy = original;
    state.apiAb = { ts: Date.now(), results };
    saveStateNow(); updatePanel();
    const fmt = (s) => {
      const r = results[s];
      if (!r) return s + '=无结果';
      if (r.err) return s + '=异常:' + r.err;
      return s + '=' + r.rows + '夹/sc' + r.sc + '/http' + r.status + '/' + r.via;
    };
    toast('对照结果：' + fmt('template') + ' | ' + fmt('handmade') + '（详见「复制诊断」）');
  }

  /** 把桥返回的精简行转成既有 card 结构（keys 与 DOM 收录同构，自动去重兼容） */
  function rowToCard(row) {
    const keys = [];
    if (row.id) keys.push('id:' + row.id);
    const norm = normalizeImg(row.imgKey);
    if (norm) keys.push('img:' + hash(norm));
    const nt = normalizeText(row.title || '');
    if (nt.length >= 6) keys.push('txt:' + hash(nt));
    if (!keys.length) return null;
    return { keys, primary: keys[0], title: row.title || '', duration: row.duration || '', img: (row.imgKey || '').slice(0, 220) };
  }

  /**
   * 核心：API 一键全量遍历。收夹列表 → 逐夹拉作品 → 写入已分类库 +
   * 登记 scannedFolders（服务端 has_more=false 为唯一完成依据，不再猜）。
   */
  async function apiTraverse() {
    if (running) { toast('正在检索中，请先点「停止」'); return; }
    if (!bridgeReady) {
      // 可能只是时序没对上：主动 ping 一次再等 1 秒
      try { window.postMessage({ __dyfm: 1, type: 'ping' }, '*'); } catch (e) {}
      await wait(1000);
    }
    if (!bridgeReady) {
      toast('接口桥未就绪：请刷新页面后重试（若仍不行，说明当前浏览器未注入 MAIN world 脚本）');
      return;
    }
    running = { kind: 'api', added: 0, stop: false, label: 'API：读取收藏夹列表' };
    updatePanel();
    try {
      // 1) 拉全部夹（游标分页，上限 10 页 = 200 个夹，远超个人量级）
      const folders = [];
      let cur = 0, guard = 0;
      for (;;) {
        if (running.stop) throw new Error('stopped');
        const d = await apiFoldersPage(cur);
        (d.rows || []).forEach((f) => folders.push(f));
        if (!d.hasMore || !d.cursor || d.cursor === cur) break;
        cur = d.cursor;
        if (++guard > 10) break;
        await wait(120 + Math.random() * 180);
      }
      if (!folders.length) {
        // v2.5.9 兜底：接口重放拿不到夹 ⇒ 挖页面 SSR 初始数据（__INITIAL_STATE__）。
        // 页面第一屏夹列表本来就是服务端直出的，SSR 里有 id+name 就能继续 API 拉作品。
        try { window.postMessage({ __dyfm: 1, type: 'ssrProbe' }, '*'); } catch (e) {}
        await wait(1200);
        if (ssrRows.length) {
          toast('接口重放为空，改用页面 SSR 数据（' + ssrRows.length + ' 夹）继续');
          ssrRows.forEach((f) => folders.push(f));
        } else {
          const sr = (state.selfResp && state.selfResp.list) || null;
          throw new Error('接口正常返回但收藏夹为 0 个' + (sr
            ? '。对照: 页面自发请求解析=' + (sr.rows || 0) + ' 夹(sc=' + sr.sc + ')'
            : '（未截到页面自发请求）') +
            '。SSR: ' + (state.ssrProbe
              ? 'found=' + state.ssrProbe.found + ' path=' + state.ssrProbe.path +
                ' 数组=' + state.ssrProbe.arrLen + ' 解析=' + state.ssrProbe.rows +
                ' 样本「' + (state.ssrProbe.sample || '').slice(0, 100) + '」'
              : '未挖到(桥无应答)'));
        }
      }

      running.label = 'API：' + folders.length + ' 个夹待扫（策略 ' + state.apiStrategy + '）';
      state.folders = {};
      folders.forEach((f) => { state.folders[f.name] = f.count; });
      // v2.6.0 断点：按夹 id 记 pending，每页记 cursor，下次从这里续
      const byId = {};
      folders.forEach((f) => { byId[String(f.id)] = f; });
      const oldResume = state.apiResume || null;
      let pending = oldResume && Array.isArray(oldResume.pending)
        ? oldResume.pending.filter((id) => !!byId[id])
        : folders.map((f) => String(f.id));
      if (oldResume && oldResume.folders && pending.length < folders.length) {
        toast('从断点续扫：剩余 ' + pending.length + ' 个夹');
      }
      state.apiResume = { folders: folders, pending: pending.slice(),
        cursors: (oldResume && oldResume.cursors) || {} };
      saveStateNow();

      // 2) 逐夹拉作品
      let doneCnt = 0, emptyStreak = 0, totalGot = 0;
      const apiRetried = {};      // fid -> 补扫次数（P1 对账重排）
      const shortFolders = [];    // 最终仍不足的夹名（收尾点名）
      while (pending.length) {
        if (running.stop) throw new Error('stopped');
        const f = byId[pending[0]];
        if (!f) { pending.shift(); continue; }
        running.label = 'API：' + (doneCnt + 1) + '/' + folders.length + '「' + f.name + '」';
        updatePanel();
        const fid = String(f.id);
        let c = Number((state.apiResume.cursors['folder:' + fid]) || 0);
        let got = 0, seen = 0, g2 = 0, stall = 0, lastCur = -1, lastFirst = '';
        for (;;) {
          if (running.stop) throw new Error('stopped');
          const d = await apiFolderItems(f.id, c);
          const rows = d.rows || [];
          rows.forEach((row) => {
            const card = rowToCard(row);
            if (card) { got += addClassified(card, f.name); }
          });
          seen += rows.length;
          totalGot += rows.length;
          if (!d.hasMore || !d.cursor || d.cursor === c) break;
          // v2.6.0：抄 606577 的 stalled 判据——游标和首条都不动，连续 3 次判卡页
          const firstId = rows.length ? String(rows[0].id || '') : '';
          if (Number(d.cursor) === lastCur && firstId && firstId === lastFirst) stall++;
          else stall = 0;
          lastCur = Number(d.cursor); lastFirst = firstId;
          if (stall >= 3) throw new Error('游标停滞 3 次，疑似卡页/风控，已安全停止（进度已保留）');
          c = d.cursor;
          state.apiResume.cursors['folder:' + fid] = c;
          saveState();          // 每页落盘，中断不丢
          if (++g2 > 500) break;   // 1万条兜底
          await wait(100 + Math.random() * 160);
        }
        // P1 修复（2026-12-03 审查：100 条只回 1 条也标完成）：
        // 套用和滚动路径同一条 80% 对账闸门；不足先重排队尾补扫（每夹最多 2 次），
        // 用尽仍不足 ⇒ 不标完成，收尾汇总里点名。
        state.scannedFolders = state.scannedFolders || {};
        const expect = Number(f.count) || 0;
        const enough = seen > 0 && (expect === 0 || seen >= expect * FOLDER_MATCH_RATIO);
        if (enough) {
          state.scannedFolders[f.name] = Date.now();
          emptyStreak = 0;
        } else if (seen > 0) {
          const tries = (apiRetried[fid] = (apiRetried[fid] || 0) + 1);
          if (tries <= 2) {
            pending.push(fid);   // 排到队尾稍后补扫，本夹不标完成
            shortFolders.push(f.name + '(' + seen + '/' + expect + ')');
            toast('「' + f.name + '」仅取回 ' + seen + '/' + expect + '，排队尾补扫');
          } else {
            shortFolders.push(f.name + '(' + seen + '/' + expect + ' 未标完成)');
          }
        } else if (expect === 0) {
          state.scannedFolders[f.name] = Date.now();
          emptyStreak = 0;
        } else {
          emptyStreak++;
          if (emptyStreak >= 3) throw new Error('连续 3 个夹返回空数据，疑似触发风控，已安全停止（进度已保留）');
        }
        state.folderScanVersion = FOLDER_SCAN_VERSION;
        pending.shift();
        state.apiResume.pending = pending.slice();
        delete state.apiResume.cursors['folder:' + fid];
        saveStateNow();
        doneCnt++;
        running.added = totalGot;
        if (doneCnt % 3 === 0) await wait(400 + Math.random() * 400);  // 夹间缓一口气
      }
      state.apiResume = null;   // 整趟完成才清断点
      const addedNow = running.added;
      running = null;
      state.lastApiDiag = { ts: Date.now(), ok: true, folders: folders.length, added: addedNow,
        strategy: state.apiStrategy };
      saveStateNow();
      updatePanel();
      repaintAll();
      toast('API 扫描完成：' + folders.length + ' 个夹，本轮新入库 ' + addedNow +
        ' 条。已分类库共 ' + Object.keys(state.items).length + ' 条。' +
        (shortFolders.length ? ' ⚠ 未达 80% 对账的夹：' + shortFolders.join('、') + '（可再跑一轮续补）' : ' 建议立即「导出备份」。'));
    } catch (e) {
      const msg = String((e && e.message) || e);
      running = null;
      // v2.5.4：结果固化进 state，「复制诊断」可见（toast 会闪没）
      state.lastApiDiag = { ts: Date.now(), err: msg.slice(0, 400),
        hadTpl: { list: !!apiTpl.list, video: !!apiTpl.video },
        bvs: Object.keys(bridgeBvs).join('+') || 'none',
        strategy: state.apiStrategy,
        resume: state.apiResume ? '剩 ' + (state.apiResume.pending || []).length + ' 夹' : '无' };
      saveStateNow();
      updatePanel();
      if (msg === 'stopped') toast('已停止 API 扫描（进度已保留）');
      else toast('API 扫描中断：' + msg + '。可改用「自动遍历（滚动）」');
      console.warn('[dyfm] api traverse failed', e);
    }
  }

  /** P1：某条视频是否出现在夹 name —— 新记录看 folders 集合，
   *  老记录（只有单值 folder）向后兼容。 */
  function inFolder(r, name) {
    return !!(r && ((r.folders && r.folders[name]) || r.folder === name));
  }

  function totalSeenInFolder(name) {
    return Object.values(state.items || {}).filter((r) => inFolder(r, name)).length;
  }

  function stopRunning() {
    if (running) { running.stop = true; toast('正在停止…'); }
    if (state.traverse && state.traverse.active) {
      const current = state.traverse;
      setTraverse(Object.assign({}, current, { active: false, paused: true }));
      toast('自动遍历已暂停；当前夹未确认扫到底，已保留进度。再次点「自动遍历收藏夹」可续扫');
    }
  }

  /* ------------------------------------------------------------------ *
   * 面板
   * ------------------------------------------------------------------ */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function toast(msg) {
    const t = panel && panel.querySelector('.dyfm-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('dyfm-toast-on');
    clearTimeout(toastTimer);
    // 过期提示别一直挂着（截图里「全部 15 个已扫完」就是上一轮留下的旧 toast）
    toastTimer = setTimeout(() => { t.classList.remove('dyfm-toast-on'); }, 12000);
  }

  function buildPanel() {
    panel = el('div', 'dyfm-panel' + (state.collapsed ? ' dyfm-collapsed' : ''));
    panel.innerHTML = [
      '<div class="dyfm-head">',
      '  <span class="dyfm-title">收藏分类检索</span>',
      '  <button class="dyfm-min" type="button" title="收起 / 展开">', state.collapsed ? '+' : '\u2013', '</button>',
      '</div>',
      '<div class="dyfm-body">',
      '  <div class="dyfm-modes">',
      '    <button class="dyfm-mode dyfm-mode-a" type="button" title="当前是收藏夹页面时点这个：把本页视频收进已分类库">\u2460 检索已分类</button>',
      '    <button class="dyfm-mode dyfm-mode-b" type="button" title="当前是收藏总览页时点这个：收录并逐条比对上色">\u2461 检索总览</button>',
      '  </div>',
      '  <div class="dyfm-progress"></div>',
      '  <div class="dyfm-nums">',
      '    <div class="dyfm-num"><b class="dyfm-lib">0</b><span>\u5df2\u5206\u7c7b\u5e93</span></div>',
      '    <div class="dyfm-num"><b class="dyfm-ov">0</b><span>\u603b\u89c8\u5df2\u626b</span></div>',
      '    <div class="dyfm-num dyfm-ok"><b class="dyfm-hit">0</b><span>\u5df2\u5206\u7c7b</span></div>',
      '    <div class="dyfm-num dyfm-suspect"><b class="dyfm-sus">0</b><span>\u5f85\u786e\u8ba4</span></div>',
      '    <div class="dyfm-num dyfm-todo"><b class="dyfm-miss">0</b><span>\u672a\u5206\u7c7b</span></div>',
      '  </div>',
      '  <div class="dyfm-bar"><i></i></div>',
      '  <div class="dyfm-pct">0%</div>',
      '  <label class="dyfm-row"><input type="checkbox" class="dyfm-hide-miss" /><span>\u53ea\u663e\u793a\u672a\u5206\u7c7b\uff08\u542b\u5f85\u786e\u8ba4\uff09</span></label>',
      '  <label class="dyfm-row"><input type="checkbox" class="dyfm-hide-hit" /><span>\u53ea\u663e\u793a\u5df2\u5206\u7c7b</span></label>',
      '  <label class="dyfm-row"><input type="checkbox" class="dyfm-hide-suspect" /><span>\u53ea\u663e\u793a\u5f85\u786e\u8ba4\uff08\u9ec4\u95ee\u53f7\uff09</span></label>',
      '  <label class="dyfm-row"><input type="checkbox" class="dyfm-hide-gone" /><span>\u53ea\u663e\u793a\u7591\u4f3c\u5df2\u53d6\u6d88\u6536\u85cf\uff08\u7070\u53c9\uff09</span></label>',
      '  <label class="dyfm-row dyfm-safe"><input type="checkbox" class="dyfm-manual" title="\u5f00\u542f\u540e\u4e0d\u4f1a\u81ea\u52a8\u6eda\u52a8\u3001\u4e0d\u4f1a\u81ea\u52a8\u70b9\u8fdb\u6536\u85cf\u5939" /><span>\u624b\u52a8\u6a21\u5f0f\uff08\u4e0d\u81ea\u52a8\u6eda\u52a8 / \u4e0d\u81ea\u52a8\u8fdb\u5939\uff09</span></label>',
      '  <label class="dyfm-row"><input type="checkbox" class="dyfm-deep" title="\u5173\u95ed\u589e\u91cf\u63d0\u524d\u6536\u5de5\uff0c\u6bcf\u6b21\u90fd\u6eda\u5230\u5e95\uff1b\u5b8c\u6574\u8dd1\u5b8c\u540e\u81ea\u52a8\u628a\u300c\u4e0a\u6b21\u5728\u3001\u8fd9\u6b21\u4e0d\u5728\u300d\u7684\u6761\u76ee\u6807\u4e3a\u7591\u4f3c\u5df2\u53d6\u6d88\u6536\u85cf" /><span>\u5168\u91cf\u6a21\u5f0f\uff08\u4e0d\u63d0\u524d\u6536\u5de5\uff0c\u53ef\u68c0\u6d4b\u53d6\u6d88\u6536\u85cf\uff09</span></label>',
      '  <label class="dyfm-row dyfm-api-row">API 策略 <select class="dyfm-api-strat" title="模板重放=老版；手拼参数=抄 606577 的新路线"><option value="template">模板重放（老）</option><option value="handmade">手拼参数 + 页面 fetch（新）</option></select></label>',
      '  <div class="dyfm-btns">',
      '    <button class="dyfm-btn dyfm-api" type="button" title="实验版：按上面选的策略扫全部夹；只读，不动收藏">⚡ API 实验扫描</button>',
      '    <button class="dyfm-btn dyfm-probe" type="button" title="只读：两策略各拉一页收藏夹列表，对比谁真正有效">策略对照</button>',
      '    <button class="dyfm-btn dyfm-auto" type="button" title="备用（滚动模式）：接口不可用时自动回目录逐夹收全，无需手动先返回">自动遍历（滚动）</button>',
      '    <button class="dyfm-btn dyfm-refresh" type="button">\u5237\u65b0\u89d2\u6807</button>',
      '    <button class="dyfm-btn dyfm-stop" type="button">\u505c\u6b62</button>',
      '  </div>',
      '  <div class="dyfm-btns">',
      '    <button class="dyfm-btn dyfm-export" type="button">\u5bfc\u51fa\u5907\u4efd</button>',
      '    <button class="dyfm-btn dyfm-import" type="button">\u5bfc\u5165\u5907\u4efd</button>',
      '    <button class="dyfm-btn dyfm-export-miss" type="button" title="CSV\uff1a\u6807\u9898 + \u94fe\u63a5 + \u65f6\u957f">\u5bfc\u51fa\u672a\u5206\u7c7b</button>',
      '  </div>',
      '  <div class="dyfm-btns">',
      '    <button class="dyfm-btn dyfm-diag-btn" type="button">\u590d\u5236\u8bca\u65ad</button>',
      '    <button class="dyfm-btn dyfm-clear" type="button">\u6e05\u7a7a</button>',
      '  </div>',
      '  <div class="dyfm-toast"></div>',
      '  <div class="dyfm-diag"></div>',
      '  <div class="dyfm-tip">\u4e94\u6001\uff1a\u2713\u7eff\u52fe=\u786e\u5b9a\u5df2\u5206\u7c7b(id \u7cbe\u786e/\u4f60\u786e\u8ba4)\uff1b' +
      '? \u9ec4\u95ee\u53f7=\u5f85\u786e\u8ba4(\u53ea\u9760\u5c01\u9762/\u6807\u9898\u76f8\u4f3c\uff0c\u70b9\u5f00\u6838\u5bf9)\uff1b' +
      '\u25cf \u7ea2\u70b9=\u672a\u5206\u7c7b(id \u672a\u547d\u4e2d)\uff1b' +
      '\u00d7 \u7070\u53c9=\u7591\u4f3c\u5df2\u53d6\u6d88\u6536\u85cf(\u5168\u91cf\u626b\u63cf\u5bf9\u6bd4\u51fa\u6765\u7684\uff0c\u4e0d\u7b97\u672a\u5206\u7c7b)\uff1b' +
      '! \u84dd\u56f4\u5934=\u8fd8\u6ca1\u5f00\u59cb\u6bd4\u5bf9\u3002\u70b9\u89d2\u6807\u53ef\u6539\u5224\u3002' +
      '\u2461 \u9ed8\u8ba4\u589e\u91cf\u65e9\u505c\uff1b\u52fe\u300c\u5168\u91cf\u6a21\u5f0f\u300d\u624d\u6eda\u5230\u5e95\u5e76\u68c0\u6d4b\u53d6\u6d88\u6536\u85cf\u3002</div>',
      '</div>',
    ].join('');

    document.documentElement.appendChild(panel);
    const $ = (s) => panel.querySelector(s);

    $('.dyfm-min').addEventListener('click', () => {
      state.collapsed = !state.collapsed;
      panel.classList.toggle('dyfm-collapsed', state.collapsed);
      $('.dyfm-min').textContent = state.collapsed ? '+' : '\u2013';
      saveState();
    });

    $('.dyfm-mode-a').addEventListener('click', () => runCollection('folder'));
    $('.dyfm-mode-b').addEventListener('click', () => runCollection('overview'));
    $('.dyfm-api').addEventListener('click', apiTraverse);
    $('.dyfm-probe').addEventListener('click', apiStrategyProbe);
    const stratSel = $('.dyfm-api-strat');
    stratSel.value = state.apiStrategy || 'template';
    stratSel.addEventListener('change', () => {
      state.apiStrategy = stratSel.value;
      saveState();
      toast('API 策略已切换为：' + (state.apiStrategy === 'handmade' ? '手拼参数（新）' : '模板重放（老）'));
    });
    $('.dyfm-auto').addEventListener('click', autoTraverse);
    $('.dyfm-refresh').addEventListener('click', () => { lastSig = ''; repaintAll(); toast('角标已刷新'); });
    $('.dyfm-stop').addEventListener('click', stopRunning);
    $('.dyfm-export').addEventListener('click', exportBackup);
    $('.dyfm-export-miss').addEventListener('click', exportUnclassified);
    $('.dyfm-diag-btn').addEventListener('click', copyDiagnostics);
    $('.dyfm-clear').addEventListener('click', clearAll);

    // 导入备份：用隐藏的 file input，选中后与现有数据合并
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';
    panel.appendChild(fileInput);
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) importBackup(f);
      fileInput.value = '';
    });
    $('.dyfm-import').addEventListener('click', () => fileInput.click());

    const a = $('.dyfm-hide-miss');
    const b = $('.dyfm-hide-hit');
    const c = $('.dyfm-hide-suspect');
    const g = $('.dyfm-hide-gone');
    const boxes = [['miss', a], ['hit', b], ['suspect', c], ['gone', g]];
    function syncHide(src) {
      if (src !== 'none' && ({ miss: a, hit: b, suspect: c, gone: g })[src].checked) {
        boxes.forEach(([n, el2]) => { if (n !== src) el2.checked = false; });
      }
      state.hideMode = a.checked ? 'unclassified' : (b.checked ? 'classified'
        : (c.checked ? 'suspect' : (g.checked ? 'gone' : 'none')));
      applyHide(); saveState();
    }
    a.addEventListener('change', () => syncHide('miss'));
    b.addEventListener('change', () => syncHide('hit'));
    c.addEventListener('change', () => syncHide('suspect'));
    g.addEventListener('change', () => syncHide('gone'));
    a.checked = state.hideMode === 'unclassified';
    b.checked = state.hideMode === 'classified';
    c.checked = state.hideMode === 'suspect';
    g.checked = state.hideMode === 'gone';

    const dp = $('.dyfm-deep');
    dp.checked = !!state.deepSweep;
    dp.addEventListener('change', () => {
      state.deepSweep = dp.checked;
      saveState();
      toast(state.deepSweep
        ? '全量模式已开：② 每次滚到底不提前收工，完整走完会检测「疑似已取消收藏」'
        : '全量模式已关：② 恢复增量早停（连续 60 条旧视频即收工）');
    });

    const mm = $('.dyfm-manual');
    mm.checked = !!state.manualMode;
    mm.addEventListener('change', () => {
      state.manualMode = mm.checked;
      saveState();
      toast(state.manualMode
        ? '手动模式已开：① / ② 只扫当前屏，不自动滚动、不自动进夹'
        : '手动模式已关：恢复拟人慢速自动检索');
    });
    applyHide();
  }

  function applyHide() {
    document.documentElement.classList.toggle('dyfm-hide-hit', state.hideMode === 'classified');
    document.documentElement.classList.toggle('dyfm-hide-miss', state.hideMode === 'unclassified');
    document.documentElement.classList.toggle('dyfm-hide-suspect', state.hideMode === 'suspect');
    document.documentElement.classList.toggle('dyfm-hide-gone', state.hideMode === 'gone');
  }

  function updatePanel() {
    if (!panel || !document.documentElement.contains(panel)) return;
    // v2.4.1：收录数变化后同步刷新目录卡片上的「已收 X / 共 N」角标
    try {
      document.querySelectorAll('[data-dyfm-folder]').forEach((el) => {
        const n = el.getAttribute('data-dyfm-folder');
        if (n && state.folders[n] != null) {
          paintFolderProgress({ name: n, count: state.folders[n], el });
        }
      });
    } catch (e) { /* 忽略 */ }
    const $ = (s) => panel.querySelector(s);
    const lib = Object.keys(state.items).length;
    const ovs = Object.values(state.overview);
    const ovCount = ovs.length;
    let hit = 0, sus = 0, susImg = 0, susTxt = 0, gone = 0;
    ovs.forEach((o) => {
      if (ovClassified(o)) hit++;
      else if (ovSuspect(o)) {
        sus++;
        const by = classify(o.keys || []).by;
        if (by === 'img') susImg++; else if (by === 'txt') susTxt++;
      } else if (o.goneTs) gone++;   // v2.3.0 墓碑：不算未分类，单独计数
    });
    const miss = Math.max(ovCount - hit - sus - gone, 0);
    const pct = ovCount > 0 ? Math.round((hit / ovCount) * 100) : 0;

    $('.dyfm-lib').textContent = String(lib);
    $('.dyfm-ov').textContent = String(ovCount);
    $('.dyfm-hit').textContent = String(hit);
    $('.dyfm-sus').textContent = String(sus);
    $('.dyfm-miss').textContent = String(miss);
    $('.dyfm-bar > i').style.width = pct + '%';
    $('.dyfm-pct').textContent = pct + '%';

    const target = Object.values(state.folders).reduce((a, b) => a + (Number(b) || 0), 0);
    let diag = '\u672c\u9875\u8bc6\u522b <b>' + stats.matched + '</b> \u5f20\u5c01\u9762\uff08\u94fe\u63a5 ' + stats.links +
      ' / \u56fe ' + stats.imgs + '\uff09\uff1b\u76ee\u5f55\u5361\u7247 <b>' + stats.folderCards + '</b> \u4e2a\uff1b\u8eab\u4efd\u522b\u540d id ' +
      stats.aliasKinds.id + ' / \u56fe ' + stats.aliasKinds.img + ' / \u6587 ' + stats.aliasKinds.txt;
    const folderCount = Object.keys(state.folders).length;
    const scannedCount = Object.keys(state.scannedFolders || {}).length;
    if (folderCount > 0) {
      // 各夹「共 N 作品」相加可能含跨夹重复，只能当参考上界，不能当硬性分母
      diag += '<br>\u76ee\u5f55 ' + folderCount + ' \u4e2a\u5939\uff08\u5404\u5939\u4f5c\u54c1\u6570\u5408\u8ba1 ' + target + '\uff09\uff1b\u53bb\u91cd\u540e\u5df2\u6536\u5f55 <b>' + lib + '</b> \u6761';
      // v2.3.9：已收录 / 各夹作品数合计 做成醒目对账行，漏收一眼可见，不用自己记数字。
      // 各夹作品数相加含跨夹重复，只能当参考上界：lib >= target 视为收全。
      if (target > 0) {
        const gap = target - lib;
        diag += '<br>\u6536\u5f55\u5bf9\u8d26 <b>' + lib + '/' + target + '</b>' +
          (gap <= 0
            ? ' <span class="dyfm-ok-txt">\u2713 \u5df2\u6536\u5168\uff08\u542b\u8de8\u5939\u91cd\u590d\uff09</span>'
            : ' <span class="dyfm-warn">\u26a0 \u8fd8\u5dee ' + gap + ' \u6761\uff0c\u8bf7\u91cd\u626b\u672a\u5b8c\u6210\u7684\u5939</span>');
      }
      diag += '<br>\u5df2\u626b ' + scannedCount + '/' + folderCount + ' \u4e2a\u5939';
      if (scannedCount < folderCount) {
        diag += ' <span class="dyfm-warn">\uff08\u8fd8\u6709 ' + (folderCount - scannedCount) +
          ' \u4e2a\u5939\u6ca1\u626b\uff0c\u8bf7\u70b9\u300c\u81ea\u52a8\u904d\u5386\u6536\u85cf\u5939\u300d\uff09</span>';
      }
      const doneMap = state.scannedFolders || {};
      const pending = Object.keys(state.folders).filter((n) => !doneMap[n]);
      if (pending.length) {
        const shown = pending.slice(0, 6).map((n) => String(n).replace(/[<>&"']/g, '')).join(' / ');
        diag += '<br>\u672a\u626b: ' + shown +
          (pending.length > 6 ? ' \u7b49 ' + pending.length + ' \u4e2a' : '');
      }
    }
    const okFolders = folderCount > 0 && scannedCount >= folderCount;
    const okHit = lib > 0 && hit >= lib;
    const addN = state.lastCollectAdded;
    const cmpl = isComplete();
    diag += '<br>\u5b8c\u6574\u6027: \u5939 ' + (okFolders ? '\u2713' : '\u26a0') + ' ' + scannedCount + '/' + folderCount +
      ' \u00b7 \u5df2\u5206\u7c7b\u547d\u4e2d ' + (okHit ? '\u2713' : '\u26a0') + ' ' + hit + '/' + lib +
      ' \u00b7 \u4e0a\u6b21\u8865\u6536 ' +
      (addN == null ? '\u672a\u6821\u9a8c' : addN + ' \u6761' + (addN === 0 ? ' \u2713' : ' \u26a0'));
    diag += '<br>\u5224\u5b9a\u72b6\u6001: ' + (cmpl.hardOk
      ? '<span class="dyfm-ok-txt">\u2713 \u5df2\u5f00\u542f\uff08\u7eff\u52fe/\u7ea2\u70b9/\u9ec4\u95ee\u53f7\u5df2\u751f\u6548\uff09</span>'
      : '<span class="dyfm-warn">\u26a0 \u5f85\u542f\u52a8\uff1a\u5148\u6536\u5f55\u5df2\u5206\u7c7b\u5e93\u4e0e\u603b\u89c8</span>');
    diag += '<br>\u6570\u636e\u5b8c\u6574\u5ea6: ' + (cmpl.ideal
      ? '<span class="dyfm-ok-txt">\u2713 \u7406\u60f3\uff08\u5939\u626b\u5168 + \u8865\u6536 0 \u6761\uff09</span>'
      : '<span class="dyfm-warn">\u26a0 \u53ef\u80fd\u672a\u6536\u5168\uff0c\u5efa\u8bae\u52fe\u300c\u5168\u91cf\u6a21\u5f0f\u300d\u540e\u4ece\u9876\u90e8\u590d\u6838\u5230\u5e95\uff08\u4e0d\u5f71\u54cd\u5f53\u524d\u7ed3\u8bba\uff09</span>') +
      ' \u00b7 \u5f85\u786e\u8ba4(\u9ec4\u95ee\u53f7) ' + sus + ' \u6761' +
      (sus ? '\uff08\u5c01\u9762\u76f8\u4f3c ' + susImg + ' / \u6807\u9898\u76f8\u4f3c ' + susTxt + '\uff09' : '');
    diag += '<br>\u5b58\u50a8: ' + (storageMode === 'idb'
      ? '<span class="dyfm-ok-txt">\u2713 IndexedDB\uff08\u9010\u6761\u5199\u5165\uff0c\u51e0\u5343\u6761\u4e0d\u5361\uff09</span>'
      : '<span class="dyfm-warn">\u26a0 \u65e7\u5168\u91cf\u5b58\u50a8\uff08IDB \u4e0d\u53ef\u7528\uff09</span>') +
      ' \u00b7 \u7591\u4f3c\u5df2\u53d6\u6d88\u6536\u85cf(\u7070\u53c9) ' + gone + ' \u6761' +
      (state.lastTombstoned ? '\uff08\u4e0a\u6b21\u5168\u91cf\u626b\u63cf ' + new Date(state.lastTombstoned.at).toLocaleString() + '\uff09' : '') +
      (state.deepSweep ? ' \u00b7 \u5168\u91cf\u6a21\u5f0f\u5df2\u5f00' : '');
    if (state.lastPosPct != null) {
      diag += '<br>\u4e0a\u6b21\u6536\u5230 ' + state.lastPosPct +
        '%\uff08\u63a5\u529b\u65f6\u4ece\u5f53\u524d\u4f4d\u7f6e\u7ee7\u7eed\u5373\u53ef\uff09';
    }
    $('.dyfm-diag').innerHTML = diag;

    const prog = $('.dyfm-progress');
    if (running) {
      prog.style.display = 'block';
      prog.innerHTML = '<b>' + running.label + '</b> \u00b7 \u7b2c ' + running.round + '/' + running.total +
        ' \u8f6e \u00b7 \u65b0\u589e ' + running.added + ' \u6761' +
        (running.posPct != null ? ' \u00b7 \u4f4d\u7f6e ' + running.posPct + '%' : '') +
        ' <span class="dyfm-link">\uff08\u53ef\u70b9\u300c\u505c\u6b62\u300d\uff09</span>';
    } else {
      prog.style.display = 'none';
    }
    panel.querySelector('.dyfm-mode-a').classList.toggle('dyfm-active', !!running && running.kind === 'folder');
    panel.querySelector('.dyfm-mode-b').classList.toggle('dyfm-active', !!running && running.kind === 'overview');
    panel.querySelector('.dyfm-auto').classList.toggle('dyfm-active', !!running && running.kind === 'traverse');
    if (panel.querySelector('.dyfm-api')) panel.querySelector('.dyfm-api').classList.toggle('dyfm-active', !!running && running.kind === 'api');
  }

  /* ------------------------------------------------------------------ *
   * 导出 / 诊断 / 清空
   * ------------------------------------------------------------------ */
  function buildBackupPayload() {
    return {
      app: 'douyin-fav-marker',
      version: 3,   // v3：总览记录多一个 goneTs 字段；导入端兼容 v2（无该字段照常读）
      exportedAt: new Date().toISOString(),
      classifiedCount: Object.keys(state.items).length,
      overviewCount: Object.keys(state.overview).length,
      folders: state.folders,
      classified: Object.values(state.items).map((r) => ({
        title: r.title, folder: r.folder, keys: r.keys, img: r.img, ts: r.ts, duration: r.duration || '',
      })),
      overview: Object.values(state.overview).map((r) => ({
        title: r.title, keys: r.keys, ts: r.ts, duration: r.duration || '',
        goneTs: r.goneTs || 0,
      })),
      manual: state.manual,
      lastSweepComplete: !!state.lastSweepComplete,
      diagnostics: { url: location.href, stats: stats },
    };
  }
  function exportBackup() {
    download(JSON.stringify(buildBackupPayload(), null, 2), 'douyin-fav-classified-' + stamp() + '.json', 'application/json');
    toast('已导出备份（含已分类库、总览库与页面诊断）');
  }

  /** 导入备份：与现有数据**合并**（不覆盖），同一条视频按别名对齐后去重 */
  async function importBackup(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || data.app !== 'douyin-fav-marker') {
        alert('这不是本扩展导出的备份（缺少 app 标记），已取消导入。');
        return;
      }
      let addC = 0;
      let addO = 0;

      (Array.isArray(data.classified) ? data.classified : []).forEach((r) => {
        const keys = (r.keys || []).filter((k) => typeof k === 'string' && k);
        if (!keys.length) return;
        // P1 修复（2026-12-03 审查：导入路径没沿用强 ID 规则，两个不同
        // 视频的同款标题指纹被并成一条）：强 ID 优先；弱别名只有当候选记录
        // 没有冲突的强 ID 时才允许合并——与 addClassified 同一口径。
        let primary = null;
        const strong = keys.find((k) => /^id:\d{16,20}$/.test(k)) || null;
        if (strong && state.alias[strong]) primary = state.alias[strong];
        if (!primary) {
          for (const k of keys) {
            if (!/^(img|txt):/.test(k)) continue;
            const cand = state.alias[k];
            if (!cand || !state.items[cand]) continue;
            const candIds = (state.items[cand].keys || []).filter((kk) => /^id:\d{16,20}$/.test(kk));
            if (strong) { if (candIds.includes(strong)) { primary = cand; break; } }
            else if (!candIds.length) { primary = cand; break; }
          }
        }
        if (!primary) primary = strong || keys[0];
        const isNew = !state.items[primary];
        const rec = state.items[primary] || {
          keys: [], title: r.title || '', img: r.img || '',
          ts: r.ts || Date.now(), folder: r.folder || '', duration: r.duration || '',
        };
        let mutated = isNew;
        keys.forEach((k) => {
          if (!rec.keys.includes(k)) { rec.keys.push(k); mutated = true; }
          if (!state.alias[k]) state.alias[k] = primary;
        });
        if (r.title && !rec.title) { rec.title = r.title; mutated = true; }
        if (r.img && !rec.img) { rec.img = r.img; mutated = true; }
        if (r.folder && !rec.folder) { rec.folder = r.folder; mutated = true; }
        if (r.folder) { rec.folders = rec.folders || {}; if (!rec.folders[r.folder]) { rec.folders[r.folder] = 1; mutated = true; } }
        if (r.duration && !rec.duration) { rec.duration = r.duration; mutated = true; }
        state.items[primary] = rec;
        if (mutated) persistRecord('items', primary);
        if (isNew) addC++;
      });

      (Array.isArray(data.overview) ? data.overview : []).forEach((r) => {
        const keys = (r.keys || []).filter((k) => typeof k === 'string' && k);
        if (!keys.length) return;
        // P1 修复：与上面已分类库同口径——强 ID 优先，弱别名不得桥接冲突 ID
        let primary = null;
        const strong = keys.find((k) => /^id:\d{16,20}$/.test(k)) || null;
        if (strong && state.ovAlias[strong]) primary = state.ovAlias[strong];
        if (!primary) {
          for (const k of keys) {
            if (!/^(img|txt):/.test(k)) continue;
            const cand = state.ovAlias[k];
            if (!cand || !state.overview[cand]) continue;
            const candIds = (state.overview[cand].keys || []).filter((kk) => /^id:\d{16,20}$/.test(kk));
            if (strong) { if (candIds.includes(strong)) { primary = cand; break; } }
            else if (!candIds.length) { primary = cand; break; }
          }
        }
        if (!primary) primary = strong || keys[0];
        const isNew = !state.overview[primary];
        const rec = state.overview[primary] || {
          keys: [], title: r.title || '', ts: r.ts || Date.now(), duration: r.duration || '',
        };
        let mutated = isNew;
        keys.forEach((k) => {
          if (!rec.keys.includes(k)) { rec.keys.push(k); mutated = true; }
          if (!state.ovAlias[k]) state.ovAlias[k] = primary;
        });
        if (r.title && !rec.title) { rec.title = r.title; mutated = true; }
        if (r.duration && !rec.duration) { rec.duration = r.duration; mutated = true; }
        if (r.goneTs && !rec.goneTs) { rec.goneTs = Number(r.goneTs) || Date.now(); mutated = true; }  // v3 墓碑
        state.overview[primary] = rec;
        if (mutated) persistRecord('ov', primary);
        if (isNew) addO++;
      });

      if (data.manual && typeof data.manual === 'object') {
        Object.keys(data.manual).forEach((k) => {
          if (state.manual[k] == null) state.manual[k] = data.manual[k];
        });
      }
      if (data.folders && typeof data.folders === 'object') {
        Object.keys(data.folders).forEach((n) => {
          const v = Number(data.folders[n]) || 0;
          if (!state.folders[n] || state.folders[n] < v) state.folders[n] = v;
        });
      }

      dedupeState();
      saveStateNow();
      lastSig = '';
      repaintAll();
      toast('导入完成：新增已分类 ' + addC + ' 条、总览 ' + addO + ' 条；合计 ' +
        Object.keys(state.items).length + ' / ' + Object.keys(state.overview).length);
    } catch (e) {
      alert('导入失败：' + (e && e.message ? e.message : '文件无法解析'));
    }
  }

  /** 导出未分类清单：CSV（带 BOM，Excel 双击打开不乱码）
   *  防误判：待确认(suspect)不混入未分类；数据没收全时拒绝导出并说明原因。 */
  function exportUnclassified() {
    const cmpl = isComplete();
    if (!cmpl.hardOk) {
      alert('还不能导出：已分类库或总览库是空的。\n\n请先点 ① 收已分类、② 收总览。');
      return;
    }
    // 软提示：数据未理想时不强制拒绝，但明确告知风险，让用户自己决定
    if (!cmpl.ideal) {
      const why = [];
      if (!cmpl.foldersOk) why.push('收藏夹未扫全 ' + cmpl.scanned + '/' + cmpl.folders);
      if (!cmpl.addOk) why.push('总览未复核到「补收 0 条」');
      if (why.length && !confirm('提醒：' + why.join('、') + '，未分类清单可能包含误判。\n\n仍要导出吗？')) return;
    }
    const rows = [];
    let i = 0, skipped = 0, goneSkipped = 0;
    Object.keys(state.overview).forEach((p) => {
      const o = state.overview[p];
      if (!o || ovClassified(o)) return;
      if (ovSuspect(o)) { skipped++; return; }  // 待确认项单独在面板看，不进未分类清单
      if (o.goneTs) { goneSkipped++; return; }  // v2.3.0 墓碑（疑似已取消收藏）不进清单
      const keys = o.keys || [];
      let id = '';
      for (const k of keys) {
        if (k.indexOf('id:') === 0 && /^\d{16,20}$/.test(k.slice(3))) { id = k.slice(3); break; }
      }
      rows.push([
        String(++i),
        o.title || '',
        id ? 'https://www.douyin.com/video/' + id : '',
        o.duration || '',
        '',
      ]);
    });
    if (!rows.length) { toast('当前没有未分类视频可导出'); return; }
    const head = ['序号', '标题', '链接', '时长', '备注（想归到哪个夹）'];
    const esc = (c) => '"' + String(c).replace(/"/g, '""') + '"';
    const csv = '\ufeff' + [head].concat(rows).map((r) => r.map(esc).join(',')).join('\r\n');
    download(csv, 'dyfm-unclassified-' + stamp() + '.csv', 'text/csv');
    toast('已导出 ' + rows.length + ' 条未分类视频' +
      (skipped ? '（另 ' + skipped + ' 条待确认未计入）' : '') +
      (goneSkipped ? '（' + goneSkipped + ' 条疑似已取消收藏未计入）' : '') + '（CSV）');
  }

  /** P2：诊断文本脱敏——敏感参数值一律替换为 名字(长度n)，不泄露会话凭证 */
  function maskTpl(q) {
    return String(q).split('&').map((kv) => {
      const i = kv.indexOf('=');
      const k = i < 0 ? kv : kv.slice(0, i);
      if (/msToken|webid|fp|uifid|ttwid|passport|sid|_Signature|a_bogus|X-Bogus|verifyFingerprint/i.test(k)) {
        return k + '=***(len' + (i < 0 ? 0 : kv.length - i - 1) + ')';
      }
      return kv.slice(0, 40);
    }).join('&').slice(0, 300);
  }

  function copyDiagnostics() {
    findCards();
    const fSamples = folderSamples();
    const tv = state.traverse;
    const text = [
      '=== douyin-fav-marker 页面诊断 ===',
      'URL: ' + location.href,
      '时间: ' + new Date().toLocaleString(),
      '视频链接: ' + stats.links + ' / 封面图: ' + stats.imgs + ' / 识别卡片: ' + stats.matched,
      '身份别名: ' + JSON.stringify(stats.aliasKinds) + ' (主身份: ' + JSON.stringify(stats.src) + ')',
      '已分类库: ' + Object.keys(state.items).length + ' / 总览库: ' + Object.keys(state.overview).length,
      '登记的收藏夹: ' + JSON.stringify(state.folders),
      '目录卡片(当前页): ' + stats.folderCards + ' / 已扫夹: ' +
        Object.keys(state.scannedFolders || {}).length + '/' + Object.keys(state.folders).length,
      '遍历进度: ' + (tv && tv.active ? (tv.index + 1) + '/' + tv.names.length : '未运行'),
      '上次检索结束原因: ' + (state.lastStopReason || '无'),
      '完整性: 已扫夹 ' + Object.keys(state.scannedFolders || {}).length + '/' +
        Object.keys(state.folders).length + ' / 上次总览补收 ' +
        (state.lastCollectAdded == null ? '未校验' : state.lastCollectAdded + ' 条') +
        ' / 判定闸门 ' + (isComplete().hardOk ? '开启(红绿生效)' : '待启动') +
        (state.auditRevoked && state.auditRevoked.length
          ? '\n对账撤销: ' + state.auditRevoked.join('、') + '（完成标记虚标已被 v2.4.5 自愈撤销）' : ''),
      'v' + SCRIPT_VERSION + ': 存储=' + storageMode + ' / 全量模式=' + (state.deepSweep ? '开' : '关') +
        ' / 上次全量到底=' + (state.lastSweepComplete ? '是' : '否') +
        ' / 墓碑=' + Object.values(state.overview).filter((o) => o.goneTs).length + ' 条',
      // v2.5.4：API 扫描线索固化（模板嗅探状态 + 页面真实请求参数 + 上次扫描结果）
      // P2 修复（2026-12-03 审查）：模板原文含 msToken/webid 等会话凭证，
      // 复制诊断前一律打码，只保留参数名与长度。
      'API模板嗅探: list=' + (apiTpl.list ? '有(' + maskTpl(apiTpl.list) + ')' : '未嗅到') +
        ' / video=' + (apiTpl.video ? '有' : '未嗅到'),
      'API上次结果: ' + (state.lastApiDiag
        ? new Date(state.lastApiDiag.ts).toLocaleString() + ' [策略=' + (state.lastApiDiag.strategy || 'template') + '] ' +
          (state.lastApiDiag.ok
            ? '成功 ' + state.lastApiDiag.folders + ' 夹/入库 ' + state.lastApiDiag.added + ' 条'
            : '失败：' + state.lastApiDiag.err +
              '（当时模板: list=' + (state.lastApiDiag.hadTpl && state.lastApiDiag.hadTpl.list ? '有' : '无') +
              '，断点=' + (state.lastApiDiag.resume || '无') + '）')
        : '未运行过'),
      // v2.5.5：页面上应答过的桥版本计数——出现 legacy 或两个版本 = 多实例抢答实锤
      '桥版本: ' + (Object.keys(bridgeBvs).length
        ? Object.keys(bridgeBvs).map((k) => k + '×' + bridgeBvs[k]).join(' + ')
        : '无应答') + ' / 上次应答桥: ' + (lastRespBv || '无'),
      '页面自发请求解析(v2.5.7对照): ' + (state.selfResp && state.selfResp.list
        ? new Date(state.selfResp.list.ts).toLocaleTimeString() + ' rows=' + (state.selfResp.list.rows || 0) +
          ' sc=' + state.selfResp.list.sc + (state.selfResp.list.empty ? ' 空壳 字段[' + state.selfResp.list.keys + ']' : '')
        : '未截到'),
      'SSR挖掘(v2.5.9): ' + (state.ssrProbe
        ? new Date(state.ssrProbe.ts).toLocaleTimeString() + ' found=' + state.ssrProbe.found +
          ' path=' + state.ssrProbe.path + ' 数组=' + state.ssrProbe.arrLen + ' 解析=' + state.ssrProbe.rows
        : '未挖掘'),
      // v2.6.0：策略 A/B 对照结果与断点
      '当前API策略: ' + (state.apiStrategy || 'template'),
      'API断点: ' + (state.apiResume
        ? '剩 ' + (state.apiResume.pending || []).length + ' 夹 / 游标 ' +
          JSON.stringify(state.apiResume.cursors || {})
        : '无'),
      '策略对照(v2.6.0): ' + (state.apiAb
        ? new Date(state.apiAb.ts).toLocaleTimeString() + ' ' +
          ['template', 'handmade'].map((k) => {
            const r = state.apiAb.results && state.apiAb.results[k];
            if (!r) return k + '=无';
            if (r.err) return k + '=异常:' + r.err;
            return k + '=rows' + r.rows + '/sc' + r.sc + '/http' + r.status +
              '/' + r.via + (r.bad ? '/bad:' + r.bad : '') +
              '\n    keys=' + r.keys + '\n    preview=' + r.preview;
          }).join(' | ')
        : '未运行（点「策略对照」）'),
      '',
      '--- 前 3 张卡片样本 ---',
      ...stats.samples.map((s, i) => [
        '#' + (i + 1) + ' tag=' + s.tag + ' class=' + s.cls,
        '   keys=' + JSON.stringify(s.keys),
        '   title=' + s.title,
        '   img=' + s.img,
        '   html=' + s.html,
      ].join('\n')),
      '',
      '--- 收藏夹目录卡片样本（校准自动遍历的点击目标）---',
      ...(fSamples.length ? fSamples.map((f, i) => [
        '#' + (i + 1) + ' name=' + f.name + ' count=' + f.count + ' tag=' + f.tag + ' class=' + f.cls,
        '   links=' + JSON.stringify(f.links),
        '   html=' + f.html,
      ].join('\n')) : [
        '（当前页没有目录卡片，可能不在「收藏 > 收藏夹」列表页）',
        '--- 页面上非视频链接样本（降级信息）---',
        ...Array.from(document.querySelectorAll('a[href]:not([href*="/video/"]):not([href*="/note/"])'))
          .slice(0, 10).map((a) => '   ' + a.getAttribute('href')),
      ]),
      '',
      '把这段文本发给助手即可按真实结构精修识别规则。',
    ].join('\n');
    copyText(text);
    download(text, 'dyfm-diagnostics-' + stamp() + '.txt', 'text/plain');
    toast('诊断已复制并下载；识别数为 0 时把它发我，我按真实结构精修');
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      } else fallbackCopy(text);
    } catch (e) { fallbackCopy(text); }
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.documentElement.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    } catch (e) { /* 忽略 */ }
  }

  async function download(content, name, type) {
    const blob = new Blob([content], { type: type + ';charset=utf-8' });

    // 优先用系统「另存为」对话框：扩展本身无权指定目录，但用户可以在对话框里自己选
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: name,
          types: type === 'application/json'
            ? [{ description: 'JSON', accept: { 'application/json': ['.json'] } }]
            : type === 'text/csv'
              ? [{ description: 'CSV', accept: { 'text/csv': ['.csv'] } }]
              : [{ description: '文本', accept: { 'text/plain': ['.txt'] } }],
        });
        const w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        toast('已保存到你刚才选择的位置');
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('已取消保存'); return; }
        console.warn('[dyfm] 另存为失败，回退到默认下载', e);
      }
    }

    // 兜底：普通下载，走浏览器默认下载目录
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.documentElement.appendChild(a);
    a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function stamp() {
    return new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  }

  function clearAll() {
    const ok = confirm(
      '确定清空全部本地数据吗？\n\n' +
      '会清掉：已分类库 ' + Object.keys(state.items).length + ' 条、总览库 ' + Object.keys(state.overview).length +
      ' 条、手动纠正记录和收藏夹登记。\n' +
      '不会动抖音里的收藏和收藏夹。\n' +
      'v2.4.3：点「确定」后会先自动导出一份备份到浏览器下载目录，再执行清空。'
    );
    if (!ok) return;
    // v2.4.3 防误删（借鉴 MyLike「关键操作自动备份」）：清空前强制落一份完整备份。
    // 走静默下载（不弹另存为），失败也要继续清——用户已确认过，不能拿备份卡住主流程。
    try {
      const blob = new Blob([JSON.stringify(buildBackupPayload(), null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'dyfm-auto-backup-' + stamp() + '.json';
      document.documentElement.appendChild(a);
      a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);
    } catch (e) { console.warn('[dyfm] 清空前自动备份失败（不影响清空）', e); }
    const keepDeep = state.deepSweep;
    state = {
      version: storageMode === 'idb' ? 3 : 2, alias: {}, items: {}, overview: {}, ovAlias: {}, manual: {},
      folders: {}, scannedFolders: {}, folderScanVersion: FOLDER_SCAN_VERSION,
      traverse: null, lastCollectAdded: null,
      lastSweepComplete: false, lastOverviewFull: false, lastTombstoned: null,
      migrationV2Done: storageMode === 'idb',
      hideMode: 'none', manualMode: state.manualMode, deepSweep: keepDeep,
      collapsed: state.collapsed, updated: 0,
    };
    if (storageMode === 'idb' && db) {
      // IDB 清空 + misc 落盘；旧版全量 blob 一并清掉，避免下次误迁移回数据
      Promise.all([idbClear(OS_ITEMS), idbClear(OS_OVERVIEW)]).catch(() => {}).then(() => {
        try { chrome.storage.local.remove([STORE_KEY, OLD_STORE_KEY]); } catch (e) { /* 忽略 */ }
      });
    }
    saveState();
    lastSig = '';
    repaintAll();
    toast('已清空本地数据');
  }

  /* ------------------------------------------------------------------ *
   * 启动
   * ------------------------------------------------------------------ */
  function ownMutation(rec) {
    const nodes = [];
    if (rec.addedNodes) rec.addedNodes.forEach((n) => nodes.push(n));
    if (rec.removedNodes) rec.removedNodes.forEach((n) => nodes.push(n));
    if (rec.type === 'attributes') nodes.push(rec.target);
    if (!nodes.length) return false;
    return nodes.every((n) => n && n.nodeType === 1 && (
      n.classList.contains('dyfm-badge') || n.classList.contains('dyfm-folder-progress') ||
      n.classList.contains('dyfm-panel') || n.closest('.dyfm-panel')
    ));
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => { scan(null); }, SCAN_DEBOUNCE_MS);
  }

  /** v2.4.5 完成标记自愈：任何路径标了"已扫完"但过不了对账的，启动时撤销。
   *  （2026-11-25 实测出现 15/15 全完成但仅 181/949 条的假标记，闸门没拦住 ⇒ 加兜底） */
  function auditScanMarks() {
    let revoked = [];
    Object.keys(state.scannedFolders || {}).forEach((n) => {
      const expected = Number((state.folders || {})[n]) || 0;
      if (!expected) return;
      const got = Object.values(state.items || {}).filter((r) => inFolder(r, n)).length;
      if (got < Math.ceil(expected * FOLDER_MATCH_RATIO)) {
        delete state.scannedFolders[n];
        revoked.push(n + '(' + got + '/' + expected + ')');
      }
    });
    if (revoked.length) {
      saveStateNow();
      state.auditRevoked = revoked;
      console.warn('[dyfm] 对账不足，撤销假完成标记：', revoked.join('、'));
    }
  }

  async function init() {
    await loadState();
    auditScanMarks();
    // 预热 API 桥：向 MAIN world 桥打招呼，让它回 ready
    try { window.postMessage({ __dyfm: 1, type: 'ping' }, '*'); } catch (e) {}
    buildPanel();
    applyHide();
    detectFolders();
    scan(null);

    // 整页导航续扫：刷新后自动接着上一个夹继续，用户无需再点按钮
    if (state.traverse && state.traverse.active) {
      setTimeout(() => { if (!running) autoTraverse(true); }, 2000);
    }

    const mo = new MutationObserver((recs) => {
      if (recs.every(ownMutation)) return;
      if (location.href !== lastUrl) {
        const from = pageKey(lastUrl);
        const to = pageKey(location.href);
        lastUrl = location.href;
        lastSig = '';
        // 只有真的换了板块才停；抖音滚动时改 query 参数属于正常，不该中断检索
        if (from !== to && running) {
          running.stop = true;
          toast('检测到页面板块切换，检索已停止');
        }
        detectFolders();
      }
      scheduleScan();
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });

    setInterval(() => {
      if (!panel || !document.documentElement.contains(panel)) {
        buildPanel(); applyHide();
      }
      if (location.href !== lastUrl) { lastUrl = location.href; lastSig = ''; detectFolders(); }
      scan(null);
    }, FALLBACK_MS);

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        // idb 模式：misc 变了 => 同步小映射，并从 IDB 重拉两个记录表；
        // storage 模式：维持旧行为，比对全量 blob。
        const key = storageMode === 'idb' ? MISC_KEY : STORE_KEY;
        if (!changes[key]) return;
        const v = changes[key].newValue;
        if (!v || v.updated === state.updated) return;
        const keepA = storageMode === 'idb' ? state.items : null;
        const keepB = storageMode === 'idb' ? state.overview : null;
        state = Object.assign(state, v);
        if (storageMode === 'idb') {
          state.items = keepA; state.overview = keepB;
          Promise.all([idbGetAll(OS_ITEMS), idbGetAll(OS_OVERVIEW)])
            .then(([ra, rb]) => {
              state.items = {}; state.overview = {};
              ra.forEach((r) => { if (r && r.primary) state.items[r.primary] = r; });
              rb.forEach((r) => { if (r && r.primary) state.overview[r.primary] = r; });
              applyHide(); lastSig = ''; repaintAll();
            })
            .catch(() => { applyHide(); lastSig = ''; repaintAll(); });
          return;
        }
        applyHide();
        lastSig = '';
        repaintAll();
      });
    } catch (e) { /* 忽略 */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
