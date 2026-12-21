const API_HOST = "generativelanguage" + ".googleapis.com";
const STORAGE_API_KEY = "codeTrainerGeminiKey";
const STORAGE_MODEL_KEY = "codeTrainerGeminiModel";
const STORAGE_MODELS_CACHE_KEY = "codeTrainerGeminiModelsCache";
const STORAGE_SEEN_KEY = "codeTrainerSeenTasks";
const STORAGE_DEEP_KEY = "codeTrainerDeepThinking";
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const TASK_BATCH_SIZE = 6;
const REQUEST_BATCH_SIZE = 7;
const MAX_SEEN_HISTORY = 250;

const DEPRECATED_MODELS = new Set([
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-1.5-flash",
    "gemini-1.5-pro"
]);

const FALLBACK_MODELS = [
    { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (рекомендовано)" },
    { id: "gemini-3.8-flash", label: "gemini-3.8-flash" },
    { id: "gemini-4-hydrogen", label: "gemini-4-hydrogen" }
];

const CONTEXT_DOMAINS = [
    "game loop physics", "HTTP API client", "telemetry logger", "task scheduler",
    "inventory manager", "graph pathfinding", "file parser", "cache with TTL",
    "order pricing engine", "sensor data stream", "plugin registry", "worker pool"
];

const TASK_LIST_SCHEMA = {
    type: "ARRAY",
    items: {
        type: "OBJECT",
        properties: {
            prompt: { type: "STRING" },
            code: { type: "STRING" },
            answer: { type: "STRING" },
            options: {
                type: "ARRAY",
                items: { type: "STRING" }
            },
            tag: { type: "STRING" },
            explanation: { type: "STRING" },
            fixedCode: { type: "STRING" }
        },
        required: ["prompt", "code", "answer", "options", "tag", "explanation", "fixedCode"]
    }
};

const AI_GRADE_SCHEMA = {
    type: "OBJECT",
    properties: {
        score: { type: "INTEGER" },
        feedback: { type: "STRING" }
    },
    required: ["score", "feedback"]
};

$(document).ready(function () {
    let activeLang = "cpp";
    let activeLangData = null;
    let practiceMode = "reading";
    let syntaxInputMode = "choice";
    let questions = [];
    let currentIndex = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let questionStates = [];
    let userAnswers = [];
    let explainRevealed = [];
    let explainAiGrades = [];
    let isLoading = false;

    function getApiKey() {
        return (localStorage.getItem(STORAGE_API_KEY) || "").trim();
    }

    function getSelectedModel() {
        const saved = localStorage.getItem(STORAGE_MODEL_KEY);
        if (!saved || DEPRECATED_MODELS.has(saved.toLowerCase())) {
            localStorage.setItem(STORAGE_MODEL_KEY, DEFAULT_MODEL);
            return DEFAULT_MODEL;
        }
        return saved;
    }

    function isDeepThinkingEnabled() {
        return localStorage.getItem(STORAGE_DEEP_KEY) === "1";
    }

    function getThinkingLevelForModel(modelName) {
        const lowerName = String(modelName || "").toLowerCase();
        if (isDeepThinkingEnabled() || /(neon|argon|carbon|pro)/.test(lowerName)) {
            return "low";
        }
        return "minimal";
    }

    function buildGenerationConfig(thinkingLevel, responseSchema) {
        const config = {
            temperature: 0.6,
            responseMimeType: "application/json"
        };
        if (responseSchema) {
            config.responseSchema = responseSchema;
        }
        if (thinkingLevel) {
            config.thinkingConfig = {
                thinkingLevel: thinkingLevel
            };
        }
        return config;
    }

    function renderUsageStats(usageMetadata, modelName, appliedThinkingLevel) {
        if (!usageMetadata) {
            $("#practice-usage-bar").addClass("hidden");
            return;
        }

        const inputTokens = Number(usageMetadata.promptTokenCount || 0);
        const outputTokens = Number(usageMetadata.candidatesTokenCount || 0);
        const thinkingTokens = Number(usageMetadata.thoughtsTokenCount || 0);
        const totalTokens = Number(usageMetadata.totalTokenCount || (inputTokens + outputTokens + thinkingTokens));
        const modeSuffix = appliedThinkingLevel ? " (" + appliedThinkingLevel + ")" : "";

        $("#usage-model-name").text(modelName + modeSuffix);
        $("#usage-total-tokens").text("Разом: " + totalTokens.toLocaleString("uk-UA") + " токенів");
        $("#usage-input-tokens").text(inputTokens.toLocaleString("uk-UA"));
        $("#usage-output-tokens").text(outputTokens.toLocaleString("uk-UA"));
        $("#usage-thinking-tokens").text(thinkingTokens.toLocaleString("uk-UA"));
        $("#practice-usage-bar").removeClass("hidden");
    }

    function getCachedModels() {
        try {
            const raw = localStorage.getItem(STORAGE_MODELS_CACHE_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed;
            }
        } catch (error) {
            return FALLBACK_MODELS;
        }
        return FALLBACK_MODELS;
    }

    function isSupportedTextModel(model) {
        if (!model || !model.name || !Array.isArray(model.supportedGenerationMethods)) {
            return false;
        }
        if (!model.supportedGenerationMethods.includes("generateContent")) {
            return false;
        }

        const modelId = model.name.replace(/^models\//, "");
        const lowerId = modelId.toLowerCase();

        if (!lowerId.startsWith("gemini-")) return false;
        if (DEPRECATED_MODELS.has(lowerId)) return false;
        if (/gemini-(1\.|2\.0|2\.5)/.test(lowerId)) return false;
        if (/(embedding|imagen|veo|tts|audio|image|vision|robotics|computer-use|deep-research|live|aqa|carbon|ultra)/.test(lowerId)) {
            return false;
        }

        return true;
    }

    function getModelPriority(modelId) {
        const lowerId = modelId.toLowerCase();
        if (lowerId === DEFAULT_MODEL) return 0;
        if (lowerId.includes("flash-lite")) return 1;
        if (lowerId.includes("flash")) return 2;
        if (lowerId.includes("hydrogen")) return 3;
        return 4;
    }

    function populateModelSelect(modelList, preferredId) {
        const $select = $("#model-select");
        const targetId = preferredId || getSelectedModel();
        $select.empty();

        modelList.forEach(item => {
            $select.append($("<option>").val(item.id).text(item.label));
        });

        const hasTarget = modelList.some(item => item.id === targetId);
        if (hasTarget) {
            $select.val(targetId);
        } else if (modelList.length > 0) {
            $select.val(modelList[0].id);
        }
    }

    async function loadAvailableModels(isSilent) {
        const enteredKey = ($("#api-key-input").val() || "").trim() || getApiKey();
        if (!enteredKey) {
            if (!isSilent) {
                $("#settings-status").text("Спочатку введіть API-ключ");
            }
            return;
        }

        const $refreshBtn = $("#refresh-models-btn");
        $refreshBtn.prop("disabled", true).text("Оновлення...");

        try {
            const modelsEndpoint = ["https:", "", API_HOST, "v1beta", "models"].join("/") + "?pageSize=100";
            const response = await fetch(modelsEndpoint, {
                method: "GET",
                headers: { "x-goog-api-key": enteredKey }
            });

            const payload = JSON.parse(await response.text());
            if (!response.ok) {
                const msg = payload && payload.error && payload.error.message
                    ? payload.error.message
                    : "Помилка завантаження моделей (" + response.status + ")";
                throw new Error(msg);
            }

            const filtered = (Array.isArray(payload.models) ? payload.models : [])
                .filter(isSupportedTextModel)
                .map(model => {
                    const id = model.name.replace(/^models\//, "");
                    const label = id === DEFAULT_MODEL ? id + " (рекомендовано)" : id;
                    return { id: id, label: label };
                })
                .sort((a, b) => {
                    const diff = getModelPriority(a.id) - getModelPriority(b.id);
                    return diff !== 0 ? diff : a.id.localeCompare(b.id);
                });

            if (filtered.length === 0) {
                populateModelSelect(FALLBACK_MODELS, getSelectedModel());
                if (!isSilent) {
                    $("#settings-status").text("Актуальні моделі не знайдені, показано базовий список");
                }
                return;
            }

            localStorage.setItem(STORAGE_MODELS_CACHE_KEY, JSON.stringify(filtered));
            populateModelSelect(filtered, $("#model-select").val() || getSelectedModel());
            if (!isSilent) {
                $("#settings-status").text("Знайдено доступних моделей: " + filtered.length);
            }
        } catch (error) {
            if (!isSilent) {
                $("#settings-status").text("Не вдалося оновити список: " + error.message);
            }
        } finally {
            $refreshBtn.prop("disabled", false).text("Оновити з API");
        }
    }

    function getSeenTasks() {
        try {
            const raw = localStorage.getItem(STORAGE_SEEN_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (error) {
            return [];
        }
    }

    function saveSeenTasks(list) {
        const trimmed = list.slice(-MAX_SEEN_HISTORY);
        localStorage.setItem(STORAGE_SEEN_KEY, JSON.stringify(trimmed));
        $("#seen-tasks-count").text(trimmed.length);
    }

    function normalizeSignature(text) {
        return String(text || "")
            .toLowerCase()
            .replace(/[^a-zа-яіїєґ0-9\s]/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 120);
    }

    function normalizeCodeAnswer(text, langId, expectedReference) {
        let value = String(text || "").replace(/\r\n/g, "\n").trim();

        if (langId === "python") {
            value = value
                .split("\n")
                .map(line => line.replace(/\s+$/g, ""))
                .join("\n");
        } else {
            value = value.replace(/[ \t]+/g, " ").replace(/\s*,\s*/g, ", ");
        }

        if (expectedReference !== undefined) {
            const expectedClean = String(expectedReference || "").trim();
            if (!expectedClean.endsWith(";") && value.endsWith(";")) {
                value = value.slice(0, -1).trim();
            }
        }

        return value;
    }

    function shuffleList(items) {
        const arr = [...items];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    function updateApiVisibility() {
        const hasKey = Boolean(getApiKey());
        $("#practice-api-notice").toggleClass("hidden", hasKey);
        $("#practice-workspace").toggleClass("hidden", !hasKey);
    }

    async function loadLanguageTopics(langId, preferredTopicId) {
        const langMeta = window.CODE_LANGUAGES[langId];
        $("#practice-section-title").text(langMeta ? langMeta.title : langId);

        const $select = $("#practice-topic-select");
        $select.empty();

        try {
            activeLangData = await window.CodeDataStore.getLanguageData(langId);
            $select.append($("<option>").val("all").text("Усі теми " + langMeta.name + " (Мікс)"));

            const topics = Array.isArray(activeLangData.topics) ? activeLangData.topics : [];
            topics.forEach(topic => {
                $select.append($("<option>").val(topic.id).text(topic.title));
            });

            if (preferredTopicId && topics.some(t => t.id === preferredTopicId)) {
                $select.val(preferredTopicId);
            } else {
                $select.val("all");
            }
        } catch (error) {
            activeLangData = null;
            $select.append($("<option>").val("all").text("Усі теми " + (langMeta ? langMeta.name : langId)));
            $("#practice-error").text(error.message);
        }
    }

    function getSelectedTopicObject() {
        const topicId = $("#practice-topic-select").val();
        if (!activeLangData || !Array.isArray(activeLangData.topics) || topicId === "all") {
            return null;
        }
        return activeLangData.topics.find(t => t.id === topicId) || null;
    }

    function buildPrompt(langId, mode, topicObj, seenList) {
        const langMeta = window.CODE_LANGUAGES[langId];
        const domains = shuffleList(CONTEXT_DOMAINS).slice(0, 4).join(", ");
        const styleStandard = activeLangData && activeLangData.styleStandard
            ? activeLangData.styleStandard
            : "modern idiomatic best practices";

        let topicContext = "Cover a balanced mix of core syntax, idioms, edge cases, and clean code for " + langMeta.name + ".";
        if (topicObj) {
            topicContext = [
                "Focus strictly on the topic: " + topicObj.title + ".",
                "Lecture notes to ground questions in (RAG context):",
                topicObj.promptNotes || topicObj.summary
            ].join("\n");
        } else if (activeLangData && Array.isArray(activeLangData.topics)) {
            const names = activeLangData.topics.map(t => t.title).join("; ");
            topicContext = "Cover a balanced mix across these course topics: " + names + ".";
        }

        const avoidList = seenList.slice(-30);
        const avoidText = avoidList.length > 0
            ? "Do NOT repeat any of these previously used task prompts:\n- " + avoidList.join("\n- ")
            : "Make every snippet completely original and self-contained.";

        let modeRules = [];
        if (mode === "reading") {
            modeRules = [
                "Mode: CODE READING (output, behavior, compiler error, or memory/runtime bug).",
                "1. 'prompt': clear question in Ukrainian (e.g. 'Що виведе цей код?', 'Чому код не скомпілюється?', 'Що відбудеться під час виконання?').",
                "2. 'code': concise 5-14 line " + langMeta.name + " snippet with clean formatting and NO comments giving away the answer.",
                "3. 'answer': the exact single correct answer (output, behavior, or compiler error description in concise Ukrainian/code).",
                "4. 'options': array of exactly 4 distinct plausible options including the exact 'answer'.",
                "5. 'tag': short English technical concept tag (e.g. 'Move Semantics', 'Deferred Execution', 'Borrow Checker').",
                "6. 'explanation': crisp 2-3 sentence Ukrainian explanation of WHY this happens under the hood.",
                "7. 'fixedCode': optional short corrected " + langMeta.name + " snippet if the original has a bug, otherwise empty string ''."
            ];
        } else if (mode === "review") {
            modeRules = [
                "Mode: GOOD STYLE & CODE REVIEW (spotting anti-patterns and choosing idiomatic refactoring).",
                "Follow standard: " + styleStandard + ".",
                "1. 'prompt': clear Ukrainian code-review question (e.g. 'Який головний недолік цього коду?', 'Як переписати цей фрагмент ідіоматично?').",
                "2. 'code': concise 4-12 line working-but-flawed or non-idiomatic " + langMeta.name + " snippet.",
                "3. 'answer': the single best idiomatic fix or precise diagnosis of the anti-pattern.",
                "4. 'options': array of exactly 4 distinct options (either 4 concise code alternatives or 4 diagnoses) including the exact 'answer'.",
                "5. 'tag': short English best-practice tag (e.g. 'RAII', 'PEP 8', 'Clippy', 'IDisposable').",
                "6. 'explanation': crisp 2-3 sentence Ukrainian explanation of why the idiomatic version is safer, faster, or cleaner.",
                "7. 'fixedCode': short clean refactored " + langMeta.name + " snippet showing the idiomatic version."
            ];
        } else if (mode === "syntax") {
            modeRules = [
                "Mode: SYNTAX FILL-IN-THE-BLANK.",
                "1. 'prompt': brief Ukrainian instruction specifying what should go into ___ (without revealing the exact syntax).",
                "2. 'code': concise 3-10 line " + langMeta.name + " snippet containing exactly ONE blank written as ___.",
                "3. 'answer': the exact single shortest idiomatic " + langMeta.name + " token/expression that replaces ___ (do NOT include a trailing semicolon if ';' already follows ___).",
                "4. 'options': array of exactly 4 distinct " + langMeta.name + " code choices including the exact 'answer' and 3 realistic syntax distractors.",
                "5. 'tag': short English syntax feature name.",
                "6. 'explanation': crisp 1-2 sentence Ukrainian explanation of the syntax rule.",
                "7. 'fixedCode': empty string ''."
            ];
        } else {
            modeRules = [
                "Mode: EXPLAIN THE CODE (conceptual understanding & self-check).",
                "1. 'prompt': clear Ukrainian question asking the student to explain what the code does, why a specific mechanism is used, or what subtle edge case exists.",
                "2. 'code': concise 5-14 line " + langMeta.name + " snippet demonstrating an important language mechanism or subtle pitfall.",
                "3. 'answer': concise, structured Ukrainian reference answer (2-4 sentences covering the key points a senior developer expects to hear).",
                "4. 'options': empty array [].",
                "5. 'tag': short English concept tag.",
                "6. 'explanation': additional nuance or best-practice tip in Ukrainian (1-2 sentences).",
                "7. 'fixedCode': optional improved " + langMeta.name + " snippet if relevant, otherwise empty string ''."
            ];
        }

        return [
            "You are a senior " + langMeta.name + " software engineer and computer science mentor teaching a Ukrainian-speaking student.",
            "Generate exactly " + REQUEST_BATCH_SIZE + " unique programming tasks.",
            "Style guideline reference: " + styleStandard + ".",
            topicContext,
            "Use realistic mini-examples from domains like: " + domains + ".",
            "Double-check that every code snippet and every 'answer' is 100% technically accurate according to the official " + langMeta.name + " specification.",
            "Requirements for every JSON object:",
            ...modeRules,
            avoidText,
            "Return ONLY a valid JSON array of " + REQUEST_BATCH_SIZE + " objects with keys: prompt, code, answer, options, tag, explanation, fixedCode."
        ].join("\n");
    }

    function parseGeminiJson(rawText) {
        const cleaned = String(rawText || "")
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/\s*```$/i, "")
            .trim();

        try {
            return JSON.parse(cleaned);
        } catch (error) {
            const arrStart = cleaned.indexOf("[");
            const arrEnd = cleaned.lastIndexOf("]");
            if (arrStart !== -1 && arrEnd > arrStart) {
                return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
            }
            const objStart = cleaned.indexOf("{");
            const objEnd = cleaned.lastIndexOf("}");
            if (objStart !== -1 && objEnd > objStart) {
                return JSON.parse(cleaned.slice(objStart, objEnd + 1));
            }
            throw error;
        }
    }

    async function sendGenerateRequest(endpoint, apiKey, promptText, thinkingLevel, responseSchema) {
        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey
            },
            body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: promptText }] }],
                generationConfig: buildGenerationConfig(thinkingLevel, responseSchema)
            })
        });

        const rawResponseText = await response.text();
        let payload = null;
        try {
            payload = JSON.parse(rawResponseText);
        } catch (parseError) {
            throw new Error("HTTP " + response.status + ": отримано некоректну відповідь замість JSON");
        }

        return { response: response, payload: payload };
    }

    async function callGeminiWithFallback(promptText, responseSchema) {
        const apiKey = getApiKey();
        const modelName = getSelectedModel();
        const endpoint = ["https:", "", API_HOST, "v1beta", "models", encodeURIComponent(modelName) + ":generateContent"].join("/");

        let appliedThinkingLevel = getThinkingLevelForModel(modelName);
        let appliedSchema = responseSchema || null;
        let result = await sendGenerateRequest(endpoint, apiKey, promptText, appliedThinkingLevel, appliedSchema);

        if (!result.response.ok && result.response.status === 400) {
            const errMsg = result.payload && result.payload.error && result.payload.error.message
                ? result.payload.error.message.toLowerCase()
                : "";

            if (errMsg.includes("schema") && appliedSchema) {
                appliedSchema = null;
                result = await sendGenerateRequest(endpoint, apiKey, promptText, appliedThinkingLevel, null);
            }

            const errMsgAfterSchema = result.payload && result.payload.error && result.payload.error.message
                ? result.payload.error.message.toLowerCase()
                : "";

            if (!result.response.ok && result.response.status === 400 && errMsgAfterSchema.includes("thinking")) {
                if (appliedThinkingLevel === "minimal") {
                    appliedThinkingLevel = "low";
                    result = await sendGenerateRequest(endpoint, apiKey, promptText, appliedThinkingLevel, appliedSchema);
                }
                if (!result.response.ok && result.response.status === 400) {
                    appliedThinkingLevel = null;
                    result = await sendGenerateRequest(endpoint, apiKey, promptText, null, appliedSchema);
                }
            }
        }

        if (!result.response.ok) {
            const apiMessage = result.payload && result.payload.error && result.payload.error.message
                ? result.payload.error.message
                : "Помилка запиту до Gemini API (" + result.response.status + ")";
            throw new Error(apiMessage);
        }

        renderUsageStats(result.payload.usageMetadata, modelName, appliedThinkingLevel);

        const textPart = result.payload &&
            result.payload.candidates &&
            result.payload.candidates[0] &&
            result.payload.candidates[0].content &&
            result.payload.candidates[0].content.parts &&
            result.payload.candidates[0].content.parts[0] &&
            result.payload.candidates[0].content.parts[0].text;

        if (!textPart) {
            throw new Error("Порожня відповідь від Gemini API");
        }

        return textPart;
    }

    async function fetchParsedTasks(promptText) {
        let lastError = null;
        for (let attempt = 0; attempt < 2; attempt++) {
            const rawText = await callGeminiWithFallback(promptText, TASK_LIST_SCHEMA);
            try {
                const parsed = parseGeminiJson(rawText);
                if (Array.isArray(parsed)) {
                    return parsed;
                }
                lastError = new Error("Очікувався JSON-масив задач від Gemini");
            } catch (error) {
                lastError = error;
            }
        }
        throw lastError || new Error("Не вдалося розібрати JSON-відповідь від Gemini");
    }

    async function fetchPracticeBatch() {
        if (!getApiKey()) {
            updateApiVisibility();
            return;
        }
        if (isLoading) return;
        isLoading = true;

        const topicObj = getSelectedTopicObject();
        const seenList = getSeenTasks();
        const seenSet = new Set(seenList.map(normalizeSignature));

        $("#generate-practice-btn").prop("disabled", true).text("Генерація...");
        $("#practice-error").text("");
        $("#practice-feedback").addClass("hidden");
        $("#practice-tag").addClass("hidden");
        $("#practice-rag-badge").toggleClass("hidden", !topicObj);
        $("#practice-prompt").text("Gemini готує нові задачі з " + window.CODE_LANGUAGES[activeLang].name + "...");
        $("#practice-code-wrap").addClass("hidden");
        $("#practice-hint").text("Зачекайте кілька секунд");
        $("#practice-choice-wrapper").empty();
        $("#practice-input").val("").prop("disabled", true);
        $("#practice-check-btn").prop("disabled", true);
        $("#practice-explain-wrapper").addClass("hidden");

        try {
            const promptText = buildPrompt(activeLang, practiceMode, topicObj, seenList);
            const rawItems = await fetchParsedTasks(promptText);

            const freshQuestions = [];
            const newSeenEntries = [...seenList];

            for (const item of rawItems) {
                if (!item || !item.prompt || !item.answer) continue;

                const signature = normalizeSignature(item.prompt + " " + (item.code || ""));
                if (!signature || seenSet.has(signature)) continue;

                const cleanAnswer = String(item.answer).trim();
                let finalOptions = [];

                if (practiceMode !== "explain") {
                    const rawOptions = Array.isArray(item.options) ? item.options : [];
                    const optionSet = new Set(rawOptions.map(opt => String(opt).trim()).filter(Boolean));
                    optionSet.add(cleanAnswer);
                    finalOptions = shuffleList(Array.from(optionSet)).slice(0, 4);
                    if (!finalOptions.includes(cleanAnswer)) {
                        finalOptions[0] = cleanAnswer;
                    }
                    finalOptions = shuffleList(finalOptions);
                }

                seenSet.add(signature);
                newSeenEntries.push(String(item.prompt).trim().slice(0, 120));

                freshQuestions.push({
                    prompt: String(item.prompt).trim(),
                    code: String(item.code || "").trim(),
                    answer: cleanAnswer,
                    options: finalOptions,
                    tag: String(item.tag || "").trim(),
                    explanation: String(item.explanation || "").trim(),
                    fixedCode: String(item.fixedCode || "").trim(),
                    usedRag: Boolean(topicObj)
                });

                if (freshQuestions.length === TASK_BATCH_SIZE) break;
            }

            if (freshQuestions.length === 0) {
                throw new Error("Не вдалося отримати нові унікальні задачі. Спробуйте ще раз.");
            }

            saveSeenTasks(newSeenEntries);

            questions = freshQuestions;
            currentIndex = 0;
            correctCount = 0;
            wrongCount = 0;
            questionStates = new Array(questions.length).fill(null);
            userAnswers = new Array(questions.length).fill("");
            explainRevealed = new Array(questions.length).fill(false);
            explainAiGrades = new Array(questions.length).fill(null);

            $("#practice-correct-count").text(0);
            $("#practice-wrong-count").text(0);
            $("#practice-result-modal").fadeOut(180);
            renderCurrentQuestion();
        } catch (error) {
            $("#practice-prompt").text("Не вдалося завантажити задачі");
            $("#practice-hint").text("Перевірте API-ключ або спробуйте ще раз");
            $("#practice-error").text(error.message);
        } finally {
            isLoading = false;
            $("#generate-practice-btn").prop("disabled", false).text("Нові задачі");
        }
    }

    function updateModeContainers() {
        const isSyntax = practiceMode === "syntax";
        const isExplain = practiceMode === "explain";
        const showChoice = !isExplain && (!isSyntax || syntaxInputMode === "choice");
        const showTyping = isSyntax && syntaxInputMode === "typing";

        $("#syntax-submode-bar").toggleClass("hidden", !isSyntax);
        $("#practice-choice-wrapper").toggleClass("hidden", !showChoice);
        $("#practice-typing-wrapper").toggleClass("hidden", !showTyping);
        $("#practice-explain-wrapper").toggleClass("hidden", !isExplain);
    }

    function renderCurrentQuestion() {
        updateModeContainers();
        $("#practice-error").text("");
        $("#practice-card").removeClass("card-correct card-wrong");

        const langMeta = window.CODE_LANGUAGES[activeLang];
        const fileExt = langMeta ? langMeta.ext : "snippet.txt";

        if (questions.length === 0) {
            $("#practice-tag").addClass("hidden");
            $("#practice-rag-badge").toggleClass("hidden", !getSelectedTopicObject());
            $("#practice-prompt").text("Натисніть «Нові задачі», щоб почати тренування");
            $("#practice-code-wrap").addClass("hidden");
            $("#practice-hint").text("Задачі генеруються з урахуванням обраної мови, теми та стилю");
            $("#practice-step-counter").text("0 / 0");
            $("#practice-choice-wrapper").empty();
            $("#practice-feedback").addClass("hidden");
            $("#practice-input").val("").prop("disabled", true);
            $("#practice-check-btn").prop("disabled", true);
            $("#practice-explain-wrapper").addClass("hidden");
            return;
        }

        const item = questions[currentIndex];
        const state = questionStates[currentIndex];
        const answered = state !== null;

        $("#practice-prompt").text(item.prompt);
        $("#practice-step-counter").text((currentIndex + 1) + " / " + questions.length);
        $("#practice-rag-badge").toggleClass("hidden", !item.usedRag);

        if (item.code) {
            $("#practice-code-filename").text(fileExt);
            $("#practice-code-wrap").removeClass("hidden");
            window.CodeHighlighter.renderCode($("#practice-code"), item.code, activeLang);
        } else {
            $("#practice-code-wrap").addClass("hidden");
        }

        if ((answered || explainRevealed[currentIndex]) && item.tag) {
            $("#practice-tag").text(item.tag).removeClass("hidden");
        } else {
            $("#practice-tag").addClass("hidden");
        }

        if (practiceMode === "explain") {
            $("#practice-hint").text("Сформулюйте пояснення, відкрийте еталон або перевірте через AI");
            $("#practice-explain-input").val(userAnswers[currentIndex]).prop("disabled", answered);
            $("#explain-reveal-btn").prop("disabled", answered || explainRevealed[currentIndex]);
            $("#explain-ai-btn").prop("disabled", answered);

            const grade = explainAiGrades[currentIndex];
            if (grade) {
                const $gradeBox = $("#explain-ai-result");
                $gradeBox.empty();
                $gradeBox.append($("<span>").addClass("ai-grade-score").text(`Оцінка AI: ${grade.score}/10`));
                $gradeBox.append($("<div>").text(grade.feedback));
                $gradeBox.removeClass("hidden");
            } else {
                $("#explain-ai-result").addClass("hidden").empty();
            }

            const showSelfButtons = explainRevealed[currentIndex] && !answered;
            $("#explain-self-actions").toggleClass("hidden", !showSelfButtons);

            if (answered || explainRevealed[currentIndex]) {
                showFeedback(item, state);
            } else {
                $("#practice-feedback").addClass("hidden");
            }

            if (answered) {
                $("#practice-card").addClass(state ? "card-correct" : "card-wrong");
            }
            return;
        }

        if (practiceMode === "syntax" && syntaxInputMode === "typing") {
            $("#practice-hint").text("Впишіть пропущений фрагмент коду (регістр має значення) та натисніть Enter");
            if (answered) {
                $("#practice-input").val(userAnswers[currentIndex]).prop("disabled", true);
                $("#practice-check-btn").prop("disabled", true);
            } else {
                $("#practice-input").val("").prop("disabled", false).focus();
                $("#practice-check-btn").prop("disabled", false);
            }
        } else {
            $("#practice-hint").text(practiceMode === "review"
                ? "Оберіть найкращий рефакторинг або діагноз проблеми (клавіші 1–4)"
                : "Оберіть правильний варіант нижче (клавіші 1–4)");
            renderChoices(item, answered);
        }

        if (answered) {
            $("#practice-card").addClass(state ? "card-correct" : "card-wrong");
            showFeedback(item, state);
        } else {
            $("#practice-feedback").addClass("hidden");
        }
    }

    function renderChoices(item, answered) {
        const $wrapper = $("#practice-choice-wrapper");
        $wrapper.empty();

        const selected = userAnswers[currentIndex];
        const isCodeOption = practiceMode === "syntax" || item.options.some(o => /[;{}()=<>]/.test(o));

        item.options.forEach((option, idx) => {
            const $btn = $("<button>")
                .attr("type", "button")
                .addClass("choice-btn" + (isCodeOption ? " code-like" : ""));
            $btn.append($("<span>").addClass("choice-key").text(String(idx + 1)));
            $btn.append($("<span>").addClass("choice-text").text(option));

            if (answered) {
                $btn.prop("disabled", true);
                if (option === item.answer) {
                    $btn.addClass("choice-correct");
                } else if (option === selected) {
                    $btn.addClass("choice-wrong");
                }
            } else {
                $btn.on("click", function () {
                    submitChoiceOrTypingAnswer(option, true);
                });
            }

            $wrapper.append($btn);
        });
    }

    function showFeedback(item, state) {
        const $box = $("#practice-feedback");
        $box.removeClass("hidden feedback-correct feedback-wrong");

        if (state === true) {
            $box.addClass("feedback-correct");
        } else if (state === false) {
            $box.addClass("feedback-wrong");
        }

        if (practiceMode === "explain") {
            $("#practice-feedback-status").text("Еталонна відповідь");
            const combined = item.explanation
                ? item.answer + "\n\nНюанс: " + item.explanation
                : item.answer;
            $("#practice-feedback-explanation").text(combined);
        } else {
            const statusText = state
                ? "Вірно — " + item.answer
                : "Правильна відповідь: " + item.answer;
            $("#practice-feedback-status").text(statusText);
            $("#practice-feedback-explanation").text(item.explanation);
        }

        if (item.fixedCode) {
            const langMeta = window.CODE_LANGUAGES[activeLang];
            $("#practice-feedback-filename").text("refactored · " + (langMeta ? langMeta.ext : "code"));
            $("#practice-feedback-code-wrap").removeClass("hidden");
            window.CodeHighlighter.renderCode($("#practice-feedback-code"), item.fixedCode, activeLang);
        } else {
            $("#practice-feedback-code-wrap").addClass("hidden");
        }
    }

    function recordRoundResult(isCorrect) {
        questionStates[currentIndex] = isCorrect;
        if (window.CodeTrainerAnalytics) {
            window.CodeTrainerAnalytics.recordAnswer({ lang: activeLang, isCorrect: isCorrect });
        }

        if (isCorrect) {
            correctCount++;
            $("#practice-correct-count").text(correctCount);
        } else {
            wrongCount++;
            $("#practice-wrong-count").text(wrongCount);
        }

        renderCurrentQuestion();

        if (!questionStates.includes(null)) {
            setTimeout(showPracticeResults, 1100);
        }
    }

    function submitChoiceOrTypingAnswer(rawAnswer, isExactOption) {
        if (questions.length === 0 || questionStates[currentIndex] !== null) return;

        const cleaned = String(rawAnswer || "").trim();
        if (!cleaned) {
            $("#practice-error").text("Введіть вашу відповідь!");
            return;
        }

        const item = questions[currentIndex];
        let isCorrect = false;
        if (isExactOption) {
            isCorrect = cleaned === item.answer;
        } else {
            isCorrect = normalizeCodeAnswer(cleaned, activeLang, item.answer) === normalizeCodeAnswer(item.answer, activeLang, item.answer);
        }

        userAnswers[currentIndex] = cleaned;
        recordRoundResult(isCorrect);
    }

    async function gradeExplainWithAI() {
        if (questions.length === 0 || questionStates[currentIndex] !== null) return;

        const studentText = ($("#practice-explain-input").val() || "").trim();
        if (!studentText) {
            $("#practice-error").text("Напишіть хоча б 1 речення пояснення перед перевіркою через AI.");
            return;
        }

        const item = questions[currentIndex];
        userAnswers[currentIndex] = studentText;
        $("#practice-error").text("");
        $("#explain-ai-btn").prop("disabled", true).text("Перевірка...");

        const gradePrompt = [
            "You are a concise " + window.CODE_LANGUAGES[activeLang].name + " code mentor.",
            "Task question: " + item.prompt,
            "Code:\n" + item.code,
            "Reference answer: " + item.answer,
            "Student explanation: " + studentText,
            'Evaluate accuracy and completeness from 0 to 10. Return ONLY valid JSON object: {"score": number, "feedback": "2-3 concise sentences in Ukrainian highlighting what was right and what was missed"}.'
        ].join("\n");

        try {
            const rawText = await callGeminiWithFallback(gradePrompt, AI_GRADE_SCHEMA);
            const parsed = parseGeminiJson(rawText);
            explainAiGrades[currentIndex] = {
                score: Math.max(0, Math.min(10, Number(parsed.score || 0))),
                feedback: String(parsed.feedback || "").trim()
            };
            explainRevealed[currentIndex] = true;
            renderCurrentQuestion();
        } catch (error) {
            $("#practice-error").text("Помилка AI-перевірки: " + error.message);
        } finally {
            $("#explain-ai-btn").prop("disabled", false).text("Перевірити через AI");
        }
    }

    function showPracticeResults() {
        const total = questions.length;
        const percentage = Math.round((correctCount / total) * 100);
        $("#practice-modal-score").text(`Вірно: ${correctCount} з ${total} (${percentage}%)`);

        if (percentage >= 85) {
            $("#practice-modal-level").text("Впевнений рівень! Чистий код у крові").css("color", "var(--ok)");
        } else if (percentage >= 65) {
            $("#practice-modal-level").text("Добрий результат!").css("color", "var(--accent)");
        } else if (percentage >= 45) {
            $("#practice-modal-level").text("Непогано, але варто переглянути конспект").css("color", "var(--warn)");
        } else {
            $("#practice-modal-level").text("Рекомендуємо повторити тему у вкладці «Теорія»").css("color", "var(--bad)");
        }

        const $list = $("#practice-mistakes-list");
        const $wrapper = $("#practice-mistakes-wrapper");
        $list.empty();
        $("#practice-result-modal .no-mistakes").remove();

        let hasMistakes = false;
        for (let i = 0; i < total; i++) {
            if (questionStates[i] === false) {
                hasMistakes = true;
                const q = questions[i];
                const $row = $("<div>").addClass("mistake-item");
                $row.append($("<span>").addClass("mistake-ua").text(q.prompt));
                if (userAnswers[i]) {
                    $row.append($("<span>").addClass("mistake-user").text(userAnswers[i]));
                }
                $row.append($("<span>").addClass("mistake-correct").text("→ " + q.answer));
                if (q.explanation) {
                    $row.append($("<span>").addClass("mistake-note").text(q.explanation));
                }
                $list.append($row);
            }
        }

        if (hasMistakes) {
            $wrapper.show();
        } else {
            $wrapper.hide();
            $("<div class='no-mistakes'>Жодної помилки в цьому раунді!</div>").insertBefore("#practice-restart-btn");
        }

        $("#practice-result-modal").css("display", "flex").hide().fadeIn(220);
    }

    function resetRoundState() {
        questions = [];
        currentIndex = 0;
        correctCount = 0;
        wrongCount = 0;
        questionStates = [];
        userAnswers = [];
        explainRevealed = [];
        explainAiGrades = [];
        $("#practice-correct-count").text(0);
        $("#practice-wrong-count").text(0);
    }

    function openSettingsModal() {
        $("#api-key-input").val(getApiKey());
        populateModelSelect(getCachedModels(), getSelectedModel());
        $("#seen-tasks-count").text(getSeenTasks().length);
        $("#settings-status").text("");
        $("#settings-modal").css("display", "flex").hide().fadeIn(180);

        if (getApiKey()) {
            loadAvailableModels(true);
        }
    }

    $(document).on("mainSectionChanged", async function (event, sectionName, payload) {
        if (!window.CODE_LANGUAGES[sectionName]) return;

        const preferredTopicId = payload && payload.topicId ? payload.topicId : null;
        const langChanged = activeLang !== sectionName;
        activeLang = sectionName;

        if (langChanged || preferredTopicId || $("#practice-topic-select").children().length === 0) {
            await loadLanguageTopics(sectionName, preferredTopicId);
            resetRoundState();
        }

        updateApiVisibility();
        if (payload && payload.autoGenerate && getApiKey()) {
            fetchPracticeBatch();
        } else {
            renderCurrentQuestion();
        }
    });

    $("#practice-topic-select").on("change", function () {
        resetRoundState();
        renderCurrentQuestion();
        if (getApiKey()) {
            fetchPracticeBatch();
        }
    });

    $("#deep-thinking-checkbox").prop("checked", isDeepThinkingEnabled()).on("change", function () {
        localStorage.setItem(STORAGE_DEEP_KEY, $(this).is(":checked") ? "1" : "0");
    });

    $(".practice-mode-btn").on("click", function () {
        const selected = $(this).data("practice-mode");
        if (selected === practiceMode) return;
        practiceMode = selected;
        $(".practice-mode-btn").removeClass("active");
        $(this).addClass("active");
        resetRoundState();
        renderCurrentQuestion();
        if (getApiKey()) {
            fetchPracticeBatch();
        }
    });

    $(".submode-btn").on("click", function () {
        const selected = $(this).data("syntax-input");
        if (selected === syntaxInputMode) return;
        syntaxInputMode = selected;
        $(".submode-btn").removeClass("active");
        $(this).addClass("active");
        renderCurrentQuestion();
    });

    $("#generate-practice-btn").on("click", function () {
        fetchPracticeBatch();
    });

    $("#practice-check-btn").on("click", function () {
        submitChoiceOrTypingAnswer($("#practice-input").val(), false);
    });

    $("#practice-input").on("keydown", function (e) {
        if (e.key === "Enter") {
            submitChoiceOrTypingAnswer($("#practice-input").val(), false);
        }
    });

    $("#explain-reveal-btn").on("click", function () {
        if (questions.length === 0) return;
        userAnswers[currentIndex] = ($("#practice-explain-input").val() || "").trim();
        explainRevealed[currentIndex] = true;
        renderCurrentQuestion();
    });

    $("#explain-ai-btn").on("click", function () {
        gradeExplainWithAI();
    });

    $("#explain-know-btn").on("click", function () {
        if (questions.length === 0 || questionStates[currentIndex] !== null) return;
        userAnswers[currentIndex] = ($("#practice-explain-input").val() || "").trim();
        recordRoundResult(true);
    });

    $("#explain-repeat-btn").on("click", function () {
        if (questions.length === 0 || questionStates[currentIndex] !== null) return;
        userAnswers[currentIndex] = ($("#practice-explain-input").val() || "").trim();
        recordRoundResult(false);
    });

    $("#practice-next-btn").on("click", function () {
        if (currentIndex < questions.length - 1) {
            currentIndex++;
            renderCurrentQuestion();
        }
    });

    $("#practice-prev-btn").on("click", function () {
        if (currentIndex > 0) {
            currentIndex--;
            renderCurrentQuestion();
        }
    });

    $(document).on("keydown", function (e) {
        if ($("#section-practice").hasClass("hidden") || questions.length === 0) return;
        if ($(".modal-overlay:visible").length > 0) return;

        const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select") return;

        if (e.key === "ArrowRight" && currentIndex < questions.length - 1) {
            currentIndex++;
            renderCurrentQuestion();
        } else if (e.key === "ArrowLeft" && currentIndex > 0) {
            currentIndex--;
            renderCurrentQuestion();
        } else if (["1", "2", "3", "4"].includes(e.key) && questionStates[currentIndex] === null) {
            const isChoiceVisible = !$("#practice-choice-wrapper").hasClass("hidden");
            if (isChoiceVisible) {
                const idx = Number(e.key) - 1;
                const item = questions[currentIndex];
                if (item && item.options && item.options[idx] !== undefined) {
                    submitChoiceOrTypingAnswer(item.options[idx], true);
                }
            }
        }
    });

    $("#practice-restart-btn").on("click", function () {
        fetchPracticeBatch();
    });

    $("#practice-close-result-btn").on("click", function () {
        $("#practice-result-modal").fadeOut(180);
    });

    $("#open-settings-btn, #open-settings-inline-btn").on("click", openSettingsModal);

    $("#refresh-models-btn").on("click", function () {
        loadAvailableModels(false);
    });

    $("#close-settings-btn").on("click", function () {
        $("#settings-modal").fadeOut(180);
    });

    $("#save-settings-btn").on("click", function () {
        const enteredKey = $("#api-key-input").val().trim();
        const selectedModel = $("#model-select").val() || DEFAULT_MODEL;

        if (enteredKey) {
            localStorage.setItem(STORAGE_API_KEY, enteredKey);
        } else {
            localStorage.removeItem(STORAGE_API_KEY);
        }
        localStorage.setItem(STORAGE_MODEL_KEY, selectedModel);

        $("#settings-status").text("Збережено!");
        updateApiVisibility();

        setTimeout(function () {
            $("#settings-modal").fadeOut(180);
            if (enteredKey && !$("#section-practice").hasClass("hidden") && questions.length === 0) {
                fetchPracticeBatch();
            }
        }, 420);
    });

    $("#clear-history-btn").on("click", function () {
        localStorage.removeItem(STORAGE_SEEN_KEY);
        $("#seen-tasks-count").text(0);
        $("#settings-status").text("Історію пройдених задач очищено");
    });

    populateModelSelect(getCachedModels(), getSelectedModel());
    loadLanguageTopics(activeLang, null).then(function () {
        updateApiVisibility();
        renderCurrentQuestion();
    });
});
