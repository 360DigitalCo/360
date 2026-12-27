(function(root) {
    'use strict';

    function decodeEntities(value) {
        return String(value ?? '').replace(/&(?:nbsp|#0*160|#x0*a0);/gi, ' ')
            .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
            .replace(/&#(\d+);/g, (_, number) => {
                const code = Number(number);
                return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
            })
            .replace(/&#x([\da-f]+);/gi, (_, hex) => {
                const code = parseInt(hex, 16);
                return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
            });
    }

    function visibleText(value) {
        return decodeEntities(String(value ?? '')
            .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, ' ')
            .replace(/<\s*br\s*\/?>/gi, ' ')
            .replace(/<[^>]*>/g, ' '))
            .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function hasImage(html) {
        return /<img\b[^>]*\bsrc\s*=\s*(?:"[^"]+"|'[^']+'|[^\s>]+)/i.test(String(html ?? ''));
    }

    function isEmpty(draft) {
        if (!draft || typeof draft !== 'object') return true;
        return !visibleText(draft.to)
            && !visibleText(draft.subject)
            && !visibleText(draft.text)
            && !visibleText(draft.html)
            && !hasImage(draft.html);
    }

    const api = { visibleText, isEmpty };
    root.MailDrafts = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
