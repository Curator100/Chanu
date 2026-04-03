const SUPABASE_URL      = 'https://pszdtriimrmigadinhma.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzemR0cmlpbXJtaWdhZGluaG1hIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUwNDU3NzgsImV4cCI6MjA5MDYyMTc3OH0.URfO_-8I4GbmHZ1x3gVPJ2j1xnP_uwJrXS6-CJwa0Xk';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser   = null;
let currentTab    = 'login';
let currentFilter = 'all';
let allTasks      = [];
let userProfile   = null;

const urlParams      = new URLSearchParams(window.location.search);
const pendingRefCode = urlParams.get('ref') || null;

// ─── CACHE ───────────────────────────────────────────────
// Tasks and profile are cached in localStorage.
// On load we show cached data instantly, then refresh in background.

const CACHE_TASKS_KEY   = () => `taskr_tasks_${currentUser?.id}`;
const CACHE_PROFILE_KEY = () => `taskr_profile_${currentUser?.id}`;

function cacheSet(key, data) {
  try { localStorage.setItem(key, JSON.stringify({ data, ts: Date.now() })); } catch(_) {}
}

function cacheGet(key, maxAgeMs = 60 * 60 * 1000) { // 1 hour default
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw);
    if (Date.now() - ts > maxAgeMs) return null;
    return data;
  } catch(_) { return null; }
}

function cacheClear(key) {
  try { localStorage.removeItem(key); } catch(_) {}
}

// ─── HELPERS ─────────────────────────────────────────────

function withTimeout(promise, ms = 12000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Request timed out')), ms))
  ]);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function updateTokenUI(tokens) {
  const t = tokens ?? 0;
  ['token-count','token-count-mobile','token-count-desktop'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  });
}

// ─── SKELETON ────────────────────────────────────────────

function showSkeleton() {
  document.getElementById('task-list').innerHTML = `
    <div class="skeleton-wrap">
      ${[1,2,3].map(() => `
        <div class="skeleton-item">
          <div class="skel skel-check"></div>
          <div class="skel skel-text" style="width:${55+Math.random()*30|0}%"></div>
        </div>
      `).join('')}
    </div>
  `;
}

// ─── AUTH ────────────────────────────────────────────────

function switchTab(tab) {
  currentTab = tab;
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-signup').classList.toggle('active', tab === 'signup');
  document.getElementById('auth-btn-text').textContent = tab === 'login' ? 'Sign In' : 'Create Account';
  document.getElementById('auth-footer').innerHTML = tab === 'login'
    ? `Don't have an account? <a href="#" onclick="switchTab('signup')">Sign up free</a>`
    : `Already have an account? <a href="#" onclick="switchTab('login')">Sign in</a>`;
  hideMessages();
}

function showError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
  document.getElementById('auth-success').classList.add('hidden');
}

function showSuccess(msg) {
  const el = document.getElementById('auth-success');
  el.textContent = msg;
  el.classList.remove('hidden');
  document.getElementById('auth-error').classList.add('hidden');
}

function hideMessages() {
  document.getElementById('auth-error').classList.add('hidden');
  document.getElementById('auth-success').classList.add('hidden');
}

async function handleAuth() {
  const email    = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const btn      = document.getElementById('auth-btn');
  const btnText  = document.getElementById('auth-btn-text');
  if (!email || !password) { showError('Please enter your email and password.'); return; }
  btn.disabled = true; btnText.textContent = '…'; hideMessages();
  try {
    if (currentTab === 'login') {
      const { error } = await withTimeout(sb.auth.signInWithPassword({ email, password }));
      if (error) throw error;
    } else {
      const { error } = await withTimeout(sb.auth.signUp({
        email, password,
        options: { data: { referred_by: pendingRefCode || null } }
      }));
      if (error) throw error;
      showSuccess('Account created! Check your email to confirm, then sign in.');
      btn.disabled = false; btnText.textContent = 'Create Account';
      switchTab('login'); return;
    }
  } catch (err) {
    showError(err.message || 'Something went wrong.');
    btn.disabled = false;
    btnText.textContent = currentTab === 'login' ? 'Sign In' : 'Create Account';
  }
}

async function logout() {
  try { await withTimeout(sb.auth.signOut(), 3000); } catch(_) {}
  cacheClear(CACHE_TASKS_KEY());
  cacheClear(CACHE_PROFILE_KEY());
  currentUser = null; allTasks = []; userProfile = null;
  updateTokenUI(0);
  showScreen('auth');
}

// ─── SCREENS ─────────────────────────────────────────────

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(name + '-screen').classList.add('active');
}

// ─── FILTER ──────────────────────────────────────────────

