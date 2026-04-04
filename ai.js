// ─── AI CHAT (powered by puter.js) ───────────────────────

let aiHistory = [];
let aiTyping  = false;
let aiLoaded  = false; // have we loaded history from DB yet?

function toggleAI() {
  const panel    = document.getElementById('ai-panel');
  const refPanel = document.getElementById('referral-panel');
  const storePanel = document.getElementById('store-panel');
  if (refPanel)   refPanel.classList.add('hidden');
  if (storePanel) storePanel.classList.add('hidden');

  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    document.getElementById('ai-input').focus();
    if (!aiLoaded) loadChatHistory();
  }
}

// ─── Load past chats from DB on first open ───────────────

async function loadChatHistory() {
  aiLoaded = true;
  try {
    const { data, error } = await sb
      .from('ai_chats')
      .select('role, message, created_at')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: true })
      .limit(50); // last 50 messages

    if (error || !data?.length) return;

    // Remove welcome message
    const welcome = document.getElementById('ai-messages').querySelector('.ai-welcome');
    if (welcome) welcome.remove();

    // Rebuild history array and UI
    data.forEach(row => {
      aiHistory.push({ role: row.role, content: row.message });
      addBubble(row.role, row.message, false); // false = don't save again
    });

  } catch (err) {
    console.error('loadChatHistory:', err);
  }
}

// ─── Send message ─────────────────────────────────────────

async function sendAI() {
  const input   = document.getElementById('ai-input');
  const sendBtn = document.getElementById('ai-send-btn');
  const text    = input.value.trim();
  if (!text || aiTyping) return;

  input.value = '';
  addBubble('user', text, true); // save to DB
  aiHistory.push({ role: 'user', content: text });

  aiTyping = true;
  sendBtn.disabled = true;
  const typingEl = addTypingIndicator();

  try {
    const response = await puter.ai.chat(buildMessages(), {
      model: 'gpt-4.1-nano',
      stream: false
    });

    typingEl.remove();

    let replyText = '';
    if (typeof response === 'string') {
      replyText = response;
    } else if (response?.message?.content) {
      replyText = response.message.content;
    } else if (response?.content) {
      replyText = typeof response.content === 'string'
        ? response.content
        : response.content.map(c => c.text || '').join('');
    } else {
      replyText = String(response);
    }

    aiHistory.push({ role: 'assistant', content: replyText });
    addBubble('assistant', replyText, true); // save to DB

  } catch (err) {
    typingEl.remove();
    addBubble('assistant', '⚠️ Something went wrong. Make sure puter.js is loaded and try again.', false);
    console.error('Puter AI error:', err);
  }

  aiTyping = false;
  sendBtn.disabled = false;
  document.getElementById('ai-input').focus();
}

function buildMessages() {
  let systemContent = `You are a helpful, concise AI assistant inside a to-do app called Taskr. Be friendly and direct. Keep responses short unless detail is needed.`;
  if (allTasks?.length) {
    const pending   = allTasks.filter(t => !t.is_complete).map(t => `- ${t.task}`).join('\n');
    const completed = allTasks.filter(t =>  t.is_complete).map(t => `- ${t.task}`).join('\n');
    systemContent += `\n\nUser's tasks:\nPending:\n${pending||'none'}\nCompleted:\n${completed||'none'}`;
  }
  return [{ role: 'system', content: systemContent }, ...aiHistory];
}

// ─── Save to DB (fire and forget) ────────────────────────

async function saveChatMessage(role, message) {
  if (!currentUser) return;
  try {
    await sb.from('ai_chats').insert({
      user_id: currentUser.id,
      role,
      message
    });
  } catch (err) {
    console.error('saveChatMessage:', err);
  }
}

// ─── UI helpers ──────────────────────────────────────────

function addBubble(role, text, save = false) {
  const messages = document.getElementById('ai-messages');
  const welcome  = messages.querySelector('.ai-welcome');
  if (welcome) welcome.remove();

  const bubble = document.createElement('div');
  bubble.className = `ai-bubble ${role}`;
  bubble.innerHTML = `
    <span class="bubble-role">${role === 'user' ? 'You' : 'AI'}</span>
    <div class="bubble-text">${escapeAndFormat(text)}</div>
  `;
  messages.appendChild(bubble);
  messages.scrollTop = messages.scrollHeight;

  if (save) saveChatMessage(role, text); // async, non-blocking

  return bubble;
}

function addTypingIndicator() {
  const messages = document.getElementById('ai-messages');
  const wrap = document.createElement('div');
  wrap.className = 'ai-bubble assistant';
  wrap.innerHTML = `
    <span class="bubble-role">AI</span>
    <div class="typing-dots"><span></span><span></span><span></span></div>
  `;
  messages.appendChild(wrap);
  messages.scrollTop = messages.scrollHeight;
  return wrap;
}

function escapeAndFormat(text) {
  return text
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}
