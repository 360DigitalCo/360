(function(){
  'use strict';

  const $ = selector => document.querySelector(selector);
  const list = $('#notificationsList');
  const count = $('#notificationsCount');
  const state = $('#notificationsState');
  const filterButtons = Array.from(document.querySelectorAll('.notifications-tab'));
  let api = null;
  let filter = 'all';

  function escapeHTML(value){
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[char]));
  }

  function category(row){
    if(row.room_type === 'stock') return 'stocks';
    if(row.room_type === 'news') return 'news';
    return 'chat';
  }

  function icon(row){
    const kind = category(row);
    return kind === 'stocks' ? '↗' : kind === 'news' ? '▤' : row.room_type === 'dm' ? '✉' : '◉';
  }

  function timeLabel(value){
    if(!value) return '';
    const date = new Date(value);
    if(Number.isNaN(date.getTime())) return '';
    return date.toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
  }

  function unread(row){
    return row.count > 0 || !row.is_read;
  }

  function filteredRows(){
    let rows = api?.rows || [];
    if(filter !== 'all') rows = rows.filter(row => category(row) === filter);
    return rows;
  }

  function render(){
    const rows = filteredRows();
    const unreadCount = (api?.rows || []).filter(unread).filter(row => api.enabled(category(row))).length;
    count.textContent = unreadCount + ' unread';
    if(!rows.length){
      list.innerHTML = '<div class="notification-empty">You’re all caught up. New chat, stock, and feed updates will show here.</div>';
      return;
    }

    list.innerHTML = rows.map(row => {
      const isUnread = unread(row);
      const quantity = row.count > 1 && category(row) === 'chat' ? ' · ' + row.count + ' new messages' : '';
      const title = row.title || (row.notif_type === 'dm_message' ? 'New direct message' : 'Notification');
      return `<button class="notification-item${isUnread ? ' unread' : ''}" type="button" data-id="${escapeHTML(row.id)}" data-link="${escapeHTML(row.link || '')}">
        <span class="notification-icon">${icon(row)}</span>
        <span class="notification-copy">
          <span class="notification-title">${escapeHTML(title)}${escapeHTML(quantity)}</span>
          <span class="notification-body">${escapeHTML(row.body || '')}</span>
          <span class="notification-meta">${escapeHTML(timeLabel(row.updated_at || row.last_msg_at || row.created_at))}${isUnread ? '<span class="notification-unread-dot"></span>' : ''}</span>
        </span>
      </button>`;
    }).join('');
  }

  function renderSettings(){
    const settings = api.settings;
    $('#notifyEnabled').checked = !!settings.enabled;
    $('#notifyChat').checked = !!settings.chat_enabled;
    $('#notifyStocks').checked = !!settings.stocks_enabled;
    $('#notifyNews').checked = !!settings.news_enabled;
    $('#stockThreshold').value = String(settings.stock_threshold || 3);
    $('#notificationSources').classList.toggle('notification-disabled', !settings.enabled);
    ['notifyChat','notifyStocks','notifyNews','stockThreshold'].forEach(id => {
      const el = document.getElementById(id);
      if(el) el.disabled = !settings.enabled;
    });
  }

  async function save(changes){
    try{
      await api.saveSettings(changes);
      renderSettings();
      render();
      state.textContent = 'Settings saved';
      setTimeout(() => { if(state.textContent === 'Settings saved') state.textContent = ''; }, 1800);
    }catch(e){
      state.textContent = 'Could not save settings. ' + (e.message || '');
    }
  }

  function safeNotificationLink(value){
    try{
      const url = new URL(value || '/chat', window.location.origin);
      if(url.protocol !== 'https:' && url.protocol !== 'http:') return '/chat';
      return url.href;
    }catch(e){ return '/chat'; }
  }

  async function openNotification(row){
    const id = Number(row.dataset.id);
    const target = safeNotificationLink(row.dataset.link || '/chat');
    try{ await api.markRead(id); }catch(e){}
    window.location.href = target;
  }

  async function init(){
    api = window.SiteNotifications;
    if(!api){
      await new Promise(resolve => document.addEventListener('360:notificationsReady', resolve, { once:true }));
      api = window.SiteNotifications;
    }
    await api.ready;

    const session = api.user;
    if(!session){
      state.innerHTML = 'Sign in to view notifications and manage notification preferences. <a class="notification-signin" href="/signin?from=%2Fnotifications">Sign in</a>';
      list.innerHTML = '<div class="notification-empty">Sign in to see your notifications.</div>';
      $('#notificationSettings').classList.add('notification-disabled');
      $('#markAllRead').disabled = true;
      ['notifyEnabled','notifyChat','notifyStocks','notifyNews','stockThreshold'].forEach(id => {
        const control = document.getElementById(id);
        if(control) control.disabled = true;
      });
      return;
    }

    state.textContent = '';
    $('#notifyEnabled').addEventListener('change', e => save({ enabled:e.target.checked }));
    $('#notifyChat').addEventListener('change', e => save({ chat_enabled:e.target.checked }));
    $('#notifyStocks').addEventListener('change', e => save({ stocks_enabled:e.target.checked }));
    $('#notifyNews').addEventListener('change', e => save({ news_enabled:e.target.checked }));
    $('#stockThreshold').addEventListener('change', e => save({ stock_threshold:Number(e.target.value) }));

    $('#markAllRead').addEventListener('click', async () => {
      try{ await api.markAllRead(); render(); state.textContent = 'All notifications marked as read'; }
      catch(e){ state.textContent = 'Could not mark notifications as read.'; }
    });

    filterButtons.forEach(button => button.addEventListener('click', () => {
      filter = button.dataset.filter;
      filterButtons.forEach(item => item.classList.toggle('active', item === button));
      render();
    }));

    list.addEventListener('click', e => {
      const row = e.target.closest('.notification-item');
      if(row) void openNotification(row);
    });

    await api.loadRows();
    renderSettings();
    render();
    document.addEventListener('360:notificationsUpdated', render);
    document.addEventListener('360:notificationSettingsChanged', () => { renderSettings(); render(); });
    document.addEventListener('visibilitychange', () => {
      if(document.visibilityState === 'visible') void api.refresh().then(render);
    });
  }

  init().catch(error => {
    console.error(error);
    state.textContent = 'Notifications could not be loaded. Please refresh the page.';
  });
})();
