$(document).ready(function () {
    let selectedLang = "all";
    let allCards = [];
    let deckQueue = [];
    let repeatMap = new Map();
    let totalSessionCards = 0;
    let knownCount = 0;
    let repeatCount = 0;
    let isFlipped = false;
    let hasRevealed = false;
    let isLoaded = false;

    function shuffleList(items) {
        const arr = [...items];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    async function ensureCardsLoaded() {
        if (isLoaded) return;
        try {
            const allData = await window.CodeDataStore.getAllLanguagesData();
            const collected = [];
            window.CODE_LANGUAGE_ORDER.forEach(langId => {
                const langData = allData[langId];
                const langMeta = window.CODE_LANGUAGES[langId];
                if (langData && Array.isArray(langData.flashcards)) {
                    langData.flashcards.forEach(card => {
                        collected.push({
                            ...card,
                            langId: langId,
                            langName: langMeta.name,
                            langExt: langMeta.ext
                        });
                    });
                }
            });
            allCards = collected;
            isLoaded = true;
            $("#total-cards-count").text(allCards.length);
        } catch (error) {
            const corsHint = window.location.protocol === "file:"
                ? " Відкрийте сайт через GitHub Pages або Live Server."
                : "";
            $("#flashcard-title").text("Не вдалося завантажити картки");
            $("#flashcard-error").text(error.message + corsHint);
        }
    }

    function startSession() {
        const filtered = selectedLang === "all"
            ? allCards
            : allCards.filter(card => card.langId === selectedLang);

        if (filtered.length === 0) {
            $("#flashcard-title").text("Для цієї мови ще немає карток");
            $("#flashcard-code-wrap").addClass("hidden");
            $("#flashcard-note").addClass("hidden");
            $("#flashcard-actions").addClass("hidden");
            $("#flashcard-counter").text("Вивчено: 0/0");
            return;
        }

        deckQueue = shuffleList(filtered);
        totalSessionCards = deckQueue.length;
        knownCount = 0;
        repeatCount = 0;
        repeatMap = new Map();

        $("#flashcard-known-count").text(0);
        $("#flashcard-repeat-count").text(0);
        $("#flashcard-result-modal").fadeOut(180);
        renderCurrentCard();
    }

    function setSideBadge(isGood) {
        const $badge = $("#flashcard-side-badge");
        $badge.empty().removeClass("good bad");
        if (isGood) {
            $badge.addClass("good").append(window.CodeIcons.check).append($("<span>").text("Ідіоматичне рішення"));
        } else {
            $badge.addClass("bad").append(window.CodeIcons.cross).append($("<span>").text("Питання / Антипатерн"));
        }
    }

    function renderCurrentCard() {
        $("#flashcard-error").text("");
        $("#flashcard-box").removeClass("card-flipped");
        isFlipped = false;
        hasRevealed = false;

        if (deckQueue.length === 0) {
            showSessionResults();
            return;
        }

        const card = deckQueue[0];
        $("#flashcard-lang-badge").text(card.langName + (card.topic ? " · " + card.topic : ""));
        setSideBadge(false);
        $("#flashcard-title").text(card.frontTitle);

        if (card.frontCode) {
            $("#flashcard-code-filename").text(card.langExt || "snippet");
            $("#flashcard-code-wrap").removeClass("hidden");
            window.CodeHighlighter.renderCode($("#flashcard-code"), card.frontCode, card.langId);
        } else {
            $("#flashcard-code-wrap").addClass("hidden");
        }

        $("#flashcard-note").text("").addClass("hidden");
        $("#flashcard-hint").text("Натисніть на картку, щоб побачити ідіоматичне рішення");
        $("#flashcard-counter").text(`Вивчено: ${knownCount} / ${totalSessionCards} · залишилось ${deckQueue.length}`);
        $("#flashcard-actions").addClass("hidden");
    }

    function toggleCard() {
        if (deckQueue.length === 0) return;

        const card = deckQueue[0];
        isFlipped = !isFlipped;

        if (isFlipped) {
            hasRevealed = true;
            $("#flashcard-box").addClass("card-flipped");
            setSideBadge(true);
            $("#flashcard-title").text(card.backTitle);

            if (card.backCode) {
                $("#flashcard-code-filename").text(card.langExt || "snippet");
                $("#flashcard-code-wrap").removeClass("hidden");
                window.CodeHighlighter.renderCode($("#flashcard-code"), card.backCode, card.langId);
            } else {
                $("#flashcard-code-wrap").addClass("hidden");
            }

            if (card.explanation) {
                $("#flashcard-note").text(card.explanation).removeClass("hidden");
            } else {
                $("#flashcard-note").addClass("hidden");
            }

            $("#flashcard-hint").text("Натисніть ще раз, щоб повернутися до питання");
            $("#flashcard-actions").removeClass("hidden");
        } else {
            $("#flashcard-box").removeClass("card-flipped");
            setSideBadge(false);
            $("#flashcard-title").text(card.frontTitle);

            if (card.frontCode) {
                $("#flashcard-code-filename").text(card.langExt || "snippet");
                $("#flashcard-code-wrap").removeClass("hidden");
                window.CodeHighlighter.renderCode($("#flashcard-code"), card.frontCode, card.langId);
            } else {
                $("#flashcard-code-wrap").addClass("hidden");
            }

            $("#flashcard-note").addClass("hidden");
            $("#flashcard-hint").text("Натисніть на картку, щоб побачити ідіоматичне рішення");
        }
    }

    function showSessionResults() {
        $("#flash-modal-score").text(`Вивчено ${totalSessionCards} карток (повторень: ${repeatCount})`);

        if (repeatCount === 0) {
            $("#flash-modal-level").text("Ідеально! Усі правила з першого разу").css("color", "var(--ok)");
        } else if (repeatCount <= 4) {
            $("#flash-modal-level").text("Чудовий результат!").css("color", "var(--accent)");
        } else {
            $("#flash-modal-level").text("Сесію завершено — варто закріпити слабкі місця").css("color", "var(--warn)");
        }

        const $list = $("#flash-mistakes-list");
        const $wrapper = $("#flash-mistakes-wrapper");
        $list.empty();
        $("#flashcard-result-modal .no-mistakes").remove();

        if (repeatMap.size > 0) {
            repeatMap.forEach(item => {
                const $row = $("<div>").addClass("mistake-item");
                $row.append($("<span>").addClass("mistake-ua").text(`[${item.langName}] ${item.frontTitle}`));
                $row.append($("<span>").addClass("mistake-repeat").text(`Повторень: ${item.count}`));
                $row.append($("<span>").addClass("mistake-correct").text("→ " + item.backTitle));
                $list.append($row);
            });
            $wrapper.show();
        } else {
            $wrapper.hide();
            $("<div class='no-mistakes'>Жодного повторення! Відмінне володіння стилем.</div>").insertBefore("#flash-modal-restart-btn");
        }

        $("#flashcard-result-modal").css("display", "flex").hide().fadeIn(220);
    }

    function renderCardsIndex(filterText) {
        const $list = $("#cards-index-list");
        $list.empty();
        const query = String(filterText || "").trim().toLowerCase();

        allCards.forEach(card => {
            const haystack = [card.langName, card.topic, card.frontTitle, card.backTitle, card.backCode, card.explanation].join(" ").toLowerCase();
            if (!query || haystack.includes(query)) {
                const $row = $("<div>").addClass("index-card-row");
                const $head = $("<div>").addClass("index-card-head");
                $head.append($("<span>").addClass("index-card-title").text(card.frontTitle));
                $head.append($("<span>").addClass("meta-pill").text(card.langName));
                $row.append($head);
                $row.append($("<div>").addClass("index-card-answer").text(card.backCode || card.backTitle));
                if (card.explanation) {
                    $row.append($("<div>").addClass("index-card-exp").text(card.explanation));
                }
                $list.append($row);
            }
        });
    }

    $("#flashcard-box").on("click", function () {
        toggleCard();
    });

    $("#know-card-btn").on("click", function () {
        if (!hasRevealed || deckQueue.length === 0) return;
        const card = deckQueue.shift();
        knownCount++;
        $("#flashcard-known-count").text(knownCount);
        window.CodeTrainerAnalytics.recordAnswer({ lang: card.langId, isCorrect: true });
        renderCurrentCard();
    });

    $("#repeat-card-btn").on("click", function () {
        if (!hasRevealed || deckQueue.length === 0) return;
        const card = deckQueue.shift();
        deckQueue.push(card);
        repeatCount++;
        $("#flashcard-repeat-count").text(repeatCount);
        window.CodeTrainerAnalytics.recordAnswer({ lang: card.langId, isCorrect: false });

        const existing = repeatMap.get(card.id);
        if (existing) {
            existing.count++;
        } else {
            repeatMap.set(card.id, {
                langName: card.langName,
                frontTitle: card.frontTitle,
                backTitle: card.backTitle,
                count: 1
            });
        }

        renderCurrentCard();
        if (deckQueue.length === 1) {
            $("#flashcard-error").text("Остання картка в черзі — спробуйте пригадати ще раз");
        }
    });

    $(".flash-lang-btn").on("click", async function () {
        selectedLang = $(this).data("flash-lang");
        $(".flash-lang-btn").removeClass("active");
        $(this).addClass("active");
        await ensureCardsLoaded();
        startSession();
    });

    $("#restart-flashcards-btn, #flash-modal-restart-btn").on("click", async function () {
        await ensureCardsLoaded();
        startSession();
    });

    $("#flash-modal-close-btn").on("click", function () {
        $("#flashcard-result-modal").fadeOut(180);
    });

    $("#open-cards-index-btn").on("click", async function () {
        await ensureCardsLoaded();
        $("#cards-index-search").val("");
        renderCardsIndex("");
        $("#cards-index-modal").css("display", "flex").hide().fadeIn(180);
    });

    $("#close-cards-index-btn").on("click", function () {
        $("#cards-index-modal").fadeOut(180);
    });

    $("#cards-index-search").on("input", function () {
        renderCardsIndex($(this).val());
    });

    $(document).on("mainSectionChanged", async function (event, sectionName) {
        if (sectionName === "flashcards") {
            await ensureCardsLoaded();
            if (deckQueue.length === 0 && knownCount === 0) {
                startSession();
            }
        }
    });
});