function setFilter(f) {
  currentFilter = f;
  document.querySelectorAll('.filter-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.filter === f)
  );
  renderTasks(allTasks);
}

// ─── TASKS ───────────────────────────────────────────────

async function loadTasks() {
  // 1. Show cached data instantly (no loading flicker)
  const cached = cacheGet(CACHE_TASKS_KEY());
  if (cached) {
    allTasks = cached;
    renderTasks(allTasks);
    updateStats(allTasks);
    // Refresh in background silently
    refreshTasksBackground();
    return;
  }

  // 2. No cache — show skeleton
  showSkeleton();
  await fetchTasksFromDB();
}

async function refreshTasksBackground() {
  try {
    const { data, error } = await sb
      .from('todos').select('*')
      .eq('user_id', currentUser.id)
      .order('inserted_at', { ascending: true });
    if (error || !data) return;
    allTasks = data;
    cacheSet(CACHE_TASKS_KEY(), allTasks);
    renderTasks(allTasks);
    updateStats(allTasks);
  } catch(_) {}
}

async function fetchTasksFromDB() {
  try {
    const { data, error } = await withTimeout(
      sb.from('todos').select('*')
        .eq('user_id', currentUser.id)
        .order('inserted_at', { ascending: true })
    );
    if (error) throw error;
    allTasks = data || [];
    cacheSet(CACHE_TASKS_KEY(), allTasks);
    renderTasks(allTasks);
    updateStats(allTasks);
  } catch (err) {
    console.error('fetchTasksFromDB:', err);
    document.getElementById('task-list').innerHTML = `
      <div class="empty-state error-state">
        ⚠️ Could not load tasks.<br>
        <small>${escapeHtml(err.message)}</small><br><br>
        <button class="btn-retry" onclick="fetchTasksFromDB()">Try again</button>
      </div>
    `;
  }
}

function renderTasks(tasks) {
  let filtered = tasks;
  if (currentFilter === 'active') filtered = tasks.filter(t => !t.is_complete);
  if (currentFilter === 'done')   filtered = tasks.filter(t => t.is_complete);

  const list     = document.getElementById('task-list');
  const clearBar = document.getElementById('clear-bar');

  if (filtered.length === 0) {
    const msgs = { all: 'no tasks yet — add one above', active: 'nothing pending 🎉', done: 'nothing completed yet' };
    list.innerHTML = `<div class="empty-state">${msgs[currentFilter]}</div>`;
  } else {
    list.innerHTML = filtered.map(t => `
      <div class="task-item" id="task-${t.id}">
        <div class="task-check ${t.is_complete ? 'checked' : ''}" onclick="toggleTask('${t.id}', ${t.is_complete})"></div>
        <span class="task-text ${t.is_complete ? 'done' : ''}">${escapeHtml(t.task)}</span>
        <button class="task-delete" onclick="deleteTask('${t.id}')" title="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
            <path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
          </svg>
        </button>
      </div>
    `).join('');
  }
  clearBar.classList.toggle('hidden', !tasks.some(t => t.is_complete));
}

function updateStats(tasks) {
  const total = tasks.length;
  const done  = tasks.filter(t => t.is_complete).length;
  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-done').textContent  = done;
  document.getElementById('stat-left').textContent  = total - done;
}

// OPTIMISTIC: update UI immediately, sync to DB in background
async function addTask() {
  const input = document.getElementById('new-task');
  const text  = input.value.trim();
  if (!text) return;
  input.value = '';

  // Optimistic: add to local list immediately with temp id
  const tempId = 'temp_' + Date.now();
  const tempTask = { id: tempId, task: text, is_complete: false, user_id: currentUser.id, inserted_at: new Date().toISOString() };
  allTasks.push(tempTask);
  renderTasks(allTasks);
  updateStats(allTasks);

  try {
    const { data, error } = await withTimeout(
      sb.from('todos')
        .insert({ task: text, user_id: currentUser.id, is_complete: false })
        .select().single()
    );
    if (error) throw error;
    // Replace temp with real
    allTasks = allTasks.map(t => t.id === tempId ? data : t);
    cacheSet(CACHE_TASKS_KEY(), allTasks);
    renderTasks(allTasks);
  } catch (err) {
    // Roll back
    allTasks = allTasks.filter(t => t.id !== tempId);
    renderTasks(allTasks);
    input.value = text;
    alert('Could not save task: ' + err.message);
  }
}

