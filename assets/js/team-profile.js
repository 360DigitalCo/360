(function () {
  'use strict';

  const root = document.querySelector('[data-team-profile]');
  if (!root) return;

  const username = root.dataset.teamProfile;
  const card = document.getElementById('team-profile-content');
  const status = document.getElementById('team-page-status');

  const icons = {
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>'
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function initials(value) {
    return String(value || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
  }

  function safeImage(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' ? parsed.href : '';
    } catch (_) {
      return '';
    }
  }

  function renderError(message) {
    card.classList.remove('team-loading');
    card.setAttribute('aria-busy', 'false');
    card.innerHTML = '<div class="team-error">' + escapeHtml(message) + '</div>';
    status.textContent = '';
  }

  function renderProfile(profile, session) {
    card.classList.remove('team-loading');
    card.setAttribute('aria-busy', 'false');
    const name = profile.display_name || profile.username;
    const avatar = safeImage(profile.avatar_url);
    const adminBadge = profile.role === 'admin'
      ? '<span class="team-badge team-badge--admin">Admin</span>'
      : '';
    const tagText = String(profile.tag || '').trim();
    const profileTag = tagText && tagText.toLowerCase() !== 'unknown'
      ? '<span class="team-badge team-badge--tag">' + escapeHtml(tagText) + '</span>'
      : '';
    const email = String(profile.email || '').trim();
    const bio = String(profile.bio || '');
    const isOwner = Boolean(session && session.user && session.user.id === profile.id);

    const avatarHtml = avatar
      ? '<img class="team-avatar" id="team-avatar" src="' + escapeHtml(avatar) + '" alt="' + escapeHtml(name) + '" referrerpolicy="no-referrer">'
      : '<div class="team-avatar-fallback" aria-label="' + escapeHtml(name) + '">' + escapeHtml(initials(name)) + '</div>';

    const contactHtml = email
      ? '<div class="team-contact">' +
          '<a class="team-contact-link" href="mailto:' + escapeHtml(email) + '">' + icons.mail + '<span>' + escapeHtml(email) + '</span></a>' +
          '<button class="team-copy-email" type="button" data-copy-email="' + escapeHtml(email) + '">' + icons.copy + '<span>Copy email</span></button>' +
        '</div>'
      : '';

    const editorHtml = isOwner
      ? '<form class="team-editor is-visible" id="team-bio-form">' +
          '<label for="team-bio-input">Edit your description</label>' +
          '<textarea id="team-bio-input" maxlength="2000" placeholder="Write a short description about yourself…">' + escapeHtml(bio) + '</textarea>' +
          '<div class="team-editor-actions"><button class="team-save" id="team-save" type="submit">Save description</button><span class="team-save-status" id="team-save-status">Only you can edit this field from your account.</span></div>' +
        '</form>'
      : '';

    card.innerHTML =
      '<section class="team-profile-card" aria-label="' + escapeHtml(name) + ' profile">' +
        '<div class="team-visual">' +
          '<div class="team-avatar-wrap">' + avatarHtml + '</div>' +
          '<div class="team-visual-caption">360Digital, Co. team</div>' +
        '</div>' +
        '<div class="team-main">' +
          '<h1 class="team-name">' + escapeHtml(name) + '</h1>' +
          '<div class="team-handle">@' + escapeHtml(profile.username) + '</div>' +
          '<div class="team-badges">' +
            '<span class="team-badge team-badge--employee">360Digital, Co. employee</span>' +
            adminBadge + profileTag +
          '</div>' +
          contactHtml +
        '</div>' +
      '</section>' +
      '<div class="team-lower">' +
        '<section class="team-section" aria-labelledby="team-about-heading">' +
          '<h2 id="team-about-heading">About</h2>' +
          (bio.trim()
            ? '<p class="team-bio" id="team-bio-display">' + escapeHtml(bio) + '</p>'
            : '<p class="team-bio-empty" id="team-bio-display">No description has been added yet.</p>') +
          editorHtml +
        '</section>' +
      '</div>';

    const image = document.getElementById('team-avatar');
    if (image) {
      image.addEventListener('error', function () {
        const fallback = document.createElement('div');
        fallback.className = 'team-avatar-fallback';
        fallback.textContent = initials(name);
        fallback.setAttribute('aria-label', name);
        image.replaceWith(fallback);
      }, { once: true });
    }

    const copyButton = card.querySelector('[data-copy-email]');
    if (copyButton) {
      copyButton.addEventListener('click', async function () {
        const value = copyButton.getAttribute('data-copy-email') || '';
        try {
          await navigator.clipboard.writeText(value);
          copyButton.querySelector('span').textContent = 'Copied';
        } catch (_) {
          copyButton.querySelector('span').textContent = 'Copy unavailable';
        }
      });
    }

    const form = document.getElementById('team-bio-form');
    if (form) {
      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        const button = document.getElementById('team-save');
        const saveStatus = document.getElementById('team-save-status');
        const input = document.getElementById('team-bio-input');
        const nextBio = input.value.trim();
        button.disabled = true;
        saveStatus.textContent = 'Saving…';

        const { error } = await supabaseClient
          .from('profiles')
          .update({ bio: nextBio || null })
          .eq('id', profile.id);

        button.disabled = false;
        if (error) {
          saveStatus.textContent = error.message || 'Could not save. Check your account permissions.';
          return;
        }

        profile.bio = nextBio;
        const display = document.getElementById('team-bio-display');
        display.className = nextBio ? 'team-bio' : 'team-bio-empty';
        display.textContent = nextBio || 'No description has been added yet.';
        saveStatus.textContent = 'Saved to your 360 profile.';
      });
    }

    status.textContent = '';
    document.title = name + ' | 360Digital, Co.';
  }

  async function init() {
    try {
      if (typeof supabaseClient === 'undefined') {
        throw new Error('The 360 Supabase client did not load. Refresh the page and try again.');
      }

      const [profilesResult, sessionResult] = await Promise.all([
        supabaseClient.rpc('get_360_team_profiles'),
        supabaseClient.auth.getSession()
      ]);

      if (profilesResult.error) throw profilesResult.error;
      const profiles = profilesResult.data || [];
      const profile = profiles.find(item => String(item.username || '').toLowerCase() === username.toLowerCase());
      if (!profile) {
        throw new Error('This team profile is not available.');
      }

      renderProfile(profile, sessionResult.data && sessionResult.data.session);
    } catch (error) {
      console.error('[360 team profile]', error);
      renderError(error && error.message ? error.message : 'Could not load this profile.');
    }
  }

  init();
})();
