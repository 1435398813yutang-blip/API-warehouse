/* ============ 本地存储 ============ */
const KEY_SITES = "axc_sites_v1";
const KEY_SETTINGS = "axc_settings_v1";
const KEY_PRICES = "axc_prices_v1";
const KEY_READ_NOTICES = "axc_read_notices_v1";
const KEY_CUSTOM_RATIOS = "axc_custom_ratios_v1"; 
const KEY_REGISTRY_CACHE = "axc_registry_cache_v1";
let REGISTRY = { notice: [], contact: [], presetGroups: [], presetTags: [], sites: [] };

function defaultSettings() {
  return {
    theme: "morandi", 
    wallpaper: { type: "none", value: "", opacity: 0.82, blur: 0 },
    textMode: "auto", 
    customTextColor: "#2d2b28", 
    appName: "藏山", proxyUrl: "", 
    groups: ["付费站", "公益站", "有签到", "限制签到", "生图站"],
    tags: ["试吃", "无试吃", "试吃不确定", "需邀请码", "关闭注册", "生图", "视频", "音频", "抗截断", "常用"],
    sortMode: "custom", collapsedGroups: [], filterCollapsed: true, regFilterCollapsed: true, modelFilterCollapsed: true
  };
}

const store = {
  getSites() { try { return JSON.parse(localStorage.getItem(KEY_SITES) || "[]"); } catch { return []; } },
  saveSites(sites) { localStorage.setItem(KEY_SITES, JSON.stringify(sites)); },
  getSettings() { try { const s = JSON.parse(localStorage.getItem(KEY_SETTINGS) || "null"); return s ? Object.assign(defaultSettings(), s) : defaultSettings(); } catch { return defaultSettings(); } },
  saveSettings(s) { localStorage.setItem(KEY_SETTINGS, JSON.stringify(s)); },
  getPrices() { try { return JSON.parse(localStorage.getItem(KEY_PRICES) || "[]"); } catch { return []; } },
  savePrices(prices) { localStorage.setItem(KEY_PRICES, JSON.stringify(prices)); },
  getReadNotices() { try { return JSON.parse(localStorage.getItem(KEY_READ_NOTICES) || "[]"); } catch { return []; } },
  saveReadNotices(ids) { localStorage.setItem(KEY_READ_NOTICES, JSON.stringify(ids)); },
  getCustomRatios() { try { return JSON.parse(localStorage.getItem(KEY_CUSTOM_RATIOS) || "{}"); } catch { return {}; } },
  saveCustomRatios(r) { localStorage.setItem(KEY_CUSTOM_RATIOS, JSON.stringify(r)); },
  getRegistryCache() { try { return JSON.parse(localStorage.getItem(KEY_REGISTRY_CACHE) || "null"); } catch { return null; } },
  saveRegistryCache(r) { localStorage.setItem(KEY_REGISTRY_CACHE, JSON.stringify(r)); }
};

const state = {
  sites: [], settings: defaultSettings(), modelPrices: [], currentTab: "warehouse",
  filterGroup: "all", filterTags: [], search: "", modelSearch: "",
  providerFilter: [], priceTypeFilter: [], siteFilter: [], onlyStarred: false,
  regFilterGroup: "all", regFilterTags: [], regCollapsed: [],
  selectedMyIds: new Set(), selectedRegIds: new Set(),
  fetchDrawerGroup: "all", fetchDrawerSelectedIds: new Set(),
  customGroupRatios: {} 
};

let currentSettingsTemp = null;
const APP_VERSION = "v1.2.3";

function uid() { return "s_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function todayStr() { const d = new Date(); const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function linkify(text) {
  if (!text) return "";
  const urlRe = /(https?:\/\/[a-zA-Z0-9\-\._~:\/\?#\[\]@!$&'()*+,;=%]+)/g;
  let result = ""; let lastIndex = 0; let m;
  while ((m = urlRe.exec(text)) !== null) {
    result += esc(text.slice(lastIndex, m.index));
    let url = m[1]; let trailing = "";
    while (/[.,;:!?)]$/.test(url)) {
      if (/[.,;:!?]$/.test(url) || (url.endsWith(")") && !url.includes("("))) { trailing = url.slice(-1) + trailing; url = url.slice(0, -1); } else break;
    }
    result += `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`; result += esc(trailing);
    lastIndex = m.index + m[1].length;
  }
  result += esc(text.slice(lastIndex)); return result;
}

window.copyText = (text) => {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast("已复制")).catch(() => fallbackCopy(text));
  } else { fallbackCopy(text); }
};
function fallbackCopy(text) { 
  const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); 
  try { document.execCommand("copy"); toast("已复制"); } catch { toast("复制失败"); } 
  document.body.removeChild(ta); 
}

async function init() {
  state.settings = store.getSettings(); 
  state.sites = store.getSites(); 
  state.modelPrices = store.getPrices();
  state.customGroupRatios = store.getCustomRatios(); 
  
  const cachedReg = store.getRegistryCache();
  if (cachedReg) {
    REGISTRY = cachedReg;
  }

  if (REGISTRY.contact && !Array.isArray(REGISTRY.contact)) {
    const newContact = [];
    if (REGISTRY.contact.email) newContact.push({ label: '邮箱', value: REGISTRY.contact.email });
    if (REGISTRY.contact.qq) newContact.push({ label: 'QQ', value: REGISTRY.contact.qq });
    REGISTRY.contact = newContact;
  }
  if (!Array.isArray(REGISTRY.contact)) REGISTRY.contact = [];

  const today = todayStr(); let changed = false;
  state.sites.forEach(s => { if (s.todayCheckedIn && s.lastCheckinDate !== today) { s.todayCheckedIn = false; changed = true; } });
  if (changed) store.saveSites(state.sites);

  applyTheme(); applyWallpaper();
  renderGroupFilter(); renderTagFilter(); renderList(); renderRegistry(); renderModelList();
  updateFilterUI(); updateRegFilterUI(); updateModelFilterUI(); bindEvents();
  updateNoticeBadge();

  fetchLatestRegistry(false);
  setTimeout(checkAppUpdate, 2000);
}

async function checkAppUpdate(isManual = false) {
  try {
    let repoOwner = 'moonlight-72'; 
    let repoName = 'API-warehouse';
    
    const overrideUrl = localStorage.getItem('axc_registry_override');
    if (overrideUrl) {
      try {
        const u = new URL(overrideUrl);
        const hostParts = u.hostname.split('.');
        if (hostParts.length >= 3 && hostParts[1] === 'github') repoOwner = hostParts[0]; 
        const pathParts = u.pathname.split('/').filter(Boolean);
        if (pathParts.length > 0) repoName = pathParts[0]; 
      } catch (e) {}
    }

    const res = await fetch(`https://api.github.com/repos/${repoOwner}/${repoName}/releases/latest`);
    if (!res.ok) {
      if (isManual) toast("当前暂无线上发行版或网络异常");
      return;
    }
    const data = await res.json();
    const latestVersion = data.tag_name; 
    
    if (latestVersion !== APP_VERSION) {
      const downloadUrl = data.assets[0].browser_download_url; 
      showUpdateDialog(latestVersion, downloadUrl);
    } else {
      if (isManual) toast("当前已是最新版本");
    }
  } catch (e) {
    if (isManual) toast("检查更新出错");
  }
}

function showUpdateDialog(newVer, downloadUrl) {
  showModal(`
    <h3>发现新版本 ${newVer}</h3>
    <div style="font-size:14px; margin-bottom:20px; line-height:1.6;">
      修复了已知问题并优化了体验，建议立即更新。
    </div>
    <div class="btn-row">
      <button class="btn" onclick="closeModal()">稍后</button>
      <button class="btn primary" onclick="window.open('${downloadUrl}', '_system'); closeModal();">立即更新</button>
    </div>
  `);
}

async function fetchLatestRegistry(showPopup = true) {
  try {
    let registryUrl = 'https://moonlight-72.github.io/API-warehouse/registry.json'; 
    const overrideUrl = localStorage.getItem('axc_registry_override');
    if (overrideUrl) registryUrl = overrideUrl;
    
    let res = await fetch(registryUrl + '?_=' + Date.now(), { cache: 'no-store' }).catch(() => null);
    if (!res || !res.ok) return; 
    
    const newRegistry = await res.json();
    
    if (newRegistry.contact && !Array.isArray(newRegistry.contact)) {
      const newContact = [];
      if (newRegistry.contact.email) newContact.push({ label: '邮箱', value: newRegistry.contact.email });
      if (newRegistry.contact.qq) newContact.push({ label: 'QQ', value: newRegistry.contact.qq });
      newRegistry.contact = newContact;
    }
    if (!Array.isArray(newRegistry.contact)) newRegistry.contact = [];

    const oldStr = JSON.stringify(REGISTRY);
    const newStr = JSON.stringify(newRegistry);
    
    if (oldStr !== newStr) {
      REGISTRY = newRegistry;
      store.saveRegistryCache(REGISTRY);
      renderRegistry();
      updateNoticeBadge();
      if (showPopup) showNewNoticesPopup();
    }
  } catch (e) {}
}

function showNewNoticesPopup() {
  const readList = store.getReadNotices();
  let notices = (REGISTRY.notice || []).map((n, i) => ({ ...n, originalIndex: i }));
  let unreadNotices = notices.filter(n => !readList.includes(n.date + "_" + n.title));
  if (unreadNotices.length === 0) return;

  unreadNotices.sort((a, b) => {
    const pinA = a.isPinned ? 1 : 0;
    const pinB = b.isPinned ? 1 : 0;
    if (pinA !== pinB) return pinB - pinA;
    const dateComp = (b.date || "").localeCompare(a.date || "");
    if (dateComp !== 0) return dateComp;
    return b.originalIndex - a.originalIndex;
  });

  let html = `<h3>📢 新公告提醒</h3>`;
  html += `<div style="max-height: 60vh; overflow-y: auto; padding-right: 4px; margin-bottom: 16px;">`;
  
  unreadNotices.forEach(n => {
    const pinHtml = n.isPinned ? '<span style="background:var(--danger);color:#fff;font-size:10px;padding:2px 4px;border-radius:4px;margin-right:6px;">置顶</span>' : '';
    html += `
      <div class="notice-card expanded" style="margin-bottom:12px;">
        <div class="notice-header">
          <div class="left-part">${pinHtml}<span class="notice-title">${esc(n.title)}</span></div>
          <div style="display:flex; align-items:center; gap:8px;"><span class="notice-date">${esc(n.date)}</span></div>
        </div>
        <div class="notice-content" style="display:block;">${linkify(n.content)}</div>
      </div>
    `;
  });
  
  html += `</div>`;
  html += `<div class="btn-row" style="margin-top: 0;"><button class="btn primary" id="btnAckNotices">我知道了</button></div>`;

  showModal(html);
  document.getElementById("btnAckNotices").onclick = () => {
    let currentReadList = store.getReadNotices();
    unreadNotices.forEach(n => {
      const id = n.date + "_" + n.title;
      if (!currentReadList.includes(id)) currentReadList.push(id);
    });
    store.saveReadNotices(currentReadList);
    updateNoticeBadge();
    closeModal();
  };
}

function updateNoticeBadge() {
  const readList = store.getReadNotices(); let unreadCount = 0;
  (REGISTRY.notice || []).forEach(n => { if (!readList.includes(n.date + "_" + n.title)) unreadCount++; });
  const badge = document.getElementById("noticeBadge");
  if (badge) { if (unreadCount > 0) { badge.textContent = unreadCount; badge.style.display = "inline-block"; } else { badge.style.display = "none"; } }
}

function applyTheme() { document.documentElement.setAttribute("data-theme", state.settings.theme === "mono" ? "mono" : "morandi"); }

function applyWallpaper() {
  const w = state.settings.wallpaper || { type: "none", value: "", opacity: 0.82, blur: 0 };
  const el = document.getElementById("wallpaper");
  const blurVal = w.blur || 0;
  el.style.filter = blurVal > 0 ? `blur(${blurVal}px)` : "none";
  el.style.transform = blurVal > 0 ? `scale(${1 + blurVal / 100})` : "scale(1)";

  let css = "transparent";
  if (w.type === "color" && w.value) css = w.value;
  else if (w.type === "image" && w.value) css = `url("${w.value}") center/cover no-repeat`;
  el.style.background = css;
  
  document.documentElement.style.setProperty("--card-opacity", String(w.opacity || 0.82));
  const textMode = state.settings.textMode || "auto";
  let finalMode = textMode;

  if (textMode === "auto") {
    if (w.type === "color" && w.value && /^#[0-9a-fA-F]{6}$/.test(w.value)) {
      const hex = w.value.replace('#', '');
      const r = parseInt(hex.substr(0, 2), 16);
      const g = parseInt(hex.substr(2, 2), 16);
      const b = parseInt(hex.substr(4, 2), 16);
      const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
      finalMode = yiq < 128 ? "light" : "dark";
    } else { finalMode = "dark"; }
  }
  
  document.documentElement.setAttribute("data-text-mode", finalMode);
  if (finalMode === "custom") document.documentElement.style.setProperty("--custom-text-color", state.settings.customTextColor || "#2d2b28");

  const name = state.settings.appName || "藏山";
  document.getElementById("appName").textContent = name; document.title = name;
}

window.switchTab = (tab) => {
  state.currentTab = tab;
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
  document.getElementById(`page-${tab}`).classList.add("active");
  document.querySelector(`.nav-item[data-tab="${tab}"]`).classList.add("active");
  document.getElementById("searchBar").classList.remove("show");
  if (tab === "warehouse") document.getElementById("btnAdd").style.display = "flex";
  else document.getElementById("btnAdd").style.display = "none";
};