// OPTIMISTIC toggle
async function toggleTask(id, current) {
  allTasks = allTasks.map(t => t.id === id ? { ...t, is_complete: !current } : t);
  cacheSet(CACHE_TASKS_KEY(), allTasks);
  renderTasks(allTasks);
  updateStats(allTasks);

  try {
    const { error } = await withTimeout(
      sb.from('todos').update({ is_complete: !current }).eq('id', id)
    );
    if (error) throw error;
  } catch (err) {
    // Roll back
    allTasks = allTasks.map(t => t.id === id ? { ...t, is_complete: current } : t);
    cacheSet(CACHE_TASKS_KEY(), allTasks);
    renderTasks(allTasks);
    updateStats(allTasks);
  }
}

// OPTIMISTIC delete
async function deleteTask(id) {
  const backup = [...allTasks];
  allTasks = allTasks.filter(t => t.id !== id);
  cacheSet(CACHE_TASKS_KEY(), allTasks);
  renderTasks(allTasks);
  updateStats(allTasks);

  try {
    const { error } = await withTimeout(sb.from('todos').delete().eq('id', id));
    if (error) throw error;
  } catch (err) {
    allTasks = backup;
    cacheSet(CACHE_TASKS_KEY(), allTasks);
    renderTasks(allTasks);
    updateStats(allTasks);
    alert('Could not delete task: ' + err.message);
  }
}

async function clearCompleted() {
  const backup = [...allTasks];
  allTasks = allTasks.filter(t => !t.is_complete);
  cacheSet(CACHE_TASKS_KEY(), allTasks);
  renderTasks(allTasks);
  updateStats(allTasks);

  try {
    const { error } = await withTimeout(
      sb.from('todos').delete().eq('user_id', currentUser.id).eq('is_complete', true)
    );
    if (error) throw error;
  } catch (err) {
    allTasks = backup;
    cacheSet(CACHE_TASKS_KEY(), allTasks);
    renderTasks(allTasks); updateStats(allTasks);
  }
}

// ─── PROFILE ─────────────────────────────────────────────

async function loadUserProfile() {
  // Show cached profile instantly
  const cached = cacheGet(CACHE_PROFILE_KEY(), 5 * 60 * 1000); // 5 min cache
  if (cached) {
    userProfile = cached;
    updateTokenUI(cached.tokens);
    if (typeof initReferral === 'function')
      initReferral(cached.referral_code, cached.tokens, cached.referral_count);
    // Refresh background
    refreshProfileBackground();
    return;
  }
  await fetchProfileFromDB();
}

async function fetchProfileFromDB() {
  try {
    const { data, error } = await withTimeout(
      sb.from('profiles').select('*').eq('id', currentUser.id).single()
    );
    if (error) throw error;
    userProfile = data;
    cacheSet(CACHE_PROFILE_KEY(), data);
    updateTokenUI(data.tokens);
    if (typeof initReferral === 'function')
      initReferral(data.referral_code, data.tokens, data.referral_count);
  } catch (err) {
    console.error('fetchProfileFromDB:', err);
  }
}

async function refreshProfileBackground() {
  try {
    const { data, error } = await sb.from('profiles').select('*').eq('id', currentUser.id).single();
    if (error || !data) return;
    userProfile = data;
    cacheSet(CACHE_PROFILE_KEY(), data);
    updateTokenUI(data.tokens);
    if (typeof initReferral === 'function')
      initReferral(data.referral_code, data.tokens, data.referral_count);
  } catch(_) {}
}

// Deduct tokens when buying a book
async function spendTokens(amount) {
  const current = userProfile?.tokens ?? 0;
  if (current < amount) return false;
  const newTotal = current - amount;
  try {
    const { error } = await withTimeout(
      sb.from('profiles').update({ tokens: newTotal }).eq('id', currentUser.id)
    );
    if (error) throw error;
    userProfile = { ...userProfile, tokens: newTotal };
    cacheSet(CACHE_PROFILE_KEY(), userProfile);
    updateTokenUI(newTotal);
    return true;
  } catch (err) {
    alert('Could not process purchase: ' + err.message);
    return false;
  }
}

// ─── SESSION ─────────────────────────────────────────────

sb.auth.onAuthStateChange(async (event, session) => {
  if (session?.user) {
    currentUser = session.user;
    document.getElementById('user-email-display').textContent = currentUser.email;
    document.getElementById('avatar-letter').textContent = currentUser.email[0].toUpperCase();

    if (pendingRefCode) {
      const banner = document.getElementById('ref-banner');
      if (banner) { banner.classList.remove('hidden'); switchTab('signup'); }
    }

    showScreen('app');

    // Load tasks + profile in parallel
    await Promise.all([loadTasks(), loadUserProfile()]);
  } else {
    currentUser = null; allTasks = []; userProfile = null;
    updateTokenUI(0);
    showScreen('auth');
  }
});
