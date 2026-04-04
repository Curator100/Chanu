const SUPABASE_URL      = 'https://pszdtriimrmigadinhma.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzemR0cmlpbXJtaWdhZGluaG1hIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUwNDU3NzgsImV4cCI6MjA5MDYyMTc3OH0.URfO_-8I4GbmHZ1x3gVPJ2j1xnP_uwJrXS6-CJwa0Xk';

// Admin credentials (stored here — in prod use Supabase role column)
const ADMIN_EMAIL = 'rayhan@gmail.com';
const ADMIN_PASS  = '696969';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentAdmin = null;
let currentRole  = null; // 'admin' | 'moderator'
let allUsers     = [];
let selectedUser = null;
let currentModalTab = 'tasks';

// ─── LOGIN ────────────────────────────────────────────────

async function adminLogin() {
  const email = document.getElementById('adm-email').value.trim();
  const pass  = document.getElementById('adm-pass').value;
  const btn   = document.getElementById('login-btn-text');
  const err   = document.getElementById('login-error');

  err.classList.add('hidden');
  btn.textContent = '…';

  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
    if (error) throw error;

    // Check role in profiles
    const { data: profile } = await sb.from('profiles').select('role').eq('id', data.user.id).single();
    const role = profile?.role;

    if (role !== 'admin' && role !== 'moderator') {
      await sb.auth.signOut();
      throw new Error('Access denied. You are not an admin or moderator.');
    }

    currentAdmin = data.user;
    currentRole  = role;
    document.getElementById('role-badge').textContent = role;
    document.getElementById('role-badge').className = `adm-role-badge ${role}`;

    showDash();
    await Promise.all([loadUsers(), loadBooks()]);

  } catch (e) {
    err.textContent = e.message;
    err.classList.remove('hidden');
    btn.textContent = 'Sign In';
  }
}

async function adminLogout() {
  await sb.auth.signOut();
  currentAdmin = null; currentRole = null; allUsers = [];
  document.getElementById('login-screen').classList.add('active');
  document.getElementById('dash-screen').classList.remove('active');
}

function showDash() {
  document.getElementById('login-screen').classList.remove('active');
  document.getElementById('dash-screen').classList.add('active');
}

// ─── TABS ─────────────────────────────────────────────────

function showTab(name) {
  document.querySelectorAll('.adm-tab').forEach(t => t.classList.add('hidden'));
  document.getElementById('tab-' + name).classList.remove('hidden');
  document.querySelectorAll('.adm-nav-btn').forEach(b => b.classList.remove('active'));
  event.currentTarget.classList.add('active');
}

// ─── USERS ───────────────────────────────────────────────

async function loadUsers() {
  try {
    const { data, error } = await sb
      .from('profiles')
      .select('id, email, role, tokens, referral_code, referred_by, referral_count, is_banned, created_at')
      .order('created_at', { ascending: false });

    if (error) throw error;
    allUsers = data || [];
    renderUsers(allUsers);
  } catch (err) {
    console.error(err);
  }
}

function filterUsers() {
  const q = document.getElementById('user-search').value.toLowerCase();
  const filtered = q ? allUsers.filter(u => u.email?.toLowerCase().includes(q)) : allUsers;
  renderUsers(filtered);
}

function renderUsers(users) {
  document.getElementById('users-loading').classList.add('hidden');
  document.getElementById('users-table').classList.remove('hidden');
  document.getElementById('user-count').textContent = `${users.length} users`;

  const tbody = document.getElementById('users-tbody');
  tbody.innerHTML = users.map(u => `
    <tr class="${u.is_banned ? 'banned-row' : ''}">
      <td>
        <span class="user-email-cell">${escHtml(u.email || '—')}</span>
        <span class="user-id-cell">${u.id.slice(0,8)}…</span>
      </td>
      <td><span class="role-badge ${u.role || 'user'}">${u.role || 'user'}</span></td>
      <td><span class="token-val">${u.tokens ?? 0}</span></td>
      <td>${u.referral_count ?? 0}</td>
      <td><button class="btn-view-tasks" onclick="openUserModal('${u.id}')">View</button></td>
      <td>${u.is_banned ? '<span class="badge-banned">Banned</span>' : '<span class="badge-active">Active</span>'}</td>
      <td class="actions-cell">
        <button class="btn-detail" onclick="openUserModal('${u.id}')">Details</button>
        ${currentRole === 'admin' ? `
          ${u.is_banned
            ? `<button class="btn-unban" onclick="toggleBan('${u.id}', false)">Unban</button>`
            : `<button class="btn-ban" onclick="toggleBan('${u.id}', true)">Ban</button>`}
          ${u.role !== 'moderator'
            ? `<button class="btn-mod" onclick="setRole('${u.id}', 'moderator')">→ Mod</button>`
            : `<button class="btn-mod active" onclick="setRole('${u.id}', 'user')">← User</button>`}
        ` : ''}
      </td>
    </tr>
  `).join('');
}

