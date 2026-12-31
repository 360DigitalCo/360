(function () {
    "use strict";

    var state = { token: 0, host: null, panelHost: null, movie: false, onChange: null };

    function esc(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
        });
    }

    function values(claims, property) {
        return (claims[property] || [])
            .filter(function (claim) { return claim.rank !== "deprecated"; })
            .map(function (claim) {
                return claim.mainsnak && claim.mainsnak.datavalue ? claim.mainsnak.datavalue.value : null;
            })
            .filter(function (value) { return value !== null && value !== undefined; });
    }

    function labelsFor(claims, property, labels, limit) {
        return values(claims, property)
            .map(function (value) { return value && value.id ? labels[value.id] || value.id : ""; })
            .filter(Boolean)
            .slice(0, limit || 8);
    }

    function formatDate(value) {
        if (!value || !value.time) return "";
        var match = /^[+-](\d+)-(\d{2})-(\d{2})/.exec(value.time);
        if (!match) return "";
        var date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) || 1, 12);
        return new Intl.DateTimeFormat(undefined, {
            year: "numeric",
            month: value.precision >= 10 ? "short" : undefined,
            day: value.precision >= 11 ? "numeric" : undefined
        }).format(date);
    }

    function yearOf(value) {
        var match = value && value.time ? /^[+-](\d+)/.exec(value.time) : null;
        return match ? match[1] : "";
    }

    function runtimeOf(value) {
        if (!value || value.amount == null) return "";
        var minutes = Math.round(Number(value.amount));
        return Number.isFinite(minutes) && minutes > 0 && minutes < 1000 ? minutes + " min" : "";
    }

    function scoresFor(claims) {
        var providers = {
            Q105584: "Rotten Tomatoes",
            Q150248: "Metacritic",
            Q37312: "IMDb",
            Q1366112: "Rotten Tomatoes"
        };
        var scores = [];
        (claims.P444 || []).forEach(function (claim) {
            if (claim.rank === "deprecated") return;
            var qualifier = claim.qualifiers && claim.qualifiers.P447 && claim.qualifiers.P447[0];
            var provider = qualifier && qualifier.datavalue ? qualifier.datavalue.value.id : "";
            var rating = claim.mainsnak && claim.mainsnak.datavalue ? claim.mainsnak.datavalue.value : "";
            var source = providers[provider];
            if (source && typeof rating === "string" && !scores.some(function (item) { return item.source === source; })) {
                scores.push({ source: source, value: rating });
            }
        });
        return scores;
    }

    function ring(score) {
        var percent = parseFloat(score.value);
        if (String(score.value).indexOf("/") > -1) {
            var parts = String(score.value).split("/");
            percent = parts[1] ? parseFloat(parts[0]) / parseFloat(parts[1]) * 100 : percent;
        }
        percent = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
        return '<div class="mv-score"><div class="mv-ring" style="--p:' + percent.toFixed(0) +
            '"><span>' + esc(score.value) + '</span></div><div class="mv-src">' + esc(score.source) + '</div></div>';
    }

    async function findPoster(title) {
        var url = "https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=" +
            encodeURIComponent(title + " film poster") +
            "&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&origin=*";
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, 6500);
        try {
            var response = await fetch(url, { signal: controller.signal });
            if (!response.ok) return "";
            var data = await response.json();
            var pages = Object.values(data.query && data.query.pages ? data.query.pages : {});
            return pages.map(function (page) {
                var info = page.imageinfo && page.imageinfo[0];
                if (!info || !/^image\/(jpeg|png|webp)$/i.test(info.mime || "")) return "";
                return info.thumburl || info.url || "";
            }).find(function (url) { return /^https?:\/\//i.test(url); }) || "";
        } catch (_) {
            return "";
        } finally {
            clearTimeout(timer);
        }
    }

    async function loadMovie(opts) {
        if (!opts.isMovie) return null;
        var claims = opts.claims || {};
        var labels = opts.labels || {};
        var wiki = opts.wiki || {};
        var release = values(claims, "P577")[0];
        var runtime = values(claims, "P2047")[0];
        var trailer = values(claims, "P1651").find(function (item) {
            return typeof item === "string" && item.trim();
        }) || "";
        var imdb = values(claims, "P345").find(function (item) {
            return typeof item === "string" && item.trim();
        }) || "";
        var poster = wiki.originalimage && wiki.originalimage.source ||
            wiki.thumbnail && wiki.thumbnail.source || "";
        if (!poster) poster = await findPoster(opts.title);

        return {
            title: wiki.title || opts.title,
            description: wiki.description || "",
            overview: wiki.extract || "",
            wikipedia: wiki.content_urls && wiki.content_urls.desktop ? wiki.content_urls.desktop.page || "" : "",
            poster: poster,
            release: formatDate(release),
            year: yearOf(release),
            runtime: runtimeOf(runtime),
            director: labelsFor(claims, "P57", labels, 1)[0] || "",
            cast: labelsFor(claims, "P161", labels, 8),
            genres: labelsFor(claims, "P136", labels, 5),
            country: labelsFor(claims, "P495", labels, 2).join(", "),
            production: labelsFor(claims, "P272", labels, 3).join(", "),
            writers: labelsFor(claims, "P58", labels, 3),
            producers: labelsFor(claims, "P162", labels, 3),
            scores: scoresFor(claims),
            trailer: trailer,
            imdb: imdb
        };
    }

    function factsMarkup(items) {
        return items.filter(function (item) { return item[1]; }).map(function (item) {
            return '<div class="mv-fact"><span>' + esc(item[0]) + '</span><strong>' + esc(item[1]) + '</strong></div>';
        }).join("");
    }

    function posterMarkup(movie) {
        if (movie.poster) {
            return '<div class="mv-poster"><img src="' + esc(movie.poster) + '" alt="' +
                esc(movie.title + " poster") + '" loading="lazy" referrerpolicy="no-referrer"></div>';
        }
        return '<div class="mv-poster mv-poster-empty">Poster unavailable</div>';
    }

    function scoresMarkup(movie) {
        return movie.scores.length
            ? '<div class="mv-scores">' + movie.scores.map(ring).join("") + '</div>'
            : '<p class="mv-empty">No verified ratings are available in the film data.</p>';
    }

    function trailerMarkup(movie) {
        if (movie.trailer) {
            return '<div class="mv-trailer"><button class="mv-play" type="button" data-yt="' + esc(movie.trailer) +
                '" aria-label="Play movie trailer"><img src="https://i.ytimg.com/vi/' + esc(movie.trailer) +
                '/hqdefault.jpg" alt="" loading="lazy"><span>Watch trailer</span></button></div>';
        }
        return '<a class="mv-link" href="https://www.youtube.com/results?search_query=' +
            encodeURIComponent(movie.title + " official trailer") +
            '" target="_blank" rel="noopener noreferrer">Search for the official trailer</a>';
    }

    function renderWide(movie) {
        var details = factsMarkup([
            ["Release", movie.release || movie.year],
            ["Runtime", movie.runtime],
            ["Genre", movie.genres.join(", ")],
            ["Director", movie.director],
            ["Cast", movie.cast.join(", ")],
            ["Country", movie.country],
            ["Production", movie.production],
            ["Writers", movie.writers.join(", ")],
            ["Producers", movie.producers.join(", ")]
        ]);
        var meta = [movie.year, movie.runtime].filter(Boolean).join(" · ");

        return '<section class="mv-shell" aria-label="Movie information">' +
            '<div class="mv-overview">' + posterMarkup(movie) +
                '<div class="mv-main">' +
                    '<div class="mv-eyebrow">Movie</div>' +
                    '<h2 class="mv-name">' + esc(movie.title) + '</h2>' +
                    (movie.description ? '<p class="mv-sub">' + esc(movie.description) + '</p>' : '') +
                    '<div class="mv-meta">' + esc(meta || "Film details") + '</div>' +
                    (movie.overview ? '<p class="mv-plot">' + esc(movie.overview) + '</p>' : '') +
                    '<div class="mv-rating-block"><h3>Ratings</h3>' + scoresMarkup(movie) + '</div>' +
                    '<div class="mv-links">' +
                        (movie.wikipedia ? '<a class="mv-link" href="' + esc(movie.wikipedia) + '" target="_blank" rel="noopener noreferrer">Wikipedia</a>' : '') +
                        (movie.imdb ? '<a class="mv-link" href="https://www.imdb.com/title/' + esc(movie.imdb) + '/" target="_blank" rel="noopener noreferrer">IMDb</a>' : '') +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div class="mv-sections">' +
                '<section class="mv-section"><h3>Movie details</h3><div class="mv-facts">' +
                    (details || '<p class="mv-empty">Additional film details are not available.</p>') +
                '</div></section>' +
                '<section class="mv-section"><h3>Trailer</h3>' + trailerMarkup(movie) + '</section>' +
            '</div>' +
        '</section>';
    }

    function renderInline(movie) {
        var details = factsMarkup([
            ["Release", movie.release || movie.year],
            ["Runtime", movie.runtime],
            ["Genre", movie.genres.join(", ")],
            ["Director", movie.director],
            ["Cast", movie.cast.slice(0, 4).join(", ")]
        ]);
        return '<section class="mv-inline-card" aria-label="Movie details">' +
            '<div class="mv-inline-head"><div><div class="mv-eyebrow">Movie</div><h3 class="mv-inline-title">' +
                esc(movie.title) + '</h3></div>' +
                (movie.year ? '<span class="mv-inline-year">' + esc(movie.year) + '</span>' : '') +
            '</div>' +
            '<div class="mv-inline-overview">' + posterMarkup(movie) +
                '<div><div class="mv-inline-facts">' + details + '</div>' +
                    (movie.overview ? '<p class="mv-inline-plot">' + esc(movie.overview) + '</p>' : '') +
                '</div>' +
            '</div>' +
            scoresMarkup(movie) +
            '<div class="mv-links">' +
                (movie.trailer ? '<a class="mv-link" href="https://www.youtube.com/watch?v=' + esc(movie.trailer) + '" target="_blank" rel="noopener noreferrer">Watch trailer</a>' : '') +
                (movie.imdb ? '<a class="mv-link" href="https://www.imdb.com/title/' + esc(movie.imdb) + '/" target="_blank" rel="noopener noreferrer">IMDb</a>' : '') +
                (movie.wikipedia ? '<a class="mv-link" href="' + esc(movie.wikipedia) + '" target="_blank" rel="noopener noreferrer">Wikipedia</a>' : '') +
            '</div>' +
        '</section>';
    }

    function renderWideLoading(title) {
        return '<section class="mv-shell mv-loading-shell" aria-label="Loading movie preview" aria-busy="true">' +
            '<div class="mv-loading-poster mv-loading-placeholder"></div>' +
            '<div class="mv-loading-copy">' +
                '<div class="mv-eyebrow">Movie</div>' +
                '<h2 class="mv-name">' + esc(title) + '</h2>' +
                '<div class="mv-loading-line mv-loading-placeholder"></div>' +
                '<div class="mv-loading-line mv-loading-placeholder"></div>' +
                '<div class="mv-loading-paragraph mv-loading-placeholder"></div>' +
                '<div class="mv-loading-line mv-loading-placeholder"></div>' +
            '</div>' +
        '</section>';
    }

    function renderInlineLoading(title) {
        return '<section class="mv-inline-card mv-inline-loading" aria-label="Loading movie details" aria-busy="true">' +
            '<div><div class="mv-eyebrow">Movie</div><h3 class="mv-inline-title">' + esc(title) + '</h3></div>' +
            '<div class="mv-loading-line mv-loading-placeholder"></div>' +
            '<div class="mv-loading-line mv-loading-placeholder"></div>' +
            '<p class="mv-empty">Loading movie details…</p>' +
        '</section>';
    }

    function bindActions(root) {
        if (!root) return;
        root.querySelectorAll(".mv-play").forEach(function (button) {
            button.addEventListener("click", function () {
                var wrapper = button.closest(".mv-trailer");
                if (!wrapper || !button.dataset.yt) return;
                wrapper.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' +
                    encodeURIComponent(button.dataset.yt) +
                    '?autoplay=1&rel=0" title="Movie trailer" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
            });
        });
        root.querySelectorAll(".mv-poster img").forEach(function (image) {
            image.addEventListener("error", function () {
                var wrapper = image.parentElement;
                if (!wrapper) return;
                wrapper.classList.add("mv-poster-empty");
                image.remove();
                if (!wrapper.textContent.trim()) wrapper.textContent = "Poster unavailable";
            }, { once: true });
        });
    }

    var MovieView = {
        clear: function () {
            state.token++;
            state.movie = false;
            if (state.host) {
                state.host.replaceChildren();
                state.host.classList.remove("mv-on");
            }
            if (state.panelHost) {
                state.panelHost.querySelectorAll(".mv-inline-card").forEach(function (card) { card.remove(); });
            }
            document.body.classList.remove("mv-active");
            if (state.onChange) state.onChange();
        },

        sync: function (tab) {
            if (!state.host) return;
            var active = state.movie && tab === "web" && document.body.classList.contains("classic-results");
            state.host.classList.toggle("mv-on", !!active);
            document.body.classList.toggle("mv-active", !!active);
            if (state.onChange) state.onChange();
        },

        mount: async function (opts) {
            state.host = opts.host;
            state.panelHost = opts.panelHost;
            state.onChange = opts.onChange || null;
            state.movie = true;
            var token = ++state.token;

            state.host.replaceChildren();
            state.host.innerHTML = renderWideLoading(opts.title);
            if (state.panelHost) {
                state.panelHost.replaceChildren();
                state.panelHost.innerHTML = renderInlineLoading(opts.title);
            }

            // Claim the movie layout before the optional poster lookup starts.
            // This prevents the generic knowledge panel from appearing briefly.
            MovieView.sync(opts.getTab());

            var movie = await loadMovie(opts);
            if (token !== state.token || !opts.isValid()) return false;
            if (!movie) {
                state.movie = false;
                state.host.replaceChildren();
                state.host.classList.remove("mv-on");
                if (state.panelHost) state.panelHost.replaceChildren();
                document.body.classList.remove("mv-active");
                if (state.onChange) state.onChange();
                return false;
            }

            state.host.innerHTML = renderWide(movie);
            if (state.panelHost) {
                state.panelHost.innerHTML = renderInline(movie);
                bindActions(state.panelHost);
            }
            bindActions(state.host);
            MovieView.sync(opts.getTab());
            return true;
        }
    };

    window.MovieView = MovieView;
})();