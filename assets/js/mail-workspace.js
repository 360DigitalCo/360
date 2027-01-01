/* 360 Mail local workspace features.
   Archive, spam, trash, snooze and drafts intentionally stay in this browser.
   No table, migration, Storage bucket or Edge Function is created here. */
(() => {
    'use strict';

    const $ = id => document.getElementById(id);
    const PREFIX = '360mail_workspace_v1:';
    let store = { archived: [], spam: [], trash: [], snoozed: {}, drafts: [], blockedSenders: [] };
    let storeKey = '';
    let activeDraftId = null;
    let draftTimer = 0;
    let modalWasOpen = false;
    let pendingSnoozeIds = [];
    let toastTimer = 0;
    let undoHandler = null;
    let initializedUser = null;
    let listenersBound = false;
    let rowObserver = null;
    let snoozeTimer = null;
    let lottieScriptPromise = null;
    const rowActionAnimations = new WeakMap();
    const rowActionAnimationIds = { archive: 'archive', trash: 'trash', 'delete-forever': 'trash', 'read-toggle': 'mail', restore: 'mail' };
    let contactDebounce = 0;
    let displayPrefsKey = '';
    let displayPrefs = { readerLayout: 'split', density: 'comfortable', inboxView: 'classic', previewLines: 2, listOrder: 'sender', senderImages: true };

    const labels = {
        inbox: 'Inbox', sent: 'Sent', starred: 'Starred', scheduled: 'Scheduled',
        snoozed: 'Snoozed', drafts: 'Drafts', archive: 'Archive', spam: 'Spam', trash: 'Trash'
    };

    function context() {
        return window.Mail360 ? window.Mail360.getContext() : null;
    }

    function unique(list) {
        return [...new Set((list || []).filter(Boolean))];
    }

    function loadStore() {
        try {
            const raw = localStorage.getItem(storeKey);
            const parsed = raw ? JSON.parse(raw) : {};
            store = {
                archived: unique(parsed.archived),
                spam: unique(parsed.spam),
                trash: unique(parsed.trash),
                snoozed: parsed.snoozed && typeof parsed.snoozed === 'object' ? parsed.snoozed : {},
                drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
                blockedSenders: unique(parsed.blockedSenders)
            };
        } catch {
            store = { archived: [], spam: [], trash: [], snoozed: {}, drafts: [], blockedSenders: [] };
        }
    }

    function persist() {
        try {
            localStorage.setItem(storeKey, JSON.stringify(store));
            return true;
        } catch {
            showToast('Browser storage is full. Some local mail changes could not be saved.');
            return false;
        }
    }

    function has(list, id) {
        return Array.isArray(list) && list.includes(id);
    }

    function removeFrom(list, ids) {
        const remove = new Set(ids);
        return (list || []).filter(id => !remove.has(id));
    }

    function snapshot() {
        return JSON.parse(JSON.stringify(store));
    }

    function restoreSnapshot(previous) {
        store = previous;
        persist();
        refresh();
    }

    function refresh() {
        updateDraftBadge();
        updateTrashBadge();
        if (window.Mail360) window.Mail360.refresh();
        enhanceRows();
        updateReaderActions();
        applyDisplayPrefs();
    }

    function currentTitle() {
        const ctx = context();
        return labels[ctx?.currentFolder] || ctx?.currentFolder || 'Inbox';
    }

    function refreshFolder() {
        const ctx = context();
        if (!ctx) return;
        updateTrashBadge();
        window.Mail360.setFolder(ctx.currentFolder, currentTitle());
    }

    function updateDraftBadge() {
        const badge = $('draftsBadge');
        if (!badge) return;
        const count = store.drafts.length;
        badge.textContent = count > 99 ? '99+' : String(count);
        badge.style.display = count ? 'inline-flex' : 'none';
    }

    function updateTrashBadge() {
        const badge = $('trashBadge');
        if (!badge) return;
        const ctx = context();
        const knownIds = new Set((ctx?.emails || []).map(item => item.id));
        const count = store.trash.filter(id => knownIds.has(id)).length;
        badge.textContent = count > 99 ? '99+' : String(count);
        badge.style.display = count ? 'inline-flex' : 'none';
    }

    function loadDisplayPrefs() {
        const ctx = context();
        if (!ctx?.user) return;
        displayPrefsKey = '360mail_display:' + ctx.user.id;
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(displayPrefsKey) || '{}'); } catch {}
        const layouts = ['split', 'bottom', 'focus', 'full'];
        const densities = ['compact', 'comfortable', 'spacious'];
        const inboxViews = ['classic', 'gmail'];
        displayPrefs = {
            readerLayout: layouts.includes(saved.readerLayout) ? saved.readerLayout : 'split',
            density: densities.includes(saved.density) ? saved.density : 'comfortable',
            inboxView: inboxViews.includes(saved.inboxView) ? saved.inboxView : 'classic',
            previewLines: [0, 1, 2].includes(Number(saved.previewLines)) ? Number(saved.previewLines) : 2,
            listOrder: ['sender', 'subject'].includes(saved.listOrder) ? saved.listOrder : 'sender',
            senderImages: saved.senderImages !== false
        };
        applyDisplayPrefs();
    }

    function saveDisplayPrefs() {
        if (!displayPrefsKey) return;
        try {
            localStorage.setItem(displayPrefsKey, JSON.stringify(displayPrefs));
        } catch {
            showToast('Could not save display preferences in this browser.');
        }
    }

    function applyDisplayPrefs() {
        const app = $('mailApp');
        if (!app) return;
        const ctx = context();
        const reader = $('mailReadContent');
        const settings = $('mailSettings');
        const settingsOpen = !!settings && settings.style.display !== 'none';
        const readerOpen = settingsOpen || (!!ctx?.selectedId && reader?.style.display !== 'none');

        app.dataset.readerLayout = displayPrefs.readerLayout;
        app.dataset.density = displayPrefs.density;
        app.dataset.inboxView = displayPrefs.inboxView;
        app.dataset.previewLines = String(displayPrefs.previewLines);
        app.dataset.listOrder = displayPrefs.listOrder;
        app.dataset.senderImages = displayPrefs.senderImages ? 'on' : 'off';
        app.classList.toggle('reader-open', readerOpen);

        ['mailLayoutSelect', 'msReadingLayout'].forEach(id => {
            const control = $(id);
            if (control && control.value !== displayPrefs.readerLayout) control.value = displayPrefs.readerLayout;
        });
        const densityControl = $('msMailDensity');
        if (densityControl && densityControl.value !== displayPrefs.density) densityControl.value = displayPrefs.density;
        const inboxViewControl = $('msInboxView');
        if (inboxViewControl && inboxViewControl.value !== displayPrefs.inboxView) inboxViewControl.value = displayPrefs.inboxView;
        const previewLinesControl = $('msPreviewLines');
        if (previewLinesControl && previewLinesControl.value !== String(displayPrefs.previewLines)) previewLinesControl.value = String(displayPrefs.previewLines);
        const listOrderControl = $('msListOrder');
        if (listOrderControl && listOrderControl.value !== displayPrefs.listOrder) listOrderControl.value = displayPrefs.listOrder;
        const senderImagesControl = $('msSenderImages');
        if (senderImagesControl) senderImagesControl.checked = displayPrefs.senderImages;

        const back = $('rdBack');
        if (back) {
            const shouldShow = displayPrefs.readerLayout === 'focus'
                || displayPrefs.readerLayout === 'full'
                || window.innerWidth < 900
                || (displayPrefs.inboxView === 'gmail' && !!ctx?.selectedId && readerOpen);
            back.style.display = shouldShow ? 'inline-flex' : 'none';
        }
    }

    function setReaderLayout(value) {
        const layouts = ['split', 'bottom', 'focus', 'full'];
        if (!layouts.includes(value)) return;
        displayPrefs.readerLayout = value;
        saveDisplayPrefs();
        applyDisplayPrefs();
    }

    function setMailDensity(value) {
        const densities = ['compact', 'comfortable', 'spacious'];
        if (!densities.includes(value)) return;
        displayPrefs.density = value;
        saveDisplayPrefs();
        applyDisplayPrefs();
    }

    function setInboxView(value) {
        const inboxViews = ['classic', 'gmail'];
        if (!inboxViews.includes(value)) return;
        displayPrefs.inboxView = value;
        saveDisplayPrefs();
        applyDisplayPrefs();
    }

    function setPreviewLines(value) {
        const lines = Number(value);
        if (![0, 1, 2].includes(lines)) return;
        displayPrefs.previewLines = lines;
        saveDisplayPrefs();
        applyDisplayPrefs();
    }

    function setListOrder(value) {
        if (!['sender', 'subject'].includes(value)) return;
        displayPrefs.listOrder = value;
        saveDisplayPrefs();
        applyDisplayPrefs();
    }

    function setSenderImages(value) {
        displayPrefs.senderImages = !!value;
        saveDisplayPrefs();
        applyDisplayPrefs();
        if (displayPrefs.senderImages) window.Mail360?.refreshSenderAvatars?.();
    }

    function closeReader() {
        if (!window.Mail360) return;
        window.Mail360.clearSelection();
        if (window.innerWidth < 900) {
            $('mailReadPane')?.classList.remove('show');
            $('mailListPanel')?.classList.add('show');
        }
        applyDisplayPrefs();
    }

    function isBlocked(item) {
        const sender = extractAddress(item?.from_addr);
        return !!sender && has(store.blockedSenders, sender);
    }

    function filterList(list, folder) {
        const now = Date.now();
        if (folder === 'archive') return list.filter(item => has(store.archived, item.id) && !has(store.trash, item.id));
        if (folder === 'spam') return list.filter(item => (has(store.spam, item.id) || isBlocked(item)) && !has(store.trash, item.id));
        if (folder === 'trash') return list.filter(item => has(store.trash, item.id));
        if (folder === 'snoozed') return list.filter(item => {
            const until = Date.parse(store.snoozed[item.id] || '');
            return Number.isFinite(until) && until > now && !has(store.trash, item.id);
        });
        if (folder === 'drafts') return [];
        return list.filter(item => {
            if (has(store.trash, item.id) || has(store.spam, item.id) || has(store.archived, item.id) || isBlocked(item)) return false;
            const until = Date.parse(store.snoozed[item.id] || '');
            return !Number.isFinite(until) || until <= now;
        });
    }

    function showToast(message, undo) {
        const shell = $('mailWorkspaceToast');
        const text = $('mailWorkspaceToastText');
        const button = $('mailWorkspaceUndo');
        if (!shell || !text || !button) return;
        text.textContent = message;
        undoHandler = typeof undo === 'function' ? undo : null;
        button.hidden = !undoHandler;
        shell.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            shell.classList.remove('show');
            undoHandler = null;
        }, 6500);
    }

    function runWithUndo(message, ids, mutate) {
        const before = snapshot();
        mutate(ids);
        persist();
        refreshFolder();
        showToast(message, () => restoreSnapshot(before));
    }

    function clearStatus(ids) {
        store.archived = removeFrom(store.archived, ids);
        store.spam = removeFrom(store.spam, ids);
        store.trash = removeFrom(store.trash, ids);
        ids.forEach(id => delete store.snoozed[id]);
    }

    function archiveItems(ids) {
        ids = unique(ids);
        if (!ids.length) return;
        runWithUndo(ids.length === 1 ? 'Message archived' : ids.length + ' messages archived', ids, list => {
            clearStatus(list);
            store.archived = unique(store.archived.concat(list));
        });
    }

    function spamItems(ids) {
        ids = unique(ids);
        if (!ids.length) return;
        runWithUndo(ids.length === 1 ? 'Moved to Spam' : 'Moved ' + ids.length + ' messages to Spam', ids, list => {
            clearStatus(list);
            store.spam = unique(store.spam.concat(list));
        });
    }

    function trashItems(ids) {
        ids = unique(ids);
        if (!ids.length) return;
        runWithUndo(ids.length === 1 ? 'Moved to Trash' : 'Moved ' + ids.length + ' messages to Trash', ids, list => {
            clearStatus(list);
            store.trash = unique(store.trash.concat(list));
        });
    }

    function restoreItems(ids) {
        ids = unique(ids);
        if (!ids.length) return;
        runWithUndo(ids.length === 1 ? 'Message restored' : 'Restored ' + ids.length + ' messages', ids, list => {
            clearStatus(list);
        });
    }

    function moveToInbox(ids) {
        restoreItems(ids);
    }

    async function permanentlyDelete(ids) {
        ids = unique(ids);
        if (!ids.length) return;
        const before = snapshot();
        clearStatus(ids);
        persist();
        try {
            await window.Mail360.deleteFromServer(ids);
            refresh();
            showToast(ids.length === 1 ? 'Message permanently deleted' : ids.length + ' messages permanently deleted');
        } catch (error) {
            store = before;
            persist();
            refresh();
            showToast('Could not delete message: ' + (error?.message || 'Unknown error'));
        }
    }

    function openSnooze(ids) {
        pendingSnoozeIds = unique(ids);
        if (!pendingSnoozeIds.length) return;
        const menu = $('mailSnoozeMenu');
        if (menu) menu.classList.add('open');
        $('mailSnoozePreset').value = 'later';
        $('mailSnoozeCustom').style.display = 'none';
        $('mailSnoozeCustom').value = '';
    }

    function nextLocalDate(hour, minute, weekday) {
        const date = new Date();
        date.setSeconds(0, 0);
        if (weekday !== undefined) {
            const delta = (weekday - date.getDay() + 7) % 7 || 7;
            date.setDate(date.getDate() + delta);
        }
        date.setHours(hour, minute, 0, 0);
        if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
        return date;
    }

    function getSnoozeDate() {
        const preset = $('mailSnoozePreset').value;
        if (preset === 'custom') {
            const value = $('mailSnoozeCustom').value;
            const date = value ? new Date(value) : null;
            return date && date.getTime() > Date.now() ? date : null;
        }
        if (preset === 'later') {
            const today = new Date();
            today.setHours(18, 0, 0, 0);
            if (today.getTime() <= Date.now()) today.setDate(today.getDate() + 1);
            return today;
        }
        if (preset === 'tomorrow') {
            const date = new Date();
            date.setDate(date.getDate() + 1);
            date.setHours(8, 0, 0, 0);
            return date;
        }
        if (preset === 'weekend') return nextLocalDate(8, 0, 6);
        if (preset === 'nextweek') return nextLocalDate(8, 0, 1);
        return null;
    }

    function saveSnooze() {
        const date = getSnoozeDate();
        if (!date) {
            showToast('Choose a future snooze time.');
            return;
        }
        const ids = pendingSnoozeIds.slice();
        runWithUndo('Snoozed until ' + date.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }), ids, list => {
            clearStatus(list);
            list.forEach(id => { store.snoozed[id] = date.toISOString(); });
        });
        $('mailSnoozeMenu').classList.remove('open');
        pendingSnoozeIds = [];
    }

    function applyRuleActions(entries) {
        if (!storeKey || !Array.isArray(entries) || !entries.length) return;
        entries.forEach(entry => {
            const id = entry?.id;
            const action = entry?.action;
            if (!id || !['archive', 'spam', 'trash'].includes(action)) return;
            clearStatus([id]);
            if (action === 'archive') store.archived = unique(store.archived.concat([id]));
            if (action === 'spam') store.spam = unique(store.spam.concat([id]));
            if (action === 'trash') store.trash = unique(store.trash.concat([id]));
        });
        persist();
        refresh();
    }

    async function performAction(action, ids) {
        ids = unique(ids);
        if (!ids.length) return;
        const folder = context()?.currentFolder;
        if (action === 'archive') {
            if (folder === 'archive' || folder === 'spam' || folder === 'trash') moveToInbox(ids);
            else archiveItems(ids);
        } else if (action === 'spam') {
            if (folder === 'spam') moveToInbox(ids);
            else spamItems(ids);
        } else if (action === 'trash') {
            if (folder === 'trash') window.Mail360.confirmDelete(ids);
            else trashItems(ids);
        } else if (action === 'restore') {
            restoreItems(ids);
        } else if (action === 'snooze') {
            openSnooze(ids);
        } else if (action === 'delete-forever') {
            window.Mail360.confirmDelete(ids);
        } else if (action === 'read-toggle') {
            const incoming = await loadIncomingMessages(ids);
            if (!incoming.length) return;
            const nextRead = incoming.some(email => !email.read);
            if (window.Mail360?.setReadMany) {
                await window.Mail360.setReadMany(incoming.map(email => email.id), nextRead);
            } else {
                await Promise.all(incoming.map(email => window.Mail360.setRead(email.id, nextRead)));
            }
            showToast(nextRead ? 'Conversation marked as read' : 'Conversation marked as unread');
        }
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, char => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[char]));
    }

    function escapeAttribute(value) {
        return escapeHtml(value);
    }

    function renderDrafts() {
        const scroll = $('mailListScroll');
        if (!scroll) return;
        if (!store.drafts.length) {
            scroll.innerHTML = '<div class="mail-empty"><div class="mail-empty-text">No drafts</div><div class="mail-empty-sub">Messages you start writing are saved on this browser.</div></div>';
            return;
        }
        const ordered = store.drafts.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        scroll.innerHTML = ordered.map(draft => {
            const recipient = draft.to ? 'To: ' + escapeHtml(draft.to) : 'No recipient';
            const subject = draft.subject || '(no subject)';
            const preview = (draft.text || '').replace(/\s+/g, ' ').trim().slice(0, 110);
            const updated = draft.updatedAt ? new Date(draft.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
            return '<div class="draft-row" data-draft-id="' + escapeAttribute(draft.id) + '">' +
                '<div class="draft-row-main"><div class="draft-row-title">' + escapeHtml(subject) + '</div>' +
                '<div class="draft-row-preview">' + escapeHtml(recipient + ' · ' + preview) + '</div></div>' +
                '<span class="draft-row-time">' + escapeHtml(updated) + '</span>' +
                '<button type="button" data-delete-draft="' + escapeAttribute(draft.id) + '" title="Delete draft" aria-label="Delete draft">×</button></div>';
        }).join('');
        scroll.querySelectorAll('.draft-row').forEach(row => {
            row.addEventListener('click', event => {
                if (event.target.closest('[data-delete-draft]')) return;
                openDraft(row.dataset.draftId);
            });
        });
        scroll.querySelectorAll('[data-delete-draft]').forEach(button => {
            button.addEventListener('click', event => {
                event.stopPropagation();
                const id = button.dataset.deleteDraft;
                store.drafts = store.drafts.filter(item => item.id !== id);
                persist();
                refresh();
                showToast('Draft deleted');
            });
        });
    }

    function getDrafts() {
        return store.drafts;
    }

    async function openDraft(id) {
        const draft = store.drafts.find(item => item.id === id);
        if (!draft || !window.Mail360) return;
        activeDraftId = id;
        window.Mail360.openCompose();
        $('cTo').value = draft.to || '';
        $('cSubject').value = draft.subject || '';
        const restoredHtml = draft.html || (draft.text ? '<p>' + escapeHtml(draft.text).replace(/\n/g, '<br>') + '</p>' : '');
        $('cEditor').innerHTML = window.DOMPurify
            ? window.DOMPurify.sanitize(restoredHtml)
            : '<p>' + escapeHtml(draft.text || '') + '</p>';
        $('cHtmlSource').value = '';
        $('cEditor').classList.remove('hide');
        $('cHtmlSource').classList.remove('show');
        $('cHtmlToggle').classList.remove('active');
        $('cExpireToggle').checked = !!draft.expireEnabled;
        $('cExpireAt').value = draft.expireAt || '';
        $('cExpireInputWrap').classList.toggle('show', !!draft.expireEnabled);
        $('cSelfDestructToggle').checked = !!draft.selfDestruct;
        $('cScheduleRow').style.display = draft.scheduleEnabled ? 'flex' : 'none';
        $('cScheduleAt').value = draft.scheduleAt || '';
        if (draft.replyContext && window.Mail360.restoreReplyDraftContext) {
            try {
                await window.Mail360.restoreReplyDraftContext(draft.replyContext);
            } catch (error) {
                console.warn('360 Mail could not restore the reply thread for this draft:', error?.message || error);
                showToast('Draft restored, but its original conversation could not be loaded.');
            }
        }
        $('draftSaveStatus').textContent = 'Draft restored from this browser.';
        $('cTo').focus();
    }

    function collectDraft() {
        const sourceMode = $('cHtmlSource')?.classList.contains('show');
        const html = sourceMode ? $('cHtmlSource').value : $('cEditor').innerHTML;
        const text = sourceMode ? $('cHtmlSource').value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : $('cEditor').innerText.trim();
        return {
            id: activeDraftId || ('draft-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)),
            to: $('cTo').value.trim(),
            subject: $('cSubject').value.trim(),
            html,
            text,
            expireEnabled: $('cExpireToggle').checked,
            expireAt: $('cExpireAt').value,
            selfDestruct: $('cSelfDestructToggle').checked,
            scheduleEnabled: $('cScheduleRow').style.display !== 'none',
            scheduleAt: $('cScheduleAt').value,
            replyContext: window.Mail360?.getReplyDraftContext?.() || null,
            updatedAt: Date.now()
        };
    }

    function isBlankDraft(draft) {
        if (window.MailDrafts?.isEmpty) return window.MailDrafts.isEmpty(draft);
        return !String(draft.to || '').trim()
            && !String(draft.subject || '').trim()
            && !String(draft.text || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ').trim()
            && !String(draft.html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;|&#x0*a0;/gi, ' ').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ').trim()
            && !/<img\b[^>]*\bsrc\s*=/i.test(String(draft.html || ''));
    }

    function saveDraft() {
        const draft = collectDraft();
        if (isBlankDraft(draft)) {
            if (activeDraftId) store.drafts = store.drafts.filter(item => item.id !== activeDraftId);
            persist();
            updateDraftBadge();
            if ($('draftSaveStatus')) $('draftSaveStatus').textContent = 'Draft is empty.';
            return;
        }
        activeDraftId = draft.id;
        const index = store.drafts.findIndex(item => item.id === draft.id);
        if (index >= 0) store.drafts[index] = draft;
        else store.drafts.push(draft);
        persist();
        const hasAttachments = $('cAttachList')?.children.length > 0;
        $('draftSaveStatus').textContent = hasAttachments
            ? 'Saved on this browser. Attachments are not saved in drafts.'
            : 'Saved on this browser · ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        updateDraftBadge();
    }

    function scheduleDraftSave() {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 550);
    }

    function clearSentDraft() {
        if (!activeDraftId) return;
        store.drafts = store.drafts.filter(item => item.id !== activeDraftId);
        persist();
        activeDraftId = null;
        updateDraftBadge();
    }

    function setupDrafts() {
        const fields = ['cTo', 'cSubject', 'cEditor', 'cHtmlSource', 'cExpireToggle', 'cExpireAt', 'cSelfDestructToggle', 'cScheduleAt'];
        fields.forEach(id => {
            const element = $(id);
            if (!element) return;
            element.addEventListener('input', scheduleDraftSave);
            element.addEventListener('change', scheduleDraftSave);
        });
        $('cHtmlToggle')?.addEventListener('click', () => setTimeout(scheduleDraftSave, 80));
        $('cScheduleBtn')?.addEventListener('click', () => setTimeout(scheduleDraftSave, 80));
        $('composeBtn')?.addEventListener('click', () => {
            if ($('composeModal')?.classList.contains('open')) saveDraft();
            activeDraftId = null;
        }, true);
        const modal = $('composeModal');
        if (modal) {
            modalWasOpen = modal.classList.contains('open');
            const observer = new MutationObserver(() => {
                const open = modal.classList.contains('open');
                if (modalWasOpen && !open) {
                    const sent = /Sent ✓|Scheduled ✓/.test($('cStatus')?.textContent || '');
                    if (sent) clearSentDraft();
                    else saveDraft();
                    activeDraftId = null;
                }
                modalWasOpen = open;
            });
            observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
        }
    }

    function extractAddress(value) {
        const match = String(value || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        return match ? match[0].toLowerCase() : '';
    }

    function getContacts() {
        const ctx = context();
        if (!ctx) return [];
        const byAddress = new Map();
        (ctx.emails || []).forEach(item => {
            const from = extractAddress(item.from_addr);
            const to = extractAddress(item.to_addr);
            if (from && from !== (ctx.address || '').toLowerCase()) byAddress.set(from, { email: from, name: item.from_name || item.from_addr || from });
            if (to && to !== (ctx.address || '').toLowerCase()) byAddress.set(to, { email: to, name: item.to_name || item.to_addr || to });
        });
        return [...byAddress.values()];
    }

    function showContactSuggestions() {
        const input = $('cTo');
        const box = $('contactSuggestions');
        if (!input || !box) return;
        const query = input.value.trim().toLowerCase();
        if (!query || query.includes(',')) {
            box.classList.remove('open');
            box.innerHTML = '';
            return;
        }
        const matches = getContacts().filter(contact =>
            contact.email.includes(query) || String(contact.name).toLowerCase().includes(query)
        ).slice(0, 6);
        if (!matches.length) {
            box.classList.remove('open');
            box.innerHTML = '';
            return;
        }
        box.innerHTML = matches.map(contact =>
            '<button type="button" class="contact-suggestion" data-contact="' + escapeAttribute(contact.email) + '">' +
            '<span><strong>' + escapeHtml(contact.name) + '</strong><small>' + escapeHtml(contact.email) + '</small></span></button>'
        ).join('');
        box.classList.add('open');
        box.querySelectorAll('[data-contact]').forEach(button => {
            button.addEventListener('click', () => {
                input.value = button.dataset.contact;
                box.classList.remove('open');
                scheduleDraftSave();
                input.focus();
            });
        });
    }

    function setupContacts() {
        $('cTo')?.addEventListener('input', () => {
            clearTimeout(contactDebounce);
            contactDebounce = setTimeout(showContactSuggestions, 80);
        });
        $('cTo')?.addEventListener('focus', showContactSuggestions);
        document.addEventListener('click', event => {
            if (!event.target.closest('#cTo') && !event.target.closest('#contactSuggestions')) $('contactSuggestions')?.classList.remove('open');
        });
    }

    function printSelectedMessage() {
        const ctx = context();
        const email = ctx?.selectedId ? ctx.emails.find(item => item.id === ctx.selectedId) : null;
        if (!email) {
            showToast('Select a message to print.');
            return;
        }
        const frame = $('rdBody')?.querySelector('iframe.mail-body-iframe');
        try {
            if (frame?.contentWindow) {
                frame.contentWindow.focus();
                frame.contentWindow.print();
                return;
            }
        } catch {}
        const popup = window.open('', '_blank');
        if (!popup) {
            showToast('Allow pop-ups to print this message.');
            return;
        }
        popup.opener = null;
        const subject = escapeHtml(email.subject || '(no subject)');
        const sender = escapeHtml(email.from_addr || email.to_addr || '');
        const body = escapeHtml($('rdBody')?.innerText || '').replace(/\n/g, '<br>');
        popup.document.open();
        popup.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + subject + '</title><style>body{font:14px/1.6 Arial,sans-serif;color:#222;margin:36px}h1{font-size:20px}p{color:#666;font-size:12px;border-bottom:1px solid #ddd;padding-bottom:14px}</style></head><body><h1>' + subject + '</h1><p>' + sender + '</p><div>' + body + '</div></body></html>');
        popup.document.close();
        popup.focus();
        popup.print();
    }

    function updateReaderActions() {
        const ctx = context();
        if (!ctx) return;
        const item = ctx.selectedId ? ctx.emails.find(email => email.id === ctx.selectedId) : null;
        const threadMessages = item
            ? (window.Mail360?.getCachedThreadMessages?.(item.id) || [item])
            : [];
        const incomingThread = threadMessages.filter(email => email.direction === 'in');
        const hasUnreadIncoming = incomingThread.some(email => !email.read);
        const selectedMessages = new Map();
        ctx.selectedIds.forEach(id => {
            const thread = window.Mail360?.getCachedThreadMessages?.(id) || [];
            if (thread.length) thread.forEach(email => selectedMessages.set(email.id, email));
            else {
                const email = ctx.emails.find(item => item.id === id);
                if (email) selectedMessages.set(email.id, email);
            }
        });
        const selectedIncoming = [...selectedMessages.values()].filter(email => email.direction === 'in');
        const bulkUnread = $('bulkUnreadBtn');
        if (bulkUnread) {
            bulkUnread.disabled = !selectedIncoming.length;
            bulkUnread.textContent = selectedIncoming.some(email => !email.read) ? 'Mark read' : 'Mark unread';
        }
        const unreadButton = $('rdUnread');
        if (unreadButton) {
            unreadButton.disabled = !incomingThread.length;
            unreadButton.title = hasUnreadIncoming ? 'Mark as read' : 'Mark as unread';
            unreadButton.setAttribute('aria-label', unreadButton.title);
        }
        const deleteButton = $('rdDelete');
        if (deleteButton) {
            const inTrash = ctx.currentFolder === 'trash';
            deleteButton.title = inTrash ? 'Delete forever' : 'Move to Trash';
            deleteButton.setAttribute('aria-label', deleteButton.title);
        }
        const archiveButton = $('rdArchive');
        const inLocalBin = ['archive', 'spam', 'trash'].includes(ctx.currentFolder);
        if (archiveButton) {
            archiveButton.title = inLocalBin ? 'Move to Inbox' : 'Archive';
            archiveButton.setAttribute('aria-label', archiveButton.title);
        }
        const bulkArchive = $('bulkArchiveBtn');
        if (bulkArchive) bulkArchive.textContent = inLocalBin ? 'Move to Inbox' : 'Archive';
        const spamButton = $('rdSpam');
        if (spamButton) {
            spamButton.title = ctx.currentFolder === 'spam' ? 'Not spam' : 'Report spam';
            spamButton.setAttribute('aria-label', spamButton.title);
            spamButton.hidden = ctx.currentFolder === 'trash';
        }
        const blockButton = $('rdBlockSender');
        const sender = item?.direction === 'in' ? extractAddress(item.from_addr) : '';
        const blocked = !!sender && has(store.blockedSenders, sender);
        if (blockButton) {
            blockButton.textContent = blocked ? 'Unblock sender' : 'Block sender';
            blockButton.title = blocked ? 'Unblock sender' : 'Block sender';
            blockButton.setAttribute('aria-label', blockButton.title);
            blockButton.disabled = !sender;
        }
        const readerSnooze = $('rdSnooze');
        if (readerSnooze) readerSnooze.hidden = ['trash', 'spam'].includes(ctx.currentFolder);
        const bulkSpam = $('bulkSpamBtn');
        if (bulkSpam) bulkSpam.textContent = ctx.currentFolder === 'spam' ? 'Not spam' : 'Spam';
        const bulkDelete = $('bulkDeleteBtn');
        if (bulkDelete) bulkDelete.textContent = ctx.currentFolder === 'trash' ? 'Delete forever' : 'Move to Trash';
        const bulkSnooze = $('bulkSnoozeBtn');
        if (bulkSnooze) bulkSnooze.hidden = ['trash', 'spam', 'archive', 'scheduled', 'drafts'].includes(ctx.currentFolder);
        const emptyTrash = $('emptyTrashBtn');
        if (emptyTrash) {
            emptyTrash.style.display = ctx.currentFolder === 'trash' ? 'inline-flex' : 'none';
            emptyTrash.disabled = !ctx.emails.some(email => has(store.trash, email.id));
        }
        const confirmTitle = $('confirmOverlay')?.querySelector('.modal-title');
        const confirmSub = $('confirmOverlay')?.querySelector('.modal-sub');
        const confirmButton = $('confirmDelete');
        const messageCount = threadMessages.length || 1;
        const subject = messageCount > 1 ? 'conversation' : 'message';
        const countDescription = messageCount > 1 ? ' all ' + messageCount + ' messages in this conversation' : ' this message';
        if (ctx.currentFolder === 'trash') {
            if (confirmTitle) confirmTitle.textContent = 'Permanently delete ' + subject + '?';
            if (confirmSub) confirmSub.textContent = 'This permanently removes' + countDescription + ' from the mail server. This cannot be undone.';
            if (confirmButton) confirmButton.textContent = 'Delete forever';
        } else {
            if (confirmTitle) confirmTitle.textContent = 'Move ' + subject + ' to Trash?';
            if (confirmSub) confirmSub.textContent = 'This moves' + countDescription + ' to this browser’s Trash. Open Trash to restore it or permanently delete it from the mail server.';
            if (confirmButton) confirmButton.textContent = 'Move to Trash';
        }
    }

    function selectedIds() {
        const ctx = context();
        if (!ctx) return [];
        return ctx.selectedIds.length ? ctx.selectedIds : (ctx.selectedId ? [ctx.selectedId] : []);
    }

    async function currentActionIds() {
        const ctx = context();
        if (!ctx) return [];
        if (ctx.selectedIds.length) return ctx.selectedIds;
        if (ctx.selectedId && window.Mail360?.getThreadIds) {
            const ids = await window.Mail360.getThreadIds(ctx.selectedId);
            return ids.length ? ids : [ctx.selectedId];
        }
        return ctx.selectedId ? [ctx.selectedId] : [];
    }

    async function loadIncomingMessages(ids) {
        const uniqueIds = unique(ids);
        if (!uniqueIds.length) return [];
        if (!window.Mail360?.getThreadMessages) {
            return uniqueIds.map(id => context()?.emails.find(email => email.id === id))
                .filter(email => email?.direction === 'in');
        }
        const groups = await Promise.all(uniqueIds.map(id => window.Mail360.getThreadMessages(id)));
        const byId = new Map();
        groups.flat().forEach(email => {
            if (email?.direction === 'in' && email.id) byId.set(email.id, email);
        });
        return [...byId.values()];
    }

    async function performCurrentReaderAction(action) {
        try {
            const ids = await currentActionIds();
            if (ids.length) await performAction(action, ids);
        } catch (error) {
            showToast('Could not apply conversation action: ' + (error?.message || 'Unknown error'));
        }
    }

    function toggleBlockSender() {
        const ctx = context();
        const item = ctx?.selectedId ? ctx.emails.find(email => email.id === ctx.selectedId) : null;
        const sender = item?.direction === 'in' ? extractAddress(item.from_addr) : '';
        if (!sender) return;
        const blocked = has(store.blockedSenders, sender);
        if (blocked) {
            store.blockedSenders = removeFrom(store.blockedSenders, [sender]);
            persist();
            if (ctx.currentFolder === 'spam' && !has(store.spam, item.id)) {
                window.Mail360.setFolder('inbox', 'Inbox');
            }
            refresh();
            showToast('Unblocked ' + sender);
        } else {
            store.blockedSenders = unique(store.blockedSenders.concat(sender));
            persist();
            showToast('Blocked ' + sender + '. New messages from this address go to Spam on this browser.');
            window.Mail360.setFolder('spam', 'Spam');
            refresh();
        }
    }

    function setupActions() {
        $('rdArchive')?.addEventListener('click', () => performCurrentReaderAction('archive'));
        $('rdSpam')?.addEventListener('click', () => performCurrentReaderAction('spam'));
        $('rdBlockSender')?.addEventListener('click', toggleBlockSender);
        $('rdSnooze')?.addEventListener('click', () => performCurrentReaderAction('snooze'));
        $('rdUnread')?.addEventListener('click', async () => {
            try {
                const ids = await currentActionIds();
                const incoming = await loadIncomingMessages(ids);
                if (!incoming.length) return;
                const nextRead = incoming.some(email => !email.read);
                if (window.Mail360?.setReadMany) {
                    await window.Mail360.setReadMany(incoming.map(email => email.id), nextRead);
                } else {
                    await Promise.all(incoming.map(email => window.Mail360.setRead(email.id, nextRead)));
                }
                showToast(nextRead ? 'Conversation marked as read' : 'Conversation marked as unread');
            } catch (error) {
                showToast('Could not update conversation: ' + (error?.message || 'Unknown error'));
            }
        });
        $('bulkUnreadBtn')?.addEventListener('click', async () => {
            const ctx = context();
            const incoming = await loadIncomingMessages(ctx?.selectedIds || []);
            if (!incoming.length) {
                showToast('Select incoming conversations to mark as read or unread.');
                return;
            }
            const nextRead = incoming.some(email => !email.read);
            try {
                if (window.Mail360?.setReadMany) {
                    await window.Mail360.setReadMany(incoming.map(email => email.id), nextRead);
                } else {
                    await Promise.all(incoming.map(email => window.Mail360.setRead(email.id, nextRead)));
                }
                showToast(incoming.length === 1
                    ? (nextRead ? 'Marked as read' : 'Marked as unread')
                    : incoming.length + (nextRead ? ' messages marked as read' : ' messages marked as unread'));
            } catch (error) {
                showToast('Could not update messages: ' + (error?.message || 'Unknown error'));
            }
        });
        $('bulkArchiveBtn')?.addEventListener('click', () => performAction('archive', selectedIds()));
        $('bulkSpamBtn')?.addEventListener('click', () => performAction('spam', selectedIds()));
        $('bulkSnoozeBtn')?.addEventListener('click', () => performAction('snooze', selectedIds()));
        $('emptyTrashBtn')?.addEventListener('click', () => {
            const ctx = context();
            const ids = (ctx?.emails || []).filter(email => has(store.trash, email.id)).map(email => email.id);
            if (!ids.length) {
                showToast('Trash is already empty.');
                return;
            }
            window.Mail360.confirmDelete(ids);
        });
        $('rdPrint')?.addEventListener('click', printSelectedMessage);
        $('mailWorkspaceUndo')?.addEventListener('click', () => {
            const undo = undoHandler;
            if (!undo) return;
            undoHandler = null;
            $('mailWorkspaceToast')?.classList.remove('show');
            undo();
        });

        $('confirmDelete')?.addEventListener('click', event => {
            const ctx = context();
            if (!ctx) return;
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const target = Array.isArray(ctx.deleteTarget) ? ctx.deleteTarget : (ctx.deleteTarget ? [ctx.deleteTarget] : []);
            window.Mail360.clearDeleteTarget();
            $('confirmOverlay').classList.remove('open');
            if (ctx.currentFolder === 'trash') permanentlyDelete(target);
            else trashItems(target);
        }, true);

        $('mailSnoozePreset')?.addEventListener('change', () => {
            $('mailSnoozeCustom').style.display = $('mailSnoozePreset').value === 'custom' ? 'block' : 'none';
        });
        $('mailSnoozeCancel')?.addEventListener('click', () => $('mailSnoozeMenu').classList.remove('open'));
        $('mailSnoozeSave')?.addEventListener('click', saveSnooze);
        $('mailSnoozeMenu')?.addEventListener('click', event => {
            if (event.target === $('mailSnoozeMenu')) $('mailSnoozeMenu').classList.remove('open');
        });
    }

    function loadRowAnimationPlayer() {
        if (window.lottie) return Promise.resolve(window.lottie);
        if (!lottieScriptPromise) {
            lottieScriptPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://cdn.jsdelivr.net/npm/lottie-web@5.13.0/build/player/lottie_light.min.js';
                script.async = true;
                script.onload = () => window.lottie ? resolve(window.lottie) : reject(new Error('Animation player did not initialize.'));
                script.onerror = () => reject(new Error('Animation player could not be loaded.'));
                document.head.appendChild(script);
            }).catch(error => {
                lottieScriptPromise = null;
                throw error;
            });
        }
        return lottieScriptPromise;
    }

    async function setRowActionMotion(button, active) {
        const animationId = button?.dataset.animationId;
        if (!button || !animationId || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        button.dataset.animationActive = active ? 'true' : 'false';
        let instance = rowActionAnimations.get(button);
        if (instance) {
            instance.setDirection(active ? 1 : -1);
            instance.play();
            return;
        }

        let container = button.querySelector('.mw-action-animation');
        if (!container) {
            container = document.createElement('span');
            container.className = 'mw-action-animation';
            container.setAttribute('aria-hidden', 'true');
            button.appendChild(container);
        }

        try {
            const player = await loadRowAnimationPlayer();
            if (!button.isConnected) return;
            if (rowActionAnimations.has(button)) {
                setRowActionMotion(button, button.dataset.animationActive === 'true');
                return;
            }
            const animation = player.loadAnimation({
                container,
                renderer: 'svg',
                loop: false,
                autoplay: false,
                path: 'https://useanimations.com/icons/' + animationId + '.json'
            });
            rowActionAnimations.set(button, animation);
            animation.addEventListener('DOMLoaded', () => {
                const staticIcon = button.querySelector('.mw-action-icon');
                if (staticIcon) staticIcon.hidden = true;
                container.dataset.ready = 'true';
                if (button.dataset.animationActive === 'true') {
                    animation.setDirection(1);
                    animation.goToAndPlay(0, true);
                }
            });
            animation.addEventListener('data_failed', () => {
                rowActionAnimations.delete(button);
                container.remove();
                const staticIcon = button.querySelector('.mw-action-icon');
                if (staticIcon) staticIcon.hidden = false;
            });
        } catch (error) {
            container.remove();
            console.warn('360 Mail animated icon could not be loaded:', error?.message || error);
        }
    }

    function enhanceRows() {
        const scroll = $('mailListScroll');
        if (!scroll) return;
        scroll.querySelectorAll('.mail-item').forEach(row => {
            if (row.querySelector('.mw-row-actions')) return;
            const id = row.dataset.id;
            const folder = context()?.currentFolder;
            const actions = document.createElement('div');
            actions.className = 'mi-row-actions mw-row-actions';
            const coarsePointer = window.matchMedia?.('(pointer: coarse), (any-pointer: coarse)').matches === true;
            let actionWrap = null;
            let definitions = [];
            const item = context()?.emails.find(email => email.id === id);
            const threadMessages = window.Mail360?.getCachedThreadMessages?.(id) || (item ? [item] : []);
            const incomingThread = threadMessages.filter(email => email.direction === 'in');
            const threadHasUnread = incomingThread.some(email => !email.read);
            if (folder === 'trash') definitions = [['restore', 'Restore', 'reply'], ['delete-forever', 'Delete forever', 'trash']];
            else if (folder === 'spam') definitions = [['restore', 'Not spam', 'mail']];
            else if (folder === 'archive') definitions = [['restore', 'Move to Inbox', 'mail']];
            else if (folder === 'snoozed') definitions = [['restore', 'Unsnooze', 'hourglass']];
            else {
                definitions = [['archive', 'Archive', 'file'], ['snooze', 'Snooze', 'hourglass'], ['trash', 'Move to Trash', 'trash']];
                if (incomingThread.length) definitions.unshift(['read-toggle', threadHasUnread ? 'Mark read' : 'Mark unread', 'mail']);
            }
            definitions.forEach(def => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'mi-action';
                button.dataset.action = def[0];
                button.dataset.id = id;
                button.title = def[1];
                button.setAttribute('aria-label', def[1]);
                const animationId = rowActionAnimationIds[def[0]];
                if (animationId) button.dataset.animationId = animationId;
                button.innerHTML = '<span class="mw-action-icon">' + (window.Octicons
                    ? window.Octicons.icon(def[2])
                    : '<span data-octicon="' + def[2] + '"></span>') + '</span><span class="mw-action-label">' + def[1] + '</span>';
                actions.appendChild(button);
            });
            if (coarsePointer) {
                actionWrap = document.createElement('div');
                actionWrap.className = 'mi-row-action-wrap';
                const trigger = document.createElement('button');
                trigger.type = 'button';
                trigger.className = 'mi-more-trigger';
                trigger.setAttribute('aria-label', 'More message actions');
                trigger.setAttribute('aria-haspopup', 'menu');
                trigger.setAttribute('aria-expanded', 'false');
                trigger.innerHTML = '<span data-octicon="kebab-horizontal" aria-hidden="true"></span>';
                actions.setAttribute('role', 'menu');
                actions.hidden = true;
                actions.querySelectorAll('.mi-action').forEach(button => button.setAttribute('role', 'menuitem'));
                actionWrap.append(trigger, actions);
                row.appendChild(actionWrap);
            } else {
                row.appendChild(actions);
            }
        });
        // Do not hydrate the observed list here. Rewriting icon innerHTML inside
        // this MutationObserver would trigger itself continuously.
    }

    function setupRows() {
        const scroll = $('mailListScroll');
        if (!scroll) return;
        if (!scroll.dataset.mailWorkspaceActionsBound) {
            scroll.dataset.mailWorkspaceActionsBound = 'true';
            scroll.addEventListener('click', event => {
                const trigger = event.target.closest('.mi-more-trigger');
                if (trigger) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation();
                    const menu = trigger.parentElement?.querySelector('.mi-row-actions');
                    if (!menu) return;
                    const open = menu.hidden;
                    scroll.querySelectorAll('.mi-row-action-wrap .mi-row-actions:not([hidden])').forEach(other => {
                        other.hidden = true;
                        other.parentElement?.querySelector('.mi-more-trigger')?.setAttribute('aria-expanded', 'false');
                    });
                    menu.hidden = !open;
                    trigger.setAttribute('aria-expanded', String(open));
                    if (open) menu.querySelector('.mi-action')?.focus();
                    return;
                }
                const button = event.target.closest('.mi-action');
                if (!button) return;
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                const originalLabel = button.title;
                button.disabled = true;
                button.setAttribute('aria-busy', 'true');
                void (async () => {
                    try {
                        const ids = window.Mail360?.getThreadIds
                            ? await window.Mail360.getThreadIds(button.dataset.id)
                            : [button.dataset.id];
                        await performAction(button.dataset.action, ids.length ? ids : [button.dataset.id]);
                    } catch (error) {
                        showToast('Could not apply conversation action: ' + (error?.message || 'Unknown error'));
                    } finally {
                        button.disabled = false;
                        button.removeAttribute('aria-busy');
                        button.title = originalLabel;
                    }
                })();
            }, true);
            scroll.addEventListener('keydown', event => {
                if (event.key !== 'Escape') return;
                const wrap = event.target.closest('.mi-row-action-wrap');
                if (!wrap) return;
                const menu = wrap.querySelector('.mi-row-actions');
                const trigger = wrap.querySelector('.mi-more-trigger');
                if (!menu || menu.hidden) return;
                event.preventDefault();
                event.stopPropagation();
                menu.hidden = true;
                trigger?.setAttribute('aria-expanded', 'false');
                trigger?.focus();
            }, true);
            document.addEventListener('pointerdown', event => {
                if (event.target.closest('.mi-row-action-wrap')) return;
                scroll.querySelectorAll('.mi-row-action-wrap .mi-row-actions:not([hidden])').forEach(menu => {
                    menu.hidden = true;
                    menu.parentElement?.querySelector('.mi-more-trigger')?.setAttribute('aria-expanded', 'false');
                });
            });
            scroll.addEventListener('focusin', event => {
                if (event.target.closest('.mi-row-action-wrap')) return;
                scroll.querySelectorAll('.mi-row-action-wrap .mi-row-actions:not([hidden])').forEach(menu => {
                    menu.hidden = true;
                    menu.parentElement?.querySelector('.mi-more-trigger')?.setAttribute('aria-expanded', 'false');
                });
            });
            scroll.addEventListener('change', event => {
                if (event.target.matches('.mi-check')) updateReaderActions();
            });
            scroll.addEventListener('pointerover', event => {
                const button = event.target.closest('.mi-action');
                if (!button || button.contains(event.relatedTarget)) return;
                setRowActionMotion(button, true);
            });
            scroll.addEventListener('pointerout', event => {
                const button = event.target.closest('.mi-action');
                if (!button || button.contains(event.relatedTarget)) return;
                setRowActionMotion(button, false);
            });
            scroll.addEventListener('focusin', event => {
                const button = event.target.closest('.mi-action');
                if (button) setRowActionMotion(button, true);
            });
            scroll.addEventListener('focusout', event => {
                const button = event.target.closest('.mi-action');
                if (button && !button.contains(event.relatedTarget)) setRowActionMotion(button, false);
            });
            $('checkAllBox')?.addEventListener('change', updateReaderActions);
        }
        if (rowObserver) rowObserver.disconnect();
        rowObserver = new MutationObserver(enhanceRows);
        rowObserver.observe(scroll, { childList: true, subtree: true });
        enhanceRows();
    }

    function setupNotifications() {
        const button = $('msNotifyBtn');
        if (!button) return;
        const syncLabel = () => {
            const user = context()?.user;
            const key = user ? '360mail_notify:' + user.id : '';
            const enabled = ('Notification' in window) && key && localStorage.getItem(key) === 'true' && Notification.permission === 'granted';
            button.textContent = enabled ? 'Enabled ✓' : 'Enable';
        };
        if (!button.dataset.mailWorkspaceBound) {
            button.dataset.mailWorkspaceBound = 'true';
            button.addEventListener('click', async event => {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                const user = context()?.user;
                if (!user) return;
                if (!('Notification' in window)) {
                    showToast('Browser notifications are not supported here.');
                    return;
                }
                try {
                    const permission = await Notification.requestPermission();
                    const enabled = permission === 'granted';
                    localStorage.setItem('360mail_notify:' + user.id, enabled ? 'true' : 'false');
                    syncLabel();
                    showToast(enabled ? 'New mail notifications enabled' : 'Notifications were not enabled');
                } catch {
                    showToast('Could not request notification permission.');
                }
            }, true);
        }
        syncLabel();
    }

    function onNewMail(email) {
        const ctx = context();
        if (!ctx || !email || isBlocked(email)) return;
        const enabled = localStorage.getItem('360mail_notify:' + ctx.user.id) === 'true';
        if (enabled && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
            const sender = email.from_name || email.from_addr || 'New message';
            try {
                new Notification('New mail from ' + sender, {
                    body: email.subject || '(no subject)',
                    icon: '/favicon-32x32.png',
                    tag: '360mail-' + email.id
                });
            } catch {}
        }
    }

    function setupKeyboard() {
        document.addEventListener('keydown', event => {
            const tag = event.target?.tagName?.toLowerCase();
            const typing = ['input', 'textarea', 'select'].includes(tag) || event.target?.isContentEditable;
            const composeOpen = $('composeModal')?.classList.contains('open');
            const ruleOpen = $('mailRuleModal')?.classList.contains('open');
            const helpOpen = $('mailKeyboardHelp')?.classList.contains('open');
            const snoozeOpen = $('mailSnoozeMenu')?.classList.contains('open');

            if (event.key === 'Escape') {
                if (helpOpen) $('mailKeyboardHelp').classList.remove('open');
                else if (snoozeOpen) $('mailSnoozeMenu').classList.remove('open');
                else if (ruleOpen) $('mailRuleCancel')?.click();
                else if (composeOpen) $('composeClose')?.click();
                else if ((context()?.selectedIds || []).length) window.Mail360?.clearBulkSelection?.();
                else if (window.innerWidth <= 640 && $('mailReadPane')?.classList.contains('show')) $('rdBack')?.click();
                return;
            }
            if (typing || composeOpen || ruleOpen || event.ctrlKey || event.metaKey || event.altKey) return;

            const key = event.key.toLowerCase();
            if (key === 'c') {
                event.preventDefault();
                $('composeBtn')?.click();
            } else if (key === '/') {
                event.preventDefault();
                $('mailSearch')?.focus();
            } else if (key === '?') {
                $('mailKeyboardHelp')?.classList.add('open');
            } else if (key === 'j' || key === 'k') {
                const rows = [...document.querySelectorAll('#mailListScroll .mail-item')];
                if (!rows.length) return;
                const current = rows.findIndex(row => row.classList.contains('active'));
                const next = key === 'j'
                    ? Math.min(rows.length - 1, current < 0 ? 0 : current + 1)
                    : Math.max(0, current < 0 ? rows.length - 1 : current - 1);
                rows[next].click();
                event.preventDefault();
            } else if (key === 'e') {
                const ids = selectedIds();
                if (ids.length) performAction('archive', ids);
            } else if (key === '#') {
                const ids = selectedIds();
                if (ids.length) performAction('trash', ids);
            } else if (key === 's') {
                const ctx = context();
                if (ctx?.selectedId) window.Mail360.toggleStar(ctx.selectedId);
            } else if (key === 'u') {
                const ctx = context();
                const item = ctx?.emails.find(email => email.id === ctx.selectedId);
                if (item && item.direction === 'in') {
                    const nextRead = !item.read;
                    window.Mail360.setRead(item.id, nextRead).then(() => showToast(nextRead ? 'Marked as read' : 'Marked as unread')).catch(() => {});
                }
            }
        });
        $('mailShortcutsBtn')?.addEventListener('click', () => $('mailKeyboardHelp').classList.add('open'));
        $('mailKeyboardClose')?.addEventListener('click', () => $('mailKeyboardHelp').classList.remove('open'));
        $('mailKeyboardHelp')?.addEventListener('click', event => {
            if (event.target === $('mailKeyboardHelp')) $('mailKeyboardHelp').classList.remove('open');
        });
    }

    function setupHeader() {
        $('mailHeaderSettingsBtn')?.addEventListener('click', () => $('mailSettingsBtn')?.click());
        $('mailSettingsClose')?.addEventListener('click', () => $('mailSettingsBtn')?.click());
    }

    function setupLocalSecuritySettings() {
        const user = context()?.user;
        if (!user) return;
        const key = '360mail_security:' + user.id;
        let preferences = {};
        try { preferences = JSON.parse(localStorage.getItem(key) || '{}'); } catch {}
        const settings = [
            ['msThreatDetect', 'threatDetect', true],
            ['msWarnExec', 'warnExec', true],
            ['msSpoofDetect', 'spoofDetect', true]
        ];
        settings.forEach(([id, property, defaultValue]) => {
            const input = $(id);
            if (!input) return;
            input.checked = preferences[property] !== undefined ? !!preferences[property] : defaultValue;
            if (input.dataset.mailWorkspaceBound) return;
            input.dataset.mailWorkspaceBound = 'true';
            input.addEventListener('change', () => {
                const activeUser = context()?.user;
                if (!activeUser) return;
                const activeKey = '360mail_security:' + activeUser.id;
                let current = {};
                try { current = JSON.parse(localStorage.getItem(activeKey) || '{}'); } catch {}
                current[property] = input.checked;
                localStorage.setItem(activeKey, JSON.stringify(current));
            });
        });
    }

    function getThreatSettings() {
        const ctx = context();
        if (!ctx?.user) return { threatDetect: true, warnExec: true, spoofDetect: true };
        try {
            const settings = JSON.parse(localStorage.getItem('360mail_security:' + ctx.user.id) || '{}');
            return {
                threatDetect: settings.threatDetect !== false,
                warnExec: settings.warnExec !== false,
                spoofDetect: settings.spoofDetect !== false
            };
        } catch {
            return { threatDetect: true, warnExec: true, spoofDetect: true };
        }
    }

    function expireSnoozes() {
        const now = Date.now();
        let changed = false;
        Object.entries(store.snoozed).forEach(([id, until]) => {
            const time = Date.parse(until);
            if (!Number.isFinite(time) || time <= now) {
                delete store.snoozed[id];
                changed = true;
            }
        });
        if (changed) {
            persist();
            if (window.Mail360) window.Mail360.refresh();
        }
    }

    function init() {
        const ctx = context();
        if (!ctx?.user) return;
        if (initializedUser === ctx.user.id) {
            refresh();
            return;
        }
        initializedUser = ctx.user.id;
        storeKey = PREFIX + ctx.user.id;
        loadStore();
        loadDisplayPrefs();
        if (!listenersBound) {
            setupHeader();
            setupDrafts();
            setupContacts();
            setupActions();
            setupKeyboard();
            setupDisplayPreferences();
            window.addEventListener('storage', event => {
                if (event.key === storeKey) {
                    loadStore();
                    refresh();
                }
            });
            listenersBound = true;
        }
        setupRows();
        setupNotifications();
        setupLocalSecuritySettings();
        updateDraftBadge();
        updateTrashBadge();
        refresh();
        expireSnoozes();
        if (snoozeTimer) clearInterval(snoozeTimer);
        snoozeTimer = setInterval(expireSnoozes, 60000);
    }

    function setupDisplayPreferences() {
        ['mailLayoutSelect', 'msReadingLayout'].forEach(id => {
            const control = $(id);
            if (!control || control.dataset.mailLayoutBound) return;
            control.dataset.mailLayoutBound = 'true';
            control.addEventListener('change', () => setReaderLayout(control.value));
        });
        const density = $('msMailDensity');
        if (density && !density.dataset.mailDensityBound) {
            density.dataset.mailDensityBound = 'true';
            density.addEventListener('change', () => setMailDensity(density.value));
        }
        const inboxView = $('msInboxView');
        if (inboxView && !inboxView.dataset.mailInboxViewBound) {
            inboxView.dataset.mailInboxViewBound = 'true';
            inboxView.addEventListener('change', () => setInboxView(inboxView.value));
        }
        const previewLines = $('msPreviewLines');
        if (previewLines && !previewLines.dataset.mailPreviewLinesBound) {
            previewLines.dataset.mailPreviewLinesBound = 'true';
            previewLines.addEventListener('change', () => setPreviewLines(previewLines.value));
        }
        const listOrder = $('msListOrder');
        if (listOrder && !listOrder.dataset.mailListOrderBound) {
            listOrder.dataset.mailListOrderBound = 'true';
            listOrder.addEventListener('change', () => setListOrder(listOrder.value));
        }
        const senderImages = $('msSenderImages');
        if (senderImages && !senderImages.dataset.mailSenderImagesBound) {
            senderImages.dataset.mailSenderImagesBound = 'true';
            senderImages.addEventListener('change', () => setSenderImages(senderImages.checked));
        }
        if (!window._mailDisplayResizeBound) {
            window.addEventListener('resize', applyDisplayPrefs);
            window._mailDisplayResizeBound = true;
        }
        applyDisplayPrefs();
    }

    window.MailWorkspace = {
        filterList,
        renderDrafts,
        getDrafts,
        performAction,
        applyRuleActions,
        getThreatSettings,
        onNewMail,
        setReaderLayout,
        setInboxView,
        closeReader,
        notifyError: showToast
    };

    window.addEventListener('mail360:ready', init);
    window.addEventListener('mail360:opened', () => { applyDisplayPrefs(); updateReaderActions(); });
    window.addEventListener('mail360:folder', () => { applyDisplayPrefs(); updateReaderActions(); });
    window.addEventListener('mail360:selection', () => { applyDisplayPrefs(); updateReaderActions(); });
    window.addEventListener('mail360:signed-out', () => {
        const compose = $('composeModal');
        if (compose?.classList.contains('open')) {
            clearTimeout(draftTimer);
            saveDraft();
            compose.classList.remove('open');
            setTimeout(() => { activeDraftId = null; }, 0);
        } else {
            activeDraftId = null;
        }
        $('mailSnoozeMenu')?.classList.remove('open');
        $('mailKeyboardHelp')?.classList.remove('open');
        $('confirmOverlay')?.classList.remove('open');
        $('mailWorkspaceToast')?.classList.remove('show');
        undoHandler = null;
        initializedUser = null;
        if (rowObserver) rowObserver.disconnect();
        rowObserver = null;
        if (snoozeTimer) clearInterval(snoozeTimer);
        snoozeTimer = null;
    });
    if (window.Mail360?.getContext?.()?.user) init();
})();