async function toggleBan(userId, ban) {
  if (!confirm(`${ban ? 'Ban' : 'Unban'} this user?`)) return;
  const { error } = await sb.from('profiles').update({ is_banned: ban }).eq('id', userId);
  if (error) { alert(error.message); return; }
  await loadUsers();
  if (selectedUser?.id === userId) document.getElementById('user-modal').classList.add('hidden');
}

async function setRole(userId, role) {
  const { error } = await sb.from('profiles').update({ role }).eq('id', userId);
  if (error) { alert(error.message); return; }
  await loadUsers();
}

// ─── USER MODAL ──────────────────────────────────────────

async function openUserModal(userId) {
  selectedUser = allUsers.find(u => u.id === userId);
  if (!selectedUser) return;

  document.getElementById('modal-email').textContent = selectedUser.email || userId;
  const rb = document.getElementById('modal-role-badge');
  rb.textContent = selectedUser.role || 'user';
  rb.className = `role-badge ${selectedUser.role || 'user'}`;

  document.getElementById('modal-tokens').textContent    = selectedUser.tokens ?? 0;
  document.getElementById('modal-ref-code').textContent  = selectedUser.referral_code || '—';
  document.getElementById('modal-referred-by').textContent = selectedUser.referred_by || 'organic';
  document.getElementById('modal-ref-count').textContent = selectedUser.referral_count ?? 0;

  // Admin actions
  const actions = document.getElementById('modal-actions');
  if (currentRole === 'admin') {
    actions.innerHTML = `
      ${selectedUser.is_banned
        ? `<button class="btn-unban" onclick="toggleBan('${userId}', false)">Unban User</button>`
        : `<button class="btn-ban"   onclick="toggleBan('${userId}', true)">Ban User</button>`}
    `;
  } else {
    actions.innerHTML = '';
  }

  switchModalTab('tasks');
  document.getElementById('user-modal').classList.remove('hidden');
  await loadUserTasks(userId);
}

async function loadUserTasks(userId) {
  const list = document.getElementById('modal-tasks-list');
  list.innerHTML = '<div class="modal-loading">loading tasks…</div>';
  try {
    const { data, error } = await sb
      .from('todos').select('*')
      .eq('user_id', userId)
      .order('inserted_at', { ascending: false });
    if (error) throw error;
    if (!data.length) { list.innerHTML = '<div class="modal-empty">No tasks yet</div>'; return; }
    list.innerHTML = data.map(t => `
      <div class="modal-task-item ${t.is_complete ? 'done' : ''}">
        <span class="modal-task-check">${t.is_complete ? '✓' : '○'}</span>
        <span>${escHtml(t.task)}</span>
      </div>
    `).join('');
  } catch(err) {
    list.innerHTML = `<div class="modal-empty">Error: ${err.message}</div>`;
  }
}

