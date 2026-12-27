const test = require('node:test');
const assert = require('node:assert/strict');
const { isEmpty, visibleText } = require('../assets/js/mail-drafts.js');

test('recognizes a genuinely empty draft', () => {
    assert.equal(isEmpty({ to: '', subject: '', text: '', html: '' }), true);
    assert.equal(isEmpty({}), true);
});

test('does not save empty editor markup or whitespace-only HTML', () => {
    assert.equal(isEmpty({ html: '<p><br></p>' }), true);
    assert.equal(isEmpty({ html: '<div>&nbsp;</div>' }), true);
    assert.equal(isEmpty({ html: '<p>&#160;&#x200b;</p>' }), true);
    assert.equal(isEmpty({ text: '\u200b\u00a0\ufeff' }), true);
});

test('keeps drafts with a recipient, subject or actual message content', () => {
    assert.equal(isEmpty({ to: 'person@example.com' }), false);
    assert.equal(isEmpty({ subject: 'A subject' }), false);
    assert.equal(isEmpty({ html: '<p>Hello there</p>' }), false);
    assert.equal(isEmpty({ text: 'Hello there' }), false);
});

test('normalizes common HTML whitespace before deciding whether content exists', () => {
    assert.equal(visibleText('<p> Hello&nbsp;there </p>'), 'Hello there');
    assert.equal(isEmpty({ html: '<p>&nbsp;</p>' }), true);
    assert.equal(isEmpty({ html: '<p>&lt;3</p>' }), false);
});

test('preserves an image-only HTML draft as actual content', () => {
    assert.equal(isEmpty({ html: '<p><img src="data:image/png;base64,AA=="></p>' }), false);
});
