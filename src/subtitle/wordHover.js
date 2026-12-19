import { apiMicrosoftDict, apiTranslate } from "../apis/index.js";
import { normalizeHoverLookupCloseDelay } from "./modes";
import { logger } from "../libs/log.js";
import { trustedTypesHelper } from "../libs/trustedTypes.js";
import {
  createFavoriteButton,
  saveFavoriteWordIfMissing,
} from "./favoriteWords.js";

/**
 * 动态向网页 document.head 中注入生词 hover 及详情气泡弹窗所需的 CSS 样式
 */
export const addWordHoverStyles = () => {
  // 如果已经注入过该样式表，直接返回，避免重复创建
  if (document.getElementById("kiss-word-hover-styles")) return;

  const style = document.createElement("style");
  style.id = "kiss-word-hover-styles";
  style.textContent = `
    /* 鼠标 hover 的单词样式：呈现下划线，指示可点击查词 */
    .kiss-word-hover {
      cursor: pointer;
      text-decoration: underline;
      text-decoration-color: #7dd3fc;
      text-decoration-thickness: 1.5px;
      text-underline-offset: 3px;
    }

    /* 查词气泡弹窗主体样式 */
    .kiss-word-tooltip {
      position: fixed;
      user-select: text;
      -webkit-user-select: text;
      pointer-events: auto;
      background: rgba(15, 23, 42, 0.9);
      color: #f1f5f9;
      border-radius: 10px;
      padding: 10px 13px;
      font-size: 13px;
      line-height: 1.5;
      z-index: 2147483647;
      max-width: 280px;
      word-wrap: break-word;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.32);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border: 0.5px solid rgba(255, 255, 255, 0.12);
      font-family: "Inter", "Rubik", system-ui, -apple-system, sans-serif;
    }

    /* 气泡弹窗头部（包含单词名和关闭按钮） */
    .kiss-word-tooltip-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 5px;
      font-weight: 600;
      font-size: 14px;
      letter-spacing: -0.01em;
      color: #f8fafc;
    }

    /* 关闭气泡弹窗的 X 按钮 */
    .kiss-word-tooltip-close {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 16px;
      padding: 0;
      margin-left: 8px;
      width: 20px;
      height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
    }

    .kiss-word-tooltip-close:hover {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.1);
    }

    /* 释义加载中状态文案 */
    .kiss-word-loading {
      color: #94a3b8;
      font-size: 12px;
    }

    /* 单词词性释义行 */
    .kiss-word-definition {
      margin: 3px 0;
      color: #cbd5e1;
      line-height: 1.45;
    }

    /* 词性前缀标记（如 n. / v. 等） */
    .kiss-word-pos {
      color: #7dd3fc;
      font-weight: 600;
    }

    /* 音标字符样式 */
    .kiss-word-phonetic {
      color: #94a3b8;
      font-size: 12px;
      margin-bottom: 4px;
      margin-right: 8px;
    }

    /* 例句包裹区 */
    .kiss-word-example {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 0.5px solid rgba(255, 255, 255, 0.1);
    }

    .kiss-word-example-title {
      font-weight: 600;
      font-size: 11px;
      color: #94a3b8;
      margin-bottom: 4px;
    }

    /* 例句英文正文 */
    .kiss-word-example-sentence {
      margin-bottom: 2px;
      color: #e2e8f0;
    }

    /* 例句中文翻译 */
    .kiss-word-example-translation {
      color: #94a3b8;
      font-style: italic;
    }

    /* 翻译语言方向徽章 */
    .kiss-word-lang-badge {
      font-size: 10px;
      font-weight: 500;
      color: #94a3b8;
      margin-left: 6px;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.06);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .kiss-word-translation {
      font-family: "Rubik", "Inter", system-ui, sans-serif;
      font-size: 15px;
      font-weight: 500;
      line-height: 1.5;
      color: #f8fafc;
      margin-top: 2px;
      unicode-bidi: plaintext;
    }

    .kiss-word-dict-section {
      margin-top: 8px;
      padding-top: 7px;
      border-top: 0.5px solid rgba(255, 255, 255, 0.1);
      font-size: 12px;
      color: #cbd5e1;
    }

    .kiss-word-dict-pos {
      display: inline-block;
      color: #7dd3fc;
      font-weight: 600;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-right: 5px;
    }

    .kiss-word-dict-example {
      color: #94a3b8;
      font-style: italic;
      font-size: 11.5px;
      margin-top: 2px;
    }
  `;
  document.head.appendChild(style);
};

