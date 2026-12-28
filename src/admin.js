import './styles/admin.css';
import { POLAROID_API_BASE } from './api/polaroidClient.js';

const TOKEN_STORAGE_KEY = 'christmas_tree_admin_token';
const PAGE_SIZE = 24;

const state = {
  token: '',
  items: [],
  total: 0,
  offset: 0,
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
  chkSelectAll: document.getElementById('chk-select-all'),
  btnBatchDelete: document.getElementById('btn-batch-delete'),
  selectedCount: document.getElementById('selected-count'),
  statusBanner: document.getElementById('status-banner'),
  grid: document.getElementById('polaroid-grid'),
  emptyState: document.getElementById('empty-state'),
  pagination: document.getElementById('pagination'),
  btnPrevPage: document.getElementById('btn-prev-page'),
  btnNextPage: document.getElementById('btn-next-page'),
  pageInfo: document.getElementById('page-info'),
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
      year: 'numeric',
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

function renderGrid() {
  els.grid.innerHTML = '';
  state.selectedIds.clear();
  updateSelectionUi();

  if (state.ownerFilter) {
    els.statusBanner.innerHTML = '';
    const text = document.createTextNode(`当前正在筛选用户：${state.ownerFilter} `);
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn btn-ghost btn-sm';
    clearBtn.textContent = '查看全部用户';
    clearBtn.addEventListener('click', () => {
      state.ownerFilter = '';
      state.offset = 0;
      loadPolaroids();
    });
    els.statusBanner.appendChild(text);
    els.statusBanner.appendChild(clearBtn);
    els.statusBanner.hidden = false;
  } else {
    els.statusBanner.hidden = true;
  }

  if (!state.items.length) {
    els.emptyState.hidden = false;
    els.pagination.hidden = true;
    return;
  }

  els.emptyState.hidden = true;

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
      state.offset = 0;
      loadPolaroids();
    });

    const timeRow = document.createElement('span');
    timeRow.textContent = `${formatTime(item.createdAt)} · ${formatBytes(item.fileSize)}`;

    meta.append(ownerBtn, timeRow);

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'btn btn-ghost btn-sm';
    viewBtn.textContent = '查看大图';
    viewBtn.addEventListener('click', () => openPreview(item));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', () => handleDeleteOne(item));

    actions.append(viewBtn, delBtn);
    body.append(note, meta, actions);
    card.append(media, body);
    els.grid.appendChild(card);
  }

  const totalPages = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  const currentPage = Math.floor(state.offset / PAGE_SIZE) + 1;
  els.pagination.hidden = totalPages <= 1;
  els.pageInfo.textContent = `第 ${currentPage} / ${totalPages} 页（共 ${state.total} 条）`;
  els.btnPrevPage.disabled = state.offset <= 0;
  els.btnNextPage.disabled = state.offset + PAGE_SIZE >= state.total;
}

async function loadPolaroids() {
  if (state.loading || !state.token) return;
  state.loading = true;
  els.btnRefresh.disabled = true;
  try {
    const qs = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(state.offset)
    });
    if (state.query) qs.set('q', state.query);
    if (state.ownerFilter) qs.set('ownerId', state.ownerFilter);

    const data = await adminFetch(`/admin/polaroids?${qs.toString()}`, { method: 'GET' });
    state.items = Array.isArray(data.items) ? data.items : [];
    state.total = Number(data.total) || 0;

    if (data.stats) {
      els.statTotal.textContent = String(data.stats.totalCount || 0);
      els.statOwners.textContent = String(data.stats.ownerCount || 0);
      els.statSize.textContent = formatBytes(data.stats.totalBytes || 0);
    }

    renderGrid();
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
    if (state.items.length === 1 && state.offset > 0) {
      state.offset = Math.max(0, state.offset - PAGE_SIZE);
    }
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
    if (ids.length >= state.items.length && state.offset > 0) {
      state.offset = Math.max(0, state.offset - PAGE_SIZE);
    }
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
  state.offset = 0;
  els.btnClearSearch.hidden = !state.query;
  loadPolaroids();
});

els.btnClearSearch.addEventListener('click', () => {
  els.searchInput.value = '';
  state.query = '';
  state.offset = 0;
  els.btnClearSearch.hidden = true;
  loadPolaroids();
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

els.btnPrevPage.addEventListener('click', () => {
  state.offset = Math.max(0, state.offset - PAGE_SIZE);
  loadPolaroids();
});

els.btnNextPage.addEventListener('click', () => {
  state.offset += PAGE_SIZE;
  loadPolaroids();
});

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
