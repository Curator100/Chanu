// ─── BOOK STORE ──────────────────────────────────────────

let storeBooks = [];
let purchasedBookIds = new Set();

function toggleStore() {
  const panel = document.getElementById('store-panel');
  const aiPanel = document.getElementById('ai-panel');
  const refPanel = document.getElementById('referral-panel');

  if (aiPanel) aiPanel.classList.add('hidden');
  if (refPanel) refPanel.classList.add('hidden');

  const isHidden = panel.classList.contains('hidden');
  panel.classList.toggle('hidden');
  if (isHidden) loadStore();
}

async function loadStore() {
  const grid = document.getElementById('store-grid');
  grid.innerHTML = `
    <div class="store-skeleton">
      ${[1,2,3].map(() => `
        <div class="store-skel-card">
          <div class="skel skel-cover"></div>
          <div class="skel skel-title"></div>
          <div class="skel skel-price"></div>
        </div>
      `).join('')}
    </div>
  `;

  try {
    // Load books and purchases in parallel
    const [booksRes, purchasesRes] = await Promise.all([
      sb.from('books').select('*').order('created_at', { ascending: false }),
      currentUser ? sb.from('purchases').select('book_id').eq('user_id', currentUser.id) : { data: [] }
    ]);

    storeBooks = booksRes.data || [];
    purchasedBookIds = new Set((purchasesRes.data || []).map(p => p.book_id));
    renderStore();
  } catch (err) {
    grid.innerHTML = `<div class="store-empty">⚠️ Could not load books: ${err.message}</div>`;
  }
}

function renderStore() {
  const grid = document.getElementById('store-grid');
  if (!storeBooks.length) {
    grid.innerHTML = '<div class="store-empty">No books available yet. Check back soon!</div>';
    return;
  }

  grid.innerHTML = storeBooks.map(b => {
    const owned = purchasedBookIds.has(b.id);
    return `
      <div class="store-book-card">
        <div class="store-book-cover" style="${b.cover_url ? `background-image:url(${escHtmlStore(b.cover_url)})` : ''}">
          ${!b.cover_url ? '<span class="store-book-icon">📖</span>' : ''}
        </div>
        <div class="store-book-info">
          <div class="store-book-title">${escHtmlStore(b.title)}</div>
          <div class="store-book-author">by ${escHtmlStore(b.author)}</div>
          ${b.description ? `<div class="store-book-desc">${escHtmlStore(b.description)}</div>` : ''}
          <div class="store-book-footer">
            <span class="store-price-badge">${b.price} tokens</span>
            ${owned
              ? `<a href="${escHtmlStore(b.content_url || '#')}" target="_blank" class="btn-read">Read →</a>`
              : `<button class="btn-buy" onclick="buyBook('${b.id}', ${b.price}, '${escHtmlStore(b.title)}')" 
                  ${(userProfile?.tokens ?? 0) < b.price ? 'disabled title="Not enough tokens"' : ''}>
                  Buy
                </button>`
            }
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function buyBook(bookId, price, title) {
  const tokens = userProfile?.tokens ?? 0;
  if (tokens < price) { alert('Not enough tokens!'); return; }
  if (!confirm(`Buy "${title}" for ${price} tokens?`)) return;

  // Deduct tokens
  const success = await spendTokens(price);
  if (!success) return;

  // Record purchase
  try {
    const { error } = await withTimeout(
      sb.from('purchases').insert({ user_id: currentUser.id, book_id: bookId, tokens_paid: price })
    );
    if (error) throw error;
    purchasedBookIds.add(bookId);
    renderStore();
    alert(`✅ "${title}" purchased! You can now read it.`);
  } catch (err) {
    // Refund tokens if purchase record fails
    await sb.from('profiles').update({ tokens: tokens }).eq('id', currentUser.id);
    userProfile.tokens = tokens;
    updateTokenUI(tokens);
    alert('Purchase failed: ' + err.message);
  }
}

function escHtmlStore(str) {
  return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
