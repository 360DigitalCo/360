import { element, button, openLink } from "../shared.js";

const NOTES_PATH = "/apps/360Notes.html";
const notesCache = new Map();

async function fetchLatestNotes(client, userId, forceRefresh) {
    const cached = notesCache.get(userId);
    if (cached && cached.request) return cached.request;
    if (!forceRefresh && cached && Date.now() - cached.time < 30000) return cached.notes;

    const request = client.from("notes")
        .select("id,title,body,updated_at")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(4)
        .then(result => {
            if (result.error) throw result.error;
            const notes = Array.isArray(result.data) ? result.data : [];
            notesCache.set(userId, { time: Date.now(), notes });
            return notes;
        }).catch(error => {
            notesCache.delete(userId);
            throw error;
        });

    notesCache.set(userId, { time: 0, request });
    return request;
}

function excerpt(value) {
    return String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ")
        .replace(/\s+/g, " ").trim().slice(0, 110);
}

export function mount({ root }) {
    let sequence = 0;
    const toolbar = element("div", "wg-notes-toolbar");
    const refresh = button("Refresh", "wg-notes-refresh");
    toolbar.appendChild(refresh);

    async function load(forceRefresh) {
        const current = ++sequence;
        refresh.disabled = true;
        root.replaceChildren(toolbar, element("div", "wg-widget-message", "Loading your notes…"));

        const client = window.supabaseClient;
        if (!client) {
            root.replaceChildren(
                toolbar,
                element("div", "wg-widget-message", "Notes are unavailable because the account service did not load."),
                openLink(NOTES_PATH, "Open 360Notes")
            );
            refresh.disabled = false;
            return;
        }

        try {
            const sessionResult = await client.auth.getSession();
            const user = sessionResult.data && sessionResult.data.session && sessionResult.data.session.user;
            if (!root.isConnected || current !== sequence) return;

            if (!user) {
                root.replaceChildren(
                    toolbar,
                    element("div", "wg-widget-message", "Sign in to see your saved notes."),
                    openLink("/signin?from=" + encodeURIComponent(NOTES_PATH), "Sign in"),
                    openLink(NOTES_PATH, "Open 360Notes")
                );
                return;
            }

            const notes = await fetchLatestNotes(client, user.id, forceRefresh === true);
            if (!root.isConnected || current !== sequence) return;

            const list = element("div", "wg-notes-list");
            if (!notes.length) {
                list.appendChild(element("div", "wg-widget-message", "No saved notes yet."));
            } else {
                notes.forEach(note => {
                    const row = element("a", "wg-notes-row");
                    row.href = NOTES_PATH;
                    const title = element("strong", "", note.title || "Untitled");
                    const text = element("span", "", excerpt(note.body) || "Empty note");
                    const updated = note.updated_at ? new Date(note.updated_at) : null;
                    const date = updated && !Number.isNaN(updated.getTime()) ? updated.toLocaleDateString() : "";
                    row.append(title, text, element("small", "", date));
                    list.appendChild(row);
                });
            }

            root.replaceChildren(toolbar, list, openLink(NOTES_PATH, "Open 360Notes"));
        } catch (error) {
            if (!root.isConnected || current !== sequence || error.name === "AbortError") return;
            root.replaceChildren(
                toolbar,
                element("div", "wg-widget-message", "Could not load your notes. Check your connection and try again."),
                openLink(NOTES_PATH, "Open 360Notes")
            );
            const retry = button("Retry", "wg-widget-retry");
            retry.addEventListener("click", () => load(true));
            root.appendChild(retry);
        } finally {
            if (current === sequence) refresh.disabled = false;
        }
    }

    refresh.addEventListener("click", () => load(true));
    load(false);

    return () => {
        sequence++;
    };
}
