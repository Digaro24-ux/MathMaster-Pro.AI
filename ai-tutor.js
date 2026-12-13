/* ===== Ask Garo — AI Tutor for MathMaster'Pro.AI =====
   Self-contained: does not depend on script.js internals.

   HOW IT ANSWERS
   1. If AI_ENDPOINT is set, questions go to your secure proxy (see worker.js) and a real AI replies.
   2. If it is empty or the proxy is down, a built-in offline tutor still solves arithmetic
      (e.g. "12 x (3 + 4)", "144 / 12", "2^5") and gives study tips.
   NEVER put an AI API key in this file: GitHub Pages is public and anyone could read it.
*/
(function () {
    'use strict';

    // >>> After deploying worker.js, paste its URL here, e.g. "https://garo-math.YOURNAME.workers.dev"
    const AI_ENDPOINT = "";

    const MAX_HISTORY = 10;      // messages sent for context
    const MAX_CHARS = 600;       // per question
    const TIMEOUT_MS = 25000;

    const $ = (id) => document.getElementById(id);
    const history = [];
    let busy = false;

    /* ---------- view switching (works alongside script.js) ---------- */
    const VIEWS = ['authView', 'dashboardView', 'levelView', 'quizView', 'aiView'];
    function showOnly(id) {
        VIEWS.forEach((v) => { const el = $(v); if (el) el.classList.toggle('hidden', v !== id); });
    }
    function openAI() {
        showOnly('aiView');
        if (!$('aiChat').children.length) {
            addMsg('bot', "Hi, I'm Garo, your math tutor. Ask me anything about addition, subtraction, multiplication or division, or paste a problem and I'll walk you through it step by step.");
        }
        $('aiInput').focus();
    }
    function closeAI() {
        if (window.app && typeof window.app.showDashboard === 'function') {
            window.app.showDashboard();
        }
        showOnly('dashboardView');
    }

    /* ---------- chat UI ---------- */
    function addMsg(role, text) {
        const box = $('aiChat');
        const div = document.createElement('div');
        div.className = 'ai-msg ' + role;
        div.textContent = text;            // textContent => no HTML injection
        box.appendChild(div);
        box.scrollTop = box.scrollHeight;
        return div;
    }
    function showTyping() {
        const box = $('aiChat');
        const div = document.createElement('div');
        div.className = 'ai-msg bot ai-typing';
        div.innerHTML = '<span></span><span></span><span></span>';
        box.appendChild(div);
        box.scrollTop = box.scrollHeight;
        return div;
    }
    function setStatus(online) {
        const s = $('aiStatus');
        s.textContent = online ? 'AI online' : 'Offline tutor mode';
        s.classList.toggle('offline', !online);
    }

    /* ---------- offline tutor ---------- */
    function parseExpr(src) {
        let i = 0;
        const peek = () => src[i];
        function ws() { while (src[i] === ' ') i++; }
        function num() {
            ws();
            const m = /^\d+(\.\d+)?/.exec(src.slice(i));
            if (!m) throw new Error('syntax');
            i += m[0].length;
            return parseFloat(m[0]);
        }
        function primary() {
            ws();
            if (peek() === '(') { i++; const v = expr(); ws(); if (peek() !== ')') throw new Error('syntax'); i++; return v; }
            return num();
        }
        function unary() { ws(); if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return primary(); }
        function pow() { const b = unary(); ws(); if (peek() === '^') { i++; return Math.pow(b, pow()); } return b; }
        function term() {
            let v = pow();
            for (;;) {
                ws();
                if (peek() === '*') { i++; v *= pow(); }
                else if (peek() === '/') { i++; const d = pow(); if (d === 0) throw new Error('div0'); v /= d; }
                else return v;
            }
        }
        function expr() {
            let v = term();
            for (;;) {
                ws();
                if (peek() === '+') { i++; v += term(); }
                else if (peek() === '-') { i++; v -= term(); }
                else return v;
            }
        }
        const out = expr(); ws();
        if (i < src.length) throw new Error('syntax');
        return out;
    }

    function offlineReply(q) {
        let s = q.toLowerCase()
            .replace(/what('| i)?s|what is|calculate|solve|work out|compute|find|how much is|=|\?/g, ' ')
            .replace(/×|\bx\b|\btimes\b|\bmultiplied by\b/g, '*')
            .replace(/÷|\bdivided by\b|\bover\b/g, '/')
            .replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-')
            .replace(/,/g, '').replace(/\s+/g, ' ').trim();

        if (/^[\d\s.+\-*/^()]+$/.test(s) && /[+\-*/^]/.test(s) && /\d/.test(s)) {
            try {
                const r = parseExpr(s);
                const shown = Math.round(r * 1e10) / 1e10;
                let reply = s.replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\s+/g, ' ') + ' = ' + shown;
                const m = /^(\d+)\s*\/\s*(\d+)$/.exec(s);
                if (m && +m[2] !== 0 && +m[1] % +m[2] !== 0) {
                    reply += '\n\nAs whole numbers: ' + Math.floor(+m[1] / +m[2]) + ' remainder ' + (+m[1] % +m[2]) +
                             '\nCheck: ' + Math.floor(+m[1] / +m[2]) + ' × ' + m[2] + ' + ' + (+m[1] % +m[2]) + ' = ' + m[1];
                }
                reply += '\n\nTip: work brackets first, then powers, then × and ÷, then + and − (BODMAS).';
                return reply;
            } catch (e) {
                if (e.message === 'div0') return "You can't divide by zero. It has no answer. Check the problem and try again.";
                return "I couldn't read that expression. Try something like 12 × (3 + 4) or 144 ÷ 12.";
            }
        }

        const lq = q.toLowerCase();
        if (/\badd|sum|plus|addition/.test(lq))
            return "Addition tips:\n1. Line up digits by place value (units under units).\n2. Add from the right; carry 1 when a column reaches 10 or more.\n3. Check by adding in the opposite order.\n\nTry: 478 + 356 → 8+6=14 (write 4, carry 1) → 7+5+1=13 (write 3, carry 1) → 4+3+1=8 → 834.";
        if (/subtract|minus|difference|take away/.test(lq))
            return "Subtraction tips:\n1. Line up digits by place value.\n2. Subtract from the right; if the top digit is smaller, borrow 10 from the next column.\n3. Check: answer + smaller number = bigger number.\n\nTry: 503 − 267 → borrow across the zero → 236.";
        if (/multipl|times|product|table/.test(lq))
            return "Multiplication tips:\n1. Know your times tables up to 12 × 12.\n2. For big numbers, split them: 23 × 14 = 23 × 10 + 23 × 4 = 230 + 92 = 322.\n3. Multiplying by 10 adds a zero; by 5, halve then × 10.";
        if (/divi|quotient|remainder|share/.test(lq))
            return "Division tips:\n1. Ask: how many times does the divisor fit into the number?\n2. Use long division: divide, multiply, subtract, bring down the next digit.\n3. Check: quotient × divisor + remainder = original number.\n\nTry: 157 ÷ 12 = 13 remainder 1.";

        return "I'm in offline mode, so I can solve arithmetic (like 45 × 12 or (8 + 4) ÷ 3) and give tips on addition, subtraction, multiplication and division. For full step-by-step explanations of any question, the AI connection needs to be switched on by the site owner.";
    }

    /* ---------- online AI via proxy ---------- */
    async function askProxy(question) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
        try {
            const res = await fetch(AI_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: history.slice(-MAX_HISTORY) }),
                signal: ctrl.signal
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (!data || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('empty');
            return data.reply.trim();
        } finally {
            clearTimeout(timer);
        }
    }

    async function send(text) {
        text = (text || '').trim().slice(0, MAX_CHARS);
        if (!text || busy) return;
        busy = true;
        $('aiSend').disabled = true;
        $('aiInput').value = '';
        addMsg('user', text);
        history.push({ role: 'user', content: text });

        const typing = showTyping();
        let reply, online = false;
        if (AI_ENDPOINT) {
            try { reply = await askProxy(text); online = true; }
            catch (e) { console.warn('AI proxy failed:', e); reply = offlineReply(text); }
        } else {
            await new Promise((r) => setTimeout(r, 350));
            reply = offlineReply(text);
        }
        typing.remove();
        setStatus(online);
        addMsg('bot', reply);
        history.push({ role: 'assistant', content: reply });
        if (history.length > 40) history.splice(0, history.length - 40);

        busy = false;
        $('aiSend').disabled = false;
        $('aiInput').focus();
    }

    /* ---------- wire up ---------- */
    document.addEventListener('DOMContentLoaded', function () {
        setStatus(false);
        const open = $('openAiBtn');
        if (open) open.addEventListener('click', openAI);
        $('aiBackBtn').addEventListener('click', closeAI);
        $('aiSend').addEventListener('click', () => send($('aiInput').value));
        $('aiInput').addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(this.value); }
        });
        document.querySelectorAll('.ai-chip').forEach((c) =>
            c.addEventListener('click', () => send(c.dataset.q || c.textContent)));
        // Logging out should clear the chat
        const lo = $('logoutBtn');
        if (lo) lo.addEventListener('click', function () { $('aiChat').innerHTML = ''; history.length = 0; });
    });
})();
