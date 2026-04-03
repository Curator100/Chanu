// ─── REFERRAL PANEL ──────────────────────────────────────

let myRefCode = null;

function initReferral(code, tokens, refCount) {
  myRefCode = code;

  const base    = window.location.origin;
  const refLink = `${base}/?ref=${code}`;

  const linkEl = document.getElementById('ref-link-text');
  if (linkEl) linkEl.textContent = refLink;

  const countEl = document.getElementById('ref-count');
  if (countEl) countEl.textContent = refCount ?? 0;

  const earnedEl = document.getElementById('ref-tokens-earned');
  if (earnedEl) earnedEl.textContent = (refCount ?? 0) * 50;
}

function toggleReferral() {
  const panel = document.getElementById('referral-panel');
  const aiPanel = document.getElementById('ai-panel');

  // Close AI panel if open
  if (aiPanel && !aiPanel.classList.contains('hidden')) {
    aiPanel.classList.add('hidden');
  }

  panel.classList.toggle('hidden');
}

function toggleAI() {
  const panel = document.getElementById('ai-panel');
  const refPanel = document.getElementById('referral-panel');

  // Close referral panel if open
  if (refPanel && !refPanel.classList.contains('hidden')) {
    refPanel.classList.add('hidden');
  }

  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    document.getElementById('ai-input').focus();
  }
}

function copyRefLink() {
  if (!myRefCode) return;

  const base    = window.location.origin;
  const refLink = `${base}/?ref=${myRefCode}`;
  const btn     = document.getElementById('copy-btn');

  navigator.clipboard.writeText(refLink).then(() => {
    btn.classList.add('copied');
    btn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
      Copied!
    `;
    setTimeout(() => {
      btn.classList.remove('copied');
      btn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2"/>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
        Copy
      `;
    }, 2000);
  }).catch(() => {
    // Fallback for older browsers
    const ta = document.createElement('textarea');
    ta.value = refLink;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    alert('Link copied!');
  });
}

function shareWhatsApp() {
  if (!myRefCode) return;
  const base    = window.location.origin;
  const refLink = `${base}/?ref=${myRefCode}`;
  const msg     = encodeURIComponent(`Hey! I'm using Taskr to manage my to-dos. Sign up with my link and we both get 50 tokens free! 🎁\n\n${refLink}`);
  window.open(`https://wa.me/?text=${msg}`, '_blank');
}

function shareNative() {
  if (!myRefCode) return;
  const base    = window.location.origin;
  const refLink = `${base}/?ref=${myRefCode}`;

  if (navigator.share) {
    navigator.share({
      title: 'Join me on Taskr',
      text: 'Sign up with my referral link and we both get 50 tokens! 🎁',
      url: refLink
    }).catch(() => {});
  } else {
    copyRefLink(); // fallback to copy
  }
}