function updateFilterUI() { const c = document.getElementById("filterContent"); const t = document.getElementById("filterTitle"); const a = document.getElementById("filterArrow"); if (state.settings.filterCollapsed) { c.style.display = "none"; t.textContent = "筛选与排序（点击展开）"; a.style.transform = "rotate(-90deg)"; } else { c.style.display = "block"; t.textContent = "筛选与排序（点击收起）"; a.style.transform = "rotate(0deg)"; } }
function updateRegFilterUI() { const c = document.getElementById("regFilterContent"); const t = document.getElementById("regFilterTitle"); const a = document.getElementById("regFilterArrow"); if (state.settings.regFilterCollapsed) { c.style.display = "none"; t.textContent = "筛选（点击展开）"; a.style.transform = "rotate(-90deg)"; } else { c.style.display = "block"; t.textContent = "筛选（点击收起）"; a.style.transform = "rotate(0deg)"; } }
function updateModelFilterUI() { const c = document.getElementById("modelFilterContent"); const t = document.getElementById("modelFilterTitle"); const a = document.getElementById("modelFilterArrow"); if (state.settings.modelFilterCollapsed) { c.style.display = "none"; t.textContent = "筛选（点击展开）"; a.style.transform = "rotate(-90deg)"; } else { c.style.display = "block"; t.textContent = "筛选（点击收起）"; a.style.transform = "rotate(0deg)"; } }

function renderGroupFilter() {
  const wrap = document.getElementById("groupFilter");
  const chips = [`<span class="chip ${state.filterGroup === "all" ? "active" : ""}" data-group="all">全部</span>`];
  state.settings.groups.forEach(g => chips.push(`<span class="chip ${state.filterGroup === g ? "active" : ""}" data-group="${esc(g)}">${esc(g)}</span>`));
  wrap.innerHTML = chips.join("");
  wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { state.filterGroup = c.dataset.group; renderGroupFilter(); renderList(); }; });
}
function renderTagFilter() {
  const wrap = document.getElementById("tagFilter");
  wrap.innerHTML = state.settings.tags.map(t => `<span class="chip ${state.filterTags.includes(t) ? "active" : ""}" data-tag="${esc(t)}">${esc(t)}</span>`).join("");
  wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { const t = c.dataset.tag; const i = state.filterTags.indexOf(t); if (i >= 0) state.filterTags.splice(i, 1); else state.filterTags.push(t); renderTagFilter(); renderList(); }; });
}

function getFilteredSites() {
  let arr = state.sites.slice();
  if (state.search.trim()) {
    const q = state.search.trim().toLowerCase();
    arr = arr.filter(s => (s.name||"").toLowerCase().includes(q) || (s.note||"").toLowerCase().includes(q) || (s.invite||"").toLowerCase().includes(q) || (s.group||"").toLowerCase().includes(q) || (s.tags||[]).some(t => t.toLowerCase().includes(q)));
  }
  if (state.filterGroup !== "all") arr = arr.filter(s => s.group === state.filterGroup);
  if (state.filterTags.length) arr = arr.filter(s => state.filterTags.every(t => (s.tags || []).includes(t)));
  return arr;
}
function sortSites(arr) {
  const mode = state.settings.sortMode || "custom";
  const byCommon = (a, b) => ((b.tags||[]).includes("常用")?1:0) - ((a.tags||[]).includes("常用")?1:0);
  const num = v => { const n = parseFloat(v); return isNaN(n) ? -Infinity : n; };
  const sorted = arr.slice();
  if (mode === "name-asc") sorted.sort((a, b) => (a.name || "").localeCompare(b.name || "", "zh"));
  else if (mode === "name-desc") sorted.sort((a, b) => (b.name || "").localeCompare(a.name || "", "zh"));
  else if (mode === "balance-desc") sorted.sort((a, b) => num(b.balance) - num(a.balance));
  else if (mode === "balance-asc") sorted.sort((a, b) => num(a.balance) - num(b.balance));
  else if (mode === "recent") sorted.sort((a, b) => (b.lastOpenedAt || "").localeCompare(a.lastOpenedAt || ""));
  else sorted.sort(byCommon);
  return sorted;
}

function renderList() {
  const wrap = document.getElementById("siteList");
  const all = getFilteredSites();
  if (!all.length) { wrap.innerHTML = `<div class="empty">没有匹配的站点</div>`; return; }
  const groups = [...state.settings.groups];
  all.forEach(s => { if (s.group && !groups.includes(s.group)) groups.push(s.group); });
  const html = [];
  groups.forEach(g => {
    const items = sortSites(all.filter(s => s.group === g));
    if (!items.length) return;
    const collapsed = (state.settings.collapsedGroups || []).includes(g);
    html.push(`<section class="group ${collapsed ? "collapsed" : ""}" data-group="${esc(g)}">
      <div class="group-head"><span class="arrow">▼</span><span class="gname">${esc(g)}</span><span class="gcount">${items.length}</span></div>
      <div class="group-body">${items.map(cardHTML).join("")}</div>
    </section>`);
  });
  wrap.innerHTML = html.join("");
  wrap.querySelectorAll(".group-head").forEach(h => {
    h.onclick = () => {
      const sec = h.parentElement; const g = sec.dataset.group; sec.classList.toggle("collapsed");
      const set = new Set(state.settings.collapsedGroups || []);
      if (sec.classList.contains("collapsed")) set.add(g); else set.delete(g);
      state.settings.collapsedGroups = [...set]; store.saveSettings(state.settings);
    };
  });
  wrap.querySelectorAll(".card").forEach(card => {
    const id = card.dataset.id;
    card.querySelector('[data-act="open"]')?.addEventListener("click", () => openSite(id));
    card.querySelector('[data-act="checkin"]')?.addEventListener("click", () => toggleCheckin(id));
    card.querySelector('[data-act="copy"]')?.addEventListener("click", () => copyInvite(id));
    card.querySelector('[data-act="edit"]')?.addEventListener("click", () => openSiteForm(id));
    card.querySelector('[data-act="delete"]')?.addEventListener("click", () => deleteSite(id));
    card.querySelector('[data-act="fetchBalance"]')?.addEventListener("click", () => fetchBalance(id));
    card.querySelector('.checkbox')?.addEventListener("change", (e) => toggleMySelect(id, e.target.checked));
  });
  updateBatchBar();
}

