const test = require('node:test');
const assert = require('node:assert/strict');
const { correctText, suggestSentence } = require('../assets/js/mail-local-compose.js');
const { buildFallbackStyle } = require('../assets/js/mail-theme.js');

test('corrects frequent spelling and basic agreement errors while typing', () => {
    assert.equal(correctText('teh i recieved it'), 'The I received it');
    assert.equal(correctText('we was late and he dont know'), "We were late and he doesn't know");
});

test('does not rewrite correctly spelled words that resemble contractions', () => {
    assert.equal(correctText('we were ill and the idea was theirs'), 'We were ill and the idea was theirs');
});

test('repairs repeated words and basic subject-verb agreement', () => {
    assert.equal(correctText('the the meeting was good and they is ready'), 'The meeting was good and they are ready');
});

test('the local writing helper does not call remote language services', () => {
    const fs = require('node:fs');
    const source = fs.readFileSync(require.resolve('../assets/js/mail-local-compose.js'), 'utf8');
    assert.doesNotMatch(source, /\bfetch\s*\(/);
    assert.doesNotMatch(source, /XMLHttpRequest|groq-proxy|openrouter/i);
});

test('does not corrupt email addresses or URLs during autocorrection', () => {
    assert.equal(correctText('email teh@example.com or visit https://example.com/teh'), 'Email teh@example.com or visit https://example.com/teh');
});

test('suggests a greeting continuation and a Tab insertion', () => {
    assert.deepEqual(suggestSentence('Hi', 'Hi'), {
        insert: "\nI hope you're doing well.",
        preview: "I hope you're doing well."
    });
});

test('suggests a contextual closing without sending or replacing text', () => {
    assert.deepEqual(suggestSentence('Please let me know', 'Please let me know'), {
        insert: ' if you have any questions.',
        preview: 'if you have any questions.'
    });
});

test('does not suggest a sentence for a completely empty editor', () => {
    assert.equal(suggestSentence('', ''), null);
});

test('centers fixed-width email tables without forcing a wider message layout', () => {
    const css = buildFallbackStyle('<body><table width="860"><tr><td>Message</td></tr></table></body>', false);
    assert.match(css, /body > table:not\(\[align='left'\]\)/);
    assert.match(css, /margin-left:auto!important;margin-right:auto!important/);
    assert.doesNotMatch(css, /table\{width:100%/);
});
