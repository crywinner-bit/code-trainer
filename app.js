window.CODE_LANGUAGES = {
    cpp: { id: "cpp", name: "C++", hljs: "cpp", ext: "snippet.cpp", title: "C++ (Core Guidelines)" },
    csharp: { id: "csharp", name: "C#", hljs: "csharp", ext: "Program.cs", title: "C# (.NET Conventions)" },
    java: { id: "java", name: "Java", hljs: "java", ext: "Main.java", title: "Java (Modern Style)" },
    python: { id: "python", name: "Python", hljs: "python", ext: "script.py", title: "Python (PEP 8 & Idioms)" },
    rust: { id: "rust", name: "Rust", hljs: "rust", ext: "main.rs", title: "Rust (Ownership & Clippy)" }
};

window.CODE_LANGUAGE_ORDER = ["cpp", "csharp", "java", "python", "rust"];

window.CodeIcons = {
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    slides: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
};

window.CodeDataStore = (function () {
    const cache = new Map();

    async function getLanguageData(langId) {
        if (!window.CODE_LANGUAGES[langId]) {
            throw new Error("Невідома мова: " + langId);
        }
        if (cache.has(langId)) {
            return cache.get(langId);
        }

        const response = await fetch(langId + ".json?v=6");
        if (!response.ok) {
            throw new Error("Не вдалося завантажити " + langId + ".json (" + response.status + ")");
        }

        const data = await response.json();
        cache.set(langId, data);
        return data;
    }

    async function getAllLanguagesData() {
        const entries = await Promise.all(
            window.CODE_LANGUAGE_ORDER.map(async langId => {
                const data = await getLanguageData(langId);
                return [langId, data];
            })
        );
        return Object.fromEntries(entries);
    }

    return {
        getLanguageData: getLanguageData,
        getAllLanguagesData: getAllLanguagesData
    };
})();

window.CodeHighlighter = (function () {
    function renderCode($codeElement, codeText, langId) {
        const langMeta = window.CODE_LANGUAGES[langId];
        const hljsLang = langMeta ? langMeta.hljs : "plaintext";

        $codeElement.removeAttr("data-highlighted");
        $codeElement.attr("class", "language-" + hljsLang);
        $codeElement.text(String(codeText || ""));

        if (window.hljs && typeof window.hljs.highlightElement === "function") {
            try {
                window.hljs.highlightElement($codeElement[0]);
            } catch (error) {
                $codeElement.text(String(codeText || ""));
            }
        }
    }

    return {
        renderCode: renderCode
    };
})();