function balanceText(s) {
  let mainAmount = s.balance || "未记录"; let subAmount = "";
  if (s.balance && s.quotaPerUnit && s.currency) {
    const n = parseFloat(s.balance);
    if (!isNaN(n) && s.quotaPerUnit > 0) { mainAmount = (n / s.quotaPerUnit).toFixed(2) + " " + s.currency; subAmount = ` (原始: ${s.balance})`; }
  }
  const btn = s.siteType === "manual" ? "" : `<button class="mini-btn" data-act="fetchBalance" style="padding:2px 5px; font-size:11px; margin-left:4px;">↻</button>`;
  return `<span class="balance">余额 <b>${esc(mainAmount)}</b><span style="font-size:11px;color:#999">${esc(subAmount)}</span>${btn}</span>`;
}
function cardHTML(s) {
  const tags = (s.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join("");
  const checkinBtn = s.hasCheckin ? `<button class="mini-btn ${s.todayCheckedIn ? "done" : ""}" data-act="checkin">${s.todayCheckedIn ? "今日已签" : "标记签到"}</button>` : "";
  const checked = state.selectedMyIds.has(s.id) ? "checked" : "";
  return `<div class="card ${(s.tags || []).includes("常用") ? "pinned" : ""} ${checked ? "selected" : ""}" data-id="${esc(s.id)}">
    <div class="card-top">
      <div class="card-name">${(s.tags || []).includes("常用") ? '<span class="pin">☆</span>' : ""}${esc(s.name)}</div>
      <div class="card-actions">
        ${checkinBtn}
        <button class="mini-btn" data-act="copy">复制</button>
        <button class="mini-btn" data-act="open">打开</button>
        <input type="checkbox" class="checkbox" ${checked}>
      </div>
    </div>
    <div class="card-meta" style="margin-top:8px;"><span>${esc(s.group || "")}</span> ${balanceText(s)}</div>
    ${tags ? `<div class="card-tags">${tags}</div>` : ""}
    ${s.note ? `<div class="card-note">${linkify(s.note)}</div>` : ""}
    <div class="card-meta" style="margin-top:8px;gap:6px"><button class="mini-btn" data-act="edit">编辑</button><button class="mini-btn danger" data-act="delete">删除</button></div>
  </div>`;
}

function openSite(id) { const s = state.sites.find(x => x.id === id); if (!s) return; s.lastOpenedAt = new Date().toISOString(); store.saveSites(state.sites); window.open(s.invite || s.mainUrl, "_blank"); }
function toggleCheckin(id) { const s = state.sites.find(x => x.id === id); if (!s) return; s.todayCheckedIn = !s.todayCheckedIn; if (s.todayCheckedIn) s.lastCheckinDate = todayStr(); store.saveSites(state.sites); renderList(); toast(s.todayCheckedIn ? "已标记今日签到" : "已取消签到标记"); }
function copyInvite(id) { const s = state.sites.find(x => x.id === id); if (!s) return; const text = s.invite || s.mainUrl || ""; copyText(text); }
function deleteSite(id) { const s = state.sites.find(x => x.id === id); if (!s) return; if (!confirm(`确定删除「${s.name}」？`)) return; state.sites = state.sites.filter(x => x.id !== id); state.selectedMyIds.delete(id); store.saveSites(state.sites); renderList(); toast("已删除"); }

function toggleMySelect(id, isChecked) {
  if (isChecked) state.selectedMyIds.add(id); else state.selectedMyIds.delete(id);
  renderList();
}

document.getElementById("btnSelectAllMy").onclick = () => {
  const visibleSites = getFilteredSites();
  if (visibleSites.length === 0) return;
  const allSelected = visibleSites.every(s => state.selectedMyIds.has(s.id));
  visibleSites.forEach(s => {
    if (allSelected) state.selectedMyIds.delete(s.id);
    else state.selectedMyIds.add(s.id);
  });
  renderList();
};

document.getElementById("btnClearSel").onclick = () => { state.selectedMyIds.clear(); renderList(); };

function updateBatchBar() {
  const bar = document.getElementById("batchBar");
  const count = state.selectedMyIds.size;
  document.getElementById("selCount").textContent = count;
  if (count > 0) bar.classList.add("show"); else bar.classList.remove("show");
}

document.getElementById("btnOpenBatch").onclick = () => {
  const groups = state.settings.groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
  const tags = state.settings.tags.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  showModal(`
    <h3>批量操作 (已选 ${state.selectedMyIds.size} 项)</h3>
    <div class="field"><label>更换分组</label><select id="b-group"><option value="">-- 不修改 --</option>${groups}</select></div>
    <div class="field"><label>更换标签</label><select id="b-tag"><option value="">-- 不修改 --</option>${tags}</select>
      <label class="check-row"><input type="checkbox" id="b-keepTags"> 保留原有标签（不勾选则覆盖）</label>
    </div>
    <div class="field"><label>签到状态</label>
      <select id="b-checkin"><option value="">-- 不修改 --</option><option value="yes">标记为：有签到</option><option value="no">标记为：无签到</option><option value="done">标记为：今日已签</option></select>
    </div>
    <div class="btn-row" style="margin-top:10px;">
      <button class="btn" id="b-fetch-balance" style="color:var(--accent); border-color:var(--accent);">💰 批量拉取余额</button>
    </div>
    <div class="btn-row" style="margin-top:20px;">
      <button class="btn" id="b-copy">复制选中邀请链接</button>
      <button class="btn primary" id="b-apply">确认应用</button>
    </div>
  `);
  
  document.getElementById("b-fetch-balance").onclick = async () => {
    const selected = state.sites.filter(s => state.selectedMyIds.has(s.id));
    if (selected.length === 0) return toast("请先勾选站点");
    
    const validSites = selected.filter(s => s.siteType !== "manual" && s.apiEndpoint && s.accessToken);
    if (validSites.length === 0) return toast("选中的站点都没有配置拉取参数");
    
    const btn = document.getElementById("b-fetch-balance");
    btn.disabled = true;
    btn.textContent = `拉取中 (0/${validSites.length})...`;
    closeModal();

    let successCount = 0;
    for (let i = 0; i < validSites.length; i++) {
      toast(`正在拉取: ${validSites[i].name} (${i+1}/${validSites.length})`);
      const success = await fetchBalance(validSites[i].id, true);
      if (success) successCount++;
      await new Promise(r => setTimeout(r, 1000));
    }
    
    state.selectedMyIds.clear();
    renderList();
    toast(`批量拉取完成：成功 ${successCount} 个，失败 ${validSites.length - successCount} 个`);
  };

  document.getElementById("b-copy").onclick = () => {
    let text = "";
    state.sites.forEach(s => {
      if (state.selectedMyIds.has(s.id)) {
        const link = s.shareLink || s.invite || s.mainUrl;
        if(link) text += `【${s.name}】\n${link}\n\n`;
      }
    });
    if(!text) return toast("选中站点没有填写链接");
    copyText(text.trim());
    closeModal(); state.selectedMyIds.clear(); renderList();
  };

  document.getElementById("b-apply").onclick = () => {
    const g = document.getElementById("b-group").value;
    const t = document.getElementById("b-tag").value;
    const keep = document.getElementById("b-keepTags").checked;
    const c = document.getElementById("b-checkin").value;

    state.sites.forEach(s => {
      if (!state.selectedMyIds.has(s.id)) return;
      if (g) s.group = g;
      if (t) { if (keep) { if (!s.tags.includes(t)) s.tags.push(t); } else { s.tags = [t]; } }
      if (c === "yes") s.hasCheckin = true;
      if (c === "no") s.hasCheckin = false;
      if (c === "done") { s.hasCheckin = true; s.todayCheckedIn = true; s.lastCheckinDate = todayStr(); }
    });
    store.saveSites(state.sites); closeModal(); state.selectedMyIds.clear(); renderList(); toast("批量应用完成");
  };
};

async function fetchWithProxy(url, options = {}) {
  const proxy = state.settings.proxyUrl;
  if (proxy) { return fetch(`${proxy}?target=${encodeURIComponent(url)}`, options); }
  return fetch(url, options);
}

async function fetchBalance(id, isBatch = false) {
  const s = state.sites.find(x => x.id === id); if (!s) return false;
  const type = s.siteType || "newapi";
  if (type === "manual") return false;
  if (!s.apiEndpoint) return false;
  if (!s.accessToken) return false;
  if (!isBatch) toast("正在拉取余额...");
  try {
    let url = s.apiEndpoint.replace(/\/+$/, ""); let headers = { "Authorization": "Bearer " + s.accessToken };
    if (type === "newapi") { url += "/api/user/self"; if (s.userId) headers["New-Api-User"] = s.userId; }
    else if (type === "sub2api") { url += "/api/v1/auth/me"; }
    else if (type === "deepseek") { url += "/user/balance"; }
    else if (type === "siliconflow") { url += "/v1/user/info"; }
    const controller = new AbortController(); const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetchWithProxy(url, { headers, signal: controller.signal }); clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json(); let newBalance = "";
    if (type === "newapi") { if (data?.data?.quota !== undefined) newBalance = String(data.data.quota); }
    else if (type === "sub2api") { if (data?.data?.quota !== undefined) newBalance = String(data.data.quota); else if (data?.quota !== undefined) newBalance = String(data.quota); }
    else if (type === "deepseek") { if (data?.balance_infos?.length > 0) newBalance = data.balance_infos[0].total_balance; }
    else if (type === "siliconflow") { if (data?.data?.totalBalance !== undefined) newBalance = String(data.data.totalBalance); else if (data?.totalBalance !== undefined) newBalance = String(data.totalBalance); }
    if (newBalance !== "") { s.balance = newBalance; store.saveSites(state.sites); renderList(); if(!isBatch) toast("余额已成功更新"); return true; }
    else throw new Error("未找到余额字段");
  } catch (err) { console.error(err); if(!isBatch) toast("拉取失败！请先检查是否开启了网络代理，或检查你的 Worker 代理是否正常。"); return false; }
}

function openSiteForm(id) {
  const editing = id ? state.sites.find(x => x.id === id) : null;
  const s = editing || { name: "", invite: "", shareLink: "", group: state.settings.groups[0] || "付费站", tags: [], note: "", hasCheckin: false, todayCheckedIn: false, lastCheckinDate: "", balance: "", quotaPerUnit: "500000", currency: "CNY", apiEndpoint: "", siteType: "newapi", accessToken: "", userId: "", modelRatio: "1" };
  const tagPicker = state.settings.tags.map(t => `<span class="chip ${(s.tags || []).includes(t) ? "active" : ""}" data-tag="${esc(t)}">${esc(t)}</span>`).join("");
  
  showModal(`
    <h3>${editing ? "编辑站点" : "添加站点"}</h3>
    <div class="field"><label>站名 *</label><input id="f-name" value="${esc(s.name)}"></div>
    <div class="field"><label>主链接 *</label><input id="f-invite" value="${esc(s.invite)}" placeholder="用于自己跳转（首页或签到页）"></div>
    <div class="field"><label>分享邀请链接（可选）</label><input id="f-shareLink" value="${esc(s.shareLink||'')}" placeholder="用于批量复制分享给别人"></div>
    <div class="field"><label>分组</label><input id="f-group" value="${esc(s.group)}" list="groupList"><datalist id="groupList">${state.settings.groups.map(g => `<option value="${esc(g)}">`).join("")}</datalist></div>
    <div class="field"><label>标签（可多选）</label><div class="tag-picker" id="tagPicker">${tagPicker}</div></div>
    <div class="field"><label>备注</label><textarea id="f-note">${esc(s.note)}</textarea></div>
    <div class="field"><label>是否有签到</label><select id="f-hasCheckin"><option value="0" ${!s.hasCheckin ? "selected" : ""}>否</option><option value="1" ${s.hasCheckin ? "selected" : ""}>是</option></select></div>
    <div class="field"><label>站点架构类型（用于拉取余额）</label><select id="f-siteType"><option value="newapi" ${s.siteType === "newapi" ? "selected" : ""}>New API 体系</option><option value="sub2api" ${s.siteType === "sub2api" ? "selected" : ""}>Sub2API 体系</option><option value="deepseek" ${s.siteType === "deepseek" ? "selected" : ""}>DeepSeek 官方</option><option value="siliconflow" ${s.siteType === "siliconflow" ? "selected" : ""}>硅基流动</option><option value="manual" ${s.siteType === "manual" ? "selected" : ""}>仅手动记录</option></select></div>
    <div class="field"><label>API 端点</label><input id="f-api" value="${esc(s.apiEndpoint)}" placeholder="如 https://api.xxx.com"></div>
    
    <div class="field">
      <label>访问令牌</label>
      <div class="input-with-action">
        <input id="f-token" type="password" value="${esc(s.accessToken)}" placeholder="系统访问令牌">
        <button class="action-btn" onclick="const i=document.getElementById('f-token'); i.type = i.type==='password' ? 'text' : 'password'; this.textContent = i.type==='password' ? '👁️' : '🔒';">👁️</button>
        <button class="action-btn" onclick="copyText(document.getElementById('f-token').value)">📋</button>
      </div>
    </div>
    
    <div class="field"><label>用户 ID (New API需要)</label><input id="f-uid" value="${esc(s.userId)}"></div>
    <div class="field"><label>余额</label><input id="f-balance" value="${esc(s.balance)}" placeholder="可手填，也可点刷新自动拉取"></div>
    <div class="field"><label>换算比例（1额度＝？quota）</label><input id="f-quota" value="${esc(s.quotaPerUnit)}" placeholder="默认 500000"></div>
    <div class="field"><label>货币单位</label><select id="f-currency"><option value="" ${!s.currency ? "selected" : ""}>不换算</option><option value="USD" ${s.currency === "USD" ? "selected" : ""}>USD</option><option value="CNY" ${s.currency === "CNY" ? "selected" : ""}>CNY</option></select></div>
    <div class="field"><label>人民币换算比例（1额度＝？人民币）</label><input id="f-ratio" value="${esc(s.modelRatio)}" placeholder="默认 1"></div>
    <div style="text-align:center; margin: 16px 0 10px;"><a href="javascript:void(0)" id="btnTutorialFromForm" style="color:var(--accent); font-size:13px; text-decoration:none;">👉 不知道怎么填？点此查看换算教程</a></div>
    <div class="btn-row"><button class="btn" id="btnCancel">取消</button><button class="btn primary" id="btnSave">保存</button></div>
  `);
  
  document.getElementById("btnTutorialFromForm").onclick = showTutorial;
  document.querySelectorAll("#tagPicker .chip").forEach(c => c.onclick = () => c.classList.toggle("active"));
  document.getElementById("btnCancel").onclick = closeModal;
  document.getElementById("btnSave").onclick = () => {
    const name = document.getElementById("f-name").value.trim();
    const invite = document.getElementById("f-invite").value.trim();
    if (!name || !invite) { toast("站名和主链接必填"); return; }
    const tags = [...document.querySelectorAll("#tagPicker .chip.active")].map(c => c.dataset.tag);
    const obj = {
      id: s.id || uid(), name, invite, shareLink: document.getElementById("f-shareLink").value.trim(), 
      group: document.getElementById("f-group").value.trim() || "其他", tags, note: document.getElementById("f-note").value.trim(), 
      hasCheckin: document.getElementById("f-hasCheckin").value === "1", todayCheckedIn: s.todayCheckedIn || false, lastCheckinDate: s.lastCheckinDate || "",
      balance: document.getElementById("f-balance").value.trim(), quotaPerUnit: parseFloat(document.getElementById("f-quota").value) || 500000, 
      currency: document.getElementById("f-currency").value, apiEndpoint: document.getElementById("f-api").value.trim(), modelRatio: parseFloat(document.getElementById("f-ratio").value) || 1, 
      accessToken: document.getElementById("f-token").value.trim(), siteType: document.getElementById("f-siteType").value, userId: document.getElementById("f-uid").value.trim(), 
      sourceId: s.sourceId || null, createdAt: s.createdAt || new Date().toISOString(), lastOpenedAt: s.lastOpenedAt || ""
    };
    if (editing) state.sites = state.sites.map(x => x.id === obj.id ? obj : x); else state.sites.push(obj);
    store.saveSites(state.sites); closeModal(); renderList(); renderRegistry(); toast(editing ? "已保存" : "已添加");
  };
}

function regCardHTML(s) { 
  const added = state.sites.some(x => x.sourceId === s.id); 
  const tags = (s.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join(""); 
  const checked = state.selectedRegIds.has(s.id) ? "checked" : "";
  return `<div class="reg-card" data-id="${esc(s.id)}" style="cursor:pointer">
    <div class="reg-top">
      <div class="reg-name">${(s.tags||[]).includes("常用") ? '<span style="color:var(--accent);margin-right:4px;font-size:15px">☆</span>' : ''}${esc(s.name)}</div>
      <div class="card-actions">
        <button class="mini-btn ${added ? "done" : ""}" data-add="${esc(s.id)}" ${added ? "disabled" : ""}>${added ? "已添加" : "添加"}</button>
        <input type="checkbox" class="checkbox" data-regcheck="${esc(s.id)}" ${checked}>
      </div>
    </div>
    <div class="card-tags">${tags}</div>
    <div class="reg-note">${esc(s.group)}｜${linkify(s.note || "")}</div>
  </div>`; 
}

function renderRegGroupFilter() { const wrap = document.getElementById("regGroupFilter"); if(!wrap) return; const chips = [`<span class="chip ${state.regFilterGroup === "all" ? "active" : ""}" data-group="all">全部</span>`]; (REGISTRY.presetGroups||[]).forEach(g => chips.push(`<span class="chip ${state.regFilterGroup === g ? "active" : ""}" data-group="${esc(g)}">${esc(g)}</span>`)); wrap.innerHTML = chips.join(""); wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { state.regFilterGroup = c.dataset.group; renderRegGroupFilter(); renderRegistry(); }; }); }
function renderRegTagFilter() { const wrap = document.getElementById("regTagFilter"); if(!wrap) return; wrap.innerHTML = (REGISTRY.presetTags||[]).map(t => `<span class="chip ${state.regFilterTags.includes(t) ? "active" : ""}" data-tag="${esc(t)}">${esc(t)}</span>`).join(""); wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { const t = c.dataset.tag; const i = state.regFilterTags.indexOf(t); if (i >= 0) state.regFilterTags.splice(i, 1); else state.regFilterTags.push(t); renderRegTagFilter(); renderRegistry(); }; }); }

function renderRegistry() {
  if(!document.getElementById("regList")) return;
  renderRegGroupFilter(); renderRegTagFilter();
  let list = (REGISTRY.sites || []).slice();
  if (state.search.trim()) { const q = state.search.trim().toLowerCase(); list = list.filter(s => (s.name||"").toLowerCase().includes(q) || (s.note||"").toLowerCase().includes(q) || (s.tags||[]).some(t => t.toLowerCase().includes(q))); }
  if (state.regFilterGroup !== "all") list = list.filter(s => s.group === state.regFilterGroup);
  if (state.regFilterTags.length) list = list.filter(s => state.regFilterTags.every(t => (s.tags || []).includes(t)));
  
  const entryBtn = document.getElementById("btnRegistry");
  if (!document.getElementById("registryPanel").hidden) entryBtn.textContent = "收起收录站点";
  else if (state.search.trim()) entryBtn.textContent = `收录站点（匹配 ${list.length} 个，点击展开）`;
  else entryBtn.textContent = "收录站点（点击展开）";
  
  const wrap = document.getElementById("regList");
  if (!list.length) { wrap.innerHTML = `<div class="empty">没有匹配的收录站点</div>`; return; }
  
  const groups = [...(REGISTRY.presetGroups||[])]; list.forEach(s => { if (s.group && !groups.includes(s.group)) groups.push(s.group); });
  const html = []; groups.forEach(g => { const items = list.filter(s => s.group === g); if (!items.length) return; const collapsed = state.regCollapsed.includes(g); html.push(`<section class="group ${collapsed ? "collapsed" : ""}" data-group="${esc(g)}"><div class="group-head"><span class="arrow">▼</span><span class="gname">${esc(g)}</span><span class="gcount">${items.length}</span></div><div class="group-body">${items.map(regCardHTML).join("")}</div></section>`); });
  wrap.innerHTML = html.join("");
  
  wrap.querySelectorAll(".group-head").forEach(h => { h.onclick = () => { const sec = h.parentElement; const g = sec.dataset.group; sec.classList.toggle("collapsed"); const set = new Set(state.regCollapsed); if (sec.classList.contains("collapsed")) set.add(g); else set.delete(g); state.regCollapsed = [...set]; }; });
  
  wrap.querySelectorAll(".reg-card").forEach(card => {
    card.onclick = (e) => {
      if (e.target.closest("button") || e.target.closest(".checkbox")) return;
      const id = card.dataset.id; const r = REGISTRY.sites.find(s => s.id === id);
      if (r && r.invite) window.open(r.invite, "_blank");
    };
  });
  
  wrap.querySelectorAll("[data-add]").forEach(btn => { btn.onclick = () => addFromRegistry(btn.dataset.add); });
  wrap.querySelectorAll(".checkbox[data-regcheck]").forEach(cb => {
    cb.onchange = (e) => {
      const id = cb.dataset.regcheck;
      if(e.target.checked) state.selectedRegIds.add(id); else state.selectedRegIds.delete(id);
    };
  });
}

