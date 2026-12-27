(function(root) {
    'use strict';

    const corrections = {
        teh: 'the',
        recieve: 'receive',
        recieved: 'received',
        seperate: 'separate',
        definately: 'definitely',
        occassion: 'occasion',
        accomodate: 'accommodate',
        untill: 'until',
        goverment: 'government',
        wich: 'which',
        thier: 'their',
        becuase: 'because',
        adress: 'address',
        enviroment: 'environment',
        alot: 'a lot',
        dont: "don't",
        doesnt: "doesn't",
        didnt: "didn't",
        cant: "can't",
        couldnt: "couldn't",
        wont: "won't",
        wouldnt: "wouldn't",
        isnt: "isn't",
        arent: "aren't",
        wasnt: "wasn't",
        werent: "weren't",
        havent: "haven't",
        hasnt: "hasn't",
        im: "I'm",
        ive: "I've",
        thats: "that's",
        whats: "what's",
        youre: "you're",
        theyre: "they're"
    };

    function preserveCase(original, replacement) {
        if (original === original.toUpperCase()) return replacement.toUpperCase();
        if (original[0] === original[0]?.toUpperCase()) {
            return replacement[0].toUpperCase() + replacement.slice(1);
        }
        return replacement;
    }

    function correctText(value) {
        let text = String(value ?? '');
        const protectedTokens = [];
        text = text.replace(/(?:https?:\/\/|www\.)[^\s<>"']+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, token => {
            const marker = '\uE000' + protectedTokens.length + '\uE001';
            protectedTokens.push(token);
            return marker;
        });
        text = text.replace(/\b(teh|recieve|recieved|seperate|definately|occassion|accomodate|untill|goverment|wich|thier|becuase|adress|enviroment|alot|dont|doesnt|didnt|cant|couldnt|wont|wouldnt|isnt|arent|wasnt|werent|havent|hasnt|im|ive|thats|whats|youre|theyre)\b/gi, word => preserveCase(word, corrections[word.toLowerCase()]));
        text = text.replace(/\b(the|a|an|to|and|is|it)\s+\1\b/gi, '$1');
        text = text.replace(/\bi\b/g, 'I');
        text = text.replace(/\b(I|you|we|they) has\b/gi, '$1 have');
        text = text.replace(/\b(he|she|it) have\b/gi, '$1 has');
        text = text.replace(/\b(we|they|you) is\b/gi, '$1 are');
        text = text.replace(/\b(he|she|it) are\b/gi, '$1 is');
        text = text.replace(/\b(you|we|they) was\b/gi, '$1 were');
        text = text.replace(/\b(he|she|it) don't\b/gi, '$1 doesn\'t');
        text = text.replace(/[ \t]{2,}/g, ' ');
        text = text.replace(/[ \t]+([,.;!?])/g, '$1');
        text = text.replace(/,(?=[A-Za-z])/g, ', ');
        text = text.replace(/([!?])(?=[A-Za-z])/g, '$1 ');
        text = text.replace(/(^|[.!?]\s+)([a-z])/g, (_, lead, letter) => lead + letter.toUpperCase());
        text = text.replace(/\uE000(\d+)\uE001/g, (_, index) => protectedTokens[Number(index)] || '');
        return text;
    }

    function suggestSentence(beforeText, fullText) {
        const before = String(beforeText ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').trimEnd();
        const all = String(fullText ?? '').trim();
        const line = before.split(/\n/).pop().trim();
        const lower = line.toLowerCase();
        const end = all.toLowerCase();

        if (!all && !before) return null;
        if (/^(hi|hello|dear)(\s+[^,.!?]{1,48})?[,!]?$/i.test(line)) {
            return { insert: "\nI hope you're doing well.", preview: "I hope you're doing well." };
        }
        if (/\bthank you$/.test(lower)) {
            return { insert: ' for your time and help.', preview: 'for your time and help.' };
        }
        if (/\bplease let me know$/.test(lower)) {
            return { insert: ' if you have any questions.', preview: 'if you have any questions.' };
        }
        if (/\b(i wanted to follow up|just following up)$/.test(lower)) {
            return { insert: ' on this and see whether you have had a chance to review it.', preview: 'on this and see whether you have had a chance to review it.' };
        }
        if (/^(could you|would you|can you|do you think you could)$/.test(lower)) {
            return { insert: ' please share an update when you have a chance?', preview: 'please share an update when you have a chance?' };
        }
        if (/\b(attached|attachment|the file)\b/.test(end) && !/\b(trouble|questions)\b/.test(end)) {
            return { insert: "\nPlease let me know if you have any trouble accessing it.", preview: 'Please let me know if you have any trouble accessing it.' };
        }
        if (/\b(meeting|call|schedule|availability)\b/.test(end) && !/\b(time that works|available)\b/.test(end)) {
            return { insert: "\nI'm happy to find a time that works for you.", preview: "I'm happy to find a time that works for you." };
        }
        if (/\b(question|clarif|more information)\b/.test(end) && !/\b(additional information|happy to help)\b/.test(end)) {
            return { insert: "\nI'd be happy to clarify anything that would be helpful.", preview: "I'd be happy to clarify anything that would be helpful." };
        }
        if (/\b(thank you|thanks)\b/.test(end) && !/\b(appreciate|time and help)\b/.test(end)) {
            return { insert: "\nI appreciate your time and help.", preview: 'I appreciate your time and help.' };
        }
        if (/[.!?]$/.test(line)) {
            return { insert: '\nPlease let me know if you need anything else.', preview: 'Please let me know if you need anything else.' };
        }
        if (line.length >= 18 && !/[.!?]$/.test(line)) {
            return { insert: '.', preview: 'Finish the sentence with a period.' };
        }
        if (all && all.length < 90) {
            return { insert: "\nThanks for your time.", preview: 'Thanks for your time.' };
        }
        return null;
    }

    function rangeTextToCaret(editor) {
        const selection = root.getSelection?.();
        if (!selection || !selection.rangeCount) return '';
        const focus = selection.getRangeAt(0);
        if (!editor.contains(focus.startContainer)) return '';
        const range = editor.ownerDocument.createRange();
        range.selectNodeContents(editor);
        range.setEnd(focus.startContainer, focus.startOffset);
        return range.toString();
    }

    function isProtectedNode(node, editor) {
        let element = node?.nodeType === 1 ? node : node?.parentElement;
        while (element && element !== editor) {
            if (element.matches('blockquote, a, code, pre, [contenteditable="false"], [data-mail-quoted], .gmail_quote, .yahoo_quoted')) return true;
            element = element.parentElement;
        }
        return false;
    }

    function correctBeforeCaret(editor) {
        const selection = root.getSelection?.();
        if (!selection || !selection.rangeCount || !selection.isCollapsed) return false;
        const range = selection.getRangeAt(0);
        const node = range.startContainer;
        if (node.nodeType !== 3 || !editor.contains(node) || isProtectedNode(node, editor)) return false;
        const offset = range.startOffset;
        const before = node.textContent.slice(0, offset);
        const after = node.textContent.slice(offset);
        const corrected = correctText(before);
        if (corrected === before) return false;
        node.textContent = corrected + after;
        const next = editor.ownerDocument.createRange();
        next.setStart(node, corrected.length);
        next.collapse(true);
        selection.removeAllRanges();
        selection.addRange(next);
        return true;
    }

    function insertAtCaret(editor, value) {
        editor.focus();
        try {
            if (editor.ownerDocument.queryCommandSupported?.('insertText')
                && editor.ownerDocument.execCommand('insertText', false, value)) return true;
        } catch {}
        const selection = root.getSelection?.();
        if (!selection || !selection.rangeCount) return false;
        const range = selection.getRangeAt(0);
        if (!editor.contains(range.startContainer)) return false;
        range.deleteContents();
        const text = editor.ownerDocument.createTextNode(value);
        range.insertNode(text);
        range.setStartAfter(text);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        return true;
    }

    function mount() {
        const editor = root.document?.getElementById('cEditor');
        const hint = root.document?.getElementById('localWritingHint');
        const source = root.document?.getElementById('cHtmlSource');
        if (!editor || !hint || editor.dataset.localWritingBound === 'true') return;
        editor.dataset.localWritingBound = 'true';
        editor.setAttribute('spellcheck', 'false');
        editor.setAttribute('autocorrect', 'off');
        source?.setAttribute('spellcheck', 'false');

        let current = null;
        let dismissed = false;

        function updateHint() {
            const selection = root.getSelection?.();
            if (!selection?.rangeCount || !editor.contains(selection.getRangeAt(0).startContainer)
                || isProtectedNode(selection.getRangeAt(0).startContainer, editor)) {
                current = null;
                hint.hidden = true;
                return;
            }
            const before = rangeTextToCaret(editor);
            const authoredContent = editor.cloneNode(true);
            authoredContent.querySelectorAll('blockquote, a, code, pre, [data-mail-quoted], .gmail_quote, .yahoo_quoted').forEach(node => node.remove());
            const fullText = authoredContent.innerText || authoredContent.textContent || '';
            const suggestion = suggestSentence(before, fullText);
            current = suggestion;
            hint.replaceChildren();
            if (!suggestion || dismissed || source?.classList.contains('show')) {
                hint.hidden = true;
                return;
            }
            const key = editor.ownerDocument.createElement('kbd');
            key.textContent = 'Tab';
            const label = editor.ownerDocument.createElement('span');
            label.textContent = 'to insert';
            const text = editor.ownerDocument.createElement('strong');
            text.textContent = suggestion.preview;
            hint.append(key, label, text);
            hint.hidden = false;
        }

        editor.addEventListener('input', event => {
            dismissed = false;
            if (event.inputType === 'insertText' && /[\s,.;!?]/.test(event.data || '')) {
                correctBeforeCaret(editor);
            }
            updateHint();
        });
        editor.addEventListener('keyup', event => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) updateHint();
        });
        editor.addEventListener('mouseup', updateHint);
        editor.addEventListener('focus', updateHint);
        editor.addEventListener('blur', () => {
            correctBeforeCaret(editor);
            window.setTimeout(() => { if (!editor.contains(root.document.activeElement)) hint.hidden = true; }, 100);
        });
        editor.addEventListener('keydown', event => {
            if (event.key === 'Escape' && current) {
                dismissed = true;
                hint.hidden = true;
                return;
            }
            if (event.key !== 'Tab' || event.shiftKey || !current || hint.hidden) return;
            event.preventDefault();
            const inserted = insertAtCaret(editor, current.insert);
            if (inserted) {
                dismissed = false;
                editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: current.insert }));
            }
        });
        source?.addEventListener('input', () => { hint.hidden = true; current = null; });
        root.document.getElementById('cHtmlToggle')?.addEventListener('click', () => {
            hint.hidden = true;
            current = null;
        });
        root.document.getElementById('composeBtn')?.addEventListener('click', () => {
            dismissed = false;
            root.setTimeout(updateHint, 0);
        });
        root.document.getElementById('composeClose')?.addEventListener('click', () => {
            hint.hidden = true;
            current = null;
        });
        root.document.addEventListener('click', event => {
            if (event.target.closest('.mail-thread-message-reply')) {
                dismissed = false;
                root.setTimeout(updateHint, 50);
            }
        });
    }

    const api = { correctText, suggestSentence, mount };
    root.MailLocalCompose = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (root.document) {
        if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', mount, { once: true });
        else mount();
    }
})(typeof window !== 'undefined' ? window : globalThis);
