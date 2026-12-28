import './styles/admin.css';
import { POLAROID_API_BASE } from './api/polaroidClient.js';

const TOKEN_STORAGE_KEY = 'christmas_tree_admin_token';
const VIEW_PREF_KEY = 'christmas_tree_admin_view';
const PAGE_SIZE_PREF_KEY = 'christmas_tree_admin_page_size';

function readPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writePref(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // ignore storage errors
  }
}

const initialView = ['list', 'grid', 'marquee'].includes(readPref(VIEW_PREF_KEY, 'grid'))
  ? readPref(VIEW_PREF_KEY, 'grid')
  : 'grid';
const initialPageSize = [12, 24, 48].includes(Number(readPref(PAGE_SIZE_PREF_KEY, '12')))
  ? Number(readPref(PAGE_SIZE_PREF_KEY, '12'))
  : 12;

const state = {
  token: '',
  items: [],
  total: 0,
  page: 1,
  pageSize: initialPageSize,
  viewMode: initialView, // 'list' | 'grid' | 'marquee'
  marqueePaused: false,
  marqueeSpeed: 'normal', // 'slow' | 'normal' | 'fast'
  query: '',
  ownerFilter: '',
  selectedIds: new Set(),
  activePreviewItem: null,
  loading: false
};

const els = {
  loginView: document.getElementById('login-view'),
  dashboardView: document.getElementById('dashboard-view'),
  loginForm: document.getElementById('login-form'),
  passwordInput: document.getElementById('admin-password'),
  loginError: document.getElementById('login-error'),
  btnLogin: document.getElementById('btn-login'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnLogout: document.getElementById('btn-logout'),
  statTotal: document.getElementById('stat-total'),
  statOwners: document.getElementById('stat-owners'),
  statSize: document.getElementById('stat-size'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  viewTabs: Array.from(document.querySelectorAll('.view-tab')),
  batchBar: document.getElementById('batch-bar'),
  chkSelectAll: document.getElementById('chk-select-all'),
  btnBatchDelete: document.getElementById('btn-batch-delete'),
  selectedCount: document.getElementById('selected-count'),
  statusBanner: document.getElementById('status-banner'),
  grid: document.getElementById('polaroid-grid'),
  marqueeView: document.getElementById('marquee-view'),
  marqueeLanes: document.getElementById('marquee-lanes'),
  btnMarqueeToggle: document.getElementById('btn-marquee-toggle'),
  marqueeSpeed: document.getElementById('marquee-speed'),
  emptyState: document.getElementById('empty-state'),
  pagination: document.getElementById('pagination'),
  pageInfo: document.getElementById('page-info'),
  pageSizeSelect: document.getElementById('page-size-select'),
  pageNumbers: document.getElementById('page-numbers'),
  btnFirstPage: document.getElementById('btn-first-page'),
  btnPrevPage: document.getElementById('btn-prev-page'),
  btnNextPage: document.getElementById('btn-next-page'),
  btnLastPage: document.getElementById('btn-last-page'),
  previewModal: document.getElementById('preview-modal'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  modalImg: document.getElementById('modal-img'),
  modalNote: document.getElementById('modal-note'),
  modalDetails: document.getElementById('modal-details'),
  btnModalDelete: document.getElementById('btn-modal-delete'),
  toast: document.getElementById('admin-toast')
};

let toastTimer = null;

function showToast(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.hidden = false;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(isoStr) {
  if (!isoStr) return '-';
  try {
    return new Date(isoStr).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return isoStr;
  }
}

function setToken(token) {
  state.token = token || '';
  try {
    if (state.token) sessionStorage.setItem(TOKEN_STORAGE_KEY, state.token);
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage restrictions
  }
}

function showLogin(errorMsg = '') {
  setToken('');
  els.dashboardView.hidden = true;
  els.loginView.hidden = false;
  if (errorMsg) {
    els.loginError.textContent = errorMsg;
    els.loginError.hidden = false;
  } else {
    els.loginError.hidden = true;
  }
  els.passwordInput.value = '';
  els.passwordInput.focus();
}

function showDashboard() {
  els.loginView.hidden = true;
  els.dashboardView.hidden = false;
  syncViewTabs();
  if (els.pageSizeSelect) els.pageSizeSelect.value = String(state.pageSize);
}

function syncViewTabs() {
  els.viewTabs.forEach((tab) => {
    const active = tab.dataset.view === state.viewMode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  els.batchBar.hidden = state.viewMode === 'marquee';
}

async function adminFetch(path, options = {}) {
  const res = await fetch(`${POLAROID_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${state.token}`,
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showLogin('登录已失效，请重新输入管理员密码');
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

function updateSelectionUi() {
  const count = state.selectedIds.size;
  els.selectedCount.textContent = String(count);
  els.btnBatchDelete.disabled = count === 0;
  els.chkSelectAll.checked = state.items.length > 0 && state.items.every((item) => state.selectedIds.has(item.id));
}

function openPreview(item) {
  state.activePreviewItem = item;
  els.modalImg.src = item.imageUrl;
  els.modalNote.textContent = item.note ? `「${item.note}」` : '（无手写备注）';
  els.modalDetails.innerHTML = [
    `用户 ID：${item.ownerId}`,
    `来源 IP：${item.clientIp || '未知'}`,
    `墨水样式：${item.noteColor === 'black' ? '墨黑' : '烫金'} · 体积：${formatBytes(item.fileSize)}`,
    `上传时间：${formatTime(item.createdAt)}`
  ].join('<br>');
  els.previewModal.hidden = false;
}

function closePreview() {
  state.activePreviewItem = null;
  els.previewModal.hidden = true;
  els.modalImg.removeAttribute('src');
}

function renderStatusBanner() {
  if (state.ownerFilter) {
    els.statusBanner.innerHTML = '';
    const text = document.createTextNode(`当前筛选用户：${state.ownerFilter}`);
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn btn-ghost btn-sm';
    clearBtn.textContent = '查看全部用户';
    clearBtn.addEventListener('click', () => {
      state.ownerFilter = '';
      state.page = 1;
      loadPolaroids();
    });
    els.statusBanner.append(text, clearBtn);
    els.statusBanner.hidden = false;
  } else {
    els.statusBanner.hidden = true;
  }
}

function buildPageList(current, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);
  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('...');
  pages.push(totalPages);
  return pages;
}

function renderPagination() {
  if (state.total <= 0) {
    els.pagination.hidden = true;
    return;
  }
  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  els.pagination.hidden = false;
  els.pageInfo.textContent = `第 ${state.page} / ${totalPages} 页 · 共 ${state.total} 条`;

  els.btnFirstPage.disabled = state.page <= 1;
  els.btnPrevPage.disabled = state.page <= 1;
  els.btnNextPage.disabled = state.page >= totalPages;
  els.btnLastPage.disabled = state.page >= totalPages;

  els.pageNumbers.innerHTML = '';
  const list = buildPageList(state.page, totalPages);
  for (const entry of list) {
    if (entry === '...') {
      const span = document.createElement('span');
      span.className = 'page-ellipsis';
      span.textContent = '…';
      els.pageNumbers.appendChild(span);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `page-num-btn${entry === state.page ? ' is-active' : ''}`;
      btn.textContent = String(entry);
      btn.disabled = entry === state.page;
      btn.addEventListener('click', () => {
        state.page = entry;
        loadPolaroids();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      els.pageNumbers.appendChild(btn);
    }
  }
}

function renderGridOrList() {
  els.marqueeView.hidden = true;
  els.grid.hidden = false;
  els.grid.classList.toggle('is-list-view', state.viewMode === 'list');
  els.grid.innerHTML = '';

  for (const item of state.items) {
    const card = document.createElement('article');
    card.className = 'polaroid-card';

    const media = document.createElement('div');
    media.className = 'card-media';

    const img = document.createElement('img');
    img.src = item.imageUrl;
    img.alt = item.note || '用户拍立得';
    img.loading = 'lazy';
    img.addEventListener('click', () => openPreview(item));

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'card-checkbox';
    chk.setAttribute('aria-label', '选择拍立得');
    chk.addEventListener('change', () => {
      if (chk.checked) state.selectedIds.add(item.id);
      else state.selectedIds.delete(item.id);
      card.classList.toggle('is-selected', chk.checked);
      updateSelectionUi();
    });

    const badge = document.createElement('span');
    badge.className = `ink-badge${item.noteColor === 'black' ? ' ink-black' : ''}`;
    badge.textContent = item.noteColor === 'black' ? '墨黑' : '烫金';

    media.append(img, chk, badge);

    const body = document.createElement('div');
    body.className = 'card-body';

    const infoGroup = document.createElement('div');
    infoGroup.className = 'card-info-group';

    const note = document.createElement('div');
    note.className = `card-note${item.note ? '' : ' is-empty'}`;
    note.textContent = item.note || '无手写备注';

    const meta = document.createElement('div');
    meta.className = 'card-meta';

    const ownerBtn = document.createElement('button');
    ownerBtn.type = 'button';
    ownerBtn.className = 'owner-chip';
    ownerBtn.title = '点击按该用户筛选';
    ownerBtn.textContent = `用户: ${item.ownerId}`;
    ownerBtn.addEventListener('click', () => {
      state.ownerFilter = item.ownerId;
      state.page = 1;
      loadPolaroids();
    });

    const ipRow = document.createElement('button');
    ipRow.type = 'button';
    ipRow.className = 'owner-chip';
    ipRow.style.color = 'rgba(245, 239, 227, 0.72)';
    ipRow.title = item.clientIp ? '点击按该 IP 搜索' : '';
    ipRow.textContent = `IP: ${item.clientIp || '未知'}`;
    if (item.clientIp) {
      ipRow.addEventListener('click', () => {
        els.searchInput.value = item.clientIp;
        state.query = item.clientIp;
        state.page = 1;
        els.btnClearSearch.hidden = false;
        loadPolaroids();
      });
    } else {
      ipRow.disabled = true;
      ipRow.style.cursor = 'default';
    }

    const timeRow = document.createElement('span');
    timeRow.textContent = `${formatTime(item.createdAt)} · ${formatBytes(item.fileSize)}`;

    meta.append(ownerBtn, ipRow, timeRow);
    infoGroup.append(note, meta);

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'btn btn-ghost btn-sm';
    viewBtn.textContent = '查看';
    viewBtn.addEventListener('click', () => openPreview(item));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', () => handleDeleteOne(item));

    actions.append(viewBtn, delBtn);
    body.append(infoGroup, actions);
    card.append(media, body);
    els.grid.appendChild(card);
  }
}

function getMarqueeBaseSeconds() {
  if (state.marqueeSpeed === 'slow') return 46;
  if (state.marqueeSpeed === 'fast') return 18;
  return 30;
}

function renderMarqueeWall() {
  els.grid.hidden = true;
  els.marqueeView.hidden = false;
  els.marqueeLanes.innerHTML = '';
  els.marqueeLanes.classList.toggle('is-paused', state.marqueePaused);
  els.btnMarqueeToggle.textContent = state.marqueePaused ? '继续滚动' : '暂停滚动';

  const laneCount = state.items.length >= 6 ? 3 : state.items.length >= 2 ? 2 : 1;
  const buckets = Array.from({ length: laneCount }, () => []);
  state.items.forEach((item, idx) => {
    buckets[idx % laneCount].push(item);
  });

  const baseSec = getMarqueeBaseSeconds();

  buckets.forEach((laneItems, laneIdx) => {
    if (!laneItems.length) return;
    // Repeat items until one half-track is wide enough for seamless looping on both mobile & desktop
    const minCopies = Math.max(2, Math.ceil(8 / laneItems.length));
    const singleHalf = [];
    for (let c = 0; c < minCopies; c += 1) {
      singleHalf.push(...laneItems);
    }
    const doubled = [...singleHalf, ...singleHalf];

    const lane = document.createElement('div');
    lane.className = `marquee-lane${laneIdx % 2 === 1 ? ' is-reverse' : ''}`;

    const track = document.createElement('div');
    track.className = 'marquee-track';
    const duration = Math.round(baseSec * (1 + laneIdx * 0.14) * Math.max(0.8, singleHalf.length / 8));
    track.style.setProperty('--marquee-duration', `${duration}s`);

    for (const item of doubled) {
      const cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = 'marquee-polaroid';
      cardBtn.addEventListener('click', () => openPreview(item));

      const img = document.createElement('img');
      img.src = item.imageUrl;
      img.alt = item.note || '拍立得';
      img.loading = 'lazy';

      const cap = document.createElement('div');
      cap.className = `marquee-caption${item.noteColor === 'gold' ? ' ink-gold' : ''}`;
      cap.textContent = item.note || 'Merry Christmas';

      const sub = document.createElement('div');
      sub.className = 'marquee-sub';
      sub.textContent = `${item.clientIp || item.ownerId} · ${formatTime(item.createdAt)}`;

      cardBtn.append(img, cap, sub);
      track.appendChild(cardBtn);
    }

    lane.appendChild(track);
    els.marqueeLanes.appendChild(lane);
  });
}

function renderContent() {
  state.selectedIds.clear();
  updateSelectionUi();
  syncViewTabs();
  renderStatusBanner();

  if (!state.items.length) {
    els.grid.hidden = true;
    els.marqueeView.hidden = true;
    els.emptyState.hidden = false;
    renderPagination();
    return;
  }

  els.emptyState.hidden = true;
  if (state.viewMode === 'marquee') {
    renderMarqueeWall();
  } else {
    renderGridOrList();
  }
  renderPagination();
}

async function loadPolaroids() {
  if (state.loading || !state.token) return;
  state.loading = true;
  els.btnRefresh.disabled = true;
  try {
    const offset = (state.page - 1) * state.pageSize;
    const qs = new URLSearchParams({
      limit: String(state.pageSize),
      offset: String(offset)
    });
    if (state.query) qs.set('q', state.query);
    if (state.ownerFilter) qs.set('ownerId', state.ownerFilter);

    const data = await adminFetch(`/admin/polaroids?${qs.toString()}`, { method: 'GET' });
    state.items = Array.isArray(data.items) ? data.items : [];
    state.total = Number(data.total) || 0;

    const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
    if (state.page > totalPages && state.total > 0) {
      state.page = totalPages;
      state.loading = false;
      els.btnRefresh.disabled = false;
      return loadPolaroids();
    }

    if (data.stats) {
      els.statTotal.textContent = String(data.stats.totalCount || 0);
      els.statOwners.textContent = String(data.stats.ownerCount || 0);
      els.statSize.textContent = formatBytes(data.stats.totalBytes || 0);
    }

    renderContent();
  } catch (err) {
    if (err.message !== 'Unauthorized') {
      showToast(err.message || '加载失败');
    }
  } finally {
    state.loading = false;
    els.btnRefresh.disabled = false;
  }
}

async function handleDeleteOne(item) {
  const label = item.note ? `「${item.note}」` : item.id.slice(0, 8);
  if (!window.confirm(`确定永久删除这张拍立得（${label}）吗？删除后用户端也将同步移除。`)) {
    return;
  }
  try {
    await adminFetch(`/admin/polaroids/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    if (state.activePreviewItem?.id === item.id) closePreview();
    showToast('已删除拍立得');
    await loadPolaroids();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || '删除失败');
  }
}

async function handleBatchDelete() {
  const ids = Array.from(state.selectedIds);
  if (!ids.length) return;
  if (!window.confirm(`确定永久删除选中的 ${ids.length} 张拍立得吗？删除后不可恢复。`)) {
    return;
  }
  els.btnBatchDelete.disabled = true;
  try {
    const res = await adminFetch('/admin/polaroids/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    showToast(`已删除 ${res.deletedCount || ids.length} 张拍立得`);
    await loadPolaroids();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || '批量删除失败');
  } finally {
    updateSelectionUi();
  }
}

// Event bindings
els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = els.passwordInput.value.trim();
  if (!password) return;
  els.btnLogin.disabled = true;
  els.loginError.hidden = true;
  try {
    const res = await fetch(`${POLAROID_API_BASE}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      els.loginError.textContent = data.error || '密码错误';
      els.loginError.hidden = false;
      return;
    }
    setToken(data.token);
    showDashboard();
    await loadPolaroids();
  } catch {
    els.loginError.textContent = '网络请求失败，请稍后重试';
    els.loginError.hidden = false;
  } finally {
    els.btnLogin.disabled = false;
  }
});

els.btnLogout.addEventListener('click', () => {
  closePreview();
  showLogin();
});

els.btnRefresh.addEventListener('click', () => loadPolaroids());

els.searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  state.query = els.searchInput.value.trim();
  state.page = 1;
  els.btnClearSearch.hidden = !state.query;
  loadPolaroids();
});

els.btnClearSearch.addEventListener('click', () => {
  els.searchInput.value = '';
  state.query = '';
  state.page = 1;
  els.btnClearSearch.hidden = true;
  loadPolaroids();
});

els.viewTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const nextView = tab.dataset.view;
    if (!nextView || nextView === state.viewMode) return;
    state.viewMode = nextView;
    writePref(VIEW_PREF_KEY, nextView);
    renderContent();
  });
});

els.btnMarqueeToggle?.addEventListener('click', () => {
  state.marqueePaused = !state.marqueePaused;
  els.marqueeLanes.classList.toggle('is-paused', state.marqueePaused);
  els.btnMarqueeToggle.textContent = state.marqueePaused ? '继续滚动' : '暂停滚动';
});

els.marqueeSpeed?.addEventListener('change', () => {
  state.marqueeSpeed = els.marqueeSpeed.value;
  if (state.viewMode === 'marquee' && state.items.length) {
    renderMarqueeWall();
  }
});

els.pageSizeSelect?.addEventListener('change', () => {
  const nextSize = Number(els.pageSizeSelect.value) || 12;
  state.pageSize = nextSize;
  state.page = 1;
  writePref(PAGE_SIZE_PREF_KEY, nextSize);
  loadPolaroids();
});

els.btnFirstPage?.addEventListener('click', () => {
  if (state.page <= 1) return;
  state.page = 1;
  loadPolaroids();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

els.btnPrevPage?.addEventListener('click', () => {
  if (state.page <= 1) return;
  state.page -= 1;
  loadPolaroids();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

els.btnNextPage?.addEventListener('click', () => {
  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  if (state.page >= totalPages) return;
  state.page += 1;
  loadPolaroids();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

els.btnLastPage?.addEventListener('click', () => {
  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  if (state.page >= totalPages) return;
  state.page = totalPages;
  loadPolaroids();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

els.chkSelectAll.addEventListener('change', () => {
  const checked = els.chkSelectAll.checked;
  state.selectedIds.clear();
  els.grid.querySelectorAll('.polaroid-card').forEach((card, idx) => {
    const item = state.items[idx];
    const chk = card.querySelector('.card-checkbox');
    if (!item || !chk) return;
    chk.checked = checked;
    card.classList.toggle('is-selected', checked);
    if (checked) state.selectedIds.add(item.id);
  });
  updateSelectionUi();
});

els.btnBatchDelete.addEventListener('click', handleBatchDelete);

els.btnCloseModal.addEventListener('click', closePreview);
els.previewModal.addEventListener('click', (e) => {
  if (e.target === els.previewModal) closePreview();
});
els.btnModalDelete.addEventListener('click', () => {
  if (state.activePreviewItem) handleDeleteOne(state.activePreviewItem);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.previewModal.hidden) {
    closePreview();
  }
});

// Boot
try {
  const savedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  if (savedToken) {
    state.token = savedToken;
    showDashboard();
    loadPolaroids();
  } else {
    showLogin();
  }
} catch {
  showLogin();
}