document.getElementById("btnSelectAllReg").onclick = () => {
  let list = (REGISTRY.sites || []).slice();
  if (state.search.trim()) { const q = state.search.trim().toLowerCase(); list = list.filter(s => (s.name||"").toLowerCase().includes(q) || (s.note||"").toLowerCase().includes(q) || (s.tags||[]).some(t => t.toLowerCase().includes(q))); }
  if (state.regFilterGroup !== "all") list = list.filter(s => s.group === state.regFilterGroup);
  if (state.regFilterTags.length) list = list.filter(s => state.regFilterTags.every(t => (s.tags || []).includes(t)));
  
  if(list.length === 0) return;
  const allSelected = list.every(s => state.selectedRegIds.has(s.id));
  list.forEach(s => { if(allSelected) state.selectedRegIds.delete(s.id); else state.selectedRegIds.add(s.id); });
  renderRegistry();
};

document.getElementById("btnBatchAddReg").onclick = () => {
  if(state.selectedRegIds.size === 0) return toast("请先勾选要添加的站点");
  
  let missingTagsSet = new Set();
  let missingGroupsSet = new Set();
  let validToAddCount = 0;

  state.selectedRegIds.forEach(id => {
    const r = REGISTRY.sites.find(s => s.id === id);
    if (r && !state.sites.some(x => x.sourceId === r.id)) {
      validToAddCount++;
      if (r.group && !state.settings.groups.includes(r.group)) missingGroupsSet.add(r.group);
      (r.tags || []).forEach(t => {
        if (!state.settings.tags.includes(t)) missingTagsSet.add(t);
      });
    }
  });

  if (validToAddCount === 0) return toast("选中的站点都已经添加过了");

  const missingTags = [...missingTagsSet];
  const missingGroups = [...missingGroupsSet];

  if (missingTags.length > 0 || missingGroups.length > 0) {
    let html = `<h3>批量添加确认</h3>`;
    html += `<div style="font-size:14px; margin-bottom:12px;">即将添加 <b>${validToAddCount}</b> 个站点。</div>`;
    if (missingGroups.length > 0) html += `<div style="font-size:13px; color:var(--danger); margin-bottom:8px;">检测到缺少分组：${missingGroups.map(g => `【${esc(g)}】`).join("、")}。点击下方按钮将自动按原名称新建。</div>`;
    if (missingTags.length > 0) html += `<div style="font-size:13px; color:var(--text-2); margin-top:12px; background:rgba(138, 155, 168, 0.1); padding:10px; border-radius:6px;">检测到缺少标签：${missingTags.map(t => `【${esc(t)}】`).join("、")}</div>`;
    
    html += `<div class="btn-row" style="margin-top:20px;"><button class="btn" id="btnBatchDropTags">剔除新标签并添加</button><button class="btn primary" id="btnBatchKeepTags">保留新标签并添加</button></div>`;
    showModal(html);
    
    document.getElementById("btnBatchDropTags").onclick = () => {
      missingGroups.forEach(g => { if (!state.settings.groups.includes(g)) state.settings.groups.push(g); });
      let count = 0;
      state.selectedRegIds.forEach(id => {
        const r = REGISTRY.sites.find(s => s.id === id);
        if (r && !state.sites.some(x => x.sourceId === r.id)) {
          let finalTags = (r.tags || []).filter(t => !missingTags.includes(t));
          let host = ""; try { host = new URL(r.invite).origin; } catch {}
          const obj = { id: uid(), name: r.name, invite: r.invite, shareLink: "", group: r.group, tags: finalTags, note: r.note || "", hasCheckin: ["有签到", "限制签到"].includes(r.group), todayCheckedIn: false, lastCheckinDate: "", balance: "", quotaPerUnit: "500000", currency: "CNY", apiEndpoint: host ? host : "", siteType: "newapi", modelRatio: "1", accessToken: "", userId: "", sourceId: r.id, createdAt: new Date().toISOString(), lastOpenedAt: "" };
          state.sites.push(obj); count++;
        }
      });
      store.saveSettings(state.settings); store.saveSites(state.sites);
      renderGroupFilter(); renderTagFilter(); renderList(); renderRegistry();
      state.selectedRegIds.clear(); closeModal(); toast(`成功添加 ${count} 个站点（已剔除新标签）`);
    };
    
    document.getElementById("btnBatchKeepTags").onclick = () => {
      missingGroups.forEach(g => { if (!state.settings.groups.includes(g)) state.settings.groups.push(g); });
      missingTags.forEach(t => { if (!state.settings.tags.includes(t)) state.settings.tags.push(t); });
      let count = 0;
      state.selectedRegIds.forEach(id => {
        const r = REGISTRY.sites.find(s => s.id === id);
        if (r && !state.sites.some(x => x.sourceId === r.id)) {
          let host = ""; try { host = new URL(r.invite).origin; } catch {}
          const obj = { id: uid(), name: r.name, invite: r.invite, shareLink: "", group: r.group, tags: [...(r.tags || [])], note: r.note || "", hasCheckin: ["有签到", "限制签到"].includes(r.group), todayCheckedIn: false, lastCheckinDate: "", balance: "", quotaPerUnit: "500000", currency: "CNY", apiEndpoint: host ? host : "", siteType: "newapi", modelRatio: "1", accessToken: "", userId: "", sourceId: r.id, createdAt: new Date().toISOString(), lastOpenedAt: "" };
          state.sites.push(obj); count++;
        }
      });
      store.saveSettings(state.settings); store.saveSites(state.sites);
      renderGroupFilter(); renderTagFilter(); renderList(); renderRegistry();
      state.selectedRegIds.clear(); closeModal(); toast(`成功添加 ${count} 个站点（已保留新标签）`);
    };
    return;
  }

  let count = 0;
  state.selectedRegIds.forEach(id => {
    const r = REGISTRY.sites.find(s => s.id === id);
    if(r && !state.sites.some(x => x.sourceId === r.id)) { addFromRegistry(id); count++; }
  });
  state.selectedRegIds.clear(); renderRegistry();
  toast(`成功添加 ${count} 个站点到我的站点`);
};

function addFromRegistry(rid) {
  const r = REGISTRY.sites.find(s => s.id === rid); if (!r) return;
  if (state.sites.some(x => x.sourceId === r.id)) { toast("已经添加过了"); return; }
  
  const missingGroup = r.group && !state.settings.groups.includes(r.group);
  const missingTags = (r.tags || []).filter(t => !state.settings.tags.includes(t));
  
  if (missingGroup || missingTags.length > 0) {
    let html = `<h3>添加提示</h3>`;
    html += `<div style="font-size:14px; color:var(--text); margin-bottom:12px;">即将添加站点：<b>${esc(r.name)}</b></div>`;
    if (missingGroup) html += `<div class="field" style="margin-top:12px;"><label>本地缺少分组【${esc(r.group)}】，请选择或输入新的分组名称：</label><input type="text" id="reg-new-group" value="${esc(r.group)}" list="regGroupList" style="width:100%; padding:10px; border:1.5px solid var(--border); border-radius:6px;"><datalist id="regGroupList">${state.settings.groups.map(g => `<option value="${esc(g)}">`).join("")}</datalist></div>`;
    if (missingTags.length > 0) html += `<div class="field" style="margin-top:12px; background:rgba(138, 155, 168, 0.1); padding:10px; border-radius:6px;"><div style="font-size:13px; color:var(--text-2);">本地缺少标签：${missingTags.map(t => `【${esc(t)}】`).join("、")}</div></div>`;
    html += `<div class="btn-row" style="margin-top:20px;"><button class="btn" id="btnRegDropTags">剔除新标签并添加</button><button class="btn primary" id="btnRegKeepTags">保留新标签并添加</button></div>`;
    showModal(html);
    
    document.getElementById("btnRegDropTags").onclick = () => {
      let finalGroup = r.group;
      if (missingGroup) {
        const inputGroup = document.getElementById("reg-new-group").value.trim();
        if (inputGroup) { finalGroup = inputGroup; if (!state.settings.groups.includes(finalGroup)) state.settings.groups.push(finalGroup); } else { finalGroup = "其他"; }
      }
      let finalTags = (r.tags || []).filter(t => !missingTags.includes(t));
      store.saveSettings(state.settings);
      let host = ""; try { host = new URL(r.invite).origin; } catch {}
      const obj = { id: uid(), name: r.name, invite: r.invite, shareLink: "", group: finalGroup, tags: finalTags, note: r.note || "", hasCheckin: ["有签到", "限制签到"].includes(finalGroup), todayCheckedIn: false, lastCheckinDate: "", balance: "", quotaPerUnit: "500000", currency: "CNY", apiEndpoint: host ? host : "", siteType: "newapi", modelRatio: "1", accessToken: "", userId: "", sourceId: r.id, createdAt: new Date().toISOString(), lastOpenedAt: "" };
      state.sites.push(obj); store.saveSites(state.sites); renderGroupFilter(); renderTagFilter(); renderList(); renderRegistry(); closeModal(); toast("站点已添加（已剔除新标签）");
    };
    
    document.getElementById("btnRegKeepTags").onclick = () => {
      let finalGroup = r.group;
      if (missingGroup) {
        const inputGroup = document.getElementById("reg-new-group").value.trim();
        if (inputGroup) { finalGroup = inputGroup; if (!state.settings.groups.includes(finalGroup)) state.settings.groups.push(finalGroup); } else { finalGroup = "其他"; }
      }
      missingTags.forEach(t => { if (!state.settings.tags.includes(t)) state.settings.tags.push(t); });
      let finalTags = [...(r.tags || [])];
      store.saveSettings(state.settings);
      let host = ""; try { host = new URL(r.invite).origin; } catch {}
      const obj = { id: uid(), name: r.name, invite: r.invite, shareLink: "", group: finalGroup, tags: finalTags, note: r.note || "", hasCheckin: ["有签到", "限制签到"].includes(finalGroup), todayCheckedIn: false, lastCheckinDate: "", balance: "", quotaPerUnit: "500000", currency: "CNY", apiEndpoint: host ? host : "", siteType: "newapi", modelRatio: "1", accessToken: "", userId: "", sourceId: r.id, createdAt: new Date().toISOString(), lastOpenedAt: "" };
      state.sites.push(obj); store.saveSites(state.sites); renderGroupFilter(); renderTagFilter(); renderList(); renderRegistry(); closeModal(); toast("站点已添加（已保留新标签）");
    };
    return;
  }

  let host = ""; try { host = new URL(r.invite).origin; } catch {}
  const obj = { id: uid(), name: r.name, invite: r.invite, shareLink: "", group: r.group, tags: [...(r.tags || [])], note: r.note || "", hasCheckin: ["有签到", "限制签到"].includes(r.group), todayCheckedIn: false, lastCheckinDate: "", balance: "", quotaPerUnit: "500000", currency: "CNY", apiEndpoint: host ? host : "", siteType: "newapi", modelRatio: "1", accessToken: "", userId: "", sourceId: r.id, createdAt: new Date().toISOString(), lastOpenedAt: "" };
  state.sites.push(obj); store.saveSites(state.sites); renderList(); renderRegistry(); toast("已添加");
}

function getProvider(modelName) {
  const n = (modelName || "").toLowerCase();
  if (n.includes("gpt") || n.includes("dall-e") || n.includes("whisper")) return "OpenAI";
  if (n.includes("claude")) return "Anthropic";
  if (n.includes("gemini") || n.includes("palm")) return "Google";
  if (n.includes("llama")) return "Meta";
  if (n.includes("qwen")) return "通义千问";
  if (n.includes("glm")) return "智谱";
  if (n.includes("deepseek")) return "DeepSeek";
  return "其他";
}

function renderProviderFilter() {
  const wrap = document.getElementById("providerFilter"); if(!wrap) return;
  const providers = ["全部", "OpenAI", "Anthropic", "Google", "Meta", "通义千问", "智谱", "DeepSeek", "其他"];
  wrap.innerHTML = providers.map(p => `<span class="chip ${state.providerFilter.includes(p) || (p==="全部" && state.providerFilter.length===0) ? "active" : ""}" data-p="${p}">${p}</span>`).join("");
  wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { const p = c.dataset.p; if (p === "全部") state.providerFilter = []; else { const idx = state.providerFilter.indexOf(p); if (idx >= 0) state.providerFilter.splice(idx, 1); else state.providerFilter.push(p); } renderProviderFilter(); renderModelList(); }; });
}

function renderPriceTypeFilter() {
  const wrap = document.getElementById("priceTypeFilter"); if(!wrap) return;
  const types = ["全部", "按次", "按量"];
  wrap.innerHTML = types.map(t => `<span class="chip ${state.priceTypeFilter.includes(t) || (t==="全部" && state.priceTypeFilter.length===0) ? "active" : ""}" data-t="${t}">${t}</span>`).join("");
  wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { const t = c.dataset.t; if (t === "全部") state.priceTypeFilter = []; else { const idx = state.priceTypeFilter.indexOf(t); if (idx >= 0) state.priceTypeFilter.splice(idx, 1); else state.priceTypeFilter.push(t); } renderPriceTypeFilter(); renderModelList(); }; });
}

function renderSiteFilter() {
  const wrap = document.getElementById("siteFilter"); if(!wrap) return;
  const siteNames = [...new Set(state.modelPrices.map(m => m.siteName))];
  if (siteNames.length === 0) { wrap.innerHTML = `<div style="font-size:12px;color:#999;">暂无站点数据</div>`; return; }
  const chips = [`<span class="chip ${state.siteFilter.length === 0 ? "active" : ""}" data-s="all">全选</span>`];
  siteNames.forEach(s => chips.push(`<span class="chip ${state.siteFilter.includes(s) ? "active" : ""}" data-s="${esc(s)}">${esc(s)}</span>`));
  wrap.innerHTML = chips.join("");
  wrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { const s = c.dataset.s; if (s === "all") state.siteFilter = []; else { const idx = state.siteFilter.indexOf(s); if (idx >= 0) state.siteFilter.splice(idx, 1); else state.siteFilter.push(s); } renderSiteFilter(); renderModelList(); }; });
}