/**
 * 使用正则表达式，将英文字幕文本中的每一个独立英文单词（包括带单引号/撇号的如 it's）使用 span 标签包裹。
 *
 * @param {string} text - 原文字幕字符串
 * @returns {string} 替换为带 span 标签的 HTML 字符串
 */
export function wrapWordsWithSpans(text) {
  return String(text || "").replace(
    /(\p{L}+(?:['’]\p{L}+)*)/gu,
    '<span class="kiss-subtitle-word" data-word="$1">$1</span>'
  );
}

const isChineseLang = (lang) =>
  typeof lang === "string" && /^zh(?:-|$)/i.test(lang.trim());

const isEnglishLang = (lang) =>
  typeof lang === "string" && /^en(?:-|$)/i.test(lang.trim());

const fetchFreeDictEntry = async (word, fromLang) => {
  if (!isEnglishLang(fromLang) && !/^[a-zA-Z'’-]+$/.test(word)) return null;
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const entry = Array.isArray(data) ? data[0] : null;
    if (!entry) return null;
    const phonetic =
      entry.phonetic ||
      entry.phonetics?.find((p) => p?.text)?.text ||
      "";
    const defs = [];
    for (const meaning of entry.meanings || []) {
      const firstDef = meaning.definitions?.[0];
      if (!firstDef?.definition) continue;
      defs.push({
        pos: meaning.partOfSpeech || "",
        definition: firstDef.definition,
        example: firstDef.example || "",
      });
      if (defs.length >= 2) break;
    }
    return defs.length || phonetic ? { phonetic, defs } : null;
  } catch {
    return null;
  }
};

export class WordTooltipController {
  constructor({
    getVideoContainer,
    getTimestamp,
    getTranslationConfig = null,
    autoFavWord = false,
    i18n = (key, defaultText = key) => defaultText,
    closeDelay = 2,
    onClose = () => {},
  }) {
    this.getVideoContainer = getVideoContainer;
    this.getTimestamp = getTimestamp;
    this.getTranslationConfig = getTranslationConfig;
    this.autoFavWord = autoFavWord;
    this.i18n = i18n;
    this.closeDelayMs = normalizeHoverLookupCloseDelay(closeDelay) * 1000;
    this.onClose = onClose;
    this.tooltipEl = null;
    this.openTimeout = null;
    this.closeTimeout = null;
    this.activeWordEl = null;
    this.currentWord = null;
    this.inTooltip = false;
    this.destroyed = false;
    this.listeners = new AbortController();
    this.attachedSpans = new WeakSet();
    document.addEventListener(
      "fullscreenchange",
      () => {
        if (this.isOpen)
          (document.fullscreenElement || document.body).appendChild(
            this.tooltipEl
          );
      },
      { signal: this.listeners.signal }
    );
  }

  get isOpen() {
    return !!this.tooltipEl?.isConnected;
  }

  get isPanelInteractionActive() {
    return this.isOpen && (this.inTooltip || this.closeTimeout !== null);
  }

  attachSpanListeners(root, getTimestamp = this.getTimestamp) {
    if (!root || this.destroyed) return;
    root.querySelectorAll(".kiss-subtitle-word").forEach((span) => {
      if (this.attachedSpans.has(span)) return;
      span.addEventListener(
        "pointerenter",
        (event) => this.#handleWordHover(event, getTimestamp),
        { signal: this.listeners.signal }
      );
      span.addEventListener(
        "pointerleave",
        (event) => this.#handleWordHoverOut(event),
        { signal: this.listeners.signal }
      );
      this.attachedSpans.add(span);
    });
  }

  destroy() {
    this.destroyed = true;
    this.listeners.abort();
    this.clearHoverState();
  }

  #cancelTimers() {
    clearTimeout(this.openTimeout);
    clearTimeout(this.closeTimeout);
    this.openTimeout = this.closeTimeout = null;
  }

  clearHoverState() {
    this.activeWordEl?.classList.remove("kiss-word-hover");
    this.activeWordEl = null;
    this.hideWordTooltip();
  }

  #handleWordHover(event, getTimestamp) {
    const target = event.currentTarget;
    this.#cancelTimers();
    this.activeWordEl?.classList.remove("kiss-word-hover");
    target.classList.add("kiss-word-hover");
    this.activeWordEl = target;
    if (this.isOpen && this.currentWord === target.dataset.word) return;
    const lineRole = target.closest?.("[data-kiss-line]")?.dataset.kissLine;
    this.openTimeout = setTimeout(() => {
      this.openTimeout = null;
      void this.showWordTooltip(target.dataset.word, {
        timestamp: getTimestamp?.() ?? 0,
        sourceEl: target,
        lineRole,
      });
    }, 300);
  }

  #handleWordHoverOut(event) {
    const target = event.currentTarget;
    target.classList.remove("kiss-word-hover");
    if (this.activeWordEl === target) this.activeWordEl = null;
    this.#cancelTimers();
    if (
      event.relatedTarget instanceof Node &&
      this.tooltipEl?.contains(event.relatedTarget)
    )
      return;
    if (!this.isOpen || this.inTooltip) return;
    if (this.closeDelayMs === 0) this.hideWordTooltip(event.relatedTarget);
    else
      this.closeTimeout = setTimeout(
        () => this.hideWordTooltip(),
        this.closeDelayMs
      );
  }

  async showWordTooltip(
    word,
    { timestamp = 0, sourceEl = null, lineRole = null } = {}
  ) {
    if (this.destroyed) return;
    this.#cancelTimers();
    this.tooltipEl?.remove();
    this.inTooltip = false;
    this.currentWord = word;
    this.tooltipEl = document.createElement("div");
    const tooltip = this.tooltipEl;
    const current = () =>
      !this.destroyed && this.tooltipEl === tooltip && tooltip.isConnected;
    tooltip.addEventListener(
      "pointerenter",
      () => {
        this.inTooltip = true;
        clearTimeout(this.closeTimeout);
        this.closeTimeout = null;
      },
      { signal: this.listeners.signal }
    );
    tooltip.addEventListener(
      "pointerleave",
      (event) => this.hideWordTooltip(event.relatedTarget),
      { signal: this.listeners.signal }
    );
    tooltip.addEventListener(
      "click",
      (event) => {
        if (event.target.closest(".kiss-word-tooltip-close")) {
          event.stopPropagation();
          this.hideWordTooltip();
        }
      },
      { signal: this.listeners.signal }
    );
    this.tooltipEl.className = "kiss-word-tooltip";
    this.tooltipEl.innerHTML = trustedTypesHelper.createHTML(
      `<div class="kiss-word-tooltip-header"><span>${word}</span><button class="kiss-word-tooltip-close" type="button">×</button></div><div class="kiss-word-loading">Looking up...</div>`
    );

    this.tooltipEl.style.maxWidth = "280px";
    this.tooltipEl.style.maxHeight = "320px";
    this.tooltipEl.style.overflow = "auto";
    (document.fullscreenElement || document.body).appendChild(this.tooltipEl);
    this.#positionTooltip(sourceEl);

    try {
      const transConfig = this.getTranslationConfig?.();
      const hasNonChineseTarget =
        transConfig?.toLang && !isChineseLang(transConfig.toLang);

      if (hasNonChineseTarget) {
        const isFromTranslation = lineRole === "translation";
        const effectiveFrom =
          isFromTranslation && transConfig.toLang
            ? transConfig.toLang
            : transConfig.fromLang || "auto";
        const effectiveTo =
          isFromTranslation &&
          transConfig.fromLang &&
          transConfig.fromLang !== "auto"
            ? transConfig.fromLang
            : transConfig.toLang;

        const [res, dictEntry] = await Promise.all([
          apiTranslate({
            text: word,
            fromLang: effectiveFrom,
            toLang: effectiveTo,
            apiSetting: transConfig.apiSetting,
            useCache: true,
            translateVariants: transConfig.translateVariants ?? true,
          }),
          fetchFreeDictEntry(word, effectiveFrom),
        ]);
        if (!current()) return;

        const translated = res?.trText?.trim() || "";
        const wordData = {
          timestamp,
          phonetic: dictEntry?.phonetic || "",
          definition: translated,
          examples: [],
        };
        this.#dispatchAddWord({
          word,
          phonetic: dictEntry?.phonetic || "",
          definition: translated,
          examples: [],
          timestamp,
        });
        if (this.autoFavWord && translated) {
          await saveFavoriteWordIfMissing(word, wordData);
        }
        if (!current()) return;
        this.#renderTranslationResult(
          word,
          translated,
          effectiveFrom,
          effectiveTo,
          wordData,
          dictEntry
        );
        this.#positionTooltip(sourceEl);
        return;
      }

      const dictResult = await apiMicrosoftDict(word);
      if (!current()) return;
      const { phonetic, definition, examples } =
        this.#extractDictionaryData(dictResult);

      this.#dispatchAddWord({
        word,
        phonetic,
        definition,
        examples,
        timestamp,
      });
      const wordData = { timestamp, phonetic, definition, examples };
      const hasDictionaryResult = Boolean(
        dictResult && (dictResult.trs || dictResult.aus || dictResult.sentences)
      );
      if (this.autoFavWord && hasDictionaryResult) {
        await saveFavoriteWordIfMissing(word, wordData);
      }
      if (!current()) return;
      this.#renderDictionaryResult(word, dictResult, wordData);
    } catch (error) {
      if (!current()) return;
      logger
        .child("subtitle")
        .warn("Dictionary lookup failed for word:", word, error);
      this.#dispatchAddWord({
        word,
        phonetic: "",
        definition: "",
        examples: [],
        timestamp,
      });

      if (this.tooltipEl) {
        const header = document.createElement("div");
        header.className = "kiss-word-tooltip-header";
        const wordSpan = document.createElement("span");
        wordSpan.textContent = word;
        const closeBtn = document.createElement("button");
        closeBtn.className = "kiss-word-tooltip-close";
        closeBtn.type = "button";
        closeBtn.textContent = "×";
        header.appendChild(wordSpan);
        header.appendChild(closeBtn);
        const errDiv = document.createElement("div");
        errDiv.className = "kiss-word-definition";
        errDiv.textContent =
          error?.message || "Failed to load definition";
        this.tooltipEl.replaceChildren(header, errDiv);
        this.#addFavoriteButton(word, { timestamp });
      }
    }
  }

  #positionTooltip(sourceEl) {
    if (!this.tooltipEl) return;
    const tooltipRect = this.tooltipEl.getBoundingClientRect();
    const tooltipWidth = tooltipRect.width || 240;
    const tooltipHeight = tooltipRect.height || 64;
    const gap = 10;
    const margin = 10;

    if (sourceEl?.isConnected) {
      const wordRect = sourceEl.getBoundingClientRect();
      const centeredLeft = wordRect.left + wordRect.width / 2 - tooltipWidth / 2;
      const maxLeft = window.innerWidth - tooltipWidth - margin;
      const left = Math.min(maxLeft, Math.max(margin, centeredLeft));

      let top = wordRect.top - tooltipHeight - gap;
      if (top < margin) {
        top = Math.min(
          window.innerHeight - tooltipHeight - margin,
          wordRect.bottom + gap
        );
      }
      this.tooltipEl.style.left = `${left}px`;
      this.tooltipEl.style.top = `${Math.max(margin, top)}px`;
      return;
    }

    const videoContainer = this.getVideoContainer?.();
    if (videoContainer) {
      const containerRect = videoContainer.getBoundingClientRect();
      const left = containerRect.right - tooltipWidth - 24;
      const top = containerRect.top + 20;
      const maxLeft = window.innerWidth - tooltipWidth - margin;
      this.tooltipEl.style.left = `${Math.min(maxLeft, Math.max(margin, left))}px`;
      this.tooltipEl.style.top = `${Math.max(margin, top)}px`;
    }
  }

  hideWordTooltip(relatedTarget = null) {
    this.#cancelTimers();
    const wasOpen = !!this.tooltipEl;
    this.tooltipEl?.remove();
    this.tooltipEl = null;
    this.currentWord = null;
    this.inTooltip = false;
    if (wasOpen && !this.destroyed) this.onClose({ relatedTarget });
  }

  #renderTranslationResult(
    word,
    translated,
    fromLang,
    toLang,
    wordData,
    dictEntry = null
  ) {
    if (!this.tooltipEl) return;
    const header = document.createElement("div");
    header.className = "kiss-word-tooltip-header";

    const titleWrap = document.createElement("span");
    const wordSpan = document.createElement("span");
    wordSpan.dir = "auto";
    wordSpan.textContent = word;
    titleWrap.appendChild(wordSpan);

    if (fromLang && toLang && fromLang !== "auto") {
      const badge = document.createElement("span");
      badge.className = "kiss-word-lang-badge";
      badge.textContent = `${fromLang} → ${toLang}`;
      titleWrap.appendChild(badge);
    }

    const closeBtn = document.createElement("button");
    closeBtn.className = "kiss-word-tooltip-close";
    closeBtn.type = "button";
    closeBtn.textContent = "×";

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    const nodes = [header];

    if (dictEntry?.phonetic) {
      const ph = document.createElement("div");
      ph.className = "kiss-word-phonetic";
      ph.textContent = dictEntry.phonetic;
      nodes.push(ph);
    }

    const body = document.createElement("div");
    body.dir = "auto";
    body.className = translated
      ? "kiss-word-translation"
      : "kiss-word-definition";
    body.textContent = translated || "No translation found";
    nodes.push(body);

    if (dictEntry?.defs?.length) {
      const section = document.createElement("div");
      section.className = "kiss-word-dict-section";
      for (const item of dictEntry.defs) {
        const row = document.createElement("div");
        row.className = "kiss-word-definition";
        if (item.pos) {
          const pos = document.createElement("span");
          pos.className = "kiss-word-dict-pos";
          pos.textContent = item.pos;
          row.appendChild(pos);
        }
        const defText = document.createElement("span");
        defText.textContent = item.definition;
        row.appendChild(defText);
        if (item.example) {
          const ex = document.createElement("div");
          ex.className = "kiss-word-dict-example";
          ex.textContent = `“${item.example}”`;
          row.appendChild(ex);
        }
        section.appendChild(row);
      }
      nodes.push(section);
    }

    this.tooltipEl.replaceChildren(...nodes);
    this.#addFavoriteButton(word, wordData);
  }

  #extractDictionaryData(dictResult) {
    let phonetic = "";
    if (dictResult && dictResult.aus) {
      const usPhonetic = dictResult.aus.find((au) => au.key === "美");
      if (usPhonetic && usPhonetic.phonetic) {
        phonetic = usPhonetic.phonetic;
      } else if (dictResult.aus.length > 0 && dictResult.aus[0].phonetic) {
        phonetic = dictResult.aus[0].phonetic;
      }
    }

    let definition = "";
    if (dictResult && dictResult.trs) {
      definition = dictResult.trs
        .slice(0, 3)
        .map((tr) => `${tr.pos ? tr.pos + " " : ""}${tr.def}`)
        .join("; ");
    }

    let examples = [];
    if (dictResult && dictResult.sentences) {
      examples = dictResult.sentences.slice(0, 2).map((sentence) => ({
        eng: sentence.eng,
        chs: sentence.chs,
      }));
    }

    return { phonetic, definition, examples };
  }

  #dispatchAddWord(detail) {
    document.dispatchEvent(new CustomEvent("kiss-add-word", { detail }));
  }

  #addFavoriteButton(word, data) {
    const header = this.tooltipEl?.querySelector(".kiss-word-tooltip-header");
    const closeButton = header?.querySelector(".kiss-word-tooltip-close");
    if (!header || !closeButton) return;

    header.insertBefore(
      createFavoriteButton({ word, data, i18n: this.i18n }),
      closeButton
    );
  }

  #renderDictionaryResult(word, dictResult, wordData) {
    if (
      dictResult &&
      (dictResult.trs || dictResult.aus || dictResult.sentences)
    ) {
      let content = `<div class="kiss-word-tooltip-header">
          <span>${word}</span>
          <button class="kiss-word-tooltip-close" type="button">×</button>
        </div>`;

      if (dictResult.aus && dictResult.aus.length > 0) {
        content += "<div>";
        dictResult.aus.forEach((au) => {
          if (au.phonetic) {
            content += `<span class="kiss-word-phonetic">${au.phonetic}</span>`;
          }
        });
        content += "</div>";
      }

      if (dictResult.trs) {
        dictResult.trs.slice(0, 3).forEach((tr) => {
          content += `<div class="kiss-word-definition">${tr.pos ? '<span class="kiss-word-pos">' + tr.pos + "</span> " : ""}${tr.def}</div>`;
        });
      }

      if (dictResult.sentences && dictResult.sentences.length > 0) {
        content += `<div class="kiss-word-example">
            <div class="kiss-word-example-title">例句</div>`;
        dictResult.sentences.slice(0, 2).forEach((sentence) => {
          content += `<div class="kiss-word-example-sentence">${sentence.eng}</div>
              <div class="kiss-word-example-translation">${sentence.chs}</div>`;
        });
        content += "</div>";
      }

      if (this.tooltipEl) {
        this.tooltipEl.innerHTML = trustedTypesHelper.createHTML(content);
        this.#addFavoriteButton(word, wordData);
      }
      return;
    }

    if (this.tooltipEl) {
      this.tooltipEl.innerHTML =
        trustedTypesHelper.createHTML(`<div class="kiss-word-tooltip-header">
          <span>${word}</span>
          <button class="kiss-word-tooltip-close" type="button">×</button>
        </div>
        <div class="kiss-word-definition">No definition found</div>`);
      this.#addFavoriteButton(word, wordData);
    }
  }
}
