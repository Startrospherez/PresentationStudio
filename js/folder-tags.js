/* ============================================================================
 * ProSwitch Studio — V28: Folder-Level Tags & Synonyms (Offline-First Module)
 * - Stores tags inside state.folderMeta[folderPath].tags (auto-saved in index.json)
 * - Inherits parent folder tags down to all child folders & media items
 * - Powers Ctrl+F instant search, Folder Tree auto-expand & Voice Slide Suggest
 * ============================================================================ */

(function () {
    'use strict';

    let _folderTagsCacheRev = 0;
    const _effectiveTagsCache = new Map();
    const _effectiveTextCache = new Map();

    // Modal state
    let _modalFolderPath = '';
    let _modalDraftTags = [];
    let _modalInitialized = false;

    function normPath(rawPath) {
        if (!rawPath) return '';
        if (typeof normalizeFolderPath === 'function') {
            return normalizeFolderPath(rawPath);
        }
        return String(rawPath).trim();
    }

    function escHtml(str) {
        if (typeof escapeFolderHtml === 'function') {
            return escapeFolderHtml(str);
        }
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Parse raw tag input (string or array) into clean, unique tag list.
     * Supports space, comma, Thai comma/semicolon, pipe, or newline separators.
     */
    function parseFolderTagInput(raw) {
        const pieces = [];
        if (Array.isArray(raw)) {
            raw.forEach(item => {
                if (typeof item === 'string') {
                    item.split(/[\s,;|、\r\n]+/).forEach(p => { if (p) pieces.push(p); });
                }
            });
        } else if (typeof raw === 'string') {
            raw.split(/[\s,;|、\r\n]+/).forEach(p => { if (p) pieces.push(p); });
        }

        const seen = new Set();
        const result = [];
        for (const p of pieces) {
            const clean = p.trim();
            if (!clean) continue;
            const key = clean.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            result.push(clean);
        }
        return result;
    }

    function invalidateFolderTagsCache() {
        _folderTagsCacheRev += 1;
        _effectiveTagsCache.clear();
        _effectiveTextCache.clear();
    }

    function getFolderOwnTags(folderPath) {
        const fp = normPath(folderPath);
        if (!fp || (typeof FOLDER_ALL_LABEL !== 'undefined' && fp === FOLDER_ALL_LABEL)) return [];
        const meta = (typeof state !== 'undefined' && state.folderMeta) ? state.folderMeta[fp] : null;
        if (!meta || !meta.tags) return [];
        return parseFolderTagInput(meta.tags);
    }

    /**
     * Collect tags inherited from strictly ancestor parent folders.
     * Returns [{ tag, fromPath, fromName }, ...]
     */
    function getFolderInheritedTags(folderPath) {
        const fp = normPath(folderPath);
        if (!fp || (typeof FOLDER_ALL_LABEL !== 'undefined' && fp === FOLDER_ALL_LABEL)) return [];
        if (typeof getFolderAncestorPaths !== 'function') return [];

        const ancestors = getFolderAncestorPaths(fp);
        if (!ancestors || ancestors.length === 0) return [];

        const ownLower = new Set(getFolderOwnTags(fp).map(t => t.toLowerCase()));
        const seen = new Set(ownLower);
        const inherited = [];

        for (const ancPath of ancestors) {
            const ancTags = getFolderOwnTags(ancPath);
            if (!ancTags.length) continue;
            const segs = typeof splitFolderSegments === 'function' ? splitFolderSegments(ancPath) : [ancPath];
            const fromName = segs.length ? segs[segs.length - 1] : ancPath;
            for (const tag of ancTags) {
                const lower = tag.toLowerCase();
                if (seen.has(lower)) continue;
                seen.add(lower);
                inherited.push({ tag, fromPath: ancPath, fromName });
            }
        }
        return inherited;
    }

    /**
     * Returns deduplicated array of own tags + inherited parent folder tags.
     */
    function getEffectiveFolderTags(folderPath) {
        const fp = normPath(folderPath);
        if (!fp || (typeof FOLDER_ALL_LABEL !== 'undefined' && fp === FOLDER_ALL_LABEL)) return [];

        const cacheKey = `${_folderTagsCacheRev}|${fp}`;
        if (_effectiveTagsCache.has(cacheKey)) {
            return _effectiveTagsCache.get(cacheKey);
        }

        const own = getFolderOwnTags(fp);
        const inherited = getFolderInheritedTags(fp).map(x => x.tag);
        const combined = own.concat(inherited);
        _effectiveTagsCache.set(cacheKey, combined);
        return combined;
    }

    /**
     * Returns space-joined effective tags string for fast Ctrl+F / Voice matching.
     */
    function getFolderTagsSearchText(folderPath) {
        const fp = normPath(folderPath);
        if (!fp || (typeof FOLDER_ALL_LABEL !== 'undefined' && fp === FOLDER_ALL_LABEL)) return '';

        const cacheKey = `${_folderTagsCacheRev}|${fp}`;
        if (_effectiveTextCache.has(cacheKey)) {
            return _effectiveTextCache.get(cacheKey);
        }

        const txt = getEffectiveFolderTags(fp).join(' ');
        _effectiveTextCache.set(cacheKey, txt);
        return txt;
    }

    /**
     * Returns matched tags for displaying a subtle "🏷️ <tag>" match pill in Folder Tree / Cards
     * when the search query hits via folder tags (prioritizing keywords not already in folderPath).
     */
    function findMatchedFolderTags(folderPath, keywords) {
        if (!Array.isArray(keywords) || keywords.length === 0) return [];
        const fp = normPath(folderPath);
        if (!fp) return [];

        const effectiveTags = getEffectiveFolderTags(fp);
        if (!effectiveTags.length) return [];

        const lowerPath = fp.toLowerCase();
        const tagOnlyKeywords = keywords.filter(kw => kw && !lowerPath.includes(kw));
        const activeKeywords = tagOnlyKeywords.length > 0 ? tagOnlyKeywords : [];
        if (activeKeywords.length === 0) return [];

        const matched = [];
        for (const tag of effectiveTags) {
            const lowerTag = tag.toLowerCase();
            if (activeKeywords.some(kw => lowerTag.includes(kw))) {
                matched.push(tag);
            }
        }
        return matched;
    }

    /**
     * Save tags into state.folderMeta[folderPath], invalidate cache, persist to localStorage & index.json.
     */
    function setFolderTags(folderPath, rawTags) {
        const fp = normPath(folderPath);
        if (!fp || (typeof FOLDER_ALL_LABEL !== 'undefined' && fp === FOLDER_ALL_LABEL)) return [];

        const cleanTags = parseFolderTagInput(rawTags);
        if (typeof state !== 'undefined') {
            if (!state.folderMeta) state.folderMeta = {};
            if (!state.folderMeta[fp]) {
                state.folderMeta[fp] = { starred: false, count: 0, lastUsedAt: 0 };
            }
            if (cleanTags.length > 0) {
                state.folderMeta[fp].tags = cleanTags;
            } else {
                delete state.folderMeta[fp].tags;
            }
        }

        invalidateFolderTagsCache();

        if (typeof saveUsageMetaV20 === 'function') saveUsageMetaV20();
        if (typeof renderFolderTrees === 'function') renderFolderTrees();
        if (typeof renderMediaList === 'function') renderMediaList();
        if (typeof state !== 'undefined' && state.sorterOpen && typeof renderAllSlidesSorterGrid === 'function') {
            renderAllSlidesSorterGrid();
        }
        return cleanTags;
    }

    /* ========================================================================
     * GLASSMORPHIC FOLDER TAGS MODAL UI
     * ======================================================================== */

    function ensureFolderTagsModalDom() {
        if (_modalInitialized && document.getElementById('folderTagsModalOverlay')) return;
        _modalInitialized = true;

        const overlay = document.createElement('div');
        overlay.id = 'folderTagsModalOverlay';
        overlay.className = 'ftag-modal-overlay hidden';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'ftagModalTitle');

        overlay.innerHTML = `
            <div class="ftag-modal-card" id="folderTagsModalCard">
                <div class="ftag-modal-header">
                    <div class="ftag-modal-title-wrap">
                        <span class="ftag-modal-icon">🏷️</span>
                        <div class="ftag-modal-heading">
                            <div id="ftagModalTitle" class="ftag-modal-title">คำค้น / คำพ้องระดับโฟลเดอร์</div>
                            <div id="ftagModalSubpath" class="ftag-modal-subpath"></div>
                        </div>
                    </div>
                    <button type="button" id="ftagModalCloseBtn" class="ftag-modal-close" title="ปิด (Esc)">✕</button>
                </div>

                <div class="ftag-modal-body">
                    <div id="ftagInheritedSection" class="ftag-inherited-box hidden">
                        <div class="ftag-inherited-label">รับคำค้นต่อจากโฟลเดอร์แม่ (ค้นเจออัตโนมัติ):</div>
                        <div id="ftagInheritedList" class="ftag-inherited-list"></div>
                    </div>

                    <div class="ftag-section-head">
                        <label for="folderTagsQuickInput" class="ftag-section-label">คำค้น / คำเรียกปากเปล่าของโฟลเดอร์นี้</label>
                        <button type="button" id="ftagClearAllBtn" class="ftag-clear-btn hidden" title="ล้างคำค้นทั้งหมดของโฟลเดอร์นี้">ล้างทั้งหมด</button>
                    </div>

                    <div id="ftagChipsWrap" class="ftag-chips-wrap"></div>

                    <div class="ftag-input-row">
                        <input
                            type="text"
                            id="folderTagsQuickInput"
                            class="ftag-input"
                            placeholder="พิมพ์คำพ้อง เช่น ราชคฤห์ พระเทวทัต กลิ้งหิน (คั่นด้วยเว้นวรรค หรือ ,)"
                            autocomplete="off"
                            spellcheck="false"
                        />
                        <button type="button" id="ftagAddBtn" class="ftag-add-btn">+ เพิ่ม</button>
                    </div>
                    <div class="ftag-tip">
                        กด <kbd>Enter</kbd> หรือ <kbd>,</kbd> เพื่อเพิ่มเป็นป้ายคำ • กด <kbd>Ctrl+Enter</kbd> เพื่อบันทึกทันที • ใช้ค้นเจอทั้งโฟลเดอร์ (รวมโฟลเดอร์ย่อย) และช่วยแนะนำสไลด์ด้วยเสียง
                    </div>
                </div>

                <div class="ftag-modal-footer">
                    <span class="ftag-footer-note">บันทึกอัตโนมัติลง index.json (พกพาข้ามเครื่องได้)</span>
                    <div class="ftag-footer-actions">
                        <button type="button" id="ftagCancelBtn" class="ftag-btn-secondary">ยกเลิก</button>
                        <button type="button" id="ftagSaveBtn" class="ftag-btn-primary">💾 บันทึกคำค้น</button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Backdrop click closes modal
        overlay.addEventListener('mousedown', (e) => {
            if (e.target === overlay) closeFolderTagsModal();
        });

        // Prevent ProSwitch global hotkeys while modal is open
        overlay.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
                e.preventDefault();
                closeFolderTagsModal();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                saveAndCloseFolderTagsModal();
            }
        });

        const inputEl = document.getElementById('folderTagsQuickInput');
        const addBtn = document.getElementById('ftagAddBtn');
        const clearBtn = document.getElementById('ftagClearAllBtn');
        const closeBtn = document.getElementById('ftagModalCloseBtn');
        const cancelBtn = document.getElementById('ftagCancelBtn');
        const saveBtn = document.getElementById('ftagSaveBtn');

        const commitInputToDraft = () => {
            const val = inputEl.value.trim();
            if (!val) return false;
            const added = parseFolderTagInput(val);
            if (!added.length) return false;
            const seen = new Set(_modalDraftTags.map(t => t.toLowerCase()));
            for (const t of added) {
                const low = t.toLowerCase();
                if (!seen.has(low)) {
                    seen.add(low);
                    _modalDraftTags.push(t);
                }
            }
            inputEl.value = '';
            renderDraftChips();
            return true;
        };

        inputEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                if (inputEl.value.trim()) {
                    commitInputToDraft();
                } else {
                    saveAndCloseFolderTagsModal();
                }
            } else if (e.key === ',' || e.key === ';') {
                e.preventDefault();
                commitInputToDraft();
            } else if (e.key === 'Backspace' && !inputEl.value && _modalDraftTags.length > 0) {
                _modalDraftTags.pop();
                renderDraftChips();
            }
        });

        addBtn.addEventListener('click', () => {
            commitInputToDraft();
            inputEl.focus();
        });

        clearBtn.addEventListener('click', () => {
            _modalDraftTags = [];
            renderDraftChips();
            inputEl.focus();
        });

        closeBtn.addEventListener('click', closeFolderTagsModal);
        cancelBtn.addEventListener('click', closeFolderTagsModal);
        saveBtn.addEventListener('click', saveAndCloseFolderTagsModal);
    }

    function renderDraftChips() {
        const wrap = document.getElementById('ftagChipsWrap');
        const clearBtn = document.getElementById('ftagClearAllBtn');
        if (!wrap) return;

        if (clearBtn) {
            clearBtn.classList.toggle('hidden', _modalDraftTags.length === 0);
        }

        if (_modalDraftTags.length === 0) {
            wrap.innerHTML = `<span class="ftag-empty-hint">ยังไม่มีคำค้น — พิมพ์คำเรียกปากเปล่าหรือชื่อเรื่องด้านล่างได้เลย</span>`;
            return;
        }

        wrap.innerHTML = '';
        _modalDraftTags.forEach((tag, idx) => {
            const chip = document.createElement('span');
            chip.className = 'ftag-chip';
            chip.innerHTML = `
                <span class="ftag-chip-text">${escHtml(tag)}</span>
                <button type="button" class="ftag-chip-del" data-del-idx="${idx}" title="ลบคำค้นนี้">✕</button>
            `;
            chip.querySelector('.ftag-chip-del').addEventListener('click', () => {
                _modalDraftTags.splice(idx, 1);
                renderDraftChips();
                document.getElementById('folderTagsQuickInput')?.focus();
            });
            wrap.appendChild(chip);
        });
    }

    function openFolderTagsModal(folderPath) {
        const fp = normPath(folderPath);
        if (!fp || (typeof FOLDER_ALL_LABEL !== 'undefined' && fp === FOLDER_ALL_LABEL)) return;

        ensureFolderTagsModalDom();
        _modalFolderPath = fp;
        _modalDraftTags = getFolderOwnTags(fp);

        const overlay = document.getElementById('folderTagsModalOverlay');
        const titleEl = document.getElementById('ftagModalTitle');
        const subEl = document.getElementById('ftagModalSubpath');
        const inhSec = document.getElementById('ftagInheritedSection');
        const inhList = document.getElementById('ftagInheritedList');
        const inputEl = document.getElementById('folderTagsQuickInput');

        const segs = typeof splitFolderSegments === 'function' ? splitFolderSegments(fp) : [fp];
        const leafName = segs.length ? segs[segs.length - 1] : fp;
        const fileCount = typeof getFolderQueueableItems === 'function' ? getFolderQueueableItems(fp).length : 0;

        if (titleEl) titleEl.textContent = `คำค้นโฟลเดอร์: ${leafName}`;
        if (subEl) {
            const crumb = segs.length > 1 ? segs.join(' › ') : 'โฟลเดอร์หลัก';
            subEl.textContent = `${crumb} • ${fileCount} ไฟล์`;
        }

        const inherited = getFolderInheritedTags(fp);
        if (inhSec && inhList) {
            if (inherited.length > 0) {
                inhSec.classList.remove('hidden');
                inhList.innerHTML = '';
                inherited.forEach(item => {
                    const pill = document.createElement('button');
                    pill.type = 'button';
                    pill.className = 'ftag-inherited-pill';
                    pill.title = `รับมาจากโฟลเดอร์แม่ "${item.fromPath}" (คลิกเพื่อแก้ไขคำค้นโฟลเดอร์แม่)`;
                    pill.textContent = `${item.tag}`;
                    pill.addEventListener('click', () => {
                        openFolderTagsModal(item.fromPath);
                    });
                    inhList.appendChild(pill);
                });
            } else {
                inhSec.classList.add('hidden');
                inhList.innerHTML = '';
            }
        }

        renderDraftChips();
        if (inputEl) inputEl.value = '';
        overlay.classList.remove('hidden');

        setTimeout(() => {
            inputEl?.focus();
        }, 30);
    }

    function closeFolderTagsModal() {
        const overlay = document.getElementById('folderTagsModalOverlay');
        if (overlay) overlay.classList.add('hidden');
        _modalFolderPath = '';
    }

    function saveAndCloseFolderTagsModal() {
        if (!_modalFolderPath) return;
        const inputEl = document.getElementById('folderTagsQuickInput');
        const pending = inputEl ? parseFolderTagInput(inputEl.value) : [];
        const finalTags = parseFolderTagInput(_modalDraftTags.concat(pending));
        const targetPath = _modalFolderPath;
        const saved = setFolderTags(targetPath, finalTags);
        closeFolderTagsModal();

        if (typeof showToast === 'function') {
            const segs = typeof splitFolderSegments === 'function' ? splitFolderSegments(targetPath) : [targetPath];
            const leaf = segs.length ? segs[segs.length - 1] : targetPath;
            if (saved.length > 0) {
                showToast(`🏷️ บันทึกคำค้น ${saved.length} คำให้โฟลเดอร์ "${leaf}" เรียบร้อย`);
            } else {
                showToast(`🏷️ ล้างคำค้นของโฟลเดอร์ "${leaf}" เรียบร้อย`);
            }
        }
    }

    // Expose clean global helpers for index.html integration
    window.parseFolderTagInput = parseFolderTagInput;
    window.invalidateFolderTagsCache = invalidateFolderTagsCache;
    window.getFolderOwnTags = getFolderOwnTags;
    window.getFolderInheritedTags = getFolderInheritedTags;
    window.getEffectiveFolderTags = getEffectiveFolderTags;
    window.getFolderTagsSearchText = getFolderTagsSearchText;
    window.findMatchedFolderTags = findMatchedFolderTags;
    window.setFolderTags = setFolderTags;
    window.openFolderTagsModal = openFolderTagsModal;
    window.closeFolderTagsModal = closeFolderTagsModal;
})();