window.CodeTrainerAnalytics = (function () {
    const STORAGE_KEY = "codeTrainerAnalyticsV1";
    const DAILY_GOAL = 15;
    const DAY_NAMES_UK = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

    function getLocalDateKey(dateObj) {
        const d = dateObj || new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    function shiftDateKey(baseDate, offsetDays) {
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
        return getLocalDateKey(d);
    }

    function getDefaultByLang() {
        const map = {};
        window.CODE_LANGUAGE_ORDER.forEach(langId => {
            map[langId] = { total: 0, correct: 0 };
        });
        return map;
    }

    function getDefaultState() {
        return {
            bestStreak: 0,
            totals: { total: 0, correct: 0 },
            byLang: getDefaultByLang(),
            dailyLog: {}
        };
    }

    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return getDefaultState();
            const parsed = JSON.parse(raw);
            const mergedByLang = getDefaultByLang();
            if (parsed.byLang && typeof parsed.byLang === "object") {
                window.CODE_LANGUAGE_ORDER.forEach(langId => {
                    if (parsed.byLang[langId]) {
                        mergedByLang[langId] = {
                            total: Number(parsed.byLang[langId].total || 0),
                            correct: Number(parsed.byLang[langId].correct || 0)
                        };
                    }
                });
            }
            return {
                bestStreak: Number(parsed.bestStreak || 0),
                totals: {
                    total: Number(parsed.totals && parsed.totals.total || 0),
                    correct: Number(parsed.totals && parsed.totals.correct || 0)
                },
                byLang: mergedByLang,
                dailyLog: parsed.dailyLog && typeof parsed.dailyLog === "object" ? parsed.dailyLog : {}
            };
        } catch (error) {
            return getDefaultState();
        }
    }

    function saveState(state) {
        const now = new Date();
        const cutoffKey = shiftDateKey(now, -90);
        const prunedLog = {};

        Object.keys(state.dailyLog).forEach(key => {
            if (key >= cutoffKey) {
                prunedLog[key] = state.dailyLog[key];
            }
        });

        state.dailyLog = prunedLog;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function calculateStreaks(dailyLog, storedBest) {
        const now = new Date();
        const todayKey = getLocalDateKey(now);
        const yesterdayKey = shiftDateKey(now, -1);

        let current = 0;
        let offset = (dailyLog[todayKey] && dailyLog[todayKey].total > 0) ? 0 : -1;

        if (offset === 0 || (dailyLog[yesterdayKey] && dailyLog[yesterdayKey].total > 0)) {
            while (true) {
                const key = shiftDateKey(now, offset);
                if (dailyLog[key] && dailyLog[key].total > 0) {
                    current++;
                    offset--;
                } else {
                    break;
                }
            }
        }

        const best = Math.max(Number(storedBest || 0), current);
        return { current: current, best: best };
    }

    function formatPct(correct, total) {
        if (!total) return "0%";
        return Math.round((correct / total) * 100) + "%";
    }

    function renderStrip() {
        const state = loadState();
        const todayKey = getLocalDateKey(new Date());
        const todayTotal = (state.dailyLog[todayKey] && state.dailyLog[todayKey].total) || 0;
        const streaks = calculateStreaks(state.dailyLog, state.bestStreak);
        const progressPct = Math.min(100, Math.round((todayTotal / DAILY_GOAL) * 100));

        const $badge = $("#streak-badge");
        $badge.text(`${streaks.current} дн.`);
        $badge.toggleClass("inactive", streaks.current === 0);

        $("#daily-goal-text").text(`${todayTotal} / ${DAILY_GOAL}`);
        $("#daily-progress-fill").css("width", progressPct + "%");
    }

    function renderModal() {
        const state = loadState();
        const now = new Date();
        const todayKey = getLocalDateKey(now);
        const todayTotal = (state.dailyLog[todayKey] && state.dailyLog[todayKey].total) || 0;
        const streaks = calculateStreaks(state.dailyLog, state.bestStreak);

        $("#kpi-current-streak").text(`${streaks.current} дн.`);
        $("#kpi-best-streak").text(`Рекорд: ${streaks.best} дн.`);
        $("#kpi-today-count").text(`${todayTotal} / ${DAILY_GOAL}`);
        $("#kpi-today-status").text(todayTotal >= DAILY_GOAL ? "Ціль виконано!" : "Денна ціль");
        $("#kpi-accuracy").text(formatPct(state.totals.correct, state.totals.total));
        $("#kpi-total-answered").text(`Усього: ${state.totals.total}`);

        const $breakdown = $("#analytics-lang-breakdown");
        $breakdown.empty();
        window.CODE_LANGUAGE_ORDER.forEach(langId => {
            const langMeta = window.CODE_LANGUAGES[langId];
            const stats = state.byLang[langId] || { total: 0, correct: 0 };
            const $row = $("<div>").addClass("breakdown-row");
            $row.append($("<span>").text(langMeta.name));
            $row.append($("<strong>").text(`${stats.total} відповідей · ${formatPct(stats.correct, stats.total)}`));
            $breakdown.append($row);
        });

        const days = [];
        let maxCount = DAILY_GOAL;
        for (let i = -6; i <= 0; i++) {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            const key = getLocalDateKey(d);
            const count = (state.dailyLog[key] && state.dailyLog[key].total) || 0;
            if (count > maxCount) maxCount = count;
            days.push({
                dayLabel: DAY_NAMES_UK[d.getDay()],
                count: count,
                isToday: i === 0
            });
        }

        const $chart = $("#analytics-week-chart");
        $chart.empty();

        days.forEach(item => {
            const heightPct = item.count > 0 ? Math.max(8, Math.round((item.count / maxCount) * 100)) : 0;
            const $col = $("<div>").addClass("week-col" + (item.isToday ? " today" : ""));
            $col.append($("<span>").addClass("week-count").text(item.count));

            const $barWrap = $("<div>").addClass("week-bar-wrap");
            $barWrap.append($("<div>").addClass("week-bar").css("height", heightPct + "%"));
            $col.append($barWrap);

            $col.append($("<span>").addClass("week-day").text(item.dayLabel));
            $chart.append($col);
        });
    }

    function recordAnswer(options) {
        if (!options) return;
        const langId = window.CODE_LANGUAGES[options.lang] ? options.lang : "cpp";
        const isCorrect = Boolean(options.isCorrect);

        const state = loadState();
        const todayKey = getLocalDateKey(new Date());

        if (!state.dailyLog[todayKey]) {
            state.dailyLog[todayKey] = { total: 0, correct: 0 };
        }

        state.dailyLog[todayKey].total += 1;
        state.totals.total += 1;
        state.byLang[langId].total += 1;

        if (isCorrect) {
            state.dailyLog[todayKey].correct += 1;
            state.totals.correct += 1;
            state.byLang[langId].correct += 1;
        }

        const streaks = calculateStreaks(state.dailyLog, state.bestStreak);
        state.bestStreak = streaks.best;

        saveState(state);
        renderStrip();
    }

    function initUI() {
        renderStrip();

        $("#open-analytics-btn").on("click", function () {
            renderModal();
            $("#analytics-modal").css("display", "flex").hide().fadeIn(180);
        });

        $("#close-analytics-btn").on("click", function () {
            $("#analytics-modal").fadeOut(180);
        });

        $("#reset-analytics-btn").on("click", function () {
            if (!confirm("Скинути всю статистику та серію днів?")) return;
            localStorage.removeItem(STORAGE_KEY);
            renderStrip();
            renderModal();
        });
    }

    return {
        recordAnswer: recordAnswer,
        initUI: initUI
    };
})();

