/**
 * ==========================================================
 * UTM MAKER
 * ----------------------------------------------------------
 * Monta o Nome da campanha (utm_campaign) e o Deep link:
 *
 *   https://<URL base>?utm_source=<ferramenta>
 *     &utm_medium=<canal>&utm_content=<elemento>-<formato>
 *     &utm_campaign=<aaaammdd>-<pais>-mkt-<objetivo>-
 *                   <utm_medium>-<utm_content>-<descricao>
 *
 * Dois modos (sub-abas): "Criar" (um link) e "Criar vários
 * links" (lote: várias combinações e várias URLs base com os
 * mesmos dados da campanha). Os dados da campanha (data,
 * país, objetivo, descrição) são comuns aos dois modos.
 *
 * Tudo calculado no navegador, ao vivo — nada é enviado nem
 * salvo. Listas, conversões e block words: CONFIG.UTM
 * (js/config.js).
 * ==========================================================
 */

const UtmMaker = {

    initialized: false,

    OUTRO: "__outro__",

    mode: "single",

    catalog: null,

    singlePicker: null,

    groups: [],

    _groupSeq: 0,

    _singleResult: null,

    _batchResults: [],

    init() {

        if (this.initialized) return this;

        this.catalog = this.buildCatalog();

        this.populateCommon();

        this.renderBlockList();

        this.singlePicker = this.createPicker(
            document.getElementById("utmSinglePick"),
            () => this.update()
        );

        this.groups = [this.newGroup("")];

        this.resetCommon();

        this.bindEvents();

        this.renderGroups();

        this.setMode("single");

        this.initialized = true;

        this.update();

        return this;

    },

    /* ======================================================
       CONVERSÃO DE TEXTO
    ====================================================== */

    stripAccents(text) {

        return String(text || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");

    },

    /**
     * Opção de lista -> trecho do link. Espaços viram "-", traços
     * internos ficam ("Texto-Imagem-Botão" -> "texto-imagem-botao",
     * "Red Claro tv" -> "red-claro-tv").
     */
    slugOption(text) {

        return this.stripAccents(text)
            .toLowerCase()
            .trim()
            .replace(/\s+/g, "-")
            .replace(/[^a-z0-9-]/g, "")
            .replace(/-+/g, "-")
            .replace(/^-|-$/g, "");

    },

    /**
     * Texto digitado (opção "Outro", descrição) -> trecho do link.
     * Espaços somem ("MÁGICA TRÊS" -> "magicatres"); traço digitado
     * fica.
     */
    slugFree(text) {

        return this.stripAccents(text)
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, "")
            .replace(/-+/g, "-")
            .replace(/^-|-$/g, "");

    },

    valueOf(kind, label) {

        const maps = {
            ferramenta: CONFIG.UTM.valoresFerramenta,
            canal: CONFIG.UTM.valoresCanal,
            elemento: CONFIG.UTM.valoresElemento
        };

        const map = maps[kind] || {};

        return Object.prototype.hasOwnProperty.call(map, label)
            ? map[label]
            : this.slugOption(label);

    },

    /* ======================================================
       CATÁLOGO (Ferramenta > Canal > Elemento > Formatos)
    ====================================================== */

    buildCatalog() {

        const catalog = new Map();

        (CONFIG.UTM.combinacoes || []).forEach(([ferr, canal, elem, fmt]) => {

            if (!catalog.has(ferr)) catalog.set(ferr, new Map());

            const canais = catalog.get(ferr);

            if (!canais.has(canal)) canais.set(canal, new Map());

            const elementos = canais.get(canal);

            if (!elementos.has(elem)) elementos.set(elem, []);

            const fmtValue = this.formatValueFromLabel(fmt);

            if (!elementos.get(elem).includes(fmtValue)) elementos.get(elem).push(fmtValue);

        });

        return catalog;

    },

    formatValueFromLabel(label) {

        const found = CONFIG.UTM.formatos.find(f => f.label.toLowerCase() === String(label).toLowerCase());

        return found ? found.value : this.slugFree(label);

    },

    formatLabel(value) {

        const found = CONFIG.UTM.formatos.find(f => f.value === value);

        return found ? found.label : value;

    },

    /** Canal da lista sem elemento (Bio, Linktree, Perfil, Abrigo Amigo). */
    canalSemElemento(ferr, canal) {

        const elementos = this.catalog.get(ferr) && this.catalog.get(ferr).get(canal);

        return !!elementos && elementos.size === 1 && elementos.has("");

    },

    /**
     * Situação do campo Elemento para a seleção atual:
     * "list" (menu da planilha), "none" (canal sem elemento),
     * "free" (Ferramenta ou Canal "Outro": texto livre, opcional).
     */
    elementMode(pick) {

        if (!pick.ferr || !pick.canal) return "list";

        if (pick.ferr === this.OUTRO || pick.canal === this.OUTRO) return "free";

        return this.canalSemElemento(pick.ferr, pick.canal) ? "none" : "list";

    },

    /** Opções do menu 2 (Link / QR code) para a seleção atual. */
    formatOptions(pick) {

        const all = CONFIG.UTM.formatos.map(f => f.value);

        const mode = this.elementMode(pick);

        if (mode === "free" || pick.elem === this.OUTRO) return all;

        const elementos = this.catalog.get(pick.ferr) && this.catalog.get(pick.ferr).get(pick.canal);

        if (!elementos) return [];

        if (mode === "none") return elementos.get("") || [];

        if (!pick.elem) return [];

        return elementos.get(pick.elem) || [];

    },

    /* ======================================================
       SELEÇÃO (Ferramenta / Canal / Elemento / Formato)
       -> utm_source / utm_medium / utm_content
    ====================================================== */

    resolvePick(pick) {

        const missing = [];

        const isOutro = v => v === this.OUTRO;

        // Ferramenta -> utm_source
        let source = "";

        if (!pick.ferr) {

            missing.push("Ferramenta");

        }
        else if (isOutro(pick.ferr)) {

            source = this.slugFree(pick.ferrOutro);

            if (!source) missing.push("Ferramenta (Outro)");

        }
        else {

            const porCanal = (CONFIG.UTM.sourcePorCanal || {})[pick.ferr];

            source = porCanal && pick.canal && !isOutro(pick.canal) && porCanal[pick.canal]
                ? porCanal[pick.canal]
                : this.valueOf("ferramenta", pick.ferr);

        }

        // Canal -> utm_medium
        let medium = "";

        if (!pick.canal) {

            missing.push("Canal de veiculação");

        }
        else if (isOutro(pick.canal)) {

            medium = this.slugFree(pick.canalOutro);

            if (!medium) missing.push("Canal de veiculação (Outro)");

        }
        else {

            medium = this.valueOf("canal", pick.canal);

        }

        // Elemento
        const mode = this.elementMode(pick);

        let elem = "";

        if (mode === "free") {

            elem = this.slugFree(pick.elemOutro);

        }
        else if (mode === "list") {

            if (!pick.elem) {

                missing.push("Elemento");

            }
            else if (isOutro(pick.elem)) {

                elem = this.slugFree(pick.elemOutro);

                if (!elem) missing.push("Elemento (Outro)");

            }
            else {

                elem = this.valueOf("elemento", pick.elem);

            }

        }

        // Formato (Link / QR code)
        const fmtOk = !!pick.fmt && this.formatOptions(pick).includes(pick.fmt);

        if (!fmtOk) missing.push("Formato");

        const content = fmtOk ? [elem, pick.fmt].filter(Boolean).join("-") : "";

        return {

            missing,
            source,
            medium,
            content,
            labels: this.pickLabels(pick)

        };

    },

    pickLabels(pick) {

        const label = (value, outro) => value === this.OUTRO ? (outro || "").trim() + " (Outro)" : (value || "");

        return {

            ferr: label(pick.ferr, pick.ferrOutro),
            canal: label(pick.canal, pick.canalOutro),
            elem: label(pick.elem, pick.elemOutro) || (this.elementMode(pick) === "free" ? (pick.elemOutro || "").trim() : ""),
            fmt: this.formatLabel(pick.fmt)

        };

    },

    /* ======================================================
       DADOS DA CAMPANHA (comuns aos dois modos)
    ====================================================== */

    populateCommon() {

        const fill = (id, list) => {

            const select = document.getElementById(id);

            select.innerHTML = "";

            select.appendChild(new Option("Selecione…", ""));

            list.forEach(item => select.appendChild(new Option(item.label, item.value)));

        };

        fill("utmPais", CONFIG.UTM.paises);

        fill("utmObjetivo", CONFIG.UTM.objetivos);

        document.getElementById("utmArea").value = CONFIG.UTM.area.label;

        const desc = document.getElementById("utmDescricao");

        desc.maxLength = CONFIG.UTM.descricaoMax;

    },

    resetCommon() {

        document.getElementById("utmData").value = this.formatDate(new Date());

        document.getElementById("utmPais").selectedIndex = 0;

        document.getElementById("utmObjetivo").selectedIndex = 0;

        document.getElementById("utmDescricao").value = "";

    },

    pad(n) {

        return String(n).padStart(2, "0");

    },

    formatDate(date) {

        return `${this.pad(date.getDate())}/${this.pad(date.getMonth() + 1)}/${date.getFullYear()}`;

    },

    /** "dd/mm/aaaa" -> "aaaammdd" (ou "" se não for uma data real). */
    parseDate(text) {

        const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || "").trim());

        if (!m) return "";

        const day = +m[1], month = +m[2], year = +m[3];

        const date = new Date(year, month - 1, day);

        const real =
            date.getFullYear() === year &&
            date.getMonth() === month - 1 &&
            date.getDate() === day;

        return real ? `${m[3]}${m[2]}${m[1]}` : "";

    },

    /** Máscara dd/mm/aaaa enquanto digita. */
    maskDate(text) {

        const digits = String(text || "").replace(/\D/g, "").slice(0, 8);

        if (digits.length > 4) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;

        if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`;

        return digits;

    },

    getCommon() {

        const dateText = document.getElementById("utmData").value;

        const descRaw = document.getElementById("utmDescricao").value;

        const descricao = this.slugFree(descRaw).slice(0, CONFIG.UTM.descricaoMax);

        const data = this.parseDate(dateText);

        const pais = document.getElementById("utmPais").value;

        const objetivo = document.getElementById("utmObjetivo").value;

        const missing = [];

        const invalid = [];

        if (!dateText.trim()) missing.push("Data");
        else if (!data) invalid.push("Data inválida — use dd/mm/aaaa");

        if (!pais) missing.push("País");

        if (!objetivo) missing.push("Objetivo");

        if (!descricao) missing.push("Descrição");

        return { data, pais, objetivo, descricao, missing, invalid };

    },

    /* ======================================================
       URL BASE
    ====================================================== */

    /**
     * Sempre https://. Aceita a URL colada com ou sem protocolo
     * (http:// vira https://). Só o domínio permitido passa.
     */
    normalizeUrl(raw) {

        let text = String(raw || "").trim();

        if (!text) return { empty: true, ok: false };

        text = text.replace(/^https?:\/\//i, "").replace(/^\/\//, "");

        const full = `https://${text}`;

        let parsed;

        try {

            parsed = new URL(full);

        }
        catch (error) {

            return { ok: false, error: "URL inválida." };

        }

        const host = parsed.hostname.toLowerCase();

        const allowed = CONFIG.UTM.dominiosPermitidos.some(d => host === d || host.endsWith("." + d));

        if (!allowed || /\s/.test(text)) {

            return { ok: false, error: `Use um link do domínio ${CONFIG.UTM.dominiosPermitidos.join(" / ")}.` };

        }

        return { ok: true, url: full };

    },

    /**
     * Coloca as UTMs no fim da URL, antes de um eventual #âncora.
     * Parâmetros próprios da URL são mantidos; utm_source, utm_medium,
     * utm_content e utm_campaign antigos são trocados.
     */
    composeFinalUrl(url, utmParams) {

        const hashIndex = url.indexOf("#");

        const hash = hashIndex === -1 ? "" : url.slice(hashIndex);

        const noHash = hashIndex === -1 ? url : url.slice(0, hashIndex);

        const queryIndex = noHash.indexOf("?");

        const base = queryIndex === -1 ? noHash : noHash.slice(0, queryIndex);

        const kept = queryIndex === -1
            ? []
            : noHash
                .slice(queryIndex + 1)
                .split("&")
                .filter(Boolean)
                .filter(param => !/^utm_(source|medium|content|campaign)=/i.test(param));

        return `${base}?${kept.concat(utmParams).join("&")}${hash}`;

    },

    /* ======================================================
       BLOCK WORDS
    ====================================================== */

    findBlocked(params) {

        const hits = [];

        CONFIG.UTM.blockWords.forEach(({ word, padrao }) => {

            Object.entries(params).forEach(([name, value]) => {

                if (value && value.includes(word)) hits.push({ word, param: name, padrao });

            });

        });

        return hits;

    },

    blockedMessage(hits) {

        const words = [...new Set(hits.map(h => h.word))];

        const detail = words.map(w => {

            const hit = hits.find(h => h.word === w);

            const params = [...new Set(hits.filter(h => h.word === w).map(h => h.param))].join(", ");

            return `"${w}" (em ${params}; sugestão: ${hit.padrao})`;

        });

        return `Block list: ${detail.join(" · ")}. Troque o texto — o deep link não é gerado com palavras bloqueadas.`;

    },

    /* ======================================================
       MONTAGEM
    ====================================================== */

    /**
     * common = getCommon(); pick = seleção; urlInfo = normalizeUrl().
     * Devolve campanha, deep link e o que falta/bloqueia.
     */
    build(common, pick, urlInfo) {

        const resolved = this.resolvePick(pick);

        const missing = [];

        if (urlInfo.empty) missing.push("URL base");

        missing.push(...common.missing.filter(f => f === "Data"));

        missing.push(...common.missing.filter(f => f === "País" || f === "Objetivo"));

        missing.push(...resolved.missing);

        missing.push(...common.missing.filter(f => f === "Descrição"));

        const invalid = [...common.invalid];

        if (!urlInfo.empty && !urlInfo.ok) invalid.push(urlInfo.error);

        const campaignReady =
            common.data && common.pais && common.objetivo && common.descricao &&
            resolved.medium && resolved.content && resolved.missing.length === 0;

        const campaign = campaignReady
            ? [
                common.data,
                common.pais,
                CONFIG.UTM.area.value,
                common.objetivo,
                resolved.medium,
                resolved.content,
                common.descricao
            ].join("-")
            : "";

        const blocked = this.findBlocked({
            utm_source: resolved.source,
            utm_medium: resolved.medium,
            utm_content: resolved.content,
            utm_campaign: campaign || common.descricao
        });

        const ok = !!campaign && urlInfo.ok && missing.length === 0 && invalid.length === 0 && blocked.length === 0;

        const deepLink = ok
            ? this.composeFinalUrl(urlInfo.url, [
                `utm_source=${resolved.source}`,
                `utm_medium=${resolved.medium}`,
                `utm_content=${resolved.content}`,
                `utm_campaign=${campaign}`
            ])
            : "";

        return {

            ok,
            campaign,
            deepLink,
            missing,
            invalid,
            blocked,
            source: resolved.source,
            medium: resolved.medium,
            content: resolved.content,
            labels: resolved.labels

        };

    },

    problemText(result) {

        if (result.blocked.length) return this.blockedMessage(result.blocked);

        const parts = [];

        if (result.missing.length) parts.push(`Preencha os campos obrigatórios: ${result.missing.join(", ")}.`);

        if (result.invalid.length) parts.push(result.invalid.join(" "));

        return parts.join(" ");

    },

    /* ======================================================
       COMPONENTE: Ferramenta / Canal / Elemento + Formato
    ====================================================== */

    el(tag, attrs = {}, children = []) {

        const node = document.createElement(tag);

        Object.entries(attrs).forEach(([key, value]) => {

            if (key === "class") node.className = value;
            else if (key === "text") node.textContent = value;
            else if (key === "hidden") node.hidden = !!value;
            else node.setAttribute(key, value);

        });

        [].concat(children).forEach(child => {

            if (child) node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);

        });

        return node;

    },

    fillSelect(select, labels, { outro = true, values = null } = {}) {

        select.innerHTML = "";

        select.appendChild(new Option("Selecione…", ""));

        labels.forEach((label, i) => select.appendChild(new Option(label, values ? values[i] : label)));

        if (outro) select.appendChild(new Option("Outro", this.OUTRO));

    },

    /**
     * Cria os campos de seleção dentro de `container`.
     * onChange() é chamado a cada alteração.
     */
    createPicker(container, onChange) {

        const self = this;

        const field = (label, control, extra) => self.el("div", { class: "utm-field" }, [
            self.el("label", {}, [label + " ", self.el("span", { class: "maf-required", text: "*" })]),
            control,
            extra
        ].filter(Boolean));

        const outroInput = placeholder => self.el("input", {
            type: "text",
            class: "utm-outro-input",
            placeholder,
            autocomplete: "off",
            spellcheck: "false",
            hidden: true
        });

        const hint = () => self.el("p", { class: "utm-hint" });

        const ferrSel = self.el("select");
        const ferrOutro = outroInput("Digite a ferramenta");
        const ferrHint = hint();

        const canalSel = self.el("select");
        const canalOutro = outroInput("Digite o canal");
        const canalHint = hint();

        const elemSel = self.el("select");
        const elemOutro = outroInput("Digite o elemento");
        const elemHint = hint();

        const fmtSel = self.el("select");

        const elemLabel = self.el("label", {}, ["Elemento ", self.el("span", { class: "maf-required", text: "*" })]);

        const elemField = self.el("div", { class: "utm-field" }, [elemLabel, elemSel, elemOutro, elemHint]);

        const fmtField = self.el("div", { class: "utm-field" }, [
            self.el("label", {}, ["Formato ", self.el("span", { class: "maf-required", text: "*" })]),
            fmtSel
        ]);

        const contentHint = self.el("p", { class: "utm-hint utm-hint--box" });

        const formatoBox = self.el("div", { class: "utm-formato-box" }, [
            self.el("div", { class: "utm-formato-title", text: "Formato (utm_content)" }),
            self.el("div", { class: "utm-formato-grid" }, [elemField, fmtField]),
            contentHint
        ]);

        const grid = self.el("div", { class: "utm-grid utm-pick-grid" }, [
            field("Ferramenta", ferrSel, self.el("div", {}, [ferrOutro, ferrHint])),
            field("Canal de veiculação", canalSel, self.el("div", {}, [canalOutro, canalHint])),
            formatoBox
        ]);

        container.innerHTML = "";

        container.appendChild(grid);

        const getPick = () => ({

            ferr: ferrSel.value,
            ferrOutro: ferrOutro.value,
            canal: canalSel.value,
            canalOutro: canalOutro.value,
            elem: elemSel.value,
            elemOutro: elemOutro.value,
            fmt: fmtSel.value

        });

        const setHint = (node, text) => {

            node.textContent = text ? `no link: ${text}` : "";

        };

        const refreshFormat = () => {

            const pick = getPick();

            const options = self.formatOptions(pick);

            const previous = fmtSel.value;

            fmtSel.innerHTML = "";

            if (options.length !== 1) fmtSel.appendChild(new Option("Selecione…", ""));

            options.forEach(v => fmtSel.appendChild(new Option(self.formatLabel(v), v)));

            fmtSel.value = options.length === 1 ? options[0] : (options.includes(previous) ? previous : "");

            fmtSel.disabled = options.length <= 1;

            fmtField.classList.toggle("utm-field--auto", options.length === 1);

        };

        const refreshElement = () => {

            const pick = getPick();

            const mode = self.elementMode(pick);

            elemField.hidden = mode === "none";

            elemSel.hidden = mode === "free";

            elemLabel.firstChild.textContent = "Elemento ";

            elemLabel.lastChild.hidden = mode === "free";

            if (mode === "free") {

                elemOutro.hidden = false;

                elemOutro.placeholder = "Digite o elemento (opcional)";

            }
            else {

                elemOutro.placeholder = "Digite o elemento";

            }

            if (mode === "list") {

                const elementos = self.catalog.get(pick.ferr) && self.catalog.get(pick.ferr).get(pick.canal);

                const labels = elementos ? [...elementos.keys()].filter(Boolean) : [];

                const previous = elemSel.value;

                self.fillSelect(elemSel, labels);

                elemSel.disabled = !pick.canal;

                if (previous && (labels.includes(previous) || previous === self.OUTRO)) elemSel.value = previous;

                elemOutro.hidden = elemSel.value !== self.OUTRO;

            }

        };

        const refreshHints = () => {

            const pick = getPick();

            const r = self.resolvePick(pick);

            setHint(ferrHint, pick.ferr ? r.source : "");

            setHint(canalHint, pick.canal ? r.medium : "");

            const mode = self.elementMode(pick);

            const elemValue = mode === "none"
                ? ""
                : (pick.elem === self.OUTRO || mode === "free")
                    ? self.slugFree(pick.elemOutro)
                    : (pick.elem ? self.valueOf("elemento", pick.elem) : "");

            setHint(elemHint, elemValue);

            contentHint.textContent = r.content ? `utm_content: ${r.content}` : "";

        };

        const changed = () => {

            refreshHints();

            onChange();

        };

        ferrSel.addEventListener("change", () => {

            ferrOutro.hidden = ferrSel.value !== self.OUTRO;

            const canais = ferrSel.value && ferrSel.value !== self.OUTRO
                ? [...self.catalog.get(ferrSel.value).keys()]
                : [];

            self.fillSelect(canalSel, canais);

            canalSel.disabled = !ferrSel.value;

            if (ferrSel.value === self.OUTRO) canalSel.value = self.OUTRO;

            canalOutro.hidden = canalSel.value !== self.OUTRO;

            elemSel.value = "";

            elemOutro.value = "";

            refreshElement();

            refreshFormat();

            changed();

        });

        canalSel.addEventListener("change", () => {

            canalOutro.hidden = canalSel.value !== self.OUTRO;

            elemSel.value = "";

            elemOutro.value = "";

            refreshElement();

            refreshFormat();

            changed();

        });

        elemSel.addEventListener("change", () => {

            elemOutro.hidden = elemSel.value !== self.OUTRO;

            refreshFormat();

            changed();

        });

        fmtSel.addEventListener("change", changed);

        [ferrOutro, canalOutro, elemOutro].forEach(input => input.addEventListener("input", changed));

        const reset = () => {

            self.fillSelect(ferrSel, [...self.catalog.keys()]);

            self.fillSelect(canalSel, []);

            canalSel.disabled = true;

            [ferrOutro, canalOutro, elemOutro].forEach(input => {

                input.value = "";

                input.hidden = true;

            });

            self.fillSelect(elemSel, []);

            refreshElement();

            elemSel.disabled = true;

            refreshFormat();

            refreshHints();

        };

        reset();

        return { getPick, reset };

    },

    /* ======================================================
       EVENTOS
    ====================================================== */

    bindEvents() {

        document.querySelectorAll(".utm-subtab").forEach(button => {

            button.addEventListener("click", () => this.setMode(button.dataset.utmMode));

        });

        const dateInput = document.getElementById("utmData");

        const picker = document.getElementById("utmDataPicker");

        dateInput.addEventListener("input", () => {

            dateInput.value = this.maskDate(dateInput.value);

            this.update();

        });

        document.getElementById("utmDataBtn").addEventListener("click", () => {

            const ymd = this.parseDate(dateInput.value);

            picker.value = ymd ? `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}` : "";

            if (typeof picker.showPicker === "function") {

                try { picker.showPicker(); return; } catch (error) { /* segue pro fallback */ }

            }

            picker.focus();

            picker.click();

        });

        picker.addEventListener("change", () => {

            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(picker.value);

            if (m) dateInput.value = `${m[3]}/${m[2]}/${m[1]}`;

            this.update();

        });

        const desc = document.getElementById("utmDescricao");

        desc.addEventListener("keydown", event => {

            if (event.key === " ") event.preventDefault();

        });

        desc.addEventListener("input", () => {

            const clean = this.stripAccents(desc.value)
                .toLowerCase()
                .replace(/[^a-z0-9-]/g, "")
                .slice(0, CONFIG.UTM.descricaoMax);

            if (clean !== desc.value) desc.value = clean;

            this.update();

        });

        ["utmPais", "utmObjetivo"].forEach(id => {

            document.getElementById(id).addEventListener("change", () => this.update());

        });

        document.getElementById("utmUrl").addEventListener("input", () => this.update());

        document.getElementById("utmClearBtn").addEventListener("click", () => {

            this.resetCommon();

            document.getElementById("utmUrl").value = "";

            this.singlePicker.reset();

            this.groups = [this.newGroup("")];

            this.renderGroups();

            this.update();

        });

        document.getElementById("utmBlockToggle").addEventListener("click", () => {

            const panel = document.getElementById("utmBlockPanel");

            panel.hidden = !panel.hidden;

            document.getElementById("utmLayout").classList.toggle("utm-layout--panel", !panel.hidden);

        });

        document.getElementById("utmBlockClose").addEventListener("click", () => {

            document.getElementById("utmBlockPanel").hidden = true;

            document.getElementById("utmLayout").classList.remove("utm-layout--panel");

        });

        document.getElementById("utmTestBtn").addEventListener("click", () => {

            if (this._singleResult && this._singleResult.ok) window.open(this._singleResult.deepLink, "_blank", "noopener");

        });

        document.getElementById("utmCopyBtn").addEventListener("click", event => {

            if (this._singleResult && this._singleResult.ok) this.copyText(this._singleResult.deepLink, event.currentTarget);

        });

        document.getElementById("utmCopyCampaignBtn").addEventListener("click", event => {

            if (this._singleResult && this._singleResult.campaign && !this._singleResult.blocked.length) {

                this.copyText(this._singleResult.campaign, event.currentTarget);

            }

        });

        document.getElementById("utmAddGroupBtn").addEventListener("click", () => {

            this.groups.push(this.newGroup(""));

            this.renderGroups();

            this.update();

        });

        document.getElementById("utmBatchCopyAllBtn").addEventListener("click", event => {

            this.copyBatch(event.currentTarget);

        });

        document.getElementById("utmBatchXlsBtn").addEventListener("click", () => this.downloadBatchXls());

    },

    setMode(mode) {

        this.mode = mode;

        document.querySelectorAll(".utm-subtab").forEach(button => {

            button.classList.toggle("active", button.dataset.utmMode === mode);

        });

        document.querySelectorAll(".utm-subpage").forEach(page => {

            page.classList.toggle("active", page.id === `utm-subpage-${mode}`);

        });

    },

    /* ======================================================
       PALAVRAS BLOQUEADAS (painel lateral)
    ====================================================== */

    renderBlockList() {

        const body = document.getElementById("utmBlockListBody");

        body.innerHTML = "";

        CONFIG.UTM.blockWords.forEach(item => {

            body.appendChild(this.el("tr", {}, [
                this.el("td", {}, [this.el("strong", { text: item.word })]),
                this.el("td", { text: item.alternativas }),
                this.el("td", { text: item.padrao })
            ]));

        });

    },

    /* ======================================================
       TELA: CRIAR (um link)
    ====================================================== */

    update() {

        const common = this.getCommon();

        this.updateDescCounter(common);

        this.updateSingle(common);

        this.updateBatch(common);

    },

    updateDescCounter(common) {

        const counter = document.getElementById("utmDescricaoCount");

        counter.textContent = `${common.descricao.length}/${CONFIG.UTM.descricaoMax}`;

    },

    updateSingle(common) {

        const urlInfo = this.normalizeUrl(document.getElementById("utmUrl").value);

        const urlError = document.getElementById("utmUrlError");

        urlError.textContent = !urlInfo.empty && !urlInfo.ok ? urlInfo.error : "";

        urlError.hidden = urlInfo.empty || urlInfo.ok;

        const result = this.build(common, this.singlePicker.getPick(), urlInfo);

        this._singleResult = result;

        const campaignOut = document.getElementById("utmCampaignOut");

        campaignOut.textContent = result.campaign || "—";

        campaignOut.classList.toggle("utm-output--empty", !result.campaign);

        campaignOut.classList.toggle("utm-output--error", result.blocked.length > 0);

        const deepOut = document.getElementById("utmDeepLinkOut");

        if (result.ok) {

            deepOut.textContent = result.deepLink;

            deepOut.classList.remove("utm-output--error", "utm-output--empty");

        }
        else {

            deepOut.textContent = this.problemText(result) || "—";

            deepOut.classList.add("utm-output--error");

            deepOut.classList.remove("utm-output--empty");

        }

        const params = document.getElementById("utmParamsOut");

        params.textContent = [
            `utm_source=${result.source || "…"}`,
            `utm_medium=${result.medium || "…"}`,
            `utm_content=${result.content || "…"}`
        ].join("  ·  ");

        const blockAlert = document.getElementById("utmBlockAlert");

        blockAlert.hidden = !result.blocked.length;

        blockAlert.textContent = result.blocked.length ? this.blockedMessage(result.blocked) : "";

        document.getElementById("utmTestBtn").disabled = !result.ok;

        document.getElementById("utmCopyBtn").disabled = !result.ok;

        document.getElementById("utmCopyCampaignBtn").disabled = !result.campaign || result.blocked.length > 0;

    },

    /* ======================================================
       TELA: CRIAR VÁRIOS LINKS
    ====================================================== */

    newGroup(url, rows = []) {

        this._groupSeq += 1;

        return { id: this._groupSeq, url, rows: rows.map(r => ({ ...r })) };

    },

    pickKey(pick) {

        return JSON.stringify([
            pick.ferr, pick.ferr === this.OUTRO ? this.slugFree(pick.ferrOutro) : "",
            pick.canal, pick.canal === this.OUTRO ? this.slugFree(pick.canalOutro) : "",
            pick.elem, this.slugFree(pick.elemOutro),
            pick.fmt
        ]);

    },

    renderGroups() {

        const wrap = document.getElementById("utmGroups");

        wrap.innerHTML = "";

        this.groups.forEach((group, index) => wrap.appendChild(this.renderGroup(group, index)));

    },

    renderGroup(group, index) {

        const self = this;

        const urlInput = this.el("input", {
            type: "text",
            placeholder: "https://www.claromusica.com/…",
            autocomplete: "off",
            spellcheck: "false"
        });

        urlInput.value = group.url;

        const urlError = this.el("p", { class: "utm-error", hidden: true });

        urlInput.addEventListener("input", () => {

            group.url = urlInput.value;

            this.update();

        });

        group._urlError = urlError;

        const copyBtn = this.el("button", { type: "button", class: "data-table-csv-btn", text: "⧉ Copiar modelo com outra URL" });

        copyBtn.addEventListener("click", () => {

            this.groups.splice(index + 1, 0, this.newGroup("", group.rows));

            this.renderGroups();

            this.update();

            const inputs = document.querySelectorAll("#utmGroups .utm-group-url input");

            if (inputs[index + 1]) inputs[index + 1].focus();

        });

        const removeBtn = this.el("button", { type: "button", class: "data-table-csv-btn", text: "Remover URL" });

        removeBtn.disabled = this.groups.length === 1;

        removeBtn.addEventListener("click", () => {

            if (group.rows.length && !window.confirm("Remover esta URL base e as combinações dela?")) return;

            this.groups.splice(index, 1);

            this.renderGroups();

            this.update();

        });

        // Tabela de combinações já incluídas
        const rowsBody = this.el("tbody");

        const renderRows = () => {

            rowsBody.innerHTML = "";

            if (!group.rows.length) {

                rowsBody.appendChild(this.el("tr", {}, [
                    this.el("td", { colspan: "5", class: "utm-empty-row", text: "Nenhuma combinação ainda. Use \"Adicionar combinações\" abaixo." })
                ]));

                return;

            }

            group.rows.forEach((pick, i) => {

                const labels = this.pickLabels(pick);

                const r = this.resolvePick(pick);

                const del = this.el("button", { type: "button", class: "utm-icon-btn", title: "Remover", "aria-label": "Remover combinação", text: "✕" });

                del.addEventListener("click", () => {

                    group.rows.splice(i, 1);

                    renderRows();

                    this.update();

                });

                rowsBody.appendChild(this.el("tr", {}, [
                    this.el("td", { text: labels.ferr }),
                    this.el("td", { text: labels.canal }),
                    this.el("td", { text: [labels.elem, labels.fmt].filter(Boolean).join(" · ") }),
                    this.el("td", { class: "utm-mono", text: r.content || "—" }),
                    this.el("td", {}, [del])
                ]));

            });

        };

        renderRows();

        const rowsTable = this.el("table", { class: "utm-table" }, [
            this.el("thead", {}, [this.el("tr", {}, [
                this.el("th", { text: "Ferramenta" }),
                this.el("th", { text: "Canal de veiculação" }),
                this.el("th", { text: "Formato" }),
                this.el("th", { text: "utm_content" }),
                this.el("th", { text: "" })
            ])]),
            rowsBody
        ]);

        const addRows = picks => {

            const keys = new Set(group.rows.map(p => this.pickKey(p)));

            let added = 0;

            picks.forEach(pick => {

                const key = this.pickKey(pick);

                if (keys.has(key)) return;

                keys.add(key);

                group.rows.push(pick);

                added += 1;

            });

            renderRows();

            this.update();

            return added;

        };

        // Adicionar combinações da planilha
        const ferrSel = this.el("select");

        this.fillSelect(ferrSel, [...this.catalog.keys()], { outro: false });

        const checklist = this.el("div", { class: "utm-checklist" });

        const addMsg = this.el("span", { class: "utm-add-msg" });

        const addSelectedBtn = this.el("button", { type: "button", class: "data-table-link-btn", text: "Adicionar selecionadas" });

        addSelectedBtn.disabled = true;

        const refreshAddBtn = () => {

            addSelectedBtn.disabled = !checklist.querySelector("input[data-combo]:checked");

        };

        const renderChecklist = () => {

            checklist.innerHTML = "";

            addMsg.textContent = "";

            const ferr = ferrSel.value;

            if (!ferr) { refreshAddBtn(); return; }

            const existing = new Set(group.rows.map(p => this.pickKey(p)));

            const all = this.el("label", { class: "utm-check utm-check--all" }, [
                this.el("input", { type: "checkbox" }),
                " Marcar todas"
            ]);

            all.querySelector("input").addEventListener("change", event => {

                checklist.querySelectorAll("input[data-combo]:not(:disabled)").forEach(cb => { cb.checked = event.target.checked; });

                checklist.querySelectorAll("input[data-canal-all]").forEach(cb => { cb.checked = event.target.checked; });

                refreshAddBtn();

            });

            checklist.appendChild(all);

            this.catalog.get(ferr).forEach((elementos, canal) => {

                const canalAll = this.el("input", { type: "checkbox", "data-canal-all": "1" });

                const box = this.el("div", { class: "utm-check-group" }, [
                    this.el("label", { class: "utm-check utm-check--canal" }, [canalAll, " " + canal])
                ]);

                const items = this.el("div", { class: "utm-check-items" });

                elementos.forEach((formatos, elem) => {

                    formatos.forEach(fmt => {

                        const pick = { ferr, ferrOutro: "", canal, canalOutro: "", elem, elemOutro: "", fmt };

                        const cb = this.el("input", { type: "checkbox", "data-combo": "1" });

                        cb._pick = pick;

                        const already = existing.has(this.pickKey(pick));

                        if (already) { cb.checked = true; cb.disabled = true; }

                        cb.addEventListener("change", refreshAddBtn);

                        const text = [elem, this.formatLabel(fmt)].filter(Boolean).join(" · ");

                        items.appendChild(this.el("label", { class: "utm-check" + (already ? " utm-check--done" : "") }, [
                            cb,
                            " " + text + (already ? " (já incluída)" : "")
                        ]));

                    });

                });

                canalAll.addEventListener("change", () => {

                    items.querySelectorAll("input[data-combo]:not(:disabled)").forEach(cb => { cb.checked = canalAll.checked; });

                    refreshAddBtn();

                });

                box.appendChild(items);

                checklist.appendChild(box);

            });

            refreshAddBtn();

        };

        ferrSel.addEventListener("change", renderChecklist);

        addSelectedBtn.addEventListener("click", () => {

            const picks = [...checklist.querySelectorAll("input[data-combo]:checked:not(:disabled)")].map(cb => cb._pick);

            const added = addRows(picks);

            renderChecklist();

            addMsg.textContent = `${added} combinação(ões) adicionada(s).`;

        });

        // Linha personalizada (permite "Outro")
        const customWrap = this.el("div", { class: "utm-custom" });

        const customMsg = this.el("span", { class: "utm-add-msg" });

        const customBtn = this.el("button", { type: "button", class: "data-table-link-btn", text: "Adicionar linha" });

        const customPicker = this.createPicker(customWrap, () => {

            customBtn.disabled = this.resolvePick(customPicker.getPick()).missing.length > 0;

            customMsg.textContent = "";

        });

        customBtn.disabled = true;

        customBtn.addEventListener("click", () => {

            const pick = customPicker.getPick();

            if (this.resolvePick(pick).missing.length) return;

            const added = addRows([pick]);

            customMsg.textContent = added ? "Linha adicionada." : "Essa combinação já está na lista.";

            if (added) { customPicker.reset(); customBtn.disabled = true; }

        });

        const details = (title, body, open) => {

            const d = this.el("details", { class: "utm-details" }, [this.el("summary", { text: title }), body]);

            if (open) d.open = true;

            return d;

        };

        return this.el("section", { class: "goals-section utm-group" }, [
            this.el("div", { class: "utm-group-head" }, [
                this.el("h3", { text: `URL base ${index + 1}` }),
                this.el("div", { class: "utm-group-actions" }, [copyBtn, removeBtn])
            ]),
            this.el("div", { class: "utm-field utm-group-url" }, [
                this.el("label", {}, ["URL base ", this.el("span", { class: "maf-required", text: "*" })]),
                urlInput,
                urlError
            ]),
            rowsTable,
            details("➕ Adicionar combinações da planilha", this.el("div", { class: "utm-add-box" }, [
                this.el("div", { class: "utm-field utm-add-ferr" }, [this.el("label", { text: "Ferramenta" }), ferrSel]),
                checklist,
                this.el("div", { class: "utm-add-actions" }, [addSelectedBtn, addMsg])
            ]), group.rows.length === 0),
            details("✏️ Adicionar linha personalizada (permite \"Outro\")", this.el("div", { class: "utm-add-box" }, [
                customWrap,
                this.el("div", { class: "utm-add-actions" }, [customBtn, customMsg])
            ]), false)
        ]);

    },

    updateBatch(common) {

        const results = [];

        const seen = new Map();

        this.groups.forEach((group, gi) => {

            const urlInfo = this.normalizeUrl(group.url);

            if (group._urlError) {

                group._urlError.textContent = !urlInfo.empty && !urlInfo.ok ? urlInfo.error : "";

                group._urlError.hidden = urlInfo.empty || urlInfo.ok;

            }

            group.rows.forEach(pick => {

                const result = this.build(common, pick, urlInfo);

                result.groupIndex = gi;

                result.urlBase = urlInfo.ok ? urlInfo.url : group.url;

                result.number = results.length + 1;

                if (result.ok) {

                    if (seen.has(result.deepLink)) {

                        result.ok = false;

                        result.duplicateOf = seen.get(result.deepLink);

                    }
                    else {

                        seen.set(result.deepLink, result.number);

                    }

                }

                results.push(result);

            });

        });

        this._batchResults = results;

        const body = document.getElementById("utmBatchBody");

        body.innerHTML = "";

        if (!results.length) {

            body.appendChild(this.el("tr", {}, [
                this.el("td", { colspan: "7", class: "utm-empty-row", text: "Adicione combinações em uma URL base para gerar os links." })
            ]));

        }

        results.forEach(r => {

            const problem = r.duplicateOf
                ? `Duplicado do link nº ${r.duplicateOf}.`
                : this.problemText(r);

            const copyBtn = this.el("button", { type: "button", class: "utm-icon-btn", title: "Copiar deep link", "aria-label": "Copiar deep link", text: "⧉" });

            copyBtn.disabled = !r.ok;

            copyBtn.addEventListener("click", () => this.copyText(r.deepLink, copyBtn));

            body.appendChild(this.el("tr", { class: r.ok ? "" : "utm-row--error" }, [
                this.el("td", { text: String(r.number) }),
                this.el("td", { text: `URL ${r.groupIndex + 1}` }),
                this.el("td", { text: r.labels.ferr }),
                this.el("td", { text: r.labels.canal }),
                this.el("td", { class: "utm-mono", text: r.campaign && !r.blocked.length ? r.campaign : (r.campaign || "—") }),
                this.el("td", { class: "utm-mono" + (r.ok ? "" : " utm-error-text"), text: r.ok ? r.deepLink : problem }),
                this.el("td", {}, [copyBtn])
            ]));

        });

        const okCount = results.filter(r => r.ok).length;

        const badCount = results.length - okCount;

        const summary = document.getElementById("utmBatchSummary");

        summary.textContent = results.length
            ? `${okCount} link(s) pronto(s)` + (badCount ? ` · ${badCount} com problema (em vermelho, não entram na cópia nem no arquivo)` : "")
            : "";

        summary.classList.toggle("utm-error-text", badCount > 0);

        document.getElementById("utmBatchCopyAllBtn").disabled = okCount === 0;

        document.getElementById("utmBatchXlsBtn").disabled = okCount === 0;

    },

    batchRows() {

        return this._batchResults.filter(r => r.ok).map(r => ({

            urlBase: r.urlBase,
            ferramenta: r.labels.ferr,
            canal: r.labels.canal,
            elemento: r.labels.elem,
            formato: r.labels.fmt,
            source: r.source,
            medium: r.medium,
            content: r.content,
            campaign: r.campaign,
            deepLink: r.deepLink

        }));

    },

    copyBatch(btn) {

        const rows = this.batchRows();

        if (!rows.length) return;

        const header = ["Ferramenta", "Canal de veiculação", "utm_content", "Nome da campanha", "Deep link"];

        const lines = [header.join("\t")].concat(
            rows.map(r => [r.ferramenta, r.canal, r.content, r.campaign, r.deepLink].join("\t"))
        );

        this.copyText(lines.join("\n"), btn);

    },

    escapeHtml(text) {

        return String(text == null ? "" : text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");

    },

    downloadBatchXls() {

        const rows = this.batchRows();

        if (!rows.length) return;

        const head = ["URL base", "Ferramenta", "Canal de veiculação", "Elemento", "Formato",
            "utm_source", "utm_medium", "utm_content", "Nome da campanha", "Deep link"];

        const cell = v => `<td style="mso-number-format:'\\@'">${this.escapeHtml(v)}</td>`;

        const html =
            "<html><head><meta charset=\"utf-8\"></head><body><table border=\"1\">" +
            "<tr>" + head.map(h => `<th>${this.escapeHtml(h)}</th>`).join("") + "</tr>" +
            rows.map(r => "<tr>" + [r.urlBase, r.ferramenta, r.canal, r.elemento, r.formato,
                r.source, r.medium, r.content, r.campaign, r.deepLink].map(cell).join("") + "</tr>").join("") +
            "</table></body></html>";

        const blob = new Blob(["\ufeff" + html], { type: "application/vnd.ms-excel" });

        const url = URL.createObjectURL(blob);

        const a = document.createElement("a");

        const common = this.getCommon();

        a.href = url;

        a.download = `UTMs_${common.data || "links"}_${common.descricao || "lote"}.xls`;

        document.body.appendChild(a);

        a.click();

        document.body.removeChild(a);

        setTimeout(() => URL.revokeObjectURL(url), 1000);

    },

    /* ======================================================
       COPIAR
       Tenta o método síncrono (execCommand) primeiro — mesma
       estratégia do "Download de capas": a Clipboard API às
       vezes rejeita sem avisar dependendo da origem (ex.:
       GitHub Pages).
    ====================================================== */

    copyText(text, btn) {

        const finish = ok => this.flashButton(btn, ok ? "✔ Copiado!" : "Não foi possível copiar");

        if (this.copyWithTextarea(text)) {

            finish(true);

        }
        else if (navigator.clipboard && navigator.clipboard.writeText) {

            navigator.clipboard.writeText(text)
                .then(() => finish(true))
                .catch(() => finish(false));

        }
        else {

            finish(false);

        }

    },

    copyWithTextarea(text) {

        const textarea = document.createElement("textarea");

        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";

        document.body.appendChild(textarea);

        textarea.select();

        let ok = false;

        try {

            ok = document.execCommand("copy");

        }
        catch (error) {

            ok = false;

        }

        document.body.removeChild(textarea);

        return ok;

    },

    flashButton(btn, text) {

        if (!btn.dataset.label) btn.dataset.label = btn.textContent;

        btn.textContent = text;

        clearTimeout(btn._utmTimer);

        btn._utmTimer = setTimeout(() => {

            btn.textContent = btn.dataset.label;

        }, 1800);

    }

};
