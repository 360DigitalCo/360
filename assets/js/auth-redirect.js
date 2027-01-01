/* 360 auth return-path handling.
   Keep redirects on the current origin and preserve the full page URL. */
(function(){
    "use strict";

    const STORAGE_KEY = "360_auth_redirect";
    const PARAM_NAMES = ["from", "returnto", "next", "redirect"];
    const BLOCKED_PATHS = new Set([
        "/signin", "/signin.html",
        "/signup", "/signup.html",
        "/account", "/account.html",
        "/accounts", "/accounts.html",
        "/resetpassword", "/resetpassword.html",
        "/auth", "/auth.html"
    ]);

    function safeTarget(value){
        if(typeof value !== "string") return null;
        const raw = value.trim();
        if(!raw || raw.length > 2048 || /[\\\u0000-\u001f]/.test(raw)) return null;
        const isPath = raw.startsWith("/") && !raw.startsWith("//");
        const isAbsoluteHttp = /^https?:\/\//i.test(raw);
        if(!isPath && !isAbsoluteHttp) return null;

        let url;
        try{
            url = new URL(raw, window.location.origin);
        }catch(_){
            return null;
        }

        if(url.origin !== window.location.origin || url.username || url.password) return null;

        const pathname = url.pathname.replace(/\/+$/, "").toLowerCase() || "/";
        if(BLOCKED_PATHS.has(pathname)) return null;

        return url.pathname + url.search + url.hash;
    }

    function getReturnTo(){
        const params = new URLSearchParams(window.location.search);
        const entries = Array.from(params.entries());

        for(const name of PARAM_NAMES){
            const entry = entries.find(([key]) => key.toLowerCase().replace(/[-_]/g, "") === name);
            if(!entry) continue;
            const target = safeTarget(entry[1]);
            if(target){
                try{ sessionStorage.setItem(STORAGE_KEY, target); }catch(_){}
                return target;
            }
        }

        try{
            const stored = safeTarget(sessionStorage.getItem(STORAGE_KEY));
            if(stored) return stored;
        }catch(_){}

        try{
            const referrer = new URL(document.referrer);
            if(referrer.origin === window.location.origin){
                const target = safeTarget(referrer.pathname + referrer.search + referrer.hash);
                if(target) return target;
            }
        }catch(_){}

        return "/";
    }

    function rememberCurrent(){
        const target = safeTarget(window.location.pathname + window.location.search + window.location.hash);
        if(!target) return null;
        try{ sessionStorage.setItem(STORAGE_KEY, target); }catch(_){}
        return target;
    }

    function clear(){
        try{ sessionStorage.removeItem(STORAGE_KEY); }catch(_){}
    }

    function authUrl(page, returnTo){
        let url;
        try{ url = new URL(page, window.location.origin); }catch(_){ return "/signin"; }
        if(url.origin !== window.location.origin) return "/signin";
        url.searchParams.set("from", safeTarget(returnTo) || "/");
        return url.pathname + url.search + url.hash;
    }

    function redirect(){
        const target = getReturnTo();
        clear();
        window.location.replace(target);
    }

    window.AuthRedirect360 = {
        getReturnTo,
        rememberCurrent,
        clear,
        authUrl,
        redirect
    };
})();
