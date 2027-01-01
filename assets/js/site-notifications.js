/* Site-wide notifications for 360.
   Uses chat_notifications for the inbox and per-user settings for preferences. */
(function(){
  'use strict';

  const DB = () => window.supabaseClient;
  const STOCK_FN = 'https://wiswfpfsjiowtrdyqpxy.supabase.co/functions/v1/stock-data';
  const DEFAULTS = {
    enabled: true,
    chat_enabled: true,
    stocks_enabled: true,
    news_enabled: true,
    stock_threshold: 3
  };

  let user = null;
  let settings = { ...DEFAULTS };
  let rows = [];
  let channel = null;
  let lastStockCheck = 0;
  let lastFeedCheck = 0;

  function localGet(key, fallback){
    try{
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    }catch(e){ return fallback; }
  }

  function localSet(key, value){
    try{ localStorage.setItem(key, value); }catch(e){}
  }

  function injectStyles(){
    if(document.getElementById('360-site-notif-styles')) return;
    const style = document.createElement('style');
    style.id = '360-site-notif-styles';
    style.textContent = `
      .user-chip{position:relative;}
      .ucd-notifications{display:flex;align-items:center;width:100%;}
      .user-chip-notif-dot{display:block;width:8px;height:8px;flex:none;margin-left:auto;border-radius:50%;background:var(--a);border:1.5px solid var(--bg,#fff);box-shadow:none;}
      .user-chip-notif-dot[hidden]{display:none;}
    `;
    document.head.appendChild(style);
  }

  function categoryFor(row){
    if(row.room_type === 'stock') return 'stocks';
    if(row.room_type === 'news') return 'news';
    return 'chat';
  }

  function enabled(category){
    if(!user || !settings.enabled) return false;
    if(category === 'stocks') return !!settings.stocks_enabled;
    if(category === 'news') return !!settings.news_enabled;
    return !!settings.chat_enabled;
  }

  function visibleUnread(){
    return rows.filter(row => (row.count > 0 || !row.is_read) && enabled(categoryFor(row)));
  }

  function updateDot(){
    const dot = document.querySelector('.user-chip-notif-dot');
    if(!dot) return;
    const count = visibleUnread().length;
    dot.hidden = count === 0;
    dot.title = count ? count + ' unread notification' + (count === 1 ? '' : 's') : 'Notifications';
    dot.setAttribute('aria-label', dot.title);
  }

  async function loadSettings(){
    if(!user) return;
    const client = DB();
    const { data, error } = await client
      .from('user_notification_settings')
      .select('enabled,chat_enabled,stocks_enabled,news_enabled,stock_threshold')
      .eq('user_id', user.id)
      .maybeSingle();

    if(error){
      console.warn('360 notification settings could not be loaded:', error.message);
      settings = { ...DEFAULTS };
      return;
    }

    if(data){
      settings = { ...DEFAULTS, ...data };
      return;
    }

    const { data: created, error: createError } = await client
      .from('user_notification_settings')
      .upsert({ user_id: user.id, ...DEFAULTS }, { onConflict: 'user_id', ignoreDuplicates: true })
      .select('enabled,chat_enabled,stocks_enabled,news_enabled,stock_threshold')
      .maybeSingle();

    if(createError) console.warn('360 notification settings could not be created:', createError.message);
    settings = { ...DEFAULTS, ...(created || {}) };
  }

  async function loadRows(){
    if(!user) {
      rows = [];
      updateDot();
      return rows;
    }

    const { data, error } = await DB()
      .from('chat_notifications')
      .select('id,user_id,room_type,room_id,count,last_msg_at,updated_at,notif_type,title,body,link,is_read')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(100);

    if(error){
      console.warn('360 notifications could not be loaded:', error.message);
      return rows;
    }

    rows = data || [];
    updateDot();
    document.dispatchEvent(new CustomEvent('360:notificationsUpdated', {
      detail: { rows: [...rows], unread: visibleUnread().length }
    }));
    return rows;
  }

  async function refresh(){
    if(!user) return [];
    await loadRows();
    updateDot();
    void checkStockBookmarks();
    void checkCustomFeeds();
    return rows;
  }

  async function saveSettings(changes){
    if(!user) throw new Error('Sign in to change notification settings.');
    settings = { ...settings, ...changes };
    const payload = {
      user_id: user.id,
      ...settings,
      updated_at: new Date().toISOString()
    };
    const { error } = await DB()
      .from('user_notification_settings')
      .upsert(payload, { onConflict: 'user_id' });

    if(error) throw error;
    updateDot();
    document.dispatchEvent(new CustomEvent('360:notificationSettingsChanged', { detail: { ...settings } }));
    if(settings.enabled && changes.stocks_enabled === true || settings.enabled && changes.enabled === true){
      lastStockCheck = 0;
      localSet('360_stock_check_' + user.id, '0');
      void checkStockBookmarks(true);
    }
    if(settings.enabled && changes.news_enabled === true || settings.enabled && changes.enabled === true){
      lastFeedCheck = 0;
      localSet('360_notif_feed_check_' + user.id, '0');
      void checkCustomFeeds(true);
    }
    return { ...settings };
  }

  async function markRead(id){
    if(!user) return;
    const { error } = await DB()
      .from('chat_notifications')
      .update({ is_read: true, count: 0, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id);
    if(error) throw error;
    await loadRows();
  }

  async function markAllRead(){
    if(!user) return;
    const { error } = await DB()
      .from('chat_notifications')
      .update({ is_read: true, count: 0, updated_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .or('is_read.eq.false,count.gt.0');
    if(error) throw error;
    await loadRows();
  }

  async function add(category, key, title, body, link){
    if(!user || !enabled(category)) return false;
    const roomType = category === 'stocks' ? 'stock' : 'news';
    const payload = {
      user_id: user.id,
      room_type: roomType,
      room_id: String(key).slice(0, 240),
      count: 1,
      last_msg_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      notif_type: category === 'stocks' ? 'stock_move' : 'news_feed',
      title: String(title || 'New notification').slice(0, 180),
      body: String(body || '').slice(0, 500),
      link: String(link || '').slice(0, 1000),
      is_read: false
    };
    const { error } = await DB().from('chat_notifications').insert(payload);
    if(error && error.code !== '23505'){
      console.warn('360 notification could not be saved:', error.message);
      return false;
    }
    if(!error) await loadRows();
    return !error;
  }

  function hashString(value){
    let hash = 2166136261;
    for(let i=0;i<value.length;i++){
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  async function fetchStock(symbol){
    const url = STOCK_FN + '?symbol=' + encodeURIComponent(symbol) + '&range=1d';
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
    const data = await response.json();
    if(!response.ok || data.error) throw new Error(data.error || 'Stock quote unavailable');
    return data;
  }

  async function checkStockBookmarks(force = false){
    if(!user || !enabled('stocks')) return;
    const now = Date.now();
    if(!force && now - lastStockCheck < 4 * 60 * 60 * 1000) return;
    const stored = Number(localGet('360_stock_check_' + user.id, '0'));
    if(!force && now - stored < 4 * 60 * 60 * 1000) return;
    lastStockCheck = now;
    localSet('360_stock_check_' + user.id, String(now));

    const { data, error } = await DB()
      .from('stock_bookmarks')
      .select('symbol,company_name')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30);
    if(error || !data?.length) return;

    const threshold = Number(settings.stock_threshold) || 3;
    const dateKey = new Date().toISOString().slice(0, 10);
    let index = 0;

    async function worker(){
      while(index < data.length){
        const item = data[index++];
        try{
          const quote = await fetchStock(item.symbol);
          const change = Number(quote.changePct);
          if(!Number.isFinite(change) || Math.abs(change) < threshold) continue;
          const direction = change >= 0 ? 'up' : 'down';
          const title = item.symbol + ' is ' + direction + ' ' + Math.abs(change).toFixed(2) + '% today';
          const body = (item.company_name || quote.companyName || item.symbol) +
            ' moved ' + (change >= 0 ? '+' : '') + change.toFixed(2) +
            '% today. Your alert threshold is ' + threshold + '%.';
          await add('stocks', item.symbol + ':' + dateKey, title, body,
            '/stocks.html?symbol=' + encodeURIComponent(item.symbol));
        }catch(e){
          console.warn('360 stock alert check failed for ' + item.symbol + ':', e.message);
        }
      }
    }

    await Promise.all([worker(), worker(), worker()]);
  }

  function parseFeedXml(xml, sourceUrl){
    try{
      const doc = new DOMParser().parseFromString(xml, 'text/xml');
      return Array.from(doc.querySelectorAll('item, entry')).map(node => {
        const linkNode = node.querySelector('link');
        return {
          title: node.querySelector('title')?.textContent?.trim() || 'New article',
          link: linkNode?.getAttribute('href') || linkNode?.textContent?.trim() || node.querySelector('guid, id')?.textContent?.trim() || sourceUrl,
          description: node.querySelector('description, summary, content')?.textContent?.trim() || '',
          pubDate: node.querySelector('pubDate, published, updated')?.textContent?.trim() || ''
        };
      });
    }catch(e){ return []; }
  }

  async function fetchFeed(url){
    const proxies = [
      async () => {
        const response = await fetch('https://api.rss2json.com/v1/api.json?count=25&rss_url=' + encodeURIComponent(url), { signal: AbortSignal.timeout(8000) });
        if(!response.ok) throw new Error('RSS proxy failed');
        const json = await response.json();
        return (json.items || []).map(item => ({
          title: item.title || 'New article',
          link: item.link || item.guid || url,
          description: item.description || item.content || '',
          pubDate: item.pubDate || ''
        }));
      },
      async () => {
        const response = await fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(url), { signal: AbortSignal.timeout(8000) });
        if(!response.ok) throw new Error('Feed proxy failed');
        return parseFeedXml(await response.text(), url);
      },
      async () => {
        const response = await fetch('https://corsproxy.io/?' + encodeURIComponent(url), { signal: AbortSignal.timeout(8000) });
        if(!response.ok) throw new Error('Feed proxy failed');
        return parseFeedXml(await response.text(), url);
      }
    ];

    for(const proxy of proxies){
      try{
        const items = await proxy();
        if(items.length) return items.filter(item => item.title && item.link);
      }catch(e){}
    }
    return [];
  }

  async function checkCustomFeeds(force = false){
    if(!user || !enabled('news')) return;
    const now = Date.now();
    const last = Number(localGet('360_notif_feed_check_' + user.id, '0'));
    if(!force && (now - last < 30 * 60 * 1000 || now - lastFeedCheck < 30 * 60 * 1000)) return;
    lastFeedCheck = now;
    localSet('360_notif_feed_check_' + user.id, String(now));

    let feeds = [];
    let seen = {};
    try{ feeds = JSON.parse(localGet('360_rss_feeds', '[]')); }catch(e){}
    try{ seen = JSON.parse(localGet('360_notif_seen_feeds_' + user.id, '{}')); }catch(e){}
    if(!Array.isArray(feeds) || !feeds.length) return;

    for(const feed of feeds.slice(0, 12)){
      let parsed;
      try{
        const candidate = new URL(feed);
        if(candidate.protocol !== 'http:' && candidate.protocol !== 'https:') continue;
        parsed = await fetchFeed(candidate.href);
      }catch(e){ continue; }
      if(!parsed.length) continue;

      const ids = parsed.slice(0, 25).map(item => String(item.link || item.title));
      if(!Array.isArray(seen[feed])){
        seen[feed] = ids;
        continue;
      }

      const old = new Set(seen[feed]);
      const fresh = parsed.filter(item => !old.has(String(item.link || item.title))).slice(0, 3);
      for(const item of fresh){
        let source = 'Your custom RSS feed';
        try{ source = new URL(feed).hostname.replace(/^www\./, ''); }catch(e){}
        const key = 'rss:' + hashString(feed + '|' + (item.link || item.title));
        await add('news', key, item.title, source + (item.description ? ' · ' + item.description.slice(0, 180) : ''),
          item.link || feed);
      }
      seen[feed] = [...new Set([...ids, ...seen[feed]])].slice(0, 80);
    }

    localSet('360_notif_seen_feeds_' + user.id, JSON.stringify(seen));
  }

  function attachRealtime(){
    if(channel && DB()) DB().removeChannel(channel);
    if(!user || !DB()) return;
    channel = DB().channel('site-notifications-' + user.id)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'chat_notifications',
        filter: 'user_id=eq.' + user.id
      }, () => { void loadRows(); })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'user_notification_settings',
        filter: 'user_id=eq.' + user.id
      }, async () => { await loadSettings(); await loadRows(); })
      .subscribe();
  }

  async function start(session){
    if(channel && DB()) DB().removeChannel(channel);
    channel = null;
    user = session?.user || null;
    settings = { ...DEFAULTS };
    rows = [];
    lastStockCheck = 0;
    lastFeedCheck = 0;
    if(!user){
      updateDot();
      document.dispatchEvent(new CustomEvent('360:notificationsUpdated', { detail: { rows: [], unread: 0 } }));
      return;
    }
    await loadSettings();
    await loadRows();
    attachRealtime();
    void checkStockBookmarks();
    void checkCustomFeeds();
  }

  const api = {
    ready: null,
    get user(){ return user; },
    get settings(){ return { ...settings }; },
    get rows(){ return [...rows]; },
    enabled,
    loadRows,
    refresh,
    saveSettings,
    markRead,
    markAllRead,
    checkStockBookmarks,
    checkCustomFeeds,
    add
  };

  async function init(){
    injectStyles();
    const chipHost = document.querySelector('.auth-top-right') || document.body;
    if(chipHost){
      const observer = new MutationObserver(() => updateDot());
      observer.observe(chipHost, { childList:true, subtree:true });
    }
    const client = DB();
    if(!client) return;
    const { data: { session } } = await client.auth.getSession();
    await start(session);
    client.auth.onAuthStateChange((event, session) => {
      if(event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED'){
        void start(session);
      }
    });
    window.addEventListener('focus', () => { void refresh(); });
    document.addEventListener('visibilitychange', () => {
      if(document.visibilityState === 'visible') void refresh();
    });
    setInterval(() => { void refresh(); }, 60000);
  }

  api.ready = init();
  window.SiteNotifications = api;
  api.ready.then(() => {
    document.dispatchEvent(new CustomEvent('360:notificationsReady', { detail: api }));
  });
})();