$(document).ready(function () {
    const THEME_STORAGE_KEY = "codeTrainerTheme";
    const MOON_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    const SUN_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';

    function syncTheme() {
        const isDark = document.documentElement.classList.contains("dark-theme");
        const $btn = $("#theme-toggle-btn");
        $btn.html(isDark ? SUN_ICON_SVG : MOON_ICON_SVG);
        $btn.attr("title", isDark ? "Світла тема" : "Темна тема");
        $btn.attr("aria-label", isDark ? "Увімкнути світлу тему" : "Увімкнути темну тему");

        const lightCss = document.getElementById("hljs-theme-light");
        const darkCss = document.getElementById("hljs-theme-dark");
        if (lightCss && darkCss) {
            lightCss.disabled = isDark;
            darkCss.disabled = !isDark;
        }
    }

    $("#theme-toggle-btn").on("click", function () {
        const isDark = document.documentElement.classList.toggle("dark-theme");
        localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
        syncTheme();
    });

    function switchMainSection(sectionName, payload) {
        $(".main-nav-btn").removeClass("active");
        const $activeTab = $(`.main-nav-btn[data-section="${sectionName}"]`).addClass("active");
        if ($activeTab.length && typeof $activeTab[0].scrollIntoView === "function") {
            $activeTab[0].scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
        }

        $("#section-practice, #section-flashcards, #section-theory").addClass("hidden");
        $("#app-container").toggleClass("wide-container", sectionName === "theory");

        if (sectionName === "flashcards") {
            $("#section-flashcards").removeClass("hidden");
        } else if (sectionName === "theory") {
            $("#section-theory").removeClass("hidden");
        } else {
            $("#section-practice").removeClass("hidden");
        }

        $(document).trigger("mainSectionChanged", [sectionName, payload || null]);
    }

    window.switchCodeSection = switchMainSection;

    $(".main-nav-btn").on("click", function () {
        switchMainSection($(this).data("section"));
    });

    $(document).on("click", ".code-copy-btn", function (event) {
        event.stopPropagation();
        const $btn = $(this);
        const targetId = $btn.data("copy-target");
        const $codeEl = targetId
            ? $("#" + targetId)
            : $btn.closest(".code-block-wrap").find("code").first();
        const text = $codeEl.text();
        if (!text) return;

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
                $btn.addClass("copied").text("Скопійовано");
                setTimeout(function () {
                    $btn.removeClass("copied").text("Копіювати");
                }, 1400);
            }).catch(function () {});
        }
    });

    $(".modal-overlay").on("click", function (event) {
        if (event.target === this) {
            $(this).fadeOut(180);
        }
    });

    syncTheme();
    window.CodeTrainerAnalytics.initUI();
});
