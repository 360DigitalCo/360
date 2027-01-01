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
    if(kind === 'stocks'){
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17V9"/><path d="M10 17V5"/><path d="M16 17v-6"/><path d="m3 7 6-3 5 3 7-4"/><path d="M17 3h4v4"/></svg>';
    }
    if(kind === 'news'){
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v16H5z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/></svg>';
    }
    if(row.room_type === 'dm'){
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11h8"/><path d="M8 14h5"/></svg>';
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
    const markAllRead = $('#markAllRead');
    if(markAllRead) markAllRead.disabled = unreadCount === 0;

    if(!rows.length){
      const categoryName = filter === 'all' ? '' : filter;
      const emptyTitle = filter === 'all' ? 'You’re all caught up' : 'No ' + categoryName + ' notifications yet';
      const emptyBody = filter === 'all'
        ? 'New chat, stock, and feed updates will appear here.'
        : 'Switch to All to see other updates, or check back when this category has something new.';
      list.innerHTML = `<div class="notification-empty">
        <span class="notification-empty-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="m7 9 3 3 7-5"/></svg></span>
        <strong>${escapeHTML(emptyTitle)}</strong>
        <span>${escapeHTML(emptyBody)}</span>
      </div>`;
      return;
    }

    list.innerHTML = rows.map(row => {
      const isUnread = unread(row);
      const kind = category(row);
      const kindLabel = kind === 'stocks' ? 'Stocks' : kind === 'news' ? 'News' : 'Chat';
      const quantity = row.count > 1 && kind === 'chat' ? ' · ' + row.count + ' new messages' : '';
      const title = row.title || (row.notif_type === 'dm_message' ? 'New direct message' : 'Notification');
      const timestamp = row.updated_at || row.last_msg_at || row.created_at;
      return `<button class="notification-item${isUnread ? ' unread' : ''}" type="button" data-category="${kind}" data-id="${escapeHTML(row.id)}" data-link="${escapeHTML(row.link || '')}">
        <span class="notification-icon" aria-hidden="true">${icon(row)}</span>
        <span class="notification-copy">
          <span class="notification-title">${escapeHTML(title)}${escapeHTML(quantity)}</span>
          <span class="notification-body">${escapeHTML(row.body || '')}</span>
          <span class="notification-meta">
            <span class="notification-kind">${kindLabel}</span>
            <span class="notification-time">${escapeHTML(timeLabel(timestamp))}</span>
            ${isUnread ? '<span class="notification-unread-dot" aria-label="Unread"></span>' : ''}
          </span>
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

    filterButtons.forEach(button => {
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', 'notificationsList');
      button.setAttribute('aria-selected', String(button.classList.contains('active')));
      button.addEventListener('click', () => {
        filter = button.dataset.filter;
        filterButtons.forEach(item => {
          const selected = item === button;
          item.classList.toggle('active', selected);
          item.setAttribute('aria-selected', String(selected));
        });
        render();
      });
    });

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