function getAppliedRatio(siteId, groupName, apiRatio) {
  const key = siteId + "_" + groupName;
  const custom = state.customGroupRatios[key];
  let finalRatio = 1;
  let isWarning = false;

  if (custom !== undefined) {
    finalRatio = parseFloat(custom);
    if (apiRatio !== undefined && apiRatio !== null && parseFloat(apiRatio) !== finalRatio) isWarning = true;
  } else {
    finalRatio = (apiRatio !== undefined && apiRatio !== null) ? parseFloat(apiRatio) : 1;
  }
  return { ratio: finalRatio, isWarning };
}

window.openGroupRatioModal = (siteId, siteName, groupName, apiRatio) => {
  const key = siteId + "_" + groupName;
  const custom = state.customGroupRatios[key];
  const current = custom !== undefined ? custom : (apiRatio !== undefined && apiRatio !== null ? apiRatio : 1);
  
  let warningHtml = "";
  if (custom !== undefined && apiRatio !== undefined && apiRatio !== null && parseFloat(apiRatio) !== parseFloat(custom)) {
    warningHtml = `<div style="background:#fff3e0; color:#e65100; padding:8px; border-radius:4px; font-size:12px; margin-bottom:12px; line-height:1.5;">⚠️ 站点接口倍率已变更为 <b>${apiRatio}x</b>。<br>你当前手动锁定的是 <b>${custom}x</b>。</div>`;
  }

  showModal(`
    <h3>设置分组倍率</h3>
    <div style="font-size:13px; margin-bottom:12px; color:var(--text-2);">站点：<b>${esc(siteName)}</b><br>分组：<span class="group-tag" style="margin-left:0;">${esc(groupName)}</span></div>
    ${warningHtml}
    <div class="field"><label>计费倍率 (1 表示基础价，2 表示两倍)</label><input type="number" id="f-group-ratio" value="${current}" step="0.01" style="width:100%; padding:10px; border:1.5px solid var(--border); border-radius:var(--radius);"></div>
    <div style="font-size:12px; color:#999; margin-bottom:16px;">修改后，该站点此分组下的所有模型将同步更新价格。</div>
    <div class="btn-row"><button class="btn" onclick="closeModal()">取消</button><button class="btn primary" id="btnSaveGroupRatio">应用倍率</button></div>
  `);

  document.getElementById("btnSaveGroupRatio").onclick = () => {
    const val = parseFloat(document.getElementById("f-group-ratio").value);
    if (isNaN(val) || val <= 0) { toast("请输入有效的正数"); return; }
    state.customGroupRatios[key] = val;
    store.saveCustomRatios(state.customGroupRatios);
    closeModal(); renderModelList(); toast(`已将 ${groupName} 分组倍率设为 ${val}x`);
  };
};

window.toggleModelStar = (modelId) => {
  const idx = state.modelPrices.findIndex(x => x.id === modelId);
  if (idx >= 0) {
    state.modelPrices[idx].isStarred = !state.modelPrices[idx].isStarred;
    store.savePrices(state.modelPrices);
    renderModelList();
  }
};

function renderModelList() {
  const wrap = document.getElementById("modelList"); if (!wrap) return;
  renderProviderFilter(); renderPriceTypeFilter(); renderSiteFilter();
  
  let list = state.modelPrices.slice();
  list = list.map(m => {
    const site = state.sites.find(s => s.id === m.siteId) || { modelRatio: 1 };
    const siteRate = site.modelRatio || 1;
    const ratioInfo = getAppliedRatio(m.siteId, m.groupName, m.apiGroupRatio);
    let cnyInput = 0, cnyOutput = 0, cnyPrice = 0;
    let isCustom = false;

    if (m.customPrice !== undefined && m.customPrice !== null && m.customPrice !== "") {
      cnyPrice = parseFloat(m.customPrice);
      isCustom = true;
      if (m.priceType === "按量") {
        cnyInput = cnyPrice;
        cnyOutput = 0; 
      } else {
        cnyInput = cnyPrice;
        cnyOutput = 0;
      }
      return { ...m, displayGroupRatio: ratioInfo.ratio, isWarning: false, cnyInput, cnyOutput, cnyPrice, displayRawInput: 0, displayRawOutput: 0, isCustom };
    }
    
    if (m.priceType === "按量") {
      const rawInWithGroup = m.rawInput * ratioInfo.ratio;
      const rawOutWithGroup = m.rawOutput * ratioInfo.ratio;
      cnyInput = rawInWithGroup * siteRate; cnyOutput = rawOutWithGroup * siteRate; cnyPrice = cnyInput;
      return { ...m, displayGroupRatio: ratioInfo.ratio, isWarning: ratioInfo.isWarning, cnyInput, cnyOutput, cnyPrice, displayRawInput: rawInWithGroup, displayRawOutput: rawOutWithGroup, isCustom };
    } else {
      const rawPriceWithGroup = m.rawInput * ratioInfo.ratio;
      cnyInput = rawPriceWithGroup * siteRate; cnyPrice = cnyInput;
      return { ...m, displayGroupRatio: ratioInfo.ratio, isWarning: ratioInfo.isWarning, cnyInput, cnyOutput: 0, cnyPrice, displayRawInput: rawPriceWithGroup, displayRawOutput: 0, isCustom };
    }
  });

  if (state.modelSearch.trim()) { const q = state.modelSearch.trim().toLowerCase(); list = list.filter(m => (m.modelName||"").toLowerCase().includes(q) || (m.siteName||"").toLowerCase().includes(q)); }
  if (state.providerFilter.length) list = list.filter(m => state.providerFilter.includes(getProvider(m.modelName)));
  if (state.siteFilter.length) list = list.filter(m => state.siteFilter.includes(m.siteName));
  if (state.priceTypeFilter.length) list = list.filter(m => state.priceTypeFilter.includes(m.priceType));
  if (state.onlyStarred) list = list.filter(m => m.isStarred);
  
  list.sort((a, b) => {
    if (a.isStarred !== b.isStarred) return b.isStarred ? 1 : -1;
    return (a.cnyPrice || 0) - (b.cnyPrice || 0);
  });

  if (!list.length) { wrap.innerHTML = `<div class="empty">暂无数据<br>点击右上角「更新价格」拉取，或更改筛选条件。</div>`; return; }
  
  const renderLimit = 200;
  const renderList = list.slice(0, renderLimit);

  wrap.innerHTML = renderList.map(m => {
    const warnClass = m.isWarning ? "warning" : "";
    const tagTitle = m.isWarning ? "接口倍率与手动设定冲突，点击查看" : "点击修改分组倍率";
    const customTag = m.isCustom ? `<span style="background:var(--accent);color:#fff;font-size:10px;padding:2px 4px;border-radius:4px;margin-left:4px;">手动价</span>` : '';
    
    let starHtml = m.isStarred ? '<span style="color:#000; font-size:16px; margin-right:2px;">★</span>' : '';
    let btnHtml = m.isStarred 
      ? `<button onclick="event.stopPropagation(); toggleModelStar('${m.id}')" style="margin-left:6px; font-size:10px; padding:1px 6px; border-radius:4px; border:1px solid #ccc; background:#f0f0f0; color:#999; cursor:pointer;">已关注</button>`
      : `<button onclick="event.stopPropagation(); toggleModelStar('${m.id}')" style="margin-left:6px; font-size:10px; padding:1px 6px; border-radius:4px; border:1px solid var(--border); background:transparent; color:var(--text-2); cursor:pointer;">关注</button>`;

    let html = `<div class="model-card" onclick="openModelDrawer('${m.siteId}', '${m.id}')">
      <div class="model-info">
        <div class="model-name" style="display:flex; align-items:center; flex-wrap:wrap;">
          ${starHtml}<span>${esc(m.modelName)}</span>${customTag}${btnHtml}
        </div>
        <div class="model-meta">
          ${esc(m.siteName)} | ${m.priceType}
          <span class="group-tag ${warnClass}" onclick="event.stopPropagation(); openGroupRatioModal('${m.siteId}', '${esc(m.siteName)}', '${esc(m.groupName||'默认')}', ${m.apiGroupRatio !== undefined ? m.apiGroupRatio : 'null'})" title="${tagTitle}">
            ${esc(m.groupName||'默认')} | ${m.displayGroupRatio}x ${m.isWarning ? '⚠️' : ''}
          </span>
        </div>
      </div>
      <div class="model-price" style="text-align:right;">`;
    if (m.priceType === "按量") {
      if (m.isCustom) {
        html += `手动价: ￥${(m.cnyInput || 0).toFixed(4)}<br><span style="font-size:11px;color:#999;font-weight:normal;">(覆盖接口数据)</span>`;
      } else {
        html += `输入: ￥${(m.cnyInput || 0).toFixed(4)} / 1M<br>输出: ￥${(m.cnyOutput || 0).toFixed(4)} / 1M<br><span style="font-size:11px;color:#999;font-weight:normal;">(额度: ${m.displayRawInput.toFixed(2)} / ${m.displayRawOutput.toFixed(2)})</span>`;
      }
    } else {
      html += `￥${(m.cnyInput || 0).toFixed(4)} / 次<br><span style="font-size:11px;color:#999;font-weight:normal;">${m.isCustom ? '(手动设定)' : `(额度: ${m.displayRawInput})`}</span>`;
    }
    html += `</div></div>`;
    return html;
  }).join("");
  
  if (list.length > renderLimit) {
    wrap.innerHTML += `<div style="text-align:center; font-size:12px; color:var(--text-2); padding:16px;">为保证流畅，仅显示前 ${renderLimit} 条数据。请使用搜索或筛选功能查看更精确的结果。</div>`;
  }
}

