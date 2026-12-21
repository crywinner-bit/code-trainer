$(document).ready(function () {
    let activeTheoryLang = "cpp";
    let loadedTheoryData = null;

    function extractYouTubeId(url) {
        const match = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
        return match ? match[1] : null;
    }

    function getResourceIconSvg(type) {
        if (type === "pdf") return window.CodeIcons.pdf;
        if (type === "book") return window.CodeIcons.book;
        if (type === "video") return window.CodeIcons.video;
        if (type === "slides") return window.CodeIcons.slides;
        return window.CodeIcons.doc;
    }

    function buildResourceChip(res) {
        const ytId = res.type === "video" ? extractYouTubeId(res.url) : null;
        if (ytId) {
            const $wrap = $("<div>").addClass("video-resource-wrap");
            const $row = $("<div>").addClass("resource-chip-group");
            const $toggleBtn = $("<button>")
                .attr("type", "button")
                .addClass("resource-chip video-chip")
                .append(window.CodeIcons.video)
                .append($("<span>").text(res.title));
            const $extLink = $("<a>")
                .addClass("resource-ext-btn")
                .attr({ href: res.url, target: "_blank", rel: "noopener noreferrer", title: "Відкрити на YouTube" })
                .text("↗");
            const $playerBox = $("<div>").addClass("video-embed-box hidden");

            $toggleBtn.on("click", function () {
                if ($playerBox.is(":empty")) {
                    const $iframe = $("<iframe>").attr({
                        src: "https://www.youtube.com/embed/" + ytId,
                        title: res.title,
                        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
                        allowfullscreen: true
                    });
                    $playerBox.append($iframe);
                }
                $playerBox.toggleClass("hidden");
            });

            $row.append($toggleBtn, $extLink);
            $wrap.append($row, $playerBox);
            return $wrap;
        }

        return $("<a>")
            .addClass("resource-chip" + (res.type === "pdf" ? " pdf-chip" : ""))
            .attr({ href: res.url, target: "_blank", rel: "noopener noreferrer" })
            .append(getResourceIconSvg(res.type))
            .append($("<span>").text(res.title));
    }

    function buildResourcesBlock(resources, headingText) {
        const $box = $("<div>").addClass("resources-box");
        if (headingText) {
            $box.append($("<div>").addClass("resources-title").text(headingText));
        }
        const $list = $("<div>").addClass("resources-list");
        resources.forEach(res => {
            if (res && res.url && res.title) {
                $list.append(buildResourceChip(res));
            }
        });
        $box.append($list);
        return $box;
    }

    function buildCodeBlock(codeText, langId, filenameLabel) {
        const $wrap = $("<div>").addClass("code-block-wrap");
        const $header = $("<div>").addClass("code-block-header");
        $header.append($("<span>").addClass("code-filename").text(filenameLabel));
        $header.append($("<button>").attr({ type: "button", title: "Скопіювати код" }).addClass("code-copy-btn").text("Копіювати"));
        const $pre = $("<pre>");
        const $code = $("<code>");
        $pre.append($code);
        $wrap.append($header, $pre);
        window.CodeHighlighter.renderCode($code, codeText, langId);
        return $wrap;
    }

    function renderTheoryTopics(filterText) {
        const $container = $("#theory-content");
        $container.empty();

        if (!loadedTheoryData) return;

        const langMeta = window.CODE_LANGUAGES[activeTheoryLang];
        const fileExt = langMeta ? langMeta.ext : "snippet.txt";
        const query = String(filterText || "").trim().toLowerCase();
        $container.append($("<div>").addClass("theory-summary").text(loadedTheoryData.guidelineSummary));

        if (!query && Array.isArray(loadedTheoryData.resources) && loadedTheoryData.resources.length > 0) {
            $container.append(buildResourcesBlock(loadedTheoryData.resources, "Підручники, документація та PDF-конспект"));
        }

        const topics = Array.isArray(loadedTheoryData.topics) ? loadedTheoryData.topics : [];
        const matched = topics.filter(topic => {
            if (!query) return true;
            const haystack = [
                topic.title,
                topic.summary,
                topic.badCode,
                topic.goodCode,
                ...(topic.traps || [])
            ].join(" ").toLowerCase();
            return haystack.includes(query);
        });

        if (matched.length === 0) {
            $container.append($("<div>").addClass("theory-summary").text("За вашим запитом тем не знайдено."));
            return;
        }

        matched.forEach((topic, idx) => {
            const $card = $("<div>").addClass("theory-topic-card" + (idx === 0 ? " open" : ""));

            const $header = $("<button>").attr("type", "button").addClass("theory-topic-header");
            $header.append($("<span>").addClass("theory-topic-title").text(topic.title));
            $header.append($("<span>").addClass("theory-topic-chevron").html(window.CodeIcons.chevron));
            $header.on("click", function () {
                $card.toggleClass("open");
            });

            const $body = $("<div>").addClass("theory-topic-body");
            $body.append($("<p>").addClass("theory-rule-text").text(topic.summary));

            if (topic.badCode || topic.goodCode) {
                const $grid = $("<div>").addClass("compare-grid");

                if (topic.badCode) {
                    const $badBox = $("<div>").addClass("compare-box");
                    $badBox.append($("<span>").addClass("compare-label bad").append(window.CodeIcons.cross).append($("<span>").text("Погано")));
                    $badBox.append(buildCodeBlock(topic.badCode, activeTheoryLang, fileExt));
                    $grid.append($badBox);
                }

                if (topic.goodCode) {
                    const $goodBox = $("<div>").addClass("compare-box");
                    $goodBox.append($("<span>").addClass("compare-label good").append(window.CodeIcons.check).append($("<span>").text("Добре")));
                    $goodBox.append(buildCodeBlock(topic.goodCode, activeTheoryLang, fileExt));
                    $grid.append($goodBox);
                }

                $body.append($grid);
            }

            if (Array.isArray(topic.traps) && topic.traps.length > 0) {
                const $traps = $("<div>").addClass("traps-box");
                $traps.append($("<strong>").text("Типові пастки та акценти"));
                const $ul = $("<ul>");
                topic.traps.forEach(trap => {
                    $ul.append($("<li>").text(trap));
                });
                $traps.append($ul);
                $body.append($traps);
            }

            if (Array.isArray(topic.resources) && topic.resources.length > 0) {
                $body.append(buildResourcesBlock(topic.resources, "Матеріали до теми"));
            }

            const $actions = $("<div>").addClass("theory-card-actions");
            const $practiceBtn = $("<button>")
                .attr("type", "button")
                .addClass("primary-btn")
                .text("Потренувати цю тему →")
                .on("click", function () {
                    window.switchCodeSection(activeTheoryLang, { topicId: topic.id, autoGenerate: true });
                });
            $actions.append($practiceBtn);
            $body.append($actions);

            $card.append($header, $body);
            $container.append($card);
        });
    }

    async function loadTheoryTab(langId) {
        activeTheoryLang = langId;
        const $container = $("#theory-content");
        $container.html('<div class="theory-summary">Завантаження конспекту...</div>');

        try {
            loadedTheoryData = await window.CodeDataStore.getLanguageData(langId);
            renderTheoryTopics($("#theory-search-input").val());
        } catch (error) {
            const corsHint = window.location.protocol === "file:"
                ? " (Відкрийте сайт через GitHub Pages або VS Code Live Server, оскільки браузер блокує fetch через file://)"
                : "";
            $container.html('<div class="theory-summary">' + error.message + corsHint + '</div>');
        }
    }

    $(".theory-tab-btn").on("click", function () {
        const selected = $(this).data("theory");
        $(".theory-tab-btn").removeClass("active");
        $(this).addClass("active");
        $("#theory-search-input").val("");
        loadTheoryTab(selected);
    });

    $("#theory-search-input").on("input", function () {
        renderTheoryTopics($(this).val());
    });

    $(document).on("mainSectionChanged", function (event, sectionName) {
        if (sectionName === "theory" && !loadedTheoryData) {
            loadTheoryTab(activeTheoryLang);
        }
    });
});
