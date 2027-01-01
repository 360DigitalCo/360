const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync(require.resolve('../360mail.html'), 'utf8');
const css = fs.readFileSync(require.resolve('../assets/css/mail-root.css'), 'utf8');

test('the root route is its own rebuilt 360 Mail page with the full shared shell', () => {
    for (const id of ['mailApp', 'mailLeft', 'mailListPanel', 'mailReadPane', 'mailReadContent', 'composeModal', 'mailSettings', 'mailSettingsClose']) {
        assert.match(html, new RegExp(`id=["']${id}["']`), `missing root Mail element: ${id}`);
    }
    assert.match(html, /id="sidebar-slot"/);
    assert.match(html, /id="sidebarToggle"/);
    assert.match(html, /id="settingsPanel"/);
});

test('the root composer uses local writing assistance rather than a remote assistant button', () => {
    assert.match(html, /id="localWritingHint"/);
    assert.match(html, /mail-local-compose\.js/);
    assert.match(html, /mail-drafts\.js/);
    assert.doesNotMatch(html, /cAiAssistBtn|groq-proxy|Help me write/);
});

test('focus mode puts the message body before the action bar and hides search chrome', () => {
    assert.match(css, /reader-open\[data-reader-layout="focus"\] \.mail-reader-heading[\s\S]*?order:\s*1/);
    assert.match(css, /reader-open\[data-reader-layout="focus"\] \.mail-read-body[\s\S]*?order:\s*2/);
    assert.match(css, /reader-open\[data-reader-layout="focus"\] \.mrd-topbar[\s\S]*?order:\s*3/);
    assert.match(css, /reader-open\[data-reader-layout="focus"\] \.mail-global-search[\s\S]*?display:\s*none/);
});

test('the back control remains with the subject while message actions follow the content', () => {
    const back = html.indexOf('id="rdBack"');
    const heading = html.indexOf('class="mail-reader-heading"');
    const toolbar = html.indexOf('class="mrd-topbar"');
    const body = html.indexOf('id="rdBody"');
    assert.ok(toolbar < heading && heading < back && back < body);
    assert.ok(css.indexOf('order: 3') < css.indexOf('/* Settings */'));
});