window.openModelDrawer = (siteId, modelId) => {
  const s = state.sites.find(x => x.id === siteId); if (!s) return;
  const tags = (s.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join("");
  
  let customPriceHtml = "";
  let deleteModelBtn = "";
  let deleteSiteModelsBtn = "";

  if (modelId) {
    const m = state.modelPrices.find(x => x.id === modelId);
    if (m) {
      const currentPrice = (m.customPrice !== undefined && m.customPrice !== null) ? m.customPrice : "";
      customPriceHtml = `
        <div class="field" style="margin-top:16px; border-top:1px dashed #eee; padding-top:16px;">
          <label style="color:var(--accent); font-weight:600;">手动修改此模型价格（留空恢复默认）</label>
          <input type="number" id="m-custom-price" value="${currentPrice}" placeholder="输入人民币价格，如 0.05" style="width:100%; padding:10px; border:1.5px solid var(--border); border-radius:var(--radius);">
        </div>
        <div class="btn-row" style="margin-top:8px;">
          <button class="btn danger" onclick="deleteModel('${modelId}')">🗑️ 删除此模型</button>
          <button class="btn primary" id="btnSaveCustomPrice" data-modelid="${modelId}">保存改价</button>
        </div>
      `;
    }
    deleteSiteModelsBtn = `
      <div style="margin-top:20px; padding-top:16px; border-top:1px dashed #eee;">
        <button class="btn danger" style="width:100%;" onclick="deleteAllSiteModels('${siteId}')">🗑️ 清空该站点所有模型</button>
      </div>
    `;
  }

  showModal(`
    <h3>来源站点</h3>
    <div class="card" style="margin-bottom:16px;">
      <div class="card-top"><div class="card-name">${esc(s.name)}</div></div>
      <div class="card-tags">${tags}</div>
      <div class="card-note">${esc(s.note || "暂无备注")}</div>
      <div class="btn-row" style="margin-top:12px;">
        <button class="btn primary" onclick="window.open('${esc(s.invite)}', '_blank')">前往注册 / 登录</button>
        <button class="btn" onclick="copyText('${esc(s.invite)}')">复制链接</button>
      </div>
    </div>
    ${customPriceHtml}
    ${deleteSiteModelsBtn}
    <div class="btn-row" style="margin-top:20px;"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);

  if (modelId) {
    const btnSave = document.getElementById("btnSaveCustomPrice");
    if (btnSave) {
      btnSave.onclick = () => {
        const val = document.getElementById("m-custom-price").value.trim();
        const idx = state.modelPrices.findIndex(x => x.id === modelId);
        if (idx >= 0) {
          if (val === "") delete state.modelPrices[idx].customPrice;
          else state.modelPrices[idx].customPrice = val;
          store.savePrices(state.modelPrices);
          closeModal();
          renderModelList();
          toast("价格已更新");
        }
      };
    }
  }
};

window.deleteModel = (modelId) => {
  if (!confirm("确定删除此模型？")) return;
  state.modelPrices = state.modelPrices.filter(x => x.id !== modelId);
  store.savePrices(state.modelPrices);
  closeModal();
  renderModelList();
  toast("模型已删除");
};

window.deleteAllSiteModels = (siteId) => {
  if (!confirm("⚠️ 确定要清空此站点的所有模型价格吗？")) return;
  state.modelPrices = state.modelPrices.filter(x => x.siteId !== siteId);
  store.savePrices(state.modelPrices);
  closeModal();
  renderModelList();
  toast("该站点模型已全部清空");
};

window.updateFetchDrawerUI = () => {
  const wrap = document.getElementById("fetchSiteList");
  const groupsWrap = document.getElementById("fetchGroupChips");
  if(!wrap || !groupsWrap) return;

  const groups = ["全部", ...new Set(state.sites.map(s => s.group))].filter(Boolean);
  groupsWrap.innerHTML = groups.map(g => {
    const isActive = state.fetchDrawerGroup === g;
    const groupSites = g === "全部" ? state.sites : state.sites.filter(s => s.group === g);
    const isAllSelected = groupSites.length > 0 && groupSites.every(s => state.fetchDrawerSelectedIds.has(s.id));
    return `<span class="chip ${isActive ? 'active' : ''}" data-group="${esc(g)}" style="position:relative;">${esc(g)}${isAllSelected && groupSites.length > 0 ? '<span style="position:absolute; top:-4px; right:-4px; width:8px; height:8px; background:#4caf50; border-radius:50%;"></span>' : ''}</span>`;
  }).join("");

  groupsWrap.querySelectorAll(".chip").forEach(c => { c.onclick = () => { state.fetchDrawerGroup = c.dataset.group; updateFetchDrawerUI(); }; });

  let displaySites = state.sites;
  if (state.fetchDrawerGroup !== "全部") displaySites = state.sites.filter(s => s.group === state.fetchDrawerGroup);

  if (!displaySites.length) {
    wrap.innerHTML = `<div style="text-align:center; color:#999; padding:20px; font-size:13px;">该分组下暂无站点</div>`;
  } else {
    wrap.innerHTML = displaySites.map(s => `
      <label style="display:flex; align-items:center; gap:8px; padding:8px 0; border-bottom:1px dashed #eee; cursor:pointer;">
        <input type="checkbox" class="f-check" value="${s.id}" ${state.fetchDrawerSelectedIds.has(s.id) ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--accent);">
        <span style="font-size:14px; flex:1;">${esc(s.name)} <span style="color:var(--text-2); font-size:12px;">(${esc(s.group||'未分组')})</span></span>
      </label>
    `).join("");
    wrap.querySelectorAll(".f-check").forEach(cb => {
      cb.onchange = (e) => {
        if (e.target.checked) state.fetchDrawerSelectedIds.add(e.target.value);
        else state.fetchDrawerSelectedIds.delete(e.target.value);
        updateFetchDrawerUI();
      };
    });
  }

  const btn = document.getElementById("btnExecuteFetch");
  if (btn) {
    btn.textContent = `开始更新 (已选 ${state.fetchDrawerSelectedIds.size} 个)`;
    btn.disabled = state.fetchDrawerSelectedIds.size === 0;
    btn.style.opacity = btn.disabled ? "0.5" : "1";
  }
};

window.openFetchPricesDrawer = () => {
  state.fetchDrawerGroup = "全部";
  state.fetchDrawerSelectedIds = new Set(state.sites.map(s => s.id));

  showModal(`
    <h3>更新价格</h3>
    <div style="margin-bottom:12px;">
      <div style="font-size:12px; color:var(--text-2); margin-bottom:6px;">按分组筛选</div>
      <div class="chip-row" id="fetchGroupChips"></div>
    </div>
    <div style="display:flex; gap:8px; margin-bottom:12px;">
      <button class="btn" style="flex:1; padding:6px; font-size:13px;" id="btnFetchSelectAll">全选当前列表</button>
      <button class="btn" style="flex:1; padding:6px; font-size:13px;" id="btnFetchDeselectAll">取消当前列表</button>
    </div>
    <div style="max-height:35vh; overflow-y:auto; margin-bottom:12px; background:var(--card-bg); border:1.5px solid var(--border); border-radius:var(--radius); padding:0 12px;" id="fetchSiteList"></div>
    <div style="font-size:12px; color:var(--danger); background:#fdf5f5; padding:8px; border-radius:4px; margin-bottom:12px; line-height:1.5;">💡 提示：部分站点可能因接口限制或网络问题导致拉取失败。更新失败将保留原有数据；更新成功但返回空列表，则会清空该站旧数据。</div>
    <div class="btn-row" style="margin-top:0;"><button class="btn" onclick="closeModal()">取消</button><button class="btn primary" id="btnExecuteFetch" onclick="executeFetchPrices()">开始更新</button></div>
  `);

  document.getElementById("btnFetchSelectAll").onclick = () => {
    let displaySites = state.sites;
    if (state.fetchDrawerGroup !== "全部") displaySites = state.sites.filter(s => s.group === state.fetchDrawerGroup);
    displaySites.forEach(s => state.fetchDrawerSelectedIds.add(s.id));
    updateFetchDrawerUI();
  };
  
  document.getElementById("btnFetchDeselectAll").onclick = () => {
    let displaySites = state.sites;
    if (state.fetchDrawerGroup !== "全部") displaySites = state.sites.filter(s => s.group === state.fetchDrawerGroup);
    displaySites.forEach(s => state.fetchDrawerSelectedIds.delete(s.id));
    updateFetchDrawerUI();
  };

  updateFetchDrawerUI();
};

window.executeFetchPrices = async () => {
  const selectedIds = [...state.fetchDrawerSelectedIds];
  if (!selectedIds.length) return toast("请至少选择一个站点");
  closeModal();
  const sitesToFetch = state.sites.filter(s => selectedIds.includes(s.id));
  const btn = document.getElementById("btnFetchPrices"); 
  btn.textContent = "拉取中…"; btn.disabled = true;
  let newPrices = []; let successIds = []; let failCount = 0;

  for (const s of sitesToFetch) {
    if (!s.apiEndpoint || ["manual", "deepseek", "siliconflow"].includes(s.siteType)) { failCount++; continue; }
    try {
      const url = s.apiEndpoint.replace(/\/+$/, "") + "/api/pricing";
      const controller = new AbortController(); const timeoutId = setTimeout(() => controller.abort(), 8000);
      const headers = {};
      if (s.accessToken) headers["Authorization"] = "Bearer " + s.accessToken;
      if (s.userId) headers["New-Api-User"] = s.userId;
      const res = await fetchWithProxy(url, { signal: controller.signal, headers }); 
      clearTimeout(timeoutId);
      
      if (res.ok) {
        const data = await res.json(); 
        const items = data.data || data.models || data;
        if (Array.isArray(items)) {
          items.forEach(item => {
            const modelName = item.model_name || item.model || item.id; 
            if(!modelName) return;
            const mRatio = parseFloat(item.model_ratio || item.ratio) || 0;
            const cRatio = parseFloat(item.completion_ratio) || mRatio;
            const mPrice = parseFloat(item.model_price || item.price);
            let groups = ["默认"];
            if (item.enable_groups && Array.isArray(item.enable_groups) && item.enable_groups.length > 0) groups = item.enable_groups;
            const groupRatios = item.group_ratio || {}; 

            groups.forEach(gName => {
              const apiGroupRatio = groupRatios[gName] !== undefined ? parseFloat(groupRatios[gName]) : null;
              const baseId = s.id + "_" + gName; 
              if (mRatio > 0) {
                const rawIn = mRatio * 2; const rawOut = rawIn * cRatio; 
                newPrices.push({ id: baseId + "_" + modelName + "_vol", siteId: s.id, siteName: s.name, modelName, groupName: gName, apiGroupRatio: apiGroupRatio, priceType: "按量", rawInput: rawIn, rawOutput: rawOut });
              } else if (!isNaN(mPrice) && mPrice > 0) {
                newPrices.push({ id: baseId + "_" + modelName + "_per", siteId: s.id, siteName: s.name, modelName, groupName: gName, apiGroupRatio: apiGroupRatio, priceType: "按次", rawInput: mPrice, rawOutput: 0 });
              }
            });
          });
          successIds.push(s.id);
        } else { failCount++; }
      } else { failCount++; }
    } catch (e) { failCount++; }
  }

  const newPricesWithCustom = newPrices.map(np => {
    const old = state.modelPrices.find(op => op.id === np.id);
    if (old) {
      if (old.customPrice !== undefined) np.customPrice = old.customPrice;
      if (old.isStarred) np.isStarred = true;
    }
    return np;
  });

  const remainPrices = state.modelPrices.filter(p => !successIds.includes(p.siteId));
  state.modelPrices = [...remainPrices, ...newPricesWithCustom];
  
  store.savePrices(state.modelPrices); renderModelList();
  btn.textContent = "↻ 更新价格"; btn.disabled = false;
  
  if (failCount > 0) toast(`更新完成！成功 ${successIds.length} 个，失败/跳过 ${failCount} 个`);
  else toast(`成功更新 ${successIds.length} 个站点价格`);
};

document.getElementById("btnFetchPrices").onclick = () => {
  if (!state.sites.length) return toast("你还没有添加任何站点");
  openFetchPricesDrawer();
};

document.getElementById("modelSearchInput").oninput = e => { state.modelSearch = e.target.value; renderModelList(); };

function openSettings() {
  if (!currentSettingsTemp) currentSettingsTemp = JSON.parse(JSON.stringify(state.settings)); 
  const temp = currentSettingsTemp;
  const w = temp.wallpaper || { type: "none", value: "", opacity: 0.82, blur: 0 };
  const presetColors = ["#e8e4dd","#d4d9d6","#cfd6dc","#e3d8d2","#dcd8d0","#d9d5d0"];
  const textColors = [{ name: '自动', val: 'auto' }, { name: '深色', val: 'dark' }, { name: '浅色', val: 'light' }];
  
  const textColorHtml = textColors.map(c => `<div class="text-color-opt ${temp.textMode === c.val ? 'active' : ''}" data-textmode="${c.val}">${c.name}</div>`).join("");

  const mask = document.getElementById("modalMask");
  mask.classList.add("show");
  mask.style.background = "var(--bg)";
  mask.style.alignItems = "flex-start";
  const box = document.getElementById("modalBox");
  box.style.borderRadius = "0";
  box.style.maxHeight = "100vh";
  box.style.height = "100vh";
  box.style.padding = "16px 16px 0 16px";

  box.innerHTML = `
    <h3 style="margin-bottom:20px;">设置</h3>
    <div class="settings-section"><h4>主题</h4><div class="theme-row"><button class="theme-btn ${temp.theme !== "mono" ? "active" : ""}" data-theme-btn="morandi">莫兰迪</button><button class="theme-btn ${temp.theme === "mono" ? "active" : ""}" data-theme-btn="mono">极简黑白</button></div></div>
    <div class="settings-section">
      <h4>文字颜色</h4>
      <div class="text-color-row" id="textColorPicker">${textColorHtml}</div>
      <div class="field" id="customTextColorField" style="display:${temp.textMode === 'custom' ? 'block' : 'none'}; margin-top:8px;"><label>自定义文字颜色</label><input type="color" id="s-custom-text-color" value="${temp.customTextColor || '#2d2b28'}" style="height:40px; padding:0; border:none; background:none;"></div>
    </div>
    <div class="settings-section"><h4>应用名称</h4><input id="s-appName" value="${esc(temp.appName)}" style="width:100%;padding:8px 10px;border:1.5px solid var(--border);border-radius:var(--radius);background:var(--card-bg) !important;color:var(--text) !important;"></div>
    <div class="settings-section">
      <h4>网络代理</h4>
      <div class="field">
        <div class="input-with-action">
          <input id="s-proxyUrl" type="password" value="${esc(temp.proxyUrl || '')}" placeholder="填入你的 Cloudflare Worker 地址">
          <button class="action-btn" onclick="const i=document.getElementById('s-proxyUrl'); i.type = i.type==='password' ? 'text' : 'password'; this.textContent = i.type==='password' ? '👁️' : '🔒';">👁️</button>
        </div>
        <div class="hint">不填将无法自动拉取。<a href="javascript:void(0)" id="btnShowTutorial" style="color:var(--accent)">点此查看免费配置教程</a></div>
      </div>
    </div>
    <div class="settings-section">
      <h4>分组与标签管理</h4>
      <div class="btn-row" style="margin-top:0;"><button class="btn" id="s-manage-groups">管理分组</button><button class="btn" id="s-manage-tags">管理标签</button></div>
    </div>
    <div class="settings-section">
      <h4>壁纸</h4>
      <div class="field"><label>类型</label><select id="s-wallType"><option value="none" ${w.type === "none" ? "selected" : ""}>无</option><option value="color" ${w.type === "color" ? "selected" : ""}>纯色</option><option value="image" ${w.type === "image" ? "selected" : ""}>图片 URL / 本地上传</option></select></div>
      <div class="field" id="colorField" style="display:${w.type === "color" ? "block" : "none"}"><label>选颜色</label><div class="color-row"><input type="color" id="s-wallColor" value="${/^#[0-9a-fA-F]{6}$/.test(w.value || "") ? w.value : "#e8e4dd"}"><div class="preset-colors" id="presetColors">${presetColors.map(c => `<div class="preset-color" data-color="${c}" style="background:${c}"></div>`).join("")}</div></div></div>
      <div class="field" id="valueField" style="display:${w.type === "image" ? "block" : "none"}"><label>图片链接</label><input id="s-wallValue" value="${esc(w.value && !w.value.startsWith('data:') ? w.value : '')}" placeholder="https://..."><div style="margin-top:8px"><input type="file" id="s-wallFile" accept="image/*" style="display:none"><button class="btn" style="width:100%;padding:8px;font-size:13px" onclick="document.getElementById('s-wallFile').click()">从相册选择图片</button></div></div>
      <div class="field"><label>背景模糊度：<span id="blurVal">${w.blur || 0}px</span></label><input type="range" id="s-blur" min="0" max="20" value="${w.blur || 0}" style="width:100%"></div>
      <div class="wall-preview" id="wallPreview"></div>
      <div class="field"><label>卡片不透明度：<span id="opVal">${Math.round((w.opacity || 0.82) * 100)}%</span></label><input type="range" id="s-opacity" min="40" max="100" value="${Math.round((w.opacity || 0.82) * 100)}" style="width:100%"></div>
    </div>
    <div class="settings-section">
      <h4>数据</h4>
      <div class="btn-row" style="margin-top:0"><button class="btn" id="s-export">导出存档</button><button class="btn" id="s-import">导入存档</button></div>
      <label class="check-row"><input type="checkbox" id="s-exportTokens"> 导出时包含访问令牌</label>
      <input type="file" id="s-file" accept="application/json" style="display:none">
    </div>
    
    <div class="settings-section" style="text-align:center; margin-top: 30px;">
      <div style="font-size:11px; color:var(--text-2); margin-top:12px; opacity:0.7;">
        <span id="hiddenVersionTrigger">藏山 ${APP_VERSION}</span><br>
        设计者：<span onclick="showContactModal()" style="color:var(--accent); cursor:pointer;">漆岐</span>
      </div>
    </div>
    
    <div class="btn-row" style="margin-top: 20px; flex-direction: column;">
      <button class="btn" id="s-check-update" style="width:100%; border-color:var(--accent); color:var(--accent); margin-bottom: 8px;">检查更新</button>
      <button class="btn danger" id="s-clear-data" style="width:100%;">清空所有数据</button>
    </div>
    
    <div class="btn-row" style="position:sticky; bottom:0; background:var(--bg); padding:12px 16px calc(12px + env(safe-area-inset-bottom)); z-index:10; margin:16px -16px 0 -16px; border-top:1px solid var(--border);"><button class="btn" id="s-close">关闭</button><button class="btn primary" id="s-save">保存设置</button></div>
  `;
  
  document.getElementById("s-check-update").onclick = () => checkAppUpdate(true);
  document.getElementById("s-manage-groups").onclick = () => openManageSettings('group', temp);
  document.getElementById("s-manage-tags").onclick = () => openManageSettings('tag', temp);
  document.getElementById("btnShowTutorial").onclick = showTutorial;
  
  document.querySelectorAll("[data-theme-btn]").forEach(b => { 
    b.onclick = () => { 
      temp.theme = b.dataset.themeBtn; 
      document.querySelectorAll("[data-theme-btn]").forEach(el => el.classList.remove("active")); b.classList.add("active");
      document.documentElement.setAttribute("data-theme", temp.theme === "mono" ? "mono" : "morandi");
    }; 
  });

  document.querySelectorAll(".text-color-opt").forEach(el => {
    el.onclick = () => {
      document.querySelectorAll(".text-color-opt").forEach(opt => opt.classList.remove("active")); el.classList.add("active");
      temp.textMode = el.dataset.textmode;
      document.getElementById("customTextColorField").style.display = temp.textMode === 'custom' ? 'block' : 'none';
      applyTempTextColor(temp);
    };
  });
  document.getElementById("s-custom-text-color").oninput = e => { temp.customTextColor = e.target.value; applyTempTextColor(temp); };
  
  function applyTempTextColor(t) {
    let mode = t.textMode;
    if (mode === 'auto') {
      const wTemp = t.wallpaper;
      if (wTemp.type === 'color' && wTemp.value && /^#[0-9a-fA-F]{6}$/.test(wTemp.value)) {
        const hex = wTemp.value.replace('#', ''); const r = parseInt(hex.substr(0, 2), 16); const g = parseInt(hex.substr(2, 2), 16); const b = parseInt(hex.substr(4, 2), 16);
        mode = ((r * 299) + (g * 587) + (b * 114)) / 1000 < 128 ? "light" : "dark";
      } else mode = "dark";
    }
    document.documentElement.setAttribute("data-text-mode", mode);
    if (mode === 'custom') document.documentElement.style.setProperty("--custom-text-color", t.customTextColor || "#2d2b28");
  }
  
  document.getElementById("s-appName").oninput = e => { temp.appName = e.target.value || "藏山"; };
  document.getElementById("s-proxyUrl").oninput = e => { temp.proxyUrl = e.target.value.trim(); };
  
  const preview = () => { 
    const type = document.getElementById("s-wallType").value; const opacity = parseInt(document.getElementById("s-opacity").value, 10) / 100; const blur = parseInt(document.getElementById("s-blur").value, 10);
    let value = ""; if (type === "color") value = document.getElementById("s-wallColor").value; else if (type === "image") { value = document.getElementById("s-wallValue").value.trim(); if (!value && temp.wallpaper.type === "image" && temp.wallpaper.value.startsWith('data:')) value = temp.wallpaper.value; } 
    temp.wallpaper = { type, value, opacity, blur }; 
    const el = document.getElementById("wallpaper");
    el.style.background = type === "color" && value ? value : type === "image" && value ? `url("${value}") center/cover no-repeat` : "transparent";
    el.style.filter = blur > 0 ? `blur(${blur}px)` : "none"; el.style.transform = blur > 0 ? `scale(${1 + blur/100})` : "scale(1)";
    document.documentElement.style.setProperty("--card-opacity", String(opacity));
    if (temp.textMode === 'auto') applyTempTextColor(temp);
    const pv = document.getElementById("wallPreview"); pv.style.background = type === "color" ? (value || "transparent") : type === "image" ? (value ? `url("${value}") center/cover no-repeat` : "transparent") : "transparent"; 
  };
  
  const typeSel = document.getElementById("s-wallType"); 
  typeSel.onchange = () => { const t = typeSel.value; document.getElementById("colorField").style.display = t === "color" ? "block" : "none"; document.getElementById("valueField").style.display = t === "image" ? "block" : "none"; preview(); };
  const colorInput = document.getElementById("s-wallColor"); colorInput.oninput = preview; colorInput.onchange = preview; 
  document.querySelectorAll("#presetColors .preset-color").forEach(el => { el.onclick = () => { colorInput.value = el.dataset.color; preview(); }; });
  document.getElementById("s-wallValue").oninput = preview;
  
  document.getElementById("s-wallFile").onchange = e => { 
    const file = e.target.files[0]; if(!file) return; const reader = new FileReader(); 
    reader.onload = (ev) => { const img = new Image(); img.onload = () => { const canvas = document.createElement("canvas"); const ctx = canvas.getContext("2d"); const MAX = 1280; let w = img.width, h = img.height; if (w > h) { if (w > MAX) { h *= MAX / w; w = MAX; } } else { if (h > MAX) { w *= MAX / h; h = MAX; } } canvas.width = w; canvas.height = h; ctx.drawImage(img, 0, 0, w, h); let q = 0.7; let d = canvas.toDataURL("image/jpeg", q); while (d.length > 400000 && q > 0.3) { q -= 0.1; d = canvas.toDataURL("image/jpeg", q); } document.getElementById("s-wallValue").value = d; preview(); }; img.src = ev.target.result; }; reader.readAsDataURL(file); 
  };
  document.getElementById("s-blur").oninput = e => { document.getElementById("blurVal").textContent = e.target.value + "px"; preview(); };
  document.getElementById("s-opacity").oninput = e => { document.getElementById("opVal").textContent = e.target.value + "%"; preview(); }; preview();
  
  document.getElementById("s-export").onclick = () => { 
    const includeTokens = document.getElementById("s-exportTokens").checked; 
    const sites = state.sites.map(x => { const copy = { ...x }; if (!includeTokens) { copy.accessToken = ""; copy.userId = ""; } return copy; }); 
    const data = { app: "藏山", version: 1, exportedAt: new Date().toISOString(), includesTokens: includeTokens, settings: temp, sites }; 
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }); 
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "cangshan-backup-" + todayStr() + ".json"; a.click(); URL.revokeObjectURL(a.href); 
    toast(includeTokens ? "已导出（含令牌）" : "已导出（不含令牌）"); 
  };
  
  document.getElementById("s-import").onclick = () => document.getElementById("s-file").click();
  document.getElementById("s-file").onchange = e => { 
    const f = e.target.files[0]; if (!f) return; const reader = new FileReader(); 
    reader.onload = () => { 
      try { 
        const data = JSON.parse(reader.result); if (!Array.isArray(data.sites)) throw new Error("格式不对"); if (!confirm(`导入 ${data.sites.length} 个站点？`)) return; 
        let preservedTokensCount = 0; data.sites.forEach(x => { if (!x.id) x.id = uid(); const idx = state.sites.findIndex(y => y.id === x.id); if (idx >= 0) { const oldSite = state.sites[idx]; if (!x.accessToken && oldSite.accessToken) { x.accessToken = oldSite.accessToken; preservedTokensCount++; } if (!x.userId && oldSite.userId) { x.userId = oldSite.userId; } state.sites[idx] = x; } else { state.sites.push(x); } }); 
        if (data.settings) { state.settings = Object.assign(state.settings, data.settings); store.saveSettings(state.settings); } 
        store.saveSites(state.sites); closeModal(); applyTheme(); applyWallpaper(); renderGroupFilter(); renderTagFilter(); renderList(); renderRegistry(); 
        toast("导入完成" + (preservedTokensCount > 0 ? `（保留 ${preservedTokensCount} 个令牌）` : "")); 
      } catch (err) { toast("导入失败：" + err.message); } 
    }; reader.readAsText(f); 
  };

  document.getElementById("s-clear-data").onclick = () => { if (confirm("⚠️ 警告：将永久删除所有数据！确定？")) { localStorage.clear(); if ('caches' in window) { caches.keys().then(names => { for (let name of names) caches.delete(name); }); } window.location.reload(); } };

  document.getElementById("s-close").onclick = () => { currentSettingsTemp = null; applyTheme(); applyWallpaper(); closeModal(true); };
  document.getElementById("s-save").onclick = () => { state.settings = temp; store.saveSettings(state.settings); currentSettingsTemp = null; applyTheme(); applyWallpaper(); renderGroupFilter(); renderTagFilter(); renderList(); closeModal(true); toast("保存成功"); };

  let clickCount = 0; let clickTimer = null;
  document.getElementById("hiddenVersionTrigger").onclick = () => {
    clickCount++; clearTimeout(clickTimer); clickTimer = setTimeout(() => { clickCount = 0; }, 1000); 
    if (clickCount >= 5) {
      clickCount = 0; const currentOverride = localStorage.getItem('axc_registry_override') || '';
      showModal(`
        <h3>开发者环境切换</h3>
        <div style="font-size:13px; margin-bottom:12px; line-height:1.6;">当前拉取地址：<br><span style="color:var(--accent); word-break:break-all;">${currentOverride || '默认（正式环境）'}</span></div>
        <div class="field"><label>自定义测试地址（清空并保存则恢复正式环境）</label><input type="text" id="dev-env-url" value="${currentOverride}" placeholder="填写测试环境地址" style="width:100%; padding:8px; border:1.5px solid var(--border); border-radius:6px;"></div>
        <div class="btn-row" style="margin-top:20px;"><button class="btn" onclick="closeModal(true)">取消</button><button class="btn primary" id="btnSaveDevEnv">保存并刷新</button></div>
      `);
      document.getElementById("btnSaveDevEnv").onclick = () => {
        const newUrl = document.getElementById("dev-env-url").value.trim();
        if (newUrl) { localStorage.setItem('axc_registry_override', newUrl); toast("已切至测试环境"); } else { localStorage.removeItem('axc_registry_override'); toast("已恢复正式环境"); }
        setTimeout(() => window.location.reload(), 1000);
      };
    }
  };
}

function openManageSettings(type, tempSettings) {
  const isGroup = type === 'group';
  const list = isGroup ? tempSettings.groups : tempSettings.tags;
  const title = isGroup ? '管理分组' : '管理标签';
  const listHtml = list.map((item, i) => `<div class="manage-item"><span>${item}</span><button onclick="deleteManageItemSettings('${type}', ${i})">删除</button></div>`).join("");
  showModal(`
    <h3>${title}</h3>
    <div class="field"><div style="display:flex; gap:8px;"><input type="text" id="m-new-name" placeholder="输入新名称..." style="flex:1;"><button class="btn primary" style="width:80px;" onclick="addManageItemSettings('${type}')">+ 添加</button></div></div>
    <div class="manage-list">${listHtml || '<div style="text-align:center;color:#999;padding:10px;">暂无数据</div>'}</div>
    <div class="btn-row" style="border:none;margin-top:20px;"><button class="btn" id="btnManageClose">关闭</button></div>
  `);
  window._tempManageSettings = tempSettings;
  document.getElementById("btnManageClose").onclick = () => { openSettings(); };
}

window.addManageItemSettings = (type) => {
  const val = document.getElementById("m-new-name").value.trim(); if (!val) return;
  const temp = window._tempManageSettings; const list = type === 'group' ? temp.groups : temp.tags;
  if (list.includes(val)) return alert("该项已存在！");
  list.push(val); openManageSettings(type, temp);
};

window.deleteManageItemSettings = (type, index) => {
  const temp = window._tempManageSettings; const isGroup = type === 'group'; const list = isGroup ? temp.groups : temp.tags; const itemName = list[index];
  if (isGroup) {
    const usedSites = state.sites.filter(s => s.group === itemName);
    if (usedSites.length > 0) {
      const otherGroups = temp.groups.filter(g => g !== itemName);
      showModal(`
        <h3>转移站点并删除分组</h3>
        <div style="font-size:13px; margin-bottom:12px; color:var(--text-2); line-height:1.6;">该分组下有 <b>${usedSites.length}</b> 个站点正在使用。<br>请选择要将这些站点转移到哪个分组：</div>
        <div class="field" style="margin-top:12px;"><input type="text" id="transfer-target-group" list="transferGroupList" placeholder="选择或输入新的分组名称" value="${otherGroups[0] || ''}" style="width:100%; padding:10px; border:1.5px solid var(--border); border-radius:6px;"><datalist id="transferGroupList">${otherGroups.map(g => `<option value="${esc(g)}">`).join("")}</datalist></div>
        <div class="btn-row" style="margin-top:20px;"><button class="btn" id="btnTransferCancel">取消</button><button class="btn primary" id="btnTransferConfirm">确认转移并删除</button></div>
      `);
      document.getElementById("btnTransferCancel").onclick = () => openManageSettings(type, temp);
      document.getElementById("btnTransferConfirm").onclick = () => {
        const targetGroup = document.getElementById("transfer-target-group").value.trim();
        if (!targetGroup) { toast("请选择或输入目标分组"); return; }
        usedSites.forEach(s => { s.group = targetGroup; }); store.saveSites(state.sites); 
        if (!temp.groups.includes(targetGroup)) temp.groups.push(targetGroup);
        const realIndex = temp.groups.indexOf(itemName); if (realIndex > -1) temp.groups.splice(realIndex, 1);
        renderList(); openManageSettings(type, temp); toast("已成功转移站点并删除分组");
      };
      return;
    }
  }
  const usedCount = state.sites.filter(s => s.tags && s.tags.includes(itemName)).length;
  let confirmMsg = `确定删除 ${isGroup ? '分组' : '标签'}「${itemName}」？`;
  if (!isGroup && usedCount > 0) confirmMsg = `该标签正在被 ${usedCount} 个站点使用。\n删除后将移除这些站点的标签。\n确定？`;
  if (!confirm(confirmMsg)) return;
  list.splice(index, 1);
  if (!isGroup) {
    state.sites.forEach(s => { if (s.tags) s.tags = s.tags.filter(t => t !== itemName); });
    store.saveSites(state.sites); renderList(); 
  }
  openManageSettings(type, temp);
};

function getContactHtml() {
  let html = '';
  if (Array.isArray(REGISTRY.contact)) {
    REGISTRY.contact.forEach(c => {
      if (!c.label || !c.value) return;
      let valHtml = (c.value.startsWith('http://') || c.value.startsWith('https://')) ? `<a href="${esc(c.value)}" target="_blank">${esc(c.value)}</a> <button class="mini-btn" onclick="copyText('${esc(c.value)}')" style="padding:0 4px; font-size:11px;">复制</button>` : `${esc(c.value)} <button class="mini-btn" onclick="copyText('${esc(c.value)}')" style="padding:0 4px; font-size:11px;">复制</button>`;
      html += `<div style="margin-bottom:4px;"><span style="color:var(--text-2);">${esc(c.label)}：</span>${valHtml}</div>`;
    });
  }
  return html;
}

window.showContactModal = () => {
  const html = getContactHtml();
  showModal(`
    <h3>联系作者（设计者：漆岐）</h3>
    <div style="font-size:13px; line-height:1.8; margin-bottom:16px;">${html || '<div style="color:#999;">暂未配置联系方式</div>'}</div>
    <div class="btn-row"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);
};

function showTutorial() {
  showModal(`
    <h3>使用教程</h3>
    <div style="display:flex; gap:8px; margin-bottom:16px;">
      <button class="btn primary" style="flex:1; font-size:13px;" onclick="document.getElementById('tut1').style.display='block';document.getElementById('tut2').style.display='none';">余额与比例</button>
      <button class="btn" style="flex:1; font-size:13px;" onclick="document.getElementById('tut1').style.display='none';document.getElementById('tut2').style.display='block';">配置免费代理</button>
    </div>
    <div id="tut1" style="font-size:13px; line-height:1.6; color:var(--text-2);">
      <div style="color:#b57b7b; background:#fdf5f5; padding:8px; border-radius:6px; margin-bottom:12px; font-size:12px;">⚠️ 注意：本工具的自动拉取余额和拉取模型功能依赖 Cloudflare 代理。由于网络环境限制，点击刷新拉取时，请务必确保开启了网络代理。如果未开启导致拉取失败，请直接在上方编辑框中手动填写余额。</div>
      <b>一、余额换算：用于首页显示真实余额</b><br>中转站接口返回的余额数据通常是底层的“Quota（配额）”，数值极大。需要通过除法将其转换为真实的金额。<br>1. <b>默认情况</b>：大多数标准站点的换算比例默认为 500000（即 1 额度 = 500000 quota）。<br>2. <b>自定义计算</b>：如果拉取的金额与实际不符，请使用以下公式自行计算：<br><code>接口拉取的原始 Quota ÷ 网页显示的真实金额 = 换算比例</code><br>*(例如：接口拉回 74737，网页实际余额为 1976.43 元，则 74737 ÷ 1976.43 ＝ 37.814。此时在“换算比例”填入 37.814 即可。此比例仅用于让首页卡片显示正确的余额金额。)*<br><br>
      <b>二、模型单价换算：用于模型比价</b><br>在“模型”页面中，接口拉取到的模型价格通常是“站点自定义额度”（如：12额度/次）或“倍率”（如：倍率 600）。需要通过乘法将其折算为人民币。<br>1. <b>自定义额度计算</b>：参考站点的充值比例。如果充值 0.5 元可获得 100 额度，说明 1 额度 = 0.005 元。在“人民币换算比例”中填入 0.005，系统会将 12额度/次 自动计算为 0.06 元。<br>2. <b>倍率计算</b>：大部分站点的标准倍率换算为 1 倍率 = 0.002 元。填入 0.002 即可。<br>*(此比例仅用于模型比价页面的价格排序。)*
    </div>
    <div id="tut2" style="display:none; font-size:13px; line-height:1.6; color:var(--text-2);">
      <div style="color:#b57b7b; background:#fdf5f5; padding:8px; border-radius:6px; margin-bottom:12px; font-size:12px;">⚠️ 注意：注册和配置 Cloudflare Worker 的过程中，请确保你的网络代理处于开启状态，否则可能无法正常访问其控制台或无法部署成功。</div>
      <p>由于浏览器的跨域安全限制，前端网页无法直接拉取其他站点的余额。你需要免费配置一个 Cloudflare Worker 作为中转代理。</p>
      <b>【第一步：注册并创建 Worker】</b><br>1. 访问并登录 Cloudflare 官网 (dash.cloudflare.com)。<br>2. 在左侧菜单栏找到并点击 “Workers & Pages”。<br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%861.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br>3. 点击 “Create application” 按钮，选择 “Create Worker”。<br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%862.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%863.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br>4. 保持默认或随便起一个名字（例如 my-proxy），点击 “Deploy” 部署。<br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%864.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br><br>
      <b>【第二步：粘贴代理代码】</b><br>1. 部署完成后，点击页面上的 “Edit code” 按钮进入代码编辑界面。<br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%865.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br>2. 将左侧代码框里默认的代码全部删除。<br>3. 复制下方提供的代理代码，粘贴进去，然后点击右上角的 “Save and deploy” 部署。<br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%866.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br>
      <div style="background:#2d2b28; color:#fff; padding:10px; border-radius:6px; font-family:monospace; font-size:11px; overflow-x:auto; white-space:pre; margin:8px 0;">export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': '*' } });
    const url = new URL(request.url);
    const targetUrl = url.searchParams.get('target');
    if (!targetUrl) return new Response('Missing', { status: 400 });
    const modifiedRequest = new Request(targetUrl, request);
    modifiedRequest.headers.delete('Origin'); modifiedRequest.headers.delete('Referer');
    try {
      const response = await fetch(modifiedRequest);
      const newResponse = new Response(response.body, response);
      newResponse.headers.set('Access-Control-Allow-Origin', '*');
      return newResponse;
    } catch (e) { return new Response(e.message, { status: 500, headers: { 'Access-Control-Allow-Origin': '*' } }); }
  }
};</div><br>
      <b>【第三步：填入代理地址】</b><br>部署成功后，页面上方会显示一个类似 https://xxx.workers.dev 的网址。<br>1. 复制这个网址。<br><img src="https://1435398813yutang-blip.github.io/tuchuang/%E4%BB%A3%E7%90%867.jpg" style="max-width:100%; border-radius:6px; margin:8px 0; border:1px solid var(--border);"><br>2. 回到 API小仓库的 “设置” 页面。<br>3. 将网址粘贴到 “网络代理” 输入框中，保存即可。
    </div>
    <div class="btn-row"><button class="btn" onclick="closeModal()">关闭</button></div>
  `);
}

function showModal(html) { 
  const mask = document.getElementById("modalMask"); 
  document.getElementById("modalBox").innerHTML = html; 
  mask.classList.add("show"); 
  if (!document.getElementById("s-save")) {
    mask.style.background = "rgba(0,0,0,.3)";
    mask.style.alignItems = "flex-end";
    const box = document.getElementById("modalBox");
    box.style.borderRadius = "12px 12px 0 0";
    box.style.maxHeight = "88vh";
    box.style.height = "auto";
    box.style.padding = "16px";
  }
}
function closeModal(isSettings = false) { 
  const mask = document.getElementById("modalMask"); 
  mask.classList.remove("show"); 
  document.getElementById("modalBox").innerHTML = ""; 
  if (isSettings) {
    mask.style.background = "rgba(0,0,0,.3)";
    mask.style.alignItems = "flex-end";
    const box = document.getElementById("modalBox");
    box.style.borderRadius = "12px 12px 0 0";
    box.style.maxHeight = "88vh";
    box.style.height = "auto";
    box.style.padding = "16px";
  }
}
let toastTimer = null;
function toast(msg) { const el = document.getElementById("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 1800); }

function bindEvents() {
  document.querySelectorAll(".nav-item").forEach(n => n.onclick = () => switchTab(n.dataset.tab));
  
  document.getElementById("btnNotice").onclick = () => {
    const readList = store.getReadNotices(); const contactHtml = getContactHtml();
    let html = `<h3>公告</h3>`;
    if (contactHtml) {
      html += `
        <div class="notice-contact" style="padding:0; overflow:hidden; margin-bottom:12px;">
          <div id="contactToggle" style="padding:12px; cursor:pointer; display:flex; justify-content:space-between; align-items:center;">
            <b style="font-size:13px; color:var(--text);">联系方式（点击展开）</b>
            <span id="contactArrow" style="font-size:10px; color:var(--text-2); transition:transform 0.2s; transform:rotate(-90deg);">▼</span>
          </div>
          <div id="contactBody" style="display:none; padding:0 12px 12px 12px; border-top:1px dashed var(--border);">
            <div style="margin-top:8px;">${contactHtml}</div>
          </div>
        </div>
      `;
    }
    let notices = (REGISTRY.notice || []).map((n, i) => ({ ...n, originalIndex: i }));
    notices.sort((a, b) => { const pinA = a.isPinned ? 1 : 0; const pinB = b.isPinned ? 1 : 0; if (pinA !== pinB) return pinB - pinA; const dateComp = (b.date || "").localeCompare(a.date || ""); if (dateComp !== 0) return dateComp; return b.originalIndex - a.originalIndex; });
    const newReadList = [...readList];
    if (notices.length === 0) html += `<div class="empty" style="padding:20px;">暂无公告</div>`;
    notices.forEach(n => { 
      const pinHtml = n.isPinned ? '<span style="background:var(--danger);color:#fff;font-size:10px;padding:2px 4px;border-radius:4px;">置顶</span>' : '';
      const noticeId = n.date + "_" + n.title; const isRead = readList.includes(noticeId); if (!isRead) newReadList.push(noticeId);
      const expandedClass = isRead ? "" : "expanded";
      html += `<div class="notice-card ${expandedClass}" data-id="${esc(noticeId)}">
        <div class="notice-header">
          <div class="left-part">${pinHtml}<span class="notice-title">${esc(n.title)}</span></div>
          <div style="display:flex; align-items:center; gap:8px;"><span class="notice-date">${esc(n.date)}</span><span class="notice-arrow">▼</span></div>
        </div>
        <div class="notice-content">${linkify(n.content)}</div>
      </div>`; 
    });
    html += `<div class="btn-row"><button class="btn" id="btnCloseNotice">关闭</button></div>`;
    showModal(html); 
    
    if (document.getElementById("contactToggle")) {
      document.getElementById("contactToggle").onclick = () => {
        const body = document.getElementById("contactBody"); const arrow = document.getElementById("contactArrow");
        if (body.style.display === "none") { body.style.display = "block"; arrow.style.transform = "rotate(0deg)"; } else { body.style.display = "none"; arrow.style.transform = "rotate(-90deg)"; }
      };
    }
    document.querySelectorAll(".notice-header").forEach(header => { header.onclick = () => { header.parentElement.classList.toggle("expanded"); }; });
    store.saveReadNotices(newReadList); document.getElementById("noticeBadge").style.display = "none";
    document.getElementById("btnCloseNotice").onclick = closeModal;
  };

  document.getElementById("btnSearch").onclick = () => { const bar = document.getElementById("searchBar"); bar.classList.toggle("show"); if (bar.classList.contains("show")) document.getElementById("searchInput").focus(); };
  document.getElementById("btnCloseSearch").onclick = () => { document.getElementById("searchBar").classList.remove("show"); document.getElementById("searchInput").value = ""; state.search = ""; renderList(); renderRegistry(); };
  document.getElementById("searchInput").oninput = e => { state.search = e.target.value; renderList(); renderRegistry(); };
  document.getElementById("btnSettings").onclick = openSettings;
  document.getElementById("btnAdd").onclick = () => openSiteForm(null);
  document.getElementById("sortSelect").value = state.settings.sortMode || "custom";
  document.getElementById("sortSelect").onchange = e => { state.settings.sortMode = e.target.value; store.saveSettings(state.settings); renderList(); };
  document.getElementById("filterToggle").onclick = () => { state.settings.filterCollapsed = !state.settings.filterCollapsed; store.saveSettings(state.settings); updateFilterUI(); };
  document.getElementById("regFilterToggle").onclick = () => { state.settings.regFilterCollapsed = !state.settings.regFilterCollapsed; store.saveSettings(state.settings); updateRegFilterUI(); };
  document.getElementById("modelFilterToggle").onclick = () => { state.settings.modelFilterCollapsed = !state.settings.modelFilterCollapsed; store.saveSettings(state.settings); updateModelFilterUI(); };
  
  // 增加只看星标开关逻辑
  const starFilterEl = document.getElementById("modelStarFilter");
  if (starFilterEl) {
    starFilterEl.onclick = () => {
      state.onlyStarred = !state.onlyStarred;
      starFilterEl.className = `chip ${state.onlyStarred ? "active" : ""}`;
      renderModelList();
    };
  }

  const panel = document.getElementById("registryPanel"); const entryBtn = document.getElementById("btnRegistry");
  entryBtn.onclick = () => { panel.hidden = !panel.hidden; if (panel.hidden) entryBtn.classList.remove("open"); else { entryBtn.classList.add("open"); renderRegistry(); } };
  document.getElementById("regClose").onclick = () => { panel.hidden = true; entryBtn.classList.remove("open"); renderRegistry(); };
  
  document.getElementById("modalMask").onclick = e => { 
    if (e.target.id === "modalMask") { 
      if (document.getElementById("s-save")) { currentSettingsTemp = null; applyTheme(); applyWallpaper(); closeModal(true); }
      else closeModal(); 
    }
  };

  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") fetchLatestRegistry(true); });
}

init();
