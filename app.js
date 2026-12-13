/**
 * On localhost, the Torn API does not send Access-Control-Allow-Origin, so direct fetch() fails.
 * Vite proxies /.torn-api-proxy → https://api.torn.com (see vite.config.js).
 */
(function registerTornApiDevProxyUrl() {
    window.getTornApiFetchUrl = function (url) {
        if (!url || typeof url !== 'string') return url;
        try {
            if (typeof location === 'undefined') return url;
            const h = String(location.hostname || '').toLowerCase();
            if (h !== 'localhost' && h !== '127.0.0.1') return url;
            const u = new URL(url, location.origin);
            if (u.hostname !== 'api.torn.com') return url;
            return '/.torn-api-proxy' + u.pathname + u.search;
        } catch (e) {
            return url;
        }
    };
})();

/**
 * Normalize Torn user profile (v1) identity fields. Handles legacy faction_id and newer faction.id,
 * and coerces player_id to a number so ADMIN_USER_IDS.includes(...) works.
 */
window.parseTornProfileIdentity = function (data) {
    if (!data || typeof data !== 'object' || data.error) return null;
    const playerIdRaw = data.player_id != null ? data.player_id : data.id;
    const playerIdNum = playerIdRaw != null && playerIdRaw !== '' ? Number(playerIdRaw) : NaN;
    const fac = data.faction && typeof data.faction === 'object' ? data.faction : null;
    let factionIdRaw = null;
    if (data.faction_id != null && String(data.faction_id).trim() !== '') {
        factionIdRaw = data.faction_id;
    } else if (fac && fac.faction_id != null && String(fac.faction_id).trim() !== '') {
        factionIdRaw = fac.faction_id;
    } else if (fac && fac.id != null && String(fac.id).trim() !== '') {
        factionIdRaw = fac.id;
    }
    const factionId =
        factionIdRaw != null && String(factionIdRaw).trim() !== '' && Number(factionIdRaw) !== 0
            ? String(factionIdRaw).trim()
            : null;
    const factionName =
        (data.faction_name && String(data.faction_name)) ||
        (fac && (fac.faction_name || fac.name) && String(fac.faction_name || fac.name)) ||
        '';
    return {
        name: data.name || data.player_name || '',
        playerId: Number.isFinite(playerIdNum) ? playerIdNum : null,
        factionId: factionId,
        factionName: factionName || (factionId ? 'Faction ' + factionId : 'Unknown Faction'),
    };
};

/** Shared "Name [ID]" toggle for member/player columns across tools (localStorage). */
(function initToolsMemberDisplay() {
    const STORAGE_KEY = 'war_report_payout_show_member_id';
    function get() {
        try {
            return localStorage.getItem(STORAGE_KEY) === '1';
        } catch (e) {
            return false;
        }
    }
    function set(on) {
        try {
            if (on) localStorage.setItem(STORAGE_KEY, '1');
            else localStorage.removeItem(STORAGE_KEY);
        } catch (e) { /* ignore */ }
    }
    window.toolsGetShowMemberIdInBrackets = get;
    window.toolsSetShowMemberIdInBrackets = set;
    window.toolsFormatMemberDisplayLabel = function (player, showId) {
        if (showId == null) showId = get();
        const name =
            player && player.name && String(player.name).trim()
                ? String(player.name).trim()
                : 'Unknown';
        if (!showId || player == null || player.id == null || player.id === '') return name;
        return name + ' [' + player.id + ']';
    };
    window.toolsCsvMemberCell = function (player) {
        const s = window.toolsFormatMemberDisplayLabel(player, get());
        return '"' + String(s).replace(/"/g, '""') + '"';
    };
    /** For <a href=profile>: store base name + id so toolsRefreshDomMemberLabels can update text when toggling [ID]. */
    window.toolsMemberLinkAttrs = function (name, id) {
        const mid = id != null && id !== '' ? String(id).replace(/"/g, '&quot;') : '';
        const mbn = encodeURIComponent(name == null || name === '' ? 'Unknown' : String(name));
        return mid ? ' data-mid="' + mid + '" data-mbn="' + mbn + '"' : ' data-mbn="' + mbn + '"';
    };
    window.toolsRefreshDomMemberLabels = function () {
        const show = get();
        document.querySelectorAll('a[data-mbn][data-mid]').forEach((el) => {
            let base;
            try {
                base = decodeURIComponent(el.getAttribute('data-mbn') || '') || 'Unknown';
            } catch (e) {
                base = 'Unknown';
            }
            const id = el.getAttribute('data-mid');
            el.textContent = show && id ? base + ' [' + id + ']' : base;
        });
    };
    /** @param {string} leftInnerHtml — e.g. `<span>Member <span class="sort-indicator"></span></span>` */
    window.toolsMemberColumnHeaderWrap = function (leftInnerHtml, options) {
        const o = options || {};
        const align = o.align || 'center';
        const color = o.labelColor || '#999';
        const checked = get() ? 'checked' : '';
        return (
            '<div style="display:flex;flex-direction:row;align-items:center;justify-content:' +
            align +
            ';gap:8px;flex-wrap:wrap;">' +
            leftInnerHtml +
            '<label class="tools-member-id-cb-label" style="display:inline-flex;align-items:center;gap:4px;font-weight:normal;font-size:11px;color:' +
            color +
            ';cursor:pointer;margin:0;" title="Show Name [player ID] like in Torn (for spreadsheets)">' +
            '<input type="checkbox" class="tools-show-member-id-cb" ' +
            checked +
            ' style="accent-color:#ffd700;flex-shrink:0;" />' +
            '[ID]</label></div>'
        );
    };
    if (!window._toolsMemberIdDelegationAttached) {
        window._toolsMemberIdDelegationAttached = true;
        document.addEventListener(
            'click',
            (e) => {
                const el = e.target && e.target.closest && e.target.closest('.tools-member-id-cb-label');
                if (el) e.stopPropagation();
            },
            true
        );
        document.addEventListener('change', (e) => {
            const t = e.target;
            if (!t || !t.classList || !t.classList.contains('tools-show-member-id-cb')) return;
            set(!!t.checked);
            try {
                document.querySelectorAll('.tools-show-member-id-cb').forEach((cb) => {
                    cb.checked = t.checked;
                });
            } catch (err) { /* ignore */ }
            if (typeof window.toolsRefreshDomMemberLabels === 'function') {
                window.toolsRefreshDomMemberLabels();
            }
            window.dispatchEvent(new CustomEvent('toolsMemberIdDisplayChanged'));
        });
    }
})();

document.addEventListener('DOMContentLoaded', () => {
    const appContent = document.getElementById('app-content');

    // Contact link for feedback (Torn profile XID)
    const CONTACT_TORN_PROFILE_ID = 2935825;
    const contactLink = document.getElementById('contactProfileLink');
    if (contactLink) {
        contactLink.href = `https://www.torn.com/profiles.php?XID=${CONTACT_TORN_PROFILE_ID}`;
    }

    /** Format decimal hours as H:MM (e.g. 1.5 -> "1:30"). Returns "-" for null/invalid. */
    function formatHoursMinutes(decimalHours) {
        if (decimalHours == null || typeof decimalHours !== 'number' || isNaN(decimalHours) || decimalHours < 0) return '-';
        let h = Math.floor(decimalHours);
        let m = Math.round((decimalHours - h) * 60);
        if (m >= 60) { m = 0; h += 1; }
        return h + ':' + String(m).padStart(2, '0');
    }

    // API key help tooltip: fixed placement so nav overflow doesn't clip it (VIP welcome or not)
    const apiKeyHelp = document.getElementById('apiKeyHelp');
    if (apiKeyHelp) {
        const tip = apiKeyHelp.querySelector('.api-key-help-tooltip');
        function placeApiKeyHelpTooltip() {
            if (!tip) return;
            const r = apiKeyHelp.getBoundingClientRect();
            const tipW = Math.min(280, window.innerWidth - 16);
            let left = r.left;
            if (left + tipW > window.innerWidth - 8) left = window.innerWidth - tipW - 8;
            if (left < 8) left = 8;
            let top = r.bottom + 8;
            const tipH = tip.offsetHeight || 120;
            if (top + tipH > window.innerHeight - 8) {
                top = Math.max(8, r.top - tipH - 8);
            }
            tip.style.left = left + 'px';
            tip.style.top = top + 'px';
            tip.style.width = tipW + 'px';
            tip.classList.add('is-placed');
        }
        function hideApiKeyHelpTooltip() {
            if (!tip) return;
            if (!apiKeyHelp.classList.contains('is-visible')) {
                tip.classList.remove('is-placed');
            }
        }
        apiKeyHelp.addEventListener('mouseenter', placeApiKeyHelpTooltip);
        apiKeyHelp.addEventListener('focus', placeApiKeyHelpTooltip);
        apiKeyHelp.addEventListener('mouseleave', hideApiKeyHelpTooltip);
        apiKeyHelp.addEventListener('blur', hideApiKeyHelpTooltip);
        apiKeyHelp.addEventListener('click', (e) => {
            e.preventDefault();
            apiKeyHelp.classList.toggle('is-visible');
            if (apiKeyHelp.classList.contains('is-visible')) placeApiKeyHelpTooltip();
            else if (tip) tip.classList.remove('is-placed');
        });
        document.addEventListener('click', (e) => {
            if (apiKeyHelp.classList.contains('is-visible') && !apiKeyHelp.contains(e.target)) {
                apiKeyHelp.classList.remove('is-visible');
                if (tip) tip.classList.remove('is-placed');
            }
        });
        window.addEventListener('scroll', function () {
            if (apiKeyHelp.classList.contains('is-visible') || apiKeyHelp.matches(':hover')) {
                placeApiKeyHelpTooltip();
            }
        }, true);
        window.addEventListener('resize', function () {
            if (tip && tip.classList.contains('is-placed')) placeApiKeyHelpTooltip();
        });
    }

    // Admin system
    const ADMIN_USER_IDS = [2935825, 2093859]; // Admin user IDs (Jimidy, Havean)
    const ADMIN_USER_NAMES = ['Jimidy', 'Havean']; // Admin usernames to exclude from results
    const ADMIN_USER_NAME = 'Jimidy'; // Your username to exclude from results (keeping for backward compatibility)
    const API_SETTINGS_STORAGE_KEYS = {
        tornApiKey: 'tornApiKey',
        rateLimit: 'tornApiRateLimit',
        ffScouterApiKey: 'api_settings_ffscouter_api_key',
        tornStatsApiKey: 'battle_stats_tornstats_api_key'
    };
    let userCache = {}; // Cache for API key -> user data
    let userCachePending = {}; // In-flight API key -> Promise, prevents duplicate profile calls
    let showAdminData = false; // Global toggle for showing admin data
    
    // Dynamic rate limiting: Track API call timestamps in rolling 60-second window
    window.apiCallTracker = window.apiCallTracker || [];
    
    // User-configurable rate limit (stored in localStorage, default 90)
    const getRateLimit = () => {
        const stored = localStorage.getItem(API_SETTINGS_STORAGE_KEYS.rateLimit);
        return stored ? parseInt(stored, 10) : 90; // Default to 90 (safety margin)
    };
    
    const setRateLimit = (limit) => {
        localStorage.setItem(API_SETTINGS_STORAGE_KEYS.rateLimit, limit.toString());
        // Update the interval calculation
        window.CALL_INTERVAL_MS = (60 * 1000) / limit; // Dynamic interval based on rate limit
    };
    
    // Initialize rate limit from storage or default
    setRateLimit(getRateLimit()); // This also sets CALL_INTERVAL_MS

    function normalizeTornApiKey(value) {
        return String(value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
    }

    function getStoredTornApiKey() {
        return normalizeTornApiKey(localStorage.getItem(API_SETTINGS_STORAGE_KEYS.tornApiKey));
    }

    function setStoredTornApiKey(value) {
        const key = normalizeTornApiKey(value);
        localStorage.setItem(API_SETTINGS_STORAGE_KEYS.tornApiKey, key);
        return key;
    }

    function getLocalOnlyApiKey(storageKey) {
        return String(localStorage.getItem(storageKey) || '').trim();
    }

    function setLocalOnlyApiKey(storageKey, value) {
        const key = String(value || '').trim();
        if (key) localStorage.setItem(storageKey, key);
        else localStorage.removeItem(storageKey);
        return key;
    }

    function getFfScouterApiKey(fallbackApiKey) {
        return getLocalOnlyApiKey(API_SETTINGS_STORAGE_KEYS.ffScouterApiKey) || normalizeTornApiKey(fallbackApiKey) || getStoredTornApiKey();
    }

    function getTornStatsApiKey() {
        return getLocalOnlyApiKey(API_SETTINGS_STORAGE_KEYS.tornStatsApiKey);
    }

    function apiSettingsLinkHtml(label) {
        const text = String(label || 'API Settings')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        return '<a href="#" class="api-settings-open-link">' + text + '</a>';
    }

    window.getApiSettingsTornApiKey = getStoredTornApiKey;
    window.getApiSettingsFfScouterApiKey = getFfScouterApiKey;
    window.getApiSettingsTornStatsApiKey = getTornStatsApiKey;
    window.apiSettingsLinkHtml = apiSettingsLinkHtml;
    window.openApiSettingsModal = openApiSettingsModal;
    window.closeApiSettingsModal = closeApiSettingsModal;
    
    // Function to clean old timestamps (older than 60 seconds)
    const cleanOldCalls = () => {
        const now = Date.now();
        window.apiCallTracker = window.apiCallTracker.filter(timestamp => (now - timestamp) < 60000);
    };
    
    // Function to get calls made in the last 60 seconds
    const getCallsInLastMinute = () => {
        cleanOldCalls();
        return window.apiCallTracker.length;
    };
    
    // Function to calculate how many calls can be made immediately
    const calculateAvailableCalls = () => {
        cleanOldCalls();
        const callsInLastMinute = window.apiCallTracker.length;
        const currentRateLimit = getRateLimit(); // Get current rate limit (may have changed)
        
        if (callsInLastMinute === 0) {
            // No calls in last minute, can make full batch
            return currentRateLimit;
        }
        
        if (window.apiCallTracker.length === 0) {
            return currentRateLimit;
        }
        
        // Find the oldest call in the tracker
        const oldestCall = Math.min(...window.apiCallTracker);
        const timeSinceOldestCall = Date.now() - oldestCall;
        const secondsRemaining = Math.max(0, 60 - (timeSinceOldestCall / 1000));
        
        // Calculate total remaining capacity in the minute window
        const remainingCapacity = currentRateLimit - callsInLastMinute;
        
        if (remainingCapacity <= 0) {
            // Already at or over limit, need to wait
            return 0;
        }
        
        // We can make calls immediately up to the remaining capacity
        // We don't need to reserve gradual capacity - we'll slow down naturally as we approach the limit
        // Be more aggressive: use most of the remaining capacity immediately
        // Reserve only a small buffer (10%) for gradual calls
        const buffer = Math.ceil(remainingCapacity * 0.1); // 10% buffer
        const availableImmediate = Math.max(0, remainingCapacity - buffer);
        
        return availableImmediate;
    };
    
    // Function to record an API call
    const tornKeyFromUrl = (url) => {
        const match = String(url || '').match(/[?&]key=([^&]+)/);
        if (!match) return '';
        try { return decodeURIComponent(match[1]); } catch (e) { return match[1]; }
    };

    const recordApiCall = (url) => {
        const now = Date.now();
        window.apiCallTracker.push(now);
        const key = tornKeyFromUrl(url);
        if (key) {
            if (!window.apiCallTrackerByKey) window.apiCallTrackerByKey = {};
            if (!window.apiCallTrackerByKey[key]) window.apiCallTrackerByKey[key] = [];
            window.apiCallTrackerByKey[key].push(now);
            window.apiCallTrackerByKey[key] = window.apiCallTrackerByKey[key].filter((t) => (now - t) < 60000);
        }
        cleanOldCalls();
    };

    /** Seconds to wait before retrying after Torn rate-limit — uses same rolling window as preemptive limiter (respects user’s calls/min setting). */
    const getRollingWindowRateLimitWaitSeconds = () => {
        cleanOldCalls();
        if (!window.apiCallTracker.length) return 2;
        const oldestCall = Math.min(...window.apiCallTracker);
        const msLeft = 60000 - (Date.now() - oldestCall);
        return Math.min(60, Math.max(1, Math.ceil(msLeft / 1000)));
    };
    
    // ==================== GLOBAL BATCH API CALLS WITH RATE LIMITING ====================
    /**
     * Helper function for single API call with dynamic rate limiting
     * Useful for dynamic loops where the number of requests is unknown upfront
     * 
     * @param {string} url - The URL to fetch
     * @param {Object} options - Configuration options
     * @param {HTMLElement} options.progressMessage - Element to display progress message
     * @param {HTMLElement} options.progressDetails - Element to display detailed progress
     * @param {boolean} options.retryOnRateLimit - Whether to retry on rate limit errors (default: true)
     * @param {number} options.retryDelay - Delay before retry in ms (default: 30000)
     * @returns {Promise<Object>} The JSON response data
     */
    window.fetchWithRateLimit = async (url, options = {}) => {
        const {
            progressMessage,
            progressDetails,
            retryOnRateLimit = true,
            retryDelay = 30000
        } = options;
        
        // Dynamic rate limiting logic
        const currentCallsInLastMinute = getCallsInLastMinute();
        const currentRateLimit = getRateLimit();
        
        if (currentCallsInLastMinute >= currentRateLimit) {
            // We've hit the limit, need to wait
            const oldestCall = Math.min(...window.apiCallTracker);
            const timeSinceOldestCall = Date.now() - oldestCall;
            const waitTime = Math.ceil(60000 - timeSinceOldestCall);
            
            if (progressMessage) {
                progressMessage.textContent = 'Waiting for API Limit...';
            }
            if (progressDetails) {
                progressDetails.textContent = `API rate limit reached, waiting ${Math.ceil(waitTime / 1000)} seconds...`;
            }
            
            // Countdown
            const waitSeconds = Math.ceil(waitTime / 1000);
            for (let j = waitSeconds; j > 0; j--) {
                if (progressDetails) {
                    progressDetails.textContent = `API rate limit reached, waiting ${j} seconds...`;
                }
                await sleep(1000);
            }
            
            if (progressMessage) {
                progressMessage.textContent = 'Fetching data...';
            }
            if (progressDetails) {
                progressDetails.textContent = 'Resuming data collection...';
            }
            } else {
                const availableImmediate = calculateAvailableCalls();
                if (availableImmediate <= 0) {
                    // Need to wait a bit before making the call
                    await sleep(window.CALL_INTERVAL_MS);
                }
            }
        
        // Make the API call (localhost: use Vite /.torn-api-proxy to avoid Torn CORS)
        const tornFetchUrl = typeof window.getTornApiFetchUrl === 'function' ? window.getTornApiFetchUrl(url) : url;
        try {
            const response = await fetch(tornFetchUrl);
            const data = await response.json();
            
            if (data.error) {
                // Check for rate limit error
                if ((data.error.error === 'Too many requests' || data.code === 2) && retryOnRateLimit) {
                    if (progressMessage) {
                        progressMessage.textContent = 'Waiting for API Limit...';
                    }
                    const waitSeconds = getRollingWindowRateLimitWaitSeconds();
                    for (let j = waitSeconds; j > 0; j--) {
                        if (progressDetails) {
                            progressDetails.textContent = `API rate limit (server) — resuming in ${j}s…`;
                        }
                        await sleep(1000);
                    }
                    if (progressMessage) {
                        progressMessage.textContent = 'Fetching data...';
                    }
                    if (progressDetails) {
                        progressDetails.textContent = 'Resuming data collection...';
                    }

                    // Retry once
                    const retryResponse = await fetch(tornFetchUrl);
                    const retryData = await retryResponse.json();
                    
                    if (retryData.error) {
                        throw new Error(`API Error after retry: ${retryData.error.error || retryData.error}`);
                    }
                    
                    recordApiCall(url);
                    return retryData;
                }
                
                throw new Error(`API Error: ${data.error.error || data.error}`);
            }
            
            recordApiCall(url);
            return data;
        } catch (error) {
            // Re-throw fetch errors
            throw error;
        }
    };
    
    /**
     * Global function for batch API calls with dynamic rate limiting
     * Can be used by any tool that needs to make multiple Torn API calls
     * 
     * @param {Array} requests - Array of request objects or URLs. If objects, should have `url` property. Can also include `id`, `cacheKey`, or other metadata.
     * @param {Object} options - Configuration options
     * @param {Function} options.onProgress - Callback for progress updates: (current, total, successful) => void
     * @param {HTMLElement} options.progressMessage - Element to display progress message
     * @param {HTMLElement} options.progressDetails - Element to display detailed progress
     * @param {HTMLElement} options.progressPercentage - Element to display percentage
     * @param {HTMLElement} options.progressFill - Element for progress bar fill
     * @param {Function} options.onSuccess - Callback for each successful request: (response, request, index) => void
     * @param {Function} options.onError - Callback for errors: (error, request, index) => void
     * @param {boolean} options.retryOnRateLimit - Whether to retry on rate limit errors (default: true)
     * @param {number} options.retryDelay - Delay before retry in ms (default: 30000)
     * @param {boolean} options.useCache - Whether to use caching (default: false). If true, requests should have `cacheKey` property.
     * @param {Function} options.getCache - Optional custom cache getter function: (cacheKey) => cachedData
     * @param {Function} options.setCache - Optional custom cache setter function: (cacheKey, data) => void
     * @param {number} options.progressSegmentStart - Fraction 0–1 where this batch’s progress bar starts (default 0).
     * @param {number} options.progressSegmentWidth - Fraction 0–1 for this batch’s span on the bar (default 1). Use 0.5 + 0.5 for two-phase timeplayed (now → past).
     * @param {string} options.progressDetailsPrefix - Prepended to “Processing request i/n …” (e.g. “Today: ”).
     * @returns {Promise<Array>} Array of results in the same order as requests
     */
    window.batchApiCallsWithRateLimit = async (requests, options = {}) => {
        const {
            onProgress,
            progressMessage,
            progressDetails,
            progressPercentage,
            progressFill,
            onSuccess,
            onError,
            retryOnRateLimit = true,
            retryDelay = 30000,
            useCache = false,
            getCache = null,
            setCache = null,
            progressSegmentStart = 0,
            progressSegmentWidth = 1,
            progressDetailsPrefix = ''
        } = options;
        
        // Use provided cache functions or default to global cache
        const cacheGet = getCache || (useCache ? getCachedData : null);
        const cacheSet = setCache || (useCache ? setCachedData : null);
        
        const results = [];
        let successfulCount = 0;
        let immediateBatchSize = calculateAvailableCalls();
        let callsInImmediateBatch = 0;
        
        // Check cache first if caching is enabled
        const uncachedRequests = [];
        const cachedResults = [];
        
        if (useCache && cacheGet) {
            requests.forEach((request, index) => {
                const cacheKey = request.cacheKey || request.url;
                const cached = cacheGet(cacheKey);
                if (cached) {
                    cachedResults[index] = { success: true, data: cached, request };
                    if (onSuccess) onSuccess(cached, request, index);
                } else {
                    uncachedRequests.push({ request, originalIndex: index });
                }
            });
        } else {
            // No caching, process all requests
            requests.forEach((request, index) => {
                uncachedRequests.push({ request, originalIndex: index });
            });
        }
        
        // Process uncached requests
        for (let i = 0; i < uncachedRequests.length; i++) {
            const { request, originalIndex } = uncachedRequests[i];
            const url = typeof request === 'string' ? request : request.url;
            const requestId = request.id || request.playerId || originalIndex;
            
            // Update progress (optionally a segment of the bar, e.g. first half = “now” timeplayed, second half = “past”)
            const segStart = Math.max(0, Math.min(1, Number(progressSegmentStart) || 0));
            const segW = Math.max(0, Math.min(1, Number(progressSegmentWidth) || 1));
            const fracWithin = requests.length > 0 ? (originalIndex + 1) / requests.length : 1;
            const progress = (segStart + fracWithin * segW) * 100;
            if (progressPercentage) {
                progressPercentage.textContent = `${Math.round(Math.min(100, progress))}%`;
            }
            if (progressFill) {
                progressFill.style.width = `${Math.min(100, progress)}%`;
            }
            if (progressDetails) {
                const pre = progressDetailsPrefix ? String(progressDetailsPrefix) : '';
                progressDetails.textContent = `${pre}Request ${originalIndex + 1}/${requests.length} (${successfulCount + cachedResults.length} ok)`;
            }
            if (onProgress) {
                onProgress(originalIndex + 1, requests.length, successfulCount + cachedResults.length);
            }
            
        // Dynamic rate limiting logic
        const currentCallsInLastMinute = getCallsInLastMinute();
        const currentRateLimit = getRateLimit();
        
        if (currentCallsInLastMinute >= currentRateLimit) {
                // We've hit the limit, need to wait
                const oldestCall = Math.min(...window.apiCallTracker);
                const timeSinceOldestCall = Date.now() - oldestCall;
                const waitTime = Math.ceil(60000 - timeSinceOldestCall);
                
                if (progressMessage) {
                    progressMessage.textContent = 'Waiting for API Limit...';
                }
                if (progressDetails) {
                    progressDetails.textContent = `API rate limit reached, waiting ${Math.ceil(waitTime / 1000)} seconds...`;
                }
                
                // Countdown
                const waitSeconds = Math.ceil(waitTime / 1000);
                for (let j = waitSeconds; j > 0; j--) {
                    if (progressDetails) {
                        progressDetails.textContent = `API rate limit reached, waiting ${j} seconds...`;
                    }
                    await sleep(1000);
                }
                
                // Recalculate after waiting
                immediateBatchSize = calculateAvailableCalls();
                callsInImmediateBatch = 0;
                
                if (progressMessage) {
                    progressMessage.textContent = 'Fetching data...';
                }
                if (progressDetails) {
                    progressDetails.textContent = 'Resuming data collection...';
                }
            } else if (callsInImmediateBatch < immediateBatchSize) {
                // Still in immediate batch, no delay needed
                callsInImmediateBatch++;
            } else {
                // Past immediate batch, add delay between calls
                await sleep(window.CALL_INTERVAL_MS);
            }
            
            // Make the API call (localhost: Vite /.torn-api-proxy → Torn)
            const batchTornUrl = typeof window.getTornApiFetchUrl === 'function' ? window.getTornApiFetchUrl(url) : url;
            try {
                const response = await fetch(batchTornUrl);
                const data = await response.json();
                
                if (data.error) {
                    // Check for rate limit error
                    if ((data.error.error === 'Too many requests' || data.code === 2) && retryOnRateLimit) {
                        if (progressMessage) {
                            progressMessage.textContent = 'Waiting for API Limit...';
                        }
                        const waitSeconds = getRollingWindowRateLimitWaitSeconds();
                        for (let j = waitSeconds; j > 0; j--) {
                            if (progressDetails) {
                                progressDetails.textContent = `API rate limit (server) — resuming in ${j}s…`;
                            }
                            await sleep(1000);
                        }
                        if (progressMessage) {
                            progressMessage.textContent = 'Fetching data...';
                        }
                        if (progressDetails) {
                            progressDetails.textContent = 'Resuming data collection...';
                        }

                        // Retry once
                        const retryResponse = await fetch(batchTornUrl);
                        const retryData = await retryResponse.json();
                        
                        if (retryData.error) {
                            const error = new Error(`API Error after retry: ${retryData.error.error || retryData.error}`);
                            results[originalIndex] = { success: false, error, data: null, request };
                            if (onError) onError(error, request, originalIndex);
                            recordApiCall(url); // Record retry attempt
                            continue;
                        }
                        
                        // Success on retry
                        const retryResult = { success: true, data: retryData, request };
                        results[originalIndex] = retryResult;
                        successfulCount++;
                        recordApiCall(url);
                        // Cache the result if caching is enabled
                        if (useCache && cacheSet && request.cacheKey) {
                            cacheSet(request.cacheKey, retryData);
                        }
                        if (onSuccess) onSuccess(retryData, request, originalIndex);
                        continue;
                    }
                    
                    // Non-rate-limit error or retry disabled
                    const error = new Error(`API Error: ${data.error.error || data.error}`);
                    results[originalIndex] = { success: false, error, data: null, request };
                    if (onError) onError(error, request, originalIndex);
                    continue;
                }
                
                // Success
                const result = { success: true, data, request };
                results[originalIndex] = result;
                successfulCount++;
                recordApiCall(url);
                // Cache the result if caching is enabled
                if (useCache && cacheSet && request.cacheKey) {
                    cacheSet(request.cacheKey, data);
                }
                if (onSuccess) onSuccess(data, request, originalIndex);
                
            } catch (error) {
                results[originalIndex] = { success: false, error, data: null, request };
                if (onError) onError(error, request, originalIndex);
                continue;
            }
        }
        
        // Merge cached results into final results array
        cachedResults.forEach(({ success, data, request }, index) => {
            if (results[index] === undefined) {
                results[index] = { success, data, request };
            }
        });
        
        // Ensure results array has same length as requests array
        while (results.length < requests.length) {
            results.push(null);
        }
        
        return results;
    };

    // Function to get user data from API key
    async function getUserData(apiKey) {
        if (!apiKey) return null;
        
        // Check cache first
        if (userCache[apiKey]) {
            return userCache[apiKey];
        }
        if (userCachePending[apiKey]) {
            return userCachePending[apiKey];
        }
        
        userCachePending[apiKey] = (async function () {
            const url = `https://api.torn.com/user/?selections=profile&key=${apiKey}`;
            let data;
            if (typeof window.fetchWithRateLimit === 'function') {
                data = await window.fetchWithRateLimit(url, { retryOnRateLimit: true, retryDelay: 30000 });
            } else {
                const fetchUrl =
                    typeof window.getTornApiFetchUrl === 'function' ? window.getTornApiFetchUrl(url) : url;
                const response = await fetch(fetchUrl);
                data = await response.json();
            }
            
            
            if (data.error) {
                console.error('API Error:', data.error);
                window.__lastTornUserDataError = data.error;
                return null;
            }

            const parsed =
                typeof window.parseTornProfileIdentity === 'function'
                    ? window.parseTornProfileIdentity(data)
                    : null;
            if (!parsed || parsed.playerId == null) return null;

            const userData = {
                name: parsed.name,
                playerId: parsed.playerId,
                profileUrl: `https://www.torn.com/profiles.php?XID=${parsed.playerId}`,
                factionName: parsed.factionName,
                factionId: parsed.factionId
            };
            
            // Cache the result
            window.__lastTornUserDataError = null;
            userCache[apiKey] = userData;
            return userData;
        })();

        try {
            return await userCachePending[apiKey];
        } catch (error) {
            if (error?.message !== 'Failed to fetch' && error?.name !== 'TypeError') {
                console.error('Error fetching user data:', error);
            }
            return null;
        } finally {
            delete userCachePending[apiKey];
        }
    }
    window.getUserData = getUserData;

    // ==================== VIP TRACKING SYSTEM ====================
    
    // VIP Level thresholds
    const VIP_LEVELS = {
        1: 10,
        2: 50,
        3: 100
    };
    
    // VIP backend: Firebase Callables (getVipBalance, updateVipBalance, logVipTransaction). Fallback URL only for tool-usage log if needed.
    const GOOGLE_SHEETS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx9dnveoMQYIAzjvsBrhzO1Fl9y29SAUsqLlQLG4YSiyIJ0FyAFpbj0idb854_7w87u/exec';

    /** Call Firebase getVipBalance callable with { playerId } or { playerName }; optional apiKey (must match playerId) for Torn faction + pooled tier when no vip row yet. */
    async function fetchVipBalanceFromBackend(opts) {
        try {
            if (typeof firebase === 'undefined' || !firebase.functions) return null;
            const fn = firebase.functions().httpsCallable('getVipBalance');
            const res = await fn(opts);
            const data = res && res.data;
            return data || null;
        } catch (e) {
            console.error('VIP getVipBalance callable error:', e);
            return null;
        }
    }

    // Get admin API key (stored in localStorage with key 'adminApiKey')
    function getAdminApiKey() {
        // Admin API key should be set via admin dashboard or localStorage
        // For security, this should only be accessible to admins
        const adminKey = localStorage.getItem('adminApiKey');
        if (adminKey) {
            return adminKey;
        }
        // Fallback: if current user is admin, use their API key
        const currentKey = localStorage.getItem('tornApiKey');
        if (currentKey) {
            // Check if current user is admin (quick check without API call)
            // This is a fallback - ideally admin key should be set separately
            return null; // Will be handled by checking if user is admin
        }
        return null;
    }
    
    // Parse Xanax sent event from events API (keep in sync with server parseIncomingXanaxEventHtml).
    // Torn writes exactly 1 as "some Xanax" and 2+ as "Nx Xanax".
    function parseXanaxEvent(eventText) {
        const s = String(eventText || '');
        if (!/xanax/i.test(s)) return null;

        let amount = null;
        let shape = '';
        const fromCount = s.match(/You were sent (\d+)x Xanax from/i);
        if (fromCount) {
            amount = parseInt(fromCount[1], 10);
            shape = 'from';
        } else if (/You were sent some Xanax from/i.test(s)) {
            amount = 1;
            shape = 'from';
        } else if (!/you sent (?:\d+x|some) xanax/i.test(s.replace(/<[^>]+>/g, ' '))) {
            const toYouCount = s.match(/sent (\d+)x Xanax to you/i);
            if (toYouCount) {
                amount = parseInt(toYouCount[1], 10);
                shape = 'to-you';
            } else if (/sent some Xanax to you/i.test(s)) {
                amount = 1;
                shape = 'to-you';
            }
        }
        if (!Number.isFinite(amount) || amount <= 0) return null;

        let playerId = null;
        const idPatterns = [/[?&]XID=(\d+)\b/i, /\bXID\s*=\s*(\d+)/i];
        for (let i = 0; i < idPatterns.length; i++) {
            const m = s.match(idPatterns[i]);
            if (m) {
                const id = parseInt(m[1], 10);
                if (Number.isFinite(id) && id > 0) {
                    playerId = id;
                    break;
                }
            }
        }
        if (!playerId) return null;

        const qty = '(?:\\d+x|some)';
        let playerName = '';
        const anchorRe = shape === 'from'
            ? new RegExp('You were sent ' + qty + ' Xanax from\\s*(?:<a\\b[^>]*>)([\\s\\S]*?)<\\/a>', 'i')
            : new RegExp('<a\\b[^>]*>([\\s\\S]*?)<\\/a>\\s*sent ' + qty + ' Xanax to you', 'i');
        const fromAnchor = s.match(anchorRe);
        if (fromAnchor) {
            playerName = String(fromAnchor[1] || '')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }
        if (!playerName) {
            const plainRe = shape === 'from'
                ? new RegExp('You were sent ' + qty + ' Xanax from\\s+([^<\\n][^<]{0,80})', 'i')
                : new RegExp('(?:^|>)\\s*([^<\\n]{1,80}?)\\s+sent ' + qty + ' Xanax to you', 'i');
            const plain = s.match(plainRe);
            if (plain) playerName = String(plain[1] || '').replace(/\s+/g, ' ').trim();
        }
        if (!playerName) playerName = 'Player ' + playerId;

        return {
            amount: amount,
            playerId: playerId,
            playerName: playerName
        };
    }
    
    const VIP_DEDUCTION_INTERVAL_MS = 2 * 24 * 60 * 60 * 1000; // 48 hours
    // Calculate deductions based on time elapsed (1 xanax per 2 days)
    function calculateDeductions(lastDeductionDate, currentDate) {
        if (!lastDeductionDate) return 0;
        const lastDate = new Date(lastDeductionDate);
        const current = new Date(currentDate);
        return Math.floor((current - lastDate) / VIP_DEDUCTION_INTERVAL_MS);
    }
    
    // Determine VIP level from balance
    function getVipLevel(balance) {
        if (balance >= VIP_LEVELS[3]) return 3;
        if (balance >= VIP_LEVELS[2]) return 2;
        if (balance >= VIP_LEVELS[1]) return 1;
        return 0;
    }

    /** Balance used for VIP tier when faction pooling applies (any VIP doc(s) with same factionId; sum drives tier). */
    function getEffectiveBalanceForVipTier(vipData) {
        if (!vipData) return 0;
        if (vipData.factionId && (vipData.factionMemberCount || 0) >= 1 && vipData.factionCombinedBalance != null) {
            return Number(vipData.factionCombinedBalance) || 0;
        }
        return Number(vipData.currentBalance) || 0;
    }

    function getStoredTornApiKeyForVipCallable() {
        const k = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
        return k.length === 16 ? k : '';
    }

    // Recruitment tool requires VIP 3
    const RECRUITMENT_VIP_REQUIRED = 3;
    /** Member Performance (date-range roster) requires VIP 1+ */
    const MEMBER_PERFORMANCE_VIP_REQUIRED = 1;
    /** Faction Newsletter — coming soon for everyone except early-access player IDs (Jimidy). */
    const NEWSLETTER_EARLY_ACCESS_PLAYER_IDS = [2935825];
    const NEWSLETTER_STATUS_BADGE = 'alpha · VIP 3';
    window.currentVipLevel = window.currentVipLevel ?? 0;
    /** True only after we've fetched VIP (welcome flow); avoids redirecting on refresh before key is validated. */
    window.vipLevelKnown = window.vipLevelKnown ?? false;
    window.hasNewsletterAccess = window.hasNewsletterAccess ?? false;

    function playerHasNewsletterAccess(playerId) {
        const pid = Number(playerId);
        return Number.isFinite(pid) && NEWSLETTER_EARLY_ACCESS_PLAYER_IDS.includes(pid);
    }

    /** Nav + home card: coming soon unless player is on the early-access list. */
    function applyNewsletterGating(hasAccess) {
        window.hasNewsletterAccess = hasAccess === true;
        const tooltip = 'Coming soon — Faction Newsletter is not public yet.';
        document.querySelectorAll(
            '#mainNav a[href="#newsletter"], a.tool-card[href="#newsletter"], .tool-cards-grid a[href="#newsletter"]'
        ).forEach((a) => {
            if (window.hasNewsletterAccess) {
                a.classList.remove('coming-soon-locked');
                a.removeAttribute('title');
                const wrap = a.closest('.tool-card-coming-soon-wrap');
                if (wrap && wrap.parentNode) {
                    wrap.parentNode.insertBefore(a, wrap);
                    wrap.remove();
                }
                const badge = a.querySelector('.newsletter-access-badge');
                if (badge) badge.textContent = NEWSLETTER_STATUS_BADGE;
            } else {
                a.classList.add('coming-soon-locked');
                a.setAttribute('title', tooltip);
                const badge = a.querySelector('.newsletter-access-badge');
                if (badge) badge.textContent = NEWSLETTER_STATUS_BADGE;
                if (a.classList.contains('tool-card') && !a.closest('.tool-card-coming-soon-wrap')) {
                    const wrap = document.createElement('div');
                    wrap.className = 'tool-card-coming-soon-wrap';
                    a.parentNode.insertBefore(wrap, a);
                    wrap.appendChild(a);
                    const lockBadge = document.createElement('span');
                    lockBadge.className = 'tool-card-coming-soon-badge';
                    lockBadge.setAttribute('aria-hidden', 'true');
                    lockBadge.textContent = 'Coming soon';
                    wrap.appendChild(lockBadge);
                }
            }
        });
    }

    function applyNewsletterRedirectsForCurrentHash() {
        const page = (window.location.hash || '').replace('#', '').split('/')[0];
        if (page !== 'newsletter') return;
        if (window.hasNewsletterAccess) {
            loadPage('pages/newsletter.html');
        } else {
            loadPage('pages/newsletter-coming-soon.html');
        }
    }

    /** Apply VIP gating to Recruitment (VIP 3) and Member Performance (VIP 1): nav + home tool cards. */
    function applyVipGating(vipLevel) {
        const level = vipLevel ?? window.currentVipLevel ?? 0;
        window.currentVipLevel = level;

        const hasRecruitment = level >= RECRUITMENT_VIP_REQUIRED;
        const recruitTooltip = 'Requires VIP 3. Send Xanax to Jimidy to unlock this tool.';
        document.querySelectorAll('#mainNav a[href="#recruitment"]').forEach((a) => {
            if (hasRecruitment) {
                a.classList.remove('vip-locked');
                a.removeAttribute('title');
            } else {
                a.classList.add('vip-locked');
                a.setAttribute('title', recruitTooltip);
            }
        });
        document.querySelectorAll('a.tool-card[href="#recruitment"], .tool-cards-grid a[href="#recruitment"]').forEach((a) => {
            if (hasRecruitment) {
                a.classList.remove('vip-locked');
                a.removeAttribute('title');
                const wrap = a.closest('.tool-card-vip-wrap');
                if (wrap && wrap.parentNode) {
                    wrap.parentNode.insertBefore(a, wrap);
                    wrap.remove();
                }
            } else {
                a.classList.add('vip-locked');
                a.setAttribute('title', recruitTooltip);
                if (!a.closest('.tool-card-vip-wrap')) {
                    const wrap = document.createElement('div');
                    wrap.className = 'tool-card-vip-wrap';
                    a.parentNode.insertBefore(wrap, a);
                    wrap.appendChild(a);
                    const badge = document.createElement('span');
                    badge.className = 'tool-card-vip-badge';
                    badge.setAttribute('aria-hidden', 'true');
                    badge.textContent = '\uD83D\uDD12  VIP level 3';
                    wrap.appendChild(badge);
                }
            }
        });

        const hasMemberPerformance = level >= MEMBER_PERFORMANCE_VIP_REQUIRED;
        const mprTooltip =
            'Requires VIP 1. Send Xanax to Jimidy to unlock — open “How VIP works” in the sidebar for balance and tiers.';
        document.querySelectorAll('#mainNav a[href="#member-performance"]').forEach((a) => {
            if (hasMemberPerformance) {
                a.classList.remove('vip-locked');
                a.removeAttribute('title');
            } else {
                a.classList.add('vip-locked');
                a.setAttribute('title', mprTooltip);
            }
        });
        document.querySelectorAll(
            'a.tool-card[href="#member-performance"], .tool-cards-grid a[href="#member-performance"]'
        ).forEach((a) => {
            if (hasMemberPerformance) {
                a.classList.remove('vip-locked');
                a.removeAttribute('title');
                const wrap = a.closest('.tool-card-vip-wrap');
                if (wrap && wrap.parentNode) {
                    wrap.parentNode.insertBefore(a, wrap);
                    wrap.remove();
                }
            } else {
                a.classList.add('vip-locked');
                a.setAttribute('title', mprTooltip);
                if (!a.closest('.tool-card-vip-wrap')) {
                    const wrap = document.createElement('div');
                    wrap.className = 'tool-card-vip-wrap';
                    a.parentNode.insertBefore(wrap, a);
                    wrap.appendChild(a);
                    const badge = document.createElement('span');
                    badge.className = 'tool-card-vip-badge';
                    badge.setAttribute('aria-hidden', 'true');
                    badge.textContent = '\uD83D\uDD12  VIP level 1';
                    wrap.appendChild(badge);
                }
            }
        });
        try {
            window.dispatchEvent(
                new CustomEvent('tornToolsVipChanged', { detail: { level: window.currentVipLevel ?? 0 } })
            );
        } catch (e) {
            /* ignore */
        }
    }

    /** After VIP level is known, kick restricted hashes to home (no-op if hash is allowed). */
    function applyVipRedirectsForCurrentHash() {
        if (!window.vipLevelKnown) return;
        const page = (window.location.hash || '').replace('#', '').split('/')[0];
        if (page === 'recruitment' && (window.currentVipLevel ?? 0) < RECRUITMENT_VIP_REQUIRED) {
            window.location.hash = 'home';
            return;
        }
        if (page === 'member-performance' && (window.currentVipLevel ?? 0) < MEMBER_PERFORMANCE_VIP_REQUIRED) {
            window.location.hash = 'home';
        }
    }

    // Get progress to next VIP level
    function getVipProgress(balance, currentLevel) {
        if (currentLevel >= 3) {
            return { nextLevel: null, current: balance, needed: 0, progress: 100 };
        }
        
        const nextLevel = currentLevel + 1;
        const nextThreshold = VIP_LEVELS[nextLevel];
        const currentThreshold = currentLevel > 0 ? VIP_LEVELS[currentLevel] : 0;
        const progress = ((balance - currentThreshold) / (nextThreshold - currentThreshold)) * 100;
        
        return {
            nextLevel: nextLevel,
            current: balance,
            needed: nextThreshold - balance,
            progress: Math.max(0, Math.min(100, progress))
        };
    }
    
    // Calculate cache expiration time based on VIP status.
    // Returns milliseconds until next refetch. Deductions are still applied when reading from cache (see getVipBalance).
    // - No balance: 0 (no cache). Level 0: 2 days. Otherwise: (xanaxUntilDrop * 2 + 2) days so we refetch before they could drop a level.
    function calculateCacheExpiration(vipData) {
        const effBal = getEffectiveBalanceForVipTier(vipData);
        if (!vipData || effBal === 0) {
            return 0; // No cache for users with no balance
        }
        
        const currentLevel = getVipLevel(effBal);
        const currentBalance = effBal;
        
        // If they have no VIP level, cache for 2 days (they could send Xanax anytime)
        if (currentLevel === 0) {
            return 2 * 24 * 60 * 60 * 1000; // 2 days in milliseconds
        }
        
        // Calculate how many Xanax they need to lose before dropping a level
        const thresholdForCurrentLevel = VIP_LEVELS[currentLevel];
        const xanaxUntilDrop = currentBalance - thresholdForCurrentLevel + 1; // +1 to be safe
        
        // If they're already below their current level threshold (shouldn't happen, but safety check)
        if (xanaxUntilDrop <= 0) {
            return 0; // No cache, need to check immediately
        }
        
        // Calculate days until they could drop: Xanax needed * 2 days per Xanax
        // Add 2 days buffer for safety
        const daysUntilDrop = (xanaxUntilDrop * 2) + 2;
        const millisecondsUntilDrop = daysUntilDrop * 24 * 60 * 60 * 1000;
        
        return millisecondsUntilDrop;
    }
    
    // Fetch VIP balance from Firebase (with local cache). Pass meta: { apiKey } so pooled tier works before a vipBalances row exists.
    async function getVipBalance(playerId, useCache = true, meta = null) {
        // Check cache first if enabled
        if (useCache) {
            const cacheKey = `vipBalance_${playerId}`;
            const cacheExpiryKey = `vipBalanceExpiry_${playerId}`;
            
            const cachedData = localStorage.getItem(cacheKey);
            const cacheExpiry = localStorage.getItem(cacheExpiryKey);
            
            if (cachedData && cacheExpiry) {
                const now = Date.now();
                const expiryTime = parseInt(cacheExpiry, 10);
                
                // If cache is still valid, return cached data (but recalculate deductions)
                if (now < expiryTime) {
                    try {
                        const vipData = JSON.parse(cachedData);
                        
                        // Recalculate deductions based on time elapsed since last deduction
                        if (vipData.lastDeductionDate) {
                            const nowISO = new Date().toISOString();
                            const deductions = calculateDeductions(vipData.lastDeductionDate, nowISO);
                            
                            if (deductions > 0) {
                                // Apply deductions to cached balance
                                vipData.currentBalance = Math.max(0, vipData.currentBalance - deductions);
                                vipData.lastDeductionDate = nowISO;
                                if ((vipData.factionMemberCount || 0) >= 1 && vipData.factionCombinedBalance != null) {
                                    vipData.factionCombinedBalance = Math.max(
                                        0,
                                        Number(vipData.factionCombinedBalance) - deductions
                                    );
                                }
                                vipData.vipLevel = getVipLevel(getEffectiveBalanceForVipTier(vipData));
                                localStorage.setItem(cacheKey, JSON.stringify(vipData));
                            } else {
                                vipData.vipLevel = getVipLevel(getEffectiveBalanceForVipTier(vipData));
                            }
                        } else {
                            vipData.vipLevel = getVipLevel(getEffectiveBalanceForVipTier(vipData));
                        }
                        
                        return vipData;
                    } catch (e) {
                        // If cache is corrupted, clear it and fetch fresh
                        localStorage.removeItem(cacheKey);
                        localStorage.removeItem(cacheExpiryKey);
                    }
                }
            }
        }
        
        // Cache expired or doesn't exist, fetch from Firebase
        try {
            const apiKeyForCall =
                meta && meta.apiKey
                    ? String(meta.apiKey).replace(/[^A-Za-z0-9]/g, '').slice(0, 16)
                    : getStoredTornApiKeyForVipCallable();
            const payload = { playerId: playerId };
            if (apiKeyForCall.length === 16) payload.apiKey = apiKeyForCall;
            const data = await fetchVipBalanceFromBackend(payload);
            if (data && (data.playerId != null || data.playerName != null)) {
                if (useCache) {
                    const cacheKey = `vipBalance_${playerId}`;
                    const cacheExpiryKey = `vipBalanceExpiry_${playerId}`;
                    const expirationTime = Date.now() + calculateCacheExpiration(data);
                    localStorage.setItem(cacheKey, JSON.stringify(data));
                    localStorage.setItem(cacheExpiryKey, expirationTime.toString());
                }
                return data;
            }
            return null;
        } catch (error) {
            console.error('Error fetching VIP balance:', error);
        }
        return null;
    }
    
    // Clear VIP cache for a player (useful when balance is updated)
    function clearVipCache(playerId) {
        localStorage.removeItem(`vipBalance_${playerId}`);
        localStorage.removeItem(`vipBalanceExpiry_${playerId}`);
    }
    
    // Update VIP balance (Firebase Callable). Optional factionName, factionId to show faction in admin table.
    /** Idempotent Xanax credits from Torn event IDs (dedupes refresh); logs each with Torn event time. */
    async function applyVipTornXanaxCreditsDeduped(playerId, playerName, credits, factionName, factionId) {
        if (!credits || credits.length === 0) return null;
        try {
            if (typeof firebase === 'undefined' || !firebase.functions) return null;
            const fn = firebase.functions().httpsCallable('applyVipTornXanaxCredits');
            const payload = {
                playerId,
                playerName,
                credits
            };
            if (factionName != null && factionName !== '') payload.factionName = factionName;
            if (factionId != null && factionId !== '') payload.factionId = String(factionId);
            const res = await fn(payload);
            return res && res.data ? res.data : null;
        } catch (error) {
            console.error('Error applyVipTornXanaxCredits:', error);
            return null;
        }
    }

    async function updateVipBalance(playerId, playerName, totalSent, currentBalance, lastDeductionDate, vipLevel, lastLoginDate, factionName, factionId) {
        try {
            if (typeof firebase === 'undefined' || !firebase.functions) return;
            const fn = firebase.functions().httpsCallable('updateVipBalance');
            const payload = {
                playerId: playerId,
                playerName: playerName,
                totalXanaxSent: totalSent,
                currentBalance: currentBalance,
                lastDeductionDate: lastDeductionDate,
                vipLevel: vipLevel,
                lastLoginDate: lastLoginDate
            };
            if (factionName != null && factionName !== '') payload.factionName = factionName;
            if (factionId != null && factionId !== '') payload.factionId = String(factionId);
            await fn(payload);
        } catch (error) {
            console.error('Error updating VIP balance:', error);
        }
    }
    
    // Log VIP transaction (Firebase Callable)
    async function logVipTransaction(playerId, playerName, amount, transactionType, balanceAfter) {
        try {
            if (typeof firebase === 'undefined' || !firebase.functions) return;
            const fn = firebase.functions().httpsCallable('logVipTransaction');
            await fn({
                timestamp: new Date().toISOString(),
                playerId: playerId,
                playerName: playerName,
                amount: amount,
                transactionType: transactionType,
                balanceAfter: balanceAfter
            });
        } catch (error) {
            console.error('Error logging VIP transaction:', error);
        }
    }
    
    async function touchVipLogin(playerId, apiKey) {
        try {
            if (typeof firebase === 'undefined' || !firebase.functions) return null;
            const keyClean = String(apiKey || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
            if (keyClean.length !== 16) return null;
            const fn = firebase.functions().httpsCallable('touchVipLogin');
            const res = await fn({ playerId: String(playerId), apiKey: keyClean });
            return res && res.data ? res.data : null;
        } catch (error) {
            console.warn('[VIP] touchVipLogin:', error && (error.message || error.code));
            return null;
        }
    }

    // Check for new Xanax events and update balances
    async function checkAndUpdateVipStatus(userApiKey, userData) {
        const vipMeta = { apiKey: userApiKey };
        await touchVipLogin(userData.playerId, userApiKey);

        // Try to get admin API key for Xanax event feed (optional — login/faction still update without it)
        let adminApiKey = getAdminApiKey();
        
        if (!adminApiKey) {
            const isCurrentUserAdmin = await isAdmin();
            if (isCurrentUserAdmin) {
                adminApiKey = userApiKey;
            }
        }
        
        try {
            // Use cache when possible — Xanax credits come from Torn events, not balance re-reads
            let vipData = await getVipBalance(userData.playerId, true, vipMeta);
            
            // If not found by ID, try to find by name (for backfilled data where playerId was 0)
            if (!vipData) {
                try {
                    const data = await fetchVipBalanceFromBackend({ playerName: userData.name });
                    if (data && data.playerName === userData.name) {
                        vipData = data;
                        if (vipData.playerId === 0 || !vipData.playerId) {
                            vipData.playerId = userData.playerId;
                        }
                    }
                } catch (error) {
                    console.error('Error fetching VIP balance by name:', error);
                }
            } else if (vipData.playerId === 0 || !vipData.playerId) {
                // Update player ID if it was 0 (from backfill) or missing
                vipData.playerId = userData.playerId;
            }
            
            // If still no VIP data, create new entry
            if (!vipData) {
                vipData = {
                    playerId: userData.playerId,
                    playerName: userData.name,
                    totalXanaxSent: 0,
                    currentBalance: 0,
                    lastDeductionDate: null,
                    vipLevel: 0,
                    lastLoginDate: null
                };
            }
            
            // Check last 30 days for Xanax events (requires admin event-feed key)
            if (adminApiKey) {
            const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
            const fromTimestamp = Math.floor(thirtyDaysAgo.getTime() / 1000);
            
            // Fetch events from admin's API (checking last 30 days, max 100 events)
            const eventsResponse = await fetch(`https://api.torn.com/user/?selections=events&from=${fromTimestamp}&key=${adminApiKey}`);
            const eventsData = await eventsResponse.json();
            
            if (eventsData.error) {
                console.error('Error fetching events:', eventsData.error);
            } else {
            // Xanax sent to admin: one row per Torn event, deduped by event id (refresh-safe)
            const events = eventsData.events || {};
            const credits = [];
            for (const [eventId, event] of Object.entries(events)) {
                if (!event || !event.event) continue;
                if (!/xanax/i.test(event.event)) continue;
                if (!/you were sent (?:\d+x|some) xanax from/i.test(event.event) && !/sent (?:\d+x|some) xanax to you/i.test(event.event)) continue;
                const parsed = parseXanaxEvent(event.event);
                if (!parsed || parsed.playerId !== userData.playerId) continue;
                const ts = typeof event.timestamp === 'number' ? event.timestamp : parseInt(event.timestamp, 10);
                if (!Number.isFinite(ts)) continue;
                credits.push({
                    tornEventId: String(eventId),
                    tornEventTimestamp: ts,
                    amount: parsed.amount
                });
            }

            if (credits.length > 0) {
                const applyRes = await applyVipTornXanaxCreditsDeduped(
                    userData.playerId,
                    userData.name,
                    credits,
                    userData.factionName,
                    userData.factionId
                );
                if (applyRes == null) {
                    console.error('[VIP] applyVipTornXanaxCredits failed or unavailable — continuing without new credits this run');
                } else {
                    const fresh = await getVipBalance(userData.playerId, false, vipMeta);
                    if (fresh) {
                        vipData = fresh;
                    } else if (applyRes.balance) {
                        vipData = {
                            playerId: applyRes.balance.playerId,
                            playerName: applyRes.balance.playerName,
                            totalXanaxSent: applyRes.balance.totalXanaxSent,
                            currentBalance: applyRes.balance.currentBalance,
                            lastDeductionDate: applyRes.balance.lastDeductionDate,
                            vipLevel: applyRes.balance.vipLevel,
                            lastLoginDate: applyRes.balance.lastLoginDate
                        };
                        if (userData.factionId != null && String(userData.factionId) !== '') {
                            vipData.factionId = String(userData.factionId);
                        }
                        if (userData.factionName) vipData.factionName = userData.factionName;
                    }
                }
            }
            }
            }
            
            // Calculate deductions
            const now = new Date().toISOString();
            const deductions = calculateDeductions(vipData.lastDeductionDate, now);
            
            if (deductions > 0) {
                vipData.currentBalance = Math.max(0, vipData.currentBalance - deductions);
                vipData.lastDeductionDate = now;
                if ((vipData.factionMemberCount || 0) >= 1 && vipData.factionCombinedBalance != null) {
                    vipData.factionCombinedBalance = Math.max(
                        0,
                        Number(vipData.factionCombinedBalance) - deductions
                    );
                }
                await logVipTransaction(
                    userData.playerId,
                    userData.name,
                    deductions,
                    'Deduction',
                    vipData.currentBalance
                );
            } else if (!vipData.lastDeductionDate) {
                vipData.lastDeductionDate = now;
            }
            vipData.vipLevel = getVipLevel(getEffectiveBalanceForVipTier(vipData));
            vipData.lastLoginDate = now;
            
            await updateVipBalance(
                vipData.playerId,
                vipData.playerName,
                vipData.totalXanaxSent,
                vipData.currentBalance,
                vipData.lastDeductionDate,
                getVipLevel(vipData.currentBalance),
                vipData.lastLoginDate,
                userData.factionName,
                userData.factionId
            );
            
            clearVipCache(vipData.playerId);
            const cacheKey = `vipBalance_${vipData.playerId}`;
            const cacheExpiryKey = `vipBalanceExpiry_${vipData.playerId}`;
            const expirationTime = Date.now() + calculateCacheExpiration(vipData);
            localStorage.setItem(cacheKey, JSON.stringify(vipData));
            localStorage.setItem(cacheExpiryKey, expirationTime.toString());
            
            localStorage.setItem(`lastLogin_${userData.playerId}`, now);
            
            return vipData;
        } catch (error) {
            console.error('Error checking VIP status:', error);
            return null;
        }
    }
    
    // Simple backfill function for specific Xanax events
    // Usage: backfillVipEventsSimple([{playerName: 'Methuzelah', amount: 11}, ...])
    // This writes directly to Google Sheets - playerId will be 0 until player logs in and matches by name
    async function backfillVipEventsSimple(events) {
        console.log(`Starting VIP backfill for ${events.length} events...`);
        
        // Process each event
        for (const event of events) {
            const { playerName, amount } = event;
            
            // Try to get existing VIP data from Google Sheets by name
            // We'll search by getting all balances and finding by name (since we don't have playerId yet)
            let vipData = null;
            
            // For now, create new entry with playerId = 0 (will be updated when player logs in)
            vipData = {
                playerId: 0, // Temporary - will be updated when player logs in and matches by name
                playerName: playerName,
                totalXanaxSent: amount,
                currentBalance: amount,
                lastDeductionDate: null,
                vipLevel: getVipLevel(amount),
                lastLoginDate: null
            };
            
            // Write directly to Google Sheets
            await updateVipBalance(
                vipData.playerId,
                vipData.playerName,
                vipData.totalXanaxSent,
                vipData.currentBalance,
                vipData.lastDeductionDate,
                vipData.vipLevel,
                vipData.lastLoginDate
            );
            
            // Log transaction
            await logVipTransaction(
                vipData.playerId,
                playerName,
                amount,
                'Sent',
                vipData.currentBalance
            );
            
            console.log(`✓ Backfilled ${playerName}: +${amount} Xanax (Total: ${vipData.totalXanaxSent}, Balance: ${vipData.currentBalance}, VIP: ${vipData.vipLevel})`);
        }
        
        console.log(`Backfill complete! Processed ${events.length} events.`);
        console.log('Note: Player IDs (currently 0) will be updated when players log in and match by name.');
    }
    
    // Helper function to match VIP data by name when player logs in and update with real player ID
    async function matchVipDataByName(playerId, playerName) {
        // We need to check Google Sheets for entries with this name and playerId = 0
        // For now, we'll handle this in checkAndUpdateVipStatus by checking if we need to update an existing entry
        // This is a simplified approach - in a full implementation, you'd query Google Sheets by name
        return null; // Will be handled by the main VIP check function
    }
    
    // Backfill VIP data for existing players (call this manually with list of player IDs)
    async function backfillVipData(playerIds, adminApiKey) {
        if (!adminApiKey) {
            adminApiKey = getAdminApiKey();
            if (!adminApiKey) {
                console.error('Admin API key required for backfill');
                return;
            }
        }
        
        console.log(`Starting VIP backfill for ${playerIds.length} players...`);
        
        // Check events from a reasonable time period (e.g., last 30 days)
        const fromTimestamp = Math.floor((Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000);
        
        try {
            const eventsResponse = await fetch(`https://api.torn.com/user/?selections=events&from=${fromTimestamp}&key=${adminApiKey}`);
            const eventsData = await eventsResponse.json();
            
            if (eventsData.error) {
                console.error('Error fetching events for backfill:', eventsData.error);
                return;
            }
            
            const events = eventsData.events || {};
            const xanaxByPlayer = {};
            
            // Parse all Xanax events
            Object.values(events).forEach(event => {
                if (event.event && /xanax/i.test(event.event) && (/you were sent (?:\d+x|some) xanax from/i.test(event.event) || /sent (?:\d+x|some) xanax to you/i.test(event.event))) {
                    const parsed = parseXanaxEvent(event.event);
                    if (parsed && playerIds.includes(parsed.playerId)) {
                        if (!xanaxByPlayer[parsed.playerId]) {
                            xanaxByPlayer[parsed.playerId] = {
                                playerId: parsed.playerId,
                                playerName: parsed.playerName,
                                totalAmount: 0
                            };
                        }
                        xanaxByPlayer[parsed.playerId].totalAmount += parsed.amount;
                    }
                }
            });
            
            // Update balances for each player
            for (const playerId in xanaxByPlayer) {
                const player = xanaxByPlayer[playerId];
                const vipData = {
                    playerId: player.playerId,
                    playerName: player.playerName,
                    totalXanaxSent: player.totalAmount,
                    currentBalance: player.totalAmount, // Start with full amount (deductions will be calculated on next login)
                    lastDeductionDate: null,
                    vipLevel: getVipLevel(player.totalAmount),
                    lastLoginDate: null
                };
                
                await updateVipBalance(
                    vipData.playerId,
                    vipData.playerName,
                    vipData.totalXanaxSent,
                    vipData.currentBalance,
                    vipData.lastDeductionDate,
                    vipData.vipLevel,
                    vipData.lastLoginDate
                );
                
                console.log(`Backfilled ${player.playerName} (ID: ${player.playerId}): ${player.totalAmount} Xanax`);
            }
            
            console.log(`Backfill complete! Processed ${Object.keys(xanaxByPlayer).length} players.`);
        } catch (error) {
            console.error('Error during backfill:', error);
        }
    }
    
    // Display VIP status in welcome message (appends to existing welcome message)
    function displayVipStatus(vipData, playerName) {
        const welcomeMessage = document.getElementById('welcomeMessage');
        if (!welcomeMessage) return;
        if (!vipData) {
            welcomeMessage.classList.remove('welcome-vip-pulse');
            return;
        }

        const tierBal = getEffectiveBalanceForVipTier(vipData);
        const vipLevel = getVipLevel(tierBal);
        vipData.vipLevel = vipLevel;
        function applyWelcomeVipPulse() {
            const level0 = (vipLevel || 0) === 0;
            welcomeMessage.classList.toggle('welcome-vip-pulse', level0);
        }
        
        const progress = getVipProgress(tierBal, vipLevel);
        const factionPoolNote =
            (vipData.factionMemberCount || 0) >= 1 && vipData.factionCombinedBalance != null
                ? '<div style="font-size:0.72em;color:#8a9199;margin-top:6px;">Faction VIP pool: <strong>' +
                  vipData.factionCombinedBalance +
                  '</strong> (' +
                  vipData.factionMemberCount +
                  ' members with VIP) · Your balance: <strong>' +
                  vipData.currentBalance +
                  '</strong></div>'
                : '';
        
        // Check if VIP status is already displayed (to avoid duplicates)
        if (welcomeMessage.innerHTML.includes('VIP') || welcomeMessage.innerHTML.includes('Xanax to VIP')) {
            // VIP status already shown, just update it
            const welcomeText = `<span style="color: var(--accent-color);">Welcome, <strong>${playerName}</strong>!</span>`;
            let vipHtml = '';
            
            if (vipLevel > 0) {
                vipHtml = `
                    <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255, 215, 0, 0.2);">
                        <div style="color: var(--accent-color); font-weight: bold;">⭐ VIP ${vipLevel}</div>
                `;
                
                if (progress.nextLevel) {
                    vipHtml += `
                        <div style="font-size: 0.85em; color: #95a5a6; margin-top: 4px;">
                            ${tierBal}/${VIP_LEVELS[progress.nextLevel]} Xanax to VIP ${progress.nextLevel}
                            <div style="background: rgba(255,255,255,0.1); border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden;">
                                <div style="background: var(--accent-color); height: 100%; width: ${progress.progress}%; transition: width 0.3s;"></div>
                            </div>
                        </div>
                    `;
                } else {
                    vipHtml += `
                        <div style="font-size: 0.85em; color: #95a5a6; margin-top: 4px;">
                            ${tierBal}/${VIP_LEVELS[3]} Xanax — Maximum VIP level!
                            <div style="background: rgba(255,255,255,0.1); border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden;">
                                <div style="background: var(--accent-color); height: 100%; width: 100%; transition: width 0.3s;"></div>
                            </div>
                        </div>
                    `;
                }
                
                vipHtml += factionPoolNote + `<div style="font-size: 0.75em; color: #7f8c8d; margin-top: 6px; font-style: italic;">💡 Send Xanax to <a href="https://www.torn.com/profiles.php?XID=2935825" target="_blank" style="color: var(--accent-color) !important; text-decoration: underline !important; font-weight: normal !important; padding: 0 !important; display: inline !important;">Jimidy</a> to increase your VIP status</div></div>`;
            } else if (progress.nextLevel) {
                vipHtml = `
                    <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255, 215, 0, 0.2);">
                        <div style="font-size: 0.85em; color: #95a5a6;">
                            ${tierBal}/${VIP_LEVELS[progress.nextLevel]} Xanax to VIP ${progress.nextLevel}
                            <div style="background: rgba(255,255,255,0.1); border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden;">
                                <div style="background: var(--accent-color); height: 100%; width: ${progress.progress}%; transition: width 0.3s;"></div>
                            </div>
                        </div>
                        ` + factionPoolNote + `<div style="font-size: 0.75em; color: #7f8c8d; margin-top: 6px; font-style: italic;">💡 Send Xanax to <a href="https://www.torn.com/profiles.php?XID=2935825" target="_blank" style="color: var(--accent-color) !important; text-decoration: underline !important; font-weight: normal !important; padding: 0 !important; display: inline !important;">Jimidy</a> to increase your VIP status</div></div>`;
            }
            
            welcomeMessage.innerHTML = welcomeText + vipHtml;
            applyWelcomeVipPulse();
            return;
        }
        
        // Get current welcome text (preserve it)
        const currentHtml = welcomeMessage.innerHTML;
        let welcomeText = currentHtml;
        
        // If welcome text isn't there, create it
        if (!currentHtml.includes('Welcome')) {
            welcomeText = `<span style="color: var(--accent-color);">Welcome, <strong>${playerName}</strong>!</span>`;
        }
        
        let vipHtml = '';
        if (vipLevel > 0) {
            vipHtml = `
                <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255, 215, 0, 0.2);">
                    <div style="color: var(--accent-color); font-weight: bold;">⭐ VIP ${vipLevel}</div>
            `;
            
            if (progress.nextLevel) {
                vipHtml += `
                    <div style="font-size: 0.85em; color: #95a5a6; margin-top: 4px;">
                        ${tierBal}/${VIP_LEVELS[progress.nextLevel]} Xanax to VIP ${progress.nextLevel}
                        <div style="background: rgba(255,255,255,0.1); border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden;">
                            <div style="background: var(--accent-color); height: 100%; width: ${progress.progress}%; transition: width 0.3s;"></div>
                        </div>
                    </div>
                `;
            } else {
                vipHtml += `
                    <div style="font-size: 0.85em; color: #95a5a6; margin-top: 4px;">
                        ${tierBal}/${VIP_LEVELS[3]} Xanax — Maximum VIP level!
                        <div style="background: rgba(255,255,255,0.1); border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden;">
                            <div style="background: var(--accent-color); height: 100%; width: 100%; transition: width 0.3s;"></div>
                        </div>
                    </div>
                `;
            }
            
            vipHtml += factionPoolNote + `<div style="font-size: 0.75em; color: #7f8c8d; margin-top: 6px; font-style: italic;">💡 Send Xanax to <a href="https://www.torn.com/profiles.php?XID=2935825" target="_blank" style="color: var(--accent-color) !important; text-decoration: underline !important; font-weight: normal !important; padding: 0 !important; display: inline !important;">Jimidy</a> to increase your VIP status</div></div>`;
        } else if (progress.nextLevel) {
            vipHtml = `
                <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255, 215, 0, 0.2);">
                    <div style="font-size: 0.85em; color: #95a5a6;">
                        ${tierBal}/${VIP_LEVELS[progress.nextLevel]} Xanax to VIP ${progress.nextLevel}
                        <div style="background: rgba(255,255,255,0.1); border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden;">
                            <div style="background: var(--accent-color); height: 100%; width: ${progress.progress}%; transition: width 0.3s;"></div>
                        </div>
                    </div>
                    ` + factionPoolNote + `<div style="font-size: 0.75em; color: #7f8c8d; margin-top: 6px; font-style: italic;">💡 Send Xanax to <a href="https://www.torn.com/profiles.php?XID=2935825" target="_blank" style="color: var(--accent-color) !important; text-decoration: underline !important; font-weight: normal !important; padding: 0 !important; display: inline !important;">Jimidy</a> to increase your VIP status</div></div>`;
        }
        
        // Append VIP status to welcome message (don't replace)
        welcomeMessage.innerHTML = welcomeText + vipHtml;
        applyWelcomeVipPulse();
    }

    /** Open on-brand modal explaining VIP balance, tiers, decay, and perks (uses VIP_LEVELS thresholds). */
    function openVipProgramInfoModal() {
        const existing = document.getElementById('vip-program-info-overlay');
        if (existing) existing.remove();

        const v1 = VIP_LEVELS[1];
        const v2 = VIP_LEVELS[2];
        const v3 = VIP_LEVELS[3];
        const overlay = document.createElement('div');
        overlay.id = 'vip-program-info-overlay';
        overlay.className = 'app-modal-overlay';
        overlay.setAttribute('role', 'presentation');
        overlay.innerHTML =
            '<div class="app-modal app-modal-vip-program" role="dialog" aria-modal="true" aria-labelledby="vip-program-info-title">' +
            '<div class="app-modal-header app-modal-vip-program__header">' +
            '<h2 id="vip-program-info-title">VIP program</h2>' +
            '<button type="button" class="app-modal-close" id="vip-program-info-close" aria-label="Close">×</button>' +
            '</div>' +
            '<div class="app-modal-body vip-info-modal-body vip-info-modal-body--scroll">' +
            '<p>Support the tools by sending <strong>Xanax</strong> to <a href="https://www.torn.com/profiles.php?XID=2935825" target="_blank" rel="noopener">Jimidy</a> in Torn. Your <strong>current balance</strong> (tracked here when you use your API key) sets your VIP tier.</p>' +
            '<p><strong>Faction pooling:</strong> Anyone with a matching Torn <strong>faction</strong> on their VIP profile shares a <strong>combined balance total</strong> for VIP level and tool access (even if only one faction mate has paid in). Your first visit uses your API key to read your faction from Torn, then we sum all VIP balances in that faction. Each person’s own balance still decays on its own timer; the welcome bar shows your balance and the combined pool when pooling applies.</p>' +
            '<p><strong>After you send Xanax,</strong> your balance usually updates within about <strong>10 minutes</strong> (the server rechecks your Torn event feed on a schedule). If you don’t want to wait, press <strong>↻ Recheck</strong> next to your welcome message in the sidebar — that pulls new events right away. The button briefly shows a short countdown before you can tap it again.</p>' +
            '<h3>Levels (by current balance)</h3>' +
            '<ul>' +
            '<li><strong>VIP 1</strong> — ' + v1 + '+ Xanax balance</li>' +
            '<li><strong>VIP 2</strong> — ' + v2 + '+ Xanax balance</li>' +
            '<li><strong>VIP 3</strong> — ' + v3 + '+ Xanax balance</li>' +
            '</ul>' +
            '<h3>Balance decay</h3>' +
            '<p>Every <strong>48 hours</strong>, <strong>1 Xanax</strong> is subtracted from your balance (while balance is above zero). If your balance falls below a tier threshold, your VIP level will drop until you send more Xanax.</p>' +
            '<h3>What you unlock</h3>' +
            '<h4>VIP 1</h4>' +
            '<ul>' +
            '<li><strong>War Report</strong> — custom payout end (set your own end date/time in TCT).</li>' +
            '<li><strong>Faction Battle Stats</strong> — <strong>Check Activity</strong> (compare member activity over 1 month, 3 months, or a custom number of days).</li>' +
            '<li><strong>Consumption Tracker</strong> — <strong>Exact war &amp; chain times</strong> for the war→war preset (bounds to the second, plus the ranked-war date shortcut). Without VIP 1, that range uses full TCT calendar days only.</li>' +
            '<li><strong>Member Performance</strong> — date-range roster (OC score, hits, activity, consumption, last online). The tool itself requires VIP 1+.</li>' +
            '</ul>' +
            '<h4>VIP 2</h4>' +
            '<ul>' +
            '<li><strong>War Dashboard</strong> — free to use; some advanced options may be gated later.</li>' +
            '<li><strong>Chain watch</strong> (in War Dashboard) — <strong>VIP 2+</strong> can create or edit the faction schedule and use editor-only tools (extra backup watcher columns, extend visible days, watch attendance review). Anyone in the faction can still <strong>view</strong> the grid and <strong>sign up</strong> for slots once a schedule exists.</li>' +
            '</ul>' +
            '<h4>VIP 3</h4>' +
            '<ul>' +
            '<li><strong>Recruitment</strong> — full access to the Recruitment tool.</li>' +
            '<li><strong>Faction Newsletter</strong> — ranked-war rally mail builder (currently in <strong>alpha</strong> preview; will require <strong>VIP 3</strong> at launch).</li>' +
            '</ul>' +
            '<p>Other tools may show VIP badges as smaller options are added.</p>' +
            '<p class="vip-info-special-offer"><strong>Special offer:</strong> All Xanax sent before the end of <strong>April</strong> will be <strong>doubled</strong> in your balance.</p>' +
            '</div>' +
            '<div class="app-modal-footer app-modal-vip-program__footer">' +
            '<div class="app-modal-actions">' +
            '<button type="button" class="fetch-button" id="vip-program-info-dismiss">Close</button>' +
            '</div></div></div>';

        document.body.appendChild(overlay);

        function closeVipInfoModal() {
            overlay.remove();
            document.removeEventListener('keydown', onKey);
        }
        function onKey(e) {
            if (e.key === 'Escape') closeVipInfoModal();
        }
        document.addEventListener('keydown', onKey);

        overlay.querySelector('#vip-program-info-close').addEventListener('click', closeVipInfoModal);
        overlay.querySelector('#vip-program-info-dismiss').addEventListener('click', closeVipInfoModal);
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) closeVipInfoModal();
        });
    }
    window.openVipProgramInfoModal = openVipProgramInfoModal;

    function setApiSettingsStatus(message, isError) {
        const status = document.getElementById('apiSettingsStatus');
        if (!status) return;
        status.textContent = message || '';
        status.classList.toggle('is-error', !!isError);
    }

    function updateApiSettingsRateLimitHint() {
        const hint = document.getElementById('apiSettingsRateLimitHint');
        if (hint) hint.textContent = `${(window.CALL_INTERVAL_MS || 0).toFixed(0)}ms between Torn API calls.`;
    }

    function syncSidebarApiKeyInput(apiKey) {
        const input = document.getElementById('globalApiKey');
        if (input) input.value = normalizeTornApiKey(apiKey);
    }

    function syncApiSettingsFields() {
        const tornInput = document.getElementById('apiSettingsTornKey');
        const rateInput = document.getElementById('apiSettingsRateLimit');
        const ffInput = document.getElementById('apiSettingsFfScouterKey');
        const tsInput = document.getElementById('apiSettingsTornStatsKey');
        if (tornInput) tornInput.value = getStoredTornApiKey();
        if (rateInput) rateInput.value = String(getRateLimit());
        if (ffInput) ffInput.value = getLocalOnlyApiKey(API_SETTINGS_STORAGE_KEYS.ffScouterApiKey);
        if (tsInput) tsInput.value = getTornStatsApiKey();
        updateApiSettingsRateLimitHint();
        setApiSettingsStatus('', false);
    }

    function openApiSettingsModal() {
        const overlay = document.getElementById('apiSettingsModal');
        if (!overlay) return;
        syncApiSettingsFields();
        overlay.style.display = 'flex';
        overlay.setAttribute('aria-hidden', 'false');
        const firstInput = document.getElementById('apiSettingsTornKey');
        if (firstInput) firstInput.focus();
    }

    function closeApiSettingsModal() {
        const overlay = document.getElementById('apiSettingsModal');
        if (!overlay) return;
        overlay.style.display = 'none';
        overlay.setAttribute('aria-hidden', 'true');
    }

    function saveApiSettingsFromModal() {
        const tornInput = document.getElementById('apiSettingsTornKey');
        const rateInput = document.getElementById('apiSettingsRateLimit');
        const ffInput = document.getElementById('apiSettingsFfScouterKey');
        const tsInput = document.getElementById('apiSettingsTornStatsKey');

        const tornKey = setStoredTornApiKey(tornInput ? tornInput.value : '');
        syncSidebarApiKeyInput(tornKey);

        const rawLimit = rateInput ? parseInt(rateInput.value, 10) : getRateLimit();
        if (Number.isFinite(rawLimit) && rawLimit >= 50 && rawLimit <= 100) {
            setRateLimit(rawLimit);
        } else if (rateInput) {
            rateInput.value = String(getRateLimit());
        }
        updateApiSettingsRateLimitHint();

        setLocalOnlyApiKey(API_SETTINGS_STORAGE_KEYS.ffScouterApiKey, ffInput ? ffInput.value : '');
        setLocalOnlyApiKey(API_SETTINGS_STORAGE_KEYS.tornStatsApiKey, tsInput ? tsInput.value : '');

        updateBattleStatsApiSettingsSummary();

        if (tornKey.length === 16) {
            updateWelcomeMessage();
            window.dispatchEvent(new CustomEvent('apiKeyUpdated', { detail: { apiKey: tornKey } }));
        }

        setApiSettingsStatus('Saved locally in this browser.', false);
    }

    function initApiSettingsModal() {
        document.addEventListener('click', function (e) {
            const link = e.target && e.target.closest ? e.target.closest('.api-settings-open-link') : null;
            if (!link) return;
            e.preventDefault();
            openApiSettingsModal();
        });
        document.getElementById('apiSettingsBtn')?.addEventListener('click', openApiSettingsModal);
        document.getElementById('apiSettingsClose')?.addEventListener('click', closeApiSettingsModal);
        document.getElementById('apiSettingsCancel')?.addEventListener('click', closeApiSettingsModal);
        document.getElementById('apiSettingsSave')?.addEventListener('click', saveApiSettingsFromModal);
        document.getElementById('apiSettingsModal')?.addEventListener('click', function (e) {
            if (e.target && e.target.id === 'apiSettingsModal') closeApiSettingsModal();
        });
        document.getElementById('apiSettingsTornKey')?.addEventListener('input', function () {
            this.value = normalizeTornApiKey(this.value);
        });
        document.getElementById('apiSettingsRateLimit')?.addEventListener('input', function () {
            const limit = parseInt(this.value, 10);
            if (Number.isFinite(limit) && limit >= 50 && limit <= 100) {
                window.CALL_INTERVAL_MS = (60 * 1000) / limit;
                updateApiSettingsRateLimitHint();
            }
        });
    }

    function openApiTermsModal() {
        const overlay = document.getElementById('apiTermsModal');
        if (!overlay) return;
        overlay.style.display = 'flex';
        overlay.setAttribute('aria-hidden', 'false');
        const closeBtn = document.getElementById('apiTermsClose');
        if (closeBtn) closeBtn.focus();
    }

    function closeApiTermsModal() {
        const overlay = document.getElementById('apiTermsModal');
        if (!overlay) return;
        overlay.style.display = 'none';
        overlay.setAttribute('aria-hidden', 'true');
    }

    function initApiTermsModal() {
        document.addEventListener('click', function (e) {
            const openBtn = e.target && e.target.closest ? e.target.closest('.api-key-terms-open') : null;
            if (!openBtn) return;
            e.preventDefault();
            openApiTermsModal();
        });
        document.getElementById('apiTermsClose')?.addEventListener('click', closeApiTermsModal);
        document.getElementById('apiTermsModal')?.addEventListener('click', function (e) {
            if (e.target && e.target.id === 'apiTermsModal') closeApiTermsModal();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            const overlay = document.getElementById('apiTermsModal');
            if (!overlay || overlay.getAttribute('aria-hidden') !== 'false') return;
            closeApiTermsModal();
        });
    }

    initApiSettingsModal();
    initApiTermsModal();
    
    // ==================== END VIP TRACKING SYSTEM ====================
    
    // Function to log tool usage
    async function logToolUsage(toolName) {
        const apiKey = localStorage.getItem('tornApiKey');
        if (!apiKey) return;
        
        const userData = await getUserData(apiKey);
        if (!userData) return;
        
        // Check and update VIP status when tool is used
        await checkAndUpdateVipStatus(apiKey, userData);
        
        const logEntry = {
            timestamp: new Date().toISOString(),
            userName: userData.name,
            playerId: userData.playerId,
            profileUrl: userData.profileUrl,
            factionName: userData.factionName,
            factionId: userData.factionId,
            tool: toolName,
            apiKey: apiKey.substring(0, 8) + '...' // Only store partial key for privacy
        };
        
        console.log('Tool Usage:', logEntry);
        
        // Send to Google Sheets
        try {
            await fetch('https://script.google.com/macros/s/AKfycbx9dnveoMQYIAzjvsBrhzO1Fl9y29SAUsqLlQLG4YSiyIJ0FyAFpbj0idb854_7w87u/exec', {
                method: 'POST',
                mode: 'no-cors',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(logEntry)
            });
            console.log('Successfully logged to Google Sheets');
        } catch (error) {
            console.error('Failed to log to Google Sheets:', error);
            // Fallback to localStorage if Google Sheets fails
            const logs = JSON.parse(localStorage.getItem('toolUsageLogs') || '[]');
            logs.push(logEntry);
            localStorage.setItem('toolUsageLogs', JSON.stringify(logs));
        }
    }

    // Function to check if current user is admin
    async function isAdmin() {
        const apiKey = localStorage.getItem('tornApiKey');
        if (!apiKey) return false;
        
        try {
            const userData = await getUserData(apiKey);
            const pid = userData && userData.playerId != null ? Number(userData.playerId) : NaN;
            return Number.isFinite(pid) && ADMIN_USER_IDS.includes(pid);
        } catch (error) {
            if (error?.message !== 'Failed to fetch' && error?.name !== 'TypeError') {
                console.error('Error checking admin status:', error);
            }
            return false;
        }
    }

    // Function to add admin menu item if user is admin
    async function checkAndAddAdminMenu() {
        const nav = document.querySelector('nav ul');
        const existingAdminItem = document.querySelector('#admin-menu-item');
        
        if (await isAdmin()) {
            // Add admin menu item if it doesn't exist
            if (nav && !existingAdminItem) {
                const adminItem = document.createElement('li');
                adminItem.id = 'admin-menu-item';
                adminItem.innerHTML = '<a href="#admin-dashboard" class="nav-link">🔧 Admin Dashboard</a>';
                nav.appendChild(adminItem);
            }
        } else {
            // Remove admin menu item if it exists and user is not admin
            if (existingAdminItem) {
                existingAdminItem.remove();
            }
        }
    }

    // Function to calculate unique users and tool usage per day from logs
    function calculateUsagePerDay(logs, daysBack) {
        const now = new Date();
        const startDate = new Date(now);
        startDate.setDate(startDate.getDate() - daysBack);
        
        // Filter logs to the time period
        const filteredLogs = logs.filter(log => {
            const logDate = new Date(log.timestamp);
            return logDate >= startDate;
        });
        
        // Group by date: unique users and unique users per tool per day
        const dailyData = {};
        const toolUsageData = {}; // { dateKey: { toolName: Set of users } }
        const dayBreakdown = {}; // { dateKey: { all: { factions }, tools: { [tool]: { factions } } } }
        const allTools = new Set();

        function getOrCreateFaction(bucket, factionName, factionId) {
            if (!bucket.factions[factionName]) {
                bucket.factions[factionName] = {
                    factionName,
                    factionId: factionId || null,
                    members: {}
                };
            }
            return bucket.factions[factionName];
        }

        function addLogToBucket(bucket, log) {
            const factionName = log.factionName || 'No Faction';
            const fac = getOrCreateFaction(bucket, factionName, log.factionId);
            const memberKey = String(log.playerId || log.userName || 'unknown');
            if (!fac.members[memberKey]) {
                fac.members[memberKey] = {
                    userName: log.userName || 'Unknown',
                    playerId: log.playerId || null,
                    profileUrl: log.profileUrl || null,
                    uses: 0
                };
            }
            fac.members[memberKey].uses++;
        }
        
        filteredLogs.forEach(log => {
            const logDate = new Date(log.timestamp);
            const dateKey = logDate.toISOString().split('T')[0]; // YYYY-MM-DD format
            
            // Track unique users per day
            if (!dailyData[dateKey]) {
                dailyData[dateKey] = new Set();
            }
            dailyData[dateKey].add(log.userName);
            
            // Track unique users per tool per day (not total uses)
            if (!toolUsageData[dateKey]) {
                toolUsageData[dateKey] = {};
            }
            if (!toolUsageData[dateKey][log.tool]) {
                toolUsageData[dateKey][log.tool] = new Set();
            }
            toolUsageData[dateKey][log.tool].add(log.userName); // Add user to set (unique per day)
            allTools.add(log.tool);

            if (!dayBreakdown[dateKey]) {
                dayBreakdown[dateKey] = { all: { factions: {} }, tools: {} };
            }
            addLogToBucket(dayBreakdown[dateKey].all, log);
            if (!dayBreakdown[dateKey].tools[log.tool]) {
                dayBreakdown[dateKey].tools[log.tool] = { factions: {} };
            }
            addLogToBucket(dayBreakdown[dateKey].tools[log.tool], log);
        });
        
        // Convert to array format for chart
        const dates = [];
        const uniqueUsers = [];
        const toolUsage = {}; // { toolName: [counts per day] }
        
        // Initialize tool usage arrays
        allTools.forEach(tool => {
            toolUsage[tool] = [];
        });
        
        // Fill in all dates in the range (even if no usage)
        for (let i = daysBack - 1; i >= 0; i--) {
            const date = new Date(now);
            date.setDate(date.getDate() - i);
            const dateKey = date.toISOString().split('T')[0];
            
            dates.push(dateKey);
            uniqueUsers.push(dailyData[dateKey] ? dailyData[dateKey].size : 0);
            
            // Add tool usage for this date (count unique users, not total uses)
            allTools.forEach(tool => {
                const uniqueUsersForTool = toolUsageData[dateKey]?.[tool];
                toolUsage[tool].push(uniqueUsersForTool ? uniqueUsersForTool.size : 0);
            });
        }
        
        return { dates, uniqueUsers, toolUsage, allTools: Array.from(allTools).sort(), dayBreakdown };
    }
    
    // Color palette for tools (distinct colors)
    const toolColors = [
        '#ffd700', '#4da6ff', '#ff6b6b', '#51cf66', '#ffa94d',
        '#a78bfa', '#f472b6', '#60a5fa', '#34d399', '#fbbf24',
        '#818cf8', '#fb7185', '#4ade80', '#f59e0b', '#ec4899'
    ];
    
    // Function to get color for a tool (with cycling)
    function getToolColor(toolIndex) {
        return toolColors[toolIndex % toolColors.length];
    }
    
    function getToolDisplayName(tool) {
        if (tool === 'War Report 2.0' || tool === 'war-report-2.0') {
            return 'War Report 2.0 (Payout Calculator)';
        }
        return tool;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function countUniqueMembersInBucket(bucket) {
        if (!bucket || !bucket.factions) return 0;
        const seen = new Set();
        Object.values(bucket.factions).forEach(function (fac) {
            Object.keys(fac.members || {}).forEach(function (k) { seen.add(k); });
        });
        return seen.size;
    }

    function sortFactionEntries(factionsObj) {
        return Object.values(factionsObj || {}).sort(function (a, b) {
            const aCount = Object.keys(a.members || {}).length;
            const bCount = Object.keys(b.members || {}).length;
            if (bCount !== aCount) return bCount - aCount;
            return String(a.factionName).localeCompare(String(b.factionName));
        });
    }

    function closeUsageDayDetailModal() {
        const existing = document.getElementById('usage-day-detail-overlay');
        if (existing) existing.remove();
    }

    function showUsageDayDetailModal(dateKey, seriesKey, seriesLabel, dayBreakdown) {
        closeUsageDayDetailModal();
        const day = dayBreakdown && dayBreakdown[dateKey];
        const bucket = seriesKey === 'totalUsers' ? (day && day.all) : (day && day.tools && day.tools[seriesKey]);
        const factions = sortFactionEntries(bucket && bucket.factions);
        const uniqueUsers = countUniqueMembersInBucket(bucket);
        const totalUses = factions.reduce(function (sum, fac) {
            return sum + Object.values(fac.members || {}).reduce(function (s, m) { return s + (m.uses || 0); }, 0);
        }, 0);

        const overlay = document.createElement('div');
        overlay.id = 'usage-day-detail-overlay';
        overlay.className = 'app-modal-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'usage-day-detail-title');

        let factionHtml = '';
        if (!factions.length) {
            factionHtml = '<p class="usage-day-empty">No usage recorded for this day.</p>';
        } else {
            factionHtml = factions.map(function (fac) {
                const members = Object.values(fac.members || {}).sort(function (a, b) {
                    if ((b.uses || 0) !== (a.uses || 0)) return (b.uses || 0) - (a.uses || 0);
                    return String(a.userName).localeCompare(String(b.userName));
                });
                const memberCount = members.length;
                const factionUses = members.reduce(function (s, m) { return s + (m.uses || 0); }, 0);
                const idSuffix = String(fac.factionId || fac.factionName).replace(/[^a-zA-Z0-9_-]/g, '_');
                const membersHtml = members.map(function (m) {
                    const name = escapeHtml(m.userName || 'Unknown');
                    const usesLabel = (m.uses || 0) > 1 ? ' <span class="usage-day-member-uses">(' + m.uses + ' uses)</span>' : '';
                    if (m.profileUrl && /^https?:\/\//i.test(m.profileUrl)) {
                        return '<li><a href="' + escapeHtml(m.profileUrl) + '" target="_blank" rel="noopener noreferrer">' + name + '</a>' + usesLabel + '</li>';
                    }
                    return '<li>' + name + usesLabel + '</li>';
                }).join('');
                const factionIdLabel = fac.factionId ? ' <span class="usage-day-faction-id">[' + escapeHtml(fac.factionId) + ']</span>' : '';
                return (
                    '<details class="usage-day-faction">' +
                    '<summary class="usage-day-faction-summary">' +
                    '<span class="usage-day-faction-name">' + escapeHtml(fac.factionName) + factionIdLabel + '</span>' +
                    '<span class="usage-day-faction-count">' + memberCount + ' user' + (memberCount === 1 ? '' : 's') +
                    (factionUses > memberCount ? ', ' + factionUses + ' uses' : '') + '</span>' +
                    '</summary>' +
                    '<ul class="usage-day-member-list" id="usage-day-members-' + idSuffix + '">' + membersHtml + '</ul>' +
                    '</details>'
                );
            }).join('');
        }

        overlay.innerHTML =
            '<div class="app-modal app-modal-usage-day-detail">' +
            '<div class="app-modal-header">' +
            '<h2 id="usage-day-detail-title">' + escapeHtml(seriesLabel) + ' — ' + escapeHtml(dateKey) + '</h2>' +
            '<button type="button" class="app-modal-close" id="usage-day-detail-close" aria-label="Close">&times;</button>' +
            '</div>' +
            '<div class="app-modal-body usage-day-detail-body">' +
            '<p class="usage-day-summary">' +
            '<strong>' + uniqueUsers + '</strong> unique user' + (uniqueUsers === 1 ? '' : 's') +
            ' across <strong>' + factions.length + '</strong> faction' + (factions.length === 1 ? '' : 's') +
            (totalUses > uniqueUsers ? ' · <strong>' + totalUses + '</strong> total uses' : '') +
            '</p>' +
            '<div class="usage-day-faction-list">' + factionHtml + '</div>' +
            '</div>' +
            '</div>';

        document.body.appendChild(overlay);

        function close() { closeUsageDayDetailModal(); }
        overlay.querySelector('#usage-day-detail-close').addEventListener('click', close);
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) close();
        });
        document.addEventListener('keydown', function onKey(e) {
            if (e.key === 'Escape') {
                close();
                document.removeEventListener('keydown', onKey);
            }
        });
    }
    
    // Function to render the users graph with tool usage
    function renderUsersGraph(logs, daysBack, visibilitySettings = {}) {
        const { dates, uniqueUsers, toolUsage, allTools, dayBreakdown } = calculateUsagePerDay(logs, daysBack);
        
        const canvas = document.getElementById('usersGraph');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        // Destroy existing chart if it exists
        if (window.usersChart) {
            window.usersChart.destroy();
        }
        
        // Format dates for display (MM/DD)
        const displayDates = dates.map(date => {
            const d = new Date(date);
            return `${d.getMonth() + 1}/${d.getDate()}`;
        });
        
        // Build datasets based on visibility settings
        const datasets = [];
        
        // Add "Total Unique Users" dataset if visible
        if (visibilitySettings.totalUsers !== false) {
            datasets.push({
                label: 'Total Unique Users',
                _seriesKey: 'totalUsers',
                data: uniqueUsers,
                borderColor: '#ffd700',
                backgroundColor: 'rgba(255, 215, 0, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: 3,
                pointHoverRadius: 6,
                pointHitRadius: 12,
                pointBackgroundColor: '#ffd700',
                pointBorderColor: '#fff',
                pointBorderWidth: 2,
                hidden: visibilitySettings.totalUsers === false
            });
        }
        
        // Add tool usage datasets
        allTools.forEach((tool, index) => {
            if (visibilitySettings[tool] !== false) {
                const color = getToolColor(index);
                const displayName = getToolDisplayName(tool);
                datasets.push({
                    label: displayName,
                    _seriesKey: tool,
                    data: toolUsage[tool],
                    borderColor: color,
                    backgroundColor: color.replace(')', ', 0.1)').replace('rgb', 'rgba'),
                    borderWidth: 2,
                    fill: false,
                    tension: 0.4,
                    pointRadius: 3,
                    pointHoverRadius: 6,
                    pointHitRadius: 12,
                    pointBackgroundColor: color,
                    pointBorderColor: '#fff',
                    pointBorderWidth: 1,
                    hidden: visibilitySettings[tool] === false
                });
            }
        });
        
        window.usersChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: displayDates,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                onHover: function (event, elements) {
                    if (event && event.native && event.native.target) {
                        event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
                    }
                },
                onClick: function (event, elements, chart) {
                    if (!elements || !elements.length) return;
                    const el = elements[0];
                    const dataset = chart.data.datasets[el.datasetIndex];
                    const seriesKey = dataset._seriesKey;
                    const seriesLabel = dataset.label || seriesKey;
                    const dateKey = dates[el.index];
                    const value = dataset.data[el.index];
                    if (value == null || value <= 0) return;
                    showUsageDayDetailModal(dateKey, seriesKey, seriesLabel, dayBreakdown);
                },
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            color: '#fff',
                            font: {
                                size: 12,
                                weight: 'bold'
                            },
                            usePointStyle: true,
                            padding: 10
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        titleColor: '#ffd700',
                        bodyColor: '#fff',
                        borderColor: '#ffd700',
                        borderWidth: 1,
                        callbacks: {
                            title: function(context) {
                                const index = context[0].dataIndex;
                                return dates[index]; // Show full date in tooltip
                            },
                            label: function(context) {
                                const label = context.dataset.label || '';
                                const value = context.parsed.y;
                                if (label === 'Total Unique Users') {
                                    return `${label}: ${value} (click for breakdown)`;
                                } else {
                                    return `${label}: ${value} users (click for breakdown)`;
                                }
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: {
                            color: '#fff',
                            maxRotation: 45,
                            minRotation: 45
                        },
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)'
                        }
                    },
                    y: {
                        beginAtZero: true,
                        ticks: {
                            color: '#fff',
                            stepSize: 1,
                            precision: 0
                        },
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)'
                        }
                    }
                }
            }
        });
    }
    
    const ADMIN_USAGE_LOGS_CACHE_KEY = 'adminDashboardUsageLogsCache_v1';
    let adminDashboardLoadGen = 0;

    function readAdminUsageLogsCache() {
        try {
            const raw = localStorage.getItem(ADMIN_USAGE_LOGS_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.logs)) return null;
            return { logs: parsed.logs, savedAt: Number(parsed.savedAt) || 0 };
        } catch (e) {
            return null;
        }
    }

    function writeAdminUsageLogsCache(logs) {
        if (!Array.isArray(logs) || !logs.length) return;
        try {
            localStorage.setItem(ADMIN_USAGE_LOGS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), logs: logs }));
        } catch (e) {
            try {
                const trimmed = logs.slice(-4000);
                localStorage.setItem(ADMIN_USAGE_LOGS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), logs: trimmed }));
            } catch (e2) {
                console.warn('Could not cache admin usage logs', e2);
            }
        }
    }

    function adminUsageLogsFingerprint(logs) {
        let h = logs.length;
        for (let i = 0; i < logs.length; i++) {
            const entry = logs[i] || {};
            const ts = entry.timestamp ? Date.parse(entry.timestamp) : 0;
            h = (h * 33 + (Number.isFinite(ts) ? ts : 0) + String(entry.tool || '').length * 17 + String(entry.playerId || '').length) % 1000000007;
        }
        return logs.length + ':' + h;
    }

    function formatAdminCacheAge(savedAt) {
        const ms = Math.max(0, Date.now() - (savedAt || Date.now()));
        const min = Math.floor(ms / 60000);
        if (min < 1) return 'just now';
        if (min < 60) return min + ' min ago';
        const hours = Math.floor(min / 60);
        if (hours < 48) return hours + ' hour' + (hours === 1 ? '' : 's') + ' ago';
        const days = Math.floor(hours / 24);
        return days + ' day' + (days === 1 ? '' : 's') + ' ago';
    }

    async function fetchAdminUsageLogsFromSheets() {
        const response = await fetch(GOOGLE_SHEETS_SCRIPT_URL, { redirect: 'follow' });
        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }
        const data = await response.json();
        if (!Array.isArray(data)) {
            const err = new Error('Google Sheets returned an unexpected format.');
            err.payload = data;
            throw err;
        }
        return data;
    }

    // Function to initialize admin dashboard
    async function initAdminDashboard(options) {
        const opts = options || {};
        const loadGen = ++adminDashboardLoadGen;
        const cached = opts.logsOverride ? null : readAdminUsageLogsCache();
        let scheduleSheetsRefresh = false;
        let sheetsRefreshCachedFingerprint = '';
        const preserveTab = opts.preserveTab || '';

        let logs = [];
        let usageLogsSource = '';
        let usageLogsLoadWarning = '';
        let usageLogsBannerClass = 'admin-usage-load-warning';

        if (opts.logsOverride && Array.isArray(opts.logsOverride)) {
            logs = opts.logsOverride;
            usageLogsSource = 'sheets';
        } else if (cached && cached.logs.length) {
            logs = cached.logs;
            usageLogsSource = 'cache';
            usageLogsBannerClass = 'admin-usage-load-warning admin-usage-load-hint';
            usageLogsLoadWarning = 'Showing saved usage logs from ' + formatAdminCacheAge(cached.savedAt) + ' while the spreadsheet updates.';
            scheduleSheetsRefresh = true;
            sheetsRefreshCachedFingerprint = adminUsageLogsFingerprint(logs);
        } else {
            appContent.innerHTML = `
            <div class="container">
                <h2>🔧 Admin Dashboard</h2>
                <div style="text-align: center; padding: 40px;">
                    <div style="font-size: 24px; margin-bottom: 20px;">⏳</div>
                    <div>Loading usage data...</div>
                </div>
            </div>
        `;
            try {
                logs = await fetchAdminUsageLogsFromSheets();
                usageLogsSource = 'sheets';
                writeAdminUsageLogsCache(logs);
                console.log('Loaded logs from Google Sheets:', logs.length);
            } catch (error) {
                usageLogsLoadWarning = error && error.message === 'Google Sheets returned an unexpected format.'
                    ? error.message
                    : (error && String(error.message || '').indexOf('HTTP ') === 0
                        ? 'Google Sheets request failed (' + error.message + ').'
                        : 'Could not reach Google Sheets.');
                console.error('Failed to fetch from Google Sheets:', error);
            }
        }

        if (!logs.length) {
            try {
                const local = JSON.parse(localStorage.getItem('toolUsageLogs') || '[]');
                if (Array.isArray(local) && local.length) {
                    logs = local;
                    usageLogsSource = 'localStorage';
                    console.log('Loaded logs from localStorage:', logs.length);
                }
            } catch (e) { /* ignore */ }
        }

        if (!logs.length && !usageLogsLoadWarning) {
            usageLogsLoadWarning = 'No usage logs found.';
        } else if (logs.length && usageLogsSource === 'localStorage') {
            usageLogsLoadWarning = 'Using cached local logs — Google Sheets was unavailable.';
            usageLogsBannerClass = 'admin-usage-load-warning admin-usage-load-hint';
        }
        
        // Filter out admin usage based on toggle setting
        const filteredLogs = showAdminData ? logs : logs.filter(log => !ADMIN_USER_NAMES.includes(log.userName));
        const allLogs = logs; // Keep original logs for complete view
        const adminOnlyLogs = logs.length > 0 && filteredLogs.length === 0 && !showAdminData;
        
        // Calculate statistics (excluding admin by default)
        const stats = {};
        const userStats = {};
        const factionStats = {}; // Track faction usage
        const recentLogs = filteredLogs.slice(-20).reverse(); // Last 20 logs, most recent first
        
        filteredLogs.forEach(log => {
            // Tool usage stats
            if (!stats[log.tool]) {
                stats[log.tool] = { count: 0, users: new Set() };
            }
            stats[log.tool].count++;
            stats[log.tool].users.add(log.userName);
            
            // User stats
            if (!userStats[log.userName]) {
                userStats[log.userName] = { 
                    count: 0, 
                    tools: new Set(), 
                    profileUrl: log.profileUrl,
                    factionName: log.factionName || 'No Faction',
                    lastUsed: log.timestamp
                };
            }
            userStats[log.userName].count++;
            userStats[log.userName].tools.add(log.tool);
            if (new Date(log.timestamp) > new Date(userStats[log.userName].lastUsed)) {
                userStats[log.userName].lastUsed = log.timestamp;
                // Update faction name to the most recent entry
                userStats[log.userName].factionName = log.factionName || 'No Faction';
            }
            
            // Faction usage stats
            const factionName = log.factionName || 'No Faction';
            if (!factionStats[factionName]) {
                factionStats[factionName] = { 
                    count: 0, 
                    users: new Set(),
                    factionId: log.factionId || null
                };
            }
            factionStats[factionName].count++;
            factionStats[factionName].users.add(log.userName);
        });
        
        // Sort stats
        const sortedToolStats = Object.entries(stats).sort((a, b) => b[1].count - a[1].count);
        const sortedUserStats = Object.entries(userStats).sort((a, b) => b[1].count - a[1].count).slice(0, 10); // Top 10 users
        const sortedFactionStats = Object.entries(factionStats).sort((a, b) => b[1].count - a[1].count).slice(0, 5); // Top 5 factions
        const uniqueFactionsCount = Object.keys(factionStats).length;
        
        // Generate HTML
        let html = `
            <div class="container">
                <h1>🔧 Admin Dashboard</h1>
                
                <div class="admin-tab-bar">
                    <button type="button" class="admin-tab-btn active" data-tab="overview">Overview</button>
                    <button type="button" class="admin-tab-btn" data-tab="usage">Usage</button>
                    <button type="button" class="admin-tab-btn" data-tab="activity">Activity</button>
                    <button type="button" class="admin-tab-btn" data-tab="vip">VIP Balances</button>
                    <button type="button" class="admin-tab-btn" data-tab="support">Support</button>
                </div>
                
                <div id="admin-tab-overview" class="admin-tab-panel">
                ${usageLogsLoadWarning ? (
                    '<div id="admin-usage-load-banner" class="' + usageLogsBannerClass + '" role="status">' + escapeHtml(usageLogsLoadWarning) +
                    (usageLogsSource && usageLogsSource !== 'cache' && usageLogsSource !== 'sheets' ? ' <span class="admin-usage-load-source">(' + escapeHtml(usageLogsSource) + ')</span>' : '') +
                    '</div>'
                ) : ''}
                ${adminOnlyLogs ? (
                    '<div class="admin-usage-load-warning admin-usage-load-hint">' +
                    'All ' + allLogs.length + ' log entries are from admin accounts. ' +
                    'Click <strong>Including Admin Usage</strong> below to view them on the graph.' +
                    '</div>'
                ) : ''}
                <div style="margin-bottom: 20px; text-align: center;">
                    <button id="toggleAdminFilter" class="fetch-button" style="background-color: var(--accent-color);">
                        ${showAdminData ? '📊 Including Admin Usage' : '📊 Excluding Admin Usage'} (${filteredLogs.length} uses)
                    </button>
                    <p style="margin: 10px 0; color: var(--text-color); font-size: 0.9em;">
                        ${showAdminData ? 
                            `Showing all usage including admin testing (${allLogs.length} total uses)` : 
                            `Excluding admin testing usage. Click to show all usage (${allLogs.length} total)`
                        }
                    </p>
                </div>
                
                <div class="stats-grid">
                    <div class="stat-card">
                        <h3>Tool Uses</h3>
                        <div class="stat-number">${filteredLogs.length}</div>
                        <div style="font-size: 0.8em; color: #888;">${showAdminData ? '(including admin)' : `(${allLogs.length} total)`}</div>
                    </div>
                    <div class="stat-card">
                        <h3>Unique Users</h3>
                        <div class="stat-number">${Object.keys(userStats).length}</div>
                        <div style="font-size: 0.8em; color: #888;">${showAdminData ? '(including admin)' : '(excluding admin)'}</div>
                    </div>
                    <div class="stat-card">
                        <h3>Unique Factions</h3>
                        <div class="stat-number">${uniqueFactionsCount}</div>
                        <div style="font-size: 0.8em; color: #888;">${showAdminData ? '(including admin)' : '(excluding admin)'}</div>
                    </div>
                    <div class="stat-card">
                        <h3>Tools Available</h3>
                        <div class="stat-number">${Object.keys(stats).length}</div>
                    </div>
                </div>
                
                <div class="dashboard-section">
                    <h2>Usage Analytics</h2>
                    <div class="admin-time-period-bar">
                        <button class="time-period-btn" data-days="7">1 Week</button>
                        <button class="time-period-btn active" data-days="30">1 Month</button>
                        <button class="time-period-btn" data-days="90">3 Months</button>
                        <button class="time-period-btn" data-days="180">6 Months</button>
                        <button class="time-period-btn" data-days="365">1 Year</button>
                    </div>
                    <div class="graph-visibility-panel">
                        <div class="graph-visibility-header">
                            <span class="graph-visibility-title">Show on Graph:</span>
                            <div class="graph-visibility-actions">
                                <button type="button" class="graph-visibility-action-btn" id="graphVisibilityCheckAll">Check all</button>
                                <button type="button" class="graph-visibility-action-btn" id="graphVisibilityCheckNone">Check none</button>
                            </div>
                        </div>
                        <div id="graphVisibilityControls" class="graph-visibility-grid">
                            <!-- Checkboxes will be added here -->
                        </div>
                    </div>
                    <div class="admin-usage-graph-wrap">
                        <canvas id="usersGraph"></canvas>
                    </div>
                    <p class="usage-graph-hint">Click a data point to see factions and members for that day.</p>
                </div>
                </div>
                
                <div id="admin-tab-usage" class="admin-tab-panel" style="display: none;">
                <div class="dashboard-section">
                    <h2>Most Used Tools</h2>
                    <div class="admin-table-scroll"><table class="admin-table">
                        <thead>
                            <tr>
                                <th>Tool</th>
                                <th>Uses</th>
                                <th>Unique Users</th>
                            </tr>
                        </thead>
                        <tbody>
        `;
        
        sortedToolStats.forEach(([tool, data]) => {
            html += `
                <tr>
                    <td><strong>${tool}</strong></td>
                    <td>${data.count}</td>
                    <td>${data.users.size}</td>
                </tr>
            `;
        });
        
        html += `
                        </tbody>
                    </table></div>
                </div>
                
                <div class="dashboard-section">
                    <h2>Top 5 Most Using Factions</h2>
                    <div class="admin-table-scroll"><table class="admin-table">
                        <thead>
                            <tr>
                                <th>Faction</th>
                                <th>Total Uses</th>
                                <th>Unique Users</th>
                            </tr>
                        </thead>
                        <tbody>
        `;
        
        sortedFactionStats.forEach(([factionName, data]) => {
            const factionLink = data.factionId 
                ? `<a href="https://www.torn.com/factions.php?step=profile&ID=${data.factionId}" target="_blank" class="user-link">${factionName}</a>`
                : factionName;
            html += `
                <tr>
                    <td><strong>${factionLink}</strong></td>
                    <td>${data.count}</td>
                    <td>${data.users.size}</td>
                </tr>
            `;
        });
        
        html += `
                        </tbody>
                    </table></div>
                </div>
                
                <div class="dashboard-section">
                    <h2>Top 10 Most Active Users</h2>
                    <div class="admin-table-scroll"><table class="admin-table">
                        <thead>
                            <tr>
                                <th>User</th>
                                <th>Faction</th>
                                <th>Total Uses</th>
                                <th>Tools Used</th>
                                <th>Last Used</th>
                            </tr>
                        </thead>
                        <tbody>
        `;
        
        sortedUserStats.forEach(([userName, data]) => {
            const lastUsed = new Date(data.lastUsed).toLocaleDateString();
            html += `
                <tr>
                    <td><a href="${data.profileUrl}" target="_blank" class="user-link">${userName}</a></td>
                    <td>${data.factionName}</td>
                    <td>${data.count}</td>
                    <td>${Array.from(data.tools).join(', ')}</td>
                    <td>${lastUsed}</td>
                </tr>
            `;
        });
        
        html += `
                        </tbody>
                    </table></div>
                </div>
                </div>
                
                <div id="admin-tab-activity" class="admin-tab-panel" style="display: none;">
                <div class="dashboard-section">
                    <h2>Recent Activity (Last 20)</h2>
                    <div class="admin-table-scroll"><table class="admin-table">
                        <thead>
                            <tr>
                                <th>Timestamp</th>
                                <th>User</th>
                                <th>Faction</th>
                                <th>Tool</th>
                            </tr>
                        </thead>
                        <tbody>
        `;
        
        recentLogs.forEach(log => {
            const timestamp = new Date(log.timestamp).toLocaleString();
            html += `
                <tr>
                    <td>${timestamp}</td>
                    <td><a href="${log.profileUrl}" target="_blank" class="user-link">${log.userName}</a></td>
                    <td>${log.factionName || 'Unknown Faction'}</td>
                    <td><strong>${log.tool}</strong></td>
                </tr>
            `;
        });
        
        html += `
                        </tbody>
                    </table></div>
                </div>
                
                <div class="dashboard-section">
                    <h2>All Users & Complete Logs</h2>
                    <div style="margin-bottom: 15px;">
                        <button id="showAllUsers" class="fetch-button" style="margin-right: 10px;">Show All Users</button>
                        <button id="showAllLogs" class="fetch-button" style="margin-right: 10px;">Show All Logs</button>
                        <button id="exportLogs" class="fetch-button" style="background-color: var(--accent-color);">Export Logs (JSON)</button>
                    </div>
                    <div id="allUsersSection" style="display: none;">
                        <h3>Complete User List (${Object.keys(userStats).length} users)</h3>
                        <div class="admin-table-scroll"><table class="admin-table">
                            <thead>
                                <tr>
                                    <th>User</th>
                                    <th>Faction</th>
                                    <th>Total Uses</th>
                                    <th>Tools Used</th>
                                    <th>First Used</th>
                                    <th>Last Used</th>
                                </tr>
                            </thead>
                            <tbody>
        `;
        
        // Sort users by first appearance (oldest first)
        const sortedAllUsers = Object.entries(userStats).sort((a, b) => 
            new Date(a[1].firstUsed || a[1].lastUsed) - new Date(b[1].firstUsed || b[1].lastUsed)
        );
        
        // Calculate first used date for each user
        sortedAllUsers.forEach(([userName, data]) => {
            const userLogs = logs.filter(log => log.userName === userName);
            const firstUsed = userLogs.length > 0 ? userLogs[userLogs.length - 1].timestamp : data.lastUsed;
            data.firstUsed = firstUsed;
        });
        
        sortedAllUsers.forEach(([userName, data]) => {
            const firstUsed = new Date(data.firstUsed).toLocaleDateString();
            const lastUsed = new Date(data.lastUsed).toLocaleDateString();
            html += `
                <tr>
                    <td><a href="${data.profileUrl}" target="_blank" class="user-link">${userName}</a></td>
                    <td>${data.factionName}</td>
                    <td>${data.count}</td>
                    <td>${Array.from(data.tools).join(', ')}</td>
                    <td>${firstUsed}</td>
                    <td>${lastUsed}</td>
                </tr>
            `;
        });
        
        html += `
                            </tbody>
                        </table></div>
                    </div>
                    
                    <div id="allLogsSection" style="display: none;">
                        <h3>Complete Activity Log (${logs.length} entries)</h3>
                        <div class="admin-table-scroll"><table class="admin-table">
                            <thead>
                                <tr>
                                    <th>Timestamp</th>
                                    <th>User</th>
                                    <th>Faction</th>
                                    <th>Tool</th>
                                    <th>Player ID</th>
                                </tr>
                            </thead>
                            <tbody>
        `;
        
        // Sort all logs by timestamp (newest first)
        const sortedAllLogs = [...logs].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        
        sortedAllLogs.forEach(log => {
            const timestamp = new Date(log.timestamp).toLocaleString();
            html += `
                <tr>
                    <td>${timestamp}</td>
                    <td><a href="${log.profileUrl}" target="_blank" class="user-link">${log.userName}</a></td>
                    <td>${log.factionName || 'Unknown Faction'}</td>
                    <td><strong>${log.tool}</strong></td>
                    <td>${log.playerId}</td>
                </tr>
            `;
        });
        
        html += `
                            </tbody>
                        </table></div>
                    </div>
                </div>
                </div>
                
                <div id="admin-tab-vip" class="admin-tab-panel" style="display: none;">
                <div class="dashboard-section" id="admin-vip-section">
                    <h2>VIP Balances</h2>
                    <div id="admin-vip-loading" style="padding: 20px; text-align: center;">Loading VIP balances...</div>
                    <div id="admin-vip-content" style="display: none;"></div>
                </div>
                </div>

                <div id="admin-tab-support" class="admin-tab-panel" style="display: none;">
                <div class="dashboard-section">
                    <h2>Chain watch support</h2>
                    <p style="color: var(--text-color); font-size: 0.95em; line-height: 1.5; max-width: 640px;">
                        Archive a faction&apos;s <strong>active</strong> chain watch when the owner or organisers are inactive
                        (e.g. so members can start a new schedule). Past data is kept under Past chain watches on the Chain Watch page.
                        Stale schedules are also auto-archived after 3 days with no signups or edits past chain start.
                    </p>
                    <div class="admin-inline-form" style="display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin-top: 16px;">
                        <label style="display: flex; flex-direction: column; gap: 6px; font-size: 0.9em;">
                            Faction ID
                            <input type="text" id="admin-cw-archive-faction-id" inputmode="numeric" pattern="[0-9]*" placeholder="e.g. 12345" style="width: 140px; padding: 8px;">
                        </label>
                        <button type="button" class="fetch-button" id="admin-cw-archive-btn">Archive active chain watch</button>
                    </div>
                    <p id="admin-cw-archive-msg" style="margin-top: 12px; font-size: 0.9em; color: #9e9e9e;"></p>
                </div>
                </div>
            </div>
        `;
        
        appContent.innerHTML = html;

        document.getElementById('admin-cw-archive-btn')?.addEventListener('click', async function () {
            const msgEl = document.getElementById('admin-cw-archive-msg');
            const fidEl = document.getElementById('admin-cw-archive-faction-id');
            const fid = fidEl ? String(fidEl.value || '').trim() : '';
            const apiKey = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
            if (!fid || !/^\d+$/.test(fid)) {
                if (msgEl) msgEl.textContent = 'Enter a numeric faction ID.';
                return;
            }
            if (!apiKey || apiKey.length !== 16) {
                if (msgEl) msgEl.textContent = 'Enter your API key in the sidebar (admin account).';
                return;
            }
            if (!confirm('Archive the active chain watch for faction ' + fid + '? Members can still view it under Past chain watches.')) {
                return;
            }
            const btn = document.getElementById('admin-cw-archive-btn');
            if (btn) btn.disabled = true;
            if (msgEl) msgEl.textContent = 'Archiving…';
            try {
                if (typeof firebase === 'undefined' || !firebase.functions) {
                    throw new Error('Firebase not loaded.');
                }
                const res = await firebase.functions().httpsCallable('chainWatchAdminArchive')({
                    apiKey: apiKey,
                    factionId: fid,
                });
                const data = res && res.data;
                if (msgEl) {
                    msgEl.textContent = data && data.archiveId
                        ? 'Archived (id ' + data.archiveId + '). Faction can start a new chain watch.'
                        : 'Archived.';
                }
            } catch (e) {
                if (msgEl) msgEl.textContent = (e && e.message) ? String(e.message) : 'Archive failed.';
            } finally {
                if (btn) btn.disabled = false;
            }
        });
        
        // Tab switching
        document.querySelectorAll('.admin-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.getAttribute('data-tab');
                document.querySelectorAll('.admin-tab-panel').forEach(panel => {
                    panel.style.display = panel.id === `admin-tab-${tab}` ? 'block' : 'none';
                });
                document.querySelectorAll('.admin-tab-btn').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
            });
        });
        
        // Load VIP balances (admin-only callable) and render table with edit
        (async function loadAdminVipBalances() {
            const loadingEl = document.getElementById('admin-vip-loading');
            const contentEl = document.getElementById('admin-vip-content');
            if (!loadingEl || !contentEl) return;
            if (window._adminVipCountdownInterval) {
                clearInterval(window._adminVipCountdownInterval);
                window._adminVipCountdownInterval = null;
            }
            const apiKey = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
            if (!apiKey || apiKey.length !== 16) {
                loadingEl.textContent = 'Enter your 16-character API key in the sidebar to load VIP balances.';
                return;
            }
            try {
                if (typeof firebase === 'undefined' || !firebase.functions) {
                    loadingEl.textContent = 'Firebase not loaded.';
                    return;
                }
                (function ensureAdminVipAddPlayerModal() {
                    const existingOverlay = document.getElementById('admin-vip-add-player-modal');
                    if (existingOverlay) {
                        window.__openAdminVipAddPlayerModal = function () {
                            const o = document.getElementById('admin-vip-add-player-modal');
                            const prof = document.getElementById('admin-vip-add-profile-input');
                            const bal = document.getElementById('admin-vip-add-balance-input');
                            const sent = document.getElementById('admin-vip-add-totalsent-input');
                            if (!o || !prof) return;
                            prof.value = '';
                            if (bal) bal.value = '';
                            if (sent) sent.value = '0';
                            o.style.display = 'flex';
                            o.setAttribute('aria-hidden', 'false');
                            prof.focus();
                        };
                        return;
                    }
                    const overlay = document.createElement('div');
                    overlay.id = 'admin-vip-add-player-modal';
                    overlay.className = 'app-modal-overlay';
                    overlay.setAttribute('aria-hidden', 'true');
                    overlay.style.display = 'none';
                    overlay.innerHTML = '<div class="app-modal" role="dialog" style="max-width: 440px;" aria-labelledby="admin-vip-add-player-title">' +
                        '<div class="app-modal-header">' +
                        '<h2 id="admin-vip-add-player-title">Add VIP player</h2>' +
                        '<button type="button" class="app-modal-close" id="admin-vip-add-player-modal-close" aria-label="Close">×</button>' +
                        '</div>' +
                        '<div class="app-modal-body">' +
                        '<p style="font-size:0.9em;color:#95a5a6;margin:0 0 14px 0;">Profile link or player ID. Name and faction load from Torn. Deduction timer starts from now.</p>' +
                        '<div class="app-modal-row"><label class="app-modal-label" for="admin-vip-add-profile-input">Profile link or player ID</label>' +
                        '<input type="text" id="admin-vip-add-profile-input" class="app-modal-input app-modal-input-wide" placeholder="https://www.torn.com/profiles.php?XID=1234567" autocomplete="off"></div>' +
                        '<div class="app-modal-row"><label class="app-modal-label" for="admin-vip-add-balance-input">Current balance (Xanax)</label>' +
                        '<input type="number" id="admin-vip-add-balance-input" class="app-modal-input" min="0" step="1" placeholder="25"></div>' +
                        '<div class="app-modal-row"><label class="app-modal-label" for="admin-vip-add-totalsent-input">Total sent (optional)</label>' +
                        '<input type="number" id="admin-vip-add-totalsent-input" class="app-modal-input" min="0" step="1" value="0"></div>' +
                        '<p class="app-modal-help">0 = free trial (gift balance only). Match balance if they actually sent that much.</p>' +
                        '<div class="app-modal-actions">' +
                        '<button type="button" class="fetch-button" id="admin-vip-add-player-cancel">Cancel</button>' +
                        '<button type="button" class="fetch-button" id="admin-vip-add-player-save" style="background-color:#15803d;">Add / update</button>' +
                        '</div></div></div>';
                    document.body.appendChild(overlay);
                    function closeAddPlayerModal() {
                        overlay.style.display = 'none';
                        overlay.setAttribute('aria-hidden', 'true');
                    }
                    overlay.querySelector('#admin-vip-add-player-modal-close').addEventListener('click', closeAddPlayerModal);
                    overlay.querySelector('#admin-vip-add-player-cancel').addEventListener('click', closeAddPlayerModal);
                    overlay.addEventListener('click', function(e) { if (e.target === overlay) closeAddPlayerModal(); });
                    function parseTornProfilePlayerId(input) {
                        const s = String(input || '').trim();
                        if (!s) return null;
                        if (/^\d+$/.test(s)) return s;
                        const xid = s.match(/(?:^|[?&#])XID=(\d+)/i);
                        if (xid) return xid[1];
                        const m = s.match(/\/user\/(\d+)/i) || s.match(/torn\.com\/(\d+)(?:\/|[?#]|$)/i);
                        if (m) return m[1];
                        return null;
                    }
                    overlay.querySelector('#admin-vip-add-player-save').addEventListener('click', function() {
                        const apiK = (localStorage.getItem('tornApiKey') || '').trim();
                        const raw = document.getElementById('admin-vip-add-profile-input').value;
                        const pid = parseTornProfilePlayerId(raw);
                        if (!pid) {
                            alert('Could not find a player ID. Paste a profile URL with XID=… or the numeric ID.');
                            return;
                        }
                        const bal = parseInt(document.getElementById('admin-vip-add-balance-input').value, 10);
                        if (isNaN(bal) || bal < 0) {
                            alert('Enter a valid current balance (0 or more).');
                            return;
                        }
                        const sentIn = document.getElementById('admin-vip-add-totalsent-input').value;
                        const sent = sentIn === '' ? 0 : parseInt(sentIn, 10);
                        if (isNaN(sent) || sent < 0) {
                            alert('Total sent must be 0 or a positive number.');
                            return;
                        }
                        const saveBtn = document.getElementById('admin-vip-add-player-save');
                        saveBtn.disabled = true;
                        firebase.functions().httpsCallable('adminAddVipPlayer')({
                            apiKey: apiK.replace(/[^A-Za-z0-9]/g, ''),
                            playerId: pid,
                            currentBalance: bal,
                            totalXanaxSent: sent
                        }).then(function(result) {
                            const name = (result && result.data && result.data.playerName) || pid;
                            closeAddPlayerModal();
                            alert('Saved: ' + name);
                            if (typeof window.initAdminDashboard === 'function') {
                                return window.initAdminDashboard();
                            }
                        }).then(function() {
                            const tab = document.querySelector('.admin-tab-btn[data-tab="vip"]');
                            if (tab) tab.click();
                        }).catch(function(e) {
                            console.error(e);
                            alert((e && e.message) || (e && e.code) || 'Failed to add player');
                        }).finally(function() { saveBtn.disabled = false; });
                    });
                    window.__openAdminVipAddPlayerModal = function() {
                        document.getElementById('admin-vip-add-profile-input').value = '';
                        document.getElementById('admin-vip-add-balance-input').value = '';
                        document.getElementById('admin-vip-add-totalsent-input').value = '0';
                        overlay.style.display = 'flex';
                        overlay.setAttribute('aria-hidden', 'false');
                        document.getElementById('admin-vip-add-profile-input').focus();
                    };
                })();
                (function ensureAdminVipPaymentLogsModal() {
                    /** Next :00 / :10 / … / :50 UTC instant at or after `nowMs` (matches `every 10 minutes` UTC scheduler). */
                    function getNextTenMinuteUtcBoundaryMs(nowMs) {
                        var t = typeof nowMs === 'number' ? nowMs : Date.now();
                        var d = new Date(t);
                        var dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
                        var SLOT = 10 * 60 * 1000;
                        var elapsed = t - dayStart;
                        var next = dayStart + Math.ceil(elapsed / SLOT) * SLOT;
                        if (next <= t) next += SLOT;
                        return next;
                    }
                    function stopAdminVipPaymentLogsCountdown() {
                        if (window.__adminVipPaymentLogsCountdownTimer) {
                            clearInterval(window.__adminVipPaymentLogsCountdownTimer);
                            window.__adminVipPaymentLogsCountdownTimer = null;
                        }
                    }
                    function startAdminVipPaymentLogsCountdown() {
                        stopAdminVipPaymentLogsCountdown();
                        var targetMs = getNextTenMinuteUtcBoundaryMs(Date.now());
                        function tick() {
                            var el = document.getElementById('admin-vip-next-sync-countdown');
                            var mod = document.getElementById('admin-vip-payment-logs-modal');
                            if (!el || !mod || mod.style.display === 'none') {
                                stopAdminVipPaymentLogsCountdown();
                                return;
                            }
                            var left = targetMs - Date.now();
                            while (left <= 0) {
                                targetMs += 10 * 60 * 1000;
                                left = targetMs - Date.now();
                            }
                            var sec = Math.floor(left / 1000);
                            var h = Math.floor(sec / 3600);
                            var m = Math.floor((sec % 3600) / 60);
                            var s = sec % 60;
                            var txt;
                            if (h > 0) {
                                txt = h + 'h ' + m + 'm ' + s + 's';
                            } else if (m > 0) {
                                txt = m + 'm ' + s + 's';
                            } else {
                                txt = s + 's';
                            }
                            el.textContent = txt;
                            var utcEl = document.getElementById('admin-vip-next-sync-utc-clock');
                            if (utcEl) {
                                utcEl.textContent =
                                    new Date(targetMs).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
                            }
                        }
                        tick();
                        window.__adminVipPaymentLogsCountdownTimer = setInterval(tick, 1000);
                    }
                    function closePaymentLogsModal() {
                        stopAdminVipPaymentLogsCountdown();
                        const o = document.getElementById('admin-vip-payment-logs-modal');
                        if (!o) return;
                        o.style.display = 'none';
                        o.setAttribute('aria-hidden', 'true');
                    }
                    function escAttr(s) {
                        return String(s == null ? '' : s)
                            .replace(/&/g, '&amp;')
                            .replace(/"/g, '&quot;')
                            .replace(/</g, '&lt;');
                    }
                    function fmtMs(ms) {
                        if (ms == null || !Number.isFinite(Number(ms))) return '—';
                        return new Date(Number(ms)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
                    }
                    function fmtUnixSec(sec) {
                        if (sec == null || !Number.isFinite(Number(sec))) return '—';
                        return new Date(Number(sec) * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
                    }
                    function renderPaymentLogsBody(bodyEl, result) {
                        const data = result && result.data ? result.data : {};
                        const entries = Array.isArray(data.entries) ? data.entries : [];
                        const pollInfo = data.pollInfo || {};
                        const lastSync = fmtMs(pollInfo.lastPollAtMs);
                        const cursorTornTime = fmtUnixSec(pollInfo.lastEventsFromUnix);
                        const latestRow = entries[0];
                        var latestLine = '—';
                        if (latestRow && Number.isFinite(Number(latestRow.tornEventTimestamp))) {
                            latestLine =
                                '<span style="color:#eee">' +
                                fmtUnixSec(latestRow.tornEventTimestamp) +
                                ' · event </span><span style="font-family:monospace;color:#fff">' +
                                escAttr(String(latestRow.tornEventId || '')) +
                                '</span>';
                        }
                        var metaBits = [];
                        if (pollInfo.lastEventCount != null && Number.isFinite(Number(pollInfo.lastEventCount))) {
                            metaBits.push('Last pull: ' + pollInfo.lastEventCount + ' raw event(s)');
                        }
                        if (pollInfo.lastPollPages != null && Number.isFinite(Number(pollInfo.lastPollPages))) {
                            metaBits.push(pollInfo.lastPollPages + ' API page(s)');
                        }
                        if (pollInfo.lastPollSource) {
                            metaBits.push('source: ' + escAttr(pollInfo.lastPollSource));
                        }
                        var metaLine =
                            metaBits.length > 0
                                ? '<div style="margin-top:10px;font-size:0.8em;color:#c8c8c8;">' + metaBits.join(' · ') + '</div>'
                                : '';
                        var lpId = pollInfo.lastPulledNewestEventId != null ? String(pollInfo.lastPulledNewestEventId) : '';
                        var lpTs =
                            pollInfo.lastPulledNewestEventTimestamp != null
                                ? Number(pollInfo.lastPulledNewestEventTimestamp)
                                : NaN;
                        var lpPrev =
                            pollInfo.lastPulledNewestEventPreview != null
                                ? String(pollInfo.lastPulledNewestEventPreview)
                                : '';
                        var lastPulledHtml;
                        if (lpPrev || lpId) {
                            lastPulledHtml =
                                '<br><strong style="color:#fff;font-size:0.95em;">Last event pulled from Torn (newest in batch, any type)</strong>' +
                                '<div style="margin-top:10px;padding:12px 14px;border-radius:8px;background:rgba(0,0,0,0.4);border:1px solid rgba(255,255,255,0.18);">' +
                                '<div style="font-size:0.72em;color:#c4c4c4;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px;">What it says (HTML stripped to plain text)</div>' +
                                '<div style="font-size:0.98em;color:#fff;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:14em;overflow:auto;">' +
                                escAttr(lpPrev || '(no preview text stored for this run)') +
                                '</div>' +
                                '<div style="margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.14);font-size:0.82em;color:#e0e0e0;">' +
                                '<span style="color:#b0b0b0">Event ID</span> <span style="font-family:monospace;color:#fff;">' +
                                escAttr(lpId || '—') +
                                '</span> &nbsp;·&nbsp; <span style="color:#b0b0b0">Torn time</span> ' +
                                escAttr(Number.isFinite(lpTs) ? fmtUnixSec(lpTs) : '—') +
                                '</div></div>';
                        } else {
                            lastPulledHtml =
                                '<br><strong style="color:#fff">Last event pulled from Torn:</strong> <span style="color:#ddd">Not recorded yet — run one successful sync (scheduler or Recheck VIP) to capture the newest feed line here.</span>';
                        }
                        var syncBox =
                            '<div style="font-size:0.9em;color:#f0f0f0;margin:0 0 14px 0;padding:14px 16px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.14);border-radius:10px;line-height:1.6;">' +
                            '<strong style="color:#fff">Last sync finished:</strong> ' +
                            escAttr(lastSync) +
                            '<br><strong style="color:#fff">Next sync in:</strong> ' +
                            '<span id="admin-vip-next-sync-countdown" style="font-weight:700;color:var(--accent-color);">—</span>' +
                            ' <span style="color:#ccc">(then every 10 min at </span>' +
                            '<span id="admin-vip-next-sync-utc-clock" style="color:#fff;font-family:monospace;font-size:0.88em;"></span>' +
                            '<span style="color:#ccc">)</span><br>' +
                            '<strong style="color:#fff">Feed cursor (newest Torn event time processed):</strong> ' +
                            escAttr(cursorTornTime) +
                            lastPulledHtml +
                            '<br><strong style="color:#fff">Newest Xanax row in this list:</strong> ' +
                            latestLine +
                            metaLine +
                            '</div>';
                        var html = syncBox;
                        html += '<p style="font-size:0.88em;color:#ddd;margin:0 0 10px 0;">Recent Xanax gift rows from your event feed (up to 100).</p>';
                        if (entries.length === 0) {
                            html +=
                                '<p style="color: #ddd;">No incoming Xanax rows in the log yet. Register the server poller and wait for a sync, or use <strong style="color:#fff">Recheck VIP</strong> on the welcome bar.</p>';
                            bodyEl.innerHTML = html;
                            startAdminVipPaymentLogsCountdown();
                            return;
                        }
                        html += '<div style="max-height:52vh;overflow:auto;"><table class="admin-table" style="font-size:0.85rem;"><thead><tr><th>When (Torn)</th><th>Sender</th><th>Sender ID</th><th>Xanax</th><th>Event ID</th></tr></thead><tbody>';
                        entries.forEach(function (row) {
                            var ts = row.tornEventTimestamp != null ? Number(row.tornEventTimestamp) : NaN;
                            var when = Number.isFinite(ts) ? new Date(ts * 1000).toLocaleString() : '—';
                            var name = row.senderName || '—';
                            var sid = row.senderPlayerId || '—';
                            var amt = row.amount != null ? row.amount : 0;
                            var eid = row.tornEventId || '—';
                            var link =
                                sid !== '—'
                                    ? '<a href="https://www.torn.com/profiles.php?XID=' +
                                      escAttr(sid) +
                                      '" target="_blank" rel="noopener" class="user-link">' +
                                      escAttr(name) +
                                      '</a>'
                                    : escAttr(name);
                            html +=
                                '<tr><td>' +
                                escAttr(when) +
                                '</td><td>' +
                                link +
                                '</td><td>' +
                                escAttr(sid) +
                                '</td><td>' +
                                escAttr(String(amt)) +
                                '</td><td style="font-family:monospace;font-size:0.8em;">' +
                                escAttr(eid) +
                                '</td></tr>';
                        });
                        html += '</tbody></table></div>';
                        bodyEl.innerHTML = html;
                        startAdminVipPaymentLogsCountdown();
                    }
                    function openPaymentLogsModal() {
                        const bodyEl = document.getElementById('admin-vip-payment-logs-modal-body');
                        const overlay = document.getElementById('admin-vip-payment-logs-modal');
                        if (!bodyEl || !overlay) return;
                        stopAdminVipPaymentLogsCountdown();
                        const apiK = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
                        if (!apiK || apiK.length !== 16) {
                            bodyEl.innerHTML = '<p style="color: #c0392b;">Enter your API key in the sidebar.</p>';
                            overlay.style.display = 'flex';
                            overlay.setAttribute('aria-hidden', 'false');
                            return;
                        }
                        bodyEl.innerHTML = '<p style="color: #888;">Loading…</p>';
                        overlay.style.display = 'flex';
                        overlay.setAttribute('aria-hidden', 'false');
                        firebase.functions().httpsCallable('getVipIncomingXanaxLogForAdmin')({ apiKey: apiK, limit: 100 })
                            .then(function (result) {
                                renderPaymentLogsBody(bodyEl, result);
                            })
                            .catch(function (e) {
                                console.error(e);
                                bodyEl.innerHTML =
                                    '<p style="color: #c0392b;">Failed to load payment logs. ' +
                                    escAttr(e.message || e.code || '') +
                                    '</p>';
                            });
                    }
                    if (document.getElementById('admin-vip-payment-logs-modal')) {
                        window.__openAdminVipPaymentLogsModal = openPaymentLogsModal;
                        return;
                    }
                    const overlay = document.createElement('div');
                    overlay.id = 'admin-vip-payment-logs-modal';
                    overlay.className = 'app-modal-overlay';
                    overlay.setAttribute('aria-hidden', 'true');
                    overlay.style.display = 'none';
                    overlay.innerHTML = '<div class="app-modal" role="dialog" style="max-width: 720px;" aria-labelledby="admin-vip-payment-logs-title">' +
                        '<div class="app-modal-header">' +
                        '<h2 id="admin-vip-payment-logs-title">Incoming Xanax payment logs</h2>' +
                        '<button type="button" class="app-modal-close" id="admin-vip-payment-logs-modal-close" aria-label="Close">×</button>' +
                        '</div>' +
                        '<div class="app-modal-body" id="admin-vip-payment-logs-modal-body"><p style="color: #888;">Loading…</p></div></div>';
                    document.body.appendChild(overlay);
                    overlay.querySelector('#admin-vip-payment-logs-modal-close').addEventListener('click', closePaymentLogsModal);
                    overlay.addEventListener('click', function (e) {
                        if (e.target === overlay) closePaymentLogsModal();
                    });
                    window.__openAdminVipPaymentLogsModal = openPaymentLogsModal;
                })();
                /** Admin per-player Xanax log: scrollable body; deductions in a collapsed details block above credits. */
                function renderAdminVipHistoryModalTransactions(bodyEl, transactions) {
                    if (!transactions || transactions.length === 0) {
                        bodyEl.innerHTML = '<p style="color: #888;">No transactions yet.</p>';
                        return;
                    }
                    const deductions = [];
                    const payments = [];
                    transactions.forEach(function (t) {
                        if (String(t.transactionType || '') === 'Deduction') deductions.push(t);
                        else payments.push(t);
                    });
                    function historyTypeLabel(t) {
                        const typ = String(t.transactionType || '');
                        if (typ === 'Deduction') return 'Deduction';
                        if (typ === 'Admin adjustment') return 'Admin adjustment';
                        if (typ === 'Manual add') return 'Manual add';
                        if (typ === 'Incoming Xanax') return 'Incoming Xanax';
                        if (typ === 'Sent' && t.tornEventId) return 'Incoming Xanax';
                        if (typ === 'Sent') return 'Credit (non-Torn)';
                        return typ || 'Other';
                    }
                    function historyAmountCell(t) {
                        const typ = String(t.transactionType || '');
                        if (typ === 'Admin adjustment') {
                            const parts = [];
                            const balDelta = Number(t.amount);
                            if (Number.isFinite(balDelta) && balDelta !== 0) {
                                parts.push('Balance ' + (balDelta > 0 ? '+' : '') + balDelta);
                            }
                            if (t.deltaTotalXanaxSent != null && Number.isFinite(Number(t.deltaTotalXanaxSent)) && Number(t.deltaTotalXanaxSent) !== 0) {
                                const ds = Number(t.deltaTotalXanaxSent);
                                parts.push('Total sent ' + (ds > 0 ? '+' : '') + ds);
                            }
                            if (parts.length === 0) return '—';
                            return parts.join(', ');
                        }
                        return String(t.amount ?? 0);
                    }
                    function rowHtml(t) {
                        const dateStr = t.timestamp ? new Date(t.timestamp).toLocaleString() : '—';
                        return (
                            '<tr><td>' +
                            dateStr +
                            '</td><td>' +
                            historyTypeLabel(t) +
                            '</td><td>' +
                            historyAmountCell(t) +
                            '</td><td>' +
                            (t.balanceAfter ?? 0) +
                            '</td></tr>'
                        );
                    }
                    function tableHtml(list) {
                        var h =
                            '<table class="admin-table" style="font-size:0.9rem;width:100%;table-layout:fixed;"><thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Balance after</th></tr></thead><tbody>';
                        list.forEach(function (t) {
                            h += rowHtml(t);
                        });
                        return h + '</tbody></table>';
                    }
                    var html = '<div class="admin-vip-history-modal-scroll" style="padding:0 4px 4px 0;">';
                    if (deductions.length > 0) {
                        html +=
                            '<details class="admin-vip-history-deductions" style="margin-bottom:14px;border:1px solid rgba(255,255,255,0.12);border-radius:8px;padding:8px 10px;background:rgba(0,0,0,0.22);">' +
                            '<summary style="cursor:pointer;color:var(--accent-color);font-weight:600;font-size:0.95rem;">Deductions (' +
                            deductions.length +
                            ')</summary>' +
                            '<div style="margin-top:10px;max-height:min(34vh,260px);overflow-y:auto;">' +
                            tableHtml(deductions) +
                            '</div></details>';
                    }
                    html +=
                        '<p style="margin:0 0 8px;font-size:0.88rem;color:#e8e8e8;font-weight:600;">Incoming Xanax, admin adjustments, and other credits</p>';
                    if (payments.length === 0) {
                        html += '<p style="color:#888;font-size:0.9rem;">No rows in this section (only deductions above, if any).</p>';
                    } else {
                        html += '<div>' + tableHtml(payments) + '</div>';
                    }
                    html += '</div>';
                    bodyEl.innerHTML = html;
                }
                const fn = firebase.functions().httpsCallable('getVipBalancesForAdmin');
                const res = await fn({ apiKey: apiKey });
                const balances = (res && res.data && res.data.balances) || [];
                loadingEl.style.display = 'none';
                contentEl.style.display = 'block';
                const toolbarHtml = '<div class="admin-vip-toolbar" style="margin-bottom: 12px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">' +
                    '<button type="button" class="fetch-button" id="admin-vip-add-player-btn" style="background-color: #15803d;">Add player</button>' +
                    '<button type="button" class="fetch-button" id="admin-vip-refresh-list-btn" title="Fetch latest balances from the server">Refresh list</button>' +
                    '<button type="button" class="fetch-button" id="admin-vip-sync-profiles-btn" title="Re-fetch every player name and faction from Torn and save to Firestore (overrides stale spreadsheet data)">Sync names &amp; factions</button>' +
                    '<button type="button" class="fetch-button" id="admin-vip-register-poll-btn" title="Save your Torn key on the server so a job every 10 minutes can read your event feed and credit everyone who sent you Xanax">Register server Xanax poller</button>' +
                    '<button type="button" class="fetch-button" id="admin-vip-payment-logs-btn" title="Xanax gifts detected on your event feed (server log, recent first)">Payment logs</button>' +
                    '<span id="admin-vip-apply-status" style="font-size: 0.9em; color: #888;" title="Brief status when overdue balances are auto-applied in the background"></span></div>';
                function wireAdminVipToolbarButtons() {
                    var addBtn = document.getElementById('admin-vip-add-player-btn');
                    if (addBtn) addBtn.onclick = function() { window.__openAdminVipAddPlayerModal && window.__openAdminVipAddPlayerModal(); };
                    var refBtn = document.getElementById('admin-vip-refresh-list-btn');
                    if (refBtn) refBtn.onclick = function() {
                        if (typeof window.__adminVipPullBalancesAndRender === 'function') window.__adminVipPullBalancesAndRender();
                    };
                    var pollBtn = document.getElementById('admin-vip-register-poll-btn');
                    if (pollBtn) pollBtn.onclick = function() {
                        if (pollBtn.disabled) return;
                        var apiK = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
                        if (!apiK || apiK.length !== 16) {
                            alert('Set your Torn API key in the sidebar first.');
                            return;
                        }
                        pollBtn.disabled = true;
                        firebase.functions().httpsCallable('registerVipIncomingXanaxPollKey')({ apiKey: apiK })
                            .then(function() {
                                alert('Server poller registered. Incoming Xanax credits sync about every 10 minutes from your event feed.');
                            })
                            .catch(function(e) {
                                console.error(e);
                                alert((e && e.message) || (e && e.code) || 'Failed to register poller');
                            })
                            .finally(function() { pollBtn.disabled = false; });
                    };
                    var payLogsBtn = document.getElementById('admin-vip-payment-logs-btn');
                    if (payLogsBtn) payLogsBtn.onclick = function () {
                        if (window.__openAdminVipPaymentLogsModal) window.__openAdminVipPaymentLogsModal();
                    };
                    var syncProfBtn = document.getElementById('admin-vip-sync-profiles-btn');
                    if (syncProfBtn) {
                        syncProfBtn.onclick = function () {
                            if (syncProfBtn.disabled) return;
                            var apiK = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
                            if (!apiK || apiK.length !== 16) {
                                alert('Set your Torn API key in the sidebar first.');
                                return;
                            }
                            syncProfBtn.disabled = true;
                            var st = document.getElementById('admin-vip-apply-status');
                            if (st) st.textContent = 'Syncing names/factions from Torn (may take a minute)…';
                            firebase.functions().httpsCallable('refreshVipProfilesFromTorn')({ apiKey: apiK })
                                .then(function (res) {
                                    var d = res && res.data ? res.data : {};
                                    var u = d.updated != null ? d.updated : 0;
                                    var t = d.total != null ? d.total : 0;
                                    var fc = d.failedCount != null ? d.failedCount : 0;
                                    var msg = 'Profile sync: updated ' + u + ' of ' + t + ' row(s).';
                                    if (fc) msg += ' Failed: ' + fc + ' (see alert for sample).';
                                    if (st) st.textContent = msg;
                                    var extra = '';
                                    if (d.failed && d.failed.length) {
                                        extra =
                                            '\n\nSample errors:\n' +
                                            d.failed
                                                .slice(0, 8)
                                                .map(function (f) {
                                                    return f.playerId + ': ' + f.error;
                                                })
                                                .join('\n');
                                    }
                                    alert(msg + extra);
                                    if (typeof window.__adminVipPullBalancesAndRender === 'function') {
                                        return window.__adminVipPullBalancesAndRender();
                                    }
                                })
                                .catch(function (e) {
                                    console.error(e);
                                    if (st) st.textContent = (e && e.message) || 'Profile sync failed';
                                    alert((e && e.message) || (e && e.code) || 'Profile sync failed');
                                })
                                .finally(function () {
                                    syncProfBtn.disabled = false;
                                });
                        };
                    }
                }
                let adminVipRows = balances.slice();
                let adminVipSort = { key: 'currentBalance', dir: 'desc' };
                let adminVipFilter = '';
                const ADMIN_VIP_COLUMNS = [
                    { key: 'playerId', label: 'Player ID', defaultDir: 'asc' },
                    { key: 'playerName', label: 'Player Name', defaultDir: 'asc' },
                    { key: 'faction', label: 'Faction', defaultDir: 'asc' },
                    { key: 'totalSent', label: 'Total Sent', defaultDir: 'desc' },
                    { key: 'currentBalance', label: 'Current Balance', defaultDir: 'desc' },
                    { key: 'vip', label: 'VIP', defaultDir: 'desc' },
                    { key: 'nextDeduction', label: 'Next deduction', defaultDir: 'asc' },
                    { key: 'lastLogin', label: 'Last Login', defaultDir: 'desc' }
                ];
                function adminVipFactionLabel(row) {
                    return row.factionName || (userStats[row.playerName] && userStats[row.playerName].factionName) || '';
                }
                function formatAdminVipLastLogin(iso) {
                    if (!iso) return '—';
                    const d = new Date(iso);
                    if (isNaN(d.getTime())) return '—';
                    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
                }
                function formatNextDeductionCountdown(ms) {
                    if (ms <= 0) return '0s';
                    const sec = Math.floor(ms / 1000);
                    if (sec < 60) return sec + 's';
                    const d = Math.floor(ms / (24 * 60 * 60 * 1000));
                    const h = Math.floor((ms % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
                    const m = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
                    const s = Math.floor((ms % (60 * 1000)) / 1000);
                    if (d > 0) return d + 'd ' + h + 'h';
                    if (h > 0) return h + 'h ' + m + 'm';
                    if (s === 0) return m + 'm';
                    return m + 'm ' + s + 's';
                }
                const ADMIN_VIP_NEXT_DED_MS = 2 * 24 * 60 * 60 * 1000;
                function adminVipNextDeductionMs(row) {
                    const bal = Number(row.currentBalance) || 0;
                    if (bal <= 0) return null;
                    if (row.lastDeductionDate) {
                        const t = new Date(row.lastDeductionDate).getTime();
                        if (!Number.isFinite(t)) return null;
                        return t + ADMIN_VIP_NEXT_DED_MS;
                    }
                    return Date.now() + ADMIN_VIP_NEXT_DED_MS;
                }
                function adminVipNextDeductionCellForRow(row) {
                    const nextDedMs = adminVipNextDeductionMs(row);
                    if (nextDedMs == null) return '<span class="admin-next-deduction-na" style="color:#888;">—</span>';
                    const nextDedDate = new Date(nextDedMs);
                    const countdownMs = Math.max(0, nextDedMs - Date.now());
                    return '<span class="admin-next-deduction-date">' + nextDedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + '</span><br><span class="admin-next-deduction-countdown" data-until="' + String(nextDedMs) + '">' + formatNextDeductionCountdown(countdownMs) + '</span>';
                }
                function adminVipSortValue(row, key) {
                    switch (key) {
                        case 'playerId': {
                            const n = Number(row.playerId);
                            return Number.isFinite(n) ? n : null;
                        }
                        case 'playerName': {
                            const name = String(row.playerName || '').trim();
                            return name || null;
                        }
                        case 'faction': {
                            const name = String(adminVipFactionLabel(row) || '').trim();
                            return name || null;
                        }
                        case 'totalSent':
                            return Number(row.totalXanaxSent) || 0;
                        case 'currentBalance':
                            return Number(row.currentBalance) || 0;
                        case 'vip':
                            return Number(row.vipLevel) || 0;
                        case 'nextDeduction':
                            return adminVipNextDeductionMs(row);
                        case 'lastLogin': {
                            if (!row.lastLoginDate) return null;
                            const t = new Date(row.lastLoginDate).getTime();
                            return Number.isFinite(t) ? t : null;
                        }
                        default:
                            return null;
                    }
                }
                function sortAdminVipRows(rows) {
                    const dir = adminVipSort.dir === 'asc' ? 1 : -1;
                    const key = adminVipSort.key;
                    return rows.slice().sort(function (a, b) {
                        const va = adminVipSortValue(a, key);
                        const vb = adminVipSortValue(b, key);
                        const aMissing = va == null || va === '';
                        const bMissing = vb == null || vb === '';
                        if (aMissing && bMissing) return String(a.playerId).localeCompare(String(b.playerId), undefined, { numeric: true });
                        if (aMissing) return 1;
                        if (bMissing) return -1;
                        let cmp = 0;
                        if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
                        else cmp = String(va).localeCompare(String(vb), undefined, { sensitivity: 'base', numeric: true });
                        if (cmp === 0) return String(a.playerId).localeCompare(String(b.playerId), undefined, { numeric: true });
                        return cmp * dir;
                    });
                }
                function adminVipRowMatchesFilter(row) {
                    const q = adminVipFilter.trim().toLowerCase();
                    if (!q) return true;
                    const hay = [
                        row.playerId,
                        row.playerName,
                        adminVipFactionLabel(row),
                        'vip ' + (row.vipLevel ?? '')
                    ].join(' ').toLowerCase();
                    return hay.indexOf(q) !== -1;
                }
                function escAdminVip(s) {
                    return String(s == null ? '' : s)
                        .replace(/&/g, '&amp;')
                        .replace(/"/g, '&quot;')
                        .replace(/'/g, '&#39;')
                        .replace(/</g, '&lt;');
                }
                function adminVipHeaderHtml() {
                    let html = '<tr>';
                    ADMIN_VIP_COLUMNS.forEach(function (col) {
                        const active = adminVipSort.key === col.key;
                        const arrow = active ? (adminVipSort.dir === 'asc' ? ' \u25B2' : ' \u25BC') : '';
                        const aria = active ? (adminVipSort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
                        html += '<th class="admin-vip-sort-th' + (active ? ' is-sorted' : '') + '" data-sort="' + col.key + '" scope="col" tabindex="0" role="button" aria-sort="' + aria + '" title="Sort by ' + escAdminVip(col.label) + '">' +
                            escAdminVip(col.label) + '<span class="admin-vip-sort-arrow" aria-hidden="true">' + arrow + '</span></th>';
                    });
                    html += '<th scope="col">Actions</th></tr>';
                    return html;
                }
                function adminVipRowsHtml(sortedRows) {
                    let tableHtml = '<div class="admin-table-scroll"><table class="admin-table admin-vip-table"><thead>' + adminVipHeaderHtml() + '</thead><tbody>';
                    if (!sortedRows.length) {
                        tableHtml += '<tr><td colspan="9" style="color:#888;">No players match that search.</td></tr>';
                    }
                    sortedRows.forEach(function (row) {
                        const nextDedCell = adminVipNextDeductionCellForRow(row);
                        const lastLog = escAdminVip(formatAdminVipLastLogin(row.lastLoginDate));
                        const pid = escAdminVip(row.playerId);
                        const pname = escAdminVip(row.playerName || '—');
                        const faction = escAdminVip(adminVipFactionLabel(row) || '—');
                        tableHtml += '<tr data-player-id="' + pid + '">' +
                            '<td>' + pid + '</td>' +
                            '<td><a href="https://www.torn.com/profiles.php?XID=' + pid + '" target="_blank" class="user-link">' + pname + '</a> <button type="button" class="admin-vip-history-btn" data-player-id="' + pid + '" data-player-name="' + pname + '" aria-label="Xanax history" title="Xanax history">ⓘ</button></td>' +
                            '<td>' + faction + '</td>' +
                            '<td class="admin-vip-total-sent">' + escAdminVip(row.totalXanaxSent ?? 0) + '</td>' +
                            '<td class="admin-vip-balance">' + escAdminVip(row.currentBalance ?? 0) + '</td>' +
                            '<td class="admin-vip-level">VIP ' + escAdminVip(row.vipLevel ?? 0) + '</td>' +
                            '<td class="admin-next-deduction-cell">' + nextDedCell + '</td>' +
                            '<td>' + lastLog + '</td>' +
                            '<td><button type="button" class="fetch-button admin-vip-edit-btn">Edit</button></td></tr>';
                    });
                    tableHtml += '</tbody></table></div>';
                    return tableHtml;
                }
                let vipEditOverlay = document.getElementById('admin-vip-edit-modal');
                if (!vipEditOverlay) {
                    vipEditOverlay = document.createElement('div');
                    vipEditOverlay.id = 'admin-vip-edit-modal';
                    vipEditOverlay.className = 'app-modal-overlay';
                    vipEditOverlay.setAttribute('aria-hidden', 'true');
                    vipEditOverlay.style.display = 'none';
                    vipEditOverlay.innerHTML = '<div class="app-modal" role="dialog" aria-labelledby="admin-vip-edit-modal-title">' +
                        '<div class="app-modal-header">' +
                        '<h2 id="admin-vip-edit-modal-title">Edit VIP balance</h2>' +
                        '<button type="button" class="app-modal-close" id="admin-vip-edit-modal-close" aria-label="Close">×</button>' +
                        '</div>' +
                        '<div class="app-modal-body">' +
                        '<div class="app-modal-row"><label class="app-modal-label">Total sent (Xanax)</label><input type="number" id="admin-vip-edit-total-sent" class="app-modal-input" min="0" step="1"></div>' +
                        '<div class="app-modal-row"><label class="app-modal-label">Current balance (Xanax)</label><input type="number" id="admin-vip-edit-balance" class="app-modal-input" min="0" step="1"></div>' +
                        '<div class="app-modal-actions">' +
                        '<button type="button" class="fetch-button" id="admin-vip-edit-cancel">Cancel</button>' +
                        '<button type="button" class="fetch-button" id="admin-vip-edit-save" style="background-color: var(--accent-color);">Save</button>' +
                        '</div></div></div>';
                    document.body.appendChild(vipEditOverlay);
                    function closeVipEditModal() {
                        vipEditOverlay.style.display = 'none';
                        vipEditOverlay.setAttribute('aria-hidden', 'true');
                    }
                    vipEditOverlay.querySelector('#admin-vip-edit-modal-close').addEventListener('click', closeVipEditModal);
                    vipEditOverlay.querySelector('#admin-vip-edit-cancel').addEventListener('click', closeVipEditModal);
                    vipEditOverlay.addEventListener('click', function (e) {
                        if (e.target === vipEditOverlay) closeVipEditModal();
                    });
                }
                let vipHistoryOverlay = document.getElementById('admin-vip-history-modal');
                if (!vipHistoryOverlay) {
                    vipHistoryOverlay = document.createElement('div');
                    vipHistoryOverlay.id = 'admin-vip-history-modal';
                    vipHistoryOverlay.className = 'app-modal-overlay';
                    vipHistoryOverlay.setAttribute('aria-hidden', 'true');
                    vipHistoryOverlay.style.display = 'none';
                    vipHistoryOverlay.innerHTML = '<div class="app-modal" role="dialog" style="max-width: 560px;" aria-labelledby="admin-vip-history-modal-title">' +
                        '<div class="app-modal-header">' +
                        '<h2 id="admin-vip-history-modal-title">Xanax history</h2>' +
                        '<button type="button" class="app-modal-close" id="admin-vip-history-modal-close" aria-label="Close">×</button>' +
                        '</div>' +
                        '<div class="app-modal-body" id="admin-vip-history-modal-body" style="max-height:min(78vh,620px);overflow-y:auto;"><p style="color: #888;">Loading...</p></div></div>';
                    document.body.appendChild(vipHistoryOverlay);
                    function closeVipHistoryModal() {
                        vipHistoryOverlay.style.display = 'none';
                        vipHistoryOverlay.setAttribute('aria-hidden', 'true');
                    }
                    vipHistoryOverlay.querySelector('#admin-vip-history-modal-close').addEventListener('click', closeVipHistoryModal);
                    vipHistoryOverlay.addEventListener('click', function (e) {
                        if (e.target === vipHistoryOverlay) closeVipHistoryModal();
                    });
                }
                function bindAdminVipTable(sortedRows) {
                    contentEl.querySelectorAll('.admin-vip-sort-th').forEach(function (th) {
                        function onSort() {
                            const key = th.getAttribute('data-sort');
                            const col = ADMIN_VIP_COLUMNS.find(function (c) { return c.key === key; });
                            if (!col) return;
                            if (adminVipSort.key === key) adminVipSort.dir = adminVipSort.dir === 'asc' ? 'desc' : 'asc';
                            else {
                                adminVipSort.key = key;
                                adminVipSort.dir = col.defaultDir;
                            }
                            renderAdminVipBalances();
                            const againTh = contentEl.querySelector('.admin-vip-sort-th[data-sort="' + key + '"]');
                            if (againTh) againTh.focus();
                        }
                        th.addEventListener('click', onSort);
                        th.addEventListener('keydown', function (e) {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onSort();
                            }
                        });
                    });
                    const filterInput = document.getElementById('admin-vip-filter');
                    if (filterInput) {
                        filterInput.addEventListener('input', function () {
                            adminVipFilter = filterInput.value;
                            const caret = filterInput.selectionStart;
                            renderAdminVipBalances();
                            const again = document.getElementById('admin-vip-filter');
                            if (again) {
                                again.focus();
                                const pos = caret == null ? again.value.length : caret;
                                try { again.setSelectionRange(pos, pos); } catch (e) { /* search inputs can reject this */ }
                            }
                        });
                    }
                    contentEl.querySelectorAll('.admin-vip-history-btn').forEach(function (historyBtn) {
                        historyBtn.addEventListener('click', function () {
                            const playerId = historyBtn.getAttribute('data-player-id');
                            const playerName = historyBtn.getAttribute('data-player-name');
                            const titleEl = document.getElementById('admin-vip-history-modal-title');
                            const bodyEl = document.getElementById('admin-vip-history-modal-body');
                            if (!titleEl || !bodyEl) return;
                            titleEl.textContent = 'Xanax history — ' + playerName;
                            bodyEl.innerHTML = '<p style="color: #888;">Loading...</p>';
                            vipHistoryOverlay.style.display = 'flex';
                            vipHistoryOverlay.setAttribute('aria-hidden', 'false');
                            const historyKey = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
                            if (!historyKey || historyKey.length !== 16) {
                                bodyEl.innerHTML = '<p style="color: #c0392b;">Enter your API key in the sidebar to load history.</p>';
                                return;
                            }
                            firebase.functions().httpsCallable('getVipTransactionsForAdmin')({ apiKey: historyKey, playerId: playerId })
                                .then(function (result) {
                                    const transactions = result.data && result.data.transactions ? result.data.transactions : [];
                                    renderAdminVipHistoryModalTransactions(bodyEl, transactions);
                                })
                                .catch(function (e) {
                                    console.error(e);
                                    bodyEl.innerHTML = '<p style="color: #c0392b;">Failed to load history. ' + (e.message || e.code || '') + '</p>';
                                });
                        });
                    });
                    contentEl.querySelectorAll('.admin-vip-edit-btn').forEach(function (editBtn) {
                        editBtn.addEventListener('click', function () {
                            const tr = editBtn.closest('tr');
                            const playerId = tr.getAttribute('data-player-id');
                            const row = sortedRows.find(function (r) { return String(r.playerId) === playerId; });
                            if (!row) return;
                            const totalSentInput = document.getElementById('admin-vip-edit-total-sent');
                            const balanceInput = document.getElementById('admin-vip-edit-balance');
                            if (!totalSentInput || !balanceInput) return;
                            totalSentInput.value = row.totalXanaxSent ?? 0;
                            balanceInput.value = row.currentBalance ?? 0;
                            vipEditOverlay.style.display = 'flex';
                            vipEditOverlay.setAttribute('aria-hidden', 'false');
                            totalSentInput.focus();
                            function closeModal() {
                                vipEditOverlay.style.display = 'none';
                                vipEditOverlay.setAttribute('aria-hidden', 'true');
                            }
                            function doSave() {
                                const totalSent = parseInt(totalSentInput.value, 10);
                                const num = parseInt(balanceInput.value, 10);
                                if (isNaN(totalSent) || totalSent < 0) {
                                    alert('Total sent must be a non-negative number.');
                                    return;
                                }
                                if (isNaN(num) || num < 0) {
                                    alert('Current balance must be a non-negative number.');
                                    return;
                                }
                                const newLevel = num >= 100 ? 3 : num >= 50 ? 2 : num >= 10 ? 1 : 0;
                                editBtn.disabled = true;
                                firebase.functions().httpsCallable('updateVipBalance')({
                                    playerId: row.playerId,
                                    playerName: row.playerName,
                                    factionName: row.factionName,
                                    factionId: row.factionId,
                                    totalXanaxSent: totalSent,
                                    currentBalance: num,
                                    lastDeductionDate: new Date().toISOString(),
                                    vipLevel: newLevel,
                                    lastLoginDate: row.lastLoginDate,
                                    adminEditLog: true,
                                    apiKey: apiKey
                                }).then(function () {
                                    const sentCell = tr.querySelector('.admin-vip-total-sent');
                                    const balCell = tr.querySelector('.admin-vip-balance');
                                    const levelCell = tr.querySelector('.admin-vip-level');
                                    if (sentCell) sentCell.textContent = totalSent;
                                    if (balCell) balCell.textContent = num;
                                    if (levelCell) levelCell.textContent = 'VIP ' + newLevel;
                                    row.totalXanaxSent = totalSent;
                                    row.currentBalance = num;
                                    row.vipLevel = newLevel;
                                    closeModal();
                                    clearVipCache(row.playerId);
                                    const currentKey = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
                                    if (currentKey && currentKey.length === 16) {
                                        getUserData(currentKey).then(function (ud) {
                                            if (ud && String(ud.playerId) === String(row.playerId)) updateWelcomeMessage();
                                        });
                                    }
                                }).catch(function (e) {
                                    console.error(e);
                                    alert('Update failed: ' + (e.message || e));
                                }).finally(function () {
                                    editBtn.disabled = false;
                                });
                            }
                            vipEditOverlay.querySelector('#admin-vip-edit-save').onclick = doSave;
                            vipEditOverlay.querySelector('#admin-vip-edit-modal-close').onclick = closeModal;
                            vipEditOverlay.querySelector('#admin-vip-edit-cancel').onclick = closeModal;
                        });
                    });
                }
                function renderAdminVipBalances() {
                    const filtered = adminVipRows.filter(adminVipRowMatchesFilter);
                    const sortedRows = sortAdminVipRows(filtered);
                    const filterWrap = adminVipRows.length
                        ? '<div class="admin-vip-filter-wrap"><label class="admin-vip-filter-label" for="admin-vip-filter">Find</label><input type="search" id="admin-vip-filter" class="admin-vip-filter" placeholder="Name, ID, or faction" value="' + escAdminVip(adminVipFilter) + '" autocomplete="off"></div>'
                        : '';
                    const toolbarWithFilter = toolbarHtml.replace('<span id="admin-vip-apply-status"', filterWrap + '<span id="admin-vip-apply-status"');
                    const body = adminVipRows.length
                        ? adminVipRowsHtml(sortedRows)
                        : '<p style="color: #888;">No VIP balances yet. Use <strong>Add player</strong> to add someone by profile link.</p>';
                    contentEl.innerHTML = toolbarWithFilter + body;
                    wireAdminVipToolbarButtons();
                    if (adminVipRows.length) bindAdminVipTable(sortedRows);
                }
                var _adminVipPullInFlight = false;
                var _adminVipPullQueued = false;
                function adminVipPullBalancesAndRender() {
                    const panel = document.getElementById('admin-tab-vip');
                    if (!panel || panel.style.display === 'none') return;
                    if (_adminVipPullInFlight) {
                        _adminVipPullQueued = true;
                        return;
                    }
                    _adminVipPullInFlight = true;
                    fn({ apiKey: apiKey }).then(function (res) {
                        adminVipRows = (res && res.data && res.data.balances) || [];
                        renderAdminVipBalances();
                        getUserData(apiKey).then(function (ud) {
                            if (ud && ud.playerId) clearVipCache(ud.playerId);
                            updateWelcomeMessage();
                        });
                    }).catch(function (e) {
                        console.error(e);
                    }).finally(function () {
                        _adminVipPullInFlight = false;
                        if (_adminVipPullQueued) {
                            _adminVipPullQueued = false;
                            setTimeout(function () { adminVipPullBalancesAndRender(); }, 150);
                        }
                    });
                }
                window.__adminVipPullBalancesAndRender = adminVipPullBalancesAndRender;
                if (window.adminVipRefreshInterval) {
                    clearInterval(window.adminVipRefreshInterval);
                    window.adminVipRefreshInterval = null;
                }
                renderAdminVipBalances();
                window._adminVipCountdownInterval = setInterval(function () {
                    const panel = document.getElementById('admin-tab-vip');
                    if (!panel || panel.style.display === 'none') return;
                    let anyOverdue = false;
                    contentEl.querySelectorAll('.admin-next-deduction-countdown[data-until]').forEach(function (el) {
                        const until = parseInt(el.getAttribute('data-until'), 10);
                        if (isNaN(until)) return;
                        const msLeft = until - Date.now();
                        el.textContent = formatNextDeductionCountdown(Math.max(0, msLeft));
                        if (msLeft <= 0) anyOverdue = true;
                    });
                    if (anyOverdue && typeof window.__adminVipPullBalancesAndRender === 'function') {
                        const t = Date.now();
                        if (!window._adminVipOverduePullAt || t - window._adminVipOverduePullAt >= 60000) {
                            window._adminVipOverduePullAt = t;
                            window.__adminVipPullBalancesAndRender();
                        }
                        if (!window._adminVipOverdueSince) window._adminVipOverdueSince = t;
                        const overdueFor = t - window._adminVipOverdueSince;
                        const adminK = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
                        if (overdueFor >= 8000 && adminK.length === 16 && !window._adminVipAutoDeductionInFlight) {
                            window._adminVipAutoDeductionInFlight = true;
                            var st = document.getElementById('admin-vip-apply-status');
                            if (st) st.textContent = 'Applying deductions (auto)…';
                            firebase.functions().httpsCallable('applyVipDeductionsNow')({ apiKey: adminK })
                                .then(function () {
                                    if (typeof window.__adminVipPullBalancesAndRender === 'function') {
                                        return window.__adminVipPullBalancesAndRender();
                                    }
                                })
                                .catch(function (e) {
                                    console.error('Auto VIP deduction failed', e);
                                    if (st) st.textContent = (e && e.message) || 'Auto apply failed';
                                })
                                .finally(function () {
                                    window._adminVipAutoDeductionInFlight = false;
                                    window._adminVipOverdueSince = Date.now();
                                });
                        }
                    } else {
                        window._adminVipOverduePullAt = 0;
                        window._adminVipOverdueSince = 0;
                    }
                }, 1000);

            } catch (e) {
                console.error('VIP balances load failed:', e);
                loadingEl.textContent = 'Failed to load VIP balances. ' + (e.message || e.code || '');
            }
        })();
        
        // Get tools list from stats (already calculated)
        const allTools = Object.keys(stats).sort();
        
        // Generate checkboxes for graph visibility
        const visibilityControls = document.getElementById('graphVisibilityControls');
        if (visibilityControls) {
            const totalCheckbox = document.createElement('label');
            totalCheckbox.className = 'graph-checkbox-label graph-checkbox-label-total';
            totalCheckbox.innerHTML =
                '<input type="checkbox" class="graph-visibility-checkbox" data-series="totalUsers" checked>' +
                '<span class="graph-checkbox-text graph-checkbox-text-total">Total Unique Users</span>';
            visibilityControls.appendChild(totalCheckbox);

            allTools.forEach(function (tool, index) {
                const color = getToolColor(index);
                const displayName = getToolDisplayName(tool);
                const checkbox = document.createElement('label');
                checkbox.className = 'graph-checkbox-label';
                checkbox.innerHTML =
                    '<input type="checkbox" class="graph-visibility-checkbox" data-series="' + escapeHtml(tool) + '" checked>' +
                    '<span class="graph-checkbox-text" style="color: ' + color + ';">' + escapeHtml(displayName) + '</span>';
                visibilityControls.appendChild(checkbox);
            });
        }
        
        // Initialize visibility settings (all enabled by default)
        let visibilitySettings = {
            totalUsers: true
        };
        allTools.forEach(tool => {
            visibilitySettings[tool] = true;
        });
        
        // Function to update graph with current visibility settings
        const updateGraph = () => {
            renderUsersGraph(filteredLogs, currentDaysBack, visibilitySettings);
        };
        
        // Initialize graph with default 30 days
        let currentDaysBack = 30;
        updateGraph();
        
        // Add event listeners for time period buttons
        document.querySelectorAll('.time-period-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                // Update active state
                document.querySelectorAll('.time-period-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                // Update graph
                currentDaysBack = parseInt(btn.dataset.days);
                updateGraph();
            });
        });
        
        // Add event listeners for visibility checkboxes
        document.querySelectorAll('.graph-visibility-checkbox').forEach(checkbox => {
            checkbox.addEventListener('change', () => {
                const series = checkbox.dataset.series;
                visibilitySettings[series] = checkbox.checked;
                updateGraph();
            });
        });

        function setAllGraphVisibility(checked) {
            document.querySelectorAll('.graph-visibility-checkbox').forEach(function (checkbox) {
                checkbox.checked = checked;
                visibilitySettings[checkbox.dataset.series] = checked;
            });
            updateGraph();
        }

        document.getElementById('graphVisibilityCheckAll')?.addEventListener('click', function () {
            setAllGraphVisibility(true);
        });
        document.getElementById('graphVisibilityCheckNone')?.addEventListener('click', function () {
            setAllGraphVisibility(false);
        });
        
        // Add event listeners for the new buttons
        document.getElementById('toggleAdminFilter')?.addEventListener('click', async () => {
            showAdminData = !showAdminData;
            // Reload the dashboard with the new filter setting
            await initAdminDashboard();
        });
        
        document.getElementById('showAllUsers')?.addEventListener('click', () => {
            const section = document.getElementById('allUsersSection');
            const button = document.getElementById('showAllUsers');
            if (section && button) {
                if (section.style.display === 'none') {
                    section.style.display = 'block';
                    button.textContent = 'Hide All Users';
                } else {
                    section.style.display = 'none';
                    button.textContent = 'Show All Users';
                }
            }
        });
        
        document.getElementById('showAllLogs')?.addEventListener('click', () => {
            const section = document.getElementById('allLogsSection');
            const button = document.getElementById('showAllLogs');
            if (section && button) {
                if (section.style.display === 'none') {
                    section.style.display = 'block';
                    button.textContent = 'Hide All Logs';
                } else {
                    section.style.display = 'none';
                    button.textContent = 'Show All Logs';
                }
            }
        });
        
        document.getElementById('exportLogs')?.addEventListener('click', () => {
            const logs = JSON.parse(localStorage.getItem('toolUsageLogs') || '[]');
            const dataStr = JSON.stringify(logs, null, 2);
            const dataBlob = new Blob([dataStr], {type: 'application/json'});
            const url = URL.createObjectURL(dataBlob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `tool-usage-logs-${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        });

        if (preserveTab) {
            const tabBtn = document.querySelector('.admin-tab-btn[data-tab="' + preserveTab + '"]');
            if (tabBtn) tabBtn.click();
        }
        if (scheduleSheetsRefresh) {
            const cachedFp = sheetsRefreshCachedFingerprint;
            fetchAdminUsageLogsFromSheets().then(function (fresh) {
                if (loadGen !== adminDashboardLoadGen) return;
                if (!document.getElementById('admin-tab-overview')) return;
                if (!fresh.length) {
                    const banner = document.getElementById('admin-usage-load-banner');
                    if (banner) banner.textContent = 'Spreadsheet returned no usage logs. Still showing the saved copy.';
                    return;
                }
                writeAdminUsageLogsCache(fresh);
                if (adminUsageLogsFingerprint(fresh) === cachedFp) {
                    const banner = document.getElementById('admin-usage-load-banner');
                    if (banner) {
                        banner.className = 'admin-usage-load-warning admin-usage-load-hint';
                        banner.textContent = 'Usage logs are up to date.';
                    }
                    return;
                }
                const activeTab = document.querySelector('.admin-tab-btn.active');
                const tab = activeTab ? activeTab.getAttribute('data-tab') : '';
                initAdminDashboard({ logsOverride: fresh, preserveTab: tab });
            }).catch(function (error) {
                console.error('Background usage log refresh failed:', error);
                if (loadGen !== adminDashboardLoadGen) return;
                const banner = document.getElementById('admin-usage-load-banner');
                if (banner && document.getElementById('admin-tab-overview')) {
                    banner.className = 'admin-usage-load-warning';
                    banner.textContent = 'Could not refresh the spreadsheet. Showing saved usage logs.';
                }
            });
        }
    }

    // Make functions globally accessible
    window.logToolUsage = logToolUsage;
    window.isAdmin = isAdmin;
    window.checkAndAddAdminMenu = checkAndAddAdminMenu;
    window.initAdminDashboard = initAdminDashboard;
    window.backfillVipData = backfillVipData; // For backfilling VIP data: window.backfillVipData([playerId1, playerId2, ...], adminApiKey)
    window.backfillVipEventsSimple = backfillVipEventsSimple; // For simple backfill: window.backfillVipEventsSimple([{playerName: 'Name', amount: 10}, ...])
    window.checkAndUpdateVipStatus = checkAndUpdateVipStatus; // For manual VIP checks
    
    // Manual VIP balance update function
    // Usage: window.updateVipBalanceManually('PlayerName', playerId, totalXanax)
    window.updateVipBalanceManually = async function(playerName, playerId, totalXanax) {
        console.log(`Manually updating VIP balance for ${playerName} (ID: ${playerId}): ${totalXanax} Xanax`);
        
        const vipData = {
            playerId: playerId,
            playerName: playerName,
            totalXanaxSent: totalXanax,
            currentBalance: totalXanax, // Start with full amount
            lastDeductionDate: null,
            vipLevel: getVipLevel(totalXanax),
            lastLoginDate: new Date().toISOString()
        };
        
        try {
            // Update VIP balance
            await updateVipBalance(
                vipData.playerId,
                vipData.playerName,
                vipData.totalXanaxSent,
                vipData.currentBalance,
                vipData.lastDeductionDate,
                vipData.vipLevel,
                vipData.lastLoginDate
            );
            
            // Log transaction
            await logVipTransaction(
                vipData.playerId,
                playerName,
                totalXanax,
                'Sent',
                vipData.currentBalance
            );
            
            console.log(`✓ Successfully updated ${playerName}: ${totalXanax} Xanax (VIP Level ${vipData.vipLevel})`);
            return vipData;
        } catch (error) {
            console.error('Error updating VIP balance:', error);
            return null;
        }
    };
    
    // Function to test and verify Google Sheets
    window.testGoogleSheets = async function() {
        console.log('Testing Google Sheets connection and verifying sheet names...');
        console.log('URL:', `${GOOGLE_SHEETS_SCRIPT_URL}?action=testSheets`);
        try {
            const testUrl = `${GOOGLE_SHEETS_SCRIPT_URL}?action=testSheets`;
            console.log('Fetching:', testUrl);
            const response = await fetch(testUrl);
            console.log('Response status:', response.status, response.statusText);
            
            if (response.ok) {
                const text = await response.text();
                console.log('Response text:', text);
                
                let data;
                try {
                    data = JSON.parse(text);
                } catch (parseError) {
                    console.error('Failed to parse JSON:', parseError);
                    console.log('Raw response:', text);
                    return;
                }
                
                console.log('=== Sheet Verification Results ===');
                console.log('All sheets in your spreadsheet:', data.allSheets);
                console.log('');
                console.log('Expected vs Found:');
                if (data.expectedNames) {
                    console.log(`  Tool Usage ("${data.expectedNames.toolUsage}"): ${data.toolUsageSheet}`);
                    console.log(`  VIP Balances ("${data.expectedNames.vipBalances}"): ${data.vipBalancesSheet}`);
                    console.log(`  VIP Transactions ("${data.expectedNames.vipTransactions}"): ${data.vipTransactionsSheet}`);
                } else {
                    console.log('  Tool Usage:', data.toolUsageSheet);
                    console.log('  VIP Balances:', data.vipBalancesSheet);
                    console.log('  VIP Transactions:', data.vipTransactionsSheet);
                }
                console.log('');
                if (data.testWrite) {
                    console.log('Test Write Result:', data.testWrite);
                }
                console.log('');
                if (data.vipBalancesSheet === 'NOT FOUND' || data.vipTransactionsSheet === 'NOT FOUND') {
                    console.error('❌ ERROR: One or more VIP sheets are missing!');
                    console.log('Please create sheets with these EXACT names:');
                    console.log('  - "VIP Balances"');
                    console.log('  - "VIP Transactions"');
                } else {
                    console.log('✓ All VIP sheets found!');
                }
                return data;
            } else {
                const errorText = await response.text();
                console.error('Failed to test sheets:', response.status);
                console.error('Error response:', errorText);
            }
        } catch (error) {
            console.error('Error testing sheets:', error);
            console.error('Full error:', error.message, error.stack);
        }
    };
    
    // Test function to check VIP tracking with real API events
    window.testVipTracking = async function() {
        console.log('Testing VIP tracking - checking YOUR events for Xanax sent TO you...');
        const apiKey = localStorage.getItem('tornApiKey');
        if (!apiKey) {
            console.error('No API key found. Please enter your API key first.');
            return;
        }
        
        try {
            // Get your user data (you're the admin)
            const userData = await getUserData(apiKey);
            if (!userData) {
                console.error('Failed to get user data');
                return;
            }
            
            console.log('Admin:', userData.name, '(ID:', userData.playerId + ')');
            console.log('Fetching your events to find Xanax sent TO you...');
            
            // Fetch events from admin's API (checking last 30 days to find all Xanax events)
            const fromTimestamp = Math.floor((Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000);
            const eventsResponse = await fetch(`https://api.torn.com/user/?selections=events&from=${fromTimestamp}&key=${apiKey}`);
            const eventsData = await eventsResponse.json();
            
            if (eventsData.error) {
                console.error('Error fetching events:', eventsData.error);
                return;
            }
            
            // Parse all Xanax events
            const events = eventsData.events || {};
            const xanaxEvents = [];
            
            Object.values(events).forEach(event => {
                if (event.event && /xanax/i.test(event.event) && (/you were sent (?:\d+x|some) xanax from/i.test(event.event) || /sent (?:\d+x|some) xanax to you/i.test(event.event))) {
                    const parsed = parseXanaxEvent(event.event);
                    if (parsed) {
                        xanaxEvents.push({
                            timestamp: event.timestamp,
                            ...parsed
                        });
                    }
                }
            });
            
            console.log(`\nFound ${xanaxEvents.length} Xanax events:`);
            xanaxEvents.forEach(evt => {
                console.log(`  - ${evt.playerName} (ID: ${evt.playerId}) sent you ${evt.amount}x Xanax`);
            });
            
            if (xanaxEvents.length === 0) {
                console.log('\nNo Xanax events found in the last 30 days.');
                console.log('This is normal if no one has sent you Xanax recently.');
                return;
            }
            
            console.log('\nNow testing VIP tracking for each player who sent Xanax...');
            console.log('(This simulates what happens when each player logs in)');
            
            // Test VIP tracking for each player who sent Xanax
            for (const xanaxEvent of xanaxEvents) {
                console.log(`\n--- Testing for ${xanaxEvent.playerName} (ID: ${xanaxEvent.playerId}) ---`);
                
                // Create a mock userData for this player
                const mockUserData = {
                    playerId: xanaxEvent.playerId,
                    name: xanaxEvent.playerName
                };
                
                // Check and update VIP status for this player
                const vipData = await checkAndUpdateVipStatus(apiKey, mockUserData);
                
                if (vipData) {
                    console.log(`✓ VIP Status for ${xanaxEvent.playerName}:`, vipData);
                    console.log(`  - Total Xanax Sent: ${vipData.totalXanaxSent}`);
                    console.log(`  - Current Balance: ${vipData.currentBalance}`);
                    console.log(`  - VIP Level: ${vipData.vipLevel}`);
                } else {
                    console.log(`⚠ No VIP data created for ${xanaxEvent.playerName}`);
                }
            }
            
            console.log('\n✓ Test complete!');
            console.log('Please check your Google Sheets:');
            console.log('  - VIP Balances sheet should have entries for players who sent Xanax');
            console.log('  - VIP Transactions sheet should have transaction logs');
            
        } catch (error) {
            console.error('Error testing VIP tracking:', error);
        }
    };
    
    // Test function to check VIP Firebase connection
    window.testVipConnection = async function() {
        console.log('Testing VIP Firebase connection...');
        try {
            if (typeof firebase === 'undefined' || !firebase.functions) {
                console.error('Firebase not loaded');
                return false;
            }
            const testData = {
                playerId: 999999,
                playerName: 'Test Player',
                totalXanaxSent: 1,
                currentBalance: 1,
                lastDeductionDate: null,
                vipLevel: 0,
                lastLoginDate: null
            };
            const updateFn = firebase.functions().httpsCallable('updateVipBalance');
            await updateFn(testData);
            console.log('✓ Test update sent to Firebase');
            const data = await fetchVipBalanceFromBackend({ playerId: 999999 });
            if (data && (data.playerId === 999999 || data.playerId === '999999')) {
                console.log('✓ Verification successful! Test data in Firestore:', data);
            } else {
                console.log('⚠ Test data not found yet.');
            }
            return true;
        } catch (error) {
            console.error('✗ VIP connection error:', error);
            return false;
        }
    };

    // --- API BATCHING UTILITIES ---
    
    // Parallel batching with rate limiting
    const fetchInParallelChunks = async (url, items, chunkSize, maxConcurrent = 3, delayMs = 1000) => {
        const chunks = [];
        for (let i = 0; i < items.length; i += chunkSize) {
            chunks.push(items.slice(i, i + chunkSize));
        }
        
        const results = [];
        const semaphore = new Semaphore(maxConcurrent);
        
        const chunkPromises = chunks.map(async (chunk, index) => {
            await semaphore.acquire();
            try {
                // Add delay between batches to respect rate limits
                if (index > 0) {
                    await new Promise(resolve => setTimeout(resolve, delayMs));
                }
                
                const chunkUrl = `${url}${chunk.join(',')}`;
                const response = await fetch(chunkUrl);
                const data = await response.json();
                
                if (!response.ok) {
                    if (data.code === 6) throw new Error('FF Scouter API Error: Your key is not registered. Open API Settings to add a FFScouter key, or register your Torn key at ffscouter.com.');
                    throw new Error(`FF Scouter API Error: ${data.error || 'Unknown error'}`);
                }
                
                return data;
            } finally {
                semaphore.release();
            }
        });
        
        const chunkResults = await Promise.all(chunkPromises);
        return chunkResults.flat();
    };
    
    // Semaphore for controlling concurrent requests
    class Semaphore {
        constructor(max) {
            this.max = max;
            this.current = 0;
            this.queue = [];
        }
        
        async acquire() {
            if (this.current < this.max) {
                this.current++;
                return Promise.resolve();
            }
            
            return new Promise(resolve => {
                this.queue.push(resolve);
            });
        }
        
        release() {
            this.current--;
            if (this.queue.length > 0) {
                this.current++;
                const next = this.queue.shift();
                next();
            }
        }
    }

    /** Used by War Dashboard: same FF Scouter pull as Faction Battle Stats (chunks of 200, 3 concurrent, 1s delay). Returns { ff: { player_id: fair_fight }, bs: { player_id: bs_estimate } }. */
    window.getFFAndBattleStatsForMembers = async function (apiKey, memberIds) {
        if (!memberIds || memberIds.length === 0) return { ff: {}, bs: {} };
        const effectiveFfScouterKey =
            typeof window.getApiSettingsFfScouterApiKey === 'function'
                ? window.getApiSettingsFfScouterApiKey(apiKey)
                : apiKey;
        if (!effectiveFfScouterKey) {
            throw new Error('FFScouter API key missing. Open API Settings and add a FFScouter key, or add a registered Torn API key.');
        }
        const ffScouterUrl = `https://ffscouter.com/api/v1/get-stats?key=${encodeURIComponent(effectiveFfScouterKey)}&targets=`;
        const ffData = await fetchInParallelChunks(ffScouterUrl, memberIds, 200, 3, 1000);
        const ff = {};
        const bs = {};
        ffData.forEach(player => {
            if (player.fair_fight) {
                ff[player.player_id] = player.fair_fight;
                bs[player.player_id] = player.bs_estimate;
            }
        });
        return { ff, bs };
    };

    // Smart caching with TTL (Time To Live)
    const apiCache = new Map();
    const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

    const getCachedData = (key) => {
        const cached = apiCache.get(key);
        if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
            return cached.data;
        }
        return null;
    };

    const setCachedData = (key, data) => {
        apiCache.set(key, {
            data,
            timestamp: Date.now()
        });
    };

    // Batch multiple Torn API calls
    // Optional 3rd arg: progress UI options (objects). Legacy callers may pass a number (ignored).
    const batchTornApiCalls = async (apiKey, requests, optionsOrLegacy = {}) => {
        const opts =
            optionsOrLegacy && typeof optionsOrLegacy === 'object' && !Array.isArray(optionsOrLegacy)
                ? optionsOrLegacy
                : {};
        const results = {};
        
        // Check cache first and separate cached vs uncached requests
        const uncachedRequests = [];
        const cachedResults = {};
        
        requests.forEach(request => {
            const cacheKey = `${request.url}?${request.params}`;
            const cached = getCachedData(cacheKey);
            if (cached) {
                cachedResults[request.name] = cached;
            } else {
                // Build full URL for uncached request
                let fullUrl = request.url;
                if (request.params) {
                    fullUrl += `?${request.params}`;
                }
                fullUrl += `${request.params ? '&' : '?'}key=${apiKey}`;
                
                uncachedRequests.push({
                    url: fullUrl,
                    name: request.name,
                    cacheKey: cacheKey
                });
            }
        });
        
        // Only make API calls for uncached requests using global batch function
        if (uncachedRequests.length > 0) {
            await window.batchApiCallsWithRateLimit(uncachedRequests, {
                progressMessage: opts.progressMessage,
                progressDetails: opts.progressDetails,
                progressPercentage: opts.progressPercentage,
                progressFill: opts.progressFill,
                progressDetailsPrefix: opts.progressDetailsPrefix || '',
                onSuccess: (data, request) => {
                    // Store in cache
                    setCachedData(request.cacheKey, data);
                    // Store result by request name
                    results[request.name] = data;
                },
                onError: (error, request) => {
                    console.error(`Torn API Error (${request.name}):`, error);
                    results[request.name] = { error: error.message };
                }
            });
        }
        
        // Merge cached results into final results
        Object.assign(results, cachedResults);
        
        return results;
    };
    window.batchTornApiCalls = batchTornApiCalls;

    // --- GLOBAL API KEY HANDLING ---
    // Function to update welcome message
    let welcomeMessageTimeout = null;
    const WELCOME_REFRESH_COOLDOWN_SEC = 5;
    async function updateWelcomeMessage() {
        const welcomeMessage = document.getElementById('welcomeMessage');
        const welcomeRefreshBtn = document.getElementById('welcomeRefreshBtn');
        const vipInfoBtn = document.getElementById('vipInfoBtn');
        if (!welcomeMessage) return;
        
        function setWelcomeVisible(visible) {
            welcomeMessage.style.display = visible ? 'block' : 'none';
            if (welcomeRefreshBtn) welcomeRefreshBtn.style.display = visible ? 'block' : 'none';
            if (vipInfoBtn) vipInfoBtn.style.display = visible ? 'block' : 'none';
        }
        
        const apiKey = getStoredTornApiKey();
        if (!apiKey || apiKey.length !== 16) {
            welcomeMessage.classList.remove('welcome-vip-pulse');
            setWelcomeVisible(false);
            // Clear cache for old API key
            if (welcomeMessageTimeout) {
                clearTimeout(welcomeMessageTimeout);
                welcomeMessageTimeout = null;
            }
            return;
        }
        
        // Debounce: wait 500ms after user stops typing
        if (welcomeMessageTimeout) {
            clearTimeout(welcomeMessageTimeout);
        }
        
        welcomeMessageTimeout = setTimeout(async () => {
            // Show loading state
            setWelcomeVisible(true);
            welcomeMessage.classList.remove('welcome-vip-pulse');
            welcomeMessage.innerHTML = '<span style="color: #888;">Loading...</span>';
            
            try {
                const userData = await getUserData(apiKey);
                if (userData && userData.name) {
                    applyNewsletterGating(playerHasNewsletterAccess(userData.playerId));
                    applyNewsletterRedirectsForCurrentHash();
                    // Set welcome message first
                    let welcomeHtml = `<span style="color: var(--accent-color);">Welcome, <strong>${userData.name}</strong>!</span>`;
                    
                    // Check VIP status (use cache for display, but still check for updates in background)
                    // First try cached data for fast display
                    let vipData = await getVipBalance(userData.playerId, true, { apiKey: apiKey });
                    
                    // If we have cached data, display it immediately
                    if (vipData) {
                        window.currentVipLevel = vipData.vipLevel ?? 0;
                        window.vipLevelKnown = true;
                        applyVipGating(vipData.vipLevel);
                        // Temporarily set welcome message so displayVipStatus can append to it
                        welcomeMessage.innerHTML = welcomeHtml;
                        displayVipStatus(vipData, userData.name);
                    } else {
                        window.currentVipLevel = 0;
                        window.vipLevelKnown = true;
                        applyVipGating(0);
                        // No VIP data, just show welcome.
                        welcomeMessage.innerHTML = welcomeHtml;
                    }
                    
                    // Always record login + refresh faction in Firestore (even when balance cache is still valid)
                    touchVipLogin(userData.playerId, apiKey).catch(function() {});
                    
                    // Then check for updates in background (this will update cache if needed)
                    // Only do full check if cache is expired or missing
                    const cacheExpiryKey = `vipBalanceExpiry_${userData.playerId}`;
                    const cacheExpiry = localStorage.getItem(cacheExpiryKey);
                    const now = Date.now();
                    
                    if (!cacheExpiry || now >= parseInt(cacheExpiry, 10)) {
                        // Cache expired or missing, do full check (or read-only VIP fetch for non-admin)
                        let updatedVipData = await checkAndUpdateVipStatus(apiKey, userData);
                        if (!updatedVipData) {
                            updatedVipData = await getVipBalance(userData.playerId, false, { apiKey: apiKey });
                        }
                        if (updatedVipData) {
                            window.currentVipLevel = updatedVipData.vipLevel ?? 0;
                            window.vipLevelKnown = true;
                            applyVipGating(updatedVipData.vipLevel);
                            // Update display with fresh VIP data (this will also add rate limit settings)
                            welcomeMessage.innerHTML = welcomeHtml;
                            displayVipStatus(updatedVipData, userData.name);
                        } else if (!vipData) {
                            // Still no VIP data after check, keep the welcome message visible.
                            welcomeMessage.innerHTML = welcomeHtml;
                            welcomeMessage.classList.add('welcome-vip-pulse');
                        }
                    }
                } else {
                    window.currentVipLevel = 0;
                    window.vipLevelKnown = true;
                    applyVipGating(0);
                    applyNewsletterGating(false);
                    setWelcomeVisible(false);
                }
                applyVipRedirectsForCurrentHash();
                applyNewsletterRedirectsForCurrentHash();
            } catch (error) {
                console.error('Error updating welcome message:', error);
                window.currentVipLevel = 0;
                window.vipLevelKnown = true;
                applyVipGating(0);
                applyNewsletterGating(false);
                setWelcomeVisible(false);
                applyVipRedirectsForCurrentHash();
                applyNewsletterRedirectsForCurrentHash();
            }
            applyVipRedirectsForCurrentHash();
            applyNewsletterRedirectsForCurrentHash();
        }, 500);
    }

    // Apply VIP gating on initial load (no key = locked)
    applyVipGating(0);
    applyNewsletterGating(false);
    
    const globalApiKeyInput = document.getElementById('globalApiKey');
    if (globalApiKeyInput) {
        // Load saved API key from localStorage (normalize to 16 alphanumeric)
        let savedApiKey = getStoredTornApiKey();
        if (savedApiKey) {
            setStoredTornApiKey(savedApiKey);
            globalApiKeyInput.value = savedApiKey;
            if (savedApiKey.length === 16) updateWelcomeMessage();
        }

        // Restrict to alphanumeric and max 16 chars; only trigger API/update when length === 16
        globalApiKeyInput.addEventListener('input', () => {
            let raw = globalApiKeyInput.value || '';
            const apiKeyValue = normalizeTornApiKey(raw);
            if (raw !== apiKeyValue) {
                globalApiKeyInput.value = apiKeyValue;
            }
            setStoredTornApiKey(apiKeyValue);
            const modalTornKeyInput = document.getElementById('apiSettingsTornKey');
            if (modalTornKeyInput) modalTornKeyInput.value = apiKeyValue;
            
            if (apiKeyValue.length === 16) {
                updateWelcomeMessage();
                const event = new CustomEvent('apiKeyUpdated', { detail: { apiKey: apiKeyValue } });
                window.dispatchEvent(event);
            } else {
                const welcomeMessage = document.getElementById('welcomeMessage');
                const welcomeRefreshBtn = document.getElementById('welcomeRefreshBtn');
                const vipInfoBtnEl = document.getElementById('vipInfoBtn');
                if (welcomeMessage) {
                    welcomeMessage.style.display = 'none';
                    welcomeMessage.classList.remove('welcome-vip-pulse');
                }
                if (welcomeRefreshBtn) welcomeRefreshBtn.style.display = 'none';
                if (vipInfoBtnEl) vipInfoBtnEl.style.display = 'none';
                applyNewsletterGating(false);
                applyNewsletterRedirectsForCurrentHash();
            }
        });
    }
    
    const vipInfoBtnNav = document.getElementById('vipInfoBtn');
    if (vipInfoBtnNav) {
        vipInfoBtnNav.addEventListener('click', function () {
            if (typeof window.openVipProgramInfoModal === 'function') window.openVipProgramInfoModal();
        });
    }

    function clearWelcomeRefreshCooldown(btn) {
        if (!btn) return;
        if (btn._welcomeRefreshCooldownTimer) {
            clearInterval(btn._welcomeRefreshCooldownTimer);
            btn._welcomeRefreshCooldownTimer = null;
        }
    }

    /** After a recheck finishes: show 5…1 on the button, then re-enable (clear visual “still working” vs cooldown). */
    function startWelcomeRefreshButtonCooldown(btn) {
        clearWelcomeRefreshCooldown(btn);
        let n = WELCOME_REFRESH_COOLDOWN_SEC;
        btn.textContent = String(n);
        btn.title = 'Recheck available in ' + n + 's';
        btn.disabled = true;
        btn._welcomeRefreshCooldownTimer = setInterval(function () {
            n -= 1;
            if (n <= 0) {
                clearWelcomeRefreshCooldown(btn);
                btn.textContent = '↻';
                btn.title = 'Recheck VIP status and new Xanax sent';
                btn.disabled = false;
            } else {
                btn.textContent = String(n);
                btn.title = 'Recheck available in ' + n + 's';
            }
        }, 1000);
    }

    // Welcome refresh button: recheck VIP + incoming Xanax; keep welcome panel as-is while working, then 5s numeric cooldown on the button
    const welcomeRefreshBtn = document.getElementById('welcomeRefreshBtn');
    if (welcomeRefreshBtn) {
        welcomeRefreshBtn.addEventListener('click', async function () {
            if (this.disabled) return;
            const apiKey = (localStorage.getItem('tornApiKey') || '').replace(/[^A-Za-z0-9]/g, '');
            if (!apiKey || apiKey.length !== 16) return;
            const welcomeMessage = document.getElementById('welcomeMessage');
            if (!welcomeMessage) return;
            const btnEl = this;
            clearWelcomeRefreshCooldown(btnEl);
            btnEl.disabled = true;
            btnEl.textContent = '↻';
            btnEl.title = 'Updating VIP status…';
            try {
                delete userCache[apiKey];
                const userData = await getUserData(apiKey);
                if (!userData || !userData.name) {
                    return;
                }
                clearVipCache(userData.playerId);
                try {
                    const syncRes = await firebase.functions().httpsCallable('syncVipIncomingXanaxNow')({ apiKey: apiKey });
                    const sd = syncRes && syncRes.data;
                    if (sd && sd.skipped && sd.reason === 'poll_not_registered') {
                        console.warn(
                            '[VIP] Incoming event sync skipped: use an admin API key, or open Admin → VIP → Register server Xanax poller.'
                        );
                    } else if (sd && sd.skipped && sd.retryAfterSec) {
                        console.warn('[VIP] Incoming event sync skipped (debounced), retry in ~' + sd.retryAfterSec + 's');
                    }
                } catch (syncErr) {
                    console.warn('[VIP] syncVipIncomingXanaxNow', syncErr && syncErr.message);
                }
                let updatedVipData = await checkAndUpdateVipStatus(apiKey, userData);
                if (!updatedVipData) {
                    updatedVipData = await getVipBalance(userData.playerId, false, { apiKey: apiKey });
                }
                const welcomeHtml = `<span style="color: var(--accent-color);">Welcome, <strong>${userData.name}</strong>!</span>`;
                welcomeMessage.innerHTML = welcomeHtml;
                applyNewsletterGating(playerHasNewsletterAccess(userData.playerId));
                if (updatedVipData) {
                    window.currentVipLevel = updatedVipData.vipLevel ?? 0;
                    window.vipLevelKnown = true;
                    applyVipGating(updatedVipData.vipLevel);
                    displayVipStatus(updatedVipData, userData.name);
                } else {
                    window.currentVipLevel = 0;
                    window.vipLevelKnown = true;
                    applyVipGating(0);
                    welcomeMessage.innerHTML = welcomeHtml;
                    welcomeMessage.classList.add('welcome-vip-pulse');
                }
                applyVipRedirectsForCurrentHash();
                applyNewsletterRedirectsForCurrentHash();
            } catch (e) {
                console.error('Welcome refresh failed:', e);
                welcomeMessage.innerHTML = '<span style="color: #c0392b;">Refresh failed. Try again.</span>';
                welcomeMessage.classList.remove('welcome-vip-pulse');
            } finally {
                startWelcomeRefreshButtonCooldown(btnEl);
            }
        });
    }

    // --- ROUTER & PAGE LOADING ---
    const loadPage = async (page) => {
        try {
            // Handle admin dashboard specially (no file fetch needed)
            if (page === 'admin-dashboard') {
                // Check if user is admin before loading dashboard
                if (!(await isAdmin())) {
                    appContent.innerHTML = `<div class="container"><h2>Access Denied</h2><p>You don't have permission to access this page.</p></div>`;
                    return;
                }
                await initAdminDashboard();
                console.log('[APP] Loaded admin dashboard');
                return;
            }
            
            const response = await fetch(page);
            if (!response.ok) throw new Error(`Page not found: ${page}`);
            appContent.innerHTML = await response.text();
            console.log('[APP] Loaded page:', page);

            // War Payout Calculator (SPA): hide "enter API key" immediately if key is already stored.
            // Full init runs after war-report.js loads; without this, a skipped init left the welcome banner visible.
            if (page.includes('war-report-2.0')) {
                const k = (localStorage.getItem('tornApiKey') || '').trim();
                if (k) {
                    const inst = document.getElementById('apiKeyInstructionMessage');
                    const err = document.getElementById('apiKeyErrorMessage');
                    if (inst) inst.style.display = 'none';
                    if (err) err.style.display = 'none';
                }
            }

            // After loading, initialize any scripts needed for that page
            if (page.includes('consumption-tracker')) {
                // Remove any previous script for this tool
                const oldScript = document.getElementById('consumption-tracker-script');
                if (oldScript) oldScript.remove();
                // Dynamically load the script
                const script = document.createElement('script');
                // Use relative path - try without cache-busting first to see if that's the issue
                script.src = './tools/consumption-tracker/consumption-tracker.js';
                script.id = 'consumption-tracker-script';
                script.onload = () => {
                    console.log('[APP] consumption-tracker/consumption-tracker.js loaded, calling initConsumptionTracker');
                    if (typeof initConsumptionTracker === 'function') {
                        initConsumptionTracker();
                    } else if (window.initConsumptionTracker) {
                        window.initConsumptionTracker();
                    }
                };
                script.onerror = (error) => {
                    console.error('[APP] Failed to load consumption-tracker.js:', error);
                    console.error('[APP] Attempted to load from:', script.src);
                };
                document.body.appendChild(script);
            } else if (page.includes('organised-crime-stats')) {
                // Remove any previous script for this tool
                const oldScript = document.getElementById('organised-crime-stats-script');
                if (oldScript) oldScript.remove();
                // Dynamically load the script
                const script = document.createElement('script');
                script.src =
                    'tools/organised-crime-stats/organised-crime-stats.js?v=' +
                    encodeURIComponent(window.APP_BUILD_VERSION || Date.now());
                script.id = 'organised-crime-stats-script';
                script.onload = () => {
                    console.log('[APP] organised-crime-stats/organised-crime-stats.js loaded, calling initOrganisedCrimeStats');
                    if (typeof initOrganisedCrimeStats === 'function') {
                        initOrganisedCrimeStats();
                    } else if (window.initOrganisedCrimeStats) {
                        window.initOrganisedCrimeStats();
                    }
                };
                document.head.appendChild(script);
            } else if (page.includes('pages/member-performance.html')) {
                const oldScript = document.getElementById('member-performance-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src =
                    './tools/member-performance-range/member-performance-range.js?v=' +
                    encodeURIComponent(window.APP_BUILD_VERSION || Date.now());
                script.id = 'member-performance-script';
                script.onload = () => {
                    console.log('[APP] member-performance-range.js loaded');
                    if (typeof initMemberPerformanceRange === 'function') {
                        initMemberPerformanceRange();
                    } else if (window.initMemberPerformanceRange) {
                        window.initMemberPerformanceRange();
                    }
                };
                script.onerror = (err) => {
                    console.error('[APP] Failed to load member-performance-range.js', err);
                };
                document.body.appendChild(script);
            } else if (page.includes('faction-battle-stats')) {
                initBattleStats();
            } else if (page.includes('war-chain-reporter')) {
                initWarChainReporter();
            } else if (page.includes('war-report-2.0')) {
                window.tabsInitialized = false;
                // Remove any previous script for this tool
                const oldScript = document.getElementById('war-report-2.0-script');
                if (oldScript) oldScript.remove();
                // Dynamically load the script (cache-bust so the file always re-executes on SPA re-entry)
                const script = document.createElement('script');
                script.src = `tools/war-report-2.0/war-report.js?v=${Date.now()}`;
                script.id = 'war-report-2.0-script';
                script.onload = () => {
                    console.log('[APP] war-report-2.0/war-report.js loaded, calling initWarReport2');
                    const run = window.initWarReport2;
                    if (typeof run === 'function') {
                        run();
                    } else {
                        console.error('[APP] initWarReport2 is still not available after script load!');
                    }
                };
                document.body.appendChild(script);
            } else if (page.includes('termed-war-calculator')) {
                // Remove any previous script for this tool
                const oldScript = document.getElementById('termed-war-calculator-script');
                if (oldScript) oldScript.remove();
                // Dynamically load the script
                const script = document.createElement('script');
                script.src = 'tools/termed-war-calculator/termed-war-calculator.js';
                script.id = 'termed-war-calculator-script';
                script.onload = () => {
                    console.log('[APP] termed-war-calculator/termed-war-calculator.js loaded, calling initTermedWarCalculator');
                    if (typeof initTermedWarCalculator === 'function') {
                        initTermedWarCalculator();
                    } else if (window.initTermedWarCalculator) {
                        window.initTermedWarCalculator();
                    } else {
                        console.error('[APP] initTermedWarCalculator is still not available after script load!');
                    }
                };
                document.head.appendChild(script);
            } else if (page.includes('war-dashboard')) {
                const buildV = (window.APP_BUILD_VERSION || '20261120b');
                const loadToolScript = (id, src) => new Promise((resolve) => {
                    if (document.getElementById(id)) {
                        resolve();
                        return;
                    }
                    const script = document.createElement('script');
                    script.id = id;
                    script.src = src + '?v=' + encodeURIComponent(buildV);
                    script.onload = () => resolve();
                    script.onerror = () => resolve();
                    document.head.appendChild(script);
                });
                let warDashboardStarted = false;
                const startWarDashboard = () => {
                    if (warDashboardStarted || typeof window.initWarDashboard !== 'function') return;
                    warDashboardStarted = true;
                    window.initWarDashboard();
                };
                loadToolScript('attack-grouping-logic-script', 'tools/war-dashboard/attack-grouping-logic.js')
                    .then(() => loadToolScript('attack-grouping-script', 'tools/war-dashboard/attack-grouping.js'))
                    .then(() => loadToolScript('chain-watch-script', 'tools/chain-watch/chain-watch.js'))
                    .then(() => {
                        if (typeof window.initWarDashboard === 'function') {
                            startWarDashboard();
                            return null;
                        }
                        return loadToolScript('war-dashboard-script', 'tools/war-dashboard/war-dashboard.js');
                    })
                    .then(() => startWarDashboard());
            } else if (page.includes('chain-watch')) {
                const oldScript = document.getElementById('chain-watch-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src = 'tools/chain-watch/chain-watch.js?v=' + encodeURIComponent(window.APP_BUILD_VERSION || '20260715b');
                script.id = 'chain-watch-script';
                script.onload = () => {
                    if (typeof initChainWatchPage === 'function') initChainWatchPage();
                    else if (window.initChainWatchPage) window.initChainWatchPage();
                };
                document.head.appendChild(script);
            } else if (page.includes('racing-tournaments')) {
                const oldScript = document.getElementById('racing-tournaments-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src =
                    'tools/racing-tournaments/racing-tournaments.js?v=' +
                    encodeURIComponent(window.APP_BUILD_VERSION || Date.now());
                script.id = 'racing-tournaments-script';
                script.onload = () => {
                    if (typeof window.initRacingTournaments === 'function') window.initRacingTournaments();
                };
                document.head.appendChild(script);
            } else if (page.includes('alliance-dashboard')) {
                const oldScript = document.getElementById('alliance-dashboard-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src =
                    'tools/alliance-dashboard/alliance-dashboard.js?v=' +
                    encodeURIComponent(window.APP_BUILD_VERSION || Date.now());
                script.id = 'alliance-dashboard-script';
                script.onload = () => {
                    if (typeof window.initAllianceDashboard === 'function') window.initAllianceDashboard();
                };
                document.head.appendChild(script);
            } else if (page.includes('vault-checker')) {
                const oldScript = document.getElementById('vault-checker-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src = 'tools/vault-checker/vault-checker.js';
                script.id = 'vault-checker-script';
                script.onload = () => {
                    if (typeof initVaultChecker === 'function') initVaultChecker();
                    else if (window.initVaultChecker) window.initVaultChecker();
                };
                document.head.appendChild(script);
            } else if (page.includes('recruitment')) {
                const oldScript = document.getElementById('recruitment-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src = 'tools/recruitment/recruitment.js?v=' + encodeURIComponent(window.APP_BUILD_VERSION || Date.now());
                script.id = 'recruitment-script';
                script.onload = () => {
                    if (typeof initRecruitment === 'function') initRecruitment();
                    else if (window.initRecruitment) window.initRecruitment();
                };
                document.head.appendChild(script);
            } else if (page.includes('newsletter') && !page.includes('newsletter-coming-soon')) {
                if (!window.hasNewsletterAccess) {
                    return;
                }
                const oldScript = document.getElementById('newsletter-script');
                if (oldScript) oldScript.remove();
                const script = document.createElement('script');
                script.src = 'tools/newsletter/newsletter.js?v=' + Date.now();
                script.id = 'newsletter-script';
                script.onload = () => {
                    if (typeof initNewsletter === 'function') initNewsletter();
                    else if (window.initNewsletter) window.initNewsletter();
                };
                script.onerror = () => {
                    console.error('[APP] Failed to load newsletter.js');
                };
                document.head.appendChild(script);
            } else if (page.includes('home.html')) {
                // Log home page visit
                if (window.logToolUsage) {
                    window.logToolUsage('home');
                }
            }
            // Re-apply VIP gating so nav and (if home) tool cards reflect current level
            applyVipGating(window.currentVipLevel ?? 0);
            applyNewsletterGating(window.hasNewsletterAccess === true);
        } catch (error) {
            console.error('Failed to load page:', error);
            appContent.innerHTML = `<div class="container"><h2>Error</h2><p>Failed to load page content. Please check the console for details.</p></div>`;
        }
    };

    function setNavActive() {
        const hash = (window.location.hash || '#').replace('#', '') || 'home';
        const pageName = hash.split('/')[0];
        document.querySelectorAll('#mainNav .nav-link').forEach((a) => {
            const href = (a.getAttribute('href') || '').replace('#', '');
            const isHome = href === '' || href === 'home';
            const active = (pageName === 'home' && isHome) || (pageName !== 'home' && href === pageName);
            a.classList.toggle('nav-link-active', !!active);
        });
    }

    const router = () => {
        setNavActive();
        const hash = window.location.hash.substring(1) || 'home';
        let pageName = `${hash.split('/')[0]}`;
        if (pageName === 'chain-watch') {
            const tail = hash.split('/').slice(1).filter(Boolean);
            window.location.hash = 'war-dashboard/chain-watch' + (tail.length ? '/' + tail.join('/') : '');
            return;
        }
        if (pageName === 'war-dashboard' && document.getElementById('war-dashboard-tool-container')) {
            if (typeof window.syncWarDashboardRoute === 'function') window.syncWarDashboardRoute();
            return;
        }
        if (pageName === 'member-performance-range') {
            window.location.replace(`${window.location.pathname}${window.location.search}#member-performance`);
            return;
        }

        // Handle admin dashboard specially (no HTML file needed)
        if (pageName === 'admin-dashboard') {
            loadPage('admin-dashboard');
            return;
        }

        // Recruitment requires VIP 3 — only redirect when we know they're below VIP 3 (so refresh on #recruitment stays)
        if (pageName === 'recruitment' && window.vipLevelKnown && (window.currentVipLevel ?? 0) < RECRUITMENT_VIP_REQUIRED) {
            window.location.hash = 'home';
            loadPage('pages/home.html');
            return;
        }

        if (
            pageName === 'member-performance' &&
            window.vipLevelKnown &&
            (window.currentVipLevel ?? 0) < MEMBER_PERFORMANCE_VIP_REQUIRED
        ) {
            window.location.hash = 'home';
            loadPage('pages/home.html');
            return;
        }

        if (pageName === 'newsletter' && !window.hasNewsletterAccess) {
            loadPage('pages/newsletter-coming-soon.html');
            return;
        }

        const pagePath = `pages/${pageName}.html`;
        loadPage(pagePath);
    };

    window.addEventListener('hashchange', router);
    router(); // Initial load
    
    // Check and add admin menu if user is admin
    checkAndAddAdminMenu();
    
    // Add event listener to API key input for automatic admin menu detection
    const apiKeyInput = document.getElementById('globalApiKey');
    if (apiKeyInput) {
        let adminCheckTimeout;
        
        apiKeyInput.addEventListener('input', () => {
            if (adminCheckTimeout) clearTimeout(adminCheckTimeout);
            const key = (apiKeyInput.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
            if (key.length !== 16) return;
            adminCheckTimeout = setTimeout(() => {
                checkAndAddAdminMenu();
            }, 500);
        });
    }

    // --- EVENT DELEGATION ---
    // Prevent navigation when clicking VIP-locked or coming-soon links (tooltip still shows via title)
    document.addEventListener('click', (event) => {
        const locked = event.target.closest('a.vip-locked, a.coming-soon-locked');
        if (locked) {
            event.preventDefault();
            return;
        }
        const target = event.target;
        if (target) {
            // Only handle fetchData for consumption tracker page, not war-report-2.0
            if (target.id === 'fetchData' && !window.location.pathname.includes('war-report-2.0') && !window.location.hash.includes('consumption-tracker')) {
                handleConsumptionFetchOld();
            } else if (target.id === 'fetchFactionStats') {
                handleBattleStatsFetch();
            } else if (target.id === 'fetchWarReports') {
                handleWarReportFetch();
            } else if (target.id === 'exportCSV') {
                const h = (window.location.hash || '').replace(/^#/, '').split('/')[0];
                if (h === 'consumption-tracker' && typeof window.exportPlayersToCSV === 'function') {
                    window.exportPlayersToCSV();
                } else if (h === 'consumption-tracker' && typeof window.exportConsumptionToCSV === 'function') {
                    window.exportConsumptionToCSV();
                } else if (h === 'war-report-2.0' || h === 'war-report') {
                    /* War Report wires its own export; skip legacy exportToCSV */
                } else {
                    exportToCSV();
                }
            } else if (target.classList.contains('column-toggle')) {
                toggleColumnVisibility();
            }
        }
    });

    // --- BATTLE STATS TOOL ---
    /**
     * Enemy faction in your ongoing ranked war, else the next upcoming war (aligned with War Dashboard / War Payout ranked wars).
     * @returns {Promise<{ enemyFactionId: string, enemyName: string, kind: 'ongoing'|'upcoming' }|null>}
     */
    async function getCurrentWarEnemyFactionForBattleStats(apiKey, ourFactionId) {
        const ourId = String(ourFactionId == null ? '' : ourFactionId).trim();
        const key = (apiKey || '').trim();
        if (!ourId || !key) return null;
        const url = `https://api.torn.com/v2/faction/${encodeURIComponent(ourId)}/rankedwars?key=${encodeURIComponent(key)}`;
        const tornUrl = typeof window.getTornApiFetchUrl === 'function' ? window.getTornApiFetchUrl(url) : url;
        const response = await fetch(tornUrl);
        const data = await response.json();
        if (data.error) {
            const msg = typeof data.error === 'string' ? data.error : data.error?.error || 'API error';
            throw new Error(msg);
        }
        const raw = data.rankedwars || [];
        const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : [];
        const now = Math.floor(Date.now() / 1000);

        const ongoing = list.find((w) => w.start <= now && (!w.end || w.end >= now));
        if (ongoing && ongoing.factions && ongoing.factions.length >= 2) {
            const enemy = ongoing.factions.find((f) => String(f.id) !== ourId);
            if (enemy) {
                return {
                    enemyFactionId: String(enemy.id),
                    enemyName: enemy.name || `Faction ${enemy.id}`,
                    kind: 'ongoing'
                };
            }
        }

        const upcomingCandidates = list.filter((w) => w.start > now && w.factions && w.factions.length >= 2);
        upcomingCandidates.sort((a, b) => a.start - b.start);
        const upcoming = upcomingCandidates[0];
        if (upcoming) {
            const enemy = upcoming.factions.find((f) => String(f.id) !== ourId);
            if (enemy) {
                return {
                    enemyFactionId: String(enemy.id),
                    enemyName: enemy.name || `Faction ${enemy.id}`,
                    kind: 'upcoming'
                };
            }
        }
        return null;
    }

    /** Prefetched current ranked-war enemy; skips a second rankedwars API call when pressing "Current war". */
    let battleStatsCurrentWarCache = null;

    const BATTLE_STATS_CURRENT_WAR_BTN_DEFAULT_TITLE =
        'Uses your faction from the API key: fills the enemy faction ID for your ongoing ranked war, or the next upcoming war if none is live (same idea as War Payout ranked war list).';

    /** One getUserData + optional rankedwars: updates My Faction + Current war labels (call on load and after My Faction). */
    async function syncBattleStatsFactionButtons(apiKey) {
        const myFactionBtn = document.getElementById('myFactionBtn');
        const currentWarBtn = document.getElementById('currentWarFactionBtn');
        if (!apiKey || (!myFactionBtn && !currentWarBtn)) return;
        let ud;
        try {
            ud = await getUserData(apiKey);
        } catch (e) {
            console.warn('Battle stats: getUserData (faction buttons)', e);
            return;
        }
        if (myFactionBtn && ud && ud.factionId != null && ud.factionId !== '') {
            myFactionBtn.textContent = ud.factionName ? `My Faction [${ud.factionName}]` : 'My Faction';
        }
        battleStatsCurrentWarCache = null;
        if (!currentWarBtn || !ud || ud.factionId == null || ud.factionId === '') return;
        try {
            const info = await getCurrentWarEnemyFactionForBattleStats(apiKey, ud.factionId);
            if (!info) {
                currentWarBtn.textContent = 'Current war';
                currentWarBtn.setAttribute('title', BATTLE_STATS_CURRENT_WAR_BTN_DEFAULT_TITLE);
                return;
            }
            battleStatsCurrentWarCache = info;
            currentWarBtn.textContent = `Current war [${info.enemyName}]`;
            const kindWord = info.kind === 'ongoing' ? 'Ongoing ranked war' : 'Next ranked war';
            currentWarBtn.setAttribute(
                'title',
                `${kindWord} vs ${info.enemyName} (faction ID ${info.enemyFactionId}).`
            );
        } catch (e) {
            console.warn('Battle stats: current war prefetch', e);
            currentWarBtn.textContent = 'Current war';
            currentWarBtn.setAttribute('title', BATTLE_STATS_CURRENT_WAR_BTN_DEFAULT_TITLE);
        }
    }

    function updateBattleStatsApiSettingsSummary() {
        const summary = document.getElementById('battleStatsApiSettingsSummary');
        if (!summary) return;
        const hasTornStats = typeof window.getApiSettingsTornStatsApiKey === 'function' && !!window.getApiSettingsTornStatsApiKey();
        summary.textContent = hasTornStats ? ' TornStats key saved locally.' : ' TornStats key not set.';
    }

    function initBattleStats() {
        // Log tool usage
        if (window.logToolUsage) {
            window.logToolUsage('faction-battle-stats');
        }

        const fetchBtn = document.getElementById('fetchBattleStatsBtn');
        if (fetchBtn) {
            fetchBtn.addEventListener('click', handleBattleStatsFetch);
        }
        updateBattleStatsApiSettingsSummary();

        const myFactionBtn = document.getElementById('myFactionBtn');
        const factionIdInput = document.getElementById('factionId');
        if (myFactionBtn && factionIdInput) {
            myFactionBtn.addEventListener('click', async () => {
                const apiKey = localStorage.getItem('tornApiKey');
                if (!apiKey) {
                    alert('Please enter your API key in the sidebar first.');
                    return;
                }
                const userData = await getUserData(apiKey);
                if (!userData || userData.factionId == null || userData.factionId === '') {
                    alert('Could not load your faction (you may not be in a faction).');
                    return;
                }
                factionIdInput.value = String(userData.factionId).trim();
                const label = userData.factionName ? `My Faction [${userData.factionName}]` : 'My Faction';
                myFactionBtn.textContent = label;
                handleBattleStatsFetch();
                void syncBattleStatsFactionButtons(apiKey);
            });
            const apiKey = localStorage.getItem('tornApiKey');
            if (apiKey) {
                void syncBattleStatsFactionButtons(apiKey);
            }
        }

        const currentWarFactionBtn = document.getElementById('currentWarFactionBtn');
        if (currentWarFactionBtn && factionIdInput) {
            currentWarFactionBtn.addEventListener('click', async () => {
                const apiKey = localStorage.getItem('tornApiKey');
                if (!apiKey) {
                    alert('Please enter your API key in the sidebar first.');
                    return;
                }
                if (battleStatsCurrentWarCache) {
                    const info = battleStatsCurrentWarCache;
                    factionIdInput.value = info.enemyFactionId;
                    const kindWord = info.kind === 'ongoing' ? 'Ongoing ranked war' : 'Next ranked war';
                    currentWarFactionBtn.setAttribute(
                        'title',
                        `${kindWord} vs ${info.enemyName} (faction ID ${info.enemyFactionId}).`
                    );
                    currentWarFactionBtn.textContent = `Current war [${info.enemyName}]`;
                    handleBattleStatsFetch();
                    return;
                }
                const prevTitle = currentWarFactionBtn.getAttribute('title') || BATTLE_STATS_CURRENT_WAR_BTN_DEFAULT_TITLE;
                const prevText = currentWarFactionBtn.textContent;
                currentWarFactionBtn.disabled = true;
                currentWarFactionBtn.textContent = '…';
                try {
                    const userData = await getUserData(apiKey);
                    if (!userData || userData.factionId == null || userData.factionId === '') {
                        alert('Could not load your faction (you may not be in a faction).');
                        return;
                    }
                    const info = await getCurrentWarEnemyFactionForBattleStats(apiKey, userData.factionId);
                    if (!info) {
                        alert('No ongoing or upcoming ranked war found for your faction.');
                        return;
                    }
                    battleStatsCurrentWarCache = info;
                    factionIdInput.value = info.enemyFactionId;
                    const kindWord = info.kind === 'ongoing' ? 'Ongoing ranked war' : 'Next ranked war';
                    currentWarFactionBtn.setAttribute(
                        'title',
                        `${kindWord} vs ${info.enemyName} (faction ID ${info.enemyFactionId}).`
                    );
                    currentWarFactionBtn.textContent = `Current war [${info.enemyName}]`;
                    handleBattleStatsFetch();
                } catch (e) {
                    alert(e && e.message ? e.message : String(e));
                    currentWarFactionBtn.setAttribute('title', prevTitle);
                } finally {
                    currentWarFactionBtn.disabled = false;
                    if (currentWarFactionBtn.textContent === '…') {
                        currentWarFactionBtn.textContent = prevText;
                    }
                }
            });
        }
    }

    const calculateStat = (myTotalStats, fairFightScore) => {
        if (fairFightScore < 1 || !myTotalStats) return 0;
        const base = Math.sqrt(myTotalStats) * ((fairFightScore - 1) / (8 / 3));
        return Math.round(Math.pow(base, 2));
    };

    // Faction Battle Stats: main + TornStats spy caches use IndexedDB (localStorage quota is often exhausted by other tools on the same origin).
    const BATTLE_STATS_IDB_NAME = 'JimidyFactionToolsBattleStats';
    const BATTLE_STATS_IDB_VERSION = 1;
    const BATTLE_STATS_IDB_STORE_MAIN = 'battleStatsMain';
    const BATTLE_STATS_IDB_STORE_SPY = 'battleStatsTornSpy';
    let battleStatsIdbOpenPromise = null;
    function openBattleStatsIdb() {
        if (battleStatsIdbOpenPromise) return battleStatsIdbOpenPromise;
        if (typeof indexedDB === 'undefined') {
            battleStatsIdbOpenPromise = Promise.reject(new Error('indexedDB unavailable'));
            return battleStatsIdbOpenPromise;
        }
        battleStatsIdbOpenPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(BATTLE_STATS_IDB_NAME, BATTLE_STATS_IDB_VERSION);
            req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
            req.onupgradeneeded = (ev) => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains(BATTLE_STATS_IDB_STORE_MAIN)) {
                    db.createObjectStore(BATTLE_STATS_IDB_STORE_MAIN);
                }
                if (!db.objectStoreNames.contains(BATTLE_STATS_IDB_STORE_SPY)) {
                    db.createObjectStore(BATTLE_STATS_IDB_STORE_SPY);
                }
            };
            req.onsuccess = () => resolve(req.result);
        });
        return battleStatsIdbOpenPromise;
    }
    async function battleStatsIdbGet(storeName, key) {
        const db = await openBattleStatsIdb();
        return new Promise((resolve, reject) => {
            try {
                const tx = db.transaction(storeName, 'readonly');
                const r = tx.objectStore(storeName).get(key);
                r.onerror = () => reject(r.error);
                r.onsuccess = () => resolve(r.result);
            } catch (e) {
                reject(e);
            }
        });
    }
    async function battleStatsIdbPut(storeName, key, value) {
        const db = await openBattleStatsIdb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            try {
                tx.objectStore(storeName).put(value, key);
            } catch (e) {
                reject(e);
            }
        });
    }

    // Legacy localStorage key (migration / cleanup only)
    const BATTLE_STATS_MAIN_PREFIX = 'battle_stats_main_';
    const BATTLE_STATS_ACTIVITY_PAST_PREFIX = 'battle_stats_activity_past_';
    const BATTLE_STATS_ACTIVITY_NOW_PREFIX = 'battle_stats_activity_now_';
    const BATTLE_STATS_MAIN_TTL_MS = 24 * 60 * 60 * 1000;       // 1 day
    const BATTLE_STATS_TORNSTATS_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days
    const BATTLE_STATS_TORNSTATS_KEY_STORAGE = API_SETTINGS_STORAGE_KEYS.tornStatsApiKey;
    /** Legacy: one JSON blob for all players — blows localStorage quota; removed opportunistically. */
    const BATTLE_STATS_TORNSTATS_SPY_LEGACY_BLOB_KEY = 'battle_stats_tornstats_spy_cache_v2';
    /** Legacy localStorage per-player keys (removed after IDB write to free quota). */
    const BATTLE_STATS_TORNSTATS_SPY_ENTRY_PREFIX = 'battle_ts_spy3_';
    /** How long we keep a TornStats spy *payload* to skip repeat API calls. Spy *freshness* in the UI is still `isBattleStatsTornStatsSpyFresh`. */
    const BATTLE_STATS_TORNSTATS_SPY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7d — avoid re-hitting TornStats on every import session
    /** Past + “today” timeplayed snapshot blobs: max age in localStorage (both use the same cap). */
    const BATTLE_STATS_ACTIVITY_MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
    const BATTLE_STATS_ACTIVITY_PAST_TTL_MS = BATTLE_STATS_ACTIVITY_MAX_TTL_MS;
    const BATTLE_STATS_ACTIVITY_NOW_TTL_MS = BATTLE_STATS_ACTIVITY_MAX_TTL_MS;
    /** Extra passes after the main timeplayed batch: re-fetch only snapshots still missing (errors / parse fails / rate limits). One pass is enough for most flakiness; avoids a third full-looking sweep. */
    const BATTLE_STATS_ACTIVITY_EXTRA_RETRY_ROUNDS = 1;
    const BATTLE_STATS_ACTIVITY_RETRY_BASE_DELAY_MS = 2000;

    function normalizeBattleStatsFactionId(factionID) {
        return String(factionID == null ? '' : factionID).trim();
    }

    async function getBattleStatsMainCache(factionID) {
        const fid = normalizeBattleStatsFactionId(factionID);
        if (!fid) return null;
        try {
            const obj = await battleStatsIdbGet(BATTLE_STATS_IDB_STORE_MAIN, fid);
            if (obj && typeof obj === 'object' && obj.cachedAt && (Date.now() - obj.cachedAt) <= BATTLE_STATS_MAIN_TTL_MS) {
                return obj;
            }
        } catch (e) {
            console.warn('[Battle Stats] IndexedDB main cache read failed', fid, e && e.message);
        }
        try {
            const raw = localStorage.getItem(BATTLE_STATS_MAIN_PREFIX + fid);
            if (!raw) return null;
            const obj = JSON.parse(raw);
            if (!obj.cachedAt || (Date.now() - obj.cachedAt) > BATTLE_STATS_MAIN_TTL_MS) return null;
            return obj;
        } catch (e) {
            return null;
        }
    }

    /** Persist only roster fields needed for `buildBattleStatsMembersObject` / account start (full v2 rows are huge). */
    function slimBattleStatsMemberApiRowForCache(member) {
        if (!member || typeof member !== 'object') return member;
        const la = member.last_action || {};
        return {
            id: member.id,
            name: member.name,
            level: member.level,
            last_action: {
                relative: la.relative,
                timestamp: la.timestamp,
                status: la.status
            },
            signed_up: member.signed_up,
            sign_up: member.sign_up,
            user_joined: member.user_joined,
            signedUp: member.signedUp,
            signUp: member.signUp,
            userJoined: member.userJoined,
            signup: member.signup,
            age: member.age,
            basic: member.basic,
            life: member.life
        };
    }

    /** Strip bulky fields before localStorage — FF raw rows, full tornData, duplicate membersObject, fat member rows. */
    function getBattleStatsMainCachePersistPayload(data) {
        if (!data || typeof data !== 'object') return data;
        const { ffData: _ffd, membersObject: _mo, tornData, membersArray, ...rest } = data;
        const slimMembers = Array.isArray(membersArray)
            ? membersArray.map((m) => slimBattleStatsMemberApiRowForCache(m))
            : membersArray;
        let slimTorn = tornData;
        if (tornData && typeof tornData === 'object') {
            slimTorn = {
                userStats: {
                    personalstats: {
                        totalstats: tornData.userStats?.personalstats?.totalstats
                    }
                }
            };
        }
        return {
            ...rest,
            membersArray: slimMembers,
            tornData: slimTorn
        };
    }

    async function setBattleStatsMainCache(factionID, data) {
        const fid = normalizeBattleStatsFactionId(factionID);
        if (!fid) return;
        const persist = getBattleStatsMainCachePersistPayload(data);
        const payload = { cachedAt: Date.now(), ...persist };
        try {
            await battleStatsIdbPut(BATTLE_STATS_IDB_STORE_MAIN, fid, payload);
            try {
                localStorage.removeItem(BATTLE_STATS_MAIN_PREFIX + fid);
            } catch (e) { /* ignore */ }
        } catch (e) {
            console.warn('[Battle Stats] IndexedDB main cache persist failed; trying localStorage fallback.', fid, e && e.message);
            try {
                localStorage.setItem(BATTLE_STATS_MAIN_PREFIX + fid, JSON.stringify(payload));
            } catch (e2) {
                console.warn('[Battle Stats] main cache fallback localStorage also failed', fid, e2 && e2.name);
            }
        }
    }

    /** Only treat as cache hit when timeplayed is a real number (null/string/undefined = miss). */
    function coerceCachedTimeplayedValue(raw) {
        if (typeof raw === 'number' && !isNaN(raw)) return raw;
        if (typeof raw === 'string' && raw.trim() !== '') {
            const n = parseInt(raw.trim(), 10);
            if (!isNaN(n)) return n;
        }
        return null;
    }

    /** Numeric FF Scouter / bs_estimate for sorting and comparison graph (NaN if missing). */
    function getEstimatedBattleStatNumber(estimates, memberID) {
        if (!estimates || memberID == null || memberID === '') return NaN;
        const id = String(memberID);
        const raw = estimates[id] ?? estimates[Number(id)];
        if (raw == null || raw === '' || raw === 'N/A') return NaN;
        if (typeof raw === 'number' && !isNaN(raw)) return raw;
        const n = parseFloat(String(raw).replace(/,/g, ''));
        return typeof n === 'number' && !isNaN(n) ? n : NaN;
    }

    function parseBattleStatsTornStatsTimestamp(value) {
        const n = Number(value);
        if (Number.isFinite(n) && n > 0) return Math.floor(n);
        return null;
    }

    function parseBattleStatsTornStatsNumber(value) {
        const normalized = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
        const n = Number(normalized);
        if (!Number.isFinite(n)) return null;
        if (n < 0) return null;
        return Math.round(n);
    }

    function extractBattleStatsTornStatsSpy(entry) {
        if (!entry || typeof entry !== 'object') return null;
        const compareObj = entry.compare && typeof entry.compare === 'object' ? entry.compare : null;
        const compareSpy = entry.compare && entry.compare.spy && typeof entry.compare.spy === 'object'
            ? entry.compare.spy
            : null;
        const spyObj = compareSpy || (entry.spy && typeof entry.spy === 'object' ? entry.spy : entry);
        const strength = parseBattleStatsTornStatsNumber(spyObj.strength ?? entry.strength);
        const defense = parseBattleStatsTornStatsNumber(spyObj.defense ?? entry.defense);
        const speed = parseBattleStatsTornStatsNumber(spyObj.speed ?? entry.speed);
        const dexterity = parseBattleStatsTornStatsNumber(spyObj.dexterity ?? entry.dexterity);
        let total = parseBattleStatsTornStatsNumber(spyObj.total ?? entry.total);
        if (total == null && strength != null && defense != null && speed != null && dexterity != null) {
            total = strength + defense + speed + dexterity;
        }
        const timestamp = parseBattleStatsTornStatsTimestamp(
            spyObj.timestamp ??
            compareObj?.timestamp ??
            entry.timestamp ??
            entry.personalstats?.timestamp
        );
        if (
            strength == null &&
            defense == null &&
            speed == null &&
            dexterity == null &&
            total == null
        ) {
            return null;
        }
        return { strength, defense, speed, dexterity, total, timestamp };
    }

    function isBattleStatsTornStatsSpyFresh(spy, nowUnix) {
        if (!spy || spy.timestamp == null) return false;
        const now = Number.isFinite(nowUnix) ? nowUnix : Math.floor(Date.now() / 1000);
        if (spy.timestamp > now) return false;
        return (now - spy.timestamp) <= BATTLE_STATS_TORNSTATS_MAX_AGE_SEC;
    }

    function getBattleStatsEffectiveEstimate(rawEstimatedStat, tornStatsSpy, nowUnix) {
        if (tornStatsSpy && isBattleStatsTornStatsSpyFresh(tornStatsSpy, nowUnix) && tornStatsSpy.total != null) {
            return tornStatsSpy.total;
        }
        return rawEstimatedStat;
    }

    /** Fresh TornStats spy fields only. Missing stats stay null so empty columns can be omitted. */
    function battleStatsFreshBreakdownFields(spy, nowUnix) {
        const fresh = !!(spy && isBattleStatsTornStatsSpyFresh(spy, nowUnix));
        return {
            strength: fresh && spy.strength != null ? spy.strength : null,
            defense: fresh && spy.defense != null ? spy.defense : null,
            speed: fresh && spy.speed != null ? spy.speed : null,
            dexterity: fresh && spy.dexterity != null ? spy.dexterity : null
        };
    }

    function battleStatsSpyMapHasFreshBreakdown(spyMap, nowUnix) {
        if (!spyMap || typeof spyMap !== 'object') return false;
        const now = Number.isFinite(Number(nowUnix)) ? Number(nowUnix) : Math.floor(Date.now() / 1000);
        return Object.keys(spyMap).some((id) => {
            const fields = battleStatsFreshBreakdownFields(spyMap[id], now);
            return fields.strength != null || fields.defense != null || fields.speed != null || fields.dexterity != null;
        });
    }

    const BATTLE_STATS_BREAKDOWN_CSV_COLUMNS = [
        { key: 'strength', header: 'Strength' },
        { key: 'defense', header: 'Defence' },
        { key: 'speed', header: 'Speed' },
        { key: 'dexterity', header: 'Dexterity' }
    ];

    function battleStatsCsvColumnsWithData(rows, columns) {
        return columns.filter((col) => rows.some((row) => row[col.key] != null));
    }

    function battleStatsEscapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function showBattleStatsStyledModal(title, lines) {
        const overlay = document.createElement('div');
        overlay.className = 'app-modal-overlay';
        const bodyLines = Array.isArray(lines) ? lines : [String(lines || '')];
        overlay.innerHTML =
            '<div class="app-modal" role="dialog" aria-modal="true" style="max-width: 520px;" aria-labelledby="battle-stats-modal-title">' +
            '<div class="app-modal-header">' +
            `<h2 id="battle-stats-modal-title">${battleStatsEscapeHtml(String(title || 'Message'))}</h2>` +
            '<button type="button" class="app-modal-close" id="battle-stats-modal-close" aria-label="Close">×</button>' +
            '</div>' +
            '<div class="app-modal-body">' +
            bodyLines.map((line) => {
                const html = line && typeof line === 'object' && typeof line.html === 'string'
                    ? line.html
                    : battleStatsEscapeHtml(String(line || ''));
                return `<p style="margin: 0 0 10px 0; color: #ddd;">${html}</p>`;
            }).join('') +
            '<div class="app-modal-actions">' +
            '<button type="button" id="battle-stats-modal-ok" class="fetch-button">OK</button>' +
            '</div>' +
            '</div>' +
            '</div>';
        document.body.appendChild(overlay);
        const close = () => {
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
            document.removeEventListener('keydown', onEsc, true);
        };
        const onEsc = (e) => {
            if (e.key === 'Escape') close();
        };
        document.addEventListener('keydown', onEsc, true);
        overlay.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('.api-settings-open-link')) {
                close();
                return;
            }
            if (e.target === overlay) close();
        });
        overlay.querySelector('#battle-stats-modal-close')?.addEventListener('click', close);
        overlay.querySelector('#battle-stats-modal-ok')?.addEventListener('click', close);
    }

    /** Faction battle scout table (has stat breakdown columns) — not activity-only or comparison tables. */
    function getBattleStatsFactionScoutMembersTable() {
        const root = document.getElementById('battle-stats-results');
        if (!root) return null;
        const strengthTh = root.querySelector('thead th[data-column="strength"]');
        if (strengthTh) return strengthTh.closest('table');
        return root.querySelector('table#membersTable') || root.querySelector('table');
    }

    function setBattleStatsTornStatsColumnsVisible(show) {
        const visible = !!show;
        const table = getBattleStatsFactionScoutMembersTable();
        if (!table) return;
        const cols = ['strength', 'defense', 'speed', 'dexterity'];
        cols.forEach((col) => {
            table.querySelectorAll(`th[data-column="${col}"], td[data-column="${col}"]`).forEach((el) => {
                el.style.display = visible ? 'table-cell' : 'none';
            });
        });
    }

    function setBattleStatsEstimateHeaderLabel(useTotal) {
        const table = getBattleStatsFactionScoutMembersTable();
        if (!table) return;
        const th = table.querySelector('th[data-column="stats"]');
        if (!th) return;
        const sortIndicator = th.querySelector('.sort-indicator');
        const indicatorText = sortIndicator ? sortIndicator.textContent : '';
        th.innerHTML = `${useTotal ? 'Total Stats' : 'Estimated Stats'} <span class="sort-indicator">${indicatorText}</span>`;
    }

    function refreshBattleStatsTableWithTornStats(tornStatsSpyByPlayer, battleStatsEstimates) {
        const table = getBattleStatsFactionScoutMembersTable();
        if (!table) return;
        const nowUnix = Math.floor(Date.now() / 1000);
        const rows = table.querySelectorAll('tbody tr');
        rows.forEach((row) => {
            const memberCell = row.querySelector('td[data-column="member"] a[href*="XID="]');
            if (!memberCell) return;
            const href = memberCell.getAttribute('href') || '';
            const m = href.match(/XID=(\d+)/i);
            if (!m) return;
            const id = String(m[1]);
            const spy = tornStatsSpyByPlayer && typeof tornStatsSpyByPlayer === 'object' ? tornStatsSpyByPlayer[id] : null;
            const fresh = spy && isBattleStatsTornStatsSpyFresh(spy, nowUnix);
            const effectiveEstimate = getBattleStatsEffectiveEstimate(
                battleStatsEstimates?.[id] ?? 'N/A',
                spy,
                nowUnix
            );

            const setCell = (col, text, value) => {
                const cell = row.querySelector(`td[data-column="${col}"]`);
                if (!cell) return;
                cell.textContent = text;
                if (value != null) cell.setAttribute('data-value', String(value));
            };

            setCell(
                'stats',
                effectiveEstimate !== 'N/A' ? Number(effectiveEstimate).toLocaleString() : 'N/A',
                effectiveEstimate !== 'N/A' ? Number(effectiveEstimate) : -1
            );
            setCell('strength', fresh && spy?.strength != null ? Number(spy.strength).toLocaleString() : '—', fresh && spy?.strength != null ? spy.strength : -1);
            setCell('defense', fresh && spy?.defense != null ? Number(spy.defense).toLocaleString() : '—', fresh && spy?.defense != null ? spy.defense : -1);
            setCell('speed', fresh && spy?.speed != null ? Number(spy.speed).toLocaleString() : '—', fresh && spy?.speed != null ? spy.speed : -1);
            setCell('dexterity', fresh && spy?.dexterity != null ? Number(spy.dexterity).toLocaleString() : '—', fresh && spy?.dexterity != null ? spy.dexterity : -1);
        });
        const imported = Object.keys(tornStatsSpyByPlayer || {}).length > 0;
        setBattleStatsTornStatsColumnsVisible(battleStatsSpyMapHasFreshBreakdown(tornStatsSpyByPlayer));
        setBattleStatsEstimateHeaderLabel(imported);
    }

    function hasActivityTimeplayedSnapshot(store, playerId, timestamp) {
        if (!store || timestamp == null || isNaN(Number(timestamp))) return false;
        const id = String(playerId);
        const v = store[id]?.[timestamp];
        return typeof v === 'number' && !isNaN(v);
    }

    function getBattleStatsActivityCache(keyPrefix, keySuffix, ttlMs) {
        try {
            const raw = localStorage.getItem(keyPrefix + keySuffix);
            if (!raw) return null;
            const obj = JSON.parse(raw);
            if (!obj.cachedAt || (Date.now() - obj.cachedAt) > ttlMs) return null;
            return obj.data || null;
        } catch (e) { return null; }
    }
    function setBattleStatsActivityCache(keyPrefix, keySuffix, data) {
        try {
            localStorage.setItem(keyPrefix + keySuffix, JSON.stringify({ cachedAt: Date.now(), data }));
        } catch (e) {
            console.warn('Activity cache write failed (quota or private mode?):', keyPrefix + keySuffix, e);
        }
    }

    /** Merge new snapshot map into existing TTL cache entry so partial writes don’t wipe data. */
    function mergeBattleStatsActivityCache(keyPrefix, keySuffix, ttlMs, newData) {
        if (!newData || typeof newData !== 'object') return;
        const prev = getBattleStatsActivityCache(keyPrefix, keySuffix, ttlMs);
        const merged = Object.assign({}, prev || {}, newData);
        setBattleStatsActivityCache(keyPrefix, keySuffix, merged);
    }

    /** Parse Torn v2 personalstats (timeplayed) — only return a number when the API clearly returned one. */
    function extractTimeplayedFromPersonalstatsResponse(data) {
        if (!data || data.personalstats == null) return null;
        const ps = data.personalstats;
        if (Array.isArray(ps) && ps.length > 0) {
            const item = ps[0];
            if (item && typeof item.value === 'number' && !isNaN(item.value)) return item.value;
            if (item && typeof item.value === 'string' && item.value !== '') {
                const n = parseInt(item.value, 10);
                return !isNaN(n) ? n : null;
            }
        }
        if (typeof ps === 'object' && !Array.isArray(ps) && ps.timeplayed != null) {
            const v = ps.timeplayed;
            if (typeof v === 'number' && !isNaN(v)) return v;
            if (typeof v === 'string' && v !== '') {
                const n = parseInt(v, 10);
                return !isNaN(n) ? n : null;
            }
        }
        return null;
    }

    /** Activity hours for a member: number (incl. 0) or null if unknown / incomplete fetch. */
    function getActivityHoursForMember(activityHoursMap, memberID) {
        if (memberID == null || memberID === '') return null;
        const idStr = String(memberID);
        const idNum = parseInt(memberID, 10);
        let raw = activityHoursMap[memberID];
        if (raw === undefined) raw = activityHoursMap[idStr];
        if (raw === undefined && !isNaN(idNum)) raw = activityHoursMap[idNum];
        if (raw === undefined || raw === null) return null;
        if (typeof raw === 'number' && !isNaN(raw)) return raw;
        return null;
    }

    function activityHoursSortValue(hours) {
        if (hours == null || typeof hours !== 'number' || isNaN(hours)) return -Infinity;
        return hours;
    }

    /**
     * Best-effort Unix time when the player started on Torn (faction /members payload).
     * Uses signed_up-style fields if present, else `age` in days (Torn often includes this).
     * Do not use faction-join `joined` — that is not account age.
     */
    function getMemberAccountStartTimestamp(member) {
        if (!member || typeof member !== 'object') return null;
        const tryUnix = (val) => {
            if (val == null || val === '') return null;
            const n = typeof val === 'number' ? val : parseInt(String(val).replace(/[^\d]/g, ''), 10);
            if (!isNaN(n) && n > 1e9 && n < 2e10) return Math.floor(n);
            return null;
        };
        const raw = member.signed_up ?? member.sign_up ?? member.user_joined
            ?? member.signedUp ?? member.signUp ?? member.userJoined
            ?? member.signup;
        const fromRaw = tryUnix(raw);
        if (fromRaw != null) return fromRaw;
        const basic = member.basic;
        if (basic && typeof basic === 'object') {
            const b = tryUnix(basic.signed_up ?? basic.sign_up ?? basic.user_joined ?? basic.signup);
            if (b != null) return b;
        }
        const life = member.life;
        if (life && typeof life === 'object') {
            const l = tryUnix(life.created ?? life.created_at ?? life.started);
            if (l != null) return l;
        }
        const age = member.age ?? basic?.age;
        if (age != null && age !== '') {
            const ageDays = parseInt(String(age).replace(/[^\d]/g, '') || '0', 10);
            if (!isNaN(ageDays) && ageDays >= 0 && ageDays < 10000) {
                return Math.floor(Date.now() / 1000) - ageDays * 86400;
            }
        }
        return null;
    }

    /** v1 user/?selections=profile — fills account start when faction /members omits it. */
    function extractAccountStartFromUserProfilePayload(data) {
        if (!data || typeof data !== 'object') return null;
        const profile = data.profile;
        const bag = profile && typeof profile === 'object' ? Object.assign({}, data, profile) : data;
        const tryUnix = (val) => {
            if (val == null || val === '') return null;
            const n = typeof val === 'number' ? val : parseInt(String(val).replace(/[^\d]/g, ''), 10);
            if (!isNaN(n) && n > 1e9 && n < 2e10) return Math.floor(n);
            return null;
        };
        const u = tryUnix(bag.signed_up ?? bag.sign_up ?? bag.user_joined ?? bag.signup);
        if (u != null) return u;
        const age = bag.age;
        if (age != null && age !== '') {
            const ageDays = parseInt(String(age).replace(/[^\d]/g, '') || '0', 10);
            if (!isNaN(ageDays) && ageDays >= 0 && ageDays < 10000) {
                return Math.floor(Date.now() / 1000) - ageDays * 86400;
            }
        }
        return null;
    }

    /**
     * Fetch v1 profile for members missing accountStartTimestamp (v2 /members often omits signup).
     * Check Activity no longer awaits this before timeplayed (same as Compare — avoids a long 0% stall);
     * kept for possible reuse. When accountStart is missing, past snapshot uses the nominal window start.
     */
    async function enrichBattleStatsMembersAccountStart(memberIDs, membersObject, apiKey, _textProgressIgnored = null) {
        const need = memberIDs
            .map(id => String(id))
            .filter(id => {
                const m = membersObject[id];
                return m && (m.accountStartTimestamp == null || m.accountStartTimestamp === '' || isNaN(Number(m.accountStartTimestamp)));
            });
        if (need.length === 0) return;
        // Profile pulls only (no progress bar): avoids an extra “N players” pass on the same bar as timeplayed.
        const requests = need.map(id => ({
            playerId: id,
            url: `https://api.torn.com/user/${encodeURIComponent(id)}?selections=profile&key=${encodeURIComponent(apiKey)}`
        }));
        await window.batchApiCallsWithRateLimit(requests, {
            onSuccess: (data, request) => {
                const id = String(request.playerId);
                const ts = extractAccountStartFromUserProfilePayload(data);
                if (ts == null || !membersObject[id]) return;
                membersObject[id].accountStartTimestamp = ts;
            },
            onError: (err, request) => {
                console.warn('Profile lookup for account start failed:', request?.playerId, err);
            }
        });
        const bs = window.battleStatsData;
        if (bs && Array.isArray(bs.membersArray)) {
            bs.membersArray.forEach(m => {
                const id = String(m.id);
                const ts = membersObject[id]?.accountStartTimestamp;
                if (ts != null && !isNaN(ts)) {
                    m.signed_up = ts;
                }
            });
        }
        // Persist signups on the roster we’re viewing so refresh / next load skips bulk profile calls.
        if (bs && bs.factionID != null && membersObject === bs.membersObject) {
            try {
                await setBattleStatsMainCache(bs.factionID, {
                    tornData: bs.tornData,
                    ffData: bs.ffData,
                    factionName: bs.factionName,
                    membersArray: bs.membersArray,
                    memberIDs: bs.memberIDs,
                    membersObject: bs.membersObject,
                    ffScores: bs.ffScores,
                    battleStatsEstimates: bs.battleStatsEstimates,
                    lastUpdated: bs.lastUpdated,
                    tornStatsSpyByPlayer: bs.tornStatsSpyByPlayer
                });
            } catch (e) {
                console.warn('Battle stats: could not persist member signups to main cache', e);
            }
        }
    }

    /** Past snapshot time for timeplayed: not before the player existed on Torn. */
    function getEffectiveActivityPastTimestamp(nominalPastTs, member) {
        const n = Math.floor(Number(nominalPastTs));
        if (isNaN(n)) return nominalPastTs;
        const start = member && member.accountStartTimestamp != null ? Number(member.accountStartTimestamp) : null;
        if (start != null && !isNaN(start) && start > n) {
            return Math.floor(start);
        }
        return n;
    }

    /** Read past activity cache entry: supports legacy plain number (nominal past only) or { t, v }. */
    function parsePastCacheEntry(entry, nominalPastTs, effectivePastTs) {
        if (entry == null) return null;
        if (typeof entry === 'number' && !isNaN(entry)) {
            const v = coerceCachedTimeplayedValue(entry);
            if (v == null) return null;
            if (effectivePastTs === nominalPastTs) return { t: nominalPastTs, v };
            return null;
        }
        if (typeof entry === 'object' && entry.t != null && entry.v != null) {
            const t = Math.floor(Number(entry.t));
            const v = coerceCachedTimeplayedValue(entry.v);
            const eff = Math.floor(Number(effectivePastTs));
            if (!isNaN(t) && v != null && !isNaN(eff)) {
                if (t === eff) return { t: eff, v };
                // Nominal "past" unix time moves ~1s/sec with Date.now(); repeat Check Activity seconds apart must still hit cache.
                // Keep slack modest: pastTimestampDay buckets a full UTC day, so huge slack would wrongly reuse snapshots hours apart.
                const PAST_TS_SLACK_SEC = 3600; // 1h — same session / quick repeats; longer gap refetches
                if (Math.abs(t - eff) <= PAST_TS_SLACK_SEC) return { t: eff, v };
            }
        }
        return null;
    }

    /** Map v2 faction /members array to membersObject (includes last_action for Last online — same payload as War Dashboard). */
    function buildBattleStatsMembersObject(membersArray) {
        const obj = {};
        if (!Array.isArray(membersArray)) return obj;
        membersArray.forEach(member => {
            const idStr = String(member.id);
            const la = member.last_action || {};
            const ts = la.timestamp != null ? Number(la.timestamp) : null;
            const accountStart = getMemberAccountStartTimestamp(member);
            obj[idStr] = {
                name: member.name,
                level: member.level != null ? member.level : 'Unknown',
                lastActionRelative: (la.relative != null && String(la.relative).trim()) || '',
                lastActionTimestamp: ts != null && !isNaN(ts) ? ts : null,
                lastActionStatus: (la.status != null && String(la.status).trim()) || '',
                accountStartTimestamp: accountStart != null && !isNaN(accountStart) ? accountStart : null
            };
        });
        return obj;
    }

    /** Build v2 personalstats requests for any member missing a valid numeric timeplayed at now and/or effective past timestamp. */
    function buildMissingTimeplayedRequests(memberIDs, activityStore, nowTimestamp, nominalPastTimestamp, apiKey, membersObject) {
        const out = [];
        memberIDs.forEach(memberID => {
            const id = String(memberID);
            const member = membersObject[id] || membersObject[memberID];
            const pastTs = getEffectiveActivityPastTimestamp(nominalPastTimestamp, member);
            const hasCurrent = hasActivityTimeplayedSnapshot(activityStore, id, nowTimestamp);
            const hasPast = hasActivityTimeplayedSnapshot(activityStore, id, pastTs);
            if (!hasCurrent) {
                out.push({
                    playerId: id,
                    timestamp: nowTimestamp,
                    url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${nowTimestamp}&key=${apiKey}`
                });
            }
            if (!hasPast) {
                out.push({
                    playerId: id,
                    timestamp: pastTs,
                    url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${pastTs}&key=${apiKey}`
                });
            }
        });
        return out;
    }

    /** Activity window: exact day count, stable cache key segment, human-readable chart/title label. */
    function buildBattleStatsActivityPeriodConfig(radioValue, customDaysRaw) {
        const v = String(radioValue || '1').trim();
        if (v === 'custom') {
            const d = Math.min(365, Math.max(1, parseInt(String(customDaysRaw ?? '7').trim(), 10) || 7));
            return { periodDays: d, cacheKeySegment: `d${d}`, labelTitle: `Last ${d} Days` };
        }
        const m = parseInt(v, 10);
        if (m === 1) return { periodDays: 30, cacheKeySegment: '1', labelTitle: 'Last Month' };
        return { periodDays: 90, cacheKeySegment: '3', labelTitle: 'Last 3 Months' };
    }

    function getBattleStatsActivityPeriodConfigFromUI() {
        const radio = document.querySelector('input[name="activityPeriod"]:checked');
        const val = radio ? radio.value : '1';
        const customEl = document.getElementById('activityPeriodCustomDays');
        return buildBattleStatsActivityPeriodConfig(val, customEl ? customEl.value : '7');
    }

    function wireBattleStatsActivityPeriodRadios(container) {
        const root = container || document;
        const customInput = root.querySelector('#activityPeriodCustomDays');
        const sync = () => {
            const customRadio = root.querySelector('input[name="activityPeriod"][value="custom"]');
            const on = customRadio && customRadio.checked;
            if (customInput) {
                customInput.disabled = !on;
                customInput.style.opacity = on ? '1' : '0.55';
            }
        };
        root.querySelectorAll('input[name="activityPeriod"]').forEach(r => {
            r.addEventListener('change', sync);
        });
        sync();
    }

    /** periodConfig for charts/cache from window.currentActivityData (supports legacy periodMonths). */
    function resolvePeriodConfigFromActivityContext(ctx) {
        if (!ctx) return buildBattleStatsActivityPeriodConfig('3');
        if (ctx.periodConfig && ctx.periodConfig.cacheKeySegment && ctx.periodConfig.labelTitle) {
            return ctx.periodConfig;
        }
        const ts = ctx.activityTimestamps;
        if (ts && ts.periodConfig && ts.periodConfig.cacheKeySegment) {
            return ts.periodConfig;
        }
        const pm = ts?.periodMonths ?? ctx.periodMonths;
        if (pm === 1) return buildBattleStatsActivityPeriodConfig('1');
        return buildBattleStatsActivityPeriodConfig('3');
    }

    const BATTLE_STATS_COPY_BTN_STYLE = 'background-color: rgba(42, 42, 42, 0.9); color: #ccc; border: 1px solid #555; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; opacity: 0.7; transition: opacity 0.2s;';

    function battleStatsEscapeHtmlForCopy(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /**
     * Preamble before cloned table HTML. If options.copyMeta has any of factionName, toolName, dateRange,
     * renders a stacked header (Member Performance, etc.). Otherwise uses legacy single-line factionTitle.
     */
    function battleStatsBuildCopyPreamble(options) {
        const meta = options.copyMeta && typeof options.copyMeta === 'object' ? options.copyMeta : null;
        if (meta) {
            const f = meta.factionName != null ? String(meta.factionName).trim() : '';
            const t = meta.toolName != null ? String(meta.toolName).trim() : '';
            const d = meta.dateRange != null ? String(meta.dateRange).trim() : '';
            if (f || t || d) {
                const esc = battleStatsEscapeHtmlForCopy;
                const htmlParts = [];
                if (f) {
                    htmlParts.push(
                        '<div style="font-size:20px;font-weight:700;line-height:1.25;margin:0 0 8px 0;color:#111;">' +
                            esc(f) +
                            '</div>'
                    );
                }
                if (t) {
                    htmlParts.push(
                        '<div style="font-size:15px;font-weight:600;line-height:1.35;margin:0 0 6px 0;color:#333;letter-spacing:0.02em;">' +
                            esc(t) +
                            '</div>'
                    );
                }
                if (d) {
                    htmlParts.push(
                        '<div style="font-size:13px;line-height:1.5;margin:0 0 14px 0;color:#444;">' + esc(d) + '</div>'
                    );
                }
                const html =
                    '<div style="font-family:Segoe UI,Arial,Helvetica,sans-serif;margin:0 0 4px 0;padding:2px 0;">' +
                    htmlParts.join('') +
                    '</div><div style="height:8px"></div>';
                const textLines = [f, t, d].filter(Boolean);
                const text = textLines.join('\n') + '\n\n';
                return { html, text };
            }
        }
        const factionTitle = options.factionTitle != null ? String(options.factionTitle) : 'Faction';
        return {
            html:
                '<div><span style="font-size: 18px;"><strong>' +
                battleStatsEscapeHtmlForCopy(factionTitle) +
                ':</strong></span></div><div>&nbsp;</div>',
            text: factionTitle + '\n\n'
        };
    }

    /** Breakdown columns omitted from faction-mail copy when every cell is empty. */
    const BATTLE_STATS_BREAKDOWN_COPY_COLUMNS = ['strength', 'defense', 'speed', 'dexterity'];

    function battleStatsBreakdownCellHasInformation(cell) {
        const raw = cell.getAttribute('data-value');
        if (raw != null && String(raw).trim() !== '') {
            const n = Number(raw);
            if (Number.isFinite(n) && n >= 0) return true;
        }
        const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text) return false;
        return !/^(?:-|—|–|n\/a|unknown)$/i.test(text);
    }

    /** True when the column exists and no row has a real stat (dashes, N/A, or blank). */
    function battleStatsBreakdownColumnHasNoInformation(tableEl, col) {
        const th = tableEl.querySelector(`thead th[data-column="${col}"]`);
        const cells = tableEl.querySelectorAll(`tbody td[data-column="${col}"]`);
        if (!th && cells.length === 0) return false;
        if (cells.length === 0) return true;
        for (let i = 0; i < cells.length; i++) {
            if (battleStatsBreakdownCellHasInformation(cells[i])) return false;
        }
        return true;
    }

    /**
     * Copy a battle-stats table (current DOM order). Excludes listed data-column keys (default FF Score).
     * Strength, Defence, Speed, and Dexterity are also dropped when every cell in that column is empty.
     * Optional options.copyMeta: { factionName?, toolName?, dateRange? } for a multi-line paste header.
     */
    async function battleStatsCopyTableToClipboard(copyBtn, tableEl, options = {}) {
        const excludeColumns = options.excludeColumns !== undefined ? options.excludeColumns : ['ffscore'];
        const excludeSet = new Set(excludeColumns);
        if (!tableEl) {
            alert('Table not found');
            return;
        }
        BATTLE_STATS_BREAKDOWN_COPY_COLUMNS.forEach((col) => {
            if (battleStatsBreakdownColumnHasNoInformation(tableEl, col)) excludeSet.add(col);
        });
        const showCopied = () => {
            const originalText = copyBtn.textContent;
            const originalBgColor = copyBtn.style.backgroundColor;
            copyBtn.textContent = '✓ Copied!';
            copyBtn.style.backgroundColor = 'rgba(76, 175, 80, 0.9)';
            copyBtn.style.opacity = '1';
            setTimeout(() => {
                copyBtn.textContent = originalText;
                copyBtn.style.backgroundColor = originalBgColor;
                copyBtn.style.opacity = '0.7';
            }, 2000);
        };
        try {
            const tableClone = tableEl.cloneNode(true);
            tableClone.querySelectorAll('thead th[data-column], tbody td[data-column]').forEach(cell => {
                const col = cell.getAttribute('data-column');
                if (col && excludeSet.has(col)) cell.remove();
            });
            tableClone.querySelectorAll('thead th').forEach(th => {
                th.querySelectorAll('.sort-indicator, .tools-member-id-cb-label').forEach(el => el.remove());
            });
            const preamble = battleStatsBuildCopyPreamble(options);
            const htmlTable = preamble.html + tableClone.outerHTML;

            const headerCells = Array.from(tableEl.querySelectorAll('thead th[data-column]'))
                .filter(th => !excludeSet.has(th.getAttribute('data-column')));
            const headers = headerCells.map(th => {
                const c = th.cloneNode(true);
                c.querySelectorAll('.sort-indicator, .tools-member-id-cb-label').forEach(el => el.remove());
                return c.textContent.replace(/\s+/g, ' ').trim();
            });

            const rows = Array.from(tableEl.querySelectorAll('tbody tr'));
            const rowData = rows.map(row => {
                return Array.from(row.querySelectorAll('td[data-column]'))
                    .filter(td => !excludeSet.has(td.getAttribute('data-column')))
                    .map((cell) => {
                        let text = cell.textContent.trim();
                        const link = cell.querySelector('a');
                        if (link) text = link.textContent.trim();
                        return text;
                    });
            });

            let textTable = preamble.text;
            textTable += headers.join('\t') + '\n';
            rowData.forEach(row => {
                textTable += row.join('\t') + '\n';
            });

            const clipboardItem = new ClipboardItem({
                'text/html': new Blob([htmlTable], { type: 'text/html' }),
                'text/plain': new Blob([textTable], { type: 'text/plain' })
            });
            await navigator.clipboard.write([clipboardItem]);
            showCopied();
        } catch (error) {
            console.error('Error copying table:', error);
            try {
                const headerCells = Array.from(tableEl.querySelectorAll('thead th[data-column]'))
                    .filter(th => !excludeSet.has(th.getAttribute('data-column')));
                const headers = headerCells.map(th => {
                    const c = th.cloneNode(true);
                    c.querySelectorAll('.sort-indicator, .tools-member-id-cb-label').forEach(el => el.remove());
                    return c.textContent.replace(/\s+/g, ' ').trim();
                });
                const rows = Array.from(tableEl.querySelectorAll('tbody tr'));
                const rowData = rows.map(row => {
                    return Array.from(row.querySelectorAll('td[data-column]'))
                        .filter(td => !excludeSet.has(td.getAttribute('data-column')))
                        .map((cell) => {
                            let text = cell.textContent.trim();
                            const link = cell.querySelector('a');
                            if (link) text = link.textContent.trim();
                            return text;
                        });
                });
                const preambleFb = battleStatsBuildCopyPreamble(options);
                let textTable = preambleFb.text;
                textTable += headers.join('\t') + '\n';
                rowData.forEach(row => {
                    textTable += row.join('\t') + '\n';
                });
                await navigator.clipboard.writeText(textTable);
                showCopied();
            } catch (fallbackError) {
                console.error('Fallback copy also failed:', fallbackError);
                alert('Failed to copy table. Please try again.');
            }
        }
    }

    window.battleStatsCopyTableToClipboard = battleStatsCopyTableToClipboard;

    const fetchInChunks = async (url, items, chunkSize) => {
        let results = [];
        for (let i = 0; i < items.length; i += chunkSize) {
            const chunk = items.slice(i, i + chunkSize);
            const chunkUrl = `${url}${chunk.join(',')}`;
            await new Promise(resolve => setTimeout(resolve, 1000)); // Rate limit
            const response = await fetch(chunkUrl);
            const data = await response.json();
            if (!response.ok) {
                if (data.code === 6) throw new Error('FF Scouter API Error: Your key is not registered. Open API Settings to add a FFScouter key, or register your Torn key at ffscouter.com.');
                throw new Error(`FF Scouter API Error: ${data.error || 'Unknown error'}`);
            }
            results = results.concat(data);
        }
        return results;
    };

    function battleStatsTornStatsSpyLsKey(pid) {
        return BATTLE_STATS_TORNSTATS_SPY_ENTRY_PREFIX + String(pid);
    }

    /** Cached row must look like a real parsed spy so we do not skip API after a bad write. */
    function isBattleStatsCachedSpyPayloadValid(spy) {
        if (!spy || typeof spy !== 'object') return false;
        if (spy.total != null && Number.isFinite(Number(spy.total))) return true;
        return ['strength', 'defense', 'speed', 'dexterity'].some((k) => {
            const v = Number(spy[k]);
            return Number.isFinite(v);
        });
    }

    function parseBattleStatsTornStatsSpyRow(row) {
        if (!row || typeof row !== 'object') return null;
        const cachedAt = Number(row.cachedAt || 0);
        if (!Number.isFinite(cachedAt) || (Date.now() - cachedAt) > BATTLE_STATS_TORNSTATS_SPY_CACHE_TTL_MS) return null;
        const spy = row.spy && typeof row.spy === 'object' ? row.spy : null;
        if (!isBattleStatsCachedSpyPayloadValid(spy)) return null;
        return spy;
    }

    window.getCachedTornStatsSpies = async function (ids) {
        const want = {};
        (Array.isArray(ids) ? ids : []).forEach(function (id) {
            if (id != null && String(id) !== '') want[String(id)] = true;
        });
        const keys = Object.keys(want);
        if (!keys.length) return {};
        const out = {};
        await Promise.all(keys.map(async function (id) {
            try {
                const spy = await getBattleStatsTornStatsSpyCache(id);
                if (!spy) return;
                if (spy.strength == null && spy.defense == null && spy.speed == null && spy.dexterity == null) return;
                out[id] = spy;
            } catch (e) { /* skip */ }
        }));
        return out;
    };

    async function getBattleStatsTornStatsSpyCache(pid) {
        const id = String(pid);
        try {
            const row = await battleStatsIdbGet(BATTLE_STATS_IDB_STORE_SPY, id);
            const spy = parseBattleStatsTornStatsSpyRow(row);
            if (spy) return spy;
        } catch (e) { /* fall through */ }
        try {
            const raw = localStorage.getItem(battleStatsTornStatsSpyLsKey(id));
            if (!raw) return null;
            return parseBattleStatsTornStatsSpyRow(JSON.parse(raw));
        } catch (e) {
            return null;
        }
    }

    async function mergeBattleStatsTornStatsSpyCacheEntries(entries) {
        if (!Array.isArray(entries) || !entries.length) return;
        try {
            localStorage.removeItem(BATTLE_STATS_TORNSTATS_SPY_LEGACY_BLOB_KEY);
        } catch (e) { /* ignore */ }
        try {
            const db = await openBattleStatsIdb();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(BATTLE_STATS_IDB_STORE_SPY, 'readwrite');
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
                const st = tx.objectStore(BATTLE_STATS_IDB_STORE_SPY);
                const now = Date.now();
                entries.forEach(({ pid, spy }) => {
                    if (spy == null || typeof spy !== 'object' || !isBattleStatsCachedSpyPayloadValid(spy)) return;
                    st.put({ cachedAt: now, spy }, String(pid));
                });
            });
        } catch (e) {
            console.warn('[Battle Stats] IndexedDB TornStats spy batch persist failed', e && e.message);
        }
        entries.forEach(({ pid }) => {
            try {
                localStorage.removeItem(battleStatsTornStatsSpyLsKey(pid));
            } catch (e) { /* ignore */ }
        });
    }

    async function setBattleStatsTornStatsSpyCache(pid, spy) {
        await mergeBattleStatsTornStatsSpyCacheEntries([{ pid, spy }]);
    }

    /**
     * TornStats user spies: per-player local cache first (see getBattleStatsTornStatsSpyCache TTL),
     * then batched HTTP for any member missing cache or expired cache.
     * @param {(info: { pct: number, message: string, detail: string }) => void} [onProgress]
     */
    async function importBattleStatsTornStatsUserSpies(tornStatsApiKey, memberIDs, onProgress) {
        const emit = typeof onProgress === 'function'
            ? (info) => {
                try {
                    onProgress(info);
                } catch (e) { /* ignore progress UI errors */ }
            }
            : () => {};
        const key = String(tornStatsApiKey || '').trim();
        if (!key) throw new Error('Enter your TornStats API key first.');
        const ids = Array.isArray(memberIDs)
            ? memberIDs.map((id) => String(id)).filter((id) => /^\d+$/.test(id))
            : [];
        if (!ids.length) throw new Error('No members found to import TornStats spies for.');
        emit({ pct: 0, message: 'Importing TornStats…', detail: 'Checking local cache…' });
        try {
            localStorage.removeItem(BATTLE_STATS_TORNSTATS_SPY_LEGACY_BLOB_KEY);
        } catch (e) { /* ignore */ }
        const out = {};
        const uncachedIds = [];
        // Cache-first: only call TornStats for members without a valid cached spy row.
        for (const pid of ids) {
            const cachedSpy = await getBattleStatsTornStatsSpyCache(pid);
            if (cachedSpy) out[pid] = cachedSpy;
            else uncachedIds.push(pid);
        }
        const cacheHits = ids.length - uncachedIds.length;
        const total = ids.length;
        const pctAfterCache = total ? Math.round((100 * cacheHits) / total) : 100;
        if (!uncachedIds.length) {
            emit({
                pct: 100,
                message: 'Importing TornStats…',
                detail: `All ${cacheHits} member(s) loaded from local cache — no API requests.`
            });
            return out;
        }
        emit({
            pct: Math.max(3, Math.min(92, pctAfterCache || 3)),
            message: 'Importing TornStats…',
            detail: `${cacheHits} from local cache · fetching ${uncachedIds.length} from TornStats…`
        });

        const fetchOne = async (pid) => {
            const url = `https://www.tornstats.com/api/v2/${encodeURIComponent(key)}/spy/user/${encodeURIComponent(pid)}`;
            const response = await fetch(url);
            const text = await response.text();
            let data = null;
            try {
                data = text ? JSON.parse(text) : null;
            } catch (e) {
                throw new Error(`Non-JSON TornStats response for ${pid}`);
            }
            if (!response.ok) {
                const msg = data?.message || `HTTP ${response.status}`;
                throw new Error(`TornStats ${pid} failed (${msg})`);
            }
            if (!data || data.status === false) {
                const msg = data?.message || 'status=false';
                throw new Error(`TornStats ${pid} returned no data (${msg})`);
            }
            const spy = extractBattleStatsTornStatsSpy(data);
            if (!spy) throw new Error(`TornStats ${pid} returned no spy payload`);
            return spy;
        };

        const concurrency = 8;
        let failures = 0;
        for (let i = 0; i < uncachedIds.length; i += concurrency) {
            const batch = uncachedIds.slice(i, i + concurrency);
            const results = await Promise.all(batch.map(async (pid) => {
                try {
                    const spy = await fetchOne(pid);
                    return { pid, spy };
                } catch (e) {
                    return { pid, spy: null };
                }
            }));
            const cacheWrites = [];
            results.forEach(({ pid, spy }) => {
                if (!spy) {
                    failures++;
                    return;
                }
                out[pid] = spy;
                cacheWrites.push({ pid, spy });
            });
            await mergeBattleStatsTornStatsSpyCacheEntries(cacheWrites);
            const processedUncached = Math.min(i + concurrency, uncachedIds.length);
            const doneUnits = cacheHits + processedUncached;
            const pct = total ? Math.round((100 * doneUnits) / total) : 100;
            emit({
                pct: Math.min(99, Math.max(5, pct)),
                message: 'Importing TornStats…',
                detail: `TornStats API: ${processedUncached} / ${uncachedIds.length} · ${cacheHits} from cache`
            });
            if (i + concurrency < uncachedIds.length) {
                await sleep(150);
            }
        }
        if (failures > 0) {
            console.warn('[Battle Stats] TornStats import:', failures, 'member(s) had no spy or an API error.');
        }
        emit({
            pct: 100,
            message: 'Importing TornStats…',
            detail: 'Finished fetching — applying to table…'
        });
        return out;
    }

    const handleBattleStatsFetch = async () => {
        const spinner = document.getElementById('loading-spinner');
        const resultsContainer = document.getElementById('battle-stats-results');
        const toolContainer = document.getElementById('battle-stats-tool-container');
        const factionIdInput = document.getElementById('factionId');

        if (!factionIdInput || !spinner || !resultsContainer || !toolContainer) {
            console.error("One or more required elements are missing from the page.");
            return;
        }

        const apiKey = localStorage.getItem('tornApiKey');
        const factionID = factionIdInput.value.trim();
        if (!apiKey || !factionID) {
            alert('Please enter your API key in the sidebar and a Faction ID.');
            return;
        }

        spinner.style.display = 'block';
        resultsContainer.style.display = 'none';

        try {
            try {
                localStorage.removeItem(BATTLE_STATS_TORNSTATS_SPY_LEGACY_BLOB_KEY);
            } catch (e) { /* ignore */ }
            let tornData, factionName, membersArray, memberIDs, membersObject, ffScores, battleStatsEstimates, lastUpdated, hasVipLevel1, ffData, tornStatsSpyByPlayer;
            const cachedMain = await getBattleStatsMainCache(factionID);

            if (cachedMain) {
                tornData = cachedMain.tornData;
                factionName = cachedMain.factionName;
                membersArray = Array.isArray(cachedMain.membersArray) ? cachedMain.membersArray : [];
                memberIDs = Array.isArray(cachedMain.memberIDs) ? cachedMain.memberIDs : [];
                if (membersArray.length) {
                    membersObject = buildBattleStatsMembersObject(membersArray);
                } else if (cachedMain.membersObject && typeof cachedMain.membersObject === 'object' && Object.keys(cachedMain.membersObject).length) {
                    membersObject = { ...cachedMain.membersObject };
                    if (!memberIDs.length) {
                        memberIDs = Object.keys(membersObject);
                    }
                } else {
                    membersObject = {};
                }
                if (!membersArray.length && tornData?.factionMembers?.members?.length) {
                    membersArray = tornData.factionMembers.members;
                    membersObject = buildBattleStatsMembersObject(membersArray);
                    if (!memberIDs.length) {
                        memberIDs = membersArray.map(m => String(m.id));
                    }
                }
                ffScores = cachedMain.ffScores;
                battleStatsEstimates = cachedMain.battleStatsEstimates;
                lastUpdated = cachedMain.lastUpdated;
                tornStatsSpyByPlayer = (cachedMain.tornStatsSpyByPlayer && typeof cachedMain.tornStatsSpyByPlayer === 'object')
                    ? cachedMain.tornStatsSpyByPlayer
                    : {};
                // Slim cache omits raw FF Scouter array (reconstruct in-memory only).
                ffData = Array.isArray(cachedMain.ffData) ? cachedMain.ffData : [];
                const userData = await getUserData(apiKey);
                const userPlayerId = userData?.playerId;
                hasVipLevel1 = false;
                if (userPlayerId) {
                    const vipKey = (apiKey || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
                    const vipData = await getVipBalance(userPlayerId, true, vipKey.length === 16 ? { apiKey: vipKey } : null);
                    hasVipLevel1 = vipData && vipData.vipLevel >= 1;
                }
            } else {
                const apiRequests = [
                    {
                        name: 'userStats',
                        url: 'https://api.torn.com/user/',
                        params: 'selections=personalstats'
                    },
                    {
                        name: 'factionInfo',
                        url: `https://api.torn.com/v2/faction/${factionID}`,
                        params: ''
                    },
                    {
                        name: 'factionMembers',
                        url: `https://api.torn.com/v2/faction/${factionID}/members`,
                        params: 'striptags=true'
                    }
                ];

                tornData = await batchTornApiCalls(apiKey, apiRequests);

                const userData = await getUserData(apiKey);
                const userPlayerId = userData?.playerId;

                hasVipLevel1 = false;
                if (userPlayerId) {
                    const vipKey = (apiKey || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
                    const vipData = await getVipBalance(userPlayerId, true, vipKey.length === 16 ? { apiKey: vipKey } : null);
                    hasVipLevel1 = vipData && vipData.vipLevel >= 1;
                }

                factionName = tornData.factionInfo?.basic?.name;
                if (!factionName && tornData.factionInfo?.name) {
                    factionName = tornData.factionInfo.name;
                }
                if (!factionName && tornData.factionInfo?.faction_name) {
                    factionName = tornData.factionInfo.faction_name;
                }
                if (!factionName) {
                    factionName = `[Name not available] (ID: ${factionID})`;
                }
                membersArray = tornData.factionMembers?.members || [];
                memberIDs = membersArray.map(member => member.id.toString());
                membersObject = buildBattleStatsMembersObject(membersArray);

                const ffScouterApiKey = getFfScouterApiKey(apiKey);
                if (!ffScouterApiKey) throw new Error('FFScouter API key missing. Open API Settings and add a FFScouter key, or add a registered Torn API key.');
                const ffScouterUrl = `https://ffscouter.com/api/v1/get-stats?key=${encodeURIComponent(ffScouterApiKey)}&targets=`;
                ffData = await fetchInParallelChunks(ffScouterUrl, memberIDs, 200, 3, 1000);

                ffScores = {};
                battleStatsEstimates = {};
                lastUpdated = {};
                tornStatsSpyByPlayer = {};
                ffData.forEach(player => {
                    if (player.fair_fight) {
                        ffScores[player.player_id] = player.fair_fight;
                        battleStatsEstimates[player.player_id] = player.bs_estimate;
                        lastUpdated[player.player_id] = player.last_updated;
                    }
                });

                await setBattleStatsMainCache(factionID, {
                    tornData,
                    ffData,
                    factionName,
                    membersArray,
                    memberIDs,
                    membersObject,
                    ffScores,
                    battleStatsEstimates,
                    lastUpdated,
                    tornStatsSpyByPlayer
                });
            }

            // Normalise IDs for lookups (do not filter the list — that emptied the table when cache was partial)
            memberIDs = (memberIDs || []).map(id => String(id));
            if (memberIDs.length === 0 && Array.isArray(membersArray) && membersArray.length) {
                memberIDs = membersArray.map(m => String(m.id));
            }
            if (membersArray && membersArray.length && (!membersObject || Object.keys(membersObject).length === 0)) {
                membersObject = buildBattleStatsMembersObject(membersArray);
            }

            const myTotalStats = tornData?.userStats?.personalstats?.totalstats;

            // Hide the form and show the results section
            // toolContainer.style.display = 'none'; // Don't hide the input fields

            let tableHtml = `
                <!-- Summary Section (NOT scrollable) -->
                <div style="margin-bottom: 20px;">
                    <button id="exportCsvBtn" class="btn" style="background-color: #FFD700; color: #333; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">
                        Export to CSV
                    </button>
                    <button id="collectDetailedStatsBtn" class="btn" style="background-color: #4CAF50; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px;">
                        Collect Detailed Stats
                    </button>
                    <button id="importTornStatsBtn" class="btn" style="background-color: #7a3ff2; color: #fff; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px;" title="Import TornStats faction spies (≤30 days old) to replace FF estimates where available">
                        Import from TornStats
                    </button>
                    <div style="position: relative; display: inline-block; margin-left: 10px;">
                        <button id="compareActivityBtn" class="btn" style="background-color: ${hasVipLevel1 ? '#2196F3' : '#666'}; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: ${hasVipLevel1 ? 'pointer' : 'not-allowed'}; margin-left: 0; white-space: nowrap; opacity: ${hasVipLevel1 ? '1' : '0.6'};" ${hasVipLevel1 ? '' : 'disabled'}>
                            Check Activity
                        </button>
                        ${!hasVipLevel1 ? `
                        <div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); border-radius: 5px; display: flex; align-items: center; justify-content: center; cursor: not-allowed; pointer-events: none;">
                            <div style="text-align: center; padding: 5px;">
                                <div style="color: var(--accent-color); font-size: 11px; font-weight: bold; margin-bottom: 2px;">⭐ VIP 1+ Required</div>
                                <div style="color: #fff; font-size: 9px;">Send 10+ Xanax to unlock</div>
                            </div>
                        </div>
                        ` : ''}
                    </div>
                    <div style="display: flex; align-items: center; flex-wrap: wrap; margin-left: 10px; gap: 10px; background-color: var(--secondary-color); padding: 8px 15px; border-radius: 5px; ${!hasVipLevel1 ? 'opacity: 0.6; pointer-events: none;' : ''}">
                        <span style="color: var(--accent-color); font-weight: bold; font-size: 14px; white-space: nowrap;">Activity Period:</span>
                        <label class="activity-period-label" style="color: var(--text-color); display: flex; align-items: center; cursor: pointer; padding: 6px 12px; border-radius: 4px; transition: all 0.2s; white-space: nowrap;" onmouseover="this.style.backgroundColor='rgba(255, 215, 0, 0.1)'" onmouseout="this.style.backgroundColor='transparent'">
                            <input type="radio" name="activityPeriod" value="1" checked style="margin-right: 6px; cursor: pointer; accent-color: var(--accent-color); width: 16px; height: 16px;" ${!hasVipLevel1 ? 'disabled' : ''}>
                            <span style="font-size: 14px;">1 Month</span>
                        </label>
                        <label class="activity-period-label" style="color: var(--text-color); display: flex; align-items: center; cursor: pointer; padding: 6px 12px; border-radius: 4px; transition: all 0.2s; white-space: nowrap;" onmouseover="this.style.backgroundColor='rgba(255, 215, 0, 0.1)'" onmouseout="this.style.backgroundColor='transparent'">
                            <input type="radio" name="activityPeriod" value="3" style="margin-right: 6px; cursor: pointer; accent-color: var(--accent-color); width: 16px; height: 16px;" ${!hasVipLevel1 ? 'disabled' : ''}>
                            <span style="font-size: 14px;">3 Months</span>
                        </label>
                        <label class="activity-period-label" style="color: var(--text-color); display: flex; align-items: center; cursor: pointer; padding: 6px 12px; border-radius: 4px; transition: all 0.2s; flex-wrap: wrap; gap: 6px;" onmouseover="this.style.backgroundColor='rgba(255, 215, 0, 0.1)'" onmouseout="this.style.backgroundColor='transparent'">
                            <span style="display: inline-flex; align-items: center;">
                                <input type="radio" name="activityPeriod" value="custom" style="margin-right: 6px; cursor: pointer; accent-color: var(--accent-color); width: 16px; height: 16px;" ${!hasVipLevel1 ? 'disabled' : ''}>
                                <span style="font-size: 14px;">Custom</span>
                            </span>
                            <span style="display: inline-flex; align-items: center; gap: 6px;">
                                <input type="number" id="activityPeriodCustomDays" min="1" max="365" value="7" title="Number of days to compare (1–365). Select Custom to enable." disabled style="width: 56px; padding: 4px 6px; border-radius: 4px; border: 1px solid #555; background: var(--primary-color); color: var(--text-color); font-size: 13px; opacity: 0.55;">
                                <span style="font-size: 13px; color: var(--text-color);">days</span>
                            </span>
                        </label>
                    </div>
                </div>
                <h2 style="text-align: center; margin-bottom: 20px; color: var(--accent-color);">${factionName}</h2>
                
                <!-- Table Wrapper (SCROLLABLE) -->
                <div style="position: relative; margin-bottom: 5px;">
                    <button type="button" id="copyTableBtn" class="btn" style="${BATTLE_STATS_COPY_BTN_STYLE}" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'" title="Copy table to clipboard">
                        📋 Copy
                    </button>
                </div>
                <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                    <table id="membersTable" style="min-width: 760px; font-size: 13px;">
                        <thead>
                            <tr>
                                <th data-column="member" style="min-width: 200px; cursor: pointer; text-align: left; user-select: text;">${window.toolsMemberColumnHeaderWrap('<span>Member <span class="sort-indicator"></span></span>', { align: 'flex-start' })}</th>
                                <th data-column="level" style="min-width: 80px; cursor: pointer; text-align: left; user-select: text;">Level <span class="sort-indicator"></span></th>
                                <th data-column="stats" style="min-width: 150px; cursor: pointer; text-align: left; user-select: text;">${Object.keys(tornStatsSpyByPlayer || {}).length > 0 ? 'Total Stats' : 'Estimated Stats'} <span class="sort-indicator"></span></th>
                                <th data-column="strength" style="min-width: 115px; cursor: pointer; text-align: left; user-select: text;">Strength <span class="sort-indicator"></span></th>
                                <th data-column="defense" style="min-width: 115px; cursor: pointer; text-align: left; user-select: text;">Defence <span class="sort-indicator"></span></th>
                                <th data-column="speed" style="min-width: 115px; cursor: pointer; text-align: left; user-select: text;">Speed <span class="sort-indicator"></span></th>
                                <th data-column="dexterity" style="min-width: 115px; cursor: pointer; text-align: left; user-select: text;">Dexterity <span class="sort-indicator"></span></th>
                                <th data-column="ffscore" style="min-width: 100px; cursor: pointer; text-align: left; user-select: text;">FF Score <span class="sort-indicator"></span></th>
                                <th data-column="lastonline" style="min-width: 130px; cursor: pointer; text-align: left; user-select: text;">Last online <span class="sort-indicator"></span></th>
                                <th data-column="lastupdated" style="min-width: 150px; cursor: pointer; text-align: left; user-select: text;">FFS Last Updated <span class="sort-indicator"></span></th>
                            </tr>
                        </thead>
                        <tbody>`;
            for (const memberID of memberIDs) {
                const id = String(memberID);
                const member = membersObject[id] || membersObject[memberID];
                if (!member) {
                    console.warn('Battle stats: skip row, no member object for id', id);
                    continue;
                }
                const fairFightScore = ffScores[id] || ffScores[memberID] || 'Unknown';
                const lastUpdatedTimestamp = lastUpdated[id] ?? lastUpdated[memberID];

                // Use FF Scouter's precise battle stats estimate instead of calculating
                const rawEstimatedStat = battleStatsEstimates[id] ?? battleStatsEstimates[memberID] ?? 'N/A';
                const nowUnix = Math.floor(Date.now() / 1000);
                const tornStatsSpy = tornStatsSpyByPlayer && typeof tornStatsSpyByPlayer === 'object' ? tornStatsSpyByPlayer[id] : null;
                const effectiveEstimatedStat = getBattleStatsEffectiveEstimate(rawEstimatedStat, tornStatsSpy, nowUnix);
                const displayEstimatedStat = (effectiveEstimatedStat !== 'N/A') ? Number(effectiveEstimatedStat).toLocaleString() : 'N/A';
                const showSpyBreakdown = tornStatsSpy && isBattleStatsTornStatsSpyFresh(tornStatsSpy, nowUnix);
                const strengthDisplay = showSpyBreakdown && tornStatsSpy.strength != null ? Number(tornStatsSpy.strength).toLocaleString() : '—';
                const defenseDisplay = showSpyBreakdown && tornStatsSpy.defense != null ? Number(tornStatsSpy.defense).toLocaleString() : '—';
                const speedDisplay = showSpyBreakdown && tornStatsSpy.speed != null ? Number(tornStatsSpy.speed).toLocaleString() : '—';
                const dexterityDisplay = showSpyBreakdown && tornStatsSpy.dexterity != null ? Number(tornStatsSpy.dexterity).toLocaleString() : '—';
                
                const lastUpdatedDate = lastUpdatedTimestamp 
                    ? formatRelativeTime(lastUpdatedTimestamp * 1000) 
                    : 'N/A';
                const lastOnlineDisplay = formatMemberLastOnlineDisplay(member);
                const lastOnlineSort = getMemberLastOnlineSortValue(member);

                tableHtml += `
                    <tr>
                        <td data-column="member"><a href="https://www.torn.com/profiles.php?XID=${id}" target="_blank" style="color: #FFD700; text-decoration: none;"${window.toolsMemberLinkAttrs(member.name, id)}>${window.toolsFormatMemberDisplayLabel({ name: member.name, id }, window.toolsGetShowMemberIdInBrackets())}</a></td>
                        <td data-column="level" data-value="${member.level === 'Unknown' ? -1 : member.level}">${member.level}</td>
                        <td data-column="stats" data-value="${effectiveEstimatedStat === 'N/A' ? -1 : effectiveEstimatedStat}">${displayEstimatedStat}</td>
                        <td data-column="strength" data-value="${showSpyBreakdown && tornStatsSpy.strength != null ? tornStatsSpy.strength : -1}">${strengthDisplay}</td>
                        <td data-column="defense" data-value="${showSpyBreakdown && tornStatsSpy.defense != null ? tornStatsSpy.defense : -1}">${defenseDisplay}</td>
                        <td data-column="speed" data-value="${showSpyBreakdown && tornStatsSpy.speed != null ? tornStatsSpy.speed : -1}">${speedDisplay}</td>
                        <td data-column="dexterity" data-value="${showSpyBreakdown && tornStatsSpy.dexterity != null ? tornStatsSpy.dexterity : -1}">${dexterityDisplay}</td>
                        <td data-column="ffscore" data-value="${fairFightScore === 'Unknown' ? -1 : fairFightScore}">${fairFightScore}</td>
                        <td data-column="lastonline" data-value="${lastOnlineSort}">${lastOnlineDisplay}</td>
                        <td data-column="lastupdated" data-value="${lastUpdatedTimestamp || 0}">${lastUpdatedDate}</td>
                    </tr>`;
            }
            tableHtml += `
                        </tbody>
                    </table>
                </div>`;
            resultsContainer.innerHTML = tableHtml;
            resultsContainer.style.display = 'block';
            wireBattleStatsActivityPeriodRadios(resultsContainer);
            const hasSpyPayloadInCache = Object.keys(tornStatsSpyByPlayer || {}).length > 0;
            setBattleStatsTornStatsColumnsVisible(battleStatsSpyMapHasFreshBreakdown(tornStatsSpyByPlayer));
            setBattleStatsEstimateHeaderLabel(hasSpyPayloadInCache);

            // Add sorting functionality (matching consumption tracker style)
            const table =
                getBattleStatsFactionScoutMembersTable() ||
                resultsContainer.querySelector('table#membersTable') ||
                resultsContainer.querySelector('table');
            if (!table) {
                console.error('Battle stats: members table missing after render');
                throw new Error('Battle stats table failed to render');
            }
            const headers = table.querySelectorAll('th[data-column]');
            let currentSortColumn = 'stats'; // Default sort column
            let currentSortDirection = 'desc'; // Default sort direction (biggest first)
            
            // Function to sort the table
            const sortTable = (column, direction) => {
                const tbody = table.querySelector('tbody');
                const rows = Array.from(tbody.querySelectorAll('tr'));
                
                // Update sort indicators
                headers.forEach(h => {
                    const indicator = h.querySelector('.sort-indicator');
                    const hColumn = h.getAttribute('data-column');
                    if (hColumn === column) {
                        indicator.textContent = direction === 'asc' ? ' ↑' : ' ↓';
                    } else {
                        indicator.textContent = '';
                    }
                });
                
                // Sort rows
                rows.sort((a, b) => {
                    const aCell = a.querySelector(`td[data-column="${column}"]`);
                    const bCell = b.querySelector(`td[data-column="${column}"]`);
                    
                    let aValue = aCell.getAttribute('data-value') || aCell.textContent;
                    let bValue = bCell.getAttribute('data-value') || bCell.textContent;
                    
                    if (column === 'member') {
                        aValue = aValue.toLowerCase();
                        bValue = bValue.toLowerCase();
                        if (aValue < bValue) return direction === 'asc' ? -1 : 1;
                        if (aValue > bValue) return direction === 'asc' ? 1 : -1;
                        return 0;
                    } else {
                        let aNum = parseFloat(aValue);
                        let bNum = parseFloat(bValue);
                        if (isNaN(aNum)) aNum = -1; // Treat non-numeric/N/A as lowest value
                        if (isNaN(bNum)) bNum = -1;

                        if (direction === 'desc') {
                            return bNum - aNum;
                        } else {
                            return aNum - bNum;
                        }
                    }
                });
                
                // Reorder rows
                rows.forEach(row => tbody.appendChild(row));
            };
            
            // Apply default sort (estimated stats, biggest first)
            sortTable(currentSortColumn, currentSortDirection);
            
            headers.forEach(header => {
                header.addEventListener('click', () => {
                    const column = header.getAttribute('data-column');
                    
                    // Update sort direction
                    if (currentSortColumn === column) {
                        currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
                    } else {
                        currentSortColumn = column;
                        currentSortDirection = 'asc';
                    }
                    
                    // Sort the table
                    sortTable(currentSortColumn, currentSortDirection);
                });
            });

            // Store data globally for activity comparison + enrich persist (needs full main-cache shape)
            window.battleStatsData = {
                memberIDs,
                membersArray,
                membersObject,
                tornData,
                ffData,
                ffScores,
                battleStatsEstimates,
                tornStatsSpyByPlayer,
                lastUpdated,
                factionName,
                factionID,
                myTotalStats
            };
            // Also store myTotalStats globally for easy access
            window.myTotalStats = myTotalStats;

            // Add Compare Activity button functionality (remove old listener first to prevent duplicates)
            const compareActivityBtn = document.getElementById('compareActivityBtn');
            if (compareActivityBtn) {
                // Clone and replace to remove all event listeners
                const newBtn = compareActivityBtn.cloneNode(true);
                compareActivityBtn.parentNode.replaceChild(newBtn, compareActivityBtn);
                
                if (!newBtn.disabled) {
                    // Button is enabled (VIP Level 1+)
                    newBtn.addEventListener('click', async () => {
                        const periodConfig = getBattleStatsActivityPeriodConfigFromUI();
                        await handleActivityComparison(memberIDs, membersObject, apiKey, factionName, factionID, periodConfig);
                    });
                } else {
                    // Button is disabled (needs VIP Level 1+)
                    newBtn.addEventListener('click', () => {
                        alert('This feature requires VIP Level 1 or higher.\n\nSend 10+ Xanax to Jimidy to unlock this feature.\n\nProfile: https://www.torn.com/profiles.php?XID=2935825');
                    });
                }
            }

            // Copy Table button functionality
            const copyTableBtn = document.getElementById('copyTableBtn');
            if (copyTableBtn) {
                copyTableBtn.addEventListener('click', async () => {
                    const table = getBattleStatsFactionScoutMembersTable() || resultsContainer.querySelector('table#membersTable');
                    await battleStatsCopyTableToClipboard(copyTableBtn, table, { factionTitle: factionName, excludeColumns: ['ffscore'] });
                });
            }

            const importTornStatsBtn = document.getElementById('importTornStatsBtn');
            if (importTornStatsBtn) {
                importTornStatsBtn.addEventListener('click', async () => {
                    const tornStatsApiKey =
                        typeof window.getApiSettingsTornStatsApiKey === 'function' ? window.getApiSettingsTornStatsApiKey() : '';
                    if (!tornStatsApiKey) {
                        showBattleStatsStyledModal('TornStats API Key Needed', [
                            'Add your Torn Stats API Key in API Settings, then try the import again. On tornstats.com, open General Settings and copy Torn Stats API Key (it starts with TS_).',
                            {
                                html: window.apiSettingsLinkHtml
                                    ? window.apiSettingsLinkHtml('Open API Settings')
                                    : 'Open API Settings from the Welcome panel.'
                            }
                        ]);
                        return;
                    }
                    importTornStatsBtn.disabled = true;
                    const prevText = importTornStatsBtn.textContent;
                    importTornStatsBtn.textContent = 'Importing…';
                    const progressContainer = document.getElementById('progressContainer');
                    const progressMessage = document.getElementById('progressMessage');
                    const progressPercentage = document.getElementById('progressPercentage');
                    const progressFill = document.getElementById('progressFill');
                    const progressDetails = document.getElementById('progressDetails');
                    const showTornStatsImportProgress = (pct, message, detail) => {
                        if (progressContainer) {
                            progressContainer.style.display = 'block';
                            try {
                                progressContainer.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                            } catch (e) { /* ignore */ }
                        }
                        const p = Math.min(100, Math.max(0, Math.round(Number(pct) || 0)));
                        if (progressMessage) progressMessage.textContent = message || 'Importing TornStats…';
                        if (progressPercentage) progressPercentage.textContent = `${p}%`;
                        if (progressFill) progressFill.style.width = `${p}%`;
                        if (progressDetails) progressDetails.textContent = detail || '';
                    };
                    const hideTornStatsImportProgress = () => {
                        if (progressContainer) progressContainer.style.display = 'none';
                    };
                    try {
                        const importedMap = await importBattleStatsTornStatsUserSpies(
                            tornStatsApiKey,
                            memberIDs,
                            ({ pct, message, detail }) => showTornStatsImportProgress(pct, message, detail)
                        );
                        const nowUnix = Math.floor(Date.now() / 1000);
                        const replacedEstimates = { ...(battleStatsEstimates || {}) };
                        const importedCount = Object.keys(importedMap).length;
                        let freshCount = 0;
                        let replacedCount = 0;
                        Object.entries(importedMap).forEach(([pid, spy]) => {
                            if (!spy || !isBattleStatsTornStatsSpyFresh(spy, nowUnix) || spy.total == null) return;
                            freshCount++;
                            if (replacedEstimates[pid] !== spy.total) replacedCount++;
                            replacedEstimates[pid] = spy.total;
                        });
                        battleStatsEstimates = replacedEstimates;
                        tornStatsSpyByPlayer = importedMap;
                        const bsState = window.battleStatsData || {};
                        bsState.battleStatsEstimates = replacedEstimates;
                        bsState.tornStatsSpyByPlayer = importedMap;
                        window.battleStatsData = bsState;
                        await setBattleStatsMainCache(factionID, {
                            tornData,
                            ffData,
                            factionName,
                            membersArray,
                            memberIDs,
                            membersObject,
                            ffScores,
                            battleStatsEstimates: replacedEstimates,
                            lastUpdated,
                            tornStatsSpyByPlayer: importedMap
                        });
                        refreshBattleStatsTableWithTornStats(importedMap, replacedEstimates);
                        showBattleStatsStyledModal('TornStats Import Complete', [
                            `Spies parsed: ${importedCount}`,
                            `Fresh (<=30 days): ${freshCount}`,
                            `Rows replaced: ${replacedCount}`
                        ]);
                    } catch (e) {
                        console.error('[Battle Stats] TornStats import failed', e);
                        showBattleStatsStyledModal('TornStats Import Failed', [
                            e && e.message ? e.message : 'Failed to import TornStats spies.',
                            {
                                html: window.apiSettingsLinkHtml
                                    ? window.apiSettingsLinkHtml('Check API Settings')
                                    : 'Check API Settings from the Welcome panel.'
                            }
                        ]);
                    } finally {
                        hideTornStatsImportProgress();
                        importTornStatsBtn.disabled = false;
                        importTornStatsBtn.textContent = prevText;
                    }
                });
            }

            document.getElementById('exportCsvBtn').addEventListener('click', () => {
                // 1. Create a list of members with all their data
                const memberExportData = memberIDs.map(memberID => {
                    const id = String(memberID);
                    const member = membersObject[id] || membersObject[memberID];
                    if (!member) return null;
                    const fairFightScore = ffScores[id] || ffScores[memberID] || 'Unknown';
                    const rawEstimatedStat = battleStatsEstimates[id] ?? battleStatsEstimates[memberID] ?? 'N/A';
                    const nowUnix = Math.floor(Date.now() / 1000);
                    const tornSpy = tornStatsSpyByPlayer && typeof tornStatsSpyByPlayer === 'object' ? tornStatsSpyByPlayer[id] : null;
                    const effectiveEstimatedStat = getBattleStatsEffectiveEstimate(rawEstimatedStat, tornSpy, nowUnix);
                    return {
                        memberID: id,
                        name: member.name,
                        fairFightScore,
                        rawEstimatedStat: effectiveEstimatedStat,
                        ...battleStatsFreshBreakdownFields(tornSpy, nowUnix)
                    };
                }).filter(Boolean);

                // 2. Sort the list by estimated stats, descending.
                memberExportData.sort((a, b) => {
                    const statA = a.rawEstimatedStat === 'N/A' ? -1 : a.rawEstimatedStat;
                    const statB = b.rawEstimatedStat === 'N/A' ? -1 : b.rawEstimatedStat;
                    return statB - statA;
                });

                const breakdownCsvColumns = battleStatsCsvColumnsWithData(memberExportData, BATTLE_STATS_BREAKDOWN_CSV_COLUMNS);
                const csvData = [
                    [`Faction: ${factionName}`],
                    [], // Blank row for spacing
                    ['Member', 'Estimated Stats', ...breakdownCsvColumns.map((col) => col.header)]
                ];
                
                memberExportData.forEach(data => {
                    const displayEstimatedStat = (data.rawEstimatedStat !== 'N/A') ? data.rawEstimatedStat.toLocaleString() : 'N/A';
                    const linkLabel = window.toolsFormatMemberDisplayLabel({ name: data.name, id: data.memberID }, window.toolsGetShowMemberIdInBrackets()).replace(/"/g, '""');
                    const memberLinkFormula = `=HYPERLINK("https://www.torn.com/profiles.php?XID=${data.memberID}", "${linkLabel}")`;

                    csvData.push([
                        memberLinkFormula,
                        displayEstimatedStat,
                        ...breakdownCsvColumns.map((col) => (
                            data[col.key] != null ? Number(data[col.key]).toLocaleString() : '—'
                        ))
                    ]);
                });
                
                const csvContent = csvData.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `faction_battle_stats_${factionID}_${new Date().toISOString().split('T')[0]}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                window.URL.revokeObjectURL(url);
            });

            // Add detailed stats collection functionality (remove old listener first to prevent duplicates)
            const collectDetailedStatsBtn = document.getElementById('collectDetailedStatsBtn');
            if (collectDetailedStatsBtn) {
                // Clone and replace to remove all event listeners
                const newBtn = collectDetailedStatsBtn.cloneNode(true);
                collectDetailedStatsBtn.parentNode.replaceChild(newBtn, collectDetailedStatsBtn);
                newBtn.addEventListener('click', () => {
                    handleDetailedStatsCollection(memberIDs, membersObject, ffScores, battleStatsEstimates, myTotalStats, factionName, factionID);
                });
            } else {
                console.error('Collect Detailed Stats button not found!');
            }
            
            // Compare Activity button listener already added above, skip duplicate
        } catch (error) {
            console.error("An error occurred:", error.message);
            const resultsContainer = document.getElementById('battle-stats-results');
            const errorDiv = document.createElement('div');
            errorDiv.className = 'error-message';
            const errorMessage = error && error.message ? String(error.message) : 'Unknown error';
            errorDiv.innerHTML = 'Error: ' + battleStatsEscapeHtml(errorMessage);
            if (errorMessage.indexOf('API Settings') !== -1 && window.apiSettingsLinkHtml) {
                errorDiv.innerHTML += '<br>' + window.apiSettingsLinkHtml('Open API Settings');
            }
            if (resultsContainer) {
                resultsContainer.innerHTML = '';
                resultsContainer.appendChild(errorDiv);
                resultsContainer.style.display = 'block';
            }
        } finally {
            spinner.style.display = 'none';
        }
    };

    // Helper function for rate limiting delays
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    /** When a timeplayed phase has zero API calls (cached), still advance the bar to the end of that half (0–50% / 50–100%). */
    function advanceBattleStatsActivityProgressSegmentEnd(progressPercentage, progressFill, segStart, segWidth) {
        const s = Math.max(0, Math.min(1, Number(segStart) || 0));
        const w = Math.max(0, Math.min(1, Number(segWidth) || 0));
        const pct = Math.min(100, Math.round((s + w) * 100));
        if (progressPercentage) progressPercentage.textContent = `${pct}%`;
        if (progressFill) progressFill.style.width = `${pct}%`;
    }
    
    // Function to fetch and compare activity data
    const handleActivityComparison = async (memberIDs, membersObject, apiKey, factionName, factionID, periodConfigIn) => {
        const periodConfig = periodConfigIn && periodConfigIn.periodDays != null && periodConfigIn.cacheKeySegment
            ? periodConfigIn
            : buildBattleStatsActivityPeriodConfig('3');
        // Prevent concurrent execution
        if (window.activityComparisonInProgress) {
            return;
        }
        window.activityComparisonInProgress = true;
        
        const spinner = document.getElementById('loading-spinner');
        const resultsContainer = document.getElementById('battle-stats-results');
        const progressContainer = document.getElementById('progressContainer');
        const progressMessage = document.getElementById('progressMessage');
        const progressPercentage = document.getElementById('progressPercentage');
        const progressFill = document.getElementById('progressFill');
        const progressDetails = document.getElementById('progressDetails');
        
        if (!spinner || !resultsContainer || !progressContainer) {
            console.error("Required elements missing for activity comparison");
            return;
        }

        // Hide results and show progress
        resultsContainer.style.display = 'none';
        spinner.style.display = 'none';
        
        // Show progress bar
        if (progressContainer) {
            progressContainer.style.display = 'block';
            if (progressMessage) progressMessage.textContent = 'Fetching activity data...';
            if (progressPercentage) progressPercentage.textContent = '0%';
            if (progressFill) progressFill.style.width = '0%';
            if (progressDetails) progressDetails.textContent = 'Preparing…';
        }
        
        try {
            // Same as “Compare to own faction”: do not block on v1 profile pulls before timeplayed — v2 /members
            // already supplies accountStartTimestamp when the API includes it.

            // Calculate timestamps based on selected period (exact days for custom)
            const periodDays = periodConfig.periodDays;
            const cacheKeySegment = periodConfig.cacheKeySegment;
            const fid = normalizeBattleStatsFactionId(factionID);
            const nowTimestamp = Math.floor(Date.now() / 1000);
            const pastTimestamp = Math.floor((Date.now() - (periodDays * 24 * 60 * 60 * 1000)) / 1000);
            const pastTimestampDay = Math.floor(pastTimestamp / 86400) * 86400; // same day = same cache key
            const dateKey = new Date().toISOString().split('T')[0]; // YYYY-MM-DD for "now" cache

            // Load from local cache (past + now blobs expire after BATTLE_STATS_ACTIVITY_MAX_TTL_MS)
            const pastCache = getBattleStatsActivityCache(
                BATTLE_STATS_ACTIVITY_PAST_PREFIX,
                `${fid}_${cacheKeySegment}_${pastTimestampDay}`,
                BATTLE_STATS_ACTIVITY_PAST_TTL_MS
            );
            const nowCache = getBattleStatsActivityCache(
                BATTLE_STATS_ACTIVITY_NOW_PREFIX,
                `${fid}_${dateKey}`,
                BATTLE_STATS_ACTIVITY_NOW_TTL_MS
            );

            const activityData = {};
            memberIDs.forEach(memberID => {
                const id = String(memberID);
                const member = membersObject[id] || membersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                activityData[id] = {};
                if (pastCache) {
                    const rawPast = pastCache[id] !== undefined ? pastCache[id] : pastCache[memberID];
                    const parsedPast = parsePastCacheEntry(rawPast, pastTimestamp, pastEff);
                    if (parsedPast) {
                        activityData[id][parsedPast.t] = parsedPast.v;
                    }
                }
                const nowVal = coerceCachedTimeplayedValue(nowCache?.[id] ?? nowCache?.[memberID]);
                if (nowVal != null) {
                    activityData[id][nowTimestamp] = nowVal;
                }
            });

            // Two timeplayed phases only on the bar: “now” → 0–50%, window start → 50–100% (same total work as before, split for UX).
            const nowRequests = [];
            const pastRequests = [];
            memberIDs.forEach((memberID) => {
                const id = String(memberID);
                const member = membersObject[id] || membersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                if (!hasActivityTimeplayedSnapshot(activityData, id, nowTimestamp)) {
                    nowRequests.push({
                        playerId: id,
                        timestamp: nowTimestamp,
                        url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${nowTimestamp}&key=${apiKey}`
                    });
                }
                if (!hasActivityTimeplayedSnapshot(activityData, id, pastEff)) {
                    pastRequests.push({
                        playerId: id,
                        timestamp: pastEff,
                        url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${pastEff}&key=${apiKey}`
                    });
                }
            });

            const activityOnSuccess = (data, request) => {
                const timeplayed = extractTimeplayedFromPersonalstatsResponse(data);
                const pid = String(request.playerId);
                if (timeplayed === null) {
                    console.warn(`Activity: could not parse timeplayed for player ${pid} at ts ${request.timestamp}`, data);
                    return;
                }
                if (!activityData[pid]) {
                    activityData[pid] = {};
                }
                activityData[pid][request.timestamp] = timeplayed;
            };
            const activityOnError = (error, request) => {
                console.error(`Error fetching activity for player ${request.playerId} at timestamp ${request.timestamp}:`, error);
            };

            const totalNeeded = nowRequests.length + pastRequests.length;
            if (progressMessage) progressMessage.textContent = 'Fetching activity (timeplayed)…';
            if (progressDetails && totalNeeded > 0) {
                progressDetails.textContent = `Timeplayed: ${totalNeeded} API call(s) from network (${memberIDs.length * 2 - totalNeeded} snapshot(s) from cache). Bar: today 0–50%, then window start 50–100%.`;
            } else if (progressDetails) {
                progressDetails.textContent = 'Timeplayed: all snapshots already in cache.';
            }

            if (nowRequests.length > 0) {
                await window.batchApiCallsWithRateLimit(nowRequests, {
                    progressMessage,
                    progressDetails,
                    progressPercentage,
                    progressFill,
                    progressSegmentStart: 0,
                    progressSegmentWidth: 0.5,
                    progressDetailsPrefix: 'Today (timeplayed): ',
                    onSuccess: activityOnSuccess,
                    onError: activityOnError
                });
            } else {
                advanceBattleStatsActivityProgressSegmentEnd(progressPercentage, progressFill, 0, 0.5);
            }

            if (pastRequests.length > 0) {
                await window.batchApiCallsWithRateLimit(pastRequests, {
                    progressMessage,
                    progressDetails,
                    progressPercentage,
                    progressFill,
                    progressSegmentStart: 0.5,
                    progressSegmentWidth: 0.5,
                    progressDetailsPrefix: 'Window start (timeplayed): ',
                    onSuccess: activityOnSuccess,
                    onError: activityOnError
                });
            } else {
                advanceBattleStatsActivityProgressSegmentEnd(progressPercentage, progressFill, 0.5, 0.5);
            }

            // Re-fetch only missing snapshots (small tail on the bar so it does not look like a third full pass).
            const totalActivityPasses = 1 + BATTLE_STATS_ACTIVITY_EXTRA_RETRY_ROUNDS;
            for (let retryRound = 0; retryRound < BATTLE_STATS_ACTIVITY_EXTRA_RETRY_ROUNDS; retryRound++) {
                const retryRequests = buildMissingTimeplayedRequests(memberIDs, activityData, nowTimestamp, pastTimestamp, apiKey, membersObject);
                if (retryRequests.length === 0) break;
                if (progressDetails) {
                    progressDetails.textContent = `Retrying ${retryRequests.length} missing snapshot(s) (pass ${retryRound + 2} of ${totalActivityPasses})…`;
                }
                await sleep(BATTLE_STATS_ACTIVITY_RETRY_BASE_DELAY_MS + retryRound * 1500);
                await window.batchApiCallsWithRateLimit(retryRequests, {
                    progressMessage,
                    progressDetails,
                    progressPercentage,
                    progressFill,
                    progressSegmentStart: 0.92,
                    progressSegmentWidth: 0.08,
                    progressDetailsPrefix: 'Retry: ',
                    onSuccess: activityOnSuccess,
                    onError: activityOnError
                });
            }

            const stillMissingCount = buildMissingTimeplayedRequests(memberIDs, activityData, nowTimestamp, pastTimestamp, apiKey, membersObject).length;
            if (stillMissingCount > 0) {
                console.warn(`Activity: after ${totalActivityPasses} pass(es), ${stillMissingCount} snapshot(s) still missing — those members show "-" until you run Check Activity again.`);
            }

            // Persist to local cache for next time (past: 1 week, now: 1 day)
            const pastDataToSave = {};
            const nowDataToSave = {};
            memberIDs.forEach(memberID => {
                const id = String(memberID);
                const member = membersObject[id] || membersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                if (hasActivityTimeplayedSnapshot(activityData, id, pastEff)) {
                    pastDataToSave[id] = { t: pastEff, v: activityData[id][pastEff] };
                }
                if (hasActivityTimeplayedSnapshot(activityData, id, nowTimestamp)) {
                    nowDataToSave[id] = activityData[id][nowTimestamp];
                }
            });
            if (Object.keys(pastDataToSave).length > 0) {
                mergeBattleStatsActivityCache(
                    BATTLE_STATS_ACTIVITY_PAST_PREFIX,
                    `${fid}_${cacheKeySegment}_${pastTimestampDay}`,
                    BATTLE_STATS_ACTIVITY_PAST_TTL_MS,
                    pastDataToSave
                );
            }
            if (Object.keys(nowDataToSave).length > 0) {
                mergeBattleStatsActivityCache(
                    BATTLE_STATS_ACTIVITY_NOW_PREFIX,
                    `${fid}_${dateKey}`,
                    BATTLE_STATS_ACTIVITY_NOW_TTL_MS,
                    nowDataToSave
                );
            }

            window.lastActivityFetchTime = Date.now();

            if (totalNeeded === 0 && progressContainer) {
                if (progressPercentage) progressPercentage.textContent = '100%';
                if (progressFill) progressFill.style.width = '100%';
                if (progressDetails) progressDetails.textContent = 'Activity data loaded from cache.';
            }

            // Hide progress bar
            if (progressContainer) {
                progressContainer.style.display = 'none';
            }
            
            // Calculate activity differences (current - X months ago) in hours.
            // If either snapshot is missing, use null — do not treat as 0 (that hid API failures as "0:00").
            const activityHours = {};
            memberIDs.forEach(memberID => {
                const id = String(memberID);
                const member = membersObject[id] || membersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                const currentRaw = activityData[id]?.[nowTimestamp];
                const pastRaw = activityData[id]?.[pastEff];
                const hasCurrent = typeof currentRaw === 'number' && !isNaN(currentRaw);
                const hasPast = typeof pastRaw === 'number' && !isNaN(pastRaw);
                if (!hasCurrent || !hasPast) {
                    activityHours[id] = null;
                    return;
                }
                const differenceSeconds = currentRaw - pastRaw;
                if (differenceSeconds < 0) {
                    console.warn(`Activity: negative delta for member ${id} (current < past); check API/cache.`);
                }
                activityHours[id] = Math.max(0, differenceSeconds) / 3600;
            });
            
            console.log('Activity data calculated:', activityHours);
            
            // Store timestamp of when this fetch completed for rate limit tracking
            window.lastActivityFetchTime = Date.now();
            
            window.battleStatsLastIncompleteActivityCount = memberIDs.filter(mid => activityHours[String(mid)] == null).length;
            
            // Get existing data for the table
            const battleStatsData = window.battleStatsData || {};
            const ffScores = battleStatsData.ffScores || {};
            const battleStatsEstimates = battleStatsData.battleStatsEstimates || {};
            const lastUpdated = battleStatsData.lastUpdated || {};
            
            // Update the table with activity column and create graph
            const activityTimestamps = {
                nowTimestamp,
                pastTimestamp,
                pastTimestampDay,
                dateKey,
                factionID,
                normalizedFactionId: fid,
                periodConfig,
                cacheKeySegment,
                periodDays
            };
            updateTableWithActivity(memberIDs, membersObject, activityHours, ffScores, battleStatsEstimates, lastUpdated, factionName, factionID, apiKey, periodConfig, activityTimestamps);
            
            spinner.style.display = 'none';
            
        } catch (error) {
            console.error('Error comparing activity:', error);
            alert('Error fetching activity data: ' + error.message);
            spinner.style.display = 'none';
            if (progressContainer) {
                progressContainer.style.display = 'none';
            }
        } finally {
            // Always clear the in-progress flag
            window.activityComparisonInProgress = false;
        }
    };
    
    // Function to update table with activity data and create graph
    const updateTableWithActivity = (memberIDs, membersObject, activityHours, ffScores, battleStatsEstimates, lastUpdated, factionName, factionID, apiKey, periodConfigIn = null, activityTimestamps = null) => {
        const periodConfig = periodConfigIn && periodConfigIn.periodDays != null && periodConfigIn.labelTitle
            ? periodConfigIn
            : buildBattleStatsActivityPeriodConfig('3');
        const resultsContainer = document.getElementById('battle-stats-results');
        if (!resultsContainer) return;
        
        // Sort members by activity (most active first)
        const sortedMemberIDs = [...memberIDs].sort((a, b) => {
            const idA = String(a);
            const idB = String(b);
            const activityA = activityHoursSortValue(activityHours[idA]);
            const activityB = activityHoursSortValue(activityHours[idB]);
            return activityB - activityA; // Descending (most active first)
        });
        
        const tornStatsSpyByPlayer = (window.battleStatsData && window.battleStatsData.tornStatsSpyByPlayer && typeof window.battleStatsData.tornStatsSpyByPlayer === 'object')
            ? window.battleStatsData.tornStatsSpyByPlayer
            : {};
        const activityNowUnix = Math.floor(Date.now() / 1000);
        const activityHasFreshBreakdown = battleStatsSpyMapHasFreshBreakdown(tornStatsSpyByPlayer, activityNowUnix);
        const activityHasSpyPayload = Object.keys(tornStatsSpyByPlayer).length > 0;

        const incompleteActivityMembers = window.battleStatsLastIncompleteActivityCount || 0;
        const incompleteActivityNotice = incompleteActivityMembers > 0
            ? `<p id="activity-incomplete-notice" style="text-align:center;color:#ffb74d;font-size:13px;margin:-8px 12px 16px;line-height:1.45;max-width:720px;margin-left:auto;margin-right:auto;">${incompleteActivityMembers} member(s) still show &quot;-&quot; after automatic retries — the API didn&apos;t return full timeplayed data for them. Use the <strong>↻</strong> button next to a dash to retry that member, or run <strong>Check Activity</strong> again.</p>`
            : '';
        
        let tableHtml = `
            <!-- Summary Section (NOT scrollable) -->
            <div style="margin-bottom: 20px;">
                <button id="exportCsvBtn" class="btn" style="background-color: #FFD700; color: #333; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">
                    Export to CSV
                </button>
                <button id="collectDetailedStatsBtn" class="btn" style="background-color: #4CAF50; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px;">
                    Collect Detailed Stats
                </button>
                <button id="compareActivityBtn" class="btn" style="background-color: #2196F3; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px; opacity: 0.7;" disabled>
                    Check Activity (Loaded)
                </button>
            </div>
            <h2 style="text-align: center; margin-bottom: 20px; color: var(--accent-color);">${factionName} - Activity & Stat Comparison (${periodConfig.labelTitle})</h2>
            ${incompleteActivityNotice}
            
            <!-- Activity Graph -->
            <div style="margin-bottom: 30px; background-color: var(--primary-color); border-radius: 8px; padding: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                    <h3 style="color: var(--accent-color); margin: 0;">Activity Graph (Most Active → Least Active)</h3>
                    <button id="compareOwnFactionBtn" class="btn" style="background-color: #9C27B0; color: white; border: none; padding: 8px 16px; border-radius: 5px; cursor: pointer;">
                        Compare to Own Faction
                    </button>
                </div>
                <div style="position: relative; height: 400px;">
                    <canvas id="activityGraph"></canvas>
                </div>
            </div>
            
            <div style="position: relative; margin-bottom: 5px;">
                <button type="button" id="copyTableBtn" class="btn" style="${BATTLE_STATS_COPY_BTN_STYLE}" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'" title="Copy table to clipboard (FF Score omitted)">
                    📋 Copy
                </button>
            </div>
            <!-- Table Wrapper (SCROLLABLE) -->
            <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                <table id="membersTable" style="min-width: ${activityHasFreshBreakdown ? 1320 : 860}px; font-size: 13px;">
                    <thead>
                        <tr>
                            <th data-column="member" style="min-width: 200px; cursor: pointer; text-align: left;">${window.toolsMemberColumnHeaderWrap('<span>Member <span class="sort-indicator"></span></span>', { align: 'flex-start' })}</th>
                            <th data-column="level" style="min-width: 80px; cursor: pointer; text-align: left;">Level <span class="sort-indicator"></span></th>
                            <th data-column="stats" style="min-width: 150px; cursor: pointer; text-align: left;">${activityHasSpyPayload ? 'Total Stats' : 'Estimated Stats'} <span class="sort-indicator"></span></th>
                            <th data-column="strength" style="min-width: 115px; cursor: pointer; text-align: left;">Strength <span class="sort-indicator"></span></th>
                            <th data-column="defense" style="min-width: 115px; cursor: pointer; text-align: left;">Defence <span class="sort-indicator"></span></th>
                            <th data-column="speed" style="min-width: 115px; cursor: pointer; text-align: left;">Speed <span class="sort-indicator"></span></th>
                            <th data-column="dexterity" style="min-width: 115px; cursor: pointer; text-align: left;">Dexterity <span class="sort-indicator"></span></th>
                            <th data-column="ffscore" style="min-width: 100px; cursor: pointer; text-align: left;">FF Score <span class="sort-indicator"></span></th>
                            <th data-column="activity" style="min-width: 120px; cursor: pointer; text-align: left;">Activity (Hours) <span class="sort-indicator">↓</span></th>
                            <th data-column="lastonline" style="min-width: 130px; cursor: pointer; text-align: left;">Last online <span class="sort-indicator"></span></th>
                            <th data-column="lastupdated" style="min-width: 150px; cursor: pointer; text-align: left;">FFS Last Updated <span class="sort-indicator"></span></th>
                        </tr>
                    </thead>
                    <tbody>`;
        
        for (const memberID of sortedMemberIDs) {
            const id = String(memberID);
            const member = membersObject[id] || membersObject[memberID];
            const fairFightScore = ffScores[id] || ffScores[memberID] || 'Unknown';
            const lastUpdatedTimestamp = lastUpdated[id] ?? lastUpdated[memberID];
            const activity = activityHours[id] ?? null;
            
            const rawEstimatedStat = battleStatsEstimates[id] || battleStatsEstimates[memberID] || 'N/A';
            const tornStatsSpy = tornStatsSpyByPlayer[id] || null;
            const breakdown = battleStatsFreshBreakdownFields(tornStatsSpy, activityNowUnix);
            const effectiveEstimatedStat = getBattleStatsEffectiveEstimate(rawEstimatedStat, tornStatsSpy, activityNowUnix);
            const displayEstimatedStat = (effectiveEstimatedStat !== 'N/A' && effectiveEstimatedStat != null)
                ? Number(effectiveEstimatedStat).toLocaleString()
                : 'N/A';
            const strengthDisplay = breakdown.strength != null ? Number(breakdown.strength).toLocaleString() : '—';
            const defenseDisplay = breakdown.defense != null ? Number(breakdown.defense).toLocaleString() : '—';
            const speedDisplay = breakdown.speed != null ? Number(breakdown.speed).toLocaleString() : '—';
            const dexterityDisplay = breakdown.dexterity != null ? Number(breakdown.dexterity).toLocaleString() : '—';
            
            const lastUpdatedDate = lastUpdatedTimestamp 
                ? formatRelativeTime(lastUpdatedTimestamp * 1000) 
                : 'N/A';
            const lastOnlineDisplay = formatMemberLastOnlineDisplay(member);
            const lastOnlineSort = getMemberLastOnlineSortValue(member);
            
            const displayActivity = typeof activity === 'number' ? formatHoursMinutes(activity) : '-';
            const activitySortValue = typeof activity === 'number' ? activity : -1e9;
            const activityCellInner = typeof activity === 'number'
                ? displayActivity
                : `<span class="activity-cell-wrap" style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;"><span>-</span><button type="button" class="btn activity-retry-btn" data-player-id="${id}" title="Fetch timeplayed for this member (both snapshots). Use if this row shows a dash after cache or a failed load." aria-label="Retry activity fetch for this member" style="padding:2px 8px;font-size:12px;line-height:1.2;min-width:auto;background:#1976D2;color:#fff;border:none;border-radius:4px;cursor:pointer;">↻</button></span>`;
            
            tableHtml += `
                <tr data-player-id="${id}">
                    <td data-column="member"><a href="https://www.torn.com/profiles.php?XID=${id}" target="_blank" style="color: #FFD700; text-decoration: none;"${window.toolsMemberLinkAttrs(member.name, id)}>${window.toolsFormatMemberDisplayLabel({ name: member.name, id }, window.toolsGetShowMemberIdInBrackets())}</a></td>
                    <td data-column="level" data-value="${member.level === 'Unknown' ? -1 : member.level}">${member.level}</td>
                    <td data-column="stats" data-value="${effectiveEstimatedStat === 'N/A' || effectiveEstimatedStat == null ? -1 : effectiveEstimatedStat}">${displayEstimatedStat}</td>
                    <td data-column="strength" data-value="${breakdown.strength != null ? breakdown.strength : -1}">${strengthDisplay}</td>
                    <td data-column="defense" data-value="${breakdown.defense != null ? breakdown.defense : -1}">${defenseDisplay}</td>
                    <td data-column="speed" data-value="${breakdown.speed != null ? breakdown.speed : -1}">${speedDisplay}</td>
                    <td data-column="dexterity" data-value="${breakdown.dexterity != null ? breakdown.dexterity : -1}">${dexterityDisplay}</td>
                    <td data-column="ffscore" data-value="${fairFightScore === 'Unknown' ? -1 : fairFightScore}">${fairFightScore}</td>
                    <td data-column="activity" data-value="${activitySortValue}">${activityCellInner}</td>
                    <td data-column="lastonline" data-value="${lastOnlineSort}">${lastOnlineDisplay}</td>
                    <td data-column="lastupdated" data-value="${lastUpdatedTimestamp || 0}">${lastUpdatedDate}</td>
                </tr>`;
        }
        
        tableHtml += `
                    </tbody>
                </table>
            </div>`;
        
        resultsContainer.innerHTML = tableHtml;
        resultsContainer.style.display = 'block';
        setBattleStatsTornStatsColumnsVisible(activityHasFreshBreakdown);
        setBattleStatsEstimateHeaderLabel(activityHasSpyPayload);
        
        // Store data for comparison (normalize sorted IDs to strings for consistent lookups)
        const sortedMemberIDsStr = sortedMemberIDs.map(id => String(id));
        window.currentActivityData = {
            sortedMemberIDs: sortedMemberIDsStr,
            membersObject,
            activityHours,
            factionName,
            factionID,
            ffScores,
            battleStatsEstimates,
            tornStatsSpyByPlayer,
            lastUpdated,
            periodConfig,
            activityTimestamps: activityTimestamps || window.currentActivityData?.activityTimestamps || null,
            myTotalStats: window.currentActivityData?.myTotalStats || window.battleStatsData?.myTotalStats || window.myTotalStats || 0
        };
        
        // Create activity graph - wait a bit for DOM to update
        setTimeout(() => {
            createActivityGraph(sortedMemberIDsStr, membersObject, activityHours, null, periodConfig.labelTitle);
        }, 100);
        
        // Add compare to own faction button functionality
        document.getElementById('compareOwnFactionBtn').addEventListener('click', async () => {
            await handleCompareToOwnFaction(apiKey, periodConfig);
        });
        
        // Add sorting functionality
        const table = document.getElementById('membersTable');
        const headers = table.querySelectorAll('th[data-column]');
        let currentSortColumn = 'activity'; // Default sort by activity
        let currentSortDirection = 'desc'; // Most active first
        
        const sortTable = (column, direction) => {
            const tbody = table.querySelector('tbody');
            const rows = Array.from(tbody.querySelectorAll('tr'));
            
            headers.forEach(h => {
                const indicator = h.querySelector('.sort-indicator');
                const hColumn = h.getAttribute('data-column');
                if (hColumn === column) {
                    indicator.textContent = direction === 'asc' ? ' ↑' : ' ↓';
                } else {
                    indicator.textContent = '';
                }
            });
            
            rows.sort((a, b) => {
                const aCell = a.querySelector(`td[data-column="${column}"]`);
                const bCell = b.querySelector(`td[data-column="${column}"]`);
                
                let aValue = aCell.getAttribute('data-value') || aCell.textContent;
                let bValue = bCell.getAttribute('data-value') || bCell.textContent;
                
                if (column === 'member') {
                    aValue = aValue.toLowerCase();
                    bValue = bValue.toLowerCase();
                    if (aValue < bValue) return direction === 'asc' ? -1 : 1;
                    if (aValue > bValue) return direction === 'asc' ? 1 : -1;
                    return 0;
                } else {
                    let aNum = parseFloat(aValue);
                    let bNum = parseFloat(bValue);
                    if (isNaN(aNum)) aNum = -1;
                    if (isNaN(bNum)) bNum = -1;
                    
                    if (direction === 'desc') {
                        return bNum - aNum;
                    } else {
                        return aNum - bNum;
                    }
                }
            });
            
            rows.forEach(row => tbody.appendChild(row));
        };
        
        sortTable(currentSortColumn, currentSortDirection);
        
        headers.forEach(header => {
            header.addEventListener('click', () => {
                const column = header.getAttribute('data-column');
                
                if (currentSortColumn === column) {
                    currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
                } else {
                    currentSortColumn = column;
                    currentSortDirection = 'asc';
                }
                
                sortTable(currentSortColumn, currentSortDirection);
            });
        });
        
        // Re-attach event listeners
        document.getElementById('exportCsvBtn').addEventListener('click', () => {
            const exportRows = sortedMemberIDsStr.map(memberID => {
                const id = String(memberID);
                const member = membersObject[id] || membersObject[memberID];
                const fairFightScore = ffScores[id] || ffScores[memberID] || 'Unknown';
                const rawEstimatedStat = battleStatsEstimates[id] || battleStatsEstimates[memberID] || 'N/A';
                const tornSpy = tornStatsSpyByPlayer[id] || null;
                const effectiveEstimatedStat = getBattleStatsEffectiveEstimate(rawEstimatedStat, tornSpy, activityNowUnix);
                const displayEstimatedStat = (effectiveEstimatedStat !== 'N/A' && effectiveEstimatedStat != null)
                    ? Number(effectiveEstimatedStat).toLocaleString()
                    : 'N/A';
                const lastUpdatedTimestamp = lastUpdated[id] ?? lastUpdated[memberID];
                const lastUpdatedDate = lastUpdatedTimestamp
                    ? new Date(lastUpdatedTimestamp * 1000).toLocaleString()
                    : 'N/A';
                const act = activityHours[id];
                const activity = typeof act === 'number' ? formatHoursMinutes(act) : '-';
                const lastOnlineCsv = formatMemberLastOnlineDisplay(member);
                return {
                    id,
                    member,
                    fairFightScore,
                    displayEstimatedStat,
                    activity,
                    lastOnlineCsv,
                    lastUpdatedDate,
                    ...battleStatsFreshBreakdownFields(tornSpy, activityNowUnix)
                };
            });
            const breakdownCsvColumns = battleStatsCsvColumnsWithData(exportRows, BATTLE_STATS_BREAKDOWN_CSV_COLUMNS);
            const headers = [
                'Member',
                'Level',
                activityHasSpyPayload ? 'Total Stats' : 'Estimated Stats',
                ...breakdownCsvColumns.map((col) => col.header),
                'FF Score',
                'Activity (Hours)',
                'Last online',
                'FFS Last Updated'
            ];
            let csvContent = headers.join(',') + '\r\n';

            exportRows.forEach((row) => {
                const breakdownCells = breakdownCsvColumns.map((col) => {
                    const value = row[col.key] != null ? Number(row[col.key]).toLocaleString() : '—';
                    return `"${value}"`;
                }).join(',');
                const breakdownPrefix = breakdownCells ? `${breakdownCells},` : '';
                csvContent += `${window.toolsCsvMemberCell({ name: row.member.name, id: row.id })},${row.member.level},"${row.displayEstimatedStat}",${breakdownPrefix}${row.fairFightScore},${row.activity},"${String(row.lastOnlineCsv).replace(/"/g, '""')}","${row.lastUpdatedDate}"\r\n`;
            });
            
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `faction_battle_stats_activity_${factionID}_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        });
        
        // Re-attach Collect Detailed Stats button listener
        const collectDetailedStatsBtn = document.getElementById('collectDetailedStatsBtn');
        if (collectDetailedStatsBtn) {
            // Clone and replace to remove all event listeners
            const newBtn = collectDetailedStatsBtn.cloneNode(true);
            collectDetailedStatsBtn.parentNode.replaceChild(newBtn, collectDetailedStatsBtn);
            newBtn.addEventListener('click', () => {
                const data = window.currentActivityData;
                if (data) {
                    handleDetailedStatsCollection(
                        data.sortedMemberIDs, 
                        data.membersObject, 
                        data.ffScores, 
                        data.battleStatsEstimates, 
                        data.myTotalStats || 0, 
                        data.factionName, 
                        data.factionID
                    );
                } else {
                    console.error('Activity data not found');
                }
            });
        }

        const copyTableBtnAct = document.getElementById('copyTableBtn');
        if (copyTableBtnAct) {
            copyTableBtnAct.addEventListener('click', async () => {
                const tbl = document.getElementById('membersTable');
                await battleStatsCopyTableToClipboard(copyTableBtnAct, tbl, {
                    factionTitle: `${factionName} (${periodConfig.labelTitle})`,
                    excludeColumns: ['ffscore']
                });
            });
        }
    };
    
    // Function to compare to own faction
    const handleCompareToOwnFaction = async (apiKey, periodConfigOverride = null) => {
        const compareBtn = document.getElementById('compareOwnFactionBtn');
        const progressContainer = document.getElementById('progressContainer');
        const progressMessage = document.getElementById('progressMessage');
        const progressPercentage = document.getElementById('progressPercentage');
        const progressFill = document.getElementById('progressFill');
        const progressDetails = document.getElementById('progressDetails');
        const resultsContainer = document.getElementById('battle-stats-results');
        const spinner = document.getElementById('loading-spinner');
        const loadingTextEl = spinner && spinner.querySelector('.loading-text');
        
        if (!compareBtn || !progressContainer) {
            console.error("Required elements missing for comparison");
            return;
        }
        
        const currentData = window.currentActivityData;
        const periodConfig = (periodConfigOverride && periodConfigOverride.periodDays != null && periodConfigOverride.cacheKeySegment)
            ? periodConfigOverride
            : (currentData && currentData.periodConfig)
            || (currentData && currentData.periodMonths != null
                ? buildBattleStatsActivityPeriodConfig(currentData.periodMonths === 1 ? '1' : '3')
                : buildBattleStatsActivityPeriodConfig('3'));
        const cacheKeySegment = periodConfig.cacheKeySegment;
        const periodDays = periodConfig.periodDays;
        
        // Same UX as Check Activity: spinner for roster + profile prep; progress bar only for timeplayed (0–50% today, 50–100% window).
        compareBtn.disabled = true;
        compareBtn.textContent = 'Fetching Own Faction...';
        progressContainer.style.display = 'none';
        if (resultsContainer) resultsContainer.style.display = 'none';
        if (spinner) {
            spinner.style.display = 'block';
            if (loadingTextEl) loadingTextEl.textContent = 'Loading your faction roster';
        }
        
        try {
            // Get user's faction ID
            const userData = await getUserData(apiKey);
            if (!userData || !userData.factionId) {
                alert('Unable to get your faction ID. Please ensure your API key has access to faction information.');
                compareBtn.disabled = false;
                compareBtn.textContent = 'Compare to Own Faction';
                if (spinner) spinner.style.display = 'none';
                if (loadingTextEl) loadingTextEl.textContent = 'Fetching data';
                return;
            }
            
            const ownFactionId = userData.factionId;
            const ownFactionName = userData.factionName || `Faction ${ownFactionId}`;
            
            if (loadingTextEl) loadingTextEl.textContent = `Fetching members — ${ownFactionName}`;
            
            // Fetch own faction members
            const factionMembersUrl = `https://api.torn.com/v2/faction/${ownFactionId}/members?striptags=true&key=${apiKey}`;
            const membersResponse = await fetch(factionMembersUrl);
            const membersData = await membersResponse.json();
            
            if (membersData.error) {
                throw new Error(`Error fetching faction members: ${membersData.error.error}`);
            }
            
            const ownMembersArray = membersData.members || [];
            const ownMemberIDs = ownMembersArray.map(member => member.id.toString());
            const ownMembersObject = buildBattleStatsMembersObject(ownMembersArray);
            
            console.log(`Fetched ${ownMemberIDs.length} members from own faction`);
            
            // Same path as Check Activity after roster: no extra v1 profile pass — v2 /members already fills
            // accountStartTimestamp where available; go straight to cache + timeplayed (avoids a long 0% stall).
            if (spinner) spinner.style.display = 'none';
            progressContainer.style.display = 'block';
            if (progressMessage) progressMessage.textContent = 'Fetching activity data...';
            if (progressPercentage) progressPercentage.textContent = '0%';
            if (progressFill) progressFill.style.width = '0%';
            if (progressDetails) progressDetails.textContent = 'Preparing…';
            
            // Fetch activity data for own faction (same window + cache key segment as viewed faction)
            const ownFid = normalizeBattleStatsFactionId(ownFactionId);
            const nowTimestamp = Math.floor(Date.now() / 1000);
            const pastTimestamp = Math.floor((Date.now() - (periodDays * 24 * 60 * 60 * 1000)) / 1000);
            const pastTimestampDay = Math.floor(pastTimestamp / 86400) * 86400;
            const dateKey = new Date().toISOString().split('T')[0];

            const pastCache = getBattleStatsActivityCache(
                BATTLE_STATS_ACTIVITY_PAST_PREFIX,
                `${ownFid}_${cacheKeySegment}_${pastTimestampDay}`,
                BATTLE_STATS_ACTIVITY_PAST_TTL_MS
            );
            const nowCache = getBattleStatsActivityCache(
                BATTLE_STATS_ACTIVITY_NOW_PREFIX,
                `${ownFid}_${dateKey}`,
                BATTLE_STATS_ACTIVITY_NOW_TTL_MS
            );

            const ownActivityData = {};
            ownMemberIDs.forEach(memberID => {
                const id = String(memberID);
                const member = ownMembersObject[id] || ownMembersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                ownActivityData[id] = {};
                if (pastCache) {
                    const rawPast = pastCache[id] !== undefined ? pastCache[id] : pastCache[memberID];
                    const parsedPast = parsePastCacheEntry(rawPast, pastTimestamp, pastEff);
                    if (parsedPast) {
                        ownActivityData[id][parsedPast.t] = parsedPast.v;
                    }
                }
                const ownNowVal = coerceCachedTimeplayedValue(nowCache?.[id] ?? nowCache?.[memberID]);
                if (ownNowVal != null) {
                    ownActivityData[id][nowTimestamp] = ownNowVal;
                }
            });

            const ownNowRequests = [];
            const ownPastRequests = [];
            ownMemberIDs.forEach((memberID) => {
                const id = String(memberID);
                const member = ownMembersObject[id] || ownMembersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                if (!hasActivityTimeplayedSnapshot(ownActivityData, id, nowTimestamp)) {
                    ownNowRequests.push({
                        playerId: id,
                        timestamp: nowTimestamp,
                        url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${nowTimestamp}&key=${apiKey}`
                    });
                }
                if (!hasActivityTimeplayedSnapshot(ownActivityData, id, pastEff)) {
                    ownPastRequests.push({
                        playerId: id,
                        timestamp: pastEff,
                        url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${pastEff}&key=${apiKey}`
                    });
                }
            });

            const ownOnSuccess = (data, request) => {
                const timeplayed = extractTimeplayedFromPersonalstatsResponse(data);
                const pid = String(request.playerId);
                if (timeplayed === null) {
                    console.warn(`Activity (own faction): could not parse timeplayed for ${pid} at ts ${request.timestamp}`, data);
                    return;
                }
                if (!ownActivityData[pid]) {
                    ownActivityData[pid] = {};
                }
                ownActivityData[pid][request.timestamp] = timeplayed;
            };
            const ownOnError = (error, request) => {
                console.error(`Error fetching activity for own faction member ${request.playerId}:`, error);
            };

            const ownTotalNeeded = ownNowRequests.length + ownPastRequests.length;
            if (progressMessage) progressMessage.textContent = 'Fetching activity (timeplayed)…';
            if (progressDetails && ownTotalNeeded > 0) {
                progressDetails.textContent = `Timeplayed: ${ownTotalNeeded} API call(s) from network (${ownMemberIDs.length * 2 - ownTotalNeeded} snapshot(s) from cache). Bar: today 0–50%, then window start 50–100%.`;
            } else if (progressDetails) {
                progressDetails.textContent = 'Timeplayed: all snapshots already in cache.';
            }

            if (ownNowRequests.length > 0) {
                await window.batchApiCallsWithRateLimit(ownNowRequests, {
                    progressMessage,
                    progressDetails,
                    progressPercentage,
                    progressFill,
                    progressSegmentStart: 0,
                    progressSegmentWidth: 0.5,
                    progressDetailsPrefix: 'Today (timeplayed): ',
                    onSuccess: ownOnSuccess,
                    onError: ownOnError
                });
            } else {
                advanceBattleStatsActivityProgressSegmentEnd(progressPercentage, progressFill, 0, 0.5);
            }

            if (ownPastRequests.length > 0) {
                await window.batchApiCallsWithRateLimit(ownPastRequests, {
                    progressMessage,
                    progressDetails,
                    progressPercentage,
                    progressFill,
                    progressSegmentStart: 0.5,
                    progressSegmentWidth: 0.5,
                    progressDetailsPrefix: 'Window start (timeplayed): ',
                    onSuccess: ownOnSuccess,
                    onError: ownOnError
                });
            } else {
                advanceBattleStatsActivityProgressSegmentEnd(progressPercentage, progressFill, 0.5, 0.5);
            }

            const totalOwnPasses = 1 + BATTLE_STATS_ACTIVITY_EXTRA_RETRY_ROUNDS;
            for (let retryRound = 0; retryRound < BATTLE_STATS_ACTIVITY_EXTRA_RETRY_ROUNDS; retryRound++) {
                const retryOwn = buildMissingTimeplayedRequests(ownMemberIDs, ownActivityData, nowTimestamp, pastTimestamp, apiKey, ownMembersObject);
                if (retryOwn.length === 0) break;
                if (progressDetails) {
                    progressDetails.textContent = `Retrying ${retryOwn.length} missing snapshot(s) (pass ${retryRound + 2} of ${totalOwnPasses})…`;
                }
                await sleep(BATTLE_STATS_ACTIVITY_RETRY_BASE_DELAY_MS + retryRound * 1500);
                await window.batchApiCallsWithRateLimit(retryOwn, {
                    progressMessage,
                    progressDetails,
                    progressPercentage,
                    progressFill,
                    progressSegmentStart: 0.92,
                    progressSegmentWidth: 0.08,
                    progressDetailsPrefix: 'Retry: ',
                    onSuccess: ownOnSuccess,
                    onError: ownOnError
                });
            }

            if (ownTotalNeeded === 0) {
                if (progressPercentage) progressPercentage.textContent = '100%';
                if (progressFill) progressFill.style.width = '100%';
            }

            // Persist to cache for next time
            const pastDataToSave = {};
            const nowDataToSave = {};
            ownMemberIDs.forEach(memberID => {
                const id = String(memberID);
                const member = ownMembersObject[id] || ownMembersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                if (hasActivityTimeplayedSnapshot(ownActivityData, id, pastEff)) {
                    pastDataToSave[id] = { t: pastEff, v: ownActivityData[id][pastEff] };
                }
                if (hasActivityTimeplayedSnapshot(ownActivityData, id, nowTimestamp)) {
                    nowDataToSave[id] = ownActivityData[id][nowTimestamp];
                }
            });
            if (Object.keys(pastDataToSave).length > 0) {
                mergeBattleStatsActivityCache(
                    BATTLE_STATS_ACTIVITY_PAST_PREFIX,
                    `${ownFid}_${cacheKeySegment}_${pastTimestampDay}`,
                    BATTLE_STATS_ACTIVITY_PAST_TTL_MS,
                    pastDataToSave
                );
            }
            if (Object.keys(nowDataToSave).length > 0) {
                mergeBattleStatsActivityCache(
                    BATTLE_STATS_ACTIVITY_NOW_PREFIX,
                    `${ownFid}_${dateKey}`,
                    BATTLE_STATS_ACTIVITY_NOW_TTL_MS,
                    nowDataToSave
                );
            }

            // Calculate own faction activity hours (null if either snapshot missing)
            const ownActivityHours = {};
            console.log('Calculating activity hours - nowTimestamp:', nowTimestamp, 'pastTimestamp:', pastTimestamp, 'periodDays:', periodDays, 'cacheKeySegment:', cacheKeySegment);
            ownMemberIDs.forEach(memberID => {
                const id = String(memberID);
                const member = ownMembersObject[id] || ownMembersObject[memberID];
                const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);
                const currentRaw = ownActivityData[id]?.[nowTimestamp];
                const pastRaw = ownActivityData[id]?.[pastEff];
                const hasCurrent = typeof currentRaw === 'number' && !isNaN(currentRaw);
                const hasPast = typeof pastRaw === 'number' && !isNaN(pastRaw);
                if (!hasCurrent || !hasPast) {
                    ownActivityHours[id] = null;
                    return;
                }
                const differenceSeconds = currentRaw - pastRaw;
                ownActivityHours[id] = Math.max(0, differenceSeconds) / 3600;
            });
            
            console.log('Calculated own faction activity hours:', ownActivityHours);
            
            // Sort own faction members by activity (most active first) for FF Scouter fetch
            const ownSortedMemberIDs = [...ownMemberIDs].sort((a, b) => {
                const idA = String(a);
                const idB = String(b);
                const activityA = activityHoursSortValue(ownActivityHours[idA]);
                const activityB = activityHoursSortValue(ownActivityHours[idB]);
                return activityB - activityA;
            });
            
            progressContainer.style.display = 'none';
            if (spinner) {
                spinner.style.display = 'block';
                if (loadingTextEl) loadingTextEl.textContent = 'Fetching estimated stats (FF Scouter) for your faction';
            }
            
            // Fetch FF Scouter data for own faction members to get estimated stats
            const ownFactionMemberIDs = ownSortedMemberIDs.map(id => String(id));
            const ffScouterApiKey = getFfScouterApiKey(apiKey);
            if (!ffScouterApiKey) throw new Error('FFScouter API key missing. Open API Settings and add a FFScouter key, or add a registered Torn API key.');
            const ffScouterUrl = `https://ffscouter.com/api/v1/get-stats?key=${encodeURIComponent(ffScouterApiKey)}&targets=`;
            console.log(`Fetching FF Scouter data for ${ownFactionMemberIDs.length} own faction members...`);
            const ownFfData = await fetchInParallelChunks(ffScouterUrl, ownFactionMemberIDs, 200, 3, 1000);
            
            const ownFfScores = {};
            const ownBattleStatsEstimates = {};
            ownFfData.forEach(player => {
                if (player.fair_fight) {
                    ownFfScores[player.player_id] = player.fair_fight;
                    ownBattleStatsEstimates[player.player_id] = player.bs_estimate;
                }
            });
            
            console.log('Fetched estimated stats for own faction:', ownBattleStatsEstimates);
            
            if (spinner) {
                spinner.style.display = 'none';
                if (loadingTextEl) loadingTextEl.textContent = 'Fetching data';
            }
            
            // Get current activity data
            if (!currentData) {
                throw new Error('Current activity data not found');
            }
            
            // Update graph and table with both datasets
            updateGraphWithComparison(currentData, ownMembersObject, ownActivityHours, ownFactionName, apiKey, periodConfig, ownBattleStatsEstimates);
            
            progressContainer.style.display = 'none';
            compareBtn.disabled = false;
            compareBtn.textContent = 'Comparison Loaded';
            compareBtn.style.opacity = '0.7';
            
        } catch (error) {
            console.error('Error comparing to own faction:', error);
            alert('Error fetching own faction data: ' + error.message);
            compareBtn.disabled = false;
            compareBtn.textContent = 'Compare to Own Faction';
            progressContainer.style.display = 'none';
            if (spinner) {
                spinner.style.display = 'none';
                if (loadingTextEl) loadingTextEl.textContent = 'Fetching data';
            }
        }
    };
    
    const syncComparisonGraphModeButtons = () => {
        const mode = window.comparisonGraphContext?.mode || 'activity';
        const ignoreTop = Math.max(0, parseInt(window.comparisonGraphContext?.ignoreTopCount || 0, 10) || 0);
        const a = document.getElementById('comparison-graph-mode-activity');
        const s = document.getElementById('comparison-graph-mode-stats');
        const cls = 'comparison-graph-mode-btn';
        const on = `${cls} ${cls}--active`;
        const off = `${cls} ${cls}--inactive`;
        if (a && s) {
            if (mode === 'activity') {
                a.className = on;
                s.className = off;
            } else {
                s.className = on;
                a.className = off;
            }
        }
        const sub = document.getElementById('comparison-graph-x-subtitle');
        if (sub) {
            const base = mode === 'stats'
                ? 'Each faction ranked by estimated stats (highest → lowest); paired by rank.'
                : 'Each faction ranked by activity (most → least); paired by rank.';
            sub.textContent = ignoreTop > 0 ? `${base} Top ${ignoreTop} ignored.` : base;
        }
    };

    /** Line chart for Compare to Own Faction: Activity (hours) vs Stats (FF Scouter estimates). */
    const renderComparisonChartFromContext = (mode) => {
        const g = window.comparisonGraphContext;
        if (!g) return;
        const canvas = document.getElementById('activityGraph');
        if (!canvas) {
            console.error('Canvas element not found');
            return;
        }
        const ctx = canvas.getContext('2d');
        if (window.activityChart) window.activityChart.destroy();

        const isStats = mode === 'stats';
        const ignoreTopCount = Math.max(0, parseInt(g.ignoreTopCount || 0, 10) || 0);
        const rawLabels = isStats ? g.labelsStats : g.labelsActivity;
        const rawCurrentFactionData = isStats ? g.currentFactionDataStats : g.currentFactionDataActivity;
        const rawOwnFactionData = isStats ? g.ownFactionDataStats : g.ownFactionDataActivity;
        const labels = rawLabels.slice(ignoreTopCount);
        const currentFactionData = rawCurrentFactionData.slice(ignoreTopCount);
        const ownFactionData = rawOwnFactionData.slice(ignoreTopCount);
        const { currentFactionName, ownFactionName, labelTitle } = g;

        const currentLabel = isStats ? `${currentFactionName} (est. stats)` : `${currentFactionName} (${labelTitle})`;
        const ownLabel = isStats ? `${ownFactionName} (est. stats)` : `${ownFactionName} (${labelTitle})`;

        window.activityChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: currentLabel,
                        data: currentFactionData,
                        borderColor: '#ffd700',
                        backgroundColor: 'rgba(255, 215, 0, 0.1)',
                        borderWidth: 2,
                        fill: false,
                        tension: 0.4,
                        pointRadius: 3,
                        pointHoverRadius: 5,
                        pointBackgroundColor: '#ffd700',
                        pointBorderColor: '#fff',
                        pointBorderWidth: 1
                    },
                    {
                        label: ownLabel,
                        data: ownFactionData,
                        borderColor: '#9C27B0',
                        backgroundColor: 'rgba(156, 39, 176, 0.1)',
                        borderWidth: 2,
                        fill: false,
                        tension: 0.4,
                        pointRadius: 3,
                        pointHoverRadius: 5,
                        pointBackgroundColor: '#9C27B0',
                        pointBorderColor: '#fff',
                        pointBorderWidth: 1
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            color: '#fff',
                            font: { size: 12, weight: 'bold' },
                            usePointStyle: true,
                            padding: 10
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        titleColor: '#ffd700',
                        bodyColor: '#fff',
                        borderColor: '#ffd700',
                        borderWidth: 1,
                        callbacks: {
                            label: function(context) {
                                const y = context.parsed.y;
                                if (y == null || (typeof y === 'number' && isNaN(y))) {
                                    return `${context.dataset.label}: incomplete`;
                                }
                                if (isStats) {
                                    return `${context.dataset.label}: ${Math.round(y).toLocaleString()}`;
                                }
                                return `${context.dataset.label}: ${formatHoursMinutes(y)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        title: {
                            display: true,
                            text: isStats ? 'Players (Highest stats → Lowest)' : 'Players (Most Active → Least Active)',
                            color: '#fff',
                            font: { size: 14, weight: 'bold' }
                        },
                        ticks: {
                            color: '#fff',
                            font: { size: 10 },
                            maxRotation: 45,
                            minRotation: 45
                        },
                        grid: { color: 'rgba(255, 255, 255, 0.1)' }
                    },
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: isStats ? 'Estimated stats' : 'Activity (Hours)',
                            color: '#fff',
                            font: { size: 14, weight: 'bold' }
                        },
                        ticks: isStats
                            ? { color: '#fff' }
                            : { color: '#fff', stepSize: 50 },
                        grid: { color: 'rgba(255, 255, 255, 0.1)' }
                    }
                }
            }
        });
    };

    window.setComparisonGraphMode = (mode) => {
        if (!window.comparisonGraphContext) return;
        if (mode !== 'activity' && mode !== 'stats') return;
        window.comparisonGraphContext.mode = mode;
        renderComparisonChartFromContext(mode);
        syncComparisonGraphModeButtons();
    };

    // Function to update graph and table with comparison data
    const updateGraphWithComparison = (currentData, ownMembersObject, ownActivityHours, ownFactionName, apiKey, periodConfigIn = null, ownBattleStatsEstimates = {}) => {
        const periodConfig = periodConfigIn && periodConfigIn.labelTitle
            ? periodConfigIn
            : resolvePeriodConfigFromActivityContext(currentData);
        const labelTitle = periodConfig.labelTitle;

        const battleStatsDataForTable = window.battleStatsData || {};
        const currentBattleStatsEstimates = battleStatsDataForTable.battleStatsEstimates || {};

        // Sort each faction's players separately by activity (most active to least active)
        const ownSortedMemberIDs = Object.keys(ownActivityHours).sort((a, b) => {
            const activityA = activityHoursSortValue(ownActivityHours[a]);
            const activityB = activityHoursSortValue(ownActivityHours[b]);
            return activityB - activityA;
        });

        // Rank by estimated stats (highest first) for the stats comparison view
        const currentSortedByStats = [...currentData.sortedMemberIDs].sort((a, b) => {
            const sa = getEstimatedBattleStatNumber(currentBattleStatsEstimates, a);
            const sb = getEstimatedBattleStatNumber(currentBattleStatsEstimates, b);
            if (isNaN(sa) && isNaN(sb)) return 0;
            if (isNaN(sa)) return 1;
            if (isNaN(sb)) return -1;
            return sb - sa;
        });
        const ownSortedByStats = Object.keys(ownActivityHours).sort((a, b) => {
            const sa = getEstimatedBattleStatNumber(ownBattleStatsEstimates, a);
            const sb = getEstimatedBattleStatNumber(ownBattleStatsEstimates, b);
            if (isNaN(sa) && isNaN(sb)) return 0;
            if (isNaN(sa)) return 1;
            if (isNaN(sb)) return -1;
            return sb - sa;
        });

        const maxPositionsActivity = Math.max(currentData.sortedMemberIDs.length, ownSortedMemberIDs.length);
        const labelsActivity = Array.from({ length: maxPositionsActivity }, (_, i) => {
            const position = i + 1;
            const selectedFactionName = currentData.sortedMemberIDs[i]
                ? (currentData.membersObject[currentData.sortedMemberIDs[i]]?.name || `Player ${currentData.sortedMemberIDs[i]}`)
                : null;
            const ownFactionNameAtPos = ownSortedMemberIDs[i]
                ? (ownMembersObject[ownSortedMemberIDs[i]]?.name || ownMembersObject[parseInt(ownSortedMemberIDs[i], 10)]?.name || `Player ${ownSortedMemberIDs[i]}`)
                : null;
            if (selectedFactionName && ownFactionNameAtPos) {
                return `${position} (${selectedFactionName} vs ${ownFactionNameAtPos})`;
            }
            if (selectedFactionName) return `${position} (${selectedFactionName})`;
            if (ownFactionNameAtPos) return `${position} (${ownFactionNameAtPos})`;
            return `Position ${position}`;
        });

        const maxPositionsStats = Math.max(currentSortedByStats.length, ownSortedByStats.length);
        const labelsStats = Array.from({ length: maxPositionsStats }, (_, i) => {
            const position = i + 1;
            const selectedFactionName = currentSortedByStats[i]
                ? (currentData.membersObject[currentSortedByStats[i]]?.name || `Player ${currentSortedByStats[i]}`)
                : null;
            const ownFactionNameAtPos = ownSortedByStats[i]
                ? (ownMembersObject[ownSortedByStats[i]]?.name || ownMembersObject[parseInt(ownSortedByStats[i], 10)]?.name || `Player ${ownSortedByStats[i]}`)
                : null;
            if (selectedFactionName && ownFactionNameAtPos) {
                return `${position} (${selectedFactionName} vs ${ownFactionNameAtPos})`;
            }
            if (selectedFactionName) return `${position} (${selectedFactionName})`;
            if (ownFactionNameAtPos) return `${position} (${ownFactionNameAtPos})`;
            return `Position ${position}`;
        });

        const currentFactionDataActivity = Array.from({ length: maxPositionsActivity }, (_, i) => {
            if (i < currentData.sortedMemberIDs.length) {
                const memberID = currentData.sortedMemberIDs[i];
                const v = getActivityHoursForMember(currentData.activityHours, memberID);
                return v == null ? NaN : v;
            }
            return null;
        });
        const ownFactionDataActivity = Array.from({ length: maxPositionsActivity }, (_, i) => {
            if (i < ownSortedMemberIDs.length) {
                const memberID = ownSortedMemberIDs[i];
                const v = getActivityHoursForMember(ownActivityHours, memberID);
                return v == null ? NaN : v;
            }
            return null;
        });

        const currentFactionDataStats = Array.from({ length: maxPositionsStats }, (_, i) => {
            if (i < currentSortedByStats.length) {
                const memberID = currentSortedByStats[i];
                const n = getEstimatedBattleStatNumber(currentBattleStatsEstimates, memberID);
                return isNaN(n) ? NaN : n;
            }
            return null;
        });
        const ownFactionDataStats = Array.from({ length: maxPositionsStats }, (_, i) => {
            if (i < ownSortedByStats.length) {
                const memberID = ownSortedByStats[i];
                const n = getEstimatedBattleStatNumber(ownBattleStatsEstimates, memberID);
                return isNaN(n) ? NaN : n;
            }
            return null;
        });

        console.log('Comparison data:', {
            selectedFactionCount: currentData.sortedMemberIDs.length,
            ownFactionCount: ownSortedMemberIDs.length,
            maxPositionsActivity,
            labelsActivity: labelsActivity.length
        });

        const currentFfScores = battleStatsDataForTable.ffScores || {};
        const prevIgnoreTopCount = Math.max(0, parseInt(window.comparisonGraphContext?.ignoreTopCount || 0, 10) || 0);
        window.comparisonGraphContext = {
            mode: 'activity',
            ignoreTopCount: prevIgnoreTopCount,
            labelTitle,
            currentFactionName: currentData.factionName,
            ownFactionName,
            labelsActivity,
            currentFactionDataActivity,
            ownFactionDataActivity,
            labelsStats,
            currentFactionDataStats,
            ownFactionDataStats
        };

        updateComparisonTable(currentData.sortedMemberIDs, ownSortedMemberIDs, currentData, ownMembersObject, ownActivityHours, ownFactionName, currentFfScores, currentBattleStatsEstimates, periodConfig, ownBattleStatsEstimates);

        setTimeout(() => {
            renderComparisonChartFromContext(window.comparisonGraphContext.mode || 'activity');
            syncComparisonGraphModeButtons();
        }, 300);
    };
    
    // Function to update table with side-by-side comparison
    const updateComparisonTable = (currentSortedMemberIDs, ownSortedMemberIDs, currentData, ownMembersObject, ownActivityHours, ownFactionName, currentFfScores, currentBattleStatsEstimates, periodConfigIn = null, ownBattleStatsEstimates = {}) => {
        const periodConfig = periodConfigIn && periodConfigIn.labelTitle
            ? periodConfigIn
            : resolvePeriodConfigFromActivityContext(currentData);
        const labelTitle = periodConfig.labelTitle;
        const resultsContainer = document.getElementById('battle-stats-results');
        if (!resultsContainer) return;
        
        // Get the current faction name
        const currentFactionName = currentData.factionName;
        
        // Get the original table HTML to keep it below
        const originalTable = resultsContainer.querySelector('#membersTable')?.closest('.table-scroll-wrapper');
        const originalTableHtml = originalTable ? originalTable.outerHTML : '';
        const patchedOriginalHtml = originalTableHtml
            ? originalTableHtml.replace(/id="membersTable"/, 'id="membersTableActivityDetail"')
            : '';
        
        let tableHtml = `
            <!-- Summary Section (NOT scrollable) -->
            <div style="margin-bottom: 20px;">
                <button id="exportCsvBtn" class="btn" style="background-color: #FFD700; color: #333; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">
                    Export to CSV
                </button>
                <button id="collectDetailedStatsBtn" class="btn" style="background-color: #4CAF50; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px;">
                    Collect Detailed Stats
                </button>
                <button id="compareActivityBtn" class="btn" style="background-color: #2196F3; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px; opacity: 0.7;" disabled>
                    Check Activity (Loaded)
                </button>
                <button id="compareOwnFactionBtn" class="btn" style="background-color: #9C27B0; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px; opacity: 0.7;" disabled>
                    Comparison Loaded
                </button>
            </div>
            <h2 style="text-align: center; margin-bottom: 20px; color: var(--accent-color);">Faction Activity & Stat Comparison (${labelTitle})</h2>
            
            <!-- Comparison graph: Activity vs Stats (Y-axis) -->
            <div style="margin-bottom: 30px; background-color: var(--primary-color); border-radius: 8px; padding: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 15px;">
                    <div>
                        <h3 style="color: var(--accent-color); margin: 0 0 6px 0;">Faction comparison graph</h3>
                        <p id="comparison-graph-x-subtitle" style="margin: 0; font-size: 13px; color: #aaa; max-width: 560px;">Each faction ranked by activity (most → least); paired by rank.</p>
                    </div>
                    <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px;">
                        <span style="color: #bbb; font-size: 12px;">Compare by</span>
                        <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
                            <button type="button" id="comparison-graph-mode-activity" class="comparison-graph-mode-btn comparison-graph-mode-btn--active" onclick="window.setComparisonGraphMode && window.setComparisonGraphMode('activity')">Activity</button>
                            <button type="button" id="comparison-graph-mode-stats" class="comparison-graph-mode-btn comparison-graph-mode-btn--inactive" onclick="window.setComparisonGraphMode && window.setComparisonGraphMode('stats')">Stats</button>
                        </div>
                        <label for="comparison-graph-ignore-top" style="color: #bbb; font-size: 12px; display: inline-flex; align-items: center; gap: 8px;">
                            Ignore top players
                            <input type="number" id="comparison-graph-ignore-top" min="0" max="500" step="1" value="${Math.max(0, parseInt(window.comparisonGraphContext?.ignoreTopCount || 0, 10) || 0)}" style="width: 72px; padding: 4px 6px; border-radius: 4px; border: 1px solid #555; background: var(--primary-color); color: var(--text-color);">
                        </label>
                    </div>
                </div>
                <div style="position: relative; height: 400px;">
                    <canvas id="activityGraph"></canvas>
                </div>
            </div>
            
            <div style="position: relative; margin-bottom: 5px;">
                <button type="button" id="copyComparisonTableBtn" class="btn" style="${BATTLE_STATS_COPY_BTN_STYLE}" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'" title="Copy side-by-side comparison table">
                    📋 Copy
                </button>
            </div>
            <!-- Comparison Table Wrapper (SCROLLABLE) -->
            <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                <table id="membersTable" style="width: 100%; font-size: 13px;">
                    <thead>
                        <tr>
                            <th colspan="4" style="text-align: center; background-color: rgba(255, 215, 0, 0.2); border-right: 2px solid var(--accent-color);">
                                ${currentFactionName}
                            </th>
                            <th colspan="4" style="text-align: center; background-color: rgba(156, 39, 176, 0.2);">
                                ${ownFactionName}
                            </th>
                        </tr>
                        <tr>
                            <th data-column="member1" style="min-width: 120px; cursor: pointer; text-align: left; padding: 8px 6px;">${window.toolsMemberColumnHeaderWrap('<span>Member <span class="sort-indicator"></span></span>', { align: 'flex-start' })}</th>
                            <th data-column="level1" style="min-width: 60px; cursor: pointer; text-align: left; padding: 8px 6px;">Level <span class="sort-indicator"></span></th>
                            <th data-column="stats1" style="min-width: 120px; cursor: pointer; text-align: left; padding: 8px 6px;">Estimated Stats <span class="sort-indicator"></span></th>
                            <th data-column="activity1" style="min-width: 60px; cursor: pointer; text-align: left; border-right: 2px solid var(--accent-color); padding: 8px 6px; white-space: normal; line-height: 1.2;">Activity<br>(Hours) <span class="sort-indicator">↓</span></th>
                            <th data-column="member2" style="min-width: 120px; cursor: pointer; text-align: left; padding: 8px 6px;">${window.toolsMemberColumnHeaderWrap('<span>Member <span class="sort-indicator"></span></span>', { align: 'flex-start' })}</th>
                            <th data-column="level2" style="min-width: 60px; cursor: pointer; text-align: left; padding: 8px 6px;">Level <span class="sort-indicator"></span></th>
                            <th data-column="stats2" style="min-width: 120px; cursor: pointer; text-align: left; padding: 8px 6px;">Estimated Stats <span class="sort-indicator"></span></th>
                            <th data-column="activity2" style="min-width: 60px; cursor: pointer; text-align: left; padding: 8px 6px; white-space: normal; line-height: 1.2;">Activity<br>(Hours) <span class="sort-indicator">↓</span></th>
                        </tr>
                    </thead>
                    <tbody>`;
        
        // Create rows - pair up players from both factions side by side
        const maxRows = Math.max(currentData.sortedMemberIDs.length, ownSortedMemberIDs.length);
        
        for (let i = 0; i < maxRows; i++) {
            // Get player from selected faction (if exists)
            const currentPlayerID = currentData.sortedMemberIDs[i];
            const currentMember = currentPlayerID ? currentData.membersObject[currentPlayerID] : null;
            const currentActivity = currentPlayerID ? getActivityHoursForMember(currentData.activityHours, currentPlayerID) : null;
            const currentLevel = currentMember ? (currentMember.level || 'Unknown') : null;
            const currentName = currentMember ? currentMember.name : null;
            const currentEstimatedStat = currentPlayerID ? (currentBattleStatsEstimates[currentPlayerID] || 'N/A') : null;
            const displayCurrentEstimatedStat = (currentEstimatedStat && currentEstimatedStat !== 'N/A') ? currentEstimatedStat.toLocaleString() : (currentEstimatedStat || '-');
            
            // Get player from own faction (if exists)
            const ownPlayerID = ownSortedMemberIDs[i];
            const ownMember = ownPlayerID ? (ownMembersObject[ownPlayerID] || ownMembersObject[parseInt(ownPlayerID)]) : null;
            const ownActivity = ownPlayerID ? getActivityHoursForMember(ownActivityHours, ownPlayerID) : null;
            const ownLevel = ownMember ? (ownMember.level || 'Unknown') : null;
            const ownName = ownMember ? ownMember.name : null;
            const ownEstimatedStat = ownPlayerID ? (ownBattleStatsEstimates[ownPlayerID] || ownBattleStatsEstimates[parseInt(ownPlayerID)] || 'N/A') : null;
            const displayOwnEstimatedStat = (ownEstimatedStat && ownEstimatedStat !== 'N/A') ? ownEstimatedStat.toLocaleString() : (ownEstimatedStat || '-');
            
            tableHtml += `
                <tr>
                    <td data-column="member1" data-value="${currentName ? currentName.toLowerCase() : ''}">
                        ${currentPlayerID ? `<a href="https://www.torn.com/profiles.php?XID=${currentPlayerID}" target="_blank" style="color: #FFD700; text-decoration: none;"${window.toolsMemberLinkAttrs(currentName, currentPlayerID)}>${window.toolsFormatMemberDisplayLabel({ name: currentName, id: currentPlayerID }, window.toolsGetShowMemberIdInBrackets())}</a>` : '-'}
                    </td>
                    <td data-column="level1" data-value="${currentLevel === 'Unknown' || !currentLevel ? -1 : currentLevel}">${currentLevel || '-'}</td>
                    <td data-column="stats1" data-value="${currentEstimatedStat === 'N/A' || !currentEstimatedStat ? -1 : currentEstimatedStat}">${displayCurrentEstimatedStat}</td>
                    <td data-column="activity1" data-value="${typeof currentActivity === 'number' ? currentActivity : -1e9}" style="border-right: 2px solid var(--accent-color); padding-right: 10px;">${typeof currentActivity === 'number' ? formatHoursMinutes(currentActivity) : '-'}</td>
                    <td data-column="member2" data-value="${ownName ? ownName.toLowerCase() : ''}">
                        ${ownPlayerID ? `<a href="https://www.torn.com/profiles.php?XID=${ownPlayerID}" target="_blank" style="color: #9C27B0; text-decoration: none;"${window.toolsMemberLinkAttrs(ownName, ownPlayerID)}>${window.toolsFormatMemberDisplayLabel({ name: ownName, id: ownPlayerID }, window.toolsGetShowMemberIdInBrackets())}</a>` : '-'}
                    </td>
                    <td data-column="level2" data-value="${ownLevel === 'Unknown' || !ownLevel ? -1 : ownLevel}">${ownLevel || '-'}</td>
                    <td data-column="stats2" data-value="${ownEstimatedStat === 'N/A' || !ownEstimatedStat ? -1 : ownEstimatedStat}">${displayOwnEstimatedStat}</td>
                    <td data-column="activity2" data-value="${typeof ownActivity === 'number' ? ownActivity : -1e9}" style="padding-right: 10px;">${typeof ownActivity === 'number' ? formatHoursMinutes(ownActivity) : '-'}</td>
                </tr>`;
        }
        
        tableHtml += `
                    </tbody>
                </table>
            </div>
            
            <!-- Original Table (kept below comparison) -->
            ${patchedOriginalHtml ? `<div style="margin-top: 40px;"><h3 style="color: var(--accent-color); margin-bottom: 15px;">${currentFactionName} - Original View</h3><div style="position: relative; margin-bottom: 5px;"><button type="button" id="copyActivityDetailTableBtn" class="btn" style="${BATTLE_STATS_COPY_BTN_STYLE}" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'" title="Copy activity member list below (FF Score omitted)">📋 Copy</button></div>${patchedOriginalHtml}</div>` : ''}`;
        
        resultsContainer.innerHTML = tableHtml;
        resultsContainer.style.display = 'block';
        
        // Chart is drawn in updateGraphWithComparison (renderComparisonChartFromContext); buttons use window.setComparisonGraphMode.
        const ignoreTopInput = document.getElementById('comparison-graph-ignore-top');
        if (ignoreTopInput) {
            const applyIgnoreTop = () => {
                const parsed = parseInt(String(ignoreTopInput.value || '0').trim(), 10);
                const normalized = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
                ignoreTopInput.value = String(normalized);
                if (!window.comparisonGraphContext) return;
                window.comparisonGraphContext.ignoreTopCount = normalized;
                renderComparisonChartFromContext(window.comparisonGraphContext.mode || 'activity');
                syncComparisonGraphModeButtons();
            };
            ignoreTopInput.addEventListener('change', applyIgnoreTop);
            ignoreTopInput.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                applyIgnoreTop();
            });
        }
        
        // Add sorting functionality for comparison table
        const table = document.getElementById('membersTable');
        const headers = table.querySelectorAll('th[data-column]');
        let currentSortColumn = 'activity1';
        let currentSortDirection = 'desc';
        
        // Store original data for re-sorting
        const originalCurrentSortedIDs = [...currentData.sortedMemberIDs];
        const originalOwnSortedIDs = [...ownSortedMemberIDs];
        
        const sortAndReRenderTable = (column, direction) => {
            // Determine which column type we're sorting by (remove the 1/2 suffix)
            const baseColumn = column.replace(/[12]$/, '');
            const isColumn1 = column.endsWith('1');
            const isColumn2 = column.endsWith('2');
            
            // Sort both factions independently based on the selected column
            let sortedCurrentIDs = [...currentData.sortedMemberIDs];
            let sortedOwnIDs = [...ownSortedMemberIDs];
            
            // Sort current faction
            sortedCurrentIDs.sort((a, b) => {
                const aMember = currentData.membersObject[a];
                const bMember = currentData.membersObject[b];
                let aValue, bValue;
                
                if (baseColumn === 'member') {
                    aValue = aMember?.name?.toLowerCase() || '';
                    bValue = bMember?.name?.toLowerCase() || '';
                } else if (baseColumn === 'level') {
                    aValue = aMember?.level === 'Unknown' ? -1 : (parseFloat(aMember?.level) || -1);
                    bValue = bMember?.level === 'Unknown' ? -1 : (parseFloat(bMember?.level) || -1);
                } else if (baseColumn === 'stats') {
                    aValue = currentBattleStatsEstimates[a] || -1;
                    bValue = currentBattleStatsEstimates[b] || -1;
                } else if (baseColumn === 'activity') {
                    aValue = activityHoursSortValue(getActivityHoursForMember(currentData.activityHours, a));
                    bValue = activityHoursSortValue(getActivityHoursForMember(currentData.activityHours, b));
                } else {
                    return 0;
                }
                
                if (baseColumn === 'member') {
                    if (aValue < bValue) return direction === 'asc' ? -1 : 1;
                    if (aValue > bValue) return direction === 'asc' ? 1 : -1;
                    return 0;
                } else {
                    if (direction === 'desc') {
                        return bValue - aValue;
                    } else {
                        return aValue - bValue;
                    }
                }
            });
            
            // Sort own faction
            sortedOwnIDs.sort((a, b) => {
                const aMember = ownMembersObject[a] || ownMembersObject[parseInt(a)];
                const bMember = ownMembersObject[b] || ownMembersObject[parseInt(b)];
                let aValue, bValue;
                
                if (baseColumn === 'member') {
                    aValue = aMember?.name?.toLowerCase() || '';
                    bValue = bMember?.name?.toLowerCase() || '';
                } else if (baseColumn === 'level') {
                    aValue = aMember?.level === 'Unknown' ? -1 : (parseFloat(aMember?.level) || -1);
                    bValue = bMember?.level === 'Unknown' ? -1 : (parseFloat(bMember?.level) || -1);
                } else if (baseColumn === 'stats') {
                    aValue = ownBattleStatsEstimates[a] || ownBattleStatsEstimates[parseInt(a)] || -1;
                    bValue = ownBattleStatsEstimates[b] || ownBattleStatsEstimates[parseInt(b)] || -1;
                } else if (baseColumn === 'activity') {
                    aValue = activityHoursSortValue(getActivityHoursForMember(ownActivityHours, a));
                    bValue = activityHoursSortValue(getActivityHoursForMember(ownActivityHours, b));
                } else {
                    return 0;
                }
                
                if (baseColumn === 'member') {
                    if (aValue < bValue) return direction === 'asc' ? -1 : 1;
                    if (aValue > bValue) return direction === 'asc' ? 1 : -1;
                    return 0;
                } else {
                    if (direction === 'desc') {
                        return bValue - aValue;
                    } else {
                        return aValue - bValue;
                    }
                }
            });
            
            // Update sort indicators
            headers.forEach(h => {
                const indicator = h.querySelector('.sort-indicator');
                const hColumn = h.getAttribute('data-column');
                if (hColumn === column || (hColumn.replace(/[12]$/, '') === baseColumn)) {
                    if (hColumn === column) {
                        indicator.textContent = direction === 'asc' ? ' ↑' : ' ↓';
                    } else {
                        indicator.textContent = '';
                    }
                } else {
                    indicator.textContent = '';
                }
            });
            
            // Re-render the table with new sorted order
            const tbody = table.querySelector('tbody');
            tbody.innerHTML = '';
            
            const maxRows = Math.max(sortedCurrentIDs.length, sortedOwnIDs.length);
            
            for (let i = 0; i < maxRows; i++) {
                const currentPlayerID = sortedCurrentIDs[i];
                const currentMember = currentPlayerID ? currentData.membersObject[currentPlayerID] : null;
                const currentActivity = currentPlayerID ? getActivityHoursForMember(currentData.activityHours, currentPlayerID) : null;
                const currentLevel = currentMember ? (currentMember.level || 'Unknown') : null;
                const currentName = currentMember ? currentMember.name : null;
                const currentEstimatedStat = currentPlayerID ? (currentBattleStatsEstimates[currentPlayerID] || 'N/A') : null;
                const displayCurrentEstimatedStat = (currentEstimatedStat && currentEstimatedStat !== 'N/A') ? currentEstimatedStat.toLocaleString() : (currentEstimatedStat || '-');
                
                const ownPlayerID = sortedOwnIDs[i];
                const ownMember = ownPlayerID ? (ownMembersObject[ownPlayerID] || ownMembersObject[parseInt(ownPlayerID)]) : null;
                const ownActivity = ownPlayerID ? getActivityHoursForMember(ownActivityHours, ownPlayerID) : null;
                const ownLevel = ownMember ? (ownMember.level || 'Unknown') : null;
                const ownName = ownMember ? ownMember.name : null;
                const ownEstimatedStat = ownPlayerID ? (ownBattleStatsEstimates[ownPlayerID] || ownBattleStatsEstimates[parseInt(ownPlayerID)] || 'N/A') : null;
                const displayOwnEstimatedStat = (ownEstimatedStat && ownEstimatedStat !== 'N/A') ? ownEstimatedStat.toLocaleString() : (ownEstimatedStat || '-');
                
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td data-column="member1" data-value="${currentName ? currentName.toLowerCase() : ''}" style="padding: 8px 6px;">
                        ${currentPlayerID ? `<a href="https://www.torn.com/profiles.php?XID=${currentPlayerID}" target="_blank" style="color: #FFD700; text-decoration: none;"${window.toolsMemberLinkAttrs(currentName, currentPlayerID)}>${window.toolsFormatMemberDisplayLabel({ name: currentName, id: currentPlayerID }, window.toolsGetShowMemberIdInBrackets())}</a>` : '-'}
                    </td>
                    <td data-column="level1" data-value="${currentLevel === 'Unknown' || !currentLevel ? -1 : currentLevel}" style="padding: 8px 6px;">${currentLevel || '-'}</td>
                    <td data-column="stats1" data-value="${currentEstimatedStat === 'N/A' || !currentEstimatedStat ? -1 : currentEstimatedStat}" style="padding: 8px 6px;">${displayCurrentEstimatedStat}</td>
                    <td data-column="activity1" data-value="${typeof currentActivity === 'number' ? currentActivity : -1e9}" style="border-right: 2px solid var(--accent-color); padding: 8px 6px;">${typeof currentActivity === 'number' ? formatHoursMinutes(currentActivity) : '-'}</td>
                    <td data-column="member2" data-value="${ownName ? ownName.toLowerCase() : ''}" style="padding: 8px 6px;">
                        ${ownPlayerID ? `<a href="https://www.torn.com/profiles.php?XID=${ownPlayerID}" target="_blank" style="color: #9C27B0; text-decoration: none;"${window.toolsMemberLinkAttrs(ownName, ownPlayerID)}>${window.toolsFormatMemberDisplayLabel({ name: ownName, id: ownPlayerID }, window.toolsGetShowMemberIdInBrackets())}</a>` : '-'}
                    </td>
                    <td data-column="level2" data-value="${ownLevel === 'Unknown' || !ownLevel ? -1 : ownLevel}" style="padding: 8px 6px;">${ownLevel || '-'}</td>
                    <td data-column="stats2" data-value="${ownEstimatedStat === 'N/A' || !ownEstimatedStat ? -1 : ownEstimatedStat}" style="padding: 8px 6px;">${displayOwnEstimatedStat}</td>
                    <td data-column="activity2" data-value="${typeof ownActivity === 'number' ? ownActivity : -1e9}" style="padding: 8px 6px;">${typeof ownActivity === 'number' ? formatHoursMinutes(ownActivity) : '-'}</td>
                `;
                tbody.appendChild(row);
            }
            
            // Update the sorted arrays for CSV export
            currentData.sortedMemberIDs = sortedCurrentIDs;
            ownSortedMemberIDs.length = 0;
            ownSortedMemberIDs.push(...sortedOwnIDs);
        };
        
        sortAndReRenderTable(currentSortColumn, currentSortDirection);
        
        headers.forEach(header => {
            header.addEventListener('click', () => {
                const column = header.getAttribute('data-column');
                
                if (currentSortColumn === column) {
                    currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
                } else {
                    currentSortColumn = column;
                    currentSortDirection = 'asc';
                }
                
                sortAndReRenderTable(currentSortColumn, currentSortDirection);
            });
        });
        
        // Add CSV export functionality for comparison table
        document.getElementById('exportCsvBtn').addEventListener('click', () => {
            const headers = [`${currentFactionName} - Member`, `${currentFactionName} - Level`, `${currentFactionName} - Estimated Stats`, `${currentFactionName} - Activity (Hours)`, `${ownFactionName} - Member`, `${ownFactionName} - Level`, `${ownFactionName} - Estimated Stats`, `${ownFactionName} - Activity (Hours)`];
            let csvContent = headers.join(',') + '\r\n';
            
            for (let i = 0; i < maxRows; i++) {
                const currentPlayerID = currentData.sortedMemberIDs[i];
                const currentMember = currentPlayerID ? currentData.membersObject[currentPlayerID] : null;
                const currentActivity = currentPlayerID ? getActivityHoursForMember(currentData.activityHours, currentPlayerID) : null;
                const currentLevel = currentMember ? (currentMember.level || 'Unknown') : null;
                const currentName = currentMember ? currentMember.name : null;
                const currentEstimatedStat = currentPlayerID ? (currentBattleStatsEstimates[currentPlayerID] || 'N/A') : null;
                const displayCurrentEstimatedStat = (currentEstimatedStat && currentEstimatedStat !== 'N/A') ? currentEstimatedStat.toLocaleString() : (currentEstimatedStat || '-');
                
                const ownPlayerID = ownSortedMemberIDs[i];
                const ownMember = ownPlayerID ? (ownMembersObject[ownPlayerID] || ownMembersObject[parseInt(ownPlayerID)]) : null;
                const ownActivity = ownPlayerID ? getActivityHoursForMember(ownActivityHours, ownPlayerID) : null;
                const ownLevel = ownMember ? (ownMember.level || 'Unknown') : null;
                const ownName = ownMember ? ownMember.name : null;
                const ownEstimatedStat = ownPlayerID ? (ownBattleStatsEstimates[ownPlayerID] || ownBattleStatsEstimates[parseInt(ownPlayerID)] || 'N/A') : null;
                const displayOwnEstimatedStat = (ownEstimatedStat && ownEstimatedStat !== 'N/A') ? ownEstimatedStat.toLocaleString() : (ownEstimatedStat || '-');
                
                csvContent += `"${currentName || '-'}",${currentLevel || '-'},"${displayCurrentEstimatedStat}","${typeof currentActivity === 'number' ? formatHoursMinutes(currentActivity) : '-'}","${ownName || '-'}",${ownLevel || '-'},"${displayOwnEstimatedStat}","${typeof ownActivity === 'number' ? formatHoursMinutes(ownActivity) : '-'}"\r\n`;
            }
            
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `faction_activity_comparison_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        });

        const copyComparisonTableBtn = document.getElementById('copyComparisonTableBtn');
        if (copyComparisonTableBtn) {
            copyComparisonTableBtn.addEventListener('click', async () => {
                const tbl = document.getElementById('membersTable');
                await battleStatsCopyTableToClipboard(copyComparisonTableBtn, tbl, {
                    factionTitle: `Faction Activity & Stat Comparison (${labelTitle}) — ${currentFactionName} vs ${ownFactionName}`,
                    excludeColumns: []
                });
            });
        }
        const copyActivityDetailTableBtn = document.getElementById('copyActivityDetailTableBtn');
        if (copyActivityDetailTableBtn) {
            copyActivityDetailTableBtn.addEventListener('click', async () => {
                const detailTbl = document.getElementById('membersTableActivityDetail');
                await battleStatsCopyTableToClipboard(copyActivityDetailTableBtn, detailTbl, {
                    factionTitle: `${currentFactionName} — activity list (${labelTitle})`,
                    excludeColumns: ['ffscore']
                });
            });
        }

        const detailTable = document.getElementById('membersTableActivityDetail');
        if (detailTable) {
            const detailHeaders = detailTable.querySelectorAll('th[data-column]');
            let detailSortColumn = 'activity';
            let detailSortDirection = 'desc';
            const sortDetailTable = (column, direction) => {
                const tbody = detailTable.querySelector('tbody');
                if (!tbody) return;
                const rows = Array.from(tbody.querySelectorAll('tr'));
                detailHeaders.forEach(h => {
                    const indicator = h.querySelector('.sort-indicator');
                    const hColumn = h.getAttribute('data-column');
                    if (!indicator) return;
                    if (hColumn === column) {
                        indicator.textContent = direction === 'asc' ? ' ↑' : ' ↓';
                    } else {
                        indicator.textContent = '';
                    }
                });
                rows.sort((a, b) => {
                    const aCell = a.querySelector(`td[data-column="${column}"]`);
                    const bCell = b.querySelector(`td[data-column="${column}"]`);
                    if (!aCell || !bCell) return 0;
                    let aValue = aCell.getAttribute('data-value') || aCell.textContent;
                    let bValue = bCell.getAttribute('data-value') || bCell.textContent;
                    if (column === 'member') {
                        aValue = String(aValue).toLowerCase();
                        bValue = String(bValue).toLowerCase();
                        if (aValue < bValue) return direction === 'asc' ? -1 : 1;
                        if (aValue > bValue) return direction === 'asc' ? 1 : -1;
                        return 0;
                    }
                    let aNum = parseFloat(aValue);
                    let bNum = parseFloat(bValue);
                    if (isNaN(aNum)) aNum = -1;
                    if (isNaN(bNum)) bNum = -1;
                    if (direction === 'desc') return bNum - aNum;
                    return aNum - bNum;
                });
                rows.forEach(row => tbody.appendChild(row));
            };
            sortDetailTable(detailSortColumn, detailSortDirection);
            detailHeaders.forEach(header => {
                header.addEventListener('click', () => {
                    const column = header.getAttribute('data-column');
                    if (detailSortColumn === column) {
                        detailSortDirection = detailSortDirection === 'asc' ? 'desc' : 'asc';
                    } else {
                        detailSortColumn = column;
                        detailSortDirection = 'asc';
                    }
                    sortDetailTable(detailSortColumn, detailSortDirection);
                });
            });
        }
    };
    
    // Function to create activity graph
    const createActivityGraph = (sortedMemberIDs, membersObject, activityHours, ownFactionData = null, activityPeriodLabel = 'Last 3 Months') => {
        const canvas = document.getElementById('activityGraph');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        // Destroy existing chart if it exists
        if (window.activityChart) {
            window.activityChart.destroy();
        }
        
        // Prepare data (already sorted: most active to least active)
        const labels = sortedMemberIDs.map(id => {
            const idStr = String(id);
            const member = membersObject[idStr] || membersObject[id];
            return member ? member.name : `Player ${idStr}`;
        });
        
        const data = sortedMemberIDs.map(id => {
            const idStr = String(id);
            const v = activityHours[idStr] ?? activityHours[id];
            if (v == null || typeof v !== 'number' || isNaN(v)) return NaN;
            return v;
        });
        
        // Create line chart (similar to admin dashboard)
        window.activityChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: `Activity (Hours) - ${activityPeriodLabel}`,
                    data: data,
                    borderColor: '#ffd700', // Yellow to match app styling
                    backgroundColor: 'rgba(255, 215, 0, 0.1)',
                    borderWidth: 2,
                    fill: false,
                    tension: 0.4,
                    pointRadius: 3,
                    pointHoverRadius: 5,
                    pointBackgroundColor: '#ffd700',
                    pointBorderColor: '#fff',
                    pointBorderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            color: '#fff',
                            font: {
                                size: 12,
                                weight: 'bold'
                            },
                            usePointStyle: true,
                            padding: 10
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        titleColor: '#ffd700',
                        bodyColor: '#fff',
                        borderColor: '#ffd700',
                        borderWidth: 1,
                        callbacks: {
                            label: function(context) {
                                const y = context.parsed.y;
                                if (y == null || (typeof y === 'number' && isNaN(y))) {
                                    return 'Activity: incomplete (re-run Check Activity)';
                                }
                                return `Activity: ${formatHoursMinutes(y)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        title: {
                            display: true,
                            text: 'Players (Most Active → Least Active)',
                            color: '#fff',
                            font: {
                                size: 14,
                                weight: 'bold'
                            }
                        },
                        ticks: {
                            color: '#fff',
                            font: {
                                size: 10
                            },
                            maxRotation: 45,
                            minRotation: 45
                        },
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)'
                        }
                    },
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: 'Activity (Hours)',
                            color: '#fff',
                            font: {
                                size: 14,
                                weight: 'bold'
                            }
                        },
                        ticks: {
                            color: '#fff',
                            stepSize: 50
                        },
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)'
                        }
                    }
                }
            }
        });
    };

    /**
     * Re-fetch timeplayed (now + period start) for one member, merge into activity caches, update row + graph.
     * Used when Check Activity left "-" (cache-only or failed snapshots).
     */
    async function retryBattleStatsActivityForPlayer(playerId, buttonEl) {
        const apiKey = localStorage.getItem('tornApiKey');
        if (!apiKey) {
            alert('Please set your API key in the sidebar first.');
            return;
        }
        const ctx = window.currentActivityData;
        if (!ctx || !ctx.sortedMemberIDs) {
            alert('Run Check Activity first, then use retry.');
            return;
        }
        let ts = ctx.activityTimestamps;
        const cfgRetry = resolvePeriodConfigFromActivityContext(ctx);
        if (!ts && ctx.factionID && (ctx.periodConfig || ctx.periodMonths != null)) {
            const periodDays = cfgRetry.periodDays;
            const pastTs = Math.floor((Date.now() - (periodDays * 24 * 60 * 60 * 1000)) / 1000);
            ts = {
                nowTimestamp: Math.floor(Date.now() / 1000),
                pastTimestamp: pastTs,
                pastTimestampDay: Math.floor(pastTs / 86400) * 86400,
                dateKey: new Date().toISOString().split('T')[0],
                factionID: ctx.factionID,
                normalizedFactionId: normalizeBattleStatsFactionId(ctx.factionID),
                periodConfig: cfgRetry,
                cacheKeySegment: cfgRetry.cacheKeySegment,
                periodDays: cfgRetry.periodDays
            };
            ctx.activityTimestamps = ts;
        }
        if (!ts) {
            alert('Activity session expired. Run Check Activity again.');
            return;
        }
        const id = String(playerId);
        const { nowTimestamp, pastTimestamp, pastTimestampDay, dateKey, factionID } = ts;
        const fidRetry = normalizeBattleStatsFactionId(ts.normalizedFactionId ?? factionID);
        const cacheSeg = ts.cacheKeySegment || ts.periodConfig?.cacheKeySegment || String(ts.periodMonths ?? '3');
        const member = ctx.membersObject[id] || ctx.membersObject[playerId];
        const pastEff = getEffectiveActivityPastTimestamp(pastTimestamp, member);

        const requests = [
            {
                playerId: id,
                timestamp: nowTimestamp,
                url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${nowTimestamp}&key=${apiKey}`
            },
            {
                playerId: id,
                timestamp: pastEff,
                url: `https://api.torn.com/v2/user/${id}/personalstats?stat=timeplayed&timestamp=${pastEff}&key=${apiKey}`
            }
        ];

        const fetched = {};
        const ingest = (data, request) => {
            const timeplayed = extractTimeplayedFromPersonalstatsResponse(data);
            const pid = String(request.playerId);
            if (timeplayed === null) return;
            if (!fetched[pid]) fetched[pid] = {};
            fetched[pid][request.timestamp] = timeplayed;
        };

        const origHtml = buttonEl.innerHTML;
        buttonEl.disabled = true;
        buttonEl.textContent = '…';
        buttonEl.style.opacity = '0.7';

        try {
            await window.batchApiCallsWithRateLimit(requests, {
                onSuccess: (data, req) => ingest(data, req),
                onError: (err, req) => console.error('Activity retry:', req?.playerId, err)
            });

            const nowVal = fetched[id]?.[nowTimestamp];
            const pastVal = fetched[id]?.[pastEff];
            const hasC = typeof nowVal === 'number' && !isNaN(nowVal);
            const hasP = typeof pastVal === 'number' && !isNaN(pastVal);

            if (!hasC || !hasP) {
                buttonEl.disabled = false;
                buttonEl.innerHTML = origHtml;
                buttonEl.style.opacity = '';
                alert('Could not load both timeplayed snapshots for this player. Wait a moment and try again.');
                return;
            }

            const pastKeySuffix = `${fidRetry}_${cacheSeg}_${pastTimestampDay}`;
            const nowKeySuffix = `${fidRetry}_${dateKey}`;
            const pastMerged = { ...(getBattleStatsActivityCache(
                BATTLE_STATS_ACTIVITY_PAST_PREFIX,
                pastKeySuffix,
                BATTLE_STATS_ACTIVITY_PAST_TTL_MS
            ) || {}) };
            pastMerged[id] = { t: pastEff, v: pastVal };
            setBattleStatsActivityCache(BATTLE_STATS_ACTIVITY_PAST_PREFIX, pastKeySuffix, pastMerged);

            const nowMerged = { ...(getBattleStatsActivityCache(
                BATTLE_STATS_ACTIVITY_NOW_PREFIX,
                nowKeySuffix,
                BATTLE_STATS_ACTIVITY_NOW_TTL_MS
            ) || {}) };
            nowMerged[id] = nowVal;
            setBattleStatsActivityCache(BATTLE_STATS_ACTIVITY_NOW_PREFIX, nowKeySuffix, nowMerged);

            const diffSec = nowVal - pastVal;
            const hours = Math.max(0, diffSec) / 3600;
            ctx.activityHours[id] = hours;

            const resultsRoot = document.getElementById('battle-stats-results');
            const row = resultsRoot?.querySelector(`tr[data-player-id="${id}"]`);
            if (row) {
                const td = row.querySelector('td[data-column="activity"]');
                if (td) {
                    td.textContent = formatHoursMinutes(hours);
                    td.setAttribute('data-value', String(hours));
                }
            }

            createActivityGraph(
                ctx.sortedMemberIDs,
                ctx.membersObject,
                ctx.activityHours,
                null,
                resolvePeriodConfigFromActivityContext(ctx).labelTitle
            );

            const incomplete = ctx.sortedMemberIDs.filter(pid => ctx.activityHours[String(pid)] == null).length;
            window.battleStatsLastIncompleteActivityCount = incomplete;
            const notice = document.getElementById('activity-incomplete-notice');
            if (incomplete === 0) {
                notice?.remove();
            } else if (notice) {
                notice.innerHTML = `${incomplete} member(s) still show &quot;-&quot; after automatic retries — the API didn&apos;t return full timeplayed data for them. Use the <strong>↻</strong> button next to a dash to retry that member, or run <strong>Check Activity</strong> again.`;
            }
        } catch (e) {
            console.error('retryBattleStatsActivityForPlayer', e);
            buttonEl.disabled = false;
            buttonEl.innerHTML = origHtml;
            buttonEl.style.opacity = '';
            alert('Retry failed: ' + (e.message || e));
            return;
        }
    }

    if (!window._battleStatsActivityRetryDelegationBound) {
        window._battleStatsActivityRetryDelegationBound = true;
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('.activity-retry-btn');
            if (!btn) return;
            const resultsRoot = document.getElementById('battle-stats-results');
            if (!resultsRoot || !resultsRoot.contains(btn)) return;
            e.preventDefault();
            e.stopPropagation();
            const pid = btn.getAttribute('data-player-id');
            if (pid) retryBattleStatsActivityForPlayer(pid, btn);
        });
    }

    // --- DETAILED STATS COLLECTION ---
    // Global cache for detailed stats to persist across view switches
    let detailedStatsCache = {};
    let detailedStatsCacheTimestamp = 0;
    const DETAILED_STATS_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

    const handleDetailedStatsCollection = async (memberIDs, membersObject, ffScores, battleStatsEstimates, myTotalStats, factionName, factionID) => {
        console.log("--- Starting Detailed Stats Collection ---");
        const startTime = performance.now();

        const apiKey = localStorage.getItem('tornApiKey');
        if (!apiKey) {
            alert('Please enter your API key in the sidebar first.');
            return;
        }

        // Show loading state with progress bar
        const resultsContainer = document.getElementById('battle-stats-results');
        const originalContent = resultsContainer.innerHTML;
        resultsContainer.innerHTML = `
            <div style="text-align: center; padding: 20px;">
                <div class="loading-spinner"></div>
                <div style="margin-top: 10px; color: #FFD700;">
                    Collecting detailed stats for ${memberIDs.length} players...
                    <br>
                    <small>This may take a few minutes due to API rate limits.</small>
                </div>
                <div class="progress-container" style="margin-top: 20px; padding: 15px; background-color: var(--secondary-color); border-radius: 8px;">
                    <div class="progress-info" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; color: var(--text-color);">
                        <span>Progress</span>
                        <span id="detailed-progress-text">0 / ${memberIDs.length}</span>
                    </div>
                    <div class="progress-bar" style="width: 100%; height: 20px; background-color: var(--primary-color); border-radius: 10px; overflow: hidden; border: 1px solid var(--accent-color);">
                        <div id="detailed-progress-fill" class="progress-fill" style="height: 100%; background: linear-gradient(90deg, var(--accent-color), #ffd700); width: 0%; transition: width 0.3s ease; border-radius: 10px;"></div>
                    </div>
                    <div class="progress-details" style="margin-top: 8px; font-size: 0.9em; color: var(--text-color); opacity: 0.8;">
                        Processing players...
                    </div>
                </div>
            </div>
        `;

        try {
            // Check if we have cached detailed stats for this faction
            const cacheKey = `detailed_stats_${factionID}`;
            const now = Date.now();
            
            if (detailedStatsCache[cacheKey] && (now - detailedStatsCacheTimestamp) < DETAILED_STATS_CACHE_TTL) {
                console.log(`Using cached detailed stats for faction ${factionID}`);
                displayDetailedStatsTable(detailedStatsCache[cacheKey], memberIDs, membersObject, ffScores, battleStatsEstimates, myTotalStats, factionName, factionID, 0, true);
                return;
            }

            const detailedStats = {};
            const totalMembers = memberIDs.length;
            let processedCount = 0;
            
            // Progress tracking function
            const updateProgress = (count, total, message = 'Processing players...') => {
                processedCount = count;
                const percentage = (count / total) * 100;
                const progressText = document.getElementById('detailed-progress-text');
                const progressFill = document.getElementById('detailed-progress-fill');
                const progressDetails = document.querySelector('.progress-details');
                
                if (progressText) progressText.textContent = `${count} / ${total}`;
                if (progressFill) progressFill.style.width = `${percentage}%`;
                if (progressDetails) progressDetails.textContent = message;
            };
            
            // Process in batches: first 90 immediately, then wait 1 minute for remaining
            const firstBatchSize = Math.min(90, totalMembers);
            const firstBatch = memberIDs.slice(0, firstBatchSize);
            const remainingBatch = memberIDs.slice(firstBatchSize);

            console.log(`Processing first batch of ${firstBatch.length} members immediately (90 instant calls)...`);
            updateProgress(0, totalMembers, 'Fetching first 90 members instantly...');
            
            // Process first batch - ALL AT ONCE (90 calls instantly)
            const firstBatchPromises = firstBatch.map(async (memberID) => {
                const cacheKey = `personalstats_${memberID}`;
                const cached = getCachedData(cacheKey);
                if (cached) {
                    console.log(`Using cached data for member ${memberID}`);
                    return { memberID, data: cached };
                }

                const url = `https://api.torn.com/user/${memberID}?selections=personalstats&key=${apiKey}`;
                const response = await fetch(url);
                const data = await response.json();
                
                if (data.error) {
                    console.error(`Error fetching stats for ${memberID}:`, data.error);
                    return { memberID, data: null };
                }
                
                setCachedData(cacheKey, data);
                return { memberID, data };
            });

            const firstBatchResults = await Promise.all(firstBatchPromises);
            firstBatchResults.forEach(result => {
                if (result.data) {
                    detailedStats[result.memberID] = result.data;
                }
            });

            processedCount = firstBatch.length;
            updateProgress(processedCount, totalMembers, `First ${firstBatch.length} members fetched!`);

            // Process remaining batch after 1 minute delay if needed
            if (remainingBatch.length > 0) {
                console.log(`Waiting 60 seconds before processing remaining ${remainingBatch.length} members...`);
                updateProgress(processedCount, totalMembers, `First batch completed. Waiting 60 seconds before processing remaining ${remainingBatch.length} members...`);
                
                // Update the loading message with countdown
                const progressDetails = document.querySelector('.progress-details');
                if (progressDetails) {
                    let secondsLeft = 60;
                    progressDetails.innerHTML = `
                        First batch completed. Waiting <span id="countdown">${secondsLeft}</span> seconds before processing remaining ${remainingBatch.length} members...
                        <br>
                        <small>This is required to respect Torn API rate limits.</small>
                    `;
                    
                    // Start countdown
                    const countdownInterval = setInterval(() => {
                        secondsLeft--;
                        const countdownEl = document.getElementById('countdown');
                        if (countdownEl) {
                            countdownEl.textContent = secondsLeft;
                        }
                        if (secondsLeft <= 0) {
                            clearInterval(countdownInterval);
                        }
                    }, 1000);
                }

                await new Promise(resolve => setTimeout(resolve, 60000)); // Wait 60 seconds

                console.log(`Processing remaining batch of ${remainingBatch.length} members (1 per second)...`);
                updateProgress(processedCount, totalMembers, `Processing remaining ${remainingBatch.length} members...`);

                // Process remaining members ONE AT A TIME with 1 second delay
                for (let i = 0; i < remainingBatch.length; i++) {
                    const memberID = remainingBatch[i];
                    const cacheKey = `personalstats_${memberID}`;
                    const cached = getCachedData(cacheKey);
                    
                    if (cached) {
                        console.log(`Using cached data for member ${memberID}`);
                        detailedStats[memberID] = cached;
                    } else {
                        const url = `https://api.torn.com/user/${memberID}?selections=personalstats&key=${apiKey}`;
                        const response = await fetch(url);
                        const data = await response.json();
                        
                        if (data.error) {
                            console.error(`Error fetching stats for ${memberID}:`, data.error);
                        } else {
                            setCachedData(cacheKey, data);
                            detailedStats[memberID] = data;
                        }
                    }

                    // Update progress
                    processedCount++;
                    updateProgress(processedCount, totalMembers, `Processed ${processedCount} of ${totalMembers} players...`);

                    // Wait 1 second before next call (unless it's the last one)
                    if (i < remainingBatch.length - 1) {
                        await new Promise(resolve => setTimeout(resolve, 1000));
                    }
                }
            }

            const totalTime = performance.now() - startTime;
            console.log(`Detailed stats collection completed in ${totalTime.toFixed(2)}ms`);

            // Cache the detailed stats
            detailedStatsCache[cacheKey] = detailedStats;
            detailedStatsCacheTimestamp = now;

            // Display the detailed stats table
            displayDetailedStatsTable(detailedStats, memberIDs, membersObject, ffScores, battleStatsEstimates, myTotalStats, factionName, factionID, totalTime, false);

        } catch (error) {
            console.error("Error collecting detailed stats:", error);
            resultsContainer.innerHTML = `
                <div style="text-align: center; padding: 20px; color: #ff6b6b;">
                    Error collecting detailed stats: ${error.message}
                    <br><br>
                    <button onclick="location.reload()" class="btn" style="background-color: #FFD700; color: #333; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">
                        Try Again
                    </button>
                </div>
            `;
        }
    };

    const displayDetailedStatsTable = (detailedStats, memberIDs, membersObject, ffScores, battleStatsEstimates, myTotalStats, factionName, factionID, totalTime, wasCached = false) => {
        const resultsContainer = document.getElementById('battle-stats-results');
        
        // Create table data
        const tableData = memberIDs.map(memberID => {
            const member = membersObject[memberID];
            const fairFightScore = ffScores[memberID] || 'Unknown';
            // Use FF Scouter's precise battle stats estimate instead of calculating
            const rawEstimatedStat = battleStatsEstimates[memberID] || 'N/A';
            
            const personalStats = detailedStats[memberID]?.personalstats;
            const stats = {
                memberID,
                name: member.name,
                level: member.level || 'Unknown',
                estimatedStats: rawEstimatedStat,
                warHits: personalStats?.rankedwarhits || 0,
                cansUsed: personalStats?.energydrinkused || 0,
                xanaxUsed: personalStats?.xantaken || 0,
                networth: personalStats?.networth || 0,
                biggestHit: personalStats?.bestdamage || 0,
                refills: personalStats?.refills || 0
            };
            
            return stats;
        });

        // Sort by estimated stats (descending)
        tableData.sort((a, b) => {
            const statA = a.estimatedStats === 'N/A' ? -1 : a.estimatedStats;
            const statB = b.estimatedStats === 'N/A' ? -1 : b.estimatedStats;
            return statB - statA;
        });

        let tableHtml = `
            <!-- Summary Section (NOT scrollable) -->
            <div style="margin-bottom: 20px;">
                <button id="exportDetailedCsvBtn" class="btn" style="background-color: #FFD700; color: #333; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">
                    Export Detailed Stats to CSV
                </button>
                <button id="backToOriginalBtn" class="btn" style="background-color: #6c757d; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; margin-left: 10px;">
                    Back to Original View
                </button>
            </div>
            <h2 style="text-align: center; margin-bottom: 20px; color: var(--accent-color);">${factionName} - Detailed Stats</h2>
            
            <!-- Table Wrapper (SCROLLABLE) -->
            <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                <table id="detailedStatsTable" style="min-width: 900px;">
                    <thead>
                        <tr>
                            <th data-column="member" style="min-width: 220px; cursor: pointer; text-align: left;">${window.toolsMemberColumnHeaderWrap('<span>Member <span class="sort-indicator"></span></span>', { align: 'flex-start' })}</th>
                            <th data-column="level" style="min-width: 80px; cursor: pointer; text-align: left;">Level <span class="sort-indicator"></span></th>
                            <th data-column="estimatedStats" style="min-width: 140px; cursor: pointer; text-align: left;">Estimated Stats <span class="sort-indicator">↓</span></th>
                            <th data-column="warHits" style="min-width: 110px; cursor: pointer; text-align: left;">War Hits <span class="sort-indicator"></span></th>
                            <th data-column="cansUsed" style="min-width: 110px; cursor: pointer; text-align: left;">Cans Used <span class="sort-indicator"></span></th>
                            <th data-column="xanaxUsed" style="min-width: 110px; cursor: pointer; text-align: left;">Xanax Used <span class="sort-indicator"></span></th>
                            <th data-column="networth" style="min-width: 140px; cursor: pointer; text-align: left;">Networth <span class="sort-indicator"></span></th>
                            <th data-column="biggestHit" style="min-width: 120px; cursor: pointer; text-align: left;">Biggest Hit <span class="sort-indicator"></span></th>
                            <th data-column="refills" style="min-width: 90px; cursor: pointer; text-align: left;">Refills <span class="sort-indicator"></span></th>
                        </tr>
                    </thead>
                    <tbody>`;

        tableData.forEach(stats => {
            const displayEstimatedStat = (stats.estimatedStats !== 'N/A') ? stats.estimatedStats.toLocaleString() : 'N/A';
            const displayNetworth = stats.networth.toLocaleString();
            const displayBiggestHit = stats.biggestHit.toLocaleString();

            tableHtml += `
                <tr>
                    <td data-column="member"><a href="https://www.torn.com/profiles.php?XID=${stats.memberID}" target="_blank" style="color: #FFD700; text-decoration: none;"${window.toolsMemberLinkAttrs(stats.name, stats.memberID)}>${window.toolsFormatMemberDisplayLabel({ name: stats.name, id: stats.memberID }, window.toolsGetShowMemberIdInBrackets())}</a></td>
                    <td data-column="level" data-value="${stats.level === 'Unknown' ? -1 : stats.level}">${stats.level}</td>
                    <td data-column="estimatedStats" data-value="${stats.estimatedStats === 'N/A' ? -1 : stats.estimatedStats}">${displayEstimatedStat}</td>
                    <td data-column="warHits" data-value="${stats.warHits}">${stats.warHits.toLocaleString()}</td>
                    <td data-column="cansUsed" data-value="${stats.cansUsed}">${stats.cansUsed.toLocaleString()}</td>
                    <td data-column="xanaxUsed" data-value="${stats.xanaxUsed}">${stats.xanaxUsed.toLocaleString()}</td>
                    <td data-column="networth" data-value="${stats.networth}">$${displayNetworth}</td>
                    <td data-column="biggestHit" data-value="${stats.biggestHit}">${displayBiggestHit}</td>
                    <td data-column="refills" data-value="${stats.refills}">${stats.refills.toLocaleString()}</td>
                </tr>`;
        });

        tableHtml += `
                    </tbody>
                </table>
            </div>`;

        resultsContainer.innerHTML = tableHtml;

        // Add sorting functionality
        const table = document.getElementById('detailedStatsTable');
        const headers = table.querySelectorAll('th[data-column]');
        let currentSortColumn = 'estimatedStats';
        let currentSortDirection = 'desc';
        
        const sortDetailedTable = (column, direction) => {
            const tbody = table.querySelector('tbody');
            const rows = Array.from(tbody.querySelectorAll('tr'));
            
            // Update sort indicators
            headers.forEach(h => {
                const indicator = h.querySelector('.sort-indicator');
                const hColumn = h.getAttribute('data-column');
                if (hColumn === column) {
                    indicator.textContent = direction === 'asc' ? ' ↑' : ' ↓';
                } else {
                    indicator.textContent = '';
                }
            });
            
            // Sort rows
            rows.sort((a, b) => {
                const aCell = a.querySelector(`td[data-column="${column}"]`);
                const bCell = b.querySelector(`td[data-column="${column}"]`);
                
                let aValue = aCell.getAttribute('data-value') || aCell.textContent;
                let bValue = bCell.getAttribute('data-value') || bCell.textContent;
                
                if (column === 'member') {
                    aValue = aValue.toLowerCase();
                    bValue = bValue.toLowerCase();
                    if (aValue < bValue) return direction === 'asc' ? -1 : 1;
                    if (aValue > bValue) return direction === 'asc' ? 1 : -1;
                    return 0;
                } else {
                    let aNum = parseFloat(aValue);
                    let bNum = parseFloat(bValue);
                    if (isNaN(aNum)) aNum = -1;
                    if (isNaN(bNum)) bNum = -1;

                    if (direction === 'desc') {
                        return bNum - aNum;
                    } else {
                        return aNum - bNum;
                    }
                }
            });
            
            // Reorder rows
            rows.forEach(row => tbody.appendChild(row));
        };
        
        // Apply default sort
        sortDetailedTable(currentSortColumn, currentSortDirection);
        
        headers.forEach(header => {
            header.addEventListener('click', () => {
                const column = header.getAttribute('data-column');
                
                if (currentSortColumn === column) {
                    currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
                } else {
                    currentSortColumn = column;
                    currentSortDirection = 'asc';
                }
                
                sortDetailedTable(currentSortColumn, currentSortDirection);
            });
        });

        // Add CSV export functionality for detailed stats
        document.getElementById('exportDetailedCsvBtn').addEventListener('click', () => {
            const csvData = [
                [`Faction: ${factionName} - Detailed Stats`],
                [],
                ['Member', 'Level', 'Estimated Stats', 'War Hits', 'Cans Used', 'Xanax Used', 'Networth', 'Biggest Hit', 'Refills']
            ];
            
            tableData.forEach(stats => {
                const displayEstimatedStat = (stats.estimatedStats !== 'N/A') ? stats.estimatedStats.toLocaleString() : 'N/A';
                const escapedMemberName = stats.name.replace(/"/g, '""');
                const memberLinkFormula = `=HYPERLINK("https://www.torn.com/profiles.php?XID=${stats.memberID}", "${escapedMemberName} [${stats.memberID}]")`;

                csvData.push([
                    memberLinkFormula,
                    stats.level,
                    displayEstimatedStat,
                    stats.warHits.toLocaleString(),
                    stats.cansUsed.toLocaleString(),
                    stats.xanaxUsed.toLocaleString(),
                    `$${stats.networth.toLocaleString()}`,
                    stats.biggestHit.toLocaleString(),
                    stats.refills.toLocaleString()
                ]);
            });
            
            const csvContent = csvData.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `faction_detailed_stats_${factionID}_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        });

        // Add back button functionality
        document.getElementById('backToOriginalBtn').addEventListener('click', () => {
            // Re-run the original battle stats fetch to restore the original view
            handleBattleStatsFetch();
        });
    };

    // --- CONSUMPTION TRACKER TOOL (OLD - KEPT FOR OTHER TOOLS) ---
    let fetchedMembers = []; // Store fetched members data globally for sorting

    function initConsumptionTrackerOld() {
        // Add specific listener for this tool's table sorting
        const tableContainer = document.getElementById('membersTable');
        if(tableContainer) {
            tableContainer.addEventListener('click', (event) => {
                const header = event.target.closest('th[data-column]');
                if (!header) return;

                const column = header.dataset.column;
                const sortColumnInput = document.getElementById('sortColumn');
                const sortDirectionInput = document.getElementById('sortDirection');
                
                if (sortColumnInput && sortDirectionInput) {
                    const currentDirection = sortDirectionInput.value;
                    const newDirection = currentDirection === 'asc' ? 'desc' : 'asc';
                    
                    sortColumnInput.value = column;
                    sortDirectionInput.value = newDirection;
                    
                    const sortedMembers = sortConsumptionMembersOld(fetchedMembers, column, newDirection);
                    updateConsumptionUIOld(sortedMembers);
                }
            });
        }

        const fetchBtn = document.getElementById('fetchData');
        if (fetchBtn) {
            fetchBtn.addEventListener('click', handleConsumptionFetchOld);
        }
        const startDateInput = document.getElementById('startDate');
        const endDateInput = document.getElementById('endDate');

        if (startDateInput && endDateInput) {
            const startDatePicker = flatpickr(startDateInput, {
                dateFormat: "Y-m-d",
            });
            flatpickr(endDateInput, {
                dateFormat: "Y-m-d",
                defaultDate: "today",
            });
        }
        
        // Initialize with empty table and no performance stats
        updateConsumptionUIOld([], null, null, false);
        // Hide the empty results section initially
        const resultsSection = document.querySelector('.results-section');
        if (resultsSection) {
            resultsSection.style.display = 'none';
        }
    }

    const handleConsumptionFetchOld = async () => {
        const startTime = performance.now();
        let wasCached = false;

        let apiKey = localStorage.getItem('tornApiKey');
        if (!apiKey) {
            alert('Please enter your API key in the sidebar first');
            return;
        }
        const startDateInput = document.getElementById('startDate');
        const endDateInput = document.getElementById('endDate');

        // if (!startDateInput || !endDateInput) {
        //     alert('Please fill in all fields');
        //     return;
        // }

        // Handle date range - use earliest war as start date if not provided
        let startDate = startDateInput.value;
        let endDate = endDateInput.value;
        
        // If no end date provided, default to today
        if (!endDate) {
            endDate = new Date().toISOString().split('T')[0];
            console.log(`No end date provided, using default: ${endDate}`);
        }

        // Convert end date to timestamp
        const toTimestamp = Math.floor(new Date(endDate + 'T23:59:59Z').getTime() / 1000);
        
        // If no start date provided, we'll set it after fetching ranked wars
        let fromTimestamp = null;
        if (startDate) {
            fromTimestamp = Math.floor(new Date(startDate + 'T00:00:00Z').getTime() / 1000);
            console.log(`Using provided start date: ${startDate} (${fromTimestamp})`);
        } else {
            console.log('No start date provided, will set to earliest war after fetching ranked wars');
        }
        
        console.log(`End date: ${endDate} (${toTimestamp})`);
        console.log(`Final date range: ${fromTimestamp} to ${toTimestamp}`);
        console.log(`Final date range (human readable): ${new Date(fromTimestamp * 1000).toLocaleDateString()} to ${new Date(toTimestamp * 1000).toLocaleDateString()}`);

        try {
            loadingSpinner.style.display = 'inline-block';
            fetchBtn.disabled = true;
            resultsSection.innerHTML = '<div class="loading-bar"><div class="loading-text">Fetching data...<div class="loading-dots"></div></div></div>';

            // Initialize member stats
            const memberStats = {};
            console.log('Fetching current member list...');
            
            const memberRequest = {
                name: 'members',
                url: `https://api.torn.com/v2/faction/${factionID}/members`,
                params: 'striptags=true'
            };

            const memberData = await batchTornApiCalls(apiKey, [memberRequest]);
            const members = memberData.members || {};
            
            console.log('Raw member data:', memberData);
            console.log('Members object keys:', Object.keys(members));
            if (Object.keys(members).length > 0) {
                console.log('First member data:', Object.values(members)[0]);
            }

            // Initialize stats for all current members
            // The members data is nested under a 'members' key as an array
            const membersArray = members.members || [];
            console.log(`Found ${membersArray.length} members in array`);
            
            // Track current members for UI styling
            const currentMembers = new Set();
            
            membersArray.forEach(member => {
                memberStats[member.id] = {
                    name: member.name,
                    chains: { total: 0, assists: 0, retaliations: 0, overseas: 0, war: 0 },
                    wars: { total: 0, points: 0 },
                    warParticipation: 0 // Track how many wars they participated in
                };
                currentMembers.add(member.id.toString());
            });

            console.log(`Initialized stats for ${Object.keys(memberStats).length} members.`);
            console.log(`Current members set:`, Array.from(currentMembers));

            // Step 1: Fetch ranked war list first to determine start date if needed
            console.log('Fetching ranked war list...');
            const warListRequest = {
                name: 'rankedwars',
                url: `https://api.torn.com/v2/faction/${factionID}/rankedwars`,
                params: ''
            };

            const warListData = await batchTornApiCalls(apiKey, [warListRequest]);
            const warsResponse = warListData.rankedwars || {};
            
            // The API returns wars in a "rankedwars" array, not as individual keys
            const allWarsArray = warsResponse.rankedwars || [];
            console.log(`Found ${allWarsArray.length} total ranked wars in the array.`);

            // Filter out ongoing wars (end: 0) and slice to only include the number of wars requested
            const completedWars = allWarsArray.filter(war => war.end > 0);
            console.log(`Found ${completedWars.length} completed wars (filtered out ${allWarsArray.length - completedWars.length} ongoing wars).`);
            
            const warsToAnalyze = completedWars.slice(0, warCount);
            console.log(`Analyzing the ${warsToAnalyze.length} most recent wars.`);

            // If no start date was provided, set it to the earliest war *from the analyzed slice*
            if (!fromTimestamp && warsToAnalyze.length > 0) {
                const earliestWar = warsToAnalyze.reduce((earliest, current) => 
                    (current.start < earliest.start) ? current : earliest
                );
                console.log('Earliest war found:', earliestWar);
                fromTimestamp = earliestWar.start;
                const earliestDate = new Date(earliestWar.start * 1000).toISOString().split('T')[0];
                console.log(`No start date provided, using earliest war: ${earliestDate} (${fromTimestamp})`);
                
                // Update the start date input field
                if (startDateInput && startDateInput._flatpickr) {
                    startDateInput._flatpickr.setDate(new Date(earliestWar.start * 1000), false);
                    console.log(`Updated start date input field to: ${new Date(earliestWar.start * 1000).toLocaleDateString()}`);
                } else {
                    console.log('Could not update start date input field - flatpickr not found');
                }
            } else if (!fromTimestamp) {
                // No wars found and no start date provided, use a reasonable default
                fromTimestamp = Math.floor((Date.now() - (30 * 24 * 60 * 60 * 1000)) / 1000); // 30 days ago
                console.log(`No start date provided and no wars found, using 30 days ago: ${fromTimestamp}`);
            }

            console.log(`Final date range: ${fromTimestamp} to ${toTimestamp}`);
            console.log(`Final date range (human readable): ${new Date(fromTimestamp * 1000).toLocaleDateString()} to ${new Date(toTimestamp * 1000).toLocaleDateString()}`);

            // Step 2: Fetch chains within date range
            console.log('Fetching recent chains...');
            const chainListRequest = {
                name: 'chains',
                url: `https://api.torn.com/v2/faction/${factionID}/chains`,
                params: `limit=100&sort=DESC&to=${toTimestamp}&from=${fromTimestamp}&timestamp=${Math.floor(Date.now() / 1000)}`
            };
            
            console.log(`Chain API call URL: ${chainListRequest.url}?${chainListRequest.params}`);
            console.log(`Chain API call from timestamp: ${fromTimestamp} (${new Date(fromTimestamp * 1000).toLocaleDateString()})`);
            console.log(`Chain API call to timestamp: ${toTimestamp} (${new Date(toTimestamp * 1000).toLocaleDateString()})`);

            const chainListData = await batchTornApiCalls(apiKey, [chainListRequest]);
            const chainsResponse = chainListData.chains || {};
            
            // The API returns chains in a "chains" array, not as individual keys
            const chainsArray = chainsResponse.chains || [];
            console.log(`Found ${chainsArray.length} chains in the array.`);

            // Step 3: Fetch chain reports
            if (chainsArray.length > 0) {
                console.log(`Preparing to fetch reports for ${chainsArray.length} chains...`);
                
                // Debug: Log the structure of the first chain to understand the data format
                if (chainsArray.length > 0) {
                    console.log('First chain data structure:', chainsArray[0]);
                }
                
                const chainReportRequests = chainsArray.map((chainData, index) => {
                    // Each chain object should contain the faction ID that started the chain
                    const factionIdForChain = chainData.faction || chainData.faction_id || chainData.id;
                    console.log(`Chain ${index} -> Faction ID: ${factionIdForChain}`);
                    
                    return {
                        name: `chain_${index}`,
                        url: `https://api.torn.com/v2/faction/${factionIdForChain}/chainreport`,
                        params: ''
                    };
                });

                const chainReportData = await fetchTornApiInChunks(apiKey, chainReportRequests);
                processChainReports(chainReportData, memberStats);
            }

            // Step 4: Fetch ranked war reports
            if (warsToAnalyze.length > 0) {
                console.log(`Preparing to fetch reports for the latest ${warsToAnalyze.length} wars...`);
                
                // Debug: Log the structure of the first war to understand the data format
                if (warsToAnalyze.length > 0) {
                    console.log('First war data structure:', warsToAnalyze[0]);
                }
                
                const warReportRequests = warsToAnalyze.map((warData, index) => {
                    // Each war object should contain the war ID
                    const warId = warData.id || warData.war_id;
                    console.log(`War ${index} -> War ID: ${warId}`);
                    
                    return {
                        name: `war_${index}`,
                        url: `https://api.torn.com/v2/faction/${warId}/rankedwarreport`,
                        params: ''
                    };
                });

                const warReportData = await fetchTornApiInChunks(apiKey, warReportRequests);
                processRankedWarReports(warReportData, memberStats, factionID, currentMembers);
            }

            console.log('Calling updateWarReportUI...');
            // Create date range labels for display
            const chainDateRangeLabel = startDate && endDate ? `(${startDate} to ${endDate})` : '';
            const warDateRangeLabel = startDate && endDate ? `(${startDate} to ${endDate})` : '';
            updateWarReportUI(memberStats, startTime, 'total-summary', chainDateRangeLabel, warDateRangeLabel, currentMembers, warsToAnalyze.length);

        } catch (error) {
            console.error('Failed to fetch war reports:', error);
            resultsSection.innerHTML = `<div class="error">Error: ${error.message}</div>`;
        } finally {
            loadingSpinner.style.display = 'none';
            fetchBtn.disabled = false;
        }
    };

    function sortConsumptionMembersOld(members, sortColumn, sortDirection) {
        return [...members].sort((a, b) => {
            if (sortColumn === 'name') {
                const aValue = a.name.toLowerCase();
                const bValue = b.name.toLowerCase();
                if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
                if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
                return 0;
            } else {
                const aValue = a[sortColumn] || 0;
                const bValue = b[sortColumn] || 0;
                return sortDirection === 'desc' ? bValue - aValue : aValue - bValue;
            }
        });
    }

    function updateConsumptionUIOld(members, totalTime, cacheStats, wasCached) {
        const columns = [
            { id: 'xanax', label: 'Xanax' },
            { id: 'bloodbags', label: 'Blood Bags' },
            { id: 'firstAidKit', label: 'First Aid Kit' },
            { id: 'smallFirstAidKit', label: 'Small First Aid Kit' },
            { id: 'morphine', label: 'Morphine' },
            { id: 'ipecacSyrup', label: 'Ipecac Syrup' },
            { id: 'beer', label: 'Beer' },
            { id: 'lollipop', label: 'Lollipop' },
            { id: 'energyCans', label: 'Energy Cans' }
        ];

        const totals = {};
        columns.forEach(col => {
            totals[col.id] = members.reduce((sum, member) => sum + (member[col.id] || 0), 0);
        });

        const columnControls = document.createElement('div');
        columnControls.className = 'column-controls';
        columnControls.innerHTML = `<h3>Visible Columns:</h3><div class="column-toggles">${columns.map(col => `<label><input type="checkbox" class="column-toggle" data-column="${col.id}" checked> ${col.label}</label>`).join('')}</div>`;

        const table = document.createElement('table');
        const currentSortColumn = document.getElementById('sortColumn').value;
        const currentSortDirection = document.getElementById('sortDirection').value;
        
        const consumptionTitle = document.getElementById('consumptionTitle');
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;
        consumptionTitle.textContent = `Member Consumption (${startDate} to ${endDate})`;

        const performanceDiv = document.createElement('div');
        performanceDiv.style.textAlign = 'center';
        performanceDiv.style.marginBottom = '15px';
        performanceDiv.style.fontSize = '0.9em';

        if (wasCached) {
            performanceDiv.style.color = '#00ff00';
            performanceDiv.innerHTML = `
                ⚡ Fetched from cache in ${totalTime.toFixed(0)}ms
                <br>
                💾 Cache: ${cacheStats.hits} hits, ${cacheStats.misses} misses (${cacheStats.hitRate}% hit rate)
            `;
        } else if (totalTime) {
            performanceDiv.style.color = '#ffd700';
             performanceDiv.innerHTML = `
                ⚡ Fetched in ${(totalTime / 1000).toFixed(2)}s
            `;
        }

        table.innerHTML = `
            <thead>
                <tr>
                    <th rowspan="3">Member</th>
                    <th colspan="5" class="chain-header">
                        Chain Activity
                        <div class="date-range-label">${chainDateRangeLabel}</div>
                    </th>
                    <th colspan="2" class="war-header" style="border-left: 2px solid var(--accent-color);">
                        War Activity
                        <div class="date-range-label">${warDateRangeLabel}</div>
                    </th>
                </tr>
                <tr>
                    <th data-column="chains.total" data-table-id="summary">Total Hits <span class="sort-indicator">
                        ${summarySort.column === 'chains.total' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                    <th data-column="chains.assists" data-table-id="summary">Assists <span class="sort-indicator">
                        ${summarySort.column === 'chains.assists' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                    <th data-column="chains.retaliations" data-table-id="summary">Retals <span class="sort-indicator">
                        ${summarySort.column === 'chains.retaliations' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                    <th data-column="chains.overseas" data-table-id="summary">Overseas <span class="sort-indicator">
                        ${summarySort.column === 'chains.overseas' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                    <th data-column="chains.war" data-table-id="summary">War Hits <span class="sort-indicator">
                        ${summarySort.column === 'chains.war' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                    <th data-column="wars.total" data-table-id="summary" style="border-left: 2px solid var(--accent-color);">Total Hits <span class="sort-indicator">
                        ${summarySort.column === 'wars.total' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                    <th data-column="wars.points" data-table-id="summary">Points Scored <span class="sort-indicator">
                        ${summarySort.column === 'wars.points' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                    </span></th>
                </tr>
            </thead>
            <tbody>
                ${members.map(member => `<tr>
                    <td><a href="https://www.torn.com/profiles.php?XID=${encodeURIComponent(member.name)}" target="_blank">${member.name}</a></td>
                    ${columns.map(col => `<td class="column-${col.id}" data-column="${col.id}">${member[col.id] || 0}</td>`).join('')}</tr>`).join('')}
            </tbody>`;

        const tableContainer = document.getElementById('membersTable');
        tableContainer.innerHTML = '';
        tableContainer.appendChild(performanceDiv);
        tableContainer.appendChild(columnControls);
        tableContainer.appendChild(table);
        toggleColumnVisibility();
        
        // Show the results section
        document.querySelector('.results-section').style.display = 'block';
    }

    function toggleColumnVisibility() {
        const checkboxes = document.querySelectorAll('.column-toggle');
        checkboxes.forEach(checkbox => {
            const column = checkbox.dataset.column;
            const cells = document.querySelectorAll(`.column-${column}`);
            cells.forEach(cell => {
                cell.style.display = checkbox.checked ? '' : 'none';
            });
        });
    }

    function exportToCSV() {
        let csvContent = "data:text/csv;charset=utf-8,";
        const headers = ['Member', ...Array.from(document.querySelectorAll('#membersTable th[data-column]:not(.column-name)'))
            .filter(th => th.offsetParent !== null)
            .map(th => th.dataset.column)];
        csvContent += headers.join(",") + "\r\n";

        fetchedMembers.forEach(member => {
            const row = headers.map(header => {
                if (header === 'Member') return `"${member.name}"`;
                return member[header.toLowerCase().replace(/ /g, '')] || 0;
            });
            csvContent += row.join(",") + "\r\n";
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", "faction_consumption.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    // --- WAR & CHAIN REPORTER ---
    let warReportSortState = {
        summary: { column: 'wars.total', direction: 'desc' }
    };

    function getNestedValue(obj, path) {
        if (!path) return obj;
        return path.split('.').reduce((acc, part) => acc && acc[part], obj);
    }

    // Global function to initialize date pickers with flatpickr
    window.initDatePickers = function(startDateId = 'startDate', endDateId = 'endDate', options = {}) {
        const defaultOptions = {
            dateFormat: "Y-m-d",
            locale: {
                firstDayOfWeek: 1
            },
            ...options
        };
        
        const startDateInput = document.getElementById(startDateId);
        const endDateInput = document.getElementById(endDateId);

        if (startDateInput && endDateInput) {
            // Check if flatpickr is available
            if (typeof flatpickr === 'undefined') {
                console.error('[DATE PICKERS] flatpickr is not loaded!');
                return null;
            }
            
            // Destroy existing instances if they exist
            if (startDateInput._flatpickr) {
                startDateInput._flatpickr.destroy();
            }
            if (endDateInput._flatpickr) {
                endDateInput._flatpickr.destroy();
            }
            
            // Change input type to text if it's date (flatpickr works better with text inputs)
            if (startDateInput.type === 'date') {
                startDateInput.type = 'text';
            }
            if (endDateInput.type === 'date') {
                endDateInput.type = 'text';
            }
            
            try {
                const startDatePicker = flatpickr(startDateInput, {
                    ...defaultOptions,
                    defaultDate: options.startDefaultDate || null
                });
                
                const endDatePicker = flatpickr(endDateInput, {
                    ...defaultOptions,
                    defaultDate: options.endDefaultDate || "today"
                });
                
                console.log('[DATE PICKERS] Date pickers initialized successfully');
                return { startDatePicker, endDatePicker };
            } catch (error) {
                console.error('[DATE PICKERS] Error initializing date pickers:', error);
                return null;
            }
        } else {
            console.warn('[DATE PICKERS] Date input elements not found:', {
                startDate: !!startDateInput,
                endDate: !!endDateInput
            });
            return null;
        }
    };
    
    function initWarChainReporter() {
        // Log tool usage
        if (window.logToolUsage) {
            window.logToolUsage('war-chain-reporter');
        }
        
        const fetchBtn = document.getElementById('fetchWarReports');
        if (fetchBtn) {
            fetchBtn.addEventListener('click', handleWarReportFetch);
        }

        // Initialize date pickers using global function
        setTimeout(() => {
            window.initDatePickers('startDate', 'endDate', {
                endDefaultDate: "today"
            });
        }, 100);
    }

    async function fetchTornApiInChunks(apiKey, requests, chunkSize = 10, delay = 6000) {
        const allData = {};
        const firstBurstCount = 50;
        const throttleDelay = 667; // ms between chunks after burst
        const burstChunkSize = chunkSize; // use same chunk size for burst
        
        // Split requests
        const burstRequests = requests.slice(0, firstBurstCount);
        const throttledRequests = requests.slice(firstBurstCount);

        // --- Burst phase ---
        if (burstRequests.length > 0) {
            const burstChunks = Math.ceil(burstRequests.length / burstChunkSize);
            console.log(`Burst phase: Fetching first ${burstRequests.length} requests in ${burstChunks} chunks as fast as possible...`);
            for (let i = 0; i < burstRequests.length; i += burstChunkSize) {
                const chunk = burstRequests.slice(i, i + burstChunkSize);
                const chunkData = await batchTornApiCalls(apiKey, chunk, burstChunkSize);
                Object.assign(allData, chunkData);
            }
        }

        // --- Wait 30 seconds if there are more requests ---
        if (throttledRequests.length > 0) {
            console.log('Waiting 30 seconds after burst to respect API rate limits...');
            await new Promise(resolve => setTimeout(resolve, 30000));
        }

        // --- Throttled phase ---
        if (throttledRequests.length > 0) {
            const throttleChunks = Math.ceil(throttledRequests.length / chunkSize);
            console.log(`Throttled phase: Fetching remaining ${throttledRequests.length} requests in ${throttleChunks} chunks with ${throttleDelay}ms delay between chunks...`);
            for (let i = 0; i < throttledRequests.length; i += chunkSize) {
                const chunk = throttledRequests.slice(i, i + chunkSize);
                const chunkData = await batchTornApiCalls(apiKey, chunk, chunkSize);
                Object.assign(allData, chunkData);
                if (i + chunkSize < throttledRequests.length) {
                    await new Promise(resolve => setTimeout(resolve, throttleDelay));
                }
            }
        }
        console.log('All chunks fetched.');
        return allData;
    }

    function processChainReports(chainReportData, memberStats) {
        console.log('Processing chain reports...');
        for (const [reportKey, report] of Object.entries(chainReportData)) {
            if (report.chainreport && report.chainreport.attackers) {
                report.chainreport.attackers.forEach(attacker => {
                    const memberId = attacker.id.toString();

                    // Ensure member exists. If not, create them with a placeholder name.
                    if (!memberStats[memberId]) {
                        memberStats[memberId] = {
                            name: `User [${memberId}]`, // Placeholder, as name is not in this report
                            chains: { total: 0, assists: 0, retaliations: 0, overseas: 0, war: 0 },
                            wars: { total: 0, points: 0 }
                        };
                    }
                    
                    // Aggregate chain stats
                    const member = memberStats[memberId];
                    member.chains.total += attacker.attacks.total || 0;
                    member.chains.assists += attacker.attacks.assists || 0;
                    member.chains.retaliations += attacker.attacks.retaliations || 0;
                    member.chains.overseas += attacker.attacks.overseas || 0;
                    member.chains.war += attacker.attacks.war || 0;
                });
            }
        }
    }

    function processRankedWarReports(warReportData, memberStats, ownFactionId, currentMembers) {
        console.log('Processing ranked war reports for faction:', ownFactionId);
        window.individualWarsData = [];

        for (const [reportKey, report] of Object.entries(warReportData)) {
            if (report.rankedwarreport) {
                const warData = {
                    id: report.rankedwarreport.id,
                    timestamp: report.rankedwarreport.start,
                    factions: {},
                    memberStats: {},
                    enemyFaction: { id: null, name: 'Unknown' }
                };

                if (report.rankedwarreport.factions) {
                    for (const factionData of Object.values(report.rankedwarreport.factions)) {
                        if (factionData.id.toString() !== ownFactionId) {
                            warData.enemyFaction = { id: factionData.id, name: factionData.name };
                        }
                        
                        warData.factions[factionData.id] = { name: factionData.name, score: factionData.score };

                        if (Array.isArray(factionData.members)) {
                            for (const memberData of factionData.members) {
                                const memberId = memberData.id.toString();
                                if (!memberId) continue;

                                const attacks = memberData.attacks || 0;
                                const points = memberData.points || memberData.score || 0;

                                // This section is only for our faction's members
                                if (factionData.id.toString() === ownFactionId) {
                                    // Ensure member exists in the main stats object. If not, create them.
                                    if (!memberStats[memberId]) {
                                        memberStats[memberId] = {
                                            name: memberData.name,
                                            chains: { total: 0, assists: 0, retaliations: 0, overseas: 0, war: 0 },
                                            wars: { total: 0, points: 0 },
                                            warParticipation: 0
                                        };
                                    } else {
                                        // If member exists (e.g., from a chain report), ensure their name is updated from the war report.
                                        memberStats[memberId].name = memberData.name;
                                    }
                                    // Always increment warParticipation for any member who appears in a war
                                    if (typeof memberStats[memberId].warParticipation !== 'number') memberStats[memberId].warParticipation = 0;
                                    memberStats[memberId].warParticipation += 1;
                                    // Aggregate stats for the "Total Summary" tab
                                    memberStats[memberId].wars.total += attacks;
                                    memberStats[memberId].wars.points += points;
                                    // Populate stats for the individual war tab
                                    warData.memberStats[memberId] = {
                                        name: memberData.name,
                                        level: memberData.level,
                                        attacks: attacks,
                                        points: points
                                    };
                                }
                            }
                        }
                    }
                }
                window.individualWarsData.push(warData);
            }
        }
        console.log('Final individual wars data:', window.individualWarsData);
    }

    // Helper to format date as YYYY-MM-DD
    function formatDate(ts) {
        if (!ts) return '';
        const d = new Date(ts * 1000);
        return d.toLocaleDateString();
    }

    // Helper to format date as MM/DD/YYYY HH:mm
    function formatDateTime(ts, isEnd = false) {
        if (!ts) return '';
        const d = new Date(ts * 1000);
        const date = d.toLocaleDateString();
        const time = isEnd ? '23:59' : '00:00';
        return `${date} ${time}`;
    }

    // Helper to format date as HH:mm:ss - DD/MM/YY (in UTC, but no label)
    function formatDateTime(ts, isEnd = false) {
        if (!ts) return '';
        const d = new Date(ts * 1000);
        const pad = n => n.toString().padStart(2, '0');
        const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
        const date = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear().toString().slice(-2)}`;
        return `${time} - ${date}`;
    }

    // Helper to format timestamp as relative time (days only)
    function formatRelativeTime(timestamp) {
        if (!timestamp) return 'N/A';
        
        const now = Date.now();
        const diff = now - timestamp;
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));

        if (days === 0) {
            return 'Today';
        } else if (days === 1) {
            return '1 day ago';
        } else {
            return `${days} days ago`;
        }
    }

    /** Unix seconds for sorting Last online (Torn faction members last_action; online/idle without ts → now). */
    function getMemberLastOnlineSortValue(member) {
        if (!member) return 0;
        const ts = member.lastActionTimestamp;
        if (ts != null && !isNaN(Number(ts))) return Number(ts);
        const st = (member.lastActionStatus || '').toLowerCase();
        if (st === 'online' || st === 'idle') return Math.floor(Date.now() / 1000);
        return 0;
    }

    /** Human-readable last online from v2 /faction/.../members last_action (same fields as War Dashboard). */
    function formatMemberLastOnlineDisplay(member) {
        if (!member) return 'N/A';
        const rel = (member.lastActionRelative || '').trim();
        if (rel) return rel;
        const ts = member.lastActionTimestamp;
        if (ts != null && !isNaN(Number(ts))) {
            return formatRelativeTime(Number(ts) * 1000);
        }
        const st = (member.lastActionStatus || '').trim();
        if (st) return st;
        return 'N/A';
    }

    async function handleWarReportFetch() {
        console.log("--- Starting War & Chain Report Fetch ---");
        const startTime = performance.now();

        const loadingSpinner = document.getElementById('loadingSpinner');
        const resultsSection = document.querySelector('.results-section');
        const fetchBtn = document.getElementById('fetchWarReports');
        const factionIdInput = document.getElementById('factionId');
        const warCountInput = document.getElementById('warCount');
        const startDateInput = document.getElementById('startDate');
        const endDateInput = document.getElementById('endDate');

        // Check if all required elements exist
        if (!factionIdInput || !warCountInput || !startDateInput || !endDateInput) {
            alert('Error: Some form elements are missing. Please refresh the page and try again.');
            return;
        }

        const apiKey = localStorage.getItem('tornApiKey');
        const factionID = factionIdInput.value.trim();
        const warCount = parseInt(warCountInput.value) || 5;

        if (!apiKey || !factionID) {
            alert('Please enter your API key in the sidebar and a Faction ID.');
            return;
        }

        // Handle date range - use earliest war as start date if not provided
        let startDate = startDateInput.value;
        let endDate = endDateInput.value;
        
        // If no end date provided, default to today
        if (!endDate) {
            endDate = new Date().toISOString().split('T')[0];
            console.log(`No end date provided, using default: ${endDate}`);
        }

        // Convert end date to timestamp
        const toTimestamp = Math.floor(new Date(endDate + 'T23:59:59Z').getTime() / 1000);
        
        // If no start date provided, we'll set it after fetching ranked wars
        let fromTimestamp = null;
        if (startDate) {
            fromTimestamp = Math.floor(new Date(startDate + 'T00:00:00Z').getTime() / 1000);
            console.log(`Using provided start date: ${startDate} (${fromTimestamp})`);
        } else {
            console.log('No start date provided, will set to earliest war after fetching ranked wars');
        }
        
        console.log(`End date: ${endDate} (${toTimestamp})`);
        console.log(`Final date range: ${fromTimestamp} to ${toTimestamp}`);
        console.log(`Final date range (human readable): ${new Date(fromTimestamp * 1000).toLocaleDateString()} to ${new Date(toTimestamp * 1000).toLocaleDateString()}`);

        try {
            loadingSpinner.style.display = 'inline-block';
            fetchBtn.disabled = true;
            resultsSection.innerHTML = '<div class="loading-bar"><div class="loading-text">Fetching data...<div class="loading-dots"></div></div></div>';

            // Initialize member stats
            const memberStats = {};
            console.log('Fetching current member list...');
            
            const memberRequest = {
                name: 'members',
                url: `https://api.torn.com/v2/faction/${factionID}/members`,
                params: 'striptags=true'
            };

            const memberData = await batchTornApiCalls(apiKey, [memberRequest]);
            const members = memberData.members || {};
            
            console.log('Raw member data:', memberData);
            console.log('Members object keys:', Object.keys(members));
            if (Object.keys(members).length > 0) {
                console.log('First member data:', Object.values(members)[0]);
            }

            // Initialize stats for all current members
            // The members data is nested under a 'members' key as an array
            const membersArray = members.members || [];
            console.log(`Found ${membersArray.length} members in array`);
            
            // Track current members for UI styling
            const currentMembers = new Set();
            
            membersArray.forEach(member => {
                memberStats[member.id] = {
                    name: member.name,
                    chains: { total: 0, assists: 0, retaliations: 0, overseas: 0, war: 0 },
                    wars: { total: 0, points: 0 },
                    warParticipation: 0 // Track how many wars they participated in
                };
                currentMembers.add(member.id.toString());
            });

            console.log(`Initialized stats for ${Object.keys(memberStats).length} members.`);
            console.log(`Current members set:`, Array.from(currentMembers));

            // Step 1: Fetch ranked war list first to determine start date if needed
            console.log('Fetching ranked war list...');
            const warListRequest = {
                name: 'rankedwars',
                url: `https://api.torn.com/v2/faction/${factionID}/rankedwars`,
                params: ''
            };

            const warListData = await batchTornApiCalls(apiKey, [warListRequest]);
            const warsResponse = warListData.rankedwars || {};
            
            // The API returns wars in a "rankedwars" array, not as individual keys
            const allWarsArray = warsResponse.rankedwars || [];
            console.log(`Found ${allWarsArray.length} total ranked wars in the array.`);

            // Filter out ongoing wars (end: 0) and slice to only include the number of wars requested
            const completedWars = allWarsArray.filter(war => war.end > 0);
            console.log(`Found ${completedWars.length} completed wars (filtered out ${allWarsArray.length - completedWars.length} ongoing wars).`);
            
            const warsToAnalyze = completedWars.slice(0, warCount);
            console.log(`Analyzing the ${warsToAnalyze.length} most recent wars.`);

            // If no start date was provided, set it to the earliest war *from the analyzed slice*
            if (!fromTimestamp && warsToAnalyze.length > 0) {
                const earliestWar = warsToAnalyze.reduce((earliest, current) => 
                    (current.start < earliest.start) ? current : earliest
                );
                console.log('Earliest war found:', earliestWar);
                fromTimestamp = earliestWar.start;
                const earliestDate = new Date(earliestWar.start * 1000).toISOString().split('T')[0];
                console.log(`No start date provided, using earliest war: ${earliestDate} (${fromTimestamp})`);
                
                // Update the start date input field
                if (startDateInput && startDateInput._flatpickr) {
                    startDateInput._flatpickr.setDate(new Date(earliestWar.start * 1000), false);
                    console.log(`Updated start date input field to: ${new Date(earliestWar.start * 1000).toLocaleDateString()}`);
                } else {
                    console.log('Could not update start date input field - flatpickr not found');
                }
            } else if (!fromTimestamp) {
                // No wars found and no start date provided, use a reasonable default
                fromTimestamp = Math.floor((Date.now() - (30 * 24 * 60 * 60 * 1000)) / 1000); // 30 days ago
                console.log(`No start date provided and no wars found, using 30 days ago: ${fromTimestamp}`);
            }

            console.log(`Final date range: ${fromTimestamp} to ${toTimestamp}`);
            console.log(`Final date range (human readable): ${new Date(fromTimestamp * 1000).toLocaleDateString()} to ${new Date(toTimestamp * 1000).toLocaleDateString()}`);

            // Step 2: Fetch chains within date range
            console.log('Fetching recent chains...');
            const chainListRequest = {
                name: 'chains',
                url: `https://api.torn.com/v2/faction/${factionID}/chains`,
                params: `limit=100&sort=DESC&to=${toTimestamp}&from=${fromTimestamp}&timestamp=${Math.floor(Date.now() / 1000)}`
            };
            
            console.log(`Chain API call URL: ${chainListRequest.url}?${chainListRequest.params}`);
            console.log(`Chain API call from timestamp: ${fromTimestamp} (${new Date(fromTimestamp * 1000).toLocaleDateString()})`);
            console.log(`Chain API call to timestamp: ${toTimestamp} (${new Date(toTimestamp * 1000).toLocaleDateString()})`);

            const chainListData = await batchTornApiCalls(apiKey, [chainListRequest]);
            const chainsResponse = chainListData.chains || {};
            
            // The API returns chains in a "chains" array, not as individual keys
            const chainsArray = chainsResponse.chains || [];
            console.log(`Found ${chainsArray.length} chains in the array.`);

            // Step 3: Fetch chain reports
            if (chainsArray.length > 0) {
                console.log(`Preparing to fetch reports for ${chainsArray.length} chains...`);
                
                // Debug: Log the structure of the first chain to understand the data format
                if (chainsArray.length > 0) {
                    console.log('First chain data structure:', chainsArray[0]);
                }
                
                const chainReportRequests = chainsArray.map((chainData, index) => {
                    // Each chain object should contain the faction ID that started the chain
                    const factionIdForChain = chainData.faction || chainData.faction_id || chainData.id;
                    console.log(`Chain ${index} -> Faction ID: ${factionIdForChain}`);
                    
                    return {
                        name: `chain_${index}`,
                        url: `https://api.torn.com/v2/faction/${factionIdForChain}/chainreport`,
                        params: ''
                    };
                });

                const chainReportData = await fetchTornApiInChunks(apiKey, chainReportRequests);
                processChainReports(chainReportData, memberStats);
            }

            // Step 4: Fetch ranked war reports
            if (warsToAnalyze.length > 0) {
                console.log(`Preparing to fetch reports for the latest ${warsToAnalyze.length} wars...`);
                
                // Debug: Log the structure of the first war to understand the data format
                if (warsToAnalyze.length > 0) {
                    console.log('First war data structure:', warsToAnalyze[0]);
                }
                
                const warReportRequests = warsToAnalyze.map((warData, index) => {
                    // Each war object should contain the war ID
                    const warId = warData.id || warData.war_id;
                    console.log(`War ${index} -> War ID: ${warId}`);
                    
                    return {
                        name: `war_${index}`,
                        url: `https://api.torn.com/v2/faction/${warId}/rankedwarreport`,
                        params: ''
                    };
                });

                const warReportData = await fetchTornApiInChunks(apiKey, warReportRequests);
                processRankedWarReports(warReportData, memberStats, factionID, currentMembers);
            }

            // Fetch estimated battle stats from FF Scouter (same method as Faction Battle Stats)
            let battleStatsEstimates = {};
            const memberIDs = Object.keys(memberStats);
            if (memberIDs.length > 0) {
                try {
                    const ffScouterApiKey = getFfScouterApiKey(apiKey);
                    if (!ffScouterApiKey) throw new Error('FFScouter API key missing. Open API Settings and add a FFScouter key, or add a registered Torn API key.');
                    const ffScouterUrl = `https://ffscouter.com/api/v1/get-stats?key=${encodeURIComponent(ffScouterApiKey)}&targets=`;
                    const ffData = await fetchInParallelChunks(ffScouterUrl, memberIDs, 200, 3, 1000);
                    ffData.forEach(player => {
                        if (player.bs_estimate != null) {
                            battleStatsEstimates[player.player_id] = player.bs_estimate;
                        }
                    });
                } catch (err) {
                    console.warn('War & Chain Reporter: Could not fetch estimated stats (FF Scouter):', err.message);
                }
            }

            console.log('Calling updateWarReportUI...');
            // After final date range is determined and before calling updateWarReportUI:
            // Use the actual earliest war start timestamp for the range
            let actualStartTimestamp = fromTimestamp;
            if (!startDate && warsToAnalyze.length > 0) {
                actualStartTimestamp = warsToAnalyze.reduce((earliest, current) =>
                    (current.start < earliest.start) ? current : earliest
                ).start;
            }
            const chainDateRangeLabel = `(${formatDateTime(actualStartTimestamp)} to ${formatDateTime(toTimestamp, true)})`;
            const warDateRangeLabel = `(${formatDateTime(actualStartTimestamp)} to ${formatDateTime(toTimestamp, true)})`;
            window.warReportBattleStatsEstimates = battleStatsEstimates;
            updateWarReportUI(memberStats, startTime, 'total-summary', chainDateRangeLabel, warDateRangeLabel, currentMembers, warsToAnalyze.length, battleStatsEstimates);

        } catch (error) {
            console.error('Failed to fetch war reports:', error);
            resultsSection.innerHTML = `<div class="error">Error: ${error.message}</div>`;
        } finally {
            loadingSpinner.style.display = 'none';
            fetchBtn.disabled = false;
        }
    }

    function updateWarReportUI(memberStats, startTime, activeTabId = 'total-summary', chainDateRangeLabel = '', warDateRangeLabel = '', currentMembers = new Set(), totalWars = 0, battleStatsEstimates = null) {
        console.log('Starting updateWarReportUI...');
        
        const resultsSection = document.querySelector('.results-section');
        const totalTime = performance.now() - startTime;
        const individualWars = window.individualWarsData || [];
        const estimates = battleStatsEstimates ?? window.warReportBattleStatsEstimates ?? {};
        const formatEstStats = (id) => {
            const raw = estimates[id] ?? estimates[String(id)];
            return (raw != null && raw !== '') ? Number(raw).toLocaleString() : 'N/A';
        };
        console.log('Individual wars data:', individualWars);
        console.log('Individual wars length:', individualWars.length);
        console.log('Member stats object:', memberStats);
        console.log('Member stats keys:', Object.keys(memberStats));

        // Convert memberStats object to array for sorting (include estStats for Est. Stats column sort)
        const membersArray = Object.entries(memberStats).map(([id, stats]) => ({
            id,
            name: stats.name,
            estStats: Number(estimates[id] ?? estimates[String(id)]) || -1,
            ...stats
        }));

        // Sort the summary data
        const summarySort = warReportSortState.summary;
        membersArray.sort((a, b) => {
            const aValue = getNestedValue(a, summarySort.column);
            const bValue = getNestedValue(b, summarySort.column);
            if (typeof aValue === 'string') {
                return summarySort.direction === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
            }
            return summarySort.direction === 'asc' ? (aValue || 0) - (bValue || 0) : (bValue || 0) - (aValue || 0);
        });

        console.log('Members array:', membersArray);
        console.log('Members array length:', membersArray.length);
        if (membersArray.length > 0) {
            console.log('First member data:', membersArray[0]);
        }

        // Calculate totals
        const totals = {
            chains: { total: 0, assists: 0, retaliations: 0, overseas: 0, war: 0 },
            wars: { total: 0, points: 0 }
        };
        
        membersArray.forEach(member => {
            totals.chains.total += member.chains.total;
            totals.chains.assists += member.chains.assists;
            totals.chains.retaliations += member.chains.retaliations;
            totals.chains.overseas += member.chains.overseas;
            totals.chains.war += member.chains.war;
            totals.wars.total += member.wars.total;
            totals.wars.points += member.wars.points;
        });

        let html = `
            <div class="summary-box">
                <h3>War & Chain Report Summary</h3>
                <p>Generated in ${(totalTime / 1000).toFixed(2)} seconds</p>
                <p>Members analyzed: ${membersArray.length}</p>
                <p>Wars analyzed: ${individualWars.length}</p>
            </div>
        `;

        // Only show tabs if there are individual wars
        if (individualWars.length > 0) {
            console.log('Generating tabs for', individualWars.length, 'wars');
            const tabButtons = individualWars.map(war => `<button class="tab-button" data-tab="war-${war.id}">War vs. ${war.enemyFaction.name}</button>`).join('');
            console.log('Tab buttons HTML:', tabButtons);
            
            html += `
                <div class="war-tabs">
                    <div class="tab-buttons">
                        <button class="tab-button" data-tab="total-summary">Total Summary</button>
                        ${tabButtons}
                    </div>
                    <div class="tab-content">
                        <div class="tab-pane" id="total-summary">
                            <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                                <table id="membersTable" style="min-width: 900px;">
                                <thead>
                                    <tr>
                                        <th data-column="name" data-table-id="summary" rowspan="3" style="min-width: 140px; cursor: pointer;">Member <span class="sort-indicator">${summarySort.column === 'name' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                        <th data-column="estStats" data-table-id="summary" rowspan="3" style="min-width: 100px; cursor: pointer;">Est. Stats <span class="sort-indicator">${summarySort.column === 'estStats' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                        <th colspan="5" class="chain-header">
                                            Chain Activity
                                            <div class="date-range-label">${chainDateRangeLabel}</div>
                                        </th>
                                        <th colspan="2" class="war-header" style="border-left: 2px solid var(--accent-color);">
                                            War Activity
                                            <div class="date-range-label">${warDateRangeLabel}</div>
                                        </th>
                                    </tr>
                                    <tr>
                                        <th data-column="chains.total" data-table-id="summary">Total Hits <span class="sort-indicator">
                                            ${summarySort.column === 'chains.total' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                        <th data-column="chains.assists" data-table-id="summary">Assists <span class="sort-indicator">
                                            ${summarySort.column === 'chains.assists' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                        <th data-column="chains.retaliations" data-table-id="summary">Retals <span class="sort-indicator">
                                            ${summarySort.column === 'chains.retaliations' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                        <th data-column="chains.overseas" data-table-id="summary">Overseas <span class="sort-indicator">
                                            ${summarySort.column === 'chains.overseas' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                        <th data-column="chains.war" data-table-id="summary">War Hits <span class="sort-indicator">
                                            ${summarySort.column === 'chains.war' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                        <th data-column="wars.total" data-table-id="summary" style="border-left: 2px solid var(--accent-color);">Total Hits <span class="sort-indicator">
                                            ${summarySort.column === 'wars.total' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                        <th data-column="wars.points" data-table-id="summary">Points Scored <span class="sort-indicator">
                                            ${summarySort.column === 'wars.points' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                                        </span></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${membersArray.map(m => {
                                        const isCurrentMember = currentMembers.has(m.id.toString());
                                        const participation = typeof m.warParticipation === 'number' && !isNaN(m.warParticipation) ? m.warParticipation : 0;
                                        const warsTotal = (typeof totalWars === 'number' && totalWars > 0) ? totalWars : 1;
                                        const participationRatio = `(${participation}/${warsTotal})`;
                                        const memberClass = isCurrentMember ? '' : 'former-member';
                                        return `
                                        <tr>
                                            <td><a href="https://www.torn.com/profiles.php?XID=${m.id}" target="_blank" class="${memberClass}">${m.name} ${participationRatio}</a></td>
                                            <td>${formatEstStats(m.id)}</td>
                                            <td>${m.chains.total}</td><td>${m.chains.assists}</td><td>${m.chains.retaliations}</td><td>${m.chains.overseas}</td><td>${m.chains.war}</td>
                                            <td style="border-left: 2px solid var(--accent-color);">${m.wars.total}</td><td>${Math.round(m.wars.points)}</td>
                                        </tr>
                                    `}).join('')}
                                </tbody>
                                <tfoot>
                                    <tr class="totals-row">
                                        <td><strong>TOTALS</strong></td>
                                        <td></td>
                                        <td><strong>${totals.chains.total}</strong></td><td><strong>${totals.chains.assists}</strong></td><td><strong>${totals.chains.retaliations}</strong></td><td><strong>${totals.chains.overseas}</strong></td><td><strong>${totals.chains.war}</strong></td>
                                        <td style="border-left: 2px solid var(--accent-color);"><strong>${totals.wars.total}</strong></td><td><strong>${Math.round(totals.wars.points)}</strong></td>
                                    </tr>
                                </tfoot>
                                </table>
                            </div>
                        </div>
                        ${individualWars.map(war => {
                            const tableId = `war-${war.id}`;
                            // Initialize sort state for this war tab if it doesn't exist
                            if (!warReportSortState[tableId]) {
                                warReportSortState[tableId] = { column: 'points', direction: 'desc' };
                            }
                            const warSort = warReportSortState[tableId];
                            const sortedMembers = Object.entries(war.memberStats || {}).sort(([idA, a],[idB, b]) => {
                                let aValue, bValue;
                                if (warSort.column === 'eststats') {
                                    aValue = estimates[idA] ?? estimates[String(idA)] ?? -1;
                                    bValue = estimates[idB] ?? estimates[String(idB)] ?? -1;
                                } else {
                                    aValue = getNestedValue(a, warSort.column);
                                    bValue = getNestedValue(b, warSort.column);
                                }
                                if (typeof aValue === 'string') {
                                    return warSort.direction === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
                                }
                                return warSort.direction === 'asc' ? (aValue || 0) - (bValue || 0) : (bValue || 0) - (aValue || 0);
                            });

                            return `
                            <div class="tab-pane" id="${tableId}">
                                <div class="war-info">
                                    <h4>War vs. ${war.enemyFaction.name}</h4>
                                    <p>Date: ${new Date(war.timestamp * 1000).toLocaleString()}</p>
                                    ${Object.values(war.factions || {}).map(f => `<p>${f.name}: ${f.score} points</p>`).join('')}
                                </div>
                                <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                                    <table class="war-table" style="min-width: 800px;">
                                    <thead>
                                        <tr>
                                            <th data-column="name" data-table-id="${tableId}" style="min-width: 140px; cursor: pointer;">Member <span class="sort-indicator">${warSort.column === 'name' ? (warSort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                            <th data-column="eststats" data-table-id="${tableId}" style="min-width: 100px; cursor: pointer;">Est. Stats <span class="sort-indicator">${warSort.column === 'eststats' ? (warSort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                            <th data-column="level" data-table-id="${tableId}">Level <span class="sort-indicator">${warSort.column === 'level' ? (warSort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                            <th data-column="points" data-table-id="${tableId}">Points Scored <span class="sort-indicator">${warSort.column === 'points' ? (warSort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                            <th data-column="attacks" data-table-id="${tableId}">Attacks <span class="sort-indicator">${warSort.column === 'attacks' ? (warSort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${sortedMembers.map(([id, m]) => {
                                            const isCurrentMember = currentMembers.has(id.toString());
                                            const memberClass = isCurrentMember ? '' : 'former-member';
                                            return `
                                                <tr>
                                                    <td><a href="https://www.torn.com/profiles.php?XID=${id}" target="_blank" class="${memberClass}">${m.name}</a></td>
                                                    <td>${formatEstStats(id)}</td>
                                                    <td>${m.level || 'N/A'}</td>
                                                    <td>${Math.round(m.points || 0)}</td>
                                                    <td>${m.attacks || 0}</td>
                                                </tr>
                                            `;
                                        }).join('')}
                                    </tbody>
                                    </table>
                                </div>
                            </div>
                        `}).join('')}
                    </div>
                </div>
            `;
        } else {
            // Fallback to single table if no individual wars
            html += `
                <div class="table-scroll-wrapper" style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                    <table id="membersTable" style="min-width: 900px;">
                    <thead>
                        <tr>
                            <th data-column="name" data-table-id="summary" rowspan="3" style="min-width: 140px; cursor: pointer;">Member <span class="sort-indicator">${summarySort.column === 'name' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                            <th data-column="estStats" data-table-id="summary" rowspan="3" style="min-width: 100px; cursor: pointer;">Est. Stats <span class="sort-indicator">${summarySort.column === 'estStats' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}</span></th>
                            <th colspan="5" class="chain-header">
                                Chain Activity
                                <div class="date-range-label">${chainDateRangeLabel}</div>
                            </th>
                            <th colspan="2" class="war-header" style="border-left: 2px solid var(--accent-color);">
                                War Activity
                                <div class="date-range-label">${warDateRangeLabel}</div>
                            </th>
                        </tr>
                        <tr>
                            <th data-column="chains.total" data-table-id="summary">Total Hits <span class="sort-indicator">
                                ${summarySort.column === 'chains.total' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                            <th data-column="chains.assists" data-table-id="summary">Assists <span class="sort-indicator">
                                ${summarySort.column === 'chains.assists' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                            <th data-column="chains.retaliations" data-table-id="summary">Retals <span class="sort-indicator">
                                ${summarySort.column === 'chains.retaliations' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                            <th data-column="chains.overseas" data-table-id="summary">Overseas <span class="sort-indicator">
                                ${summarySort.column === 'chains.overseas' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                            <th data-column="chains.war" data-table-id="summary">War Hits <span class="sort-indicator">
                                ${summarySort.column === 'chains.war' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                            <th data-column="wars.total" data-table-id="summary" style="border-left: 2px solid var(--accent-color);">Total Hits <span class="sort-indicator">
                                ${summarySort.column === 'wars.total' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                            <th data-column="wars.points" data-table-id="summary">Points Scored <span class="sort-indicator">
                                ${summarySort.column === 'wars.points' ? (summarySort.direction === 'asc' ? '↑' : '↓') : ''}
                            </span></th>
                        </tr>
                    </thead>
                    <tbody>
                        ${membersArray.map(m => {
                            const isCurrentMember = currentMembers.has(m.id.toString());
                            const participation = typeof m.warParticipation === 'number' && !isNaN(m.warParticipation) ? m.warParticipation : 0;
                            const warsTotal = (typeof totalWars === 'number' && totalWars > 0) ? totalWars : 1;
                            const participationRatio = `(${participation}/${warsTotal})`;
                            const memberClass = isCurrentMember ? '' : 'former-member';
                            return `
                            <tr>
                                <td><a href="https://www.torn.com/profiles.php?XID=${m.id}" target="_blank" class="${memberClass}">${m.name} ${participationRatio}</a></td>
                                <td>${formatEstStats(m.id)}</td>
                                <td>${m.chains.total}</td><td>${m.chains.assists}</td><td>${m.chains.retaliations}</td><td>${m.chains.overseas}</td><td>${m.chains.war}</td>
                                <td style="border-left: 2px solid var(--accent-color);">${m.wars.total}</td><td>${Math.round(m.wars.points)}</td>
                            </tr>
                        `}).join('')}
                    </tbody>
                    <tfoot>
                        <tr class="totals-row">
                            <td><strong>TOTALS</strong></td>
                            <td></td>
                            <td><strong>${totals.chains.total}</strong></td><td><strong>${totals.chains.assists}</strong></td><td><strong>${totals.chains.retaliations}</strong></td><td><strong>${totals.chains.overseas}</strong></td><td><strong>${totals.chains.war}</strong></td>
                            <td style="border-left: 2px solid var(--accent-color);"><strong>${totals.wars.total}</strong></td><td><strong>${Math.round(totals.wars.points)}</strong></td>
                        </tr>
                    </tfoot>
                    </table>
                </div>
            `;
        }

        console.log('Generated HTML length:', html.length);
        console.log('Results section element:', resultsSection);
        console.log('Setting innerHTML...');
        resultsSection.innerHTML = html;
        resultsSection.style.display = 'block';
        
        
        // Small delay to ensure DOM is updated before tab activation
        setTimeout(() => {
            console.log('Activating tab:', activeTabId);
            const tabButton = document.querySelector(`.tab-button[data-tab="${activeTabId}"]`);
            const tabPane = document.querySelector(`.tab-pane#${activeTabId}`);
            console.log('Tab button found:', tabButton);
            console.log('Tab pane found:', tabPane);
            
            if (tabButton) tabButton.classList.add('active');
            if (tabPane) tabPane.classList.add('active');
        }, 10);

        // Add tab functionality
        document.querySelectorAll('.tab-button').forEach(button => {
            button.addEventListener('click', () => {
                const currentActive = document.querySelector('.tab-button.active');
                if (currentActive) currentActive.classList.remove('active');
                document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
                
                button.classList.add('active');
                const targetTab = document.getElementById(button.dataset.tab);
                if (targetTab) targetTab.classList.add('active');
            });
        });

        // Add universal click listener for sorting
        resultsSection.querySelectorAll('th[data-column]').forEach(header => {
            header.addEventListener('click', () => {
                const tableId = header.dataset.tableId;
                const newSortColumn = header.dataset.column;
                
                if (!warReportSortState[tableId]) {
                    warReportSortState[tableId] = { column: 'points', direction: 'desc' };
                }

                const currentSort = warReportSortState[tableId];

                if (currentSort.column === newSortColumn) {
                    currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc';
                } else {
                    currentSort.column = newSortColumn;
                    currentSort.direction = 'desc';
                }
                
                // Determine the active tab directly from the sorted table's ID
                const activeTabId = tableId === 'summary' ? 'total-summary' : tableId;
                updateWarReportUI(memberStats, startTime, activeTabId, chainDateRangeLabel, warDateRangeLabel, currentMembers, totalWars, window.warReportBattleStatsEstimates);
            });
        });
        
        console.log('updateWarReportUI completed');
    }
    
    // ==================== MOBILE NAVIGATION TOGGLE ====================
    const mobileNavToggle = document.getElementById('mobileNavToggle');
    const mainNav = document.getElementById('mainNav');
    
    if (mobileNavToggle && mainNav) {
        // Toggle navigation menu
        mobileNavToggle.addEventListener('click', () => {
            mainNav.classList.toggle('mobile-active');
            
            // Update button text
            if (mainNav.classList.contains('mobile-active')) {
                mobileNavToggle.textContent = '✕';
            } else {
                mobileNavToggle.textContent = '☰';
            }
        });
        
        // Close navigation when clicking on a nav link (on mobile)
        const navLinks = mainNav.querySelectorAll('.nav-link');
        navLinks.forEach(link => {
            link.addEventListener('click', () => {
                if (window.innerWidth <= 768) {
                    mainNav.classList.remove('mobile-active');
                    mobileNavToggle.textContent = '☰';
                }
            });
        });
        
        // Close navigation when clicking outside (on mobile)
        document.addEventListener('click', (e) => {
            if (window.innerWidth <= 768 && 
                mainNav.classList.contains('mobile-active') &&
                !mainNav.contains(e.target) && 
                !mobileNavToggle.contains(e.target)) {
                mainNav.classList.remove('mobile-active');
                mobileNavToggle.textContent = '☰';
            }
        });
    }
});