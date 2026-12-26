/* ============================================================================
 * ProSwitch Studio — V29: Voice Slide Suggest (VSS) Floating 5-Card Overlay
 * - Toggle with Alt+V (language-agnostic physical KeyV)
 * - Auto-listens via Web Speech (Thai STT) without blocking screen
 * - Auto-dims cockpit & floats up to 5 glowing cards in 5 pentagon vertices
 * - Top-center independent search bar (Filename + Folder + Folder Tags V28 + Notes)
 * - Drill-down "Related / Similar Images" explorer with paging & back stack
 * - Also initializes PWA Window Controls Overlay (Option A) dynamic spacing
 * ============================================================================ */

(function () {
    'use strict';

    const VSS_MAX_CARDS = 5;
    const VSS_DISMISS_COOLDOWN_MS = 4500;

    // 5 vertices of a regular pentagon — Normal Mode (spacious large cards)
    const PENTAGON_SLOTS = [
        { left: '50%', top: '17%', delay: '0s' },
        { left: '81%', top: '42%', delay: '0.6s' },
        { left: '69%', top: '81%', delay: '1.2s' },
        { left: '31%', top: '81%', delay: '1.8s' },
        { left: '19%', top: '42%', delay: '2.4s' }
    ];

    // 5 vertices pushed gently outward in Drill-Down Mode so Center Hub NEVER overlaps any card
    const PENTAGON_SLOTS_DRILL = [
        { left: '50%', top: '15%', delay: '0s' },
        { left: '84%', top: '42%', delay: '0.6s' },
        { left: '72%', top: '83%', delay: '1.2s' },
        { left: '28%', top: '83%', delay: '1.8s' },
        { left: '16%', top: '42%', delay: '2.4s' }
    ];

    const vss = {
        modeActive: false,       // True when VSS listening mode is turned ON (Alt+V)
        overlayOpen: false,      // True when dark-blur 5-card overlay is currently visible
        freezeWhileOpen: true,   // TRUE by default: locks 5 cards steady while operator chooses (prevents rapid-speech flicker!)
        manualQuery: '',         // Independent top-center search query
        voiceMatches: [],        // Currently displayed voice matches (frozen while overlay is open if freezeWhileOpen=true)
        pendingVoiceMatches: null, // Newer voice matches waiting silently while cards are locked
        pendingSpeechText: '',   // Speech text corresponding to pendingVoiceMatches
        lastSpeechText: '',      // Last finalized transcript snippet
        interimSpeechText: '',   // Real-time in-progress words as user speaks
        micStatus: 'idle',       // 'idle' | 'ready' | 'reconnecting' | 'error'
        micDeviceLabel: '',      // Active Windows microphone name (for tooltip)
        micErrorMsg: '',         // Plain-Thai diagnostic if mic is blocked/missing
        lastDismissedSig: '',    // Prevent immediate re-open on the exact same transcript
        dismissedUntilMs: 0,
        drillStack: [],          // Stack of { anchorMedia, relatedPool, page }
        domReady: false
    };

    // Real-time Microphone Audio Wave Visualizer state (AnalyserNode)
    let _micStream = null;
    let _micAudioCtx = null;
    let _micAnalyser = null;
    let _micFreqData = null;
    let _micWaveRaf = 0;
    const WAVE_BAR_COUNT = 7;

    function buildWaveBarsHtml(groupName) {
        let bars = '';
        for (let i = 0; i < WAVE_BAR_COUNT; i++) {
            bars += `<span class="vss-wave-bar" data-wave-bar="${groupName}-${i}"></span>`;
        }
        return `<span class="vss-wave-meter" data-wave-meter="${groupName}" title="คลื่นเสียงไมโครโฟนแบบสด">${bars}</span>`;
    }

    function resetWaveBarsVisual() {
        document.querySelectorAll('.vss-wave-bar').forEach(bar => {
            bar.style.height = '4px';
            bar.classList.remove('is-active', 'is-loud');
        });
        document.querySelectorAll('.vss-wave-meter').forEach(m => {
            m.classList.remove('is-speaking');
        });
    }

    function stopMicWaveMonitor() {
        if (_micWaveRaf) {
            cancelAnimationFrame(_micWaveRaf);
            _micWaveRaf = 0;
        }
        if (_micStream) {
            try { _micStream.getTracks().forEach(t => t.stop()); } catch (e) {}
            _micStream = null;
        }
        if (_micAudioCtx) {
            try { _micAudioCtx.close(); } catch (e) {}
            _micAudioCtx = null;
        }
        _micAnalyser = null;
        _micFreqData = null;
        vss.micStatus = 'idle';
        resetWaveBarsVisual();
    }

    async function startMicWaveMonitor() {
        if (_micStream && _micAnalyser) {
            vss.micStatus = 'ready';
            vss.micErrorMsg = '';
            renderVssControlsState();
            return;
        }
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            vss.micStatus = 'error';
            vss.micErrorMsg = window.location.protocol === 'file:'
                ? 'เปิดไฟล์ตรงๆ ในเครื่อง เบราว์เซอร์อาจล็อกไมค์ (แนะนำเปิดผ่านแอปที่ติดตั้ง หรือลิงก์ทดสอบเว็บ)'
                : 'เบราว์เซอร์นี้ไม่รองรับการเข้าถึงไมโครโฟน';
            renderVssControlsState();
            return;
        }
        try {
            // Disable DSP processing (echoCancellation/noiseSuppression/autoGainControl) on the wave meter
            // so it NEVER competes with or gain-pumps the browser's SpeechRecognition mic input on Windows!
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
            });
            // If user already turned off VSS while waiting for permission prompt, clean up immediately
            if (!vss.modeActive) {
                stream.getTracks().forEach(t => t.stop());
                return;
            }
            _micStream = stream;
            const audioTrack = stream.getAudioTracks()[0];
            vss.micDeviceLabel = audioTrack?.label || 'ไมโครโฟนหลักของเครื่อง';
            vss.micStatus = 'ready';
            vss.micErrorMsg = '';

            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                _micAudioCtx = new AudioCtx();
                const source = _micAudioCtx.createMediaStreamSource(stream);
                _micAnalyser = _micAudioCtx.createAnalyser();
                _micAnalyser.fftSize = 64;
                _micAnalyser.smoothingTimeConstant = 0.65;
                source.connect(_micAnalyser);
                _micFreqData = new Uint8Array(_micAnalyser.frequencyBinCount);
            }
            renderVssControlsState();

            // Start lightweight animation loop (~30fps) updating both pill & overlay wave bars
            let lastFrame = 0;
            const tickWave = (ts) => {
                if (!_micAnalyser || !_micFreqData || !vss.modeActive) {
                    _micWaveRaf = 0;
                    resetWaveBarsVisual();
                    return;
                }
                _micWaveRaf = requestAnimationFrame(tickWave);
                if (ts - lastFrame < 34) return; // ~30fps keeps CPU minimal
                lastFrame = ts;

                _micAnalyser.getByteFrequencyData(_micFreqData);
                // Focus on human speech frequency bins (bins 1..14)
                let avg = 0;
                const bandIndices = [1, 2, 3, 5, 7, 9, 12];
                const heights = bandIndices.map(bi => {
                    const val = _micFreqData[bi] || 0;
                    avg += val;
                    // Map 0..255 -> 4px..20px
                    return Math.max(4, Math.min(20, Math.round(4 + (val / 255) * 18)));
                });
                avg /= bandIndices.length;
                const isSpeaking = avg > 14;
                const isLoud = avg > 65;

                const groups = vss.overlayOpen ? ['overlay'] : ['pill'];
                groups.forEach(grp => {
                    const meter = document.querySelector(`[data-wave-meter="${grp}"]`);
                    if (meter) {
                        meter.classList.toggle('is-speaking', isSpeaking);
                        if (vss.micDeviceLabel) meter.title = `ไมค์ที่ใช้งาน: ${vss.micDeviceLabel}`;
                    }
                    for (let i = 0; i < WAVE_BAR_COUNT; i++) {
                        const bar = document.querySelector(`[data-wave-bar="${grp}-${i}"]`);
                        if (!bar) continue;
                        bar.style.height = `${heights[i]}px`;
                        bar.classList.toggle('is-active', heights[i] > 6);
                        bar.classList.toggle('is-loud', isLoud && heights[i] > 12);
                    }
                });
            };
            _micWaveRaf = requestAnimationFrame(tickWave);
        } catch (err) {
            vss.micStatus = 'error';
            const name = err?.name || '';
            if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
                vss.micErrorMsg = 'ยังไม่ได้อนุญาตใช้ไมค์ — กดรูปไมค์/แม่กุญแจข้างช่องลิงก์ด้านบนแล้วเลือก "อนุญาต"';
            } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
                vss.micErrorMsg = 'ไม่พบไมโครโฟนในเครื่อง — กรุณาเช็กการเสียบไมค์หรือตั้งค่าเสียง Windows';
            } else {
                vss.micErrorMsg = 'เปิดไมโครโฟนไม่สำเร็จ (ลองเปิดผ่านแอปที่ติดตั้ง หรือหน้าเว็บใน Chrome/Edge)';
            }
            renderVssControlsState();
        }
    }

    function escHtml(str) {
        if (typeof escapeFolderHtml === 'function') return escapeFolderHtml(str);
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getLeafFolderName(folderPath) {
        if (!folderPath) return 'หน้าหลัก';
        if (typeof splitFolderSegments === 'function') {
            const segs = splitFolderSegments(folderPath);
            return segs.length ? segs[segs.length - 1] : folderPath;
        }
        const parts = String(folderPath).split('/').map(s => s.trim()).filter(Boolean);
        return parts.length ? parts[parts.length - 1] : folderPath;
    }

    function getMediaPreviewSrc(media) {
        if (!media) return '';
        if (media.thumbUrl) return media.thumbUrl;
        if (media.mediaType === 'image' && media.url) return media.url;
        return '';
    }

    /* ========================================================================
     * PWA OPTION A: WINDOW CONTROLS OVERLAY (WCO) AUTO-SPACING & DRAG REGION
     * Keeps Windows Taskbar visible + prevents top-right WCO buttons from
     * covering BLACK (B) and "เปิดจอฉายที่ 2" in standalone PWA windows!
     * ======================================================================== */
    function syncPwaWindowControlsOverlay() {
        const wco = navigator.windowControlsOverlay;
        const header = document.getElementById('mainTopHeader');
        if (!header) return;

        const isVisible = !!(wco && wco.visible);
        document.body.classList.toggle('pwa-wco-active', isVisible);

        if (isVisible) {
            try {
                const rect = wco.getTitlebarAreaRect();
                if (rect && rect.width > 0) {
                    const rightInset = Math.max(0, Math.round(window.innerWidth - (rect.x + rect.width)));
                    const leftInset = Math.max(0, Math.round(rect.x));
                    document.documentElement.style.setProperty('--wco-right-inset', `${Math.max(150, rightInset + 10)}px`);
                    document.documentElement.style.setProperty('--wco-left-inset', `${leftInset}px`);
                    return;
                }
            } catch (e) {}
            document.documentElement.style.setProperty('--wco-right-inset', '192px');
            document.documentElement.style.setProperty('--wco-left-inset', '0px');
        } else {
            document.documentElement.style.removeProperty('--wco-right-inset');
            document.documentElement.style.removeProperty('--wco-left-inset');
        }
    }

    function initPwaWindowControlsOverlaySupport() {
        syncPwaWindowControlsOverlay();
        if (navigator.windowControlsOverlay && typeof navigator.windowControlsOverlay.addEventListener === 'function') {
            navigator.windowControlsOverlay.addEventListener('geometrychange', syncPwaWindowControlsOverlay);
        }
        window.addEventListener('resize', syncPwaWindowControlsOverlay);
        document.addEventListener('fullscreenchange', syncPwaWindowControlsOverlay);
    }

    /* ========================================================================
     * SEARCH & RELATED-IMAGES SCORING ENGINE (100% OFFLINE-FIRST)
     * ======================================================================== */

    /**
     * Independent top-center search (searches Filename + Folder + Folder Tags V28 + Notes/Plaques/Ref).
     * Caps max 2 items per folder first so diverse matching folders appear in top 5.
     */
    function computeManualSearchMatches(queryText) {
        if (typeof state === 'undefined' || !Array.isArray(state.mediaItems)) return [];
        const raw = (queryText || '').trim().toLowerCase();
        if (!raw) return [];
        const keywords = raw.split(/\s+/).filter(Boolean);
        if (!keywords.length) return [];

        const scored = [];
        const activeMediaId = state.stage?.slots?.[state.activeSlotIndex]?.mediaId;

        state.mediaItems.forEach((item, idx) => {
            if (!item || item.mediaType === 'livestream') return;
            const folderTagsTxt = typeof getFolderTagsSearchText === 'function' ? getFolderTagsSearchText(item.folderPath) : '';
            const plaqueTxt = (item.plaques || []).map(p => p.text || '').join(' ');
            const refTxt = item.suttaRef?.text || '';
            const nameLow = (item.name || '').toLowerCase();
            const folderLow = (item.folderPath || '').toLowerCase();
            const tagsLow = folderTagsTxt.toLowerCase();
            const noteLow = `${item.slideText || ''} ${plaqueTxt} ${refTxt}`.toLowerCase();
            const hay = `${nameLow} ${folderLow} ${tagsLow} ${noteLow}`;
            const hayPhon = typeof normalizeThaiPhonetic === 'function' ? normalizeThaiPhonetic(hay).replace(/\s+/g, '') : '';

            const matchedAll = keywords.every(kw => {
                if (hay.includes(kw)) return true;
                if (hayPhon && kw.length >= 3 && typeof normalizeThaiPhonetic === 'function') {
                    const kwPhon = normalizeThaiPhonetic(kw).replace(/\s+/g, '');
                    return kwPhon.length >= 3 && hayPhon.includes(kwPhon);
                }
                return false;
            });
            if (!matchedAll) return;

            let score = 10;
            const hits = [];
            keywords.forEach(kw => {
                if (nameLow.includes(kw)) { score += 12; hits.push(kw); }
                else if (tagsLow.includes(kw)) { score += 9; hits.push(`🏷️ ${kw}`); }
                else if (folderLow.includes(kw)) { score += 7; hits.push(kw); }
                else if (noteLow.includes(kw)) { score += 6; hits.push(kw); }
                else { score += 5; hits.push(`🔊 ${kw}`); }
            });

            const rel = typeof getMediaRelPath === 'function' ? getMediaRelPath(item) : item.name;
            const usageCount = (state.mediaUsage && state.mediaUsage[rel]?.count) || item.useCount || 0;
            if (item.pinned) score += 2.5;
            if (usageCount > 0) score += Math.min(2, usageCount * 0.2);
            if (item.id === activeMediaId) score *= 0.85;

            scored.push({
                media: item,
                score,
                orderIdx: idx,
                hits: Array.from(new Set(hits)).slice(0, 3)
            });
        });

        scored.sort((a, b) => (b.score - a.score) || (a.orderIdx - b.orderIdx));

        // Diversity cap: up to 2 per folder first, then backfill up to 5
        const picked = [];
        const overflow = [];
        const perFolder = new Map();
        for (const entry of scored) {
            const fp = entry.media.folderPath || '__root__';
            const c = perFolder.get(fp) || 0;
            if (c < 2) {
                perFolder.set(fp, c + 1);
                picked.push(entry);
                if (picked.length >= VSS_MAX_CARDS) break;
            } else {
                overflow.push(entry);
            }
        }
        while (picked.length < VSS_MAX_CARDS && overflow.length > 0) {
            picked.push(overflow.shift());
        }
        return picked;
    }

    /**
     * Fallback starter suggestions when user opens VSS manually before speaking or typing:
     * Prioritizes pinned -> frequently used -> current folder slides.
     */
    function computeFallbackStarterMatches() {
        if (typeof state === 'undefined' || !Array.isArray(state.mediaItems)) return [];
        const items = state.mediaItems.filter(m => m && m.mediaType !== 'livestream');
        if (!items.length) return [];

        const scored = items.map((item, idx) => {
            const rel = typeof getMediaRelPath === 'function' ? getMediaRelPath(item) : item.name;
            const u = (state.mediaUsage && state.mediaUsage[rel]) || { count: item.useCount || 0, lastUsedAt: item.lastUsedAt || 0 };
            let score = 0;
            const reasons = [];
            if (item.pinned) { score += 30; reasons.push('ปักหมุด'); }
            if (u.count > 0) { score += Math.min(20, u.count * 2); reasons.push(`ใช้บ่อย (${u.count})`); }
            if (state.selectedFolder && state.selectedFolder !== 'ทั้งหมด (All Folders)' &&
                typeof isFolderOrDescendant === 'function' && isFolderOrDescendant(item.folderPath, state.selectedFolder)) {
                score += 12;
                reasons.push('โฟลเดอร์นี้');
            }
            return { media: item, score, idx, hits: reasons.slice(0, 2) };
        });

        scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
        return scored.slice(0, VSS_MAX_CARDS);
    }

    /**
     * Related / Similar Images offline engine for Drill-Down mode:
     * 1) Same folder (adjacent sequence neighbors + pinned/frequent items)
     * 2) Shared Folder Tags (V28) & sibling folders under same parent
     * 3) Shared tokens in filename / slideText / plaques
     */
    function computeRelatedSlidesPool(anchorMedia) {
        if (!anchorMedia || typeof state === 'undefined' || !Array.isArray(state.mediaItems)) return [];

        const anchorFolder = anchorMedia.folderPath || '';
        const anchorSegs = typeof splitFolderSegments === 'function' ? splitFolderSegments(anchorFolder) : [anchorFolder];
        const anchorParent = anchorSegs.length > 1 ? anchorSegs.slice(0, -1).join(' / ') : '';

        const anchorTags = new Set(
            (typeof getEffectiveFolderTags === 'function' ? getEffectiveFolderTags(anchorFolder) : [])
                .map(t => t.toLowerCase())
        );

        const tokenize = (txt) => (txt || '')
            .toLowerCase()
            .replace(/\.[^/.]+$/, '')
            .replace(/[^\u0E00-\u0E7Fa-z0-9\s]/gi, ' ')
            .split(/\s+/)
            .filter(w => w.length >= 2 && !/^\d+$/.test(w));

        const anchorTokens = new Set([
            ...tokenize(anchorMedia.name),
            ...tokenize(anchorMedia.slideText),
            ...tokenize((anchorMedia.plaques || []).map(p => p.text || '').join(' '))
        ]);

        // Index within same folder for sequence proximity
        const sameFolderList = state.mediaItems.filter(m => m && m.mediaType !== 'livestream' && (m.folderPath || '') === anchorFolder);
        const anchorPosInFolder = sameFolderList.findIndex(m => m.id === anchorMedia.id);
        const posMap = new Map();
        sameFolderList.forEach((m, i) => posMap.set(m.id, i));

        const scored = [];
        state.mediaItems.forEach((item) => {
            if (!item || item.id === anchorMedia.id || item.mediaType === 'livestream') return;

            let score = 0;
            const reasons = [];
            const itemFolder = item.folderPath || '';

            // 1. Same folder (+ sequence adjacency bonus!)
            if (itemFolder === anchorFolder) {
                score += 40;
                const pos = posMap.get(item.id);
                if (anchorPosInFolder >= 0 && typeof pos === 'number') {
                    const dist = Math.abs(pos - anchorPosInFolder);
                    if (dist <= 5) {
                        score += (18 - dist * 2.5);
                        reasons.push('ภาพลำดับใกล้กัน');
                    } else {
                        reasons.push('โฟลเดอร์เดียวกัน');
                    }
                } else {
                    reasons.push('โฟลเดอร์เดียวกัน');
                }
            } else {
                // 2. Shared Folder Tags (V28)
                const itemTags = typeof getEffectiveFolderTags === 'function' ? getEffectiveFolderTags(itemFolder) : [];
                const sharedTags = itemTags.filter(t => anchorTags.has(t.toLowerCase()));
                if (sharedTags.length > 0) {
                    score += sharedTags.length * 16;
                    reasons.push(`🏷️ ${sharedTags[0]}`);
                }

                // 3. Sibling folder under same parent
                if (anchorParent && typeof isFolderOrDescendant === 'function' && isFolderOrDescendant(itemFolder, anchorParent)) {
                    score += 10;
                    if (!reasons.length) reasons.push(`หมวด ${getLeafFolderName(anchorParent)}`);
                }
            }

            // 4. Shared filename / note keywords
            if (anchorTokens.size > 0) {
                const itemToks = tokenize(`${item.name || ''} ${item.slideText || ''}`);
                let overlap = 0;
                let firstHit = '';
                for (const tk of itemToks) {
                    if (anchorTokens.has(tk)) {
                        overlap += 1;
                        if (!firstHit) firstHit = tk;
                    }
                }
                if (overlap > 0) {
                    score += Math.min(24, overlap * 8);
                    if (firstHit && reasons.length < 2) reasons.push(firstHit);
                }
            }

            if (score > 0) {
                const rel = typeof getMediaRelPath === 'function' ? getMediaRelPath(item) : item.name;
                const usageCount = (state.mediaUsage && state.mediaUsage[rel]?.count) || item.useCount || 0;
                if (item.pinned) score += 3;
                if (usageCount > 0) score += Math.min(2.5, usageCount * 0.25);
                scored.push({
                    media: item,
                    score,
                    hits: reasons.slice(0, 2)
                });
            }
        });

        scored.sort((a, b) => b.score - a.score);
        return scored;
    }

    /* ========================================================================
     * DOM CONSTRUCTION & RENDERING
     * ======================================================================== */

    function ensureVssDom() {
        if (vss.domReady && document.getElementById('vssOverlayRoot')) return;
        vss.domReady = true;

        // 1. Non-intrusive Floating Listening Status Pill (with REAL Live Audio Wave + Live Heard Words!)
        const pill = document.createElement('div');
        pill.id = 'vssFloatingPill';
        pill.className = 'vss-floating-pill hidden';
        pill.innerHTML = `
            <span class="vss-pill-dot"></span>
            ${buildWaveBarsHtml('pill')}
            <div class="vss-pill-text-col">
                <span class="vss-pill-label" id="vssPillLabel">🎙️ VSS พร้อมฟังแล้ว</span>
                <span class="vss-pill-heard" id="vssPillHeard">ลองพูดใส่ไมค์ดูคลื่นเสียงเด้งได้เลย</span>
            </div>
            <button type="button" id="vssPillOpenBtn" class="vss-pill-btn vss-pill-btn-open" title="เปิดหน้าต่างแนะนำ 5 ภาพ / ช่องค้นหา (Alt+V)">เปิดจอ 5 ภาพ</button>
            <button type="button" id="vssPillStopBtn" class="vss-pill-btn vss-pill-btn-stop" title="ปิดโหมด VSS และหยุดฟังไมค์">ปิด</button>
        `;
        document.body.appendChild(pill);

        document.getElementById('vssPillOpenBtn').addEventListener('click', () => {
            openVssOverlay(true);
        });
        document.getElementById('vssPillStopBtn').addEventListener('click', () => {
            deactivateVssMode();
        });

        // 2. Full-Viewport Dark Glassmorphic Floating 5-Card Overlay
        const root = document.createElement('div');
        root.id = 'vssOverlayRoot';
        root.className = 'vss-overlay-root hidden';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.innerHTML = `
            <div class="vss-top-dock">
                <div class="vss-search-shell">
                    <span class="vss-search-icon">🔍</span>
                    <input
                        type="text"
                        id="vssSearchInput"
                        class="vss-search-input"
                        placeholder="ค้นหาคำเฉพาะ (ชื่อไฟล์, โฟลเดอร์, แท็กโฟลเดอร์) — อิสระจากเสียงไมค์..."
                        autocomplete="off"
                        spellcheck="false"
                    />
                    <button type="button" id="vssSearchClearBtn" class="vss-search-clear hidden" title="ล้างคำค้นหา (กลับไปใช้คำแนะนำจากเสียง)">✕</button>
                    <div class="vss-top-actions">
                        <button type="button" id="vssReturnAnchorBtn" class="vss-top-btn vss-top-btn-amber hidden" title="ย้อนกลับไปสไลด์เดิมก่อนแทรก">↩ กลับเดิม</button>
                        <button type="button" id="vssFreezeToggleBtn" class="vss-top-btn vss-top-btn-lock is-locked" title="ล็อก 5 ภาพให้นิ่งระหว่างตัดสินใจเลือก (ไม่กระโดดเปลี่ยนหนีตอนพูดรัวๆ)">🔒 ล็อกภาพ</button>
                        <button type="button" id="vssToggleMicBtn" class="vss-top-btn vss-top-btn-mic" title="เปิด/ปิดไมค์รับเสียง">🎙️ กำลังฟัง</button>
                        <button type="button" id="vssCloseOverlayBtn" class="vss-top-btn vss-top-btn-ghost" title="ซ่อนหน้าต่างนี้ (ไมค์ยังฟังอยู่) [Esc]">ซ่อน (Esc)</button>
                        <button type="button" id="vssPowerOffBtn" class="vss-top-btn vss-top-btn-danger" title="ปิดโหมด VSS ทั้งหมด [Alt+V]">ปิด VSS</button>
                    </div>
                </div>
                <div class="vss-status-strip">
                    <div class="vss-live-voice-readout">
                        ${buildWaveBarsHtml('overlay')}
                        <span id="vssStatusBadge" class="vss-status-badge">🎙️ กำลังฟังคำบรรยาย...</span>
                    </div>
                    <button type="button" id="vssPendingRefreshBtn" class="vss-pending-refresh-btn hidden" title="มีชุดภาพแนะนำใหม่จากคำพูดล่าสุด (กด Space หรือคลิกเพื่อสลับมาดู)">✨ มีชุดภาพใหม่ — คลิกหรือกด Space</button>
                    <span class="vss-hotkey-hint">คลิกการ์ด หรือกดเลข <kbd>1</kbd>–<kbd>5</kbd> • คลิกขวาดูภาพใกล้เคียง</span>
                </div>
            </div>

            <div class="vss-pentagon-arena" id="vssPentagonArena">
                <div id="vssCenterHub" class="vss-center-hub hidden"></div>
                <div id="vssCardsLayer" class="vss-cards-layer"></div>
                <div id="vssEmptyState" class="vss-empty-state hidden"></div>
            </div>
        `;
        document.body.appendChild(root);

        // Clicking dark backdrop closes overlay (keeps VSS listening in background)
        root.addEventListener('mousedown', (e) => {
            if (e.target === root || e.target.id === 'vssPentagonArena' || e.target.id === 'vssCardsLayer') {
                dismissVssOverlay();
            }
        });

        const searchEl = document.getElementById('vssSearchInput');
        const clearBtn = document.getElementById('vssSearchClearBtn');

        searchEl.addEventListener('input', () => {
            vss.manualQuery = searchEl.value;
            vss.drillStack = []; // Reset drill-down when typing a new manual query
            clearBtn.classList.toggle('hidden', !vss.manualQuery.trim());
            renderVssOverlayContent();
        });

        clearBtn.addEventListener('click', () => {
            vss.manualQuery = '';
            searchEl.value = '';
            clearBtn.classList.add('hidden');
            renderVssOverlayContent();
            searchEl.focus();
        });

        document.getElementById('vssReturnAnchorBtn').addEventListener('click', () => {
            if (typeof returnToPreSuggestAnchorV24 === 'function') returnToPreSuggestAnchorV24();
            dismissVssOverlay();
        });

        document.getElementById('vssFreezeToggleBtn').addEventListener('click', () => {
            vss.freezeWhileOpen = !vss.freezeWhileOpen;
            if (!vss.freezeWhileOpen && vss.pendingVoiceMatches) {
                applyPendingVoiceMatches();
            } else {
                renderVssControlsState();
            }
        });

        document.getElementById('vssPendingRefreshBtn').addEventListener('click', () => {
            applyPendingVoiceMatches();
        });

        document.getElementById('vssToggleMicBtn').addEventListener('click', () => {
            if (typeof toggleLiveSpeechListening === 'function') {
                toggleLiveSpeechListening();
                const nowListening = !!(typeof state !== 'undefined' && state.v24?.captions?.listening);
                if (nowListening) startMicWaveMonitor();
                else stopMicWaveMonitor();
                renderVssControlsState();
            }
        });

        document.getElementById('vssCloseOverlayBtn').addEventListener('click', () => {
            dismissVssOverlay();
        });

        document.getElementById('vssPowerOffBtn').addEventListener('click', () => {
            deactivateVssMode();
        });

        // Capture-phase keyboard handler while VSS Overlay is open
        window.addEventListener('keydown', (e) => {
            if (!vss.overlayOpen) return;

            const code = e.code || '';
            const isAltV = e.altKey && !e.ctrlKey && !e.metaKey && code === 'KeyV';
            if (isAltV) {
                e.preventDefault();
                e.stopImmediatePropagation();
                deactivateVssMode();
                return;
            }

            if (e.key === 'Escape' || code === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (vss.drillStack.length > 0) {
                    vss.drillStack.pop();
                    renderVssOverlayContent();
                } else {
                    dismissVssOverlay();
                }
                return;
            }

            const inSearch = document.activeElement === searchEl;
            if (inSearch) {
                // Prevent global ProSwitch single-key shortcuts while typing
                e.stopImmediatePropagation();
                return;
            }

            // Number keys 1-5 select floating card immediately!
            const digitMatch = code.match(/^(?:Digit|Numpad)([1-5])$/);
            if (digitMatch && !e.ctrlKey && !e.altKey && !e.metaKey) {
                const idx = parseInt(digitMatch[1], 10) - 1;
                const cards = getCurrentDisplayCards();
                if (cards[idx]) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    presentVssMedia(cards[idx].media.id);
                }
                return;
            }

            // Space bar applies waiting new voice suggestion set when cards are locked!
            if (code === 'Space' && !e.ctrlKey && !e.altKey && !e.metaKey && vss.pendingVoiceMatches) {
                e.preventDefault();
                e.stopImmediatePropagation();
                applyPendingVoiceMatches();
                return;
            }

            // Backspace returns from drill-down
            if (code === 'Backspace' && vss.drillStack.length > 0) {
                e.preventDefault();
                e.stopImmediatePropagation();
                vss.drillStack.pop();
                renderVssOverlayContent();
                return;
            }

            // '/' focuses the top-center search bar immediately
            if (e.key === '/' && !e.ctrlKey && !e.altKey && !e.metaKey) {
                e.preventDefault();
                e.stopImmediatePropagation();
                searchEl.focus();
                searchEl.select();
            }
        }, true);
    }

    function getCurrentDisplayCards() {
        // 1. Drill-down mode active?
        if (vss.drillStack.length > 0) {
            const top = vss.drillStack[vss.drillStack.length - 1];
            const start = top.page * VSS_MAX_CARDS;
            return top.relatedPool.slice(start, start + VSS_MAX_CARDS);
        }
        // 2. Manual search active?
        if (vss.manualQuery.trim()) {
            return computeManualSearchMatches(vss.manualQuery).slice(0, VSS_MAX_CARDS);
        }
        // 3. Voice AI matches?
        if (vss.voiceMatches.length > 0) {
            return vss.voiceMatches.slice(0, VSS_MAX_CARDS);
        }
        // 4. Starter suggestions (pinned / frequent / current folder)
        return computeFallbackStarterMatches().slice(0, VSS_MAX_CARDS);
    }

    function renderVssControlsState() {
        const pill = document.getElementById('vssFloatingPill');
        const pillLabel = document.getElementById('vssPillLabel');
        const pillHeard = document.getElementById('vssPillHeard');
        const micBtn = document.getElementById('vssToggleMicBtn');
        const freezeBtn = document.getElementById('vssFreezeToggleBtn');
        const pendingBtn = document.getElementById('vssPendingRefreshBtn');
        const retBtn = document.getElementById('vssReturnAnchorBtn');
        const topBtn = document.getElementById('btnToggleVssMode');
        const topDot = document.getElementById('vssTopDot');

        const isListening = !!(typeof state !== 'undefined' && state.v24?.captions?.listening);
        const isReconnecting = vss.micStatus === 'reconnecting';
        const hasError = !!vss.micErrorMsg && !isReconnecting;
        const heardLive = (vss.interimSpeechText || vss.lastSpeechText || '').trim();

        if (pill) {
            pill.classList.toggle('hidden', !vss.modeActive || vss.overlayOpen);
            pill.classList.toggle('is-listening', isListening && !hasError);
            pill.classList.toggle('has-error', hasError);
        }
        if (pillLabel) {
            if (hasError) {
                pillLabel.textContent = '⚠️ ไมค์ยังไม่พร้อม';
            } else if (isReconnecting) {
                pillLabel.textContent = '🔄 กำลังต่อระบบรับเสียงใหม่...';
            } else if (isListening && vss.micStatus === 'ready') {
                pillLabel.textContent = '🎙️ VSS รับเสียงพร้อมแล้ว';
            } else if (isListening) {
                pillLabel.textContent = '🎙️ VSS กำลังเชื่อมต่อไมค์...';
            } else {
                pillLabel.textContent = '🔇 VSS พักไมค์ชั่วคราว';
            }
        }
        if (pillHeard) {
            if (hasError) {
                pillHeard.textContent = vss.micErrorMsg;
                pillHeard.className = 'vss-pill-heard is-error';
            } else if (isReconnecting) {
                pillHeard.textContent = 'รอสักครู่ ระบบกำลังเชื่อมไมค์กลับให้อัตโนมัติ...';
                pillHeard.className = 'vss-pill-heard is-interim';
            } else if (heardLive) {
                const trimmed = heardLive.length > 52 ? '…' + heardLive.slice(-52) : heardLive;
                pillHeard.textContent = `ได้ยิน: "${trimmed}"`;
                pillHeard.className = vss.interimSpeechText ? 'vss-pill-heard is-interim' : 'vss-pill-heard is-final';
            } else if (vss.micStatus === 'ready') {
                pillHeard.textContent = 'ลองพูดใส่ไมค์ดูคลื่นเสียงเด้งได้เลย';
                pillHeard.className = 'vss-pill-heard';
            } else {
                pillHeard.textContent = 'รอเสียงพูดภาษาไทย...';
                pillHeard.className = 'vss-pill-heard';
            }
        }
        if (freezeBtn) {
            freezeBtn.textContent = vss.freezeWhileOpen ? '🔒 ล็อกภาพ' : '🔄 ไหลตามเสียง';
            freezeBtn.classList.toggle('is-locked', vss.freezeWhileOpen);
        }
        if (pendingBtn) {
            const showPending = !!(vss.overlayOpen && vss.pendingVoiceMatches && vss.pendingVoiceMatches.length > 0 && !vss.manualQuery.trim() && vss.drillStack.length === 0);
            pendingBtn.classList.toggle('hidden', !showPending);
            if (showPending) {
                const previewHint = vss.pendingSpeechText ? ` ("${vss.pendingSpeechText.slice(-18)}")` : '';
                pendingBtn.textContent = `✨ มีชุดภาพใหม่${previewHint} — กด Space`;
            }
        }
        if (micBtn) {
            micBtn.textContent = isListening ? '🎙️ กำลังฟัง' : '🔇 เปิดไมค์';
            micBtn.classList.toggle('is-live', isListening);
        }
        if (retBtn) {
            const anc = typeof state !== 'undefined' ? state.v24?.suggest?.returnAnchor : null;
            retBtn.classList.toggle('hidden', !anc);
            if (anc) retBtn.title = `ย้อนกลับสไลด์เดิม: "${anc.name}"`;
        }
        if (topBtn) {
            topBtn.classList.toggle('vss-btn-active', vss.modeActive);
            topBtn.setAttribute('aria-pressed', vss.modeActive ? 'true' : 'false');
        }
        if (topDot) {
            topDot.className = vss.modeActive
                ? 'w-2 h-2 rounded-full bg-sky-400 animate-pulse vss-dot-active shrink-0 transition'
                : 'w-2 h-2 rounded-full bg-slate-500 shrink-0 transition';
        }
    }

    function renderVssOverlayContent() {
        if (!vss.overlayOpen) return;
        ensureVssDom();
        renderVssControlsState();

        const arena = document.getElementById('vssPentagonArena');
        const cardsLayer = document.getElementById('vssCardsLayer');
        const centerHub = document.getElementById('vssCenterHub');
        const emptyEl = document.getElementById('vssEmptyState');
        const statusBadge = document.getElementById('vssStatusBadge');

        const isDrill = vss.drillStack.length > 0;
        if (arena) arena.classList.toggle('is-drill-mode', isDrill);
        const hasManual = !!vss.manualQuery.trim();
        const isListening = !!(typeof state !== 'undefined' && state.v24?.captions?.listening);
        const cards = getCurrentDisplayCards();

        // Update Status Badge (shows live heard words or error clearly!)
        if (statusBadge) {
            const heardLive = (vss.interimSpeechText || vss.lastSpeechText || '').trim();
            if (isDrill) {
                const top = vss.drillStack[vss.drillStack.length - 1];
                const totalPages = Math.max(1, Math.ceil(top.relatedPool.length / VSS_MAX_CARDS));
                statusBadge.innerHTML = `🔎 กำลังเจาะดูภาพใกล้เคียงของ <b>${escHtml(top.anchorMedia.name)}</b> (ชุดที่ ${top.page + 1}/${totalPages} • พบ ${top.relatedPool.length} ภาพ)`;
            } else if (hasManual) {
                statusBadge.innerHTML = `🔍 ผลค้นหาเฉพาะสำหรับ <b>"${escHtml(vss.manualQuery.trim())}"</b> (แสดงสูงสุด 5 ภาพ)`;
            } else if (vss.micErrorMsg) {
                statusBadge.innerHTML = `<span class="vss-err-inline">⚠️ ${escHtml(vss.micErrorMsg)}</span>`;
            } else if (heardLive) {
                const snippet = heardLive.length > 62 ? '…' + heardLive.slice(-62) : heardLive;
                const prefix = vss.voiceMatches.length > 0 ? '✨ ได้ยินแล้วแนะนำจาก:' : '🎙️ ได้ยินว่า:';
                statusBadge.innerHTML = `${prefix} <span class="vss-speech-quote">"${escHtml(snippet)}"</span>`;
            } else {
                statusBadge.innerHTML = isListening
                    ? `🎙️ รับเสียงพร้อมแล้ว — ลองพูดใส่ไมค์ดูคลื่นเสียงเด้ง หรือพิมพ์ค้นหาด้านบนได้เลย`
                    : `💡 พร้อมเลือกภาพด่วน — พิมพ์คำค้นหาด้านบน หรือกดปุ่ม <b>เปิดไมค์</b>`;
            }
        }

        // Update Center Hub (only shown in Drill-Down mode!)
        if (isDrill) {
            const top = vss.drillStack[vss.drillStack.length - 1];
            const anc = top.anchorMedia;
            const ancThumb = getMediaPreviewSrc(anc);
            const totalPages = Math.max(1, Math.ceil(top.relatedPool.length / VSS_MAX_CARDS));
            const canNext = totalPages > 1;

            centerHub.classList.remove('hidden');
            centerHub.innerHTML = `
                <div class="vss-hub-thumb-wrap" title="คลิกเพื่อนำเสนอภาพตั้งต้นนี้ทันที">
                    ${ancThumb
                        ? `<img src="${ancThumb}" class="vss-hub-thumb" alt="">`
                        : `<div class="vss-hub-thumb-fallback">${anc.mediaType === 'video' ? '🎬' : '🖼️'}</div>`
                    }
                    <span class="vss-hub-tag">ภาพตั้งต้น</span>
                </div>
                <div class="vss-hub-title" title="${escHtml(anc.name)}">${escHtml(anc.name)}</div>
                <div class="vss-hub-folder" title="${escHtml(anc.folderPath || '')}">📁 ${escHtml(getLeafFolderName(anc.folderPath))}</div>
                <div class="vss-hub-actions">
                    <button type="button" id="vssHubBackBtn" class="vss-hub-btn" title="ย้อนกลับผลแนะนำก่อนหน้า (Backspace / Esc)">← กลับ</button>
                    ${canNext ? `<button type="button" id="vssHubNextBtn" class="vss-hub-btn vss-hub-btn-sky" title="ดูภาพใกล้เคียงชุดถัดไป">↻ ชุดถัดไป (${top.page + 1}/${totalPages})</button>` : ''}
                    <button type="button" id="vssHubPresentBtn" class="vss-hub-btn vss-hub-btn-go" title="นำเสนอภาพตั้งต้นนี้ขึ้นจอเลย">▶ ฉายภาพนี้</button>
                </div>
            `;

            document.getElementById('vssHubBackBtn').addEventListener('click', (e) => {
                e.stopPropagation();
                vss.drillStack.pop();
                renderVssOverlayContent();
            });
            document.getElementById('vssHubPresentBtn').addEventListener('click', (e) => {
                e.stopPropagation();
                presentVssMedia(anc.id);
            });
            centerHub.querySelector('.vss-hub-thumb-wrap').addEventListener('click', (e) => {
                e.stopPropagation();
                presentVssMedia(anc.id);
            });
            const nextBtn = document.getElementById('vssHubNextBtn');
            if (nextBtn) {
                nextBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    top.page = (top.page + 1) % totalPages;
                    renderVssOverlayContent();
                });
            }
        } else {
            centerHub.classList.add('hidden');
            centerHub.innerHTML = '';
        }

        // Render up to 5 floating pentagon cards
        cardsLayer.innerHTML = '';
        if (!cards.length) {
            emptyEl.classList.remove('hidden');
            emptyEl.innerHTML = isDrill
                ? `ไม่พบภาพอื่นที่เกี่ยวข้องในคลังนี้ — กด <b>← กลับ</b> เพื่อดูชุดเดิม`
                : (hasManual
                    ? `ไม่พบภาพที่ตรงกับ <b>"${escHtml(vss.manualQuery.trim())}"</b>`
                    : `ยังไม่มีภาพในคลัง — เชื่อมโฟลเดอร์สื่อด้านซ้ายก่อนใช้งาน`);
            return;
        }
        emptyEl.classList.add('hidden');

        const slotPositions = isDrill ? PENTAGON_SLOTS_DRILL : PENTAGON_SLOTS;

        cards.forEach((entry, idx) => {
            const m = entry.media;
            const pos = slotPositions[idx] || slotPositions[0];
            const previewSrc = getMediaPreviewSrc(m);
            const hitText = (entry.hits && entry.hits.length) ? entry.hits.join(' • ') : getLeafFolderName(m.folderPath);

            const card = document.createElement('div');
            card.className = isDrill ? 'vss-float-card vss-card-burst' : 'vss-float-card';
            card.style.left = pos.left;
            card.style.top = pos.top;
            card.style.setProperty('--vss-delay', pos.delay);
            card.style.setProperty('--vss-stagger', `${idx * 32}ms`);
            card.setAttribute('data-vss-media-id', m.id);
            card.title = `คลิกเพื่อนำเสนอทันที (คีย์ลัด ${idx + 1}) • คลิกขวาเพื่อดึงภาพนี้มาตรงกลางดูภาพใกล้เคียง`;

            card.innerHTML = `
                <div class="vss-card-glow-inner">
                    <div class="vss-card-media-box">
                        <span class="vss-card-num">${idx + 1}</span>
                        ${m.mediaType === 'video' ? `<span class="vss-card-vid-badge">🎬 VIDEO</span>` : ''}
                        ${previewSrc
                            ? `<img src="${previewSrc}" class="vss-card-img" alt="">`
                            : `<div class="vss-card-fallback">${m.mediaType === 'video' ? '🎬' : '🖼️'}</div>`
                        }
                        <div class="vss-card-hover-cta">▶ คลิกเพื่อนำเสนอ</div>
                    </div>
                    <div class="vss-card-footer">
                        <div class="vss-card-info">
                            <div class="vss-card-name" title="${escHtml(m.name)}">${escHtml(m.name)}</div>
                            <div class="vss-card-meta" title="${escHtml(m.folderPath || '')}">
                                <span class="vss-card-folder">📁 ${escHtml(getLeafFolderName(m.folderPath))}</span>
                                ${hitText ? `<span class="vss-card-hit">🎯 ${escHtml(hitText)}</span>` : ''}
                            </div>
                        </div>
                        <button type="button" class="vss-card-related-btn" data-vss-drill="1" title="ยังไม่เลือก — ดึงภาพนี้มาตรงกลางเพื่อดูภาพคล้ายกันก่อน">🔍 คล้ายกัน</button>
                    </div>
                </div>
            `;

            card.addEventListener('click', (e) => {
                if (e.target.closest('[data-vss-drill]')) {
                    e.stopPropagation();
                    drillIntoRelatedSlides(m, card);
                    return;
                }
                presentVssMedia(m.id);
            });

            card.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                drillIntoRelatedSlides(m, card);
            });

            cardsLayer.appendChild(card);
        });
    }

    /* ========================================================================
     * PUBLIC ACTIONS & STATE TRANSITIONS
     * ======================================================================== */

    function applyPendingVoiceMatches() {
        if (!vss.pendingVoiceMatches) return;
        vss.voiceMatches = vss.pendingVoiceMatches.slice(0, VSS_MAX_CARDS);
        if (vss.pendingSpeechText) vss.lastSpeechText = vss.pendingSpeechText;
        vss.pendingVoiceMatches = null;
        vss.pendingSpeechText = '';
        vss.drillStack = [];
        renderVssOverlayContent();
    }

    /**
     * Snappy FLIP fly-to-center animation when right-clicking or clicking "🔍 คล้ายกัน" on a card!
     */
    function animateCenterHubFlyFromRect(fromRect) {
        if (!fromRect) return;
        const hub = document.getElementById('vssCenterHub');
        if (!hub || hub.classList.contains('hidden')) return;

        const toRect = hub.getBoundingClientRect();
        if (!toRect || toRect.width <= 0) return;

        const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
        const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
        const scale = Math.max(0.75, Math.min(1.45, fromRect.width / toRect.width));

        hub.style.transition = 'none';
        hub.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${scale})`;
        hub.style.opacity = '0.92';

        // Force layout reflow so browser commits start transform before zipping to center
        void hub.offsetWidth;

        hub.style.transition = 'transform 260ms cubic-bezier(0.18, 0.92, 0.24, 1), opacity 200ms ease-out';
        hub.style.transform = 'translate(-50%, -50%) scale(1)';
        hub.style.opacity = '1';

        setTimeout(() => {
            if (hub) {
                hub.style.transition = '';
                hub.style.transform = '';
                hub.style.opacity = '';
            }
        }, 300);
    }

    function drillIntoRelatedSlides(anchorMedia, sourceCardEl = null) {
        if (!anchorMedia) return;
        const fromRect = sourceCardEl ? sourceCardEl.getBoundingClientRect() : null;
        const pool = computeRelatedSlidesPool(anchorMedia);
        vss.drillStack.push({
            anchorMedia,
            relatedPool: pool,
            page: 0
        });
        renderVssOverlayContent();
        if (fromRect) {
            animateCenterHubFlyFromRect(fromRect);
        }
    }

    function presentVssMedia(mediaId) {
        if (!mediaId) return;
        if (typeof jumpToSuggestedSlideV24 === 'function') {
            jumpToSuggestedSlideV24(mediaId);
        } else if (typeof assignMediaToSlot === 'function') {
            assignMediaToSlot(mediaId, typeof state !== 'undefined' ? state.activeSlotIndex : 0);
        }
        // Dismiss overlay smoothly with cooldown so current spoken sentence doesn't re-pop immediately
        dismissVssOverlay();
    }

    function openVssOverlay(focusSearch = false) {
        ensureVssDom();
        vss.overlayOpen = true;
        const root = document.getElementById('vssOverlayRoot');
        if (root) root.classList.remove('hidden');
        renderVssOverlayContent();

        if (focusSearch) {
            setTimeout(() => {
                const searchEl = document.getElementById('vssSearchInput');
                if (searchEl) searchEl.focus();
            }, 40);
        }
    }

    function dismissVssOverlay() {
        vss.overlayOpen = false;
        vss.drillStack = [];
        vss.pendingVoiceMatches = null;
        vss.pendingSpeechText = '';
        vss.lastDismissedSig = (vss.voiceMatches || []).map(x => x.media?.id).join(',') + '|' + (vss.lastSpeechText || '');
        vss.dismissedUntilMs = Date.now() + VSS_DISMISS_COOLDOWN_MS;
        const root = document.getElementById('vssOverlayRoot');
        if (root) root.classList.add('hidden');
        renderVssControlsState();
    }

    function activateVssMode() {
        ensureVssDom();
        vss.modeActive = true;
        vss.micErrorMsg = '';
        vss.interimSpeechText = '';
        vss.pendingVoiceMatches = null;
        vss.pendingSpeechText = '';
        if (typeof state !== 'undefined' && state.v24?.suggest) {
            state.v24.suggest.enabled = true;
        }
        // Keep spoken transcript PRIVATE to operator — NEVER leak subtitles onto Stage / Projector!
        if (typeof state !== 'undefined' && state.v24?.captions) {
            state.v24.captions.showOnStage = false;
            if (typeof syncGreenScreenAndCaptions === 'function') syncGreenScreenAndCaptions();
            if (typeof updateCaptionsPanelUI === 'function') updateCaptionsPanelUI();
        }
        // Start Thai Speech Recognition + Live Audio Wave Visualizer together!
        if (typeof state !== 'undefined' && state.v24?.captions && !state.v24.captions.listening) {
            if (typeof toggleLiveSpeechListening === 'function') {
                toggleLiveSpeechListening(true);
            }
        }
        startMicWaveMonitor();
        renderVssControlsState();
        if (typeof showToast === 'function') {
            showToast('🎙️ เปิดโหมด VSS แล้ว — เสียงพูดจะแสดงเฉพาะฝั่งผู้ควบคุม (ไม่ขึ้นจอฉาย)');
        }
    }

    function deactivateVssMode() {
        vss.modeActive = false;
        vss.overlayOpen = false;
        vss.drillStack = [];
        vss.manualQuery = '';
        vss.interimSpeechText = '';
        vss.micErrorMsg = '';
        stopMicWaveMonitor();
        const searchEl = document.getElementById('vssSearchInput');
        if (searchEl) searchEl.value = '';
        document.getElementById('vssSearchClearBtn')?.classList.add('hidden');
        document.getElementById('vssOverlayRoot')?.classList.add('hidden');

        if (typeof state !== 'undefined' && state.v24?.captions?.listening) {
            if (typeof toggleLiveSpeechListening === 'function') {
                toggleLiveSpeechListening(false);
            }
        }
        renderVssControlsState();
        if (typeof showToast === 'function') {
            showToast('⏹ ปิดโหมด VSS แล้ว');
        }
    }

    /**
     * Real-time speech text hook called on EVERY spoken word (interim & final),
     * even before any slide matches, so Chetphanu always sees what the program heard!
     */
    function onVssLiveSpeechHeard(text, isFinal) {
        const clean = (text || '').trim();
        if (!clean) return;
        vss.micErrorMsg = '';
        if (vss.micStatus === 'reconnecting') vss.micStatus = 'ready';
        if (isFinal) {
            vss.lastSpeechText = clean;
            vss.interimSpeechText = '';
        } else {
            vss.interimSpeechText = clean;
        }
        renderVssControlsState();
        if (vss.overlayOpen && !vss.manualQuery.trim() && vss.drillStack.length === 0) {
            const statusBadge = document.getElementById('vssStatusBadge');
            if (statusBadge) {
                const snippet = clean.length > 62 ? '…' + clean.slice(-62) : clean;
                statusBadge.innerHTML = `🎙️ ได้ยินว่า: <span class="vss-speech-quote">"${escHtml(snippet)}"</span>`;
            }
        }
    }

    /**
     * Speech recognition error / auto-reconnect hook.
     */
    function onVssMicError(errCode) {
        if (!vss.modeActive) return;
        if (errCode === 'reconnecting') {
            vss.micStatus = 'reconnecting';
            vss.micErrorMsg = '';
            renderVssControlsState();
            return;
        }
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            vss.micStatus = 'error';
            vss.micErrorMsg = window.location.protocol === 'file:'
                ? 'เปิดไฟล์ตรงๆ ในเครื่อง เบราว์เซอร์จะไม่จำสิทธิ์ไมค์ (พอใช้ผ่านแอปที่ติดตั้งแล้วจะจำสิทธิ์ถาวรครับ)'
                : 'ยังไม่อนุญาตไมค์ — กดรูปไมค์/แม่กุญแจข้างช่องลิงก์แล้วเลือก "อนุญาต"';
            stopMicWaveMonitor();
        } else if (errCode === 'audio-capture') {
            vss.micStatus = 'error';
            vss.micErrorMsg = 'ไม่พบเสียงจากไมโครโฟน — เช็กไมค์ที่ตั้งค่าไว้ใน Windows';
        } else if (errCode === 'network') {
            vss.micStatus = 'error';
            vss.micErrorMsg = 'ระบบแปลงเสียงขาดการเชื่อมต่อชั่วคราว — กดปุ่มเปิดไมค์ใหม่หรือใช้ช่องค้นหาด้านบนได้';
        }
        renderVssControlsState();
        if (vss.overlayOpen) renderVssOverlayContent();
    }

    /**
     * Alt+V Smart Toggle:
     * 1) VSS OFF -> Turn ON VSS listening (bright screen + glowing pill, ready to auto-popup on voice match)
     * 2) VSS ON + Overlay hidden -> Open 5-Card Overlay immediately (for manual search / quick pick)
     * 3) VSS ON + Overlay open -> Close Overlay & turn OFF VSS
     */
    function toggleVssOverlayMode() {
        ensureVssDom();
        if (!vss.modeActive) {
            activateVssMode();
        } else if (!vss.overlayOpen) {
            openVssOverlay(true);
        } else {
            deactivateVssMode();
        }
    }

    /**
     * Hook called by index.html's evaluateVoiceSlideSuggestions() whenever speech produces matches.
     * Supports Auto-Freeze while overlay is open so rapid preaching NEVER causes cards to flicker under the mouse!
     */
    function onVssMatchesUpdated(matches, combinedSpeech) {
        const incoming = Array.isArray(matches) ? matches.slice(0, VSS_MAX_CARDS) : [];
        const speechStr = (combinedSpeech || '').trim();
        if (speechStr) vss.lastSpeechText = speechStr;

        if (!vss.modeActive) {
            vss.voiceMatches = incoming;
            renderVssControlsState();
            return;
        }

        // If user is typing manually or drilling down, silently stash latest voice matches without interrupting
        if (vss.overlayOpen && (vss.manualQuery.trim() || vss.drillStack.length > 0)) {
            if (incoming.length > 0) {
                vss.pendingVoiceMatches = incoming;
                vss.pendingSpeechText = speechStr;
            }
            renderVssControlsState();
            return;
        }

        // If overlay is ALREADY open and Freeze-Lock is ON, keep the 5 cards rock-steady and show the "New Set Ready (Space)" button!
        if (vss.overlayOpen && vss.freezeWhileOpen && vss.voiceMatches.length > 0) {
            const curSig = vss.voiceMatches.map(x => x.media?.id).join(',');
            const newSig = incoming.map(x => x.media?.id).join(',');
            if (incoming.length > 0 && newSig !== curSig) {
                vss.pendingVoiceMatches = incoming;
                vss.pendingSpeechText = speechStr;
                renderVssControlsState();
            }
            return;
        }

        vss.voiceMatches = incoming;
        vss.pendingVoiceMatches = null;
        vss.pendingSpeechText = '';
        renderVssControlsState();

        if (vss.voiceMatches.length > 0) {
            const sig = vss.voiceMatches.map(x => x.media?.id).join(',') + '|' + vss.lastSpeechText;
            const inCooldown = Date.now() < vss.dismissedUntilMs;
            if (!vss.overlayOpen && (sig === vss.lastDismissedSig || inCooldown)) {
                return;
            }
            openVssOverlay(false);
        } else if (vss.overlayOpen) {
            renderVssOverlayContent();
        }
    }

    // Register Alt+V in DaVinci Interactive Keyboard Reference if available
    function registerVssKeyboardHint() {
        if (typeof DR_KEY_BINDINGS !== 'undefined' && DR_KEY_BINDINGS.KeyV && Array.isArray(DR_KEY_BINDINGS.KeyV.entries)) {
            const already = DR_KEY_BINDINGS.KeyV.entries.some(e => e.combo && e.combo.includes('Alt+V'));
            if (!already) {
                DR_KEY_BINDINGS.KeyV.entries.push({
                    mode: 'studio',
                    combo: 'Alt+V (กดได้ทุกภาษา)',
                    title: 'โหมด Voice Slide Suggest 5 ภาพลอยกลางจอ (VSS)',
                    desc: 'กดครั้งที่ 1 เปิด AI ฟังเสียง (เจอคำตรงจอจะมืดลงพร้อม 5 ภาพมุมดาวอัตโนมัติ) • กดซ้ำเปิดช่องค้นหาทันที • กดอีกครั้งปิดโหมด VSS'
                });
            }
        }
    }

    function bindVssTopButton() {
        const btn = document.getElementById('btnToggleVssMode');
        if (btn && !btn.dataset.vssBound) {
            btn.dataset.vssBound = '1';
            btn.addEventListener('click', () => toggleVssOverlayMode());
        }
    }

    // Auto-init PWA WCO support, top button & keyboard hint cleanly
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initPwaWindowControlsOverlaySupport();
            bindVssTopButton();
            registerVssKeyboardHint();
        });
    } else {
        initPwaWindowControlsOverlaySupport();
        bindVssTopButton();
        registerVssKeyboardHint();
    }

    // Expose public API
    window.toggleVssOverlayMode = toggleVssOverlayMode;
    window.openVssOverlay = openVssOverlay;
    window.dismissVssOverlay = dismissVssOverlay;
    window.activateVssMode = activateVssMode;
    window.deactivateVssMode = deactivateVssMode;
    window.onVssMatchesUpdated = onVssMatchesUpdated;
    window.onVssLiveSpeechHeard = onVssLiveSpeechHeard;
    window.onVssMicError = onVssMicError;
    window.syncPwaWindowControlsOverlay = syncPwaWindowControlsOverlay;
    window._vssTestApi = {
        computeManualSearchMatches,
        computeRelatedSlidesPool,
        PENTAGON_SLOTS,
        VSS_MAX_CARDS
    };
})();