async function loadUserChats(userId) {
  const list = document.getElementById('modal-chats-list');
  if (!list) return;
  list.innerHTML = '<div class="modal-loading">loading chats…</div>';
  try {
    const { data, error } = await sb
      .from('ai_chats').select('role, message, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw error;
    if (!data.length) { list.innerHTML = '<div class="modal-empty">No AI chats yet</div>'; return; }
    list.innerHTML = data.map(m => `
      <div class="modal-chat-bubble ${m.role}">
        <span class="modal-chat-role">${m.role === 'user' ? '👤' : '🤖'}</span>
        <div class="modal-chat-text">${escHtml(m.message)}</div>
      </div>
    `).join('');
    list.scrollTop = list.scrollHeight;
  } catch(err) {
    list.innerHTML = `<div class="modal-empty">Error: ${err.message}</div>`;
  }
}

function switchModalTab(tab) {
  currentModalTab = tab;
  document.querySelectorAll('.modal-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.modal-tab-content').forEach(c => c.classList.add('hidden'));
  event.currentTarget?.classList.add('active');
  document.getElementById('modal-tab-' + tab).classList.remove('hidden');
  if (tab === 'chats' && selectedUser) loadUserChats(selectedUser.id);
}

function closeUserModal(e) {
  if (e.target.id === 'user-modal') document.getElementById('user-modal').classList.add('hidden');
}

async function adjustTokens() {
  const delta = parseInt(document.getElementById('token-adjust-val').value);
  if (isNaN(delta)) { alert('Enter a valid number'); return; }
  const newTotal = Math.max(0, (selectedUser.tokens ?? 0) + delta);
  const { error } = await sb.from('profiles').update({ tokens: newTotal }).eq('id', selectedUser.id);
  if (error) { alert(error.message); return; }
  selectedUser.tokens = newTotal;
  document.getElementById('modal-tokens').textContent = newTotal;
  document.getElementById('token-adjust-val').value = '';
  // update in allUsers array too
  const idx = allUsers.findIndex(u => u.id === selectedUser.id);
  if (idx > -1) allUsers[idx].tokens = newTotal;
  renderUsers(allUsers);
  alert(`Tokens updated to ${newTotal}`);
}

// ─── BOOKS ───────────────────────────────────────────────

async function loadBooks() {
  try {
    const { data, error } = await sb.from('books').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    renderBooks(data || []);
  } catch(err) { console.error(err); }
}

function renderBooks(books) {
  document.getElementById('books-loading').classList.add('hidden');
  const grid = document.getElementById('books-grid');
  grid.classList.remove('hidden');

  if (!books.length) {
    grid.innerHTML = '<div class="no-books">No books yet. Create the first one!</div>';
    return;
  }

  grid.innerHTML = books.map(b => `
    <div class="book-card">
      <div class="book-cover" style="${b.cover_url ? `background-image:url(${escHtml(b.cover_url)})` : ''}">
        ${!b.cover_url ? '<span class="book-icon">📖</span>' : ''}
      </div>
      <div class="book-info">
        <div class="book-title">${escHtml(b.title)}</div>
        <div class="book-author">by ${escHtml(b.author)}</div>
        <div class="book-price"><span class="price-badge">${b.price} tokens</span></div>
        <div class="book-desc">${escHtml(b.description || '')}</div>
        ${currentRole === 'admin' ? `
          <div class="book-actions">
            <button class="btn-edit-book" onclick="editBook('${b.id}')">Edit</button>
            <button class="btn-del-book"  onclick="deleteBook('${b.id}')">Delete</button>
          </div>
        ` : ''}
      </div>
    </div>
  `).join('');
}

function showBookForm(book = null) {
  document.getElementById('book-form').classList.remove('hidden');
  document.getElementById('book-form-title').textContent = book ? 'Edit Book' : 'New Book';
  document.getElementById('book-edit-id').value   = book?.id || '';
  document.getElementById('book-title').value     = book?.title || '';
  document.getElementById('book-author').value    = book?.author || '';
  document.getElementById('book-price').value     = book?.price || '';
  document.getElementById('book-cover').value     = book?.cover_url || '';
  document.getElementById('book-desc').value      = book?.description || '';
  document.getElementById('book-url').value       = book?.content_url || '';
  document.getElementById('book-form').scrollIntoView({ behavior: 'smooth' });
}

function hideBookForm() {
  document.getElementById('book-form').classList.add('hidden');
}

async function saveBook() {
  const id    = document.getElementById('book-edit-id').value;
  const title = document.getElementById('book-title').value.trim();
  const author= document.getElementById('book-author').value.trim();
  const price = parseInt(document.getElementById('book-price').value);
  const cover = document.getElementById('book-cover').value.trim();
  const desc  = document.getElementById('book-desc').value.trim();
  const url   = document.getElementById('book-url').value.trim();

  if (!title || !author || isNaN(price)) { alert('Title, author and price are required.'); return; }

  const payload = { title, author, price, cover_url: cover || null, description: desc, content_url: url || null };

  let error;
  if (id) {
    ({ error } = await sb.from('books').update(payload).eq('id', id));
  } else {
    ({ error } = await sb.from('books').insert(payload));
  }

  if (error) { alert(error.message); return; }
  hideBookForm();
  await loadBooks();
}

function editBook(id) {
  // Reload books data then open form
  sb.from('books').select('*').eq('id', id).single().then(({ data }) => {
    if (data) showBookForm(data);
  });
}

async function deleteBook(id) {
  if (!confirm('Delete this book?')) return;
  const { error } = await sb.from('books').delete().eq('id', id);
  if (error) { alert(error.message); return; }
  await loadBooks();
}

// ─── HELPERS ─────────────────────────────────────────────
function escHtml(str) {
  return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Check existing session on load
sb.auth.getSession().then(({ data: { session } }) => {
  if (session?.user) {
    sb.from('profiles').select('role').eq('id', session.user.id).single().then(({ data }) => {
      if (data?.role === 'admin' || data?.role === 'moderator') {
        currentAdmin = session.user;
        currentRole  = data.role;
        document.getElementById('role-badge').textContent = data.role;
        document.getElementById('role-badge').className = `adm-role-badge ${data.role}`;
        showDash();
        Promise.all([loadUsers(), loadBooks()]);
      }
    });
  }
});
